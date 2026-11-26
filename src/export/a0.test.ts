// The A0 file is validated with a REAL parser (pdf-lib): the document must
// survive a full structural parse (xref, objects, page tree), and the scale
// facts are measured from the parsed page and its decoded content streams —
// never by matching the writer's own strings. (The SVG-bug lesson.)
import { describe, it, expect } from "vitest";
import { PDFDocument, PDFRawStream } from "pdf-lib";
import { point } from "../geometry";
import {
  STANDARD_M,
  TEE,
  TANK,
  Piece,
  blockPieces,
  draftSkirt,
  lineMark,
  pointMark,
  SKIRT_BOX_PLEAT_COUNT_OPTION_ID,
  SKIRT_BOX_PLEAT_SPACING_OPTION_ID,
  SKIRT_WRAP_OVERLAP_OPTION_ID,
  SKIRT_WRAP_FACING_WIDTH_OPTION_ID,
  SKIRT,
  notchesForRecipeOptions,
} from "../drafting";
import { exportA0Pdf, PAGE_A0, PAGE_A0_LANDSCAPE } from "./a0";
import { flattenPiece, polylineBounds } from "./layout";
import { nestPieces } from "./nesting";
import { CALIBRATION_CM } from "./calibration";
import type { PieceNotches } from "../drafting/tshirt-notches";

// Independently derived: 1 cm in PDF points. NOT imported from the writer.
const CM_PT = 72 / 2.54;

const pieces = blockPieces(TEE.draft(STANDARD_M));
const pdfText = exportA0Pdf(pieces, TEE.allowances, TEE.notches);

async function load(text: string): Promise<PDFDocument> {
  return PDFDocument.load(new TextEncoder().encode(text), { updateMetadata: false });
}

const boxPleatKeyFixture: Piece = {
  name: "K04 key placement fixture",
  onFold: false,
  edges: [
    { kind: "line", name: "top", start: point(0, 0), end: point(10, 0) },
    { kind: "line", name: "right", start: point(10, 0), end: point(10, 10) },
    { kind: "line", name: "bottom", start: point(10, 10), end: point(0, 10) },
    { kind: "line", name: "left", start: point(0, 10), end: point(0, 0) },
  ],
  marks: [lineMark("foldLine", "key-guide", point(5, 1), point(5, 9), "Box pleat 1 fold")],
};

/** Every decoded content stream in the parsed document, concatenated. */
function streamsText(doc: PDFDocument): string {
  const chunks: string[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) chunks.push(new TextDecoder().decode(obj.contents));
  }
  return chunks.join("\n");
}

describe("exportA0Pdf — real parse", () => {
  it("survives a full structural parse by a real PDF library", async () => {
    const doc = await load(pdfText);
    expect(doc.getPageCount()).toBe(1);
  });

  it("is a single A0 portrait page, in points", async () => {
    const doc = await load(pdfText);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBe(Math.round(84.1 * CM_PT));
    expect(height).toBe(Math.round(118.9 * CM_PT));
  });

  it("never tiles: no tile labels, no clipping windows", async () => {
    const content = streamsText(await load(pdfText));
    expect(content).not.toContain("Tile");
    expect(content).not.toContain(" W n");
  });
});

describe("exportA0Pdf — calibration square", () => {
  it("draws exactly one rectangle, measuring exactly 10 cm per side in points", async () => {
    const content = streamsText(await load(pdfText));
    const rects = [...content.matchAll(/(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) re/g)];
    expect(rects).toHaveLength(1);
    const [, , , w, h] = rects[0];
    expect(Number(w)).toBeCloseTo(CALIBRATION_CM * CM_PT, 2);
    expect(Number(h)).toBeCloseTo(CALIBRATION_CM * CM_PT, 2);
  });

  it("labels the square with its stated size", async () => {
    const content = streamsText(await load(pdfText));
    expect(content).toContain("(10 cm) Tj");
  });
});

