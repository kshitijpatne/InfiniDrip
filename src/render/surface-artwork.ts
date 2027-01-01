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
  /** The visible ink inside the picture's canvas, as shares of it (left, top, width, height), when it is smaller.
   *  The frame and the handles then sit on the mark that prints; the picture is still drawn whole. */
  readonly ink?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  /** What the artwork is and how to move it, for assistive technology (interactive drawing only). */
  readonly label?: string;
}

/** The images and frames of one piece's artwork, stacked by their stack order. */
export function artworkItemsMarkup(items: readonly ArtworkDrawItem[], interactive = false): string {
  return [...items].sort((a, b) => a.zOrder - b.zOrder).map((item) => {
    const x = round(item.cx - item.width / 2);
    const y = round(item.cy - item.height / 2);
    const pose = item.rotationDeg % 360 === 0 ? "" : ` transform="rotate(${round(item.rotationDeg)} ${round(item.cx)} ${round(item.cy)})"`;
    const box = `x="${x}" y="${y}" width="${round(item.width)}" height="${round(item.height)}"`;
    const image = item.assetId
      ? `<image data-artwork-asset="${escapeAttr(item.assetId)}" ${box} preserveAspectRatio="none"${item.url ? ` href="${escapeAttr(item.url)}"` : ""}/>`
      : "";
    const vx = item.ink ? round(x + item.ink.x * item.width) : x;
    const vy = item.ink ? round(y + item.ink.y * item.height) : y;
    const vw = item.ink ? round(item.ink.w * item.width) : round(item.width);
    const vh = item.ink ? round(item.ink.h * item.height) : round(item.height);
    const mark = `x="${vx}" y="${vy}" width="${vw}" height="${vh}"`;
    const frame = `<rect ${mark} fill="none" stroke-width="1.4" vector-effect="non-scaling-stroke" ` +
      `style="stroke:var(${item.clear ? "--ui-accent" : "--ui-warn"})"${item.clear ? "" : ' stroke-dasharray="4 3"'}/>`;
    // Grab the artwork to move it; the corner dot resizes it. Both are keyboard reachable.
    const label = escapeAttr(item.label ?? `Artwork ${item.id}`);
    const grab = interactive
      ? `<rect data-artwork-grab="${escapeAttr(item.id)}" ${mark} fill="transparent" pointer-events="all" tabindex="0" role="button" aria-label="${label}" style="cursor:move;touch-action:none"/>` +
        `<circle data-artwork-resize="${escapeAttr(item.id)}" cx="${round(vx + vw)}" cy="${round(vy + vh)}" r="1" stroke-width="1.4" vector-effect="non-scaling-stroke" ` +
        `pointer-events="all" tabindex="0" role="button" aria-label="Resize artwork ${escapeAttr(item.id)}" style="cursor:nwse-resize;touch-action:none;fill:var(--ui-raised);stroke:var(${item.clear ? "--ui-accent" : "--ui-warn"})"/>`
      : "";
    return `<g data-artwork-item="${escapeAttr(item.id)}" data-clear="${item.clear}" data-has-image="${item.assetId !== null}"${pose}>${image}${frame}${grab}</g>`;
  }).join("");
}

/** The layer laid over a drawn piece on the Pattern view; it takes no pointer events. */
export function artworkLayerMarkup(transform: string, items: readonly ArtworkDrawItem[], role = "", interactive = false): string {
  return items.length === 0 ? "" :
    `<g data-artwork-layer${role ? ` data-piece-role="${escapeAttr(role)}"` : ""} transform="${escapeAttr(transform)}" pointer-events="none">${artworkItemsMarkup(items, interactive)}</g>`;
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
