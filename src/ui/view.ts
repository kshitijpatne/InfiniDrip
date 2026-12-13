// Builds the app's HTML as strings (same approach as the SVG canvas): a persistent
// workspace header, a stable inspection canvas, and a bounded grouped inspector.
// Pure, so the markup can be checked in tests without a browser.
import "./enhancements/tech-pack/tech-pack-presentation.css";

import { Measurements, STRETCH_FABRICS, SpecRow, GARMENTS, SizeStep, roleTag, GarmentOption, GarmentOptions, GradedSize, Block, Pom, specSheet, withModeledPomLabels, optionalOptionStatusMessage, optionalOptionActionLabel } from "../drafting";
import { TEE_NECKBAND_OPTIONS } from "../drafting/tshirt";
import type { TeeConstruction } from "../drafting/tshirt";
import { FABRICS } from "../render";
import { activeCanvasPalette, UI_INLINE as T } from "./ui-theme";
import { themeSettingsMarkup, type ResolvedTheme } from "./theme-controller";
import { catalogPreviewMarkup, type CatalogPreviewRequest } from "./catalog-preview";
import "./catalog-preview.css";
import { Note, SEVERITY_ICON } from "../guidance";
import { screenFabricName, screenLabel } from "../guidance/wording";
import { Report } from "../guidance";
import { StyleMatch, Delta } from "../style";
import { FIELDS, Field, numericRangeState } from "./controls";
import { outputTargetName } from "./check-export";
import { STARTER_REGISTRY } from "./starter-registry";
import { screenGarmentName, starterScreenText } from "./starter-screen-text";
import type { ArtworkPlacement } from "../surface/placement";
import {
  ARTWORK_CATEGORIES,
  artworkSourceReferenceText,
  describeArtworkApiRightsEvidence,
  GARMENT_FAMILIES,
  PIECE_ROLE_GROUPS,
  PRINT_USES,
  type ArtworkCatalogRecord,
  type ArtworkCategory,
  type ArtworkGarmentFamily,
  type ArtworkPieceRoleGroup,
  type ArtworkPrintUse,
} from "../surface/artwork-library/catalog";
import type { ArtworkUseAssessment } from "../surface/artwork-library/search";
import { escapeAttr } from "../render/surface-overlay";
import type { SemanticEditIssue } from "../edit/semantic-edit";
import {
  currentFieldObservation,
  getFieldDefinition,
  sourceLabelText,
  type FieldDefinition,
  type FieldEvidenceStatus,
  type FieldInputKind,
  type FieldObservationRecord,
  type FieldSemanticKind,
} from "./field-provenance";
import { describeFieldEffect, getFieldArtifactDependency } from "./artifact-dependencies";
import { plainSourceNote, TEE_PLAIN_CUES, TEE_SHOULDER_LABEL } from "./measurement-help";
import type { Piece, PatternMark, PatternAnnotationRole } from "../drafting";
import { APPEARANCE_TEXTURES, Appearance, DEFAULT_APPEARANCE, hexToHsl, normalizeHex } from "./appearance";
import {
  availableLengthError,
  bufferError,
  fitResult,
  napNoticeText,
  plannedLength,
  wastePercent,
} from "../export/nesting-intelligence";
import type { Handle } from "../edit";
import "./studio.css";
import "./enhancements/foundation/foundation.css";
import "./enhancements/foundation/tutorial-foundation.css";
import "./enhancements/guidance/guidance-panel.css";
import "./enhancements/material/material-panel.css";
import "./enhancements/artwork/artwork-panel.css";
import "./enhancements/artwork/artwork-integration.css";
import "./enhancements/entry/welcome-panel.css";
import "./enhancements/tech-pack/tech-pack-editor.css";

const PANEL = T.panel;
const BORDER = T.border;
const OK = T.ok;

/** Shared number control: explicit +/- affordances flank the editable value,
 * and the small boundary rail turns the declared min/max into a glanceable
 * number line. Open-ended exploratory coordinates use infinity endpoints. */
function numericControlMarkup(
  controlId: string,
  inputId: string,
  label: string,
  value: number,
  min: number | undefined,
  max: number | undefined,
  step: number,
  inputAttributes: string,
  rangeUnit: string,
): string {
  const unit = rangeUnit ? ` ${rangeUnit}` : "";
  const inputMinAttribute = min === undefined ? "" : ` min="${min}" data-range-min="${min}" aria-valuemin="${min}"`;
  const inputMaxAttribute = max === undefined ? "" : ` max="${max}" data-range-max="${max}" aria-valuemax="${max}"`;
  const controlMinAttribute = min === undefined ? "" : ` data-range-min="${min}"`;
  const controlMaxAttribute = max === undefined ? "" : ` data-range-max="${max}"`;
  const inputValue = Number.isFinite(value) ? String(value) : "";
  const state = numericRangeState(inputValue, min, max);
  const allowed = min === undefined || max === undefined
    ? "Open range"
    : `Allowed range ${min}–${max}${unit}`;
  const current = state === "empty" ? "current value unavailable" : `current value ${inputValue}${unit}`;
  const endpoint = (edge: "min" | "max"): string => edge === "min"
    ? (min === undefined ? "−∞" : String(min))
    : (max === undefined ? "+∞" : String(max));
  const button = (direction: -1 | 1, symbol: string, verb: string): string =>
    `<button type="button" data-step-target="${controlId}" data-step-direction="${direction}" ` +
    `aria-controls="${inputId}" aria-label="${verb} ${label} by ${step}${unit}" ` +
    `style="flex:0 0 36px;width:36px;height:36px;padding:0;cursor:pointer;touch-action:manipulation;` +
    `background:${T.background};color:${T.line};border:1px solid ${BORDER};font-size:16px;line-height:1">${symbol}</button>`;
  const input = `<input id="${inputId}" ${inputAttributes} type="number" value="${inputValue}" step="${step}"${inputMinAttribute}${inputMaxAttribute} ` +
    `style="width:58px;height:36px;box-sizing:border-box;padding:4px 5px;text-align:right;background:${T.background};color:${T.line};` +
    `border:1px solid ${BORDER};font-family:ui-monospace,monospace"/>`;
  return `<span class="numeric-control" data-range-control="${controlId}" data-range-label="${label}" ` +
    `data-range-unit="${rangeUnit}" data-range-step="${step}" data-range-state="${state}"${controlMinAttribute}${controlMaxAttribute}` +
    ` style="display:inline-flex;flex:0 0 130px;flex-direction:column;gap:5px;min-width:130px">` +
    `<span class="numeric-stepper" style="display:inline-flex;align-items:center;justify-content:center">` +
    `${button(-1, "−", "Decrease")}${input}${button(1, "+", "Increase")}</span>` +
    `<span data-range-rail role="img" aria-label="${allowed}; ${current}" ` +
    `style="display:flex;align-items:center;gap:5px;width:130px;height:14px;color:${T.label};font-size:14px;line-height:1;` +
    `font-family:ui-monospace,monospace;white-space:nowrap">` +
    `<span data-range-endpoint="min" style="min-width:16px;text-align:left">${endpoint("min")}</span>` +
    `<span data-range-track style="position:relative;flex:1;height:3px;border-radius:3px;background:${BORDER};overflow:visible">` +
    `<span data-range-fill style="position:absolute;left:0;top:0;height:100%;width:50%;border-radius:3px;background:${OK}"></span>` +
    `<span data-range-marker style="position:absolute;left:50%;top:-3px;width:9px;height:9px;transform:translateX(-50%);` +
    `border:1px solid ${T.background};border-radius:50%;background:${OK};box-sizing:border-box"></span></span>` +
    `<span data-range-endpoint="max" style="min-width:16px;text-align:right">${endpoint("max")}</span></span></span>`;
}

const provenanceNames = Object.freeze({
  USER_CAPTURED: "User entered",
  USER_SELECTED: "User selected",
  PRESET: "Built-in starting value",
  INHERITED: "Inherited from another style",
  CALCULATED: "Calculated from design data",
  SUPPLIER: "Supplier supplied",
  SAMPLE_ACTUAL: "Measured from a sample",
  IMAGE_OBSERVED: "Observed from an image",
  UNRESOLVED: "Source unresolved",
});

const evidenceNames: Readonly<Record<FieldEvidenceStatus, string>> = Object.freeze({
  UNCONFIRMED: "Not confirmed",
  USER_CONFIRMED: "Confirmed",
  SOURCE_CONFIRMED: "Source confirmed",
  SAMPLE_MEASURED: "Sample measured",
  CONFLICT: "Conflicting evidence",
});

const semanticNames: Readonly<Record<FieldSemanticKind, string>> = Object.freeze({
  BODY_MEASURE: "Body measurement",
  GARMENT_MEASURE: "Finished garment value",
  FINISHED_POM: "Finished point of measure",
  PATTERN_PARAMETER: "Pattern setting",
  STYLE_CONTROL: "Design choice",
});

function fieldSourceMarkup(
  recipeId: string,
  inputKind: FieldInputKind,
  inputKey: string,
  record: FieldObservationRecord | undefined,
): string {
  const definition = getFieldDefinition(recipeId, inputKey, inputKind);
  if (!definition) return "";
  const history = record?.observations.filter((observation) =>
    observation.fieldId === definition.id && observation.recipeId === definition.recipeId) ?? [];
  const summary = fieldObservationSummary(recipeId, inputKind, inputKey, record);
  return `<div class="field-source" data-field-source="${escapeAttr(definition.id)}" ` +
    `style="display:flex;align-items:center;flex-wrap:wrap;gap:3px 7px;margin:-3px 0 9px 0;font-size:14px;line-height:1.35">` +
    `<button type="button" data-open-field-history="${escapeAttr(definition.id)}" ` +
    `data-field-history-recipe="${escapeAttr(recipeId)}" data-field-history-kind="${inputKind}" ` +
    `data-field-history-key="${escapeAttr(inputKey)}" aria-haspopup="dialog" ` +
    `style="border:0;background:transparent;color:${T.label};font:inherit;text-decoration:underline;cursor:pointer;padding:0">` +
    `Value source & history (${history.length})</button>` +
    `<span data-field-source-current="${escapeAttr(definition.id)}" style="color:${T.label}">${escapeAttr(summary)}</span>` +
    `</div>`;
}

// The inline line names the source and anything that needs action. Stored source
// detail, raw status codes and the confidence note stay in the history dialog.
const summaryProvenanceNames = Object.freeze({
  ...provenanceNames,
  PRESET: "Starting value (not measured)",
  // Covers both a copied style and an unset optional control; history says which.
  INHERITED: "Inherited",
  UNRESOLVED: "Source unknown",
});

// UNCONFIRMED adds nothing: the source name alone makes no confirmation claim.
const evidenceSummaries: Readonly<Partial<Record<FieldEvidenceStatus, string>>> = Object.freeze({
  USER_CONFIRMED: "Confirmed",
  SOURCE_CONFIRMED: "Source confirmed",
  SAMPLE_MEASURED: "Sample measured",
  CONFLICT: "Conflicting evidence",
});

export function fieldObservationSummary(
  recipeId: string,
  inputKind: FieldInputKind,
  inputKey: string,
  record: FieldObservationRecord | undefined,
): string {
  const definition = getFieldDefinition(recipeId, inputKey, inputKind);
  if (!definition) return "Source not tracked for this field.";
  const current = currentFieldObservation(record, definition);
  if (!current) return "No history yet.";
  return [
    summaryProvenanceNames[current.provenance],
    evidenceSummaries[current.evidenceStatus],
    current.validationStatus === "INVALID" ? "Needs correction" : undefined,
  ].filter(Boolean).join(" · ");
}

function measurementRoleTag(recipeId: string, inputKey: string): string | null {
  const tag = roleTag(inputKey);
  const definition = getFieldDefinition(recipeId, inputKey, "measurement");
  if (definition?.semanticKind === "GARMENT_MEASURE" && tag?.startsWith("body")) {
    return tag.replace(/^body/, "finished");
  }
  return tag;
}

function field(id: string, rawLabel: string,
               value: number, min: number, max: number, step: number,
               details: Pick<GarmentOption, "unit" | "help"> = {},
               provenance = "", tag = roleTag(id)): string {
  const label = screenLabel(rawLabel);
  // Recipe-specific definitions can classify a shared numeric field differently.
  const tagSpan = tag === null ? "" :
    `<span style="display:block;color:${T.label};font-size:14px;margin-top:3px">${tag}</span>`;
  const helpId = `help-${id}`;
  const describedBy = details.help ? `error-${id} ${helpId}` : `error-${id}`;
  const input = numericControlMarkup(
    id, `input-${id}`, label, value, min, max, step,
    `data-field="${id}" data-guidance-control="${id}" aria-label="${label}" aria-describedby="${describedBy}"`,
    details.unit ?? (id.startsWith("option-") ? "" : "cm"),
  );
  const unit = details.unit
    ? `<span data-field-unit="${id}" style="font-size:14px;color:${T.label};margin-left:4px">${details.unit}</span>`
    : "";
  const help = details.help
    ? `<div id="${helpId}" data-option-help="${id}" style="font-size:14px;color:${T.label};line-height:1.35;margin:-4px 0 8px">${details.help}</div>`
    : "";
  return `<label data-dim-row="${id}" style="display:flex;justify-content:space-between;align-items:center;` +
    `gap:8px;margin-bottom:8px;font-size:14px">` +
    `<span style="color:${T.label}">${label}${tagSpan}</span>` +
    `<span style="display:inline-flex;align-items:center;white-space:nowrap">${input}${unit}</span></label>` +
    `<div id="error-${id}" data-input-error="${id}" style="font-size:14px;color:${T.lineActive}" role="status"></div>${help}${provenance}`;
}

/** "60–160 cm"; a range that starts below zero is spelled "−30 to 30 cm". */
export function teeRangeText(min: number | string, max: number | string, unit: string): string {
  const span = String(min).startsWith("-") ? `−${String(min).slice(1)} to ${max}` : `${min}–${max}`;
  return unit ? `${span} ${unit}` : span;
}

/** The Tee reads this under a field's help rather than after every keystroke. */
function teeFieldUpdates(inputKind: FieldInputKind, inputKey: string, label: string): string {
  const dependency = getFieldArtifactDependency("tee", inputKind, inputKey)!;
  const preview = dependency.notRepresented.length
    ? `<p>${escapeAttr(dependency.notRepresentedExplanation!)}</p>` : "";
  return `<details class="field-updates"><summary>What this changes</summary>` +
    `<p>${escapeAttr(describeFieldEffect({ ...dependency, fieldLabel: label }))}</p>${preview}</details>`;
}

/** Tee panel row: the number, what is wrong with it and the way back stay in view;
 *  help, source and history open on demand under the same field. */
function teeField(id: string, rawLabel: string, value: number, min: number, max: number, step: number,
                  inputKind: FieldInputKind, inputKey: string, help: string, tag: string | null,
                  record: FieldObservationRecord | undefined, unit = "cm"): string {
  const label = screenLabel(rawLabel);
  const definition = getFieldDefinition("tee", inputKey, inputKind);
  const helpId = `help-${id}`;
  const input = numericControlMarkup(
    id, `input-${id}`, label, value, min, max, step,
    `data-field="${id}" data-guidance-control="${id}" aria-label="${label}" ` +
    `aria-describedby="error-${id}${help ? ` ${helpId}` : ""}"`,
    unit,
  );
  const history = record?.observations.filter((observation) =>
    observation.fieldId === definition?.id && observation.recipeId === "tee").length ?? 0;
  const text = help
    ? `<p id="${helpId}"${inputKind === "option" ? ` data-option-help="${id}"` : ""}>${help}</p>`
    : "";
  const about = definition
    ? `<details class="field-about" data-field-source="${escapeAttr(definition.id)}">` +
      `<summary><span data-field-source-current="${escapeAttr(definition.id)}">` +
      `${escapeAttr(fieldObservationSummary("tee", inputKind, inputKey, record))}</span>` +
      `<span class="field-about-more"> · Help<span class="studio-visually-hidden"> for ${label}</span></span></summary>` +
      text + teeFieldUpdates(inputKind, inputKey, label) +
      `<button type="button" data-open-field-history="${escapeAttr(definition.id)}" ` +
      `data-field-history-recipe="tee" data-field-history-kind="${inputKind}" ` +
      `data-field-history-key="${escapeAttr(inputKey)}" aria-haspopup="dialog">` +
      `Value source & history (${history})</button></details>`
    : text;
  return `<div class="tee-field"><label data-dim-row="${id}">` +
    `<span>${label}<span class="tee-field-tag">${tag ? `${tag} · ` : ""}` +
    `<span data-range-text>${teeRangeText(min, max, unit)}</span></span></span>${input}</label>` +
    `<div id="error-${id}" data-input-error="${id}" role="status"></div>` +
    `<button type="button" class="field-restore" data-restore-field="${id}" hidden></button>${about}</div>`;
}

