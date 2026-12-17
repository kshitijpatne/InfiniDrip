/**
 * Review-notes panel for phone review and desktop return. A pure renderer: the
 * parent derives every value from the durable notes store and re-renders after
 * each committed change, binds delegated listeners to the data markers and
 * owns dialog opening, focus and beforeunload. Nothing here reports a save,
 * export or import as done because of a click.
 */

export type ReviewNoteRelationship = "current" | "older" | "unresolved";

export interface ReviewNoteCard {
  readonly noteId: string;
  readonly body: string;
  readonly styleLabel: string;
  readonly revisionLabel: string;
  readonly targetLabel: string;
  readonly relationship: ReviewNoteRelationship;
  readonly unresolvedReason?: string;
  readonly originLabel?: string;
}

export interface ReviewNoteTargetChoice {
  readonly targetId: string;
  readonly label: string;
}

export type ReviewNoteComposerStatus =
  | { readonly kind: "clean" }
  | { readonly kind: "dirty"; readonly invalidReason?: string }
  | { readonly kind: "saving" }
  | { readonly kind: "failed"; readonly message: string };

export interface ReviewNoteComposer {
  readonly mode: "new" | "edit";
  readonly editingNoteId?: string;
  readonly revisionLabel: string;
  readonly contextLabel?: string;
  readonly body: string;
  readonly targetChoices: readonly ReviewNoteTargetChoice[];
  readonly targetId: string | null;
  readonly deviceLabel?: string;
  readonly status: ReviewNoteComposerStatus;
  readonly copyStatus?: "copied" | "failed";
}

export type ReviewNotesAvailability =
  | { readonly kind: "loading" }
  | { readonly kind: "unavailable"; readonly message: string }
  | { readonly kind: "readonly"; readonly reason: string }
  | { readonly kind: "ready" };

export interface ReviewNotesReceipt {
  readonly label: string;
  readonly available: boolean;
  readonly unavailableReason?: string;
  readonly busy?: boolean;
}

export interface ReviewNotesExport {
  readonly status: "idle" | "exporting" | "ready" | "failed";
  readonly message?: string;
  readonly feedback?: string;
  readonly saveFirstPrompt: boolean;
  readonly activePartNumber?: number;
  readonly parts?: readonly { readonly partNumber: number; readonly totalParts: number; readonly noteCount: number; readonly byteLength: number }[];
}

export type ReviewNoteConflictChoice = "undecided" | "keep-desktop" | "use-returned" | "keep-both";

/** `acknowledged` is present only when the parent requires acknowledgement for the row. */
export type ReviewNoteImportRow =
  | { readonly kind: "add" | "unchanged"; readonly incoming: ReviewNoteCard; readonly acknowledged?: boolean }
  | {
    readonly kind: "update";
    readonly incoming: ReviewNoteCard;
    readonly desktop: ReviewNoteCard;
    readonly acknowledged?: boolean;
  }
  | {
    readonly kind: "conflict";
    readonly incoming: ReviewNoteCard;
    readonly desktop: ReviewNoteCard;
    readonly reason: string;
    readonly choice: ReviewNoteConflictChoice;
    readonly acknowledged?: boolean;
  };

export type ReviewNotesImport =
  | { readonly kind: "closed" }
  | { readonly kind: "choose"; readonly error?: string }
  | { readonly kind: "reading" }
  | {
    readonly kind: "preview";
    readonly sourceLabel: string;
    readonly rows: readonly ReviewNoteImportRow[];
    readonly canApply: boolean;
    readonly blockedReason?: string;
    readonly status: "ready" | "applying" | "failed";
    readonly message?: string;
  };

export interface ReviewNotesPanelModel {
  readonly availability: ReviewNotesAvailability;
  readonly notes: readonly ReviewNoteCard[];
  readonly composer?: ReviewNoteComposer;
  readonly receipt?: ReviewNotesReceipt;
  readonly exportNotes?: ReviewNotesExport;
  readonly importNotes?: ReviewNotesImport;
  readonly notice?: string;
  readonly discardPrompt?: boolean;
}

