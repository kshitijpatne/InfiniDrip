import { describe, expect, it } from "vitest";
import { STANDARD_M } from "../drafting";
import { TEE } from "../drafting/recipe";
import { draftMeasurements } from "./draft-measurements";

describe("draft measurements after a piece changes", () => {
  it("omits a missing or invalid landmark while keeping an independent finished measurement", () => {
    const block = TEE.draft(STANDARD_M, {});
    const poms = TEE.poms;
    const original = draftMeasurements(block, poms, ["chest", "length"]);
    expect(original.map(({ field }) => field)).toEqual(["chest", "length"]);
    const { front: _removed, ...roles } = block.roles;
    expect(draftMeasurements({ ...block, roles }, poms, ["chest", "length"])).toEqual([]);
    const chest = poms.find(({ label }) => label === "Body chest (finished)")!;
    expect(draftMeasurements(block, poms.map((entry) => entry === chest ? { ...entry, measure: () => NaN } : entry), ["chest", "length"]))
      .toEqual(original.filter(({ field }) => field === "length"));
  });
});
