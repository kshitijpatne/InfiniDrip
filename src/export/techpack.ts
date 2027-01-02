// Legacy tech-pack draft writer retained for export byte-identity compatibility.
// It rides the SAME PDF spine as the tiled export (assemblePdf / pt), but
// composes a multi-page document rather than print-at-home tiles:
//
//   Page 1  Flat sketch   — the real drafted front/back/sleeve outlines (sample
//                           size), scaled to fit, each piece labelled. (Callout
//                           leaders to the POM points arrive in slice 23-b.)
//   Page 2  Spec          — the graded POM table (one column per size), the same
//                           self-measuring spec sheet the Spec view shows.
//   Page 3  BOM + build   — the recipe's bill of materials and construction stubs.
//   Page 4  Fit Record    — the SAME POMs as page 2, but only the base/sample
//                           size, with blank ruled space next to each for a real,
//                           sewn measurement (slice 45). The checker verifies
//                           sewability, never fit — this page is how fit gets
//                           verified: print it, sew the sample size, measure the
//                           finished garment, write the numbers in by hand.
//
// The sketch is drawn at the BASE (sample) size; the table grades across the whole
// run. It is deliberately NOT wired to the per-size export picker — a tech pack is
// a whole-style document, not one size's cutting file. Page 4 uses that same base
// size on purpose: it's the exact block sampleSpec() (drafting/fit-compare.ts)
// reads, so the sketch, the table, and the Fit Record can never quietly disagree
// about what "predicted" means.
//
// Like the tiled writer, every byte is printable ASCII (no binary streams), so it
// opens in any reader — which is why `pdfString` forces text to a safe ASCII set
// and escapes the PDF string metacharacters ( ) and \.

import {
  GarmentRecipe,
  Measurements,
  Block,
  Pom,
  SpecRow,
  gradeRecipeRun,
  specSheet,
  modeledPomLabel,
  withModeledPomLabels,
  blockPieces,
  NO_ALLOWANCE,
  sampleSpec,
  pomsForRecipeOptions,
  PieceNotches,
  lineMark,
  StretchFabric,
  GarmentOptions,
} from "../drafting";
import { flattenPiece, layoutPieces, polylineBounds } from "./layout";
import { assemblePdf, pt, PAGE_A4, PageSize } from "./pdf";
import type { PlacementPages } from "./surface-placement-pdf";
import { pdfAscii, wrapHelvetica } from "./pdf-text";
import { formatMeasurementValue } from "../measurement-display";
import { grainlineMarkSegments, resolveGrainline } from "../render/notch";
import { patternMarksPdfOps } from "./pattern-mark";
import type { ArtworkPlacement } from "../surface/placement";
import { effectiveSize, placementError } from "../surface/placement";
import { surfacePlaceable } from "../surface/store";

const M = 1.5; // cm page margin, all four sides

// ── PDF text helpers ──────────────────────────────────────────────────────────

/**
 * Make a string safe inside a PDF `(...)` literal: escape the metacharacters
 * `\ ( )`, fold the typographic dashes / times sign we actually use down to
 * ASCII, and replace anything else outside printable ASCII with `?`.
 */
export function pdfString(s: string): string {
  return pdfAscii(s).replace(/[\\()]/g, "\\$&");
}

/** Readable centimetre text, shared with the on-screen measurement labels. */
const cm = (value: number): string => formatMeasurementValue(value, "cm");

/** One line of left-set text at (xCm, yCm-from-top), in pt, PDF coords. */
function text(xCm: number, yTopCm: number, size: number, str: string, page: PageSize): string {
  return `BT /F1 ${size} Tf ${pt(xCm)} ${pt(page.height - yTopCm)} Td (${pdfString(str)}) Tj ET`;
}

/** A horizontal rule from the left margin to the right margin at yCm-from-top. */
function rule(yTopCm: number, page: PageSize): string {
  const y = pt(page.height - yTopCm);
  return `0 0 0 RG 0.4 w ${pt(M)} ${y} m ${pt(page.width - M)} ${y} l S`;
}

// ── Legacy page 1: all-piece pattern overview ────────────────────────────────

