import { describe, expect, it } from "vitest";
import { a0ExportStatus } from "./a0-export-status";

describe("A0 export availability copy", () => {
  it("keeps the standard full-sheet state available", () => {
    expect(a0ExportStatus([], false)).toEqual({
      disabled: false,
      description: "Full-sheet print · selected size",
      title: null,
    });
  });

  it("disables A0 when an oversized piece has no opted-in A0 overflow path", () => {
    expect(a0ExportStatus(["trouser back"], false)).toEqual({
      disabled: true,
      description: "trouser back is too big for one A0 sheet. Use the tiled PDF.",
      title: "trouser back is too big for one A0 sheet. Use the tiled PDF.",
    });
  });

  it("names every oversized piece in the tiled-PDF correction", () => {
    const status = a0ExportStatus(["trouser front", "trouser back"], false);
    expect(status.disabled).toBe(true);
    expect(status.description).toBe("trouser front, trouser back are too big for one A0 sheet. Use the tiled PDF.");
    expect(status.title).toBe(status.description);
  });

  it("explains true-scale tile assembly when the recipe allows it", () => {
    expect(a0ExportStatus(["Circle skirt front"], true)).toEqual({
      disabled: false,
      description: "A0 sheets tile oversized pieces at true scale. Print at 100% and align the registration marks; a separate scale-check page is included.",
      title: "Oversized pieces are tiled across A0 sheets at true scale; print at 100% and align the registration marks.",
    });
  });
});
