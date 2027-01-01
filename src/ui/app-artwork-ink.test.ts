// @vitest-environment jsdom
// What prints is what is sized, placed and judged: a picture with transparent margins on any garment but the Tee is
// measured from its file, the frame and handles sit on the visible mark, its size and place are read in its own
// centimetres, and a move or resize works in whole tenths of the mark. Nothing is cropped, shrunk or shifted quietly.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { ARTWORK_CATALOG } from "../surface/artwork-library/catalog";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const record = ARTWORK_CATALOG[0]!;
// The file is 100 x 100 units; the ink is a 20 x 20 square 10 units in from the top left.
const measured = async () => ({
  ink: { x: 10, y: 10, w: 20, h: 20, unitsW: 100, unitsH: 100, method: "test" }, vector: false, warnings: [], drawable: new Blob(),
});

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  vi.stubGlobal("fetch", async () => new Response(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })));
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function shirtWithMark(width: string): Promise<HTMLElement> {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root, { measureArtwork: measured });
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  q(root, "#garment-woven-shirt").click();
  q(root, "#journey-step-fit").click();
  const library = q<HTMLDetailsElement>(root, "details.artwork-library");
  library.open = true;
  library.dispatchEvent(new Event("toggle", { bubbles: true }));
  q(root, `[data-artwork-stage-id="${record.assetId}"]`).click();
  q<HTMLInputElement>(root, "#surface-new-role").value = "front";
  q<HTMLInputElement>(root, "#surface-new-width").value = width;
  q<HTMLInputElement>(root, "#surface-new-height").value = width;
  q(root, "#surface-add").click();
  q(root, "#view-pattern").click();
  await vi.waitFor(() => expect(root.querySelector("[data-artwork-grab]")).not.toBeNull());
  return root;
}

describe("artwork measured by its visible ink", () => {
  it("names the visible mark, frames it, and puts the handle on its corner once the file is measured", async () => {
    const root = await shirtWithMark("10");
    await vi.waitFor(() => expect(q(root, "[data-artwork-grab]").getAttribute("aria-label")).toMatch(/visible mark 2\.0 × 2\.0 cm/i));
    // The frame and the grab box are the 2 cm mark inside the 10 cm picture, not the picture's box.
    expect(Number(q(root, "[data-artwork-grab]").getAttribute("width"))).toBeCloseTo(2, 2);
    const item = q(root, "[data-artwork-item]");
    const image = q(item, "image");
    expect(Number(image.getAttribute("width"))).toBeCloseTo(10, 2);
    const resize = q(root, "[data-artwork-resize]");
    const grab = q(root, "[data-artwork-grab]");
    expect(Number(resize.getAttribute("cx"))).toBeCloseTo(Number(grab.getAttribute("x")) + 2, 2);
  }, 40_000);

  it("a big picture box is no reason to refuse a small mark: a 30 cm canvas with a 6 cm mark fits the front", async () => {
    const root = await shirtWithMark("30");
    await vi.waitFor(() => expect(q(root, "[data-artwork-grab]").getAttribute("aria-label")).toMatch(/visible mark 6\.0 × 6\.0 cm/i));
    expect(q(root, "[data-artwork-item]").getAttribute("data-clear")).toBe("true");
  }, 50_000);

  it("arrow keys move and resize the visible mark in whole tenths, and the reading says where the mark is", async () => {
    const root = await shirtWithMark("10");
    await vi.waitFor(() => expect(q(root, "[data-artwork-grab]").getAttribute("aria-label")).toMatch(/visible mark/i));
    const press = (selector: string, key: string, shiftKey = false): void => {
      q(root, selector).dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true }));
    };
    press("[data-artwork-resize]", "ArrowRight");
    await vi.waitFor(() => expect(q(root, "[data-artwork-grab]").getAttribute("aria-label")).toMatch(/visible mark 2\.1 × 2\.1 cm/i));
    press("[data-artwork-grab]", "ArrowRight");
    await vi.waitFor(() => expect(q(root, "[data-artwork-grab]").getAttribute("aria-label")).toMatch(/visible mark 2\.1 × 2\.1 cm/i));
    expect(q(root, "[data-artwork-note]").textContent).toMatch(/Moved artwork/);
    expect(q(root, "[data-artwork-note]").textContent).toMatch(/visible mark 2\.1 × 2\.1 cm/i);
  }, 55_000);
});
