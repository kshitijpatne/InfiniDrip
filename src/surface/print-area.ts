// Where a logo can be printed on the Tee front: a continuous clearance check
// against the drafted front piece itself (D2). The mark keeps 1 cm from every
// sewn seam and 3 cm above the hem edge. Centre front is a fold, not a limit.
//
// Straight seams are measured exactly. For a curved seam, a sub-curve lies in
// the convex hull of its control points, so the distance to that hull is a true
// lower bound; the curve is halved until each bound is within TAU of an
// attained distance or already clear. A mark is admitted only if every lower
// bound is >= clearance - EPS, so an admitted mark is never closer than
// clearance - 0.0005 cm to any seam. Nothing here moves or resizes a logo.

import type { Piece } from "../drafting/piece";
import type { CubicBezier } from "../geometry";
import { cm1, markCorners, type LogoPlacement, type Pt } from "./tee-logo";

export const SEAM_CLEARANCE_CM = 1;
export const HEM_CLEARANCE_CM = 3;
const TAU = 1e-4;
const EPS = 5e-4;
const MAX_SPLITS = 40000;

type Seam = "neck seam" | "shoulder seam" | "armhole seam" | "raglan seam" | "side seam" | "hem" | "seam";
type Side = "wearer's left" | "wearer's right" | "";

interface Element {
  readonly seam: Seam;
  readonly side: Side;
  readonly clearance: number;
  /** Two points for a straight seam, four for a curve. */
  readonly points: readonly Pt[];
}

export interface PrintArea {
  readonly elements: readonly Element[];
  /** The whole front as a fine polygon, for the inside/outside question only. */
  readonly outline: readonly Pt[];
  /** The centre-front neck seam point is (0, neckY). */
  readonly neckY: number;
}

export type ClearanceResult =
  | { readonly ok: true }
  | {
    readonly ok: false;
    readonly seam: Seam;
    readonly side: Side;
    readonly clearance: number;
    /** How much closer than allowed, in cm. */
    readonly shortBy: number;
    readonly outside: boolean;
    /** The nearest point of the mark and of the seam, in neck-point coordinates. */
    readonly from: Pt;
    readonly to: Pt;
  };

const seamOf = (name: string): Seam => name.startsWith("neckline") ? "neck seam"
  : name === "shoulder" ? "shoulder seam" : name === "armhole" ? "armhole seam"
    : name === "raglan" ? "raglan seam" : name === "side" ? "side seam" : /hem|cuff/i.test(name) ? "hem" : "seam";

const cubicPoints = (curve: CubicBezier): readonly Pt[] => [curve.start, curve.control1, curve.control2, curve.end];

const bezierAt = (p: readonly Pt[], t: number): Pt => {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p[0]!.x + b * p[1]!.x + c * p[2]!.x + d * p[3]!.x,
    y: a * p[0]!.y + b * p[1]!.y + c * p[2]!.y + d * p[3]!.y,
  };
};

/** Build the print area from the drafted half front (cut on the fold). */
export function teePrintArea(front: Piece): PrintArea {
  const fold = front.edges.find((edge) => edge.name === "centerFront");
  if (!fold || fold.kind !== "line") throw new Error("The Tee front has no centre-front fold.");
  const neckY = Math.min(fold.start.y, fold.end.y);
  const elements: Element[] = [];
  const half: Pt[] = [];
  const shift = (p: Pt): Pt => ({ x: p.x, y: p.y - neckY });
  for (const edge of front.edges) {
    if (edge === fold) continue;
    const points = (edge.kind === "line" ? [edge.start, edge.end] : cubicPoints(edge.curve)).map(shift);
    const seam = seamOf(edge.name);
    const clearance = seam === "hem" ? HEM_CLEARANCE_CM : SEAM_CLEARANCE_CM;
    const sided = seam !== "neck seam" && seam !== "hem";
    elements.push({ seam, side: sided ? "wearer's left" : "", clearance, points });
    elements.push({
      seam, side: sided ? "wearer's right" : "", clearance, points: points.map((p) => ({ x: -p.x, y: p.y })),
    });
    if (points.length === 2) half.push(points[0]!);
    else for (let i = 0; i < 256; i++) half.push(bezierAt(points, i / 256));
  }
  const hemFold = shift(fold.start.y > fold.end.y ? fold.start : fold.end);
  const outline = [...half, hemFold, ...half.map((p) => ({ x: -p.x, y: p.y })).reverse()];
  return { elements, outline, neckY };
}

