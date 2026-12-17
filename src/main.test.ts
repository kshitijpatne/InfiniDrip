// @vitest-environment jsdom
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createIndexedDbArtworkStore } from "./surface/artwork-store";
import { PROJECT_DATABASE_NAME, PROJECT_DATABASE_VERSION } from "./ui/project-repository";
import type { ProjectWorkflow } from "./ui/project-workflow";

// The real openProjectWorkflow and IndexedDB repository run; only the studio mount is
// replaced so these tests observe the entry's boot and recovery wiring.
const ui = vi.hoisted(() => ({ mountApp: vi.fn() }));
vi.mock("./ui", () => ({
  defaultArtworkAssetStore: () => createIndexedDbArtworkStore(globalThis.indexedDB),
  mountApp: ui.mountApp,
}));

interface Mounted { readonly projectWorkflow: ProjectWorkflow }

const opened: ProjectWorkflow[] = [];

function installIndexedDb(): IDBFactory {
  const factory = new IDBFactory();
  vi.spyOn(factory, "deleteDatabase");
  globalThis.indexedDB = factory;
  return factory;
}

async function bootEntry(): Promise<HTMLDivElement> {
  document.body.innerHTML = `<div id="app"></div>`;
  const root = document.querySelector<HTMLDivElement>("#app")!;
  await import("./main");
  return root;
}

function retryButton(root: HTMLElement): HTMLButtonElement {
  return root.querySelector<HTMLButtonElement>(".startup-recovery-retry")!;
}

beforeEach(() => {
  vi.resetModules();
  ui.mountApp.mockReset();
  ui.mountApp.mockImplementation((root: HTMLElement, options: Mounted) => {
    opened.push(options.projectWorkflow);
    root.innerHTML = `<div id="infini-shell"></div>`;
  });
});

afterEach(() => {
  for (const workflow of opened.splice(0)) workflow.close();
  Reflect.deleteProperty(globalThis, "indexedDB");
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("browser entry startup", () => {
  it("throws the existing programming error when the application host is missing", async () => {
    document.body.innerHTML = "";
    await expect(import("./main")).rejects.toThrow("InfiniDrip application host is missing.");
    expect(ui.mountApp).not.toHaveBeenCalled();
  });

  it("opens the real local project and mounts the studio once", async () => {
    const factory = installIndexedDb();
    const root = await bootEntry();
    await vi.waitFor(() => expect(ui.mountApp).toHaveBeenCalledTimes(1));
    expect(ui.mountApp).toHaveBeenCalledWith(root, expect.objectContaining({
      projectWorkflow: expect.objectContaining({ reload: expect.any(Function), close: expect.any(Function) }),
      artworkAssetStore: expect.any(Object),
    }));
    expect(root.querySelector(".startup-recovery")).toBeNull();
    expect(root.querySelector("#infini-shell")).not.toBeNull();
    expect(factory.deleteDatabase).not.toHaveBeenCalled();

    // A newer connection elsewhere releases this one and flags the change for the studio.
    const newer = factory.open(PROJECT_DATABASE_NAME, PROJECT_DATABASE_VERSION + 1);
    newer.onsuccess = () => newer.result.close();
    await vi.waitFor(() => expect(root.dataset.projectStorageChanged).toBe("true"));
  });

  it("shows recovery when real storage is unavailable, then mounts once after a successful Retry", async () => {
    const root = await bootEntry();
    await vi.waitFor(() => expect(root.querySelector(".startup-recovery")).not.toBeNull());
    const heading = root.querySelector("h1")!;
    expect(heading.textContent).toBe("Can't open local projects");
    expect(document.activeElement).toBe(heading);
    const details = root.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("pre")!.textContent)
      .toBe("ProjectRepositoryError (unavailable)\nIndexedDB is not available in this application context.");
    expect(root.querySelector(".startup-recovery-lead")!.textContent).not.toContain("IndexedDB");

    const factory = installIndexedDb();
    const retry = retryButton(root);
    retry.click();
    retry.click();
    expect(retry.getAttribute("aria-disabled")).toBe("true");
    expect(root.querySelector("[role=status]")!.textContent).toBe("Opening local projects…");
    await vi.waitFor(() => expect(root.querySelector("#infini-shell")).not.toBeNull());
    expect(ui.mountApp).toHaveBeenCalledTimes(1);
    expect(root.querySelector(".startup-recovery")).toBeNull();
    expect(factory.deleteDatabase).not.toHaveBeenCalled();
  });

  it("keeps recovery actionable when Retry fails again", async () => {
    const root = await bootEntry();
    await vi.waitFor(() => expect(root.querySelector(".startup-recovery")).not.toBeNull());
    const retry = retryButton(root);
    retry.click();
    await vi.waitFor(() => expect(retry.hasAttribute("aria-disabled")).toBe(false));
    expect(root.querySelector("[role=status]")!.textContent).toBe("Retry didn't open local projects.");
    expect(document.activeElement).toBe(retry);
    expect(root.querySelectorAll(".startup-recovery")).toHaveLength(1);
    expect(ui.mountApp).not.toHaveBeenCalled();
  });

  it("closes the opened workflow when mounting fails so Retry starts from a released connection", async () => {
    const factory = installIndexedDb();
    let failedWorkflow: ProjectWorkflow | undefined;
    ui.mountApp.mockImplementationOnce((_root: HTMLElement, options: Mounted) => {
      failedWorkflow = options.projectWorkflow;
      throw new TypeError("studio mount failed");
    });
    const root = await bootEntry();
    await vi.waitFor(() => expect(root.querySelector(".startup-recovery")).not.toBeNull());
    expect(root.querySelector("pre")!.textContent).toBe("TypeError\nstudio mount failed");
    await expect(failedWorkflow!.reload()).rejects.toMatchObject({ code: "closed" });

    retryButton(root).click();
    await vi.waitFor(() => expect(root.querySelector("#infini-shell")).not.toBeNull());
    expect(ui.mountApp).toHaveBeenCalledTimes(2);
    expect(opened).toHaveLength(1);
    expect(opened[0]).not.toBe(failedWorkflow);
    expect(factory.deleteDatabase).not.toHaveBeenCalled();
  });
});
