// @vitest-environment jsdom
// Export carries a Placement PDF for every garment but the Tee once a picture is placed on a piece: one page per
// piece with artwork, the picture embedded at true size, the offsets written out.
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

async function exportStageWithMark(): Promise<HTMLElement> {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root, { readArtworkPixels: pixels });
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  q(root, "#garment-woven-shirt").click();
  q(root, "#journey-step-fit").click();
  const library = q<HTMLDetailsElement>(root, "details.artwork-library");
  library.open = true;
  library.dispatchEvent(new Event("toggle", { bubbles: true }));
  q(root, `[data-artwork-stage-id="${record.assetId}"]`).click();
  q<HTMLInputElement>(root, "#surface-new-role").value = "front";
  q<HTMLInputElement>(root, "#surface-new-width").value = "5";
  q<HTMLInputElement>(root, "#surface-new-height").value = "5";
  q(root, "#surface-add").click();
  q(root, "#journey-next").click();
  q(root, "#journey-next").click();
  await vi.waitFor(() => expect(root.querySelector("#surface-placement-pdf")).not.toBeNull());
  return root;
}

describe("Placement PDF on the Export stage", () => {
  it("is offered beside the print sheet once a picture is placed, and not before", async () => {
    const bare = document.createElement("div");
    document.body.append(bare);
    mountApp(bare);
    bare.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(bare, "#garment-woven-shirt").click();
    q(bare, "#journey-step-fit").click();
    expect(bare.querySelector("#surface-placement-pdf")).toBeNull();
    unmountApp();
    const root = await exportStageWithMark();
    const button = q<HTMLButtonElement>(root, "#surface-placement-pdf");
    expect(button.textContent).toBe("Placement PDF");
    expect(button.disabled).toBe(false);
  }, 60_000);

  it("downloads a PDF with a page for the piece that carries the picture, embedded and measured", async () => {
    const files = new Map<string, string>();
    window.electronAPI = { saveFile: vi.fn(async (filename: string, content: string) => { files.set(filename, content); return { saved: true, filePath: `C:/test/${filename}` }; }) };
    const root = await exportStageWithMark();
    q(root, "#surface-placement-pdf").click();
    await vi.waitFor(() => expect(files.has("woven-shirt-artwork-placement.pdf")).toBe(true), { timeout: 5000 });
    const pdf = files.get("woven-shirt-artwork-placement.pdf")!;
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toMatch(/\(Artwork placement: [^)]+\)/);
    expect(pdf).toContain('Pattern piece "front"');
    expect(pdf).toContain("/Subtype /Image");
    expect(pdf).toContain("5.0 x 5.0 cm");
  }, 55_000);
});
