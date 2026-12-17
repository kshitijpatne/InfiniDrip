import { webcrypto } from "node:crypto";
import { IDBDatabase, IDBFactory, IDBIndex, IDBObjectStore } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createReviewNote, reviewNoteContent, type ReviewNote, type ReviewNoteContent } from "./review-notes";
import { planReviewNotesImport, previewReviewNotesImport, type ReviewNotesImportPlan } from "./review-notes-merge";
import {
  openReviewNotesStore, REVIEW_NOTES_DATABASE_NAME, REVIEW_NOTES_RECEIPT_LIMIT,
  type ReviewNotesStore, type ReviewNotesStoreOptions,
} from "./review-notes-store";

const crypto = webcrypto as unknown as Crypto;
const PROJECT = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTHER_PROJECT = "eeeeeeee-dddd-4ccc-bbbb-aaaaaaaaaaaa";
const STYLE = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const REVISION = "1".repeat(64);
const id = (letter: string): string => `${letter.repeat(8)}-${letter.repeat(4)}-4${letter.repeat(3)}-a${letter.repeat(3)}-${letter.repeat(12)}`;

const note = (noteId: string, changes: Partial<ReviewNoteContent> = {}): Promise<ReviewNote> => createReviewNote({
  noteId, projectId: PROJECT, styleId: STYLE, reviewedRevisionHash: REVISION, body: "Shorten the hem",
  createdAt: "2026-10-01T09:00:00.000Z", updatedAt: "2026-10-01T09:00:00.000Z", ...changes,
}, crypto);

const opened: ReviewNotesStore[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const store of opened.splice(0)) store.close();
});

async function open(factory = new IDBFactory(), options: ReviewNotesStoreOptions = {}): Promise<ReviewNotesStore> {
  const store = await openReviewNotesStore({ factory, crypto, ...options });
  opened.push(store);
  return store;
}

async function rejected(operation: Promise<unknown>, code: string, message?: RegExp): Promise<void> {
  const error = await operation.then(() => undefined, (caught: unknown) => caught);
  expect(error).toMatchObject({ name: "ReviewNotesError", code });
  if (message) expect((error as Error).message).toMatch(message);
}

function raw(factory: IDBFactory, version?: number, upgrade?: (database: IDBDatabase) => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(REVIEW_NOTES_DATABASE_NAME, version);
    request.onupgradeneeded = () => upgrade?.(request.result);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function rawWrite(factory: IDBFactory, storeName: string, edit: (store: ReturnType<IDBTransaction["objectStore"]>) => void): Promise<void> {
  const database = await raw(factory);
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    edit(transaction.objectStore(storeName));
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
  database.close();
}

/** Every stored note and receipt record exactly as IndexedDB holds them. */
async function rawDump(factory: IDBFactory): Promise<{ notes: unknown[]; receipts: unknown[] }> {
  const database = await raw(factory);
  const transaction = database.transaction(["notes", "receipts"], "readonly");
  const read = (name: string): Promise<unknown[]> => new Promise(resolve => {
    const request = transaction.objectStore(name).getAll();
    request.onsuccess = () => resolve(request.result);
  });
  const dump = { notes: await read("notes"), receipts: await read("receipts") };
  database.close();
  return dump;
}

/** Simulates another tab writing after the store verified its snapshot but before its
 * readwrite transaction runs: IndexedDB runs overlapping readwrite transactions in creation order. */
function beforeNextWrite(edit: (transaction: IDBTransaction) => void): { fired: boolean } {
  const transaction = IDBDatabase.prototype.transaction;
  const state = { fired: false };
  const spy = vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, ...args: Parameters<IDBDatabase["transaction"]>) {
    if (args[1] === "readwrite") {
      spy.mockRestore();
      state.fired = true;
      edit(transaction.call(this, ["notes", "receipts"], "readwrite"));
    }
    return transaction.apply(this, args);
  });
  return state;
}

async function importPlan(store: ReviewNotesStore, incoming: readonly ReviewNote[], choice?: "keep-both" | "use-returned"): Promise<ReviewNotesImportPlan> {
  const current = await store.list(PROJECT);
  const preview = previewReviewNotesImport({
    projectId: PROJECT, current, resolveTarget: () => ({ styleKnown: true, revision: "current", targetKnown: true }),
    file: { format: "infinidrip-review-notes", schemaVersion: 1, projectId: PROJECT, notes: incoming, digest: "f".repeat(64) },
  });
  const choices = preview.items.filter(item => item.kind === "conflict").map(item => ({ noteId: item.incoming.noteId, choice: choice! }));
  return planReviewNotesImport(preview, { choices, acknowledged: [] }, crypto);
}

