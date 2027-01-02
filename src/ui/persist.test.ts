// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { HOODIE_OPTION_DEFINITIONS, JEANS_OPTION_DEFINITIONS, STANDARD_M } from "../drafting";
import {
  serialize,
  deserialize,
  saveToStorage,
  loadFromStorage,
  loadErrorText,
  SAVE_VERSION,
  DEFAULT_WORKSPACE,
  defaultStretchFabricForGarment,
  readFromStorage,
  serializeRecovery,
  deserializeRecovery,
  saveRecoveryToStorage,
  readRecoveryFromStorage,
  clearRecoveryFromStorage,
  parseNestingIntelligence,
  parseRawNestingIntelligence,
} from "./persist";
import { DEFAULT_APPEARANCE } from "./appearance";
import { FIELDS } from "./controls";
import { POLO } from "../drafting/recipe";
import { defaultGarmentOptions } from "../drafting/options";
import { STARTER_REGISTRY, starterOriginForEntry } from "./starter-registry";
import { parseSavedDesignRecord } from "./project-records";

const FABRIC = "#3A4150";

describe("historical workspace normalization", () => {
  it.each([6, 7])("returns a complete re-parseable current design from SaveFile v%s", (version) => {
    const input = JSON.parse(serialize(STANDARD_M, FABRIC));
    input.v = version;
    delete input.workspace.teeConstruction;
    if (version === 6) delete input.workspace.starterOrigin;
    const bytes = JSON.stringify(input);
    const result = deserialize(bytes);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.workspace).toEqual({ ...DEFAULT_WORKSPACE, starterOrigin: null, teeConstruction: "set-in" });
    const { ok: _ok, ...design } = result;
    expect(parseSavedDesignRecord(design)).toEqual({ ok: true, value: design });
    expect(JSON.stringify(input)).toBe(bytes);
  });
});

