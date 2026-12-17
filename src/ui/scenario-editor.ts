/** Project Manager editor and S1183 adapter for saved raw scenario drafts. */
import {
  calculateScenario,
  type CalculationBlocker,
  type ProvenanceKind,
  type ScenarioCapacityResult,
  type ScenarioInput,
  type ScenarioCalculationResult,
  type ScenarioMoqResult,
  type ScenarioScope,
  type SourceValidity,
} from "./scenario-calculations";
import type { CollectionRecord } from "./collection-records";
import {
  SCENARIO_INPUT_LIST_LIMIT,
  addMissingScenarioVariantRows,
  parseScenarioRecord,
  parseScenarioRecords,
  scenarioDraftsAreDirty,
  scopeDraftToCalculation,
  provenanceDraftToCalculation,
  type ScenarioCapacityDeliveryDraftRow,
  type ScenarioDraftScope,
  type ScenarioRecord,
  type ScenarioRowKind,
} from "./scenario-records";

export type ScenarioEditorAction =
  | { readonly type: "update"; readonly scenarioId: string; readonly field: string; readonly value: string }
  | { readonly type: "update-row"; readonly scenarioId: string; readonly rowKind: ScenarioRowKind; readonly rowId: string; readonly field: string; readonly value: string; readonly nested?: "scope" | "provenance" }
  | { readonly type: "add-moq"; readonly scenarioId: string; readonly row: ScenarioRecord["moqs"][number] }
  | { readonly type: "add-capacity-delivery"; readonly scenarioId: string; readonly row: ScenarioCapacityDeliveryDraftRow }
  | { readonly type: "delete"; readonly scenarioId: string }
  | { readonly type: "delete-row"; readonly scenarioId: string; readonly rowKind: "moqs" | "capacityDelivery"; readonly rowId: string }
  | { readonly type: "add-missing"; readonly scenarioId: string; readonly collection: CollectionRecord; readonly projectScenarios: readonly ScenarioRecord[]; readonly uuid: () => string };

export interface ScenarioEditorInput {
  readonly scenarios: readonly ScenarioRecord[];
  readonly savedScenarios: readonly ScenarioRecord[];
  readonly collections: readonly CollectionRecord[];
  readonly disabled?: boolean;
}

const key = (value: string): string => value.toLowerCase();

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[character]!);
}

function boundedInteger(raw: string): number {
  if (!/^\d+$/.test(raw)) return Number.NaN;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : Number.NaN;
}

function asScope(scope: ScenarioDraftScope): ScenarioScope {
  return scopeDraftToCalculation(scope);
}

function scenarioInputForCalculation(scenario: ScenarioRecord): ScenarioInput {
  const capacities = scenario.capacityDelivery.map((row) => ({
    scope: asScope(row.scope),
    unitsPerPeriod: boundedInteger(row.unitsPerPeriod),
    periodUnit: row.periodUnit,
    provenance: provenanceDraftToCalculation(row.provenance),
  }));
  const deliveries = scenario.capacityDelivery.map((row) => ({
    scope: asScope(row.scope),
    minimumPeriods: boundedInteger(row.minimumPeriods),
    maximumPeriods: boundedInteger(row.maximumPeriods),
    periodUnit: row.periodUnit,
    provenance: provenanceDraftToCalculation(row.provenance),
  }));
  return {
    currencyCode: scenario.currencyCode,
    units: scenario.units.map((row) => ({
      variantId: row.variantId,
      units: boundedInteger(row.units),
      provenance: provenanceDraftToCalculation(row.provenance),
    })),
    prices: scenario.prices.map((row) => ({
      variantId: row.variantId,
      amount: row.amount,
      currencyCode: row.currencyCode,
      provenance: provenanceDraftToCalculation(row.provenance),
    })),
    costs: scenario.costs.map((row) => ({
      variantId: row.variantId,
      amount: row.amount,
      currencyCode: row.currencyCode,
      provenance: provenanceDraftToCalculation(row.provenance),
    })),
    moqs: scenario.moqs.map((row) => ({
      scope: asScope(row.scope),
      unit: row.unit,
      minimumUnits: boundedInteger(row.minimumUnits),
      provenance: provenanceDraftToCalculation(row.provenance),
    })),
    capacities,
    deliveries,
  };
}

