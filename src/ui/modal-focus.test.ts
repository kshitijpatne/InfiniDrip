// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { activateModalFocus } from "./modal-focus";

const disposers: Array<() => void> = [];

afterEach(() => {
  disposers.splice(0).forEach((dispose) => dispose());
  document.body.innerHTML = "";
});

function mount(panelMarkup: string, panelTag = "div"): {
  root: HTMLElement;
  panel: HTMLElement;
  trigger: HTMLButtonElement;
  byId: <T extends HTMLElement = HTMLElement>(id: string) => T;
} {
  document.body.innerHTML =
    `<button id="outside-root">Elsewhere</button>` +
    `<div id="root"><header id="header"><button id="trigger">Load</button></header>` +
    `<main id="main"><aside id="aside"><input id="bg-input"></aside>` +
    `<section id="host"><div id="already-inert" inert><button>Old</button></div>` +
    `<${panelTag} id="panel">${panelMarkup}</${panelTag}><p id="after-panel">Note</p></section></main>` +
    `<footer id="footer"></footer></div>`;
  const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
  const trigger = byId<HTMLButtonElement>("trigger");
  trigger.focus();
  return { root: byId("root"), panel: byId("panel"), trigger, byId };
}

function activate(options: Parameters<typeof activateModalFocus>[0]): () => void {
  const dispose = activateModalFocus(options);
  disposers.push(dispose);
  return dispose;
}

function press(key: string, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
}

const CONFIRM =
  `<h2 id="title">Replace this workspace?</h2><p>Body</p>` +
  `<button id="keep" type="button">Keep editing</button><button id="accept" type="button">Load saved workspace</button>`;

