// The artwork placement pages, read back with a real PDF parser: one page per piece that carries artwork, a picture
// embedded for each distinct image, and the numbers a maker needs in the page's own text.
import { describe, expect, it, vi } from "vitest";
import * as encoder from "./placement-pdf";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { exportSurfacePlacementPdf, placementPagesForPack, type SurfacePlacementMark, type SurfacePlacementPiece } from "./surface-placement-pdf";

const load = (text: string): Promise<PDFDocument> => PDFDocument.load(new TextEncoder().encode(text), { updateMetadata: false });
const text = (doc: PDFDocument): string => [...doc.context.enumerateIndirectObjects()]
  .flatMap(([, obj]) => obj instanceof PDFRawStream ? [new TextDecoder().decode(obj.contents)] : []).join("\n");
const images = (doc: PDFDocument): number => [...doc.context.enumerateIndirectObjects()]
  .filter(([, obj]) => obj instanceof PDFRawStream && obj.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")).length;

const picture = { width: 2, height: 2, rgba: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 128]) };
const square = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 60 }, { x: 0, y: 60 }];
const mark = (over: Partial<SurfacePlacementMark> = {}): SurfacePlacementMark => ({
  id: "chest-print", fileName: "tiger.png", widthCm: 12, heightCm: 8, cx: 20, cy: 24, rotationDeg: 0, dx: 0, dy: -6,
  image: picture, problem: "", expectsPicture: true, ...over,
});
const piece = (role: string, marks: SurfacePlacementMark[]): SurfacePlacementPiece => ({ role, name: role, cut: square, sew: square, marks });
const reference = (pieces: SurfacePlacementPiece[]) => ({ garment: "Woven shirt", sizeLabel: "M", pieces });

describe("artwork placement pages for every garment but the Tee", () => {
  it("makes no file when no piece carries artwork", async () => {
    expect(await exportSurfacePlacementPdf(reference([piece("front", []), piece("back", [])]))).toBeNull();
  });

  it("makes one page per piece with artwork, draws each distinct picture once, and states the numbers", async () => {
    const pdf = (await exportSurfacePlacementPdf(reference([
      piece("front", [mark(), mark({ id: "second", dx: 4.04, dy: 0, rotationDeg: 30 })]),
      piece("back", []),
      piece("sleeve", [mark({ id: "sleeve-patch", image: { ...picture } })]),
    ])))!;
    const doc = await load(pdf);
    expect(doc.getPageCount()).toBe(2);
    // front's two marks share one picture; the sleeve's picture is another object: 2 pictures, each with its mask.
    expect(images(doc)).toBe(4);
    const content = text(doc);
    expect(content).toContain("(Artwork placement: front)");
    expect(content).toContain("(Artwork placement: sleeve)");
    expect(content).toContain("(12.0 x 8.0 cm \\(the picture's whole box\\))");
    expect(content).toContain("6.0 cm up of the centre of the piece's cut box");
    expect(content).toContain("4.0 cm right");
    expect(content).toContain("Rotated 30 degrees clockwise");
    expect(content).toContain("Clear of the seams and the hem.");
  });

  it("says why a mark has no room, and draws only a frame when the picture is missing", async () => {
    const pdf = (await exportSurfacePlacementPdf(reference([
      piece("front", [mark({ image: null, problem: "Artwork \"chest-print\" is too close to the side seam: keep 1 cm away (short by 0.4 cm)." })]),
    ])))!;
    const doc = await load(pdf);
    expect(images(doc)).toBe(0);
    const content = text(doc);
    expect(content).toContain("too close to the side seam");
    expect(content).toContain("only its frame is drawn");
  });

  it("keeps all marks, long filenames and unavailable placements inside the pages", async () => {
    const marks = Array.from({ length: 8 }, (_, index) => mark({
      id: "mark-" + index, fileName: "Wide Artwork Filename ".repeat(6) + "end-" + index + ".png",
      cx: 1, cy: index + 15, widthCm: 80, heightCm: 10, rotationDeg: 25,
    }));
    const data = { ...reference([piece("front", marks)]), notes: ["Artwork on collar: piece missing from this size."] };
    const doc = await load((await exportSurfacePlacementPdf(data))!);
    expect(doc.getPageCount()).toBeGreaterThan(2);
    expect(text(doc)).toContain("Artwork placement notes: front");
    expect(text(doc)).toContain("Artwork on collar: piece missing from this size.");
    for (const item of marks) expect(text(doc)).toContain("end-" + item.id.slice(-1) + ".png");
    for (const [, object] of doc.context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream) || object.dict.get(PDFName.of("Subtype"))) continue;
      const content = new TextDecoder().decode(object.contents);
      for (const [, x, y] of content.matchAll(/Tf ([0-9.]+) ([0-9.]+) Td/g)) {
        expect(Number(x)).toBeGreaterThan(0);
        expect(Number(y)).toBeGreaterThan(55);
      }
    }
    const pack = (await placementPagesForPack([data], { width: 21, height: 29.7 }))!;
    expect(pack.streams[pack.streams.length - 1]).toContain("size.");
    expect(pack.images).toHaveLength(1);
  });

  it("shows a piece too big for a sheet at a stated reduction, and says it", async () => {
    const big = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 300 }, { x: 0, y: 300 }];
    const pdf = (await exportSurfacePlacementPdf(reference([{ role: "front", name: "front", cut: big, sew: big, marks: [mark()] }])))!;
    expect(text(await load(pdf))).toMatch(/Drawn at 1:\d+\.\d\d/);
  });
});