function sketchStream(
  block: Block,
  poms: readonly Pom[],
  label: string,
  page: PageSize,
  compactLabels = false
): string {
  const flats = blockPieces(block).map((p) => flattenPiece(p, NO_ALLOWANCE));
  const layout = layoutPieces(flats);

  const titleH = 2.2;
  const gutter = 5.5; // left column reserved for callout labels
  const printW = page.width - 2 * M - gutter;
  const printH = page.height - 2 * M - titleH;
  const s = Math.min(printW / layout.width, printH / layout.height); // fit, keep aspect
  const leftCm = M + gutter + (printW - layout.width * s) / 2; // centre in the sketch area
  const topCm = M + titleH;
  const mx = (x: number): number => pt(leftCm + x * s);
  const my = (y: number): number => pt(page.height - (topCm + y * s));

  const lines: string[] = [text(M, M + 1, 13, `${label} - Tech Pack`, page), "0 0 0 RG 0.6 w"];
  for (const [pieceIndex, piece] of layout.pieces.entries()) {
    const pts = piece.sew;
    const head = `${mx(pts[0].x)} ${my(pts[0].y)} m`;
    const rest = pts.slice(1).map((p) => `${mx(p.x)} ${my(p.y)} l`).join(" ");
    lines.push(`${head} ${rest} h S`);
    const b = polylineBounds(piece.sew);
    const labelText = piece.name.toUpperCase();
    // The sketch already carries the recipe title. Drop its repeated prefix
    // only for this compact trouser sketch so narrow component labels stay
    // legible; the full role names remain in the cutting/A0 outputs.
    const displayLabel = compactLabels
      ? labelText.replace(/^TROUSER /, "")
        .replace(/^POCKET BAG LEFT$/, "BAG L")
        .replace(/^POCKET BAG RIGHT$/, "BAG R")
      : labelText;
    const labelSize = compactLabels
      ? Math.max(3.2, Math.min(8, pt(Math.max(b.width * s - 0.4, 0.8)) / (displayLabel.length * 0.52)))
      : 8;
    const labelX = compactLabels
      ? leftCm + (b.minX + b.width / 2) * s - displayLabel.length * labelSize * 0.25 / pt(1)
      : leftCm + b.minX * s;
    const labelY = topCm + (b.minY + b.height) * s + 0.6 +
      (compactLabels && pieceIndex >= 4 ? (pieceIndex - 4) * 0.8 : 0);
    lines.push(text(labelX, labelY, labelSize, displayLabel, page));
  }

  // Callout leaders: the front is drawn as pieces[0], translated by the layout;
  // recover that translation, then point each anchored POM's label at its point.
  const dx = layout.pieces[0].sew[0].x - flats[0].sew[0].x;
  const dy = layout.pieces[0].sew[0].y - flats[0].sew[0].y;
  const anchored = poms.filter((p) => p.anchor);
  const step = printH / (anchored.length + 1);
  anchored.forEach((pom, i) => {
    const a = pom.anchor!(block); // front-piece coords
    const ax = mx(a.x + dx);
    const ay = my(a.y + dy);
    const labelY = topCm + step * (i + 1);
    lines.push(`0.4 0.4 0.4 RG 0.4 w ${pt(M + gutter - 0.3)} ${pt(page.height - labelY)} m ${ax} ${ay} l S`);
    lines.push(`0 0 0 rg ${ax} ${ay} ${pt(0.2)} ${pt(0.2)} re f`); // a dot at the point
    lines.push(text(M, labelY - 0.15, 7, pom.label, page));
  });
  return lines.join("\n");
}

// ── Readable pattern-piece overview (additive digital remediation) ───────────

/**
 * Lay out independent fit-to-cell pattern-piece illustrations for the current
 * UI export. These are reference illustrations only: pieces are individually
 * scaled, are not a finished-garment technical flat, and must never be cut
 * from this page. The old sketchStream remains byte-compatible for the
 * protected legacy export contract.
 */
function overviewSketchStreams(
  block: Block,
  label: string,
  page: PageSize,
  grainlines: readonly PieceNotches[] = [],
): string[] {
  const pieces = blockPieces(block).map((piece) => ({
    name: piece.name.toUpperCase(),
    source: piece,
    outline: flattenPiece(piece, NO_ALLOWANCE).sew,
  }));
  const columns = 2;
  const rows = 2;
  const perPage = columns * rows;
  const pageCount = Math.max(1, Math.ceil(pieces.length / perPage));
  const gap = 0.55;
  const gridTop = M + 2.65;
  const gridBottom = page.height - M;
  const cellW = (page.width - 2 * M - gap) / columns;
  const cellH = (gridBottom - gridTop - gap) / rows;
  const pages: string[] = [];

  for (let sheet = 0; sheet < pageCount; sheet++) {
    const first = sheet * perPage;
    const current = pieces.slice(first, first + perPage);
    const lines: string[] = [
      text(M, M + 1, 13, `${label} - Pattern Piece Overview (${sheet + 1}/${pageCount})`, page),
      text(M, M + 1.8, 8, "Each piece is fitted independently. NOT TO SCALE - never cut from this overview.", page),
      text(M, M + 2.25, 8, "POM names and size values are listed on the Measurement Spec page.", page),
    ];

    current.forEach((piece, localIndex) => {
      const slot = localIndex;
      const column = slot % columns;
      const row = Math.floor(slot / columns);
      const cellX = M + column * (cellW + gap);
      const cellY = gridTop + row * (cellH + gap);
      const xPt = pt(cellX);
      const yPt = pt(page.height - cellY - cellH);
      lines.push(`0.6 w ${xPt} ${yPt} ${pt(cellW)} ${pt(cellH)} re S`);
      lines.push(text(cellX + 0.3, cellY + 0.55, 8, `${String(first + slot + 1).padStart(2, "0")} - ${piece.name}`, page));

      const bounds = polylineBounds(piece.outline);
      const drawingLeft = cellX + 0.4;
      const drawingRight = cellX + cellW - 0.4;
      const drawingTop = cellY + 1.0;
      const drawingBottom = cellY + cellH - 0.4;
      const scale = Math.min(
        (drawingRight - drawingLeft) / bounds.width,
        (drawingBottom - drawingTop) / bounds.height,
      );
      const left = drawingLeft + ((drawingRight - drawingLeft) - bounds.width * scale) / 2;
      const top = drawingTop + ((drawingBottom - drawingTop) - bounds.height * scale) / 2;
      const mx = (x: number): number => pt(left + (x - bounds.minX) * scale);
      const my = (y: number): number => pt(page.height - (top + (y - bounds.minY) * scale));
      const head = `${mx(piece.outline[0].x)} ${my(piece.outline[0].y)} m`;
      const rest = piece.outline.slice(1).map((point) => `${mx(point.x)} ${my(point.y)} l`).join(" ");
      lines.push(`0.6 w ${head} ${rest} h S`);
      const grainlineRule = grainlines.find((entry) => entry.pieceName === piece.source.name);
      if (grainlineRule) {
        const grainline = resolveGrainline(piece.source, grainlineRule.grainline);
        const marks = grainlineMarkSegments(grainline, 0.3, grainlineRule.grainline.chevronsFollowGrainline).map((segment, index) => lineMark(
          "placementLine",
          `tech-pack-grainline-${index + 1}`,
          { x: left + (segment.start.x - bounds.minX) * scale, y: top + (segment.start.y - bounds.minY) * scale },
          { x: left + (segment.end.x - bounds.minX) * scale, y: top + (segment.end.y - bounds.minY) * scale },
        ));
        lines.push(`0 0 0 RG 0.5 w ${patternMarksPdfOps(marks, page.height)}`);
      }
    });
    pages.push(lines.join("\n"));
  }
  return pages;
}

