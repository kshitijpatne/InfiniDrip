// Tiled PDF export. The pattern is bigger than a home printer page, so we split
// it across tiles that overlap slightly — you tape them together by aligning the
// registration marks (small corner crosses) on adjacent tiles.
//
// PDF is text-based here: we emit PDF-1.4 with only ASCII content operators
// (m/l/S for paths, Tf/Tj for labels). No binary streams, no compression — every
// byte is printable, so it opens in any PDF reader and passes strict validators.
//
// The coordinate system: PDF puts (0,0) at the bottom-left of each page and
// measures in points (1 pt = 1/72 inch = 0.03528 cm). We convert cm → pt once.
//
// Page flow:
//   1. layoutPieces  → one big virtual sheet (in cm)
//   2. tilePlan      → array of tiles; each tile is a (col, row) window into that sheet
//   3. tileToPage    → one PDF page per tile; clip to the tile, draw the pieces that
//                      intersect, then overlay the registration marks + tile label
//   4. exportPdf     → assemble pages into a valid PDF with an xref table

import { Piece, AllowanceSpec } from "../drafting";
import { flattenPiece, layoutPieces, Polyline } from "./layout";
import { polylineBounds } from "./layout";
import {
  boxPleatGuideKeyPdfOps,
  compactBoxPleatGuideId,
  patternMarksPdfOps,
  translatePatternMarks,
  type PatternMarkPdfLabelLayout,
} from "./pattern-mark";
import { patternLabelPose } from "./pattern-label-layout";

// ── Unit conversion ───────────────────────────────────────────────────────────

const CM_TO_PT = 72 / 2.54; // 1 cm = 28.3465 pt
/** cm → PDF points, rounded to 3 dp. Shared with the tech-pack doc writer. */
export const pt = (cm: number): number => Math.round(cm * CM_TO_PT * 1000) / 1000;

// ── Page sizes (cm) ───────────────────────────────────────────────────────────

export interface PageSize {
  readonly width: number; // cm
  readonly height: number; // cm
}

export const PAGE_A4: PageSize = { width: 21.0, height: 29.7 };
export const PAGE_LETTER: PageSize = { width: 21.59, height: 27.94 };

// ── Tile plan ─────────────────────────────────────────────────────────────────

export interface Tile {
  readonly col: number;
  readonly row: number;
  readonly x: number; // cm: left edge of the tile's printable area
  readonly y: number; // cm: top edge of the tile's printable area
  readonly w: number; // cm: printable width
  readonly h: number; // cm: printable height
}

/** Placement and labelling choices for one tile's content stream. */
export interface TileStreamOptions {
  /** Horizontal offset that aligns local content with the printable window. */
  readonly printableInsetX?: number;
  readonly markLabelLayout: PatternMarkPdfLabelLayout;
  readonly labelAllPieces?: boolean;
  readonly labelAnchors: readonly ({ readonly x: number; readonly y: number } | undefined)[];
}

export interface TiledPdfOptions {
  /** Print every pattern-piece name on the tile containing its center. */
  readonly labelAllPieces?: boolean;
  /** Append document-level pages, such as a scale-check sheet. */
  readonly trailingPageStreams?: readonly string[];
}

/**
 * Split a sheet of `sheetW × sheetH` cm into tiles that fit on `page`, each
 * overlapping the next by `overlap` cm so taped seams align.
 */
export function tilePlan(
  sheetW: number,
  sheetH: number,
  page: PageSize,
  overlap = 1.0
): Tile[] {
  const printW = page.width - 2; // 1 cm margin each side
  const printH = page.height - 2;
  const stepX = printW - overlap;
  const stepY = printH - overlap;
  const cols = Math.ceil(sheetW / stepX);
  const rows = Math.ceil(sheetH / stepY);
  const tiles: Tile[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      tiles.push({
        col: c,
        row: r,
        x: c * stepX,
        y: r * stepY,
        w: printW,
        h: printH,
      });
    }
  }
  return tiles;
}

// ── PDF content stream builders ───────────────────────────────────────────────

/** Polyline as PDF path operators (m then l, in pt, y-flipped for PDF's up-axis).
 *  Exported so tests can exercise the empty-input guard directly. */
