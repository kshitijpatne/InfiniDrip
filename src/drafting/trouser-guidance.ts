// Trouser-specific guidance for the assembled lower-body block.
//
// These checks describe relationships the geometry can expose but cannot
// silently repair: body order, rise/waistband fit, fly reach, and a coherent
// straight-leg progression. Pocket-specific checks stay with the pocket
// component and are appended here so the recipe gets one guidance stream.

import { Note } from "../guidance/note";
import { rangeCorrection } from "../guidance/wording";
import { lowerBodyText } from "./lower-body-wording";
import { Block } from "./block";
import { Measurements } from "./measurements";
import {
  TROUSER_OPTION_DEFINITIONS,
  resolveTrouserOptions,
  TROUSER_TAPERED_PROFILE_ROUTE_KEY,
  TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY,
  TROUSER_BOOTCUT_PROFILE_ROUTE_KEY,
  TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY,
  TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY,
  TROUSER_CARGO_PROFILE_ROUTE_KEY,
  TROUSER_BARREL_LEG_ENTRY_ID,
  TROUSER_PLEATED_FRONT_ENTRY_ID,
  TROUSER_ELASTIC_PULLON_ENTRY_ID,
  TROUSER_CARGO_ENTRY_ID,
  TrouserOptions,
} from "./trouser-contract";
import { trouserCargoNotes, trouserMetrics, trouserPocketGuidance, trouserPocketOpening } from "./trouser";

function optionRangeNotes(options: TrouserOptions): Note[] {
  const notes: Note[] = [];
  const activeEntryId = options[TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY] === 1
    ? TROUSER_BARREL_LEG_ENTRY_ID
    : options[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY] === 1
      ? TROUSER_PLEATED_FRONT_ENTRY_ID
      : options[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY] === 1
        ? TROUSER_ELASTIC_PULLON_ENTRY_ID
        : options[TROUSER_CARGO_PROFILE_ROUTE_KEY] === 1
          ? TROUSER_CARGO_ENTRY_ID
      : undefined;
  const hasElasticCasing = options[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY] === 1;
  for (const definition of TROUSER_OPTION_DEFINITIONS.filter((d) => d.group !== "Pocket"
    && !(hasElasticCasing && (d.id === "waistbandDepth" || d.id === "flyLength")))) {
    if (definition.appliesToStarterEntryId !== undefined
      && definition.appliesToStarterEntryId !== activeEntryId) continue;
    const value = options[definition.id as Exclude<
      keyof TrouserOptions,
      typeof TROUSER_TAPERED_PROFILE_ROUTE_KEY | typeof TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY
        | typeof TROUSER_BOOTCUT_PROFILE_ROUTE_KEY | typeof TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY
        | typeof TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY | typeof TROUSER_CARGO_PROFILE_ROUTE_KEY
    >];
    const outsideRange = typeof value !== "number" || !Number.isFinite(value)
      || value < definition.min || value > definition.max;
    const offStep = (definition.appliesToStarterEntryId === TROUSER_ELASTIC_PULLON_ENTRY_ID
      || definition.appliesToStarterEntryId === TROUSER_CARGO_ENTRY_ID)
      && typeof value === "number" && Number.isFinite(value)
      && Math.abs((value - definition.min) / definition.step - Math.round((value - definition.min) / definition.step)) > 1e-8;
    if (outsideRange || offStep) {
      notes.push({
        field: `option-${definition.id}`,
        level: "warn",
        text: rangeCorrection(definition.label, definition.min, definition.max,
          definition.unit === "ratio" ? "" : definition.unit, offStep && !outsideRange ? definition.step : undefined),
      });
    }
  }
  return notes;
}

