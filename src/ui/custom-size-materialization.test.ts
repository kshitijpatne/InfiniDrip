import { GARMENTS, STANDARD_M, blockPieces, defaultGarmentOptions, draftAtSize, type GarmentRecipe } from "../drafting";
import { exportA0Pdf, exportDxf, exportPdf, exportSvg } from "../export";
import { wovenShirtAllowances } from "../drafting/shirt";
import { DEFAULT_APPEARANCE } from "./appearance";
import { getCaptureFieldDefinitions } from "./field-provenance";
import { addCaptureReadingForField, createMeasurementCaptureSession } from "./measurement-capture";
import { DEFAULT_WORKSPACE, deserialize, serialize, defaultStretchFabricForGarment } from "./persist";
import { STARTER_REGISTRY, starterOriginForEntry } from "./starter-registry";
import {
  customStyleCreationErrorMessage,
  gradedMarkerAvailabilityTitle,
  materializeCustomSizeDesign,
  requireMatchingCaptureSession,
  requireSavedCaptureCopy,
} from "./custom-size-materialization";
import type { SavedDesign } from "./project-records";
import * as measurementCapture from "./measurement-capture";
import { describe, expect, it, vi } from "vitest";

const FABRIC = "#3A4150";
const TIME = "2026-09-26T12:00:00.000Z";

function seedFor(recipeId: string): SavedDesign {
  const recipe = GARMENTS.find((candidate) => candidate.name === recipeId)!;
  const workspace = {
    ...DEFAULT_WORKSPACE,
    garment: recipe.name,
    targetStyle: recipe.styles[0]!.name,
    stretchFabric: defaultStretchFabricForGarment(recipe.name),
    exportStep: 0,
    nestScope: "single" as const,
  };
  const result = deserialize(serialize(STANDARD_M, FABRIC,
    { [recipe.name]: defaultGarmentOptions(recipe.options ?? []) }, workspace, DEFAULT_APPEARANCE));
  if (!result.ok) throw new Error(result.error);
  const { ok: _ok, ...design } = result;
  return design;
}

function readySession(recipeId: string, varyValues = false) {
  let session = createMeasurementCaptureSession("3f0c6a2e-8d1b-4c5e-9a7f-2b6d8e1c4a90", recipeId, TIME, null);
  getCaptureFieldDefinitions(recipeId).forEach((definition, index) => {
    const bodyMeasure = definition.semanticKind === "BODY_MEASURE";
    const higher = definition.defaultValue + definition.step;
    const lower = definition.defaultValue - definition.step;
    const value = !varyValues ? definition.defaultValue
      : higher <= definition.max ? higher
        : lower >= definition.min ? lower : definition.defaultValue;
    session = addCaptureReadingForField(session, definition.id, {
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      rawValue: String(value),
      enteredUnit: definition.unit,
      provenance: bodyMeasure ? "USER_CAPTURED" : "USER_SELECTED",
      evidenceStatus: "UNCONFIRMED",
      sourceLabel: bodyMeasure ? "Entered by the user; technique not qualified." : "Selected digital target or control.",
      captureMethod: bodyMeasure ? "Tape; technique unqualified" : null,
      capturedAt: bodyMeasure ? "2026-09-26T11:00:00.000Z" : null,
      measurer: bodyMeasure ? "SELF" : null,
    }, TIME);
  });
  return session;
}

