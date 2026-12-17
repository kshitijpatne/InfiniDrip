import { canonicalizeJcs, jcsSha256Hex } from "./style-revisions";

export const REVIEW_NOTES_FORMAT = "infinidrip-review-notes";
export const REVIEW_NOTES_VERSION = 1;
export const REVIEW_NOTES_MAX_BYTES = 1024 * 1024;
export const REVIEW_NOTES_MAX_COUNT = 500;
export const REVIEW_NOTE_MAX_LENGTH = 4000;

export interface ReviewNoteContent {
  readonly noteId: string;
  readonly projectId: string;
  readonly styleId: string;
  readonly reviewedRevisionHash: string;
  readonly body: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly pieceRole?: string;
  readonly detailId?: string;
  readonly deviceLabel?: string;
  readonly baseNoteHash?: string;
  readonly originNoteId?: string;
}

export interface ReviewNote extends ReviewNoteContent {
  readonly contentHash: string;
}

export interface ReviewNotesFile {
  readonly format: typeof REVIEW_NOTES_FORMAT;
  readonly schemaVersion: typeof REVIEW_NOTES_VERSION;
  readonly projectId: string;
  readonly notes: readonly ReviewNote[];
  readonly digest: string;
}

export interface SerializedReviewNotesPart {
  readonly notes: readonly ReviewNote[];
  readonly text: string;
}

export type ReviewNotesErrorCode =
  | "invalid" | "project-mismatch" | "decisions-incomplete"
  | "unavailable" | "blocked" | "unsupported-version" | "closed"
  | "stale" | "rollback-refused" | "not-found" | "corrupt" | "quota-exceeded" | "transaction";

export class ReviewNotesError extends Error {
  constructor(message: string, readonly code: ReviewNotesErrorCode = "invalid") {
    super(message);
    this.name = "ReviewNotesError";
  }
}

/** Case-insensitive UUID identity; signed notes keep their original spelling. */
export const reviewNoteIdKey = (id: string): string => id.toLowerCase();

const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HASH = /^[0-9a-f]{64}$/;
const REQUIRED = ["noteId", "projectId", "styleId", "reviewedRevisionHash", "body", "createdAt", "updatedAt", "contentHash"];
const OPTIONAL = ["pieceRole", "detailId", "deviceLabel", "baseNoteHash", "originNoteId"];
const own = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const uuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const hash = (value: unknown): value is string => typeof value === "string" && HASH.test(value);
export { uuid as isReviewNoteUuid, hash as isReviewNoteHash };
const text = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && [...value].length <= limit;
const timestamp = (value: unknown): value is string =>
  typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

function checkedNote(value: unknown): ReviewNote {
  if (!record(value) || !REQUIRED.every(key => own(value, key))
    || Object.keys(value).some(key => !REQUIRED.includes(key) && !OPTIONAL.includes(key))) {
    throw new ReviewNotesError("The note contains missing or unsupported fields.");
  }
  if (Object.values(value).some(field => typeof field === "string" && LONE_SURROGATE.test(field))) {
    throw new ReviewNotesError("The note contains an incomplete character and cannot be saved.");
  }
  if (!uuid(value.noteId) || !uuid(value.projectId) || !uuid(value.styleId)
    || !hash(value.reviewedRevisionHash) || !hash(value.contentHash)) {
    throw new ReviewNotesError("The note's project, style, revision or identity is invalid.");
  }
  if (!text(value.body, REVIEW_NOTE_MAX_LENGTH)) throw new ReviewNotesError("Enter a note of 1–4,000 characters.");
  if (!timestamp(value.createdAt) || !timestamp(value.updatedAt) || Date.parse(value.updatedAt) < Date.parse(value.createdAt)) {
    throw new ReviewNotesError("The note's dates are invalid.");
  }
  if ((own(value, "pieceRole") && !text(value.pieceRole, 160))
    || (own(value, "detailId") && !text(value.detailId, 160))
    || (own(value, "pieceRole") && own(value, "detailId"))) {
    throw new ReviewNotesError("Choose one valid garment piece or detail for this note.");
  }
  if ((own(value, "deviceLabel") && !text(value.deviceLabel, 80))
    || (own(value, "baseNoteHash") && !hash(value.baseNoteHash))
    || (own(value, "originNoteId") && (!uuid(value.originNoteId) || reviewNoteIdKey(value.originNoteId) === reviewNoteIdKey(value.noteId)))) {
    throw new ReviewNotesError("The note's device or change reference is invalid.");
  }
  return value as unknown as ReviewNote;
}

export function reviewNoteContent(note: ReviewNote): ReviewNoteContent {
  const { contentHash: _hash, ...content } = note;
  return content;
}

export async function createReviewNote(content: ReviewNoteContent, crypto?: Crypto): Promise<ReviewNote> {
  if (own(content, "contentHash")) throw new ReviewNotesError("Pass note content without a stored verification value.");
  const note = checkedNote({ ...content, contentHash: "0".repeat(64) });
  return { ...reviewNoteContent(note), contentHash: await jcsSha256Hex(reviewNoteContent(note), crypto) };
}