const ID = "review-notes";

const CHOICES: readonly (readonly [ReviewNoteConflictChoice, string])[] = [
  ["undecided", "Choose a version…"],
  ["keep-desktop", "Keep desktop copy"],
  ["use-returned", "Use returned copy"],
  ["keep-both", "Keep both"],
];

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

function excerpt(body: string): string {
  const characters = [...body.replace(/\s+/g, " ").trim()];
  return characters.length > 48 ? `${characters.slice(0, 47).join("")}…` : characters.join("");
}

interface ButtonOptions {
  readonly variant?: "primary" | "quiet";
  readonly disabled?: boolean;
  readonly describedBy?: string;
  readonly noteId?: string;
  readonly ariaLabel?: string;
  readonly partIndex?: number;
}

function button(action: string, label: string, options: ButtonOptions = {}): string {
  const attributes = [
    `type="button"`,
    `data-review-note-action="${action}"`,
    options.variant === undefined ? "" : `class="review-notes__${options.variant}"`,
    options.noteId === undefined ? "" : `data-review-note-id="${escapeHtml(options.noteId)}"`,
    options.partIndex === undefined ? "" : `data-review-note-part-index="${options.partIndex}"`,
    options.ariaLabel === undefined ? "" : `aria-label="${escapeHtml(options.ariaLabel)}"`,
    options.describedBy === undefined ? "" : `aria-describedby="${options.describedBy}"`,
    options.disabled === true ? "disabled" : "",
  ].filter((attribute) => attribute !== "");
  return `<button ${attributes.join(" ")}>${escapeHtml(label)}</button>`;
}

function noteMeta(note: ReviewNoteCard, lead?: string): string {
  const revision = note.relationship === "older" ? `${note.revisionLabel} (earlier revision)` : note.revisionLabel;
  const parts = [lead, note.styleLabel, revision, note.targetLabel, note.originLabel]
    .filter((part): part is string => part !== undefined && part !== "");
  return `<p class="review-notes__meta">${parts.map(escapeHtml).join(" · ")}</p>`;
}

function unresolvedMarkup(note: ReviewNoteCard): string {
  if (note.relationship !== "unresolved") return "";
  const reason = note.unresolvedReason ?? "Its style, revision or target isn't found in this project.";
  return `<p class="review-notes__warning"><strong>Needs review.</strong> ${escapeHtml(reason)}</p>`;
}

function noteBody(note: ReviewNoteCard): string {
  return `<p class="review-notes__body">${escapeHtml(note.body)}</p>`;
}

function targetSelect(composer: ReviewNoteComposer, disabled: boolean): string {
  const known = composer.targetChoices.some((choice) => choice.targetId === composer.targetId);
  if (composer.targetChoices.length === 0 && composer.targetId === null) return "";
  const option = (value: string, label: string, selected: boolean): string =>
    `<option value="${escapeHtml(value)}"${selected ? " selected" : ""}>${escapeHtml(label)}</option>`;
  const options = [
    option("", "Whole style", composer.targetId === null),
    ...composer.targetChoices.map((choice) => option(choice.targetId, choice.label, choice.targetId === composer.targetId)),
    composer.targetId !== null && !known ? option(composer.targetId, "Original target (not in this revision)", true) : "",
  ];
  return `<div class="review-notes__field"><label class="review-notes__label" for="${ID}-target">About</label>`
    + `<select id="${ID}-target" data-review-note-field="target"${disabled ? " disabled" : ""}>${options.join("")}</select></div>`;
}

function deviceField(composer: ReviewNoteComposer, disabled: boolean): string {
  if (composer.deviceLabel === undefined) return "";
  return `<div class="review-notes__field"><label class="review-notes__label" for="${ID}-device">Device name (optional)</label>`
    + `<input type="text" id="${ID}-device" data-review-note-field="device" autocomplete="off" aria-describedby="${ID}-device-hint"`
    + ` value="${escapeHtml(composer.deviceLabel)}"${disabled ? " disabled" : ""}>`
    + `<p class="review-notes__hint" id="${ID}-device-hint">Shown beside notes you return, such as “My phone”.</p></div>`;
}

