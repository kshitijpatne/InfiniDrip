// Moving and resizing artwork directly on a drawn piece.
//
// Pure: takes the saved placement, the piece's frame and its real print area, and returns what the placement
// would become — or the reason it cannot. Positions and the printed width move in 0.1 cm steps, so what the
// screen says is what gets saved. A mark the piece has no room for is refused, never nudged or shrunk to fit.

import type { Point } from "../geometry/point";
import { artworkInPiece, type PieceFrame } from "./piece-frames";
import { effectiveSize, type ArtworkPlacement } from "./placement";
import { checkMark, pieceClearanceText, type PrintArea } from "./print-area";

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

const judge = (start: ArtworkPlacement, next: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, role: string): ArtworkGesture => {
  if (area === null) return { placement: next, attempted: next, ok: true, message: "" };
  const result = checkMark(area, artworkInPiece(next, frame));
  if (result.ok) return { placement: next, attempted: next, ok: true, message: "" };
  return { placement: start, attempted: next, ok: false, message: pieceClearanceText(result, start.id, role) };
};

/** Where the artwork's centre is, measured from the centre of its piece's cut box. */
export const artworkCentre = (p: ArtworkPlacement, frame: PieceFrame): Point => ({
  x: (frame.minX + frame.maxX) / 2 + p.transform.dx,
  y: (frame.minY + frame.maxY) / 2 + p.transform.dy,
});

/** Move by a pointer or key movement of `delta` cm from the saved position. */
export function moveArtwork(start: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, delta: Point, role: string): ArtworkGesture {
  const next: ArtworkPlacement = {
    ...start, transform: { ...start.transform, dx: tenth(start.transform.dx + delta.x), dy: tenth(start.transform.dy + delta.y) },
  };
  return judge(start, next, frame, area, role);
}

/** Resize about the centre so the printed width follows a pointer at `pointer` (piece centimetres). */
export function resizeArtwork(start: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, pointer: Point, role: string): ArtworkGesture {
  const size = effectiveSize(start);
  const centre = artworkCentre(start, frame);
  const reach = Math.hypot(size.widthCm / 2, size.heightCm / 2);
  if (!(reach > 0) || !(start.widthCm > 0)) return { placement: start, attempted: start, ok: true, message: "" };
  const ratio = Math.hypot(pointer.x - centre.x, pointer.y - centre.y) / reach;
  return printAt(start, frame, area, size.widthCm * ratio, role);
}

/** Make the printed width `widthCm` (a whole tenth, at least the minimum), keeping the centre and the proportions. */
function printAt(start: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, widthCm: number, role: string): ArtworkGesture {
  const width = Math.max(MIN_PRINTED_WIDTH_CM, tenth(widthCm));
  const next: ArtworkPlacement = { ...start, transform: { ...start.transform, scale: micro(width / start.widthCm) } };
  return judge(start, next, frame, area, role);
}

/** Grow or shrink the printed width by `deltaCm` (keyboard steps). */
export function resizeArtworkBy(start: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, deltaCm: number, role: string): ArtworkGesture {
  if (!(start.widthCm > 0)) return { placement: start, attempted: start, ok: true, message: "" };
  return printAt(start, frame, area, effectiveSize(start).widthCm + deltaCm, role);
}

/** How much of the picture's canvas the visible ink covers, 0–1 each way (measured from the file, never saved). */
export interface InkShare {
  readonly w: number;
  readonly h: number;
}

/** What the saved numbers say, in plain words: printed size and where it sits on the piece. When the ink was
 *  measured, the visible mark is named too: the box is the file canvas, the mark is what shows. */
export function artworkReadout(p: ArtworkPlacement, ink?: InkShare | null): string {
  const size = effectiveSize(p);
  const across = tenth(p.transform.dx);
  const down = tenth(p.transform.dy);
  const side = (value: number, plus: string, minus: string): string =>
    value === 0 ? "" : `${Math.abs(value).toFixed(1)} cm ${value > 0 ? plus : minus}`;
  const place = [side(across, "right", "left"), side(down, "down", "up")].filter(Boolean).join(", ");
  const visible = ink && ink.w > 0 && ink.h > 0 && (ink.w < 0.995 || ink.h < 0.995)
    ? `, visible mark ${(size.widthCm * ink.w).toFixed(1)} × ${(size.heightCm * ink.h).toFixed(1)} cm` : "";
  return `Printed ${size.widthCm.toFixed(1)} × ${size.heightCm.toFixed(1)} cm${visible}` +
    (place ? `, ${place} of the piece centre` : ", at the piece centre");
}