export function fieldHistoryDialogContent(
  recipeId: string,
  inputKind: FieldInputKind,
  inputKey: string,
  record: FieldObservationRecord | undefined,
  page = 0,
  pageSize = 25,
  displayOverrides?: Partial<Pick<FieldDefinition, "label" | "meaning" | "captureBoundary">>,
): string {
  const baseDefinition = getFieldDefinition(recipeId, inputKey, inputKind);
  if (!baseDefinition) return `<p role="status">This field is not defined for the selected recipe.</p>`;
  const definition = { ...baseDefinition, ...displayOverrides };
  const tee = recipeId === "tee";
  const cue = tee && inputKind === "measurement" ? TEE_PLAIN_CUES[inputKey] : undefined;
  const history = (record?.observations.filter((observation) =>
    observation.fieldId === definition.id && observation.recipeId === definition.recipeId) ?? []);
  const safePageSize = Number.isSafeInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : 25;
  const totalPages = Math.max(1, Math.ceil(history.length / safePageSize));
  const requestedPage = Number.isFinite(page) ? Math.trunc(page) : 0;
  const currentPage = Math.max(0, Math.min(totalPages - 1, requestedPage));
  const start = currentPage * safePageSize;
  const entries = history.slice(start, start + safePageSize);
  const rows = entries.map((observation) =>
    `<li><strong>Record ${observation.revision}</strong> · raw “${escapeAttr(observation.rawValue)}” · ` +
    `canonical ${observation.canonicalValue === null ? "unavailable" : `${observation.canonicalValue} ${escapeAttr(observation.unit)}`} · ` +
    `${escapeAttr(provenanceNames[observation.provenance])} · ` +
    `${escapeAttr(evidenceNames[observation.evidenceStatus])} · ${observation.validationStatus === "VALID" ? "Within range" : "Needs correction"}` +
    `<br>Recorded (UTC): ${observation.recordedAt
      ? `<time datetime="${escapeAttr(observation.recordedAt)}">${escapeAttr(observation.recordedAt.replace("T", " ").replace(/\.\d{3}Z$/, " UTC"))}</time>`
      : "capture/edit time not recorded"}` +
    `<br>Source detail: ${escapeAttr(sourceLabelText(observation.sourceLabel))}</li>`).join("");
  return `<h2 id="field-history-title" tabindex="-1">${escapeAttr(screenLabel(definition.label))} — value source and history</h2>` +
    // The Tee leads with plain words and keeps the source notes on demand.
    (cue ? `<p>${escapeAttr(cue)}</p>` : "") +
    `<p>${escapeAttr(tee ? teeEaseWording(definition.meaning) : definition.meaning)}${tee ? "" : ` ${escapeAttr(definition.captureBoundary)}`}</p>` +
    `<p>${escapeAttr(semanticNames[definition.semanticKind])} · unit: ${escapeAttr(definition.unit)}</p>` +
    (tee ? `<details class="field-history-notes"><summary>Source and method notes</summary>` +
      `<p>${escapeAttr(plainSourceNote(definition.captureBoundary))}</p></details>` : "") +
    (rows ? `<ol start="${start + 1}">${rows}</ol>` : `<p role="status">No history yet.</p>`) +
    `<p>Page ${currentPage + 1} of ${totalPages} · ${history.length} total records</p>` +
    `<div class="field-history-actions">` +
    `<button type="button" data-field-history-page="${currentPage - 1}"${currentPage === 0 ? " disabled" : ""}>Older</button>` +
    `<button type="button" data-field-history-page="${currentPage + 1}"${currentPage + 1 >= totalPages ? " disabled" : ""}>Newer</button>` +
    `<button type="button" data-close-field-history>Close</button></div>`;
}

function panelTitle(text: string, id: string): string {
  return `<h2 id="${id}" style="font-size:14px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;` +
    `color:${T.label};margin:0 0 12px">${text}</h2>`;
}

function panel(title: string, body: string): string {
  const titleId = `panel-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-title`;
  return `<div style="flex:0 0 230px;background:${PANEL};border:1px solid ${BORDER};` +
    `border-radius:10px;padding:14px" role="region" aria-labelledby="${titleId}">${panelTitle(title, titleId)}${body}</div>`;
}

/** The Tee names the field an unset value follows and does not repeat a number already
 * shown; other garments keep the shared wording. */
export function optionStatusText(recipeId: string, option: GarmentOption, explicit: boolean,
                                 value: number | string): string {
  return recipeId === "tee" && option.fallbackMeasurement === "ease"
    ? explicit ? "" : "Uses Ease."
    : optionalOptionStatusMessage(option, explicit, value);
}

/** The Tee's chest ease calls the field it follows by its on-screen name; the stored help is unchanged. */
function teeEaseWording(text: string): string {
  return text.replace("the shared fit allowance", "the Ease field");
}

export function optionResetText(recipeId: string, option: GarmentOption): string {
  return recipeId === "tee" && option.fallbackMeasurement === "ease"
    ? "Use Ease value"
    : optionalOptionActionLabel(option, true);
}

/** The grouped measurement and construction controls in the bounded inspector. */
export function controlsMarkup(
  m: Measurements, fields: readonly (keyof Measurements)[],
  options: readonly GarmentOption[] = [], values: GarmentOptions = {},
  recipeId = "tee", fieldObservations?: FieldObservationRecord,
  fieldLabelOverrides: Readonly<Record<string, string>> = {},
): string {
  const measurementFields = fields
    .map((id) => FIELDS.find((f) => f.id === id))
    .filter((f): f is Field => f !== undefined);
  const chestSummaryLabel = recipeId === "tee" ? "Modeled chest circumference" : "Finished chest";
  const modeledChestEase = recipeId === "tee" ? values.chestEase ?? m.ease : m.ease;
  const finished = fields.includes("crotchDepth")
    ? `<div style="font-size:14px;color:${T.label};margin-top:2px;margin-bottom:8px">Finished waist: <span data-finished="waist" style="color:${T.line};font-family:ui-monospace,monospace">${m.waist + m.ease} cm</span> · Finished hip: <span data-finished="hip" style="color:${T.line};font-family:ui-monospace,monospace">${m.hip + m.ease} cm</span></div>`
    : fields.includes("chest")
    ? `<div style="font-size:14px;color:${T.label};margin-top:2px;margin-bottom:8px">${chestSummaryLabel}: <span data-finished="chest" style="color:${T.line};font-family:ui-monospace,monospace">${m.chest + modeledChestEase} cm</span></div>`
    : fields.includes("hip")
      ? `<div style="font-size:14px;color:${T.label};margin-top:2px;margin-bottom:8px">Finished hip: <span data-finished="hip" style="color:${T.line};font-family:ui-monospace,monospace">${m.hip + m.ease} cm</span></div>`
      : "";
  // The Tee shows every field of a step at once; other garments keep paged groups.
  const tee = recipeId === "tee";
  const optionRows = (option: GarmentOption): string => {
    const explicit = Object.prototype.hasOwnProperty.call(values, option.id);
    const inherited = option.fallbackMeasurement
      ? m[option.fallbackMeasurement]
      : option.defaultValue;
    const value = explicit ? values[option.id]! : inherited;
    const row = (tee
      ? teeField(`option-${option.id}`, option.label, value, option.min, option.max, option.step,
        "option", option.id, teeEaseWording(option.help ?? ""), null, fieldObservations, option.unit ?? "")
      : field(
        `option-${option.id}`, option.label, value,
        option.min, option.max, option.step, option,
        fieldSourceMarkup(recipeId, "option", option.id, fieldObservations),
      )).replace(`data-field="option-${option.id}"`, `data-option="${option.id}"`);
    const input = option.optional && !explicit
      ? row.replace(`data-option="${option.id}"`, `data-option="${option.id}" disabled`)
      : row;
    if (!option.optional) return input;
    const mode = optionStatusText(recipeId, option, explicit, value);
    const setAction = explicit ? " hidden" : "";
    const resetAction = explicit ? "" : " hidden";
    return input +
      `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:-3px 0 8px 0;font-size:14px;color:${T.label}">` +
      `<span data-option-mode="${option.id}" role="status">${mode}</span>` +
      `<button type="button" data-set-option="${option.id}"${setAction}>${optionalOptionActionLabel(option, false)}</button>` +
      `<button type="button" data-reset-option="${option.id}"${resetAction}>${optionResetText(recipeId, option)}</button></div>`;
  };
  const groups = new Map<string, GarmentOption[]>();
  options.forEach((option) => {
    const group = option.group ?? "Design options";
    groups.set(group, [...(groups.get(group) ?? []), option]);
  });
  const measurementGroups = new Map<string, Field[]>();
  measurementFields.forEach((f) => {
    const definition = getFieldDefinition(recipeId, f.id, "measurement");
    const finishedTarget = definition?.semanticKind === "GARMENT_MEASURE" && roleTag(f.id)?.startsWith("body");
    const group = f.id === "ease" ? "Fit allowance"
      : finishedTarget ? "Finished targets"
      : measurementRoleTag(recipeId, f.id)?.startsWith("body") ? "Body measurements" : "Lengths & shape";
    measurementGroups.set(group, [...(measurementGroups.get(group) ?? []), f]);
  });
  const measurementPages = [...measurementGroups].map(([label, groupFields]) => ({
    label, option: false, stage: label === "Fit allowance" ? "fit" : "measure",
    legend: !tee ? label : label === "Body measurements" ? "Your body"
      : label === "Fit allowance" ? "Ease" : "Finished garment",
    body: groupFields.map((f) => {
      const definition = getFieldDefinition(recipeId, f.id, "measurement");
      const name = fieldLabelOverrides[f.id]
        ?? (tee && f.id === "shoulderWidth" ? TEE_SHOULDER_LABEL : definition?.label ?? f.label);
      if (!tee) {
        return field(f.id, name, m[f.id], f.min, f.max, f.step, {},
          fieldSourceMarkup(recipeId, "measurement", f.id, fieldObservations), measurementRoleTag(recipeId, f.id));
      }
      const tag = definition?.semanticKind !== "BODY_MEASURE" ? null
        : measurementRoleTag(recipeId, f.id)?.endsWith("circ") ? "around" : "across";
      const row = teeField(f.id, name, m[f.id], f.min, f.max, f.step, "measurement", f.id,
        TEE_PLAIN_CUES[f.id] ?? "", tag, fieldObservations);
      // Ease keeps one reserved place under its row for what the number does, so
      // nothing below it moves when a message comes or goes.
      return f.id !== "ease" ? row
        : row.replace('aria-describedby="error-ease', 'aria-describedby="ease-slot error-ease') +
          `<div id="ease-slot" class="ease-slot" data-message-slot="ease"></div>`;
    }).join("") +
      (label === "Fit allowance" ? finished : ""),
  }));
  const optionPages = [...groups].map(([label, groupOptions]) => ({
    label, option: true, stage: "fit", legend: tee && label === "Fit allowance" ? "Chest ease" : label,
    // The app writes which Tee neckline is drawn now; it stays true across V, Scoop and both.
    body: (tee && label === "Neckline" ? "<p data-neckline-now role=\"status\"></p>" : "") +
      groupOptions.map(optionRows).join(""),
  }));
  // The Tee's neckline choice comes before its ease, next to the construction it depends on.
  const neckline = (page: { label: string }): boolean => tee && page.label === "Neckline";
  const pages = [
    ...measurementPages.filter((page) => page.stage === "measure"),
    ...optionPages.filter(neckline),
    ...measurementPages.filter((page) => page.stage === "fit"),
    ...optionPages.filter((page) => !neckline(page)),
  ];
  const selector = pages.map((page, index) => `<option value="${index}">${index + 1} / ${pages.length} · ${page.label}</option>`).join("");
  const pageMarkup = pages.map((page, index) =>
    `<fieldset data-control-page="${index}" data-control-stage="${page.stage}" data-control-label="${page.label}"${page.option ? ` data-option-group="${page.label}"` : ""}${index > 0 ? " hidden" : ""}>` +
    `<legend>${page.legend}</legend>${page.body}</fieldset>`).join("");
  const impact = `<div id="field-impact-status" role="status" aria-live="polite" hidden ` +
    `style="margin:0 0 10px;padding:8px;border-left:3px solid ${T.marker};color:${T.label};font-size:14px;line-height:1.45">` +
    `<p id="field-impact-summary"></p><details><summary>What this changes</summary><p id="field-impact-details"></p></details></div>`;
  return `<section id="controls-panel" role="region" aria-labelledby="measurements-title"${tee ? ' data-controls-layout="tee"' : ""}>` +
    `${panelTitle(tee ? "Measurements (cm)" : "Measurements & construction (cm)", "measurements-title")}` +
    // On the Tee this follows the fields, so it never pushes the field being typed in.
    (tee ? "" : impact) +
    `<div id="pattern-measurement-navigation" hidden></div>` +
    `<nav class="control-pages" aria-label="Measurement groups">` +
    `<button type="button" data-control-page-step="-1" aria-label="Previous measurement group" disabled>←</button>` +
    `<select id="control-page-select" aria-label="Measurement group">${selector}</select>` +
    `<button type="button" data-control-page-step="1" aria-label="Next measurement group"${pages.length < 2 ? " disabled" : ""}>→</button>` +
    `</nav>${pageMarkup}${tee ? impact : ""}</section>`;
}

const FIELD_LABELS: Readonly<Record<string, string>> = Object.fromEntries(FIELDS.map((field) => [field.id, field.label]));

const DOT: Record<Note["level"], string> = { ok: OK, info: T.label, warn: T.lineActive };

/** The guidance panel: a top-line verdict, then one line per note. Each line leads
 *  with a severity ICON (not colour alone) so the signal survives colour-blindness
 *  and greyscale; the verdict folds every warning into a single read. */
