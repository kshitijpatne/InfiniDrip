// @vitest-environment jsdom
// The Tee's Measure and Style steps, mounted: the drawing keeps its camera while it is
// edited, a refused entry leaves the last drawing up without opening any output, the
// header says only whether the style is saved, and the Style panel says things once.
import { makerCall, waitForMaker } from "../../test-support/maker-settled";
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { ProjectManager } from "./project-manager";
import { openProjectWorkflow, type ProjectWorkflow } from "./project-workflow";

const roots: HTMLElement[] = [];
let workflow: ProjectWorkflow | null = null;

function mount(options?: Parameters<typeof mountApp>[1]): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root, options);
  roots.push(root);
  return root;
}
const get = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T =>
  root.querySelector<Element>(selector) as T;
const click = (root: ParentNode, selector: string): void => { get<HTMLElement>(root, selector).click(); };
const field = (root: HTMLElement, id: string): HTMLInputElement => get(root, `#controls-panel input[data-field="${id}"]`);
const vDrop = (root: HTMLElement): HTMLInputElement => get(root, 'input[data-option="teeVNeckDropCm"]');
const send = (input: HTMLElement, type: string): void => { input.dispatchEvent(new Event(type, { bubbles: true })); };
const type = (input: HTMLInputElement, ...values: readonly string[]): void => {
  for (const value of values) {
    input.value = value;
    send(input, "input");
  }
};
const commit = (input: HTMLInputElement): void => send(input, "change");
const edit = (input: HTMLInputElement, ...values: readonly string[]): void => { type(input, ...values); commit(input); };
const drawing = (root: HTMLElement): SVGSVGElement => get<SVGSVGElement>(root, "#analysis-host svg");
const inspection = (root: HTMLElement): HTMLElement => get(root, "#canvas-inspection");
const enabledExports = (root: HTMLElement): string[] =>
  [...root.querySelectorAll<HTMLButtonElement>('#export-host button[id^="export-"]')]
    .filter((button) => !button.disabled).map((button) => button.id);

function teeAt(step: "measure" | "fit", options?: Parameters<typeof mountApp>[1]): HTMLElement {
  const root = mount(options);
  click(root, "#garment-tee");
  click(root, `#journey-step-${step}`);
  return root;
}

/** jsdom has no layout, so the viewport's size is supplied. Elements are rebuilt on redraw. */
function viewportSize(size: { width: number; height: number }): void {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
    return this.id === "inspection-viewport" ? size.width : 0;
  });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return this.id === "inspection-viewport" ? size.height : 0;
  });
}

