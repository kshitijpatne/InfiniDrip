import {
  createReviewNote, reviewNoteContent, ReviewNotesError, reviewNoteIdKey,
  type ReviewNote, type ReviewNotesFile,
} from "./review-notes";

/** A saved note plus store-local metadata that is never part of the signed note. */
export interface StoredReviewNote {
  readonly note: ReviewNote;
  /** Only on a Keep-both copy: contentHash of the returned note it was copied from. */
  readonly keptFromHash?: string;
  /** contentHash of the last version this device sent or received; the next edit is based on it. */
  readonly exchangedHash?: string;
}

export interface ReviewNoteAssociation {
  readonly styleId: string;
  readonly reviewedRevisionHash: string;
  readonly pieceRole?: string;
  readonly detailId?: string;
}

export interface ReviewNoteTargetFacts {
  readonly styleKnown: boolean;
  readonly revision: "current" | "historical" | "unknown";
  /** The named piece/detail exists at that revision; true when the note names none. */
  readonly targetKnown: boolean;
}

export type ReviewNoteTargetResolver = (association: ReviewNoteAssociation) => ReviewNoteTargetFacts;

export interface ReviewNoteTargetState {
  readonly status: "current" | "historical" | "unresolved";
  readonly unresolved: readonly ("style" | "revision" | "target")[];
}

export type ReviewNotesPreviewItem =
  | { readonly kind: "add"; readonly incoming: ReviewNote; readonly target: ReviewNoteTargetState }
  | { readonly kind: "unchanged"; readonly incoming: ReviewNote; readonly current: ReviewNote; readonly via: "same-note" | "kept-copy" }
  | { readonly kind: "update"; readonly incoming: ReviewNote; readonly current: ReviewNote; readonly target: ReviewNoteTargetState }
  | {
    readonly kind: "conflict"; readonly incoming: ReviewNote; readonly current: ReviewNote;
    readonly associationChanged: boolean; readonly target: ReviewNoteTargetState;
  };

export interface ReviewNoteExpectation {
  readonly noteId: string;
  readonly contentHash: string;
}

export interface ReviewNotesPreview {
  readonly projectId: string;
  readonly items: readonly ReviewNotesPreviewItem[];
  /** Every current project note the preview saw; apply refuses if the stored set differs. */
  readonly expected: readonly ReviewNoteExpectation[];
}

type ReviewNotesFileSelection =
  | { readonly file: ReviewNotesFile; readonly files?: never }
  | { readonly files: readonly ReviewNotesFile[]; readonly file?: never };

export type ReviewNotesConflictChoice = "keep-desktop" | "use-returned" | "keep-both";

export interface ReviewNotesDecisions {
  readonly choices: readonly { readonly noteId: string; readonly choice: ReviewNotesConflictChoice }[];
  /** noteIds of unresolved items the user explicitly accepts applying. */
  readonly acknowledged: readonly string[];
}

export interface ReviewNotesPlannedWrite {
  readonly note: ReviewNote;
  readonly keptFromHash?: string;
}

export interface ReviewNotesImportPlan {
  readonly projectId: string;
  readonly expected: readonly ReviewNoteExpectation[];
  readonly writes: readonly ReviewNotesPlannedWrite[];
}

const CHOICES: readonly string[] = ["keep-desktop", "use-returned", "keep-both"];
const sameId = (left: string | undefined, right: string | undefined): boolean =>
  (left === undefined ? left : reviewNoteIdKey(left)) === (right === undefined ? right : reviewNoteIdKey(right));

function associationChanged(left: ReviewNote, right: ReviewNote): boolean {
  return !sameId(left.styleId, right.styleId) || left.reviewedRevisionHash !== right.reviewedRevisionHash
    || left.pieceRole !== right.pieceRole || left.detailId !== right.detailId;
}

function targetState(note: ReviewNote, resolve: ReviewNoteTargetResolver): ReviewNoteTargetState {
  const { styleId, reviewedRevisionHash, pieceRole, detailId } = note;
  const facts = resolve({
    styleId, reviewedRevisionHash,
    ...(pieceRole === undefined ? {} : { pieceRole }),
    ...(detailId === undefined ? {} : { detailId }),
  });
  const unresolved: ("style" | "revision" | "target")[] = [];
  if (!facts.styleKnown) unresolved.push("style");
  if (facts.revision === "unknown") unresolved.push("revision");
  if (!facts.targetKnown) unresolved.push("target");
  const status = unresolved.length > 0 ? "unresolved" : facts.revision === "historical" ? "historical" : "current";
  return { status, unresolved };
}