export function calculateScenarioDraft(
  scenario: ScenarioRecord,
  collections: readonly CollectionRecord[],
): ScenarioCalculationResult | null {
  const collection = collections.find((item) => key(item.id) === key(scenario.collectionId));
  return collection ? calculateScenario(collection, scenarioInputForCalculation(scenario), scenario.evaluationDate) : null;
}

interface Choice {
  readonly value: string;
  readonly label: string;
}

/** Finite values accepted by the scenario calculator; labels are presentation only. */
const PROVENANCE_CHOICES: readonly (Choice & { readonly value: ProvenanceKind })[] = [
  { value: "user-input", label: "Your input" },
  { value: "estimate", label: "Estimate" },
  { value: "transcribed-source", label: "Copied from a source document" },
];
const PERIOD_CHOICES: readonly (Choice & { readonly value: ScenarioCapacityResult["periodUnit"] })[] = [
  { value: "calendar-day", label: "Calendar day" },
  { value: "calendar-week", label: "Calendar week" },
];
const MOQ_UNIT_CHOICES: readonly Choice[] = [{ value: "garment", label: "Garments" }];
const SCOPE_CHOICES: readonly (Choice & { readonly value: ScenarioScope["kind"] })[] = [
  { value: "order", label: "Whole order" },
  { value: "styleId", label: "Style" },
  { value: "sku", label: "SKU" },
  { value: "colorway", label: "Colorway" },
  { value: "variant", label: "Variant" },
];
const MOQ_OUTCOMES: Readonly<Record<ScenarioMoqResult["outcome"], string>> = {
  meets: "Meets minimum",
  below: "Below minimum",
};
const CAPACITY_OUTCOMES: Readonly<Record<ScenarioCapacityResult["outcome"], string>> = {
  "within-minimum-window": "Fits the shortest delivery window",
  "within-maximum-window": "Fits only the longest delivery window",
  "exceeds-maximum-window": "Exceeds the longest delivery window",
};
const SOURCE_STATUSES: Readonly<Record<SourceValidity, string>> = {
  current: "current",
  stale: "stale",
  "validity-unknown": "no valid-through date",
  invalid: "needs correction",
};
const PATH_ROWS: Readonly<Record<string, readonly [ScenarioRowKind, string, string]>> = {
  units: ["units", "Quantity row", "Quantities"],
  prices: ["prices", "Price row", "Prices"],
  costs: ["costs", "Cost row", "Costs"],
  moqs: ["moqs", "Minimum order row", "Minimum orders"],
  capacities: ["capacityDelivery", "Capacity and delivery row", "Capacity and delivery"],
  deliveries: ["capacityDelivery", "Capacity and delivery row", "Capacity and delivery"],
};
const PATH_FIELDS: Readonly<Record<string, string>> = {
  evaluationDate: "Evaluation date",
  "scenario.currencyCode": "Scenario currency",
};
const ROW_PATH = /^scenario\.(units|prices|costs|moqs|capacities|deliveries)(?:\[(\d+)\])?/;

/** Plain location for a calculator path; the exact path stays available as technical detail. */
function pathLocation(path: string): string {
  const row = ROW_PATH.exec(path);
  if (row) {
    const [, singular, plural] = PATH_ROWS[row[1]!]!;
    return row[2] === undefined ? plural : `${singular} ${Number(row[2]) + 1}`;
  }
  return PATH_FIELDS[path] ?? "Collection";
}