// ── Page 2: the graded spec table ─────────────────────────────────────────────

function tableStream(
  sizes: readonly string[],
  rows: readonly SpecRow[],
  page: PageSize,
  measurementSpecNote?: string,
  toleranceColumn = true,
): string {
  const labelW = 7.5; // cm reserved for the POM label column
  const tolW = toleranceColumn ? 2.0 : 0; // cm reserved for the tolerance column
  const colW = (page.width - 2 * M - labelW - tolW) / sizes.length;
  const tolX = M + labelW;
  const colX = (i: number): number => M + labelW + tolW + i * colW;

  const lines: string[] = [text(M, M + 1, 13, "Measurement Spec (cm)", page)];
  const noteLines = measurementSpecNote === undefined ? [] : wrapPackText(measurementSpecNote, page.width - 2 * M, 7.5);
  noteLines.forEach((line, index) => lines.push(text(M, M + 1.65 + index * 0.34, 7.5, line, page)));
  let y = M + 2.4 + noteLines.length * 0.34;
  if (toleranceColumn) lines.push(text(tolX, y, 9, "Tol +/-", page));
  sizes.forEach((sz, i) => lines.push(text(colX(i), y, 9, sz, page)));
  y += 0.5;
  lines.push(rule(y, page));
  y += 0.6;
  for (const row of rows) {
    lines.push(text(M, y, 9, row.label, page));
    if (toleranceColumn) lines.push(text(tolX, y, 9, row.tolerance === undefined ? "-" : cm(row.tolerance), page));
    row.values.forEach((v, i) => lines.push(text(colX(i), y, 9, cm(v), page)));
    y += 0.62;
  }
  return lines.join("\n");
}

// ── Page 3: BOM + construction ────────────────────────────────────────────────

function bomStream(tp: GarmentRecipe["techPack"], page: PageSize): string {
  const c1 = M;
  const c2 = M + 6.5;
  const c3 = page.width - M - 2.5;

  const lines: string[] = [text(M, M + 1, 13, "Bill of Materials", page)];
  let y = M + 2.4;
  lines.push(text(c1, y, 9, "Material", page), text(c2, y, 9, "Placement", page), text(c3, y, 9, "Qty", page));
  y += 0.5;
  lines.push(rule(y, page));
  y += 0.6;
  for (const r of tp.bom) {
    lines.push(text(c1, y, 9, r.material, page), text(c2, y, 9, r.placement, page), text(c3, y, 9, r.qty, page));
    y += 0.62;
  }
  y += 1.4;
  lines.push(text(M, y, 13, "Construction", page));
  y += 1.2;
  tp.construction.forEach((step, i) => {
    lines.push(text(M, y, 9, `${i + 1}. ${step}`, page));
    y += 0.62;
  });
  return lines.join("\n");
}

/** Wrap text at word boundaries using a conservative Helvetica width estimate. */
function wrapPackText(value: string, maxWidthCm: number, fontSize: number): string[] {
  const maxChars = Math.max(1, Math.floor((maxWidthCm * pt(1)) / (fontSize * 0.55)));
  const words = value.trim().split(/\s+/).filter(Boolean);
  const result: string[] = [];
  let current = "";
  for (const word of words) {
    if (word.length > maxChars) {
      if (current) result.push(current);
      current = "";
      for (let offset = 0; offset < word.length; offset += maxChars) {
        result.push(word.slice(offset, offset + maxChars));
      }
    } else if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      result.push(current);
      current = word;
    }
  }
  if (current) result.push(current);
  return result.length ? result : [""];
}

/** A plan spec row: raw cm per declared size, or null for an approved not-applicable POM. */
interface GradePlanSpecRow {
  readonly label: string;
  readonly values: readonly (number | null)[];
  readonly tolerance?: number;
}

const NOT_APPLICABLE_NOTE = "N/A = approved not-applicable POM; its full reason is on the Point-of-measure exceptions page.";

