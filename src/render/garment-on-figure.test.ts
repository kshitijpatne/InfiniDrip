// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { HOODIE, SKIRT, TEE, TROUSER, WOVEN_SHIRT } from "../drafting/recipe";
import { STANDARD_M } from "../drafting";
import { BLUEPRINT } from "./theme";
import { figureLandmarks, FIGURE_VIEWBOX } from "./figure";
import { garmentOverlay, overlayNote } from "./garment-on-figure";

const bounds = (svg: string): { minX: number; maxX: number; minY: number; maxY: number } => {
  const d = svg.match(/ d="([^"]+)"/)![1]!;
  const nums = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((p) => [Number(p[1]), Number(p[2])] as const);
  return {
    minX: Math.min(...nums.map((p) => p[0])), maxX: Math.max(...nums.map((p) => p[0])),
    minY: Math.min(...nums.map((p) => p[1])), maxY: Math.max(...nums.map((p) => p[1])),
  };
};

describe("garment on the figure", () => {
  it("lays a top's front from the shoulder high point, centred, at the figure's scale", () => {
    const block = TEE.draft(STANDARD_M, {});
    const overlay = garmentOverlay(block, STANDARD_M, "front", "tee", BLUEPRINT);
    expect(overlay.placed.length).toBeGreaterThan(0);
    const box = bounds(overlay.svg);
    // Half the body (front piece) is 27.5 cm wide at the chest; mirrored, the garment is centred on x = 0.
    expect(overlay.svg).toContain('transform="scale(-1 1)"');
    expect(box.minY).toBeCloseTo(0, 1);
    expect(overlay.hem!.y).toBeCloseTo(STANDARD_M.length, 0);
    expect(overlay.svg).toContain('data-mirrored="true"');
  });

  it("starts a skirt or trousers at the figure's waist", () => {
    const waist = figureLandmarks(STANDARD_M).waistY;
    for (const recipe of [SKIRT, TROUSER]) {
      const overlay = garmentOverlay(recipe.draft(STANDARD_M, {}), STANDARD_M, "front", recipe.name, BLUEPRINT);
      expect(overlay.placed.length).toBeGreaterThan(0);
      expect(overlay.svg).toContain('transform="translate(0 ' + waist + ')"');
    }
  });

  it("keeps a trouser pair as it is drawn and mirrors only a lone half", () => {
    const trouser = garmentOverlay(TROUSER.draft(STANDARD_M, {}), STANDARD_M, "front", "trouser", BLUEPRINT);
    expect(trouser.svg).not.toContain("data-mirrored");
    const shirt = garmentOverlay(WOVEN_SHIRT.draft(STANDARD_M, {}), STANDARD_M, "back", "woven-shirt", BLUEPRINT);
    expect(shirt.placed).toEqual(expect.arrayContaining(["woven back lower", "woven back yoke"]));
    expect(shirt.svg.match(/data-mirrored/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("moves with the measurements: more ease is a wider garment on the same frame", () => {
    const wide = { ...STANDARD_M, chest: STANDARD_M.chest + 20 };
    const a = bounds(garmentOverlay(TEE.draft(STANDARD_M, {}), STANDARD_M, "front", "tee", BLUEPRINT).svg);
    const b = bounds(garmentOverlay(TEE.draft(wide, {}), wide, "front", "tee", BLUEPRINT).svg);
    expect(b.maxX - a.maxX).toBeGreaterThan(4);
    expect(b.maxX).toBeLessThan(FIGURE_VIEWBOX.x + FIGURE_VIEWBOX.width);
  });

  it("does not pretend the side view or the small parts are placed, and says so", () => {
    const block = HOODIE.draft(STANDARD_M, {});
    const side = garmentOverlay(block, STANDARD_M, "side", "hoodie", BLUEPRINT);
    expect(side.svg).toBe("");
    expect(side.note).toMatch(/no garment depth/);
    const front = garmentOverlay(block, STANDARD_M, "front", "hoodie", BLUEPRINT);
    const note = overlayNote([front]);
    expect(note).toMatch(/Drape is not simulated/);
    expect(note).toMatch(/Outside this projection:/);
    expect(note).toMatch(/hood/i);
  });
});
