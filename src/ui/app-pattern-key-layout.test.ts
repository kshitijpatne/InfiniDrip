// @vitest-environment jsdom
// On a phone-width window the Pattern drawing is not on the shared drafting surface, so the opened key sits beside the
// drawing when the viewport is wide enough and beneath it when it is not.
import { afterEach, describe, expect, it, vi } from "vitest";
import { clickId, mount } from "./app.test-support";
import { unmountApp } from "./app";

afterEach(() => {
  unmountApp();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function openKeyAt(clientWidth: number): { host: HTMLElement; key: HTMLElement } {
  localStorage.clear();
  vi.stubGlobal("innerWidth", 700);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.id === "inspection-viewport" ? clientWidth : 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.id === "inspection-viewport" ? 360 : 0;
  });
  const root = mount();
  document.body.append(root);
  clickId(root, "garment-polo");
  clickId(root, "pattern-key-toggle");
  const host = root.querySelector<HTMLElement>("#analysis-host")!;
  expect(root.querySelector("#canvas-inspection")!.hasAttribute("data-drafting-surface")).toBe(false);
  expect(host.style.display).toBe("grid");
  return { host, key: host.querySelector<HTMLElement>("#pattern-annotation-key")! };
}

describe("the opened Pattern key on a phone-width window", () => {
  it("puts the key in a column beside the drawing when the inspection area is wide enough", () => {
    const { host, key } = openKeyAt(740);
    expect(host.style.gridTemplateColumns).toBe("437px 275px");
    expect(host.style.gridTemplateRows).toBe("minmax(0, 1fr)");
    expect(key.style.width).toBe("275px");
    expect(key.style.maxHeight).toBe("344px");
    expect(key.style.overflowY).toBe("auto");
  });

  it("puts the key beneath the drawing, at full width and unscrolled, when the inspection area is narrow", () => {
    const { host, key } = openKeyAt(600);
    expect(host.style.gridTemplateColumns).toBe("minmax(0, 1fr)");
    expect(host.style.gridTemplateRows).toBe("auto auto");
    expect(key.style.width).toBe("100%");
    expect(key.style.maxHeight).toBe("none");
    expect(key.style.overflowY).toBe("visible");
  });
});
