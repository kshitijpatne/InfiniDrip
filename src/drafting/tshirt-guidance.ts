// Guidance for the sleeved-top family (tee + fitted), owned by the recipe.
//
// These are the garment-SPECIFIC guidance checks the engine used to hard-code in
// guide(): the sleeve-cap↔armhole match, ease band, armhole depth, shoulder width.
// A skirt has no sleeve, so guide() must not name one itself. Moving them here (as
// `recipe.guidance`) is the guidance twin of Slice 35's recipe-owned sewability
// checks — the engine now calls `recipe.guidance(block, m)` and never reaches for a
// "sleeve".
//
// Lives in the drafting layer (with the recipe it belongs to) and imports the pure
// Note type from `../guidance/note`, which depends on nothing — so no cycle.

import { Block } from "./block";
import { Measurements } from "./measurements";
import { rolePiece } from "./block";
import { pieceEdge, edgeLength } from "./piece";
import { Note } from "../guidance/note";
import { signed } from "../guidance/wording";

/** R1, the underarm reaches the hem. The one place this comparison is made: the Tee and
 *  Tank guards, the Darted tee's dart check and the app's input refusal all read it, so no
 *  consumer can disagree about where the line falls. Non-finite values never trip it. */
export function armholeReachesLength(
  measurements: Pick<Measurements, "armholeDepth" | "length">,
): boolean {
  const { armholeDepth, length } = measurements;
  return Number.isFinite(armholeDepth) && Number.isFinite(length) && armholeDepth >= length;
}

/** Tee relationship guard: the same rule and wording as the tank's N06 guard
 *  (`tankN06ArmholeLengthNote`). An underarm drop that reaches the Length leaves
 *  no body below the armhole. The saved inputs stay intact so the pair can be
 *  corrected explicitly. */
export function teeArmholeLengthNote(
  measurements: Pick<Measurements, "armholeDepth" | "length">,
): Note | null {
  if (!armholeReachesLength(measurements)) return null;
  const { armholeDepth, length } = measurements;
  return {
    level: "warn",
    field: "armholeDepth",
    text: `The armhole is as deep as the whole top. Reduce Target underarm drop below ${length} cm or lengthen the tee; it is ${armholeDepth} cm now.`,
  };
}

/** The headline check: does the sleeve cap match the armhole it sews into?
 *  A matching cap needs no note. */
export function armholeMatch(block: Block, frontArmholeRole = "front"): Note | null {
  const armhole =
    edgeLength(pieceEdge(rolePiece(block, frontArmholeRole), "armhole")) +
    edgeLength(pieceEdge(rolePiece(block, "back"), "armhole"));
  const cap =
    edgeLength(pieceEdge(rolePiece(block, "sleeve"), "capLeft")) +
    edgeLength(pieceEdge(rolePiece(block, "sleeve"), "capRight"));
  const diff = cap - armhole; // positive = cap longer (normal easing)

  if (diff >= -1 && diff <= 4) return null;
  if (diff > 4) {
    return {
      level: "warn",
      field: "bicep",
      text: `The sleeve top (cap) is ${diff.toFixed(1)} cm longer than the armhole, too much to ease in when sewing. ` +
            `Reduce Bicep or increase Target underarm drop.`,
    };
  }
  return {
    level: "warn",
    field: "bicep",
    text: `The sleeve top (cap) is ${(-diff).toFixed(1)} cm shorter than the armhole, so the two edges will not sew ` +
          `together as drafted. Increase Bicep or reduce Target underarm drop.`,
  };
}

/** Tee variants whose finished chest is chest + Ease (or Classic chest ease when set)
 *  and whose sleeve is bicep + Ease ÷ 2 (`tshirt.ts`, `sleeve.ts`, `tshirt-raglan.ts`). */
const TEE_EASE_LABELS: ReadonlySet<string> = new Set(["tee", "raglan tee"]);

/** Ease field limit for the sleeved tops outside the Tee (the shared Ease control, `controls.ts`). */
export const SLEEVED_TOP_EASE_MAX_CM = 30;

