// @vitest-environment jsdom
// Artwork on every garment but the Tee is drawn as the artwork it is: the saved image at its printed size on the
// real piece, in the Surface preview and on the Pattern view, with a frame that turns dashed when the piece's real
// shape has no room for it at the seams or hem.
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

const catalog = (() => {
  const probe = document.createElement("div");
  document.body.append(probe);
  mountApp(probe);
  probe.querySelector<HTMLElement>("#welcome-skip")?.click();
  const ids = [...probe.querySelectorAll<HTMLElement>(".garment-card[id^='garment-']")].map((card) => card.id).filter((id) => id !== "garment-tee");
  unmountApp();
  probe.remove();
  return ids;
})();

function placeArtwork(id: string): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root);
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  q(root, `#${id}`).click();
  q(root, "#journey-step-fit").click();
  const library = q<HTMLDetailsElement>(root, "details.artwork-library");
  library.open = true;
  library.dispatchEvent(new Event("toggle", { bubbles: true }));
  q(root, `[data-artwork-stage-id="${record.assetId}"]`).click();
  const role = [...root.querySelectorAll<HTMLOptionElement>("#surface-piece-role-options option")][0]!.value;
  q<HTMLInputElement>(root, "#surface-new-role").value = role;
  q<HTMLInputElement>(root, "#surface-new-width").value = "3";
  q<HTMLInputElement>(root, "#surface-new-height").value = "3";
  q(root, "#surface-add").click();
  return root;
}

describe("artwork on the pieces of every garment but the Tee", () => {
  it("lists the eleven other garments", () => {
    expect(catalog.length).toBe(11);
  });

  it.each(catalog)("%s: the preview draws the image on its piece, and the Pattern view draws it on the drawing", async (id) => {
    const root = placeArtwork(id);
    await vi.waitFor(() => expect(root.querySelector("#surface-piece-preview [data-surface-piece-preview] [data-artwork-item]")).not.toBeNull());
    const item = q(root, "#surface-piece-preview [data-surface-piece-preview] [data-artwork-item]");
    expect(item.dataset.hasImage).toBe("true");
    const image = q<SVGImageElement>(root, "#surface-piece-preview [data-surface-piece-preview] image[data-artwork-asset]");
    expect(image.dataset.artworkAsset).toBe(record.assetId);
    expect(image.getAttribute("href")).toBe(record.image.localImageUrl);
    expect(image.getAttribute("width")).toBe("3");
    expect(image.getAttribute("height")).toBe("3");
    expect(root.querySelector("#surface-piece-preview [data-surface-piece-preview] [data-surface-piece] path")).not.toBeNull();

    q(root, "#view-pattern").click();
    await vi.waitFor(() => expect(root.querySelector("#analysis-host svg > [data-artwork-layer] image[data-artwork-asset]")).not.toBeNull());
    const layer = q(root, "#analysis-host svg > [data-artwork-layer]");
    expect(layer.getAttribute("pointer-events")).toBe("none");
    expect(layer.getAttribute("transform")).toMatch(/translate/);
  }, 35_000);

  it("marks the frame dashed when the piece's shape has no room for the artwork", async () => {
    const root = placeArtwork("garment-trouser");
    await vi.waitFor(() => expect(root.querySelector("#surface-piece-preview [data-surface-piece-preview] [data-artwork-item]")).not.toBeNull());
    // Push it far off its piece, using the placement's own offset field.
    const dy = q<HTMLInputElement>(root, 'input[data-surface-index="0"][data-surface-field="dy"]');
    dy.value = "400";
    dy.dispatchEvent(new Event("focusout", { bubbles: true }));
    await vi.waitFor(() => expect(q(root, "#surface-piece-preview [data-surface-piece-preview] [data-artwork-item]").dataset.clear).toBe("false"));
  }, 25_000);
});
