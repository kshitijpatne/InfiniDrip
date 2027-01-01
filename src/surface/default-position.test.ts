import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M, type GarmentRecipe } from "../drafting";
import type { Block } from "../drafting/block";
import { clearOffset } from "./default-position";
import { pieceFrames } from "./piece-frames";
import { checkMark } from "./print-area";
import { artworkCorners } from "./transform";

const optionsFor = (recipe: GarmentRecipe): Record<string, number> => Object.fromEntries((recipe.options ?? [])
  .filter((option) => !option.optional && option.appliesToStarterEntryId === undefined)
  .map((option) => [option.id, option.defaultValue]));
const draft = (recipe: GarmentRecipe): Block => recipe.draft(STANDARD_M, optionsFor(recipe));

describe("where new artwork lands", () => {
  it.each(GARMENTS)("$name: a 5 cm mark starts in a spot the real shape has room for, on every piece that has one", (recipe) => {
    const block = draft(recipe);
    const frames = pieceFrames(block, recipe.allowances);
    for (const role of Object.keys(block.roles)) {
      const frame = frames.frames.get(role)!;
      const area = frames.area!(role)!;
      const offset = clearOffset(area, frame, 5, 5);
      if (offset === null) continue; // the piece is too small or too thin for a mark of this size
      const corners = artworkCorners(5, 5, { dx: (frame.minX + frame.maxX) / 2 + offset.dx, dy: (frame.minY + frame.maxY) / 2 + offset.dy, scale: 1, rotationDeg: 0 });
      expect(checkMark(area, corners).ok, `${recipe.name}/${role}`).toBe(true);
    }
  });

  it("stays at the box centre when there is room there, and says nothing fits for a mark the piece cannot take", () => {
    const tee = GARMENTS.find((recipe) => recipe.name === "tee")!;
    const block = draft(tee);
    const frames = pieceFrames(block, tee.allowances);
    const frame = frames.frames.get("front")!;
    const area = frames.area!("front")!;
    expect(clearOffset(area, frame, 2, 2)).toEqual({ dx: 0, dy: 0 });
    expect(clearOffset(area, frame, 400, 400)).toBeNull();
  });
});
