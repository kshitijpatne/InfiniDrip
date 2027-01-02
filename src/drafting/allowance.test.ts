import { describe, expect, it } from "vitest";
import { allowanceFor } from "./allowance";

describe("piece-specific cutting allowances", () => {
  it("prefers an exact piece edge, then a shared edge, then the default", () => {
    const spec = {
      default: 0.5,
      byEdge: { hem: 1 },
      byPieceEdge: { front: { hem: 2 } },
    } as const;
    expect(allowanceFor(spec, "hem", "front")).toBe(2);
    expect(allowanceFor(spec, "hem", "sleeve")).toBe(1);
    expect(allowanceFor(spec, "hem")).toBe(1);
    expect(allowanceFor(spec, "unknown", "sleeve")).toBe(0.5);
  });
});

it("preserves the host allowance on either side of a dart unless the new cut edge has its own rule", () => {
  const rules = { default: 1, byEdge: { hem: 2, "hem~d2": 3 }, byPieceEdge: { front: { hem: 2.5, "hem~d3": 4 } } };
  expect(allowanceFor(rules, "hem~d1", "front")).toBe(2.5);
  expect(allowanceFor(rules, "hem~d2", "front")).toBe(3);
  expect(allowanceFor(rules, "hem~d3", "front")).toBe(4);
});