describe("v4 workspace validation", () => {
  const valid = () => JSON.parse(serialize(STANDARD_M, FABRIC));
  it("persists the advanced technical-flat canvas view", () => {
    const workspace = { ...DEFAULT_WORKSPACE, view: "flat" as const };
    const result = deserialize(serialize(STANDARD_M, FABRIC, {}, workspace));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.workspace.view).toBe("flat");
  });
  it("uses identical edit/save/load bounds, including length 100 and negative ease", () => {
    const m = { ...STANDARD_M, length: 100, shoulderWidth: 70, bicep: 20, armholeDepth: 12, sleeveLength: 8, ease: -8 };
    expect(saveToStorage(m, FABRIC)).toBe(true);
    expect(loadFromStorage()!.measurements).toEqual(m);
    const previous = localStorage.getItem("patternworks_save_v1");
    expect(saveToStorage({ ...m, chest: NaN }, FABRIC)).toBe(false);
    expect(localStorage.getItem("patternworks_save_v1")).toBe(previous);
  });
  it("round-trips every workspace choice and finite design options", () => {
    const workspace = { ...DEFAULT_WORKSPACE, garment: "woven-shirt", targetStyle: "Relaxed woven shirt",
      stretchFabric: "Linen", view: "fabric" as const, bodyCroquisView: "side" as const,
      exportStep: 2, fabricWidth: 120, nestScope: "marker" as const };
    const result = deserialize(serialize(STANDARD_M, FABRIC, { "woven-shirt": { buttonCount: 6 } }, workspace));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.workspace).toEqual(workspace);
      expect(result.garmentOptions["woven-shirt"].buttonCount).toBe(6);
    }
  });
  it("keeps CREWNECK on the current save version with its selected material and options", () => {
    const workspace = {
      ...DEFAULT_WORKSPACE,
      garment: "crewneck",
      targetStyle: "Classic crewneck sweatshirt",
      stretchFabric: "Linen",
    };
    const options = { crewneck: { neckbandDepth: 3, cuffDepth: 7, hemBandDepth: 5 } };
    const json = serialize(STANDARD_M, FABRIC, options, workspace);
    expect(JSON.parse(json).v).toBe(SAVE_VERSION);
    const loaded = deserialize(json);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.workspace).toMatchObject(workspace);
      expect(loaded.garmentOptions.crewneck).toEqual(options.crewneck);
    }
    expect(DEFAULT_WORKSPACE.garment).toBe("tee");
    expect(defaultStretchFabricForGarment("crewneck")).toBe("Stable sweatshirt knit (10% width seed)");
  });

  it("round-trips Jeans selection and options in v8 while keeping current defaults and recovery raw values", () => {
    const workspace = {
      ...DEFAULT_WORKSPACE,
      garment: "jeans",
      targetStyle: "Relaxed straight mid-rise jeans",
      stretchFabric: "Cotton woven",
    };
    const jeansOptions = { coinPocketWidth: 8.5, backPocketDrop: 7, thighEase: 9 };
    const options = { jeans: jeansOptions };
    const json = serialize(STANDARD_M, FABRIC, options, workspace);
    expect(JSON.parse(json).v).toBe(8);
    const loaded = deserialize(json);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.workspace).toMatchObject(workspace);
      expect(loaded.garmentOptions.jeans).toEqual(jeansOptions);
    }
    expect(JEANS_OPTION_DEFINITIONS.map(({ id }) => id)).toContain("backPocketDrop");
    expect(defaultStretchFabricForGarment("jeans")).toBe("Cotton woven");
    expect(DEFAULT_WORKSPACE.garment).toBe("tee");
    expect(SAVE_VERSION).toBe(8);

    const rawOptions = { coinPocketWidth: "999", backPocketDrop: "7" };
    const recovery = {
      savedAt: 790,
      measurements: Object.fromEntries(FIELDS.map((field) => [field.id, STANDARD_M[field.id]])),
      rawMeasurements: Object.fromEntries(FIELDS.map((field) => [field.id, String(STANDARD_M[field.id])])),
      fabric: FABRIC,
      appearance: DEFAULT_APPEARANCE,
      garmentOptions: { jeans: jeansOptions },
      rawOptions: { jeans: rawOptions },
      workspace,
      materialSelectionExplicit: false,
      surface: {},
      rawNestingIntelligence: { buffer: "10", available: "", napAware: true },
      semanticEdits: null,
    } as const;
    expect(saveRecoveryToStorage(recovery)).toBe(true);
    const recovered = readRecoveryFromStorage();
    expect(recovered.ok).toBe(true);
    if (recovered.ok) {
      expect(recovered.workspace).toMatchObject(workspace);
      expect(recovered.garmentOptions.jeans).toMatchObject(jeansOptions);
      expect(recovered.rawOptions.jeans).toMatchObject(rawOptions);
    }
    expect(clearRecoveryFromStorage()).toBe(true);
  });

  it("round-trips Hoodie selection and recipe options through v8 saves and recovery", () => {
    const workspace = {
      ...DEFAULT_WORKSPACE,
      garment: "hoodie",
      targetStyle: "Adult pullover hoodie P0",
      stretchFabric: "Stable sweatshirt knit (10% width seed)",
    };
    const hoodieOptions = { hoodHeight: 36, hoodCasingWidth: 0, pocketWidth: 0, cuffDepth: 7.5 };
    const options = { hoodie: hoodieOptions };
    const json = serialize(STANDARD_M, FABRIC, options, workspace);
    expect(JSON.parse(json).v).toBe(8);
    const loaded = deserialize(json);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.workspace).toMatchObject(workspace);
      expect(loaded.garmentOptions.hoodie).toEqual(hoodieOptions);
    }

    const rawOptions = Object.fromEntries(Object.entries(hoodieOptions).map(([key, value]) => [key, String(value)]));
    const recovery = {
      savedAt: 789,
      measurements: Object.fromEntries(FIELDS.map((field) => [field.id, STANDARD_M[field.id]])),
      rawMeasurements: Object.fromEntries(FIELDS.map((field) => [field.id, String(STANDARD_M[field.id])])),
      fabric: FABRIC,
      appearance: DEFAULT_APPEARANCE,
      garmentOptions: options,
      rawOptions: { hoodie: rawOptions },
      workspace,
      materialSelectionExplicit: false,
      surface: {},
      rawNestingIntelligence: { buffer: "10", available: "", napAware: true },
      semanticEdits: null,
    } as const;
    expect(defaultStretchFabricForGarment("hoodie")).toBe("Stable sweatshirt knit (10% width seed)");
    expect(HOODIE_OPTION_DEFINITIONS.map(({ id }) => id)).toContain("hoodHeight");
    expect(DEFAULT_WORKSPACE.garment).toBe("tee");
    expect(saveRecoveryToStorage(recovery)).toBe(true);
    const recovered = readRecoveryFromStorage();
    expect(recovered.ok).toBe(true);
    if (recovered.ok) {
      expect(recovered.workspace).toMatchObject(workspace);
      expect(recovered.garmentOptions.hoodie).toMatchObject(hoodieOptions);
      expect(recovered.rawOptions.hoodie).toMatchObject({ hoodHeight: "36", hoodCasingWidth: "0" });
    }
    expect(clearRecoveryFromStorage()).toBe(true);
  });

  it("persists construction and starter origin while migrating legacy Tee construction to set-in", () => {
    const origin = starterOriginForEntry(STARTER_REGISTRY.entries[0]!);
    const workspace = { ...DEFAULT_WORKSPACE, starterOrigin: origin };
    const current = JSON.parse(serialize(STANDARD_M, FABRIC, {}, workspace));
    expect(current.v).toBe(SAVE_VERSION);
    const loaded = deserialize(JSON.stringify(current));
    expect(loaded.ok).toBe(true);
    if (loaded.ok) expect(loaded.workspace.starterOrigin).toEqual(origin);

    const previous = { ...current, v: 7, workspace: { ...workspace } };
    delete previous.workspace.starterOrigin;
    delete previous.workspace.teeConstruction;
    const previousBytes = JSON.stringify(previous);
    const migrated = deserialize(previousBytes);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) throw new Error(migrated.error);
    expect(migrated.workspace).toEqual({ ...DEFAULT_WORKSPACE, starterOrigin: null, teeConstruction: "set-in" });
    const { ok: _ok, ...migratedDesign } = migrated;
    const resaved = JSON.parse(serialize(migrated.measurements, migrated.fabric, migrated.garmentOptions, migrated.workspace,
      migrated.appearance, migrated.surface, migrated.nestingIntelligence, migrated.semanticEdits));
    expect(resaved.v).toBe(SAVE_VERSION);
    expect(resaved.workspace).toEqual(migrated.workspace);
    expect(deserialize(JSON.stringify(resaved))).toEqual({ ok: true, ...migratedDesign });
    expect(JSON.stringify(previous)).toBe(previousBytes);
    expect(deserialize(JSON.stringify({ ...previous, workspace: null })).ok).toBe(false);

    const missingCurrentOrigin = { ...current, workspace: { ...current.workspace } };
    delete missingCurrentOrigin.workspace.starterOrigin;
    expect(deserialize(JSON.stringify(missingCurrentOrigin))).toEqual({
      ok: false, error: "Current SaveFile is missing starter origin or Tee construction state.",
    });
    const missingConstruction = { ...current, workspace: { ...current.workspace } };
    delete missingConstruction.workspace.teeConstruction;
    expect(deserialize(JSON.stringify(missingConstruction))).toEqual({
      ok: false, error: "Current SaveFile is missing starter origin or Tee construction state.",
    });
    const unknownOrigin = { ...current, workspace: { ...current.workspace, starterOrigin: { ...origin, entryId: "removed-entry" } } };
    expect(deserialize(JSON.stringify(unknownOrigin))).toMatchObject({ ok: false, error: expect.stringContaining("saved starter entry is unavailable") });

    const mismatchedRecipe = { ...current, workspace: { ...current.workspace, garment: "skirt", targetStyle: "Mini skirt" } };
    expect(deserialize(JSON.stringify(mismatchedRecipe))).toEqual({
      ok: false, error: "Saved starter origin does not match the selected recipe.",
    });
    const raglanEntry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tee-raglan-digital-v1")!;
    const changedFromRaglan = deserialize(serialize(STANDARD_M, FABRIC, {}, {
      ...DEFAULT_WORKSPACE, teeConstruction: "set-in", starterOrigin: starterOriginForEntry(raglanEntry),
    }));
    expect(changedFromRaglan.ok).toBe(true);
  });


  it("round-trips appearance without changing the workspace contract", () => {
    const appearance = { texture: "rib" as const, shine: 35 };
    const result = deserialize(serialize(STANDARD_M, FABRIC, {}, DEFAULT_WORKSPACE, appearance));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.appearance).toEqual(appearance);
  });
  it("keeps a current save created before appearance was added", () => {
    const raw = JSON.parse(serialize(STANDARD_M, FABRIC));
    delete raw.appearance;
    const result = deserialize(JSON.stringify(raw));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.appearance).toEqual(DEFAULT_APPEARANCE);
  });
  it("round-trips a single front or back body focus", () => {
    for (const bodyCroquisView of ["front", "back"] as const) {
      const workspace = { ...DEFAULT_WORKSPACE, bodyCroquisView };
      const result = deserialize(serialize(STANDARD_M, FABRIC, {}, workspace));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.workspace.bodyCroquisView).toBe(bodyCroquisView);
    }
  });
  it("rejects corrupt current saves instead of silently defaulting selected state", () => {
    const changes = [{ measurements: null }, { measurements: [] }, { garmentOptions: null },
      { garmentOptions: { polo: null } }, { garmentOptions: { polo: { standHeight: null } } },
      { fabric: "bad" }, { fabric: 42 }, { workspace: null },
      { measurements: { ...STANDARD_M, neck: 999 } }];
    for (const change of changes) expect(deserialize(JSON.stringify({ ...valid(), ...change })).ok).toBe(false);
    for (const change of [{ garment: "missing" }, { targetStyle: "missing" }, { stretchFabric: "missing" },
      { view: "missing" }, { bodyCroquisView: "missing" }, { exportStep: 99 },
      { fabricWidth: "150" }, { fabricWidth: 0 }, { nestScope: "missing" }]) {
      expect(deserialize(JSON.stringify({ ...valid(), workspace: { ...DEFAULT_WORKSPACE, ...change } })).ok).toBe(false);
    }
    expect(deserialize(serialize(STANDARD_M, FABRIC).replace('"fabricWidth": 150', '"fabricWidth": 1e400')).ok).toBe(false);
    expect(deserialize(serialize(STANDARD_M, FABRIC, { polo: { standHeight: 2 } }).replace('"standHeight": 2', '"standHeight": 1e400')).ok).toBe(false);
    expect(deserialize(serialize(STANDARD_M, FABRIC, { "woven-shirt": { buttonCount: 8 } })).ok).toBe(false);
    expect(deserialize("[]").ok).toBe(false);
  });
  it("retains v1/v2/v3 migration and distinguishes missing from corrupt storage", () => {
    for (const v of [1, 2, 3]) {
      const result = deserialize(JSON.stringify({ v, measurements: { ...STANDARD_M, strapWidth: 99 } }));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.workspace).toEqual(DEFAULT_WORKSPACE);
    }
    localStorage.clear();
    expect(readFromStorage()).toEqual({ ok: false, error: "Nothing saved" });
    localStorage.setItem("patternworks_save_v1", "broken");
    expect(readFromStorage()).toEqual({ ok: false, error: "Not valid JSON." });
  });

  it("migrates the prior SaveFile v5 without losing its design and requires v6 edit state", () => {
    const previous = JSON.parse(serialize(STANDARD_M, FABRIC, { tee: { ease: 5 } }));
    previous.v = 5;
    delete previous.semanticEdits;
    const migrated = deserialize(JSON.stringify(previous));
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.measurements).toEqual(STANDARD_M);
      expect(migrated.garmentOptions.tee.ease).toBe(5);
      expect(migrated.semanticEdits).toBeNull();
    }
    expect(deserialize(JSON.stringify({ ...previous, semanticEdits: null })).ok).toBe(false);

    const current = JSON.parse(serialize(STANDARD_M, FABRIC));
    const missing = { ...current };
    delete missing.semanticEdits;
    expect(deserialize(JSON.stringify(missing))).toEqual({
      ok: false, error: "Current SaveFile is missing semantic edit state.",
    });
    expect(deserialize(JSON.stringify({ ...current, semanticEdits: { schemaVersion: 99 } })).ok).toBe(false);
    const mismatchedEdit = {
      schemaVersion: 2,
      recipeId: "fitted",
      sourceFingerprint: `semantic-edit:v2:sha256:${"0".repeat(64)}`,
      sourceInputs: { measurements: {}, options: {} },
      operations: [], past: [], future: [],
    };
    expect(deserialize(JSON.stringify({ ...current, semanticEdits: mismatchedEdit }))).toEqual({
      ok: false, error: "Saved semantic edits do not match the selected recipe.",
    });
  });

  it("round-trips an unfinished recovery draft without making it a valid save", () => {
    const recovery = {
      savedAt: 123,
      measurements: Object.fromEntries(FIELDS.map((field) => [field.id, field.id === "chest" ? null : STANDARD_M[field.id]])),
      rawMeasurements: { chest: "" },
      fabric: FABRIC,
      appearance: DEFAULT_APPEARANCE,
      garmentOptions: { tee: {} },
      rawOptions: { tee: {} },
      workspace: { ...DEFAULT_WORKSPACE, starterOrigin: starterOriginForEntry(STARTER_REGISTRY.entries[0]!) },
      materialSelectionExplicit: false,
      surface: {},
      rawNestingIntelligence: { buffer: "10", available: "", napAware: true },
    } as const;
    const result = deserializeRecovery(serializeRecovery(recovery));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.measurements.chest).toBeNull();
      expect(result.rawMeasurements.chest).toBe("");
      expect(result.workspace.starterOrigin).toEqual(recovery.workspace.starterOrigin);
    }
    expect(saveRecoveryToStorage(recovery)).toBe(true);
    expect(readRecoveryFromStorage().ok).toBe(true);
    expect(clearRecoveryFromStorage()).toBe(true);
    expect(readRecoveryFromStorage()).toEqual({ ok: false, error: "Nothing to recover" });
  });

  it("migrates pre-v3 recovery files to Set-in and round-trips explicit Raglan state", () => {
    const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tee-raglan-digital-v1")!;
    const raglanWorkspace = { ...DEFAULT_WORKSPACE, teeConstruction: "raglan" as const, starterOrigin: starterOriginForEntry(entry) };
    const recovery = {
      savedAt: 1,
      measurements: Object.fromEntries(FIELDS.map((field) => [field.id, STANDARD_M[field.id]])),
      rawMeasurements: {},
      fabric: FABRIC,
      appearance: DEFAULT_APPEARANCE,
      garmentOptions: { tee: { chestEase: 7 } },
      rawOptions: {},
      workspace: raglanWorkspace,
      materialSelectionExplicit: false,
      surface: {},
      rawNestingIntelligence: { buffer: "8", available: "", napAware: false },
      semanticEdits: null,
    };
    const current = JSON.parse(serializeRecovery(recovery));
    const roundTrip = deserializeRecovery(JSON.stringify(current));
    expect(roundTrip.ok).toBe(true);
    if (roundTrip.ok) expect(roundTrip.workspace.teeConstruction).toBe("raglan");
    const missingConstruction = { ...current, workspace: { ...current.workspace } };
    delete missingConstruction.workspace.teeConstruction;
    expect(deserializeRecovery(JSON.stringify(missingConstruction))).toEqual({
      ok: false,
      error: "Current recovery data is missing Tee construction state.",
    });
    const legacy = { ...current, v: 2, workspace: { ...current.workspace } };
    delete legacy.workspace.teeConstruction;
    legacy.workspace.starterOrigin = null;
    const migrated = deserializeRecovery(JSON.stringify(legacy));
    expect(migrated.ok).toBe(true);
    if (migrated.ok) expect(migrated.workspace.teeConstruction).toBe("set-in");
  });

  it("round-trips CREWNECK recovery options and its selected material", () => {
    localStorage.clear();
    const options = { neckbandDepth: 3, cuffDepth: 7.5, hemBandDepth: 7 };
    const recovery = {
      savedAt: 456,
      measurements: Object.fromEntries(FIELDS.map((field) => [field.id, STANDARD_M[field.id]])),
      rawMeasurements: Object.fromEntries(FIELDS.map((field) => [field.id, String(STANDARD_M[field.id])])),
      fabric: FABRIC,
      appearance: DEFAULT_APPEARANCE,
      garmentOptions: { crewneck: options },
      rawOptions: { crewneck: { neckbandDepth: "3", cuffDepth: "7.5", hemBandDepth: "7" } },
      workspace: {
        ...DEFAULT_WORKSPACE,
        garment: "crewneck",
        targetStyle: "Classic crewneck sweatshirt",
        stretchFabric: "Linen",
      },
      materialSelectionExplicit: true,
      surface: {},
      rawNestingIntelligence: { buffer: "10", available: "", napAware: true },
      semanticEdits: null,
    } as const;

    expect(saveRecoveryToStorage(recovery)).toBe(true);
    const result = readRecoveryFromStorage();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.workspace).toMatchObject({ garment: "crewneck", stretchFabric: "Linen" });
      expect(result.garmentOptions.crewneck).toMatchObject(options);
      expect(result.rawOptions.crewneck).toMatchObject({ cuffDepth: "7.5" });
      expect(result.materialSelectionExplicit).toBe(true);
    }
    expect(clearRecoveryFromStorage()).toBe(true);
  });


  it("rejects malformed recovery data without weakening current-save validation", () => {
    const recovery = {
      savedAt: 123,
      measurements: Object.fromEntries(FIELDS.map((field) => [field.id, STANDARD_M[field.id]])),
      rawMeasurements: {}, fabric: FABRIC, appearance: DEFAULT_APPEARANCE,
      garmentOptions: { tee: {} }, rawOptions: { tee: {} },
      workspace: DEFAULT_WORKSPACE, materialSelectionExplicit: false, surface: {},
      rawNestingIntelligence: { buffer: "10", available: "", napAware: true },
    };
    const valid = JSON.parse(serializeRecovery(recovery));
    const mismatchedStarterOrigin = {
      ...valid,
      workspace: {
        ...valid.workspace,
        garment: "skirt",
        targetStyle: "Mini skirt",
        starterOrigin: starterOriginForEntry(STARTER_REGISTRY.entries[0]!),
      },
    };
    expect(deserializeRecovery(JSON.stringify(mismatchedStarterOrigin)).ok).toBe(false);
    const legacyRecovery = { ...valid, v: 1 };
    delete legacyRecovery.semanticEdits;
    const migrated = deserializeRecovery(JSON.stringify(legacyRecovery));
    expect(migrated.ok).toBe(true);
    if (migrated.ok) expect(migrated.semanticEdits).toBeNull();
    expect(deserializeRecovery(JSON.stringify({ ...legacyRecovery, semanticEdits: null })).ok).toBe(false);
    expect(deserializeRecovery("[]").ok).toBe(false);
    expect(deserializeRecovery("null").ok).toBe(false);
    for (const change of [
      { v: 99 }, { measurements: [] }, { rawMeasurements: { chest: 1 } },
      { fabric: "bad" }, { garmentOptions: { tee: [] } },
      { rawOptions: { tee: { ease: 1 } } }, { appearance: { texture: "missing", shine: 50 } },
      { workspace: { ...DEFAULT_WORKSPACE, garment: "missing" } }, { materialSelectionExplicit: "no" },
      { workspace: { ...DEFAULT_WORKSPACE, teeConstruction: "unknown" } },
      { rawNestingIntelligence: { buffer: 1 } }, { rawNestingIntelligence: null },
      { rawNestingIntelligence: { buffer: "10", available: 1, napAware: true } },
      { rawNestingIntelligence: { buffer: "10", available: "", napAware: "yes" } },
    ]) expect(deserializeRecovery(JSON.stringify({ ...valid, ...change })).ok).toBe(false);
    const missingEditState = { ...valid };
    delete missingEditState.semanticEdits;
    expect(deserializeRecovery(JSON.stringify(missingEditState))).toEqual({
      ok: false, error: "Current recovery data is missing semantic edit state.",
    });
    const mismatchedRecoveryEdit = {
      schemaVersion: 2,
      recipeId: "fitted",
      sourceFingerprint: `semantic-edit:v2:sha256:${"0".repeat(64)}`,
      sourceInputs: { measurements: {}, options: {} },
      operations: [], past: [], future: [],
    };
    expect(deserializeRecovery(JSON.stringify({ ...valid, semanticEdits: mismatchedRecoveryEdit }))).toEqual({
      ok: false, error: "Recovery semantic edits do not match the selected recipe.",
    });
    localStorage.setItem("patternworks_recovery_v1", "broken");
    expect(readRecoveryFromStorage()).toEqual({ ok: false, error: "Recovery data is not valid JSON." });
    expect(saveRecoveryToStorage({ ...recovery, fabric: "bad" })).toBe(false);
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("quota"); });
    expect(saveRecoveryToStorage(recovery)).toBe(false);
    vi.restoreAllMocks();
    vi.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => { throw new Error("unavailable"); });
    expect(readRecoveryFromStorage()).toEqual({ ok: false, error: "Recovery data is unavailable. Check storage access and retry." });
    vi.restoreAllMocks();
    vi.spyOn(Storage.prototype, "removeItem").mockImplementationOnce(() => { throw new Error("unavailable"); });
    expect(clearRecoveryFromStorage()).toBe(false);
    vi.restoreAllMocks();
  });
});

