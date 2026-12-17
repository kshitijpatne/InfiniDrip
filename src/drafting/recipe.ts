// A garment recipe: everything that is specific to ONE garment, in one object.
//
// This is the seam between engine and recipe made explicit. The engine (grading,
// POM, checker, render, export, UI) takes a GarmentRecipe and works — it never
// mentions "t-shirt" again. Adding a garment means adding a recipe here, not
// touching any engine file.

import { Measurements } from "./measurements";
import { StretchFabric } from "./ease";
import { Block, blockPieces } from "./block";
import { CheckResult } from "../guidance/check";
import { Note } from "../guidance/note";
import { sleevedTopPanelChecks, frontHemWidth } from "./tshirt-checks";
import { sleevedTopGuidance } from "./tshirt-guidance";
import { draftSkirt, SKIRT_GRAMMAR, skirtPanelChecks, skirtGuidance, SKIRT_GRADE, SKIRT_POMS, SKIRT_NOTCHES,
  SKIRT_A_LINE_HEM_SWEEP_OPTION, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, SKIRT_A_LINE_HEM_POM,
  SKIRT_PENCIL_HEM_TAPER_OPTION, SKIRT_PENCIL_HEM_TAPER_OPTION_ID, SKIRT_PENCIL_HEM_POM,
  SKIRT_GATHER_RATIO_OPTION, SKIRT_GATHER_RATIO_OPTION_ID, SKIRT_CASING_DEPTH_OPTION,
  SKIRT_CASING_DEPTH_OPTION_ID, SKIRT_GATHERED_POMS, SKIRT_GATHERED_NOTCHES, isGatheredSkirtProfile,
  SKIRT_BOX_PLEAT_COUNT_OPTION, SKIRT_BOX_PLEAT_COUNT_OPTION_ID, SKIRT_BOX_PLEAT_SPACING_OPTION,
  SKIRT_BOX_PLEAT_SPACING_OPTION_ID, boxPleatGuideProblem, skirtProblemText, isBoxPleatedSkirtProfile,
  SKIRT_TIER_COUNT_OPTION, SKIRT_TIER_COUNT_OPTION_ID, SKIRT_TIER_GATHER_RATIO_OPTION,
  SKIRT_TIER_GATHER_RATIO_OPTION_ID, isTieredSkirtProfile, tieredSkirtOptions,
  tieredSkirtProblem, tieredSkirtNotches, tieredSkirtPoms,
  SKIRT_WRAP_OVERLAP_OPTION, SKIRT_WRAP_OVERLAP_OPTION_ID, SKIRT_WRAP_FACING_WIDTH_OPTION,
  SKIRT_WRAP_FACING_WIDTH_OPTION_ID, isWrapSkirtProfile, wrapSkirtOptions, wrapSkirtProblem,
  wrapSkirtNotches, wrapSkirtPoms,
  SKIRT_CIRCLE_FULLNESS_OPTION, SKIRT_CIRCLE_FULLNESS_OPTION_ID, isCircleSkirtProfile,
  circleSkirtOptions, circleSkirtProblem, circleSkirtNotches, circleSkirtPoms, circleSkirtTopology,
  circleSkirtHemSizeMetric, isBiasCutSkirtProfile, biasCutSkirtNotches, biasCutSkirtProblem } from "./skirt";
import { StyleDef, TEE_STYLES, FITTED_STYLES, SKIRT_STYLES, TANK_STYLES, POLO_STYLES, WOVEN_SHIRT_STYLES, TROUSER_STYLES, SHORTS_STYLES, JEANS_STYLES } from "../style";
import { allowanceFor, type AllowanceSpec } from "./allowance";
import { Pom } from "./pom";
import { gradeMeasurements, gradeRun, type GradeOptionResolver, type GradeRule, type SizeStep } from "./grading";
import { PieceNotches } from "./tshirt-notches";
import { TEE_SELECTED_SIZE_NECKBAND_OUTPUT_OPTION, TEE_SELECTED_SIZE_VBAND_OUTPUT_OPTION } from "./vneck-band-output";
import {
  draftTshirt,
  TEE_GRAMMAR,
  TEE_NECKBAND_OPTIONS,
  hasConflictingTeeNecklineOptions,
  hasTeeNecklineOverride,
  isTeeScoopNeckActive,
  isTeeVNeckActive,
  teeFrontNecklineParams,
  teeNecklineNotes,
  TEE_SCOOP_NECK_DROP_OPTION_ID,
  TEE_V_NECK_DROP_OPTION_ID,
} from "./tshirt";
import { draftFitted, FITTED_GRAMMAR, FITTED_OPTIONS, FITTED_PRINCESS_PHYSICAL_ROLES,
  usesFittedPrincessSeam, fittedGuidance } from "./fitted";
import { draftTank, TANK_GRAMMAR, tankGuidance, TANK_NOTCHES, TANK_POMS, tankNotchesForOptions, tankFrontNeckline, tankBackNeckline, TANK_N08_SHELF_DROP_OPTION, TANK_RACERBACK_BACK_CUT_IN_OPTION, TANK_SQUARE_NECK_CORNER_RADIUS_OPTION } from "./tank";
import { NecklineParams, NECKLINE_DEFAULT } from "./neckline";
import { TSHIRT_NOTCHES } from "./tshirt-notches";
import { TEE_POMS } from "./tshirt-pom";
import {
  draftRaglanTshirt,
  raglanTeeGuidance,
  TEE_RAGLAN_GRAMMAR,
  TEE_RAGLAN_NOTCHES,
  TEE_RAGLAN_PANEL_CHECKS,
  TEE_RAGLAN_POMS,
} from "./tshirt-raglan";
import type { TeeConstruction } from "./tshirt";
import { TSHIRT_GRADE, TSHIRT_SIZES } from "./tshirt-grade";
import { FITTED_NOTCHES, FITTED_POMS, FITTED_PRINCESS_POMS, fittedPanelChecks } from "./fitted-tables";
import { GarmentOption, GarmentOptions } from "./options";
import { draftPolo, POLO_GRAMMAR, poloGuidance, POLO_ALLOWANCES, POLO_NOTCHES, POLO_OPTION_DEFINITIONS, POLO_POMS, POLO_BODY_POMS, poloButtonCountError, poloNotchesForOptions, poloPomsForOptions, resolvePoloOptions, usesPoloZipperClosure } from "./polo";
import { draftWovenShirt, WOVEN_SHIRT_GRAMMAR, wovenShirtGuidance, WOVEN_SHIRT_ALLOWANCES, WOVEN_SHIRT_GRADE, WOVEN_SHIRT_NOTCHES, WOVEN_SHIRT_DARTED_NOTCHES, WOVEN_SHIRT_CAMP_COLLAR_NOTCHES, WOVEN_SHIRT_BAND_COLLAR_NOTCHES, WOVEN_SHIRT_POMS, WOVEN_SHIRT_DARTED_POMS, WOVEN_SHIRT_CAMP_COLLAR_POMS, WOVEN_SHIRT_BAND_COLLAR_POMS, WOVEN_SHIRT_BOXY_PROFILE_POMS } from "./shirt";
import { WOVEN_SHIRT_FIELDS, WOVEN_SHIRT_OPTION_DEFINITIONS } from "./shirt-contract";
import { edgeLength, pieceEdge } from "./piece";
import { rolePiece } from "./block";
import {
  draftTrouserWithPockets,
  TROUSER_GRAMMAR,
  TROUSER_ALLOWANCES,
  TROUSER_NOTCHES,
  trouserNotchesForOptions,
} from "./trouser";
import {
  TROUSER_FIELDS,
  TROUSER_SHARED_OPTION_DEFINITIONS,
  TROUSER_CARGO_PROFILE_ROUTE_KEY,
  TrouserOptions,
} from "./trouser-contract";
import {
  TROUSER_GRADE,
  TROUSER_POMS,
  TROUSER_SIZES,
  TROUSER_TECH_PACK,
  trouserPomsForOptions,
  trouserTechPackForOptions,
  trouserWaistSizeMetric,
} from "./trouser-tables";
import { trouserGuidance } from "./trouser-guidance";
import { draftShortsWithComponents, SHORTS_GRAMMAR, shortsComponentGuidance } from "./shorts-components";
import type { ShortsOptions } from "./shorts-contract";
import { SHORTS_FIELDS, SHORTS_OPTION_DEFINITIONS } from "./shorts-contract";
import {
  SHORTS_ALLOWANCES,
  SHORTS_GRADE,
  SHORTS_NOTCHES,
  SHORTS_POMS,
  SHORTS_SIZES,
  SHORTS_TECH_PACK,
} from "./shorts-tables";
import type { GarmentGrammar } from "./grammar";
import { draftCrewneck, CREWNECK_GRAMMAR } from "./crewneck";
import { resolveCrewneckOptionsForSize } from "./crewneck-components";
import { CREWNECK_FIELDS, CREWNECK_OPTION_DEFINITIONS, CREWNECK_DEFAULT_OPTIONS, CREWNECK_STYLES } from "./crewneck-contract";
import { CREWNECK_ALLOWANCES, CREWNECK_GRADE, CREWNECK_NOTCHES, CREWNECK_POMS, CREWNECK_SIZES, CREWNECK_TECH_PACK, crewneckGuidance } from "./crewneck-tables";
import { draftJogger, JOGGER_GRAMMAR } from "./jogger";
import type { JoggerOptions } from "./jogger-contract";
import { JOGGER_FIELDS, JOGGER_OPTION_DEFINITIONS, JOGGER_DEFAULT_OPTIONS, JOGGER_STYLES } from "./jogger-contract";
import { JOGGER_ALLOWANCES, JOGGER_GRADE, JOGGER_NOTCHES, JOGGER_POMS, JOGGER_SIZES, JOGGER_TECH_PACK, joggerTechPackForOptions } from "./jogger-tables";
import { joggerGuidance } from "./jogger-guidance";
import { draftHoodie, HOODIE_GRAMMAR } from "./hoodie";
import type { HoodieOptions } from "./hoodie-contract";
import {
  HOODIE_FIELDS,
  HOODIE_OPTION_DEFINITIONS,
  HOODIE_DEFAULT_OPTIONS,
  HOODIE_STYLES,
  resolveHoodieOptions,
} from "./hoodie-contract";
import {
  HOODIE_ALLOWANCES,
  HOODIE_GRADE,
  HOODIE_NOTCHES,
  HOODIE_POMS,
  HOODIE_SIZES,
  HOODIE_TECH_PACK,
  hoodieTechPackForOptions,
  resolveHoodieOptionsForSize,
} from "./hoodie-tables";
import { hoodieGuidance } from "./hoodie-guidance";
import { draftJeansCore, JEANS_GRAMMAR } from "./jeans";
import { JEANS_FIELDS, JEANS_OPTION_DEFINITIONS, type JeansOptions } from "./jeans-contract";
import { draftJeansWithGuidance, reviewJeansDraft } from "./jeans-guidance";
import { JEANS_ALLOWANCES, JEANS_GRADE, JEANS_NOTCHES, JEANS_POMS, JEANS_SIZES, JEANS_TECH_PACK } from "./jeans-tables";

