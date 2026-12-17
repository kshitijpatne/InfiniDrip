import { Measurements } from "./measurements";
import { GarmentOption } from "./options";

/**
 * Slice 86's stable construction contract for the first woven shirt.
 *
 * Body measurements describe the person. Recipe options describe the chosen
 * construction. Keeping those namespaces separate means changing a placket
 * or collar cannot unexpectedly alter the person's measurement set.
 */
export const WOVEN_SHIRT_FIELDS = [
  "neck", "chest", "shoulderWidth", "bicep", "length", "armholeDepth",
  "sleeveLength", "waist", "hip", "hipDepth", "ease",
] as const satisfies readonly (keyof Measurements)[];

export const WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID = "woven-shirt-camp-collar-digital-v1";
export const WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID = "woven-shirt-band-collar-digital-v1";
export const WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID = "woven-shirt-darted-blouse-digital-v1";

export interface WovenShirtOptions {
  /** Added to the measured neck circumference before quartering the neckline. */
  readonly neckEase: number;
  /** Number of evenly spaced buttons on the front placket; collar closure is profile-specific. */
  readonly buttonCount: number;
  /** Finished centre-to-centre distance between adjacent front buttons. */
  readonly buttonSpacing: number;
  /** Finished distance from cut centre front to the front closure line. */
  readonly frontOverlap: number;
  readonly placketWidth: number;
  /** Finished stand depth from neckline seam to collar-fold edge. */
  readonly standHeight: number;
  /** Finished collar leaf depth from stand seam to collar point. */
  readonly collarLeafDepth: number;
  /** W06-only modeled depth from the neckline seam to the camp-collar edge. */
  readonly campCollarDepth?: number;
  /** W07-only finished digital height for its two-layer band-only collar. */
  readonly bandCollarHeight?: number;
  readonly yokeDepth: number;
  readonly pocketWidth: number;
  readonly pocketHeight: number;
  readonly sleeveBandDepth: number;
  readonly sideVentDepth: number;
  readonly hemTurn: number;
  /** Moves the W03 shoulder endpoint outward from the measured shoulder point. */
  readonly shoulderExtension: number;
  /** Lowers the W03 shoulder endpoint from the measured shoulder line. */
  readonly shoulderDrop: number;
  /** Blends W04 torso width stations toward the widest body-girth station. */
  readonly boxySideProfile: number;
  /** W08-only side bust dart controls; values are software geometry choices. */
  readonly bustDartIntakeCm?: number;
  readonly bustDartTargetAcrossFrontPercent?: number;
  readonly bustDartTargetFromUnderarmToHemPercent?: number;
}

/** Recipe controls exposed in the first woven-shirt UI. Ranges are advisory
 * guardrails, not a permission to clamp live input. */
type WovenShirtOptionDefinition = GarmentOption & { readonly unit: string };

