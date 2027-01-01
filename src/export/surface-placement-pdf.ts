// Where the artwork goes on every garment but the Tee: one page per pattern piece that carries artwork, the piece
// drawn as cut (and its sewing line), each picture at its true printed size and pose, with the numbers a maker
// needs beside it — printed size, where the centre sits from the centre of the piece's cut box, and whether the
// real shape has room for it at the seams and hem.
//
// The file is pure ASCII (image data is ASCII85), so it travels through the same text download path as the other
// PDF files. A piece too big for a true-size sheet is shown at a stated reduction, pictures included.

import { pdfAscii, wrapHelvetica } from "./pdf-text";
import { A3, A3_WIDE, A4, assemble, imageObject, line, path, picture, points, text, type Sheet } from "./placement-pdf";
import { PDF_IMAGE_MASK, type PdfImagePair } from "./pdf";
import type { PlacementImage } from "./placement-pdf";
import { artworkCorners } from "../surface/transform";
import { rotatePoint } from "../geometry/rotate";
import type { Point } from "../geometry/point";

export interface SurfacePlacementMark {
  readonly id: string;
  readonly fileName: string;
  /** Printed size of the picture's canvas, after scale, in cm. */
  readonly widthCm: number;
  readonly heightCm: number;
  /** Centre of the mark in the piece's own plane, and its turn (degrees clockwise). */
  readonly cx: number;
  readonly cy: number;
  readonly rotationDeg: number;
  /** The saved offsets from the centre of the piece's cut box. */
  readonly dx: number;
  readonly dy: number;
  /** The picture, or null when it could not be read: the page then draws the frame only and says so. */
  readonly image: PlacementImage | null;
  /** The visible ink inside the picture's box, when it is smaller: shares of the box (x, y from its top left, w, h),
   *  its printed size, and where its centre sits from the piece's cut-box centre. What prints is what is judged. */
  readonly visible?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number;
    readonly widthCm: number; readonly heightCm: number; readonly dx: number; readonly dy: number };
  /** Why the piece has no room for the mark, in words; empty when it fits. */
  readonly problem: string;
  /** The entry names a picture file, so a missing picture is worth saying. */
  readonly expectsPicture?: boolean;
}

export interface SurfacePlacementPiece {
  readonly role: string;
  readonly name: string;
  readonly cut: readonly Point[];
  readonly sew: readonly Point[];
  readonly marks: readonly SurfacePlacementMark[];
}

export interface SurfacePlacementReference {
  readonly garment: string;
  readonly sizeLabel: string;
  readonly pieces: readonly SurfacePlacementPiece[];
  /** Artwork this size cannot place (its piece is not drawn at this size, say), each in a sentence. Never dropped silently. */
  readonly notes?: readonly string[];
}

const MARGIN = 2;
const TOP = 3.6;
/** Room under the drawing for the readout rows. */
const ROWS = 7.5;
const tenth = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);
const side = (value: number, plus: string, minus: string): string =>
  Math.abs(value) < 0.05 ? "" : `${tenth(Math.abs(value))} cm ${value > 0 ? plus : minus}`;

/** The smallest listed sheet that takes the piece at true size, else the largest with the scale that fits. A fixed
 *  sheet (the pages inside a tech pack) is used as it is, with the reduction that fits the piece on it. */
function sheetFor(width: number, height: number, fixed?: Sheet): { sheet: Sheet; scale: number } {
  if (fixed) {
    return { sheet: fixed, scale: Math.min(1, (fixed.width - 2 * MARGIN) / width, (fixed.height - TOP - ROWS) / height) };
  }
  const fits = (sheet: Sheet): boolean => width <= sheet.width - 2 * MARGIN && height <= sheet.height - TOP - ROWS;
  const exact = [A4, A3, A3_WIDE].find(fits);
  if (exact) return { sheet: exact, scale: 1 };
  const sheet = A3;
  return { sheet, scale: Math.min((sheet.width - 2 * MARGIN) / width, (sheet.height - TOP - ROWS) / height) };
}

