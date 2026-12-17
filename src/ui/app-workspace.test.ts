// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  loadJourney,
  getCaptureFieldDefinitions,
  mount,
  clickId,
  reachExportStage,
} from "./app.test-support";

describe("technical flat reading layout", () => {
  it.each([646, 416])("keeps the drawing and readable key associated at inspection width %s", (width) => {
    localStorage.clear();
    let currentWidth = width;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.id === "inspection-viewport" ? currentWidth : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.id === "inspection-viewport" ? 360 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const wrappedHeight = Number.parseFloat(this.parentElement?.style.width ?? "0") < 520 ? 96 : 48;
      return new DOMRect(0, 0, 0, this.classList.contains("technical-flat-header") ? wrappedHeight : 0);
    });
    // Reuse the text metrics from the existing live-flat fixture: jsdom has no
    // SVG font engine. Browser paint and bounds are checked separately.
    const bbox = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getBBox");
    const textLength = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getComputedTextLength");
    Object.defineProperty(SVGElement.prototype, "getBBox", { configurable: true, value() {
      return { x: 0, y: -0.2, width: ((this as SVGTextElement).textContent?.length ?? 0) * 0.18, height: 0.25 };
    } });
    Object.defineProperty(SVGElement.prototype, "getComputedTextLength", { configurable: true, value() {
      return ((this as SVGTextElement).textContent?.length ?? 0) * 0.18;
    } });
    try {
    const root = mount();
    document.body.append(root);
    clickId(root, "journey-step-fit");
    clickId(root, "journey-next");
    clickId(root, "journey-next");
    clickId(root, "view-flat");
    const content = root.querySelector<HTMLElement>("#analysis-host")!;
    const svg = content.querySelector<SVGSVGElement>("svg")!;
    const key = content.querySelector<HTMLElement>(".flat-reading")!;
    expect(content.style.display).toBe("grid");
    expect(content.style.gridTemplateColumns).toBe(width === 646 ? "348px 270px" : "minmax(0, 1fr)");
    expect(content.style.gridTemplateRows).toBe(width === 646 ? "auto minmax(0, 1fr)" : "auto auto auto");
    expect(key.style.maxHeight).toBe(width === 646 ? "284px" : "none");
    expect(Number.parseFloat(svg.style.height)).toBeLessThanOrEqual(width === 646 ? 284 : 236);
    const originalWidth = Number.parseFloat(svg.style.width);
    const paths = () => [...svg.querySelectorAll("path")].map(path => path.getAttribute("d"));
    const originalPaths = paths();
    const row = [...key.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent!.includes("Neck width"))!;
    row.click();
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(svg.querySelector(".flat-reading-target")).not.toBeNull();
    root.querySelector<HTMLButtonElement>('[data-inspection-zoom="in"]')!.click();
    expect(Number.parseFloat(svg.style.width)).toBeGreaterThan(originalWidth);
    root.querySelector<HTMLButtonElement>('[data-inspection-zoom="fit"]')!.click();
    expect(Number.parseFloat(svg.style.width)).toBe(originalWidth);
    expect(row.getAttribute("aria-current")).toBe("true");
    currentWidth = width === 646 ? 416 : 646;
    window.dispatchEvent(new Event("resize"));
    expect(content.querySelector<HTMLElement>(".technical-flat-header")!.style.maxWidth).toBe(`${currentWidth - 16}px`);
    expect(Number.parseFloat(svg.style.height)).toBeLessThanOrEqual(currentWidth === 646 ? 284 : 236);
    expect(content.style.gridTemplateColumns).toBe(currentWidth === 646 ? "348px 270px" : "minmax(0, 1fr)");
    expect(paths()).toEqual(originalPaths);
    } finally {
      if (bbox) Object.defineProperty(SVGElement.prototype, "getBBox", bbox);
      else delete (SVGElement.prototype as unknown as { getBBox?: unknown }).getBBox;
      if (textLength) Object.defineProperty(SVGElement.prototype, "getComputedTextLength", textLength);
      else delete (SVGElement.prototype as unknown as { getComputedTextLength?: unknown }).getComputedTextLength;
    }
  });
});

