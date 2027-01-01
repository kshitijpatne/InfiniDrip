// @vitest-environment jsdom
// The highlight cue above the edit controls appears while a measurement has focus. Pressing a control elsewhere
// (Undo) takes that focus at pointer-down; if the cue collapsed then, the control would slide out from under the
// pointer and the click would be lost. The cue must hold until the pointer is released.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("pressing a control while a measurement has focus", () => {
  it("keeps the layout still until the pointer comes up, then settles once", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, "#garment-jeans").click();
    q(root, "#journey-step-measure").click();
    q(root, "#view-pattern").click();
    const waist = q<HTMLInputElement>(root, "input[data-field=waist]");
    const cue = q(root, "#spatial-cue");
    waist.focus();
    expect(cue.hidden).toBe(false);

    q(root, "#journey-next").dispatchEvent(new Event("pointerdown", { bubbles: true }));
    waist.blur();
    expect(cue.hidden).toBe(false);

    window.dispatchEvent(new Event("pointerup"));
    expect(cue.hidden).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(cue.hidden).toBe(true);
    root.remove();
  }, 30000);
});
