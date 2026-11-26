// Fabric & ease GUIDANCE — not an automatic transform.
//
// The user owns the ease number (it's a normal slider). This module never
// writes it. Instead it answers a question the user can act on:
//   "Given this fabric and the fit I'm aiming for, what ease is conventional?"
//
// Two preset families get different heuristic estimates:
//   • WOVEN — preset assumes 0% stretch, so the estimate is POSITIVE ease.
//   • KNIT  — preset assumes a stretch %, so the estimate is NEGATIVE ease
//             scaled by that assumed stretch.
//
// Preset stretch values are assumptions, not measured material. A heuristic,
// not drape physics — the user decides what to actually dial in.

export type FabricFamily = "woven" | "knit";

export interface StretchFabric {
  readonly name: string;
  readonly family: FabricFamily;
  readonly stretchPercent: number; // 0 for woven; e.g. 50 means stretches 50%
}

/** Selectable G02S preset; 10% is a width seed, not measured material performance. */
export const CREWNECK_STABLE_KNIT_PRESET: StretchFabric = {
  name: "Stable sweatshirt knit (10% width seed)",
  family: "knit",
  stretchPercent: 10,
};

/** Fabrics the user can pick to inform the ease advice. */
export const STRETCH_FABRICS: readonly StretchFabric[] = [
  { name: "Cotton woven", family: "woven", stretchPercent: 0 },
  { name: "Linen",        family: "woven", stretchPercent: 0 },
  { name: "Cotton jersey", family: "knit", stretchPercent: 25 },
  { name: "Rib knit",      family: "knit", stretchPercent: 50 },
  { name: "Spandex blend", family: "knit", stretchPercent: 80 },
  CREWNECK_STABLE_KNIT_PRESET,
];

// For a knit, suggested negative ease scales with the fabric's stretch and the
// chest: more stretch (or a bigger chest) → cut a little smaller.
const NEGATIVE_EASE_FACTOR = 0.10;

// A sensible woven wearing-ease default to anchor the advice (the style
// selector is where the user picks tighter/looser; this is just the baseline).
const WOVEN_BASELINE_EASE = 10;

/**
 * The ease (cm at the chest) this fabric conventionally calls for, at a given
 * chest. Woven → a positive baseline; knit → negative, scaled to stretch %.
 * Rounded to the nearest 0.5 cm. This is ADVICE — the caller shows it, the user
 * decides whether to match it.
 */
export function suggestedEase(fabric: StretchFabric, chest: number): number {
  const raw = fabric.family === "woven"
    ? WOVEN_BASELINE_EASE
    : -(fabric.stretchPercent / 100) * NEGATIVE_EASE_FACTOR * chest;
  return Math.round(raw * 2) / 2;
}

/**
 * A short note separating the preset's assumed stretch and the heuristic draft
 * allowance from the actual fabric, which the user still checks before using it.
 */
export function fabricEaseNote(fabric: StretchFabric, chest: number): string {
  const ease = suggestedEase(fabric, chest);
  const kind = ease < 0 ? " (negative ease)" : ease > 0 ? " (positive ease)" : "";
  const check = fabric.family === "woven"
    ? "the actual fabric and intended fit"
    : "the fabric's actual stretch, recovery and intended fit";
  return `${fabric.name} preset assumes ${fabric.stretchPercent}% stretch. ` +
    `Draft allowance estimate: ${ease} cm${kind} — check ${check} before using it.`;
}
