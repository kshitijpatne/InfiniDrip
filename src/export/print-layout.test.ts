import { describe, it, expect } from "vitest";
import { createPrintPlan, layoutPrintPieces, tileIntersectsPiece } from "./print-layout";
import { PAGE_A4 } from "./pdf";
import { polylineBounds, type FlatPiece } from "./layout";

const rectangle = (name: string, width: number, height: number, x = 0, y = 0): FlatPiece => {
  const cut = [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
  return { name, cut, sew: cut };
};

describe("print layout", () => {
  it("preserves source order and every local shape without rotation, with separated shelves", () => {
    const source = [rectangle("short", 30, 10, -7, -3), rectangle("tall", 30, 60), rectangle("medium", 30, 30), rectangle("small", 2, 2), rectangle("same-height", 2, 10)];
    const result = layoutPrintPieces(source);
    expect(result.pieces.map(p => p.name)).toEqual(source.map(p => p.name));
    for (let i = 0; i < source.length; i++) {
      const a = source[i].cut, b = result.pieces[i].cut;
      expect(b.map(p => ({ x: p.x - b[0].x, y: p.y - b[0].y }))).toEqual(a.map(p => ({ x: p.x - a[0].x, y: p.y - a[0].y })));
      expect(result.pieces[i].sew).toEqual(b);
      const box = polylineBounds(b); expect(box.minX).toBeGreaterThanOrEqual(0); expect(box.minY).toBeGreaterThanOrEqual(0);
      for (let j = 0; j < i; j++) {
        const other = polylineBounds(result.pieces[j].cut);
        expect(box.minX >= other.minX + other.width + 2 || other.minX >= box.minX + box.width + 2
          || box.minY >= other.minY + other.height + 2 || other.minY >= box.minY + box.height + 2).toBe(true);
      }
    }
    expect(layoutPrintPieces(source)).toEqual(result);
  });
  it.each([{ pieces: [] }, { pieces: [rectangle("flat", 0, 2)] }, { pieces: [rectangle("invalid", Infinity, 2)] }])("rejects unusable layout %j", ({ pieces }) => {
    expect(() => layoutPrintPieces(pieces)).toThrow(RangeError);
  });
  it("uses the fewest rows/columns covering a fully occupied sheet with overlap", () => {
    const exact = createPrintPlan([rectangle("exact", 19, 27.7)], PAGE_A4);
    expect([exact.cols, exact.rows, exact.tiles.length]).toEqual([1, 1, 1]);
    const larger = createPrintPlan([rectangle("large", 38, 55.4)], PAGE_A4);
    expect([larger.cols, larger.rows, larger.tiles.length]).toEqual([3, 3, 9]);
    const zeroOverlap = createPrintPlan([rectangle("zero", 38, 55.4)], PAGE_A4, 0);
    expect([zeroOverlap.cols, zeroOverlap.rows]).toEqual([2, 2]);
  });
  it.each([{ width: 2, height: 20 }, { width: 20, height: 2 }, { width: NaN, height: 20 }])("rejects invalid paper %j", page => {
    expect(() => createPrintPlan([rectangle("p", 1, 1)], page)).toThrow(RangeError);
  });
  it.each([-1, 19, Infinity])("rejects unusable overlap %s", overlap => {
    expect(() => createPrintPlan([rectangle("p", 1, 1)], PAGE_A4, overlap)).toThrow(RangeError);
  });
  it("omits empty shelves' cells while retaining all tiles inside pieces", () => {
    const plan = createPrintPlan([rectangle("long", 50, 70), rectangle("short", 30, 20)], PAGE_A4);
    expect(plan.tiles.length).toBeLessThan(plan.cols * plan.rows);
    expect(plan.tiles.every(tile => plan.layout.pieces.some(p => tileIntersectsPiece(tile, p.cut)))).toBe(true);
  });
});

describe("occupied tile intersection", () => {
  const tile = { col: 0, row: 0, x: 0, y: 0, w: 10, h: 10 };
  it.each([
    [rectangle("inside", 1, 1, 4, 4).cut, true],
    [rectangle("enclosing", 30, 30, -10, -10).cut, true],
    [rectangle("left", 2, 4, -5, 2).cut, false],
    [rectangle("above", 4, 2, 2, -5).cut, false],
    [rectangle("right", 2, 4, 12, 2).cut, false],
    [rectangle("below", 4, 2, 2, 12).cut, false],
    [[{ x: -5, y: 4 }, { x: 15, y: 4 }, { x: 15, y: 6 }, { x: -5, y: 6 }], true],
    [[{ x: -5, y: -5 }, { x: 0, y: -5 }, { x: -5, y: 0 }], false],
    [[], false],
  ] as const)("classifies polygon %j", (polygon, expected) => expect(tileIntersectsPiece(tile, polygon)).toBe(expected));
});