export function guidanceMarkup(
  notes: readonly Note[],
  ignored: ReadonlySet<string> = new Set(),
  blocking: ReadonlySet<Note> = new Set(),
  labels: Readonly<Record<string, string>> = FIELD_LABELS,
): string {
  const warnCount = notes.filter((n) => n.level === "warn").length;
  const clean = warnCount === 0;
  // A clear design gets no green line; only what needs a look is counted.
  const verdict = clean ? "" : `<div style="font-size:14px;font-weight:600;margin-bottom:12px;` +
    `color:${T.lineActive}">${SEVERITY_ICON.warn} ${warnCount} to review</div>`;
  const rows = notes.map((n, index) => {
    const fieldName = n.field;
    const isIgnored = fieldName !== undefined && ignored.has(fieldName);
    // Words for the control, never an internal id such as surface-0-scale.
    const actionLabel = fieldName ? outputTargetName(fieldName, labels) : "";
    const controlId = fieldName === "stretchFabric" ? "material-choices" : `input-${fieldName}`;
    const action = fieldName
      ? isIgnored
        ? `<button type="button" data-restore-guidance="${fieldName}" ` +
          `style="flex:0 0 auto;padding:3px 6px;font-size:14px;cursor:pointer;background:${T.background};` +
          `color:${T.line};border:1px solid ${BORDER};border-radius:4px">Restore</button>`
        : `<button type="button" data-guidance-focus="${fieldName}" aria-controls="${controlId}" ` +
          `style="flex:0 0 auto;padding:3px 6px;font-size:14px;cursor:pointer;background:${T.background};` +
          `color:${T.line};border:1px solid ${BORDER};border-radius:4px">${fieldName === "ease" ? "Adjust ease" : `Review ${actionLabel}`}</button>` +
          // A note that blocks files is never set aside: that would not lift the block.
          (blocking.has(n) ? "" : `<button type="button" data-ignore-guidance="${fieldName}" aria-label="Dismiss ${actionLabel} advice" ` +
          `style="flex:0 0 auto;padding:3px 6px;font-size:14px;cursor:pointer;background:${T.background};` +
          `color:${T.label};border:1px solid ${BORDER};border-radius:4px">Dismiss</button>`)
      : "";
    const ignoredState = isIgnored ? `<span class="guidance-ignored-state">Dismissed advice</span>` : "";
    return `<div data-guidance-row="${index}"${fieldName ? ` data-guidance-field="${fieldName}"` : ""}${isIgnored ? " data-guidance-ignored" : ""} ` +
      `style="display:grid;grid-template-columns:14px minmax(0,1fr);gap:8px;align-items:start;margin-bottom:10px;font-size:14px;line-height:1.4">` +
      `<span style="color:${DOT[n.level]};font-weight:700" aria-hidden="true">${SEVERITY_ICON[n.level]}</span>` +
      `<span data-guidance-copy style="min-width:0;color:${T.line};overflow-wrap:anywhere">${n.text}${ignoredState}</span>` +
      `<div data-guidance-actions style="grid-column:2;display:flex;flex-wrap:wrap;gap:8px;align-items:center">${action}</div></div>`;
  }).join("");
  return panel("Guidance", verdict + rows);
}

/** Compact palette plus an on-demand screen appearance editor. */
export function fabricSwatchesMarkup(current: string, appearance: Appearance = DEFAULT_APPEARANCE): string {
  const color = normalizeHex(current) ?? FABRICS[0].color;
  const hsl = hexToHsl(color)!;
  const angle = (hsl.h - 90) * Math.PI / 180;
  const wheelX = 50 + Math.cos(angle) * hsl.s * 42;
  const wheelY = 50 + Math.sin(angle) * hsl.s * 42;
  const sw = FABRICS.map((f) =>
    `<span data-swatch="${f.color}" style="display:inline-flex;flex-direction:column;align-items:center;gap:3px">` +
    `<button data-fabric="${f.color}" title="${f.name}" aria-label="Color ${f.name}" aria-pressed="${f.color === color}" ` +
    `style="width:22px;height:22px;border-radius:6px;cursor:pointer;background:${f.color};` +
    `border:1px solid ${BORDER};outline:${f.color === color ? `2px solid ${T.lineActive}` : "none"};` +
    `outline-offset:1px"></button>` +
    `<span data-fabric-name="${f.color}" style="font-size:14px;color:${T.label};white-space:nowrap">${f.name}</span></span>`
  ).join("");
  const textures = APPEARANCE_TEXTURES.map((option) =>
    `<button type="button" class="appearance-texture-card" data-texture="${option.id}" ` +
    `aria-pressed="${option.id === appearance.texture}" aria-label="Choose ${option.label} texture">` +
    `<span>${option.label}</span><small>${option.detail}</small></button>`).join("");
  return `<section id="swatch-host" role="group" aria-labelledby="color-title" class="appearance-host">` +
    `<div class="appearance-summary">` +
    `<span id="color-title" class="appearance-label">Color</span>` +
    `<span class="appearance-current-chip" role="img" style="background:${color}" aria-label="Current color ${color}"></span>` +
    `<span id="appearance-readout" class="appearance-readout">${color}</span>` +
    `<button id="appearance-toggle" type="button" class="appearance-toggle" aria-expanded="false" aria-controls="appearance-editor">Adjust appearance</button>` +
    `</div><div class="appearance-palette">${sw}</div>` +
    `<div id="appearance-editor" class="appearance-editor" hidden>` +
    `<div class="appearance-editor-heading"><strong>Appearance editor</strong><span>Screen cue only</span></div>` +
    `<div class="appearance-color-grid">` +
    `<div id="appearance-wheel" class="appearance-wheel" role="slider" tabindex="0" aria-label="Choose hue and saturation" ` +
    `aria-valuemin="0" aria-valuemax="360" aria-valuenow="${Math.round(hsl.h)}" aria-valuetext="Hue ${Math.round(hsl.h)}, saturation ${Math.round(hsl.s * 100)} percent" ` +
    `style="--wheel-hue:${hsl.h}deg"><span data-wheel-knob class="appearance-wheel-knob" style="left:${wheelX}%;top:${wheelY}%"></span></div>` +
    `<div class="appearance-color-values">` +
    `<label for="appearance-hex">Hex<input id="appearance-hex" type="text" value="${color}" inputmode="text" autocomplete="off" spellcheck="false" maxlength="7" pattern="#[0-9A-Fa-f]{6}" aria-describedby="appearance-hex-status"></label>` +
    `<label for="appearance-color-native">Native color<input id="appearance-color-native" type="color" value="${color}" aria-label="Exact color picker"></label>` +
    `<label for="appearance-lightness">Lightness<output id="appearance-lightness-output">${Math.round(hsl.l * 100)}%</output><input id="appearance-lightness" type="range" min="0" max="100" step="1" value="${Math.round(hsl.l * 100)}" aria-label="Lightness"></label>` +
    `<span id="appearance-hex-status" class="appearance-input-status" role="status"></span>` +
    `</div></div>` +
    `<div class="appearance-choice-heading">Texture</div><div class="appearance-texture-cards" role="group" aria-label="Screen texture">${textures}</div>` +
    `<label class="appearance-shine" for="appearance-shine">Shine <output id="appearance-shine-output">${appearance.shine}%</output><input id="appearance-shine" type="range" min="0" max="100" step="1" value="${appearance.shine}" aria-label="Screen shine"></label>` +
    `<p class="appearance-note">Colour changes the picture only.</p>` +
    `</div></section>`;
}

// "Increase length by 8 cm" — worded as a change so it is not read as the value to type.
function deltaText(d: Delta): string {
  // Option corrections carry their own label and unit.
  if ("label" in d) return d.label + " " + (d.change > 0 ? "+" : "") + d.change + " " + d.unit;
  const label = FIELDS.find((f) => f.id === d.id)!.label.toLowerCase();
  return `${d.change > 0 ? "Increase" : "Reduce"} ${label} by ${Math.abs(d.change)} cm`;
}

const GARMENT_UI: Readonly<Record<string, { region: string; summary: string; detail: string }>> = {
  tee: { region: "Upper body", summary: "Everyday knit top", detail: "Short sleeve · crew neck" },
  fitted: { region: "Upper body", summary: "Shaped knit top", detail: "Darted fit · short sleeve" },
  tank: { region: "Upper body", summary: "Sleeveless knit top", detail: "Strap and neckline controls" },
  polo: { region: "Upper body", summary: "Collared knit top", detail: "Placket, collar, vents & hem controls" },
  "woven-shirt": { region: "Upper body", summary: "Stable woven shirt", detail: "Yoke, placket and pocket" },
  skirt: { region: "Lower body", summary: "Simple woven skirt", detail: "Waist and hem controls" },
  trouser: { region: "Lower body", summary: "Straight-leg trouser", detail: "Rise, leg and pocket controls" },
  jeans: { region: "Lower body", summary: "Rigid-woven jeans draft", detail: "Rise, yoke, fly, waistband and pocket controls" },
  shorts: { region: "Lower body", summary: "Stable woven shorts", detail: "Rise, leg opening, fly and pocket controls" },
  crewneck: { region: "Upper body", summary: "Crewneck sweatshirt", detail: "Body, neckline, sleeve and separate band controls" },
  jogger: { region: "Lower body", summary: "Knit jogger", detail: "Rise, tapered leg, casing, drawcord and pocket controls" },
  hoodie: { region: "Upper body", summary: "Pullover hoodie", detail: "Hood, pouch, casing, sleeve and band controls" },
};

function styleDescription(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("wide-leg")) return "Wider leg at thigh, knee and hem";
  if (lower.includes("fitted")) return "Close, shaped ease";
  if (lower.includes("oversized")) return "Maximum wearing room";
  if (lower.includes("relaxed")) return "More room to move";
  if (lower.includes("classic")) return "Balanced everyday ease";
  if (lower.includes("crop")) return "Shorter finished length";
  if (lower.includes("long-sleeve")) return "Full-length sleeve";
  if (lower.includes("longline") || lower.includes("long ")) return "Longer finished length";
  if (lower.includes("mini")) return "Above-knee length";
  if (lower.includes("knee")) return "Knee length";
  if (lower.includes("midi")) return "Mid-calf length";
  if (lower.includes("maxi")) return "Full length";
  if (lower.includes("muscle")) return "Sleeveless shape";
  return "Preset fit direction";
}

/**
 * The style panel, prescriptive: the user picks a TARGET fit, and the panel
 * shows the gap to it on every axis. Selecting a target writes no measurement —
 * the user closes each gap themselves with the numeric inputs.
 */
export function styleMarkup(
  targetName: string,
  match: StyleMatch,
  allNames: readonly string[],
  plausible: boolean,
  tee = false,
): string {
  const options = allNames
    .map((n) => `<option ${n === targetName ? "selected" : ""}>${n}</option>`)
    .join("");
  // On the Tee the cards are the control; the mirrored select is not a second keyboard or reader stop.
  const select = `<select id="style-target" class="studio-visually-hidden" aria-label="Target fit"` +
    `${tee ? ' tabindex="-1" aria-hidden="true"' : ""}>${options}</select>`;

  const label = tee ? "" : `<label for="style-target" style="font-size:14px;color:${T.label};text-transform:uppercase;` +
    `letter-spacing:0.04em;margin-bottom:7px">Target fit</label>`;
  const cards = `<div class="fit-intent-cards" role="group" aria-label="Fit intent">` +
    allNames.map((name) => `<button type="button" class="fit-intent-card" data-style-target="${name}" ` +
      `aria-pressed="${name === targetName}" aria-label="Choose ${name}" title="${styleDescription(name)}">` +
      `<span class="fit-intent-card-name">${name}</span>` +
      `<span class="fit-intent-card-description">${styleDescription(name)}</span></button>`).join("") +
    `</div>`;

  let body: string;
  if (!match.optionsComplete) {
    body = '<div role="status" style="font-size:12.5px;color:' + T.lineActive + '">' +
      "Option values are unavailable, so " + targetName + " cannot be confirmed.</div>";
  } else if (match.deltas.length === 0 && !plausible) {
    // The measurements hit the target on every axis, but at least one is implausible
    // — so "you're making a X" would be a green lie. Withhold it until they're sane.
    body = `<div style="font-size:14px;color:${T.lineActive}">` +
      `⚠ These numbers match ${targetName}, but something still needs fixing.</div>`;
  } else if (match.deltas.length === 0) {
    // Nothing to change gets no green note.
    body = "";
  } else {
    const rows = match.deltas.map((d) =>
      `<div style="font-size:14px;color:${T.lineActive};font-family:ui-monospace,monospace;` +
      `margin-bottom:4px">${deltaText(d)}</div>`
    ).join("");
    // On the Tee only ease and the optional chest ease are on this step; say where the rest is.
    const elsewhere = match.deltas.flatMap((d) => "label" in d || d.id === "ease"
      ? [] : [FIELDS.find((f) => f.id === d.id)!.label.toLowerCase()]);
    const next = tee && elsewhere.length ? `Edit ${elsewhere.join(" and ")} on Measure.` : "";
    body = `<div style="font-size:14px;color:${T.line};margin-bottom:8px">` +
      `${tee ? "To match, change:" : `To change to ${targetName}:`}</div>${rows}` +
      (next ? `<div style="font-size:14px;color:${T.label};margin-top:8px">${next}</div>` : "");
  }
  return panel(tee ? "Fit direction" : "Style",
    label + select + cards + (tee ? `<div data-fit-result="${targetName}">${body}</div>` : body));
}

/** Surface artwork panel data. Placements, problems, and preview are precomputed
 * by the app; this module only translates them into markup. */
export interface ArtworkLibraryPanelData {
  readonly query: string;
  readonly category: ArtworkCategory | "";
  readonly garmentFamily: ArtworkGarmentFamily | "";
  readonly pieceRoleGroup: ArtworkPieceRoleGroup | "";
  readonly printUseFilter: ArtworkPrintUse | "";
  readonly assessmentUse: ArtworkPrintUse;
  readonly selectedPlacementIndex: string;
  readonly actionMessage: string;
  readonly isOpen: boolean;
  readonly totalCount: number;
  readonly items: readonly {
    readonly record: ArtworkCatalogRecord;
    readonly assessment: ArtworkUseAssessment;
  }[];
}

export interface SurfacePanelData {
  readonly style: string;
  readonly placements: readonly ArtworkPlacement[];
  /** Exact structural roles in the current garment draft. */
  readonly pieceRoles?: readonly string[];
  /** Pending, already-validated local file selection feedback. */
  readonly pendingAssetMessage?: string;
  /** Placement index → actionable placementError text. */
  readonly errors: ReadonlyMap<number, string>;
  /** Optional for focused view tests; the app supplies its local catalog state. */
  readonly artworkLibrary?: ArtworkLibraryPanelData;
  /** Apply UIQ-05 scoped presentation styling without replacing app behavior. */
  readonly uiqArtworkEnabled?: boolean;
  /** Precomputed true-scale artwork-space preview SVG (empty when no artwork). */
  readonly preview: string;
}

const artworkUseLabel = (use: ArtworkPrintUse): string =>
  use === "all-over" ? "All-over" : use === "border/trim" ? "Border / trim"
    : use === "focal graphic" ? "Focal graphic" : use === "panel" ? "Panel" : "Placement";

const artworkSuitabilityLabel = (level: ArtworkUseAssessment["level"]): string =>
  level === "recommended" ? "Recommended" : level === "possible" ? "Possible" : "Needs review";

const selectedOption = (value: string, selected: string): string =>
  value === selected ? " selected" : "";

