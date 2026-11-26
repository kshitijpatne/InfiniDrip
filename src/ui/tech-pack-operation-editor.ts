/** Local T03 operation editor markup. Persistence and mutation stay in ProjectManager. */
import {
  TECH_PACK_OPERATION_MAX_RECORDS,
  TECH_PACK_OPERATION_RECIPE_IDS,
  emptyTechPackOperationRecordSetV2,
  type TechPackOperationRecordSet,
  type TechPackOperationRecipeId,
} from "./tech-pack-operation-records";
import type { TechPackOperationFinding, TechPackOperationValidation } from "./tech-pack-operation-validation";
import type { TechPackReferenceFinding, TechPackReferenceReconciliation } from "./tech-pack-operation-reconciliation";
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

const EMPTY_OPERATIONS = "<p data-t03-empty>No construction details are recorded. Add a step when you are ready to track it; required fields and source status stay visible.</p>";
const FINDING_LABELS: Readonly<Record<TechPackOperationFinding["status"], string>> = {
  ABSENT: "Not provided",
  UNRESOLVED: "Source unknown",
  CONFLICT: "Sources disagree",
  RECIPE_DEFAULT: "Recipe default",
  ESTIMATE: "Estimate",
  USER_DECISION: "Your decision",
  SOURCE_CONFIRMED: "Source confirmed",
};

function draftRows(source: string, disabled: boolean): ProfessionalRender {
  if (professionalRecordCount("operations", source) === 0) return { html: EMPTY_OPERATIONS, repair: false };
  return renderProfessionalDraft("operations", source, disabled);
}

function validationRows(validation: TechPackOperationValidation | null | undefined, error: string | null | undefined): string {
  if (error) return `<p class="t03-validation-error" role="alert">${escapeHtml(error)}</p>`;
  if (!validation) return "<p>Enter a valid operation record to see its validation summary.</p>";
  const statusOrder = ["ABSENT", "UNRESOLVED", "CONFLICT", "RECIPE_DEFAULT", "ESTIMATE", "USER_DECISION", "SOURCE_CONFIRMED"] as const;
  const counts = statusOrder.map((status) => `${FINDING_LABELS[status]} ${validation.counts[status]}`).join(" · ");
  if (validation.findings.length === 0) return `<p data-t03-validation-counts>${escapeHtml(counts)}</p>`;
  return `<p data-t03-validation-counts>${escapeHtml(counts)}</p>` +
    `<details class="t03-finding-details" data-t03-finding-details><summary>Review operation findings (${validation.findings.length})</summary>` +
    `<ul class="t03-validation-findings">` +
    validation.findings.map((finding) => `<li data-t03-finding="${finding.status}">` +
      `<strong>${escapeHtml(FINDING_LABELS[finding.status])}</strong> · ${escapeHtml(finding.path)}: ${escapeHtml(finding.message)} ` +
      `<span>Next: ${escapeHtml(finding.nextAction)}</span></li>`).join("") +
    `</ul></details>`;
}

export function renderTechPackOperationRows(data: TechPackOperationRecordSet, disabled = false): string {
  return data.operations.length === 0 ? EMPTY_OPERATIONS : renderProfessionalRecords("operations", data, disabled).html;
}

export function renderTechPackOperationValidation(
  validation: TechPackOperationValidation | null | undefined,
  error: string | null | undefined,
): string {
  return `<h5>Operation validation</h5>${validationRows(validation, error)}`;
}

function referenceFindingRows(findings: readonly TechPackReferenceFinding[]): string {
  if (findings.length === 0) return "<p data-t03-reference-clean>All recorded component and seam references match the current in-app pattern inventory.</p>";
  return `<ul class="t03-reference-findings">` + findings.map((item) =>
    `<li data-t03-reference-status="${escapeHtml(item.status)}" data-t03-reference-code="${escapeHtml(item.code)}">` +
    `<strong>${escapeHtml(item.status.replace(/_/g, " "))}</strong> · ${escapeHtml(item.path)}: ${escapeHtml(item.message)} ` +
    `<span>Next: ${escapeHtml(item.nextAction)}</span></li>`).join("") + `</ul>`;
}

