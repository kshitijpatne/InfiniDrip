// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { logoFileProblem } from "./logo-file-message";
import { inspectArtworkFile } from "../surface/artwork-file";
import { UnusableArtwork } from "../surface/visible-mark";

// jsdom's files lack the two readers every browser has.
const read = (blob: Blob, how: "readAsText" | "readAsArrayBuffer"): Promise<unknown> => new Promise((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader[how](blob);
});
Blob.prototype.text ??= function (this: Blob) { return read(this, "readAsText") as Promise<string>; };
Blob.prototype.arrayBuffer ??= function (this: Blob) { return read(this, "readAsArrayBuffer") as Promise<ArrayBuffer>; };

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const svg = (body: string, attributes = ""): File => new File([`<svg ${NS} ${attributes} viewBox="0 0 10 10">${body}</svg>`],
  "mark.svg", { type: "image/svg+xml" });
/** What the real importer refuses, then what the logo path says about it. */
const refusal = async (file: File): Promise<string> => {
  try {
    await inspectArtworkFile(file, { keepOriginal: true });
  } catch (error) {
    return logoFileProblem(error);
  }
  throw new Error("The importer accepted the file.");
};
const JARGON = /<|element|attribute|importer|xmlns|xlink|XML|namespace|static/;

describe("logo file refusals", () => {
  it.each([
    ["a linked picture", svg('<image href="other.png"/>'), /separate picture.*Save it as a PNG/],
    ["a linked reference", svg('<path d="M0 0h1" href="other.svg#a"/>'), /separate picture or web page/],
    ["a link", svg("<a><rect width=\"1\" height=\"1\"/></a>"), /separate picture or web page/],
    ["only an xlink declaration", svg('<rect width="5" height="5"/>', 'xmlns:xlink="http://www.w3.org/1999/xlink"'), /extra settings.*PNG, or as a plain SVG/],
    ["a style attribute", svg('<rect width="5" height="5" style="fill:red"/>'), /extra settings/],
    ["a filter", svg('<filter id="b"><feGaussianBlur stdDeviation="1"/></filter>'), /blur, shadow.*Remove the effect, or save it as a PNG/],
    ["a filter reference", svg('<rect width="5" height="5" filter="url(#b)"/>'), /blur, shadow/],
    ["text on a path", svg("<textPath>Hi</textPath>"), /Convert the text to outlines/],
    ["a script", svg("<script/>"), /script, animation or web content.*PNG/],
    ["animation", svg("<animate/>"), /script, animation/],
    ["embedded web content", svg("<foreignObject/>"), /script, animation or web content/],
    ["a style block", svg("<style/>"), /feature that cannot be used here.*PNG/],
    ["a document type", new File([`<!DOCTYPE svg><svg ${NS}/>`], "mark.svg"), /feature that cannot be used here/],
    ["broken markup", new File(["<svg"], "mark.svg"), /cannot be read as an SVG/],
    ["a fake PNG", new File(["not a png"], "mark.png", { type: "image/png" }), /not the type its name says.*save it as a PNG/],
    ["an unsupported type", new File(["x"], "mark.gif"), /cannot be used.*PNG, JPEG, WebP or SVG/],
    ["an empty file", new File([], "mark.png"), /empty/],
  ])("says what to do about %s, without markup jargon", async (_label, file, expected) => {
    const message = await refusal(file);
    expect(message).toMatch(expected);
    expect(message).not.toMatch(JARGON);
  });

  it("keeps measurement wording, size limits and an unknown failure actionable", () => {
    expect(logoFileProblem(new UnusableArtwork("This SVG has live text."))).toBe("This SVG has live text.");
    expect(logoFileProblem(new Error("Artwork files must be 10 MB or smaller."))).toMatch(/over 10 MB/);
    expect(logoFileProblem(new Error("SVG source files must be 2 MB or smaller."))).toMatch(/over 2 MB/);
    expect(logoFileProblem(new Error("SVG has too many elements (maximum 10000)."))).toMatch(/too detailed/);
    expect(logoFileProblem(new Error("Raster images must be no larger than 4096 px in either dimension."))).toMatch(/4096 px/);
    expect(logoFileProblem(new Error("Artwork could not be decoded as a complete supported image."))).toMatch(/damaged/);
    expect(logoFileProblem("nope")).toBe("This file could not be checked. Save it as a PNG and try again.");
  });
});