/** Paginated plan spec; exact-value mode preserves authored cm values. */
function gradePlanTableStreams(
  sizes: readonly string[],
  rows: readonly GradePlanSpecRow[],
  page: PageSize,
  exactValues = true,
  measurementSpecNote?: string,
  toleranceColumn = true,
): string[] {
  const labelW = 7.5;
  const tolW = toleranceColumn ? 2 : 0;
  // Three size columns (~2.8 cm on A4) keep a full-precision raw value such as
  // 16.00781059358212 (~2.6 cm at 8 pt) inside its own column; four overlapped.
  const sizesPerPage = 3;
  const hasNotApplicable = rows.some((row) => row.values.includes(null));
  const measurementNoteLines = measurementSpecNote === undefined ? [] : wrapPackText(measurementSpecNote, page.width - 2 * M, 8);
  const noteHeight = measurementNoteLines.length * 0.34 + (measurementNoteLines.length > 0 && hasNotApplicable ? 0.34 : 0);
  const maxRows = Math.max(1, Math.floor((page.height - 2 * M - 5 - noteHeight) / 0.62));
  const pages: string[] = [];
  for (let sizeStart = 0; sizeStart < sizes.length; sizeStart += sizesPerPage) {
    const labels = sizes.slice(sizeStart, sizeStart + sizesPerPage);
    const colW = (page.width - 2 * M - labelW - tolW) / labels.length;
    const labelsWrapped = labels.map((label) => wrapPackText(label, colW - 0.2, 8));
    const headLines = Math.max(...labelsWrapped.map((lines) => lines.length));
    const pageRows = rows.length === 0 ? [[]] : Array.from({ length: Math.ceil(rows.length / maxRows) }, (_, i) =>
      rows.slice(i * maxRows, (i + 1) * maxRows));
    pageRows.forEach((rowGroup, rowPage) => {
      const lines = [text(M, M + 1, 13,
        `Measurement Spec (cm) - size columns ${sizeStart + 1}-${sizeStart + labels.length}${pageRows.length > 1 ? ` - ${rowPage + 1}/${pageRows.length}` : ""}`, page)];
      if (hasNotApplicable) lines.push(text(M, M + 1.75, 8, NOT_APPLICABLE_NOTE, page));
      const measurementNoteTop = M + (hasNotApplicable ? 2.1 : 1.75);
      measurementNoteLines.forEach((line, index) => lines.push(text(M, measurementNoteTop + index * 0.34, 8, line, page)));
      let y = M + 2.4 + (measurementNoteLines.length > 0
        ? measurementNoteLines.length * 0.34 + (hasNotApplicable ? 0.34 : 0)
        : 0);
      if (toleranceColumn) lines.push(text(M + labelW, y, 8, "Tol +/-", page));
      labelsWrapped.forEach((wrapped, index) => wrapped.forEach((line, lineIndex) =>
        lines.push(text(M + labelW + tolW + index * colW, y + lineIndex * 0.34, 8, line, page))));
      y += Math.max(0.55, headLines * 0.36);
      lines.push(rule(y, page));
      y += 0.6;
      for (const row of rowGroup) {
        lines.push(text(M, y, 8, row.label, page));
        if (toleranceColumn) lines.push(text(M + labelW, y, 8, row.tolerance === undefined ? "-" : cm(row.tolerance), page));
        labels.forEach((_, index) => {
          const value = row.values[sizeStart + index];
          const rawValue = value === null ? "N/A" : exactValues ? String(value) : cm(value);
          // Keep exact raw values legible without letting a full-precision
          // number intrude into the adjacent size column. A conservative
          // 0.6-em-per-character bound covers digits, decimal points and an
          // exponent sign; Number#toString is at most 24 characters.
          const cellFontSize = value === null ? 8 : Math.max(5,
            Math.min(8, Math.floor((pt(colW - 0.15) / (rawValue.length * 0.6)) * 10) / 10));
          lines.push(text(M + labelW + tolW + index * colW, y, cellFontSize, rawValue, page));
        });
        y += 0.62;
      }
      pages.push(lines.join("\n"));
    });
  }
  return pages;
}

/** Readable, wrapping BOM/construction pages for the additive current export. */
function bomStreamsV2(tp: GarmentRecipe["techPack"], label: string, page: PageSize, sizeLabel = ""): string[] {
  const fontSize = 9;
  const defaultQtyColumnWidth = 2.5;
  const defaultQtyTextWidth = defaultQtyColumnWidth - 0.35;
  const defaultQtyMaxChars = Math.max(1, Math.floor((defaultQtyTextWidth * pt(1)) / (fontSize * 0.55)));
  const longestQtyWordLength = tp.bom.reduce((longest, row) =>
    row.qty.trim().split(/\s+/).filter(Boolean).reduce((rowLongest, word) => Math.max(rowLongest, word.length), longest), 0);
  let qtyTextWidth = defaultQtyTextWidth;
  if (longestQtyWordLength > defaultQtyMaxChars) {
    // The default right-hand column fits 12 characters at 9 pt. Expand only
    // when authored Qty content has a longer unbroken word, preserving the
    // existing table layout for recipes that already fit their wording.
    qtyTextWidth = (longestQtyWordLength * fontSize * 0.55) / pt(1) + 0.1;
  }
  const qtyColumnWidth = qtyTextWidth + 0.35;
  const c1 = M;
  const c2 = M + 6.5;
  const c3 = page.width - M - qtyColumnWidth;
  const colX = [c1, c2, c3];
  const colW = [c2 - c1 - 0.35, c3 - c2 - 0.35, qtyTextWidth];
  const lineHeight = 0.48;
  const bottom = page.height - M;
  const pages: string[] = [];
  let lines: string[] = [];
  let y = 0;

  const startMaterials = (continued: boolean): void => {
    lines = [text(M, M + 1, 13, `Bill of Materials${sizeLabel ? ` - ${sizeLabel}` : ""}${continued ? " (continued)" : ""}`, page)];
    y = M + 1.55;
    const disclosure = "Draft estimates only; this is not a production BOM. Confirm fabric specification/lot, usable width, layout/yield, shrinkage, and required notions against the selected design and supplier before purchase or production.";
    for (const line of wrapPackText(disclosure, page.width - 2 * M, 8)) {
      lines.push(text(M, y, 8, line, page));
      y += 0.34;
    }
    y += 0.15;
    lines.push(
      text(c1, y, fontSize, "Material", page),
      text(c2, y, fontSize, "Placement", page),
      text(c3, y, fontSize, "Qty", page),
    );
    y += 0.5;
    lines.push(rule(y, page));
    y += 0.6;
  };
  const startConstruction = (): void => {
    lines = [text(M, M + 1, 13, `${label} - Construction (continued)`, page)];
    y = M + 2.2;
  };
  const nextMaterialsPage = (): void => {
    pages.push(lines.join("\n"));
    startMaterials(true);
  };
  const nextConstructionPage = (): void => {
    pages.push(lines.join("\n"));
    startConstruction();
  };

  startMaterials(false);
  for (const row of tp.bom) {
    const cells = [row.material, row.placement, row.qty].map((value, index) =>
      wrapPackText(value, colW[index], fontSize)
    );
    const rowLines = Math.max(...cells.map((cell) => cell.length));
    for (let line = 0; line < rowLines; line++) {
      if (y + lineHeight > bottom) nextMaterialsPage();
      cells.forEach((cell, index) => {
        if (cell[line]) lines.push(text(colX[index], y, fontSize, cell[line], page));
      });
      y += lineHeight;
    }
    y += 0.14;
  }

  const constructionWidth = page.width - 2 * M - 1.2;
  const noticeLines = tp.constructionNotice
    ? wrapPackText(tp.constructionNotice, constructionWidth, 8)
    : [];
  const noticeSpace = noticeLines.length ? noticeLines.length * lineHeight + 0.15 : 0;
  if (y + 1.25 + noticeSpace > bottom) nextConstructionPage();
  lines.push(text(M, y + 0.35, 13, "Construction", page));
  y += 1.25;
  for (const line of noticeLines) {
    lines.push(text(M, y, 8, line, page));
    y += lineHeight;
  }
  if (noticeLines.length) y += 0.15;
  tp.construction.forEach((step, index) => {
    const wrapped = wrapPackText(step, constructionWidth, fontSize);
    wrapped.forEach((line, lineIndex) => {
      if (y + lineHeight > bottom) nextConstructionPage();
      const prefix = lineIndex === 0 ? `${index + 1}. ` : "   ";
      lines.push(text(M, y, fontSize, `${prefix}${line}`, page));
      y += lineHeight;
    });
    y += 0.14;
  });
  pages.push(lines.join("\n"));
  return pages;
}

