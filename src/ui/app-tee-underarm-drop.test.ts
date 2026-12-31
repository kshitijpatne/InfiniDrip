// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { mountApp, unmountApp } from "./app";

afterEach(() => {
  unmountApp();
  document.body.innerHTML = "";
  localStorage.clear();
});

describe("T-DROP Tee Target underarm drop refusal", () => {
  it("refuses a drop that reaches or exceeds the Length at Measure, accepts N-1", () => {
    localStorage.clear();
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    const set = (field: string, value: number): void => {
      const input = root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!;
      input.value = String(value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const drop = (): HTMLInputElement => root.querySelector<HTMLInputElement>('input[data-field="armholeDepth"]')!;
    const err = (): string => root.querySelector<HTMLElement>("#error-armholeDepth")?.textContent ?? "";
    const text = "The armhole is as deep as the whole top. Reduce Target underarm drop below 40 cm or lengthen the tee;";

    set("length", 40);
    set("armholeDepth", 40);
    expect(err()).toContain(text);
    expect(drop().getAttribute("aria-invalid")).toBe("true");
    expect(drop().value).toBe("40");
    expect(root.querySelector("#canvas-host svg")?.outerHTML ?? "").not.toContain("NaN");

    set("armholeDepth", 40 + 0);
    set("length", 40);
    set("armholeDepth", 39);
    expect(err()).not.toContain("as deep as the whole top");
    expect(drop().getAttribute("aria-invalid")).toBe("false");

    set("length", 53);
    set("armholeDepth", 24);
    expect(err()).toBe("");
  });
});
