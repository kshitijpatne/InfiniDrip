import { createHash, webcrypto } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createReviewNote, verifyReviewNote, type ReviewNote, type ReviewNoteContent, type ReviewNotesFile } from "./review-notes";
import {
  planReviewNotesImport, previewReviewNotesImport,
  type ReviewNoteAssociation, type ReviewNotesDecisions, type ReviewNotesPreview, type StoredReviewNote,
} from "./review-notes-merge";

const crypto = webcrypto as unknown as Crypto;
const PROJECT = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const STYLE = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";
const OTHER_STYLE = "cccccccc-dddd-4eee-9fff-aaaaaaaaaaaa";
const CURRENT_REVISION = "1".repeat(64);
const OLD_REVISION = "0".repeat(64);
const COPY_ID = "dddddddd-eeee-4fff-aaaa-bbbbbbbbbbbb";
const id = (letter: string): string => `${letter.repeat(8)}-${letter.repeat(4)}-4${letter.repeat(3)}-a${letter.repeat(3)}-${letter.repeat(12)}`;

const resolveTarget = ({ styleId, reviewedRevisionHash, pieceRole, detailId }: ReviewNoteAssociation) => ({
  styleKnown: styleId.toLowerCase() === STYLE,
  revision: reviewedRevisionHash === CURRENT_REVISION ? "current" as const : reviewedRevisionHash === OLD_REVISION ? "historical" as const : "unknown" as const,
  targetKnown: detailId === undefined && (pieceRole === undefined || pieceRole === "sleeve"),
});

const content = (noteId: string, changes: Partial<ReviewNoteContent> = {}): ReviewNoteContent => ({
  noteId, projectId: PROJECT, styleId: STYLE, reviewedRevisionHash: CURRENT_REVISION,
  body: `Note ${noteId.slice(0, 1)}`, createdAt: "2026-10-01T09:00:00.000Z", updatedAt: "2026-10-01T09:00:00.000Z", ...changes,
});
const note = (noteId: string, changes: Partial<ReviewNoteContent> = {}): Promise<ReviewNote> => createReviewNote(content(noteId, changes), crypto);
const file = (notes: readonly ReviewNote[], projectId = PROJECT): ReviewNotesFile =>
  ({ format: "infinidrip-review-notes", schemaVersion: 1, projectId, notes, digest: "f".repeat(64) });
const preview = (incoming: readonly ReviewNote[], current: readonly StoredReviewNote[]): ReviewNotesPreview =>
  previewReviewNotesImport({ projectId: PROJECT, file: file(incoming), current, resolveTarget });
const none: ReviewNotesDecisions = { choices: [], acknowledged: [] };
const fixedUuid = (value: string): Crypto => ({ subtle: crypto.subtle, randomUUID: () => value }) as unknown as Crypto;

async function rejected(operation: () => unknown, code: string, message: RegExp): Promise<void> {
  const error = await Promise.resolve().then(operation).then(() => undefined, (caught: unknown) => caught);
  expect(error).toMatchObject({ name: "ReviewNotesError", code });
  expect((error as Error).message).toMatch(message);
}

