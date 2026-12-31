// Draw the piece being edited, with its draggable handles as dots: filled
// squares for corner vertices, hollow circles for the curve "magnet" controls,
// and an amber ring on whichever handle is selected. A faint tie-line links each
// control to the vertex it bends, so the Bézier magnets read at a glance.
//
// Pure string out, like the rest of render. The viewBox is handed in (the editor
// and the pointer maths share one box, so a click lands where you'd expect).

import { Piece } from "../drafting";
import type { Point } from "../geometry";
import { Handle, ViewBox } from "../edit";
import { pieceToPath } from "./shape";
import type { CanvasPalette } from "./canvas";
import { BLUEPRINT } from "./theme";

const round = (n: number): number => Math.round(n * 1000) / 1000;

// Blueprint-only accents; screen palettes use their own roles for the same marks.
const CONTROL = "#5FA8D8"; // controls: cool blue, hollow
const SELECT = "#FFFFFF"; // selection ring

/** Tie each curve control back to the vertex it pulls (that curve's start/end corner). */
function tieMarks(piece: Piece, handles: readonly Handle[], controlColor: string): string {
  return handles
    .filter((h) => h.kind === "control")
    .map((h) => {
      // Every edge has a vertex handle, so the anchor for a control always exists.
      const anchor = handles.find(
        (a) => a.kind === "vertex" && (a.edge === h.edge || a.edge === (h.edge + 1) % piece.edges.length)
      )!;
      return `<line x1="${round(h.pos.x)}" y1="${round(h.pos.y)}" x2="${round(anchor.pos.x)}" ` +
        `y2="${round(anchor.pos.y)}" stroke="${controlColor}" stroke-width="0.08" ` +
        `stroke-dasharray="0.4 0.3" opacity="0.5"/>`;
    })
    .join("");
}

/** One handle's mark: a filled square for a corner, a hollow circle for a curve control, a ring when selected. */
function handleMark(h: Handle, selected: boolean, T: CanvasPalette): string {
  const controlColor = T === BLUEPRINT ? CONTROL : T.marker;
  const selectColor = T === BLUEPRINT ? SELECT : T.line;
  const ring = selected
    ? `<circle cx="${round(h.pos.x)}" cy="${round(h.pos.y)}" r="1.4" fill="none" ` +
      `stroke="${selectColor}" stroke-width="0.25"/>`
    : "";
  const dot =
    h.kind === "vertex"
      ? `<rect x="${round(h.pos.x - 0.7)}" y="${round(h.pos.y - 0.7)}" width="1.4" height="1.4" ` +
        `fill="${T.lineActive}"/>`
      : `<circle cx="${round(h.pos.x)}" cy="${round(h.pos.y)}" r="0.7" fill="none" ` +
        `stroke="${controlColor}" stroke-width="0.2"/>`;
  return ring + dot;
}

/**
 * The same handles drawn over a piece already on the drafting surface, in that piece's own cm space.
 * Each handle is a keyboard- and pointer-reachable target with a generous invisible hit area.
 */
export function renderDirectHandles(
  piece: Piece,
  handles: readonly Handle[],
  selectedId: string | null,
  palette: CanvasPalette,
  describe: (handle: Handle) => string,
  transform: string,
  edges: readonly { readonly index: number; readonly at: Point; readonly label: string }[] = [],
): string {
  const controlColor = palette === BLUEPRINT ? CONTROL : palette.marker;
  const targets = handles.map((h) =>
    `<g data-direct-handle="${h.id}" tabindex="0" role="button" aria-label="${describe(h).replace(/"/g, "&quot;")}" ` +
    `style="cursor:grab">${handleMark(h, h.id === selectedId, palette)}` +
    `<circle cx="${round(h.pos.x)}" cy="${round(h.pos.y)}" r="1.6" fill="transparent" stroke="none"/></g>`).join("");
  const bars = edges.map((edge) => {
    const { x, y } = edge.at;
    return `<g data-direct-edge="${edge.index}" tabindex="0" role="button" aria-label="${edge.label.replace(/"/g, "&quot;")}" style="cursor:grab">` +
      `<path d="M ${round(x - 0.8)} ${round(y)} L ${round(x)} ${round(y - 0.8)} L ${round(x + 0.8)} ${round(y)} L ${round(x)} ${round(y + 0.8)} Z" ` +
      `fill="${palette.fill}" stroke="${palette.lineActive}" stroke-width="0.25"/>` +
      `<circle cx="${round(x)}" cy="${round(y)}" r="1.6" fill="transparent" stroke="none"/></g>`;
  }).join("");
  return `<g data-direct-handles transform="${transform}" style="touch-action:none">${tieMarks(piece, handles, controlColor)}${bars}${targets}</g>`;
}

export function renderEditor(
  piece: Piece,
  handles: readonly Handle[],
  vb: ViewBox,
  selectedId: string | null = null,
  palette: CanvasPalette = BLUEPRINT
): string {
  const T = palette;
  const outline = `<path d="${pieceToPath(piece)}" fill="${T.lineActive}" fill-opacity="0.06" ` +
    `stroke="${T.line}" stroke-width="0.15" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  const ties = tieMarks(piece, handles, T === BLUEPRINT ? CONTROL : T.marker);
  const dots = handles.map((h) => handleMark(h, h.id === selectedId, T)).join("");

  return `<svg viewBox="${round(vb.minX)} ${round(vb.minY)} ${round(vb.w)} ${round(vb.h)}" ` +
    `width="100%" xmlns="http://www.w3.org/2000/svg" ` +
    `style="background:${T.background};border-radius:8px;touch-action:none">` +
    `<rect x="${round(vb.minX)}" y="${round(vb.minY)}" width="${round(vb.w)}" height="${round(vb.h)}" ` +
    `fill="${T.background}"/>` +
    outline + ties + dots + `</svg>`;
}