/** The print area of ANY piece, in the piece's own drafting-plane centimetres (the plane placements are measured in).
 * Every sewn edge keeps its clearance (1 cm from a seam, 3 cm from a hem or cuff); a fold is not a limit, and the
 * other half of a piece cut on the fold counts too. The same judgement the Tee front gets, for every garment. */
export function piecePrintArea(piece: Piece, isFold: (name: string) => boolean): PrintArea {
  const edges = piece.edges;
  const foldAt = piece.onFold ? edges.findIndex((edge) => isFold(edge.name) && edge.kind === "line") : -1;
  const fold = foldAt >= 0 ? edges[foldAt]! : null;
  const foldX = fold && fold.kind === "line" ? fold.start.x : 0;
  const mirror = (p: Pt): Pt => ({ x: 2 * foldX - p.x, y: p.y });
  // Walk the outline starting just after the fold so the fold point closes the shape.
  const ordered = fold ? [...edges.slice(foldAt + 1), ...edges.slice(0, foldAt)] : [...edges];
  const elements: Element[] = [];
  const walk: Pt[] = [];
  for (const edge of ordered) {
    const points = edge.kind === "line" ? [edge.start, edge.end] : cubicPoints(edge.curve);
    const seam = seamOf(edge.name);
    const clearance = seam === "hem" ? HEM_CLEARANCE_CM : SEAM_CLEARANCE_CM;
    const sided = fold !== null && seam !== "neck seam" && seam !== "hem";
    elements.push({ seam, side: sided ? "wearer's left" : "", clearance, points });
    if (fold) elements.push({ seam, side: sided ? "wearer's right" : "", clearance, points: points.map(mirror) });
    if (points.length === 2) walk.push(points[0]!);
    else for (let i = 0; i < 256; i++) walk.push(bezierAt(points, i / 256));
  }
  const last = ordered[ordered.length - 1];
  const closing = last ? (last.kind === "line" ? last.end : last.curve.end) : null;
  const outline = fold && closing
    ? [...walk, closing, ...walk.map(mirror).reverse()]
    : walk;
  return { elements, outline, neckY: 0 };
}

/* ── Exact distances between a convex mark and one seam ─────────────────── */

interface Near { readonly d: number; readonly p: Pt; readonly q: Pt }

const orient = (p: Pt, q: Pt, r: Pt): number => {
  const v = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return Math.abs(v) < 1e-12 ? 0 : v > 0 ? 1 : -1;
};

const between = (p: Pt, q: Pt, r: Pt): boolean =>
  Math.min(p.x, r.x) - 1e-12 <= q.x && q.x <= Math.max(p.x, r.x) + 1e-12
  && Math.min(p.y, r.y) - 1e-12 <= q.y && q.y <= Math.max(p.y, r.y) + 1e-12;

const meet = (a: Pt, b: Pt, c: Pt, d: Pt): boolean => {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && between(a, c, b)) || (o2 === 0 && between(a, d, b))
    || (o3 === 0 && between(c, a, d)) || (o4 === 0 && between(c, b, d));
};

const nearestOn = (p: Pt, a: Pt, b: Pt): Pt => {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const length = vx * vx + vy * vy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / length)) : 0;
  return { x: a.x + t * vx, y: a.y + t * vy };
};

const apart = (p: Pt, q: Pt): number => Math.hypot(p.x - q.x, p.y - q.y);

/** Point inside or on a convex polygon. */
const inConvex = (p: Pt, polygon: readonly Pt[]): boolean => {
  let sign = 0;
  for (let i = 0; i < polygon.length; i++) {
    const side = orient(polygon[i]!, polygon[(i + 1) % polygon.length]!, p);
    if (side === 0) continue;
    if (sign === 0) sign = side;
    else if (side !== sign) return false;
  }
  return true;
};

