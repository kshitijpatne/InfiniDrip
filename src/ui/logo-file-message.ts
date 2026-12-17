// Why a file cannot be used as a Tee logo, in words a person can act on.
//
// The shared safe importer decides what is accepted; this only rewords its
// refusals for the logo path. Other artwork forms keep the importer's text.

import { UnusableArtwork } from "../surface/visible-mark";

const AS_PNG = "Save it as a PNG and add that instead.";

/** First match wins. */
const REASONS: readonly (readonly [RegExp, string])[] = [
  [/10 MB or smaller/, "This file is over 10 MB. Save a smaller copy and add that."],
  [/2 MB or smaller/, `This SVG is over 2 MB. ${AS_PNG}`],
  [/too many elements/, `This SVG is too detailed. ${AS_PNG}`],
  [/4096 px/, "This image is more than 4096 px wide or tall. Make a smaller copy and add that."],
  [/non-empty/, "This file is empty. Choose another file."],
  [/Unsupported artwork type/, "This file type cannot be used. Save the artwork as a PNG, JPEG, WebP or SVG file."],
  [/do(es)? not match/, "This file is not the type its name says. Open it in an image editor and save it as a PNG."],
  [/<image>|links and external references|SVG links/, `This SVG links to or holds a separate picture or web page. ${AS_PNG}`],
  [/<textPath>|Text is only allowed/, "This SVG has text that cannot be used. Convert the text to outlines, or save it as a PNG."],
  [/<(filter|fe[A-Za-z]+)>|attribute filter /, "This SVG uses a blur, shadow or other effect that cannot be used. Remove the effect, or save it as a PNG."],
  [/script|animation|Embedded HTML/i, `This SVG contains a script, animation or web content. ${AS_PNG}`],
  [/not well-formed|valid SVG image/, "This file cannot be read as an SVG. Save it again, or save it as a PNG."],
  [/SVG attribute|CSS\/style/, "This SVG was saved with extra settings that cannot be used here. Save it as a PNG, or as a plain SVG, and add that."],
  [/could not be decoded|dimensions are invalid/, "This image is damaged or incomplete. Save it again and add that."],
  [/SVG/, `This SVG uses a feature that cannot be used here. ${AS_PNG}`],
];

export function logoFileProblem(error: unknown): string {
  // Measurement refusals are already written for the person.
  if (error instanceof UnusableArtwork) return error.message;
  const text = error instanceof Error ? error.message : "";
  return REASONS.find(([pattern]) => pattern.test(text))?.[1]
    ?? "This file could not be checked. Save it as a PNG and try again.";
}
