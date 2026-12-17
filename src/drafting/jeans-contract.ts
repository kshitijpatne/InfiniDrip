import type { GarmentOption } from "./options";
import { TROUSER_FIELDS } from "./trouser-contract";

/** Jeans uses the same lower-body measurements as Trouser without changing
 * that recipe's schema or defaults. */
export const JEANS_FIELDS = TROUSER_FIELDS;

export interface JeansOptions {
  readonly frontRiseEase: number;
  readonly backRiseEase: number;
  readonly waistbandDepth: number;
  readonly beltLoopWidth: number;
  readonly thighEase: number;
  readonly kneeEase: number;
  readonly legOpening: number;
  readonly flyLength: number;
  readonly flyExtensionWidth: number;
  readonly yokeDepth: number;
  readonly yokeEase: number;
  readonly frontPocketOpening: number;
  readonly frontPocketDrop: number;
  readonly frontPocketCurveDepth: number;
  readonly frontPocketBagDepth: number;
  readonly coinPocketWidth: number;
  readonly coinPocketHeight: number;
  readonly backPocketWidth: number;
  readonly backPocketHeight: number;
  readonly backPocketDrop: number;
  readonly backPocketOffset: number;
  readonly waistbandExtension: number;
}

/** Numeric entries are digital product seeds and guardrails, not sourced
 * construction standards. A source-backed eased yoke join is represented by
 * the `yokeEase` control, while its amount is still a product decision. */