/** Groups calculator corrections by the draft row, or the scenario header, they belong to. */
function scenarioCorrections(result: ScenarioCalculationResult | null, scenario: ScenarioRecord): ReadonlyMap<string, readonly string[]> {
  const corrections = new Map<string, string[]>();
  for (const blocker of result?.blockers ?? []) {
    const row = ROW_PATH.exec(blocker.path);
    const owner = row && row[2] !== undefined
      ? scenario[PATH_ROWS[row[1]!]![0]][Number(row[2])]?.id
      : PATH_FIELDS[blocker.path] ? scenario.id : undefined;
    if (!owner) continue;
    const messages = corrections.get(owner) ?? [];
    if (!messages.includes(blocker.message)) messages.push(blocker.message);
    corrections.set(owner, messages);
  }
  return corrections;
}

function correctionText(messages: readonly string[] | undefined): string {
  return messages ? `Needs correction: ${messages.join(" · ")}` : "";
}

function correctionMarkup(scenarioId: string, ownerId: string, corrections: ReadonlyMap<string, readonly string[]>): string {
  const text = correctionText(corrections.get(ownerId));
  return `<p class="scenario-row-correction" id="scenario-correction-${escapeHtml(ownerId)}" data-scenario-correction="${escapeHtml(ownerId)}"` +
    ` data-scenario-correction-scenario="${escapeHtml(scenarioId)}"${text ? "" : " hidden"}>${escapeHtml(text)}</p>`;
}

function technicalDetail(blockers: readonly CalculationBlocker[]): string {
  return `<details class="scenario-technical"><summary>Technical detail</summary><ul>${blockers.map((blocker) =>
    `<li><code>${escapeHtml(blocker.path)}</code> · ${escapeHtml(blocker.code)}</li>`).join("")}</ul></details>`;
}

function resultMarkup(result: ScenarioCalculationResult | null, scenario: ScenarioRecord): string {
  if (!result) {
    return `<p class="scenario-orphan" role="status">This scenario references an unavailable collection. Choose a saved collection to repair the link; its input rows and unresolved references are preserved.</p>`;
  }
  const blockers = result.blockers.length
    ? `<h5>Inputs needing attention</h5><ul>${result.blockers.map((blocker) =>
      `<li>${escapeHtml(pathLocation(blocker.path))}: ${escapeHtml(blocker.message)}</li>`).join("")}</ul>${technicalDetail(result.blockers)}`
    : `<p>No calculation blockers.</p>`;
  const sources = result.sourceStatuses.length
    ? `<h5>Source status</h5><ul>${result.sourceStatuses.map((source) =>
      `<li>${escapeHtml(pathLocation(source.path))} · ${SOURCE_STATUSES[source.status]}</li>`).join("")}</ul>`
    : "";
  const summary = result.financialSummary
    ? `<dl class="scenario-summary"><div><dt>Planned units</dt><dd>${escapeHtml(result.financialSummary.totalUnits)}</dd></div>` +
      `<div><dt>Total price</dt><dd>${escapeHtml(result.financialSummary.currencyCode)} ${escapeHtml(result.financialSummary.totalPrice)}</dd></div>` +
      `<div><dt>Total cost</dt><dd>${escapeHtml(result.financialSummary.currencyCode)} ${escapeHtml(result.financialSummary.totalCost)}</dd></div>` +
      `<div><dt>Total margin</dt><dd>${escapeHtml(result.financialSummary.currencyCode)} ${escapeHtml(result.financialSummary.totalMargin)}</dd></div></dl>`
    : "";
  const moqs = result.moqResults.length
    ? `<h5>Minimum order checks</h5><ul>${result.moqResults.map((outcome) => outcome.ok
      ? `<li>${MOQ_OUTCOMES[outcome.value.outcome]} · ${escapeHtml(outcome.value.plannedUnits)} planned / ${escapeHtml(outcome.value.minimumUnits)} minimum</li>`
      : `<li>${escapeHtml(pathLocation(outcome.path))} · needs correction</li>`).join("")}</ul>` : "";
  const capacities = result.capacityResults.length
    ? `<h5>Capacity checks</h5><ul>${result.capacityResults.map((outcome) => outcome.ok
      ? `<li>${CAPACITY_OUTCOMES[outcome.value.outcome]} · ${escapeHtml(outcome.value.plannedUnits)} planned · ${choiceLabel(PERIOD_CHOICES, outcome.value.periodUnit)} rate</li>`
      : `<li>${escapeHtml(pathLocation(outcome.path))} · needs correction</li>`).join("")}</ul>` : "";
  return `<div class="scenario-calculation" data-scenario-result="${escapeHtml(scenario.id)}">` +
    `<p class="scenario-state scenario-state-${result.state}" role="status">Calculation state: <strong>${result.state}</strong></p>` +
    `${blockers}${sources}${summary}${moqs}${capacities}</div>`;
}