const artworkLibraryCardMarkup = (
  item: ArtworkLibraryPanelData["items"][number],
  selectedPlacementIndex: string,
  uiqArtworkEnabled = false,
): string => {
  const { record, assessment } = item;
  const presentation = record.technical.presentation === "textile-photograph"
    ? "Museum textile photograph"
    : record.technical.presentation === "paper-study"
      ? "Photographed paper study"
      : record.technical.presentation === "clean-artwork"
        ? "Artwork image"
        : "Image presentation unconfirmed";
  const tileStatus = record.technical.imageIsSeamlessTile
    ? "Seamless tile"
    : "May not repeat seamlessly";
  const sourceReference = artworkSourceReferenceText(record);
  const categories = record.categories.map(escapeAttr).join(", ");
  const tags = record.tags.map(escapeAttr).join(", ");
  const disabled = selectedPlacementIndex === "" ? " disabled" : "";
  const dimensions = `${record.image.widthPx} × ${record.image.heightPx} px`;
  const size = `${record.use.suggestedPlacementWidthCm.minimum}–${record.use.suggestedPlacementWidthCm.maximum} cm wide`;
  const resolution = assessment.assessedWidthCm === null || assessment.assessedHeightCm === null
    ? "No print sharpness estimate."
    : `At ${Math.round(assessment.assessedWidthCm * 10) / 10} × ${Math.round(assessment.assessedHeightCm * 10) / 10} cm: ${assessment.estimatedPxPerCm === null
      ? "no print sharpness estimate"
      : `about ${Math.floor(assessment.estimatedPxPerCm)} image pixels per cm`}.`;
  const uiq = (name: string): string => uiqArtworkEnabled ? ` ${name}` : "";
  const uiqAttr = (name: string): string => uiqArtworkEnabled ? ` class="${name}"` : "";
  return `<article class="artwork-library-card${uiq("uiq-artwork-card")}" data-artwork-card="${escapeAttr(record.assetId)}">` +
    `<img class="artwork-library-image${uiq("uiq-artwork-image")}" src="${escapeAttr(record.image.localImageUrl)}" ` +
    `alt="Reference image: ${escapeAttr(record.title)}" width="${record.image.widthPx}" height="${record.image.heightPx}" ` +
    `loading="lazy" decoding="async"/>` +
    `<div class="artwork-library-card-body"><h4${uiqAttr("uiq-artwork-title")}>${escapeAttr(record.title)}</h4>` +
    `<p class="artwork-library-description${uiq("uiq-artwork-description")}">${escapeAttr(record.description)}</p>` +
    `<p class="artwork-library-badges${uiq("uiq-artwork-meta")}"><span>${escapeAttr(presentation)}</span><span>${escapeAttr(tileStatus)}</span></p>` +
    `<p class="artwork-library-taxonomy${uiq("uiq-artwork-meta")}"><strong>Categories:</strong> ${categories}<br/><strong>Tags:</strong> ${tags}</p>` +
    `<p class="artwork-library-scale${uiq("uiq-artwork-meta")}"><strong>Suggested starting width:</strong> ${escapeAttr(size)}. ${escapeAttr(record.use.suggestedPlacementWidthCm.basis)}</p>` +
    `<section class="artwork-library-assessment${uiq("uiq-artwork-assessment")}" data-level="${assessment.level}" aria-label="${artworkUseLabel(assessment.printUse)} suitability guidance">` +
    `<h5${uiqAttr("uiq-artwork-assessment-heading")}>${artworkUseLabel(assessment.printUse)} guidance: ${artworkSuitabilityLabel(assessment.level)}</h5>` +
    `<p${uiqAttr("uiq-artwork-reason")}>${escapeAttr(assessment.reason)}</p><p class="artwork-library-resolution${uiq("uiq-artwork-meta")}">${escapeAttr(resolution)}</p></section>` +
    `<div class="artwork-library-actions${uiq("uiq-artwork-actions")}"><button type="button"${uiqArtworkEnabled ? " class=\"uiq-artwork-choose\"" : ""} data-artwork-stage-id="${escapeAttr(record.assetId)}" ` +
    `aria-label="Use ${escapeAttr(record.title)} in a new placement">Use in new placement</button>` +
    `<button type="button"${uiqArtworkEnabled ? " class=\"uiq-artwork-choose uiq-artwork-choose-secondary\"" : ""} data-artwork-apply-id="${escapeAttr(record.assetId)}"${disabled} ` +
    `aria-label="Attach ${escapeAttr(record.title)} to the selected placement" aria-describedby="surface-library-target-help">Use for selected placement</button></div>` +
    `<details class="artwork-library-details${uiq("uiq-artwork-provenance")}"><summary>Source, rights and technical record</summary>` +
    `<dl${uiqAttr("uiq-artwork-record")}><dt>Creator</dt><dd>${escapeAttr(record.creator)}</dd>` +
    `<dt>Culture and date</dt><dd>${escapeAttr(record.culture)} · ${escapeAttr(record.date)}</dd>` +
    `<dt>Medium</dt><dd>${escapeAttr(record.medium)}</dd>` +
    `<dt>Institution</dt><dd>${escapeAttr(record.source.institution)}</dd>` +
    `<dt>Rights</dt><dd>${escapeAttr(record.source.rightsLabel)} · ${escapeAttr(describeArtworkApiRightsEvidence(record.source.apiRightsEvidence))}</dd>` +
    `<dt>Credit line</dt><dd>${escapeAttr(record.source.creditLine)}</dd>` +
    `<dt>Item record URL</dt><dd><code${uiqAttr("uiq-artwork-code")}>${escapeAttr(record.source.itemRecordUrl)}</code></dd>` +
    `<dt>Reuse policy URL</dt><dd><code${uiqAttr("uiq-artwork-code")}>${escapeAttr(record.source.reusePolicyUrl)}</code></dd>` +
    `<dt>API record URL</dt><dd><code${uiqAttr("uiq-artwork-code")}>${escapeAttr(record.source.apiRecordUrl)}</code></dd>` +
    `<dt>Original image address</dt><dd><code${uiqAttr("uiq-artwork-code")}>${escapeAttr(record.source.originalImageUrl)}</code></dd>` +
    `<dt>Official source image filename</dt><dd>${escapeAttr(record.source.originalImageFilename)}</dd>` +
    `<dt>Source record identifiers</dt><dd>${escapeAttr(record.source.itemIdentifier)} · API ID ${record.source.apiInternalId}</dd>` +
    `<dt>Rights checked / file retrieved</dt><dd>${escapeAttr(record.source.checkedOn)} / ${escapeAttr(record.retrievedOn)}</dd>` +
    `<dt>Local file</dt><dd>${escapeAttr(record.image.filename)} · ${escapeAttr(record.image.mimeType)} · ${escapeAttr(dimensions)} · ${record.image.byteLength.toLocaleString("en-US")} bytes</dd>` +
    `<dt>Modification</dt><dd>${escapeAttr(record.modification)}</dd>` +
    `<dt>SHA-256</dt><dd><code${uiqAttr("uiq-artwork-code")}>${escapeAttr(record.image.sha256)}</code></dd>` +
    `<dt>Repeat and presentation</dt><dd>${escapeAttr(presentation)}; repeat motif ${escapeAttr(record.technical.repeatMotif)}; ${escapeAttr(tileStatus)}. ${escapeAttr(record.technical.repeatEvidence)} ${escapeAttr(record.technical.seamlessEvidence)}</dd>` +
    `<dt>Direction</dt><dd>${escapeAttr(record.technical.directionality)}. ${escapeAttr(record.technical.directionEvidence)}</dd>` +
    `<dt>Curated uses</dt><dd>${record.use.printUses.map((use) => escapeAttr(artworkUseLabel(use))).join(", ")}</dd>` +
    `<dt>Garment families / piece roles</dt><dd>${record.use.garmentFamilies.map(escapeAttr).join(", ")} / ${record.use.pieceRoleGroups.map(escapeAttr).join(", ")}</dd>` +
    `</dl></details>` +
    `<p class="artwork-library-asset-id${uiq("uiq-artwork-meta")}">Bundled asset ID: <code>${escapeAttr(record.assetId)}</code> · source reference: ${escapeAttr(sourceReference)}</p></div></article>`;
};

export function artworkLibraryResultsMarkup(data: ArtworkLibraryPanelData, uiqArtworkEnabled = false): string {
  return `<div id="surface-library-results"${uiqArtworkEnabled ? " class=\"uiq-artwork-results\"" : ""}><p class="artwork-library-result-count${uiqArtworkEnabled ? " uiq-artwork-count" : ""}" role="status" aria-live="polite">` +
    `${data.items.length} of ${data.totalCount} reference images shown.</p>` +
    (data.items.length === 0
      ? `<p class="surface-empty${uiqArtworkEnabled ? " uiq-artwork-empty" : ""}">No images match. Clear or broaden the search or filters.</p>`
      : `<div class="artwork-library-results">${data.items.map((item) => artworkLibraryCardMarkup(item, data.selectedPlacementIndex, uiqArtworkEnabled)).join("")}</div>`) +
    `</div>`;
}

const artworkLibraryMarkup = (
  data: ArtworkLibraryPanelData,
  placements: readonly ArtworkPlacement[],
  uiqArtworkEnabled = false,
): string => {
  const rootClass = uiqArtworkEnabled ? "artwork-library uiq-artwork" : "artwork-library";
  const uiqAttr = (name: string): string => uiqArtworkEnabled ? ` class="${name}"` : "";
  if (!data.isOpen) {
    return `<details class="${rootClass}" aria-labelledby="surface-library-title">` +
      `<summary id="surface-library-title">Local artwork library <span>${data.totalCount} reference images</span></summary>` +
      `<p class="artwork-library-collapsed${uiqArtworkEnabled ? " uiq-artwork-intro" : ""}">Browse and choose a reference image.</p></details>`;
  }
  const filterOptions = <T extends string>(
    values: readonly T[],
    selected: string,
    label: (value: T) => string = (value) => value,
  ): string => values.map((value) =>
    `<option value="${escapeAttr(value)}"${selectedOption(value, selected)}>${escapeAttr(label(value))}</option>`,
  ).join("");
  const placementOptions = placements.map((placement, index) =>
    `<option value="${index}"${selectedOption(String(index), data.selectedPlacementIndex)}>` +
    `#${index + 1} · ${escapeAttr(placement.id)} · ${escapeAttr(placement.pieceRole)}</option>`,
  ).join("");
  return `<details class="${rootClass}" open aria-labelledby="surface-library-title">` +
    `<summary id="surface-library-title">Local artwork library <span>${data.totalCount} reference images</span></summary>` +
    `<div class="artwork-library-content"><p class="surface-help${uiqArtworkEnabled ? " uiq-artwork-intro" : ""}">Reference images, not ready-made print files.</p>` +
    `<div class="artwork-library-search${uiqArtworkEnabled ? " uiq-artwork-controls" : ""}"><div${uiqAttr("uiq-artwork-field")}><label${uiqAttr("uiq-artwork-label")} for="surface-library-search">Search title, description, tags, creator or source</label>` +
    `<input${uiqAttr("uiq-artwork-input")} id="surface-library-search" type="search" value="${escapeAttr(data.query)}" autocomplete="off"/></div>` +
    `<div class="artwork-library-filters${uiqArtworkEnabled ? " uiq-artwork-controls" : ""}">` +
    `<div${uiqAttr("uiq-artwork-field")}><label${uiqAttr("uiq-artwork-label")} for="surface-library-category">Category filter</label><select${uiqAttr("uiq-artwork-select")} id="surface-library-category"><option value="">All categories</option>${filterOptions(ARTWORK_CATEGORIES, data.category)}</select></div>` +
    `<div${uiqAttr("uiq-artwork-field")}><label${uiqAttr("uiq-artwork-label")} for="surface-library-family">Garment family</label><select${uiqAttr("uiq-artwork-select")} id="surface-library-family"><option value="">Any family</option>${filterOptions(GARMENT_FAMILIES, data.garmentFamily)}</select></div>` +
    `<div${uiqAttr("uiq-artwork-field")}><label${uiqAttr("uiq-artwork-label")} for="surface-library-role">Piece role group</label><select${uiqAttr("uiq-artwork-select")} id="surface-library-role"><option value="">Any piece role</option>${filterOptions(PIECE_ROLE_GROUPS, data.pieceRoleGroup)}</select></div>` +
    `<div${uiqAttr("uiq-artwork-field")}><label${uiqAttr("uiq-artwork-label")} for="surface-library-use-filter">Curated print use</label><select${uiqAttr("uiq-artwork-select")} id="surface-library-use-filter"><option value="">Any print use</option>${filterOptions(PRINT_USES, data.printUseFilter, artworkUseLabel)}</select></div>` +
    `<div${uiqAttr("uiq-artwork-field")}><label${uiqAttr("uiq-artwork-label")} for="surface-library-assess-use">Show guidance for</label><select${uiqAttr("uiq-artwork-select")} id="surface-library-assess-use">${filterOptions(PRINT_USES, data.assessmentUse, artworkUseLabel)}</select></div>` +
    `${uiqArtworkEnabled ? `<button class="uiq-artwork-clear" type="button" id="surface-library-clear">Clear search and filters</button>` : ""}</div></div>` +
    `<div class="artwork-library-target${uiqArtworkEnabled ? " uiq-artwork-target" : ""}"><label${uiqAttr("uiq-artwork-label")} for="surface-library-target">Existing placement to use</label>` +
    `<select${uiqAttr("uiq-artwork-select")} id="surface-library-target"><option value="">Choose a placement…</option>${placementOptions}</select>` +
    `<p id="surface-library-target-help" class="surface-help">Choosing an image keeps the placement’s size and position. Save to keep it.</p>` +
    `<p id="surface-library-action-status" class="surface-help" role="status" aria-live="polite">${escapeAttr(data.actionMessage)}</p></div>` +
    `${artworkLibraryResultsMarkup(data, uiqArtworkEnabled)}</div></details>`;
};

const SURFACE_NUMERIC: readonly {
  readonly id: "widthCm" | "heightCm" | "dx" | "dy" | "scale" | "rotationDeg" | "zOrder" | "sourcePxWidth" | "sourcePxHeight";
  readonly label: string;
  readonly step: number;
  readonly unit: string;
}[] = [
  { id: "widthCm", label: "Width", step: 0.5, unit: "cm" },
  { id: "heightCm", label: "Height", step: 0.5, unit: "cm" },
  { id: "dx", label: "Shift X", step: 0.5, unit: "cm" },
  { id: "dy", label: "Shift Y", step: 0.5, unit: "cm" },
  { id: "scale", label: "Scale", step: 0.1, unit: "×" },
  { id: "rotationDeg", label: "Rotation", step: 1, unit: "°" },
  { id: "zOrder", label: "Stack order", step: 1, unit: "" },
  { id: "sourcePxWidth", label: "Source width", step: 1, unit: "px" },
  { id: "sourcePxHeight", label: "Source height", step: 1, unit: "px" },
];

const surfaceRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>) : null;

/** Row values stay display-safe for hostile saves: non-numbers become NaN,
 * which the numeric control renders as an empty, explicitly invalid value. */
const surfaceNumber = (p: ArtworkPlacement, id: (typeof SURFACE_NUMERIC)[number]["id"]): number => {
  const source = id === "widthCm" ? p.widthCm
    : id === "heightCm" ? p.heightCm
    : id === "zOrder" ? p.zOrder
    : id === "sourcePxWidth" ? p.sourcePxWidth
    : id === "sourcePxHeight" ? p.sourcePxHeight
    : surfaceRecord(p.transform)?.[id];
  return typeof source === "number" ? source : NaN;
};

const surfaceKindOptions = (kind: string): string =>
  (["print", "patch", "color-block"] as const)
    .map((option) => `<option value="${option}"${option === kind ? " selected" : ""}>${option}</option>`)
    .join("");

const SURFACE_SOURCE_HELP = "Optional: where the image came from.";
const SURFACE_FILE_ACCEPT = ".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml";

const surfaceRoleOptions = (roles: readonly string[]): string =>
  `<datalist id="surface-piece-role-options">${roles.map((role) => `<option value="${escapeAttr(role)}"></option>`).join("")}</datalist>`;

const surfaceRoleHelp = (id: string, roles: readonly string[]): string =>
  `<p class="surface-help" id="${id}">${roles.length > 0
    ? "Choose a pattern piece from the list."
    : "Type the piece name as the Pattern view shows it."}</p>`;

const surfaceAssetMarkup = (placement: ArtworkPlacement, index: number): string => {
  const assetId = typeof placement.assetId === "string" ? placement.assetId : "";
  const name = typeof placement.id === "string" ? placement.id : `artwork ${index + 1}`;
  return `<section class="surface-asset" data-surface-asset-row="${index}" aria-label="Local artwork image for ${escapeAttr(name)}">` +
    `<p class="surface-asset-status" data-surface-asset-status role="status">${assetId ? "Checking the image…" : "No image yet."}</p>` +
    `<img class="surface-asset-preview" data-surface-asset-preview data-asset-id="${escapeAttr(assetId)}" alt="" hidden/>` +
    `<button type="button" data-surface-asset-choose="${index}">${assetId ? "Replace image" : "Attach image"}</button>` +
    `<input type="file" data-surface-asset-file="${index}" accept="${SURFACE_FILE_ACCEPT}" aria-label="Choose an image for ${escapeAttr(name)}" hidden/>` +
    `<p class="surface-help">Drop an image here or choose one.</p></section>`;
};

