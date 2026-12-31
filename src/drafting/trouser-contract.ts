import { Measurements } from "./measurements";
import { GarmentOption } from "./options";

/** The shared lower-body measurements exposed by the first trouser recipe.
 * `length` is intentionally not included: it keeps its existing upper-body
 * meaning, while `inseam` is a finished trouser control. */
export const TROUSER_FIELDS = [
  "waist", "hip", "hipDepth", "crotchDepth", "thigh", "knee", "inseam", "ease",
] as const satisfies readonly (keyof Measurements)[];

/** Stable R04 registry identity shared by the drafting and app boundaries. */
export const TROUSER_BARREL_LEG_ENTRY_ID = "trouser-barrel-leg-digital-v1" as const;
/** Stable R05 registry identity shared by the drafting and app boundaries. */
export const TROUSER_BOOTCUT_ENTRY_ID = "trouser-bootcut-digital-v1" as const;
/** Stable R06 registry identity shared by the drafting and app boundaries. */
export const TROUSER_PLEATED_FRONT_ENTRY_ID = "trouser-pleated-front-digital-v1" as const;
/** Stable R07 registry identity shared by the drafting and app boundaries. */
export const TROUSER_ELASTIC_PULLON_ENTRY_ID = "trouser-elastic-pullon-digital-v1" as const;
/** Stable R08 registry identity shared by the drafting and app boundaries. */
export const TROUSER_CARGO_ENTRY_ID = "trouser-cargo-digital-v1" as const;

/** Internal geometry routes are derived from the selected saved starter identity. */
export const TROUSER_TAPERED_PROFILE_ROUTE_KEY = "__trouserTaperedProfile" as const;
export const TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY = "__trouserBarrelLegProfile" as const;
export const TROUSER_BOOTCUT_PROFILE_ROUTE_KEY = "__trouserBootcutProfile" as const;
export const TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY = "__trouserPleatedFrontProfile" as const;
export const TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY = "__trouserElasticPullonProfile" as const;
export const TROUSER_CARGO_PROFILE_ROUTE_KEY = "__trouserCargoProfile" as const;
export const TROUSER_CASING_TURN_UNDER_CM = 0.6;

export interface TrouserOptions {
  readonly frontRiseEase: number;
  readonly backRiseEase: number;
  readonly waistbandDepth: number;
  readonly thighEase: number;
  readonly kneeEase: number;
  readonly legOpening: number;
  readonly flyLength: number;
  readonly pocketOpening: number;
  readonly pocketAngle: number;
  readonly pocketBagDepth: number;
  readonly pocketDrop: number;
  readonly barrelBowCm?: number;
  readonly [TROUSER_TAPERED_PROFILE_ROUTE_KEY]?: 1;
  readonly [TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY]?: 1;
  readonly [TROUSER_BOOTCUT_PROFILE_ROUTE_KEY]?: 1;
  readonly frontPleatIntakeCm?: number;
  readonly frontPleatOffsetCm?: number;
  readonly frontPleatStitchDepthCm?: number;
  readonly [TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY]?: 1;
  readonly waistGatherRatio?: number;
  readonly casingDepthCm?: number;
  readonly [TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY]?: 1;
  readonly cargoPocketWidthCm?: number;
  readonly cargoPocketHeightCm?: number;
  readonly cargoPleatIntakeCm?: number;
  readonly cargoFlapDepthCm?: number;
  readonly cargoPocketVerticalOffsetCm?: number;
  readonly [TROUSER_CARGO_PROFILE_ROUTE_KEY]?: 1;
}

export const TROUSER_BARREL_BOW_OPTION: GarmentOption = {
  id: "barrelBowCm",
  label: "Barrel-leg curve",
  unit: "cm",
  group: "Leg fit",
  help: "Bows the outer leg seam in or out.",
  appliesToStarterEntryId: TROUSER_BARREL_LEG_ENTRY_ID,
  preserveInvalidWhenRestored: true,
  defaultValue: 2,
  min: 0.5,
  max: 4,
  step: 0.5,
};

/** V1 construction dimensions. Ranges are visible guardrails; live controls
 * retain an invalid value and let guidance explain how to correct it. */
