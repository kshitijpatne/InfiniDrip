import { inflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";

import { exportPlacementPdf, placementNotReadyPdf, trueSizeSheet, type PlacementReference } from "./placement-pdf";

const CM = 72 / 2.54;
const reference = (over: Partial<PlacementReference> = {}): PlacementReference => ({
  garment: "Classic Tee front",
  sizeLabel: "M",
  outline: [{ x: 7, y: -8 }, { x: 27.5, y: 15 }, { x: 27.5, y: 62 }, { x: -27.5, y: 62 }, { x: -27.5, y: 15 }, { x: -7, y: -8 }],
  neckY: 8,
  logos: [{
    placement: {
      widthCm: 15, heightCm: 6, acrossCm: 0, downCm: 7.5, rotationDeg: 0,
      ink: { x: 25, y: 20, w: 150, h: 60, unitsW: 200, unitsH: 100, method: "test" },
    },
    image: { width: 2, height: 1, rgba: new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 0]) },
    fileName: "mark (1).svg",
    sha256: "ab".repeat(32),
    vector: true,
  }],
  measurements: "chest 100, ease 10, length 70, shoulder 45 cm",
  notPlaced: ["left-badge (sleeve)"],
  sizeNotes: ["Does not fit size XS."],
  ...over,
});

/** The rectangle drawn right after a comment line, in centimetres. */
const rectAfter = (pdf: string, comment: string): { w: number; h: number; x: number; y: number } => {
  const match = new RegExp(`% ${comment}\\n([\\d.-]+) ([\\d.-]+) ([\\d.-]+) ([\\d.-]+) re S`).exec(pdf)!;
  const [x, y, w, h] = match.slice(1).map((value) => Number(value) / CM);
  return { x: x!, y: y!, w: w!, h: h! };
};

const ascii85 = (body: string): Buffer => {
  const out: number[] = [];
  let group: number[] = [];
  const flush = (count: number): void => {
    let value = 0;
    for (let i = 0; i < 5; i++) value = value * 85 + (group[i] ?? 84);
    for (let i = 0; i < count; i++) out.push((value >>> (24 - i * 8)) & 255);
    group = [];
  };
  for (const ch of body.replace(/\s|~>/g, "")) {
    if (ch === "z") { out.push(0, 0, 0, 0); continue; }
    group.push(ch.charCodeAt(0) - 33);
    if (group.length === 5) flush(4);
  }
  if (group.length) flush(group.length - 1);
  return Buffer.from(out);
};

