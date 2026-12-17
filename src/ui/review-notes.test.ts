import { createHash, webcrypto } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createReviewNote,
  parseReviewNotesFile,
  REVIEW_NOTE_MAX_LENGTH,
  REVIEW_NOTES_MAX_BYTES,
  REVIEW_NOTES_MAX_COUNT,
  ReviewNotesError,
  reviewNoteContent,
  reviewNoteIdKey,
  serializeReviewNotes,
  serializeReviewNotesParts,
  verifyReviewNote,
  type ReviewNote,
  type ReviewNoteContent,
} from "./review-notes";

const crypto = webcrypto as unknown as Crypto;
const PROJECT = "11111111-1111-4111-8111-111111111111";
const OTHER_PROJECT = "66666666-6666-4666-a666-666666666666";
const STYLE = "22222222-2222-4222-8222-222222222222";
const NOTE_A_ID = "33333333-3333-4333-8333-333333333333";
const NOTE_B_ID = "44444444-4444-4444-8444-444444444444";
// Alphabetic UUIDs make case-insensitive identity observable.
const ALPHA_ID = "abcdefab-cdef-4abc-9def-abcdefabcdef";
const ALPHA_PROJECT = "fedcbafe-dcba-4fed-acba-fedcbafedcba";
const REVISION = "a".repeat(64);
const BASE = "c".repeat(64);

const CONTENT_A: ReviewNoteContent = {
  noteId: NOTE_A_ID,
  projectId: PROJECT,
  styleId: STYLE,
  reviewedRevisionHash: REVISION,
  body: "Lower the neckline 1 cm.\nKeep the 🧵 trim <b>as-is</b>.",
  createdAt: "2026-10-01T09:00:00.000Z",
  updatedAt: "2026-10-01T09:30:00.000Z",
};
const CONTENT_B: ReviewNoteContent = {
  noteId: NOTE_B_ID,
  projectId: PROJECT,
  styleId: STYLE,
  reviewedRevisionHash: REVISION,
  body: "Sleeve hem: shorten 5 mm",
  createdAt: "2026-10-02T10:00:00.000Z",
  updatedAt: "2026-10-02T10:00:00.000Z",
  pieceRole: "sleeve",
  deviceLabel: "Phone · Pixel",
  baseNoteHash: BASE,
  originNoteId: NOTE_A_ID,
};

// Independent fixtures: the RFC 8785 text is written by hand and the hash and
// digest literals are SHA-256 over its UTF-8 bytes from node:crypto createHash,
// never from the module's own canonicalizer or jcsSha256Hex.
const CANONICAL_A = `{"body":"Lower the neckline 1 cm.\\nKeep the 🧵 trim <b>as-is</b>.","createdAt":"2026-10-01T09:00:00.000Z","noteId":"${NOTE_A_ID}","projectId":"${PROJECT}","reviewedRevisionHash":"${REVISION}","styleId":"${STYLE}","updatedAt":"2026-10-01T09:30:00.000Z"}`;
const CANONICAL_B = `{"baseNoteHash":"${BASE}","body":"Sleeve hem: shorten 5 mm","createdAt":"2026-10-02T10:00:00.000Z","deviceLabel":"Phone · Pixel","noteId":"${NOTE_B_ID}","originNoteId":"${NOTE_A_ID}","pieceRole":"sleeve","projectId":"${PROJECT}","reviewedRevisionHash":"${REVISION}","styleId":"${STYLE}","updatedAt":"2026-10-02T10:00:00.000Z"}`;
const HASH_A = "9e518e4a5a4145005d00d9f31b17449d854990a73369a27b7af74f5b8e5a4492";
const HASH_B = "39827e21a5e9fa0771f68f2d5f8b9dfbfd2b15db32de35cada2bd1cb12d8ed38";
const DIGEST = "b75d83dddb50d6c828dd75557b18a87f41ed9f4add3013e2bfa5a92681bcaee4";
const FILE_SHA256 = "65f9dea8adef7514d5daef28739c13a8119eefdc291f1d432d3b6edbe0520eca";
const withContentHash = (canonical: string, hash: string): string =>
  canonical.replace('"createdAt"', `"contentHash":"${hash}","createdAt"`);
