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
  await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="checking"]')).toBeNull());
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

    // A straight edge that a seam runs along.
    const straight = [...root.querySelectorAll<HTMLElement>("[data-topology-edge]")].find((row) => /: straight/.test(row.textContent!) && !row.querySelector<HTMLButtonElement>("button")!.disabled)!;
    root.querySelector<HTMLSelectElement>("#dart-edge")!.value = straight.dataset.topologyEdge!;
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
  }, 30_000);

  it("refuses a dart that does not fit, naming the reason, and changes nothing", async () => {
    const root = await openTee("front");
    const before = outline(root);
    root.querySelector<HTMLInputElement>("#dart-width")!.value = "500";
    root.querySelector<HTMLButtonElement>("#dart-add")!.click();
    expect(feedback(root)).toMatch(/500\.0 cm dart does not fit/);
    expect(outline(root)).toBe(before);
    expect(root.querySelectorAll("[data-remove-dart]")).toHaveLength(0);
  }, 20_000);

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
  }, 25_000);

  it("keeps the panel open across a change", async () => {
    const root = await openTee("front");
    const panel = root.querySelector<HTMLDetailsElement>("details[data-topology-panel]")!;
    panel.open = true;
    panel.dispatchEvent(new Event("toggle"));
    root.querySelector<HTMLButtonElement>("#dart-add")!.click();
    expect(root.querySelector<HTMLDetailsElement>("details[data-topology-panel]")!.open).toBe(true);
  }, 20_000);

  it("keeps the section of further ways to shape the piece open, or closed, across a change", async () => {
    const root = await openTee("front");
    const more = (): HTMLDetailsElement => root.querySelector<HTMLDetailsElement>("details[data-edit-more]")!;
    expect(more().open).toBe(false);
    more().open = true;
    more().dispatchEvent(new Event("toggle"));
    root.querySelector<HTMLButtonElement>("#dart-add")!.click();
    expect(more().open).toBe(true);
    more().open = false;
    more().dispatchEvent(new Event("toggle"));
    undo(root);
    expect(more().open).toBe(false);
  }, 30_000);
});

describe("a dart's tip on the drawing", () => {
  it("is its own handle, says what the dart is now, follows a nudge, and Undo puts it back", async () => {
    const root = await openTee("front");
    const straight = [...root.querySelectorAll<HTMLElement>("[data-topology-edge]")].find((row) => /: straight/.test(row.textContent!) && !row.querySelector<HTMLButtonElement>("button")!.disabled)!;
    root.querySelector<HTMLSelectElement>("#dart-edge")!.value = straight.dataset.topologyEdge!;
    root.querySelector<HTMLButtonElement>("#dart-add")!.click();
    const tip = () => root.querySelector<SVGElement>("[data-direct-handle][data-dart-tip]")!;
    expect(root.querySelectorAll("[data-dart-tip]")).toHaveLength(1);
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="checking"]')).toBeNull());
    expect(tip().getAttribute("aria-label")).toMatch(/^Move the dart's tip: now 6\.0 cm deep, 1\.5 cm wide at the mouth, tip centred on the mouth\./);
    expect(root.querySelector("[data-dart-readout]")!.textContent).toBe("6.0 cm deep, 1.5 cm wide at the mouth, tip centred on the mouth");
    const before = root.querySelector("[data-dart-readout]")!.textContent;
    // The typed-position row for the tip is named as the tip, as its handle on the drawing is.
    expect(root.querySelector('input[data-editor-coordinate][data-editor-axis="x"][aria-label="Dart tip 1 X coordinate"]')).not.toBeNull();
    tip().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true, bubbles: true, cancelable: true }));
    const after = root.querySelector("[data-dart-readout]")!.textContent;
    expect(after).not.toBe(before);
    undo(root);
    expect(root.querySelector("[data-dart-readout]")!.textContent).toBe(before);
  }, 25_000);
});

it("matches the shoulder of the edited front and undoes the partner change as one action", async () => {
  const root = await openTee("front");
  const before = outline(root);
  root.querySelector<HTMLSelectElement>("#dart-edge")!.value = "shoulder";
  root.querySelector<HTMLInputElement>("#dart-width")!.value = "0.6";
  root.querySelector<HTMLInputElement>("#dart-depth")!.value = "3";
  root.querySelector<HTMLButtonElement>("#dart-add")!.click();
  expect(feedback(root)).toBe("Dart cut into the shoulder edge. Check the seam it shortens.");
  expect(outline(root)).not.toBe(before);
  const shoulder = () => [...root.querySelectorAll<HTMLElement>("[data-seam-legend] li")]
    .find((row) => row.textContent?.includes("Shoulder seam"))!;
  expect(shoulder().dataset.seamState).toBe("differs");
  const match = shoulder().querySelector<HTMLButtonElement>("[data-seam-match]")!;
  expect(match.disabled).toBe(false);
  match.click();
  expect(feedback(root)).toMatch(/Moved the shoulder corner .* cm so seam 1 matches/);
  expect(shoulder().dataset.seamState).toBe("matched");
  expect(root.querySelectorAll("[data-remove-dart]")).toHaveLength(1);
  undo(root);
  expect(shoulder().dataset.seamState).toBe("differs");
  expect(root.querySelectorAll("[data-remove-dart]")).toHaveLength(1);
  undo(root);
  expect(outline(root)).toBe(before);
  expect(shoulder().dataset.seamState).toBe("matched");
}, 55_000);
