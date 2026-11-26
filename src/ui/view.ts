// Builds the app's HTML as strings (same approach as the SVG canvas): a persistent
// workspace header, a stable inspection canvas, and a bounded grouped inspector.
// Pure, so the markup can be checked in tests without a browser.
import "./enhancements/tech-pack/tech-pack-presentation.css";

import { Measurements, STRETCH_FABRICS, SpecRow, GARMENTS, SizeStep, roleTag, GarmentOption, GarmentOptions, GradedSize, Block, Pom, specSheet, withModeledPomLabels, optionalOptionStatusMessage, optionalOptionActionLabel } from "../drafting";
import { TEE_NECKBAND_OPTIONS } from "../drafting/tshirt";
import type { TeeConstruction } from "../drafting/tshirt";
import { FABRICS } from "../render";
import { UI_CANVAS, UI_INLINE as T, UI_THEME } from "./ui-theme";
import { catalogPreviewMarkup, type CatalogPreviewRequest } from "./catalog-preview";
import "./catalog-preview.css";
import { Note, SEVERITY_ICON } from "../guidance";
import { Report } from "../guidance";
import { StyleMatch, Delta } from "../style";
import { FIELDS, Field, numericRangeState } from "./controls";
import { STARTER_REGISTRY } from "./starter-registry";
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
  type FieldDefinition,
  type FieldEvidenceStatus,
  type FieldInputKind,
  type FieldObservationRecord,
} from "./field-provenance";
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
  PRESET: "Starting value (not user measured)",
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
  if (!current) return "No value history recorded for this recipe field yet.";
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

function field(id: string, label: string,
               value: number, min: number, max: number, step: number,
               details: Pick<GarmentOption, "unit" | "help"> = {},
               provenance = "", tag = roleTag(id)): string {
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
    `${escapeAttr(provenanceNames[observation.provenance])} · ${escapeAttr(observation.evidenceStatus)} · ` +
    `${escapeAttr(observation.validationStatus)}<br>Recorded (UTC): ${observation.recordedAt
      ? `<time datetime="${escapeAttr(observation.recordedAt)}">${escapeAttr(observation.recordedAt.replace("T", " ").replace(/\.\d{3}Z$/, " UTC"))}</time>`
      : "capture/edit time not recorded"}` +
    `<br>Source detail: ${escapeAttr(observation.sourceLabel)}</li>`).join("");
  return `<h2 id="field-history-title" tabindex="-1">${escapeAttr(definition.label)} — value source and history</h2>` +
    `<p>${escapeAttr(definition.meaning)} ${escapeAttr(definition.captureBoundary)}</p>` +
    `<p>Semantic kind: ${escapeAttr(definition.semanticKind)} · unit: ${escapeAttr(definition.unit)} · ` +
    `confidence: not assessed. This record does not establish fit or production validity.</p>` +
    (rows ? `<ol start="${start + 1}">${rows}</ol>` : `<p role="status">No value history is recorded for this field yet.</p>`) +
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
  const chestSummaryDisclosure = recipeId === "tee"
    ? "<span data-modeled-chest-disclosure style=\"display:block;margin-top:2px;font-size:14px;line-height:1.4\">Digital draft estimate; not measured on a sewn sample.</span>"
    : "";
  const modeledChestEase = recipeId === "tee" ? values.chestEase ?? m.ease : m.ease;
  const finished = fields.includes("crotchDepth")
    ? `<div style="font-size:14px;color:${T.label};margin-top:2px;margin-bottom:8px">Finished waist: <span data-finished="waist" style="color:${T.line};font-family:ui-monospace,monospace">${m.waist + m.ease} cm</span> · Finished hip: <span data-finished="hip" style="color:${T.line};font-family:ui-monospace,monospace">${m.hip + m.ease} cm</span></div>`
    : fields.includes("chest")
    ? `<div style="font-size:14px;color:${T.label};margin-top:2px;margin-bottom:8px">${chestSummaryLabel}: <span data-finished="chest" style="color:${T.line};font-family:ui-monospace,monospace">${m.chest + modeledChestEase} cm</span>${chestSummaryDisclosure}</div>`
    : fields.includes("hip")
      ? `<div style="font-size:14px;color:${T.label};margin-top:2px;margin-bottom:8px">Finished hip: <span data-finished="hip" style="color:${T.line};font-family:ui-monospace,monospace">${m.hip + m.ease} cm</span></div>`
      : "";
  const optionRows = (option: GarmentOption): string => {
    const explicit = Object.prototype.hasOwnProperty.call(values, option.id);
    const inherited = option.fallbackMeasurement
      ? m[option.fallbackMeasurement]
      : option.defaultValue;
    const value = explicit ? values[option.id]! : inherited;
    const row = field(
      `option-${option.id}`, option.label, value,
      option.min, option.max, option.step, option,
      fieldSourceMarkup(recipeId, "option", option.id, fieldObservations),
    ).replace(`data-field="option-${option.id}"`, `data-option="${option.id}"`);
    const input = option.optional && !explicit
      ? row.replace(`data-option="${option.id}"`, `data-option="${option.id}" disabled`)
      : row;
    if (!option.optional) return input;
    const mode = optionalOptionStatusMessage(option, explicit, value);
    const setAction = explicit ? " hidden" : "";
    const resetAction = explicit ? "" : " hidden";
    return input +
      `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:-3px 0 8px 0;font-size:14px;color:${T.label}">` +
      `<span data-option-mode="${option.id}" role="status">${mode}</span>` +
      `<button type="button" data-set-option="${option.id}"${setAction}>${optionalOptionActionLabel(option, false)}</button>` +
      `<button type="button" data-reset-option="${option.id}"${resetAction}>${optionalOptionActionLabel(option, true)}</button></div>`;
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
  const pages = [
    ...[...measurementGroups].map(([label, groupFields]) => ({
      label, option: false, stage: label === "Fit allowance" ? "fit" : "measure",
      body: groupFields.map((f) => {
        const definition = getFieldDefinition(recipeId, f.id, "measurement");
        return field(f.id, fieldLabelOverrides[f.id] ?? definition?.label ?? f.label, m[f.id], f.min, f.max, f.step, {},
          fieldSourceMarkup(recipeId, "measurement", f.id, fieldObservations), measurementRoleTag(recipeId, f.id));
      }).join("") +
        (label === "Fit allowance" ? finished : ""),
    })),
    ...[...groups].map(([label, groupOptions]) => ({
      label, option: true, stage: "fit", body: groupOptions.map(optionRows).join(""),
    })),
  ];
  const selector = pages.map((page, index) => `<option value="${index}">${index + 1} / ${pages.length} · ${page.label}</option>`).join("");
  const pageMarkup = pages.map((page, index) =>
    `<fieldset data-control-page="${index}" data-control-stage="${page.stage}" data-control-label="${page.label}"${page.option ? ` data-option-group="${page.label}"` : ""}${index > 0 ? " hidden" : ""}>` +
    `<legend>${page.label}</legend>${page.body}</fieldset>`).join("");
  return `<section id="controls-panel" role="region" aria-labelledby="measurements-title">` +
    `${panelTitle("Measurements & construction (cm)", "measurements-title")}` +
    `<div id="field-impact-status" role="status" aria-live="polite" hidden ` +
    `style="margin:0 0 10px;padding:8px;border-left:3px solid ${T.marker};color:${T.label};font-size:14px;line-height:1.45">` +
    `<p id="field-impact-summary"></p><details><summary>What updates with this value</summary><p id="field-impact-details"></p></details></div>` +
    `<div id="pattern-measurement-navigation" hidden></div>` +
    `<nav class="control-pages" aria-label="Measurement groups">` +
    `<button type="button" data-control-page-step="-1" aria-label="Previous measurement group" disabled>←</button>` +
    `<select id="control-page-select" aria-label="Measurement group">${selector}</select>` +
    `<button type="button" data-control-page-step="1" aria-label="Next measurement group"${pages.length < 2 ? " disabled" : ""}>→</button>` +
    `</nav>${pageMarkup}</section>`;
}