function input(label: string, value: string, attrs: string, disabled: boolean): string {
  return `<label>${escapeHtml(label)}<input type="text" value="${escapeHtml(value)}" ${attrs}${disabled ? " disabled" : ""}></label>`;
}

function choiceLabel(choices: readonly Choice[], value: string): string {
  return choices.find((choice) => choice.value === value)!.label;
}

/** Offers only supported values; an unsupported saved value stays selected and visible until the user changes it. */
function choiceSelect(label: string, value: string, choices: readonly Choice[], attrs: string, disabled: boolean): string {
  const unsupported = value !== "" && !choices.some((choice) => choice.value === value);
  return `<label>${escapeHtml(label)}<select ${attrs}${unsupported ? " aria-invalid=\"true\"" : ""}${disabled ? " disabled" : ""}>` +
    `<option value=""${value === "" ? " selected" : ""}>Choose…</option>` +
    (unsupported ? `<option value="${escapeHtml(value)}" selected>Unsupported saved value · ${escapeHtml(value)}</option>` : "") +
    choices.map((choice) => `<option value="${choice.value}"${choice.value === value ? " selected" : ""}>${choice.label}</option>`).join("") +
    `</select></label>`;
}

function referenceSelect(
  label: string,
  value: string,
  choices: readonly { readonly id: string; readonly label: string }[],
  attrs: string,
  disabled: boolean,
): string {
  const known = choices.some((choice) => key(choice.id) === key(value));
  const unresolved = value && !known
    ? `<option value="${escapeHtml(value)}" selected>Unresolved saved ID · ${escapeHtml(value)}</option>` : "";
  return `<label>${escapeHtml(label)}<select ${attrs}${disabled ? " disabled" : ""}>` +
    `<option value=""${value ? "" : " selected"}>Choose an exact saved reference…</option>${unresolved}` +
    choices.map((choice) => `<option value="${escapeHtml(choice.id)}"${key(choice.id) === key(value) ? " selected" : ""}>${escapeHtml(choice.label)}</option>`).join("") +
    `</select></label>`;
}

function rowAttrs(scenarioId: string, rowKind: ScenarioRowKind, rowId: string, field: string, nested?: "scope" | "provenance"): string {
  return `data-scenario-input="true" data-se-scenario="${escapeHtml(scenarioId)}"` +
    ` data-se-row-kind="${rowKind}" data-se-row-id="${escapeHtml(rowId)}"` +
    ` data-se-field="${field}"${nested ? ` data-se-nested="${nested}"` : ""}`;
}

function rowControl(
  scenarioId: string,
  rowKind: ScenarioRowKind,
  rowId: string,
  field: string,
  label: string,
  value: string,
  disabled: boolean,
  nested?: "scope" | "provenance",
): string {
  return input(label, value, rowAttrs(scenarioId, rowKind, rowId, field, nested), disabled);
}

function rowChoice(
  scenarioId: string,
  rowKind: ScenarioRowKind,
  rowId: string,
  field: string,
  label: string,
  value: string,
  choices: readonly Choice[],
  disabled: boolean,
  nested?: "provenance",
): string {
  return choiceSelect(label, value, choices, rowAttrs(scenarioId, rowKind, rowId, field, nested), disabled);
}

