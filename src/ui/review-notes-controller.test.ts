// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { Blob as NodeBlob } from "node:buffer";
import { IDBDatabase, IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReviewNotesController, type ReviewNotesContext } from "./review-notes-controller";
import { createReviewNote, parseReviewNotesFile, serializeReviewNotes, REVIEW_NOTES_MAX_BYTES, reviewNoteContent, reviewNoteIdKey, type ReviewNote } from "./review-notes";
import { openReviewNotesStore, REVIEW_NOTES_DATABASE_NAME, REVIEW_NOTES_DATABASE_VERSION } from "./review-notes-store";

const crypto = webcrypto as unknown as Crypto;
const PROJECT = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const STYLE = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const OTHER_PROJECT = "cccccccc-dddd-4eee-9fff-aaaaaaaaaaaa";
const id = (n: number) => `33333333-3333-4333-8333-${String(n).padStart(12, "0")}`;
const REV = "a".repeat(64);
const TIME = "2026-10-01T09:00:00.000Z";
const context = (): ReviewNotesContext => ({ projectId: PROJECT, projectLabel: "Project A", styleId: STYLE, styleLabel: "Style A", reviewedRevisionHash: REV, canCompose: true,
  revisionLabel: "Revision 1", targetChoices: [{ targetId: "front", label: "Front", pieceRole: "front" }],
  resolveTarget: () => ({ styleKnown: true, revision: "current", targetKnown: true }) });
const note = (n: number, changes: Partial<Parameters<typeof createReviewNote>[0]> = {}) => createReviewNote({ noteId: id(n), projectId: PROJECT,
  styleId: STYLE, reviewedRevisionHash: REV, body: "Original", createdAt: TIME, updatedAt: TIME, ...changes }, crypto);
let host: HTMLElement;
let factory: IDBFactory;
let controller: ReturnType<typeof createReviewNotesController>;
let current: ReviewNotesContext | null;
let download: ReturnType<typeof vi.fn>;
let nextId: number;
let oversizedUtf8Notes: ReviewNote[];
const q = <T extends Element = HTMLElement>(selector: string): T => { const element = host.querySelector<T>(selector); if (!element) throw new Error(`Missing ${selector}\n${host.textContent}`); return element; };
const button = (action: string) => q<HTMLButtonElement>(`[data-review-note-action="${action}"]`);
const click = (action: string) => button(action).click();
const body = () => q<HTMLTextAreaElement>('textarea[data-review-note-field="body"]');
const input = (text: string) => { const el = body(); el.value = text; el.dispatchEvent(new Event("input", { bubbles: true })); };
const wait = async (assertion: () => void) => vi.waitFor(assertion, { timeout: 3000, interval: 10 });
const open = async () => { controller = createReviewNotesController({ host, getContext: () => current, download, storeOptions: { factory: factory as unknown as globalThis.IDBFactory, crypto }, now: () => TIME, idFactory: () => id(nextId++) }); await controller.refresh(); };
const readStore = async () => { const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); const notes = await db.list(PROJECT); db.close(); return notes; };
const readReceipts = async () => { const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); const receipts = await db.listReceipts(PROJECT); db.close(); return receipts; };
const seedNotesDirectly = async (notes: readonly ReviewNote[]) => {
  const initialized = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); initialized.close();
  const request = factory.open(REVIEW_NOTES_DATABASE_NAME, REVIEW_NOTES_DATABASE_VERSION);
  const raw = await new Promise<IDBDatabase>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise<void>((resolve, reject) => {
    const transaction = raw.transaction("notes", "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not seed review notes."));
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not seed review notes."));
    const records = transaction.objectStore("notes");
    for (const value of notes) records.put({ projectKey: value.projectId.toLowerCase(), noteKey: reviewNoteIdKey(value.noteId), note: value });
  });
  raw.close();
};
const openWithCrypto = async (provider: Crypto) => {
  controller = createReviewNotesController({ host, getContext: () => current, download, storeOptions: { factory: factory as unknown as globalThis.IDBFactory, crypto: provider }, now: () => TIME, idFactory: () => id(nextId++) });
  await controller.refresh();
};
const watchWrites = () => {
  const transaction = IDBDatabase.prototype.transaction; let writes = 0;
  vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) {
    if (args[1] === "readwrite") writes++;
    return transaction.apply(this, args);
  });
  return () => writes;
};
const savedNoteDigestGate = (noteId: string) => {
  let armed = false;
  let reached!: () => void;
  const arrived = new Promise<void>(resolve => { reached = resolve; });
  let resumed!: () => void;
  const digestResumed = new Promise<void>(resolve => { resumed = resolve; });
  let release!: () => void;
  let reject!: (error: Error) => void;
  const gate = new Promise<void>((resolve, fail) => { release = resolve; reject = fail; });
  const provider = {
    randomUUID: () => webcrypto.randomUUID(),
    subtle: {
      digest: async (...args: Parameters<SubtleCrypto["digest"]>) => {
        const input = new TextDecoder().decode(args[1]);
        if (armed && input.includes(noteId)) {
          armed = false;
          reached();
          try {
            await gate;
            return await webcrypto.subtle.digest(args[0], args[1] as Parameters<typeof webcrypto.subtle.digest>[1]);
          } finally { resumed(); }
        }
        return webcrypto.subtle.digest(args[0], args[1] as Parameters<typeof webcrypto.subtle.digest>[1]);
      },
    },
  } as unknown as Crypto;
  return { provider, arm: () => { armed = true; }, arrived, digestResumed, release, reject };
};
const fakeFile = (bytes: Uint8Array, size = bytes.byteLength) => ({ size, arrayBuffer: async () => { const copy = new ArrayBuffer(bytes.byteLength); new Uint8Array(copy).set(bytes); return copy; } });
const sendFile = async (bytes: Uint8Array, size = bytes.byteLength) => { click("import"); const el = q<HTMLInputElement>("[data-review-notes-file]"); Object.defineProperty(el, "files", { configurable: true, value: [fakeFile(bytes, size)] }); el.dispatchEvent(new Event("change", { bubbles: true })); };
const sendFiles = async (files: readonly { bytes: Uint8Array; size?: number }[]) => { click("import"); const el = q<HTMLInputElement>("[data-review-notes-file]"); Object.defineProperty(el, "files", { configurable: true, value: files.map(file => fakeFile(file.bytes, file.size)) }); el.dispatchEvent(new Event("change", { bubbles: true })); };
const fileOf = async (notes: ReviewNote[]) => new TextEncoder().encode(await serializeReviewNotes(PROJECT, notes, crypto));

beforeAll(async () => {
  oversizedUtf8Notes = await Promise.all(Array.from({ length: 65 }, (_, index) => note(index + 100, { body: "🧵".repeat(4000) })));
});