/** Complete digital guidance for the V1 relaxed straight-leg trouser. */
export function trouserGuidance(
  drafted: Block, m: Measurements, rawOptions: Partial<TrouserOptions> = {}
): Note[] {
  const options = resolveTrouserOptions(rawOptions);
  const metrics = trouserMetrics(m, options);
  const notes = optionRangeNotes(options);

  if (m.waist >= m.hip) {
    notes.push({
      field: "waist",
      level: "warn",
      text: lowerBodyText.waistHip(m.waist, m.hip),
    });
  }
  if (m.hipDepth >= m.crotchDepth) {
    notes.push({
      field: "hipDepth",
      level: "warn",
      text: lowerBodyText.hipCrotch(m.hipDepth, m.crotchDepth),
    });
  }
  if (!(m.inseam > 0)) {
    notes.push({
      field: "inseam",
      level: "warn",
      text: lowerBodyText.inseam,
    });
  }
  if (metrics.finishedWaist <= 0 || metrics.finishedSeat <= 0) {
    notes.push({
      field: "ease",
      level: "warn",
      text: lowerBodyText.waistSeatClosed,
    });
  }
  if (options[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY] === 1) {
    // The profile resolver supplies all three software defaults for this identity.
    const offset = options.frontPleatOffsetCm!;
    const intake = options.frontPleatIntakeCm!;
    const depth = options.frontPleatStitchDepthCm!;
    const waistQuarter = metrics.finishedWaist / 4;
    if (offset + intake >= waistQuarter) {
      notes.push({
        field: "option-frontPleatOffsetCm",
        level: "warn",
        text: `The pleat (${(offset + intake).toFixed(1)} cm from center) reaches the side of the waist (${waistQuarter.toFixed(1)} cm). Move it toward center front or reduce Front pleat intake.`,
      });
    }
    const opening = trouserPocketOpening(m, options);
    const pleatX = [offset, offset + intake / 2, offset + intake];
    const crossesPocket = pleatX.some((x) => {
      const minX = Math.min(opening.start.x, opening.end.x);
      const maxX = Math.max(opening.start.x, opening.end.x);
      if (x < minX || x > maxX || opening.end.x === opening.start.x) return false;
      const y = opening.start.y + ((x - opening.start.x) / (opening.end.x - opening.start.x))
        * (opening.end.y - opening.start.y);
      return y >= 0 && y <= depth;
    });
    if (crossesPocket) {
      notes.push({
        field: "option-frontPleatOffsetCm",
        level: "warn",
        text: "The pleat crosses the pocket opening. Move it toward center front or reduce Front pleat stitch-down depth.",
      });
    }
  }
  if (options[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY] === 1) {
    const digitalOpening = metrics.finishedWaist * options.waistGatherRatio!;
    if (digitalOpening < metrics.finishedSeat) {
      notes.push({
        field: "option-waistGatherRatio",
        level: "warn",
        text: `The waist opening (${digitalOpening.toFixed(1)} cm) is smaller than the hip plus ease (${metrics.finishedSeat.toFixed(1)} cm), so these trousers may not pull on. Increase Waist opening ratio, or adjust Waist and Ease.`,
      });
    }
  }
  if (metrics.backRise <= metrics.frontRise) {
    notes.push({
      field: "option-backRiseEase",
      level: "warn",
      text: lowerBodyText.backRise(metrics.backRise, metrics.frontRise),
    });
  }
  const hasSeparateWaistband = options[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY] !== 1;
  if (hasSeparateWaistband && (options.waistbandDepth >= metrics.frontCrotchY || options.waistbandDepth >= metrics.backCrotchY)) {
    notes.push({
      field: "option-waistbandDepth",
      level: "warn",
      text: "The waistband reaches the crotch. Reduce Waistband depth or increase the rise ease.",
    });
  }
  if (hasSeparateWaistband && options.flyLength >= metrics.frontCrotchY) {
    notes.push({
      field: "option-flyLength",
      level: "warn",
      text: `The fly (${options.flyLength} cm) reaches the bottom of the front rise (${metrics.frontCrotchY.toFixed(1)} cm). Reduce Fly length or increase Front rise ease.`,
    });
  }
  if (metrics.finishedThigh <= 0 || metrics.finishedKnee <= 0 || options.legOpening <= 0) {
    notes.push({
      field: "option-thighEase",
      level: "warn",
      text: lowerBodyText.legClosed,
    });
  }
  if (metrics.finishedThigh <= metrics.finishedKnee) {
    notes.push({
      field: "thigh",
      level: "warn",
      text: lowerBodyText.thighKnee(metrics.finishedThigh, metrics.finishedKnee),
    });
  }
  const isBarrelLeg = options[TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY] === 1;
  const isBootcut = options[TROUSER_BOOTCUT_PROFILE_ROUTE_KEY] === 1;
  if (isBootcut
    ? options.legOpening <= metrics.finishedKnee
    : isBarrelLeg
    ? metrics.finishedKnee <= options.legOpening
    : metrics.finishedKnee < options.legOpening) {
    notes.push({
      field: "option-legOpening",
      level: "warn",
      text: isBootcut
        ? `The bootcut hem (${options.legOpening} cm) is no wider than the knee (${metrics.finishedKnee.toFixed(1)} cm), so there is no flare. Increase Leg opening or reduce Knee ease.`
        : isBarrelLeg
        ? "The hem (" + options.legOpening + " cm) is no narrower than the knee (" + metrics.finishedKnee.toFixed(1) + " cm), so the barrel leg does not close at the ankle. Reduce Leg opening or increase Knee ease."
        : lowerBodyText.openingWiderThanKnee(options.legOpening, metrics.finishedKnee),
    });
  }
  if (!isBootcut && metrics.finishedKnee - options.legOpening > 12) {
    notes.push({
      field: "option-legOpening",
      level: "warn",
      text: lowerBodyText.sharpTaper(metrics.finishedKnee - options.legOpening),
    });
  }

  notes.push(...trouserPocketGuidance(drafted, m, options));
  notes.push(...trouserCargoNotes(drafted, m, options));
  return notes;
}
