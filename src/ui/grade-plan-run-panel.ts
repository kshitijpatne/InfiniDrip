import type { GradePlanRunEvaluation, GradePlanRunSize } from "./grade-plan-run";
import { getFieldDefinitions } from "./field-provenance";
import { GARMENTS } from "../drafting";
import { screenLabel } from "../guidance/wording";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

function raw(value: number | null): string {
  return value === null ? "—" : String(value);
}

/**
 * Every generated drafting input for one declared size, labelled from the
 * shared recipe/field definitions for the evaluation's recipeId. Measurement
 * rows carry their centimetre unit; design-option rows carry their declared
 * unit. Values fall back to their raw key only when the recipe has no shared
 * definition (an unknown recipe id), so nothing is buried or mislabelled.
 */
function sizeInputsMarkup(recipeId: string, size: GradePlanRunSize, starterEntryId?: string | null): string {
  if (size.measurements === null || size.options === null) {
    return "<p>Fix the problems listed for this size to see its values.</p>";
  }
  const definitions = getFieldDefinitions(recipeId, starterEntryId);
  const starterScopedOptionIds = new Set((GARMENTS.find((recipe) => recipe.name === recipeId)?.options ?? [])
    .filter((option) => option.appliesToStarterEntryId !== undefined
      && starterEntryId !== undefined && option.appliesToStarterEntryId !== starterEntryId)
    .map((option) => option.id));
  const measurements = size.measurements as unknown as Readonly<Record<string, number>>;
  const options = size.options as unknown as Readonly<Record<string, number>>;
  const knownMeasurements = new Set(
    definitions.filter((definition) => definition.inputKind === "measurement").map((definition) => definition.inputKey),
  );
  const knownOptions = new Set(
    definitions.filter((definition) => definition.inputKind === "option").map((definition) => definition.inputKey),
  );
  const rows = [
    ...definitions
      .filter((definition) => definition.inputKind === "measurement")
      .map((definition) => {
        const value = measurements[definition.inputKey];
        const shown = typeof value === "number" ? `${String(value)} ${definition.unit}` : raw(null);
        return `<tr><th scope="row">${escapeHtml(screenLabel(definition.label))}</th><td>Measurement</td><td>${escapeHtml(shown)}</td></tr>`;
      }),
    ...Object.entries(measurements)
      .filter(([key]) => !knownMeasurements.has(key))
      .map(([key, value]) =>
        `<tr><th scope="row">${escapeHtml(key)}</th><td>Measurement</td><td>${escapeHtml(String(value))}</td></tr>`),
    ...definitions
      .filter((definition) => definition.inputKind === "option")
      .map((definition) => {
        const value = options[definition.inputKey];
        const shown = typeof value === "number" ? `${String(value)} ${definition.unit}` : raw(null);
        return `<tr><th scope="row">${escapeHtml(screenLabel(definition.label))}</th><td>Design option</td><td>${escapeHtml(shown)}</td></tr>`;
      }),
    ...Object.entries(options)
      .filter(([key]) => !knownOptions.has(key) && !starterScopedOptionIds.has(key))
      .map(([key, value]) =>
        `<tr><th scope="row">${escapeHtml(key)}</th><td>Design option</td><td>${escapeHtml(String(value))}</td></tr>`),
  ];
  if (rows.length === 0) {
    return "<p>No values for this size yet.</p>";
  }
  return `<p class="grade-plan-scroll-hint">Scroll sideways to see every value.</p>` +
    `<div class="grade-plan-inputs-table-wrap" role="region" aria-label="Values for size ${escapeHtml(size.label)}" tabindex="0"><table><caption>${escapeHtml(size.label)} · values used to draw this size</caption>` +
    `<thead><tr><th scope="col">Input</th><th scope="col">Kind</th><th scope="col">Value</th></tr></thead>` +
    `<tbody>${rows.join("")}</tbody></table></div>`;
}

/** Read-only Check panel for output readiness and the exact unrounded POM comparison. */
export function gradePlanRunMarkup(
  evaluation: GradePlanRunEvaluation,
  outputBaseSaved = true,
  gradePlanExists = true,
  starterEntryId?: string | null,
): string {
  const headline = !gradePlanExists
    ? "Create and approve a size plan to make files for each size."
    : !outputBaseSaved
    ? "Save the style, then refresh, review and approve its size plan."
    : evaluation.wholeRunReady
    ? ""
    : "Fix the problems listed below before making files for these sizes.";
  const blockers = evaluation.sizes.length === 0
    ? evaluation.issues
    : [];
  const blockerMarkup = blockers.length
    ? `<ul class="grade-plan-run-blockers">${blockers.map((issue) => `<li>${escapeHtml(issue)}</li>`).join("")}</ul>`
    : "";
  const sizeMarkup = evaluation.sizes.map((size) => {
    const ready = outputBaseSaved && size.ready;
    const issues = size.issues.length
      ? `<ul>${size.issues.map((issue) => `<li>${escapeHtml(issue)}</li>`).join("")}</ul>`
      : `<p>No problems with this size's measurements.</p>`;
    const rows = size.poms.map((pom) => `<tr><th scope="row">${escapeHtml(screenLabel(pom.displayLabel ?? pom.label))}</th>` +
      (pom.exceptionReason
        ? `<td>Not applicable</td><td>—</td><td>—</td><td>${escapeHtml(pom.exceptionReason)}</td>`
        : `<td>${escapeHtml(raw(pom.expected))} ${escapeHtml(pom.unit)}</td>` +
          `<td>${escapeHtml(raw(pom.actual))} ${escapeHtml(pom.unit)}</td>` +
          `<td>${escapeHtml(raw(pom.difference))} ${escapeHtml(pom.unit)}</td>` +
          `<td>${pom.matches ? "Matches" : "Differs"}</td>`)
      + `</tr>`).join("");
    const table = rows
      ? `<p class="grade-plan-scroll-hint">Scroll sideways to see every measurement.</p>` +
        `<div class="grade-plan-pom-table-wrap" role="region" aria-label="Measurements for size ${escapeHtml(size.label)}" tabindex="0"><table><caption>${escapeHtml(size.label)} · planned and drawn, in cm</caption>` +
        `<thead><tr><th scope="col">Measurement</th><th scope="col">Planned</th><th scope="col">Drawn</th><th scope="col">Difference</th><th scope="col">Result or reason</th></tr></thead>` +
        `<tbody>${rows}</tbody></table></div>`
      : "<p>No measurements apply to this size.</p>";
    const status = ready ? "ready" : !outputBaseSaved ? "blocked — save the current style first" : "blocked";
    return `<details class="grade-plan-run-size"${ready ? "" : " open"}><summary>${escapeHtml(size.label)} — ${status}</summary>${issues}${sizeInputsMarkup(evaluation.recipeId, size, starterEntryId)}${table}</details>`;
  }).join("");
  return `<section class="grade-plan-run-review" aria-label="Size plan checks">` +
    `<h3>Your sizes</h3>${headline ? `<p>${headline}</p>` : ""}` +
    `${gradePlanExists && !outputBaseSaved ? '<p role="status">Save the style: some changes are not saved yet.</p>' : ""}` +
    `${blockerMarkup}${sizeMarkup}</section>`;
}
