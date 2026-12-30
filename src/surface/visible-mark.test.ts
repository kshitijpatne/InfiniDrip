// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { INK_ALPHA, UnusableArtwork, measureArtwork, readPixels, scanInk, svgAnalysisCopy, type ReadPixels } from "./visible-mark";

const SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';
const pixels = (width: number, height: number, alphaAt: (x: number, y: number) => number): Uint8ClampedArray => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[(y * width + x) * 4 + 3] = alphaAt(x, y);
  return data;
};
const reader = (alphaAt: (x: number, y: number) => number, width = 20, height = 10): ReadPixels =>
  async (_blob, w = width, h = height) => ({ width: w, height: h, data: pixels(w, h, alphaAt) });

describe("visible mark (D11)", () => {
  it("counts alpha 26 and not 25, and reports faint pixels outside the mark", () => {
    const found = scanInk(pixels(5, 3, (x, y) => x === 1 && y === 1 ? INK_ALPHA : x === 4 ? INK_ALPHA - 1 : 0), 5, 3)!;
    expect(found).toMatchObject({ x0: 1, y0: 1, x1: 2, y1: 2, opaque: false, faint: 3 });
    expect(scanInk(pixels(4, 4, () => INK_ALPHA - 1), 4, 4)).toBeNull();
    expect(scanInk(pixels(4, 4, () => 255), 4, 4)).toMatchObject({ x0: 0, x1: 4, y1: 4, opaque: true, faint: 0 });
  });

  it("ignores faint pixels inside the already visible bounds", () => {
    const found = scanInk(pixels(5, 4, (x, y) => x === y && (x === 0 || x === 3) ? 255 : 10), 5, 4)!;
    expect(found).toMatchObject({ x0: 0, y0: 0, x1: 4, y1: 4, faint: 4, opaque: false });
  });

  it("measures a raster in its own pixels and warns when the whole frame prints", async () => {
    const mark = reader((x, y) => x >= 5 && x < 15 && y >= 2 && y < 8 ? 255 : 0);
    const measured = await measureArtwork(new Blob(["x"]), "image/png", mark);
    expect(measured.ink).toMatchObject({ x: 5, y: 2, w: 10, h: 6, unitsW: 20, unitsH: 10 });
    expect(measured.warnings).toEqual([]);
    expect(measured.vector).toBe(false);
    expect((await measureArtwork(new Blob(["x"]), "image/jpeg", reader(() => 255))).warnings[0]).toMatch(/JPEG/);
    expect((await measureArtwork(new Blob(["x"]), "image/webp", reader(() => 255))).warnings[0]).toMatch(/whole rectangle/);
    const hazy = reader((x) => x > 10 ? 10 : 255);
    expect((await measureArtwork(new Blob(["x"]), "image/png", hazy)).warnings[0]).toMatch(/Faint pixels/);
  });

  it("refuses a file with no visible ink", async () => {
    await expect(measureArtwork(new Blob(["x"]), "image/png", reader(() => 0))).rejects.toThrow(/No visible mark/);
  });

  it("analyses an SVG at 4096 px and reports viewBox units, keeping the file's bytes", async () => {
    const svg = `<svg ${SVG_NS} viewBox="0 0 200 100" width="20cm"><rect x="25" y="20" width="150" height="60"/></svg>`;
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const read: ReadPixels = async (_blob, w, h) => ({
      width: w!, height: h!,
      data: pixels(w!, h!, (x, y) => x >= 512 && x < 3584 && y >= 410 && y < 1638 ? 255 : 0),
    });
    const measured = await measureArtwork(blob, "image/svg+xml", read);
    expect(measured.ink.unitsW).toBe(200);
    expect(measured.ink.x).toBeCloseTo(25, 6);
    expect(measured.ink.w).toBeCloseTo(150, 6);
    expect(measured.ink.y).toBeCloseTo(20, 1);
    expect(measured.ink.h).toBeCloseTo(60, 1);
    expect(measured.drawable).not.toBe(blob);
    expect(measured.drawable.type).toBe("image/svg+xml");
  });

  it("sizes the analysis copy from the viewBox or the width and height", () => {
    expect(svgAnalysisCopy(`<svg ${SVG_NS} viewBox="0 0 200 100"/>`)).toMatchObject({ pixelW: 4096, pixelH: 2048 });
    const copy = svgAnalysisCopy(`<svg ${SVG_NS} width="50" height="100"/>`);
    expect(copy).toMatchObject({ unitsW: 50, unitsH: 100, pixelW: 2048, pixelH: 4096 });
    expect(copy.text).toContain('viewBox="0 0 50 100"');
  });

  it.each([
    [`<svg ${SVG_NS} viewBox="0 0 1 1"><text>Hi</text></svg>`, /live text/],
    [`<svg ${SVG_NS} viewBox="0 0 1 1"><foreignObject/></svg>`, /web content/],
    [`<svg ${SVG_NS} viewBox="0 0 1 1"><script/></svg>`, /script/],
    [`<svg ${SVG_NS} viewBox="0 0 1 1"><image href="other.png"/></svg>`, /another file/],
    [`<svg ${SVG_NS}/>`, /no size/],
    ["<svg", /cannot be read/],
  ])("refuses what it cannot measure: %s", (text, message) => {
    expect(() => svgAnalysisCopy(text)).toThrow(UnusableArtwork);
    expect(() => svgAnalysisCopy(text)).toThrow(message);
  });
});

