// The freeform edit engine — pure geometry, no DOM.
//
// A drafted Piece is a closed loop of named edges. To edit it by hand we expose
// its movable points as *handles*:
//   • a VERTEX handle at each corner (where two edges meet), and
//   • two CONTROL handles for every curve edge (the Bézier "magnets").
//
// `moveHandle` returns a NEW piece with one handle dragged to a new spot — and,
// for a vertex, it moves BOTH edges that share that corner so the outline stays
// closed. That single primitive is what dart manipulation will later rotate
// around an apex; here it just follows the pointer.
//
// This engine is garment-agnostic: it moves points on any Piece and knows
// nothing about t-shirts. It also does not enforce the fold — freeform means
// freeform, so dragging a centre-fold vertex off x=0 is allowed (and on you).

import { Point, distance } from "../geometry";
import { Edge, Piece, edgeStart } from "../drafting";

export type Handle =
  | { readonly id: string; readonly kind: "vertex"; readonly edge: number; readonly pos: Point }
  | {
      readonly id: string;
      readonly kind: "control";
      readonly edge: number;
      readonly which: 1 | 2;
      readonly pos: Point;
    };

/** Every draggable point on a piece: a vertex per corner, two controls per curve. */
export function pieceHandles(piece: Piece): Handle[] {
  const out: Handle[] = [];
  piece.edges.forEach((e, i) => {
    out.push({ id: `v${i}`, kind: "vertex", edge: i, pos: edgeStart(e) });
    if (e.kind === "curve") {
      out.push({ id: `c${i}a`, kind: "control", edge: i, which: 1, pos: e.curve.control1 });
      out.push({ id: `c${i}b`, kind: "control", edge: i, which: 2, pos: e.curve.control2 });
    }
  });
  return out;
}

function withStart(e: Edge, p: Point): Edge {
  return e.kind === "line" ? { ...e, start: p } : { ...e, curve: { ...e.curve, start: p } };
}
function withEnd(e: Edge, p: Point): Edge {
  return e.kind === "line" ? { ...e, end: p } : { ...e, curve: { ...e.curve, end: p } };
}
function withControl(e: Edge, which: 1 | 2, p: Point): Edge {
  if (e.kind !== "curve") return e; // only curves have controls; guarded by the caller
  return which === 1
    ? { ...e, curve: { ...e.curve, control1: p } }
    : { ...e, curve: { ...e.curve, control2: p } };
}

/** Return a new piece with `handle` moved to `to` (a vertex moves both its edges). */
export function moveHandle(piece: Piece, handle: Handle, to: Point): Piece {
  const edges = piece.edges.slice();
  if (handle.kind === "control") {
    edges[handle.edge] = withControl(edges[handle.edge], handle.which, to);
  } else {
    const n = edges.length;
    const prev = (handle.edge - 1 + n) % n;
    edges[handle.edge] = withStart(edges[handle.edge], to); // this corner starts here…
    edges[prev] = withEnd(edges[prev], to); // …and the previous edge ends here
  }
  return { ...piece, edges };
}

/** The handle nearest to `p`, or null if the closest is still farther than `maxDist`. */
export function nearestHandle(
  handles: readonly Handle[],
  p: Point,
  maxDist: number
): Handle | null {
  let best: Handle | null = null;
  let bestD = maxDist;
  for (const h of handles) {
    const d = distance(h.pos, p);
    if (d <= bestD) {
      bestD = d;
      best = h;
    }
  }
  return best;
}

/** Handles that travel with edge `index`: its two end corners and, on a curve, both controls. */
export function edgeHandles(piece: Piece, handles: readonly Handle[], index: number): Handle[] {
  const next = (index + 1) % piece.edges.length;
  return handles.filter((h) => (h.kind === "vertex" ? h.edge === index || h.edge === next : h.edge === index));
}

/**
 * The control moves that lay a curve edge flat along its own chord (its controls at the third points). The edge stays
 * a curve with the same corners, so no topology changes; an edge that is already flat, or a line, needs no move.
 */
export function straightenEdgeMoves(
  piece: Piece,
  handles: readonly Handle[],
  index: number,
): { readonly anchorId: string; readonly delta: Point }[] {
  const edge = piece.edges[index];
  if (!edge || edge.kind !== "curve") return [];
  const { start, end } = edge.curve;
  const third = (fraction: number): Point => ({ x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction });
  return handles.flatMap((handle) => {
    if (handle.kind !== "control" || handle.edge !== index) return [];
    const to = third(handle.which === 1 ? 1 / 3 : 2 / 3);
    const delta = { x: to.x - handle.pos.x, y: to.y - handle.pos.y };
    return Math.hypot(delta.x, delta.y) < 1e-6 ? [] : [{ anchorId: handle.id, delta }];
  });
}

/** The middle of an edge, and the unit direction perpendicular to its chord (null for a zero-length edge). */
export function edgeMiddle(piece: Piece, index: number): { readonly at: Point; readonly normal: Point | null } {
  const e = piece.edges[index]!;
  const s = edgeStart(e);
  const f = e.kind === "curve" ? e.curve.end : e.end;
  const at = e.kind === "curve"
    ? { x: (s.x + 3 * e.curve.control1.x + 3 * e.curve.control2.x + f.x) / 8, y: (s.y + 3 * e.curve.control1.y + 3 * e.curve.control2.y + f.y) / 8 }
    : { x: (s.x + f.x) / 2, y: (s.y + f.y) / 2 };
  const length = distance(s, f);
  return { at, normal: length < 1e-9 ? null : { x: -(f.y - s.y) / length, y: (f.x - s.x) / length } };
}

export interface ViewBox {
  readonly minX: number;
  readonly minY: number;
  readonly w: number;
  readonly h: number;
}

/** The cm box the editor draws in: the piece's handles, padded by `margin` cm. */
export function editorViewBox(piece: Piece, margin = 4): ViewBox {
  const pts = pieceHandles(piece).map((h) => h.pos);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs) - margin;
  const minY = Math.min(...ys) - margin;
  return { minX, minY, w: Math.max(...xs) + margin - minX, h: Math.max(...ys) + margin - minY };
}

export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Map an on-screen pointer (clientX/Y within `rect`) to a cm point in `vb`. */
export function viewboxPointToCm(clientX: number, clientY: number, rect: Rect, vb: ViewBox): Point {
  return {
    x: vb.minX + ((clientX - rect.left) / rect.width) * vb.w,
    y: vb.minY + ((clientY - rect.top) / rect.height) * vb.h,
  };
}
