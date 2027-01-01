// @vitest-environment jsdom
// The Tee's Measure and Style steps, mounted: every field at once, refusal and
// recovery at the field, one Undo step per committed edit, field history that
// waits for the edit to finish, and the neckline kept through Raglan.
import { makerCall } from "../../test-support/maker-settled";
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { openProjectWorkflow } from "./project-workflow";
import { GARMENTS } from "../drafting";

const roots: HTMLElement[] = [];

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
const shell = (root: HTMLElement): HTMLElement => get(root, "#infini-shell");
const field = (root: HTMLElement, id: string): HTMLInputElement => get(root, `#controls-panel input[data-field="${id}"]`);
const restore = (root: HTMLElement, key: string): HTMLButtonElement => get(root, `[data-restore-field="${key}"]`);
const undo = (root: HTMLElement): HTMLButtonElement => get(root, "#undo-pattern");
const redo = (root: HTMLElement): HTMLButtonElement => get(root, "#redo-pattern");
const drawing = (root: HTMLElement): string => get(root, "#analysis-host > svg").innerHTML;
const send = (input: HTMLElement, type: string): void => { input.dispatchEvent(new Event(type, { bubbles: true })); };
/** Each value is one keystroke's worth of input; nothing is committed until commit(). */
const type = (input: HTMLInputElement, ...values: readonly string[]): void => {
  for (const value of values) {
    input.value = value;
    send(input, "input");
  }
};
const commit = (input: HTMLInputElement): void => send(input, "change");
const shownPages = (root: HTMLElement): (string | undefined)[] =>
  [...root.querySelectorAll<HTMLElement>("[data-control-page]")]
    .filter((page) => !page.hidden).map((page) => page.dataset.controlLabel);

