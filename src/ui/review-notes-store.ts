import {
  isReviewNoteHash, isReviewNoteUuid, ReviewNotesError, reviewNoteIdKey, verifyReviewNote,
  type ReviewNote,
} from "./review-notes";
import type { ReviewNotesImportPlan, StoredReviewNote } from "./review-notes-merge";

export const REVIEW_NOTES_DATABASE_NAME = "infinidrip-review-notes";
export const REVIEW_NOTES_DATABASE_VERSION = 1;
export const REVIEW_NOTES_RECEIPT_LIMIT = 20;

export interface ReviewNotesStoreOptions {
  readonly factory?: IDBFactory;
  readonly databaseName?: string;
  readonly crypto?: Crypto;
  readonly onVersionChange?: () => void;
}

export interface ReviewNotesChange {
  readonly noteId: string;
  readonly before: StoredReviewNote | null;
  readonly after: StoredReviewNote | null;
}

export interface ReviewNotesReceipt {
  readonly receiptId: string;
  readonly projectId: string;
  readonly kind: "save" | "delete" | "import";
  /** Informational only; never used to order or decide merges. */
  readonly committedAt: string;
  readonly changes: readonly ReviewNotesChange[];
}

export interface ReviewNotesCommit {
  /** Null only when an import plan had nothing to write. */
  readonly receipt: ReviewNotesReceipt | null;
  readonly saved: readonly StoredReviewNote[];
}

export interface ReviewNotesRollback {
  readonly receiptId: string;
  readonly restored: readonly StoredReviewNote[];
  readonly removedNoteIds: readonly string[];
}

export interface ReviewNotesStore {
  close(): void;
  list(projectId: string): Promise<readonly StoredReviewNote[]>;
  /** Newest first; at most REVIEW_NOTES_RECEIPT_LIMIT per project. */
  listReceipts(projectId: string): Promise<readonly ReviewNotesReceipt[]>;
  save(note: ReviewNote, expectedHash: string | null): Promise<ReviewNotesCommit>;
  delete(projectId: string, noteId: string, expectedHash: string): Promise<ReviewNotesCommit>;
  apply(plan: ReviewNotesImportPlan): Promise<ReviewNotesCommit>;
  /** Remembers the versions this device handed over. Note content is never changed. */
  recordSent(projectId: string, notes: readonly ReviewNote[]): Promise<void>;
  rollback(receiptId: string): Promise<ReviewNotesRollback>;
}

const NOTES = "notes";
const RECEIPTS = "receipts";
const BY_PROJECT = "projectKey";
const BY_RECEIPT = "receiptId";

/** The exact version-1 layout: created on upgrade and required on every open. */
const LAYOUT: Readonly<Record<string, {
  readonly keyPath: string | readonly string[];
  readonly autoIncrement: boolean;
  readonly indexes: Readonly<Record<string, { readonly keyPath: string; readonly unique: boolean }>>;
}>> = {
  [NOTES]: {
    keyPath: ["projectKey", "noteKey"], autoIncrement: false,
    indexes: { [BY_PROJECT]: { keyPath: "projectKey", unique: false } },
  },
  [RECEIPTS]: {
    keyPath: "sequence", autoIncrement: true,
    indexes: { [BY_RECEIPT]: { keyPath: "receiptId", unique: true }, [BY_PROJECT]: { keyPath: "projectKey", unique: false } },
  },
};

interface NoteRecord extends StoredReviewNote {
  readonly projectKey: string;
  readonly noteKey: string;
}

interface ReceiptRecord extends ReviewNotesReceipt {
  readonly projectKey: string;
  readonly sequence?: number;
}

interface Stores {
  readonly notes: IDBObjectStore;
  readonly receipts: IDBObjectStore;
}

type Guard = (action: () => void) => () => void;

const error = (code: ReviewNotesError["code"], message: string): ReviewNotesError => new ReviewNotesError(message, code);
const corrupt = (): ReviewNotesError => error("corrupt", "Saved notes are damaged and were not changed.");
const stale = (): ReviewNotesError =>
  error("stale", "These notes changed in another window. Nothing was saved; reload them and try again.");