function variantReferenceControl(
  scenario: ScenarioRecord,
  rowKind: ScenarioRowKind,
  rowId: string,
  value: string,
  collection: CollectionRecord | undefined,
  disabled: boolean,
): string {
  const choices = collection?.skus.flatMap((sku) => sku.variants.map((variant) => ({
    id: variant.id,
    label: `${sku.code} · ${variant.skuCode} · ${variant.sizeId}`,
  }))) ?? [];
  return referenceSelect("Variant", value, choices, rowAttrs(scenario.id, rowKind, rowId, "variantId"), disabled);
}

function provenanceControls(scenario: ScenarioRecord, kind: ScenarioRowKind, rowId: string, provenance: ScenarioRecord["units"][number]["provenance"], disabled: boolean): string {
  return `<fieldset class="scenario-provenance"><legend>Source</legend>` +
    `${rowChoice(scenario.id, kind, rowId, "kind", "Source type", provenance.kind, PROVENANCE_CHOICES, disabled, "provenance")}` +
    `${rowControl(scenario.id, kind, rowId, "sourceLabel", "Source name", provenance.sourceLabel, disabled, "provenance")}` +
    `${rowControl(scenario.id, kind, rowId, "asOf", "As of (YYYY-MM-DD)", provenance.asOf, disabled, "provenance")}` +
    `${rowControl(scenario.id, kind, rowId, "validThrough", "Valid through (YYYY-MM-DD, optional)", provenance.validThrough, disabled, "provenance")}</fieldset>`;
}

function scopeControls(
  scenario: ScenarioRecord,
  kind: "moqs" | "capacityDelivery",
  rowId: string,
  scope: ScenarioDraftScope,
  collection: CollectionRecord | undefined,
  disabled: boolean,
): string {
  const styleChoices = [...new Map((collection?.skus ?? []).map((sku) => [key(sku.styleId), { id: sku.styleId, label: sku.styleId }])).values()];
  const skuChoices = collection?.skus.map((sku) => ({ id: sku.id, label: `${sku.code} · ${sku.name}` })) ?? [];
  const colorwayChoices = collection?.skus.flatMap((sku) => sku.colorways.map((colorway) => ({
    id: colorway.id, label: `${sku.code} · ${colorway.name}`,
  }))) ?? [];
  const variantChoices = collection?.skus.flatMap((sku) => sku.variants.map((variant) => ({
    id: variant.id, label: `${sku.code} · ${variant.skuCode}`,
  }))) ?? [];
  const attrs = (field: string): string => rowAttrs(scenario.id, kind, rowId, field, "scope");
  return `<fieldset class="scenario-scope"><legend>Applies to</legend>` +
    `${choiceSelect("Level", scope.kind, SCOPE_CHOICES, attrs("kind"), disabled)}` +
    `${referenceSelect("Style", scope.styleId, styleChoices, attrs("styleId"), disabled)}` +
    `${referenceSelect("SKU", scope.skuId, skuChoices, attrs("skuId"), disabled)}` +
    `${referenceSelect("Colorway", scope.colorwayId, colorwayChoices, attrs("colorwayId"), disabled)}` +
    `${referenceSelect("Variant", scope.variantId, variantChoices, attrs("variantId"), disabled)}</fieldset>`;
}

function rowFieldset(
  scenario: ScenarioRecord,
  rowId: string,
  legend: string,
  controls: string,
  corrections: ReadonlyMap<string, readonly string[]>,
): string {
  return `<fieldset class="scenario-input-row" aria-describedby="scenario-correction-${escapeHtml(rowId)}"><legend>${legend}</legend>` +
    `${controls}${correctionMarkup(scenario.id, rowId, corrections)}</fieldset>`;
}

