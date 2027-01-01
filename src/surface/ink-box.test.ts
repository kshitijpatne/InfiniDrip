import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M, type GarmentRecipe } from "../drafting";
import { artworkReadout, moveArtwork, resizeArtwork, resizeArtworkBy, artworkCentre } from "./artwork-drag";
import { inkCentreOffset, inkCornersAt, inkIsSmaller, inkRectangle, visibleOffset, visibleSize } from "./ink-box";
import { artworkInPiece, artworkInsidePiece, coverageRatio, pieceFrames } from "./piece-frames";
import { surfaceGuidance } from "../guidance/surface-notes";
import { clearOffset } from "./default-position";
import { checkMark } from "./print-area";
import { surfaceAdd, surfaceKey, type SurfaceBook } from "./store";
import type { ArtworkPlacement } from "./placement";

const mark = (role: string, dx: number, dy: number, widthCm = 10, heightCm = 10, scale = 1, rotationDeg = 0): ArtworkPlacement => ({
  id: "logo", kind: "print", pieceRole: role, widthCm, heightCm, zOrder: 0, sourceName: "logo.png",
  transform: { dx, dy, scale, rotationDeg },
});
const optionsFor = (recipe: GarmentRecipe): Record<string, number> => Object.fromEntries((recipe.options ?? [])
  .filter((option) => !option.optional && option.appliesToStarterEntryId === undefined)
  .map((option) => [option.id, option.defaultValue]));
const shirt = GARMENTS.find((recipe) => recipe.name === "woven-shirt")!;
const block = shirt.draft(STANDARD_M, optionsFor(shirt));
const frames = pieceFrames(block, shirt.allowances);
const front = frames.frames.get("front")!;
const area = frames.area!("front")!;
// A picture whose ink is 40% x 30% of its canvas, sitting in the top left corner of it.
const corner = { w: 0.4, h: 0.3, x: 0.05, y: 0.1 };

describe("the visible ink of a picture on its piece", () => {
  it("is a rectangle inside the canvas, turned with the artwork", () => {
    const p = mark("front", 0, 0, 10, 10);
    expect(inkIsSmaller(corner)).toBe(true);
    expect(inkIsSmaller({ w: 1, h: 1 })).toBe(false);
    expect(inkIsSmaller(null)).toBe(false);
    expect(visibleSize(p, corner)).toEqual({ widthCm: 4, heightCm: 3 });
    // Left of and above the canvas centre: (0.05 + 0.2 - 0.5) * 10 and (0.1 + 0.15 - 0.5) * 10.
    const shift = inkCentreOffset(p, corner);
    expect(shift.x).toBeCloseTo(-2.5, 9);
    expect(shift.y).toBeCloseTo(-2.5, 9);
    const corners = inkCornersAt(p, { x: 20, y: 30 }, corner);
    expect(corners.map((c) => [c.x, c.y])).toEqual([[15.5, 26], [19.5, 26], [19.5, 29], [15.5, 29]].map(([x, y]) => [expect.closeTo(x!, 9), expect.closeTo(y!, 9)]));
    // A quarter turn carries the offset round with the artwork.
    const turned = inkCentreOffset(mark("front", 0, 0, 10, 10, 1, 90), corner);
    expect(turned.x).toBeCloseTo(2.5, 9);
    expect(turned.y).toBeCloseTo(-2.5, 9);
    expect(inkRectangle({ w: 0.5, h: 0.5 })).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
  });

  it("a mark whose canvas runs past the piece but whose ink is inside it is judged by its ink", () => {
    const spot = clearOffset(area, front, 4, 4)!;
    // A 40 cm canvas centred on a good spot cannot fit; its 4 cm ink, centred, does.
    const big = mark("front", spot.dx, spot.dy, 40, 40);
    const ink = { w: 0.1, h: 0.1 };
    expect(artworkInsidePiece(big, front)).toBe(false);
    expect(artworkInsidePiece(big, front, ink)).toBe(true);
    expect(checkMark(area, artworkInPiece(big, front)).ok).toBe(false);
    expect(checkMark(area, artworkInPiece(big, front, ink)).ok).toBe(true);
    expect(coverageRatio(big, front, ink)!).toBeCloseTo(coverageRatio(big, front)! * 0.01, 9);
  });

  it("guidance follows what prints once the ink is known, and says nothing extra when it is not", () => {
    const spot = clearOffset(area, front, 4, 4)!;
    const big = mark("front", spot.dx, spot.dy, 40, 40);
    const book: SurfaceBook = surfaceAdd({}, surfaceKey("woven-shirt", "S"), "S", big);
    const without = surfaceGuidance(book, surfaceKey("woven-shirt", "S"), "S", frames);
    expect(without.some((note) => /runs past the edge/.test(note.text))).toBe(true);
    const measured = pieceFrames(block, shirt.allowances, () => ({ w: 0.1, h: 0.1 }));
    const withInk = surfaceGuidance(book, surfaceKey("woven-shirt", "S"), "S", measured);
    expect(withInk.some((note) => /runs past the edge|too close/.test(note.text))).toBe(false);
  });

  it("moves, sizes and reads back the visible mark in whole tenths, keeping the canvas to follow it", () => {
    const spot = clearOffset(area, front, 5, 5)!;
    const start = mark("front", spot.dx, spot.dy, 10, 10);
    const moved = moveArtwork(start, front, area, { x: 0.04, y: 0 }, "front", corner);
    expect(moved.ok).toBe(true);
    const there = visibleOffset(moved.placement, corner);
    expect(Math.abs(there.x * 10 - Math.round(there.x * 10))).toBeLessThan(1e-6);
    // Resizing sets the VISIBLE width to a whole tenth and keeps the visible mark's centre where it was.
    const before = visibleOffset(start, corner);
    const bigger = resizeArtworkBy(start, front, area, 0.5, "front", corner);
    expect(bigger.ok).toBe(true);
    expect(visibleSize(bigger.placement, corner).widthCm).toBeCloseTo(4.5, 6);
    expect(visibleSize(bigger.placement, corner).heightCm).toBeCloseTo(3.375, 6);
    const after = visibleOffset(bigger.placement, corner);
    expect(after.x).toBeCloseTo(before.x, 1);
    expect(after.y).toBeCloseTo(before.y, 1);
    // A pointer 2x as far from the visible mark's centre as its corner doubles the visible width.
    const centre = artworkCentre(start, front);
    const shift = inkCentreOffset(start, corner);
    const reach = Math.hypot(2, 1.5);
    const doubled = resizeArtwork(start, front, area, { x: centre.x + shift.x + reach * 2 * 0.8, y: centre.y + shift.y + reach * 2 * 0.6 }, "front", corner);
    expect(visibleSize(doubled.placement, corner).widthCm).toBeCloseTo(8, 6);
    // Refused, not shrunk or shifted: the reason is given and the saved placement is the start.
    const far = moveArtwork(start, front, area, { x: 900, y: 0 }, "front", corner);
    expect(far.ok).toBe(false);
    expect(far.placement).toBe(start);
  });

  it("reads the visible mark's own size and place, not the canvas's", () => {
    const p = mark("front", 0, 0, 10, 10);
    expect(artworkReadout(p, corner)).toBe("Visible mark 4.0 × 3.0 cm (picture box 10.0 × 10.0 cm), 2.5 cm left, 2.5 cm up of the piece centre");
    expect(artworkReadout(p, { w: 0.4, h: 0.3 })).toBe("Visible mark 4.0 × 3.0 cm (picture box 10.0 × 10.0 cm), at the piece centre");
  });
});
