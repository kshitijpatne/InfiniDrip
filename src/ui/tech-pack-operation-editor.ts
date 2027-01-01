/** Local T03 operation editor markup. Persistence and mutation stay in ProjectManager. */
import {
  TECH_PACK_OPERATION_MAX_RECORDS,
  TECH_PACK_OPERATION_RECIPE_IDS,
  emptyTechPackOperationRecordSetV2,
  type TechPackOperationRecordSet,
  type TechPackOperationRecipeId,
} from "./tech-pack-operation-records";
import type { TechPackOperationFinding, TechPackOperationValidation } from "./tech-pack-operation-validation";
import { pieceDisplayName, type TechPackReferenceFinding, type TechPackReferenceReconciliation } from "./tech-pack-operation-reconciliation";
import { plainPatternName } from "../edit/plain-names";
import type { TechPackRecord } from "./tech-pack-records";
import {
  professionalRecordCount,
  renderProfessionalDraft,
  renderProfessionalRecords,
  type ProfessionalRender,
} from "./professional-fields";

export interface TechPackOperationEditorModel {
  readonly record: TechPackRecord;
  readonly operationsJsonDraft?: string | null;
  readonly disabled?: boolean;
  readonly validation?: TechPackOperationValidation | null;
  readonly validationError?: string | null;
  readonly referenceReconciliation?: TechPackReferenceReconciliation | null;
  readonly referenceLinkContext?: { readonly styleId: string; readonly revisionId: string };
}

export type ConstructionReferenceField = "componentRefs" | "seamRefs";

export function constructionReferenceOptions(reconciliation: TechPackReferenceReconciliation | null | undefined,
  field: ConstructionReferenceField): readonly { readonly id: string; readonly label: string }[] {
  const inventory = reconciliation?.inventory;
  if (!inventory?.available) return [];
  const items = field === "componentRefs"
    ? inventory.components.map(({ id, pieceName, valid }) => ({ id, name: pieceName, valid }))
    : inventory.seams.map(({ id, label, valid }) => ({ id, name: label, valid }));
  const noun = field === "componentRefs" ? "Piece" : "Seam";
  return items.flatMap(({ id, name, valid }, index) =>
    valid && name.trim() ? [{ id, label: `${noun} ${index + 1}: ${name.trim()}` }] : []);
}

type ReferencePickerModel = Pick<TechPackOperationEditorModel, "referenceReconciliation" | "referenceLinkContext">;