export function polylinePath(pts: Polyline, sheetH: number): string {
  if (pts.length === 0) return "";
  const flip = (y: number): number => pt(sheetH - y);
  const head = `${pt(pts[0].x)} ${flip(pts[0].y)} m`;
  const rest = pts
    .slice(1)
    .map((p) => `${pt(p.x)} ${flip(p.y)} l`)
    .join(" ");
  return `${head} ${rest} h`; // h = closepath
}

/** A small registration cross centred at (cx, cy) in pt (already in PDF coords). */
function regCross(cx: number, cy: number, size = 6): string {
  const h = size / 2;
  return [
    `${cx - h} ${cy} m ${cx + h} ${cy} l S`, // horizontal bar
    `${cx} ${cy - h} m ${cx} ${cy + h} l S`, // vertical bar
  ].join(" ");
}

/** One PDF content stream for a tile: clips, draws pieces, adds reg marks + label. */
export function tileStream(
  tile: Tile,
  layout: { pieces: readonly { sew: Polyline; cut: Polyline; name: string }[]; height: number },
  marks: readonly (readonly import("../drafting").PatternMark[])[],
  totalCols: number,
  totalRows: number,
  page: PageSize,
  localCoordinates = false,
  { printableInsetX = 0, markLabelLayout, labelAllPieces = false, labelAnchors }: TileStreamOptions
): string {
  const { x: tx, y: ty, w: tw, h: th } = tile;
  const sh = layout.height;
  const drawHeight = localCoordinates ? page.height - 1 : sh;
  const localize = (points: Polyline): Polyline => localCoordinates
    ? points.map((p) => ({ x: p.x - tx + printableInsetX, y: p.y - ty }))
    : points;

  // ── clip rectangle (the printable tile window, in pt, PDF coords) ──────────
  const clipX = localCoordinates ? pt(1) : pt(tx);
  const clipY = localCoordinates ? pt(1) : pt(sh - ty - th);
  const clipW = pt(tw);
  const clipH = pt(th);

  const lines: string[] = [];
  lines.push("q"); // save graphics state
  // clip to tile
  lines.push(`${clipX} ${clipY} ${clipW} ${clipH} re W n`);

  // ── cut lines (solid, 0.5 pt, black) ──────────────────────────────────────
  lines.push("0 0 0 RG 0.5 w");
  for (const p of layout.pieces) {
    const path = polylinePath(localize(p.cut), drawHeight);
    if (path) lines.push(`${path} S`);
  }

  // ── sew lines (dashed, 0.3 pt, grey) ──────────────────────────────────────
  lines.push("0.5 0.5 0.5 RG 0.3 w [2 1.5] 0 d");
  for (const p of layout.pieces) {
    const path = polylinePath(localize(p.sew), drawHeight);
    if (path) lines.push(`${path} S`);
  }
  lines.push("[] 0 d"); // reset dash

  if (marks.some((pieceMarks) => pieceMarks.length > 0)) {
    lines.push("0 0 0 RG 0.35 w");
    for (const pieceMarks of marks) {
      const localMarks = localCoordinates ? translatePatternMarks(pieceMarks, -tx + printableInsetX, -ty) : pieceMarks;
      lines.push(patternMarksPdfOps(localMarks, drawHeight, markLabelLayout, page.width));
    }
  }

  for (const [pieceIndex, piece] of layout.pieces.entries()) {
    // The inset home-print path names every piece; legacy tiling keeps its narrower set.
    if (printableInsetX === 0 && !labelAllPieces && !piece.name.toLowerCase().startsWith("shorts ")) continue;
    const bounds = polylineBounds(piece.cut);
    const labelText = piece.name.toUpperCase();
    const pose = patternLabelPose(piece.name, labelText, bounds, 14 / pt(1), labelAnchors[pieceIndex]);
    if (pose.x < tx || pose.x > tx + tw || pose.y < ty || pose.y > ty + th) continue;
    let x = localCoordinates ? pose.x - tx + printableInsetX : pose.x;
    let y = localCoordinates ? pose.y - ty : pose.y;
    const fontSize = pt(pose.fontSize);
    if (localCoordinates) {
      const localBounds = { minX: bounds.minX - tx + printableInsetX, maxX: bounds.minX + bounds.width - tx + printableInsetX,
        minY: bounds.minY - ty, maxY: bounds.minY + bounds.height - ty };
      const clampWithin = (value: number, lower: number, upper: number): number =>
        lower <= upper ? Math.max(lower, Math.min(upper, value)) : value;
      const labelLength = labelText.length * pose.fontSize * 0.58;
      // Keep horizontal labels inside the sewn area when a tile boundary cuts
      // through the piece's center; the seam allowance is 1 cm on these legs.
      const clearance = pose.rotation === 90 ? 0.1 : 2;
      const halfWidth = (pose.rotation === 90 ? pose.fontSize / 2
        : labelText.length * pose.fontSize * (4 / 14) / 2) + clearance;
      const halfHeight = (pose.rotation === 90 ? labelLength / 2 : pose.fontSize / 2) + clearance;
      x = clampWithin(x, Math.max(1 + halfWidth, localBounds.minX + halfWidth),
        Math.min(page.width - 1 - halfWidth, localBounds.maxX - halfWidth));
      y = clampWithin(y, Math.max(1 + halfHeight, localBounds.minY + halfHeight),
        Math.min(page.height - 1 - halfHeight, localBounds.maxY - halfHeight));
    }
    if (pose.rotation === 90) {
      const labelLength = labelText.length * pose.fontSize * 0.58;
      lines.push(`BT /F1 ${fontSize} Tf 0 1 -1 0 ${pt(x)} ` +
        `${pt(drawHeight - y - labelLength / 2)} Tm (${labelText}) Tj ET`);
    } else {
      const textX = pt(x) - labelText.length * (fontSize * 4 / 14) / 2;
      lines.push(`BT /F1 ${fontSize} Tf ${textX} ${pt(drawHeight - y)} Td (${labelText}) Tj ET`);
    }
  }

  lines.push("Q"); // restore graphics state

  // ── registration marks at tile corners (outside clip, in margin) ───────────
  lines.push("0 0 0 RG 0.4 w");
  const corners = [
    [clipX, clipY],
    [clipX + clipW, clipY],
    [clipX, clipY + clipH],
    [clipX + clipW, clipY + clipH],
  ] as const;
  for (const [cx, cy] of corners) lines.push(regCross(cx, cy));

  // ── tile label (bottom-left, 7 pt Helvetica) ──────────────────────────────
  const label = `Tile ${tile.col + 1}-${tile.row + 1} of ${totalCols}x${totalRows}`;
  lines.push("BT /F1 7 Tf");
  lines.push(`${clipX + 2} ${clipY + 2} Td`);
  lines.push(`(${label}) Tj ET`);

  return lines.join("\n");
}