describe("review-notes store: saves and undo", () => {
  it("saves, lists, reopens and undoes edits and removals with exact records", async () => {
    const factory = new IDBFactory();
    const store = await open(factory);
    expect(await store.list(PROJECT)).toEqual([]);
    const first = await note(id("a").toUpperCase());
    const created = await store.save(first, null);
    expect(created.saved).toEqual([{ note: first }]);
    expect(created.receipt).toMatchObject({ projectId: PROJECT, kind: "save", changes: [{ noteId: first.noteId, before: null, after: { note: first } }] });
    expect(Date.parse(created.receipt!.committedAt)).not.toBeNaN();
    store.close();
    store.close();

    const reopened = await open(factory);
    // Project and note identity ignore case; the signed spelling is kept.
    expect(await reopened.list(PROJECT.toUpperCase())).toEqual([{ note: first }]);
    const edited = await note(id("a"), { body: "Shorten the hem 1 cm", baseNoteHash: first.contentHash });
    const update = await reopened.save(edited, first.contentHash);
    expect(update.receipt!.changes).toEqual([{ noteId: edited.noteId, before: { note: first }, after: { note: edited } }]);
    const removal = await reopened.delete(PROJECT, id("a").toUpperCase(), edited.contentHash);
    expect(removal).toEqual({ receipt: expect.objectContaining({ kind: "delete" }), saved: [] });
    expect(await reopened.list(PROJECT)).toEqual([]);
    expect((await reopened.listReceipts(PROJECT)).map(receipt => receipt.kind)).toEqual(["delete", "save", "save"]);

    expect(await reopened.rollback(removal.receipt!.receiptId)).toEqual({ receiptId: removal.receipt!.receiptId, restored: [{ note: edited }], removedNoteIds: [] });
    expect(await reopened.rollback(update.receipt!.receiptId.toUpperCase())).toMatchObject({ restored: [{ note: first }] });
    expect(await reopened.rollback(created.receipt!.receiptId)).toEqual({ receiptId: created.receipt!.receiptId, restored: [], removedNoteIds: [first.noteId] });
    expect(await reopened.list(PROJECT)).toEqual([]);
    expect(await reopened.listReceipts(PROJECT)).toEqual([]);
    await rejected(reopened.rollback(created.receipt!.receiptId), "not-found", /can no longer be undone/);
  });

  it("refuses stale saves and removals, including concurrent writers", async () => {
    const store = await open();
    const first = await note(id("a"));
    await store.save(first, null);
    await rejected(store.save(first, null), "stale", /changed in another window/);
    await rejected(store.save(await note(id("b")), first.contentHash), "stale");
    await rejected(store.delete(PROJECT, id("b"), first.contentHash), "stale");
    await rejected(store.delete(PROJECT, id("a"), "9".repeat(64)), "stale");

    const left = await note(id("a"), { body: "Left" });
    const right = await note(id("a"), { body: "Right" });
    const results = await Promise.allSettled([store.save(left, first.contentHash), store.save(right, first.contentHash)]);
    expect(results.map(result => result.status)).toEqual(["fulfilled", "rejected"]);
    expect(await store.list(PROJECT)).toEqual([{ note: left }]);
    expect(await store.listReceipts(PROJECT)).toHaveLength(2);
  });

  it("refuses rollback once a note changed afterwards and changes nothing", async () => {
    const store = await open();
    const first = await note(id("a"));
    const created = await store.save(first, null);
    const newer = await note(id("a"), { body: "Newer" });
    await store.save(newer, first.contentHash);
    await rejected(store.rollback(created.receipt!.receiptId), "rollback-refused", /nothing was undone/);
    expect(await store.list(PROJECT)).toEqual([{ note: newer }]);
    expect(await store.listReceipts(PROJECT)).toHaveLength(2);
  });

  it("lets only one of two concurrent rollbacks of the same receipt commit", async () => {
    const store = await open();
    const created = await store.save(await note(id("a")), null);
    const results = await Promise.allSettled([store.rollback(created.receipt!.receiptId), store.rollback(created.receipt!.receiptId)]);
    expect(results.map(result => result.status)).toEqual(["fulfilled", "rejected"]);
    await rejected(Promise.reject((results[1] as PromiseRejectedResult).reason), "not-found");
    expect(await store.list(PROJECT)).toEqual([]);
  });

  it("keeps the newest 20 receipts per project across reopen", async () => {
    const factory = new IDBFactory();
    const store = await open(factory);
    const other = await note(id("f"), { projectId: OTHER_PROJECT });
    const otherReceipt = await store.save(other, null);
    let previous: string | null = null;
    const receipts: string[] = [];
    for (let index = 0; index <= REVIEW_NOTES_RECEIPT_LIMIT; index += 1) {
      const next = await note(id("a"), { body: `Edit ${index}` });
      receipts.push((await store.save(next, previous)).receipt!.receiptId);
      previous = next.contentHash;
    }
    store.close();
    const reopened = await open(factory);
    const kept = await reopened.listReceipts(PROJECT);
    expect(kept.map(receipt => receipt.receiptId)).toEqual(receipts.slice(1).reverse());
    expect(await reopened.listReceipts(OTHER_PROJECT)).toEqual([otherReceipt.receipt]);
    await rejected(reopened.rollback(receipts[0]), "not-found");
  });
});

