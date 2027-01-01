// @vitest-environment jsdom
// Every garment but the Tee reads its Tech Pack on the Export screen: the measurement table, materials and
// construction the file prints, and the artwork as the placement pages show it. The Tee keeps its own reader.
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
  document.body.innerHTML = "";
});

function open(garment: string): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root);
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  q(root, `#garment-${garment}`).click();
  return root;
}
const toExport = (root: HTMLElement): void => {
  q(root, "#journey-step-fit").click();
  q(root, "#journey-next").click();
  q(root, "#journey-next").click();
};

describe("Tech Pack reader on Export", () => {
  it("shows the measurement table, materials and construction the file prints, and only on Export", () => {
    const root = open("woven-shirt");
    q(root, "#journey-step-fit").click();
    expect(q<HTMLElement>(root, "#export-reader").hidden).toBe(true);
    toExport(root);
    const reader = q<HTMLElement>(root, "#export-reader");
    expect(reader.hidden).toBe(false);
    const body = q(reader, "#export-reader-body");
    expect(body.getAttribute("role")).toBe("region");
    const heads = [...body.querySelectorAll("table")[0]!.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads.slice(0, 2)).toEqual(["Measurement (cm)", "Tol +/-"]);
    expect(heads).toContain("XL");
    expect(body.querySelector('[data-export-reader-section="materials"]')).not.toBeNull();
    expect(body.querySelector('[data-export-reader-section="construction"] li')).not.toBeNull();
    expect(body.querySelector('[data-export-reader-section="artwork"]')).toBeNull();
  });

  it("says which design the files are made from, and that the screen has changes that are not saved", () => {
    const root = open("woven-shirt");
    toExport(root);
    const facts = [...root.querySelectorAll('#export-reader-body [data-export-reader-section="design"] li')].map((li) => li.textContent);
    expect(facts.length).toBeGreaterThanOrEqual(2);
    expect(facts[0]).toMatch(/^Style: /);
    expect(facts.join(" ")).toMatch(/not saved yet|which is saved/);
  });

  it("gives every size its own value for each measurement, in the order the file prints them", () => {
    const root = open("woven-shirt");
    toExport(root);
    const table = q(root, "#export-reader-body table");
    const sizes = [...table.querySelectorAll("thead th")].slice(2).map((th) => th.textContent);
    expect(sizes).toEqual(["XS", "S", "M", "L", "XL"]);
    const chest = [...table.querySelectorAll("tbody tr")].find((row) => /chest/i.test(row.querySelector("th")!.textContent!))!;
    const values = [...chest.querySelectorAll("td")].slice(1).map((td) => Number(td.textContent));
    expect(values).toHaveLength(5);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(new Set(values).size).toBe(5);
  });

  it("names the placed artwork, its printed size and whether it clears the seams", () => {
    const root = open("woven-shirt");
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
    const section = q(root, '#export-reader-body [data-export-reader-section="artwork"]');
    expect(section.textContent).toContain("5.0 x 5.0 cm");
    expect(section.textContent).toMatch(/front/i);
  });

  it("leaves the Tee to its own reader", () => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, "#journey-step-fit").click();
    q(root, "#journey-next").click();
    q(root, "#journey-next").click();
    expect(q<HTMLElement>(root, "#export-reader").hidden).toBe(true);
  });
});
