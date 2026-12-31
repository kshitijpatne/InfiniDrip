import type { Piece } from "../drafting";

/** Where the Tee front's centre-front fold meets the neckline: the smaller y of its straight edge.
 * A front with no such edge, or one that is not a straight line, answers null rather than a guess. */
export function teeFoldNeckY(front: Piece): number | null {
  const fold = front.edges.find((edge) => edge.name === "centerFront");
  if (!fold || fold.kind !== "line") return null;
  return Math.min(fold.start.y, fold.end.y);
}
