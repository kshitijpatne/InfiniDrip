import { describe, it, expect } from "vitest";
import { exportPrintPdf } from "./print";
import { PAGE_A4, PAGE_LETTER } from "./pdf";
import { lineMark, type Piece } from "../drafting";
import type { PieceNotches } from "../drafting/tshirt-notches";

const square: Piece = { name: "test square", onFold: false, edges: [
  { kind: "line", name: "top", start: { x: 0, y: 0 }, end: { x: 4, y: 0 } },
  { kind: "line", name: "right", start: { x: 4, y: 0 }, end: { x: 4, y: 4 } },
  { kind: "line", name: "hem", start: { x: 4, y: 4 }, end: { x: 0, y: 4 } },
  { kind: "line", name: "left", start: { x: 0, y: 4 }, end: { x: 0, y: 0 } },
] };
const streams = (pdf: string): string[] => [...pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(m => m[1]);

describe("current printable PDF", () => {
  it("preserves a drafted label anchor relative to a piece after packing", () => {
    const anchored = { ...square, labelAnchor: { x: 2, y: 0.8 } };
    const shifted = {
      ...anchored,
      labelAnchor: { x: 32, y: 20.8 },
      edges: square.edges.map(edge => {
        if (edge.kind !== "line") throw new Error("Expected square line edge");
        return { ...edge, start: { x: edge.start.x + 30, y: edge.start.y + 20 },
          end: { x: edge.end.x + 30, y: edge.end.y + 20 } };
      }),
    };
    const anchoredPage = streams(exportPrintPdf([anchored], { default: 0 }))[1];
    const shiftedPage = streams(exportPrintPdf([shifted], { default: 0 }))[1];
    const defaultPage = streams(exportPrintPdf([square], { default: 0 }))[1];

    expect(anchoredPage).toContain("(TEST SQUARE)");
    expect(shiftedPage).toBe(anchoredPage);
    expect(anchoredPage).not.toBe(defaultPage);
  });


  it.each([PAGE_A4, PAGE_LETTER])("places a true-scale piece one centimetre from the page edges on %j", page => {
    const before = JSON.stringify(square);
    const pdf = exportPrintPdf([square], { default: 0 }, page);
    const pages = streams(pdf);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("Pattern tile map");
    expect(pages[0]).toContain("283.465 283.465 re S");
    expect(pages[0]).toContain("1 cutting pages");
    const topY = Math.round((page.height - 1) * 72 / 2.54 * 1000) / 1000;
    expect(pages[1]).toContain(`28.346 ${topY} m`);
    expect(pages[1]).toContain(`141.732 ${topY} l`);
    expect(pages[1]).toContain("(TEST SQUARE)");
    expect(pages[1]).toContain("(Tile 1-1 of 1x1)");
    expect(JSON.stringify(square)).toBe(before);
  });
  it("translates construction marks and declared grain/notches with the packed piece", () => {
    const marked = { ...square, marks: [lineMark("placementLine", "test", { x: 1, y: 1 }, { x: 3, y: 1 })] };
    const table: readonly PieceNotches[] = [{ pieceName: square.name, notches: [{ edgeName: "left", t: 0.5 }],
      grainline: { topEdge: "top", topT: 0.5, bottomEdge: "hem", bottomT: 0.5 } }];
    const page = streams(exportPrintPdf([marked], { default: 0 }, PAGE_A4, 1, table))[1];
    expect(page).toContain("56.693 785.197 m 113.386 785.197 l S");
    expect(page).toContain("85.039 813.543 m 85.039 700.157 l S");
    expect((page.match(/ m .*? l S/g) ?? []).length).toBeGreaterThan(10);
  });
  it("includes a second occupied tile and labels the map consistently", () => {
    const wide = { ...square, edges: square.edges.map(edge => edge.kind === "line" ? {
      ...edge, start: { x: edge.start.x * 6, y: edge.start.y }, end: { x: edge.end.x * 6, y: edge.end.y },
    } : edge) };
    const pages = streams(exportPrintPdf([wide], { default: 0 }));
    expect(pages).toHaveLength(3);
    expect(pages[0]).toContain("(2-1)");
    expect(pages[2]).toContain("(Tile 2-1 of 2x1)");
  });
  it("shows the full final tile footprint when the piece fills one printable page", () => {
    const full = { ...square, edges: square.edges.map(edge => edge.kind === "line" ? {
      ...edge, start: { x: edge.start.x * 19 / 4, y: edge.start.y * 27.7 / 4 },
      end: { x: edge.end.x * 19 / 4, y: edge.end.y * 27.7 / 4 },
    } : edge) };
    const map = streams(exportPrintPdf([full], { default: 0 }))[0];
    const footprint = [...map.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re S/g)][0];
    const cmPt = 72 / 2.54;
    expect(+footprint[3]).toBeCloseTo(19 * (12.7 / 27.7) * cmPt, 3);
    expect(+footprint[4]).toBeCloseTo(12.7 * cmPt, 3);
  });
  it("rejects a guide that cannot fit on the requested paper", () => {
    expect(() => exportPrintPdf([square], { default: 0 }, { width: 10, height: 20 })).toThrow(RangeError);
    expect(() => exportPrintPdf([square], { default: 0 }, { width: 20, height: 17 })).toThrow(RangeError);
    expect(() => exportPrintPdf([], { default: 0 })).toThrow(RangeError);
  });
});