// ── Page 4: the Fit Record ────────────────────────────────────────────────────

// A print-and-write sheet, not an interactive PDF form — this writer emits
// plain ASCII text streams (see the module comment on `pdfString`), so there
// are no AcroForm fields to fill on screen. Blank space + a short rule is the
// "field": the same honest constraint the rest of this writer already lives
// under, just applied to a page whose whole job is to be written on by hand.
//
// The grade-plan path passes `exactValues`: predicted values print as raw,
// unrounded cm (so the Predicted column is wider), and a `null` value is an
// approved not-applicable POM — printed as N/A with no blank to write into.
interface FitRecordRow {
  readonly label: string;
  readonly value: number | null;
  readonly tolerance?: number;
}

function fitRecordStream(
  predicted: readonly FitRecordRow[],
  label: string,
  page: PageSize,
  exactValues = false,
  statusNote?: string,
  passColumn = true,
  recordTitle = "Fit Record",
  toleranceColumn = true,
): string {
  const labelW = 7.5; // cm — matches tableStream's column, same table reads twice
  const tolW = toleranceColumn ? 2.0 : 0;
  const predW = exactValues ? 4.2 : 2.4;
  const actualX = M + labelW + tolW + predW;
  const actualW = exactValues ? 2.4 : 3.2;
  const passX = actualX + actualW + (exactValues ? 0.4 : 0.6);
  const passW = exactValues ? 1.2 : 1.6;

  const lines: string[] = [
    text(M, M + 1, 13, label + " - " + recordTitle, page),
    text(
      M,
      M + 1.9,
      8,
      passColumn
        ? "Sew the sample size, measure the finished garment, write the actual value in cm."
        : "Measurement-only worksheet; no sewn tolerance or pass/fail fit criterion is specified or validated.",
      page
    ),
  ];
  if (predicted.some((p) => p.value === null)) lines.push(text(M, M + 2.4, 8, NOT_APPLICABLE_NOTE, page));
  const statusNoteLines = statusNote === undefined
    ? []
    : wrapPackText(statusNote, page.width - 2 * M, 8);
  statusNoteLines.forEach((line, index) => {
    lines.push(text(M, M + 2.9 + index * 0.34, 8, line, page));
  });

  // A blank-fill header: fabric / who sewed it / when. Free text, ruled to write
  // on. Three EQUAL columns across the actual printable width (page.width, not a
  // hardcoded cm offset) — a fixed offset here is exactly the bug the sketch's
  // scale-to-fit logic above already avoids, and it broke on first render: the
  // Date column ran off the page, and Sewn-by's rule struck through Date's label.
  const statusNoteHeight = statusNoteLines.length * 0.34;
  let y = M + (statusNote === undefined ? 3.0 : 2.9 + statusNoteHeight + 0.36);
  const colW = (page.width - 2 * M) / 3;
  const meta: [string, number, number][] = [["Fabric", 0, 1.6], ["Sewn by", 1, 1.9], ["Date", 2, 1.3]];
  for (const [fieldLabel, col, labelW2] of meta) {
    const x = M + col * colW;
    lines.push(text(x, y, 9, `${fieldLabel}:`, page));
    const ruleY = pt(page.height - y + 0.15);
    lines.push(`0 0 0 RG 0.4 w ${pt(x + labelW2)} ${ruleY} m ${pt(x + colW - 0.4)} ${ruleY} l S`);
  }
  y += 1.0;
  lines.push(rule(y, page));
  y += 0.6;

  lines.push(text(M, y, 9, "Point of measure", page));
  if (toleranceColumn) lines.push(text(M + labelW, y, 9, "Tol +/-", page));
  lines.push(text(M + labelW + tolW, y, 9, "Predicted", page));
  lines.push(text(actualX, y, 9, "Actual", page));
  if (passColumn) lines.push(text(passX, y, 9, "Pass?", page));
  y += 0.5;
  lines.push(rule(y, page));
  y += 0.65;

  for (const p of predicted) {
    lines.push(text(M, y, 9, p.label, page));
    if (toleranceColumn) lines.push(text(M + labelW, y, 9, p.tolerance === undefined ? "-" : cm(p.tolerance), page));
    if (p.value === null) {
      lines.push(text(M + labelW + tolW, y, 9, "N/A", page));
      lines.push(text(actualX, y, 8, "Not applicable", page));
    } else {
      lines.push(text(M + labelW + tolW, y, 9, `${exactValues ? String(p.value) : cm(p.value)} cm`, page));
      // Actual + Pass?: blank ruled space, not a computed value — nothing here is
      // invented, matching the tolerance column's own "don't guess" rule.
      const ruleY = pt(page.height - y + 0.15);
      lines.push(`0 0 0 RG 0.4 w ${pt(actualX)} ${ruleY} m ${pt(actualX + actualW)} ${ruleY} l S`);
      if (passColumn) lines.push(`0 0 0 RG 0.4 w ${pt(passX)} ${ruleY} m ${pt(passX + passW)} ${ruleY} l S`);
    }
    y += 0.7;
  }
  return lines.join("\n");
}

