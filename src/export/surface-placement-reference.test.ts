// The artwork judged on each size's own drawn pieces, and carried inside a tech pack as pages with the pictures
// embedded once.
import { describe, expect, it } from "vitest";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { GARMENTS, STANDARD_M, type GarmentRecipe } from "../drafting";
import { clearOffset } from "../surface/default-position";
import { pieceFrames } from "../surface/piece-frames";
import type { ArtworkPlacement } from "../surface/placement";
import { PAGE_A4 } from "./pdf";
import { exportTechPackV2 } from "./techpack";
import { placementReference } from "./surface-placement-reference";
import { placementPagesForPack } from "./surface-placement-pdf";

const shirt = GARMENTS.find((recipe) => recipe.name === "woven-shirt")!;
const optionsFor = (recipe: GarmentRecipe): Record<string, number> => Object.fromEntries((recipe.options ?? [])
  .filter((option) => !option.optional && option.appliesToStarterEntryId === undefined)
  .map((option) => [option.id, option.defaultValue]));
const blockFor = (chestExtra: number) => shirt.draft({ ...STANDARD_M, chest: STANDARD_M.chest + chestExtra }, optionsFor(shirt));
const picture = { width: 2, height: 2, rgba: new Uint8Array(16).fill(200) };
const mark = (over: Partial<ArtworkPlacement> = {}): ArtworkPlacement => ({
  id: "chest", kind: "print", pieceRole: "front", widthCm: 4, heightCm: 4, zOrder: 0, sourceName: "tiger.png", assetId: "builtin-test-mark",
  transform: { dx: 0, dy: 0, scale: 1, rotationDeg: 0 }, ...over,
});
const base = (block: ReturnType<typeof blockFor> | null, sizeLabel: string, placements: ArtworkPlacement[]) =>
  placementReference({ garment: "Woven shirt", sizeLabel, block, allowances: shirt.allowances, placements, pictures: new Map([["builtin-test-mark", picture]]) });

describe("artwork on each size's own pieces", () => {
  it("judges the same saved offsets on each size's drawn piece, so the position on the piece and the room change with size", () => {
    const small = blockFor(-12);
    const large = blockFor(16);
    const frameS = pieceFrames(small, shirt.allowances);
    const spot = clearOffset(frameS.area!("front")!, frameS.frames.get("front")!, 4, 4)!;
    const placements = [mark({ transform: { dx: spot.dx, dy: spot.dy, scale: 1, rotationDeg: 0 } })];
    const s = base(small, "S", placements);
    const l = base(large, "XL", placements);
    const front = (ref: typeof s) => ref.pieces.find((piece) => piece.role === "front")!;
    expect(front(s).marks).toHaveLength(1);
    expect(front(l).marks).toHaveLength(1);
    expect(Math.max(...front(l).cut.map((p) => p.x))).toBeGreaterThan(Math.max(...front(s).cut.map((p) => p.x)));
    expect(front(s).marks[0]!.problem).toBe("");
    expect(front(s).marks[0]!.image).toBe(picture);
  });

  it("says what a size cannot place: a piece it does not have, an unfinished entry, a pattern that cannot be drawn", () => {
    const block = blockFor(0);
    const ref = base(block, "M", [mark(), mark({ id: "ghost", pieceRole: "no-such-piece" }), { ...mark({ id: "broken" }), widthCm: -1 }]);
    expect(ref.notes!.some((note) => /"ghost".*no-such-piece.*size M/.test(note))).toBe(true);
    expect(ref.notes!.some((note) => /"broken".*not complete/.test(note))).toBe(true);
    const none = base(null, "XL", [mark()]);
    expect(none.pieces).toEqual([]);
    expect(none.notes![0]).toContain("size XL cannot be drawn");
    expect(base(block, "M", []).notes).toBeUndefined();
  });
});

const parse = (text: string): Promise<PDFDocument> => PDFDocument.load(new TextEncoder().encode(text), { updateMetadata: false });
const imageCount = (doc: PDFDocument): number => [...doc.context.enumerateIndirectObjects()]
  .filter(([, obj]) => obj instanceof PDFRawStream && obj.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")).length;

describe("placement pages inside the all-sizes tech pack", () => {
  const spotFor = (block: ReturnType<typeof blockFor>) => {
    const frames = pieceFrames(block, shirt.allowances);
    return clearOffset(frames.area!("front")!, frames.frames.get("front")!, 4, 4)!;
  };

  it("adds a page per size and piece, embeds a shared picture once, and leaves the pack byte-identical without it", async () => {
    const blocks = [blockFor(-12), blockFor(0), blockFor(16)];
    const spot = spotFor(blocks[0]!);
    const placements = [mark({ transform: { dx: spot.dx, dy: spot.dy, scale: 1, rotationDeg: 0 } })];
    const refs = ["S", "M", "XL"].map((label, i) => base(blocks[i]!, label, placements));
    const pages = await placementPagesForPack(refs, PAGE_A4);
    expect(pages).not.toBeNull();
    expect(pages!.streams).toHaveLength(3);
    expect(pages!.images).toHaveLength(1);

    const plain = exportTechPackV2(shirt, STANDARD_M, PAGE_A4, undefined, optionsFor(shirt));
    const withPages = exportTechPackV2(shirt, STANDARD_M, PAGE_A4, undefined, optionsFor(shirt), [], "", undefined, undefined, pages!);
    expect(exportTechPackV2(shirt, STANDARD_M, PAGE_A4, undefined, optionsFor(shirt), [], "", undefined, undefined, undefined)).toBe(plain);
    const plainDoc = await parse(plain);
    const doc = await parse(withPages);
    expect(doc.getPageCount()).toBe(plainDoc.getPageCount() + 3);
    expect(imageCount(plainDoc)).toBe(0);
    expect(imageCount(doc)).toBe(2);
    expect(withPages).toContain("Artwork placement:");
    expect(withPages).toContain("size XL");
  });

  it("returns nothing when no size places anything, and a sentence page when a size cannot", async () => {
    expect(await placementPagesForPack([base(blockFor(0), "M", [])], PAGE_A4)).toBeNull();
    const pages = await placementPagesForPack([base(null, "XL", [mark()])], PAGE_A4);
    expect(pages!.streams).toHaveLength(1);
    expect(pages!.streams[0]).toContain("Artwork not placed: XL");
    expect(pages!.images).toHaveLength(0);
  });
});
