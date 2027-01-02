import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { FITTED, JOGGER, SKIRT, STANDARD_M, TANK, TEE, POLO, TROUSER, WOVEN_SHIRT, STRETCH_FABRICS, blockPieces, rolePiece, sampleSpec, type Block } from "../drafting";
import { PAGE_A4, PAGE_LETTER, pt } from "./pdf";
import { exportTechPack, exportTechPackV2, exportTechPackV2ForGradePlan, exportTechPackV2ForSelectedSize, pdfString, techPackReadingForGradePlan } from "./techpack";
import type { ArtworkPlacement } from "../surface/placement";
import { placementPagesForPack } from "./surface-placement-pdf";
import { placementReference } from "./surface-placement-reference";

// ── pdfString ─────────────────────────────────────────────────────────────────

describe("pdfString", () => {
  it("escapes the PDF string metacharacters \\ ( )", () => {
    expect(pdfString("a(b)c\\d")).toBe("a\\(b\\)c\\\\d");
  });

  it("folds typographic dashes and the times sign to ASCII", () => {
    expect(pdfString("HPS–hem")).toBe("HPS-hem");
    expect(pdfString("A—B")).toBe("A-B");
    expect(pdfString("2×3")).toBe("2x3");
  });

  it("replaces other non-ASCII (and control) characters with '?'", () => {
    expect(pdfString("café")).toBe("caf?"); // é → ?
    expect(pdfString("a\tb")).toBe("a?b"); // tab (control) → ?
  });

  it("passes plain printable ASCII through untouched", () => {
    expect(pdfString("Body chest 42.0")).toBe("Body chest 42.0");
  });
});

// ── exportTechPack ────────────────────────────────────────────────────────────

describe("exportTechPack", () => {
  const pdf = exportTechPack(TEE, STANDARD_M);

  it("writes all Polo POMs, pieces, stabilizer, and construction into its tech pack", () => {
    const poloPdf = exportTechPack(POLO, STANDARD_M);
    for (const pom of POLO.poms) expect(poloPdf).toContain(`(${pdfString(pom.label)})`);
    expect(poloPdf).toContain("Lightweight knit fusible stabilizer");
    expect(poloPdf).toContain("BUTTON PLACKET");
    expect(poloPdf).toContain("OUTER COLLAR STAND");
  });

  it("uses a fabric-aware Tank BOM when a woven fabric is selected", () => {
    const woven = STRETCH_FABRICS.find((f) => f.name === "Cotton woven")!;
    const tankPdf = exportTechPack(TANK, STANDARD_M, undefined, woven);
    expect(tankPdf).toContain("Cotton woven, main");
    expect(tankPdf).toContain("Self-fabric binding");
  });

  it("keeps the knit Tank BOM when a knit fabric is selected", () => {
    const knit = STRETCH_FABRICS.find((f) => f.name === "Cotton jersey")!;
    expect(exportTechPack(TANK, STANDARD_M, undefined, knit)).toContain("Cotton jersey");
  });

  it("is a valid PDF with header, xref, trailer and EOF", () => {
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("xref");
    expect(pdf).toContain("trailer");
    expect(pdf).toContain("/Root 1 0 R");
    expect(pdf).toContain("%%EOF");
  });

  it("is exactly four pages: sketch, spec, BOM/construction, fit record", () => {
    expect(pdf).toContain("/Count 4");
    const pages = [...pdf.matchAll(/\/Type \/Page[^s]/g)];
    expect(pages.length).toBe(4);
  });

  it("titles the sketch with the garment label", () => {
    expect(pdf).toContain("(Tee - Tech Pack)");
  });

  it("labels every drafted piece on the sketch", () => {
    const block = TEE.draft(STANDARD_M);
    for (const name of [rolePiece(block, "front").name, rolePiece(block, "back").name, rolePiece(block, "sleeve").name]) {
      expect(pdf).toContain(`(${name.toUpperCase()})`);
    }
  });

  it("prints the spec table with every POM label and the size columns", () => {
    for (const pom of TEE.poms) {
      // labels may contain ( ) and dashes, so compare against the escaped form
      expect(pdf).toContain(`(${pdfString(pom.label)})`);
    }
    for (const sz of TEE.sizes) expect(pdf).toContain(`(${sz.label})`);
  });

  it("prints the BOM rows and numbered construction steps", () => {
    for (const row of TEE.techPack.bom) {
      expect(pdf).toContain(`(${pdfString(row.material)})`);
    }
    expect(pdf).toContain("Bill of Materials");
    expect(pdf).toContain("Construction");
    expect(pdf).toContain(`(1. ${pdfString(TEE.techPack.construction[0])})`);
  });

  it("prints the Tee-only shoulder stabilizer instruction and BOM role", () => {
    const stabilizer = {
      material: "Knit-compatible stabilizing tape",
      placement: "Shoulder seams",
      qty: "2 lengths",
    };
    const preparation = "Test the knit-compatible stabilizing tape on a fabric offcut and cut two lengths to match the drafted shoulder seams.";
    const instruction = "Join the shoulder seams, front to back, stabilizing each seam with the tape during sewing.";
    const teePdf = exportTechPack(TEE, STANDARD_M);
    const selectedSizePdf = exportTechPackV2ForSelectedSize(TEE, {
      label: "M",
      measurements: STANDARD_M,
      options: {},
      block: TEE.draft(STANDARD_M, {}),
    });

    expect(TEE.techPack.bom).toContainEqual(stabilizer);
    const preparationLine = "(2. " + pdfString(preparation) + ")";
    const instructionLine = "(3. " + pdfString(instruction) + ")";
    expect(teePdf).toContain(preparationLine);
    expect(teePdf).toContain(instructionLine);
    expect(teePdf.indexOf(preparationLine)).toBeLessThan(teePdf.indexOf(instructionLine));
    expect(teePdf).toContain("(" + pdfString(stabilizer.material) + ")");
    expect(teePdf).toContain("(" + pdfString(stabilizer.placement) + ")");
    expect(teePdf).toContain("(" + pdfString(stabilizer.qty) + ")");

    const selectedSizeText = pageStreams(selectedSizePdf).flatMap(shownText).join(" ").replace(/\s+/g, " ");
    const preparationIndex = selectedSizeText.indexOf(`2. ${preparation}`);
    const instructionIndex = selectedSizeText.indexOf(`3. ${instruction}`);
    expect(preparationIndex).toBeGreaterThanOrEqual(0);
    expect(instructionIndex).toBeGreaterThan(preparationIndex);
    expect(selectedSizeText).toContain(stabilizer.material);
    expect(selectedSizeText).toContain(stabilizer.placement);
    expect(selectedSizeText).toContain(stabilizer.qty);

    expect(FITTED.techPack.bom).not.toContainEqual(stabilizer);
    expect(TANK.techPack.bom).not.toContainEqual(stabilizer);
  });

  it("draws the sketch outlines as stroked paths", () => {
    expect(pdf).toContain(" m ");
    expect(pdf).toContain(" l ");
    expect(pdf).toContain(" h S");
  });

  it("works for the fitted garment and includes its dart construction step", () => {
    const fit = exportTechPack(FITTED, STANDARD_M);
    expect(fit.startsWith("%PDF-1.4")).toBe(true);
    expect(fit).toContain("(Darted tee - Tech Pack)");
    expect(fit).toContain("(2. Sew the bust darts; press them toward the hem.)");
  });

  it("honours a custom page size", () => {
    const letter = exportTechPack(TEE, STANDARD_M, PAGE_LETTER);
    expect(letter.startsWith("%PDF-1.4")).toBe(true);
    expect(letter).toContain("%%EOF");
  });

  it("uses live woven-shirt options for the BOM while preserving the drafted sample", () => {
    const pdf = exportTechPack(WOVEN_SHIRT, STANDARD_M, undefined, undefined, { buttonCount: 6 });
    expect(pdf).toContain("(6 front + 1 stand)");
    expect(pdf).toContain("(Woven shirt - Tech Pack)");
    expect(pdf).toContain("(WOVEN BUTTON PLACKET)");
  });
});

