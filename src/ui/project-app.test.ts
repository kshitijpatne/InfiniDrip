// @vitest-environment jsdom
import { commitField } from "../../test-support/maker-field";
import { webcrypto } from "node:crypto";
import { Blob as NodeBlob, File as NodeFile } from "node:buffer";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { openProjectWorkflow, type ProjectWorkflow } from "./project-workflow";
import * as persist from "./persist";
import type { ArtworkAssetStore, StoredArtworkAsset } from "../surface/artwork-store";
import { currentFieldObservation, getFieldDefinition } from "./field-provenance";
import { FROZEN_ARTIFACT_IDS } from "./style-revisions";
import { createProjectPackage } from "./project-package";
import { migrateLegacySaveFile } from "./project-records";
import { STANDARD_M } from "../drafting";

const PROJECT_ID = "a02b8322-8f57-46bb-9d16-16ac1fcf6811";
const FIRST_STYLE_ID = "b53a1a03-ea2e-4c4f-82dc-14ac86a29895";
const SECOND_STYLE_ID = "e8ff457f-982e-4b50-a12b-74bc5cc8fdd4";
const THIRD_STYLE_ID = "1f8eafbf-9f75-4d82-9a43-3557ae359de8";
let workflow: ProjectWorkflow | null = null;
let root: HTMLDivElement | null = null;

async function reloadProject(root: HTMLElement, workflow: ProjectWorkflow, expectConfirmation: boolean): Promise<void> {
  const reload = vi.spyOn(workflow, "reload");
  try {
    root.querySelector<HTMLButtonElement>('[data-project-action="reload"]')!.click();
    if (expectConfirmation) {
      await vi.waitFor(() => expect(root.querySelector("#workspace-confirm[open]")?.textContent).toContain("Design"));
      root.querySelector<HTMLButtonElement>("#workspace-confirm-accept")!.click();
    }
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce(), { timeout: 10_000 });
    await reload.mock.results[0]!.value;
    await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain("Reloaded"));
  } finally {
    reload.mockRestore();
  }
}

const assets: ArtworkAssetStore = {
  put: vi.fn(async () => undefined),
  get: vi.fn(async () => null),
  remove: vi.fn(async () => undefined),
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  workflow?.close();
  workflow = null;
  root?.remove();
  root = null;
});