const surfaceNumericFields = (
  p: ArtworkPlacement,
  index: number,
  ids: readonly (typeof SURFACE_NUMERIC)[number]["id"][],
): string => SURFACE_NUMERIC.filter((field) => ids.includes(field.id)).map((field) => {
  const controlId = `surface-${index}-${field.id}`;
  const describedBy = field.id === "widthCm" || field.id === "heightCm"
    ? `error-surface-${index} surface-size-help-${index}`
    : field.id === "dx" || field.id === "dy" || field.id === "scale" || field.id === "rotationDeg" || field.id === "zOrder"
      ? `error-surface-${index} surface-position-help-${index}`
      : `error-surface-${index} surface-source-pixels-help-${index}`;
  return `<div class="surface-field"><label for="input-${controlId}">${field.label}${field.unit ? ` (${field.unit})` : ""}</label>` +
    numericControlMarkup(controlId, `input-${controlId}`, `${field.label} artwork ${index + 1}`,
      surfaceNumber(p, field.id), undefined, undefined, field.step,
      `data-surface-index="${index}" data-surface-field="${field.id}" data-guidance-control="surface-${index}-${field.id}" aria-label="${field.label} artwork ${index + 1}" aria-describedby="${describedBy}"`,
      field.unit) + `</div>`;
}).join("");

const surfaceRow = (
  p: ArtworkPlacement,
  index: number,
  error: string | undefined,
  roles: readonly string[],
): string => {
  const safeId = escapeAttr(typeof p.id === "string" ? p.id : "");
  const rowLabel = `artwork ${index + 1}`;
  const sourceHelpId = `surface-source-help-${index}`;
  return `<article class="surface-placement-card" data-surface-row="${index}" aria-labelledby="surface-title-${index}">` +
    `<header class="surface-placement-header"><h3 id="surface-title-${index}">#${index + 1} · ${safeId || "Unnamed placement"}</h3>` +
    `<button type="button" data-surface-remove-index="${index}" aria-label="Remove ${rowLabel}${safeId ? ` ${safeId}` : ""}">Remove</button></header>` +
    `<fieldset class="surface-fieldset"><legend>Identity and target</legend>` +
    `<div class="surface-field"><label for="surface-id-${index}">Placement name</label>` +
    `<input id="surface-id-${index}" type="text" data-surface-index="${index}" data-surface-field="id" data-guidance-control="surface-${index}-id" value="${safeId}" aria-label="Placement name ${rowLabel}" aria-describedby="error-surface-${index}"/></div>` +
    `<div class="surface-field"><label for="surface-kind-${index}">Artwork type</label>` +
    `<select id="surface-kind-${index}" data-surface-index="${index}" data-surface-field="kind" data-guidance-control="surface-${index}-kind" aria-label="Artwork type ${rowLabel}" aria-describedby="error-surface-${index}">${surfaceKindOptions(typeof p.kind === "string" ? p.kind : "")}</select></div>` +
    `<div class="surface-field"><label for="surface-role-${index}">Pattern piece role</label>` +
    `<input id="surface-role-${index}" type="text" list="surface-piece-role-options" data-surface-index="${index}" data-surface-field="pieceRole" data-guidance-control="surface-${index}-pieceRole" value="${escapeAttr(typeof p.pieceRole === "string" ? p.pieceRole : "")}" aria-label="Pattern piece role ${rowLabel}" aria-describedby="error-surface-${index} surface-role-help-${index}"/>` +
    `${surfaceRoleHelp(`surface-role-help-${index}`, roles)}</div>` +
    `<div class="surface-field"><label for="surface-source-${index}">Source / asset reference (optional)</label>` +
    `<input id="surface-source-${index}" type="text" data-surface-index="${index}" data-surface-field="sourceName" data-guidance-control="surface-${index}-sourceName" value="${escapeAttr(typeof p.sourceName === "string" ? p.sourceName : "")}" aria-label="Source or asset reference ${rowLabel}" aria-describedby="error-surface-${index} ${sourceHelpId}"/>` +
    `<p class="surface-help" id="${sourceHelpId}">${SURFACE_SOURCE_HELP}</p></div></fieldset>` +
    `${surfaceAssetMarkup(p, index)}` +
    `<fieldset class="surface-fieldset"><legend>Placement size</legend>` +
    `<p class="surface-help" id="surface-size-help-${index}">Width and height are the size of the artwork area in cm.</p>` +
    `<div class="surface-numeric-stack">${surfaceNumericFields(p, index, ["widthCm", "heightCm"])}</div></fieldset>` +
    `<fieldset class="surface-fieldset"><legend>Position and appearance</legend>` +
    `<p class="surface-help" id="surface-position-help-${index}">Position is measured from the middle of the piece. A larger stack order sits on top.</p>` +
    `<div class="surface-numeric-stack">${surfaceNumericFields(p, index, ["dx", "dy", "scale", "rotationDeg", "zOrder"])}</div></fieldset>` +
    `<fieldset class="surface-fieldset"><legend>Source image size (optional)</legend>` +
    `<p class="surface-help" id="surface-source-pixels-help-${index}">Optional: the image’s size in pixels, to estimate print sharpness.</p>` +
    `<div class="surface-numeric-stack">${surfaceNumericFields(p, index, ["sourcePxWidth", "sourcePxHeight"])}</div></fieldset>` +
    `<p id="error-surface-${index}" class="surface-error" role="status" aria-live="polite">${error ?? ""}</p></article>`;
};

/** Artwork sets for one style: add/edit/remove with warn-only validation plus a
 * true-scale artwork-space preview. Positions on pieces arrive with print output. */
export function surfaceMarkup(data: SurfacePanelData): string {
  const roles = data.pieceRoles ?? [];
  const rows = data.placements.map((p, index) => surfaceRow(p, index, data.errors.get(index), roles)).join("");
  const list = rows === ""
    ? `<p class="surface-empty">No artwork placements on ${escapeAttr(data.style)} yet. Add one below.</p>`
    : `<div class="surface-placement-list">${rows}</div>`;
  const library = data.artworkLibrary
    ? artworkLibraryMarkup(data.artworkLibrary, data.placements, data.uiqArtworkEnabled ?? false)
    : "";
  const preview = `<div data-surface-preview-shell${data.preview === "" ? " hidden" : ""} class="surface-preview-shell"><h3>Placement preview · true scale</h3>` +
    `<div id="surface-preview">${data.preview}</div>` +
    `<p class="surface-help">This shows the artwork area, not the image itself.</p></div>`;
  const newDimension = (id: "width" | "height", label: string, value: number): string =>
    `<div class="surface-field"><label for="surface-new-${id}">Placement ${label.toLowerCase()} (cm)</label>` +
    `<input id="surface-new-${id}" type="number" min="0" step="any" value="${value}" inputmode="decimal" aria-describedby="surface-new-size-help surface-form-error" aria-label="New placement ${label.toLowerCase()} in centimetres"/></div>`;
  const form = `<section class="surface-add-form" aria-labelledby="surface-add-title">` +
    `<h3 id="surface-add-title">Add artwork placement</h3>` +
    `<fieldset class="surface-fieldset"><legend>Identity and target</legend>` +
    `<div class="surface-field"><label for="surface-new-id">Placement name</label><input id="surface-new-id" type="text" aria-label="New placement name" aria-describedby="surface-form-error"/></div>` +
    `<div class="surface-field"><label for="surface-new-kind">Artwork type</label><select id="surface-new-kind" aria-label="New artwork type" aria-describedby="surface-form-error">${surfaceKindOptions("print")}</select></div>` +
    `<div class="surface-field"><label for="surface-new-role">Pattern piece role</label><input id="surface-new-role" type="text" list="surface-piece-role-options" placeholder="Choose a role from the list" aria-label="New placement pattern piece role" aria-describedby="surface-new-role-help surface-form-error"/>${surfaceRoleHelp("surface-new-role-help", roles)}</div>` +
    `<div class="surface-field"><label for="surface-new-source">Source / asset reference (optional)</label><input id="surface-new-source" type="text" aria-label="New placement source or asset reference" aria-describedby="surface-new-source-help surface-form-error"/><p class="surface-help" id="surface-new-source-help">${SURFACE_SOURCE_HELP}</p></div></fieldset>` +
    `<fieldset class="surface-fieldset"><legend>Placement size</legend>` +
    `<p class="surface-help" id="surface-new-size-help">Width and height are the size of the artwork area in cm.</p>` +
    `<div class="surface-numeric-stack">${newDimension("width", "Width", 20)}${newDimension("height", "Height", 25)}</div></fieldset>` +
    `<div class="surface-dropzone" data-surface-new-dropzone>` +
    `<p>Drop one PNG, JPEG, WebP or SVG file here.</p>` +
    `<button id="surface-new-choose-file" type="button">Choose artwork file</button>` +
    `<input id="surface-new-file" type="file" accept="${SURFACE_FILE_ACCEPT}" aria-label="Choose local artwork image" hidden/>` +
    `<p id="surface-new-file-status" class="surface-asset-status" role="status" aria-live="polite">${escapeAttr(data.pendingAssetMessage ?? "Image optional.")}</p>` +
    `<button id="surface-new-clear-file" type="button" hidden>Clear selected image</button></div>` +
    `<button id="surface-add" type="button">Add placement</button>` +
    `<p id="surface-form-error" class="surface-error" role="status" aria-live="polite"></p></section>`;
  return panel("Surface", `<div class="surface-panel-content">${surfaceRoleOptions(roles)}<p class="surface-intro">Record where a print, patch or colour block goes. Images stay on this device and do not change the pattern.</p>${list}${library}${form}${preview}</div>`);
}

interface ExportFormat {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly garment?: string;
}

const PER_SIZE_EXPORTS: readonly ExportFormat[] = [
  { id: "export-svg", label: "SVG", description: "Cutting outline for this size" },
  { id: "export-dxf", label: "DXF", description: "For CAD software, this size" },
  { id: "export-pdf", label: "PDF", description: "Pages to print and tape, this size" },
  { id: "export-a0", label: "A0", description: "One large sheet, this size" },
  { id: "export-tee-selected-techpack", label: "Tech Pack · selected size", description: "Specs for this size", garment: "tee" },
];

const WHOLE_RUN_EXPORTS: readonly ExportFormat[] = [
  { id: "export-techpack", label: "Tech Pack", description: "Specs and construction for all sizes" },
  { id: "export-projector", label: "Projector", description: "For projector cutting, all sizes" },
];

const SURFACE_EXPORTS: readonly ExportFormat[] = [
  { id: "export-surface-sheet", label: "Print sheet", description: "Artwork at true size" },
];

const exportFormatMarkup = (format: ExportFormat, activeGarment: string): string =>
  `<div class="export-format" data-export-format="${format.id}"${format.garment && format.garment !== activeGarment ? " hidden" : ""}>` +
  `<button id="${format.id}" type="button" aria-describedby="${format.id}-description" ` +
  `title="${format.description}" class="export-format-button">${format.label}</button>` +
  `<span id="${format.id}-description" class="export-format-description">${format.description}</span></div>`;

/** Download buttons for the export files, a size picker, plus Save/Load pattern state.
 *  The size picker drives every selected-size export and the Single size nesting
 *  scope; whole-run documents deliberately remain independent of that choice. */
export function exportButtonsMarkup(sizes: readonly SizeStep[], activeGarment = "tee", teeNeckbandOptions: GarmentOptions = {}): string {
  const options = sizes
    .map((s) => `<option value="${s.step}" ${s.step === 0 ? "selected" : ""}>${s.label}</option>`)
    .join("");
  const sizePicker =
    `<label class="export-size-picker">` +
    `Size <select id="export-size" aria-label="Size" style="padding:4px 8px;font-size:14px;background:${T.background};` +
    `color:${T.line};border:1px solid ${BORDER};border-radius:5px">${options}</select></label>`;
  const teeNeckbandControls = TEE_NECKBAND_OPTIONS.map((option) => {
    const stored = teeNeckbandOptions[option.id];
    const value = Number.isFinite(stored) ? stored : option.defaultValue;
    const inputId = "tee-neckband-" + option.id;
    return '<label style="display:flex;flex-direction:column;gap:4px;min-width:150px;font-size:14px;color:' + T.label + '">' +
      option.label + ' (' + option.unit + ')' +
      '<input id="' + inputId + '" data-tee-neckband-option="' + option.id + '" type="number" required value="' + value +
      '" min="' + option.min + '" max="' + option.max + '" step="' + option.step +
      '" aria-describedby="tee-neckband-control-help tee-neckband-control-error" ' +
      'style="box-sizing:border-box;max-width:180px;padding:6px 8px;background:' + T.background + ';color:' + T.line +
      ';border:1px solid ' + BORDER + ';border-radius:5px;font:inherit"/></label>';
  }).join("");
  const teeNeckband =
    '<div data-export-scope="tee-neckband" class="export-scope"' + (activeGarment === "tee" ? "" : " hidden") + '>' +
    '<div class="export-scope-heading"><strong>Tee neckband</strong><span>Band strip for the selected size</span></div>' +
    '<fieldset data-tee-neckband-controls style="display:flex;flex-direction:column;gap:8px;margin:0 0 8px;padding:8px;border:1px solid ' + BORDER + '">' +
    '<legend>Neckband settings</legend><div style="display:flex;gap:10px;flex-wrap:wrap">' + teeNeckbandControls + '</div>' +
    '<p id="tee-neckband-control-help" style="margin:0;font-size:14px;color:' + T.label + '">These two settings change only the neckband file.</p>' +
    '<p id="tee-neckband-v-limitation" role="status" hidden style="margin:0;font-size:14px;color:' + T.lineActive + '">There is no V-neck band pattern for this top, so no neckband file is offered.</p>' +
    '<p id="tee-neckband-control-error" role="alert" aria-live="polite" hidden style="margin:0;color:' + T.lineActive + '"></p></fieldset>' +
    '<div class="export-format-grid"><div class="export-format" data-export-format="export-tee-neckband">' +
    '<button id="export-tee-neckband" type="button" aria-describedby="export-tee-neckband-description tee-neckband-v-limitation" ' +
    'title="Rib strip sized from this neckline. Print at 100% and check the 10 cm line." class="export-format-button">Neckband SVG</button>' +
    '<span id="export-tee-neckband-description" class="export-format-description">' +
    'Rib strip sized from this neckline. Print at 100% and check the 10 cm line.</span>' +
    '</div></div></div>';
  const scope = (name: string, title: string, consequence: string, formats: readonly ExportFormat[]): string =>
    `<div data-export-scope="${name}" class="export-scope">` +
    `<div class="export-scope-heading"><strong>${title}</strong><span>${consequence}</span></div>` +
    `<div class="export-format-grid">${formats.map((format) => exportFormatMarkup(format, activeGarment)).join("")}</div></div>`;
  return `<div id="export-host" style="display:flex;flex-direction:column;gap:2px;align-items:stretch;flex-wrap:wrap;margin:4px 0">` +
    `<div style="font-size:14px;color:${T.label};text-transform:uppercase;letter-spacing:0.04em">Export</div>` +
    `<div class="export-size-context">${sizePicker}</div>` +
    scope("selected-size", "Selected size files", "Files for the size above", PER_SIZE_EXPORTS) +
    teeNeckband +
    scope("whole-run", "All sizes", "Every size in one file", WHOLE_RUN_EXPORTS) +
    scope("current-style", "Artwork", "Artwork on this style", SURFACE_EXPORTS) +
    `<details id="production-pack-details" class="tech-pack-presentation">` +
    `<summary>Record of a saved version</summary>` +
    `<div id="production-pack-host" aria-live="polite"></div>` +
    `<div id="production-pack-import-review-host" aria-live="polite"></div></details>` +
    `</div>`;
}

