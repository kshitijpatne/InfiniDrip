// What a template would change, shown before anything changes: the template's
// first piece drawn over the current one, and the measurements that differ.
// Read-only; both outlines come from the recipe's own drafting.

import {
  blockPieces,
  garmentForConstruction,
  type GarmentOptions,
  type GarmentRecipe,
  type Measurements,
} from "../drafting";
import type { Piece } from "../drafting/piece";
import { pieceBounds, pieceToPath } from "../render/shape";
import { FIELDS } from "./controls";
import type { StarterEntry } from "./starter-registry";

export interface TemplateComparisonInput {
  readonly entry: StarterEntry;
  readonly recipe: GarmentRecipe;
  readonly measurements: Measurements;
  readonly options: GarmentOptions;
}

const draftFirstPiece = (recipe: GarmentRecipe, measurements: Measurements, options: GarmentOptions): Piece | null => {
  try {
    return blockPieces(recipe.draft(measurements, options))[0] ?? null;
  } catch {
    return null;
  }
};

/** "Length 70 → 54 cm" for each measurement the template would overwrite. */
export function templateDifferences(entry: StarterEntry, measurements: Measurements): string[] {
  return FIELDS.flatMap((field) => {
    const next = entry.configuration.measurements[field.id];
    return next === undefined || next === measurements[field.id]
      ? [] : [`${field.label}: ${measurements[field.id]} → ${next} cm`];
  });
}

/** Overlaid outlines, or an empty string when either side cannot be drafted. */
export function templateOverlayMarkup(input: TemplateComparisonInput): string {
  const { entry, recipe, measurements, options } = input;
  const current = draftFirstPiece(recipe, measurements, options);
  const next = draftFirstPiece(
    garmentForConstruction(entry.recipeId, entry.teeConstruction),
    { ...measurements, ...entry.configuration.measurements },
    entry.recipeId === recipe.name ? { ...options, ...entry.configuration.options } : { ...entry.configuration.options },
  );
  if (!current || !next || entry.recipeId !== recipe.name) return "";
  const bounds = [pieceBounds(current), pieceBounds(next)];
  const left = Math.min(...bounds.map((box) => box.minX)) - 1;
  const top = Math.min(...bounds.map((box) => box.minY)) - 1;
  const right = Math.max(...bounds.map((box) => box.minX + box.width)) + 1;
  const bottom = Math.max(...bounds.map((box) => box.minY + box.height)) + 1;
  return `<svg class="template-overlay" viewBox="${left} ${top} ${right - left} ${bottom - top}" role="img" `
    + `aria-label="Template outline over the current ${current.name} outline">`
    + `<path class="template-overlay-current" d="${pieceToPath(current)}" vector-effect="non-scaling-stroke"/>`
    + `<path class="template-overlay-next" d="${pieceToPath(next)}" vector-effect="non-scaling-stroke"/></svg>`
    + `<p class="template-overlay-key"><span data-key="current">Dashed: yours now</span> · `
    + `<span data-key="next">Solid: template</span></p>`;
}
