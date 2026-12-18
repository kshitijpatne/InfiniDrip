/**
 * Structured POM-definition and construction-operation fields over the
 * existing advanced JSON drafts. The strict record parsers remain the only
 * validation authority; this module edits explicit supported paths and
 * renders the draft, including invalid raw values, without normalizing it.
 *
 * Parent contract:
 * - Every control carries `data-professional-kind` ("pom" | "operations"),
 *   `data-professional-record` (the record's stable `id`) and
 *   `data-professional-path`. Inputs, selects and textareas forward their
 *   current value as `raw` to `editProfessionalJsonDraft`.
 * - Sub-row buttons also carry `data-professional-edit` ("add" | "remove")
 *   and optionally `data-professional-value`; their path ends in `#add` or
 *   `#remove`, and the parent forwards `data-professional-value ?? ""` as `raw`.
 *
 * Supported paths (F = a sourced fact, N = a list index):
 * - pom: `label`, `unit`, and F in method | landmarks | tolerance |
 *   sizeRangeSource | gradeRuleSource.
 * - operations: F in name | sequence | componentRefs | seamRefs, plus
 *   `facts#add` (raw = fact ID), `facts.N#remove` and `facts.N.value.<F path>`.
 * - Within F: `status`; `unresolvedReason`, `nextAction`; `source.uri|title|locator`;
 *   `sourceRefs#add`, `sourceRefs.N#remove`, `sourceRefs.N.uri|title|locator`;
 *   operations only: `recipeVersionMarker`, `inAppLocator`, `method`,
 *   `assumptions`, `rationale`; value paths `value` (scalar), `value.<key>`
 *   (object) or `value#add`, `value.N#remove`, `value.N.<key>` (landmark list).
 */
import {
  TECH_PACK_POM_MAX_CONFLICT_SOURCES,
  TECH_PACK_POM_MAX_LANDMARKS,
  TECH_PACK_POM_UNITS,
} from "./tech-pack-pom-records";
import {
  TECH_PACK_OPERATION_FACT_IDS,
  TECH_PACK_OPERATION_MAX_CONFLICT_SOURCES,
  TECH_PACK_OPERATION_UNITS,
} from "./tech-pack-operation-records";

export type ProfessionalKind = "pom" | "operations";

export class ProfessionalDraftEditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProfessionalDraftEditError";
  }
}

type Leaf = "text" | "number" | "lines" | "choice";
type ValueSpec =
  | { readonly shape: "scalar"; readonly leaf: Leaf }
  | { readonly shape: "object"; readonly fields: Readonly<Record<string, Leaf>> }
  | { readonly shape: "list"; readonly fields: Readonly<Record<string, Leaf>>; readonly max: number };
type JsonRecord = Record<string, unknown>;

const POM_STATES = ["SOURCE_CONFIRMED", "UNRESOLVED", "CONFLICT"] as const;
const OPERATION_STATES = [...POM_STATES, "RECIPE_DEFAULT", "ESTIMATE", "USER_DECISION"] as const;
const VALUE_STATES = new Set(["SOURCE_CONFIRMED", "RECIPE_DEFAULT", "ESTIMATE", "USER_DECISION"]);
const SOURCE_KEYS = ["uri", "title", "locator"] as const;
const STATE_TEXT: Readonly<Record<string, readonly string[]>> = {
  SOURCE_CONFIRMED: [],
  UNRESOLVED: ["unresolvedReason", "nextAction"],
  CONFLICT: ["unresolvedReason", "nextAction"],
  RECIPE_DEFAULT: ["recipeVersionMarker", "inAppLocator"],
  ESTIMATE: ["method", "assumptions"],
  USER_DECISION: ["rationale"],
};

const POM_FACTS: Readonly<Record<string, ValueSpec>> = {
  method: { shape: "object", fields: { kind: "choice", instructions: "text" } },
  landmarks: { shape: "list", fields: { id: "text", label: "text" }, max: TECH_PACK_POM_MAX_LANDMARKS },
  tolerance: { shape: "object", fields: { lowerDelta: "number", upperDelta: "number" } },
  sizeRangeSource: { shape: "object", fields: { rangeLabel: "text", sizeIds: "lines", baseSizeId: "text" } },
  gradeRuleSource: { shape: "object", fields: { ruleId: "text", version: "text" } },
};
const OPERATION_FIELDS: Readonly<Record<string, ValueSpec>> = {
  name: { shape: "scalar", leaf: "text" },
  sequence: { shape: "scalar", leaf: "number" },
  componentRefs: { shape: "scalar", leaf: "lines" },
  seamRefs: { shape: "scalar", leaf: "lines" },
};
const TEXT_FACT: ValueSpec = { shape: "scalar", leaf: "text" };
const ALLOWANCE_FACT: ValueSpec = { shape: "object", fields: { amount: "number", unit: "choice" } };
const FACT_IDS = new Set<string>(TECH_PACK_OPERATION_FACT_IDS);
const INDEX = /^(?:0|[1-9][0-9]{0,3})$/;
const NUMBER_TEXT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