describe("review-notes store: import transactions", () => {
  it("applies adds, fast-forwards and Keep both copies atomically and rolls them back", async () => {
    const store = await open();
    const updated = await note(id("a"));
    const conflicted = await note(id("b"));
    const untouched = await note(id("c"));
    for (const value of [updated, conflicted, untouched]) await store.save(value, null);
    const forward = await note(id("a"), { body: "Phone", baseNoteHash: updated.contentHash });
    const returned = await note(id("b"), { body: "Phone" });
    const added = await note(id("d"));
    const plan = await importPlan(store, [forward, returned, added], "keep-both");
    const copy = plan.writes[1];
    const result = await store.apply(plan);
    expect(result.saved).toEqual([{ note: forward }, copy, { note: added }]);
    expect(result.receipt!.changes).toEqual([
      { noteId: forward.noteId, before: { note: updated }, after: { note: forward } },
      { noteId: copy.note.noteId, before: null, after: copy },
      { noteId: added.noteId, before: null, after: { note: added } },
    ]);
    const listed = await store.list(PROJECT);
    expect(listed).toHaveLength(5);
    expect(listed).toContainEqual(copy);
    expect(listed).toContainEqual({ note: conflicted });

    // Reimporting the same file creates nothing more.
    expect(await store.apply(await importPlan(store, [forward, returned, added]))).toEqual({ receipt: null, saved: [] });
    // Using a returned edit of the copy keeps its Keep both mapping.
    const copyEdit = await createReviewNote({ ...reviewNoteContent(copy.note), body: "Copy edit", baseNoteHash: copy.note.contentHash }, crypto);
    const second = await store.apply(await importPlan(store, [copyEdit]));
    expect(second.saved).toEqual([{ note: copyEdit, keptFromHash: returned.contentHash }]);
    await store.rollback(second.receipt!.receiptId);

    const undone = await store.rollback(result.receipt!.receiptId);
    expect(undone.restored).toEqual([{ note: updated }]);
    expect(undone.removedNoteIds).toEqual([copy.note.noteId, added.noteId]);
    expect(await store.list(PROJECT)).toEqual([{ note: updated }, { note: conflicted }, { note: untouched }]);
  });

  it("refuses a preview made stale by another writer and writes nothing", async () => {
    const store = await open();
    const first = await note(id("a"));
    await store.save(first, null);
    const plan = await importPlan(store, [await note(id("a"), { body: "Phone", baseNoteHash: first.contentHash }), await note(id("b"))]);
    const unrelated = await note(id("c"));
    await store.save(unrelated, null);
    await rejected(store.apply(plan), "stale");
    const desktop = await note(id("a"), { body: "Desktop" });
    await store.delete(PROJECT, id("c"), unrelated.contentHash);
    await store.save(desktop, first.contentHash);
    await rejected(store.apply(plan), "stale");
    expect(await store.list(PROJECT)).toEqual([{ note: desktop }]);
    expect(await store.listReceipts(PROJECT)).toHaveLength(4);
  });

  it("aborts every note and the receipt when a later write fails for quota", async () => {
    const store = await open();
    const first = await note(id("a"));
    await store.save(first, null);
    const plan = await importPlan(store, [await note(id("a"), { body: "Phone", baseNoteHash: first.contentHash }), await note(id("b"))]);
    const put = IDBObjectStore.prototype.put;
    let calls = 0;
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      calls += 1;
      if (calls === 2) throw Object.assign(new Error("disk full"), { name: "QuotaExceededError" });
      return put.apply(this, args);
    });
    await rejected(store.apply(plan), "quota-exceeded", /Nothing from this change was saved/);
    vi.restoreAllMocks();
    expect(await store.list(PROJECT)).toEqual([{ note: first }]);
    expect(await store.listReceipts(PROJECT)).toHaveLength(1);
    // The same preview remains applicable after the failure.
    expect((await store.apply(plan)).saved).toHaveLength(2);
  });

  it.each<[string, (plan: ReviewNotesImportPlan, other: ReviewNote) => ReviewNotesImportPlan]>([
    ["a tampered note", plan => ({ ...plan, writes: [{ note: { ...plan.writes[0].note, body: "Forged" } }] })],
    ["a note from another project", (plan, other) => ({ ...plan, writes: [{ note: other }] })],
    ["the same note twice", plan => ({ ...plan, writes: [plan.writes[0], { note: { ...plan.writes[0].note } }] })],
    ["a malformed copy mapping", plan => ({ ...plan, writes: [{ ...plan.writes[0], keptFromHash: "copy" }] })],
    ["an invalid project", plan => ({ ...plan, projectId: "project" })],
    ["a malformed expected version", plan => ({ ...plan, expected: [{ noteId: id("b"), contentHash: "old" }] })],
    ["a note expected twice", plan => ({
      ...plan, expected: [{ noteId: id("b"), contentHash: "9".repeat(64) }, { noteId: id("b").toUpperCase(), contentHash: "9".repeat(64) }],
    })],
  ])("rejects a plan containing %s before writing", async (_name, change) => {
    const store = await open();
    const other = await note(id("c"), { projectId: OTHER_PROJECT });
    const plan = await importPlan(store, [await note(id("a"))]);
    await rejected(store.apply(change(plan, other)), "invalid");
    expect(await store.list(PROJECT)).toEqual([]);
  });
});