/** Screen pixels per drawing unit, and where drawing point (0, 0) sits. */
function camera(svg: SVGSVGElement): { k: number; x: number; y: number } {
  const [minX, minY, width] = svg.getAttribute("viewBox")!.split(" ").map(Number);
  const k = parseFloat(svg.style.width) / width!;
  return { k, x: parseFloat(svg.style.marginLeft) - minX! * k, y: parseFloat(svg.style.marginTop) - minY! * k };
}
const expectSameCamera = (svg: SVGSVGElement, held: ReturnType<typeof camera>): void => {
  const now = camera(svg);
  for (const key of ["k", "x", "y"] as const) expect(now[key], key).toBeCloseTo(held[key], 6);
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  unmountApp();
  roots.splice(0).forEach((root) => root.remove());
  workflow?.close();
  workflow = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Tee drafting surface", () => {
  it("keeps one scale and origin through typing, stepping, Undo and Redo", () => {
    viewportSize({ width: 900, height: 600 });
    const root = teeAt("measure");
    const held = camera(drawing(root));
    expect(inspection(root).hasAttribute("data-drafting-surface")).toBe(true);
    const before = drawing(root).getAttribute("viewBox");

    edit(field(root, "length"), "9", "95");
    expect(drawing(root).getAttribute("viewBox")).not.toBe(before);
    expectSameCamera(drawing(root), held);
    const plus = get<HTMLButtonElement>(root, 'button[aria-label="Increase Chest by 1 cm"]');
    plus.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    window.dispatchEvent(new MouseEvent("pointerup"));
    expectSameCamera(drawing(root), held);
    click(root, "#undo-pattern");
    expectSameCamera(drawing(root), held);
    click(root, "#redo-pattern");
    expectSameCamera(drawing(root), held);
  });

  it("draws no grid or backing of its own, so the surface's grid shows through", () => {
    viewportSize({ width: 900, height: 600 });
    const root = teeAt("measure");
    expect(drawing(root).querySelectorAll(":scope > line:not([stroke-dasharray])")).toHaveLength(0);
    expect(drawing(root).querySelector(":scope > rect")!.getAttribute("fill")).toBe("transparent");
    expect(get(root, "#inspection-viewport").style.getPropertyValue("--drafting-grid")).toBe("24px");
    click(root, '[data-inspection-zoom="in"]');
    expect(get(root, "#inspection-viewport").style.getPropertyValue("--drafting-grid")).toBe("30px");
    // DZ-08: the Garment step is on the same surface, with the same one grid.
    click(root, "#journey-step-start");
    expect(inspection(root).hasAttribute("data-drafting-surface")).toBe(true);
    expect(drawing(root).querySelectorAll(":scope > line:not([stroke-dasharray])")).toHaveLength(0);
  });

  it("takes a new camera only on Fit, a resize or a view or step change; zoom scales it", () => {
    const size = { width: 900, height: 600 };
    viewportSize(size);
    const root = teeAt("measure");
    const first = camera(drawing(root));
    edit(field(root, "length"), "95");
    expectSameCamera(drawing(root), first);

    click(root, '[data-inspection-zoom="fit"]');
    const fitted = camera(drawing(root));
    expect(fitted.k).toBeLessThan(first.k);
    expect(document.activeElement).toBe(get(root, '[data-inspection-zoom="fit"]'));

    click(root, '[data-inspection-zoom="in"]');
    expect(camera(drawing(root)).k).toBeCloseTo(fitted.k * 1.25, 1);
    click(root, '[data-inspection-zoom="fit"]');

    size.height = 400;
    edit(field(root, "chest"), "104");
    expect(camera(drawing(root)).k).toBeCloseTo(fitted.k, 6);
    window.dispatchEvent(new Event("resize"));
    expect(camera(drawing(root)).k).toBeLessThan(fitted.k);

    const resized = camera(drawing(root)).k;
    size.height = 600;
    click(root, "#journey-step-fit");
    // Style opens on the garment; the pattern takes its camera when chosen.
    click(root, "#assembled-preview-toggle");
    expect(camera(drawing(root)).k).toBeGreaterThan(resized);
  });

  it("holds Body figures the same way", () => {
    viewportSize({ width: 900, height: 600 });
    const root = teeAt("measure");
    click(root, "#view-body");
    // Front and back are two figures sharing the view.
    const figures = (): SVGSVGElement[] => [...root.querySelectorAll<SVGSVGElement>("#analysis-host svg")];
    const held = figures().map(camera);
    expect(held).toHaveLength(2);
    expect(figures()[0]!.querySelector(":scope > rect")!.getAttribute("fill")).toBe("transparent");
    edit(field(root, "chest"), "130");
    figures().forEach((svg, index) => expect(camera(svg).k).toBeCloseTo(held[index]!.k, 6));
  });

  /** The drawing's left and top against the scroll origin: below zero nothing can scroll there. */
  const offsets = (svg: SVGSVGElement): number[] =>
    [parseFloat(svg.style.marginLeft), parseFloat(svg.style.marginTop)];
  const gridOf = (root: HTMLElement): string[] => ["--drafting-grid", "--drafting-grid-x", "--drafting-grid-y"]
    .map((name) => get(root, "#inspection-viewport").style.getPropertyValue(name));
  const construction = (root: HTMLElement, value: string): void => {
    const select = get<HTMLSelectElement>(root, "#tee-construction");
    select.value = value;
    send(select, "change");
  };

  it("keeps a construction change reachable without refitting, through Undo and Redo", () => {
    viewportSize({ width: 900, height: 600 });
    const root = teeAt("fit");
    click(root, "#assembled-preview-toggle");
    const held = camera(drawing(root));
    const grid = gridOf(root);
    const check = (): void => {
      offsets(drawing(root)).forEach((offset) => expect(offset).toBeGreaterThanOrEqual(0));
      expect(camera(drawing(root)).k).toBeCloseTo(held.k, 6);
      expect(gridOf(root)).toEqual(grid);
    };
    const setIn = drawing(root).getAttribute("viewBox");

    // Raglan reaches higher than the held top: it moves down by exactly that much.
    construction(root, "raglan");
    expect(drawing(root).getAttribute("viewBox")).not.toBe(setIn);
    expect(offsets(drawing(root))[1]).toBe(0);
    check();
    click(root, "#undo-pattern");
    expectSameCamera(drawing(root), held);
    click(root, "#redo-pattern");
    check();
    // The held camera itself never moved.
    construction(root, "set-in");
    expectSameCamera(drawing(root), held);
  });

  it("keeps Body figures that widen past their held place reachable", () => {
    // Narrow columns: the figures are width-limited, so any growth crosses the left edge.
    viewportSize({ width: 400, height: 900 });
    const root = teeAt("measure");
    click(root, "#view-body");
    const figures = (): SVGSVGElement[] => [...root.querySelectorAll<SVGSVGElement>("#analysis-host svg")];
    const held = figures().map((svg) => camera(svg).k);
    const narrow = figures()[0]!.getAttribute("viewBox");
    edit(field(root, "chest"), "160");
    expect(figures()[0]!.getAttribute("viewBox")).not.toBe(narrow);
    figures().forEach((svg, index) => {
      offsets(svg).forEach((offset) => expect(offset).toBeGreaterThanOrEqual(0));
      expect(camera(svg).k).toBeCloseTo(held[index]!, 6);
    });
  });

  it("zooms what is on screen about the middle of the viewport after an edit, drawing and grid alike", () => {
    const size = { width: 900, height: 600 };
    viewportSize(size);
    const root = teeAt("measure");
    edit(field(root, "length"), "100");
    edit(field(root, "chest"), "150");
    const viewport = (): HTMLElement => get(root, "#inspection-viewport");
    const origin = { x: 40, y: 24 };
    const viewportBox = new DOMRect(12, 20, size.width, size.height);
    const rect = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this === viewport()) return viewportBox;
      if (!(this instanceof SVGSVGElement) || !this.matches("#inspection-viewport .inspection-svg")) return rect.call(this);
      const offset = (value: string): number => Number.parseFloat(value) || 0;
      return new DOMRect(
        viewportBox.left + origin.x + offset(this.style.marginLeft) - viewport().scrollLeft,
        viewportBox.top + origin.y + offset(this.style.marginTop) - viewport().scrollTop,
        offset(this.style.width), offset(this.style.height),
      );
    });
    /** Screen position of drawing point (0, 0) and of the grid's start. */
    const screen = (): { k: number; spacing: number; point: number[]; grid: number[] } => {
      const at = camera(drawing(root));
      const style = (name: string): number => parseFloat(viewport().style.getPropertyValue(name));
      return {
        k: at.k, spacing: style("--drafting-grid"),
        point: [origin.x + at.x - viewport().scrollLeft, origin.y + at.y - viewport().scrollTop],
        grid: [style("--drafting-grid-x") - viewport().scrollLeft, style("--drafting-grid-y") - viewport().scrollTop],
      };
    };
    const zoom = (action: "in" | "out"): void => {
      const before = screen();
      click(root, `[data-inspection-zoom="${action}"]`);
      const after = screen();
      const ratio = after.spacing / before.spacing;
      expect(ratio).not.toBe(1);
      expect(after.k / before.k).toBeCloseTo(ratio, 6);
      [size.width / 2, size.height / 2].forEach((centre, axis) => {
        expect(after.point[axis]).toBeCloseTo(centre + ratio * (before.point[axis]! - centre), 4);
        expect(after.grid[axis]).toBeCloseTo(centre + ratio * (before.grid[axis]! - centre), 4);
      });
    };

    for (const action of ["in", "in", "out", "out", "out", "out"] as const) zoom(action);
    // At the limit the button changes nothing; it does not fit again.
    const limit = screen();
    click(root, '[data-inspection-zoom="out"]');
    expect(screen()).toEqual(limit);
    // An edit and its redraw keep the zoomed camera and grid.
    zoom("in");
    const zoomed = camera(drawing(root));
    const grid = gridOf(root);
    edit(field(root, "chest"), "140");
    expectSameCamera(drawing(root), zoomed);
    expect(gridOf(root)).toEqual(grid);

    // A held drawing (a refused value committed) zooms the same way and stays held.
    edit(field(root, "chest"), "1");
    zoom("in");
    expect(inspection(root).hasAttribute("data-held")).toBe(true);

    // Only Fit fits again, and puts the grid back at the origin.
    type(field(root, "chest"), "104");
    click(root, '[data-inspection-zoom="fit"]');
    expect(gridOf(root)).toEqual(["24px", "0px", "0px"]);
    expect([viewport().scrollLeft, viewport().scrollTop]).toEqual([0, 0]);
  });

  it("keeps the last valid drawing while an entry is refused and opens no output with it", () => {
    viewportSize({ width: 900, height: 600 });
    const root = teeAt("measure");
    click(root, "#save-pattern");
    edit(field(root, "chest"), "104");
    // The edit handles are controls laid on the drawing; they are withdrawn while an entry is refused.
    const picture = (): string => {
      const copy = drawing(root).cloneNode(true) as SVGSVGElement;
      copy.querySelectorAll("[data-direct-handles], [data-seam-marks]").forEach((overlay) => overlay.remove());
      return copy.innerHTML;
    };
    const valid = picture();
    const held = camera(drawing(root));
    const chest = field(root, "chest");
    chest.focus();
    // Half-typed text changes nothing; the refusal is committed, and only then is the drawing held.
    type(chest, "1");
    expect(inspection(root).hasAttribute("data-held")).toBe(false);
    expect(picture()).toBe(valid);
    commit(chest);
    expect(inspection(root).hasAttribute("data-held")).toBe(true);
    expect(picture()).toBe(valid);
    expectSameCamera(drawing(root), held);
    expect(get(root, "#held-drawing-note").textContent).toBe("Last valid drawing");
    expect(document.activeElement).toBe(chest);
    type(chest, "10");
    expect(root.querySelectorAll("#held-drawing-note")).toHaveLength(1);
    expect(root.querySelectorAll("#pattern-key-toggle")).toHaveLength(1);
    // The picture is not the design: every output guard still refuses.
    expect(enabledExports(root)).toEqual([]);
    expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(true);
    expect(get<HTMLButtonElement>(root, "#journey-step-output").disabled).toBe(true);
    expect(root.querySelector("[data-direct-handles]")).toBeNull();
    expect(root.querySelector("#spatial-guidance-host")!.children).toHaveLength(0);

    type(chest, "106");
    expect(inspection(root).hasAttribute("data-held")).toBe(false);
    expect(root.querySelector("#held-drawing-note")).toBeNull();
    expect(picture()).not.toBe(valid);
    expectSameCamera(drawing(root), held);
  });

  it("does not hold a drawing across a view it was not drawn for", () => {
    viewportSize({ width: 900, height: 600 });
    const root = teeAt("measure");
    edit(field(root, "chest"), "1");
    click(root, "#view-body");
    expect(root.querySelector("#analysis-host svg")).toBeNull();
    // Nothing is on screen, so no neckline is claimed as drawn.
    click(root, "#journey-step-fit");
    expect(get(root, "[data-neckline-now]").textContent).toBe("");
    expect(inspection(root).textContent).toContain("Fix the highlighted values");
    click(root, "#journey-step-start");
    expect(inspection(root).textContent).toContain("Fix the highlighted values");
  });

  it("steps back to the last committed value after a refused entry is corrected", () => {
    const root = teeAt("measure");
    edit(field(root, "chest"), "106");
    edit(field(root, "chest"), "1", "10");
    edit(field(root, "chest"), "1", "10", "104");
    click(root, "#undo-pattern");
    expect(field(root, "chest").value).toBe("106");
    click(root, "#redo-pattern");
    expect(field(root, "chest").value).toBe("104");
    click(root, "#undo-pattern");
    click(root, "#undo-pattern");
    expect(field(root, "chest").value).toBe("100");
    expect(get<HTMLButtonElement>(root, "#undo-pattern").disabled).toBe(true);
  });

  it("says the refusal once, at the field, without a second announcing copy in the step bar", () => {
    const root = teeAt("measure");
    const chest = field(root, "chest");
    const summary = get(root, "#guidance-details summary").textContent;
    type(chest, "1");
    const error = get(root, "#error-chest");
    // Typing shows the range as plain text and says nothing aloud; the commit says it once.
    expect(error.textContent).toBe("Chest: enter a number from 60 to 160.");
    expect(error.getAttribute("aria-live")).toBe("off");
    commit(chest);
    expect(error.hasAttribute("aria-live")).toBe(false);
    expect(error.textContent).toBe("Chest: enter a number from 60 to 160.");
    expect(get(error, ".field-error-shown").textContent).toBe("enter a number from 60 to 160.");
    const spoken = error.firstChild;
    type(chest, "10");
    // Unchanged words are not rewritten, so they are not announced again.
    expect(error.firstChild).toBe(spoken);
    expect(get(root, "#journey-host").hasAttribute("data-blocker-at-field")).toBe(true);
    expect(get(root, "#journey-blocker").getAttribute("role")).toBeNull();
    expect(get(root, "#journey-blocker").textContent).toBe("Chest: enter a number from 60 to 160.");
    expect(get(root, "#guidance-details summary").textContent).toBe(summary);
    expect(get(root, "#field-impact-status").hidden).toBe(true);
    type(chest, "");
    expect(error.textContent).toBe("Chest: enter a number from 60 to 160.");
    expect(get(error, ".field-error-shown").textContent).toBe("enter a number from 60 to 160.");
    // The first valid keystroke clears the field's own refusal; the band waits for the commit.
    type(chest, "104");
    expect(error.textContent).toBe("");
    commit(chest);
    expect(get(root, "#journey-host").hasAttribute("data-blocker-at-field")).toBe(false);
  });
  it("hands a refusal to the band when its field scrolls out of view, and takes it back when it returns", async () => {
    const root = teeAt("measure");
    const chest = field(root, "chest");
    type(chest, "10");
    commit(chest);
    const journeyHost = get(root, "#journey-host");
    expect(journeyHost.hasAttribute("data-blocker-at-field")).toBe(true);
    const row = chest.closest(".tee-field") ?? chest;
    let shown = false;
    Object.defineProperty(row, "checkVisibility", { configurable: true, value: () => shown });
    window.dispatchEvent(new Event("resize"));
    await vi.waitFor(() => expect(journeyHost.hasAttribute("data-blocker-at-field")).toBe(false));
    expect(get(root, "#journey-blocker").textContent).toBe("Chest: enter a number from 60 to 160.");
    shown = true;
    window.dispatchEvent(new Event("resize"));
    await vi.waitFor(() => expect(journeyHost.hasAttribute("data-blocker-at-field")).toBe(true));
  }, 45_000);
});

