// The printed mark is the VISIBLE ink, not the file canvas (D11).
//
// A pixel counts when it is at least 26/255 (about 10 %) opaque. Rasters are
// measured at their native size. SVGs are measured on a 4096 px analysis copy,
// so strokes, clips and masks count as drawn; the original bytes are never
// changed. Files whose print size cannot be guaranteed are refused with a reason.

import type { InkBox } from "./tee-logo";

export const INK_ALPHA = 26;
export const SVG_ANALYSIS_PX = 4096;
export const INK_METHOD = "alpha>=26/255; raster=native px; svg=4096px long side; v1";

export interface MeasuredArtwork {
  readonly ink: InkBox;
  readonly vector: boolean;
  /** Plain-words warnings that do not stop the artwork being used. */
  readonly warnings: readonly string[];
  /** What to draw: the file itself, or an SVG copy whose canvas is exactly its viewBox. */
  readonly drawable: Blob;
}

export class UnusableArtwork extends Error {}

export interface SvgAnalysisCopy {
  readonly text: string;
  readonly unitsW: number;
  readonly unitsH: number;
  readonly pixelW: number;
  readonly pixelH: number;
}

/** Refuse what cannot be measured reliably, then size a copy for analysis. */
export function svgAnalysisCopy(text: string, long = SVG_ANALYSIS_PX): SvgAnalysisCopy {
  const document = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = document.documentElement;
  if (document.getElementsByTagName("parsererror").length > 0 || root.localName !== "svg") {
    throw new UnusableArtwork("This SVG cannot be read.");
  }
  const elements = [root, ...root.getElementsByTagName("*")];
  const names = new Set(elements.map((element) => element.localName.toLowerCase()));
  if (names.has("text") || names.has("tspan") || names.has("textpath")) {
    throw new UnusableArtwork("This SVG has live text, which can print differently. Convert the text to outlines and add it again.");
  }
  if (names.has("foreignobject")) throw new UnusableArtwork("This SVG embeds web content. Export it as plain shapes or a PNG.");
  if (names.has("script")) throw new UnusableArtwork("This SVG contains a script. Remove it and add the file again.");
  for (const element of elements) {
    for (const attribute of [...element.attributes]) {
      if (/(^|:)href$/i.test(attribute.name) && !/^(#|data:)/i.test(attribute.value.trim())) {
        throw new UnusableArtwork("This SVG links to another file. Embed it in the SVG or export a PNG.");
      }
    }
  }
  const box = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const boxed = box.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0;
  const unitsW = boxed ? box[2]! : parseFloat(root.getAttribute("width") ?? "");
  const unitsH = boxed ? box[3]! : parseFloat(root.getAttribute("height") ?? "");
  if (!(unitsW > 0) || !(unitsH > 0)) throw new UnusableArtwork("This SVG has no size. Add a viewBox, or width and height.");
  const scale = long / Math.max(unitsW, unitsH);
  const pixelW = Math.max(1, Math.round(unitsW * scale));
  const pixelH = Math.max(1, Math.round(unitsH * scale));
  if (!boxed) root.setAttribute("viewBox", `0 0 ${unitsW} ${unitsH}`);
  root.setAttribute("width", String(pixelW));
  root.setAttribute("height", String(pixelH));
  root.setAttribute("preserveAspectRatio", "none");
  return { text: new XMLSerializer().serializeToString(root), unitsW, unitsH, pixelW, pixelH };
}

export interface InkScan {
  /** Pixel cells [x0, x1) × [y0, y1). */
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly opaque: boolean;
  /** Barely visible pixels outside the mark; they are not part of its size. */
  readonly faint: number;
}

/** Bounds of the visible ink in RGBA pixels, or null when nothing is visible. */
export function scanInk(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): InkScan | null {
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  let opaque = true;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = rgba[(y * width + x) * 4 + 3]!;
      if (alpha < 255) opaque = false;
      if (alpha < INK_ALPHA) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  let faint = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = rgba[(y * width + x) * 4 + 3]!;
      if (alpha > 0 && alpha < INK_ALPHA && (x < x0 || x > x1 || y < y0 || y > y1)) faint++;
    }
  }
  return { x0, y0, x1: x1 + 1, y1: y1 + 1, opaque, faint };
}

export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray | Uint8Array;
}

/** Decode a drawable image into RGBA pixels, optionally at a given size. */
export type ReadPixels = (blob: Blob, width?: number, height?: number) => Promise<Pixels>;

export const readPixels: ReadPixels = async (blob, width, height) => {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new UnusableArtwork("This image could not be decoded."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width ?? image.naturalWidth;
    canvas.height = height ?? image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new UnusableArtwork("This browser cannot measure images, so the printed size cannot be guaranteed.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    try {
      return { width: canvas.width, height: canvas.height, data: context.getImageData(0, 0, canvas.width, canvas.height).data };
    } catch {
      throw new UnusableArtwork("The browser would not let this image be measured. Export it as a PNG and add it again.");
    }
  } finally {
    URL.revokeObjectURL(url);
  }
};

const textOf = (blob: Blob): Promise<string> => typeof blob.text === "function" ? blob.text()
  : new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new UnusableArtwork("This image could not be read."));
    reader.readAsText(blob);
  });

/** Decode the canvas used for both visible-ink measurement and registration output. */
export async function readArtworkAnalysis(blob: Blob, mimeType: string, read: ReadPixels = readPixels) {
  const vector = mimeType === "image/svg+xml";
  const copy = vector ? svgAnalysisCopy(await textOf(blob)) : null;
  const drawable = copy ? new Blob([copy.text], { type: "image/svg+xml" }) : blob;
  const pixels = copy ? await read(drawable, copy.pixelW, copy.pixelH) : await read(drawable);
  return { vector, drawable, pixels, unitsW: copy?.unitsW ?? pixels.width, unitsH: copy?.unitsH ?? pixels.height };
}

export async function measureArtwork(blob: Blob, mimeType: string, read: ReadPixels = readPixels): Promise<MeasuredArtwork> {
  const { vector, drawable, pixels, unitsW, unitsH } = await readArtworkAnalysis(blob, mimeType, read);
  const found = scanInk(pixels.data, pixels.width, pixels.height);
  if (!found) {
    throw new UnusableArtwork("No visible mark: every pixel is transparent or nearly transparent. Choose another file.");
  }
  const sx = pixels.width / unitsW;
  const sy = pixels.height / unitsH;
  const warnings: string[] = [];
  if (mimeType === "image/jpeg") warnings.push("JPEG has no transparency: the whole rectangle, including any white, will print.");
  else if (found.opaque) warnings.push("No transparent background: the whole rectangle will print.");
  if (found.faint) warnings.push("Faint pixels outside the mark are not counted in its size and may print lightly.");
  return {
    vector,
    warnings,
    drawable,
    ink: {
      x: found.x0 / sx,
      y: found.y0 / sy,
      w: (found.x1 - found.x0) / sx,
      h: (found.y1 - found.y0) / sy,
      unitsW,
      unitsH,
      method: INK_METHOD,
    },
  };
}
