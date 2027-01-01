// @vitest-environment jsdom
import { waitForMaker } from "../../test-support/maker-settled";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountApp, unmountApp, type MountAppOptions } from "./app";
import { LogoController } from "./logo-controller";
import { Blob as NodeBlob } from "node:buffer";
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { openProjectWorkflow } from "./project-workflow";
import { DEFAULT_APPEARANCE } from "./appearance";
import { serialize, DEFAULT_WORKSPACE } from "./persist";
import { STANDARD_M } from "../drafting";
import type { ArtworkAssetStore, StoredArtworkAsset } from "../surface/artwork-store";
import type { InspectedArtworkFile } from "../surface/artwork-file";
import type { ArtworkPlacement } from "../surface/placement";
import type { MeasuredArtwork } from "../surface/visible-mark";

/** The 200 × 100 file whose visible mark is 150 × 60, inset 25 and 20. */
const measured = async (blob: Blob): Promise<MeasuredArtwork> => ({
  drawable: blob, vector: true, warnings: [],
  ink: { x: 25, y: 20, w: 150, h: 60, unitsW: 200, unitsH: 100, method: "test" },
});
const inspect = async (file: File): Promise<InspectedArtworkFile> => ({
  name: file.name, mimeType: "image/svg+xml", blob: file, widthPx: 200, heightPx: 100,
});

function memoryStore(): ArtworkAssetStore & { assets: Map<string, StoredArtworkAsset> } {
  const assets = new Map<string, StoredArtworkAsset>();
  return {
    assets,
    put: async (asset) => { assets.set(asset.assetId, asset); },
    get: async (id) => assets.get(id) ?? null,
    remove: async (id) => { assets.delete(id); },
  };
}

const roots: HTMLElement[] = [];
let listeners: [string, EventListenerOrEventListenerObject, (boolean | AddEventListenerOptions)?][] = [];

beforeEach(() => {
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, "addEventListener").mockImplementation((type, listener, options) => {
    listeners.push([type, listener, options]);
    add(type, listener, options);
  });
});

afterEach(() => {
  unmountApp();
  for (const [type, listener, options] of listeners) window.removeEventListener(type, listener, options);
  listeners = [];
  for (const root of roots.splice(0)) root.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

function mount(options: MountAppOptions = {}): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  roots.push(root);
  mountApp(root, { measureArtwork: measured, inspectArtworkFile: inspect, ...options });
  return root;
}

const q = <T extends Element = HTMLElement>(root: HTMLElement, selector: string): T => root.querySelector<T>(selector)!;
const press = (root: HTMLElement, selector: string): void => q(root, selector).click();
const flush = async (): Promise<void> => { for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0)); };
const type = (root: HTMLElement, selector: string, value: string): void => {
  const input = q<HTMLInputElement>(root, selector);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const choose = async (root: HTMLElement, name = "mark.svg"): Promise<void> => {
  const picker = q<HTMLInputElement>(root, "#logo-file");
  Object.defineProperty(picker, "files", { configurable: true, value: [new File(["<svg/>"], name, { type: "image/svg+xml" })] });
  picker.dispatchEvent(new Event("change", { bubbles: true }));
  await flush();
};
const toStyle = (root: HTMLElement): void => {
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  press(root, "#journey-step-fit");
};
const addLogo = async (root: HTMLElement, width = "15"): Promise<void> => {
  press(root, "#logo-add");
  await choose(root);
  type(root, "#logo-new-width", width);
  press(root, "#logo-place");
  await flush();
};
const SAVE_KEY = "patternworks_save_v1";
const saved = (): ArtworkPlacement[] =>
  JSON.parse(localStorage.getItem(SAVE_KEY)!).surface["tee/Classic tee"]?.placements ?? [];
const save = async (root: HTMLElement): Promise<void> => { press(root, "#save-pattern"); await flush(); };
const value = (root: HTMLElement, id: string): string => q<HTMLInputElement>(root, `#logo-${id}`).value;
const mark = (root: HTMLElement): SVGGElement => q<SVGGElement>(root, "[data-logo-mark]");
const key = (element: Element, name: string, extra: KeyboardEventInit = {}): void => {
  element.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...extra }));
};
const v8Save = (records: object[]): string => serialize(STANDARD_M, "#3A4150", {}, DEFAULT_WORKSPACE, DEFAULT_APPEARANCE,
  { "tee/Classic tee": { styleName: "Classic tee", placements: records } });

describe("staged artwork ownership", () => {
  const style = (root: HTMLElement, name: string) => press(root, `[data-style-target="${name}"]`);

  it("drops the staged preview when Style changes before Place", async () => {
    const store = memoryStore();
    const root = mount({ artworkAssetStore: store });
    toStyle(root);
    press(root, "#logo-add");
    await choose(root, "only-original.svg");
    expect(root.querySelector("#logo-place")).not.toBeNull();
    style(root, "Relaxed tee");
    expect(root.querySelector("#logo-place, [data-logo-mark]")).toBeNull();
    style(root, "Classic tee");
    expect(root.querySelector("#logo-place, [data-logo-mark]")).toBeNull();
    expect(store.assets.size).toBe(0);
  }, 30_000);

  it("does not attach a stored upload after switching Style while Place is waiting", async () => {
    const store = memoryStore();
    const put = store.put;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const storing = vi.spyOn(store, "put").mockImplementationOnce(async (asset) => { await gate; await put(asset); });
    const root = mount({ artworkAssetStore: store });
    toStyle(root);
    press(root, "#logo-add");
    await choose(root, "pending.svg");
    press(root, "#logo-place");
    expect(storing).toHaveBeenCalledTimes(1);
    style(root, "Relaxed tee");
    expect(root.querySelector("#logo-place")).toBeNull();
    style(root, "Classic tee");
    release();
    await storing.mock.results[0]!.value;
    await vi.waitFor(() => expect(store.assets.size).toBe(0));
    expect(root.querySelector("#logo-place, [data-logo-mark]")).toBeNull();
    await addLogo(root);
    expect(mark(root)).not.toBeNull();
    expect(store.assets.size).toBe(1);
  }, 30_000);

  it("discards a replacement when its target moves and keeps replacement on the same target", async () => {
    const store = memoryStore();
    const original = mount({ artworkAssetStore: store });
    toStyle(original);
    await addLogo(original, "15");
    await save(original);
    const [first] = saved();
    localStorage.setItem(SAVE_KEY, v8Save([first!, { ...first!, id: "logo-2", sourceName: "second.svg" }]));
    unmountApp();
    original.remove();
    const root = mount({ artworkAssetStore: store });
    toStyle(root);
    await flush();
    type(root, "#logo-select", "1");
    press(root, "[data-logo-action=replace]");
    await choose(root, "wrong-slot.svg");
    type(root, "#logo-select", "0");
    press(root, "[data-logo-action=remove]");
    expect(root.querySelector("#logo-place")).toBeNull();
    await save(root);
    expect(saved().map((item) => item.sourceName)).toEqual(["second.svg"]);
    const [before] = saved();
    press(root, "[data-logo-action=replace]");
    await choose(root, "correct.svg");
    press(root, "#logo-place");
    await flush();
    await save(root);
    expect(saved()).toHaveLength(1);
    expect(saved()[0]).toMatchObject({ id: before!.id, sourceName: "correct.svg" });
    expect(saved()[0]?.assetId).not.toBe(before?.assetId);
  }, 60_000);
});

