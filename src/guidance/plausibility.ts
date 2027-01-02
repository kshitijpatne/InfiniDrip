// Plausibility & proportional coherence — the second and third tiers of guidance.
//
// The geometric checks (garment-check.ts) answer one question: "does this pattern
// sew together?" A chest of 160 cm sews together fine, so those checks stay silent
// while the draft is absurd. These two families answer what geometry can't:
//   • Plausibility — is each number sane for a real adult garment?
//   • Coherence    — are the numbers sane RELATIVE to each other?
// Both WARN, never clamp: the app cautions, the user decides (they might be drafting
// for a mascot costume — we flag, we don't forbid).
//
// WHERE THE NUMBERS COME FROM. There is no absolute size chart in the engine:
// grading is RELATIVE (per-step deltas around the user's own base), so it offers no
// ceiling or floor to read. These bounds are therefore declared here, seeded from
// published adult apparel size ranges and centred on STANDARD_M (the known-good
// sample). They are deliberately LOOSE — they catch the absurd (chest 160), not the
// merely unusual body. `ease` is omitted: easeRange already owns it.

import type { GarmentRecipe, Measurements } from "../drafting";
import type { Note } from "./note";
import { signed } from "./wording";

/** Tank length is a design choice. Range and armhole/hem validation still use the actual geometry contract. */
export function guidanceMeasurementFields(
  recipe: Pick<GarmentRecipe, "name" | "fields">, m: Measurements, fields = recipe.fields,
): readonly (keyof Measurements)[] {
  return recipe.name === "tank" && m.length < MEASUREMENT_BOUNDS.length!.min
    ? fields.filter((field) => field !== "length") : fields;
}

interface Bound {
  readonly min: number;
  readonly max: number;
  readonly label: string;
}

/** Absolute plausible range per raw measurement, in cm, for one adult garment. */
export const MEASUREMENT_BOUNDS: Partial<Record<keyof Measurements, Bound>> = {
  neck: { min: 28, max: 60, label: "Neck" },
  chest: { min: 60, max: 140, label: "Chest" },
  shoulderWidth: { min: 30, max: 60, label: "Shoulder width" },
  waist: { min: 50, max: 140, label: "Waist" },
  hip: { min: 60, max: 150, label: "Hip" },
  hipDepth: { min: 12, max: 35, label: "Hip depth" },
  crotchDepth: { min: 16, max: 40, label: "Sitting crotch depth" },
  thigh: { min: 40, max: 90, label: "Thigh girth" },
  knee: { min: 30, max: 70, label: "Knee girth" },
  inseam: { min: 55, max: 105, label: "Finished inseam" },
  bicep: { min: 20, max: 55, label: "Bicep" },
  length: { min: 45, max: 95, label: "Length" },
  armholeDepth: { min: 15, max: 35, label: "Target underarm drop" },
  sleeveLength: { min: 5, max: 70, label: "Sleeve length" },
  // Slice 63: TANK-RESEARCH.md found sourced strap widths from ~12cm
  // (spaghetti-adjacent) to ~19cm (classic tank) at STANDARD_M's shoulder
  // width — the bound below is deliberately wider than that whole sourced
  // range, same posture as every other bound here: catch the absurd, not
  // the merely unusual. neckDrop's upper bound is loose for the same
  // reason; necklineEdge's own guardrail (frontDrop pushing the neckline
  // below the underarm) is the tighter, geometry-aware check.
  strapWidth: { min: 0, max: 15, label: "Finished strap width" },
  neckDrop: { min: 0, max: 15, label: "Neck scoop depth" },
  neckWidthEase: { min: -4, max: 12, label: "Neckline width adjustment" },
};

/** The raw fields whose OWN value is outside its plausible bound, SCOPED to the
 *  fields this garment actually exposes (`recipe.fields`). A field the garment
 *  doesn't use — chest, on a skirt — sits frozen at its default and was never
 *  offered to the user to fix, so it must never be flagged. The single source of
 *  truth for "which inputs to flag" — used for the note text below and for the
 *  amber field outline in the UI. */
export function implausibleFields(
  m: Measurements,
  fields: readonly (keyof Measurements)[],
): (keyof Measurements)[] {
  return (Object.keys(MEASUREMENT_BOUNDS) as (keyof Measurements)[])
    .filter((key) => fields.includes(key))
    .filter((key) => {
      const b = MEASUREMENT_BOUNDS[key]!;
      return m[key] < b.min || m[key] > b.max;
    });
}

/** Warn for any raw measurement outside its plausible adult range — scoped to
 *  the garment's own fields (see implausibleFields). */
export function plausibilityChecks(
  m: Measurements,
  fields: readonly (keyof Measurements)[],
): Note[] {
  return implausibleFields(m, fields).map((key) => {
    const b = MEASUREMENT_BOUNDS[key]!;
    return {
      level: "warn" as const,
      field: key,
      text: `${b.label} is ${signed(m[key])} cm, outside the usual adult range of ` +
            `${signed(b.min)} to ${b.max} cm. Check the number and unit.`,
    };
  });
}

interface Ratio {
  readonly of: keyof Measurements;
  readonly per: keyof Measurements;
  readonly min: number;
  readonly max: number;
  readonly text: string;
  readonly below: string;
  readonly above: string;
}

// Advisory bands centered on STANDARD_M. They flag a comparison for the maker;
// the pattern and seam checks determine whether the geometry can be drafted.
export const RATIO_BOUNDS: readonly Ratio[] = [
  { of: "shoulderWidth", per: "chest", min: 0.36, max: 0.54,
    text: "Shoulder width is", below: "narrow", above: "wide" },
  { of: "length", per: "chest", min: 0.52, max: 0.90,
    text: "Length is", below: "short", above: "long" },
  { of: "bicep", per: "chest", min: 0.28, max: 0.50,
    text: "Bicep is", below: "small", above: "large" },
];

/** Offer an advisory when two measurements fall outside the ratio band — SCOPED to
 *  the garment's own fields. A ratio needs BOTH its fields exposed by the current
 *  garment; the tee's three ratios all lean on chest, so a garment that doesn't
 *  measure chest (a skirt) skips them rather than judging a frozen default. */
export function coherenceChecks(
  m: Measurements,
  fields: readonly (keyof Measurements)[],
): Note[] {
  return RATIO_BOUNDS.filter((r) => fields.includes(r.of) && fields.includes(r.per)).flatMap((r) => {
    const ratio = m[r.of] / m[r.per];
    if (ratio < r.min || ratio > r.max) {
      return [{
        level: "info" as const,
        field: r.of,
        text: `${r.text} ${ratio < r.min ? r.below : r.above} relative to chest. ${r.of === "length"
          ? "Keep it if that is the length you want." : "If both measurements are accurate, keep them."}`,
      }];
    }
    return [];
  });
}

/** True when every sanity check passes — no out-of-range field and no bad ratio,
 *  both scoped to the garment's own fields. The one gate the UI reads to decide
 *  whether a green "validated" signal has earned the right to show. Geometric
 *  soundness is necessary but NOT sufficient: a set can sew together (garment-check
 *  ok) yet still be an impossible body. */
export function measurementsPlausible(
  m: Measurements,
  fields: readonly (keyof Measurements)[],
): boolean {
  return implausibleFields(m, fields).length === 0 && coherenceChecks(m, fields).length === 0;
}