describe("placement reference PDF (D5)", () => {
  it("draws the visible mark at true size beside a 10 cm square", async () => {
    const pdf = await exportPlacementPdf(reference());
    const square = rectAfter(pdf, "calibration");
    expect(square.w).toBeCloseTo(10, 4);
    expect(square.h).toBeCloseTo(10, 4);
    const marks = [...pdf.matchAll(/% mark\n/g)];
    expect(marks).toHaveLength(2);
    const trueSize = rectAfter(pdf, "mark");
    expect(trueSize.w).toBeCloseTo(15, 4);
    expect(trueSize.h).toBeCloseTo(6, 4);
    // The whole 20 × 10 cm file is placed so its mark sits on that frame.
    const images = [...pdf.matchAll(/q ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) cm \/Im0 Do Q/g)];
    const image = images[images.length - 1]!;
    const [a, b, c, d, e, f] = image.slice(1).map(Number);
    expect([a! / CM, d! / CM]).toEqual([expect.closeTo(20, 4), expect.closeTo(10, 4)]);
    expect([b, c]).toEqual([0, 0]);
    expect(trueSize.x - e! / CM).toBeCloseTo(2.5, 4);
    expect(f! / CM + 10 - (trueSize.y + trueSize.h)).toBeCloseTo(2, 4);
    expect(pdf).toContain("/MediaBox [0 0 595.2756 841.8898]");
  });

  it("states the maker's numbers in plain words and keeps the file ASCII", async () => {
    const pdf = await exportPlacementPdf(reference());
    for (const words of [
      "7.5 cm \\(2.95 in\\)", "Centred on centre front", "15.0 x 6.0 cm \\(5.91 x 2.36 in\\)", "20.0 x 10.0 cm.",
      "15.5 cm below the high point shoulder", "mark \\(1\\).svg", "ab".repeat(32), "Does not fit size XS.",
      "left-badge \\(sleeve\\)", "SVG measured at 4096 px",
    ]) expect(pdf).toContain(words);
    expect(/^[\x00-\x7f]*$/.test(pdf)).toBe(true);
  });

  it("has correct stream lengths, offsets and image bytes", async () => {
    const pdf = await exportPlacementPdf(reference());
    for (const match of pdf.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) {
      expect(match[2]!.length).toBe(Number(match[1]));
    }
    const xref = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(xref, xref + 4)).toBe("xref");
    const offsets = [...pdf.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offsets.forEach((offset, i) => expect(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
    const [rgb, alpha] = [...pdf.matchAll(/\/Subtype \/Image[^>]*>>\nstream\n([\s\S]*?)\nendstream/g)]
      .map((m) => [...inflateSync(ascii85(m[1]!))]);
    expect(rgb).toEqual([255, 0, 0, 0, 255, 0]);
    expect(alpha).toEqual([255, 0]);
  });

  it("shows side, angle and offsets for an off-centre rotated logo", async () => {
    const data = reference({ notPlaced: [], sizeNotes: [] });
    const pdf = await exportPlacementPdf({
      ...data, logos: [{ ...data.logos[0]!, vector: false, placement: { ...data.logos[0]!.placement, acrossCm: -9, rotationDeg: 10 } }],
    });
    expect(pdf).toContain("toward the wearer's right");
    expect(pdf).toContain("Rotated 10 degrees clockwise");
    expect(pdf).not.toContain("Not placed on this sheet");
  });

  it("picks the smallest page that takes the file at true size, or says to use the original", async () => {
    expect(trueSizeSheet(19, 13)).toEqual({ width: 21, height: 29.7 });
    expect(trueSizeSheet(38, 12)).toEqual({ width: 42, height: 29.7 });
    expect(trueSizeSheet(26, 24)).toEqual({ width: 29.7, height: 42 });
    expect(trueSizeSheet(45, 45)).toBeNull();
    const data = reference();
    const pdf = await exportPlacementPdf({
      ...data, logos: [{ ...data.logos[0]!, placement: { ...data.logos[0]!.placement, widthCm: 45, heightCm: 18 } }],
    });
    expect(pdf).toContain("is larger than this page");
    expect(pdf.match(/% mark/g)).toHaveLength(1);
  });

  it("says why a freeze has no placement", () => {
    const pdf = placementNotReadyPdf("Classic Tee front", "Too close to the hem.");
    expect(pdf).toContain("not ready");
    expect(pdf).toContain("Too close to the hem.");
    expect(pdf).not.toContain("/XObject /Subtype");
  });
});

it.each(["CompressionStream", "Response"])("keeps image bytes and scale without %s", async (missing) => {
  const data = reference();
  const logo = data.logos[0]!;
  const rgba = new Uint8ClampedArray(40 * 4);
  const rgb: number[] = [];
  const alpha: number[] = [];
  for (let i = 0; i < 40; i++) {
    const color = i < 2 ? [0, 0, 0, 0] : [5 * i, 4 * i, 3 * i, 255];
    rgba.set(color, i * 4);
    rgb.push(...color.slice(0, 3));
    alpha.push(color[3]!);
  }
  vi.stubGlobal(missing, undefined);
  try {
    const pdf = await exportPlacementPdf({ ...data, logos: [
      { ...logo, image: { width: 40, height: 1, rgba } },
      { ...logo, fileName: "second.svg" },
    ] });
    expect(pdf).not.toContain("/FlateDecode");
    expect(pdf).toContain("Logo 1 of 2.");
    expect(pdf).toContain("Logo 2 of 2.");
    const images = [...pdf.matchAll(/\/Subtype \/Image[^>]*>>\nstream\n([\s\S]*?)\nendstream/g)];
    expect(images).toHaveLength(4);
    expect(images[0]![1]).toMatch(/^z/);
    expect(images[0]![1]!.split("\n")[0]).toHaveLength(80);
    expect([...ascii85(images[0]![1]!)]).toEqual(rgb);
    expect([...ascii85(images[1]![1]!)]).toEqual(alpha);
    expect([...pdf.matchAll(/% calibration\n/g)]).toHaveLength(2);
    expect(rectAfter(pdf, "calibration")).toMatchObject({ w: expect.closeTo(10, 4), h: expect.closeTo(10, 4) });
  } finally {
    vi.unstubAllGlobals();
  }
});
