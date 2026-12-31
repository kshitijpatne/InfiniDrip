// Tee Check and Export: the words and markup of the one check panel, the shared
// Export sentences, the print facts and the Tee's Export arrangement. What blocks a
// file is decided by the app's export guards, never here.
import { allowanceFor, type AllowanceSpec } from "../drafting";
import type { CheckResult } from "../guidance/check";
import { screenLabel } from "../guidance/wording";

export interface OutputItem {
  readonly text: string;
  /** The one direct action; blockers always have one. */
  readonly action?: string;
  /** The files stopped. Omitted means every file, freeze included. */
  readonly files?: string;
  /** A plain line under the item, for what the person did to it. */
  readonly note?: string;
  /** A second way out, offered beside the first. */
  readonly secondary?: string;
  /** Only the size picked on Export is the reason. */
  readonly selectedSize?: true;
  /** Advice a person may put away for this draft. */
  readonly dismiss?: string;
  readonly restore?: string;
}

export type OutputVerdict = "blocked" | "partly" | "review" | "clear";

export interface OutputPanelModel {
  readonly stage: "check" | "export";
  readonly blockers: readonly OutputItem[];
  readonly advice: readonly OutputItem[];
  readonly dismissed: readonly OutputItem[];
  readonly checks: readonly CheckResult[];
  readonly passed: readonly string[];
  /** The checks still wait for the person's own review mark. */
  readonly pendingReview: boolean;
  /** No file at all can be made yet, whatever the blockers list says they stop. */
  readonly noFileReady?: boolean;
}

/** Green only when nothing is blocked and nothing still waits for review. */
export function outputVerdict(model: Pick<OutputPanelModel, "blockers" | "pendingReview" | "noFileReady">): OutputVerdict {
  if (model.blockers.some((item) => item.files === undefined)) return "blocked";
  // "The others can still be made" is only true while some file can be made.
  if (model.blockers.length > 0 && model.noFileReady) return "blocked";
  if (model.blockers.length > 0) return "partly";
  return model.pendingReview ? "review" : "clear";
}

/** Empty when nothing is wrong: a clear design gets no green note. */
export function outputVerdictText(model: Pick<OutputPanelModel, "blockers" | "pendingReview" | "noFileReady">): string {
  const count = model.blockers.length;
  switch (outputVerdict(model)) {
    case "blocked": return `✗ Fix ${count} ${count === 1 ? "thing" : "things"} before making files.`;
    case "partly": return "⚠ Some files need a fix first; the others can still be made.";
    case "review": return "Nothing blocks your files. Look over the pattern, then mark the checks reviewed.";
    case "clear": return "";
  }
}

/** True whether the saved version passed its checks, failed them or is older than the draft. */
export const PACK_UNCHECKED_NOTE = "This is a record of your last saved version. It can include saved measurements " +
  "and sample notes, and it does not mean the pattern passed its checks.";
export const SHARE_UNCHECKED_NOTE =
  "A share is a fixed copy of the saved version. It does not mean the pattern passed its checks.";
/** Why a size with a "not applicable" measurement makes no single-size file or kept copy. */
export const selectedSizeExceptionNote = (size: string): string =>
  `Size ${size} has a measurement marked “not applicable”, so its single-size files cannot be made. Choose another size.`;
export const SIZE_REMOVED_NOTE = "That size is no longer in your size plan. Choose another size.";
export const NECKLINE_CONFLICT_NOTE = "V neck and scoop neck are both on. Turn one off to make this file.";

/** The problem that stops the main download, if one does: a whole-design block
 * first, then the picked size. Everything else leaves the pattern PDF alone. */
export const primaryExportProblem = <T extends OutputItem>(problems: readonly T[]): T | undefined =>
  problems.find((item) => item.files === undefined) ?? problems.find((item) => item.selectedSize);

const escape = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

/** "(within -1–4)" reads as a puzzle; say what is allowed. */
export const checkDetailText = (detail: string): string => detail.replace(
  /\((within|outside) (-?[\d.]+)–(-?[\d.]+)\)/,
  (_all, word: string, low: string, high: string) =>
    `(${word === "within" ? "allowed" : "outside the allowed"} ${low.replace("-", "−")} to ${high.replace("-", "−")})`,
);

