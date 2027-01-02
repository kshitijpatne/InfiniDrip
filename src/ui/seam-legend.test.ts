import { describe, expect, it } from "vitest";
import { STANDARD_M } from "../drafting";
import { SHORTS } from "../drafting/recipe";
import { seamPairsForPiece } from "../edit/seam-link";
import { plainPatternName } from "../edit/plain-names";
import { edgeShapesMarkup, seamLegendMarkup } from "./seam-legend";

describe("seam legend names", () => {
  const block = SHORTS.draft(STANDARD_M, {});
  const pairs = seamPairsForPiece(block, "frontRight");
  const markup = seamLegendMarkup(pairs, { canEdit: true, refusals: new Map(), pieceName: (roleId) => block.roles[roleId]?.name ?? roleId });

  it("reads camelCase and separated pattern names as plain words", () => {
    expect(plainPatternName("sideHipToThigh")).toBe("side hip to thigh");
    expect(plainPatternName("pocket-opening_row~2")).toBe("pocket opening row 2");
  });

  it("names every side by the piece's own name and plain edges, never a role key or edge id", () => {
    const text = markup.replace(/<[^>]*>/g, " ") + markup.replace(/[^"]*"([^"]*)"/g, " $1");
    expect(pairs.length).toBeGreaterThan(0);
    expect(markup).toContain("shorts front right (");
    expect(markup).toMatch(/shorts back right \(side upper, side hip to thigh and side thigh to hem\)/);
    for (const internal of ["frontRight", "backRight", "sideUpper", "sideHipToThigh", "sideThighToHem", "inseamThighToHem"]) {
      expect(text).not.toContain(internal);
    }
  });

  it("uses the same plain reading for the curved-edge actions", () => {
    const html = edgeShapesMarkup([{ index: 0, name: "crotchCurve", flat: false }], true);
    expect(html).toContain("crotch curve");
    expect(html).not.toContain("crotchCurve");
  });
});

it("omits the seam legend for an unsewn piece", () => {
  expect(seamLegendMarkup([], { canEdit: true, refusals: new Map(), pieceName: (name) => name })).toBe("");
});
