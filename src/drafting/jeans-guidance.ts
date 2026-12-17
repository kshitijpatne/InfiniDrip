/** Actionable Jeans option, relationship, and live seam guidance. */
import type { CheckResult } from "../guidance/check";
import type { Note } from "../guidance/note";
import { rangeCorrection } from "../guidance/wording";
import { lowerBodyText } from "./lower-body-wording";
import { JEANS_FIELDS, JEANS_OPTION_DEFINITIONS, resolveJeansOptions, type JeansOptions } from "./jeans-contract";
import { type Block } from "./block";
import { draftJeansCore, jeansMetrics } from "./jeans";
import type { Measurements } from "./measurements";
import { gradeRun, type GradedSize } from "./grading";
import { specSheet, type SpecRow } from "./pom";
import { stitchChecks } from "./stitch";
import { JEANS_GRADE, JEANS_POMS, JEANS_SIZES } from "./jeans-tables";

export interface JeansDraftGuidance {
  readonly ready: boolean;
  readonly block: Block | null;
  readonly checks: readonly CheckResult[];
  readonly notes: readonly Note[];
}

export interface JeansSizeRunGuidance {
  readonly ready: boolean;
  readonly graded: readonly GradedSize[];
  readonly poms: readonly SpecRow[];
  readonly notes: readonly Note[];
}

function warning(field: string, text: string): Note {
  return { field, level: "warn", text };
}

function optionRangeNotes(rawOptions: Partial<JeansOptions>): Note[] {
  const options = resolveJeansOptions(rawOptions);
  const notes: Note[] = [];
  for (const definition of JEANS_OPTION_DEFINITIONS) {
    const value = options[definition.id as keyof JeansOptions];
    const field = `option-${definition.id}`;
    if (typeof value !== "number" || !Number.isFinite(value) || value < definition.min || value > definition.max) {
      notes.push(warning(field, rangeCorrection(definition.label, definition.min, definition.max, "cm")));
    }
  }
  return notes;
}

function measurementAndRelationshipNotes(
  measurements: Measurements,
  rawOptions: Partial<JeansOptions>,
): Note[] {
  const options = resolveJeansOptions(rawOptions);
  const notes: Note[] = [];
  for (const field of JEANS_FIELDS) {
    const value = measurements[field];
    if (!Number.isFinite(value)) {
      notes.push(warning(field, lowerBodyText.blankMeasurement(field)));
    } else if (field !== "ease" && value <= 0) {
      notes.push(warning(field, lowerBodyText.notPositive(field, value)));
    }
  }
  if (!JEANS_FIELDS.every((field) => Number.isFinite(measurements[field]))) return notes;

  if (measurements.waist >= measurements.hip) {
    notes.push(warning("waist", lowerBodyText.waistHip(measurements.waist, measurements.hip)));
  }
  if (measurements.hipDepth >= measurements.crotchDepth) {
    notes.push(warning("hipDepth", lowerBodyText.hipCrotch(measurements.hipDepth, measurements.crotchDepth)));
  }

  const metrics = jeansMetrics(measurements, options);
  if (metrics.finishedWaist <= 0 || metrics.finishedSeat <= 0) {
    notes.push(warning("ease", lowerBodyText.waistSeatClosed));
  }
  if (metrics.finishedThigh <= 0 || metrics.finishedKnee <= 0) {
    notes.push(warning("thigh", lowerBodyText.legClosed));
  }
  if (metrics.backRise <= metrics.frontRise) {
    notes.push(warning("option-backRiseEase", lowerBodyText.backRise(metrics.backRise, metrics.frontRise)));
  }
  if (options.waistbandDepth >= metrics.frontCrotchY || options.waistbandDepth >= metrics.backCrotchY) {
    notes.push(warning("option-waistbandDepth",
      "The waistband reaches the crotch. Reduce Waistband depth or increase the rise ease."));
  }
  if (options.flyLength >= metrics.frontCrotchY) {
    notes.push(warning("option-flyLength",
      `The fly (${options.flyLength} cm) reaches the bottom of the front rise (${metrics.frontCrotchY.toFixed(1)} cm). Reduce Fly length or increase Front rise ease.`));
  }
  if (options.frontPocketDrop >= measurements.hipDepth) {
    notes.push(warning("option-frontPocketDrop",
      `The front pocket drop (${options.frontPocketDrop} cm) reaches the hip line (${measurements.hipDepth} cm down). Reduce Front pocket drop.`));
  }
  if (options.yokeDepth / 2 >= measurements.hipDepth) {
    notes.push(warning("option-yokeDepth",
      `The back yoke (${(options.yokeDepth / 2).toFixed(1)} cm at half depth) reaches the hip line (${measurements.hipDepth} cm down). Reduce Back yoke depth or increase Hip depth.`));
  }
  return notes;
}