describe("activateModalFocus", () => {
  it("inerts only background subtrees on the panel's ancestor path and restores them exactly", () => {
    const { root, panel, trigger, byId } = mount(CONFIRM);
    const dispose = activate({ panel, root, initialFocus: byId("keep"), returnFocus: trigger, onCancel: vi.fn() });

    const inert = (id: string): boolean => byId(id).hasAttribute("inert");
    expect(["header", "aside", "after-panel", "footer", "already-inert"].map(inert)).toEqual([true, true, true, true, true]);
    expect(["panel", "host", "main", "root", "keep"].map(inert)).toEqual([false, false, false, false, false]);
    expect(byId("outside-root").hasAttribute("inert")).toBe(false);

    dispose();
    expect(["header", "aside", "after-panel", "footer"].map(inert)).toEqual([false, false, false, false]);
    expect(inert("already-inert")).toBe(true);
  });

  it("starts on the safe control and wraps Tab and Shift+Tab at the edges only", () => {
    const { root, panel, trigger, byId } = mount(CONFIRM);
    activate({ panel, root, initialFocus: byId("keep"), returnFocus: trigger, onCancel: vi.fn() });
    expect(document.activeElement).toBe(byId("keep"));

    const middle = press("Tab");
    expect(middle.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId("keep"));

    byId("accept").focus();
    expect(press("Tab").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("keep"));
    expect(press("Tab", true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("accept"));
    expect(press("Tab", true).defaultPrevented).toBe(false);
  });

  it("gives a heading a temporary programmatic focus stop outside the Tab sequence", () => {
    const { root, panel, trigger, byId } = mount(CONFIRM);
    const title = byId("title");
    const dispose = activate({ panel, root, initialFocus: title, returnFocus: trigger, onCancel: vi.fn() });
    expect(document.activeElement).toBe(title);
    expect(title.getAttribute("tabindex")).toBe("-1");

    press("Tab");
    expect(document.activeElement).toBe(byId("keep"));
    title.focus();
    press("Tab", true);
    expect(document.activeElement).toBe(byId("accept"));

    dispose();
    expect(title.hasAttribute("tabindex")).toBe(false);
  });

  it("keeps a caller-owned tabindex on the initial focus target", () => {
    const { root, panel, trigger, byId } = mount(`<h2 id="title" tabindex="-1">Title</h2>`);
    const dispose = activate({ panel, root, initialFocus: byId("title"), returnFocus: trigger, onCancel: vi.fn() });
    dispose();
    expect(byId("title").getAttribute("tabindex")).toBe("-1");
  });

  it("keeps focus inside a panel with no controls", () => {
    const { root, panel, trigger, byId } = mount(`<h2 id="title">History</h2><p>No entries.</p>`);
    activate({ panel, root, initialFocus: byId("title"), returnFocus: trigger, onCancel: vi.fn() });

    expect(press("Tab").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("title"));
    expect(press("Tab", true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("title"));

    // Clicking non-focusable panel text leaves focus on the document body.
    byId("title").blur();
    expect(document.activeElement).toBe(document.body);
    expect(press("Tab").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byId("title"));
  });

  it("recomputes controls on each Tab, skipping disabled, hidden and non-tabbable ones", () => {
    // Every excluded candidate sits outside the real first/last stops, so any
    // one being counted would change the wrap target observed below.
    const { root, panel, trigger, byId } = mount(
      `<button disabled>Off</button><fieldset disabled><input></fieldset>` +
        `<div hidden><button>Hidden</button></div>` +
        `<button id="first">First</button><div id="list"><textarea id="note"></textarea></div>` +
        `<div style="display:none"><a href="#x">Link</a></div>` +
        `<button tabindex="-1">Skip</button><input type="hidden"><span>Text</span>`,
    );
    activate({ panel, root, initialFocus: byId("first"), returnFocus: trigger, onCancel: vi.fn() });

    byId("note").focus();
    press("Tab");
    expect(document.activeElement).toBe(byId("first"));
    press("Tab", true);
    expect(document.activeElement).toBe(byId("note"));

    const added = document.createElement("select");
    byId("list").append(added);
    byId("first").focus();
    press("Tab", true);
    expect(document.activeElement).toBe(added);

    added.disabled = true;
    byId("first").focus();
    press("Tab", true);
    expect(document.activeElement).toBe(byId("note"));
  });

  it.each(["note", "keep"])("calls onCancel once per Escape from the %s control", (id) => {
    const { root, panel, trigger, byId } = mount(`<textarea id="note"></textarea>${CONFIRM}`);
    const onCancel = vi.fn();
    activate({ panel, root, initialFocus: byId("keep"), returnFocus: trigger, onCancel });
    byId(id).focus();

    expect(press("Escape").defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
    press("Escape");
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(press("Enter").defaultPrevented).toBe(false);
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(byId(id));
  });

  it("pulls focus that reaches the background or outside the root back into the panel", () => {
    const { root, panel, trigger, byId } = mount(CONFIRM);
    activate({ panel, root, initialFocus: byId("keep"), returnFocus: trigger, onCancel: vi.fn() });

    byId("bg-input").focus();
    expect(document.activeElement).toBe(byId("keep"));
    byId("outside-root").focus();
    expect(document.activeElement).toBe(byId("keep"));
    byId("accept").focus();
    expect(document.activeElement).toBe(byId("accept"));
  });

  it("routes a native dialog close request to onCancel without letting the dialog close itself", () => {
    const { root, panel, trigger, byId } = mount(`<h2 id="title">History</h2><input id="file" type="file">`, "dialog");
    panel.setAttribute("open", "");
    const onCancel = vi.fn();
    activate({ panel, root, initialFocus: byId("title"), returnFocus: trigger, onCancel });

    const fileCancel = new Event("cancel", { bubbles: true, cancelable: true });
    byId("file").dispatchEvent(fileCancel);
    expect(fileCancel.defaultPrevented).toBe(false);
    expect(onCancel).not.toHaveBeenCalled();

    const closeRequest = new Event("cancel", { cancelable: true });
    panel.dispatchEvent(closeRequest);
    expect(closeRequest.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(panel.hasAttribute("open")).toBe(true);
  });

  it("returns focus to a connected trigger once and then stops handling keys and focus", () => {
    const { root, panel, trigger, byId } = mount(CONFIRM);
    const onCancel = vi.fn();
    const dispose = activate({ panel, root, initialFocus: byId("keep"), returnFocus: trigger, onCancel });

    dispose();
    expect(document.activeElement).toBe(trigger);
    byId("bg-input").focus();
    dispose();
    expect(document.activeElement).toBe(byId("bg-input"));

    byId("accept").focus();
    expect(press("Escape").defaultPrevented).toBe(false);
    expect(press("Tab").defaultPrevented).toBe(false);
    expect(onCancel).not.toHaveBeenCalled();
    const closeRequest = new Event("cancel", { cancelable: true });
    panel.dispatchEvent(closeRequest);
    expect(closeRequest.defaultPrevented).toBe(false);
  });

  it.each([
    ["a detached trigger", (trigger: HTMLElement) => { trigger.remove(); return trigger; }],
    ["no trigger", () => null],
  ])("leaves focus in place on disposal with %s", (_label, returnTarget) => {
    const { root, panel, trigger, byId } = mount(CONFIRM);
    const dispose = activate({ panel, root, initialFocus: byId("keep"), returnFocus: returnTarget(trigger), onCancel: vi.fn() });
    byId("accept").focus();

    dispose();
    expect(document.activeElement).toBe(byId("accept"));
    expect(byId("header").hasAttribute("inert")).toBe(false);
  });
});
