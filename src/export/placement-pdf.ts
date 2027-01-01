// The production placement reference (D5): page 1 says where the logo goes on
// the Tee front, measured from the centre-front neck seam; page 2 draws the
// file at true size beside a 10 cm square.
//
// The file is pure ASCII (image data is ASCII85), so it travels through the
// same text download and freeze paths as the other PDF outputs. Page 2 uses
// real centimetres: paper accuracy still depends on printing at 100 %.

import { pdfAscii, wrapHelvetica } from "./pdf-text";
import { pdfString } from "./techpack";
import { CALIBRATION_CM, CALIBRATION_LABEL } from "./calibration";
import { acrossWords, cm1, fileBox, inches, makerNumbers, markCorners, type LogoPlacement, type Pt } from "../surface/tee-logo";

export interface PlacementImage {
  readonly width: number;
  readonly height: number;
  /** RGBA, row by row, top first. */
  readonly rgba: Uint8Array | Uint8ClampedArray;
}

export interface PlacementReference {
  readonly garment: string;
  readonly sizeLabel: string;
  /** The Tee front as a closed polygon, relative to the centre-front neck point. */
  readonly outline: readonly Pt[];
  readonly neckY: number;
  readonly logos: readonly {
    readonly placement: LogoPlacement;
    readonly image: PlacementImage;
    readonly fileName: string;
    readonly sha256: string;
    readonly vector: boolean;
  }[];
  readonly measurements: string;
  /** Artwork the file does not place (other pieces, unreadable entries). */
  readonly notPlaced: readonly string[];
  /** Plain sentences about sizes where this placement does not fit. */
  readonly sizeNotes: readonly string[];
}

const round = (value: number): number => Math.round(value * 10000) / 10000;
/** PDF user units: exactly 72 per inch. */
export const pt = (cm: number): number => (cm * 72) / 2.54;
export const points = (cm: number): number => round(pt(cm));

export interface Sheet { readonly width: number; readonly height: number }
export const A4: Sheet = { width: 21, height: 29.7 };
export const A3_WIDE: Sheet = { width: 42, height: 29.7 };
export const A3: Sheet = { width: 29.7, height: 42 };
/** Room above the file for the title and below it for the 10 cm square. */
const TOP = 3.8;
const BOTTOM = 12.4;

/** The smallest listed page that takes the whole file at true size. */
export function trueSizeSheet(widthCm: number, heightCm: number): Sheet | null {
  return [A4, A3_WIDE, A3].find((sheet) => widthCm <= sheet.width - 2 && heightCm <= sheet.height - TOP - BOTTOM) ?? null;
}

const ascii85 = (bytes: Uint8Array): string => {
  const out: string[] = [];
  let line = "";
  const push = (chunk: string): void => {
    line += chunk;
    while (line.length >= 80) {
      out.push(line.slice(0, 80));
      line = line.slice(80);
    }
  };
  for (let i = 0; i < bytes.length; i += 4) {
    const rest = Math.min(4, bytes.length - i);
    let value = 0;
    for (let k = 0; k < 4; k++) value = value * 256 + (k < rest ? bytes[i + k]! : 0);
    if (value === 0 && rest === 4) { push("z"); continue; }
    const digits = [0, 0, 0, 0, 0];
    for (let k = 4; k >= 0; k--) {
      digits[k] = value % 85;
      value = Math.floor(value / 85);
    }
    push(String.fromCharCode(...digits.slice(0, rest + 1).map((digit) => digit + 33)));
  }
  out.push(`${line}~>`);
  return out.join("\n");
};

async function deflate(bytes: Uint8Array): Promise<{ data: Uint8Array; filter: string }> {
  if (typeof CompressionStream !== "function" || typeof Response !== "function") {
    return { data: bytes, filter: "/ASCII85Decode" };
  }
  const stream = new CompressionStream("deflate");
  const writer = stream.writable.getWriter();
  void writer.write(bytes.slice());
  void writer.close();
  return { data: new Uint8Array(await new Response(stream.readable).arrayBuffer()), filter: "[/ASCII85Decode /FlateDecode]" };
}

