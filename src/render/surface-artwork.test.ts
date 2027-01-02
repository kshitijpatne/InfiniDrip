import { describe, expect, it } from "vitest";
import { artworkLayerMarkup, type ArtworkDrawItem } from "./surface-artwork";

describe("artwork layer placement and controls", () => {
  it("omits an empty layer and keeps a labelled target when a placed image has not loaded", () => {
    expect(artworkLayerMarkup("translate(10 20)", [])).toBe("");
    const mark: ArtworkDrawItem = {
      id: "maker-mark", assetId: "local-mark", cx: 5, cy: 6, width: 4, height: 2, rotationDeg: 0,
      zOrder: 1, clear: false, url: null,
    };
    const layer = artworkLayerMarkup("translate(10 20)", [mark], "", true);
    expect(layer).not.toContain("data-piece-role");
    expect(layer).toContain('translate(10 20)');
    expect(layer).toContain('aria-label="Artwork maker-mark"');
    expect(layer).toContain('stroke-dasharray="4 3"');
    expect(layer).not.toContain("href=");
  });
});
