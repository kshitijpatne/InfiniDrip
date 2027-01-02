// Notches and grainlines as *rules*, not saved points.
//
// A notch is "the point t% along edge E of piece P" — re-evaluated on every
// rebuild from the live geometry. That means:
//   - notches stay correct when any measurement changes
//   - they grade for free when Slice 14 runs the engine over a size table
//   - matched notches on two seams come from the *same* rule on both edges,
//     so they can never drift apart
//
// This file is pure engine: it knows how to derive a point on an edge.
// Which notches a t-shirt needs is recipe (tshirt-notches.ts).
//
// Convention: a notch is drawn as a small perpendicular tick on the sewing line.
// We give callers the point + the inward normal so they can draw the tick.

import { Point, cubicPoint } from "../geometry";
import { type Edge, type Piece, edgeLength, pieceEdge } from "../drafting/piece";

// ── Point on an edge at parameter t ∈ [0, 1] ────────────────────────────────

/** Sample a point at fractional position t along an edge. */
export function pointOnEdge(edge: Edge, t: number): Point {
  if (edge.kind === "line") {
    return {
      x: edge.start.x + (edge.end.x - edge.start.x) * t,
      y: edge.start.y + (edge.end.y - edge.start.y) * t,
    };
  }
  return cubicPoint(edge.curve, t);
}

/** Tangent direction at t along an edge (not normalised — callers normalise). */
function tangentOnEdge(edge: Edge, t: number): Point {
  const dt = 0.001;
  const t1 = Math.max(0, t - dt);
  const t2 = Math.min(1, t + dt);
  const p1 = pointOnEdge(edge, t1);
  const p2 = pointOnEdge(edge, t2);
  return { x: p2.x - p1.x, y: p2.y - p1.y };
}

/** Unit inward normal at t — perpendicular to the edge, pointing into the piece. */
export function normalOnEdge(edge: Edge, t: number): Point {
  const tan = tangentOnEdge(edge, t);
  const len = Math.hypot(tan.x, tan.y);
  // Rotate 90° clockwise to get the right-hand normal (inward for a CCW outline).
  return { x: tan.y / len, y: -tan.x / len };
}

// ── Notch descriptor ─────────────────────────────────────────────────────────

export interface NotchRule {
  readonly edgeName: string; // which edge the notch sits on
  readonly t: number;        // position along that edge, 0 = start, 1 = end
}

export interface Notch {
  readonly point: Point;   // where the notch sits on the sewing line
  readonly normal: Point;  // unit inward normal — tick extends outward (-normal)
}

/**
 * A named edge as the seam sews it. An edge a dart was cut into is several parts ("side", "side~d1"), and a rule
 * that says "t along side" means t of their sewn length together, not t of the first part alone.
 */
function sewnParts(piece: Piece, edgeName: string): Edge[] {
  const parts = piece.edges.filter((edge) => edge.name === edgeName || edge.name.startsWith(`${edgeName}~`));
  return parts.length > 0 ? parts : [pieceEdge(piece, edgeName)];
}

/** The part of a sewn edge at fractional position t of its whole length, and t within that part. */
function partAt(parts: readonly Edge[], t: number): { readonly edge: Edge; readonly t: number } {
  if (parts.length === 1) return { edge: parts[0]!, t };
  const lengths = parts.map((part) => edgeLength(part));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let remaining = Math.min(Math.max(t, 0), 1) * total;
  const within = (index: number): { readonly edge: Edge; readonly t: number } =>
    ({ edge: parts[index]!, t: lengths[index]! > 0 ? Math.min(remaining / lengths[index]!, 1) : 0 });
  const last = parts.length - 1;
  for (let index = 0; index < last; index++) {
    if (remaining <= lengths[index]!) return within(index);
    remaining -= lengths[index]!;
  }
  return within(last);
}

