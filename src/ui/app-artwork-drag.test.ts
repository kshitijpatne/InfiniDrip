// @vitest-environment jsdom
// Artwork is moved and resized right on its piece (every garment but the Tee): by pointer or arrow keys, in
// 0.1 cm steps, with the saved numbers saying exactly what the drawing shows. A move the piece has no room for
// is refused with its reason and changes nothing.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { ARTWORK_CATALOG } from "../surface/artwork-library/catalog";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const record = ARTWORK_CATALOG[0]!;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

/** A woven shirt with one 3 cm mark on its front, shown on the Pattern view. */
async function shirtWithMark(): Promise<HTMLElement> {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root);
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  q(root, "#garment-woven-shirt").click();
  q(root, "#journey-step-fit").click();
  const library = q<HTMLDetailsElement>(root, "details.artwork-library");
  library.open = true;
  library.dispatchEvent(new Event("toggle", { bubbles: true }));
  q(root, `[data-artwork-stage-id="${record.assetId}"]`).click();
  q<HTMLInputElement>(root, "#surface-new-role").value = "front";
  q<HTMLInputElement>(root, "#surface-new-width").value = "3";
  q<HTMLInputElement>(root, "#surface-new-height").value = "3";
  q(root, "#surface-add").click();
  q(root, "#view-pattern").click();
  await vi.waitFor(() => expect(root.querySelector("[data-artwork-grab]")).not.toBeNull());
  return root;
}

const field = (root: ParentNode, name: string): number => Number(q<HTMLInputElement>(root, `[data-surface-field="${name}"]`).value);
const press = (root: ParentNode, selector: string, key: string, shiftKey = false): void => {
  q(root, selector).dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true }));
};
/** jsdom has no layout: give the drawing one screen pixel per viewBox unit so pointer movement is in cm. */
const pixelPerCm = (root: ParentNode): void => {
  const svg = q<SVGSVGElement>(root, "#analysis-host svg");
  const box = svg.getAttribute("viewBox")!.trim().split(/\s+/).map(Number);
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: box[2]!, height: box[3]!, right: box[2]!, bottom: box[3]!, x: 0, y: 0, toJSON: () => ({}) });
};
const beginDrag = (root: ParentNode, selector: string, from: { x: number; y: number }) => {
  const svg = q<SVGSVGElement>(root, "#analysis-host svg");
  const box = svg.getAttribute("viewBox")!.trim().split(/\s+/).map(Number);
  const layer = q(root, "[data-artwork-layer]");
  const [, sx, sy] = /translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)\s*\)/.exec(layer.getAttribute("transform")!)!.map(Number) as [number, number, number];
  const at = (p: { x: number; y: number }) => ({ clientX: p.x + sx - box[0]!, clientY: p.y + sy - box[1]! });
  q(root, selector).dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, ...at(from) }));
  return (type: "pointermove" | "pointerup", to: { x: number; y: number }): void => {
    window.dispatchEvent(new MouseEvent(type, { bubbles: true, ...at(to) }));
  };
};
const drag = (root: ParentNode, selector: string, from: { x: number; y: number }, to: { x: number; y: number }): void => {
  const send = beginDrag(root, selector, from);
  send("pointermove", to);
  send("pointerup", to);
};

