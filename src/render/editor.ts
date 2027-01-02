// Draw the piece being edited, with its draggable handles as dots: filled
// squares for corner vertices, hollow circles for the curve "magnet" controls,
// and an amber ring on whichever handle is selected. A faint tie-line links each
// control to the vertex it bends, so the Bézier magnets read at a glance.
//
// Pure string out, like the rest of render. The viewBox is handed in (the editor
// and the pointer maths share one box, so a click lands where you'd expect).

import { Edge, Piece } from "../drafting";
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
function handleMark(h: Handle, selected: boolean, T: CanvasPalette, tip = false): string {
  const controlColor = T === BLUEPRINT ? CONTROL : T.marker;
  const selectColor = T === BLUEPRINT ? SELECT : T.line;
  const ring = selected
    ? `<circle cx="${round(h.pos.x)}" cy="${round(h.pos.y)}" r="1.4" fill="none" ` +
      `stroke="${selectColor}" stroke-width="0.25"/>`
    : "";
  // A dart's tip is drawn as a point, so it is not taken for an ordinary corner.
  const dot = tip
    ? `<path d="M ${round(h.pos.x)} ${round(h.pos.y - 1)} L ${round(h.pos.x + 0.9)} ${round(h.pos.y + 0.7)} L ${round(h.pos.x - 0.9)} ${round(h.pos.y + 0.7)} Z" ` +
      `fill="${T.background}" stroke="${T.lineActive}" stroke-width="0.3"/>`
    : h.kind === "vertex"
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
  tips: ReadonlySet<string> = new Set(),
): string {
  const controlColor = palette === BLUEPRINT ? CONTROL : palette.marker;
  const label = (value: string): string => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const targets = handles.map((h) =>
    `<g data-direct-handle="${h.id}"${tips.has(h.id) ? " data-dart-tip" : ""} tabindex="0" role="button" aria-label="${label(describe(h))}" ` +
    `style="cursor:grab"><title>${label(describe(h))}</title>${handleMark(h, h.id === selectedId, palette, tips.has(h.id))}` +
    `<circle data-direct-hit cx="${round(h.pos.x)}" cy="${round(h.pos.y)}" r="1.6" fill="transparent" stroke="none"/></g>`).join("");
  const bars = edges.map((edge) => {
    const { x, y } = edge.at;
    return `<g data-direct-edge="${edge.index}" tabindex="0" role="button" aria-label="${label(edge.label)}" style="cursor:grab"><title>${label(edge.label)}</title>` +
      `<path d="M ${round(x - 0.8)} ${round(y)} L ${round(x)} ${round(y - 0.8)} L ${round(x + 0.8)} ${round(y)} L ${round(x)} ${round(y + 0.8)} Z" ` +
      `fill="${palette.fill}" stroke="${palette.lineActive}" stroke-width="0.25"/>` +
      `<circle data-direct-hit cx="${round(x)}" cy="${round(y)}" r="1.6" fill="transparent" stroke="none"/></g>`;
  }).join("");
  const leaders = Array.from({ length: edges.length + handles.length }, () =>
    `<line data-direct-leader stroke="${controlColor}" stroke-width="1" stroke-opacity="0.65" vector-effect="non-scaling-stroke" pointer-events="none"/>`).join("");
  return `<g data-direct-handles transform="${transform}" style="touch-action:none">${tieMarks(piece, handles, controlColor)}${leaders}${bars}${targets}</g>`;
}

/** One seam's mark on one piece: the edge it lies along and where its number sits, in that piece's own cm space. */
export interface SeamMark {
  readonly number: number;
  /** 1–6: which of the --seam-N colours this seam wears, on both of its sides. */
  readonly slot: number;
  readonly d: string;
  readonly at: Point;
}

/** The path of one drafted edge. */
export function edgePath(edge: Edge): string {
  return edge.kind === "line"
    ? `M ${round(edge.start.x)} ${round(edge.start.y)} L ${round(edge.end.x)} ${round(edge.end.y)}`
    : `M ${round(edge.curve.start.x)} ${round(edge.curve.start.y)} C ${round(edge.curve.control1.x)} ${round(edge.curve.control1.y)} ` +
      `${round(edge.curve.control2.x)} ${round(edge.curve.control2.y)} ${round(edge.curve.end.x)} ${round(edge.curve.end.y)}`;
}

/**
 * The numbered, colour-matched seam marks of the selected piece's seams, one group per piece they lie on. A screen
 * overlay only: it is never part of the drawing that exports read, and carries no pointer events.
 */
export function renderSeamMarks(groups: readonly { readonly transform: string; readonly marks: readonly SeamMark[] }[]): string {
  return groups.map(({ transform, marks }) =>
    `<g data-seam-marks transform="${transform}" pointer-events="none">` + marks.map((mark) =>
      `<path d="${mark.d}" fill="none" data-seam-edge="${mark.number}" style="stroke:var(--seam-${mark.slot})" stroke-width="3.2" ` +
      `stroke-linecap="round" vector-effect="non-scaling-stroke"/>` +
      `<circle cx="${round(mark.at.x)}" cy="${round(mark.at.y)}" r="1.5" data-seam-badge="${mark.number}" style="fill:var(--seam-${mark.slot})"/>` +
      `<text x="${round(mark.at.x)}" y="${round(mark.at.y + 0.6)}" text-anchor="middle" font-size="1.9" font-weight="700" ` +
      `font-family="Arial, sans-serif" style="fill:var(--ui-raised)">${mark.number}</text>`).join("") + "</g>").join("");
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
