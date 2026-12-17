/** C03-aligned definitions and append-only value observations for current recipe inputs. */
import { GARMENTS, JEANS_FIELDS, STANDARD_M, type GarmentRecipe } from "../drafting";
import { TROUSER_OPTION_DEFINITIONS } from "../drafting/trouser-contract";
import { FIELDS } from "./controls";
import type { RecoveryPayload, SavedDesign, StyleRecord } from "./project-records";
import type { MeasurementCaptureSession } from "./measurement-capture";

export const FIELD_DEFINITION_VERSION = 1;
export const FIELD_OBSERVATION_RECORD_VERSION = 1;
export const FIELD_OBSERVATION_MAX_ENTRIES = 100_000;

export type FieldSemanticKind =
  | "BODY_MEASURE"
  | "GARMENT_MEASURE"
  | "FINISHED_POM"
  | "PATTERN_PARAMETER"
  | "STYLE_CONTROL";
export type FieldProvenance =
  | "USER_CAPTURED"
  | "USER_SELECTED"
  | "PRESET"
  | "INHERITED"
  | "CALCULATED"
  | "SUPPLIER"
  | "SAMPLE_ACTUAL"
  | "IMAGE_OBSERVED"
  | "UNRESOLVED";
export type FieldEvidenceStatus = "UNCONFIRMED" | "USER_CONFIRMED" | "SOURCE_CONFIRMED" | "SAMPLE_MEASURED" | "CONFLICT";
export type FieldValidationStatus = "VALID" | "INVALID";
export type FieldInputKind = "measurement" | "option";

export interface FieldInputReference {
  readonly recipeId: string;
  readonly inputKind: FieldInputKind;
  readonly inputKey: string;
}

export interface FieldDefinition {
  readonly id: string;
  readonly semanticId: string;
  readonly recipeId: string;
  readonly inputKind: FieldInputKind;
  readonly inputKey: string;
  readonly optional?: boolean;
  readonly fallbackMeasurement?: keyof SavedDesign["measurements"];
  readonly label: string;
  readonly semanticKind: FieldSemanticKind;
  readonly unit: string;
  readonly referenceFrame: "body" | "finished-garment" | "pattern" | "design-control";
  readonly meaning: string;
  readonly captureBoundary: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly defaultValue: number;
  readonly limitBasis: "existing-ui-guardrail-not-industry-standard";
}

export interface FieldObservation {
  readonly revision: number;
  readonly definitionVersion: typeof FIELD_DEFINITION_VERSION;
  readonly fieldId: string;
  readonly semanticId: string;
  readonly recipeId: string;
  readonly inputKey: string;
  readonly rawValue: string;
  readonly canonicalValue: number | null;
  readonly unit: string;
  readonly semanticKind: FieldSemanticKind;
  readonly provenance: FieldProvenance;
  readonly evidenceStatus: FieldEvidenceStatus;
  readonly validationStatus: FieldValidationStatus;
  readonly sourceLabel: string;
  /** The edit date, not a body-capture date, unless a future capture guide records that separately. */
  readonly recordedAt: string | null;
  readonly styleRevision: number;
  readonly confidence: "NOT_ASSESSED";
}

export interface FieldObservationRecord {
  readonly schemaVersion: typeof FIELD_OBSERVATION_RECORD_VERSION;
  readonly definitionVersion: typeof FIELD_DEFINITION_VERSION;
  readonly styleId: string;
  /** Monotonic append sequence; old observations are never edited or removed. */
  readonly revision: number;
  readonly updatedAt: string;
  readonly observations: readonly FieldObservation[];
}

export type InitialObservationOrigin =
  | "first-run-default"
  | "legacy-save"
  | "existing-local-style"
  | "package-v1"
  | "copied-style";

interface MeasurementSpec {
  readonly id: string;
  readonly kind: FieldSemanticKind;
  readonly frame: FieldDefinition["referenceFrame"];
  readonly meaning: string;
  readonly captureBoundary: string;
  readonly label?: string;
}

