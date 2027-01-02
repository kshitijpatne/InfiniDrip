// @vitest-environment jsdom
// A person's own picture is read back from the local artwork store each time a file needs it: the drawing, the print
// sheet and the placement PDF. These follow that picture through a stored file that reads fine and one that does not.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitForMaker } from "../../test-support/maker-settled";
import { mountApp, unmountApp } from "./app";
import * as techPack from "../export/techpack";
import { STANDARD_M, WOVEN_SHIRT } from "../drafting";
import { DEFAULT_FABRIC } from "../render";
import { DEFAULT_WORKSPACE, defaultStretchFabricForGarment, saveToStorage } from "./persist";
import { surfaceAdd, surfaceKey } from "../surface/store";
import type { ArtworkAssetStore, StoredArtworkAsset } from "../surface/artwork-store";
import type { InspectedArtworkFile } from "../surface/artwork-file";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const goodPixels = async () => ({ width: 2, height: 2, data: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 128]) });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  delete window.electronAPI;
  document.body.innerHTML = "";
});

function memoryStore(): { store: ArtworkAssetStore; records: Map<string, StoredArtworkAsset> } {
  const records = new Map<string, StoredArtworkAsset>();
  return {
    records,
    store: {
      put: async (asset) => { records.set(asset.assetId, asset); },
      get: async (assetId) => records.get(assetId) ?? null,
      remove: async (assetId) => { records.delete(assetId); },
    },
  };
}

function savedFiles(): Map<string, string> {
  const files = new Map<string, string>();
  window.electronAPI = { saveFile: vi.fn(async (filename: string, content: string) => { files.set(filename, content); return { saved: true, filePath: `C:/test/${filename}` }; }) };
  return files;
}

/** A woven shirt with one of the person's own pictures placed on the front, at the Export stage. */
async function shirtWithOwnPicture(readArtworkPixels: () => Promise<{ width: number; height: number; data: Uint8Array }>, assets = memoryStore(), stopAtFit = false) {
  const inspect = async (file: File): Promise<InspectedArtworkFile> => ({
    name: file.name, mimeType: "image/png", blob: new Blob(["own picture bytes"], { type: "image/png" }), widthPx: 800, heightPx: 600,
  });
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root, { artworkAssetStore: assets.store, inspectArtworkFile: inspect, readArtworkPixels });
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  q(root, "#garment-woven-shirt").click();
  q(root, "#journey-step-fit").click();
  q<HTMLInputElement>(root, "#surface-new-id").value = "chest-print";
  q<HTMLInputElement>(root, "#surface-new-role").value = "front";
  q<HTMLInputElement>(root, "#surface-new-width").value = "5";
  q<HTMLInputElement>(root, "#surface-new-height").value = "5";
  const input = q<HTMLInputElement>(root, "#surface-new-file");
  Object.defineProperty(input, "files", { configurable: true, value: { 0: new File(["picture"], "mine.png", { type: "image/png" }), length: 1, item: () => null } });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await waitForMaker(() => expect(q(root, "#surface-new-file-status").textContent).toContain("Ready: mine.png"));
  q(root, "#surface-add").click();
  await waitForMaker(() => expect(assets.records.size).toBe(1));
  if (stopAtFit) return { root, assets };
  q(root, "#journey-next").click();
  q(root, "#journey-next").click();
  await waitForMaker(() => expect(root.querySelector("#surface-placement-pdf")).not.toBeNull());
  return { root, assets };
}

describe("a person's own picture on the Export stage", () => {
  it("is drawn from an address made from the stored file, and carried into the print sheet at its true size", async () => {
    const files = savedFiles();
    const create = vi.fn(() => "blob:own-picture");
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = vi.fn();
    });
    const { root } = await shirtWithOwnPicture(goodPixels);
    await waitForMaker(() => expect(root.querySelector('image[data-artwork-asset][href="blob:own-picture"]')).not.toBeNull());
    expect(create).toHaveBeenCalled();
    q(root, "#export-surface-sheet").click();
    await waitForMaker(() => expect(files.has("woven-shirt-surface-sheet.svg")).toBe(true));
    const sheet = files.get("woven-shirt-surface-sheet.svg")!;
    expect(sheet).toContain("<image");
    expect(sheet).toContain("data:image/png;base64,");
  }, 60_000);

  it("still makes the placement PDF, without that picture, when its file cannot be read back", async () => {
    const files = savedFiles();
    const { root } = await shirtWithOwnPicture(async () => { throw new Error("The stored picture is damaged."); });
    q(root, "#surface-placement-pdf").click();
    await waitForMaker(() => expect(files.has("woven-shirt-artwork-placement.pdf")).toBe(true));
    const pdf = files.get("woven-shirt-artwork-placement.pdf")!;
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain('Pattern piece "front"');
    expect(pdf).not.toContain("/Subtype /Image");
  }, 60_000);

  it("still makes the print sheet, without that picture, when the stored file has no readable bytes", async () => {
    const files = savedFiles();
    const { root, assets } = await shirtWithOwnPicture(goodPixels);
    assets.records.forEach((asset, id) => assets.records.set(id, { ...asset, blob: undefined as unknown as Blob }));
    q(root, "#export-surface-sheet").click();
    await waitForMaker(() => expect(files.has("woven-shirt-surface-sheet.svg")).toBe(true));
    const sheet = files.get("woven-shirt-surface-sheet.svg")!;
    expect(sheet).not.toContain("<image");
  }, 60_000);

  it("is read back from the store and drawn when the design is opened again in a later session", async () => {
    const create = vi.fn(() => "blob:own-picture");
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = vi.fn();
    });
    const { root, assets } = await shirtWithOwnPicture(goodPixels, undefined, true);
    q(root, "#save-pattern").click();
    const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!).surface as Record<string, { placements: { assetId: string }[] }>;
    expect(Object.values(saved)[0]!.placements[0]!.assetId).toMatch(/^local-/);
    unmountApp();
    create.mockClear();
    const later = document.createElement("div");
    document.body.append(later);
    mountApp(later, { artworkAssetStore: assets.store, readArtworkPixels: goodPixels });
    await waitForMaker(() => expect(create).toHaveBeenCalled());
    q(later, "#journey-step-fit").click();
    await waitForMaker(() => expect(later.querySelector('image[data-artwork-asset][href="blob:own-picture"]')).not.toBeNull());
    expect(q(later, "[data-surface-asset-status]").textContent).toContain("mine.png");
  }, 60_000);
});