describe("Tee Style says things once", () => {
  it("lists in More suggestions nothing a slot already says, and leaves the list alone while typing", () => {
    const root = teeAt("fit");
    const ease = field(root, "ease");
    const list = get(root, "#guidance-host");
    const before = list.innerHTML;
    type(ease, "-");
    type(ease, "-8");
    expect(list.innerHTML).toBe(before);
    commit(ease);
    expect(get(root, "#ease-slot").textContent).toBe("Finished chest is 8 cm smaller than your chest.");
    expect(list.textContent).not.toContain("smaller than your chest");
    // The fabric's preset stretch is never listed (owner, 2026-12-03).
    expect(list.textContent).not.toContain("is assumed to stretch");
  });

  it("says nothing about a woven fabric's stretch, on any ease (DZ-13)", () => {
    const root = teeAt("fit");
    for (const fabric of ["Cotton woven", "Linen"]) {
      click(root, `[data-material-option="${fabric}"]`);
      for (const value of ["-8", "0", "3", "10", "17"]) {
        const ease = field(root, "ease");
        type(ease, value);
        commit(ease);
        expect(root.textContent).not.toMatch(/assumed (not )?to stretch|Check your own fabric/);
      }
    }
  });

  it("offers a way back for a depth that was only just switched on", () => {
    const root = teeAt("fit");
    click(root, '[data-set-option="teeVNeckDropCm"]');
    type(vDrop(root), "99");
    const back = get<HTMLButtonElement>(root, '[data-restore-field="option-teeVNeckDropCm"]');
    expect(back.hidden).toBe(true);
    commit(vDrop(root));
    expect(back.hidden).toBe(false);
    expect(back.textContent).toBe("Restore 5 cm");
    back.click();
    expect(vDrop(root).value).toBe("5");
  });

  it("keeps the fields below a refused entry where they were, and claims no match", () => {
    const root = teeAt("fit");
    click(root, '[data-set-option="teeVNeckDropCm"]');
    const now = get(root, "[data-neckline-now]");
    const mode = get(root, '[data-option-mode="chestEase"]');
    const modeled = (): string | null => get(root, '[data-finished="chest"]').textContent;
    expect(now.textContent).toBe("Drawn now: V-neck.");
    expect(mode.textContent).toBe("Uses Ease.");
    expect(modeled()).toBe("110 cm");
    expect(get(root, "[data-fit-result]").textContent).toBe("");

    type(vDrop(root), "99");
    expect(now.textContent).toBe("Drawn now: V-neck.");
    expect(get(root, "[data-fit-result]").style.visibility).toBe("hidden");
    type(vDrop(root), "9");
    expect(get(root, "[data-fit-result]").style.visibility).toBe("");

    type(field(root, "ease"), "99");
    expect(mode.textContent).toBe("Uses Ease.");
    expect(modeled()).toBe("110 cm");
    expect(get(root, "[data-fit-result]").textContent).toBe("");
    type(field(root, "ease"), "20");
    expect(modeled()).toBe("120 cm");
    expect(get(root, "[data-fit-result]").textContent).toMatch(/^Reduce ease by \d+ cm on Style\.$/);
  });

  it("keeps the deeper help behind each field's own disclosure", () => {
    const root = teeAt("fit");
    const about = field(root, "ease").closest(".tee-field")!.querySelector<HTMLDetailsElement>("details.field-about")!;
    expect(about.open).toBe(false);
    expect(about.textContent).not.toMatch(/sewn sample/);
    expect(about.querySelector(".field-updates")).toBeNull();
    expect(about.textContent).toContain("Compare finished chest");
    expect(root.querySelectorAll("[data-modeled-chest-disclosure]")).toHaveLength(0);
    click(root, '[data-set-option="chestEase"]');
    expect(get(root, '[data-option-mode="chestEase"]').textContent).toBe("");
    click(root, '[data-reset-option="chestEase"]');
    expect(get(root, '[data-option-mode="chestEase"]').textContent).toBe("Uses Ease.");
  });
});

