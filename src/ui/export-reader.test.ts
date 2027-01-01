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
