import { lineMark, type AllowanceSpec, type Piece } from "../drafting";
import type { PieceNotches } from "../drafting/tshirt-notches";
import { grainlineChevronPoints, resolveGrainline, resolveNotch } from "../render/notch";
import { flattenPiece, polylineBounds } from "./layout";
import { createPrintPlan, type PrintPlan } from "./print-layout";
import { translatePatternMarks, type PatternMarkPdfLabelLayout } from "./pattern-mark";
import { assemblePdf, boxPleatGuideKeyPages, PAGE_A4, polylinePath, pt, tileStream, type PageSize } from "./pdf";

function mapStream(plan: PrintPlan, page: PageSize, overlap: number): string {
  const { layout, cols, rows, tiles } = plan;
  const scale = Math.min((page.width - 2) / layout.width, (page.height - 17) / layout.height);
  const text = (x: number, y: number, size: number, value: string): string =>
    `BT /F1 ${size} Tf ${pt(x)} ${pt(page.height - y)} Td (${value}) Tj ET`;
  const lines = [
    text(1, 1.5, 16, "Pattern tile map"),
    text(1, 2.3, 10, `${tiles.length} cutting pages. Print at 100%, without fit-to-page.`),
    text(1, 2.9, 9, `Overlap: ${overlap} cm. Align matching registration crosses.`),
    text(1, 3.5, 9, "Map is an overview, not full scale. Blank map cells are skipped."),
    "0.65 0.65 0.65 RG 0.5 w",
  ];
  for (const piece of layout.pieces) {
    lines.push(polylinePath(piece.cut.map(p => ({ x: 1 + p.x * scale, y: 4 + p.y * scale })), page.height) + " S");
  }
  const tileWidth = page.width - 2, tileHeight = page.height - 2;
  const cellWidth = (tileWidth - overlap) * scale, cellHeight = (tileHeight - overlap) * scale;
  lines.push("0 0 0 RG 0.3 w");
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const x = 1 + col * cellWidth, y = 4 + row * cellHeight;
    // Show each full printable footprint, including its overlap strip. Using
    // only the step would omit the far edge of a last tile filled to capacity.
    const w = Math.min(tileWidth * scale, layout.width * scale - col * cellWidth);
    const h = Math.min(tileHeight * scale, layout.height * scale - row * cellHeight);
    lines.push(`${pt(x)} ${pt(page.height - y - h)} ${pt(w)} ${pt(h)} re S`);
    if (tiles.some(tile => tile.col === col && tile.row === row)) lines.push(text(x + 0.1, y + 0.3, 7, `${col + 1}-${row + 1}`));
  }
  const squareY = page.height - 11.5;
  lines.push(text(1, squareY - 0.3, 10, "Calibration: this square must measure 10 x 10 cm."));
  lines.push(`0 0 0 RG 0.5 w ${pt(1)} ${pt(page.height - squareY - 10)} ${pt(10)} ${pt(10)} re S`);
  lines.push(text(1, page.height - 0.8, 9, "Keep interior tiles even when they show no cut edge."));
  return lines.join("\n");
}

/** Current home-print path. Legacy exportPdf retains its protected byte contract. */
export function exportPrintPdf(
  pieces: readonly Piece[],
  allowance: AllowanceSpec,
  page: PageSize = PAGE_A4,
  overlap = 1,
  notches: readonly PieceNotches[] = [],
  markLabelLayout: PatternMarkPdfLabelLayout = "inline",
): string {
  if (page.width < 12 || page.height <= 17) throw new RangeError("The print guide requires paper at least 12 cm wide and over 17 cm high.");
  const flats = pieces.map(piece => flattenPiece(piece, allowance));
  const plan = createPrintPlan(flats, page, overlap);
  const positioned = pieces.map((piece, index) => {
    const all = [...piece.marks ?? []];
    const table = notches.find(rule => rule.pieceName === piece.name);
    if (table) {
      const grain = resolveGrainline(piece, table.grainline);
      const arrows = grainlineChevronPoints(grain, 0.3);
      all.push(lineMark("placementLine", "grain axis", grain.top, grain.bottom));
      for (const arrow of [arrows.top, arrows.bottom]) {
        all.push(lineMark("placementLine", "grain arrow", arrow[0], arrow[1]));
        all.push(lineMark("placementLine", "grain arrow", arrow[1], arrow[2]));
      }
      for (const rule of table.notches) {
        const notch = resolveNotch(piece, rule);
        all.push(lineMark("placementLine", "construction notch", notch.point,
          { x: notch.point.x - notch.normal.x * 0.4, y: notch.point.y - notch.normal.y * 0.4 }));
      }
    }
    const original = polylineBounds(flats[index].cut), placed = polylineBounds(plan.layout.pieces[index].cut);
    const dx = placed.minX - original.minX, dy = placed.minY - original.minY;
    return {
      marks: translatePatternMarks(all, dx, dy),
      labelAnchor: piece.labelAnchor ? { x: piece.labelAnchor.x + dx, y: piece.labelAnchor.y + dy } : undefined,
    };
  });
  const marks = positioned.map(entry => entry.marks);
  const labelAnchors = positioned.map(entry => entry.labelAnchor);
  return assemblePdf([
    mapStream(plan, page, overlap),
    ...plan.tiles.map(tile => tileStream(tile, plan.layout, marks, plan.cols, plan.rows, page, true,
      { printableInsetX: 1, markLabelLayout, labelAnchors })),
    ...boxPleatGuideKeyPages(marks, markLabelLayout, page),
  ], page);
}
