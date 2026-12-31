import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts, type PDFFont } from "pdf-lib";
import { helveticaWidthPt, pdfAscii, wrapHelvetica } from "./pdf-text";

// pdf-lib ships its own copy of the standard Helvetica metrics: an independent
// oracle for the width table rather than a restatement of it.
async function helvetica(): Promise<PDFFont> {
  return (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
}

const PRINTABLE = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");

describe("pdfAscii", () => {
  it("folds the typographic marks the writers use and replaces every other non-printable code point", () => {
    expect(pdfAscii("HPS–hem — 2×3")).toBe("HPS-hem - 2x3");
    expect(pdfAscii("café\tβ🎨")).toBe("caf????");
    expect(pdfAscii(PRINTABLE)).toBe(PRINTABLE);
  });
});

describe("helveticaWidthPt", () => {
  it("matches the published Helvetica advance width of every printable ASCII character", async () => {
    const font = await helvetica();
    for (const ch of PRINTABLE) {
      expect(helveticaWidthPt(ch, 9), JSON.stringify(ch)).toBeCloseTo(font.widthOfTextAtSize(ch, 9), 9);
    }
    expect(helveticaWidthPt("WM@", 10)).toBeCloseTo(9.44 + 8.33 + 10.15, 9);
  });
});

describe("wrapHelvetica", () => {
  it("returns one line for empty or space-only text", () => {
    expect(wrapHelvetica("", 9, 100)).toEqual([""]);
    expect(wrapHelvetica("   ", 9, 1)).toEqual(["   "]);
  });

  it("breaks between words, keeping the break space so lines rejoin exactly", () => {
    // "aaaa " is 4 x 5.004 + 2.502 pt at 9 pt; two words fit in 45 pt, three do not.
    const lines = wrapHelvetica("aaaa bbbb cccc  dddd", 9, 45);
    expect(lines).toEqual(["aaaa bbbb ", "cccc  dddd"]);
    expect(lines.join("")).toBe("aaaa bbbb cccc  dddd");
  });

  it("splits an uninterrupted token wider than a line between characters without dropping any", async () => {
    const font = await helvetica();
    const token = "W".repeat(150);
    const lines = wrapHelvetica(`id ${token} end`, 9, 200, 150);
    expect(lines.join("")).toBe(`id ${token} end`);
    expect(lines[0]).toBe("id ");
    lines.forEach((line, index) => {
      expect(font.widthOfTextAtSize(line.trimEnd(), 9)).toBeLessThanOrEqual(index === 0 ? 200 : 150);
    });
    // 150 pt holds floor(150 / 8.496) = 17 W glyphs per continuation line.
    expect(lines.slice(1, -1).every((line) => line === "W".repeat(17))).toBe(true);
    expect(lines[lines.length - 1]).toBe(`${"W".repeat(150 % 17)} end`);
  });

  it("always makes progress when a single glyph is wider than the line", () => {
    expect(wrapHelvetica("@@", 9, 1)).toEqual(["@", "@"]);
  });
});