export async function verifyReviewNote(input: unknown, crypto?: Crypto): Promise<ReviewNote> {
  const note = checkedNote(input);
  if (await jcsSha256Hex(reviewNoteContent(note), crypto) !== note.contentHash) {
    throw new ReviewNotesError("The note changed after its verification value was recorded.");
  }
  return { ...note };
}

async function checkedNotes(projectId: unknown, input: unknown, crypto?: Crypto,
  maxCount = REVIEW_NOTES_MAX_COUNT): Promise<ReviewNote[]> {
  if (!uuid(projectId) || !Array.isArray(input) || input.length > maxCount) {
    throw new ReviewNotesError("The file has an invalid project or contains more than 500 notes.");
  }
  const notes = await Promise.all(input.map(note => verifyReviewNote(note, crypto)));
  const projectKey = reviewNoteIdKey(projectId);
  if (notes.some(note => reviewNoteIdKey(note.projectId) !== projectKey)
    || new Set(notes.map(note => reviewNoteIdKey(note.noteId))).size !== notes.length) {
    throw new ReviewNotesError("The file contains duplicate notes or notes from a different project.");
  }
  return notes;
}

async function checkedFile(value: unknown, crypto?: Crypto): Promise<ReviewNotesFile> {
  const keys = ["format", "schemaVersion", "projectId", "notes", "digest"];
  if (!record(value) || Object.keys(value).length !== keys.length || !keys.every(key => own(value, key))) {
    throw new ReviewNotesError("This is not a complete review-notes file.");
  }
  if (value.format !== REVIEW_NOTES_FORMAT || value.schemaVersion !== REVIEW_NOTES_VERSION) {
    throw new ReviewNotesError("This review-notes format is not supported.");
  }
  if (!hash(value.digest)) throw new ReviewNotesError("The file's verification value is invalid.");
  const notes = await checkedNotes(value.projectId, value.notes, crypto);
  const payload = { format: REVIEW_NOTES_FORMAT, schemaVersion: REVIEW_NOTES_VERSION, projectId: value.projectId as string, notes };
  if (await jcsSha256Hex(payload, crypto) !== value.digest) throw new ReviewNotesError("The review-notes file failed its integrity check.");
  return { ...payload, format: REVIEW_NOTES_FORMAT, schemaVersion: REVIEW_NOTES_VERSION, digest: value.digest };
}

function checkFileSize(text: string): void {
  if (new TextEncoder().encode(text).byteLength > REVIEW_NOTES_MAX_BYTES) {
    throw new ReviewNotesError("The notes file exceeds 1 MiB. Return a smaller selection of saved notes.");
  }
}

export async function parseReviewNotesFile(text: string, crypto?: Crypto): Promise<ReviewNotesFile> {
  checkFileSize(text);
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { throw new ReviewNotesError("Choose a valid review-notes JSON file."); }
  return checkedFile(value, crypto);
}

async function serializeVerifiedReviewNotes(projectId: string, notes: readonly ReviewNote[], crypto?: Crypto): Promise<string> {
  const payload = { format: REVIEW_NOTES_FORMAT, schemaVersion: REVIEW_NOTES_VERSION, projectId, notes };
  return canonicalizeJcs({ ...payload, digest: await jcsSha256Hex(payload, crypto) });
}

export async function serializeReviewNotes(projectId: string, input: readonly ReviewNote[], crypto?: Crypto): Promise<string> {
  const notes = await checkedNotes(projectId, input, crypto);
  const result = await serializeVerifiedReviewNotes(projectId, notes, crypto);
  checkFileSize(result);
  return result;
}

/** Splits the complete saved collection into independently valid version-1 sidecars.
 * The greedy byte budget uses each canonical note's actual UTF-8 bytes plus the
 * exact empty-file envelope; final serialization rechecks every emitted part. */
export async function serializeReviewNotesParts(projectId: string, input: readonly ReviewNote[], crypto?: Crypto): Promise<readonly SerializedReviewNotesPart[]> {
  const notes = await checkedNotes(projectId, input, crypto, Array.isArray(input) ? input.length : REVIEW_NOTES_MAX_COUNT);
  const emptyBytes = new TextEncoder().encode(await serializeVerifiedReviewNotes(projectId, [], crypto)).byteLength;
  const parts: ReviewNote[][] = [];
  let current: ReviewNote[] = [];
  let currentBytes = emptyBytes;
  for (const note of notes) {
    const noteBytes = new TextEncoder().encode(canonicalizeJcs(note)).byteLength;
    const withNoteBytes = currentBytes + noteBytes + (current.length === 0 ? 0 : 1);
    if (current.length > 0 && (current.length >= REVIEW_NOTES_MAX_COUNT || withNoteBytes > REVIEW_NOTES_MAX_BYTES)) {
      parts.push(current);
      current = [];
      currentBytes = emptyBytes;
    }
    current.push(note);
    currentBytes += noteBytes + (current.length === 1 ? 0 : 1);
  }
  if (current.length > 0) parts.push(current);
  if (parts.length === 0) parts.push([]);
  return Promise.all(parts.map(async part => {
    const text = await serializeVerifiedReviewNotes(projectId, part, crypto);
    checkFileSize(text);
    return { notes: part, text };
  }));
}