function piecePage(data: SurfacePlacementReference, piece: SurfacePlacementPiece, imageOf: (mark: SurfacePlacementMark) => number | null,
  fixed?: Sheet): { stream: string; sheet: Sheet } {
  const xs = piece.cut.map((p) => p.x);
  const ys = piece.cut.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const width = Math.max(...xs) - minX;
  const height = Math.max(...ys) - minY;
  const { sheet, scale } = sheetFor(width, height, fixed);
  const left = (sheet.width - width * scale) / 2;
  const on = (p: Point): Point => ({ x: left + (p.x - minX) * scale, y: TOP + (p.y - minY) * scale });
  const ops = [
    "0 0 0 RG 0 0 0 rg",
    text(MARGIN, 1.7, 15, `Artwork placement: ${piece.name}`, sheet),
    text(MARGIN, 2.4, 9, `${data.garment}, size ${data.sizeLabel}. Pattern piece "${piece.role}". `
      + (scale === 1 ? "Drawn at true size: print at 100 % (not fit to page)."
        : `Drawn at 1:${(1 / scale).toFixed(2)}: pictures and sizes are reduced together; the centimetres below are the real ones.`), sheet),
    "0.8 w",
    path(piece.cut.map(on), sheet, true),
    "q [3 2] 0 d 0.4 w",
    path(piece.sew.map(on), sheet, true),
    "Q",
  ];
  piece.marks.forEach((mark) => {
    const centre = on({ x: mark.cx, y: mark.cy });
    const w = mark.widthCm * scale;
    const h = mark.heightCm * scale;
    const image = imageOf(mark);
    if (image !== null) ops.push(picture(`Im${image}`, centre.x - w / 2, centre.y - h / 2, w, h, mark.rotationDeg, sheet));
    const corners = artworkCorners(mark.widthCm * scale, mark.heightCm * scale, { dx: centre.x, dy: centre.y, scale: 1, rotationDeg: mark.rotationDeg });
    // With measured ink the solid frame is the visible mark and the whole picture box is drawn dashed behind it.
    const v = mark.visible;
    const frame = v
      ? [[v.x, v.y], [v.x + v.w, v.y], [v.x + v.w, v.y + v.h], [v.x, v.y + v.h]].map(([u, t]) => {
        const turned = rotatePoint({ x: (u! - 0.5) * w, y: (t! - 0.5) * h }, { x: 0, y: 0 }, (mark.rotationDeg * Math.PI) / 180);
        return { x: turned.x + centre.x, y: turned.y + centre.y };
      })
      : corners;
    if (v) ops.push("q [2 2] 0 d 0.3 w 0.6 0.6 0.6 RG", path(corners, sheet, true), "Q");
    ops.push(mark.problem === "" ? "0.6 w 0.13 0.52 0.52 RG" : "0.6 w 0.7 0.35 0 RG", path(frame, sheet, true),
      line(centre.x - 0.3, centre.y, centre.x + 0.3, centre.y, sheet), line(centre.x, centre.y - 0.3, centre.x, centre.y + 0.3, sheet), "0 0 0 RG");
  });
  let y = TOP + height * scale + 1.4;
  for (const mark of piece.marks) {
    const v = mark.visible;
    const place = [side(v ? v.dx : mark.dx, "right", "left"), side(v ? v.dy : mark.dy, "down", "up")].filter(Boolean).join(", ");
    const rows: [string, string][] = [
      [`Artwork "${mark.id}"`, mark.fileName],
      ["Printed size", v
        ? `Visible mark ${tenth(v.widthCm)} x ${tenth(v.heightCm)} cm (the picture's box is ${tenth(mark.widthCm)} x ${tenth(mark.heightCm)} cm; its empty margin prints nothing)`
        : `${tenth(mark.widthCm)} x ${tenth(mark.heightCm)} cm (the picture's whole box)`],
      ["Centre of the mark", place ? `${place} of the centre of the piece's cut box` : "At the centre of the piece's cut box"],
      ["Angle", mark.rotationDeg % 360 === 0 ? "Level" : `Rotated ${mark.rotationDeg} degrees clockwise`],
      ["Room on this piece", mark.problem === "" ? "Clear of the seams and the hem." : mark.problem],
      ...(mark.image === null && mark.expectsPicture === true ? [["Picture", "Not available when this file was made: only its frame is drawn."] as [string, string]] : []),
    ];
    for (const [label, value] of rows) {
      const lines = wrapHelvetica(value, 8.5, points(sheet.width - 7 - MARGIN));
      ops.push(text(MARGIN, y, 8.5, label, sheet), ...lines.map((part, i) => text(7, y + i * 0.38, 8.5, part, sheet)));
      y += lines.length * 0.38 + 0.15;
    }
    y += 0.25;
  }
  return { stream: ops.join("\n"), sheet };
}

