import type { TeeConstruction } from "../drafting/tshirt";
import type { GarmentRecipe, GarmentOption, GarmentOptions } from "../drafting";
import {
  FITTED_CAP_SLEEVE_ENTRY_ID,
  FITTED_PRINCESS_ENTRY_ID,
  FITTED_SCOOP_ENTRY_ID,
  FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID,
  FITTED_VNECK_ENTRY_ID,
} from "../drafting/fitted";
import {
  TANK_RACERBACK_BACK_CUT_IN_OPTION,
  TANK_RACERBACK_ENTRY_ID,
  TANK_N04_ENTRY_ID,
  TANK_N05_ENTRY_ID,
  TANK_N05_PROFILE_ROUTE_KEY,
  TANK_N06_ENTRY_ID,
  TANK_N06_PROFILE_ROUTE_KEY,
  TANK_N07_ENTRY_ID,
  TANK_N08_ENTRY_ID,
  TANK_N08_PROFILE_ROUTE_KEY,
  TANK_N08_SHELF_DROP_OPTION_ID,
  TANK_N08_SHELF_DROP_OPTION,
  TANK_SQUARE_NECK_CORNER_RADIUS_OPTION,
} from "../drafting/tank";
import { POLO_BAND_COLLAR_PROFILE_OPTION_ID, POLO_BAND_COLLAR_PROFILE_VALUE, POLO_BAND_COLLAR_STARTER_ENTRY_ID, POLO_OPTION_DEFINITIONS, POLO_ZIP_PLACKET_STARTER_ENTRY_ID, POLO_ZIPPER_CLOSURE_PROFILE_OPTION_ID, POLO_ZIPPER_CLOSURE_PROFILE_VALUE } from "../drafting/polo";
import { DEFAULT_WOVEN_SHIRT_OPTIONS, WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID, WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID, WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID, WOVEN_SHIRT_FIELDS, WOVEN_SHIRT_OPTION_DEFINITIONS } from "../drafting/shirt-contract";
import { STANDARD_M } from "../drafting";
import type { Measurements } from "../drafting/measurements";
import { SKIRT_A_LINE_ENTRY_ID, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, SKIRT_PENCIL_ENTRY_ID, SKIRT_PENCIL_HEM_TAPER_OPTION_ID,
  SKIRT_GATHERED_ENTRY_ID, SKIRT_GATHER_RATIO_OPTION_ID, SKIRT_CASING_DEPTH_OPTION_ID,
  SKIRT_BOX_PLEAT_ENTRY_ID, SKIRT_BOX_PLEAT_COUNT_OPTION_ID, SKIRT_BOX_PLEAT_SPACING_OPTION_ID,
  SKIRT_TIERED_ENTRY_ID, SKIRT_TIER_COUNT_OPTION_ID, SKIRT_TIER_GATHER_RATIO_OPTION_ID,
  SKIRT_WRAP_ENTRY_ID, SKIRT_WRAP_OVERLAP_OPTION_ID, SKIRT_WRAP_FACING_WIDTH_OPTION_ID,
  SKIRT_CIRCLE_ENTRY_ID, SKIRT_CIRCLE_FULLNESS_OPTION_ID, SKIRT_BIAS_CUT_ENTRY_ID, SKIRT_BIAS_CUT_PROFILE_ROUTE_KEY } from "../drafting/skirt";
import { FIELDS } from "./controls";
import { rangeCorrection } from "../guidance/wording";
import { DEFAULT_TROUSER_OPTIONS, TROUSER_BARREL_BOW_OPTION, TROUSER_BARREL_LEG_ENTRY_ID as TROUSER_BARREL_LEG_PROFILE_ENTRY_ID, TROUSER_BOOTCUT_ENTRY_ID as TROUSER_BOOTCUT_PROFILE_ENTRY_ID, TROUSER_PLEATED_FRONT_ENTRY_ID as TROUSER_PLEATED_FRONT_PROFILE_ENTRY_ID, TROUSER_ELASTIC_PULLON_ENTRY_ID as TROUSER_ELASTIC_PULLON_PROFILE_ENTRY_ID, TROUSER_CARGO_ENTRY_ID as TROUSER_CARGO_PROFILE_ENTRY_ID, TROUSER_FIELDS, TROUSER_OPTION_DEFINITIONS, TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY, TROUSER_BOOTCUT_PROFILE_ROUTE_KEY, TROUSER_CARGO_PROFILE_ROUTE_KEY, TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY, TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY, TROUSER_TAPERED_PROFILE_ROUTE_KEY } from "../drafting/trouser-contract";

export const POLO_CLASSIC_TWO_BUTTON_ENTRY_ID = "polo-classic-two-button-digital-v1";
export const TROUSER_CLASSIC_STRAIGHT_ENTRY_ID = "trouser-classic-straight-digital-v1";
export const TROUSER_WIDE_LEG_ENTRY_ID = "trouser-wide-leg-digital-v1";
export const TROUSER_TAPERED_ENTRY_ID = "trouser-tapered-digital-v1";
export const TROUSER_BARREL_LEG_ENTRY_ID = TROUSER_BARREL_LEG_PROFILE_ENTRY_ID;
export const TROUSER_BOOTCUT_ENTRY_ID = TROUSER_BOOTCUT_PROFILE_ENTRY_ID;
export const TROUSER_PLEATED_FRONT_ENTRY_ID = TROUSER_PLEATED_FRONT_PROFILE_ENTRY_ID;
export const TROUSER_ELASTIC_PULLON_ENTRY_ID = TROUSER_ELASTIC_PULLON_PROFILE_ENTRY_ID;
export const TROUSER_CARGO_ENTRY_ID = TROUSER_CARGO_PROFILE_ENTRY_ID;
export const POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID = "polo-classic-long-sleeve-digital-v1";
export const POLO_CLASSIC_LONG_SLEEVE_LENGTH_LABEL = "Sleeve length below cap base";
export const POLO_RELAXED_ENTRY_ID = "polo-relaxed-digital-v1";
export const POLO_CROPPED_ENTRY_ID = "polo-cropped-digital-v1";
export const POLO_LOW_EASE_ENTRY_ID = "polo-low-ease-digital-v1";
export const POLO_LONGLINE_ENTRY_ID = "polo-longline-digital-v1";
export const POLO_ZIP_PLACKET_ENTRY_ID = POLO_ZIP_PLACKET_STARTER_ENTRY_ID;
export const POLO_BAND_COLLAR_ENTRY_ID = POLO_BAND_COLLAR_STARTER_ENTRY_ID;

export interface StarterControl {
  readonly fieldId: string;
  readonly label: string;
  readonly kind: "measurement" | "option" | "design";
  readonly unit: "cm" | "%" | "buttons" | "ratio" | "groups" | "tiers" | "°";
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly defaultValue: number | null;
}

/** Option definitions one starting design exposes, shared by the editor and catalog previews. */
export function starterOptionDefinitions(recipe: GarmentRecipe, starterEntryId?: string): readonly GarmentOption[] {
  const allDefinitions = recipe.options ?? [];
  if (recipe.name !== "trouser") return allDefinitions;
  const definitions = starterEntryId === TROUSER_ELASTIC_PULLON_ENTRY_ID
    ? allDefinitions.filter((option) => option.id !== "waistbandDepth" && option.id !== "flyLength")
    : allDefinitions;
  const profileOptions = starterEntryId === TROUSER_PLEATED_FRONT_ENTRY_ID
    || starterEntryId === TROUSER_ELASTIC_PULLON_ENTRY_ID
    || starterEntryId === TROUSER_CARGO_ENTRY_ID
    ? TROUSER_OPTION_DEFINITIONS.filter((option) => option.appliesToStarterEntryId === starterEntryId
      && !definitions.some((existing) => existing.id === option.id))
    : [];
  const barrelOption = starterEntryId === TROUSER_BARREL_LEG_ENTRY_ID
    && !definitions.some((option) => option.id === TROUSER_BARREL_BOW_OPTION.id)
    ? [TROUSER_BARREL_BOW_OPTION]
    : [];
  return [...definitions, ...barrelOption, ...profileOptions];
}

/** Entry-scoped construction profiles, shared by the editor and catalog previews. */
export function starterRouteOptions(
  recipe: GarmentRecipe, options: GarmentOptions, targetStyle: string, starterEntryId?: string,
): GarmentOptions {
  if (recipe.name === "trouser") {
    if (starterEntryId === TROUSER_BOOTCUT_ENTRY_ID) return { ...options, [TROUSER_BOOTCUT_PROFILE_ROUTE_KEY]: 1 };
    if (starterEntryId === TROUSER_BARREL_LEG_ENTRY_ID) return { ...options, [TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY]: 1 };
    if (starterEntryId === TROUSER_TAPERED_ENTRY_ID) return { ...options, [TROUSER_TAPERED_PROFILE_ROUTE_KEY]: 1 };
    if (starterEntryId === TROUSER_PLEATED_FRONT_ENTRY_ID) {
      return { ...options, [TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY]: 1 };
    }
    if (starterEntryId === TROUSER_ELASTIC_PULLON_ENTRY_ID) {
      return { ...options, [TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY]: 1 };
    }
    return starterEntryId === TROUSER_CARGO_ENTRY_ID ? { ...options, [TROUSER_CARGO_PROFILE_ROUTE_KEY]: 1 } : options;
  }
  if (recipe.name === "polo") {
    if (starterEntryId === POLO_ZIP_PLACKET_ENTRY_ID) {
      const zipperOptions = Object.fromEntries(Object.entries(options).filter(([id]) => id !== "buttonCount")) as GarmentOptions;
      return { ...zipperOptions, [POLO_ZIPPER_CLOSURE_PROFILE_OPTION_ID]: POLO_ZIPPER_CLOSURE_PROFILE_VALUE };
    }
    return starterEntryId === POLO_BAND_COLLAR_ENTRY_ID
      ? { ...options, [POLO_BAND_COLLAR_PROFILE_OPTION_ID]: POLO_BAND_COLLAR_PROFILE_VALUE }
      : options;
  }
  if (recipe.name === "skirt" && starterEntryId === SKIRT_BIAS_CUT_ENTRY_ID) {
    return { ...options, [SKIRT_BIAS_CUT_PROFILE_ROUTE_KEY]: 1 };
  }
  if (recipe.name !== "tank") return options;
  if (starterEntryId === TANK_N05_ENTRY_ID) return { ...options, [TANK_N05_PROFILE_ROUTE_KEY]: 1 };
  if (starterEntryId === TANK_N08_ENTRY_ID) return { ...options, [TANK_N08_PROFILE_ROUTE_KEY]: 1 };
  return starterEntryId === TANK_N06_ENTRY_ID && targetStyle === "Crop tank"
    ? { ...options, [TANK_N06_PROFILE_ROUTE_KEY]: 1 } : options;
}

export interface StarterEntry {
  readonly entryId: string;
  readonly entryRevision: string;
  readonly recipeId: string;
  /** Optional topology discriminator for Tee construction variants within the stable Tee root. */
  readonly teeConstruction?: TeeConstruction;
  readonly recipeRevision: string;
  readonly catalogKind: "blank" | "custom-measurement";
  readonly label: string;
  readonly configuration: {
    readonly targetStyle: string;
    readonly measurements: Readonly<Record<string, number>>;
    readonly options: Readonly<Record<string, number>>;
  };
  readonly supportedControls: readonly StarterControl[];
  readonly intent: {
    readonly audience: string;
    readonly use: string;
    readonly fit: string;
    readonly bodyMaterial: string;
    readonly trimMaterial: string;
    readonly construction: string;
    readonly sizeScope: string;
  };
  readonly gates: {
    readonly b1: "pending" | "approved for digital scope";
    readonly physical: "not-validated";
  };
  readonly limits: readonly string[];
}

export interface StarterRegistry {
  readonly schemaVersion: 1;
  readonly catalogRevision: string;
  readonly entries: readonly StarterEntry[];
}

export interface StarterOrigin {
  readonly entryId: string;
  readonly entryRevision: string;
  readonly recipeId: string;
  readonly recipeRevision: string;
  readonly configurationSnapshot: StarterEntry["configuration"];
}

const TEE_CLASSIC_ENTRY: StarterEntry = {
  entryId: "tee-classic-custom-v1",
  entryRevision: "2026-10-19.3",
  recipeId: "tee",
  recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
  catalogKind: "custom-measurement",
  label: "Tee Classic · custom measurements",
  configuration: {
    targetStyle: "Classic tee",
    measurements: { ease: 7 },
    options: { chestEase: 7 },
  },
  supportedControls: [
    { fieldId: "chest", label: "Chest", kind: "measurement", unit: "cm", min: 60, max: 160, step: 1, defaultValue: null },
    { fieldId: "shoulderWidth", label: "Shoulder width (biacromial breadth)", kind: "measurement", unit: "cm", min: 30, max: 70, step: 0.1, defaultValue: null },
    { fieldId: "bicep", label: "Bicep", kind: "measurement", unit: "cm", min: 20, max: 60, step: 1, defaultValue: null },
    { fieldId: "length", label: "Length", kind: "design", unit: "cm", min: 59, max: 74, step: 1, defaultValue: null },
    { fieldId: "armholeDepth", label: "Armhole depth", kind: "measurement", unit: "cm", min: 12, max: 40, step: 1, defaultValue: null },
    { fieldId: "sleeveLength", label: "Sleeve length", kind: "measurement", unit: "cm", min: 8, max: 70, step: 1, defaultValue: null },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: 7, max: 12, step: 1, defaultValue: 7 },
    { fieldId: "chestEase", label: "Classic chest ease", kind: "option", unit: "cm", min: 7, max: 12, step: 0.5, defaultValue: 7 },
  ],
  intent: {
    audience: "Adult women aged 20–39 in South Korea; intended design audience, not a representativeness or fit claim.",
    use: "Custom-measurement-first casual home sewing.",
    fit: "Classic crew-neck, short-sleeve Tee; 7 cm shared and chest ease are product choices, not a validated fit target.",
    bodyMaterial: "95/5 cotton-spandex single jersey as design intent; no tested compatibility or numerical stretch/recovery requirement.",
    trimMaterial: "Matching 1×1 rib neckline as design intent; no tested compatibility claim.",
    construction: "Existing Tee draft guidance for home sewing; BOM quantities are estimates.",
    sizeScope: "One custom-measurement draft only. The Tech Pack maps modeled length to HPS-to-hem; its Tol columns are generic recipe references, not validated tolerances for this starter.",
  },
  gates: { b1: "approved for digital scope", physical: "not-validated" },
  limits: [
    "Body measurements are user-entered; the app does not capture or qualify measurement technique.",
    "Displayed geometry and POMs are modeled digital values, not sewn measurements or fit evidence.",
    "No fit-probability, physical-fit, material-compatibility, starter-specific grading, manufacturing, supplier, or production claim.",
    "The generic material selector and stretch heuristic do not model the declared 95/5 cotton-spandex intent; 7 cm ease remains a product choice, not a fabric-derived recommendation.",
    "Exports do not carry this registry entry ID or revision; BOM material names and quantities remain generic recipe estimates.",
    "Tech Pack size labels (such as M) and XS–XL graded outputs use the generic Tee recipe size run; they are not starter-specific size or grade guidance. Only the one custom-measurement draft is in scope.",
    "This starter selector is unavailable in the separate project custom-one-size workflow.",
    "No garment artwork or aggregate survey data are included; user-imported artwork requires separate rights clearance.",
    "Independent B1 review approves this limited digital scope; physical validation has not been performed.",
  ],
};

