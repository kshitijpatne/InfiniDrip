// Moving and resizing artwork directly on a drawn piece.
//
// Pure: takes the saved placement, the piece's frame and its real print area, and returns what the placement
// would become — or the reason it cannot. Positions and the printed width move in 0.1 cm steps, so what the
// screen says is what gets saved. A mark the piece has no room for is refused, never nudged or shrunk to fit.
// When the picture's visible ink has been measured, the visible mark is what is sized, placed and judged: the
// saved numbers still describe the file canvas, so a saved project keeps its meaning.

import type { Point } from "../geometry/point";
import { artworkInPiece, type PieceFrame } from "./piece-frames";
import { effectiveSize, type ArtworkPlacement } from "./placement";
import { checkMark, pieceClearanceText, type PrintArea } from "./print-area";
import { inkCentreOffset, inkIsSmaller, visibleOffset, visibleSize, type InkShare } from "./ink-box";

export type { InkShare } from "./ink-box";

export interface ArtworkGesture {
  /** The placement with the gesture applied. Equals the start when the gesture is refused. */
  readonly placement: ArtworkPlacement;
  /** What the pointer asked for, even when it is refused: the drawing shows it while the gesture is live. */
  readonly attempted: ArtworkPlacement;
  readonly ok: boolean;
  /** Why the gesture is refused, in everyday words; empty when it is fine. */
  readonly message: string;
}

/** The smallest printed width a drag can reach. */
export const MIN_PRINTED_WIDTH_CM = 0.5;

const tenth = (n: number): number => Math.round(n * 10) / 10;
const micro = (n: number): number => Math.round(n * 1e6) / 1e6;

const judge = (start: ArtworkPlacement, next: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, role: string, ink?: InkShare | null): ArtworkGesture => {
  if (area === null) return { placement: next, attempted: next, ok: true, message: "" };
  const result = checkMark(area, artworkInPiece(next, frame, ink));
  if (result.ok) return { placement: next, attempted: next, ok: true, message: "" };
  return { placement: start, attempted: next, ok: false, message: pieceClearanceText(result, start.id, role) };
};

/** Where the artwork's centre is, measured from the centre of its piece's cut box. */
export const artworkCentre = (p: ArtworkPlacement, frame: PieceFrame): Point => ({
  x: (frame.minX + frame.maxX) / 2 + p.transform.dx,
  y: (frame.minY + frame.maxY) / 2 + p.transform.dy,
});

/** Move by a pointer or key movement of `delta` cm from the saved position. */
export function moveArtwork(start: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, delta: Point, role: string, ink?: InkShare | null): ArtworkGesture {
  if (inkIsSmaller(ink)) {
    // The visible mark moves in whole tenths from the piece centre; the canvas follows it.
    const shift = inkCentreOffset(start, ink);
    const next: ArtworkPlacement = {
      ...start, transform: {
        ...start.transform,
        dx: micro(tenth(start.transform.dx + shift.x + delta.x) - shift.x),
        dy: micro(tenth(start.transform.dy + shift.y + delta.y) - shift.y),
      },
    };
    return judge(start, next, frame, area, role, ink);
  }
  const next: ArtworkPlacement = {
    ...start, transform: { ...start.transform, dx: tenth(start.transform.dx + delta.x), dy: tenth(start.transform.dy + delta.y) },
  };
  return judge(start, next, frame, area, role);
}

/** Resize about the centre so the printed width follows a pointer at `pointer` (piece centimetres). */
export function resizeArtwork(start: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, pointer: Point, role: string, ink?: InkShare | null): ArtworkGesture {
  const marked = inkIsSmaller(ink);
  const size = marked ? visibleSize(start, ink) : effectiveSize(start);
  const canvasCentre = artworkCentre(start, frame);
  const shift = marked ? inkCentreOffset(start, ink) : { x: 0, y: 0 };
  const centre = { x: canvasCentre.x + shift.x, y: canvasCentre.y + shift.y };
  const reach = Math.hypot(size.widthCm / 2, size.heightCm / 2);
  if (!(reach > 0) || !(start.widthCm > 0)) return { placement: start, attempted: start, ok: true, message: "" };
  const ratio = Math.hypot(pointer.x - centre.x, pointer.y - centre.y) / reach;
  return printAt(start, frame, area, size.widthCm * ratio, role, ink);
}

/** Make the printed width `widthCm` (a whole tenth, at least the minimum), keeping the centre and the proportions.
 *  With measured ink the width is the visible mark's, and the visible mark's centre stays where it is. */
function printAt(start: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, widthCm: number, role: string, ink?: InkShare | null): ArtworkGesture {
  const width = tenth(widthCm);
  if (width < MIN_PRINTED_WIDTH_CM) return {
    placement: start, attempted: start, ok: false, message: "Keep the printed width at least 0.5 cm."
  };
  if (inkIsSmaller(ink)) {
    const scale = micro(width / ink.w / start.widthCm);
    const grow = scale / start.transform.scale;
    const shift = inkCentreOffset(start, ink);
    const next: ArtworkPlacement = {
      ...start, transform: {
        ...start.transform, scale,
        dx: micro(start.transform.dx + shift.x - shift.x * grow),
        dy: micro(start.transform.dy + shift.y - shift.y * grow),
      },
    };
    return judge(start, next, frame, area, role, ink);
  }
  const next: ArtworkPlacement = { ...start, transform: { ...start.transform, scale: micro(width / start.widthCm) } };
  return judge(start, next, frame, area, role);
}

/** Grow or shrink the printed width by `deltaCm` (keyboard steps). */
export function resizeArtworkBy(start: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, deltaCm: number, role: string, ink?: InkShare | null): ArtworkGesture {
  if (!(start.widthCm > 0)) return { placement: start, attempted: start, ok: true, message: "" };
  const current = inkIsSmaller(ink) ? visibleSize(start, ink).widthCm : effectiveSize(start).widthCm;
  return printAt(start, frame, area, current + deltaCm, role, ink);
}

/** What the saved numbers say, in plain words: printed size and where it sits on the piece. When the ink was
 *  measured, the visible mark is named too: the box is the file canvas, the mark is what shows. */
export function artworkReadout(p: ArtworkPlacement, ink?: InkShare | null): string {
  const size = effectiveSize(p);
  // With measured ink the place named is the visible mark's, as the person sees and moves it.
  const where = inkIsSmaller(ink) ? visibleOffset(p, ink) : { x: p.transform.dx, y: p.transform.dy };
  const across = tenth(where.x);
  const down = tenth(where.y);
  const side = (value: number, plus: string, minus: string): string =>
    value === 0 ? "" : `${Math.abs(value).toFixed(1)} cm ${value > 0 ? plus : minus}`;
  const place = [side(across, "right", "left"), side(down, "down", "up")].filter(Boolean).join(", ");
  const box = `${size.widthCm.toFixed(1)} \u00d7 ${size.heightCm.toFixed(1)} cm`;
  const reading = inkIsSmaller(ink)
    ? `Visible mark ${(size.widthCm * ink.w).toFixed(1)} \u00d7 ${(size.heightCm * ink.h).toFixed(1)} cm (picture box ${box})`
    : "Printed " + box;
  return reading +
    (place ? `, ${place} of the piece centre` : ", at the piece centre");
}