it.each(["ready", "decode", "canvas", "pixels"] as const)("decodes a local image and releases its URL: %s", async (path) => {
  const revoke = vi.fn();
  const drawn = vi.fn();
  const rgba = pixels(3, 2, () => 255);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL() { return "blob:artwork"; }
    static revokeObjectURL = revoke;
  });
  vi.stubGlobal("Image", class {
    onload!: () => void;
    onerror!: () => void;
    naturalWidth = 3;
    naturalHeight = 2;
    set src(_url: string) { queueMicrotask(() => path === "decode" ? this.onerror() : this.onload()); }
  });
  const context = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(path === "canvas" ? null : {
    drawImage: drawn,
    getImageData: () => { if (path === "pixels") throw Error("tainted"); return { data: rgba }; },
  } as unknown as CanvasRenderingContext2D);
  try {
    const result = readPixels(new Blob(["file"]), path === "ready" ? 3 : undefined, path === "ready" ? 2 : undefined);
    if (path === "ready") {
      await expect(result).resolves.toEqual({ width: 3, height: 2, data: rgba });
      expect(drawn).toHaveBeenCalledWith(expect.anything(), 0, 0, 3, 2);
    } else await expect(result).rejects.toThrow(UnusableArtwork);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith("blob:artwork");
  } finally {
    context.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("refuses an SVG when the legacy FileReader cannot open it", async () => {
  const read = vi.spyOn(FileReader.prototype, "readAsText").mockImplementation(function (this: FileReader) {
    this.dispatchEvent(new Event("error"));
  });
  try {
    const svg = new Blob(["<svg/>"]);
    Object.defineProperty(svg, "text", { value: undefined });
    await expect(measureArtwork(svg, "image/svg+xml")).rejects.toThrow("This image could not be read.");
  } finally { read.mockRestore(); }
});

it("reads an SVG through the browser's Blob.text and measures the copy it makes", async () => {
  const svg = new Blob(["unused"], { type: "image/svg+xml" });
  const source = `<svg ${SVG_NS} viewBox="0 0 200 100"><rect width="200" height="100"/></svg>`;
  const text = vi.fn(async () => source);
  Object.defineProperty(svg, "text", { value: text });
  const measured = await measureArtwork(svg, "image/svg+xml", reader(() => 255, 4096, 2048));
  expect(text).toHaveBeenCalledTimes(1);
  expect(measured).toMatchObject({ vector: true });
  expect(measured.ink).toMatchObject({ unitsW: 200, unitsH: 100 });
});