const SURFACE_PARTS: Readonly<Record<string, string>> = {
  dx: "artwork position", dy: "artwork position", rotationDeg: "artwork rotation", scale: "artwork size",
  widthCm: "artwork size", heightCm: "artwork size", pieceRole: "artwork piece", id: "artwork name",
  sourcePxWidth: "artwork image size", sourcePxHeight: "artwork image size",
};

/** Words for a correction target; internal ids never reach the button. */
export function outputTargetName(field: string, labels: Readonly<Record<string, string>>): string {
  if (field.startsWith("surface-")) return SURFACE_PARTS[field.slice(field.lastIndexOf("-") + 1)] ?? "artwork";
  if (field === "stretchFabric") return "fabric";
  if (field === "semantic-edit") return "pattern edit";
  if (field === "fabric-width" || field.startsWith("nesting-")) return "layout settings";
  const id = field.replace(/^option-/, "");
  return screenLabel(labels[id] ?? id.replace(/([A-Z])/g, " $1")).replace(/\s*\(.*\)$/, "").toLowerCase();
}

const itemMarkup = (item: OutputItem, index: number, kind: "blocker" | "advice" | "dismissed"): string =>
  `<li class="output-item" data-output-kind="${kind}">` +
  `<p><span class="output-mark" aria-hidden="true">${kind === "blocker" ? "✗" : "ℹ"}</span> ${escape(item.text)}` +
  (item.files === undefined ? "" : ` <span class="output-files">Blocks: ${escape(item.files)}.</span>`) +
  (item.note === undefined ? "" : ` <span class="output-files">${escape(item.note)}</span>`) + `</p>` +
  `<div class="output-actions">` +
  (item.action === undefined ? ""
    : `<button type="button" data-output-${kind}="${index}">${escape(item.action)}</button>`) +
  (item.secondary === undefined ? ""
    : `<button type="button" data-output-secondary="${index}">${escape(item.secondary)}</button>`) +
  (item.dismiss === undefined ? ""
    : `<button type="button" data-output-dismiss="${escape(item.dismiss)}" aria-label="Dismiss: ${escape(item.text)}">Dismiss</button>`) +
  (item.restore === undefined ? ""
    : `<button type="button" data-output-restore="${escape(item.restore)}" aria-label="Restore: ${escape(item.text)}">Restore</button>`) +
  `</div></li>`;

/** The Check slot: the one top issue with its one fix, then every other blocker and
 * the advice under a closed "More suggestions". Rows that lead to the same field share
 * the first row's button, so no action is offered twice. */
function checkSlotMarkup(model: OutputPanelModel): string {
  const offered = new Set<string>();
  const once = (item: OutputItem): OutputItem => {
    if (item.action === undefined) return item;
    if (offered.has(item.action)) return { ...item, action: undefined };
    offered.add(item.action);
    return item;
  };
  const [top, ...others] = model.blockers;
  const slot = `<section data-output-slot="check">` +
    (top ? `<ul>${itemMarkup(once(top), 0, "blocker")}</ul>` : "") + `</section>`;
  const more = [
    ...others.map((item, index) => itemMarkup(once(item), index + 1, "blocker")),
    ...model.advice.map((item, index) => itemMarkup(once(item), index, "advice")),
  ];
  return slot + (more.length === 0 ? "" :
    `<details data-output-section="more"><summary>More suggestions (${more.length})</summary>` +
    `<ul>${more.join("")}</ul></details>`);
}

/** The panel under the verdict. Export repeats no check results: each reason is
 * said once, beside the download it stops. */
export function outputPanelMarkup(model: OutputPanelModel): string {
  if (model.stage === "export") return "";
  const issues = checkSlotMarkup(model);
  const dismissed = model.dismissed.length === 0 ? "" :
    `<details data-output-section="dismissed"><summary>Dismissed advice (${model.dismissed.length})</summary>` +
    `<ul>${model.dismissed.map((item, index) => itemMarkup(item, index, "dismissed")).join("")}</ul></details>`;
  const good = model.checks.filter((check) => check.ok).length;
  const checks = model.checks.length === 0 ? "" :
    `<details data-output-section="checks"><summary>Pattern shape checks: ${good} of ${model.checks.length} pass</summary><ul>` +
    model.checks.map((check) => `<li data-output-check="${check.ok ? "pass" : "fail"}"><span aria-hidden="true">${check.ok ? "✓" : "✗"}</span> ` +
      `${escape(check.name)}: ${escape(checkDetailText(check.detail))}` +
      `<span class="studio-visually-hidden"> (${check.ok ? "pass" : "fail"})</span></li>`).join("") +
    model.passed.map((text) => `<li><span aria-hidden="true">✓</span> ${escape(text)}</li>`).join("") +
    `</ul></details>`;
  return issues + dismissed + checks;
}

