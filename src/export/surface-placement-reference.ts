// The artwork of a style laid on the pieces of ONE size, ready for the placement pages.
//
// Offsets are saved once for the whole style and measure from the centre of each piece's cut box, so a larger size
// moves the mark on its piece and changes how close it sits to the seams. Each size is therefore judged on its own
// drawn pieces. Whatever a size cannot place is said in a sentence; nothing is dropped silently.

import type { AllowanceSpec } from "../drafting/allowance";
import type { Block } from "../drafting/block";
import { artworkInPiece, pieceFrames, resolvePieceFrame } from "../surface/piece-frames";
import { effectiveSize, placementError, type ArtworkPlacement } from "../surface/placement";
import { checkMark, pieceClearanceText } from "../surface/print-area";
import { inkCentreOffset, inkCornersAt, inkIsSmaller, visibleSize, type InkShare } from "../surface/ink-box";
import { scanInk } from "../surface/visible-mark";
import { surfacePlaceable } from "../surface/store";
import { flattenPiece } from "./layout";
import type { PlacementImage } from "./placement-pdf";
import type { SurfacePlacementReference } from "./surface-placement-pdf";

export interface PlacementReferenceInput {
  readonly garment: string;
  readonly sizeLabel: string;
  /** The pattern at this size, or null when it cannot be drawn. */
  readonly block: Block | null;
  readonly allowances: AllowanceSpec;
  readonly placements: readonly ArtworkPlacement[];
  /** Decoded pictures by asset id; a missing or null entry is a picture that could not be read. */
  readonly pictures: ReadonlyMap<string, PlacementImage | null>;
  /** Visible ink already measured from a picture's file; used when the pixels are not at hand (the on-screen reader). */
  readonly ink?: (placement: ArtworkPlacement) => InkShare | null;
}

const measuredPictures = new WeakMap<PlacementImage, InkShare | null>();

/** Read each immutable decoded canvas once, even when it is used on several graded pages. */
function inkOfPixels(image: PlacementImage): InkShare | null {
  const cached = measuredPictures.get(image);
  if (cached !== undefined) return cached;
  const scan = scanInk(image.rgba, image.width, image.height);
  const ink = scan === null ? null : {
    w: (scan.x1 - scan.x0) / image.width, h: (scan.y1 - scan.y0) / image.height, x: scan.x0 / image.width, y: scan.y0 / image.height,
  };
  measuredPictures.set(image, ink);
  return ink;
}

export function placementReference(input: PlacementReferenceInput): SurfacePlacementReference {
  const { garment, sizeLabel, block, allowances, placements, pictures } = input;
  if (placements.length === 0) return { garment, sizeLabel, pieces: [] };
  if (block === null) {
    return {
      garment, sizeLabel, pieces: [],
      notes: [`The pattern at size ${sizeLabel} cannot be drawn, so no artwork is placed on it.`],
    };
  }
  const notes: string[] = [];
  const frames = pieceFrames(block, allowances);
  const placeable = placements.filter((placement) => {
    if (surfacePlaceable(placement)) return true;
    const unplaceable: ArtworkPlacement = placement;
    notes.push(`Artwork "${String(unplaceable.id)}" is not complete (${placementError(unplaceable) ?? "unreadable"}), so it is not placed.`);
    return false;
  });
  const drawn = new Set<string>();
  const pieces = Object.entries(block.roles).map(([role, piece]) => {
    const frame = frames.frames.get(role)!;
    const area = frames.area?.(role) ?? null;
    const flat = flattenPiece(piece, allowances);
    const marks = placeable.filter((placement) => resolvePieceFrame(frames, placement.pieceRole) === frame).map((placement) => {
      drawn.add(placement.id);
      const size = effectiveSize(placement);
      const image = typeof placement.assetId === "string" ? pictures.get(placement.assetId) ?? null : null;
      // What prints is judged: the visible ink when the picture has been read, else the whole box.
      const measured = image ? inkOfPixels(image) : input.ink?.(placement) ?? null;
      const ink = inkIsSmaller(measured) ? measured : null;
      const verdict = area ? checkMark(area, artworkInPiece(placement, frame, ink)) : null;
      const cx = (frame.minX + frame.maxX) / 2 + placement.transform.dx;
      const cy = (frame.minY + frame.maxY) / 2 + placement.transform.dy;
      const shift = ink ? inkCentreOffset(placement, ink) : null;
      const visible = ink && shift ? {
        ...visibleSize(placement, ink),
        centre: { x: cx + shift.x, y: cy + shift.y },
        corners: inkCornersAt(placement, { x: cx, y: cy }, ink),
        dx: placement.transform.dx + shift.x, dy: placement.transform.dy + shift.y,
      } : undefined;
      return {
        ...(visible ? { visible } : {}),
        id: placement.id, fileName: placement.sourceName, widthCm: size.widthCm, heightCm: size.heightCm,
        cx, cy,
        rotationDeg: placement.transform.rotationDeg, dx: placement.transform.dx, dy: placement.transform.dy,
        image,
        expectsPicture: typeof placement.assetId === "string",
        problem: image && measured === null ? "The picture contains no visible ink."
          : verdict ? pieceClearanceText(verdict, placement.id, role) : "",
      };
    });
    return { role, name: piece.name, cut: flat.cut, sew: flat.sew, marks };
  });
  for (const placement of placeable) {
    if (!drawn.has(placement.id)) notes.push(`Artwork "${placement.id}" is set on piece "${placement.pieceRole}", which is not part of the pattern at size ${sizeLabel}, so it is not placed.`);
  }
  return { garment, sizeLabel, pieces, ...(notes.length > 0 ? { notes } : {}) };
}
