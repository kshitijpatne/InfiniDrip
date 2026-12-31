import { describe, expect, it } from "vitest";
import {
  STARTER_REGISTRY,
  TROUSER_BARREL_LEG_ENTRY_ID,
  TROUSER_BOOTCUT_ENTRY_ID,
  TROUSER_PLEATED_FRONT_ENTRY_ID,
  TROUSER_CLASSIC_STRAIGHT_ENTRY_ID,
  TROUSER_ELASTIC_PULLON_ENTRY_ID,
  TROUSER_CARGO_ENTRY_ID,
  TROUSER_TAPERED_ENTRY_ID,
  TROUSER_WIDE_LEG_ENTRY_ID,
  POLO_BAND_COLLAR_ENTRY_ID,
  POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID,
  POLO_CLASSIC_LONG_SLEEVE_LENGTH_LABEL,
  POLO_CLASSIC_TWO_BUTTON_ENTRY_ID,
  POLO_CROPPED_ENTRY_ID,
  POLO_LOW_EASE_ENTRY_ID,
  POLO_LONGLINE_ENTRY_ID,
  POLO_ZIP_PLACKET_ENTRY_ID,
  POLO_RELAXED_ENTRY_ID,
  WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_ENTRY_ID,
  WOVEN_SHIRT_RELAXED_BUTTON_FRONT_ENTRY_ID,
  WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_ENTRY_ID,
  WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID,
  WOVEN_SHIRT_TUNIC_LONGLINE_ENTRY_ID,
  WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID,
  WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID,
  WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID,
  starterControlError,
  starterEntryById,
  starterOriginError,
  starterOriginForEntry,
  starterMeasurementFields,
} from "./starter-registry";
import { currentStyles, TEE_STYLES, FITTED_STYLES, TANK_STYLES, POLO_STYLES, WOVEN_SHIRT_STYLES, TROUSER_STYLES } from "../style/style";
import { STANDARD_M } from "../drafting";
import { DEFAULT_WOVEN_SHIRT_OPTIONS, WOVEN_SHIRT_FIELDS, WOVEN_SHIRT_OPTION_DEFINITIONS } from "../drafting/shirt-contract";
import { DEFAULT_TROUSER_OPTIONS, TROUSER_BARREL_BOW_OPTION, TROUSER_BOOTCUT_PROFILE_ROUTE_KEY, TROUSER_FIELDS, TROUSER_OPTION_DEFINITIONS } from "../drafting/trouser-contract";
import { trouserMetrics } from "../drafting/trouser";
import { lowerBodyUpperMetrics } from "../drafting/lower-body-upper";
import { FIELDS } from "./controls";
import { SKIRT_A_LINE_ENTRY_ID, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, SKIRT_PENCIL_ENTRY_ID, SKIRT_PENCIL_HEM_TAPER_OPTION_ID,
  SKIRT_GATHERED_ENTRY_ID, SKIRT_GATHER_RATIO_OPTION_ID, SKIRT_CASING_DEPTH_OPTION_ID,
  SKIRT_BOX_PLEAT_ENTRY_ID, SKIRT_BOX_PLEAT_COUNT_OPTION_ID, SKIRT_BOX_PLEAT_SPACING_OPTION_ID,
  SKIRT_TIERED_ENTRY_ID, SKIRT_TIER_COUNT_OPTION_ID, SKIRT_TIER_GATHER_RATIO_OPTION_ID,
  SKIRT_WRAP_ENTRY_ID, SKIRT_WRAP_OVERLAP_OPTION_ID, SKIRT_WRAP_FACING_WIDTH_OPTION_ID,
  SKIRT_CIRCLE_ENTRY_ID, SKIRT_CIRCLE_FULLNESS_OPTION_ID, SKIRT_BIAS_CUT_ENTRY_ID } from "../drafting/skirt";
import { TANK_N04_ENTRY_ID, TANK_N05_ENTRY_ID, TANK_N06_ENTRY_ID, TANK_N07_ENTRY_ID, TANK_RACERBACK_BACK_CUT_IN_OPTION_ID, TANK_RACERBACK_ENTRY_ID,
  TANK_N08_ENTRY_ID, TANK_N08_SHELF_DROP_OPTION_ID, TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID } from "../drafting/tank";

const entry = STARTER_REGISTRY.entries[0]!;
const blankEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.catalogKind === "blank")!;
const trouserBarrelLegEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TROUSER_BARREL_LEG_ENTRY_ID)!;
const trouserBootcutEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TROUSER_BOOTCUT_ENTRY_ID)!;
const trouserPleatedFrontEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID)!;
const trouserElasticPullonEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID)!;
const trouserCargoEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TROUSER_CARGO_ENTRY_ID)!;
const TROUSER_SHARED_OPTION_DEFINITIONS = TROUSER_OPTION_DEFINITIONS.filter((option) => option.appliesToStarterEntryId === undefined);
const trouserStylesForEntry = (entryId: string) => TROUSER_STYLES.filter((style) =>
  style.appliesToStarterEntryId === undefined || style.appliesToStarterEntryId === entryId);
const relaxedEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tee-relaxed-digital-v1")!;
const boxyCropEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tee-boxy-crop-digital-v1")!;
const cropEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tee-cropped-digital-v1")!;
const longlineEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tee-longline-digital-v1")!;
const vNeckEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tee-vneck-digital-v1")!;
const scoopEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tee-scoop-digital-v1")!;
const raglanEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tee-raglan-digital-v1")!;
const fittedEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "fitted-tee-digital-v1")!;
const fittedWaistDartEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "fitted-waist-dart-tee-digital-v1")!;
const fittedPrincessEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "fitted-princess-tee-digital-v1")!;
const fittedVneckEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "fitted-vneck-tee-digital-v1")!;
const fittedScoopEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "fitted-scoop-tee-digital-v1")!;
const fittedCapSleeveEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "fitted-cap-sleeve-tee-digital-v1")!;
const fittedThreeQuarterSleeveEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "fitted-three-quarter-sleeve-tee-digital-v1")!;
const fittedCropEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "fitted-cropped-tee-digital-v1")!;
const tankEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tank-classic-scoop-digital-v1")!;
const tankHighNeckEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tank-high-neck-digital-v1")!;
const tankRacerbackEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TANK_RACERBACK_ENTRY_ID)!;
const tankSquareNeckEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TANK_N04_ENTRY_ID)!;
const tankVNeckEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TANK_N05_ENTRY_ID)!;
const tankCroppedEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TANK_N06_ENTRY_ID)!;
const tankLonglineEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TANK_N07_ENTRY_ID)!;
const tankShelfLinedEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TANK_N08_ENTRY_ID)!;
const poloEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === POLO_CLASSIC_TWO_BUTTON_ENTRY_ID)!;
const poloLongSleeveEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID)!;
const poloRelaxedEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === POLO_RELAXED_ENTRY_ID)!;
const poloCroppedEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === POLO_CROPPED_ENTRY_ID)!;
const poloLowEaseEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === POLO_LOW_EASE_ENTRY_ID)!;
const poloLonglineEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === POLO_LONGLINE_ENTRY_ID)!;
const poloZipPlacketEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === POLO_ZIP_PLACKET_ENTRY_ID)!;
const poloBandCollarEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === POLO_BAND_COLLAR_ENTRY_ID)!;
const validOrigin = starterOriginForEntry(entry);

