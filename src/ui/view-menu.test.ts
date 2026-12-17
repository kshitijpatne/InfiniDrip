// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { mountViewMenu } from "./view-menu";
afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });
it("uses the available side, bounds the chooser and updates an open chooser on resize", () => {
  const root = document.createElement("div");
  root.innerHTML = '<details id="advanced-views"><summary id="advanced-view-label">More views</summary><div class="advanced-view-menu"><button>Technical flat</button></div></details>';
  document.body.append(root);
  const details = root.querySelector("details")!, trigger = root.querySelector("summary")!, panel = root.querySelector<HTMLElement>(".advanced-view-menu")!;
  let top = 100;
  vi.spyOn(trigger, "getBoundingClientRect").mockImplementation(() => ({ top, bottom: top + 44 } as DOMRect));
  vi.spyOn(window, "innerHeight", "get").mockReturnValue(640);
  Object.defineProperty(panel, "scrollHeight", { configurable: true, value: 296 });
  const controller = mountViewMenu(root);
  details.dispatchEvent(new Event("toggle"));
  expect(panel.style.maxHeight).toBe("");
  details.open = true;
  details.dispatchEvent(new Event("toggle"));
  expect(panel.style.top).toBe("calc(100% + 6px)");
  expect(panel.style.maxHeight).toBe("488px");
  top = 500;
  window.dispatchEvent(new Event("resize"));
  expect(panel.style.bottom).toBe("calc(100% + 6px)");
  expect(panel.style.top).toBe("auto");
  expect(panel.style.maxHeight).toBe("492px");
  top = 298;
  window.dispatchEvent(new Event("resize"));
  expect(panel.style.bottom).toBe("auto");
  expect(panel.style.maxHeight).toBe("290px");
  controller.dispose();
  top = 0;
  details.dispatchEvent(new Event("toggle"));
  window.dispatchEvent(new Event("resize"));
  expect(panel.style.maxHeight).toBe("290px");
  expect(() => mountViewMenu(document.createElement("div")).dispose()).not.toThrow();
});

it.each([
  '<details id="advanced-views"></details>',
  '<details id="advanced-views"><summary id="advanced-view-label">More views</summary></details>',
])("leaves a partial chooser unchanged", (markup) => {
  const root = document.createElement("div");
  root.innerHTML = markup;
  const before = root.innerHTML;
  mountViewMenu(root).dispose();
  expect(root.innerHTML).toBe(before);
});
