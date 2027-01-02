// Seam pairs on the shared drafting surface — pure geometry, no DOM.
//
// A garment's stitch graph (`Block.stitches`) already says which edges sew to which. This module reads it for one
// piece: each seam that touches the piece becomes a numbered pair with both lengths, and a plain 1:1 seam that no
// longer matches can be repaired by ONE compensating corner move on the partner edge. The move is returned as
// ordinary anchor moves, so the app commits it through the same single history step as any other edit.

import { Point, distance } from "../geometry";
import { Block, Edge, Interface, InterfaceRef, Piece, Stitch, edgeEnd, edgeLength, edgeStart, interfaceLength, stitchChecks } from "../drafting";
import { Handle, moveHandle } from "./edit";
import { handleAxisLock } from "./semantic-edit";
import { plainPatternName as plain } from "./plain-names";

/** How a seam is meant to be sewn: exactly, to an eased band, or gathered. */
export type SeamKind = "plain" | "eased" | "gathered";

export interface SeamPair {
  /** 1-based, in the garment's own stitch order, so a number never changes with the selection. */
  readonly number: number;
  readonly label: string;
  readonly kind: SeamKind;
  /** The side that lies on the asked-for piece. */
  readonly mine: Interface;
  readonly partner: Interface;
  readonly mineLength: number;
  readonly partnerLength: number;
  /** Partner minus mine, in cm. */
  readonly difference: number;
  /** A plain seam differs by more than the checker's own tolerance; eased and gathered seams are judged by their band. */
  readonly status: "matched" | "differs";
  /** The same stitch, so a caller can run the checker on it. */
  readonly stitch: Stitch;
  readonly partnerPieces: readonly string[];
}

/** The seam tolerance the checker already uses for a plain seam. */
export const SEAM_MATCH_TOLERANCE_CM = 0.1;

const touches = (side: Interface, roleId: string): boolean => side.edges.some((ref) => ref.piece === roleId);

/** Every seam of the block that touches `roleId`, numbered by its place in the whole garment. */
export function seamPairsForPiece(block: Block, roleId: string): SeamPair[] {
  const pairs: SeamPair[] = [];
  block.stitches.forEach((stitch, index) => {
    const aMine = touches(stitch.a, roleId);
    const bMine = touches(stitch.b, roleId);
    if (!aMine && !bMine) return;
    // A seam that joins the piece to itself (a dart-like pair) is listed once, from its first side.
    const mine = aMine ? stitch.a : stitch.b;
    const partner = aMine ? stitch.b : stitch.a;
    let mineLength: number;
    let partnerLength: number;
    try {
      mineLength = interfaceLength(block, mine);
      partnerLength = interfaceLength(block, partner);
    } catch {
      return; // a side that cannot be measured is left to the checker's own report
    }
    const kind: SeamKind = stitch.gather ? "gathered" : stitch.ease ? "eased" : "plain";
    const difference = partnerLength - mineLength;
    const status = kind === "plain" ? (Math.abs(difference) <= SEAM_MATCH_TOLERANCE_CM ? "matched" : "differs")
      : kind === "eased"
        ? (inEase(stitch, aMine ? -difference : difference) ? "matched" : "differs")
        : "matched";
    pairs.push({
      number: index + 1, label: stitch.label, kind, mine, partner, mineLength, partnerLength, difference, status, stitch,
      partnerPieces: [...new Set(partner.edges.map((ref) => ref.piece))],
    });
  });
  return pairs;
}

/** a − b for an eased seam must lie in [lo, hi]; `aMinusB` is that value however the pair was oriented. */
function inEase(stitch: Stitch, aMinusB: number): boolean {
  const ease = stitch.ease!;
  return aMinusB >= ease.lo - 1e-9 && aMinusB <= ease.hi + 1e-9;
}

/** One corner of the partner that can slide to make the seam equal. */
export interface SeamMatchPlan {
  readonly ok: true;
  readonly roleId: string;
  readonly anchorId: string;
  readonly delta: Point;
  readonly summary: string;
}
export interface SeamMatchRefusal {
  readonly ok: false;
  readonly reason: string;
}


const vertexHandleAt = (handles: readonly Handle[], edge: number): Handle | undefined =>
  handles.find((handle) => handle.kind === "vertex" && handle.edge === edge);

/**
 * Plan the one corner move that makes the partner side of a plain 1:1 seam as long as the asked-for side.
 * Only a corner at the open end of the partner interface moves, along the line the fold rules allow, so the rest of
 * the outline keeps its shape. Returns a refusal with its reason when no safe single move exists.
 */
