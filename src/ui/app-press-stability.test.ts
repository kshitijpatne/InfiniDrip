// @vitest-environment jsdom
// The highlight cue above the edit controls appears while a measurement has focus. Pressing a control elsewhere
// (Undo) takes that focus; if the cue collapsed then, the control would slide out from under the pointer and the
// click would be lost. The cue must hold still for the whole activation: a touch tap delivers its focus change
// and compatibility mouse events AFTER pointerup, and only the click ends it.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const tick = (ms = 5): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const fire = (target: EventTarget, type: string): void => { target.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })); };

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

/** Jeans on its pattern view with the waist focused, so the cue is showing. */
function withCueShowing(): { root: HTMLElement; waist: HTMLInputElement; cue: HTMLElement; press: HTMLElement } {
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
  return { root, waist, cue, press: q(root, "#journey-next") };
}

describe("pressing a control while a measurement has focus", () => {
  it("holds the layout through a mouse press and settles once after the click", async () => {
    const { root, waist, cue, press } = withCueShowing();
    fire(press, "pointerdown");
    waist.blur();
    expect(cue.hidden).toBe(false);
    fire(press, "pointerup");
    await tick();
    expect(cue.hidden).toBe(false);
    fire(press, "click");
    expect(cue.hidden).toBe(false);
    await vi.waitFor(() => expect(cue.hidden).toBe(true), { timeout: 2000 });
    root.remove();
  }, 30000);

  it("holds it through a touch tap, whose focus change and compatibility events follow pointerup", async () => {
    const { root, waist, cue, press } = withCueShowing();
    fire(press, "pointerdown");
    fire(press, "pointerup");
    await tick(30);
    // compatibility mousedown moves the focus only now
    waist.blur();
    fire(press, "mousedown");
    fire(press, "mouseup");
    expect(cue.hidden).toBe(false);
    fire(press, "click");
    // the settle is a macrotask after the click, and the click's own re-render can outlast a fixed pause
    await vi.waitFor(() => expect(cue.hidden).toBe(true), { timeout: 2000 });
    root.remove();
  }, 30000);

  it("lets go when the pointer is cancelled", async () => {
    const { root, waist, cue, press } = withCueShowing();
    fire(press, "pointerdown");
    waist.blur();
    expect(cue.hidden).toBe(false);
    fire(press, "pointercancel");
    await vi.waitFor(() => expect(cue.hidden).toBe(true), { timeout: 2000 });
    root.remove();
  }, 30000);

  it("lets go of a press that never clicks, once, and a keyboard-only change never waits", async () => {
    const { root, waist, cue, press } = withCueShowing();
    fire(press, "pointerdown");
    waist.blur();
    fire(press, "pointerup");
    await tick(50);
    expect(cue.hidden).toBe(false);
    await tick(1100);
    expect(cue.hidden).toBe(true);

    waist.focus();
    expect(cue.hidden).toBe(false);
    waist.blur();
    expect(cue.hidden).toBe(true);
    root.remove();
  }, 30000);

  it("has nothing to settle after a press that did not touch the cue, so the cue follows focus again at once", async () => {
    const { root, waist, cue } = withCueShowing();
    await tick(30); // the layout settles after the focus, before anything is pressed; the bar may be drawn again
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const press = q(root, "#journey-next");
      fire(press, "pointerdown");
      fire(press, "pointercancel");
      vi.advanceTimersByTime(1);
    } finally {
      vi.useRealTimers();
    }
    expect(cue.hidden).toBe(false);
    waist.blur();
    expect(cue.hidden).toBe(true);
    root.remove();
  }, 30000);
});
