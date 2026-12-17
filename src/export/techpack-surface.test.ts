// Tech-pack artwork section — validated with a REAL parser (pdf-lib): page
// counts come from the parsed document and row text from decoded streams.
import { describe, it, expect } from "vitest";
import { PDFDocument, PDFRawStream, StandardFonts } from "pdf-lib";
import { STANDARD_M, TEE } from "../drafting";
import { EMPTY_TRANSFORM, type ArtworkPlacement } from "../surface/placement";
import { PAGE_A4, PAGE_LETTER, pt } from "./pdf";
import { exportTechPack, exportTechPackV2, exportTechPackV2ForGradePlan } from "./techpack";

const placement = (overrides: Partial<ArtworkPlacement> = {}): ArtworkPlacement => ({
  id: "chest-print",
  kind: "print",
  pieceRole: "front",
  widthCm: 20,
  heightCm: 25,
  transform: EMPTY_TRANSFORM,
  zOrder: 0,
  sourceName: "tiger.svg",
  ...overrides,
});

async function load(text: string): Promise<PDFDocument> {
  return PDFDocument.load(new TextEncoder().encode(text), { updateMetadata: false });
}

function streamsText(doc: PDFDocument): string {
  const chunks: string[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) chunks.push(new TextDecoder().decode(obj.contents));
  }
  return chunks.join("\n");
}

describe("exportTechPack artwork section", () => {
  it("paginates an oversized direct-API style name without consuming every page header", async () => {
    const name = "W".repeat(6000);
    const pdf = exportTechPackV2(TEE, STANDARD_M, PAGE_A4, undefined, {}, [placement({ sourceName: "M".repeat(6000) })], name);
    const doc = await load(pdf);
    const content = streamsText(doc);
    expect(content).toContain("(Artwork placement)");
    expect(content).toContain("style name continued");
    const spans = [...content.matchAll(/BT \/F1 ([\d.]+) Tf ([\d.]+) ([\d.]+) Td \(((?:[^()\\]|\\.)*)\) Tj ET/g)];
    const sourceLines = spans.map(m => m[4].replace(/\\(.)/g, "$1"));
    const completeStyle = sourceLines.filter(line => line.startsWith("Style: ") || /^W+$/.test(line)).join("");
    expect(completeStyle).toBe(`Style: ${name}`);
    for (const span of spans.filter(m => m[4].includes("WW"))) {
      expect(+span[3]).toBeGreaterThanOrEqual(pt(1.5));
      expect(+span[3]).toBeLessThanOrEqual(pt(PAGE_A4.height - 1.5));
    }
    expect(content).toContain("chest-print");
  });
  it("stays a four-page document byte-identical without artwork", async () => {
    const plain = exportTechPack(TEE, STANDARD_M);
    const empty = exportTechPack(TEE, STANDARD_M, undefined, undefined, {}, [], "Classic tee");
    expect(empty).toBe(plain);
    expect((await load(empty)).getPageCount()).toBe(4);
  });

  it("keeps the full artwork placement appendix after the paginated overview", () => {
    const pdf = exportTechPackV2(TEE, STANDARD_M, undefined, undefined, {}, [placement()], "Summer");
    expect(pdf).toContain("(Artwork placement - Summer)");
    expect(pdf).toContain("(True scale artwork space. Shared across graded sizes.)");
  });

  it("appends a parsed placement page naming the artwork", async () => {
    const pdf = exportTechPack(TEE, STANDARD_M, undefined, undefined, {}, [placement()], "Classic tee");
    const doc = await load(pdf);
    expect(doc.getPageCount()).toBe(5);
    const content = streamsText(doc);
    expect(content).toContain("Artwork placement - Classic tee");
    expect(content).toContain("Shared across graded sizes");
    expect(content).toContain("chest-print");
    expect(content).toContain("front");
    expect(content).toContain("20.0 x 25.0 cm");
    expect(content).toContain("tiger.svg");
  });

  it("flags invalid entries instead of hiding them", async () => {
    const pdf = exportTechPack(
      TEE, STANDARD_M, undefined, undefined, {}, [placement({ widthCm: 0 })], "Scoop");
    const doc = await load(pdf);
    expect(doc.getPageCount()).toBe(5);
    expect(streamsText(doc)).toContain("INVALID");
  });

  it("reports broken transforms as unmeasurable poses", async () => {
    const pdf = exportTechPack(
      TEE, STANDARD_M, undefined, undefined, {},
      [
        { ...placement({ id: "null-transform" }), transform: null as unknown as ArtworkPlacement["transform"] },
        { ...placement({ id: "array-transform" }), transform: [] as unknown as ArtworkPlacement["transform"] },
      ],
      "Scoop");
    const doc = await load(pdf);
    expect(doc.getPageCount()).toBe(5);
    const content = streamsText(doc);
    expect(content).toContain("null-transform");
    expect(content).toContain("array-transform");
    expect(content.match(/unmeasurable pose/g)).toHaveLength(2);
  });

  it("escapes hostile placement text through the PDF string writer", async () => {
    const pdf = exportTechPack(
      TEE, STANDARD_M, undefined, undefined, {},
      [placement({ id: "a(b)c", pieceRole: "front\\back" })], "Scoop");
    const doc = await load(pdf);
    expect(doc.getPageCount()).toBe(5);
    expect(streamsText(doc)).toContain("a\\(b\\)c");
  });

  it("paginates long artwork sets without losing rows", async () => {
    const many = Array.from({ length: 40 }, (_, i) => placement({ id: `art-${i}` }));
    const doc = await load(exportTechPack(TEE, STANDARD_M, undefined, undefined, {}, many, "Scoop"));
    expect(doc.getPageCount()).toBe(6);
    const content = streamsText(doc);
    expect(content).toContain("art-0");
    expect(content).toContain("art-39");
  });
});