/**
 * How a garment declares its production-readiness checks, so the checker never
 * names a seam itself:
 *  - sewabilityChecks: the garment-specific seam/cap/hem/dart checks (a skirt
 *    supplies waist/hem checks; a tee supplies shoulder/side/sleeve/cap). Returns
 *    a flat list the checker folds into its verdict.
 *  - sizeMetric: the single width the size-run check orders by — front hem for a
 *    top, but a garment defines its own.
 */

/**
 * Tech-pack scaffolding: the bill of materials and construction notes a maker
 * needs but the geometry can't produce. This is deliberately *user-owned* data,
 * not a derived value — the app carries a sensible default per garment and the
 * tech-pack document renders whatever the recipe holds. (In-app editing of these
 * is a later slice; here they're edit-as-data on the recipe.)
 */
export interface BomRow {
  readonly material: string;
  readonly placement: string;
  readonly qty: string;
}

export interface TechPack {
  readonly bom: readonly BomRow[];
  readonly construction: readonly string[]; // ordered sew steps
  /** Optional limitation note rendered immediately before construction steps. */
  readonly constructionNotice?: string;
  /** Optional qualification printed under the measurement table title. */
  readonly measurementSpecNote?: string;
  /** Hide the tolerance column when the size values have no validated tolerance. */
  readonly measurementSpecToleranceColumn?: boolean;
  /** Optional limitation note rendered on the measurement worksheet. */
  readonly fitRecordStatusNote?: string;
  /** Hide the pass/fail column when no sewn tolerance or assessment exists. */
  readonly fitRecordPassColumn?: boolean;
  /** Hide the tolerance column when no sewn tolerance is specified or validated. */
  readonly fitRecordToleranceColumn?: boolean;
  /** Optional page title override for a measurement-only worksheet. */
  readonly fitRecordTitle?: string;
}

/** A recipe may preflight inputs and withhold its block when relationships or
 * construction geometry cannot be represented safely. */
export interface RecipeDraftReview {
  readonly block: Block | null;
  readonly notes: readonly Note[];
}

export interface GarmentRecipe {
  readonly name: string;  // stable id, e.g. "tee"
  readonly label: string; // what the UI shows, e.g. "Tee"
  /** Body region used by application presentation routing. */
  readonly region?: "upper" | "lower";
  /** Role used by the exploratory Edit view; defaults to the conventional "front". */
  readonly editRole?: string;
  /** Permit a whole-piece multi-page A0 export when the true-scale layout overflows one sheet. */
  readonly a0Overflow?: boolean;
  /** Resolve A0 overflow opt-in for option-selected profiles within a shared recipe. */
  readonly a0OverflowForOptions?: (options: GarmentOptions) => boolean;
  /** Use page-local coordinates for the tiled PDF; legacy recipes keep their byte-identity path. */
  readonly tiledPdfLocalCoordinates?: boolean;
  readonly fields: readonly (keyof Measurements)[]; // which measurements this garment uses (drives the UI, in order)
  readonly styles: readonly StyleDef[];             // the target-fit presets this garment offers
  readonly draft: (m: Measurements, options?: GarmentOptions) => Block;
  /** Optional fail-closed draft review for recipes with cross-field geometry constraints. */
  readonly draftReview?: (m: Measurements, options?: GarmentOptions) => RecipeDraftReview;
  readonly notches: readonly PieceNotches[];
  /** Optional option-aware construction marks for recipes with alternate panel roles. */
  readonly notchesForOptions?: (options: GarmentOptions, block?: Block) => readonly PieceNotches[];
  readonly poms: readonly Pom[];
  /** Optional option-aware POM set for construction-specific digital output. */
  readonly pomsForOptions?: (options: GarmentOptions) => readonly Pom[];
  /** Optional option-aware counts for marker and nesting shape instances. */
  readonly pieceQuantitiesForOptions?: (options: GarmentOptions) => Readonly<Record<string, number>> | undefined;
  readonly grade: GradeRule;
  readonly sizes: readonly SizeStep[];
  readonly checks: (block: Block, m: Measurements) => CheckResult[]; // sewability
  readonly guidance: (block: Block, m: Measurements, options?: GarmentOptions) => Note[]; // advisory notes
  readonly sizeMetric: (block: Block) => number;                     // size-run ordering
  readonly techPack: TechPack;
  /** Recipe-owned design controls; absent means this garment has no such options. */
  readonly options?: readonly GarmentOption[];
  /** Derive non-base-size numeric options from the explicit base inputs. */
  readonly resolveOptionsForSize?: GradeOptionResolver;
  /** Option-aware production notes/BOM; absent keeps the static tech pack. */
  readonly techPackForOptions?: (this: GarmentRecipe, options: GarmentOptions) => TechPack;
  /** Optional live grainline rules for the readable Tech Pack pattern overview. */
  readonly techPackOverviewGrainlines?: readonly PieceNotches[];
  /** Optional material variant selected from the live fabric family. */
  readonly techPackForFabric?: (fabric: StretchFabric) => TechPack;
  readonly allowances: AllowanceSpec;
  // Slice 61: the neckline shape this garment ACTUALLY drafts, so the body and
  // garment preview views can draw the real curve (necklineEdge()) instead of
  // a placeholder that's never synced to it. Optional — only the top-shaped
  // garments (tee/fitted/tank) carry one; the skirt has no neckline at all,
  // and `render/body.ts`/`render/garment.ts` both default to `NECKLINE_DEFAULT`
  // when it's absent, so leaving it off a garment is inert, not a gap.
  // Functions of `Measurements`, not fixed values (Slice 63) — the tank's
  // front depends on `m.neckDrop`, a real user-adjustable measurement now,
  // not a hardcoded recipe constant. tee/fitted's just ignore `m`.
  readonly frontNeckline?: (m: Measurements, options?: GarmentOptions) => NecklineParams;
  readonly backNeckline?: (m: Measurements) => NecklineParams;
  // Slice 63: a sleeveless garment's real strap position (`m.strapWidth`),
  // so body/garment preview views draw the real strap instead of the full
  // sleeved shoulder point. Optional — only sleeveless garments (the tank)
  // carry one; absent means "use the sleeved shoulder point," same
  // optional-is-inert convention as frontNeckline/backNeckline above.
  readonly strapWidth?: (m: Measurements) => number;
  /** The declarative component graph behind this recipe, when migrated. */
  readonly grammar?: GarmentGrammar;
}

/** Resolve the active POM contract while preserving each recipe's legacy default. */
export function pomsForRecipeOptions(recipe: GarmentRecipe, options: GarmentOptions = {}): readonly Pom[] {
  return recipe.pomsForOptions?.(options) ?? recipe.poms;
}

/** Resolve the A0 whole-piece overflow path without changing sibling recipe profiles. */
export function recipeA0OverflowEnabled(recipe: GarmentRecipe, options: GarmentOptions = {}): boolean {
  return recipe.a0Overflow === true || recipe.a0OverflowForOptions?.(options) === true;
}

/** Resolve construction marks for the active option-selected panel topology. */
export function notchesForRecipeOptions(
  recipe: GarmentRecipe, options: GarmentOptions = {}, block?: Block,
): readonly PieceNotches[] {
  return recipe.notchesForOptions?.(options, block) ?? recipe.notches;
}

/** Expand only declared physical cut quantities; all other recipes keep one
 * marker shape per drafted role. Copies retain the exact authored geometry. */
export function piecesForRecipeBlock(
  recipe: GarmentRecipe,
  block: Block,
  options: GarmentOptions = {},
) {
  const quantities = recipe.pieceQuantitiesForOptions?.(options);
  if (quantities === undefined) return blockPieces(block);
  for (const [roleId, quantity] of Object.entries(quantities)) {
    if (!block.roles[roleId]) throw new RangeError(`Declared cut quantity references missing role "${roleId}".`);
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new RangeError(`Cut quantity for role "${roleId}" must be a positive safe integer.`);
    }
  }
  return Object.entries(block.roles).flatMap(([roleId, piece]) => {
    const quantity = quantities[roleId] ?? 1;
    if (quantity === 1) return [piece];
    return Array.from({ length: quantity }, (_, index) => ({
      ...piece,
      name: `${piece.name} (${index + 1} of ${quantity})`,
    }));
  });
}

/** Draft one registered recipe size through its optional recipe-owned resolver. */
export function draftRecipeAtSize(
  recipe: GarmentRecipe,
  base: Measurements,
  step: number,
  options: GarmentOptions = {},
): Block {
  const review = draftRecipeReviewAtSize(recipe, base, step, options);
  if (review.block) return review.block;
  throw new RangeError(review.notes.map((note) => note.text).join(" ") || "The recipe draft is not available for this size.");
}

/** Resolve a size through the recipe's fail-closed preflight without discarding its correction. */
export function draftRecipeReviewAtSize(
  recipe: GarmentRecipe,
  base: Measurements,
  step: number,
  options: GarmentOptions = {},
): RecipeDraftReview {
  const measurements = gradeMeasurements(base, recipe.grade, step);
  const resolvedOptions = recipe.resolveOptionsForSize && step !== 0
    ? recipe.resolveOptionsForSize({
      baseMeasurements: base,
      sizeMeasurements: measurements,
      step,
      draft: recipe.draft,
      baseOptions: options,
    })
    : options;
  return recipe.draftReview?.(measurements, resolvedOptions)
    ?? { block: recipe.draft(measurements, resolvedOptions), notes: [] };
}

/** Draft a registered recipe's whole size run through one shared resolver. */
export function gradeRecipeRun(
  recipe: GarmentRecipe,
  base: Measurements,
  sizes: readonly SizeStep[] = recipe.sizes,
  options: GarmentOptions = {},
): ReturnType<typeof gradeRun> {
  const draftReview = recipe.draftReview;
  if (!draftReview) {
    return gradeRun(base, recipe.grade, sizes, recipe.draft, options, recipe.resolveOptionsForSize);
  }
  const reviewedDraft = (measurements: Measurements, activeOptions?: GarmentOptions): Block => {
    const review = draftReview(measurements, activeOptions);
    if (review.block) return review.block;
    throw new RangeError(review.notes.map((note) => note.text).join(" ") || "The recipe draft is not available for this size.");
  };
  return gradeRun(base, recipe.grade, sizes, reviewedDraft, options, recipe.resolveOptionsForSize);
}