function inputRows(
  scenario: ScenarioRecord,
  collection: CollectionRecord | undefined,
  disabled: boolean,
  corrections: ReadonlyMap<string, readonly string[]>,
): string {
  const id = scenario.id;
  const units = scenario.units.map((row) => rowFieldset(scenario, row.id, "Quantity row",
    `${variantReferenceControl(scenario, "units", row.id, row.variantId, collection, disabled)}` +
    `${rowControl(id, "units", row.id, "units", "Planned units", row.units, disabled)}${provenanceControls(scenario, "units", row.id, row.provenance, disabled)}`,
    corrections)).join("");
  const money = (kind: "prices" | "costs", legend: string, amountLabel: string): string => scenario[kind].map((row) => rowFieldset(scenario, row.id, legend,
    `${variantReferenceControl(scenario, kind, row.id, row.variantId, collection, disabled)}` +
    `${rowControl(id, kind, row.id, "amount", amountLabel, row.amount, disabled)}` +
    `${rowControl(id, kind, row.id, "currencyCode", "Currency code", row.currencyCode, disabled)}${provenanceControls(scenario, kind, row.id, row.provenance, disabled)}`,
    corrections)).join("");
  const moqs = scenario.moqs.map((row) => rowFieldset(scenario, row.id, "Minimum order row",
    `${scopeControls(scenario, "moqs", row.id, row.scope, collection, disabled)}` +
    `${rowChoice(id, "moqs", row.id, "unit", "Minimum counted in", row.unit, MOQ_UNIT_CHOICES, disabled)}` +
    `${rowControl(id, "moqs", row.id, "minimumUnits", "Minimum units", row.minimumUnits, disabled)}` +
    `${provenanceControls(scenario, "moqs", row.id, row.provenance, disabled)}` +
    `<button type="button" data-scenario-action="delete-row" data-se-scenario="${escapeHtml(id)}" data-se-row-kind="moqs" data-se-row-id="${escapeHtml(row.id)}"${disabled ? " disabled" : ""}>Remove minimum order row</button>`,
    corrections)).join("");
  const capacities = scenario.capacityDelivery.map((row) => rowFieldset(scenario, row.id, "Capacity and delivery row",
    `${scopeControls(scenario, "capacityDelivery", row.id, row.scope, collection, disabled)}` +
    `${rowControl(id, "capacityDelivery", row.id, "unitsPerPeriod", "Units per period", row.unitsPerPeriod, disabled)}` +
    `${rowChoice(id, "capacityDelivery", row.id, "periodUnit", "Period", row.periodUnit, PERIOD_CHOICES, disabled)}` +
    `${rowControl(id, "capacityDelivery", row.id, "minimumPeriods", "Shortest delivery (periods)", row.minimumPeriods, disabled)}` +
    `${rowControl(id, "capacityDelivery", row.id, "maximumPeriods", "Longest delivery (periods)", row.maximumPeriods, disabled)}` +
    `${provenanceControls(scenario, "capacityDelivery", row.id, row.provenance, disabled)}` +
    `<button type="button" data-scenario-action="delete-row" data-se-scenario="${escapeHtml(id)}" data-se-row-kind="capacityDelivery" data-se-row-id="${escapeHtml(row.id)}"${disabled ? " disabled" : ""}>Remove capacity and delivery row</button>`,
    corrections)).join("");
  return `<div class="scenario-input-columns"><section><h5>Variant plan</h5>${units}${money("prices", "Price row", "Unit price")}${money("costs", "Cost row", "Unit cost")}</section>` +
    `<section><h5>Order and timing constraints</h5>${moqs}${capacities}</section></div>`;
}