// ── PDF assembly ──────────────────────────────────────────────────────────────

/** A picture already encoded as PDF objects: the colour image (its /SMask written as PDF_IMAGE_MASK) and its alpha mask. */
export interface PdfImagePair {
  readonly rgb: string;
  readonly mask: string;
}
/** Stands in for the mask's object number until the document knows it. */
export const PDF_IMAGE_MASK = "@SMASK@";

/**
 * Assemble a valid minimal PDF-1.4 document from an array of content streams,
 * one per page.  Uses only the standard Helvetica font (no embedding needed).
 */
export function assemblePdf(streams: string[], page: PageSize, images: readonly PdfImagePair[] = []): string {
  const W = Math.round(pt(page.width));
  const H = Math.round(pt(page.height));

  // object slots: 1=catalog, 2=pages, 3=font, 4..n=page+content pairs
  // We'll build objects as strings then compute byte offsets for xref.
  const objects: string[] = [];

  const obj = (id: number, body: string): void => {
    objects[id] = `${id} 0 obj\n${body}\nendobj`;
  };

  obj(1, `<< /Type /Catalog /Pages 2 0 R >>`);
  const pageCount = streams.length;
  const pageIds = streams.map((_, i) => 4 + i * 2); // 4,6,8,...
  const contentIds = streams.map((_, i) => 5 + i * 2); // 5,7,9,...

  obj(
    2,
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")} ] /Count ${pageCount} >>`
  );
  obj(3, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`);
  // Pictures follow the pages: picture k is object imageBase + 2k, its transparency mask the next one. A document
  // without pictures is written exactly as before.
  const imageBase = 4 + streams.length * 2;
  images.forEach((image, k) => {
    obj(imageBase + 2 * k, image.rgb.replace(PDF_IMAGE_MASK, `${imageBase + 2 * k + 1}`));
    obj(imageBase + 2 * k + 1, image.mask);
  });
  const xobjects = images.length === 0 ? ""
    : ` /XObject << ${images.map((_, k) => `/Im${k} ${imageBase + 2 * k} 0 R`).join(" ")} >>`;

  for (let i = 0; i < streams.length; i++) {
    const pid = pageIds[i];
    const cid = contentIds[i];
    const stream = streams[i];
    const len = stream.length;
    obj(
      pid,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] ` +
        `/Contents ${cid} 0 R /Resources << /Font << /F1 3 0 R >>${xobjects} >> >>`
    );
    obj(cid, `<< /Length ${len} >>\nstream\n${stream}\nendstream`);
  }

  // Build the PDF body and xref
  const header = "%PDF-1.4\n";
  const parts: string[] = [header];
  const offsets: number[] = new Array(objects.length).fill(0);

  for (const [idStr, body] of Object.entries(objects)) {
    const id = Number(idStr);
    offsets[id] = parts.reduce((acc, s) => acc + s.length, 0);
    parts.push(body + "\n");
  }

  const xrefOffset = parts.reduce((acc, s) => acc + s.length, 0);
  const totalObjs = objects.length; // highest id + 1

  const xrefEntries = ["0000000000 65535 f \n"];
  for (let id = 1; id < totalObjs; id++) {
    xrefEntries.push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  }

  parts.push(
    `xref\n0 ${totalObjs}\n${xrefEntries.join("")}` +
      `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\n` +
      `startxref\n${xrefOffset}\n%%EOF`
  );

  return parts.join("");
}

