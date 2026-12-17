import type { Measurements } from "../drafting";
import type { GarmentRecipe } from "../drafting/recipe";
import { pomsForRecipeOptions } from "../drafting/recipe";
import type { Block } from "../drafting/block";
import type { ArtworkPlacement } from "../surface/placement";
import { UI_INLINE } from "./ui-theme";
import { validateTechnicalFlatOptions } from "../render/technical-flat-options";
import { compileTechnicalFlatLiveView, type TechnicalFlatLiveIssue } from "../render/technical-flat-live";
import { renderTechnicalFlatSvg, type TechnicalFlatMeasureText, type TechnicalFlatSvgIssue } from "../render/technical-flat-svg";
import type { TechnicalFlatViewKind } from "../render/technical-flat";
import { technicalFlatFaceToggleMarkup } from "./view";
import { flatReadingMarkup } from "./flat-reading";

export interface TechnicalFlatPanelInput {
  readonly recipe: GarmentRecipe;
  readonly measurements: Measurements;
  readonly rawOptions: unknown;
  readonly starterEntryId?: string;
  readonly style?: string;
  readonly revisionId: string;
  readonly kind: TechnicalFlatViewKind;
  readonly placements: readonly ArtworkPlacement[];
  readonly colorHex: string;
  readonly texture: "smooth" | "woven" | "rib" | "heather";
  readonly shine: number;
  readonly sizeReady: boolean;
  readonly block: Block | null;
  readonly measureText: TechnicalFlatMeasureText;
}

export type TechnicalFlatPanelIssue = TechnicalFlatLiveIssue | TechnicalFlatSvgIssue | { readonly code: string; readonly message: string };

function escapeUiText(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

/** An id as words: "frontLeft" is "front left"; dots, dashes and colons become spaces. */
const idWords = (id: string): string =>
  id.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[._:-]+/g, " ").trim().toLowerCase();

/** The piece, seam or mark a source id points at, in words; undefined when it names none. */
export function flatPartText(sourceId: string): string | undefined {
  const edge = /^pattern:[^:]+:role:([^:]+):edge:(.+)$/.exec(sourceId);
  if (edge) return `the ${idWords(edge[2]!)} of the ${idWords(edge[1]!)}`;
  const mark = /^pattern:[^:]+:mark:([^:]+):(.+)$/.exec(sourceId);
  if (mark) return `the ${idWords(mark[2]!)} mark on the ${idWords(mark[1]!)}`;
  const role = /^pattern:[^:]+:role:([^:]+)$/.exec(sourceId);
  return role ? `the ${idWords(role[1]!)}` : undefined;
}

/** A fault message with its ids and internal words said plainly. */
export function flatMessageText(message: string): string {
  const named = (id: string): string => {
    const [role, ...rest] = id.split(".");
    return rest.length > 0 ? `the ${idWords(rest.join("."))} of the ${idWords(role!)}` : idWords(id);
  };
  return message
    .replace(/\b(?:edge|role) “([^”]+)”/g, (_all, id: string) => named(id))
    .replace(/“([^”]+)”/g, (_all, id: string) => named(id))
    .replace(/\bFRONT_FLAT\b/g, "front view")
    .replace(/\bBACK_FLAT\b/g, "back view")
    .replace(/\bsame-revision /g, "")
    .replace(/\bPOMs\b/g, "measurements")
    .replace(/\bPOM\b/g, "measurement");
}