function pointToMark(mark: readonly Pt[], q: Pt): Near {
  if (inConvex(q, mark)) return { d: 0, p: q, q };
  let best: Near | null = null;
  for (let i = 0; i < mark.length; i++) {
    const p = nearestOn(q, mark[i]!, mark[(i + 1) % mark.length]!);
    const d = apart(p, q);
    if (!best || d < best.d) best = { d, p, q };
  }
  return best!;
}

function segmentToMark(mark: readonly Pt[], a: Pt, b: Pt): Near {
  if (inConvex(a, mark)) return { d: 0, p: a, q: a };
  if (inConvex(b, mark)) return { d: 0, p: b, q: b };
  let best: Near | null = null;
  const keep = (p: Pt, q: Pt): void => {
    const d = apart(p, q);
    if (!best || d < best.d) best = { d, p, q };
  };
  for (let i = 0; i < mark.length; i++) {
    const c = mark[i]!;
    const e = mark[(i + 1) % mark.length]!;
    if (meet(c, e, a, b)) {
      const p = nearestOn(a, c, e);
      return { d: 0, p, q: p };
    }
    keep(c, nearestOn(c, a, b));
    keep(e, nearestOn(e, a, b));
    keep(nearestOn(a, c, e), a);
    keep(nearestOn(b, c, e), b);
  }
  return best!;
}