/** Encode each distinct picture once (colour + alpha mask), in the order the pages first use it. */
async function encodePictures(pieces: readonly SurfacePlacementPiece[], known = new Map<PlacementImage, number>(),
  encoded: { rgb: string; mask: string }[] = [], maskRef = (k: number) => `${k}`):
  Promise<{ order: Map<PlacementImage, number>; encoded: { rgb: string; mask: string }[] }> {
  for (const piece of pieces) {
    for (const mark of piece.marks) {
      const picture = mark.image;
      if (picture === null || known.has(picture)) continue;
      const { width, height, rgba } = picture;
      const rgb = new Uint8Array(width * height * 3);
      const alpha = new Uint8Array(width * height);
      for (let i = 0; i < width * height; i++) {
        rgb[i * 3] = rgba[i * 4]!;
        rgb[i * 3 + 1] = rgba[i * 4 + 1]!;
        rgb[i * 3 + 2] = rgba[i * 4 + 2]!;
        alpha[i] = rgba[i * 4 + 3]!;
      }
      const k = known.size;
      encoded.push({
        rgb: await imageObject(width, height, rgb, "DeviceRGB", ` /SMask ${maskRef(k)} 0 R`),
        mask: await imageObject(width, height, alpha, "DeviceGray", ""),
      });
      known.set(picture, k);
    }
  }
  return { order: known, encoded };
}

/** One page per piece that carries artwork. Returns null when no piece does. */
export async function exportSurfacePlacementPdf(data: SurfacePlacementReference): Promise<string | null> {
  const pieces = data.pieces.filter((piece) => piece.marks.length > 0);
  if (pieces.length === 0) return null;
  // This file puts its pictures first: picture k is object 4 + 2k and its mask the next one.
  const { order, encoded } = await encodePictures(pieces, new Map(), [], (k) => `${4 + k * 2 + 1}`);
  const imageOf = (mark: SurfacePlacementMark): number | null => mark.image === null ? null : order.get(mark.image) ?? null;
  return assemble(pieces.map((piece) => piecePage({ ...data, garment: pdfAscii(data.garment) }, piece, imageOf)),
    encoded.flatMap((pair) => [pair.rgb, pair.mask]));
}

/** What a tech pack carries for artwork: the page streams and the pictures they draw (see assemblePdf). */
export interface PlacementPages {
  readonly streams: readonly string[];
  readonly images: readonly PdfImagePair[];
}

/**
 * The placement pages that go inside a tech pack: for each size, one page per piece that carries artwork (drawn at
 * the pack's page size, with the reduction stated), and a page of sentences for any artwork that size cannot place.
 * A picture shared by several sizes is embedded once. Null when nothing is placed at any size.
 */
export async function placementPagesForPack(refs: readonly SurfacePlacementReference[], page: Sheet): Promise<PlacementPages | null> {
  const all = refs.flatMap((ref) => ref.pieces.filter((piece) => piece.marks.length > 0));
  const noted = refs.filter((ref) => (ref.notes?.length ?? 0) > 0);
  if (all.length === 0 && noted.length === 0) return null;
  const { order, encoded } = await encodePictures(all, new Map(), [], () => PDF_IMAGE_MASK);
  const imageOf = (mark: SurfacePlacementMark): number | null => mark.image === null ? null : order.get(mark.image) ?? null;
  const streams: string[] = [];
  for (const ref of refs) {
    for (const piece of ref.pieces.filter((candidate) => candidate.marks.length > 0)) {
      streams.push(piecePage({ ...ref, garment: pdfAscii(ref.garment) }, piece, imageOf, page).stream);
    }
    if ((ref.notes?.length ?? 0) > 0) {
      const lines = [text(MARGIN, 1.7, 15, `Artwork not placed: ${ref.sizeLabel}`, page)];
      let y = 2.8;
      for (const note of ref.notes!) {
        for (const part of wrapHelvetica(note, 9, points(page.width - 2 * MARGIN))) { lines.push(text(MARGIN, y, 9, part, page)); y += 0.42; }
        y += 0.2;
      }
      streams.push(lines.join("\n"));
    }
  }
  return { streams, images: encoded };
}
