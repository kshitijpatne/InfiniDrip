// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { Blob as NodeBlob } from "node:buffer";
import { IDBDatabase, IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReviewNotesController, type ReviewNotesContext } from "./review-notes-controller";
import { createReviewNote, REVIEW_NOTES_FORMAT, type ReviewNote } from "./review-notes";
import { openReviewNotesStore } from "./review-notes-store";

const crypto = webcrypto as unknown as Crypto;
const PROJECT = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const STYLE = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const REVISION = "a".repeat(64);
const context = (): ReviewNotesContext => ({
  projectId: PROJECT, projectLabel: "Project A", styleId: STYLE, styleLabel: "Style A", reviewedRevisionHash: REVISION, canCompose: true,
  revisionLabel: "Revision 1", targetChoices: [], resolveTarget: () => ({ styleKnown: true, revision: "current", targetKnown: true }),
});
const wait = async (assertion: () => void | Promise<void>) => vi.waitFor(assertion, { timeout: 3000, interval: 10 });
// Every edit gets its own time, so versions with equal text stay distinct.
let tick = 0;
const now = () => new Date(Date.UTC(2026, 9, 1, 9, 0, tick++)).toISOString();

/** One physical device: its own notes database and its own mounted panel. */
async function device() {
  const factory = new IDBFactory();
  const storeOptions = { factory: factory as unknown as globalThis.IDBFactory, crypto };
  const host = document.createElement("div");
  document.body.append(host);
  const files: NodeBlob[] = [];
  const download = vi.fn(async (blob: Blob) => { files.push(blob as unknown as NodeBlob); return true; });
  const controller = createReviewNotesController({ host, getContext: context, download, storeOptions, now });
  mounted.push(() => { controller.dispose(); host.remove(); });
  await controller.refresh();

  const q = <T extends Element = HTMLElement>(selector: string): T => {
    const element = host.querySelector<T>(selector);
    if (!element) throw new Error(`Missing ${selector}\n${host.textContent}`);
    return element;
  };
  const click = (action: string, noteId?: string) => q<HTMLButtonElement>(
    `[data-review-note-action="${action}"]${noteId ? `[data-review-note-id="${noteId}"]` : ""}`).click();
  const type = (text: string) => {
    const body = q<HTMLTextAreaElement>('textarea[data-review-note-field="body"]');
    body.value = text;
    body.dispatchEvent(new Event("input", { bubbles: true }));
  };
  // Export stays disabled while a save, import or export is running.
  const idle = () => wait(() => expect(q<HTMLButtonElement>('[data-review-note-action="export"], [data-review-note-action="prepare-export"]').disabled).toBe(false));
  const records = async () => {
    const store = await openReviewNotesStore(storeOptions);
    try { return await store.list(PROJECT); } finally { store.close(); }
  };
  const notes = async (): Promise<ReviewNote[]> => (await records()).map(record => record.note);
  const find = async (body: string): Promise<ReviewNote> => {
    const note = (await notes()).find(candidate => candidate.body === body);
    if (!note) throw new Error(`No saved note "${body}"`);
    return note;
  };
  const saved = async (body: string) => {
    await wait(async () => expect((await notes()).map(note => note.body)).toContain(body));
    await idle();
  };
  const preview = async (file: NodeBlob) => {
    click("import");
    const input = q<HTMLInputElement>("[data-review-notes-file]");
    const bytes = await file.arrayBuffer();
    Object.defineProperty(input, "files", { configurable: true, value: [{ size: bytes.byteLength, arrayBuffer: async () => bytes }] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => expect(host.querySelector('[data-review-notes-import="preview"]')).not.toBeNull());
    return [...host.querySelectorAll<HTMLElement>("[data-review-note-row]")].map(row => row.dataset.reviewNoteRow).sort();
  };
  const apply = async () => {
    click("apply-import");
    await wait(() => expect(host.textContent).toContain("Returned notes imported"));
    await idle();
  };
  const editNote = async (noteId: string, to: string) => {
    click("edit", noteId);
    type(to);
    click("save");
    await saved(to);
  };
  return {
    host, storeOptions, controller, download, files, q, click, type, idle, records, notes, find, preview, apply, editNote,
    async write(body: string) {
      type(body);
      click("save");
      await saved(body);
    },
    async edit(from: string, to: string) {
      await editNote((await find(from)).noteId, to);
    },
    /** Returns the notes file this device handed over. */
    async send(): Promise<NodeBlob> {
      const before = files.length;
      click("export");
      await wait(() => expect(host.textContent).toContain("Notes file ready to transfer."));
      await idle();
      expect(files).toHaveLength(before + 1);
      return files[before]!;
    },
    async receive(file: NodeBlob, expected: readonly string[]) {
      expect(await preview(file)).toEqual([...expected].sort());
      await apply();
    },
    /** Shows how a file would be classified, then closes the preview. */
    async classify(file: NodeBlob) {
      const rows = await preview(file);
      click("cancel-import");
      return rows;
    },
    choose(noteId: string, choice: string) {
      const select = q<HTMLSelectElement>(`[data-review-note-choice="${noteId}"]`);
      select.value = choice;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    },
    async undo() {
      click("rollback");
      await wait(() => expect(host.textContent).toContain("Last notes change undone."));
      await idle();
    },
  };
}
type Device = Awaited<ReturnType<typeof device>>;

/** Both devices start with the same note, sent once from the desktop. */
async function pair(): Promise<{ desktop: Device; phone: Device; noteId: string }> {
  const desktop = await device();
  const phone = await device();
  await desktop.write("H0");
  await phone.receive(await desktop.send(), ["add"]);
  return { desktop, phone, noteId: (await desktop.find("H0")).noteId };
}

const mounted: (() => void)[] = [];
beforeEach(() => {
  vi.stubGlobal("crypto", crypto); vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal("TextDecoder", TextDecoder); vi.stubGlobal("TextEncoder", TextEncoder);
});
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe("review notes exchanged between two devices", () => {
  it("updates through repeated returns in both directions, with several edits before a return", async () => {
    const { desktop, phone } = await pair();
    await phone.edit("H0", "Phone 1");
    await phone.edit("Phone 1", "Phone 2");
    await desktop.receive(await phone.send(), ["update"]);
    await phone.edit("Phone 2", "Phone 3");
    await desktop.receive(await phone.send(), ["update"]);
    await desktop.edit("Phone 3", "Desktop 1");
    await desktop.edit("Desktop 1", "Desktop 2");
    await phone.receive(await desktop.send(), ["update"]);
    await desktop.edit("Desktop 2", "Desktop 3");
    await phone.receive(await desktop.send(), ["update"]);
    await phone.edit("Desktop 3", "Phone 4");
    await desktop.receive(await phone.send(), ["update"]);
    expect((await desktop.notes()).map(note => note.body)).toEqual(["Phone 4"]);
  });

  it("asks for a choice when an earlier file was never imported", async () => {
    const { desktop, phone } = await pair();
    await desktop.edit("H0", "Never delivered");
    await desktop.send();
    await desktop.edit("Never delivered", "Delivered");
    expect(await phone.classify(await desktop.send())).toEqual(["conflict"]);
    expect((await phone.notes()).map(note => note.body)).toEqual(["H0"]);
  });

  it("asks for a choice on both devices when both edited after an exchange", async () => {
    const { desktop, phone } = await pair();
    await desktop.edit("H0", "Desktop");
    await phone.edit("H0", "Phone");
    const fromDesktop = await desktop.send();
    const fromPhone = await phone.send();
    expect(await desktop.classify(fromPhone)).toEqual(["conflict"]);
    expect(await phone.classify(fromDesktop)).toEqual(["conflict"]);
  });

  it("keeps asking after Keep desktop, because the other device's version was never adopted", async () => {
    const { desktop, phone, noteId } = await pair();
    await desktop.edit("H0", "Desktop");
    await phone.edit("H0", "Phone");
    await phone.write("Phone extra");
    // The extra addition lets the preview apply while the conflicting note is kept.
    expect(await desktop.preview(await phone.send())).toEqual(["add", "conflict"]);
    desktop.choose(noteId, "keep-desktop");
    await desktop.apply();
    await desktop.edit("Desktop", "Desktop later");
    expect(await phone.classify(await desktop.send())).toEqual(["conflict", "unchanged"]);
    await phone.edit("Phone", "Phone later");
    expect(await desktop.classify(await phone.send())).toEqual(["conflict", "unchanged"]);
  });

  it("keeps asking for the original after Keep both, while the kept copy travels as its own note", async () => {
    const { desktop, phone, noteId } = await pair();
    await desktop.edit("H0", "Desktop");
    await phone.edit("H0", "Phone");
    expect(await desktop.preview(await phone.send())).toEqual(["conflict"]);
    desktop.choose(noteId, "keep-both");
    await desktop.apply();
    await desktop.edit("Desktop", "Desktop later");
    const back = await desktop.send();
    expect(await phone.preview(back)).toEqual(["add", "conflict"]);
    phone.choose(noteId, "keep-desktop");
    await phone.apply();

    // The copy now exists on both devices, so its own edits update normally.
    const copy = (await desktop.notes()).find(note => note.noteId !== noteId)!;
    await desktop.editNote(copy.noteId, "Copy edited on desktop");
    expect(await phone.classify(await desktop.send())).toEqual(["conflict", "update"]);
    await phone.editNote(noteId, "Phone later");
    // The phone's original and its older copy both differ from what the desktop now holds.
    expect(await desktop.classify(await phone.send())).toEqual(["conflict", "conflict"]);
    expect((await desktop.notes()).map(note => note.body).sort()).toEqual(["Copy edited on desktop", "Desktop later"]);
  });

  it("updates the sender after its returned version is chosen over local edits", async () => {
    const { desktop, phone, noteId } = await pair();
    await desktop.edit("H0", "Desktop");
    const unreceived = await desktop.send();
    await phone.edit("H0", "Phone");
    expect(await desktop.preview(await phone.send())).toEqual(["conflict"]);
    desktop.choose(noteId, "use-returned");
    await desktop.apply();
    // The discarded desktop file can no longer slip over the phone's version.
    expect(await phone.classify(unreceived)).toEqual(["conflict"]);
    await desktop.edit("Phone", "Desktop on top of phone");
    await phone.receive(await desktop.send(), ["update"]);
  });

  it("undoes an import after the notes were sent again, and then asks instead of overwriting", async () => {
    const { desktop, phone } = await pair();
    await phone.edit("H0", "Phone");
    await desktop.receive(await phone.send(), ["update"]);
    await desktop.send();
    await desktop.undo();
    expect((await desktop.notes()).map(note => note.body)).toEqual(["H0"]);
    await desktop.edit("H0", "Desktop after undo");
    expect(await phone.classify(await desktop.send())).toEqual(["conflict"]);
    await phone.edit("Phone", "Phone later");
    expect(await desktop.classify(await phone.send())).toEqual(["conflict"]);
  });

  it("undoes a removal without forgetting what was exchanged", async () => {
    const { desktop, phone, noteId } = await pair();
    await phone.edit("H0", "Phone 1");
    await desktop.receive(await phone.send(), ["update"]);
    await phone.edit("Phone 1", "Phone 2");
    await desktop.receive(await phone.send(), ["update"]);
    desktop.click("delete", noteId);
    await wait(() => expect(desktop.host.textContent).toContain("Note removed."));
    // With no notes left Export stays disabled, so wait on Undo instead.
    await wait(() => expect(desktop.q<HTMLButtonElement>('[data-review-note-action="rollback"]').disabled).toBe(false));
    await desktop.undo();
    await desktop.edit("Phone 2", "Desktop");
    await phone.receive(await desktop.send(), ["update"]);
  });

  it("bases an edit on a version sent after the editor was opened", async () => {
    const { desktop, phone, noteId } = await pair();
    await desktop.edit("H0", "H1");
    desktop.click("edit", noteId);
    const sent = await desktop.send();
    await phone.receive(sent, ["update"]);
    desktop.type("H2");
    desktop.click("save");
    await wait(async () => expect((await desktop.notes()).map(note => note.body)).toContain("H2"));
    await desktop.idle();
    expect((await desktop.find("H2")).baseNoteHash).toBe((await phone.find("H1")).contentHash);
    await phone.receive(await desktop.send(), ["update"]);
  });

  it("does not treat a cancelled download as sent", async () => {
    const { desktop, phone } = await pair();
    await desktop.edit("H0", "H1");
    desktop.download.mockResolvedValueOnce(false);
    desktop.click("export");
    await wait(() => expect(desktop.host.textContent).toContain("Download cancelled."));
    await desktop.idle();
    await desktop.edit("H1", "H2");
    await phone.receive(await desktop.send(), ["update"]);
  });

  it("still exports when the sent version cannot be recorded, and only asks for a choice later", async () => {
    const { desktop, phone } = await pair();
    await phone.edit("H0", "Phone 1");
    const transaction = IDBDatabase.prototype.transaction;
    const full = vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args) {
      if (args[1] === "readwrite") throw new DOMException("full", "QuotaExceededError");
      return transaction.apply(this, args);
    });
    const file = await phone.send();
    full.mockRestore();
    await desktop.receive(file, ["update"]);
    await phone.edit("Phone 1", "Phone 2");
    expect(await desktop.classify(await phone.send())).toEqual(["conflict"]);
  });

  it("records every note of every downloaded part of a multi-file export", async () => {
    const desktop = await device();
    const store = await openReviewNotesStore(desktop.storeOptions);
    const large = await Promise.all(Array.from({ length: 65 }, (_, index) => createReviewNote({
      noteId: `33333333-3333-4333-8333-${String(index).padStart(12, "0")}`, projectId: PROJECT, styleId: STYLE,
      reviewedRevisionHash: REVISION, body: "🧵".repeat(4000), createdAt: "2026-10-01T09:00:00.000Z", updatedAt: "2026-10-01T09:00:00.000Z",
    }, crypto)));
    for (const note of large) await store.save(note, null);
    store.close();
    await desktop.controller.refresh();
    desktop.click("export");
    await wait(() => expect(desktop.host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(2));
    const remembered = async () => (await desktop.records()).filter(record => record.exchangedHash === record.note.contentHash);
    // Preparing the parts hands nothing over yet.
    expect(await remembered()).toHaveLength(0);
    const sentIds: string[] = [];
    for (const part of [0, 1]) {
      desktop.q<HTMLButtonElement>(`[data-review-note-action="export-part"][data-review-note-part-index="${part}"]`).click();
      await wait(() => expect(desktop.host.textContent).toContain(`Part ${part + 1} ready to transfer.`));
      await desktop.idle();
      const file = JSON.parse(await desktop.files[part]!.text()) as { format: string; notes: ReviewNote[] };
      expect(file.format).toBe(REVIEW_NOTES_FORMAT);
      // The remembered version is device-local; the exchange file never carries it.
      expect(file.notes.some(note => "exchangedHash" in note)).toBe(false);
      sentIds.push(...file.notes.map(note => note.noteId));
      expect((await remembered()).map(record => record.note.noteId).sort()).toEqual([...sentIds].sort());
    }
    expect(sentIds).toHaveLength(large.length);
  });
}, 20_000);