describe("review-notes store: damaged data and invalid input", () => {
  it("reports damaged stored notes and receipts without changing them", async () => {
    const factory = new IDBFactory();
    const store = await open(factory);
    const first = await note(id("a"));
    const created = await store.save(first, null);
    const projectKey = PROJECT;
    const receiptId = created.receipt!.receiptId;
    // A changed body under the recorded hash is caught by verification.
    await rawWrite(factory, "notes", notes => notes.put({ projectKey, noteKey: id("a"), note: { ...first, body: "Tampered" } }));
    await rejected(store.list(PROJECT), "corrupt", /damaged/);
    await rawWrite(factory, "receipts", receipts => receipts.put({
      ...created.receipt!, projectKey, sequence: 1,
      changes: [{ noteId: first.noteId, before: null, after: { note: { ...first, body: "Tampered" } } }],
    }));
    await rejected(store.rollback(receiptId), "corrupt");
    // Structural damage is caught inside the transaction that reads it.
    await rawWrite(factory, "notes", notes => notes.put({ projectKey, noteKey: id("b"), note: first }));
    await rejected(store.list(PROJECT), "corrupt");
    await rejected(store.apply({ projectId: PROJECT, expected: [], writes: [{ note: await note(id("c")) }] }), "corrupt");
    await rawWrite(factory, "notes", notes => notes.put({ projectKey, noteKey: id("d"), note: "text" }));
    await rejected(store.save(await note(id("d")), null), "corrupt");

    for (const changes of [[], [{ noteId: first.noteId, before: null, after: "text" }]]) {
      await rawWrite(factory, "receipts", receipts => receipts.put({ ...created.receipt!, projectKey, sequence: 1, changes }));
      await rejected(store.listReceipts(PROJECT), "corrupt");
      await rejected(store.rollback(receiptId), "corrupt");
    }
  });

  type Operation = (store: ReviewNotesStore, first: ReviewNote, receiptId: string) => Promise<unknown>;
  const operations: [string, Operation][] = [
    ["save", async (store, first) => store.save(await note(id("a"), { body: "Edit", baseNoteHash: first.contentHash }), first.contentHash)],
    ["delete", (store, first) => store.delete(PROJECT, id("a"), first.contentHash)],
    ["import over the note", async (store, first) => store.apply({
      projectId: PROJECT, expected: [{ noteId: id("a"), contentHash: first.contentHash }],
      writes: [{ note: await note(id("a"), { body: "Phone", baseNoteHash: first.contentHash }) }],
    })],
    ["import beside the note", async (store, first) => store.apply({
      projectId: PROJECT, expected: [{ noteId: id("a"), contentHash: first.contentHash }], writes: [{ note: await note(id("b")) }],
    })],
    ["undo", (store, _first, receiptId) => store.rollback(receiptId)],
  ];

  async function savedFirst(): Promise<{ factory: IDBFactory; store: ReviewNotesStore; first: ReviewNote; receiptId: string }> {
    const factory = new IDBFactory();
    const store = await open(factory);
    const first = await note(id("a"));
    return { factory, store, first, receiptId: (await store.save(first, null)).receipt!.receiptId };
  }

  it.each(operations)("refuses %s over a damaged body that kept its hash, without listing first", async (_name, operation) => {
    const { factory, store, first, receiptId } = await savedFirst();
    await rawWrite(factory, "notes", notes => notes.put({ projectKey: PROJECT, noteKey: id("a"), note: { ...first, body: "Tampered" } }));
    const before = await rawDump(factory);
    await rejected(operation(store, first, receiptId), "corrupt", /damaged and were not changed/);
    expect(await rawDump(factory)).toEqual(before);
  });

  it.each(operations)("refuses %s when the body is damaged after verification but before writing", async (_name, operation) => {
    const { factory, store, first, receiptId } = await savedFirst();
    const tampered = { projectKey: PROJECT, noteKey: id("a"), note: { ...first, body: "Tampered" } };
    const { receipts } = await rawDump(factory);
    const race = beforeNextWrite(transaction => transaction.objectStore("notes").put(tampered));
    await rejected(operation(store, first, receiptId), "corrupt");
    expect(race.fired).toBe(true);
    expect(await rawDump(factory)).toEqual({ notes: [tampered], receipts });
  });

  it.each(operations)("reports %s as stale when another valid edit lands before writing", async (_name, operation) => {
    const { factory, store, first, receiptId } = await savedFirst();
    const rival = { projectKey: PROJECT, noteKey: id("a"), note: await note(id("a"), { body: "Rival" }) };
    const { receipts } = await rawDump(factory);
    const race = beforeNextWrite(transaction => transaction.objectStore("notes").put(rival));
    await rejected(operation(store, first, receiptId), "stale");
    expect(race.fired).toBe(true);
    expect(await rawDump(factory)).toEqual({ notes: [rival], receipts });
    expect(await store.list(PROJECT)).toEqual([{ note: rival.note }]);
  });

  it("refuses an undo whose receipt is rewritten or removed after verification", async () => {
    const { factory, store, first, receiptId } = await savedFirst();
    const before = await rawDump(factory);
    const [receipt] = before.receipts as Record<string, unknown>[];
    const rewritten = { ...receipt, committedAt: "2026-10-02T09:00:00.000Z" };
    beforeNextWrite(transaction => transaction.objectStore("receipts").put(rewritten));
    await rejected(store.rollback(receiptId), "corrupt");
    expect(await rawDump(factory)).toEqual({ notes: before.notes, receipts: [rewritten] });
    beforeNextWrite(transaction => transaction.objectStore("receipts").delete(receipt.sequence as number));
    await rejected(store.rollback(receiptId), "not-found");
    expect(await rawDump(factory)).toEqual({ notes: before.notes, receipts: [] });
    expect(await store.list(PROJECT)).toEqual([{ note: first }]);
  });

  type Damage = (receipt: Record<string, unknown>, change: Record<string, unknown>, other: { note: ReviewNote }) => Record<string, unknown>;
  it.each<[string, Damage]>([
    ["a changed body under its recorded hash", (receipt, change) => ({
      ...receipt, changes: [{ ...change, after: { note: { ...(change.after as { note: ReviewNote }).note, body: "Tampered" } } }],
    })],
    ["the same note twice", (receipt, change) => ({ ...receipt, kind: "import", changes: [change, { ...change }] })],
    ["a change with neither side", (receipt, change) => ({ ...receipt, changes: [{ ...change, after: null }] })],
    ["a removal that wrote a note", receipt => ({ ...receipt, kind: "delete" })],
    ["a save of two notes", (receipt, change, other) => ({
      ...receipt, changes: [change, { noteId: other.note.noteId, before: null, after: other }],
    })],
    ["an extra change field", (receipt, change) => ({ ...receipt, changes: [{ ...change, extra: true }] })],
    ["a non-canonical date", receipt => ({ ...receipt, committedAt: "2026-10-01T09:00:00Z" })],
    ["a fractional sequence", receipt => ({ ...receipt, sequence: 1.5 })],
    ["a zero sequence", receipt => ({ ...receipt, sequence: 0 })],
  ])("refuses to list or undo a receipt with %s and changes nothing", async (_name, damage) => {
    const { factory, store, receiptId } = await savedFirst();
    const [receipt] = (await rawDump(factory)).receipts as Record<string, unknown>[];
    const other = { note: await note(id("b")) };
    await rawWrite(factory, "receipts", receipts => {
      receipts.delete(1);
      receipts.put(damage(receipt, (receipt.changes as Record<string, unknown>[])[0], other));
    });
    const before = await rawDump(factory);
    await rejected(store.listReceipts(PROJECT), "corrupt");
    await rejected(store.rollback(receiptId), "corrupt");
    expect(await rawDump(factory)).toEqual(before);
  });

  it.each<[string, (store: ReviewNotesStore, first: ReviewNote) => Promise<unknown>]>([
    ["list with a malformed project", store => store.list("project")],
    ["receipts for a malformed project", store => store.listReceipts("")],
    ["save with a malformed expected version", (store, first) => store.save(first, "old")],
    ["save of a tampered note", (store, first) => store.save({ ...first, body: "Forged" }, null)],
    ["delete with a malformed note", (store, first) => store.delete(PROJECT, "note", first.contentHash)],
    ["delete with a malformed expected version", store => store.delete(PROJECT, id("a"), "")],
    ["rollback with a malformed receipt", store => store.rollback("receipt")],
  ])("rejects %s before any transaction", async (_name, operation) => {
    const store = await open();
    await rejected(operation(store, await note(id("a"))), "invalid");
    expect(await store.listReceipts(PROJECT)).toEqual([]);
  });
});