describe("Tee Classic starter registry", () => {
  it("preserves the bounded existing custom-measurement candidate and its claim limits", () => {
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(entry).toMatchObject({
      entryId: "tee-classic-custom-v1",
      entryRevision: "2026-10-19.3",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      catalogKind: "custom-measurement",
      configuration: { targetStyle: "Classic tee", measurements: { ease: 7 }, options: { chestEase: 7 } },
      gates: { b1: "approved for digital scope", physical: "not-validated" },
    });
    expect(entry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ min: 59, max: 74, defaultValue: null });
    expect(entry.limits.join(" ")).toContain("does not capture or qualify measurement technique");
    expect(entry.limits.join(" ")).toContain("physical-fit");
    expect(entry.limits.join(" ")).toContain("starter-specific grading");
    expect(entry.limits.join(" ")).toContain("approves this limited digital scope");
    expect(starterEntryById(entry.entryId)).toBe(entry);
    expect(starterEntryById("unknown-entry")).toBeNull();
    expect(entry.supportedControls.find((control) => control.fieldId === "shoulderWidth"))
      .toMatchObject({ kind: "measurement", label: "Shoulder width (biacromial breadth)" });
    expect(entry.supportedControls.find((control) => control.fieldId === "bicep"))
      .toMatchObject({ kind: "measurement", label: "Bicep" });
    expect(entry.supportedControls.find((control) => control.fieldId === "ease")).toMatchObject({ kind: "design", label: "Ease" });
    expect(entry.supportedControls.find((control) => control.fieldId === "length")).toMatchObject({ kind: "design" });
    expect(entry.limits.join(" ")).toContain("Exports do not carry this registry entry ID or revision");
    expect(entry.limits.join(" ")).toContain("generic material selector and stretch heuristic do not model");
    expect(entry.intent.sizeScope).toContain("HPS-to-hem");
    expect(entry.intent.sizeScope).toContain("Tol columns are generic recipe references");
    expect(entry.limits.join(" ")).toContain("Tech Pack size labels (such as M) and XS–XL graded outputs");
    expect(entry.limits.join(" ")).toContain("not starter-specific size or grade guidance");
    expect(entry.limits.join(" ")).toContain("unavailable in the separate project custom-one-size workflow");
    const ids = STARTER_REGISTRY.entries.map((candidate) => candidate.entryId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const candidate of STARTER_REGISTRY.entries) for (const control of candidate.supportedControls) {
      expect(control.min).toBeLessThanOrEqual(control.max);
      expect(control.step).toBeGreaterThan(0);
    }
  });

  it("defines one complete editable T01 blank with explicit software-only defaults and gates", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(blankEntry).toMatchObject({
      entryId: "tee-classic-digital-v1",
      entryRevision: "2026-10-20.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      catalogKind: "blank",
      configuration: {
        targetStyle: "Classic tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: { chestEase: 7 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(blankEntry.label).toContain("software defaults");
    expect(blankEntry.intent.fit).toContain("not validated fit targets");
    expect(blankEntry.intent.sizeScope).toContain("not a population chart or validated size-M profile");
    expect(blankEntry.limits.join(" ")).toContain("STANDARD_M contributes software starting values only");
    expect(blankEntry.limits.join(" ")).toContain("No physical-fit, comfort, wear, material-performance");
    for (const [fieldId, defaultValue] of Object.entries(blankEntry.configuration.measurements)) {
      expect(blankEntry.supportedControls.find((control) => control.fieldId === fieldId)?.defaultValue).toBe(defaultValue);
    }
    for (const [fieldId, defaultValue] of Object.entries(blankEntry.configuration.options)) {
      expect(blankEntry.supportedControls.find((control) => control.fieldId === fieldId)?.defaultValue).toBe(defaultValue);
    }
    expect(blankEntry.supportedControls.find((control) => control.fieldId === "shoulderWidth"))
      .toMatchObject({ kind: "measurement", min: 30, max: 70, step: 0.1, defaultValue: 45 });
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "custom-measurement")).toHaveLength(1);
  });

  it("defines P01 as an editable two-button Classic Polo digital blank", () => {
    expect(poloEntry).toMatchObject({
      entryId: POLO_CLASSIC_TWO_BUTTON_ENTRY_ID,
      entryRevision: "2026-10-26.1",
      recipeId: "polo",
      recipeRevision: "polo-classic-two-button-v1",
      catalogKind: "blank",
      label: "Polo Classic two-button · software defaults",
      configuration: {
        targetStyle: "Classic polo",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 10 },
        options: {
          buttonCount: 2, placketLength: 14, placketWidth: 3, standHeight: 2,
          collarLeafDepth: 5, standFrontRise: 0.75, collarPointExtension: 1.5,
          sideVentDepth: 6, backHemDrop: 1.5,
        },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(poloEntry.supportedControls).toHaveLength(16);
    expect(poloEntry.supportedControls.find((control) => control.fieldId === "buttonCount"))
      .toEqual({ fieldId: "buttonCount", label: "Front button count", kind: "option", unit: "buttons", min: 2, max: 3, step: 1, defaultValue: 2 });
    expect(poloEntry.supportedControls.find((control) => control.fieldId === "ease"))
      .toMatchObject({ kind: "design", min: 7, max: 12, step: 1, defaultValue: 10 });
    expect(currentStyles({ ...STANDARD_M, ...poloEntry.configuration.measurements }, POLO_STYLES))
      .toEqual(["Classic polo"]);
    expect(poloEntry.intent.construction).toContain("selected 2–3 count controls digital button and buttonhole marks");
    expect(poloEntry.limits.join(" ")).toContain("not a universal Polo rule");
    expect(poloEntry.limits.join(" ")).toContain("B1 review is pending");
    expect(starterEntryById(poloEntry.entryId)).toBe(poloEntry);
    expect(starterOriginError(starterOriginForEntry(poloEntry))).toBeNull();
    expect(starterControlError(poloEntry.entryId, "buttonCount", 2)).toBeNull();
    expect(starterControlError(poloEntry.entryId, "buttonCount", 3)).toBeNull();
    expect(starterControlError(poloEntry.entryId, "buttonCount", 1)).toContain("from 2 to 3");
    expect(starterControlError(poloEntry.entryId, "buttonCount", 4)).toContain("from 2 to 3");
    expect(starterControlError(poloEntry.entryId, "buttonCount", 2.5))
      .toBe("Front button count: choose 2 or 3 buttons.");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
  });

  it("defines P02 as an editable long-sleeve Polo profile with bounded digital controls", () => {
    expect(poloLongSleeveEntry).toMatchObject({
      entryId: POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID,
      entryRevision: "2026-10-31.1",
      recipeId: "polo",
      recipeRevision: "polo-classic-long-sleeve-v1",
      catalogKind: "blank",
      label: "Polo Classic long-sleeve · software defaults",
      configuration: {
        targetStyle: "Classic polo",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 55, ease: 10 },
        options: { buttonCount: 2 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(poloLongSleeveEntry.supportedControls).toHaveLength(16);
    expect(poloLongSleeveEntry.supportedControls.find((control) => control.fieldId === "sleeveLength"))
      .toEqual({ fieldId: "sleeveLength", label: POLO_CLASSIC_LONG_SLEEVE_LENGTH_LABEL, kind: "measurement", unit: "cm", min: 45, max: 70, step: 1, defaultValue: 55 });
    expect(poloLongSleeveEntry.supportedControls.find((control) => control.fieldId === "buttonCount"))
      .toMatchObject({ min: 2, max: 3, defaultValue: 2 });
    expect(poloLongSleeveEntry.intent.construction).toContain("without a modeled cuff or sleeve band");
    expect(poloLongSleeveEntry.limits.join(" ")).toContain("not sourced physical dimensions, wrist endpoints, or fit targets");
    expect(poloLongSleeveEntry.limits.join(" ")).toContain("generic Polo size run is not a validated P02 grade");
    expect(starterEntryById(poloLongSleeveEntry.entryId)).toBe(poloLongSleeveEntry);
    expect(starterOriginError(starterOriginForEntry(poloLongSleeveEntry))).toBeNull();
    expect(starterControlError(poloLongSleeveEntry.entryId, "sleeveLength", 45)).toBeNull();
    expect(starterControlError(poloLongSleeveEntry.entryId, "sleeveLength", 70)).toBeNull();
    expect(starterControlError(poloLongSleeveEntry.entryId, "sleeveLength", 44)).toContain("from 45 to 70");
    expect(starterControlError(poloLongSleeveEntry.entryId, "sleeveLength", 55.5)).toContain("in steps of 1");
  });

  it("defines P03 as a Relaxed Polo profile with editable software ease and P01 construction defaults", () => {
    expect(poloRelaxedEntry).toMatchObject({
      entryId: POLO_RELAXED_ENTRY_ID,
      entryRevision: "2026-11-01.1",
      recipeId: "polo",
      recipeRevision: "polo-relaxed-v1",
      catalogKind: "blank",
      label: "Polo Relaxed · software defaults",
      configuration: {
        targetStyle: "Relaxed polo",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 15 },
        options: poloEntry.configuration.options,
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(poloRelaxedEntry.supportedControls).toEqual(poloEntry.supportedControls.map((control) =>
      control.fieldId === "ease" ? { ...control, min: 13, max: 18, step: 1, defaultValue: 15 }
        : control.fieldId === "length" ? { ...control, min: 59, max: 78 } : control));
    expect(poloRelaxedEntry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ min: 59, max: 78, step: 1, defaultValue: 70 });
    expect(currentStyles({ ...STANDARD_M, ...poloRelaxedEntry.configuration.measurements }, POLO_STYLES))
      .toEqual(["Relaxed polo"]);
    expect(poloRelaxedEntry.intent.fit).toContain("not a sourced physical standard or validated fit target");
    expect(poloRelaxedEntry.intent.construction).toContain("No boxy or drop-shoulder geometry is added");
    expect(poloRelaxedEntry.intent.sizeScope).toContain("not a validated P03 grade");
    expect(poloRelaxedEntry.limits.join(" ")).toContain("or evidence of fit, comfort, or wear");
    expect(starterEntryById(POLO_RELAXED_ENTRY_ID)).toBe(poloRelaxedEntry);
    expect(starterOriginError(starterOriginForEntry(poloRelaxedEntry))).toBeNull();
    for (const value of [13, 15, 18]) expect(starterControlError(POLO_RELAXED_ENTRY_ID, "ease", value)).toBeNull();
    expect(starterControlError(POLO_RELAXED_ENTRY_ID, "ease", 12)).toContain("from 13 to 18");
    expect(starterControlError(POLO_RELAXED_ENTRY_ID, "ease", 19)).toContain("from 13 to 18");
    expect(starterControlError(POLO_RELAXED_ENTRY_ID, "length", 78)).toBeNull();
    expect(starterControlError(POLO_RELAXED_ENTRY_ID, "length", 79)).toContain("from 59 to 78");
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
  });

  it("defines P04 as a Cropped Polo profile on the two-button recipe with an editable software length", () => {
    expect(poloCroppedEntry).toMatchObject({
      entryId: POLO_CROPPED_ENTRY_ID,
      entryRevision: "2026-11-01.1",
      recipeId: "polo",
      recipeRevision: "polo-cropped-v1",
      catalogKind: "blank",
      label: "Polo Cropped · software defaults",
      configuration: {
        targetStyle: "Cropped polo",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 53, armholeDepth: 24, sleeveLength: 22, ease: 10 },
        options: poloEntry.configuration.options,
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(poloCroppedEntry.supportedControls).toEqual(poloEntry.supportedControls.map((control) =>
      control.fieldId === "length" ? { ...control, min: 44, max: 57, defaultValue: 53 } : control));
    expect(poloCroppedEntry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ min: 44, max: 57, step: 1, defaultValue: 53 });
    expect(currentStyles({ ...STANDARD_M, ...poloCroppedEntry.configuration.measurements }, POLO_STYLES))
      .toEqual(["Cropped polo"]);
    expect(poloCroppedEntry.intent.fit).toContain("do not define a sourced physical crop position");
    expect(poloCroppedEntry.intent.sizeScope).toContain("not a validated P04 grade");
    expect(poloCroppedEntry.limits.join(" ")).toContain("not sourced physical dimensions, crop landmarks");
    expect(starterEntryById(POLO_CROPPED_ENTRY_ID)).toBe(poloCroppedEntry);
    expect(starterOriginError(starterOriginForEntry(poloCroppedEntry))).toBeNull();
    for (const value of [44, 53, 57]) expect(starterControlError(POLO_CROPPED_ENTRY_ID, "length", value)).toBeNull();
    expect(starterControlError(POLO_CROPPED_ENTRY_ID, "length", 43)).toContain("from 44 to 57");
    expect(starterControlError(POLO_CROPPED_ENTRY_ID, "length", 58)).toContain("from 44 to 57");
    expect(starterControlError(POLO_CROPPED_ENTRY_ID, "length", 44.5)).toContain("in steps of 1");
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
  });

  it("defines P05 as a Low-ease Polo profile with a bounded software ease choice", () => {
    expect(poloLowEaseEntry).toMatchObject({
      entryId: POLO_LOW_EASE_ENTRY_ID,
      entryRevision: "2026-11-01.1",
      recipeId: "polo",
      recipeRevision: "polo-low-ease-v1",
      catalogKind: "blank",
      label: "Polo Low-ease · software defaults",
      configuration: {
        targetStyle: "Low-ease polo",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 5 },
        options: poloEntry.configuration.options,
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(poloLowEaseEntry.supportedControls).toEqual(poloEntry.supportedControls.map((control) =>
      control.fieldId === "ease" ? { ...control, min: 3, max: 6, step: 1, defaultValue: 5 } : control));
    expect(currentStyles({ ...STANDARD_M, ...poloLowEaseEntry.configuration.measurements }, POLO_STYLES))
      .toEqual(["Low-ease polo"]);
    expect(poloLowEaseEntry.intent.fit).toContain("not sourced physical standards or validated fit targets");
    expect(poloLowEaseEntry.intent.construction).toContain("No darted or independently shaped waist construction is added");
    expect(poloLowEaseEntry.intent.sizeScope).toContain("not a validated P05 grade");
    expect(poloLowEaseEntry.limits.join(" ")).toContain("or evidence of fit, comfort, or wear");
    expect(starterEntryById(POLO_LOW_EASE_ENTRY_ID)).toBe(poloLowEaseEntry);
    expect(starterOriginError(starterOriginForEntry(poloLowEaseEntry))).toBeNull();
    for (const value of [3, 5, 6]) expect(starterControlError(POLO_LOW_EASE_ENTRY_ID, "ease", value)).toBeNull();
    expect(starterControlError(POLO_LOW_EASE_ENTRY_ID, "ease", 2)).toContain("from 3 to 6");
    expect(starterControlError(POLO_LOW_EASE_ENTRY_ID, "ease", 7)).toContain("from 3 to 6");
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
  });

  it("defines P06 as an editable Longline Polo profile with bounded software defaults", () => {
    expect(poloLonglineEntry).toMatchObject({
      entryId: POLO_LONGLINE_ENTRY_ID,
      entryRevision: "2026-11-01.1",
      recipeId: "polo",
      recipeRevision: "polo-longline-v1",
      catalogKind: "blank",
      label: "Polo Longline · software defaults",
      configuration: {
        targetStyle: "Longline polo",
        measurements: { ...poloEntry.configuration.measurements, length: 89 },
        options: poloEntry.configuration.options,
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(poloLonglineEntry.supportedControls).toEqual(poloEntry.supportedControls.map((control) =>
      control.fieldId === "ease"
        ? { ...control, min: 7, max: 18, step: 1, defaultValue: 10 }
        : control.fieldId === "length"
        ? { ...control, min: 78, max: 100, step: 1, defaultValue: 89 }
        : control));
    expect(currentStyles({ ...STANDARD_M, ...poloLonglineEntry.configuration.measurements }, POLO_STYLES))
      .toEqual(["Longline polo"]);
    expect(poloLonglineEntry.intent.fit).toContain("not physical standards, hem targets, or validated fit targets");
    expect(poloLonglineEntry.intent.sizeScope).toContain("not a validated P06 grade");
    expect(poloLonglineEntry.limits.join(" ")).toContain("Length is modeled from high-point shoulder to hem");
    expect(starterEntryById(POLO_LONGLINE_ENTRY_ID)).toBe(poloLonglineEntry);
    expect(starterOriginError(starterOriginForEntry(poloLonglineEntry))).toBeNull();
    for (const value of [7, 10, 18]) expect(starterControlError(POLO_LONGLINE_ENTRY_ID, "ease", value)).toBeNull();
    for (const value of [78, 89, 100]) expect(starterControlError(POLO_LONGLINE_ENTRY_ID, "length", value)).toBeNull();
    expect(starterControlError(POLO_LONGLINE_ENTRY_ID, "ease", 6)).toContain("from 7 to 18");
    expect(starterControlError(POLO_LONGLINE_ENTRY_ID, "ease", 19)).toContain("from 7 to 18");
    expect(starterControlError(POLO_LONGLINE_ENTRY_ID, "length", 77)).toContain("from 78 to 100");
    expect(starterControlError(POLO_LONGLINE_ENTRY_ID, "length", 101)).toContain("from 78 to 100");
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
  });

  it("defines P07 as a distinct zipper-closure Polo with no button-count control", () => {
    expect(poloZipPlacketEntry).toMatchObject({
      entryId: POLO_ZIP_PLACKET_ENTRY_ID,
      entryRevision: "2026-11-01.1",
      recipeId: "polo",
      recipeRevision: "polo-zip-placket-v1",
      catalogKind: "blank",
      label: "Polo Zip-placket · software defaults",
      configuration: {
        targetStyle: "Classic polo",
        measurements: poloEntry.configuration.measurements,
        options: {
          placketLength: 14, placketWidth: 3, standHeight: 2, collarLeafDepth: 5,
          standFrontRise: 0.75, collarPointExtension: 1.5, sideVentDepth: 6, backHemDrop: 1.5,
        },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(poloZipPlacketEntry.supportedControls).toEqual(poloEntry.supportedControls
      .filter((control) => control.fieldId !== "buttonCount")
      .map((control) => control.fieldId === "placketLength"
        ? { ...control, label: "Modeled zipper opening length", min: 14, max: 30, step: 0.5, defaultValue: 14 }
        : control.fieldId === "placketWidth"
          ? { ...control, label: "Finished zipper-placket width", min: 2, max: 4, step: 0.5, defaultValue: 3 }
          : control));
    expect(poloZipPlacketEntry.supportedControls.find((control) => control.fieldId === "buttonCount")).toBeUndefined();
    expect(poloZipPlacketEntry.configuration.options).not.toHaveProperty("buttonCount");
    expect(poloZipPlacketEntry.intent.fit).toContain("not sourced physical standards");
    expect(poloZipPlacketEntry.limits.join(" ")).toContain("schematic placement data");
    expect(poloZipPlacketEntry.limits.join(" ")).toContain("validated P07 grading");
    expect(starterEntryById(POLO_ZIP_PLACKET_ENTRY_ID)).toBe(poloZipPlacketEntry);
    expect(starterOriginError(starterOriginForEntry(poloZipPlacketEntry))).toBeNull();
    for (const value of [14, 22, 30]) expect(starterControlError(POLO_ZIP_PLACKET_ENTRY_ID, "placketLength", value)).toBeNull();
    for (const value of [2, 3, 4]) expect(starterControlError(POLO_ZIP_PLACKET_ENTRY_ID, "placketWidth", value)).toBeNull();
    expect(starterControlError(POLO_ZIP_PLACKET_ENTRY_ID, "placketLength", 13.5)).toContain("from 14 to 30");
    expect(starterControlError(POLO_ZIP_PLACKET_ENTRY_ID, "placketLength", 14.25)).toContain("in steps of 0.5");
    expect(starterControlError(POLO_ZIP_PLACKET_ENTRY_ID, "placketWidth", 4.5)).toContain("from 2 to 4");
    expect(starterControlError(POLO_ZIP_PLACKET_ENTRY_ID, "placketWidth", 3.25)).toContain("in steps of 0.5");
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
  });

  it("defines P08 as an editable band-collar half-placket Polo digital blank", () => {
    expect(poloBandCollarEntry).toMatchObject({
      entryId: POLO_BAND_COLLAR_ENTRY_ID,
      entryRevision: "2026-11-02.1",
      recipeId: "polo",
      recipeRevision: "polo-band-collar-v1",
      catalogKind: "blank",
      label: "Polo Band-collar half-placket · software defaults",
      configuration: {
        targetStyle: "Classic polo",
        measurements: poloEntry.configuration.measurements,
        options: {
          buttonCount: 2,
          placketLength: 14,
          placketWidth: 3,
          standHeight: 2,
          standFrontRise: 0.75,
          sideVentDepth: 6,
          backHemDrop: 1.5,
        },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(poloBandCollarEntry.supportedControls).toEqual(poloEntry.supportedControls
      .filter((control) => control.fieldId !== "collarLeafDepth" && control.fieldId !== "collarPointExtension")
      .map((control) => control.fieldId === "standHeight"
        ? { ...control, label: "Finished band height", min: 1, max: 3, step: 0.5, defaultValue: 2 }
        : control));
    expect(poloBandCollarEntry.supportedControls.find((control) => control.fieldId === "buttonCount"))
      .toMatchObject({ min: 2, max: 3, step: 1, defaultValue: 2 });
    expect(poloBandCollarEntry.supportedControls.map((control) => control.fieldId)).not.toContain("collarLeafDepth");
    expect(poloBandCollarEntry.supportedControls.map((control) => control.fieldId)).not.toContain("collarPointExtension");
    expect(poloBandCollarEntry.intent.construction).toContain("two shaped collar-band layers and no pointed leaf");
    expect(poloBandCollarEntry.limits.join(" ")).toContain("not sourced physical standards");
    expect(starterEntryById(POLO_BAND_COLLAR_ENTRY_ID)).toBe(poloBandCollarEntry);
    expect(starterOriginError(starterOriginForEntry(poloBandCollarEntry))).toBeNull();
    for (const value of [1, 2, 3]) expect(starterControlError(POLO_BAND_COLLAR_ENTRY_ID, "standHeight", value)).toBeNull();
    expect(starterControlError(POLO_BAND_COLLAR_ENTRY_ID, "standHeight", 1.25)).toContain("in steps of 0.5");
    expect(starterControlError(POLO_BAND_COLLAR_ENTRY_ID, "standHeight", 3.5)).toContain("from 1 to 3");
    for (const value of [14, 22, 30]) expect(starterControlError(POLO_BAND_COLLAR_ENTRY_ID, "placketLength", value)).toBeNull();
    for (const value of [2, 3, 4]) expect(starterControlError(POLO_BAND_COLLAR_ENTRY_ID, "placketWidth", value)).toBeNull();
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
  });
  it("defines N01 as an editable Classic scoop Tank with software-only defaults and honest limits", () => {
    expect(tankEntry).toMatchObject({
      entryId: "tank-classic-scoop-digital-v1",
      entryRevision: "2026-10-24.1",
      recipeId: "tank",
      recipeRevision: "tank-classic-scoop-v1",
      catalogKind: "blank",
      label: "Classic scoop Tank · software defaults",
      configuration: {
        targetStyle: "Classic tank",
        measurements: {
          chest: 100, shoulderWidth: 45, length: 70, armholeDepth: 24,
          strapWidth: 8, neckDrop: 5, neckWidthEase: 0, ease: 10,
        },
        options: {},
      },
      gates: { b1: "approved for digital scope", physical: "not-validated" },
    });
    expect(tankEntry.limits).toContain("Independent B1 review passes only the stated digital-design scope. Physical validation, fit, comfort, wear, material performance, supplier suitability, manufacturing, and production remain not-validated.");
    expect(tankEntry.supportedControls).toEqual([
      { fieldId: "chest", label: "Chest", kind: "measurement", unit: "cm", min: 60, max: 160, step: 1, defaultValue: 100 },
      { fieldId: "shoulderWidth", label: "Shoulder width (biacromial breadth)", kind: "measurement", unit: "cm", min: 30, max: 70, step: 0.1, defaultValue: 45 },
      { fieldId: "length", label: "Length", kind: "design", unit: "cm", min: 59, max: 74, step: 1, defaultValue: 70 },
      { fieldId: "armholeDepth", label: "Armhole depth", kind: "design", unit: "cm", min: 12, max: 40, step: 1, defaultValue: 24 },
      { fieldId: "strapWidth", label: "Strap width (finished)", kind: "design", unit: "cm", min: 0, max: 15, step: 0.5, defaultValue: 8 },
      { fieldId: "neckDrop", label: "Neck scoop depth", kind: "design", unit: "cm", min: 0, max: 18, step: 0.5, defaultValue: 5 },
      { fieldId: "neckWidthEase", label: "Neckline width adjustment", kind: "design", unit: "cm", min: -4, max: 12, step: 0.5, defaultValue: 0 },
      { fieldId: "ease", label: "Ease", kind: "design", unit: "cm", min: 5, max: 10, step: 1, defaultValue: 10 },
    ]);
    expect(TANK_STYLES.find((style) => style.name === tankEntry.configuration.targetStyle)?.ranges)
      .toMatchObject({ ease: [5, 10], length: [59, 74] });
    expect(tankEntry.intent.construction).toContain("two body panels, scoop front, crew back");
    expect(tankEntry.intent.construction).toContain("no separate strap-width POM");
    expect(tankEntry.intent.sizeScope).toContain("not a validated N01 grade");
    expect(tankEntry.limits.join(" ")).toContain("not a sourced physical wide/narrow standard");
    expect(tankEntry.limits.join(" ")).toContain("generic Tank size run and Tech Pack");
    expect(tankEntry.limits.join(" ")).toContain("Independent B1 review passes only the stated digital-design scope.");
    for (const [fieldId, defaultValue] of Object.entries(tankEntry.configuration.measurements)) {
      expect(tankEntry.supportedControls.find((control) => control.fieldId === fieldId)?.defaultValue).toBe(defaultValue);
    }
    expect(tankEntry.supportedControls).toHaveLength(8);
    expect(starterEntryById(tankEntry.entryId)).toBe(tankEntry);
    expect(starterOriginError(starterOriginForEntry(tankEntry))).toBeNull();
    expect(starterControlError(tankEntry.entryId, "strapWidth", 8)).toBeNull();
    expect(starterControlError(tankEntry.entryId, "strapWidth", 16)).toContain("from 0 to 15");
    expect(starterControlError(tankEntry.entryId, "strapWidth", 8.2)).toContain("in steps of 0.5");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
  });

  it("defines N02 as a distinct editable higher-round Tank profile relative to N01", () => {
    expect(tankHighNeckEntry).toMatchObject({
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(tankHighNeckEntry.supportedControls).toHaveLength(8);
    expect(tankHighNeckEntry.supportedControls.find((control) => control.fieldId === "neckDrop"))
      .toEqual({ fieldId: "neckDrop", label: "Additional front neckline drop", kind: "design", unit: "cm", min: 0, max: 18, step: 0.5, defaultValue: 0 });
    expect(tankHighNeckEntry.supportedControls.find((control) => control.fieldId === "neckWidthEase"))
      .toMatchObject({ min: -4, max: 12, step: 0.5, defaultValue: 0 });
    expect(tankHighNeckEntry.intent.use).toContain("higher round front-neckline Tank draft relative to N01");
    expect(tankHighNeckEntry.intent.construction).toContain("two body panels");
    expect(tankHighNeckEntry.intent.construction).toContain("No built-up neck, collar, neckband, facing");
    expect(tankHighNeckEntry.intent.sizeScope).toContain("not a population chart or validated size-M profile");
    expect(tankHighNeckEntry.limits.join(" ")).toContain("0 cm additional front neckline drop");
    expect(tankHighNeckEntry.limits.join(" ")).toContain("5 cm higher at front center than N01's 5 cm default");
    expect(tankHighNeckEntry.limits.join(" ")).toContain("B1 technical-design review is pending");
    expect(tankEntry.configuration.measurements.neckDrop).toBe(5);
    expect(tankEntry.entryId).toBe("tank-classic-scoop-digital-v1");
    expect(starterEntryById(tankHighNeckEntry.entryId)).toBe(tankHighNeckEntry);
    expect(starterOriginError(starterOriginForEntry(tankHighNeckEntry))).toBeNull();
    expect(starterControlError(tankHighNeckEntry.entryId, "neckDrop", 0)).toBeNull();
    expect(starterControlError(tankHighNeckEntry.entryId, "neckDrop", 0.5)).toBeNull();
    expect(STARTER_REGISTRY.entries.map((candidate) => candidate.entryId).length)
      .toBe(new Set(STARTER_REGISTRY.entries.map((candidate) => candidate.entryId)).size);
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "custom-measurement")).toHaveLength(1);
  });
  it("defines N03 as an editable racerback Tank with a scoped digital back curve", () => {
    expect(tankRacerbackEntry).toMatchObject({
      entryId: TANK_RACERBACK_ENTRY_ID,
      entryRevision: "2026-10-25.1",
      recipeId: "tank",
      recipeRevision: "tank-racerback-v1",
      catalogKind: "blank",
      label: "Racerback Tank · software defaults",
      configuration: {
        targetStyle: "Classic tank",
        options: { [TANK_RACERBACK_BACK_CUT_IN_OPTION_ID]: 3 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(tankRacerbackEntry.configuration.measurements).toEqual(tankEntry.configuration.measurements);
    expect(tankRacerbackEntry.supportedControls).toHaveLength(9);
    expect(tankRacerbackEntry.supportedControls.find((control) => control.fieldId === TANK_RACERBACK_BACK_CUT_IN_OPTION_ID))
      .toMatchObject({ label: "Back armhole cut-in (digital)", kind: "option", unit: "cm", min: 0, max: 6, step: 0.5, defaultValue: 3 });
    expect(tankRacerbackEntry.intent.construction).toContain("distinct inward-cut back armhole curve");
    expect(tankRacerbackEntry.intent.sizeScope).toContain("not validated grading for N03");
    expect(tankRacerbackEntry.limits.join(" ")).toContain("software choices");
    expect(tankRacerbackEntry.limits.join(" ")).toContain("Physical validation remains not-validated");
    expect(starterEntryById(tankRacerbackEntry.entryId)).toBe(tankRacerbackEntry);
    expect(starterOriginError(starterOriginForEntry(tankRacerbackEntry))).toBeNull();
    for (const value of [0, 3, 6]) expect(starterControlError(tankRacerbackEntry.entryId, TANK_RACERBACK_BACK_CUT_IN_OPTION_ID, value)).toBeNull();
    expect(starterControlError(tankRacerbackEntry.entryId, TANK_RACERBACK_BACK_CUT_IN_OPTION_ID, -0.5)).toContain("from 0 to 6");
    expect(starterControlError(tankRacerbackEntry.entryId, TANK_RACERBACK_BACK_CUT_IN_OPTION_ID, 5.25)).toContain("in steps of 0.5");
    expect(STARTER_REGISTRY.entries.map((candidate) => candidate.entryId).length)
      .toBe(new Set(STARTER_REGISTRY.entries.map((candidate) => candidate.entryId)).size);
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
  });

  it("defines N04 as a distinct editable Square-neck Tank with an entry-only corner control", () => {
    expect(tankSquareNeckEntry).toMatchObject({
      entryId: TANK_N04_ENTRY_ID,
      entryRevision: "2026-10-25.1",
      recipeId: "tank",
      recipeRevision: "tank-square-neck-v1",
      catalogKind: "blank",
      label: "Square-neck Tank · software defaults",
      configuration: {
        targetStyle: "Classic tank",
        measurements: {
          chest: 100, shoulderWidth: 45, length: 70, armholeDepth: 24,
          strapWidth: 8, neckDrop: 5, neckWidthEase: 0, ease: 10,
        },
        options: { [TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID]: 0 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(tankSquareNeckEntry.supportedControls).toHaveLength(9);
    expect(tankSquareNeckEntry.supportedControls.find((control) => control.fieldId === TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID))
      .toMatchObject({ label: "Square-corner easing (digital)", kind: "option", unit: "cm", min: 0, max: 1.5, step: 0.5, defaultValue: 0 });
    expect(tankSquareNeckEntry.intent.construction).toContain("multi-segment square front neckline");
    expect(tankSquareNeckEntry.intent.construction).toContain("no facing or binding template");
    expect(tankSquareNeckEntry.limits.join(" ")).toContain("not sourced garment standards");
    expect(tankSquareNeckEntry.limits.join(" ")).toContain("Materials and consumption are unspecified");
    expect(tankSquareNeckEntry.limits.join(" ")).toContain("not validated grading for N04");
    expect(starterEntryById(TANK_N04_ENTRY_ID)).toBe(tankSquareNeckEntry);
    expect(starterOriginError(starterOriginForEntry(tankSquareNeckEntry))).toBeNull();
    for (const value of [0, 0.5, 1.5]) {
      expect(starterControlError(TANK_N04_ENTRY_ID, TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID, value)).toBeNull();
    }
    expect(starterControlError(TANK_N04_ENTRY_ID, TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID, -0.5)).toContain("from 0 to 1.5");
    expect(starterControlError(TANK_N04_ENTRY_ID, TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID, 1.25)).toContain("in steps of 0.5");
    expect(tankEntry.supportedControls.find((control) => control.fieldId === TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID)).toBeUndefined();
    expect(tankHighNeckEntry.supportedControls.find((control) => control.fieldId === TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID)).toBeUndefined();
    expect(tankRacerbackEntry.supportedControls.find((control) => control.fieldId === TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID)).toBeUndefined();
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "custom-measurement")).toHaveLength(1);
  });

  it("defines N05 as an N01-derived V-neck Tank with no new measurement or persisted option", () => {
    expect(tankVNeckEntry).toMatchObject({
      entryId: TANK_N05_ENTRY_ID,
      entryRevision: "2026-10-25.1",
      recipeId: "tank",
      recipeRevision: "tank-v-neck-v1",
      catalogKind: "blank",
      label: "V-neck Tank · software defaults",
      configuration: {
        targetStyle: tankEntry.configuration.targetStyle,
        measurements: tankEntry.configuration.measurements,
        options: {},
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(tankVNeckEntry.supportedControls).toEqual(
      tankEntry.supportedControls.map((control) => control.fieldId === "neckDrop"
        ? { ...control, label: "Front neckline drop" }
        : control),
    );
    expect(tankVNeckEntry.intent.construction).toContain("digital V front");
    expect(tankVNeckEntry.intent.construction).toContain("no facing or binding template");
    expect(tankVNeckEntry.limits.join(" ")).toContain("N05-specific grading");
    expect(starterEntryById(TANK_N05_ENTRY_ID)).toBe(tankVNeckEntry);
    expect(starterOriginError(starterOriginForEntry(tankVNeckEntry))).toBeNull();
    expect(tankVNeckEntry.supportedControls).toHaveLength(tankEntry.supportedControls.length);
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "custom-measurement")).toHaveLength(1);
  });

  it("defines N06 as a digital Crop tank with explicit software defaults and editable style bounds", () => {
    expect(tankCroppedEntry).toMatchObject({
      entryId: TANK_N06_ENTRY_ID,
      entryRevision: "2026-10-26.1",
      recipeId: "tank",
      recipeRevision: "tank-cropped-v1",
      catalogKind: "blank",
      label: "Cropped Tank · software defaults",
      configuration: {
        targetStyle: "Crop tank",
        measurements: { ...tankEntry.configuration.measurements, length: 53, ease: 7 },
        options: {},
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(tankCroppedEntry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ min: 40, max: 57, defaultValue: 53 });
    expect(tankCroppedEntry.supportedControls.find((control) => control.fieldId === "ease"))
      .toMatchObject({ min: 0, max: 10, defaultValue: 7 });
    expect(tankCroppedEntry.intent.fit).toContain("not physical crop landmarks");
    expect(tankCroppedEntry.limits.join(" ")).toContain("no physical crop location");
    expect(starterEntryById(TANK_N06_ENTRY_ID)).toBe(tankCroppedEntry);
    expect(starterOriginError(starterOriginForEntry(tankCroppedEntry))).toBeNull();
    expect(starterControlError(TANK_N06_ENTRY_ID, "length", 40)).toBeNull();
    expect(starterControlError(TANK_N06_ENTRY_ID, "length", 58)).toContain("from 40 to 57");
    expect(starterControlError(TANK_N06_ENTRY_ID, "ease", 0)).toBeNull();
    expect(starterControlError(TANK_N06_ENTRY_ID, "ease", 11)).toContain("from 0 to 10");
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "custom-measurement")).toHaveLength(1);
  });

  it("defines N07 as a digital Longline tank with editable software defaults and style bounds", () => {
    expect(tankLonglineEntry).toMatchObject({
      entryId: TANK_N07_ENTRY_ID,
      entryRevision: "2026-10-26.1",
      recipeId: "tank",
      recipeRevision: "tank-longline-v1",
      catalogKind: "blank",
      label: "Longline Tank · software defaults",
      configuration: {
        targetStyle: "Longline tank",
        measurements: { ...tankEntry.configuration.measurements, length: 89, ease: 10 },
        options: {},
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(tankLonglineEntry.supportedControls).toHaveLength(tankEntry.supportedControls.length);
    expect(tankLonglineEntry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ min: 78, max: 100, defaultValue: 89 });
    expect(tankLonglineEntry.supportedControls.find((control) => control.fieldId === "ease"))
      .toMatchObject({ min: 5, max: 14, defaultValue: 10 });
    expect(tankLonglineEntry.intent.fit).toContain("not physical hem placement");
    expect(tankLonglineEntry.intent.sizeScope).toContain("generic Tank size run is not validated grading for N07");
    expect(tankLonglineEntry.limits.join(" ")).toContain("no physical hem location");
    expect(starterEntryById(TANK_N07_ENTRY_ID)).toBe(tankLonglineEntry);
    expect(starterOriginError(starterOriginForEntry(tankLonglineEntry))).toBeNull();
    expect(starterControlError(TANK_N07_ENTRY_ID, "length", 78)).toBeNull();
    expect(starterControlError(TANK_N07_ENTRY_ID, "length", 100)).toBeNull();
    expect(starterControlError(TANK_N07_ENTRY_ID, "length", 77)).toContain("from 78 to 100");
    expect(starterControlError(TANK_N07_ENTRY_ID, "length", 101)).toContain("from 78 to 100");
    expect(starterControlError(TANK_N07_ENTRY_ID, "ease", 5)).toBeNull();
    expect(starterControlError(TANK_N07_ENTRY_ID, "ease", 14)).toBeNull();
    expect(starterControlError(TANK_N07_ENTRY_ID, "ease", 4)).toContain("from 5 to 14");
    expect(starterControlError(TANK_N07_ENTRY_ID, "ease", 15)).toContain("from 5 to 14");
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "custom-measurement")).toHaveLength(1);
  });

  it("defines N08 as an editable digital shelf-lined Tank with a scoped software offset", () => {
    expect(tankShelfLinedEntry).toMatchObject({
      entryId: TANK_N08_ENTRY_ID,
      entryRevision: "2026-10-26.1",
      recipeId: "tank",
      recipeRevision: "tank-shelf-lined-v1",
      catalogKind: "blank",
      label: "Shelf-lined Tank · software defaults",
      configuration: {
        targetStyle: "Classic tank",
        measurements: tankEntry.configuration.measurements,
        options: { [TANK_N08_SHELF_DROP_OPTION_ID]: 14 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    const shelfDrop = tankShelfLinedEntry.supportedControls.find((control) => control.fieldId === TANK_N08_SHELF_DROP_OPTION_ID);
    expect(shelfDrop).toMatchObject({
      label: "Shelf hem below underarm (digital)", kind: "option", min: 2, max: 15, step: 1, defaultValue: 14,
    });
    expect(tankShelfLinedEntry.intent.fit).toContain("not an underbust position");
    expect(tankShelfLinedEntry.intent.trimMaterial).toContain("Elastic material and dimensions are unspecified");
    expect(tankShelfLinedEntry.limits.join(" ")).toContain("support, fit, comfort, coverage, wear, or sewing performance");
    expect(starterEntryById(TANK_N08_ENTRY_ID)).toBe(tankShelfLinedEntry);
    expect(starterOriginError(starterOriginForEntry(tankShelfLinedEntry))).toBeNull();
    expect(starterControlError(TANK_N08_ENTRY_ID, TANK_N08_SHELF_DROP_OPTION_ID, 2)).toBeNull();
    expect(starterControlError(TANK_N08_ENTRY_ID, TANK_N08_SHELF_DROP_OPTION_ID, 15)).toBeNull();
    expect(starterControlError(TANK_N08_ENTRY_ID, TANK_N08_SHELF_DROP_OPTION_ID, 1)).toContain("from 2 to 15");
    expect(starterControlError(TANK_N08_ENTRY_ID, TANK_N08_SHELF_DROP_OPTION_ID, 14.5)).toContain("in steps of 1");
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "custom-measurement")).toHaveLength(1);
  });

  it("defines F01 as a complete editable Fitted Tee with software-only controls and limits", () => {
    expect(fittedEntry).toMatchObject({
      entryId: "fitted-tee-digital-v1", entryRevision: "2026-10-22.1",
      recipeId: "fitted", recipeRevision: "fitted-bust-dart-v1", catalogKind: "blank",
      label: "Fitted crew Tee · software defaults",
      configuration: { targetStyle: "Fitted tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28 } },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(fittedEntry.supportedControls).toHaveLength(10);
    expect(fittedEntry.supportedControls.find((control) => control.fieldId === "chestEase")).toBeUndefined();
    expect(fittedEntry.supportedControls.find((control) => control.fieldId === "bustApexHorizontal"))
      .toMatchObject({ kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 55 });
    expect(fittedEntry.supportedControls.find((control) => control.fieldId === "bustApexVertical"))
      .toMatchObject({ kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 28 });
    expect(fittedEntry.intent.construction).toContain("digital construction check");
    expect(fittedEntry.limits.join(" ")).toContain("not been independently validated for this Fitted starter");
    expect(currentStyles({ ...STANDARD_M, ...fittedEntry.configuration.measurements }, FITTED_STYLES)).toEqual(["Fitted tee"]);
    expect(starterControlError(fittedEntry.entryId, "bustApexHorizontal", 19)).toContain("from 20 to 80");
    expect(starterControlError(fittedEntry.entryId, "bustApexHorizontal", 20.5)).toContain("in steps of 1");
    expect(starterControlError(fittedEntry.entryId, "bustApexHorizontal", 20)).toBeNull();
    expect(starterOriginError(starterOriginForEntry(fittedEntry))).toBeNull();
    expect(fittedEntry.configuration.options).not.toHaveProperty("waistDartIntake");
    expect(fittedEntry.supportedControls.some((control) => control.fieldId.startsWith("waistDart"))).toBe(false);
  });

  it("defines F02 as a separate editable waist-darted Fitted Tee without changing F01's target fit", () => {
    expect(fittedWaistDartEntry).toMatchObject({
      entryId: "fitted-waist-dart-tee-digital-v1", entryRevision: "2026-10-22.1",
      recipeId: "fitted", recipeRevision: "fitted-waist-dart-v1", catalogKind: "blank",
      label: "Waist-darted fitted Tee · software defaults",
      configuration: { targetStyle: "Fitted tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28,
          waistDartWaistlineFromHps: 43, waistDartIntake: 2, waistDartLength: 10, waistDartPosition: 45 } },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(fittedWaistDartEntry.supportedControls).toHaveLength(14);
    expect(fittedWaistDartEntry.supportedControls.filter((control) => control.fieldId.startsWith("waistDart")))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ fieldId: "waistDartWaistlineFromHps", min: 30, max: 60, defaultValue: 43 }),
        expect.objectContaining({ fieldId: "waistDartIntake", min: 0.5, max: 6, defaultValue: 2 }),
        expect.objectContaining({ fieldId: "waistDartLength", min: 4, max: 18, defaultValue: 10 }),
        expect.objectContaining({ fieldId: "waistDartPosition", min: 20, max: 80, defaultValue: 45 }),
      ]));
    expect(fittedWaistDartEntry.intent.construction).toContain("internal construction marks");
    expect(fittedWaistDartEntry.intent.construction).toContain("does not simulate sewn take-up");
    expect(fittedWaistDartEntry.limits.join(" ")).toContain("not a body-waist measurement");
    expect(fittedWaistDartEntry.limits.join(" ")).toContain("B1 technical-design review is pending");
    expect(currentStyles({ ...STANDARD_M, ...fittedWaistDartEntry.configuration.measurements }, FITTED_STYLES))
      .toEqual(["Fitted tee"]);
    expect(starterControlError(fittedWaistDartEntry.entryId, "waistDartIntake", 6.5)).toContain("from 0.5 to 6");
    expect(starterControlError(fittedWaistDartEntry.entryId, "waistDartPosition", 20.5)).toContain("in steps of 1");
    expect(starterControlError(fittedWaistDartEntry.entryId, "waistDartLength", 18)).toBeNull();
    expect(starterOriginError(starterOriginForEntry(fittedWaistDartEntry))).toBeNull();
  });

  it("defines F03 as an editable princess-seam Fitted Tee with distinct digital controls and claims", () => {
    expect(fittedPrincessEntry).toMatchObject({
      entryId: "fitted-princess-tee-digital-v1", entryRevision: "2026-10-23.1",
      recipeId: "fitted", recipeRevision: "fitted-princess-seam-v1", catalogKind: "blank",
      label: "Princess-seam fitted Tee · software defaults",
      configuration: {
        targetStyle: "Fitted tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: { princessSeamShaping: 2, princessApexHorizontal: 55, princessApexVertical: 28, princessShoulderOrigin: 60 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(fittedPrincessEntry.supportedControls).toHaveLength(11);
    expect(fittedPrincessEntry.supportedControls.map((control) => control.fieldId)).not.toEqual(
      expect.arrayContaining(["dartIntake", "bustApexHorizontal", "waistDartIntake"]));
    expect(fittedPrincessEntry.supportedControls.find((control) => control.fieldId === "princessSeamShaping"))
      .toMatchObject({ kind: "option", unit: "cm", min: 0, max: 6, step: 0.5, defaultValue: 2 });
    expect(fittedPrincessEntry.supportedControls.find((control) => control.fieldId === "princessShoulderOrigin"))
      .toMatchObject({ kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 60 });
    expect(fittedPrincessEntry.intent.construction).toContain("center-front piece on fold");
    expect(fittedPrincessEntry.intent.construction).toContain("mirrored side-front pieces");
    expect(fittedPrincessEntry.limits.join(" ")).toContain("B1 technical-design review is pending");
    expect(fittedPrincessEntry.limits.join(" ")).toContain("physical-fit, comfort, wear");
    expect(starterControlError(fittedPrincessEntry.entryId, "princessSeamShaping", 6.5)).toContain("from 0 to 6");
    expect(starterControlError(fittedPrincessEntry.entryId, "princessApexHorizontal", 20.5)).toContain("in steps of 1");
    expect(starterControlError(fittedPrincessEntry.entryId, "princessShoulderOrigin", 20)).toBeNull();
    expect(starterOriginError(starterOriginForEntry(fittedPrincessEntry))).toBeNull();
  });

  it("defines F04 as a bust-darted V-neck Fitted Tee with selected-size-only band output", () => {
    expect(fittedVneckEntry).toMatchObject({
      entryId: "fitted-vneck-tee-digital-v1", entryRevision: "2026-10-23.1",
      recipeId: "fitted", recipeRevision: "fitted-v-neck-v1", catalogKind: "blank",
      label: "Fitted V-neck Tee · software defaults",
      configuration: {
        targetStyle: "Fitted tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28, teeVNeckDropCm: 5 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(fittedVneckEntry.supportedControls).toHaveLength(11);
    expect(fittedVneckEntry.supportedControls.find((control) => control.fieldId === "teeVNeckDropCm"))
      .toMatchObject({ kind: "option", unit: "cm", min: 0, max: 15, step: 0.5, defaultValue: 5 });
    expect(fittedVneckEntry.intent.construction).toContain("entry-scoped straight V neckline");
    expect(fittedVneckEntry.intent.construction).toContain("not sewn-fit or material evidence");
    expect(fittedVneckEntry.limits.join(" ")).toContain("graded V-band output is not supplied");
    expect(fittedVneckEntry.limits.join(" ")).toContain("No physical-fit, comfort, wear, material-performance");
    expect(currentStyles({ ...STANDARD_M, ...fittedVneckEntry.configuration.measurements }, FITTED_STYLES))
      .toEqual(["Fitted tee"]);
    expect(starterControlError(fittedVneckEntry.entryId, "teeVNeckDropCm", 15.5)).toContain("from 0 to 15");
    expect(starterControlError(fittedVneckEntry.entryId, "teeVNeckDropCm", 5.25)).toContain("in steps of 0.5");
    expect(starterOriginError(starterOriginForEntry(fittedVneckEntry))).toBeNull();
  });

  it("defines F05 as an entry-scoped fitted Scoop blank with selected-size band output limits", () => {
    expect(fittedScoopEntry).toMatchObject({
      entryId: "fitted-scoop-tee-digital-v1",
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(fittedScoopEntry.supportedControls).toHaveLength(11);
    expect(fittedScoopEntry.supportedControls.find((control) => control.fieldId === "teeScoopNeckDropCm"))
      .toMatchObject({ kind: "option", unit: "cm", min: 0, max: 15, step: 0.5, defaultValue: 5 });
    expect(fittedScoopEntry.intent.construction).toContain("entry-scoped rounded Scoop neckline");
    expect(fittedScoopEntry.intent.construction).toContain("not sewn-fit or material evidence");
    expect(fittedScoopEntry.limits.join(" ")).toContain("graded neckband output is not supplied");
    expect(fittedScoopEntry.limits.join(" ")).toContain("No physical-fit, comfort, wear, material-performance");
    expect(currentStyles({ ...STANDARD_M, ...fittedScoopEntry.configuration.measurements }, FITTED_STYLES))
      .toEqual(["Fitted tee"]);
    expect(starterControlError(fittedScoopEntry.entryId, "teeScoopNeckDropCm", 15.5)).toContain("from 0 to 15");
    expect(starterControlError(fittedScoopEntry.entryId, "teeScoopNeckDropCm", 5.25)).toContain("in steps of 0.5");
    expect(starterOriginError(starterOriginForEntry(fittedScoopEntry))).toBeNull();
  });

  it("defines F06 with a bounded short sleeve and entry-scoped underarm taper", () => {
    expect(fittedCapSleeveEntry).toMatchObject({
      entryId: "fitted-cap-sleeve-tee-digital-v1",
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(fittedCapSleeveEntry.supportedControls).toHaveLength(11);
    expect(fittedCapSleeveEntry.supportedControls.find((control) => control.fieldId === "sleeveLength"))
      .toMatchObject({ label: "Sleeve length below modeled cap base", min: 8, max: 10, step: 1, defaultValue: 8 });
    expect(fittedCapSleeveEntry.supportedControls.find((control) => control.fieldId === "capSleeveUnderarmTrimCm"))
      .toMatchObject({ kind: "option", min: 0, max: 1.5, step: 0.1, defaultValue: 0.6 });
    expect(fittedCapSleeveEntry.intent.construction).toContain("actual assembled armhole");
    expect(fittedCapSleeveEntry.intent.construction).toContain("separate sleeve-length POM includes cap height");
    expect(fittedCapSleeveEntry.limits.join(" ")).toContain("No physical-fit, comfort, wear");
    expect(starterControlError(fittedCapSleeveEntry.entryId, "sleeveLength", 7)).toContain("from 8 to 10");
    expect(starterControlError(fittedCapSleeveEntry.entryId, "sleeveLength", 8.5)).toContain("in steps of 1");
    expect(starterControlError(fittedCapSleeveEntry.entryId, "sleeveLength", 8)).toBeNull();
    expect(starterControlError(fittedCapSleeveEntry.entryId, "capSleeveUnderarmTrimCm", 1.6)).toContain("from 0 to 1.5");
    expect(starterControlError(fittedCapSleeveEntry.entryId, "capSleeveUnderarmTrimCm", 0.65)).toContain("in steps of 0.1");
    expect(starterControlError(fittedCapSleeveEntry.entryId, "capSleeveUnderarmTrimCm", 1.5)).toBeNull();
    expect(starterOriginError(starterOriginForEntry(fittedCapSleeveEntry))).toBeNull();
  });

  it("defines F07 as a distinct fitted three-quarter-sleeve profile with an explicit digital length guardrail", () => {
    expect(fittedThreeQuarterSleeveEntry).toMatchObject({
      entryId: "fitted-three-quarter-sleeve-tee-digital-v1",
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(fittedThreeQuarterSleeveEntry.supportedControls).toHaveLength(10);
    expect(fittedThreeQuarterSleeveEntry.supportedControls.find((control) => control.fieldId === "sleeveLength"))
      .toMatchObject({ label: "Sleeve length below modeled cap base", min: 34, max: 44, step: 1, defaultValue: 38 });
    expect(fittedThreeQuarterSleeveEntry.supportedControls.find((control) => control.fieldId === "capSleeveUnderarmTrimCm")).toBeUndefined();
    expect(fittedThreeQuarterSleeveEntry.intent.construction).toContain("actual assembled armhole");
    expect(fittedThreeQuarterSleeveEntry.intent.construction).toContain("does not guarantee an elbow-to-wrist endpoint");
    expect(fittedThreeQuarterSleeveEntry.limits.join(" ")).toContain("software choices");
    expect(fittedThreeQuarterSleeveEntry.limits.join(" ")).toContain("does not locate the wearer's elbow or wrist");
    expect(fittedThreeQuarterSleeveEntry.limits.join(" ")).toContain("No physical-fit, comfort, mobility, wear");
    expect(starterControlError(fittedThreeQuarterSleeveEntry.entryId, "sleeveLength", 33)).toContain("from 34 to 44");
    expect(starterControlError(fittedThreeQuarterSleeveEntry.entryId, "sleeveLength", 34.5)).toContain("in steps of 1");
    expect(starterControlError(fittedThreeQuarterSleeveEntry.entryId, "sleeveLength", 44)).toBeNull();
    expect(starterOriginError(starterOriginForEntry(fittedThreeQuarterSleeveEntry))).toBeNull();
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "custom-measurement")).toHaveLength(1);
  });

  it("defines F08 as a distinct cropped Fitted starter with editable software defaults", () => {
    expect(fittedCropEntry).toMatchObject({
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(fittedCropEntry.supportedControls).toHaveLength(10);
    expect(fittedCropEntry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ kind: "design", min: 40, max: 57, step: 1, defaultValue: 53 });
    expect(fittedCropEntry.supportedControls.filter((control) => control.fieldId !== "length"))
      .toEqual(fittedEntry.supportedControls.filter((control) => control.fieldId !== "length"));
    expect(fittedCropEntry.intent.fit).toContain("not validated fit targets or a physical crop landmark");
    expect(fittedCropEntry.intent.construction).toContain("digital construction check");
    expect(fittedCropEntry.limits.join(" ")).toContain("does not locate a physical crop endpoint");
    expect(fittedCropEntry.limits.join(" ")).toContain("No physical-fit, comfort, wear");
    expect(currentStyles({ ...STANDARD_M, ...fittedCropEntry.configuration.measurements }, FITTED_STYLES))
      .toEqual(["Cropped fitted tee"]);
    expect(starterControlError(fittedCropEntry.entryId, "length", 39)).toContain("from 40 to 57");
    expect(starterControlError(fittedCropEntry.entryId, "length", 58)).toContain("from 40 to 57");
    expect(starterControlError(fittedCropEntry.entryId, "length", 52.5)).toContain("in steps of 1");
    expect(starterControlError(fittedCropEntry.entryId, "length", 40)).toBeNull();
    expect(starterControlError(fittedCropEntry.entryId, "length", 57)).toBeNull();
    expect(starterOriginError(starterOriginForEntry(fittedCropEntry))).toBeNull();
  });
  it("defines T02 as a complete editable Relaxed Tee blank with a code-aligned software default", () => {
    expect(relaxedEntry).toMatchObject({
      entryId: "tee-relaxed-digital-v1",
      entryRevision: "2026-10-20.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      catalogKind: "blank",
      configuration: {
        targetStyle: "Relaxed tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 13 },
        options: {},
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(relaxedEntry.label).toBe("Tee Relaxed · software defaults");
    expect(relaxedEntry.intent.fit).toContain("13 cm ease is a software choice");
    expect(relaxedEntry.intent.sizeScope).toContain("not a population chart or validated size-M profile");
    expect(relaxedEntry.limits.join(" ")).toContain("13 cm ease is a product choice");
    expect(relaxedEntry.limits.join(" ")).toContain("not a fit, fabric, or wearer recommendation");
    expect(relaxedEntry.supportedControls).toHaveLength(7);
    for (const [fieldId, defaultValue] of Object.entries(relaxedEntry.configuration.measurements)) {
      expect(relaxedEntry.supportedControls.find((control) => control.fieldId === fieldId)?.defaultValue).toBe(defaultValue);
    }
    expect(relaxedEntry.supportedControls.find((control) => control.fieldId === "ease"))
      .toMatchObject({ kind: "design", min: 13, max: 18, step: 1, defaultValue: 13 });
    expect(relaxedEntry.supportedControls.find((control) => control.fieldId === "chestEase")).toBeUndefined();
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "custom-measurement")).toHaveLength(1);
  });

  it("defines T03 as a complete editable Boxy Crop Tee profile without adding drop-shoulder construction", () => {
    expect(boxyCropEntry).toMatchObject({
      entryId: "tee-boxy-crop-digital-v1",
      entryRevision: "2026-10-20.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      catalogKind: "blank",
      label: "Tee Boxy Crop · software defaults",
      configuration: {
        targetStyle: "Boxy crop",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 54, armholeDepth: 24, sleeveLength: 22, ease: 17 },
        options: {},
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(currentStyles({ ...STANDARD_M, ...boxyCropEntry.configuration.measurements }, TEE_STYLES)).toEqual(["Boxy crop"]);
    expect(boxyCropEntry.supportedControls).toHaveLength(7);
    for (const [fieldId, defaultValue] of Object.entries(boxyCropEntry.configuration.measurements)) {
      expect(boxyCropEntry.supportedControls.find((control) => control.fieldId === fieldId)?.defaultValue).toBe(defaultValue);
    }
    expect(boxyCropEntry.supportedControls.find((control) => control.fieldId === "ease"))
      .toMatchObject({ kind: "design", min: 13, max: 30, step: 1, defaultValue: 17 });
    expect(boxyCropEntry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ kind: "design", min: 40, max: 57, step: 1, defaultValue: 54 });
    expect(boxyCropEntry.supportedControls.find((control) => control.fieldId === "chestEase")).toBeUndefined();
    expect(boxyCropEntry.intent.construction).toContain("standard shoulder/sleeve attachment");
    expect(boxyCropEntry.intent.construction).toContain("drop-shoulder geometry is not implemented");
    expect(boxyCropEntry.intent.fit).toContain("not validated fit targets");
    expect(boxyCropEntry.limits.join(" ")).toContain("17 cm ease and 54 cm length are product choices");
    expect(boxyCropEntry.limits.join(" ")).toContain("No physical-fit, comfort, wear, material-performance");
    expect(starterControlError(boxyCropEntry.entryId, "ease", 12)).toContain("from 13 to 30");
    expect(starterControlError(boxyCropEntry.entryId, "ease", 31)).toContain("from 13 to 30");
    expect(starterControlError(boxyCropEntry.entryId, "length", 39)).toContain("from 40 to 57");
    expect(starterControlError(boxyCropEntry.entryId, "length", 58)).toContain("from 40 to 57");
    expect(starterControlError(boxyCropEntry.entryId, "ease", 18)).toBeNull();
    expect(starterControlError(boxyCropEntry.entryId, "length", 55)).toBeNull();
  });

  it("defines T04 as a complete cropped crew Tee using existing style and geometry contracts", () => {
    expect(cropEntry).toMatchObject({
      entryId: "tee-cropped-digital-v1",
      entryRevision: "2026-10-20.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      catalogKind: "blank",
      label: "Tee Crop · software defaults",
      configuration: {
        targetStyle: "Crop tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 53, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: {},
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(currentStyles({ ...STANDARD_M, ...cropEntry.configuration.measurements }, TEE_STYLES)).toEqual(["Crop tee"]);
    expect(cropEntry.supportedControls).toHaveLength(7);
    for (const [fieldId, defaultValue] of Object.entries(cropEntry.configuration.measurements)) {
      expect(cropEntry.supportedControls.find((control) => control.fieldId === fieldId)?.defaultValue).toBe(defaultValue);
    }
    expect(cropEntry.supportedControls.find((control) => control.fieldId === "ease"))
      .toMatchObject({ kind: "design", min: 0, max: 12, step: 1, defaultValue: 7 });
    expect(cropEntry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ kind: "design", min: 40, max: 57, step: 1, defaultValue: 53 });
    expect(cropEntry.supportedControls.find((control) => control.fieldId === "chestEase")).toBeUndefined();
    expect(cropEntry.intent.fit).toContain("7 cm ease and 53 cm length are software choices");
    expect(cropEntry.intent.construction).toContain("existing Tee draft logic and pattern topology");
    expect(cropEntry.intent.sizeScope).toContain("not a population chart or validated size-M profile");
    expect(cropEntry.limits.join(" ")).toContain("The 7 cm ease and 53 cm length are product choices");
    expect(cropEntry.limits.join(" ")).toContain("not sewn measurements or physical-fit evidence");
    expect(cropEntry.limits.join(" ")).toContain("No physical-fit, comfort, wear, material-performance");
    expect(starterControlError(cropEntry.entryId, "ease", -1)).toContain("from 0 to 12");
    expect(starterControlError(cropEntry.entryId, "ease", 13)).toContain("from 0 to 12");
    expect(starterControlError(cropEntry.entryId, "length", 39)).toContain("from 40 to 57");
    expect(starterControlError(cropEntry.entryId, "length", 58)).toContain("from 40 to 57");
    expect(starterControlError(cropEntry.entryId, "ease", 8)).toBeNull();
    expect(starterControlError(cropEntry.entryId, "length", 51)).toBeNull();
  });

  it("defines T05 as a complete Longline crew Tee profile inside existing style bounds", () => {
    expect(longlineEntry).toMatchObject({
      entryId: "tee-longline-digital-v1",
      entryRevision: "2026-10-21.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      catalogKind: "blank",
      label: "Tee Longline · software defaults",
      configuration: {
        targetStyle: "Longline tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 80, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: {},
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(currentStyles({ ...STANDARD_M, ...longlineEntry.configuration.measurements }, TEE_STYLES))
      .toEqual(["Longline tee"]);
    expect(starterEntryById("tee-longline-digital-v1")).toBe(longlineEntry);
    expect(longlineEntry.supportedControls).toHaveLength(7);
    for (const [fieldId, defaultValue] of Object.entries(longlineEntry.configuration.measurements)) {
      expect(longlineEntry.supportedControls.find((control) => control.fieldId === fieldId)?.defaultValue).toBe(defaultValue);
    }
    expect(longlineEntry.supportedControls.find((control) => control.fieldId === "ease"))
      .toMatchObject({ kind: "design", min: 7, max: 18, step: 1, defaultValue: 7 });
    expect(longlineEntry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ kind: "design", min: 78, max: 100, step: 1, defaultValue: 80 });
    expect(longlineEntry.supportedControls.find((control) => control.fieldId === "chestEase")).toBeUndefined();
    expect(longlineEntry.intent.fit).toContain("7 cm ease and 80 cm length are software choices");
    expect(longlineEntry.intent.construction).toContain("existing Tee draft logic and pattern topology");
    expect(longlineEntry.intent.sizeScope).toContain("not a population chart or validated size-M profile");
    expect(longlineEntry.intent.sizeScope).toContain("maps modeled length to HPS-to-hem");
    expect(longlineEntry.intent.sizeScope).toContain("generic Tee recipe references, not validated tolerances for this starter");
    expect(longlineEntry.limits.join(" ")).toContain("The 7 cm ease and 80 cm length are product choices");
    expect(longlineEntry.limits.join(" ")).toContain("not sewn measurements or physical-fit evidence");
    expect(longlineEntry.limits.join(" ")).toContain("No physical-fit, comfort, wear, material-performance");
    expect(starterControlError(longlineEntry.entryId, "ease", 6)).toContain("from 7 to 18");
    expect(starterControlError(longlineEntry.entryId, "ease", 19)).toContain("from 7 to 18");
    expect(starterControlError(longlineEntry.entryId, "length", 77)).toContain("from 78 to 100");
    expect(starterControlError(longlineEntry.entryId, "length", 101)).toContain("from 78 to 100");
    expect(starterControlError(longlineEntry.entryId, "ease", 18)).toBeNull();
    expect(starterControlError(longlineEntry.entryId, "length", 100)).toBeNull();
  });

  it("defines T06 as an explicitly incomplete digital V-neck candidate", () => {
    expect(vNeckEntry).toMatchObject({
      entryId: "tee-vneck-digital-v1",
      entryRevision: "2026-10-21.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      catalogKind: "blank",
      label: "Tee V-neck · software defaults",
      configuration: {
        targetStyle: "Classic tee",
        measurements: { chest: 100, shoulderWidth: 45, length: 70, ease: 7 },
        options: { chestEase: 7, teeVNeckDropCm: 5 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(vNeckEntry.supportedControls.find((control) => control.fieldId === "teeVNeckDropCm"))
      .toMatchObject({ kind: "option", min: 0, max: 15, step: 0.5, defaultValue: 5 });
    expect(vNeckEntry.intent.construction).toContain("V-neck finish and band construction are unresolved");
    expect(vNeckEntry.limits.join(" ")).toContain("outside the 56 digitally complete count");
    expect(starterEntryById(vNeckEntry.entryId)).toBe(vNeckEntry);
    expect(starterControlError(vNeckEntry.entryId, "teeVNeckDropCm", -0.5)).toContain("from 0 to 15");
    expect(starterControlError(vNeckEntry.entryId, "teeVNeckDropCm", 15.5)).toContain("from 0 to 15");
    expect(starterControlError(vNeckEntry.entryId, "teeVNeckDropCm", 5.25)).toContain("in steps of 0.5");
    expect(starterControlError(vNeckEntry.entryId, "teeVNeckDropCm", 7.5)).toBeNull();
  });

  it("defines T07 as an editable Scoop Tee with a bounded software default and separate claim gates", () => {
    expect(scoopEntry).toMatchObject({
      entryId: "tee-scoop-digital-v1",
      entryRevision: "2026-10-21.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      catalogKind: "blank",
      label: "Tee Scoop-neck · software defaults",
      configuration: {
        targetStyle: "Classic tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: { chestEase: 7, teeScoopNeckDropCm: 5 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(scoopEntry.supportedControls).toHaveLength(9);
    expect(scoopEntry.supportedControls.find((control) => control.fieldId === "teeScoopNeckDropCm"))
      .toMatchObject({ kind: "option", min: 0, max: 15, step: 0.5, defaultValue: 5 });
    expect(scoopEntry.intent.fit).toContain("5 cm added front depth");
    expect(scoopEntry.intent.fit).toContain("not validated fit targets");
    expect(scoopEntry.intent.construction).toContain("provisional rectangle derived from the active neckline seamline");
    expect(scoopEntry.limits.join(" ")).toContain("fabric stretch/recovery and physical construction have not been validated");
    expect(scoopEntry.limits.join(" ")).toContain("No physical-fit, comfort, wear, material-performance");
    expect(starterControlError(scoopEntry.entryId, "teeScoopNeckDropCm", -0.5)).toContain("from 0 to 15");
    expect(starterControlError(scoopEntry.entryId, "teeScoopNeckDropCm", 15.5)).toContain("from 0 to 15");
    expect(starterControlError(scoopEntry.entryId, "teeScoopNeckDropCm", 5.25)).toContain("in steps of 0.5");
    expect(starterControlError(scoopEntry.entryId, "teeScoopNeckDropCm", 7.5)).toBeNull();
    expect(starterEntryById(scoopEntry.entryId)).toBe(scoopEntry);
  });

  it("defines T08 as a crew-neck Raglan Tee construction variant with separate digital and physical gates", () => {
    expect(raglanEntry).toMatchObject({
      entryId: "tee-raglan-digital-v1",
      entryRevision: "2026-10-22.1",
      recipeId: "tee",
      recipeRevision: "raglan-tee-v1",
      teeConstruction: "raglan",
      catalogKind: "blank",
      label: "Tee Raglan · software defaults",
      configuration: {
        targetStyle: "Classic tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: { chestEase: 7 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(raglanEntry.intent.construction).toContain("distinct digital Raglan body and sleeve topology");
    expect(raglanEntry.limits.join(" ")).toContain("generic Tee grade rule is reused as a software starting point");
    expect(raglanEntry.limits.join(" ")).toContain("No physical-fit, comfort, wear");
    expect(starterOriginError(starterOriginForEntry(raglanEntry))).toBeNull();
    expect(starterControlError(raglanEntry.entryId, "length", 70)).toBeNull();
  });

  it("creates and strictly validates an order-independent persisted origin snapshot", () => {
    expect(validOrigin).toEqual({
      entryId: entry.entryId,
      entryRevision: entry.entryRevision,
      recipeId: entry.recipeId,
      recipeRevision: entry.recipeRevision,
      configurationSnapshot: { targetStyle: "Classic tee", measurements: { ease: 7 }, options: { chestEase: 7 } },
    });
    expect(validOrigin.configurationSnapshot).not.toBe(entry.configuration);
    expect(starterOriginError(undefined)).toBeNull();
    expect(starterOriginError(null)).toBeNull();
    expect(starterOriginError(validOrigin)).toBeNull();
    expect(starterOriginError({ ...validOrigin, entryRevision: "2026-10-19.1" })).toBeNull();
    expect(starterOriginError({ ...validOrigin, entryRevision: "2026-10-19.2" })).toBeNull();
    expect(starterOriginError({
      configurationSnapshot: { options: { chestEase: 7 }, measurements: { ease: 7 }, targetStyle: "Classic tee" },
      recipeRevision: entry.recipeRevision,
      recipeId: entry.recipeId,
      entryRevision: entry.entryRevision,
      entryId: entry.entryId,
    })).toBeNull();
  });

  it("creates and validates a T04 origin snapshot for the exact cropped Tee defaults", () => {
    const origin = starterOriginForEntry(cropEntry);
    expect(origin).toEqual({
      entryId: "tee-cropped-digital-v1",
      entryRevision: "2026-10-20.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      configurationSnapshot: {
        targetStyle: "Crop tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 53, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: {},
      },
    });
    expect(starterOriginError(origin)).toBeNull();
    expect(starterOriginError({
      ...origin,
      configurationSnapshot: {
        ...origin.configurationSnapshot,
        measurements: { ...origin.configurationSnapshot.measurements, length: 51 },
      },
    })).toContain("revision is unavailable");
  });

  it("strictly validates the complete T01 default snapshot without making edits part of its origin", () => {
    const origin = starterOriginForEntry(blankEntry);
    expect(origin.configurationSnapshot).toEqual({
      targetStyle: "Classic tee",
      measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
      options: { chestEase: 7 },
    });
    expect(starterOriginError(origin)).toBeNull();
    expect(starterOriginError({ ...origin, configurationSnapshot: {
      targetStyle: "Classic tee",
      measurements: { ...origin.configurationSnapshot.measurements, chest: 101 },
      options: { chestEase: 7 },
    } })).toContain("revision is unavailable");
    expect(starterOriginError({ ...origin, configurationSnapshot: {
      targetStyle: "Classic tee",
      measurements: { ...origin.configurationSnapshot.measurements, extra: 1 },
      options: { chestEase: 7 },
    } })).toContain("revision is unavailable");
    expect(starterOriginError({ ...origin, configurationSnapshot: {
      targetStyle: "Classic tee",
      measurements: { ...origin.configurationSnapshot.measurements },
      options: null,
    } })).toContain("revision is unavailable");
    expect(starterOriginError({ ...origin, configurationSnapshot: {
      targetStyle: "Classic tee",
      measurements: { ...origin.configurationSnapshot.measurements },
      options: { chestEase: 8 },
    } })).toContain("revision is unavailable");
  });

  it("creates and strictly validates the T02 origin snapshot without a Classic chest-ease option", () => {
    const origin = starterOriginForEntry(relaxedEntry);
    expect(origin.configurationSnapshot).toEqual({
      targetStyle: "Relaxed tee",
      measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 13 },
      options: {},
    });
    expect(starterOriginError(origin)).toBeNull();
    expect(starterOriginError({ ...origin, configurationSnapshot: {
      targetStyle: "Relaxed tee",
      measurements: { ...origin.configurationSnapshot.measurements, ease: 12 },
      options: {},
    } })).toContain("revision is unavailable");
    expect(starterOriginError({ ...origin, configurationSnapshot: {
      targetStyle: "Relaxed tee",
      measurements: { ...origin.configurationSnapshot.measurements },
      options: { chestEase: 7 },
    } })).toContain("revision is unavailable");
  });

  it("creates and strictly validates the T03 origin snapshot separately from edited values", () => {
    const origin = starterOriginForEntry(boxyCropEntry);
    expect(origin.configurationSnapshot).toEqual({
      targetStyle: "Boxy crop",
      measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 54, armholeDepth: 24, sleeveLength: 22, ease: 17 },
      options: {},
    });
    expect(starterOriginError(origin)).toBeNull();
    expect(starterOriginError({ ...origin, configurationSnapshot: {
      ...origin.configurationSnapshot,
      measurements: { ...origin.configurationSnapshot.measurements, length: 55 },
    } })).toContain("revision is unavailable");
  });

  it("rejects malformed, unknown, stale, and changed snapshots with specific outcomes", () => {
    for (const malformed of [42, [], { ...validOrigin, unexpected: true }]) {
      expect(starterOriginError(malformed)).toBe("Saved starter origin is malformed.");
    }
    expect(starterOriginError({ entryId: entry.entryId, entryRevision: entry.entryRevision, recipeId: entry.recipeId,
      recipeRevision: entry.recipeRevision, unexpected: validOrigin.configurationSnapshot })).toBe("Saved starter origin is malformed.");
    expect(starterOriginError({ ...validOrigin, entryId: " " })).toBe("Saved starter origin has no entry ID.");
    expect(starterOriginError({ ...validOrigin, entryId: "missing-entry" }))
      .toContain("saved starter entry is unavailable");
    for (const changed of [
      { ...validOrigin, entryRevision: "old" },
      { ...validOrigin, recipeId: "fitted" },
      { ...validOrigin, recipeRevision: "old" },
      { ...validOrigin, configurationSnapshot: null },
      { ...validOrigin, configurationSnapshot: { targetStyle: "Classic tee" } },
      { ...validOrigin, configurationSnapshot: { ...validOrigin.configurationSnapshot, targetStyle: "Fitted tee" } },
      { ...validOrigin, configurationSnapshot: { ...validOrigin.configurationSnapshot, measurements: null } },
      { ...validOrigin, configurationSnapshot: { ...validOrigin.configurationSnapshot, measurements: { ease: 7, extra: 1 } } },
      { ...validOrigin, configurationSnapshot: { ...validOrigin.configurationSnapshot, measurements: { other: 7 } } },
      { ...validOrigin, configurationSnapshot: { ...validOrigin.configurationSnapshot, measurements: { ease: 8 } } },
      { ...validOrigin, configurationSnapshot: { ...validOrigin.configurationSnapshot, options: null } },
      { ...validOrigin, configurationSnapshot: { ...validOrigin.configurationSnapshot, options: { chestEase: 7, extra: 1 } } },
      { ...validOrigin, configurationSnapshot: { ...validOrigin.configurationSnapshot, options: { other: 7 } } },
      { ...validOrigin, configurationSnapshot: { ...validOrigin.configurationSnapshot, options: { chestEase: 8 } } },
    ]) {
      expect(starterOriginError(changed)).toContain("revision is unavailable");
    }
  });

  it("validates candidate-specific editable control bounds without clamping", () => {
    expect(starterControlError(null, "length", 80)).toBeNull();
    expect(starterControlError("missing-entry", "length", 70)).toContain("no longer available");
    expect(starterControlError(entry.entryId, "unsupported", 12)).toBeNull();
    expect(starterControlError(entry.entryId, "length", Number.NaN)).toContain("enter a number from 59 to 74");
    expect(starterControlError(entry.entryId, "length", 58)).toContain("from 59 to 74");
    expect(starterControlError(entry.entryId, "length", 75)).toContain("from 59 to 74");
    expect(starterControlError(entry.entryId, "length", 70)).toBeNull();
    expect(starterControlError(entry.entryId, "chestEase", 7.25)).toContain("in steps of 0.5");
    expect(starterControlError(entry.entryId, "ease", 7.5)).toContain("in steps of 1");
    expect(starterControlError(blankEntry.entryId, "chest", 59)).toContain("from 60 to 160");
    expect(starterControlError(blankEntry.entryId, "chest", 102)).toBeNull();
    expect(starterControlError(blankEntry.entryId, "shoulderWidth", 45.05)).toContain("in steps of 0.1");
    expect(starterControlError(blankEntry.entryId, "chestEase", 6.5)).toContain("from 7 to 12");
    expect(starterControlError(relaxedEntry.entryId, "ease", 12)).toContain("from 13 to 18");
    expect(starterControlError(relaxedEntry.entryId, "ease", 13)).toBeNull();
    expect(starterControlError(relaxedEntry.entryId, "ease", 18)).toBeNull();
    expect(starterControlError(relaxedEntry.entryId, "ease", 19)).toContain("from 13 to 18");
  });
});

describe("R08 Cargo trouser starter registry", () => {
  it("registers the editable digital pocket profile under its stable Trouser identity", () => {
    const classic = starterEntryById(TROUSER_CLASSIC_STRAIGHT_ENTRY_ID)!;
    expect(trouserCargoEntry).toMatchObject({
      entryId: TROUSER_CARGO_ENTRY_ID,
      entryRevision: "2026-11-19.1",
      recipeId: "trouser",
      recipeRevision: "trouser-cargo-digital-v1",
      catalogKind: "blank",
      label: "Cargo trouser · software defaults",
      configuration: {
        targetStyle: "Classic straight trouser",
        options: {
          ...DEFAULT_TROUSER_OPTIONS,
          cargoPocketWidthCm: 18, cargoPocketHeightCm: 20, cargoPleatIntakeCm: 4,
          cargoFlapDepthCm: 5, cargoPocketVerticalOffsetCm: 0,
        },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(trouserCargoEntry.configuration.measurements).toEqual(classic.configuration.measurements);
    expect(trouserCargoEntry.supportedControls.map((control) => control.fieldId)).toEqual([
      ...classic.supportedControls.map((control) => control.fieldId),
      ...TROUSER_OPTION_DEFINITIONS.filter((option) => option.appliesToStarterEntryId === TROUSER_CARGO_ENTRY_ID)
        .map((option) => option.id),
    ]);
    expect(trouserCargoEntry.intent.trimMaterial).toContain("placement reference");
    expect(trouserCargoEntry.limits.join(" ")).toContain("No sewn sample");
    expect(starterOriginError(starterOriginForEntry(trouserCargoEntry))).toBeNull();
    expect(starterControlError(TROUSER_CARGO_ENTRY_ID, "cargoPocketWidthCm", 18)).toBeNull();
    expect(starterControlError(TROUSER_CARGO_ENTRY_ID, "cargoPocketWidthCm", 18.25)).toContain("in steps of 0.5");
  });
});

describe("W01 Classic button-front Shirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find(
    (candidate) => candidate.entryId === WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_ENTRY_ID,
  )!;

  it("registers a complete woven-shirt blank with explicit software defaults", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_ENTRY_ID,
      entryRevision: "2026-11-02.1",
      recipeId: "woven-shirt",
      recipeRevision: "woven-shirt-classic-button-front-v1",
      catalogKind: "blank",
      label: "Classic button-front Shirt · software defaults",
      configuration: {
        targetStyle: "Classic woven shirt",
        measurements: {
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
        },
        options: DEFAULT_WOVEN_SHIRT_OPTIONS,
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      ...WOVEN_SHIRT_FIELDS,
      ...WOVEN_SHIRT_OPTION_DEFINITIONS.filter((option) => option.appliesToStyle === undefined
        && option.appliesToStarterEntryId === undefined).map((option) => option.id),
    ]);
    expect(entry.intent.fit).toContain("not sourced physical standards or validated fit targets");
    expect(entry.limits.join(" ")).toContain("not sewn measurements, validated W01 grading");
  });

  it("keeps W01 controls aligned with recipe definitions and profile ranges", () => {
    const classicStyle = WOVEN_SHIRT_STYLES.find((style) => style.name === entry.configuration.targetStyle)!;
    expect(classicStyle.ranges).toMatchObject({ ease: [10, 16], length: [62, 78] });

    for (const fieldId of WOVEN_SHIRT_FIELDS) {
      const control = entry.supportedControls.find((candidate) => candidate.fieldId === fieldId)!;
      const field = FIELDS.find((candidate) => candidate.id === fieldId)!;
      expect(control.defaultValue).toBe(entry.configuration.measurements[fieldId]);
      expect(control.kind).toBe(fieldId === "ease" || fieldId === "length" ? "design" : "measurement");
      expect(control.unit).toBe("cm");
      expect(control.min).toBe(fieldId === "ease" ? 10 : fieldId === "length" ? 62 : field.min);
      expect(control.max).toBe(fieldId === "ease" ? 16 : fieldId === "length" ? 78 : field.max);
      expect(control.step).toBe(field.step);
    }
    for (const option of WOVEN_SHIRT_OPTION_DEFINITIONS.filter((candidate) => candidate.appliesToStyle === undefined
      && candidate.appliesToStarterEntryId === undefined)) {
      const control = entry.supportedControls.find((candidate) => candidate.fieldId === option.id)!;
      expect(control).toMatchObject({
        label: option.label,
        kind: "option",
        unit: option.unit === "buttons" ? "buttons" : "cm",
        min: option.min,
        max: option.max,
        step: option.step,
        defaultValue: DEFAULT_WOVEN_SHIRT_OPTIONS[option.id as keyof typeof DEFAULT_WOVEN_SHIRT_OPTIONS],
      });
    }
  });

  it("round-trips the exact origin and rejects out-of-profile values without clamping", () => {
    const origin = starterOriginForEntry(entry);
    expect(starterOriginError(origin)).toBeNull();
    expect(origin.configurationSnapshot).toEqual(entry.configuration);
    expect(starterControlError(entry.entryId, "ease", 9)).toContain("from 10 to 16");
    expect(starterControlError(entry.entryId, "ease", 13)).toBeNull();
    expect(starterControlError(entry.entryId, "length", 79)).toContain("from 62 to 78");
    expect(starterControlError(entry.entryId, "length", 70)).toBeNull();
    expect(starterControlError(entry.entryId, "buttonCount", 5)).toContain("from 6 to 7");
    expect(starterControlError(entry.entryId, "buttonCount", 7)).toBeNull();
  });
});

describe("W02 Relaxed button-front Shirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find(
    (candidate) => candidate.entryId === WOVEN_SHIRT_RELAXED_BUTTON_FRONT_ENTRY_ID,
  )!;

  it("registers a complete relaxed woven-shirt blank with explicit software defaults", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: WOVEN_SHIRT_RELAXED_BUTTON_FRONT_ENTRY_ID,
      entryRevision: "2026-11-02.1",
      recipeId: "woven-shirt",
      recipeRevision: "woven-shirt-relaxed-button-front-v1",
      catalogKind: "blank",
      label: "Relaxed button-front Shirt · software defaults",
      configuration: {
        targetStyle: "Relaxed woven shirt",
        measurements: {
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
        },
        options: DEFAULT_WOVEN_SHIRT_OPTIONS,
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      ...WOVEN_SHIRT_FIELDS,
      ...WOVEN_SHIRT_OPTION_DEFINITIONS.filter((option) => option.appliesToStyle === undefined
        && option.appliesToStarterEntryId === undefined).map((option) => option.id),
    ]);
    expect(entry.intent.fit).toContain("not sourced physical standards or validated fit targets");
    expect(entry.limits.join(" ")).toContain("not sewn measurements, validated W02 grading");
  });

  it("keeps W02 controls aligned with recipe definitions and profile ranges", () => {
    const relaxedStyle = WOVEN_SHIRT_STYLES.find((style) => style.name === entry.configuration.targetStyle)!;
    expect(relaxedStyle.ranges).toMatchObject({ ease: [17, 24], length: [62, 82] });

    for (const fieldId of WOVEN_SHIRT_FIELDS) {
      const control = entry.supportedControls.find((candidate) => candidate.fieldId === fieldId)!;
      const field = FIELDS.find((candidate) => candidate.id === fieldId)!;
      expect(control.defaultValue).toBe(entry.configuration.measurements[fieldId]);
      expect(control.kind).toBe(fieldId === "ease" || fieldId === "length" ? "design" : "measurement");
      expect(control.unit).toBe("cm");
      expect(control.min).toBe(fieldId === "ease" ? 17 : fieldId === "length" ? 62 : field.min);
      expect(control.max).toBe(fieldId === "ease" ? 24 : fieldId === "length" ? 82 : field.max);
      expect(control.step).toBe(field.step);
    }
    for (const option of WOVEN_SHIRT_OPTION_DEFINITIONS.filter((candidate) => candidate.appliesToStyle === undefined
      && candidate.appliesToStarterEntryId === undefined)) {
      const control = entry.supportedControls.find((candidate) => candidate.fieldId === option.id)!;
      expect(control).toMatchObject({
        label: option.label,
        kind: "option",
        unit: option.unit === "buttons" ? "buttons" : "cm",
        min: option.min,
        max: option.max,
        step: option.step,
        defaultValue: DEFAULT_WOVEN_SHIRT_OPTIONS[option.id as keyof typeof DEFAULT_WOVEN_SHIRT_OPTIONS],
      });
    }
  });

  it("round-trips the exact origin and rejects out-of-profile values without clamping", () => {
    const origin = starterOriginForEntry(entry);
    expect(starterOriginError(origin)).toBeNull();
    expect(origin.configurationSnapshot).toEqual(entry.configuration);
    expect(starterControlError(entry.entryId, "ease", 16)).toContain("from 17 to 24");
    expect(starterControlError(entry.entryId, "ease", 17)).toBeNull();
    expect(starterControlError(entry.entryId, "ease", 24)).toBeNull();
    expect(starterControlError(entry.entryId, "ease", 25)).toContain("from 17 to 24");
    expect(starterControlError(entry.entryId, "length", 61)).toContain("from 62 to 82");
    expect(starterControlError(entry.entryId, "length", 82)).toBeNull();
    expect(starterControlError(entry.entryId, "length", 83)).toContain("from 62 to 82");
    expect(starterControlError(entry.entryId, "buttonCount", 5)).toContain("from 6 to 7");
    expect(starterControlError(entry.entryId, "buttonCount", 7)).toBeNull();
  });
});

describe("W03 Oversized loose-drop Woven Shirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_ENTRY_ID)!;

  it("registers a separate editable digital profile with the selected software defaults", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_ENTRY_ID,
      entryRevision: "2026-11-02.1",
      recipeId: "woven-shirt",
      recipeRevision: "woven-shirt-oversized-loose-drop-v1",
      catalogKind: "blank",
      configuration: {
        targetStyle: "Oversized loose-drop woven shirt",
        measurements: { length: 70, ease: 28 },
        options: { shoulderExtension: 4, shoulderDrop: 3 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      ...WOVEN_SHIRT_FIELDS,
      ...WOVEN_SHIRT_OPTION_DEFINITIONS
        .filter((option) => option.appliesToStarterEntryId === undefined
          && (option.appliesToStyle === undefined || option.appliesToStyle === "Oversized loose-drop woven shirt"))
        .map((option) => option.id),
    ]);
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
    const style = WOVEN_SHIRT_STYLES.find((candidate) => candidate.name === entry.configuration.targetStyle)!;
    expect(style.ranges).toMatchObject({ ease: [25, 32], length: [62, 82] });
    expect(currentStyles({ ...STANDARD_M, ease: 28, length: 70 }, WOVEN_SHIRT_STYLES))
      .toEqual(["Oversized loose-drop woven shirt"]);
    for (const entryId of [WOVEN_SHIRT_CLASSIC_BUTTON_FRONT_ENTRY_ID, WOVEN_SHIRT_RELAXED_BUTTON_FRONT_ENTRY_ID]) {
      const existing = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === entryId)!;
      expect(existing.configuration.options).not.toHaveProperty("shoulderExtension");
      expect(existing.configuration.options).not.toHaveProperty("shoulderDrop");
      expect(existing.supportedControls.some((control) => control.fieldId === "shoulderExtension")).toBe(false);
      expect(existing.supportedControls.some((control) => control.fieldId === "shoulderDrop")).toBe(false);
    }
  });

  it("exposes bounded controls and preserves step errors without changing values", () => {
    expect(entry.supportedControls.find((control) => control.fieldId === "shoulderExtension"))
      .toMatchObject({ label: "Shoulder extension", kind: "option", unit: "cm", min: 2, max: 8, step: 0.5, defaultValue: 4 });
    expect(entry.supportedControls.find((control) => control.fieldId === "shoulderDrop"))
      .toMatchObject({ label: "Shoulder drop", kind: "option", unit: "cm", min: 1, max: 4, step: 0.5, defaultValue: 3 });
    expect(starterControlError(entry.entryId, "shoulderExtension", 1)).toContain("from 2 to 8");
    expect(starterControlError(entry.entryId, "shoulderExtension", 2.25)).toContain("in steps of 0.5");
    expect(starterControlError(entry.entryId, "shoulderExtension", 4)).toBeNull();
    expect(starterControlError(entry.entryId, "shoulderDrop", 4.5)).toContain("from 1 to 4");
    expect(starterControlError(entry.entryId, "shoulderDrop", 3.5)).toBeNull();
  });
});

describe("W04 Cropped Boxy Woven Shirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID)!;

  it("registers W04 as a separate editable digital starter with the contracted software defaults", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID,
      entryRevision: "2026-11-03.1",
      recipeId: "woven-shirt",
      recipeRevision: "woven-shirt-cropped-boxy-v1",
      catalogKind: "blank",
      configuration: {
        targetStyle: "Cropped boxy woven shirt",
        measurements: { length: 54, ease: 24 },
        options: { buttonCount: 6, buttonSpacing: 6, boxySideProfile: 100 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.intent.fit).toContain("These are editable software defaults");
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      ...WOVEN_SHIRT_FIELDS,
      ...WOVEN_SHIRT_OPTION_DEFINITIONS.filter((option) =>
        option.appliesToStarterEntryId === undefined
          && (option.appliesToStyle === undefined || option.appliesToStyle === "Cropped boxy woven shirt"))
        .map((option) => option.id),
    ]);
    expect(entry.supportedControls.find((control) => control.fieldId === "boxySideProfile"))
      .toMatchObject({ label: "Boxy side profile", kind: "option", unit: "%", min: 0, max: 100, step: 10, defaultValue: 100 });
    expect(entry.supportedControls.find((control) => control.fieldId === "buttonCount"))
      .toMatchObject({ defaultValue: 6 });
    expect(entry.supportedControls.find((control) => control.fieldId === "buttonSpacing"))
      .toMatchObject({ defaultValue: 6 });
    expect(entry.supportedControls.some((control) => control.fieldId === "shoulderExtension")).toBe(false);
    expect(entry.supportedControls.some((control) => control.fieldId === "shoulderDrop")).toBe(false);
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
    const style = WOVEN_SHIRT_STYLES.find((candidate) => candidate.name === entry.configuration.targetStyle)!;
    expect(style.ranges).toMatchObject({ ease: [10, 24], length: [45, 60] });
    expect(currentStyles({ ...STANDARD_M, ease: 24, length: 54 }, WOVEN_SHIRT_STYLES))
      .toContain("Cropped boxy woven shirt");
  });

  it("keeps W04 profile inputs raw and explains range and increment corrections", () => {
    expect(starterControlError(entry.entryId, "boxySideProfile", -10)).toContain("from 0 to 100");
    expect(starterControlError(entry.entryId, "boxySideProfile", 55)).toContain("in steps of 10");
    expect(starterControlError(entry.entryId, "boxySideProfile", 50)).toBeNull();
  });
});

describe("W05 Tunic / Longline Woven Shirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === WOVEN_SHIRT_TUNIC_LONGLINE_ENTRY_ID)!;

  it("registers one distinct longline digital starter with bounded controls and truthful limits", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: WOVEN_SHIRT_TUNIC_LONGLINE_ENTRY_ID,
      entryRevision: "2026-11-03.1",
      recipeId: "woven-shirt",
      recipeRevision: "woven-shirt-tunic-longline-v1",
      catalogKind: "blank",
      label: "Tunic / Longline Woven Shirt · software defaults",
      configuration: {
        targetStyle: "Longline woven shirt",
        measurements: { length: 90, ease: 18 },
        options: { sideVentDepth: 3, hemTurn: 1 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.intent.fit).toContain("software defaults");
    expect(entry.intent.sizeScope).toContain("not a validated W05 grade");
    expect(entry.limits.join(" ")).toContain("not sourced physical standards");
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      ...WOVEN_SHIRT_FIELDS,
      ...WOVEN_SHIRT_OPTION_DEFINITIONS.filter((option) => option.appliesToStyle === undefined
        && option.appliesToStarterEntryId === undefined)
        .map((option) => option.id),
    ]);
    expect(entry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ kind: "design", unit: "cm", min: 82, max: 100, defaultValue: 90 });
    expect(entry.supportedControls.find((control) => control.fieldId === "ease"))
      .toMatchObject({ kind: "design", unit: "cm", min: 10, max: 24, defaultValue: 18 });
    expect(entry.supportedControls.find((control) => control.fieldId === "sideVentDepth"))
      .toMatchObject({ kind: "option", unit: "cm", min: 0, max: 8, step: 0.5, defaultValue: 3 });
    expect(entry.supportedControls.find((control) => control.fieldId === "hemTurn"))
      .toMatchObject({ kind: "option", unit: "cm", min: 0.7, max: 2, step: 0.1, defaultValue: 1 });
    expect(entry.supportedControls.some((control) => control.fieldId === "shoulderExtension")).toBe(false);
    expect(entry.supportedControls.some((control) => control.fieldId === "boxySideProfile")).toBe(false);
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
    const style = WOVEN_SHIRT_STYLES.find((candidate) => candidate.name === entry.configuration.targetStyle)!;
    expect(style.ranges).toMatchObject({ ease: [10, 24], length: [82, 100] });
    expect(currentStyles({ ...STANDARD_M, ease: 18, length: 90 }, WOVEN_SHIRT_STYLES))
      .toEqual(["Longline woven shirt"]);
  });

  it("reports out-of-range and step errors for the existing longline controls", () => {
    expect(starterControlError(entry.entryId, "length", 101)).toContain("from 82 to 100");
    expect(starterControlError(entry.entryId, "ease", 9)).toContain("from 10 to 24");
    expect(starterControlError(entry.entryId, "sideVentDepth", 8.5)).toContain("from 0 to 8");
    expect(starterControlError(entry.entryId, "sideVentDepth", 4.25)).toContain("in steps of 0.5");
    expect(starterControlError(entry.entryId, "hemTurn", 1.05)).toContain("in steps of 0.1");
    expect(starterControlError(entry.entryId, "sideVentDepth", 4.5)).toBeNull();
  });
});

describe("W06 Camp-collar Woven Shirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID)!;

  it("registers the standless digital profile with W02 defaults and a dedicated collar-depth control", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID,
      entryRevision: "2026-11-03.1",
      recipeId: "woven-shirt",
      recipeRevision: "woven-shirt-camp-collar-v1",
      catalogKind: "blank",
      label: "Camp-collar Woven Shirt · software defaults",
      configuration: {
        targetStyle: "Relaxed woven shirt",
        measurements: { length: 72, ease: 21 },
        options: { campCollarDepth: 6 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.intent.construction).toContain("join directly to the front/back-yoke neckline");
    expect(entry.intent.construction).toContain("separate button plackets");
    expect(entry.intent.construction).toContain("no collar stand");
    expect(entry.intent.sizeScope).toContain("not a validated W06 grade");
    expect(entry.limits.join(" ")).toContain("not sourced physical standards");
    expect(entry.supportedControls.some((control) => control.fieldId === "standHeight")).toBe(false);
    expect(entry.supportedControls.some((control) => control.fieldId === "collarLeafDepth")).toBe(false);
    expect(entry.supportedControls.find((control) => control.fieldId === "campCollarDepth"))
      .toMatchObject({ kind: "option", unit: "cm", min: 4, max: 8, step: 0.5, defaultValue: 6 });
    expect(entry.supportedControls.find((control) => control.fieldId === "length"))
      .toMatchObject({ kind: "design", unit: "cm", defaultValue: 72 });
    expect(entry.supportedControls.find((control) => control.fieldId === "ease"))
      .toMatchObject({ kind: "design", unit: "cm", defaultValue: 21 });
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
    expect(currentStyles({ ...STANDARD_M, ease: 21, length: 72 }, WOVEN_SHIRT_STYLES))
      .toContain("Relaxed woven shirt");
  });

  it("retains W06 depth errors and permits only the contracted half-centimeter steps", () => {
    expect(starterControlError(entry.entryId, "campCollarDepth", 3.5)).toContain("from 4 to 8");
    expect(starterControlError(entry.entryId, "campCollarDepth", 8.5)).toContain("from 4 to 8");
    expect(starterControlError(entry.entryId, "campCollarDepth", 6.25)).toContain("in steps of 0.5");
    expect(starterControlError(entry.entryId, "campCollarDepth", 4)).toBeNull();
    expect(starterControlError(entry.entryId, "campCollarDepth", 8)).toBeNull();
  });
});

describe("W07 Band-collar Woven Shirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID)!;

  it("registers a distinct W02-based two-band digital profile and scoped height control", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID,
      entryRevision: "2026-11-04.1",
      recipeId: "woven-shirt",
      recipeRevision: "woven-shirt-band-collar-v1",
      catalogKind: "blank",
      label: "Band-collar Woven Shirt · software defaults",
      configuration: {
        targetStyle: "Relaxed woven shirt",
        measurements: { length: 72, ease: 21 },
        options: { bandCollarHeight: 2.5 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.intent.construction).toContain("Outer and inner collar-band layers");
    expect(entry.intent.construction).toContain("meet at the center-front opening");
    expect(entry.intent.construction).toContain("no separate pointed collar leaf");
    expect(entry.intent.sizeScope).toContain("not a validated W07 grade");
    expect(entry.limits.join(" ")).toContain("not sewn measurements");
    expect(entry.supportedControls.some((control) => control.fieldId === "standHeight")).toBe(false);
    expect(entry.supportedControls.some((control) => control.fieldId === "collarLeafDepth")).toBe(false);
    expect(entry.supportedControls.some((control) => control.fieldId === "campCollarDepth")).toBe(false);
    expect(entry.supportedControls.find((control) => control.fieldId === "bandCollarHeight"))
      .toMatchObject({ kind: "option", unit: "cm", min: 1.5, max: 3.5, step: 0.5, defaultValue: 2.5 });
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });

  it("retains W07 range and step errors while allowing both band-height bounds", () => {
    expect(starterControlError(entry.entryId, "bandCollarHeight", 1)).toContain("from 1.5 to 3.5");
    expect(starterControlError(entry.entryId, "bandCollarHeight", 4)).toContain("from 1.5 to 3.5");
    expect(starterControlError(entry.entryId, "bandCollarHeight", 2.25)).toContain("in steps of 0.5");
    expect(starterControlError(entry.entryId, "bandCollarHeight", 1.5)).toBeNull();
    expect(starterControlError(entry.entryId, "bandCollarHeight", 3.5)).toBeNull();
  });
});

describe("W08 Darted blouse starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID)!;

  it("registers a distinct W02-based digital blank with only three additional dart controls", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID,
      entryRevision: "2026-11-08.1",
      recipeId: "woven-shirt",
      recipeRevision: "woven-shirt-darted-blouse-v1",
      catalogKind: "blank",
      label: "Darted blouse · software defaults",
      configuration: {
        targetStyle: "Relaxed woven shirt",
        measurements: { length: 72, ease: 21 },
        options: {
          bustDartIntakeCm: 4,
          bustDartTargetAcrossFrontPercent: 55,
          bustDartTargetFromUnderarmToHemPercent: 28,
        },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId).slice(-3)).toEqual([
      "bustDartIntakeCm",
      "bustDartTargetAcrossFrontPercent",
      "bustDartTargetFromUnderarmToHemPercent",
    ]);
    expect(entry.supportedControls.slice(-3)).toMatchObject([
      { kind: "option", unit: "cm", min: 0.5, max: 8, step: 0.5, defaultValue: 4 },
      { kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 55 },
      { kind: "option", unit: "%", min: 20, max: 80, step: 1, defaultValue: 28 },
    ]);
    expect(entry.intent.fit).toContain("not physical standards");
    expect(entry.limits.join(" ")).toContain("not sewn measurements");
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
    expect(STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === WOVEN_SHIRT_RELAXED_BUTTON_FRONT_ENTRY_ID)
      ?.configuration.options).not.toHaveProperty("bustDartIntakeCm");
  });

  it("retains unsupported ranges and increments while accepting all contracted dart-control bounds", () => {
    expect(starterControlError(entry.entryId, "bustDartIntakeCm", 0)).toContain("from 0.5 to 8");
    expect(starterControlError(entry.entryId, "bustDartIntakeCm", 4.25)).toContain("in steps of 0.5");
    expect(starterControlError(entry.entryId, "bustDartIntakeCm", 0.5)).toBeNull();
    expect(starterControlError(entry.entryId, "bustDartIntakeCm", 8)).toBeNull();
    expect(starterControlError(entry.entryId, "bustDartTargetAcrossFrontPercent", 19)).toContain("from 20 to 80");
    expect(starterControlError(entry.entryId, "bustDartTargetAcrossFrontPercent", 55.5)).toContain("in steps of 1");
    expect(starterControlError(entry.entryId, "bustDartTargetAcrossFrontPercent", 20)).toBeNull();
    expect(starterControlError(entry.entryId, "bustDartTargetAcrossFrontPercent", 80)).toBeNull();
    expect(starterControlError(entry.entryId, "bustDartTargetFromUnderarmToHemPercent", 81)).toContain("from 20 to 80");
    expect(starterControlError(entry.entryId, "bustDartTargetFromUnderarmToHemPercent", 28.5)).toContain("in steps of 1");
    expect(starterControlError(entry.entryId, "bustDartTargetFromUnderarmToHemPercent", 20)).toBeNull();
    expect(starterControlError(entry.entryId, "bustDartTargetFromUnderarmToHemPercent", 80)).toBeNull();
  });
});

describe("K01 A-line-like skirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === SKIRT_A_LINE_ENTRY_ID)!;

  it("registers K01 as the next digital blank with the contracted software defaults", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      "waist", "hip", "hipDepth", "length", "ease", SKIRT_A_LINE_HEM_SWEEP_OPTION_ID,
    ]);
    expect(entry.supportedControls[entry.supportedControls.length - 1]).toMatchObject({
      label: "Additional hem sweep (whole garment)", kind: "option", unit: "cm",
      min: 4, max: 24, step: 1, defaultValue: 12,
    });
    expect(entry.intent.fit).toContain("not physical standards");
    expect(entry.limits.join(" ")).toContain("does not demonstrate literal dart transfer");
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });

  it("keeps the hem-sweep bounds and whole-centimeter step actionable", () => {
    expect(starterControlError(entry.entryId, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, 3)).toContain("from 4 to 24");
    expect(starterControlError(entry.entryId, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, 25)).toContain("from 4 to 24");
    expect(starterControlError(entry.entryId, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, 12.5)).toContain("in steps of 1");
    expect(starterControlError(entry.entryId, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, 4)).toBeNull();
    expect(starterControlError(entry.entryId, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, 24)).toBeNull();
  });
});
describe("K02 Pencil-like skirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === SKIRT_PENCIL_ENTRY_ID)!;

  it("registers K02 with distinct identity, isolated option and software-only defaults", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      "waist", "hip", "hipDepth", "length", "ease", SKIRT_PENCIL_HEM_TAPER_OPTION_ID,
    ]);
    expect(entry.supportedControls[entry.supportedControls.length - 1]).toMatchObject({
      label: "Hem taper (whole garment)", kind: "option", unit: "cm",
      min: 4, max: 12, step: 1, defaultValue: 8,
    });
    expect(entry.intent.fit).toContain("no conventional pencil block");
    expect(entry.limits.join(" ")).toContain("does not demonstrate walking performance");
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });

  it("keeps the taper range and whole-centimeter step actionable", () => {
    expect(starterControlError(entry.entryId, SKIRT_PENCIL_HEM_TAPER_OPTION_ID, 3)).toContain("from 4 to 12");
    expect(starterControlError(entry.entryId, SKIRT_PENCIL_HEM_TAPER_OPTION_ID, 13)).toContain("from 4 to 12");
    expect(starterControlError(entry.entryId, SKIRT_PENCIL_HEM_TAPER_OPTION_ID, 8.5)).toContain("in steps of 1");
    expect(starterControlError(entry.entryId, SKIRT_PENCIL_HEM_TAPER_OPTION_ID, 4)).toBeNull();
    expect(starterControlError(entry.entryId, SKIRT_PENCIL_HEM_TAPER_OPTION_ID, 12)).toBeNull();
    expect(starterControlError(SKIRT_A_LINE_ENTRY_ID, SKIRT_PENCIL_HEM_TAPER_OPTION_ID, 8)).toBeNull();
  });
});

describe("K03 gathered pull-on skirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === SKIRT_GATHERED_ENTRY_ID)!;

  it("registers K03 as a distinct digital blank with scoped gathered-waist settings", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      "waist", "hip", "hipDepth", "length", "ease", SKIRT_GATHER_RATIO_OPTION_ID, SKIRT_CASING_DEPTH_OPTION_ID,
    ]);
    expect(entry.supportedControls[0]!.label).toBe("Waist (gathered-to reference)");
    expect(entry.intent.construction).toContain("no separate waistband or zipper");
    expect(entry.limits.join(" ")).toContain("do not establish a universal gathering ratio");
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });

  it("keeps ratio and casing depth bounds, increments and entry scope actionable", () => {
    expect(starterControlError(entry.entryId, SKIRT_GATHER_RATIO_OPTION_ID, 1)).toContain("from 1.25 to 2");
    expect(starterControlError(entry.entryId, SKIRT_GATHER_RATIO_OPTION_ID, 1.4)).toContain("in steps of 0.25");
    expect(starterControlError(entry.entryId, SKIRT_GATHER_RATIO_OPTION_ID, 1.25)).toBeNull();
    expect(starterControlError(entry.entryId, SKIRT_GATHER_RATIO_OPTION_ID, 2)).toBeNull();
    expect(starterControlError(entry.entryId, SKIRT_CASING_DEPTH_OPTION_ID, 1)).toContain("from 2 to 5");
    expect(starterControlError(entry.entryId, SKIRT_CASING_DEPTH_OPTION_ID, 4.25)).toContain("in steps of 0.5");
    expect(starterControlError(entry.entryId, SKIRT_CASING_DEPTH_OPTION_ID, 2)).toBeNull();
    expect(starterControlError(entry.entryId, SKIRT_CASING_DEPTH_OPTION_ID, 5)).toBeNull();
    expect(starterControlError(SKIRT_PENCIL_ENTRY_ID, SKIRT_GATHER_RATIO_OPTION_ID, 1.5)).toBeNull();
  });
});

describe("K04 box-pleat guide skirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === SKIRT_BOX_PLEAT_ENTRY_ID)!;

  it("registers K04 with only digital guide defaults and explicit claim limits", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      "waist", "hip", "hipDepth", "length", "ease", SKIRT_BOX_PLEAT_COUNT_OPTION_ID, SKIRT_BOX_PLEAT_SPACING_OPTION_ID,
    ]);
    expect(entry.intent.construction).toContain("do not add cut fullness");
    expect(entry.intent.construction).toContain("side-zipper");
    expect(entry.limits.join(" ")).toContain("not a sewing-ready construction method");
    expect(entry.limits.join(" ")).toContain("physical fit, comfort, wear or production readiness");
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });

  it("accepts only the registered guide counts and half-centimetre spacing", () => {
    for (const value of [4, 8, 12]) expect(starterControlError(entry.entryId, SKIRT_BOX_PLEAT_COUNT_OPTION_ID, value)).toBeNull();
    expect(starterControlError(entry.entryId, SKIRT_BOX_PLEAT_COUNT_OPTION_ID, 6)).toContain("choose 4, 8 or 12 groups");
    expect(starterControlError(entry.entryId, SKIRT_BOX_PLEAT_SPACING_OPTION_ID, 0.5)).toContain("from 1 to 4");
    expect(starterControlError(entry.entryId, SKIRT_BOX_PLEAT_SPACING_OPTION_ID, 2.25)).toContain("in steps of 0.5");
    expect(starterControlError(entry.entryId, SKIRT_BOX_PLEAT_SPACING_OPTION_ID, 1)).toBeNull();
    expect(starterControlError(entry.entryId, SKIRT_BOX_PLEAT_SPACING_OPTION_ID, 4)).toBeNull();
    expect(starterControlError(SKIRT_GATHERED_ENTRY_ID, SKIRT_BOX_PLEAT_COUNT_OPTION_ID, 4)).toBeNull();
  });
});

describe("K05 tiered gathered skirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === SKIRT_TIERED_ENTRY_ID)!;

  it("registers the contracted identity, three-tier defaults, controls and digital-only limits", () => {
    expect(entry).toMatchObject({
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      "waist", "hip", "hipDepth", "length", "ease", SKIRT_TIER_COUNT_OPTION_ID, SKIRT_TIER_GATHER_RATIO_OPTION_ID,
    ]);
    expect(entry.intent.construction).toContain("separate cut edge gathered");
    expect(entry.limits.join(" ")).toContain("not fabric consumption");
    expect(entry.limits.join(" ")).toContain("No sewn sample, physical fit, comfort, wear or sewing performance");
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });

  it("accepts only two-to-four total tiers and the 1.25/1.50 gathered software ratios", () => {
    for (const value of [2, 3, 4]) expect(starterControlError(entry.entryId, SKIRT_TIER_COUNT_OPTION_ID, value)).toBeNull();
    expect(starterControlError(entry.entryId, SKIRT_TIER_COUNT_OPTION_ID, 1)).toContain("from 2 to 4");
    expect(starterControlError(entry.entryId, SKIRT_TIER_COUNT_OPTION_ID, 2.5)).toContain("from 2 to 4 tiers");
    expect(starterControlError(entry.entryId, SKIRT_TIER_GATHER_RATIO_OPTION_ID, 1.25)).toBeNull();
    expect(starterControlError(entry.entryId, SKIRT_TIER_GATHER_RATIO_OPTION_ID, 1.5)).toBeNull();
    expect(starterControlError(entry.entryId, SKIRT_TIER_GATHER_RATIO_OPTION_ID, 1.4)).toContain("in steps of 0.25");
    expect(starterControlError(SKIRT_BOX_PLEAT_ENTRY_ID, SKIRT_TIER_COUNT_OPTION_ID, 3)).toBeNull();
  });
});

describe("K06 front-overlap Wrap skirt starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === SKIRT_WRAP_ENTRY_ID)!;

  it("registers the bounded, digital-only K06 profile and exact editable defaults", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(entry).toMatchObject({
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      "waist", "hip", "hipDepth", "length", "ease", SKIRT_WRAP_OVERLAP_OPTION_ID, SKIRT_WRAP_FACING_WIDTH_OPTION_ID,
    ]);
    expect(entry.intent.construction).toContain("separate open front overlap and underlap panels");
    expect(entry.intent.construction).toContain("side-zipper path");
    expect(entry.limits.join(" ")).toContain("not physical pattern or seam-finishing standards");
    expect(entry.limits.join(" ")).toContain("No sewn sample, physical fit");
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });

  it("accepts only the supported overlap and facing increments while retaining no invalid value", () => {
    for (const value of [10, 15, 20, 25, 30, 35, 40]) {
      expect(starterControlError(entry.entryId, SKIRT_WRAP_OVERLAP_OPTION_ID, value)).toBeNull();
    }
    expect(starterControlError(entry.entryId, SKIRT_WRAP_OVERLAP_OPTION_ID, 12)).toContain("in steps of 5");
    for (const value of [3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8]) {
      expect(starterControlError(entry.entryId, SKIRT_WRAP_FACING_WIDTH_OPTION_ID, value)).toBeNull();
    }
    expect(starterControlError(entry.entryId, SKIRT_WRAP_FACING_WIDTH_OPTION_ID, 5.25)).toContain("in steps of 0.5");
    expect(starterControlError(SKIRT_TIERED_ENTRY_ID, SKIRT_WRAP_OVERLAP_OPTION_ID, 20)).toBeNull();
  });
});

describe("K07 Circle skirt starter registry", () => {
  const entry = starterEntryById(SKIRT_CIRCLE_ENTRY_ID)!;

  it("registers the two-panel digital profile with only its active controls", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(entry).toMatchObject({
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId)).toEqual([
      "waist", "length", "ease", SKIRT_CIRCLE_FULLNESS_OPTION_ID,
    ]);
    expect(starterMeasurementFields(entry.entryId, ["waist", "hip", "hipDepth", "length", "ease"]))
      .toEqual(["waist", "length", "ease"]);
    expect(starterMeasurementFields(null, ["waist", "hip", "hipDepth", "length", "ease"]))
      .toEqual(["waist", "hip", "hipDepth", "length", "ease"]);
    expect(entry.limits.join(" ")).toContain("do not drive this Circle draft");
    expect(entry.limits.join(" ")).toContain("No sewn sample, physical fit");
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });

  it("accepts only the four documented software fullness settings", () => {
    for (const value of [25, 50, 75, 100]) {
      expect(starterControlError(entry.entryId, SKIRT_CIRCLE_FULLNESS_OPTION_ID, value)).toBeNull();
    }
    expect(starterControlError(entry.entryId, SKIRT_CIRCLE_FULLNESS_OPTION_ID, 24)).toContain("from 25 to 100");
    expect(starterControlError(entry.entryId, SKIRT_CIRCLE_FULLNESS_OPTION_ID, 125)).toContain("from 25 to 100");
    expect(starterControlError(entry.entryId, SKIRT_CIRCLE_FULLNESS_OPTION_ID, 62.5)).toContain("in steps of 25");
    expect(starterControlError(SKIRT_WRAP_ENTRY_ID, SKIRT_CIRCLE_FULLNESS_OPTION_ID, 100)).toBeNull();
  });
});

describe("K08 Bias-cut skirt registry", () => {
  it("registers a distinct editable 45-degree digital profile with only the approved controls", () => {
    const biasEntry = starterEntryById(SKIRT_BIAS_CUT_ENTRY_ID)!;
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(biasEntry).toMatchObject({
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
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(biasEntry.supportedControls.map((control) => control.fieldId))
      .toEqual(["waist", "hip", "length", "ease"]);
    expect(starterMeasurementFields(SKIRT_BIAS_CUT_ENTRY_ID, FIELDS.map((field) => field.id)))
      .toEqual(["waist", "hip", "length", "ease"]);
    expect(biasEntry.intent.construction).toContain("45° to the CF/CB reference");
    expect(biasEntry.intent.construction).toContain("parallel to fabric selvage");
    expect(biasEntry.intent.construction).toContain("cutting layout are not modeled");
    expect(biasEntry.limits.join(" ")).toContain("material response, nap/print direction and cutting layout are not modeled");
    expect(biasEntry.limits.join(" ")).toContain("generic Skirt size run and grading are not validated for K08");
    expect(starterOriginError(starterOriginForEntry(biasEntry))).toBeNull();
    for (const [field, value] of [["waist", 50], ["hip", 150], ["length", 100], ["ease", -30]] as const) {
      expect(starterControlError(SKIRT_BIAS_CUT_ENTRY_ID, field, value)).toBeNull();
    }
    expect(starterEntryById("unknown-k08-entry")).toBeNull();
  });
});

describe("R01 Classic straight trouser starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) =>
    candidate.entryId === TROUSER_CLASSIC_STRAIGHT_ENTRY_ID)!;

  it("defines the contracted profile, keeps all current controls, and changes only its digital ease profile", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: TROUSER_CLASSIC_STRAIGHT_ENTRY_ID,
      entryRevision: "2026-11-16.1",
      recipeId: "trouser",
      recipeRevision: "trouser-classic-straight-v1",
      catalogKind: "blank",
      label: "Classic straight trouser",
      configuration: {
        targetStyle: "Classic straight trouser",
        measurements: {
          waist: 84, hip: 100, hipDepth: 20, crotchDepth: 27,
          thigh: 58, knee: 40, inseam: 78, ease: 7,
        },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.configuration.options).toEqual(DEFAULT_TROUSER_OPTIONS);
    expect(entry.supportedControls).toHaveLength(19);
    expect(entry.supportedControls.map((control) => control.fieldId))
      .toEqual([...TROUSER_FIELDS, ...TROUSER_SHARED_OPTION_DEFINITIONS.map((option) => option.id)]);
    expect(entry.supportedControls.find((control) => control.fieldId === "pocketAngle")?.unit).toBe("°");
    expect(starterMeasurementFields(entry.entryId, TROUSER_FIELDS)).toEqual(TROUSER_FIELDS);
    expect(currentStyles({ ...STANDARD_M, ...entry.configuration.measurements }, trouserStylesForEntry(entry.entryId), entry.configuration.options))
      .toEqual(["Classic straight trouser"]);

    const profile = { ...STANDARD_M, ...entry.configuration.measurements };
    const genericMetrics = lowerBodyUpperMetrics(
      STANDARD_M, DEFAULT_TROUSER_OPTIONS, STANDARD_M.thigh + DEFAULT_TROUSER_OPTIONS.thighEase,
    );
    const profileMetrics = lowerBodyUpperMetrics(
      profile, DEFAULT_TROUSER_OPTIONS, profile.thigh + DEFAULT_TROUSER_OPTIONS.thighEase,
    );
    expect(genericMetrics).toMatchObject({ finishedWaist: 94, finishedSeat: 110 });
    expect(profileMetrics).toMatchObject({ finishedWaist: 91, finishedSeat: 107 });

    for (const control of entry.supportedControls) {
      expect(control.defaultValue).not.toBeNull();
      if (control.defaultValue !== null) {
        expect(starterControlError(entry.entryId, control.fieldId, control.defaultValue)).toBeNull();
      }
    }
    expect(entry.intent.construction).toContain("No additional tailoring construction is implied or modeled");
    expect(entry.limits.join(" ")).toContain("not sourced body measurements or fit standards");
    expect(starterEntryById(entry.entryId)).toBe(entry);
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });
});

describe("R02 Wide-leg trouser starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) =>
    candidate.entryId === TROUSER_WIDE_LEG_ENTRY_ID)!;

  it("defines a uniquely matched digital profile with all existing measurements and options editable", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: TROUSER_WIDE_LEG_ENTRY_ID,
      entryRevision: "2026-11-16.2",
      recipeId: "trouser",
      recipeRevision: "trouser-wide-leg-v1",
      catalogKind: "blank",
      label: "Wide-leg trouser",
      configuration: {
        targetStyle: "Wide-leg trouser",
        measurements: {
          waist: 84, hip: 100, hipDepth: 20, crotchDepth: 27,
          thigh: 58, knee: 40, inseam: 78, ease: 10,
        },
        options: { ...DEFAULT_TROUSER_OPTIONS, thighEase: 12, kneeEase: 12, legOpening: 52 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId))
      .toEqual([...TROUSER_FIELDS, ...TROUSER_SHARED_OPTION_DEFINITIONS.map((option) => option.id)]);
    expect(entry.supportedControls).toHaveLength(19);
    expect(currentStyles(
      { ...STANDARD_M, ...entry.configuration.measurements },
      trouserStylesForEntry(entry.entryId),
      entry.configuration.options,
    )).toEqual(["Wide-leg trouser"]);
    expect(trouserMetrics(
      { ...STANDARD_M, ...entry.configuration.measurements },
      entry.configuration.options,
    )).toMatchObject({ finishedThigh: 70, finishedKnee: 52 });
    expect(entry.configuration.options?.legOpening).toBe(52);
    for (const control of entry.supportedControls) {
      expect(control.defaultValue).not.toBeNull();
      if (control.defaultValue !== null) {
        expect(starterControlError(entry.entryId, control.fieldId, control.defaultValue)).toBeNull();
      }
    }
    expect(entry.intent.construction).toContain("existing Trouser recipe");
    expect(entry.limits.join(" ")).toContain("not sourced construction standards");
    expect(starterEntryById(entry.entryId)).toBe(entry);
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });
});

describe("R03 Tapered trouser starter registry", () => {
  const entry = STARTER_REGISTRY.entries.find((candidate) =>
    candidate.entryId === TROUSER_TAPERED_ENTRY_ID)!;

  it("defines the contracted digital profile with editable controls and explicit physical limits", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(entry).toMatchObject({
      entryId: TROUSER_TAPERED_ENTRY_ID,
      entryRevision: "2026-11-16.3",
      recipeId: "trouser",
      recipeRevision: "trouser-tapered-v1",
      catalogKind: "blank",
      label: "Tapered trouser",
      configuration: {
        targetStyle: "Tapered trouser",
        measurements: {
          waist: 84, hip: 100, hipDepth: 20, crotchDepth: 27,
          thigh: 58, knee: 40, inseam: 78, ease: 7,
        },
        options: { ...DEFAULT_TROUSER_OPTIONS, legOpening: 36 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(entry.supportedControls.map((control) => control.fieldId))
      .toEqual([...TROUSER_FIELDS, ...TROUSER_SHARED_OPTION_DEFINITIONS.map((option) => option.id)]);
    expect(entry.supportedControls).toHaveLength(19);
    expect(entry.supportedControls.find((control) => control.fieldId === "legOpening")?.defaultValue).toBe(36);
    expect(currentStyles(
      { ...STANDARD_M, ...entry.configuration.measurements },
      trouserStylesForEntry(entry.entryId),
      entry.configuration.options,
    )).toEqual(["Tapered trouser"]);
    expect(trouserMetrics(
      { ...STANDARD_M, ...entry.configuration.measurements },
      entry.configuration.options,
    )).toMatchObject({ finishedThigh: 66, finishedKnee: 45 });
    expect(entry.intent.fit).toContain("foot clearance");
    expect(entry.limits.join(" ")).toContain("no instep measurement exists");
    expect(entry.supportedControls.some((control) => control.fieldId.startsWith("__"))).toBe(false);
    for (const control of entry.supportedControls) {
      expect(control.defaultValue).not.toBeNull();
      if (control.defaultValue !== null) {
        expect(starterControlError(entry.entryId, control.fieldId, control.defaultValue)).toBeNull();
      }
    }
    expect(starterEntryById(entry.entryId)).toBe(entry);
    expect(starterOriginError(starterOriginForEntry(entry))).toBeNull();
  });
});

describe("R04 Barrel-leg trouser starter registry", () => {
  it("adds an identity-scoped editable curve control without changing shared Trouser controls", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(trouserBarrelLegEntry).toMatchObject({
      entryId: TROUSER_BARREL_LEG_ENTRY_ID,
      entryRevision: "2026-11-16.4",
      recipeId: "trouser",
      recipeRevision: "trouser-barrel-leg-v1",
      catalogKind: "blank",
      label: "Barrel-leg trouser",
      configuration: {
        targetStyle: "Barrel-leg trouser",
        measurements: {
          waist: 84, hip: 100, hipDepth: 20, crotchDepth: 27,
          thigh: 58, knee: 40, inseam: 78, ease: 7,
        },
        options: { ...DEFAULT_TROUSER_OPTIONS, legOpening: 38, barrelBowCm: 2 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(trouserBarrelLegEntry.supportedControls.map((control) => control.fieldId))
      .toEqual([...TROUSER_FIELDS, ...TROUSER_SHARED_OPTION_DEFINITIONS.map((option) => option.id), "barrelBowCm"]);
    expect(trouserBarrelLegEntry.supportedControls).toHaveLength(20);
    expect(trouserBarrelLegEntry.supportedControls.find((control) => control.fieldId === "barrelBowCm"))
      .toMatchObject({ label: "Barrel-leg curve", min: 0.5, max: 4, step: 0.5, defaultValue: 2 });
    expect(DEFAULT_TROUSER_OPTIONS).not.toHaveProperty("barrelBowCm");
    expect(TROUSER_BARREL_BOW_OPTION.appliesToStarterEntryId).toBe(TROUSER_BARREL_LEG_ENTRY_ID);
    expect(TROUSER_BARREL_BOW_OPTION.preserveInvalidWhenRestored).toBe(true);
    expect(currentStyles(
      { ...STANDARD_M, ...trouserBarrelLegEntry.configuration.measurements },
      trouserStylesForEntry(TROUSER_BARREL_LEG_ENTRY_ID),
      trouserBarrelLegEntry.configuration.options,
    )).toEqual(["Classic straight trouser", "Barrel-leg trouser"]);
    expect(trouserBarrelLegEntry.supportedControls.some((control) => control.fieldId.startsWith("__"))).toBe(false);
    expect(trouserBarrelLegEntry.intent.construction).toContain("four panels");
    expect(trouserBarrelLegEntry.limits.join(" ")).toContain("not sourced standards or fit targets");
    expect(trouserBarrelLegEntry.limits.join(" ")).toContain("No sewn sample");
    expect(starterEntryById(TROUSER_BARREL_LEG_ENTRY_ID)).toBe(trouserBarrelLegEntry);
    expect(starterOriginError(starterOriginForEntry(trouserBarrelLegEntry))).toBeNull();
    expect(starterControlError(TROUSER_BARREL_LEG_ENTRY_ID, "barrelBowCm", 2)).toBeNull();
    expect(starterControlError(TROUSER_BARREL_LEG_ENTRY_ID, "barrelBowCm", 4.5)).toContain("from 0.5 to 4");
    expect(STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TROUSER_CLASSIC_STRAIGHT_ENTRY_ID)
      ?.supportedControls.some((control) => control.fieldId === "barrelBowCm")).toBe(false);
  });
});

describe("R05 Bootcut trouser starter registry", () => {
  it("registers the contracted profile without adding controls or persisting its private route", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(trouserBootcutEntry).toMatchObject({
      entryId: TROUSER_BOOTCUT_ENTRY_ID,
      entryRevision: "2026-11-17.1",
      recipeId: "trouser",
      recipeRevision: "trouser-bootcut-v1",
      catalogKind: "blank",
      label: "Bootcut trouser · software defaults",
      configuration: {
        targetStyle: "Bootcut trouser",
        options: { ...DEFAULT_TROUSER_OPTIONS, legOpening: 52 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(trouserBootcutEntry.configuration.measurements).toEqual(
      STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TROUSER_CLASSIC_STRAIGHT_ENTRY_ID)
        ?.configuration.measurements,
    );
    expect(trouserBootcutEntry.supportedControls.map((control) => control.fieldId)).toEqual(
      STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TROUSER_CLASSIC_STRAIGHT_ENTRY_ID)
        ?.supportedControls.map((control) => control.fieldId),
    );
    expect(trouserBootcutEntry.supportedControls.find((control) => control.fieldId === "legOpening"))
      .toMatchObject({ label: "Leg opening", defaultValue: 52 });
    expect(trouserBootcutEntry.configuration.options).not.toHaveProperty(TROUSER_BOOTCUT_PROFILE_ROUTE_KEY);
    expect(trouserBootcutEntry.supportedControls.some((control) => control.fieldId.startsWith("__"))).toBe(false);
    expect(trouserBootcutEntry.intent.fit).toContain("not footwear dimensions or fit targets");
    expect(trouserBootcutEntry.limits.join(" ")).toContain("not sourced Bootcut standards");
    expect(trouserBootcutEntry.limits.join(" ")).toContain("No sewn sample");
    expect(starterEntryById(TROUSER_BOOTCUT_ENTRY_ID)).toBe(trouserBootcutEntry);
    expect(starterOriginError(starterOriginForEntry(trouserBootcutEntry))).toBeNull();
  });
});

describe("R06 Pleated-front trouser starter registry", () => {
  it("registers one editable digital knife-pleat profile with scoped controls and explicit fit limits", () => {
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(trouserPleatedFrontEntry).toMatchObject({
      entryId: TROUSER_PLEATED_FRONT_ENTRY_ID,
      entryRevision: "2026-11-17.2",
      recipeId: "trouser",
      recipeRevision: "trouser-pleated-front-v1",
      catalogKind: "blank",
      label: "Pleated-front trouser · software defaults",
      configuration: {
        targetStyle: "Pleated-front trouser",
        options: { ...DEFAULT_TROUSER_OPTIONS, frontPleatIntakeCm: 4, frontPleatOffsetCm: 6, frontPleatStitchDepthCm: 8 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(trouserPleatedFrontEntry.configuration.measurements).toEqual(
      STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === TROUSER_CLASSIC_STRAIGHT_ENTRY_ID)
        ?.configuration.measurements,
    );
    expect(trouserPleatedFrontEntry.supportedControls.map((control) => control.fieldId)).toEqual([
      ...TROUSER_FIELDS,
      ...TROUSER_OPTION_DEFINITIONS.filter((option) => option.appliesToStarterEntryId === undefined).map((option) => option.id),
      "frontPleatIntakeCm", "frontPleatOffsetCm", "frontPleatStitchDepthCm",
    ]);
    expect(trouserPleatedFrontEntry.supportedControls).toHaveLength(22);
    expect(trouserPleatedFrontEntry.intent.use).toContain("one mirrored knife pleat per front panel");
    expect(trouserPleatedFrontEntry.intent.construction).toContain("does not simulate a physical fold");
    expect(trouserPleatedFrontEntry.limits.join(" ")).toContain("not sourced universal construction dimensions");
    expect(trouserPleatedFrontEntry.limits.join(" ")).toContain("No sewn sample");
    expect(trouserPleatedFrontEntry.supportedControls.some((control) => control.fieldId.startsWith("__"))).toBe(false);
    for (const control of trouserPleatedFrontEntry.supportedControls) {
      expect(control.defaultValue).not.toBeNull();
      if (control.defaultValue !== null) {
        expect(starterControlError(trouserPleatedFrontEntry.entryId, control.fieldId, control.defaultValue)).toBeNull();
      }
    }
    expect(starterEntryById(TROUSER_PLEATED_FRONT_ENTRY_ID)).toBe(trouserPleatedFrontEntry);
    expect(starterOriginError(starterOriginForEntry(trouserPleatedFrontEntry))).toBeNull();
  });
});

describe("R07 Elastic-waist pull-on trouser starter registry", () => {
  it("registers an integrated digital casing profile without the separate band or fly controls", () => {
    const classic = starterEntryById(TROUSER_CLASSIC_STRAIGHT_ENTRY_ID)!;
    expect(STARTER_REGISTRY.catalogRevision).toBe("g18-catalog-v51");
    expect(STARTER_REGISTRY.entries).toHaveLength(57);
    expect(STARTER_REGISTRY.entries.filter((candidate) => candidate.catalogKind === "blank")).toHaveLength(56);
    expect(trouserElasticPullonEntry).toMatchObject({
      entryId: TROUSER_ELASTIC_PULLON_ENTRY_ID,
      entryRevision: "2026-11-18.1",
      recipeId: "trouser",
      recipeRevision: "trouser-elastic-pullon-v1",
      catalogKind: "blank",
      label: "Elastic-waist pull-on trouser · software defaults",
      configuration: {
        targetStyle: "Classic straight trouser",
        options: { ...DEFAULT_TROUSER_OPTIONS, waistGatherRatio: 1.25, casingDepthCm: 4 },
      },
      gates: { b1: "pending", physical: "not-validated" },
    });
    expect(trouserElasticPullonEntry.configuration.measurements).toEqual(classic.configuration.measurements);
    expect(trouserElasticPullonEntry.supportedControls.map((control) => control.fieldId)).toEqual([
      ...classic.supportedControls.map((control) => control.fieldId).filter((fieldId) =>
        fieldId !== "waistbandDepth" && fieldId !== "flyLength"),
      ...TROUSER_OPTION_DEFINITIONS.filter((option) => option.appliesToStarterEntryId === TROUSER_ELASTIC_PULLON_ENTRY_ID)
        .map((option) => option.id),
    ]);
    expect(trouserElasticPullonEntry.supportedControls.some((control) => control.fieldId === "waistbandDepth"
      || control.fieldId === "flyLength" || control.fieldId.startsWith("__"))).toBe(false);
    expect(trouserElasticPullonEntry.intent.construction).toContain("No separate waistband or fly");
    expect(trouserElasticPullonEntry.intent.trimMaterial).toContain("unspecified");
    expect(trouserElasticPullonEntry.limits.join(" ")).toContain("No sewn sample");
    expect(starterEntryById(TROUSER_ELASTIC_PULLON_ENTRY_ID)).toBe(trouserElasticPullonEntry);
    expect(starterOriginError(starterOriginForEntry(trouserElasticPullonEntry))).toBeNull();
    expect(starterControlError(TROUSER_ELASTIC_PULLON_ENTRY_ID, "waistGatherRatio", 1.25)).toBeNull();
    expect(starterControlError(TROUSER_ELASTIC_PULLON_ENTRY_ID, "waistGatherRatio", 0.95)).toContain("from 1 to 1.8");
    expect(starterControlError(TROUSER_ELASTIC_PULLON_ENTRY_ID, "casingDepthCm", 4)).toBeNull();
    expect(starterControlError(TROUSER_ELASTIC_PULLON_ENTRY_ID, "casingDepthCm", 4.25)).toContain("in steps of 0.5");
  });
});
