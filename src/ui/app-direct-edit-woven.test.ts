// @vitest-environment jsdom
// A Woven shirt edit that is valid at the base size but leaves a placket seam off at other sizes must keep the drawing
// on screen with its issues listed, and stay undoable, rather than sending the screen to the failure state.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { WOVEN_SHIRT } from "../drafting";
import { openPatternEdit, waitForPatternEdit } from "./pattern-edit.test-support";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("Woven shirt pattern edit that is not ready at every size", () => {
  it("keeps the drawing, pauses the files and undoes cleanly", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, "#garment-woven-shirt").click();
    openPatternEdit(root, "woven front");
    await vi.waitFor(() => expect(root.querySelectorAll("#analysis-host svg [data-direct-handle]").length).toBeGreaterThan(2), { timeout: 8000 });
    const handle = q<SVGElement>(root, "#analysis-host svg [data-direct-handle]");
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    expect(root.textContent).not.toContain("cannot be drawn from these values");
    expect(root.querySelector("#analysis-host svg")).not.toBeNull();
    expect(q(root, "[data-editor-feedback]").textContent).toBe("Edit saved.");
    expect(root.querySelectorAll("#analysis-host svg [data-direct-handle]").length).toBeGreaterThan(2);
    expect(q<HTMLButtonElement>(root, "#editor-undo").disabled).toBe(false);
    q(root, "#editor-undo").click();
    expect(q<HTMLButtonElement>(root, "#editor-undo").disabled).toBe(true);
    expect(root.textContent).not.toContain("cannot be drawn from these values");
    root.remove();
  }, 60000);

  it("names the sizes it fails in on Check, apart from the base size that passes", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, "#garment-woven-shirt").click();
    openPatternEdit(root, "woven front");
    await vi.waitFor(() => expect(root.querySelectorAll("#analysis-host svg [data-direct-handle]").length).toBeGreaterThan(2), { timeout: 8000 });
    q<SVGElement>(root, "#analysis-host svg [data-direct-handle]")
      .dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    q(root, "#journey-step-refine").click();
    const check = q(root, "#analysis-host").textContent!;
    expect(check).toContain("Fix the sizes listed below before making files.");
    expect(check).toContain("Base size M — all checks pass");
    expect(check).toContain("Other sizes — 8 issues");
    const failed = [...root.querySelectorAll("[data-check-size-issue]")].map((row) => row.firstElementChild!.nextElementSibling!.firstChild!.textContent);
    expect(failed).toEqual([
      "Button placket ↔ right front centre front (sizes XS, S, L and XL)",
      "Buttonhole placket ↔ left front centre front (sizes XS, S, L and XL)",
    ]);
    const guidance = [...root.querySelectorAll("[data-guidance-field=semantic-edit]")];
    expect(guidance).toHaveLength(1);
    expect(guidance[0]!.querySelectorAll("[data-guidance-detail] li")).toHaveLength(8);
    expect(guidance[0]!.textContent).toContain("Button placket ↔ right front centre front — XS: off by 0.1 cm (58.4 vs 58.3 cm)");
    expect(root.querySelectorAll("[data-guidance-focus=semantic-edit]")).toHaveLength(1);
    expect(q<HTMLButtonElement>(root, "#export-svg").disabled).toBe(true);
    root.remove();
  }, 60000);

  it("names the pattern edit to review when a shirt's saved edit went stale, and opens it", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, "#garment-woven-shirt").click();
    openPatternEdit(root, "woven front");
    await vi.waitFor(() => expect(root.querySelectorAll("#analysis-host svg [data-direct-handle]").length).toBeGreaterThan(2), { timeout: 8000 });
    q<SVGElement>(root, "#analysis-host svg [data-direct-handle]").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    const chest = q<HTMLInputElement>(root, 'input[data-field="chest"]');
    chest.value = String(Number(chest.value) + 2);
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await waitForPatternEdit(root, "rebase-required");
    q(root, "#journey-step-fit").click();
    q(root, "#journey-next").click();
    const correction = q<HTMLButtonElement>(root, "#journey-correction");
    expect(correction.textContent).toBe("Review pattern edit");
    expect(q(root, "#analysis-host").textContent).toContain("The pattern changed after you edited it. Changed inputs: measurements.chest.");
    expect(q<HTMLButtonElement>(root, "#export-svg").disabled).toBe(true);
    correction.click();
    await waitForPatternEdit(root, "rebase-required");
    root.remove();
  }, 90_000);

  it("asks before another garment replaces a pattern edit, while focus is on a drawing handle", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, "#garment-woven-shirt").click();
    openPatternEdit(root, "woven front");
    await vi.waitFor(() => expect(root.querySelectorAll("#analysis-host svg [data-direct-handle]").length).toBeGreaterThan(2), { timeout: 8000 });
    const handle = q<SVGElement>(root, "#analysis-host svg [data-direct-handle]");
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    const drawn = q<SVGElement>(root, "#analysis-host svg [data-direct-handle]");
    drawn.focus();
    expect(document.activeElement).toBe(drawn);
    expect(document.activeElement instanceof HTMLElement).toBe(false);
    q(root, "#garment-fitted").click();
    expect(q(root, "#switch-confirm-detail").textContent).toContain("removes the saved pattern edits");
    expect(q<HTMLElement>(root, "#switch-confirm").hidden).toBe(false);
    q(root, "#switch-confirm-cancel").click();
    expect(q<HTMLElement>(root, "#switch-confirm").hidden).toBe(true);
    expect(q(root, "#current-garment").textContent).toBe("Woven shirt");
    root.remove();
  }, 60000);

  it("keeps the garment off the body and the checks paused while a changed measurement is still being read against the edit", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root);
    root.querySelector<HTMLElement>("#welcome-skip")?.click();
    q(root, "#garment-woven-shirt").click();
    openPatternEdit(root, "woven front");
    await vi.waitFor(() => expect(root.querySelectorAll("#analysis-host svg [data-direct-handle]").length).toBeGreaterThan(2), { timeout: 8000 });
    q<SVGElement>(root, "#analysis-host svg [data-direct-handle]").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    const chest = q<HTMLInputElement>(root, 'input[data-field="chest"]');
    chest.value = String(Number(chest.value) + 2);
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector('[data-editor-validation="checking"]')).not.toBeNull();
    q(root, "#view-body").click();
    q(root, "#body-garment").click();
    expect(q(root, "[data-figure-garment-note]").textContent).toBe("The pattern cannot be drawn at this size yet, so the garment is not placed.");
    expect(root.querySelector("#canvas-host svg[data-figure] [data-figure-garment]")).toBeNull();
    q(root, "#view-check").click();
    expect(q(root, "[data-semantic-output-paused]").textContent).toContain("pattern edits need review before checks can run");
    expect(root.querySelector("[data-check-size-issue]")).toBeNull();
    q(root, "#view-pattern").click();
    await waitForPatternEdit(root, "rebase-required");
    root.remove();
  }, 90_000);
});