const MEASUREMENT_SPECS: Readonly<Partial<Record<string, MeasurementSpec>>> = Object.freeze({
  neck: {
    id: "body.neck-base-girth", kind: "BODY_MEASURE", frame: "body",
    meaning: "Around the base of the neck. The woven shirt uses it to size the neckline.",
    captureBoundary: "The exact line and head position are not settled. Enter your own figure; do not work it out from your chest.",
  },
  chest: {
    id: "body.chest-girth", kind: "BODY_MEASURE", frame: "body",
    meaning: "Around the fullest part you chose of the chest or bust. The neck opening is calculated from it.",
    captureBoundary: "The exact path around the chest is not settled. One measurement does not describe your shape.",
  },
  shoulderWidth: {
    id: "body.shoulder-breadth", kind: "BODY_MEASURE", frame: "body",
    meaning: "Straight across between the outer tips of the shoulder bones.",
    captureBoundary: "The app does not check who took the measurement.",
  },
  bicep: {
    id: "body.upper-arm-girth", kind: "BODY_MEASURE", frame: "body",
    meaning: "Around the upper arm. Used for sleeves.",
    captureBoundary: "The level, side and posture are not settled.",
  },
  length: {
    id: "target.top-hps-to-hem", kind: "GARMENT_MEASURE", frame: "finished-garment",
    meaning: "The finished top length you want, from the high point of the shoulder to the hem.",
    captureBoundary: "This is the garment length, not your height.",
  },
  armholeDepth: {
    id: "pattern.target-underarm-drop", kind: "PATTERN_PARAMETER", frame: "pattern",
    meaning: "How far the underarm sits below the high point of the shoulder on the pattern.",
    captureBoundary: "A pattern setting, not a body measurement.",
    label: "Target underarm drop",
  },
  sleeveLength: {
    id: "target.sleeve-cap-to-hem", kind: "GARMENT_MEASURE", frame: "finished-garment",
    meaning: "The finished sleeve length you want, from the top of the cap to the hem.",
    captureBoundary: "A garment length, not your arm length.",
    label: "Sleeve length (cap to hem target)",
  },
  waist: {
    id: "body.girth-at-wear-line", kind: "BODY_MEASURE", frame: "body",
    meaning: "Around the line where you want the garment to sit.",
    captureBoundary: "Your natural waist and where a lower garment sits may differ.",
  },
  hip: {
    id: "body.girth-at-selected-seat-level", kind: "BODY_MEASURE", frame: "body",
    meaning: "Around the hip or seat at the level you choose.",
    captureBoundary: "One measurement does not describe your shape.",
  },
  hipDepth: {
    id: "body.wear-line-to-hip-level", kind: "BODY_MEASURE", frame: "body",
    meaning: "From your waist line down to the level where you measured the hip.",
    captureBoundary: "Use the same two levels as your waist and hip.",
  },
  crotchDepth: {
    id: "body.seated-waist-to-seat-depth", kind: "BODY_MEASURE", frame: "body",
    meaning: "Measured sitting, from the waist down to the seat.",
    captureBoundary: "The sitting position is not settled. This one value does not set front and back balance.",
  },
  thigh: {
    id: "target.finished-thigh-girth", kind: "GARMENT_MEASURE", frame: "finished-garment",
    meaning: "The finished width you want around the upper thigh.",
    captureBoundary: "A garment width, not your thigh measurement.",
    label: "Target finished thigh girth",
  },
  knee: {
    id: "target.finished-knee-girth", kind: "GARMENT_MEASURE", frame: "finished-garment",
    meaning: "The finished width you want around the knee.",
    captureBoundary: "A garment width, not your knee measurement.",
    label: "Target finished knee girth",
  },
  inseam: {
    id: "target.trouser-finished-inseam", kind: "GARMENT_MEASURE", frame: "finished-garment",
    meaning: "The finished leg length you want, from the crotch seam to the hem.",
    captureBoundary: "A garment length, not your body's inseam.",
    label: "Inseam (finished seam target)",
  },
  ease: {
    id: "style.shared-ease", kind: "STYLE_CONTROL", frame: "design-control",
    meaning: "Room added to the garment. Different garments apply it in different places.",
    captureBoundary: "A design choice, not a body measurement. Check it against your fabric.",
  },
  strapWidth: {
    id: "style.tank-strap-width", kind: "STYLE_CONTROL", frame: "design-control",
    meaning: "The strap, from the neckline edge to where the armhole starts.",
    captureBoundary: "A design choice.",
  },
  neckDrop: {
    id: "style.tank-neck-drop", kind: "STYLE_CONTROL", frame: "design-control",
    meaning: "Extra depth for the front neckline of the tank.",
    captureBoundary: "A design choice, not a body measurement.",
  },
  neckWidthEase: {
    id: "style.tank-neck-width-per-side", kind: "STYLE_CONTROL", frame: "design-control",
    meaning: "Width added to each side of the front and back neckline.",
    captureBoundary: "A design choice, not a neck measurement.",
  },
});

const SHORTS_MEASUREMENT_SPECS: Readonly<Partial<Record<string, MeasurementSpec>>> = Object.freeze({
  crotchDepth: {
    id: "body.seated-waist-to-seat-depth", kind: "BODY_MEASURE", frame: "body",
    meaning: "Measured sitting, from the waist down to the seat. It places the front and back crotch of the shorts.",
    captureBoundary: "The sitting position is not settled. This one value does not set front and back balance.",
  },
  thigh: {
    id: "target.shorts-finished-thigh-girth", kind: "GARMENT_MEASURE", frame: "finished-garment",
    meaning: "The finished width you want around each leg at the upper thigh.",
    captureBoundary: "A garment width, not your thigh measurement.",
    label: "Target finished thigh girth",
  },
});

