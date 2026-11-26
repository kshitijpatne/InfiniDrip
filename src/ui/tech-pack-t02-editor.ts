/** Local editable T02 POM definition and sample/QA flow; rendering only. */
import {
  TECH_PACK_POM_RECIPE_IDS,
  type TechPackPomRecipeId,
  type TechPackPomUnit,
} from "./tech-pack-pom-records";
import {
  emptyTechPackPomRecordSet,
  type TechPackPomRecordSet,
  type TechPackPomSampleQaRound,
} from "./tech-pack-sample-qa-records";
import type { TechPackRecord } from "./tech-pack-records";
import type { TechPackT02Finding, TechPackT02Validation } from "./tech-pack-t02-validation";
import { professionalRecordCount, renderProfessionalDraft, type ProfessionalRender } from "./professional-fields";

export interface TechPackT02RevisionOption {
  readonly revisionId: string;
  readonly revisionNumber: number;
}

export interface TechPackT02EditorModel {
  readonly record: TechPackRecord;
  readonly revisions: readonly TechPackT02RevisionOption[];
  readonly definitionsJsonDraft?: string | null;
  readonly disabled?: boolean;
  readonly validation?: TechPackT02Validation | null;
  readonly validationError?: string | null;
}

const RECIPE_IDS = new Set<string>(TECH_PACK_POM_RECIPE_IDS);
const UNITS: readonly TechPackPomUnit[] = ["cm", "mm", "in"];

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]!);
}

function valueText(value: number | null): string {
  return value === null ? "" : String(value);
}

function unavailableData(recipeId: string): TechPackPomRecordSet | null {
  if (!RECIPE_IDS.has(recipeId)) return null;
  return emptyTechPackPomRecordSet(recipeId as TechPackPomRecipeId);
}

/** Structured rows render the current draft text, not a parallel saved record. */
function definitionRows(definitionJson: string, disabled: boolean): ProfessionalRender {
  if (professionalRecordCount("pom", definitionJson) === 0) {
    return { html: `<p data-t02-empty="definitions">No measurement definitions are recorded. Add one with a unit. Source details are unverified until recorded.</p>`, repair: false };
  }
  return renderProfessionalDraft("pom", definitionJson, disabled);
}

function readingMarkup(round: TechPackPomSampleQaRound, data: TechPackPomRecordSet, disabled: string): string {
  const definitions = new Map(data.definitions.definitions.map((definition) => [definition.id, definition]));
  if (round.readings.length === 0) return `<p data-t02-empty-readings="${escapeHtml(round.id)}">No actual readings recorded. Predicted values remain separate.</p>`;
  return round.readings.map((reading) => {
    const definition = definitions.get(reading.pomDefinitionId);
    const heading = definition ? `${definition.label} (${definition.unit})` : `Missing POM ${reading.pomDefinitionId}`;
    const base = `data-t02-input="reading" data-t02-round-id="${escapeHtml(round.id)}" data-t02-pom-id="${escapeHtml(reading.pomDefinitionId)}"`;
    const unresolved = reading.status === "UNRESOLVED";
    return `<article class="t02-reading" data-t02-reading="${escapeHtml(reading.pomDefinitionId)}">` +
      `<h6>${escapeHtml(heading)}</h6>` +
      `<p data-t02-reading-status="${reading.status}">${unresolved ? "Actual reading unresolved" : "Recorded sample actual"}</p>` +
      (unresolved
        ? `<label>Reason<input type="text" ${base} data-t02-property="unresolvedReason" maxlength="512" value="${escapeHtml(reading.unresolvedReason ?? "")}"${disabled}></label>` +
          `<label>Next action<input type="text" ${base} data-t02-property="nextAction" maxlength="512" value="${escapeHtml(reading.nextAction ?? "")}"${disabled}></label>`
        : `<label>Actual measurement<input type="number" step="any" ${base} data-t02-property="actualValue" value="${escapeHtml(valueText(reading.actualValue))}"${disabled}></label>` +
          `<label>Measurement method<input type="text" ${base} data-t02-property="method" maxlength="512" value="${escapeHtml(reading.method ?? "")}"${disabled}></label>` +
          `<label>Evidence references (one per line)<textarea ${base} data-t02-property="evidenceRefs" rows="2"${disabled}>${escapeHtml(reading.evidenceRefs.join("\n"))}</textarea></label>` ) +
      `<button type="button" data-t02-action="remove-reading" data-t02-round-id="${escapeHtml(round.id)}" data-t02-pom-id="${escapeHtml(reading.pomDefinitionId)}"${disabled}>Remove reading</button>` +
      `</article>`;
  }).join("");
}

