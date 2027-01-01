// The garment's own pattern pieces laid over the body Figure, at the Figure's scale and in its frame.
//
// Nothing here is a second drawing of the garment. The pieces are the ones the pattern holds at the base size (their
// finished sew lines, semantic edits included), placed with the two rules the Figure and the drafting share:
// x = 0 is the centre line and one unit is one centimetre; y = 0 is the high point of the shoulder for a top, and the
// waist for a skirt or trousers. A piece that is drawn as a half is mirrored about the centre line. So a longer
// body, a wider chest or more ease moves the garment against the same fixed grid as it moves the Figure.
//
// What this is not: a fabric drape. The pieces are flat. Sleeves, collars, pockets, bands and hoods are not placed
// because a flat piece has no honest position on the body for them; the caption names what was left out.

import type { Block } from "../drafting/block";
import type { Measurements } from "../drafting";
import { outlinePoints } from "./allowance";
import type { CanvasPalette } from "./canvas";
import { figureLandmarks, type FigureView } from "./figure";

export interface GarmentOverlay {
  /** SVG group for the Figure, or "" when nothing can be placed. */
  readonly svg: string;
  /** Names of the pieces drawn. */
  readonly placed: readonly string[];
  /** Names of the pieces that are left off the figure. */
  readonly omitted: readonly string[];
  /** One sentence for the caption. */
  readonly note: string;
}

const round = (n: number): number => Math.round(n * 100) / 100;

/** The pieces that sit flat on the torso or legs, by the view that shows them. */
function bodyRole(role: string, view: FigureView): boolean {
  if (view === "front") return /^front(Left|Right)?$/.test(role);
  if (view === "back") return /^(back(Left|Right)?|yoke)$/.test(role);
  return false;
}

export function garmentOverlay(
  block: Block, m: Measurements, view: FigureView, region: "upper" | "lower", palette: CanvasPalette,
): GarmentOverlay {
  if (view === "side") {
    return { svg: "", placed: [], omitted: [], note: "The garment is placed on the front and back views. The side view shows the body only." };
  }
  const offsetY = region === "lower" ? figureLandmarks(m).waistY : 0;
  const placed: string[] = [];
  const omitted: string[] = [];
  const shapes: string[] = [];
  for (const [role, piece] of Object.entries(block.roles)) {
    if (!bodyRole(role, view)) {
      omitted.push(piece.name);
      continue;
    }
    const points = outlinePoints(piece);
    if (points.length < 3) { omitted.push(piece.name); continue; }
    const half = points.every((p) => p.x >= -1e-6) || points.every((p) => p.x <= 1e-6);
    const path = (pts: readonly { x: number; y: number }[], flip: boolean): string =>
      "M " + pts.map((p) => `${round(flip ? -p.x : p.x)} ${round(p.y + offsetY)}`).join(" L ") + " Z";
    // A half piece (front, back, yoke) is drawn once on each side of the centre line; a left and right pair already is.
    const sole = half && !Object.keys(block.roles).some((other) => other !== role && other.replace(/(Left|Right)$/, "") === role.replace(/(Left|Right)$/, ""));
    shapes.push(`<path d="${path(points, false)}" data-garment-piece="${role}" vector-effect="non-scaling-stroke"/>`);
    if (sole) shapes.push(`<path d="${path(points, true)}" data-garment-piece="${role}" data-mirrored="true" vector-effect="non-scaling-stroke"/>`);
    placed.push(piece.name);
  }
  if (placed.length === 0) {
    return { svg: "", placed, omitted, note: "No piece of this garment can be placed on the figure." };
  }
  const svg = `<g data-figure-garment aria-hidden="true" fill="${palette.lineActive}" fill-opacity="0.16" stroke="${palette.lineActive}" ` +
    `stroke-width="1.4" stroke-linejoin="round">${shapes.join("")}</g>`;
  return { svg, placed, omitted, note: overlayNote(block, [{ svg, placed, omitted, note: "" }]) };
}

/** The caption for the views shown together: what is placed in any of them and what is in none. */
export function overlayNote(block: Block, overlays: readonly GarmentOverlay[]): string {
  const placed = [...new Set(overlays.flatMap((overlay) => overlay.placed))];
  if (placed.length === 0) return overlays.find((overlay) => overlay.note)?.note ?? "No piece of this garment can be placed on the figure.";
  const left = Object.values(block.roles).map((piece) => piece.name).filter((name) => !placed.includes(name));
  return `Flat pattern pieces at the figure's scale: ${placed.join(", ")}. The fabric does not drape.` +
    (left.length === 0 ? "" : ` Not placed: ${left.join(", ")}. They wrap round the arm, neck or body, so a flat piece would show them where they do not sit.`);
}