export const WOVEN_SHIRT_OPTION_DEFINITIONS: readonly WovenShirtOptionDefinition[] = [
  { id: "neckEase", label: "Neck ease", unit: "cm", group: "Neck & collar", help: "Opens or closes the neckline around the neck.", defaultValue: 1, min: 0, max: 3, step: 0.5 },
  { id: "buttonCount", label: "Front placket buttons", unit: "buttons", group: "Front closure", help: "Choose 6 or 7 placket buttons. One more goes on the collar stand.", defaultValue: 7, min: 6, max: 7, step: 1 },
  { id: "buttonSpacing", label: "Front button spacing", unit: "cm", group: "Front closure", help: "Sets the distance between front buttons.", defaultValue: 8, min: 6, max: 9, step: 0.5 },
  { id: "frontOverlap", label: "Front overlap", unit: "cm", group: "Front closure", help: "Sets how far the two fronts overlap. Keep it within the placket width.", defaultValue: 1.5, min: 1, max: 3, step: 0.5 },
  { id: "placketWidth", label: "Finished placket width", unit: "cm", group: "Front closure", help: "Sets the width of the button band you see.", defaultValue: 3, min: 2, max: 4, step: 0.5 },
  { id: "standHeight", label: "Finished stand height", unit: "cm", group: "Neck & collar", help: "Sets the height of the collar stand.", defaultValue: 2.5, min: 1.5, max: 3.5, step: 0.5, excludedForStarterEntryIds: [WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID, WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID] },
  { id: "collarLeafDepth", label: "Finished collar leaf depth", unit: "cm", group: "Neck & collar", help: "Sets how deep the pointed collar is.", defaultValue: 6, min: 4, max: 8, step: 0.5, excludedForStarterEntryIds: [WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID, WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID] },
  { id: "campCollarDepth", label: "Camp-collar depth", unit: "cm", group: "Neck & collar", help: "Sets the depth from the neck seam to the collar edge.", defaultValue: 6, min: 4, max: 8, step: 0.5, appliesToStarterEntryId: WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID, preserveInvalidWhenRestored: true },
  { id: "bandCollarHeight", label: "Finished collar-band height", unit: "cm", group: "Neck & collar", help: "Sets the finished height of the collar band.", defaultValue: 2.5, min: 1.5, max: 3.5, step: 0.5, appliesToStarterEntryId: WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID, preserveInvalidWhenRestored: true },
  { id: "yokeDepth", label: "Back yoke depth", unit: "cm", group: "Back yoke", help: "Moves the back yoke seam, between the shoulder and the underarm.", defaultValue: 10, min: 7, max: 15, step: 0.5 },
  { id: "pocketWidth", label: "Patch pocket width", unit: "cm", group: "Pocket", help: "Sets the patch pocket width.", defaultValue: 12, min: 9, max: 16, step: 0.5 },
  { id: "pocketHeight", label: "Patch pocket height", unit: "cm", group: "Pocket", help: "Sets the patch pocket height.", defaultValue: 13, min: 10, max: 18, step: 0.5 },
  { id: "sleeveBandDepth", label: "Finished sleeve band depth", unit: "cm", group: "Sleeve & hem", help: "Sets the folded depth of the sleeve band.", defaultValue: 3, min: 2, max: 5, step: 0.5 },
  { id: "sideVentDepth", label: "Side vent depth", unit: "cm", group: "Sleeve & hem", help: "Sets how far the side seam stays open. Use 0 to close it.", defaultValue: 3, min: 0, max: 8, step: 0.5 },
  { id: "hemTurn", label: "Hem turn", unit: "cm", group: "Sleeve & hem", help: "Sets how much the hem turns under.", defaultValue: 1, min: 0.7, max: 2, step: 0.1 },
  { id: "shoulderExtension", label: "Shoulder extension", unit: "cm", group: "Shoulder & armhole", help: "Moves each shoulder point outward.", defaultValue: 4, min: 2, max: 8, step: 0.5, appliesToStyle: "Oversized loose-drop woven shirt", preserveInvalidWhenRestored: true },
  { id: "shoulderDrop", label: "Shoulder drop", unit: "cm", group: "Shoulder & armhole", help: "Lowers each shoulder point.", defaultValue: 3, min: 1, max: 4, step: 0.5, appliesToStyle: "Oversized loose-drop woven shirt", preserveInvalidWhenRestored: true },
  { id: "boxySideProfile", label: "Boxy side profile", unit: "%", group: "Body profile", help: "Straightens the sides toward the widest point. 0% follows your measurements.", defaultValue: 100, min: 0, max: 100, step: 10, appliesToStyle: "Cropped boxy woven shirt", preserveInvalidWhenRestored: true },
  { id: "bustDartIntakeCm", label: "Bust-dart intake", unit: "cm", group: "Bust dart", help: "Sets how much fabric the side bust dart takes up.", defaultValue: 4, min: 0.5, max: 8, step: 0.5, appliesToStarterEntryId: WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID, preserveInvalidWhenRestored: true },
  { id: "bustDartTargetAcrossFrontPercent", label: "Dart target across front", unit: "%", group: "Bust dart", help: "Moves the dart point across the front.", defaultValue: 55, min: 20, max: 80, step: 1, appliesToStarterEntryId: WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID, preserveInvalidWhenRestored: true },
  { id: "bustDartTargetFromUnderarmToHemPercent", label: "Dart target from underarm to hem", unit: "%", group: "Bust dart", help: "Moves the dart point between the underarm and the hem.", defaultValue: 28, min: 20, max: 80, step: 1, appliesToStarterEntryId: WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID, preserveInvalidWhenRestored: true },
];

