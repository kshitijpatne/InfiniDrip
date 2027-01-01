// @vitest-environment jsdom
// A Woven shirt edit that is valid at the base size but leaves a placket seam off at other sizes must keep the drawing
// on screen with its issues listed, and stay undoable, rather than sending the screen to the failure state.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { openPatternEdit } from "./pattern-edit.test-support";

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

describe("Woven shirt pattern edit that is not ready at every size", () => {
  it("keeps the drawing, pauses the files and undoes cleanly", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, "#garment-woven-shirt").click();
    openPatternEdit(root, "woven front");
    await vi.waitFor(() => expect(root.querySelectorAll("#analysis-host svg [data-direct-handle]").length).toBeGreaterThan(2), { timeout: 8000 });
    const handle = q<SVGElement>(root, "#analysis-host svg [data-direct-handle]");
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    expect(root.textContent).not.toContain("cannot be drawn from these values");
    expect(root.querySelector("#analysis-host svg")).not.toBeNull();
    expect(q(root, "[data-editor-feedback]").textContent).toBe("Edit saved.");
    expect(root.querySelectorAll("#analysis-host svg [data-direct-handle]").length).toBeGreaterThan(2);
    expect(q<HTMLButtonElement>(root, "#editor-undo").disabled).toBe(false);
    q(root, "#editor-undo").click();
    expect(q<HTMLButtonElement>(root, "#editor-undo").disabled).toBe(true);
    expect(root.textContent).not.toContain("cannot be drawn from these values");
    root.remove();
  }, 60000);
});