const ORIGIN_LABELS: Readonly<Record<string, string>> = {
  SOURCE_CONFIRMED: "Confirmed by a source",
  UNRESOLVED: "Not yet sourced",
  CONFLICT: "Sources disagree",
  RECIPE_DEFAULT: "Recipe default",
  ESTIMATE: "Estimate",
  USER_DECISION: "Your decision",
};
const FACT_LABELS: Readonly<Record<string, string>> = {
  method: "Measurement method",
  landmarks: "Landmarks",
  tolerance: "Tolerance",
  sizeRangeSource: "Size range",
  gradeRuleSource: "Grade rule",
  name: "Operation name",
  sequence: "Sequence",
  componentRefs: "Pattern components",
  seamRefs: "Seams",
};
const OPERATION_FACT_LABELS: Readonly<Record<string, string>> = {
  method: "Sewing method",
  machineSettings: "Machine settings",
  stitchType: "Stitch type",
  seamConstruction: "Seam construction",
  seamAllowance: "Seam allowance",
  finish: "Finish",
  pressing: "Pressing",
  labels: "Labels",
  packaging: "Packaging",
  tests: "Tests",
  compliance: "Compliance",
};
const METHOD_KIND_LABELS: Readonly<Record<string, string>> = {
  STRAIGHT_LINE: "Straight line between landmarks",
  EDGE_LENGTH: "Along an edge",
  CLOSED_GIRTH: "Closed girth",
  OTHER: "Other (describe in instructions)",
};
const META_LABELS: Readonly<Record<string, string>> = {
  unresolvedReason: "Why it is unresolved",
  nextAction: "Next step",
  recipeVersionMarker: "Recipe version",
  inAppLocator: "Where the default appears in the app",
  method: "How it was estimated",
  assumptions: "Assumptions",
  rationale: "Reason for your decision",
  uri: "Source link or repository path",
  title: "Source title",
  locator: "Page, section or table",
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function own(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function reject(message: string): never {
  throw new ProfessionalDraftEditError(message);
}

function listKey(kind: ProfessionalKind): "definitions" | "operations" {
  return kind === "pom" ? "definitions" : "operations";
}

function emptyLeaf(leaf: Leaf): unknown {
  return leaf === "lines" ? [] : "";
}

function emptyValue(spec: ValueSpec): unknown {
  if (spec.shape === "scalar") return emptyLeaf(spec.leaf);
  if (spec.shape === "list") return [];
  return Object.fromEntries(Object.entries(spec.fields).map(([key, leaf]) => [key, emptyLeaf(leaf)]));
}

function emptySource(): JsonRecord {
  return { uri: "", title: "", locator: "" };
}

function textOrEmpty(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Finite numeric text becomes its number; anything else stays raw so strict parsing fails visibly. */
function leafValue(leaf: Leaf, raw: string): unknown {
  if (leaf === "lines") return raw === "" ? [] : raw.split(/\r?\n/);
  if (leaf !== "number") return raw;
  const trimmed = raw.trim();
  if (!NUMBER_TEXT.test(trimmed)) return raw;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : raw;
}

function index(segment: string | undefined, list: readonly unknown[]): number {
  if (segment === undefined || !INDEX.test(segment) || Number(segment) >= list.length) reject("The list position is not available in this draft.");
  return Number(segment);
}

function onlyIf(condition: boolean): void {
  if (!condition) reject("This field is not supported for the record's current origin or shape.");
}

function suppliesValue(fact: unknown): fact is JsonRecord {
  return isRecord(fact) && VALUE_STATES.has(String(fact.status)) && fact.value !== null && fact.value !== undefined;
}

function transition(prior: unknown, status: string, spec: ValueSpec, recipeId: string): JsonRecord {
  const previous = isRecord(prior) ? prior : {};
  const carriedValue = suppliesValue(prior) ? prior.value : emptyValue(spec);
  const reason = textOrEmpty(previous.unresolvedReason);
  const nextAction = textOrEmpty(previous.nextAction);
  switch (status) {
    case "SOURCE_CONFIRMED":
      return { status, value: carriedValue, source: emptySource() };
    case "UNRESOLVED":
      return { status, value: null, unresolvedReason: reason, nextAction };
    case "CONFLICT":
      return {
        status,
        value: null,
        sourceRefs: isRecord(previous.source) ? [previous.source, emptySource()] : [emptySource(), emptySource()],
        unresolvedReason: reason,
        nextAction,
      };
    case "RECIPE_DEFAULT":
      return {
        status, value: carriedValue, recipeId,
        recipeVersionMarker: textOrEmpty(previous.recipeVersionMarker), inAppLocator: textOrEmpty(previous.inAppLocator),
      };
    case "ESTIMATE":
      return { status, value: carriedValue, method: textOrEmpty(previous.method), assumptions: textOrEmpty(previous.assumptions) };
    default:
      return { status, value: carriedValue, rationale: textOrEmpty(previous.rationale) };
  }
}

/** What one fact held under the origins since left. */
interface OriginHistory {
  value?: unknown;
  readonly origins: Map<string, JsonRecord>;
}

/**
 * Text typed under origins the user has moved away from, for one unsaved draft. It is held beside the draft,
 * never in it; the owner clears it with the draft. Keys name a record ID and a field or fact ID, not positions.
 */
export type ProfessionalOriginMemory = Map<string, OriginHistory>;

function originHistory(memory: ProfessionalOriginMemory | undefined, ...key: string[]): OriginHistory | undefined {
  if (!memory) return undefined;
  const id = JSON.stringify(key);
  const history = memory.get(id) ?? { origins: new Map<string, JsonRecord>() };
  memory.set(id, history);
  return history;
}

function hasText(value: unknown): boolean {
  if (typeof value === "string") return value !== "";
  return typeof value === "object" && value !== null && Object.values(value).some(hasText);
}

/**
 * Remembers the origin being left, then restores into `next` what its origin held before. Only keys `next`
 * already has are filled, and a blank memory yields to what `transition` carried forward.
 */
function recall(history: OriginHistory, prior: unknown, next: JsonRecord): void {
  if (isRecord(prior)) history.origins.set(String(prior.status), prior);
  if (suppliesValue(prior)) history.value = prior.value;
  else if (VALUE_STATES.has(String(next.status)) && history.value !== undefined) next.value = history.value;
  const held = history.origins.get(String(next.status));
  if (!held) return;
  for (const key of Object.keys(next)) {
    if (key !== "value" && key !== "recipeId" && hasText(held[key])) next[key] = held[key];
  }
}

/** Drops memory for records and operation facts that left the draft, so a reused ID starts empty. */
export function pruneProfessionalOrigins(memory: ProfessionalOriginMemory, kind: ProfessionalKind, json: string): void {
  let root: unknown;
  try {
    root = JSON.parse(json);
  } catch {
    return;
  }
  const list = isRecord(root) ? root[listKey(kind)] : undefined;
  if (!Array.isArray(list)) return;
  for (const key of memory.keys()) {
    const [owner, recordId, , factId] = JSON.parse(key) as string[];
    if (owner !== kind) continue;
    const record: unknown = list.find((candidate) => isRecord(candidate) && candidate.id === recordId);
    const present = isRecord(record) && (factId === undefined
      || (Array.isArray(record.facts) && record.facts.some((fact) => isRecord(fact) && fact.factId === factId)));
    if (!present) memory.delete(key);
  }
}

function editSourceList(fact: JsonRecord,rest: readonly string[], action: string | undefined, raw: string, max: number): void {
  const refs = fact.sourceRefs;
  onlyIf(fact.status === "CONFLICT" && Array.isArray(refs));
  const list = refs as unknown[];
  if (rest.length === 1 && action === "add") {
    onlyIf(list.length < max);
    list.push(emptySource());
    return;
  }
  const at = index(rest[1], list);
  if (rest.length === 2 && action === "remove") {
    list.splice(at, 1);
    return;
  }
  onlyIf(action === undefined && rest.length === 3 && (SOURCE_KEYS as readonly string[]).includes(rest[2]!) && isRecord(list[at]));
  (list[at] as JsonRecord)[rest[2]!] = raw;
}

function editValue(fact: JsonRecord, spec: ValueSpec, rest: readonly string[], action: string | undefined, raw: string): void {
  onlyIf(VALUE_STATES.has(String(fact.status)));
  if (spec.shape === "scalar") {
    onlyIf(rest.length === 1 && action === undefined);
    fact.value = leafValue(spec.leaf, raw);
    return;
  }
  if (spec.shape === "object") {
    onlyIf(rest.length === 2 && action === undefined && own(spec.fields, rest[1]!) && isRecord(fact.value));
    (fact.value as JsonRecord)[rest[1]!] = leafValue(spec.fields[rest[1]!]!, raw);
    return;
  }
  onlyIf(Array.isArray(fact.value));
  const list = fact.value as unknown[];
  if (rest.length === 1 && action === "add") {
    onlyIf(list.length < spec.max);
    list.push(emptyValue({ shape: "object", fields: spec.fields }));
    return;
  }
  const at = index(rest[1], list);
  if (rest.length === 2 && action === "remove") {
    list.splice(at, 1);
    return;
  }
  onlyIf(action === undefined && rest.length === 3 && own(spec.fields, rest[2]!) && isRecord(list[at]));
  (list[at] as JsonRecord)[rest[2]!] = leafValue(spec.fields[rest[2]!]!, raw);
}

/** Returns false when the edit is an explicit no-op (same origin chosen again). */
function editFact(
  container: JsonRecord,
  key: string,
  spec: ValueSpec,
  rest: readonly string[],
  action: string | undefined,
  raw: string,
  states: readonly string[],
  recipeId: string,
  maxSources: number,
  history: OriginHistory | undefined,
): boolean {
  const fact = container[key];
  const head = rest[0];
  if (head === "status" && rest.length === 1 && action === undefined) {
    if (!states.includes(raw)) reject("Choose a supported origin.");
    if (isRecord(fact) && fact.status === raw) return false;
    const next = transition(fact, raw, spec, recipeId);
    if (history) recall(history, fact, next);
    container[key] = next;
    return true;
  }
  if (!isRecord(fact)) reject("This fact has an unsupported shape. Repair it in Advanced JSON or choose its origin again.");
  onlyIf(states.includes(String(fact.status)));
  if (head === "value") editValue(fact, spec, rest, action, raw);
  else if (head === "sourceRefs") editSourceList(fact, rest, action, raw, maxSources);
  else if (head === "source") {
    onlyIf(fact.status === "SOURCE_CONFIRMED" && rest.length === 2 && action === undefined
      && (SOURCE_KEYS as readonly string[]).includes(rest[1]!) && isRecord(fact.source));
    (fact.source as JsonRecord)[rest[1]!] = raw;
  } else {
    onlyIf(rest.length === 1 && action === undefined && STATE_TEXT[String(fact.status)]!.includes(head!));
    fact[head!] = raw;
  }
  return true;
}

function factSpec(factId: unknown): ValueSpec {
  return factId === "seamAllowance" ? ALLOWANCE_FACT : TEXT_FACT;
}

function editOperationFacts(operation: JsonRecord, rest: readonly string[], action: string | undefined, raw: string, states: readonly string[], recipeId: string,
  memory: ProfessionalOriginMemory | undefined): boolean {
  onlyIf(Array.isArray(operation.facts));
  const facts = operation.facts as unknown[];
  if (rest.length === 0 && action === "add") {
    if (!FACT_IDS.has(raw)) reject("Choose a supported construction fact.");
    if (facts.some((fact) => isRecord(fact) && fact.factId === raw)) reject("This construction fact is already recorded.");
    facts.push({ factId: raw, value: transition(null, "UNRESOLVED", factSpec(raw), recipeId) });
    return true;
  }
  const at = index(rest[0], facts);
  if (rest.length === 1 && action === "remove") {
    facts.splice(at, 1);
    return true;
  }
  const fact = facts[at];
  onlyIf(rest[1] === "value" && rest.length > 2 && isRecord(fact) && FACT_IDS.has(String(fact.factId)));
  const record = fact as JsonRecord;
  const factId = String(record.factId);
  // A repeated fact ID cannot say which entry a memory belongs to.
  const unique = facts.filter((candidate) => isRecord(candidate) && candidate.factId === factId).length === 1;
  const history = unique ? originHistory(memory, "operations", String(operation.id), "facts", factId) : undefined;
  return editFact(record, "value", factSpec(factId), rest.slice(2), action, raw, states, recipeId, TECH_PACK_OPERATION_MAX_CONFLICT_SOURCES, history);
}

/**
 * Applies one supported field edit to the advanced JSON draft and returns
 * the new draft text. Throws `ProfessionalDraftEditError` for malformed JSON,
 * unknown or duplicate record IDs, and unsupported or unsafe paths. With
 * `memory`, an origin change also restores what that origin held earlier.
 */
export function editProfessionalJsonDraft(json: string, kind: ProfessionalKind, recordId: string, path: string, raw: string,
  memory?: ProfessionalOriginMemory, referenceOrigin?: string): string {
  if (kind !== "pom" && kind !== "operations") reject("Unsupported professional record kind.");
  let root: unknown;
  try {
    root = JSON.parse(json);
  } catch {
    reject("The advanced JSON cannot be read. Repair it before editing fields.");
  }
  const list = isRecord(root) ? root[listKey(kind)] : undefined;
  if (!Array.isArray(list)) reject("The advanced JSON does not contain an editable record list.");
  const matches = list.filter((candidate) => isRecord(candidate) && candidate.id === recordId);
  if (matches.length !== 1) reject(matches.length === 0 ? "This record is no longer in the draft." : "Two records share this ID. Repair it in Advanced JSON.");
  const record = matches[0] as JsonRecord;
  const parts = path.split("#");
  const action = parts[1];
  if (parts.length > 2 || (action !== undefined && action !== "add" && action !== "remove")) reject("Unsupported field action.");
  const segments = parts[0]!.split(".");
  const head = segments[0]!;
  const rest = segments.slice(1);
  const recipeId = textOrEmpty((root as JsonRecord).recipeId);
  let changed: boolean;
  if (referenceOrigin !== undefined) {
    const reference = record[head];
    if (kind !== "operations" || (head !== "componentRefs" && head !== "seamRefs") || rest.join(".") !== "value" || action !== undefined
      || !isRecord(reference) || reference.status !== referenceOrigin || !operationStates(root as JsonRecord).includes(referenceOrigin)
      || !VALUE_STATES.has(referenceOrigin) || !Array.isArray(reference.value)
      || !reference.value.every((id) => typeof id === "string")) {
      reject("This reference field has changed. Choose a piece or seam again.");
    }
    if (reference.value.includes(raw)) return json;
    reference.value = [...reference.value, raw];
    changed = true;
  } else if (kind === "pom" && (head === "label" || head === "unit") && rest.length === 0 && action === undefined) {
    record[head] = raw;
    changed = true;
  } else if (kind === "pom" && own(POM_FACTS, head) && rest.length > 0) {
    changed = editFact(record, head, POM_FACTS[head]!, rest, action, raw, POM_STATES, recipeId, TECH_PACK_POM_MAX_CONFLICT_SOURCES,
      originHistory(memory, kind, recordId, head));
  } else if (kind === "operations" && own(OPERATION_FIELDS, head) && rest.length > 0) {
    changed = editFact(record, head, OPERATION_FIELDS[head]!, rest, action, raw, operationStates(root as JsonRecord), recipeId, TECH_PACK_OPERATION_MAX_CONFLICT_SOURCES,
      originHistory(memory, kind, recordId, head));
  } else if (kind === "operations" && head === "facts") {
    changed = editOperationFacts(record, rest, action, raw, operationStates(root as JsonRecord), recipeId, memory);
  } else {
    reject("This field path is not supported.");
  }
  return changed ? JSON.stringify(root, null, 2) : json;
}

function operationStates(root: JsonRecord): readonly string[] {
  return root.schemaVersion === 1 ? POM_STATES : OPERATION_STATES;
}

// Rendering

interface RenderContext {
  readonly kind: ProfessionalKind;
  readonly recordId: string;
  readonly disabled: string;
  readonly states: readonly string[];
  readonly recipeId: string;
  readonly ids: { next: number };
  readonly lineFieldAddon?: (path: string) => string;
  issues: number;
}

export interface ProfessionalRender {
  readonly html: string;
  /** True when the draft cannot be shown as fields and Advanced JSON is the repair route. */
  readonly repair: boolean;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

function attrs(ctx: RenderContext, path: string): string {
  return `data-professional-kind="${ctx.kind}" data-professional-record="${escapeHtml(ctx.recordId)}" data-professional-path="${escapeHtml(path)}"`;
}

function displayText(value: unknown): string {
  if (typeof value === "string") return value;
  return value === null || value === undefined ? "" : JSON.stringify(value);
}

function issueMarkup(ctx: RenderContext, message: string | null): { aria: string; note: string } {
  if (message === null) return { aria: "", note: "" };
  ctx.issues += 1;
  const id = `pf-${ctx.kind}-issue-${ctx.ids.next++}`;
  return { aria: ` aria-invalid="true" aria-describedby="${id}"`, note: `<span class="pf-issue" id="${id}">${escapeHtml(message)}</span>` };
}

function textIssue(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? null : "Required.";
}

function numberIssue(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return null;
  const text = displayText(value);
  return text.trim().length === 0 ? "Enter a number." : `Not a number yet: “${text}”. Enter digits, for example 1.5 or -1.`;
}

function linesIssue(value: unknown, required: boolean): string | null {
  if (!Array.isArray(value)) return "Enter one ID per line.";
  if (value.some((entry) => typeof entry !== "string" || entry.trim().length === 0)) return "Fill in or remove the blank lines.";
  return required && value.length === 0 ? "Enter at least one ID." : null;
}

function choiceMarkup(ctx: RenderContext, path: string, label: string, value: unknown, options: Readonly<Record<string, string>>): string {
  const current = displayText(value);
  const known = own(options, current);
  const issue = issueMarkup(ctx, known ? null : current === "" ? "Choose an option." : "Choose a supported option.");
  const items = Object.entries(options).map(([option, text]) =>
    `<option value="${escapeHtml(option)}"${option === current ? " selected" : ""}>${escapeHtml(text)}</option>`).join("");
  const extra = known ? "" : `<option value="${escapeHtml(current)}" selected>${current === "" ? "Choose" : `Unsupported: ${escapeHtml(current)}`}</option>`;
  return `<label class="pf-field"><span>${escapeHtml(label)}</span><select ${attrs(ctx, path)}${issue.aria}${ctx.disabled}>${extra}${items}</select>${issue.note}</label>`;
}

function leafMarkup(ctx: RenderContext, path: string, label: string, leaf: Leaf, value: unknown, options?: Readonly<Record<string, string>>): string {
  if (leaf === "choice") return choiceMarkup(ctx, path, label, value, options!);
  if (leaf === "lines") {
    const issue = issueMarkup(ctx, linesIssue(value, path.endsWith("sizeIds")));
    const text = Array.isArray(value) ? value.map(displayText).join("\n") : displayText(value);
    return `<label class="pf-field"><span>${escapeHtml(label)}</span><textarea rows="3" ${attrs(ctx, path)}${issue.aria}${ctx.disabled}>${escapeHtml(text)}</textarea>${issue.note}</label>` +
      (ctx.lineFieldAddon?.(path) ?? "");
  }
  const issue = issueMarkup(ctx, leaf === "number" ? numberIssue(value) : textIssue(value));
  const mode = leaf === "number" ? ` inputmode="decimal"` : "";
  return `<label class="pf-field"><span>${escapeHtml(label)}</span><input type="text"${mode} ${attrs(ctx, path)} value="${escapeHtml(displayText(value))}"${issue.aria}${ctx.disabled}>${issue.note}</label>`;
}

function repairNote(message: string): string {
  return `<p class="pf-repair" role="note">${escapeHtml(message)}</p>`;
}

function unitText(unit: unknown): string {
  return typeof unit === "string" && (TECH_PACK_POM_UNITS as readonly string[]).includes(unit) ? unit : "unit not set";
}

const SCALAR_LABELS: Readonly<Record<string, string>> = {
  name: "Operation name",
  sequence: "Step number",
  componentRefs: "Component IDs, one per line",
  seamRefs: "Seam IDs, one per line",
};

function valueFieldLabel(key: string, unit: unknown): string {
  const labels: Readonly<Record<string, string>> = {
    kind: "Method",
    instructions: "Instructions",
    lowerDelta: `Lower limit (${unitText(unit)}, zero or below)`,
    upperDelta: `Upper limit (${unitText(unit)}, zero or above)`,
    rangeLabel: "Size range name",
    sizeIds: "Size IDs, one per line in order",
    baseSizeId: "Base size ID",
    ruleId: "Grade rule ID",
    version: "Rule version",
    amount: "Allowance",
    unit: "Unit",
    id: "Landmark ID",
    label: "Landmark name",
  };
  return labels[key]!;
}

function choicesFor(key: string): Readonly<Record<string, string>> {
  if (key === "kind") return METHOD_KIND_LABELS;
  return Object.fromEntries(TECH_PACK_OPERATION_UNITS.map((unit) => [unit, unit]));
}

function valueMarkup(ctx: RenderContext, factPath: string, fact: string, spec: ValueSpec, value: unknown, unit: unknown): string {
  const path = `${factPath}.value`;
  if (spec.shape === "scalar") return leafMarkup(ctx, path, SCALAR_LABELS[fact] ?? OPERATION_FACT_LABELS[fact]!, spec.leaf, value);
  if (spec.shape === "object") {
    if (!isRecord(value)) return repairNote("This value has an unsupported shape. Repair it in Advanced JSON or choose the origin again.");
    return `<div class="pf-grid">${Object.entries(spec.fields).map(([key, leaf]) =>
      leafMarkup(ctx, `${path}.${key}`, valueFieldLabel(key, unit), leaf, value[key], leaf === "choice" ? choicesFor(key) : undefined)).join("")}</div>`;
  }
  if (!Array.isArray(value)) return repairNote("This list has an unsupported shape. Repair it in Advanced JSON or choose the origin again.");
  const rows = value.map((entry, at) => {
    if (!isRecord(entry)) return repairNote(`Entry ${at + 1} has an unsupported shape. Repair it in Advanced JSON.`);
    return `<div class="pf-row">${Object.entries(spec.fields).map(([key, leaf]) =>
      leafMarkup(ctx, `${path}.${at}.${key}`, valueFieldLabel(key, unit), leaf, entry[key])).join("")}` +
      button(ctx, `${path}.${at}#remove`, "remove", `Remove landmark ${at + 1}`, "") + `</div>`;
  }).join("");
  const issue = value.length === 0 ? `<p class="pf-issue">Add at least one landmark.</p>` : "";
  if (value.length === 0) ctx.issues += 1;
  return `${rows}${issue}${button(ctx, `${path}#add`, "add", "Add landmark", "", value.length >= spec.max)}`;
}

function button(ctx: RenderContext, path: string, edit: "add" | "remove", label: string, value: string, full = false): string {
  const extra = value === "" ? "" : ` data-professional-value="${escapeHtml(value)}"`;
  const disabled = ctx.disabled || (full ? " disabled" : "");
  return `<button type="button" class="pf-button" data-professional-edit="${edit}" ${attrs(ctx, path)}${extra}${disabled}>${escapeHtml(label)}</button>`;
}

function sourceMarkup(ctx: RenderContext, path: string, source: unknown, heading: string): string {
  if (!isRecord(source)) return repairNote("The source reference has an unsupported shape. Repair it in Advanced JSON.");
  return `<div class="pf-grid" role="group" aria-label="${escapeHtml(heading)}">${SOURCE_KEYS.map((key) =>
    leafMarkup(ctx, `${path}.${key}`, META_LABELS[key]!, "text", source[key])).join("")}</div>`;
}

function stateMarkup(ctx: RenderContext, factPath: string, fact: string, spec: ValueSpec, value: JsonRecord, unit: unknown): string {
  const status = String(value.status);
  const parts: string[] = [];
  if (VALUE_STATES.has(status)) parts.push(valueMarkup(ctx, factPath, fact, spec, value.value, unit));
  if (status === "SOURCE_CONFIRMED") parts.push(sourceMarkup(ctx, `${factPath}.source`, value.source, "Source"));
  if (status === "CONFLICT") {
    const refs = value.sourceRefs;
    const max = ctx.kind === "pom" ? TECH_PACK_POM_MAX_CONFLICT_SOURCES : TECH_PACK_OPERATION_MAX_CONFLICT_SOURCES;
    if (!Array.isArray(refs)) parts.push(repairNote("The conflicting sources have an unsupported shape. Repair them in Advanced JSON."));
    else {
      parts.push(`<p class="pf-hint">Record at least two sources that disagree.</p>`);
      refs.forEach((ref, at) => parts.push(`<div class="pf-row">${sourceMarkup(ctx, `${factPath}.sourceRefs.${at}`, ref, `Source ${at + 1}`)}` +
        `${button(ctx, `${factPath}.sourceRefs.${at}#remove`, "remove", `Remove source ${at + 1}`, "")}</div>`));
      parts.push(button(ctx, `${factPath}.sourceRefs#add`, "add", "Add conflicting source", "", refs.length >= max));
    }
  }
  if (status === "RECIPE_DEFAULT") parts.push(`<p class="pf-hint">Recipe <code>${escapeHtml(displayText(value.recipeId))}</code></p>`);
  for (const key of STATE_TEXT[status]!) {
    const label = key === "unresolvedReason" && status === "CONFLICT" ? "Why the sources disagree" : META_LABELS[key]!;
    parts.push(leafMarkup(ctx, `${factPath}.${key}`, label, "text", value[key]));
  }
  return parts.join("");
}

function factMarkup(ctx: RenderContext, factPath: string, fact: string, label: string, spec: ValueSpec, value: unknown, unit: unknown, tail = ""): string {
  ctx.issues = 0;
  const status = isRecord(value) && typeof value.status === "string" ? value.status : "";
  const supported = ctx.states.includes(status);
  const origins = Object.fromEntries(ctx.states.map((state) => [state, ORIGIN_LABELS[state]!]));
  const origin = choiceMarkup(ctx, `${factPath}.status`, "Origin", status, origins);
  const body = supported
    ? stateMarkup(ctx, factPath, fact, spec, value as JsonRecord, unit)
    : repairNote(status === "" ? "No origin is recorded. Choose one to start." : "This origin is not supported here. Choose a supported origin.");
  const open = ctx.issues > 0 ? " open" : "";
  const summary = `${escapeHtml(label)} · ${escapeHtml(supported ? ORIGIN_LABELS[status]! : "Origin needed")}${ctx.issues > 0 ? " · needs attention" : ""}`;
  return `<details class="pf-fact" data-professional-fact="${escapeHtml(factPath)}" data-professional-status="${escapeHtml(status)}"${open}>` +
    `<summary>${summary}</summary><div class="pf-fact-body">${origin}${body}${tail}</div></details>`;
}

function stableIdMarkup(id: string): string {
  return `<details class="pf-id"><summary>Stable ID</summary><p><code>${escapeHtml(id)}</code> links this record to others. It is not evidence; change it in Advanced JSON.</p></details>`;
}

function pomRecord(ctx: RenderContext, definition: JsonRecord, disabled: string): string {
  const label = typeof definition.label === "string" && definition.label.trim() ? definition.label : "Unlabelled POM";
  const units = Object.fromEntries(TECH_PACK_POM_UNITS.map((unit) => [unit, unit]));
  return `<article class="pf-record t02-definition" data-t02-definition-id="${escapeHtml(ctx.recordId)}" data-professional-record-id="${escapeHtml(ctx.recordId)}">` +
    `<h5>${escapeHtml(label)}</h5>` +
    `<div class="pf-grid">${leafMarkup(ctx, "label", "Label", "text", definition.label)}${choiceMarkup(ctx, "unit", "Unit", definition.unit, units)}</div>` +
    Object.entries(POM_FACTS).map(([fact, spec]) => factMarkup(ctx, fact, fact, FACT_LABELS[fact]!, spec, definition[fact], definition.unit)).join("") +
    stableIdMarkup(ctx.recordId) +
    `<button type="button" data-t02-action="remove-definition" data-t02-pom-id="${escapeHtml(ctx.recordId)}"${disabled}>Remove definition</button></article>`;
}

function operationRecord(ctx: RenderContext, operation: JsonRecord, disabled: string): string {
  const nameField = isRecord(operation.name) ? operation.name : null;
  const nameValue = nameField && typeof nameField.value === "string" ? nameField.value.trim() : "";
  const name = nameValue || (nameField?.status === "UNRESOLVED"
    ? "Choose an origin to name this construction detail"
    : "Construction detail needs a name");
  const step = isRecord(operation.sequence) && typeof operation.sequence.value === "number" ? ` <span class="pf-step">· step ${operation.sequence.value}</span>` : "";
  const facts = Array.isArray(operation.facts) ? operation.facts : null;
  const factRows = facts === null
    ? repairNote("Construction facts have an unsupported shape. Repair them in Advanced JSON.")
    : facts.map((fact, at) => {
      const remove = button(ctx, `facts.${at}#remove`, "remove", "Remove fact", "");
      if (!isRecord(fact) || !FACT_IDS.has(String(fact.factId))) {
        return `<div class="pf-row">${repairNote(`Fact ${at + 1} is not a supported construction fact. Repair it in Advanced JSON or remove it.`)}${remove}</div>`;
      }
      const factId = String(fact.factId);
      return factMarkup(ctx, `facts.${at}.value`, factId, OPERATION_FACT_LABELS[factId]!, factSpec(factId), fact.value, null, remove);
    }).join("");
  const used = new Set((facts ?? []).map((fact) => isRecord(fact) ? fact.factId : null));
  const available = TECH_PACK_OPERATION_FACT_IDS.filter((factId) => !used.has(factId));
  const add = facts === null || available.length === 0 ? "" : `<details class="pf-add"><summary>Add construction fact</summary><div class="pf-actions">` +
    available.map((factId) => button(ctx, "facts#add", "add", `Add ${OPERATION_FACT_LABELS[factId]!.toLowerCase()}`, factId)).join("") + `</div></details>`;
  return `<article class="pf-record t03-operation" data-t03-operation-id="${escapeHtml(ctx.recordId)}" data-professional-record-id="${escapeHtml(ctx.recordId)}">` +
    `<h5>${escapeHtml(name)}${step}</h5>` +
    Object.entries(OPERATION_FIELDS).map(([field, spec]) => factMarkup(ctx, field, field, FACT_LABELS[field]!, spec, operation[field], null)).join("") +
    `<h6>Step details</h6>${factRows}${add}` +
    stableIdMarkup(ctx.recordId) +
    `<button type="button" data-t03-action="remove-operation" data-t03-operation-id="${escapeHtml(ctx.recordId)}"${disabled}>Remove operation</button></article>`;
}

/** Renders records from an already parsed draft value. */
export function renderProfessionalRecords(kind: ProfessionalKind, root: unknown, disabled = false,
  lineFieldAddon?: (path: string) => string): ProfessionalRender {
  const list = isRecord(root) ? root[listKey(kind)] : undefined;
  const noun = kind === "pom" ? "POM definition set" : "construction operation set";
  if (!Array.isArray(list)) {
    return { html: `<p class="pf-repair" role="alert" data-professional-repair="shape">The advanced JSON is not a ${noun}, so these fields are paused. Repair it in Advanced JSON or discard the draft.</p>`, repair: true };
  }
  const disabledSuffix = disabled ? " disabled" : "";
  const ids = list.map((record) => isRecord(record) && typeof record.id === "string" ? record.id : null);
  const counter = { next: 0 };
  const states = kind === "pom" ? POM_STATES : operationStates(root as JsonRecord);
  const recipeId = textOrEmpty((root as JsonRecord).recipeId);
  const html = list.map((record, at) => {
    const id = ids[at];
    if (id === null || ids.indexOf(id) !== ids.lastIndexOf(id)) {
      return `<article class="pf-record" data-professional-unsupported="${at}">${repairNote(`Record ${at + 1} needs a unique ID before it can be edited as fields. Repair it in Advanced JSON.`)}</article>`;
    }
    const ctx: RenderContext = { kind, recordId: id, disabled: disabledSuffix, states, recipeId, ids: counter, issues: 0, ...(lineFieldAddon ? { lineFieldAddon } : {}) };
    return kind === "pom" ? pomRecord(ctx, record as JsonRecord, disabledSuffix) : operationRecord(ctx, record as JsonRecord, disabledSuffix);
  }).join("");
  return { html, repair: false };
}

/** Renders the exact draft text; malformed JSON shows a repair route instead of substituting saved data. */
export function renderProfessionalDraft(kind: ProfessionalKind, json: string, disabled = false,
  lineFieldAddon?: (path: string) => string): ProfessionalRender {
  let root: unknown;
  try {
    root = JSON.parse(json);
  } catch {
    return {
      html: `<p class="pf-repair" role="alert" data-professional-repair="json">The advanced JSON cannot be read, so these fields are paused. Your text is kept exactly; repair it in Advanced JSON or discard the draft.</p>`,
      repair: true,
    };
  }
  return renderProfessionalRecords(kind, root, disabled, lineFieldAddon);
}

/** Number of records in a readable draft, or null when it cannot be read as a record list. */
export function professionalRecordCount(kind: ProfessionalKind, json: string): number | null {
  try {
    const root: unknown = JSON.parse(json);
    const list = isRecord(root) ? root[listKey(kind)] : undefined;
    return Array.isArray(list) ? list.length : null;
  } catch {
    return null;
  }
}
