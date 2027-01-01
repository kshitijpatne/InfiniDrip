// Versioned workspace persistence. Geometry and exploratory Edit snapshots are
// derived/transient; intentional workspace choices are stored explicitly.
import { Measurements, STANDARD_M, GarmentOptionsByRecipe, GARMENTS, STRETCH_FABRICS } from "../drafting";
import { DEFAULT_FABRIC } from "../render";
import { FIELDS, inputError } from "./controls";
import { rangeText } from "../guidance/wording";
import { Appearance, DEFAULT_APPEARANCE, parseAppearance } from "./appearance";
import { parseSurfaceBook, type SurfaceBook } from "../surface/store";
import {
  BUFFER_DEFAULT_PCT,
  BUFFER_MAX_PCT,
  BUFFER_MIN_PCT,
} from "../export/nesting-intelligence";
import type { ViewName } from "./journey";
import { parseSemanticEditDocument, type SemanticEditDocument } from "../edit/semantic-edit";
import { starterOriginError, type StarterOrigin } from "./starter-registry";
import type { TeeConstruction } from "../drafting/tshirt";

export const SAVE_VERSION = 8;
export interface Workspace {
  readonly garment: string;
  readonly targetStyle: string;
  readonly stretchFabric: string;
  readonly view: ViewName;
  readonly bodyCroquisView: "front-back" | "front" | "back" | "side";
  readonly exportStep: number;
  readonly fabricWidth: number;
  readonly nestScope: "single" | "marker";
  /** Saved Tee topology. Missing from older formats means the legacy set-in construction. */
  readonly teeConstruction?: TeeConstruction;
  /** Absent only in pre-v7 saves; null means the design did not originate from a registry entry. */
  readonly starterOrigin?: StarterOrigin | null;
}

const DEFAULT_STRETCH_BY_GARMENT: Readonly<Record<string, string>> = {
  tee: "Cotton jersey",
  fitted: "Cotton jersey",
  tank: "Cotton jersey",
  polo: "Cotton jersey",
  "woven-shirt": "Cotton woven",
  skirt: "Cotton woven",
  trouser: "Cotton woven",
  jeans: "Cotton woven",
  shorts: "Cotton woven",
  crewneck: "Stable sweatshirt knit (10% width seed)",
  jogger: "Cotton jersey",
  hoodie: "Stable sweatshirt knit (10% width seed)",
};

/** Fresh-workspace material defaults follow the garment's construction family. */
export function defaultStretchFabricForGarment(garment: string): string {
  return DEFAULT_STRETCH_BY_GARMENT[garment] ?? STRETCH_FABRICS[0].name;
}

export const DEFAULT_WORKSPACE: Workspace = {
  garment: "tee", targetStyle: "Classic tee", stretchFabric: defaultStretchFabricForGarment("tee"),
  view: "pattern", bodyCroquisView: "front-back", exportStep: 0,
  fabricWidth: 150, nestScope: "single", starterOrigin: null, teeConstruction: "set-in",
};
export interface SaveFile {
  readonly v: number;
  readonly measurements: Measurements;
  readonly fabric: string;
  readonly appearance: Appearance;
  readonly garmentOptions: GarmentOptionsByRecipe;
  readonly workspace: Workspace;
  /** Optional artwork state (Slice 126). Absent means empty; malformed in a
   * current-version save is rejected, never silently repaired. */
  readonly surface: SurfaceBook;
  /** Optional nesting-intelligence planning values (Slice 133). Absent means
   * defaults; malformed in a current-version save is rejected. */
  readonly nestingIntelligence: NestingIntelligence;
  /** Final, recipe-anchored operations. Null means the style has no semantic edits. */
  readonly semanticEdits: SemanticEditDocument | null;
}

/** Planning values for the nesting estimator. fabricWidth stays in Workspace;
 * these ride beside it so old payloads load without a format-version bump. */
export interface NestingIntelligence {
  readonly bufferPct: number;
  readonly availableLengthCm: number | null;
  readonly napAware: boolean;
}

export const DEFAULT_NESTING_INTELLIGENCE: NestingIntelligence = {
  bufferPct: BUFFER_DEFAULT_PCT, availableLengthCm: null, napAware: true,
};

