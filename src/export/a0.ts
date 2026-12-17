// The A0 copyshop file — a large-format page when the whole layout fits, or a
// small multi-page A0 set when an opted-in long garment cannot fit one sheet.
// Pieces stay whole and true-scale in both cases; this is still not a tiled
// home-printer export.
//
// Print shops run A0 plotters; a maker uploads this A0 set and gets each whole
// pattern piece full-size, with no taping. Same true-scale geometry as every
// other export, print-oriented styling: solid cut lines, dashed sew lines,
// piece labels, notches, grainlines — and pieces that are cut on a fabric fold
// KEEP their fold here (folded fabric is how a copyshop pattern is used) with
// the fold edge marked unmistakably. The 10 cm calibration square is embedded
// so the print can be verified before any cloth is cut.
//
// Pieces are shelf-packed to the page width (the same width-aware pack the
// nesting estimator uses) when the recipe fits one page. An opted-in overflow
// recipe gets one whole piece per A0 page when its long layout cannot fit.
// Geometry is NEVER scaled to fit — true scale is the point.

import { Piece, AllowanceSpec, PatternMark, lineMark } from "../drafting";
import { Point } from "../geometry";
import { PieceNotches } from "../drafting/tshirt-notches";
import { flattenPiece, polylineBounds, FlatPiece } from "./layout";
import { nestPieces } from "./nesting";
import { pt, assemblePdf, exportPdf, polylinePath, PageSize } from "./pdf";
import { resolveNotch, resolveGrainline } from "../render/notch";
import { calibrationPdfOps, CALIBRATION_CM } from "./calibration";
import { FOLD_EPS } from "./unfold";
import {
  boxPleatGuideKeyPdfOps,
  BOX_PLEAT_GUIDE_KEY_HEIGHT_CM,
  BOX_PLEAT_GUIDE_KEY_WIDTH_CM,
  compactBoxPleatGuideId,
  patternMarksPdfOps,
  translatePatternMarks,
  type PatternMarkPdfLabelLayout,
} from "./pattern-mark";
import { patternLabelPose } from "./pattern-label-layout";

export const PAGE_A0: PageSize = { width: 84.1, height: 118.9 };
/** Landscape A0, for layouts that run wide instead of tall. */
export const PAGE_A0_LANDSCAPE: PageSize = { width: 118.9, height: 84.1 };

const NOTCH_LEN = 1; // cm
const GAP = 3; // cm between pieces
const MARGIN = 2; // cm sheet margin
// A long leg is 118 cm at the selected trouser size. The ISO A0 long side is
// 118.9 cm, so the overflow path uses a deliberately small but real edge
// margin after rotating the page layout. The normal one-page path remains
// byte-identical for existing garments.
const OVERFLOW_MARGIN = 0.4;

/** One line segment as PDF ops, flipped into the page's up-axis. */
function lineOps(x1: number, y1: number, x2: number, y2: number, ph: number): string {
  return `${pt(x1)} ${pt(ph - y1)} m ${pt(x2)} ${pt(ph - y2)} l S`;
}

interface A0Transform {
  readonly rotate: boolean;
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
}

/** Choose a whole-piece orientation for the overflow A0 path. */
function pageTransform(flat: FlatPiece, page: PageSize): A0Transform {
  const bounds = polylineBounds(flat.cut);
  const usableWidth = page.width - OVERFLOW_MARGIN * 2;
  const usableHeight = page.height - OVERFLOW_MARGIN * 2;
  const fitsNormal = bounds.width <= usableWidth && bounds.height <= usableHeight;
  return {
    rotate: !fitsNormal,
    minX: bounds.minX,
    minY: bounds.minY,
    width: bounds.width,
    height: bounds.height,
  };
}

function fitsWholePiece(flat: FlatPiece, page: PageSize): boolean {
  const bounds = polylineBounds(flat.cut);
  const usableWidth = page.width - OVERFLOW_MARGIN * 2;
  const usableHeight = page.height - OVERFLOW_MARGIN * 2;
  return (bounds.width <= usableWidth && bounds.height <= usableHeight)
    || (bounds.height <= usableWidth && bounds.width <= usableHeight);
}

/** Names of pattern pieces that cannot be kept whole on one A0 sheet at true scale. */
export function a0OversizedPieceNames(
  pieces: readonly Piece[],
  allowance: AllowanceSpec,
  page: PageSize = PAGE_A0,
): string[] {
  return pieces.filter((piece) => !fitsWholePiece(flattenPiece(piece, allowance), page))
    .map((piece) => piece.name);
}

