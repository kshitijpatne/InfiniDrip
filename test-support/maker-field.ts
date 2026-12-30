import { expect } from "vitest";

/** Reach a field via its maker-facing stage and measurement-group controls. */
export function showField(root: HTMLElement, input: HTMLInputElement): void {
  const page = input.closest<HTMLFieldSetElement>("fieldset[data-control-page]")!;
  const stage = page.dataset.controlStage!;
  const shell = root.querySelector<HTMLElement>("#infini-shell")!;
  if (shell.dataset.stage !== stage) root.querySelector<HTMLButtonElement>("#journey-step-" + stage)!.click();
  expect(shell.dataset.stage).toBe(stage);
  if (page.hidden) {
    const select = root.querySelector<HTMLSelectElement>("#control-page-select")!;
    select.value = page.dataset.controlPage!;
    expect(select.selectedOptions).toHaveLength(1);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }
  expect(root.contains(input)).toBe(true);
  expect(root.contains(page)).toBe(true);
  expect(input.closest("[hidden]")).toBeNull();
  expect(input.disabled).toBe(false);
}

export function commitField(root: HTMLElement, input: HTMLInputElement, value: string): void {
  showField(root, input);
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.blur();
}
