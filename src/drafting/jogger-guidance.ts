// Jogger guidance reports raw inputs and geometry conflicts without repairing
// either. It is recipe-owned and does not require the recipe to be registered.

import { Note } from "../guidance/note";
import { rangeCorrection } from "../guidance/wording";
import { lowerBodyText } from "./lower-body-wording";
import { edgeEnd, pieceEdge } from "./piece";
import { Block, rolePiece } from "./block";
import { Measurements } from "./measurements";
import { lowerBodyUpperMetrics } from "./lower-body-upper";
import { JOGGER_OPTION_DEFINITIONS, resolveJoggerOptions, type JoggerOptions } from "./jogger-contract";

const DRAWCORD_CHANNEL_CLEARANCE = 0.6;
const BODY_FIELDS = ["waist", "hip", "hipDepth", "crotchDepth", "thigh", "knee", "inseam", "ease"] as const;

function optionRangeNotes(options: JoggerOptions): Note[] {
  const notes: Note[] = [];
  for (const definition of JOGGER_OPTION_DEFINITIONS) {
    const value = options[definition.id as keyof JoggerOptions];
    if (!Number.isFinite(value) || value < definition.min || value > definition.max) {
      notes.push({
        field: `option-${definition.id}`,
        level: "warn",
        text: rangeCorrection(definition.label, definition.min, definition.max, definition.unit),
      });
    }
  }
  return notes;
}

function measurementFiniteNotes(m: Measurements): Note[] {
  const notes: Note[] = [];
  for (const field of BODY_FIELDS) {
    if (!Number.isFinite(m[field])) {
      notes.push({
        field,
        level: "warn",
        text: lowerBodyText.blankMeasurement(field),
      });
    } else if (field !== "ease" && field !== "inseam" && m[field] <= 0) {
      notes.push({
        field,
        level: "warn",
        text: lowerBodyText.notPositive(field, m[field]),
      });
    }
  }
  return notes;
}

function sideBoundaryXAtY(front: ReturnType<typeof rolePiece>, y: number): number | null {
  for (const edge of front.edges) {
    if (edge.kind !== "line" || !edge.name.startsWith("side")) continue;
    const low = Math.min(edge.start.y, edge.end.y);
    const high = Math.max(edge.start.y, edge.end.y);
    if (y < low || y > high) continue;
    const dy = edge.end.y - edge.start.y;
    if (Math.abs(dy) < 1e-9) continue;
    const t = (y - edge.start.y) / dy;
    return edge.start.x + (edge.end.x - edge.start.x) * t;
  }
  return null;
}

function pointInsideFrontPanel(front: ReturnType<typeof rolePiece>, x: number, y: number): boolean {
  const side = sideBoundaryXAtY(front, y);
  return x > 0 && side !== null && x < side;
}

function pocketGuidance(drafted: Block, front: ReturnType<typeof rolePiece>, frontCrotchY: number, kneeY: number, hemY: number): Note[] {
  const notes: Note[] = [];
  const openingMark = rolePiece(drafted, "frontLeft").marks?.find((candidate) => candidate.name === "pocketOpening");
  if (!openingMark || !("start" in openingMark)) {
    return [{ field: "option-pocketOpening", level: "warn", text: "The pocket is missing from this pattern. Reload the project." }];
  }
  const { start, end } = openingMark;
  if (!pointInsideFrontPanel(front, start.x, start.y) || !pointInsideFrontPanel(front, end.x, end.y)) {
    notes.push({
      field: "option-pocketOpening",
      level: "warn",
      text: lowerBodyText.pocketLeavesFront,
    });
  }
  if (end.y >= frontCrotchY) {
    notes.push({
      field: "option-pocketDrop",
      level: "warn",
      text: lowerBodyText.pocketReachesRise(end.y, frontCrotchY),
    });
  }
  const bagLowerEnd = edgeEnd(pieceEdge(rolePiece(drafted, "pocketBagLeft"), "bagLower"));
  if (bagLowerEnd.y >= kneeY) {
    notes.push({
      field: "option-pocketBagDepth",
      level: "warn",
      text: lowerBodyText.bagReachesKnee(bagLowerEnd.y),
    });
  }
  if (bagLowerEnd.y >= hemY) {
    notes.push({
      field: "option-pocketBagDepth",
      level: "warn",
      text: lowerBodyText.bagReachesHem(bagLowerEnd.y, hemY),
    });
  }
  if (bagLowerEnd.y < hemY &&
      (!pointInsideFrontPanel(front, edgeEnd(pieceEdge(rolePiece(drafted, "pocketBagLeft"), "bagOuter")).x, bagLowerEnd.y) ||
       !pointInsideFrontPanel(front, edgeEnd(pieceEdge(rolePiece(drafted, "pocketBagLeft"), "bagLower")).x, bagLowerEnd.y))) {
    notes.push({
      field: "option-pocketBagDepth",
      level: "warn",
      text: lowerBodyText.bagLeavesSide,
    });
  }
  return notes;
}