function marksForTiledA0Piece(piece: Piece, notches: readonly PieceNotches[]): PatternMark[] {
  const table = notches.find((candidate) => candidate.pieceName === piece.name);
  if (!table) return [];
  const marks: PatternMark[] = table.notches.map((rule, index) => {
    const notch = resolveNotch(piece, rule);
    return lineMark("placementLine", `a0-notch-${index + 1}`,
      notch.point, {
        x: notch.point.x - notch.normal.x * NOTCH_LEN,
        y: notch.point.y - notch.normal.y * NOTCH_LEN,
      });
  });
  const grainline = resolveGrainline(piece, table.grainline);
  const centerX = (grainline.top.x + grainline.bottom.x) / 2;
  marks.push(lineMark("placementLine", "a0-grainline", grainline.top, grainline.bottom));
  marks.push(
    lineMark("placementLine", "a0-grainline-top-left",
      { x: centerX - 0.8, y: grainline.top.y + 0.8 }, grainline.top),
    lineMark("placementLine", "a0-grainline-top-right",
      grainline.top, { x: centerX + 0.8, y: grainline.top.y + 0.8 }),
    lineMark("placementLine", "a0-grainline-bottom-left",
      { x: centerX - 0.8, y: grainline.bottom.y - 0.8 }, grainline.bottom),
    lineMark("placementLine", "a0-grainline-bottom-right",
      grainline.bottom, { x: centerX + 0.8, y: grainline.bottom.y - 0.8 }),
  );
  return marks;
}

function tiledA0Pdf(
  pieces: readonly Piece[],
  allowance: AllowanceSpec,
  notches: readonly PieceNotches[],
  page: PageSize,
  markLabelLayout: PatternMarkPdfLabelLayout,
): string {
  const markedPieces = pieces.map((piece) => ({
    ...piece,
    marks: [...(piece.marks ?? []), ...marksForTiledA0Piece(piece, notches)],
  }));
  const calibration = calibrationPdfOps(OVERFLOW_MARGIN, OVERFLOW_MARGIN, page.height) +
    `\nBT /F1 10 Tf ${pt(OVERFLOW_MARGIN)} ${pt(page.height - OVERFLOW_MARGIN - 13)} Td ` +
    `(A0 tiled pattern scale check - print at 100%) Tj ET`;
  return exportPdf(markedPieces, allowance, page, 1, true, markLabelLayout, {
    labelAllPieces: true,
    trailingPageStreams: [calibration],
  });
}

/** Translate a flattened point into the selected A0 page, rotating the layout
 *  90 degrees only when the page orientation needs it. */
function transformPoint(p: Point, transform: A0Transform): Point {
  const x = p.x - transform.minX;
  const y = p.y - transform.minY;
  return transform.rotate
    ? { x: OVERFLOW_MARGIN + transform.height - y, y: OVERFLOW_MARGIN + x }
    : { x: OVERFLOW_MARGIN + x, y: OVERFLOW_MARGIN + y };
}

function transformVector(v: Point, rotate: boolean): Point {
  return rotate ? { x: -v.y, y: v.x } : v;
}

function transformPolyline(points: readonly Point[], transform: A0Transform): Point[] {
  return points.map((p) => transformPoint(p, transform));
}

function transformMarks(marks: readonly PatternMark[] | undefined, transform: A0Transform): PatternMark[] {
  return (marks ?? []).map((mark) => "start" in mark
    ? {
        ...mark,
        start: transformPoint(mark.start, transform),
        end: transformPoint(mark.end, transform),
      }
    : { ...mark, at: transformPoint(mark.at, transform) });
}