const DOT: Record<Note["level"], string> = { ok: OK, info: T.label, warn: T.lineActive };

/** The guidance panel: a top-line verdict, then one line per note. Each line leads
 *  with a severity ICON (not colour alone) so the signal survives colour-blindness
 *  and greyscale; the verdict folds every warning into a single read. */
export function guidanceMarkup(notes: readonly Note[], ignored: ReadonlySet<string> = new Set()): string {
  const warnCount = notes.filter((n) => n.level === "warn").length;
  const clean = warnCount === 0;
  const verdictText = clean
    ? `${SEVERITY_ICON.ok} Digital checks pass`
    : `${SEVERITY_ICON.warn} ${warnCount} to review`;
  const verdict = `<div style="font-size:14px;font-weight:600;margin-bottom:12px;` +
    `color:${clean ? OK : T.lineActive}">${verdictText}</div>`;
  const rows = notes.map((n, index) => {
    const fieldName = n.field;
    const isIgnored = fieldName !== undefined && ignored.has(fieldName);
    const fieldLabel = fieldName?.startsWith("option-")
      ? fieldName.slice("option-".length).replace(/([A-Z])/g, " $1").toLowerCase()
      : fieldName ? FIELDS.find((f) => f.id === fieldName)?.label ?? fieldName : "";
    const actionLabel = fieldName === "stretchFabric" ? "fabric" : fieldLabel;
    const controlId = fieldName === "stretchFabric" ? "material-choices" : `input-${fieldName}`;
    const action = fieldName
      ? isIgnored
        ? `<button type="button" data-restore-guidance="${fieldName}" ` +
          `style="flex:0 0 auto;padding:3px 6px;font-size:14px;cursor:pointer;background:${T.background};` +
          `color:${T.line};border:1px solid ${BORDER};border-radius:4px">Show again</button>`
        : `<button type="button" data-guidance-focus="${fieldName}" aria-controls="${controlId}" ` +
          `style="flex:0 0 auto;padding:3px 6px;font-size:14px;cursor:pointer;background:${T.background};` +
          `color:${T.line};border:1px solid ${BORDER};border-radius:4px">Review ${actionLabel}</button>` +
          `<button type="button" data-ignore-guidance="${fieldName}" aria-label="Set aside ${actionLabel} guidance" ` +
          `style="flex:0 0 auto;padding:3px 6px;font-size:14px;cursor:pointer;background:${T.background};` +
          `color:${T.label};border:1px solid ${BORDER};border-radius:4px">Set aside</button>`
      : "";
    const ignoredState = isIgnored ? `<span class="guidance-ignored-state">Set aside for this draft</span>` : "";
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
    `<p class="appearance-note">Color changes the assembled screen preview; material/stretch still controls drafting advice.</p>` +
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
  if (lower.includes("wide-leg")) return "Wider digital leg at thigh, knee and hem";
  if (lower.includes("fitted")) return "Close, shaped ease";
  if (lower.includes("oversized")) return "Maximum wearing room";
  if (lower.includes("relaxed")) return "More room to move";
  if (lower.includes("classic")) return "Balanced everyday ease";
  if (lower.includes("crop")) return "Shorter finished length";
  if (lower.includes("longline") || lower.includes("long ")) return "Longer finished length";
  if (lower.includes("mini")) return "Above-knee length";
  if (lower.includes("knee")) return "Knee length";
  if (lower.includes("midi")) return "Mid-calf length";
  if (lower.includes("maxi")) return "Full length";
  if (lower.includes("muscle")) return "Sleeveless shape";
  return "A declared starting direction";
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
  plausible: boolean
): string {
  const options = allNames
    .map((n) => `<option ${n === targetName ? "selected" : ""}>${n}</option>`)
    .join("");
  const select = `<select id="style-target" class="studio-visually-hidden" aria-label="Target fit">${options}</select>`;

  const label = `<label for="style-target" style="font-size:14px;color:${T.label};text-transform:uppercase;` +
    `letter-spacing:0.04em;margin-bottom:7px">Target fit</label>`;
  const cards = `<div class="fit-intent-cards" role="group" aria-label="Fit intent">` +
    allNames.map((name) => `<button type="button" class="fit-intent-card" data-style-target="${name}" ` +
      `aria-pressed="${name === targetName}" aria-label="Choose ${name}">` +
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
      `⚠ This matches ${targetName} on paper, but the flagged inputs or digital checks need review first.</div>`;
  } else if (match.deltas.length === 0) {
    body = `<div style="font-size:14px;color:${OK}">✓ You're making a ${targetName}.</div>`;
  } else {
    const rows = match.deltas.map((d) =>
      `<div style="font-size:14px;color:${T.lineActive};font-family:ui-monospace,monospace;` +
      `margin-bottom:4px">${deltaText(d)}</div>`
    ).join("");
    body = `<div style="font-size:14px;color:${T.line};margin-bottom:8px">` +
      `To reach ${targetName}:</div>${rows}` +
      `<div style="font-size:14px;color:${T.label};margin-top:8px">` +
    `Enter the numeric inputs to make each change; the preview updates immediately.</div>`;
  }
  return panel("Style", label + select + cards + body);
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
    ? "Verified seamless tile"
    : "Not a verified seamless tile";
  const sourceReference = artworkSourceReferenceText(record);
  const categories = record.categories.map(escapeAttr).join(", ");
  const tags = record.tags.map(escapeAttr).join(", ");
  const disabled = selectedPlacementIndex === "" ? " disabled" : "";
  const dimensions = `${record.image.widthPx} × ${record.image.heightPx} px`;
  const size = `${record.use.suggestedPlacementWidthCm.minimum}–${record.use.suggestedPlacementWidthCm.maximum} cm wide`;
  const resolution = assessment.assessedWidthCm === null || assessment.assessedHeightCm === null
    ? "Resolution estimate unavailable."
    : `At ${assessment.assessedWidthCm} × ${assessment.assessedHeightCm} cm: ${assessment.estimatedPxPerCm === null
      ? "resolution estimate unavailable"
      : `about ${Math.floor(assessment.estimatedPxPerCm)} px/cm on the limiting image axis`}.`;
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
    `aria-label="Stage ${escapeAttr(record.title)} for a new placement">Use in new placement</button>` +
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
    `<dt>Original image URL (provenance only)</dt><dd><code${uiqAttr("uiq-artwork-code")}>${escapeAttr(record.source.originalImageUrl)}</code></dd>` +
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
    `<dt>Source notes</dt><dd>Source and policy addresses are displayed as text only; the app does not fetch them.</dd></dl></details>` +
    `<p class="artwork-library-asset-id${uiq("uiq-artwork-meta")}">Bundled asset ID: <code>${escapeAttr(record.assetId)}</code> · source reference: ${escapeAttr(sourceReference)}</p></div></article>`;
};

export function artworkLibraryResultsMarkup(data: ArtworkLibraryPanelData, uiqArtworkEnabled = false): string {
  return `<div id="surface-library-results"${uiqArtworkEnabled ? " class=\"uiq-artwork-results\"" : ""}><p class="artwork-library-result-count${uiqArtworkEnabled ? " uiq-artwork-count" : ""}" role="status" aria-live="polite">` +
    `${data.items.length} of ${data.totalCount} bundled references shown.</p>` +
    (data.items.length === 0
      ? `<p class="surface-empty${uiqArtworkEnabled ? " uiq-artwork-empty" : ""}">No artwork references match. Clear or broaden a search or filter; the catalog has not been changed.</p>`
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
      `<summary id="surface-library-title">Local artwork library <span>${data.totalCount} bundled references</span></summary>` +
      `<p class="artwork-library-collapsed${uiqArtworkEnabled ? " uiq-artwork-intro" : ""}">Open to browse, search, inspect provenance, and choose a bundled reference. Images are local and do not load from source websites.</p></details>`;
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
    `<summary id="surface-library-title">Local artwork library <span>${data.totalCount} bundled references</span></summary>` +
    `<div class="artwork-library-content"><p class="surface-help${uiqArtworkEnabled ? " uiq-artwork-intro" : ""}">Search and inspect bundled textile/design references. These are local reference photos or studies, not necessarily clean print artwork or seamless tiles. Browsing does not change the design; source pages are never fetched.</p>` +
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
    `<p id="surface-library-target-help" class="surface-help">Choosing a reference changes only the image ID, source text and source-pixel dimensions. The placement type, role, size, position, transform and stack order stay as they are. Save the design to retain the change.</p>` +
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

const SURFACE_SOURCE_HELP = "Optional provenance text: creator, citation/source URL, local filename, or asset ID. This field does not load a file; attach an image with the separate local artwork control. URLs are never fetched.";
const SURFACE_FILE_ACCEPT = ".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml";

const surfaceRoleOptions = (roles: readonly string[]): string =>
  `<datalist id="surface-piece-role-options">${roles.map((role) => `<option value="${escapeAttr(role)}"></option>`).join("")}</datalist>`;

const surfaceRoleHelp = (id: string, roles: readonly string[]): string =>
  `<p class="surface-help" id="${id}">${roles.length > 0
    ? "Choose an exact piece role from this garment's current draft."
    : "Role suggestions are unavailable for this option set; enter an exact role from the Pattern view."}</p>`;

const surfaceAssetMarkup = (placement: ArtworkPlacement, index: number): string => {
  const assetId = typeof placement.assetId === "string" ? placement.assetId : "";
  const name = typeof placement.id === "string" ? placement.id : `artwork ${index + 1}`;
  return `<section class="surface-asset" data-surface-asset-row="${index}" aria-label="Local artwork image for ${escapeAttr(name)}">` +
    `<p class="surface-asset-status" data-surface-asset-status role="status">${assetId ? "Checking local artwork store…" : "No image attached to this placement."}</p>` +
    `<img class="surface-asset-preview" data-surface-asset-preview data-asset-id="${escapeAttr(assetId)}" alt="" hidden/>` +
    `<button type="button" data-surface-asset-choose="${index}">${assetId ? "Replace image" : "Attach image"}</button>` +
    `<input type="file" data-surface-asset-file="${index}" accept="${SURFACE_FILE_ACCEPT}" aria-label="Choose an image for ${escapeAttr(name)}" hidden/>` +
    `<p class="surface-help">Stored only in this app profile. Drop one supported file onto this card or choose it.</p></section>`;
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
    `<p class="surface-help" id="surface-size-help-${index}">Width and height are the placement rectangle in centimetres before scale.</p>` +
    `<div class="surface-numeric-stack">${surfaceNumericFields(p, index, ["widthCm", "heightCm"])}</div></fieldset>` +
    `<fieldset class="surface-fieldset"><legend>Position and appearance</legend>` +
    `<p class="surface-help" id="surface-position-help-${index}">X/Y offsets start at the selected piece's cut-box centre. Scale multiplies both dimensions evenly; rotation is in degrees; larger stack-order numbers render above smaller ones.</p>` +
    `<div class="surface-numeric-stack">${surfaceNumericFields(p, index, ["dx", "dy", "scale", "rotationDeg", "zOrder"])}</div></fieldset>` +
    `<fieldset class="surface-fieldset"><legend>Source image size (optional)</legend>` +
    `<p class="surface-help" id="surface-source-pixels-help-${index}">Enter both original image dimensions in pixels to estimate print resolution. Leave blank when unknown; these values do not load an image.</p>` +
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
    `<p class="surface-help">This is the placement rectangle, not the artwork image or a garment rendering. X/Y offsets are measured from the selected piece's cut-box centre.</p></div>`;
  const newDimension = (id: "width" | "height", label: string, value: number): string =>
    `<div class="surface-field"><label for="surface-new-${id}">Placement ${label.toLowerCase()} (cm)</label>` +
    `<input id="surface-new-${id}" type="number" min="0" step="any" value="${value}" inputmode="decimal" aria-describedby="surface-new-size-help surface-form-error" aria-label="New placement ${label.toLowerCase()} in centimetres"/></div>`;
  const form = `<section class="surface-add-form" aria-labelledby="surface-add-title">` +
    `<h3 id="surface-add-title">Add artwork placement</h3>` +
    `<p class="surface-help">Creates a placement area for this style. A selected file is stored locally and previewed here; the form does not change garment geometry.</p>` +
    `<fieldset class="surface-fieldset"><legend>Identity and target</legend>` +
    `<div class="surface-field"><label for="surface-new-id">Placement name</label><input id="surface-new-id" type="text" aria-label="New placement name" aria-describedby="surface-form-error"/></div>` +
    `<div class="surface-field"><label for="surface-new-kind">Artwork type</label><select id="surface-new-kind" aria-label="New artwork type" aria-describedby="surface-form-error">${surfaceKindOptions("print")}</select></div>` +
    `<div class="surface-field"><label for="surface-new-role">Pattern piece role</label><input id="surface-new-role" type="text" list="surface-piece-role-options" placeholder="Choose a role from the list" aria-label="New placement pattern piece role" aria-describedby="surface-new-role-help surface-form-error"/>${surfaceRoleHelp("surface-new-role-help", roles)}</div>` +
    `<div class="surface-field"><label for="surface-new-source">Source / asset reference (optional)</label><input id="surface-new-source" type="text" aria-label="New placement source or asset reference" aria-describedby="surface-new-source-help surface-form-error"/><p class="surface-help" id="surface-new-source-help">${SURFACE_SOURCE_HELP}</p></div></fieldset>` +
    `<fieldset class="surface-fieldset"><legend>Placement size</legend>` +
    `<p class="surface-help" id="surface-new-size-help">Width and height are the placement rectangle in centimetres before scale.</p>` +
    `<div class="surface-numeric-stack">${newDimension("width", "Width", 20)}${newDimension("height", "Height", 25)}</div></fieldset>` +
    `<div class="surface-dropzone" data-surface-new-dropzone>` +
    `<p>Drop one PNG, JPEG, WebP, or SVG file here. Files stay on this device.</p>` +
    `<button id="surface-new-choose-file" type="button">Choose artwork file</button>` +
    `<input id="surface-new-file" type="file" accept="${SURFACE_FILE_ACCEPT}" aria-label="Choose local artwork image" hidden/>` +
    `<p id="surface-new-file-status" class="surface-asset-status" role="status" aria-live="polite">${escapeAttr(data.pendingAssetMessage ?? "Image optional — you can add a placement without a file.")}</p>` +
    `<button id="surface-new-clear-file" type="button" hidden>Clear selected image</button></div>` +
    `<button id="surface-add" type="button">Add placement</button>` +
    `<p id="surface-form-error" class="surface-error" role="status" aria-live="polite"></p></section>`;
  return panel("Surface", `<div class="surface-panel-content">${surfaceRoleOptions(roles)}<p class="surface-intro">Record where a print, patch, or colour block belongs. Imported files stay local to this app profile and never change pattern geometry.</p>${list}${library}${form}${preview}</div>`);
}

interface ExportFormat {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly garment?: string;
}

const PER_SIZE_EXPORTS: readonly ExportFormat[] = [
  { id: "export-svg", label: "SVG", description: "Vector cutting outline · selected size" },
  { id: "export-dxf", label: "DXF", description: "CAD exchange file · selected size" },
  { id: "export-pdf", label: "PDF", description: "Tiled paper print · selected size" },
  { id: "export-a0", label: "A0", description: "Full-sheet print · selected size" },
  { id: "export-tee-selected-techpack", label: "Tech Pack · selected size", description: "One-size digital draft · physical fit not validated", garment: "tee" },
];

const WHOLE_RUN_EXPORTS: readonly ExportFormat[] = [
  { id: "export-techpack", label: "Tech Pack", description: "Draft specs and construction reference · all sizes · overview not to scale" },
  { id: "export-projector", label: "Projector", description: "Layered projection SVG · all sizes" },
];

const SURFACE_EXPORTS: readonly ExportFormat[] = [
  { id: "export-surface-sheet", label: "Print sheet", description: "Artwork print sheet, true scale · current style" },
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
    `Selected size <select id="export-size" aria-label="Selected size for per-size exports" style="padding:4px 8px;font-size:14px;background:${T.background};` +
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
    '<div class="export-scope-heading"><strong>Tee neckband</strong><span>Separate cut template · selected size · provisional</span></div>' +
    '<fieldset data-tee-neckband-controls style="display:flex;flex-direction:column;gap:8px;margin:0 0 8px;padding:8px;border:1px solid ' + BORDER + '">' +
    '<legend>Output settings</legend><div style="display:flex;gap:10px;flex-wrap:wrap">' + teeNeckbandControls + '</div>' +
    '<p id="tee-neckband-control-help" style="margin:0;font-size:14px;color:' + T.label + '">These provisional drafting settings affect the neckband SVG only. They do not validate fabric recovery or physical fit.</p>' +
    '<p id="tee-neckband-v-limitation" role="status" hidden style="margin:0;font-size:14px;color:' + T.lineActive + '">The V-neck finish has no accepted band geometry. The current rectangular-loop template does not model the V-point join and is unavailable for this candidate.</p>' +
    '<p id="tee-neckband-control-error" role="alert" aria-live="polite" hidden style="margin:0;color:' + T.lineActive + '"></p></fieldset>' +
    '<div class="export-format-grid"><div class="export-format" data-export-format="export-tee-neckband">' +
    '<button id="export-tee-neckband" type="button" aria-describedby="export-tee-neckband-description tee-neckband-v-limitation" ' +
    'title="True-scale provisional rib-knit neckband template for the selected Tee size" class="export-format-button">Neckband SVG</button>' +
    '<span id="export-tee-neckband-description" class="export-format-description">' +
    'Cuttable rectangle calculated from the selected Tee neckline. Adjust the provisional ratio and width; verify the 10 cm scale line.</span>' +
    '</div></div></div>';
  const scope = (name: string, title: string, consequence: string, formats: readonly ExportFormat[]): string =>
    `<div data-export-scope="${name}" class="export-scope">` +
    `<div class="export-scope-heading"><strong>${title}</strong><span>${consequence}</span></div>` +
    `<div class="export-format-grid">${formats.map((format) => exportFormatMarkup(format, activeGarment)).join("")}</div></div>`;
  return `<div id="export-host" style="display:flex;flex-direction:column;gap:2px;align-items:stretch;flex-wrap:wrap;margin:4px 0">` +
    `<div style="font-size:14px;color:${T.label};text-transform:uppercase;letter-spacing:0.04em">Export</div>` +
    `<div class="export-size-context">${sizePicker}<span>Drives selected-size files and Single size nesting.</span></div>` +
    scope("selected-size", "Selected size files", "One size for cutting, CAD, or a draft Tech Pack", PER_SIZE_EXPORTS) +
    teeNeckband +
    scope("whole-run", "Whole graded run", "All graded sizes; ignores Selected size", WHOLE_RUN_EXPORTS) +
    scope("current-style", "Current style artwork", "One style's artwork; ignores Selected size", SURFACE_EXPORTS) +
    `<details id="production-pack-details" class="tech-pack-presentation">` +
    `<summary>Revision-bound production pack</summary>` +
    `<div id="production-pack-host" aria-live="polite"></div>` +
    `<div id="production-pack-import-review-host" aria-live="polite"></div></details>` +
    `</div>`;
}

/** Material cards plus a native selector — drives ease and compatibility guidance only. */
export function fabricStretchMarkup(current: string): string {
  const options = STRETCH_FABRICS
    .map((f) => `<option ${f.name === current ? "selected" : ""}>${f.name}</option>`)
    .join("");
  const cards = STRETCH_FABRICS.map((f) => `<button type="button" class="material-card" ` +
    `data-material-option="${f.name}" aria-pressed="${f.name === current}" aria-label="Choose ${f.name}">` +
    `<span class="material-card-name">${f.name}</span>` +
    `<span class="material-card-detail">${f.family === "knit" ? `${f.stretchPercent}% stretch` : "Stable woven"}</span></button>`).join("");
  return `<div id="stretch-host" role="group" aria-label="Material and stretch" style="display:flex;flex-direction:column;gap:7px;margin:4px 0">` +
    `<span style="font-size:14px;color:${T.label};text-transform:uppercase;letter-spacing:0.04em">Material / stretch</span>` +
    `<select id="stretch-select" class="studio-visually-hidden" aria-label="Material and stretch">${options}</select>` +
    `<div id="material-choices" class="material-cards" role="group" aria-label="Material choices" tabindex="-1" data-guidance-control="stretchFabric">${cards}</div>` +
    `<span style="font-size:14px;color:${T.label};line-height:1.35">Sets ease advice and tech-pack material; garment color is separate.</span></div>`;
}

/** Pattern/body stay primary; the remaining canvas views use native disclosure. */
export function viewToggleMarkup(active: string): string {
  const btn = (id: string, label: string, on: boolean): string =>
    `<button id="${id}" type="button" aria-pressed="${on}" style="padding:5px 12px;font-size:14px;cursor:pointer;` +
    `background:${on ? T.lineActive : T.background};color:${on ? T.background : T.line};` +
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
    `${btn("view-fabric", "Nesting", active === "fabric")}` +
    `${btn("view-check", "Check", active === "check")}` +
    `${btn("view-edit", "Edit", active === "edit")}` +
    `${btn("view-flat", "Technical flat", active === "flat")}</div></details>` +
    `<p id="flat-view-availability" hidden role="note" style="flex-basis:100%;margin:2px 0;font-size:14px"></p></div>`;
}

export function technicalFlatFaceToggleMarkup(active: "FRONT_FLAT" | "BACK_FLAT"): string {
  const button = (id: string, label: string, kind: "FRONT_FLAT" | "BACK_FLAT"): string =>
    `<button id="${id}" type="button" data-technical-flat-face="${kind}" aria-pressed="${active === kind}" ` +
    `style="padding:5px 10px;font-size:14px;cursor:pointer;border:1px solid ${BORDER};border-radius:5px;` +
    `background:${active === kind ? T.lineActive : T.background};color:${active === kind ? T.background : T.line}">${label}</button>`;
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
    `background:${on ? T.lineActive : T.background};color:${on ? T.background : T.line};` +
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
  check: "Digital check inspection",
  edit: "Pattern edit inspection",
  spec: "Specification inspection",
  assembled: "Assembled preview · schematic, not a fit simulation",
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
function catalogThumbnail(key: string, request: Omit<CatalogPreviewRequest, "palette">): string {
  if (!catalogPreviews.has(key)) catalogPreviews.set(key, catalogPreviewMarkup({ ...request, palette: UI_CANVAS }));
  return catalogPreviews.get(key)!;
}

export function garmentToggleMarkup(
  active: string,
  activeStarterId: string | null = null,
  teeConstruction: TeeConstruction = "set-in",
): string {
  const cards = GARMENTS.map((g) => {
    const ui = GARMENT_UI[g.name];
    return `<button id="garment-${g.name}" class="garment-card" type="button" data-catalog-item ` +
      `data-garment-region="${ui.region}" aria-pressed="${g.name === active}" aria-label="Choose ${g.label}">` +
      catalogThumbnail(g.name, { recipeId: g.name }) +
      `<span class="garment-card-title">${g.label}</span>` +
      `<span class="garment-card-summary">${ui.summary}</span>` +
      `<span class="garment-card-detail">${ui.detail}</span></button>`;
  }).join("");
  const starterCards = (entries: typeof STARTER_REGISTRY.entries): string => entries.map((entry) => {
    const selected = entry.entryId === activeStarterId;
    const limitsId = `starter-limits-${entry.entryId}`;
    const controls = entry.supportedControls.map((control) => {
      const classification = control.kind === "measurement" ? "body measurement"
        : control.kind === "design" ? "design input" : "design option";
      return "<li>" + escapeAttr(control.label) + " (" + classification + "): "
        + control.min + "–" + control.max + " " + escapeAttr(control.unit) + "</li>";
    }).join("");
    return `<article class="starter-entry-card" data-catalog-item data-starter-entry="${escapeAttr(entry.entryId)}">` +
      `<button id="starter-${escapeAttr(entry.entryId)}" class="garment-card starter-entry-select" type="button" ` +
      `data-starter-entry-id="${escapeAttr(entry.entryId)}" aria-pressed="${selected}" aria-describedby="${limitsId}">` +
      catalogThumbnail(entry.entryId, { recipeId: entry.recipeId, configuration: entry.configuration, teeConstruction: entry.teeConstruction, starterEntryId: entry.entryId }) +
      `<span class="garment-card-title">${escapeAttr(entry.label.replace(/ · software defaults$/, ""))}</span>` +
      `<span class="garment-card-summary">${escapeAttr(entry.intent.use)}</span>` +
      `<span class="starter-entry-status">Digital draft · physical fit unvalidated</span></button>` +
      `<details id="${limitsId}" class="starter-entry-limits"><summary>Scope and limits</summary>` +
      `<p>${escapeAttr(entry.intent.audience)}</p>` +
      `<p>${escapeAttr(entry.intent.fit)} ${escapeAttr(entry.intent.bodyMaterial)} ${escapeAttr(entry.intent.trimMaterial)}</p>` +
      `<p>B1 technical review ${escapeAttr(entry.gates.b1)} · physical validation ${escapeAttr(entry.gates.physical)}</p>` +
      `<p>${escapeAttr(entry.intent.construction)} ${escapeAttr(entry.intent.sizeScope)}</p>` +
      `<ul>${controls}${entry.limits.map((limit) => `<li>${escapeAttr(limit)}</li>`).join("")}</ul></details></article>`;
  }).join("");
  const blankEntries = STARTER_REGISTRY.entries.filter((entry) => entry.catalogKind === "blank");
  const customEntries = STARTER_REGISTRY.entries.filter((entry) => entry.catalogKind === "custom-measurement");
  return `<div id="garment-toggle-host" role="group" aria-label="Garment and digital design candidates" class="garment-library">` +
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
    `<select id="tee-construction"><option value="set-in"${teeConstruction === "set-in" ? " selected" : ""}>Set-in sleeve</option>` +
    `<option value="raglan"${teeConstruction === "raglan" ? " selected" : ""}>Raglan sleeve</option></select>` +
    `<p id="tee-construction-help">Raglan is crew-neck only. Saved V-neck and Scoop settings remain stored and become active again when Set-in is selected.</p></fieldset>` +
    `<section id="starter-registry" aria-label="Digital design candidates">` +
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
    `<span style="flex:1">Move the dart — same wedge, same fit, different seam.</span>` +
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
      `style="margin:6px 0 0;padding:8px;border:1px solid ${T.warn};border-left-width:4px;background:${UI_THEME.warnTint};color:${T.warn}">` +
      `<strong>Preview blocked by ${issues.length} digital check${issues.length === 1 ? "" : "s"}.</strong> ` +
      `This preview cannot be saved or exported; current outputs still use the parametric draft.` +
      `<ul style="margin:4px 0 0;padding-left:22px">${issues.map((issue) =>
        `<li data-editor-issue="${escapeAttr(issue.code)}">${escapeAttr(issue.message)}</li>`).join("")}</ul></div>`
    : `<p role="status" aria-live="polite" data-editor-validation="valid" ` +
      `style="margin:6px 0 0;color:${T.label}">This preview passes its current deterministic digital checks. ` +
      `That does not establish physical fit, drape, or factory acceptance.</p>`;
  return `<div data-editor-contract="preview-only" style="margin-top:6px;font-size:14px;color:${T.label}">` +
    `<div style="display:flex;gap:10px;align-items:center">` +
    `<span style="flex:1"><strong style="color:${T.line}">Exploratory edit — ${escapeAttr(editedRole)} piece only.</strong> ` +
    `Drag the dots, enter their coordinates below, or use dart tools to test a shape. This preview does not change ` +
    `measurements, the assembled garment, production checks, size grading, nesting, saves, or exports. ` +
    `The diagnostic below evaluates only the preview and never promotes it into those outputs. ` +
    `Use Reset to return to the current parametric draft.</span>` +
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
  const statusText = state.status === "checking" ? "Checking source"
    : state.status === "rebase-required" ? "Review and rebase required"
      : state.status === "failed" ? "Source unavailable"
        : state.status === "blocked" ? "Digital checks blocked"
          : "Ready for editing";
  const issueList = issues.length > 0
    ? '<ul style="margin:4px 0 0;padding-left:22px">' + issues.map((issue) =>
      '<li data-editor-issue="' + escapeAttr(issue.code) + '"' +
      (issue.sizeLabel ? ' data-editor-size="' + escapeAttr(issue.sizeLabel) + '"' : "") + ">" +
      (issue.sizeLabel ? escapeAttr(issue.sizeLabel) + ": " : "") + escapeAttr(issue.message) + "</li>").join("") + "</ul>"
    : "";
  const validation = state.status === "checking"
    ? '<p role="status" data-editor-validation="checking">Checking this edit against the current source and every registered size. Dependent outputs are paused.</p>'
    : state.status === "failed"
      ? '<div role="alert" data-editor-validation="failed">The current source could not be verified. Editing and dependent outputs are paused.' + issueList + "</div>"
      : state.status === "rebase-required"
        ? '<div role="alert" data-editor-validation="rebase-required"><strong>Source inputs changed.</strong> Review the updated measurements and options, then rebase these edits or clear them before using dependent outputs.' + issueList + "</div>"
        : issues.length > 0
          ? '<div role="alert" aria-live="assertive" data-editor-validation="invalid">' +
            "<strong>Saved edit is blocked by " + issues.length + " digital check" + (issues.length === 1 ? "" : "s") + ".</strong> " +
            "The edit stays in this draft for correction; dependent outputs and exports are paused." + issueList + "</div>"
          : '<p role="status" data-editor-validation="valid">All registered sizes pass the current deterministic edit checks. This is digital evidence only; it does not establish physical fit, drape, or factory acceptance.</p>';
  const feedback = state.feedback
    ? '<p role="alert" data-editor-feedback>' + escapeAttr(state.feedback) + "</p>"
    : "";
  return '<div data-editor-contract="semantic" style="margin-top:6px;font-size:14px;color:' + T.label + '">' +
    '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
    '<label for="editor-role" style="color:' + T.line + '">Pattern piece</label>' +
    '<select id="editor-role" aria-label="Pattern piece">' + roleOptions + "</select>" +
    '<button id="editor-undo" type="button"' + (state.canUndo ? "" : " disabled") + ">Undo edit</button>" +
    '<button id="editor-redo" type="button"' + (state.canRedo ? "" : " disabled") + ">Redo edit</button>" +
    '<button id="editor-rebase" type="button"' + (state.canRebase ? "" : " hidden") + ">Rebase edits</button>" +
    '<button id="editor-reset" type="button"' + (state.hasEdits ? "" : " disabled") + ">Clear all edits</button>" +
    '<span role="status" data-editor-state>' + statusText + "</span></div>" +
    "<p>Drag a named corner or curve control, or enter an exact coordinate in centimetres. Each committed movement is recorded in this style draft and replayed across its registered size run. Pattern pieces, POM checks, nesting and garment exports use the same evaluated edits. Dart transfer and seam truing are unavailable here because they change pattern topology.</p>" +
    "<p>The Body and Assembled illustrations remain schematic measurement views, not pattern-linked simulation. A passing digital check does not prove physical fit.</p>" +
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
    `<p style="margin:0 0 8px;font-size:14px;color:${T.label}">Enter a finite coordinate in centimetres, then leave the field to apply it.</p>` +
    rows + `</section>`;
}

/** Fabric-width input for the nesting estimator (a cutting setting, not a body number).
 *  Wrapped in an id'd host so the app can hide it in views where it does nothing. */
export function fabricWidthMarkup(width: number): string {
  const scopeBtn = (id: string, label: string, description: string, on: boolean): string =>
    `<button id="${id}" type="button" aria-pressed="${on}" aria-label="${description}" aria-describedby="nest-scope-help" style="padding:4px 10px;font-size:14px;cursor:pointer;` +
    `background:${on ? T.lineActive : "transparent"};color:${on ? T.background : T.label};` +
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
    ?? (planned === null ? "A current nesting layout is not available." : null);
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
        : "Fit: unknown — enter fabric on hand for a fits/short verdict.",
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
    `<tr>${labelCell(r.label, false)}` +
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
    return `<p role="status" data-semantic-output-paused>Single-size specifications are paused until the saved edits are valid or explicitly rebased.</p>`;
  }
  const oneSize: GradedSize = { label: "One size", step: 0, measurements, block };
  return specTableMarkup(
    specSheet([oneSize], withModeledPomLabels(poms, recipeName === "tee")), [oneSize.label], 0,
  );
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
): string {
  const green = report.ok && plausible;
  const bannerBg = green ? OK : T.lineActive;
  const bannerText = green
    ? "✓ Digital checks pass — physical validation pending"
    : report.ok
      ? "⚠ Review the flagged inputs and design guidance"
      : "✗ Digital checks need review — fix the flagged checks";
  const banner = `<div style="padding:10px 14px;border-radius:8px;font-weight:600;font-size:14px;` +
    `color:${T.background};background:${bannerBg};margin-bottom:12px">${bannerText}</div>`;
  const gradePlanNotice = customOneSize
    ? `<p role="status" data-grade-plan-required>${!gradePlanOutputBaseSaved && gradePlanExists
      ? "Save the style, then refresh, review, and approve its grade plan before exporting graded sizes or whole-run files."
      : gradePlanApproved
      ? "Single custom size. Grade plan approved. Graded geometry and whole-run Tech Pack, Projector, and Marker outputs are not generated in this step."
      : "Single custom size. Review and approve a grade plan first. Graded geometry and whole-run Tech Pack, Projector, and Marker outputs are not generated in this step."}</p>`
    : "";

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
    `<strong>Advisory set aside for this draft</strong>` +
    dismissed.map((note) => `<div class="check-advisory-row" data-ignored-guidance-field="${note.field}">` +
      `<span>⚠ ${note.text}</span>` +
      `<button type="button" data-restore-guidance="${note.field}">Show guidance again</button></div>`).join("") +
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
): string {
  const activeGarmentLabel = GARMENTS.find((g) => g.name === activeGarment)?.label ?? activeGarment;
  return `<main id="infini-shell" aria-labelledby="product-title">` +
    `<header id="product-header"><div><h1 id="product-title">InfiniDrip</h1>` +
    `<span id="current-garment">${activeGarmentLabel}</span>` +
    `<p id="product-subtitle">Parametric garment design workspace</p></div>` +
    studioNavigationMarkup() +
    `<div id="workspace-actions" role="group" aria-label="Local workspace">` +
    `<span id="persist-status" role="status"></span>` +
    `<span id="project-persistence-state" role="status" aria-live="polite" hidden></span>` +
    `<button id="undo-pattern" type="button" title="Undo the last design change" aria-label="Undo the last design change" disabled>Undo</button>` +
    `<button id="redo-pattern" type="button" title="Redo the last design change" aria-label="Redo the last design change" disabled>Redo</button>` +
    `<button id="save-pattern" type="button" title="Save this workspace locally on this device">Save</button>` +
    `<button id="load-pattern" type="button" title="Replace this workspace with your last local save">Load</button></div></header>` +
    `<div id="recovery-host"></div>` +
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
    `${garmentToggleMarkup(activeGarment, activeStarterId, teeConstruction)}` +
    `<p id="starter-origin-status" role="status" aria-live="polite" hidden style="font-size:14px;line-height:1.4"></p>` +
    `<div id="review-context"></div>` +
    `<details id="readiness-details"><summary>Design readiness</summary><div id="readiness-host"></div></details>` +
    `<div id="style-host"></div>${fabricStretchMarkup(stretchFabric)}${fabricSwatchesMarkup(fabric, appearance)}` +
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
    `font:16px/1.5 ${UI_THEME.sans};box-shadow:0 12px 32px rgba(34,27,24,.18)"></dialog>`;
}
