// Text fitting for the ASCII-only PDF writers. They draw with the standard,
// non-embedded Helvetica (see assemblePdf), so a line's printed width is known
// exactly from the font's published AFM advance widths — no per-character
// average that a run of wide glyphs (W, M, @) could exceed.

/** Helvetica advance widths, 1/1000 em, for printable ASCII 32 (space)..126 (~). */
const HELVETICA_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, // space ! " # $ % & ' ( ) * + , - . /
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, // 0-9 : ; < = > ?
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, // @ A-O
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, // P-Z [ \ ] ^ _
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, // ` a-o
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, // p-z { | } ~
];

/**
 * Fold text to the printable-ASCII set the writers emit: typographic dashes
 * and the times sign become their ASCII stand-ins and every other character
 * outside 32..126 becomes `?`, one per code point. PDF string escaping is a
 * separate, later step.
 */
export function pdfAscii(s: string): string {
  let out = "";
  for (const ch of s) {
    if (ch === "–" || ch === "—") out += "-"; // en / em dash
    else if (ch === "×") out += "x"; // multiplication sign
    else {
      const code = ch.charCodeAt(0);
      out += code < 32 || code > 126 ? "?" : ch;
    }
  }
  return out;
}

/** Advance width in pt of already-ASCII text set in Helvetica at fontSize. */
export function helveticaWidthPt(ascii: string, fontSize: number): number {
  let units = 0;
  for (let i = 0; i < ascii.length; i++) units += HELVETICA_WIDTHS[ascii.charCodeAt(i) - 32]!;
  return (units * fontSize) / 1000;
}

/**
 * Wrap text so every line's visible ink fits its width, without losing a
 * character: the returned lines concatenate back to exactly `pdfAscii(value)`.
 * Lines break after a run of spaces (kept as invisible trailing space); a
 * token wider than a whole line is split between characters, never shortened,
 * hyphenated or elided. The first line may be wider than continuation lines
 * (for a hanging indent).
 */
export function wrapHelvetica(value: string, fontSize: number, firstWidthPt: number, restWidthPt = firstWidthPt): string[] {
  const lines: string[] = [];
  let line = "";
  let lineWidth = 0;
  const limit = (): number => (lines.length === 0 ? firstWidthPt : restWidthPt);
  const breakLine = (): void => {
    lines.push(line);
    line = "";
    lineWidth = 0;
  };
  for (const token of pdfAscii(value).match(/ *[^ ]+ *| +/g) ?? []) {
    const word = token.trimEnd();
    const wordWidth = helveticaWidthPt(word, fontSize);
    if (line !== "" && lineWidth + wordWidth > limit()) breakLine();
    if (wordWidth <= limit()) {
      line += token;
      lineWidth += helveticaWidthPt(token, fontSize);
      continue;
    }
    for (const ch of token) {
      const charWidth = helveticaWidthPt(ch, fontSize);
      if (ch !== " " && line !== "" && lineWidth + charWidth > limit()) breakLine();
      line += ch;
      lineWidth += charWidth;
    }
  }
  lines.push(line);
  return lines;
}
