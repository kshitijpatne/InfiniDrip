import { describe, expect, it } from "vitest";
import { exportReaderMarkup, type ExportReaderInput } from "./export-reader";

const base: ExportReaderInput = {
  garment: "Woven shirt", sizes: ["S", "M"], showTolerance: true,
  rows: [{ label: "Chest", values: [100, 104], tolerance: 1 }, { label: "Cuff", values: [22, null] }],
  bom: [], construction: [], artwork: null,
};

describe("the Tech Pack reader's markup", () => {
  it("prints one column per size, and an approved not-applicable cell as N/A rather than a number", () => {
    const html = exportReaderMarkup(base);
    expect(html).toContain('<th scope="col">S</th><th scope="col">M</th>');
    expect(html).toContain("<td>104.0</td>");
    expect(html).toContain('<td title="Approved as not applicable to this size">N/A</td>');
  });

  it("a style with its own size plan keeps the sentence and the full table", () => {
    const html = exportReaderMarkup({ ...base, ownSizes: ["S", "M"] });
    expect(html).toContain("This style has its own size plan. The file prints 2 sizes: S, M.");
    expect(html).toContain("export-reader__table--sizes");
  });

  it("says which design the files are made from when it has facts, and nothing when it has none", () => {
    const html = exportReaderMarkup({ ...base, facts: ["Style: Oxford.", "Latest saved version: Version 3, today."] });
    expect(html).toContain('data-export-reader-section="design"');
    expect(html).toContain("<li>Style: Oxford.</li>");
    expect(exportReaderMarkup(base)).not.toContain("Which design this is");
  });

  it("escapes what it is given", () => {
    const html = exportReaderMarkup({ ...base, facts: ["Style: <b>x</b>"] });
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
});

it("distinguishes finished ink, unavailable pictures and a size that has placement notes only", () => {
  const mark = { id: "chest", fileName: "<mark>.png", widthCm: 20, heightCm: 10, cx: 2, cy: 3, rotationDeg: 0, dx: 2, dy: 3, image: null, expectsPicture: true };
  const ref = { garment: base.garment, sizeLabel: "M", pieces: [] };
  const piece = { role: "front", name: "Front", cut: [], sew: [], marks: [
    { ...mark, problem: "", visible: { centre: { x: 2, y: 3 }, corners: [{ x: 0, y: 2 }, { x: 4, y: 2 }, { x: 4, y: 4 }, { x: 0, y: 4 }], widthCm: 4, heightCm: 2, dx: 2, dy: 3 } },
    { ...mark, id: "missing", fileName: "missing.png", problem: "Image missing: add it again." },
  ] };
  const result = exportReaderMarkup({ ...base, sizes: ["M"], rows: [], ownSizes: ["M"], artwork: { ...ref, pieces: [piece] } });
  expect(result).toContain("prints 1 size: M.");
  expect(result).toContain("&lt;mark&gt;.png");
  expect(result).toContain("4.0 x 2.0 cm visible mark (picture box 20.0 x 10.0 cm)");
  expect(result).toContain("2.0, 3.0 cm from the piece centre");
  expect(result).toContain("Fits inside the printable area");
  expect(result).toContain("Image missing: add it again.");
  expect(exportReaderMarkup({ ...base, artwork: ref })).not.toContain('data-export-reader-section="artwork"');
  const notes = exportReaderMarkup({ ...base, artwork: { ...ref, notes: ["This size has no front piece."] } });
  expect(notes).toContain("This size has no front piece.");
  expect(notes).not.toContain("Printed size");
});