/** Compact K04 guide IDs need their printed key on a separate page. */
export function boxPleatGuideKeyPages(
  marks: readonly (readonly import("../drafting").PatternMark[])[],
  markLabelLayout: PatternMarkPdfLabelLayout,
  page: PageSize
): string[] {
  const hasBoxPleatGuides = markLabelLayout === "line-aligned-box-pleat-guides"
    && marks.some((pieceMarks) => pieceMarks.some((mark) => compactBoxPleatGuideId(mark.label ?? "") !== undefined));
  return hasBoxPleatGuides ? [boxPleatGuideKeyPdfOps(2, 5, page.height, 9)] : [];
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Export the pattern as a tiled, print-at-home PDF.
 * Each page is one tile; adjacent tiles overlap by `overlap` cm so you can tape
 * them together using the registration-mark crosses at each corner.
 * `localCoordinates` is an opt-in page-placement correction for new recipes;
 * the default false path preserves the established legacy bytes.
 */
export function exportPdf(
  pieces: readonly Piece[],
  allowance: AllowanceSpec,
  page: PageSize = PAGE_A4,
  overlap = 1.0,
  localCoordinates = false,
  markLabelLayout: PatternMarkPdfLabelLayout = "inline",
  options: TiledPdfOptions = {}
): string {
  const layout = layoutPieces(pieces.map((p) => flattenPiece(p, allowance)));
  const positioned = layout.pieces.map((placed, i) => {
    const flat = flattenPiece(pieces[i], allowance);
    const originalBounds = polylineBounds(flat.cut);
    const placedBounds = polylineBounds(placed.cut);
    const dx = placedBounds.minX - originalBounds.minX;
    const dy = placedBounds.minY - originalBounds.minY;
    return {
      marks: translatePatternMarks(pieces[i].marks, dx, dy),
      labelAnchor: pieces[i].labelAnchor
        ? { x: pieces[i].labelAnchor.x + dx, y: pieces[i].labelAnchor.y + dy }
        : undefined,
    };
  });
  const marks = positioned.map((entry) => entry.marks);
  const labelAnchors = positioned.map((entry) => entry.labelAnchor);
  const tiles = tilePlan(layout.width, layout.height, page, overlap);
  const cols = Math.max(...tiles.map((t) => t.col)) + 1;
  const rows = Math.max(...tiles.map((t) => t.row)) + 1;
  const streams = tiles.map((tile) => tileStream(
    tile, layout, marks, cols, rows, page, localCoordinates,
    { markLabelLayout, labelAllPieces: options.labelAllPieces === true, labelAnchors }
  ));
  streams.push(...boxPleatGuideKeyPages(marks, markLabelLayout, page));
  streams.push(...(options.trailingPageStreams ?? []));
  return assemblePdf(streams, page);
}