describe("repository-backed app workflow", () => {
  it("restores the exact project and recovery copy when operational clarity is off", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-uiq06-flag-off-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "110";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("110"));
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("unsaved");

    root.remove();
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets, uiqOperationalClarityEnabled: false });
    await vi.waitFor(() => expect(root!.querySelector("#recovery-host")?.textContent).toContain("Unfinished draft found"));
    expect(root.querySelector("#recovery-host")?.textContent)
      .toContain("Recover the last local edit? It may contain incomplete values; drafting and export stay paused until they are corrected.");
    expect(root.querySelector("#recovery-host")?.textContent)
      .not.toContain("Your last saved version stays unchanged");
    expect(root.querySelector("#project-manager-status")?.textContent)
      .toBe("Saved project is ready on this device.");
  }, 60_000);

  it("opens a backup containing real SVG artwork through the default inspector", async () => {
    const crypto = webcrypto as unknown as Crypto;
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("File", NodeFile);
    vi.stubGlobal("crypto", crypto);
    try {
      const assetId = "local-1234567890abcdef1234567890abcdef-svg";
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';
      const surface = { "tee/Untitled tee": { styleName: "Untitled tee", placements: [{
        id: "front-mark", kind: "print", pieceRole: "body-front", widthCm: 4, heightCm: 3,
        transform: { dx: 0, dy: 0, scale: 1, rotationDeg: 0 }, zOrder: 1, sourceName: "Studio mark", assetId,
      }] } };
      const source = migrateLegacySaveFile({
        json: persist.serialize(STANDARD_M, "#3A4150", {}, undefined, undefined, surface),
        projectId: PROJECT_ID, styleId: FIRST_STYLE_ID, migratedAt: "2026-09-24T16:00:00.000Z", projectName: "SVG backup",
      });
      if (!source.ok) throw new Error(source.error);
      const artwork: StoredArtworkAsset = { assetId, name: "mark.svg", mimeType: "image/svg+xml", blob: new Blob([svg], { type: "image/svg+xml" }) };
      const pack = await createProjectPackage({ project: source.value.project, styles: [source.value.style], recoveries: [] },
        { ...assets, get: async (id) => id === assetId ? artwork : null }, { crypto });
      const stored = new Map<string, StoredArtworkAsset>();
      const artworkStore: ArtworkAssetStore = {
        put: async (entry) => { stored.set(entry.assetId, entry); },
        get: async (id) => stored.get(id) ?? null,
        remove: async (id) => { stored.delete(id); },
      };
      workflow = await openProjectWorkflow({
        repositoryOptions: { name: "project-app-real-svg-backup", factory: new IDBFactory(), crypto },
        storage: localStorage, artworkStore,
      });
      root = document.createElement("div");
      document.body.append(root);
      mountApp(root, { projectWorkflow: workflow, artworkAssetStore: artworkStore });
      root.querySelector<HTMLButtonElement>("#studio-nav-projects")!.click();
      const input = root.querySelector<HTMLInputElement>("#project-package-file")!;
      const backup = new File([await pack.arrayBuffer()], "svg-backup.zip", { type: "application/zip" });
      Object.defineProperty(input, "files", { configurable: true, value: [backup] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.waitFor(() => expect(root!.querySelector("#project-manager-status")?.textContent).toContain("Imported project: SVG backup."), { timeout: 35_000 });
      expect(await stored.get(assetId)?.blob.text()).toBe(svg);
      expect(workflow.snapshot.project.name).toBe("SVG backup");
    } finally {
      unmountApp();
      vi.unstubAllGlobals();
    }
  }, 60_000);

  it("keeps a missing measurement null when an imported recovery draft is edited again", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: { name: "project-app-null-recovery", factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
    });
    const active = workflow.snapshot.activeStyle;
    const mount = (): void => {
      root?.remove();
      root = document.createElement("div");
      document.body.append(root);
      mountApp(root, { projectWorkflow: workflow!, artworkAssetStore: assets });
    };
    const input = (field: string): HTMLInputElement => root!.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!;
    mount();
    root!.querySelector<HTMLElement>("#welcome-skip")?.click();
    commitField(root!, input("shoulderWidth"), "44");
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.shoulderWidth).toBe("44"), { timeout: 10_000 });
    const payload = workflow.snapshot.activeRecovery!.payload;
    await workflow.saveRecovery(active.id, {
      ...payload, measurements: { ...payload.measurements, chest: null },
      rawMeasurements: { ...payload.rawMeasurements, chest: "" },
    });
    mount();
    root!.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    expect(input("chest").value).toBe("");
    commitField(root!, input("shoulderWidth"), "45");
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload).toMatchObject({
      measurements: { chest: null }, rawMeasurements: { chest: "", shoulderWidth: "45" },
    }));
    expect(input("chest").getAttribute("aria-invalid")).toBe("true");
    expect(root!.querySelector<HTMLButtonElement>("#export-pdf")!.disabled).toBe(true);
    expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(active.revisionHeadId);
  }, 60_000);

  it("shows a missing recovered Length as an empty hem field until a number is entered", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: { name: "project-app-null-length-recovery", factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
    });
    const active = workflow.snapshot.activeStyle;
    const mount = (): void => {
      root?.remove();
      root = document.createElement("div");
      document.body.append(root);
      mountApp(root, { projectWorkflow: workflow!, artworkAssetStore: assets });
    };
    const input = (field: string): HTMLInputElement => root!.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!;
    mount();
    commitField(root!, input("shoulderWidth"), "44");
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.shoulderWidth).toBe("44"));
    const payload = workflow.snapshot.activeRecovery!.payload;
    await workflow.saveRecovery(active.id, {
      ...payload, measurements: { ...payload.measurements, length: null },
      rawMeasurements: { ...payload.rawMeasurements, length: "" },
    });
    mount();
    root!.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    expect(input("length").value).toBe("");
    expect(root!.querySelector<HTMLInputElement>("#hem-length")!.value).toBe("");
    expect(input("length").getAttribute("aria-invalid")).toBe("true");
    expect(root!.querySelector<HTMLButtonElement>("#export-pdf")!.disabled).toBe(true);
    commitField(root!, input("length"), "72");
    const hem = root!.querySelector<HTMLInputElement>("#hem-length")!;
    expect(hem.value).toBe("72");
    expect(input("length").getAttribute("aria-invalid")).toBe("false");
    try {
      vi.stubGlobal("innerWidth", 761);
      window.dispatchEvent(new Event("resize"));
      hem.focus();
      hem.value = "";
      hem.dispatchEvent(new Event("input", { bubbles: true }));
      expect(document.activeElement).toBe(hem);
      vi.stubGlobal("innerWidth", 760);
      window.dispatchEvent(new Event("resize"));
      expect(document.activeElement).toBe(hem);
      expect(hem.value).toBe("");
      hem.dispatchEvent(new Event("change", { bubbles: true }));
      expect(hem.getAttribute("aria-invalid")).toBe("true");
      expect(input("length").value).toBe("72");
      hem.value = "71";
      hem.dispatchEvent(new Event("input", { bubbles: true }));
      vi.stubGlobal("innerWidth", 761);
      window.dispatchEvent(new Event("resize"));
      expect(document.activeElement).toBe(hem);
      expect(hem.value).toBe("71");
      expect(input("length").value).toBe("72");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(active.revisionHeadId);
  }, 60_000);

  it("flushes a pending input before opening its field history dialog", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-history-flush-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });

    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "104";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector("button[data-open-field-history], #field-history-dialog")).toBeNull();
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    await vi.waitFor(() => expect(workflow!.snapshot.fieldObservations.find((record) => record.styleId === FIRST_STYLE_ID)
      ?.observations.filter((observation) => observation.fieldId === "body.chest-girth")).toHaveLength(2));
    expect(workflow!.snapshot.fieldObservations.find((record) => record.styleId === FIRST_STYLE_ID)
      ?.observations.filter((observation) => observation.fieldId === "body.chest-girth")!.slice(-1)[0]).toMatchObject({ rawValue: "104", canonicalValue: 104, unit: "cm" });
  }, 15_000);

  it("reports in the header, once, when the pending history write fails", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-history-flush-failure-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });

    const historyWrite = vi.spyOn(workflow, "recordFieldHistory")
      .mockRejectedValueOnce(new Error("simulated history storage failure"));
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "104";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(historyWrite).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state)
      .toBe("failed"));
    expect(root.querySelector("#field-history-dialog")).toBeNull();
    expect(chest.value).toBe("104");
  }, 15_000);

  it("shows a safe header message when flushing history rejects a non-Error value", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-history-flush-non-error-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });

    vi.spyOn(window, "clearTimeout").mockImplementationOnce(() => { throw null; });
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "104";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();

    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state)
      .toBe("failed"));
    expect(root.querySelector<HTMLElement>("#persist-status")!.textContent)
      .not.toBe(root.querySelector<HTMLElement>("#project-persistence-state")!.textContent);
    expect(chest.value).toBe("104");
  }, 15_000);

  it("preserves a recovery failure when the field-history write later succeeds", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-history-recovery-failure-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });

    vi.spyOn(workflow, "saveRecovery").mockRejectedValueOnce(new Error("simulated recovery failure"));
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "104";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.textContent)
      .toContain("Recovery save failed"));
    await vi.waitFor(() => expect(workflow!.snapshot.fieldObservations.find((record) => record.styleId === FIRST_STYLE_ID)
      ?.observations.some((observation) => observation.fieldId === "body.chest-girth" && observation.rawValue === "104"))
      .toBe(true), { timeout: 10_000 });
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.textContent).toContain("Recovery save failed");
    expect(chest.value).toBe("104");
  }, 15_000);

  it("persists an edited style's recovery, switches, restores, saves, duplicates, archives, and reloads", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID, SECOND_STYLE_ID, THIRD_STYLE_ID];
        return () => ids.shift() ?? THIRD_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });

    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    vi.spyOn(workflow.repository, "saveRecovery")
      .mockRejectedValueOnce(Object.assign(new Error("stale recovery"), { code: "conflict" }))
      .mockRejectedValueOnce(new Error("disk full"));
    chest.value = "111";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent)
      .toContain("Stale project · reload before continuing to save."));
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("stale");
    chest.value = "111";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent)
      .toContain("Recovery save failed"));
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("failed");
    chest.value = "111";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("111"));
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("unsaved");
    expect(root.querySelector("#project-persistence-state")?.textContent).toBe("Unsaved changes");

    // A fresh app mount must present the project's active-style recovery before
    // the user can continue editing it.
    root.remove();
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    await vi.waitFor(() => expect(root!.querySelector("#recovery-host")?.textContent).toContain("Unfinished draft found"));
    expect(root.querySelector("#recovery-host")?.textContent)
      .toContain("Your last saved version stays unchanged until you choose Save.");
    expect(root.querySelector("#recovery-host")?.textContent)
      .toContain("Recover the latest local draft?");

    const manager = root.querySelector<HTMLElement>("#project-manager-host")!;
    manager.querySelector<HTMLInputElement>("#project-style-name")!.value = "Fresh start";
    manager.querySelector<HTMLButtonElement>("[data-project-action='create']")!.click();
    await vi.waitFor(() => expect(workflow!.snapshot.activeStyle.id).toBe(SECOND_STYLE_ID));
    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-manager-status")?.textContent).toContain("Created Fresh start"));
    expect(workflow!.snapshot.activeStyle.design.workspace.garment).toBe("tee");

    manager.querySelector<HTMLButtonElement>(`[data-project-action='switch'][data-style-id='${FIRST_STYLE_ID}']`)!.click();
    await vi.waitFor(() => expect(workflow!.snapshot.activeStyle.id).toBe(FIRST_STYLE_ID));
    await vi.waitFor(() => expect(root!.querySelector("#recovery-host")?.textContent).toContain("Unfinished draft found"));

    vi.spyOn(workflow!.repository, "clearRecovery").mockRejectedValueOnce(new Error("cannot clear"));
    root.querySelector<HTMLButtonElement>("#recovery-discard")!.click();
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent)
      .toContain("Recovery clear failed: cannot clear"));
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("failed");
    await reloadProject(root, workflow, false);
    await vi.waitFor(() => expect(root!.querySelector("#recovery-host")?.textContent).toContain("Unfinished draft found"));

    vi.spyOn(workflow!.repository, "clearRecovery").mockRejectedValueOnce(null);
    root.querySelector<HTMLButtonElement>("#recovery-discard")!.click();
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent)
      .toContain("Recovery clear failed: storage error"));
    await reloadProject(root, workflow, false);
    await vi.waitFor(() => expect(root!.querySelector("#recovery-host")?.textContent).toContain("Unfinished draft found"));

    // Choosing the saved design deliberately discards the recovery record;
    // successful clearing must report the style as saved and remove the prompt.
    root.querySelector<HTMLButtonElement>("#load-pattern")!.click();
    const loadConfirmation = root.querySelector<HTMLElement>("#workspace-confirm")!;
    if (!loadConfirmation.hidden) {
      root.querySelector<HTMLButtonElement>("#workspace-confirm-accept")!.click();
    }
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery).toBeNull(), { timeout: 10_000 });
    // The first style was never saved, so its stored design is still the starter.
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent).toBe("Unsaved changes"));
    expect(root.querySelector("#recovery-host")?.textContent).not.toContain("Unfinished draft found");

    const chestAfterReload = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chestAfterReload.value = "111";
    chestAfterReload.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("111"));
    await reloadProject(root, workflow, true);
    await vi.waitFor(() => expect(root!.querySelector("#recovery-host")?.textContent).toContain("Unfinished draft found"));
    root.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("111");

    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    await vi.waitFor(() => expect(workflow!.snapshot.activeStyle.design.measurements.chest).toBe(111));
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent).toContain("Saved in this style"));
    expect(workflow!.snapshot.activeRecovery).toBeNull();
    expect(JSON.parse(localStorage.getItem("patternworks_save_v1")!).measurements.chest).toBe(111);

    const nestBuffer = root.querySelector<HTMLInputElement>("#nest-buffer")!;
    nestBuffer.value = "12";
    nestBuffer.dispatchEvent(new Event("input", { bubbles: true }));
    const availableLength = root.querySelector<HTMLInputElement>("#nest-available")!;
    availableLength.value = "200";
    availableLength.dispatchEvent(new Event("input", { bubbles: true }));
    manager.querySelector<HTMLButtonElement>("[data-project-action='duplicate']")!.click();
    await vi.waitFor(() => expect(workflow!.snapshot.activeStyle.id).toBe(THIRD_STYLE_ID));
    expect(workflow!.snapshot.activeStyle.name).toBe("Copy of Untitled tee");
    expect(workflow!.snapshot.activeStyle.design.measurements.chest).toBe(111);
    expect(workflow.snapshot.activeStyle.design.nestingIntelligence.availableLengthCm).toBe(200);

    root.querySelector<HTMLInputElement>("#nest-buffer")!.value = "";
    root.querySelector<HTMLInputElement>("#nest-buffer")!.dispatchEvent(new Event("input", { bubbles: true }));
    root.querySelector<HTMLInputElement>("#nest-available")!.value = "";
    root.querySelector<HTMLInputElement>("#nest-available")!.dispatchEvent(new Event("input", { bubbles: true }));
    manager.querySelector<HTMLButtonElement>("[data-project-action='duplicate']")!.click();
    expect(root.querySelector("#project-manager-status")?.textContent)
      .toContain("Correct invalid design values before duplicating this style.");
    root.querySelector<HTMLInputElement>("#nest-buffer")!.value = "10";
    root.querySelector<HTMLInputElement>("#nest-buffer")!.dispatchEvent(new Event("input", { bubbles: true }));

    manager.querySelector<HTMLButtonElement>(`[data-project-action='archive'][data-style-id='${SECOND_STYLE_ID}']`)!.click();
    await vi.waitFor(() => expect(workflow!.snapshot.styles.find((style) => style.id === SECOND_STYLE_ID)?.archivedAt).not.toBeNull());
    manager.querySelector<HTMLButtonElement>(`[data-project-action='restore'][data-style-id='${SECOND_STYLE_ID}']`)!.click();
    await vi.waitFor(() => expect(workflow!.snapshot.styles.find((style) => style.id === SECOND_STYLE_ID)?.archivedAt).toBeNull());

    await vi.waitFor(() => expect(root!.querySelector("#project-manager-status")?.textContent).toContain("Restored Fresh start."));
    await reloadProject(root, workflow, true);
    expect(root.querySelector<HTMLDetailsElement>(".project-manager-details")?.open).toBe(false);

    root.querySelector<HTMLButtonElement>("#load-pattern")!.click();
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("111");

    const loadedChest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    const designBeforeRefusal = workflow.snapshot.activeStyle.design;
    const blockedWrite = vi.spyOn(workflow.repository, "saveProjectBundle");
    commitField(root, loadedChest, "");
    expect(loadedChest.getAttribute("aria-invalid")).toBe("true");
    const save = root.querySelector<HTMLButtonElement>("#save-pattern")!;
    expect(save.disabled).toBe(false);
    save.click();
    expect(root.querySelector<HTMLElement>("#persist-status")?.dataset.saveFailure).toBe("");
    expect(root.querySelector("#persist-status")?.textContent).toContain("Save failed:");
    expect(blockedWrite).not.toHaveBeenCalled();
    expect((await workflow.repository.readActiveProject())?.activeStyle.design).toEqual(designBeforeRefusal);
    blockedWrite.mockRestore();
    commitField(root, root.querySelector<HTMLInputElement>('input[data-field="chest"]')!, "111");
    expect(root.querySelector('input[data-field="chest"]')?.getAttribute("aria-invalid")).toBe("false");
    expect(root.querySelector<HTMLElement>("#persist-status")?.dataset.saveFailure).toBeUndefined();

    vi.spyOn(workflow!.repository, "saveProjectBundle").mockRejectedValueOnce(
      Object.assign(new Error("Simulated stale save"), { code: "conflict" }),
    );
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent)
      .toContain("Stale project · reload the project before saving these edits."));

    vi.spyOn(workflow!.repository, "saveProjectBundle").mockRejectedValueOnce(new Error("disk full"));
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent).toBe("Save failed: disk full"));
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("failed");

    vi.spyOn(workflow!.repository, "saveProjectBundle").mockRejectedValueOnce(null);
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent)
      .toBe("Save failed: project storage error"));

    vi.spyOn(persist, "saveToStorage").mockReturnValueOnce(false);
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent)
      .toBe("Saved in this style"));
    expect(workflow!.snapshot.activeStyle.design.measurements.chest).toBe(111);
  }, 180_000);

  it("fails visibly and leaves the project unchanged when the default style template is invalid", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-invalid-default-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });

    vi.spyOn(persist, "deserialize").mockReturnValueOnce({ ok: false, error: "broken default" });
    const manager = root.querySelector<HTMLElement>("#project-manager-host")!;
    manager.querySelector<HTMLInputElement>("#project-style-name")!.value = "Should not exist";
    manager.querySelector<HTMLButtonElement>("[data-project-action='create']")!.click();
    await vi.waitFor(() => expect(root!.querySelector("#project-manager-status")?.textContent)
      .toContain("This garment could not be opened"));
    expect(workflow.snapshot.styles).toHaveLength(1);
    expect(workflow.snapshot.activeStyle.id).toBe(FIRST_STYLE_ID);
  }, 15_000);

  it("freezes the app-generated outputs after review and saves verified bytes through Electron", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-frozen-output-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    vi.stubGlobal("Blob", NodeBlob);
    const saveFile = vi.fn(async (filename: string, _content: string) => ({ saved: true, filePath: filename }));
    window.electronAPI = { saveFile };
    try {
      mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
      const manager = root.querySelector<HTMLElement>("#project-manager-host")!;
      manager.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;
      let freeze = manager.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      expect(freeze.disabled).toBe(true);
      // S1347: the Tee's refused Freeze names the first thing that blocks it and offers the way there.
      expect(manager.querySelector("#project-freeze-guidance")?.textContent)
        .toMatch(/^To keep a copy: /);
      expect(manager.querySelector("[data-project-show-checks]")).not.toBeNull();

      // Exercise the guarded app callback even though the user-facing button is disabled.
      freeze.removeAttribute("disabled");
      freeze.click();
      await vi.waitFor(() => expect(manager.querySelector("#project-manager-status")?.textContent).toContain("not ready"));
      expect(workflow.snapshot.exportManifests).toHaveLength(0);

      while (root.querySelector<HTMLButtonElement>("#journey-step-output")?.getAttribute("aria-current") !== "step") {
        const next = root.querySelector<HTMLButtonElement>("#journey-next");
        expect(next, "the guided journey exposes its next review step").not.toBeNull();
        next!.click();
      }
      await vi.waitFor(() => {
        freeze = manager.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
        expect(freeze.disabled).toBe(false);
      });
      freeze.click();
      await vi.waitFor(() => expect(manager.querySelector("#project-manager-status")?.textContent).toContain("Copy kept: 7 files"), { timeout: 60_000 });

      const manifest = workflow.snapshot.exportManifests[0]!;
      expect(manifest.artifacts.map((artifact) => artifact.artifactId)).toEqual(FROZEN_ARTIFACT_IDS);
      expect(manifest.payload.selectedSizes).toHaveLength(1);
      expect(manifest.payload.approvalRefs).toEqual([]);
      expect(manifest.payload.unresolved.join(" ")).toContain("Physical fit");
      for (const artifact of manifest.artifacts) {
        expect(artifact.byteLength).toBeGreaterThan(0);
        expect(artifact.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(artifact.bytes.size).toBe(artifact.byteLength);
      }

      const selectedSvg = manifest.artifacts.find((artifact) => artifact.artifactId === "selected-size-svg")!;
      manager.querySelector<HTMLButtonElement>(
        `[data-project-action='download-frozen'][data-manifest-id='${manifest.manifestId}'][data-artifact-id='selected-size-svg']`,
      )!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(manager.querySelector("#project-manager-status")?.textContent).toContain("Downloaded tee-M.svg."));
      const [filename, content] = saveFile.mock.calls[0]!;
      expect(filename).toBe(selectedSvg.displayName);
      expect(content).toBe(await selectedSvg.bytes.text());
    } finally {
      delete window.electronAPI;
      vi.unstubAllGlobals();
    }
  }, 120_000);

  it("stores and reloads invalid raw field provenance through the mounted project workflow", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-field-history-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });

    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    const history = vi.spyOn(workflow, "recordFieldHistory");
    chest.focus();
    chest.value = "9999";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    expect(history).not.toHaveBeenCalled();
    chest.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(history).toHaveBeenCalledTimes(1));
    await history.mock.results[0]!.value;
    await vi.waitFor(() => {
      const record = workflow!.snapshot.fieldObservations.find((candidate) => candidate.styleId === FIRST_STYLE_ID);
      expect(currentFieldObservation(record, getFieldDefinition("tee", "chest")!)).toMatchObject({
        rawValue: "9999", canonicalValue: 9999, provenance: "USER_CAPTURED", validationStatus: "INVALID",
      });
      expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("9999");
    });
    expect(workflow.snapshot.fieldObservations.find((candidate) => candidate.styleId === FIRST_STYLE_ID)
      ?.observations.filter((observation) => observation.fieldId === "body.chest-girth")).toHaveLength(2);

    expect(root.querySelector("button[data-open-field-history], #field-history-dialog, [data-field-source-current]")).toBeNull();
    expect(workflow.snapshot.fieldObservations.find((candidate) => candidate.styleId === FIRST_STYLE_ID)
      ?.observations.filter((observation) => observation.fieldId === "body.chest-girth")
      .some((observation) => observation.rawValue === "9999" && observation.canonicalValue === 9999 && observation.unit === "cm")).toBe(true);

    await reloadProject(root, workflow, true);
    expect(workflow.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("9999");
    expect(currentFieldObservation(
      workflow.snapshot.fieldObservations.find((candidate) => candidate.styleId === FIRST_STYLE_ID),
      getFieldDefinition("tee", "chest")!,
    )).toMatchObject({ rawValue: "9999", validationStatus: "INVALID" });

    let payload = workflow.snapshot.activeRecovery!.payload;
    for (let index = 0; index < 27; index += 1) {
      const value = 1000 + index;
      payload = {
        ...payload,
        measurements: { ...payload.measurements, chest: value },
        rawMeasurements: { ...payload.rawMeasurements, chest: String(value) },
      };
      await workflow.recordFieldHistory(FIRST_STYLE_ID, payload, {
        recipeId: "tee", inputKind: "measurement", inputKey: "chest",
      });
    }
    // Every record stays stored (and paging no longer exists): 2 before + 27 recorded.
    expect(workflow.snapshot.fieldObservations.find((candidate) => candidate.styleId === FIRST_STYLE_ID)
      ?.observations.filter((observation) => observation.fieldId === "body.chest-girth")).toHaveLength(29);
    expect(root.querySelector("#field-history-dialog, [data-field-history-page]")).toBeNull();
  }, 120_000);

  it("marks a same-value user capture in provenance without dirtying its saved design", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-same-value-history-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent).toBe("Saved in this style"));

    const chestObservations = (): number => workflow!.snapshot.fieldObservations
      .find((record) => record.styleId === FIRST_STYLE_ID)!.observations
      .filter((observation) => observation.fieldId === "body.chest-girth").length;
    const observedBefore = chestObservations();
    root.querySelector<HTMLInputElement>('input[data-field="chest"]')!
      .dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(chestObservations()).toBe(observedBefore + 1));
    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("saved"));
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.textContent).toBe("Saved in this style");
    expect(currentFieldObservation(
      workflow.snapshot.fieldObservations.find((record) => record.styleId === FIRST_STYLE_ID),
      getFieldDefinition("tee", "chest")!,
    )).toMatchObject({ rawValue: "100", provenance: "USER_CAPTURED", validationStatus: "VALID" });
    expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(100);
    const originalDesignRevisionId = workflow.snapshot.activeStyle.revisionHeadId;
    const originalRevisionCount = workflow.snapshot.styleRevisions.length;
    const capturedHistory = workflow.snapshot.fieldObservations.find((record) => record.styleId === FIRST_STYLE_ID);
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.textContent)
      .toContain("Saved in this style"));
    expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(originalDesignRevisionId);
    expect(workflow.snapshot.styleRevisions).toHaveLength(originalRevisionCount);
    expect(workflow.snapshot.fieldObservations.find((record) => record.styleId === FIRST_STYLE_ID)).toEqual(capturedHistory);
  }, 120_000);

  it("ignores a delayed field-history write from a replaced app mount", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-detached-history-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    const firstRoot = document.createElement("div");
    root = firstRoot;
    document.body.append(firstRoot);
    mountApp(firstRoot, { projectWorkflow: workflow, artworkAssetStore: assets });
    const definition = getFieldDefinition("tee", "chest")!;
    const before = workflow.snapshot.fieldObservations.find((record) => record.styleId === FIRST_STYLE_ID)!;
    const priorHistoryLength = before.observations.filter((entry) => entry.fieldId === definition.id).length;

    const chest = firstRoot.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "109";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("109"));

    firstRoot.remove();
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    await new Promise((resolve) => window.setTimeout(resolve, 500));

    const after = workflow.snapshot.fieldObservations.find((record) => record.styleId === FIRST_STYLE_ID)!;
    expect(after.observations.filter((entry) => entry.fieldId === definition.id)).toHaveLength(priorHistoryLength);
    expect(currentFieldObservation(after, definition)).toEqual(currentFieldObservation(before, definition));
    expect(workflow.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("109");
  }, 120_000);

  it("ignores delayed field-history success or failure after the active style changes", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-stale-field-history-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID, SECOND_STYLE_ID];
        return () => ids.shift() ?? THIRD_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    await workflow.createStyle("Second style", workflow.snapshot.activeStyle.design);
    await workflow.switchStyle(FIRST_STYLE_ID);
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });

    let resolveOldWrite!: () => void;
    let rejectOldWrite!: (error: unknown) => void;
    const delayedSuccess = new Promise<void>((resolve) => { resolveOldWrite = resolve; });
    const delayedFailure = new Promise<void>((_resolve, reject) => { rejectOldWrite = reject; });
    const historyWrite = vi.spyOn(workflow, "recordFieldHistory")
      .mockReturnValueOnce(delayedSuccess)
      .mockReturnValueOnce(delayedFailure);
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "109";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(historyWrite).toHaveBeenCalledTimes(1), { timeout: 2_000 });
    await workflow.switchStyle(SECOND_STYLE_ID);
    resolveOldWrite();
    await Promise.resolve();
    await Promise.resolve();
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.textContent).not.toContain("·");
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).not.toBe("failed");

    const secondEdit = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    secondEdit.value = "110";
    secondEdit.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(historyWrite).toHaveBeenCalledTimes(2), { timeout: 2_000 });
    await workflow.switchStyle(FIRST_STYLE_ID);
    rejectOldWrite(new Error("old style write failed"));
    await Promise.resolve();
    await Promise.resolve();
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.textContent)
      .not.toContain("Field history save failed");
  }, 120_000);

  it("ignores delayed recovery results after the user has switched to another style", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-stale-recovery-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID, SECOND_STYLE_ID];
        return () => ids.shift() ?? THIRD_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    let rejectPending!: (error: unknown) => void;
    let resolvePending!: () => void;
    const failingRecovery = new Promise<void>((_resolve, reject) => { rejectPending = reject; });
    const successfulRecovery = new Promise<void>((resolve) => { resolvePending = resolve; });
    const save = vi.spyOn(workflow, "saveRecovery")
      .mockReturnValueOnce(failingRecovery).mockReturnValueOnce(successfulRecovery);
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    for (const value of ["109", "110"]) {
      chest.value = value;
      chest.dispatchEvent(new Event("input", { bubbles: true }));
    }
    expect(save.mock.calls.slice(0, 2).map(([styleId, payload]) => [styleId, payload.rawMeasurements.chest]))
      .toEqual([[FIRST_STYLE_ID, "109"], [FIRST_STYLE_ID, "110"]]);

    const manager = root.querySelector<HTMLElement>("#project-manager-host")!;
    manager.querySelector<HTMLInputElement>("#project-style-name")!.value = "Second style";
    manager.querySelector<HTMLInputElement>("#project-style-name")!.dispatchEvent(new Event("input", { bubbles: true }));
    manager.querySelector<HTMLButtonElement>("[data-project-action='create']")!.click();
    await vi.waitFor(() => expect(workflow!.snapshot.activeStyle.id).toBe(SECOND_STYLE_ID));
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent).toBe("Saved in this style"));
    const chestOnSecondStyle = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    save.mockRejectedValueOnce(new Error("current style recovery failed"));
    chestOnSecondStyle.value = "111";
    chestOnSecondStyle.dispatchEvent(new Event("input", { bubbles: true }));
    const status = () => root!.querySelector("#project-persistence-state")?.textContent;
    await vi.waitFor(() => expect(status()).toContain("Recovery save failed"));
    const currentFailure = status();

    resolvePending();
    rejectPending(new Error("old style storage failed"));
    await Promise.resolve();
    await Promise.resolve();
    expect(status()).toBe(currentFailure);

    chestOnSecondStyle.value = "112";
    chestOnSecondStyle.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("112"));
    const managerOnSecondStyle = root.querySelector<HTMLElement>("#project-manager-host")!;
    await reloadProject(root, workflow, true);
    await vi.waitFor(() => expect(root!.querySelector("#recovery-host")?.textContent).toContain("Unfinished draft found"));
    let rejectClear!: (error: unknown) => void;
    const pendingClear = new Promise<void>((_resolve, reject) => { rejectClear = reject; });
    vi.spyOn(workflow, "clearRecovery").mockReturnValueOnce(pendingClear);
    root.querySelector<HTMLButtonElement>("#recovery-discard")!.click();
    managerOnSecondStyle.querySelector<HTMLButtonElement>(`[data-project-action='switch'][data-style-id='${FIRST_STYLE_ID}']`)!.click();
    await vi.waitFor(() => expect(workflow!.snapshot.activeStyle.id).toBe(FIRST_STYLE_ID));
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent)
      .toBe("Style loaded · unfinished recovery is available below"));
    rejectClear(new Error("old style clear failed"));
    await Promise.resolve();
    await Promise.resolve();
    expect(root.querySelector("#project-persistence-state")?.textContent)
      .toBe("Style loaded · unfinished recovery is available below");
  }, 120_000);

  it("blocks garment changes, Save, and Load when exact field history could not be persisted", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-field-history-failure-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    const failPendingHistoryWriteBefore = async (action: string, error = new Error("simulated storage failure")): Promise<void> => {
      const write = vi.spyOn(workflow!, "recordFieldHistory").mockRejectedValueOnce(error);
      const attempts = write.mock.calls.length;
      root!.querySelector<HTMLInputElement>('input[data-field="chest"]')!.dispatchEvent(new Event("input", { bubbles: true }));
      root!.querySelector<HTMLButtonElement>(action)!.click();
      // The write has been attempted, has failed, and the action's hold on the editor is released.
      await vi.waitFor(() => expect(write.mock.calls.length).toBeGreaterThan(attempts));
      await new Promise((resolve) => setTimeout(resolve, 100));
    };

    let chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "109";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("109"),
      { interval: 10, timeout: 10_000 });
    await failPendingHistoryWriteBefore("#garment-trouser");
    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.textContent)
      .toContain("Field history save failed · exact input is unsaved in this window; retry before leaving."));
    expect(root.querySelector<HTMLButtonElement>("#garment-tee")!.getAttribute("aria-pressed")).toBe("true");
    expect(workflow.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("109");
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("109");

    chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "110";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("110"),
      { interval: 10, timeout: 10_000 });
    await failPendingHistoryWriteBefore("#save-pattern");
    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.textContent)
      .toContain("Field history save failed · exact input is unsaved in this window; retry before leaving."));
    expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(100);

    chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "111";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("111"),
      { interval: 10, timeout: 10_000 });
    await failPendingHistoryWriteBefore("#load-pattern");
    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.textContent)
      .toContain("Field history save failed · exact input is unsaved in this window; retry before leaving."));
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("111");
    expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(100);

    chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "112";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("112"),
      { interval: 10, timeout: 10_000 });
    await failPendingHistoryWriteBefore("#save-pattern", Object.assign(new Error("another tab saved"), { code: "conflict" }));
    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.textContent)
      .toContain("Stale project · reload before recording change history."));
  }, 120_000);

  it("stays usable if a loaded style has no field-history record", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-missing-field-history-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    await vi.waitFor(() => expect(root!.querySelector("#project-persistence-state")?.textContent).toBe("Saved in this style"));
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("saved"));

    chest.value = "101";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(workflow!.snapshot.activeRecovery?.payload.rawMeasurements.chest).toBe("101"));
    const activeWorkflow = workflow;
    vi.spyOn(activeWorkflow, "recordFieldHistory").mockImplementation(async () => {
      const state = activeWorkflow as unknown as { loaded: typeof activeWorkflow.snapshot };
      state.loaded = { ...activeWorkflow.snapshot, fieldObservations: [] };
    });
    chest.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(activeWorkflow.recordFieldHistory).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(activeWorkflow.snapshot.fieldObservations).toEqual([]));
    expect(root.querySelector("button[data-open-field-history], [data-field-source-current], .field-source")).toBeNull();
    expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).not.toBe("failed");
    expect(root.querySelector('input[data-field="chest"]')).not.toBeNull();
  }, 15_000);

  it("reports a non-Error timer failure and blocks a pending recipe switch", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-timer-failure-switch-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    root.querySelector<HTMLButtonElement>("#garment-trouser")!.click();
    expect(root.querySelector<HTMLButtonElement>("#garment-trouser")!.getAttribute("aria-pressed")).toBe("true");
    root.querySelector<HTMLButtonElement>("#garment-tee")!.click();
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "101";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    const clearTimeoutSpy = vi.spyOn(window, "clearTimeout").mockImplementationOnce(() => { throw "timer failure"; });
    try {
      root.querySelector<HTMLButtonElement>("#garment-trouser")!.click();
      // The edit is unsaved, so the switch waits for an explicit choice.
      root.querySelector<HTMLButtonElement>("#switch-confirm-save")!.click();
      await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("failed"));
      expect(root.querySelector<HTMLElement>("#project-persistence-state")!.textContent).toContain("history could not be saved.");
      expect(root.querySelector<HTMLElement>("#persist-status")!.textContent).not.toContain("history could not be saved.");
      expect(root.querySelector<HTMLButtonElement>("#garment-tee")!.getAttribute("aria-pressed")).toBe("true");
    } finally {
      clearTimeoutSpy.mockRestore();
    }
  }, 30_000);

  it("reports a non-Error timer failure on Save before committing an edited design", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-timer-failure-save-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "101";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    const clearTimeoutSpy = vi.spyOn(window, "clearTimeout").mockImplementationOnce(() => { throw "timer failure"; });
    try {
      root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
      await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("failed"));
      expect(root.querySelector<HTMLElement>("#project-persistence-state")!.textContent).toContain("history could not be saved.");
      expect(root.querySelector<HTMLElement>("#persist-status")!.textContent).not.toContain("history could not be saved.");
      expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(100);
      expect(chest.value).toBe("101");
    } finally {
      clearTimeoutSpy.mockRestore();
    }
  }, 15_000);

  it("reports a non-Error timer failure on Load and preserves the raw editor value", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-timer-failure-load-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "101";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    const clearTimeoutSpy = vi.spyOn(window, "clearTimeout").mockImplementationOnce(() => { throw "timer failure"; });
    try {
      root.querySelector<HTMLButtonElement>("#load-pattern")!.click();
      await vi.waitFor(() => expect(root!.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("failed"));
      expect(root.querySelector<HTMLElement>("#project-persistence-state")!.textContent).toContain("history could not be saved.");
      expect(root.querySelector<HTMLElement>("#persist-status")!.textContent).not.toContain("history could not be saved.");
      expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(100);
      expect(chest.value).toBe("101");
    } finally {
      clearTimeoutSpy.mockRestore();
    }
  }, 15_000);

  it("does not write a detached recipe field after switching garments", async () => {
    workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `project-app-stale-recipe-field-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: (() => {
        const ids = [PROJECT_ID, FIRST_STYLE_ID];
        return () => ids.shift() ?? SECOND_STYLE_ID;
      })(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets });
    const detachedChest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    const historyCount = workflow.snapshot.fieldObservations[0].observations.length;
    root.querySelector<HTMLButtonElement>("#garment-trouser")!.click();
    detachedChest.dispatchEvent(new Event("change", { bubbles: true }));
    await Promise.resolve();
    await Promise.resolve();
    expect(workflow.snapshot.fieldObservations[0].observations).toHaveLength(historyCount);
    expect(root.querySelector<HTMLButtonElement>("#garment-trouser")!.getAttribute("aria-pressed")).toBe("true");
  }, 15_000);
});