function hull(points: readonly Pt[]): Pt[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (o: Pt, a: Pt, b: Pt): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const side = (list: readonly Pt[]): Pt[] => {
    const out: Pt[] = [];
    for (const p of list) {
      while (out.length >= 2 && turn(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...side(sorted), ...side([...sorted].reverse())];
}

/** Distance from the mark to a convex polygon: zero when they touch. */
function hullDistance(mark: readonly Pt[], polygon: readonly Pt[]): number {
  if (polygon.length >= 3 && mark.some((corner) => inConvex(corner, polygon))) return 0;
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    best = Math.min(best, segmentToMark(mark, polygon[i]!, polygon[(i + 1) % polygon.length]!).d);
  }
  return best;
}

const halve = (p: readonly Pt[]): readonly [readonly Pt[], readonly Pt[]] => {
  const m = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const a = m(p[0]!, p[1]!);
  const b = m(p[1]!, p[2]!);
  const c = m(p[2]!, p[3]!);
  const d = m(a, b);
  const e = m(b, c);
  const f = m(d, e);
  return [[p[0]!, a, d, f], [f, e, c, p[3]!]];
};

/** `lo` is a certified lower bound on the distance; `near` an attained one. */
function curveToMark(mark: readonly Pt[], curve: readonly Pt[], threshold: number): { lo: number; near: Near } {
  let near = pointToMark(mark, curve[0]!);
  const end = pointToMark(mark, curve[3]!);
  if (end.d < near.d) near = end;
  let lo = Infinity;
  let splits = 0;
  const stack = [curve];
  while (stack.length) {
    const part = stack.pop()!;
    const bound = hullDistance(mark, hull(part));
    if (bound >= threshold || bound >= near.d - TAU || ++splits > MAX_SPLITS) {
      lo = Math.min(lo, bound);
      continue;
    }
    const middle = pointToMark(mark, bezierAt(part, 0.5));
    if (middle.d < near.d) near = middle;
    stack.push(...halve(part));
  }
  return { lo: Math.min(lo, near.d), near };
}

const insideOutline = (p: Pt, outline: readonly Pt[]): boolean => {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i]!;
    const b = outline[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

/** Judge a convex mark given in neck-point coordinates. */
export function checkMark(area: PrintArea, mark: readonly Pt[]): ClearanceResult {
  // Saved numbers can name a mark far larger than any Tee; it is judged, never clamped.
  const centre = {
    x: mark.reduce((sum, p) => sum + p.x, 0) / mark.length,
    y: mark.reduce((sum, p) => sum + p.y, 0) / mark.length,
  };
  const outside = !insideOutline(centre, area.outline);
  let worst: { element: Element; near: Near; shortBy: number } | null = null;
  for (const element of area.elements) {
    const threshold = element.clearance - EPS;
    let lo: number;
    let near: Near;
    if (element.points.length === 2) {
      near = segmentToMark(mark, element.points[0]!, element.points[1]!);
      lo = near.d;
    } else ({ lo, near } = curveToMark(mark, element.points, threshold));
    // A mark that does not cross the seam but sits wholly beyond it is caught by `outside`.
    if (lo >= threshold) continue;
    const shortBy = Math.max(0, element.clearance - near.d);
    if (!worst || shortBy > worst.shortBy) worst = { element, near, shortBy };
  }
  if (worst) {
    const { element, near, shortBy } = worst;
    return {
      ok: false, seam: element.seam, side: element.side, clearance: element.clearance,
      shortBy, outside, from: near.p, to: near.q,
    };
  }
  if (!outside) return { ok: true };
  return { ok: false, seam: "seam", side: "", clearance: SEAM_CLEARANCE_CM, shortBy: 0, outside, from: centre, to: centre };
}

export const checkPlacement = (area: PrintArea, placement: LogoPlacement): ClearanceResult =>
  checkMark(area, markCorners(placement));

/** One local sentence naming the seam, the side and the shortfall. */
export function clearanceText(result: ClearanceResult): string {
  if (result.ok) return "";
  const where = result.side ? `${result.seam} (${result.side})` : result.seam;
  if (result.outside) return "Part of the logo is off the Tee front. Move it onto the Tee.";
  if (result.seam === "hem") {
    return `Too close to the hem: keep ${HEM_CLEARANCE_CM} cm above the hem edge (short by ${cm1(Math.max(0.1, result.shortBy))} cm).`;
  }
  const rule = result.seam === "neck seam" ? `keep ${SEAM_CLEARANCE_CM} cm below the neck seam`
    : `keep ${SEAM_CLEARANCE_CM} cm away`;
  return `Too close to the ${result.seam === "neck seam" ? "neckband" : where}: ${rule} (short by ${cm1(Math.max(0.1, result.shortBy))} cm).`;
}

/** The same verdict in words for artwork on any piece, named by its piece role. */
export function pieceClearanceText(result: ClearanceResult, name: string, role: string): string {
  if (result.ok) return "";
  const shortBy = cm1(Math.max(0.1, result.shortBy));
  if (result.outside) return `Part of artwork "${name}" is off the ${role} piece. Move it onto the piece.`;
  if (result.seam === "hem") {
    return `Artwork "${name}" is too close to the hem: keep ${HEM_CLEARANCE_CM} cm clear of the edge (short by ${shortBy} cm).`;
  }
  const where = result.side ? `${result.seam} (${result.side})` : result.seam;
  return `Artwork "${name}" is too close to the ${where}: keep ${SEAM_CLEARANCE_CM} cm away (short by ${shortBy} cm).`;
}

const tenth = (value: number): number => Math.round(value * 10) / 10;

/** The nearest spot (0.1 cm steps) where the same size fits, or null. Offered
 * on a click only. */
export function nearestFit(area: PrintArea, placement: LogoPlacement): LogoPlacement | null {
  for (let radius = 0.1; radius <= 20; radius += radius < 2 ? 0.1 : 0.5) {
    let best: { d: number; placement: LogoPlacement } | null = null;
    for (let k = 0; k < 32; k++) {
      const angle = (k / 32) * Math.PI * 2;
      const next = {
        ...placement,
        acrossCm: tenth(placement.acrossCm + Math.cos(angle) * radius),
        downCm: tenth(placement.downCm + Math.sin(angle) * radius),
      };
      if (!checkPlacement(area, next).ok) continue;
      const d = Math.hypot(next.acrossCm - placement.acrossCm, next.downCm - placement.downCm);
      if (!best || d < best.d) best = { d, placement: next };
    }
    if (best) return best.placement;
  }
  return null;
}

/** The largest size (shape kept) that fits with the same top-middle, or null.
 * Offered on a click only. */
export function largestFit(area: PrintArea, placement: LogoPlacement): LogoPlacement | null {
  const ratio = placement.heightCm / placement.widthCm;
  const sized = (widthCm: number): LogoPlacement => ({ ...placement, widthCm, heightCm: widthCm * ratio });
  let low = 0.5;
  let high = placement.widthCm;
  if (!checkPlacement(area, sized(low)).ok) return null;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (checkPlacement(area, sized(mid)).ok) low = mid;
    else high = mid;
  }
  const width = Math.floor(low * 10) / 10;
  return width >= 0.5 && checkPlacement(area, sized(width)).ok ? sized(width) : null;
}
