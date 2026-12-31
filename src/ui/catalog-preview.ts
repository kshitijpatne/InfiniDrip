// Small, decorative pattern thumbnails for the garment catalog. Each preview is
// the recipe's actual drafted pattern at the starter's configured inputs, drawn
// by the existing Blueprint renderer in a caller-supplied screen palette. The
// button text names the garment, so the thumbnail is hidden from assistive
// technology and carries no ids or focus targets.

import {
  GARMENTS,
  STANDARD_M,
  blockPieces,
  garmentForConstruction,
  garmentOptionsForStyle,
  notchesForRecipeOptions,
  type Block,
  type GarmentOptions,
  type GarmentRecipe,
  type Measurements,
  type TeeConstruction,
} from "../drafting";
import { renderBlueprint, type CanvasPalette } from "../render/canvas";
import { pieceBounds } from "../render/shape";
import type { Piece } from "../drafting/piece";
import { DEFAULT_WORKSPACE } from "./persist";
import { starterOptionDefinitions, starterRouteOptions, type StarterEntry } from "./starter-registry";

export const CATALOG_PREVIEW_CAPTION = "Pattern preview";
export const CATALOG_PREVIEW_UNAVAILABLE = "Preview unavailable";

export interface CatalogPreviewRequest {
  readonly recipeId: string;
  /** Screen colour roles; the catalog passes its approved ink/accent-on-paper canvas palette. */
  readonly palette: CanvasPalette;
  /** A starter entry's configuration; absent means the recipe's software defaults. */
  readonly configuration?: StarterEntry["configuration"];
  readonly teeConstruction?: TeeConstruction;
  /** Starter entry id, for entry-scoped options and tank profile routes. */
  readonly starterEntryId?: string;
  /** Draw only the largest pieces, so a many-part garment still reads at card size. */
  readonly mainPiecesOnly?: boolean;
}

/** Up to three of the largest pieces, in drafting order; small parts are left out. */
export function mainPreviewPieces(pieces: readonly Piece[]): readonly Piece[] {
  const area = (piece: Piece): number => pieceBounds(piece).width * pieceBounds(piece).height;
  const largest = [...pieces].sort((left, right) => area(right) - area(left));
  const kept = new Set(largest.filter((piece) => area(piece) >= area(largest[0]) * 0.2).slice(0, 3));
  return pieces.filter((piece) => kept.has(piece));
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const finiteRecord = (value: unknown): value is Readonly<Record<string, number>> =>
  isRecord(value) && Object.values(value).every((entry) => typeof entry === "number" && Number.isFinite(entry));

interface PreviewInputs {
  readonly targetStyle: string;
  readonly measurements: Measurements;
  readonly options: GarmentOptions;
}

/** Resolve the starter inputs, or null when the configuration cannot be drafted as given. */
function previewInputs(recipe: GarmentRecipe, request: CatalogPreviewRequest): PreviewInputs | null {
  const configuration: unknown = request.configuration;
  if (configuration === undefined) {
    const targetStyle = recipe.styles.some((style) => style.name === DEFAULT_WORKSPACE.targetStyle)
      ? DEFAULT_WORKSPACE.targetStyle
      : recipe.styles[0].name;
    return { targetStyle, measurements: STANDARD_M, options: {} };
  }
  if (!isRecord(configuration)) return null;
  const { targetStyle, measurements, options } = configuration;
  if (typeof targetStyle !== "string" || !recipe.styles.some((style) => style.name === targetStyle)) return null;
  if (!finiteRecord(measurements) || !Object.keys(measurements).every((field) => field in STANDARD_M)) return null;
  if (!finiteRecord(options)) return null;
  // Reject rather than clamp: an out-of-range starter value is a defect to surface, not to hide.
  const outOfRange = starterOptionDefinitions(recipe, request.starterEntryId).some((definition) => {
    const value = options[definition.id];
    return value !== undefined && (value < definition.min || value > definition.max);
  });
  if (outOfRange) return null;
  return { targetStyle, measurements: { ...STANDARD_M, ...measurements }, options };
}

function draftBlock(recipe: GarmentRecipe, measurements: Measurements, options: GarmentOptions): Block | null {
  try {
    return recipe.draftReview ? recipe.draftReview(measurements, options).block : recipe.draft(measurements, options);
  } catch {
    return null;
  }
}

function previewSvg(request: CatalogPreviewRequest): { readonly recipe: GarmentRecipe; readonly svg: string } | null {
  if (!GARMENTS.some((garment) => garment.name === request.recipeId)) return null;
  const recipe = garmentForConstruction(request.recipeId, request.teeConstruction);
  const inputs = previewInputs(recipe, request);
  if (inputs === null) return null;
  const options = starterRouteOptions(
    recipe,
    garmentOptionsForStyle(starterOptionDefinitions(recipe, request.starterEntryId), inputs.options, inputs.targetStyle,
      true, request.starterEntryId),
    inputs.targetStyle,
    request.starterEntryId,
  );
  const block = draftBlock(recipe, inputs.measurements, options);
  if (block === null) return null;
  const svg = renderBlueprint(request.mainPiecesOnly ? mainPreviewPieces(blockPieces(block)) : blockPieces(block), {
    active: "", // a catalog thumbnail has no selected piece
    notches: notchesForRecipeOptions(recipe, options, block),
    allowances: recipe.allowances,
    layout: recipe.name === "polo" ? "polo" : "linear",
    annotationMode: "external",
    palette: request.palette,
    showGrid: false,
  });
  return { recipe, svg: svg.replace("<svg ", `<svg focusable="false" `) };
}

/**
 * Decorative catalog thumbnail markup. Never throws: an unknown recipe or a
 * configuration that cannot be drafted yields a visible "Preview unavailable"
 * state so the catalog still mounts.
 */
export function catalogPreviewMarkup(request: CatalogPreviewRequest): string {
  const preview = previewSvg(request);
  if (preview === null) {
    return `<span class="catalog-preview catalog-preview--unavailable" aria-hidden="true" data-catalog-preview-state="unavailable">` +
      `<span class="catalog-preview__caption">${CATALOG_PREVIEW_UNAVAILABLE}</span></span>`;
  }
  return `<span class="catalog-preview" aria-hidden="true" data-catalog-preview-state="ready" ` +
    `data-catalog-preview-recipe="${preview.recipe.name}">` +
    `<span class="catalog-preview__graphic"><img alt="" loading="lazy" decoding="async" ` +
    `src="data:image/svg+xml,${encodeURIComponent(preview.svg)}"/></span>` +
    `<span class="catalog-preview__caption">${CATALOG_PREVIEW_CAPTION}</span></span>`;
}