async function projectAt(step: "measure" | "fit"): Promise<{ root: HTMLElement; status: HTMLElement; said: string[] }> {
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  workflow = await openProjectWorkflow({
    repositoryOptions: { name: `tee-surface-${Date.now()}-${Math.random()}`, factory: new IDBFactory(),
      crypto: webcrypto as unknown as Crypto },
    storage: localStorage,
    now: () => "2026-11-30T00:00:00.000Z",
  });
  const root = teeAt(step, { projectWorkflow: workflow });
  const status = get(root, "#project-persistence-state");
  // The starter reads Unsaved until it is saved; these tests follow a saved style being edited.
  const save = vi.spyOn(workflow, "saveActiveDesign");
  const syncSaveState = vi.spyOn(ProjectManager.prototype, "syncDesignSaveState");
  click(root, "#save-pattern");
  await makerCall(save);
  // The header is written before requestSave clears its pending guard.
  await waitForMaker(() => expect(syncSaveState).toHaveBeenCalledTimes(2));
  expect(status.textContent).toBe("Saved in this style");
  syncSaveState.mockRestore();
  save.mockRestore();
  const said: string[] = [];
  const observer = new MutationObserver(() => { said.push(status.textContent!); });
  observer.observe(status, { childList: true, characterData: true, subtree: true });
  onTestFinished(() => observer.disconnect());
  return { root, status, said };
}
const failure = (code?: string): Error => Object.assign(new Error("synthetic storage failure"), code ? { code } : {});