// ── grade-plan PDF inspection helpers ─────────────────────────────────────────

/** Each page's content stream in page order; this writer never compresses them. */
function pageStreams(pdf: string): string[] {
  return [...pdf.matchAll(/>>\nstream\n([\s\S]*?)\nendstream/g)].map((match) => match[1]!);
}

/** The strings a content stream shows, in drawing order, with PDF escapes removed. */
function shownText(stream: string): string[] {
  return [...stream.matchAll(/\(((?:[^()\\]|\\.)*)\) Tj/g)].map((match) => match[1]!.replace(/\\(.)/g, "$1"));
}

function positionedText(stream: string): { fontSize: number; x: number; y: number; text: string }[] {
  return [...stream.matchAll(/BT \/F1 ([\d.]+) Tf ([\d.]+) ([\d.]+) Td \(((?:[^()\\]|\\.)*)\) Tj ET/g)]
    .map((match) => ({
      fontSize: Number(match[1]), x: Number(match[2]), y: Number(match[3]),
      text: match[4]!.replace(/\\(.)/g, "$1"),
    }));
}

/** A label as the ASCII-only writer shows it (dashes folded, escapes removed). */
const shown = (value: string): string => pdfString(value).replace(/\\(.)/g, "$1");

async function parsedPageCount(pdf: string): Promise<number> {
  return (await PDFDocument.load(new TextEncoder().encode(pdf), { updateMetadata: false })).getPageCount();
}

describe("techPackReadingForGradePlan", () => {
  const run = ["S", "M", "L"].map((label, index) => {
    const measurements = { ...STANDARD_M, chest: 96 + index * 6 };
    return { label, measurements, options: {}, block: TEE.draft(measurements, {}) };
  });

  it("gives the declared sizes as columns, the drawn measurements per size, and null for an approved not-applicable cell", () => {
    const reading = techPackReadingForGradePlan(TEE, run, undefined, "m", [
      { sizeLabel: "L", pomLabel: "Body chest (finished)", reason: "Not included in this product size." },
    ]);
    expect(reading.sizes).toEqual(["S", "M", "L"]);
    expect(reading.base.label).toBe("M");
    const chest = reading.rows.find((row) => /chest/i.test(row.label))!;
    expect(chest.values[0]).toBeLessThan(chest.values[1]!);
    // The approved exception is the L column of the chest row, and only that cell.
    expect(chest.values[2]).toBeNull();
    expect(reading.rows.filter((row) => row.values.some((value) => value === null))).toHaveLength(1);
    // The PDF reads through the same function, so it cannot disagree with it.
    const pdf = exportTechPackV2ForGradePlan(TEE, run, undefined, undefined, [], "Style", "M", [
      { sizeLabel: "L", pomLabel: "Body chest (finished)", reason: "Not included in this product size." },
    ]);
    expect(pdf).toContain("Point-of-measure exceptions");
  });

  it("names a missing base or an exception that matches no declared size", () => {
    expect(() => techPackReadingForGradePlan(TEE, run, undefined, "XL")).toThrow("approved base size is missing");
    expect(() => techPackReadingForGradePlan(TEE, run, undefined, "M", [{ sizeLabel: "XL", pomLabel: "Body chest (finished)", reason: "x" }]))
      .toThrow("does not match a declared size and POM");
    expect(() => techPackReadingForGradePlan(TEE, [], undefined, "M")).toThrow("non-empty grade-plan run");
  });
});