const PAYLOAD_TEXT = `{"format":"infinidrip-review-notes","notes":[${withContentHash(CANONICAL_B, HASH_B)},${withContentHash(CANONICAL_A, HASH_A)}],"projectId":"${PROJECT}","schemaVersion":1}`;
const FILE_TEXT = `{"digest":"${DIGEST}",${PAYLOAD_TEXT.slice(1)}`;

const NOTE_A: ReviewNote = { ...CONTENT_A, contentHash: HASH_A };
const NOTE_B: ReviewNote = { ...CONTENT_B, contentHash: HASH_B };

const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");
const utf8Bytes = (text: string): number => new TextEncoder().encode(text).byteLength;
const fileValue = (): Record<string, unknown> & { notes: Record<string, unknown>[] } => JSON.parse(FILE_TEXT);
const parseValue = (value: unknown): Promise<unknown> => parseReviewNotesFile(JSON.stringify(value), crypto);
const idAt = (prefix: string, index: number): string =>
  `${prefix.repeat(8)}-${prefix.repeat(4)}-4${prefix.repeat(3)}-8${prefix.repeat(3)}-${index.toString(16).padStart(12, "0")}`;

function edited(note: object, changes: Record<string, unknown>, remove: readonly string[] = []): Record<string, unknown> {
  const result: Record<string, unknown> = { ...note, ...changes };
  for (const key of remove) delete result[key];
  return result;
}

async function rejected(operation: Promise<unknown>, message: RegExp): Promise<void> {
  const error = await operation.then(() => undefined, (caught: unknown) => caught);
  expect(error).toBeInstanceOf(ReviewNotesError);
  expect((error as Error).message).toMatch(message);
}

describe("review-note fixtures", () => {
  it("binds the hand-written canonical texts to the independent hash literals", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256(CANONICAL_A)).toBe(HASH_A);
    expect(sha256(CANONICAL_B)).toBe(HASH_B);
    expect(sha256(PAYLOAD_TEXT)).toBe(DIGEST);
    expect(sha256(FILE_TEXT)).toBe(FILE_SHA256);
  });
});