function observationMarkup(round: TechPackPomSampleQaRound, disabled: string): string {
  if (round.qaObservations.length === 0) return `<p data-t02-empty-qa="${escapeHtml(round.id)}">No QA observations recorded. This does not imply a pass.</p>`;
  return round.qaObservations.map((observation) => {
    const base = `data-t02-input="observation" data-t02-round-id="${escapeHtml(round.id)}" data-t02-observation-id="${escapeHtml(observation.id)}"`;
    return `<article class="t02-observation" data-t02-observation="${escapeHtml(observation.id)}">` +
      `<label>Observation status<select ${base} data-t02-property="status"${disabled}>` +
      `<option value="OBSERVED"${observation.status === "OBSERVED" ? " selected" : ""}>Observed</option>` +
      `<option value="UNRESOLVED"${observation.status === "UNRESOLVED" ? " selected" : ""}>Unresolved</option></select></label>` +
      `<label>Note or unresolved reason<textarea ${base} data-t02-property="note" rows="2" maxlength="512"${disabled}>${escapeHtml(observation.note)}</textarea></label>` +
      `<label>Next action<input type="text" ${base} data-t02-property="nextAction" maxlength="512" value="${escapeHtml(observation.nextAction ?? "")}"${disabled}></label>` +
      `<button type="button" data-t02-action="remove-observation" data-t02-round-id="${escapeHtml(round.id)}" data-t02-observation-id="${escapeHtml(observation.id)}"${disabled}>Remove observation</button>` +
      `</article>`;
  }).join("");
}