// ── long source / rights / ID text (C1 A19) ─────────────────────────────────

const MARGIN = 1.5;
const SUBTITLE = "True scale artwork space. Shared across graded sizes.";
const STYLE = "Summer capsule — limited rights-managed collaboration edition with an exceptionally long style name";
const RIGHTS = "Rights: Licensed CC BY-SA 4.0 — attribution “Studio Ørsted” required; source " +
  "https://example.org/archive/collections/2026/very-long-artwork-identifier/print-ready/front-panel/final-v12.svg" +
  "?download=1&checksum=sha256-0123456789abcdef0123456789abcdef0123456789abcdef";
const HUGE_ID = "W".repeat(400);
const GIANT_SOURCE = "M".repeat(6000);

/** Long-text fixture: rights/URL source, one huge uninterrupted ID, an invalid row, a row taller than a page, and many long rows. */
const longSurface: ArtworkPlacement[] = [
  placement({ id: "front-panel-hero", sourceName: RIGHTS }),
  placement({ id: HUGE_ID, sourceName: "" }),
  placement({ id: "bad-width", widthCm: 0, sourceName: RIGHTS }),
  placement({ id: "giant-source", sourceName: GIANT_SOURCE }),
  ...Array.from({ length: 30 }, (_, i) => placement({ id: `repeat-${i + 1}`, zOrder: i, sourceName: RIGHTS })),
];

// The writer's ASCII normalization of RIGHTS: em dash to "-", curly quotes and Ø to "?".
const RIGHTS_ASCII = "Rights: Licensed CC BY-SA 4.0 - attribution ?Studio ?rsted? required; source " +
  "https://example.org/archive/collections/2026/very-long-artwork-identifier/print-ready/front-panel/final-v12.svg" +
  "?download=1&checksum=sha256-0123456789abcdef0123456789abcdef0123456789abcdef";
const EXPECTED_ROWS = [
  `#1 front-panel-hero (print) - piece front - 20.0 x 25.0 cm at (0, 0) scale 1 rot 0 deg stack 0 - ${RIGHTS_ASCII}`,
  `#2 ${HUGE_ID} (print) - piece front - 20.0 x 25.0 cm at (0, 0) scale 1 rot 0 deg stack 0`,
  `#3 bad-width (print) - piece front - 0 x 25 cm at (0, 0) scale 1 rot 0 deg stack 0 - ${RIGHTS_ASCII} ` +
    "INVALID: Placement widthCm: enter a number above 0.",
  `#4 giant-source (print) - piece front - 20.0 x 25.0 cm at (0, 0) scale 1 rot 0 deg stack 0 - ${GIANT_SOURCE}`,
  ...Array.from({ length: 30 }, (_, i) =>
    `#${i + 5} repeat-${i + 1} (print) - piece front - 20.0 x 25.0 cm at (0, 0) scale 1 rot 0 deg stack ${i} - ${RIGHTS_ASCII}`),
];

interface Shown { readonly fontSize: number; readonly x: number; readonly y: number; readonly text: string }

