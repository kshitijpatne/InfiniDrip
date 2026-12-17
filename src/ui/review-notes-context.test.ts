// @vitest-environment jsdom
import { webcrypto, IDBFactory, openProjectWorkflow } from "./app.test-support";
import { describe, expect, it } from "vitest";
import { buildReviewNotesContext } from "./review-notes-context";
import type { LoadedProject } from "./project-repository";

const h1 = "a".repeat(64), h2 = "b".repeat(64), h3 = "c".repeat(64);
function snapshot(): LoadedProject {
  const a = { id: "style-a", name: "Current name", revisionHeadId: "r2" };
  const b = { id: "style-b", name: "Other style", revisionHeadId: "r3" };
  return { project: { id: "copy-project", name: "Copied project", importedFrom: { projectId: "original-project" } },
    activeStyle: a, styles: [a, b], activeRecovery: { payload: { name: "Unsaved" } },
    styleRevisions: [
      { styleId: "style-a", revisionId: "r1", revisionNumber: 1, revisionContentDigest: h1 },
      { styleId: "style-a", revisionId: "r2", revisionNumber: 2, revisionContentDigest: h2 },
      { styleId: "style-b", revisionId: "r3", revisionNumber: 3, revisionContentDigest: h3 },
    ] } as unknown as LoadedProject;
}
describe("saved review context", () => {
  it("keeps project context when the selected style has no saved revision", () => {
    const s = snapshot();
    const context = buildReviewNotesContext(s)!;
    expect(context.projectId).toBe("copy-project");
    expect(context.reviewedRevisionHash).toBe(h2);
    expect(context.canCompose).toBe(true);
    expect(context.revisionLabel).toBe("Saved revision 2");
    expect(context.targetChoices).toEqual([]);
    const unsaved = buildReviewNotesContext({ ...s, activeStyle: { ...s.activeStyle, revisionHeadId: null } })!;
    expect(unsaved).toMatchObject({ projectId: "copy-project", styleId: "style-a", reviewedRevisionHash: null, canCompose: false, revisionLabel: "No saved revision yet" });
    expect(unsaved.resolveTarget({ styleId: "style-a", reviewedRevisionHash: h1 })).toEqual({ styleKnown: true, revision: "historical", targetKnown: true });
    expect(buildReviewNotesContext({ ...s, activeStyle: { ...s.activeStyle, revisionHeadId: "r3" } })?.reviewedRevisionHash).toBeNull();
  });
  it("distinguishes current, historical and unknown associations without rebinding copied ids", () => {
    const c = buildReviewNotesContext(snapshot())!;
    expect(c.resolveTarget({ styleId: "style-a", reviewedRevisionHash: h2 })).toEqual({ styleKnown: true, revision: "current", targetKnown: true });
    expect(c.resolveTarget({ styleId: "style-a", reviewedRevisionHash: h1 })).toEqual({ styleKnown: true, revision: "historical", targetKnown: true });
    expect(c.resolveTarget({ styleId: "style-b", reviewedRevisionHash: h3 })).toEqual({ styleKnown: true, revision: "current", targetKnown: true });
    expect(c.resolveTarget({ styleId: "original-style", reviewedRevisionHash: h2 })).toEqual({ styleKnown: false, revision: "unknown", targetKnown: true });
    expect(c.resolveTarget({ styleId: "style-a", reviewedRevisionHash: h3, pieceRole: "front" })).toEqual({ styleKnown: true, revision: "unknown", targetKnown: false });
    expect(c.resolveTarget({ styleId: "style-a", reviewedRevisionHash: h1, detailId: "collar" }).targetKnown).toBe(false);
    const note = { styleId: "style-a", reviewedRevisionHash: h1, pieceRole: "front" } as Parameters<NonNullable<typeof c.describeNote>>[0];
    expect(c.describeNote!(note)).toEqual({ styleLabel: "Current name", revisionLabel: "Saved revision 1", targetLabel: "Original garment part unavailable" });
    expect(c.describeNote!({ ...note, styleId: "unknown", reviewedRevisionHash: h3, pieceRole: undefined })).toEqual({ styleLabel: "Unknown style", revisionLabel: "Unknown saved revision", targetLabel: "Whole style" });
  });
});

it("binds the context to a real saved workflow revision rather than recovery", async () => {
  const workflow = await openProjectWorkflow({ repositoryOptions: { name: `notes-context-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage, idFactory: () => webcrypto.randomUUID(), now: () => "2026-10-29T06:00:00.000Z" });
  try {
    const snapshot = workflow.snapshot;
    const head = snapshot.styleRevisions.find(row => row.styleId === snapshot.activeStyle.id && row.revisionId === snapshot.activeStyle.revisionHeadId)!;
    const context = buildReviewNotesContext(snapshot)!;
    expect(context.reviewedRevisionHash).toBe(head.revisionContentDigest);
    expect(context.revisionLabel).toBe(`Saved revision ${head.revisionNumber}`);
    expect(context.resolveTarget({ styleId: snapshot.activeStyle.id, reviewedRevisionHash: head.revisionContentDigest })).toEqual({ styleKnown: true, revision: "current", targetKnown: true });
  } finally { workflow.close(); localStorage.clear(); }
});
