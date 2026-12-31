// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { STANDARD_M, blockPieces, garmentForConstruction } from "../drafting";
import { mainPreviewPieces } from "./catalog-preview";
import { STARTER_REGISTRY } from "./starter-registry";
import { templateDifferences, templateOverlayMarkup } from "./template-preview";

const teeEntry = STARTER_REGISTRY.entries.find((entry) => entry.recipeId === "tee"
  && entry.configuration.measurements.length !== undefined
  && entry.configuration.measurements.length !== STANDARD_M.length)!;
const tee = garmentForConstruction("tee");

describe("template preview", () => {
  it("lists only the measurements the template would change", () => {
    const next = teeEntry.configuration.measurements.length;
    expect(templateDifferences(teeEntry, STANDARD_M)).toContain(`Length: ${STANDARD_M.length} → ${next} cm`);
    expect(templateDifferences(teeEntry, { ...STANDARD_M, ...teeEntry.configuration.measurements })).toEqual([]);
  });

  it("overlays the template outline on the current one without changing either input", () => {
    const measurements = { ...STANDARD_M };
    const host = document.createElement("div");
    host.innerHTML = templateOverlayMarkup({ entry: teeEntry, recipe: tee, measurements, options: {} });
    const now = host.querySelector(".template-overlay-current")!.getAttribute("d");
    expect(now).toBeTruthy();
    expect(host.querySelector(".template-overlay-next")!.getAttribute("d")).not.toBe(now);
    expect(measurements).toEqual(STANDARD_M);
  });

  it("draws no comparison across garments or from inputs that cannot be drafted", () => {
    const otherRecipe = garmentForConstruction("skirt");
    expect(templateOverlayMarkup({ entry: teeEntry, recipe: otherRecipe, measurements: STANDARD_M, options: {} })).toBe("");
    const empty = { ...tee, draft: () => ({ ...tee.draft(STANDARD_M), pieces: [], roles: {} }) };
    expect(templateOverlayMarkup({ entry: teeEntry, recipe: empty, measurements: STANDARD_M, options: {} })).toBe("");
    const broken = { ...tee, draft: () => { throw new Error("cannot draft"); } };
    expect(templateOverlayMarkup({ entry: teeEntry, recipe: broken, measurements: STANDARD_M, options: {} })).toBe("");
  });
});

describe("card preview pieces", () => {
  it("keeps up to three large pieces in drafting order and drops small parts", () => {
    for (const name of ["woven-shirt", "jeans", "tee"]) {
      const recipe = garmentForConstruction(name);
      const all = blockPieces(recipe.draft(STANDARD_M));
      const kept = mainPreviewPieces(all);
      expect(kept.length).toBeGreaterThan(1);
      expect(kept.length).toBeLessThanOrEqual(3);
      expect(kept).toEqual(all.filter((piece) => kept.includes(piece)));
    }
    expect(mainPreviewPieces(blockPieces(tee.draft(STANDARD_M))).map((piece) => piece.name))
      .toEqual(blockPieces(tee.draft(STANDARD_M)).map((piece) => piece.name));
  });
});