// ── Page 5 (opt-in): artwork placement specification ──────────────────────────

/** Maker's words for a record the caller can place on the garment, or null to
 * describe it from the stored artwork-space numbers. */
export type ArtworkText = (placement: ArtworkPlacement) => string | null;

// Present only when the style carries artwork. Coordinates are artwork-space
// centimetres (the same frame as the print sheet); piece association is by
// role name, with no invented on-piece anchor. Invalid entries are listed with
// their error so the handoff never hides a correction.
function surfaceSpecStreams(
  surface: readonly ArtworkPlacement[],
  styleLabel: string,
  page: PageSize,
  artworkText?: ArtworkText
): string[] {
  let measuredFromNeck = false;
  const rows = surface.map((p, index) => {
    const placed = artworkText?.(p);
    if (placed) {
      measuredFromNeck = true;
      return `#${index + 1} ${placed}`;
    }
    const error = placementError(p);
    const raw = p as unknown as Record<string, unknown>;
    const dims = surfacePlaceable(p)
      ? (() => { const s = effectiveSize(p); return `${cm(s.widthCm)} x ${cm(s.heightCm)} cm`; })()
      : `${String(raw.widthCm)} x ${String(raw.heightCm)} cm`;
    const t = p.transform as unknown as { dx: unknown; dy: unknown; scale: unknown; rotationDeg: unknown } | null;
    const pose = t !== null && typeof t === "object" && !Array.isArray(t)
      ? `at (${String(t.dx)}, ${String(t.dy)}) scale ${String(t.scale)} rot ${String(t.rotationDeg)} deg`
      : "unmeasurable pose";
    const source = typeof p.sourceName === "string" && p.sourceName !== "" ? ` - ${p.sourceName}` : "";
    return `#${index + 1} ${String(p.id)} (${String(p.kind)}) - piece ${String(p.pieceRole)} - ` +
      `${dims} ${pose} stack ${String(p.zOrder)}${source}` + (error ? ` INVALID: ${error}` : "");
  });
  if (rows.length === 0) return [];
  // Every line is wrapped to the real Helvetica width between the margins and
  // nothing is dropped or shrunk. A row that fits on one line keeps the
  // original position and pitch, and a row moves whole to the next page unless
  // it is taller than a page by itself; only then does it continue, behind a
  // marker naming the row.
  const width = pt(page.width - 2 * M);
  const indent = 0.4; // hanging indent for a row's continuation lines
  const rowPitch = 0.62; // baseline to the next row, and the room a row's last line needs
  const linePitch = 0.42;
  let title = wrapHelvetica(`Artwork placement - ${styleLabel}`, 13, width);
  const extendedTitle = title.length > 4;
  if (extendedTitle) {
    title = ["Artwork placement"];
    rows.unshift(`Style: ${styleLabel}`);
  }
  const headerShift = (title.length - 1) * 0.6;
  const top = M + 3.5 + headerShift;
  const bottom = page.height - M + 1e-9;
  const pages: string[] = [];
  let lines: string[] = [];
  let y = top;
  const newPage = (): void => {
    if (lines.length) pages.push(lines.join("\n"));
    lines = [
      ...title.map((line, index) => text(M, M + 1 + index * 0.6, 13, line, page)),
      text(M, M + 2.2 + headerShift, 9, measuredFromNeck
        ? "Down and across are measured from the neck seam at centre front. Same on every size."
        : "True scale artwork space. Shared across graded sizes.", page),
    ];
    y = top;
  };
  newPage();
  rows.forEach((row, rowIndex) => {
    const wrapped = wrapHelvetica(row, 9, width, width - pt(indent));
    if (y > top && y + (wrapped.length - 1) * linePitch + rowPitch > bottom) newPage();
    wrapped.forEach((line, lineIndex) => {
      if (lineIndex > 0 && y + rowPitch > bottom) {
        newPage();
        const reference = extendedTitle && rowIndex === 0 ? "style name" : `row #${rowIndex + (extendedTitle ? 0 : 1)}`;
        lines.push(text(M, y, 8, `(${reference} continued)`, page));
        y += linePitch;
      }
      lines.push(text(lineIndex === 0 ? M : M + indent, y, 9, line, page));
      y += lineIndex === wrapped.length - 1 ? rowPitch : linePitch;
    });
  });
  pages.push(lines.join("\n"));
  return pages;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Export the garment as the unchanged legacy four-page draft PDF: pattern-piece
 * overview (sample size),
 * graded POM spec table, the recipe's BOM + construction stubs, and a Fit
 * Record page to validate the sample size against a real sewn garment.
 * A fifth artwork-placement section is appended only when the style carries
 * artwork; an empty set leaves the four-page document byte-identical.
 */
export function exportTechPack(
  recipe: GarmentRecipe,
  m: Measurements,
  page: PageSize = PAGE_A4,
  fabric?: StretchFabric,
  options: GarmentOptions = {},
  surface: readonly ArtworkPlacement[] = [],
  styleLabel = ""
): string {
  const outputTechPack = fabric && recipe.techPackForFabric
    ? recipe.techPackForFabric(fabric)
    : recipe.techPackForOptions ? recipe.techPackForOptions(options) : recipe.techPack;
  const poms = pomsForRecipeOptions(recipe, options);
  const graded = gradeRecipeRun(recipe, m, recipe.sizes, options);
  const rows = specSheet(graded, poms);
  const sizes = graded.map((g) => g.label);
  return assemblePdf(
    [
      sketchStream(recipe.draft(m, options), poms, recipe.label, page, recipe.name === "trouser"),
      tableStream(sizes, rows, page, outputTechPack.measurementSpecNote,
        outputTechPack.measurementSpecToleranceColumn !== false),
      bomStream(outputTechPack, page),
      fitRecordStream(sampleSpec(recipe, m, options), recipe.label, page, false,
        outputTechPack.fitRecordStatusNote, outputTechPack.fitRecordPassColumn !== false,
        outputTechPack.fitRecordTitle, outputTechPack.fitRecordToleranceColumn !== false),
      ...surfaceSpecStreams(surface, styleLabel, page),
    ],
    page
  );
}

/**
 * Current readable draft-pack export. Its pattern overview paginates at four
 * independently scaled pieces per page, removing cross-piece label collisions
 * and long POM leaders. `exportTechPack` remains available as the unchanged
 * legacy byte-identity fixture; the UI uses this additive readable route.
 */
/** What the all-sizes Tech Pack says about the pattern: the measurement table, materials and construction.
 *  The PDF and the on-screen reader both read it here, so they cannot disagree. */
export function techPackReading(
  recipe: GarmentRecipe,
  m: Measurements,
  fabric?: StretchFabric,
  options: GarmentOptions = {},
) {
  const outputTechPack = fabric && recipe.techPackForFabric
    ? recipe.techPackForFabric(fabric)
    : recipe.techPackForOptions ? recipe.techPackForOptions(options) : recipe.techPack;
  const poms = pomsForRecipeOptions(recipe, options);
  const graded = gradeRecipeRun(recipe, m, recipe.sizes, options);
  const rows = specSheet(graded, withModeledPomLabels(poms, recipe.name === "tee"));
  return { outputTechPack, rows, sizes: graded.map((g) => g.label) };
}

export function exportTechPackV2(
  recipe: GarmentRecipe,
  m: Measurements,
  page: PageSize = PAGE_A4,
  fabric?: StretchFabric,
  options: GarmentOptions = {},
  surface: readonly ArtworkPlacement[] = [],
  styleLabel = "",
  statusNote?: string,
  artworkText?: ArtworkText,
  placementPages?: PlacementPages,
): string {
  const block = recipe.draft(m, options);
  const { outputTechPack, rows, sizes } = techPackReading(recipe, m, fabric, options);
  return assemblePdf(
    [
      ...overviewSketchStreams(block, recipe.label, page, recipe.techPackOverviewGrainlines),
      tableStream(sizes, rows, page, outputTechPack.measurementSpecNote,
        outputTechPack.measurementSpecToleranceColumn !== false),
      ...bomStreamsV2(outputTechPack, recipe.label, page),
      fitRecordStream(sampleSpec(recipe, m, options), recipe.label, page, false,
        statusNote ?? outputTechPack.fitRecordStatusNote,
        outputTechPack.fitRecordPassColumn !== false, outputTechPack.fitRecordTitle,
        outputTechPack.fitRecordToleranceColumn !== false),
      ...surfaceSpecStreams(surface, styleLabel, page, artworkText),
      ...(placementPages?.streams ?? []),
    ],
    page,
    placementPages?.images,
  );
}

/** Additive Tech Pack writer for a validated custom grade plan. The legacy
 * V2 writer remains the only path for recipe-owned XS–XL runs. Every value —
 * spec table and Fit Record alike — is measured raw off the supplied blocks;
 * an approved not-applicable POM prints N/A and its reason, never a number. */
/** What the all-sizes Tech Pack of a style with its own size plan says about the pattern: the approved base, the
 *  declared measurements for each size (an approved not-applicable cell is null) and the materials. The PDF and the
 *  on-screen reader both read it here. */
export function techPackReadingForGradePlan(
  recipe: GarmentRecipe,
  run: readonly { readonly label: string; readonly options: GarmentOptions; readonly block: Block }[],
  fabric: StretchFabric | undefined,
  baseSizeLabel: string,
  pomExceptions: readonly { readonly sizeLabel: string; readonly pomLabel: string; readonly reason: string }[] = [],
) {
  if (run.length === 0) throw new Error("A Tech Pack requires a validated non-empty grade-plan run.");
  const baseIndex = run.findIndex((size) => size.label.toLocaleLowerCase("en-US") === baseSizeLabel.toLocaleLowerCase("en-US"));
  if (baseIndex < 0) throw new Error("The approved base size is missing from the Tech Pack run.");
  const base = run[baseIndex]!;
  const outputTechPack = fabric && recipe.techPackForFabric
    ? recipe.techPackForFabric(fabric)
    : recipe.techPackForOptions ? recipe.techPackForOptions(base.options) : recipe.techPack;
  const poms = pomsForRecipeOptions(recipe, base.options);
  for (const exception of pomExceptions) {
    if (!run.some((size) => size.label === exception.sizeLabel) || !poms.some((pom) => pom.label === exception.pomLabel)) {
      throw new Error(`The not-applicable exception for ${exception.pomLabel} at ${exception.sizeLabel} does not match a declared size and POM.`);
    }
  }
  const notApplicable = (sizeLabel: string, pomLabel: string): boolean =>
    pomExceptions.some((exception) => exception.sizeLabel === sizeLabel && exception.pomLabel === pomLabel);
  // Raw, unrounded cm read off each supplied (approved, possibly semantically edited) block. An approved
  // not-applicable cell is null and its measure callback is never invoked: the POM may not exist on that size.
  const rows: GradePlanSpecRow[] = poms.map((pom) => ({
    label: modeledPomLabel(pom, recipe.name === "tee"),
    values: run.map((size) => notApplicable(size.label, pom.label) ? null : pom.measure(size.block)),
    tolerance: pom.tolerance,
  }));
  return { base, baseIndex, outputTechPack, poms, rows, sizes: run.map((size) => size.label) };
}

export function exportTechPackV2ForGradePlan(
  recipe: GarmentRecipe,
  run: readonly {
    readonly label: string;
    readonly measurements: Measurements;
    readonly options: GarmentOptions;
    readonly block: Block;
  }[],
  page: PageSize = PAGE_A4,
  fabric?: StretchFabric,
  surface: readonly ArtworkPlacement[] = [],
  styleLabel = "",
  baseSizeLabel = "",
  pomExceptions: readonly { readonly sizeLabel: string; readonly pomLabel: string; readonly reason: string }[] = [],
  statusNote?: string,
  exactValues = true,
  artworkText?: ArtworkText,
  placementPages?: PlacementPages,
): string {
  const { base, baseIndex, outputTechPack, poms, rows } = techPackReadingForGradePlan(recipe, run, fabric, baseSizeLabel, pomExceptions);
  // The Fit Record reuses the base column rather than calling sampleSpec():
  // that would redraft an unedited recipe block and round to 0.1 cm.
  const fitRecord: FitRecordRow[] = poms.map((pom, index) => ({
    label: pom.label, value: rows[index]!.values[baseIndex], tolerance: pom.tolerance,
  }));
  const exceptionLines = pomExceptions.flatMap((exception) => [
    ...wrapPackText(`${exception.sizeLabel} - ${exception.pomLabel} - NOT APPLICABLE`, page.width - 2 * M, 9)
      .map((line) => ({ line, indent: 0 })),
    ...wrapPackText(`Reason: ${exception.reason}`, page.width - 2 * M - 0.4, 8)
      .map((line) => ({ line, indent: 0.4 })),
  ]);
  const exceptionLinesPerPage = Math.max(1, Math.floor((page.height - 2 * M - 3) / 0.42));
  const exceptionPages = Array.from({ length: Math.ceil(exceptionLines.length / exceptionLinesPerPage) }, (_, pageIndex) => {
    const entries = exceptionLines.slice(pageIndex * exceptionLinesPerPage, (pageIndex + 1) * exceptionLinesPerPage);
    return [text(M, M + 1, 13, "Point-of-measure exceptions", page),
      text(M, M + 2, 9, "Not applicable under the approved digital grade plan.", page),
      ...entries.map((entry, index) => text(M + entry.indent, M + 3 + index * 0.42, 8, entry.line, page))].join("\n");
  });
  return assemblePdf(
    [
      ...run.flatMap((size) => overviewSketchStreams(
        size.block, `${recipe.label} — ${size.label}`, page, recipe.techPackOverviewGrainlines,
      )),
      ...gradePlanTableStreams(run.map((size) => size.label), rows, page, exactValues,
        outputTechPack.measurementSpecNote, outputTechPack.measurementSpecToleranceColumn !== false),
      ...run.flatMap((size) => {
        const techPack = fabric && recipe.techPackForFabric
          ? recipe.techPackForFabric(fabric)
          : recipe.techPackForOptions
            ? recipe.techPackForOptions(size.options)
            : recipe.techPack;
        return bomStreamsV2(techPack, `${recipe.label} — ${size.label}`, page, size.label);
      }),
      fitRecordStream(fitRecord, `${recipe.label} — ${base.label}`, page, exactValues,
        statusNote ?? outputTechPack.fitRecordStatusNote,
        outputTechPack.fitRecordPassColumn !== false, outputTechPack.fitRecordTitle,
        outputTechPack.fitRecordToleranceColumn !== false),
      ...exceptionPages,
      ...surfaceSpecStreams(surface, styleLabel, page, artworkText),
      ...(placementPages?.streams ?? []),
    ],
    page,
    placementPages?.images,
  );
}

/** Build a one-size digital pack; preserve exact display values for an approved custom-plan size. */
export function exportTechPackV2ForSelectedSize(
  recipe: GarmentRecipe,
  size: {
    readonly label: string;
    readonly measurements: Measurements;
    readonly options: GarmentOptions;
    readonly block: Block;
  },
  page: PageSize = PAGE_A4,
  fabric?: StretchFabric,
  surface: readonly ArtworkPlacement[] = [],
  styleLabel = "",
  exactValues = false,
  artworkText?: ArtworkText,
  placementPages?: PlacementPages,
): string {
  const outputTechPack = fabric && recipe.techPackForFabric
    ? recipe.techPackForFabric(fabric)
    : recipe.techPackForOptions ? recipe.techPackForOptions(size.options) : recipe.techPack;
  return exportTechPackV2ForGradePlan(
    recipe,
    [size],
    page,
    fabric,
    surface,
    styleLabel,
    size.label,
    [],
    outputTechPack.fitRecordStatusNote ?? "Digital draft only; physical fit has not been validated.",
    exactValues,
    artworkText,
    placementPages,
  );
}