/** One whole-piece page for an A0 overflow export. */
function overflowPieceStream(
  original: Piece,
  flat: FlatPiece,
  notches: readonly PieceNotches[],
  page: PageSize,
  markLabelLayout: PatternMarkPdfLabelLayout
): string {
  const transform = pageTransform(flat, page);
  const cut = transformPolyline(flat.cut, transform);
  const sew = transformPolyline(flat.sew, transform);
  const bounds = polylineBounds(cut);
  const lines: string[] = ["0 0 0 RG 1 w", `${polylinePath(cut, page.height)} S`];
  lines.push("0.5 0.5 0.5 RG 0.5 w [3 2] 0 d", `${polylinePath(sew, page.height)} S`, "[] 0 d");
  lines.push("0 0 0 RG 0.5 w", patternMarksPdfOps(transformMarks(original.marks, transform), page.height, markLabelLayout, page.width));

  const cx = bounds.minX + bounds.width / 2;
  const cy = bounds.minY + bounds.height / 2;
  const labelAnchor = original.labelAnchor ? transformPoint(original.labelAnchor, transform) : undefined;
  const overflowLabel = labelAnchor || original.name.toLowerCase().startsWith("shorts ")
    || original.name === "Wrap overlap front"
    || original.name === "Wrap underlap front"
    || original.name === "Wrap overlap facing"
    || original.name.startsWith("Wrap waistband ")
    ? patternLabelPose(original.name, original.name.toUpperCase(), bounds, 14 / pt(1), labelAnchor) : undefined;
  if (overflowLabel?.rotation === 90) {
    const labelLength = original.name.length * overflowLabel.fontSize * 0.58;
    lines.push(`BT /F1 ${pt(overflowLabel.fontSize)} Tf 0 1 -1 0 ${pt(overflowLabel.x)} ` +
      `${pt(page.height - overflowLabel.y - labelLength / 2)} Tm (${original.name.toUpperCase()}) Tj ET`);
  } else if (overflowLabel) {
    lines.push(`BT /F1 ${pt(overflowLabel.fontSize)} Tf ${pt(overflowLabel.x) - original.name.length * 4} ` +
      `${pt(page.height - overflowLabel.y)} Td (${original.name.toUpperCase()}) Tj ET`);
  } else {
    lines.push(
      `BT /F1 14 Tf ${Math.max(pt(OVERFLOW_MARGIN), pt(cx) - original.name.length * 4)} ${pt(page.height - cy)} Td ` +
        `(${original.name.toUpperCase()}) Tj ET`
    );
  }

  const table = notches.find((r) => r.pieceName === original.name);
  if (table) {
    lines.push("1 w");
    for (const rule of table.notches) {
      const notch = resolveNotch(original, rule);
      const p = transformPoint(notch.point, transform);
      const normal = transformVector(notch.normal, transform.rotate);
      lines.push(lineOps(p.x, p.y, p.x - normal.x * NOTCH_LEN, p.y - normal.y * NOTCH_LEN, page.height));
    }
    const grainline = resolveGrainline(original, table.grainline);
    const top = transformPoint(grainline.top, transform);
    const bottom = transformPoint(grainline.bottom, transform);
    const gcx = (top.x + bottom.x) / 2;
    lines.push("0.5 w");
    lines.push(lineOps(top.x, top.y, bottom.x, bottom.y, page.height));
    lines.push(lineOps(gcx - 0.8, top.y + 0.8, gcx, top.y, page.height));
    lines.push(lineOps(gcx, top.y, gcx + 0.8, top.y + 0.8, page.height));
    lines.push(lineOps(gcx - 0.8, bottom.y - 0.8, gcx, bottom.y, page.height));
    lines.push(lineOps(gcx, bottom.y, gcx + 0.8, bottom.y - 0.8, page.height));
  }

  if (original.onFold) {
    const foldPoints = transformPolyline(flat.sew, transform)
      .filter((_, index) => Math.abs(flat.sew[index].x) <= FOLD_EPS);
    const foldXs = foldPoints.map((p) => p.x);
    const foldYs = foldPoints.map((p) => p.y);
    const foldX = Math.min(...foldXs);
    const foldXEnd = Math.max(...foldXs);
    const foldY = Math.min(...foldYs);
    const foldYEnd = Math.max(...foldYs);
    const horizontal = foldXEnd - foldX >= foldYEnd - foldY;
    lines.push("0 0 0 RG 1.2 w [8 3 1 3] 0 d");
    lines.push(horizontal
      ? lineOps(foldX, foldY, foldXEnd, foldY, page.height)
      : lineOps(foldX, foldY, foldX, foldYEnd, page.height));
    lines.push("[] 0 d");
    lines.push(
      `BT /F1 9 Tf ${horizontal ? "1 0 0 1" : "0 1 -1 0"} ${pt(foldX) + 12} ${pt(page.height - foldYEnd) + 20} Tm ` +
        `(PLACE ON FOLD) Tj ET`
    );
  }
  lines.push(calibrationPdfOps(
    page.width - OVERFLOW_MARGIN - CALIBRATION_CM,
    page.height - OVERFLOW_MARGIN - CALIBRATION_CM,
    page.height
  ));
  return lines.join("\n");
}

