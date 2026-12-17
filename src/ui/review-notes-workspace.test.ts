// @vitest-environment jsdom
// Layout-only cases: the controller is mocked so these prove where the one host
// goes. Native modal transaction state is proven by the controller tests and
// the browser recheck, not here.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createReviewNotesController } from "./review-notes-controller";
import { mountReviewNotesWorkspace } from "./review-notes-workspace";
const controller = vi.hoisted(() => ({ refresh: vi.fn(async () => {}), hasUnsavedChanges: vi.fn(), moveTo: vi.fn(), dispose: vi.fn() }));
vi.mock("./review-notes-controller", () => ({ createReviewNotesController: vi.fn((options: { host: HTMLElement }) => {
  controller.moveTo.mockImplementation((parent: HTMLElement) => { parent.append(options.host); });
  return controller;
}) }));
const originalWidth = Object.getOwnPropertyDescriptor(window, "innerWidth");
/** jsdom has no layout; only the width the workspace's resize handler reads is set. */
function setWidth(width: number): void {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}
function resizeTo(width: number): void {
  setWidth(width);
  window.dispatchEvent(new Event("resize"));
}
afterEach(() => {
  if (originalWidth) Object.defineProperty(window, "innerWidth", originalWidth);
  else delete (window as { innerWidth?: number }).innerWidth;
  document.body.innerHTML = ""; vi.clearAllMocks();
});
const mount = (desktop: HTMLElement) => mountReviewNotesWorkspace({ desktopParent: desktop, getContext: () => null, download: async () => true });
describe("notes workspace", () => {
  it("moves one host, preserving the focused draft and opening the relevant surface", async () => {
    resizeTo(1024);
    const desktop = document.createElement("div"), phone = document.createElement("div"), tab = document.createElement("button");
    tab.id = "notes-tab"; phone.setAttribute("aria-labelledby", tab.id); phone.hidden = true;
    tab.addEventListener("click", () => { phone.hidden = false; });
    document.body.append(desktop, tab, phone);
    const added = vi.spyOn(window, "addEventListener"), removed = vi.spyOn(window, "removeEventListener");
    const workspace = mount(desktop);
    await workspace.refresh(); expect(controller.refresh).toHaveBeenCalledOnce();
    const details = desktop.querySelector("details")!; details.open = true;
    const input = document.createElement("textarea"); input.value = "draft text"; workspace.host.append(input); input.focus(); input.setSelectionRange(2, 5);
    workspace.attachPhonePanel(phone); expect(details.contains(workspace.host)).toBe(true);
    resizeTo(760);
    expect(phone.hidden).toBe(false); expect(phone.contains(workspace.host)).toBe(true); expect(document.activeElement).toBe(input);
    expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(["draft text", 2, 5]);
    details.open = false; resizeTo(761);
    expect(details.open).toBe(true); expect(details.contains(workspace.host)).toBe(true); expect(document.activeElement).toBe(input);
    const marker = document.createElement("span"); details.append(marker);
    resizeTo(1200);
    expect(marker.previousElementSibling).toBe(workspace.host);
    expect(details.querySelectorAll(":scope > div")).toHaveLength(1); expect(phone.childElementCount).toBe(0);
    const resizeHandler = added.mock.calls.find(([type]) => type === "resize")![1];
    workspace.attachPhonePanel(null); workspace.dispose(); workspace.dispose();
    expect(controller.dispose).toHaveBeenCalledOnce(); expect(desktop.querySelector("details")).toBeNull();
    expect(removed.mock.calls.filter(([type]) => type === "resize")).toEqual([["resize", resizeHandler]]);
    workspace.attachPhonePanel(phone); resizeTo(390);
    expect(workspace.host.isConnected).toBe(false); expect(controller.moveTo).not.toHaveBeenCalled();
    added.mockRestore(); removed.mockRestore();
  });
});

it("reads the viewport before the controller mounts its listeners", () => {
  Object.defineProperty(window, "innerWidth", { configurable: true, get: () => { throw new Error("viewport unavailable"); } });
  const desktop = document.createElement("div"); document.body.append(desktop);
  expect(() => mount(desktop)).toThrow("viewport unavailable");
  expect(createReviewNotesController).not.toHaveBeenCalled();
});