describe("fresh workspace material defaults", () => {
  it("uses a garment-appropriate stretch material and a woven fallback", () => {
    expect(defaultStretchFabricForGarment("tee")).toBe("Cotton jersey");
    expect(defaultStretchFabricForGarment("fitted")).toBe("Cotton jersey");
    expect(defaultStretchFabricForGarment("tank")).toBe("Cotton jersey");
    expect(defaultStretchFabricForGarment("polo")).toBe("Cotton jersey");
    expect(defaultStretchFabricForGarment("woven-shirt")).toBe("Cotton woven");
    expect(defaultStretchFabricForGarment("skirt")).toBe("Cotton woven");
    expect(defaultStretchFabricForGarment("trouser")).toBe("Cotton woven");
    expect(defaultStretchFabricForGarment("shorts")).toBe("Cotton woven");
    expect(defaultStretchFabricForGarment("crewneck")).toBe("Stable sweatshirt knit (10% width seed)");
    expect(defaultStretchFabricForGarment("jogger")).toBe("Cotton jersey");
    expect(defaultStretchFabricForGarment("hoodie")).toBe("Stable sweatshirt knit (10% width seed)");
    expect(defaultStretchFabricForGarment("future")).toBe("Cotton woven");
    expect(DEFAULT_WORKSPACE.garment).toBe("tee");
  });
});