describe("review-notes import preview", () => {
  it("classifies every returned note in file order without inferring deletion or using clocks", async () => {
    const same = await note(id("a"));
    const desktopB = await note(id("b"));
    const desktopC = await note(id("c"));
    const desktopD = await note(id("d"));
    const desktopE = await note(id("e"));
    // The phone returns the version the desktop already edited from.
    const older = await note(id("f"));
    const desktopF = await note(id("f"), { body: "Desktop edit", updatedAt: "2026-10-09T00:00:00.000Z", baseNoteHash: older.contentHash });
    const untouched = await note("abababab-abab-4bab-8bab-abababababab");
    // Uppercase spelling of the same note identity, a valid fast-forward edit.
    const forward = await note(id("b").toUpperCase(), { body: "Phone edit", baseNoteHash: desktopB.contentHash });
    const both = await note(id("c"), { body: "Phone edit", baseNoteHash: "9".repeat(64) });
    const moved = await note(id("d"), { styleId: OTHER_STYLE, baseNoteHash: desktopD.contentHash });
    const redated = await note(id("e"), { createdAt: "2026-09-30T00:00:00.000Z", baseNoteHash: desktopE.contentHash });
    const added = await note("12121212-1212-4212-8212-121212121212", { reviewedRevisionHash: OLD_REVISION, pieceRole: "sleeve" });
    const current = [same, desktopB, desktopC, desktopD, desktopE, desktopF, untouched].map(value => ({ note: value }));
    const result = preview([added, forward, same, both, moved, redated, older], current);
    expect(result.projectId).toBe(PROJECT);
    expect(result.items.map(item => [item.kind, item.incoming.noteId])).toEqual([
      ["add", added.noteId], ["update", forward.noteId], ["unchanged", same.noteId], ["conflict", both.noteId],
      ["conflict", moved.noteId], ["conflict", redated.noteId], ["conflict", older.noteId],
    ]);
    expect(result.items[0]).toEqual({ kind: "add", incoming: added, target: { status: "historical", unresolved: [] } });
    expect(result.items[1]).toEqual({ kind: "update", incoming: forward, current: desktopB, target: { status: "current", unresolved: [] } });
    expect(result.items[2]).toEqual({ kind: "unchanged", incoming: same, current: same, via: "same-note" });
    expect(result.items.slice(3).map(item => item.kind === "conflict" && [item.current.noteId, item.associationChanged]))
      .toEqual([[id("c"), false], [id("d"), true], [id("e"), false], [id("f"), false]]);
    expect(result.items[4]).toMatchObject({ target: { status: "unresolved", unresolved: ["style"] } });
    // Every current note binds the preview, including notes absent from the file.
    expect(result.expected).toEqual(current.map(({ note: value }) => ({ noteId: value.noteId, contentHash: value.contentHash })));
  });

  it("reports each unresolved association reason and passes only present target keys", async () => {
    const seen: ReviewNoteAssociation[] = [];
    const notes = [
      await note(id("a"), { reviewedRevisionHash: "2".repeat(64) }),
      await note(id("b"), { detailId: "pocket" }),
      await note(id("c"), { styleId: OTHER_STYLE, reviewedRevisionHash: "3".repeat(64), pieceRole: "collar" }),
    ];
    const result = previewReviewNotesImport({
      projectId: PROJECT, file: file(notes), current: [],
      resolveTarget: association => { seen.push(association); return resolveTarget(association); },
    });
    expect(result.items.map(item => item.kind !== "unchanged" && item.target)).toEqual([
      { status: "unresolved", unresolved: ["revision"] },
      { status: "unresolved", unresolved: ["target"] },
      { status: "unresolved", unresolved: ["style", "revision", "target"] },
    ]);
    expect(seen).toEqual([
      { styleId: STYLE, reviewedRevisionHash: "2".repeat(64) },
      { styleId: STYLE, reviewedRevisionHash: CURRENT_REVISION, detailId: "pocket" },
      { styleId: OTHER_STYLE, reviewedRevisionHash: "3".repeat(64), pieceRole: "collar" },
    ]);
  });

  it("accepts another spelling of the selected project and rejects foreign or inconsistent input", async () => {
    const own = await note(id("a"));
    expect(previewReviewNotesImport({ projectId: PROJECT.toUpperCase(), file: file([own]), current: [], resolveTarget }).items)
      .toHaveLength(1);
    await rejected(() => previewReviewNotesImport({ projectId: id("b"), file: file([]), current: [], resolveTarget }),
      "project-mismatch", /different project/);
    const foreign = await createReviewNote({ ...content(id("c")), projectId: id("b") }, crypto);
    const upper = await note(id("a").toUpperCase());
    for (const current of [[{ note: foreign }], [{ note: own }, { note: upper }]]) {
      await rejected(() => preview([], current), "invalid", /not this project's saved notes/);
    }
  });

  it("combines validated parts in file order and rejects a duplicate identity across the selection", async () => {
    const desktop = await note(id("a"), { body: "Desktop copy" });
    const conflict = await note(id("a"), { body: "Phone copy", baseNoteHash: "9".repeat(64) });
    const added = await note(id("b"));
    const combined = previewReviewNotesImport({ projectId: PROJECT, files: [file([conflict]), file([added])], current: [{ note: desktop }], resolveTarget });
    expect(combined.items.map(item => [item.kind, item.incoming.noteId])).toEqual([["conflict", id("a")], ["add", id("b")]]);

    const sameIdentityDifferentCase = await note(id("a").toUpperCase());
    await rejected(() => previewReviewNotesImport({ projectId: PROJECT, files: [file([conflict]), file([sameIdentityDifferentCase])], current: [], resolveTarget }),
      "invalid", /duplicate note IDs/);
    await rejected(() => previewReviewNotesImport({ projectId: PROJECT, files: [], current: [], resolveTarget }),
      "invalid", /at least one/);
    await rejected(() => previewReviewNotesImport({ projectId: PROJECT, current: [], resolveTarget } as unknown as Parameters<typeof previewReviewNotesImport>[0]),
      "invalid", /at least one/);
    await rejected(() => previewReviewNotesImport({ projectId: PROJECT, files: [file([conflict]), file([], id("c"))], current: [], resolveTarget }),
      "project-mismatch", /different project/);
  });
});

describe("review-notes import plan", () => {
  it("writes nothing until every conflict choice and unresolved acknowledgement is complete", async () => {
    const desktop = await note(id("a"));
    const conflict = await note(id("a"), { body: "Phone", pieceRole: "pocket" });
    const added = await note(id("b"), { detailId: "pocket" });
    const result = preview([conflict, added], [{ note: desktop }]);
    await rejected(() => planReviewNotesImport(result, none, crypto), "decisions-incomplete", /every conflicting note/);
    const choose = (choice: "keep-desktop" | "use-returned", acknowledged: string[] = []): ReviewNotesDecisions =>
      ({ choices: [{ noteId: id("a"), choice }], acknowledged });
    await rejected(() => planReviewNotesImport(result, choose("keep-desktop"), crypto), "decisions-incomplete", /Acknowledge/);
    await rejected(() => planReviewNotesImport(result, choose("use-returned", [id("b")]), crypto), "decisions-incomplete", /Acknowledge/);
    // Keeping the desktop note needs no acknowledgement for the returned one.
    const kept = await planReviewNotesImport(result, choose("keep-desktop", [id("b").toUpperCase()]), crypto);
    expect(kept).toEqual({ projectId: PROJECT, expected: result.expected, writes: [{ note: added }] });
    const used = await planReviewNotesImport(result, choose("use-returned", [id("a"), id("b")]), crypto);
    expect(used.writes).toEqual([{ note: conflict }, { note: added }]);
  });

  it.each<[string, ReviewNotesDecisions]>([
    ["a choice for a note that is not a conflict", { choices: [{ noteId: id("b"), choice: "use-returned" }], acknowledged: [] }],
    ["a choice for a note outside the preview", { choices: [{ noteId: id("c"), choice: "use-returned" }], acknowledged: [] }],
    ["two choices for one note", { choices: [{ noteId: id("a"), choice: "use-returned" }, { noteId: id("a").toUpperCase(), choice: "keep-both" }], acknowledged: [] }],
    ["an unsupported choice", { choices: [{ noteId: id("a"), choice: "merge" as "keep-both" }], acknowledged: [] }],
  ])("rejects %s", async (_name, decisions) => {
    const result = preview([await note(id("a"), { body: "Phone" }), await note(id("b"))], [{ note: await note(id("a")) }]);
    await rejected(() => planReviewNotesImport(result, decisions, crypto), "invalid", /conflict choice does not match/);
  });

  it("rejects an acknowledgement for a note outside the preview", async () => {
    const result = preview([await note(id("a"))], []);
    await rejected(() => planReviewNotesImport(result, { choices: [], acknowledged: [id("c")] }, crypto), "invalid", /acknowledgement does not match/);
  });

  it("keeps both as a fresh linked copy whose hash matches an independent canonical text", async () => {
    const desktop = await note(id("a"));
    const returned = await note(id("a"), { body: "Phone", baseNoteHash: "9".repeat(64), deviceLabel: "Phone" });
    const plan = await planReviewNotesImport(preview([returned], [{ note: desktop }]),
      { choices: [{ noteId: id("a"), choice: "keep-both" }], acknowledged: [] }, fixedUuid(COPY_ID));
    const canonical = `{"baseNoteHash":"${"9".repeat(64)}","body":"Phone","createdAt":"2026-10-01T09:00:00.000Z","deviceLabel":"Phone","noteId":"${COPY_ID}","originNoteId":"${id("a")}","projectId":"${PROJECT}","reviewedRevisionHash":"${CURRENT_REVISION}","styleId":"${STYLE}","updatedAt":"2026-10-01T09:00:00.000Z"}`;
    const copy = { ...returned, noteId: COPY_ID, originNoteId: id("a"), contentHash: createHash("sha256").update(canonical).digest("hex") };
    expect(plan.writes).toEqual([{ note: copy, keptFromHash: returned.contentHash }]);
    expect(await verifyReviewNote(plan.writes[0].note, crypto)).toEqual(copy);

    // Platform UUIDs by default; distinct per copy.
    const second = await note(id("b"), { body: "Phone" });
    const twice = await planReviewNotesImport(preview([returned, second], [{ note: desktop }, { note: await note(id("b")) }]),
      { choices: [{ noteId: id("a"), choice: "keep-both" }, { noteId: id("b"), choice: "keep-both" }], acknowledged: [] });
    expect(new Set(twice.writes.map(({ note: value }) => value.noteId)).size).toBe(2);
    expect(twice.writes.map(({ note: value }) => value.originNoteId)).toEqual([id("a"), id("b")]);
  });

  it("refuses a copy identity that already exists", async () => {
    const result = preview([await note(id("a"), { body: "Phone" })], [{ note: await note(id("a")) }]);
    const decisions: ReviewNotesDecisions = { choices: [{ noteId: id("a"), choice: "keep-both" }], acknowledged: [] };
    await rejected(() => planReviewNotesImport(result, decisions, fixedUuid(id("a").toUpperCase())), "transaction", /unique note copy/);
  });

  it("recognises a repeated Keep both copy but surfaces changed returned content again", async () => {
    const desktop = await note(id("a"));
    const returned = await note(id("a"), { body: "Phone" });
    const plan = await planReviewNotesImport(preview([returned], [{ note: desktop }]),
      { choices: [{ noteId: id("a"), choice: "keep-both" }], acknowledged: [] }, fixedUuid(COPY_ID));
    const current = [{ note: desktop }, ...plan.writes];
    const again = preview([returned], current);
    expect(again.items).toEqual([{ kind: "unchanged", incoming: returned, current: plan.writes[0].note, via: "kept-copy" }]);
    expect(await planReviewNotesImport(again, none, crypto)).toEqual({ projectId: PROJECT, expected: again.expected, writes: [] });
    // A further phone edit of the same note is a new conflict, never silently dropped.
    const edited = await note(id("a"), { body: "Phone again", baseNoteHash: returned.contentHash });
    expect(preview([edited], current).items[0].kind).toBe("conflict");
    // After Keep desktop there is no mapping, so the same file stays an explicit conflict.
    expect(preview([returned], [{ note: desktop }]).items[0].kind).toBe("conflict");
  });
});
