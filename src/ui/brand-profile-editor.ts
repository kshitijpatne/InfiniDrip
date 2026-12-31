import type { BrandProfileColor, BrandProfileRecord, BrandProfileRule } from "./brand-profile-records";

export interface BrandProfileAssignmentChoice {
  readonly id: string;
  readonly label: string;
  readonly fieldId: string;
  readonly color: string | null;
}

export interface BrandProfileEditorModel {
  readonly profile: BrandProfileRecord;
  readonly savedColors: readonly BrandProfileColor[];
  readonly assignments: readonly BrandProfileAssignmentChoice[];
  readonly missingArtworkIds: readonly string[] | null;
  readonly stagedArtworkNames: readonly string[];
  readonly selectedColorId: string;
  readonly selectedAssignmentId: string;
  readonly validationError: string | null;
  readonly applyBlockedReason: string | null;
  readonly artworkAvailable: boolean;
  readonly disabled: boolean;
  readonly dirty: boolean;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[character]!);
}

export const BRAND_PROFILE_HEX_ERROR_MESSAGE = "Enter a six-digit hex color, such as #2A4B6C.";

export function brandProfileColorHexErrorIndex(validationError: string | null): number | null {
  const match = /^brandProfile\.colors\[(\d+)\]\.hex:/.exec(validationError ?? "");
  return match ? Number(match[1]) : null;
}

function colorRow(color: BrandProfileColor, index: number, disabled: boolean, hexErrorIndex: number | null): string {
  const invalid = index === hexErrorIndex;
  const errorId = `brand-profile-color-${color.id}-hex-error`;
  const errorText = invalid ? BRAND_PROFILE_HEX_ERROR_MESSAGE : "";
  return `<li class="brand-profile-color" data-brand-profile-color-row="${escapeHtml(color.id)}">` +
    `<label>Color name<input type="text" maxlength="80" data-brand-profile-color-id="${escapeHtml(color.id)}" data-brand-profile-color-field="name" value="${escapeHtml(color.name)}"${disabled ? " disabled" : ""}></label>` +
    `<label>Hex color<input type="text" maxlength="7" pattern="#[0-9A-Fa-f]{6}" aria-label="${escapeHtml(color.name)} hex color" data-brand-profile-color-id="${escapeHtml(color.id)}" data-brand-profile-color-field="hex" value="${escapeHtml(color.hex)}"${invalid ? ` aria-invalid="true" aria-describedby="${escapeHtml(errorId)}"` : ""}${disabled ? " disabled" : ""}><span id="${escapeHtml(errorId)}" data-brand-profile-color-error="${escapeHtml(color.id)}" role="alert"${invalid ? "" : " hidden"}>${escapeHtml(errorText)}</span></label>` +
    `<button type="button" data-brand-profile-action="remove-color" data-color-id="${escapeHtml(color.id)}"${disabled ? " disabled" : ""}>Remove color</button>` +
    `</li>`;
}

const RULE_SCOPES: readonly (readonly [BrandProfileRule["scope"], string])[] = [
  ["design", "Design"], ["materials", "Materials"], ["supplier", "Supplier"],
];
const RULE_KINDS: readonly (readonly [BrandProfileRule["kind"], string])[] = [
  ["preference", "Preference"], ["block", "Block"], ["supplier-constraint", "Supplier constraint"],
];

function ruleRow(rule: BrandProfileRule, disabled: boolean): string {
  return `<li class="brand-profile-rule" data-brand-profile-rule-row="${escapeHtml(rule.id)}">` +
    `<label>Scope<select data-brand-profile-rule-id="${escapeHtml(rule.id)}" data-brand-profile-rule-field="scope"${disabled ? " disabled" : ""}>` +
    RULE_SCOPES.map(([scope, label]) =>
      `<option value="${scope}"${rule.scope === scope ? " selected" : ""}>${label}</option>`).join("") +
    `</select></label>` +
    `<label>Guidance type<select data-brand-profile-rule-id="${escapeHtml(rule.id)}" data-brand-profile-rule-field="kind"${disabled ? " disabled" : ""}>` +
    RULE_KINDS.map(([kind, label]) =>
      `<option value="${kind}"${rule.kind === kind ? " selected" : ""}>${label}</option>`).join("") +
    `</select></label>` +
    `<label class="brand-profile-rule-description">Guidance text<textarea rows="2" maxlength="1000" data-brand-profile-rule-id="${escapeHtml(rule.id)}" data-brand-profile-rule-field="description"${disabled ? " disabled" : ""}>${escapeHtml(rule.description)}</textarea></label>` +
    `<button type="button" data-brand-profile-action="remove-rule" data-rule-id="${escapeHtml(rule.id)}"${disabled ? " disabled" : ""}>Remove guidance</button>` +
    `</li>`;
}

