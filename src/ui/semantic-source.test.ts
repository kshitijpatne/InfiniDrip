import { expect, it } from "vitest";
import { STANDARD_M, WOVEN_SHIRT } from "../drafting";
import { draftSemanticSource } from "./semantic-source";

it("keeps the same semantic source for an unused saved measurement and replaces it for a used one", () => {
  const sourceInputs = { measurements: { chest: STANDARD_M.chest }, options: {} };
  const source = draftSemanticSource(WOVEN_SHIRT, STANDARD_M, {}, sourceInputs, null);
  expect(source.baseBlock?.roles.front).toBeDefined();
  expect(draftSemanticSource(WOVEN_SHIRT, { ...STANDARD_M, inseam: STANDARD_M.inseam + 3 }, {}, sourceInputs, source)).toBe(source);
  const changed = { ...STANDARD_M, chest: STANDARD_M.chest + 2 };
  const different = draftSemanticSource(WOVEN_SHIRT, changed, {},
    { ...sourceInputs, measurements: { chest: changed.chest } }, source);
  expect(different.key).not.toBe(source.key);
  expect(different.baseBlock).not.toEqual(source.baseBlock);
});

it("retains a failed source safely and can draft it again after recovery", () => {
  const sourceInputs = { measurements: {}, options: {} };
  const broken = { ...WOVEN_SHIRT, draft() { throw new Error("The sleeve could not be drawn."); } };
  const first = draftSemanticSource(broken, STANDARD_M, {}, sourceInputs, null);
  expect(first).toMatchObject({ baseBlock: null, status: "failed", error: "The sleeve could not be drawn." });
  expect(draftSemanticSource(broken, STANDARD_M, {}, sourceInputs, first)).toBe(first);
  const untyped = { ...WOVEN_SHIRT, draft() { throw Object.create(null); } };
  expect(draftSemanticSource(untyped, STANDARD_M, {}, sourceInputs, first)).toMatchObject({
    baseBlock: null, status: "failed", error: "This garment could not be opened. Choose it again from the garment catalog.",
  });
  expect(draftSemanticSource(WOVEN_SHIRT, STANDARD_M, {}, sourceInputs, first)).toMatchObject({ status: "checking" });
});