/** Material cards plus a native selector — drives ease and compatibility guidance only. */
export function fabricStretchMarkup(current: string): string {
  const options = STRETCH_FABRICS
    .map((f) => `<option value="${f.name}" ${f.name === current ? "selected" : ""}>${screenFabricName(f.name)}</option>`)
    .join("");
  const cards = STRETCH_FABRICS.map((f) => `<button type="button" class="material-card" ` +
    `data-material-option="${f.name}" aria-pressed="${f.name === current}" aria-label="Choose ${screenFabricName(f.name)}">` +
    `<span class="material-card-name">${screenFabricName(f.name)}</span>` +
    `<span class="material-card-detail">${f.family === "knit" ? `${f.stretchPercent}% stretch` : "Stable woven"}</span></button>`).join("");
  return `<div id="stretch-host" role="group" aria-label="Material and stretch" style="display:flex;flex-direction:column;gap:7px;margin:4px 0">` +
    `<span style="font-size:14px;color:${T.label};text-transform:uppercase;letter-spacing:0.04em">Material / stretch</span>` +
    `<select id="stretch-select" class="studio-visually-hidden" aria-label="Material and stretch">${options}</select>` +
    `<div id="material-choices" class="material-cards" role="group" aria-label="Material choices" tabindex="-1" data-guidance-control="stretchFabric">${cards}</div>` +
    `<span style="font-size:14px;color:${T.label};line-height:1.35">Sets the material advice and the Tech Pack material; garment color is separate.</span></div>`;
}

/** Pattern/body stay primary; the remaining canvas views use native disclosure. */
export function viewToggleMarkup(active: string): string {
  const btn = (id: string, label: string, on: boolean): string =>
    `<button id="${id}" type="button" aria-pressed="${on}" style="padding:5px 12px;font-size:14px;cursor:pointer;` +
    `background:${on ? T.lineActive : T.background};color:${on ? T.onActive : T.line};` +
    `border:1px solid ${BORDER};border-radius:5px">${label}</button>`;
  return `<div id="view-toggle-host" role="group" aria-label="Canvas view" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0">` +
    `<span style="font-size:14px;color:${T.label};text-transform:uppercase;letter-spacing:0.04em;` +
    `margin-right:4px">View</span>` +
    `${btn("view-pattern", "Pattern", active === "pattern")}` +
    `${btn("view-body", "Body", active === "body")}` +
    `<details id="advanced-views"><summary id="advanced-view-label">More views</summary>` +
    `<div class="advanced-view-menu">` +
    `${btn("view-nest", "Size run", active === "nest")}` +
    `${btn("view-spec", "Spec", active === "spec")}` +
    `${btn("view-fabric", "Marker", active === "fabric")}` +
    `${btn("view-check", "Check", active === "check")}` +
    `${btn("view-edit", "Edit", active === "edit")}` +
    `${btn("view-flat", "Technical flat", active === "flat")}</div></details>` +
    `<p id="flat-view-availability" hidden role="note" style="flex-basis:100%;margin:2px 0;font-size:14px"></p></div>`;
}

export function technicalFlatFaceToggleMarkup(active: "FRONT_FLAT" | "BACK_FLAT"): string {
  const button = (id: string, label: string, kind: "FRONT_FLAT" | "BACK_FLAT"): string =>
    `<button id="${id}" type="button" data-technical-flat-face="${kind}" aria-pressed="${active === kind}" ` +
    `style="padding:5px 10px;font-size:14px;cursor:pointer;border:1px solid ${BORDER};border-radius:5px;` +
    `background:${active === kind ? T.lineActive : T.background};color:${active === kind ? T.onActive : T.line}">${label}</button>`;
  return `<div role="group" aria-label="Technical flat face" data-technical-flat-face-group ` +
    `style="display:flex;gap:6px;align-items:center;margin:0 0 8px">` +
    `${button("technical-flat-front", "Front", "FRONT_FLAT")}${button("technical-flat-back", "Back", "BACK_FLAT")}</div>`;
}

export type BodyCroquisView = "front-back" | "front" | "back" | "side";

/** The Body view's projection selector. Side is intentionally a separate
 * presentation mode because it is a schematic envelope, not another measured
 * front/back panel. */
export function bodyCroquisToggleMarkup(active: BodyCroquisView): string {
  const btn = (id: string, label: string, on: boolean): string =>
    `<button id="${id}" type="button" aria-label="Show ${label.toLowerCase()} body figure" aria-pressed="${on}" style="padding:4px 10px;font-size:14px;cursor:pointer;` +
    `background:${on ? T.lineActive : T.background};color:${on ? T.onActive : T.line};` +
    `border:1px solid ${BORDER};border-radius:5px">${label}</button>`;
  return `<div id="body-croquis-toggle-host" role="group" aria-label="Body figure" style="display:none;gap:6px;align-items:center;` +
    `margin:0 0 4px 2px"><span style="font-size:14px;color:${T.label};text-transform:uppercase;` +
    `letter-spacing:0.04em;margin-right:2px">Body figure</span>` +
    `${btn("body-front-back", "Front + Back", active === "front-back")}` +
    `${btn("body-front", "Front", active === "front")}` +
    `${btn("body-back", "Back", active === "back")}` +
    `${btn("body-side", "Side", active === "side")}</div>`;
}

const INSPECTION_TITLES: Record<string, string> = {
  pattern: "Pattern inspection",
  body: "Body figure inspection",
  nest: "Size-run inspection",
  fabric: "Marker inspection",
  check: "Check view",
  edit: "Pattern edit inspection",
  spec: "Specification inspection",
  assembled: "Assembled preview",
};

const PATTERN_MARK_KIND_LABELS: Record<PatternMark["kind"], string> = {
  cutLine: "Cut line",
  foldLine: "Fold line",
  placementLine: "Placement line",
  button: "Button mark",
  buttonhole: "Buttonhole mark",
  placementPoint: "Placement point",
};

interface PatternKeyEntry {
  readonly role: PatternAnnotationRole;
  readonly kind: string;
  readonly label: string;
  count: number;
}

/** Keep piece names and construction text out of the scaled pattern geometry. */
export function patternAnnotationKeyMarkup(
  pieces: readonly Piece[],
  selectedPieceName: string | null = null,
  feedback = "",
): string {
  const pieceItems = pieces.map((piece, index) => {
    const entries = new Map<string, PatternKeyEntry>();
    const addEntry = (entry: PatternKeyEntry): void => {
      const key = `${entry.role}\u0000${entry.kind}\u0000${entry.label}`;
      const existing = entries.get(key);
      if (existing) existing.count += 1;
      else entries.set(key, { ...entry });
    };
    if (piece.onFold) {
      addEntry({ role: "instruction", kind: "Cutting", label: "Cut on fold", count: 1 });
    }
    for (const mark of piece.marks ?? []) {
      const label = mark.label?.trim();
      if (!label) continue;
      addEntry({
        role: mark.labelRole ?? "label",
        kind: PATTERN_MARK_KIND_LABELS[mark.kind],
        label,
        count: 1,
      });
    }
    const annotations = [...entries.values()].map((entry) => {
      const role = entry.role === "instruction" ? "Instruction" : "Label";
      const roleClass = entry.role === "instruction" ? "instruction" : "label";
      const count = entry.count > 1 ? ` <span class="pattern-annotation-count">(${entry.count} marks)</span>` : "";
      return `<li class="pattern-annotation-row pattern-annotation-row--${roleClass}">` +
        `<span class="pattern-annotation-role">${role}</span>` +
        `<span class="pattern-annotation-kind">${entry.kind}</span>` +
        `<span class="pattern-annotation-text">${escapeAttr(entry.label)}${count}</span></li>`;
    }).join("");
    const noAnnotations = annotations ? "" :
      `<li class="pattern-annotation-empty">No written construction marks.</li>`;
    const name = escapeAttr(piece.name.toUpperCase());
    const selected = piece.name === selectedPieceName;
    return `<li class="pattern-piece-key-item"><h4 class="pattern-piece-key-heading">` +
      `<button type="button" class="pattern-piece-key-select" data-pattern-piece-index="${index}" ` +
      `data-pattern-piece-name="${escapeAttr(piece.name)}" aria-pressed="${selected}" ` +
      `aria-label="Open related measurements for ${name} pattern block">` +
      `<span class="pattern-piece-key-index" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>` +
      `<span class="pattern-piece-key-name">${name}</span>` +
      `<span class="pattern-piece-key-action" aria-hidden="true">Measurements ↗</span></button></h4>` +
      `<ul class="pattern-piece-key-annotations">${annotations}${noAnnotations}</ul></li>`;
  }).join("");
  const feedbackMarkup = `<p id="pattern-measurement-feedback" class="pattern-measurement-feedback" ` +
    `role="status" aria-live="polite"${feedback === "" ? " hidden" : ""}>${escapeAttr(feedback)}</p>`;
  return `<aside id="pattern-annotation-key" aria-labelledby="pattern-annotation-title" ` +
    `style="--pattern-heading-color:${T.line};--pattern-label-color:${T.label};` +
    `--pattern-instruction-color:${T.warn};--pattern-key-background:${T.background}">` +
    `<header class="pattern-annotation-key-header"><h3 id="pattern-annotation-title">Pattern key</h3>` +
    `<p>Activate a piece or its name to open related measurements. Names, labels, and instructions follow piece order; text stays outside the cut shapes.</p></header>` +
    feedbackMarkup +
    `<ol class="pattern-piece-key">${pieceItems}</ol></aside>`;
}

/** A bounded inspection frame for every main canvas. SVGs are deliberately
 * labelled and live inside a scrollable viewport so a narrow/portrait drawing
 * cannot make the whole page unusably tall or disappear at intrinsic size. */
export function inspectionMarkup(content: string, view: string): string {
  const title = INSPECTION_TITLES[view] ?? "Canvas inspection";
  const patternClass = view === "pattern" ? " pattern-inspection" : "";
  return `<section id="canvas-inspection" class="inspection-frame${patternClass}" data-inspection-view="${view}" aria-labelledby="inspection-title">` +
    `<div id="inspection-toolbar" role="group" aria-label="${title} controls">` +
    `<h2 id="inspection-title">${title}</h2>` +
    `<button type="button" data-inspection-zoom="out" aria-label="Zoom out" style="padding:3px 8px;cursor:pointer;background:${T.background};color:${T.line};border:1px solid ${BORDER};border-radius:5px">−</button>` +
    `<button type="button" data-inspection-zoom="fit" aria-label="Fit inspection" style="padding:3px 8px;cursor:pointer;background:${T.background};color:${T.line};border:1px solid ${BORDER};border-radius:5px">Fit</button>` +
    `<button type="button" data-inspection-zoom="in" aria-label="Zoom in" style="padding:3px 8px;cursor:pointer;background:${T.background};color:${T.line};border:1px solid ${BORDER};border-radius:5px">+</button>` +
    `<output id="inspection-zoom" aria-live="polite" style="min-width:38px;text-align:right;font-size:14px;color:${T.label}">100%</output>` +
    `</div>` +
    `<div id="inspection-viewport" role="region" aria-label="Scrollable ${title}" tabindex="0">` +
    `<div id="inspection-content">${content}</div></div>` +
    `<div id="spatial-guidance-host" aria-live="polite"></div></section>`;
}

const catalogPreviews = new Map<string, string>();
// Thumbnails are data-URI images, which cannot read page properties, so each theme is drawn and cached.
function catalogThumbnail(theme: ResolvedTheme, key: string, request: Omit<CatalogPreviewRequest, "palette">): string {
  const cacheKey = `${theme}:${key}`;
  if (!catalogPreviews.has(cacheKey)) {
    catalogPreviews.set(cacheKey, catalogPreviewMarkup({ ...request, palette: activeCanvasPalette(theme) }));
  }
  return catalogPreviews.get(cacheKey)!;
}

function starterThumbnail(theme: ResolvedTheme, entry: (typeof STARTER_REGISTRY.entries)[number]): string {
  return catalogThumbnail(theme, entry.entryId, { recipeId: entry.recipeId, configuration: entry.configuration,
    teeConstruction: entry.teeConstruction, starterEntryId: entry.entryId });
}

/** Swap only the decorative thumbnails, so card selection, search and listeners stay as they are. */
export function refreshCatalogThumbnails(root: ParentNode, theme: ResolvedTheme): void {
  const replace = (card: string, markup: string): void => {
    const preview = root.querySelector(`${card} > .catalog-preview`);
    if (preview) preview.outerHTML = markup;
  };
  for (const g of GARMENTS) {
    replace(`#garment-${g.name}`, catalogThumbnail(theme, g.name, { recipeId: g.name, mainPiecesOnly: true }));
  }
  for (const entry of STARTER_REGISTRY.entries) {
    replace(`[data-starter-entry-id="${entry.entryId}"]`, starterThumbnail(theme, entry));
  }
}

export function garmentToggleMarkup(
  active: string,
  activeStarterId: string | null = null,
  teeConstruction: TeeConstruction = "set-in",
  theme: ResolvedTheme = "light",
): string {
  const cards = GARMENTS.map((g) => {
    const ui = GARMENT_UI[g.name];
    return `<button id="garment-${g.name}" class="garment-card" type="button" data-catalog-item ` +
      `data-garment-region="${ui.region}" aria-pressed="${g.name === active}" aria-label="Choose ${g.label}">` +
      catalogThumbnail(theme, g.name, { recipeId: g.name, mainPiecesOnly: true }) +
      `<span class="garment-card-title">${g.label}</span>` +
      `<span class="garment-card-summary">${ui.summary}</span>` +
      `<span class="garment-card-detail">${ui.detail}</span></button>`;
  }).join("");
  const starterCards = (entries: typeof STARTER_REGISTRY.entries): string => entries.map((entry) => {
    const selected = entry.entryId === activeStarterId;
    const limitsId = `starter-limits-${entry.entryId}`;
    const words = starterScreenText(entry);
    const controls = words.changes.map((line) => `<li>${escapeAttr(line)}</li>`).join("");
    return `<article class="starter-entry-card" data-catalog-item data-starter-entry="${escapeAttr(entry.entryId)}">` +
      `<button id="starter-${escapeAttr(entry.entryId)}" class="garment-card starter-entry-select" type="button" ` +
      `data-starter-entry-id="${escapeAttr(entry.entryId)}" aria-pressed="${selected}" aria-describedby="${limitsId}">` +
      starterThumbnail(theme, entry) +
      `<span class="garment-card-title">${escapeAttr(screenGarmentName(entry.label))}</span>` +
      `<span class="garment-card-summary">${escapeAttr(words.summary)}</span>` +
      `</button>` +
      `<details id="${limitsId}" class="starter-entry-limits"><summary>About this starter</summary>` +
      `<p>${escapeAttr(words.about)}</p>` +
      (words.startsWith ? `<p>${escapeAttr(words.startsWith)}</p>` : "") +
      `<ul>${controls}</ul></details></article>`;
  }).join("");
  const blankEntries = STARTER_REGISTRY.entries.filter((entry) => entry.catalogKind === "blank");
  const customEntries = STARTER_REGISTRY.entries.filter((entry) => entry.catalogKind === "custom-measurement");
  return `<div id="garment-toggle-host" role="group" aria-label="Garments and starting designs" class="garment-library">` +
    `<div class="garment-library-heading"><span>Choose a starting garment</span><span>${GARMENTS.length} drafting blocks</span></div>` +
    `<div id="starter-catalog-search-group" class="starter-catalog-search" role="search" hidden>` +
    `<label for="starter-catalog-search">Search garments and starters</label>` +
    `<div class="starter-catalog-search-row"><input id="starter-catalog-search" type="search" autocomplete="off" ` +
    `placeholder="Name, use or construction" aria-describedby="starter-catalog-search-status">` +
    `<button id="starter-catalog-search-reset" type="button">Clear search</button></div>` +
    `<p id="starter-catalog-search-status" role="status" aria-live="polite"></p></div>` +
    `<section data-catalog-section aria-label="Drafting blocks"><div class="garment-card-grid">${cards}</div></section>` +
    `<fieldset id="tee-construction-controls"${active === "tee" ? "" : " hidden"}>` +
    `<legend>Tee construction</legend><label for="tee-construction">Shoulder and sleeve construction</label>` +
    `<select id="tee-construction" aria-describedby="tee-construction-help"><option value="set-in"${teeConstruction === "set-in" ? " selected" : ""}>Set-in sleeve</option>` +
    `<option value="raglan"${teeConstruction === "raglan" ? " selected" : ""}>Raglan sleeve</option></select>` +
    // Filled only while Raglan is chosen, where the neckline choice would otherwise be.
    `<p id="tee-construction-help" role="status" hidden></p></fieldset>` +
    `<div class="template-toolbar"><button id="templates-back" type="button">Back to the pattern</button></div>` +
    `<section id="template-preview" aria-labelledby="template-preview-title" hidden></section>` +
    `<section id="starter-registry" aria-label="Starting designs">` +
    `<section id="starter-blank-library" aria-labelledby="starter-blank-library-heading" data-catalog-section>` +
    `<div class="garment-library-heading"><span id="starter-blank-library-heading">Starter Blank Library</span><span>${blankEntries.length}</span></div>` +
    `<div class="garment-card-grid">${starterCards(blankEntries)}</div></section>` +
    `<section id="custom-measurement-candidates" aria-labelledby="custom-measurement-candidates-heading" data-catalog-section>` +
    `<div class="garment-library-heading"><span id="custom-measurement-candidates-heading">Custom measurement candidates</span><span>${customEntries.length}</span></div>` +
    `<div class="garment-card-grid">${starterCards(customEntries)}</div></section></section></div>`;
}