it("keeps a focused note visible if a hidden phone panel cannot be selected", () => {
  setWidth(390);
  const desktop = document.createElement("div"), panel = document.createElement("div");
  panel.hidden = true; document.body.append(desktop, panel);
  const w = mount(desktop);
  desktop.querySelector("details")!.open = true;
  const button = document.createElement("button"); w.host.append(button); button.focus();
  w.attachPhonePanel(panel); expect(desktop.contains(w.host)).toBe(true);
  panel.setAttribute("aria-labelledby", "missing"); resizeTo(390); expect(desktop.contains(w.host)).toBe(true);
  panel.hidden = false; resizeTo(390); expect(panel.contains(w.host)).toBe(true); expect(document.activeElement).toBe(button);
  w.dispose(); w.attachPhonePanel(null);
});

it("moves an unfocused host and keeps input selections when switching back", () => {
  setWidth(390);
  const desktop = document.createElement("div"), panel = document.createElement("div"); document.body.append(desktop, panel);
  const w = mount(desktop);
  w.attachPhonePanel(panel); expect(panel.contains(w.host)).toBe(true);
  const input = document.createElement("input"); input.value = "abcdef"; w.host.append(input); input.focus(); input.setSelectionRange(1, 4);
  resizeTo(1024); expect(desktop.contains(w.host)).toBe(true); expect([input.selectionStart, input.selectionEnd]).toEqual([1, 4]);
  const number = document.createElement("input"); number.type = "number"; w.host.append(number); number.focus();
  resizeTo(390); expect(panel.contains(w.host)).toBe(true); expect(document.activeElement).toBe(number);
  w.dispose();
});

it("moves a pending native confirmation through its controller after selecting phone Notes", () => {
  setWidth(390);
  const desktop = document.createElement("div"), phone = document.createElement("div"), tab = document.createElement("button");
  tab.id = "phone-notes-tab"; phone.hidden = true; phone.setAttribute("aria-labelledby", tab.id);
  tab.addEventListener("click", () => { phone.hidden = false; });
  document.body.append(desktop, tab, phone);
  const w = mount(desktop);
  const details = desktop.querySelector("details")!;
  const dialog = document.createElement("dialog"); dialog.setAttribute("open", ""); w.host.append(dialog);
  w.attachPhonePanel(phone);
  expect(phone.hidden).toBe(false); expect(phone.contains(w.host)).toBe(true);
  expect(controller.moveTo).toHaveBeenCalledTimes(1);
  expect(controller.moveTo.mock.calls[0]).toHaveLength(1);
  expect(controller.moveTo.mock.calls[0]![0]).toBe(phone);
  expect(dialog.open).toBe(true);
  resizeTo(1024);
  expect(controller.moveTo).toHaveBeenCalledTimes(2);
  expect(controller.moveTo.mock.calls[1]).toHaveLength(1);
  expect(controller.moveTo.mock.calls[1]![0]).toBe(details);
  expect(details.contains(w.host)).toBe(true);
  w.dispose();
});

it("reopens desktop details when an open dialog returns after focus left the host", () => {
  setWidth(390);
  const desktop = document.createElement("div"), phone = document.createElement("div"), outside = document.createElement("button");
  document.body.append(desktop, phone, outside);
  const w = mount(desktop);
  const details = desktop.querySelector("details")!;
  w.attachPhonePanel(phone);
  const dialog = document.createElement("dialog"); dialog.setAttribute("open", ""); w.host.append(dialog);
  outside.focus();
  expect(document.activeElement).toBe(outside);
  expect(w.host.contains(document.activeElement)).toBe(false);
  resizeTo(1024);
  expect(details.open).toBe(true);
  expect(controller.moveTo).toHaveBeenCalledTimes(1);
  expect(controller.moveTo.mock.calls[0]).toHaveLength(1);
  expect(controller.moveTo.mock.calls[0]![0]).toBe(details);
  expect(details.contains(w.host)).toBe(true);
  expect(dialog.open).toBe(true);
  w.dispose();
});