/** Lenient section parser: absent means defaults, malformed means rejected. */
export function parseNestingIntelligence(value: unknown): NestingIntelligence | null {
  if (value === undefined) return { ...DEFAULT_NESTING_INTELLIGENCE };
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const section = value as Record<string, unknown>;
  const buffer = section.bufferPct;
  if (typeof buffer !== "number" || !Number.isFinite(buffer) ||
    buffer < BUFFER_MIN_PCT || buffer > BUFFER_MAX_PCT) return null;
  const available: unknown = section.availableLengthCm;
  if (available !== null &&
    (typeof available !== "number" || !Number.isFinite(available) || available <= 0)) return null;
  if (typeof section.napAware !== "boolean") return null;
  return {
    bufferPct: buffer,
    availableLengthCm: available as number | null,
    napAware: section.napAware,
  };
}
type LoadResult = ({ ok: true } & Omit<SaveFile, "v">) | { ok: false; error: string };
const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export const RECOVERY_VERSION = 3;
export interface RecoveryFile {
  readonly v: number;
  readonly savedAt: number;
  readonly measurements: Record<string, number | null>;
  readonly rawMeasurements: Partial<Record<keyof Measurements, string>>;
  readonly fabric: string;
  readonly appearance: Appearance;
  readonly garmentOptions: Record<string, Record<string, number | null>>;
  readonly rawOptions: Record<string, Record<string, string>>;
  readonly workspace: Workspace;
  readonly materialSelectionExplicit: boolean;
  /** Crash-restore artwork. Absent in older recovery payloads means empty. */
  readonly surface: SurfaceBook;
  /** Crash-restore nesting planning raws. Absent means canonical defaults. */
  readonly rawNestingIntelligence: RawNestingIntelligence;
  /** Old recovery callers omit this; current serialization writes null explicitly. */
  readonly semanticEdits?: SemanticEditDocument | null;
}

/** Raw nesting planning values, preserved verbatim so invalid unfinished
 * entries survive crash restore exactly as typed. */
export interface RawNestingIntelligence {
  readonly buffer: string;
  readonly available: string;
  readonly napAware: boolean;
}

export const DEFAULT_RAW_NESTING_INTELLIGENCE: RawNestingIntelligence = {
  buffer: String(BUFFER_DEFAULT_PCT), available: "", napAware: true,
};

/** Lenient raw parser: absent means canonical defaults, malformed rejects. */
export function parseRawNestingIntelligence(value: unknown): RawNestingIntelligence | null {
  if (value === undefined) return { ...DEFAULT_RAW_NESTING_INTELLIGENCE };
  if (!object(value)) return null;
  if (typeof value.buffer !== "string" || typeof value.available !== "string" ||
    typeof value.napAware !== "boolean") return null;
  return { buffer: value.buffer, available: value.available, napAware: value.napAware };
}
type RecoveryResult = ({ ok: true } & Omit<RecoveryFile, "v">) | { ok: false; error: string };
export const LEGACY_RECOVERY_STORAGE_KEY = "patternworks_recovery_v1";
const RECOVERY_STORAGE_KEY = LEGACY_RECOVERY_STORAGE_KEY;

const finiteNumberMap = (value: unknown): value is Record<string, number | null> =>
  object(value) && Object.values(value).every((entry) => entry === null || (typeof entry === "number" && Number.isFinite(entry)));
const stringMap = (value: unknown): value is Record<string, string> =>
  object(value) && Object.values(value).every((entry) => typeof entry === "string");
const recoveryOptions = (value: unknown): value is Record<string, Record<string, number | null>> =>
  object(value) && Object.values(value).every((entry) => finiteNumberMap(entry));
const recoveryRawOptions = (value: unknown): value is Record<string, Record<string, string>> =>
  object(value) && Object.values(value).every((entry) => stringMap(entry));

function validWorkspace(value: unknown): value is Workspace {
  if (!object(value) || typeof value.garment !== "string" || typeof value.targetStyle !== "string"
    || typeof value.stretchFabric !== "string" || typeof value.view !== "string"
    || typeof value.bodyCroquisView !== "string" || typeof value.exportStep !== "number"
    || typeof value.fabricWidth !== "number" || typeof value.nestScope !== "string") return false;
  if (value.teeConstruction !== undefined && value.teeConstruction !== "set-in" && value.teeConstruction !== "raglan") return false;
  const recipe = GARMENTS.find((candidate) => candidate.name === value.garment);
  const originMatchesGarment = value.starterOrigin === undefined || value.starterOrigin === null
    || (object(value.starterOrigin) && value.starterOrigin.recipeId === value.garment);
  return (value.starterOrigin === undefined || starterOriginError(value.starterOrigin) === null)
    && originMatchesGarment
    && recipe !== undefined
    && recipe.styles.some((style) => style.name === value.targetStyle)
    && STRETCH_FABRICS.some((fabric) => fabric.name === value.stretchFabric)
    && VIEWS.includes(value.view)
    && ["front-back", "front", "back", "side"].includes(value.bodyCroquisView)
    && recipe.sizes.some((size) => size.step === value.exportStep)
    && Number.isFinite(value.fabricWidth) && value.fabricWidth > 0
    && ["single", "marker"].includes(value.nestScope);
}