export function planSeamMatch(
  block: Block,
  pair: SeamPair,
  handlesFor: (roleId: string) => readonly Handle[],
): SeamMatchPlan | SeamMatchRefusal {
  if (pair.kind !== "plain") {
    return { ok: false, reason: pair.kind === "eased"
      ? "This seam is meant to differ by a set amount, so there is nothing to match."
      : "This seam is gathered on purpose, so its two sides are not meant to match." };
  }
  if (pair.status === "matched") return { ok: false, reason: "These two sides already match." };
  const refs = pair.partner.edges;
  if (refs.length === 0 || refs.some((ref) => !("edge" in ref))) {
    return { ok: false, reason: "The other side of this seam is an inside line, not an outline edge. Move it by hand." };
  }
  const edgeRefs = refs as readonly Extract<InterfaceRef, { edge: string }>[];
  const need = pair.mineLength - pair.partnerLength; // how much longer the partner edge must become

  // Candidate corners: the far end of the interface's last edge, then the far end of its first edge.
  const candidates: { ref: Extract<InterfaceRef, { edge: string }>; end: "start" | "end" }[] = [];
  const last = edgeRefs[edgeRefs.length - 1]!;
  const first = edgeRefs[0]!;
  candidates.push({ ref: last, end: last.reversed ? "start" : "end" });
  if (edgeRefs.length > 1) candidates.push({ ref: first, end: first.reversed ? "end" : "start" });

  let blocked = "No corner of the other side can move without leaving the fold line.";
  for (const candidate of candidates) {
    const roleId = candidate.ref.piece;
    const piece: Piece | undefined = block.roles[roleId];
    if (!piece) continue;
    const edgeIndex = piece.edges.findIndex((edge) => edge.name === candidate.ref.edge);
    if (edgeIndex < 0) continue;
    const edge = piece.edges[edgeIndex]!;
    const count = piece.edges.length;
    const vertexEdge = candidate.end === "start" ? edgeIndex : (edgeIndex + 1) % count;
    const handles = handlesFor(roleId);
    const handle = vertexHandleAt(handles, vertexEdge);
    if (!handle) { blocked = "That corner is not one you can move."; continue; }
    const lock = handleAxisLock(piece, handle);
    const moving = candidate.end === "start" ? edgeStart(edge) : edgeEnd(edge);
    const fixed = candidate.end === "start" ? edgeEnd(edge) : edgeStart(edge);
    const wanted = edgeLength(edge) + need;
    if (!(wanted > 0.1)) { blocked = "The other side would have to become shorter than a fingernail."; continue; }
    const chord = distance(fixed, moving);
    // The corner slides along its own chord; on the fold it slides straight up or down instead.
    const direction: Point = lock.x
      ? { x: 0, y: 1 }
      : chord > 1e-9 ? { x: (moving.x - fixed.x) / chord, y: (moving.y - fixed.y) / chord } : { x: 1, y: 0 };
    const lengthAt = (t: number): number => {
      const moved = moveHandle(piece, handle, { x: moving.x + direction.x * t, y: moving.y + direction.y * t });
      return edgeLength(moved.edges[edgeIndex]!);
    };
    const found = nearestSeamRoot((t) => lengthAt(t) - wanted, Math.max(8, wanted));
    if (found === null) { blocked = `The ${plain(candidate.ref.edge)} edge cannot reach that length by moving one corner.`; continue; }
    const delta = { x: direction.x * found, y: direction.y * found };
    if (Math.hypot(delta.x, delta.y) < 1e-9) continue;
    // The corner is shared with the next edge, which may sit in other seams: never trade one broken seam for another.
    const moved: Block = { ...block, roles: { ...block.roles, [roleId]: moveHandle(piece, handle, { x: moving.x + delta.x, y: moving.y + delta.y }) } };
    const before = stitchChecks(block, block.stitches);
    const after = stitchChecks(moved, moved.stitches);
    const broken = after.flatMap((check, index) => before[index]!.ok && !check.ok ? [`seam ${index + 1} (${plain(check.name)})`] : []);
    if (broken.length > 0) {
      blocked = `Moving the ${plain(candidate.ref.edge)} corner would also break ${broken.join(" and ")}. Adjust that seam first or move the corner by hand.`;
      continue;
    }
    return {
      ok: true, roleId, anchorId: handle.id, delta,
      summary: `Moved the ${plain(candidate.ref.edge)} corner ${Math.abs(found).toFixed(2)} cm so seam ${pair.number} matches.`,
    };
  }
  return { ok: false, reason: blocked };
}

/** Finds the nearest matching displacement without bridging a discontinuity in the measured length. */
export function nearestSeamRoot(residual: (t: number) => number, span: number): number | null {
  if (!Number.isFinite(span)) return null;
  const probe = (t: number): number => {
    try {
      return residual(t);
    } catch {
      // A speculative move can produce geometry that cannot be measured.
      return NaN;
    }
  };
  const step = Math.max(0.05, span / 400);
  let best: number | null = null;
  const consider = (lo: number, hi: number, left: number): void => {
    let a = lo;
    let b = hi;
    let fa = left;
    for (let i = 0; i < 48; i++) {
      const mid = (a + b) / 2;
      const fm = probe(mid);
      if (!Number.isFinite(fm)) return;
      if (Math.sign(fm) === Math.sign(fa)) { a = mid; fa = fm; } else b = mid;
    }
    const root = (a + b) / 2;
    if (!(Math.abs(probe(root)) <= SEAM_MATCH_TOLERANCE_CM / 4)) return;
    if (best === null || Math.abs(root) < Math.abs(best)) best = root;
  };
  let previousT = -span;
  let previous = probe(previousT);
  for (let t = -span + step; t <= span + 1e-9; t += step) {
    const value = probe(t);
    if (Number.isFinite(previous) && Number.isFinite(value) && (previous === 0 || Math.sign(previous) !== Math.sign(value))) {
      consider(previousT, t, previous);
    }
    previousT = t;
    previous = value;
  }
  return best;
}

/** The outline edges of one side of a seam, as drawn: used to colour and number the seam on the surface. */
export function seamSideEdges(block: Block, side: Interface): { roleId: string; edge: Edge }[] {
  return side.edges.flatMap((ref) => {
    const piece = block.roles[ref.piece];
    if (!piece || !("edge" in ref)) return [];
    const edge = piece.edges.find((candidate) => candidate.name === ref.edge);
    return edge ? [{ roleId: ref.piece, edge }] : [];
  });
}