export function renderScenarioEditor(inputData: ScenarioEditorInput): string {
  const disabled = inputData.disabled === true;
  const dirty = scenarioDraftsAreDirty(inputData.scenarios, inputData.savedScenarios);
  const invalidRecord = inputData.scenarios.map((scenario) => parseScenarioRecord(scenario)).find((result) => !result.ok);
  const projectValidation = parseScenarioRecords(inputData.scenarios, inputData.scenarios[0]?.projectId ?? "");
  const validationMessage = invalidRecord?.ok === false ? invalidRecord.error
    : projectValidation.ok ? null : projectValidation.error;
  const collectionOptions = inputData.collections.map((collection) => ({ id: collection.id, name: collection.name || "Unnamed collection" }));
  const cards = inputData.scenarios.map((scenario) => {
    const linkedCollection = inputData.collections.find((collection) => key(collection.id) === key(scenario.collectionId));
    const unresolved = !linkedCollection
      ? `<option value="${escapeHtml(scenario.collectionId)}" selected>Unavailable collection · ${escapeHtml(scenario.collectionId)}</option>`
      : "";
    const collections = `${unresolved}${collectionOptions.map((collection) =>
      `<option value="${escapeHtml(collection.id)}"${key(collection.id) === key(scenario.collectionId) ? " selected" : ""}>${escapeHtml(collection.name)}</option>`).join("")}`;
    const hasLinkedCollection = linkedCollection !== undefined;
    const result = calculateScenarioDraft(scenario, inputData.collections);
    const corrections = scenarioCorrections(result, scenario);
    return `<article class="scenario-card" data-scenario-card="${escapeHtml(scenario.id)}"><header><h4>${escapeHtml(scenario.name || "Untitled scenario")}</h4>` +
      `<button type="button" data-scenario-action="delete" data-se-scenario="${escapeHtml(scenario.id)}"${disabled ? " disabled" : ""}>Delete scenario</button></header>` +
      `<div class="scenario-header-fields">` +
      `${input("Scenario name", scenario.name, `data-scenario-input="true" data-se-scenario="${escapeHtml(scenario.id)}" data-se-field="name"`, disabled)}` +
      `<label>Collection<select data-scenario-input="true" data-se-scenario="${escapeHtml(scenario.id)}" data-se-field="collectionId"${disabled ? " disabled" : ""}>${collections}</select></label>` +
      `${input("Evaluation date (YYYY-MM-DD)", scenario.evaluationDate, `data-scenario-input="true" data-se-scenario="${escapeHtml(scenario.id)}" data-se-field="evaluationDate"`, disabled)}` +
      `${input("Currency code", scenario.currencyCode, `data-scenario-input="true" data-se-scenario="${escapeHtml(scenario.id)}" data-se-field="currencyCode"`, disabled)}</div>` +
      `${correctionMarkup(scenario.id, scenario.id, corrections)}${inputRows(scenario, linkedCollection, disabled, corrections)}` +
      `<div class="scenario-card-actions"><button type="button" data-scenario-action="add-moq" data-se-scenario="${escapeHtml(scenario.id)}"${disabled || scenario.moqs.length >= SCENARIO_INPUT_LIST_LIMIT ? " disabled" : ""}>Add minimum order</button>` +
      `<button type="button" data-scenario-action="add-capacity-delivery" data-se-scenario="${escapeHtml(scenario.id)}"${disabled || scenario.capacityDelivery.length >= SCENARIO_INPUT_LIST_LIMIT ? " disabled" : ""}>Add capacity and delivery</button>` +
      `<button type="button" data-scenario-action="add-missing" data-se-scenario="${escapeHtml(scenario.id)}"${disabled || !hasLinkedCollection ? " disabled" : ""}>Add rows for new collection variants</button></div>` +
      `<div class="scenario-result" data-scenario-result="${escapeHtml(scenario.id)}">${resultMarkup(result, scenario)}</div></article>`;
  }).join("");
  const addSelector = `<label>Collection for new scenario<select id="scenario-create-collection"${disabled || collectionOptions.length === 0 ? " disabled" : ""}>` +
    `${collectionOptions.map((collection) => `<option value="${escapeHtml(collection.id)}">${escapeHtml(collection.name)}</option>`).join("")}</select></label>`;
  const recordError = validationMessage ? `<p class="scenario-validation" id="scenario-record-error" role="alert">${escapeHtml(validationMessage)}</p>` : "";
  return `<section class="scenario-editor-panel" aria-labelledby="scenario-editor-title"><h3 id="scenario-editor-title">Scenario planner</h3>` +
    `<p>Plan quantities, prices, costs and supplier constraints for a saved collection. Entries are kept exactly as typed; calculations use only what you enter.</p>` +
    `<details class="scenario-source-help"><summary>About sources and dates</summary><p>Source type is ${PROVENANCE_CHOICES.map((choice) => choice.label).join(", ")}. Dates use YYYY-MM-DD. The as-of date cannot be after the evaluation date. Valid through is optional; after that date the source is reported as stale.</p></details>` +
    `<div class="scenario-create-controls">${addSelector}<button type="button" data-scenario-action="create"${disabled || collectionOptions.length === 0 ? " disabled" : ""}>Create scenario</button></div>` +
    `${cards || `<p>No scenarios saved. Create one from a collection to begin.</p>`}${recordError}` +
    `<div class="scenario-editor-actions"><button type="button" data-scenario-action="save"${validationMessage ? " aria-describedby=\"scenario-record-error\"" : ""}${disabled || !dirty || validationMessage !== null ? " disabled" : ""}>Save scenarios</button>` +
    `<button type="button" data-scenario-action="discard"${disabled || !dirty ? " disabled" : ""}>Discard unsaved scenario edits</button></div></section>`;
}