export async function imageObject(
  width: number, height: number, data: Uint8Array, colorSpace: string, extra: string,
): Promise<string> {
  const packed = await deflate(data);
  const body = ascii85(packed.data);
  return `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /${colorSpace} ` +
    `/BitsPerComponent 8${extra} /Filter ${packed.filter} /Length ${body.length} >>\nstream\n${body}\nendstream`;
}

export const text = (x: number, y: number, size: number, value: string, sheet: Sheet): string =>
  `BT /F1 ${size} Tf ${points(x)} ${points(sheet.height - y)} Td (${pdfString(pdfAscii(value))}) Tj ET`;
export const path = (list: readonly Pt[], sheet: Sheet, close: boolean): string =>
  list.map((p, i) => `${points(p.x)} ${points(sheet.height - p.y)} ${i ? "l" : "m"}`).join(" ") + (close ? " h S" : " S");
export const line = (x1: number, y1: number, x2: number, y2: number, sheet: Sheet): string =>
  path([{ x: x1, y: y1 }, { x: x2, y: y2 }], sheet, false);
const rect = (x: number, y: number, w: number, h: number, sheet: Sheet): string =>
  `${points(x)} ${points(sheet.height - y - h)} ${points(w)} ${points(h)} re S`;
/** Draw image `name` in the box, turned clockwise about the box middle. */
export const picture = (name: string, x: number, y: number, w: number, h: number, rotationDeg: number, sheet: Sheet): string => {
  const angle = (-rotationDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const cx = pt(x + w / 2);
  const cy = pt(sheet.height - (y + h / 2));
  const a = pt(w) * cos;
  const b = pt(w) * sin;
  const c = -pt(h) * sin;
  const d = pt(h) * cos;
  return `q ${[a, b, c, d, cx - (a + c) / 2, cy - (b + d) / 2].map(round).join(" ")} cm /${name} Do Q`;
};

function placementPage(data: PlacementReference, index: number): { stream: string; sheet: Sheet } {
  const sheet = A4;
  const logo = data.logos[index]!;
  const p = logo.placement;
  const at = makerNumbers(p);
  const xs = data.outline.map((point) => point.x);
  const ys = data.outline.map((point) => point.y);
  const scale = Math.min(17 / (Math.max(...xs) - Math.min(...xs)), 12.5 / (Math.max(...ys) - Math.min(...ys)));
  const origin = { x: sheet.width / 2, y: 3.6 - Math.min(...ys) * scale };
  const on = (point: Pt): Pt => ({ x: origin.x + point.x * scale, y: origin.y + point.y * scale });
  const corners = markCorners(p).map(on);
  const box = fileBox(p);
  const neck = on({ x: 0, y: 0 });
  const top = on({ x: at.acrossCm, y: at.downCm });
  const markXs = corners.map((c) => c.x);
  const markBottom = Math.max(...corners.map((c) => c.y));
  const dimensionX = Math.abs(at.acrossCm) < 0.05 ? Math.min(...markXs) - 0.4 : neck.x;
  const ops = [
    "0 0 0 RG 0 0 0 rg",
    text(2, 1.7, 15, "Production placement reference", sheet),
    text(2, 2.4, 9, `${data.garment}, size ${data.sizeLabel}. Measured flat on the finished Tee, not on a body.`
      + (data.logos.length > 1 ? ` Logo ${index + 1} of ${data.logos.length}.` : ""), sheet),
    "0.8 w",
    path(data.outline.map(on), sheet, true),
    "q [4 2 1 2] 0 d 0.4 w",
    line(neck.x, neck.y - 0.4, neck.x, on({ x: 0, y: Math.max(...ys) }).y + 0.3, sheet),
    "Q",
    picture(`Im${index}`, on({ x: box.left, y: box.top }).x, on({ x: box.left, y: box.top }).y,
      box.width * scale, box.height * scale, p.rotationDeg, sheet),
    "0.6 w 0.48 0.12 0.17 RG",
    "% mark",
    path(corners, sheet, true),
    "0.48 0.12 0.17 rg",
    `${points(neck.x) - 2} ${points(sheet.height - neck.y) - 2} 4 4 re f`,
    "0 0 0 rg 0.11 0.37 0.5 RG 0.6 w",
    line(dimensionX, neck.y, dimensionX, top.y, sheet),
    line(dimensionX - 0.15, neck.y, dimensionX + 0.15, neck.y, sheet),
    line(dimensionX - 0.15, top.y, dimensionX + 0.15, top.y, sheet),
    text(dimensionX - 1.25, (neck.y + top.y) / 2 + 0.12, 8, `${cm1(at.downCm)} cm`, sheet),
    ...(Math.abs(at.acrossCm) < 0.05 ? [] : [
      line(neck.x, markBottom + 0.7, top.x, markBottom + 0.7, sheet),
      line(top.x, markBottom, top.x, markBottom + 0.85, sheet),
      text(Math.min(neck.x, top.x), markBottom + 1.1, 8, `${cm1(Math.abs(at.acrossCm))} cm`, sheet),
    ]),
    // Named above the garment, clear of the collar curve.
    text(neck.x - 1.4, origin.y + Math.min(...ys) * scale - 0.25, 7, "neck seam, centre front", sheet),
    "0 0 0 RG",
  ];
  const kx = p.widthCm / p.ink.w;
  const ky = p.heightCm / p.ink.h;
  const rows: [string, string][] = [
    ["Reference point", "Neck seam at centre front (where the neckband joins the body)"],
    ["Down to top of the mark", `${cm1(at.downCm)} cm (${inches(at.downCm)} in)`],
    ["Across", Math.abs(at.acrossCm) < 0.05 ? "Centred on centre front"
      : `${acrossWords(at.acrossCm)} (${inches(Math.abs(at.acrossCm))} in), to the middle of the mark`],
    ["Printed size (visible mark)", `${cm1(p.widthCm)} x ${cm1(p.heightCm)} cm (${inches(p.widthCm)} x ${inches(p.heightCm)} in)`],
    ["Angle", p.rotationDeg % 360 === 0 ? "Level" : `Rotated ${p.rotationDeg} degrees clockwise`],
    ["Same point from shoulder", `${cm1(data.neckY + at.downCm)} cm below the high point shoulder (for checking)`],
    ["Whole file at this size", `${cm1(box.width)} x ${cm1(box.height)} cm. The mark starts ${cm1(p.ink.x * kx)} cm in from `
      + `the left edge and ${cm1(p.ink.y * ky)} cm down from the top edge.`],
    ["How the mark was measured", "Pixels at least 10 % opaque" + (logo.vector ? "; SVG measured at 4096 px on its long side" : "")],
    ["Garment measurements", data.measurements],
    ["Original file", `${logo.fileName}`],
    ["File SHA-256", logo.sha256],
    ...(data.sizeNotes.length ? [["Other sizes", data.sizeNotes.join(" ")] as [string, string]] : []),
    ...(data.notPlaced.length ? [["Not placed on this sheet", data.notPlaced.join(", ")] as [string, string]] : []),
  ];
  let y = 18;
  for (const [label, value] of rows) {
    const lines = wrapHelvetica(value, 8.5, points(12));
    ops.push(text(2, y, 8.5, label, sheet), ...lines.map((part, i) => text(7, y + i * 0.38, 8.5, part, sheet)));
    y += lines.length * 0.38 + 0.2;
  }
  return { stream: ops.join("\n"), sheet };
}

function trueSizePage(data: PlacementReference, index: number): { stream: string; sheet: Sheet } {
  const logo = data.logos[index]!;
  const p = logo.placement;
  const box = fileBox(p);
  const fits = trueSizeSheet(box.width, box.height);
  const sheet = fits ?? A4;
  const left = (sheet.width - box.width) / 2;
  const kx = p.widthCm / p.ink.w;
  const ky = p.heightCm / p.ink.h;
  const mark = { x: left + p.ink.x * kx, y: TOP + p.ink.y * ky };
  const square = { x: 2, y: sheet.height - CALIBRATION_CM - 1.4 };
  const ops = [
    "0 0 0 RG 0 0 0 rg",
    text(2, 1.6, 14, "True size", sheet),
    text(2, 2.3, 9, "Print at 100 % (not fit to page). The square below must measure 10 cm on both sides.", sheet),
    ...(fits ? [
      picture(`Im${index}`, left, TOP, box.width, box.height, 0, sheet),
      "q [3 2] 0 d 0.3 w",
      rect(left, TOP, box.width, box.height, sheet),
      "Q",
      "0.6 w 0.48 0.12 0.17 RG",
      "% mark",
      rect(mark.x, mark.y, p.widthCm, p.heightCm, sheet),
      "0 0 0 RG 0.3 w",
      line(mark.x + p.widthCm / 2, mark.y - 0.4, mark.x + p.widthCm / 2, mark.y + p.heightCm + 0.4, sheet),
      text(2, TOP + box.height + 0.8, 9, `Visible mark ${cm1(p.widthCm)} x ${cm1(p.heightCm)} cm (solid frame). `
        + `Whole file ${cm1(box.width)} x ${cm1(box.height)} cm (dashed).`, sheet),
    ] : [
      text(2, TOP + 1, 10, `The file at print size (${cm1(box.width)} x ${cm1(box.height)} cm) is larger than this page.`, sheet),
      text(2, TOP + 1.6, 10, `Print the original file with its visible mark ${cm1(p.widthCm)} x ${cm1(p.heightCm)} cm.`, sheet),
    ]),
    "1 w",
    "% calibration",
    rect(square.x, square.y, CALIBRATION_CM, CALIBRATION_CM, sheet),
    text(square.x + 4.4, square.y + 5.1, 10, CALIBRATION_LABEL, sheet),
  ];
  return { stream: ops.join("\n"), sheet };
}

export function assemble(pages: readonly { stream: string; sheet: Sheet }[], images: readonly string[]): string {
  const objects: string[] = [];
  const imageIds = images.map((_, i) => 4 + i);
  const firstPage = 4 + images.length;
  const xobjects = Array.from({ length: images.length / 2 }, (_, i) => `/Im${i} ${imageIds[i * 2]} 0 R`).join(" ");
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${firstPage + i * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objects.push(...images);
  pages.forEach((page, i) => {
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${points(page.sheet.width)} ${points(page.sheet.height)}] `
      + `/Contents ${firstPage + i * 2 + 1} 0 R /Resources << /Font << /F1 3 0 R >> /XObject << ${xobjects} >> >> >>`);
    objects.push(`<< /Length ${page.stream.length} >>\nstream\n${page.stream}\nendstream`);
  });
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  return `${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    + offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")
    + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
}

/** Two pages per logo. Image bytes are drawn, never re-measured here. */
export async function exportPlacementPdf(data: PlacementReference): Promise<string> {
  const images: string[] = [];
  for (const [index, logo] of data.logos.entries()) {
    const { width, height, rgba } = logo.image;
    const rgb = new Uint8Array(width * height * 3);
    const alpha = new Uint8Array(width * height);
    for (let i = 0; i < width * height; i++) {
      rgb[i * 3] = rgba[i * 4]!;
      rgb[i * 3 + 1] = rgba[i * 4 + 1]!;
      rgb[i * 3 + 2] = rgba[i * 4 + 2]!;
      alpha[i] = rgba[i * 4 + 3]!;
    }
    const maskId = 4 + index * 2 + 1;
    images.push(await imageObject(width, height, rgb, "DeviceRGB", ` /SMask ${maskId} 0 R`));
    images.push(await imageObject(width, height, alpha, "DeviceGray", ""));
  }
  const pages = data.logos.flatMap((_, index) => [placementPage(data, index), trueSizePage(data, index)]);
  return assemble(pages, images);
}

/** A freeze that cannot place the logo says so instead of drawing a position. */
export function placementNotReadyPdf(garment: string, reason: string): string {
  const sheet = A4;
  const ops = [
    text(2, 1.7, 15, "Production placement reference: not ready", sheet),
    text(2, 2.4, 9, garment, sheet),
    ...wrapHelvetica(reason, 10, points(17)).map((part, i) => text(2, 3.6 + i * 0.5, 10, part, sheet)),
  ];
  return assemble([{ stream: ops.join("\n"), sheet }], []);
}