const notFound = (): ReviewNotesError => error("not-found", "That change can no longer be undone.");
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const canonicalTime = (value: unknown): boolean =>
  typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

/** Structural equality of stored values, independent of key order. */
function same(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null
    || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key =>
    Object.prototype.hasOwnProperty.call(right, key)
    && same((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]));
}

function storageError(caught: unknown): ReviewNotesError {
  if (caught instanceof ReviewNotesError) return caught;
  if ((caught as Error | null)?.name === "QuotaExceededError") {
    return error("quota-exceeded", "Local storage is full. Nothing from this change was saved; free space and retry.");
  }
  return error("transaction", "The notes change could not be completed. Nothing was saved; retry.");
}

function idKey(value: unknown): string {
  if (!isReviewNoteUuid(value)) throw new ReviewNotesError("The project, note or undo reference is invalid.");
  return reviewNoteIdKey(value);
}

function storedShape(value: unknown, projectKey: string, noteKey: string): value is StoredReviewNote {
  if (!isRecord(value)) return false;
  const { note, keptFromHash, exchangedHash, ...rest } = value;
  return Object.keys(rest).length === 0 && isRecord(note)
    && isReviewNoteUuid(note.noteId) && reviewNoteIdKey(note.noteId) === noteKey
    && isReviewNoteUuid(note.projectId) && reviewNoteIdKey(note.projectId) === projectKey
    && isReviewNoteHash(note.contentHash) && (keptFromHash === undefined || isReviewNoteHash(keptFromHash))
    && (exchangedHash === undefined || isReviewNoteHash(exchangedHash));
}

// A missing row is undefined; any other non-object is damage, not a failed request.
function noteRecord(value: unknown): NoteRecord | null {
  if (value === undefined) return null;
  if (!isRecord(value)) throw corrupt();
  const { projectKey, noteKey, ...stored } = value as unknown as NoteRecord;
  if (!storedShape(stored, projectKey, noteKey)) throw corrupt();
  return value as unknown as NoteRecord;
}

/** Synchronous layout check; the notes inside still need `verify` before use. */
function receiptRecord(value: unknown): ReceiptRecord {
  if (!isRecord(value)) throw corrupt();
  const { receiptId, projectKey, projectId, kind, committedAt, sequence, changes, ...rest } = value;
  const side = (stored: unknown, noteKey: string): boolean => stored === null || storedShape(stored, projectKey as string, noteKey);
  const noteKeys = new Set<string>();
  // Saves and imports always write a note; a removal always had one. Each note appears once.
  const change = (entry: unknown): boolean => {
    if (!isRecord(entry) || Object.keys(entry).length !== 3 || !isReviewNoteUuid(entry.noteId)) return false;
    const noteKey = reviewNoteIdKey(entry.noteId);
    if (noteKeys.has(noteKey)) return false;
    noteKeys.add(noteKey);
    return side(entry.before, noteKey) && side(entry.after, noteKey)
      && (kind === "delete" ? entry.before !== null && entry.after === null : entry.after !== null);
  };
  if (Object.keys(rest).length > 0 || !isReviewNoteUuid(receiptId) || !isReviewNoteUuid(projectId)
    || reviewNoteIdKey(projectId) !== projectKey || !["save", "delete", "import"].includes(kind as string)
    || !canonicalTime(committedAt) || !Number.isSafeInteger(sequence) || (sequence as number) < 1
    || !Array.isArray(changes) || changes.length === 0 || (kind !== "import" && changes.length !== 1) || !changes.every(change)) {
    throw corrupt();
  }
  return value as unknown as ReceiptRecord;
}

const receiptNotes = (receipts: readonly ReviewNotesReceipt[]): StoredReviewNote[] =>
  receipts.flatMap(({ changes }) => changes.flatMap(({ before, after }) => [before, after].filter(side => side !== null)));

const stored = (note: ReviewNote, keptFromHash: string | undefined): StoredReviewNote =>
  keptFromHash === undefined ? { note } : { note, keptFromHash };