describe("exportTechPackV2ForGradePlan", () => {
  it("requires a non-empty run containing its declared base and supports each recipe BOM path", () => {
    const block = TEE.draft(STANDARD_M, {});
    const size = { label: "M", measurements: STANDARD_M, options: {}, block };
    expect(() => exportTechPackV2ForGradePlan(TEE, [])).toThrow("non-empty grade-plan run");
    expect(() => exportTechPackV2ForGradePlan(TEE, [size], undefined, undefined, [], "", "L"))
      .toThrow("approved base size is missing");
    const wovenBlock = WOVEN_SHIRT.draft(STANDARD_M, { buttonCount: 6 });
    const woven = exportTechPackV2ForGradePlan(WOVEN_SHIRT, [
      { label: "M", measurements: STANDARD_M, options: { buttonCount: 6 }, block: wovenBlock },
    ], undefined, STRETCH_FABRICS[0], [], "", "M");
    expect(woven).toContain("(6 front + 1)");
    const tankBlock = TANK.draft(STANDARD_M, {});
    const wovenTank = exportTechPackV2ForGradePlan(TANK, [
      { label: "M", measurements: STANDARD_M, options: {}, block: tankBlock },
    ], undefined, STRETCH_FABRICS.find((fabric) => fabric.family === "woven"), [], "", "M");
    expect(wovenTank).toContain("Self-fabric binding");
    const baseOnlyRecipe = { ...TEE, techPackForFabric: undefined, techPackForOptions: undefined };
    const baseOnly = exportTechPackV2ForGradePlan(baseOnlyRecipe, [size], undefined, undefined, [], "", "M");
    expect(baseOnly).toContain("(Tee - M - Pattern Piece Overview");
  });

  it("prints each approved not-applicable POM reason in the whole-run document", () => {
    const block = TEE.draft(STANDARD_M, {});
    const output = exportTechPackV2ForGradePlan(TEE, [
      { label: "M", measurements: STANDARD_M, options: {}, block },
      { label: "L", measurements: STANDARD_M, options: {}, block },
    ], undefined, undefined, [], "Test style", "M", [
      { sizeLabel: "L", pomLabel: "Body chest (finished)", reason: "Not included in this product size." },
    ]);
    const visibleText = shownText(pageStreams(output).join("\n")).join("\n");
    expect(output).toContain("Point-of-measure exceptions");
    expect(visibleText).toContain("L - Body chest (finished)");
    expect(visibleText).toContain("Reason: Not included in this product size.");
  });

  it("paginates large plan size ranges and wraps long custom labels and exception reasons", () => {
    const run = Array.from({ length: 12 }, (_, index) => {
      const label = `Custom size ${String(index + 1).padStart(2, "0")} Long label`;
      const measurements = { ...STANDARD_M, chest: 100 + index * 0.125 };
      return { label, measurements, options: {}, block: TEE.draft(measurements, {}) };
    });
    const longReason = "This POM is intentionally not applicable under the documented construction and body-size relationship. ".repeat(3);
    const output = exportTechPackV2ForGradePlan(TEE, run, undefined, undefined, [], "Test style", run[0]!.label, [
      { sizeLabel: run[11]!.label, pomLabel: "Body chest (finished)", reason: longReason },
    ]);
    expect(output).toContain(pdfString("Measurement Spec (cm)"));
    expect(output).toContain("Custom size 01");
    expect(output).toContain("Custom size 12");
    expect(output).toContain(pdfString("not applicable under the documented construction"));
    // Size 11's finished chest is authored as 100 + 10 x 0.125 + 10 ease; size
    // 12's chest is approved not-applicable, so it prints N/A instead of 111.375.
    expect(output).toContain("(111.25)");
    expect(output).not.toContain("(111.375)");
    expect(output).toContain("(N/A)");
    expect(Number(output.match(/\/Count (\d+)/)?.[1])).toBeGreaterThan(12);
  });

  it("covers empty POM tables, row pagination, and optional tolerances in the grade-plan spec", () => {
    const block = TEE.draft(STANDARD_M, {});
    const size = { label: "S", measurements: STANDARD_M, options: {}, block };
    const withoutPoms = { ...TEE, poms: [] };
    const emptyTable = exportTechPackV2ForGradePlan(withoutPoms, [size], undefined, undefined, [], "", "S");
    expect(emptyTable).toContain("/Count");

    const denseRecipe = {
      ...TEE,
      poms: Array.from({ length: 1_400 }, (_, index) => ({
        label: `Measurement ${index + 1}`,
        measure: TEE.poms[0]!.measure,
        ...(index === 0 ? {} : { tolerance: 1.25 }),
      })),
    };
    const paginatedTable = exportTechPackV2ForGradePlan(denseRecipe, [size], undefined, undefined, [], "", "S");
    const specHeaders = [...paginatedTable.matchAll(/Measurement Spec[^\n]+/g)]
      .map(([header]) => header!).filter((header) => header.includes("size columns"));
    expect(specHeaders.some((header) => /1\/\d+/.test(header))).toBe(true);
    expect(specHeaders.some((header) => /2\/\d+/.test(header))).toBe(true);
    expect(paginatedTable).toContain("(-)");
    expect(paginatedTable).toContain("(1.3)");
  });

  const chestPom = TEE.poms.find((pom) => pom.label === "Body chest (finished)")!;
  // Stand-in for an approved semantic edit: the supplied base block is NOT what
  // recipe.draft(measurements, options) produces for the size it is paired with.
  const editedBlock = TEE.draft({ ...STANDARD_M, chest: 100.123, shoulderWidth: 45.678 }, {});
  const editedSize = { label: "M", measurements: STANDARD_M, options: {}, block: editedBlock };

  it("prints an approved not-applicable POM as N/A, never measures it, and keeps its full reason", async () => {
    const run = ["S", "M", "L"].map((label, index) => {
      const measurements = { ...STANDARD_M, chest: 96 + index * 4 };
      return { label, measurements, options: {}, block: TEE.draft(measurements, {}) };
    });
    const notApplicableBlock = run[0]!.block;
    const measured: Block[] = [];
    const guarded = {
      ...TEE,
      poms: TEE.poms.map((pom) => pom === chestPom ? {
        ...pom,
        measure: (block: Block): number => {
          measured.push(block);
          if (block === notApplicableBlock) throw new Error("measured an approved not-applicable POM");
          return pom.measure(block);
        },
      } : pom),
    };
    const reason = "At this size the chest point sits on a separate yoke (construction note 4), " +
      "so the body-panel POM does not exist; measure the yoke seam instead and record it on the yoke spec.";
    const pdf = exportTechPackV2ForGradePlan(guarded, run, undefined, undefined, [], "Test style", "S", [
      { sizeLabel: "S", pomLabel: chestPom.label, reason },
    ]);
    // Measured once per applicable size; the Fit Record reuses the base column.
    expect(measured).toHaveLength(2);
    expect(measured[0]).toBe(run[1]!.block);
    expect(measured[1]).toBe(run[2]!.block);

    const streams = pageStreams(pdf);
    expect(await parsedPageCount(pdf)).toBe(streams.length);
    const note = "N/A = approved not-applicable POM; its full reason is on the Point-of-measure exceptions page.";

    const spec = shownText(streams.find((stream) => stream.includes("size columns 1-3"))!);
    expect(spec).toContain(note);
    const modeledChestLabel = "Modeled chest circumference";
    const specRow = spec.indexOf(modeledChestLabel);
    expect(spec.slice(specRow, specRow + 5)).toEqual([
      modeledChestLabel, "1.3", "N/A", String(chestPom.measure(run[1]!.block)), String(chestPom.measure(run[2]!.block)),
    ]);

    const fitStream = streams.find((stream) => stream.includes("(Tee - S - Fit Record)"))!;
    const fit = shownText(fitStream);
    expect(fit).toContain(note);
    const fitRow = fit.indexOf(chestPom.label);
    expect(fit.slice(fitRow, fitRow + 4)).toEqual([chestPom.label, "1.3", "N/A", "Not applicable"]);
    // Rules: 3 header blanks + 2 separators + an Actual/Pass pair for each APPLICABLE POM only.
    expect(ruleEndpoints(fitStream)).toHaveLength(3 + 2 + 2 * (TEE.poms.length - 1));

    const exceptions = shownText(streams.find((stream) => stream.includes("(Point-of-measure exceptions)"))!);
    expect(exceptions).toContain(`S - ${chestPom.label} - NOT APPLICABLE`);
    const reasonStart = exceptions.findIndex((line) => line.startsWith("Reason: "));
    expect(exceptions.length - reasonStart).toBeGreaterThan(1); // wrapped, not truncated
    expect(exceptions.slice(reasonStart).join(" ")).toBe(`Reason: ${reason}`);
  });

  it("prints the Fit Record raw from the supplied edited base block instead of a rounded fresh redraft", async () => {
    const pdf = exportTechPackV2ForGradePlan(TEE, [editedSize], undefined, undefined, [], "", "M");
    const streams = pageStreams(pdf);
    expect(await parsedPageCount(pdf)).toBe(streams.length);
    const fit = shownText(streams.find((stream) => stream.includes("(Tee - M - Fit Record)"))!);
    const spec = shownText(streams.find((stream) => stream.includes("size columns 1-1"))!);
    for (const pom of TEE.poms) {
      const raw = String(pom.measure(editedBlock));
      expect(fit[fit.indexOf(shown(pom.label)) + 2]).toBe(`${raw} cm`);
      const displayLabel = pom.label === "Body chest (finished)" ? "Modeled chest circumference" : pom.label;
      expect(spec[spec.indexOf(shown(displayLabel)) + 2]).toBe(raw);
    }
    const printed = (label: string): number => Number(fit[fit.indexOf(label) + 2]!.replace(/ cm$/, ""));
    // Independent oracle from the authored edit inputs: derive() drafts the
    // chest half as (chest + ease) / 4 and the shoulder half as width / 2
    // (asserted for the tee in src/drafting/pom.test.ts).
    expect(printed("Body chest (finished)")).toBeCloseTo(100.123 + 10, 4);
    expect(printed("Across shoulder")).toBeCloseTo(45.678, 4);
    // The previous path, sampleSpec() on a fresh redraft, printed these unedited 0.1 cm values.
    for (const predicted of sampleSpec(TEE, STANDARD_M)) {
      if (predicted.label === "Body chest (finished)" || predicted.label === "Across shoulder") {
        expect(fit).not.toContain(`${predicted.value.toFixed(1)} cm`);
      }
    }
  });

  it("keeps the wider exact-value Fit Record inside both supported page sizes", () => {
    for (const page of [PAGE_A4, PAGE_LETTER]) {
      const pdf = exportTechPackV2ForGradePlan(TEE, [editedSize], page, undefined, [], "", "M");
      const fitStream = pageStreams(pdf).find((stream) => stream.includes("(Tee - M - Fit Record)"))!;
      const rightEdge = pt(page.width - 1.5);
      for (const { x1, x2 } of ruleEndpoints(fitStream)) {
        expect(x1).toBeGreaterThanOrEqual(0);
        expect(x2).toBeLessThanOrEqual(rightEdge);
      }
      // Helvetica digits advance 0.556 em: every raw 9 pt value clears the 4.2 cm Predicted column.
      for (const pom of TEE.poms) {
        expect(`${String(pom.measure(editedBlock))} cm`.length * 9 * 0.556).toBeLessThan(pt(4.2));
      }
    }
  });

  it("prints spec values that match an independently authored nonlinear digital fixture", () => {
    // Synthetic digital fixture only: no population chart, sample, or physical
    // fit claim. Inputs step nonlinearly (chest +6.125 then +8.375 cm; shoulder
    // +1.5 then +2.25 cm). Expected POMs are authored by hand from those inputs
    // via derive() (finished chest = chest + ease; across shoulder = shoulder
    // width, both asserted in src/drafting/pom.test.ts) — never read back from
    // the drafted geometry.
    const authored = [
      { label: "S", chest: 94, shoulderWidth: 43.5, finishedChest: 104, acrossShoulder: 43.5 },
      { label: "M", chest: 100.125, shoulderWidth: 45, finishedChest: 110.125, acrossShoulder: 45 },
      { label: "L", chest: 108.5, shoulderWidth: 47.25, finishedChest: 118.5, acrossShoulder: 47.25 },
    ];
    expect(STANDARD_M.ease).toBe(10);
    const run = authored.map(({ label, chest, shoulderWidth }) => {
      const measurements = { ...STANDARD_M, chest, shoulderWidth };
      return { label, measurements, options: {}, block: TEE.draft(measurements, {}) };
    });
    const pdf = exportTechPackV2ForGradePlan(TEE, run, undefined, undefined, [], "Synthetic digital fixture", "M");
    const specStream = pageStreams(pdf).find((stream) => stream.includes("size columns 1-3"))!;
    const spec = shownText(specStream);
    const positioned = positionedText(specStream);
    const printedRow = (label: string): number[] => {
      const row = spec.indexOf(label);
      return spec.slice(row + 2, row + 5).map(Number);
    };
    const chest = printedRow("Modeled chest circumference");
    const across = printedRow("Across shoulder");
    expect(chest).toHaveLength(3);
    expect(across).toHaveLength(3);
    authored.forEach((size, index) => {
      expect(chest[index]).toBeCloseTo(size.finishedChest, 4);
      expect(across[index]).toBeCloseTo(size.acrossShoulder, 4);
    });
    const colW = (PAGE_A4.width - 3 - 7.5 - 2) / 3;
    const colStarts = [0, 1, 2].map((index) => pt(1.5 + 7.5 + 2 + index * colW));
    for (const [sizeIndex, size] of run.entries()) {
      for (const pom of TEE.poms) {
        const rawValue = String(pom.measure(size.block));
        const cell = positioned.find((entry) => entry.text === rawValue
          && Math.abs(entry.x - colStarts[sizeIndex]!) < 0.002);
        expect(cell, `${pom.label} / ${size.label} must be placed in its own column`).toBeDefined();
        // Includes a safety margin and a conservative Helvetica glyph-width
        // upper bound, so exact text cannot intrude into the next size column.
        expect(rawValue.length * cell!.fontSize * 0.6).toBeLessThanOrEqual(pt(colW - 0.15));
      }
    }
  });

  it("rejects a not-applicable exception that names no declared size or recipe POM", () => {
    const exportWith = (sizeLabel: string, pomLabel: string): string => exportTechPackV2ForGradePlan(TEE, [editedSize],
      undefined, undefined, [], "", "M", [{ sizeLabel, pomLabel, reason: "Not part of this style." }]);
    expect(() => exportWith("XL", chestPom.label)).toThrow("does not match a declared size and POM");
    expect(() => exportWith("M", "Not a recipe POM")).toThrow("does not match a declared size and POM");
  });
});