describe("pointer placement on the assembled Tee", () => {
  const pointer = (target: Element, phase: string, x: number, y: number, options: MouseEventInit = {}) =>
    target.dispatchEvent(new MouseEvent("pointer" + phase, { bubbles: true, cancelable: true, clientX: x, clientY: y, ...options }));
  const matrix = (group: SVGGElement): void => {
    Object.defineProperty(group, "getScreenCTM", { configurable: true,
      value: () => ({ inverse: () => ({ a: 0.5, b: 0, c: 0, d: 0.5, e: -10, f: -20 }) }) });
  };
  it("snaps the mark by default, preserves Alt movement, and cancels without committing", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    const drag = (options: MouseEventInit, end = "up") => {
      const group = mark(root);
      matrix(group);
      pointer(group, "down", 20, 40, options);
      pointer(group, "move", 20.4, 44, options);
      pointer(group, end, 20.4, 44, options);
    };
    drag({ button: 2 });
    expect(Number(value(root, "down"))).toBe(7.5);
    drag({}, "cancel");
    expect(Number(value(root, "down"))).toBe(7.5);
    drag({});
    expect(Number(value(root, "across"))).toBe(0);
    expect(Number(value(root, "down"))).toBe(9.5);
    drag({ altKey: true });
    expect(Number(value(root, "across"))).toBe(0.2);
    expect(Number(value(root, "down"))).toBe(11.5);
    press(root, "#undo-pattern");
    expect(Number(value(root, "down"))).toBe(9.5);
  }, 25_000);

  it.each(["nw", "ne", "sw", "se"])("resizes one %s corner around its opposite, keeping the image proportions", async (corner) => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    const group = mark(root);
    matrix(group);
    const handle = q(root, `[data-logo-handle="${corner}"]`);
    const west = corner.includes("w");
    const north = corner.includes("n");
    pointer(handle, "down", 20, 40);
    pointer(group, "move", west ? 18 : 22, north ? 39.2 : 40.8);
    pointer(group, "up", west ? 18 : 22, north ? 39.2 : 40.8);
    expect(Number(value(root, "width"))).toBe(16);
    expect(Number(value(root, "height"))).toBe(6.4);
    expect(Number(value(root, "down"))).toBe(north ? 7.1 : 7.5);
    expect(Math.abs(Number(value(root, "across")))).toBe(0.5);
  }, 20_000);
});

describe("Classic Tee logo", () => {
  it("places the visible mark at the typed size on the garment's neck landmark, and keeps the original bytes", async () => {
    const store = memoryStore();
    const root = mount({ artworkAssetStore: store });
    toStyle(root);
    expect(q(root, "#style-artwork summary").textContent).toBe("Artwork");
    expect(root.querySelector("#style-artwork #surface-new-id")).toBeNull();
    expect(root.querySelector(".artwork-library")).toBeNull();
    await addLogo(root);
    expect([value(root, "width"), value(root, "height"), value(root, "down"), value(root, "across")])
      .toEqual(["15.0", "6.0", "7.5", "0.0"]);
    expect(q(root, "#style-artwork summary").textContent).toBe("Artwork (1 placed)");
    // The garment is shown with the logo: the whole file at 20 × 10, its mark 15 × 6 below the neck point.
    const layer = q(root, "#garment-host [data-logo-layer]");
    expect(layer.getAttribute("transform")).toBe("translate(0 8)");
    const image = layer.querySelector("image")!;
    expect([image.getAttribute("x"), image.getAttribute("y"), image.getAttribute("width"), image.getAttribute("height")]
      .map(Number)).toEqual([-10, 5.5, 20, 10]);
    expect(layer.querySelector("polygon")!.getAttribute("points")).toBe("-7.5,7.5 7.5,7.5 7.5,13.5 -7.5,13.5");
    expect(mark(root).getAttribute("aria-label")).toBe(
      "Logo 15.0 × 6.0 cm, 7.5 cm below the neck seam, centred on centre front. Inside the print area.");
    expect(document.activeElement).toBe(mark(root));
    expect([...store.assets.values()].map((asset) => asset.blob.size)).toEqual([6]);
  }, 15_000);

  it("edits by field and keyboard with one Undo step per burst, and keeps an invalid entry", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    type(root, "#logo-down", "abc");
    expect(q(root, "#logo-down-error").textContent).toBe("Enter a distance from -30 to 80 cm. Nothing was changed.");
    expect(value(root, "down")).toBe("abc");
    type(root, "#logo-down", "9");
    expect(value(root, "down")).toBe("9.0");
    mark(root).focus();
    key(mark(root), "ArrowRight");
    key(mark(root), "ArrowRight");
    key(mark(root), "ArrowDown", { shiftKey: true });
    key(mark(root), "+");
    expect([value(root, "across"), value(root, "down"), value(root, "width"), value(root, "height")])
      .toEqual(["1.0", "9.1", "15.5", "6.2"]);
    expect(document.activeElement).toBe(mark(root));
    press(root, "#undo-pattern");
    expect([value(root, "across"), value(root, "down"), value(root, "width")]).toEqual(["0.0", "9.0", "15.0"]);
    press(root, "#redo-pattern");
    expect(value(root, "width")).toBe("15.5");
    key(mark(root), "Delete");
    expect(root.querySelector("[data-logo-mark]")).toBeNull();
    press(root, "#undo-pattern");
    expect(root.querySelector("[data-logo-mark]")).not.toBeNull();
  }, 45_000);

  it("never moves or shrinks a logo that does not fit, and offers explicit fixes", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root, "40");
    type(root, "#logo-across", "1.2");
    type(root, "#logo-down", "0.9");
    expect(q(root, ".logo-verdict").textContent).toBe(
      "Too close to the neckband: keep 1 cm below the neck seam (short by 0.1 cm). It cannot fit here at any size. Move it first.");
    expect([value(root, "down"), value(root, "across"), value(root, "width")]).toEqual(["0.9", "1.2", "40.0"]);
    type(root, "#logo-down", "1");
    expect(root.querySelector(".logo-verdict")).toBeNull();
    type(root, "#logo-down", "-0.5");
    press(root, '[data-logo-action="move"]');
    expect(root.querySelector(".logo-verdict")).toBeNull();
    expect(Number(value(root, "down"))).toBeGreaterThanOrEqual(1);
  }, 25_000);

  it("keeps size and Down/Across when measurements change, in the same Undo step, and warns on Measure", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root, "50");
    press(root, "#journey-step-measure");
    await flush();
    expect(root.querySelector("#garment-host [data-logo-layer]")).not.toBeNull();
    type(root, "#input-chest", "84");
    expect(q(root, "#garment-host [data-logo-layer]").getAttribute("transform")).toBe("translate(0 7.2)");
    expect(root.querySelectorAll(".logo-verdict")).toHaveLength(1);
    expect(q(root, "#canvas-host .logo-verdict").textContent).toMatch(/^Too close to/);
    // One copy: the guidance list does not repeat it here.
    expect(q(root, "#guidance-host").textContent).not.toMatch(/Too close|logo-1/);
    press(root, "#journey-step-fit");
    expect([value(root, "width"), value(root, "down"), value(root, "across")]).toEqual(["50.0", "7.5", "0.0"]);
    press(root, "#undo-pattern");
    expect(q<HTMLInputElement>(root, "#input-chest").value).toBe("100");
  }, 30_000);
});

