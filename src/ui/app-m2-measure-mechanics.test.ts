// @vitest-environment jsdom
// M2 mechanics, asserted on state hooks only (attributes, ids, focus, enabled state), never on prose.
import { commitField } from "../../test-support/maker-field";
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { openProjectWorkflow, type ProjectWorkflow } from "./project-workflow";

const roots: HTMLElement[] = [];
let workflow: ProjectWorkflow | null = null;
const get = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<Element>(selector) as T;
const click = (root: ParentNode, selector: string): void => { get<HTMLElement>(root, selector).click(); };
const field = (root: HTMLElement, id: string): HTMLInputElement => get(root, `#controls-panel input[data-field="${id}"]`);
const send = (input: HTMLElement, type: string): void => { input.dispatchEvent(new Event(type, { bubbles: true })); };
const type = (input: HTMLInputElement, value: string): void => { input.value = value; send(input, "input"); };
const edit = (input: HTMLInputElement, value: string): void => { type(input, value); send(input, "change"); };
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));
async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 80 && !check(); i++) await settle();
}

async function tankAt(withProject: boolean): Promise<HTMLElement> {
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  if (withProject) {
    workflow = await openProjectWorkflow({
      repositoryOptions: { name: `m2-${Date.now()}-${Math.random()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage, now: () => "2026-12-12T00:00:00.000Z",
    });
  }
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root, withProject ? { projectWorkflow: workflow! } : undefined);
  roots.push(root);
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  click(root, "#garment-tank");
  click(root, "#journey-step-measure");
  return root;
}
const stored = (): string => JSON.stringify(workflow!.snapshot.activeStyle.design);
const header = (root: HTMLElement): string => get(root, "#project-persistence-state").dataset.state ?? "";

vi.setConfig({ testTimeout: 60000 });
beforeEach(() => localStorage.clear());
afterEach(() => {
  unmountApp();
  roots.splice(0).forEach((root) => root.remove());
  workflow?.close();
  workflow = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("M2 marks and pending state (state hooks)", () => {
  it("marks unapplied typing as pending and clears it on a usable number; refused carries no pending mark", async () => {
    const root = await tankAt(false);
    const chest = field(root, "chest");
    type(chest, "9");
    expect(chest.hasAttribute("data-entry-pending")).toBe(true);
    expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(true);
    type(chest, "104");
    expect(chest.hasAttribute("data-entry-pending")).toBe(false);
    edit(chest, "9");
    expect(chest.getAttribute("aria-invalid")).toBe("true");
    expect(chest.hasAttribute("data-entry-pending")).toBe(false);
  });

  it("outside-range fields carry data-outside-range while refused fields keep it too; Continue is off and the action targets the first field", async () => {
    const root = await tankAt(false);
    commitField(root, field(root, "length"), "40");
    commitField(root, field(root, "chest"), "141");
    expect(field(root, "length").hasAttribute("data-outside-range")).toBe(false);
    commitField(root, field(root, "armholeDepth"), "30");
    expect(field(root, "chest").hasAttribute("data-outside-range")).toBe(true);
    expect(field(root, "armholeDepth").hasAttribute("data-outside-range")).toBe(false);
    expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(true);
    expect(get(root, "#journey-correction").dataset.correctionField).toBe("chest");
    expect(root.querySelector("p[data-paused]")).toBeNull();
    commitField(root, field(root, "armholeDepth"), "40");
    expect(field(root, "armholeDepth").getAttribute("aria-invalid")).toBe("true");
    expect(field(root, "chest").hasAttribute("data-outside-range")).toBe(true);
    click(root, "#view-body");
    expect(root.querySelector("p[data-paused]")).not.toBeNull();
    commitField(root, field(root, "armholeDepth"), "30");
    commitField(root, field(root, "length"), "60");
    commitField(root, field(root, "chest"), "104");
    expect(field(root, "chest").hasAttribute("data-outside-range")).toBe(false);
    expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(false);
  });

  it("does not rewrite an unchanged placeholder node on a redraw", async () => {
    const root = await tankAt(false);
    commitField(root, field(root, "length"), "40");
    commitField(root, field(root, "armholeDepth"), "40");
    click(root, "#view-body");
    const first = root.querySelector("p[data-paused]");
    expect(first).not.toBeNull();
    commitField(root, field(root, "chest"), "101");
    expect(root.querySelector("p[data-paused]")).toBe(first);
  });
});

describe("M2 Save truth (state hooks)", () => {
  it("a refused Save leaves the stored record byte-identical, shows the failure hook and a non-saved header; typing a usable value withdraws it", async () => {
    const root = await tankAt(true);
    edit(field(root, "chest"), "104");
    click(root, "#save-pattern");
    await until(() => header(root) === "saved");
    expect(header(root)).toBe("saved");
    const before = stored();
    const local = JSON.stringify({ ...localStorage });
    type(field(root, "chest"), "9");
    click(root, "#save-pattern");
    await settle();
    const status = get(root, "#persist-status");
    expect(status.hasAttribute("data-save-failure")).toBe(true);
    expect(header(root)).not.toBe("saved");
    expect(stored()).toBe(before);
    expect(JSON.stringify({ ...localStorage })).toBe(local);
    expect(field(root, "chest").hasAttribute("data-entry-pending")).toBe(true);
    type(field(root, "chest"), "96");
    await settle();
    expect(status.hasAttribute("data-save-failure")).toBe(false);
    expect(header(root)).not.toBe("saved");
  });

  it("returns to the saved state only when the draft equals the stored record (typed back to the stored value)", async () => {
    const root = await tankAt(true);
    edit(field(root, "chest"), "104");
    click(root, "#save-pattern");
    await until(() => header(root) === "saved");
    type(field(root, "chest"), "9");
    click(root, "#save-pattern");
    await settle();
    expect(get(root, "#persist-status").hasAttribute("data-save-failure")).toBe(true);
    edit(field(root, "chest"), "104");
    await until(() => !get(root, "#persist-status").hasAttribute("data-save-failure"));
    expect(get(root, "#persist-status").hasAttribute("data-save-failure")).toBe(false);
    expect(header(root)).toBe("saved");
  });

  it("leave-dialog Discard withdraws the failure and does not leave a stale saved or failed header", async () => {
    const root = await tankAt(true);
    edit(field(root, "chest"), "104");
    click(root, "#save-pattern");
    await until(() => header(root) === "saved");
    edit(field(root, "chest"), "98");
    type(field(root, "length"), "9");
    click(root, "#save-pattern");
    await settle();
    expect(get(root, "#persist-status").hasAttribute("data-save-failure")).toBe(true);
    click(root, "#garment-tee");
    expect(get(root, "#switch-confirm").hidden).toBe(false);
    click(root, "#switch-confirm-discard");
    await vi.waitFor(() => {
      expect(root.querySelector("#garment-tee")?.getAttribute("aria-pressed")).toBe("true");
      expect(header(root)).toBe("unsaved");
    }, { timeout: 10_000 });
    expect(get(root, "#persist-status").hasAttribute("data-save-failure")).toBe(false);
    // The draft is now the other garment, which is not the stored record: never "saved".
    expect(header(root)).toBe("unsaved");
  });
});

describe("M2 Undo and Redo focus (state hooks)", () => {
  it("keeps focus on the Undo button while it stays usable, and never leaves it on a hidden element", async () => {
    const root = await tankAt(false);
    edit(field(root, "length"), "66");
    edit(field(root, "length"), "62");
    const undo = get<HTMLButtonElement>(root, "#undo-pattern");
    undo.focus();
    undo.click();
    expect(document.activeElement).toBe(undo);
    // The last step: Undo becomes disabled; focus moves to a usable control, not the page.
    for (let i = 0; i < 10 && !undo.disabled; i++) { undo.focus(); undo.click(); }
    expect(undo.disabled).toBe(true);
    const active = document.activeElement as HTMLElement;
    expect(active).not.toBe(document.body);
    expect(root.contains(active)).toBe(true);
    expect((active as HTMLButtonElement).disabled).not.toBe(true);
  });

  it("Redo keeps focus on its own button while usable", async () => {
    const root = await tankAt(false);
    edit(field(root, "length"), "66");
    edit(field(root, "length"), "62");
    click(root, "#undo-pattern");
    click(root, "#undo-pattern");
    const redo = get<HTMLButtonElement>(root, "#redo-pattern");
    redo.focus();
    redo.click();
    expect(document.activeElement).toBe(redo);
  });
});

describe("K-1 keyboard history keeps the equivalent control in the redrawn row", () => {
  const key = (target: Element, k: string, shift = false): void => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: k, ctrlKey: true, shiftKey: shift, bubbles: true, cancelable: true }));
  };
  /** The row control the person was on: the Tank stepper, or the Tee row's help summary. */
  const rowControls = {
    stepper: (root: HTMLElement): HTMLButtonElement =>
      get<HTMLButtonElement>(root, '#controls-panel button[data-step-target="chest"][data-step-direction="1"]'),
    summary: (root: HTMLElement): HTMLElement =>
      get(root, '#controls-panel details[data-field-source="body.chest-girth"] > summary'),
  } as const;
  const teeAt = (): HTMLElement => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    roots.push(root);
    click(root, "#journey-step-measure");
    return root;
  };

  it.each([
    ["Tank stepper", () => tankAt(false), "stepper"],
    ["Tee help summary", async () => teeAt(), "summary"],
  ] as const)("Ctrl+Z, Ctrl+Z, Ctrl+Y, Ctrl+Y from the %s step and never move focus into the text input", async (_name, open, control) => {
    const root = await open();
    expect(root.querySelector("button[data-open-field-history]")).toBeNull();
    edit(field(root, "chest"), "102");
    edit(field(root, "chest"), "104");
    edit(field(root, "chest"), "106");
    const row = (): HTMLElement => rowControls[control](root);
    row().focus();
    const steps: string[] = [];
    for (const [k, shift] of [["z", false], ["z", false], ["y", false], ["y", false]] as const) {
      key(document.activeElement!, k, shift);
      steps.push(field(root, "chest").value);
      const active = document.activeElement as HTMLElement;
      expect(active).toBe(row());
      expect(active).not.toBe(field(root, "chest"));
    }
    expect(steps).toEqual(["104", "102", "104", "106"]);
  });
});

describe("D-2 hidden option slot is not written on Undo (Woven)", () => {
  it("leaves the hidden option slot untouched and keeps the visible Length link and refusal", async () => {
    const root = await tankAt(false);
    click(root, "#journey-step-start");
    click(root, "#garment-woven-shirt");
    click(root, "#journey-step-measure");
    edit(field(root, "length"), "60");
    edit(field(root, "length"), "54");
    const slot = root.querySelector<HTMLElement>("#error-option-buttonSpacing");
    if (slot) {
      let writes = 0;
      new MutationObserver((records) => { writes += records.length; }).observe(slot, { childList: true, characterData: true, subtree: true });
      click(root, "#undo-pattern");
      await settle();
      expect(writes).toBe(0);
      expect(slot.textContent).toBe("");
    } else click(root, "#undo-pattern");
    expect(field(root, "length").value).toBe("60");
    expect(field(root, "length").getAttribute("aria-describedby")).toContain("error-length");
    const scroll = vi.fn();
    const nativeScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scroll });
    try {
      (document.activeElement as HTMLElement).blur();
      click(root, "#redo-pattern");
      expect(field(root, "length").getAttribute("aria-invalid")).toBe("true");
      expect(get(root, "#error-length").textContent!.length).toBeGreaterThan(0);
      expect(document.activeElement).toBe(field(root, "length"));
      expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
      expect(scroll.mock.contexts).toContain(get(root, "#error-length"));
    } finally {
      if (nativeScroll) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", nativeScroll);
      else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    }
  });
});