describe("exportTechPackV2ForSelectedSize", () => {

  it("writes one selected size and labels the Fit Record as digital and physically unvalidated", async () => {
    const size = {
      label: "M",
      measurements: STANDARD_M,
      options: {},
      block: TEE.draft(STANDARD_M, {}),
    };
    const output = exportTechPackV2ForSelectedSize(TEE, size);
    const streams = pageStreams(output);
    expect(await parsedPageCount(output)).toBe(4);
    const bomPage = streams.find((stream) => shownText(stream).some((line) => line.startsWith("Bill of Materials - M")))!;
    const bomText = shownText(bomPage).join(" ");
    expect(bomText).toContain("Draft estimates only; this is not a production BOM.");
    expect(bomText).toContain("fabric specification/lot, usable width, layout/yield");
    expect(bomText).toContain("shrinkage, and required notions");
    expect(bomText).toContain("before purchase or production.");
    for (const row of TEE.techPack.bom) expect(bomText).toContain(row.qty);
    expect(streams[0]).toContain("Tee - M - Pattern Piece Overview");
    const specText = shownText(streams[1]!).join("\n");
    expect(specText).toContain("M");
    expect(["XS", "S", "M", "L", "XL"].filter((label) => specText.split("\n").includes(label)))
      .toEqual(["M"]);
    const fitStream = streams.find((stream) => stream.includes("Fit Record"))!;
    const fitText = shownText(fitStream);
    const highPrecisionValues = TEE.poms.map((pom) => pom.measure(size.block))
      .filter((value) => /\.\d{2,}$/.test(String(value)));
    expect(highPrecisionValues).toHaveLength(3);
    for (const value of highPrecisionValues) {
      const exact = String(value);
      const rounded = value.toFixed(1);
      expect(specText).toContain(rounded);
      expect(specText).not.toContain(exact);
      expect(fitText).toContain(`${rounded} cm`);
      expect(fitText).not.toContain(`${exact} cm`);
    }
    expect(fitText).toContain("Digital draft only; physical fit has not been validated.");
    expect(fitText).toContain("Actual");
    expect(fitText).toContain("Pass?");
    const positioned = positionedText(fitStream);
    const actualX = pt(1.5 + 7.5 + 2 + 2.4);
    const passX = pt(1.5 + 7.5 + 2 + 2.4 + 3.2 + 0.6);
    expect(positioned.filter((entry) => Math.abs(entry.x - actualX) < 0.001).map((entry) => entry.text))
      .toEqual(["Actual"]);
    expect(positioned.filter((entry) => Math.abs(entry.x - passX) < 0.001).map((entry) => entry.text))
      .toEqual(["Pass?"]);
  });

  it("uses fabric-specific, option-specific, and base Tech Pack data for one selected size", () => {
    const size = {
      label: "M", measurements: STANDARD_M, options: {}, block: TANK.draft(STANDARD_M, {}),
    };
    const woven = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton woven")!;
    const wovenOutput = exportTechPackV2ForSelectedSize(TANK, size, undefined, woven);
    const wovenBom = pageStreams(wovenOutput).find((stream) =>
      shownText(stream).some((line) => line.startsWith("Bill of Materials - M")))!;
    expect(shownText(wovenBom).join(" ")).toContain("Cotton woven, main");

    const baseOnlyTank = { ...TANK, techPackForFabric: undefined, techPackForOptions: undefined };
    const baseOutput = exportTechPackV2ForSelectedSize(baseOnlyTank, size);
    const baseBom = pageStreams(baseOutput).find((stream) =>
      shownText(stream).some((line) => line.startsWith("Bill of Materials - M")))!;
    expect(shownText(baseBom).join(" ")).toContain(TANK.techPack.bom[0]!.qty);
  });
});