describe("logo outputs", () => {
  it("keeps sewing files available and sends a blocked placement back to its artwork", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root, "50");
    press(root, "#journey-next");
    press(root, "#journey-next");
    expect(q(root, "#infini-shell").getAttribute("data-stage")).toBe("output");
    expect(q<HTMLButtonElement>(root, "#export-pdf").disabled).toBe(false);
    expect(q<HTMLButtonElement>(root, "#export-surface-sheet").disabled).toBe(true);
    const action = q<HTMLButtonElement>(root, "[data-export-add-artwork]");
    expect(action.textContent).toBe("Show on the Tee");
    expect(action.parentElement!.textContent).toMatch(/Not ready: Too close to the armhole seam/);
    action.click();
    expect(q(root, "#infini-shell").getAttribute("data-stage")).toBe("fit");
    expect(q<HTMLDetailsElement>(root, "#style-artwork").open).toBe(true);
    expect(document.activeElement).toBe(mark(root));
  }, 60_000);

  it("offers the placement PDF, the original image and a Tech Pack with the same numbers", async () => {
    const names: string[] = [];
    const texts: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => { texts.push(blob); return "blob:test"; });
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) { names.push(this.download); });
    const readArtworkPixels = vi.fn(async (_blob: Blob, width = 4, height = 2) => ({
      width: 4, height: 2, data: new Uint8ClampedArray(4 * 2 * 4).fill(255), asked: [width, height],
    }));
    const root = mount({ artworkAssetStore: memoryStore(), readArtworkPixels });
    toStyle(root);
    await addLogo(root);
    press(root, "#journey-next");
    press(root, "#journey-next");
    const sheet = q<HTMLButtonElement>(root, "#export-surface-sheet");
    expect([sheet.textContent, sheet.disabled]).toEqual(["Placement PDF", false]);
    sheet.click();
    await vi.waitFor(() => expect(names).toContain("tee-placement.pdf"));
    // The whole file is drawn for 300 dpi at its 20 cm print size.
    expect(readArtworkPixels).toHaveBeenCalledWith(expect.anything(), 2363, 1182);
    const original = q<HTMLButtonElement>(root, "#logo-original-download");
    original.click();
    expect(names).toEqual(["tee-placement.pdf", "mark.svg"]);
    const before = texts.length;
    const status = q(root, "#persist-status").textContent;
    const unavailable = vi.spyOn(LogoController.prototype, "original").mockReturnValue(null);
    try {
      original.click();
      expect(texts).toHaveLength(before);
      expect(names).toEqual(["tee-placement.pdf", "mark.svg"]);
      expect(q(root, "#persist-status").textContent).toBe(status);
    } finally {
      unavailable.mockRestore();
    }
    original.click();
    press(root, "#export-techpack");
    expect(names).toEqual(["tee-placement.pdf", "mark.svg", "mark.svg", "tee-techpack.pdf"]);
    const read = (blob: Blob): Promise<string> => new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blob);
    });
    expect(await read(texts[before - 1]!)).toBe("<svg/>");
    expect(await read(texts[before]!)).toBe("<svg/>");
    const pdfs = (await Promise.all(texts.map(read))).filter((text) => text.startsWith("%PDF"));
    expect(pdfs[0]).toContain("Production placement reference");
    const pack = pdfs[pdfs.length - 1]!.replace(/\) Tj ET\nBT \/F1 [\d.]+ Tf [\d.]+ [\d.]+ Td \(/g, "");
    // PDF strings escape parentheses.
    expect(pack.replace(/\\([()])/g, "$1")).toContain("#1 Logo - Tee front. Printed size (visible mark) 15.0 x 6.0 cm. Down 7.5 cm from the neck seam at centre front");
    expect(pack).not.toContain("logo-1");
    expect(pack).toContain("centred on centre front");
  }, 25_000);

  it("says a placement PDF that failed after leaving Export where the person now is", async () => {
    let fail!: (reason: Error) => void;
    const pixels = new Promise<never>((_resolve, reject) => { fail = reject; });
    pixels.catch(() => undefined);
    const readArtworkPixels = vi.fn((): Promise<never> => pixels);
    const root = mount({ artworkAssetStore: memoryStore(), readArtworkPixels });
    toStyle(root);
    await addLogo(root);
    readArtworkPixels.mockClear();
    press(root, "#journey-next");
    press(root, "#journey-next");
    expect(q(root, "#infini-shell").dataset.stage).toBe("output");
    q<HTMLButtonElement>(root, "#export-surface-sheet").click();
    await vi.waitFor(() => expect(readArtworkPixels).toHaveBeenCalled());
    press(root, "#journey-step-fit");
    expect(q(root, "#infini-shell").dataset.stage).toBe("fit");
    fail(new Error("The image could not be read"));
    await vi.waitFor(() => expect(q(root, "#persist-status").textContent).toBe("No file was made. The image could not be read"));
    expect(q(root, "#infini-shell").dataset.stage).toBe("fit");
  }, 25_000);
});

it.each(["ready", "missing"] as const)("keeps a saved Tee copy while its artwork read settles: %s", async (result) => {
  const store = memoryStore();
  const draft = mount({ artworkAssetStore: store });
  toStyle(draft);
  await addLogo(draft);
  await save(draft);
  const [placement] = saved();
  expect(placement?.assetId).toBeTruthy();
  const stored = store.assets.get(placement!.assetId!)!;
  const asset = { ...stored, blob: new NodeBlob(["<svg/>"], { type: stored.mimeType }) as Blob };
  store.assets.set(asset.assetId, asset);
  unmountApp();
  draft.remove();

  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  vi.stubGlobal("Blob", NodeBlob);
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: "frozen-logo", factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage,
    artworkStore: store,
    idFactory: () => webcrypto.randomUUID(),
    now: () => "2026-12-30T12:00:00.000Z",
  });
  let release!: (value: StoredArtworkAsset | null) => void;
  const read = vi.fn((): Promise<StoredArtworkAsset | null> => new Promise((resolve) => { release = resolve; }));
  const pixels = vi.fn(async () => ({ width: 4, height: 2, data: new Uint8ClampedArray(32).fill(255) }));
  try {
    const design = workflow.snapshot.activeStyle.design;
    await workflow.saveActiveDesign({ ...design, surface: { "tee/Classic tee": { styleName: "Classic tee", placements: [placement!] } } });
    const root = mount({ projectWorkflow: workflow, artworkAssetStore: { ...store, get: read }, readArtworkPixels: pixels });
    toStyle(root);
    press(root, "#journey-next");
    press(root, "#journey-next");
    const panel = q<HTMLDetailsElement>(root, ".project-manager-details");
    panel.open = true;
    const freeze = () => q<HTMLButtonElement>(root, '[data-project-action="freeze-outputs"]');
    await vi.waitFor(() => {
      expect(read).toHaveBeenCalledWith(asset.assetId);
      expect(freeze().disabled).toBe(false);
    });
    freeze().click();
    expect(workflow.snapshot.exportManifests).toHaveLength(0);
    release(result === "ready" ? asset : null);
    await vi.waitFor(() => {
      expect(q(root, "#project-manager-status").textContent).toContain("Copy kept");
      expect(workflow.snapshot.exportManifests).toHaveLength(1);
    }, { timeout: 4_000 });

    const manifest = workflow.snapshot.exportManifests[0]!;
    const { artifact } = await workflow.readFrozenArtifact(manifest.manifestId, "whole-run-surface-sheet-svg");
    const pdf = await artifact.bytes.text();
    const sewing = await workflow.readFrozenArtifact(manifest.manifestId, "selected-size-svg");
    expect(await sewing.artifact.bytes.text()).toContain("<svg");
    if (result === "ready") {
      expect(pdf).toContain("/Subtype /Image");
      expect(pdf).toContain("Production placement reference");
      expect(pdf).toContain("% calibration");
      expect(pixels).toHaveBeenCalledOnce();
    } else {
      expect(pdf).toContain("Production placement reference: not ready");
      expect(pdf).toContain("Image missing");
      expect(pdf).not.toContain("/Subtype /Image");
      expect(pixels).not.toHaveBeenCalled();
    }
  } finally {
    release?.(null);
    unmountApp();
    workflow.close();
    vi.unstubAllGlobals();
  }
}, 40_000);