function classify(incoming: ReviewNote, current: ReadonlyMap<string, StoredReviewNote>,
  resolve: ReviewNoteTargetResolver): ReviewNotesPreviewItem {
  const desktop = current.get(reviewNoteIdKey(incoming.noteId))?.note;
  if (desktop?.contentHash === incoming.contentHash) return { kind: "unchanged", incoming, current: desktop, via: "same-note" };
  for (const stored of current.values()) {
    if (stored.keptFromHash === incoming.contentHash && sameId(stored.note.originNoteId, incoming.noteId)) {
      return { kind: "unchanged", incoming, current: stored.note, via: "kept-copy" };
    }
  }
  const target = targetState(incoming, resolve);
  if (!desktop) return { kind: "add", incoming, target };
  const moved = associationChanged(desktop, incoming);
  if (incoming.baseNoteHash === desktop.contentHash && !moved && incoming.createdAt === desktop.createdAt
    && sameId(incoming.originNoteId, desktop.originNoteId)) {
    return { kind: "update", incoming, current: desktop, target };
  }
  return { kind: "conflict", incoming, current: desktop, associationChanged: moved, target };
}

/** Pure classification of a verified returned file (parseReviewNotesFile) against
 * the selected project's current notes (store.list). Absence never means deletion. */
export function previewReviewNotesImport(input: {
  readonly projectId: string;
  readonly current: readonly StoredReviewNote[];
  readonly resolveTarget: ReviewNoteTargetResolver;
} & ReviewNotesFileSelection): ReviewNotesPreview {
  const files = input.files === undefined ? input.file === undefined ? [] : [input.file] : input.files;
  if (files.length === 0) throw new ReviewNotesError("Select at least one complete review-notes file.");
  if (files.some(file => !sameId(file.projectId, input.projectId))) {
    throw new ReviewNotesError("These returned notes belong to a different project.", "project-mismatch");
  }
  const noteKeys = new Set<string>();
  const notes = files.flatMap(file => file.notes);
  for (const note of notes) {
    const key = reviewNoteIdKey(note.noteId);
    if (noteKeys.has(key)) throw new ReviewNotesError("The selected files contain duplicate note IDs.");
    noteKeys.add(key);
  }
  const current = new Map(input.current.map(stored => [reviewNoteIdKey(stored.note.noteId), stored]));
  if (current.size !== input.current.length || input.current.some(stored => !sameId(stored.note.projectId, input.projectId))) {
    throw new ReviewNotesError("The current notes list is not this project's saved notes.");
  }
  return {
    projectId: input.projectId,
    items: notes.map(note => classify(note, current, input.resolveTarget)),
    expected: input.current.map(({ note }) => ({ noteId: note.noteId, contentHash: note.contentHash })),
  };
}

/** Validates the decisions completely before building any write. */
export async function planReviewNotesImport(
  preview: ReviewNotesPreview,
  decisions: ReviewNotesDecisions,
  crypto?: Crypto,
): Promise<ReviewNotesImportPlan> {
  const items = new Map(preview.items.map(item => [reviewNoteIdKey(item.incoming.noteId), item]));
  const choices = new Map<string, ReviewNotesConflictChoice>();
  for (const { noteId, choice } of decisions.choices) {
    const key = reviewNoteIdKey(noteId);
    if (items.get(key)?.kind !== "conflict" || choices.has(key) || !CHOICES.includes(choice)) {
      throw new ReviewNotesError("A conflict choice does not match this preview.");
    }
    choices.set(key, choice);
  }
  const acknowledged = new Set(decisions.acknowledged.map(reviewNoteIdKey));
  if ([...acknowledged].some(key => !items.has(key))) {
    throw new ReviewNotesError("An acknowledgement does not match this preview.");
  }

  const applied: { item: Exclude<ReviewNotesPreviewItem, { kind: "unchanged" }>; copy: boolean }[] = [];
  for (const [key, item] of items) {
    if (item.kind === "unchanged") continue;
    const choice = item.kind === "conflict" ? choices.get(key) : "use-returned";
    if (!choice) throw new ReviewNotesError("Choose how to resolve every conflicting note.", "decisions-incomplete");
    if (choice === "keep-desktop") continue;
    if (item.target.status === "unresolved" && !acknowledged.has(key)) {
      throw new ReviewNotesError("Acknowledge every note whose garment target is unresolved.", "decisions-incomplete");
    }
    applied.push({ item, copy: choice === "keep-both" });
  }

  const provider = crypto ?? globalThis.crypto;
  const taken = new Set([...preview.expected.map(({ noteId }) => reviewNoteIdKey(noteId)), ...items.keys()]);
  const writes: ReviewNotesPlannedWrite[] = [];
  for (const { item: { incoming }, copy } of applied) {
    if (!copy) {
      writes.push({ note: incoming });
      continue;
    }
    const noteId = provider.randomUUID();
    if (taken.has(reviewNoteIdKey(noteId))) throw new ReviewNotesError("Could not create a unique note copy. Try again.", "transaction");
    taken.add(reviewNoteIdKey(noteId));
    const note = await createReviewNote({ ...reviewNoteContent(incoming), noteId, originNoteId: incoming.noteId }, provider);
    writes.push({ note, keptFromHash: incoming.contentHash });
  }
  return { projectId: preview.projectId, expected: preview.expected, writes };
}
