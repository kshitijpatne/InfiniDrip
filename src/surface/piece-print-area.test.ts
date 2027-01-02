import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M, type GarmentRecipe } from "../drafting";
import type { Block } from "../drafting/block";
import { foldEdgeName } from "../edit/fold";
import { surfaceGuidance } from "../guidance/surface-notes";
import { checkMark, piecePrintArea, teePrintArea } from "./print-area";
import { pieceFrames } from "./piece-frames";
import { surfaceAdd } from "./store";
import type { ArtworkPlacement } from "./placement";

const optionsFor = (recipe: GarmentRecipe): Record<string, number> => Object.fromEntries((recipe.options ?? [])
  .filter((option) => !option.optional && option.appliesToStarterEntryId === undefined)
  .map((option) => [option.id, option.defaultValue]));
const draft = (recipe: GarmentRecipe): Block => recipe.draft(STANDARD_M, optionsFor(recipe));
const square = (x: number, y: number, side: number) => [
  { x: x - side / 2, y: y - side / 2 }, { x: x + side / 2, y: y - side / 2 },
  { x: x + side / 2, y: y + side / 2 }, { x: x - side / 2, y: y + side / 2 },
];

describe("print area of any piece", () => {
  it("is the Tee front's own area, in the piece's plane", () => {
    const tee = GARMENTS.find((recipe) => recipe.name === "tee")!;
    const front = draft(tee).roles.front!;
    const generic = piecePrintArea(front, foldEdgeName);
    const specific = teePrintArea(front);
    expect(generic.elements.map((e) => [e.seam, e.side, e.clearance]).sort()).toEqual(specific.elements.map((e) => [e.seam, e.side, e.clearance]).sort());
    expect(generic.outline.length).toBe(specific.outline.length);
    // The same shape, moved by the neck point.
    generic.outline.forEach((point, i) => {
      expect(point.y - specific.outline[i]!.y).toBeCloseTo(specific.neckY, 6);
      expect(point.x).toBeCloseTo(specific.outline[i]!.x, 6);
    });
  });

  it.each(GARMENTS)("$name: every piece has room inside it, none at a seam, and none outside it", (recipe) => {
    const block = draft(recipe);
    for (const [role, piece] of Object.entries(block.roles)) {
      const area = piecePrintArea(piece, foldEdgeName);
      expect(area.elements.length).toBeGreaterThan(1);
      const xs = area.outline.map((p) => p.x);
      const ys = area.outline.map((p) => p.y);
      const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      // Far outside the shape is refused; on the outline itself is too close.
      expect(checkMark(area, square(maxX + 30, maxY + 30, 2)).ok, `${role} outside`).toBe(false);
      const edge = piece.edges.find((candidate) => candidate.kind === "line" && !foldEdgeName(candidate.name));
      if (edge && edge.kind === "line") {
        const mid = { x: (edge.start.x + edge.end.x) / 2, y: (edge.start.y + edge.end.y) / 2 };
        expect(checkMark(area, square(mid.x, mid.y, 1)).ok, `${role} on the ${edge.name} seam`).toBe(false);
      }
      // A piece wide and tall enough has a place a small mark fits, found by scanning the box.
      if (maxX - minX >= 12 && maxY - minY >= 12) {
        let fits = 0;
        for (let x = minX; x <= maxX; x += 1) for (let y = minY; y <= maxY; y += 1) if (checkMark(area, square(x, y, 2)).ok) fits++;
        expect(fits, `${role} has a place for a 2 cm mark`).toBeGreaterThan(0);
      }
    }
  });

  it("counts the other half of a piece cut on the fold", () => {
    const tee = GARMENTS.find((recipe) => recipe.name === "tee")!;
    const front = draft(tee).roles.front!;
    const fold = front.edges.find((edge) => foldEdgeName(edge.name))!;
    const foldX = fold.kind === "line" ? fold.start.x : 0;
    const area = piecePrintArea(front, foldEdgeName);
    const xs = area.outline.map((p) => p.x);
    expect(Math.min(...xs)).toBeLessThan(foldX - 5);
    expect(Math.max(...xs)).toBeGreaterThan(foldX + 5);
  });

  it("warns, in the surface guidance, when artwork is too close to a seam or the hem of a real garment", () => {
    const trouser = GARMENTS.find((recipe) => recipe.name === "trouser")!;
    const block = draft(trouser);
    const role = Object.keys(block.roles).find((id) => id.includes("front")) ?? Object.keys(block.roles)[0]!;
    const frames = pieceFrames(block, trouser.allowances);
    const frame = frames.frames.get(role)!;
    const area = frames.area!(role)!;
    // Centre of the piece, and the lowest point of the piece (its hem).
    const ys = area.outline.map((p) => p.y);
    const base: ArtworkPlacement = {
      id: "badge", kind: "print", pieceRole: role, widthCm: 4, heightCm: 4, zOrder: 1, sourceName: "badge.png",
      transform: { dx: 0, dy: 0, scale: 1, rotationDeg: 0 },
    };
    // Find a clear centre, then push the badge to the hem.
    const cx = (frame.minX + frame.maxX) / 2;
    let clear: ArtworkPlacement | null = null;
    for (let y = Math.min(...ys); y <= Math.max(...ys) && !clear; y += 1) {
      const candidate = { ...base, transform: { ...base.transform, dy: y - (frame.minY + frame.maxY) / 2 } };
      if (checkMark(area, square(cx, y, 4)).ok) clear = candidate;
    }
    expect(clear).not.toBeNull();
    const book = (placement: ArtworkPlacement) => surfaceAdd({}, "trouser/demo", "demo", placement);
    const noteFor = (placement: ArtworkPlacement) => surfaceGuidance(book(placement), "trouser/demo", "demo", frames);
    expect(noteFor(clear!)).toEqual([]);
    const lowest = Math.max(...ys);
    const atHem = { ...base, transform: { ...base.transform, dy: lowest - 1 - (frame.minY + frame.maxY) / 2 } };
    const notes = noteFor(atHem);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.level).toBe("warn");
    expect(notes[0]!.text).toMatch(/too close to the hem|off the .* piece|too close to the/);
    expect(notes[0]!.field).toBe("surface-0-dx");
  });
});

it("has no outline or clearances for a piece with no edges", () => {
  const empty = { name: "Empty", onFold: false, edges: [] } as unknown as Parameters<typeof piecePrintArea>[0];
  expect(piecePrintArea(empty, () => false)).toEqual({ elements: [], outline: [], neckY: 0 });
});