/** The note version alone, as written by a change and compared before an undo. */
const exposed = (record: StoredReviewNote): StoredReviewNote => stored(record.note, record.keptFromHash);
/** The version plus this device's exchange memory, which an undo must restore with it. */
const remembered = (record: StoredReviewNote): StoredReviewNote => record.exchangedHash === undefined
  ? exposed(record) : { ...exposed(record), exchangedHash: record.exchangedHash };
const toRecord = (value: StoredReviewNote): NoteRecord =>
  ({ ...value, projectKey: reviewNoteIdKey(value.note.projectId), noteKey: reviewNoteIdKey(value.note.noteId) });
const publicReceipt = ({ receiptId, projectId, kind, committedAt, changes }: ReceiptRecord): ReviewNotesReceipt =>
  ({ receiptId, projectId, kind, committedAt, changes });

/** Runs request callbacks only, so the native transaction cannot auto-commit
 * between a compare and its writes. Resolves only after `complete`. */
function transact<T>(database: IDBDatabase, mode: IDBTransactionMode,
  start: (stores: Stores, guard: Guard, finish: (value: T) => void) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction([NOTES, RECEIPTS], mode);
    let failure: unknown;
    let result: T;
    const guard: Guard = action => () => {
      try {
        action();
      } catch (caught) {
        failure = caught;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(failure ?? transaction.error);
    guard(() => start({ notes: transaction.objectStore(NOTES), receipts: transaction.objectStore(RECEIPTS) },
      guard, value => { result = value; }))();
  });
}

function readProject(stores: Stores, projectKey: string, guard: Guard, next: (notes: Map<string, NoteRecord>) => void): void {
  const request = stores.notes.index(BY_PROJECT).getAll(projectKey);
  request.onsuccess = guard(() => next(new Map(request.result.map(value => {
    const record = noteRecord(value)!;
    return [record.noteKey, record];
  }))));
}

/** Reads the whole project, or only the named notes, keyed by note key. */
function readNotes(stores: Stores, projectKey: string, noteKeys: readonly string[] | undefined, guard: Guard,
  next: (notes: Map<string, NoteRecord>) => void): void {
  if (!noteKeys) {
    readProject(stores, projectKey, guard, next);
    return;
  }
  const notes = new Map<string, NoteRecord>();
  let pending = noteKeys.length;
  for (const noteKey of noteKeys) {
    const request = stores.notes.get([projectKey, noteKey]);
    request.onsuccess = guard(() => {
      const record = noteRecord(request.result);
      if (record) notes.set(noteKey, record);
      pending -= 1;
      if (pending === 0) next(notes);
    });
  }
}

/** Another window may record an export at any time without changing the note. */
const withoutMemory = (record: NoteRecord | undefined): object | undefined => record && { ...record, exchangedHash: undefined };

/** Refuses unless the notes read inside the readwrite transaction are exactly the
 * verified snapshot: another valid version is stale, the same version with
 * different stored content is damage. */
function unchanged(snapshot: ReadonlyMap<string, NoteRecord>, current: ReadonlyMap<string, NoteRecord>): void {
  for (const key of new Set([...snapshot.keys(), ...current.keys()])) {
    const verified = snapshot.get(key);
    const now = current.get(key);
    if (same(withoutMemory(verified), withoutMemory(now))) continue;
    throw verified?.note.contentHash === now?.note.contentHash ? corrupt() : stale();
  }
}

const exposedOrNull = (record: NoteRecord | undefined): StoredReviewNote | null => record ? exposed(record) : null;
const rememberedOrNull = (record: NoteRecord | undefined): StoredReviewNote | null => record ? remembered(record) : null;

function addReceipt(stores: Stores, receipt: ReviewNotesReceipt, guard: Guard): void {
  const projectKey = reviewNoteIdKey(receipt.projectId);
  stores.receipts.add({ ...receipt, projectKey });
  const keys = stores.receipts.index(BY_PROJECT).getAllKeys(projectKey);
  keys.onsuccess = guard(() => {
    for (const key of keys.result.slice(0, -REVIEW_NOTES_RECEIPT_LIMIT)) stores.receipts.delete(key);
  });
}

class IndexedDbReviewNotesStore implements ReviewNotesStore {
  private closed = false;