/**
 * The knit-tee cutting allowances, shared by tee and fitted.
 * A fold gets NOTHING — the pattern edge lies on the fabric fold, so any
 * allowance there would make the finished garment wider than the spec sheet says.
 * Hems turn up deep; a knit neckline takes a narrow band.
 */
const KNIT_ALLOWANCES: AllowanceSpec = {
  default: 1,
  byEdge: {
    centerFront: 0, // fold
    centerBack: 0,  // fold
    hem: 2,         // body + sleeve turn-up
    neckline: 0.6,  // narrow, for the rib band
    necklineCorner: 0.6,
    necklineSide: 0.6,
    princessUpper: 1,
    princessLower: 1,
  },
};

/** The knit-tee scaffolding, shared by both tee and fitted (same materials). */
const KNIT_BOM: readonly BomRow[] = [
  { material: "Cotton jersey, main", placement: "Body & sleeves", qty: "1.2 m" },
  { material: "Rib knit", placement: "Neckband", qty: "0.1 m" },
  { material: "Woven brand label", placement: "Centre back neck", qty: "1" },
  { material: "Care/content label", placement: "Left side seam", qty: "1" },
  { material: "Overlock thread", placement: "All seams", qty: "1 cone" },
];

const TEE_BOM: readonly BomRow[] = [
  ...KNIT_BOM,
  { material: "Knit-compatible stabilizing tape", placement: "Shoulder seams", qty: "2 lengths" },
];

export const TEE: GarmentRecipe = {
  name: "tee",
  label: "Tee",
  fields: ["chest", "shoulderWidth", "bicep", "length", "armholeDepth", "sleeveLength", "ease"],
  styles: TEE_STYLES,
  draft: (m, options = {}) => draftTshirt(m, options),
  grammar: TEE_GRAMMAR,
  notches: TSHIRT_NOTCHES,
  poms: TEE_POMS,
  grade: TSHIRT_GRADE,
  sizes: TSHIRT_SIZES,
  checks: sleevedTopPanelChecks(true),
  options: [
    {
      id: "chestEase",
      label: "Classic chest ease",
      unit: "cm",
      group: "Fit allowance",
      help: "Optional separate ease for the chest, 7–12 cm. It starts from the Ease value.",
      defaultValue: 10,
      min: 7,
      max: 12,
      step: 0.5,
      optional: true,
      fallbackMeasurement: "ease",
      appliesToStyle: "Classic tee",
    },
    {
      id: TEE_V_NECK_DROP_OPTION_ID,
      label: "Front V-neck drop",
      unit: "cm",
      group: "Neckline",
      help: "Sets how deep the front V goes.",
      defaultValue: 5,
      min: 0,
      max: 15,
      step: 0.5,
      optional: true,
      optionalSetLabel: "Use V neckline",
      optionalResetLabel: "Use crew neckline",
      optionalSetStatus: "V neckline active only while Scoop is inactive. Additional front drop: {value} {unit}.",
      optionalUnsetStatus: "V option inactive; crew remains unless another Tee neckline is active.",
    },
    {
      id: TEE_SCOOP_NECK_DROP_OPTION_ID,
      label: "Front Scoop extra depth",
      unit: "cm",
      group: "Neckline",
      help: "Adds depth to the round neckline.",
      defaultValue: 5,
      min: 0,
      max: 15,
      step: 0.5,
      optional: true,
      optionalSetLabel: "Use Scoop neckline",
      optionalResetLabel: "Use crew neckline",
      optionalSetStatus: "Rounded Scoop active only while V is inactive. Additional front drop: {value} {unit}.",
      optionalUnsetStatus: "Scoop option inactive; crew remains unless another Tee neckline is active.",
    },
  ],
  guidance: (block, m, options = {}) => [
    ...sleevedTopGuidance(block, m, "front", "tee", options.chestEase), ...teeNecklineNotes(m, options),
  ],
  sizeMetric: frontHemWidth,
  allowances: KNIT_ALLOWANCES,
  // The optional Tee neckline option selects one front shape; absent options
  // keep crew. The back never consumes a front neckline option.
  frontNeckline: (_m, options = {}) => teeFrontNecklineParams(options),
  backNeckline: () => NECKLINE_DEFAULT,
  techPack: {
    bom: TEE_BOM,
    construction: [
      "Staystitch the front and back necklines.",
      "Test the knit-compatible stabilizing tape on a fabric offcut and cut two lengths to match the drafted shoulder seams.",
      "Join the shoulder seams, front to back, stabilizing each seam with the tape during sewing.",
      "Attach the neckband, matching centre-front and shoulder notches.",
      "Set in the sleeves flat, easing the cap to the armhole.",
      "Close the side and underarm seams in one pass.",
      "Hem the sleeves and the body.",
    ],
  },
  techPackForOptions: function (this: GarmentRecipe, options) {
    if (hasConflictingTeeNecklineOptions(options)) {
      return {
        bom: this.techPack.bom.filter((row) => row.placement !== "Neckband"),
        constructionNotice: "Both V and Scoop neckline options are active. Reset one before generating neckline finishing output; no neckband geometry, cut template, or sewing steps are provided while they conflict.",
        construction: this.techPack.construction.filter((step) => !step.startsWith("Attach the neckband")),
      };
    }
    if (!isTeeVNeckActive(options)) return this.techPack;
    const withoutNeckband = this.techPack.construction.filter((step) => !step.startsWith("Attach the neckband"));
    if (options[TEE_SELECTED_SIZE_VBAND_OUTPUT_OPTION] !== 1) {
      return {
        bom: this.techPack.bom.filter((row) => row.placement !== "Neckband"),
        constructionNotice: "V-band output is available only in the selected-size V-band Tech Pack; whole-run Tech Packs do not include graded-size V-band instructions or pattern output.",
        construction: withoutNeckband,
      };
    }
    const lengthOption = TEE_NECKBAND_OPTIONS[0]!;
    const widthOption = TEE_NECKBAND_OPTIONS[1]!;
    const lengthPercent = options[lengthOption.id] ?? lengthOption.defaultValue;
    const finishedWidthCm = options[widthOption.id] ?? widthOption.defaultValue;
    const validLength = Number.isFinite(lengthPercent)
      && lengthPercent >= lengthOption.min
      && lengthPercent <= lengthOption.max
      && Math.abs((lengthPercent - lengthOption.min) / lengthOption.step
        - Math.round((lengthPercent - lengthOption.min) / lengthOption.step)) <= 1e-7;
    const validWidth = Number.isFinite(finishedWidthCm)
      && finishedWidthCm >= widthOption.min
      && finishedWidthCm <= widthOption.max
      && Math.abs((finishedWidthCm - widthOption.min) / widthOption.step
        - Math.round((finishedWidthCm - widthOption.min) / widthOption.step)) <= 1e-7;
    if (!validLength || !validWidth) {
      return {
        bom: this.techPack.bom.filter((row) => row.placement !== "Neckband"),
        constructionNotice: "V-band output is unavailable while its length or finished-width setting is invalid. Correct the Tee band settings before generating the selected-size V-band SVG and Tech Pack.",
        construction: withoutNeckband,
      };
    }
    const necklineCm = options.teeVNecklineCircumferenceCm;
    const bandTargetCm = options.teeVNeckbandTargetLengthCm;
    const geometrySummary = Number.isFinite(necklineCm) && necklineCm! > 0
      && Number.isFinite(bandTargetCm) && bandTargetCm! > 0
      ? `Measured selected-size body neckline ${necklineCm!.toFixed(1)} cm; selected band target ${bandTargetCm!.toFixed(1)} cm at ${lengthPercent}% of that measured length.`
      : `Selected band target ${lengthPercent}% of the measured neckline; the selected-size SVG reports both measured neckline and target lengths.`;
    const vNeckConstruction = [
      "Mark and staystitch the front V point; clip to, but not through, the point stitching.",
      "Join the band ends at center front along the opposing V-forming seams shown in the separate selected-size band SVG.",
      "Match the band center-front to the garment V point, then align shoulder and center-back registration notches.",
      "Attach the band to the neckline, clipping only to the V-point stitching as needed; complete the seam around the neckline.",
    ];
    const attachIndex = this.techPack.construction.findIndex((step) => step.startsWith("Attach the neckband"));
    const construction = [
      ...this.techPack.construction.slice(0, attachIndex),
      ...vNeckConstruction,
      ...this.techPack.construction.slice(attachIndex + 1),
      `V-band settings: ${geometrySummary} Finished width ${finishedWidthCm.toFixed(1)} cm; these are product-software choices, not fabric or fit recommendations. The band SVG and these measurements apply to the selected size only; no graded-size band output is supplied.`,
    ];
    return {
      bom: [
        ...this.techPack.bom.filter((row) => row.placement !== "Neckband"),
        // The Fitted Tech Pack has a narrow Qty column; its construction retains the SVG reference.
        {
          material: "User-selected band material",
          placement: "Provisional V-neck band",
          qty: this.name === "fitted"
            ? "1 strip"
            : "1 strip; see selected-size V-band SVG",
        },
      ],
      constructionNotice: "Provisional digital V-band construction. Join geometry and allowances are product-software choices; physical fit, comfort, wear, fabric behavior and recovery are unvalidated.",
      construction,
    };
  },
};

const TEE_RAGLAN_TECH_PACK: TechPack = {
  bom: KNIT_BOM,
  constructionNotice: "Digital raglan construction candidate. Paired seam lengths and the selected-size neckline are software-derived; no sewn sample, physical fit, fabric performance, comfort, wear, validated grading, or production review is represented.",
  construction: [
    "Staystitch the body and sleeve neckline edges.",
    "Join the front body raglan seam to the front sleeve raglan seam, matching the single registration notch.",
    "Join the back body raglan seam to the back sleeve raglan seam, matching the double registration notch.",
    "Join the neckband short ends at center back; use the seam-length-derived band notches to align center front and all four body-to-sleeve raglan joins.",
    "Attach the selected-size neckband around the assembled body and sleeve neckline, matching the center-front, center-back, and sleeve-neck joins.",
    "Close each side-to-cuff path in one continuous pass from the body hem, through the joined side and sleeve underarm, to the sleeve cuff.",
    "Hem the sleeves and the body.",
  ],
};