function referencePickerSlot(model: ReferencePickerModel | undefined, disabled: boolean): ((path: string) => string) | undefined {
  if (!model?.referenceLinkContext) return undefined;
  const context = model.referenceLinkContext;
  const pieces = constructionReferenceOptions(model.referenceReconciliation, "componentRefs");
  const seams = constructionReferenceOptions(model.referenceReconciliation, "seamRefs");
  return (path) => {
    const piece = path === "componentRefs.value";
    const field = piece ? "componentRefs" : "seamRefs";
    const options = piece ? pieces : seams;
    const noun = piece ? "piece" : "seam";
    if ((!piece && path !== "seamRefs.value") || options.length === 0) return "";
    const items = options.map(({ id, label }) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join("");
    return `<div data-t03-reference-picker="${field}" data-t03-reference-style="${escapeHtml(context.styleId)}" data-t03-reference-revision="${escapeHtml(context.revisionId)}">` +
      `<label>Pattern ${noun}<select data-t03-reference-select${disabled ? " disabled" : ""}>` +
      `<option value="">Choose a ${noun}</option>${items}</select></label>` +
      `<button type="button" data-t03-reference-add disabled>Add ${noun}</button></div>`;
  };
}

const RECIPE_IDS = new Set<string>(TECH_PACK_OPERATION_RECIPE_IDS);

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

function emptyData(record: TechPackRecord): TechPackOperationRecordSet | null {
  if (!RECIPE_IDS.has(record.recipeId)) return null;
  return record.operationData ?? emptyTechPackOperationRecordSetV2(record.recipeId as TechPackOperationRecipeId);
}

const EMPTY_OPERATIONS = "<p data-t03-empty>No construction details yet. Add a step when you are ready.</p>";
const FINDING_LABELS: Readonly<Record<TechPackOperationFinding["status"], string>> = {
  ABSENT: "Not provided",
  UNRESOLVED: "Source unknown",
  CONFLICT: "Sources disagree",
  RECIPE_DEFAULT: "Recipe default",
  ESTIMATE: "Estimate",
  USER_DECISION: "Your decision",
  SOURCE_CONFIRMED: "Source confirmed",
};

function draftRows(source: string, disabled: boolean, picker: ReferencePickerModel): ProfessionalRender {
  if (professionalRecordCount("operations", source) === 0) return { html: EMPTY_OPERATIONS, repair: false };
  return renderProfessionalDraft("operations", source, disabled, referencePickerSlot(picker, disabled));
}

/** Where a finding points, in the words of the screens that hold it: the step, material row, piece or seam, never
 * the stable dotted path that the saved data and exchange files keep. An unknown path is shown as it is. */
function findingWhere(path: string, record: TechPackRecord | null, data: TechPackOperationRecordSet | null | undefined,
  inventory: TechPackReferenceReconciliation["inventory"] | null): string {
  const parts = path.split(".");
  const [area, key, field, index] = parts;
  if (area === "operations" && key && field) {
    const operation = data?.operations.find((item) => item.id === key);
    const number = operation?.sequence.value != null ? `Step ${operation.sequence.value}` : "Construction step";
    const name = operation?.name.value ? ` "${operation.name.value}"` : "";
    const what = field === "componentRefs" ? "pattern pieces" : field === "seamRefs" ? "seams"
      : field === "facts" ? plainPatternName(index ?? "details") : field === "sequence" ? "step number" : plainPatternName(field);
    const position = (field === "componentRefs" || field === "seamRefs") && index !== undefined && /^\d+$/.test(index)
      ? ` (${field === "componentRefs" ? "piece" : "seam"} ${Number(index) + 1})` : "";
    return `${number}${name} · ${what}${position}`;
  }
  if (area === "bomRows" && key) {
    const row = record?.bomRows.findIndex((item) => item.id === key) ?? -1;
    return `${row >= 0 ? `Material row ${row + 1}` : "Material row"} · pattern piece`;
  }
  if (area === "pattern" && key === "components" && field) {
    const component = inventory?.components.find((item) => item.role === field);
    return `Pattern piece "${component ? pieceDisplayName(component) : plainPatternName(field)}"`;
  }
  if (area === "pattern" && key === "seams" && field !== undefined && /^\d+$/.test(field)) {
    const seam = inventory?.seams[Number(field)];
    return `Seam "${seam?.label || "without a name"}"`;
  }
  if (path === "pattern") return "Pattern";
  if (path === "operations") return "Construction details";
  if (path === "recipeId" || path === "operationData.recipeId") return "Garment";
  return path;
}

function validationRows(validation: TechPackOperationValidation | null | undefined, error: string | null | undefined,
  where: (finding: TechPackOperationFinding) => string = (finding) => finding.path): string {
  if (error) return `<p class="t03-validation-error" role="alert">${escapeHtml(error)}</p>`;
  if (!validation) return "<p>Enter a complete construction detail to see its checks.</p>";
  const statusOrder = ["ABSENT", "UNRESOLVED", "CONFLICT", "RECIPE_DEFAULT", "ESTIMATE", "USER_DECISION", "SOURCE_CONFIRMED"] as const;
  const counts = statusOrder.map((status) => `${FINDING_LABELS[status]} ${validation.counts[status]}`).join(" · ");
  if (validation.findings.length === 0) return `<p data-t03-validation-counts>${escapeHtml(counts)}</p>`;
  return `<p data-t03-validation-counts>${escapeHtml(counts)}</p>` +
    `<details class="t03-finding-details" data-t03-finding-details><summary>Review construction notes (${validation.findings.length})</summary>` +
    `<ul class="t03-validation-findings">` +
    validation.findings.map((finding) => `<li data-t03-finding="${finding.status}">` +
      `<strong>${escapeHtml(FINDING_LABELS[finding.status])}</strong> · ${escapeHtml(where(finding))}: ${escapeHtml(finding.message)} ` +
      `<span>Next: ${escapeHtml(finding.nextAction)}</span></li>`).join("") +
    `</ul></details>`;
}

export function renderTechPackOperationRows(data: TechPackOperationRecordSet, disabled = false, picker?: ReferencePickerModel): string {
  return data.operations.length === 0 ? EMPTY_OPERATIONS
    : renderProfessionalRecords("operations", data, disabled, referencePickerSlot(picker, disabled)).html;
}

export function renderTechPackOperationValidation(
  validation: TechPackOperationValidation | null | undefined,
  error: string | null | undefined,
  data?: TechPackOperationRecordSet | null,
  record: TechPackRecord | null = null,
): string {
  return `<h5>Construction checks</h5>${validationRows(validation, error, (finding) => findingWhere(
    finding.operationId === null ? finding.path : `operations.${finding.operationId}.${finding.path}`, record, data, null))}`;
}

function referenceFindingRows(findings: readonly TechPackReferenceFinding[], where: (path: string) => string): string {
  if (findings.length === 0) return "<p data-t03-reference-clean>Pattern piece and seam references match this pattern.</p>";
  return `<ul class="t03-reference-findings">` + findings.map((item) =>
    `<li data-t03-reference-status="${escapeHtml(item.status)}" data-t03-reference-code="${escapeHtml(item.code)}" data-t03-reference-path="${escapeHtml(item.path)}">` +
    `<strong>${escapeHtml(item.status.replace(/_/g, " "))}</strong> · ${escapeHtml(where(item.path))}: ${escapeHtml(item.message)} ` +
    `<span>Next: ${escapeHtml(item.nextAction)}</span></li>`).join("") + `</ul>`;
}

function renderReferenceReconciliation(value: TechPackReferenceReconciliation | null | undefined,
  where: (path: string) => string): string {
  if (!value) return `<section class="t03-reference-reconciliation" aria-label="Pattern pieces and seams">` +
    `<h5>Pattern pieces and seams</h5><p>Open a saved style to list its pattern pieces and seams.</p></section>`;
  const { inventory } = value;
  const components = inventory.components.length === 0
    ? "<li>No pattern pieces to list.</li>"
    : inventory.components.map((component) => `<li data-t03-component-id="${escapeHtml(component.id)}">` +
      `<code>${escapeHtml(component.id || "(invalid ID)")}</code> · role <code>${escapeHtml(component.role)}</code>` +
      `${component.pieceName ? ` · ${escapeHtml(component.pieceName)}` : ""}${component.valid ? "" : " · invalid or colliding ID"}</li>`).join("");
  const seams = inventory.seams.length === 0
    ? "<li>No seams to list.</li>"
    : inventory.seams.map((seam) => `<li data-t03-seam-id="${escapeHtml(seam.id)}">` +
      `<code>${escapeHtml(seam.id || "(invalid ID)")}</code> · ${escapeHtml(seam.label || "unlabeled stitch")} · ${escapeHtml(seam.topology)}` +
      `${seam.valid ? "" : " · invalid or colliding topology/ID"}</li>`).join("");
  return `<section class="t03-reference-reconciliation" aria-label="Pattern pieces and seams">` +
    `<h5>Pattern pieces and seams</h5>` +
    `<h6>Reference findings</h6>${referenceFindingRows(value.findings, where)}` +
    `<details class="t03-reference-details" data-t03-reference-details><summary>Piece and seam IDs</summary>` +
    `<p>Use the lowercase IDs shown here in construction details. Material rows use the piece key beside each piece.</p>` +
    `<h6>Components · ${escapeHtml(inventory.recipeId)}</h6><ul class="t03-reference-components">${components}</ul>` +
    `<h6>Seams</h6><ul class="t03-reference-seams">${seams}</ul>` +
    `</details></section>`;
}

export function renderTechPackOperationEditor(model: TechPackOperationEditorModel): string {
  const data = emptyData(model.record);
  if (!data) return `<section class="t03-editor" aria-label="Construction"><h4>Construction</h4><p>This garment has no construction details.</p></section>`;
  const source = model.operationsJsonDraft ?? JSON.stringify(data, null, 2);
  const disabled = model.disabled === true ? " disabled" : "";
  const addDisabled = model.disabled || data.operations.length >= TECH_PACK_OPERATION_MAX_RECORDS ? " disabled" : "";
  const rows = draftRows(source, model.disabled === true, model);
  return `<section class="t03-editor" aria-label="Construction">` +
    `<h4>Construction</h4>` +
    `<p>A value confirmed by a source needs that source. Other values stay labelled by where they came from.</p>` +
    `<div class="t03-editor-actions"><button type="button" data-t03-action="add-unresolved-operation"${addDisabled}>Add construction detail</button></div>` +
    `<div class="t03-operations">${rows.html}</div>` +
    `<section class="t03-validation" aria-label="Construction checks">${renderTechPackOperationValidation(model.validation, model.validationError, data, model.record)}</section>` +
    `${renderReferenceReconciliation(model.referenceReconciliation, (path) => findingWhere(path, model.record, data, model.referenceReconciliation?.inventory ?? null))}` +
    `<details class="pf-advanced" data-t03-advanced${rows.repair ? " open" : ""}><summary>Advanced: edit construction details as JSON</summary>` +
    `<label for="project-t03-operations">Construction details (strict JSON)</label>` +
    `<textarea id="project-t03-operations" data-t03-input="operations" rows="12" spellcheck="false" aria-describedby="project-t03-schema"${disabled}>${escapeHtml(source)}</textarea>` +
    `<p id="project-t03-schema">Each detail has an ID, name, step number, piece IDs, seam IDs and values. A value confirmed by a source needs that source. A garment default needs its garment and place, an estimate needs its method and assumptions, and your own decision needs a reason.</p>` +
    `</details></section>`;
}