export const TROUSER_OPTION_DEFINITIONS: readonly GarmentOption[] = [
  { id: "frontRiseEase", label: "Front rise ease", unit: "cm", group: "Rise & waistband", help: "Adds length to the front rise.", defaultValue: 1, min: -2, max: 8, step: 0.5 },
  { id: "backRiseEase", label: "Back rise ease", unit: "cm", group: "Rise & waistband", help: "Adds length to the back rise, for seat room.", defaultValue: 9, min: 2, max: 14, step: 0.5 },
  { id: "waistbandDepth", label: "Waistband depth", unit: "cm", group: "Rise & waistband", help: "Sets the finished height of the waistband.", defaultValue: 4, min: 2, max: 8, step: 0.5 },
  { id: "thighEase", label: "Thigh ease", unit: "cm", group: "Leg fit", help: "Adds room at the upper thigh only.", defaultValue: 8, min: 0, max: 20, step: 0.5 },
  { id: "kneeEase", label: "Knee ease", unit: "cm", group: "Leg fit", help: "Adds room at the knee.", defaultValue: 5, min: 0, max: 15, step: 0.5 },
  { id: "legOpening", label: "Leg opening", unit: "cm", group: "Leg fit", help: "Sets the distance around each leg opening.", defaultValue: 40, min: 25, max: 65, step: 0.5 },
  { id: "flyLength", label: "Fly length", unit: "cm", group: "Front closure", help: "Sets the front fly length.", defaultValue: 15, min: 8, max: 25, step: 0.5 },
  { id: "pocketOpening", label: "Pocket opening", unit: "cm", group: "Pocket", help: "Sets the length of each angled front pocket opening.", defaultValue: 16, min: 8, max: 25, step: 0.5 },
  { id: "pocketAngle", label: "Pocket angle", unit: "°", group: "Pocket", help: "Sets the slant of the pocket opening.", defaultValue: 58, min: 35, max: 70, step: 1 },
  { id: "pocketBagDepth", label: "Pocket bag depth", unit: "cm", group: "Pocket", help: "Sets how deep the pocket bag is.", defaultValue: 23, min: 12, max: 35, step: 0.5 },
  { id: "pocketDrop", label: "Pocket drop", unit: "cm", group: "Pocket", help: "Moves the pocket opening down from the waistband.", defaultValue: 2, min: 0, max: 15, step: 0.5 },
  TROUSER_BARREL_BOW_OPTION,
  { id: "frontPleatIntakeCm", label: "Front pleat intake", unit: "cm", group: "Front construction", help: "Adds cut width to each front pleat. It does not add waist ease.", appliesToStarterEntryId: TROUSER_PLEATED_FRONT_ENTRY_ID, preserveInvalidWhenRestored: true, defaultValue: 4, min: 2, max: 8, step: 0.5 },
  { id: "frontPleatOffsetCm", label: "Front pleat position", unit: "cm", group: "Front construction", help: "Moves each pleat out from center front.", appliesToStarterEntryId: TROUSER_PLEATED_FRONT_ENTRY_ID, preserveInvalidWhenRestored: true, defaultValue: 6, min: 4, max: 12, step: 0.5 },
  { id: "frontPleatStitchDepthCm", label: "Front pleat stitch-down depth", unit: "cm", group: "Front construction", help: "Sets how far down from the waist the pleat is stitched.", appliesToStarterEntryId: TROUSER_PLEATED_FRONT_ENTRY_ID, preserveInvalidWhenRestored: true, defaultValue: 8, min: 4, max: 16, step: 0.5 },
  { id: "waistGatherRatio", label: "Digital waist opening ratio", unit: "×", group: "Elastic casing", help: "Sets the waist width before gathering, as a multiple of the finished waist. It is not an elastic length.", appliesToStarterEntryId: TROUSER_ELASTIC_PULLON_ENTRY_ID, preserveInvalidWhenRestored: true, defaultValue: 1.25, min: 1, max: 1.8, step: 0.05 },
  { id: "casingDepthCm", label: "Digital casing depth", unit: "cm", group: "Elastic casing", help: "Sets the fold-down casing depth. Check your elastic fits it.", appliesToStarterEntryId: TROUSER_ELASTIC_PULLON_ENTRY_ID, preserveInvalidWhenRestored: true, defaultValue: 4, min: 2, max: 8, step: 0.5 },
  { id: "cargoPocketWidthCm", label: "Cargo pocket finished width", unit: "cm", group: "Cargo pocket", help: "Sets the finished cargo pocket width.", appliesToStarterEntryId: TROUSER_CARGO_ENTRY_ID, preserveInvalidWhenRestored: true, defaultValue: 18, min: 12, max: 24, step: 0.5 },
  { id: "cargoPocketHeightCm", label: "Cargo pocket body height", unit: "cm", group: "Cargo pocket", help: "Sets the cargo pocket height.", appliesToStarterEntryId: TROUSER_CARGO_ENTRY_ID, preserveInvalidWhenRestored: true, defaultValue: 20, min: 14, max: 26, step: 0.5 },
  { id: "cargoPleatIntakeCm", label: "Cargo pocket box-pleat intake", unit: "cm", group: "Cargo pocket", help: "Sets the fabric folded into the center pleat.", appliesToStarterEntryId: TROUSER_CARGO_ENTRY_ID, preserveInvalidWhenRestored: true, defaultValue: 4, min: 0, max: 8, step: 0.5 },
  { id: "cargoFlapDepthCm", label: "Cargo pocket flap depth", unit: "cm", group: "Cargo pocket", help: "Sets the depth of the pocket flap.", appliesToStarterEntryId: TROUSER_CARGO_ENTRY_ID, preserveInvalidWhenRestored: true, defaultValue: 5, min: 3, max: 9, step: 0.5 },
  { id: "cargoPocketVerticalOffsetCm", label: "Cargo pocket vertical offset", unit: "cm", group: "Cargo pocket", help: "Moves both cargo pockets up or down from mid-thigh.", appliesToStarterEntryId: TROUSER_CARGO_ENTRY_ID, preserveInvalidWhenRestored: true, defaultValue: 0, min: -6, max: 6, step: 0.5 },
];