/** Complete digital guidance for the hidden P0 Jogger. */
export function joggerGuidance(
  drafted: Block,
  m: Measurements,
  rawOptions: Partial<JoggerOptions> = {},
): Note[] {
  const options = resolveJoggerOptions(rawOptions);
  const notes = optionRangeNotes(options);
  if (JOGGER_OPTION_DEFINITIONS.some((definition) =>
    !Number.isFinite(options[definition.id as keyof JoggerOptions]))) return notes;
  const invalidMeasurements = measurementFiniteNotes(m);
  notes.push(...invalidMeasurements);
  if (BODY_FIELDS.some((field) => !Number.isFinite(m[field]))) return notes;

  const upper = lowerBodyUpperMetrics(m, options, m.thigh + options.thighEase);
  const finishedKnee = m.knee + options.kneeEase;
  const kneeY = upper.backCrotchY + m.inseam * 0.52;
  const hemY = upper.backCrotchY + m.inseam;

  if (m.waist >= m.hip) {
    notes.push({ field: "waist", level: "warn", text: lowerBodyText.waistHip(m.waist, m.hip) });
  }
  if (m.hipDepth >= m.crotchDepth) {
    notes.push({ field: "hipDepth", level: "warn", text: lowerBodyText.hipCrotch(m.hipDepth, m.crotchDepth) });
  }
  if (!(m.inseam > 0)) {
    notes.push({ field: "inseam", level: "warn", text: lowerBodyText.inseam });
  }
  if (upper.finishedWaist <= 0 || upper.finishedSeat <= 0) {
    notes.push({ field: "ease", level: "warn", text: lowerBodyText.waistSeatClosed });
  }
  if (upper.backRise <= upper.frontRise) {
    notes.push({ field: "option-backRiseEase", level: "warn", text: lowerBodyText.backRise(upper.backRise, upper.frontRise) });
  }
  if (options.waistbandDepth >= upper.frontCrotchY) {
    notes.push({ field: "option-waistbandDepth", level: "warn", text: "The waistband reaches the bottom of the front rise. Reduce Casing depth or increase Front rise ease." });
  }
  if (options.waistbandDepth >= upper.backCrotchY) {
    notes.push({ field: "option-waistbandDepth", level: "warn", text: "The waistband reaches the bottom of the back rise. Reduce Casing depth or increase Back rise ease." });
  }

  const requiredChannelDepth = options.elasticWidth + options.drawcordCutWidth / 4 + DRAWCORD_CHANNEL_CLEARANCE;
  if (options.waistbandDepth < requiredChannelDepth) {
    notes.push({
      field: "option-waistbandDepth",
      level: "warn",
      text: `The waistband (${options.waistbandDepth} cm) is too shallow for the elastic and drawcord. Increase Casing depth to at least ${(Math.ceil(requiredChannelDepth * 10 - 1e-6) / 10).toFixed(1)} cm, or reduce Elastic width or Drawcord cut width.`,
    });
  }
  if (options.drawcordExit === 1 && options.drawcordExitSpacing >= upper.finishedWaist) {
    notes.push({
      field: "option-drawcordExitSpacing",
      level: "warn",
      text: `The drawcord exits (${options.drawcordExitSpacing} cm apart) do not fit the waist (${upper.finishedWaist.toFixed(1)} cm). Reduce Drawcord exit spacing or increase Ease.`,
    });
  }

  if (upper.finishedThigh <= 0 || finishedKnee <= 0 || options.legOpening <= 0) {
    notes.push({ field: "option-thighEase", level: "warn", text: lowerBodyText.legClosed });
  }
  if (upper.finishedThigh <= finishedKnee) {
    notes.push({ field: "thigh", level: "warn", text: lowerBodyText.thighKnee(upper.finishedThigh, finishedKnee) });
  }
  if (finishedKnee < options.legOpening) {
    notes.push({ field: "option-legOpening", level: "warn", text: lowerBodyText.openingWiderThanKnee(options.legOpening, finishedKnee) });
  }
  if (finishedKnee - options.legOpening > 12) {
    notes.push({ field: "option-legOpening", level: "warn", text: lowerBodyText.sharpTaper(finishedKnee - options.legOpening) });
  }

  const front = rolePiece(drafted, "frontLeft");
  notes.push(...pocketGuidance(drafted, front, upper.frontCrotchY, kneeY, hemY));
  return notes;
}