function composerMarkup(composer: ReviewNoteComposer): string {
  const { status } = composer;
  const saving = status.kind === "saving";
  const invalid = status.kind === "dirty" && status.invalidReason !== undefined;
  const stateId = `${ID}-composer-state`;
  const heading = `${composer.mode === "edit" ? "Edit note" : "New note"} for ${composer.revisionLabel}`;

  let state: string;
  let actions: string;
  if (status.kind === "failed") {
    state = `<p class="review-notes__state review-notes__state--error" id="${stateId}">Not saved.</p>`;
    actions = button("retry", "Retry save", { variant: "primary" }) + button("copy", "Copy note text");
  } else if (saving) {
    state = `<p class="review-notes__state" id="${stateId}" role="status">Saving…</p>`;
    actions = button("save", "Saving…", { variant: "primary", disabled: true, describedBy: stateId });
  } else if (status.kind === "dirty") {
    state = invalid
      ? `<p class="review-notes__state review-notes__state--error" id="${stateId}">${escapeHtml(status.invalidReason!)}</p>`
      : `<p class="review-notes__state" id="${stateId}">Not saved yet.</p>`;
    actions = button("save", "Save note", { variant: "primary", disabled: invalid, describedBy: stateId });
  } else {
    const reason = composer.mode === "edit" ? "No changes to save." : "Write a note to save it.";
    state = `<p class="review-notes__state" id="${stateId}">${reason}</p>`;
    actions = button("save", "Save note", { variant: "primary", disabled: true, describedBy: stateId });
  }
  actions += button("cancel-edit", composer.mode === "edit" ? "Cancel edit" : "Cancel note", { disabled: saving || (composer.mode === "new" && status.kind === "clean"), describedBy: saving ? stateId : undefined });

  const alert = status.kind === "failed"
    ? `<div class="review-notes__alert" role="alert"><strong>Couldn't save this note.</strong> ${escapeHtml(status.message)} Your text is still in the box.</div>`
    : "";
  const copy = composer.copyStatus === undefined ? "" : `<p class="review-notes__hint" role="status">${
    composer.copyStatus === "copied" ? "Note text copied." : "Couldn't copy. Select the text in the box and copy it."}</p>`;

  return `<div class="review-notes__section" data-review-notes-composer="${composer.mode}">`
    + `<h3 id="${ID}-composer-title">${escapeHtml(heading)}</h3>`
    + (composer.contextLabel === undefined ? "" : `<p class="review-notes__meta">${escapeHtml(composer.contextLabel)}</p>`) + alert
    + `<div class="review-notes__field"><label class="review-notes__label" for="${ID}-body">Note</label>`
    + `<textarea id="${ID}-body" data-review-note-field="body" aria-describedby="${stateId}"`
    + `${invalid ? ` aria-invalid="true"` : ""}${saving ? " readonly" : ""}>${escapeHtml(composer.body)}</textarea>${state}</div>`
    + targetSelect(composer, saving) + deviceField(composer, saving)
    + `<div class="review-notes__actions">${actions}</div>${copy}</div>`;
}