/** A centimetre figure as typed: no trailing zeros, at most two decimals. */
const cmText = (value: number): string => String(Number(value.toFixed(2)));

/** The Tee's ease note: what the number does to the drafted chest (or, while Classic
 *  chest ease sets the chest, to the sleeve) and the value that clears it. */
function teeEaseText(
  ease: number, garmentLabel: string, low: number, high: number, chestEase?: number, exactChest = true,
): string {
  if (chestEase !== undefined) {
    const sleeve = ease / 2;
    const effect = ease < 0 ? `${cmText(-sleeve)} cm narrower than your bicep`
      : ease === 0 ? "exactly your bicep measurement"
        : ease < low ? `only ${cmText(sleeve)} cm wider than your bicep`
          : `${cmText(sleeve)} cm wider than your bicep`;
    const next = ease > high ? `For a closer sleeve, set Ease to ${high} cm or less.`
      : `For more room in the sleeve, set Ease to at least ${low} cm.`;
    return `Classic chest ease gives the chest ${cmText(chestEase)} cm of room. ` +
      `Ease still sets the sleeve: at ${signed(ease)} cm the sleeve is ${effect}. ${next}`;
  }
  const garment = `The ${garmentLabel}`;
  if (!exactChest) return easeTextWithoutFigure(ease, garment, low, high);
  if (ease > high) {
    return `${garment} is ${cmText(ease)} cm bigger than your chest, for a loose shape. ` +
      `For a closer shape, set Ease to ${high} cm or less.`;
  }
  const effect = ease < 0
    ? `${garment} is ${cmText(-ease)} cm smaller than your chest. The fabric has to stretch just to go around you.`
    : ease === 0 ? `${garment} is exactly your chest measurement, with no extra room.`
      : `${garment} is only ${cmText(ease)} cm bigger than your chest, so there is little room.`;
  return `${effect} For more room, set Ease to at least ${low} cm.`;
}

/** The same note where the drafted finished chest is not chest + Ease (the princess-seam
 *  fitted tee): no centimetre difference is claimed; the rule's threshold is kept (S1347 DZ-W3). */
function easeTextWithoutFigure(ease: number, garment: string, low: number, high: number): string {
  if (ease > high) return `${garment} is much bigger than your chest, for a loose shape. For a closer shape, set Ease to ${high} cm or less.`;
  const effect = ease < 0
    ? `${garment} is smaller than your chest. The fabric has to stretch just to go around you.`
    : ease === 0 ? `${garment} has no extra room at the chest.`
      : `${garment} has little room at the chest.`;
  return `${effect} For more room, set Ease to at least ${low} cm.`;
}

/** What the ease number does to this garment around the chest. A value from 5 to
 *  16 cm needs no note. `startWith` is the range this garment can actually use.
 *  When a separate chest ease sets the chest, Ease says nothing about its size. */
export function easeRange(
  m: Measurements,
  garmentLabel = "tee",
  { startWith = "5–16", chestEase, exactChest = true }: {
    readonly startWith?: string; readonly chestEase?: number;
    /** False where the drafted finished chest is not chest + Ease: no cm figure is printed. */
    readonly exactChest?: boolean;
  } = {},
): Note | null {
  const [low, high] = startWith.split("–").map(Number) as [number, number];
  // Classic chest ease exists only on the Tee variants.
  const ownChestEase = TEE_EASE_LABELS.has(garmentLabel) ? chestEase : undefined;
  if (m.ease < 5) {
    return { level: "warn", field: "ease", text: teeEaseText(m.ease, garmentLabel, low, high, ownChestEase, exactChest) };
  }
  if (m.ease > 16) {
    return { level: "info", field: "ease", text: teeEaseText(m.ease, garmentLabel, low, high, ownChestEase, exactChest) };
  }
  return null;
}

/** An armhole too shallow for the chest binds the arm. */
export function armholeDepthCheck(m: Measurements): Note | null {
  const minDepth = m.chest / 8;
  if (m.armholeDepth < minDepth) {
    return {
      level: "warn",
      field: "armholeDepth",
      text: `The underarm is only ${m.armholeDepth} cm down, which can bind the arm for this chest. ` +
            `Set Target underarm drop to at least ${(Math.ceil(minDepth * 10 - 1e-6) / 10).toFixed(1)} cm.`,
    };
  }
  return null;
}