/** T08 is a construction variant in the Tee root; the seven-root registry stays unchanged. */
export const TEE_RAGLAN: GarmentRecipe = {
  ...TEE,
  label: "Raglan Tee",
  draft: (m, options = {}) => draftRaglanTshirt(m, options),
  grammar: TEE_RAGLAN_GRAMMAR,
  notches: TEE_RAGLAN_NOTCHES,
  poms: TEE_RAGLAN_POMS,
  checks: TEE_RAGLAN_PANEL_CHECKS,
  guidance: (block, m, options = {}) => raglanTeeGuidance(block, m, options),
  options: TEE.options?.filter((option) =>
    option.id !== TEE_V_NECK_DROP_OPTION_ID && option.id !== TEE_SCOOP_NECK_DROP_OPTION_ID),
  frontNeckline: () => NECKLINE_DEFAULT,
  backNeckline: () => NECKLINE_DEFAULT,
  techPack: TEE_RAGLAN_TECH_PACK,
  techPackForOptions: function (this: GarmentRecipe, options) {
    return hasTeeNecklineOverride(options)
      ? {
          ...this.techPack,
          constructionNotice: `${this.techPack.constructionNotice ?? ""} Raglan is crew-neck only; saved V-neck or Scoop settings are inactive while this construction is selected.`,
        }
      : this.techPack;
  },
};

export const FITTED: GarmentRecipe = {
  name: "fitted",
  label: "Darted tee",
  region: "upper",
  editRole: "front",
  fields: ["chest", "shoulderWidth", "bicep", "length", "armholeDepth", "sleeveLength", "ease"],
  styles: FITTED_STYLES,
  draft: draftFitted,
  grammar: FITTED_GRAMMAR,
  options: FITTED_OPTIONS,
  notches: FITTED_NOTCHES,
  notchesForOptions: (options) => {
    const princess = usesFittedPrincessSeam(options);
    return FITTED_NOTCHES.filter(({ pieceName }) => princess
      ? pieceName !== "fitted front"
      : pieceName !== "fitted front center" && pieceName !== "fitted side front (cut 2 mirrored)");
  },
  poms: FITTED_POMS,
  pomsForOptions: (options) => usesFittedPrincessSeam(options) ? FITTED_PRINCESS_POMS : FITTED_POMS,
  pieceQuantitiesForOptions: (options) => usesFittedPrincessSeam(options)
    ? Object.fromEntries(FITTED_PRINCESS_PHYSICAL_ROLES.map((role) => [role.id, role.quantity]))
    : undefined,
  grade: TSHIRT_GRADE, // the same body grade drives both garments
  sizes: TSHIRT_SIZES,
  checks: fittedPanelChecks,
  guidance: fittedGuidance,
  sizeMetric: frontHemWidth,
  allowances: KNIT_ALLOWANCES,
  // The entry-scoped F04 option selects the same straight-V geometry as Tee;
  // absent options keep the established Fitted crew neckline.
  frontNeckline: (_m, options = {}) => teeFrontNecklineParams(options),
  backNeckline: () => NECKLINE_DEFAULT,
  techPack: {
    bom: KNIT_BOM,
    construction: [
      "Staystitch the front and back necklines.",
      "Sew the bust darts; press them toward the hem.",
      "Join the shoulder seams, front to back.",
      "Attach the neckband, matching centre-front and shoulder notches.",
      "Set in the sleeves flat, easing the cap to the armhole.",
      "Close the side and underarm seams in one pass.",
      "Hem the sleeves and the body.",
    ],
  },
  techPackForOptions: function (this: GarmentRecipe, options) {
    if (usesFittedPrincessSeam(options)) {
      return {
        ...this.techPack,
        constructionNotice: "F03 is a digital pattern construction. Cut quantity and modeled POMs describe the authored geometry only; material use, physical fit, comfort, wear, and production behavior are unvalidated.",
        construction: [
          "Cut 1 front-center piece on the fold, 2 side-front pieces as a mirrored pair, 1 back piece on the fold, and 2 sleeves.",
          "Staystitch the front and back necklines.",
          "Join each shoulder-origin princess seam from shoulder through the modeled apex to hem; true and press the seam toward the side front.",
          "Join the shoulder seams, matching the center-front and side-front shoulder sections to the back.",
          "Attach the neckband, matching centre-front and shoulder notches.",
          "Set in the sleeves flat, easing the cap to the armhole.",
          "Close the side and underarm seams in one pass.",
          "Hem the sleeves and the body.",
        ],
      };
    }
    if (options.capSleeveUnderarmTrimCm !== undefined) {
      const trim = options.capSleeveUnderarmTrimCm;
      const validTrim = Number.isFinite(trim) && trim >= 0 && trim <= 1.5
        && Math.abs(trim / 0.1 - Math.round(trim / 0.1)) <= 1e-8;
      if (!validTrim) {
        return {
          ...this.techPack,
          constructionNotice: "Fitted Cap-Sleeve Tee construction details are unavailable while the underarm taper is invalid. Correct the value to 0–1.5 cm per side in 0.1 cm steps; the app will not clamp it.",
        };
      }
      return {
        ...this.techPack,
        constructionNotice: "F06 is an InfiniDrip digital construction choice. Its sleeve cap is solved to the actual Fitted armhole; sleeve length and underarm taper are editable software values. No sewn fit, comfort, wear, material, grading, or production result is represented.",
        construction: [
          ...this.techPack.construction.slice(0, 4),
          "Set in the short F06 sleeves flat, matching each solved cap to the actual Fitted armhole and easing the cap to the armhole.",
          `Close the side and underarm seams; taper each sleeve side by ${trim.toFixed(1)} cm from cap base to hem.`,
          this.techPack.construction[this.techPack.construction.length - 1]!,
        ],
      };
    }
    const fittedTechPack = options.waistDartIntake === undefined
      ? this.techPack
      : {
          ...this.techPack,
          construction: [
            ...this.techPack.construction.slice(0, 2),
            "Sew the marked front waist dart by matching both legs to the apex; orient the sewn fold toward center front.",
            ...this.techPack.construction.slice(2),
          ],
        };
    if (hasConflictingTeeNecklineOptions(options)) {
      return TEE.techPackForOptions!.call({ ...this, techPack: fittedTechPack }, options);
    }
    if (isTeeScoopNeckActive(options)) {
      const withoutNeckband = fittedTechPack.construction.filter((step) => !step.startsWith("Attach the neckband"));
      const noBandBom = fittedTechPack.bom.filter((row) => row.placement !== "Neckband");
      if (options[TEE_SELECTED_SIZE_NECKBAND_OUTPUT_OPTION] !== 1) {
        return {
          ...fittedTechPack,
          bom: noBandBom,
          constructionNotice: "Fitted Scoop neckband output is available only for a selected size; whole-run Tech Packs do not include graded-size neckband instructions or pattern output.",
          construction: withoutNeckband,
        };
      }

      const lengthOption = TEE_NECKBAND_OPTIONS[0]!;
      const widthOption = TEE_NECKBAND_OPTIONS[1]!;
      const lengthPercent = options[lengthOption.id] ?? lengthOption.defaultValue;
      const finishedWidthCm = options[widthOption.id] ?? widthOption.defaultValue;
      const validSetting = (value: number, option: GarmentOption): boolean => Number.isFinite(value)
        && value >= option.min
        && value <= option.max
        && Math.abs((value - option.min) / option.step - Math.round((value - option.min) / option.step)) <= 1e-7;
      if (!validSetting(lengthPercent, lengthOption) || !validSetting(finishedWidthCm, widthOption)) {
        return {
          ...fittedTechPack,
          bom: noBandBom,
          constructionNotice: "Fitted Scoop neckband output is unavailable while its length or finished-width setting is invalid. Correct the band settings before generating the selected-size SVG and Tech Pack.",
          construction: withoutNeckband,
        };
      }

      const necklineCm = options.teeNecklineCircumferenceCm;
      const bandTargetCm = options.teeNeckbandTargetLengthCm;
      const geometrySummary = Number.isFinite(necklineCm) && necklineCm! > 0
        && Number.isFinite(bandTargetCm) && bandTargetCm! > 0
        ? "Measured selected-size body neckline " + necklineCm!.toFixed(1) + " cm; selected band target "
          + bandTargetCm!.toFixed(1) + " cm at " + lengthPercent + "% of that measured length."
        : "Selected band target " + lengthPercent + "% of the measured neckline; the selected-size SVG reports both measured neckline and target lengths.";
      const attachIndex = fittedTechPack.construction.findIndex((step) => step.startsWith("Attach the neckband"));
      const construction = [
        ...fittedTechPack.construction.slice(0, attachIndex),
        "Join the neckband short ends into a loop and align its quarter marks to the garment center front, shoulder seams, and center back.",
        "Attach the band to the selected-size neckline, distributing the quarter sections evenly; follow the separate selected-size neckband SVG.",
        "Neckband settings: " + geometrySummary + " Finished width " + finishedWidthCm.toFixed(1)
          + " cm; these are product-software choices, not fabric or fit recommendations. The band SVG and these measurements apply to the selected size only; no graded-size band output is supplied.",
        ...fittedTechPack.construction.slice(attachIndex + 1),
      ];
      return {
        ...fittedTechPack,
        bom: [
          ...noBandBom,
          { material: "User-selected band material", placement: "Provisional Scoop neckband", qty: "1 strip" },
        ],
        constructionNotice: "Provisional digital Scoop neckband construction. The rectangular cut template and allowances are software choices; physical fit, comfort, wear, fabric behavior, and recovery are unvalidated.",
        construction,
      };
    }
    if (!isTeeVNeckActive(options)) return fittedTechPack;
    const vBandTechPack = TEE.techPackForOptions!.call({ ...this, techPack: fittedTechPack }, options);
    return {
      ...vBandTechPack,
      constructionNotice: vBandTechPack.constructionNotice!.replace("Tee band settings", "Fitted Tee band settings"),
    };
  },
};

const TANK_KNIT_TECH_PACK: TechPack = {
  bom: KNIT_BOM,
  construction: [
    "Staystitch the front and back necklines.",
    "Join the shoulder seams, front to back.",
    "Bind the neckline and both armholes with self-fabric or rib binding.",
    "Close the side seams.",
    "Hem the body.",
  ],
};