function savedListMarkup(model: ReviewNotesPanelModel, writable: boolean): string {
  const composer = writable ? model.composer : undefined;
  const busy = composer?.status.kind === "saving";
  const editingId = composer?.mode === "edit" ? composer.editingNoteId : undefined;
  const busyId = `${ID}-list-busy`;
  const heading = `<h3>Saved notes (${model.notes.length})</h3>`;
  if (model.notes.length === 0) {
    const route = composer === undefined ? "" : ` <a href="#${ID}-body">Write a note</a>, then choose Save note.`;
    return `<div class="review-notes__section">${heading}<p>No saved notes yet.${route}</p></div>`;
  }
  const items = model.notes.map((note) => {
    const editing = note.noteId === editingId;
    const excerptText = excerpt(note.body);
    const options = { variant: "quiet" as const, noteId: note.noteId, disabled: busy, describedBy: busy ? busyId : undefined };
    const actions = !writable ? "" : `<div class="review-notes__item-actions">${
      editing ? "" : button("edit", "Edit", { ...options, ariaLabel: `Edit note: ${excerptText}` })}${
      button("delete", "Remove", { ...options, ariaLabel: `Remove note: ${excerptText}` })}</div>`;
    const editingLine = !editing ? "" : `<p class="review-notes__state">${
      composer!.status.kind === "clean" ? "Editing below." : "Editing below. Changes aren't saved yet."}</p>`;
    return `<li class="review-notes__item${editing ? " review-notes__item--editing" : ""}" data-review-note-card="${escapeHtml(note.noteId)}">`
      + `<div class="review-notes__item-text">${noteBody(note)}${noteMeta(note, "Saved")}${unresolvedMarkup(note)}${editingLine}</div>${actions}</li>`;
  });
  const busyHint = busy ? `<p class="review-notes__hint" id="${busyId}">Edit and Remove return when saving finishes.</p>` : "";
  return `<div class="review-notes__section">${heading}${busyHint}<ul class="review-notes__list">${items.join("")}</ul></div>`;
}

function receiptMarkup(receipt: ReviewNotesReceipt, writable: boolean): string {
  const reasonId = `${ID}-receipt-reason`;
  let control = "";
  if (writable) {
    const reason = receipt.available ? "" : `<span class="review-notes__hint" id="${reasonId}">${
      escapeHtml(receipt.unavailableReason ?? "This change can no longer be undone.")}</span>`;
    control = button("rollback", receipt.busy === true ? "Undoing…" : "Undo", {
      disabled: !receipt.available || receipt.busy === true,
      describedBy: receipt.available ? undefined : reasonId,
    }) + reason;
  }
  return `<div class="review-notes__notice review-notes__actions" role="status"><span>${escapeHtml(receipt.label)}</span>${control}</div>`;
}