describe("review notes", () => {
  it("hashes required and optional content to the independent fixtures without mutating callers", async () => {
    const content = Object.freeze({ ...CONTENT_B });
    const note = await createReviewNote(content, crypto);
    expect(note).toEqual(NOTE_B);
    expect(content).toEqual(CONTENT_B);
    // The default platform provider gives the same canonical value.
    expect((await createReviewNote(CONTENT_A)).contentHash).toBe(HASH_A);
    const stored = Object.freeze({ ...NOTE_B });
    expect(reviewNoteContent(stored)).toEqual(CONTENT_B);
    expect(stored.contentHash).toBe(HASH_B);
  });

  it("refuses caller content that already carries a verification value or invalid fields", async () => {
    await rejected(createReviewNote({ ...CONTENT_A, contentHash: HASH_A } as ReviewNoteContent, crypto), /without a stored verification value/);
    await rejected(createReviewNote({ ...CONTENT_A, body: " " }, crypto), /1–4,000 characters/);
    // Callers omit absent optional fields; an explicit undefined is not omission.
    await rejected(createReviewNote({ ...CONTENT_A, pieceRole: undefined }, crypto), /garment piece or detail/);
    await rejected(createReviewNote({ ...CONTENT_A, baseNoteHash: undefined }, crypto), /device or change reference/);
    const error = await createReviewNote({ ...CONTENT_A, body: "\ud800" }, crypto).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ name: "ReviewNotesError", code: "invalid" });
  });

  it("keeps the signed spelling of alphabetic UUIDs and compares their identity without case", async () => {
    const upper = { ...CONTENT_A, noteId: ALPHA_ID.toUpperCase(), projectId: ALPHA_PROJECT.toUpperCase(), originNoteId: NOTE_B_ID };
    const note = await createReviewNote(upper, crypto);
    const lowered = await createReviewNote({ ...upper, noteId: ALPHA_ID, projectId: ALPHA_PROJECT }, crypto);
    expect(note.noteId).toBe(ALPHA_ID.toUpperCase());
    expect(note.contentHash).not.toBe(lowered.contentHash);
    expect(reviewNoteIdKey(note.noteId)).toBe(reviewNoteIdKey(lowered.noteId));
    // The envelope may spell the same project differently; the notes keep their own text.
    const text = await serializeReviewNotes(ALPHA_PROJECT, [note], crypto);
    const parsed = await parseReviewNotesFile(text, crypto);
    expect(parsed.projectId).toBe(ALPHA_PROJECT);
    expect(parsed.notes).toEqual([note]);
    await rejected(serializeReviewNotes(ALPHA_PROJECT, [note, lowered], crypto), /duplicate notes/);
    await rejected(parseValue({ ...JSON.parse(text), notes: [note, lowered] }), /duplicate notes/);
  });

  it("returns an equal copy of a verified note and detects every content tampering", async () => {
    const input = Object.freeze({ ...NOTE_B });
    const verified = await verifyReviewNote(input, crypto);
    expect(verified).toEqual(NOTE_B);
    expect(verified).not.toBe(input);
    for (const tampered of [
      edited(NOTE_B, { body: "Sleeve hem: shorten 6 mm" }),
      edited(NOTE_B, { baseNoteHash: "d".repeat(64) }),
      edited(NOTE_B, {}, ["originNoteId"]),
      edited(NOTE_A, { detailId: "collar-stand" }),
      edited(NOTE_A, { contentHash: HASH_B }),
    ]) {
      await rejected(verifyReviewNote(tampered, crypto), /changed after its verification value/);
    }
  });

  it("counts Unicode code points, not graphemes or UTF-16 units, at each text limit", async () => {
    // Each 👍🏽 is two code points and four UTF-16 units.
    const body = "👍🏽".repeat(REVIEW_NOTE_MAX_LENGTH / 2);
    const limits = { ...CONTENT_A, body, deviceLabel: "🧵".repeat(80), detailId: "d".repeat(160) };
    const note = await createReviewNote(limits, crypto);
    expect(note.body).toHaveLength(8000);
    expect(await verifyReviewNote(note, crypto)).toEqual(note);
    await rejected(createReviewNote({ ...limits, body: `${body}x` }, crypto), /1–4,000 characters/);
    await rejected(createReviewNote({ ...limits, deviceLabel: "🧵".repeat(81) }, crypto), /device or change reference/);
    await rejected(createReviewNote({ ...limits, detailId: "d".repeat(161) }, crypto), /garment piece or detail/);
    const padded = await createReviewNote({ ...CONTENT_A, body: "  keep spacing\n" }, crypto);
    expect(padded.body).toBe("  keep spacing\n");
  });

  const fromJson = JSON.parse(`{"__proto__":{"admin":true},${CANONICAL_A.slice(1, -1)},"contentHash":"${HASH_A}"}`) as unknown;
  it.each<[string, unknown, RegExp]>([
    ["null", null, /missing or unsupported fields/],
    ["array", [NOTE_A], /missing or unsupported fields/],
    ["string", "note", /missing or unsupported fields/],
    ["missing body", edited(NOTE_A, {}, ["body"]), /missing or unsupported fields/],
    ["missing contentHash", edited(NOTE_A, {}, ["contentHash"]), /missing or unsupported fields/],
    ["unknown attachment", edited(NOTE_A, { attachment: "data:image/png;base64,AA==" }), /missing or unsupported fields/],
    ["JSON __proto__ key", fromJson, /missing or unsupported fields/],
    ["numeric noteId", edited(NOTE_A, { noteId: 42 }), /project, style, revision or identity/],
    ["malformed noteId", edited(NOTE_A, { noteId: "note-1" }), /project, style, revision or identity/],
    ["projectId version 0", edited(NOTE_A, { projectId: "11111111-1111-0111-8111-111111111111" }), /project, style, revision or identity/],
    ["styleId variant c", edited(NOTE_A, { styleId: "22222222-2222-4222-c222-222222222222" }), /project, style, revision or identity/],
    ["uppercase revision hash", edited(NOTE_A, { reviewedRevisionHash: "A".repeat(64) }), /project, style, revision or identity/],
    ["null revision hash", edited(NOTE_A, { reviewedRevisionHash: null }), /project, style, revision or identity/],
    ["short contentHash", edited(NOTE_A, { contentHash: "9".repeat(63) }), /project, style, revision or identity/],
    ["empty body", edited(NOTE_A, { body: "" }), /1–4,000 characters/],
    ["whitespace body", edited(NOTE_A, { body: " \n\t " }), /1–4,000 characters/],
    ["numeric body", edited(NOTE_A, { body: 5 }), /1–4,000 characters/],
    ["createdAt without milliseconds", edited(NOTE_A, { createdAt: "2026-10-01T09:00:00Z" }), /dates are invalid/],
    ["createdAt with offset", edited(NOTE_A, { createdAt: "2026-10-01T11:00:00.000+02:00" }), /dates are invalid/],
    ["impossible createdAt", edited(NOTE_A, { createdAt: "2026-02-30T00:00:00.000Z" }), /dates are invalid/],
    ["unparseable updatedAt", edited(NOTE_A, { updatedAt: "yesterday" }), /dates are invalid/],
    ["numeric updatedAt", edited(NOTE_A, { updatedAt: 0 }), /dates are invalid/],
    ["updatedAt 1 ms before createdAt", edited(NOTE_A, { updatedAt: "2026-10-01T08:59:59.999Z" }), /dates are invalid/],
    ["blank pieceRole", edited(NOTE_A, { pieceRole: " " }), /garment piece or detail/],
    ["numeric pieceRole", edited(NOTE_A, { pieceRole: 1 }), /garment piece or detail/],
    ["empty detailId", edited(NOTE_A, { detailId: "" }), /garment piece or detail/],
    ["both piece and detail", edited(NOTE_A, { pieceRole: "front", detailId: "pocket" }), /garment piece or detail/],
    ["blank deviceLabel", edited(NOTE_A, { deviceLabel: "  " }), /device or change reference/],
    ["malformed baseNoteHash", edited(NOTE_A, { baseNoteHash: "base" }), /device or change reference/],
    ["malformed originNoteId", edited(NOTE_A, { originNoteId: "copy" }), /device or change reference/],
    ["self-referencing originNoteId", edited(NOTE_A, { noteId: ALPHA_ID, originNoteId: ALPHA_ID }), /device or change reference/],
    ["originNoteId naming itself in another case", edited(NOTE_A, { noteId: ALPHA_ID, originNoteId: ALPHA_ID.toUpperCase() }), /device or change reference/],
    ["lone high surrogate in body", edited(NOTE_A, { body: "shorten \ud800 mm" }), /incomplete character/],
    ["lone low surrogate in deviceLabel", edited(NOTE_A, { deviceLabel: "Phone \udc00" }), /incomplete character/],
    ["reversed surrogate pair in pieceRole", edited(NOTE_A, { pieceRole: "\udc00\ud800" }), /incomplete character/],
  ])("rejects untrusted note input: %s", async (_name, input, message) => {
    await rejected(verifyReviewNote(input, crypto), message);
  });
});