describe("review-notes store: platform boundaries", () => {
  const stubFactory = (fire: (request: Record<string, unknown>) => void, database?: unknown): IDBFactory => ({
    open: () => {
      const request: Record<string, unknown> = { result: database };
      queueMicrotask(() => fire(request));
      return request;
    },
  }) as unknown as IDBFactory;
  const call = (request: Record<string, unknown>, name: string): void => (request[name] as () => void)();

  it("reports unavailable storage or crypto", async () => {
    await rejected(openReviewNotesStore(), "unavailable", /unavailable in this browser profile/);
    await rejected(openReviewNotesStore({ factory: new IDBFactory(), crypto: {} as Crypto }), "unavailable");
    await rejected(openReviewNotesStore({ factory: new IDBFactory(), crypto: { subtle: crypto.subtle } as Crypto }), "unavailable");
    const throwing = { open: () => { throw new Error("SecurityError"); } } as unknown as IDBFactory;
    await rejected(openReviewNotesStore({ factory: throwing, crypto }), "unavailable");
    await rejected(openReviewNotesStore({ factory: stubFactory(request => { request.error = null; call(request, "onerror"); }), crypto }), "unavailable");
  });

  it("reports a blocked open and closes a connection that arrives later", async () => {
    const database = { close: vi.fn() };
    const factory = stubFactory(request => { call(request, "onblocked"); call(request, "onsuccess"); }, database);
    await rejected(openReviewNotesStore({ factory, crypto }), "blocked", /Close other InfiniDrip tabs/);
    expect(database.close).toHaveBeenCalledOnce();
  });

  it("refuses newer or foreign database layouts without changing them", async () => {
    const newer = new IDBFactory();
    (await raw(newer, 2)).close();
    await rejected(openReviewNotesStore({ factory: newer, crypto }), "unsupported-version", /newer application version/);
    const empty = new IDBFactory();
    (await raw(empty, 1)).close();
    await rejected(openReviewNotesStore({ factory: empty, crypto }), "unsupported-version", /unsupported layout/);
    const unindexed = new IDBFactory();
    (await raw(unindexed, 1, database => {
      database.createObjectStore("notes");
      database.createObjectStore("receipts");
    })).close();
    await rejected(openReviewNotesStore({ factory: unindexed, crypto }), "unsupported-version");
  });

  interface Layout {
    notesKeyPath: string | string[]; autoIncrement: boolean; receiptUnique: boolean;
    projectPath: string; multiEntry: boolean; extraIndex: boolean; extraStore: boolean; receiptIndex: string;
  }
  const valid: Layout = {
    notesKeyPath: ["projectKey", "noteKey"], autoIncrement: true, receiptUnique: true,
    projectPath: "projectKey", multiEntry: false, extraIndex: false, extraStore: false, receiptIndex: "receiptId",
  };
  it.each<[string, Partial<Layout>]>([
    ["notes keyed by note only", { notesKeyPath: "noteKey" }],
    ["receipts without generated sequences", { autoIncrement: false }],
    ["a non-unique receipt identity", { receiptUnique: false }],
    ["a renamed receipt index", { receiptIndex: "receipt" }],
    ["a project index on another field", { projectPath: "projectId" }],
    ["a multi-entry project index", { multiEntry: true }],
    ["an extra index", { extraIndex: true }],
    ["an extra store", { extraStore: true }],
  ])("refuses a version-1 layout with %s and leaves its records", async (_name, change) => {
    const seeded = { projectKey: PROJECT, noteKey: id("a"), note: "kept" };
    const factory = await build({ ...valid, ...change }, seeded);
    await rejected(openReviewNotesStore({ factory, crypto }), "unsupported-version", /unsupported layout/);
    expect(await rawDump(factory)).toEqual({ notes: [seeded], receipts: [] });
  });

  it("opens an independently built version-1 layout", async () => {
    const factory = await build(valid, { projectKey: PROJECT, noteKey: id("a"), note: await note(id("a")) });
    expect(await (await open(factory)).list(PROJECT)).toHaveLength(1);
  });

  async function build(layout: Layout, seeded: object): Promise<IDBFactory> {
    const factory = new IDBFactory();
    (await raw(factory, 1, database => {
      const notes = database.createObjectStore("notes", { keyPath: layout.notesKeyPath });
      notes.createIndex("projectKey", layout.projectPath, { multiEntry: layout.multiEntry });
      if (layout.extraIndex) notes.createIndex("noteKey", "noteKey");
      notes.add(seeded);
      const receipts = database.createObjectStore("receipts", { keyPath: "sequence", autoIncrement: layout.autoIncrement });
      receipts.createIndex(layout.receiptIndex, "receiptId", { unique: layout.receiptUnique });
      receipts.createIndex("projectKey", "projectKey");
      if (layout.extraStore) database.createObjectStore("projects");
    })).close();
    return factory;
  }

  it("closes when a newer version opens elsewhere and refuses later work", async () => {
    const factory = new IDBFactory();
    const onVersionChange = vi.fn();
    const store = await open(factory, { onVersionChange });
    (await raw(factory, 2)).close();
    expect(onVersionChange).toHaveBeenCalledOnce();
    await rejected(store.list(PROJECT), "closed", /Reopen it/);
    const quiet = await open(new IDBFactory());
    quiet.close();
    await rejected(quiet.save(await note(id("a")), null), "closed");
  });

  it("maps a failed request to a transaction error and keeps earlier notes", async () => {
    const fixed = { subtle: crypto.subtle, randomUUID: () => id("e") } as unknown as Crypto;
    const store = await open(new IDBFactory(), { crypto: fixed });
    const first = await note(id("a"));
    await store.save(first, null);
    // A repeated receipt identity violates the unique index inside the transaction.
    await rejected(store.save(await note(id("b")), null), "transaction", /Nothing was saved/);
    expect(await store.list(PROJECT)).toEqual([{ note: first }]);
  });

  it("reports a digest failure while reading without calling notes damaged", async () => {
    const factory = new IDBFactory();
    await (await open(factory)).save(await note(id("a")), null);
    const blocked = { subtle: { digest: () => Promise.reject(new Error("blocked")) }, randomUUID: () => id("e") } as unknown as Crypto;
    const store = await open(factory, { crypto: blocked });
    await rejected(store.list(PROJECT), "transaction");
  });
});