export function reduceScenarioDrafts(
  drafts: readonly ScenarioRecord[],
  action: ScenarioEditorAction,
): readonly ScenarioRecord[] {
  if (action.type === "delete") return drafts.filter((scenario) => key(scenario.id) !== key(action.scenarioId));
  return drafts.map((scenario) => {
    if (key(scenario.id) !== key(action.scenarioId)) return scenario;
    if (action.type === "update") {
      if (action.field !== "name" && action.field !== "collectionId" && action.field !== "evaluationDate" && action.field !== "currencyCode") return scenario;
      return { ...scenario, [action.field]: action.value };
    }
    if (action.type === "update-row") {
      const rows = scenario[action.rowKind] as unknown as readonly Record<string, unknown>[];
      const updated = rows.map((row) => {
        if (key(row.id as string) !== key(action.rowId)) return row;
        if (action.nested) {
          const nested = row[action.nested] as Record<string, string>;
          return { ...row, [action.nested]: { ...nested, [action.field]: action.value } };
        }
        return { ...row, [action.field]: action.value };
      });
      return { ...scenario, [action.rowKind]: updated };
    }
    if (action.type === "add-moq") return { ...scenario, moqs: [...scenario.moqs, action.row] };
    if (action.type === "add-capacity-delivery") return { ...scenario, capacityDelivery: [...scenario.capacityDelivery, action.row] };
    if (action.type === "delete-row") return { ...scenario, [action.rowKind]: scenario[action.rowKind].filter((row) => key(row.id) !== key(action.rowId)) };
    const updated = addMissingScenarioVariantRows(scenario, action.collection, action.projectScenarios, action.uuid);
    return updated.ok ? updated.value : scenario;
  });
}

export function updateScenarioEditorControls(
  root: ParentNode,
  scenarios: readonly ScenarioRecord[],
  collections: readonly CollectionRecord[],
  savedScenarios: readonly ScenarioRecord[],
  busy: boolean,
): void {
  for (const scenario of scenarios) {
    const target = root.querySelector<HTMLElement>(`[data-scenario-result="${scenario.id}"]`);
    if (!target) continue;
    const result = calculateScenarioDraft(scenario, collections);
    target.innerHTML = resultMarkup(result, scenario);
    const corrections = scenarioCorrections(result, scenario);
    for (const correction of root.querySelectorAll<HTMLElement>(`[data-scenario-correction-scenario="${scenario.id}"]`)) {
      correction.textContent = correctionText(corrections.get(correction.dataset.scenarioCorrection!));
      correction.hidden = correction.textContent === "";
    }
  }
  const dirty = scenarioDraftsAreDirty(scenarios, savedScenarios);
  const invalid = scenarios.some((scenario) => !parseScenarioRecord(scenario).ok)
    || !parseScenarioRecords(scenarios, scenarios[0]?.projectId ?? "").ok;
  const save = root.querySelector<HTMLButtonElement>("[data-scenario-action='save']");
  if (save) save.disabled = busy || !dirty || invalid;
  const discard = root.querySelector<HTMLButtonElement>("[data-scenario-action='discard']");
  if (discard) discard.disabled = busy || !dirty;
}