// ── serialize ─────────────────────────────────────────────────────────────────

describe("serialize", () => {
  it("produces valid JSON containing the version, measurements, and fabric", () => {
    const json = serialize(STANDARD_M, FABRIC);
    const parsed = JSON.parse(json);
    expect(parsed.v).toBe(SAVE_VERSION);
    expect(parsed.measurements.chest).toBe(STANDARD_M.chest);
    expect(parsed.fabric).toBe(FABRIC);
    expect(parsed.appearance).toEqual(DEFAULT_APPEARANCE);
  });

  it("round-trips: deserialize(serialize(m, f)) gives back m and f", () => {
    const json = serialize(STANDARD_M, FABRIC);
    const result = deserialize(json);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.measurements).toEqual(STANDARD_M);
    expect(result.fabric).toBe(FABRIC);
    expect(result.garmentOptions).toEqual({});
  });

  it("round-trips recipe-owned design options separately from measurements", () => {
    const result = deserialize(serialize(STANDARD_M, FABRIC, { polo: { standHeight: 2, leafDepth: 5 } }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.garmentOptions).toEqual({ polo: { standHeight: 2, leafDepth: 5 } });
  });

  it("saves and reopens shorts controls without changing the workspace schema version", () => {
    const garmentOptions = { shorts: { shortsInseam: 45, hemOpening: 67, pocketDrop: 4 } };
    const workspace = {
      ...DEFAULT_WORKSPACE,
      garment: "shorts",
      targetStyle: "Relaxed woven shorts",
      stretchFabric: "Cotton woven",
    };
    const json = serialize(STANDARD_M, FABRIC, garmentOptions, workspace);
    expect(JSON.parse(json).v).toBe(SAVE_VERSION);
    const reopened = deserialize(json);
    expect(reopened.ok).toBe(true);
    if (reopened.ok) {
      expect(reopened.workspace).toMatchObject({ garment: "shorts", targetStyle: "Relaxed woven shorts" });
      expect(reopened.garmentOptions).toEqual(garmentOptions);
    }
  });

  it("loads pre-Epic-11 Polo options and fills V2 defaults without a save-version bump", () => {
    const legacyOptions = { polo: { placketLength: 14, placketWidth: 3, standHeight: 2, collarLeafDepth: 5 } };
    const poloWorkspace = { ...DEFAULT_WORKSPACE, garment: "polo", targetStyle: "Classic polo" };
    const result = deserialize(serialize(STANDARD_M, FABRIC, legacyOptions, poloWorkspace));
    expect(result.ok).toBe(true);
    expect(JSON.parse(serialize(STANDARD_M, FABRIC, legacyOptions, poloWorkspace)).v).toBe(SAVE_VERSION);
    if (result.ok) {
      const merged = { ...defaultGarmentOptions(POLO.options ?? []), ...result.garmentOptions.polo };
      expect(merged).toMatchObject({ standFrontRise: 0.75, collarPointExtension: 1.5, sideVentDepth: 6, backHemDrop: 1.5 });
      expect(result.garmentOptions.polo).toEqual(legacyOptions.polo);
    }
  });

  it("preserves options for a future recipe without a local definition", () => {
    const result = deserialize(serialize(STANDARD_M, FABRIC, { future: { panelCount: 2 } }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.garmentOptions).toEqual({ future: { panelCount: 2 } });
  });

  it("drops malformed per-recipe option values without rejecting a valid save", () => {
    const result = deserialize(JSON.stringify({
      v: 3,
      measurements: STANDARD_M,
      fabric: FABRIC,
      garmentOptions: { polo: { standHeight: 2, leafDepth: "five" }, broken: null },
    }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.garmentOptions).toEqual({ polo: { standHeight: 2 } });
  });

  it("drops out-of-range known options while migrating a legacy save", () => {
    const result = deserialize(JSON.stringify({
      v: 3, measurements: STANDARD_M, fabric: FABRIC,
      garmentOptions: { "woven-shirt": { buttonCount: 8 } },
    }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.garmentOptions).toEqual({ "woven-shirt": {} });
  });
});

// ── deserialize — success ─────────────────────────────────────────────────────

describe("deserialize (success)", () => {
  it("loads a pre-Slice-86 save with no neck, defaulting it from STANDARD_M", () => {
    const { neck, ...legacy } = STANDARD_M;
    const result = deserialize(JSON.stringify({ v: 3, measurements: legacy, fabric: FABRIC }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.measurements.neck).toBe(STANDARD_M.neck);
  });

  it("accepts a valid save and returns measurements + fabric", () => {
    const result = deserialize(serialize(STANDARD_M, FABRIC));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.measurements.shoulderWidth).toBe(STANDARD_M.shoulderWidth);
    expect(result.fabric).toBe(FABRIC);
  });

  it("round-trips the waist and hip added in Slice 37", () => {
    const m = { ...STANDARD_M, waist: 90, hip: 108 };
    const result = deserialize(serialize(m, FABRIC));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.measurements.waist).toBe(90);
    expect(result.measurements.hip).toBe(108);
  });

  it("loads an older save with no waist/hip, defaulting them from STANDARD_M", () => {
    // Simulate a pre-Slice-37 file: measurements without waist/hip.
    const { waist, hip, ...legacy } = STANDARD_M;
    const r = deserialize(JSON.stringify({ v: 3, measurements: legacy, fabric: FABRIC }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.measurements.waist).toBe(STANDARD_M.waist);
    expect(r.measurements.hip).toBe(STANDARD_M.hip);
    expect(r.measurements.chest).toBe(STANDARD_M.chest); // the rest still load
  });

  it("accepts a v4 save and defaults lower-body fields added in v5", () => {
    const { crotchDepth, thigh, knee, inseam, ...legacy } = STANDARD_M;
    const r = deserialize(JSON.stringify({ v: 4, measurements: legacy, fabric: FABRIC }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.measurements.crotchDepth).toBe(STANDARD_M.crotchDepth);
    expect(r.measurements.thigh).toBe(STANDARD_M.thigh);
    expect(r.measurements.knee).toBe(STANDARD_M.knee);
    expect(r.measurements.inseam).toBe(STANDARD_M.inseam);
  });

  it("round-trips the lower-body measurements and recipe options", () => {
    const m = { ...STANDARD_M, crotchDepth: 29, thigh: 62, knee: 43, inseam: 82 };
    const options = { trouser: { frontRiseEase: 1.5, pocketDrop: 3 } };
    const result = deserialize(serialize(m, FABRIC, options));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.measurements).toEqual(m);
    expect(result.garmentOptions).toEqual(options);
  });

  it("round-trips the hipDepth added in Slice 42", () => {
    const m = { ...STANDARD_M, hipDepth: 26 };
    const result = deserialize(serialize(m, FABRIC));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.measurements.hipDepth).toBe(26);
  });

  it("loads a pre-Slice-42 save with no hipDepth, defaulting it from STANDARD_M", () => {
    const { hipDepth, ...legacy } = STANDARD_M;
    const r = deserialize(JSON.stringify({ v: 3, measurements: legacy, fabric: FABRIC }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.measurements.hipDepth).toBe(STANDARD_M.hipDepth);
    expect(r.measurements.waist).toBe(STANDARD_M.waist); // the rest still load
  });

  it("defaults an out-of-range hipDepth rather than rejecting the whole save", () => {
    const r = deserialize(JSON.stringify({
      v: 3, measurements: { ...STANDARD_M, hipDepth: 999 }, fabric: FABRIC,
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.measurements.hipDepth).toBe(STANDARD_M.hipDepth);
  });

  it("round-trips the strapWidth/neckDrop added in Slice 63", () => {
    const m = { ...STANDARD_M, strapWidth: 12, neckDrop: 7 };
    const result = deserialize(serialize(m, FABRIC));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.measurements.strapWidth).toBe(12);
    expect(result.measurements.neckDrop).toBe(7);
  });

  it("migrates a v1 strap point to finished strap span", () => {
    const r = deserialize(JSON.stringify({ v: 1, measurements: { ...STANDARD_M, strapWidth: 15 }, fabric: FABRIC }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.measurements.strapWidth).toBe(8);
  });

  it("round-trips the Tank neckline width adjustment", () => {
    const result = deserialize(serialize({ ...STANDARD_M, neckWidthEase: 3 }, FABRIC));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.measurements.neckWidthEase).toBe(3);
  });

  it("loads a pre-Slice-63 save with no strapWidth/neckDrop, defaulting them from STANDARD_M", () => {
    const { strapWidth, neckDrop, ...legacy } = STANDARD_M;
    const r = deserialize(JSON.stringify({ v: 3, measurements: legacy, fabric: FABRIC }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.measurements.strapWidth).toBe(STANDARD_M.strapWidth);
    expect(r.measurements.neckDrop).toBe(STANDARD_M.neckDrop);
    expect(r.measurements.hipDepth).toBe(STANDARD_M.hipDepth); // the rest still load
  });

  it("loads a save without neckline width adjustment using the derived default", () => {
    const { neckWidthEase, ...legacy } = STANDARD_M;
    const r = deserialize(JSON.stringify({ v: 3, measurements: legacy, fabric: FABRIC }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.measurements.neckWidthEase).toBe(STANDARD_M.neckWidthEase);
  });

  it("defaults an out-of-range strapWidth/neckDrop rather than rejecting the whole save", () => {
    const r = deserialize(JSON.stringify({
      v: 3, measurements: { ...STANDARD_M, strapWidth: 999, neckDrop: -5 }, fabric: FABRIC,
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.measurements.strapWidth).toBe(STANDARD_M.strapWidth);
    expect(r.measurements.neckDrop).toBe(STANDARD_M.neckDrop);
  });

  it("defaults an out-of-range neckline width adjustment", () => {
    const r = deserialize(JSON.stringify({
      v: 3, measurements: { ...STANDARD_M, neckWidthEase: 999 }, fabric: FABRIC,
    }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.measurements.neckWidthEase).toBe(STANDARD_M.neckWidthEase);
  });
});

// ── deserialize — error branches ──────────────────────────────────────────────
describe("deserialize (errors)", () => {
  it("rejects non-JSON input", () => {
    const r = deserialize("not json at all {{");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("JSON");
  });

  it("rejects a non-object root", () => {
    const r = deserialize("42");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("object");
  });

  it("rejects a wrong version number", () => {
    const r = deserialize(JSON.stringify({ v: 99, measurements: STANDARD_M, fabric: FABRIC }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("version");
  });

  it("rejects a missing measurements field", () => {
    const r = deserialize(JSON.stringify({ v: 3, fabric: FABRIC }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("measurements");
  });

  it("rejects malformed appearance settings in a current save", () => {
    const raw = JSON.parse(serialize(STANDARD_M, FABRIC));
    for (const appearance of [null, { texture: "unknown", shine: 0 }, { texture: "woven", shine: 101 }]) {
      const r = deserialize(JSON.stringify({ ...raw, appearance }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain("appearance");
    }
  });

  it("rejects an out-of-range measurement", () => {
    const bad = { ...STANDARD_M, chest: 999 };
    const r = deserialize(JSON.stringify({ v: 3, measurements: bad, fabric: FABRIC }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("Chest");
  });

  it("rejects a non-numeric measurement value", () => {
    const bad = { ...STANDARD_M, ease: "lots" };
    const r = deserialize(JSON.stringify({ v: 3, measurements: bad, fabric: FABRIC }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("Ease");
  });
});

// ── localStorage helpers ─────────────────────────────────────────────────────
describe("saveToStorage / loadFromStorage", () => {
  beforeEach(() => localStorage.clear());

  it("saves and loads back the same state", () => {
    saveToStorage(STANDARD_M, FABRIC, { polo: { placketLength: 14 } });
    const loaded = loadFromStorage();
    expect(loaded).not.toBeNull();
    expect(loaded!.measurements).toEqual(STANDARD_M);
    expect(loaded!.fabric).toBe(FABRIC);
    expect(loaded!.garmentOptions).toEqual({ polo: { placketLength: 14 } });
  });

  it("returns null when nothing has been saved", () => {
    expect(loadFromStorage()).toBeNull();
  });

  it("returns null when the stored value is corrupt", () => {
    localStorage.setItem("patternworks_save_v1", "{{corrupt}}");
    expect(loadFromStorage()).toBeNull();
  });

  it("saveToStorage returns true on success", () => {
    expect(saveToStorage(STANDARD_M, FABRIC)).toBe(true);
  });

  it("saveToStorage returns false when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("quota");
    });
    expect(saveToStorage(STANDARD_M, FABRIC)).toBe(false);
    vi.restoreAllMocks();
  });

  it("loadFromStorage returns null when localStorage.getItem throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
      throw new Error("unavailable");
    });
    expect(loadFromStorage()).toBeNull();
    vi.restoreAllMocks();
  });
});

// ── missing fabric fallback ───────────────────────────────────────────────────
describe("deserialize (missing fabric fallback)", () => {
  it("accepts a save with a missing fabric field and substitutes a non-empty string", () => {
    const raw = JSON.stringify({ v: 3, measurements: STANDARD_M });
    const r = deserialize(raw);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(typeof r.fabric).toBe("string");
  });
});

// ── surface artwork section (Slice 126) ───────────────────────────────────────
describe("deserialize (surface artwork section)", () => {
  const artwork = {
    id: "chest-print",
    kind: "print",
    pieceRole: "front",
    widthCm: 20,
    heightCm: 25,
    transform: { dx: 1, dy: 2, scale: 1, rotationDeg: 0 },
    zOrder: 0,
    sourceName: "tiger.svg",
    assetId: "local-11111111111141118111111111111111-svg",
  };
  const book = { "tee/Classic tee": { styleName: "Classic tee", placements: [artwork] } };

  it("round-trips artwork through serialize and localStorage", () => {
    const result = deserialize(serialize(STANDARD_M, FABRIC, {}, DEFAULT_WORKSPACE, DEFAULT_APPEARANCE, book));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.surface).toEqual(book);
    expect(saveToStorage(STANDARD_M, FABRIC, {}, DEFAULT_WORKSPACE, DEFAULT_APPEARANCE, book)).toBe(true);
    expect(loadFromStorage()!.surface).toEqual(book);
  });

  it("loads pre-surface saves with an empty book", () => {
    const result = deserialize(serialize(STANDARD_M, FABRIC));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.surface).toEqual({});
    const legacy = deserialize(JSON.stringify({ v: 3, measurements: STANDARD_M, fabric: FABRIC }));
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) return;
    expect(legacy.surface).toEqual({});
  });

  it("preserves raw invalid placement values instead of rejecting the save", () => {
    const raw = { "tee/A": { styleName: "A", placements: [{ ...artwork, widthCm: "huge" }] } };
    const result = deserialize(serialize(STANDARD_M, FABRIC, {}, DEFAULT_WORKSPACE, DEFAULT_APPEARANCE, raw));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.surface).toEqual(raw);
  });

  it("rejects a malformed section in a current-version save", () => {
    const raw = JSON.parse(serialize(STANDARD_M, FABRIC));
    expect(deserialize(JSON.stringify({ ...raw, surface: [] })).ok).toBe(false);
    expect(deserialize(JSON.stringify({ ...raw, surface: { key: null } })).ok).toBe(false);
    expect(deserialize(JSON.stringify({
      ...raw, surface: { key: { styleName: "A", placements: [null] } },
    })).ok).toBe(false);
  });

  it("tolerates a malformed section in a legacy save", () => {
    const legacy = deserialize(JSON.stringify({
      v: 3, measurements: STANDARD_M, fabric: FABRIC, surface: { key: null },
    }));
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) return;
    expect(legacy.surface).toEqual({});
  });

  it("round-trips artwork through recovery storage and rejects a bad section", () => {
    const recovery = {
      savedAt: 7,
      measurements: Object.fromEntries(FIELDS.map((field) => [field.id, STANDARD_M[field.id]])),
      rawMeasurements: {}, fabric: FABRIC, appearance: DEFAULT_APPEARANCE,
      garmentOptions: { tee: {} }, rawOptions: { tee: {} },
      workspace: DEFAULT_WORKSPACE, materialSelectionExplicit: false, surface: book,
      rawNestingIntelligence: { buffer: "10", available: "", napAware: true },
    };
    expect(deserializeRecovery(serializeRecovery(recovery)).ok).toBe(true);
    const valid = JSON.parse(serializeRecovery(recovery));
    expect(deserializeRecovery(JSON.stringify({ ...valid, surface: [] })).ok).toBe(false);
    expect(deserializeRecovery(JSON.stringify({ ...valid, semanticEdits: { schemaVersion: 99 } })).ok).toBe(false);
    const without = JSON.parse(JSON.stringify(valid));
    delete without.surface;
    const migrated = deserializeRecovery(JSON.stringify(without));
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.surface).toEqual({});
  });
});

// ── nesting-intelligence section (Slice 133) ────────────────────────────────
describe("deserialize (nesting-intelligence section)", () => {
  const section = { bufferPct: 10, availableLengthCm: 150, napAware: false };

  it("round-trips planning values through serialize and localStorage", () => {
    const result = deserialize(serialize(
      STANDARD_M, FABRIC, {}, DEFAULT_WORKSPACE, DEFAULT_APPEARANCE, {}, section));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.nestingIntelligence).toEqual(section);
    expect(saveToStorage(
      STANDARD_M, FABRIC, {}, DEFAULT_WORKSPACE, DEFAULT_APPEARANCE, {}, section)).toBe(true);
    expect(loadFromStorage()!.nestingIntelligence).toEqual(section);
  });

  it("loads old saves without the section as defaults", () => {
    const result = deserialize(serialize(STANDARD_M, FABRIC));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.nestingIntelligence).toEqual({ bufferPct: 10, availableLengthCm: null, napAware: true });
    const legacy = deserialize(JSON.stringify({ v: 3, measurements: STANDARD_M, fabric: FABRIC }));
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) return;
    expect(legacy.nestingIntelligence).toEqual({ bufferPct: 10, availableLengthCm: null, napAware: true });
  });

  it("rejects malformed sections in current saves but tolerates legacy ones", () => {
    const raw = JSON.parse(serialize(STANDARD_M, FABRIC));
    expect(deserialize(JSON.stringify({ ...raw, nestingIntelligence: null })).ok).toBe(false);
    expect(deserialize(JSON.stringify({ ...raw, nestingIntelligence: [] })).ok).toBe(false);
    expect(deserialize(JSON.stringify({
      ...raw, nestingIntelligence: { bufferPct: 60, availableLengthCm: null, napAware: true },
    })).ok).toBe(false);
    expect(deserialize(JSON.stringify({
      ...raw, nestingIntelligence: { bufferPct: 10, availableLengthCm: 0, napAware: true },
    })).ok).toBe(false);
    expect(deserialize(JSON.stringify({
      ...raw, nestingIntelligence: { bufferPct: 10, availableLengthCm: null, napAware: "yes" },
    })).ok).toBe(false);
    expect(deserialize(JSON.stringify({
      ...raw, nestingIntelligence: { bufferPct: NaN, availableLengthCm: null, napAware: true },
    })).ok).toBe(false);
    expect(deserialize(JSON.stringify({
      ...raw, nestingIntelligence: { bufferPct: 10, availableLengthCm: "many", napAware: true },
    })).ok).toBe(false);
    expect(deserialize(JSON.stringify({
      ...raw, nestingIntelligence: { bufferPct: 10, availableLengthCm: null },
    })).ok).toBe(false);
    expect(deserialize(JSON.stringify({
      ...raw, nestingIntelligence: { bufferPct: 10, napAware: true },
    })).ok).toBe(false);
    expect(parseNestingIntelligence({ bufferPct: 10, availableLengthCm: NaN, napAware: true })).toBeNull();
    expect(parseNestingIntelligence({ bufferPct: Infinity, availableLengthCm: null, napAware: true })).toBeNull();
    expect(parseRawNestingIntelligence({ buffer: "10", available: "", napAware: "yes" })).toBeNull();
    const legacy = deserialize(JSON.stringify({
      v: 3, measurements: STANDARD_M, fabric: FABRIC, nestingIntelligence: { bufferPct: 60 },
    }));
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) return;
    expect(legacy.nestingIntelligence).toEqual({ bufferPct: 10, availableLengthCm: null, napAware: true });
  });

  it("round-trips raw planning values through recovery and migrates absent ones", () => {
    const recovery = {
      savedAt: 9,
      measurements: Object.fromEntries(FIELDS.map((field) => [field.id, STANDARD_M[field.id]])),
      rawMeasurements: {}, fabric: FABRIC, appearance: DEFAULT_APPEARANCE,
      garmentOptions: { tee: {} }, rawOptions: { tee: {} },
      workspace: DEFAULT_WORKSPACE, materialSelectionExplicit: false, surface: {},
      rawNestingIntelligence: { buffer: "abc", available: "150", napAware: false },
    };
    const result = deserializeRecovery(serializeRecovery(recovery));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rawNestingIntelligence).toEqual({ buffer: "abc", available: "150", napAware: false });
    expect(saveRecoveryToStorage(recovery)).toBe(true);
    const without = JSON.parse(serializeRecovery({ ...recovery, savedAt: 10 }));
    delete without.rawNestingIntelligence;
    const migrated = deserializeRecovery(JSON.stringify(without));
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.rawNestingIntelligence).toEqual({ buffer: "10", available: "", napAware: true });
  });
});

describe("Jogger v8 persistence (S1119)", () => {
  it("serializes and loads Jogger options without a version bump or a new-workspace default change", () => {
    const workspace = {
      ...DEFAULT_WORKSPACE,
      garment: "jogger",
      targetStyle: "Adult knit jogger P0",
      stretchFabric: "Cotton jersey",
    };
    const options = { jogger: { drawcordLength: 132, elasticWidth: 4.1 } };
    const json = serialize(STANDARD_M, FABRIC, options, workspace);
    expect(JSON.parse(json).v).toBe(8);
    expect(JSON.parse(json).workspace.garment).toBe("jogger");
    const loaded = deserialize(json);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.workspace).toMatchObject(workspace);
      expect(loaded.garmentOptions.jogger).toEqual(options.jogger);
    }
    expect(SAVE_VERSION).toBe(8);
    expect(DEFAULT_WORKSPACE.garment).toBe("tee");
  });

  it("preserves Jogger material and raw/parsed options in startup recovery", () => {
    localStorage.clear();
    const options = { waistbandDepth: 5.5, drawcordLength: 132 };
    const recovery = {
      savedAt: 789,
      measurements: Object.fromEntries(FIELDS.map((field) => [field.id, STANDARD_M[field.id]])),
      rawMeasurements: Object.fromEntries(FIELDS.map((field) => [field.id, String(STANDARD_M[field.id])])),
      fabric: FABRIC,
      appearance: DEFAULT_APPEARANCE,
      garmentOptions: { jogger: options },
      rawOptions: { jogger: { waistbandDepth: "5.5", drawcordLength: "132" } },
      workspace: {
        ...DEFAULT_WORKSPACE,
        garment: "jogger",
        targetStyle: "Adult knit jogger P0",
        stretchFabric: "Cotton jersey",
      },
      materialSelectionExplicit: true,
      surface: {},
      rawNestingIntelligence: { buffer: "10", available: "", napAware: true },
      semanticEdits: null,
    } as const;

    expect(saveRecoveryToStorage(recovery)).toBe(true);
    const result = readRecoveryFromStorage();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.workspace).toMatchObject({ garment: "jogger", targetStyle: "Adult knit jogger P0", stretchFabric: "Cotton jersey" });
      expect(result.garmentOptions.jogger).toMatchObject(options);
      expect(result.rawOptions.jogger).toMatchObject({ waistbandDepth: "5.5", drawcordLength: "132" });
      expect(result.materialSelectionExplicit).toBe(true);
    }
    expect(clearRecoveryFromStorage()).toBe(true);
  });
});

it("reports empty, inaccessible, and unreadable saved work accurately", () => {
  localStorage.clear();
  const empty = readFromStorage();
  if (empty.ok) throw Error("Expected an empty workspace");
  expect(loadErrorText(empty.error)).toBe("Nothing saved");
  vi.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => { throw Error("Storage inaccessible"); });
  const unavailable = readFromStorage();
  if (unavailable.ok) throw Error("Expected an unavailable workspace");
  expect(loadErrorText(unavailable.error)).toBe(unavailable.error);
  localStorage.setItem("patternworks_save_v1", '{"v":999}');
  const unsupported = readFromStorage();
  if (unsupported.ok) throw Error("Expected a version refusal");
  expect(loadErrorText(unsupported.error)).toBe("This saved file cannot be opened. It may be damaged or from another version.");
});

it("reopens the historical edit view as Pattern while retaining the workspace garment", () => {
  const input = JSON.parse(serialize(STANDARD_M, FABRIC));
  input.workspace.view = "edit";
  const reopened = deserialize(JSON.stringify(input));
  expect(reopened).toMatchObject({ ok: true, workspace: { garment: input.workspace.garment, view: "pattern" } });
});
