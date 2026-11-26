import { describe, it, expect } from "vitest";
import {
  STRETCH_FABRICS,
  CREWNECK_STABLE_KNIT_PRESET,
  suggestedEase,
  fabricEaseNote,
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

describe("fabricEaseNote", () => {
  it("labels a woven's 0% as a preset assumption with a positive draft-allowance estimate", () => {
    const note = fabricEaseNote(woven, 100);
    expect(note).toBe("Test woven preset assumes 0% stretch. Draft allowance estimate: 10 cm (positive ease) — " +
      "check the actual fabric and intended fit before using it.");
    expect(note).not.toContain("no stretch");
  });

  it("labels a knit's stretch % as assumed and its negative estimate as unverified", () => {
    const note = fabricEaseNote(knit, 100);
    expect(note).toBe("Test knit preset assumes 50% stretch. Draft allowance estimate: -5 cm (negative ease) — " +
      "check the fabric's actual stretch, recovery and intended fit before using it.");
  });

  it("states the shipped Cotton jersey preset without a stretch-to-fit promise", () => {
    const jersey = STRETCH_FABRICS.find((f) => f.name === "Cotton jersey")!;
    expect(suggestedEase(jersey, 100)).toBe(-2.5);
    const note = fabricEaseNote(jersey, 100);
    expect(note).toBe("Cotton jersey preset assumes 25% stretch. Draft allowance estimate: -2.5 cm (negative ease) — " +
      "check the fabric's actual stretch, recovery and intended fit before using it.");
    expect(note).not.toMatch(/stretches to fit|stretches ~|typical/);
  });

  it("omits the ease direction when the rounded estimate is zero", () => {
    const flat: StretchFabric = { name: "Flat knit", family: "knit", stretchPercent: 0 };
    expect(fabricEaseNote(flat, 100)).toBe("Flat knit preset assumes 0% stretch. Draft allowance estimate: 0 cm — " +
      "check the fabric's actual stretch, recovery and intended fit before using it.");
  });
});