describe("garment toggle", () => {

  it("opens the catalog directly from Style and preserves entered measurements when returning", () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    clickId(root, "journey-step-fit");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    const before = chest.value;
    clickId(root, "studio-nav-catalog");
    expect(root.querySelector<HTMLElement>("#garment-toggle-host")!.style.display).not.toBe("none");
    expect(document.activeElement).toBe(root.querySelector("#starter-catalog-search"));
    expect(chest.value).toBe(before);
    clickId(root, "studio-nav-catalog");
    clickId(root, "garment-fitted");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.studioRoute).toBe("design");
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe(before);
    clickId(root, "studio-nav-design");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.studioRoute).toBe("design");
    expect(chest.value).toBe(before);
  });

  it("opens a rail measurement in the selected controls pane and returns to the pattern without changing it", () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    const before = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value;
    const chest = [...root.querySelectorAll<HTMLButtonElement>(".measurement-rail__row")]
      .find((button) => button.textContent!.includes("Chest"))!;
    chest.click();
    expect(root.dataset.narrowPane).toBe("controls");
    expect(document.activeElement).toBe(root.querySelector('input[data-field="chest"]'));
    root.querySelector<HTMLButtonElement>("#narrow-workspace-toggle")!.click();
    expect(root.dataset.narrowPane).toBe("pattern");
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe(before);
  });
});

describe("body-view measurement linking", () => {

  it.each([
    ["tee", "Schematic silhouette"], ["fitted", "Schematic silhouette"],
    ["trouser", "Component overview"], ["jeans", "Component overview"],
    ["shorts", "Component overview"], ["jogger", "Component overview"], ["hoodie", "Component overview"],
  ])("labels %s's delivered two-dimensional view as %s", (garment, label) => {
    localStorage.clear();
    const root = mount();
    clickId(root, `garment-${garment}`);
    const toggle = root.querySelector<HTMLButtonElement>("#assembled-preview-toggle")!;
    expect(toggle.textContent).toBe(label);
    expect(toggle.getAttribute("aria-label")).toBe(`Show ${label}`);
    toggle.click();
    expect(root.querySelector("#inspection-title")!.textContent).toBe(label);
    expect(root.querySelector("#inspection-viewport")!.getAttribute("aria-label")).toBe(`Scrollable ${label}`);
    expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(false);
    toggle.click();
    expect(root.querySelector<HTMLElement>("#analysis-host")!.hidden).toBe(false);
  });

  it("keeps crowded guidance readable through a reachable overflow action", () => {
    // The Tee and the sleeved tops place no notes over the drawing (S1347 DZ-16); the skirt still does.
    const root = mount();
    document.body.append(root);
    clickId(root, "garment-skirt");
    clickId(root, "view-body");
    const box = (left: number, top: number, width: number, height: number): DOMRect =>
      ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) } as DOMRect);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.id === "canvas-inspection") return box(0, 0, 320, 200);
      if (this.id === "inspection-viewport") return box(0, 40, 320, 120);
      if (this.classList.contains("spatial-guidance-note")) return box(0, 0, 230, 92);
      return box(0, 0, 0, 0);
    });
    vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockReturnValue(box(140, 80, 40, 40));
    const waist = root.querySelector<HTMLInputElement>('input[data-field="waist"]')!;
    waist.value = "130";
    waist.dispatchEvent(new Event("input"));
    expect(root.querySelectorAll(".spatial-guidance-note")).toHaveLength(0);
    const more = root.querySelector<HTMLButtonElement>("button.spatial-guidance-more")!;
    expect(more.textContent).toContain("more in Guidance");
    expect(more.closest("#spatial-guidance-host")).toBeNull();
    expect(root.dataset.narrowPane).toBe("pattern");
    more.click();
    expect(root.dataset.narrowPane).toBe("controls");
    expect(root.querySelector<HTMLDetailsElement>("#guidance-details")!.hidden).toBe(false);
    expect(root.querySelector<HTMLDetailsElement>("#guidance-details")!.open).toBe(true);
    expect(document.activeElement).toBe(root.querySelector("#guidance-details > summary"));
  });
});