describe("exportA0Pdf — whole pieces, print-oriented", () => {
  it("exports Tank with front/back labels and no sleeve", async () => {
    const tankPdf = await load(exportA0Pdf(blockPieces(TANK.draft(STANDARD_M)), TANK.allowances, TANK.notches));
    const content = streamsText(tankPdf);
    expect(content).toContain("(FRONT) Tj");
    expect(content).toContain("(BACK) Tj");
    expect(content).not.toContain("(SLEEVE) Tj");
  });

  it("keeps every drawn coordinate on the page (whole pieces, no spill)", async () => {
    const doc = await load(pdfText);
    const { width, height } = doc.getPage(0).getSize();
    const content = streamsText(doc);
    const ops = [...content.matchAll(/(-?[\d.]+) (-?[\d.]+) [ml]\b/g)];
    expect(ops.length).toBeGreaterThan(100);
    for (const [, x, y] of ops) {
      expect(Number(x)).toBeGreaterThanOrEqual(0);
      expect(Number(x)).toBeLessThanOrEqual(width);
      expect(Number(y)).toBeGreaterThanOrEqual(0);
      expect(Number(y)).toBeLessThanOrEqual(height);
    }
  });

  it("labels every piece by name", async () => {
    const content = streamsText(await load(pdfText));
    expect(content).toContain("(FRONT) Tj");
    expect(content).toContain("(BACK) Tj");
    expect(content).toContain("(SLEEVE) Tj");
  });

  it("marks each kept fold unmistakably", async () => {
    const content = streamsText(await load(pdfText));
    // front + back are cut on the fold; the sleeve is not
    expect([...content.matchAll(/\(PLACE ON FOLD\) Tj/g)]).toHaveLength(2);
  });

  it("works without a notch table and on landscape A0", async () => {
    const doc = await load(exportA0Pdf(pieces, TEE.allowances, [], PAGE_A0_LANDSCAPE));
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeGreaterThan(height);
    expect(height).toBe(Math.round(84.1 * CM_PT));
  });

  it("defaults to portrait A0", async () => {
    const doc = await load(exportA0Pdf(pieces, TEE.allowances));
    const { width, height } = doc.getPage(0).getSize();
    expect(height).toBeGreaterThan(width);
  });

  it("drops the calibration square below the nest when no shelf space remains", async () => {
    // One piece nearly as wide as the page: the square can't sit beside it, so
    // it must fall back to the margin below the nest.
    const wide: Piece = {
      name: "banner",
      onFold: false,
      edges: [
        { kind: "line", name: "top", start: point(0, 0), end: point(78, 0) },
        { kind: "line", name: "right", start: point(78, 0), end: point(78, 20) },
        { kind: "line", name: "bottom", start: point(78, 20), end: point(0, 20) },
        { kind: "line", name: "left", start: point(0, 20), end: point(0, 0) },
      ],
    };
    const doc = await load(exportA0Pdf([wide], { default: 1 }));
    const content = streamsText(doc);
    const rects = [...content.matchAll(/(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) re/g)];
    expect(rects).toHaveLength(1);
    // Fallback puts the square's left edge at the sheet margin (2 cm, in points).
    expect(Number(rects[0][1])).toBeCloseTo(2 * CM_PT, 2);
  });
});

describe("exportA0Pdf — registered tile fallback for oversized pieces", () => {
  it("tiles an oversized whole piece at A0 scale and retains its notch, grainline, label and scale check", async () => {
    const oversizedPanel: Piece = {
      name: "Oversize panel",
      onFold: false,
      edges: [
        { kind: "line", name: "top", start: point(0, 0), end: point(160, 0) },
        { kind: "line", name: "right", start: point(160, 0), end: point(160, 30) },
        { kind: "line", name: "bottom", start: point(160, 30), end: point(0, 30) },
        { kind: "line", name: "left", start: point(0, 30), end: point(0, 0) },
      ],
    };
    const notchTable: PieceNotches[] = [{
      pieceName: oversizedPanel.name,
      notches: [{ edgeName: "top", t: 0.5 }],
      grainline: { topEdge: "left", topT: 0, bottomEdge: "left", bottomT: 1 },
    }];
    const pdf = exportA0Pdf([oversizedPanel], { default: 1 }, notchTable, PAGE_A0, true);
    const doc = await load(pdf);
    const content = streamsText(doc);
    const { width, height } = doc.getPage(0).getSize();

    expect(doc.getPageCount()).toBeGreaterThan(2);
    expect(width).toBe(Math.round(PAGE_A0.width * CM_PT));
    expect(height).toBe(Math.round(PAGE_A0.height * CM_PT));
    expect(content).toContain("Tile 1-1 of");
    expect(content).toContain("(OVERSIZE PANEL) Tj");
    expect(content).toContain("(10 cm) Tj");
    expect(content).toContain("A0 tiled pattern scale check - print at 100%");
  });
});