describe("review-notes store: device-local exchange memory", () => {
  it("records only notes still at the sent version and carries the memory through edits and undo", async () => {
    const factory = new IDBFactory();
    const store = await open(factory);
    const first = await note(id("a"));
    const other = await note(id("b"));
    await store.save(first, null);
    await store.save(other, null);
    await store.recordSent(PROJECT, []);
    expect(await store.list(PROJECT)).toEqual([{ note: first }, { note: other }]);

    await store.recordSent(PROJECT.toUpperCase(), [first, await note(id("c"))]);
    expect(await store.list(PROJECT)).toEqual([{ note: first, exchangedHash: first.contentHash }, { note: other }]);

    const edited = await note(id("a"), { body: "Edited", baseNoteHash: first.contentHash });
    const update = await store.save(edited, first.contentHash);
    expect(update.saved).toEqual([{ note: edited }]);
    // A version that is no longer current is not recorded over the newer one.
    await store.recordSent(PROJECT, [first]);
    expect((await store.list(PROJECT))[0]).toEqual({ note: edited, exchangedHash: first.contentHash });

    // Sending the edit does not make its undo refuse, and the undo restores the older memory.
    await store.recordSent(PROJECT, [edited]);
    await store.rollback(update.receipt!.receiptId);
    expect((await store.list(PROJECT))[0]).toEqual({ note: first, exchangedHash: first.contentHash });

    const removal = await store.delete(PROJECT, id("a"), first.contentHash);
    await store.rollback(removal.receipt!.receiptId);
    store.close();
    expect((await (await open(factory)).list(PROJECT))[0]).toEqual({ note: first, exchangedHash: first.contentHash });
  });

  it("remembers an adopted returned note, not a Keep both copy, and still undoes the import after sending it", async () => {
    const store = await open();
    const updated = await note(id("a"));
    const conflicted = await note(id("b"));
    for (const value of [updated, conflicted]) await store.save(value, null);
    await store.recordSent(PROJECT, [updated, conflicted]);
    const forward = await note(id("a"), { body: "Phone", baseNoteHash: updated.contentHash });
    const returned = await note(id("b"), { body: "Phone" });
    const added = await note(id("d"));
    const plan = await importPlan(store, [forward, returned, added], "keep-both");
    const copy = plan.writes[1];
    const result = await store.apply(plan);
    const listed = await store.list(PROJECT);
    expect(listed).toHaveLength(4);
    expect(listed).toEqual(expect.arrayContaining([
      { note: forward, exchangedHash: forward.contentHash },
      { note: conflicted, exchangedHash: conflicted.contentHash },
      { note: added, exchangedHash: added.contentHash },
      copy,
    ]));
    await store.recordSent(PROJECT, [forward, conflicted, added, copy.note]);
    await store.rollback(result.receipt!.receiptId);
    expect(await store.list(PROJECT)).toEqual([
      { note: updated, exchangedHash: updated.contentHash }, { note: conflicted, exchangedHash: conflicted.contentHash },
    ]);
  });

  it("never records over a change that lands first", async () => {
    const factory = new IDBFactory();
    const store = await open(factory);
    const first = await note(id("a"));
    await store.save(first, null);
    const rival = { projectKey: PROJECT, noteKey: id("a"), note: await note(id("a"), { body: "Rival" }) };
    const race = beforeNextWrite(transaction => transaction.objectStore("notes").put(rival));
    await rejected(store.recordSent(PROJECT, [first]), "stale");
    expect(race.fired).toBe(true);
    expect((await rawDump(factory)).notes).toEqual([rival]);
  });

  it("does not mistake an export recorded by another window for damage", async () => {
    const factory = new IDBFactory();
    const store = await open(factory);
    const first = await note(id("a"));
    const created = await store.save(first, null);
    const sent = { projectKey: PROJECT, noteKey: id("a"), note: first, exchangedHash: first.contentHash };
    const edited = await note(id("a"), { body: "Edited" });
    const saveRace = beforeNextWrite(transaction => transaction.objectStore("notes").put(sent));
    const update = await store.save(edited, first.contentHash);
    expect(saveRace.fired).toBe(true);
    expect(await store.list(PROJECT)).toEqual([{ note: edited, exchangedHash: first.contentHash }]);
    const undoRace = beforeNextWrite(transaction => transaction.objectStore("notes").put({ ...sent, note: edited, exchangedHash: edited.contentHash }));
    await store.rollback(update.receipt!.receiptId);
    expect(undoRace.fired).toBe(true);
    expect(await store.list(PROJECT)).toEqual([{ note: first, exchangedHash: first.contentHash }]);
    await store.rollback(created.receipt!.receiptId);
    expect(await store.list(PROJECT)).toEqual([]);
  });

  it("reports a malformed memory as damage and rejects recording for a malformed project", async () => {
    const factory = new IDBFactory();
    const store = await open(factory);
    const first = await note(id("a"));
    await store.save(first, null);
    await rejected(store.recordSent("project", [first]), "invalid");
    await rawWrite(factory, "notes", notes => notes.put({ projectKey: PROJECT, noteKey: id("a"), note: first, exchangedHash: "sent" }));
    await rejected(store.list(PROJECT), "corrupt");
    await rejected(store.recordSent(PROJECT, [first]), "corrupt");
  });
});