/** Artwork check copy shared by the full render and the in-place status refresh. */
export function brandProfileArtworkStatus(missingArtworkIds: readonly string[] | null): string {
  return missingArtworkIds === null
    ? "Checking artwork files on this device…"
    : missingArtworkIds.length === 0
      ? "All artwork files are on this device."
      : `${missingArtworkIds.length} artwork file(s) are missing from this device. Remove each missing reference or restore its file before saving.`;
}

export function brandProfileArtworkState(missingArtworkIds: readonly string[] | null, assetId: string): string {
  return missingArtworkIds === null
    ? "Checking this device…"
    : missingArtworkIds.includes(assetId) ? "Missing from this device" : "On this device";
}

function artworkRows(model: BrandProfileEditorModel): string {
  if (model.profile.artworkAssetIds.length === 0) return "<li>No artwork added.</li>";
  return model.profile.artworkAssetIds.map((assetId) => {
    const state = brandProfileArtworkState(model.missingArtworkIds, assetId);
    const correctiveAction = model.missingArtworkIds?.includes(assetId) === true;
    return `<li data-brand-profile-asset-row="${escapeHtml(assetId)}"><code>${escapeHtml(assetId)}</code>` +
      `<span data-brand-profile-asset-state>${state}</span>` +
      `<button type="button" data-brand-profile-action="remove-artwork" data-asset-id="${escapeHtml(assetId)}"${model.disabled ? " disabled" : ""}>${correctiveAction ? "Remove missing reference" : "Remove reference"}</button></li>`;
  }).join("");
}

function colorApplication(model: BrandProfileEditorModel): string {
  const selectedColor = model.savedColors.find((color) => color.id === model.selectedColorId);
  const selectedAssignment = model.assignments.find((assignment) => assignment.id === model.selectedAssignmentId);
  const sameColor = selectedColor && selectedAssignment?.color !== null && selectedAssignment?.color !== undefined
    && selectedColor.hex.toLowerCase() === selectedAssignment.color.trim().toLowerCase();
  const message = !selectedColor || !selectedAssignment
    ? "Choose a saved color and a Tech Pack colorway field to compare."
    : sameColor
      ? `${selectedColor.name} already matches ${selectedAssignment.fieldId}.`
      : `${selectedColor.name} (${selectedColor.hex}) differs from ${selectedAssignment.fieldId} (${selectedAssignment.color ?? "empty"}). Apply will update this pending field only.`;
  const blocked = model.disabled || !selectedColor || !selectedAssignment || sameColor || model.applyBlockedReason !== null;
  return `<div class="brand-profile-apply">` +
    `<label for="brand-profile-apply-color">Saved palette color<select id="brand-profile-apply-color" data-brand-profile-color-selection="true"${model.disabled ? " disabled" : ""}>` +
    `<option value="">Choose a saved color</option>${model.savedColors.map((color) => `<option value="${escapeHtml(color.id)}"${color.id === model.selectedColorId ? " selected" : ""}>${escapeHtml(color.name)} · ${escapeHtml(color.hex)}</option>`).join("")}</select></label>` +
    `<label for="brand-profile-apply-assignment">Tech Pack colorway field<select id="brand-profile-apply-assignment" data-brand-profile-assignment-selection="true"${model.disabled || model.assignments.length === 0 ? " disabled" : ""}>` +
    `<option value="">Choose an existing assignment</option>${model.assignments.map((assignment) => `<option value="${escapeHtml(assignment.id)}"${assignment.id === model.selectedAssignmentId ? " selected" : ""}>${escapeHtml(assignment.label)} · ${escapeHtml(assignment.fieldId)}</option>`).join("")}</select></label>` +
    `<p data-brand-profile-conflict role="status" aria-live="polite">${escapeHtml(model.applyBlockedReason ?? message)}</p>` +
    `<button type="button" data-brand-profile-action="apply-color"${blocked ? " disabled" : ""}>Apply to pending Tech Pack draft</button>` +
    `<p>Apply changes only the unsaved Tech Pack draft; save the tech-pack revision to keep it. A palette color is a design value, not a verified dye or supplier match.</p>` +
    `</div>`;
}