type JeansMeasurementField = (typeof JEANS_FIELDS)[number];
const JEANS_MEASUREMENT_SPECS: Readonly<Record<JeansMeasurementField, MeasurementSpec>> = Object.freeze({
  waist: {
    id: "body.girth-at-jeans-wear-line", kind: "BODY_MEASURE", frame: "body",
    meaning: "Around the line where you want the jeans to sit.",
    captureBoundary: "Where to take the jeans waist line is not settled.",
  },
  hip: {
    id: "body.girth-at-jeans-seat-level", kind: "BODY_MEASURE", frame: "body",
    meaning: "Around the hip or seat at the level you choose.",
    captureBoundary: "One measurement does not describe your shape.",
  },
  hipDepth: {
    id: "body.jeans-wear-line-to-seat-depth", kind: "BODY_MEASURE", frame: "body",
    meaning: "From your jeans waist line down to where you measured the hip.",
    captureBoundary: "Where this depth starts and ends is not settled.",
  },
  crotchDepth: {
    id: "body.jeans-seated-depth-input", kind: "BODY_MEASURE", frame: "body",
    meaning: "Measured sitting. With the rise settings it places the front and back crotch.",
    captureBoundary: "The sitting position is not settled.",
  },
  thigh: {
    id: "target.jeans-finished-thigh-girth", kind: "GARMENT_MEASURE", frame: "finished-garment",
    meaning: "The finished width you want at the thigh of the jeans.",
    captureBoundary: "A garment width, not your thigh measurement.",
    label: "Target finished thigh girth",
  },
  knee: {
    id: "target.jeans-finished-knee-transition-girth", kind: "GARMENT_MEASURE", frame: "finished-garment",
    meaning: "The finished width you want at the knee of the jeans.",
    captureBoundary: "A garment width, not your knee measurement.",
    label: "Target finished knee-transition girth",
  },
  inseam: {
    id: "target.jeans-crotch-to-hem", kind: "GARMENT_MEASURE", frame: "finished-garment",
    meaning: "The finished leg length you want below the crotch.",
    captureBoundary: "A garment length, not your body's inseam.",
    label: "Crotch-to-hem target",
  },
  ease: {
    id: "style.jeans-shared-ease", kind: "STYLE_CONTROL", frame: "design-control",
    meaning: "Room added at the waist and seat. Thigh and knee have their own settings.",
    captureBoundary: "A design choice, not a body measurement. Check it against your fabric.",
  },
});

