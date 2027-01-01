// Assembles the whole Blueprint canvas as one SVG string: a dark background, a
// measured grid, and each piece drawn with its label, grainline, and fold mark.
// Everything is a string in / string out, so it is testable without a browser.

import { Piece, AllowanceSpec } from "../drafting";
import { pieceToPath, pieceBounds } from "./shape";
import { seamAllowance, seamAllowancePath } from "./allowance";
import { BLUEPRINT } from "./theme";
import { resolveNotch, resolveGrainline, notchSvg, grainlineSvg } from "./notch";
import { PieceNotches } from "../drafting/tshirt-notches";
import { pieceDarts, edgeEnd } from "../drafting";
import { patternMarksSvg } from "./pattern-mark";

const round = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * The colour roles of the Blueprint canvas. A screen theme supplies its own
 * value for every role; the drawing itself (paths, positions, marks) is
 * unchanged. BLUEPRINT is the default and the only palette exports see.
 */
export type CanvasPalette = { readonly [Role in keyof typeof BLUEPRINT]: string };

// --- low-level SVG string helpers -------------------------------------------
function svgLine(x1: number, y1: number, x2: number, y2: number,
                 stroke: string, width: number, dash?: string): string {
  const d = dash ? ` stroke-dasharray="${dash}"` : "";
  return `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" ` +
         `stroke="${stroke}" stroke-width="${width}" vector-effect="non-scaling-stroke"${d}/>`;
}

function svgText(x: number, y: number, content: string, fill: string, size: number): string {
  return `<text x="${round(x)}" y="${round(y)}" fill="${fill}" font-size="${size}" ` +
         `font-family="system-ui, sans-serif" text-anchor="middle">${content}</text>`;
}

// --- layout: place pieces in readable shelves --------------------------------
const MARGIN_X = 6;
const MARGIN_TOP = 10;
const GAP = 8;
const LABEL_BAND = 6;
// A linear row that is allowed to run indefinitely becomes a very wide, very
// short SVG for component-heavy garments (the woven shirt exposed this first).
// Keep the drawing in a small number of inspectable shelves instead. The
// renderer remains width-agnostic; the UI's inspection frame can still zoom it.
const LINEAR_SHELF_WIDTH = 190;

interface Placed {
  readonly piece: Piece;
  readonly tx: number; // group translate so the piece lands at its visual box
  readonly ty: number;
  readonly vx: number; // visual box (canvas coordinates)
  readonly vy: number;
  readonly w: number;
  readonly h: number;
}

function place(pieces: readonly Piece[], layout: "linear" | "polo" = "linear"): { placed: Placed[]; width: number; height: number } {
  if (layout === "polo") return placePolo(pieces);
  let cursor = MARGIN_X;
  let rowTop = MARGIN_TOP;
  let rowHeight = 0;
  let maxW = 0;
  const placed: Placed[] = [];
  for (const piece of pieces) {
    const b = pieceBounds(piece);
    const titleWidth = piece.name.length * 1.35 + 4;
    const slotW = Math.max(b.width, titleWidth);
    if (cursor > MARGIN_X && cursor + slotW > MARGIN_X + LINEAR_SHELF_WIDTH) {
      maxW = Math.max(maxW, cursor - GAP + MARGIN_X);
      rowTop += rowHeight + 12;
      cursor = MARGIN_X;
      rowHeight = 0;
    }
    const pieceX = cursor + (slotW - b.width) / 2;
    const pieceY = rowTop + LABEL_BAND;
    placed.push({
      piece, tx: pieceX - b.minX, ty: pieceY - b.minY,
      vx: pieceX, vy: pieceY, w: b.width, h: b.height,
    });
    cursor += slotW + GAP;
    rowHeight = Math.max(rowHeight, b.height);
  }
  maxW = Math.max(maxW, cursor - GAP + MARGIN_X);
  return { placed, width: maxW, height: rowTop + LABEL_BAND + rowHeight + MARGIN_X };
}

