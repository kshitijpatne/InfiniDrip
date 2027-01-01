import { reviewNotesErrorText } from "./screen-errors";
import {
  createReviewNote, parseReviewNotesFile, serializeReviewNotesParts, reviewNoteContent, reviewNoteIdKey,
  REVIEW_NOTES_MAX_BYTES, REVIEW_NOTE_MAX_LENGTH, ReviewNotesError, type ReviewNote, type ReviewNoteContent, type ReviewNotesFile,
  type SerializedReviewNotesPart,
} from "./review-notes";
import {
  previewReviewNotesImport, planReviewNotesImport,
  type StoredReviewNote, type ReviewNotesPreview, type ReviewNotesConflictChoice, type ReviewNoteTargetResolver,
} from "./review-notes-merge";
import { openReviewNotesStore, type ReviewNotesStore, type ReviewNotesStoreOptions, type ReviewNotesReceipt } from "./review-notes-store";
import {
  renderReviewNotesPanel, type ReviewNoteCard, type ReviewNotesImport, type ReviewNoteComposerStatus,
  type ReviewNoteTargetChoice, type ReviewNoteImportRow,
} from "./review-notes-panel";

const MAX_RETURNED_FILES = 32;
const MAX_RETURNED_BYTES = 16 * REVIEW_NOTES_MAX_BYTES;

export type ReviewNotesTargetChoice = ReviewNoteTargetChoice & (
  | { readonly pieceRole: string; readonly detailId?: never }
  | { readonly detailId: string; readonly pieceRole?: never }
);
export interface ReviewNotesContext {
  readonly projectId: string;
  readonly projectLabel: string;
  readonly styleId: string;
  readonly styleLabel: string;
  readonly reviewedRevisionHash: string | null;
  readonly canCompose: boolean;
  readonly revisionLabel: string;
  readonly targetChoices: readonly ReviewNotesTargetChoice[];
  readonly resolveTarget: ReviewNoteTargetResolver;
  readonly describeNote?: (note: ReviewNote) => { styleLabel: string; revisionLabel: string; targetLabel: string };
}
export interface ReviewNotesControllerOptions {
  readonly host: HTMLElement;
  readonly getContext: () => ReviewNotesContext | null;
  readonly download: (blob: Blob, name: string) => Promise<boolean>;
  readonly copyText?: (text: string) => Promise<void>;
  readonly storeOptions?: ReviewNotesStoreOptions;
  readonly now?: () => string;
  readonly idFactory?: () => string;
}
type NewNoteContext = ReviewNotesContext & { readonly canCompose: true; readonly reviewedRevisionHash: string };
interface DraftFields {
  body: string;
  targetId: string | null;
  deviceLabel: string;
}
type Draft = DraftFields & (
  | { readonly context: NewNoteContext; readonly original: null }
  | { readonly context: ReviewNotesContext; readonly original: ReviewNote }
);

