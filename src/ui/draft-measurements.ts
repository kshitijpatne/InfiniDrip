import type { Block } from "../drafting/block";
import type { Pom } from "../drafting/pom";
import type { Measurements } from "../drafting/measurements";

type ComparisonField = keyof Measurements | "shortsInseam";

interface ComparisonMethod {
  readonly field: ComparisonField;
  readonly labels: readonly string[];
}

/** The same named measurement methods used by the Tech Pack. Unmapped methods
 * stay in the Tech Pack rather than being equated to an unrelated input. */
const METHODS: readonly ComparisonMethod[] = [
  { field: "chest", labels: ["Body chest (finished)", "Modeled chest circumference", "Modeled chest circumference (digital)", "Drafted chest circumference (digital)"] },
  { field: "waist", labels: ["Waist (finished)", "Body waist (finished)", "Waist circumference (modeled)"] },
  { field: "hip", labels: ["Hip (finished)", "Seat / hip (finished)", "Seat circumference (modeled)"] },
  { field: "length", labels: ["Body length (HPS\u2013hem)", "Modeled body length (HPS\u2013hem)",
    "Drafted body length HPS\u2013hem (digital)", "Drafted body length HPS-to-hem (digital)", "Length (waist\u2013hem)"] },
  { field: "inseam", labels: ["Inseam (finished seam)", "Inseam seam length (modeled)"] },
  { field: "shortsInseam", labels: ["Shorts length (modeled vertical crotch-to-hem station)"] },
];

export function draftMeasurements(block: Block, poms: readonly Pom[], fields: readonly ComparisonField[]) {
  return METHODS.flatMap(({ field, labels }) => {
    if (!fields.includes(field)) return [];
    const pom = labels.map((label) => poms.find((entry) => entry.label === label)).find((entry) => entry !== undefined);
    if (!pom) return [];
    try {
      const value = pom.measure(block);
      return Number.isFinite(value) ? [{ field, value: Math.round(value * 10) / 10, label: pom.label }] : [];
    } catch {
      // A live topology edit can remove a landmark a recipe's method needs.
      return [];
    }
  });
}
