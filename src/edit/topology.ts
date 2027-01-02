// Topology edits — pure geometry, no DOM. Unlike moving a point, these change what a piece IS made of:
// a straight edge becomes a curve (or back), and darts are cut into an edge or closed again. Each one is a
// deterministic function of (block, action), so the same saved action replays on every size and every reload,
// and an action that cannot be done honestly throws a TopologyError with the reason rather than bending the shape.
//
// Names are the identity. A dart added to edge "side" with key "d1" makes exactly these edges, in order:
//   side (start → mouth), dart-d1-a (mouth → apex), dart-d1-b (apex → mouth), side~d1 (mouth → end)
// and the seams that sewed "side" now name both of its remaining parts, so the stitch graph stays true.

import { plainPatternName as plain } from "./plain-names";
import { Point, CubicBezier, cubicLength, cubicPoint, distance } from "../geometry";
import { Block, Dart, Edge, Piece, Stitch, InterfaceRef, Interface, edgeEnd, edgeStart, pieceDarts } from "../drafting";
import { outlinePoints } from "../render/allowance";
import { foldEdgeName } from "./fold";

export const TOPOLOGY_VERSION = 1 as const;

export type TopologyAction =
  | { readonly type: "edge-kind"; readonly roleId: string; readonly edge: string; readonly to: "curve" | "line"; readonly bulgeCm: number }
  | {
    readonly type: "add-dart"; readonly roleId: string; readonly edge: string; readonly key: string;
    /** Where the dart's centre sits along the edge, 0–1 from its start. */
    readonly at: number; readonly widthCm: number; readonly depthCm: number; readonly skewCm: number;
  }
  | { readonly type: "remove-dart"; readonly roleId: string; readonly upperLeg: string };

export class TopologyError extends Error {}

const MIN_CLEAR_CM = 0.5;
const MIN_DEPTH_CM = 1;
export const DART_KEY = /^[a-z][a-z0-9]{0,11}$/;
const legNames = (key: string): readonly [string, string] => [`dart-${key}-a`, `dart-${key}-b`];
const restName = (edge: string, key: string): string => `${edge}~${key}`;

const finite = (value: number): boolean => Number.isFinite(value);

function line(name: string, start: Point, end: Point): Edge {
  return { kind: "line", name, start, end };
}

/** The two halves of a cubic cut at parameter t (de Casteljau): together they are exactly the same curve. */
function splitCubic(c: CubicBezier, t: number): readonly [CubicBezier, CubicBezier] {
  const mix = (a: Point, b: Point): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const ab = mix(c.start, c.control1), bc = mix(c.control1, c.control2), cd = mix(c.control2, c.end);
  const abc = mix(ab, bc), bcd = mix(bc, cd);
  const mid = mix(abc, bcd);
  return [
    { start: c.start, control1: ab, control2: abc, end: mid },
    { start: mid, control1: bcd, control2: cd, end: c.end },
  ];
}

const CURVE_STEPS = 256;

/** The parameter at which a walk of `along` cm from the start of the curve has been made. */
function parameterAtLength(c: CubicBezier, along: number): number {
  let travelled = 0;
  let previous = c.start;
  for (let i = 1; i < CURVE_STEPS; i++) {
    const next = cubicPoint(c, i / CURVE_STEPS);
    const step = distance(previous, next);
    if (travelled + step >= along) return (i - 1 + (along - travelled) / step) / CURVE_STEPS;
    travelled += step;
    previous = next;
  }
  // A walk that is still short of `along` is on the last segment, which the caller's clearance keeps it inside.
  return (CURVE_STEPS - 1 + (along - travelled) / distance(previous, c.end)) / CURVE_STEPS;
}