it("uses a true-size sheet when available and keeps an unavailable picture as a frame in a whole-run pack", async () => {
  const small = [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 9 }, { x: 0, y: 9 }];
  const data = reference([{ ...piece("front", [mark({ image: null, cx: 4, cy: 4, widthCm: 4, heightCm: 3 })]), cut: small, sew: small }]);
  const file = await load((await exportSurfacePlacementPdf(data))!);
  expect(file.getPageCount()).toBe(1);
  expect(text(file)).toContain("True size. Print at 100 %");
  expect(images(file)).toBe(0);
  const pages = await placementPagesForPack([data], { width: 21, height: 29.7 });
  expect(pages!.images).toEqual([]);
  expect(pages!.streams.join("\n")).toContain("only its frame is drawn");
  expect(await placementPagesForPack([reference([])], { width: 21, height: 29.7 })).toBeNull();
});

it("makes a page of sentences alone when no piece carries artwork but some artwork could not be placed", async () => {
  const notes = ["Artwork on collar: piece missing from this size."];
  const doc = await load((await exportSurfacePlacementPdf({ ...reference([piece("front", [])]), notes }))!);
  expect(doc.getPageCount()).toBe(1);
  expect(text(doc)).toContain("Artwork not placed: M");
  expect(text(doc)).toContain("Artwork on collar: piece missing from this size.");
  expect(await exportSurfacePlacementPdf({ ...reference([piece("front", [])]), notes: [] })).toBeNull();
  expect((await placementPagesForPack([{ ...reference([]), notes }], { width: 21, height: 29.7 }))!.streams).toHaveLength(1);
});

it("keeps the requested artwork and resource names while the image encoder is suspended", async () => {
  const packPage = { width: 21, height: 29.7 };
  const requested = () => ({ ...reference([piece("front", [mark()])]), notes: ["Keep this placement note."] });
  const expected = requested();
  const stableFile = await exportSurfacePlacementPdf(expected);
  const stablePack = await placementPagesForPack([expected], packPage);
  const marks = [mark()];
  const data = { ...reference([piece("front", marks)]), notes: [...expected.notes] };
  let release!: () => void;
  const suspended = new Promise<void>((resolve) => { release = resolve; });
  const encode = encoder.imageObject;
  const spy = vi.spyOn(encoder, "imageObject").mockImplementation(async (...args) => {
    await suspended;
    return encode(...args);
  });
  try {
    const file = exportSurfacePlacementPdf(data);
    const pack = placementPagesForPack([data], packPage);
    expect(spy).toHaveBeenCalledTimes(2);
    marks[0] = mark({ id: "replacement", image: { ...picture } });
    data.pieces.push(piece("back", [marks[0]!]));
    data.notes[0] = "A note from the next draft.";
    release();
    const pdf = (await file)!;
    expect(pdf).toBe(stableFile);
    expect(await pack).toEqual(stablePack);
    const doc = await load(pdf);
    expect(images(doc)).toBe(2);
    expect(text(doc)).toContain("/Im0 Do");
    expect(text(doc)).toContain("Keep this placement note.");
    expect(text(doc)).not.toContain("replacement");
  } finally {
    release();
    spy.mockRestore();
  }
});

it("refuses invalid drawing coordinates in either placement file", async () => {
  const placed = piece("front", [mark()]);
  const packPage = { width: 21, height: 29.7 };
  await expect(exportSurfacePlacementPdf(reference([{ ...placed, cut: [{ x: Infinity, y: 0 }] }])))
    .rejects.toThrow("invalid drawing coordinates");
  await expect(placementPagesForPack([reference([{ ...placed, sew: [{ x: 0, y: NaN }] }])], packPage))
    .rejects.toThrow("invalid drawing coordinates");
});

it("prints the ink dimensions and signed centre offsets from a placed picture, including its separate canvas frame", async () => {
  const cut = [{ x: 0, y: 0 }, { x: 18, y: 0 }, { x: 18, y: 21 }, { x: 0, y: 21 }];
  const placed = mark({ fileName: "", cx: 8, cy: 9, visible: {
    centre: { x: 11, y: 12 }, corners: [{ x: 10, y: 11 }, { x: 12, y: 11 }, { x: 12, y: 13 }, { x: 10, y: 13 }],
    widthCm: 2, heightCm: 2, dx: -1.04, dy: 2.04,
  } });
  const doc = await load((await exportSurfacePlacementPdf(reference([{ ...piece("front", [placed]), cut, sew: cut }])))!);
  const content = text(doc);
  expect(content).toContain("Visible mark 2.0 x 2.0 cm");
  expect(content).toContain("12.0 x 8.0 cm");
  expect(content).toContain("1.0 cm left, 2.0 cm down");
  expect(content).toContain("q [2 2] 0 d");
  expect(content).toContain("/Im0 Do");
});