describe("readable draft tech pack", () => {
  it("prints the N03 size qualifier and measurement-only worksheet without inherited tolerances", () => {
    const note = "Generic Tank size values are not a validated N03 grade. No sewn tolerance is specified or validated.";
    const n03TechPack = {
      ...TANK.techPack,
      measurementSpecNote: note,
      measurementSpecToleranceColumn: false,
      fitRecordStatusNote: "Digital N03 back-armhole cut-in is an InfiniDrip software setting. Physical fit has not been validated.",
      fitRecordPassColumn: false,
      fitRecordToleranceColumn: false,
      fitRecordTitle: "Measurement Worksheet",
    };
    const n03Recipe = {
      ...TANK,
      label: "Racerback Tank",
      poms: TANK.poms.map((pom) => ({ ...pom, tolerance: undefined })),
      techPack: n03TechPack,
      techPackForOptions: () => n03TechPack,
      techPackForFabric: undefined,
    };
    const size = {
      label: "M",
      measurements: STANDARD_M,
      options: {},
      block: TANK.draft(STANDARD_M, {}),
    };
    const outputs = [
      exportTechPack(n03Recipe, STANDARD_M),
      exportTechPackV2(n03Recipe, STANDARD_M),
      exportTechPackV2ForSelectedSize(n03Recipe, size),
    ];

    for (const output of outputs) {
      const streams = pageStreams(output);
      const spec = shownText(streams[1]!).join(" ");
      const worksheet = streams.find((stream) => stream.includes("Measurement Worksheet"))!;
      const worksheetText = shownText(worksheet).join(" ");
      expect(spec).toContain(note);
      expect(spec).not.toContain("Tol +/-");
      expect(output).not.toContain("(1.3)");
      expect(worksheetText).toContain("Measurement-only worksheet");
      expect(worksheetText).toContain("no sewn tolerance");
      expect(worksheetText).not.toContain("Pass?");
      expect(worksheetText).not.toContain("Tol +/-");
    }
  });

  it("spaces grade-plan measurement notes with and without an approved N/A POM", () => {
    const note = "Generic Tank size values are not a validated N03 grade. No sewn tolerance is specified or validated.";
    const n03TechPack = {
      ...TANK.techPack,
      measurementSpecNote: note,
      measurementSpecToleranceColumn: false,
    };
    const n03Recipe = {
      ...TANK,
      label: "Racerback Tank",
      techPack: n03TechPack,
      techPackForOptions: () => n03TechPack,
      techPackForFabric: undefined,
    };
    const m = { label: "M", measurements: STANDARD_M, options: {}, block: TANK.draft(STANDARD_M, {}) };
    const l = { label: "L", measurements: STANDARD_M, options: {}, block: TANK.draft(STANDARD_M, {}) };
    const withoutNa = exportTechPackV2ForGradePlan(n03Recipe, [m], undefined, undefined, [], "", "M");
    const withNa = exportTechPackV2ForGradePlan(n03Recipe, [m, l], undefined, undefined, [], "", "M", [
      { sizeLabel: "L", pomLabel: TANK.poms[0]!.label, reason: "Not applicable under this digital size relationship." },
    ]);
    const specText = (output: string): string => {
      const spec = pageStreams(output).find((stream) =>
        shownText(stream).some((line) => line.startsWith("Measurement Spec")))!;
      return shownText(spec).join(" ");
    };

    expect(specText(withoutNa)).toContain(note);
    expect(specText(withoutNa)).not.toContain("Tol +/-");
    expect(specText(withNa)).toContain(note);
    expect(specText(withNa)).toContain("N/A = approved not-applicable POM");
    expect(specText(withNa)).not.toContain("Tol +/-");
  });

  it("adds an optional starter status note to the whole-style Fit Record", () => {
    const note = "Digital draft only; physical fit unvalidated. No elbow-to-wrist endpoint is guaranteed.";
    const output = exportTechPackV2(FITTED, STANDARD_M, undefined, undefined, {}, [], "Fitted Three-Quarter-Sleeve Tee", note);

    expect(output).toContain(note);
    expect(exportTechPackV2(FITTED, STANDARD_M)).not.toContain(note);
  });

  it("states that V-band construction is limited to selected-size output in the whole-run Tech Pack", () => {
    const output = exportTechPackV2(TEE, STANDARD_M, undefined, undefined, { teeVNeckDropCm: 5 });
    const constructionPage = pageStreams(output).find((stream) =>
      shownText(stream).some((line) => line.startsWith("V-band output is available only in the selected-size V-band Tech Pack;"))
    );
    expect(constructionPage).toBeDefined();
    const constructionText = shownText(constructionPage!).join(" ");
    expect(constructionText).toContain("graded-size V-band instructions or pattern output.");
    expect(constructionText).not.toContain("Attach the neckband to the neckline");
    expect(constructionText).not.toContain("Provisional digital V-band construction");
  });

  it("keeps the provisional rounded-loop construction in the Scoop candidate Tech Pack", () => {
    const output = exportTechPackV2(TEE, STANDARD_M, undefined, undefined, { teeScoopNeckDropCm: 5 });
    const constructionPage = pageStreams(output).find((stream) =>
      shownText(stream).some((line) => line.startsWith("1. Staystitch the front and back necklines."))
    );
    expect(constructionPage).toBeDefined();
    const constructionText = shownText(constructionPage!).join(" ");
    expect(constructionText).toContain("Attach the neckband, matching centre-front and shoulder notches.");
    expect(constructionText).not.toContain("V-neck finishing is not defined");

    const bomPage = pageStreams(output).find((stream) =>
      shownText(stream).some((line) => line.startsWith("Bill of Materials"))
    )!;
    expect(shownText(bomPage).join(" ")).toContain("Neckband");
  });

  it("keeps the estimate disclosure with a fabric-specific V2 BOM", () => {
    const woven = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton woven")!;
    const output = exportTechPackV2(TANK, STANDARD_M, undefined, woven);
    const bomPage = pageStreams(output).find((stream) =>
      shownText(stream).some((line) => line.startsWith("Bill of Materials"))
    )!;
    const bomText = shownText(bomPage).join(" ");
    expect(bomText).toContain("Draft estimates only; this is not a production BOM.");
    expect(bomText).toContain("Cotton woven");
  });

  const recipes = [TEE, FITTED, TANK, POLO, WOVEN_SHIRT, SKIRT, TROUSER, JOGGER];

  it("paginates every recipe's named pattern pieces into readable, explicitly non-scale overview cells", () => {
    for (const recipe of recipes) {
      const pieces = blockPieces(recipe.draft(STANDARD_M));
      const pdf = exportTechPackV2(recipe, STANDARD_M);
      const expectedPages = Math.ceil(pieces.length / 4) + 3;
      expect(pdf).toContain(`/Count ${expectedPages}`);
      expect(pdf).toContain(`(${pdfString("Each piece is fitted independently. NOT TO SCALE - never cut from this overview.")})`);
      expect(pdf).toContain("(POM names and size values are listed on the Measurement Spec page.)");
      if (recipe.name === "tee") expect(pdf).toContain(`(${pdfString("Modeled chest circumference")})`);
      if (recipe.name === "tank") {
        expect(pdf).toContain(`(${pdfString("Body chest (finished)")})`);
        expect(pdf).not.toContain(`(${pdfString("Modeled chest circumference")})`);
      }
      if (recipe.name === "skirt") {
        expect(pdf).toContain("(03 - WAISTBANDFRONT)");
        expect(pdf).toContain("(04 - WAISTBANDBACK)");
        expect(pdf).toContain(`(${pdfString("Invisible zip")})`);
        expect(pdf).toContain(`(${pdfString("One side seam, waistband top to hip")})`);
        expect(pdf).toContain(`(3. ${pdfString("Install one invisible zipper")}`);
        expect(pdf).toContain(`(4. ${pdfString("Sew the opposite side seam")}`);
      }
      if (recipe.name === "skirt") {
        const noticeText = "Draft guidance only; verify waistband joins, zipper method, and hip-notch placement before sewing or production.";
        const constructionPage = pageStreams(pdf).find((stream) =>
          shownText(stream).some((line) => line.startsWith("1. Overlock the exposed raw edges"))
        )!;
        const constructionText = shownText(constructionPage).join(" ");
        expect(constructionText).toContain(noticeText);
        expect(constructionText.indexOf(noticeText)).toBeLessThan(
          constructionText.indexOf("1. Overlock the exposed raw edges")
        );
      } else {
        expect(pdf).not.toContain("Draft guidance only; verify waistband joins, zipper method, and hip-notch placement before sewing or production.");
      }
      pieces.forEach((piece, index) => {
        expect(pdf).toContain(`(${String(index + 1).padStart(2, "0")} - ${pdfString(piece.name.toUpperCase())})`);
      });
    }
  });

  it("keeps the original four-page writer available as an unchanged compatibility export", () => {
    expect(exportTechPack(TEE, STANDARD_M)).toContain("/Count 4");
    expect(exportTechPackV2(TEE, STANDARD_M)).toContain("/Count 4");
  });

  it("keeps the legacy trouser sketch's compact component labels", () => {
    const output = exportTechPack(TROUSER, STANDARD_M);
    expect(output).toContain("(BAG L)");
    expect(output).toContain("(BAG R)");
    expect(output).not.toContain("(TROUSER POCKET BAG LEFT)");
  });

  it("wraps and paginates dense BOM and construction content without dropping its tail", () => {
    const denseRecipe = {
      ...TEE,
      techPack: {
        bom: Array.from({ length: 44 }, (_, index) => ({
          material: `Material ${index + 1}`,
          placement: "Body, collar, sleeves, and all component panels",
          qty: `${index + 1} units per finished garment`,
        })),
        construction: Array.from({ length: 34 }, (_, index) =>
          `Operation ${index + 1}: ${"needleandthread".repeat(12)} end-step-${index + 1}`
        ),
      },
    };
    const pdf = exportTechPackV2(denseRecipe, STANDARD_M);
    const bomPages = pageStreams(pdf).filter((stream) =>
      shownText(stream).some((line) => line.startsWith("Bill of Materials"))
    );
    expect(bomPages.length).toBeGreaterThan(1);
    for (const stream of bomPages) expect(shownText(stream).join(" ")).toContain("Draft estimates only");
    expect(pdf).toContain("Bill of Materials \\(continued\\)");
    expect(pdf).toContain("Tee - Construction \\(continued\\)");
    expect(pdf).toContain("end-step-34");
    expect(Number(pdf.match(/\/Count (\d+)/)?.[1])).toBeGreaterThan(6);
  });

  it("keeps Jogger Qty words intact and all 11 construction entries together", async () => {
    for (const seed of [120, 132]) {
      const output = exportTechPackV2(JOGGER, STANDARD_M, undefined, undefined, { drawcordLength: seed });
      const streams = pageStreams(output);
      expect(await parsedPageCount(output)).toBe(streams.length);

      const bomPages = streams.filter((stream) =>
        shownText(stream).some((line) => line.startsWith("Bill of Materials"))
      );
      expect(bomPages).toHaveLength(1);
      const bomPage = bomPages[0]!;
      const lines = shownText(bomPage);
      const bomText = lines.join(" ");
      expect(bomText).toContain("Draft estimates only; this is not a production BOM.");
      expect(bomText).toContain("User-measured and test-fit; do not calculate cut length");
      expect(bomText).toContain(`Digital drawcord seed: ${seed} cm (not a cut length); measure/test-fit cord before cutting.`);
      for (const word of ["User-entered", "User-measured", "User-selected"]) expect(lines).toContain(word);

      const constructionTitle = lines.indexOf("Construction");
      expect(constructionTitle).toBeGreaterThan(-1);
      const constructionLines = lines.slice(constructionTitle + 1);
      const stepNumbers = constructionLines
        .filter((line) => /^\d{1,2}\.\s/.test(line))
        .map((line) => Number(line.match(/^(\d{1,2})\./)?.[1]));
      expect(stepNumbers).toEqual(Array.from({ length: 11 }, (_, index) => index + 1));
      expect(constructionLines.join(" ")).toContain("11. Press seams and turn up the plain leg hems using the deeper hem allowance.");
      expect(streams.some((stream) => shownText(stream).some((line) => line.startsWith("Jogger - Construction (continued)")))).toBe(false);

      const positioned = positionedText(bomPage);
      const qtyWords = positioned.filter((entry) => ["User-entered", "User-measured", "User-selected"].includes(entry.text));
      expect(qtyWords.length).toBeGreaterThanOrEqual(4);
      const qtyX = Math.min(...qtyWords.map((entry) => entry.x));
      const placementRight = Math.max(...positioned
        .filter((entry) => entry.x === pt(8))
        .map((entry) => entry.x + entry.text.length * entry.fontSize * 0.55));
      expect(placementRight).toBeLessThan(qtyX);
      for (const entry of qtyWords) {
        expect(entry.x + entry.text.length * entry.fontSize * 0.55).toBeLessThanOrEqual(pt(PAGE_A4.width - 1.5));
      }
    }
  });

  it("keeps blank BOM cells safe and starts construction on a continuation page when the BOM fills the page", () => {
    const boundaryRecipe = {
      ...TEE,
      techPack: {
        bom: [{ material: "X".repeat(35 * 48), placement: "", qty: "" }],
        construction: [],
      },
    };
    const pdf = exportTechPackV2(boundaryRecipe, STANDARD_M);
    expect(pdf).toContain("Tee - Construction \\(continued\\)");
    expect(Number(pdf.match(/\/Count (\d+)/)?.[1])).toBeGreaterThan(4);
  });

  it("renders valid, invalid, named, and multipage artwork placement rows", async () => {
    const validPlacements: ArtworkPlacement[] = Array.from({ length: 38 }, (_, index) => ({
      id: `surface-${index + 1}`,
      kind: "print",
      pieceRole: "front",
      widthCm: 10,
      heightCm: 12.5,
      transform: { dx: 1, dy: 2, scale: 1, rotationDeg: 0 },
      zOrder: index,
      sourceName: index === 0 ? "logo.png" : "",
    }));
    const surface: ArtworkPlacement[] = [
      ...validPlacements,
      { ...validPlacements[0]!, id: "bad-dimensions", widthCm: 0 },
      { ...validPlacements[0]!, id: "null-transform", transform: null as unknown as ArtworkPlacement["transform"] },
      { ...validPlacements[0]!, id: "array-transform", transform: [] as unknown as ArtworkPlacement["transform"], sourceName: "" },
    ];
    const output = exportTechPackV2(TEE, STANDARD_M, undefined, undefined, {}, surface, "S1123 surface fixture");
    const streams = pageStreams(output);
    expect(await parsedPageCount(output)).toBe(streams.length);

    const placementPages = streams.filter((stream) =>
      shownText(stream).some((line) => line.startsWith("Artwork placement - S1123 surface fixture"))
    );
    expect(placementPages).toHaveLength(2);
    const pagesText = placementPages.map((stream) => shownText(stream));
    expect(pagesText[0]).toContain("True scale artwork space. Shared across graded sizes.");
    // Wrapped rows keep their break space at a line end, so the shown lines
    // concatenate back to the exact row text.
    const allPlacementText = pagesText.flat().join("");
    expect(allPlacementText).toContain("#1 surface-1 (print) - piece front - 10.0 x 12.5 cm at (1, 2) scale 1 rot 0 deg stack 0 - logo.png");
    expect(allPlacementText).toContain("#39 bad-dimensions (print) - piece front - 0 x 12.5 cm at (1, 2) scale 1 rot 0 deg stack 0 - logo.png INVALID: Placement widthCm: enter a number above 0.");
    expect(allPlacementText).toContain("#40 null-transform (print) - piece front - 10 x 12.5 cm unmeasurable pose stack 0 - logo.png INVALID: Placement transform: Transform must be an object.");
    expect(allPlacementText).toContain("#41 array-transform (print) - piece front - 10 x 12.5 cm unmeasurable pose stack 0 INVALID: Placement transform: Transform must be an object.");
  });
});