function artworkPages(pdf: string): Shown[][] {
  return [...pdf.matchAll(/>>\nstream\n([\s\S]*?)\nendstream/g)]
    .map((match) => [...match[1]!.matchAll(/BT \/F1 ([\d.]+) Tf ([\d.]+) ([\d.]+) Td \(((?:[^()\\]|\\.)*)\) Tj ET/g)]
      .map((item) => ({
        fontSize: Number(item[1]), x: Number(item[2]), y: Number(item[3]), text: item[4]!.replace(/\\(.)/g, "$1"),
      })))
    .filter((items) => items.some((item) => item.text === SUBTITLE));
}

describe("artwork section with long source, rights and ID text", () => {
  for (const [name, page] of [["A4", PAGE_A4], ["Letter", PAGE_LETTER]] as const) {
    it(`wraps every line inside the ${name} margins and loses no character`, async () => {
      const pdf = exportTechPackV2(TEE, STANDARD_M, page, undefined, {}, longSurface, STYLE);
      const doc = await load(pdf);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const pages = artworkPages(pdf);
      expect(doc.getPageCount()).toBe([...pdf.matchAll(/\/Type \/Page\b/g)].length);
      expect(pages.length).toBeGreaterThan(3);

      for (const items of pages) {
        for (const item of items) {
          const right = item.x + font.widthOfTextAtSize(item.text.trimEnd(), item.fontSize);
          expect(item.x).toBeGreaterThanOrEqual(pt(MARGIN) - 0.01);
          expect(right, item.text).toBeLessThanOrEqual(pt(page.width - MARGIN) + 0.01);
          expect(item.y).toBeGreaterThanOrEqual(pt(MARGIN));
        }
        // Drawing order runs down the page; each baseline clears the line
        // above by at least its own font size, so the wrapped two-line title,
        // the subtitle and the rows never overlap.
        for (let i = 1; i < items.length; i++) {
          expect(items[i - 1]!.y - items[i]!.y).toBeGreaterThanOrEqual(items[i]!.fontSize);
        }
        const title = items.filter((item) => item.fontSize === 13).map((item) => item.text).join("");
        expect(title).toBe("Artwork placement - Summer capsule - limited rights-managed collaboration edition with an exceptionally long style name");
      }

      const rowLines = pages.map((items) => items.filter((item) => item.fontSize === 9 && item.text !== SUBTITLE));
      expect(rowLines.flat().map((item) => item.text).join("")).toBe(EXPECTED_ROWS.join(""));
      expect(rowLines.flat().filter((item) => item.text.startsWith("#") && item.x === pt(MARGIN))).toHaveLength(EXPECTED_ROWS.length);
      // The huge ID is split between characters on hanging-indent lines.
      expect(rowLines.flat().filter((item) => /^W+ ?$/.test(item.text) && item.x > pt(MARGIN)).length).toBeGreaterThan(3);
      // Only the row taller than a whole page continues across a page break,
      // and the next page names it; every other page begins at a row start.
      const markers = pages.flatMap((items) => items.filter((item) => item.fontSize === 8));
      expect(markers.length).toBeGreaterThan(0);
      expect(markers.every((item) => item.text === "(row #4 continued)")).toBe(true);
      pages.forEach((items, index) => {
        const firstRowLine = rowLines[index]![0]!;
        if (!items.some((item) => item.fontSize === 8)) expect(firstRowLine.text.startsWith("#")).toBe(true);
      });
    });
  }

  it("keeps the invalid-placement correction text in full", async () => {
    const pdf = exportTechPack(TEE, STANDARD_M, undefined, undefined, {}, [longSurface[2]!], "Scoop");
    const rows = artworkPages(pdf).flat().filter((item) => item.fontSize === 9 && item.text !== SUBTITLE);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.map((item) => item.text).join("")).toBe(EXPECTED_ROWS[2]!.replace("#3", "#1"));
  });

  it("leaves every writer byte-identical when the artwork set is empty", () => {
    const block = TEE.draft(STANDARD_M, {});
    const run = [{ label: "M", measurements: STANDARD_M, options: {}, block }];
    expect(exportTechPack(TEE, STANDARD_M, PAGE_LETTER, undefined, {}, [], STYLE)).toBe(exportTechPack(TEE, STANDARD_M, PAGE_LETTER));
    expect(exportTechPackV2(TEE, STANDARD_M, undefined, undefined, {}, [], STYLE)).toBe(exportTechPackV2(TEE, STANDARD_M));
    expect(exportTechPackV2ForGradePlan(TEE, run, undefined, undefined, [], STYLE, "M"))
      .toBe(exportTechPackV2ForGradePlan(TEE, run, undefined, undefined, [], "", "M"));
  });
});