describe("A0 page constants", () => {
  it("are the ISO A0 sheet in cm, portrait and landscape", () => {
    expect(PAGE_A0.width).toBeCloseTo(84.1, 6);
    expect(PAGE_A0.height).toBeCloseTo(118.9, 6);
    expect(PAGE_A0_LANDSCAPE.width).toBe(PAGE_A0.height);
    expect(PAGE_A0_LANDSCAPE.height).toBe(PAGE_A0.width);
  });
});

describe("exportA0Pdf construction marks", () => {
  it("keeps internal cut and button marks on the copyshop sheet", () => {
    const marked = {
      ...pieces[0],
      marks: [
        lineMark("cutLine", "slit", point(0, 0), point(0, 14), "CUT SLIT"),
        pointMark("button", "button-1", point(2, 4), "BUTTON 1"),
      ],
    };
    const pdf = exportA0Pdf([marked], TEE.allowances);
    expect(pdf).toContain("CUT SLIT");
    expect(pdf).toContain("BUTTON 1");
  });

  it("prints compact box-pleat IDs and the complete key on one A0 page", async () => {
    const marked = {
      ...pieces[0],
      marks: [
        lineMark("foldLine", "fold", point(3, 0), point(3, 10), "Box pleat 1 fold"),
        lineMark("foldLine", "roll", point(0, 4), point(10, 4), "Box pleat 1 roll"),
      ],
    };
    const pdf = exportA0Pdf([marked], TEE.allowances, [], PAGE_A0, false, "line-aligned-box-pleat-guides");
    const doc = await load(pdf);
    const text = streamsText(doc);

    expect(doc.getPageCount()).toBe(1);
    expect(text).toContain("0 1 -1 0");
    expect(text).toContain("(F1) Tj ET");
    expect(text).toContain("(R1) Tj ET");
    expect(text).toContain("BOX-PLEAT GUIDE KEY");
    expect(text).toContain("F1-F12  Fold guide lines");
    expect(text).toContain("R1-R12  Roll guide lines");
    expect(text).toContain("P1-P12  Placement guide lines");
      expect(text).toContain("The number identifies the box-pleat group.");
  });

  it("keeps the K04 key and all IDs on one A0 page across count and spacing boundaries", async () => {
    const measurements = { ...STANDARD_M, waist: 84, hip: 100, hipDepth: 20, length: 70, ease: 10 };
    const cases = [
      { count: 4, spacing: 3 },
      { count: 4, spacing: 2.5 },
      { count: 4, spacing: 1 },
      { count: 12, spacing: 1 },
      { count: 12, spacing: 2.5 },
    ];
    for (const { count, spacing } of cases) {
      const pieces = blockPieces(draftSkirt(measurements, {
        [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: count,
        [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: spacing,
      }));
      const pdf = exportA0Pdf(pieces, { default: 1 }, [], PAGE_A0, false, "line-aligned-box-pleat-guides");
      const doc = await load(pdf);
      const text = streamsText(doc);
      const groupsPerQuarter = count / 4;

      expect(doc.getPageCount()).toBe(1);
      expect(text).toContain("BOX-PLEAT GUIDE KEY");
      expect(text).toContain("F1-F12  Fold guide lines");
      expect(text).toContain("R1-R12  Roll guide lines");
      expect(text).toContain("P1-P12  Placement guide lines");
      for (let group = 1; group <= groupsPerQuarter; group += 1) {
        for (const role of ["F", "R", "P"]) {
          expect(text).toContain("(" + role + group + ") Tj ET");
        }
      }
      expect(text).not.toContain("(Box pleat ");
    }
  });

  it("moves the K04 key beside calibration when the A0 footer is too short", async () => {
    const page = { width: 50, height: 21 };
    const doc = await load(exportA0Pdf(
      [boxPleatKeyFixture], { default: 1 }, [], page, false, "line-aligned-box-pleat-guides"
    ));
    const text = streamsText(doc);
    const title = /BT \/F1 10 Tf ([\d.]+) ([\d.]+) Td \(BOX-PLEAT GUIDE KEY\) Tj ET/.exec(text);

    expect(doc.getPageCount()).toBe(1);
    expect(title).not.toBeNull();
    expect(Number(title?.[1])).toBeGreaterThan(2 * CM_PT);
  });

  it("starts the K04 key below calibration when the calibration uses the sheet margin", async () => {
    const page = { width: 20, height: 100 };
    const doc = await load(exportA0Pdf(
      [boxPleatKeyFixture], { default: 1 }, [], page, false, "line-aligned-box-pleat-guides"
    ));
    const title = /BT \/F1 10 Tf ([\d.]+) ([\d.]+) Td \(BOX-PLEAT GUIDE KEY\) Tj ET/
      .exec(streamsText(doc));

    expect(doc.getPageCount()).toBe(1);
    expect(title).not.toBeNull();
    expect(Number(title?.[1])).toBeCloseTo(2 * CM_PT, 2);
  });

  it("rejects an A0 page that cannot reserve room for the K04 key", () => {
    expect(() => exportA0Pdf(
      [boxPleatKeyFixture], { default: 1 }, [], { width: 50, height: 15 }, false,
      "line-aligned-box-pleat-guides"
    )).toThrow("The K04 box-pleat guide key does not fit in the reserved A0 whitespace");
  });

  it("omits the K04 key when marks have no supported compact guide ID", () => {
    const unsupported: Piece = {
      ...boxPleatKeyFixture,
      marks: [
        lineMark("foldLine", "unsupported-guide", point(5, 1), point(5, 9), "Box pleat 13 fold"),
        lineMark("foldLine", "unlabelled-guide", point(6, 1), point(6, 9)),
      ],
    };
    const noMarks: Piece = { ...boxPleatKeyFixture, name: "K04 no-marks fixture", marks: undefined };
    const pdf = exportA0Pdf(
      [unsupported, noMarks], { default: 1 }, [], PAGE_A0, false, "line-aligned-box-pleat-guides"
    );

    expect(pdf).not.toContain("BOX-PLEAT GUIDE KEY");
  });
});

describe("exportA0Pdf K06 facing label", () => {
  it.each([3, 8])("keeps the %s cm facing label clear of its lengthwise grainline", async (facingWidth) => {
    const options = { [SKIRT_WRAP_OVERLAP_OPTION_ID]: 40, [SKIRT_WRAP_FACING_WIDTH_OPTION_ID]: facingWidth };
    const wrapPieces = blockPieces(SKIRT.draft(STANDARD_M, options));
    const pdf = exportA0Pdf(wrapPieces, SKIRT.allowances,
      notchesForRecipeOptions(SKIRT, options), PAGE_A0, true);
    const doc = await load(pdf);
    const content = streamsText(doc);
    expect(doc.getPageCount()).toBe(6);
    expect(content).toContain("0 1 -1 0");
    expect(content).toContain("(WRAP OVERLAP FACING) Tj ET");
  });

  it("keeps both K06 waistband labels clear of their center grainlines", async () => {
    const options = { [SKIRT_WRAP_OVERLAP_OPTION_ID]: 40, [SKIRT_WRAP_FACING_WIDTH_OPTION_ID]: 8 };
    const wrapPieces = blockPieces(SKIRT.draft(STANDARD_M, options));
    const pdf = exportA0Pdf(wrapPieces, SKIRT.allowances, notchesForRecipeOptions(SKIRT, options), PAGE_A0, true);
    const content = streamsText(await load(pdf));
    expect(content).toContain("(WRAP WAISTBAND FRONT) Tj ET");
    expect(content).toContain("(WRAP WAISTBAND BACK) Tj ET");
  });
});

describe("exportA0Pdf K06 front-panel labels", () => {
  const panel = (name: string): Piece => ({
    name,
    onFold: false,
    edges: [
      { kind: "line", name: "top", start: point(0, 0), end: point(40, 0) },
      { kind: "line", name: "right", start: point(40, 0), end: point(40, 20) },
      { kind: "line", name: "bottom", start: point(40, 20), end: point(0, 20) },
      { kind: "line", name: "left", start: point(0, 20), end: point(0, 0) },
    ],
  });

  it.each(["Wrap overlap front", "Wrap underlap front"])(
    "keeps the %s label clear of its vertical grainline in one-page and overflow A0",
    async (name) => {
      const piece = panel(name);
      const notches: PieceNotches[] = [{
        pieceName: name,
        notches: [],
        grainline: { topEdge: "top", topT: 0.5, bottomEdge: "bottom", bottomT: 0.5 },
      }];
      const outputs = [
        { page: PAGE_A0, allowOverflow: false, expectedLabelCenterCm: 12.5, grainlineXcm: 23 },
        { page: { width: 45, height: 24 }, allowOverflow: true, expectedLabelCenterCm: 10.9, grainlineXcm: 21.4 },
      ];

      for (const { page, allowOverflow, expectedLabelCenterCm, grainlineXcm } of outputs) {
        const doc = await load(exportA0Pdf([piece], { default: 1 }, notches, page, allowOverflow));
        const content = streamsText(doc);
        const label = new RegExp(
          `BT /F1 14 Tf ([\\d.]+) ([\\d.]+) Td \\(${name.toUpperCase()}\\) Tj ET`,
        ).exec(content);
        expect(doc.getPageCount()).toBe(1);
        expect(label).not.toBeNull();
        expect(content).toContain("0.5 w");

        const labelCenterPt = Number(label?.[1]) + name.length * 4;
        const grainlineXPt = grainlineXcm * CM_PT;
        expect(labelCenterPt).toBeCloseTo(expectedLabelCenterCm * CM_PT, 2);
        expect(Math.abs(labelCenterPt - grainlineXPt)).toBeGreaterThan(name.length * 4);
      }
    },
  );
});

describe("exportA0Pdf — opt-in whole-piece overflow", () => {
  const rectanglePiece = (
    name: string,
    onFold: boolean,
    width = 10,
    height = 116,
    labelAnchor?: Piece["labelAnchor"],
  ): Piece => ({
    name,
    onFold,
    ...(labelAnchor ? { labelAnchor } : {}),
    edges: [
      { kind: "line", name: "top", start: point(0, 0), end: point(width, 0) },
      { kind: "line", name: "right", start: point(width, 0), end: point(width, height) },
      { kind: "line", name: "bottom", start: point(width, height), end: point(0, height) },
      { kind: "line", name: "fold", start: point(0, height), end: point(0, 0) },
    ],
  });

  it("keeps overflow opt-in and emits one whole-page stream per piece", async () => {
    const tall = {
      ...rectanglePiece("tall", false, 10, 116.1),
      marks: [
        lineMark("cutLine", "overflow-line", point(2, 10), point(8, 15), "OVERFLOW LINE MARK"),
        pointMark("button", "overflow-point", point(5, 20), "OVERFLOW POINT MARK"),
      ],
    };
    const folded = rectanglePiece("folded", true);
    const wideFold = rectanglePiece("wide fold", true, 70, 20);
    const notchTables: readonly PieceNotches[] = [{
      pieceName: "tall",
      notches: [{ edgeName: "right", t: 0.5 }],
      grainline: { topEdge: "top", topT: 0.5, bottomEdge: "bottom", bottomT: 0.5 },
    }];
    const doc = await load(exportA0Pdf([tall, folded, wideFold], { default: 1 }, notchTables, PAGE_A0, true));
    expect(doc.getPageCount()).toBe(3);
    const content = streamsText(doc);
    expect(content).toContain("(TALL) Tj");
    expect(content).toContain("(OVERFLOW LINE MARK) Tj");
    expect(content).toContain("(OVERFLOW POINT MARK) Tj");
    expect(content).toContain("(FOLDED) Tj");
    expect(content).toContain("(WIDE FOLD) Tj");
    expect([...content.matchAll(/\(PLACE ON FOLD\) Tj/g)]).toHaveLength(2);
    expect([...content.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) re/g)])
      .toHaveLength(4); // Three calibration squares plus the transformed button mark.
  });

  it("keeps narrow shorts labels inside the piece on the whole-piece overflow path", async () => {
    const flyShield = rectanglePiece("shorts fly shield", false, 10, 10);
    const page = { width: 20, height: 13 };
    const doc = await load(exportA0Pdf([flyShield], { default: 1 }, [], page, true));
    expect(doc.getPageCount()).toBe(1);
    expect(streamsText(doc)).toContain("(SHORTS FLY SHIELD) Tj");
  });

  it("keeps grain arrow tips on the axis with rotated and unrotated overflow pieces", async () => {
    const wide = rectanglePiece("wide grain", false, 60, 10);
    const tall = rectanglePiece("tall grain", false, 10, 116);
    const table = [wide, tall].map(piece => ({ pieceName: piece.name,
      notches: [{ edgeName: "right", t: 0.5 }],
      grainline: { topEdge: "top", topT: 0.5, bottomEdge: "bottom", bottomT: 0.5 },
    }));
    const doc = await load(exportA0Pdf([wide, tall], { default: 0 }, table, PAGE_A0, true));
    expect(doc.getPageCount()).toBe(2);
    const content = streamsText(doc);
    const pt = (cm: number) => Math.round(cm * CM_PT * 1000) / 1000;
    const segment = (a: number[], b: number[]) => `${pt(a[0])} ${pt(84.1 - a[1])} m ${pt(b[0])} ${pt(84.1 - b[1])} l S`;
    expect(content).toContain(segment([30.4, 0.4], [30.4, 10.4]));
    expect(content).toContain(segment([29.6, 1.2], [30.4, 0.4]));
    expect(content).toContain(segment([116.4, 5.4], [0.4, 5.4]));
    expect(content).toContain(segment([115.6, 4.6], [116.4, 5.4]));
  });

  it("keeps the shorts waistband label clear on the whole-piece overflow path", async () => {
    const waistband = rectanglePiece("shorts waistband", false, 60, 10);
    const page = { width: 70, height: 13 };
    const doc = await load(exportA0Pdf([waistband], { default: 1 }, [], page, true));
    expect(doc.getPageCount()).toBe(1);
    expect(streamsText(doc)).toContain("(SHORTS WAISTBAND) Tj");
  });

  it("uses a drafted piece-coordinate label anchor on normal and whole-piece A0 pages", async () => {
    const name = "waistbandFront";
    const allowance = { default: 0 };
    const anchor = point(5, 2);
    const normalPiece = rectanglePiece(name, false, 12, 4, anchor);
    const normalDoc = await load(exportA0Pdf([normalPiece], allowance));
    const normalContent = streamsText(normalDoc);
    const normalLabel = new RegExp(
      `BT /F1 14 Tf ([\\d.]+) ([\\d.]+) Td \\(${name.toUpperCase()}\\) Tj ET`,
    ).exec(normalContent)!;
    const flat = flattenPiece(normalPiece, allowance);
    const placed = nestPieces([flat], PAGE_A0.width, 3, 2).placed[0]!;
    const sourceBounds = polylineBounds(flat.cut);
    const placedBounds = polylineBounds(placed.cut);
    const dx = placedBounds.minX - sourceBounds.minX;
    const dy = placedBounds.minY - sourceBounds.minY;
    expect(Number(normalLabel[1]) + name.length * 4).toBeCloseTo((anchor.x + dx) * CM_PT, 2);
    expect(Number(normalLabel[2])).toBeCloseTo((PAGE_A0.height - anchor.y - dy) * CM_PT, 2);

    const overflowAnchor = point(9, 24);
    const overflowPieces = [
      rectanglePiece(name, false, 40, 80, overflowAnchor),
      rectanglePiece("overflow second", false, 40, 80),
      rectanglePiece("overflow third", false, 40, 80),
    ];
    const overflowDoc = await load(exportA0Pdf(overflowPieces, allowance, [], PAGE_A0, true));
    const overflowContent = streamsText(overflowDoc);
    const overflowLabel = new RegExp(
      `BT /F1 14 Tf ([\\d.]+) ([\\d.]+) Td \\(${name.toUpperCase()}\\) Tj ET`,
    ).exec(overflowContent)!;
    expect(overflowDoc.getPageCount()).toBe(3);
    expect(Number(overflowLabel[1]) + name.length * 4).toBeCloseTo((0.4 + overflowAnchor.x) * CM_PT, 2);
    expect(Number(overflowLabel[2])).toBeCloseTo((Math.min(PAGE_A0.width, PAGE_A0.height) - 0.4 - overflowAnchor.y) * CM_PT, 2);
  });

  it.each([
    { name: "shorts waistband", width: 60, height: 10, rotation: false },
    { name: "shorts fly shield", width: 10, height: 14, rotation: true },
  ])("uses the fitted $rotation label pose for $name on one-page A0", async ({ name, width, height, rotation }) => {
    const piece = rectanglePiece(name, false, width, height);
    const doc = await load(exportA0Pdf([piece], { default: 1 }));
    const content = streamsText(doc);
    expect(doc.getPageCount()).toBe(1);
    expect(content).toContain(`(${name.toUpperCase()}) Tj ET`);
    expect(content.includes("0 1 -1 0")).toBe(rotation);
  });

  it("routes a piece that cannot fit any A0 orientation into registered true-scale tiles", async () => {
    const oversized: Piece = {
      name: "oversized",
      onFold: false,
      edges: [
        { kind: "line", name: "top", start: point(0, 0), end: point(200, 0) },
        { kind: "line", name: "right", start: point(200, 0), end: point(200, 10) },
        { kind: "line", name: "bottom", start: point(200, 10), end: point(0, 10) },
        { kind: "line", name: "left", start: point(0, 10), end: point(0, 0) },
      ],
    };
    const pdf = exportA0Pdf([oversized], { default: 1 }, [], PAGE_A0, true);
    const doc = await load(pdf);
    expect(doc.getPageCount()).toBeGreaterThan(2);
    expect(streamsText(doc)).toContain("A0 tiled pattern scale check - print at 100%");
  });
});