export function createReviewNotesController(options: ReviewNotesControllerOptions): {
  refresh(): Promise<void>; hasUnsavedChanges(): boolean; moveTo(parent: HTMLElement): void; dispose(): void;
} {
  const { host } = options;
  const crypto = options.storeOptions?.crypto ?? globalThis.crypto;
  const now = options.now ?? (() => new Date().toISOString());
  const idFactory = options.idFactory ?? (() => crypto.randomUUID());
  let disposed = false;
  let relocating = false;
  let store: ReviewNotesStore | undefined;
  let opening: Promise<ReviewNotesStore> | undefined;
  let context: ReviewNotesContext | null = null;
  let draft: Draft | undefined;
  let saved: readonly StoredReviewNote[] = [];
  let receipts: readonly ReviewNotesReceipt[] = [];
  let availability: "loading" | "ready" | "unavailable" = "loading";
  let failure = "";
  let saveFailure = "";
  let notice = "";
  let copied: "copied" | "failed" | undefined;
  let busy = false;
  let refreshPending = false;
  let epoch = 0;
  let fileEpoch = 0;
  let exportStatus: "idle" | "exporting" | "ready" | "failed" = "idle";
  let exportFailure = "";
  let exportFeedback = "";
  let exportPartNumber: number | undefined;
  let returnFocusPart: string | undefined;
  let saveFirst = false;
  let saveFirstContext: ReviewNotesContext | undefined;
  let discardAction: (() => void) | undefined;
  let returnAction = "";
  let returnNoteId: string | undefined;
  let importState: ReviewNotesImport = { kind: "closed" };
  let imported: readonly ReviewNotesFile[] | undefined;
  let importSourceLabel = "the selected file";
  let preview: ReviewNotesPreview | undefined;
  let exportParts: readonly SerializedReviewNotesPart[] | undefined;
  let importFocusPending = false;
  let choices = new Map<string, ReviewNotesConflictChoice>();
  let acknowledged = new Set<string>();

  const sameId = (a: string, b: string): boolean => reviewNoteIdKey(a) === reviewNoteIdKey(b);
  function sameSavedNotes(left: readonly StoredReviewNote[], right: readonly StoredReviewNote[]): boolean {
    if (left.length !== right.length) return false;
    const previous = new Map(left.map(({ note }) => [reviewNoteIdKey(note.noteId), JSON.stringify(note)] as const));
    for (const { note } of right) {
      const key = reviewNoteIdKey(note.noteId);
      if (previous.get(key) !== JSON.stringify(note)) return false;
      previous.delete(key);
    }
    return previous.size === 0;
  }
  function targetIdFor(note: ReviewNote, ctx: ReviewNotesContext): string | null {
    if (note.pieceRole === undefined && note.detailId === undefined) return null;
    return ctx.targetChoices.find(choice => choice.pieceRole === note.pieceRole && choice.detailId === note.detailId)?.targetId
      ?? (note.pieceRole === undefined ? `detail:${note.detailId}` : `piece:${note.pieceRole}`);
  }
  function dirty(): boolean {
    if (!draft) return false;
    const original = draft.original;
    return draft.body !== (original?.body ?? "") || draft.deviceLabel !== (original?.deviceLabel ?? "")
      || draft.targetId !== (original ? targetIdFor(original, draft.context) : null);
  }
  function invalid(value: Draft): string | undefined {
    if (!value.body.trim() || [...value.body].length > REVIEW_NOTE_MAX_LENGTH) return "Enter a note of 1–4,000 characters.";
    if ([...value.deviceLabel].length > 80) return "Use a device name of up to 80 characters.";
    return undefined;
  }
  function freshDraft(ctx: ReviewNotesContext): Draft | undefined {
    if (!ctx.canCompose || ctx.reviewedRevisionHash === null) return undefined;
    const savedContext: NewNoteContext = { ...ctx, canCompose: true, reviewedRevisionHash: ctx.reviewedRevisionHash };
    return { context: savedContext, original: null, body: "", targetId: null, deviceLabel: "" };
  }
  const message = (error: unknown): string => reviewNotesErrorText(error) ?? (error instanceof Error ? error.message : "Try again. Your existing notes are unchanged.");
  function card(note: ReviewNote): ReviewNoteCard {
    const ctx = context!;
    const facts = ctx.resolveTarget(note);
    const relationship = !facts.styleKnown || facts.revision === "unknown" || !facts.targetKnown ? "unresolved"
      : facts.revision === "historical" ? "older" : "current";
    const same = sameId(note.styleId, ctx.styleId);
    const labels = ctx.describeNote?.(note) ?? {
      styleLabel: same ? ctx.styleLabel : "Another style",
      revisionLabel: same && note.reviewedRevisionHash === ctx.reviewedRevisionHash ? ctx.revisionLabel : "Saved revision",
      targetLabel: ctx.targetChoices.find(choice => choice.pieceRole === note.pieceRole && choice.detailId === note.detailId)?.label
        ?? (note.pieceRole === undefined && note.detailId === undefined ? "Whole style" : "Original garment part"),
    };
    return { noteId: note.noteId, body: note.body, ...labels, relationship,
      ...(note.deviceLabel === undefined ? {} : { originLabel: note.deviceLabel }) };
  }
  function importPreview(status: "ready" | "applying" | "failed" = "ready", error?: string): void {
    if (!preview) return;
    let blockedReason: string | undefined;
    let writes = 0;
    const rows: ReviewNoteImportRow[] = preview.items.map(item => {
      const incoming = card(item.incoming);
      const choice = choices.get(item.incoming.noteId);
      const applied = item.kind !== "unchanged" && (item.kind !== "conflict" || choice !== "keep-desktop");
      if (item.kind === "conflict" && !choice) blockedReason = "Choose a version for each note edited on both devices.";
      const unresolved = item.kind !== "unchanged" && item.target.status === "unresolved";
      if (applied && unresolved && !acknowledged.has(item.incoming.noteId)) blockedReason = "Confirm the unresolved notes you want to keep.";
      if (applied && (item.kind !== "conflict" || choice)) writes++;
      const ack = unresolved ? { acknowledged: acknowledged.has(item.incoming.noteId) } : {};
      if (item.kind === "conflict") return { kind: "conflict", incoming, desktop: card(item.current),
        reason: item.associationChanged ? "The note refers to a different saved style, revision or part." : "Both copies changed after their shared version.",
        choice: choice ?? "undecided", ...ack };
      if (item.kind === "update") return { kind: "update", incoming, desktop: card(item.current), ...ack };
      return { kind: item.kind, incoming, ...ack };
    });
    if (writes === 0 && !blockedReason) blockedReason = "No new changes to import.";
    importState = { kind: "preview", sourceLabel: importSourceLabel, rows, canApply: blockedReason === undefined,
      ...(blockedReason ? { blockedReason } : {}), status, ...(error ? { message: error } : {}) };
  }
  function render(): void {
    if (disposed) return;
    const active = document.activeElement;
    const focused = active !== host && host.contains(active) ? active as HTMLElement : null;
    const focusField = focused?.dataset.reviewNoteField;
    const focusAction = focused?.dataset.reviewNoteAction;
    const focusNoteId = focused?.dataset.reviewNoteId;
    const focusChoice = focused?.dataset.reviewNoteChoice;
    const focusAck = focused?.dataset.reviewNoteAck;
    const focusPart = focused?.dataset.reviewNotePartIndex ?? (!focused ? returnFocusPart : undefined);
    if (focused && focused.dataset.reviewNotePartIndex === undefined) returnFocusPart = undefined;
    const selection = focused instanceof HTMLTextAreaElement ? [focused.selectionStart, focused.selectionEnd] : undefined;
    const status: ReviewNoteComposerStatus = busy ? { kind: "saving" } : saveFailure || (availability === "unavailable" && dirty()) ? { kind: "failed", message: saveFailure || failure }
      : dirty() ? { kind: "dirty", ...(invalid(draft!) ? { invalidReason: invalid(draft!) } : {}) } : { kind: "clean" };
    const partsSnapshot = exportParts;
    host.innerHTML = renderReviewNotesPanel({
      availability: availability === "unavailable" ? { kind: "unavailable", message: failure }
        : availability === "loading" ? { kind: "loading" } : context ? { kind: "ready" }
          : { kind: "readonly", reason: "Open a saved project revision to write or return review notes." },
      notes: saved.map(({ note }) => card(note)), notice,
      ...(context && draft ? { composer: {
        mode: draft.original ? "edit" : "new", ...(draft.original ? { editingNoteId: draft.original.noteId } : {}),
        revisionLabel: draft.context.revisionLabel, contextLabel: `${draft.context.projectLabel} · ${draft.context.styleLabel}`,
        body: draft.body, targetChoices: draft.context.targetChoices, targetId: draft.targetId, deviceLabel: draft.deviceLabel,
        status, ...(copied ? { copyStatus: copied } : {}),
      } } : {}),
      ...(receipts[0] ? { receipt: { label: `Last notes change: ${receipts[0].kind === "import" ? "returned notes imported" : receipts[0].kind === "delete" ? "note removed" : "note saved"}.`, available: !busy, busy } } : {}),
      ...(context ? { exportNotes: {
        status: exportStatus, saveFirstPrompt: saveFirst, message: exportFailure, feedback: exportFeedback,
        ...(exportPartNumber === undefined ? {} : { activePartNumber: exportPartNumber }),
        ...(partsSnapshot === undefined ? {} : { parts: partsSnapshot.map((part, index) => ({
          partNumber: index + 1, totalParts: partsSnapshot.length, noteCount: part.notes.length,
          byteLength: new TextEncoder().encode(part.text).byteLength,
        })) }),
      }, importNotes: importState } : {}),
      discardPrompt: discardAction !== undefined,
    });
    const modal = host.querySelector<HTMLDialogElement>("dialog");
    if (modal) {
      modal.addEventListener("cancel", event => { event.preventDefault(); dismissDialog(); });
      modal.addEventListener("close", () => {
        if (!relocating && host.contains(modal) && !modal.open) dismissDialog();
      });
      modal.showModal();
    } else {
      const candidates = [...host.querySelectorAll<HTMLElement>("[data-review-note-field], [data-review-note-action], [data-review-note-choice], [data-review-note-ack], [data-review-note-part-index]")];
      const importOutcome = importFocusPending ? host.querySelector<HTMLElement>("[data-review-notes-import-focus]") : null;
      if (importOutcome) importFocusPending = false;
      const focusActionName = returnAction || focusAction;
      const focusActionId = returnAction ? returnNoteId : focusNoteId;
      const next = importOutcome ?? candidates.find(element => focusField ? element.dataset.reviewNoteField === focusField
        : focusChoice ? element.dataset.reviewNoteChoice === focusChoice : focusAck ? element.dataset.reviewNoteAck === focusAck
          : focusPart ? element.dataset.reviewNotePartIndex === focusPart
          : focusActionName !== undefined && element.dataset.reviewNoteAction === focusActionName && element.dataset.reviewNoteId === focusActionId);
      next?.focus();
      if (!busy && next && returnFocusPart === focusPart && document.activeElement === next) returnFocusPart = undefined;
      if (next instanceof HTMLTextAreaElement && selection) next.setSelectionRange(selection[0], selection[1]);
      returnAction = "";
      returnNoteId = undefined;
    }
  }
  function dismissDialog(): void {
    saveFirst = false;
    saveFirstContext = undefined;
    discardAction = undefined;
    render();
  }
  function requestDiscard(action: () => void, trigger: string): void {
    if (!dirty()) { action(); return; }
    discardAction = action;
    returnAction = trigger;
    returnNoteId = (document.activeElement as HTMLElement | null)?.dataset.reviewNoteId;
    render();
  }
  async function connection(): Promise<ReviewNotesStore> {
    if (store) return store;
    opening ??= openReviewNotesStore({ ...options.storeOptions, onVersionChange: () => {
      options.storeOptions?.onVersionChange?.();
      store = undefined;
      availability = "unavailable";
      failure = "Notes were closed by another window. Reopen them to continue.";
      epoch++;
      render();
    } });
    try {
      const opened = await opening;
      if (disposed) { opened.close(); throw new ReviewNotesError("Notes are closed.", "closed"); }
      store = opened;
      return opened;
    } finally { opening = undefined; }
  }
  async function refresh(): Promise<void> {
    if (disposed) return;
    if (busy) { refreshPending = true; return; }
    const ticket = ++epoch;
    const next = options.getContext();
    if (dirty()) {
      const original = draft!.context;
      context = original;
      notice = !next || !sameId(original.projectId, next.projectId) || !sameId(original.styleId, next.styleId)
        || original.reviewedRevisionHash !== next.reviewedRevisionHash || original.canCompose !== next.canCompose
        ? "Your unsaved note still belongs to the project, style and revision shown below. Save it or cancel it before starting another." : "";
    } else {
      const changed = !context || !next || !sameId(context.projectId, next.projectId) || !sameId(context.styleId, next.styleId)
        || context.reviewedRevisionHash !== next.reviewedRevisionHash || context.canCompose !== next.canCompose;
      context = next;
      if (changed) {
        draft = next ? freshDraft(next) : undefined;
        importState = { kind: "closed" }; preview = undefined; imported = undefined; fileEpoch++;
        importSourceLabel = "the selected file"; exportParts = undefined; exportStatus = "idle"; exportFailure = ""; exportFeedback = ""; exportPartNumber = undefined;
        saveFailure = ""; copied = undefined; notice = "";
      }
    }
    try {
      const db = await connection();
      const result = context ? await Promise.all([db.list(context.projectId), db.listReceipts(context.projectId)]) : [[], []] as const;
      if (disposed || ticket !== epoch) return;
      if (exportParts !== undefined && !sameSavedNotes(saved, result[0])) {
        exportParts = undefined; exportStatus = "idle"; exportFailure = ""; exportFeedback = ""; exportPartNumber = undefined;
        notice = "Saved notes changed in another window. Prepare the notes files again before downloading.";
      }
      [saved, receipts] = result;
      availability = "ready";
    } catch (error) {
      if (disposed || ticket !== epoch) return;
      availability = "unavailable"; failure = message(error); store?.close(); store = undefined;
    }
    render();
  }
  async function mutation(work: () => Promise<void>, fail: (error: unknown) => void): Promise<void> {
    if (busy || disposed || availability !== "ready") return;
    busy = true; epoch++; render();
    try { await work(); } catch (error) { if (!disposed) fail(error); }
    finally {
      busy = false;
      if (!disposed) {
        render();
        if (refreshPending) { refreshPending = false; await refresh(); }
      }
    }
  }
  async function reloadCommitted(): Promise<void> {
    exportParts = undefined; exportStatus = "idle"; exportFailure = ""; exportFeedback = ""; exportPartNumber = undefined;
    try {
      const db = await connection();
      const result = await Promise.all([db.list(context!.projectId), db.listReceipts(context!.projectId)]);
      if (!disposed) [saved, receipts] = result;
    } catch (error) {
      if (!disposed) {
        availability = "unavailable";
        failure = `Your notes change was saved, but the list couldn't be reopened. ${message(error)}`;
        store?.close(); store = undefined;
      }
    }
  }
  async function save(): Promise<boolean> {
    if (!draft || !dirty() || invalid(draft) || busy) return false;
    let committed = false;
    await mutation(async () => {
      const current = draft!;
      const original = current.original;
      const target = current.context.targetChoices.find(choice => choice.targetId === current.targetId);
      if (current.targetId !== null && !target && (!original || current.targetId !== targetIdFor(original, current.context))) {
        throw new ReviewNotesError("Choose a garment part from this saved revision.");
      }
      const timestamp = now();
      let content: ReviewNoteContent;
      if (original) content = reviewNoteContent(original);
      else {
        content = {
          noteId: idFactory(), projectId: current.context.projectId, styleId: current.context.styleId,
          reviewedRevisionHash: current.context.reviewedRevisionHash, createdAt: timestamp, body: current.body, updatedAt: timestamp,
        };
      }
      const { pieceRole: _piece, detailId: _detail, deviceLabel: _device, ...base } = content;
      const association = current.targetId === null ? {} : target
        ? target.pieceRole === undefined ? { detailId: target.detailId } : { pieceRole: target.pieceRole }
        : original!.pieceRole === undefined ? { detailId: original!.detailId } : { pieceRole: original!.pieceRole };
      // Read now, not when editing began: an export in between changes what the other device holds.
      const exchangedHash = original
        ? (await (await connection()).list(original.projectId)).find(record => record.note.contentHash === original.contentHash)?.exchangedHash
        : undefined;
      const note = await createReviewNote({ ...base, ...association, body: current.body, updatedAt: timestamp,
        ...(current.deviceLabel.trim() ? { deviceLabel: current.deviceLabel } : {}),
        ...(original ? { baseNoteHash: exchangedHash ?? original.baseNoteHash ?? original.contentHash } : {}),
      }, crypto);
      const db = await connection();
      await db.save(note, original?.contentHash ?? null);
      committed = true;
      if (disposed) return;
      draft = freshDraft(current.context); saveFailure = ""; copied = undefined; notice = "Note saved on this device.";
      await reloadCommitted();
      refreshPending = true;
    }, error => { saveFailure = message(error); });
    return committed && !disposed;
  }
  function exportFilename(projectId: string, partNumber: number, totalParts: number): string {
    const stem = `infinidrip-${projectId}-review-notes`;
    return totalParts === 1 ? `${stem}.json` : `${stem}-part-${partNumber}-of-${totalParts}.json`;
  }
  async function recordSent(projectId: string, notes: readonly ReviewNote[]): Promise<void> {
    try {
      await (await connection()).recordSent(projectId, notes);
    } catch {
      // The file is already handed over. Without this memory a later return only asks which version to keep.
    }
  }
  async function exportNotes(returnContext?: ReviewNotesContext, trigger = "export"): Promise<void> {
    const exportingContext = returnContext ?? context;
    if (!exportingContext || busy) return;
    if (!returnContext && dirty()) { saveFirst = true; saveFirstContext = draft!.context; returnAction = trigger; render(); return; }
    await mutation(async () => {
      exportStatus = "exporting"; exportFailure = ""; exportFeedback = ""; exportParts = undefined; exportPartNumber = undefined; notice = ""; render();
      const records = await (await connection()).list(exportingContext.projectId);
      const parts = await serializeReviewNotesParts(exportingContext.projectId, records.map(record => record.note), crypto);
      if (disposed) return;
      if (parts.length > 1) {
        exportParts = parts;
        exportStatus = "ready";
        exportFeedback = `${parts.length} files ready to download.`;
        return;
      }
      const [part] = parts;
      const accepted = await options.download(new Blob([part!.text], { type: "application/json" }), exportFilename(exportingContext.projectId, 1, 1));
      if (accepted) await recordSent(exportingContext.projectId, part!.notes);
      if (!disposed) {
        exportStatus = "idle";
        exportFeedback = accepted ? "Notes file ready to transfer." : "Download cancelled. Saved notes are unchanged.";
      }
    }, error => { exportStatus = "failed"; exportFailure = message(error); exportFeedback = ""; });
  }
  async function downloadPart(partIndex: number): Promise<void> {
    const part = exportParts?.[partIndex];
    if (!part || !context || busy) return;
    returnFocusPart = String(partIndex);
    const exportingContext = context;
    await mutation(async () => {
      exportStatus = "exporting"; exportFailure = ""; exportFeedback = ""; exportPartNumber = partIndex + 1; notice = ""; render();
      const accepted = await options.download(new Blob([part.text], { type: "application/json" }),
        exportFilename(exportingContext.projectId, partIndex + 1, exportParts!.length));
      if (accepted) await recordSent(exportingContext.projectId, part.notes);
      if (!disposed) {
        exportPartNumber = undefined; exportStatus = "ready";
        exportFeedback = accepted ? `Part ${partIndex + 1} ready to transfer.` : `Download of part ${partIndex + 1} cancelled. Saved notes are unchanged.`;
      }
    }, error => { exportPartNumber = undefined; exportStatus = "failed"; exportFailure = message(error); exportFeedback = ""; });
  }
  async function readFiles(files: readonly File[]): Promise<void> {
    if (!context || busy || files.length === 0) return;
    const ctx = context;
    const ticket = ++fileEpoch;
    importState = { kind: "reading" }; render();
    try {
      if (files.length > MAX_RETURNED_FILES || files.reduce((size, file) => size + file.size, 0) > MAX_RETURNED_BYTES) {
        throw new ReviewNotesError("Choose up to 32 notes files and 16 MiB total at a time. Import additional files in another batch.");
      }
      const results = await Promise.allSettled(files.map(async file => {
        if (file.size > REVIEW_NOTES_MAX_BYTES) throw new ReviewNotesError("Choose notes files smaller than 1 MiB each.");
        const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
        return parseReviewNotesFile(text, crypto);
      }));
      if (disposed || ticket !== fileEpoch) return;
      const failed = results.find(result => result.status === "rejected");
      if (failed?.status === "rejected") throw failed.reason;
      const fileData = results.map(result => (result as PromiseFulfilledResult<ReviewNotesFile>).value);
      const records = await (await connection()).list(ctx.projectId);
      const next = previewReviewNotesImport({ projectId: ctx.projectId, files: fileData, current: records, resolveTarget: ctx.resolveTarget });
      if (disposed || ticket !== fileEpoch) return;
      imported = fileData; preview = next; choices = new Map(); acknowledged = new Set();
      importSourceLabel = files.length === 1 ? "the selected file" : `${files.length} selected files`;
      importPreview();
      importFocusPending = true;
    } catch (error) {
      if (disposed || ticket !== fileEpoch) return;
      importState = { kind: "choose", error: message(error) };
      importFocusPending = true;
    }
    render();
  }
  async function applyImport(): Promise<void> {
    if (!preview || importState.kind !== "preview" || !importState.canApply) return;
    await mutation(async () => {
      importPreview("applying"); render();
      const plan = await planReviewNotesImport(preview!, {
        choices: [...choices].map(([noteId, choice]) => ({ noteId, choice })), acknowledged: [...acknowledged],
      }, crypto);
      await (await connection()).apply(plan);
      if (disposed) return;
      importState = { kind: "closed" }; preview = undefined; imported = undefined;
      importSourceLabel = "the selected file";
      notice = "Returned notes imported on this device.";
      await reloadCommitted();
    }, error => importPreview("failed", message(error)));
  }
  function updateComposer(currentDraft: Draft): void {
    saveFailure = ""; copied = undefined;
    if (exportParts !== undefined) {
      exportParts = undefined; exportStatus = "idle"; exportFailure = ""; exportFeedback = "";
      render();
      return;
    }
    const composer = host.querySelector("[data-review-notes-composer]");
    composer?.querySelectorAll(".review-notes__alert").forEach(element => element.remove());
    const state = composer?.querySelector<HTMLElement>("#review-notes-composer-state");
    const reason = invalid(currentDraft);
    if (state) state.textContent = dirty() ? reason ?? "Not saved yet." : currentDraft.original ? "No changes to save." : "Write a note to save it.";
    const textarea = composer?.querySelector("textarea");
    if (dirty() && reason) textarea?.setAttribute("aria-invalid", "true"); else textarea?.removeAttribute("aria-invalid");
    const saveButton = composer?.querySelector<HTMLButtonElement>('[data-review-note-action="save"], [data-review-note-action="retry"]');
    if (saveButton) { saveButton.dataset.reviewNoteAction = "save"; saveButton.textContent = "Save note"; saveButton.disabled = !dirty() || reason !== undefined; }
    const exportButton = host.querySelector<HTMLButtonElement>('[data-review-note-action="export"]');
    if (exportButton) exportButton.disabled = saved.length === 0 && !dirty();
    const cancelButton = composer?.querySelector<HTMLButtonElement>('[data-review-note-action="cancel-edit"]');
    if (cancelButton) cancelButton.disabled = !currentDraft.original && !dirty();
  }
  const input = (event: Event): void => {
    if (busy || !draft) return;
    const element = event.target;
    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement)) return;
    const field = element.dataset.reviewNoteField;
    if (field === "body") draft.body = element.value;
    else if (field === "device") draft.deviceLabel = element.value;
    else if (field === "target") draft.targetId = element.value || null;
    else return;
    updateComposer(draft);
  };
  const change = (event: Event): void => {
    const element = event.target;
    if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement) || busy) return;
    if (element instanceof HTMLInputElement && element.hasAttribute("data-review-notes-file")) {
      const files = element.files ? Array.from(element.files) : []; if (files.length > 0) void readFiles(files); return;
    }
    const noteId = element.dataset.reviewNoteChoice;
    const ackId = element.dataset.reviewNoteAck;
    if (noteId) {
      if (element.value === "undecided") choices.delete(noteId); else choices.set(noteId, element.value as ReviewNotesConflictChoice);
      importPreview(); render();
    } else if (ackId && element instanceof HTMLInputElement) {
      if (element.checked) acknowledged.add(ackId); else acknowledged.delete(ackId);
      importPreview(); render();
    } else input(event);
  };
  const click = (event: Event): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("[data-review-note-action]");
    if (!button || !host.contains(button) || button.disabled || disposed) return;
    const action = button.dataset.reviewNoteAction;
    if (action === "cancel-export" || action === "cancel-discard") { dismissDialog(); return; }
    if (action === "confirm-discard") { const next = discardAction; discardAction = undefined; next?.(); return; }
    if (action === "cancel-import" && importState.kind === "reading") {
      fileEpoch++; importState = { kind: "closed" }; imported = undefined; preview = undefined;
      importSourceLabel = "the selected file"; render(); return;
    }
    if (busy) return;
    if (action === "reopen") { availability = "loading"; render(); void refresh(); }
    else if (action === "save" || action === "retry") {
      if (availability === "unavailable") void refresh().then(() => save()); else void save();
    }
    else if (action === "copy" && draft) {
      const text = draft.body;
      const copiedDraft = draft;
      void Promise.resolve().then(() => {
        if (!options.copyText) throw new Error("Clipboard unavailable");
        return options.copyText(text);
      }).then(() => { if (draft === copiedDraft && draft.body === text) { copied = "copied"; render(); } }, () => { if (draft === copiedDraft && draft.body === text) { copied = "failed"; render(); } });
    } else if (action === "cancel-edit" && draft) requestDiscard(() => {
      draft = freshDraft(draft!.context); saveFailure = ""; void refresh();
    }, action);
    else if (action === "edit") {
      const note = saved.find(record => record.note.noteId === button.dataset.reviewNoteId)?.note;
      if (note && context) requestDiscard(() => {
        const captured = { ...context!, styleId: note.styleId, reviewedRevisionHash: note.reviewedRevisionHash,
          styleLabel: card(note).styleLabel, revisionLabel: card(note).revisionLabel,
          targetChoices: sameId(note.styleId, context!.styleId) && note.reviewedRevisionHash === context!.reviewedRevisionHash ? context!.targetChoices : [] };
        draft = { context: captured, original: note, body: note.body, targetId: targetIdFor(note, captured), deviceLabel: note.deviceLabel ?? "" };
        saveFailure = ""; copied = undefined; render(); host.querySelector<HTMLTextAreaElement>("textarea")!.focus();
      }, action);
    } else if (action === "delete") {
      const note = saved.find(record => record.note.noteId === button.dataset.reviewNoteId)?.note;
      if (note && context) requestDiscard(() => { void mutation(async () => {
        await (await connection()).delete(note.projectId, note.noteId, note.contentHash);
        if (disposed) return;
        if (draft?.original?.noteId === note.noteId) draft = freshDraft(context!);
        notice = "Note removed. Use Undo to restore it."; await reloadCommitted();
      }, error => { notice = message(error); }); }, action);
    } else if (action === "rollback" && receipts[0]) void mutation(async () => {
      await (await connection()).rollback(receipts[0].receiptId);
      if (disposed) return;
      notice = "Last notes change undone."; await reloadCommitted();
    }, error => { notice = message(error); });
    else if (action === "export" || action === "prepare-export") void exportNotes(undefined, action);
    else if (action === "export-part") {
      const partIndex = Number(button.dataset.reviewNotePartIndex);
      if (Number.isInteger(partIndex) && partIndex >= 0) void downloadPart(partIndex);
    }
    else if (action === "save-and-export") {
      const returningContext = saveFirstContext;
      saveFirst = false; saveFirstContext = undefined; render();
      void save().then(ok => { if (ok) return exportNotes(returningContext); });
    } else if (action === "import") { importState = { kind: "choose" }; render(); }
    else if (action === "cancel-import") {
      fileEpoch++; importState = { kind: "closed" }; imported = undefined; preview = undefined;
      importSourceLabel = "the selected file"; render();
    }
    else if (action === "apply-import") void applyImport();
    else if (action === "refresh-import" && imported && context) void mutation(async () => {
      const records = await (await connection()).list(context!.projectId);
      if (disposed) return;
      preview = previewReviewNotesImport({ projectId: context!.projectId, files: imported!, current: records, resolveTarget: context!.resolveTarget });
      choices.clear(); acknowledged.clear(); importPreview();
    }, error => importPreview("failed", message(error)));
  };
  const beforeUnload = (event: BeforeUnloadEvent): void => { if (dirty()) { event.preventDefault(); event.returnValue = ""; } };
  host.addEventListener("input", input); host.addEventListener("change", change); host.addEventListener("click", click);
  window.addEventListener("beforeunload", beforeUnload);
  render();
  return {
    refresh, hasUnsavedChanges: dirty,
    moveTo(parent): void {
      if (disposed || host.parentElement === parent) return;
      // Leaving a hidden ancestor cannot leave a native modal in its old top
      // layer. Keep its pending action, then reopen it in the active surface.
      relocating = true;
      host.querySelector<HTMLDialogElement>("dialog[open]")?.close();
      parent.append(host);
      render();
      relocating = false;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true; epoch++; fileEpoch++; store?.close();
      host.querySelectorAll("dialog[open]").forEach(element => (element as HTMLDialogElement).close());
      host.removeEventListener("input", input); host.removeEventListener("change", change); host.removeEventListener("click", click);
      window.removeEventListener("beforeunload", beforeUnload);
    },
  };
}
