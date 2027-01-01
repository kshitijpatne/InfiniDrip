// @vitest-environment jsdom
// Shape changes on the shared edit panel: bend an edge, cut a dart, close it. Each is one undoable step, the seam it
// shortens is reported (and repairable), and a change the geometry cannot take is refused with its reason.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { openPatternEdit } from "./pattern-edit.test-support";

const roots: HTMLElement[] = [];
const outline = (root: ParentNode): string =>
  root.querySelector("#analysis-host svg g.pattern-block-control[aria-pressed='true'] > path:not([stroke-dasharray])")!.getAttribute("d")!;
const differing = (root: ParentNode): number => root.querySelectorAll('[data-seam-legend] li[data-seam-state="differs"]').length;
const undo = (root: ParentNode): void => root.querySelector<HTMLButtonElement>("#editor-undo")!.click();
const feedback = (root: ParentNode): string => root.querySelector("[data-editor-feedback]")!.textContent ?? "";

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

describe("edge shapes and darts on the edit panel", () => {
  it("cuts a dart, reports the seam it shortens, and Undo and Close dart both restore the piece", async () => {
    const root = await openTee("front");
    const before = outline(root);
    expect(differing(root)).toBe(0);
    expect(root.querySelector("[data-topology-panel]")).not.toBeNull();

    root.querySelector<HTMLButtonElement>("#dart-add")!.click();
    expect(feedback(root)).toMatch(/^Dart cut into the/);
    expect(outline(root)).not.toBe(before);
    expect(differing(root)).toBeGreaterThan(0);
    expect(root.querySelectorAll("[data-remove-dart]")).toHaveLength(1);

    undo(root);
    expect(outline(root)).toBe(before);
    expect(root.querySelectorAll("[data-remove-dart]")).toHaveLength(0);

    root.querySelector<HTMLButtonElement>("#editor-redo")!.click();
    expect(root.querySelectorAll("[data-remove-dart]")).toHaveLength(1);
    root.querySelector<HTMLButtonElement>("[data-remove-dart]")!.click();
    expect(feedback(root)).toBe("Dart closed.");
    expect(outline(root)).toBe(before);
    expect(differing(root)).toBe(0);
  });

  it("refuses a dart that does not fit, naming the reason, and changes nothing", async () => {
    const root = await openTee("front");
    const before = outline(root);
    root.querySelector<HTMLInputElement>("#dart-width")!.value = "500";
    root.querySelector<HTMLButtonElement>("#dart-add")!.click();
    expect(feedback(root)).toMatch(/500\.0 cm dart does not fit/);
    expect(outline(root)).toBe(before);
    expect(root.querySelectorAll("[data-remove-dart]")).toHaveLength(0);
  });

  it("bends a straight edge into a real curve and lays it flat again", async () => {
    const root = await openTee("front");
    const before = outline(root);
    const bend = [...root.querySelectorAll<HTMLButtonElement>('button[data-edge-kind][data-to="curve"]')].find((button) => !button.disabled)!;
    const edge = bend.dataset.edgeKind!;
    bend.click();
    expect(feedback(root)).toContain("curved");
    expect(outline(root)).not.toBe(before);
    const flat = root.querySelector<HTMLButtonElement>(`button[data-edge-kind="${edge}"][data-to="line"]`)!;
    flat.click();
    expect(feedback(root)).toContain("straight line");
    expect(outline(root)).toBe(before);
    undo(root);
    undo(root);
    expect(outline(root)).toBe(before);
  });

  it("keeps the panel open across a change", async () => {
    const root = await openTee("front");
    const panel = root.querySelector<HTMLDetailsElement>("details[data-topology-panel]")!;
    panel.open = true;
    panel.dispatchEvent(new Event("toggle"));
    root.querySelector<HTMLButtonElement>("#dart-add")!.click();
    expect(root.querySelector<HTMLDetailsElement>("details[data-topology-panel]")!.open).toBe(true);
  });
});
