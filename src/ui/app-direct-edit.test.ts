// @vitest-environment jsdom
// Direct manipulation on the shared drafting surface: the selected piece's corners and curve controls
// are draggable and keyboard-nudgeable in place, each gesture is one undoable edit, and nothing else moves.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";

const roots: HTMLElement[] = [];
const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const click = (root: ParentNode, selector: string): void => q(root, selector).click();

/** Tee on Measure with the Back block selected in the pattern view. */
async function teeBackSelected(): Promise<HTMLElement> {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root);
  roots.push(root);
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  click(root, "#garment-tee");
  click(root, "#journey-step-fit");
  root.querySelector<HTMLElement>("#assembled-preview-toggle")?.click();
  click(root, '#pattern-annotation-key [data-pattern-piece-name="back"]');
  click(root, "#view-pattern");
  await vi.waitFor(() => expect(handles(root).length).toBeGreaterThan(3));
  return root;
}
const pieceOutline = (root: ParentNode, index: number): string =>
  q(root, `#analysis-host svg g.pattern-block-control[data-pattern-piece-index="${index}"] > path:not([stroke-dasharray])`).getAttribute("d")!;
const freeHandle = (root: ParentNode): SVGElement => handles(root).find((handle) => !/center/i.test(handle.getAttribute("aria-label")!))!;
const handles = (root: ParentNode): SVGElement[] => [...root.querySelectorAll<SVGElement>("#analysis-host svg [data-direct-handle]")];

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  roots.splice(0).forEach((root) => root.remove());
});