it("pauses an edited pattern on a draft fault, then recovers the same drawing and saved operation", async () => {
  const root = document.body.appendChild(document.createElement("div"));
  mountApp(root);
  root.querySelector<HTMLElement>("#welcome-skip")?.click();
  q(root, "#garment-woven-shirt").click();
  openPatternEdit(root, "woven front");
  await waitForPatternEdit(root, "valid");
  const control = q<HTMLInputElement>(root, 'input[data-editor-coordinate][data-editor-axis="x"][data-editor-handle-id*="/control/"]');
  control.value = String(Number(control.value) + 0.01);
  control.dispatchEvent(new Event("change", { bubbles: true }));
  expect(q(root, "[data-editor-feedback]").textContent).toBe("Edit saved.");
  const outline = () => q(root, "#analysis-host .pattern-block-control[aria-pressed=true] > path:not([stroke-dasharray])").getAttribute("d");
  const drawn = outline();
  const digest = vi.spyOn(webcrypto.subtle, "digest");
  try {
    q(root, "#view-pattern").click();
    expect(outline()).toBe(drawn);
    expect(digest).not.toHaveBeenCalled();
  } finally { digest.mockRestore(); }
  q(root, "#save-pattern").click();
  const savedEdits = () => JSON.parse(localStorage.getItem("patternworks_save_v1")!).semanticEdits;
  const original = savedEdits();
  expect(original.operations).toHaveLength(1);
  const chest = () => q<HTMLInputElement>(root, "input[data-field=chest]");
  const starting = chest().value;
  const changed = Number(starting) + 2;
  const draft = WOVEN_SHIRT.draft;
  const unreliable = vi.spyOn(WOVEN_SHIRT, "draft").mockImplementation((values, options) => {
    if (values.chest === changed) throw "The source draft failed";
    return draft(values, options);
  });
  const enter = (text: string): void => {
    const field = chest();
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  try {
    enter(String(changed));
    expect(root.textContent).toContain("This garment could not be opened. Choose it again from the garment catalog.");
    expect(root.querySelector("[data-render-failed]")).toBeNull();
    expect(root.querySelector("[data-direct-handle]")).toBeNull();
    expect(q<HTMLButtonElement>(root, "#export-svg").disabled).toBe(true);
    q(root, "#view-check").click();
    expect(q(root, "[data-semantic-output-paused]").textContent).toContain("pattern edits need review");
    const check = q(root, "#analysis-host").textContent;
    expect(check).toContain("This garment could not be opened. Choose it again from the garment catalog.");
    expect(check).not.toContain("all checks pass");
    expect(savedEdits()).toEqual(original);
  } finally {
    unreliable.mockRestore();
  }
  enter(starting);
  q(root, "#view-pattern").click();
  await waitForPatternEdit(root, "valid");
  expect(outline()).toBe(drawn);
  expect(savedEdits()).toEqual(original);
  expect(q<HTMLButtonElement>(root, "#editor-undo").disabled).toBe(false);
}, 90_000);
