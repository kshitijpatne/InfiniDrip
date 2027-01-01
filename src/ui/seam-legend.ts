// The numbered seam legend of the shared edit panel: one row per seam of the selected piece, with both lengths,
// a plain verdict and (for a plain seam that no longer matches) the one-step repair. Pure markup — the drawing's own
// numbered marks come from render/editor.ts, and both use the same colour slot so a number and its colour agree.

import type { SeamPair } from "../edit/seam-link";
import { plainPatternName } from "../edit/plain-names";

export const SEAM_COLOUR_SLOTS = 6;
/** The colour slot (1–6) of seam `number`; the CSS variables --seam-1 … --seam-6 hold both themes' colours. */
export const seamColourSlot = (number: number): number => ((number - 1) % SEAM_COLOUR_SLOTS) + 1;

const escape = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cm = (value: number): string => `${(Math.round(value * 100) / 100).toFixed(2)} cm`;
/** The seam's own label as authored ("Right side seam (front ↔ back)"): only separators are spoken as spaces. */
const plain = (name: string): string => name.replace(/[-_]+/g, " ");

const list = (items: readonly string[]): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** "shorts back right (side upper, side hip to thigh and side thigh to hem)": the piece's own name, then its edges. */
const sideName = (side: SeamPair["mine"], pieceName: (roleId: string) => string): string => {
  const groups: { readonly piece: string; readonly parts: string[] }[] = [];
  for (const ref of side.edges) {
    const part = plainPatternName("edge" in ref ? ref.edge : ref.mark);
    const last = groups[groups.length - 1];
    if (last?.piece === ref.piece) last.parts.push(part);
    else groups.push({ piece: ref.piece, parts: [part] });
  }
  return list(groups.map((group) => `${pieceName(group.piece)} (${list(group.parts)})`));
};

const verdict = (pair: SeamPair): string => {
  if (pair.kind === "gathered") return "Gathered on purpose";
  if (pair.kind === "eased") return pair.status === "matched" ? "Eased as designed" : "Outside its ease";
  return pair.status === "matched" ? "Matches" : `Differs by ${cm(Math.abs(pair.difference))}`;
};

export interface SeamLegendState {
  /** Whether a repair can be committed right now (source checked, nothing waiting on review). */
  readonly canEdit: boolean;
  /** Seams whose repair has no safe single move, with the reason shown as the button's title. */
  readonly refusals: ReadonlyMap<number, string>;
  /** What the maker calls a piece (its own name), never its internal role key. */
  readonly pieceName: (roleId: string) => string;
}

/** Empty when the piece has no seam; otherwise the legend. */
export function seamLegendMarkup(pairs: readonly SeamPair[], state: SeamLegendState): string {
  if (pairs.length === 0) return "";
  const rows = pairs.map((pair) => {
    const slot = seamColourSlot(pair.number);
    const fixable = pair.kind === "plain" && pair.status === "differs";
    const refusal = state.refusals.get(pair.number);
    const partner = sideName(pair.partner, state.pieceName);
    const action = fixable
      ? `<button type="button" data-seam-match="${pair.number}"${state.canEdit && !refusal ? "" : " disabled"}` +
        ` aria-label="Match ${escape(partner)} to seam ${pair.number}" title="${escape(refusal ?? (state.canEdit
          ? `Move one corner of ${partner} so both sides are ${cm(pair.mineLength)}.`
          : "Editing waits until your edits are checked against your measurements."))}">Match ${escape(partner)}</button>`
      : "";
    return `<li data-seam="${pair.number}" data-seam-state="${pair.status}" data-seam-kind="${pair.kind}" style="--seam:var(--seam-${slot})">` +
      `<span class="seam-badge" aria-hidden="true">${pair.number}</span>` +
      `<span class="seam-text"><strong>Seam ${pair.number}: ${escape(plain(pair.label))}.</strong> ` +
      `${escape(sideName(pair.mine, state.pieceName))} is ${cm(pair.mineLength)}; ${escape(partner)} is ${cm(pair.partnerLength)}. ` +
      `<span class="seam-verdict">${verdict(pair)}.</span></span>${action}</li>`;
  }).join("");
  const differing = pairs.filter((pair) => pair.status === "differs").length;
  return `<section class="seam-legend" data-seam-legend aria-label="Seams of this piece">` +
    `<h3>Seams <span class="seam-count" data-seam-count="${differing}">${differing === 0 ? "all match" : `${differing} to check`}</span></h3>` +
    `<ul>${rows}</ul></section>`;
}

/** One curved edge of the selected piece that can be laid flat. */
export interface CurvedEdge { readonly index: number; readonly name: string; readonly flat: boolean }

/** "Straighten" actions for the selected piece's curved edges; empty when it has none. Laying an edge flat keeps its corners. */
export function edgeShapesMarkup(edges: readonly CurvedEdge[], canEdit: boolean): string {
  if (edges.length === 0) return "";
  const rows = edges.map((edge) => {
    const name = plainPatternName(edge.name);
    return `<li data-edge-shape="${edge.index}"><span>${escape(name)}: ${edge.flat ? "already flat" : "curved"}</span>` +
      `<button type="button" data-straighten-edge="${edge.index}"${canEdit && !edge.flat ? "" : " disabled"}` +
      ` aria-label="Straighten the ${escape(name)} edge" title="${edge.flat ? "This edge is already flat." : canEdit
        ? "Lay the curve flat along its corners. Undo brings the curve back."
        : "Editing waits until your edits are checked against your measurements."}">Straighten</button></li>`;
  }).join("");
  return `<section class="edge-shapes" data-edge-shapes aria-label="Curved edges of this piece"><h3>Curved edges</h3><ul>${rows}</ul></section>`;
}