function roundMarkup(round: TechPackPomSampleQaRound, data: TechPackPomRecordSet, disabled: string): string {
  const base = `data-t02-input="round" data-t02-round-id="${escapeHtml(round.id)}"`;
  const definitions = data.definitions.definitions;
  const recordedActualIds = new Set(round.readings.map((reading) => reading.pomDefinitionId));
  const availableOptions = definitions.filter((definition) => !recordedActualIds.has(definition.id));
  const options = availableOptions.map((definition) =>
    `<option value="${escapeHtml(definition.id)}">${escapeHtml(definition.label)} (${escapeHtml(definition.unit)})</option>`).join("");
  return `<article class="t02-round" data-t02-round="${escapeHtml(round.id)}">` +
    `<h5>${escapeHtml(round.sampleLabel)} — ${escapeHtml(round.sampleSizeId)}</h5>` +
    `<p data-t02-target-revision="${escapeHtml(round.targetRevisionId)}">Bound to immutable style revision r${round.targetRevisionNumber} (${escapeHtml(round.targetRevisionId)}). Editing this round will not retarget it.</p>` +
    `<p>Recorded ${escapeHtml(round.recordedAt)} by ${escapeHtml(round.recordedBy)}. Actual readings are stored separately from pattern predictions.</p>` +
    `<label>Sample label<input type="text" ${base} data-t02-property="sampleLabel" maxlength="160" value="${escapeHtml(round.sampleLabel)}"${disabled}></label>` +
    `<label>Sample size ID<input type="text" ${base} data-t02-property="sampleSizeId" maxlength="120" value="${escapeHtml(round.sampleSizeId)}"${disabled}></label>` +
    `<label>Recorded by<input type="text" ${base} data-t02-property="recordedBy" maxlength="160" value="${escapeHtml(round.recordedBy)}"${disabled}></label>` +
    `<h6>Actual POM readings</h6>${readingMarkup(round, data, disabled)}` +
    `${availableOptions.length === 0 ? `<p>No unrecorded POM definition is available for this round.</p>` :
      `<div class="t02-add-reading"><label>POM<select data-t02-new-reading-pom="${escapeHtml(round.id)}"${disabled}><option value="">Choose a POM definition</option>${options}</select></label>` +
      `<label>Actual value<input type="number" step="any" data-t02-new-reading-value="${escapeHtml(round.id)}"${disabled}></label>` +
      `<label>Measurement method<input type="text" data-t02-new-reading-method="${escapeHtml(round.id)}" maxlength="512"${disabled}></label>` +
      `<label>Evidence references (one per line)<textarea data-t02-new-reading-evidence="${escapeHtml(round.id)}" rows="2"${disabled}></textarea></label>` +
      `<button type="button" data-t02-action="add-measured-reading" data-t02-round-id="${escapeHtml(round.id)}"${disabled}>Add actual reading</button></div>`}` +
    `${availableOptions.length === 0 ? "" : `<div class="t02-add-unresolved-reading"><label>POM<select data-t02-new-unresolved-pom="${escapeHtml(round.id)}"${disabled}><option value="">Choose a POM definition</option>${options}</select></label>` +
      `<label>Reason<input type="text" data-t02-new-unresolved-reason="${escapeHtml(round.id)}" maxlength="512"${disabled}></label>` +
      `<label>Next action<input type="text" data-t02-new-unresolved-action="${escapeHtml(round.id)}" maxlength="512"${disabled}></label>` +
      `<button type="button" data-t02-action="add-unresolved-reading" data-t02-round-id="${escapeHtml(round.id)}"${disabled}>Record unresolved reading</button></div>`}` +
    `<h6>QA observations</h6>${observationMarkup(round, disabled)}` +
    `<div class="t02-add-observation"><label>Status<select data-t02-new-observation-status="${escapeHtml(round.id)}"${disabled}><option value="">Choose status</option><option value="OBSERVED">Observed</option><option value="UNRESOLVED">Unresolved</option></select></label>` +
    `<label>Observation or unresolved reason<textarea data-t02-new-observation-note="${escapeHtml(round.id)}" rows="2" maxlength="512"${disabled}></textarea></label>` +
    `<label>Next action<input type="text" data-t02-new-observation-action="${escapeHtml(round.id)}" maxlength="512"${disabled}></label>` +
    `<button type="button" data-t02-action="add-observation" data-t02-round-id="${escapeHtml(round.id)}"${disabled}>Add QA observation</button></div>` +
    `<button type="button" data-t02-action="remove-round" data-t02-round-id="${escapeHtml(round.id)}"${disabled}>Remove sample/QA round</button></article>`;
}

