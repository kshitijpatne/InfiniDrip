import type { Note } from "../guidance";

/** One advice row of the Check list. A note that names no field (a failed check with no field of its
 * own) is still shown, but offers no action and nothing to set aside. */
export interface AdviceRow {
  readonly text: string;
  readonly dismiss: string | undefined;
  readonly action: string | undefined;
  readonly run: () => void;
}

export function adviceRow(
  note: Pick<Note, "text" | "field">,
  reviewAction: (field: string) => string,
  open: (field: string) => void,
): AdviceRow {
  const field = note.field;
  return {
    text: note.text,
    dismiss: field,
    action: field === undefined ? undefined : field === "ease" ? "Adjust ease" : reviewAction(field),
    run: () => { if (field !== undefined) open(field); },
  };
}