// ── The guided journey (F2) ───────────────────────────────────────────────────

describe("guided journey", () => {
  beforeEach(() => localStorage.clear());

  const jclick = (root: HTMLElement, id: string): void => {
    root.querySelector<HTMLElement>(`#${id}`)!
      .dispatchEvent(new Event("click", { bubbles: true }));
  };
  const walkToOutput = (root: HTMLElement): void => reachExportStage(root);

  it("never shows the Tee fabric stretch note at any Ease, with or without Classic chest ease", () => {
    const root = mount({ uiqGuidanceEnabled: true });
    walkToOutput(root);
    const noStretchNote = (): void => {
      expect(root.textContent).not.toMatch(/is assumed to stretch|stretches at least that much/);
    };
    // Export, then Style at the default ease.
    noStretchNote();
    root.querySelector<HTMLButtonElement>("#journey-step-fit")!.click();
    noStretchNote();
    const ease = root.querySelector<HTMLInputElement>("#input-ease")!;
    const setEase = (value: string): void => {
      ease.value = value;
      ease.dispatchEvent(new Event("input", { bubbles: true }));
      ease.dispatchEvent(new Event("change", { bubbles: true }));
    };
    for (const value of ["-8", "0", "3", "10", "17"]) {
      setEase(value);
      noStretchNote();
    }
    // −8 with Classic chest ease 10 (the override's own control).
    const target = root.querySelector<HTMLSelectElement>("#style-target")!;
    target.value = "Classic tee";
    target.dispatchEvent(new Event("change", { bubbles: true }));
    setEase("-8");
    noStretchNote();
    root.querySelector<HTMLButtonElement>('[data-set-option="chestEase"]')!.click();
    const chest = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    chest.value = "10";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    chest.dispatchEvent(new Event("change", { bubbles: true }));
    expect(chest.value).toBe("10");
    noStretchNote();
    root.querySelector<HTMLButtonElement>("#journey-step-refine")?.click();
    noStretchNote();
    root.remove();
  });

  it("keeps the guided tour on Measure until required capture fields are ready", () => {
    localStorage.clear();
    const root = mount({ uiqCanvasTourEnabled: false });
    document.body.append(root);
    root.querySelector<HTMLElement>("#welcome-start")?.click();
    jclick(root, "journey-next");
    clickId(root, "journey-guided");

    const firstField = getCaptureFieldDefinitions("tee")[0]!;
    const next = root.querySelector<HTMLButtonElement>("#journey-next")!;
    const blocker = root.querySelector<HTMLElement>("#journey-blocker")!;
    const correction = root.querySelector<HTMLButtonElement>("#journey-correction")!;
    const firstInput = root.querySelector<HTMLInputElement>(
      `[data-action="capture-edit-raw"][data-field-id="${firstField.id}"]`,
    )!;
    expect(loadJourney().tutorial.status).toBe("in_progress");
    expect(blocker.textContent).toBe(`Add a reading for ${firstField.label}, or use the starting value.`);
    expect(next.disabled).toBe(true);
    expect(correction.textContent).toBe("Review first incomplete field");
    expect(root.querySelector("#project-persistence-state")?.textContent).not.toContain("needs an explicit value");
    expect(root.querySelector("#persist-status")?.textContent).toBe("");
    correction.click();
    expect(document.activeElement).toBe(firstInput);

    for (const definition of getCaptureFieldDefinitions("tee")) {
      const preset = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')]
        .find((button) => button.dataset.fieldId === definition.id)!;
      preset.click();
    }
    expect(root.querySelector("#journey-blocker")).toBeNull();
    expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(false);
    jclick(root, "journey-next");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("fit");
    root.remove();
  });
});
