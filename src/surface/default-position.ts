// Where new artwork lands on a piece: the box centre when the piece's real shape has room there, otherwise the
// nearest spot (1 cm steps, closest to the centre first) where the whole mark keeps its seam and hem clearance.
// A piece whose shape has no room for a mark of this size keeps the box centre; the guidance then says why.

import { artworkCorners } from "./transform";
import { checkMark, type PrintArea } from "./print-area";
import type { PieceFrame } from "./piece-frames";

const STEP_CM = 1;

/** The offset from the piece-box centre (dx, dy) to place a mark of this size, or null when no spot fits. */
export function clearOffset(
  area: PrintArea, frame: PieceFrame, widthCm: number, heightCm: number,
): { readonly dx: number; readonly dy: number } | null {
  const cx = (frame.minX + frame.maxX) / 2;
  const cy = (frame.minY + frame.maxY) / 2;
  const fits = (dx: number, dy: number): boolean => checkMark(area, artworkCorners(widthCm, heightCm, { dx: cx + dx, dy: cy + dy, scale: 1, rotationDeg: 0 })).ok;
  if (fits(0, 0)) return { dx: 0, dy: 0 };
  const reachX = Math.ceil((frame.maxX - frame.minX) / 2);
  const reachY = Math.ceil((frame.maxY - frame.minY) / 2);
  const candidates: { dx: number; dy: number; d: number }[] = [];
  for (let x = -reachX; x <= reachX; x += STEP_CM) {
    for (let y = -reachY; y <= reachY; y += STEP_CM) candidates.push({ dx: x, dy: y, d: Math.hypot(x, y) });
  }
  candidates.sort((a, b) => a.d - b.d);
  for (const { dx, dy } of candidates) if (fits(dx, dy)) return { dx, dy };
  return null;
}
