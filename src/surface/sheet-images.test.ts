// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { exportSurfaceSheet } from "../export/surface-sheet";
import type { ArtworkPlacement } from "./placement";
import { sheetImages, type SheetImageSources } from "./sheet-images";

const placement = (id: string, assetId: string | undefined, extra: Partial<ArtworkPlacement> = {}): ArtworkPlacement => ({
  id, kind: "print", pieceRole: "front", widthCm: 8, heightCm: 6, zOrder: 1, sourceName: `${id}.png`,
  transform: { dx: 2, dy: 3, scale: 1.5, rotationDeg: 0 }, ...(assetId ? { assetId } : {}), ...extra,
});
const LOCAL = `local-${"a".repeat(32)}-png`;
const bytes = (text: string): Blob => new Blob([text], { type: "image/png" });
const sources = (over: Partial<SheetImageSources> = {}): SheetImageSources => ({
  local: async (id) => (id === LOCAL ? bytes("local-bytes") : null),
  builtinUrl: (id) => (id === "builtin-met-1" ? "/art/one.png" : null),
  fetchBlob: async () => bytes("bundled-bytes"),
  ...over,
});

describe("print sheet images", () => {
  it("reads local and bundled pictures once each, and names the ones it cannot read", async () => {
    const placements = [placement("a", LOCAL), placement("b", LOCAL), placement("c", "builtin-met-1"), placement("d", "builtin-met-9"), placement("e", `local-${"b".repeat(32)}-png`), placement("plain", undefined)];
    const map = await sheetImages(placements, sources());
    expect([...map.keys()].sort()).toEqual([LOCAL, "builtin-met-1", "builtin-met-9", `local-${"b".repeat(32)}-png`].sort());
    expect(map.get(LOCAL)).toMatchObject({ ok: true });
    expect(map.get("builtin-met-1")).toMatchObject({ ok: true });
    expect(map.get("builtin-met-9")).toEqual({ ok: false, reason: "this bundled image is no longer available" });
    expect(map.get(`local-${"b".repeat(32)}-png`)).toMatchObject({ ok: false });
  });

  it("reports a picture that fails to load instead of dropping it", async () => {
    const map = await sheetImages([placement("c", "builtin-met-1")], sources({ fetchBlob: async () => { throw new Error("offline"); } }));
    expect(map.get("builtin-met-1")).toEqual({ ok: false, reason: "offline" });
  });

  it("draws each picture on the sheet at its printed size and pose, and says which were left out", async () => {
    const placements = [placement("a", LOCAL, { transform: { dx: 0, dy: 0, scale: 2, rotationDeg: 90 } }), placement("gone", "builtin-met-9")];
    const svg = exportSurfaceSheet(placements, "Demo", await sheetImages(placements, sources()));
    const image = svg.match(/<image data-placement-image="a"[^>]*>/)![0];
    expect(image).toContain('width="16"');
    expect(image).toContain('height="12"');
    expect(image).toContain("rotate(90 ");
    expect(image).toContain('href="data:image/png;base64,');
    expect(svg).toContain("image drawn");
    expect(svg).toContain("IMAGE NOT DRAWN: this bundled image is no longer available");
    expect(svg).not.toContain('data-placement-image="gone"');
  });

  it("is the same file as before when no pictures are given", () => {
    const placements = [placement("a", LOCAL)];
    expect(exportSurfaceSheet(placements, "Demo", undefined)).toBe(exportSurfaceSheet(placements, "Demo"));
    expect(exportSurfaceSheet(placements, "Demo")).not.toContain("<image");
  });
});
