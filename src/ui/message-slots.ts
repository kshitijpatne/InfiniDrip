// One message per place. Every Tee message has a reserved slot (a field's help
// row, the Ease slot, the Check slot, the Export reason or the band) and a slot
// shows only its highest-priority message; the others wait until it clears.
import type { Note } from "../guidance/note";

/** Highest first: a value not applied, a rule warning, a tip, then where the selection is. */
export type SlotLevel = "validation" | "warn" | "info" | "selection";

export interface SlotMessage {
  readonly level: SlotLevel;
  readonly text: string;
}

const RANK: Readonly<Record<SlotLevel, number>> = { validation: 0, warn: 1, info: 2, selection: 3 };

/** The message a slot shows: the highest level wins, and within a level the first given. */
export function topMessage(candidates: readonly (SlotMessage | null | undefined)[]): SlotMessage | null {
  let best: SlotMessage | null = null;
  for (const candidate of candidates) {
    if (!candidate || candidate.text === "") continue;
    if (!best || RANK[candidate.level] < RANK[best.level]) best = candidate;
  }
  return best;
}

/** A field's slot: its validation first, then its own rule notes in rule order. */
export function fieldSlotMessage(
  validation: string | undefined, notes: readonly Note[], field: string,
): SlotMessage | null {
  return topMessage([
    validation === undefined ? null : { level: "validation", text: validation },
    ...notes.filter((note) => note.field === field && note.level !== "ok")
      .map((note): SlotMessage => ({ level: note.level === "warn" ? "warn" : "info", text: note.text })),
  ]);
}