describe("artwork moved and resized on its piece", () => {
  it("draws a grab box and a corner handle on each mark, reachable by keyboard and named", async () => {
    const root = await shirtWithMark();
    const grab = q(root, "[data-artwork-grab]");
    expect(grab.getAttribute("tabindex")).toBe("0");
    expect(grab.getAttribute("aria-label")).toMatch(/Printed 3\.0 × 3\.0 cm/);
    expect(q(root, "[data-artwork-resize]").getAttribute("aria-label")).toMatch(/Resize artwork/);
  }, 25_000);

  it("arrow keys move the mark 0.1 cm (1 cm with Shift) and the saved offset and the note say so", async () => {
    const root = await shirtWithMark();
    const dx = field(root, "dx");
    press(root, "[data-artwork-grab]", "ArrowRight");
    await vi.waitFor(() => expect(field(root, "dx")).toBeCloseTo(dx + 0.1, 6));
    expect(q(root, "[data-artwork-note]").textContent).toMatch(/^Moved artwork ".+"\. Printed 3\.0 × 3\.0 cm/);
    const dy = field(root, "dy");
    press(root, "[data-artwork-grab]", "ArrowDown", true);
    await vi.waitFor(() => expect(field(root, "dy")).toBeCloseTo(dy + 1, 6));
    expect(document.activeElement?.hasAttribute("data-artwork-grab")).toBe(true);
  }, 35_000);

  it("arrow keys on the corner handle change the printed width by 0.1 cm", async () => {
    const root = await shirtWithMark();
    press(root, "[data-artwork-resize]", "ArrowRight");
    await vi.waitFor(() => expect(field(root, "scale")).toBeCloseTo(3.1 / 3, 5));
    expect(q(root, "[data-artwork-note]").textContent).toContain("Printed 3.1 × 3.1 cm");
  }, 30_000);

  it("a pointer drag moves the mark by the distance dragged and takes it in whole tenths", async () => {
    const root = await shirtWithMark();
    pixelPerCm(root);
    const dx = field(root, "dx");
    drag(root, "[data-artwork-grab]", { x: 0, y: 0 }, { x: 1.04, y: 0 });
    await vi.waitFor(() => expect(field(root, "dx")).toBeCloseTo(dx + 1, 6));
    expect(q(root, "[data-artwork-note]").textContent).toContain("Moved artwork");
  }, 30_000);

  it("a drag the piece has no room for is refused with the reason and nothing is saved", async () => {
    const root = await shirtWithMark();
    pixelPerCm(root);
    const before = { dx: field(root, "dx"), dy: field(root, "dy"), scale: field(root, "scale") };
    drag(root, "[data-artwork-grab]", { x: 0, y: 0 }, { x: 400, y: 0 });
    await vi.waitFor(() => expect(q(root, "[data-artwork-note]").textContent).toMatch(/Nothing was changed\.$/));
    expect(q(root, "[data-artwork-note]").textContent).toMatch(/too close|off the/);
    expect({ dx: field(root, "dx"), dy: field(root, "dy"), scale: field(root, "scale") }).toEqual(before);
  }, 30_000);

  it("cancels a drag if its drawing disappears or loses its coordinates, and the next drag still saves", async () => {
    const root = await shirtWithMark();
    const dx = field(root, "dx");
    const stored = () => {
      q(root, "#save-pattern").click();
      return JSON.parse(localStorage.getItem("patternworks_save_v1")!).surface;
    };
    const before = stored();
    for (const phase of ["pointermove", "pointerup", "invalid coordinates", "invalid scale"] as const) {
      pixelPerCm(root);
      const send = beginDrag(root, "[data-artwork-grab]", { x: 0, y: 0 });
      send("pointermove", { x: 1, y: 0 });
      if (phase === "invalid coordinates") {
        const svg = q<SVGSVGElement>(root, "#analysis-host svg");
        const rect = svg.getBoundingClientRect();
        svg.getBoundingClientRect = () => ({ ...rect, left: NaN });
        send("pointermove", { x: 2, y: 0 });
      } else if (phase === "invalid scale") {
        q(root, "#analysis-host svg").setAttribute("viewBox", "0 0 -1 -1");
        send("pointermove", { x: 2, y: 0 });
      } else {
        q(root, "#analysis-host [data-artwork-item]").remove();
        if (phase === "pointermove") send("pointermove", { x: 2, y: 0 });
      }
      send("pointerup", { x: 2, y: 0 });
      expect(q(root, "[data-artwork-grab]")).not.toBeNull();
      expect(field(root, "dx"), phase).toBe(dx);
    }
    expect(stored()).toEqual(before);
    pixelPerCm(root);
    drag(root, "[data-artwork-grab]", { x: 0, y: 0 }, { x: 1, y: 0 });
    expect(field(root, "dx")).toBeCloseTo(dx + 1, 6);
    expect(stored()).not.toEqual(before);
  }, 90_000);

  it("Export leaves the pattern alone: no grab boxes once the style is confirmed and checked", async () => {
    const root = await shirtWithMark();
    q(root, "#journey-next").click();
    q(root, "#journey-next").click();
    await vi.waitFor(() => expect(root.querySelector("#analysis-host svg > [data-artwork-layer]")).not.toBeNull());
    expect(root.querySelector("[data-artwork-grab]")).toBeNull();
    expect(root.querySelector("[data-artwork-resize]")).toBeNull();
  }, 35_000);
});