function teeAtMeasure(): HTMLElement {
  const root = mount();
  click(root, "#garment-tee");
  click(root, "#journey-step-measure");
  return root;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  unmountApp();
  roots.splice(0).forEach((root) => root.remove());
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Tee Measure", () => {
  it("shows every measurement at once beside the drawing; other garments keep their paged groups", () => {
    const root = teeAtMeasure();
    expect(shownPages(root)).toEqual(["Body measurements", "Lengths & shape"]);
    expect(shell(root).hasAttribute("data-tee-dock")).toBe(true);
    expect(field(root, "sleeveLength").closest<HTMLElement>("[data-control-page]")!.hidden).toBe(false);

    click(root, "#garment-tank");
    click(root, "#journey-step-measure");
    expect(shownPages(root)).toHaveLength(1);
    expect(shell(root).hasAttribute("data-tee-panel")).toBe(false);
    expect(shell(root).hasAttribute("data-tee-dock")).toBe(false);
  });

  it("keeps a refused number as typed, says the range and offers the last value without applying it", () => {
    const root = teeAtMeasure();
    const before = drawing(root);
    const chest = field(root, "chest");
    expect(restore(root, "chest").hidden).toBe(true);

    type(chest, "2", "20");
    commit(chest);
    expect(chest.value).toBe("20");
    expect(chest.getAttribute("aria-invalid")).toBe("true");
    expect(get(root, "#error-chest").textContent).toBe("Chest: enter a number from 60 to 160.");
    expect(restore(root, "chest").hidden).toBe(false);
    expect(restore(root, "chest").textContent).toBe("Restore 100 cm");
    expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(true);

    restore(root, "chest").click();
    expect(field(root, "chest").value).toBe("100");
    expect(get(root, "#error-chest").textContent).toBe("");
    expect(restore(root, "chest").hidden).toBe(true);
    expect(document.activeElement).toBe(field(root, "chest"));
    expect(drawing(root)).toBe(before);
    // The way back is itself one step, so the typed number is not lost.
    undo(root).click();
    expect(field(root, "chest").value).toBe("20");
  });

  it("answers a blank number at the field with the range, without changing what is refused", () => {
    const root = teeAtMeasure();
    const chest = field(root, "chest");
    type(chest, "");
    commit(chest);
    expect(get(root, "#error-chest").textContent).toBe("Chest: enter a number from 60 to 160.");
    expect(get(root, "#journey-blocker").textContent).toBe("Chest: enter a number from 60 to 160.");
    expect(chest.value).toBe("");
    expect(chest.getAttribute("aria-invalid")).toBe("true");
    expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(true);
  });

  it("names the Ease field on chest ease, unset and with its own value", () => {
    const root = teeAtMeasure();
    click(root, "#journey-step-fit");
    const mode = get(root, '[data-option-mode="chestEase"]');
    const help = get(root, '[data-option-help="option-chestEase"]');
    const reset = get<HTMLButtonElement>(root, '[data-reset-option="chestEase"]');
    expect(mode.textContent).toBe("Uses Ease.");
    expect(help.textContent).toContain("It starts from the Ease value.");
    click(root, '[data-set-option="chestEase"]');
    expect(reset.hidden).toBe(false);
    expect(reset.textContent).toBe("Use Ease value");
    expect(get(root, '[data-option-help="option-chestEase"]').textContent).not.toContain("shared fit");
    const about = get<HTMLDetailsElement>(root, 'details.field-about[data-field-source="style.tee.chest-ease"]');
    expect(about.open).toBe(false);
    about.querySelector("summary")!.click();
    about.open = true;
    expect(about.querySelector("button")).toBeNull();
    about.open = false;
    expect(root.querySelector("#field-history-dialog")).toBeNull();
    reset.click();
    expect(mode.textContent).toBe("Uses Ease.");
  });

  it("keeps one chest ease line while Ease is blank, out of range or corrected", () => {
    const root = teeAtMeasure();
    click(root, "#journey-step-fit");
    const mode = get(root, '[data-option-mode="chestEase"]');
    const ease = field(root, "ease");
    for (const refused of ["", "50"]) {
      type(ease, refused);
      commit(ease);
      expect(ease.value).toBe(refused);
      expect(ease.getAttribute("aria-invalid")).toBe("true");
      expect(mode.textContent).toBe("Uses Ease.");
    }
    type(ease, "8");
    commit(ease);
    expect(mode.textContent).toBe("Uses Ease.");
  });

  it("raises the highlight message only for the field just edited, without resizing the drawing", () => {
    const root = teeAtMeasure();
    click(root, "#journey-step-fit");
    // Style opens on the garment, where the cue has nothing to offer; its Pattern is one choice away.
    click(root, "#assembled-preview-toggle");
    const cue = get(root, "#spatial-cue");
    // jsdom has no layout: the message takes 60 px from the drawing's viewport while shown.
    // The viewport is rebuilt on redraw, so it is matched by id.
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
      return this.id === "inspection-viewport" ? 100_000 : 0;
    });
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
      return this.id === "inspection-viewport" ? (cue.hidden ? 616 : 556) : 0;
    });
    const drawingScale = (): number => {
      const svg = get<SVGElement>(root, "#analysis-host > svg");
      return parseFloat(svg.style.height) / Number(svg.getAttribute("viewBox")!.split(" ")[3]);
    };
    /** Scale and the screen place of drawing point (0, 0). */
    const camera = (): number[] => {
      const svg = get<SVGElement>(root, "#analysis-host > svg");
      const [minX, minY] = svg.getAttribute("viewBox")!.split(" ").map(Number);
      return [drawingScale(), parseFloat(svg.style.marginLeft) - minX! * drawingScale(),
        parseFloat(svg.style.marginTop) - minY! * drawingScale()];
    };
    const row = get(root, '#controls-panel [data-dim-row="ease"]');
    const ease = field(root, "ease");
    row.dispatchEvent(new Event("mouseenter"));
    send(ease, "focusin");
    expect(cue.hidden).toBe(true);
    // The step was drawn before the viewport had a size; take its camera now.
    window.dispatchEvent(new Event("resize"));
    const before = camera();

    type(ease, "12");
    commit(ease);
    send(ease, "focusout");
    row.dispatchEvent(new Event("mouseleave"));
    expect(cue.hidden).toBe(false);
    expect(get(root, "#spatial-cue-text").textContent).toBe("Ease is highlighted in Schematic silhouette.");
    expect(get<HTMLButtonElement>(root, "#spatial-cue-action").hidden).toBe(false);
    const held = drawingScale();
    expect(held).toBeGreaterThan(0);
    // The message appearing moved and resized nothing.
    camera().forEach((value, index) => expect(value).toBeCloseTo(before[index]!, 6));

    // Another change ends it, even with the pointer resting on the Ease row.
    const construction = get<HTMLSelectElement>(root, "#tee-construction");
    construction.value = "raglan";
    send(construction, "change");
    get(root, '#controls-panel [data-dim-row="ease"]').dispatchEvent(new Event("mouseenter"));
    expect(cue.hidden).toBe(true);
    expect(drawingScale()).toBeCloseTo(held, 6);

    type(field(root, "ease"), "11");
    commit(field(root, "ease"));
    expect(cue.hidden).toBe(false);
    click(root, "#journey-step-measure");
    expect(cue.hidden).toBe(true);
    click(root, "#journey-step-fit");
    expect(cue.hidden).toBe(true);
  });

  it("uses the plain shoulder name in the field and in its refusal", () => {
    const root = teeAtMeasure();
    const shoulder = field(root, "shoulderWidth");
    type(shoulder, "10");
    commit(shoulder);
    expect(shoulder.getAttribute("aria-label")).toBe("Shoulder width");
    expect(get(root, "#error-shoulderWidth").textContent).toBe("Shoulder width: enter a number from 30 to 70.");
  });

  it("moves the correction to the journey when the field is clipped, without changing the held drawing", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout"] });
    const root = teeAtMeasure();
    click(root, "#view-pattern");
    const held = () => {
      const svg = get<SVGElement>(root, "#analysis-host > svg");
      return {
        frame: svg.getAttribute("viewBox"),
        outline: [...svg.querySelectorAll("path[d]")].filter((path) => !path.closest("[data-direct-handles], [data-seam-marks]"))
          .map((path) => path.getAttribute("d")),
      };
    };
    const controlPanel = get(root, "#controls-panel");
    controlPanel.style.position = "fixed";
    controlPanel.style.overflowY = "auto";
    controlPanel.getBoundingClientRect = () => new DOMRect(12, 68, 310, 215);
    Object.defineProperties(controlPanel, { clientWidth: { value: 306 }, clientHeight: { value: 209 },
      clientLeft: { value: 2 }, clientTop: { value: 2 } });
    const before = held();
    let rowTop = 80;
    let visible = true;
    const rect = Element.prototype.getBoundingClientRect;
    const previous = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "checkVisibility");
    Object.defineProperty(HTMLElement.prototype, "checkVisibility", { configurable: true, value: function (this: HTMLElement) {
      return this.querySelector('input[data-field="chest"]') && this.matches(".tee-field") ? visible : !this.closest("[hidden]");
    } });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this.matches('.tee-field:has(input[data-field="chest"])') ? new DOMRect(20, rowTop, 280, 42) : rect.call(this);
    });

    try {
      type(field(root, "chest"), "");
      commit(field(root, "chest"));
      const band = get(root, "#journey-host");
      const note = get(root, "#error-chest").textContent;
      expect(note).toContain("Chest: enter a number");
      expect(band.hasAttribute("data-blocker-at-field")).toBe(true);
      expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(true);
      expect(held()).toEqual(before);

      rowTop = 264; // Bottom is inside the window, but crosses the scrolling panel.
      controlPanel.dispatchEvent(new Event("scroll"));
      vi.advanceTimersToNextFrame();
      expect(band.hasAttribute("data-blocker-at-field")).toBe(false);
      expect(get(root, "#journey-blocker").textContent).toBe(note);
      expect(get(root, "#journey-blocker").hasAttribute("role")).toBe(false);
      expect(held()).toEqual(before);

      rowTop = 80;
      const raf = Object.getOwnPropertyDescriptor(window, "requestAnimationFrame");
      Object.defineProperty(window, "requestAnimationFrame", { configurable: true, value: undefined });
      const timer = vi.spyOn(window, "setTimeout");
      try {
        controlPanel.dispatchEvent(new Event("scroll"));
        expect(timer).toHaveBeenCalledWith(expect.any(Function), 16);
        vi.advanceTimersByTime(16);
        expect(band.hasAttribute("data-blocker-at-field")).toBe(true);
      } finally {
        if (raf) Object.defineProperty(window, "requestAnimationFrame", raf);
        else Reflect.deleteProperty(window, "requestAnimationFrame");
      }

      visible = false;
      window.dispatchEvent(new Event("resize"));
      vi.advanceTimersToNextFrame();
      expect(band.hasAttribute("data-blocker-at-field")).toBe(false);
      visible = true;
      controlPanel.dispatchEvent(new Event("scroll"));
      vi.advanceTimersToNextFrame();
      expect(band.hasAttribute("data-blocker-at-field")).toBe(true);
      expect(get(root, "#error-chest").textContent).toBe(note);
    } finally {
      if (previous) Object.defineProperty(HTMLElement.prototype, "checkVisibility", previous);
      else Reflect.deleteProperty(HTMLElement.prototype, "checkVisibility");
    }
  }, 30_000);
  it("records one Undo step for each committed edit, not one per keystroke", () => {
    const root = teeAtMeasure();
    const chest = field(root, "chest");
    type(chest, "1", "10", "104");
    commit(chest);
    const length = field(root, "length");
    type(length, "7", "72");
    commit(length);

    undo(root).click();
    expect(field(root, "length").value).toBe("70");
    expect(field(root, "chest").value).toBe("104");
    undo(root).click();
    expect(field(root, "chest").value).toBe("100");
    expect(undo(root).disabled).toBe(true);
    redo(root).click();
    expect(field(root, "chest").value).toBe("104");
  });

  it("leaves no Undo step when the typed number ends where it began", () => {
    const root = teeAtMeasure();
    const chest = field(root, "chest");
    type(chest, "10", "100");
    commit(chest);
    expect(undo(root).disabled).toBe(true);
  });

  it("keeps a typed value as its own step when a stepper is pressed without leaving the field", () => {
    const root = teeAtMeasure();
    const chest = field(root, "chest");
    chest.focus();
    type(chest, "104");
    const plus = get<HTMLButtonElement>(root, 'button[aria-label="Increase Chest by 1 cm"]');
    plus.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    window.dispatchEvent(new MouseEvent("pointerup"));
    expect(field(root, "chest").value).toBe("105");
    undo(root).click();
    expect(field(root, "chest").value).toBe("104");
    undo(root).click();
    expect(field(root, "chest").value).toBe("100");
  });

  it("ends an unfinished edit on Undo, so the next edit of that field is recorded", () => {
    const root = teeAtMeasure();
    const chest = field(root, "chest");
    type(chest, "104");
    // No change or blur: activation that never moved focus.
    undo(root).click();
    expect(field(root, "chest").value).toBe("100");
    type(field(root, "chest"), "106");
    undo(root).click();
    expect(field(root, "chest").value).toBe("100");
  });

  it("never leaves an Undo that changes nothing after a value is typed back", () => {
    const root = teeAtMeasure();
    const chest = field(root, "chest");
    type(chest, "111");
    commit(chest);
    type(chest, "100", "111");
    // The retype is no step, so Undo goes straight to the earlier committed value.
    undo(root).click();
    expect(field(root, "chest").value).toBe("100");
    expect(undo(root).disabled).toBe(true);
  });

  it("leaves Ctrl+Z inside a field to the field itself", () => {
    const root = teeAtMeasure();
    const chest = field(root, "chest");
    chest.focus();
    type(chest, "104");
    chest.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(chest.value).toBe("104");
    expect(field(root, "chest")).toBe(chest);
  });

  it("does not offer one saved design's value as the way back for another", () => {
    const root = teeAtMeasure();
    click(root, "#save-pattern");
    const chest = field(root, "chest");
    type(chest, "104");
    commit(chest);
    click(root, "#load-pattern");
    click(root, "#workspace-confirm-accept");
    const reloaded = field(root, "chest");
    expect(reloaded.value).toBe("100");
    type(reloaded, "20");
    expect(restore(root, "chest").textContent).toBe("Restore 100 cm");
  });

  it("does not move the pattern or the number on Escape", () => {
    const root = teeAtMeasure();
    const chest = field(root, "chest");
    type(chest, "104");
    const before = drawing(root);
    chest.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(chest.value).toBe("104");
    expect(drawing(root)).toBe(before);
  });

  it("keeps help and history closed until asked, with the source still named", () => {
    const root = teeAtMeasure();
    const about = field(root, "chest").closest(".tee-field")!.querySelector<HTMLDetailsElement>("details")!;
    expect(about.open).toBe(false);
    expect(about.querySelector("summary")!.textContent).toContain("Help for Chest");
    expect(about.textContent).toContain("Measure around the chest at armpit level");
    expect(field(root, "bicep").closest(".tee-field")!.textContent)
      .toContain("Around the relaxed right upper arm at armpit level.");
    expect(about.hasAttribute("data-field-source")).toBe(true);
    expect(about.querySelector("button")).toBeNull();
    expect(about.querySelector("[data-field-source-current]")).toBeNull();
    expect(field(root, "chest").closest(".tee-field")!.querySelector("button[data-restore-field]")).not.toBeNull();
    about.open = true;
    about.open = false;
    expect(about.open).toBe(false);
  });

  it("leads guided capture with the same plain cue and no audit codes", async () => {
    const root = teeAtMeasure();
    click(root, "#journey-guided");
    await vi.waitFor(() => expect(root.querySelector("#g03-measurement-capture")).not.toBeNull());
    const panel = get(root, "#g03-measurement-capture");
    expect(panel.textContent).toContain("Measure around the chest at armpit level");
    expect(panel.textContent).toContain("Shoulder width");
    expect(panel.textContent).not.toMatch(/NOT_ASSESSED|G-chest-path|gives no measuring steps|biacromial breadth\)/);
    // The docked fields give way to the guided list; no second panel stays open.
    expect(shell(root).hasAttribute("data-tee-dock")).toBe(false);
  }, 15_000);

  it("records field history when the edit is finished, not for a half-typed number", async () => {
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `tee-measure-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      now: () => "2026-11-30T00:00:00.000Z",
    });
    const recorded = vi.spyOn(workflow, "recordFieldHistory");
    try {
      const root = mount({ projectWorkflow: workflow });
      click(root, "#garment-tee");
      click(root, "#journey-step-measure");
      const chest = field(root, "chest");
      chest.focus();
      expect(document.activeElement).toBe(chest);
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      type(chest, "1");
      vi.advanceTimersByTime(1000);
      expect(recorded).not.toHaveBeenCalled();
      type(chest, "10");
      vi.advanceTimersByTime(1000);
      expect(recorded).not.toHaveBeenCalled();
      vi.useRealTimers();
      type(chest, "104");
      commit(chest);
      await makerCall(recorded);
      expect(recorded).toHaveBeenCalledTimes(1);
      expect(recorded.mock.calls[0][1].rawMeasurements.chest).toBe("104");
      expect(recorded.mock.calls[0][2]).toMatchObject({ recipeId: "tee", inputKind: "measurement", inputKey: "chest" });
    } finally {
      vi.useRealTimers();
      unmountApp();
      workflow.close();
      vi.unstubAllGlobals();
    }
  }, 45_000);
});

const V = 'input[data-option="teeVNeckDropCm"]';
const vDrop = (root: HTMLElement): HTMLInputElement => get(root, V);
const note = (root: HTMLElement): HTMLElement => get(root, "#tee-construction-help");
const neckline = (root: HTMLElement): string => get(root, "[data-neckline-now]").textContent!;
const construction = (root: HTMLElement): HTMLSelectElement => get(root, "#tee-construction");
const sleeve = (root: HTMLElement, value: "set-in" | "raglan"): void => {
  construction(root).value = value;
  send(construction(root), "change");
};
const numbers = (root: HTMLElement): string[] =>
  [...root.querySelectorAll<HTMLInputElement>("#controls-panel input[data-field]")].map((input) => input.value);
const fitCard = (root: HTMLElement, name: string): HTMLButtonElement => get(root, `[data-style-target="${name}"]`);
const follows = (first: Element, second: Element): boolean =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

/** Tee on Style with a V neckline at a depth no default produces. */
function teeWithVNeck(): HTMLElement {
  const root = mount();
  click(root, "#garment-tee");
  click(root, "#journey-step-fit");
  click(root, '[data-set-option="teeVNeckDropCm"]');
  type(vDrop(root), "9", "9.5");
  commit(vDrop(root));
  return root;
}

describe("Tee Style", () => {
  it("shows crew for Raglan with a short reason, and Set-in brings back the exact V depth", () => {
    const root = teeWithVNeck();
    const vee = drawing(root);
    expect(neckline(root)).toBe("Drawn now: V-neck.");
    expect(vDrop(root).value).toBe("9.5");
    expect(note(root).hidden).toBe(true);
    expect(note(root).textContent).toBe("");

    sleeve(root, "raglan");
    expect(root.querySelector(V)).toBeNull();
    expect(note(root).hidden).toBe(false);
    expect(note(root).textContent).toBe("Neckline: crew. Raglan draws crew only. Your V-neck at 9.5 cm returns with Set-in.");
    expect(construction(root).getAttribute("aria-describedby")).toBe("tee-construction-help");

    sleeve(root, "set-in");
    expect(vDrop(root).value).toBe("9.5");
    expect(vDrop(root).disabled).toBe(false);
    expect(drawing(root)).toBe(vee);
    expect(note(root).hidden).toBe(true);
  });

  it("keeps that depth through Undo, Redo, step changes and choosing the Tee again", () => {
    const root = teeWithVNeck();
    const vee = drawing(root);
    sleeve(root, "raglan");
    sleeve(root, "set-in");
    undo(root).click();
    expect(construction(root).value).toBe("raglan");
    expect(note(root).textContent).toContain("9.5 cm");
    redo(root).click();
    expect(vDrop(root).value).toBe("9.5");

    sleeve(root, "raglan");
    for (const step of ["start", "measure", "fit"]) click(root, `#journey-step-${step}`);
    click(root, "#garment-tee");
    click(root, "#journey-step-fit");
    expect(construction(root).value).toBe("raglan");
    sleeve(root, "set-in");
    expect(vDrop(root).value).toBe("9.5");
    expect(drawing(root)).toBe(vee);
  });

  it("keeps the inactive V depth through Save and reopen", () => {
    const root = teeWithVNeck();
    sleeve(root, "raglan");
    click(root, "#save-pattern");
    unmountApp();
    roots.splice(0).forEach((old) => old.remove());
    const reopened = mount();
    click(reopened, "#journey-step-fit");
    expect(construction(reopened).value).toBe("raglan");
    expect(note(reopened).textContent).toContain("V-neck at 9.5 cm");
    sleeve(reopened, "set-in");
    expect(vDrop(reopened).value).toBe("9.5");
  });

  it("says nothing about a kept neckline when there is none, and names both when both are on", () => {
    const root = mount();
    click(root, "#garment-tee");
    click(root, "#journey-step-fit");
    expect(neckline(root)).toBe("Drawn now: crew.");
    sleeve(root, "raglan");
    expect(note(root).textContent).toBe("Neckline: crew. Raglan draws crew only.");
    sleeve(root, "set-in");
    click(root, '[data-set-option="teeScoopNeckDropCm"]');
    expect(neckline(root)).toBe("Drawn now: Scoop.");
    expect(get<HTMLInputElement>(root, 'input[data-option="teeScoopNeckDropCm"]').value).toBe("5");
    click(root, '[data-set-option="teeVNeckDropCm"]');
    expect(neckline(root)).toBe("Drawn now: crew. V and Scoop are both on; switch one back to crew.");
    sleeve(root, "raglan");
    expect(note(root).textContent).toContain("Your V-neck at 5 cm and Scoop at 5 cm return with Set-in.");
    sleeve(root, "set-in");
    click(root, '[data-reset-option="teeScoopNeckDropCm"]');
    expect(neckline(root)).toBe("Drawn now: V-neck.");
    expect(vDrop(root).value).toBe("5");
    // The pressed button is gone; focus lands on its replacement.
    expect(document.activeElement).toBe(root.querySelector('[data-set-option="teeScoopNeckDropCm"]'));
  });

  it("treats choosing an option and then typing its value as two steps", () => {
    const root = teeWithVNeck();
    undo(root).click();
    expect(vDrop(root).value).toBe("5");
    expect(vDrop(root).disabled).toBe(false);
    undo(root).click();
    expect(vDrop(root).disabled).toBe(true);
  });

  it("leaves other garments' keyboard stops as they were; one typed edit is one Undo step (M1)", () => {
    const root = mount();
    click(root, "#garment-tank");
    click(root, "#journey-step-measure");
    for (const select of ["#style-target", "#stretch-select"]) {
      expect(get(root, select).hasAttribute("tabindex")).toBe(false);
      expect(get(root, select).hasAttribute("aria-hidden")).toBe(false);
    }
    const chest = field(root, "chest");
    const start = chest.value;
    type(chest, "101", "102");
    commit(chest);
    // M1: a typed edit and its blur are one Undo step on every garment, not one per keystroke.
    undo(root).click();
    expect(field(root, "chest").value).toBe(start);
    expect(field(root, "chest").value).not.toBe("101");
  });

  it("offers the way back beside a refused neckline depth", () => {
    const root = teeWithVNeck();
    type(vDrop(root), "40");
    commit(vDrop(root));
    expect(vDrop(root).value).toBe("40");
    expect(get(root, "#error-option-teeVNeckDropCm").textContent).toBe("Front V-neck drop: enter a number from 0 to 15.");
    // The last valid drawing is held, and the line still describes that drawing.
    expect(neckline(root)).toBe("Drawn now: V-neck.");
    expect(get(root, "#held-drawing-note").textContent).toBe("Last valid drawing");
    const back = restore(root, "option-teeVNeckDropCm");
    expect(back.textContent).toBe("Restore 9.5 cm");
    back.click();
    expect(vDrop(root).value).toBe("9.5");
  });

  // AC-01 (artwork redesign) moves artwork first, so "Add logo" is on screen on
  // arrival; it was last in the S1346 order, which otherwise stands.
  it("reads artwork, then sleeve, neckline, ease, fit direction, fabric and colour", () => {
    const root = teeWithVNeck();
    const order = ["#style-artwork", "#tee-construction", '[data-control-label="Neckline"]', "#input-ease", "#style-fit-host",
      "#stretch-host", "#swatch-host"].map((selector) => get(root, selector));
    order.slice(1).forEach((element, index) => expect(follows(order[index], element)).toBe(true));
    expect(shell(root).hasAttribute("data-tee-dock")).toBe(true);
    expect(get(root, "#style-fit-host h2").textContent).toBe("Fit direction");
    for (const select of ["#style-target", "#stretch-select"]) {
      expect(get(root, select).getAttribute("tabindex")).toBe("-1");
    }

    click(root, "#garment-tank");
    // The V depth is unsaved, so the existing switch guard asks first.
    click(root, "#switch-confirm-discard");
    click(root, "#journey-step-fit");
    expect(root.querySelector("#style-artwork")).toBeNull();
    expect(get(root, "#style-fit-host").innerHTML).toBe("");
    expect(get(root, "#style-host h2").textContent).toBe("Style");
    expect(follows(get(root, "#style-host"), get(root, "#stretch-host"))).toBe(true);
    expect(follows(get(root, "#swatch-host"), get(root, "#controls-panel"))).toBe(true);
  });

  it("keeps a fit direction as guidance: no number moves, and it says where the numbers are", () => {
    const root = mount();
    click(root, "#garment-tee");
    click(root, "#journey-step-fit");
    const before = numbers(root);
    const shape = drawing(root);
    const card = fitCard(root, "Crop tee");
    card.focus();
    card.click();
    expect(numbers(root)).toEqual(before);
    expect(drawing(root)).toBe(shape);
    expect(fitCard(root, "Crop tee").getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(fitCard(root, "Crop tee"));
    const advice = get(root, "#style-fit-host").textContent!;
    const adviceRow = get(root, "[data-fit-result]");
    expect(adviceRow.children).toHaveLength(1);
    expect(advice).toMatch(/Reduce length by \d+ cm on Measure\./);
    expect(fitCard(root, "Long-sleeve tee").textContent).toContain("Full-length sleeve");
  });

  // AC-01: with no logo yet, "Add logo" is on screen on arrival; a person's own choice is kept.
  it("opens artwork while there is no logo, and keeps the person's choice across redraws", () => {
    const root = teeWithVNeck();
    const artwork = (): HTMLDetailsElement => get(root, "#style-artwork");
    expect(artwork().open).toBe(true);
    expect(artwork().querySelector("#logo-add")).not.toBeNull();
    artwork().open = false;
    artwork().dispatchEvent(new Event("toggle"));
    type(vDrop(root), "8");
    expect(artwork().open).toBe(false);
  });

  it("describes every garment's fit directions without placeholder wording", () => {
    const placeholder = /declared starting direction/;
    for (const recipe of GARMENTS) {
      const root = mount();
      click(root, `#garment-${recipe.name}`);
      click(root, "#journey-step-fit");
      expect(root.querySelectorAll("[data-style-target]").length, recipe.name).toBeGreaterThan(0);
      expect(root.querySelector("#studio-inspector")!.textContent, recipe.name).not.toMatch(placeholder);
      unmountApp();
      roots.splice(0).forEach((old) => old.remove());
      localStorage.clear();
    }
  });
});