describe("review-notes files", () => {
  it("serializes canonical bytes in caller order and round-trips them exactly", async () => {
    const notes = Object.freeze([Object.freeze({ ...NOTE_B }), Object.freeze({ ...NOTE_A })]);
    const text = await serializeReviewNotes(PROJECT, notes, crypto);
    expect(text).toBe(FILE_TEXT);
    expect(utf8Bytes(text)).toBe(1279);
    expect(notes).toEqual([NOTE_B, NOTE_A]);

    const parsed = await parseReviewNotesFile(text, crypto);
    expect(parsed).toEqual({ format: "infinidrip-review-notes", schemaVersion: 1, projectId: PROJECT, notes: [NOTE_B, NOTE_A], digest: DIGEST });
    expect(await serializeReviewNotes(parsed.projectId, parsed.notes, crypto)).toBe(FILE_TEXT);
    // Whitespace and key order are not part of the verified meaning.
    expect(await parseReviewNotesFile(JSON.stringify(JSON.parse(FILE_TEXT), null, 2), crypto)).toEqual(parsed);
  });

  it("verifies an empty selection against an independently hashed digest", async () => {
    const digest = sha256(`{"format":"infinidrip-review-notes","notes":[],"projectId":"${PROJECT}","schemaVersion":1}`);
    const text = await serializeReviewNotes(PROJECT, [], crypto);
    expect(text).toBe(`{"digest":"${digest}","format":"infinidrip-review-notes","notes":[],"projectId":"${PROJECT}","schemaVersion":1}`);
    expect((await parseReviewNotesFile(text, crypto)).notes).toEqual([]);
  });

  it("uses native last-key-wins JSON parsing before verification", async () => {
    const duplicated = FILE_TEXT.replace('{"digest"', '{"format":"spoofed","digest"');
    expect(await parseReviewNotesFile(duplicated, crypto)).toEqual(await parseReviewNotesFile(FILE_TEXT, crypto));
  });

  it.each<[string, string, RegExp]>([
    ["non-JSON text", "notes: none", /valid review-notes JSON/],
    ["empty text", "", /valid review-notes JSON/],
    ["JSON array", "[]", /not a complete review-notes file/],
    ["JSON null", "null", /not a complete review-notes file/],
    ["JSON number", "1", /not a complete review-notes file/],
  ])("rejects malformed file text: %s", async (_name, text, message) => {
    await rejected(parseReviewNotesFile(text, crypto), message);
  });

  it.each<[string, (file: ReturnType<typeof fileValue>) => unknown, RegExp]>([
    ["missing digest", file => edited(file, {}, ["digest"]), /not a complete review-notes file/],
    ["extra attachments key", file => edited(file, { attachments: [] }), /not a complete review-notes file/],
    ["renamed digest key", file => edited(file, { Digest: DIGEST }, ["digest"]), /not a complete review-notes file/],
    ["other format", file => edited(file, { format: "infinidrip-project" }), /format is not supported/],
    ["schema version 2", file => edited(file, { schemaVersion: 2 }), /format is not supported/],
    ["string schema version", file => edited(file, { schemaVersion: "1" }), /format is not supported/],
    ["uppercase digest", file => edited(file, { digest: DIGEST.toUpperCase() }), /verification value is invalid/],
    ["missing digest value", file => edited(file, { digest: null }), /verification value is invalid/],
    ["malformed project", file => edited(file, { projectId: "project" }), /invalid project or contains more than 500/],
    ["notes object", file => edited(file, { notes: {} }), /invalid project or contains more than 500/],
    ["mismatched digest", file => edited(file, { digest: "0".repeat(64) }), /failed its integrity check/],
    ["reordered notes", file => edited(file, { notes: [...file.notes].reverse() }), /failed its integrity check/],
    ["envelope for another project", file => edited(file, { projectId: OTHER_PROJECT }), /duplicate notes or notes from a different project/],
    ["duplicate note", file => edited(file, { notes: [file.notes[1], file.notes[1]] }), /duplicate notes or notes from a different project/],
    ["tampered note body", file => edited(file, { notes: [edited(file.notes[0], { body: "Sleeve hem: shorten 6 mm" }), file.notes[1]] }), /changed after its verification value/],
    ["note with unknown field", file => edited(file, { notes: [file.notes[0], edited(file.notes[1], { photo: "AA==" })] }), /missing or unsupported fields/],
  ])("rejects the whole file: %s", async (_name, change, message) => {
    await rejected(parseValue(change(fileValue())), message);
  });

  it("rejects a re-hashed note when the file digest was not recomputed", async () => {
    const rehashed = await createReviewNote({ ...CONTENT_B, body: "Sleeve hem: shorten 6 mm" }, crypto);
    await rejected(parseValue(edited(fileValue(), { notes: [rehashed, NOTE_A] })), /failed its integrity check/);
  });

  it("rejects mixed projects, duplicates and tampered notes before serializing", async () => {
    await rejected(serializeReviewNotes(OTHER_PROJECT, [NOTE_A], crypto), /different project/);
    await rejected(serializeReviewNotes("project", [NOTE_A], crypto), /invalid project/);
    await rejected(serializeReviewNotes(PROJECT, [NOTE_A, { ...NOTE_A }], crypto), /duplicate notes/);
    await rejected(serializeReviewNotes(PROJECT, [{ ...NOTE_A, body: "Changed" }], crypto), /changed after/);
  });

  it("rejects a file whose note text contains an unpaired surrogate before hashing", async () => {
    // Native JSON.parse accepts the escape; the format refuses it as invalid input.
    const text = FILE_TEXT.replace("shorten 5 mm", "shorten \\ud800 mm");
    await rejected(parseReviewNotesFile(text, crypto), /incomplete character/);
    await rejected(parseReviewNotesFile(text, { subtle: {} } as unknown as Crypto), /incomplete character/);
  });
});