export function hasWovenShirtDartProfile(values: Partial<WovenShirtOptions>): boolean {
  return ["bustDartIntakeCm", "bustDartTargetAcrossFrontPercent", "bustDartTargetFromUnderarmToHemPercent"]
    .some((id) => Object.prototype.hasOwnProperty.call(values, id));
}

type SharedWovenShirtOptions = Omit<WovenShirtOptions, "shoulderExtension" | "shoulderDrop" | "boxySideProfile">;

export const DEFAULT_WOVEN_SHIRT_OPTIONS: SharedWovenShirtOptions = Object.fromEntries(
  WOVEN_SHIRT_OPTION_DEFINITIONS
    .filter((definition) => definition.appliesToStyle === undefined && definition.appliesToStarterEntryId === undefined)
    .map((definition) => [definition.id, definition.defaultValue])
) as unknown as SharedWovenShirtOptions;

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Preserve finite live values verbatim; the future shirt guidance owns range
 * and combination warnings so a user can see and fix an invalid design. */
export function resolveWovenShirtOptions(values: Partial<WovenShirtOptions> = {}): WovenShirtOptions {
  const hasDartProfile = hasWovenShirtDartProfile(values);
  return Object.fromEntries(WOVEN_SHIRT_OPTION_DEFINITIONS
    .filter((definition) => definition.appliesToStarterEntryId === undefined
      || (definition.appliesToStarterEntryId === WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID
        ? hasDartProfile
        : Object.prototype.hasOwnProperty.call(values, definition.id)))
    .map((definition) => [
    definition.id,
    finiteOr(values[definition.id as keyof WovenShirtOptions], definition.appliesToStyle === undefined ? definition.defaultValue : 0),
  ])) as unknown as WovenShirtOptions;
}

export interface WovenShirtPhysicalRole {
  readonly id: string;
  readonly label: string;
  readonly quantity: number;
  readonly onFold: boolean;
}

/** Physical quantities are explicit now so BOM, nesting and export cannot
 * later collapse a layer into an ambiguous "cut two" note. Totals 16. */
export const WOVEN_SHIRT_PHYSICAL_ROLES: readonly WovenShirtPhysicalRole[] = [
  { id: "front", label: "Front", quantity: 2, onFold: false },
  { id: "back", label: "Back lower", quantity: 1, onFold: true },
  { id: "yoke", label: "Back yoke", quantity: 2, onFold: true },
  { id: "sleeve", label: "Short sleeve", quantity: 2, onFold: false },
  { id: "sleeveBand", label: "Folded sleeve band", quantity: 2, onFold: false },
  { id: "buttonPlacket", label: "Button placket", quantity: 1, onFold: false },
  { id: "buttonholePlacket", label: "Buttonhole placket", quantity: 1, onFold: false },
  { id: "upperCollar", label: "Upper collar", quantity: 1, onFold: true },
  { id: "underCollar", label: "Under collar", quantity: 1, onFold: true },
  { id: "outerStand", label: "Outer collar stand", quantity: 1, onFold: true },
  { id: "innerStand", label: "Inner collar stand", quantity: 1, onFold: true },
  { id: "pocket", label: "Patch pocket", quantity: 1, onFold: false },
];

export const WOVEN_SHIRT_STAND_BUTTON = "one additional button on the collar stand" as const;