const CREWNECK_MEASUREMENT_SPECS: Readonly<Partial<Record<string, MeasurementSpec>>> = Object.freeze({
  neckDrop: {
    id: "style.crewneck-front-neck-depth",
    kind: "STYLE_CONTROL",
    frame: "design-control",
    meaning: "Extra depth for the front crew neckline.",
    captureBoundary: "A design choice, not a body measurement.",
    label: "Front neckline depth adjustment",
  },
  neckWidthEase: {
    id: "style.crewneck-neckline-width-per-side",
    kind: "STYLE_CONTROL",
    frame: "design-control",
    meaning: "Width added to each side of the front and back crew neckline.",
    captureBoundary: "A design choice, not a neck measurement.",
    label: "Per-side neckline width adjustment",
  },
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROVENANCE = new Set<FieldProvenance>([
  "USER_CAPTURED", "USER_SELECTED", "PRESET", "INHERITED", "CALCULATED", "SUPPLIER",
  "SAMPLE_ACTUAL", "IMAGE_OBSERVED", "UNRESOLVED",
]);
const EVIDENCE = new Set<FieldEvidenceStatus>(["UNCONFIRMED", "USER_CONFIRMED", "SOURCE_CONFIRMED", "SAMPLE_MEASURED", "CONFLICT"]);
const SEMANTIC_KINDS = new Set<FieldSemanticKind>(["BODY_MEASURE", "GARMENT_MEASURE", "FINISHED_POM", "PATTERN_PARAMETER", "STYLE_CONTROL"]);
const definitionsByRecipe = new Map<string, readonly FieldDefinition[]>();
const OPTIONAL_INHERITANCE_SOURCE = "Optional control is unset and inherits the shared measurement; it is not an independent user selection or fit validation.";
const OPTIONAL_INACTIVE_SOURCE = "Optional control is not selected; its software default is inactive and is not an independent user selection or fit validation.";

function optionDefinitionsForRecipe(recipe: GarmentRecipe) {
  return recipe.name === "trouser" ? TROUSER_OPTION_DEFINITIONS : recipe.options ?? [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validTimestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(Date.parse(value)).toISOString() === value;
}

function isUnsetOptional(design: SavedDesign, definition: FieldDefinition): boolean {
  return definition.inputKind === "option" && definition.optional === true
    && !Object.prototype.hasOwnProperty.call(design.garmentOptions[definition.recipeId] ?? {}, definition.inputKey);
}

function isInheritedOptional(design: SavedDesign, definition: FieldDefinition): boolean {
  return definition.fallbackMeasurement !== undefined && isUnsetOptional(design, definition);
}

function currentValue(design: SavedDesign, definition: FieldDefinition): number {
  if (definition.inputKind === "measurement") {
    return design.measurements[definition.inputKey as keyof SavedDesign["measurements"]];
  }
  const options = design.garmentOptions[definition.recipeId] ?? {};
  const current = options[definition.inputKey];
  if (isUnsetOptional(design, definition) && definition.fallbackMeasurement) {
    const inherited = design.measurements[definition.fallbackMeasurement];
    if (typeof inherited === "number" && Number.isFinite(inherited)) return inherited;
  }
  return typeof current === "number" && Number.isFinite(current) ? current : definition.defaultValue;
}

function validationStatus(
  definition: Pick<FieldDefinition, "min" | "max" | "optional" | "fallbackMeasurement">,
  rawValue: string,
  value: number | null,
  provenance?: FieldProvenance,
  sourceText?: string,
): FieldValidationStatus {
  const inheritedControl = definition.optional && definition.fallbackMeasurement !== undefined
    && provenance === "INHERITED" && sourceText === OPTIONAL_INHERITANCE_SOURCE
    ? FIELDS.find((field) => field.id === definition.fallbackMeasurement)
    : undefined;
  const min = inheritedControl?.min ?? definition.min;
  const max = inheritedControl?.max ?? definition.max;
  return value !== null && Number.isFinite(value) && value >= min && value <= max
    && rawValue.trim() !== "" && Number.isFinite(Number(rawValue))
    ? "VALID" : "INVALID";
}

/** Screen wording for a stored value source. The stored text is not changed. */
export function sourceLabelText(stored: string): string {
  if (stored === OPTIONAL_INHERITANCE_SOURCE) return "Not set. It follows the shared measurement.";
  if (stored === OPTIONAL_INACTIVE_SOURCE) return "Not selected, so it has no effect.";
  if (stored.startsWith("Built-in digital starting value")) return "A starting value, not your measurement.";
  if (stored.startsWith("Imported legacy SaveFile") || stored.startsWith("Existing local style predates")
    || stored.startsWith("Imported package version 1")) return "Carried over from earlier work. Where it came from was not recorded.";
  if (stored.startsWith("Inherited from another local style")) return "Copied from another style.";
  if (stored.startsWith("The shared legacy control value")) return "Carried over from another garment, where it meant something different. Check it.";
  if (stored.startsWith("Value entered or selected in the InfiniDrip control")) return "Entered or chosen here.";
  if (stored.startsWith("Value carried by the current design") || stored.startsWith("Saved design value differs")) {
    return "This value was carried over from your design; no one has confirmed it.";
  }
  return stored;
}

function sourceLabel(origin: InitialObservationOrigin): string {
  switch (origin) {
    case "first-run-default": return "Built-in digital starting value; not a user measurement or fit validation.";
    case "legacy-save": return "Imported legacy SaveFile; the original value source and capture method were not recorded.";
    case "existing-local-style": return "Existing local style predates field provenance; the original value source and capture method were not recorded.";
    case "package-v1": return "Imported package version 1 did not record field provenance, source, or capture date.";
    case "copied-style": return "Inherited from another local style; the inherited value is not independently captured or fit validated.";
  }
}

function initialProvenance(origin: InitialObservationOrigin): FieldProvenance {
  if (origin === "first-run-default") return "PRESET";
  if (origin === "copied-style") return "INHERITED";
  return "UNRESOLVED";
}

function makeObservation(
  definition: FieldDefinition,
  revision: number,
  rawValue: string,
  canonicalValue: number | null,
  provenance: FieldProvenance,
  sourceText: string,
  recordedAt: string | null,
  styleRevision: number,
  evidenceStatus: FieldEvidenceStatus = "UNCONFIRMED",
): FieldObservation {
  return {
    revision,
    definitionVersion: FIELD_DEFINITION_VERSION,
    fieldId: definition.id,
    semanticId: definition.semanticId,
    recipeId: definition.recipeId,
    inputKey: definition.inputKey,
    rawValue,
    canonicalValue,
    unit: definition.unit,
    semanticKind: definition.semanticKind,
    provenance,
    evidenceStatus,
    validationStatus: validationStatus(definition, rawValue, canonicalValue, provenance, sourceText),
    sourceLabel: sourceText,
    recordedAt,
    styleRevision,
    confidence: "NOT_ASSESSED",
  };
}

function observationKeys(value: Record<string, unknown>): boolean {
  const keys = ["revision", "definitionVersion", "fieldId", "semanticId", "recipeId", "inputKey", "rawValue", "canonicalValue", "unit", "semanticKind", "provenance", "evidenceStatus", "validationStatus", "sourceLabel", "recordedAt", "styleRevision", "confidence"];
  return Object.keys(value).length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

export function getFieldDefinitions(recipeId: string, starterEntryId?: string | null): readonly FieldDefinition[] {
  const cacheKey = [recipeId, starterEntryId === undefined ? "all" : starterEntryId ?? "none"].join("|");
  const cached = definitionsByRecipe.get(cacheKey);
  if (cached) return cached;
  const recipe = GARMENTS.find((item) => item.name === recipeId);
  if (!recipe) return [];
  const definitions: FieldDefinition[] = [];
  for (const inputKey of recipe.fields) {
    const control = FIELDS.find((field) => field.id === inputKey);
    const spec = recipe.name === "jeans"
      ? JEANS_MEASUREMENT_SPECS[inputKey as JeansMeasurementField]
      : recipe.name === "shorts"
      ? SHORTS_MEASUREMENT_SPECS[inputKey] ?? MEASUREMENT_SPECS[inputKey]
      : recipe.name === "crewneck"
        ? CREWNECK_MEASUREMENT_SPECS[inputKey] ?? MEASUREMENT_SPECS[inputKey]
        : MEASUREMENT_SPECS[inputKey];
    if (!control || !spec) continue;
    const semanticId = inputKey === "length" && recipe.name === "skirt"
      ? "target.skirt-waistline-to-hem"
      : spec.id;
    const meaning = inputKey === "length" && recipe.name === "skirt"
      ? "The finished skirt length you want, from the waistline to the hem."
      : spec.meaning;
    const captureBoundary = inputKey === "length" && recipe.name === "skirt"
      ? "This is the garment length, not your height. Lengths above 100 cm are not available yet."
      : spec.captureBoundary;
    definitions.push({
      id: semanticId,
      semanticId,
      recipeId: recipe.name,
      inputKind: "measurement",
      inputKey,
      label: spec.label ?? control.label,
      semanticKind: spec.kind,
      unit: "cm",
      referenceFrame: spec.frame,
      meaning,
      captureBoundary,
      min: control.min,
      max: control.max,
      step: control.step,
      defaultValue: STANDARD_M[inputKey as keyof typeof STANDARD_M],
      limitBasis: "existing-ui-guardrail-not-industry-standard",
    });
  }
  for (const option of optionDefinitionsForRecipe(recipe)) {
    if (option.appliesToStarterEntryId !== undefined && starterEntryId !== undefined
      && option.appliesToStarterEntryId !== starterEntryId) continue;
    const slug = option.id.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
    definitions.push({
      id: `style.${recipe.name}.${slug}`,
      semanticId: `style.${recipe.name}.${slug}`,
      recipeId: recipe.name,
      inputKind: "option",
      inputKey: option.id,
      label: option.label,
      semanticKind: "STYLE_CONTROL",
      unit: option.unit ?? "cm",
      referenceFrame: "design-control",
      meaning: option.help ?? `${option.label}: a ${recipe.label} design setting.`,
      captureBoundary: "A design choice you can change.",
      min: option.min,
      max: option.max,
      step: option.step,
      defaultValue: option.defaultValue,
      ...(option.optional ? { optional: true } : {}),
      ...(option.fallbackMeasurement ? { fallbackMeasurement: option.fallbackMeasurement } : {}),
      limitBasis: "existing-ui-guardrail-not-industry-standard",
    });
  }
  const result = Object.freeze(definitions.map((definition) => Object.freeze(definition)));
  definitionsByRecipe.set(cacheKey, result);
  return result;
}

export function getAllFieldDefinitions(): readonly FieldDefinition[] {
  return GARMENTS.flatMap((recipe) => getFieldDefinitions(recipe.name));
}

/** Capture covers required generic inputs; scoped controls stay with the saved design seed. */
export function getCaptureFieldDefinitions(recipeId: string): readonly FieldDefinition[] {
  const recipe = GARMENTS.find((candidate) => candidate.name === recipeId);
  // Custom-size capture starts from a saved design seed. Starter-scoped
  // topology and style-scoped construction controls remain part of that seed
  // instead of being recaptured as generic inputs for an unbound custom style.
  const optionDefinitions = recipe ? optionDefinitionsForRecipe(recipe) : [];
  const nonGenericOptions = new Set(optionDefinitions
    .filter((option) => option.appliesToStarterEntryId !== undefined || option.appliesToStyle !== undefined)
    .map((option) => option.id));
  return getFieldDefinitions(recipeId).filter((definition) => !definition.optional
    && !(definition.inputKind === "option" && nonGenericOptions.has(definition.inputKey)));
}

export function getFieldDefinition(recipeId: string, inputKey: string, inputKind?: FieldInputKind, starterEntryId?: string | null): FieldDefinition | undefined {
  return getFieldDefinitions(recipeId, starterEntryId).find((definition) => definition.inputKey === inputKey
    && (inputKind === undefined || definition.inputKind === inputKind));
}

export function createFieldObservationRecord(
  style: StyleRecord,
  recordedAt: string,
  origin: InitialObservationOrigin,
): FieldObservationRecord {
  if (!validTimestamp(recordedAt)) throw new Error("Field observation timestamp must be canonical UTC ISO time.");
  const starterEntryId = style.design.workspace.starterOrigin?.entryId ?? null;
  const observations = getFieldDefinitions(style.recipeId, starterEntryId).map((definition, index) => {
    const value = currentValue(style.design, definition);
    const raw = String(value);
    const inherited = isInheritedOptional(style.design, definition);
    const inactiveOptional = isUnsetOptional(style.design, definition) && !inherited;
    return makeObservation(definition, index + 1, raw, value,
      inherited ? "INHERITED" : inactiveOptional ? "UNRESOLVED" : initialProvenance(origin),
      inherited ? OPTIONAL_INHERITANCE_SOURCE : inactiveOptional ? OPTIONAL_INACTIVE_SOURCE : sourceLabel(origin),
      origin === "first-run-default" ? recordedAt : null, style.revision);
  });
  return {
    schemaVersion: FIELD_OBSERVATION_RECORD_VERSION,
    definitionVersion: FIELD_DEFINITION_VERSION,
    styleId: style.id,
    revision: observations.length,
    updatedAt: recordedAt,
    observations,
  };
}

/**
 * Creates the initial observation history for a custom style from the exact
 * selected readings in its guided capture. Captured source metadata remains
 * in the capture record; body capture dates are not promoted to qualified
 * measurement dates here.
 */
export function createFieldObservationRecordFromCapture(
  style: StyleRecord,
  recordedAt: string,
  session: MeasurementCaptureSession,
): FieldObservationRecord {
  if (!validTimestamp(recordedAt) || session.recipeId !== style.recipeId || session.styleId !== style.id) {
    throw new Error("A ready recipe-matched capture is required to create field history.");
  }
  const definitions = getCaptureFieldDefinitions(style.recipeId);
  if (definitions.length === 0 || definitions.length !== session.fields.length) {
    throw new Error("The capture does not exactly cover the style's current recipe inputs.");
  }
  const unresolved = definitions.some((definition, index) => {
    const field = session.fields[index];
    const reading = field?.readings.find((candidate) => candidate.id === field.selectedReadingId);
    return !field || field.fieldId !== definition.id || !reading || reading.canonicalValue === null
      || !Number.isFinite(reading.canonicalValue) || reading.rawValue.trim() === ""
      || reading.evidenceStatus === "CONFLICT"
      || reading.canonicalValue < definition.min || reading.canonicalValue > definition.max;
  });
  if (unresolved) throw new Error("Resolve every measurement and construction field before creating its field history.");
  const observations = definitions.map((definition, index) => {
    const field = session.fields[index];
    const reading = field?.readings.find((candidate) => candidate.id === field.selectedReadingId);
    if (!field || field.fieldId !== definition.id || !reading
      || field.inputKey !== definition.inputKey || field.inputKind !== definition.inputKind
      || field.semanticId !== definition.semanticId || field.semanticKind !== definition.semanticKind
      || reading.canonicalValue === null || !Number.isFinite(reading.canonicalValue)
      || reading.evidenceStatus === "CONFLICT"
      || (reading.provenance !== "USER_CAPTURED" && reading.provenance !== "USER_SELECTED" && reading.provenance !== "PRESET")
      || (reading.provenance === "USER_CAPTURED" && definition.semanticKind !== "BODY_MEASURE")
      || (reading.provenance === "USER_SELECTED" && definition.semanticKind === "BODY_MEASURE")
      || currentValue(style.design, definition) !== reading.canonicalValue) {
      throw new Error(`The selected capture for ${definition.label} does not match the saved custom style.`);
    }
    return makeObservation(
      definition,
      index + 1,
      // Field history stores numbers in its declared canonical unit. The capture
      // retains the exact entered value and unit (for example 40 in = 101.6 cm).
      reading.enteredUnit === definition.unit ? reading.rawValue : String(reading.canonicalValue),
      reading.canonicalValue,
      reading.provenance,
      reading.sourceLabel,
      null,
      style.revision,
      reading.evidenceStatus,
    );
  });
  return {
    schemaVersion: FIELD_OBSERVATION_RECORD_VERSION,
    definitionVersion: FIELD_DEFINITION_VERSION,
    styleId: style.id,
    revision: observations.length,
    updatedAt: recordedAt,
    observations,
  };
}

// Slice 895 (f2e0fe6d) removed these controls from Tee recipe inputs. These
// definitions are only used when reading history; current controls stay unchanged.
const RETIRED_V1_OBSERVATION_DEFINITIONS: readonly Pick<FieldDefinition,
  "id" | "semanticId" | "recipeId" | "inputKey" | "unit" | "semanticKind" | "min" | "max">[] = [
  { id: "style.tee.tee-neckband-length-percent", semanticId: "style.tee.tee-neckband-length-percent",
    recipeId: "tee", inputKey: "teeNeckbandLengthPercent", unit: "%", semanticKind: "STYLE_CONTROL", min: 75, max: 90 },
  { id: "style.tee.tee-neckband-finished-width-cm", semanticId: "style.tee.tee-neckband-finished-width-cm",
    recipeId: "tee", inputKey: "teeNeckbandFinishedWidthCm", unit: "cm", semanticKind: "STYLE_CONTROL", min: 1.5, max: 3 },
];

export function parseFieldObservationRecord(value: unknown): { readonly ok: true; readonly value: FieldObservationRecord } | { readonly ok: false; readonly error: string } {
  const fail = (error: string) => ({ ok: false as const, error });
  if (!isRecord(value)) return fail("Field observation record must be an object.");
  const recordKeys = ["schemaVersion", "definitionVersion", "styleId", "revision", "updatedAt", "observations"];
  if (Object.keys(value).length !== recordKeys.length || !recordKeys.every((key) => Object.prototype.hasOwnProperty.call(value, key))) {
    return fail("Field observation record fields are incomplete or unknown.");
  }
  if (value.schemaVersion !== FIELD_OBSERVATION_RECORD_VERSION || value.definitionVersion !== FIELD_DEFINITION_VERSION) {
    return fail("Unsupported field observation or definition version.");
  }
  if (typeof value.styleId !== "string" || !UUID.test(value.styleId) || !Number.isSafeInteger(value.revision) || (value.revision as number) < 0
    || !validTimestamp(value.updatedAt) || !Array.isArray(value.observations)
    || value.observations.length > FIELD_OBSERVATION_MAX_ENTRIES) {
    return fail("Field observation record identity, revision, timestamp, or history is invalid.");
  }
  let priorRevision = 0;
  for (const entry of value.observations) {
    if (!isRecord(entry) || !observationKeys(entry)) return fail("Field observation fields are incomplete or unknown.");
    const revision = entry.revision;
    if (!Number.isSafeInteger(revision) || (revision as number) <= priorRevision || (revision as number) > (value.revision as number)) {
      return fail("Field observation revisions must be strictly increasing within the record.");
    }
    priorRevision = revision as number;
    const matchesIdentity = (candidate: Pick<FieldDefinition, "id" | "semanticId" | "recipeId" | "inputKey">) =>
      candidate.recipeId === entry.recipeId && candidate.id === entry.fieldId
      && candidate.semanticId === entry.semanticId && candidate.inputKey === entry.inputKey;
    const definition = getFieldDefinitions(String(entry.recipeId)).find(matchesIdentity)
      ?? (entry.definitionVersion === 1 ? RETIRED_V1_OBSERVATION_DEFINITIONS.find(matchesIdentity) : undefined);
    const rawNumber = typeof entry.rawValue === "string" && entry.rawValue.trim() !== ""
      ? Number(entry.rawValue)
      : null;
    const rawCanonical = rawNumber !== null && Number.isFinite(rawNumber) ? rawNumber : null;
    if (!definition || entry.definitionVersion !== FIELD_DEFINITION_VERSION
      || entry.unit !== definition.unit || entry.semanticKind !== definition.semanticKind
      || typeof entry.rawValue !== "string" || entry.rawValue.length > 4096
      || (entry.canonicalValue !== null && (typeof entry.canonicalValue !== "number" || !Number.isFinite(entry.canonicalValue)))
      || entry.canonicalValue !== rawCanonical
      || !SEMANTIC_KINDS.has(entry.semanticKind as FieldSemanticKind)
      || !PROVENANCE.has(entry.provenance as FieldProvenance)
      || !EVIDENCE.has(entry.evidenceStatus as FieldEvidenceStatus)
      || !["VALID", "INVALID"].includes(String(entry.validationStatus))
      || typeof entry.sourceLabel !== "string" || entry.sourceLabel.length === 0 || entry.sourceLabel.length > 500
      || (entry.recordedAt !== null && !validTimestamp(entry.recordedAt))
      || !Number.isSafeInteger(entry.styleRevision) || (entry.styleRevision as number) < 1
      || entry.confidence !== "NOT_ASSESSED"
      || entry.validationStatus !== validationStatus(definition, entry.rawValue, entry.canonicalValue as number | null,
        entry.provenance as FieldProvenance, entry.sourceLabel as string)) {
    return fail("Field observation value, source, semantic definition, or validation status is invalid.");
    }
  }
  if (priorRevision !== value.revision) return fail("Field observation record revision does not match its append history.");
  return { ok: true, value: value as unknown as FieldObservationRecord };
}

export function currentFieldObservation(
  record: FieldObservationRecord | undefined,
  definition: FieldDefinition,
): FieldObservation | undefined {
  if (!record) return undefined;
  for (let index = record.observations.length - 1; index >= 0; index -= 1) {
    const observation = record.observations[index];
    if (observation.fieldId === definition.id && observation.recipeId === definition.recipeId) return observation;
  }
  return undefined;
}

function recoveryRawValue(payload: RecoveryPayload, definition: FieldDefinition): { raw: string; value: number | null; inherited: boolean } {
  let raw = "";
  if (definition.inputKind === "measurement") {
    const captured = payload.rawMeasurements[definition.inputKey as keyof typeof payload.rawMeasurements];
    const stored = payload.measurements[definition.inputKey];
    raw = captured === undefined ? stored === null ? "" : String(stored) : captured;
  } else {
    const captured = payload.rawOptions[definition.recipeId]?.[definition.inputKey];
    const options = payload.garmentOptions[definition.recipeId] ?? {};
    const stored = options[definition.inputKey];
    const storedExplicitly = Object.prototype.hasOwnProperty.call(options, definition.inputKey);
    if (definition.optional && definition.fallbackMeasurement && !storedExplicitly
      && (captured === undefined || captured.trim() === "")) {
      const inherited = payload.measurements[definition.fallbackMeasurement];
      const value = typeof inherited === "number" && Number.isFinite(inherited) ? inherited : null;
      return { raw: value === null ? "" : String(value), value, inherited: true };
    }
    raw = captured === undefined
      ? storedExplicitly
        ? stored === null ? "" : String(stored)
        : String(definition.defaultValue)
      : captured;
  }
  const number = raw.trim() === "" ? null : Number(raw);
  return { raw, value: number !== null && Number.isFinite(number) ? number : null, inherited: false };
}

function priorMeaningForInput(record: FieldObservationRecord, definition: FieldDefinition): FieldObservation | undefined {
  for (let index = record.observations.length - 1; index >= 0; index -= 1) {
    const observation = record.observations[index];
    if (observation.inputKey === definition.inputKey && observation.fieldId !== definition.id) return observation;
  }
  return undefined;
}

function appendOne(
  record: FieldObservationRecord,
  definition: FieldDefinition,
  rawValue: string,
  canonicalValue: number | null,
  recordedAt: string,
  styleRevision: number,
  provenance: FieldProvenance,
  source: string,
  evidenceStatus: FieldEvidenceStatus = "UNCONFIRMED",
): FieldObservationRecord {
  const revision = record.revision + 1;
  const observation = makeObservation(definition, revision, rawValue, canonicalValue, provenance, source,
    recordedAt, styleRevision, evidenceStatus);
  return {
    ...record,
    revision,
    updatedAt: recordedAt,
    observations: [...record.observations, observation],
  };
}

function provenanceForUserEdit(definition: FieldDefinition): FieldProvenance {
  return definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED";
}

export function appendRecoveryFieldObservations(
  record: FieldObservationRecord,
  style: StyleRecord,
  payload: RecoveryPayload,
  recordedAt: string,
  changedInput?: FieldInputReference,
): FieldObservationRecord {
  if (record.styleId !== style.id || !validTimestamp(recordedAt)) {
    throw new Error("Field observations must match the style and use a canonical UTC timestamp.");
  }
  const starterEntryId = payload.workspace.starterOrigin?.entryId ?? null;
  if (changedInput && (changedInput.recipeId !== payload.workspace.garment
    || !getFieldDefinition(changedInput.recipeId, changedInput.inputKey, changedInput.inputKind, starterEntryId))) {
    throw new Error("The changed input must be defined by the active recipe.");
  }
  let next = record;
  for (const definition of getFieldDefinitions(payload.workspace.garment, starterEntryId)) {
    const { raw, value, inherited } = recoveryRawValue(payload, definition);
    const current = currentFieldObservation(next, definition);
    const directlyChanged = changedInput?.recipeId === definition.recipeId
      && changedInput.inputKind === definition.inputKind && changedInput.inputKey === definition.inputKey;
    const requestedProvenance = inherited ? "INHERITED" : directlyChanged ? provenanceForUserEdit(definition) : undefined;
    if (current?.rawValue === raw && current.canonicalValue === value
      && (!requestedProvenance || current.provenance === requestedProvenance)) continue;
    const oldMeaning = current ? undefined : priorMeaningForInput(next, definition);
    if (inherited) {
      next = appendOne(next, definition, raw, value, recordedAt, style.revision,
        "INHERITED", OPTIONAL_INHERITANCE_SOURCE);
    } else if (!directlyChanged && oldMeaning) {
      next = appendOne(next, definition, raw, value, recordedAt, style.revision,
        "UNRESOLVED", "The shared legacy control value carried across recipes has a different reference meaning; review it.");
    } else if (directlyChanged) {
      next = appendOne(next, definition, raw, value, recordedAt, style.revision,
        provenanceForUserEdit(definition), "Value entered or selected in the InfiniDrip control; capture method and fit remain unassessed.");
    } else {
      next = appendOne(next, definition, raw, value, recordedAt, style.revision,
        "UNRESOLVED", "Value carried by the current design or recovery; a field-specific user edit was not recorded.");
    }
  }
  return next;
}

export function reconcileDesignFieldObservations(
  record: FieldObservationRecord,
  style: StyleRecord,
  design: SavedDesign,
  recordedAt: string,
): FieldObservationRecord {
  if (record.styleId !== style.id || !validTimestamp(recordedAt)) {
    throw new Error("Field observations must match the style and use a canonical UTC timestamp.");
  }
  let next = record;
  const starterEntryId = design.workspace.starterOrigin?.entryId ?? null;
  for (const definition of getFieldDefinitions(design.workspace.garment, starterEntryId)) {
    const value = currentValue(design, definition);
    const current = currentFieldObservation(next, definition);
    const unsetOptional = isUnsetOptional(design, definition);
    const inherited = isInheritedOptional(design, definition);
    const inactiveOptional = unsetOptional && !inherited;
    const staleInheritance = current?.provenance === "INHERITED" && !inherited;
    if (current?.canonicalValue === value && current.validationStatus === "VALID"
      && !staleInheritance && (!inherited || current.provenance === "INHERITED")) continue;
    const oldMeaning = current ? undefined : priorMeaningForInput(next, definition);
    const source = inherited ? OPTIONAL_INHERITANCE_SOURCE : inactiveOptional ? OPTIONAL_INACTIVE_SOURCE : oldMeaning
      ? "The shared legacy control value carried across recipes has a different reference meaning; review it."
      : "Saved design value differs from its observation; the specific input event or source was not recorded.";
    next = appendOne(next, definition, String(value), value, recordedAt, style.revision,
      inherited ? "INHERITED" : "UNRESOLVED", source);
  }
  return next;
}

export function remapFieldObservationStyleId(record: FieldObservationRecord, styleId: string): FieldObservationRecord {
  if (!UUID.test(styleId)) throw new Error("Field observation copy requires a valid style ID.");
  return { ...record, styleId };
}

export function assertRecipeFieldCoverage(recipes: readonly GarmentRecipe[] = GARMENTS): void {
  for (const recipe of recipes) {
    const definitions = getFieldDefinitions(recipe.name);
    const expectedMeasurements = recipe.fields.length;
    const expectedOptions = optionDefinitionsForRecipe(recipe).length;
    if (definitions.length !== expectedMeasurements + expectedOptions
      || new Set(definitions.map((definition) => `${definition.inputKind}/${definition.inputKey}`)).size !== definitions.length) {
      throw new Error(`${recipe.name} field definitions do not exactly cover its recipe inputs.`);
    }
  }
}

export function fieldDefinitionById(fieldId: string): FieldDefinition | undefined {
  return getAllFieldDefinitions().find((definition) => definition.id === fieldId);
}

export function isKnownFieldProvenance(value: unknown): value is FieldProvenance {
  return PROVENANCE.has(value as FieldProvenance);
}
