// Screen words for text that a technical specification record stores. The record keeps its
// own wording (saved data and exported files depend on it); only what is drawn changes.
// The cover-field states and the steps below are derived in
// slice-1347-check-export/correction/integrate/COVER-STATES.md from the save rules in
// tech-pack-records.ts parseField.

import { isMakerCoverField } from "./tech-pack-records";

/** The reason and next action a new record stores on every empty cover field. */
export const EMPTY_COVER_REASON = "No sourced T01 cover value exists in the source style record.";
export const EMPTY_COVER_ACTION = "Review and enter this cover value in the tech-pack editor.";

/** What each cover field is called on screen, by its stored field id. */
const COVER_FIELD_NAMES: Readonly<Record<string, string>> = {
  "cover.styleCode": "style code",
  "cover.styleName": "style name",
  "cover.ownerLabel": "owner",
  "cover.intendedUse": "intended use",
  "cover.baseSizeId": "base size",
  "cover.measurementUnit": "measurement unit",
};

export type SourceDetailKey = "capturedBy" | "capturedAt" | "method" | "sourceRef" | "ruleId" | "ruleVersion" | "inputRefs" | "evidenceRefs" | "unit" | "inheritedFrom";

/** Details each Source needs before the record parser accepts a value (tech-pack-records.ts 405–426). */
export const SOURCE_DETAILS_BY_SOURCE: Readonly<Record<string, readonly SourceDetailKey[]>> = {
  USER_CAPTURED: ["capturedBy", "capturedAt", "method"],
  USER_SELECTED: ["capturedBy", "capturedAt", "method"],
  PRESET: ["sourceRef", "ruleId", "ruleVersion"],
  CALCULATED: ["inputRefs", "ruleId", "ruleVersion", "unit"],
  INHERITED: ["inheritedFrom"],
  SUPPLIER: ["sourceRef", "evidenceRefs", "capturedBy", "capturedAt"],
  SAMPLE_ACTUAL: ["sourceRef", "method", "evidenceRefs", "capturedBy", "capturedAt"],
  IMAGE_OBSERVED: ["sourceRef", "method", "evidenceRefs", "capturedBy", "capturedAt"],
};

/** The controls those details are entered in, as the editor labels them. */
const DETAIL_CONTROLS: Readonly<Record<SourceDetailKey, string>> = {
  capturedBy: "Captured by",
  capturedAt: "Captured at",
  method: "Method",
  sourceRef: "Source reference",
  ruleId: "Rule ID",
  ruleVersion: "Rule version",
  inputRefs: "Input references",
  evidenceRefs: "Evidence references",
  unit: "Unit",
  inheritedFrom: "Inherited version ID and original source type",
};

/** Where the sentence is read: beside the cover field itself, or on another screen. */
export type CoverTextPlace = "cover" | "elsewhere";

/** What the words depend on: the field as it stands (a draft on the Cover and Measurements
 *  screens, the saved version in the pack reader). A property that is not given is taken as
 *  already in order, except Validation status, which defaults to "Needs correction". */
export interface CoverFieldState {
  readonly fieldId: string;
  readonly value: unknown;
  readonly provenance?: string;
  readonly evidenceStatus?: string;
  readonly validationStatus?: string;
  readonly unit?: string | null;
  readonly method?: string | null;
  readonly sourceRef?: string | null;
  readonly capturedBy?: string | null;
  readonly capturedAt?: string | null;
  readonly ruleId?: string | null;
  readonly ruleVersion?: string | null;
  readonly inputRefs?: readonly string[];
  readonly evidenceRefs?: readonly string[];
  readonly inheritedFrom?: unknown;
}

interface CoverStep {
  /** The fact this step settles, said when it is the first step left. */
  readonly reason: string;
  readonly cover: string;
  readonly elsewhere: string;
  /** The control sits in the field's "Source, evidence and validation details" disclosure. */
  readonly inDetails: boolean;
}

const isEmptyValue = (value: unknown): boolean =>
  value === null || value === undefined || (typeof value === "string" && value.trim().length === 0);

const listed = (names: readonly string[]): string =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

function missingDetails(field: CoverFieldState, provenance: string): SourceDetailKey[] {
  return (SOURCE_DETAILS_BY_SOURCE[provenance] ?? []).filter((key) => {
    const value = (field as unknown as Record<string, unknown>)[key];
    return value === null || (Array.isArray(value) && value.length === 0);
  });
}