/** Dart tools, shown only when the piece being edited actually has a dart.
 *  Moving a dart is a pure pivot about the apex: same wedge, new seam, same fit.
 *  Truing blends the corner the old dart leaves behind. */
export function dartControlsMarkup(hasDart: boolean, canTrue: boolean): string {
  if (!hasDart) return "";
  const btn = (id: string, label: string): string =>
    `<button id="${id}" type="button" style="padding:5px 10px;font-size:14px;cursor:pointer;` +
    `background:${T.background};color:${T.line};border:1px solid ${BORDER};` +
    `border-radius:5px">${label}</button>`;
  const trueBtn = canTrue ? btn("dart-true", "True side seam") : "";
  return `<div style="display:flex;gap:8px;align-items:center;margin-top:6px;font-size:14px;` +
    `color:${T.label}">` +
    `<span style="flex:1">Move the dart: the same shaping, a different seam.</span>` +
    `${btn("dart-shoulder", "→ Shoulder")}${btn("dart-hem", "→ Hem")}${trueBtn}</div>`;
}

/** The Edit-view contract + reset. The existing freeform editor is still a
 * preview; deterministic draft checks report problems without suggesting this
 * preview has become a saved or exportable pattern. */
export function editorHintMarkup(
  issues: readonly SemanticEditIssue[] = [],
  editedRole = "front",
): string {
  const validationMarkup = issues.length > 0
    ? `<div role="alert" aria-live="assertive" data-editor-validation="invalid" ` +
      `style="margin:6px 0 0;padding:8px;border:1px solid ${T.warn};border-left-width:4px;background:var(--ui-warn-tint);color:${T.warn}">` +
      `<strong>This shape cannot be used yet: ${issues.length} ${issues.length === 1 ? "problem" : "problems"}.</strong> ` +
      `Your pattern files still use your measurements.` +
      `<ul style="margin:4px 0 0;padding-left:22px">${issues.map((issue) =>
        `<li data-editor-issue="${escapeAttr(issue.code)}">${escapeAttr(issue.message)}</li>`).join("")}</ul></div>`
    : `<span hidden data-editor-validation="valid"></span>`;
  return `<div data-editor-contract="preview-only" style="margin-top:6px;font-size:14px;color:${T.label}">` +
    `<div style="display:flex;gap:10px;align-items:center">` +
    `<span style="flex:1"><strong style="color:${T.line}">Try a shape on the ${escapeAttr(editedRole)} piece.</strong> ` +
    `This does not change your measurements, saves or files.</span>` +
    `<button id="editor-reset" type="button" style="padding:5px 10px;font-size:14px;cursor:pointer;` +
    `background:${T.background};color:${T.line};border:1px solid ${BORDER};border-radius:5px">` +
    `Reset to draft</button></div>` + validationMarkup + `</div>`;
}