function unit(from: Point, to: Point): Point | null {
  const length = distance(from, to);
  return length < 1e-9 ? null : { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

/** The edge that closes a dart's mouth again: a line, or a curve that meets both neighbours smoothly when both are curves. */
function mouthBridge(name: string, before: Edge, after: Edge, from: Point, to: Point): Edge {
  if (before.kind === "curve" && after.kind === "curve") {
    const leaving = unit(before.curve.control2, from);
    const arriving = unit(to, after.curve.control1);
    const reach = distance(from, to) / 3;
    if (leaving && arriving && reach > 1e-9) {
      return {
        kind: "curve", name,
        curve: {
          start: from, end: to,
          control1: { x: from.x + leaving.x * reach, y: from.y + leaving.y * reach },
          control2: { x: to.x - arriving.x * reach, y: to.y - arriving.y * reach },
        },
      };
    }
  }
  return line(name, from, to);
}

function pieceOf(block: Block, roleId: string): Piece {
  const piece = block.roles[roleId];
  if (!piece) throw new TopologyError(`This garment has no "${roleId}" piece.`);
  return piece;
}

function edgeIndex(piece: Piece, name: string): number {
  const index = piece.edges.findIndex((edge) => edge.name === name);
  if (index < 0) throw new TopologyError(`The ${plain(name)} edge is not on this piece.`);
  return index;
}

/** True when `point` lies inside the piece's sewing outline. */
function inside(outline: readonly Point[], point: Point): boolean {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i]!;
    const b = outline[j]!;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

function withStitches(block: Block, roleId: string, rewrite: (ref: InterfaceRef) => readonly InterfaceRef[]): readonly Stitch[] {
  const side = (interfaceSide: Interface): Interface => ({
    edges: interfaceSide.edges.flatMap((ref) => ref.piece === roleId ? rewrite(ref) : [ref]),
  });
  return block.stitches.map((stitch) => ({ ...stitch, a: side(stitch.a), b: side(stitch.b) }));
}

function replacePiece(block: Block, roleId: string, piece: Piece, stitches: readonly Stitch[] = block.stitches): Block {
  return { ...block, roles: { ...block.roles, [roleId]: piece }, stitches };
}

/** What a topology action would refuse on this edge, or null. Used to grey the control with its reason before it is pressed. */
export function topologyRefusal(block: Block, roleId: string, edge: string): string | null {
  try {
    const piece = pieceOf(block, roleId);
    const found = piece.edges[edgeIndex(piece, edge)]!;
    if (foldEdgeName(found.name)) return "The fold stays straight.";
    if (pieceDarts(piece).some((dart) => dart.legs.includes(found.name))) return "This is part of a dart. Remove the dart to change it.";
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "This edge cannot be changed.";
  }
}

function edgeKind(block: Block, action: Extract<TopologyAction, { type: "edge-kind" }>): Block {
  const piece = pieceOf(block, action.roleId);
  const index = edgeIndex(piece, action.edge);
  const edge = piece.edges[index]!;
  if (foldEdgeName(edge.name)) throw new TopologyError("The fold edge must stay straight.");
  if (pieceDarts(piece).some((dart) => dart.legs.includes(edge.name))) throw new TopologyError("A dart leg must stay straight.");
  if (edge.kind === action.to) throw new TopologyError(`The ${plain(edge.name)} edge is already ${action.to === "curve" ? "curved" : "straight"}.`);
  const start = edgeStart(edge);
  const end = edgeEnd(edge);
  const length = distance(start, end);
  if (!finite(length)) throw new TopologyError("This edge cannot be measured to change its shape.");
  let next: Edge;
  if (action.to === "line") {
    next = line(edge.name, start, end);
  } else {
    if (!finite(action.bulgeCm)) throw new TopologyError("The curve depth is not a number.");
    if (length < 1e-6) throw new TopologyError("This edge has no length to curve.");
    const dir = { x: (end.x - start.x) / length, y: (end.y - start.y) / length };
    // A positive depth bows the edge away from the inside of the piece.
    const outline = outlinePoints(piece);
    const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const left = { x: -dir.y, y: dir.x };
    const leftInside = inside(outline, { x: mid.x + left.x * 0.05, y: mid.y + left.y * 0.05 });
    const outward = leftInside ? { x: -left.x, y: -left.y } : left;
    const lift = (fraction: number): Point => ({
      x: start.x + (end.x - start.x) * fraction + outward.x * action.bulgeCm,
      y: start.y + (end.y - start.y) * fraction + outward.y * action.bulgeCm,
    });
    next = { kind: "curve", name: edge.name, curve: { start, control1: lift(1 / 3), control2: lift(2 / 3), end } };
  }
  const edges = piece.edges.slice();
  edges[index] = next;
  return replacePiece(block, action.roleId, { ...piece, edges });
}

function addDart(block: Block, action: Extract<TopologyAction, { type: "add-dart" }>): Block {
  const piece = pieceOf(block, action.roleId);
  const index = edgeIndex(piece, action.edge);
  const host = piece.edges[index]!;
  const refusal = topologyRefusal(block, action.roleId, action.edge);
  if (refusal) throw new TopologyError(refusal);
  if (!DART_KEY.test(action.key)) throw new TopologyError("A dart needs a short lower-case key.");
  if (![action.at, action.widthCm, action.depthCm, action.skewCm].every(finite)) throw new TopologyError("The dart measurements are not numbers.");
  if (!(action.widthCm > 0) || !(action.depthCm >= MIN_DEPTH_CM)) throw new TopologyError(`A dart needs a width above 0 and a depth of at least ${MIN_DEPTH_CM} cm.`);
  const names = new Set(piece.edges.map((edge) => edge.name));
  const [legA, legB] = legNames(action.key);
  const rest = restName(host.name, action.key);
  if ([legA, legB, rest].some((name) => names.has(name))) throw new TopologyError("That dart key is already used on this piece.");
  const curved = host.kind === "curve" ? host.curve : null;
  const hostStart = edgeStart(host);
  const hostEnd = edgeEnd(host);
  // On a curve the position and width are walked along the edge itself, so they mean the same as on a straight one.
  const length = curved ? cubicLength(curved, CURVE_STEPS) : distance(hostStart, hostEnd);
  if (!finite(length)) throw new TopologyError("This edge cannot be measured for a dart.");
  const centre = action.at * length;
  const half = action.widthCm / 2;
  if (!(action.at > 0 && action.at < 1) || centre - half < MIN_CLEAR_CM || centre + half > length - MIN_CLEAR_CM) {
    throw new TopologyError(`The ${plain(host.name)} edge is ${length.toFixed(1)} cm: a ${action.widthCm.toFixed(1)} cm dart does not fit there with ${MIN_CLEAR_CM} cm clear each side.`);
  }
  const t1 = curved ? parameterAtLength(curved, centre - half) : 0;
  const t2 = curved ? parameterAtLength(curved, centre + half) : 0;
  const tc = curved ? parameterAtLength(curved, centre) : 0;
  const straight = { x: (hostEnd.x - hostStart.x) / length, y: (hostEnd.y - hostStart.y) / length };
  const at = (distanceAlong: number): Point => curved
    ? cubicPoint(curved, parameterAtLength(curved, distanceAlong))
    : { x: hostStart.x + straight.x * distanceAlong, y: hostStart.y + straight.y * distanceAlong };
  const probe = at(centre);
  // Along a curve the dart leans with the edge where it is cut: the direction is the curve's own, there.
  const dir = curved
    ? (unit(cubicPoint(curved, Math.max(0, tc - 0.01)), cubicPoint(curved, Math.min(1, tc + 0.01))) ?? straight)
    : straight;
  const left = { x: -dir.y, y: dir.x };
  const outline = outlinePoints(piece);
  const inward = inside(outline, { x: probe.x + left.x * 0.05, y: probe.y + left.y * 0.05 }) ? left : { x: -left.x, y: -left.y };
  const apex = { x: probe.x + inward.x * action.depthCm + dir.x * action.skewCm, y: probe.y + inward.y * action.depthCm + dir.y * action.skewCm };
  const m1 = at(centre - half);
  const m2 = at(centre + half);
  const toMouth: Edge = curved
    ? { kind: "curve", name: host.name, curve: splitCubic(curved, t1)[0] }
    : line(host.name, hostStart, m1);
  const fromMouth: Edge = curved
    ? { kind: "curve", name: rest, curve: splitCubic(curved, t2)[1] }
    : line(rest, m2, hostEnd);
  const parts: Edge[] = [toMouth, line(legA, m1, apex), line(legB, apex, m2), fromMouth];
  const edges = [...piece.edges.slice(0, index), ...parts, ...piece.edges.slice(index + 1)];
  const dart: Dart = { legs: [legA, legB] };
  const next: Piece = piece.dart ? { ...piece, edges, extraDarts: [...(piece.extraDarts ?? []), dart] } : { ...piece, edges, dart };
  // The seams that sewed the whole edge now sew both of its remaining parts, in the direction they were read.
  const stitches = withStitches(block, action.roleId, (ref) => {
    if (!("edge" in ref) || ref.edge !== host.name) return [ref];
    const first = { ...ref, edge: host.name } as InterfaceRef;
    const second = { ...ref, edge: rest } as InterfaceRef;
    return ref.reversed ? [second, first] : [first, second];
  });
  return replacePiece(block, action.roleId, next, stitches);
}

function removeDart(block: Block, action: Extract<TopologyAction, { type: "remove-dart" }>): Block {
  const piece = pieceOf(block, action.roleId);
  const darts = pieceDarts(piece);
  const dart = darts.find((candidate) => candidate.legs[0] === action.upperLeg);
  if (!dart) throw new TopologyError("That dart is not on this piece.");
  const upper = edgeIndex(piece, dart.legs[0]);
  const count = piece.edges.length;
  if (piece.edges[(upper + 1) % count]!.name !== dart.legs[1]) throw new TopologyError("The dart's two legs are no longer side by side.");
  const before = piece.edges[(upper - 1 + count) % count]!;
  const after = piece.edges[(upper + 2) % count]!;
  const mouth1 = edgeStart(piece.edges[upper]!);
  const mouth2 = edgeEnd(piece.edges[(upper + 1) % count]!);
  const key = /^dart-([a-z][a-z0-9]*)-a$/.exec(dart.legs[0])?.[1];
  const added = key !== undefined && after.name === restName(before.name, key);
  // The piece after: the wedge is filled, the legs disappear. A dart this edit added merges back into its host edge.
  const drop = new Set<number>([upper, (upper + 1) % count]);
  let edges: Edge[];
  let stitches = block.stitches;
  if (added && before.kind === "line" && after.kind === "line") {
    drop.add((upper + 2) % count);
    const hostIndex = (upper - 1 + count) % count;
    edges = piece.edges.flatMap((edge, index) => {
      if (index === hostIndex) return [line(before.name, edgeStart(before), edgeEnd(after))];
      return drop.has(index) ? [] : [edge];
    });
    stitches = withStitches(block, action.roleId, (ref) => "edge" in ref && ref.edge === after.name ? [] : [ref]);
  } else {
    const filler = mouthBridge(`closed-${dart.legs[0]}`, before, after, mouth1, mouth2);
    edges = piece.edges.flatMap((edge, index) => index === upper ? [filler] : drop.has(index) ? [] : [edge]);
  }
  const remaining = darts.filter((candidate) => candidate !== dart);
  const [first, ...more] = remaining;
  const { dart: _dart, extraDarts: _extra, ...rest } = piece;
  const next: Piece = { ...rest, edges, ...(first ? { dart: first } : {}), ...(more.length > 0 ? { extraDarts: more } : {}) };
  return replacePiece(block, action.roleId, next, stitches);
}

/** Apply one topology action to a block. Throws TopologyError with a plain reason when it cannot be done. */
export function applyTopologyAction(block: Block, action: TopologyAction): Block {
  switch (action.type) {
    case "edge-kind": return edgeKind(block, action);
    case "add-dart": return addDart(block, action);
    case "remove-dart": return removeDart(block, action);
  }
}
