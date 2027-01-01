// @vitest-environment jsdom
// The Body view's bare figure, for every garment: the same fixed camera, a figure drawn from the measurements,
// landmarks for the measurements the garment uses, and a hem line; a choice of the view, never saved.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { FIGURE_VIEWBOX } from "../render/figure";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const frame = `${FIGURE_VIEWBOX.x} ${FIGURE_VIEWBOX.y} ${FIGURE_VIEWBOX.width} ${FIGURE_VIEWBOX.height}`;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const catalog = (() => {
  const probe = document.createElement("div");
  document.body.append(probe);
  mountApp(probe);
  probe.querySelector<HTMLElement>("#welcome-skip")?.click();
  const ids = [...probe.querySelectorAll<HTMLElement>(".garment-card[id^='garment-']")].map((card) => card.id);
  unmountApp();
  probe.remove();
  return ids;
})();

describe("bare body figure in the Body view", () => {
  it.each(catalog)("%s: front, back and side figures on one fixed frame, with the garment's hem and used landmarks", (id) => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, `#${id}`).click();
    q(root, "#view-body").click();
    const toggle = q<HTMLButtonElement>(root, "#body-figure");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    toggle.click();
    expect(toggle.getAttribute("aria-pressed")).toBe("true");

    q(root, "#body-front-back").click();
    let figures = [...root.querySelectorAll<SVGElement>("#canvas-host svg[data-figure]")];
    expect(figures.map((svg) => svg.dataset.figure)).toEqual(["front", "back"]);
    for (const svg of figures) {
      expect(svg.getAttribute("viewBox")).toBe(frame);
      expect(svg.querySelector('[data-landmark="hem"]')).not.toBeNull();
      expect(svg.querySelectorAll('[data-landmark][data-used="true"]').length).toBeGreaterThan(1);
      expect(svg.querySelector("title")!.textContent).toMatch(/body figure$/);
    }
    q(root, "#body-side").click();
    figures = [...root.querySelectorAll<SVGElement>("#canvas-host svg[data-figure]")];
    expect(figures.map((svg) => svg.dataset.figure)).toEqual(["side"]);
    expect(figures[0]!.getAttribute("viewBox")).toBe(frame);

    toggle.click();
    expect(root.querySelector("#canvas-host svg[data-figure]")).toBeNull();
  });

  it("changes with the measurements, on the same camera", () => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, "#garment-tee").click();
    q(root, "#view-body").click();
    q(root, "#body-figure").click();
    q(root, "#body-front").click();
    const torso = (): string => q(root, "#canvas-host svg[data-figure] [data-figure-body] path:last-child").getAttribute("d")!;
    const before = torso();
    const chest = q<HTMLInputElement>(root, 'input[data-dim-row="chest"], #controls-panel input[data-field="chest"]');
    chest.value = "120";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    chest.dispatchEvent(new Event("change", { bubbles: true }));
    expect(torso()).not.toBe(before);
    expect(q(root, "#canvas-host svg[data-figure]").getAttribute("viewBox")).toBe(frame);
  });
});

describe("garment on the body figure", () => {
  it.each(catalog)("%s: its pattern pieces sit on the same fixed frame, or the view says why not", (id) => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, `#${id}`).click();
    q(root, "#view-body").click();
    const button = q<HTMLButtonElement>(root, "#body-garment");
    expect(button.getAttribute("aria-pressed")).toBe("false");
    q(root, "#body-front").click();
    button.click();
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(q(root, "#body-figure").getAttribute("aria-pressed")).toBe("true");
    const svg = q<SVGElement>(root, "#canvas-host svg[data-figure]");
    expect(svg.getAttribute("viewBox")).toBe(frame);
    const note = q(root, "[data-figure-garment-note]").textContent!;
    if (svg.querySelector("[data-figure-garment]")) expect(note).toMatch(/does not drape/);
    else expect(note.length).toBeGreaterThan(10);
    button.click();
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(q(root, "#body-figure").getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("[data-figure-garment]")).toBeNull();
    expect(root.querySelector("[data-figure-garment-note]")).toBeNull();
  });
});