function normalizeWorkspace(value: Workspace): Workspace {
  const view = (value.view as string) === "edit" ? "pattern" : value.view;
  return { ...value, view, starterOrigin: value.starterOrigin ?? null, teeConstruction: value.teeConstruction ?? "set-in" };
}

export function serialize(m: Measurements, fabric: string, garmentOptions: GarmentOptionsByRecipe = {}, workspace: Workspace = DEFAULT_WORKSPACE, appearance: Appearance = DEFAULT_APPEARANCE, surface: SurfaceBook = {}, nestingIntelligence: NestingIntelligence = { ...DEFAULT_NESTING_INTELLIGENCE }, semanticEdits: SemanticEditDocument | null = null): string {
  const currentWorkspace = { ...normalizeWorkspace(workspace), starterOrigin: workspace.starterOrigin ?? null };
  return JSON.stringify({ v: SAVE_VERSION, measurements: m, fabric, appearance, garmentOptions, workspace: currentWorkspace, surface, nestingIntelligence, semanticEdits }, null, 2);
}

const LEGACY_REQUIRED = ["chest", "shoulderWidth", "bicep", "length", "armholeDepth", "sleeveLength", "ease"];
// "edit" is read from older saves, whose separate Edit view now lives on Pattern.
const VIEWS = ["pattern", "body", "nest", "spec", "fabric", "check", "edit", "flat"];

