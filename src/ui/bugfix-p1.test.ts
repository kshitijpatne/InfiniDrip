// @vitest-environment jsdom
import { showField } from "../../test-support/maker-field";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp } from "./app";
import { GARMENTS } from "../drafting";

beforeEach(() => { localStorage.clear(); delete window.electronAPI; });
function mount(): HTMLElement {
  const root = document.createElement("div");
  document.body.replaceChildren(root);
  mountApp(root);
  return root;
}
function click(root: HTMLElement, id: string): void {
  root.querySelector<HTMLButtonElement>(`#${id}`)!.click();
}
function loadSavedWorkspace(root: HTMLElement): void {
  click(root, "load-pattern");
  root.querySelector<HTMLButtonElement>("#workspace-confirm-accept")?.click();
}
function input(root: HTMLElement, selector: string, value: string): HTMLInputElement {
  const field = root.querySelector<HTMLInputElement>(selector)!;
  field.value = value;
  field.dispatchEvent(new Event("input"));
  return field;
}
function reachExportStage(root: HTMLElement): void {
  root.querySelector<HTMLElement>("#welcome-start, #welcome-skip")?.click();
  root.querySelector<HTMLElement>("#journey-step-fit")!.click();
  root.querySelector<HTMLElement>("#journey-next")!.click();
  root.querySelector<HTMLElement>("#journey-next")!.click();
}