describe("custom one-size design materialization", () => {
  it("materializes a registered recipe without an option catalog", () => {
    const source = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const recipe = { ...source, name: "tee-optionless-size-test", options: undefined };
    const recipes = GARMENTS as unknown as GarmentRecipe[];
    recipes.push(recipe);
    try {
      const result = materializeCustomSizeDesign(seedFor(recipe.name), readySession(recipe.name));
      expect(result.garmentOptions[recipe.name]).toEqual({});
      expect(result.workspace.garment).toBe(recipe.name);
    } finally {
      recipes.splice(recipes.indexOf(recipe), 1);
    }
  });

  it("maps every selected measurement and option into a fresh seed for all twelve recipes", () => {
    expect(GARMENTS).toHaveLength(12);
    for (const recipe of GARMENTS) {
      const seed = seedFor(recipe.name);
      const session = readySession(recipe.name);
      const result = materializeCustomSizeDesign(seed, session);
      const definitions = getCaptureFieldDefinitions(recipe.name);
      for (const definition of definitions) {
        const expected = definition.defaultValue;
        if (definition.inputKind === "measurement") {
          expect(result.measurements[definition.inputKey as keyof typeof result.measurements]).toBe(expected);
        } else {
          expect(result.garmentOptions[recipe.name]?.[definition.inputKey]).toBe(expected);
        }
      }
      if (recipe.name === "tee") {
        expect(Object.prototype.hasOwnProperty.call(result.garmentOptions.tee, "chestEase")).toBe(false);
      }
      expect(Object.keys(result.garmentOptions)).toEqual([recipe.name]);
      expect(result.workspace).toMatchObject({ garment: recipe.name, exportStep: 0, nestScope: "single" });
      expect(result.semanticEdits).toBeNull();
    }
  });

  it("matches the ordinary step-zero block, POMs, and selected-size file contents for every recipe", () => {
    for (const recipe of GARMENTS) {
      const design = materializeCustomSizeDesign(seedFor(recipe.name), readySession(recipe.name, true));
      const options = design.garmentOptions[recipe.name] ?? {};
      expect(design.workspace.exportStep, recipe.name).toBe(0);
      expect(Object.keys(options), recipe.name).toEqual(getCaptureFieldDefinitions(recipe.name)
        .filter((definition) => definition.inputKind === "option").map((definition) => definition.inputKey));

      const customBlock = draftAtSize(
        design.measurements, recipe.grade, 0, recipe.draft, options,
      );
      const ordinaryBlock = recipe.draft(design.measurements, options);
      expect(customBlock, recipe.name).toEqual(ordinaryBlock);
      expect(recipe.poms.map((pom) => pom.measure(customBlock)), recipe.name)
        .toEqual(recipe.poms.map((pom) => pom.measure(ordinaryBlock)));

      const pieces = blockPieces(customBlock);
      const allowances = recipe.name === "woven-shirt"
        ? wovenShirtAllowances(options.hemTurn!)
        : recipe.allowances;
      const oneSizeOutputs = {
        svg: exportSvg(pieces, allowances, recipe.notches),
        dxf: exportDxf(pieces, allowances),
        pdf: exportPdf(pieces, allowances, undefined, 1.0, recipe.tiledPdfLocalCoordinates === true),
        a0: exportA0Pdf(pieces, allowances, recipe.notches, undefined, recipe.a0Overflow === true),
      };
      const ordinaryOutputs = {
        svg: exportSvg(blockPieces(ordinaryBlock), allowances, recipe.notches),
        dxf: exportDxf(blockPieces(ordinaryBlock), allowances),
        pdf: exportPdf(blockPieces(ordinaryBlock), allowances, undefined, 1.0, recipe.tiledPdfLocalCoordinates === true),
        a0: exportA0Pdf(blockPieces(ordinaryBlock), allowances, recipe.notches, undefined, recipe.a0Overflow === true),
      };
      expect(oneSizeOutputs, recipe.name).toEqual(ordinaryOutputs);
    }
  });

  it("does not carry unrelated measurements or recipe options from the previous style", () => {
    const seed = seedFor("woven-shirt");
    const contaminated: SavedDesign = {
      ...seed,
      measurements: { ...seed.measurements, hip: 177, inseam: 92 },
      garmentOptions: { ...seed.garmentOptions, trouser: { waistbandStyle: 2 } },
    };
    const result = materializeCustomSizeDesign(contaminated, readySession("woven-shirt"));
    expect(result.measurements.hip).toBe(STANDARD_M.hip);
    expect(result.measurements.inseam).toBe(STANDARD_M.inseam);
    expect(result.garmentOptions).toEqual({ "woven-shirt": seed.garmentOptions["woven-shirt"] });
  });

  it("retains active style-scoped construction controls from the seed", () => {
    const seed = seedFor("woven-shirt");
    const savedOptions = seed.garmentOptions["woven-shirt"] ?? {};
    const oversizedSeed: SavedDesign = {
      ...seed,
      workspace: { ...seed.workspace, targetStyle: "Oversized loose-drop woven shirt" },
      garmentOptions: {
        ...seed.garmentOptions,
        "woven-shirt": { ...savedOptions, shoulderExtension: 5, shoulderDrop: 3.5 },
      },
    };

    const result = materializeCustomSizeDesign(oversizedSeed, readySession("woven-shirt"));
    expect(result.garmentOptions["woven-shirt"]).toMatchObject({ shoulderExtension: 5, shoulderDrop: 3.5 });
  });

  it("defaults missing active style controls while omitting an unset optional style control", () => {
    const woven = seedFor("woven-shirt");
    const missingWovenOptions: SavedDesign = {
      ...woven,
      workspace: { ...woven.workspace, targetStyle: "Oversized loose-drop woven shirt" },
      garmentOptions: {},
    };
    const oversized = materializeCustomSizeDesign(missingWovenOptions, readySession("woven-shirt"));
    expect(oversized.garmentOptions["woven-shirt"]).toMatchObject({ shoulderExtension: 4, shoulderDrop: 3 });

    const tee = seedFor("tee");
    const missingTeeOptions: SavedDesign = {
      ...tee,
      workspace: { ...tee.workspace, targetStyle: "Classic tee" },
      garmentOptions: {},
    };
    const classic = materializeCustomSizeDesign(missingTeeOptions, readySession("tee"));
    expect(classic.garmentOptions.tee).not.toHaveProperty("chestEase");
  });

  it("clears starter provenance when materializing a custom one-size design from a live seed", () => {
    const seed = seedFor("tee");
    const starterOrigin = starterOriginForEntry(STARTER_REGISTRY.entries[0]!);
    const liveSeed: SavedDesign = {
      ...seed,
      workspace: { ...seed.workspace, starterOrigin },
    };

    const result = materializeCustomSizeDesign(liveSeed, readySession("tee", true));

    expect(result.workspace).toMatchObject({ nestScope: "single", starterOrigin: null });
  });

  it("rejects unresolved, mismatched, malformed, or wrong-recipe captures", () => {
    const empty = createMeasurementCaptureSession("3f0c6a2e-8d1b-4c5e-9a7f-2b6d8e1c4a90", "tee", TIME, null);
    expect(() => materializeCustomSizeDesign(seedFor("tee"), empty)).toThrow("Finish every measurement first");
    expect(() => materializeCustomSizeDesign(seedFor("woven-shirt"), readySession("tee")))
      .toThrow("starting design");
    expect(() => materializeCustomSizeDesign(seedFor("tee"), { ...readySession("tee"), fields: [] }))
      .toThrow("Reload, then try again");
    expect(() => materializeCustomSizeDesign(seedFor("tee"), {
      ...readySession("tee"),
      fields: readySession("tee").fields.map((field, index) => index === 0 ? { ...field, fieldId: "body.unknown" } : field),
    })).toThrow("Reload, then try again");
  });

  it("rejects a ready capture if its selected values cannot be materialized", () => {
    const selectedValues = vi.spyOn(measurementCapture, "selectedCaptureValues").mockReturnValue(null);
    try {
      expect(() => materializeCustomSizeDesign(seedFor("tee"), readySession("tee")))
        .toThrow("Finish every measurement first");
      selectedValues.mockReturnValue({});
      expect(() => materializeCustomSizeDesign(seedFor("tee"), readySession("tee")))
        .toThrow("choose a reading first");
      selectedValues.mockReturnValue(Object.fromEntries(
        getCaptureFieldDefinitions("tee").map((definition) => [definition.inputKey,
          definition.inputKey === "chest" ? Number.NaN : definition.defaultValue]),
      ));
      expect(() => materializeCustomSizeDesign(seedFor("tee"), readySession("tee")))
        .toThrow("choose a reading first");
    } finally {
      selectedValues.mockRestore();
    }
  });

  it("guards the capture identity and copy reload boundaries with visible error messages", () => {
    const session = readySession("tee");
    expect(requireMatchingCaptureSession(session, "tee")).toBe(session);
    expect(() => requireMatchingCaptureSession(null, "tee"))
      .toThrow("Reload your guided measurements");
    expect(() => requireMatchingCaptureSession(session, "skirt"))
      .toThrow("Reload your guided measurements");
    expect(() => requireSavedCaptureCopy(null)).toThrow("measurements could not be reloaded");
    const copy = { session, drafts: [] };
    expect(requireSavedCaptureCopy(copy)).toBe(copy);
    expect(customStyleCreationErrorMessage(new Error("database unavailable"))).toBe("database unavailable");
    expect(customStyleCreationErrorMessage("non-Error failure"))
      .toBe("Your custom style could not be saved.");
    expect(gradedMarkerAvailabilityTitle(true))
      .toBe("Approve your size plan to see a layout for all sizes.");
    expect(gradedMarkerAvailabilityTitle(true, true)).toBe("Your size plan is approved.");
    expect(gradedMarkerAvailabilityTitle(false)).toBe("Nest every graded size");
  });
});