export function deserialize(json: string): LoadResult {
  let p: unknown;
  try { p = JSON.parse(json); } catch { return { ok: false, error: "Not valid JSON." }; }
  if (!object(p)) return { ok: false, error: "Save file is not an object." };
  if (![1, 2, 3, 4, 5, 6, 7, SAVE_VERSION].includes(p.v as number)) return { ok: false, error: `Unrecognised save version: ${String(p.v)}.` };
  if (!object(p.measurements)) return { ok: false, error: "Missing measurements." };
  const legacy = typeof p.v === "number" && p.v < 5;
  const measurements = { ...STANDARD_M };
  for (const field of FIELDS) {
    let value = p.measurements[field.id];
    if (p.v === 1 && field.id === "strapWidth" && typeof value === "number" && value >= 0 && value <= 30) {
      value = Math.max(0, value - (Number(p.measurements.chest) / 20 + 2));
    }
    const error = inputError(typeof value === "number" ? value : NaN, field);
    if (error) {
      if (legacy && !LEGACY_REQUIRED.includes(field.id)) continue;
      return { ok: false, error };
    }
    measurements[field.id] = value as number;
  }
  const garmentOptions: Record<string, Record<string, number>> = {};
  if (!legacy && !object(p.garmentOptions)) return { ok: false, error: "Invalid garment options." };
  if (object(p.garmentOptions)) {
    for (const [recipe, raw] of Object.entries(p.garmentOptions)) {
      if (!object(raw)) {
        if (legacy) continue;
        return { ok: false, error: `Invalid options for ${recipe}.` };
      }
      const definitions = GARMENTS.find((candidate) => candidate.name === recipe)?.options ?? [];
      garmentOptions[recipe] = {};
      for (const [key, value] of Object.entries(raw)) {
        const definition = definitions.find((candidate) => candidate.id === key);
        const garment = GARMENTS.find((candidate) => candidate.name === recipe)?.label ?? recipe;
        const name = `${garment} ${definition?.label ?? key}`;
        if (typeof value !== "number" || !Number.isFinite(value)) {
          if (legacy) continue;
          return { ok: false, error: `${name}: enter a number before saving.` };
        }
        if (definition && inputError(value, definition)) {
          if (legacy) continue;
          return { ok: false, error: `${name}: enter a number ${rangeText(definition.min, definition.max)} before saving.` };
        }
        // Preserve finite work-in-progress choices; guidance still gates output.
        garmentOptions[recipe][key] = value;
      }
    }
  }
  const fabric = typeof p.fabric === "string" && /^#[0-9a-f]{6}$/i.test(p.fabric) ? p.fabric : DEFAULT_FABRIC;
  if (!legacy && fabric !== p.fabric) return { ok: false, error: "Invalid fabric color." };
  const appearance = parseAppearance(p.appearance);
  if (!appearance) return { ok: false, error: "Invalid appearance settings." };
  const surface = parseSurfaceBook(p.surface);
  if (!surface) {
    if (!legacy) return { ok: false, error: "Invalid surface artwork." };
  }
  const nestingIntelligence = parseNestingIntelligence(p.nestingIntelligence);
  if (!nestingIntelligence) {
    if (!legacy) return { ok: false, error: "Invalid nesting intelligence." };
  }
  let workspace = DEFAULT_WORKSPACE;
  if (!legacy) {
    const w = p.workspace;
    if (p.v === SAVE_VERSION && (!object(w) || !Object.prototype.hasOwnProperty.call(w, "starterOrigin")
      || !Object.prototype.hasOwnProperty.call(w, "teeConstruction"))) {
      return { ok: false, error: "Current SaveFile is missing starter origin or Tee construction state." };
    }
    const originError = object(w) ? starterOriginError(w.starterOrigin) : null;
    if (originError) return { ok: false, error: originError };
    if (object(w) && object(w.starterOrigin) && w.starterOrigin.recipeId !== w.garment) {
      return { ok: false, error: "Saved starter origin does not match the selected recipe." };
    }
    if (!validWorkspace(w)) {
      return { ok: false, error: "Invalid workspace choices. Check garment, style, material, view, size and fabric width." };
    }
    workspace = normalizeWorkspace(w);
  }
  const supportsSemanticEdits = p.v === 6 || p.v === 7 || p.v === SAVE_VERSION;
  if (!supportsSemanticEdits && Object.prototype.hasOwnProperty.call(p, "semanticEdits")) {
    return { ok: false, error: "Older SaveFile contains unsupported semantic edit state." };
  }
  if (supportsSemanticEdits && !Object.prototype.hasOwnProperty.call(p, "semanticEdits")) {
    return { ok: false, error: "Current SaveFile is missing semantic edit state." };
  }
  const semanticEdits = supportsSemanticEdits
    ? p.semanticEdits === null ? null : parseSemanticEditDocument(p.semanticEdits)
    : null;
  if (supportsSemanticEdits && semanticEdits === null && p.semanticEdits !== null) {
    return { ok: false, error: "Saved semantic edits are malformed or use an unsupported schema." };
  }
  if (semanticEdits && semanticEdits.recipeId !== workspace.garment) {
    return { ok: false, error: "Saved semantic edits do not match the selected recipe." };
  }
  return { ok: true, measurements, fabric, appearance, garmentOptions, workspace, surface: surface ?? {}, nestingIntelligence: nestingIntelligence ?? { ...DEFAULT_NESTING_INTELLIGENCE }, semanticEdits };
}

export const LEGACY_SAVE_STORAGE_KEY = "patternworks_save_v1";
const STORAGE_KEY = LEGACY_SAVE_STORAGE_KEY;
export function saveToStorage(m: Measurements, fabric: string, garmentOptions: GarmentOptionsByRecipe = {}, workspace: Workspace = DEFAULT_WORKSPACE, appearance: Appearance = DEFAULT_APPEARANCE, surface: SurfaceBook = {}, nestingIntelligence: NestingIntelligence = { ...DEFAULT_NESTING_INTELLIGENCE }, semanticEdits: SemanticEditDocument | null = null): boolean {
  try {
    const json = serialize(m, fabric, garmentOptions, workspace, appearance, surface, nestingIntelligence, semanticEdits);
    if (!deserialize(json).ok) return false;
    localStorage.setItem(STORAGE_KEY, json);
    return true;
  } catch { return false; }
}

/** Distinguish absence/corruption/unavailable storage instead of hiding errors. */
export function readFromStorage(): LoadResult {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? { ok: false, error: "Nothing saved" } : deserialize(raw);
  } catch { return { ok: false, error: "Saved workspace is unavailable. Check storage access and retry." }; }
}

export function serializeRecovery(file: Omit<RecoveryFile, "v">): string {
  const workspace = { ...normalizeWorkspace(file.workspace), starterOrigin: file.workspace.starterOrigin ?? null };
  return JSON.stringify({ v: RECOVERY_VERSION, ...file, workspace, semanticEdits: file.semanticEdits ?? null }, null, 2);
}

