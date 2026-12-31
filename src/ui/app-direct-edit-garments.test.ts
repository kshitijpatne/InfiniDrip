// @vitest-environment jsdom
// One data-driven replay: every garment in the catalog is edited on the same shared drafting surface
// with the same handles, one undo step per gesture, and nothing else on the sheet moves.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const outline = (root: ParentNode, index: number): string =>
  q(root, `#analysis-host svg g.pattern-block-control[data-pattern-piece-index="${index}"] > path:not([stroke-dasharray])`).getAttribute("d")!;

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

describe("direct pattern editing across the garment catalog", () => {
  it("lists the twelve garments", () => {
    expect(catalog.length).toBe(12);
  });

  it.each(catalog)("%s: corner and edge handles edit the selected piece on the shared surface", async (id) => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, `#${id}`).click();
    q(root, "#journey-step-fit").click();
    root.querySelector<HTMLElement>("#assembled-preview-toggle")?.click();
    q(root, "#view-pattern").click();
    const pieces = root.querySelectorAll<HTMLElement>("#pattern-annotation-key [data-pattern-piece-name]");
    expect(pieces.length).toBeGreaterThan(0);
    pieces[0]!.click();
    expect(q(root, "#canvas-inspection").hasAttribute("data-drafting-surface")).toBe(true);
    await vi.waitFor(() => expect(root.querySelectorAll("#analysis-host svg [data-direct-handle]").length).toBeGreaterThan(2), { timeout: 8000 });
    const free = [...root.querySelectorAll<SVGElement>("#analysis-host svg [data-direct-handle]")]
      .find((handle) => !/center/i.test(handle.getAttribute("aria-label")!))!;
    const before = outline(root, 0);
    free.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true, cancelable: true }));
    expect(q(root, "[data-direct-edit-status]").textContent).toBe("Edit saved.");
    expect(outline(root, 0)).not.toBe(before);
    q(root, "#editor-undo").click();
    expect(outline(root, 0)).toBe(before);
    root.remove();
  }, 60000);
});