describe("older saved artwork", () => {
  const front = {
    id: "front-print", kind: "print", pieceRole: "front", widthCm: 18, heightCm: 9,
    transform: { dx: -14, dy: -20, scale: 1, rotationDeg: 0 }, zOrder: 0, sourceName: "mark.svg",
    assetId: "local-0123456789abcdef0123456789abcdef-svg", sourcePxWidth: 200, sourcePxHeight: 100,
  };
  const sleeve = {
    id: "arm-badge", kind: "patch", pieceRole: "sleeve", widthCm: 6, heightCm: 6,
    transform: { dx: 1, dy: -2, scale: 1.5, rotationDeg: 15 }, zOrder: 4, sourceName: "badge",
    assetId: "local-fedcba9876543210fedcba9876543210-svg",
  };
  const broken = { id: "odd", kind: "print", pieceRole: "front", widthCm: -3, heightCm: 2, extra: [1] };
  const store = (): ArtworkAssetStore => {
    const memory = memoryStore();
    for (const record of [front, sleeve]) {
      memory.assets.set(record.assetId, {
        assetId: record.assetId, name: "mark.svg", mimeType: "image/svg+xml", blob: new Blob(["<svg/>"], { type: "image/svg+xml" }),
      });
    }
    return memory;
  };

  it("opens, saves and reopens without rewriting any record", async () => {
    localStorage.setItem(SAVE_KEY, v8Save([front, sleeve, broken]));
    const root = mount({ artworkAssetStore: store() });
    toStyle(root);
    await flush();
    expect(q(root, ".logo-kept").textContent).toContain("arm-badge on sleeve: kept from an earlier version.");
    expect(q(root, ".logo-kept").textContent).toContain("odd:");
    expect(value(root, "width")).toBe("13.5");
    await save(root);
    expect(saved()).toEqual([front, sleeve, broken]);
  }, 15_000);

  it("rewrites only the edited front record, keeping its identity", async () => {
    localStorage.setItem(SAVE_KEY, v8Save([front, sleeve, broken]));
    const root = mount({ artworkAssetStore: store() });
    toStyle(root);
    await flush();
    const down = value(root, "down");
    type(root, "#logo-down", String(Number(down) + 1));
    await save(root);
    const [edited, other, third] = saved() as unknown as Record<string, unknown>[];
    expect(other).toEqual(sleeve);
    expect(third).toEqual(broken);
    expect(edited).toMatchObject({ id: "front-print", kind: "print", pieceRole: "front", zOrder: 0,
      sourceName: "mark.svg", assetId: front.assetId });
    expect(edited!.anchor).toMatchObject({ v: 1, landmark: "classic-tee.front.cf-neck-seam", markWidthCm: 13.5 });
  }, 15_000);
});

describe("arrival, refusal and names", () => {
  it("offers one Add logo at the top of Style, open, and only there", () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    const section = q<HTMLDetailsElement>(root, "#style-artwork");
    expect(q(root, "#studio-inspector").firstElementChild).toBe(section);
    expect([section.hidden, section.open]).toEqual([false, true]);
    expect([...root.querySelectorAll("button")].filter((button) => button.textContent === "Add logo")).toHaveLength(1);
    press(root, "#journey-step-measure");
    expect(q<HTMLDetailsElement>(root, "#style-artwork").hidden).toBe(true);
  });

  it("shows the drawing after Place, names the way back, and says the refusal once beside it", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    expect(root.dataset.narrowPane).toBe("pattern");
    expect(document.activeElement).toBe(mark(root));
    expect(q(root, "#narrow-workspace-toggle").textContent).toBe("Edit logo size and position");
    press(root, "#narrow-workspace-toggle");
    expect(q(root, "#narrow-workspace-toggle").textContent).toBe("Show logo on the Tee");
    expect(q<HTMLDetailsElement>(root, "#style-artwork").open).toBe(true);
    type(root, "#logo-down", "-0.5");
    expect(root.querySelectorAll(".logo-verdict")).toHaveLength(1);
    const reason = q(root, "#canvas-host .logo-verdict").textContent!;
    expect(reason).toMatch(/^Too close to the neckband/);
    // The strip adds why only one fix is offered; elsewhere the reason stands alone.
    const sentence = reason.replace(" It cannot fit here at any size. Move it first.", "");
    expect(sentence).not.toBe(reason);
    expect(q(root, "#style-artwork").textContent).not.toContain(sentence);
    expect(q(root, "#guidance-host").textContent).not.toContain(sentence);
    expect(q(root, ".logo-live").textContent).toContain(reason);
    // Check lists it under a plain name; the id this app made stays out.
    press(root, "#journey-next");
    expect(root.querySelector(".logo-verdict")).toBeNull();
    expect(q(root, "#guidance-host").textContent).toContain(`Logo: ${sentence}`);
    expect(root.textContent).not.toContain("logo-1");
  }, 25_000);

  it("puts the fixes beside the drawing and keeps focus on the logo after one", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    type(root, "#logo-down", "-0.5");
    q<HTMLButtonElement>(root, '#canvas-host .logo-problem [data-logo-action="move"]').click();
    expect(root.querySelector(".logo-verdict")).toBeNull();
    expect(document.activeElement).toBe(mark(root));
  }, 20_000);
});

describe("focus after logo actions", () => {
  it("moves to the Width field when the drawing is not displayed, and to a control after Remove and Undo", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    const focus = vi.spyOn(SVGElement.prototype, "focus").mockImplementation(() => undefined);
    await addLogo(root);
    expect(document.activeElement?.id).toBe("logo-width");
    type(root, "#logo-down", "-0.5");
    q<HTMLButtonElement>(root, '[data-logo-action="move"]').focus();
    press(root, '[data-logo-action="move"]');
    expect(document.activeElement?.id).toBe("logo-width");
    press(root, '[data-logo-action="remove"]');
    expect(document.activeElement?.id).toBe("logo-add");
    for (let i = 0; i < 20 && !q<HTMLButtonElement>(root, "#undo-pattern").disabled; i++) {
      q<HTMLElement>(root, "#undo-pattern").focus();
      press(root, "#undo-pattern");
    }
    expect(document.activeElement?.id).toBe("redo-pattern");
    focus.mockRestore();
  }, 50_000);

  it("moves to Undo when the last Redo leaves nothing to redo", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    const focus = vi.spyOn(SVGElement.prototype, "focus").mockImplementation(() => undefined);
    await addLogo(root);
    for (let i = 0; i < 20 && !q<HTMLButtonElement>(root, "#undo-pattern").disabled; i++) {
      q<HTMLElement>(root, "#undo-pattern").focus();
      press(root, "#undo-pattern");
    }
    expect(document.activeElement?.id).toBe("redo-pattern");
    expect(q<HTMLButtonElement>(root, "#redo-pattern").disabled).toBe(false);
    for (let i = 0; i < 20 && !q<HTMLButtonElement>(root, "#redo-pattern").disabled; i++) {
      q<HTMLElement>(root, "#redo-pattern").focus();
      press(root, "#redo-pattern");
    }
    expect(q<HTMLButtonElement>(root, "#redo-pattern").disabled).toBe(true);
    expect(q<HTMLButtonElement>(root, "#undo-pattern").disabled).toBe(false);
    expect(document.activeElement?.id).toBe("undo-pattern");
    focus.mockRestore();
  }, 30_000);

  it("keeps the logo itself focused where the drawing is displayed", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    expect(document.activeElement).toBe(mark(root));
  }, 15_000);
});