/** The steps that remain before this cover field is complete, in the order to do them. */
function coverSteps(field: CoverFieldState): CoverStep[] {
  const name = COVER_FIELD_NAMES[field.fieldId];
  const it = name ? `this ${name}` : "this value";
  const steps: CoverStep[] = [];
  const empty = isEmptyValue(field.value);
  const provenance = field.provenance ?? (field.value === null || field.value === undefined ? "UNRESOLVED" : undefined);
  if (empty) {
    steps.push({ reason: name ? `No ${name} has been entered for this style yet.` : "No value has been entered for this style yet.",
      cover: "type it in", elsewhere: "enter it", inDetails: false });
  }
  if (provenance === "UNRESOLVED" || provenance === "CALCULATED") {
    steps.push(provenance === "UNRESOLVED"
      ? { reason: `${capital(it)} has no source yet.`, cover: "choose where it came from in Source", elsewhere: "choose where it came from in Source", inDetails: false }
      : { reason: `Calculated can't be saved for a text value like ${it}.`, cover: "choose a Source other than Calculated", elsewhere: "choose a Source other than Calculated", inDetails: false });
    steps.push({ reason: "", cover: "add the details it asks for", elsewhere: "add the details it asks for", inDetails: false });
  }
  if (field.unit !== null && field.unit !== undefined) {
    steps.push({ reason: `A text value like ${it} can't have a unit.`, cover: "clear Unit", elsewhere: "clear its Unit", inDetails: true });
  }
  if (provenance !== undefined && provenance !== "UNRESOLVED" && provenance !== "CALCULATED") {
    const missing = missingDetails(field, provenance);
    if (missing.length > 0) {
      const reason = `${capital(it)} still needs its ${listed(missing.map((key) => DETAIL_CONTROLS[key]))}.`;
      // For your own entry, Method sits beside the value; everything else is in the details.
      const beside: SourceDetailKey[] = !isMakerCoverField(field.fieldId) && (provenance === "USER_CAPTURED" || provenance === "USER_SELECTED")
        ? missing.filter((key) => key === "method") : [];
      const inDetails = missing.filter((key) => !beside.includes(key));
      if (beside.length > 0) steps.push({ reason, cover: "say how you got it in Method", elsewhere: "say how you got it in Method", inDetails: false });
      if (inDetails.length > 0) {
        const text = `add its ${listed(inDetails.map((key) => DETAIL_CONTROLS[key]))}`;
        steps.push({ reason, cover: text, elsewhere: text, inDetails: true });
      }
    }
  }
  // "Measured on a sample" evidence saves only with that Source (tech-pack-records.ts 397). While the
  // Source is still to be chosen, the step refers to the one the person is about to choose.
  if (field.evidenceStatus === "SAMPLE_MEASURED" && provenance !== undefined && provenance !== "SAMPLE_ACTUAL") {
    const source = provenance === "UNRESOLVED" || provenance === "CALCULATED" ? "that Source" : "the Source";
    steps.push({ reason: "Evidence “Measured on a sample” needs the Source “Measured on a sample”.",
      cover: `change Evidence status to match ${source}`, elsewhere: `change its Evidence status to match ${source}`, inDetails: true });
  }
  if (field.evidenceStatus === "CONFLICT") {
    steps.push({ reason: `The sources for ${it} disagree.`,
      cover: "change Evidence status from Sources disagree to what you found", elsewhere: "change Evidence status from Sources disagree to what you found", inDetails: true });
  }
  if ((field.validationStatus ?? "INVALID") === "INVALID") {
    steps.push({ reason: `${capital(it)} is entered but not marked valid yet.`,
      cover: "set Validation status to Valid", elsewhere: "set its Validation status to Valid", inDetails: true });
  }
  return steps;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function joined(parts: readonly string[]): string {
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")}, then ${parts[parts.length - 1]}`;
}

/** The note for a cover field that still carries the stored default text: why it is open and
 *  every remaining step in order. Null when nothing is left to do. */
export function coverFieldText(field: CoverFieldState, place: CoverTextPlace): { readonly reason: string; readonly action: string } | null {
  const steps = coverSteps(field);
  if (steps.length === 0) return null;
  const reason = steps.find((step) => step.reason.length > 0)!.reason;
  if (place === "elsewhere") return { reason, action: `Under Cover and materials, ${joined(steps.map((step) => step.elsewhere))}.` };
  let located = false;
  const parts = steps.map((step) => {
    if (!step.inDetails || located) return step.cover;
    located = true;
    return `${step.cover} in its source, evidence and validation details`;
  });
  return { reason, action: `${capital(joined(parts))}.` };
}

/** The screen sentence for a stored cover reason; any other reason is shown as it is. */
export function coverReasonText(stored: string, field: CoverFieldState): string {
  if (stored !== EMPTY_COVER_REASON) return stored;
  const name = COVER_FIELD_NAMES[field.fieldId];
  return coverFieldText(field, "elsewhere")?.reason ?? `Nothing more is needed for ${name ? `this ${name}` : "this value"}.`;
}

/** The screen sentence for a stored next action, naming every control still to use; any
 *  other action is shown as it is. */
export function coverActionText(stored: string, field: CoverFieldState, place: CoverTextPlace): string {
  if (stored !== EMPTY_COVER_ACTION) return stored;
  return coverFieldText(field, place)?.action ?? "Save the specification to keep it.";
}

/** The cover field a measurement-check finding is about, by the name the finding gives it. */
export const COVER_FIELD_BY_FINDING: Readonly<Record<string, string>> = {
  "Style base size": "cover.baseSizeId",
};
