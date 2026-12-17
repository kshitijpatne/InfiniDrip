// The Classic Tee front logo: what the saved record means in a maker's numbers.
//
// A logo is placed from the centre-front neck seam point. `downCm` is the drop
// to the top of the visible mark and `acrossCm` the distance from centre front
// to the middle of the mark (+ = wearer's left). `widthCm`/`heightCm` are the
// printed size of the VISIBLE MARK, not of the file canvas.
//
// New records carry one additive `anchor` key. Records without it are read
// through the frozen v8 conversion (tee-v8-frame) and are never rewritten
// unless the user edits them.

import { placementError, type ArtworkPlacement } from "./placement";
import type { V8TeeFrame } from "./tee-v8-frame";

export const ANCHOR_VERSION = 1;
export const TEE_LANDMARK = "classic-tee.front.cf-neck-seam";
/** The whole file stands in for the mark until the image has been measured. */
export const UNMEASURED = "unmeasured";

/** The visible mark inside the file, in the file's own units. */
export interface InkBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly unitsW: number;
  readonly unitsH: number;
  readonly method: string;
}

export interface LogoPlacement {
  readonly widthCm: number;
  readonly heightCm: number;
  readonly downCm: number;
  readonly acrossCm: number;
  /** About the middle of the file. Only older saves carry a rotation. */
  readonly rotationDeg: number;
  readonly ink: InkBox;
}

export interface Pt { readonly x: number; readonly y: number }

const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseInk(value: unknown): InkBox | null {
  if (!isRecord(value) || typeof value.method !== "string") return null;
  const { x, y, w, h, unitsW, unitsH, method } = value as unknown as InkBox;
  if (![x, y, w, h, unitsW, unitsH].every(finite) || w <= 0 || h <= 0 || unitsW <= 0 || unitsH <= 0) return null;
  return { x, y, w, h, unitsW, unitsH, method };
}

/** The anchored numbers, or null when the key is not a v1 anchor we understand. */
function parseAnchor(value: unknown, rotationDeg: number): LogoPlacement | null {
  if (!isRecord(value) || value.v !== ANCHOR_VERSION || value.landmark !== TEE_LANDMARK) return null;
  const { downCm, acrossCm, markWidthCm, markHeightCm } = value;
  const ink = parseInk(value.ink);
  if (!ink || !finite(downCm) || !finite(acrossCm) || !finite(markWidthCm) || !finite(markHeightCm)
    || markWidthCm <= 0 || markHeightCm <= 0) return null;
  return { widthCm: markWidthCm, heightCm: markHeightCm, downCm, acrossCm, rotationDeg, ink };
}

/** `logo`: drawn and editable. `kept`: another piece, listed only. `unreadable`:
 * a front entry that cannot be understood; it is never repaired. */
export type FrontRecordKind = "logo" | "kept" | "unreadable";

export function frontRecordKind(item: unknown): FrontRecordKind {
  if (!isRecord(item)) return "unreadable";
  if (item.pieceRole !== "front") return typeof item.pieceRole === "string" ? "kept" : "unreadable";
  if (placementError(item) !== null) return "unreadable";
  return item.anchor === undefined || parseAnchor(item.anchor, 0) !== null ? "logo" : "unreadable";
}

/** The whole file as the mark: used before the image is measured. */
export function unmeasuredInk(record: ArtworkPlacement): InkBox {
  const unitsW = record.sourcePxWidth ?? record.widthCm;
  const unitsH = record.sourcePxHeight ?? record.heightCm;
  return { x: 0, y: 0, w: unitsW, h: unitsH, unitsW, unitsH, method: UNMEASURED };
}

/** The printed file rectangle that puts the visible mark on its numbers,
 * as an unrotated box relative to the centre-front neck point. */
export function fileBox(p: LogoPlacement): { left: number; top: number; width: number; height: number } {
  const kx = p.widthCm / p.ink.w;
  const ky = p.heightCm / p.ink.h;
  return {
    left: p.acrossCm - p.widthCm / 2 - p.ink.x * kx,
    top: p.downCm - p.ink.y * ky,
    width: p.ink.unitsW * kx,
    height: p.ink.unitsH * ky,
  };
}

/** Put a measured ink box inside the same printed file rectangle. */
function fromFileBox(
  box: { left: number; top: number; width: number; height: number }, rotationDeg: number, ink: InkBox,
): LogoPlacement {
  const kx = box.width / ink.unitsW;
  const ky = box.height / ink.unitsH;
  return {
    widthCm: round6(ink.w * kx),
    heightCm: round6(ink.h * ky),
    downCm: round6(box.top + ink.y * ky),
    acrossCm: round6(box.left + (ink.x + ink.w / 2) * kx),
    rotationDeg,
    ink,
  };
}

/** A saved record in maker's numbers. `legacy` supplies the frozen v8 frame at
 * the record's saved body; `measured` is the image's ink once known. */