describe("print advice", () => {
  it("shows the height the typed width gives, and warns when a raster may print soft", async () => {
    const raster = async (blob: Blob): Promise<MeasuredArtwork> => ({
      drawable: blob, vector: false, warnings: [],
      ink: { x: 0, y: 0, w: 600, h: 240, unitsW: 600, unitsH: 240, method: "test" },
    });
    const root = mount({ artworkAssetStore: memoryStore(), measureArtwork: raster });
    toStyle(root);
    press(root, "#logo-add");
    await choose(root);
    type(root, "#logo-new-width", "25");
    expect(q(root, "#logo-new-height").textContent).toBe("Height 10.0 cm");
    press(root, "#logo-place");
    await flush();
    expect(q(root, ".logo-panel").textContent).toContain("61 pixels per inch at this size: may print soft. 150 or more is safer.");
    type(root, "#logo-width", "10");
    expect(q(root, ".logo-panel").textContent).not.toContain("may print soft");
  }, 20_000);
});

describe("older records that need a choice", () => {
  const asset = (n: string) => `local-${n.repeat(32)}-svg`;
  const record = (id: string, extra: object = {}) => ({
    id, kind: "print", pieceRole: "front", widthCm: 10, heightCm: 5,
    transform: { dx: -14, dy: -18, scale: 1, rotationDeg: 0 }, zOrder: 0, sourceName: `${id}.svg`, assetId: asset("a"), ...extra,
  });
  const tilted = record("tilted", { transform: { dx: -14, dy: -18, scale: 1, rotationDeg: 10 } });
  const gone = record("gone", { assetId: asset("b") });
  const odd = record("odd", { widthCm: -3 });
  const store = (): ArtworkAssetStore => {
    const memory = memoryStore();
    memory.assets.set(asset("a"), {
      assetId: asset("a"), name: "tilted.svg", mimeType: "image/svg+xml", blob: new Blob(["<svg/>"], { type: "image/svg+xml" }),
    });
    return memory;
  };

  it("levels, reports a missing image and removes only on request", async () => {
    localStorage.setItem(SAVE_KEY, v8Save([tilted, gone, odd]));
    const root = mount({ artworkAssetStore: store() });
    toStyle(root);
    await flush();
    const panel = (): string => q(root, ".logo-panel").textContent!;
    expect(panel()).toContain("Rotated 10° by an earlier version.");
    expect(root.querySelector("#logo-down")).toBeNull();
    press(root, '[data-logo-action="level"]');
    expect(value(root, "width")).toBe("7.5");
    type(root, "#logo-select", "1");
    expect(panel()).toContain("Image missing: choose it again.");
    expect(q(root, '[data-logo-mark="1"]').textContent).toContain("Image missing");
    press(root, '[data-logo-action="discard"]');
    await save(root);
    const [levelled, missing, third] = saved() as unknown as Record<string, unknown>[];
    expect(levelled!.transform).toMatchObject({ rotationDeg: 0 });
    expect(missing).toEqual(gone);
    expect(third).toBeUndefined();
  }, 25_000);

  it("treats a style or garment switch as no edit to the logo records", async () => {
    localStorage.setItem(SAVE_KEY, v8Save([tilted, gone]));
    const root = mount({ artworkAssetStore: store() });
    toStyle(root);
    await flush();
    const other = [...root.querySelectorAll<HTMLElement>("[data-style-target]")]
      .find((card) => card.dataset.styleTarget !== "Classic tee")!;
    other.click();
    q(root, '[data-style-target="Classic tee"]').click();
    press(root, "#journey-step-start");
    press(root, "#garment-polo");
    press(root, "#garment-tee");
    await save(root);
    expect(saved()).toEqual([tilted, gone]);
  }, 25_000);

  it("takes one dropped file, to add or to replace, and refuses several", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    const drop = async (...names: string[]): Promise<void> => {
      const event = new Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", {
        value: { files: names.map((name) => new File(["<svg/>"], name, { type: "image/svg+xml" })) },
      });
      q(root, "#style-artwork summary").dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      await flush();
    };
    await drop("one.svg", "two.svg");
    expect(q(root, "#logo-new-message").textContent).toBe("Choose one artwork file at a time.");
    await drop("one.svg");
    press(root, "#logo-place");
    await flush();
    expect(q(root, ".logo-name").textContent).toBe("one.svg");
    await drop("other.svg");
    press(root, "#logo-place");
    await flush();
    expect(q(root, ".logo-name").textContent).toBe("other.svg");
    expect(root.querySelectorAll("[data-logo-mark]")).toHaveLength(1);
  }, 20_000);

  it("says why a file was refused and places nothing", async () => {
    const refuse = vi.fn(async () => { throw new Error("SVG element <image> is not supported by the safe static-artwork importer."); });
    const root = mount({ artworkAssetStore: memoryStore(), inspectArtworkFile: refuse });
    toStyle(root);
    press(root, "#logo-add");
    await choose(root, "words.svg");
    expect(q(root, "#logo-new-message").textContent).toBe(
      "words.svg: This SVG links to or holds a separate picture or web page. Save it as a PNG and add that instead.");
    expect(root.querySelector("#logo-place, [data-logo-mark]")).toBeNull();
  }, 10_000);
});

