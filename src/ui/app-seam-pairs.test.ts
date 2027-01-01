// @vitest-environment jsdom
// Seam pairs on the shared drafting surface: numbered, colour-matched, listed with both lengths, and a plain seam
// that stops matching is repaired by one compensating corner move that Undo takes back in a single step.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { openPatternEdit } from "./pattern-edit.test-support";

const roots: HTMLElement[] = [];
const seams = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("[data-seam-legend] li[data-seam]")];
const differing = (root: ParentNode): HTMLElement[] => seams(root).filter((row) => row.dataset.seamState === "differs");

async function openTee(piece: string): Promise<HTMLElement> {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root);
  roots.push(root);
  root.querySelector<HTMLElement>("#garment-tee")?.click();
  openPatternEdit(root, piece);
  await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
  return root;
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  roots.splice(0).forEach((root) => root.remove());
});

describe("seam pairs on the drafting surface", () => {
  it("numbers each seam of the selected piece, with a matching colour mark on the drawing and a legend row", async () => {
    const root = await openTee("front");
    const rows = seams(root);
    expect(rows.length).toBeGreaterThan(1);
    const numbers = rows.map((row) => row.dataset.seam!);
    expect(new Set(numbers).size).toBe(numbers.length);
    for (const row of rows) {
      expect(row.querySelector(".seam-badge")!.textContent).toBe(row.dataset.seam);
      expect(row.style.getPropertyValue("--seam")).toMatch(/^var\(--seam-[1-6]\)$/);
      // Every seam has a mark on each of its sides, in the same colour slot as its legend row.
      const badges = root.querySelectorAll(`#analysis-host svg [data-seam-badge="${row.dataset.seam}"]`);
      expect(badges.length).toBeGreaterThanOrEqual(2);
      expect((badges[0] as SVGElement).getAttribute("style")).toContain(row.style.getPropertyValue("--seam"));
    }
    // The marks are screen overlays only: they do not count as pattern pieces.
    expect(root.querySelectorAll("#analysis-host svg > g[data-seam-marks]").length).toBeGreaterThan(0);
    expect(root.querySelector("[data-seam-count]")).not.toBeNull();
  }, 20_000);

  it("lays a curved edge flat in one undoable step and keeps the piece's corners", async () => {
    const root = await openTee("front");
    const outline = (): string => root.querySelector("#analysis-host svg g.pattern-block-control[aria-pressed='true'] > path:not([stroke-dasharray])")!.getAttribute("d")!;
    const cornersBefore = root.querySelectorAll('[data-direct-handle][aria-label^="Move the corner"]').length;
    const button = [...root.querySelectorAll<HTMLButtonElement>("button[data-straighten-edge]")].find((candidate) => !candidate.disabled)!;
    expect(button.getAttribute("aria-label")).toMatch(/^Straighten the .+ edge$/);
    const before = outline();
    button.click();
    expect(root.querySelector("[data-editor-feedback]")!.textContent).toContain("Straightened");
    expect(outline()).not.toBe(before);
    expect(root.querySelectorAll('[data-direct-handle][aria-label^="Move the corner"]').length).toBe(cornersBefore);
    expect(root.querySelector<HTMLButtonElement>(`button[data-straighten-edge="${button.dataset.straightenEdge}"]`)!.disabled).toBe(true);
    root.querySelector<HTMLButtonElement>("#editor-undo")!.click();
    expect(outline()).toBe(before);
  }, 20_000);

  it("repairs a seam that stopped matching with one corner move, and Undo takes it back in one step", async () => {
    const root = await openTee("front");
    expect(differing(root)).toHaveLength(0);
    // Lengthen the front by moving corners until a seam differs; the edit itself is one ordinary move each.
    const inputs = [...root.querySelectorAll<HTMLInputElement>('input[data-editor-coordinate][data-editor-axis="y"][data-editor-handle-id*="/junction/"]')];
    let moved = 0;
    for (const input of inputs) {
      const fresh = root.querySelector<HTMLInputElement>(`input[data-editor-handle-id="${input.dataset.editorHandleId}"][data-editor-axis="y"]`)!;
      fresh.value = String(Number(fresh.value) + 0.8);
      fresh.dispatchEvent(new Event("change", { bubbles: true }));
      moved++;
      if (differing(root).length > 0) break;
    }
    expect(differing(root).length).toBeGreaterThan(0);
    const row = differing(root)[0]!;
    const number = row.dataset.seam!;
    const match = row.querySelector<HTMLButtonElement>("button[data-seam-match]")!;
    expect(match.getAttribute("aria-label")).toContain(`seam ${number}`);
    expect(match.disabled).toBe(false);

    const differingBefore = differing(root).length;
    match.click();
    expect(root.querySelector('[data-editor-feedback]')!.textContent).toContain(`seam ${number} matches`);
    expect(seams(root).find((candidate) => candidate.dataset.seam === number)!.dataset.seamState).toBe("matched");

    // One history step: a single Undo returns the seam to differing, and the earlier moves remain.
    root.querySelector<HTMLButtonElement>("#editor-undo")!.click();
    expect(seams(root).find((candidate) => candidate.dataset.seam === number)!.dataset.seamState).toBe("differs");
    expect(differing(root)).toHaveLength(differingBefore);
    expect(moved).toBeGreaterThan(0);
  }, 25_000);
});
