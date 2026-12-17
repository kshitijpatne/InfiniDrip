import type { Measurements } from "./measurements";
import type { GarmentOption, GarmentOptions } from "./options";
import type { StyleDef } from "../style";

/** Jogger uses the existing trouser measurement fields without changing the
 * global Measurements shape or the save format. */
export const JOGGER_FIELDS = [
  "waist", "hip", "hipDepth", "crotchDepth", "thigh", "knee", "inseam", "ease",
] as const satisfies readonly (keyof Measurements)[];

/** One named P0 recipe. Empty numeric ranges avoid inventing a fit envelope. */
export const JOGGER_STYLES: readonly StyleDef[] = [
  { name: "Adult knit jogger P0", ranges: {} },
];

export interface JoggerOptions extends GarmentOptions {
  readonly frontRiseEase: number;
  readonly backRiseEase: number;
  readonly waistbandDepth: number;
  readonly thighEase: number;
  readonly kneeEase: number;
  readonly legOpening: number;
  readonly elasticWidth: number;
  readonly pocketOpening: number;
  readonly pocketAngle: number;
  readonly pocketBagDepth: number;
  readonly pocketDrop: number;
  readonly drawcordLength: number;
  readonly drawcordCutWidth: number;
  readonly drawcordExitSpacing: number;
  /** 0 omits the pair of exits; 1 drafts the centre-front pair. */
  readonly drawcordExit: number;
}

/** Digital starting values from the G03S packet, not sourced construction
 * standards. Guardrails remain visible to consumers; they do not clamp drafts. */
export const JOGGER_OPTION_DEFINITIONS: readonly GarmentOption[] = [
  { id: "frontRiseEase", label: "Front rise ease", unit: "cm", group: "Rise & waistband", help: "Adds length to the front rise.", defaultValue: 1, min: -2, max: 8, step: 0.5 },
  { id: "backRiseEase", label: "Back rise ease", unit: "cm", group: "Rise & waistband", help: "Adds length to the back rise, for seat room.", defaultValue: 9, min: 2, max: 14, step: 0.5 },
  { id: "waistbandDepth", label: "Casing depth", unit: "cm", group: "Rise & waistband", help: "Sets the finished depth of the waist casing. It must hold the elastic and drawcord.", defaultValue: 5.5, min: 2, max: 8, step: 0.5 },
  { id: "thighEase", label: "Thigh ease", unit: "cm", group: "Leg fit", help: "Adds room at the upper thigh.", defaultValue: 8, min: 0, max: 20, step: 0.5 },
  { id: "kneeEase", label: "Knee ease", unit: "cm", group: "Leg fit", help: "Adds room at the knee.", defaultValue: 5, min: 0, max: 15, step: 0.5 },
  { id: "legOpening", label: "Leg opening", unit: "cm", group: "Leg fit", help: "Sets the distance around each leg opening.", defaultValue: 40, min: 25, max: 65, step: 0.5 },
  { id: "elasticWidth", label: "Elastic width", unit: "cm", group: "Rise & waistband", help: "Sets your elastic's width. Test the cut length on the wearer.", defaultValue: 3.8, min: 1, max: 5, step: 0.1 },
  { id: "pocketOpening", label: "Pocket opening", unit: "cm", group: "Pocket", help: "Sets the length of each angled front pocket opening.", defaultValue: 16, min: 8, max: 25, step: 0.5 },
  { id: "pocketAngle", label: "Pocket angle", unit: "°", group: "Pocket", help: "Sets the slant of the pocket opening.", defaultValue: 58, min: 35, max: 70, step: 1 },
  { id: "pocketBagDepth", label: "Pocket bag depth", unit: "cm", group: "Pocket", help: "Sets how deep the pocket bag is.", defaultValue: 23, min: 12, max: 35, step: 0.5 },
  { id: "pocketDrop", label: "Pocket drop", unit: "cm", group: "Pocket", help: "Moves the pocket opening down from the waist seam.", defaultValue: 2, min: 0, max: 15, step: 0.5 },
  { id: "drawcordLength", label: "Drawcord length", unit: "cm", group: "Drawcord", help: "A starting drawcord length. Measure your own cord before cutting.", defaultValue: 120, min: 80, max: 180, step: 1 },
  { id: "drawcordCutWidth", label: "Drawcord cut width", unit: "cm", group: "Drawcord", help: "Sets the width of the drawcord strip before folding.", defaultValue: 3, min: 1.5, max: 5, step: 0.1 },
  { id: "drawcordExitSpacing", label: "Drawcord exit spacing", unit: "cm", group: "Drawcord", help: "Sets the distance between the two front drawcord holes.", defaultValue: 4, min: 2, max: 8, step: 0.5 },
  { id: "drawcordExit", label: "Drawcord exits", group: "Drawcord", help: "Choose whether to add the two front drawcord holes.", defaultValue: 1, min: 0, max: 1, step: 1 },
];

export const JOGGER_DEFAULT_OPTIONS: JoggerOptions = {
  frontRiseEase: 1,
  backRiseEase: 9,
  waistbandDepth: 5.5,
  thighEase: 8,
  kneeEase: 5,
  legOpening: 40,
  elasticWidth: 3.8,
  pocketOpening: 16,
  pocketAngle: 58,
  pocketBagDepth: 23,
  pocketDrop: 2,
  drawcordLength: 120,
  drawcordCutWidth: 3,
  drawcordExitSpacing: 4,
  drawcordExit: 1,
};

/** Missing values receive product defaults; numeric values outside guardrails,
 * including NaN and infinities, remain unchanged for actionable guidance. */
export function resolveJoggerOptions(raw: Partial<JoggerOptions> = {}): JoggerOptions {
  return {
    frontRiseEase: raw.frontRiseEase ?? JOGGER_DEFAULT_OPTIONS.frontRiseEase,
    backRiseEase: raw.backRiseEase ?? JOGGER_DEFAULT_OPTIONS.backRiseEase,
    waistbandDepth: raw.waistbandDepth ?? JOGGER_DEFAULT_OPTIONS.waistbandDepth,
    thighEase: raw.thighEase ?? JOGGER_DEFAULT_OPTIONS.thighEase,
    kneeEase: raw.kneeEase ?? JOGGER_DEFAULT_OPTIONS.kneeEase,
    legOpening: raw.legOpening ?? JOGGER_DEFAULT_OPTIONS.legOpening,
    elasticWidth: raw.elasticWidth ?? JOGGER_DEFAULT_OPTIONS.elasticWidth,
    pocketOpening: raw.pocketOpening ?? JOGGER_DEFAULT_OPTIONS.pocketOpening,
    pocketAngle: raw.pocketAngle ?? JOGGER_DEFAULT_OPTIONS.pocketAngle,
    pocketBagDepth: raw.pocketBagDepth ?? JOGGER_DEFAULT_OPTIONS.pocketBagDepth,
    pocketDrop: raw.pocketDrop ?? JOGGER_DEFAULT_OPTIONS.pocketDrop,
    drawcordLength: raw.drawcordLength ?? JOGGER_DEFAULT_OPTIONS.drawcordLength,
    drawcordCutWidth: raw.drawcordCutWidth ?? JOGGER_DEFAULT_OPTIONS.drawcordCutWidth,
    drawcordExitSpacing: raw.drawcordExitSpacing ?? JOGGER_DEFAULT_OPTIONS.drawcordExitSpacing,
    drawcordExit: raw.drawcordExit ?? JOGGER_DEFAULT_OPTIONS.drawcordExit,
  };
}