it("recovers the Export reader after a reading fault and tolerates its optional host disappearing", async () => {
  const files = savedFiles();
  const { root } = await shirtWithOwnPicture(goodPixels);
  const details = q<HTMLDetailsElement>(root, "#export-reader");
  details.open = true;
  const reader = () => q(root, "#export-reader-body");
  expect(reader().querySelector("[data-export-reader-section=artwork]")?.textContent).toContain("mine.png");
  const read = vi.spyOn(techPack, "techPackReading");
  try {
    read.mockImplementationOnce(() => { throw new Error("The measurement table is currently unavailable."); });
    q(root, "#view-body").click();
    expect(reader().textContent).toBe("The tech pack cannot be read until the pattern passes Check. Fix the values that fail, then come back.");
    expect(reader().querySelector("table")).toBeNull();
    expect(q(root, "#analysis-host svg")).not.toBeNull();
    expect(files.size).toBe(0);
    details.remove();
    q(root, "#view-pattern").click();
    expect(q(root, "#analysis-host svg")).not.toBeNull();
    expect(root.querySelector("[data-render-failed]")).toBeNull();
    q(root, "#export-host").append(details);
    q(root, "#view-body").click();
    expect(reader().querySelector("[data-export-reader-section=measurements] table")).not.toBeNull();
    expect(details.open).toBe(true);
    expect(reader().textContent).toContain("mine.png");
    expect(files.size).toBe(0);
  } finally {
    read.mockRestore();
  }
}, 90_000);

it("previews a saved image even when its pattern no longer contains the assigned role", async () => {
  const assets = memoryStore();
  const assetId = "local-3e4a74dc037744028c9a0bb9264795b4-png";
  const blob = new Blob(["saved picture"], { type: "image/png" });
  await assets.store.put({ assetId, name: "mine.png", mimeType: "image/png", blob });
  const create = vi.fn(() => "blob:removed-pocket-picture");
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  const targetStyle = WOVEN_SHIRT.styles[0]!.name;
  const surface = surfaceAdd({}, surfaceKey("woven-shirt", targetStyle), targetStyle, {
    id: "old-pocket-mark", kind: "print", pieceRole: "removed-pocket", widthCm: 4, heightCm: 4, assetId,
    sourceName: "mine.png", zOrder: 0, transform: { dx: 0, dy: 0, scale: 1, rotationDeg: 0 },
  });
  expect(saveToStorage(STANDARD_M, DEFAULT_FABRIC, {}, { ...DEFAULT_WORKSPACE, garment: "woven-shirt", targetStyle,
    stretchFabric: defaultStretchFabricForGarment("woven-shirt") }, undefined, surface)).toBe(true);
  const root = document.body.appendChild(document.createElement("div"));
  const open = (): void => {
    mountApp(root, { artworkAssetStore: assets.store, readArtworkPixels: goodPixels });
    root.querySelector<HTMLButtonElement>("#welcome-skip")?.click();
    q(root, "#journey-step-fit").click();
  };
  let release!: (asset: StoredArtworkAsset) => void;
  const held = new Promise<StoredArtworkAsset>((resolve) => { release = resolve; });
  const get = vi.spyOn(assets.store, "get").mockReturnValueOnce(held);
  open();
  expect(get).toHaveBeenCalledWith(assetId);
  const obsolete = q<HTMLImageElement>(root, "[data-surface-asset-preview]");
  q(root, "button[data-surface-remove-index]").click();
  release(assets.records.get(assetId)!);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(create).not.toHaveBeenCalled();
  expect(obsolete.getAttribute("src")).toBeNull();
  expect(root.querySelector("[data-surface-asset-preview]")).toBeNull();
  unmountApp();

  let finishOldMount!: (asset: StoredArtworkAsset) => void;
  get.mockReturnValueOnce(new Promise((resolve) => { finishOldMount = resolve; }));
  open();
  const oldMountPreview = q<HTMLImageElement>(root, "[data-surface-asset-preview]");
  unmountApp();
  finishOldMount(assets.records.get(assetId)!);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(create).not.toHaveBeenCalled();
  expect(oldMountPreview.getAttribute("src")).toBeNull();
  open();
  await waitForMaker(() => expect(q(root, "[data-surface-asset-status]").textContent).toContain("mine.png"));
  expect(q<HTMLImageElement>(root, "[data-surface-asset-preview]").getAttribute("src")).toBe("blob:removed-pocket-picture");
  expect(root.querySelector("#analysis-host [data-artwork-item]")).toBeNull();
  expect(create.mock.calls).toEqual([[blob]]);
  unmountApp();
  expect(revoke.mock.calls).toEqual([["blob:removed-pocket-picture"]]);
  get.mockRestore();
}, 100_000);