describe("the problem strip where only one pane is shown", () => {
  /** The drawing is not displayed and the fields are, as on the fields pane. */
  const fieldsPane = (): void => {
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
      return (this.id === "canvas-host" || this.closest("#canvas-host") || this.closest("[hidden]")
        ? [] : [new DOMRect(0, 0, 1, 1)]) as unknown as DOMRectList;
    });
  };
  const spoken = (root: HTMLElement): (() => number) => {
    const observer = new MutationObserver(() => undefined);
    observer.observe(q(root, ".logo-live"), { childList: true });
    return () => observer.takeRecords().length;
  };
  const numbers = (root: HTMLElement): string[] => ["width", "down", "across"].map((id) => value(root, id));
  const open = async (): Promise<HTMLElement> => {
    fieldsPane();
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    return root;
  };
  const fix = (root: HTMLElement, action: string): void => press(root, `.logo-problem [data-logo-action="${action}"]`);

  it.each([
    ["Move it inside", "move", "down", "-1", ["15.0", "-1.0", "0.0"], ["15.0", "1.0", "0.0"]],
    ["Make it fit", "fit", "width", "55", ["55.0", "7.5", "0.0"], ["46.0", "7.5", "0.0"]],
  ])("%s on the fields acts once, says it once and is one Undo", async (_name, action, field, typed, before, after) => {
    const root = await open();
    type(root, `#logo-${field}`, typed);
    expect(numbers(root)).toEqual(before);
    const count = spoken(root);
    fix(root, action);
    expect(numbers(root)).toEqual(after);
    expect(count()).toBe(1);
    press(root, "#undo-pattern");
    expect(numbers(root)).toEqual(before);
  }, 25_000);

  it("keeps a focused field clear of the strip, follows its height, and lets go when the strip goes or the app unmounts", async () => {
    const observers: { callback: () => void; disconnected: boolean }[] = [];
    vi.stubGlobal("ResizeObserver", class {
      private readonly entry: { callback: () => void; disconnected: boolean };
      constructor(callback: () => void) { this.entry = { callback, disconnected: false }; observers.push(this.entry); }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void { this.entry.disconnected = true; }
    });
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    const root = await open();
    const fields = q(root, "#studio-inspector");
    expect(observers.length).toBeGreaterThan(0);
    type(root, "#logo-width", "55");
    const bar = q(root, ".logo-problem");
    expect(fields.lastElementChild).toBe(bar);
    let height = 40;
    Object.defineProperty(bar, "offsetHeight", { get: () => height });
    q(root, "#logo-down").focus();
    const notify = (): void => observers.filter((entry) => !entry.disconnected).forEach((entry) => entry.callback());
    notify();
    expect(fields.style.scrollPaddingBottom).toBe("48px");
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenLastCalledWith({ block: "nearest" });
    notify();
    expect(scroll).toHaveBeenCalledTimes(1);
    height = 60;
    notify();
    expect(fields.style.scrollPaddingBottom).toBe("68px");
    expect(scroll).toHaveBeenCalledTimes(2);
    type(root, "#logo-width", "15");
    expect(root.querySelector(".logo-problem")).toBeNull();
    expect(fields.style.scrollPaddingBottom).toBe("");
    unmountApp();
    expect(observers.every((entry) => entry.disconnected)).toBe(true);
  }, 20_000);

  it("does not scroll when the focus is inside the strip itself", async () => {
    vi.stubGlobal("ResizeObserver", class { constructor(public callback: () => void) { latest = callback; } observe(): void {} disconnect(): void {} });
    let latest: (() => void) | null = null;
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    const root = await open();
    type(root, "#logo-width", "55");
    const bar = q(root, ".logo-problem");
    Object.defineProperty(bar, "offsetHeight", { value: 30 });
    q<HTMLButtonElement>(bar, "button").focus();
    latest!();
    expect(q(root, "#studio-inspector").style.scrollPaddingBottom).toBe("38px");
    expect(scroll).not.toHaveBeenCalled();
  }, 20_000);

  it("shows the reason on the Measure fields when a measurement change causes it", async () => {
    const root = await open();
    type(root, "#logo-width", "45");
    press(root, "#journey-step-measure");
    expect(root.querySelector(".logo-problem")).toBeNull();
    const count = spoken(root);
    type(root, "#input-chest", "80");
    expect(root.querySelectorAll(".logo-problem")).toHaveLength(1);
    const strip = q(root, "#studio-inspector .logo-problem");
    expect(strip.closest("[hidden]")).toBeNull();
    expect(q(root, ".logo-verdict").textContent).toMatch(/^Too close to/);
    expect(count()).toBe(1);
    // The same change typed again is not said again.
    type(root, "#input-chest", "81");
    expect(count()).toBeLessThanOrEqual(1);
  }, 30_000);

  it("offers no fix that would do nothing, and says why", async () => {
    const root = await open();
    type(root, "#logo-down", "-0.5");
    expect(root.querySelector('.logo-problem [data-logo-action="fit"]')).toBeNull();
    expect(q(root, ".logo-problem").textContent).toContain("It cannot fit here at any size. Move it first.");
    expect(root.querySelector('.logo-problem [data-logo-action="move"]')).not.toBeNull();
    type(root, "#logo-down", "7.5");
    type(root, "#logo-width", "60");
    expect(root.querySelector('.logo-problem [data-logo-action="move"]')).toBeNull();
    expect(q(root, ".logo-problem").textContent).toContain("No nearby spot fits this size. Make it smaller.");
    expect(root.querySelector('.logo-problem [data-logo-action="fit"]')).not.toBeNull();
    type(root, "#logo-width", "15");
    type(root, "#logo-down", "-30");
    expect(root.querySelector(".logo-problem button")).toBeNull();
    expect(q(root, ".logo-problem").textContent).toContain("Neither fix works here. Change Down, Across or Width.");
  }, 25_000);

  it("runs each panel button once", async () => {
    const root = await open();
    const chooser = vi.spyOn(q<HTMLInputElement>(root, "#logo-file"), "click").mockImplementation(() => undefined);
    press(root, '[data-logo-action="replace"]');
    expect(chooser).toHaveBeenCalledTimes(1);
    const count = spoken(root);
    press(root, '[data-logo-action="remove"]');
    expect(count()).toBe(1);
    press(root, "#logo-add");
    expect(chooser).toHaveBeenCalledTimes(2);
    press(root, "#undo-pattern");
    expect(numbers(root)).toEqual(["15.0", "7.5", "0.0"]);
  }, 25_000);
});

