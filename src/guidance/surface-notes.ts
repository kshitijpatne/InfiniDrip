// Surface artwork guidance — warn-only notes for placements.
//
// Validity notes need no thresholds. Bounds, resolution, and coverage notes
// read through the piece-frame anchor contract (see surface/piece-frames):
// artwork centres sit on the piece cut-box centre plus the placement offset,
// evaluated at base size. Resolution floors at MIN_PRINT_PX_PER_CM, derived
// in SURFACE-DESIGN-RESEARCH.md from the 150 DPI textile-print minimum;
// coverage warns at a ratio of 1, the physical full-bleed boundary, never an
// invented budget. Notes carry actionable corrections and field keys the app
// resolves to real controls; dismissal, persistence, and reappearance ride
// the existing ignored-guidance behavior untouched.

import type { Note } from "./note";
import { placementError, placementErrorText, type ArtworkPlacement } from "../surface/placement";
import { surfaceList, type SurfaceBook } from "../surface/store";
import { checkMark, pieceClearanceText } from "../surface/print-area";
import {
  artworkBounds,
  artworkInPiece,
  artworkInsidePiece,
  artworkResolution,
  coverageRatio,
  resolvePieceFrame,
  type PieceFrameSet,
} from "../surface/piece-frames";

const FIELD_TOKENS: readonly string[] = [
  "widthCm",
  "heightCm",
  "dx",
  "dy",
  "scale",
  "rotationDeg",
  "zOrder",
  "kind",
  "pieceRole",
  "sourceName",
  "sourcePxWidth",
  "sourcePxHeight",
  "id",
];

/** Control key for a placement error: the failing aspect when the error names
 * one, otherwise the row itself (step navigation still lands on the panel). */
export function surfaceErrorField(error: string, index: number): string {
  const token = FIELD_TOKENS.find((candidate) => error.includes(candidate));
  return token === undefined ? `surface-${index}` : `surface-${index}-${token}`;
}

const displayId = (item: unknown, index: number): string => {
  const id = (item as { id?: unknown } | null | undefined)?.id;
  return typeof id === "string" && id.length > 0 ? id : `#${index + 1}`;
};

/** One warning per invalid placement, in stored order. Empty for valid sets. */
export function surfaceGuidance(
  book: SurfaceBook,
  key: string,
  _styleLabel: string,
  frames?: PieceFrameSet,
): Note[] {
  const notes: Note[] = [];
  surfaceList(book, key).forEach((item, index) => {
    const error = placementError(item);
    if (error) {
      notes.push({
        level: "warn",
        field: surfaceErrorField(error, index),
        text: `Artwork "${displayId(item, index)}": ${placementErrorText(error)}`,
      });
      return;
    }
    if (frames) notes.push(...surfaceFrameNotes(item, index, frames));
  });
  return notes;
}

/** Deterministic print floor: the 150 DPI textile-print minimum in px/cm,
 * floored. Derivation and the accepted digital contract live in
 * SURFACE-DESIGN-RESEARCH.md. */
export const MIN_PRINT_PX_PER_CM = 59;

/** Coverage ratio at or above piece area: full-bleed class by geometry. */
export const FULL_COVERAGE_RATIO = 1;

/** Bounds, resolution, and coverage notes for one valid placement. */
function surfaceFrameNotes(
  item: ArtworkPlacement,
  index: number,
  frames: PieceFrameSet,
): Note[] {
  const frame = resolvePieceFrame(frames, item.pieceRole);
  if (!frame) {
    return [{
      level: "warn",
      field: `surface-${index}-pieceRole`,
      text: `Artwork "${displayId(item, index)}" is set on a piece this garment does not have. ` +
        (frames.roles.length === 0
          ? "There is no piece to put it on."
          : `Choose one of: ${frames.roles.join(", ")}.`),
    }];
  }
  const notes: Note[] = [];
  const ink = frames.ink?.(item) ?? null;
  const corners = artworkInPiece(item, frame, ink);
  const box = artworkBounds(corners);
  const centreX = (box.minX + box.maxX) / 2;
  const centreY = (box.minY + box.maxY) / 2;
  const centreInsideX = frame.minX <= centreX && centreX <= frame.maxX;
  const centreInsideY = frame.minY <= centreY && centreY <= frame.maxY;
  if (!artworkInsidePiece(item, frame, ink)) {
    notes.push({
      level: "warn",
      field: `surface-${index}-${!centreInsideX ? "dx" : !centreInsideY ? "dy" : "scale"}`,
      text: `Artwork "${displayId(item, index)}" runs past the edge of the ${frame.role} piece. ` +
        `Make it smaller or move it toward the middle.`,
    });
  }
  // The real shape, not the box: clear of every seam and the hem, on the piece the artwork is set on.
  const area = frames.area?.(item.pieceRole);
  if (area && notes.length === 0) {
    const verdict = checkMark(area, corners);
    if (!verdict.ok) {
      notes.push({
        level: "warn",
        field: `surface-${index}-dx`,
        text: pieceClearanceText(verdict, displayId(item, index), frame.role),
      });
    }
  }
  const resolution = artworkResolution(item);
  if (resolution) {
    const floor = Math.min(resolution.xPxPerCm, resolution.yPxPerCm);
    if (floor < MIN_PRINT_PX_PER_CM) {
      const resolutionField = resolution.xPxPerCm <= resolution.yPxPerCm
        ? "sourcePxWidth" : "sourcePxHeight";
      notes.push({
        level: "warn",
        field: `surface-${index}-${resolutionField}`,
        text: `Artwork "${displayId(item, index)}" may print blurry at this size (${Math.floor(floor)} px/cm; ` +
          `aim for at least ${MIN_PRINT_PX_PER_CM}). Use a larger image or print it smaller.`,
      });
    }
  }
  const ratio = coverageRatio(item, frame, ink);
  if (ratio !== null && ratio >= FULL_COVERAGE_RATIO) {
    notes.push({
      level: "warn",
      field: `surface-${index}-scale`,
      text: `Artwork "${displayId(item, index)}" covers about ${Math.round(ratio * 100)}% of the ${frame.role} piece. ` +
        `If you meant an all-over print, check it before cutting.`,
    });
  }
  return notes;
}
