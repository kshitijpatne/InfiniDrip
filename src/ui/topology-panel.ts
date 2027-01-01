// The shape controls of the shared edit panel: bend a straight edge, make a curve a true line, cut a dart into an
// edge and close one again. Pure markup; every button names its action and says, when it is off, why.

import type { Edge, Piece } from "../drafting";
import { pieceDarts } from "../drafting";
import { topologyRefusal } from "../edit/topology";
import { dartTips, dartWords } from "../edit/dart-tip";
import type { Block } from "../drafting/block";

const escape = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plain = (name: string): string => name.replace(/[-_~]+/g, " ");
const WAITING = "Editing waits until your edits are checked against your measurements.";

export const DEFAULT_DART = { at: 0.5, widthCm: 1.5, depthCm: 6 } as const;

/** The next free dart key on a piece ("d1", "d2", …) across its present darts. */
export function nextDartKey(piece: Piece): string {
  const used = new Set(piece.edges.map((edge) => edge.name));
  for (let n = 1; n < 100; n++) if (!used.has(`dart-d${n}-a`)) return `d${n}`;
  return "d99";
}

export interface TopologyPanelInput {
  readonly block: Block;
  readonly roleId: string;
  readonly canEdit: boolean;
}

const kindWord = (edge: Edge): string => edge.kind === "curve" ? "curved" : "straight";

/** Empty when the piece has nothing to shape. */
export function topologyPanelMarkup({ block, roleId, canEdit }: TopologyPanelInput): string {
  const piece = block.roles[roleId];
  if (!piece) return "";
  const legs = new Set(pieceDarts(piece).flatMap((dart) => dart.legs));
  const shapeable = piece.edges.filter((edge) => !legs.has(edge.name));
  const rows = shapeable.map((edge) => {
    const refusal = topologyRefusal(block, roleId, edge.name);
    const off = (why: string | null): string => (canEdit && !why ? "" : " disabled") + (why || !canEdit ? ` title="${escape(why ?? WAITING)}"` : "");
    const name = escape(plain(edge.name));
    const action = edge.kind === "line"
      ? `<button type="button" data-edge-kind="${escape(edge.name)}" data-to="curve"${off(refusal)} aria-label="Make curved: the ${name} edge">Make curved</button>`
      : `<button type="button" data-edge-kind="${escape(edge.name)}" data-to="line"${off(refusal)} aria-label="Make straight: the ${name} edge">Make straight</button>`;
    return `<li data-topology-edge="${escape(edge.name)}"><span>${name}: ${kindWord(edge)}</span>${action}</li>`;
  }).join("");
  // Straight edges first: they are where a dart is usually cut; a curved edge takes one just the same.
  const hostOptions = [...shapeable].sort((a, b) => Number(a.kind === "curve") - Number(b.kind === "curve"))
    .filter((edge) => topologyRefusal(block, roleId, edge.name) === null)
    .map((edge) => `<option value="${escape(edge.name)}">${escape(plain(edge.name))}</option>`).join("");
  const field = (id: string, label: string, value: number, step: string): string =>
    `<label>${label} <input id="${id}" type="number" inputmode="decimal" step="${step}" value="${value}" data-dart-field="${id}" aria-label="${label}"></label>`;
  const add = hostOptions === ""
    ? `<p class="topology-note">No edge on this piece can take a dart.</p>`
    : `<div class="dart-form" data-dart-form role="group" aria-label="Add a dart">` +
      `<label>Edge <select id="dart-edge" data-dart-field="edge" aria-label="Edge for the dart">${hostOptions}</select></label>` +
      `${field("dart-at", "Position 0–1", DEFAULT_DART.at, "0.05")}${field("dart-width", "Width cm", DEFAULT_DART.widthCm, "0.1")}${field("dart-depth", "Depth cm", DEFAULT_DART.depthCm, "0.5")}` +
      `<button type="button" id="dart-add"${canEdit ? "" : ` disabled title="${WAITING}"`}>Add dart</button></div>`;
  const tips = dartTips(piece);
  const darts = pieceDarts(piece).map((dart, index) => {
    const tip = tips.find((candidate) => candidate.upperLeg === dart.legs[0]);
    return `<li data-dart="${escape(dart.legs[0])}"><span>Dart ${index + 1}: ${escape(plain(dart.legs[0]))}` +
    `${tip ? ` <span data-dart-readout>${escape(dartWords(tip))}</span>` : ""}</span>` +
    `<button type="button" data-remove-dart="${escape(dart.legs[0])}"${canEdit ? "" : ` disabled title="${WAITING}"`} aria-label="Close dart ${index + 1}">Close dart</button></li>`;
  }).join("");
  return `<details class="topology-panel" data-topology-panel><summary>Edge shapes and darts</summary>` +
    `<ul class="topology-edges">${rows}</ul>` +
    `${darts ? `<h3>Darts on this piece</h3><ul class="topology-darts">${darts}</ul>` : ""}` +
    `<h3>Add a dart</h3>${add}</details>`;
}