function errorField(message: string): string {
  const option = JEANS_OPTION_DEFINITIONS.find(({ id }) => message.includes(id));
  if (option) return `option-${option.id}`;
  const lower = message.toLowerCase();
  if (lower.includes("back pocket")) {
    if (lower.includes("center-back") || lower.includes("side seam")) return "option-backPocketOffset";
    if (lower.includes("lower-leg") || lower.includes("hem")) return "option-backPocketHeight";
    return "option-backPocketDrop";
  }
  if (lower.includes("pocket bag")) return "option-frontPocketBagDepth";
  if (lower.includes("pocket opening") || lower.includes("front pocket")) return "option-frontPocketOpening";
  if (lower.includes("fly")) return "option-flyLength";
  if (lower.includes("belt loop")) return "option-beltLoopWidth";
  if (lower.includes("waistband")) return "option-waistbandDepth";
  return "measurements";
}

/** Convert component failures into an actionable Jeans control or body field. */
export function jeansDraftFailure(error: unknown, sizeLabel?: string): Note {
  const message = error instanceof Error ? error.message : "";
  const prefix = sizeLabel ? `${sizeLabel}: ` : "";
  const field = errorField(message);
  return warning(field, `${prefix}${jeansFailureText(message, field)}`);
}

/** Screen wording for a component error: the thrown message names option ids,
 *  so only the control the user can change is named here. */
function jeansFailureText(message: string, field: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("back pocket") && lower.includes("center-back seam")) {
    return "The back pocket runs into the center back seam. Reduce Back pocket inboard offset or Back pocket width.";
  }
  const definition = JEANS_OPTION_DEFINITIONS.find(({ id }) => `option-${id}` === field);
  if (!definition) return "These jeans cannot be drawn with these measurements. Check your measurements.";
  if (/must be (a finite value )?from /.test(message)) {
    return rangeCorrection(definition.label, definition.min, definition.max, "cm");
  }
  return `These jeans cannot be drawn: a part does not fit. Change ${definition.label} or check your measurements.`;
}

export function inspectJeansStitches(draft: Block): { readonly checks: readonly CheckResult[]; readonly notes: readonly Note[] } {
  const checks = stitchChecks(draft, draft.stitches);
  const notes = checks.filter(({ ok }) => !ok).map((check) => warning(
    "jeans-construction",
    `${check.name}: the two edges do not match, ${check.detail}. Check your measurements before cutting.`,
  ));
  return { checks, notes };
}

/** Return a block to consumers only when its actual joined edges pass review. */
export function reviewJeansDraft(draft: Block): JeansDraftGuidance {
  const stitchReview = inspectJeansStitches(draft);
  const ready = stitchReview.notes.length === 0;
  return {
    ready,
    block: ready ? draft : null,
    checks: stitchReview.checks,
    notes: stitchReview.notes,
  };
}

/** Draft only when raw values, relationships, and every live join are valid. */
export function draftJeansWithGuidance(
  measurements: Measurements,
  rawOptions: Partial<JeansOptions> = {},
): JeansDraftGuidance {
  const notes = [
    ...optionRangeNotes(rawOptions),
    ...measurementAndRelationshipNotes(measurements, rawOptions),
  ];
  if (notes.length > 0) return { ready: false, block: null, checks: [], notes };

  let draft: Block;
  try {
    draft = draftJeansCore(measurements, rawOptions);
  } catch (error) {
    return { ready: false, block: null, checks: [], notes: [jeansDraftFailure(error)] };
  }
  return reviewJeansDraft(draft);
}

/** True redrafts at each Jeans size; a partial or invalid run emits no POM table. */
export function jeansSizeRunWithGuidance(
  base: Measurements,
  rawOptions: Partial<JeansOptions> = {},
): JeansSizeRunGuidance {
  const optionNotes = optionRangeNotes(rawOptions);
  if (optionNotes.length > 0) return { ready: false, graded: [], poms: [], notes: optionNotes };

  const graded: GradedSize[] = [];
  const notes: Note[] = [];
  for (const size of JEANS_SIZES) {
    try {
      const run = gradeRun(base, JEANS_GRADE, [size], (measurements) => draftJeansCore(measurements, rawOptions));
      const current = run[0]!;
      const relationshipNotes = measurementAndRelationshipNotes(current.measurements, rawOptions);
      for (const note of relationshipNotes) notes.push({ ...note, text: `${size.label}: ${note.text}` });
      const review = inspectJeansStitches(current.block);
      notes.push(...review.notes);
      graded.push(current);
    } catch (error) {
      notes.push(jeansDraftFailure(error, size.label));
    }
  }
  if (notes.length > 0) {
    return { ready: false, graded: [], poms: [], notes };
  }
  return { ready: true, graded, poms: specSheet(graded, JEANS_POMS), notes: [] };
}