beforeEach(() => {
  host = document.createElement("div"); document.body.append(host); factory = new IDBFactory(); current = context(); nextId = 1;
  download = vi.fn(async () => true);
  vi.stubGlobal("crypto", crypto); vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal("TextDecoder", TextDecoder); vi.stubGlobal("TextEncoder", TextEncoder);
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); this.querySelector<HTMLElement>("button")?.focus(); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
});
afterEach(() => { controller?.dispose(); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("review notes controller with real store and format", () => {
  it("does not steal focus from another workspace control when notes refresh", async () => {
    await open();
    const outside = document.createElement("button");
    outside.textContent = "Save Brand Profile";
    document.body.append(outside);
    try {
      outside.focus();
      expect(document.activeElement).toBe(outside);
      await controller.refresh();
      expect(document.activeElement).toBe(outside);
    } finally {
      outside.remove();
    }
  });

  it("preserves raw Unicode and HTML, focus and caret through typing, save, reopen, delete and undo", async () => {
    await open(); const text = "  🧵 <b>hem</b>\n keep  "; const el = body(); el.focus(); input(text); el.setSelectionRange(3, 3);
    expect(body()).toBe(el); expect(document.activeElement).toBe(el); expect(el.selectionStart).toBe(3); expect(controller.hasUnsavedChanges()).toBe(true);
    click("save"); await wait(() => expect(host.textContent).toContain("Note saved on this device."));
    expect((await readStore())[0].note.body).toBe(text); expect(host.querySelector("b")).toBeNull(); expect(controller.hasUnsavedChanges()).toBe(false);
    controller.dispose(); await open(); expect(host.textContent).toContain(text.trim());
    click("delete"); await wait(() => expect(host.textContent).toContain("Note removed.")); expect(await readStore()).toHaveLength(0);
    click("rollback"); await wait(() => expect(host.textContent).toContain("Last notes change undone.")); expect((await readStore())[0].note.body).toBe(text);
  });
  it("enforces Unicode character and device limits without losing raw input", async () => {
    await open(); input("🧵".repeat(4000)); expect(button("save").disabled).toBe(false);
    input("🧵".repeat(4001)); expect(button("save").disabled).toBe(true); expect(body().value).toBe("🧵".repeat(4001));
    input("  "); expect(button("save").disabled).toBe(true); expect(body().value).toBe("  ");
    input("valid"); const device = q<HTMLInputElement>('[data-review-note-field="device"]'); device.value = "x".repeat(81); device.dispatchEvent(new Event("input", { bubbles: true }));
    expect(button("save").disabled).toBe(true); expect(device.value).toHaveLength(81);
  });
  it("keeps draft bound to its original context and confirms discard with Escape and focus return", async () => {
    await open(); input("Do not move this"); const before = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(before); expect(before.defaultPrevented).toBe(true);
    current = { ...context(), projectLabel: "Project B", styleId: id(9), styleLabel: "Style B" }; await controller.refresh();
    expect(body().value).toBe("Do not move this"); expect(host.textContent).toContain("Project A · Style A"); expect(host.textContent).toContain("unsaved note still belongs");
    button("cancel-edit").focus(); click("cancel-edit"); const dialog = q<HTMLDialogElement>('dialog[data-review-notes-dialog="discard"]'); expect(dialog.open).toBe(true);
    dialog.dispatchEvent(new Event("cancel", { cancelable: true })); expect(body().value).toBe("Do not move this"); expect(document.activeElement).toBe(button("cancel-edit"));
    click("cancel-edit"); click("confirm-discard"); await wait(() => expect(host.textContent).toContain("Project B · Style B")); expect(body().value).toBe("");
    const after = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(after); expect(after.defaultPrevented).toBe(false);
  });
  it("uses the save-first modal, preserves cancelled drafts and exports a real parseable blob", async () => {
    await open(); input("Review 🧵"); button("export").focus(); click("export"); expect(q<HTMLDialogElement>('dialog[data-review-notes-dialog="save-first"]').open).toBe(true);
    click("cancel-export"); expect(body().value).toBe("Review 🧵"); expect(download).not.toHaveBeenCalled(); expect(document.activeElement).toBe(button("export"));
    click("export"); click("save-and-export"); await wait(() => expect(download).toHaveBeenCalledTimes(1));
    await wait(() => expect(q<HTMLElement>("[data-review-notes-export-feedback]").textContent).toBe("Notes file ready to transfer."));
    const [blob, name] = download.mock.calls[0] as unknown as [NodeBlob, string]; expect(name).toBe(`infinidrip-${PROJECT}-review-notes.json`);
    const parsed = await parseReviewNotesFile(await blob.text(), crypto); expect(parsed.notes.map(n => n.body)).toEqual(["Review 🧵"]);
  });
  it("keeps project notes returnable without a saved active revision and does not compose a new note", async () => {
    const original = await note(41, { styleId: id(42), reviewedRevisionHash: "c".repeat(64), body: "Earlier saved note" });
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(original, null); db.close();
    current = { ...context(), reviewedRevisionHash: null, revisionLabel: "No saved revision yet", canCompose: false };
    await open();
    expect(host.textContent).toContain("Earlier saved note");
    expect(host.querySelector("textarea")).toBeNull();
    expect(host.querySelector('[data-review-note-action="save"]')).toBeNull();
    expect(button("export").disabled).toBe(false);
    expect(button("import")).not.toBeNull();
    click("export"); await wait(() => expect(download).toHaveBeenCalledTimes(1));
    const [blob] = download.mock.calls[0] as unknown as [NodeBlob, string];
    const returned = await parseReviewNotesFile(await blob.text(), crypto);
    expect(returned.projectId).toBe(PROJECT);
    expect(returned.notes).toEqual([original]);
    expect(returned.notes[0]).toMatchObject({ styleId: id(42), reviewedRevisionHash: "c".repeat(64) });
  });

  it("previews returned sidecars together and applies conflicts and additions in one receipt", async () => {
    const desktop = await note(43, { body: "Desktop version" });
    const returned = await note(43, { body: "Phone version", baseNoteHash: "9".repeat(64) });
    const added = await note(44, { body: "Second part addition" });
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(desktop, null); db.close();
    await open();
    await sendFiles([{ bytes: await fileOf([returned]) }, { bytes: await fileOf([added]) }]);
    await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull());
    expect(host.textContent).toContain("Returned notes from 2 selected files");
    expect(host.querySelectorAll('[data-review-note-row="conflict"]')).toHaveLength(1);
    expect(host.querySelectorAll('[data-review-note-row="add"]')).toHaveLength(1);
    const select = q<HTMLSelectElement>("[data-review-note-choice]"); select.value = "use-returned"; select.dispatchEvent(new Event("change", { bubbles: true }));
    const transaction = IDBDatabase.prototype.transaction; let writes = 0;
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) {
      if (args[1] === "readwrite") writes++;
      return transaction.apply(this, args);
    });
    click("apply-import"); await wait(() => expect(host.textContent).toContain("Returned notes imported"));
    expect(writes).toBe(1);
    expect((await readStore()).map(record => record.note.body).sort()).toEqual(["Phone version", "Second part addition"]);
    const imports = (await readReceipts()).filter(receipt => receipt.kind === "import");
    expect(imports).toHaveLength(1);
    expect(imports[0]!.changes.map(change => change.noteId).sort()).toEqual([id(43), id(44)]);
  });
  it("returns an oversized UTF-8 collection as individually downloadable, parseable parts", async () => {
    const saved = oversizedUtf8Notes;
    await seedNotesDirectly(saved);
    await open();
    click("export");
    await wait(() => expect(host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(2));
    expect(download).not.toHaveBeenCalled();
    const stalePart = document.createElement("button");
    stalePart.dataset.reviewNoteAction = "export-part"; stalePart.dataset.reviewNotePartIndex = "999";
    host.append(stalePart); stalePart.click(); stalePart.remove();
    expect(download).not.toHaveBeenCalled();
    expect([...host.querySelectorAll<HTMLElement>("[data-review-notes-export-part]")].map(row => row.textContent)).toEqual([
      expect.stringContaining("Project notes · Part 1 of 2"),
      expect.stringContaining("Project notes · Part 2 of 2"),
    ]);
    const rows = [...host.querySelectorAll<HTMLElement>("[data-review-notes-export-part]")];
    expect(rows.map(row => row.textContent)).toEqual([
      expect.stringMatching(/\d+ notes? · [\d.]+ KiB · JSON/),
      expect.stringMatching(/\d+ notes? · [\d.]+ KiB · JSON/),
    ]);
    const transaction = IDBDatabase.prototype.transaction; let writes = 0;
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) {
      if (args[1] === "readwrite") writes++;
      return transaction.apply(this, args);
    });
    download.mockResolvedValueOnce(false);
    q<HTMLButtonElement>('[data-review-note-action="export-part"][data-review-note-part-index="0"]').focus();
    q<HTMLButtonElement>('[data-review-note-action="export-part"][data-review-note-part-index="0"]').click();
    await wait(() => expect(download).toHaveBeenCalledTimes(1));
    await wait(() => expect(q<HTMLElement>("[data-review-notes-export-feedback]").textContent).toBe("Download of part 1 cancelled. Saved notes are unchanged."));
    expect(host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(2);
    expect(host.textContent).not.toContain("All parts downloaded");
    expect((document.activeElement as HTMLElement).dataset.reviewNotePartIndex).toBe("0");
    expect(writes).toBe(0);
    const firstPart = q<HTMLButtonElement>('[data-review-note-action="export-part"][data-review-note-part-index="0"]');
    firstPart.focus(); firstPart.click();
    await wait(() => expect(download).toHaveBeenCalledTimes(2));
    await wait(() => expect(q<HTMLElement>("[data-review-notes-export-feedback]").textContent).toBe("Part 1 ready to transfer."));
    await wait(() => expect(q<HTMLButtonElement>('[data-review-note-action="export-part"][data-review-note-part-index="1"]').disabled).toBe(false));
    expect((document.activeElement as HTMLElement).dataset.reviewNotePartIndex).toBe("0");
    download.mockRejectedValueOnce(new Error("Part download failed"));
    q<HTMLButtonElement>('[data-review-note-action="export-part"][data-review-note-part-index="1"]').click();
    await wait(() => expect(host.querySelector('[role="alert"]')?.textContent).toContain("Part download failed"));
    // Only the delivered part records which versions were sent; the failed one writes nothing and no note changes.
    expect(writes).toBe(1);
    expect((await readStore()).map(record => record.note.contentHash).sort()).toEqual(saved.map(value => value.contentHash).sort());
    expect(await readReceipts()).toHaveLength(0);
    const secondPart = q<HTMLButtonElement>('[data-review-note-action="export-part"][data-review-note-part-index="1"]');
    secondPart.focus(); secondPart.click();
    await wait(() => expect(download).toHaveBeenCalledTimes(4));
    // The part is finished once its sent versions are recorded; the composer ignores input until then.
    await wait(() => expect(q<HTMLElement>("[data-review-notes-export-feedback]").textContent).toBe("Part 2 ready to transfer."));
    const downloads = download.mock.calls as unknown as [NodeBlob, string][];
    expect(downloads.map(([, name]) => name)).toEqual([
      `infinidrip-${PROJECT}-review-notes-part-1-of-2.json`,
      `infinidrip-${PROJECT}-review-notes-part-1-of-2.json`,
      `infinidrip-${PROJECT}-review-notes-part-2-of-2.json`,
      `infinidrip-${PROJECT}-review-notes-part-2-of-2.json`,
    ]);
    const texts = await Promise.all([downloads[1]!, downloads[3]!].map(async ([blob]) => blob.text()));
    const returnedSizes = texts.map(text => new TextEncoder().encode(text).byteLength);
    expect(returnedSizes.reduce((total, size) => total + size, 0)).toBeGreaterThan(REVIEW_NOTES_MAX_BYTES);
    expect(returnedSizes.every(size => size <= REVIEW_NOTES_MAX_BYTES)).toBe(true);
    const parsed = await Promise.all(texts.map(text => parseReviewNotesFile(text, crypto)));
    expect(parsed).toHaveLength(2);
    const returnedIds = parsed.flatMap(file => file.notes.map(value => value.noteId));
    expect(returnedIds.sort()).toEqual(saved.map(value => value.noteId).sort());
    expect(new Set(returnedIds.map(value => value.toLowerCase())).size).toBe(saved.length);

    input("Retain this draft while prepared files are invalidated");
    expect(host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(0);
    expect(body().value).toBe("Retain this draft while prepared files are invalidated");
    click("cancel-edit"); click("confirm-discard"); await wait(() => expect(body().value).toBe(""));
  }, 20_000);
  it("invalidates prepared parts when the refreshed project note list changes in another window", async () => {
    await seedNotesDirectly(oversizedUtf8Notes);
    await open();
    click("export");
    await wait(() => expect(host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(2));

    const externalDb = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto });
    await externalDb.save(await note(900, { body: "Added in another window" }), null);
    externalDb.close();

    await controller.refresh();

    expect(host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(0);
    expect(host.textContent).toContain("Saved notes changed in another window. Prepare the notes files again before downloading.");
    expect(button("export").textContent).toBe("Return notes file");
    expect(button("export").disabled).toBe(false);
    expect((await readStore()).map(record => record.note.noteId)).toContain(id(900));
  });
  it("keeps prepared note parts when refresh sees the same saved collection", async () => {
    await seedNotesDirectly(oversizedUtf8Notes);
    await open();
    click("export");
    await wait(() => expect(host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(2));

    await controller.refresh();

    expect(host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(2);
    expect(host.textContent).not.toContain("Saved notes changed in another window.");
  });
  it("invalidates prepared note parts after a same-count edit in another window", async () => {
    await seedNotesDirectly(oversizedUtf8Notes);
    await open();
    click("export");
    await wait(() => expect(host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(2));

    const externalDb = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto });
    const saved = (await externalDb.list(PROJECT))[0];
    if (!saved) throw new Error("The seeded note collection was not available to the second window.");
    const edited = await createReviewNote({
      ...reviewNoteContent(saved.note),
      body: "Edited in another window",
      updatedAt: "2026-10-01T09:00:01.000Z",
    }, crypto);
    await externalDb.save(edited, saved.note.contentHash);
    externalDb.close();

    await controller.refresh();

    expect(host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(0);
    expect(host.textContent).toContain("Saved notes changed in another window. Prepare the notes files again before downloading.");
  });
  it("keeps a multi-file reimport idempotent when every selected note is already saved", async () => {
    const saved = [await note(171), await note(172)];
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto });
    await db.apply({ projectId: PROJECT, expected: [], writes: saved.map(value => ({ note: value })) });
    db.close();
    const receiptsBefore = (await readReceipts()).length;
    await open();
    await sendFiles([{ bytes: await fileOf([saved[0]!]) }, { bytes: await fileOf([saved[1]!]) }]);
    await wait(() => expect(host.textContent).toContain("No new changes to import."));
    expect(button("apply-import").disabled).toBe(true);
    expect((await readStore()).map(record => record.note.noteId).sort()).toEqual(saved.map(value => value.noteId).sort());
    expect((await readReceipts()).length).toBe(receiptsBefore);
    click("cancel-import");
  });
  it("reopens an unavailable store, then preserves a failed save and retries the actual transaction", async () => {
    const originalOpen = factory.open.bind(factory); let blocked = true; vi.spyOn(factory, "open").mockImplementation((...args) => { if (blocked) throw new DOMException("blocked", "InvalidStateError"); return originalOpen(...args); });
    await open(); expect(host.textContent).toContain("Notes can't be opened"); blocked = false; click("reopen"); await wait(() => expect(host.querySelector('textarea')).not.toBeNull());
    input("Keep this"); const tx = IDBDatabase.prototype.transaction; let fail = true;
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) { if (fail && args[1] === "readwrite") throw new DOMException("full", "QuotaExceededError"); return tx.apply(this, args); });
    click("save"); await wait(() => expect(host.textContent).toContain("Couldn't save")); expect(body().value).toBe("Keep this"); expect(await readStore()).toHaveLength(0);
    click("copy"); await wait(() => expect(host.textContent).toContain("Couldn't copy")); expect(body().value).toBe("Keep this"); fail = false; click("retry"); await wait(() => expect(host.textContent).toContain("Note saved")); expect((await readStore())[0].note.body).toBe("Keep this");
  });
  it("checks strict file inputs and cancels without writes", async () => {
    await open();
    click("import");
    const noSelection = q<HTMLInputElement>("[data-review-notes-file]");
    Object.defineProperty(noSelection, "files", { configurable: true, value: [] });
    noSelection.dispatchEvent(new Event("change", { bubbles: true }));
    expect(host.querySelector('[data-review-notes-import="choose"]')).not.toBeNull();
    click("cancel-import");
    await sendFile(new TextEncoder().encode("not json")); await wait(() => expect(host.textContent).toContain("This file can't be imported")); click("cancel-import");
    await sendFile(new Uint8Array([0xff])); await wait(() => expect(host.textContent).toContain("This file can't be imported")); click("cancel-import");
    await sendFile(new Uint8Array(), 1024 * 1024 + 1); await wait(() => expect(host.textContent).toContain("smaller than 1 MiB")); click("cancel-import");
    await sendFile(await fileOf([await note(2)])); await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull()); click("cancel-import"); expect(await readStore()).toHaveLength(0);
  });
  it("bounds a review-note batch before reading any bytes", async () => {
    await open();
    const files = await Promise.all(Array.from({ length: 32 }, async (_, index) => ({
      bytes: await fileOf([await note(index + 600)]), size: REVIEW_NOTES_MAX_BYTES / 2,
    })));
    await sendFiles(files);
    await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull());
    expect(await readStore()).toHaveLength(0);
    click("cancel-import");
    await sendFiles([...files, { bytes: new Uint8Array(), size: 0 }]);
    await wait(() => expect(host.textContent).toContain("up to 32 notes files and 16 MiB total"));
    click("cancel-import");
    await sendFiles([{ ...files[0]!, size: files[0]!.size + 1 }, ...files.slice(1)]);
    await wait(() => expect(host.textContent).toContain("up to 32 notes files and 16 MiB total"));
    expect(await readStore()).toHaveLength(0);
  });

  it("focuses the preview after selecting two returned files without writing notes", async () => {
    const returned = [await note(501), await note(502)];
    await open();
    const writes = watchWrites();
    click("import");
    const picker = q<HTMLInputElement>("[data-review-notes-file]");
    picker.focus();
    const files = await Promise.all(returned.map(async value => fakeFile(await fileOf([value]))));
    Object.defineProperty(picker, "files", { configurable: true, value: files });
    picker.dispatchEvent(new Event("change", { bubbles: true }));

    await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull());

    const heading = q<HTMLHeadingElement>('[data-review-notes-import-focus="preview"]');
    expect(heading.tabIndex).toBe(-1);
    expect(heading.textContent).toBe("Returned notes from 2 selected files");
    expect(document.activeElement).toBe(heading);
    expect(button("apply-import").disabled).toBe(false);
    expect(writes()).toBe(0);
    expect(await readStore()).toHaveLength(0);
    expect(await readReceipts()).toHaveLength(0);
  });

  it.each(["duplicate returned notes", "malformed JSON", "unreadable selected file"] as const)("focuses the selection error and leaves recovery available for %s", async scenario => {
    const saved = await note(503);
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto });
    await db.save(saved, null);
    db.close();
    await open();
    const writes = watchWrites();

    let files: readonly { size: number; arrayBuffer: () => Promise<ArrayBuffer> }[];
    let expectedError: string;
    if (scenario === "duplicate returned notes") {
      const returned = await note(504);
      const bytes = await fileOf([returned]);
      files = [fakeFile(bytes), fakeFile(bytes)];
      expectedError = "cannot be used";
    } else if (scenario === "malformed JSON") {
      files = [fakeFile(new TextEncoder().encode("not JSON"))];
      expectedError = "valid review-notes JSON";
    } else {
      files = [{ size: 1, arrayBuffer: () => Promise.reject<ArrayBuffer>(new Error("The selected file could not be read.")) }];
      expectedError = "The selected file could not be read.";
    }

    click("import");
    const picker = q<HTMLInputElement>("[data-review-notes-file]");
    picker.focus();
    Object.defineProperty(picker, "files", { configurable: true, value: files });
    picker.dispatchEvent(new Event("change", { bubbles: true }));

    await wait(() => expect(host.querySelector('[role="alert"]')).not.toBeNull());

    const alert = q<HTMLElement>('[data-review-notes-import-focus="error"]');
    const recoveryPicker = q<HTMLInputElement>("[data-review-notes-file]");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.tabIndex).toBe(-1);
    expect(alert.textContent).toContain(expectedError);
    expect(document.activeElement).toBe(alert);
    expect(recoveryPicker.isConnected).toBe(true);
    expect(recoveryPicker.disabled).toBe(false);
    expect(button("cancel-import").disabled).toBe(false);
    expect(writes()).toBe(0);
    expect((await readStore()).map(record => record.note)).toEqual([saved]);
    expect(await readReceipts()).toHaveLength(1);
  });

  it("keeps the chooser focused and saved notes unchanged after native cancellation", async () => {
    const saved = await note(505);
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto });
    await db.save(saved, null);
    db.close();
    await open();
    const writes = watchWrites();

    click("import");
    const picker = q<HTMLInputElement>("[data-review-notes-file]");
    picker.focus();
    picker.dispatchEvent(new Event("cancel"));

    expect(document.activeElement).toBe(picker);
    expect(host.querySelector('[data-review-notes-import="choose"]')).not.toBeNull();
    expect(host.querySelector('[data-review-notes-import="preview"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();

    Object.defineProperty(picker, "files", { configurable: true, value: [] });
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.activeElement).toBe(picker);
    expect(host.querySelector('[data-review-notes-import="choose"]')).not.toBeNull();
    expect(host.querySelector('[data-review-notes-import="preview"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(writes()).toBe(0);
    expect((await readStore()).map(record => record.note)).toEqual([saved]);
    expect(await readReceipts()).toHaveLength(1);
  });
  const beginCancelledListRead = async () => {
    const saved = await note(188);
    const returned = await note(189);
    const bytes = await fileOf([returned]);
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto });
    await db.save(saved, null); db.close();
    const gate = savedNoteDigestGate(saved.noteId);
    await openWithCrypto(gate.provider);
    const writes = watchWrites();
    gate.arm();
    click("import");
    const input = q<HTMLInputElement>("[data-review-notes-file]");
    Object.defineProperty(input, "files", { configurable: true, value: [fakeFile(bytes)] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => expect(host.querySelector('[data-review-notes-import="reading"]')).not.toBeNull());
    await gate.arrived;
    return { saved, gate, writes };
  };
  it("keeps a cancelled parsed import closed after stored-note verification completes", async () => {
    const { saved, gate, writes } = await beginCancelledListRead();
    click("cancel-import");
    gate.release();
    await gate.digestResumed;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(host.querySelector('[data-review-notes-import="closed"]')).not.toBeNull();
    expect(host.querySelector('[data-review-notes-import="preview"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(writes()).toBe(0);
    expect((await readStore()).map(record => record.note)).toEqual([saved]);
    expect(await readReceipts()).toHaveLength(1);
  });
  it("keeps a cancelled parsed import closed when stored-note verification fails", async () => {
    const { saved, gate, writes } = await beginCancelledListRead();
    click("cancel-import");
    gate.reject(new Error("Stored note verification failed after cancellation."));
    await gate.digestResumed;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(host.querySelector('[data-review-notes-import="closed"]')).not.toBeNull();
    expect(host.querySelector('[data-review-notes-import="choose"]')).toBeNull();
    expect(host.querySelector('[data-review-notes-import="preview"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(writes()).toBe(0);
    expect((await readStore()).map(record => record.note)).toEqual([saved]);
    expect(await readReceipts()).toHaveLength(1);
  });
  it("treats a missing FileList as no selection", async () => {
    await open();
    const writes = watchWrites();
    click("import");
    const input = q<HTMLInputElement>("[data-review-notes-file]");
    Object.defineProperty(input, "files", { configurable: true, value: null });
    expect(input.files).toBeNull();
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(host.querySelector('[data-review-notes-import="choose"]')).not.toBeNull();
    expect(host.querySelector('[data-review-notes-import="reading"]')).toBeNull();
    expect(host.querySelector('[data-review-notes-import="preview"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(writes()).toBe(0);
    expect(await readStore()).toHaveLength(0);
    expect(await readReceipts()).toHaveLength(0);
  });
  it("ignores successful or failed file reads that finish after disposal", async () => {
    const bytes = await fileOf([await note(187)]);
    let finishRead!: (value: ArrayBuffer) => void;
    await open(); click("import");
    const successful = q<HTMLInputElement>("[data-review-notes-file]");
    Object.defineProperty(successful, "files", { configurable: true, value: [{ size: bytes.byteLength, arrayBuffer: () => new Promise<ArrayBuffer>(resolve => { finishRead = resolve; }) }] });
    successful.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => expect(host.querySelector('[data-review-notes-import="reading"]')).not.toBeNull());
    controller.dispose();
    finishRead(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(host.querySelector('[data-review-notes-import="preview"]')).toBeNull();

    let failRead!: (error: Error) => void;
    await open(); click("import");
    const failing = q<HTMLInputElement>("[data-review-notes-file]");
    Object.defineProperty(failing, "files", { configurable: true, value: [{ size: 1, arrayBuffer: () => new Promise<ArrayBuffer>((_resolve, reject) => { failRead = reject; }) }] });
    failing.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => expect(host.querySelector('[data-review-notes-import="reading"]')).not.toBeNull());
    controller.dispose();
    failRead(new Error("Late file read failure"));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(host.querySelector('[data-review-notes-import="preview"]')).toBeNull();
  });
  it("rejects a malformed, oversize, foreign or duplicate member for the whole selected set", async () => {
    const existing = await note(70, { body: "Keep the desktop note" });
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(existing, null); db.close();
    await open();
    const valid = await fileOf([await note(71)]);
    const invalidJson = new TextEncoder().encode("not JSON");
    const foreign = await note(72, { projectId: OTHER_PROJECT });
    const foreignFile = new TextEncoder().encode(await serializeReviewNotes(OTHER_PROJECT, [foreign], crypto));
    const duplicate = await note(71, { noteId: id(71).toUpperCase() });
    const duplicateFile = await fileOf([duplicate]);
    const rejectedSet = async (files: readonly { bytes: Uint8Array; size?: number }[], message: string): Promise<void> => {
      await sendFiles(files);
      await wait(() => expect(host.querySelector('[role="alert"]')?.textContent).toContain(message));
      expect(host.querySelector('[data-review-notes-import="preview"]')).toBeNull();
      expect((await readStore()).map(record => record.note.noteId)).toEqual([existing.noteId]);
      expect(await readReceipts()).toHaveLength(1);
      click("cancel-import");
    };
    await rejectedSet([{ bytes: valid }, { bytes: invalidJson }], "valid review-notes JSON");
    await rejectedSet([{ bytes: valid }, { bytes: new Uint8Array(), size: 1024 * 1024 + 1 }], "smaller than 1 MiB each");
    await rejectedSet([{ bytes: valid }, { bytes: foreignFile }], "different project");
    await rejectedSet([{ bytes: valid }, { bytes: duplicateFile }], "cannot be used");
  });
  it("cancels a multi-file read without preview, note writes or receipt changes", async () => {
    await open();
    click("import");
    const el = q<HTMLInputElement>("[data-review-notes-file]");
    const valid = await fileOf([await note(73)]);
    let release!: (value: ArrayBuffer) => void;
    const pending = new Promise<ArrayBuffer>(resolve => { release = resolve; });
    Object.defineProperty(el, "files", { configurable: true, value: [fakeFile(valid), { size: 1, arrayBuffer: () => pending }] });
    el.dispatchEvent(new Event("change", { bubbles: true }));
    expect(host.querySelector('[data-review-notes-import="reading"]')).not.toBeNull();
    click("cancel-import");
    release(valid.buffer.slice(valid.byteOffset, valid.byteOffset + valid.byteLength) as ArrayBuffer);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(host.querySelector('[data-review-notes-import="closed"]')).not.toBeNull();
    expect(await readStore()).toHaveLength(0);
    expect(await readReceipts()).toHaveLength(0);
  });
  it("requires explicit unresolved acknowledgement, imports, undoes and treats reimport as unchanged", async () => {
    current = { ...context(), resolveTarget: () => ({ styleKnown: true, revision: "unknown", targetKnown: false }) }; await open(); const bytes = await fileOf([await note(2, { pieceRole: "front" })]);
    await sendFile(bytes); await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull()); expect(button("apply-import").disabled).toBe(true);
    const ack = q<HTMLInputElement>('[data-review-note-ack]'); ack.checked = true; ack.dispatchEvent(new Event("change", { bubbles: true })); expect(button("apply-import").disabled).toBe(false);
    click("apply-import"); await wait(() => expect(host.textContent).toContain("Returned notes imported")); expect(await readStore()).toHaveLength(1);
    await sendFile(bytes); await wait(() => expect(host.textContent).toContain("No new changes to import")); expect(button("apply-import").disabled).toBe(true); click("cancel-import");
    click("rollback"); await wait(() => expect(host.textContent).toContain("Last notes change undone")); expect(await readStore()).toHaveLength(0);
  });
  it.each(["keep-desktop", "use-returned", "keep-both"] as const)("handles conflict choice %s against the real saved store", async (choice) => {
    const desktop = await note(3, { body: "Desktop edit" }); const returned = await note(3, { body: "Returned edit", baseNoteHash: "b".repeat(64) });
    const store = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await store.save(desktop, null); store.close();
    await open(); const bytes = await fileOf([returned]); await sendFile(bytes);
    await wait(() => expect(host.querySelector('[data-review-note-row="conflict"]')).not.toBeNull());
    expect(host.textContent).toContain("Desktop edit"); expect(host.textContent).toContain("Returned edit"); expect(button("apply-import").disabled).toBe(true);
    const select = q<HTMLSelectElement>('[data-review-note-choice]'); select.value = choice; select.dispatchEvent(new Event("change", { bubbles: true }));
    if (choice === "keep-desktop") { expect(button("apply-import").disabled).toBe(true); expect((await readStore())[0].note.body).toBe("Desktop edit"); return; }
    click("apply-import"); await wait(() => expect(host.textContent).toContain("Returned notes imported"));
    const stored = await readStore(); expect(stored.map(item => item.note.body).sort()).toEqual(choice === "keep-both" ? ["Desktop edit", "Returned edit"] : ["Returned edit"]);
    await sendFile(bytes); await wait(() => expect(host.textContent).toContain("No new changes to import")); expect(button("apply-import").disabled).toBe(true);
  });
  it("refuses a stale import, retains preview and refreshes the comparison", async () => {
    await open(); const bytes = await fileOf([await note(4, { body: "Incoming" })]); await sendFile(bytes);
    await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull());
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(await note(5, { body: "Another window" }), null); db.close();
    click("apply-import"); await wait(() => expect(host.textContent).toContain("Couldn't import these notes")); expect(host.textContent).toContain("Incoming");
    expect((await readStore()).map(record => record.note.body)).toEqual(["Another window"]);
    click("refresh-import"); await wait(() => expect(host.textContent).not.toContain("Couldn't import these notes")); expect(button("apply-import").disabled).toBe(false);
    click("apply-import"); await wait(() => expect(host.textContent).toContain("Returned notes imported")); expect((await readStore()).map(record => record.note.body).sort()).toEqual(["Another window", "Incoming"]);
  });
  it("keeps a stale multi-file apply atomic and retains the complete preview", async () => {
    const desktop = await note(74, { body: "Desktop original" });
    const returned = await note(74, { body: "Phone update", baseNoteHash: "9".repeat(64) });
    const added = await note(75, { body: "Other part addition" });
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(desktop, null); db.close();
    await open();
    await sendFiles([{ bytes: await fileOf([returned]) }, { bytes: await fileOf([added]) }]);
    await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull());
    const choice = q<HTMLSelectElement>("[data-review-note-choice]"); choice.value = "use-returned"; choice.dispatchEvent(new Event("change", { bubbles: true }));
    const concurrent = await note(74, { body: "Concurrent desktop edit" });
    const external = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await external.save(concurrent, desktop.contentHash); external.close();
    click("apply-import"); await wait(() => expect(host.textContent).toContain("Couldn't import these notes"));
    expect(host.textContent).toContain("Phone update"); expect(host.textContent).toContain("Other part addition");
    expect((await readStore()).map(record => record.note.body)).toEqual(["Concurrent desktop edit"]);
    expect((await readReceipts()).filter(receipt => receipt.kind === "import")).toHaveLength(0);
  });
  it("does not export after a failed save and keeps the exact draft for retry", async () => {
    await open(); input("Unsaved raw 🧵"); const tx = IDBDatabase.prototype.transaction;
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) { if (args[1] === "readwrite") throw new DOMException("full", "QuotaExceededError"); return tx.apply(this, args); });
    click("export"); click("save-and-export"); await wait(() => expect(host.textContent).toContain("Couldn't save")); expect(body().value).toBe("Unsaved raw 🧵"); expect(download).not.toHaveBeenCalled(); expect(await readStore()).toHaveLength(0);
  });
  it("rejects other project files before writes and ignores cancelled pending file reads", async () => {
    await open(); const other = "eeeeeeee-dddd-4ccc-bbbb-aaaaaaaaaaaa";
    const foreign = await createReviewNote({ noteId: id(7), projectId: other, styleId: STYLE, reviewedRevisionHash: REV, body: "Foreign", createdAt: TIME, updatedAt: TIME }, crypto);
    const foreignBytes = new TextEncoder().encode(await serializeReviewNotes(other, [foreign], crypto));
    await sendFile(foreignBytes); await wait(() => expect(host.textContent).toContain("This file can't be imported")); expect(await readStore()).toHaveLength(0); click("cancel-import");
    click("import"); const el = q<HTMLInputElement>("[data-review-notes-file]"); let release!: (value: ArrayBuffer) => void;
    const data = await fileOf([await note(8)]); const pending = new Promise<ArrayBuffer>(resolve => { release = resolve; });
    Object.defineProperty(el, "files", { configurable: true, value: [{ size: data.length, arrayBuffer: () => pending }] }); el.dispatchEvent(new Event("change", { bubbles: true }));
    click("cancel-import"); release(data.buffer as ArrayBuffer); await new Promise(resolve => setTimeout(resolve, 50)); expect(host.querySelector('[data-review-notes-import="closed"]')).not.toBeNull(); expect(await readStore()).toHaveLength(0);
  });
  it("ignores a pending file after disposal and removes the unload listener", async () => {
    await open(); input("dirty"); const before = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(before); expect(before.defaultPrevented).toBe(true);
    click("import"); const el = q<HTMLInputElement>("[data-review-notes-file]"); let release!: (value: ArrayBuffer) => void; const pending = new Promise<ArrayBuffer>(resolve => { release = resolve; });
    Object.defineProperty(el, "files", { configurable: true, value: [{ size: 1, arrayBuffer: () => pending }] }); el.dispatchEvent(new Event("change", { bubbles: true }));
    controller.dispose(); const snapshot = host.innerHTML; release(new Uint8Array([123]).buffer); await new Promise(resolve => setTimeout(resolve, 50)); expect(host.innerHTML).toBe(snapshot);
    const after = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(after); expect(after.defaultPrevented).toBe(false);
  });

  it("edits a saved target note, preserves its original hash anchor and can cancel cleanly", async () => {
    const original = await note(9, { body: "Original", pieceRole: "front", deviceLabel: "Tablet" });
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(original, null); db.close(); await open();
    click("edit"); expect(body().value).toBe("Original"); expect(q<HTMLSelectElement>('[data-review-note-field="target"]').value).toBe("front");
    expect(controller.hasUnsavedChanges()).toBe(false); expect(document.activeElement).toBe(body()); input("Changed"); click("save");
    await wait(() => expect(host.textContent).toContain("Note saved")); let saved = (await readStore())[0].note;
    expect(saved.body).toBe("Changed"); expect(saved.pieceRole).toBe("front"); expect(saved.baseNoteHash).toBe(original.contentHash); expect(saved.deviceLabel).toBe("Tablet");
    click("edit"); input("Another edit"); click("save"); await wait(() => expect(q('[data-review-note-card]').textContent).toContain("Another edit"));
    saved = (await readStore())[0].note; expect(saved.baseNoteHash).toBe(original.contentHash);
    click("edit"); click("cancel-edit"); await wait(() => expect(body().value).toBe("")); expect(controller.hasUnsavedChanges()).toBe(false);
  });
  it("records a selected target and device label, then clears the target in a later edit", async () => {
    await open(); input("Targeted"); const select = q<HTMLSelectElement>('[data-review-note-field="target"]'); select.value = "front"; select.dispatchEvent(new Event("change", { bubbles: true }));
    const device = q<HTMLInputElement>('[data-review-note-field="device"]'); device.value = "Phone"; device.dispatchEvent(new Event("input", { bubbles: true }));
    click("save"); await wait(() => expect(host.textContent).toContain("Note saved")); expect((await readStore())[0].note).toMatchObject({ pieceRole: "front", deviceLabel: "Phone" });
    click("edit"); const target = q<HTMLSelectElement>('[data-review-note-field="target"]'); target.value = ""; target.dispatchEvent(new Event("change", { bubbles: true }));
    click("save"); await wait(async () => expect((await readStore())[0].note.pieceRole).toBeUndefined());
  });
  it("retains the draft when a newer IndexedDB version prevents reopening", async () => {
    await open(); input("Pending"); const request = factory.open("infinidrip-review-notes", 2);
    const upgraded = await new Promise<IDBDatabase>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    await wait(() => expect(host.textContent).toContain("Notes were closed by another window")); expect(body().value).toBe("Pending"); upgraded.close();
    click("reopen"); await wait(() => expect(host.querySelector('[data-review-notes-panel="unavailable"]')).not.toBeNull()); expect(body().value).toBe("Pending");
    const openSpy = vi.spyOn(factory, "open"); click("retry"); await wait(() => expect(openSpy).toHaveBeenCalled()); await new Promise(resolve => setTimeout(resolve, 30));
    expect(body().value).toBe("Pending"); expect(controller.hasUnsavedChanges()).toBe(true);
  });
  it("copies exact failed draft text with a working clipboard callback", async () => {
    const copy = vi.fn(async (_text: string) => undefined);
    controller = createReviewNotesController({ host, getContext: () => current, download, copyText: copy, storeOptions: { factory: factory as unknown as globalThis.IDBFactory, crypto }, now: () => TIME, idFactory: () => id(1) });
    await controller.refresh(); input("<raw> 🧵"); const tx = IDBDatabase.prototype.transaction;
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) { if (args[1] === "readwrite") throw new DOMException("full", "QuotaExceededError"); return tx.apply(this, args); });
    click("save"); await wait(() => expect(host.textContent).toContain("Couldn't save")); click("copy"); await wait(() => expect(host.textContent).toContain("Note text copied")); expect(copy).toHaveBeenCalledWith("<raw> 🧵"); expect(body().value).toBe("<raw> 🧵");
  });
  it("shows read-only state without a saved revision, then switches when a context arrives", async () => {
    current = null; await open(); expect(host.textContent).toContain("Open a saved project revision"); expect(host.querySelector("textarea")).toBeNull();
    current = context(); await controller.refresh(); expect(body().value).toBe("");
  });
  it("handles download cancellation and rejection without mutating saved notes", async () => {
    await open(); input("Saved"); click("save"); await wait(() => expect(host.textContent).toContain("Note saved"));
    download.mockResolvedValueOnce(false); click("export"); await wait(() => expect(q<HTMLElement>("[data-review-notes-export-feedback]").textContent).toBe("Download cancelled. Saved notes are unchanged."));
    download.mockRejectedValueOnce(new Error("Download failed")); click("export"); await wait(() => expect(host.textContent).toContain("Download failed")); expect((await readStore())[0].note.body).toBe("Saved");
  });
  it("imports a returned update based on the saved hash", async () => {
    const existing = await note(6); const updated = await note(6, { body: "Returned update", baseNoteHash: existing.contentHash });
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(existing, null); db.close();
    await open(); await sendFile(await fileOf([updated])); await wait(() => expect(host.querySelector('[data-review-note-row="update"]')).not.toBeNull());
    expect(host.textContent).toContain("Original"); expect(host.textContent).toContain("Returned update"); click("apply-import"); await wait(() => expect(host.textContent).toContain("Returned notes imported")); expect((await readStore())[0].note.body).toBe("Returned update");
  });

  it("exports the original project when save-first follows a dirty project switch", async () => {
    await open(); input("Original project note"); current = { ...context(), projectId: "eeeeeeee-dddd-4ccc-bbbb-aaaaaaaaaaaa", projectLabel: "Project B" }; await controller.refresh();
    click("export"); click("save-and-export"); await wait(() => expect(download).toHaveBeenCalledTimes(1));
    const [blob] = download.mock.calls[0] as unknown as [NodeBlob, string]; const parsed = await parseReviewNotesFile(await blob.text(), crypto);
    expect(parsed.projectId).toBe(PROJECT); expect(parsed.notes.map(note => note.body)).toEqual(["Original project note"]);
  });

  it("edits a historical note while retaining its unknown original piece association", async () => {
    const old = await note(10, { body: "Old revision", reviewedRevisionHash: "b".repeat(64), pieceRole: "back" });
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(old, null); db.close();
    current = { ...context(), resolveTarget: () => ({ styleKnown: true, revision: "historical", targetKnown: true }) }; await open();
    click("edit"); expect(q<HTMLSelectElement>('[data-review-note-field="target"]').value).toBe("piece:back"); expect(host.textContent).toContain("Original target (not in this revision)");
    input("Edited old note"); click("save"); await wait(() => expect(q('[data-review-note-card]').textContent).toContain("Edited old note"));
    expect((await readStore())[0].note).toMatchObject({ body: "Edited old note", reviewedRevisionHash: "b".repeat(64), pieceRole: "back", baseNoteHash: old.contentHash });
  });
  it("refuses undo when another window changed the saved note", async () => {
    await open(); input("Initial"); click("save"); await wait(() => expect(host.textContent).toContain("Note saved")); const original = (await readStore())[0].note;
    const replacement = await createReviewNote({ ...reviewNoteContent(original), body: "Newer edit", updatedAt: TIME }, crypto);
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(replacement, original.contentHash); db.close();
    click("rollback"); await wait(() => expect(host.textContent).toMatch(/changed|undo/i)); expect((await readStore())[0].note.body).toBe("Newer edit");
  });
  it("discards an in-flight file when context changes before decoding finishes", async () => {
    await open(); click("import"); const el = q<HTMLInputElement>("[data-review-notes-file]"); let release!: (value: ArrayBuffer) => void;
    const bytes = await fileOf([await note(11)]); const pending = new Promise<ArrayBuffer>(resolve => { release = resolve; });
    Object.defineProperty(el, "files", { configurable: true, value: [{ size: bytes.length, arrayBuffer: () => pending }] }); el.dispatchEvent(new Event("change", { bubbles: true }));
    current = { ...context(), styleId: id(12), styleLabel: "Style B" }; await controller.refresh(); release(bytes.buffer as ArrayBuffer); await new Promise(resolve => setTimeout(resolve, 50));
    expect(host.textContent).toContain("Style B"); expect(host.querySelector('[data-review-notes-import="preview"]')).toBeNull(); expect(await readStore()).toHaveLength(0);
  });

  it("retains unknown detail targets and labels an older note from another style", async () => {
    const old = await note(13, { styleId: id(14), reviewedRevisionHash: "d".repeat(64), detailId: "placket", body: "Old detail" });
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(old, null); db.close();
    current = { ...context(), resolveTarget: () => ({ styleKnown: true, revision: "historical", targetKnown: true }) }; await open();
    expect(host.textContent).toContain("Another style"); expect(host.textContent).toContain("Saved revision"); click("edit");
    expect(q<HTMLSelectElement>('[data-review-note-field="target"]').value).toBe("detail:placket"); input("Updated detail"); click("save");
    await wait(() => expect(q('[data-review-note-card]').textContent).toContain("Updated detail")); expect((await readStore())[0].note.detailId).toBe("placket");
  });
  it("rejects a tampered target without discarding the input or writing", async () => {
    await open(); input("keep me"); const target = q<HTMLSelectElement>('[data-review-note-field="target"]'); const opt = document.createElement("option"); opt.value = "unknown"; target.append(opt); target.value = "unknown"; target.dispatchEvent(new Event("change", { bubbles: true }));
    click("save"); await wait(() => expect(host.textContent).toContain("Choose a garment part")); expect(body().value).toBe("keep me"); expect(await readStore()).toHaveLength(0);
  });
  it("handles a post-commit read failure without losing the committed note", async () => {
    await open(); input("committed"); const tx = IDBDatabase.prototype.transaction; let committed = false; let failed = false;
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) {
      if (args[1] === "readwrite") committed = true;
      else if (committed && !failed) { failed = true; throw new DOMException("read failed", "UnknownError"); }
      return tx.apply(this, args);
    });
    click("save"); await wait(() => expect(failed).toBe(true)); await wait(async () => expect((await readStore())[0].note.body).toBe("committed"));
    expect(controller.hasUnsavedChanges()).toBe(false);
  });
  it("updates acknowledgement and conflict choices when toggled back", async () => {
    const existing = await note(15, { body: "Desktop" }); const returned = await note(15, { body: "Return", baseNoteHash: "e".repeat(64), pieceRole: "front" });
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(existing, null); db.close();
    current = { ...context(), resolveTarget: () => ({ styleKnown: false, revision: "unknown", targetKnown: false }) }; await open(); await sendFile(await fileOf([returned]));
    await wait(() => expect(host.querySelector('[data-review-note-row="conflict"]')).not.toBeNull());
    let select = q<HTMLSelectElement>('[data-review-note-choice]'); select.value = "use-returned"; select.dispatchEvent(new Event("change", { bubbles: true }));
    let ack = q<HTMLInputElement>('[data-review-note-ack]'); ack.checked = true; ack.dispatchEvent(new Event("change", { bubbles: true })); expect(button("apply-import").disabled).toBe(false);
    ack = q<HTMLInputElement>('[data-review-note-ack]'); ack.checked = false; ack.dispatchEvent(new Event("change", { bubbles: true })); expect(button("apply-import").disabled).toBe(true);
    select = q<HTMLSelectElement>('[data-review-note-choice]'); select.value = "undecided"; select.dispatchEvent(new Event("change", { bubbles: true })); expect(button("apply-import").disabled).toBe(true);
  });

  it("saves the exact maximum Unicode body and ignores unrelated delegated input", async () => {
    await open(); const extra = document.createElement("input"); host.append(extra); extra.value = "unrelated"; extra.dispatchEvent(new Event("input", { bubbles: true }));
    const raw = "🧵".repeat(4000); input(raw); click("save"); await wait(() => expect(host.textContent).toContain("Note saved")); expect((await readStore())[0].note.body).toBe(raw);
  });
  it("stores a chosen detail target without treating it as a piece", async () => {
    current = { ...context(), targetChoices: [{ targetId: "placket", label: "Placket", detailId: "placket" }] }; await open(); input("Detail note");
    const target = q<HTMLSelectElement>('[data-review-note-field="target"]'); target.value = "placket"; target.dispatchEvent(new Event("change", { bubbles: true }));
    click("save"); await wait(() => expect(host.textContent).toContain("Note saved")); const saved = (await readStore())[0].note; expect(saved.detailId).toBe("placket"); expect(saved.pieceRole).toBeUndefined();
  });
  it("defers a context refresh during a pending download and preserves its original project", async () => {
    await open(); input("Ready"); click("save"); await wait(() => expect(host.textContent).toContain("Note saved"));
    let release!: (v: boolean) => void; const pending = new Promise<boolean>(resolve => { release = resolve; }); download.mockImplementationOnce(async () => pending);
    click("export"); await wait(() => expect(download).toHaveBeenCalledTimes(1)); current = { ...context(), projectId: "eeeeeeee-dddd-4ccc-bbbb-aaaaaaaaaaaa", projectLabel: "Project B" };
    await controller.refresh(); expect(host.textContent).toContain("Preparing"); release(true); await wait(() => expect(host.textContent).toContain("Project B"));
    const [blob] = download.mock.calls[0] as unknown as [NodeBlob, string]; expect((await parseReviewNotesFile(await blob.text(), crypto)).projectId).toBe(PROJECT);
  });
  it("returns focus to a saved note's edit button after cancelling discard", async () => {
    await open(); input("Existing"); click("save"); await wait(() => expect(host.textContent).toContain("Note saved")); input("Other draft");
    button("edit").focus(); click("edit"); expect(q<HTMLDialogElement>("dialog").open).toBe(true); click("cancel-discard"); expect(document.activeElement).toBe(button("edit")); expect(body().value).toBe("Other draft");
  });

  it("uses the platform clock, random IDs and crypto when optional boundaries are omitted", async () => {
    controller = createReviewNotesController({ host, getContext: () => current, download, storeOptions: { factory: factory as unknown as globalThis.IDBFactory } });
    await controller.refresh(); input("Platform defaults"); click("save"); await wait(() => expect(host.textContent).toContain("Note saved")); expect((await readStore())[0].note.body).toBe("Platform defaults");
  });
  it("does not let a failed save-first action export or discard its project association", async () => {
    await open(); input("Original project"); current = { ...context(), projectId: "eeeeeeee-dddd-4ccc-bbbb-aaaaaaaaaaaa", projectLabel: "Project B" }; await controller.refresh();
    const tx = IDBDatabase.prototype.transaction; let failure = true;
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) { if (failure && args[1] === "readwrite") throw new DOMException("full", "QuotaExceededError"); return tx.apply(this, args); });
    click("export"); click("save-and-export"); await wait(() => expect(host.textContent).toContain("Couldn't save")); expect(download).not.toHaveBeenCalled(); expect(body().value).toBe("Original project"); expect(host.textContent).toContain("Project A · Style A");
    failure = false; click("retry"); await wait(() => expect(host.textContent).toContain("Project B")); expect((await readStore())[0].note.body).toBe("Original project");
  });
  it("closes the real modal via its close event and preserves the draft", async () => {
    await open(); input("Draft"); button("export").focus(); click("export"); q<HTMLDialogElement>("dialog").close();
    expect(host.querySelector("dialog")).toBeNull(); expect(body().value).toBe("Draft"); expect(document.activeElement).toBe(button("export"));
  });
  it("preserves the visible editing selection during a refresh without rerendering per keystroke", async () => {
    await open(); input("abcdef"); const el = body(); el.focus(); el.setSelectionRange(2, 4); await controller.refresh();
    expect(body().value).toBe("abcdef"); expect(document.activeElement).toBe(body()); expect(body().selectionStart).toBe(2); expect(body().selectionEnd).toBe(4);
  });

  it.each(["save", "delete", "rollback", "import"] as const)("ignores %s completion after disposal at the real IndexedDB commit", async (action) => {
    const existing = await note(20, { body: "Before" });
    if (action === "delete" || action === "rollback") { const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(existing, null); db.close(); }
    await open();
    if (action === "save") input("Committed after dispose");
    if (action === "import") { await sendFile(await fileOf([await note(21, { body: "Imported" })])); await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull()); }
    const transaction = IDBDatabase.prototype.transaction; let snapshot = ""; let committed = false;
    const spy = vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) {
      const result = transaction.apply(this, args);
      if (args[1] === "readwrite") { spy.mockRestore(); result.addEventListener("complete", () => { committed = true; controller.dispose(); snapshot = host.innerHTML; }); }
      return result;
    });
    click(action === "import" ? "apply-import" : action); await wait(() => expect(committed).toBe(true)); await new Promise(resolve => setTimeout(resolve, 25)); expect(host.innerHTML).toBe(snapshot);
    const records = await readStore(); expect(records.map(row => row.note.body)).toEqual(action === "save" ? ["Committed after dispose"] : action === "import" ? ["Imported"] : []);
  });

  it("ignores an initial open completion after disposal", async () => {
    controller = createReviewNotesController({ host, getContext: () => current, download, storeOptions: { factory: factory as unknown as globalThis.IDBFactory, crypto } });
    const pending = controller.refresh(); controller.dispose(); const snapshot = host.innerHTML; await pending; expect(host.innerHTML).toBe(snapshot); await controller.refresh();
  });
  it("uses the latest context when initial opens overlap", async () => {
    controller = createReviewNotesController({ host, getContext: () => current, download, storeOptions: { factory: factory as unknown as globalThis.IDBFactory, crypto } });
    const first = controller.refresh(); current = { ...context(), styleId: id(25), styleLabel: "Latest style" }; const second = controller.refresh(); await Promise.all([first, second]);
    expect(host.textContent).toContain("Latest style"); expect(host.textContent).not.toContain("Style A");
  });
  it("reopens and retries a dirty note after another connection removes the database", async () => {
    await open(); input("Retained text"); const request = factory.deleteDatabase("infinidrip-review-notes");
    await new Promise<void>((resolve, reject) => { request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
    await wait(() => expect(host.textContent).toContain("Notes were closed by another window")); expect(body().value).toBe("Retained text"); click("retry");
    await wait(() => expect(host.textContent).toContain("Note saved")); expect((await readStore())[0].note.body).toBe("Retained text");
  });

  it("uses custom labels for a whole-style note and removes it while editing", async () => {
    const original = await note(27); const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(original, null); db.close();
    current = { ...context(), describeNote: () => ({ styleLabel: "Custom style", revisionLabel: "Custom revision", targetLabel: "Custom target" }) }; await open();
    expect(host.textContent).toContain("Custom style"); click("edit"); expect(body().value).toBe("Original"); expect(q<HTMLSelectElement>('[data-review-note-field="target"]').value).toBe("");
    click("delete"); await wait(() => expect(host.textContent).toContain("Note removed")); expect(body().value).toBe(""); expect(await readStore()).toHaveLength(0);
  });
  it("restores focused conflict choice and acknowledgement after each rerender", async () => {
    const existing = await note(28); const returned = await note(28, { body: "Returned", baseNoteHash: "f".repeat(64) });
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(existing, null); db.close();
    current = { ...context(), resolveTarget: () => ({ styleKnown: false, revision: "unknown", targetKnown: false }) }; await open(); await sendFile(await fileOf([returned]));
    await wait(() => expect(host.querySelector('[data-review-note-choice]')).not.toBeNull());
    let choice = q<HTMLSelectElement>('[data-review-note-choice]'); choice.focus(); choice.value = "use-returned"; choice.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.activeElement).toBe(q('[data-review-note-choice]')); let ack = q<HTMLInputElement>('[data-review-note-ack]'); ack.focus(); ack.checked = true; ack.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.activeElement).toBe(q('[data-review-note-ack]')); expect(button("apply-import").disabled).toBe(false);
  });
  it("closes an open native dialog on disposal without a further render", async () => {
    await open(); input("Draft"); click("export"); expect(q<HTMLDialogElement>("dialog").open).toBe(true); controller.dispose(); expect(q<HTMLDialogElement>("dialog").open).toBe(false);
  });
  it("keeps an invalid dirty draft and explains it through a parent refresh", async () => {
    await open(); input("x".repeat(4001)); await controller.refresh(); expect(body().value).toHaveLength(4001); expect(body().getAttribute("aria-invalid")).toBe("true"); expect(host.textContent).toContain("1–4,000");
  });
  it("forwards a real IndexedDB version change notification", async () => {
    const callback = vi.fn(); controller = createReviewNotesController({ host, getContext: () => current, download, storeOptions: { factory: factory as unknown as globalThis.IDBFactory, crypto, onVersionChange: callback } }); await controller.refresh();
    const request = factory.deleteDatabase("infinidrip-review-notes"); await new Promise<void>((resolve, reject) => { request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
    expect(callback).toHaveBeenCalledTimes(1); expect(host.textContent).toContain("Notes were closed by another window");
  });

  it("uses a safe message when the download boundary rejects with a non-Error", async () => {
    await open(); input("Saved"); click("save"); await wait(() => expect(host.textContent).toContain("Note saved")); download.mockRejectedValueOnce("failure"); click("export"); await wait(() => expect(host.textContent).toContain("Try again. Your existing notes are unchanged."));
  });
  it("closes a previously open store on refresh failure and retains the dirty note", async () => {
    await open(); input("Keep draft"); const tx = IDBDatabase.prototype.transaction;
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) { if (args[1] === "readonly") throw new DOMException("read failed", "UnknownError"); return tx.apply(this, args); });
    await controller.refresh(); expect(host.textContent).toContain("Notes can't be opened"); expect(body().value).toBe("Keep draft");
  });
  it("updates status when text is returned to its original clean value", async () => {
    await open(); input("draft"); input(""); expect(controller.hasUnsavedChanges()).toBe(false); expect(host.textContent).toContain("Write a note to save it.");
  });
  it("ignores irrelevant and disabled bubbling events at the host boundary", async () => {
    await open(); const label = q("label"); label.dispatchEvent(new Event("input", { bubbles: true })); body().dispatchEvent(new Event("change", { bubbles: true }));
    const text = document.createTextNode("text"); host.append(text); text.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    button("save").dispatchEvent(new MouseEvent("click", { bubbles: true })); expect(await readStore()).toHaveLength(0); expect(controller.hasUnsavedChanges()).toBe(false);
  });

  it("does not download when disposed while export hashing is pending", async () => {
    let hold = false; let arrived!: () => void; const reached = new Promise<void>(resolve => { arrived = resolve; }); let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
    const guarded = { randomUUID: () => webcrypto.randomUUID(), subtle: { digest: async (...args: Parameters<SubtleCrypto["digest"]>) => { if (hold) { hold = false; arrived(); await gate; } return webcrypto.subtle.digest(args[0], args[1] as Parameters<typeof webcrypto.subtle.digest>[1]); } } } as unknown as Crypto;
    controller = createReviewNotesController({ host, getContext: () => current, download, storeOptions: { factory: factory as unknown as globalThis.IDBFactory, crypto: guarded }, now: () => TIME, idFactory: () => id(1) });
    await controller.refresh(); input("Ready"); click("save"); await wait(() => expect(host.textContent).toContain("Note saved")); hold = true; click("export"); await reached;
    controller.dispose(); const snapshot = host.innerHTML; release(); await new Promise(resolve => setTimeout(resolve, 50)); expect(download).not.toHaveBeenCalled(); expect(host.innerHTML).toBe(snapshot);
  });
  it("ignores refresh-comparison completion after disposal at a real read transaction", async () => {
    await open(); const bytes = await fileOf([await note(31)]); await sendFile(bytes); await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull());
    const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(await note(32), null); db.close();
    click("apply-import"); await wait(() => expect(host.textContent).toContain("Couldn't import these notes"));
    const transaction = IDBDatabase.prototype.transaction; let disposed = false; let snapshot = "";
    const spy = vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) {
      const result = transaction.apply(this, args); if (args[1] === "readonly") { spy.mockRestore(); result.addEventListener("complete", () => { controller.dispose(); disposed = true; snapshot = host.innerHTML; }); } return result;
    });
    click("refresh-import"); await wait(() => expect(disposed).toBe(true)); await new Promise(resolve => setTimeout(resolve, 50)); expect(host.innerHTML).toBe(snapshot); expect((await readStore()).map(row => row.note.noteId)).toEqual([id(32)]);
  });

  it("reports a saved edit as clean after restoring its original text", async () => {
    const initial = await note(33); const db = await openReviewNotesStore({ factory: factory as unknown as globalThis.IDBFactory, crypto }); await db.save(initial, null); db.close(); await open();
    click("edit"); input("Changed"); input("Original"); expect(controller.hasUnsavedChanges()).toBe(false); expect(host.textContent).toContain("No changes to save.");
  });
  it("ignores input and competing delegated actions while export is pending", async () => {
    await open(); input("Saved"); click("save"); await wait(() => expect(host.textContent).toContain("Note saved"));
    let release!: (v: boolean) => void; const pending = new Promise<boolean>(resolve => { release = resolve; }); download.mockImplementationOnce(async () => pending);
    click("export"); await wait(() => expect(download).toHaveBeenCalledTimes(1)); const field = body(); field.value = "unexpected"; field.dispatchEvent(new Event("input", { bubbles: true }));
    const forged = document.createElement("button"); forged.dataset.reviewNoteAction = "import"; host.append(forged); forged.click(); release(true); await wait(() => expect(host.textContent).toContain("Notes file ready to transfer."));
    expect(controller.hasUnsavedChanges()).toBe(false); expect(body().value).toBe(""); expect(host.querySelector('[data-review-notes-import="choose"]')).toBeNull();
  });
  it("ignores a delayed close event from a previously dismissed dialog", async () => {
    await open(); input("Original"); click("export"); const old = q<HTMLDialogElement>("dialog"); click("cancel-export"); input("Still editing"); old.dispatchEvent(new Event("close"));
    expect(body().value).toBe("Still editing"); expect(controller.hasUnsavedChanges()).toBe(true);
  });

  it("rejects forged actions and file events without a saved context or import preview", async () => {
    current = null; await open(); const make = (action: string) => { const el = document.createElement("button"); el.dataset.reviewNoteAction = action; host.append(el); return el; };
    for (const action of ["save", "export", "apply-import"]) make(action).click();
    const file = document.createElement("input"); file.type = "file"; file.dataset.reviewNotesFile = ""; Object.defineProperty(file, "files", { value: [{ size: 0, arrayBuffer: async () => new ArrayBuffer(0) }] }); host.append(file); file.dispatchEvent(new Event("change", { bubbles: true }));
    const choice = document.createElement("select"); choice.dataset.reviewNoteChoice = id(1); const option = document.createElement("option"); option.value = "use-returned"; choice.append(option); host.append(choice); choice.dispatchEvent(new Event("change", { bubbles: true }));
    expect(download).not.toHaveBeenCalled(); expect(await readStore()).toHaveLength(0); expect(host.querySelector('[data-review-notes-import="preview"]')).toBeNull();
  });
  it("rejects forged save of invalid input and forged apply with an incomplete preview", async () => {
    await open(); input(" "); const forged = document.createElement("button"); forged.dataset.reviewNoteAction = "save"; host.append(forged); forged.click(); expect(await readStore()).toHaveLength(0);
    input(""); const incoming = await note(34); current = { ...context(), resolveTarget: () => ({ styleKnown: false, revision: "unknown", targetKnown: false }) }; await controller.refresh(); await sendFile(await fileOf([incoming])); await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull());
    const apply = document.createElement("button"); apply.dataset.reviewNoteAction = "apply-import"; host.append(apply); apply.click(); expect(await readStore()).toHaveLength(0); expect(button("apply-import").disabled).toBe(true);
  });

  it("moves a normal draft without losing raw text, and ignores same-parent and disposed moves", async () => {
    await open(); input("raw <b>🧵</b>"); const oldParent = host.parentElement!; const other = document.createElement("div"); document.body.append(other);
    const sameBody = body(); controller.moveTo(oldParent); expect(body()).toBe(sameBody); expect(host.parentElement).toBe(oldParent);
    controller.moveTo(other); expect(host.parentElement).toBe(other); expect(body().value).toBe("raw <b>🧵</b>"); expect(controller.hasUnsavedChanges()).toBe(true);
    controller.dispose(); controller.moveTo(oldParent); expect(host.parentElement).toBe(other); other.remove();
  });
  it("keeps Save-first open across synchronous and queued close events, then cancels with focus and draft intact", async () => {
    await open(); input("Pending <raw> 🧵"); button("export").focus(); click("export"); const old = q<HTMLDialogElement>('dialog[data-review-notes-dialog="save-first"]');
    const phone = document.createElement("div"); document.body.append(phone); controller.moveTo(phone);
    expect(host.parentElement).toBe(phone); expect(old.open).toBe(false); let currentDialog = q<HTMLDialogElement>('dialog[data-review-notes-dialog="save-first"]'); expect(currentDialog.open).toBe(true);
    expect(currentDialog.contains(document.activeElement)).toBe(true); currentDialog.dispatchEvent(new Event("close")); expect(currentDialog.open).toBe(true); old.dispatchEvent(new Event("close")); expect(q<HTMLDialogElement>('dialog[data-review-notes-dialog="save-first"]').open).toBe(true);
    click("cancel-export"); expect(host.querySelector("dialog")).toBeNull(); expect(body().value).toBe("Pending <raw> 🧵"); expect(document.activeElement).toBe(button("export")); expect(download).not.toHaveBeenCalled(); phone.remove();
  });
  it("saves and exports the retained original association after moving Save-first", async () => {
    await open(); input("Original association"); current = { ...context(), projectId: "eeeeeeee-dddd-4ccc-bbbb-aaaaaaaaaaaa", projectLabel: "Project B" }; await controller.refresh();
    click("export"); const old = q<HTMLDialogElement>("dialog"); const phone = document.createElement("div"); document.body.append(phone); controller.moveTo(phone); old.dispatchEvent(new Event("close"));
    click("save-and-export"); await wait(() => expect(download).toHaveBeenCalledTimes(1)); const [blob] = download.mock.calls[0] as unknown as [NodeBlob, string]; const file = await parseReviewNotesFile(await blob.text(), crypto);
    expect(file.projectId).toBe(PROJECT); expect(file.notes[0]).toMatchObject({ body: "Original association", styleId: STYLE, reviewedRevisionHash: REV }); phone.remove();
  });
  it("preserves discard confirmation and its original context across relocation, including cancel and confirm", async () => {
    await open(); input("Retained draft"); current = { ...context(), styleId: id(9), styleLabel: "Style B" }; await controller.refresh(); button("cancel-edit").focus(); click("cancel-edit");
    const old = q<HTMLDialogElement>('dialog[data-review-notes-dialog="discard"]'); const phone = document.createElement("div"); document.body.append(phone); controller.moveTo(phone); old.dispatchEvent(new Event("close"));
    const modal = q<HTMLDialogElement>('dialog[data-review-notes-dialog="discard"]'); expect(modal.open).toBe(true); expect(modal.contains(document.activeElement)).toBe(true); click("cancel-discard");
    expect(body().value).toBe("Retained draft"); expect(host.textContent).toContain("Project A · Style A"); expect(document.activeElement).toBe(button("cancel-edit"));
    click("cancel-edit"); controller.moveTo(document.body); click("confirm-discard"); await wait(() => expect(host.textContent).toContain("Style B")); expect(body().value).toBe(""); phone.remove();
  });
  it("dismisses the relocated dialog when the current native dialog really closes", async () => {
    await open(); input("Keep me"); click("export"); const phone = document.createElement("div"); document.body.append(phone); controller.moveTo(phone);
    q<HTMLDialogElement>("dialog").close(); expect(host.querySelector("dialog")).toBeNull(); expect(body().value).toBe("Keep me"); expect(document.activeElement).toBe(button("export")); phone.remove();
  });

});






