export const TANK: GarmentRecipe = {
  name: "tank",
  label: "Tank",
  region: "upper",
  editRole: "front",
  fields: ["chest", "shoulderWidth", "length", "armholeDepth", "strapWidth", "neckDrop", "neckWidthEase", "ease"],
  styles: TANK_STYLES,
  draft: draftTank,
  grammar: TANK_GRAMMAR,
  notches: TANK_NOTCHES,
  notchesForOptions: tankNotchesForOptions,
  poms: TANK_POMS,
  grade: TSHIRT_GRADE, // the same body grade drives every upper-body garment
  sizes: TSHIRT_SIZES,
  checks: sleevedTopPanelChecks(true), // NOT sleeve-specific — a hem-square check, reused verbatim
  guidance: tankGuidance,
  options: [TANK_RACERBACK_BACK_CUT_IN_OPTION, TANK_SQUARE_NECK_CORNER_RADIUS_OPTION, TANK_N08_SHELF_DROP_OPTION],
  sizeMetric: frontHemWidth,
  allowances: KNIT_ALLOWANCES,
  // The EXACT same live neckline functions draftTank() passes to bodice() —
  // imported, not re-typed, so these can't drift from what's really drafted. The back
  // isn't NECKLINE_DEFAULT any more (Slice 62): it carries the same
  // widthEase as the front, so the shoulder seam still matches — see
  // TANK_BACK_NECKLINE's own comment in tank.ts.
  frontNeckline: tankFrontNeckline,
  backNeckline: tankBackNeckline,
  strapWidth: (m) => m.strapWidth,
  techPack: TANK_KNIT_TECH_PACK,
  techPackForFabric: (fabric) => fabric.family === "woven"
    ? {
        bom: [
          { material: "Cotton woven, main", placement: "Front & back panels", qty: "1.2 m" },
          { material: "Self-fabric binding", placement: "Neckline & armholes", qty: "0.2 m" },
          { material: "Woven brand label", placement: "Centre back neck", qty: "1" },
          { material: "Care/content label", placement: "Left side seam", qty: "1" },
          { material: "All-purpose thread", placement: "All seams", qty: "1 spool" },
        ],
        construction: [
          "Staystitch the front and back necklines.",
          "Join the shoulder seams, front to back.",
          "Bind the neckline and both armholes with self-fabric binding.",
          "Close the side seams.",
          "Hem the body.",
        ],
      }
    : TANK_KNIT_TECH_PACK,
};

const POLO_TECH_PACK: TechPack = {
  bom: [
    { material: "Cotton jersey, main", placement: "Body, sleeves, collar & plackets", qty: "1.3 m" },
    { material: "Lightweight knit fusible stabilizer", placement: "Plackets, collar & stands", qty: "0.25 m" },
    { material: "Buttons", placement: "Front placket", qty: "3" },
    { material: "Woven brand label", placement: "Centre back neck", qty: "1" },
    { material: "Care/content label", placement: "Left side seam", qty: "1" },
    { material: "Stretch sewing thread", placement: "All seams", qty: "1 cone" },
  ],
  construction: [
    "Apply lightweight knit-compatible stabilizer to placket, collar, and stand layers.",
    "Reinforce the marked placket base, clip the two diagonal corners, and cut the centre-front slit; sew and fold both plackets at their marked lines.",
    "Make buttonholes and attach three buttons at the marked 3.5 cm centres.",
    "Join upper and under collar around the outer edge; turn and press the points.",
    "Sew collar layers into outer and inner stands, matching centre-back folds and front ends.",
    "Attach the outer stand to the neckline; turn inner stand inside and finish securely.",
    "Join shoulder seams, set sleeves flat, then close side and underarm seams only to the marked vent tops.",
    "Finish and bar-tack the open side vents; press the sewn-to-open transitions before hemming.",
    "Hem front and back body edges separately to preserve the selected back drop; hem sleeves and inspect placket flatness, collar roll, and neckline recovery.",
  ],
};

/** Build P07's digital-only construction reference from named option values.
 * It deliberately avoids inheriting/filtering the button-placket instructions. */
export function poloZipPlacketTechPack(base: TechPack, rawOptions: GarmentOptions): TechPack {
  const options = resolvePoloOptions(rawOptions);
  const definition = (id: string) => POLO_OPTION_DEFINITIONS.find((entry) => entry.id === id)!;
  const valueFor = (id: string, fallback: number): number =>
    typeof rawOptions[id] === "number" ? rawOptions[id]! : fallback;
  const hasValidStep = (value: number, option: typeof POLO_OPTION_DEFINITIONS[number]): boolean => {
    const stepsFromMinimum = (value - option.min) / option.step;
    return Math.abs(stepsFromMinimum - Math.round(stepsFromMinimum)) <= 1e-8;
  };
  const isValidValue = (value: number, option: typeof POLO_OPTION_DEFINITIONS[number]): boolean =>
    Number.isFinite(value) && value >= option.min && value <= option.max && hasValidStep(value, option);
  const lengthDefinition = definition("placketLength");
  const widthDefinition = definition("placketWidth");
  if (!isValidValue(options.placketLength, lengthDefinition)) {
    throw new RangeError("Modeled zipper opening length must be 14–30 cm in 0.5 cm increments.");
  }
  if (!isValidValue(options.placketWidth, widthDefinition)) {
    throw new RangeError("Finished zipper-placket width must be 2–4 cm in 0.5 cm increments.");
  }
  const openingLength = options.placketLength;
  const finishedWidth = options.placketWidth;
  const sideVentDepth = valueFor("sideVentDepth", options.sideVentDepth);
  const backHemDrop = valueFor("backHemDrop", options.backHemDrop);
  const ventDefinition = definition("sideVentDepth");
  const hemDefinition = definition("backHemDrop");
  const ventSteps = !isValidValue(sideVentDepth, ventDefinition)
    ? ["Resolve the side-vent value before cutting; do not assume an open or closed vent topology."]
    : sideVentDepth > 0
      ? [
          "Join shoulder seams and set sleeves flat; close side and underarm seams only to the marked vent tops.",
          "Finish and bar-tack the open side vents; press the sewn-to-open transitions before hemming.",
        ]
      : ["Join shoulder seams, set sleeves flat, then close the side and underarm seams continuously."];
  const hemStep = !isValidValue(backHemDrop, hemDefinition)
    ? "Resolve the back-hem value before cutting; do not assume a level or dropped back hem."
    : backHemDrop > 0
      ? "Hem front and back body edges separately to preserve the selected digital back drop; hem sleeves and inspect the closure and collar marks."
      : "Hem the front and back body edges level with each other; hem sleeves and inspect the closure and collar marks.";
  return {
    ...base,
    bom: [
      { material: "Not specified", placement: "Body, sleeves, collar, zipper finish and unspecified trim", qty: "No consumption estimate" },
      { material: "Zipper (type and material unspecified)", placement: `One modeled center-front closure; nominal opening length ${openingLength} cm`, qty: "1 modeled closure; physical product unspecified" },
    ],
    construction: [
      "Digital P07 Zip-placket Polo profile using the existing Polo body, short sleeves, collar and stand; vent and hem topology follows the editable software controls.",
      `The ${openingLength} cm modeled zipper opening and ${finishedWidth} cm finished zipper-placket width are InfiniDrip software choices, not physical standards or a selected zipper specification.`,
      "The front pattern carries a center-front slit cut line, two diagonal lower clip lines and a reinforcement-box placement line; these are digital pattern cues, not a validated sewing sequence.",
      "One folded zipper-finish piece is modeled behind the slit. Its two attachment paths are equal-length digital references; tape paths are schematic, the lower point references the front reinforcement line, and no separate shield is modeled.",
      "No buttons or buttonholes are included in the P07 pattern or bill of materials.",
      "Join upper and under collar around the outer edge; turn and press the points.",
      "Sew collar layers into outer and inner stands, matching centre-back folds and front ends.",
      "Attach the outer stand to the neckline; turn the inner stand inside and finish securely.",
      ...ventSteps,
      hemStep,
      "Stabilizer, zipper type/material, sewing thread, labels and consumption are unspecified; no material compatibility or consumption claim is made.",
    ],
    constructionNotice: "Digital pattern output only. The zipper type/material, physical fit, dimensions, comfort, wear, zipper compatibility/performance, materials, stabilizer selection, and sewing performance have not been validated; tape paths are schematic placement data.",
    measurementSpecNote: `P07 uses a ${openingLength} cm modeled zipper opening and ${finishedWidth} cm finished zipper-placket width as editable InfiniDrip software choices. The generic Polo size run is not a validated P07 grade. No physical zipper product, material compatibility, fit, comfort, wear, or production result is established.`,
    measurementSpecToleranceColumn: false,
    fitRecordStatusNote: "P07 is an editable digital pattern. Physical fit, comfort, wear, zipper compatibility/performance, materials, grading, and production remain unvalidated.",
    fitRecordPassColumn: false,
    fitRecordToleranceColumn: false,
    fitRecordTitle: "Digital Measurement Worksheet",
  };
}

const POLO_TECH_PACK_FOR_OPTIONS = (rawOptions: GarmentOptions): TechPack => {
  const options = resolvePoloOptions(rawOptions);
  if (usesPoloZipperClosure(options)) {
    return poloZipPlacketTechPack(POLO_TECH_PACK, rawOptions);
  }
  const buttonCountError = poloButtonCountError(options.buttonCount);
  if (buttonCountError) throw new RangeError(buttonCountError);
  const buttonCount = options.buttonCount;
  const buttonConstruction = buttonCount === 3
    ? "Make buttonholes and attach three buttons at the marked 3.5 cm centres."
    : `Make buttonholes and attach ${buttonCount} buttons at the marked 3.5 cm centres.`;
  const optionPack: TechPack = {
    ...POLO_TECH_PACK,
    bom: POLO_TECH_PACK.bom.map((row) => row.material === "Buttons" && row.placement === "Front placket"
      ? { ...row, qty: String(buttonCount) }
      : row),
    construction: POLO_TECH_PACK.construction.map((line) => line.startsWith("Make buttonholes and attach ")
      ? buttonConstruction
      : line),
  };
  const ventOpen = options.sideVentDepth > 0;
  const ventClosed = options.sideVentDepth === 0;
  const backDrop = options.backHemDrop > 0;
  const levelBack = options.backHemDrop === 0;
  const ventSteps = ventOpen
    ? [
        "Join shoulder seams, set sleeves flat, then close side and underarm seams only to the marked vent tops.",
        "Finish and bar-tack the open side vents; press the sewn-to-open transitions before hemming.",
      ]
    : ventClosed
      ? ["Join shoulder seams, set sleeves flat, then close the side and underarm seams continuously."]
      : ["Resolve the side-vent value before cutting; do not assume an open or closed vent topology."];
  const hemStep = backDrop
    ? "Hem front and back body edges separately to preserve the selected back drop; hem sleeves and inspect placket flatness, collar roll, and neckline recovery."
    : levelBack
      ? "Hem the front and back body edges level with each other; hem sleeves and inspect placket flatness, collar roll, and neckline recovery."
      : "Resolve the back-hem value before cutting; do not assume a level or dropped back hem.";
  return { ...optionPack, construction: [...optionPack.construction.slice(0, 6), ...ventSteps, hemStep] };
};

