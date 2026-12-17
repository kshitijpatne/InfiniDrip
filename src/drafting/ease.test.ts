import { describe, it, expect } from "vitest";
import {
  STRETCH_FABRICS,
  CREWNECK_STABLE_KNIT_PRESET,
  suggestedEase,
  StretchFabric,
} from "./ease";

const woven: StretchFabric = { name: "Test woven", family: "woven", stretchPercent: 0 };
const knit: StretchFabric = { name: "Test knit", family: "knit", stretchPercent: 50 };

describe("STRETCH_FABRICS", () => {
  it("includes at least one woven and one knit", () => {
    expect(STRETCH_FABRICS.some((f) => f.family === "woven")).toBe(true);
    expect(STRETCH_FABRICS.some((f) => f.family === "knit")).toBe(true);
  });

  it("exposes the stable sweatshirt width seed without presenting it as measured performance", () => {
    expect(STRETCH_FABRICS).toContain(CREWNECK_STABLE_KNIT_PRESET);
    expect(CREWNECK_STABLE_KNIT_PRESET).toEqual({
      name: "Stable sweatshirt knit (10% width seed)", family: "knit", stretchPercent: 10,
    });
  });
});

describe("suggestedEase", () => {
  it("suggests positive ease for a woven", () => {
    expect(suggestedEase(woven, 100)).toBeGreaterThan(0);
  });

  it("suggests negative ease for a knit", () => {
    expect(suggestedEase(knit, 100)).toBeLessThan(0);
  });

  it("scales knit negative ease with the chest", () => {
    expect(suggestedEase(knit, 120)).toBeLessThan(suggestedEase(knit, 80));
  });

  it("rounds to the nearest 0.5 cm", () => {
    const e = suggestedEase(knit, 100);
    expect(e * 2).toBe(Math.round(e * 2));
  });
});

describe("preset stretch (S1347 DZ-W2)", () => {
  it("keeps the preset's estimate but offers no fabric note to show it", async () => {
    const jersey = STRETCH_FABRICS.find((f) => f.name === "Cotton jersey")!;
    expect(suggestedEase(jersey, 100)).toBe(-2.5);
    expect(Object.keys(await import("./ease"))).not.toContain("fabricEaseNote");
  });
});
