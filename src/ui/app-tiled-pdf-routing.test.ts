// @vitest-environment jsdom
// Which writer each tiled-PDF route uses, observed through the real export button.
import { afterEach, describe, expect, it, vi } from "vitest";

import { GARMENTS } from "../drafting";
import { blockPieces } from "../drafting/block";
import { SKIRT_CIRCLE_ENTRY_ID } from "../drafting/skirt";
import { exportPdf } from "../export";
import { mountApp, unmountApp } from "./app";

const click = (root: HTMLElement, id: string): void => root.querySelector<HTMLElement>(`#${id}`)!.click();

/** Choose a catalog card, walk to Export, download the tiled PDF and save the design. */
async function download(card: string, construction?: string): Promise<{ pdf: string; root: HTMLDivElement }> {
  const saveFile = vi.fn(async (filename: string, _content: string) => ({ saved: true, filePath: filename }));
  window.electronAPI = { saveFile };
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root);
  root.querySelector<HTMLElement>("#welcome-start")?.click();
  click(root, card);
  // A template card previews first; applying it is the explicit second step.
  if (card.startsWith("starter-")) click(root, "template-apply");
  if (construction) {
    const select = root.querySelector<HTMLSelectElement>("#tee-construction")!;
    select.value = construction;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }
  click(root, "save-pattern");
  click(root, "journey-step-fit");
  click(root, "journey-next");
  click(root, "journey-next");
  click(root, "export-pdf");
  await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1), { timeout: 10_000 });
  return { pdf: saveFile.mock.calls[0]![1], root };
}

const streams = (pdf: string): string[] =>
  [...pdf.matchAll(/>>\nstream\n([\s\S]*?)\nendstream/g)].map((match) => match[1]!);

afterEach(() => {
  unmountApp();
  document.body.replaceChildren();
  delete window.electronAPI;
  localStorage.clear();
});

describe("tiled PDF routing", () => {
  it.each([
    ["generic Tee", "garment-tee", undefined],
    ["generic Raglan Tee", "garment-tee", "raglan"],
    ["generic Fitted", "garment-fitted", undefined],
    ["generic Tank", "garment-tank", undefined],
    ["generic Polo", "garment-polo", undefined],
    ["generic Skirt", "garment-skirt", undefined],
    ["generic Crewneck", "garment-crewneck", undefined],
    ["custom-measurement Tee", "starter-tee-classic-custom-v1", undefined],
  ])("prints every tile and every cut point of the %s on the paper", async (_name, card, construction) => {
    const { pdf } = await download(card, construction);
    const [, width, height] = pdf.match(/\/MediaBox \[0 0 (\d+) (\d+)\]/)!.map(Number);
    const tiles = streams(pdf).filter((stream) => stream.includes(" re W n"));
    expect(tiles.length).toBeGreaterThan(0);
    const printed: boolean[] = [];
    for (const tile of tiles) {
      const [x, y, w, h] = tile.match(/([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re W n/)!.slice(1).map(Number);
      // The tile window is on the paper, so its pattern, crosses and tile number print.
      expect(x! >= 0 && y! >= 0 && x! + w! <= width! && y! + h! <= height!).toBe(true);
      const cut = tile.split("0 0 0 RG 0.5 w\n")[1]!.split("\n0.5 0.5 0.5 RG")[0]!;
      [...cut.matchAll(/(-?[\d.]+) (-?[\d.]+) [ml]\b/g)].forEach((point, index) => {
        const px = Number(point[1]), py = Number(point[2]);
        printed[index] ||= px >= x! - 0.01 && px <= x! + w! + 0.01 && py >= y! - 0.01 && py <= y! + h! + 0.01;
      });
    }
    expect(printed.length).toBeGreaterThan(0);
    expect(printed.filter((inside) => !inside)).toEqual([]);
  }, 20_000);

  it.each([
    ["older Tee starter", "starter-tee-classic-digital-v1", true],
    ["older Tank starter", "starter-tank-classic-scoop-digital-v1", true],
    ["generic Jeans", "garment-jeans", true],
    ["newer Polo starter", "starter-polo-classic-two-button-digital-v1", false],
    ["generic Trouser", "garment-trouser", false],
  ])("uses the home-print writer only where it is opted in: %s", async (_name, card, homePrint) => {
    const { pdf } = await download(card);
    expect(pdf.includes("(Pattern tile map)")).toBe(homePrint);
  }, 25_000);

  it("gives a newer starter exactly the upstream writer's file", async () => {
    const { pdf } = await download(`starter-${SKIRT_CIRCLE_ENTRY_ID}`);
    const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    const skirt = GARMENTS.find((candidate) => candidate.name === "skirt")!;
    expect(pdf).toBe(exportPdf(blockPieces(skirt.draft(saved.measurements, saved.garmentOptions.skirt)),
      skirt.allowances!, undefined, 1, true, "inline", { labelAllPieces: true }));
  }, 15_000);
});