describe("review-notes limits", () => {
  it("returns a parseable empty sidecar and rejects a non-array collection", async () => {
    const parts = await serializeReviewNotesParts(PROJECT, [], crypto);
    expect(parts).toHaveLength(1);
    expect((await parseReviewNotesFile(parts[0]!.text, crypto)).notes).toEqual([]);
    await rejected(serializeReviewNotesParts(PROJECT, null as unknown as readonly ReviewNote[], crypto), /invalid project/);
  });

  it("accepts exactly 500 notes and rejects 501 when serializing or parsing", async () => {
    const notes = await Promise.all(Array.from({ length: REVIEW_NOTES_MAX_COUNT + 1 }, (_, index) =>
      createReviewNote({ ...CONTENT_A, noteId: idAt("5", index) }, crypto)));
    const text = await serializeReviewNotes(PROJECT, notes.slice(0, REVIEW_NOTES_MAX_COUNT), crypto);
    const parsed = await parseReviewNotesFile(text, crypto);
    expect(parsed.notes.map(note => note.noteId)).toEqual(notes.slice(0, REVIEW_NOTES_MAX_COUNT).map(note => note.noteId));
    await rejected(serializeReviewNotes(PROJECT, notes, crypto), /more than 500 notes/);
    await rejected(parseValue({ ...JSON.parse(text), notes }), /more than 500 notes/);
    const parts = await serializeReviewNotesParts(PROJECT, notes, crypto);
    expect(parts.map(part => part.notes.length)).toEqual([REVIEW_NOTES_MAX_COUNT, 1]);
    const parsedParts = await Promise.all(parts.map(async part => {
      expect(utf8Bytes(part.text)).toBeLessThanOrEqual(REVIEW_NOTES_MAX_BYTES);
      return parseReviewNotesFile(part.text, crypto);
    }));
    const returnedIds = parsedParts.flatMap(part => part.notes.map(note => note.noteId));
    expect(returnedIds).toEqual(notes.map(note => note.noteId));
    expect(new Set(returnedIds.map(reviewNoteIdKey)).size).toBe(notes.length);
  });

  it("measures parsed input in UTF-8 bytes at the 1 MiB boundary before reading JSON", async () => {
    const padTo = (length: number): string => FILE_TEXT + " ".repeat(length - FILE_TEXT.length);
    const exactBytes = FILE_TEXT + " ".repeat(REVIEW_NOTES_MAX_BYTES - utf8Bytes(FILE_TEXT));
    expect(utf8Bytes(exactBytes)).toBe(REVIEW_NOTES_MAX_BYTES);
    expect((await parseReviewNotesFile(exactBytes, crypto)).digest).toBe(DIGEST);
    await rejected(parseReviewNotesFile(`${exactBytes} `, crypto), /exceeds 1 MiB/);
    // 🧵 and · make the UTF-8 form 3 bytes longer than its UTF-16 length.
    const exactUnits = padTo(REVIEW_NOTES_MAX_BYTES);
    expect(exactUnits).toHaveLength(REVIEW_NOTES_MAX_BYTES);
    await rejected(parseReviewNotesFile(exactUnits, crypto), /exceeds 1 MiB/);
    await rejected(parseReviewNotesFile("x".repeat(REVIEW_NOTES_MAX_BYTES + 1), crypto), /exceeds 1 MiB/);
  });

  it("serializes exactly 1 MiB of UTF-8 and refuses one more byte", async () => {
    const count = 200;
    // Each body stays at 4,000 code points; every "é" adds one UTF-8 byte.
    const note = (index: number, wide: number): Promise<ReviewNote> => createReviewNote({
      ...CONTENT_A,
      noteId: idAt("7", index),
      body: "é".repeat(wide) + "x".repeat(REVIEW_NOTE_MAX_LENGTH - wide),
    }, crypto);
    const narrow = await Promise.all(Array.from({ length: count }, (_, index) => note(index, 0)));
    const deficit = REVIEW_NOTES_MAX_BYTES - utf8Bytes(await serializeReviewNotes(PROJECT, narrow, crypto));
    expect(deficit).toBeGreaterThan(0);
    expect(deficit).toBeLessThan(count * REVIEW_NOTE_MAX_LENGTH);
    const wide = narrow.map((_, index) => Math.min(REVIEW_NOTE_MAX_LENGTH, Math.max(0, deficit - index * REVIEW_NOTE_MAX_LENGTH)));
    const exact = await Promise.all(wide.map((extra, index) => note(index, extra)));
    const text = await serializeReviewNotes(PROJECT, exact, crypto);
    expect(utf8Bytes(text)).toBe(REVIEW_NOTES_MAX_BYTES);
    expect((await parseReviewNotesFile(text, crypto)).notes).toHaveLength(count);

    const open = wide.findIndex(extra => extra < REVIEW_NOTE_MAX_LENGTH);
    const over = [...exact];
    over[open] = await note(open, wide[open] + 1);
    await rejected(serializeReviewNotes(PROJECT, over, crypto), /exceeds 1 MiB/);
    const parts = await serializeReviewNotesParts(PROJECT, over, crypto);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every(part => part.notes.length <= REVIEW_NOTES_MAX_COUNT)).toBe(true);
    const parsedParts = await Promise.all(parts.map(async part => {
      expect(utf8Bytes(part.text)).toBeLessThanOrEqual(REVIEW_NOTES_MAX_BYTES);
      return parseReviewNotesFile(part.text, crypto);
    }));
    const returnedIds = parsedParts.flatMap(part => part.notes.map(note => note.noteId));
    expect(returnedIds).toEqual(over.map(value => value.noteId));
    expect(new Set(returnedIds.map(reviewNoteIdKey)).size).toBe(over.length);
  });
});

describe("review-notes crypto failures", () => {
  const blocked = { subtle: { digest: () => Promise.reject(new Error("SHA-256 blocked by policy")) } } as unknown as Crypto;
  it.each<[string, (provider: Crypto) => Promise<unknown>]>([
    ["create", provider => createReviewNote(CONTENT_A, provider)],
    ["verify", provider => verifyReviewNote(NOTE_A, provider)],
    ["parse", provider => parseReviewNotesFile(FILE_TEXT, provider)],
    ["serialize", provider => serializeReviewNotes(PROJECT, [NOTE_B, NOTE_A], provider)],
  ])("propagates digest failures from %s without a result", async (_name, operation) => {
    await expect(operation(blocked)).rejects.toThrow("SHA-256 blocked by policy");
    await expect(operation({} as Crypto)).rejects.toThrow("SHA-256 is unavailable");
  });
});
