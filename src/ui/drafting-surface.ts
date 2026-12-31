// The camera of the drafting surface. Between explicit view events a drawing keeps
// one pixel scale and one anchor point, so an edit changes only the drawing.
// Everything here is screen pixels; none of it reaches geometry or exports.

/** [minX, minY, width, height] in the drawing's own units. */
export type ViewBox = readonly [number, number, number, number];

/** Which point stays put: the drawing's own origin (pattern pieces are laid out
 * from it) or its horizontal centre (figures are centred in their view box). */
export type DrawingAnchor = "origin" | "centre";

export interface DrawingFrame {
  /** Screen pixels per drawing unit. */
  readonly k: number;
  /** Anchor, measured right of the left edge of the column the drawing sits in. */
  readonly x: number;
  /** Drawing y = 0, measured below the drawing's unshifted top. */
  readonly y: number;
}

const anchorX = ([minX, , width]: ViewBox, anchor: DrawingAnchor): number =>
  anchor === "origin" ? 0 : minX + width / 2;

export function viewBoxOf(svg: Element): ViewBox {
  const values = (svg.getAttribute("viewBox") ?? "").trim().split(/[ ,]+/).map(Number);
  return values.length === 4 && values.every(Number.isFinite) && values[2]! > 0 && values[3]! > 0
    ? [values[0]!, values[1]!, values[2]!, values[3]!] : [0, 0, 100, 100];
}

/** The camera for a drawing fitted at `width` pixels, centred in its column. */
export function frameDrawing(viewBox: ViewBox, width: number, columnWidth: number, anchor: DrawingAnchor): DrawingFrame {
  const k = width / viewBox[2];
  const left = Math.max(0, (columnWidth - width) / 2);
  return { k, x: left + (anchorX(viewBox, anchor) - viewBox[0]) * k, y: -viewBox[1] * k };
}

/** Size and offsets that show the current drawing through a held camera. */
export function placeDrawing(viewBox: ViewBox, frame: DrawingFrame, anchor: DrawingAnchor):
{ readonly width: number; readonly height: number; readonly left: number; readonly top: number } {
  return {
    width: viewBox[2] * frame.k,
    height: viewBox[3] * frame.k,
    left: frame.x - (anchorX(viewBox, anchor) - viewBox[0]) * frame.k,
    top: frame.y + viewBox[1] * frame.k,
  };
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The camera that shows a drawing at this scale with these offsets: placeDrawing reversed. */
export function frameAt(viewBox: ViewBox, k: number, at: { readonly left: number; readonly top: number },
  anchor: DrawingAnchor): DrawingFrame {
  return { k, x: at.left + (anchorX(viewBox, anchor) - viewBox[0]) * k, y: at.top - viewBox[1] * k };
}

/** A viewport cannot scroll before its origin. This is how far the drawings must move,
 * together, for none of them to start there; the held camera itself does not change.
 * Under half a pixel nothing is hidden, so rounding never nudges a held drawing. */
export function reachableShift(placements: readonly { readonly left: number; readonly top: number }[]): Point {
  const past = (starts: readonly number[]): number => {
    const over = -Math.min(0, ...starts);
    return over < 0.5 ? 0 : over;
  };
  return { x: past(placements.map((at) => at.left)), y: past(placements.map((at) => at.top)) };
}

/** Zoom by `ratio` about the viewport's centre. A scrolled-content point q moves to
 * ratio * q + shift and the viewport scrolls to `scroll`, so the drawing and the grid
 * take one and the same similarity on screen. The shift is what scrolling alone cannot
 * express: a scroll position is never negative. */
export function zoomAbout(ratio: number, scroll: Point, centre: Point, least: Point = { x: 0, y: 0 }):
{ readonly scroll: Point; readonly shift: Point } {
  const axis = (from: number, middle: number, atLeast: number): [number, number] => {
    const wanted = ratio * from + (ratio - 1) * middle;
    const shift = Math.max(0, atLeast, -wanted);
    return [wanted + shift, shift];
  };
  const [x, shiftX] = axis(scroll.x, centre.x, least.x);
  const [y, shiftY] = axis(scroll.y, centre.y, least.y);
  return { scroll: { x, y }, shift: { x: shiftX, y: shiftY } };
}
