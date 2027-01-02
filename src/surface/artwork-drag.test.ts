import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M, type GarmentRecipe } from "../drafting";
import type { Block } from "../drafting/block";
import { artworkCentre, artworkReadout, MIN_PRINTED_WIDTH_CM, moveArtwork, resizeArtwork, resizeArtworkBy } from "./artwork-drag";
import { clearOffset } from "./default-position";
import { pieceFrames } from "./piece-frames";
import { effectiveSize, type ArtworkPlacement } from "./placement";

const optionsFor = (recipe: GarmentRecipe): Record<string, number> => Object.fromEntries((recipe.options ?? [])
  .filter((option) => !option.optional && option.appliesToStarterEntryId === undefined)
  .map((option) => [option.id, option.defaultValue]));
const draft = (recipe: GarmentRecipe): Block => recipe.draft(STANDARD_M, optionsFor(recipe));

const mark = (role: string, dx: number, dy: number, widthCm = 4, heightCm = 4, scale = 1): ArtworkPlacement => ({
  id: "logo", kind: "print", pieceRole: role, widthCm, heightCm, zOrder: 0, sourceName: "logo.png",
  transform: { dx, dy, scale, rotationDeg: 0 },
});

describe("moving and resizing artwork on a piece", () => {
  it.each(GARMENTS)("$name: moves in 0.1 cm steps where there is room, and refuses a move off the piece without changing anything", (recipe) => {
    const block = draft(recipe);
    const frames = pieceFrames(block, recipe.allowances);
    let tried = 0;
    for (const role of Object.keys(block.roles)) {
      const frame = frames.frames.get(role)!;
      const area = frames.area!(role)!;
      const spot = clearOffset(area, frame, 4, 4);
      if (spot === null) continue;
      tried += 1;
      const start = mark(role, spot.dx, spot.dy);
      const nudged = moveArtwork(start, frame, area, { x: 0.04, y: -0.04 }, role);
      // Whatever it did, the saved numbers are whole tenths.
      for (const n of [nudged.placement.transform.dx, nudged.placement.transform.dy]) expect(Math.abs(n * 10 - Math.round(n * 10))).toBeLessThan(1e-9);
      const far = moveArtwork(start, frame, area, { x: 900, y: 900 }, role);
      expect(far.ok, `${recipe.name}/${role}`).toBe(false);
      expect(far.placement).toBe(start);
      expect(far.message).toMatch(/too close|off the/);
    }
    expect(tried, recipe.name).toBeGreaterThan(0);
  });

  it("a woven shirt front: a small move is taken, a move into the side seam is refused with the seam named", () => {
    const shirt = GARMENTS.find((recipe) => recipe.name === "woven-shirt")!;
    const block = draft(shirt);
    const frames = pieceFrames(block, shirt.allowances);
    const frame = frames.frames.get("front")!;
    const area = frames.area!("front")!;
    const spot = clearOffset(area, frame, 4, 4)!;
    const start = mark("front", spot.dx, spot.dy);
    const moved = moveArtwork(start, frame, area, { x: 0.5, y: 0.5 }, "front");
    expect(moved.ok).toBe(true);
    expect(moved.placement.transform.dx).toBeCloseTo(spot.dx + 0.5, 1);
    const into = moveArtwork(start, frame, area, { x: 40, y: 0 }, "front");
    expect(into.ok).toBe(false);
    expect(into.placement).toBe(start);
    expect(into.message).toContain("logo");
  });

  it("resizing about the centre sets the printed width to a whole tenth, never below the minimum, and refuses one that no longer fits", () => {
    const shirt = GARMENTS.find((recipe) => recipe.name === "woven-shirt")!;
    const block = draft(shirt);
    const frames = pieceFrames(block, shirt.allowances);
    const frame = frames.frames.get("front")!;
    const area = frames.area!("front")!;
    const spot = clearOffset(area, frame, 4, 4)!;
    const start = mark("front", spot.dx, spot.dy);
    const centre = artworkCentre(start, frame);
    // A pointer 1.5x as far out as the corner makes the printed width 6.0 cm.
    const reach = Math.hypot(2, 2);
    const grown = resizeArtwork(start, frame, area, { x: centre.x + reach * 1.5 / Math.SQRT2, y: centre.y + reach * 1.5 / Math.SQRT2 }, "front");
    expect(grown.ok).toBe(true);
    expect(effectiveSize(grown.placement).widthCm).toBeCloseTo(6, 6);
    expect(effectiveSize(grown.placement).heightCm).toBeCloseTo(6, 6);
    const tiny = resizeArtwork(start, frame, area, centre, "front");
    expect(tiny.ok).toBe(false);
    expect(tiny.placement).toBe(start);
    expect(tiny.message).toContain(String(MIN_PRINTED_WIDTH_CM));
    const huge = resizeArtwork(start, frame, area, { x: centre.x + 300, y: centre.y + 300 }, "front");
    expect(huge.ok).toBe(false);
    expect(huge.placement).toBe(start);
  });

  it("keyboard steps change the printed width by the step, and say what a refused step would have been", () => {
    const shirt = GARMENTS.find((recipe) => recipe.name === "woven-shirt")!;
    const block = draft(shirt);
    const frames = pieceFrames(block, shirt.allowances);
    const frame = frames.frames.get("front")!;
    const area = frames.area!("front")!;
    const spot = clearOffset(area, frame, 4, 4)!;
    const start = mark("front", spot.dx, spot.dy);
    const wider = resizeArtworkBy(start, frame, area, 0.1, "front");
    expect(wider.ok).toBe(true);
    expect(effectiveSize(wider.placement).widthCm).toBeCloseTo(4.1, 6);
    const refused = resizeArtworkBy(start, frame, area, 400, "front");
    expect(refused.ok).toBe(false);
    expect(refused.placement).toBe(start);
    expect(effectiveSize(refused.attempted).widthCm).toBeCloseTo(404, 6);
  });

  it("with no known shape the gesture is taken as given", () => {
    const frame = { role: "x", name: "x", minX: 0, minY: 0, maxX: 10, maxY: 10, areaCm2: 100 };
    const moved = moveArtwork(mark("x", 0, 0), frame, null, { x: 1.26, y: 0 }, "x");
    expect(moved.ok).toBe(true);
    expect(moved.placement.transform.dx).toBe(1.3);
  });

  it("reads the saved numbers back in plain words", () => {
    expect(artworkReadout(mark("front", 0, 0))).toBe("Printed 4.0 × 4.0 cm, at the piece centre");
    expect(artworkReadout(mark("front", 3.5, -2, 4, 2, 1.5))).toBe("Printed 6.0 × 3.0 cm, 3.5 cm right, 2.0 cm up of the piece centre");
    // A picture whose ink covers 70% x 50% of its canvas: the visible mark is named beside the canvas size.
    expect(artworkReadout(mark("front", 0, 0, 10, 8), { w: 0.7, h: 0.5 })).toBe("Visible mark 7.0 × 4.0 cm (picture box 10.0 × 8.0 cm), at the piece centre");
    expect(artworkReadout(mark("front", 0, 0, 10, 8), { w: 1, h: 1 })).toBe("Printed 10.0 × 8.0 cm, at the piece centre");
    expect(artworkReadout(mark("front", 0, 0, 10, 8), null)).toBe("Printed 10.0 × 8.0 cm, at the piece centre");
  });
});

it("leaves artwork with no printable width exactly as it was, whether it is resized by pointer or by key", () => {
  const block = draft(GARMENTS.find(({ name }) => name === "tee")!);
  const frames = pieceFrames(block, GARMENTS.find(({ name }) => name === "tee")!.allowances);
  const frame = frames.frames.get("front")!;
  const area = frames.area!("front")!;
  const empty = mark("front", 0, 0, 0, 0);
  expect(resizeArtwork(empty, frame, area, { x: 5, y: 5 }, "front")).toEqual({ placement: empty, attempted: empty, ok: true, message: "" });
  expect(resizeArtworkBy(empty, frame, area, 1, "front")).toEqual({ placement: empty, attempted: empty, ok: true, message: "" });
  const flat = mark("front", 0, 0, 0, 4);
  expect(resizeArtwork(flat, frame, area, { x: 5, y: 5 }, "front")).toEqual({ placement: flat, attempted: flat, ok: true, message: "" });
});