  constructor(private readonly database: IDBDatabase, private readonly crypto: Crypto, onVersionChange?: () => void) {
    database.onversionchange = () => {
      this.close();
      onVersionChange?.();
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.database.close();
  }

  list(projectId: string): Promise<readonly StoredReviewNote[]> {
    return this.guarded(async () => {
      return [...(await this.snapshot(idKey(projectId))).values()].map(remembered);
    });
  }

  listReceipts(projectId: string): Promise<readonly ReviewNotesReceipt[]> {
    return this.guarded(async () => {
      const projectKey = idKey(projectId);
      const records = await this.run<unknown[]>("readonly", ({ receipts }, guard, finish) => {
        const request = receipts.index(BY_PROJECT).getAll(projectKey);
        request.onsuccess = guard(() => finish(request.result));
      });
      const receipts = records.map(receiptRecord);
      await this.verify(receiptNotes(receipts));
      return receipts.reverse().map(publicReceipt);
    });
  }

  save(note: ReviewNote, expectedHash: string | null): Promise<ReviewNotesCommit> {
    return this.guarded(async () => {
      if (expectedHash !== null && !isReviewNoteHash(expectedHash)) throw new ReviewNotesError("The expected note version is invalid.");
      const verified = await verifyReviewNote(note, this.crypto);
      const noteKey = reviewNoteIdKey(verified.noteId);
      const receipt = this.receipt(verified.projectId, "save");
      return this.commit<ReviewNotesCommit>(reviewNoteIdKey(verified.projectId), [noteKey], (stores, current, guard, finish) => {
        const before = current.get(noteKey);
        if ((before?.note.contentHash ?? null) !== expectedHash) throw stale();
        const after = stored(verified, before?.keptFromHash);
        // A local edit keeps the memory of what was last exchanged.
        stores.notes.put(toRecord({ ...after, ...(before?.exchangedHash === undefined ? {} : { exchangedHash: before.exchangedHash }) }));
        const committed = { ...receipt, changes: [{ noteId: verified.noteId, before: rememberedOrNull(before), after }] };
        addReceipt(stores, committed, guard);
        finish({ receipt: committed, saved: [after] });
      });
    });
  }

  delete(projectId: string, noteId: string, expectedHash: string): Promise<ReviewNotesCommit> {
    return this.guarded(async () => {
      const [projectKey, noteKey] = [idKey(projectId), idKey(noteId)];
      if (!isReviewNoteHash(expectedHash)) throw new ReviewNotesError("The expected note version is invalid.");
      const receipt = this.receipt(projectId, "delete");
      return this.commit<ReviewNotesCommit>(projectKey, [noteKey], (stores, current, guard, finish) => {
        const before = current.get(noteKey);
        if (before?.note.contentHash !== expectedHash) throw stale();
        stores.notes.delete([projectKey, noteKey]);
        const committed = { ...receipt, changes: [{ noteId: before.note.noteId, before: remembered(before), after: null }] };
        addReceipt(stores, committed, guard);
        finish({ receipt: committed, saved: [] });
      });
    });
  }

  apply(plan: ReviewNotesImportPlan): Promise<ReviewNotesCommit> {
    return this.guarded(async () => {
      const projectKey = idKey(plan.projectId);
      const expected = new Map(plan.expected.map(({ noteId, contentHash }) => [idKey(noteId), contentHash]));
      if (expected.size !== plan.expected.length || [...expected.values()].some(value => !isReviewNoteHash(value))) {
        throw new ReviewNotesError("The import plan is invalid.");
      }
      const writes = await Promise.all(plan.writes.map(async write => {
        if (write.keptFromHash !== undefined && !isReviewNoteHash(write.keptFromHash)) {
          throw new ReviewNotesError("The import plan is invalid.");
        }
        return stored(await verifyReviewNote(write.note, this.crypto), write.keptFromHash);
      }));
      const keys = new Set(writes.map(({ note }) => reviewNoteIdKey(note.noteId)));
      if (keys.size !== writes.length || writes.some(({ note }) => reviewNoteIdKey(note.projectId) !== projectKey)) {
        throw new ReviewNotesError("The import plan is invalid.");
      }
      if (writes.length === 0) return { receipt: null, saved: [] };
      const receipt = this.receipt(plan.projectId, "import");
      return this.commit<ReviewNotesCommit>(projectKey, undefined, (stores, current, guard, finish) => {
        if (current.size !== expected.size
          || [...expected].some(([key, contentHash]) => current.get(key)?.note.contentHash !== contentHash)) throw stale();
        const changes = writes.map(write => {
          const before = current.get(reviewNoteIdKey(write.note.noteId));
          const after = before ? stored(write.note, before.keptFromHash) : write;
          // A returned note adopted as it is was received from the other device; a Keep-both copy was not.
          stores.notes.put(toRecord(write.keptFromHash === undefined ? { ...after, exchangedHash: write.note.contentHash } : after));
          return { noteId: write.note.noteId, before: rememberedOrNull(before), after };
        });
        const committed = { ...receipt, changes };
        addReceipt(stores, committed, guard);
        finish({ receipt: committed, saved: changes.map(({ after }) => after) });
      });
    });
  }

  recordSent(projectId: string, notes: readonly ReviewNote[]): Promise<void> {
    return this.guarded(async () => this.commit<void>(idKey(projectId), undefined, (stores, current) => {
      for (const { noteId, contentHash } of notes) {
        const record = current.get(reviewNoteIdKey(noteId));
        // A note edited since it was sent keeps its older, still shared, memory.
        if (record?.note.contentHash === contentHash) stores.notes.put({ ...record, exchangedHash: contentHash });
      }
    }));
  }

  rollback(receiptId: string): Promise<ReviewNotesRollback> {
    return this.guarded(async () => {
      const receiptKey = idKey(receiptId);
      const found = await this.run<unknown>("readonly", ({ receipts }, guard, finish) => {
        const request = receipts.index(BY_RECEIPT).get(receiptKey);
        request.onsuccess = guard(() => finish(request.result));
      });
      if (found === undefined) throw notFound();
      const receipt = receiptRecord(found);
      await this.verify(receiptNotes([receipt]));
      const noteKeys = receipt.changes.map(({ noteId }) => reviewNoteIdKey(noteId));
      const snapshot = await this.snapshot(receipt.projectKey, noteKeys);
      return this.run<ReviewNotesRollback>("readwrite", (stores, guard, finish) => {
        const again = stores.receipts.index(BY_RECEIPT).get(receiptKey);
        again.onsuccess = guard(() => {
          if (again.result === undefined) throw notFound();
          // Receipts are never rewritten, so any difference from the verified copy is damage.
          if (!same(again.result, found)) throw corrupt();
          readNotes(stores, receipt.projectKey, noteKeys, guard, current => {
            unchanged(snapshot, current);
            if (receipt.changes.some(({ noteId, after }) => !same(exposedOrNull(current.get(reviewNoteIdKey(noteId))), after))) {
              throw error("rollback-refused", "A note changed after this import or edit, so nothing was undone.");
            }
            const restored: StoredReviewNote[] = [];
            const removedNoteIds: string[] = [];
            for (const { noteId, before } of receipt.changes) {
              if (before) {
                stores.notes.put(toRecord(before));
                restored.push(exposed(before));
              } else {
                stores.notes.delete([receipt.projectKey, reviewNoteIdKey(noteId)]);
                removedNoteIds.push(noteId);
              }
            }
            stores.receipts.delete(receipt.sequence!);
            finish({ receiptId: receipt.receiptId, restored, removedNoteIds });
          });
        });
      });
    });
  }

  private receipt(projectId: string, kind: ReviewNotesReceipt["kind"]): Omit<ReviewNotesReceipt, "changes"> {
    return { receiptId: this.crypto.randomUUID(), projectId, kind, committedAt: new Date().toISOString() };
  }

  /** Async hash checks run before any readwrite transaction opens. */
  private async verify(records: readonly StoredReviewNote[]): Promise<void> {
    await Promise.all(records.map(record => verifyReviewNote(record.note, this.crypto).catch((caught: unknown) => {
      throw caught instanceof ReviewNotesError ? corrupt() : caught;
    })));
  }

  /** Reads the project, or only the named notes, and verifies every stored note. */
  private async snapshot(projectKey: string, noteKeys?: readonly string[]): Promise<Map<string, NoteRecord>> {
    const notes = await this.run<Map<string, NoteRecord>>("readonly", (stores, guard, finish) =>
      readNotes(stores, projectKey, noteKeys, guard, finish));
    await this.verify([...notes.values()]);
    return notes;
  }

  /** Verifies the affected notes first, then writes only if the readwrite
   * transaction still reads exactly that verified snapshot. */
  private async commit<T>(projectKey: string, noteKeys: readonly string[] | undefined,
    write: (stores: Stores, current: ReadonlyMap<string, NoteRecord>, guard: Guard, finish: (value: T) => void) => void): Promise<T> {
    const snapshot = await this.snapshot(projectKey, noteKeys);
    return this.run<T>("readwrite", (stores, guard, finish) => readNotes(stores, projectKey, noteKeys, guard, current => {
      unchanged(snapshot, current);
      write(stores, current, guard, finish);
    }));
  }

  private run<T>(mode: IDBTransactionMode, start: (stores: Stores, guard: Guard, finish: (value: T) => void) => void): Promise<T> {
    if (this.closed) throw error("closed", "Notes storage is closed. Reopen it and retry.");
    return transact(this.database, mode, start);
  }

  private async guarded<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (caught) {
      throw storageError(caught);
    }
  }
}

