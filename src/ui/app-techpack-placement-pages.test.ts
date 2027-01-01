// @vitest-environment jsdom
// The all-sizes Tech Pack carries the artwork placement pages for every garment but the Tee: each size's own
// piece pages with the uploaded picture embedded, and nothing extra when no picture is placed.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { ARTWORK_CATALOG } from "../surface/artwork-library/catalog";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const record = ARTWORK_CATALOG[0]!;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  vi.stubGlobal("fetch", async () => new Response(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })));
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  delete window.electronAPI;
  document.body.innerHTML = "";
});

const pixels = async () => ({ width: 2, height: 2, data: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 128]) });

async function packWith(place: boolean): Promise<string> {
  const files = new Map<string, string>();
  window.electronAPI = { saveFile: vi.fn(async (filename: string, content: string) => { files.set(filename, content); return { saved: true, filePath: `C:/test/${filename}` }; }) };
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root, { readArtworkPixels: pixels });
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  q(root, "#garment-woven-shirt").click();
  q(root, "#journey-step-fit").click();
  if (place) {
    const library = q<HTMLDetailsElement>(root, "details.artwork-library");
    library.open = true;
    library.dispatchEvent(new Event("toggle", { bubbles: true }));
    q(root, `[data-artwork-stage-id="${record.assetId}"]`).click();
    q<HTMLInputElement>(root, "#surface-new-role").value = "front";
    q<HTMLInputElement>(root, "#surface-new-width").value = "5";
    q<HTMLInputElement>(root, "#surface-new-height").value = "5";
    q(root, "#surface-add").click();
  }
  q(root, "#journey-next").click();
  q(root, "#journey-next").click();
  await vi.waitFor(() => expect(q<HTMLButtonElement>(root, "#export-techpack").disabled).toBe(false), { timeout: 5000 });
  q(root, "#export-techpack").click();
  await vi.waitFor(() => expect(files.has("woven-shirt-techpack.pdf")).toBe(true), { timeout: 8000 });
  return files.get("woven-shirt-techpack.pdf")!;
}

describe("Tech Pack placement pages", () => {
  it("adds pages for each size with the picture embedded once when artwork is placed", async () => {
    const pdf = await packWith(true);
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toMatch(/Artwork placement/);
    expect(pdf).toContain("/Subtype /Image");
    expect((pdf.match(/\/Subtype \/Image/g) ?? []).length).toBe(2);
    expect(pdf).toContain("5.0 x 5.0 cm");
  }, 45_000);

  it("is unchanged when nothing is placed", async () => {
    const pdf = await packWith(false);
    expect(pdf).not.toContain("/Subtype /Image");
    expect(pdf).not.toMatch(/Artwork placement/);
  }, 30000);
});
