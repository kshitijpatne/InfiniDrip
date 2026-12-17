import "./flat-reading.css";
import { escapeAttr } from "../render/surface-overlay";
import type { TechnicalFlatPrimitive, TechnicalFlatView } from "../render/technical-flat";

export interface FlatReading {
  dispose(): void;
}

interface ReadingRow {
  readonly id: string;
  readonly sourceId: string;
  readonly text: string;
  readonly key?: string;
  readonly anchor?: string;
}

const ROW_SELECTOR = "button[data-flat-reading-entity]";
// Fixed selector; ids are compared through getAttribute, never interpolated.
const SVG_TARGET_SELECTOR = "svg [data-entity-id], svg [data-label-for], svg [data-schedule-for]";
const TARGET_CLASS = "flat-reading-target";
const ANCHOR_CLASS = "flat-reading-anchor";

/** Only source-authored readable copy; art names and internal ids never become visible text. */
function rowFor(primitive: TechnicalFlatPrimitive): ReadingRow | null {
  const base = { id: primitive.id, sourceId: primitive.source.sourceId };
  switch (primitive.kind) {
    case "callout": return { ...base, text: primitive.text, key: primitive.presentation?.key, anchor: primitive.anchor.primitiveId };
    case "text": return { ...base, text: primitive.text };
    case "mark": return primitive.label === undefined ? null : { ...base, text: primitive.label };
    case "path": return primitive.patternMark?.label === undefined ? null : { ...base, text: primitive.patternMark.label };
    default: return null;
  }
}

function rowMarkup(row: ReadingRow): string {
  const key = row.key?.trim() ? row.key : undefined;
  const data = `data-flat-reading-entity="${escapeAttr(row.id)}" data-flat-reading-source="${escapeAttr(row.sourceId)}"`
    + (key === undefined ? "" : ` data-flat-reading-key="${escapeAttr(key)}"`)
    + (row.anchor === undefined ? "" : ` data-flat-reading-anchor="${escapeAttr(row.anchor)}"`);
  const keyMarkup = key === undefined ? "" : `<span class="flat-reading__key">${escapeAttr(key)}</span>`;
  return `<li><button type="button" class="flat-reading__row" ${data}>${keyMarkup}<span class="flat-reading__label">${escapeAttr(row.text)}</span></button></li>`;
}

/** Readable HTML key for the labels already present in an actual technical flat view. */
export function flatReadingMarkup(view: TechnicalFlatView): string {
  const seen = new Set<string>();
  const rows: ReadingRow[] = [];
  for (const primitive of view.primitives) {
    const row = rowFor(primitive);
    if (!row || row.text.trim() === "" || seen.has(row.id)) continue;
    seen.add(row.id);
    rows.push(row);
  }
  if (rows.length === 0) return "";
  return `<section class="flat-reading" aria-label="Measurements &amp; annotations">`
    + `<h3 class="flat-reading__title">Measurements &amp; annotations</h3>`
    + `<p class="flat-reading__status" role="status" aria-live="polite" data-flat-reading-status></p>`
    + `<ul class="flat-reading__list">${rows.map(rowMarkup).join("")}</ul></section>`;
}

interface MarkedElement {
  readonly element: Element;
  readonly originalClass: string | null;
}

const mounted = new WeakMap<HTMLElement, FlatReading>();

/**
 * Routes key selections to the SVG entities currently inside `root`. Targets are
 * resolved at selection time so a face switch or rerender always reaches the
 * current drawing; only a UI class is added and the original class is restored.
 */
export function mountFlatReading(root: HTMLElement): FlatReading {
  const existing = mounted.get(root);
  if (existing) return existing;

  let marked: MarkedElement[] = [];
  let selectedButton: HTMLButtonElement | null = null;
  let status: HTMLElement | null = null;

  const mark = (element: Element, className: string): void => {
    marked.push({ element, originalClass: element.getAttribute("class") });
    element.classList.add(className);
  };

  const clearSelection = (): void => {
    for (const { element, originalClass } of marked) {
      if (originalClass === null) element.removeAttribute("class");
      else element.setAttribute("class", originalClass);
    }
    marked = [];
    selectedButton?.removeAttribute("aria-current");
    selectedButton = null;
    if (status) status.textContent = "";
    status = null;
  };

  const drawingTargets = (): Element[] =>
    [...root.querySelectorAll(SVG_TARGET_SELECTOR)].filter((element) => element.closest(".flat-reading") === null);

  const select = (button: HTMLButtonElement, reading: Element): void => {
    clearSelection();
    const entity = button.getAttribute("data-flat-reading-entity")!;
    const key = button.getAttribute("data-flat-reading-key");
    const anchor = button.getAttribute("data-flat-reading-anchor");
    const candidates = drawingTargets();
    const targets = candidates.filter((element) => {
      const entityId = element.getAttribute("data-entity-id");
      if (entityId === entity || entityId === `${entity}:key-marker`) return true;
      if (element.getAttribute("data-label-for") === entity || element.getAttribute("data-schedule-for") === entity) return true;
      // A shared keyed marker lists every grouped callout target.
      return entityId !== null && key !== null && anchor !== null && element.getAttribute("data-pom-key") === key
        && (element.getAttribute("data-callout-target") ?? "").split("|").includes(anchor);
    });
    const text = button.querySelector(".flat-reading__label")?.textContent ?? "";
    const label = key === null ? text : `${key} – ${text}`;
    status = reading.querySelector<HTMLElement>("[data-flat-reading-status]");
    selectedButton = button;
    button.setAttribute("aria-current", "true");
    if (targets.length === 0) {
      if (status) status.textContent = `${label} is not shown in the current view.`;
      return;
    }
    targets.forEach((element) => mark(element, TARGET_CLASS));
    const anchorElement = anchor === null ? undefined
      : candidates.find((element) => element.getAttribute("data-entity-id") === anchor && !targets.includes(element));
    if (anchorElement) mark(anchorElement, ANCHOR_CLASS);
    if (status) status.textContent = `Selected: ${label}`;
    const primary = targets[0]!;
    if (typeof primary.scrollIntoView === "function") primary.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const onClick = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>(ROW_SELECTOR);
    const reading = button?.closest(".flat-reading");
    if (!button || !reading || !root.contains(reading)) return;
    select(button, reading);
  };

  root.addEventListener("click", onClick);
  const handle: FlatReading = {
    dispose() {
      if (mounted.get(root) !== handle) return;
      mounted.delete(root);
      root.removeEventListener("click", onClick);
      clearSelection();
    },
  };
  mounted.set(root, handle);
  return handle;
}