function supportedSchema(database: IDBDatabase): boolean {
  const names = Object.keys(LAYOUT);
  if (database.objectStoreNames.length !== names.length || !names.every(name => database.objectStoreNames.contains(name))) return false;
  const transaction = database.transaction(names, "readonly");
  return names.every(name => {
    const store = transaction.objectStore(name);
    const indexes = Object.entries(LAYOUT[name].indexes);
    return same(store.keyPath, LAYOUT[name].keyPath) && store.autoIncrement === LAYOUT[name].autoIncrement
      && store.indexNames.length === indexes.length && indexes.every(([indexName, { keyPath, unique }]) => {
        if (!store.indexNames.contains(indexName)) return false;
        const index = store.index(indexName);
        return same(index.keyPath, keyPath) && index.unique === unique && !index.multiEntry;
      });
  });
}

/** Opens the separate version-1 review-notes database; never touches project storage. */
export function openReviewNotesStore(options: ReviewNotesStoreOptions = {}): Promise<ReviewNotesStore> {
  const factory = options.factory ?? globalThis.indexedDB;
  const crypto = options.crypto ?? globalThis.crypto;
  const unavailable = error("unavailable", "Notes storage is unavailable in this browser profile. Existing notes were not changed.");
  if (!factory || !crypto?.subtle || typeof crypto.randomUUID !== "function") return Promise.reject(unavailable);
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(options.databaseName ?? REVIEW_NOTES_DATABASE_NAME, REVIEW_NOTES_DATABASE_VERSION);
    } catch {
      reject(unavailable);
      return;
    }
    let blocked = false;
    request.onupgradeneeded = () => {
      for (const [name, { keyPath, autoIncrement, indexes }] of Object.entries(LAYOUT)) {
        const store = request.result.createObjectStore(name, { keyPath: keyPath as string | string[], autoIncrement });
        for (const [indexName, index] of Object.entries(indexes)) store.createIndex(indexName, index.keyPath, { unique: index.unique });
      }
    };
    request.onblocked = () => {
      blocked = true;
      reject(error("blocked", "Close other InfiniDrip tabs, then retry opening notes storage."));
    };
    request.onerror = () => reject(request.error?.name === "VersionError"
      ? error("unsupported-version", "Notes storage was created by a newer application version.")
      : unavailable);
    request.onsuccess = () => {
      const database = request.result;
      if (blocked || !supportedSchema(database)) {
        database.close();
        reject(error("unsupported-version", "Notes storage has an unsupported layout. Existing notes were not changed."));
        return;
      }
      resolve(new IndexedDbReviewNotesStore(database, crypto, options.onVersionChange));
    };
  });
}