/** The shoulder point should not sit outside the side seam. The bodice puts the
 *  shoulder point at x = Shoulder width ÷ 2 and the side seam at x = (Chest + chest
 *  ease) ÷ 4 (`bodice.ts`), where the chest ease is Classic chest ease when it is set
 *  and Ease otherwise (`tshirt.ts` teeBodice); the check reads that same value. Past
 *  the side seam the armhole has to run back inward to the underarm. The Tee names
 *  that limit and the values that clear it, naming the ease fix only where that field
 *  can hold it (Ease up to 30 cm, Classic chest ease up to 12 cm); other garments keep
 *  their wording. */
export const TEE_EASE_MAX_CM = 30;
export const TEE_CHEST_EASE_MAX_CM = 12;
/** Garments whose drafted front and back put the shoulder point at Shoulder width ÷ 2 and
 *  the side seam at (Chest + Ease) ÷ 4 (checked on a C100 fixture in the tests). */
const SHOULDER_AT_HALF_WIDTH: ReadonlySet<string> = new Set(["tee", "polo", "fitted tee"]);

export function shoulderCheck(
  m: Measurements, garmentLabel?: string, chestEase?: number,
  /** Where the front's side seam is, when it is not the front itself (the princess side piece). */
  frontPiece = "front",
): Note | null {
  const ease = chestEase ?? m.ease;
  const panel = (m.chest + ease) / 4;
  if (m.shoulderWidth / 2 > panel) {
    if (garmentLabel !== undefined && SHOULDER_AT_HALF_WIDTH.has(garmentLabel)) {
      const past = Number((m.shoulderWidth / 2 - panel).toFixed(1));
      const maxShoulder = Math.floor(((m.chest + ease) / 2) * 10 + 1e-9) / 10;
      const minEase = Math.ceil(2 * m.shoulderWidth - m.chest - 1e-9);
      const easeName = chestEase === undefined ? "Ease" : "Classic chest ease";
      const easeMax = chestEase === undefined
        ? garmentLabel === "tee" ? TEE_EASE_MAX_CM : SLEEVED_TOP_EASE_MAX_CM : TEE_CHEST_EASE_MAX_CM;
      const easeFix = minEase <= easeMax ? `, or ${easeName} to at least ${minEase} cm` : "";
      const where = frontPiece === "front" ? "On the front and back" : `On the ${frontPiece} and back`;
      return {
        level: "warn",
        field: "shoulderWidth",
        text: `${where}, the shoulder ends ${past} cm past the side seam, so the armhole has to turn back in. ` +
              `Set Shoulder width to ${maxShoulder} cm or less${easeFix}.`,
      };
    }
    // The tank's armhole starts at the strap, not at Shoulder width ÷ 2: no figure is claimed.
    return {
      level: "warn",
      field: "shoulderWidth",
      text: `Shoulder width is more than half the finished chest. ` +
            `Reduce Shoulder width or increase Ease.`,
    };
  }
  return null;
}

/** The garment-specific guidance for a sleeved top, in the order the panel shows
 *  them. Nulls (checks that pass silently) are dropped. */
export function sleevedTopGuidance(
  block: Block,
  m: Measurements,
  frontArmholeRole = "front",
  garmentLabel = "tee",
  chestEase?: number,
): Note[] {
  // The princess-seam front is two pieces whose underarm widths do not add to (Chest + Ease) ÷ 4.
  const princess = frontArmholeRole === "frontSide";
  const notes: (Note | null)[] = [
    armholeMatch(block, frontArmholeRole),
    easeRange(m, garmentLabel, { chestEase, exactChest: !princess }),
    armholeDepthCheck(m),
    shoulderCheck(m, garmentLabel, chestEase, princess ? "front side piece" : "front"),
  ];
  return notes.filter((n): n is Note => n !== null);
}