/** Resolve a rule against a live piece into a concrete notch. */
export function resolveNotch(piece: Piece, rule: NotchRule): Notch {
  const { edge, t } = partAt(sewnParts(piece, rule.edgeName), rule.t);
  return {
    point: pointOnEdge(edge, t),
    normal: normalOnEdge(edge, t),
  };
}

// ── Grainline descriptor ─────────────────────────────────────────────────────

export interface GrainlineRule {
  readonly topEdge: string;
  readonly topT: number;
  readonly bottomEdge: string;
  readonly bottomT: number;
  /** Opt in when the recipe requires grainline chevrons to follow a diagonal line. */
  readonly chevronsFollowGrainline?: boolean;
  /** Optional recipe resolver for a grainline that must follow live geometry
   * while retaining a specific direction, such as a vertical side-front grain. */
  readonly resolve?: (piece: Piece) => Grainline;
}

export interface Grainline {
  readonly top: Point;
  readonly bottom: Point;
}

/** Resolve a grainline rule against a live piece. */
export function resolveGrainline(piece: Piece, rule: GrainlineRule): Grainline {
  if (rule.resolve) return rule.resolve(piece);
  const top = partAt(sewnParts(piece, rule.topEdge), rule.topT);
  const bottom = partAt(sewnParts(piece, rule.bottomEdge), rule.bottomT);
  return { top: pointOnEdge(top.edge, top.t), bottom: pointOnEdge(bottom.edge, bottom.t) };
}

// ── SVG helpers ───────────────────────────────────────────────────────────────

const round = (n: number): number => Math.round(n * 1000) / 1000;

export interface GrainlineSegment {
  readonly start: Point;
  readonly end: Point;
}

interface GrainlineChevronGeometry {
  readonly topLeft: Point;
  readonly topRight: Point;
  readonly bottomLeft: Point;
  readonly bottomRight: Point;
}

function grainlineChevronGeometry(gl: Grainline, chevronSize: number): GrainlineChevronGeometry | null {
  const { top, bottom } = gl;
  const dx = bottom.x - top.x;
  const dy = bottom.y - top.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return null;

  const ux = dx / length;
  const uy = dy / length;
  const nx = -uy;
  const ny = ux;
  return {
    topLeft: { x: top.x + ux * chevronSize + nx * chevronSize, y: top.y + uy * chevronSize + ny * chevronSize },
    topRight: { x: top.x + ux * chevronSize - nx * chevronSize, y: top.y + uy * chevronSize - ny * chevronSize },
    bottomLeft: { x: bottom.x - ux * chevronSize + nx * chevronSize, y: bottom.y - uy * chevronSize + ny * chevronSize },
    bottomRight: { x: bottom.x - ux * chevronSize - nx * chevronSize, y: bottom.y - uy * chevronSize - ny * chevronSize },
  };
}

/** Resolve the grainline spine and its endpoint chevrons as line segments. */
export function grainlineMarkSegments(
  gl: Grainline,
  chevronSize: number,
  chevronsFollowGrainline = false,
): readonly GrainlineSegment[] {
  if (!chevronsFollowGrainline) {
    const centerX = (gl.top.x + gl.bottom.x) / 2;
    return [
      { start: gl.top, end: gl.bottom },
      { start: { x: centerX - chevronSize, y: gl.top.y + chevronSize }, end: gl.top },
      { start: { x: centerX + chevronSize, y: gl.top.y + chevronSize }, end: gl.top },
      { start: { x: centerX - chevronSize, y: gl.bottom.y - chevronSize }, end: gl.bottom },
      { start: { x: centerX + chevronSize, y: gl.bottom.y - chevronSize }, end: gl.bottom },
    ];
  }

  const geometry = grainlineChevronGeometry(gl, chevronSize);
  if (!geometry) return [{ start: gl.top, end: gl.bottom }];
  return [
    { start: gl.top, end: gl.bottom },
    { start: geometry.topLeft, end: gl.top },
    { start: gl.top, end: geometry.topRight },
    { start: geometry.bottomLeft, end: gl.bottom },
    { start: gl.bottom, end: geometry.bottomRight },
  ];
}

