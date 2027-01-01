// Artwork on a piece, drawn as the artwork it is: the saved image at its true printed size and pose, with its frame.
// One renderer for every garment. Pure markup in the piece's own centimetres; the caller supplies the image URL
// (the bytes live in the artwork store) and the clearance verdict. Without an image only the frame is drawn, and
// it says so.

import type { Piece } from "../drafting/piece";
import { pieceToPath } from "./shape";
import { escapeAttr } from "./surface-overlay";

const round = (n: number): number => Math.round(n * 1000) / 1000;

export interface ArtworkDrawItem {
  readonly id: string;
  readonly assetId: string | null;
  /** Centre, printed size (after scale) and pose, in the piece's plane. */
  readonly cx: number;
  readonly cy: number;
  readonly width: number;
  readonly height: number;
  readonly rotationDeg: number;
  readonly zOrder: number;
  /** False when the mark is too close to a seam or the hem, or off the piece. */
  readonly clear: boolean;
  readonly url: string | null;
}

/** The images and frames of one piece's artwork, stacked by their stack order. */
export function artworkItemsMarkup(items: readonly ArtworkDrawItem[]): string {
  return [...items].sort((a, b) => a.zOrder - b.zOrder).map((item) => {
    const x = round(item.cx - item.width / 2);
    const y = round(item.cy - item.height / 2);
    const pose = item.rotationDeg % 360 === 0 ? "" : ` transform="rotate(${round(item.rotationDeg)} ${round(item.cx)} ${round(item.cy)})"`;
    const box = `x="${x}" y="${y}" width="${round(item.width)}" height="${round(item.height)}"`;
    const image = item.assetId
      ? `<image data-artwork-asset="${escapeAttr(item.assetId)}" ${box} preserveAspectRatio="none"${item.url ? ` href="${escapeAttr(item.url)}"` : ""}/>`
      : "";
    const frame = `<rect ${box} fill="none" stroke-width="1.4" vector-effect="non-scaling-stroke" ` +
      `style="stroke:var(${item.clear ? "--ui-accent" : "--ui-warn"})"${item.clear ? "" : ' stroke-dasharray="4 3"'}/>`;
    return `<g data-artwork-item="${escapeAttr(item.id)}" data-clear="${item.clear}" data-has-image="${item.assetId !== null}"${pose}>${image}${frame}</g>`;
  }).join("");
}

/** The layer laid over a drawn piece on the Pattern view; it takes no pointer events. */
export function artworkLayerMarkup(transform: string, items: readonly ArtworkDrawItem[]): string {
  return items.length === 0 ? "" :
    `<g data-artwork-layer transform="${escapeAttr(transform)}" pointer-events="none">${artworkItemsMarkup(items)}</g>`;
}

export interface PiecePreview {
  readonly piece: Piece;
  readonly role: string;
  readonly items: readonly ArtworkDrawItem[];
}

/** True-scale preview: each piece that carries artwork, drawn whole (a fold piece with its other half), side by side. */
export function piecePreviewSvg(previews: readonly PiecePreview[]): string {
  if (previews.length === 0) return "";
  const GAP = 4;
  let offset = 0;
  let height = 0;
  const parts: string[] = [];
  for (const { piece, role, items } of previews) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const edge of piece.edges) {
      const pts = edge.kind === "line" ? [edge.start, edge.end] : [edge.curve.start, edge.curve.control1, edge.curve.control2, edge.curve.end];
      pts.forEach((p) => { xs.push(p.x); ys.push(p.y); });
    }
    const fold = piece.onFold ? piece.edges.find((edge) => /^center(?:Front|Back)?$/i.test(edge.name) || /^fold$/i.test(edge.name)) : undefined;
    const foldX = fold && fold.kind === "line" ? fold.start.x : null;
    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    if (foldX !== null) { minX = Math.min(minX, 2 * foldX - maxX); maxX = Math.max(maxX, 2 * foldX - Math.min(...xs)); }
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const d = pieceToPath(piece);
    const style = `fill="none" stroke-width="1.2" stroke-linejoin="round" vector-effect="non-scaling-stroke" style="stroke:var(--ui-ink)"`;
    const mirrored = foldX === null ? "" : `<path d="${d}" ${style} transform="matrix(-1 0 0 1 ${round(2 * foldX)} 0)"/>`;
    parts.push(`<g data-surface-piece="${escapeAttr(role)}" transform="translate(${round(offset - minX)} ${round(-minY)})">` +
      `<path d="${d}" ${style}/>${mirrored}${artworkItemsMarkup(items)}</g>`);
    offset += maxX - minX + GAP;
    height = Math.max(height, maxY - minY);
  }
  const pad = 2;
  return `<svg viewBox="${-pad} ${-pad} ${round(offset - GAP + pad * 2)} ${round(height + pad * 2)}" width="100%" xmlns="http://www.w3.org/2000/svg" ` +
    `role="img" aria-label="Surface artwork preview, true scale on the pattern pieces" data-surface-piece-preview>${parts.join("")}</svg>`;
}