export interface SemanticEditorHintState {
  readonly status: "checking" | "ready" | "blocked" | "rebase-required" | "failed";
  readonly roles: readonly string[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly canRebase: boolean;
  readonly hasEdits: boolean;
  readonly feedback?: string;
}

/** Persisted edit controls and their source/revision limitations. */
export function semanticEditorHintMarkup(
  issues: readonly SemanticEditIssue[],
  editedRole: string,
  state: SemanticEditorHintState,
): string {
  const roleOptions = [...new Set(state.roles)].map((role) =>
    '<option value="' + escapeAttr(role) + '"' + (role === editedRole ? " selected" : "") + ">" +
    escapeAttr(role.replace(/([A-Z])/g, " $1").replace(/[-_]/g, " ")) + "</option>").join("");
  const statusText = state.status === "checking" ? "Checking"
    : state.status === "rebase-required" ? "Review your edits"
      : state.status === "failed" ? "Pattern unavailable"
        : state.status === "blocked" ? "Edit needs a fix"
          : "Ready for editing";
  const issueList = issues.length > 0
    ? '<ul style="margin:4px 0 0;padding-left:22px">' + issues.map((issue) =>
      '<li data-editor-issue="' + escapeAttr(issue.code) + '"' +
      (issue.sizeLabel ? ' data-editor-size="' + escapeAttr(issue.sizeLabel) + '"' : "") + ">" +
      (issue.sizeLabel ? escapeAttr(issue.sizeLabel) + ": " : "") + escapeAttr(issue.message) + "</li>").join("") + "</ul>"
    : "";
  const validation = state.status === "checking"
    ? '<p role="status" data-editor-validation="checking">Checking your edit in every size. Files wait until it is done.</p>'
    : state.status === "failed"
      ? '<div role="alert" data-editor-validation="failed">The pattern could not be checked, so editing and files are paused.' + issueList + "</div>"
      : state.status === "rebase-required"
        ? '<div role="alert" data-editor-validation="rebase-required"><strong>Your measurements changed.</strong> Check your edits before using them, or clear them.' + issueList + "</div>"
        : issues.length > 0
          ? '<div role="alert" aria-live="assertive" data-editor-validation="invalid">' +
            "<strong>Edit needs a fix.</strong> Your files are paused until it is fixed or cleared." + issueList + "</div>"
          // A passing edit says nothing; the empty marker keeps the state readable to scripts.
          : '<span hidden data-editor-validation="valid"></span>';
  const feedback = state.feedback
    ? '<p role="alert" data-editor-feedback>' + escapeAttr(state.feedback) + "</p>"
    : "";
  return '<div data-editor-contract="semantic" style="margin-top:6px;font-size:14px;color:' + T.label + '">' +
    '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
    '<label for="editor-role" style="color:' + T.line + '">Pattern piece</label>' +
    '<select id="editor-role" aria-label="Pattern piece">' + roleOptions + "</select>" +
    '<button id="editor-undo" type="button"' + (state.canUndo ? "" : " disabled") + ">Undo edit</button>" +
    '<button id="editor-redo" type="button"' + (state.canRedo ? "" : " disabled") + ">Redo edit</button>" +
    '<button id="editor-rebase" type="button"' + (state.canRebase ? "" : " hidden") + ">Update edits</button>" +
    '<button id="editor-reset" type="button"' + (state.hasEdits ? "" : " disabled") + ">Clear all edits</button>" +
    '<span role="status" data-editor-state>' + statusText + "</span></div>" +
    "<p>Drag a corner or curve point, or type its position in cm. The body and assembled pictures do not show edits.</p>" +
    feedback + validation + "</div>";
}

/** Numeric equivalents for every pointer handle. They keep Edit usable with a
 * keyboard or assistive technology while retaining the pointer canvas as a
 * quick exploratory surface. */
export function editorHandleControlsMarkup(handles: readonly Handle[]): string {
  const rows = handles.map((handle, index) => {
    const label = handle.kind === "vertex" ? `Corner ${index + 1}` : `Curve control ${index + 1}`;
    const input = (axis: "x" | "y", value: number): string =>
      `<label style="display:inline-flex;gap:4px;align-items:center;font-size:14px;color:${T.label}">` +
      `${axis.toUpperCase()} ${numericControlMarkup(
        `editor-${handle.id}-${axis}`, `editor-coordinate-${handle.id}-${axis}`,
        `${label} ${axis.toUpperCase()} coordinate`, value, undefined, undefined, 0.1,
        `data-editor-coordinate data-editor-handle-id="${handle.id}" data-editor-axis="${axis}" ` +
        `aria-label="${label} ${axis.toUpperCase()} coordinate"`, "cm",
      )}</label>`;
    return `<div data-editor-handle="${handle.id}" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px">` +
      `<span style="min-width:116px;color:${T.line};font-size:14px">${label} <span style="color:${T.label}">(${handle.id})</span></span>` +
      `${input("x", handle.pos.x)}${input("y", handle.pos.y)}</div>`;
  }).join("");
  return `<section data-editor-handle-controls role="group" aria-labelledby="editor-coordinates-title" ` +
    `style="margin-top:8px;padding-top:8px;border-top:1px solid ${BORDER}">` +
    `<h3 id="editor-coordinates-title" style="margin:0 0 4px;font-size:14px;color:${T.line}">Keyboard handle coordinates</h3>` +
    `<p style="margin:0 0 8px;font-size:14px;color:${T.label}">Enter a number in cm, then leave the field to apply it.</p>` +
    rows + `</section>`;
}

/** Fabric-width input for the nesting estimator (a cutting setting, not a body number).
 *  Wrapped in an id'd host so the app can hide it in views where it does nothing. */
export function fabricWidthMarkup(width: number): string {
  const scopeBtn = (id: string, label: string, description: string, on: boolean): string =>
    `<button id="${id}" type="button" aria-pressed="${on}" aria-label="${description}" aria-describedby="nest-scope-help" style="padding:4px 10px;font-size:14px;cursor:pointer;` +
    `background:${on ? T.lineActive : "transparent"};color:${on ? T.onActive : T.label};` +
    `border:1px solid ${BORDER};border-radius:5px">${label}</button>`;
  const widthInput = numericControlMarkup(
    "fabric-width", "fabric-width", "Fabric width", width, 30, 300, 1,
    `aria-label="Fabric width" data-guidance-control="fabric-width" aria-describedby="error-fabric-width"`, "cm",
  );
  return `<div id="fabric-width-host" role="group" aria-label="Nesting scope" style="display:none;gap:8px;align-items:center;margin:4px 0">` +
    `<span style="font-size:14px;color:${T.label};text-transform:uppercase;letter-spacing:0.04em;` +
    `margin-right:4px">Fabric width</span>` +
    `${widthInput}<span id="error-fabric-width" role="status"></span>` +
    `<span style="width:8px"></span>` +
    `${scopeBtn("nest-single", "Single size", "Nest the selected size only", true)}` +
    `${scopeBtn("nest-marker", "Graded marker", "Nest every graded size", false)}` +
    `<span id="nest-scope-help" style="font-size:14px;color:${T.label};flex-basis:100%">` +
    `Single size uses <strong id="nest-selected-size">M</strong>; Graded marker includes every graded size.</span></div>`;
}

/** Nesting-intelligence planning controls and readouts. Rendered once per
 * mount inside #nest-intel-host (fabric view only); draw() syncs values,
 * errors, and readouts imperatively so typing never loses focus. */
export function nestIntelMarkup(
  bufferRaw: string,
  availableRaw: string,
  napAware: boolean,
  operationalClarityEnabled = false,
): string {
  const bufferValue = bufferRaw.trim() === "" ? NaN : Number(bufferRaw);
  const availableValue = availableRaw.trim() === "" ? NaN : Number(availableRaw);
  const bufferInput = numericControlMarkup(
    "nest-buffer", "nest-buffer", "Cutting buffer", bufferValue, 0, 50, 1,
    `data-guidance-control="nesting-buffer" aria-label="Cutting buffer" aria-describedby="error-nest-buffer"`,
    "%",
  );
  const availableInput = numericControlMarkup(
    "nest-available", "nest-available", "Fabric on hand", availableValue, undefined, undefined, 0.5,
    `data-guidance-control="nesting-available" aria-label="Fabric on hand" aria-describedby="error-nest-available"`,
    "cm",
  );
  return `<div id="nest-intel-host" role="group" aria-label="Nesting intelligence" style="display:none;gap:8px;align-items:flex-start;flex-wrap:wrap;margin:4px 0">` +
    `<span style="font-size:14px;color:${T.label};text-transform:uppercase;letter-spacing:0.04em;margin-right:4px">Planning</span>` +
    `<div><div style="font-size:14px;color:${T.label};margin-bottom:2px">Cutting buffer</div>${bufferInput}` +
    `<p id="error-nest-buffer" role="status" style="font-size:14px;color:${T.lineActive};margin:4px 0 0;min-height:16px"></p></div>` +
    `<div><div style="font-size:14px;color:${T.label};margin-bottom:2px">Fabric on hand (optional)</div>${availableInput}` +
    `<p id="error-nest-available" role="status" style="font-size:14px;color:${T.label};margin:4px 0 0;min-height:16px"></p></div>` +
    `<label style="font-size:14px;color:${T.line};display:inline-flex;gap:6px;align-items:center">` +
    `<input id="nest-nap" type="checkbox"${napAware ? " checked" : ""} aria-label="Directional print"/>Directional print</label>` +
    (operationalClarityEnabled
      ? `<section id="nest-readout" class="nest-readout nest-readout--clarity" role="status" aria-label="Nesting estimate" aria-live="polite">` +
        `<div class="nest-readout-heading"><strong>Nesting estimate</strong><span id="nest-intel-scope"></span></div>` +
        `<div class="nest-readout-facts"><span id="nest-required"></span><span id="nest-planned"></span>` +
        `<span id="nest-waste"></span><span id="nest-available-state"></span></div>` +
        `<p id="nest-verdict" class="nest-readout-verdict"></p>` +
        `<p id="nest-nap-notice" class="nest-readout-caveat"></p></section>`
      : `<div id="nest-readout" role="status" aria-label="Nesting estimate" style="font-size:14px;color:${T.line};flex-basis:100%;line-height:1.6">` +
        `<span id="nest-intel-scope"></span><span id="nest-required"></span><span id="nest-planned"></span>` +
        `<span id="nest-waste"></span><span id="nest-available-state"></span><span id="nest-verdict"></span>` +
        `<span id="nest-nap-notice"></span></div>`) + `</div>`;
}

/** Precomputed Nesting-intelligence readout lines. Pure so every
 * display/null arm is unit-testable; the app only assigns the strings. */
export interface NestIntelReadout {
  readonly scope: string;
  readonly required: string;
  readonly planned: string;
  readonly waste: string;
  readonly available: string;
  readonly verdict: string;
  readonly nap: string;
  readonly bufferError: string;
  readonly availableError: string;
}

export function nestIntelReadout(
  requiredLengthCm: number,
  utilization: number,
  bufferRaw: string,
  availableRaw: string,
  napAware: boolean,
  scopeLabel: string,
  unavailableReason: string | null = null,
): NestIntelReadout {
  const buffer = bufferRaw.trim() === "" ? NaN : Number(bufferRaw);
  const planned = plannedLength(requiredLengthCm, buffer);
  const waste = wastePercent(utilization);
  const verdict = fitResult(availableRaw, planned);
  const bufferProblem = bufferError(buffer);
  const availableProblem = availableLengthError(availableRaw);
  const unavailable = unavailableReason ?? bufferProblem ?? availableProblem
    ?? (planned === null ? "There is no layout to estimate yet." : null);
  return {
    scope: `${scopeLabel} · `,
    required: unavailable ? "Required length unavailable · " : `Requires ${requiredLengthCm.toFixed(1)} cm of cloth · `,
    planned: unavailable
      ? "Planned length unavailable · "
      : `Planned with buffer: ${planned!.toFixed(1)} cm · `,
    waste: unavailable || waste === null
      ? "Waste: unavailable · "
      : `Waste: ${waste.toFixed(1)}% of cloth · `,
    available: availableRaw.trim() === ""
      ? "On hand: not entered · "
      : `On hand: ${availableRaw.trim()} cm · `,
    verdict: unavailable ? `Fit: unknown — ${unavailable}` : verdict.verdict === "fits"
      ? "Fit: fits the fabric on hand."
      : verdict.verdict === "short"
        ? `Fit: short by ${verdict.shortByCm.toFixed(1)} cm.`
        : "Fit: unknown — enter fabric on hand to see if it is enough.",
    nap: napNoticeText(napAware),
    bufferError: bufferProblem ?? "",
    availableError: availableProblem ?? "",
  };
}

/** The auto-measured spec sheet: POM rows × size columns, base column highlighted. */
export function specTableMarkup(
  rows: readonly SpecRow[],
  sizeLabels: readonly string[],
  baseIndex: number
): string {
  const cell = (content: string, isBase: boolean, header: boolean): string => {
    const bg = isBase ? T.gridStrong : "transparent";
    const weight = header ? "600" : "400";
    const align = header ? "center" : "right";
    return `<td style="padding:5px 9px;text-align:${align};background:${bg};` +
      `color:${T.line};font-weight:${weight};font-variant-numeric:tabular-nums;` +
      `white-space:nowrap">${content}</td>`;
  };
  const labelCell = (content: string, header: boolean): string =>
    `<td style="padding:5px 9px;text-align:left;color:${header ? T.label : T.line};` +
    `font-weight:${header ? "600" : "400"};white-space:nowrap">${content}</td>`;

  const head = `<tr>${labelCell("Measurement (cm)", true)}` +
    cell("Tol ±", false, true) +
    sizeLabels.map((l, i) => cell(l, i === baseIndex, true)).join("") + `</tr>`;
  const body = rows.map((r) =>
    `<tr>${labelCell(screenLabel(r.label), false)}` +
    cell(r.tolerance === undefined ? "—" : r.tolerance.toFixed(1), false, false) +
    r.values.map((v, i) => cell(v.toFixed(1), i === baseIndex, false)).join("") + `</tr>`
  ).join("");

  return `<div style="background:${T.background};border-radius:8px;padding:14px;overflow-x:auto">` +
    `<table style="border-collapse:collapse;font-size:14px;font-family:system-ui,sans-serif;` +
    `width:100%">${head}${body}</table></div>`;
}

/** A custom size can show its own measured POMs without implying a graded run. */
export function customOneSizeSpecMarkup(
  block: Block | null,
  measurements: Measurements,
  poms: readonly Pom[],
  ready: boolean,
  recipeName = "",
): string {
  if (!ready || !block) {
    return `<p role="status" data-semantic-output-paused>Review your saved pattern edits to see this size’s measurements.</p>`;
  }
  const oneSize: GradedSize = { label: "One size", step: 0, measurements, block };
  return specTableMarkup(
    specSheet([oneSize], withModeledPomLabels(poms, recipeName === "tee")), [oneSize.label], 0,
  );
}

export const SIZE_PLAN_SAVE_NOTE = "Save the style, then review and approve your size plan to export all sizes.";

/** What a custom one-size style still needs before it can export more than one size. */
export function gradePlanNoticeMarkup(approved: boolean, outputBaseSaved: boolean, exists: boolean): string {
  const text = !outputBaseSaved && exists ? SIZE_PLAN_SAVE_NOTE
    : approved ? "" : "Review and approve your size plan to export more than one size.";
  return text === "" ? "" : `<p role="status" data-grade-plan-required>${text}</p>`;
}

/** The production-readiness report: a pass/fail verdict banner over the check list.
 *  `plausible` gates the GREEN state: geometry can pass (it sews) while the numbers
 *  are still an impossible body — that must not read as a green "ready". */
export function checkMarkup(
  report: Report,
  plausible: boolean,
  ignored: readonly Note[] = [],
  customOneSize = false,
  gradePlanApproved = false,
  gradePlanOutputBaseSaved = true,
  gradePlanExists = false,
  /** What stops the files, when something does: the banner then never reads as a pass. */
  blockedBy: string | null = null,
  /** Only some files are stopped; the banner says no more than that. */
  someFilesOnly = false,
): string {
  const green = report.ok && plausible && blockedBy === null;
  const bannerText = green ? ""
    : !report.ok
      ? "✗ Fix the failed checks before making files."
      : blockedBy === null
        ? "⚠ Fix the highlighted items before making files."
        : `⚠ ${someFilesOnly ? "Some files need a fix first" : "Fix this before making files"}: ${escapeAttr(blockedBy)}`;
  const banner = green ? "" : `<div data-check-banner style="padding:10px 14px;border-radius:8px;font-weight:600;font-size:14px;` +
    `color:${T.onActive};background:${T.lineActive};margin-bottom:12px">${bannerText}</div>`;
  const gradePlanNotice = customOneSize
    ? gradePlanNoticeMarkup(gradePlanApproved, gradePlanOutputBaseSaved, gradePlanExists) : "";

  const rows = report.checks.map((c) => {
    const color = c.ok ? OK : T.lineActive;
    const mark = c.ok ? "✓" : "✗";
    return `<div style="display:flex;gap:10px;align-items:baseline;margin-bottom:9px;font-size:14px">` +
      `<span style="flex:0 0 14px;color:${color};font-weight:700">${mark}</span>` +
      `<span style="flex:1;color:${T.line}">${c.name}` +
      `<span style="color:${T.label};font-size:14px"> — ${c.detail}</span></span></div>`;
  }).join("");
  const dismissed = [...new Map(ignored
    .filter((note) => note.level === "warn" && note.field)
    .map((note) => [note.field!, note])).values()];
  const dismissedMarkup = dismissed.length === 0 ? "" :
    `<aside class="check-advisory" data-ignored-guidance role="status">` +
    `<strong>Dismissed advice</strong>` +
    dismissed.map((note) => `<div class="check-advisory-row" data-ignored-guidance-field="${note.field}">` +
      `<span>⚠ ${note.text}</span>` +
      `<button type="button" data-restore-guidance="${note.field}">Restore</button></div>`).join("") +
    `</aside>`;
  return `<div style="background:${T.background};border-radius:8px;padding:14px">${banner}${gradePlanNotice}${dismissedMarkup}${rows}</div>`;
}

/** Area switcher for the shell. It stays hidden until mountStudioNavigation()
 * attaches its behaviour, so a shell without that hook shows every area. */
export function studioNavigationMarkup(): string {
  const tab = (route: string, controls: string, label: string): string =>
    `<button type="button" id="studio-nav-${route}" data-studio-route="${route}" aria-controls="${controls}">${label}</button>`;
  return `<nav id="studio-navigation" aria-label="Studio areas" hidden>` +
    tab("projects", "studio-route-projects", "Projects") +
    tab("design", "studio-route-design", "Design") +
    tab("catalog", "garment-toggle-host", "Garment catalog") +
    `<p id="studio-navigation-status" role="status" aria-live="polite"></p></nav>`;
}

/** A curved arrow; the button carries the accessible name. */
function historyIcon(direction: "undo" | "redo"): string {
  const path = direction === "undo" ? "M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6" : "M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6";
  return `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="${path}" ` +
    `fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/** Help on request: reachable by keyboard and tap, never by hover alone. */
function helpMenuMarkup(): string {
  return `<details id="help-menu" class="help-menu"><summary>Help</summary><div class="help-popover">` +
    `<p id="help-stage-hint"></p><p id="help-starter-note" hidden></p>` +
    `<button id="tour-start" type="button">Quick tour</button></div></details>`;
}

/** Shown before a garment or template change would drop unsaved work. */
function switchConfirmMarkup(): string {
  return `<div id="switch-confirm" class="switch-confirm" hidden role="dialog" aria-modal="true" aria-labelledby="switch-confirm-title">` +
    `<div class="workspace-confirm-card"><h2 id="switch-confirm-title">Leave your unsaved changes?</h2>` +
    `<p id="switch-confirm-detail"></p><div class="workspace-confirm-actions">` +
    `<button id="switch-confirm-cancel" type="button">Cancel (keep editing)</button>` +
    `<button id="switch-confirm-discard" type="button">Discard changes</button>` +
    `<button id="switch-confirm-save" type="button">Save &amp; continue</button></div></div></div>`;
}

/** The Garment stage's one contextual panel: the chosen garment's own pieces and
 *  the single supported canvas edit. The app fills it; it holds no state. */
function garmentPanelMarkup(): string {
  return `<section id="garment-panel" aria-labelledby="garment-panel-title">` +
    `<h2 id="garment-panel-title" tabindex="-1"></h2><p id="garment-panel-origin" hidden></p>` +
    `<div class="garment-panel-actions"><button id="change-garment" type="button">Change garment</button>` +
    `<button id="open-templates" type="button">Templates</button></div>` +
    `<div id="garment-panel-pieces" role="group" aria-label="Pattern pieces"></div>` +
    `<div id="garment-panel-piece"><h3 id="garment-panel-piece-name"></h3><p id="garment-panel-piece-size"></p></div>` +
    `<div id="hem-panel" hidden><p>Drag the hem, press the up or down arrow on the hem handle (Shift for 2 cm), or type a length.</p><label for="hem-length">Length (cm)</label>` +
    `<input id="hem-length" type="text" inputmode="decimal" autocomplete="off" aria-describedby="hem-length-error">` +
    `<p id="hem-length-error" data-message-slot="hem-length"></p></div>` +
    `<button id="garment-panel-measure" type="button">Open related measurements</button></section>`;
}

/** The whole app shell: persistent workspace actions, a stable canvas, and a
 * bounded inspector whose controls stay grouped by task. */
export function appShellMarkup(
  m: Measurements,
  fabric: string,
  sizes: readonly SizeStep[],
  fields: readonly (keyof Measurements)[],
  stretchFabric = STRETCH_FABRICS[0].name,
  activeGarment = "tee",
  appearance: Appearance = DEFAULT_APPEARANCE,
  fieldObservations?: FieldObservationRecord,
  uiqMaterialEnabled = false,
  uiqOperationalClarityEnabled = false,
  teeNeckbandOptions: GarmentOptions = {},
  activeStarterId: string | null = null,
  teeConstruction: TeeConstruction = "set-in",
  fieldLabelOverrides: Readonly<Record<string, string>> = {},
  theme: ResolvedTheme = "light",
): string {
  const activeGarmentLabel = GARMENTS.find((g) => g.name === activeGarment)?.label ?? activeGarment;
  return `<main id="infini-shell" aria-labelledby="product-title">` +
    `<header id="product-header"><div><h1 id="product-title">InfiniDrip</h1>` +
    `<span id="current-garment">${activeGarmentLabel}</span></div>` +
    studioNavigationMarkup() +
    `<div id="workspace-actions" role="group" aria-label="Local workspace">` +
    `<span id="persist-status" role="status"></span>` +
    `<span class="save-state-slot"><span class="save-state-notice">` +
    `<span id="project-persistence-state" role="status" aria-live="polite" hidden></span>` +
    `<button id="save-retry" type="button">Save now</button></span></span>` +
    `<button id="undo-pattern" class="history-button" type="button" title="Undo the last design change" aria-label="Undo the last design change" disabled>${historyIcon("undo")}<span class="studio-visually-hidden">Undo</span></button>` +
    `<button id="redo-pattern" class="history-button" type="button" title="Redo the last design change" aria-label="Redo the last design change" disabled>${historyIcon("redo")}<span class="studio-visually-hidden">Redo</span></button>` +
    `<button id="save-pattern" type="button" title="Save this workspace locally on this device">Save</button>` +
    `<button id="load-pattern" type="button" title="Replace this workspace with your last local save">Load</button>` +
    `${themeSettingsMarkup({ preference: "system", theme })}${helpMenuMarkup()}</div></header>` +
    `<div id="recovery-host"></div>` + switchConfirmMarkup() +
    `<div id="workspace-confirm" hidden role="dialog" aria-modal="true" aria-labelledby="workspace-confirm-title">` +
    `<div class="workspace-confirm-card"><h2 id="workspace-confirm-title">Replace this workspace?</h2>` +
    `<p>Your current unsaved changes will be replaced by the last local save.</p>` +
    `<div class="workspace-confirm-actions"><button id="workspace-confirm-cancel" type="button">Keep editing</button>` +
    `<button id="workspace-confirm-accept" type="button">Load saved workspace</button></div></div></div>` +
    `<section id="studio-route-projects" class="studio-route" data-studio-route-panel="projects" aria-labelledby="studio-projects-title">` +
    `<h2 id="studio-projects-title" class="studio-route-title">Projects</h2>` +
    `<div id="project-manager-host"></div>` +
    `<p class="studio-route-empty">Saved projects are unavailable in this session. Save and Load still keep this workspace on this device.</p></section>` +
    `<div id="studio-route-design" class="studio-route" data-studio-route-panel="design">` +
    `<div id="journey-area"><div id="journey-host"></div><div id="tutorial-host"></div></div><div id="studio-body">` +
    `<aside id="studio-inspector" aria-label="Design controls">` +
    garmentPanelMarkup() +
    `${garmentToggleMarkup(activeGarment, activeStarterId, teeConstruction, theme)}` +
    `<p id="starter-origin-status" role="status" aria-live="polite" hidden style="font-size:14px;line-height:1.4"></p>` +
    `<section id="output-panel" aria-labelledby="output-title" hidden>` +
    `<h2 id="output-title" tabindex="-1">Check</h2>` +
    `<p id="output-verdict" role="status" aria-live="polite"></p>` +
    `<div id="output-body"></div></section>` +
    `<details id="readiness-details"><summary>Progress</summary><div id="readiness-host"></div></details>` +
    `<div id="style-fit-host"></div><div id="style-host"></div>${fabricStretchMarkup(stretchFabric)}${fabricSwatchesMarkup(fabric, appearance)}` +
    (uiqMaterialEnabled
      ? `<details id="material-clarity-details"><summary>Material and screen appearance guidance</summary><div id="material-clarity-host"></div></details>`
      : "") +
    `${controlsMarkup(m, fields, [], {}, activeGarment, fieldObservations, fieldLabelOverrides)}` +
    `<details id="guidance-details"><summary>Guidance & corrections</summary><div id="guidance-host"></div></details>` +
    `${exportButtonsMarkup(sizes, activeGarment, teeNeckbandOptions)}</aside>` +
    `<div id="infini-workspace"><div id="canvas-tools">${viewToggleMarkup("pattern")}` +
    `<button id="assembled-preview-toggle" type="button" aria-pressed="false" aria-controls="canvas-host">Assembled</button></div>` +
    `${bodyCroquisToggleMarkup("front-back")}<div id="spatial-cue" role="status" hidden>` +
    `<span id="spatial-cue-text"></span><button id="spatial-cue-action" type="button">Show in Assembled</button></div>` +
    `${fabricWidthMarkup(150)}${nestIntelMarkup("10", "", true, uiqOperationalClarityEnabled)}<div id="canvas-host"></div>` +
    `</div></div></div></main>` +
    `<dialog id="field-history-dialog" aria-modal="true" aria-labelledby="field-history-title" ` +
    `style="box-sizing:border-box;width:min(680px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;` +
    `border:1px solid ${BORDER};border-radius:10px;padding:22px;background:${PANEL};color:${T.line};` +
    `font:16px/1.5 var(--ui-sans);box-shadow:0 12px 32px var(--ui-shadow)"></dialog>`;
}