export function deserializeRecovery(json: string): RecoveryResult {
  let p: unknown;
  try { p = JSON.parse(json); } catch { return { ok: false, error: "Recovery data is not valid JSON." }; }
  if (!object(p)) return { ok: false, error: "Recovery data is not an object." };
  if (p.v !== 1 && p.v !== 2 && p.v !== RECOVERY_VERSION) return { ok: false, error: `Unrecognised recovery version: ${String(p.v)}.` };
  const legacy = p.v === 1;
  if (p.v === RECOVERY_VERSION && (!object(p.workspace) || !Object.prototype.hasOwnProperty.call(p.workspace, "teeConstruction"))) {
    return { ok: false, error: "Current recovery data is missing Tee construction state." };
  }
  if (legacy && Object.prototype.hasOwnProperty.call(p, "semanticEdits")) {
    return { ok: false, error: "Legacy recovery contains unsupported semantic edit state." };
  }
  if (typeof p.savedAt !== "number" || !Number.isFinite(p.savedAt)
    || !finiteNumberMap(p.measurements) || !stringMap(p.rawMeasurements)
    || typeof p.fabric !== "string" || !/^#[0-9a-f]{6}$/i.test(p.fabric)
    || !recoveryOptions(p.garmentOptions) || !recoveryRawOptions(p.rawOptions)
    || !validWorkspace(p.workspace) || typeof p.materialSelectionExplicit !== "boolean") {
    return { ok: false, error: "Recovery data is incomplete or invalid." };
  }
  const workspace = normalizeWorkspace(p.workspace);
  const appearance = parseAppearance(p.appearance);
  if (!appearance) return { ok: false, error: "Recovery appearance settings are invalid." };
  const surface = parseSurfaceBook(p.surface);
  if (!surface) return { ok: false, error: "Recovery surface artwork is invalid." };
  const rawNestingIntelligence = parseRawNestingIntelligence(p.rawNestingIntelligence);
  if (!rawNestingIntelligence) return { ok: false, error: "Recovery nesting values are invalid." };
  if (!legacy && !Object.prototype.hasOwnProperty.call(p, "semanticEdits")) {
    return { ok: false, error: "Current recovery data is missing semantic edit state." };
  }
  const semanticEdits = legacy ? null : p.semanticEdits === null ? null : parseSemanticEditDocument(p.semanticEdits);
  if (!legacy && semanticEdits === null && p.semanticEdits !== null) {
    return { ok: false, error: "Recovery semantic edits are malformed or use an unsupported schema." };
  }
  if (semanticEdits && semanticEdits.recipeId !== workspace.garment) {
    return { ok: false, error: "Recovery semantic edits do not match the selected recipe." };
  }
  return {
    ok: true,
    savedAt: p.savedAt,
    measurements: p.measurements as Record<keyof Measurements, number | null>,
    rawMeasurements: p.rawMeasurements as Partial<Record<keyof Measurements, string>>,
    fabric: p.fabric,
    appearance,
    garmentOptions: p.garmentOptions,
    rawOptions: p.rawOptions,
    workspace,
    materialSelectionExplicit: p.materialSelectionExplicit,
    surface,
    rawNestingIntelligence,
    semanticEdits,
  };
}

export function saveRecoveryToStorage(file: Omit<RecoveryFile, "v">): boolean {
  try {
    const json = serializeRecovery(file);
    if (!deserializeRecovery(json).ok) return false;
    localStorage.setItem(RECOVERY_STORAGE_KEY, json);
    return true;
  } catch { return false; }
}

export function readRecoveryFromStorage(): RecoveryResult {
  try {
    const raw = localStorage.getItem(RECOVERY_STORAGE_KEY);
    return raw === null ? { ok: false, error: "Nothing to recover" } : deserializeRecovery(raw);
  } catch { return { ok: false, error: "Recovery data is unavailable. Check storage access and retry." }; }
}

export function clearRecoveryFromStorage(): boolean {
  try {
    localStorage.removeItem(RECOVERY_STORAGE_KEY);
    return true;
  } catch { return false; }
}

/** What to tell the user when a saved workspace does not open. The detailed
 *  reason stays in the result for diagnosis. */
export function loadErrorText(error: string): string {
  if (error === "Nothing saved" || error.startsWith("Saved workspace is unavailable")) return error;
  return "This saved file cannot be opened. It may be damaged or from another version.";
}

export function loadFromStorage(): Omit<SaveFile, "v"> | null {
  const result = readFromStorage();
  if (!result.ok) return null;
  const { ok: _ok, ...saved } = result;
  return saved;
}