export const POLO: GarmentRecipe = {
  name: "polo",
  label: "Polo",
  region: "upper",
  editRole: "front",
  fields: ["chest", "shoulderWidth", "bicep", "length", "armholeDepth", "sleeveLength", "ease"],
  styles: POLO_STYLES,
  draft: (m, options = {}) => draftPolo(m, options),
  grammar: POLO_GRAMMAR,
  notches: POLO_NOTCHES,
  poms: [...POLO_BODY_POMS, ...POLO_POMS],
  notchesForOptions: poloNotchesForOptions,
  pomsForOptions: poloPomsForOptions,
  grade: TSHIRT_GRADE,
  sizes: TSHIRT_SIZES,
  checks: sleevedTopPanelChecks(true),
  guidance: (block, m, options = {}) => poloGuidance(block, m, options),
  sizeMetric: frontHemWidth,
  techPack: POLO_TECH_PACK,
  techPackForOptions: POLO_TECH_PACK_FOR_OPTIONS,
  options: POLO_OPTION_DEFINITIONS,
  allowances: POLO_ALLOWANCES,
  a0Overflow: true,
  frontNeckline: () => NECKLINE_DEFAULT,
  backNeckline: () => NECKLINE_DEFAULT,
};

const WOVEN_HEM_TURN_OPTION = WOVEN_SHIRT_OPTION_DEFINITIONS.find((option) => option.id === "hemTurn")!;
const WOVEN_DEFAULT_HEM_ALLOWANCE = allowanceFor(WOVEN_SHIRT_ALLOWANCES, "hem");

const WOVEN_SHIRT_TECH_PACK = (
  buttonCount: number,
  hemTurn = WOVEN_HEM_TURN_OPTION.defaultValue,
  campCollar = false,
  bandCollar = false,
  dartedBlouse = false,
): TechPack => {
  if (!Number.isFinite(hemTurn) || hemTurn < WOVEN_HEM_TURN_OPTION.min || hemTurn > WOVEN_HEM_TURN_OPTION.max) {
    throw new RangeError("Woven-shirt hem turn is outside its supported range.");
  }
  const construction = bandCollar ? [
    "Fuse the outer collar band and front placket areas according to the selected fabric and interfacing instructions.",
    "Join the separate front plackets to the two centre-front edges; press the folds and work the marked buttonholes.",
    `Attach ${buttonCount} front buttons at the marked even spacing; W07 has no collar-band button or buttonhole.`,
    "Sew the yoke to the lower back with the enclosed shoulder construction; match the yoke notches.",
    "Join the outer and inner band layers along the collar edge and both centre-front ends; turn the band and secure the inner layer to enclose the neckline seam.",
    "Attach the outer collar-band neckline edge to the front/back-yoke neckline; keep the two finished band ends meeting at the centre-front opening.",
    "Sew the patch pocket to its placement mark, set the sleeves, and attach the folded sleeve bands.",
    "Close side seams above the marked vents, finish the vent edges, and turn the curved hem.",
  ] : campCollar ? [
    "Fuse the collar and front placket areas according to the selected fabric and interfacing instructions.",
    "Join the separate front plackets to the two centre-front edges; press the folds and work the marked buttonholes.",
    `Attach ${buttonCount} front buttons at the marked even spacing; W06 has no stand button.`,
    "Sew the yoke to the lower back with the enclosed shoulder construction; match the yoke notches.",
    "Join the upper and under camp-collar layers around their outer edges, then attach both collar layers directly into the front/back-yoke neckline seam.",
    "Sew the patch pocket to its placement mark, set the sleeves, and attach the folded sleeve bands.",
    "Close side seams above the marked vents, finish the vent edges, and turn the curved hem.",
  ] : [
    "Fuse the collar, stand, and front placket areas according to the selected fabric and interfacing instructions.",
    "Join the front plackets to the two centre-front edges; press the folds and work the marked buttonholes.",
    `Attach ${buttonCount} front buttons at the marked even spacing, plus one additional button on the collar stand.`,
    "Sew the yoke to the lower back with the enclosed shoulder construction; match the yoke notches.",
    "Join the upper and under collar, turn the points, and sew the collar into the two stand layers.",
    "Attach the outer stand to the neckline, turn the inner stand, and secure the inside edge.",
    "Sew the patch pocket to its placement mark, set the sleeves, and attach the folded sleeve bands.",
    "Close side seams above the marked vents, finish the vent edges, and turn the curved hem.",
  ];
  if (dartedBlouse) {
    construction.splice(4, 0,
      "On each mirrored front, bring the marked side bust-dart legs together, stitch from the side mouth toward the marked apex, and secure the thread. The dart is editable digital construction, not a physical fit standard.");
  }
  if (hemTurn !== WOVEN_DEFAULT_HEM_ALLOWANCE) {
    construction.splice(construction.length - 1, 0,
      `Apply a ${hemTurn.toFixed(1)} cm turn-under allowance to the front body and lower-back body hems only; the sleeve hem remains at the default ${WOVEN_DEFAULT_HEM_ALLOWANCE.toFixed(1)} cm allowance. This is a cutting allowance, not a finished POM.`);
  }
  return {
    bom: [
      { material: "Lightweight woven fabric", placement: "Body, sleeves, yoke, collar & pocket", qty: "1.5 m" },
      { material: "Fusible interfacing", placement: bandCollar ? "Collar band & front plackets" : campCollar ? "Collar & front plackets" : "Collar, stand & front plackets", qty: "0.35 m" },
      { material: "Buttons", placement: campCollar || bandCollar ? "Front placket" : "Front placket + collar stand", qty: campCollar || bandCollar ? `${buttonCount} front` : `${buttonCount} front + 1 stand` },
      { material: "Woven brand label", placement: "Centre back neck", qty: "1" },
      { material: "Care/content label", placement: "Left side seam", qty: "1" },
      { material: "All-purpose thread", placement: "All seams", qty: "1 spool" },
    ],
    construction,
  };
};

export const WOVEN_SHIRT: GarmentRecipe = {
  name: "woven-shirt",
  label: "Woven shirt",
  region: "upper",
  editRole: "front",
  a0Overflow: true,
  tiledPdfLocalCoordinates: true,
  fields: WOVEN_SHIRT_FIELDS,
  styles: WOVEN_SHIRT_STYLES,
  draft: (m, options = {}) => draftWovenShirt(m, options),
  grammar: WOVEN_SHIRT_GRAMMAR,
  notches: WOVEN_SHIRT_NOTCHES,
  notchesForOptions: (options, block) => Object.prototype.hasOwnProperty.call(options, "campCollarDepth")
    ? WOVEN_SHIRT_CAMP_COLLAR_NOTCHES
    : Object.prototype.hasOwnProperty.call(options, "bandCollarHeight")
      ? WOVEN_SHIRT_BAND_COLLAR_NOTCHES
      : Object.prototype.hasOwnProperty.call(options, "bustDartIntakeCm")
        ? block && !block.roles.front.dart ? WOVEN_SHIRT_NOTCHES : WOVEN_SHIRT_DARTED_NOTCHES
        : WOVEN_SHIRT_NOTCHES,
  poms: WOVEN_SHIRT_POMS,
  pomsForOptions: (options) => Object.prototype.hasOwnProperty.call(options, "campCollarDepth")
    ? WOVEN_SHIRT_CAMP_COLLAR_POMS
    : Object.prototype.hasOwnProperty.call(options, "bandCollarHeight")
      ? WOVEN_SHIRT_BAND_COLLAR_POMS
      : Object.prototype.hasOwnProperty.call(options, "bustDartIntakeCm")
        ? WOVEN_SHIRT_DARTED_POMS
      : Object.prototype.hasOwnProperty.call(options, "boxySideProfile")
        ? [...WOVEN_SHIRT_POMS, ...WOVEN_SHIRT_BOXY_PROFILE_POMS]
        : WOVEN_SHIRT_POMS,
  grade: WOVEN_SHIRT_GRADE,
  sizes: TSHIRT_SIZES,
  checks: () => [],
  guidance: (block, m, options = {}) => wovenShirtGuidance(block, m, options),
  sizeMetric: (block) => edgeLength(pieceEdge(rolePiece(block, "front"), "hem")),
  techPack: WOVEN_SHIRT_TECH_PACK(7),
  techPackForOptions: (options) => WOVEN_SHIRT_TECH_PACK(
    Number(options.buttonCount ?? 7), Number(options.hemTurn ?? WOVEN_HEM_TURN_OPTION.defaultValue),
    Object.prototype.hasOwnProperty.call(options, "campCollarDepth"),
    Object.prototype.hasOwnProperty.call(options, "bandCollarHeight"),
    Object.prototype.hasOwnProperty.call(options, "bustDartIntakeCm"),
  ),
  options: WOVEN_SHIRT_OPTION_DEFINITIONS,
  allowances: WOVEN_SHIRT_ALLOWANCES,
  frontNeckline: () => NECKLINE_DEFAULT,
  backNeckline: () => NECKLINE_DEFAULT,
};

// A woven skirt: deeper hem, a fold at each panel centre, a little at the waist
// for the band. Structurally unrelated to the knit tee's allowances.
// Phase B5 (Slice 57): the waistband is a real piece now — "fold" (its own
// cut-on-fold edge) gets nothing, same reasoning as "center"; "seam" (where
// it sews to the body) gets the same 1 cm the panels' own "waist" edge does.
const WOVEN_SKIRT_ALLOWANCES: AllowanceSpec = {
  default: 1.5,
  byEdge: {
    center: 0, // fold
    hem: 3,    // deep skirt turn-up
    waist: 1,  // waistband seam
    fold: 0,   // waistband's own fold
    seam: 1,   // waistband-to-body seam
  },
};

const WOVEN_SKIRT_BOM: readonly BomRow[] = [
  { material: "Cotton twill, main", placement: "Front & back panels", qty: "0.9 m" },
  { material: "Fusible interfacing", placement: "Waistband", qty: "0.2 m" },
  { material: "Invisible zip", placement: "One side seam, waistband top to hip", qty: "1" },
  { material: "All-purpose thread", placement: "All seams", qty: "1 spool" },
];

const SKIRT_TECH_PACK: TechPack = {
  bom: WOVEN_SKIRT_BOM,
  constructionNotice: "Draft guidance only; verify waistband joins, zipper method, and hip-notch placement before sewing or production.",
  construction: [
    "Overlock the exposed raw edges of the panels and waistband pieces.",
    "Join each waistband to its matching front or back panel waist edge, matching the center fold and side endpoint.",
    "Install one invisible zipper in a side opening, continuing from the waistband top through the upper skirt side seam to the hip notch.",
    "Sew the opposite side seam from waistband to hem; close the zipper-side seam from the hip notch to the hem and secure the zipper end.",
    "Turn up and hem the skirt.",
  ],
};

