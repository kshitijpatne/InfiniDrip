import type { LoadedProject } from "./project-repository";
import type { ReviewNotesContext } from "./review-notes-controller";
import { reviewNoteIdKey } from "./review-notes";

/** Uses immutable revision identity only. Garment-part targets are intentionally
 * unavailable until they can be resolved against each exact saved revision. */
export function buildReviewNotesContext(snapshot: LoadedProject): ReviewNotesContext {
  const active = snapshot.activeStyle;
  const head = snapshot.styleRevisions.find(row => row.styleId === active.id && row.revisionId === active.revisionHeadId);
  const findStyle = (id: string) => snapshot.styles.find(style => reviewNoteIdKey(style.id) === reviewNoteIdKey(id));
  const findRevision = (id: string, hash: string) => snapshot.styleRevisions.find(row =>
    reviewNoteIdKey(row.styleId) === reviewNoteIdKey(id) && row.revisionContentDigest === hash);
  return {
    projectId: snapshot.project.id, projectLabel: snapshot.project.name,
    styleId: active.id, styleLabel: active.name,
    reviewedRevisionHash: head?.revisionContentDigest ?? null,
    canCompose: head !== undefined,
    revisionLabel: head ? `Saved revision ${head.revisionNumber}` : "No saved revision yet",
    targetChoices: [],
    resolveTarget: association => {
      const style = findStyle(association.styleId);
      const revision = style && findRevision(style.id, association.reviewedRevisionHash);
      return { styleKnown: !!style, revision: !revision ? "unknown" : revision.revisionId === style!.revisionHeadId ? "current" : "historical",
        targetKnown: association.pieceRole === undefined && association.detailId === undefined };
    },
    describeNote: note => {
      const style = findStyle(note.styleId);
      const revision = style && findRevision(style.id, note.reviewedRevisionHash);
      return { styleLabel: style?.name ?? "Unknown style", revisionLabel: revision ? `Saved revision ${revision.revisionNumber}` : "Unknown saved revision",
        targetLabel: note.pieceRole === undefined && note.detailId === undefined ? "Whole style" : "Original garment part unavailable" };
    },
  };
}