function placePolo(pieces: readonly Piece[]): { placed: Placed[]; width: number; height: number } {
  const main = pieces.filter((p) => ["front", "back", "sleeve"].includes(p.name));
  const plackets = pieces.filter((p) => p.name.includes("placket"));
  const collar = pieces.filter((p) => !main.includes(p) && !plackets.includes(p));
  const rows = [main, plackets, collar].filter((row) => row.length > 0);
  let y = MARGIN_TOP;
  let maxW = 0;
  const placed: Placed[] = [];
  const labelBand = 6;
  for (const row of rows) {
    let x = MARGIN_X;
    let maxH = 0;
    for (const piece of row) {
      const b = pieceBounds(piece);
      // Long names such as BUTTONHOLE PLACKET must own a wider title lane
      // than their narrow pattern piece. The piece stays centred in that lane
      // so title, component, and construction labels cannot collide.
      const titleWidth = piece.name.length * 1.35 + 4;
      const slotW = Math.max(b.width, titleWidth);
      const pieceX = x + (slotW - b.width) / 2;
      const pieceY = y + labelBand;
      placed.push({ piece, tx: pieceX - b.minX, ty: pieceY - b.minY, vx: pieceX, vy: pieceY, w: b.width, h: b.height });
      x += slotW + GAP;
      maxH = Math.max(maxH, b.height);
    }
    maxW = Math.max(maxW, x - GAP + MARGIN_X);
    y += maxH + labelBand + 12;
  }
  return { placed, width: maxW, height: y - 12 + MARGIN_X };
}

// --- per-piece decorations --------------------------------------------------
function foldMark(x: number, top: number, height: number, showLabel: boolean, T: CanvasPalette): string {
  return svgLine(x, top, x, top + height, T.gridStrong, 1.4, "1.4 1.2") +
         (showLabel ? svgText(x + 1.6, top + height / 2, "FOLD", T.marker, 2.2) : "");
}

function renderPiece(
  p: Placed,
  isActive: boolean,
  notchTable: readonly PieceNotches[],
  allowances: AllowanceSpec,
  annotationMode: "inline" | "external",
  T: CanvasPalette,
): string {
  const stroke = isActive ? T.lineActive : T.line;
  const fill = isActive ? T.fillActive : T.fill;
  const path = `<path d="${pieceToPath(p.piece)}" fill="${fill}" stroke="${stroke}" ` +
    `stroke-width="${isActive ? 2 : 1.4}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  const cut = `<path d="${seamAllowancePath(p.piece, allowances)}" fill="none" ` +
    `stroke="${T.marker}" stroke-width="1" stroke-dasharray="2 2" opacity="0.55" ` +
    `vector-effect="non-scaling-stroke"/>`;

  const recipe = notchTable.find((r) => r.pieceName === p.piece.name);
  const notches = recipe
    ? recipe.notches.map((rule) => {
        const n = resolveNotch(p.piece, rule);
        return notchSvg(n, 1.5, T.marker, 1.2);
      }).join("")
    : "";
  const grain = recipe
    ? grainlineSvg(resolveGrainline(p.piece, recipe.grainline), T.marker, 1, 1.2, recipe.grainline.chevronsFollowGrainline)
    : "";

  // A dart's legs already draw as part of the outline; mark its apex so it reads.
  const dartMark = pieceDarts(p.piece).map((dart) => {
    const [upper, lower] = dart.legs.map((name) => p.piece.edges.find((edge) => edge.name === name));
    if (!upper || !lower) return "";
    const apex = edgeEnd(upper);
    return `<circle cx="${round(apex.x)}" cy="${round(apex.y)}" r="0.9" fill="none" ` +
      `stroke="${T.marker}" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }).join("");
  const visibleMarks = annotationMode === "inline"
    ? p.piece.marks
    : p.piece.marks?.map((mark) => ({ ...mark, label: undefined }));
  const marks = patternMarksSvg(visibleMarks, {
    stroke: T.marker, width: 0.9, pointSize: 0.7, labelSize: 1.5, labelPlacement: "offset",
  });
  const group = `<g transform="translate(${round(p.tx)} ${round(p.ty)})">${cut}${path}${notches}${grain}${dartMark}${marks}</g>`;
  const label = annotationMode === "inline"
    ? svgText(p.vx + p.w / 2, p.vy - 2.5, p.piece.name.toUpperCase(), T.label, 2.6)
    : "";
  const fold = p.piece.onFold ? foldMark(p.vx, p.vy, p.h, annotationMode === "inline", T) : "";
  return group + fold + label;
}

