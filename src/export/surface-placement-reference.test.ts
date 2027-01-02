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

describe("a picture with transparent margins", () => {
  // 10 x 10 pixels: only the middle 2 x 2 is visible, so the mark is 20% of the box each way.
  const margins = (() => {
    const rgba = new Uint8Array(10 * 10 * 4);
    for (let y = 4; y < 6; y++) for (let x = 4; x < 6; x++) rgba.set([10, 20, 30, 255], (y * 10 + x) * 4);
    return { width: 10, height: 10, rgba };
  })();
  const spot = (() => {
    const frames = pieceFrames(blockFor(0), shirt.allowances);
    return clearOffset(frames.area!("front")!, frames.frames.get("front")!, 4, 4)!;
  })();
  const run = (placements: ArtworkPlacement[]) => placementReference({
    garment: "Woven shirt", sizeLabel: "M", block: blockFor(0), allowances: shirt.allowances, placements,
    pictures: new Map([["builtin-test-mark", margins]]),
  });

  it("reads the visible mark from the picture's own pixels and reports its true printed size and place", () => {
    const ref = run([mark({ widthCm: 20, heightCm: 20, transform: { dx: spot.dx, dy: spot.dy, scale: 1, rotationDeg: 0 } })]);
    const found = ref.pieces.find((piece) => piece.role === "front")!.marks[0]!;
    expect(found.visible!.centre).toEqual({ x: found.cx, y: found.cy });
    expect(found.visible!.widthCm).toBeCloseTo(4, 9);
    expect(found.visible!.heightCm).toBeCloseTo(4, 9);
    // Centred ink: its centre is the canvas centre.
    expect(found.visible!.dx).toBeCloseTo(spot.dx, 9);
    // The whole 20 cm box would be too big for the piece; the 4 cm mark is what prints, and it has room.
    expect(found.widthCm).toBe(20);
    expect(found.problem).toBe("");
  });

  it("uses the rotated ink centre for the crosshair and the placement readout", async () => {
    const image = { width: 10, height: 10, rgba: new Uint8Array(10 * 10 * 4) };
    for (const i of [18, 19, 28, 29]) image.rgba[i * 4 + 3] = 255;
    // 20 x 10 cm box, ink centre (8, -3) cm before turning 90 degrees clockwise.
    const block = blockFor(0);
    const ref = placementReference({
      garment: "Woven shirt", sizeLabel: "M", block, allowances: shirt.allowances,
      placements: [mark({ widthCm: 20, heightCm: 10, transform: { dx: 1, dy: -2, scale: 1, rotationDeg: 90 } })],
      pictures: new Map([["builtin-test-mark", image]]),
    });
    const piece = ref.pieces.find((candidate) => candidate.role === "front")!;
    const found = piece.marks[0]!;
    expect(found.visible!.dx).toBeCloseTo(4, 9);
    expect(found.visible!.dy).toBeCloseTo(6, 9);
    expect(found.visible!.widthCm).toBe(4);
    expect(found.visible!.heightCm).toBe(2);
    const content = (await placementPagesForPack([ref], PAGE_A4))!.streams[0]!;
    const spans = [...content.matchAll(/^(-?[\d.]+) (-?[\d.]+) m (-?[\d.]+) (-?[\d.]+) l S$/gm)];
    const horizontal = spans.find((span) => span[2] === span[4])!;
    const imageMatrix = content.match(/(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) cm \/Im\d+ Do/)!;
    const [a, b, c, d, tx, ty] = imageMatrix.slice(1).map(Number) as [number, number, number, number, number, number];
    // PDF image coordinates start at the bottom left. The ink centre is at (0.9, 0.8) in the image.
    expect((Number(horizontal[1]) + Number(horizontal[3])) / 2).toBeCloseTo(tx + 0.9 * a + 0.8 * c, 2);
    expect(Number(horizontal[2])).toBeCloseTo(ty + 0.9 * b + 0.8 * d, 2);
    expect(content).toContain("4.0 cm right, 6.0 cm down");
  });

  it("still refuses a visible mark that is too close, and names the piece", () => {
    const ref = run([mark({ widthCm: 20, heightCm: 20, transform: { dx: 400, dy: 0, scale: 1, rotationDeg: 0 } })]);
    expect(ref.pieces.find((piece) => piece.role === "front")!.marks[0]!.problem).toMatch(/too close|off the/);
  });

  it("is said on the placement page in the mark's own size, with the whole box named beside it", async () => {
    const ref = run([mark({ widthCm: 20, heightCm: 20, transform: { dx: spot.dx, dy: spot.dy, scale: 1, rotationDeg: 0 } })]);
    const pages = await placementPagesForPack([ref], PAGE_A4);
    expect(pages!.streams.join("\n")).toContain("Visible mark 4.0 x 4.0 cm");
    expect(pages!.streams.join("\n")).toContain("box is 20.0 x 20.0 cm");
  });
});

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

it("does not claim printable ink for a fully transparent saved picture", () => {
  const ref = placementReference({ garment: "Woven shirt", sizeLabel: "M", block: blockFor(0), allowances: shirt.allowances,
    placements: [mark()], pictures: new Map([["builtin-test-mark", { width: 2, height: 2, rgba: new Uint8Array(16) }]]) });
  const printed = ref.pieces.find(({ role }) => role === "front")!.marks[0]!;
  expect(printed.visible).toBeUndefined();
  expect(printed.problem).toBe("The picture contains no visible ink.");
  expect(printed.widthCm).toBe(4);
});

it("uses measured ink for a reader frame while an asset is still unavailable", () => {
  const placed = mark({ widthCm: 20, heightCm: 10 });
  const frameOnly = { ...placed, id: "unpictured", assetId: undefined };
  const input = { garment: "Woven shirt", sizeLabel: "M", block: blockFor(0), allowances: shirt.allowances,
    placements: [placed, frameOnly], pictures: new Map(),
  };
  const ref = placementReference({ ...input, ink: (entry) => entry === placed ? { x: 0.4, y: 0.4, w: 0.2, h: 0.2 } : null });
  const [pictureFrame, plainFrame] = ref.pieces.find((piece) => piece.role === "front")!.marks;
  expect(pictureFrame).toMatchObject({ image: null, expectsPicture: true, widthCm: 20, visible: { widthCm: 4, heightCm: 2 } });
  expect(plainFrame).toMatchObject({ image: null, expectsPicture: false });
  expect(plainFrame!.visible).toBeUndefined();
  expect(placementReference(input).pieces.find((piece) => piece.role === "front")!.marks[0]!.visible).toBeUndefined();
});