/** Options available to the shared Trouser recipe; profile-only controls enter
 * through the selected starter identity in the app. */
export const TROUSER_SHARED_OPTION_DEFINITIONS = TROUSER_OPTION_DEFINITIONS.filter(
  (definition) => definition.appliesToStarterEntryId === undefined,
);

export const DEFAULT_TROUSER_OPTIONS: TrouserOptions = Object.fromEntries(
  TROUSER_SHARED_OPTION_DEFINITIONS.map((definition) => [definition.id, definition.defaultValue])
) as unknown as TrouserOptions;

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Preserve finite work-in-progress option values verbatim. Range guidance is
 * deliberately separate so an invalid combination remains visible. */
export function resolveTrouserOptions(values: Partial<TrouserOptions> = {}): TrouserOptions {
  const options = Object.fromEntries(TROUSER_SHARED_OPTION_DEFINITIONS.map((definition) => [
    definition.id,
    finiteOr(values[definition.id as keyof TrouserOptions], definition.defaultValue),
  ])) as unknown as TrouserOptions;
  if (values[TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY] === 1) {
    return {
      ...options,
      barrelBowCm: values.barrelBowCm === undefined ? TROUSER_BARREL_BOW_OPTION.defaultValue : values.barrelBowCm,
      [TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY]: 1,
    };
  }
  if (values[TROUSER_TAPERED_PROFILE_ROUTE_KEY] === 1) {
    return { ...options, [TROUSER_TAPERED_PROFILE_ROUTE_KEY]: 1 };
  }
  if (values[TROUSER_BOOTCUT_PROFILE_ROUTE_KEY] === 1) {
    return { ...options, [TROUSER_BOOTCUT_PROFILE_ROUTE_KEY]: 1 };
  }
  if (values[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY] === 1) {
    return {
      ...options,
      frontPleatIntakeCm: finiteOr(values.frontPleatIntakeCm, 4),
      frontPleatOffsetCm: finiteOr(values.frontPleatOffsetCm, 6),
      frontPleatStitchDepthCm: finiteOr(values.frontPleatStitchDepthCm, 8),
      [TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY]: 1,
    };
  }
  if (values[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY] === 1) {
    return {
      ...options,
      waistbandDepth: 0,
      waistGatherRatio: finiteOr(values.waistGatherRatio, 1.25),
      casingDepthCm: finiteOr(values.casingDepthCm, 4),
      [TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY]: 1,
    };
  }
  if (values[TROUSER_CARGO_PROFILE_ROUTE_KEY] === 1) {
    return {
      ...options,
      cargoPocketWidthCm: finiteOr(values.cargoPocketWidthCm, 18),
      cargoPocketHeightCm: finiteOr(values.cargoPocketHeightCm, 20),
      cargoPleatIntakeCm: finiteOr(values.cargoPleatIntakeCm, 4),
      cargoFlapDepthCm: finiteOr(values.cargoFlapDepthCm, 5),
      cargoPocketVerticalOffsetCm: finiteOr(values.cargoPocketVerticalOffsetCm, 0),
      [TROUSER_CARGO_PROFILE_ROUTE_KEY]: 1,
    };
  }
  return options;
}
