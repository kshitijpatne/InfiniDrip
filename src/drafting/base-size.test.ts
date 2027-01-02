import { describe, expect, it } from "vitest";
import { GARMENTS } from "./recipe";

// The app reads each garment's base size as the size at step 0 and relies on there being one, so it does not carry
// a fallback label: a recipe without exactly one step-0 size, labelled M, would have to change that reading first.
describe("every garment's size run has one base size", () => {
  it.each(GARMENTS.map((recipe) => [recipe.name, recipe] as const))("%s grades from a single base size M at step 0", (_name, recipe) => {
    const base = recipe.sizes.filter((size) => size.step === 0);
    expect(base).toEqual([{ label: "M", step: 0 }]);
    expect(recipe.sizes.map((size) => size.label)).toEqual(["XS", "S", "M", "L", "XL"]);
  });
});