describe("P1 input truth", () => {
  it("restores the active workspace, option controls, swatch and view on Load and restart", () => {
    const root = mount();
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    click(root, "garment-woven-shirt");
    input(root, '[data-option="buttonCount"]', "6");
    const swatch = root.querySelector<HTMLButtonElement>("[data-fabric]")!;
    swatch.click();
    const select = (id: string, value: string) => {
      const el = root.querySelector<HTMLSelectElement>(id)!;
      el.value = value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    select("#style-target", "Relaxed woven shirt");
    select("#stretch-select", "Linen");
    select("#export-size", "2");
    click(root, "view-body");
    click(root, "body-side");
    click(root, "view-fabric");
    input(root, "#fabric-width", "120");
    click(root, "nest-marker");
    click(root, "save-pattern");
    expect(root.querySelector("#persist-status")!.textContent).toContain("Saved");
    input(root, '[data-option="buttonCount"]', "7");
    click(root, "garment-tee");
    // The edit is unsaved, so the switch asks first; keep editing so Load still replaces unsaved work.
    click(root, "switch-confirm-cancel");
    root.querySelectorAll<HTMLButtonElement>("[data-fabric]")[1].click();
    loadSavedWorkspace(root);
    const verify = (page: HTMLElement) => {
      expect(page.querySelector<HTMLInputElement>('[data-option="buttonCount"]')!.value).toBe("6");
      expect(page.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Relaxed woven shirt");
      expect(page.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Linen");
      expect(page.querySelector<HTMLSelectElement>("#export-size")!.value).toBe("2");
      expect(page.querySelector<HTMLInputElement>("#fabric-width")!.value).toBe("120");
      expect(page.querySelector("#body-side")!.getAttribute("aria-pressed")).toBe("true");
      expect(page.querySelector("#garment-woven-shirt")!.getAttribute("aria-pressed")).toBe("true");
      expect(page.querySelector(`[data-fabric="${swatch.dataset.fabric}"]`)!.getAttribute("aria-pressed")).toBe("true");
      expect(page.querySelector("#canvas-host")!.innerHTML).toContain("XS");
    };
    verify(root);
    verify(mount());
  });

  it("rejects an incomplete save visibly and preserves the previous saved workspace", () => {
    const root = mount();
    click(root, "save-pattern");
    input(root, '[data-field="length"]', "110");
    click(root, "save-pattern");
    loadSavedWorkspace(root);
    expect(root.querySelector<HTMLInputElement>('[data-field="length"]')!.value).toBe("70");
    const saved = localStorage.getItem("patternworks_save_v1");
    const blankChest = input(root, '[data-field="chest"]', "");
    // Half-typed, the blank has changed nothing; committed on blur it is a refusal, and Save says so.
    blankChest.dispatchEvent(new Event("change"));
    click(root, "save-pattern");
    // S1347 carry-over: the Tee's Save status states the range, not "finite number".
    expect(root.querySelector("#persist-status")!.textContent).toContain("Save failed: Chest: enter a number from 60 to 160.");
    expect(root.querySelector("#persist-status")!.textContent).not.toContain("Saved");
    // Nothing is written, in particular not the last number in place of the blank.
    expect(localStorage.getItem("patternworks_save_v1")).toBe(saved);
    expect(JSON.parse(localStorage.getItem("patternworks_save_v1")!).measurements.length).toBe(70);
  });
  it("updates chest/hip totals in place, including incomplete inputs", () => {
    const root = mount();
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    click(root, "journey-step-measure");
    const chest = input(root, '[data-field="chest"]', "120");
    expect(root.querySelector('[data-finished="chest"]')!.textContent).toBe("130 cm");
    expect(root.querySelector('[data-field="chest"]')).toBe(chest);
    click(root, "journey-step-fit");
    input(root, '[data-field="ease"]', "");
    // A blank still being typed is not applied: the total keeps the last complete number.
    expect(root.querySelector('[data-finished="chest"]')!.textContent).toBe("130 cm");
    input(root, '[data-field="ease"]', "10");
    click(root, "garment-skirt");
    // The edit is unsaved, so the switch waits for an explicit choice.
    click(root, "switch-confirm-save");
    click(root, "journey-step-measure");
    input(root, '[data-field="hip"]', "110");
    expect(root.querySelector('[data-finished="hip"]')!.textContent).toBe("120 cm");
  });

  it("gates every status and export on invalid woven option combinations", () => {
    const root = mount();
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    click(root, "garment-woven-shirt");
    const material = root.querySelector<HTMLSelectElement>("#stretch-select")!;
    material.value = "Cotton woven";
    material.dispatchEvent(new Event("change", { bubbles: true }));
    click(root, "view-check");
    input(root, '[data-option="buttonCount"]', "6.5");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("to review");
    expect(root.querySelector("#canvas-host")!.textContent).toContain("Fix the highlighted items");
    expect(root.querySelector("#style-host")!.textContent).not.toContain("✓ You're making");
    expect(root.querySelector("#journey-host")!.textContent).not.toContain("✓Digital checks pass");
    URL.createObjectURL = vi.fn();
    root.querySelector("#export-svg")!.dispatchEvent(new Event("click"));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    input(root, '[data-option="buttonCount"]', "6");
    reachExportStage(root);
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(false);
    expect(root.textContent).not.toMatch(/Ready to cut|production-ready/);
  });
  it("drafts negative ease verbatim and recovers from empty/range errors without losing focus", () => {
    const root = mount();
    const ease = input(root, '[data-field="ease"]', "-8");
    expect(ease.value).toBe("-8");
    expect(ease.getAttribute("aria-invalid")).toBe("false");
    expect(root.querySelector("#garment-host svg")!.innerHTML).toContain("23");
    const chest = root.querySelector<HTMLInputElement>('[data-field="chest"]')!;
    chest.focus();
    input(root, '[data-field="chest"]', "");
    // Mid-typing the Tee shows the range as plain text, never as a refusal; focus stays in the field.
    expect(root.querySelector("#error-chest")!.textContent).toBe("Chest: enter a number from 60 to 160.");
    expect(root.querySelector("#error-chest")!.getAttribute("aria-live")).toBe("off");
    expect(chest.getAttribute("aria-invalid")).toBe("false");
    chest.dispatchEvent(new Event("change"));
    expect(root.querySelector("#error-chest")!.textContent).toBe("Chest: enter a number from 60 to 160.");
    expect(root.querySelector("#canvas-host svg")).toBeNull();
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
    root.querySelector("#canvas-host")!.dispatchEvent(new MouseEvent("mousedown"));
    input(root, '[data-field="chest"]', "100");
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
    expect(document.activeElement).toBe(chest);
  });

  it("diagnoses empty and out-of-range options and safely resumes Edit", () => {
    const root = mount();
    click(root, "garment-woven-shirt");
    showField(root, root.querySelector<HTMLInputElement>('[data-option="buttonCount"]')!);
    click(root, "view-pattern");
    input(root, '[data-option="buttonCount"]', "");
    expect(root.querySelector("#error-option-buttonCount")!.textContent).toContain("enter a number");
    input(root, '[data-option="buttonCount"]', "8");
    expect(root.querySelector("#error-option-buttonCount")!.textContent).toContain("from 6 to 7");
    input(root, '[data-option="buttonCount"]', "6");
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
    input(root, '[data-option="buttonCount"]', "8");
    click(root, "garment-polo");
    // An invalid draft cannot be saved, so leaving it means discarding it.
    click(root, "switch-confirm-discard");
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
  });

  it("does not download when an invalid control disables output", () => {
    const root = mount();
    URL.createObjectURL = vi.fn();
    input(root, '[data-field="chest"]', "20");
    click(root, "export-svg");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("keeps canceled and failed desktop exports incomplete with distinct feedback", async () => {
    const saveFile = vi.fn()
      .mockResolvedValueOnce({ saved: false })
      .mockRejectedValueOnce(new Error("disk error"));
    window.electronAPI = { saveFile };
    const root = mount();
    reachExportStage(root);
    click(root, "export-svg");
    await Promise.resolve();
    // S1347: the Tee reports the outcome beside the button that was pressed.
    const said = (): string => root.querySelector('[data-export-result="export-svg"]')!.textContent!;
    expect(said()).toBe("Not saved: tee-M.svg. Press the button again and choose a location.");
    expect(root.querySelector("#journey-host")!.textContent).not.toContain("✓Files exported");
    click(root, "export-svg");
    await vi.waitFor(() => expect(said()).toBe("Not saved: tee-M.svg. Check the destination, then press the button again."));
    expect(root.querySelector("#journey-host")!.textContent).not.toContain("✓Files exported");
  }, 15_000);

  it("invalidates a confirmed export after a later design change", async () => {
    window.electronAPI = { saveFile: vi.fn().mockResolvedValue({ saved: true }) };
    const root = mount();
    reachExportStage(root);
    click(root, "export-svg");
    await Promise.resolve();
    // S1347: the Tee confirms at the control instead of with a card.
    const said = (): string => root.querySelector('[data-export-result="export-svg"]')!.textContent!;
    expect(said()).toBe("Saved: tee-M.svg");
    input(root, '[data-field="chest"]', "120");
    expect(said()).toBe("");
    expect(root.querySelector("#readiness-host")!.textContent).not.toContain("✓Files exported");
  }, 15_000);

  it("does not celebrate an Electron export that finishes after a later edit", async () => {
    let finish: ((result: { saved: boolean }) => void) | undefined;
    window.electronAPI = {
      saveFile: vi.fn(() => new Promise<{ saved: boolean }>((resolve) => { finish = resolve; })),
    };
    const root = mount();
    reachExportStage(root);
    click(root, "export-svg");
    input(root, '[data-field="chest"]', "120");
    finish!({ saved: true });
    await Promise.resolve();
    await Promise.resolve();
    expect(root.querySelector("#persist-status")!.textContent).toContain("while it was saving");
    expect(root.querySelector("#journey-host")!.textContent).not.toContain("✓ Files exported");
  }, 15_000);

  it("reports a browser failure without claiming export completion", () => {
    URL.createObjectURL = vi.fn(() => { throw new Error("blob unavailable"); });
    const root = mount();
    reachExportStage(root);
    click(root, "export-svg");
    expect(root.querySelector('[data-export-result="export-svg"]')!.textContent)
      .toBe("The browser did not start tee-M.svg. Press the button to try again.");
    expect(root.querySelector("#journey-host")!.textContent).not.toContain("✓Files exported");
  });

  it("falls back to the base export size if a recipe loses the selected step", () => {
    const tee = GARMENTS.find((garment) => garment.name === "tee")!;
    const mutableTee = tee as unknown as { sizes: readonly typeof tee.sizes[number][] };
    const originalSizes = tee.sizes;
    const root = mount();
    try {
      const size = root.querySelector<HTMLSelectElement>("#export-size")!;
      size.value = "1";
      size.dispatchEvent(new Event("change"));
      mutableTee.sizes = [originalSizes[0], originalSizes[2]];
      click(root, "garment-tee");
      expect(root.querySelector<HTMLSelectElement>("#export-size")!.value).toBe("0");
    } finally {
      mutableTee.sizes = originalSizes;
    }
  });
});