function countText(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function findingMarkup(finding: TechPackT02Finding): string {
  const status = finding.status === "UNRESOLVED" ? "Source not recorded"
    : finding.status === "CONFLICT" ? "Sources disagree" : "Needs correction";
  const callout = finding.calloutLabel === null ? "" : `${escapeHtml(finding.calloutLabel)} · `;
  return `<li data-t02-finding-status="${finding.status}"><strong>${callout}${escapeHtml(finding.field)} — ${status}</strong>` +
    `<p>${escapeHtml(finding.message)}</p><p><strong>Next action:</strong> ${escapeHtml(finding.nextAction)}</p></li>`;
}

function validationMarkup(validation: TechPackT02Validation | null | undefined, error: string | null | undefined): string {
  if (error) {
    return `<section class="t02-validation" aria-label="Callout and size-run checks">` +
      `<h4>Callout and size-run checks</h4>` +
      `<p role="alert">Checks are paused because the edited POM definitions are invalid: ${escapeHtml(error)}</p></section>`;
  }
  if (!validation) {
    return `<section class="t02-validation" aria-label="Callout and size-run checks">` +
      `<h4>Callout and size-run checks</h4><p>Checks are unavailable for this recipe record.</p></section>`;
  }
  const callouts = validation.callouts.map((callout) =>
    `<li data-t02-callout-ready="${callout.ready}"><strong>${escapeHtml(callout.label)}</strong> — ` +
    `${callout.ready ? "Source recorded" : "Needs source or size-run action"}` +
    `${callout.definitionId === null ? "" : ` · Measurement ID ${escapeHtml(callout.definitionId)}`}</li>`).join("");
  const findings = validation.findings.length === 0
    ? ""
    : `<ul class="t02-findings">${validation.findings.map(findingMarkup).join("")}</ul>`;
  const clean = validation.findings.length === 0
    ? `<p data-t02-findings-clean>All represented measurement sources and size-run checks pass. This is digital record consistency only.</p>`
    : "";
  const detailCounts = `${countText(validation.callouts.length, "callout")}, ` +
    `${validation.findings.length === 0 ? "no findings" : countText(validation.findings.length, "finding")}`;
  const predictionHeaders = validation.sizeIds.map((sizeId) => `<th scope="col">${escapeHtml(sizeId)}</th>`).join("");
  const predictions = validation.predictions.map((prediction) =>
    `<tr><th scope="row">${escapeHtml(prediction.label)}</th>${prediction.values.map(({ value }) =>
      `<td>${value === null ? "Unavailable" : `${value.toFixed(1)} cm`}</td>`).join("")}</tr>`).join("");
  const status = validation.ready
    ? "Measurement record checks pass. Physical fit and production acceptance are not established."
    : `${validation.completeCalloutCount}/${validation.callouts.length} callouts have complete sources; size run ${validation.sizeRunReady ? "consistent" : "needs action"}.`;
  return `<section class="t02-validation" aria-label="Callout and size-run checks" data-t02-validation="${validation.ready ? "READY" : "NEEDS_ACTION"}">` +
    `<h4>Callout and size-run checks</h4>` +
    `<p data-t02-validation-summary>${escapeHtml(status)}</p>` +
    `<p>Recipe size run: ${escapeHtml(validation.sizeIds.join(", ")) || "No sizes declared"}. ` +
    `Base size: ${escapeHtml(validation.baseSizeId ?? "not provided")}. Callout labels must match exactly; size IDs are never adjusted automatically.</p>` +
    clean +
    `<details class="t02-check-details" data-t02-check-details><summary>Review callout checks and predictions (${detailCounts})</summary>` +
    `<ul class="t02-callout-list">${callouts || `<li>No recipe measurement callouts are declared.</li>`}</ul>` +
    findings +
    `<section class="t02-predictions" aria-label="Pattern predictions by size">` +
    `<h5>Pattern predictions by size</h5>` +
    `<p>Calculated from the current saved design and recipe grade steps, in cm. These predictions are separate from sample actuals and are not source-confirmed production measurements.</p>` +
    `${predictions.length === 0 ? `<p>No predicted measurement values are available.</p>` :
      `<div class="t02-prediction-table"><table><thead><tr><th scope="col">Measurement</th>${predictionHeaders}</tr></thead>` +
      `<tbody>${predictions}</tbody></table></div>`}` +
    `</section></details></section>`;
}

export function renderTechPackT02Editor(model: TechPackT02EditorModel): string {
  const { record } = model;
  const data = record.pomData ?? unavailableData(record.recipeId);
  if (!data) return `<section class="t02-editor" data-t02-editor="true"><h3>Measurements (POM)</h3><p>Measurements are unavailable for this recipe.</p></section>`;
  const disabled = model.disabled === true ? " disabled" : "";
  const revisions = [...model.revisions].sort((left, right) => left.revisionNumber - right.revisionNumber);
  const definitionJson = model.definitionsJsonDraft ?? JSON.stringify(data.definitions, null, 2);
  const revisionOptions = revisions.map((revision) =>
    `<option value="${escapeHtml(revision.revisionId)}" data-t02-revision-number="${revision.revisionNumber}">Revision r${revision.revisionNumber} — ${escapeHtml(revision.revisionId)}</option>`).join("");
  const newRoundDisabled = disabled || revisions.length === 0 ? " disabled" : "";
  const rows = definitionRows(definitionJson, model.disabled === true);
  return `<section class="t02-editor" data-t02-editor="true" aria-labelledby="t02-editor-title">` +
    `<h3 id="t02-editor-title">Measurements (POM)</h3>` +
    `<p>Sample actuals and QA notes are tied to the selected immutable style revision; predicted pattern values stay separate.</p>` +
    `<section class="t02-definitions" aria-label="Measurement definitions">` +
    `<h4>Measurement definitions</h4>${rows.html}` +
    `<div class="t02-add-definition"><label>Measurement ID<input type="text" data-t02-new-pom-id maxlength="120" aria-describedby="project-t02-pom-id-help"${disabled}></label>` +
    `<p class="t02-field-help" id="project-t02-pom-id-help">Use a unique lowercase ID starting with a letter; use letters, numbers, periods, or hyphens.</p>` +
    `<p class="t02-add-error" id="project-t02-pom-id-error" role="alert" hidden></p>` +
    `<label>Measurement name<input type="text" data-t02-new-pom-label maxlength="160" aria-describedby="project-t02-pom-label-error"${disabled}></label>` +
    `<p class="t02-add-error" id="project-t02-pom-label-error" role="alert" hidden></p>` +
    `<label>Unit<select data-t02-new-pom-unit aria-describedby="project-t02-pom-unit-error"${disabled}><option value="">Choose a unit</option>${UNITS.map((unit) => `<option value="${unit}">${unit}</option>`).join("")}</select></label>` +
    `<p class="t02-add-error" id="project-t02-pom-unit-error" role="alert" hidden></p>` +
    `<button type="button" data-t02-action="add-definition"${disabled}>Add measurement definition</button></div>` +
    `<details class="pf-advanced" data-t02-advanced${rows.repair ? " open" : ""}><summary>Advanced: edit definitions as JSON</summary>` +
    `<label>Definition source records (JSON)<textarea data-t02-input="definitions" rows="14" spellcheck="false"${disabled}>${escapeHtml(definitionJson)}</textarea></label>` +
    `<p>For import or bulk edits. The same strict checks apply; nothing is inferred.</p></details>` +
    `</section>` +
    `${validationMarkup(model.validation, model.validationError)}` +
    `<section class="t02-sample-rounds" aria-label="Sample and QA rounds">` +
    `<h4>Sample and QA rounds</h4>` +
    `${revisions.length === 0 ? `<p>No immutable style revision is available. Save the design before creating a revision-bound round.</p>` : ""}` +
    `<div class="t02-add-round"><label>Target style revision<select data-t02-new-round-revision${newRoundDisabled}><option value="">Choose a revision</option>${revisionOptions}</select></label>` +
    `<label>Sample label<input type="text" data-t02-new-round-label maxlength="160"${newRoundDisabled}></label>` +
    `<label>Sample size ID<input type="text" data-t02-new-round-size maxlength="120"${newRoundDisabled}></label>` +
    `<label>Recorded by<input type="text" data-t02-new-round-recorder maxlength="160"${newRoundDisabled}></label>` +
    `<button type="button" data-t02-action="add-round"${newRoundDisabled}>Create revision-bound sample/QA round</button></div>` +
    `${data.sampleQaRounds.length === 0 ? `<p data-t02-empty="sampleQaRounds">No sample/QA rounds recorded. No fit or QA outcome is implied.</p>` : data.sampleQaRounds.map((round) => roundMarkup(round, data, disabled)).join("")}` +
    `</section></section>`;
}
