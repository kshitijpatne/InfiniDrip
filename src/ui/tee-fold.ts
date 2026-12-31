import type { Piece } from "../drafting";

/** Where the Tee front's centre-front fold meets the neckline: the smaller y of its straight edge.
 * A front with no such edge, or one that is not a straight line, answers null rather than a guess. */
export function teeFoldNeckY(front: Piece): number | null {
  const fold = front.edges.find((edge) => edge.name === "centerFront");
  if (!fold || fold.kind !== "line") return null;
  return Math.min(fold.start.y, fold.end.y);
}

export interface TeeLiveFrame {
  readonly centreX: number;
  readonly centreY: number;
  readonly neckY: number;
}

/** The Tee front's live frame for the logo: the centre of its drawn frame and the fold's neck end.
 * A front whose fold cannot be read answers null. */
export function teeLiveFrame(
  frame: { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number },
  front: Piece,
): TeeLiveFrame | null {
  const neckY = teeFoldNeckY(front);
  if (neckY === null) return null;
  return { centreX: (frame.minX + frame.maxX) / 2, centreY: (frame.minY + frame.maxY) / 2, neckY };
}