describe("direct pattern editing", () => {
  it("offers handles only on the selected piece, in the pattern view", async () => {
    const root = await teeBackSelected();
    expect(handles(root).length).toBeGreaterThan(3);
    expect(handles(root).every((handle) => handle.getAttribute("aria-label")!.length > 12)).toBe(true);
    click(root, '#pattern-annotation-key [data-pattern-piece-name="front"]');
    expect(handles(root).length).toBeGreaterThan(3);
    expect(root.querySelectorAll("#analysis-host svg [data-direct-handles]")).toHaveLength(1);
    click(root, "#view-body");
    await vi.waitFor(() => expect(handles(root)).toHaveLength(0));
  }, 30_000);

  it("routes a focused pattern shortcut to edit history even when the design has an earlier garment choice", async () => {
    const root = await teeBackSelected();
    click(root, "#journey-step-start");
    click(root, "#garment-woven-shirt");
    click(root, "#journey-step-measure");
    click(root, "#view-pattern");
    click(root, "#pattern-annotation-key [data-pattern-piece-name]");
    await vi.waitFor(() => expect(handles(root).length).toBeGreaterThan(3));
    const before = pieceOutline(root, 0);
    const handle = handles(root)[1]!;
    const id = handle.dataset.directHandle!;
    const key = (key: string, modifiers: KeyboardEventInit = {}): void => {
      document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...modifiers }));
    };
    handle.focus();
    key("ArrowDown");
    const moved = pieceOutline(root, 0);
    expect(moved).not.toBe(before);
    key("z", { ctrlKey: true });
    key("z", { ctrlKey: true });
    expect(pieceOutline(root, 0)).toBe(before);
    expect(q(root, "#garment-woven-shirt").getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(q(root, `[data-direct-handle="${id}"]`));
    key("Z", { metaKey: true, shiftKey: true });
    expect(pieceOutline(root, 0)).toBe(moved);
  }, 60_000);

  it("moves a corner with the arrow keys as one undoable edit and leaves the other pieces alone", async () => {
    const root = await teeBackSelected();
    const before = pieceOutline(root, 1);
    const otherBefore = pieceOutline(root, 0);
    const corner = freeHandle(root);
    const id = corner.dataset.directHandle!;
    corner.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    expect(pieceOutline(root, 1)).not.toBe(before);
    expect(pieceOutline(root, 0)).toBe(otherBefore);
    expect(q(root, "[data-editor-feedback]").textContent).toBe("Edit saved.");
    expect(document.activeElement).toBe(q(root, `[data-direct-handle="${id}"]`));
    expect((q(root, "#editor-undo") as HTMLButtonElement).disabled).toBe(false);
    click(root, "#editor-undo");
    expect(pieceOutline(root, 1)).toBe(before);
    expect((q(root, "#editor-redo") as HTMLButtonElement).disabled).toBe(false);
    click(root, "#editor-redo");
    expect(pieceOutline(root, 1)).not.toBe(before);
    click(root, "#editor-reset");
    expect(pieceOutline(root, 1)).toBe(before);
  }, 35_000);

  it("drags a handle by pointer, previews the outline live, commits once on release and cancels with Escape", async () => {
    const root = await teeBackSelected();
    const svg = q<SVGSVGElement>(root, "#analysis-host svg");
    const [x, y, w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number) as [number, number, number, number];
    // The drawing is rebuilt after a cancel, so every svg is given the same 10 px per cm box.
    vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: w * 10, height: h * 10, right: w * 10, bottom: h * 10, x: 0, y: 0, toJSON: () => ({}) });
    const before = pieceOutline(root, 1);
    const handle = freeHandle(root);
    const at = handle.querySelector("circle")!;
    const shift = /translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/.exec(q(root, "#analysis-host svg > [data-direct-handles]").getAttribute("transform")!)!;
    const px = (Number(at.getAttribute("cx")) + Number(shift[1]) - x) * 10;
    const py = (Number(at.getAttribute("cy")) + Number(shift[2]) - y) * 10;
    const fire = (type: string, target: EventTarget, dx: number): void => {
      target.dispatchEvent(new MouseEvent(type, { clientX: px + dx, clientY: py, bubbles: true, cancelable: true, button: 0 }));
    };
    fire("pointerdown", handle, 0);
    fire("pointermove", window, 30);
    expect(pieceOutline(root, 1)).not.toBe(before); // live preview
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(pieceOutline(root, 1)).toBe(before); // cancel leaves no edit
    expect((q(root, "#editor-undo") as HTMLButtonElement).disabled).toBe(true);
    fire("pointerdown", freeHandle(root), 0);
    fire("pointermove", window, 30);
    fire("pointerup", window, 30);
    expect(pieceOutline(root, 1)).not.toBe(before);
    expect(q(root, "[data-editor-feedback]").textContent).toBe("Edit saved.");
    click(root, "#editor-undo");
    expect(pieceOutline(root, 1)).toBe(before);
    expect((q(root, "#editor-undo") as HTMLButtonElement).disabled).toBe(true);
  }, 30_000);
  it("keeps fold corners on the fold and refuses an edit that would break the piece, changing nothing", async () => {
    const root = await teeBackSelected();
    const before = pieceOutline(root, 1);
    const fold = handles(root).find((handle) => /center/i.test(handle.getAttribute("aria-label")!))!;
    fold.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    expect(pieceOutline(root, 1)).toBe(before);
    const svg = q<SVGSVGElement>(root, "#analysis-host svg");
    const [x, y, w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number) as [number, number, number, number];
    vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: w * 10, height: h * 10, right: w * 10, bottom: h * 10, x: 0, y: 0, toJSON: () => ({}) });
    const free = freeHandle(root);
    const at = free.querySelector("circle")!;
    const shift = /translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/.exec(q(root, "#analysis-host svg > [data-direct-handles]").getAttribute("transform")!)!;
    const px = (Number(at.getAttribute("cx")) + Number(shift[1]) - x) * 10;
    const py = (Number(at.getAttribute("cy")) + Number(shift[2]) - y) * 10;
    const fire = (type: string, target: EventTarget, dx: number, dy: number): void => {
      target.dispatchEvent(new MouseEvent(type, { clientX: px + dx, clientY: py + dy, bubbles: true, cancelable: true, button: 0 }));
    };
    fire("pointerdown", free, 0, 0);
    fire("pointermove", window, -4000, 3000); // far across the piece and out through its fold
    fire("pointerup", window, -4000, 3000);
    expect(pieceOutline(root, 1)).toBe(before);
    expect(q(root, "[data-editor-feedback]").textContent).toMatch(/^Not applied\./);
    expect((q(root, "#editor-undo") as HTMLButtonElement).disabled).toBe(true);
  }, 30_000);

  it("slides a whole edge in or out as one undoable edit, and offers no edge diamond on the fold", async () => {
    const root = await teeBackSelected();
    const edges = (): SVGElement[] => [...root.querySelectorAll<SVGElement>("#analysis-host svg [data-direct-edge]")];
    expect(edges().length).toBeGreaterThan(2);
    expect(edges().some((edge) => /center/i.test(edge.getAttribute("aria-label")!))).toBe(false);
    const before = pieceOutline(root, 1);
    const otherBefore = pieceOutline(root, 0);
    // The hem runs level, so Up and Down are its in and out; Left and Right do nothing to it.
    const hem = edges().find((edge) => /hem/i.test(edge.getAttribute("aria-label")!))!;
    const index = hem.dataset.directEdge!;
    hem.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    expect(pieceOutline(root, 1)).toBe(before);
    hem.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true, bubbles: true, cancelable: true }));
    expect(pieceOutline(root, 1)).not.toBe(before);
    expect(pieceOutline(root, 0)).toBe(otherBefore);
    expect(q(root, "[data-editor-feedback]").textContent).toBe("Edit saved.");
    expect(document.activeElement).toBe(q(root, `[data-direct-edge="${index}"]`));
    click(root, "#editor-undo"); // one gesture is one step, however many corners moved with the edge
    expect(pieceOutline(root, 1)).toBe(before);
    expect((q(root, "#editor-undo") as HTMLButtonElement).disabled).toBe(true);
  }, 30_000);

  it("sets a handle by number from the exact-positions list, as one undoable edit", async () => {
    const root = await teeBackSelected();
    expect(q(root, "[data-editor-positions]")).not.toBeNull();
    const before = pieceOutline(root, 1);
    const x = [...root.querySelectorAll<HTMLInputElement>('input[data-editor-coordinate][data-editor-axis="x"]')]
      .find((input) => input.dataset.editorHandleId!.includes("/control/"))!;
    const id = x.dataset.editorHandleId!;
    x.value = String(Number(x.value) + 0.5);
    x.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pieceOutline(root, 1)).not.toBe(before);
    expect(q(root, "[data-editor-feedback]").textContent).toBe("Edit saved.");
    expect(document.activeElement).toBe(q(root, `input[data-editor-handle-id="${id}"][data-editor-axis="x"]`));
    click(root, "#editor-undo");
    expect(pieceOutline(root, 1)).toBe(before);
    // A number that would break the piece is refused with its reason and nothing changes.
    const far = q<HTMLInputElement>(root, `input[data-editor-handle-id="${id}"][data-editor-axis="x"]`);
    far.value = "100000";
    far.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pieceOutline(root, 1)).toBe(before);
    expect(q(root, "[data-editor-feedback]").textContent).toMatch(/^Not applied\./);
  }, 30_000);
});