function exportMarkup(exportNotes: ReviewNotesExport, model: ReviewNotesPanelModel, writable: boolean): string {
  const reasonId = `${ID}-export-reason`;
  const saving = writable && model.composer?.status.kind === "saving";
  const exporting = exportNotes.status === "exporting";
  const parts = exportNotes.parts ?? [];
  const unsaved = model.composer?.status.kind === "dirty" || model.composer?.status.kind === "failed";
  let reason = "Includes saved notes only.";
  if (model.notes.length === 0) reason = "Save a note before returning a file.";
  else if (saving) reason = "Available when the note finishes saving.";
  else if (exporting) reason = "Preparing the notes file…";
  const alert = exportNotes.status === "failed"
    ? `<div class="review-notes__alert" role="alert"><strong>Couldn't ${parts.length === 0 ? "prepare the notes file" : "download this notes part"}.</strong> ${
      escapeHtml(exportNotes.message ?? "Try again.")}</div>`
    : "";
  const feedback = !exportNotes.feedback ? "" : `<p class="review-notes__hint" role="status" data-review-notes-export-feedback>${escapeHtml(exportNotes.feedback)}</p>`;
  if (parts.length > 0) {
    const rows = parts.map((part, index) => `<li class="review-notes__item" data-review-notes-export-part="${part.partNumber}">`
      + `<div class="review-notes__item-text"><strong>Project notes · Part ${part.partNumber} of ${part.totalParts}</strong>`
      + `<p class="review-notes__meta">${part.noteCount} ${part.noteCount === 1 ? "note" : "notes"} · ${fileSizeLabel(part.byteLength)} · JSON</p></div>`
      + `<div class="review-notes__item-actions">${button("export-part", exportNotes.activePartNumber === part.partNumber ? "Downloading…" : `Download part ${part.partNumber}`, {
        disabled: exporting, partIndex: index,
      })}</div></li>`).join("");
    const sizeNote = `<p class="review-notes__hint">This collection needs ${parts.length} files. Each file stays within the notes format limits.</p>`;
    const setNote = parts.length < 2 ? "" : `<p class="review-notes__hint">Select all parts together on desktop to review and apply all notes in one step.</p>`;
    const progress = !exporting ? "" : `<p class="review-notes__hint" role="status">Downloading part ${exportNotes.activePartNumber ?? ""}…</p>`;
    return `<div class="review-notes__section" data-review-notes-export>${alert}<h3>Return notes</h3>${sizeNote}${progress}`
      + `<ul class="review-notes__list">${rows}</ul>${setNote}${feedback}`
      + `<div class="review-notes__actions">${button("prepare-export", exporting ? "Preparing…" : "Prepare files again", { disabled: exporting })}</div></div>`;
  }
  const dialog = !exportNotes.saveFirstPrompt ? "" : `<dialog class="review-notes__dialog" data-review-notes-dialog="save-first"`
    + ` aria-labelledby="${ID}-save-first-title" aria-describedby="${ID}-save-first-text">`
    + `<h3 id="${ID}-save-first-title">Save your note first?</h3>`
    + `<p id="${ID}-save-first-text">The notes file includes saved notes only. Your unsaved text isn't in it yet.</p>`
    + `<div class="review-notes__actions">${button("save-and-export", "Save first", { variant: "primary" })}${button("cancel-export", "Cancel")}</div></dialog>`;
  return `<div class="review-notes__section" data-review-notes-export>${alert}<div class="review-notes__actions">`
    + button("export", exporting ? "Preparing…" : "Return notes file", {
      disabled: (model.notes.length === 0 && !unsaved) || saving || exporting,
      describedBy: reasonId,
    })
    + `<span class="review-notes__hint" id="${reasonId}"${exporting ? ` role="status"` : ""}>${reason}</span></div>${feedback}${dialog}</div>`;
}

function fileSizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2).replace(/\.?0+$/, "")} MiB`;
  if (bytes >= 1024) return `${Math.ceil(bytes / 1024)} KiB`;
  return `${bytes} bytes`;
}

function handoffHelpMarkup(): string {
  return `<details class="review-notes__section review-notes__handoff"><summary>Review on another device</summary>`
    + `<ol><li>In Projects on desktop, export a project backup; transfer it to the phone and open it.</li>`
    + `<li>On the phone, save notes, choose Return notes file, and transfer that JSON file back.</li>`
    + `<li>On desktop, open the original project, choose Import returned notes, then check the preview before applying.</li></ol>`
    + `<p class="review-notes__hint">Project backups and notes files are separate.</p></details>`;
}

function copyMarkup(heading: string, note: ReviewNoteCard): string {
  return `<div class="review-notes__copy"><h4>${heading}</h4>${noteMeta(note)}${noteBody(note)}</div>`;
}

function rowTag(row: ReviewNoteImportRow): string {
  if (row.kind === "conflict") {
    return row.choice === "undecided" ? "Needs a choice" : `Choice: ${CHOICES.find(([value]) => value === row.choice)![1]}`;
  }
  return { add: "Will add", unchanged: "Unchanged", update: "Will update" }[row.kind];
}

function importRowMarkup(row: ReviewNoteImportRow, locked: boolean): string {
  const { incoming } = row;
  const tagClass = row.kind === "conflict" && row.choice === "undecided" ? " review-notes__tag--conflict" : "";
  let content: string;
  if (row.kind === "conflict") {
    const choiceId = `${ID}-choice-${escapeHtml(incoming.noteId)}`;
    content = `<p class="review-notes__hint">${escapeHtml(row.reason)}</p><div class="review-notes__compare">`
      + `${copyMarkup("Desktop copy", row.desktop)}${copyMarkup("Returned copy", incoming)}</div>`
      + `<label class="review-notes__label" for="${choiceId}">Keep which version?</label>`
      + `<select class="review-notes__choice" id="${choiceId}" data-review-note-choice="${escapeHtml(incoming.noteId)}"${locked ? " disabled" : ""}>`
      + CHOICES.map(([value, label]) => `<option value="${value}"${value === row.choice ? " selected" : ""}>${label}</option>`).join("")
      + `</select>`;
  } else if (row.kind === "update") {
    content = `<div class="review-notes__compare">${copyMarkup("Desktop copy now", row.desktop)}${copyMarkup("Returned update", incoming)}</div>`;
  } else {
    content = `${noteBody(incoming)}${noteMeta(incoming)}`;
  }
  const ack = row.acknowledged === undefined ? "" : `<label class="review-notes__ack"><input type="checkbox"`
    + ` data-review-note-ack="${escapeHtml(incoming.noteId)}"${row.acknowledged ? " checked" : ""}${locked ? " disabled" : ""}>`
    + `<span>Import as unresolved. It stays unattached to any garment part.</span></label>`;
  const title = row.kind === "conflict" ? "Edited on both devices"
    : row.kind === "update" ? "Changed on the returning device" : excerpt(incoming.body);
  return `<li class="review-notes__row" data-review-note-row="${row.kind}">`
    + `<div class="review-notes__row-head"><strong>${escapeHtml(title)}</strong><span class="review-notes__tag${tagClass}">${escapeHtml(rowTag(row))}</span></div>`
    + `${content}${unresolvedMarkup(incoming)}${ack}</li>`;
}

function previewMarkup(preview: Extract<ReviewNotesImport, { kind: "preview" }>): string {
  const applying = preview.status === "applying";
  const reasonId = `${ID}-apply-reason`;
  const count = (kind: ReviewNoteImportRow["kind"]): number => preview.rows.filter((row) => row.kind === kind).length;
  const counts = [
    `${preview.rows.length} ${preview.rows.length === 1 ? "note" : "notes"}`,
    count("add") > 0 ? `${count("add")} to add` : "",
    count("update") > 0 ? `${count("update")} to update` : "",
    count("unchanged") > 0 ? `${count("unchanged")} unchanged` : "",
    count("conflict") > 0 ? `${count("conflict")} edited on both devices` : "",
  ].filter((item) => item !== "");
  const failure = preview.status === "failed"
    ? `<div class="review-notes__alert" role="alert"><strong>Couldn't import these notes.</strong> ${
      escapeHtml(preview.message ?? "Try again.")} Your existing notes are unchanged and this preview is kept.</div>`
    : "";
  let reason = "Ready to import.";
  if (applying) reason = "Importing returned notes…";
  else if (!preview.canApply) reason = preview.blockedReason ?? "Complete the choices above to import.";
  return `<div class="review-notes__section" data-review-notes-import="preview"${applying ? ` aria-busy="true"` : ""}>`
    + `<h3 data-review-notes-import-focus="preview" tabindex="-1">Returned notes from ${escapeHtml(preview.sourceLabel)}</h3>`
    + `<ul class="review-notes__counts">${counts.map((item) => `<li>${item}</li>`).join("")}</ul>`
    + `<p class="review-notes__hint">Notes only. Measurements, pattern geometry and artwork aren't changed.</p>`
    + `<details><summary>Note source details</summary><p class="review-notes__hint">Device names are typed on that device and don't verify who wrote a note. `
    + `Note times use that device's clock and don't decide which copy is kept.</p></details>`
    + `${failure}<ul class="review-notes__list">${preview.rows.map((row) => importRowMarkup(row, applying)).join("")}</ul>`
    + `<div class="review-notes__actions">`
    + button("apply-import", applying ? "Importing…" : preview.status === "failed" ? "Try import again" : "Import returned notes", {
      variant: "primary", disabled: !preview.canApply || applying, describedBy: reasonId,
    })
    + button("cancel-import", "Cancel import", { disabled: applying, describedBy: applying ? reasonId : undefined })
    + (preview.status === "failed" ? button("refresh-import", "Refresh comparison") : "")
    + `</div><p class="review-notes__hint" id="${reasonId}"${applying ? ` role="status"` : ""}>${escapeHtml(reason)}</p></div>`;
}