describe("review-notes store: unreadable rows", () => {
  /** A keyPath store cannot be written with these, so damage is injected at the read boundary. */
  const answering = <T extends object>(request: T, value: unknown): T =>
    Object.defineProperty(request, "result", { configurable: true, get: () => value, set: () => {} });

  it.each<[string, unknown]>([["null", null], ["a number", 7], ["text", "row"]])("reports a note row that is %s as damaged", async (_name, row) => {
    const store = await open();
    const first = await note(id("a"));
    await store.save(first, null);
    const get = IDBObjectStore.prototype.get;
    vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["get"]>) {
      return answering(get.apply(this, args), row);
    });
    await rejected(store.delete(PROJECT, id("a"), first.contentHash), "corrupt", /^Saved notes are damaged and were not changed\.$/);
    const getAll = IDBIndex.prototype.getAll;
    vi.spyOn(IDBIndex.prototype, "getAll").mockImplementation(function (this: IDBIndex, ...args: Parameters<IDBIndex["getAll"]>) {
      return answering(getAll.apply(this, args), [row]);
    });
    await rejected(store.list(PROJECT), "corrupt");
    // The same unreadable value in the receipt history.
    await rejected(store.listReceipts(PROJECT), "corrupt");
  });

  it.each<[string, unknown]>([["null", null], ["a number", 7]])("reports an undo record that is %s as damaged", async (_name, row) => {
    const store = await open();
    const created = await store.save(await note(id("a")), null);
    const get = IDBIndex.prototype.get;
    vi.spyOn(IDBIndex.prototype, "get").mockImplementation(function (this: IDBIndex, ...args: Parameters<IDBIndex["get"]>) {
      return answering(get.apply(this, args), row);
    });
    await rejected(store.rollback(created.receipt!.receiptId), "corrupt");
  });
});