describe("fresh Style entry", () => {
  const garmentShown = (root: HTMLElement): boolean => !q(root, "#garment-host").hidden && q(root, "#analysis-host").hidden;

  it("checks real SVG bytes before placing artwork and opens its controls on a narrow screen", async () => {
    vi.stubGlobal("innerWidth", 960);
    const store = memoryStore();
    const root = mount({ artworkAssetStore: store, inspectArtworkFile: undefined });
    toStyle(root);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect x="25" y="20" width="150" height="60"/></svg>';
    const file = new File([svg], "real-mark.svg", { type: "image/svg+xml" });
    const read = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    // jsdom has FileReader, but its File lacks the browser text() method.
    Object.defineProperty(file, "text", { value: () => read(file) });
    press(root, "#logo-add");
    const picker = q<HTMLInputElement>(root, "#logo-file");
    Object.defineProperty(picker, "files", { value: [file] });
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(root.querySelector("#logo-place")).not.toBeNull());
    press(root, "#logo-place");
    await vi.waitFor(() => expect(store.assets.size).toBe(1));
    expect(await read([...store.assets.values()][0]!.blob)).toBe(svg);
    const artwork = q<HTMLDetailsElement>(root, "#style-artwork");
    const scroll = vi.fn();
    Object.defineProperty(artwork, "scrollIntoView", { value: scroll });
    const toggle = q<HTMLButtonElement>(root, "#narrow-workspace-toggle");
    if (!toggle.textContent?.includes("Edit logo size and position")) toggle.click();
    expect(toggle.textContent).toContain("Edit logo size and position");
    toggle.click();
    expect(artwork.open).toBe(true);
    expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
  }, 60_000);

  it("opens on the garment with Add your logo and a 10 cm scale, and the prompt opens the file chooser", () => {
    const root = mount();
    toStyle(root);
    expect(garmentShown(root)).toBe(true);
    const prompt = q(root, "#garment-host [data-logo-prompt]");
    expect(prompt.getAttribute("role")).toBe("button");
    expect(prompt.closest("svg")?.getAttribute("role")).toBe("group");
    expect(prompt.getAttribute("aria-label")).toBe("Add your logo");
    expect(q(root, "#garment-host [data-logo-scale]").textContent).toBe("10 cm");
    const picker = q<HTMLInputElement>(root, "#logo-file");
    const opened = vi.spyOn(picker, "click").mockImplementation(() => undefined);
    prompt.dispatchEvent(new Event("click", { bubbles: true }));
    key(q(root, "#garment-host [data-logo-prompt]"), "Enter");
    key(q(root, "#garment-host [data-logo-prompt]"), " ");
    key(q(root, "#garment-host [data-logo-prompt]"), "a");
    expect(opened).toHaveBeenCalledTimes(3);
  });

  it("keeps the person's last view when Style is left and entered again", () => {
    const root = mount();
    toStyle(root);
    press(root, "#assembled-preview-toggle");
    expect(garmentShown(root)).toBe(false);
    press(root, "#journey-step-measure");
    press(root, "#journey-step-fit");
    expect(garmentShown(root)).toBe(false);
    press(root, "#assembled-preview-toggle");
    press(root, "#journey-step-measure");
    press(root, "#journey-step-fit");
    expect(garmentShown(root)).toBe(true);
  });

  it("keeps a Pattern choice made on Style for Style only: Measure shows the garment with the logo as before", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    press(root, "#assembled-preview-toggle");
    expect(garmentShown(root)).toBe(false);
    press(root, "#journey-step-measure");
    expect(garmentShown(root)).toBe(true);
    press(root, "#journey-step-fit");
    expect(garmentShown(root)).toBe(false);
  }, 25_000);

  it("opens the artwork panel when a file is chosen from the garment prompt", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    q<HTMLDetailsElement>(root, "#style-artwork").open = false;
    await choose(root);
    expect(q<HTMLDetailsElement>(root, "#style-artwork").open).toBe(true);
    expect(root.querySelector("#logo-new-width")).not.toBeNull();
  }, 15_000);

  it("replaces the prompt with the logo once one is placed, and reopens with that logo and no prompt", async () => {
    const store = memoryStore();
    const root = mount({ artworkAssetStore: store });
    toStyle(root);
    press(root, "#logo-add");
    const picker = q<HTMLInputElement>(root, "#logo-file");
    const file = new File(["<svg/>"], "mark.svg", { type: "image/svg+xml" });
    Object.defineProperty(picker, "files", { configurable: true, value: [file] });
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    await waitForMaker(() => expect(root.querySelector("#logo-new-width")).not.toBeNull());
    type(root, "#logo-new-width", "15");
    press(root, "#logo-place");
    await waitForMaker(() => expect(root.querySelectorAll("[data-logo-mark]")).toHaveLength(1));
    expect(root.querySelector("[data-logo-prompt], [data-logo-scale]")).toBeNull();
    expect(garmentShown(root)).toBe(true);
    press(root, "#save-pattern");
    await waitForMaker(() => expect(saved()).toHaveLength(1));
    expect([...store.assets.values()]).toEqual([expect.objectContaining({ blob: file })]);
    unmountApp();
    const reopened = mount({ artworkAssetStore: store });
    toStyle(reopened);
    await waitForMaker(() => expect(reopened.querySelectorAll("[data-logo-mark]")).toHaveLength(1));
    expect(garmentShown(reopened)).toBe(true);
    expect(reopened.querySelectorAll("[data-logo-mark]")).toHaveLength(1);
    expect(mark(reopened).closest("svg")?.getAttribute("role")).toBe("group");
    expect(reopened.querySelector("[data-logo-prompt]")).toBeNull();
  }, 30_000);
});

it("fits on-garment logo labels to the screen without changing placement", () => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 80 80");
  svg.innerHTML = '<g transform="translate(8 10)"><text class="logo-dim" x="7" y="5">10 cm</text></g>';
  const placement = svg.innerHTML;
  const label = svg.querySelector<SVGTextElement>("text")!;
  const fit = () => LogoController.prototype.sizeCanvasLabels(svg);
  const minimum = () => svg.style.getPropertyValue("--logo-label-min");
  label.remove();
  fit();
  expect(minimum()).toBe("");
  svg.querySelector("g")!.append(label);
  Object.defineProperty(label, "getScreenCTM", { value: undefined, configurable: true });
  fit();
  expect(minimum()).toBe("");
  const getScreenCTM = vi.fn((): { c: number; d: number } | null => null);
  Object.defineProperty(label, "getScreenCTM", { value: getScreenCTM });
  fit();
  expect(minimum()).toBe("");
  getScreenCTM.mockReturnValue({ c: 0, d: 0 });
  fit();
  expect(minimum()).toBe("");
  getScreenCTM.mockReturnValue({ c: 3, d: 4 });
  fit();
  expect(minimum()).toBe("2.402px");
  getScreenCTM.mockReturnValue({ c: 0, d: 0.5 });
  fit();
  expect(minimum()).toBe("24.02px");
  expect(svg.getAttribute("viewBox")).toBe("0 0 80 80");
  expect(svg.innerHTML).toBe(placement);
});

it("does not transfer a staged image to another saved project style using the same Tee cut", async () => {
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  const store = memoryStore();
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: "same-cut-upload", factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage, idFactory: () => webcrypto.randomUUID(), now: () => "2026-12-30T13:00:00.000Z",
  });
  try {
    const original = workflow.snapshot.activeStyle;
    await workflow.createStyle("Another classic Tee", original.design);
    const another = workflow.snapshot.activeStyle;
    expect(another.id).not.toBe(original.id);
    expect(another.design.workspace).toEqual(original.design.workspace);
    await workflow.switchStyle(original.id);
    const root = mount({ projectWorkflow: workflow, artworkAssetStore: store });
    toStyle(root);
    q(root, "[data-logo-prompt]").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await choose(root, "first-project-only.svg");
    expect(q(root, "#logo-place").textContent).toBe("Place on Tee");

    press(root, "#studio-nav-projects");
    const panel = q<HTMLDetailsElement>(root, ".project-manager-details");
    if (!panel.open) press(panel, ":scope > summary");
    const switcher = `[data-project-action="switch"][data-style-id="${another.id}"]`;
    await vi.waitFor(() => expect(q<HTMLButtonElement>(root, switcher)?.disabled).toBe(false));
    expect(root.querySelector("#logo-place")).not.toBeNull();
    press(root, switcher);
    await vi.waitFor(() => {
      expect(workflow.snapshot.activeStyle.id).toBe(another.id);
      expect(q(root, "#project-manager-status").textContent).toContain("Switched to Another classic Tee");
    });
    press(root, "#studio-nav-design");
    toStyle(root);
    expect(root.querySelector("#logo-place, [data-logo-mark]")).toBeNull();
    expect(store.assets.size).toBe(0);
    expect((await workflow.repository.readActiveProject())?.styles.every((style) => Object.keys(style.design.surface).length === 0)).toBe(true);
  } finally {
    unmountApp();
    workflow.close();
    vi.unstubAllGlobals();
  }
}, 40_000);

it("keeps a staged image available across width errors and a storage rejection", async () => {
  const store = memoryStore();
  const put = vi.spyOn(store, "put").mockRejectedValueOnce(new Error("Read-only device"));
  const root = mount({ artworkAssetStore: store });
  toStyle(root);
  press(root, "#logo-add");
  await choose(root, "retry.svg");

  for (const invalid of ["", "0", "61"]) {
    type(root, "#logo-new-width", invalid);
    press(root, "#logo-place");
    expect(q(root, "#logo-new-message").textContent).toContain("Nothing was placed.");
    expect(put).not.toHaveBeenCalled();
    expect(root.querySelector("[data-logo-mark]")).toBeNull();
  }
  type(root, "#logo-new-width", "15");
  press(root, "#logo-place");
  await vi.waitFor(() => expect(q(root, "#logo-new-message").textContent).toContain("The image could not be stored"));
  expect(store.assets.size).toBe(0);
  expect(mark(root)).toBeNull();

  press(root, "#logo-place");
  await vi.waitFor(() => expect(mark(root)).not.toBeNull());
  expect(store.assets.size).toBe(1);
  expect(put).toHaveBeenCalledTimes(2);
}, 25_000);