/** SVG for a single notch tick of length `len` cm. */
export function notchSvg(
  notch: Notch,
  len: number,
  stroke: string,
  strokeWidth: number
): string {
  const x1 = round(notch.point.x);
  const y1 = round(notch.point.y);
  const x2 = round(notch.point.x - notch.normal.x * len);
  const y2 = round(notch.point.y - notch.normal.y * len);
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ` +
    `stroke="${stroke}" stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke"/>`;
}

/** Chevron tips share the actual endpoints; wings follow the declared axis.
 * Only the home-print writer uses this; SVG, Projector and A0 keep their legacy bytes. */
export function grainlineChevronPoints(gl: Grainline, size: number): {
  readonly top: readonly [Point, Point, Point]; readonly bottom: readonly [Point, Point, Point];
} {
  const angle = Math.atan2(gl.bottom.x - gl.top.x, gl.bottom.y - gl.top.y);
  const along = { x: Math.sin(angle) * size, y: Math.cos(angle) * size };
  const across = { x: Math.cos(angle) * size, y: -Math.sin(angle) * size };
  return {
    top: [{ x: gl.top.x + along.x - across.x, y: gl.top.y + along.y - across.y }, gl.top,
      { x: gl.top.x + along.x + across.x, y: gl.top.y + along.y + across.y }],
    bottom: [{ x: gl.bottom.x - along.x - across.x, y: gl.bottom.y - along.y - across.y }, gl.bottom,
      { x: gl.bottom.x - along.x + across.x, y: gl.bottom.y - along.y + across.y }],
  };
}

/** SVG for a grainline with double-headed chevrons. */
export function grainlineSvg(
  gl: Grainline,
  stroke: string,
  strokeWidth: number,
  chevronSize: number,
  chevronsFollowGrainline = false,
): string {
  const { top: t, bottom: b } = gl;

  const line = `<line x1="${round(t.x)}" y1="${round(t.y)}" x2="${round(b.x)}" y2="${round(b.y)}" ` +
    `stroke="${stroke}" stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke"/>`;

  if (chevronsFollowGrainline) {
    const geometry = grainlineChevronGeometry(gl, chevronSize);
    // A zero-length opt-in rule has no direction to orient chevrons against.
    if (!geometry) return line;

    const chevronUp =
      `<path d="M ${round(geometry.topLeft.x)} ${round(geometry.topLeft.y)} L ${round(t.x)} ${round(t.y)} ` +
      `L ${round(geometry.topRight.x)} ${round(geometry.topRight.y)}" fill="none" stroke="${stroke}" ` +
      `stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke"/>`;

    const chevronDown =
      `<path d="M ${round(geometry.bottomLeft.x)} ${round(geometry.bottomLeft.y)} L ${round(b.x)} ${round(b.y)} ` +
      `L ${round(geometry.bottomRight.x)} ${round(geometry.bottomRight.y)}" fill="none" stroke="${stroke}" ` +
      `stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke"/>`;

    return line + chevronUp + chevronDown;
  }

  const c = chevronSize;
  const cx = (t.x + b.x) / 2;

  const chevronUp =
    `<path d="M ${round(cx - c)} ${round(t.y + c)} L ${round(cx)} ${round(t.y)} ` +
    `L ${round(cx + c)} ${round(t.y + c)}" fill="none" stroke="${stroke}" ` +
    `stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke"/>`;

  const chevronDown =
    `<path d="M ${round(cx - c)} ${round(b.y - c)} L ${round(cx)} ${round(b.y)} ` +
    `L ${round(cx + c)} ${round(b.y - c)}" fill="none" stroke="${stroke}" ` +
    `stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke"/>`;

  return line + chevronUp + chevronDown;
}