function importMarkup(importNotes: ReviewNotesImport): string {
  if (importNotes.kind === "closed") {
    return `<div class="review-notes__section" data-review-notes-import="closed"><div class="review-notes__actions">${
      button("import", "Import returned notes")}</div></div>`;
  }
  if (importNotes.kind === "reading") {
    return `<div class="review-notes__section" data-review-notes-import="reading" aria-busy="true">`
      + `<p role="status">Checking the returned files…</p><div class="review-notes__actions">${button("cancel-import", "Cancel import")}</div></div>`;
  }
  if (importNotes.kind === "choose") {
    const error = importNotes.error === undefined ? "" : `<div class="review-notes__alert" role="alert" id="${ID}-file-error" tabindex="-1" data-review-notes-import-focus="error">`
      + `<strong>This file can't be imported.</strong> ${escapeHtml(importNotes.error)} Nothing was changed.</div>`;
    return `<div class="review-notes__section" data-review-notes-import="choose"><h3>Import returned notes</h3>${error}`
      + `<div class="review-notes__field"><label class="review-notes__label" for="${ID}-file">Choose returned notes files</label>`
      + `<input type="file" id="${ID}-file" accept="application/json,.json" multiple data-review-notes-file`
      + `${importNotes.error === undefined ? "" : ` aria-describedby="${ID}-file-error"`}></div>`
      + `<div class="review-notes__actions">${button("cancel-import", "Cancel import")}</div></div>`;
  }
  return previewMarkup(importNotes);
}

export function renderReviewNotesPanel(model: ReviewNotesPanelModel): string {
  const { availability } = model;
  const open = `<section class="review-notes" data-review-notes-panel="${availability.kind}" aria-labelledby="${ID}-title"`;
  const title = `<h2 id="${ID}-title">Review notes</h2>`;
  if (availability.kind === "loading") {
    return `${open} aria-busy="true">${title}<p role="status">Opening notes on this device…</p></section>`;
  }
  if (availability.kind === "unavailable") {
    return `${open}>${title}<div class="review-notes__alert" role="alert"><strong>Notes can't be opened on this device.</strong> ${
      escapeHtml(availability.message)}</div>${button("reopen", "Reopen notes", { variant: "primary" })}`
      + (model.composer === undefined ? "" : composerMarkup(model.composer)) + `</section>`;
  }
  const writable = availability.kind === "ready";
  const readonly = availability.kind === "readonly"
    ? `<div class="review-notes__notice"><strong>Read-only here.</strong> ${escapeHtml(availability.reason)}</div>`
    : "";
  const discard = !model.discardPrompt ? "" : `<dialog class="review-notes__dialog" data-review-notes-dialog="discard" aria-labelledby="${ID}-discard-title">`
    + `<h3 id="${ID}-discard-title">Discard unsaved note changes?</h3><p>Your saved notes stay unchanged.</p>`
    + `<div class="review-notes__actions">${button("confirm-discard", "Discard changes")}${button("cancel-discard", "Keep editing", { variant: "primary" })}</div></dialog>`;
  return `${open}>${title}${readonly}`
    + (!model.notice ? "" : `<p class="review-notes__notice" role="status">${escapeHtml(model.notice)}</p>`)
    + (model.receipt === undefined ? "" : receiptMarkup(model.receipt, writable))
    + (writable && model.composer !== undefined ? composerMarkup(model.composer) : "")
    + savedListMarkup(model, writable)
    + (model.exportNotes === undefined ? "" : exportMarkup(model.exportNotes, model, writable))
    + (writable && model.importNotes !== undefined ? importMarkup(model.importNotes) : "")
    + (writable && model.exportNotes !== undefined ? handoffHelpMarkup() : "")
    + discard + `</section>`;
}