// ── callout leaders (23-b) ────────────────────────────────────────────────────

const count = (haystack: string, needle: string): number => haystack.split(needle).length - 1;

describe("tech-pack callout leaders", () => {
  const pdf = exportTechPack(TEE, STANDARD_M);

  it("draws an anchored POM label three times (sketch callout, spec table, fit record)", () => {
    // "Body chest (finished)" is anchored → callout + spec table row + slice-45
    // Fit Record row. Was 2 before slice 45 added a fourth page that also lists
    // every POM; the count changing is a deliberate signal the new page landed,
    // not a stale assertion.
    expect(count(pdf, `(${pdfString("Body chest (finished)")})`)).toBe(3);
  });

  it("draws an un-anchored POM label twice (spec table + fit record, no callout)", () => {
    // "Sleeve hem" has no anchor → spec table row + Fit Record row, never a callout.
    expect(count(pdf, "(Sleeve hem)")).toBe(2);
  });

  it("marks each callout with a dot at its anchor point", () => {
    expect(pdf).toContain(" re f"); // filled dot rectangles
  });

  it("the tee anchors five front-body POMs, each returning a finite front point", () => {
    const anchored = TEE.poms.filter((p) => p.anchor);
    expect(anchored.length).toBe(5);
    const block = TEE.draft(STANDARD_M);
    for (const p of anchored) {
      const pt2 = p.anchor!(block);
      expect(Number.isFinite(pt2.x) && Number.isFinite(pt2.y)).toBe(true);
    }
  });

  it("gives the fitted garment a lighter callout set than the tee", () => {
    const tee = TEE.poms.filter((p) => p.anchor).length;
    const fitted = FITTED.poms.filter((p) => p.anchor).length;
    expect(fitted).toBeGreaterThan(0);
    expect(fitted).toBeLessThan(tee);
  });
});

