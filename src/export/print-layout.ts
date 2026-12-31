import type { Point } from "../geometry";
import { polylineBounds, type FlatPiece, type Layout, type Polyline } from "./layout";
import type { PageSize, Tile } from "./pdf";

/** Deterministic shelves without rotation: preserve each piece's grain and index. */
export function layoutPrintPieces(pieces: readonly FlatPiece[]): Layout {
  if (pieces.length === 0) throw new RangeError("A print layout requires at least one piece.");
  const bounds = pieces.map(piece => polylineBounds(piece.cut));
  if (bounds.some(b => !Number.isFinite(b.minX + b.minY + b.width + b.height) || b.width <= 0 || b.height <= 0)) {
    throw new RangeError("Every print piece requires finite, non-zero cut bounds.");
  }
  const gap = 2;
  const targetWidth = Math.max(...bounds.map(b => b.width),
    Math.sqrt(bounds.reduce((area, b) => area + (b.width + gap) * (b.height + gap), 0)));
  const shelves: { y: number; height: number; cursor: number }[] = [];
  const placed: Layout["pieces"][number][] = new Array(pieces.length);
  let height = 0;
  let width = 0;
  const order = pieces.map((_, index) => index).sort((a, b) => bounds[b].height - bounds[a].height || a - b);
  for (const index of order) {
    const b = bounds[index];
    let shelf = shelves.find(row => row.cursor + b.width <= targetWidth);
    if (!shelf) {
      shelf = { y: shelves.length === 0 ? 0 : height + gap, height: b.height, cursor: 0 };
      shelves.push(shelf);
      height = shelf.y + shelf.height;
    }
    const dx = shelf.cursor - b.minX, dy = shelf.y - b.minY;
    const move = (points: Polyline): Point[] => points.map(p => ({ x: p.x + dx, y: p.y + dy }));
    placed[index] = { name: pieces[index].name, sew: move(pieces[index].sew), cut: move(pieces[index].cut) };
    width = Math.max(width, shelf.cursor + b.width);
    shelf.cursor += b.width + gap;
  }
  return { pieces: placed, width, height };
}

/** Segment/rectangle clipping includes boundary contact, preserving thin marks. */
function crossesTile(a: Point, b: Point, tile: Tile): boolean {
  const dx = b.x - a.x, dy = b.y - a.y;
  let enter = 0, leave = 1;
  for (const [direction, distance] of [
    [-dx, a.x - tile.x], [dx, tile.x + tile.w - a.x],
    [-dy, a.y - tile.y], [dy, tile.y + tile.h - a.y],
  ]) {
    if (direction === 0) { if (distance < 0) return false; }
    else {
      const at = distance / direction;
      if (direction < 0) enter = Math.max(enter, at);
      else leave = Math.min(leave, at);
      if (enter > leave) return false;
    }
  }
  return true;
}

function insidePolygon(point: Point, polygon: Polyline): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y)
      && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Keep interior tiles too: a blank piece interior is still needed for assembly. */
export function tileIntersectsPiece(tile: Tile, polygon: Polyline): boolean {
  for (let i = 0; i < polygon.length; i++) {
    if (crossesTile(polygon[i], polygon[(i + 1) % polygon.length], tile)) return true;
  }
  return insidePolygon({ x: tile.x, y: tile.y }, polygon);
}

export interface PrintPlan { readonly layout: Layout; readonly tiles: readonly Tile[]; readonly cols: number; readonly rows: number }

export function createPrintPlan(pieces: readonly FlatPiece[], page: PageSize, overlap = 1): PrintPlan {
  const w = page.width - 2, h = page.height - 2;
  if (![w, h, overlap].every(Number.isFinite) || w <= 0 || h <= 0 || overlap < 0 || overlap >= Math.min(w, h)) {
    throw new RangeError("The page must have printable space and a smaller non-negative overlap.");
  }
  const layout = layoutPrintPieces(pieces);
  const cols = Math.max(1, Math.ceil((layout.width - w) / (w - overlap)) + 1);
  const rows = Math.max(1, Math.ceil((layout.height - h) / (h - overlap)) + 1);
  const tiles: Tile[] = [];
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const tile = { col, row, x: col * (w - overlap), y: row * (h - overlap), w, h };
    if (layout.pieces.some(piece => tileIntersectsPiece(tile, piece.cut))) tiles.push(tile);
  }
  return { layout, tiles, cols, rows };
}