describe("logo panel entry and keyboard", () => {
  const enter = (root: HTMLElement, selector: string, text: string): void => {
    const input = q<HTMLInputElement>(root, selector);
    input.value = text;
    key(input, "Enter");
  };

  it("commits a typed number on Enter, reads a decimal comma, and clears a refusal when the shown number is typed again", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    enter(root, "#logo-across", "2,5");
    expect(value(root, "across")).toBe("2.5");
    const shown = value(root, "down");
    enter(root, "#logo-down", "");
    expect(q(root, "#logo-down-error").textContent).toBe("Enter a distance from -30 to 80 cm. Nothing was changed.");
    expect(q(root, "#logo-down").getAttribute("aria-invalid")).toBe("true");
    enter(root, "#logo-down", "abc");
    expect(value(root, "down")).toBe("abc");
    // Typing the number that is already in effect is not an edit, but it ends the refusal.
    enter(root, "#logo-down", shown);
    expect(root.querySelector("#logo-down-error")!.textContent).toBe("");
    expect(q(root, "#logo-down").hasAttribute("aria-invalid")).toBe(false);
    expect(value(root, "down")).toBe(shown);
  }, 20_000);

  it("places a staged file on Enter in the width field, and ignores other keys there", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    press(root, "#logo-add");
    await choose(root);
    type(root, "#logo-new-width", "12");
    key(q(root, "#logo-new-width"), "a");
    await flush();
    expect(root.querySelector("[data-logo-mark]")).toBeNull();
    key(q(root, "#logo-new-width"), "Enter");
    await flush();
    expect(value(root, "width")).toBe("12.0");
    key(q(root, "#logo-width"), "Tab");
    expect(value(root, "width")).toBe("12.0");
  }, 15_000);

  it("puts the shape back to free when Keep shape is cleared, for typed and keyboard sizes", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    const keep = q<HTMLInputElement>(root, "#logo-keep");
    keep.checked = false;
    keep.dispatchEvent(new Event("change", { bubbles: true }));
    const height = value(root, "height");
    type(root, "#logo-width", "20");
    expect([value(root, "width"), value(root, "height")]).toEqual(["20.0", height]);
    mark(root).focus();
    key(mark(root), "=");
    expect([value(root, "width"), value(root, "height")]).toEqual(["20.5", height]);
    type(root, "#logo-height", "3");
    expect([value(root, "width"), value(root, "height")]).toEqual(["20.5", "3.0"]);
    const again = q<HTMLInputElement>(root, "#logo-keep");
    again.checked = true;
    again.dispatchEvent(new Event("change", { bubbles: true }));
    type(root, "#logo-height", "6");
    expect(Number(value(root, "width"))).toBeCloseTo(20.5 * 2, 1);
  }, 25_000);

  it("moves and sizes from every key, leaves modified or unknown keys alone, and cannot shrink below 0.5 cm", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    mark(root).focus();
    const start = [value(root, "across"), value(root, "down"), value(root, "width")];
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      key(mark(root), "ArrowLeft", modifier);
      key(mark(root), "Delete", modifier);
    }
    key(mark(root), "x");
    key(mark(root), "Enter");
    expect([value(root, "across"), value(root, "down"), value(root, "width")]).toEqual(start);
    expect(root.querySelector("[data-logo-mark]")).not.toBeNull();
    key(mark(root), "ArrowLeft");
    key(mark(root), "ArrowUp", { shiftKey: true });
    key(mark(root), "_");
    const moved = [value(root, "across"), value(root, "down"), value(root, "width")];
    expect(moved).toEqual([(Number(start[0]) - 0.5).toFixed(1), (Number(start[1]) - 0.1).toFixed(1), (Number(start[2]) - 0.5).toFixed(1)]);
    key(mark(root), "-");
    expect(value(root, "width")).toBe("14.0");
    for (let i = 0; i < 28; i++) key(mark(root), "-");
    expect(value(root, "width")).toBe("0.5");
    key(mark(root), "Backspace");
    expect(root.querySelector("[data-logo-mark]")).toBeNull();
  }, 70_000);

  it("ends an artwork keyboard edit after a pause so Undo restores one burst at a time", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    await addLogo(root);
    const initial = value(root, "across");
    vi.useFakeTimers();
    try {
      key(mark(root), "ArrowRight");
      key(mark(root), "ArrowRight");
      const first = value(root, "across");
      expect(Number(first) - Number(initial)).toBeCloseTo(1);
      vi.advanceTimersByTime(801);
      key(mark(root), "ArrowRight");
      expect(Number(value(root, "across")) - Number(first)).toBeCloseTo(0.5);

      press(root, "#undo-pattern");
      expect(value(root, "across")).toBe(first);
      press(root, "#undo-pattern");
      expect(value(root, "across")).toBe(initial);
    } finally {
      vi.useRealTimers();
    }
  }, 60_000);

  it("leaves a legacy rotated logo to the Level button instead of moving it from the keyboard", async () => {
    const stored = memoryStore();
    stored.assets.set("local-" + "a".repeat(32) + "-svg", {
      assetId: "local-" + "a".repeat(32) + "-svg", name: "tilted.svg", mimeType: "image/svg+xml", blob: new Blob(["<svg/>"], { type: "image/svg+xml" }),
    });
    const tilted = {
      id: "tilted", kind: "print", pieceRole: "front", widthCm: 10, heightCm: 5,
      transform: { dx: -14, dy: -18, scale: 1, rotationDeg: 10 }, zOrder: 0, sourceName: "tilted.svg", assetId: "local-" + "a".repeat(32) + "-svg",
    };
    localStorage.setItem(SAVE_KEY, v8Save([tilted]));
    const root = mount({ artworkAssetStore: stored });
    toStyle(root);
    await flush();
    mark(root).focus();
    key(mark(root), "ArrowLeft");
    key(mark(root), "+");
    await save(root);
    expect(saved()).toEqual([tilted]);
    press(root, '[data-logo-action="level"]');
    mark(root).focus();
    const across = value(root, "across");
    key(mark(root), "ArrowLeft");
    expect(value(root, "across")).toBe((Number(across) - 0.5).toFixed(1));
  }, 20_000);

  it("returns focus to Add logo on Cancel, ignores a drop with no files, and refuses two dropped files", async () => {
    const root = mount({ artworkAssetStore: memoryStore() });
    toStyle(root);
    press(root, "#logo-add");
    await choose(root);
    expect(root.querySelector("#logo-place")).not.toBeNull();
    press(root, '[data-logo-action="cancel"]');
    expect(root.querySelector("#logo-place")).toBeNull();
    expect(document.activeElement).toBe(q(root, "#logo-add"));
    const drop = (files: File[] | undefined): void => {
      const event = new Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { value: files ? { files } : undefined });
      q(root, "#logo-add").dispatchEvent(event);
    };
    drop(undefined);
    drop([]);
    expect(root.querySelector("#logo-place")).toBeNull();
    expect(root.querySelector("#logo-new-message")).toBeNull();
    drop([new File(["a"], "a.svg", { type: "image/svg+xml" }), new File(["b"], "b.svg", { type: "image/svg+xml" })]);
    expect(q(root, "#logo-new-message").textContent).toBe("Choose one artwork file at a time.");
  }, 10_000);
});