describe("tech-pack spec table — tolerances", () => {
  it("prints a Tol column with each POM's value, and a dash where none is set", () => {
    const pdf = exportTechPack(TEE, STANDARD_M);
    expect(pdf).toContain("(Tol +/-)");
    expect(pdf).toContain("(1.3)"); // chest tolerance
  });

  it("prints a dash for a POM with no tolerance", () => {
    // a one-POM recipe whose single measure has no tolerance -> the '-' branch
    const bare = { ...TEE, poms: [{ label: "Bare", measure: TEE.poms[0].measure }] };
    const pdf = exportTechPack(bare, STANDARD_M);
    expect(pdf).toContain("(Bare)");
    expect(pdf).toContain("(-)");
  });
});

// ── Fit Record page (slice 45) ────────────────────────────────────────────────
//
// The first render of this page had a real, visible bug that no string-content
// assertion would ever catch: the three-column blank-fill header used hardcoded
// cm offsets, so "Date"'s rule ran off the right edge of the page, and "Sewn
// by"'s rule struck through "Date"'s own label. Found by rendering the PDF to
// an image and looking at it — exactly the Slice 43 lesson repeated. The fix
// made every column width a fraction of `page.width`; the regression gate below
// parses the real rule-line coordinates out of the content stream and checks
// they stay inside the page, on BOTH page sizes the writer supports, so this
// class of bug can't silently return.

/** Every `X1 Y1 m X2 Y2 l S` rule drawn anywhere in the PDF, as points. */
function ruleEndpoints(pdfText: string): { x1: number; x2: number }[] {
  const re = /(-?[\d.]+) (-?[\d.]+) m (-?[\d.]+) (-?[\d.]+) l S/g;
  return [...pdfText.matchAll(re)].map((m) => ({ x1: Number(m[1]), x2: Number(m[3]) }));
}

