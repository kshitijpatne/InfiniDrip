// The visible ink of a picture, placed on a piece.
//
// A picture's file canvas is usually larger than the mark that prints: transparent margins print nothing.
// Where the ink has been measured (from the file, never guessed), the visible mark is what has to clear
// the seams and the hem and what the printed size and position are judged by. The saved numbers still
// describe the file canvas, so saved projects keep their meaning; this module only reads through them.

import { point, type Point } from "../geometry/point";
import { rotatePoint } from "../geometry/rotate";
import { effectiveSize, type ArtworkPlacement } from "./placement";

/** How much of the picture's canvas the visible ink covers (w, h) and where it starts (x, y), each 0–1 of the
 *  canvas from its top left. Measured from the file; never saved. Without x and y the ink is taken as centred. */
export interface InkShare {
  readonly w: number;
  readonly h: number;
  readonly x?: number;
  readonly y?: number;
}

const tenth = (n: number): number => Math.round(n * 10) / 10;

/** The ink's left and top as shares of the canvas. */
const inkOrigin = (ink: InkShare): { readonly x: number; readonly y: number } =>
  ({ x: ink.x ?? (1 - ink.w) / 2, y: ink.y ?? (1 - ink.h) / 2 });

/** True when the ink is smaller than the canvas, so it makes a difference to any judgement. */
export const inkIsSmaller = (ink: InkShare | null | undefined): ink is InkShare =>
  ink != null && ink.w > 0 && ink.h > 0 && (ink.w < 0.995 || ink.h < 0.995);

/** The visible mark's printed size in cm. */
export function visibleSize(p: ArtworkPlacement, ink: InkShare): { widthCm: number; heightCm: number } {
  const size = effectiveSize(p);
  return { widthCm: size.widthCm * ink.w, heightCm: size.heightCm * ink.h };
}

/** Where the visible mark's centre sits from the placement's (canvas) centre, turned with the artwork. */
export function inkCentreOffset(p: ArtworkPlacement, ink: InkShare): Point {
  const size = effectiveSize(p);
  const origin = inkOrigin(ink);
  const local = point((origin.x + ink.w / 2 - 0.5) * size.widthCm, (origin.y + ink.h / 2 - 0.5) * size.heightCm);
  return rotatePoint(local, point(0, 0), (p.transform.rotationDeg * Math.PI) / 180);
}

/** Corners of the visible mark when the canvas centre is at `centre`: scaled, turned with the artwork. */
export function inkCornersAt(p: ArtworkPlacement, centre: Point, ink: InkShare): Point[] {
  const size = effectiveSize(p);
  const origin = inkOrigin(ink);
  const left = (origin.x - 0.5) * size.widthCm;
  const right = (origin.x + ink.w - 0.5) * size.widthCm;
  const top = (origin.y - 0.5) * size.heightCm;
  const bottom = (origin.y + ink.h - 0.5) * size.heightCm;
  const angle = (p.transform.rotationDeg * Math.PI) / 180;
  return [point(left, top), point(right, top), point(right, bottom), point(left, bottom)].map((corner) => {
    const turned = rotatePoint(corner, point(0, 0), angle);
    return point(turned.x + centre.x, turned.y + centre.y);
  });
}

/** Where the visible mark's centre is from the piece's centre, in whole tenths as the screen says it. */
export function visibleOffset(p: ArtworkPlacement, ink: InkShare): Point {
  const shift = inkCentreOffset(p, ink);
  return point(tenth(p.transform.dx + shift.x), tenth(p.transform.dy + shift.y));
}

/** The ink as shares of the canvas (left, top, width, height), with a centred ink when its origin is not known. */
export function inkRectangle(ink: InkShare): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
  return { ...inkOrigin(ink), w: ink.w, h: ink.h };
}