function renderReferenceReconciliation(value: TechPackReferenceReconciliation | null | undefined): string {
  if (!value) return `<section class="t03-reference-reconciliation" aria-label="Construction pattern reference reconciliation">` +
    `<h5>Pattern reference reconciliation</h5><p>Open a saved style to derive the current in-app pattern inventory.</p></section>`;
  const { inventory } = value;
  const components = inventory.components.length === 0
    ? "<li>No pattern components are available.</li>"
    : inventory.components.map((component) => `<li data-t03-component-id="${escapeHtml(component.id)}">` +
      `<code>${escapeHtml(component.id || "(invalid ID)")}</code> · role <code>${escapeHtml(component.role)}</code>` +
      `${component.pieceName ? ` · ${escapeHtml(component.pieceName)}` : ""}${component.valid ? "" : " · invalid or colliding ID"}</li>`).join("");
  const seams = inventory.seams.length === 0
    ? "<li>No stitch declarations are available.</li>"
    : inventory.seams.map((seam) => `<li data-t03-seam-id="${escapeHtml(seam.id)}">` +
      `<code>${escapeHtml(seam.id || "(invalid ID)")}</code> · ${escapeHtml(seam.label || "unlabeled stitch")} · ${escapeHtml(seam.topology)}` +
      `${seam.valid ? "" : " · invalid or colliding topology/ID"}</li>`).join("");
  return `<section class="t03-reference-reconciliation" aria-label="Construction pattern reference reconciliation">` +
    `<h5>Pattern reference reconciliation</h5>` +
    `<h6>Reference findings</h6>${referenceFindingRows(value.findings)}` +
    `<details class="t03-reference-details" data-t03-reference-details><summary>Pattern reference details</summary>` +
    `<p>Read-only IDs derived from the current in-app pattern roles and stitch declarations. These IDs are not source or manufacturing data and do not establish sewability, physical fit, or production validity.</p>` +
    `<p>Construction component and seam references use the lowercase IDs shown here. Material-list component references match the pattern role key beside each component.</p>` +
    `<h6>Components · ${escapeHtml(inventory.recipeId)}</h6><ul class="t03-reference-components">${components}</ul>` +
    `<h6>Stitch declarations</h6><ul class="t03-reference-seams">${seams}</ul>` +
    `</details></section>`;
}

export function renderTechPackOperationEditor(model: TechPackOperationEditorModel): string {
  const data = emptyData(model.record);
  if (!data) return `<section class="t03-editor" aria-label="Construction"><h4>Construction</h4><p>Construction details are unavailable for this recipe.</p></section>`;
  const source = model.operationsJsonDraft ?? JSON.stringify(data, null, 2);
  const disabled = model.disabled === true ? " disabled" : "";
  const addDisabled = model.disabled || data.operations.length >= TECH_PACK_OPERATION_MAX_RECORDS ? " disabled" : "";
  const rows = draftRows(source, model.disabled === true);
  return `<section class="t03-editor" aria-label="Construction">` +
    `<h4>Construction</h4>` +
    `<p>Source-confirmed facts require a source reference; recipe defaults, estimates and your decisions stay labelled and are not source evidence.</p>` +
    `<div class="t03-editor-actions"><button type="button" data-t03-action="add-unresolved-operation"${addDisabled}>Add construction detail</button></div>` +
    `<div class="t03-operations">${rows.html}</div>` +
    `<section class="t03-validation" aria-label="Construction checks">${renderTechPackOperationValidation(model.validation, model.validationError)}</section>` +
    `${renderReferenceReconciliation(model.referenceReconciliation)}` +
    `<details class="pf-advanced" data-t03-advanced${rows.repair ? " open" : ""}><summary>Advanced: edit construction details as JSON</summary>` +
    `<label for="project-t03-operations">Construction details (strict JSON)</label>` +
    `<textarea id="project-t03-operations" data-t03-input="operations" rows="12" spellcheck="false" aria-describedby="project-t03-schema"${disabled}>${escapeHtml(source)}</textarea>` +
    `<p id="project-t03-schema">Each detail has an ID, name, step number, component IDs, seam IDs, and facts. Source-confirmed facts require a source; unresolved and conflicting facts stay marked. Recipe defaults require their recipe and location; estimates require a method and assumptions; your decisions require a reason.</p>` +
    `</details></section>`;
}