function buildGrid(width: number, height: number, T: CanvasPalette): string {
  const step = 5;
  const lines: string[] = [];
  for (let x = 0; x <= width + 0.001; x += step) {
    const strong = Math.round(x / step) % 2 === 0;
    lines.push(svgLine(x, 0, x, height, strong ? T.gridStrong : T.grid, 1));
  }
  for (let y = 0; y <= height + 0.001; y += step) {
    const strong = Math.round(y / step) % 2 === 0;
    lines.push(svgLine(0, y, width, y, strong ? T.gridStrong : T.grid, 1));
  }
  return lines.join("");
}

export interface RenderOptions {
  readonly active?: string; // name of the piece to highlight
  readonly notches?: readonly PieceNotches[]; // the garment's notch/grain rules
  readonly allowances?: AllowanceSpec; // the garment's cutting allowances
  readonly layout?: "linear" | "polo";
  /** Screen views can move all text outside the pattern geometry into a responsive key. */
  readonly annotationMode?: "inline" | "external";
  /** On-screen colour roles; omitted means BLUEPRINT. */
  readonly palette?: CanvasPalette;
  /** Small catalog previews omit the measured grid; full canvases keep it. */
  readonly showGrid?: boolean;
  /** Screen framing only: start the view just above the highest cutting line, leaving out the label band. */
  readonly trimTop?: boolean;
}

// Only used when a caller draws pieces with no garment behind them (a bare piece
// in a test or a one-off preview). Real views pass the recipe's own spec.
const PLAIN_ALLOWANCE: AllowanceSpec = { default: 1 };

/** Render a set of pieces as one Blueprint-themed SVG string. */
export function renderBlueprint(pieces: readonly Piece[], options: RenderOptions = {}): string {
  const active = options.active ?? (pieces.length > 0 ? pieces[0].name : "");
  const notchTable = options.notches ?? [];
  const allowances = options.allowances ?? PLAIN_ALLOWANCE;
  const annotationMode = options.annotationMode ?? "inline";
  const T = options.palette ?? BLUEPRINT;
  const { placed, width, height } = place(pieces, options.layout);
  const body = placed.map((p) => renderPiece(p, p.piece.name === active, notchTable, allowances, annotationMode, T)).join("");
  const label = annotationMode === "external"
    ? "Pattern shapes. Piece names, construction labels, and instructions are listed in the pattern key."
    : "";
  const top = options.trimTop
    ? Math.max(0, Math.min(...placed.flatMap((p) => seamAllowance(p.piece, allowances).map((point) => p.ty + point.y))) - 1)
    : 0;
  return `<svg viewBox="0 ${round(top)} ${round(width)} ${round(height - top)}" width="100%" ` +
    `xmlns="http://www.w3.org/2000/svg"${label ? ` aria-label="${label}"` : ""} ` +
    `style="background:${T.background};border-radius:8px">` +
    `<rect x="0" y="0" width="${round(width)}" height="${round(height)}" fill="${T.background}"/>` +
    (options.showGrid === false ? "" : buildGrid(width, height, T)) + body + `</svg>`;
}

/** Where renderBlueprint puts each piece, in the SVG's own centimetre units.
 *  Screen overlays use this to sit on a drawn edge; the drawing is unchanged. */
export function blueprintFrames(pieces: readonly Piece[], layout: "linear" | "polo" = "linear"):
readonly { readonly name: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number }[] {
  return place(pieces, layout).placed.map((p) => ({ name: p.piece.name, x: p.vx, y: p.vy, width: p.w, height: p.h }));
}
