// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import {
  webcrypto,
  IDBFactory,
  mount,
  mountApp,
  unmountApp,
  openProjectWorkflow,
  productionPackOutput,
} from "./app.test-support";

type Workflow = Awaited<ReturnType<typeof openProjectWorkflow>>;

async function withGeneratedPack(name: string, run: (root: HTMLDivElement, workflow: Workflow) => Promise<void>): Promise<void> {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: `${name}-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage,
    idFactory: () => webcrypto.randomUUID(),
    now: () => "2026-10-29T06:00:00.000Z",
  });
  const root = document.createElement("div");
  document.body.append(root);
  try {
    mountApp(root, { projectWorkflow: workflow });
    root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
    await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());
    await run(root, workflow);
  } finally {
    unmountApp();
    workflow.close();
    root.remove();
    vi.unstubAllGlobals();
    localStorage.clear();
  }
}

const opener = (root: HTMLElement): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>('[data-production-pack-action="read"]');
const reader = (root: HTMLElement): HTMLDialogElement | null =>
  root.querySelector<HTMLDialogElement>("#production-pack-reader");
const pressEscape = (): void => {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
};

describe("production-pack reader", () => {
  it("keeps portal actions available after a compact resize and restores the reader on repeated close", async () => {
    const width = Object.getOwnPropertyDescriptor(window, "innerWidth")!;
    try {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
      await withGeneratedPack("app-pack-reader-compact", async (root) => {
        const read = opener(root)!;
        const host = root.querySelector("#production-pack-host")!;
        const dialog = reader(root)!;
        expect(host.contains(dialog)).toBe(true);
        read.focus();
        read.click();
        expect(dialog.open).toBe(true);
        expect(dialog.closest("#studio-inspector")).toBeNull();
        const portal = dialog.parentElement!;
        expect(portal.parentElement).toBe(root);
        expect(portal.classList.contains("tech-pack-presentation")).toBe(true);

        Object.defineProperty(window, "innerWidth", { configurable: true, value: 900 });
        window.dispatchEvent(new Event("resize"));
        // The stylesheet hides the inspector for this pane at compact widths;
        // jsdom does not evaluate that media query.
        expect(root.dataset.narrowPane).toBe("pattern");
        expect(dialog.open).toBe(true);
        expect(dialog.closest("[hidden], [inert]")).toBeNull();
        dialog.querySelector<HTMLButtonElement>('[data-pack-reader-jump="sources-open-items"]')!.click();
        expect(document.activeElement).toBe(dialog.querySelector("#production-pack-section-sources-open-items"));
        const table = dialog.querySelector<HTMLDivElement>(".tech-pack-open-table-wrap")!;
        Object.defineProperty(table, "scrollWidth", { configurable: true, value: 560 });
        Object.defineProperty(table, "clientWidth", { configurable: true, value: 300 });
        dialog.querySelector<HTMLButtonElement>('[data-pack-table-scroll="end"]')!.click();
        expect(table.scrollLeft).toBe(260);
        dialog.querySelector<HTMLButtonElement>('[data-pack-table-scroll="start"]')!.click();
        expect(table.scrollLeft).toBe(0);

        pressEscape();
        expect(dialog.open).toBe(false);
        expect(host.contains(dialog)).toBe(true);
        expect(portal.isConnected).toBe(false);
        expect(root.dataset.narrowPane).toBe("controls");
        expect(root.querySelector("[inert]")).toBeNull();
        expect(document.activeElement).toBe(read);
        read.click();
        expect(dialog.open).toBe(true);
        expect(dialog.closest("#studio-inspector")).toBeNull();
        dialog.querySelector<HTMLButtonElement>('[data-production-pack-reader="close"]')!.click();
        expect(host.contains(dialog)).toBe(true);
        expect(root.querySelectorAll(":scope > .tech-pack-presentation")).toHaveLength(0);
        expect(root.querySelector("[inert]")).toBeNull();
        expect(document.activeElement).toBe(read);
      });
    } finally {
      Object.defineProperty(window, "innerWidth", width);
      window.dispatchEvent(new Event("resize"));
    }
  }, 20_000);

  it("closes on entering phone layout and reopens the same generated pack on desktop", async () => {
    const width = Object.getOwnPropertyDescriptor(window, "innerWidth")!;
    try {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
      await withGeneratedPack("app-pack-reader-phone", async (root) => {
        const read = opener(root)!;
        const dialog = reader(root)!;
        const snapshot = dialog.textContent;
        read.click();
        expect(dialog.open).toBe(true);
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
        window.dispatchEvent(new Event("resize"));
        const selectedTab = root.querySelector<HTMLElement>(".phone-workspace [role='tab'][aria-selected='true']")!;
        expect(selectedTab.textContent).toContain("Review");
        expect(document.activeElement).toBe(selectedTab);
        expect(dialog.open).toBe(false);
        expect(root.querySelector("#production-pack-host")!.contains(dialog)).toBe(true);
        expect(root.querySelector("[inert]")).toBeNull();
        expect(root.querySelectorAll(":scope > .tech-pack-presentation")).toHaveLength(0);

        Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
        window.dispatchEvent(new Event("resize"));
        expect(opener(root)).toBe(read);
        read.click();
        expect(dialog.open).toBe(true);
        expect(dialog.textContent).toBe(snapshot);
        pressEscape();
      });
    } finally {
      Object.defineProperty(window, "innerWidth", width);
      window.dispatchEvent(new Event("resize"));
    }
  }, 20_000);

  it("opens the generated pack in a contained modal, jumps to sections and returns focus on Escape or Close", async () => {
    await withGeneratedPack("app-pack-reader", async (root) => {
      const read = opener(root)!;
      expect(read.textContent).toBe("Read production pack");
      // The Tee's saved-version reader (DZ-05) shares the reader styles; one production-pack reader stays.
      expect(root.querySelectorAll("dialog.tech-pack-reader:not(.tech-pack-version-reader)")).toHaveLength(1);
      expect(reader(root)!.hasAttribute("open")).toBe(false);
      const ids = [...root.querySelectorAll("[id]")].map((element) => element.id);
      expect(new Set(ids).size).toBe(ids.length);

      read.focus();
      read.click();
      const dialog = reader(root)!;
      expect(dialog.hasAttribute("open")).toBe(true);
      expect(document.activeElement).toBe(dialog.querySelector("#production-pack-reader-title"));
      expect(dialog.closest("[inert]")).toBeNull();
      expect(read.closest("[inert]")).not.toBeNull();
      expect(root.querySelector("#production-pack-import-review-host")!.closest("[inert]")).not.toBeNull();
      const closeButton = dialog.querySelector<HTMLButtonElement>('[data-production-pack-reader="close"]')!;
      closeButton.focus();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
      expect(dialog.contains(document.activeElement)).toBe(true);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
      expect(document.activeElement).toBe(closeButton);
      // A repeated programmatic open is ignored rather than stacking traps.
      read.click();

      const jumps = [...dialog.querySelectorAll<HTMLButtonElement>("[data-pack-reader-jump]")];
      expect(jumps.map((jump) => jump.dataset.packReaderJump))
        .toEqual([...dialog.querySelectorAll<HTMLElement>("[data-pack-section]")].map((section) => section.dataset.packSection));
      const openItems = jumps.find((jump) => jump.dataset.packReaderJump === "sources-open-items")!;
      openItems.click();
      expect(document.activeElement).toBe(dialog.querySelector("#production-pack-section-sources-open-items"));
      expect(document.activeElement!.textContent).toBe("Sources and open items");
      const unknownJump = document.createElement("button");
      unknownJump.dataset.packReaderJump = "not-a-section";
      dialog.querySelector("nav ol")!.append(unknownJump);
      unknownJump.click();
      expect(document.activeElement).toBe(dialog.querySelector("#production-pack-section-sources-open-items"));

      pressEscape();
      expect(dialog.hasAttribute("open")).toBe(false);
      expect(document.activeElement).toBe(read);
      expect(root.querySelector("[inert]")).toBeNull();

      read.click();
      expect(dialog.hasAttribute("open")).toBe(true);
      dialog.querySelector<HTMLButtonElement>('[data-production-pack-reader="close"]')!.click();
      expect(dialog.hasAttribute("open")).toBe(false);
      expect(document.activeElement).toBe(read);
      // Close without an open reader and Escape after closing are no-ops.
      dialog.querySelector<HTMLButtonElement>('[data-production-pack-reader="close"]')!.click();
      pressEscape();
      expect(document.activeElement).toBe(read);
      expect(root.querySelector('[data-production-pack-download="pdf"]')).not.toBeNull();
      expect(root.querySelector('[data-production-pack-download="archive"]')).not.toBeNull();
    });
  }, 20_000);

  it("uses the native modal dialog when the browser supports it", async () => {
    const showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
    const close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: showModal });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: close });
    try {
      await withGeneratedPack("app-pack-reader-native", async (root) => {
        const read = opener(root)!;
        read.click();
        expect(showModal).toHaveBeenCalledOnce();
        expect(reader(root)!.open).toBe(true);
        pressEscape();
        expect(close).toHaveBeenCalledOnce();
        expect(reader(root)!.open).toBe(false);
        expect(document.activeElement).toBe(read);
      });
    } finally {
      delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
      delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
    }
  }, 20_000);

  it("closes the reader with a focused stale status when the saved revision changes while reading", async () => {
    await withGeneratedPack("app-pack-reader-stale", async (root, workflow) => {
      opener(root)!.click();
      expect(reader(root)!.hasAttribute("open")).toBe(true);
      const current = workflow.snapshot.activeStyle.techPack;
      await workflow.saveActiveTechPack({
        ...current,
        cover: {
          ...current.cover,
          styleName: {
            ...current.cover.styleName,
            value: "Changed while reading",
            provenance: "USER_CAPTURED",
            evidenceStatus: "UNCONFIRMED",
            validationStatus: "VALID",
            method: "synthetic S1230 test value",
            capturedBy: "S1230 reader test",
            capturedAt: "2026-10-29T06:00:00.000Z",
            unresolvedReason: null,
            nextAction: null,
          },
        },
      });
      window.dispatchEvent(new Event("focus"));
      await vi.waitFor(() => expect(root.querySelector('#production-pack-host [role="alert"]')?.textContent)
        .toContain("saved version changed"));
      expect(reader(root)).toBeNull();
      expect(opener(root)).toBeNull();
      expect(root.querySelector(".tech-pack-ready")).toBeNull();
      expect(root.querySelector("[inert]")).toBeNull();
      expect(document.activeElement).toBe(root.querySelector('#production-pack-host [role="alert"]'));
      expect(root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.disabled).toBe(true);
    });
  }, 20_000);

  it("closes the reader when a section change rerenders the panel, and has no reader while generating or after a failure", async () => {
    await withGeneratedPack("app-pack-reader-rerender", async (root) => {
      opener(root)!.click();
      const preset = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      preset.value = "measurements-qa";
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      expect(reader(root)).toBeNull();
      expect(root.querySelector("[inert]")).toBeNull();
      expect(document.activeElement).toBe(root.querySelector('#production-pack-host [role="alert"]'));
      expect(document.activeElement!.textContent).toContain("new sections");

      const failure = vi.spyOn(productionPackOutput, "createProductionPackOutputs")
        .mockRejectedValueOnce(new Error("Synthetic <b>renderer</b> failure."));
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      expect(root.querySelector('#production-pack-host [aria-busy="true"]')).not.toBeNull();
      expect(opener(root)).toBeNull();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("The preview could not be made"));
      failure.mockRestore();
      expect(root.querySelector("#production-pack-host b")).toBeNull();
      expect(opener(root)).toBeNull();
      expect(reader(root)).toBeNull();
    });
  }, 20_000);

  it("releases the reader's focus trap and background isolation on unmount", async () => {
    await withGeneratedPack("app-pack-reader-unmount", async (root) => {
      opener(root)!.click();
      expect(root.querySelector("[inert]")).not.toBeNull();
      unmountApp();
      expect(root.querySelector("[inert]")).toBeNull();
      expect(reader(root)!.hasAttribute("open")).toBe(false);
      const outside = document.createElement("button");
      document.body.append(outside);
      outside.focus();
      pressEscape();
      expect(document.activeElement).toBe(outside);
      outside.remove();
    });
  }, 20_000);

  it("ignores a forged reader action when no generated snapshot exists", () => {
    const root = mount();
    const panel = root.querySelector<HTMLElement>("#production-pack-host")!;
    expect(opener(root)).toBeNull();
    const forged = document.createElement("button");
    forged.dataset.productionPackAction = "read";
    panel.append(forged);
    const text = document.createTextNode("Reader");
    forged.append(text);
    panel.addEventListener("click", (event) => event.stopPropagation(), { once: true });
    text.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    forged.click();
    expect(root.querySelector("dialog[open]")).toBeNull();
    expect(root.querySelector("[inert]")).toBeNull();
  });
});