const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The faults that stop a drawing, one line each: which part or seam, then what is wrong. */
export function technicalFlatIssueList(issues: readonly TechnicalFlatPanelIssue[]): string {
  const rows: Array<{ message: string; part: string | undefined; parts: string[] }> = [];
  const grouped = new Map<string, { message: string; parts: string[] }>();
  for (const issue of issues) {
    const source = "sourceId" in issue ? issue.sourceId : "entityId" in issue ? issue.entityId : undefined;
    const part = source === undefined ? undefined : flatPartText(source);
    const edge = source !== undefined && "stage" in issue && issue.stage === "geometry" && /:edge:/.test(source);
    const message = flatMessageText(edge ? issue.message.replace(/edge “[^”]+”/, "an edge") : issue.message);
    if (!edge || part === undefined) { rows.push({ message, part, parts: [] }); continue; }
    const key = message;
    const existing = grouped.get(key);
    if (existing) existing.parts.push(part);
    else { const entry = { message, parts: [part] }; grouped.set(key, entry); rows.push({ message, part: undefined, parts: entry.parts }); }
  }
  return `<ul data-technical-flat-issues role="status" aria-label="Problems with the drawing" style="margin:8px 0;padding-left:22px;color:${UI_INLINE.warn}">` +
    rows.map((row) => {
      const where = row.parts.length > 0 ? ` Affects ${[...new Set(row.parts)].join("; ")}.` : "";
      const lead = row.part !== undefined ? `<strong>${escapeUiText(sentence(row.part))}:</strong> ` : "";
      return `<li>${lead}${escapeUiText(sentence(row.message) + where)}</li>`;
    }).join("") + "</ul>";
}

/** Build the live panel from a single face/block/revision snapshot. */
export function technicalFlatPanelMarkup(input: TechnicalFlatPanelInput): string {
  const faceControls = technicalFlatFaceToggleMarkup(input.kind);
  const checked = validateTechnicalFlatOptions(
    input.recipe, input.measurements, input.rawOptions, input.revisionId, input.starterEntryId, input.style,
  );
  if (checked.issues.length > 0) {
    return faceControls + '<p role="status">The technical drawing cannot be shown. Fix the listed problems.</p>' +
      technicalFlatIssueList(checked.issues);
  }
  if (!input.sizeReady) {
    return faceControls + '<p role="status">The technical drawing cannot be shown. Review your pattern edits.</p>';
  }
  if (input.block === null) {
    return faceControls + '<p role="status">The technical drawing cannot be shown. Choose an available size.</p>';
  }

  const liveRecipe = { ...input.recipe, poms: pomsForRecipeOptions(input.recipe, checked.options!) };
  const live = compileTechnicalFlatLiveView({ recipe: liveRecipe, block: input.block, revisionId: input.revisionId,
    kind: input.kind, placements: input.placements, colorHex: input.colorHex, texture: input.texture, shine: input.shine });
  if (!live.view || live.issues.length > 0) {
    return faceControls + '<p role="status">The technical drawing cannot be shown. Fix the problems below.</p>' +
      technicalFlatIssueList(live.issues);
  }

  const rendered = renderTechnicalFlatSvg(live.view, { measureText: input.measureText,
    colorway: live.colorway as NonNullable<typeof live.colorway> | undefined,
    title: `${input.recipe.label} · ${input.kind === "FRONT_FLAT" ? "front" : "back"} technical flat` });
  const status = `<p data-technical-flat-revision="${escapeUiText(input.revisionId)}" role="status">` +
    `${escapeUiText(input.recipe.label)} · ${input.kind === "FRONT_FLAT" ? "Front" : "Back"} · Current draft · centimetres.</p>` +
    `<details><summary>About this drawing</summary><p>Live draft revision <code>${escapeUiText(input.revisionId)}</code>. ` +
    "This view updates from the current pattern; it is not a saved style history record.</p></details>";
  return `<div class="technical-flat-header" role="group" aria-label="Technical flat controls and status">${faceControls}${status}</div>` + (rendered.svg
    ? `<div data-technical-flat-svg data-revision-id="${escapeUiText(input.revisionId)}">${rendered.svg}</div>${flatReadingMarkup(live.view)}`
    : '<p role="status">The technical drawing cannot be shown: part of it cannot be read.</p>' + technicalFlatIssueList(rendered.issues));
}