describe("tech-pack Fit Record page", () => {
  const pdf = exportTechPack(TEE, STANDARD_M);

  it("titles the page with the garment label", () => {
    expect(pdf).toContain("(Tee - Fit Record)");
  });

  it("lists every POM with its predicted value at the sample size", () => {
    const spec = sampleSpec(TEE, STANDARD_M);
    for (const p of spec) {
      expect(pdf).toContain(`(${pdfString(p.label)})`);
      expect(pdf).toContain(`(${p.value.toFixed(1)} cm)`);
    }
  });

  it("formats the tolerance column exactly like the spec table (page 2), dash when unset", () => {
    expect(pdf).toContain("(1.3)"); // chest tolerance, same value as the spec table
    const bare = { ...TEE, poms: [{ label: "Bare", measure: TEE.poms[0].measure }] };
    expect(exportTechPack(bare, STANDARD_M)).toContain("(-)");
  });

  it("never prints an invented Actual value — the field stays blank, ruled for handwriting", () => {
    // The predicted value appears once per POM (checked above). If the writer
    // ever "helpfully" pre-filled Actual with the prediction, that count would
    // double. It must not.
    const spec = sampleSpec(TEE, STANDARD_M);
    for (const p of spec) {
      expect(count(pdf, `(${p.value.toFixed(1)} cm)`)).toBe(1);
    }
  });

  it("draws blank ruled space (ready to write on) for Actual and Pass, one pair per POM", () => {
    const rules = ruleEndpoints(pdf);
    // 3 header blanks (Fabric/Sewn by/Date) + 2 per POM (Actual, Pass).
    expect(rules.length).toBeGreaterThanOrEqual(3 + TEE.poms.length * 2);
  });

  it("keeps every drawn rule inside the printable page, on both supported page sizes — the regression gate for the layout bug", () => {
    for (const page of [PAGE_A4, PAGE_LETTER]) {
      const doc = exportTechPack(TEE, STANDARD_M, page);
      const rightEdge = pt(page.width - 1.5); // page.width - M, in points
      for (const { x1, x2 } of ruleEndpoints(doc)) {
        expect(x1).toBeLessThanOrEqual(rightEdge);
        expect(x2).toBeLessThanOrEqual(rightEdge);
        expect(x1).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("works for a structurally different garment (the skirt) with its own POM set", () => {
    const skirtPdf = exportTechPack(SKIRT, STANDARD_M);
    expect(skirtPdf).toContain("(Skirt - Fit Record)");
    for (const p of sampleSpec(SKIRT, STANDARD_M)) {
      expect(skirtPdf).toContain(`(${pdfString(p.label)})`);
    }
  });

  it("agrees with the spec table: the Fit Record's predicted value is the base-size column", () => {
    // The spec table (page 2) grades across sizes; the base/sample size is one
    // of those graded steps. The Fit Record must show the SAME number for that
    // size, not an independently-computed one — same block, one source of truth.
    const block = TEE.draft(STANDARD_M);
    for (const pom of TEE.poms) {
      const expected = Math.round(pom.measure(block) * 10) / 10;
      expect(pdf).toContain(`(${expected.toFixed(1)} cm)`);
    }
  });
});

describe("Fit Record status-note wrapping", () => {
  const size = {
    label: "M",
    measurements: STANDARD_M,
    options: {},
    block: TEE.draft(STANDARD_M, {}),
  };
  const n02Note = "Digital draft only; N02 is a higher round front neckline relative to N01. No built-up neck, collar, facing or modeled stabilization is included; physical fit has not been validated. The generic Tank size run is not a validated N02 grade.";

  it("keeps the full long note inside A4 and Letter printable bounds and below it positions the form", () => {
    for (const page of [PAGE_A4, PAGE_LETTER]) {
      const pdf = exportTechPackV2ForGradePlan(TEE, [size], page, undefined, [], "", "M", [], n02Note);
      const fitStream = pageStreams(pdf).find((stream) => stream.includes("(Tee - M - Fit Record)"))!;
      const entries = positionedText(fitStream);
      const noteStartY = pt(page.height - (1.5 + 2.9));
      const noteLines = entries.filter((entry) => entry.fontSize === 8
        && entry.x === pt(1.5) && entry.y <= noteStartY && entry.y > noteStartY - pt(1));

      expect(noteLines.length).toBeGreaterThan(1);
      expect(noteLines.map((entry) => entry.text).join(" ")).toBe(n02Note);
      for (const entry of noteLines) {
        expect(entry.x).toBe(pt(1.5));
        expect(entry.x + entry.text.length * entry.fontSize * 0.55).toBeLessThanOrEqual(pt(page.width - 1.5));
      }
      for (let index = 1; index < noteLines.length; index++) {
        // PDF coordinates are emitted to three decimal places, so allow their
        // maximum accumulated rounding error on the baseline interval.
        expect(Math.abs((noteLines[index - 1]!.y - noteLines[index]!.y) - pt(0.34)))
          .toBeLessThanOrEqual(0.0011);
      }
      const fabric = entries.find((entry) => entry.text === "Fabric:")!;
      expect(fabric.y).toBeLessThan(noteLines[noteLines.length - 1]!.y);
    }
  });

  it("keeps no-note and one-line-note form spacing unchanged", () => {
    for (const page of [PAGE_A4, PAGE_LETTER]) {
      const noNote = exportTechPackV2ForGradePlan(TEE, [size], page, undefined, [], "", "M");
      const shortNote = exportTechPackV2ForGradePlan(TEE, [size], page, undefined, [], "", "M", [],
        "Digital draft only; physical fit has not been validated.");
      const noNoteFit = pageStreams(noNote).find((stream) => stream.includes("(Tee - M - Fit Record)"))!;
      const shortNoteFit = pageStreams(shortNote).find((stream) => stream.includes("(Tee - M - Fit Record)"))!;
      const noNoteEntries = positionedText(noNoteFit);
      const shortNoteEntries = positionedText(shortNoteFit);
      const noNoteFabric = noNoteEntries.find((entry) => entry.text === "Fabric:")!;
      const shortNoteFabric = shortNoteEntries.find((entry) => entry.text === "Fabric:")!;
      const shortNoteLine = shortNoteEntries.find((entry) => entry.text.startsWith("Digital draft only"))!;

      expect(noNoteFabric.y).toBe(pt(page.height - (1.5 + 3.0)));
      expect(shortNoteLine.y).toBe(pt(page.height - (1.5 + 2.9)));
      expect(shortNoteFabric.y).toBe(pt(page.height - (1.5 + 3.6)));
      expect(shortNoteFabric.y).toBeLessThan(shortNoteLine.y);
    }
  });
});

it("adds the artwork placement pages, and the pictures they draw, to an all-sizes pack from a size plan", async () => {
  const block = TEE.draft(STANDARD_M, {});
  const size = { label: "M", measurements: STANDARD_M, options: {}, block };
  const placement: ArtworkPlacement = {
    id: "chest", kind: "print", pieceRole: "front", widthCm: 6, heightCm: 6, zOrder: 1, sourceName: "chest.png", assetId: `local-${"a".repeat(32)}-png`,
    transform: { dx: 0, dy: 0, scale: 1, rotationDeg: 0 },
  };
  const pictures = new Map([[`local-${"a".repeat(32)}-png`, { width: 2, height: 2, rgba: new Uint8Array(16).fill(255) }]]);
  const reference = placementReference({ garment: "Tee", sizeLabel: "M", block, allowances: TEE.allowances, placements: [placement], pictures });
  const pages = (await placementPagesForPack([reference], PAGE_A4))!;
  const plain = exportTechPackV2ForGradePlan(TEE, [size], undefined, undefined, [placement], "Style", "M");
  const placed = exportTechPackV2ForGradePlan(TEE, [size], undefined, undefined, [placement], "Style", "M", [], undefined, true, undefined, pages);
  expect(plain).not.toMatch(/Artwork placement: /);
  expect(placed).toMatch(/Artwork placement: /);
  expect(plain.match(/\/Subtype \/Image/g) ?? []).toHaveLength(0);
  expect(placed.match(/\/Subtype \/Image/g)).toHaveLength(2);
});