export function renderBrandProfileEditor(model: BrandProfileEditorModel): string {
  const pendingStatus = brandProfileArtworkStatus(model.missingArtworkIds);
  const candidateHexErrorIndex = brandProfileColorHexErrorIndex(model.validationError);
  const hexErrorIndex = candidateHexErrorIndex !== null && candidateHexErrorIndex < model.profile.colors.length
    ? candidateHexErrorIndex : null;
  const summaryValidationError = hexErrorIndex === null ? model.validationError : null;
  const canSave = !model.disabled && model.dirty && !model.validationError
    && model.missingArtworkIds !== null && model.missingArtworkIds.length === 0;
  const stagedFiles = model.stagedArtworkNames.length === 0
    ? "No new files staged."
    : `Added when you save Brand Profile: ${model.stagedArtworkNames.map(escapeHtml).join(", ")}.`;
  return `<section class="brand-profile-editor" aria-labelledby="brand-profile-heading">` +
    `<h3 id="brand-profile-heading">Brand Profile</h3>` +
    `<p>Palette, artwork and guidance for this project, saved on this device.</p>` +
    `<section aria-label="Brand color palette"><h4>Color palette</h4>` +
    `<ul class="brand-profile-list">${model.profile.colors.map((color, index) => colorRow(color, index, model.disabled, hexErrorIndex)).join("") || "<li>No palette colors yet.</li>"}</ul>` +
    `<button type="button" data-brand-profile-action="add-color"${model.disabled ? " disabled" : ""}>Add palette color</button></section>` +
    `<section aria-label="Artwork"><h4>Artwork</h4>` +
    `<p data-brand-profile-assets-status role="status" aria-live="polite">${pendingStatus}</p>` +
    `<ul class="brand-profile-list" data-brand-profile-assets>${artworkRows(model)}</ul>` +
    `<label for="brand-profile-artwork-files">Add artwork files<input id="brand-profile-artwork-files" type="file" multiple accept="image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg"${model.disabled || !model.artworkAvailable ? " disabled" : ""}></label>` +
    `<p data-brand-profile-staged-files>${stagedFiles}</p>` +
    `${model.stagedArtworkNames.length ? `<button type="button" data-brand-profile-action="discard-files"${model.disabled ? " disabled" : ""}>Clear staged files</button>` : ""}</section>` +
    `<section aria-label="Guidance"><h4>Guidance</h4>` +
    `<p>Guidance is kept as written. Designs are not checked against it.</p>` +
    `<ul class="brand-profile-list">${model.profile.rules.map((rule) => ruleRow(rule, model.disabled)).join("") || "<li>No guidance added.</li>"}</ul>` +
    `<button type="button" data-brand-profile-action="add-rule"${model.disabled ? " disabled" : ""}>Add guidance</button></section>` +
    `${colorApplication(model)}` +
    `<p data-brand-profile-validation role="alert">${escapeHtml(summaryValidationError ?? "")}</p>` +
    `<div class="project-manager-actions"><button type="button" data-brand-profile-action="save-profile"${canSave ? "" : " disabled"}>Save Brand Profile</button>` +
    `<button type="button" data-brand-profile-action="discard-profile"${!model.disabled && model.dirty ? "" : " disabled"}>Discard unsaved profile edits</button></div>` +
    `</section>`;
}
