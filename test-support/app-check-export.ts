// Shared mounted harness for the app-check-export test files (split by describe so each
// file runs in its own isolated worker). Holds fixtures and hooks only; no assertions about
// product behaviour live here.
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { mountApp, unmountApp } from "../src/ui/app";
import { STANDARD_M } from "../src/drafting";
import { DEFAULT_APPEARANCE } from "../src/ui/appearance";
import { serialize, DEFAULT_WORKSPACE } from "../src/ui/persist";
import { openProjectWorkflow, type ProjectWorkflow } from "../src/ui/project-workflow";

export const roots: HTMLElement[] = [];

export function mount(options?: Parameters<typeof mountApp>[1]): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root, options);
  roots.push(root);
  return root;
}
export const get = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T =>
  root.querySelector<Element>(selector) as T;
export const click = (root: ParentNode, selector: string): void => { get<HTMLElement>(root, selector).click(); };
export const edit = (root: HTMLElement, selector: string, value: string): void => {
  const input = get<HTMLInputElement>(root, selector);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
export const ease = (root: HTMLElement, value: string): void => edit(root, '#controls-panel input[data-field="ease"]', value);
export const next = (root: HTMLElement): void => click(root, "#journey-next");
export const stage = (root: HTMLElement): string => get(root, "#infini-shell").dataset.stage!;
export const verdict = (root: HTMLElement): HTMLElement => get(root, "#output-verdict");
export const rows = (root: HTMLElement, kind: string): string[] =>
  [...root.querySelectorAll(`#output-body [data-output-kind="${kind}"] p`)].map((row) => row.textContent!);
export const buttons = (root: HTMLElement): HTMLButtonElement[] =>
  [...root.querySelectorAll<HTMLButtonElement>('#export-host button[id^="export-"]')];
export const enabledExports = (root: HTMLElement): string[] => buttons(root).filter((button) => !button.disabled).map((button) => button.id);
export const result = (root: HTMLElement, id: string): string => root.querySelector(`[data-export-result="${id}"]`)?.textContent ?? "";
/** The words a screen reader gets as a control's description, from the ids it names. */
export const described = (root: HTMLElement, id: string): string =>
  (get(root, `#${id}`).getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean)
    .map((target) => get(root, `#${target}`).textContent).join(" ");
export const blockedReason = (root: HTMLElement): string => get(root, "#export-blocked-reason").textContent!;

export function teeAtStyle(options?: Parameters<typeof mountApp>[1]): HTMLElement {
  const root = mount(options);
  click(root, "#garment-tee");
  click(root, "#journey-step-fit");
  return root;
}
/** A saved logo wider than the Tee: advice that never blocks a file. */
export function teeWithWideLogo(): HTMLElement {
  localStorage.setItem("patternworks_save_v1", serialize(STANDARD_M, "#3A4150", {}, DEFAULT_WORKSPACE, DEFAULT_APPEARANCE, {
    "tee/Classic tee": { styleName: "Classic tee", placements: [{
      id: "logo", kind: "print", pieceRole: "front", widthCm: 60, heightCm: 20,
      transform: { dx: -14, dy: -18, scale: 1, rotationDeg: 0 }, zOrder: 0, sourceName: "",
    }] },
  }));
  return teeAtStyle();
}
export function teeAtExport(options?: Parameters<typeof mountApp>[1]): HTMLElement {
  const root = teeAtStyle(options);
  next(root);
  next(root);
  expect(stage(root)).toBe("output");
  return root;
}

/** Every Blob a download handed to URL.createObjectURL since the test began. */
export const blobs: Blob[] = [];
const created = URL.createObjectURL;
const revoked = URL.revokeObjectURL;

export async function openTeeWorkflow(): Promise<ProjectWorkflow> {
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  return openProjectWorkflow({
    repositoryOptions: { name: `tee-output-${Date.now()}-${Math.random()}`, factory: new IDBFactory(),
      crypto: webcrypto as unknown as Crypto },
    storage: localStorage,
    now: () => "2026-11-30T00:00:00.000Z",
  });
}

/**
 * Registers the shared reset for one test file and returns the project-backed Tee helpers.
 * The file owns its own `workflow` variable; this reaches it through `slot`.
 */
export function useCheckExportHarness(slot: { get(): ProjectWorkflow | null; set(next: ProjectWorkflow | null): void }) {
  beforeEach(() => {
    localStorage.clear();
    blobs.length = 0;
    URL.createObjectURL = vi.fn((blob: Blob) => { blobs.push(blob); return "blob:tee"; });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  });
  afterEach(() => {
    unmountApp();
    roots.splice(0).forEach((root) => root.remove());
    slot.get()?.close();
    slot.set(null);
    URL.createObjectURL = created;
    URL.revokeObjectURL = revoked;
    delete window.electronAPI;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  async function projectTee(): Promise<HTMLElement> {
    slot.set(await openTeeWorkflow());
    const root = teeAtStyle({ projectWorkflow: slot.get()! });
    await vi.waitFor(() => expect(get(root, "#project-persistence-state").textContent).toBeTruthy());
    return root;
  }
  async function savedProjectTee(): Promise<HTMLElement> {
    const root = await projectTee();
    const workflow = slot.get();
    const status = get<HTMLElement>(root, "#project-persistence-state");
    expect(status.textContent).toBe("Unsaved changes");
    const initial = workflow!.snapshot.activeStyle;
    click(root, "#save-pattern");
    await vi.waitFor(() => expect(status.dataset.state).toBe("saved"), { timeout: 20_000 });
    const loaded = await workflow!.repository.readActiveProject();
    expect(loaded?.activeStyle.design).toEqual(initial.design);
    expect(loaded?.styleRevisions.find((row) => row.revisionId === loaded.activeStyle.revisionHeadId)?.revisionNumber).toBe(1);
    return root;
  }
  return { projectTee, savedProjectTee };
}