/** A whole-piece A0 set for a layout that cannot fit on one sheet. */
function overflowA0Pdf(
  pieces: readonly Piece[],
  flats: readonly FlatPiece[],
  notches: readonly PieceNotches[],
  page: PageSize,
  markLabelLayout: PatternMarkPdfLabelLayout
): string {
  const outputPage: PageSize = {
    width: Math.max(page.width, page.height),
    height: Math.min(page.width, page.height),
  };
  const streams = pieces.map((piece, index) =>
    overflowPieceStream(piece, flats[index], notches, outputPage, markLabelLayout)
  );
  return assemblePdf(streams, outputPage);
}

/**
 * The A0 export. Pieces are shelf-packed at true scale when the whole layout
 * fits one sheet. Overflow recipes use whole-piece pages when each piece fits;
 * an individual piece that exceeds A0 is exported as registered, overlapping
 * A0 tiles with a separate scale-check page. Geometry is never scaled or
 * silently clipped.
 */
export function exportA0Pdf(
  pieces: readonly Piece[],
  allowance: AllowanceSpec,
  notches: readonly PieceNotches[] = [],
  page: PageSize = PAGE_A0,
  allowOverflow = false,
  markLabelLayout: PatternMarkPdfLabelLayout = "inline"
): string {
  const flats = pieces.map((p) => flattenPiece(p, allowance));
  const nest = nestPieces(flats, page.width, GAP, MARGIN);
  if (allowOverflow && flats.some((flat) => !fitsWholePiece(flat, page))) {
    return tiledA0Pdf(pieces, allowance, notches, page, markLabelLayout);
  }
  if (allowOverflow && (!nest.fits || nest.fabricLength > page.height - MARGIN)) {
    return overflowA0Pdf(pieces, flats, notches, page, markLabelLayout);
  }
  const ph = page.height;
  const byName = new Map<string, { piece: Piece; flat: FlatPiece }>(
    pieces.map((p, i) => [p.name, { piece: p, flat: flats[i] }])
  );

  const lines: string[] = [];

  // Cut lines: solid, 1 pt, black.
  lines.push("0 0 0 RG 1 w");
  for (const p of nest.placed) lines.push(`${polylinePath(p.cut, ph)} S`);

  // Sew lines: dashed, 0.5 pt, grey.
  lines.push("0.5 0.5 0.5 RG 0.5 w [3 2] 0 d");
  for (const p of nest.placed) lines.push(`${polylinePath(p.sew, ph)} S`);
  lines.push("[] 0 d 0 0 0 RG");

  for (const placed of nest.placed) {
    const { piece: original, flat } = byName.get(placed.name)!;
    const origB = polylineBounds(flat.cut);
    const placedB = polylineBounds(placed.cut);
    const dx = placedB.minX - origB.minX;
    const dy = placedB.minY - origB.minY;

    lines.push("0 0 0 RG 0.5 w");
    lines.push(patternMarksPdfOps(translatePatternMarks(original.marks, dx, dy), ph, markLabelLayout, page.width));

    // Piece label with recipe-specific clearance where a grainline crosses its center.
    const cx = placedB.minX + placedB.width / 2;
    const cy = placedB.minY + placedB.height / 2;
    const labelAnchor = original.labelAnchor
      ? { x: original.labelAnchor.x + dx, y: original.labelAnchor.y + dy }
      : undefined;
    if (labelAnchor || placed.name.toLowerCase().startsWith("shorts ")
      || placed.name === "Wrap overlap front"
      || placed.name === "Wrap underlap front"
      || placed.name.startsWith("Wrap waistband ")) {
      const labelPose = patternLabelPose(placed.name, placed.name.toUpperCase(), placedB, 14 / pt(1), labelAnchor);
      const labelFont = pt(labelPose.fontSize);
      if (labelPose.rotation === 90) {
        const labelLength = placed.name.length * labelPose.fontSize * 0.58;
        lines.push(`BT /F1 ${labelFont} Tf 0 1 -1 0 ${pt(labelPose.x)} ` +
          `${pt(ph - labelPose.y - labelLength / 2)} Tm (${placed.name.toUpperCase()}) Tj ET`);
      } else {
        const textX = pt(labelPose.x) - placed.name.length * (labelFont * 4 / 14);
        lines.push(`BT /F1 ${labelFont} Tf ${textX} ${pt(ph - labelPose.y)} Td ` +
          `(${placed.name.toUpperCase()}) Tj ET`);
      }
    } else {
      lines.push(
        `BT /F1 14 Tf ${pt(cx) - placed.name.length * 4} ${pt(ph - cy)} Td ` +
          `(${placed.name.toUpperCase()}) Tj ET`
      );
    }

    // Notches and grainline, re-resolved from the live piece (they never drift).
    const table = notches.find((r) => r.pieceName === original.name);
    if (table) {
      lines.push("1 w");
      for (const rule of table.notches) {
        const n = resolveNotch(original, rule);
        lines.push(lineOps(
          n.point.x + dx, n.point.y + dy,
          n.point.x - n.normal.x * NOTCH_LEN + dx, n.point.y - n.normal.y * NOTCH_LEN + dy,
          ph
        ));
      }
      const gl = resolveGrainline(original, table.grainline);
      const gcx = (gl.top.x + gl.bottom.x) / 2 + dx;
      lines.push("0.5 w");
      lines.push(lineOps(gl.top.x + dx, gl.top.y + dy, gl.bottom.x + dx, gl.bottom.y + dy, ph));
      lines.push(lineOps(gcx - 0.8, gl.top.y + dy + 0.8, gcx, gl.top.y + dy, ph));
      lines.push(lineOps(gcx, gl.top.y + dy, gcx + 0.8, gl.top.y + dy + 0.8, ph));
      lines.push(lineOps(gcx - 0.8, gl.bottom.y + dy - 0.8, gcx, gl.bottom.y + dy, ph));
      lines.push(lineOps(gcx, gl.bottom.y + dy, gcx + 0.8, gl.bottom.y + dy - 0.8, ph));
    }

    // A kept fold, marked unmistakably: dash-dot line down the fold edge + label.
    if (original.onFold) {
      const foldPts = flat.sew
        .map((p, j) => ({ p, placed: placed.sew[j] }))
        .filter(({ p }) => Math.abs(p.x) <= FOLD_EPS)
        .map(({ placed: q }) => q);
      const ys = foldPts.map((q) => q.y);
      const foldX = foldPts[0].x;
      const yTop = Math.min(...ys);
      const yBot = Math.max(...ys);
      lines.push("0 0 0 RG 1.2 w [8 3 1 3] 0 d");
      lines.push(lineOps(foldX, yTop, foldX, yBot, ph));
      lines.push("[] 0 d");
      // Rotated 90° so the label reads along the fold edge.
      lines.push(
        `BT /F1 9 Tf 0 1 -1 0 ${pt(foldX) + 12} ${pt(ph - yBot) + 20} Tm ` +
          `(PLACE ON FOLD) Tj ET`
      );
    }
  }

  // The scale anchor. The shelf pack guarantees two free zones: to the right of
  // the last piece on its shelf, and below the whole nest — prefer the first.
  const last = nest.placed[nest.placed.length - 1];
  const lastB = polylineBounds(last.cut);
  let sqX = lastB.minX + lastB.width + GAP;
  let sqY = lastB.minY;
  if (sqX + CALIBRATION_CM > page.width - MARGIN) {
    sqX = MARGIN;
    sqY = nest.fabricLength + GAP;
  }
  lines.push(calibrationPdfOps(sqX, sqY, ph));

  const hasBoxPleatGuides = markLabelLayout === "line-aligned-box-pleat-guides"
    && pieces.some((piece) => piece.marks?.some((mark) => compactBoxPleatGuideId(mark.label ?? "") !== undefined));
  if (hasBoxPleatGuides) {
    let legendX = MARGIN;
    let legendTop = sqX === MARGIN ? sqY + CALIBRATION_CM + 2 : nest.fabricLength + GAP + 2;
    if (legendTop + BOX_PLEAT_GUIDE_KEY_HEIGHT_CM > page.height - MARGIN
        && sqX + BOX_PLEAT_GUIDE_KEY_WIDTH_CM <= page.width - MARGIN) {
      legendX = sqX;
      legendTop = sqY + CALIBRATION_CM + 2;
    }
    if (legendTop + BOX_PLEAT_GUIDE_KEY_HEIGHT_CM > page.height - MARGIN) {
      throw new Error("The K04 box-pleat guide key does not fit in the reserved A0 whitespace");
    }
    lines.push(boxPleatGuideKeyPdfOps(legendX, legendTop, ph, 8));
  }

  return assemblePdf([lines.join("\n")], page);
}