const allowanceText = (allowance: AllowanceSpec): string => {
  const parts = [`${allowance.default} cm seams`];
  const hem = allowanceFor(allowance, "hem");
  if (hem !== allowance.default) parts.push(`${hem} cm hems`);
  const neck = allowanceFor(allowance, "neckline");
  if (neck !== allowance.default) parts.push(`${neck} cm neckline`);
  if (allowanceFor(allowance, "centerFront") === 0) parts.push("none on folds");
  return `Allowances are included: ${parts.join(", ")}. Solid line cuts, dashed line sews.`;
};

/** Print facts read from the very file the PDF button would download. */
export function printAtHomeFacts(pdf: string, allowance: AllowanceSpec): readonly string[] {
  const pages = pdf.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
  const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(pdf);
  const a4 = box !== null && Math.round(Number(box[1])) === 595 && Math.round(Number(box[2])) === 842;
  const mapped = pdf.includes("Pattern tile map") && pdf.includes("must measure 10 x 10 cm");
  return [
    a4 ? "Paper: A4 (210 × 297 mm)." : "Paper: the size set in the file.",
    "Printer scale: 100% (actual size). Turn off “Fit to page”.",
    mapped
      ? `Pages: ${pages}. Page 1 is the tile map with a 10 × 10 cm test square; ${pages - 1} cutting pages follow.`
      : `Pages: ${pages}.`,
    ...(mapped ? ["Print page 1 first and measure the square before printing the rest."] : []),
    allowanceText(allowance),
  ];
}

export interface TeeExportLayout {
  /** The main download's place: what to do instead, why, and what still works. */
  readonly fix: HTMLButtonElement;
  readonly fixSecondary: HTMLButtonElement;
  readonly reason: HTMLElement;
  readonly others: HTMLElement;
  /** One reason each for files the main download does not speak for. */
  readonly notes: HTMLElement;
  readonly more: HTMLDetailsElement;
  readonly advice: HTMLButtonElement;
  /** The Tech Pack card's saved-version identity, re-rendered by the app. */
  readonly identity: HTMLElement;
  /** The Tech Pack reader: one saved version, with its files in the footer. */
  readonly reader: HTMLDialogElement;
  readonly readerBody: HTMLElement;
  readonly readerNote: HTMLElement;
  readonly readerFiles: HTMLElement;
  readonly arrange: (on: boolean) => void;
}

/** The Tee's Export screen, arranged from the shared controls without rebuilding
 * them: every id, option, listener and file stays the same one, and another
 * garment gets each control back where it was. */