describe("Tee quiet save status", () => {
  it("changes once to Unsaved changes while recovery and history are written behind it", async () => {
    const { root, status, said } = await projectAt("measure");
    let finishRecovery = (): void => {};
    const recovery = vi.spyOn(workflow!, "saveRecovery")
      .mockImplementation(() => new Promise<void>((resolve) => { finishRecovery = resolve; }) as never);
    const history = vi.spyOn(workflow!, "recordFieldHistory");
    edit(field(root, "chest"), "1", "10", "104");
    try {
      await waitForMaker(() => expect(history).toHaveBeenCalled());
    } finally {
      finishRecovery();
    }
    await Promise.all([makerCall(recovery), makerCall(history)]);
    expect(status.textContent).toBe("Unsaved changes");
    expect(status.dataset.state).toBe("unsaved");
    expect([...new Set(said)]).toEqual(["Unsaved changes"]);
    expect(said).toHaveLength(1);
    expect(get(root, "#spatial-cue").hidden).toBe(true);
  }, 60_000);

  it("holds one recovery failure through further typing and withdraws it when recovery works again", async () => {
    const { root, status, said } = await projectAt("measure");
    const recovery = vi.spyOn(workflow!, "saveRecovery").mockRejectedValue(failure());
    const history = vi.spyOn(workflow!, "recordFieldHistory").mockRejectedValue(failure());
    edit(field(root, "chest"), "1", "10", "104");
    await Promise.all([
      expect(makerCall(recovery)).rejects.toThrow("synthetic storage failure"),
      expect(makerCall(history)).rejects.toThrow("synthetic storage failure"),
    ]);
    edit(field(root, "chest"), "1", "10", "106");
    await Promise.all([
      expect(makerCall(recovery, 1)).rejects.toThrow("synthetic storage failure"),
      expect(makerCall(history, 1)).rejects.toThrow("synthetic storage failure"),
    ]);
    const shown = "Recovery save failed · the latest unsaved edits may be lost if the app closes.";
    expect(status.textContent).toBe(shown);
    expect(status.dataset.state).toBe("failed");
    // One change to unsaved, then the failure once; later keystrokes add nothing.
    expect(said).toEqual(["Unsaved changes", shown]);

    recovery.mockResolvedValue(undefined as never);
    history.mockResolvedValue(undefined as never);
    edit(field(root, "chest"), "108");
    await Promise.all([makerCall(recovery, 2), makerCall(history, 2)]);
    await waitForMaker(() => expect(status.textContent).toBe("Unsaved changes"));
  }, 60_000);

  it("withdraws a field history failure only when history is written, and reports a stale project over it", async () => {
    const { root, status } = await projectAt("measure");
    const recovery = vi.spyOn(workflow!, "saveRecovery");
    const record = workflow!.recordFieldHistory.bind(workflow!);
    const history = vi.spyOn(workflow!, "recordFieldHistory").mockRejectedValue(failure());
    edit(field(root, "chest"), "104");
    await expect(makerCall(history)).rejects.toThrow("synthetic storage failure");
    await waitForMaker(() => expect(status.textContent).toContain("Field history save failed"));

    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    history.mockImplementationOnce(async (...args) => {
      await pending;
      return record(...args);
    });
    try {
      edit(field(root, "chest"), "106");
      await makerCall(recovery, 1);
      expect(status.textContent).toContain("Field history save failed");
    } finally {
      release();
    }
    await makerCall(history, 1);
    await waitForMaker(() => expect(status.textContent).toBe("Unsaved changes"));
    expect(workflow!.snapshot.fieldObservations.flatMap((record) => record.observations))
      .toContainEqual(expect.objectContaining({ fieldId: "body.chest-girth", rawValue: "106" }));

    edit(field(root, "chest"), "108");
    await expect(makerCall(history, 2)).rejects.toThrow("synthetic storage failure");
    await waitForMaker(() => expect(status.textContent).toContain("Field history save failed"));
    recovery.mockRejectedValueOnce(failure("conflict"));
    edit(field(root, "chest"), "110");
    await expect(makerCall(recovery, 3)).rejects.toMatchObject({ code: "conflict" });
    await expect(makerCall(history, 3)).rejects.toThrow("synthetic storage failure");
    await waitForMaker(() => expect(status.textContent).toBe("Stale project · reload before continuing to save."));
    expect(status.dataset.state).toBe("stale");
  }, 90_000);

  it("keeps a failed Save shown, with Save now, until a save succeeds", async () => {
    const { root, status } = await projectAt("measure");
    const save = vi.spyOn(workflow!, "saveActiveDesign").mockRejectedValueOnce(failure());
    const history = vi.spyOn(workflow!, "recordFieldHistory");
    edit(field(root, "chest"), "104");
    click(root, "#save-pattern");
    await expect(makerCall(save)).rejects.toThrow("synthetic storage failure");
    await waitForMaker(() => expect(status.textContent).toBe("Save failed: synthetic storage failure"));
    edit(field(root, "chest"), "106");
    await makerCall(history, 1);
    expect(status.textContent).toBe("Save failed: synthetic storage failure");
    expect(get<HTMLButtonElement>(root, "#save-retry").hidden).toBe(false);
    click(root, "#save-retry");
    await makerCall(save, 1);
    await waitForMaker(() => expect(status.textContent).toBe("Saved in this style"));
    expect(workflow!.snapshot.activeStyle.design.measurements.chest).toBe(106);
    expect(status.dataset.state).toBe("saved");
  }, 75_000);

  it("settles wording left by a narrating step and leaves other steps as they were", async () => {
    const { root, status } = await projectAt("measure");
    const recovery = vi.spyOn(workflow!, "saveRecovery");
    click(root, "#journey-step-start");
    type(get<HTMLInputElement>(root, "#hem-length"), "75");
    commit(get<HTMLInputElement>(root, "#hem-length"));
    await makerCall(recovery);
    expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.length).toBe("75");
    click(root, "#journey-step-measure");
    expect(status.textContent).toMatch(/^(Unsaved changes|Saved in this style)$/);
  }, 60_000);
});