export function readPlacement(record: ArtworkPlacement, legacy: V8TeeFrame, measured: InkBox | null): LogoPlacement {
  const anchored = (record as unknown as { anchor?: unknown }).anchor === undefined ? null
    : parseAnchor((record as unknown as { anchor: unknown }).anchor, record.transform.rotationDeg);
  if (anchored) {
    return anchored.ink.method === UNMEASURED && measured
      ? fromFileBox(fileBox(anchored), anchored.rotationDeg, measured) : anchored;
  }
  const width = record.widthCm * record.transform.scale;
  const height = record.heightCm * record.transform.scale;
  return fromFileBox({
    left: legacy.centreX + record.transform.dx - width / 2,
    top: legacy.centreY + record.transform.dy - height / 2 - legacy.neckY,
    width,
    height,
  }, record.transform.rotationDeg, measured ?? unmeasuredInk(record));
}

/** A plain name for a logo. An id this app made up is never shown; a name the
 * person typed in an earlier version is kept. */
export function logoName(id: string, position: number, total: number): string {
  return /^logo-\d+$/.test(id) ? (total > 1 ? `Logo ${position}` : "Logo") : id;
}

/** The maker's sentences for the anchored Tee logos in a saved design. Records
 * without an anchor (older saves) add nothing. */
export function anchoredLogoLines(
  surface: Readonly<Record<string, { readonly placements: readonly unknown[] }>>,
): string[] {
  return Object.entries(surface).filter(([key]) => key.startsWith("tee/")).flatMap(([key, set]) => {
    const logos = set.placements.filter((item) => frontRecordKind(item) === "logo");
    return logos.flatMap((item, index) => {
      const record = item as ArtworkPlacement & { readonly anchor?: unknown };
      const placement = record.anchor === undefined ? null : parseAnchor(record.anchor, record.transform.rotationDeg);
      const name = logoName(record.id, index + 1, logos.length);
      return placement ? [`Tee front, ${name} (${key.slice(4)}): ${placementWords(placement)}; sizes are the visible mark.`] : [];
    });
  });
}

/** The saved record for a placement: v8 fields older readers still use, plus
 * the anchor. Identity, kind, stacking and asset fields are kept from `base`. */
export function writeRecord(
  base: ArtworkPlacement, p: LogoPlacement, live: { readonly centreX: number; readonly centreY: number; readonly neckY: number },
): ArtworkPlacement {
  const box = fileBox(p);
  const ink = p.ink;
  return {
    ...base,
    widthCm: round6(box.width),
    heightCm: round6(box.height),
    transform: {
      ...base.transform,
      dx: round6(box.left + box.width / 2 - live.centreX),
      dy: round6(live.neckY + box.top + box.height / 2 - live.centreY),
      scale: 1,
      rotationDeg: p.rotationDeg,
    },
    anchor: {
      v: ANCHOR_VERSION,
      landmark: TEE_LANDMARK,
      downCm: round6(p.downCm),
      acrossCm: round6(p.acrossCm),
      markWidthCm: round6(p.widthCm),
      markHeightCm: round6(p.heightCm),
      ink: { x: ink.x, y: ink.y, w: ink.w, h: ink.h, unitsW: ink.unitsW, unitsH: ink.unitsH, method: ink.method },
    },
  } as ArtworkPlacement;
}

/** The four corners of the visible mark, relative to the neck point. A rotation
 * turns the mark about the middle of the file, exactly as the file is drawn. */
export function markCorners(p: LogoPlacement): Pt[] {
  const left = p.acrossCm - p.widthCm / 2;
  const corners = [
    { x: left, y: p.downCm }, { x: left + p.widthCm, y: p.downCm },
    { x: left + p.widthCm, y: p.downCm + p.heightCm }, { x: left, y: p.downCm + p.heightCm },
  ];
  if (p.rotationDeg % 360 === 0) return corners;
  const box = fileBox(p);
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const angle = (p.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return corners.map(({ x, y }) => ({
    x: round6(cx + (x - cx) * cos - (y - cy) * sin),
    y: round6(cy + (x - cx) * sin + (y - cy) * cos),
  }));
}

/** What a maker measures: the highest point of the mark and its middle. */
export function makerNumbers(p: LogoPlacement): { downCm: number; acrossCm: number } {
  const corners = markCorners(p);
  const xs = corners.map((c) => c.x);
  return { downCm: Math.min(...corners.map((c) => c.y)), acrossCm: (Math.min(...xs) + Math.max(...xs)) / 2 };
}

export const cm1 = (value: number): string => (Math.abs(value) < 0.05 ? 0 : value).toFixed(1);
export const inches = (value: number): string => (value / 2.54).toFixed(2);

export function acrossWords(acrossCm: number): string {
  if (Math.abs(acrossCm) < 0.05) return "centred on centre front";
  return `${cm1(Math.abs(acrossCm))} cm toward the wearer's ${acrossCm > 0 ? "left" : "right"}`;
}

/** The one sentence every surface uses for a logo's numbers. */
export function placementWords(p: LogoPlacement): string {
  const at = makerNumbers(p);
  return `${cm1(p.widthCm)} × ${cm1(p.heightCm)} cm, ${cm1(at.downCm)} cm below the neck seam, ${acrossWords(at.acrossCm)}`;
}