function skirtTechPackForOptions(options: GarmentOptions): TechPack {
  if (isCircleSkirtProfile(options)) {
    const { fullnessPercent } = circleSkirtOptions(options);
    return {
      bom: [],
      constructionNotice: "K07 Circle is an InfiniDrip digital-pattern model. Its fullness and retained waistband/side-opening path are software choices; physical fit, comfort, wear, fabric behavior, materials, sewn construction and production are not validated.",
      construction: [
        `K07 drafts two equal annular-sector panels at ${fullnessPercent}% software fullness. The modeled waist radius is derived from waist plus ease; radial length follows the editable skirt length.`,
        "The two curved front/back waistband panels use inner edges matched to the modeled waist arcs; their 3.5 cm band depth is a software default, not a sewn construction standard. The right radial edge is a digital side-opening path; no zipper product, hardware or sewn method is specified.",
        "Waist and hem POMs report cubic-curve geometry. DXF and polyline outputs approximate those curves; they do not preserve circle semantics or promise lossless CLO interchange.",
        "The shared size run and grade rules are not validated for K07. No sewn sample, physical fit, coverage, comfort, wear, material behavior, B1 approval, supplier suitability or production readiness is established.",
      ],
      measurementSpecNote: "K07 values describe the modeled digital waist-plus-ease, curve lengths and software fullness. The shared size run is not validated K07 grading or a physical size chart.",
      measurementSpecToleranceColumn: false,
      fitRecordStatusNote: "Digital circle-skirt geometry only; no sewn K07 sample or physical fit assessment is recorded.",
      fitRecordPassColumn: false,
      fitRecordToleranceColumn: false,
    };
  }
  if (isWrapSkirtProfile(options)) {
    const { frontOverlapCm, overlapFacingWidthCm } = wrapSkirtOptions(options);
    return {
      bom: [],
      constructionNotice: "Digital K06 front-overlap skirt guidance only. Overlap and facing widths are InfiniDrip software settings; the existing waistband and side-zipper path are retained. Physical coverage, fit, materials, sewing performance and production are not validated.",
      construction: [
        `K06 uses a front-overlap software setting of ${frontOverlapCm} cm and a separate digital overlap facing ${overlapFacingWidthCm} cm wide. The open front edges and facing are drafted pieces, not a sewn sample or coverage guarantee.`,
        "The existing Skirt waistband and side-zipper path are retained as software construction choices. This profile does not model a tie, button, buttonhole or reversible closure.",
        "Front and back POMs report authored digital widths; the overlap is included in the front width. These measurements are not fabric consumption, marker efficiency or a material specification.",
        "The generic Skirt size run is not validated K06 grading. Physical fit, coverage in motion, comfort, wear, material behavior, B1 approval, supplier suitability and production remain unvalidated.",
      ],
    };
  }
  if (isTieredSkirtProfile(options)) {
    const { tierCount, gatherRatio } = tieredSkirtOptions(options);
    return {
      bom: [],
      constructionNotice: "Digital K05 tiered-skirt guidance only. Tier count and gathered-join ratio are software choices; materials, consumption, physical fit, comfort, wear, validated grading, supplier suitability and production are unspecified or unvalidated.",
      construction: [
        `K05 models ${tierCount} total tiers: one shaped upper tier ending at hip depth and ${tierCount - 1} separate constant-width lower cut tiers. The lower panel lengths divide the remaining digital skirt length evenly.`,
        `Gather each lower tier's cut top edge to the preceding panel's hem seam at a ${gatherRatio.toFixed(2)} software ratio. The ratio is a product setting, not a sourced fabric-specific or sewing standard.`,
        "The top tier reuses the generic skirt's separate waistband and side-zipper path, which ends at the hip seam; lower tiers join at gathered horizontal seams.",
        "The Tier cut-width POMs describe authored digital panel dimensions before gathering. They are not marker efficiency, fabric consumption or material quantities.",
        "The generic Skirt size run is not validated K05 grading. No sewn sample, physical fit, comfort, wear, material behavior or production review is represented.",
      ],
    };
  }
  if (isBoxPleatedSkirtProfile(options)) {
    const count = options[SKIRT_BOX_PLEAT_COUNT_OPTION_ID] ?? SKIRT_BOX_PLEAT_COUNT_OPTION.defaultValue;
    const spacing = options[SKIRT_BOX_PLEAT_SPACING_OPTION_ID] ?? SKIRT_BOX_PLEAT_SPACING_OPTION.defaultValue;
    return {
      bom: [],
      constructionNotice: "Digital box-pleat layout guide only. The existing straight Skirt outline has no added cut fullness; pleat construction, material quantity, physical fit and production are unspecified or unvalidated. This is not a sewing-ready pleat pattern.",
      construction: [
        `The ${count} groups and ${spacing} cm spacing describe fold, roll and placement annotations only. These are InfiniDrip software choices, not sourced physical standards or pleat-intake dimensions.`,
        "The guide overlays the existing straight Skirt cut outline with no added cut fullness. It does not model pleat intake, a sewn fold or a construction sequence.",
        "The base Skirt's existing waistband and side-zipper pattern details remain; this profile does not claim to remove or validate them.",
        "No material quantity, graded fit, comfort, wear, sample sewing or production readiness is established.",
      ],
    };
  }
  if (isGatheredSkirtProfile(options)) {
    const { gatherRatio, casingDepthCm } = {
      gatherRatio: options[SKIRT_GATHER_RATIO_OPTION_ID] ?? SKIRT_GATHER_RATIO_OPTION.defaultValue,
      casingDepthCm: options[SKIRT_CASING_DEPTH_OPTION_ID] ?? SKIRT_CASING_DEPTH_OPTION.defaultValue,
    };
    return {
      bom: [],
      constructionNotice: "Digital pattern guidance only. The gathered cut waist, casing depth and all construction notes are software choices; elastic specification, material compatibility, physical fit, grading, sewing performance and production are unspecified or unvalidated.",
      construction: [
        `K03 models a cut-waist width at ${gatherRatio} times the measured waist, gathered to that measured waist as a digital target; shared ease affects the modeled hip only. This ratio is a software setting, not a sourced fabric or sewing standard.`,
        `Fold the casing inward on the marked fold line; the ${casingDepthCm} cm placement line is a digital stitch guide, not an elastic-width specification.`,
        "Match the front and back side-seam notches, then join the casing-side, upper-side and lower-side segments continuously.",
        "No separate waistband, zipper, elastic length, elastic width, material quantity or physical sewing method is specified.",
        "Turn and finish the skirt hem using a separately selected material and sewing method; neither is validated by this digital draft.",
      ],
    };
  }
  if (Object.prototype.hasOwnProperty.call(options, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID)) {
    return {
      ...SKIRT_TECH_PACK,
      bom: [],
      constructionNotice: "Digital pattern guidance only. The A-line-like hem sweep and construction steps are unvalidated; material selection, consumption, sewing performance, physical fit, grading and production are unspecified or unvalidated.",
      construction: [
        "This digital A-line-like profile uses a software-selected hem sweep over a dartless skirt block; it does not model literal dart transfer.",
        ...SKIRT_TECH_PACK.construction,
      ],
    };
  }
  if (Object.prototype.hasOwnProperty.call(options, SKIRT_PENCIL_HEM_TAPER_OPTION_ID)) {
    return {
      ...SKIRT_TECH_PACK,
      bom: [],
      constructionNotice: "Digital pattern guidance only. The Pencil-like hem taper and construction steps are unvalidated; material selection, consumption, sewing performance, physical fit, grading and production are unspecified or unvalidated.",
      construction: [
        "This digital Pencil-like profile uses a software-selected inward hem taper over a dartless skirt block; it does not model conventional darts or a center-back vent.",
        ...SKIRT_TECH_PACK.construction,
      ],
    };
  }
  return SKIRT_TECH_PACK;
}

export const SKIRT: GarmentRecipe = {
  name: "skirt",
  label: "Skirt",
  editRole: "front",
  fields: ["waist", "hip", "hipDepth", "length", "ease"],
  styles: SKIRT_STYLES,
  draft: (m, options = {}) => draftSkirt(m, options),
  grammar: SKIRT_GRAMMAR,
  notches: SKIRT_NOTCHES,
  poms: SKIRT_POMS,
  pomsForOptions: (options) => isCircleSkirtProfile(options)
    ? circleSkirtPoms(options)
    : isWrapSkirtProfile(options)
    ? wrapSkirtPoms(options)
    : isTieredSkirtProfile(options)
    ? tieredSkirtPoms(tieredSkirtOptions(options).tierCount)
    : isGatheredSkirtProfile(options)
    ? SKIRT_GATHERED_POMS
    : Object.prototype.hasOwnProperty.call(options, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID)
    ? [...SKIRT_POMS, SKIRT_A_LINE_HEM_POM]
    : Object.prototype.hasOwnProperty.call(options, SKIRT_PENCIL_HEM_TAPER_OPTION_ID)
      ? [...SKIRT_POMS, SKIRT_PENCIL_HEM_POM]
      : SKIRT_POMS,
  notchesForOptions: (options) => isBiasCutSkirtProfile(options)
    ? biasCutSkirtNotches()
    : isCircleSkirtProfile(options)
    ? circleSkirtNotches()
    : isWrapSkirtProfile(options)
    ? wrapSkirtNotches()
    : isTieredSkirtProfile(options)
    ? tieredSkirtNotches(options)
    : isGatheredSkirtProfile(options) ? SKIRT_GATHERED_NOTCHES : SKIRT_NOTCHES,
  grade: SKIRT_GRADE,
  sizes: TSHIRT_SIZES, // the same size run drives every garment
  checks: skirtPanelChecks,
  guidance: skirtGuidance,
  sizeMetric: (block) => circleSkirtTopology(block) ? circleSkirtHemSizeMetric(block) : frontHemWidth(block),
  allowances: WOVEN_SKIRT_ALLOWANCES,
  techPack: SKIRT_TECH_PACK,
  techPackForOptions: skirtTechPackForOptions,
  a0OverflowForOptions: (options) => isCircleSkirtProfile(options) || isGatheredSkirtProfile(options)
    || isTieredSkirtProfile(options) || isWrapSkirtProfile(options) || isBiasCutSkirtProfile(options),
  options: [SKIRT_A_LINE_HEM_SWEEP_OPTION, SKIRT_PENCIL_HEM_TAPER_OPTION,
    SKIRT_GATHER_RATIO_OPTION, SKIRT_CASING_DEPTH_OPTION,
    SKIRT_BOX_PLEAT_COUNT_OPTION, SKIRT_BOX_PLEAT_SPACING_OPTION,
    SKIRT_TIER_COUNT_OPTION, SKIRT_TIER_GATHER_RATIO_OPTION,
    SKIRT_WRAP_OVERLAP_OPTION, SKIRT_WRAP_FACING_WIDTH_OPTION, SKIRT_CIRCLE_FULLNESS_OPTION],
  draftReview: (m, options = {}) => {
    const biasCutProblem = biasCutSkirtProblem(options);
    if (biasCutProblem) {
      return { block: null, notes: [{ level: "warn", field: "waist", text: skirtProblemText(biasCutProblem) }] };
    }
    const circleProblem = circleSkirtProblem(m, options);
    if (circleProblem) {
      const field = circleProblem.includes("fullness") || circleProblem.includes("setting") || circleProblem.includes("profile")
        ? `option-${SKIRT_CIRCLE_FULLNESS_OPTION_ID}`
        : circleProblem.includes("length") ? "length"
        : circleProblem.includes("ease") ? "ease" : "waist";
      return { block: null, notes: [{ level: "warn", field, text: skirtProblemText(circleProblem) }] };
    }
    const wrapProblem = wrapSkirtProblem(m, options);
    if (wrapProblem) {
      const field = wrapProblem.includes("facing width") ? `option-${SKIRT_WRAP_FACING_WIDTH_OPTION_ID}`
        : wrapProblem.includes("front overlap") || wrapProblem.includes("front-overlap")
        ? `option-${SKIRT_WRAP_OVERLAP_OPTION_ID}`
        : wrapProblem.includes("length") ? "length"
        : wrapProblem.includes("hip depth") ? "hipDepth" : "ease";
      return { block: null, notes: [{ level: "warn", field, text: skirtProblemText(wrapProblem) }] };
    }
    const tieredProblem = tieredSkirtProblem(m, options);
    if (tieredProblem) {
      const field = tieredProblem.includes("tier count") ? `option-${SKIRT_TIER_COUNT_OPTION_ID}`
        : tieredProblem.includes("gathered join ratio") ? `option-${SKIRT_TIER_GATHER_RATIO_OPTION_ID}`
        : tieredProblem.includes("total skirt length") ? "length"
        : tieredProblem.includes("hip depth") ? "hipDepth" : "ease";
      return { block: null, notes: [{ level: "warn", field, text: skirtProblemText(tieredProblem) }] };
    }
    const problem = boxPleatGuideProblem(m, options);
    if (problem) return {
      block: null,
      notes: [{ level: "warn", field: `option-${SKIRT_BOX_PLEAT_SPACING_OPTION_ID}`, text: skirtProblemText(problem) }],
    };
    return { block: draftSkirt(m, options), notes: [] };
  },
};

