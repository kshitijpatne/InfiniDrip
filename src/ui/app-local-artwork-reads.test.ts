// @vitest-environment jsdom
// A person's own picture is read back from the local artwork store each time a file needs it: the drawing, the print
// sheet and the placement PDF. These follow that picture through a stored file that reads fine and one that does not.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitForMaker } from "../../test-support/maker-settled";
import { mountApp, unmountApp } from "./app";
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