export const JEANS_OPTION_DEFINITIONS: readonly GarmentOption[] = [
  {
    id: "frontRiseEase",
    label: "Front rise ease",
    unit: "cm",
    group: "Rise & waistband",
    help: "Adds length to the front rise.",
    defaultValue: 1,
    min: -2,
    max: 8,
    step: 0.5,
  },
  {
    id: "backRiseEase",
    label: "Back rise ease",
    unit: "cm",
    group: "Rise & waistband",
    help: "Adds length to the back rise.",
    defaultValue: 9,
    min: 2,
    max: 14,
    step: 0.5,
  },
  {
    id: "waistbandDepth",
    label: "Waistband depth",
    unit: "cm",
    group: "Rise & waistband",
    help: "Sets the finished height of the waistband.",
    defaultValue: 4,
    min: 2,
    max: 8,
    step: 0.5,
  },
  {
    id: "thighEase",
    label: "Thigh ease",
    unit: "cm",
    group: "Leg fit",
    help: "Adds room at the upper thigh.",
    defaultValue: 8,
    min: 0,
    max: 20,
    step: 0.5,
  },
  {
    id: "kneeEase",
    label: "Knee ease",
    unit: "cm",
    group: "Leg fit",
    help: "Adds room at the knee.",
    defaultValue: 5,
    min: 0,
    max: 15,
    step: 0.5,
  },
  {
    id: "legOpening",
    label: "Finished leg opening",
    unit: "cm",
    group: "Leg fit",
    help: "Sets the distance around each leg opening.",
    defaultValue: 40,
    min: 25,
    max: 65,
    step: 0.5,
  },
  {
    id: "flyLength",
    label: "Fly length",
    unit: "cm",
    group: "Front closure",
    help: "Sets the zipper fly length, down from the waist seam.",
    defaultValue: 15,
    min: 8,
    max: 25,
    step: 0.5,
  },
  {
    id: "flyExtensionWidth",
    label: "Fly extension width",
    unit: "cm",
    group: "Front closure",
    help: "Sets the width of the fly extension.",
    defaultValue: 3.5,
    min: 2.5,
    max: 5,
    step: 0.5,
  },
  {
    id: "yokeDepth",
    label: "Back yoke depth",
    unit: "cm",
    group: "Back yoke",
    help: "Sets how deep the curved back yoke is.",
    defaultValue: 9,
    min: 5,
    max: 15,
    step: 0.5,
  },
  {
    id: "yokeEase",
    label: "Ease at each yoke join",
    unit: "cm",
    group: "Back yoke",
    help: "Allows a little extra length where the back yoke joins the lower back.",
    defaultValue: 0.5,
    min: 0,
    max: 1.5,
    step: 0.5,
  },
  {
    id: "frontPocketOpening",
    label: "Front pocket opening length",
    unit: "cm",
    group: "Front pockets",
    help: "Sets the length of each curved front pocket opening.",
    defaultValue: 15,
    min: 10,
    max: 22,
    step: 0.5,
  },
  {
    id: "frontPocketDrop",
    label: "Front pocket drop",
    unit: "cm",
    group: "Front pockets",
    help: "Moves the front pocket openings down from the waistband.",
    defaultValue: 4,
    min: 2,
    max: 12,
    step: 0.5,
  },
  {
    id: "frontPocketCurveDepth",
    label: "Front pocket scoop depth",
    unit: "cm",
    group: "Front pockets",
    help: "Sets how deeply each front pocket opening curves in.",
    defaultValue: 3,
    min: 1,
    max: 6,
    step: 0.5,
  },
  {
    id: "frontPocketBagDepth",
    label: "Front pocket bag depth",
    unit: "cm",
    group: "Front pockets",
    help: "Sets how deep the front pocket bags are.",
    defaultValue: 24,
    min: 16,
    max: 35,
    step: 0.5,
  },
  {
    id: "coinPocketWidth",
    label: "Coin pocket width",
    unit: "cm",
    group: "Coin pocket",
    help: "Sets the cut width of the coin pocket.",
    defaultValue: 8,
    min: 5,
    max: 10,
    step: 0.5,
  },
  {
    id: "coinPocketHeight",
    label: "Coin pocket height",
    unit: "cm",
    group: "Coin pocket",
    help: "Sets the cut height of the coin pocket.",
    defaultValue: 7,
    min: 5,
    max: 10,
    step: 0.5,
  },
  {
    id: "backPocketWidth",
    label: "Back pocket width",
    unit: "cm",
    group: "Back pockets",
    help: "Sets the cut width of each back pocket.",
    defaultValue: 14,
    min: 10,
    max: 20,
    step: 0.5,
  },
  {
    id: "backPocketHeight",
    label: "Back pocket height",
    unit: "cm",
    group: "Back pockets",
    help: "Sets the cut height of each back pocket.",
    defaultValue: 15,
    min: 10,
    max: 22,
    step: 0.5,
  },
  {
    id: "backPocketDrop",
    label: "Back pocket drop",
    unit: "cm",
    group: "Back pockets",
    help: "Sets how far below the yoke seam the back pockets start.",
    defaultValue: 7,
    min: 2,
    max: 15,
    step: 0.5,
  },
  {
    id: "backPocketOffset",
    label: "Back pocket inboard offset",
    unit: "cm",
    group: "Back pockets",
    help: "Moves each back pocket in from the side seam.",
    defaultValue: 4,
    min: 2,
    max: 15,
    step: 0.5,
  },
  {
    id: "waistbandExtension",
    label: "Waistband extension per front end",
    unit: "cm",
    group: "Rise & waistband",
    help: "Adds length to each front end of the waistband.",
    defaultValue: 1.5,
    min: 1,
    max: 3,
    step: 0.5,
  },
  {
    id: "beltLoopWidth",
    label: "Finished belt-loop width",
    unit: "cm",
    group: "Waistband & loops",
    help: "Sets the finished width of the six belt loops. Each strip is cut three times this wide.",
    defaultValue: 1,
    min: 0.5,
    max: 1.5,
    step: 0.25,
  },
];

export const DEFAULT_JEANS_OPTIONS: JeansOptions = Object.fromEntries(
  JEANS_OPTION_DEFINITIONS.map((definition) => [definition.id, definition.defaultValue]),
) as unknown as JeansOptions;

/** Fill only absent values. Keep explicit invalid values for later guidance. */
export function resolveJeansOptions(values: Partial<JeansOptions> = {}): JeansOptions {
  return Object.fromEntries(JEANS_OPTION_DEFINITIONS.map((definition) => {
    const value = values[definition.id as keyof JeansOptions];
    return [definition.id, value === undefined ? definition.defaultValue : value];
  })) as unknown as JeansOptions;
}