export function teeExportLayout(host: HTMLElement, extras: {
  readonly printHelp: HTMLElement; readonly cadMore: HTMLElement; readonly freezeLink: HTMLElement;
}): TeeExportLayout {
  const template = document.createElement("template");
  template.innerHTML = `<div id="tee-export" hidden><div class="tee-export-size"></div>` +
    `<div class="tee-export-primary"><button type="button" id="output-fix" hidden></button>` +
    `<p id="export-blocked-reason" role="status"></p>` +
    `<button type="button" id="output-fix-secondary" hidden></button>` +
    `<p id="export-other-note" hidden>Other files still work, below.</p></div>` +
    `<div id="export-notes"></div>` +
    `<details id="output-more-formats"><summary>More formats</summary>` +
    `<div class="export-format-grid" data-tee-slot="formats"></div><div data-tee-slot="band"></div>` +
    `<div class="export-format-grid" data-tee-slot="artwork"></div><div data-tee-slot="cad"></div></details>` +
    // One Tech Pack section: the saved version it is made from, and one Open. The files,
    // the production pack and its sections live in the reader's footer (DZ-02).
    `<section id="tech-pack-card" class="tech-pack-card" aria-labelledby="export-techpack-title">` +
    `<h3 id="export-techpack-title">Tech Pack</h3>` +
    `<p class="tech-pack-purpose">Specs and measurements your maker sews from, made from a saved version.</p>` +
    `<div data-tee-slot="identity"></div>` +
    `<button type="button" data-inline-pack-read>Read production pack</button>` +
    `<p role="status" data-inline-pack-status></p>` +
    `<section data-inline-pack-region hidden aria-labelledby="inline-pack-title"></section>` +
    `<p class="tech-pack-links" data-tee-slot="links"><button type="button" class="tech-pack-link" data-pack-spec>` +
    `Specification details</button><span aria-hidden="true"> · </span></p>` +
    `<details class="tech-pack-import" data-tee-slot="import"><summary>Import an editable pack</summary></details>` +
    `<div data-tee-slot="record" hidden></div></section>` +
    `<dialog id="tech-pack-reader" class="tech-pack-reader tech-pack-version-reader" aria-modal="true" ` +
    `aria-labelledby="tech-pack-reader-title"><div data-tee-slot="reader"></div>` +
    `<footer class="tech-pack-reader-footer"><div class="export-format-grid" data-tee-slot="techpack"></div>` +
    `<div data-tee-slot="pack"></div><div data-tee-slot="reader-footer-note"></div></footer></dialog>` +
    `<button type="button" class="output-to-check" data-output-to-check hidden></button></div>`;
  const root = template.content.firstElementChild as HTMLElement;
  host.append(root);
  const part = <T extends HTMLElement>(selector: string): T => root.querySelector<T>(selector)!;
  const primary = part(".tee-export-primary");
  const fix = part<HTMLButtonElement>("#output-fix");
  const cell = (id: string): HTMLElement => host.querySelector<HTMLElement>(`[data-export-format="${id}"]`)!;
  let moved: { node: Element; parent: Node; next: Node | null }[] = [];
  const move = (node: Element, target: Element, before: Node | null = null): void => {
    moved.push({ node, parent: node.parentNode!, next: node.nextSibling });
    target.insertBefore(node, before);
  };
  return {
    fix,
    fixSecondary: part<HTMLButtonElement>("#output-fix-secondary"),
    reason: part("#export-blocked-reason"),
    others: part("#export-other-note"),
    notes: part("#export-notes"),
    more: part<HTMLDetailsElement>("#output-more-formats"),
    advice: part<HTMLButtonElement>("[data-output-to-check]"),
    identity: part('[data-tee-slot="identity"]'),
    reader: part<HTMLDialogElement>("#tech-pack-reader"),
    readerBody: part('[data-tee-slot="reader"]'),
    readerNote: part('[data-tee-slot="reader-footer-note"]'),
    readerFiles: part('[data-tee-slot="techpack"]'),
    arrange: (on) => {
      if (on === (moved.length > 0)) return;
      root.hidden = !on;
      host.toggleAttribute("data-tee-layout", on);
      if (!on) {
        // Last moved, first returned, so every remembered neighbour is back in place.
        for (const { node, parent, next } of moved.reverse()) parent.insertBefore(node, next);
        moved = [];
        return;
      }
      move(host.querySelector(".export-size-picker")!, part(".tee-export-size"));
      move(cell("export-pdf"), primary, fix);
      move(extras.printHelp, primary);
      for (const id of ["export-a0", "export-svg", "export-dxf", "export-projector"]) {
        move(cell(id), part('[data-tee-slot="formats"]'));
      }
      move(host.querySelector('[data-export-scope="tee-neckband"]')!, part('[data-tee-slot="band"]'));
      move(cell("export-surface-sheet"), part('[data-tee-slot="artwork"]'));
      move(extras.cadMore, part('[data-tee-slot="cad"]'));
      for (const id of ["export-tee-selected-techpack", "export-techpack"]) {
        move(cell(id), part('[data-tee-slot="techpack"]'));
      }
      move(extras.freezeLink, part('[data-tee-slot="links"]'));
      move(host.querySelector("#production-pack-host")!, part('[data-tee-slot="pack"]'));
      move(host.querySelector("#production-pack-import-review-host")!, part('[data-tee-slot="import"]'));
      move(host.querySelector("#production-pack-details")!, part('[data-tee-slot="record"]'));
    },
  };
}