const TEE_CLASSIC_BLANK_ENTRY: StarterEntry = {
  entryId: "tee-classic-digital-v1",
  entryRevision: "2026-10-20.1",
  recipeId: "tee",
  recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
  catalogKind: "blank",
  label: "Tee Classic · software defaults",
  configuration: {
    targetStyle: "Classic tee",
    measurements: {
      chest: 100,
      shoulderWidth: 45,
      bicep: 38,
      length: 70,
      armholeDepth: 24,
      sleeveLength: 22,
      ease: 7,
    },
    options: { chestEase: 7 },
  },
  supportedControls: [
    { fieldId: "chest", label: "Chest", kind: "measurement", unit: "cm", min: 60, max: 160, step: 1, defaultValue: 100 },
    { fieldId: "shoulderWidth", label: "Shoulder width (biacromial breadth)", kind: "measurement", unit: "cm", min: 30, max: 70, step: 0.1, defaultValue: 45 },
    { fieldId: "bicep", label: "Bicep", kind: "measurement", unit: "cm", min: 20, max: 60, step: 1, defaultValue: 38 },
    { fieldId: "length", label: "Length", kind: "design", unit: "cm", min: 59, max: 74, step: 1, defaultValue: 70 },
    { fieldId: "armholeDepth", label: "Armhole depth", kind: "measurement", unit: "cm", min: 12, max: 40, step: 1, defaultValue: 24 },
    { fieldId: "sleeveLength", label: "Sleeve length", kind: "measurement", unit: "cm", min: 8, max: 70, step: 1, defaultValue: 22 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: 7, max: 12, step: 1, defaultValue: 7 },
    { fieldId: "chestEase", label: "Classic chest ease", kind: "option", unit: "cm", min: 7, max: 12, step: 0.5, defaultValue: 7 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured home-sewing Tee draft; editable before saving.",
    fit: "Classic crew-neck, short-sleeve Tee; software defaults and 7 cm ease are product choices, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Tee draft logic as a digital starting point; sewn construction has not been validated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "STANDARD_M contributes software starting values only; it is not a population-derived or validated size-M profile.",
    "The modeled geometry and POM values are digital outputs, not sewn measurements or physical-fit evidence.",
    "The 7 cm ease values are product choices, not fit, fabric, or wearer recommendations.",
    "No physical-fit, comfort, wear, material-performance, validated-grading, supplier, manufacturing, or production claim.",
    "Existing generic Tee size-run and export behavior is not a validated size profile or starter-specific grading contract.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TEE_RELAXED_BLANK_ENTRY: StarterEntry = {
  entryId: "tee-relaxed-digital-v1",
  entryRevision: "2026-10-20.1",
  recipeId: "tee",
  recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
  catalogKind: "blank",
  label: "Tee Relaxed · software defaults",
  configuration: {
    targetStyle: "Relaxed tee",
    measurements: { ...TEE_CLASSIC_BLANK_ENTRY.configuration.measurements, ease: 13 },
    options: {},
  },
  supportedControls: TEE_CLASSIC_BLANK_ENTRY.supportedControls
    .filter((control) => control.fieldId !== "chestEase")
    .map((control) => control.fieldId === "ease"
      ? { ...control, min: 13, max: 18, defaultValue: 13 }
      : control),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured relaxed crew-neck, short-sleeve Tee draft; editable before saving.",
    fit: "Relaxed crew-neck, short-sleeve Tee; 13 cm ease is a software choice, not a validated fit target.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Tee draft logic as a digital starting point; sewn construction has not been validated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "STANDARD_M contributes software starting values only; it is not a population-derived or validated size-M profile.",
    "The modeled geometry and POM values are digital outputs, not sewn measurements or physical-fit evidence.",
    "The 13 cm ease is a product choice at the lower bound of the code-defined Relaxed tee style range, not a fit, fabric, or wearer recommendation.",
    "No physical-fit, comfort, wear, material-performance, validated-grading, supplier, manufacturing, or production claim.",
    "Existing generic Tee size-run and export behavior is not a validated size profile or starter-specific grading contract.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TEE_BOXY_CROP_BLANK_ENTRY: StarterEntry = {
  entryId: "tee-boxy-crop-digital-v1",
  entryRevision: "2026-10-20.1",
  recipeId: "tee",
  recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
  catalogKind: "blank",
  label: "Tee Boxy Crop · software defaults",
  configuration: {
    targetStyle: "Boxy crop",
    measurements: {
      ...TEE_CLASSIC_BLANK_ENTRY.configuration.measurements,
      length: 54,
      ease: 17,
    },
    options: {},
  },
  supportedControls: TEE_CLASSIC_BLANK_ENTRY.supportedControls
    .filter((control) => control.fieldId !== "chestEase")
    .map((control) => {
      if (control.fieldId === "ease") return { ...control, min: 13, max: 30, defaultValue: 17 };
      if (control.fieldId === "length") return { ...control, min: 40, max: 57, defaultValue: 54 };
      return control;
    }),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Boxy crop Tee draft; editable before saving.",
    fit: "Boxy crop configuration; 17 cm ease and 54 cm length are software choices, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Tee topology and standard shoulder/sleeve attachment; drop-shoulder geometry is not implemented and sewn construction has not been validated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "STANDARD_M contributes software starting values only; it is not a population-derived or validated size-M profile.",
    "The modeled geometry and POM values are digital outputs, not sewn measurements or physical-fit evidence.",
    "The 17 cm ease and 54 cm length are product choices, not fit, fabric, or wearer recommendations.",
    "No physical-fit, comfort, wear, material-performance, validated-grading, supplier, manufacturing, or production claim.",
    "Existing generic Tee size-run and export behavior is not a validated size profile or starter-specific grading contract.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TEE_CROP_BLANK_ENTRY: StarterEntry = {
  entryId: "tee-cropped-digital-v1",
  entryRevision: "2026-10-20.1",
  recipeId: "tee",
  recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
  catalogKind: "blank",
  label: "Tee Crop · software defaults",
  configuration: {
    targetStyle: "Crop tee",
    measurements: {
      ...TEE_CLASSIC_BLANK_ENTRY.configuration.measurements,
      length: 53,
      ease: 7,
    },
    options: {},
  },
  supportedControls: TEE_CLASSIC_BLANK_ENTRY.supportedControls
    .filter((control) => control.fieldId !== "chestEase")
    .map((control) => {
      if (control.fieldId === "ease") return { ...control, min: 0, max: 12, defaultValue: 7 };
      if (control.fieldId === "length") return { ...control, min: 40, max: 57, defaultValue: 53 };
      return control;
    }),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Crop tee draft; editable before saving.",
    fit: "Cropped crew-neck, short-sleeve Tee configuration; 7 cm ease and 53 cm length are software choices, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Tee draft logic and pattern topology as a digital starting point; sewn construction has not been validated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "STANDARD_M contributes software starting values only; it is not a population-derived or validated size-M profile.",
    "The modeled geometry and POM values are digital outputs, not sewn measurements or physical-fit evidence.",
    "The 7 cm ease and 53 cm length are product choices, not fit, fabric, or wearer recommendations.",
    "No physical-fit, comfort, wear, material-performance, validated-grading, supplier, manufacturing, or production claim.",
    "Existing generic Tee size-run and export behavior is not a validated size profile or starter-specific grading contract.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TEE_LONGLINE_BLANK_ENTRY: StarterEntry = {
  entryId: "tee-longline-digital-v1",
  entryRevision: "2026-10-21.1",
  recipeId: "tee",
  recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
  catalogKind: "blank",
  label: "Tee Longline · software defaults",
  configuration: {
    targetStyle: "Longline tee",
    measurements: {
      ...TEE_CLASSIC_BLANK_ENTRY.configuration.measurements,
      length: 80,
      ease: 7,
    },
    options: {},
  },
  supportedControls: TEE_CLASSIC_BLANK_ENTRY.supportedControls
    .filter((control) => control.fieldId !== "chestEase")
    .map((control) => {
      if (control.fieldId === "ease") return { ...control, min: 7, max: 18, defaultValue: 7 };
      if (control.fieldId === "length") return { ...control, min: 78, max: 100, defaultValue: 80 };
      return control;
    }),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Longline crew-neck, short-sleeve Tee draft; editable before saving.",
    fit: "Longline crew-neck, short-sleeve Tee; 7 cm ease and 80 cm length are software choices, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Tee draft logic and pattern topology as a digital starting point; sewn construction has not been validated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile. The Tech Pack maps modeled length to HPS-to-hem; Tol ± values are generic Tee recipe references, not validated tolerances for this starter.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "STANDARD_M contributes software starting values only; it is not a population-derived or validated size-M profile.",
    "The modeled geometry and POM values are digital outputs, not sewn measurements or physical-fit evidence.",
    "The 7 cm ease and 80 cm length are product choices, not fit, fabric, or wearer recommendations.",
    "No physical-fit, comfort, wear, material-performance, validated-grading, supplier, manufacturing, or production claim.",
    "Existing generic Tee size-run and export behavior is not a validated size profile or starter-specific grading contract.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TEE_VNECK_BLANK_ENTRY: StarterEntry = {
  entryId: "tee-vneck-digital-v1",
  entryRevision: "2026-10-21.1",
  recipeId: "tee",
  recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
  catalogKind: "blank",
  label: "Tee V-neck · software defaults",
  configuration: {
    targetStyle: "Classic tee",
    measurements: { ...TEE_CLASSIC_BLANK_ENTRY.configuration.measurements },
    options: { ...TEE_CLASSIC_BLANK_ENTRY.configuration.options, teeVNeckDropCm: 5 },
  },
  supportedControls: [
    ...TEE_CLASSIC_BLANK_ENTRY.supportedControls,
    { fieldId: "teeVNeckDropCm", label: "Front V-neck drop", kind: "option", unit: "cm", min: 0, max: 15, step: 0.5, defaultValue: 5 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured V-neck, short-sleeve Tee draft; editable before saving.",
    fit: "Starts from 7 cm ease and a 5 cm added front drop; both are editable software defaults, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses existing Tee body and sleeve topology with digital V-front geometry. The V-neck finish and band construction are unresolved; sewing is not validated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "STANDARD_M contributes software starting values only; it is not a population-derived or validated size-M profile.",
    "The modeled geometry and POM values are digital outputs, not sewn measurements or physical-fit evidence.",
    "The 7 cm ease and 5 cm added front drop are product choices, not fit, fabric, or wearer recommendations.",
    "The V-neck band geometry, output, and construction are unresolved; this candidate remains outside the 56 digitally complete count until digital acceptance.",
    "No physical-fit, comfort, wear, material-performance, validated-grading, supplier, manufacturing, or production claim.",
    "Existing generic Tee size-run and export behavior is not a validated size profile or starter-specific grading contract.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TEE_SCOOP_BLANK_ENTRY: StarterEntry = {
  entryId: "tee-scoop-digital-v1",
  entryRevision: "2026-10-21.1",
  recipeId: "tee",
  recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
  catalogKind: "blank",
  label: "Tee Scoop-neck · software defaults",
  configuration: {
    targetStyle: "Classic tee",
    measurements: { ...TEE_CLASSIC_BLANK_ENTRY.configuration.measurements },
    options: { ...TEE_CLASSIC_BLANK_ENTRY.configuration.options, teeScoopNeckDropCm: 5 },
  },
  supportedControls: [
    ...TEE_CLASSIC_BLANK_ENTRY.supportedControls,
    { fieldId: "teeScoopNeckDropCm", label: "Front Scoop extra depth", kind: "option", unit: "cm", min: 0, max: 15, step: 0.5, defaultValue: 5 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured rounded Scoop-neck, short-sleeve Tee draft; editable before saving.",
    fit: "Starts from 7 cm ease and a 5 cm added front depth; both are editable software defaults, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses existing Tee body and sleeve topology with a rounded front scoop. The selected-size band is the existing provisional rectangle derived from the active neckline seamline; sewing and physical fit are not validated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "STANDARD_M contributes software starting values only; it is not a population-derived or validated size-M profile.",
    "The modeled geometry and POM values are digital outputs, not sewn measurements or physical-fit evidence.",
    "The 7 cm ease and 5 cm added front depth are product choices, not fit, fabric, or wearer recommendations.",
    "The selected-size neckband template is provisional; fabric stretch/recovery and physical construction have not been validated.",
    "No physical-fit, comfort, wear, material-performance, validated-grading, supplier, manufacturing, or production claim.",
    "Existing generic Tee size-run and export behavior is not a validated size profile or starter-specific grading contract.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TEE_RAGLAN_BLANK_ENTRY: StarterEntry = {
  ...TEE_CLASSIC_BLANK_ENTRY,
  entryId: "tee-raglan-digital-v1",
  entryRevision: "2026-10-22.1",
  recipeRevision: "raglan-tee-v1",
  teeConstruction: "raglan",
  label: "Tee Raglan · software defaults",
  intent: {
    ...TEE_CLASSIC_BLANK_ENTRY.intent,
    use: "Preconfigured crew-neck, short-sleeve Raglan Tee draft; editable before saving.",
    fit: "Crew-neck Raglan construction; 7 cm ease and all dimensions are software choices, not validated fit targets.",
    construction: "Uses a distinct digital Raglan body and sleeve topology with paired raglan seam-length construction, notches, and a crew neckline. No sewn garment or physical fit has been validated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile. Generic Tee grading remains software output until separately validated for this construction.",
  },
  limits: [
    "STANDARD_M contributes software starting values only; it is not a population-derived or validated size-M profile.",
    "The body, sleeve, POM, notch, and seam-length outputs are digital construction data, not sewn measurements or physical-fit evidence.",
    "The 7 cm ease and all dimensions are product-software choices, not fit, fabric, or wearer recommendations.",
    "The generic Tee grade rule is reused as a software starting point; this starter's graded-size behavior has not been independently validated.",
    "No physical-fit, comfort, wear, material-performance, supplier, manufacturing, or production claim.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const FITTED_TEE_BLANK_ENTRY: StarterEntry = {
  entryId: "fitted-tee-digital-v1",
  entryRevision: "2026-10-22.1",
  recipeId: "fitted",
  recipeRevision: "fitted-bust-dart-v1",
  catalogKind: "blank",
  label: "Fitted crew Tee · software defaults",
  configuration: {
    targetStyle: "Fitted tee",
    measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
    options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28 },
  },
  supportedControls: [
    ...TEE_CLASSIC_BLANK_ENTRY.supportedControls.filter((control) => control.fieldId !== "chestEase"),
    { fieldId: "dartIntake", label: "Bust dart intake", kind: "option", unit: "cm", min: 0.5, max: 8, step: 0.5, defaultValue: 4 },
    { fieldId: "bustApexHorizontal", label: "Bust apex across half-front", kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 55 },
    { fieldId: "bustApexVertical", label: "Bust apex from underarm to hem", kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 28 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured bust-darted fitted crew Tee draft; editable before saving.",
    fit: "Fitted construction label; 7 cm ease and dart controls are software defaults, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Fitted recipe with one retained bust dart. The dart-closed side and level-hem reference is a digital construction check, not a sewn-garment simulation.",
    sizeScope: "One software-default profile based on the existing T01 measurement contract; not a population chart, validated size profile, or validated Fitted grade run.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The seven measurements and three dart controls are editable software defaults, not sourced fit or population standards.",
    "The open cut pattern retains one bust dart; the closed-reference side and hem checks do not predict sewn fit.",
    "Generic Tee grading is software output and has not been independently validated for this Fitted starter.",
    "No physical-fit, comfort, wear, material-performance, supplier, manufacturing, or production claim.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const FITTED_WAIST_DART_TEE_BLANK_ENTRY: StarterEntry = {
  entryId: "fitted-waist-dart-tee-digital-v1",
  entryRevision: "2026-10-22.1",
  recipeId: "fitted",
  recipeRevision: "fitted-waist-dart-v1",
  catalogKind: "blank",
  label: "Waist-darted fitted Tee · software defaults",
  configuration: {
    targetStyle: "Fitted tee",
    measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
    options: {
      dartIntake: 4,
      bustApexHorizontal: 55,
      bustApexVertical: 28,
      waistDartWaistlineFromHps: 43,
      waistDartIntake: 2,
      waistDartLength: 10,
      waistDartPosition: 45,
    },
  },
  supportedControls: [
    ...FITTED_TEE_BLANK_ENTRY.supportedControls,
    { fieldId: "waistDartWaistlineFromHps", label: "Waistline depth from HPS", kind: "option", unit: "cm", min: 30, max: 60, step: 1, defaultValue: 43 },
    { fieldId: "waistDartIntake", label: "Waist dart intake", kind: "option", unit: "cm", min: 0.5, max: 6, step: 0.5, defaultValue: 2 },
    { fieldId: "waistDartLength", label: "Waist dart length", kind: "option", unit: "cm", min: 4, max: 18, step: 1, defaultValue: 10 },
    { fieldId: "waistDartPosition", label: "Waist dart across half-front", kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 45 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured waist-darted fitted crew Tee draft; editable before saving.",
    fit: "Fitted construction label; 7 cm ease and all bust/waist-dart values are software defaults, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Fitted recipe, bust dart and shared Tee back/sleeve, with a new front waist dart represented by internal construction marks. The app does not simulate sewn take-up or predict physical fit.",
    sizeScope: "One software-default profile seeded from the existing F01 measurement vector; not a population chart, validated size-M profile, or validated Fitted grade run.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The seven body measurements and seven dart controls are editable software defaults or geometry guardrails, not sourced fit or population standards.",
    "Waistline depth is an internal pattern coordinate from HPS, not a body-waist measurement; the waist circumference does not locate it vertically.",
    "The internal waist-dart marks describe construction intent; they do not simulate fabric take-up, sewn shape, or fit.",
    "Generic Tee grading is software output and has not been independently validated for this Fitted construction.",
    "B1 technical-design review is pending. No physical-fit, comfort, wear, material-performance, supplier, manufacturing, or production claim.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const FITTED_PRINCESS_TEE_BLANK_ENTRY: StarterEntry = {
  entryId: FITTED_PRINCESS_ENTRY_ID,
  entryRevision: "2026-10-23.1",
  recipeId: "fitted",
  recipeRevision: "fitted-princess-seam-v1",
  catalogKind: "blank",
  label: "Princess-seam fitted Tee · software defaults",
  configuration: {
    targetStyle: "Fitted tee",
    measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
    options: {
      princessSeamShaping: 2,
      princessApexHorizontal: 55,
      princessApexVertical: 28,
      princessShoulderOrigin: 60,
    },
  },
  supportedControls: [
    ...FITTED_TEE_BLANK_ENTRY.supportedControls.filter((control) =>
      !["dartIntake", "bustApexHorizontal", "bustApexVertical"].includes(control.fieldId)),
    { fieldId: "princessSeamShaping", label: "Princess-seam shaping offset", kind: "option", unit: "cm", min: 0, max: 6, step: 0.5, defaultValue: 2 },
    { fieldId: "princessApexHorizontal", label: "Seam apex across half-front", kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 55 },
    { fieldId: "princessApexVertical", label: "Seam apex from underarm to hem", kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 28 },
    { fieldId: "princessShoulderOrigin", label: "Seam start across shoulder", kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 60 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured princess-seam fitted crew Tee draft; editable before saving.",
    fit: "Fitted construction label; 7 cm ease and princess-seam controls are software defaults, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses a center-front piece on fold and two mirrored side-front pieces joined by a shoulder-origin princess seam. The digital seam is not a simulation of sewn fit or physical behavior.",
    sizeScope: "One software-default profile seeded from the existing Fitted measurement vector; not a population chart or validated Fitted grade run.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The seven measurements and four princess-seam controls are editable software values, not sourced fit, anatomical, or population standards.",
    "The side-front pattern is one mirrored-pair geometry; the marker estimates one copy unless a quantity-aware output says otherwise.",
    "The generic Tee grade rule is software output and has not been independently validated for this Fitted construction.",
    "B1 technical-design review is pending. No physical-fit, comfort, wear, material-performance, supplier, manufacturing, or production claim.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const FITTED_VNECK_TEE_BLANK_ENTRY: StarterEntry = {
  entryId: FITTED_VNECK_ENTRY_ID,
  entryRevision: "2026-10-23.1",
  recipeId: "fitted",
  recipeRevision: "fitted-v-neck-v1",
  catalogKind: "blank",
  label: "Fitted V-neck Tee · software defaults",
  configuration: {
    targetStyle: "Fitted tee",
    measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
    options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28, teeVNeckDropCm: 5 },
  },
  supportedControls: [
    ...FITTED_TEE_BLANK_ENTRY.supportedControls,
    { fieldId: "teeVNeckDropCm", label: "Front V-neck drop", kind: "option", unit: "cm", min: 0, max: 15, step: 0.5, defaultValue: 5 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured fitted, bust-darted V-neck Tee draft; editable before saving.",
    fit: "The Fitted label and all measurements, dart controls, V-drop and band settings are software defaults, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Fitted bust-dart front and shared back/sleeve with an entry-scoped straight V neckline. The selected-size V-band join is a digital construction choice, not sewn-fit or material evidence.",
    sizeScope: "One software-default profile based on the existing F01 measurement contract; not a population chart, validated size profile, or validated Fitted grade run.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The seven measurements, three bust-dart values and 5 cm V drop are editable software defaults or geometry controls, not sourced fit or population standards.",
    "The V-band SVG and matching Tech Pack are selected-size digital outputs; graded V-band output is not supplied.",
    "The 75% band-length setting and 2 cm finished width are software choices, not material or recovery recommendations.",
    "Generic Tee grading remains software output and has not been independently validated for this Fitted V-neck starter.",
    "B1 technical-design review is pending. No physical-fit, comfort, wear, material-performance, supplier, manufacturing, or production claim.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const FITTED_SCOOP_TEE_BLANK_ENTRY: StarterEntry = {
  entryId: FITTED_SCOOP_ENTRY_ID,
  entryRevision: "2026-10-23.1",
  recipeId: "fitted",
  recipeRevision: "fitted-scoop-v1",
  catalogKind: "blank",
  label: "Fitted Scoop-neck Tee · software defaults",
  configuration: {
    targetStyle: "Fitted tee",
    measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
    options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28, teeScoopNeckDropCm: 5 },
  },
  supportedControls: [
    ...FITTED_TEE_BLANK_ENTRY.supportedControls,
    { fieldId: "teeScoopNeckDropCm", label: "Front Scoop extra depth", kind: "option", unit: "cm", min: 0, max: 15, step: 0.5, defaultValue: 5 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured fitted, bust-darted Scoop-neck Tee draft; editable before saving.",
    fit: "The Fitted label and all measurements, dart controls, Scoop depth and band settings are software defaults, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Fitted bust-dart front and shared back/sleeve with an entry-scoped rounded Scoop neckline. The selected-size rectangle band is a digital construction choice, not sewn-fit or material evidence.",
    sizeScope: "One software-default profile based on the existing F01 measurement contract; not a population chart, validated size profile, or validated Fitted grade run.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The seven measurements, three bust-dart values and 5 cm Scoop depth are editable software defaults or geometry controls, not sourced fit or population standards.",
    "The rectangle neckband SVG and matching Tech Pack are selected-size digital outputs; graded neckband output is not supplied.",
    "The 75% band-length setting and 2 cm finished width are software choices, not material or recovery recommendations.",
    "Generic Tee grading remains software output and has not been independently validated for this Fitted Scoop-neck starter.",
    "B1 technical-design review is pending. No physical-fit, comfort, wear, material-performance, supplier, manufacturing, or production claim.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

export const FITTED_CAP_SLEEVE_LENGTH_LABEL = "Sleeve length below modeled cap base";
export const FITTED_SLEEVE_LENGTH_BELOW_CAP_BASE_LABEL = FITTED_CAP_SLEEVE_LENGTH_LABEL;

const FITTED_CAP_SLEEVE_TEE_BLANK_ENTRY: StarterEntry = {
  entryId: FITTED_CAP_SLEEVE_ENTRY_ID,
  entryRevision: "2026-10-24.1",
  recipeId: "fitted",
  recipeRevision: "fitted-cap-sleeve-v1",
  catalogKind: "blank",
  label: "Fitted Cap-Sleeve Tee · software defaults",
  configuration: {
    targetStyle: "Fitted tee",
    measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 8, ease: 7 },
    options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28, capSleeveUnderarmTrimCm: 0.6 },
  },
  supportedControls: [
    ...FITTED_TEE_BLANK_ENTRY.supportedControls.map((control) => control.fieldId === "sleeveLength"
      ? { ...control, label: FITTED_CAP_SLEEVE_LENGTH_LABEL, min: 8, max: 10, step: 1, defaultValue: 8 }
      : control),
    { fieldId: "capSleeveUnderarmTrimCm", label: "Underarm taper per side", kind: "option", unit: "cm", min: 0, max: 1.5, step: 0.1, defaultValue: 0.6 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured fitted cap-sleeve Tee draft; measurements and underarm taper remain editable.",
    fit: "Fitted construction label and all dimensions are software choices, not validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Keeps the Fitted bust-dart front, shared back, and set-in sleeve cap solved to the actual assembled armhole. The sleeve-length input is the distance below the modeled cap base; the separate sleeve-length POM includes cap height. The F06-only underarm taper changes the sleeve sides toward the hem. This is digital construction geometry, not sewn fit.",
    sizeScope: "One software-default profile based on the existing Fitted measurement vector; not a population chart, validated size profile, or validated Fitted grade run.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The seven body measurements, three bust-dart controls, 8 cm sleeve-length default and underarm taper are software values, not sourced fit or population standards.",
    "Sleeve length is measured in this draft from the solved cap base to the hem; the sleeve-length POM includes the modeled cap height.",
    "The F06 taper is a digital side-shape control; it does not establish sleeve fit, comfort, mobility, or wearability.",
    "Generic Tee grading is software output and has not been independently validated for this Fitted construction.",
    "B1 technical-design review is pending. No physical-fit, comfort, wear, material-performance, supplier, manufacturing, or production claim.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const FITTED_THREE_QUARTER_SLEEVE_TEE_BLANK_ENTRY: StarterEntry = {
  entryId: FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID,
  entryRevision: "2026-10-24.1",
  recipeId: "fitted",
  recipeRevision: "fitted-three-quarter-sleeve-v1",
  catalogKind: "blank",
  label: "Fitted Three-Quarter-Sleeve Tee · software defaults",
  configuration: {
    targetStyle: "Fitted tee",
    measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 38, ease: 7 },
    options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28 },
  },
  supportedControls: FITTED_TEE_BLANK_ENTRY.supportedControls.map((control) => control.fieldId === "sleeveLength"
    ? { ...control, label: FITTED_SLEEVE_LENGTH_BELOW_CAP_BASE_LABEL, min: 34, max: 44, step: 1, defaultValue: 38 }
    : control),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured fitted three-quarter-sleeve Tee draft; measurements and bust-dart controls remain editable.",
    fit: "Fitted and three-quarter-sleeve are style labels; 7 cm ease and 38 cm below-cap-base sleeve length are software choices, not validated fit targets or anatomical guarantees.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Keeps the Fitted bust-dart front, shared back, and set-in sleeve cap solved to the actual assembled armhole. Sleeve length is measured below the modeled cap base; the separate sleeve-length POM includes cap height. The three-quarter label identifies a digital style profile and does not guarantee an elbow-to-wrist endpoint. This is digital construction geometry, not sewn fit.",
    sizeScope: "One software-default profile based on the existing Fitted measurement vector; not a population chart, validated size profile, or validated Fitted grade run.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The seven body measurements, three bust-dart controls, 38 cm sleeve-length default and 34–44 cm sleeve range are software choices, not sourced fit or population standards.",
    "The three-quarter style label does not locate the wearer's elbow or wrist; the profile has no wearer arm-length or elbow/wrist inputs and does not guarantee an anatomical endpoint.",
    "Sleeve length is measured in this draft below the solved cap base; the sleeve-length POM also includes modeled cap height.",
    "Generic Tee grading is software output and has not been independently validated for this Fitted construction.",
    "B1 technical-design review is pending. No physical-fit, comfort, mobility, wear, material-performance, supplier, manufacturing, or production claim.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const FITTED_CROPPED_TEE_BLANK_ENTRY: StarterEntry = {
  entryId: "fitted-cropped-tee-digital-v1",
  entryRevision: "2026-10-24.1",
  recipeId: "fitted",
  recipeRevision: "fitted-cropped-v1",
  catalogKind: "blank",
  label: "Cropped fitted Tee · software defaults",
  configuration: {
    targetStyle: "Cropped fitted tee",
    measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 53, armholeDepth: 24, sleeveLength: 22, ease: 7 },
    options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28 },
  },
  supportedControls: FITTED_TEE_BLANK_ENTRY.supportedControls.map((control) => control.fieldId === "length"
    ? { ...control, min: 40, max: 57, step: 1, defaultValue: 53 }
    : control),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured cropped fitted bust-dart Tee draft; measurements and bust-dart controls remain editable.",
    fit: "Cropped fitted is a digital style label; 7 cm ease and 53 cm body length are software defaults, not validated fit targets or a physical crop landmark.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Fitted recipe with one retained bust dart and shared back and set-in sleeves. The F01 dart-closed side and level-hem reference remains a digital construction check, not a sewn-garment simulation.",
    sizeScope: "One software-default profile based on the existing F01 measurement vector; not a population chart, validated size profile, or validated Fitted grade run.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The seven measurements, three bust-dart controls, 53 cm length default and 40–57 cm range are editable software values, not sourced fit, crop-landmark, or population standards.",
    "The length input is a modeled HPS-to-hem value and does not locate a physical crop endpoint on any wearer.",
    "The retained open bust dart and dart-closed side/hem checks are digital geometry, not evidence of sewn fit.",
    "Generic Tee grading is software output and has not been independently validated for this Fitted construction.",
    "B1 technical-design review is pending. No physical-fit, comfort, wear, material-performance, supplier, manufacturing, or production claim.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TANK_CLASSIC_SCOOP_BLANK_ENTRY: StarterEntry = {
  entryId: "tank-classic-scoop-digital-v1",
  entryRevision: "2026-10-24.1",
  recipeId: "tank",
  recipeRevision: "tank-classic-scoop-v1",
  catalogKind: "blank",
  label: "Classic scoop Tank · software defaults",
  configuration: {
    targetStyle: "Classic tank",
    measurements: {
      chest: 100,
      shoulderWidth: 45,
      length: 70,
      armholeDepth: 24,
      strapWidth: 8,
      neckDrop: 5,
      neckWidthEase: 0,
      ease: 10,
    },
    options: {},
  },
  supportedControls: [
    { fieldId: "chest", label: "Chest", kind: "measurement", unit: "cm", min: 60, max: 160, step: 1, defaultValue: 100 },
    { fieldId: "shoulderWidth", label: "Shoulder width (biacromial breadth)", kind: "measurement", unit: "cm", min: 30, max: 70, step: 0.1, defaultValue: 45 },
    { fieldId: "length", label: "Length", kind: "design", unit: "cm", min: 59, max: 74, step: 1, defaultValue: 70 },
    { fieldId: "armholeDepth", label: "Armhole depth", kind: "design", unit: "cm", min: 12, max: 40, step: 1, defaultValue: 24 },
    { fieldId: "strapWidth", label: "Strap width (finished)", kind: "design", unit: "cm", min: 0, max: 15, step: 0.5, defaultValue: 8 },
    { fieldId: "neckDrop", label: "Neck scoop depth", kind: "design", unit: "cm", min: 0, max: 18, step: 0.5, defaultValue: 5 },
    { fieldId: "neckWidthEase", label: "Neckline width adjustment", kind: "design", unit: "cm", min: -4, max: 12, step: 0.5, defaultValue: 0 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: 5, max: 10, step: 1, defaultValue: 10 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Classic scoop Tank draft; all existing controls remain editable before saving.",
    fit: "Classic scoop Tank profile; the numeric values are software choices, not validated fit targets or physical standards.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Tank root: two body panels, scoop front, crew back, sleeveless armholes, and shoulder and side joins. This is digital construction only; no separate strap-width POM or sewn-construction validation is provided.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile. The existing generic Tank size run is not a validated N01 grade.",
  },
  gates: { b1: "approved for digital scope", physical: "not-validated" },
  limits: [
    "STANDARD_M values are editable software starting values only; they are not population-derived or validated size-M measurements.",
    "The 8 cm strap span is a modeled design value from neckline edge to armhole start, not a sourced physical wide/narrow standard. No physical strap-width, coverage, support, comfort, or fit claim.",
    "The modeled Tank geometry and POMs are digital outputs, not sewn measurements or physical-fit evidence.",
    "The generic Tank size run and Tech Pack are not a validated size profile or grading contract for N01.",
    "Independent B1 review passes only the stated digital-design scope. Physical validation, fit, comfort, wear, material performance, supplier suitability, manufacturing, and production remain not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TANK_HIGH_NECK_BLANK_ENTRY: StarterEntry = {
  entryId: "tank-high-neck-digital-v1",
  entryRevision: "2026-10-25.1",
  recipeId: "tank",
  recipeRevision: "tank-high-round-v1",
  catalogKind: "blank",
  label: "High-neck Tank · software defaults",
  configuration: {
    targetStyle: "Classic tank",
    measurements: {
      chest: 100, shoulderWidth: 45, length: 70, armholeDepth: 24,
      strapWidth: 8, neckDrop: 0, neckWidthEase: 0, ease: 10,
    },
    options: {},
  },
  supportedControls: [
    { fieldId: "chest", label: "Chest", kind: "measurement", unit: "cm", min: 60, max: 160, step: 1, defaultValue: 100 },
    { fieldId: "shoulderWidth", label: "Shoulder width (biacromial breadth)", kind: "measurement", unit: "cm", min: 30, max: 70, step: 0.1, defaultValue: 45 },
    { fieldId: "length", label: "Length", kind: "design", unit: "cm", min: 59, max: 74, step: 1, defaultValue: 70 },
    { fieldId: "armholeDepth", label: "Armhole depth", kind: "design", unit: "cm", min: 12, max: 40, step: 1, defaultValue: 24 },
    { fieldId: "strapWidth", label: "Strap width (finished)", kind: "design", unit: "cm", min: 0, max: 15, step: 0.5, defaultValue: 8 },
    { fieldId: "neckDrop", label: "Additional front neckline drop", kind: "design", unit: "cm", min: 0, max: 18, step: 0.5, defaultValue: 0 },
    { fieldId: "neckWidthEase", label: "Neckline width adjustment", kind: "design", unit: "cm", min: -4, max: 12, step: 0.5, defaultValue: 0 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: 5, max: 10, step: 1, defaultValue: 10 },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured higher round front-neckline Tank draft relative to N01; all existing controls remain editable before saving.",
    fit: "Higher round front-neckline profile relative to N01; the numeric values are software choices, not validated fit targets or physical standards.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing Tank root: two body panels, a higher round front neckline relative to N01, crew back, sleeveless armholes, and shoulder and side joins. No built-up neck, collar, neckband, facing, zipper, or modeled stabilization is included; this is digital construction only.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile. The generic Tank size run is not a validated N02 grade.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 0 cm additional front neckline drop and 0 cm shared width adjustment are editable InfiniDrip software choices, not sourced physical dimensions or population standards; at the same body inputs N02 is 5 cm higher at front center than N01's 5 cm default.",
    "This profile uses the existing round Tank neckline curve only. It does not provide a built-up neck, standing collar, neckband, facing, zipper, or modeled neckline stabilization.",
    "The modeled Tank geometry and POMs are digital outputs, not sewn measurements or evidence of physical fit, coverage, comfort, or wear.",
    "The generic Tank size run and Tech Pack are not a validated size profile or grading contract for N02.",
    "B1 technical-design review is pending. Physical validation, fit, comfort, wear, material performance, supplier suitability, manufacturing, and production remain not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TANK_RACERBACK_BLANK_ENTRY: StarterEntry = {
  entryId: TANK_RACERBACK_ENTRY_ID,
  entryRevision: "2026-10-25.1",
  recipeId: "tank",
  recipeRevision: "tank-racerback-v1",
  catalogKind: "blank",
  label: "Racerback Tank · software defaults",
  configuration: {
    targetStyle: "Classic tank",
    measurements: { ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.configuration.measurements },
    options: { [TANK_RACERBACK_BACK_CUT_IN_OPTION.id]: TANK_RACERBACK_BACK_CUT_IN_OPTION.defaultValue },
  },
  supportedControls: [
    ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.supportedControls,
    {
      fieldId: TANK_RACERBACK_BACK_CUT_IN_OPTION.id,
      label: TANK_RACERBACK_BACK_CUT_IN_OPTION.label,
      kind: "option",
      unit: "cm",
      min: TANK_RACERBACK_BACK_CUT_IN_OPTION.min,
      max: TANK_RACERBACK_BACK_CUT_IN_OPTION.max,
      step: TANK_RACERBACK_BACK_CUT_IN_OPTION.step,
      defaultValue: TANK_RACERBACK_BACK_CUT_IN_OPTION.defaultValue,
    },
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Racerback Tank draft with an editable back-armhole cut-in software control.",
    fit: "N01-based software profile; values are editable defaults, not validated fit targets or physical standards.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No trim-material compatibility claim.",
    construction: "Uses the existing two-panel Tank root with a distinct inward-cut back armhole curve; no separate yoke, lining, shelf bra, elastic, hardware, or extra body piece is implied. Digital construction only.",
    sizeScope: "One software-default profile seeded from the N01 Tank values; not a population chart or validated size-M profile. The generic Tank size run is not validated grading for N03.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 3 cm default and 0–6 cm range are InfiniDrip software choices, not sourced physical dimensions, fit targets, or sewn tolerances.",
    "Only the N03 back armhole curve changes; shoulder and underarm endpoints and the existing Tank shoulder/side joins remain fixed.",
    "The modeled geometry and POMs are digital outputs, not sewn measurements or evidence of fit, coverage, comfort, or wear.",
    "Binding consumption, N03 grading, fabric/material performance, supplier suitability, manufacturing, and production remain unvalidated.",
    "B1 technical-design review is pending. Physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TANK_SQUARE_NECK_BLANK_ENTRY: StarterEntry = {
  ...TANK_CLASSIC_SCOOP_BLANK_ENTRY,
  entryId: TANK_N04_ENTRY_ID,
  entryRevision: "2026-10-25.1",
  recipeRevision: "tank-square-neck-v1",
  label: "Square-neck Tank · software defaults",
  configuration: {
    targetStyle: TANK_CLASSIC_SCOOP_BLANK_ENTRY.configuration.targetStyle,
    measurements: { ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.configuration.measurements },
    options: {
      [TANK_SQUARE_NECK_CORNER_RADIUS_OPTION.id]: TANK_SQUARE_NECK_CORNER_RADIUS_OPTION.defaultValue,
    },
  },
  supportedControls: [
    ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.supportedControls.map((control) =>
      control.fieldId === "neckDrop" ? { ...control, label: "Front neckline drop" } : control),
    {
      fieldId: TANK_SQUARE_NECK_CORNER_RADIUS_OPTION.id,
      label: TANK_SQUARE_NECK_CORNER_RADIUS_OPTION.label,
      kind: "option",
      unit: "cm",
      min: TANK_SQUARE_NECK_CORNER_RADIUS_OPTION.min,
      max: TANK_SQUARE_NECK_CORNER_RADIUS_OPTION.max,
      step: TANK_SQUARE_NECK_CORNER_RADIUS_OPTION.step,
      defaultValue: TANK_SQUARE_NECK_CORNER_RADIUS_OPTION.defaultValue,
    },
  ],
  intent: {
    ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.intent,
    use: "Preconfigured Square-neck Tank digital shell; all shared Tank controls and the N04-only corner setting remain editable before saving.",
    fit: "Square-front digital outline profile; the editable numeric values are software choices, not validated fit targets or physical standards.",
    construction: "Uses the existing Tank root: two body panels, an editable multi-segment square front neckline, crew back, sleeveless armholes, and shoulder and side joins. The neckline finish is unspecified; no facing or binding template is included. Digital construction only.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart or validated size-M profile. The generic Tank size run is not validated grading for N04.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 0 cm default and 0–1.5 cm square-corner range are provisional InfiniDrip software values, not sourced garment standards, sewing radii, or sewn tolerances.",
    "The N04 option changes only the digital front corner; it does not specify a neckline finish, facing, binding, sewn tolerance, or construction method.",
    "The modeled Tank geometry and POMs are digital outputs, not sewn measurements or evidence of fit, coverage, comfort, or wear.",
    "Materials and consumption are unspecified. The generic Tank size run is not validated grading for N04.",
    "B1 technical-design review is pending. Physical validation, fit, comfort, wear, material performance, supplier suitability, manufacturing, and production remain not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};
const TANK_V_NECK_BLANK_ENTRY: StarterEntry = {
  ...TANK_CLASSIC_SCOOP_BLANK_ENTRY,
  entryId: TANK_N05_ENTRY_ID,
  entryRevision: "2026-10-25.1",
  recipeRevision: "tank-v-neck-v1",
  label: "V-neck Tank · software defaults",
  configuration: {
    targetStyle: TANK_CLASSIC_SCOOP_BLANK_ENTRY.configuration.targetStyle,
    measurements: { ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.configuration.measurements },
    options: {},
  },
  supportedControls: TANK_CLASSIC_SCOOP_BLANK_ENTRY.supportedControls.map((control) =>
    control.fieldId === "neckDrop" ? { ...control, label: "Front neckline drop" } : control),
  intent: {
    ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.intent,
    use: "Preconfigured V-neck Tank digital shell; the existing front-drop and neckline-width controls remain editable.",
    fit: "N01-derived Tank software values with a V front; defaults are not validated fit targets or physical standards.",
    construction: "Uses the existing Tank root: two body panels, a digital V front, crew back, sleeveless armholes, and shoulder and side joins. Neckline finish is unspecified; no facing or binding template is included. Digital construction only.",
    sizeScope: "One software-default profile seeded from the N01 Tank values; not a population chart or validated size-M profile. The generic Tank size run is not validated grading for N05.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The shared N01 measurements and controls are InfiniDrip software choices, not sourced physical dimensions, fit targets, or population standards.",
    "N05 changes only the digital front neckline shape; the shared neckline-width and front-drop controls remain editable. No facing, binding template, sewn tolerance, or construction method is specified.",
    "The modeled Tank geometry and POMs are digital outputs, not sewn measurements or evidence of fit, coverage, comfort, or wear.",
    "Materials, consumption, N05-specific grading, supplier suitability, manufacturing, and production remain unvalidated.",
    "B1 technical-design review is pending. Physical validation, fit, comfort, wear, material performance, and production remain not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};
const TANK_CROPPED_BLANK_ENTRY: StarterEntry = {
  ...TANK_CLASSIC_SCOOP_BLANK_ENTRY,
  entryId: TANK_N06_ENTRY_ID,
  entryRevision: "2026-10-26.1",
  recipeRevision: "tank-cropped-v1",
  label: "Cropped Tank · software defaults",
  configuration: {
    targetStyle: "Crop tank",
    measurements: { ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.configuration.measurements, length: 53, ease: 7 },
    options: {},
  },
  supportedControls: TANK_CLASSIC_SCOOP_BLANK_ENTRY.supportedControls.map((control) =>
    control.fieldId === "length"
      ? { ...control, min: 40, max: 57, defaultValue: 53 }
      : control.fieldId === "ease"
        ? { ...control, min: 0, max: 10, defaultValue: 7 }
        : control),
  intent: {
    ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.intent,
    use: "Preconfigured Cropped Tank digital shell; all existing Tank controls remain editable.",
    fit: "N01-derived software values with a 53 cm body length and 7 cm ease as explicit product defaults; not physical crop landmarks, fit targets, or standards.",
    construction: "Uses the existing Tank root: two body panels, scoop front, crew back, sleeveless armholes, and shoulder and side joins. The Crop tank style uses the existing HPS-to-hem body-length control; no physical crop landmark, neckline finish, facing, or binding is specified.",
    sizeScope: "One software-default profile seeded from N01 with N06-specific body length and ease choices; not a population chart or validated size-M profile. The generic Tank size run is not validated grading for N06.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The shared N01 values and N06 body-length/ease defaults are editable software choices, not physical dimensions, fit targets, or population standards.",
    "Crop tank body length is measured in software from high-point shoulder to hem; no physical crop location, wearer reference, or intended waist/hip placement has been established.",
    "The modeled Tank geometry and POMs are digital outputs, not sewn measurements or evidence of fit, coverage, comfort, or wear.",
    "Materials, consumption, N06-specific grading, supplier suitability, manufacturing, and production remain unvalidated.",
    "B1 technical-design review is pending. Physical validation, fit, comfort, wear, material performance, and production remain not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};
const TANK_LONGLINE_BLANK_ENTRY: StarterEntry = {
  ...TANK_CLASSIC_SCOOP_BLANK_ENTRY,
  entryId: TANK_N07_ENTRY_ID,
  entryRevision: "2026-10-26.1",
  recipeRevision: "tank-longline-v1",
  label: "Longline Tank · software defaults",
  configuration: {
    targetStyle: "Longline tank",
    measurements: { ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.configuration.measurements, length: 89, ease: 10 },
    options: {},
  },
  supportedControls: TANK_CLASSIC_SCOOP_BLANK_ENTRY.supportedControls.map((control) =>
    control.fieldId === "length"
      ? { ...control, min: 78, max: 100, defaultValue: 89 }
      : control.fieldId === "ease"
        ? { ...control, min: 5, max: 14, defaultValue: 10 }
        : control),
  intent: {
    ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.intent,
    use: "Preconfigured Longline Tank digital profile; all existing Tank controls remain editable.",
    fit: "N01-derived software values with 89 cm body length and 10 cm ease as explicit product defaults; not physical hem placement, fit targets, or standards.",
    construction: "Uses the existing Tank root: two body panels, scoop front, crew back, sleeveless armholes, and shoulder and side joins. Longline body length is an HPS-to-hem software control; no physical hem endpoint, neckline finish, facing, or binding is specified.",
    sizeScope: "One software-default profile seeded from N01 with N07-specific body length and ease choices; not a population chart or validated size-M profile. The generic Tank size run is not validated grading for N07.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The shared N01 values and N07 body-length/ease defaults are editable software choices, not physical dimensions, fit targets, or population standards.",
    "Longline Tank body length is measured in software from high-point shoulder to hem; no physical hem location, wearer reference, or coverage target has been established.",
    "The modeled Tank geometry and POMs are digital outputs, not sewn measurements or evidence of fit, coverage, comfort, or wear.",
    "The generic Tank size run is not validated grading for N07; materials, consumption, supplier suitability, manufacturing, and production remain unvalidated.",
    "B1 technical-design review is pending. Physical hem placement, fit, comfort, wear, material performance, and production remain not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};
const TANK_SHELF_LINED_BLANK_ENTRY: StarterEntry = {
  ...TANK_CLASSIC_SCOOP_BLANK_ENTRY,
  entryId: TANK_N08_ENTRY_ID,
  entryRevision: "2026-10-26.1",
  recipeRevision: "tank-shelf-lined-v1",
  label: "Shelf-lined Tank · software defaults",
  configuration: {
    targetStyle: "Classic tank",
    measurements: { ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.configuration.measurements },
    options: { [TANK_N08_SHELF_DROP_OPTION_ID]: TANK_N08_SHELF_DROP_OPTION.defaultValue },
  },
  supportedControls: [
    ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.supportedControls,
    {
      fieldId: TANK_N08_SHELF_DROP_OPTION_ID,
      label: TANK_N08_SHELF_DROP_OPTION.label,
      kind: "option",
      unit: "cm",
      min: TANK_N08_SHELF_DROP_OPTION.min,
      max: TANK_N08_SHELF_DROP_OPTION.max,
      step: TANK_N08_SHELF_DROP_OPTION.step,
      defaultValue: TANK_N08_SHELF_DROP_OPTION.defaultValue,
    },
  ],
  intent: {
    ...TANK_CLASSIC_SCOOP_BLANK_ENTRY.intent,
    use: "Preconfigured shelf-lined Tank digital pattern with an editable software shelf-hem offset.",
    fit: "The shelf drop is an editable digital shape setting, not an underbust position, physical-support level, or fit target.",
    bodyMaterial: "No shell or shelf material compatibility claim.",
    trimMaterial: "Elastic material and dimensions are unspecified; no compatibility claim.",
    construction: "Existing Tank shell plus separate on-fold inner shelf front/back panels. The digital shelf hem carries an elastic-attachment placement mark; physical sewing and elastic specification are not supplied.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart, validated size-M profile, or validated grade for N08.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 14 cm default and 2–15 cm / 1 cm range are explicit software choices, not sourced underbust positions, anatomical measurements, fit targets, or standards.",
    "The added shelf-front/back panels and elastic-attachment mark are digital pattern data only; the software does not establish physical support, fit, comfort, coverage, wear, or sewing performance.",
    "Elastic width, cut length, tension, material, sourcing and consumption are unspecified. No cups, padding, power mesh, or support-material architecture is included.",
    "The generic Tank size run is not validated grading for N08. The modeled geometry and POMs are digital outputs, not sewn measurements.",
    "B1 technical-design review is pending. Physical validation, supplier suitability, manufacturing, and production remain not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};
const POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS = {
  chest: 100,
  shoulderWidth: 45,
  bicep: 38,
  length: 70,
  armholeDepth: 24,
  sleeveLength: 22,
  ease: 10,
} as const;

const POLO_CLASSIC_TWO_BUTTON_OPTIONS = {
  buttonCount: 2,
  placketLength: 14,
  placketWidth: 3,
  standHeight: 2,
  collarLeafDepth: 5,
  standFrontRise: 0.75,
  collarPointExtension: 1.5,
  sideVentDepth: 6,
  backHemDrop: 1.5,
} as const;

const POLO_ZIP_PLACKET_OPTIONS = {
  placketLength: POLO_CLASSIC_TWO_BUTTON_OPTIONS.placketLength,
  placketWidth: POLO_CLASSIC_TWO_BUTTON_OPTIONS.placketWidth,
  standHeight: POLO_CLASSIC_TWO_BUTTON_OPTIONS.standHeight,
  collarLeafDepth: POLO_CLASSIC_TWO_BUTTON_OPTIONS.collarLeafDepth,
  standFrontRise: POLO_CLASSIC_TWO_BUTTON_OPTIONS.standFrontRise,
  collarPointExtension: POLO_CLASSIC_TWO_BUTTON_OPTIONS.collarPointExtension,
  sideVentDepth: POLO_CLASSIC_TWO_BUTTON_OPTIONS.sideVentDepth,
  backHemDrop: POLO_CLASSIC_TWO_BUTTON_OPTIONS.backHemDrop,
} as const;

const POLO_CLASSIC_TWO_BUTTON_BLANK_ENTRY: StarterEntry = {
  entryId: POLO_CLASSIC_TWO_BUTTON_ENTRY_ID,
  entryRevision: "2026-10-26.1",
  recipeId: "polo",
  recipeRevision: "polo-classic-two-button-v1",
  catalogKind: "blank",
  label: "Polo Classic two-button · software defaults",
  configuration: {
    targetStyle: "Classic polo",
    measurements: POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS,
    options: POLO_CLASSIC_TWO_BUTTON_OPTIONS,
  },
  supportedControls: [
    ...TEE_CLASSIC_BLANK_ENTRY.supportedControls
      .filter((control) => control.kind !== "option")
      .map((control) => ({
        ...control,
        defaultValue: POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS[
          control.fieldId as keyof typeof POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS
        ],
      })),
    ...POLO_OPTION_DEFINITIONS.map((option) => ({
      fieldId: option.id,
      label: option.label,
      kind: "option" as const,
      unit: option.unit === "buttons" ? "buttons" as const : "cm" as const,
      min: option.min,
      max: option.max,
      step: option.step,
      defaultValue: POLO_CLASSIC_TWO_BUTTON_OPTIONS[option.id as keyof typeof POLO_CLASSIC_TWO_BUTTON_OPTIONS],
    })),
  ],
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Classic short-sleeve Polo draft with an editable 2–3 front-button software choice.",
    fit: "The measurement and button-count values are editable software defaults, not validated fit targets or physical standards.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, stabilizer, thread, or trim-material compatibility claim.",
    construction: "Uses the existing Polo recipe with short sleeves, a collar and stand, and paired folded front plackets. The selected 2–3 count controls digital button and buttonhole marks plus Tech Pack quantities; physical sewing performance is not established.",
    sizeScope: "One software-default profile seeded from STANDARD_M; not a population chart, validated size-M profile, or validated P01 grade run.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "Two buttons are this profile's software default; the 2–3 count range is an editable product choice, not a universal Polo rule or sourced physical standard.",
    "The selected count changes digital button/buttonhole marks and estimated Tech Pack/BOM copy; it does not establish sewn usability, button strength, or placket performance.",
    "The measurements and other option values are editable software defaults, not sourced fit or population standards.",
    "The modeled geometry, POMs, selected-size output and generic Polo size run are digital outputs, not sewn measurements, validated P01 grading, or evidence of fit, comfort, or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing, or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const POLO_CLASSIC_LONG_SLEEVE_MEASUREMENTS = {
  ...POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS,
  sleeveLength: 55,
} as const;

const POLO_CLASSIC_LONG_SLEEVE_BLANK_ENTRY: StarterEntry = {
  entryId: POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID,
  entryRevision: "2026-10-31.1",
  recipeId: "polo",
  recipeRevision: "polo-classic-long-sleeve-v1",
  catalogKind: "blank",
  label: "Polo Classic long-sleeve · software defaults",
  configuration: {
    targetStyle: "Classic polo",
    measurements: POLO_CLASSIC_LONG_SLEEVE_MEASUREMENTS,
    options: POLO_CLASSIC_TWO_BUTTON_OPTIONS,
  },
  supportedControls: POLO_CLASSIC_TWO_BUTTON_BLANK_ENTRY.supportedControls.map((control) =>
    control.fieldId === "sleeveLength"
      ? { ...control, label: POLO_CLASSIC_LONG_SLEEVE_LENGTH_LABEL, min: 45, max: 70, defaultValue: 55 }
      : control),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Classic long-sleeve Polo draft; editable before saving.",
    fit: "Long-sleeve software profile; its sleeve setting is not a wrist endpoint or validated fit target.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, stabilizer, thread, or trim-material compatibility claim.",
    construction: "Uses the existing Polo recipe and one-piece set-in sleeve geometry without a modeled cuff or sleeve band. The 2 cm hem turn-under/topstitch is a source-linked construction reference only; sewn performance is unvalidated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Polo size run is not a validated P02 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 55 cm default and 45–70 cm range are product settings measured below the modeled cap base, not sourced physical dimensions, wrist endpoints, or fit targets.",
    "The 2 cm sleeve-hem turn-under/topstitch is a Style Arc construction reference, not a validated InfiniDrip construction or physical sewing result.",
    "The modeled geometry and POMs are digital outputs, not sewn measurements or evidence of fit, comfort, or wear.",
    "The generic Polo size run is not a validated P02 grade. No material performance, consumption, supplier, manufacturing, or production claim is established.",
    "B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const POLO_RELAXED_MEASUREMENTS = {
  ...POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS,
  ease: 15,
} as const;

const POLO_RELAXED_BLANK_ENTRY: StarterEntry = {
  entryId: POLO_RELAXED_ENTRY_ID,
  entryRevision: "2026-11-01.1",
  recipeId: "polo",
  recipeRevision: "polo-relaxed-v1",
  catalogKind: "blank",
  label: "Polo Relaxed · software defaults",
  configuration: {
    targetStyle: "Relaxed polo",
    measurements: POLO_RELAXED_MEASUREMENTS,
    options: POLO_CLASSIC_TWO_BUTTON_OPTIONS,
  },
  supportedControls: POLO_CLASSIC_TWO_BUTTON_BLANK_ENTRY.supportedControls.map((control) =>
    control.fieldId === "ease"
      ? { ...control, min: 13, max: 18, step: 1, defaultValue: 15 }
      : control.fieldId === "length"
      ? { ...control, min: 59, max: 78 }
      : control),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Relaxed Polo draft using an editable software ease choice and P01's two-button short-sleeve starting configuration.",
    fit: "The 15 cm ease default is an InfiniDrip software choice within the existing relaxed-style band, not a sourced physical standard or validated fit target.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, stabilizer, thread, or trim-material compatibility claim.",
    construction: "Uses the existing Polo recipe, collar and stand, paired folded front plackets, and P01's short-sleeve configuration. No boxy or drop-shoulder geometry is added.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Polo size run is not a validated P03 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 15 cm ease default and 13–18 cm range are InfiniDrip software choices, not sourced physical dimensions, standards, or validated fit targets.",
    "Relaxed names the existing software profile; the recipe adds no boxy or drop-shoulder geometry.",
    "The modeled geometry, POMs, selected-size output, and generic Polo size run are digital outputs, not sewn measurements, validated P03 grading, or evidence of fit, comfort, or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing, or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const POLO_CROPPED_MEASUREMENTS = {
  ...POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS,
  length: 53,
} as const;

const POLO_CROPPED_BLANK_ENTRY: StarterEntry = {
  entryId: POLO_CROPPED_ENTRY_ID,
  entryRevision: "2026-11-01.1",
  recipeId: "polo",
  recipeRevision: "polo-cropped-v1",
  catalogKind: "blank",
  label: "Polo Cropped · software defaults",
  configuration: {
    targetStyle: "Cropped polo",
    measurements: POLO_CROPPED_MEASUREMENTS,
    options: POLO_CLASSIC_TWO_BUTTON_OPTIONS,
  },
  supportedControls: POLO_CLASSIC_TWO_BUTTON_BLANK_ENTRY.supportedControls.map((control) =>
    control.fieldId === "length"
      ? { ...control, min: 44, max: 57, defaultValue: 53 }
      : control),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Cropped Polo draft using an editable software body-length choice and P01's two-button short-sleeve starting configuration.",
    fit: "The 53 cm default and 44–57 cm range are InfiniDrip software choices; they do not define a sourced physical crop position or validated fit target.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, stabilizer, thread, or trim-material compatibility claim.",
    construction: "Uses the existing Polo recipe, collar and stand, paired folded front plackets, and P01's short-sleeve configuration. No new body, shoulder, sleeve, collar, or placket geometry is added.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Polo size run is not a validated P04 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 53 cm default and 44–57 cm range are InfiniDrip software choices, not sourced physical dimensions, crop landmarks, standards, or validated fit targets.",
    "Cropped names the software length profile; no physical hem location, coverage, mobility, comfort, or wear result is established.",
    "The modeled geometry, POMs, selected-size output, and generic Polo size run are digital outputs, not sewn measurements or validated P04 grading.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing, or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const POLO_LOW_EASE_MEASUREMENTS = {
  ...POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS,
  ease: 5,
} as const;

const POLO_LOW_EASE_BLANK_ENTRY: StarterEntry = {
  entryId: POLO_LOW_EASE_ENTRY_ID,
  entryRevision: "2026-11-01.1",
  recipeId: "polo",
  recipeRevision: "polo-low-ease-v1",
  catalogKind: "blank",
  label: "Polo Low-ease · software defaults",
  configuration: {
    targetStyle: "Low-ease polo",
    measurements: POLO_LOW_EASE_MEASUREMENTS,
    options: POLO_CLASSIC_TWO_BUTTON_OPTIONS,
  },
  supportedControls: POLO_CLASSIC_TWO_BUTTON_BLANK_ENTRY.supportedControls.map((control) =>
    control.fieldId === "ease"
      ? { ...control, min: 3, max: 6, step: 1, defaultValue: 5 }
      : control),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Low-ease Polo draft using an editable software ease choice and P01's two-button short-sleeve starting configuration.",
    fit: "The 5 cm default and 3–6 cm range are InfiniDrip software choices, not sourced physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, stabilizer, thread, or trim-material compatibility claim.",
    construction: "Uses the existing Polo recipe, collar and stand, paired folded front plackets, and P01's short-sleeve configuration. No darted or independently shaped waist construction is added.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Polo size run is not a validated P05 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 5 cm default and 3–6 cm ease range are InfiniDrip software choices, not sourced physical dimensions, standards, or validated fit targets.",
    "Low-ease names the software ease profile; no darted or independently shaped waist construction is added.",
    "The modeled geometry, POMs, selected-size output, and generic Polo size run are digital outputs, not sewn measurements, validated P05 grading, or evidence of fit, comfort, or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing, or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const POLO_LONGLINE_MEASUREMENTS = {
  ...POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS,
  length: 89,
} as const;

const POLO_LONGLINE_BLANK_ENTRY: StarterEntry = {
  entryId: POLO_LONGLINE_ENTRY_ID,
  entryRevision: "2026-11-01.1",
  recipeId: "polo",
  recipeRevision: "polo-longline-v1",
  catalogKind: "blank",
  label: "Polo Longline · software defaults",
  configuration: {
    targetStyle: "Longline polo",
    measurements: POLO_LONGLINE_MEASUREMENTS,
    options: POLO_CLASSIC_TWO_BUTTON_OPTIONS,
  },
  supportedControls: POLO_CLASSIC_TWO_BUTTON_BLANK_ENTRY.supportedControls.map((control) =>
    control.fieldId === "ease"
      ? { ...control, min: 7, max: 18, step: 1, defaultValue: 10 }
      : control.fieldId === "length"
      ? { ...control, min: 78, max: 100, step: 1, defaultValue: 89 }
      : control),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Longline Polo digital profile using the existing Polo recipe and P01 two-button starting configuration; editable before saving.",
    fit: "The 10 cm ease default and 89 cm modeled HPS-to-hem length are software choices within the existing Longline Polo ranges, not physical standards, hem targets, or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, stabilizer, thread, or trim-material compatibility claim.",
    construction: "Uses the existing Polo geometry, collar and stand, short sleeves, paired folded front plackets, and side-vent checks. No new longline construction feature is added.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Polo size run is not a validated P06 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 10 cm ease default and 7–18 cm range, plus 89 cm length default and 78–100 cm range, are InfiniDrip software choices, not sourced physical dimensions, standards, hem targets, or validated fit targets.",
    "Length is modeled from high-point shoulder to hem; it does not identify a physical hem location or universal longline length.",
    "The existing Polo recipe is reused without new construction features; existing placket/vent checks are digital checks, not evidence of sewability or physical performance.",
    "The modeled geometry, POMs, selected-size output, and generic Polo size run are digital outputs, not sewn measurements, validated P06 grading, or evidence of fit, comfort, or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing, or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const POLO_ZIP_PLACKET_BLANK_ENTRY: StarterEntry = {
  entryId: POLO_ZIP_PLACKET_ENTRY_ID,
  entryRevision: "2026-11-01.1",
  recipeId: "polo",
  recipeRevision: "polo-zip-placket-v1",
  catalogKind: "blank",
  label: "Polo Zip-placket · software defaults",
  configuration: {
    targetStyle: "Classic polo",
    measurements: POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS,
    options: POLO_ZIP_PLACKET_OPTIONS,
  },
  supportedControls: POLO_CLASSIC_TWO_BUTTON_BLANK_ENTRY.supportedControls
    .filter((control) => control.fieldId !== "buttonCount")
    .map((control) => control.fieldId === "placketLength"
      ? { ...control, label: "Modeled zipper opening length", min: 14, max: 30, step: 0.5, defaultValue: 14 }
      : control.fieldId === "placketWidth"
        ? { ...control, label: "Finished zipper-placket width", min: 2, max: 4, step: 0.5, defaultValue: 3 }
        : control),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Zip-placket Polo digital profile with an editable modeled zipper opening and finished zipper-placket width; based on P01's short-sleeve Polo measurements and non-closure choices.",
    fit: "The 14 cm modeled opening and 3 cm finished zipper-placket width are InfiniDrip software choices, not sourced physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No zipper type/material, tape-width, stabilizer, thread, or trim-material compatibility claim.",
    construction: "Uses the existing Polo body, collar and stand with one centered partial zipper opening, one folded finish strip, and lower-end reinforcement. No separate shield, buttons, or buttonholes are included.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Polo size run is not a validated P07 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 14 cm opening default and 14–30 cm range, plus 3 cm finished-width default and 2–4 cm range, are InfiniDrip software choices, not sourced physical dimensions or standards.",
    "The zipper tape paths are schematic placement data; no zipper type, tape width, top-stop clearance, physical compatibility, or purchasing specification is defined.",
    "The modeled geometry, POMs, selected-size output, and generic Polo size run are digital outputs, not sewn measurements, validated P07 grading, or evidence of fit, comfort, or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing, or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const POLO_BAND_COLLAR_OPTIONS = {
  buttonCount: 2,
  placketLength: 14,
  placketWidth: 3,
  standHeight: 2,
  standFrontRise: 0.75,
  sideVentDepth: 6,
  backHemDrop: 1.5,
} as const;

const POLO_BAND_COLLAR_BLANK_ENTRY: StarterEntry = {
  entryId: POLO_BAND_COLLAR_ENTRY_ID,
  entryRevision: "2026-11-02.1",
  recipeId: "polo",
  recipeRevision: "polo-band-collar-v1",
  catalogKind: "blank",
  label: "Polo Band-collar half-placket · software defaults",
  configuration: {
    targetStyle: "Classic polo",
    measurements: POLO_CLASSIC_TWO_BUTTON_MEASUREMENTS,
    options: POLO_BAND_COLLAR_OPTIONS,
  },
  supportedControls: POLO_CLASSIC_TWO_BUTTON_BLANK_ENTRY.supportedControls
    .filter((control) => control.fieldId !== "collarLeafDepth" && control.fieldId !== "collarPointExtension")
    .map((control) => control.fieldId === "standHeight"
      ? { ...control, label: "Finished band height", min: 1, max: 3, step: 0.5, defaultValue: 2 }
      : control),
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured band-collar half-placket Polo draft with editable digital construction choices.",
    fit: "Measurements, band height, placket dimensions and button count are software defaults, not physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, stabilizer, thread or trim-material compatibility claim.",
    construction: "Uses the existing Polo body, short sleeves and paired button plackets with two shaped collar-band layers and no pointed leaf or collar-band button. Construction is digital only; sewn performance is unvalidated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Polo size run is not a validated P08 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 2 cm finished band height (1–3 cm), 14 cm placket opening (14–30 cm), 3 cm placket width (2–4 cm), and 2/3 button choice are InfiniDrip software choices, not sourced physical standards.",
    "The digital collar has two band layers and no pointed leaf. The front button placket has paired digital pieces and marks; no extra collar-band button is modeled.",
    "The modeled geometry, POMs, selected-size output and generic Polo size run are digital outputs, not sewn measurements, validated P08 grading, or evidence of fit, comfort or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

export const WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_ENTRY_ID = "woven-shirt-classic-button-front-digital-v1";
export const WOVEN_SHIRT_RELAXED_BUTTON_FRONT_ENTRY_ID = "woven-shirt-relaxed-button-front-digital-v1";
export const WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_ENTRY_ID = "woven-shirt-oversized-loose-drop-digital-v1";
export const WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID = "woven-shirt-cropped-boxy-digital-v1";
export const WOVEN_SHIRT_TUNIC_LONGLINE_ENTRY_ID = "woven-shirt-tunic-longline-digital-v1";
export { WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID };
export { WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID };
export { WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID };

const WOVEN_SHIRT_SHARED_OPTION_DEFINITIONS = WOVEN_SHIRT_OPTION_DEFINITIONS.filter(
  (option) => option.appliesToStyle === undefined && option.appliesToStarterEntryId === undefined,
);

const WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_MEASUREMENTS = {
  neck: STANDARD_M.neck,
  chest: STANDARD_M.chest,
  shoulderWidth: STANDARD_M.shoulderWidth,
  bicep: STANDARD_M.bicep,
  length: 70,
  armholeDepth: STANDARD_M.armholeDepth,
  sleeveLength: STANDARD_M.sleeveLength,
  waist: STANDARD_M.waist,
  hip: STANDARD_M.hip,
  hipDepth: STANDARD_M.hipDepth,
  ease: 13,
} as const;

const WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_CONTROLS: readonly StarterControl[] = [
  ...WOVEN_SHIRT_FIELDS.map((fieldId): StarterControl => {
    const field = FIELDS.find((candidate) => candidate.id === fieldId)!;
    return {
      fieldId,
      label: field.label,
      kind: fieldId === "length" || fieldId === "ease" ? "design" : "measurement",
      unit: "cm",
      min: fieldId === "ease" ? 10 : fieldId === "length" ? 62 : field.min,
      max: fieldId === "ease" ? 16 : fieldId === "length" ? 78 : field.max,
      step: field.step,
      defaultValue: WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_MEASUREMENTS[fieldId],
    };
  }),
  ...WOVEN_SHIRT_SHARED_OPTION_DEFINITIONS.map((option): StarterControl => ({
    fieldId: option.id,
    label: option.label,
    kind: "option",
    unit: option.unit === "buttons" ? "buttons" : "cm",
    min: option.min,
    max: option.max,
    step: option.step,
    defaultValue: DEFAULT_WOVEN_SHIRT_OPTIONS[option.id as keyof typeof DEFAULT_WOVEN_SHIRT_OPTIONS] as number,
  })),
];

const WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_BLANK_ENTRY: StarterEntry = {
  entryId: WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_ENTRY_ID,
  entryRevision: "2026-11-02.1",
  recipeId: "woven-shirt",
  recipeRevision: "woven-shirt-classic-button-front-v1",
  catalogKind: "blank",
  label: "Classic button-front Shirt · software defaults",
  configuration: {
    targetStyle: "Classic woven shirt",
    measurements: WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_MEASUREMENTS,
    options: { ...DEFAULT_WOVEN_SHIRT_OPTIONS },
  },
  supportedControls: WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_CONTROLS,
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Classic button-front woven shirt profile with editable body measurements and digital construction choices.",
    fit: "The 13 cm ease and 70 cm modeled length are InfiniDrip software defaults, not sourced physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, interfacing, thread, or trim-material compatibility claim.",
    construction: "Uses the existing short-sleeve woven-shirt recipe with a point collar and stand, full button plackets, back yoke, patch pocket, sleeve bands, curved hem, and side vents. Digital construction only; sewn performance is unvalidated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Woven Shirt size run is not a validated W01 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 13 cm ease and 70 cm modeled HPS-to-hem defaults are software choices selected within the existing Classic woven-shirt ranges, not sourced physical standards or fit targets.",
    "The modeled geometry, POMs, selected-size outputs, and generic Woven Shirt size run are digital outputs, not sewn measurements, validated W01 grading, or evidence of fit, comfort, or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing, or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const WOVEN_SHIRT_RELAXED_BUTTON_FRONT_MEASUREMENTS = {
  neck: STANDARD_M.neck,
  chest: STANDARD_M.chest,
  shoulderWidth: STANDARD_M.shoulderWidth,
  bicep: STANDARD_M.bicep,
  length: 72,
  armholeDepth: STANDARD_M.armholeDepth,
  sleeveLength: STANDARD_M.sleeveLength,
  waist: STANDARD_M.waist,
  hip: STANDARD_M.hip,
  hipDepth: STANDARD_M.hipDepth,
  ease: 21,
} as const;

const WOVEN_SHIRT_RELAXED_BUTTON_FRONT_CONTROLS: readonly StarterControl[] = [
  ...WOVEN_SHIRT_FIELDS.map((fieldId): StarterControl => {
    const field = FIELDS.find((candidate) => candidate.id === fieldId)!;
    return {
      fieldId,
      label: field.label,
      kind: fieldId === "length" || fieldId === "ease" ? "design" : "measurement",
      unit: "cm",
      min: fieldId === "ease" ? 17 : fieldId === "length" ? 62 : field.min,
      max: fieldId === "ease" ? 24 : fieldId === "length" ? 82 : field.max,
      step: field.step,
      defaultValue: WOVEN_SHIRT_RELAXED_BUTTON_FRONT_MEASUREMENTS[fieldId],
    };
  }),
  ...WOVEN_SHIRT_SHARED_OPTION_DEFINITIONS.map((option): StarterControl => ({
    fieldId: option.id,
    label: option.label,
    kind: "option",
    unit: option.unit === "buttons" ? "buttons" : "cm",
    min: option.min,
    max: option.max,
    step: option.step,
    defaultValue: DEFAULT_WOVEN_SHIRT_OPTIONS[option.id as keyof typeof DEFAULT_WOVEN_SHIRT_OPTIONS] as number,
  })),
];

const WOVEN_SHIRT_RELAXED_BUTTON_FRONT_BLANK_ENTRY: StarterEntry = {
  entryId: WOVEN_SHIRT_RELAXED_BUTTON_FRONT_ENTRY_ID,
  entryRevision: "2026-11-02.1",
  recipeId: "woven-shirt",
  recipeRevision: "woven-shirt-relaxed-button-front-v1",
  catalogKind: "blank",
  label: "Relaxed button-front Shirt · software defaults",
  configuration: {
    targetStyle: "Relaxed woven shirt",
    measurements: WOVEN_SHIRT_RELAXED_BUTTON_FRONT_MEASUREMENTS,
    options: { ...DEFAULT_WOVEN_SHIRT_OPTIONS },
  },
  supportedControls: WOVEN_SHIRT_RELAXED_BUTTON_FRONT_CONTROLS,
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured Relaxed button-front woven shirt profile with editable body measurements and digital construction choices.",
    fit: "The 21 cm ease and 72 cm modeled length are InfiniDrip software defaults, not sourced physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, interfacing, thread, or trim-material compatibility claim.",
    construction: "Uses the existing short-sleeve woven-shirt recipe with a point collar and stand, full button plackets, back yoke, patch pocket, sleeve bands, curved hem, and side vents. Digital construction only; sewn performance is unvalidated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Woven Shirt size run is not a validated W02 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 21 cm ease and 72 cm modeled HPS-to-hem defaults are software choices selected within the existing Relaxed woven-shirt ranges, not sourced physical standards or fit targets.",
    "The modeled geometry, POMs, selected-size outputs, and generic Woven Shirt size run are digital outputs, not sewn measurements, validated W02 grading, or evidence of fit, comfort, or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing, or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_MEASUREMENTS = {
  neck: STANDARD_M.neck,
  chest: STANDARD_M.chest,
  shoulderWidth: STANDARD_M.shoulderWidth,
  bicep: STANDARD_M.bicep,
  length: 70,
  armholeDepth: STANDARD_M.armholeDepth,
  sleeveLength: STANDARD_M.sleeveLength,
  waist: STANDARD_M.waist,
  hip: STANDARD_M.hip,
  hipDepth: STANDARD_M.hipDepth,
  ease: 28,
} as const;

const WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_OPTIONS = {
  ...DEFAULT_WOVEN_SHIRT_OPTIONS,
  shoulderExtension: 4,
  shoulderDrop: 3,
} as const;

const WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_CONTROLS: readonly StarterControl[] = [
  ...WOVEN_SHIRT_FIELDS.map((fieldId): StarterControl => {
    const field = FIELDS.find((candidate) => candidate.id === fieldId)!;
    return {
      fieldId,
      label: field.label,
      kind: fieldId === "length" || fieldId === "ease" ? "design" : "measurement",
      unit: "cm",
      min: fieldId === "ease" ? 25 : fieldId === "length" ? 62 : field.min,
      max: fieldId === "ease" ? 32 : fieldId === "length" ? 82 : field.max,
      step: field.step,
      defaultValue: WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_MEASUREMENTS[fieldId],
    };
  }),
  ...WOVEN_SHIRT_SHARED_OPTION_DEFINITIONS.map((option): StarterControl => ({
    fieldId: option.id,
    label: option.label,
    kind: "option",
    unit: option.unit === "buttons" ? "buttons" : "cm",
    min: option.min,
    max: option.max,
    step: option.step,
    defaultValue: DEFAULT_WOVEN_SHIRT_OPTIONS[option.id as keyof typeof DEFAULT_WOVEN_SHIRT_OPTIONS] as number,
  })),
  ...WOVEN_SHIRT_OPTION_DEFINITIONS
    .filter((option) => option.appliesToStyle === "Oversized loose-drop woven shirt")
    .map((option): StarterControl => ({
      fieldId: option.id,
      label: option.label,
      kind: "option",
      unit: "cm",
      min: option.min,
      max: option.max,
      step: option.step,
      defaultValue: WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_OPTIONS[option.id as keyof typeof WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_OPTIONS] as number,
    })),
];

const WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_BLANK_ENTRY: StarterEntry = {
  entryId: WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_ENTRY_ID,
  entryRevision: "2026-11-02.1",
  recipeId: "woven-shirt",
  recipeRevision: "woven-shirt-oversized-loose-drop-v1",
  catalogKind: "blank",
  label: "Oversized loose-drop Shirt · software defaults",
  configuration: {
    targetStyle: "Oversized loose-drop woven shirt",
    measurements: WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_MEASUREMENTS,
    options: WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_OPTIONS,
  },
  supportedControls: WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_CONTROLS,
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured oversized loose-drop shoulder woven-shirt profile with editable body measurements and digital construction choices.",
    fit: "The 28 cm ease, 4 cm shoulder extension, and 3 cm shoulder drop are InfiniDrip software defaults, not sourced physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, interfacing, thread, or trim-material compatibility claim.",
    construction: "Uses the existing point collar and stand, full button plackets, back yoke, patch pocket, short sleeve and band, curved hem, and side vents. W03 extends and lowers the digital shoulder endpoint and recalculates the armhole and sleeve cap; sewn performance is unvalidated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Woven Shirt size run is not a validated W03 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 28 cm ease, 4 cm shoulder extension, 3 cm shoulder drop, and 70 cm modeled length are software choices, not sourced physical standards or fit targets.",
    "The modeled geometry, POMs, selected-size outputs, and generic Woven Shirt size run are digital outputs, not sewn measurements, validated grading, or evidence of fit, comfort, or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing, or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const WOVEN_SHIRT_CROPPED_BOXY_MEASUREMENTS = {
  neck: STANDARD_M.neck,
  chest: STANDARD_M.chest,
  shoulderWidth: STANDARD_M.shoulderWidth,
  bicep: STANDARD_M.bicep,
  length: 54,
  armholeDepth: STANDARD_M.armholeDepth,
  sleeveLength: STANDARD_M.sleeveLength,
  waist: STANDARD_M.waist,
  hip: STANDARD_M.hip,
  hipDepth: STANDARD_M.hipDepth,
  ease: 24,
} as const;

const WOVEN_SHIRT_CROPPED_BOXY_OPTIONS = {
  ...DEFAULT_WOVEN_SHIRT_OPTIONS,
  buttonCount: 6,
  buttonSpacing: 6,
  boxySideProfile: 100,
} as const;

const WOVEN_SHIRT_CROPPED_BOXY_CONTROLS: readonly StarterControl[] = [
  ...WOVEN_SHIRT_FIELDS.map((fieldId): StarterControl => {
    const field = FIELDS.find((candidate) => candidate.id === fieldId)!;
    return {
      fieldId,
      label: field.label,
      kind: fieldId === "length" || fieldId === "ease" ? "design" : "measurement",
      unit: "cm",
      min: fieldId === "ease" ? 10 : fieldId === "length" ? 45 : field.min,
      max: fieldId === "ease" ? 24 : fieldId === "length" ? 60 : field.max,
      step: field.step,
      defaultValue: WOVEN_SHIRT_CROPPED_BOXY_MEASUREMENTS[fieldId],
    };
  }),
  ...WOVEN_SHIRT_SHARED_OPTION_DEFINITIONS.map((option): StarterControl => ({
    fieldId: option.id,
    label: option.label,
    kind: "option",
    unit: option.unit === "buttons" ? "buttons" : "cm",
    min: option.min,
    max: option.max,
    step: option.step,
    defaultValue: WOVEN_SHIRT_CROPPED_BOXY_OPTIONS[option.id as keyof typeof WOVEN_SHIRT_CROPPED_BOXY_OPTIONS] as number,
  })),
  ...WOVEN_SHIRT_OPTION_DEFINITIONS
    .filter((option) => option.appliesToStyle === "Cropped boxy woven shirt")
    .map((option): StarterControl => ({
      fieldId: option.id,
      label: option.label,
      kind: "option",
      unit: "%",
      min: option.min,
      max: option.max,
      step: option.step,
      defaultValue: WOVEN_SHIRT_CROPPED_BOXY_OPTIONS[option.id as keyof typeof WOVEN_SHIRT_CROPPED_BOXY_OPTIONS] as number,
    })),
];

const WOVEN_SHIRT_CROPPED_BOXY_BLANK_ENTRY: StarterEntry = {
  entryId: WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID,
  entryRevision: "2026-11-03.1",
  recipeId: "woven-shirt",
  recipeRevision: "woven-shirt-cropped-boxy-v1",
  catalogKind: "blank",
  label: "Cropped Boxy Shirt · software defaults",
  configuration: {
    targetStyle: "Cropped boxy woven shirt",
    measurements: WOVEN_SHIRT_CROPPED_BOXY_MEASUREMENTS,
    options: WOVEN_SHIRT_CROPPED_BOXY_OPTIONS,
  },
  supportedControls: WOVEN_SHIRT_CROPPED_BOXY_CONTROLS,
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured cropped boxy Woven Shirt with editable body measurements, side-profile control and digital construction choices.",
    fit: "The starter begins with a 54 cm modeled HPS-to-hem length, 24 cm shared ease, 100% boxy side profile, 6 front buttons and 6 cm button spacing. These are editable software defaults, not physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, interfacing, thread or trim-material compatibility claim.",
    construction: "Uses the existing point collar and stand, full button plackets, back yoke, patch pocket, short sleeve and band, curved hem and side vents. The editable boxy profile transforms digital torso widths and the armhole/sleeve relationship. If the body-derived hip-width station would fall below the crop, its digital station is placed 1 cm above the side-vent opening without changing body measurements; sewn performance is unvalidated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Woven Shirt size run is not a validated W04 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 54 cm modeled length, 24 cm shared ease and 100% boxy side profile are editable starting software defaults, not sourced physical standards or fit targets.",
    "The W04 hip-width station is a digital pattern reference positioned relative to the side vent when needed; it is not an anatomical hip location or a physical-fit measure.",
    "The modeled geometry, POMs, selected-size outputs and generic Woven Shirt size run are digital outputs, not sewn measurements, validated grading, or evidence of fit, comfort or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const WOVEN_SHIRT_TUNIC_LONGLINE_MEASUREMENTS = {
  ...STANDARD_M,
  length: 90,
  ease: 18,
} as const;

const WOVEN_SHIRT_TUNIC_LONGLINE_CONTROLS: readonly StarterControl[] = [
  ...WOVEN_SHIRT_FIELDS.map((fieldId): StarterControl => {
    const field = FIELDS.find((candidate) => candidate.id === fieldId)!;
    return {
      fieldId,
      label: field.label,
      kind: fieldId === "length" || fieldId === "ease" ? "design" : "measurement",
      unit: "cm",
      min: fieldId === "ease" ? 10 : fieldId === "length" ? 82 : field.min,
      max: fieldId === "ease" ? 24 : fieldId === "length" ? 100 : field.max,
      step: field.step,
      defaultValue: WOVEN_SHIRT_TUNIC_LONGLINE_MEASUREMENTS[fieldId],
    };
  }),
  ...WOVEN_SHIRT_SHARED_OPTION_DEFINITIONS.map((option): StarterControl => ({
    fieldId: option.id,
    label: option.label,
    kind: "option",
    unit: option.unit === "buttons" ? "buttons" : "cm",
    min: option.min,
    max: option.max,
    step: option.step,
    defaultValue: DEFAULT_WOVEN_SHIRT_OPTIONS[option.id as keyof typeof DEFAULT_WOVEN_SHIRT_OPTIONS] as number,
  })),
];

const WOVEN_SHIRT_TUNIC_LONGLINE_BLANK_ENTRY: StarterEntry = {
  entryId: WOVEN_SHIRT_TUNIC_LONGLINE_ENTRY_ID,
  entryRevision: "2026-11-03.1",
  recipeId: "woven-shirt",
  recipeRevision: "woven-shirt-tunic-longline-v1",
  catalogKind: "blank",
  label: "Tunic / Longline Woven Shirt · software defaults",
  configuration: {
    targetStyle: "Longline woven shirt",
    measurements: WOVEN_SHIRT_TUNIC_LONGLINE_MEASUREMENTS,
    options: { ...DEFAULT_WOVEN_SHIRT_OPTIONS },
  },
  supportedControls: WOVEN_SHIRT_TUNIC_LONGLINE_CONTROLS,
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured tunic/longline Woven Shirt profile with editable body measurements and digital construction choices.",
    fit: "The 90 cm modeled HPS-to-hem length and 18 cm shared ease are InfiniDrip software defaults selected within existing Longline woven shirt ranges, not sourced physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, interfacing, thread, or trim-material compatibility claim.",
    construction: "Reuses the existing Woven Shirt construction with the Longline woven shirt style, shared pattern recipe, side vent, and turned hem. Vent depth and hem turn remain editable shared digital choices; sewn performance is unvalidated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Woven Shirt size run is not a validated W05 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 90 cm modeled length, 18 cm shared ease, 3 cm side vent, and 1 cm hem turn are editable software defaults, not sourced physical standards or fit targets.",
    "The modeled geometry, POMs, selected-size outputs, and generic Woven Shirt size run are digital outputs, not sewn measurements, validated W05 grading, or evidence of fit, comfort, or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing, or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const WOVEN_SHIRT_CAMP_COLLAR_OPTIONS = {
  ...Object.fromEntries(Object.entries(DEFAULT_WOVEN_SHIRT_OPTIONS)
    .filter(([id]) => id !== "standHeight" && id !== "collarLeafDepth")),
  campCollarDepth: 6,
} as Readonly<Record<string, number>> & { readonly campCollarDepth: 6 };

const WOVEN_SHIRT_CAMP_COLLAR_CONTROLS: readonly StarterControl[] = [
  ...WOVEN_SHIRT_RELAXED_BUTTON_FRONT_BLANK_ENTRY.supportedControls
    .filter((control) => control.fieldId !== "standHeight" && control.fieldId !== "collarLeafDepth"),
  ...WOVEN_SHIRT_OPTION_DEFINITIONS
    .filter((option) => option.id === "campCollarDepth")
    .map((option): StarterControl => ({
      fieldId: option.id,
      label: option.label,
      kind: "option",
      unit: "cm",
      min: option.min,
      max: option.max,
      step: option.step,
      defaultValue: WOVEN_SHIRT_CAMP_COLLAR_OPTIONS.campCollarDepth,
    })),
];

const WOVEN_SHIRT_CAMP_COLLAR_BLANK_ENTRY: StarterEntry = {
  entryId: WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID,
  entryRevision: "2026-11-03.1",
  recipeId: "woven-shirt",
  recipeRevision: "woven-shirt-camp-collar-v1",
  catalogKind: "blank",
  label: "Camp-collar Woven Shirt · software defaults",
  configuration: {
    targetStyle: "Relaxed woven shirt",
    measurements: WOVEN_SHIRT_RELAXED_BUTTON_FRONT_MEASUREMENTS,
    options: WOVEN_SHIRT_CAMP_COLLAR_OPTIONS,
  },
  supportedControls: WOVEN_SHIRT_CAMP_COLLAR_CONTROLS,
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured standless camp-collar Woven Shirt with editable body measurements, collar depth and digital construction choices.",
    fit: "Uses W02's 72 cm modeled length and 21 cm ease as editable software defaults; these are not sourced physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, interfacing, thread or trim-material compatibility claim.",
    construction: "Uses the existing Woven Shirt body, back yoke, sleeves, pocket, vents and separate button plackets. Upper and under camp-collar layers join directly to the front/back-yoke neckline; no collar stand, stand button, stand buttonhole or cut-on front facing is modeled. This is one product-specific digital construction choice, not a universal camp-collar topology.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Woven Shirt size run is not a validated W06 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 6 cm camp-collar depth, 72 cm modeled length and 21 cm ease are editable InfiniDrip software choices, not sourced physical standards or fit targets.",
    "The modeled geometry, POMs, selected-size outputs and generic Woven Shirt size run are digital outputs, not sewn measurements, validated grading, or evidence of fit, comfort or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "This profile retains separate button plackets and does not include cut-on front facings.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const WOVEN_SHIRT_BAND_COLLAR_OPTIONS = {
  ...Object.fromEntries(Object.entries(DEFAULT_WOVEN_SHIRT_OPTIONS)
    .filter(([id]) => id !== "standHeight" && id !== "collarLeafDepth")),
  bandCollarHeight: 2.5,
} as Readonly<Record<string, number>> & { readonly bandCollarHeight: 2.5 };

const WOVEN_SHIRT_BAND_COLLAR_CONTROLS: readonly StarterControl[] = [
  ...WOVEN_SHIRT_RELAXED_BUTTON_FRONT_BLANK_ENTRY.supportedControls
    .filter((control) => control.fieldId !== "standHeight" && control.fieldId !== "collarLeafDepth"),
  ...WOVEN_SHIRT_OPTION_DEFINITIONS
    .filter((option) => option.id === "bandCollarHeight")
    .map((option): StarterControl => ({
      fieldId: option.id,
      label: option.label,
      kind: "option",
      unit: "cm",
      min: option.min,
      max: option.max,
      step: option.step,
      defaultValue: WOVEN_SHIRT_BAND_COLLAR_OPTIONS.bandCollarHeight,
    })),
];

const WOVEN_SHIRT_BAND_COLLAR_BLANK_ENTRY: StarterEntry = {
  entryId: WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID,
  entryRevision: "2026-11-04.1",
  recipeId: "woven-shirt",
  recipeRevision: "woven-shirt-band-collar-v1",
  catalogKind: "blank",
  label: "Band-collar Woven Shirt · software defaults",
  configuration: {
    targetStyle: "Relaxed woven shirt",
    measurements: WOVEN_SHIRT_RELAXED_BUTTON_FRONT_MEASUREMENTS,
    options: WOVEN_SHIRT_BAND_COLLAR_OPTIONS,
  },
  supportedControls: WOVEN_SHIRT_BAND_COLLAR_CONTROLS,
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured band-collar Woven Shirt profile with editable body measurements, front-placket options and collar-band height.",
    fit: "Uses W02's 72 cm modeled length and 21 cm ease as editable software defaults; these are not sourced physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, interfacing, thread or trim-material compatibility claim.",
    construction: "Uses the existing Woven Shirt body, yoke, sleeves, pocket, vents and separate full-front plackets. Outer and inner collar-band layers form a band-only collar whose ends meet at the center-front opening; no separate pointed collar leaf or extra collar-band button/buttonhole is modeled. This is a product-specific digital construction choice, not a universal collar topology.",
    sizeScope: "One software-default profile seeded from STANDARD_M; the generic Woven Shirt size run is not a validated W07 grade or size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 2.5 cm collar-band height (1.5–3.5 cm by 0.5 cm), 72 cm modeled length and 21 cm ease are editable InfiniDrip software choices, not sourced physical standards or fit targets.",
    "The modeled geometry, POMs, selected-size outputs and generic Woven Shirt size run are digital outputs, not sewn measurements, validated W07 grading, or evidence of fit, comfort or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const WOVEN_SHIRT_DARTED_BLOUSE_OPTIONS = {
  ...DEFAULT_WOVEN_SHIRT_OPTIONS,
  bustDartIntakeCm: 4,
  bustDartTargetAcrossFrontPercent: 55,
  bustDartTargetFromUnderarmToHemPercent: 28,
} as const;

const WOVEN_SHIRT_DARTED_BLOUSE_CONTROLS: readonly StarterControl[] = [
  ...WOVEN_SHIRT_RELAXED_BUTTON_FRONT_BLANK_ENTRY.supportedControls,
  ...WOVEN_SHIRT_OPTION_DEFINITIONS
    .filter((option) => option.appliesToStarterEntryId === WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID)
    .map((option): StarterControl => ({
      fieldId: option.id,
      label: option.label,
      kind: "option",
      unit: option.unit as StarterControl["unit"],
      min: option.min,
      max: option.max,
      step: option.step,
      defaultValue: WOVEN_SHIRT_DARTED_BLOUSE_OPTIONS[option.id as keyof typeof WOVEN_SHIRT_DARTED_BLOUSE_OPTIONS]!,
    })),
];

const WOVEN_SHIRT_DARTED_BLOUSE_BLANK_ENTRY: StarterEntry = {
  entryId: WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID,
  entryRevision: "2026-11-08.1",
  recipeId: "woven-shirt",
  recipeRevision: "woven-shirt-darted-blouse-v1",
  catalogKind: "blank",
  label: "Darted blouse · software defaults",
  configuration: {
    targetStyle: "Relaxed woven shirt",
    measurements: WOVEN_SHIRT_RELAXED_BUTTON_FRONT_MEASUREMENTS,
    options: WOVEN_SHIRT_DARTED_BLOUSE_OPTIONS,
  },
  supportedControls: WOVEN_SHIRT_DARTED_BLOUSE_CONTROLS,
  intent: {
    audience: "Adult digital design candidate; not a representativeness or fit claim.",
    use: "Preconfigured W02-based woven blouse with an editable mirrored side bust dart and editable woven-shirt construction choices.",
    fit: "The 4 cm intake and dart targets are InfiniDrip software geometry choices, not physical standards or validated fit targets.",
    bodyMaterial: "No body-material compatibility claim.",
    trimMaterial: "No button, interfacing, thread or trim-material compatibility claim.",
    construction: "Uses the W02 Woven Shirt base, collar and stand, full front plackets, back yoke, pocket, sleeves, vents and curved hem. Each mirrored front has one editable side-seam bust dart. Geometry and its sewing step are digital construction references only; sewn performance is unvalidated.",
    sizeScope: "One software-default profile seeded from STANDARD_M; generated size-run geometry is not validated W08 grading or a size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 4 cm dart intake, 55% across-front target, and 28% underarm-to-hem target are editable software choices, not sourced physical standards or wearer measurements.",
    "The modeled dart, POMs, selected-size outputs and generic Woven Shirt size run are digital outputs, not sewn measurements, validated grading, or evidence of fit, comfort or wear.",
    "No body/trim material performance, consumption, supplier suitability, manufacturing or production claim is established. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const SKIRT_A_LINE_BLANK_ENTRY: StarterEntry = {
  entryId: SKIRT_A_LINE_ENTRY_ID,
  entryRevision: "2026-11-08.1",
  recipeId: "skirt",
  recipeRevision: "skirt-a-line-v1",
  catalogKind: "blank",
  label: "A-line skirt · software defaults",
  configuration: {
    targetStyle: "Midi skirt",
    measurements: { waist: 84, hip: 100, hipDepth: 20, length: 70, ease: 10 },
    options: { [SKIRT_A_LINE_HEM_SWEEP_OPTION_ID]: 12 },
  },
  supportedControls: [
    { fieldId: "waist", label: "Waist", kind: "measurement", unit: "cm", min: 50, max: 140, step: 1, defaultValue: 84 },
    { fieldId: "hip", label: "Hip", kind: "measurement", unit: "cm", min: 60, max: 150, step: 1, defaultValue: 100 },
    { fieldId: "hipDepth", label: "Hip depth", kind: "measurement", unit: "cm", min: 10, max: 40, step: 1, defaultValue: 20 },
    { fieldId: "length", label: "Length", kind: "design", unit: "cm", min: 40, max: 100, step: 1, defaultValue: 70 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: -30, max: 30, step: 1, defaultValue: 10 },
    { fieldId: SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, label: "Additional hem sweep (whole garment)", kind: "option", unit: "cm", min: 4, max: 24, step: 1, defaultValue: 12 },
  ],
  intent: {
    audience: "Digital skirt design candidate; not a representativeness or fit claim.",
    use: "Preconfigured dartless skirt with an editable software-selected whole-garment hem sweep.",
    fit: "The sweep and STANDARD_M-derived starting values are software choices, not physical standards or validated fit targets.",
    bodyMaterial: "Material compatibility and consumption are unspecified.",
    trimMaterial: "Trim and closure material compatibility are unspecified.",
    construction: "Uses the existing dartless Skirt recipe with each on-fold quarter panel widened at the hem. This A-line-like digital sweep does not model literal dart transfer or validated sewing construction.",
    sizeScope: "One software-default profile; generated size-run geometry is not validated grading or a size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 12 cm default and 4–24 cm range are InfiniDrip software choices; the sources do not establish them as physical pattern standards.",
    "The hem sweep is a digital width distribution over four on-fold quarter panels; it does not demonstrate literal dart transfer, sewn fit, comfort or wear.",
    "The generic skirt size run is not validated grading. Material performance, consumption, supplier suitability and production are unknown or unvalidated; B1 review is pending.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const SKIRT_PENCIL_BLANK_ENTRY: StarterEntry = {
  entryId: SKIRT_PENCIL_ENTRY_ID,
  entryRevision: "2026-11-09.1",
  recipeId: "skirt",
  recipeRevision: "skirt-pencil-v1",
  catalogKind: "blank",
  label: "Pencil-like skirt · software defaults",
  configuration: {
    targetStyle: "Midi skirt",
    measurements: { waist: 84, hip: 100, hipDepth: 20, length: 70, ease: 10 },
    options: { [SKIRT_PENCIL_HEM_TAPER_OPTION_ID]: 8 },
  },
  supportedControls: [
    { fieldId: "waist", label: "Waist", kind: "measurement", unit: "cm", min: 50, max: 140, step: 1, defaultValue: 84 },
    { fieldId: "hip", label: "Hip", kind: "measurement", unit: "cm", min: 60, max: 150, step: 1, defaultValue: 100 },
    { fieldId: "hipDepth", label: "Hip depth", kind: "measurement", unit: "cm", min: 10, max: 40, step: 1, defaultValue: 20 },
    { fieldId: "length", label: "Length", kind: "design", unit: "cm", min: 40, max: 100, step: 1, defaultValue: 70 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: -30, max: 30, step: 1, defaultValue: 10 },
    { fieldId: SKIRT_PENCIL_HEM_TAPER_OPTION_ID, label: "Hem taper (whole garment)", kind: "option", unit: "cm", min: 4, max: 12, step: 1, defaultValue: 8 },
  ],
  intent: {
    audience: "Digital skirt design candidate; not a representativeness or fit claim.",
    use: "Preconfigured dartless skirt with an editable software-selected inward hem taper.",
    fit: "The taper and STANDARD_M-derived starting values are software choices; no conventional pencil block or physical fit is established.",
    bodyMaterial: "Material compatibility and consumption are unspecified.",
    trimMaterial: "Trim and closure material compatibility are unspecified.",
    construction: "Uses the existing dartless Skirt recipe with each on-fold quarter panel narrowed at the hem. It does not model conventional darts or a center-back vent.",
    sizeScope: "One software-default profile; generated size-run geometry is not validated grading or a size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 8 cm default and 4–12 cm range are InfiniDrip software choices, not physical pattern standards.",
    "The hem taper is a digital width change over four on-fold quarter panels; it does not demonstrate walking performance, sewn fit, comfort or wear.",
    "The current block does not include conventional waist darts or a center-back vent. No mobility or physical-pattern claim is established.",
    "The generic skirt size run is not validated grading. Material performance, consumption, supplier suitability and production are unknown or unvalidated; B1 review is pending.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const SKIRT_GATHERED_BLANK_ENTRY: StarterEntry = {
  entryId: SKIRT_GATHERED_ENTRY_ID,
  entryRevision: "2026-11-09.1",
  recipeId: "skirt",
  recipeRevision: "skirt-gathered-pull-on-v1",
  catalogKind: "blank",
  label: "Gathered pull-on skirt · software defaults",
  configuration: {
    targetStyle: "Midi skirt",
    measurements: { waist: 84, hip: 100, hipDepth: 20, length: 70, ease: 10 },
    options: { [SKIRT_GATHER_RATIO_OPTION_ID]: 1.5, [SKIRT_CASING_DEPTH_OPTION_ID]: 4 },
  },
  supportedControls: [
    { fieldId: "waist", label: "Waist (gathered-to reference)", kind: "measurement", unit: "cm", min: 50, max: 140, step: 1, defaultValue: 84 },
    { fieldId: "hip", label: "Hip", kind: "measurement", unit: "cm", min: 60, max: 150, step: 1, defaultValue: 100 },
    { fieldId: "hipDepth", label: "Hip depth", kind: "measurement", unit: "cm", min: 10, max: 40, step: 1, defaultValue: 20 },
    { fieldId: "length", label: "Length", kind: "design", unit: "cm", min: 40, max: 100, step: 1, defaultValue: 70 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: -30, max: 30, step: 1, defaultValue: 10 },
    { fieldId: SKIRT_GATHER_RATIO_OPTION_ID, label: "Waist gathering ratio (software setting)", kind: "option", unit: "ratio", min: 1.25, max: 2, step: 0.25, defaultValue: 1.5 },
    { fieldId: SKIRT_CASING_DEPTH_OPTION_ID, label: "Casing depth (software setting)", kind: "option", unit: "cm", min: 2, max: 5, step: 0.5, defaultValue: 4 },
  ],
  intent: {
    audience: "Digital skirt design candidate; not a representativeness or fit claim.",
    use: "Preconfigured gathered-waist skirt with an editable software ratio and casing-guide depth.",
    fit: "The measured waist is the digital gathered-to reference; shared ease affects the modeled hip only. The gathering ratio, casing depth and STANDARD_M-derived starting values are software choices, not physical standards or validated fit targets.",
    bodyMaterial: "No fabric compatibility, gathering performance or consumption claim.",
    trimMaterial: "Elastic width, length, type and compatibility are unspecified; no physical casing fit is established.",
    construction: "Uses two on-fold skirt panels with gathered cut-waist edges, fold/stitch guide marks and no separate waistband or zipper. Construction remains digital guidance only.",
    sizeScope: "One software-default profile; generated size-run geometry is not validated grading or a size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 1.5 default, 1.25–2 range and 4 cm casing guide are InfiniDrip software choices; cited instructions do not establish a universal gathering ratio, elastic width or casing standard.",
    "The cut-waist edge is modeled at the measured waist times the selected ratio and gathered to the measured waist as a digital target. Shared ease affects modeled hip width only; the draft does not predict fabric-specific gathering, elastic behavior or sewn performance.",
    "The two-piece pull-on construction is digital; no zipper, elastic specification, material quantity, physical fit, comfort, wear or production readiness is established.",
    "The generic skirt size run is not validated K03 grading. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const SKIRT_BOX_PLEAT_BLANK_ENTRY: StarterEntry = {
  entryId: SKIRT_BOX_PLEAT_ENTRY_ID,
  entryRevision: "2026-11-10.1",
  recipeId: "skirt",
  recipeRevision: "skirt-box-pleat-guide-v1",
  catalogKind: "blank",
  label: "Pleated skirt · box-pleat guide",
  configuration: {
    targetStyle: "Midi skirt",
    measurements: { waist: 84, hip: 100, hipDepth: 20, length: 70, ease: 10 },
    options: { [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: 4, [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: 3 },
  },
  supportedControls: [
    { fieldId: "waist", label: "Waist", kind: "measurement", unit: "cm", min: 50, max: 140, step: 1, defaultValue: 84 },
    { fieldId: "hip", label: "Hip", kind: "measurement", unit: "cm", min: 60, max: 150, step: 1, defaultValue: 100 },
    { fieldId: "hipDepth", label: "Hip depth", kind: "measurement", unit: "cm", min: 10, max: 40, step: 1, defaultValue: 20 },
    { fieldId: "length", label: "Length", kind: "design", unit: "cm", min: 40, max: 100, step: 1, defaultValue: 70 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: -30, max: 30, step: 1, defaultValue: 10 },
    { fieldId: SKIRT_BOX_PLEAT_COUNT_OPTION_ID, label: "Box-pleat guide groups (whole garment)", kind: "option", unit: "groups", min: 4, max: 12, step: 4, defaultValue: 4 },
    { fieldId: SKIRT_BOX_PLEAT_SPACING_OPTION_ID, label: "Guide-line spacing (software setting)", kind: "option", unit: "cm", min: 1, max: 4, step: 0.5, defaultValue: 3 },
  ],
  intent: {
    audience: "Digital skirt design candidate; not a representativeness or fit claim.",
    use: "An editable box-pleat fold/roll/placement guide over the existing straight Skirt outline.",
    fit: "The starting measurements and guide values are InfiniDrip software choices, not sourced physical standards or validated fit targets.",
    bodyMaterial: "No fabric compatibility, pleating behavior, consumption or material-performance claim.",
    trimMaterial: "No trim is specified.",
    construction: "The guides do not add cut fullness or define a sewn pleat. The existing generic Skirt waistband and side-zipper pattern details remain; this starter does not claim to remove or validate them.",
    sizeScope: "One software-default profile; generated size-run geometry is not validated K04 grading.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 4/8/12 guide-group counts and 1–4 cm guide spacing are InfiniDrip software choices, not sourced pleat-intake or sewing standards.",
    "Five fold/roll/placement lines per guide group annotate the existing straight cut panels; they do not model cut fullness or pleat consumption and are not a sewing-ready construction method.",
    "The base Skirt waistband and side-zipper details remain. No alternative closure, sewn sample, physical fit, comfort, wear or production readiness is established.",
    "The generic skirt size run is not validated K04 grading. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const SKIRT_TIERED_BLANK_ENTRY: StarterEntry = {
  entryId: SKIRT_TIERED_ENTRY_ID,
  entryRevision: "2026-11-11.1",
  recipeId: "skirt",
  recipeRevision: "skirt-tiered-gathered-v1",
  catalogKind: "blank",
  label: "Tiered skirt · gathered panels",
  configuration: {
    targetStyle: "Midi skirt",
    measurements: { waist: 84, hip: 100, hipDepth: 20, length: 70, ease: 10 },
    options: { [SKIRT_TIER_COUNT_OPTION_ID]: 3, [SKIRT_TIER_GATHER_RATIO_OPTION_ID]: 1.25 },
  },
  supportedControls: [
    { fieldId: "waist", label: "Waist", kind: "measurement", unit: "cm", min: 50, max: 140, step: 1, defaultValue: 84 },
    { fieldId: "hip", label: "Hip", kind: "measurement", unit: "cm", min: 60, max: 150, step: 1, defaultValue: 100 },
    { fieldId: "hipDepth", label: "Hip depth", kind: "measurement", unit: "cm", min: 10, max: 40, step: 1, defaultValue: 20 },
    { fieldId: "length", label: "Total length", kind: "design", unit: "cm", min: 40, max: 100, step: 1, defaultValue: 70 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: -30, max: 30, step: 1, defaultValue: 10 },
    { fieldId: SKIRT_TIER_COUNT_OPTION_ID, label: "Total skirt tiers (software setting)", kind: "option", unit: "tiers", min: 2, max: 4, step: 1, defaultValue: 3 },
    { fieldId: SKIRT_TIER_GATHER_RATIO_OPTION_ID, label: "Gathered join ratio (software setting)", kind: "option", unit: "ratio", min: 1.25, max: 1.5, step: 0.25, defaultValue: 1.25 },
  ],
  intent: {
    audience: "Digital tiered-skirt design candidate; not a representativeness or fit claim.",
    use: "Editable two-to-four-tier digital skirt with a shaped upper panel and separate gathered lower cut panels.",
    fit: "Tier count, gather ratio and STANDARD_M-derived starting values are software choices, not physical standards or validated fit targets.",
    bodyMaterial: "No fabric compatibility, gathering performance, consumption or material-performance claim.",
    trimMaterial: "No trim or closure material specification is established.",
    construction: "The upper tier ends at hip depth and uses the generic skirt waistband/side-zipper path. Each constant-width lower tier has a separate cut edge gathered to the preceding seam at the selected software ratio.",
    sizeScope: "The generic Skirt size run is digital geometry only; K05 grading is not validated.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 3-tier default and 2–4 tier range are InfiniDrip software choices; the 1.25/1.50 per-join ratios are not sourced fabric-specific or sewing standards.",
    "Tier cut-width POMs describe digital pattern geometry before gathering; they are not fabric consumption, marker efficiency or material quantities.",
    "The top panel retains the generic skirt waistband and a side-zipper path through hip depth. No sewn sample, physical fit, comfort, wear or sewing performance is established.",
    "The generic skirt size run is not validated K05 grading. B1 review is pending; physical validation remains not-validated.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const SKIRT_WRAP_BLANK_ENTRY: StarterEntry = {
  entryId: SKIRT_WRAP_ENTRY_ID,
  entryRevision: "2026-11-12.1",
  recipeId: "skirt",
  recipeRevision: "skirt-wrap-front-overlap-v1",
  catalogKind: "blank",
  label: "Wrap skirt · front overlap",
  configuration: {
    targetStyle: "Midi skirt",
    measurements: { waist: 84, hip: 100, hipDepth: 20, length: 70, ease: 10 },
    options: { [SKIRT_WRAP_OVERLAP_OPTION_ID]: 20, [SKIRT_WRAP_FACING_WIDTH_OPTION_ID]: 5 },
  },
  supportedControls: [
    { fieldId: "waist", label: "Waist", kind: "measurement", unit: "cm", min: 50, max: 140, step: 1, defaultValue: 84 },
    { fieldId: "hip", label: "Hip", kind: "measurement", unit: "cm", min: 60, max: 150, step: 1, defaultValue: 100 },
    { fieldId: "hipDepth", label: "Hip depth", kind: "measurement", unit: "cm", min: 10, max: 40, step: 1, defaultValue: 20 },
    { fieldId: "length", label: "Total length", kind: "design", unit: "cm", min: 40, max: 100, step: 1, defaultValue: 70 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: -30, max: 30, step: 1, defaultValue: 10 },
    { fieldId: SKIRT_WRAP_OVERLAP_OPTION_ID, label: "Front overlap width (software setting)", kind: "option", unit: "cm", min: 10, max: 40, step: 5, defaultValue: 20 },
    { fieldId: SKIRT_WRAP_FACING_WIDTH_OPTION_ID, label: "Overlap facing width (software setting)", kind: "option", unit: "cm", min: 3, max: 8, step: 0.5, defaultValue: 5 },
  ],
  intent: {
    audience: "Digital front-overlap skirt design candidate; not a representativeness, coverage or fit claim.",
    use: "Editable software-selected open-front overlap skirt with a separate digital facing.",
    fit: "Overlap, facing and STANDARD_M-derived starting values are software choices; no physical coverage, fit, comfort, wear or sewn performance is established.",
    bodyMaterial: "Material compatibility, behavior and consumption are unspecified.",
    trimMaterial: "No tie, button, buttonhole or trim specification is included.",
    construction: "Uses separate open front overlap and underlap panels, a separate digital overlap facing, and the existing Skirt waistband/side-zipper path. The side zipper is a retained software path, not a claim of a complete physical wrap closure.",
    sizeScope: "One software-default profile; generated size-run geometry is not validated grading or a size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 20 cm overlap, 10–40 cm range in 5 cm steps and 5 cm facing, 3–8 cm range in 0.5 cm steps are InfiniDrip software values, not physical pattern or seam-finishing standards.",
    "The open asymmetric front edges and facing are digital pattern pieces only. The existing waistband and side-zipper path are retained; no ties, buttons, reversible construction or coverage guarantee is modeled.",
    "POMs describe digital geometry, not material consumption, marker efficiency or fabric quantities.",
    "No sewn sample, physical fit, coverage-in-motion, comfort, wear, material behavior, validated grading, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const SKIRT_CIRCLE_BLANK_ENTRY: StarterEntry = {
  entryId: SKIRT_CIRCLE_ENTRY_ID,
  entryRevision: "2026-11-12.1",
  recipeId: "skirt",
  recipeRevision: "skirt-circle-sector-v1",
  catalogKind: "blank",
  label: "Circle skirt · software-defined fullness",
  configuration: {
    targetStyle: "Midi skirt",
    measurements: { waist: 84, hip: 100, hipDepth: 20, length: 70, ease: 10 },
    options: { [SKIRT_CIRCLE_FULLNESS_OPTION_ID]: 100 },
  },
  supportedControls: [
    { fieldId: "waist", label: "Waist", kind: "measurement", unit: "cm", min: 50, max: 140, step: 1, defaultValue: 84 },
    { fieldId: "length", label: "Total length", kind: "design", unit: "cm", min: 40, max: 100, step: 1, defaultValue: 70 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: -30, max: 30, step: 1, defaultValue: 10 },
    { fieldId: SKIRT_CIRCLE_FULLNESS_OPTION_ID, label: "Circle fullness (software setting)", kind: "option", unit: "%", min: 25, max: 100, step: 25, defaultValue: 100 },
  ],
  intent: {
    audience: "Digital circle-skirt design candidate; not a representativeness or fit claim.",
    use: "Editable two-panel annular-sector skirt with bounded software-defined fullness.",
    fit: "Fullness, ease and dimensions are digital settings; physical fit, coverage, comfort and wear are not established.",
    bodyMaterial: "Material compatibility, drape, bias behavior and consumption are unspecified.",
    trimMaterial: "A software side-opening path is retained; no zipper product, hardware or trim specification is included.",
    construction: "Uses two equal annular-sector digital panels with two curved front/back waistband panels matched to the modeled waist arcs; the band depth is a software default. One radial side carries a digital side-opening path.",
    sizeScope: "Shared size-run and grade output are not validated for K07 and do not constitute a physical size chart.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The two-panel split, curved two-piece waistband, 3.5 cm band depth, 25/50/75/100 percent fullness and full-circle default are InfiniDrip software choices, not sourced construction standards.",
    "Hip and hip depth are retained as shared project measurements but do not drive this Circle draft and are not active K07 controls.",
    "Curve-based POMs describe digital geometry only. SVG/DXF/PDF/Projector polylines approximate cubic curves; no lossless CLO interchange is claimed.",
    "No sewn sample, physical fit, coverage, comfort, wear, material behavior, validated grading, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const SKIRT_BIAS_CUT_BLANK_ENTRY: StarterEntry = {
  entryId: SKIRT_BIAS_CUT_ENTRY_ID,
  entryRevision: "2026-11-15.1",
  recipeId: "skirt",
  recipeRevision: "skirt-bias-cut-45-v1",
  catalogKind: "blank",
  label: "Bias-cut skirt · 45° grainline",
  configuration: {
    targetStyle: "Midi skirt",
    measurements: { waist: 84, hip: 100, hipDepth: 20, length: 70, ease: 10 },
    options: {},
  },
  supportedControls: [
    { fieldId: "waist", label: "Waist", kind: "measurement", unit: "cm", min: 50, max: 140, step: 1, defaultValue: 84 },
    { fieldId: "hip", label: "Hip", kind: "measurement", unit: "cm", min: 60, max: 150, step: 1, defaultValue: 100 },
    { fieldId: "length", label: "Total length", kind: "design", unit: "cm", min: 40, max: 100, step: 1, defaultValue: 70 },
    { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: -30, max: 30, step: 1, defaultValue: 10 },
  ],
  intent: {
    audience: "Digital bias-cut skirt design candidate; not a representativeness or fit claim.",
    use: "Editable straight-skirt digital profile with a fixed 45° body-panel grainline marker.",
    fit: "Dimensions and the grainline orientation are software-defined; no physical fit, comfort, coverage or wear is established.",
    bodyMaterial: "Fabric response, bias stretch, drape, recovery and compatibility are not modeled.",
    trimMaterial: "The generic digital waistband and side-opening route are retained; no zipper product or trim specification is included.",
    construction: "Uses the existing straight Skirt panels and waistband. Front and back body markers are set 45° to the CF/CB reference and are intended to run parallel to fabric selvage; fabric response, nap/print direction and cutting layout are not modeled.",
    sizeScope: "One software-default profile; the generic Skirt size run is not validated grading or a physical size chart for K08.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 45° marker is a software-defined pattern direction intended to align parallel to selvage; material response, nap/print direction and cutting layout are not modeled.",
    "The four editable controls are waist, hip, total length and ease. Hip depth is retained as a shared software default and is not an active K08 control.",
    "Grainline markers do not simulate bias stretch, drape, recovery, fabric consumption, marker efficiency or material behavior.",
    "The generic Skirt size run and grading are not validated for K08. No sewn sample, physical fit, coverage, comfort, wear, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};


const TROUSER_CLASSIC_STRAIGHT_MEASUREMENTS = {
  waist: STANDARD_M.waist,
  hip: STANDARD_M.hip,
  hipDepth: STANDARD_M.hipDepth,
  crotchDepth: STANDARD_M.crotchDepth,
  thigh: STANDARD_M.thigh,
  knee: STANDARD_M.knee,
  inseam: 78,
  ease: 7,
} as const;

const TROUSER_CLASSIC_STRAIGHT_CONTROLS: readonly StarterControl[] = [
  ...TROUSER_FIELDS.map((fieldId): StarterControl => {
    const field = FIELDS.find((candidate) => candidate.id === fieldId)!;
    return {
      fieldId,
      label: field.label,
      kind: fieldId === "ease" ? "design" : "measurement",
      unit: "cm",
      min: field.min,
      max: field.max,
      step: field.step,
      defaultValue: TROUSER_CLASSIC_STRAIGHT_MEASUREMENTS[fieldId],
    };
  }),
  ...TROUSER_OPTION_DEFINITIONS.filter((option) =>
    option.appliesToStarterEntryId === undefined || option.appliesToStarterEntryId === TROUSER_CLASSIC_STRAIGHT_ENTRY_ID)
    .map((option): StarterControl => ({
    fieldId: option.id,
    label: option.label,
    kind: "option",
    unit: option.unit === "°" ? "°" : "cm",
    min: option.min,
    max: option.max,
    step: option.step,
    defaultValue: option.defaultValue,
  })),
];

const TROUSER_CLASSIC_STRAIGHT_BLANK_ENTRY: StarterEntry = {
  entryId: TROUSER_CLASSIC_STRAIGHT_ENTRY_ID,
  entryRevision: "2026-11-16.1",
  recipeId: "trouser",
  recipeRevision: "trouser-classic-straight-v1",
  catalogKind: "blank",
  label: "Classic straight trouser",
  configuration: {
    targetStyle: "Classic straight trouser",
    measurements: TROUSER_CLASSIC_STRAIGHT_MEASUREMENTS,
    options: { ...DEFAULT_TROUSER_OPTIONS },
  },
  supportedControls: TROUSER_CLASSIC_STRAIGHT_CONTROLS,
  intent: {
    audience: "Digital Trouser design candidate; not a representativeness or fit claim.",
    use: "Editable Classic straight trouser profile using the existing Trouser recipe.",
    fit: "Ease and dimensions are software defaults, not validated fit targets; physical fit, comfort and wear are not established.",
    bodyMaterial: "No body-material compatibility or performance claim.",
    trimMaterial: "Existing digital closure and pocket settings do not specify a physical trim product.",
    construction: "Uses the existing Trouser recipe and its modeled waistband, fly, legs and pockets. No additional tailoring construction is implied or modeled.",
    sizeScope: "One software-default profile; the generic Trouser size run is not validated grading or a physical size chart for R01.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "Ease=7 cm and inseam=78 cm are product software choices, not sourced body measurements or fit standards.",
    "The profile changes the existing digital finished waist/seat dimensions; it does not establish a sewn-garment result.",
    "All existing Trouser fields and option ranges remain editable; invalid values are retained for correction rather than silently clamped.",
    "No sewn sample, physical fit, comfort, wear, material behavior, validated grading, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TROUSER_WIDE_LEG_MEASUREMENTS = {
  waist: STANDARD_M.waist,
  hip: STANDARD_M.hip,
  hipDepth: STANDARD_M.hipDepth,
  crotchDepth: STANDARD_M.crotchDepth,
  thigh: STANDARD_M.thigh,
  knee: STANDARD_M.knee,
  inseam: 78,
  ease: 10,
} as const;

const TROUSER_WIDE_LEG_OPTIONS = {
  ...DEFAULT_TROUSER_OPTIONS,
  thighEase: 12,
  kneeEase: 12,
  legOpening: 52,
} as const;

const TROUSER_WIDE_LEG_CONTROLS: readonly StarterControl[] = [
  ...TROUSER_FIELDS.map((fieldId): StarterControl => {
    const field = FIELDS.find((candidate) => candidate.id === fieldId)!;
    return {
      fieldId,
      label: field.label,
      kind: fieldId === "ease" ? "design" : "measurement",
      unit: "cm",
      min: field.min,
      max: field.max,
      step: field.step,
      defaultValue: TROUSER_WIDE_LEG_MEASUREMENTS[fieldId],
    };
  }),
  ...TROUSER_OPTION_DEFINITIONS.filter((option) =>
    option.appliesToStarterEntryId === undefined || option.appliesToStarterEntryId === TROUSER_WIDE_LEG_ENTRY_ID)
    .map((option): StarterControl => ({
    fieldId: option.id,
    label: option.label,
    kind: "option",
    unit: option.unit === "°" ? "°" : "cm",
    min: option.min,
    max: option.max,
    step: option.step,
    defaultValue: option.defaultValue,
  })),
];

const TROUSER_WIDE_LEG_BLANK_ENTRY: StarterEntry = {
  entryId: TROUSER_WIDE_LEG_ENTRY_ID,
  entryRevision: "2026-11-16.2",
  recipeId: "trouser",
  recipeRevision: "trouser-wide-leg-v1",
  catalogKind: "blank",
  label: "Wide-leg trouser",
  configuration: {
    targetStyle: "Wide-leg trouser",
    measurements: TROUSER_WIDE_LEG_MEASUREMENTS,
    options: TROUSER_WIDE_LEG_OPTIONS,
  },
  supportedControls: TROUSER_WIDE_LEG_CONTROLS,
  intent: {
    audience: "Digital Trouser design candidate; not a representativeness or fit claim.",
    use: "Editable Wide-leg Trouser software profile using the existing Trouser recipe.",
    fit: "Dimensions and options are software defaults; physical fit, comfort and wear are not established.",
    bodyMaterial: "No body-material compatibility or performance claim.",
    trimMaterial: "Existing digital closure and pocket settings do not specify a physical trim product.",
    construction: "Uses the existing Trouser recipe; thigh ease, knee ease and leg opening set its digital leg profile. No additional tailoring construction is implied or modeled.",
    sizeScope: "One software-default profile; the generic Trouser size run is not validated grading or a physical size chart for R02.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 12 cm thigh ease, 12 cm knee ease and 52 cm leg opening are editable product software choices, not sourced construction standards or physical fit targets.",
    "All existing Trouser measurements and option ranges remain editable; invalid values are retained for correction rather than silently clamped.",
    "The generic Trouser size run is not validated grading for R02. No sewn sample, physical fit, comfort, wear, material behavior, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TROUSER_TAPERED_OPTIONS = {
  ...DEFAULT_TROUSER_OPTIONS,
  legOpening: 36,
} as const;

const TROUSER_TAPERED_CONTROLS: readonly StarterControl[] = TROUSER_CLASSIC_STRAIGHT_CONTROLS.map((control) =>
  control.fieldId === "legOpening" ? { ...control, defaultValue: TROUSER_TAPERED_OPTIONS.legOpening } : control);

const TROUSER_TAPERED_BLANK_ENTRY: StarterEntry = {
  entryId: TROUSER_TAPERED_ENTRY_ID,
  entryRevision: "2026-11-16.3",
  recipeId: "trouser",
  recipeRevision: "trouser-tapered-v1",
  catalogKind: "blank",
  label: "Tapered trouser",
  configuration: {
    targetStyle: "Tapered trouser",
    measurements: TROUSER_CLASSIC_STRAIGHT_MEASUREMENTS,
    options: TROUSER_TAPERED_OPTIONS,
  },
  supportedControls: TROUSER_TAPERED_CONTROLS,
  intent: {
    audience: "Digital Trouser design candidate; not a representativeness or fit claim.",
    use: "Editable Tapered trouser profile using the existing Trouser recipe and a balanced digital four-panel taper.",
    fit: "Ease, dimensions and taper are software choices; physical fit, foot clearance, comfort and wear are not established.",
    bodyMaterial: "Fabric response and compatibility are not modeled.",
    trimMaterial: "Existing digital closure and pocket settings do not specify a physical trim product.",
    construction: "Uses the existing Trouser recipe; the hem width is centered on each panel's knee station. No additional tailoring construction is implied or modeled.",
    sizeScope: "One software-default profile; the generic Trouser size run is not validated grading or a physical size chart for R03.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "Ease=7 cm, inseam=78 cm and leg opening=36 cm are product software choices, not sourced body measurements, construction standards or fit targets.",
    "The digital hem reduction is shared evenly across each panel's side and inseam edges; no instep measurement exists to check physical foot entry.",
    "All existing Trouser fields and option ranges remain editable; invalid values are retained for correction rather than silently clamped.",
    "No sewn sample, physical fit, foot clearance, comfort, wear, material behavior, validated grading, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TROUSER_BARREL_LEG_OPTIONS = {
  ...DEFAULT_TROUSER_OPTIONS,
  legOpening: 38,
  barrelBowCm: TROUSER_BARREL_BOW_OPTION.defaultValue,
} as const;

const TROUSER_BARREL_LEG_CONTROLS: readonly StarterControl[] = [
  ...TROUSER_CLASSIC_STRAIGHT_CONTROLS.map((control) =>
    control.fieldId === "legOpening" ? { ...control, defaultValue: TROUSER_BARREL_LEG_OPTIONS.legOpening } : control),
  {
    fieldId: TROUSER_BARREL_BOW_OPTION.id,
    label: TROUSER_BARREL_BOW_OPTION.label,
    kind: "option",
    unit: "cm",
    min: TROUSER_BARREL_BOW_OPTION.min,
    max: TROUSER_BARREL_BOW_OPTION.max,
    step: TROUSER_BARREL_BOW_OPTION.step,
    defaultValue: TROUSER_BARREL_LEG_OPTIONS.barrelBowCm,
  },
];

const TROUSER_BARREL_LEG_BLANK_ENTRY: StarterEntry = {
  entryId: TROUSER_BARREL_LEG_ENTRY_ID,
  entryRevision: "2026-11-16.4",
  recipeId: "trouser",
  recipeRevision: "trouser-barrel-leg-v1",
  catalogKind: "blank",
  label: "Barrel-leg trouser",
  configuration: {
    targetStyle: "Barrel-leg trouser",
    measurements: TROUSER_CLASSIC_STRAIGHT_MEASUREMENTS,
    options: TROUSER_BARREL_LEG_OPTIONS,
  },
  supportedControls: TROUSER_BARREL_LEG_CONTROLS,
  intent: {
    audience: "Digital Trouser design candidate; not a representativeness or fit claim.",
    use: "Editable Barrel-leg trouser software profile with an identity-scoped rounded outer-leg curve.",
    fit: "Curve and dimensions are software choices; physical fit, comfort and wear are not established.",
    bodyMaterial: "Fabric response and compatibility are not modeled.",
    trimMaterial: "Existing digital closure and pocket settings do not specify a physical trim product.",
    construction: "Uses the existing Trouser recipe and four panels; the R04-only digital curve control adds no physical construction specification.",
    sizeScope: "One software-default profile; the generic Trouser size run is not validated grading or a physical size chart for R04.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 38 cm opening and 2 cm curve-control default are product software choices, not sourced standards or fit targets.",
    "The barrel-leg curve control is a digital control-point offset, not a body measurement, ease or finished circumference.",
    "The existing four-panel draft remains digital; curve continuity does not validate a sewn seam or material response.",
    "No sewn sample, physical fit, comfort, wear, material behavior, validated grading, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TROUSER_BOOTCUT_OPTIONS = {
  ...DEFAULT_TROUSER_OPTIONS,
  legOpening: 52,
} as const;

const TROUSER_BOOTCUT_CONTROLS: readonly StarterControl[] = TROUSER_CLASSIC_STRAIGHT_CONTROLS.map((control) =>
  control.fieldId === "legOpening" ? { ...control, defaultValue: TROUSER_BOOTCUT_OPTIONS.legOpening } : control);

const TROUSER_BOOTCUT_BLANK_ENTRY: StarterEntry = {
  entryId: TROUSER_BOOTCUT_ENTRY_ID,
  entryRevision: "2026-11-17.1",
  recipeId: "trouser",
  recipeRevision: "trouser-bootcut-v1",
  catalogKind: "blank",
  label: "Bootcut trouser · software defaults",
  configuration: {
    targetStyle: "Bootcut trouser",
    measurements: TROUSER_CLASSIC_STRAIGHT_MEASUREMENTS,
    options: TROUSER_BOOTCUT_OPTIONS,
  },
  supportedControls: TROUSER_BOOTCUT_CONTROLS,
  intent: {
    audience: "Digital Trouser design candidate; not a representativeness or fit claim.",
    use: "Editable Bootcut-named software profile with a knee-starting four-panel flare.",
    fit: "The opening and flare are software choices, not footwear dimensions or fit targets; physical fit, comfort and wear are not established.",
    bodyMaterial: "Fabric response and compatibility are not modeled.",
    trimMaterial: "Existing digital closure and pocket settings do not specify a physical trim product.",
    construction: "Uses the existing Trouser recipe and four panels; the R05 route adds no boot, heel, seam or production specification.",
    sizeScope: "One software-default profile; the generic Trouser size run is not validated grading or a physical size chart for R05.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 52 cm opening and knee-starting flare are software/product choices, not sourced Bootcut standards or physical footwear targets.",
    "The route expands the digital opening relative to the finished knee; it does not establish that a hem fits over any boot or heel.",
    "All existing Trouser fields and option ranges remain editable; invalid opening relationships are retained for correction rather than clamped.",
    "No sewn sample, physical fit, footwear clearance, comfort, wear, material behavior, validated grading, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TROUSER_PLEATED_FRONT_OPTIONS = {
  ...DEFAULT_TROUSER_OPTIONS,
  frontPleatIntakeCm: 4,
  frontPleatOffsetCm: 6,
  frontPleatStitchDepthCm: 8,
} as const;

const TROUSER_PLEATED_FRONT_CONTROLS: readonly StarterControl[] = [
  ...TROUSER_CLASSIC_STRAIGHT_CONTROLS,
  ...TROUSER_OPTION_DEFINITIONS.filter((option) =>
    option.appliesToStarterEntryId === TROUSER_PLEATED_FRONT_ENTRY_ID)
    .map((option): StarterControl => ({
      fieldId: option.id,
      label: option.label,
      kind: "option",
      unit: "cm",
      min: option.min,
      max: option.max,
      step: option.step,
      defaultValue: option.defaultValue,
    })),
];

const TROUSER_PLEATED_FRONT_BLANK_ENTRY: StarterEntry = {
  entryId: TROUSER_PLEATED_FRONT_ENTRY_ID,
  entryRevision: "2026-11-17.2",
  recipeId: "trouser",
  recipeRevision: "trouser-pleated-front-v1",
  catalogKind: "blank",
  label: "Pleated-front trouser · software defaults",
  configuration: {
    targetStyle: "Pleated-front trouser",
    measurements: TROUSER_CLASSIC_STRAIGHT_MEASUREMENTS,
    options: TROUSER_PLEATED_FRONT_OPTIONS,
  },
  supportedControls: TROUSER_PLEATED_FRONT_CONTROLS,
  intent: {
    audience: "Digital Trouser design candidate; not a representativeness or fit claim.",
    use: "Editable software profile with one mirrored knife pleat per front panel.",
    fit: "Pleat dimensions and trouser measurements are software choices; physical fit, comfort and wear are not established.",
    bodyMaterial: "Fabric response, pleat bulk and recovery are not modeled.",
    trimMaterial: "Existing digital closure and pocket settings do not specify a physical trim product.",
    construction: "The existing four-panel Trouser draft gains a cut-intake contour and fold, roll and placement guides. A line mark defines the post-fold waist; the view does not simulate a physical fold.",
    sizeScope: "One software-default profile; the generic Trouser size run is not validated grading or a physical size chart for R06.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 4 cm intake, 6 cm offset and 8 cm stitch-down defaults are product software choices, not sourced universal construction dimensions.",
    "The cut contour adds the selected intake while the post-fold waist reference remains the original quarter waist; no cloth-fold transform is modeled.",
    "All existing Trouser fields and option ranges remain editable; invalid pleat relationships are retained for correction rather than silently clamped.",
    "No sewn sample, physical fit, comfort, wear, material behavior, validated grading, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TROUSER_ELASTIC_PULLON_OPTIONS = {
  ...DEFAULT_TROUSER_OPTIONS,
  waistGatherRatio: 1.25,
  casingDepthCm: 4,
} as const;

const TROUSER_ELASTIC_PULLON_CONTROLS: readonly StarterControl[] = [
  ...TROUSER_CLASSIC_STRAIGHT_CONTROLS.filter((control) =>
    control.fieldId !== "waistbandDepth" && control.fieldId !== "flyLength"),
  ...TROUSER_OPTION_DEFINITIONS.filter((option) =>
    option.appliesToStarterEntryId === TROUSER_ELASTIC_PULLON_ENTRY_ID)
    .map((option): StarterControl => ({
      fieldId: option.id,
      label: option.label,
      kind: "option",
      unit: option.unit === "×" ? "ratio" : "cm",
      min: option.min,
      max: option.max,
      step: option.step,
      defaultValue: option.defaultValue,
    })),
];

const TROUSER_ELASTIC_PULLON_BLANK_ENTRY: StarterEntry = {
  entryId: TROUSER_ELASTIC_PULLON_ENTRY_ID,
  entryRevision: "2026-11-18.1",
  recipeId: "trouser",
  recipeRevision: "trouser-elastic-pullon-v1",
  catalogKind: "blank",
  label: "Elastic-waist pull-on trouser · software defaults",
  configuration: {
    targetStyle: "Classic straight trouser",
    measurements: TROUSER_CLASSIC_STRAIGHT_MEASUREMENTS,
    options: TROUSER_ELASTIC_PULLON_OPTIONS,
  },
  supportedControls: TROUSER_ELASTIC_PULLON_CONTROLS,
  intent: {
    audience: "Digital Trouser design candidate; not a representativeness or fit claim.",
    use: "Editable four-panel software profile with an integrated fold-down elastic casing.",
    fit: "The waist opening and gather ratio are software references; physical pull-on fit, comfort and wear are not established.",
    bodyMaterial: "Fabric response, stretch and casing behavior are not modeled.",
    trimMaterial: "Elastic width, length, material and channel compatibility are unspecified.",
    construction: "The four leg panels include digital casing extensions, fold guides and a gather-to stitch reference. No separate waistband or fly is drafted.",
    sizeScope: "One software-default profile; the generic Trouser size run is not validated grading or a physical size chart for R07.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "The 1.25 waist opening ratio, 4 cm casing depth and 0.6 cm turn-under are product software choices, not universal sewing dimensions.",
    "The opening-before-gathering formula and hip-plus-ease comparison are digital drafting checks, not evidence that a garment passes over a wearer.",
    "Invalid restored values remain visible for correction; no elastic cut length or material compatibility is inferred.",
    "No sewn sample, physical fit, comfort, wear, material response, validated grading, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

const TROUSER_CARGO_OPTIONS = {
  ...DEFAULT_TROUSER_OPTIONS,
  cargoPocketWidthCm: 18,
  cargoPocketHeightCm: 20,
  cargoPleatIntakeCm: 4,
  cargoFlapDepthCm: 5,
  cargoPocketVerticalOffsetCm: 0,
} as const;

const TROUSER_CARGO_CONTROLS: readonly StarterControl[] = [
  ...TROUSER_CLASSIC_STRAIGHT_CONTROLS,
  ...TROUSER_OPTION_DEFINITIONS.filter((option) =>
    option.appliesToStarterEntryId === TROUSER_CARGO_ENTRY_ID)
    .map((option): StarterControl => ({
      fieldId: option.id,
      label: option.label,
      kind: "option",
      unit: "cm",
      min: option.min,
      max: option.max,
      step: option.step,
      defaultValue: option.defaultValue,
    })),
];

const TROUSER_CARGO_BLANK_ENTRY: StarterEntry = {
  entryId: TROUSER_CARGO_ENTRY_ID,
  entryRevision: "2026-11-19.1",
  recipeId: "trouser",
  recipeRevision: "trouser-cargo-digital-v1",
  catalogKind: "blank",
  label: "Cargo trouser · software defaults",
  configuration: {
    targetStyle: "Classic straight trouser",
    measurements: TROUSER_CLASSIC_STRAIGHT_MEASUREMENTS,
    options: TROUSER_CARGO_OPTIONS,
  },
  supportedControls: TROUSER_CARGO_CONTROLS,
  intent: {
    audience: "Digital Trouser design candidate; not a representativeness or fit claim.",
    use: "Editable four-panel Trouser profile with mirrored cargo-pocket bodies, centered pleat marks and matching flaps.",
    fit: "Pocket placement follows a software mid-thigh anchor; physical fit and wear have not been validated.",
    bodyMaterial: "Fabric response, pocket volume and load behavior are not modeled.",
    trimMaterial: "The hook-and-loop mark is a placement reference; fastener material and performance are unspecified.",
    construction: "Separate cuttable cargo bodies and flaps align to placement marks on the front leg panels; no physical sewing result is simulated.",
    sizeScope: "One software-default profile; the generic Trouser size run is not validated grading or a physical size chart for R08.",
  },
  gates: { b1: "pending", physical: "not-validated" },
  limits: [
    "Pocket dimensions and placement are editable software choices, not construction standards or fit claims.",
    "The pleat and flap marks do not establish pocket capacity, retention, material behavior or fastener performance.",
    "Invalid restored values remain visible with corrective guidance; no automatic shrinking or repositioning is applied.",
    "No sewn sample, physical fit, comfort, wear, validated grading, B1 approval, supplier suitability or production readiness is established.",
    "No garment artwork or aggregate survey data are included; imported artwork requires separate rights clearance.",
  ],
};

export const STARTER_REGISTRY: StarterRegistry = {
  schemaVersion: 1,
  catalogRevision: "g18-catalog-v51",
  entries: [TEE_CLASSIC_ENTRY, TEE_CLASSIC_BLANK_ENTRY, TEE_RELAXED_BLANK_ENTRY, TEE_BOXY_CROP_BLANK_ENTRY, TEE_CROP_BLANK_ENTRY, TEE_LONGLINE_BLANK_ENTRY, TEE_VNECK_BLANK_ENTRY, TEE_SCOOP_BLANK_ENTRY, TEE_RAGLAN_BLANK_ENTRY, FITTED_TEE_BLANK_ENTRY, FITTED_WAIST_DART_TEE_BLANK_ENTRY, FITTED_PRINCESS_TEE_BLANK_ENTRY, FITTED_VNECK_TEE_BLANK_ENTRY, FITTED_SCOOP_TEE_BLANK_ENTRY, FITTED_CAP_SLEEVE_TEE_BLANK_ENTRY, FITTED_THREE_QUARTER_SLEEVE_TEE_BLANK_ENTRY, FITTED_CROPPED_TEE_BLANK_ENTRY, TANK_CLASSIC_SCOOP_BLANK_ENTRY, TANK_HIGH_NECK_BLANK_ENTRY, TANK_RACERBACK_BLANK_ENTRY, TANK_SQUARE_NECK_BLANK_ENTRY, TANK_V_NECK_BLANK_ENTRY, TANK_CROPPED_BLANK_ENTRY, TANK_LONGLINE_BLANK_ENTRY, TANK_SHELF_LINED_BLANK_ENTRY, POLO_CLASSIC_TWO_BUTTON_BLANK_ENTRY, POLO_CLASSIC_LONG_SLEEVE_BLANK_ENTRY, POLO_RELAXED_BLANK_ENTRY, POLO_CROPPED_BLANK_ENTRY, POLO_LOW_EASE_BLANK_ENTRY, POLO_LONGLINE_BLANK_ENTRY, POLO_ZIP_PLACKET_BLANK_ENTRY, POLO_BAND_COLLAR_BLANK_ENTRY, WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_BLANK_ENTRY, WOVEN_SHIRT_RELAXED_BUTTON_FRONT_BLANK_ENTRY, WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_BLANK_ENTRY, WOVEN_SHIRT_CROPPED_BOXY_BLANK_ENTRY, WOVEN_SHIRT_TUNIC_LONGLINE_BLANK_ENTRY, WOVEN_SHIRT_CAMP_COLLAR_BLANK_ENTRY, WOVEN_SHIRT_BAND_COLLAR_BLANK_ENTRY, WOVEN_SHIRT_DARTED_BLOUSE_BLANK_ENTRY, SKIRT_A_LINE_BLANK_ENTRY, SKIRT_PENCIL_BLANK_ENTRY, SKIRT_GATHERED_BLANK_ENTRY, SKIRT_BOX_PLEAT_BLANK_ENTRY, SKIRT_TIERED_BLANK_ENTRY, SKIRT_WRAP_BLANK_ENTRY, SKIRT_CIRCLE_BLANK_ENTRY, SKIRT_BIAS_CUT_BLANK_ENTRY, TROUSER_CLASSIC_STRAIGHT_BLANK_ENTRY, TROUSER_WIDE_LEG_BLANK_ENTRY, TROUSER_TAPERED_BLANK_ENTRY, TROUSER_BARREL_LEG_BLANK_ENTRY, TROUSER_BOOTCUT_BLANK_ENTRY, TROUSER_PLEATED_FRONT_BLANK_ENTRY, TROUSER_ELASTIC_PULLON_BLANK_ENTRY, TROUSER_CARGO_BLANK_ENTRY],
};

/** Active UI inputs may be narrower than the shared saved measurement record. */
export function starterMeasurementFields(
  starterEntryId: string | null | undefined,
  recipeFields: readonly (keyof Measurements)[],
): readonly (keyof Measurements)[] {
  if (starterEntryId === SKIRT_CIRCLE_ENTRY_ID) return ["waist", "length", "ease"];
  if (starterEntryId === SKIRT_BIAS_CUT_ENTRY_ID) return ["waist", "hip", "length", "ease"];
  return recipeFields;
}

type RecordValue = Record<string, unknown>;

const isRecord = (value: unknown): value is RecordValue =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasExactKeys = (value: RecordValue, keys: readonly string[]): boolean => {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
};

function matchesNumericRecord(value: unknown, expected: Readonly<Record<string, number>>): boolean {
  if (!isRecord(value)) return false;
  const keys = Object.keys(expected);
  return hasExactKeys(value, keys)
    && keys.every((key) => value[key] === expected[key]);
}

export function starterEntryById(entryId: string): StarterEntry | null {
  return STARTER_REGISTRY.entries.find((entry) => entry.entryId === entryId) ?? null;
}

export function starterOriginForEntry(entry: StarterEntry): StarterOrigin {
  return {
    entryId: entry.entryId,
    entryRevision: entry.entryRevision,
    recipeId: entry.recipeId,
    recipeRevision: entry.recipeRevision,
    configurationSnapshot: {
      targetStyle: entry.configuration.targetStyle,
      measurements: { ...entry.configuration.measurements },
      options: { ...entry.configuration.options },
    },
  };
}

const COMPATIBLE_ORIGIN_REVISIONS = [
  { entryId: "tee-classic-custom-v1", entryRevision: "2026-10-19.2" },
  { entryId: "tee-classic-custom-v1", entryRevision: "2026-10-19.1" },
] as const;

export function starterOriginError(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value) || !hasExactKeys(value, ["entryId", "entryRevision", "recipeId", "recipeRevision", "configurationSnapshot"])) {
    return "Saved starter origin is malformed.";
  }
  if (typeof value.entryId !== "string" || value.entryId.trim() === "") return "Saved starter origin has no entry ID.";
  const entry = starterEntryById(value.entryId);
  if (!entry) return "The saved starter entry is unavailable; open a compatible app version or explicitly migrate this design.";
  const snapshot = value.configurationSnapshot;
  const validSnapshot = isRecord(snapshot)
    && hasExactKeys(snapshot, ["targetStyle", "measurements", "options"])
    && snapshot.targetStyle === entry.configuration.targetStyle
    && matchesNumericRecord(snapshot.measurements, entry.configuration.measurements)
    && matchesNumericRecord(snapshot.options, entry.configuration.options);
  const revisionMatches = value.entryRevision === entry.entryRevision
    || COMPATIBLE_ORIGIN_REVISIONS.some((compatible) =>
      compatible.entryId === entry.entryId && compatible.entryRevision === value.entryRevision);
  if (!revisionMatches || value.recipeId !== entry.recipeId || value.recipeRevision !== entry.recipeRevision
    || !validSnapshot) {
    return "The saved starter revision is unavailable or its configuration snapshot changed; migrate the design explicitly.";
  }
  return null;
}

export function starterControlError(entryId: string | null, fieldId: string, value: number): string | null {
  if (!entryId) return null;
  const entry = starterEntryById(entryId);
  if (!entry) return "This starting garment is no longer available. Choose another.";
  const control = entry.supportedControls.find((item) => item.fieldId === fieldId);
  if (!control) return null;
  const stepsFromMinimum = (value - control.min) / control.step;
  const offStep = Math.abs(stepsFromMinimum - Math.round(stepsFromMinimum)) > 1e-8;
  if (Number.isFinite(value) && value >= control.min && value <= control.max) {
    if (!offStep) return null;
    if (control.unit === "buttons") return control.label + ": choose " + control.min + " or " + control.max + " buttons.";
    if (control.unit === "groups") return control.label + ": choose 4, 8 or 12 groups.";
  }
  const step = control.unit === "tiers" || control.unit === "buttons" || control.unit === "groups" || !offStep
    ? undefined : control.step;
  return rangeCorrection(control.label, control.min, control.max, control.unit === "ratio" ? "" : control.unit, step);
}