export const TROUSER: GarmentRecipe = {
  name: "trouser",
  label: "Trouser",
  region: "lower",
  editRole: "frontLeft",
  a0Overflow: true,
  tiledPdfLocalCoordinates: true,
  fields: TROUSER_FIELDS,
  styles: TROUSER_STYLES,
  draft: (m, options = {}) => draftTrouserWithPockets(m, options as Partial<TrouserOptions>),
  grammar: TROUSER_GRAMMAR,
  notches: TROUSER_NOTCHES,
  poms: TROUSER_POMS,
  grade: TROUSER_GRADE,
  sizes: TROUSER_SIZES,
  checks: () => [],
  guidance: (block, m, options = {}) => trouserGuidance(block, m, options as Partial<TrouserOptions>),
  draftReview: (m, options = {}) => {
    const trouserOptions = options as Partial<TrouserOptions>;
    const drafted = draftTrouserWithPockets(m, trouserOptions);
    if (trouserOptions[TROUSER_CARGO_PROFILE_ROUTE_KEY] !== 1) return { block: drafted, notes: [] };
    const notes = trouserGuidance(drafted, m, trouserOptions);
    return { block: notes.some((note) => note.level === "warn") ? null : drafted, notes };
  },
  sizeMetric: trouserWaistSizeMetric,
  pomsForOptions: (options) => trouserPomsForOptions(options as Partial<TrouserOptions>),
  notchesForOptions: (options) => trouserNotchesForOptions(options as Partial<TrouserOptions>),
  techPack: TROUSER_TECH_PACK,
  techPackForOptions: trouserTechPackForOptions,
  options: TROUSER_SHARED_OPTION_DEFINITIONS,
  allowances: TROUSER_ALLOWANCES,
};

export const JEANS: GarmentRecipe = {
  name: "jeans",
  label: "Jeans",
  region: "lower",
  editRole: "frontLeft",
  a0Overflow: true,
  tiledPdfLocalCoordinates: true,
  fields: JEANS_FIELDS,
  styles: JEANS_STYLES,
  draft: (m, options = {}) => draftJeansCore(m, options as Partial<JeansOptions>),
  grammar: JEANS_GRAMMAR,
  draftReview: (m, options = {}) => {
    const review = draftJeansWithGuidance(m, options as Partial<JeansOptions>);
    return { block: review.block, notes: review.notes };
  },
  notches: JEANS_NOTCHES,
  poms: JEANS_POMS,
  grade: JEANS_GRADE,
  sizes: JEANS_SIZES,
  checks: () => [],
  guidance: (block) => [...reviewJeansDraft(block).notes],
  sizeMetric: (block) => edgeLength(pieceEdge(rolePiece(block, "frontLeft"), "waist")),
  techPack: JEANS_TECH_PACK,
  options: JEANS_OPTION_DEFINITIONS,
  allowances: JEANS_ALLOWANCES,
};

export const SHORTS: GarmentRecipe = {
  name: "shorts",
  label: "Shorts",
  region: "lower",
  editRole: "frontLeft",
  fields: SHORTS_FIELDS,
  styles: SHORTS_STYLES,
  draft: (m, options = {}) => draftShortsWithComponents(m, options as Partial<ShortsOptions>),
  grammar: SHORTS_GRAMMAR,
  notches: SHORTS_NOTCHES,
  poms: SHORTS_POMS,
  grade: SHORTS_GRADE,
  sizes: SHORTS_SIZES,
  checks: () => [],
  guidance: (block, m, options = {}) =>
    shortsComponentGuidance(block, m, options as Partial<ShortsOptions>),
  sizeMetric: (block) => edgeLength(pieceEdge(rolePiece(block, "frontLeft"), "waist")),
  techPack: SHORTS_TECH_PACK,
  options: SHORTS_OPTION_DEFINITIONS,
  allowances: SHORTS_ALLOWANCES,
  tiledPdfLocalCoordinates: true,
};

export const CREWNECK: GarmentRecipe = {
  name: "crewneck",
  label: "Crewneck sweatshirt",
  region: "upper",
  editRole: "front",
  fields: CREWNECK_FIELDS,
  styles: CREWNECK_STYLES,
  draft: (m, options = CREWNECK_DEFAULT_OPTIONS) => draftCrewneck(m, options),
  grammar: CREWNECK_GRAMMAR,
  notches: CREWNECK_NOTCHES,
  poms: CREWNECK_POMS,
  grade: CREWNECK_GRADE,
  sizes: CREWNECK_SIZES,
  checks: sleevedTopPanelChecks(true),
  guidance: (block, m, options = CREWNECK_DEFAULT_OPTIONS) => crewneckGuidance(block, m, options),
  sizeMetric: frontHemWidth,
  techPack: CREWNECK_TECH_PACK,
  options: CREWNECK_OPTION_DEFINITIONS,
  resolveOptionsForSize: resolveCrewneckOptionsForSize,
  allowances: CREWNECK_ALLOWANCES,
  frontNeckline: (m) => ({ shape: "crew", widthEase: m.neckWidthEase, frontDrop: m.neckDrop }),
  backNeckline: (m) => ({ shape: "crew", widthEase: m.neckWidthEase, frontDrop: m.neckDrop }),
};

export const JOGGER: GarmentRecipe = {
  name: "jogger",
  label: "Jogger",
  region: "lower",
  editRole: "frontLeft",
  a0Overflow: true,
  tiledPdfLocalCoordinates: true,
  fields: JOGGER_FIELDS,
  styles: JOGGER_STYLES,
  draft: (m, options = JOGGER_DEFAULT_OPTIONS) => draftJogger(m, options as Partial<JoggerOptions>),
  grammar: JOGGER_GRAMMAR,
  notches: JOGGER_NOTCHES,
  poms: JOGGER_POMS,
  grade: JOGGER_GRADE,
  sizes: JOGGER_SIZES,
  checks: () => [],
  guidance: (block, m, options = JOGGER_DEFAULT_OPTIONS) =>
    joggerGuidance(block, m, options as Partial<JoggerOptions>),
  sizeMetric: (block) => edgeLength(pieceEdge(rolePiece(block, "frontLeft"), "waist")),
  techPack: JOGGER_TECH_PACK,
  techPackForOptions: joggerTechPackForOptions,
  options: JOGGER_OPTION_DEFINITIONS,
  allowances: JOGGER_ALLOWANCES,
};

export const HOODIE: GarmentRecipe = {
  name: "hoodie",
  label: "Pullover hoodie",
  region: "upper",
  editRole: "front",
  fields: HOODIE_FIELDS,
  styles: HOODIE_STYLES,
  draft: (m, options = HOODIE_DEFAULT_OPTIONS) =>
    draftHoodie(m, resolveHoodieOptions(options as Partial<HoodieOptions>)),
  grammar: HOODIE_GRAMMAR,
  notches: HOODIE_NOTCHES,
  poms: HOODIE_POMS,
  grade: HOODIE_GRADE,
  sizes: HOODIE_SIZES,
  checks: sleevedTopPanelChecks(true),
  guidance: (block, m, options = HOODIE_DEFAULT_OPTIONS) =>
    hoodieGuidance(block, m, options as Partial<HoodieOptions>),
  sizeMetric: frontHemWidth,
  techPack: HOODIE_TECH_PACK,
  techPackForOptions: hoodieTechPackForOptions,
  options: HOODIE_OPTION_DEFINITIONS,
  resolveOptionsForSize: resolveHoodieOptionsForSize,
  allowances: HOODIE_ALLOWANCES,
  a0Overflow: true,
  tiledPdfLocalCoordinates: true,
};

export const GARMENTS: readonly GarmentRecipe[] = [TEE, FITTED, TANK, POLO, WOVEN_SHIRT, SKIRT, TROUSER, JEANS, SHORTS, CREWNECK, JOGGER, HOODIE];

/** Look a recipe up by its stable id; falls back to the tee. */
export function garmentByName(name: string): GarmentRecipe {
  return GARMENTS.find((g) => g.name === name) ?? TEE;
}

/** Resolve the saved Tee construction while keeping the root registry stable. */
export function garmentForConstruction(name: string, teeConstruction: TeeConstruction = "set-in"): GarmentRecipe {
  const recipe = garmentByName(name);
  return recipe.name === "tee" && teeConstruction === "raglan" ? TEE_RAGLAN : recipe;
}
