// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  NodeBlob,
  createHash,
  webcrypto,
  IDBFactory,
  mountApp,
  unmountApp,
  tankStarterTechPackForOutput,
  tankStarterRecipeForOutput,
  racerbackTankRecipeForOutput,
  n01TankTechPackForOutput,
  n01TankRecipeForOutput,
  squareNeckTankRecipeForOutput,
  vNeckTankTechPackForOutput,
  vNeckTankRecipeForOutput,
  croppedTankTechPackForOutput,
  croppedTankRecipeForOutput,
  longlineTankTechPackForOutput,
  longlineTankRecipeForOutput,
  shelfLinedTankTechPackForOutput,
  shelfLinedTankRecipeForOutput,
  openProjectWorkflow,
  isCustomOneSizeStyle,
  materializeCustomSizeDesign,
  gradePlanContext,
  gradePlan,
  type InspectedArtworkFile,
  ARTWORK_CATALOG,
  GARMENTS,
  STANDARD_M,
  STRETCH_FABRICS,
  TANK,
  notchesForRecipeOptions,
  type GarmentOptions,
  type GarmentRecipe,
  TANK_N04_ENTRY_ID,
  TANK_N05_ENTRY_ID,
  TANK_N05_PROFILE_ROUTE_KEY,
  TANK_N06_ENTRY_ID,
  TANK_N06_PROFILE_ROUTE_KEY,
  TANK_N07_ENTRY_ID,
  TANK_N08_ENTRY_ID,
  TANK_N08_PROFILE_ROUTE_KEY,
  TANK_N08_SHELF_DROP_OPTION_ID,
  TANK_RACERBACK_BACK_CUT_IN_OPTION_ID,
  TANK_RACERBACK_ENTRY_ID,
  TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID,
  blockPieces,
  exportA0Pdf,
  exportDxf,
  exportPrintPdf,
  exportSvg,
  teeDrafting,
  editEngine,
  semanticEditEngine,
  DEFAULT_APPEARANCE,
  DEFAULT_WORKSPACE,
  saveRecoveryToStorage,
  saveToStorage,
  STARTER_REGISTRY,
  starterOriginForEntry,
  currentFieldObservation,
  getCaptureFieldDefinitions,
  getFieldDefinition,
  getFieldDefinitions,
  addCaptureReadingForField,
  createMeasurementCaptureSession,
  visiblePdfText,
  mount,
  clickId,
  clickIfPresent,
  reachExportStage,
  memoryArtworkStore,
  setFileList,
  setFileInput,
  dispatchArtworkDrop,
  dispatchArtworkDrag,
  deferred,
  inspectedArtwork,
} from "./app.test-support";

describe("safe local artwork import and persistence (Slice 200)", () => {
  const toFitStep = (root: HTMLElement): void => {
    clickIfPresent(root, "welcome-skip");
    clickId(root, "journey-step-fit");
  };
  const newFile = (name = "floral.png"): File => new File(["image"], name, { type: "image/png" });

  it("imports with the picker, saves only a stable asset reference, and reloads local artwork", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const inspector = vi.fn(async (file: File) => inspectedArtwork(file));
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store, inspectArtworkFile: inspector });
    toFitStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "chest-print";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    setFileInput(root.querySelector<HTMLInputElement>("#surface-new-file")!, newFile());
    await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Ready: floral.png"));
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    await vi.waitFor(() => expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")?.dataset.assetId).toMatch(/^local-/));
    expect(assets.store.put).toHaveBeenCalledOnce();
    const assetId = root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!.dataset.assetId!;
    expect(root.querySelector<HTMLInputElement>('input[data-surface-field="sourceName"]')!.value).toBe("floral.png");
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(saved.surface["tee/Classic tee"].placements[0].assetId).toBe(assetId);
    expect(JSON.stringify(saved)).not.toContain("already validated test artwork");

    const reloaded = document.createElement("div");
    mountApp(reloaded, { artworkAssetStore: assets.store, inspectArtworkFile: inspector });
    await vi.waitFor(() => expect(reloaded.querySelector("[data-surface-asset-status]")!.textContent).toContain("Stored locally: floral.png"));
    expect(reloaded.querySelector("[data-surface-asset-status]")!.textContent).not.toContain("missing");
    expect(inspector).toHaveBeenCalledOnce();
  }, 30_000);

  it("uses the desktop bridge by default instead of browser storage", async () => {
    localStorage.clear();
    const records = new Map<string, { assetId: string; name: string; mimeType: "image/png"; bytes: Uint8Array }>();
    const putArtworkAsset = vi.fn(async (asset: { assetId: string; name: string; mimeType: "image/png"; bytes: Uint8Array }) => {
      records.set(asset.assetId, asset);
    });
    const getArtworkAsset = vi.fn(async (assetId: string) => records.get(assetId) ?? null);
    const removeArtworkAsset = vi.fn(async (assetId: string) => { records.delete(assetId); });
    window.electronAPI = {
      saveFile: vi.fn(async () => ({ saved: false })),
      putArtworkAsset,
      getArtworkAsset,
      removeArtworkAsset,
    };
    try {
      const root = document.createElement("div");
      mountApp(root, { inspectArtworkFile: async (file) => inspectedArtwork(file) });
      toFitStep(root);
      root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "desktop-logo";
      root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
      setFileInput(root.querySelector<HTMLInputElement>("#surface-new-file")!, newFile());
      await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Ready:"));
      root.querySelector<HTMLButtonElement>("#surface-add")!.click();
      await vi.waitFor(() => expect(putArtworkAsset).toHaveBeenCalledOnce());
      expect([...records.values()][0]!.assetId).toMatch(/^local-/);
      root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
      const reloaded = document.createElement("div");
      mountApp(reloaded);
      await vi.waitFor(() => expect(getArtworkAsset).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(reloaded.querySelector("[data-surface-asset-status]")!.textContent).toContain("Stored locally"));
    } finally {
      delete window.electronAPI;
    }
  }, 20_000);

  it("keeps desktop imports disabled when the local bridge is incomplete", async () => {
    localStorage.clear();
    window.electronAPI = { saveFile: vi.fn(async () => ({ saved: false })) };
    try {
      const root = document.createElement("div");
      mountApp(root, { inspectArtworkFile: async (file) => inspectedArtwork(file) });
      toFitStep(root);
      root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "desktop-unavailable";
      root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
      setFileInput(root.querySelector<HTMLInputElement>("#surface-new-file")!, newFile());
      await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Ready:"));
      root.querySelector<HTMLButtonElement>("#surface-add")!.click();
      await vi.waitFor(() => expect(root.querySelector("#surface-form-error")!.textContent).toContain("Desktop artwork storage is unavailable"));
      expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(0);
    } finally {
      delete window.electronAPI;
    }
  });

  it("creates and revokes object-URL previews for local images", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const previousCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const previousRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    const createObjectUrl = vi.fn(() => "blob:local-artwork-preview");
    const revokeObjectUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectUrl });
    try {
      const root = document.createElement("div");
      mountApp(root, { artworkAssetStore: assets.store, inspectArtworkFile: async (file) => inspectedArtwork(file) });
      toFitStep(root);
      root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "logo";
      root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
      setFileInput(root.querySelector<HTMLInputElement>("#surface-new-file")!, newFile());
      await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Ready:"));
      root.querySelector<HTMLButtonElement>("#surface-add")!.click();
      await vi.waitFor(() => expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")?.getAttribute("src")).toBe("blob:local-artwork-preview"));
      const image = root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!;
      expect(image.hidden).toBe(false);
      expect(createObjectUrl).toHaveBeenCalledOnce();
      root.querySelector<HTMLButtonElement>('button[data-surface-remove-index="0"]')!.click();
      expect(revokeObjectUrl).toHaveBeenCalledWith("blob:local-artwork-preview");
    } finally {
      if (previousCreate) Object.defineProperty(URL, "createObjectURL", previousCreate);
      else Reflect.deleteProperty(URL, "createObjectURL");
      if (previousRevoke) Object.defineProperty(URL, "revokeObjectURL", previousRevoke);
      else Reflect.deleteProperty(URL, "revokeObjectURL");
    }
  });

  it("creates a placement from a dropped file on the new-placement drop target", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store, inspectArtworkFile: async (file) => inspectedArtwork(file) });
    toFitStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "dropped-flower";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", {
      value: { files: { 0: newFile("flower.png"), length: 1 } as unknown as FileList },
    });
    root.querySelector<HTMLElement>("[data-surface-new-dropzone]")!.dispatchEvent(drop);
    await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Ready: flower.png"));
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    await vi.waitFor(() => expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")?.dataset.assetId).toMatch(/^local-/));
    expect(assets.store.put).toHaveBeenCalledOnce();
    expect(root.querySelector<HTMLInputElement>('input[data-surface-field="sourceName"]')!.value).toBe("flower.png");
  });

  it("accepts a dropped file on an existing placement and preserves it if replacement storage fails", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store, inspectArtworkFile: async (file) => inspectedArtwork(file) });
    toFitStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "patch";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    const row = root.querySelector<HTMLElement>('[data-surface-row="0"]')!;
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", {
      value: { files: { 0: newFile("badge.png"), length: 1 } as unknown as FileList },
    });
    row.dispatchEvent(drop);
    await vi.waitFor(() => expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")?.dataset.assetId).toMatch(/^local-/));
    const previousAssetId = root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!.dataset.assetId!;
    const previousStoredAsset = assets.records.get(previousAssetId);
    expect(previousStoredAsset?.name).toBe("badge.png");
    assets.setFailWrites(true);
    const refreshedRow = root.querySelector<HTMLElement>('[data-surface-row="0"]')!;
    dispatchArtworkDrop(refreshedRow, [newFile("replacement.png")]);
    await vi.waitFor(() => expect(root.querySelector("[data-surface-asset-status]")!.textContent).toContain("previous placement is unchanged"));
    expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!.dataset.assetId).toBe(previousAssetId);
    const preservedAsset = await assets.store.get(previousAssetId);
    expect(preservedAsset).toBe(previousStoredAsset);
  });

  it("shows a missing asset distinctly and restores it with the file picker", async () => {
    localStorage.clear();
    const originalAssets = memoryArtworkStore();
    const first = document.createElement("div");
    mountApp(first, { artworkAssetStore: originalAssets.store, inspectArtworkFile: async (file) => inspectedArtwork(file) });
    toFitStep(first);
    first.querySelector<HTMLInputElement>("#surface-new-id")!.value = "mark";
    first.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    setFileInput(first.querySelector<HTMLInputElement>("#surface-new-file")!, newFile());
    await vi.waitFor(() => expect(first.querySelector("#surface-new-file-status")!.textContent).toContain("Ready:"));
    first.querySelector<HTMLButtonElement>("#surface-add")!.click();
    await vi.waitFor(() => expect(first.querySelector("[data-surface-asset-preview]")?.getAttribute("data-asset-id")).toMatch(/^local-/));
    first.querySelector<HTMLButtonElement>("#save-pattern")!.click();

    const emptyAssets = memoryArtworkStore();
    const second = document.createElement("div");
    mountApp(second, { artworkAssetStore: emptyAssets.store, inspectArtworkFile: async (file) => inspectedArtwork(file) });
    await vi.waitFor(() => expect(second.querySelector("[data-surface-asset-status]")!.textContent).toContain("image is missing"));
    const restoreInput = second.querySelector<HTMLInputElement>('[data-surface-asset-file="0"]')!;
    const chooseRestore = vi.fn();
    Object.defineProperty(restoreInput, "click", { configurable: true, value: chooseRestore });
    second.querySelector<HTMLButtonElement>('button[data-surface-asset-choose="0"]')!.click();
    expect(chooseRestore).toHaveBeenCalledOnce();
    setFileInput(restoreInput, newFile("restored.png"));
    await vi.waitFor(() => expect(second.querySelector("[data-surface-asset-status]")!.textContent).toContain("Stored locally: restored.png"));
  }, 15_000);

  it("rejects a file clearly and blocks creation without changing design or storage", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const root = document.createElement("div");
    mountApp(root, {
      artworkAssetStore: assets.store,
      inspectArtworkFile: async () => { throw new Error("SVG scripts are not allowed."); },
    });
    toFitStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "unsafe";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    setFileInput(root.querySelector<HTMLInputElement>("#surface-new-file")!, newFile("unsafe.svg"));
    await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("File rejected: SVG scripts"));
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(0);
    expect(assets.store.put).not.toHaveBeenCalled();
    expect(root.querySelector("#surface-form-error")!.textContent).toContain("selected image was rejected");
  });

  it("keeps the new-file picker usable while checking and handles empty, multiple, and unknown-size selections", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const pending = deferred<InspectedArtworkFile>();
    const staleRejected = deferred<InspectedArtworkFile>();
    const inspector = vi.fn((selected: File): Promise<InspectedArtworkFile> => {
      if (selected.name === "slow.png") return pending.promise;
      if (selected.name === "stale-broken.png") return staleRejected.promise;
      if (selected.name === "broken.png") return Promise.reject("decoder rejected the file");
      if (selected.name === "error.png") return Promise.reject(new Error("image decoder failed"));
      return Promise.resolve(inspectedArtwork(selected, false));
    });
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store, inspectArtworkFile: inspector });
    toFitStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "local-art";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";

    const choose = root.querySelector<HTMLButtonElement>("#surface-new-choose-file")!;
    const input = root.querySelector<HTMLInputElement>("#surface-new-file")!;
    const pickerClick = vi.fn();
    Object.defineProperty(input, "click", { configurable: true, value: pickerClick });
    choose.click();
    expect(pickerClick).toHaveBeenCalledOnce();

    setFileInput(input, newFile("slow.png"));
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Checking slow.png");
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    expect(root.querySelector("#surface-form-error")!.textContent).toContain("Wait for the selected image");
    root.querySelector<HTMLButtonElement>("#surface-new-clear-file")!.click();
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Image optional");
    pending.resolve(inspectedArtwork(newFile("slow.png")));
    await Promise.resolve();
    await Promise.resolve();
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Image optional");
    expect(assets.store.put).not.toHaveBeenCalled();

    setFileInput(input, newFile("stale-broken.png"));
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Checking stale-broken.png");
    root.querySelector<HTMLButtonElement>("#surface-new-clear-file")!.click();
    staleRejected.reject(new Error("late inspection failure"));
    await Promise.resolve();
    await Promise.resolve();
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Image optional");

    setFileList(input, []);
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("No file found");
    setFileList(input, [newFile("one.png"), newFile("two.png")]);
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Choose one artwork file");
    setFileList(input, [], 1);
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("could not be read");

    setFileInput(input, newFile("unknown-size.png"));
    await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("pixel size unknown"));
    setFileInput(input, newFile("broken.png"));
    await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Artwork could not be checked"));
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    expect(root.querySelector("#surface-form-error")!.textContent).toContain("selected image was rejected");
    root.querySelector<HTMLButtonElement>("#surface-new-clear-file")!.click();
    expect(root.querySelector("#surface-form-error")!.textContent).toBe("");

    setFileInput(input, newFile("error.png"));
    await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("File rejected: image decoder failed"));
    vi.mocked(assets.store.put).mockRejectedValue("storage is read-only");
    setFileInput(input, newFile("storage-fail.png"));
    await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Ready:"));
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    await vi.waitFor(() => expect(root.querySelector("#surface-form-error")!.textContent).toContain("save failed"));
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(0);
  });

  it("handles drag feedback and reports when a placement changes during replacement inspection", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const pending = deferred<InspectedArtworkFile>();
    const inspector = vi.fn((selected: File) => selected.name === "stale.png"
      ? pending.promise
      : Promise.resolve(inspectedArtwork(selected)));
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store, inspectArtworkFile: inspector });
    toFitStep(root);
    const styleHost = root.querySelector<HTMLElement>("#style-host")!;

    const unrelatedDrag = dispatchArtworkDrag(styleHost, "dragover");
    expect(unrelatedDrag.defaultPrevented).toBe(false);
    const textTarget = document.createTextNode("not a drop target");
    styleHost.append(textTarget);
    expect(dispatchArtworkDrag(textTarget, "dragover").defaultPrevented).toBe(false);
    dispatchArtworkDrop(styleHost);

    const dropzone = root.querySelector<HTMLElement>("[data-surface-new-dropzone]")!;
    expect(dispatchArtworkDrag(dropzone, "dragover").defaultPrevented).toBe(true);
    expect(dropzone.classList.contains("is-dragging")).toBe(true);
    const inside = document.createElement("span");
    dropzone.append(inside);
    dispatchArtworkDrag(dropzone, "dragleave", inside);
    expect(dropzone.classList.contains("is-dragging")).toBe(true);
    dispatchArtworkDrag(dropzone, "dragleave", document.body);
    expect(dropzone.classList.contains("is-dragging")).toBe(false);
    dispatchArtworkDrop(dropzone);
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("No file found");
    dispatchArtworkDrop(dropzone, [newFile("one.png"), newFile("two.png")]);
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Choose one artwork file");
    dispatchArtworkDrop(dropzone, [], 1);
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("could not be read");
    root.querySelector<HTMLButtonElement>("#surface-new-clear-file")!.click();

    const orphanInput = document.createElement("input");
    orphanInput.dataset.surfaceAssetFile = "99";
    styleHost.append(orphanInput);
    setFileInput(orphanInput, newFile("orphan.png"));
    expect(inspector).not.toHaveBeenCalled();

    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "patch";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    const row = root.querySelector<HTMLElement>('[data-surface-row="0"]')!;
    const replacementInput = row.querySelector<HTMLInputElement>('[data-surface-asset-file="0"]')!;
    setFileList(replacementInput, []);
    expect(root.querySelector("[data-surface-asset-status]")!.textContent).toContain("No file found");
    expect(dispatchArtworkDrag(row, "dragover").defaultPrevented).toBe(true);
    const rowChild = row.querySelector<HTMLElement>("[data-surface-asset-status]")!;
    dispatchArtworkDrag(row, "dragleave", rowChild);
    expect(row.classList.contains("is-dragging")).toBe(true);
    dispatchArtworkDrag(row, "dragleave", document.body);
    expect(row.classList.contains("is-dragging")).toBe(false);
    dispatchArtworkDrop(row, [newFile("stale.png")]);
    await vi.waitFor(() => expect(root.querySelector("[data-surface-asset-status]")!.textContent).toContain("Checking stale.png"));
    const width = root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="widthCm"]')!;
    width.value = "11";
    width.dispatchEvent(new Event("focusout", { bubbles: true }));
    pending.resolve(inspectedArtwork(newFile("stale.png")));
    await vi.waitFor(() => expect(root.querySelector("[data-surface-asset-status]")!.textContent).toContain("placement changed while the file was being checked"));
    expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!.dataset.assetId).toBe("");

    vi.mocked(assets.store.put).mockRejectedValue("local profile is read-only");
    const currentRow = root.querySelector<HTMLElement>('[data-surface-row="0"]')!;
    dispatchArtworkDrop(currentRow, [newFile("failed-replacement.png")]);
    await vi.waitFor(() => expect(root.querySelector("[data-surface-asset-status]")!.textContent).toContain("local save failed"));
    dispatchArtworkDrop(currentRow);
    expect(currentRow.querySelector("[data-surface-asset-status]")!.textContent).toContain("No file found");
    currentRow.querySelector<HTMLElement>("[data-surface-asset-status]")!.remove();
    dispatchArtworkDrop(currentRow);
  });

  it("ignores an older replacement selection after a newer file is chosen", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const older = deferred<InspectedArtworkFile>();
    const inspector = vi.fn((selected: File) => selected.name === "older.png"
      ? older.promise
      : Promise.resolve(inspectedArtwork(selected)));
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store, inspectArtworkFile: inspector });
    toFitStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "badge";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    const input = root.querySelector<HTMLInputElement>('[data-surface-asset-file="0"]')!;
    setFileInput(input, newFile("older.png"));
    expect(root.querySelector("[data-surface-asset-status]")!.textContent).toContain("Checking older.png");
    setFileInput(input, newFile("newer.png"));
    await vi.waitFor(() => expect(root.querySelector("[data-surface-asset-status]")!.textContent).toContain("Stored locally: newer.png"));
    older.resolve(inspectedArtwork(newFile("older.png")));
    await Promise.resolve();
    await Promise.resolve();
    expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!.dataset.assetId).toMatch(/^local-/);
    expect(assets.records.size).toBe(1);
  });

  it("shows storage-unavailable preview feedback without a browser object-URL provider", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store, inspectArtworkFile: async (file) => inspectedArtwork(file) });
    toFitStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "logo";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    setFileInput(root.querySelector<HTMLInputElement>("#surface-new-file")!, newFile());
    await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Ready:"));
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    await vi.waitFor(() => expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!.dataset.assetId).toMatch(/^local-/));
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();

    const previous = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: undefined });
    try {
      const noPreview = document.createElement("div");
      mountApp(noPreview, { artworkAssetStore: assets.store });
      await vi.waitFor(() => expect(noPreview.querySelector("[data-surface-asset-status]")!.textContent).toContain("preview is unavailable"));
    } finally {
      if (previous) Object.defineProperty(URL, "createObjectURL", previous);
      else Reflect.deleteProperty(URL, "createObjectURL");
    }

    vi.spyOn(assets.store, "get").mockRejectedValue("storage permission denied");
    const storageError = document.createElement("div");
    mountApp(storageError, { artworkAssetStore: assets.store });
    await vi.waitFor(() => expect(storageError.querySelector("[data-surface-asset-status]")!.textContent).toContain("unknown error"));

    vi.mocked(assets.store.get).mockRejectedValue(new Error("local profile permission denied"));
    const detailedStorageError = document.createElement("div");
    mountApp(detailedStorageError, { artworkAssetStore: assets.store });
    await vi.waitFor(() => expect(detailedStorageError.querySelector("[data-surface-asset-status]")!.textContent).toContain("local profile permission denied"));
  }, 60_000);

  it("blocks duplicate placement saves while a validated image is still being written", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const write = deferred<void>();
    vi.spyOn(assets.store, "put").mockImplementation(async (asset) => {
      await write.promise;
      assets.records.set(asset.assetId, asset);
    });
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store, inspectArtworkFile: async (file) => inspectedArtwork(file) });
    toFitStep(root);
    const library = root.querySelector<HTMLDetailsElement>("details.artwork-library")!;
    library.open = true;
    library.dispatchEvent(new Event("toggle", { bubbles: true }));
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "graphic";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    const input = root.querySelector<HTMLInputElement>("#surface-new-file")!;
    const pickerClick = vi.fn();
    Object.defineProperty(input, "click", { configurable: true, value: pickerClick });
    setFileInput(input, newFile());
    await vi.waitFor(() => expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("Ready:"));
    const add = root.querySelector<HTMLButtonElement>("#surface-add")!;
    add.click();
    expect(add.disabled).toBe(true);
    add.dispatchEvent(new Event("click", { bubbles: true }));
    root.querySelector<HTMLButtonElement>("#surface-new-choose-file")!.click();
    expect(pickerClick).not.toHaveBeenCalled();
    expect(assets.store.put).toHaveBeenCalledOnce();
    root.querySelector<HTMLButtonElement>("[data-artwork-stage-id]")!.click();
    expect(root.querySelector<HTMLInputElement>("#surface-new-id")!.value).toBe("graphic");
    write.resolve();
    await vi.waitFor(() => expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1));
  });
});

describe("bundled local artwork library (Slice 203)", () => {
  const toStyleStep = (root: HTMLElement): void => {
    clickIfPresent(root, "welcome-skip");
    clickId(root, "journey-step-fit");
    const library = root.querySelector<HTMLDetailsElement>("details.artwork-library")!;
    const styleHost = root.querySelector<HTMLElement>("#style-host")!;
    const unrelatedToggle = document.createElement("div");
    styleHost.append(unrelatedToggle);
    unrelatedToggle.dispatchEvent(new Event("toggle", { bubbles: true }));
    unrelatedToggle.remove();
    library.open = true;
    library.dispatchEvent(new Event("toggle", { bubbles: true }));
    library.dispatchEvent(new Event("toggle", { bubbles: true }));
  };

  const savedDesign = (): Record<string, unknown> =>
    JSON.parse(localStorage.getItem("patternworks_save_v1") ?? "{}") as Record<string, unknown>;

  it("searches, filters, and changes guidance without mutating the design or imported-art store", () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store });
    toStyleStep(root);
    clickId(root, "save-pattern");
    const before = localStorage.getItem("patternworks_save_v1");

    const search = root.querySelector<HTMLInputElement>("#surface-library-search")!;
    search.value = "  GAME   BIRDS ";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector(".artwork-library-result-count")!.textContent).toContain(`1 of ${ARTWORK_CATALOG.length}`);
    expect(root.querySelectorAll("[data-artwork-card]")).toHaveLength(1);
    expect(root.querySelector("[data-artwork-card]")!.textContent).toContain("Textile printed with game birds");

    const category = root.querySelector<HTMLSelectElement>("#surface-library-category")!;
    category.value = "dot/spot";
    category.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector(".artwork-library-result-count")!.textContent).toContain(`0 of ${ARTWORK_CATALOG.length}`);
    expect(root.querySelector("#surface-library-results")!.textContent).toContain("Clear or broaden");

    search.value = "";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    category.value = "";
    category.dispatchEvent(new Event("change", { bubbles: true }));
    const printUseFilter = root.querySelector<HTMLSelectElement>("#surface-library-use-filter")!;
    printUseFilter.value = "panel";
    printUseFilter.dispatchEvent(new Event("change", { bubbles: true }));
    const panelCount = ARTWORK_CATALOG.filter((item) => item.use.printUses.includes("panel")).length;
    expect(panelCount).toBeGreaterThan(0);
    expect(root.querySelectorAll("[data-artwork-card]")).toHaveLength(panelCount);
    printUseFilter.value = "";
    printUseFilter.dispatchEvent(new Event("change", { bubbles: true }));

    const family = root.querySelector<HTMLSelectElement>("#surface-library-family")!;
    family.value = ARTWORK_CATALOG[0]!.use.garmentFamilies[0]!;
    family.dispatchEvent(new Event("change", { bubbles: true }));
    const familyValue = family.value as (typeof ARTWORK_CATALOG)[number]["use"]["garmentFamilies"][number];
    const familyCount = ARTWORK_CATALOG.filter((item) => item.use.garmentFamilies.includes(familyValue)).length;
    expect(familyCount).toBeGreaterThan(0);
    expect(root.querySelectorAll("[data-artwork-card]")).toHaveLength(familyCount);
    family.value = "";
    family.dispatchEvent(new Event("change", { bubbles: true }));

    const role = root.querySelector<HTMLSelectElement>("#surface-library-role")!;
    role.value = ARTWORK_CATALOG[0]!.use.pieceRoleGroups[0]!;
    role.dispatchEvent(new Event("change", { bubbles: true }));
    const roleValue = role.value as (typeof ARTWORK_CATALOG)[number]["use"]["pieceRoleGroups"][number];
    const roleCount = ARTWORK_CATALOG.filter((item) => item.use.pieceRoleGroups.includes(roleValue)).length;
    expect(roleCount).toBeGreaterThan(0);
    expect(root.querySelectorAll("[data-artwork-card]")).toHaveLength(roleCount);
    role.value = "";
    role.dispatchEvent(new Event("change", { bubbles: true }));

    const use = root.querySelector<HTMLSelectElement>("#surface-library-assess-use")!;
    use.value = "all-over";
    use.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelectorAll("[data-artwork-card]")).toHaveLength(ARTWORK_CATALOG.length);
    expect(root.querySelector(".artwork-library-assessment h5")!.textContent).toContain("Needs review");
    expect(localStorage.getItem("patternworks_save_v1")).toBe(before);
    expect(assets.store.get).not.toHaveBeenCalled();
    expect(assets.store.put).not.toHaveBeenCalled();

    const target = root.querySelector<HTMLSelectElement>("#surface-library-target")!;
    target.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector("#surface-library-action-status")!.textContent).toContain("Choose a reference to stage");
    const unavailableTarget = root.querySelector<HTMLButtonElement>("[data-artwork-apply-id]")!;
    unavailableTarget.dispatchEvent(new Event("click", { bubbles: true }));
    unavailableTarget.disabled = false;
    unavailableTarget.click();
    expect(root.querySelector("#surface-library-action-status")!.textContent).toContain("Choose an existing placement");
    const unknownStage = document.createElement("button");
    unknownStage.dataset.artworkStageId = "builtin-met-999999";
    root.querySelector("#style-host")!.append(unknownStage);
    unknownStage.click();
    const unknownCmaStage = document.createElement("button");
    unknownCmaStage.dataset.artworkStageId = "builtin-cma-999999";
    root.querySelector("#style-host")!.append(unknownCmaStage);
    unknownCmaStage.click();
    const unknownApply = document.createElement("button");
    unknownApply.dataset.artworkApplyId = "builtin-met-999999";
    root.querySelector("#style-host")!.append(unknownApply);
    unknownApply.click();
    expect(localStorage.getItem("patternworks_save_v1")).toBe(before);
  });

  it("stages a bundled item, saves its stable ID, and reloads its preview without imported storage", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store });
    toStyleStep(root);
    const record = ARTWORK_CATALOG[0]!;
    root.querySelector<HTMLButtonElement>(`[data-artwork-stage-id="${record.assetId}"]`)!.click();

    expect(root.querySelector<HTMLInputElement>("#surface-new-id")!.value).toContain("textile-printed-with-game-birds");
    expect(root.querySelector<HTMLInputElement>("#surface-new-role")!.value).toBe("");
    expect(root.querySelector<HTMLInputElement>("#surface-new-source")!.value).toContain(record.title);
    expect(Number(root.querySelector<HTMLInputElement>("#surface-new-width")!.value)).toBe(record.use.suggestedPlacementWidthCm.maximum);
    expect(Number(root.querySelector<HTMLInputElement>("#surface-new-height")!.value)).toBeCloseTo(
      record.use.suggestedPlacementWidthCm.maximum * record.image.heightPx / record.image.widthPx,
      2,
    );
    expect(root.querySelector("#surface-new-file-status")!.textContent).toContain("bundled reference");
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(0);
    expect(assets.store.put).not.toHaveBeenCalled();
    expect(assets.store.get).not.toHaveBeenCalled();

    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    root.querySelector<HTMLInputElement>("#surface-new-source")!.value = "";
    clickId(root, "surface-add");
    await vi.waitFor(() => expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")?.dataset.assetId).toBe(record.assetId));
    const preview = root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!;
    expect(preview.src).toBe(record.image.localImageUrl);
    expect(preview.alt).toBe(`Bundled artwork reference: ${record.title}`);
    expect(root.querySelector("[data-surface-asset-status]")!.textContent).toContain("not the imported-artwork store");
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="sourceName"]')!.value).toContain(record.title);
    expect(assets.store.put).not.toHaveBeenCalled();
    expect(assets.store.get).not.toHaveBeenCalled();

    const firstPlacementId = root.querySelector<HTMLInputElement>('[data-surface-field="id"]')!.value;
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "";
    root.querySelector<HTMLButtonElement>(`[data-artwork-stage-id="${record.assetId}"]`)!.click();
    expect(root.querySelector<HTMLInputElement>("#surface-new-id")!.value).toBe(`${firstPlacementId}-2`);

    clickId(root, "save-pattern");
    const saved = savedDesign();
    const savedSurface = (saved.surface as Record<string, { placements: Array<Record<string, unknown>> }>)["tee/Classic tee"]!;
    expect(savedSurface.placements[0]!.assetId).toBe(record.assetId);
    expect(savedSurface.placements[0]!.sourcePxWidth).toBe(record.image.widthPx);
    expect(savedSurface.placements[0]!.sourcePxHeight).toBe(record.image.heightPx);
    expect(JSON.stringify(savedSurface)).not.toContain(record.source.originalImageUrl);

    const reloaded = document.createElement("div");
    mountApp(reloaded, { artworkAssetStore: assets.store });
    await vi.waitFor(() => expect(reloaded.querySelector("[data-surface-asset-status]")!.textContent).toContain("Bundled reference:"));
    const reloadedPreview = reloaded.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!;
    expect(reloadedPreview.dataset.assetId).toBe(record.assetId);
    expect(reloadedPreview.src).toBe(record.image.localImageUrl);
    expect(assets.store.put).not.toHaveBeenCalled();
    expect(assets.store.get).not.toHaveBeenCalled();

    reloadedPreview.onerror?.(new Event("error"));
    expect(reloaded.querySelector("[data-surface-asset-status]")!.textContent).toContain("Bundled preview unavailable");
    expect(reloadedPreview.hidden).toBe(true);
    const previewFailure = reloaded.querySelector("[data-surface-asset-status]")!.textContent;
    reloadedPreview.remove();
    reloadedPreview.onerror?.(new Event("error"));
    expect(reloaded.querySelector("[data-surface-asset-status]")!.textContent).toBe(previewFailure);

    const staleDesign = savedDesign() as { surface: Record<string, { placements: Array<Record<string, unknown>> }> };
    staleDesign.surface["tee/Classic tee"]!.placements[0]!.assetId = "builtin-met-999999";
    localStorage.setItem("patternworks_save_v1", JSON.stringify(staleDesign));
    const missingReference = document.createElement("div");
    mountApp(missingReference, { artworkAssetStore: assets.store });
    await vi.waitFor(() => expect(missingReference.querySelector("[data-surface-asset-status]")!.textContent).toContain("no longer available"));
    expect(missingReference.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!.hidden).toBe(true);
    expect(assets.store.get).not.toHaveBeenCalled();
  });

  it("stages and reloads a CMA reference using its institution and accession number", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store });
    toStyleStep(root);
    const record = ARTWORK_CATALOG.find((item) => item.assetId === "builtin-cma-109638")!;
    root.querySelector<HTMLButtonElement>(`[data-artwork-stage-id="${record.assetId}"]`)!.click();
    expect(root.querySelector<HTMLInputElement>("#surface-new-source")!.value)
      .toContain("Cleveland Museum of Art record 1928.269");
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    clickId(root, "surface-add");
    await vi.waitFor(() => expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")?.dataset.assetId)
      .toBe(record.assetId));
    clickId(root, "save-pattern");
    const saved = savedDesign();
    const savedSurface = (saved.surface as Record<string, { placements: Array<Record<string, unknown>> }>)
      ["tee/Classic tee"]!;
    expect(savedSurface.placements[0]!.assetId).toBe("builtin-cma-109638");
    expect(savedSurface.placements[0]!.sourceName).toContain("Cleveland Museum of Art record 1928.269");
    expect(JSON.stringify(savedSurface)).not.toContain("openaccess-cdn.clevelandart.org");

    const reloaded = document.createElement("div");
    mountApp(reloaded, { artworkAssetStore: assets.store });
    await vi.waitFor(() => expect(reloaded.querySelector<HTMLImageElement>("[data-surface-asset-preview]")?.dataset.assetId)
      .toBe(record.assetId));
    expect(reloaded.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!.src)
      .toBe(record.image.localImageUrl);
    expect(assets.store.put).not.toHaveBeenCalled();
    expect(assets.store.get).not.toHaveBeenCalled();
  });

  it("keeps manual placement creation working with no artwork or source reference", async () => {
    localStorage.clear();
    const root = document.createElement("div");
    mountApp(root);
    toStyleStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "unlinked-placement";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    root.querySelector<HTMLInputElement>("#surface-new-width")!.value = "10";
    root.querySelector<HTMLInputElement>("#surface-new-height")!.value = "6";

    clickId(root, "surface-add");
    await vi.waitFor(() => expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1));

    expect(root.querySelector<HTMLInputElement>('[data-surface-field="sourceName"]')!.value).toBe("");
    expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")!.hidden).toBe(true);
  });

  it("keeps the artwork target aligned when its placement or an earlier placement is removed", async () => {
    localStorage.clear();
    const root = document.createElement("div");
    mountApp(root);
    toStyleStep(root);

    const addBundledPlacement = async (recordIndex: number): Promise<void> => {
      const record = ARTWORK_CATALOG[recordIndex]!;
      const expectedPlacementCount = root.querySelectorAll("[data-surface-row]").length + 1;
      root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "";
      root.querySelector<HTMLButtonElement>(`[data-artwork-stage-id="${record.assetId}"]`)!.click();
      root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
      clickId(root, "surface-add");
      await vi.waitFor(() => expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(expectedPlacementCount));
    };

    await addBundledPlacement(0);
    await addBundledPlacement(1);
    let target = root.querySelector<HTMLSelectElement>("#surface-library-target")!;
    target.value = "0";
    target.dispatchEvent(new Event("change", { bubbles: true }));
    root.querySelector<HTMLButtonElement>('button[data-surface-remove-index="0"]')!.click();
    expect(root.querySelector<HTMLSelectElement>("#surface-library-target")!.value).toBe("");

    await addBundledPlacement(2);
    const shiftedPlacementId = root.querySelector<HTMLInputElement>('input[data-surface-index="1"][data-surface-field="id"]')!.value;
    target = root.querySelector<HTMLSelectElement>("#surface-library-target")!;
    target.value = "1";
    target.dispatchEvent(new Event("change", { bubbles: true }));
    root.querySelector<HTMLButtonElement>('button[data-surface-remove-index="0"]')!.click();
    expect(root.querySelector<HTMLSelectElement>("#surface-library-target")!.value).toBe("0");
    expect(root.querySelector("#surface-library-action-status")!.textContent).toContain(`Placement ${shiftedPlacementId} selected`);
  });

  it("clears UIQ artwork browsing filters without editing the design or losing the selected placement", async () => {
    localStorage.clear();
    const root = document.createElement("div");
    mountApp(root, { uiqArtworkEnabled: true });
    toStyleStep(root);

    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "saved-placement";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    clickId(root, "surface-add");
    await vi.waitFor(() => expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1));

    const target = root.querySelector<HTMLSelectElement>("#surface-library-target")!;
    target.value = "0";
    target.dispatchEvent(new Event("change", { bubbles: true }));
    const search = root.querySelector<HTMLInputElement>("#surface-library-search")!;
    search.value = "no matching artwork";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    const family = root.querySelector<HTMLSelectElement>("#surface-library-family")!;
    family.value = ARTWORK_CATALOG[0]!.use.garmentFamilies[0]!;
    family.dispatchEvent(new Event("change", { bubbles: true }));
    const printFilter = root.querySelector<HTMLSelectElement>("#surface-library-use-filter")!;
    printFilter.value = "panel";
    printFilter.dispatchEvent(new Event("change", { bubbles: true }));
    const assessment = root.querySelector<HTMLSelectElement>("#surface-library-assess-use")!;
    assessment.value = "all-over";
    assessment.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector(".artwork-library-result-count")!.textContent).toContain("0 of");
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1);

    root.querySelector<HTMLButtonElement>("#surface-library-clear")!.click();
    expect(search.value).toBe("");
    expect(root.querySelector<HTMLSelectElement>("#surface-library-category")!.value).toBe("");
    expect(family.value).toBe("");
    expect(root.querySelector<HTMLSelectElement>("#surface-library-role")!.value).toBe("");
    expect(printFilter.value).toBe("");
    expect(assessment.value).toBe("placement");
    expect(root.querySelector<HTMLSelectElement>("#surface-library-target")!.value).toBe("0");
    expect(root.querySelector(".artwork-library-result-count")!.textContent).toContain(`${ARTWORK_CATALOG.length} of`);
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1);
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="id"]')!.value).toBe("saved-placement");
  });

  it("keeps the UIQ artwork rollback exact and ignores an injected clear action", () => {
    localStorage.clear();
    const root = document.createElement("div");
    mountApp(root, { uiqArtworkEnabled: false });
    toStyleStep(root);
    const library = root.querySelector<HTMLDetailsElement>("details.artwork-library")!;
    expect(library.classList.contains("uiq-artwork")).toBe(false);
    expect(root.querySelector("#surface-library-clear")).toBeNull();
    expect(root.querySelector(".uiq-artwork-card")).toBeNull();

    const search = root.querySelector<HTMLInputElement>("#surface-library-search")!;
    search.value = "seed";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    const injected = document.createElement("button");
    injected.id = "surface-library-clear";
    root.querySelector("#style-host")!.append(injected);
    injected.click();
    expect(search.value).toBe("seed");
    expect(root.querySelector("#surface-library-clear")).not.toBeNull();
  });

  it("uses the stable bundled ID when an artwork title cannot form a placement name", () => {
    localStorage.clear();
    const record = ARTWORK_CATALOG[0]!;
    const titleDescriptor = Object.getOwnPropertyDescriptor(record, "title")!;
    Object.defineProperty(record, "title", { ...titleDescriptor, value: "--- !!!" });
    try {
      const root = document.createElement("div");
      mountApp(root);
      toStyleStep(root);
      root.querySelector<HTMLButtonElement>(`[data-artwork-stage-id="${record.assetId}"]`)!.click();
      expect(root.querySelector<HTMLInputElement>("#surface-new-id")!.value).toBe(record.assetId);
    } finally {
      Object.defineProperty(record, "title", titleDescriptor);
    }
  });

  it("replaces an existing placement's artwork metadata without changing its design values", async () => {
    localStorage.clear();
    const assets = memoryArtworkStore();
    const root = document.createElement("div");
    mountApp(root, { artworkAssetStore: assets.store });
    toStyleStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "existing-placement";
    root.querySelector<HTMLSelectElement>("#surface-new-kind")!.value = "patch";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    root.querySelector<HTMLInputElement>("#surface-new-width")!.value = "18.75";
    root.querySelector<HTMLInputElement>("#surface-new-height")!.value = "12.5";
    root.querySelector<HTMLInputElement>("#surface-new-source")!.value = "Previous source note";
    clickId(root, "surface-add");
    await vi.waitFor(() => expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1));

    const edit = (field: string, value: string): void => {
      const control = root.querySelector<HTMLInputElement | HTMLSelectElement>(
        `[data-surface-index="0"][data-surface-field="${field}"]`,
      )!;
      control.value = value;
      control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? "change" : "focusout", { bubbles: true }));
    };
    edit("dx", "3.25");
    edit("dy", "-2.5");
    edit("scale", "1.4");
    edit("rotationDeg", "37");
    edit("zOrder", "5");
    edit("sourcePxWidth", "900");
    edit("sourcePxHeight", "600");

    const record = ARTWORK_CATALOG[1]!;
    const placementTarget = root.querySelector<HTMLSelectElement>("#surface-library-target")!;
    placementTarget.value = "0";
    placementTarget.dispatchEvent(new Event("change", { bubbles: true }));
    root.querySelector<HTMLButtonElement>(`[data-artwork-apply-id="${record.assetId}"]`)!.click();
    await vi.waitFor(() => expect(root.querySelector<HTMLImageElement>("[data-surface-asset-preview]")?.dataset.assetId).toBe(record.assetId));

    expect(root.querySelector<HTMLInputElement>('[data-surface-field="id"]')!.value).toBe("existing-placement");
    expect(root.querySelector<HTMLSelectElement>('[data-surface-field="kind"]')!.value).toBe("patch");
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="pieceRole"]')!.value).toBe("front");
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="widthCm"]')!.value).toBe("18.75");
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="heightCm"]')!.value).toBe("12.5");
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="dx"]')!.value).toBe("3.25");
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="dy"]')!.value).toBe("-2.5");
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="scale"]')!.value).toBe("1.4");
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="rotationDeg"]')!.value).toBe("37");
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="zOrder"]')!.value).toBe("5");
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="sourcePxWidth"]')!.value).toBe(String(record.image.widthPx));
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="sourcePxHeight"]')!.value).toBe(String(record.image.heightPx));
    expect(root.querySelector<HTMLInputElement>('[data-surface-field="sourceName"]')!.value).toContain(record.title);
    expect(root.querySelector("#surface-library-action-status")!.textContent).toContain("were preserved");
    expect(assets.store.get).not.toHaveBeenCalled();
    expect(assets.store.put).not.toHaveBeenCalled();

    clickId(root, "save-pattern");
    const saved = savedDesign();
    const placement = (saved.surface as Record<string, { placements: Array<Record<string, unknown>> }>)["tee/Classic tee"]!.placements[0]!;
    expect(placement).toMatchObject({
      id: "existing-placement", kind: "patch", pieceRole: "front", widthCm: 18.75, heightCm: 12.5,
      assetId: record.assetId, sourcePxWidth: record.image.widthPx, sourcePxHeight: record.image.heightPx,
      zOrder: 5, sourceName: expect.stringContaining(record.title),
      transform: { dx: 3.25, dy: -2.5, scale: 1.4, rotationDeg: 37 },
    });
  });

  it("keeps the first-run journey on Garment and routes project backup bytes through the optional Electron binary-save bridge", async () => {
    localStorage.clear();
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const ids = ["a12b39ab-4b40-48a9-9499-59583010c112", "b23c40bc-5c51-49ba-a59a-60694121d223"];
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-project-package-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => ids.shift()!,
      now: () => "2026-09-24T16:00:00.000Z",
    });
    expect(workflow.initializedFirstRun).toBe(true);
    const saved: Array<{ filename: string; bytes: Uint8Array }> = [];
    const saveProjectPackage = vi.fn(async (filename: string, bytes: Uint8Array) => {
      saved.push({ filename, bytes });
      return { saved: true, filePath: "C:/test/project.infinidrip.zip" };
    });
    window.electronAPI = {
      saveFile: vi.fn(async () => ({ saved: true })),
      saveProjectPackage,
    };
    const root = document.createElement("div");
    document.body.append(root);
    try {
      localStorage.clear();
      mountApp(root, { projectWorkflow: workflow });
      expect([...root.querySelectorAll<HTMLButtonElement>(".journey-stage")].map((button) => [button.id, button.dataset.stageState]))
        .toEqual([["journey-step-start", "active"], ["journey-step-measure", "pending"], ["journey-step-fit", "pending"], ["journey-step-refine", "pending"], ["journey-step-output", "pending"]]);
      root.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;
      root.querySelector<HTMLButtonElement>("[data-project-action='export-package']")!.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toBe("Project backup exported."));
      await vi.waitFor(() => expect(saveProjectPackage).toHaveBeenCalledOnce());
      expect(saved[0]!.filename).toMatch(/\.infinidrip\.zip$/);
      expect(saved[0]!.bytes.slice(0, 4)).toEqual(new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
    } finally {
      workflow.close();
      root.remove();
      delete window.electronAPI;
      vi.unstubAllGlobals();
    }
  }, 20_000);

  it("resumes guided measurement drafts from the active local style without turning them into readings", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const factory = new IDBFactory();
    const settings = {
      repositoryOptions: { name: `app-capture-resume-${Date.now()}`, factory, crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => "a12b39ab-4b40-48a9-9499-59583010c112",
      now: () => "2026-09-24T16:00:00.000Z",
    };
    let workflow = await openProjectWorkflow(settings);
    let root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      root.querySelector<HTMLButtonElement>("#welcome-start")?.click();
      root.querySelector<HTMLButtonElement>("#journey-guided")!.click();
      await vi.waitFor(() => expect(root.querySelector(".measurement-capture-panel__field")).not.toBeNull());

      const fieldId = "body.chest-girth";
      const raw = root.querySelector<HTMLInputElement>(`[data-action="capture-edit-raw"][data-field-id="${fieldId}"]`)!;
      raw.value = " 40 1/8 ";
      raw.dispatchEvent(new Event("input", { bubbles: true }));
      const unit = root.querySelector<HTMLSelectElement>(`[data-action="capture-change-unit"][data-field-id="${fieldId}"]`)!;
      unit.value = "in";
      unit.dispatchEvent(new Event("change", { bubbles: true }));
      const note = root.querySelector<HTMLInputElement>(`[data-action="capture-edit-source"][data-field-id="${fieldId}"]`)!;
      note.value = "Tape note, unconfirmed";
      note.dispatchEvent(new Event("input", { bubbles: true }));

      await vi.waitFor(async () => {
        const record = await workflow.loadMeasurementCapture("tee");
        expect(record?.drafts).toEqual([{
          fieldId, rawValue: " 40 1/8 ", enteredUnit: "in", sourceNote: "Tape note, unconfirmed",
          captureMethod: "", captureDate: "", measurer: "",
        }]);
      });
      const beforeReload = await workflow.loadMeasurementCapture("tee");
      expect(beforeReload?.session.fields.find((field) => field.fieldId === fieldId)?.readings).toEqual([]);
      root.remove();
      workflow.close();

      workflow = await openProjectWorkflow(settings);
      root = document.createElement("div");
      document.body.append(root);
      mountApp(root, { projectWorkflow: workflow });
      root.querySelector<HTMLButtonElement>("#welcome-start")?.click();
      root.querySelector<HTMLButtonElement>("#journey-guided")!.click();
      await vi.waitFor(() => expect(
        root.querySelector<HTMLInputElement>(`[data-action="capture-edit-raw"][data-field-id="${fieldId}"]`)?.value,
      ).toBe(" 40 1/8 "));
      expect(root.querySelector<HTMLSelectElement>(`[data-action="capture-change-unit"][data-field-id="${fieldId}"]`)!.value).toBe("in");
      expect(root.querySelector<HTMLInputElement>(`[data-action="capture-edit-source"][data-field-id="${fieldId}"]`)!.value)
        .toBe("Tape note, unconfirmed");
      const afterReload = await workflow.loadMeasurementCapture("tee");
      expect(afterReload?.session.id).toBe(beforeReload?.session.id);
      expect(afterReload?.session.fields.find((field) => field.fieldId === fieldId)?.readings).toEqual([]);
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 20_000);

  it("keeps Measure and garment selection in place when a pending guided capture cannot be saved", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const ids = ["a12b39ab-4b40-48a9-9499-59583010c112", "b23c40bc-5c51-49ba-a59a-60694121d223"];
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-capture-save-failure-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => ids.shift() ?? webcrypto.randomUUID(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    const styleId = workflow.snapshot.activeStyle.id;
    const session = getCaptureFieldDefinitions("tee").reduce((current, definition, index) => addCaptureReadingForField(
      current,
      definition.id,
      {
        id: webcrypto.randomUUID(),
        rawValue: String(definition.defaultValue),
        enteredUnit: definition.unit,
        provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
        evidenceStatus: "UNCONFIRMED",
        sourceLabel: "Explicit test fixture, not fit-qualified.",
        captureMethod: null,
        capturedAt: null,
        measurer: null,
      },
      `2026-09-24T16:00:${String(index + 1).padStart(2, "0")}.000Z`,
    ), createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", "2026-09-24T16:00:00.000Z", styleId));
    await workflow.saveMeasurementCapture(session, []);
    const failingSave = vi.spyOn(workflow, "saveMeasurementCapture")
      .mockRejectedValueOnce(new Error("synthetic capture persistence failure"))
      .mockRejectedValueOnce("synthetic non-Error capture persistence failure");
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector(".measurement-capture-panel__field")).not.toBeNull());
      const raw = root.querySelector<HTMLInputElement>('[data-action="capture-edit-raw"][data-field-id="body.chest-girth"]')!;
      raw.value = "40 1/8";
      raw.dispatchEvent(new Event("input", { bubbles: true }));

      clickId(root, "journey-next");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("failed"));
      expect(root.querySelector<HTMLElement>("#infini-shell")?.dataset.stage).toBe("measure");
      expect(root.querySelector("#project-persistence-state")?.textContent).toContain("synthetic capture persistence failure");

      raw.value = "40 1/8, second attempt";
      raw.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(failingSave).toHaveBeenCalledTimes(2));
      clickId(root, "journey-step-start");
      clickId(root, "garment-skirt");
      await vi.waitFor(() => expect(root.querySelector("#project-persistence-state")?.textContent)
        .toBe("Guided measurements could not be saved."));
      expect(root.querySelector("#current-garment")?.textContent).toBe("Tee");
      expect(root.querySelector<HTMLElement>("#infini-shell")?.dataset.stage).toBe("start");
      expect(root.querySelector("#project-persistence-state")?.textContent).toBe("Guided measurements could not be saved.");
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 20_000);

  it("clears a pending guided-capture save timer when unmounting", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-capture-timer-cleanup-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      const session = createMeasurementCaptureSession(
        webcrypto.randomUUID(), "tee", "2026-09-24T16:00:00.000Z", workflow.snapshot.activeStyle.id,
      );
      await workflow.saveMeasurementCapture(session, []);
      mountApp(root, { projectWorkflow: workflow });
      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector(".measurement-capture-panel__field")).not.toBeNull());

      const firstFieldId = getCaptureFieldDefinitions("tee")[0]!.id;
      const preset = root.querySelector<HTMLButtonElement>(
        `[data-action="capture-accept-preset"][data-field-id="${firstFieldId}"]`,
      )!;
      preset.click(); // Schedules the 250 ms persistence debounce.
      const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");
      unmountApp();
      expect(clearTimeoutSpy).toHaveBeenCalled();
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  });

  it("creates a one-size custom Skirt through the empty recipe-option fallback", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-custom-skirt-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickId(root, "welcome-start");
      clickId(root, "garment-skirt");
      await vi.waitFor(() => expect(root.querySelector("#current-garment")?.textContent).toBe("Skirt"));
      const recipe = GARMENTS.find((candidate) => candidate.name === "skirt")!;
      expect(recipe.options).toBeUndefined();

      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector(".measurement-capture-panel__field")).not.toBeNull());
      for (const definition of getFieldDefinitions("skirt")) {
        const preset = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')]
          .find((button) => button.dataset.fieldId === definition.id);
        if (!preset) throw new Error(`No digital preset button for ${definition.id}`);
        preset.click();
      }

      expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(false);
      clickId(root, "journey-next");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#infini-shell")?.dataset.stage).toBe("fit"),
        { timeout: 20_000 });
      expect(workflow.snapshot.activeStyle.recipeId).toBe("skirt");
      expect(workflow.snapshot.activeStyle.design.garmentOptions.skirt).toEqual({});
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 20_000);

  it("turns a ready guided capture into one saved custom style and withholds whole-run controls", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-custom-size-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    await workflow.renameActiveStyle("Custom Woven shirt");
    const root = document.createElement("div");
    document.body.append(root);
    let reopenedRoot: HTMLDivElement | null = null;
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickId(root, "welcome-start");
      clickId(root, "garment-woven-shirt");
      await vi.waitFor(() => expect(root.querySelector("#current-garment")?.textContent).toBe("Woven shirt"));
      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector(".measurement-capture-panel__field")).not.toBeNull(), { timeout: 20_000 });
      for (const definition of getFieldDefinitions("woven-shirt")) {
        const presets = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')];
        const preset = presets
          .find((button) => button.dataset.fieldId === definition.id)!;
        if (!preset) throw new Error(`No digital preset button for ${definition.id}; rendered fields: ${presets.map((button) => button.dataset.fieldId).join(", ")}`);
        preset.click();
      }
      const unfinishedRaw = root.querySelector<HTMLInputElement>(
        '[data-action="capture-edit-raw"][data-field-id="body.chest-girth"]',
      )!;
      unfinishedRaw.value = "103";
      unfinishedRaw.dispatchEvent(new Event("input", { bubbles: true }));
      expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(false);
      let releaseCreation!: () => void;
      let signalCreation!: () => void;
      let signalCreationFinished!: () => void;
      const creationBlocked = new Promise<void>((resolve) => { releaseCreation = resolve; });
      const creationStarted = new Promise<void>((resolve) => { signalCreation = resolve; });
      const creationFinished = new Promise<void>((resolve) => { signalCreationFinished = resolve; });
      const createCustomStyle = workflow.createCustomSizeStyle.bind(workflow);
      const createCustomStyleSpy = vi.spyOn(workflow, "createCustomSizeStyle").mockImplementation(async (...args) => {
        signalCreation();
        await creationBlocked;
        try {
          return await createCustomStyle(...args);
        } finally {
          signalCreationFinished();
        }
      });
      clickId(root, "journey-next");
      await creationStarted;
      root.querySelector<HTMLButtonElement>("#journey-next")!.dispatchEvent(new Event("click", { bubbles: true }));
      expect(createCustomStyleSpy).toHaveBeenCalledOnce();
      releaseCreation();
      await creationFinished;
      const persistenceStatus = root.querySelector<HTMLElement>("#project-persistence-state")!;
      if (persistenceStatus.dataset.state === "failed") throw new Error(persistenceStatus.textContent ?? "Custom style save failed.");
      expect(isCustomOneSizeStyle(workflow.snapshot.activeStyle)).toBe(true);
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#infini-shell")?.dataset.stage).toBe("fit"));

      expect(workflow.snapshot.styles).toHaveLength(2);
      expect(workflow.snapshot.styles[0]).toMatchObject({ recipeId: "tee", name: "Custom Woven shirt" });
      expect(workflow.snapshot.activeStyle.name).toBe("Custom Woven shirt 2");
      expect(root.querySelector<HTMLElement>("#infini-shell")?.dataset.stage).toBe("fit");
      expect(root.querySelector(".measurement-capture-panel")).toBeNull();
      expect([...root.querySelector<HTMLSelectElement>("#export-size")!.options].map((option) => option.textContent))
        .toEqual(["One size"]);
      const oneSizePicker = root.querySelector<HTMLSelectElement>("#export-size")!;
      oneSizePicker.add(new Option("Injected graded step", "2"));
      oneSizePicker.value = "2";
      oneSizePicker.dispatchEvent(new Event("change", { bubbles: true }));
      expect(oneSizePicker.value).toBe("__one-size__");
      expect([...oneSizePicker.options].map((option) => option.textContent)).toEqual(["One size"]);
      expect(root.querySelector<HTMLButtonElement>("#garment-tee")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#garment-woven-shirt")!.disabled).toBe(false);
      expect(root.querySelector<HTMLButtonElement>("#nest-marker")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.title).toContain("approve a grade plan");
      expect(root.querySelector<HTMLButtonElement>("#export-projector")!.title).toContain("approve a grade plan");
      expect(await workflow.loadMeasurementCapture("woven-shirt")).toMatchObject({
        styleId: workflow.snapshot.activeStyle.id,
        session: { styleId: workflow.snapshot.activeStyle.id },
        drafts: [expect.objectContaining({ fieldId: "body.chest-girth", rawValue: "103" })],
      });
      expect(currentFieldObservation(
        workflow.snapshot.fieldObservations.find((record) => record.styleId === workflow.snapshot.activeStyle.id)!,
        getFieldDefinitions("woven-shirt")[0]!,
      )?.provenance).toBe("PRESET");

      clickId(root, "journey-next");
      clickId(root, "view-check");
      const customCheckText = root.querySelector("#canvas-host")?.textContent ?? "";
      expect(customCheckText).not.toContain("Size run grows in order");
      expect(customCheckText).toContain("Single custom size");
      expect(customCheckText).toContain("whole-run Tech Pack, Projector, and Marker outputs are not generated in this step");
      clickId(root, "journey-next");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#infini-shell")?.dataset.stage).toBe("output"));
      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("saved"));
      const manager = root.querySelector<HTMLElement>("#project-manager-host")!;
      manager.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;
      const freeze = manager.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      expect(freeze.disabled).toBe(true);
      expect(manager.querySelector("#project-freeze-guidance")?.textContent)
        .toContain("Whole-run output capture is unavailable until you review and approve a grade plan.");
      expect(workflow.snapshot.exportManifests).toHaveLength(0);
      freeze.removeAttribute("disabled");
      freeze.click();
      await vi.waitFor(() => expect(manager.querySelector("#project-manager-status")?.textContent).toContain("not ready"));
      expect(workflow.snapshot.exportManifests).toHaveLength(0);
      const saveFile = vi.fn(async (filename: string, _content: string) => ({ saved: true, filePath: filename }));
      window.electronAPI = { saveFile };
      const selectedSvgButton = root.querySelector<HTMLButtonElement>("#export-svg")!;
      await vi.waitFor(() => expect(selectedSvgButton.disabled).toBe(false));
      for (const id of ["#export-cad-dxf", "#export-dxf-source-package"]) {
        const button = root.querySelector<HTMLButtonElement>(id)!;
        expect(button.disabled).toBe(true);
        expect(button.title).toContain("registered recipe sizes");
      }
      const cadButton = root.querySelector<HTMLButtonElement>("#export-cad-dxf")!;
      cadButton.disabled = false; // Exercise the handler's stale/programmatic custom-size guard.
      cadButton.click();
      await vi.waitFor(() => expect(root.querySelector("#persist-status")?.textContent)
        .toContain("CAD package export currently requires a registered recipe size."));
      selectedSvgButton.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce());
      expect(saveFile.mock.calls[0]![0]).toBe("woven-shirt-One size.svg");
      delete window.electronAPI;

      const oneSizeDesign = workflow.snapshot.activeStyle.design;
      await workflow.saveActiveDesign({
        ...oneSizeDesign,
        workspace: { ...oneSizeDesign.workspace, view: "fabric", nestScope: "marker" },
      });
      reopenedRoot = document.createElement("div");
      document.body.append(reopenedRoot);
      mountApp(reopenedRoot, { projectWorkflow: workflow });
      expect(reopenedRoot.querySelector<HTMLButtonElement>("#nest-marker")!.disabled).toBe(true);
      expect(reopenedRoot.querySelector<HTMLButtonElement>("#nest-marker")!.title).toContain("approve a grade plan");
      expect(reopenedRoot.querySelector("#canvas-host")?.textContent).toContain("Create and approve a grade plan before generating a size run.");
      reopenedRoot.querySelector<HTMLButtonElement>("#load-pattern")!.click();
      await vi.waitFor(() => expect(reopenedRoot?.querySelector("#persist-status")?.textContent).toContain("Loaded"));
      clickId(reopenedRoot, "view-nest");
      expect(reopenedRoot.querySelector("#canvas-host")?.textContent).toContain("Create and approve a grade plan before generating a size run.");
      clickId(reopenedRoot, "view-spec");
      const customSpec = reopenedRoot.querySelector("#canvas-host table");
      expect(customSpec?.querySelector("tr")?.textContent).toContain("One size");
      const wovenRecipe = GARMENTS.find((candidate) => candidate.name === "woven-shirt")!;
      const oneSizeBlock = wovenRecipe.draft(
        oneSizeDesign.measurements, oneSizeDesign.garmentOptions["woven-shirt"],
      );
      const wovenPoms = wovenRecipe.poms;
      const specRows = [...customSpec!.querySelectorAll("tr")].slice(1);
      expect(specRows.map((row) => row.children[0]?.textContent)).toEqual(wovenPoms.map((pom) => pom.label));
      expect(specRows.map((row) => row.children[2]?.textContent)).toEqual(
        wovenPoms.map((pom) => (Math.round(pom.measure(oneSizeBlock) * 10) / 10).toFixed(1)),
      );
      expect(customSpec?.textContent).not.toMatch(/\b(?:XS|S|M|L|XL)\b/);
      reopenedRoot.querySelector<HTMLButtonElement>("#garment-tee")!.dispatchEvent(new Event("click", { bubbles: true }));
      expect(reopenedRoot.querySelector("#current-garment")?.textContent).toBe("Woven shirt");
      reopenedRoot.querySelector<HTMLButtonElement>("#nest-marker")!.dispatchEvent(new Event("click", { bubbles: true }));
      expect(reopenedRoot.querySelector<HTMLButtonElement>("#nest-marker")!.disabled).toBe(true);

      const activeRoot = reopenedRoot;
      expect(isCustomOneSizeStyle(workflow.snapshot.activeStyle)).toBe(true);
      const gradePlanReload = vi.spyOn(workflow, "loadGradePlan");
      clickId(activeRoot, "journey-step-measure");
      clickId(activeRoot, "journey-guided");
      await vi.waitFor(() => expect(activeRoot.querySelector(".measurement-capture-panel__field")).not.toBeNull(),
        { timeout: 20_000 });
      const changedCapture = activeRoot.querySelector<HTMLInputElement>(
        '[data-action="capture-edit-raw"][data-field-id="body.chest-girth"]',
      )!;
      changedCapture.value = "104";
      changedCapture.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(gradePlanReload).toHaveBeenCalledWith("woven-shirt"), { timeout: 10_000 });
    } finally {
      delete window.electronAPI;
      workflow.close();
      reopenedRoot?.remove();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 240_000);

  it("freezes the reviewed standard graded outputs through the project manager", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-standard-freeze-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-09-27T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      reachExportStage(root);
      const manager = root.querySelector<HTMLDetailsElement>(".project-manager-details")!;
      manager.open = true;
      const freeze = root.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      await vi.waitFor(() => expect(freeze.disabled).toBe(false), { timeout: 10_000 });
      freeze.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain("Frozen"),
        { timeout: 20_000 });
      expect(workflow.snapshot.exportManifests).toHaveLength(1);
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 20_000);

  it("freezes the reviewed T06 V-neck outputs including the selected-size band SVG and Tech Pack", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-standard-freeze-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-09-27T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-tee-vneck-digital-v1");
      const bandLength = root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!;
      const bandWidth = root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]')!;
      bandLength.value = "84";
      bandLength.dispatchEvent(new Event("input", { bubbles: true }));
      bandWidth.value = "2.4";
      bandWidth.dispatchEvent(new Event("input", { bubbles: true }));
      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("saved"),
        { timeout: 10_000 });
      reachExportStage(root);
      const manager = root.querySelector<HTMLDetailsElement>(".project-manager-details")!;
      manager.open = true;
      const freeze = root.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      await vi.waitFor(() => expect(freeze.disabled).toBe(false), { timeout: 10_000 });
      freeze.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain("Frozen"),
        { timeout: 20_000 });
      expect(workflow.snapshot.exportManifests).toHaveLength(1);
      const manifest = workflow.snapshot.exportManifests[0]!;
      expect(manifest.schemaVersion).toBe(4);
      expect(manifest.artifacts.map((artifact) => artifact.artifactId)).toContain("selected-size-vneck-band-svg");
      expect(manifest.artifacts.map((artifact) => artifact.artifactId)).toContain("selected-size-vneck-band-tech-pack-pdf");
      const frozenBand = await workflow.readFrozenArtifact(manifest.manifestId, "selected-size-vneck-band-svg");
      const frozenVBandTechPack = await workflow.readFrozenArtifact(manifest.manifestId, "selected-size-vneck-band-tech-pack-pdf");
      const frozenWholeRunTechPack = await workflow.readFrozenArtifact(manifest.manifestId, "whole-run-tech-pack-pdf");
      expect(await frozenBand.artifact.bytes.text()).toContain('data-v-forming-join="start"');
      const techPackText = await frozenVBandTechPack.artifact.bytes.text();
      expect(techPackText).toContain("Measured selected-size body neckline");
      expect(techPackText).toContain("Finished width 2.4 cm");
      const wholeRunTechPackText = await frozenWholeRunTechPack.artifact.bytes.text();
      expect(wholeRunTechPackText).toContain("V-band output is available only in the selected-size V-band Tech Pack;");
      expect(wholeRunTechPackText).toContain("graded-size V-band instructions or pattern output.");
      expect(wholeRunTechPackText).not.toContain("V-band settings:");
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 20_000);

  it("freezes the selected-size V-band for an approved custom-size grade plan", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const now = "2026-09-27T12:00:00.000Z";
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-vneck-grade-plan-freeze-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => now,
    });
    const starterRoot = document.createElement("div");
    const root = document.createElement("div");
    document.body.append(starterRoot, root);
    try {
      mountApp(starterRoot, { projectWorkflow: workflow });
      clickIfPresent(starterRoot, "welcome-start");
      clickId(starterRoot, "starter-tee-vneck-digital-v1");
      const seededDesign = workflow.snapshot.activeStyle.design;
      const sessionStart = createMeasurementCaptureSession(
        webcrypto.randomUUID(), "tee", now, workflow.snapshot.activeStyle.id,
      );
      let session = sessionStart;
      for (const [index, definition] of getCaptureFieldDefinitions("tee").entries()) {
        session = addCaptureReadingForField(session, definition.id, {
          id: webcrypto.randomUUID(),
          rawValue: String(definition.defaultValue),
          enteredUnit: definition.unit,
          provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
          evidenceStatus: "UNCONFIRMED",
          sourceLabel: "Synthetic digital test input; no physical fit assessment.",
          captureMethod: null,
          capturedAt: null,
          measurer: null,
        }, new Date(Date.parse(now) + index + 1).toISOString());
      }
      await workflow.loadMeasurementCapture("tee");
      await workflow.saveMeasurementCapture(session, []);
      const capturedDesign = materializeCustomSizeDesign(seededDesign, session);
      const customDesign = {
        ...capturedDesign,
        garmentOptions: {
          ...capturedDesign.garmentOptions,
          tee: { ...capturedDesign.garmentOptions.tee, teeVNeckDropCm: 5 },
        },
      };
      await workflow.createCustomSizeStyle("Synthetic V-neck grade plan", customDesign);

      const style = workflow.snapshot.activeStyle;
      const options: GarmentOptions = customDesign.garmentOptions.tee ?? {};
      const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
      const sourceInputs = {
        measurements: Object.fromEntries(recipe.fields.map((field) => [field, customDesign.measurements[field]])),
        options: Object.fromEntries((recipe.options ?? []).flatMap((option) => {
          const value = options[option.id];
          return value === undefined ? [] : [[option.id, value]];
        })),
      };
      const sourceBlock = recipe.draft(customDesign.measurements, options);
      const fingerprint = await editEngine.semanticEditSourceFingerprint(
        recipe.name, sourceBlock, webcrypto as unknown as Crypto, sourceInputs,
      );
      await workflow.saveActiveDesign({
        ...style.design,
        semanticEdits: semanticEditEngine.emptySemanticEditDocument(recipe.name, fingerprint, sourceInputs),
      });
      const capture = await workflow.loadMeasurementCapture("tee");
      expect(capture).not.toBeNull();
      const contextResult = await gradePlanContext.createGradePlanContext(
        workflow.snapshot.project.id,
        workflow.snapshot.activeStyle,
        capture!,
        webcrypto as unknown as Crypto,
      );
      expect(contextResult.ok).toBe(true);
      if (!contextResult.ok) throw new Error(contextResult.errors.join(" "));

      const at = (offset: number): string => new Date(Date.parse(now) + 60_000 + offset).toISOString();
      const created = gradePlan.createGradePlanDraft(
        contextResult.value.binding, contextResult.value.targets, at(0),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) throw new Error(created.errors.join(" "));
      let plan = await workflow.saveGradePlan(created.value);
      const configured = gradePlan.configureGradePlan(created.value, {
        basis: {
          kind: "user-authored-digital-rule",
          decision: "Synthetic integration fixture only.",
          digitalRange: "S and M; no physical grading claim.",
        },
        declaredRange: "S and M only; synthetic digital verification.",
        baseSizeLabel: "M",
        sizes: [{ label: "S", position: -1 }, { label: "M", position: 0 }],
        exceptions: [],
      }, at(1));
      expect(configured.ok).toBe(true);
      if (!configured.ok) throw new Error(configured.errors.join(" "));
      plan = await workflow.saveGradePlan(configured.value);
      const completedDraft = gradePlan.updateGradePlanDraft(plan, {
        basis: plan.basis,
        declaredRange: plan.declaredRange,
        baseSizeLabel: plan.baseSizeLabel,
        sizes: plan.sizes,
        targets: plan.targets.map((target) => ({
          ...target,
          deltas: target.deltas.map((delta) => ({
            ...delta,
            deltaFromBase: delta.sizeLabel === "S" ? 0 : delta.deltaFromBase,
          })),
        })),
        exceptions: plan.exceptions,
      }, at(2));
      expect(completedDraft.ok).toBe(true);
      if (!completedDraft.ok) throw new Error(completedDraft.errors.join(" "));
      plan = await workflow.saveGradePlan(completedDraft.value);
      const targetIds = plan.targets.map((target) => target.targetId);
      const reviewed = gradePlan.reviewGradePlan(plan, targetIds, contextResult.value.binding, at(100));
      expect(reviewed.ok).toBe(true);
      if (!reviewed.ok) throw new Error(reviewed.errors.join(" "));
      plan = await workflow.saveGradePlan(reviewed.value);
      const approved = gradePlan.approveGradePlan(plan, targetIds, contextResult.value.binding, at(101));
      expect(approved.ok).toBe(true);
      if (!approved.ok) throw new Error(approved.errors.join(" "));
      const approvedPlan = await workflow.saveGradePlan(approved.value);

      mountApp(root, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent)
        .toBe("Approved grade-plan record"), { timeout: 20_000 });
      reachExportStage(root);
      const exportedTechPacks = new Map<string, string>();
      const saveTechPack = vi.fn(async (filename: string, content: string) => {
        exportedTechPacks.set(filename, content);
        return { saved: true, filePath: filename };
      });
      window.electronAPI = { saveFile: saveTechPack };
      const exportSize = root.querySelector<HTMLSelectElement>("#export-size")!;
      exportSize.value = "S";
      exportSize.dispatchEvent(new Event("change", { bubbles: true }));

      const selectedTechPack = root.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!;
      expect(selectedTechPack.disabled).toBe(false);
      selectedTechPack.click();
      await vi.waitFor(() => expect(exportedTechPacks.has("tee-S-selected-techpack.pdf")).toBe(true), { timeout: 20_000 });
      const selectedTechPackText = exportedTechPacks.get("tee-S-selected-techpack.pdf")!;
      expect(selectedTechPackText).toContain("Provisional digital V-band construction");
      expect(selectedTechPackText).toContain("Measured selected-size body neckline");

      const wholeRunExport = root.querySelector<HTMLButtonElement>("#export-techpack")!;
      expect(wholeRunExport.disabled).toBe(false);
      wholeRunExport.click();
      await vi.waitFor(() => expect(exportedTechPacks.has("tee-techpack.pdf")).toBe(true), { timeout: 20_000 });
      const wholeRunExportText = exportedTechPacks.get("tee-techpack.pdf")!;
      expect(wholeRunExportText).toContain("V-band output is available only in the selected-size V-band Tech Pack;");
      expect(wholeRunExportText).toContain("graded-size V-band instructions or pattern output.");
      expect(wholeRunExportText).not.toContain("V-band settings:");

      root.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;
      const freeze = root.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      await vi.waitFor(() => expect(freeze.disabled).toBe(false), { timeout: 20_000 });
      freeze.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain("Frozen"),
        { timeout: 20_000 });

      expect(workflow.snapshot.exportManifests).toHaveLength(1);
      const manifest = workflow.snapshot.exportManifests[0]!;
      expect(manifest.schemaVersion).toBe(4);
      expect(manifest.payload.approvalRefs).toHaveLength(1);
      expect(manifest.payload.approvalRefs[0]).toMatch(/^grade-plan-sha256:[0-9a-f]{64}$/);
      expect(workflow.snapshot.gradePlans).toContainEqual(approvedPlan);
      expect(manifest.artifacts.map((artifact) => artifact.artifactId)).toContain("selected-size-vneck-band-svg");
      expect(manifest.artifacts.map((artifact) => artifact.artifactId)).toContain("selected-size-vneck-band-tech-pack-pdf");
      const vBandTechPack = await workflow.readFrozenArtifact(manifest.manifestId, "selected-size-vneck-band-tech-pack-pdf");
      expect(await vBandTechPack.artifact.bytes.text()).toContain("Measured selected-size body neckline");
      const wholeRunTechPack = await workflow.readFrozenArtifact(manifest.manifestId, "whole-run-tech-pack-pdf");
      const wholeRunText = await wholeRunTechPack.artifact.bytes.text();
      expect(wholeRunText).toContain("selected-size V-band Tech Pack");
      expect(wholeRunText).not.toContain("V-band settings:");
    } finally {
      delete window.electronAPI;
      workflow.close();
      starterRoot.remove();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 60_000);

  it("gates whole-run outputs on exact plan readiness and invalidates approval after edits", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const now = "2026-09-27T06:00:00.000Z";
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-grade-plan-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => now,
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      await workflow.loadMeasurementCapture("tee");
      let session = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", now, workflow.snapshot.activeStyle.id);
      for (const [index, definition] of getCaptureFieldDefinitions("tee").entries()) {
        session = addCaptureReadingForField(session, definition.id, {
          id: webcrypto.randomUUID(),
          rawValue: String(definition.defaultValue),
          enteredUnit: definition.unit,
          provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
          evidenceStatus: "UNCONFIRMED",
          sourceLabel: "Explicit digital test input; not a fit assessment.",
          captureMethod: null,
          capturedAt: null,
          measurer: null,
        }, new Date(Date.parse(now) + index + 1).toISOString());
      }
      await workflow.saveMeasurementCapture(session, []);
      const customDesign = materializeCustomSizeDesign(workflow.snapshot.activeStyle.design, session);
      const teeStarter = STARTER_REGISTRY.entries.find((entry) => entry.entryId === "tee-classic-digital-v1")!;
      const customDesignWithStarterOrigin = {
        ...customDesign,
        workspace: { ...customDesign.workspace, starterOrigin: starterOriginForEntry(teeStarter) },
      };
      await workflow.createCustomSizeStyle("Grade Plan Test", customDesignWithStarterOrigin);
      expect(workflow.snapshot.activeStyle.design.workspace.starterOrigin?.entryId).toBe(teeStarter.entryId);
      const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
      const options = customDesign.garmentOptions.tee ?? {};
      const sourceInputs = {
        measurements: Object.fromEntries(recipe.fields.map((field) => [field, customDesign.measurements[field]])),
        options: Object.fromEntries((recipe.options ?? []).flatMap((option) => {
          const value = options[option.id];
          return value === undefined ? [] : [[option.id, value]];
        })),
      };
      const sourceBlock = recipe.draft(customDesign.measurements, options);
      const fingerprint = await editEngine.semanticEditSourceFingerprint(
        recipe.name, sourceBlock, webcrypto as unknown as Crypto, sourceInputs,
      );
      await workflow.saveActiveDesign({
        ...workflow.snapshot.activeStyle.design,
        semanticEdits: semanticEditEngine.emptySemanticEditDocument(recipe.name, fingerprint, sourceInputs),
      });
      mountApp(root, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(
        root.querySelector<HTMLButtonElement>('[data-grade-plan-action="create"]')?.disabled,
        root.querySelector(".grade-plan-panel")?.textContent ?? root.textContent,
      ).toBe(false), { timeout: 20_000 });

      expect(root.querySelector<HTMLElement>("#starter-origin-status")?.hidden).toBe(false);
      expect(root.querySelector<HTMLElement>("#starter-origin-status")?.textContent).toContain("Starting design:");
      const action = (name: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`[data-grade-plan-action="${name}"]`)!;
      const edit = (selector: string, value: string): void => {
        const input = root.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      const failedCreate = vi.spyOn(workflow, "saveGradePlan").mockRejectedValueOnce(new Error("synthetic grade-plan write failure"));
      action("create").click();
      await vi.waitFor(() => expect(root.textContent).toContain("synthetic grade-plan write failure"));
      failedCreate.mockRestore();
      action("create").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Draft — not reviewed"));

      const basis = (): HTMLSelectElement => root.querySelector<HTMLSelectElement>("[data-grade-plan-basis]")!;
      const fillPlanMetadata = (): void => {
        basis().value = "user-authored-digital-rule";
        basis().dispatchEvent(new Event("change", { bubbles: true }));
        edit("[data-grade-plan-decision]", "Test product decision");
        edit("[data-grade-plan-digital-range]", "S through L; digital rules only");
        edit("[data-grade-plan-range]", "S, M, L; unsupported edges unresolved");
        edit("[data-grade-plan-base-size]", "m");
        edit("[data-grade-plan-sizes]", "S\nM\nL");
      };
      const failedDraftSave = vi.spyOn(workflow, "saveGradePlan").mockRejectedValueOnce("synthetic non-Error grade-plan failure");
      action("save-draft").click();
      await vi.waitFor(() => expect(root.textContent).toContain("The grade-plan action could not be completed."));
      failedDraftSave.mockRestore();
      basis().add(new Option("Unsupported", "unsupported"));
      basis().value = "unsupported";
      basis().dispatchEvent(new Event("change", { bubbles: true }));
      action("save-draft").click();
      await vi.waitFor(() => expect(root.textContent).toContain("Choose a supported grade-plan basis."));
      fillPlanMetadata();
      edit("[data-grade-plan-base-size]", "");
      action("save-draft").click();
      await vi.waitFor(() => expect(root.textContent).toContain("Name the plan’s base size."));
      fillPlanMetadata();
      edit("[data-grade-plan-sizes]", "S\ns\nL");
      action("save-draft").click();
      await vi.waitFor(() => expect(root.textContent).toContain("Size label “s” is duplicated."));
      fillPlanMetadata();
      action("save-draft").click();
      await vi.waitFor(() => expect(root.querySelectorAll<HTMLInputElement>("[data-grade-plan-delta]").length).toBeGreaterThan(0));

      const invalidDelta = root.querySelector<HTMLInputElement>('[data-grade-plan-delta]:not([readonly])')!;
      Object.defineProperty(invalidDelta, "value", { configurable: true, get: () => "1e309" });
      action("save-draft").click();
      await vi.waitFor(() => expect(root.textContent).toContain("Each size change must be a finite number."));

      const exception = root.querySelector<HTMLInputElement>("[data-grade-plan-exception]")!;
      exception.checked = true;
      exception.dispatchEvent(new Event("input", { bubbles: true }));
      edit(`[data-grade-plan-exception-reason][data-target-id="${exception.dataset.targetId}"][data-size-label="${exception.dataset.sizeLabel}"]`, "Not used in the smallest size");
      for (const input of root.querySelectorAll<HTMLInputElement>("[data-grade-plan-delta]")) {
        if (input.readOnly) continue;
        if (input.dataset.targetId === exception.dataset.targetId && input.dataset.sizeLabel === exception.dataset.sizeLabel) continue;
        input.value = "0";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      action("save-draft").click();
      await vi.waitFor(() => expect({
        disabled: action("review").disabled,
        issues: root.querySelector(".grade-plan-issues")?.textContent ?? null,
        status: root.querySelector(".grade-plan-status")?.textContent,
      }).toEqual({ disabled: false, issues: null, status: "Draft — not reviewed" }));
      action("review").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Reviewed; approval still required"));
      action("approve").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Approved grade-plan record"));
      expect((await workflow.loadGradePlan("tee"))?.status).toBe("approved");
      expect(root.querySelector<HTMLButtonElement>("#nest-marker")?.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#nest-marker")?.title)
        .toContain("approved run must pass geometry and exact POM checks");

      const freeze = root.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      root.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;
      await vi.waitFor(() => expect(root.querySelector("#project-freeze-guidance")?.textContent)
        .toContain("leaves a required drafting input unresolved"));
      expect(freeze.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#export-projector")!.disabled).toBe(true);

      const approvedException = root.querySelector<HTMLInputElement>("[data-grade-plan-exception]:checked")!;
      const exceptionTargetId = approvedException.dataset.targetId!;
      const exceptionSizeLabel = approvedException.dataset.sizeLabel!;
      approvedException.checked = false;
      approvedException.dispatchEvent(new Event("input", { bubbles: true }));
      edit(`[data-grade-plan-exception-reason][data-target-id="${exceptionTargetId}"][data-size-label="${exceptionSizeLabel}"]`, "");
      const mismatchedPom = [...root.querySelectorAll<HTMLInputElement>("[data-grade-plan-delta]")]
        .find((input) => input.dataset.targetId?.startsWith("pom.") && input.dataset.sizeLabel === "S")!;
      for (const input of root.querySelectorAll<HTMLInputElement>("[data-grade-plan-delta]")) {
        if (input.readOnly) continue;
        input.value = "0";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      action("save-draft").click();
      await vi.waitFor(() => expect({
        disabled: action("review").disabled,
        issues: root.querySelector(".grade-plan-issues")?.textContent ?? null,
        status: root.querySelector(".grade-plan-status")?.textContent,
      }).toEqual({ disabled: false, issues: null, status: "Draft — not reviewed" }));
      action("review").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Reviewed; approval still required"));
      action("approve").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Approved grade-plan record"));

      const storedPlan = (await workflow.loadGradePlan("tee"))!;
      const binding = {
        projectId: storedPlan.projectId, styleId: storedPlan.styleId, recipeId: storedPlan.recipeId,
        revisionHeadId: storedPlan.revisionHeadId, captureRevision: storedPlan.captureRevision,
        fingerprint: storedPlan.fingerprint,
      };
      const targetIds = storedPlan.targets.map((target) => target.targetId);
      const changedAt = new Date(Date.parse(storedPlan.updatedAt) + 1_000).toISOString();
      const mismatchedDraft = gradePlan.setGradePlanDelta(storedPlan, mismatchedPom.dataset.targetId!, "S", 1, changedAt);
      expect(mismatchedDraft.ok).toBe(true);
      let mismatchPlan = mismatchedDraft.ok ? mismatchedDraft.value : storedPlan;
      mismatchPlan = await workflow.saveGradePlan(mismatchPlan);
      const mismatchedReview = gradePlan.reviewGradePlan(mismatchPlan,
        targetIds, binding, new Date(Date.parse(changedAt) + 1_000).toISOString());
      expect(mismatchedReview.ok).toBe(true);
      mismatchPlan = mismatchedReview.ok ? mismatchedReview.value : mismatchPlan;
      mismatchPlan = await workflow.saveGradePlan(mismatchPlan);
      const mismatchedApproval = gradePlan.approveGradePlan(mismatchPlan,
        targetIds, binding, new Date(Date.parse(changedAt) + 2_000).toISOString());
      expect(mismatchedApproval.ok).toBe(true);
      mismatchPlan = mismatchedApproval.ok ? mismatchedApproval.value : mismatchPlan;
      mismatchPlan = await workflow.saveGradePlan(mismatchPlan);
      mountApp(root, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent)
        .toBe("Approved grade-plan record"), { timeout: 20_000 });
      reachExportStage(root);
      await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>("#export-techpack")?.disabled).toBe(true));
      expect(root.querySelector<HTMLButtonElement>("#export-projector")?.disabled).toBe(true);
      const chestDuringVerification = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
      const approvedChest = chestDuringVerification.value;
      chestDuringVerification.value = String(Number(approvedChest) + 1);
      chestDuringVerification.dispatchEvent(new Event("input", { bubbles: true }));
      clickId(root, "view-nest");
      expect(root.querySelector("#canvas-host [role='status']")?.textContent)
        .toContain("Saved semantic edits need review before the graded run can be generated.");
      const restoredChest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
      restoredChest.value = approvedChest;
      restoredChest.dispatchEvent(new Event("input", { bubbles: true }));
      mountApp(root, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent)
        .toBe("Approved grade-plan record"), { timeout: 20_000 });
      reachExportStage(root);
      await vi.waitFor(() => expect(
        [...root.querySelector<HTMLSelectElement>("#export-size")!.options].map((option) => option.value),
      ).toContain("S"));
      let exportSize = root.querySelector<HTMLSelectElement>("#export-size")!;
      exportSize.value = "__one-size__";
      exportSize.dispatchEvent(new Event("change", { bubbles: true }));
      exportSize.value = "S";
      exportSize.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector<HTMLButtonElement>("#export-svg")?.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#export-svg")?.title).toContain("difference");
      clickId(root, "view-fabric");
      expect(root.querySelector("#canvas-host [role='status']")?.textContent).toContain("Modeled chest circumference");
      const mismatchResetAt = new Date(Date.parse(mismatchPlan.updatedAt) + 1_000).toISOString();
      const resetDraft = gradePlan.setGradePlanDelta(mismatchPlan,
        mismatchedPom.dataset.targetId!, "S", 0, mismatchResetAt);
      expect(resetDraft.ok).toBe(true);
      let resetPlan = resetDraft.ok ? resetDraft.value : mismatchPlan;
      resetPlan = await workflow.saveGradePlan(resetPlan);
      const resetReview = gradePlan.reviewGradePlan(resetPlan,
        targetIds, binding, new Date(Date.parse(mismatchResetAt) + 1_000).toISOString());
      expect(resetReview.ok).toBe(true);
      resetPlan = resetReview.ok ? resetReview.value : resetPlan;
      resetPlan = await workflow.saveGradePlan(resetPlan);
      const resetApproval = gradePlan.approveGradePlan(resetPlan,
        targetIds, binding, new Date(Date.parse(mismatchResetAt) + 2_000).toISOString());
      expect(resetApproval.ok).toBe(true);
      resetPlan = resetApproval.ok ? resetApproval.value : resetPlan;
      await workflow.saveGradePlan(resetPlan);
      mountApp(root, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent)
        .toBe("Approved grade-plan record"), { timeout: 20_000 });
      reachExportStage(root);
      await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>("#export-techpack")?.disabled).toBe(false));
      expect(root.querySelector<HTMLButtonElement>("#export-projector")?.disabled).toBe(false);
      expect(root.querySelector<HTMLButtonElement>("#nest-marker")?.disabled).toBe(false);

      const baseSizeSelection = root.querySelector<HTMLSelectElement>("#export-size")!;
      baseSizeSelection.value = "__one-size__";
      baseSizeSelection.dispatchEvent(new Event("change", { bubbles: true }));
      const baseSizeFreeze = root.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      root.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;
      await vi.waitFor(() => expect(baseSizeFreeze.disabled).toBe(false));
      baseSizeFreeze.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain("Frozen"),
        { timeout: 20_000 });

      exportSize = root.querySelector<HTMLSelectElement>("#export-size")!;
      const pomException = [...root.querySelectorAll<HTMLInputElement>("[data-grade-plan-exception]")]
        .find((input) => input.dataset.targetId?.startsWith("pom.") && input.dataset.sizeLabel === "S")!;
      pomException.checked = true;
      pomException.dispatchEvent(new Event("input", { bubbles: true }));
      edit(`[data-grade-plan-exception-reason][data-target-id="${pomException.dataset.targetId}"][data-size-label="S"]`,
        "This POM does not apply to the smallest declared size.");
      const exceptionDelta = [...root.querySelectorAll<HTMLInputElement>("[data-grade-plan-delta]")]
        .find((input) => input.dataset.targetId === pomException.dataset.targetId && input.dataset.sizeLabel === "S")!;
      exceptionDelta.value = "";
      exceptionDelta.dispatchEvent(new Event("input", { bubbles: true }));
      action("save-draft").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Draft — not reviewed"), { timeout: 20_000 });
      action("review").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Reviewed; approval still required"));
      action("approve").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Approved grade-plan record"));
      exportSize.value = "S";
      exportSize.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
      const projectManager = root.querySelector<HTMLDetailsElement>(".project-manager-details")!;
      projectManager.open = true;
      const blockedFreeze = root.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      blockedFreeze.disabled = false;
      blockedFreeze.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain("not ready"));
      exportSize.value = "M";
      exportSize.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(false);
      const editorSnapshot = workflow.snapshot;
      const failedFreshnessRead = vi.spyOn(workflow.repository, "readActiveProject")
        .mockRejectedValueOnce(new Error("offline freshness check"));
      const blockedDownload = vi.fn(async () => ({ saved: true }));
      window.electronAPI = { saveFile: blockedDownload };
      root.querySelector<HTMLButtonElement>("#export-svg")!.click();
      await vi.waitFor(() => expect(root.querySelector("#persist-status")?.textContent)
        .toContain("changed in another tab"));
      expect(blockedDownload).not.toHaveBeenCalled();
      expect(workflow.snapshot.project.id).toBe(editorSnapshot.project.id);
      expect(workflow.snapshot.activeStyle.id).toBe(editorSnapshot.activeStyle.id);
      failedFreshnessRead.mockRestore();
      delete window.electronAPI;
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Approved grade-plan record"));
      exportSize = root.querySelector<HTMLSelectElement>("#export-size")!;
      exportSize.value = "M";
      exportSize.dispatchEvent(new Event("change", { bubbles: true }));
      clickId(root, "view-nest");
      expect(root.querySelector("#canvas-host svg")).not.toBeNull();
      clickId(root, "view-fabric");

      const storedApprovedPlan = (await workflow.loadGradePlan("tee"))!;
      const staleRevisionRead = vi.spyOn(workflow.repository, "readActiveProject").mockResolvedValueOnce({
        ...workflow.snapshot,
        activeStyle: { ...workflow.snapshot.activeStyle, id: "externally-selected-style", revisionHeadId: "stale-revision" },
      });
      const revisionPlanLoads = vi.spyOn(workflow.repository, "readGradePlan");
      const revisionPlanLoadCount = revisionPlanLoads.mock.calls.length;
      const staleRevisionDownload = vi.fn(async () => ({ saved: true }));
      window.electronAPI = { saveFile: staleRevisionDownload };
      root.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(root.querySelector("#persist-status")?.textContent)
        .toContain("changed in another tab"));
      expect(staleRevisionDownload).not.toHaveBeenCalled();
      expect(workflow.snapshot.project.id).toBe(editorSnapshot.project.id);
      expect(workflow.snapshot.activeStyle.id).toBe(editorSnapshot.activeStyle.id);
      staleRevisionRead.mockRestore();
      delete window.electronAPI;
      await vi.waitFor(() => expect(revisionPlanLoads).toHaveBeenCalledTimes(revisionPlanLoadCount + 1));
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Approved grade-plan record"));
      revisionPlanLoads.mockRestore();
      await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>("#export-techpack")?.disabled).toBe(false));

      const stalePlanRead = vi.spyOn(workflow.repository, "readGradePlan").mockResolvedValueOnce({
        ...storedApprovedPlan,
        updatedAt: new Date(Date.parse(storedApprovedPlan.updatedAt) + 1_000).toISOString(),
      });
      const stalePlanReadCount = stalePlanRead.mock.calls.length;
      const stalePlanDownload = vi.fn(async () => ({ saved: true }));
      window.electronAPI = { saveFile: stalePlanDownload };
      root.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(root.querySelector("#persist-status")?.textContent)
        .toContain("changed in another tab"));
      expect(stalePlanDownload).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(stalePlanRead).toHaveBeenCalledTimes(stalePlanReadCount + 2), { timeout: 20_000 });
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Approved grade-plan record"));
      stalePlanRead.mockRestore();
      delete window.electronAPI;
      await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>("#export-techpack")?.disabled).toBe(false));
      exportSize = root.querySelector<HTMLSelectElement>("#export-size")!;
      exportSize.value = "M";
      exportSize.dispatchEvent(new Event("change", { bubbles: true }));

      const missingProjectRead = vi.spyOn(workflow.repository, "readActiveProject").mockResolvedValueOnce(null);
      const missingProjectDownload = vi.fn(async () => ({ saved: true }));
      window.electronAPI = { saveFile: missingProjectDownload };
      root.querySelector<HTMLButtonElement>("#export-projector")!.click();
      await vi.waitFor(() => expect(root.querySelector("#persist-status")?.textContent)
        .toContain("changed in another tab"));
      expect(missingProjectRead).toHaveBeenCalledOnce();
      expect(missingProjectDownload).not.toHaveBeenCalled();
      missingProjectRead.mockRestore();
      delete window.electronAPI;
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent)
        .toBe("Approved grade-plan record"));
      await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>("#export-projector")?.disabled).toBe(false),
        { timeout: 20_000 });
      exportSize = root.querySelector<HTMLSelectElement>("#export-size")!;
      exportSize.value = "M";
      exportSize.dispatchEvent(new Event("change", { bubbles: true }));

      const saveFile = vi.fn(async (filename: string, content: string) => ({ saved: true, filePath: `${filename}:${content.length}` }));
      window.electronAPI = { saveFile };
      root.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
      expect(saveFile.mock.calls[0]![0]).toBe("tee-techpack.pdf");
      expect(saveFile.mock.calls[0]![1]).toContain("Tee - S - Pattern Piece Overview");
      const selectedTechPack = root.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!;
      expect(selectedTechPack.disabled).toBe(false);
      selectedTechPack.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
      expect(saveFile.mock.calls[1]![0]).toBe("tee-M-selected-techpack.pdf");
      expect(saveFile.mock.calls[1]![1]).toContain("Tee - M - Pattern Piece Overview \\(1/1\\)");
      expect(saveFile.mock.calls[1]![1]).toContain("Digital draft only; physical fit has not been validated.");
      expect(saveFile.mock.calls[1]![1]).not.toContain("Tee - S - Pattern Piece Overview");
      const exactBaseShoulder = recipe.poms.find((pom) => pom.label === "Shoulder seam")!.measure(sourceBlock);
      expect(saveFile.mock.calls[1]![1]).toContain(`(${exactBaseShoulder.toFixed(1)} cm) Tj`);
      expect(saveFile.mock.calls[1]![1]).not.toContain(`(${String(exactBaseShoulder)} cm) Tj`);
      expect(storedApprovedPlan.targets).toEqual((await workflow.loadGradePlan("tee"))!.targets);
      root.querySelector<HTMLButtonElement>("#export-projector")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(3));
      expect(saveFile.mock.calls[2]![0]).toBe("tee-projector.svg");
      expect(saveFile.mock.calls[2]![1]).toContain('inkscape:label="Size S"');
      expect(saveFile.mock.calls[2]![1]).toContain("not applicable");

      // Capture the approved run before changing saved nesting controls.
      root.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;
      const freezeButton = root.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      await vi.waitFor(() => expect(freezeButton.disabled).toBe(false));
      freezeButton.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain("Frozen"),
        { timeout: 20_000 });

      clickId(root, "view-fabric");
      const scopePersistenceState = root.querySelector<HTMLElement>("#project-persistence-state")!.dataset.state;
      const scopeUndoDisabled = root.querySelector<HTMLButtonElement>("#undo-pattern")!.disabled;
      const scopeRedoDisabled = root.querySelector<HTMLButtonElement>("#redo-pattern")!.disabled;
      root.querySelector<HTMLButtonElement>("#nest-marker")!.click();
      expect(root.querySelector<HTMLElement>("#project-persistence-state")!.dataset.state).toBe(scopePersistenceState);
      expect(root.querySelector<HTMLButtonElement>("#undo-pattern")!.disabled).toBe(scopeUndoDisabled);
      expect(root.querySelector<HTMLButtonElement>("#redo-pattern")!.disabled).toBe(scopeRedoDisabled);
      await vi.waitFor(() => expect(root.querySelector("#canvas-host")?.textContent).toContain("cm wide"));
      expect(root.querySelector("#canvas-host")?.textContent).toContain("This POM does not apply to the smallest declared size.");
      root.querySelector<HTMLButtonElement>("#export-svg")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(4));
      expect(saveFile.mock.calls[3]![0]).toBe("tee-M.svg");
      delete window.electronAPI;

      // A real nesting-input edit invalidates the saved output base; changing
      // the single/marker preview mode above does not.
      const unsavedFabricWidth = root.querySelector<HTMLInputElement>("#fabric-width")!;
      unsavedFabricWidth.value = String(Number(unsavedFabricWidth.value) + 1);
      unsavedFabricWidth.dispatchEvent(new Event("input", { bubbles: true }));
      const editedFreezeButton = root.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      await vi.waitFor(() => expect(editedFreezeButton.disabled).toBe(false));
      editedFreezeButton.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent)
        .toContain("Save the current style before freezing outputs."));

      const reopenedRoot = document.createElement("div");
      document.body.append(reopenedRoot);
      const pendingSemanticFingerprint = vi.spyOn(semanticEditEngine, "semanticEditSourceFingerprint")
        .mockImplementation(() => new Promise<string>(() => undefined));
      mountApp(reopenedRoot, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(reopenedRoot.querySelector(".grade-plan-status")?.textContent)
        .toBe("Approved grade-plan record"));
      expect(reopenedRoot.querySelector<HTMLSelectElement>("#export-size")?.value).toBe("__one-size__");
      clickId(reopenedRoot, "view-nest");
      await vi.waitFor(() => expect(reopenedRoot.querySelector("#canvas-host")?.textContent)
        .toContain("The current grade-plan base could not be verified."));
      expect(reopenedRoot.querySelector<HTMLButtonElement>("#export-techpack")?.disabled).toBe(true);
      pendingSemanticFingerprint.mockRestore();
      reopenedRoot.remove();
      mountApp(root, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent)
        .toBe("Approved grade-plan record"), { timeout: 20_000 });

      edit("[data-grade-plan-range]", "Edited after approval");
      action("save-draft").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Draft — not reviewed"));
      expect((await workflow.loadGradePlan("tee"))?.status).toBe("draft");
      expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#export-projector")!.disabled).toBe(true);

      basis().value = "population-source";
      basis().dispatchEvent(new Event("change", { bubbles: true }));
      edit("[data-grade-plan-population]", "Named digital population");
      edit("[data-grade-plan-source-name]", "User-supplied specification");
      edit("[data-grade-plan-source-version]", "2026 edition");
      edit("[data-grade-plan-source-scope]", "Declared sizes only");
      action("save-draft").click();
      await vi.waitFor(() => expect(root.querySelector("[data-grade-plan-population]")?.getAttribute("value"))
        .toBe("Named digital population"));

      const activeDesign = workflow.snapshot.activeStyle.design;
      await workflow.saveActiveDesign({
        ...activeDesign,
        measurements: { ...activeDesign.measurements, chest: activeDesign.measurements.chest + 1 },
      });
      clickId(root, "view-check");
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Stale — approval cannot be used"));
      action("refresh").click();
      await vi.waitFor(() => expect(root.textContent).toContain("Base refreshed. Re-enter the basis, size rules and every size change; prior approval was cleared."));

      fillPlanMetadata();
      action("save-draft").click();
      await vi.waitFor(() => expect(root.querySelectorAll<HTMLInputElement>("[data-grade-plan-delta]").length)
        .toBeGreaterThan(0));
      for (const input of root.querySelectorAll<HTMLInputElement>("[data-grade-plan-delta]")) {
        if (input.readOnly) continue;
        input.value = "0";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      action("save-draft").click();
      await vi.waitFor(() => expect({
        disabled: action("review").disabled,
        issues: root.querySelector(".grade-plan-issues")?.textContent ?? null,
        status: root.querySelector(".grade-plan-status")?.textContent,
      }).toEqual({ disabled: false, issues: null, status: "Draft — not reviewed" }));
      action("review").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent)
        .toBe("Reviewed; approval still required"));
      action("approve").click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent)
        .toBe("Approved grade-plan record"));
      reachExportStage(root);
      const gradedSize = root.querySelector<HTMLSelectElement>("#export-size")!;
      expect([...gradedSize.options].map((option) => option.value)).toContain("S");

      root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "unsaved-approved-surface";
      root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
      root.querySelector<HTMLInputElement>("#surface-new-width")!.value = "10";
      root.querySelector<HTMLInputElement>("#surface-new-height")!.value = "6";
      clickId(root, "surface-add");
      await vi.waitFor(() => expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1));

      expect([...gradedSize.options].map((option) => option.value)).toEqual(["__one-size__"]);
      expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(false);
      expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#export-projector")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#nest-marker")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.title)
        .toBe("Save the style, then refresh, review, and approve its grade plan before exporting graded sizes or whole-run files.");

      clickId(root, "view-check");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")?.hidden).toBe(false);
      expect(root.querySelector<HTMLElement>("[data-grade-plan-required]")?.textContent)
        .toContain("Save the style, then refresh, review, and approve its grade plan before exporting graded sizes or whole-run files.");
      expect(root.querySelector(".grade-plan-run-review")?.textContent)
        .toContain("Save the style, then refresh, review, and approve its grade plan before exporting graded sizes or whole-run files.");
      expect(root.querySelector(".grade-plan-run-review")?.textContent)
        .not.toContain("Every declared size passes geometry and exact POM reconciliation.");
      expect(root.querySelector(".grade-plan-run-size summary")?.textContent)
        .toContain("blocked — save the current style first");

      // Loading the saved base after an unsaved artwork edit must restore the
      // approved-size choices that were temporarily removed from the selector.
      clickId(root, "load-pattern");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#workspace-confirm")!.hidden).toBe(false));
      clickId(root, "workspace-confirm-accept");
      await vi.waitFor(() => expect([...root.querySelector<HTMLSelectElement>("#export-size")!.options]
        .map((option) => option.value)).toEqual(expect.arrayContaining(["S", "M", "L"])));
      clickIfPresent(root, "tutorial-skip");
      reachExportStage(root);
      // Load restores approved-size choices, but saved semantic edits still
      // block whole-run files until their source has been reviewed.
      const semanticBlocker = "Saved semantic edits need review before the graded run can be generated.";
      for (const id of ["#export-techpack", "#export-projector"]) {
        const output = root.querySelector<HTMLButtonElement>(id)!;
        expect(output.disabled).toBe(true);
        expect(output.title).toContain(semanticBlocker);
      }

      // A design edit after approval independently closes plan-driven exports
      // and removes graded options, even without an artwork edit.
      const restoredSelect = root.querySelector<HTMLSelectElement>("#export-size")!;
      const styleTarget = root.querySelector<HTMLSelectElement>("#style-target")!;
      const alternateStyle = [...styleTarget.options].find((option) => option.value !== styleTarget.value)!;
      styleTarget.value = alternateStyle.value;
      styleTarget.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.waitFor(() => expect([...restoredSelect.options].map((option) => option.value)).toEqual(["__one-size__"]));
      expect(root.querySelector<HTMLElement>("#project-persistence-state")!.dataset.state).toBe("unsaved");
      expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#export-projector")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#nest-marker")!.disabled).toBe(true);

      const genericDesign = customDesign;
      await workflow.createCustomSizeStyle("Generic grade-plan fallback", {
        ...genericDesign,
        workspace: { ...genericDesign.workspace, starterOrigin: null },
      });
      mountApp(root, { projectWorkflow: workflow });
      clickId(root, "view-check");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")?.hidden).toBe(true);
      expect(root.querySelector(".grade-plan-run-review")).not.toBeNull();
    } finally {
      delete window.electronAPI;
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 360_000);

  it("rejects a forced review action when the explicit grade plan is incomplete", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const now = "2026-09-27T06:00:00.000Z";
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-grade-plan-review-guard-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => now,
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      await workflow.loadMeasurementCapture("tee");
      let session = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", now, workflow.snapshot.activeStyle.id);
      for (const [index, definition] of getCaptureFieldDefinitions("tee").entries()) {
        session = addCaptureReadingForField(session, definition.id, {
          id: webcrypto.randomUUID(),
          rawValue: String(definition.defaultValue),
          enteredUnit: definition.unit,
          provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
          evidenceStatus: "UNCONFIRMED",
          sourceLabel: "Explicit digital test input; not a fit assessment.",
          captureMethod: null,
          capturedAt: null,
          measurer: null,
        }, new Date(Date.parse(now) + index + 1).toISOString());
      }
      await workflow.saveMeasurementCapture(session, []);
      await workflow.createCustomSizeStyle("Incomplete grade plan", materializeCustomSizeDesign(workflow.snapshot.activeStyle.design, session));
      mountApp(root, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>('[data-grade-plan-action="create"]')?.disabled).toBe(false));
      const forceAction = (name: string): void => {
        const button = document.createElement("button");
        button.dataset.gradePlanAction = name;
        root.querySelector("#style-host")!.append(button);
        button.click();
      };

      forceAction("refresh");
      await vi.waitFor(() => expect(root.textContent).toContain("There is no grade plan to refresh."));
      forceAction("review");
      await vi.waitFor(() => expect(root.textContent).toContain("Create a grade plan first."));
      forceAction("approve");
      await vi.waitFor(() => expect(root.textContent).toContain("Save and review your current edits before approval."));
      const createFailure = vi.spyOn(gradePlan, "createGradePlanDraft").mockReturnValueOnce({ ok: false, errors: ["synthetic grade-plan creation failure"] });
      forceAction("create");
      await vi.waitFor(() => expect(root.textContent).toContain("synthetic grade-plan creation failure"));
      createFailure.mockRestore();
      root.querySelector<HTMLButtonElement>('[data-grade-plan-action="create"]')!.click();
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")?.textContent).toBe("Draft — not reviewed"));

      root.querySelector<HTMLSelectElement>("[data-grade-plan-basis]")!.remove();
      forceAction("save-draft");
      await vi.waitFor(() => expect(root.textContent).toContain("The grade-plan form changed before it could be saved."));

      forceAction("create");
      await vi.waitFor(() => expect(root.textContent).toContain("A grade plan already exists for this style."));
      const freshFailure = vi.spyOn(gradePlan, "createGradePlanDraft").mockReturnValueOnce({ ok: false, errors: ["synthetic refreshed-base failure"] });
      forceAction("refresh");
      await vi.waitFor(() => expect(root.textContent).toContain("synthetic refreshed-base failure"));
      freshFailure.mockRestore();

      const currentPlan = await workflow.loadGradePlan("tee");
      const draftForRefresh = vi.spyOn(gradePlan, "createGradePlanDraft").mockReturnValueOnce({ ok: true, value: currentPlan! });
      const parseFailure = vi.spyOn(gradePlan, "parseGradePlanRecord").mockReturnValueOnce({ ok: false, errors: ["synthetic refreshed-record failure"] });
      forceAction("refresh");
      await vi.waitFor(() => expect(root.textContent).toContain("synthetic refreshed-record failure"));
      parseFailure.mockRestore();
      draftForRefresh.mockRestore();
      forceAction("refresh");
      await vi.waitFor(() => expect(root.textContent).toContain("Base refreshed. Re-enter the basis, size rules and every size change; prior approval was cleared."));
      forceAction("approve");
      await vi.waitFor(() => expect(root.textContent).toContain("Review the complete plan before approval."));

      const review = root.querySelector<HTMLButtonElement>('[data-grade-plan-action="review"]')!;
      expect(review.disabled).toBe(true);
      review.disabled = false;
      review.click();
      await vi.waitFor(() => expect(root.textContent)
        .toContain("Choose a named population/source or an explicit user-authored digital rule."));


      const range = root.querySelector<HTMLTextAreaElement>("[data-grade-plan-range]")!;
      range.value = "A transient edit";
      range.dispatchEvent(new Event("input", { bubbles: true }));
      forceAction("approve");
      await vi.waitFor(() => expect(root.textContent).toContain("Save and review your current edits before approval."));
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 90_000);

  it("discards stale grade-plan loads and reports failed context or repository loads", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const now = "2026-09-27T06:00:00.000Z";
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-grade-plan-load-guards-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => now,
    });
    const root = document.createElement("div");
    document.body.append(root);
    let replacementRoot: HTMLDivElement | null = null;
    let resolveLoad!: (value: Awaited<ReturnType<typeof workflow.loadGradePlan>>) => void;
    let rejectLoad!: (reason: unknown) => void;
    const switchStyle = async (styleId: string): Promise<void> => {
      root.querySelector<HTMLButtonElement>(`[data-project-action="switch"][data-style-id="${styleId}"]`)!.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.id).toBe(styleId), { timeout: 10_000 });
    };
    try {
      const baseStyleId = workflow.snapshot.activeStyle.id;
      await workflow.loadMeasurementCapture("tee");
      let session = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", now, baseStyleId);
      for (const [index, definition] of getCaptureFieldDefinitions("tee").entries()) {
        session = addCaptureReadingForField(session, definition.id, {
          id: webcrypto.randomUUID(),
          rawValue: String(definition.defaultValue),
          enteredUnit: definition.unit,
          provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
          evidenceStatus: "UNCONFIRMED",
          sourceLabel: "Explicit digital test input; not a fit assessment.",
          captureMethod: null,
          capturedAt: null,
          measurer: null,
        }, new Date(Date.parse(now) + index + 1).toISOString());
      }
      await workflow.saveMeasurementCapture(session, []);
      await workflow.createCustomSizeStyle("Grade Plan Load Test", materializeCustomSizeDesign(workflow.snapshot.activeStyle.design, session));
      const customStyleId = workflow.snapshot.activeStyle.id;

      vi.spyOn(gradePlanContext, "createGradePlanContext").mockResolvedValueOnce({ ok: false, errors: ["synthetic invalid grade-plan context"] });
      mountApp(root, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(root.textContent).toContain("synthetic invalid grade-plan context"));

      await switchStyle(baseStyleId);
      const failedLoad = vi.spyOn(workflow, "loadGradePlan").mockRejectedValueOnce("synthetic non-Error plan load failure");
      await switchStyle(customStyleId);
      await vi.waitFor(() => expect(root.textContent).toContain("The grade plan could not be loaded."));
      failedLoad.mockRestore();

      await switchStyle(baseStyleId);
      const failedErrorLoad = vi.spyOn(workflow, "loadGradePlan")
        .mockRejectedValueOnce(new Error("synthetic grade-plan load failure"));
      await switchStyle(customStyleId);
      await vi.waitFor(() => expect(root.textContent).toContain("synthetic grade-plan load failure"));
      failedErrorLoad.mockRestore();

      await switchStyle(baseStyleId);
      const staleSuccess = new Promise<Awaited<ReturnType<typeof workflow.loadGradePlan>>>((resolve) => { resolveLoad = resolve; });
      const successSpy = vi.spyOn(workflow, "loadGradePlan").mockReturnValueOnce(staleSuccess);
      await switchStyle(customStyleId);
      await vi.waitFor(() => expect(successSpy).toHaveBeenCalledOnce());
      await switchStyle(baseStyleId);
      resolveLoad(null);
      await Promise.resolve();
      successSpy.mockRestore();

      const staleFailure = new Promise<Awaited<ReturnType<typeof workflow.loadGradePlan>>>((_, reject) => { rejectLoad = reject; });
      const failureSpy = vi.spyOn(workflow, "loadGradePlan").mockReturnValueOnce(staleFailure);
      await switchStyle(customStyleId);
      await vi.waitFor(() => expect(failureSpy).toHaveBeenCalledOnce());
      await switchStyle(baseStyleId);
      rejectLoad("discard this stale failure");
      await Promise.resolve();
      failureSpy.mockRestore();

      const staleMountLoad = new Promise<Awaited<ReturnType<typeof workflow.loadGradePlan>>>((_, reject) => { rejectLoad = reject; });
      const staleMountSpy = vi.spyOn(workflow, "loadGradePlan").mockReturnValueOnce(staleMountLoad);
      await switchStyle(customStyleId);
      await vi.waitFor(() => expect(staleMountSpy).toHaveBeenCalledOnce());
      replacementRoot = document.createElement("div");
      document.body.append(replacementRoot);
      mountApp(replacementRoot, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(replacementRoot!.querySelector<HTMLButtonElement>('[data-grade-plan-action="create"]')?.disabled).toBe(false));
      rejectLoad("discard the prior mount's delayed failure");
      await new Promise((resolve) => setTimeout(resolve, 0));
      staleMountSpy.mockRestore();
      expect(root.textContent).not.toContain("The grade plan could not be loaded.");
    } finally {
      workflow.close();
      replacementRoot?.remove();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 60_000);

  it("keeps grade-plan creation blocked when a custom style has no saved measurement capture", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const factory = new IDBFactory();
    const name = `app-grade-plan-missing-capture-${Date.now()}`;
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name, factory, crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-09-27T06:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    let database: IDBDatabase | null = null;
    try {
      const capturedAt = "2026-09-27T06:00:00.000Z";
      let session = createMeasurementCaptureSession(
        webcrypto.randomUUID(), "tee", capturedAt, workflow.snapshot.activeStyle.id,
      );
      for (const [index, definition] of getCaptureFieldDefinitions("tee").entries()) {
        session = addCaptureReadingForField(session, definition.id, {
          id: webcrypto.randomUUID(),
          rawValue: String(definition.defaultValue),
          enteredUnit: definition.unit,
          provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
          evidenceStatus: "UNCONFIRMED",
          sourceLabel: "Digital test input; not a fit assessment.",
          captureMethod: null,
          capturedAt: null,
          measurer: null,
        }, new Date(Date.parse(capturedAt) + index + 1).toISOString());
      }
      await workflow.saveMeasurementCapture(session, []);
      await workflow.createCustomSizeStyle("Missing capture test", materializeCustomSizeDesign(workflow.snapshot.activeStyle.design, session));
      const customStyleId = workflow.snapshot.activeStyle.id;

      database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = factory.open(name);
        request.onerror = () => reject(request.error ?? new Error("Could not open the local test database."));
        request.onsuccess = () => resolve(request.result);
      });
      const transaction = database.transaction("measurementCaptures", "readwrite");
      transaction.objectStore("measurementCaptures").delete([customStyleId, "tee"]);
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error ?? new Error("Could not remove the test capture."));
        transaction.onerror = () => reject(transaction.error ?? new Error("Could not remove the test capture."));
      });
      database.close();
      database = null;

      mountApp(root, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(root.textContent)
        .toContain("Save a measurement capture for this style before creating a grade plan."), { timeout: 10_000 });
      expect(root.querySelector<HTMLButtonElement>('[data-grade-plan-action="create"]')?.disabled).toBe(true);
      const unavailableAction = document.createElement("button");
      unavailableAction.dataset.gradePlanAction = "create";
      root.querySelector("#style-host")!.append(unavailableAction);
      unavailableAction.click();
      expect(await workflow.loadMeasurementCapture("tee")).toBeNull();
    } finally {
      database?.close();
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 30_000);

  it("evaluates custom one-size semantic edits only at step zero", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const capturedAt = "2026-09-26T18:00:00.000Z";
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-one-size-semantic-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => capturedAt,
    });
    const root = document.createElement("div");
    document.body.append(root);
    let recoveredRoot: HTMLDivElement | null = null;
    const evaluateSpy = vi.spyOn(semanticEditEngine, "evaluateSemanticEditDocument");
    try {
      let session = createMeasurementCaptureSession(
        webcrypto.randomUUID(), "tee", capturedAt, workflow.snapshot.activeStyle.id,
      );
      for (const definition of getCaptureFieldDefinitions("tee")) {
        session = addCaptureReadingForField(session, definition.id, {
          id: webcrypto.randomUUID(),
          rawValue: String(definition.defaultValue),
          enteredUnit: definition.unit,
          provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
          evidenceStatus: "UNCONFIRMED",
          sourceLabel: "Digital test fixture; not a fit assessment.",
          captureMethod: null,
          capturedAt: null,
          measurer: null,
        }, capturedAt);
      }
      await workflow.saveMeasurementCapture(session, []);
      const design = materializeCustomSizeDesign(workflow.snapshot.activeStyle.design, session);
      await workflow.createCustomSizeStyle("Custom one-size Tee", design);

      const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
      const options = design.garmentOptions.tee ?? {};
      const sourceInputs = {
        measurements: Object.fromEntries(recipe.fields.map((field) => [field, design.measurements[field]])),
        options: Object.fromEntries((recipe.options ?? []).flatMap((option) => {
          const value = options[option.id];
          return value === undefined ? [] : [[option.id, value]];
        })),
      };
      const sourceBlock = recipe.draft(design.measurements, options);
      const fingerprint = await editEngine.semanticEditSourceFingerprint(
        recipe.name, sourceBlock, webcrypto as unknown as Crypto, sourceInputs,
      );
      const semanticEdits = editEngine.emptySemanticEditDocument(recipe.name, fingerprint, sourceInputs);
      await workflow.saveActiveDesign({ ...design, semanticEdits });

      mountApp(root, { projectWorkflow: workflow });
      clickId(root, "view-edit");
      await vi.waitFor(() => expect(evaluateSpy).toHaveBeenCalled());
      const call = evaluateSpy.mock.lastCall!;
      expect(call[6]).toEqual([{ label: "One size", step: 0 }]);
      const evaluation = evaluateSpy.mock.results[evaluateSpy.mock.results.length - 1]!.value;
      expect(evaluation.sizes).toHaveLength(1);
      expect(evaluation.sizes[0]?.label).toBe("One size");
      expect(evaluation.sizes[0]?.step).toBe(0);
      expect(evaluation.canExportSize(0)).toBe(true);
      expect(evaluation.canExportSize(-1)).toBe(false);
      expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#export-projector")!.disabled).toBe(true);

      const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
      const originalChest = chest.value;
      chest.value = String(Number(chest.value) + 1);
      chest.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>("#undo-pattern")!.disabled).toBe(false));
      clickId(root, "undo-pattern");
      expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe(originalChest);
      expect(root.querySelector<HTMLSelectElement>("#export-size")!.value).toBe("__one-size__");
      expect([...root.querySelector<HTMLSelectElement>("#export-size")!.options].map((option) => option.textContent))
        .toEqual(["One size"]);

      await vi.waitFor(() => expect(workflow.snapshot.activeRecovery).not.toBeNull(), { timeout: 20_000 });
      const recovery = workflow.snapshot.activeRecovery!.payload;
      await workflow.saveRecovery(workflow.snapshot.activeStyle.id, {
        ...recovery,
        workspace: { ...recovery.workspace, exportStep: 2 },
      });
      root.remove();
      recoveredRoot = document.createElement("div");
      document.body.append(recoveredRoot);
      mountApp(recoveredRoot, { projectWorkflow: workflow });
      clickId(recoveredRoot, "recovery-accept");
      expect(recoveredRoot.querySelector<HTMLSelectElement>("#export-size")!.value).toBe("__one-size__");
      expect([...recoveredRoot.querySelector<HTMLSelectElement>("#export-size")!.options].map((option) => option.textContent))
        .toEqual(["One size"]);
    } finally {
      evaluateSpy.mockRestore();
      workflow.close();
      recoveredRoot?.remove();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 60_000);

  it("waits for semantic source verification before binding grade-plan POMs to saved edits", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const capturedAt = "2026-09-26T20:00:00.000Z";
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-grade-plan-semantic-source-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => capturedAt,
    });
    const root = document.createElement("div");
    document.body.append(root);
    let replacementRoot: HTMLDivElement | null = null;
    let staleStyleRoot: HTMLDivElement | null = null;
    let rebaseRoot: HTMLDivElement | null = null;
    let failedRoot: HTMLDivElement | null = null;
    let releaseFingerprint!: (value: string) => void;
    const fingerprintGate = new Promise<string>((resolve) => { releaseFingerprint = resolve; });
    let releaseStaleStyleFingerprint!: (value: string) => void;
    const staleStyleFingerprint = new Promise<string>((resolve) => { releaseStaleStyleFingerprint = resolve; });
    let resolveDelayedPlan!: (value: Awaited<ReturnType<typeof workflow.loadGradePlan>>) => void;
    const delayedPlan = new Promise<Awaited<ReturnType<typeof workflow.loadGradePlan>>>((resolve) => {
      resolveDelayedPlan = resolve;
    });
    let resolveStaleStylePlan!: (value: Awaited<ReturnType<typeof workflow.loadGradePlan>>) => void;
    const staleStylePlan = new Promise<Awaited<ReturnType<typeof workflow.loadGradePlan>>>((resolve) => {
      resolveStaleStylePlan = resolve;
    });
    let resolveReplacementPlanLoad!: () => void;
    const replacementPlanLoad = new Promise<void>((resolve) => { resolveReplacementPlanLoad = resolve; });
    let resolveReplacementCaptureLoad!: () => void;
    const replacementCaptureLoad = new Promise<void>((resolve) => { resolveReplacementCaptureLoad = resolve; });
    const restoreMocks: (() => void)[] = [];
    try {
      let session = createMeasurementCaptureSession(
        webcrypto.randomUUID(), "tee", capturedAt, workflow.snapshot.activeStyle.id,
      );
      for (const definition of getCaptureFieldDefinitions("tee")) {
        session = addCaptureReadingForField(session, definition.id, {
          id: webcrypto.randomUUID(),
          rawValue: String(definition.defaultValue),
          enteredUnit: definition.unit,
          provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
          evidenceStatus: "UNCONFIRMED",
          sourceLabel: "Digital test fixture; not a fit assessment.",
          captureMethod: null,
          capturedAt: null,
          measurer: null,
        }, capturedAt);
      }
      await workflow.saveMeasurementCapture(session, []);
      const design = materializeCustomSizeDesign(workflow.snapshot.activeStyle.design, session);
      await workflow.createCustomSizeStyle("Grade plan semantic source", design);

      const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
      const options = design.garmentOptions.tee ?? {};
      const sourceInputs = {
        measurements: Object.fromEntries(recipe.fields.map((field) => [field, design.measurements[field]])),
        options: Object.fromEntries((recipe.options ?? []).flatMap((option) => {
          const value = options[option.id];
          return value === undefined ? [] : [[option.id, value]];
        })),
      };
      const sourceBlock = recipe.draft(design.measurements, options);
      const sourceFingerprint = await semanticEditEngine.semanticEditSourceFingerprint(
        recipe.name, sourceBlock, webcrypto as unknown as Crypto, sourceInputs,
      );
      const anchor = semanticEditEngine.semanticAnchorCatalog(recipe.name, sourceBlock)[0]!;
      const semanticDocument = semanticEditEngine.appendSemanticEditOperations(
        semanticEditEngine.emptySemanticEditDocument(recipe.name, sourceFingerprint, sourceInputs),
        [semanticEditEngine.createAnchorMoveOperation(recipe.name, sourceFingerprint, sourceBlock,
          "grade-plan-source-move", anchor.id, { x: 0.125, y: 0 })],
      );
      const expectedBlock = semanticEditEngine.evaluateSemanticEditDocument(recipe, design.measurements, options,
        semanticDocument, sourceFingerprint, sourceInputs, [{ label: "One size", step: 0 }]).sizes[0]!.block;
      expect(JSON.stringify(expectedBlock)).not.toBe(JSON.stringify(sourceBlock));
      await workflow.saveActiveDesign({ ...design, semanticEdits: semanticDocument });

      const fingerprintSpy = vi.spyOn(semanticEditEngine, "semanticEditSourceFingerprint")
        .mockReturnValue(fingerprintGate);
      const contextSpy = vi.spyOn(gradePlanContext, "createGradePlanContext");
      const loadGradePlan = workflow.loadGradePlan.bind(workflow);
      const delayedPlanSpy = vi.spyOn(workflow, "loadGradePlan").mockReturnValueOnce(delayedPlan)
        .mockImplementation(async (recipeId) => {
          const plan = await loadGradePlan(recipeId);
          resolveReplacementPlanLoad();
          return plan;
        });
      const loadCapture = workflow.loadMeasurementCapture.bind(workflow);
      let captureLoads = 0;
      const captureSpy = vi.spyOn(workflow, "loadMeasurementCapture").mockImplementation(async (recipeId) => {
        const capture = await loadCapture(recipeId);
        captureLoads++;
        if (captureLoads === 2) resolveReplacementCaptureLoad();
        return capture;
      });
      restoreMocks.push(() => fingerprintSpy.mockRestore(), () => contextSpy.mockRestore(),
        () => delayedPlanSpy.mockRestore(), () => captureSpy.mockRestore());
      mountApp(root, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>('[data-grade-plan-action="create"]')).not.toBeNull());
      expect(root.querySelector<HTMLButtonElement>('[data-grade-plan-action="create"]')!.disabled).toBe(true);
      expect(root.textContent).toContain("Verifying the saved pattern before creating grade-plan targets…");
      expect(contextSpy).not.toHaveBeenCalled();

      replacementRoot = document.createElement("div");
      document.body.append(replacementRoot);
      mountApp(replacementRoot, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(replacementRoot!.querySelector<HTMLButtonElement>('[data-grade-plan-action="create"]')).not.toBeNull());
      expect(replacementRoot.textContent).toContain("Verifying the saved pattern before creating grade-plan targets…");
      resolveDelayedPlan(null);
      await replacementPlanLoad;
      await replacementCaptureLoad;
      await Promise.resolve();
      expect(contextSpy).not.toHaveBeenCalled();

      const snapshotGetter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(workflow), "snapshot")!.get!.bind(workflow);
      let staleStyleVisible = false;
      const snapshotSpy = vi.spyOn(workflow, "snapshot", "get").mockImplementation(() => {
        const snapshot = snapshotGetter();
        return staleStyleVisible
          ? { ...snapshot, activeStyle: { ...snapshot.activeStyle, id: `${snapshot.activeStyle.id}-stale` } }
          : snapshot;
      });
      fingerprintSpy.mockReturnValueOnce(staleStyleFingerprint);
      delayedPlanSpy.mockReturnValueOnce(staleStylePlan);
      staleStyleRoot = document.createElement("div");
      document.body.append(staleStyleRoot);
      const loadsBeforeStaleStyleMount = delayedPlanSpy.mock.calls.length;
      mountApp(staleStyleRoot, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(delayedPlanSpy.mock.calls.length).toBeGreaterThan(loadsBeforeStaleStyleMount));
      await workflow.loadMeasurementCapture("tee");
      staleStyleVisible = true;
      const snapshotReadsBeforeStaleResolution = snapshotSpy.mock.calls.length;
      resolveStaleStylePlan(null);
      await vi.waitFor(() => expect(snapshotSpy.mock.calls.length).toBeGreaterThan(snapshotReadsBeforeStaleResolution));
      staleStyleVisible = false;
      snapshotSpy.mockRestore();
      releaseStaleStyleFingerprint(sourceFingerprint);

      releaseFingerprint(sourceFingerprint);
      await vi.waitFor(() => expect(delayedPlanSpy.mock.calls.length).toBeGreaterThan(loadsBeforeStaleStyleMount + 1),
        { timeout: 10_000 });
      await vi.waitFor(() => expect(contextSpy).toHaveBeenCalled(), { timeout: 10_000 });
      expect(contextSpy.mock.calls[0]![4]).toEqual(expectedBlock);
      expect(contextSpy.mock.calls[0]![4]).not.toEqual(sourceBlock);

      const staleInputs = {
        measurements: { ...sourceInputs.measurements, chest: sourceInputs.measurements.chest + 1 },
        options: sourceInputs.options,
      };
      const staleDocument = semanticEditEngine.emptySemanticEditDocument(recipe.name, sourceFingerprint, staleInputs);
      await workflow.saveActiveDesign({ ...workflow.snapshot.activeStyle.design, semanticEdits: staleDocument });
      rebaseRoot = document.createElement("div");
      document.body.append(rebaseRoot);
      mountApp(rebaseRoot, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(rebaseRoot!.textContent)
        .toContain("Review or rebase the saved pattern before creating grade-plan targets."));
      expect(rebaseRoot.querySelector<HTMLButtonElement>('[data-grade-plan-action="create"]')!.disabled).toBe(true);
      expect(rebaseRoot.textContent).toContain("The source pattern or its reviewed inputs changed.");

      await workflow.saveActiveDesign({ ...workflow.snapshot.activeStyle.design, semanticEdits: semanticDocument });
      fingerprintSpy.mockRejectedValueOnce("synthetic source verification failure");
      failedRoot = document.createElement("div");
      document.body.append(failedRoot);
      mountApp(failedRoot, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(failedRoot!.textContent)
        .toContain("SHA-256 source verification is unavailable."));
      expect(failedRoot.querySelector<HTMLButtonElement>('[data-grade-plan-action="create"]')!.disabled).toBe(true);
    } finally {
      restoreMocks.forEach((restore) => restore());
      staleStyleRoot?.remove();
      replacementRoot?.remove();
      rebaseRoot?.remove();
      failedRoot?.remove();
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 60_000);

  it("reports a non-Error failure while saving a completed custom size", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-custom-size-error-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-09-24T16:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickId(root, "welcome-start");
      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector(".measurement-capture-panel__field")).not.toBeNull());
      for (const definition of getCaptureFieldDefinitions("tee")) {
        const preset = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')]
          .find((button) => button.dataset.fieldId === definition.id)!;
        preset.click();
      }
      vi.spyOn(workflow, "createCustomSizeStyle").mockRejectedValueOnce("synthetic style save failure");
      clickId(root, "journey-next");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("failed"), { timeout: 20_000 });
      expect(root.querySelector("#project-persistence-state")?.textContent)
        .toBe("The custom one-size style could not be saved.");
      expect(workflow.snapshot.styles).toHaveLength(1);
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 60_000);

  it("reports failed guided capture loads, including a non-Error rejection", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-capture-load-failure-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      now: () => "2026-09-24T16:00:00.000Z",
    });
    vi.spyOn(workflow, "loadMeasurementCapture")
      .mockRejectedValueOnce(new Error("synthetic capture load failure"))
      .mockRejectedValueOnce("synthetic non-Error capture load failure");
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector("#project-persistence-state")?.textContent)
        .toBe("synthetic capture load failure"));
      expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("failed");
      expect(root.querySelector<HTMLElement>("#infini-shell")?.dataset.stage).toBe("start");

      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector("#project-persistence-state")?.textContent)
        .toBe("Saved guided measurements could not be loaded."));
      expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("failed");
      expect(root.querySelector<HTMLElement>("#infini-shell")?.dataset.stage).toBe("start");
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  });

  it("shows live front and back technical flats from one draft revision and refreshes on pattern edits", () => {
    localStorage.clear();
    const originalGetBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getBBox");
    const originalTextLength = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getComputedTextLength");
    Object.defineProperty(SVGElement.prototype, "getBBox", { configurable: true, value() {
      const text = this as SVGTextElement;
      return { x: 0, y: -0.2, width: (text.textContent?.length ?? 0) * 0.18, height: 0.25 };
    } });
    Object.defineProperty(SVGElement.prototype, "getComputedTextLength", { configurable: true, value() {
      return ((this as SVGTextElement).textContent?.length ?? 0) * 0.18;
    } });
    const root = mount();
    try {
      clickId(root, "view-flat");
      const front = root.querySelector<SVGSVGElement>("[data-technical-flat-svg] svg");
      expect(front?.getAttribute("data-view-kind")).toBe("FRONT_FLAT");
      expect(Number.parseFloat(front?.style.width ?? "0")).toBeGreaterThanOrEqual(260);
      const frontRevision = front?.getAttribute("data-revision-id");
      expect(frontRevision).toMatch(/^live-draft:tee:/);
      expect([...front!.querySelectorAll("[data-revision-id]")].every((node) => node.getAttribute("data-revision-id") === frontRevision)).toBe(true);

      clickId(root, "technical-flat-back");
      const back = root.querySelector<SVGSVGElement>("[data-technical-flat-svg] svg");
      expect(back?.getAttribute("data-view-kind")).toBe("BACK_FLAT");
      expect(back?.getAttribute("data-revision-id")).toBe(frontRevision);
      expect(root.querySelector<HTMLButtonElement>("#technical-flat-back")?.getAttribute("aria-pressed")).toBe("true");

      const length = root.querySelector<HTMLInputElement>('#input-length')!;
      length.value = String(Number(length.value) + 2);
      length.dispatchEvent(new Event("input", { bubbles: true }));
      const refreshed = root.querySelector<SVGSVGElement>("[data-technical-flat-svg] svg");
      expect(refreshed?.getAttribute("data-revision-id")).not.toBe(frontRevision);
      expect(refreshed?.getAttribute("data-view-kind")).toBe("BACK_FLAT");

      clickId(root, "garment-polo");
      clickId(root, "view-flat");
      const poloFlat = root.querySelector<SVGSVGElement>("[data-technical-flat-svg] svg");
      expect(poloFlat?.getAttribute("data-recipe-id")).toBe("polo");
      expect(poloFlat?.querySelectorAll("g[data-layer-group='TEXT_LABELS'] text").length).toBeGreaterThan(0);
      expect(root.querySelector("[data-technical-flat-issues]")).toBeNull();
    } finally {
      root.remove();
      localStorage.clear();
      if (originalGetBBox) Object.defineProperty(SVGElement.prototype, "getBBox", originalGetBBox);
      else delete (SVGElement.prototype as unknown as { getBBox?: unknown }).getBBox;
      if (originalTextLength) Object.defineProperty(SVGElement.prototype, "getComputedTextLength", originalTextLength);
      else delete (SVGElement.prototype as unknown as { getComputedTextLength?: unknown }).getComputedTextLength;
    }
  });
});

describe("EPIC-19 L02 starter binding", () => {
  it("rewrites only N01 Tank BOM placements and avoids inventing binding consumption", () => {
    const construction = ["Bind the neckline and both armholes with self-fabric or rib binding."];
    const knitTechPack: GarmentRecipe["techPack"] = {
      bom: [
        { material: "Cotton jersey, main", placement: "Body & sleeves", qty: "1.2 m" },
        { material: "Rib knit", placement: "Neckband", qty: "0.1 m" },
        { material: "Woven brand label", placement: "Centre back neck", qty: "1" },
      ],
      construction,
    };
    const wovenTechPack: GarmentRecipe["techPack"] = {
      bom: [
        { material: "Cotton woven, main", placement: "Front & back panels", qty: "1.2 m" },
        { material: "Self-fabric binding", placement: "Neckline & armholes", qty: "0.2 m" },
      ],
      construction,
    };

    expect(tankStarterTechPackForOutput(knitTechPack)).toEqual({
      bom: [
        { material: "Cotton jersey, main", placement: "Front & back panels", qty: "1.2 m" },
        {
          material: "Binding (self-fabric or rib)",
          placement: "Neckline & armholes",
          qty: "Not estimated; no binding template",
        },
        { material: "Woven brand label", placement: "Centre back neck", qty: "1" },
      ],
      construction,
    });
    expect(tankStarterTechPackForOutput(wovenTechPack).bom[1]).toEqual({
      material: "Binding (self-fabric or rib)",
      placement: "Neckline & armholes",
      qty: "Not estimated; no binding template",
    });
    expect(n01TankTechPackForOutput(knitTechPack)).toEqual(tankStarterTechPackForOutput(knitTechPack));
    expect(knitTechPack.bom[0]!.placement).toBe("Body & sleeves");
    expect(wovenTechPack.bom[1]!.qty).toBe("0.2 m");
  });

  it("adds the selected N03 cut-in to the Tank Tech Pack without estimating binding", () => {
    const knit = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton jersey")!;
    const options = { [TANK_RACERBACK_BACK_CUT_IN_OPTION_ID]: 4.5 };
    const output = racerbackTankRecipeForOutput(TANK, knit, options);
    const binding = output.techPack.bom.find((row) => row.placement === "Neckline & armholes");

    expect(binding?.qty).toBe("Not estimated; no binding template");
    expect(output.techPack.construction.join(" "))
      .toContain("Digital N03 back-armhole cut-in: 4.5 cm. Binding consumption is not estimated; no sewn tolerance is specified or validated.");
    expect(output.techPackForOptions!(options).construction.join(" "))
      .toContain("Digital N03 back-armhole cut-in: 4.5 cm.");
    expect(output.techPackForOptions!({}).construction.join(" ")).toContain("cut-in: unresolved.");
    expect(output.techPackForFabric).toBeUndefined();
    expect(racerbackTankRecipeForOutput({ ...TANK, techPackForFabric: undefined }, knit, options)
      .techPack.construction.join(" ")).toContain("Digital N03 back-armhole cut-in: 4.5 cm.");
    expect(TANK.techPackForFabric).toBeDefined();
  });

  it("keeps N04 Tech Pack materials and neckline finish unspecified while reflecting its software corner value", () => {
    const knit = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton jersey")!;
    const woven = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton woven")!;
    const options = { [TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID]: 1 };
    const output = squareNeckTankRecipeForOutput(TANK, knit, options);
    const pack = output.techPackForOptions!(options);

    expect(output.label).toBe("Square-neck Tank");
    expect(pack.bom).toEqual([{
      material: "Not specified", placement: "Materials and trim", qty: "No sourcing or consumption estimate",
    }]);
    expect(pack.construction.join(" ")).toContain("Digital N04 square-corner easing: 1 cm.");
    expect(pack.construction.join(" ")).not.toMatch(/neckline|neckband|binding/i);
    expect(pack.constructionNotice).toContain("no facing or binding template");
    expect(pack.measurementSpecToleranceColumn).toBe(false);
    expect(pack.fitRecordPassColumn).toBe(false);
    expect(pack.fitRecordToleranceColumn).toBe(false);
    expect(output.techPackForOptions!({})?.construction.join(" ")).toContain("easing: unresolved");
    expect(squareNeckTankRecipeForOutput(TANK, woven, options).techPack.bom[0]?.qty)
      .toBe("No sourcing or consumption estimate");
    expect(squareNeckTankRecipeForOutput({ ...TANK, techPackForFabric: undefined }, knit, options)
      .techPack.construction.join(" ")).toContain("easing: 1 cm");
    expect(TANK.techPackForFabric).toBeDefined();
  });

  it("keeps the N05 V outline while withholding neckline finish and material claims", () => {
    const sourcePack: GarmentRecipe["techPack"] = {
      ...TANK.techPack,
      bom: [{ material: "Fabric", placement: "Neckband", qty: "0.3 m" }],
      construction: ["Join the shoulder seams, front to back.", "Close the side seams.", "Hem the body."],
    };
    const sanitized = vNeckTankTechPackForOutput(sourcePack);
    const knit = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton jersey")!;
    const woven = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton woven")!;
    const output = vNeckTankRecipeForOutput(TANK, knit);
    const fallback = vNeckTankRecipeForOutput({ ...TANK, techPackForFabric: undefined }, woven);

    expect(sanitized.bom).toEqual([{
      material: "Not specified",
      placement: "Materials and trim",
      qty: "No sourcing or consumption estimate",
    }]);
    expect(sanitized.construction).toEqual([
      "Digital N05 V-neck front profile; neckline finish unspecified.",
    ]);
    expect(sanitized.construction.join(" ")).not.toMatch(/join the shoulder seams|close the side seams|hem the body/i);
    expect(sourcePack.construction).toEqual([
      "Join the shoulder seams, front to back.",
      "Close the side seams.",
      "Hem the body.",
    ]);
    expect(sanitized.constructionNotice).toContain("no facing or binding template");
    expect(sanitized.measurementSpecToleranceColumn).toBe(false);
    expect(sanitized.fitRecordPassColumn).toBe(false);
    expect(sanitized.fitRecordToleranceColumn).toBe(false);
    expect(sanitized.fitRecordTitle).toBe("Digital Measurement Worksheet");
    expect(output.label).toBe("V-neck Tank");
    expect(output.poms.every((pom) => pom.tolerance === undefined)).toBe(true);
    expect(output.techPackForOptions!({})).toEqual(output.techPack);
    expect(output.techPackForFabric).toBeUndefined();
    expect(fallback.techPack.bom).toEqual(sanitized.bom);
    expect(fallback.techPackForFabric).toBeUndefined();
    expect(TANK_N05_ENTRY_ID).toBe("tank-v-neck-digital-v1");
    expect(TANK.techPackForFabric).toBeDefined();
  });

  it("keeps N06's Tech Pack digital-only without inheriting generic production material or sewing claims", () => {
    const sourcePack: GarmentRecipe["techPack"] = {
      ...TANK.techPack,
      bom: [
        { material: "Fabric", placement: "Body & sleeves", qty: "1.2 m" },
        { material: "Rib", placement: "Neckband", qty: "0.1 m" },
      ],
      construction: ["Join the shoulder seams.", "Bind the neckline and armholes.", "Hem the body."],
    };
    const sanitized = croppedTankTechPackForOutput(sourcePack);
    const knit = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton jersey")!;
    const output = croppedTankRecipeForOutput(TANK, knit);
    const fallback = croppedTankRecipeForOutput({ ...TANK, techPackForFabric: undefined }, knit);
    expect(sanitized.bom).toEqual([{
      material: "Not specified",
      placement: "Materials and trim",
      qty: "Not estimated",
    }]);
    expect(sanitized.construction).toEqual([
      "Digital N06 Cropped Tank body-length profile; crop placement and sewn construction unspecified.",
    ]);
    expect(sanitized.construction.join(" ")).not.toMatch(/join|bind|hem the body/i);
    expect(sanitized.constructionNotice).toContain("not a physical crop landmark");
    expect(sanitized.measurementSpecToleranceColumn).toBe(false);
    expect(sanitized.fitRecordPassColumn).toBe(false);
    expect(sanitized.fitRecordToleranceColumn).toBe(false);
    expect(sanitized.fitRecordTitle).toBe("Digital Measurement Worksheet");
    expect(output.label).toBe("Cropped Tank");
    expect(output.poms.every((pom) => pom.tolerance === undefined)).toBe(true);
    expect(output.techPackForOptions!({})).toEqual(output.techPack);
    expect(output.techPackForFabric).toBeUndefined();
    expect(fallback.techPack.bom).toEqual(sanitized.bom);
    expect(fallback.techPack.construction).toEqual(sanitized.construction);
    expect(fallback.techPackForFabric).toBeUndefined();
  });

  it("keeps N07 output digital-only without inherited Tank materials, sewing, tolerance, or fit claims", () => {
    const sourcePack: GarmentRecipe["techPack"] = {
      ...TANK.techPack,
      bom: [
        { material: "Fabric", placement: "Body & sleeves", qty: "1.2 m" },
        { material: "Rib", placement: "Neckband", qty: "0.1 m" },
      ],
      construction: ["Join the shoulder seams.", "Bind the neckline and armholes.", "Hem the body."],
    };
    const sanitized = longlineTankTechPackForOutput(sourcePack);
    const knit = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton jersey")!;
    const woven = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton woven")!;
    const output = longlineTankRecipeForOutput(TANK, knit);
    const fallback = longlineTankRecipeForOutput({ ...TANK, techPackForFabric: undefined }, woven);

    expect(sanitized.bom).toEqual([{
      material: "Not specified",
      placement: "Materials and trim",
      qty: "Not estimated",
    }]);
    expect(sanitized.construction).toEqual([
      "Digital N07 Longline Tank body-length profile; physical hem placement and sewn construction unspecified.",
    ]);
    expect(sanitized.construction.join(" ")).not.toMatch(/join the shoulder seams|bind the neckline|hem the body/i);
    expect(sanitized.constructionNotice).toContain("not a physical longline hem location");
    expect(sanitized.constructionNotice).toContain("production instruction are unspecified");
    expect(sanitized.measurementSpecNote).toContain("generic Tank size run is not a validated N07 grade");
    expect(sanitized.measurementSpecToleranceColumn).toBe(false);
    expect(sanitized.fitRecordStatusNote).toContain("Physical hem placement");
    expect(sanitized.fitRecordPassColumn).toBe(false);
    expect(sanitized.fitRecordToleranceColumn).toBe(false);
    expect(sanitized.fitRecordTitle).toBe("Digital Measurement Worksheet");
    expect(sourcePack.construction).toEqual(["Join the shoulder seams.", "Bind the neckline and armholes.", "Hem the body."]);
    expect(output.label).toBe("Longline Tank");
    expect(output.poms.every((pom) => pom.tolerance === undefined)).toBe(true);
    expect(output.techPackForOptions!({})).toEqual(output.techPack);
    expect(output.techPackForFabric).toBeUndefined();
    expect(fallback.techPack.bom).toEqual(sanitized.bom);
    expect(fallback.techPack.construction).toEqual(sanitized.construction);
    expect(fallback.techPackForFabric).toBeUndefined();
    expect(TANK_N07_ENTRY_ID).toBe("tank-longline-digital-v1");
    expect(TANK.techPackForFabric).toBeDefined();
  });

  it("keeps N08 output digital-only and reports the current software shelf offset", () => {
    const sourcePack: GarmentRecipe["techPack"] = {
      ...TANK.techPack,
      bom: [
        { material: "Cotton jersey", placement: "Body", qty: "1.2 m" },
        { material: "Elastic", placement: "Shelf", qty: "0.4 m" },
      ],
      construction: ["Sew elastic to the shelf.", "Bind the neckline and armholes.", "Hem the body."],
    };
    const options = { [TANK_N08_SHELF_DROP_OPTION_ID]: 14 };
    const sanitized = shelfLinedTankTechPackForOutput(sourcePack, options);
    const knit = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton jersey")!;
    const woven = STRETCH_FABRICS.find((fabric) => fabric.name === "Cotton woven")!;
    const output = shelfLinedTankRecipeForOutput(TANK, knit, options);
    const fallback = shelfLinedTankRecipeForOutput({ ...TANK, techPackForFabric: undefined }, woven, options);

    expect(sanitized.bom).toEqual([{
      material: "Not specified", placement: "Shell, shelf, elastic and trim", qty: "No sourcing or consumption estimate",
    }]);
    expect(sanitized.construction).toEqual([
      "Digital N08 panel set: shell front/back plus separate inner shelf front/back panels.",
      "Digital shelf hem below underarm: 14 cm below underarm (software); the lower-edge mark identifies the elastic-attachment edge only.",
    ]);
    expect(sanitized.construction.join(" ")).not.toMatch(/sew elastic|bind the neckline|hem the body/i);
    expect(sanitized.constructionNotice).toContain("Elastic width, cut length, tension, material, physical sewing method and production instructions are unspecified.");
    expect(sanitized.measurementSpecNote).toContain("generic Tank size run is not a validated N08 grade");
    expect(sanitized.measurementSpecToleranceColumn).toBe(false);
    expect(sanitized.fitRecordStatusNote).toContain("Physical support, fit, comfort, coverage, wear");
    expect(sanitized.fitRecordPassColumn).toBe(false);
    expect(sanitized.fitRecordToleranceColumn).toBe(false);
    expect(sanitized.fitRecordTitle).toBe("Digital Measurement Worksheet");
    expect(sourcePack.construction).toEqual(["Sew elastic to the shelf.", "Bind the neckline and armholes.", "Hem the body."]);
    expect(output.label).toBe("Shelf-lined Tank");
    expect(output.poms.every((pom) => pom.tolerance === undefined)).toBe(true);
    expect(output.techPackForOptions!({ [TANK_N08_SHELF_DROP_OPTION_ID]: 15 }).construction.join(" "))
      .toContain("15 cm below underarm (software)");
    expect(output.techPackForOptions!({}).construction.join(" ")).toContain("unresolved (software)");
    expect(output.techPackForFabric).toBeUndefined();
    expect(fallback.techPack.bom).toEqual(sanitized.bom);
    expect(fallback.techPack.construction).toEqual(sanitized.construction);
    expect(fallback.techPackForFabric).toBeUndefined();
  });

  it("resolves and freezes fabric-specific N01 Tech Pack content for export", () => {
    const tankRecipe = GARMENTS.find((candidate) => candidate.name === "tank")!;
    const knit = STRETCH_FABRICS.find((candidate) => candidate.name === "Cotton jersey")!;
    const woven = STRETCH_FABRICS.find((candidate) => candidate.name === "Cotton woven")!;
    const starterOutput = tankStarterRecipeForOutput(tankRecipe, knit);
    const knitOutput = n01TankRecipeForOutput(tankRecipe, knit);
    expect(starterOutput.techPack).toEqual(knitOutput.techPack);
    const wovenOutput = n01TankRecipeForOutput(tankRecipe, woven);
    const fallbackOutput = n01TankRecipeForOutput({ ...tankRecipe, techPackForFabric: undefined }, knit);

    expect(knitOutput.techPack.bom.find((row) => row.material === "Cotton jersey, main")?.placement)
      .toBe("Front & back panels");
    expect(wovenOutput.techPack.bom.find((row) => row.material === "Cotton woven, main")?.placement)
      .toBe("Front & back panels");
    expect(wovenOutput.techPack.bom.find((row) => row.placement === "Neckline & armholes")?.qty)
      .toBe("Not estimated; no binding template");
    expect(fallbackOutput.techPack.bom.find((row) => row.material === "Cotton jersey, main")?.placement)
      .toBe("Front & back panels");
    expect(knitOutput.techPackForFabric).toBeUndefined();
    expect(wovenOutput.techPackForFabric).toBeUndefined();
    expect(fallbackOutput.techPackForFabric).toBeUndefined();
  });

  it("opens editable Tee measurements and preserves starter identity and rendered output through save and reopen", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "garment-skirt");
    const candidate = root.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-classic-custom-v1"]')!;
    expect(candidate.disabled).toBe(false);
    delete candidate.dataset.starterEntryId;
    candidate.click();
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("start");
    candidate.dataset.starterEntryId = "tee-classic-custom-v1";
    candidate.click();

    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("B1 technical review approved for digital scope; physical validation not performed");
    const ease = root.querySelector<HTMLInputElement>('input[data-field="ease"]')!;
    const chestEase = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    const length = root.querySelector<HTMLInputElement>('input[data-field="length"]')!;
    expect(ease.value).toBe("7");
    expect(chestEase.value).toBe("7");
    expect(length.min).toBe("59");
    expect(length.max).toBe("74");

    chestEase.value = "6.5";
    chestEase.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#error-option-chestEase")!.textContent).toContain("7");
    chestEase.value = "7";
    chestEase.dispatchEvent(new Event("input", { bubbles: true }));
    length.value = "75";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#error-length")!.textContent).toContain("supports 59–74 cm");
    length.value = "70";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "100";
    chest.dispatchEvent(new Event("input", { bubbles: true }));

    const rendered = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    clickId(root, "save-pattern");
    const stored = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(stored.workspace.starterOrigin).toMatchObject({
      entryId: "tee-classic-custom-v1",
      entryRevision: "2026-10-19.3",
      recipeId: "tee",
      configurationSnapshot: { targetStyle: "Classic tee", measurements: { ease: 7 }, options: { chestEase: 7 } },
    });

    const reopened = mount();
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("100");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="ease"]')!.value).toBe("7");
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!.value).toBe("7");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-classic-custom-v1"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(rendered);
    clickId(reopened, "garment-skirt");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.hidden).toBe(true);
    clickId(reopened, "load-pattern");
    clickId(reopened, "workspace-confirm-accept");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Tee Classic · custom measurements");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-classic-custom-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(rendered);
  });

  it("opens the preconfigured T01 Tee, edits it, and preserves its origin and rendered output through save and reopen", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-classic-digital-v1");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("B1 technical review pending; physical validation not performed");
    const defaults: Record<string, string> = {
      chest: "100", shoulderWidth: "45", bicep: "38", length: "70",
      armholeDepth: "24", sleeveLength: "22", ease: "7",
    };
    for (const [field, value] of Object.entries(defaults)) {
      expect(root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!.value).toBe(value);
    }
    expect(root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!.value).toBe("7");
    clickId(root, "view-spec");
    const spec = root.querySelector<HTMLElement>("#canvas-host")!.innerHTML;
    expect(spec).toContain("<table");
    expect(spec).toContain("Modeled chest circumference");
    clickId(root, "view-pattern");
    const originalSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "102";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(editedSvg).not.toBe(originalSvg);

    clickId(root, "save-pattern");
    const stored = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(stored.workspace.starterOrigin).toMatchObject({
      entryId: "tee-classic-digital-v1",
      entryRevision: "2026-10-20.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      configurationSnapshot: {
        targetStyle: "Classic tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: { chestEase: 7 },
      },
    });

    const reopened = mount();
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("102");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="shoulderWidth"]')!.value).toBe("45");
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!.value).toBe("7");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-classic-digital-v1"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Classic · software defaults");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(editedSvg);
    root.remove();
    reopened.remove();
    localStorage.clear();
  });

  it("selects T02 after T01 and preserves the Relaxed profile, modeled output, and origin through save and reopen", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-classic-digital-v1");
    clickId(root, "view-pattern");
    const classicSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;

    clickId(root, "starter-tee-relaxed-digital-v1");
    expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Relaxed tee");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Relaxed · software defaults");
    const starterGuidance = root.querySelector("#guidance-host")!.textContent!;
    expect(starterGuidance).toContain("No body-material compatibility claim.");
    expect(starterGuidance).toContain("13 cm ease remains a product choice, not a fabric-derived recommendation.");
    expect(starterGuidance).not.toContain("7 cm ease");
    const defaults: Record<string, string> = {
      chest: "100", shoulderWidth: "45", bicep: "38", length: "70",
      armholeDepth: "24", sleeveLength: "22", ease: "13",
    };
    for (const [field, value] of Object.entries(defaults)) {
      expect(root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!.value).toBe(value);
    }
    expect(root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    expect(root.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("113 cm");
    expect(root.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-relaxed-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    const relaxedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(relaxedSvg).not.toBe(classicSvg);

    const ease = root.querySelector<HTMLInputElement>('input[data-field="ease"]')!;
    ease.value = "14";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "102";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(editedSvg).not.toBe(relaxedSvg);
    expect(root.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("116 cm");

    clickId(root, "save-pattern");
    const stored = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(stored.workspace.starterOrigin).toMatchObject({
      entryId: "tee-relaxed-digital-v1",
      entryRevision: "2026-10-20.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      configurationSnapshot: {
        targetStyle: "Relaxed tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 13 },
        options: {},
      },
    });

    const reopened = mount();
    expect(reopened.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Relaxed tee");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("102");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="ease"]')!.value).toBe("14");
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    expect(reopened.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("116 cm");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-relaxed-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Relaxed · software defaults");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(editedSvg);
    root.remove();
    reopened.remove();
    localStorage.clear();
  });

  it("selects T03 as Boxy Crop, keeps standard Tee construction, and preserves its origin through save and reopen", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-classic-digital-v1");
    clickId(root, "view-pattern");
    const classicSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;

    clickId(root, "starter-tee-boxy-crop-digital-v1");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Boxy crop");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("B1 technical review pending; physical validation not performed");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Boxy Crop · software defaults");
    const defaults: Record<string, string> = {
      chest: "100", shoulderWidth: "45", bicep: "38", length: "54",
      armholeDepth: "24", sleeveLength: "22", ease: "17",
    };
    for (const [field, value] of Object.entries(defaults)) {
      expect(root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!.value).toBe(value);
    }
    expect(root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    expect(root.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("117 cm");
    expect(root.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-boxy-crop-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    const boxySvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(boxySvg).not.toBe(classicSvg);

    const ease = root.querySelector<HTMLInputElement>('input[data-field="ease"]')!;
    ease.value = "31";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    expect(ease.value).toBe("31");
    expect(root.querySelector<HTMLElement>("#error-ease")!.textContent).toContain("13–30 cm");
    ease.value = "18";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    const length = root.querySelector<HTMLInputElement>('input[data-field="length"]')!;
    length.value = "55";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "102";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(editedSvg).not.toBe(boxySvg);
    expect(root.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("120 cm");

    clickId(root, "save-pattern");
    const stored = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(stored.workspace.starterOrigin).toMatchObject({
      entryId: "tee-boxy-crop-digital-v1",
      entryRevision: "2026-10-20.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      configurationSnapshot: {
        targetStyle: "Boxy crop",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 54, armholeDepth: 24, sleeveLength: 22, ease: 17 },
        options: {},
      },
    });

    const reopened = mount();
    expect(reopened.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Boxy crop");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("102");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="length"]')!.value).toBe("55");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="ease"]')!.value).toBe("18");
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    expect(reopened.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("120 cm");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-boxy-crop-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Boxy Crop · software defaults");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(editedSvg);
    root.remove();
    reopened.remove();
    localStorage.clear();
  });

  it("selects T04 Crop Tee, edits its existing Tee pattern, and preserves its origin through save and reopen", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-classic-digital-v1");
    clickId(root, "view-pattern");
    const classicSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;

    clickId(root, "starter-tee-cropped-digital-v1");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Crop tee");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("B1 technical review pending; physical validation not performed");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Crop · software defaults");
    const defaults: Record<string, string> = {
      chest: "100", shoulderWidth: "45", bicep: "38", length: "53",
      armholeDepth: "24", sleeveLength: "22", ease: "7",
    };
    for (const [field, value] of Object.entries(defaults)) {
      expect(root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!.value).toBe(value);
    }
    expect(root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    expect(root.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("107 cm");
    expect(root.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-cropped-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    clickId(root, "journey-next");
    expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Crop tee");
    expect(root.querySelector<HTMLElement>("#style-host")!.textContent).toContain("You're making a Crop tee.");
    expect(root.querySelector<HTMLElement>("#style-host")!.textContent).not.toContain("flagged inputs or digital checks need review");
    const cropSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(cropSvg).not.toBe(classicSvg);

    const ease = root.querySelector<HTMLInputElement>('input[data-field="ease"]')!;
    ease.value = "13";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    expect(ease.value).toBe("13");
    expect(root.querySelector<HTMLElement>("#error-ease")!.textContent).toContain("0–12 cm");
    ease.value = "8";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    const length = root.querySelector<HTMLInputElement>('input[data-field="length"]')!;
    length.value = "58";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#error-length")!.textContent).toContain("40–57 cm");
    length.value = "54";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "102";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(editedSvg).not.toBe(cropSvg);
    expect(root.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("110 cm");

    clickId(root, "save-pattern");
    const stored = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(stored.workspace.starterOrigin).toMatchObject({
      entryId: "tee-cropped-digital-v1",
      entryRevision: "2026-10-20.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      configurationSnapshot: {
        targetStyle: "Crop tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 53, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: {},
      },
    });

    const reopened = mount();
    expect(reopened.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Crop tee");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("102");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="length"]')!.value).toBe("54");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="ease"]')!.value).toBe("8");
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    expect(reopened.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("110 cm");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-cropped-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Crop · software defaults");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(editedSvg);
    root.remove();
    reopened.remove();
    localStorage.clear();
  });

  it("selects T05 Longline Tee, edits the existing Tee output, and preserves its origin through save and reopen", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-classic-digital-v1");
    clickId(root, "view-pattern");
    const classicSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;

    clickId(root, "starter-tee-longline-digital-v1");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Longline tee");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("B1 technical review pending; physical validation not performed");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Longline · software defaults");
    const defaults: Record<string, string> = {
      chest: "100", shoulderWidth: "45", bicep: "38", length: "80",
      armholeDepth: "24", sleeveLength: "22", ease: "7",
    };
    for (const [field, value] of Object.entries(defaults)) {
      expect(root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!.value).toBe(value);
    }
    expect(root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    expect(root.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("107 cm");
    expect(root.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-longline-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    clickId(root, "journey-next");
    expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Longline tee");
    expect(root.querySelector<HTMLElement>("#style-host")!.textContent).toContain("You're making a Longline tee.");
    expect(root.querySelector<HTMLElement>("#style-host")!.textContent).not.toContain("flagged inputs or digital checks need review");
    const longlineSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(longlineSvg).not.toBe(classicSvg);

    const ease = root.querySelector<HTMLInputElement>('input[data-field="ease"]')!;
    ease.value = "6";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    expect(ease.value).toBe("6");
    expect(root.querySelector<HTMLElement>("#error-ease")!.textContent).toContain("7–18 cm");
    ease.value = "12";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    const length = root.querySelector<HTMLInputElement>('input[data-field="length"]')!;
    length.value = "101";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#error-length")!.textContent).toContain("78–100 cm");
    length.value = "90";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "102";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(editedSvg).not.toBe(longlineSvg);
    expect(root.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("114 cm");

    clickId(root, "save-pattern");
    const stored = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(stored.workspace.starterOrigin).toMatchObject({
      entryId: "tee-longline-digital-v1",
      entryRevision: "2026-10-21.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      configurationSnapshot: {
        targetStyle: "Longline tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 80, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: {},
      },
    });

    const reopened = mount();
    expect(reopened.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Longline tee");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("102");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="length"]')!.value).toBe("90");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="ease"]')!.value).toBe("12");
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    expect(reopened.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent).toBe("114 cm");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-longline-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Longline · software defaults");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(editedSvg);
    root.remove();
    reopened.remove();
    localStorage.clear();
  });

  it("selects T06 V-neck Tee, exposes its V-specific band controls, and preserves the option and origin through save and reopen", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-vneck-digital-v1");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee V-neck · software defaults");
    expect(root.querySelector<HTMLInputElement>('input[data-option="teeVNeckDropCm"]')!.value).toBe("5");
    expect(root.querySelector<HTMLElement>("#starter-blank-library")!.textContent).toContain("Starter Blank Library");
    expect(root.querySelector<HTMLElement>("#starter-blank-library")!.textContent)
      .toContain("outside the 56 digitally complete count");

    clickId(root, "assembled-preview-toggle");
    const assembledV = root.querySelector<SVGSVGElement>("#garment-host svg")!.innerHTML;
    clickId(root, "assembled-preview-toggle");
    clickId(root, "view-body");
    clickId(root, "body-front");
    const bodyV = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;

    const drop = root.querySelector<HTMLInputElement>('input[data-option="teeVNeckDropCm"]')!;
    expect(drop.disabled).toBe(false);
    root.querySelector<HTMLButtonElement>('[data-reset-option="teeVNeckDropCm"]')!.click();
    expect(root.querySelector<HTMLInputElement>('input[data-option="teeVNeckDropCm"]')!.disabled).toBe(true);
    expect(root.querySelector<HTMLElement>('[data-option-mode="teeVNeckDropCm"]')!.textContent)
      .toContain("V option inactive; crew remains unless another Tee neckline is active.");
    expect(root.querySelector<HTMLFieldSetElement>("[data-tee-neckband-controls]")!.disabled).toBe(false);
    const crewBody = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    const crewAssembled = root.querySelector<SVGSVGElement>("#garment-host svg")!.innerHTML;
    expect(crewBody).not.toBe(bodyV);
    expect(crewAssembled).not.toBe(assembledV);
    root.querySelector<HTMLButtonElement>('[data-set-option="teeVNeckDropCm"]')!.click();
    expect(root.querySelector<HTMLInputElement>('input[data-option="teeVNeckDropCm"]')!.disabled).toBe(false);
    expect(root.querySelector<HTMLInputElement>('input[data-option="teeVNeckDropCm"]')!.value).toBe("5");
    expect(root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(bodyV);
    expect(root.querySelector<SVGSVGElement>("#garment-host svg")!.innerHTML).toBe(assembledV);

    clickId(root, "view-pattern");
    const defaultV = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    drop.value = "16";
    drop.dispatchEvent(new Event("input", { bubbles: true }));
    expect(drop.value).toBe("16");
    expect(root.querySelector<HTMLElement>("#error-option-teeVNeckDropCm")!.textContent).toContain("0–15 cm");
    expect(root.querySelector<HTMLElement>('[data-option-mode="teeVNeckDropCm"]')!.textContent)
      .toContain("Additional front drop: 16 cm");
    drop.value = "15";
    drop.dispatchEvent(new Event("input", { bubbles: true }));
    const armholeDepth = root.querySelector<HTMLInputElement>('input[data-field="armholeDepth"]')!;
    armholeDepth.value = "22";
    armholeDepth.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#error-option-teeVNeckDropCm")!.textContent).toBe("");
    expect(root.querySelector<HTMLElement>("#guidance-host")!.textContent)
      .toContain("The front V drops below the underarm");
    expect(root.querySelector<HTMLElement>("#guidance-host")!.textContent)
      .toContain("reduce the V drop or increase armhole depth");
    expect(root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).not.toBe(defaultV);
    armholeDepth.value = "24";
    armholeDepth.dispatchEvent(new Event("input", { bubbles: true }));
    drop.value = "7.5";
    drop.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>('[data-option-mode="teeVNeckDropCm"]')!.textContent)
      .toContain("Additional front drop: 7.5 cm");
    const editedV = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(editedV).not.toBe(defaultV);
    expect(root.querySelector<HTMLElement>("#guidance-host")!.textContent)
      .not.toContain("The front V drops below the underarm");

    reachExportStage(root);
    const neckbandControls = root.querySelector<HTMLFieldSetElement>("[data-tee-neckband-controls]")!;
    const limitation = root.querySelector<HTMLElement>("#tee-neckband-v-limitation")!;
    const neckbandExport = root.querySelector<HTMLButtonElement>("#export-tee-neckband")!;
    expect(neckbandControls.disabled).toBe(false);
    expect(limitation.hidden).toBe(false);
    expect(limitation.textContent).toContain("V-specific provisional band output is available");
    expect(neckbandExport.disabled).toBe(false);
    expect(neckbandExport.title).toContain("V-band strip with its center-front join");
    expect(root.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!.disabled).toBe(false);

    const neckbandValuesBeforeSave = [
      root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!.value,
      root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]')!.value,
    ];
    const rendered = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    clickId(root, "save-pattern");
    const stored = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(stored.garmentOptions.tee.teeVNeckDropCm).toBe(7.5);
    expect(stored.workspace.starterOrigin).toMatchObject({
      entryId: "tee-vneck-digital-v1",
      entryRevision: "2026-10-21.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      configurationSnapshot: {
        targetStyle: "Classic tee",
        options: { chestEase: 7, teeVNeckDropCm: 5 },
      },
    });

    const reopened = mount();
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="teeVNeckDropCm"]')!.value).toBe("7.5");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-vneck-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee V-neck · software defaults");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(rendered);
    reachExportStage(reopened);
    expect(reopened.querySelector<HTMLFieldSetElement>("[data-tee-neckband-controls]")!.disabled).toBe(false);
    expect(reopened.querySelector<HTMLElement>("#tee-neckband-v-limitation")!.hidden).toBe(false);
    expect(reopened.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(false);
    expect([
      reopened.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!.value,
      reopened.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]')!.value,
    ]).toEqual(neckbandValuesBeforeSave);
    root.remove();
    reopened.remove();
    localStorage.clear();
  });

  it("exports identical selected-size V-band SVG and Tech Pack after saving and reopening T06", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    window.electronAPI = {
      saveFile: vi.fn(async (filename: string, content: string) => {
        files.set(filename, content);
        return { saved: true, filePath: filename };
      }),
    };
    try {
      const root = mount();
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-tee-vneck-digital-v1");
      const length = root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!;
      const width = root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]')!;
      length.value = "84";
      length.dispatchEvent(new Event("input", { bubbles: true }));
      width.value = "2.4";
      width.dispatchEvent(new Event("input", { bubbles: true }));
      reachExportStage(root);

      expect(root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(false);
      expect(root.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!.disabled).toBe(false);
      clickId(root, "export-tee-neckband");
      await vi.waitFor(() => expect(files.has("tee-M-vneck-band.svg")).toBe(true));
      clickId(root, "export-tee-selected-techpack");
      await vi.waitFor(() => expect(files.has("tee-M-selected-techpack.pdf")).toBe(true));
      clickId(root, "export-techpack");
      await vi.waitFor(() => expect(files.has("tee-techpack.pdf")).toBe(true));
      const wholeRunTechPack = files.get("tee-techpack.pdf")!;
      expect(wholeRunTechPack).toContain("V-band output is available only in the selected-size V-band Tech Pack;");
      expect(wholeRunTechPack).toContain("graded-size V-band instructions or pattern output.");
      expect(wholeRunTechPack).not.toContain("V-band settings:");
      const originalBand = files.get("tee-M-vneck-band.svg")!;
      const originalTechPack = files.get("tee-M-selected-techpack.pdf")!;
      expect(originalBand).toContain('data-v-forming-join="start"');
      expect(originalBand).toContain('data-v-forming-join="end"');
      expect(originalBand).toContain('data-finished-width-cm="2.4"');
      expect(originalTechPack).toContain("Provisional digital V-band construction");
      expect(originalTechPack).toContain("Measured selected-size body neckline");
      expect(originalTechPack).toContain("selected band target");
      expect(originalTechPack).toContain("Finished width 2.4 cm");

      clickId(root, "save-pattern");
      const reopened = mount();
      expect(reopened.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!.value).toBe("84");
      expect(reopened.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]')!.value).toBe("2.4");
      reachExportStage(reopened);
      files.delete("tee-M-vneck-band.svg");
      files.delete("tee-M-selected-techpack.pdf");
      clickId(reopened, "export-tee-neckband");
      await vi.waitFor(() => expect(files.has("tee-M-vneck-band.svg")).toBe(true));
      clickId(reopened, "export-tee-selected-techpack");
      await vi.waitFor(() => expect(files.has("tee-M-selected-techpack.pdf")).toBe(true));
      expect(files.get("tee-M-vneck-band.svg")).toBe(originalBand);
      expect(files.get("tee-M-selected-techpack.pdf")).toBe(originalTechPack);
      root.remove();
      reopened.remove();
    } finally {
      delete window.electronAPI;
      localStorage.clear();
    }
  });

  it("keeps invalid V-band settings visible and disables band exports until corrected", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-vneck-digital-v1");
    reachExportStage(root);
    const length = root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!;
    length.value = "91";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    expect(length.value).toBe("91");
    expect(root.querySelector<HTMLElement>("#tee-neckband-control-error")!.textContent).toContain("75–90%");
    expect(root.querySelector<HTMLFieldSetElement>("[data-tee-neckband-controls]")!.disabled).toBe(false);
    expect(root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!.disabled).toBe(true);

    length.value = "90";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#tee-neckband-control-error")!.textContent).toBe("");
    expect(root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(false);
    expect(root.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!.disabled).toBe(false);
    root.remove();
    localStorage.clear();
  });

  it("reports V-band geometry failures and disables output when generation fails", () => {
    localStorage.clear();
    const generateBand = vi.spyOn(teeDrafting, "teeVNeckbandTemplateSvg")
      .mockImplementation(() => { throw new Error("synthetic V-band geometry failure"); });
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-vneck-digital-v1");
    reachExportStage(root);
    expect(root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(true);
    expect(root.querySelector<HTMLElement>("#tee-neckband-v-limitation")!.textContent)
      .toContain("synthetic V-band geometry failure");

    generateBand.mockImplementation(() => { throw "synthetic non-Error V-band failure"; });
    const fallbackRoot = mount();
    clickIfPresent(fallbackRoot, "welcome-start");
    clickId(fallbackRoot, "starter-tee-vneck-digital-v1");
    reachExportStage(fallbackRoot);
    expect(fallbackRoot.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(true);
    expect(fallbackRoot.querySelector<HTMLElement>("#tee-neckband-v-limitation")!.textContent)
      .toContain("The selected V-band geometry could not be generated.");

    generateBand.mockRestore();
    localStorage.clear();
  });

  it("selects T07 Scoop Tee, preserves its editable depth and origin, and makes conflicting necklines explicit", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-scoop-digital-v1");

    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Scoop-neck · software defaults");
    expect(root.querySelector<HTMLElement>("#starter-blank-library")!.textContent)
      .toContain("B1 technical review pending · physical validation not-validated");
    const drop = root.querySelector<HTMLInputElement>('input[data-option="teeScoopNeckDropCm"]')!;
    expect(drop.value).toBe("5");
    const scoopPattern = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;

    clickId(root, "view-body");
    clickId(root, "body-front");
    const scoopBody = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    clickId(root, "assembled-preview-toggle");
    const scoopAssembled = root.querySelector<SVGSVGElement>("#garment-host svg")!.innerHTML;
    expect(scoopAssembled).not.toBe("");

    clickId(root, "assembled-preview-toggle");
    clickId(root, "view-pattern");
    root.querySelector<HTMLButtonElement>('[data-reset-option="teeScoopNeckDropCm"]')!.click();
    expect(root.querySelector<HTMLElement>('[data-option-mode="teeScoopNeckDropCm"]')!.textContent)
      .toContain("Scoop option inactive; crew remains unless another Tee neckline is active.");
    const crewPattern = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(crewPattern).not.toBe(scoopPattern);
    clickId(root, "view-body");
    clickId(root, "body-front");
    const crewBody = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(crewBody).not.toBe(scoopBody);
    clickId(root, "assembled-preview-toggle");
    const crewAssembled = root.querySelector<SVGSVGElement>("#garment-host svg")!.innerHTML;
    expect(crewAssembled).not.toBe(scoopAssembled);

    clickId(root, "assembled-preview-toggle");
    clickId(root, "view-pattern");
    root.querySelector<HTMLButtonElement>('[data-set-option="teeScoopNeckDropCm"]')!.click();
    drop.value = "16";
    drop.dispatchEvent(new Event("input", { bubbles: true }));
    expect(drop.value).toBe("16");
    expect(root.querySelector<HTMLElement>("#error-option-teeScoopNeckDropCm")!.textContent)
      .toContain("0–15 cm");
    expect(root.querySelector<HTMLElement>('[data-option-mode="teeScoopNeckDropCm"]')!.textContent)
      .toContain("Additional front drop: 16 cm");

    drop.value = "15";
    drop.dispatchEvent(new Event("input", { bubbles: true }));
    const armholeDepth = root.querySelector<HTMLInputElement>('input[data-field="armholeDepth"]')!;
    armholeDepth.value = "22";
    armholeDepth.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#guidance-host")!.textContent)
      .toContain("The front Scoop drops below the underarm");
    expect(root.querySelector<HTMLElement>("#guidance-host")!.textContent)
      .toContain("reduce its extra depth or increase armhole depth");
    armholeDepth.value = "24";
    armholeDepth.dispatchEvent(new Event("input", { bubbles: true }));
    drop.value = "7.5";
    drop.dispatchEvent(new Event("input", { bubbles: true }));
    const editedScoop = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(editedScoop).not.toBe(scoopPattern);

    reachExportStage(root);
    root.querySelector<HTMLButtonElement>('[data-set-option="teeVNeckDropCm"]')!.click();
    expect(root.querySelector<HTMLInputElement>('input[data-option="teeVNeckDropCm"]')!.value).toBe("5");
    expect(drop.value).toBe("7.5");
    expect(root.querySelector<HTMLElement>("#guidance-host")!.textContent)
      .toContain("Both V and Scoop neckline options are active");
    expect(root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(crewPattern);
    expect(root.querySelector<HTMLFieldSetElement>("[data-tee-neckband-controls]")!.disabled).toBe(true);
    expect(root.querySelector<HTMLElement>("#tee-neckband-v-limitation")!.textContent)
      .toContain("Reset one before generating neckband output");
    expect(root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(true);

    root.querySelector<HTMLButtonElement>('[data-reset-option="teeVNeckDropCm"]')!.click();
    expect(root.querySelector<HTMLFieldSetElement>("[data-tee-neckband-controls]")!.disabled).toBe(false);
    expect(root.querySelector<HTMLElement>("#tee-neckband-v-limitation")!.hidden).toBe(true);
    const finalScoop = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    clickId(root, "save-pattern");
    const stored = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(stored.garmentOptions.tee.teeScoopNeckDropCm).toBe(7.5);
    expect(stored.garmentOptions.tee.teeVNeckDropCm).toBeUndefined();
    expect(stored.workspace.starterOrigin).toMatchObject({
      entryId: "tee-scoop-digital-v1",
      entryRevision: "2026-10-21.1",
      recipeId: "tee",
      recipeRevision: "052c1e4418428cc0ca831c92b2659d7104f113ec",
      configurationSnapshot: {
        targetStyle: "Classic tee",
        options: { chestEase: 7, teeScoopNeckDropCm: 5 },
      },
    });

    const reopened = mount();
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="teeScoopNeckDropCm"]')!.value).toBe("7.5");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-scoop-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Scoop-neck · software defaults");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(finalScoop);
    expect(reopened.querySelector<HTMLFieldSetElement>("[data-tee-neckband-controls]")!.disabled).toBe(false);
    root.remove();
    reopened.remove();
    localStorage.clear();
  });

  it("selects, saves, reloads, and renders T08 Raglan while preserving inactive Set-in neckline options", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-scoop-digital-v1");
    const scoopDrop = root.querySelector<HTMLInputElement>('input[data-option="teeScoopNeckDropCm"]')!;
    scoopDrop.value = "7.5";
    scoopDrop.dispatchEvent(new Event("input", { bubbles: true }));

    const setInSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
    clickId(root, "starter-tee-raglan-digital-v1");
    expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Raglan Tee");
    expect(root.querySelector<HTMLSelectElement>("#tee-construction")!.value).toBe("raglan");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Raglan · software defaults");
    expect(root.querySelector<HTMLElement>("#guidance-host")!.textContent)
      .toContain("Saved V-neck or Scoop settings are inactive");
    const raglanSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
    expect(raglanSvg).not.toBe(setInSvg);
    expect(root.querySelector<HTMLInputElement>('input[data-option="teeScoopNeckDropCm"]')).toBeNull();
    clickId(root, "undo-pattern");
    expect(root.querySelector<HTMLSelectElement>("#tee-construction")!.value).toBe("set-in");
    expect(root.querySelector<HTMLInputElement>('input[data-option="teeScoopNeckDropCm"]')!.value).toBe("7.5");
    clickId(root, "redo-pattern");
    expect(root.querySelector<HTMLSelectElement>("#tee-construction")!.value).toBe("raglan");
    expect(root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(raglanSvg);

    const construction = root.querySelector<HTMLSelectElement>("#tee-construction")!;
    construction.value = "set-in";
    construction.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector<HTMLInputElement>('input[data-option="teeScoopNeckDropCm"]')!.value).toBe("7.5");
    construction.value = "raglan";
    construction.dispatchEvent(new Event("change", { bubbles: true }));
    clickId(root, "starter-tee-raglan-digital-v1");

    clickId(root, "save-pattern");
    const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(saved.workspace.teeConstruction).toBe("raglan");
    expect(saved.workspace.starterOrigin.entryId).toBe("tee-raglan-digital-v1");
    expect(saved.garmentOptions.tee.teeScoopNeckDropCm).toBe(7.5);

    const reopened = mount();
    expect(reopened.querySelector<HTMLSelectElement>("#tee-construction")!.value).toBe("raglan");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="tee-raglan-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(raglanSvg);
    root.remove();
    reopened.remove();
    localStorage.clear();
  });

  it("selects, edits, saves, reloads, and renders the F01 Fitted Crew Tee starter", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-fitted-tee-digital-v1");
    expect(root.querySelector<HTMLElement>('[data-export-scope="tee-neckband"]')!.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>('[data-export-format="export-tee-selected-techpack"]')!.hidden).toBe(true);

    expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Darted tee");
    expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Fitted tee");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Fitted crew Tee · software defaults");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("B1 technical review pending; physical validation not performed");
    for (const [field, value] of Object.entries({ chest: "100", shoulderWidth: "45", bicep: "38", length: "70", armholeDepth: "24", sleeveLength: "22", ease: "7" })) {
      expect(root.querySelector<HTMLInputElement>('input[data-field="' + field + '"]')!.value).toBe(value);
    }
    expect(root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    for (const [field, value] of Object.entries({ dartIntake: "4", bustApexHorizontal: "55", bustApexVertical: "28" })) {
      expect(root.querySelector<HTMLInputElement>('input[data-option="' + field + '"]')!.value).toBe(value);
    }

    clickId(root, "view-pattern");
    const defaultSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
    const intake = root.querySelector<HTMLInputElement>('input[data-option="dartIntake"]')!;
    intake.value = "6"; intake.dispatchEvent(new Event("input", { bubbles: true }));
    const apexX = root.querySelector<HTMLInputElement>('input[data-option="bustApexHorizontal"]')!;
    apexX.value = "65"; apexX.dispatchEvent(new Event("input", { bubbles: true }));
    const apexY = root.querySelector<HTMLInputElement>('input[data-option="bustApexVertical"]')!;
    apexY.value = "40"; apexY.dispatchEvent(new Event("input", { bubbles: true }));
    const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
    expect(editedSvg).not.toBe(defaultSvg);

    clickId(root, "view-spec");
    expect(root.querySelector<HTMLElement>("#canvas-host")!.textContent).toContain("Side seam (dart closed)");
    clickId(root, "save-pattern");
    const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(saved.workspace.starterOrigin).toMatchObject({
      entryId: "fitted-tee-digital-v1", entryRevision: "2026-10-22.1",
      recipeId: "fitted", recipeRevision: "fitted-bust-dart-v1",
      configurationSnapshot: {
        targetStyle: "Fitted tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28 },
      },
    });
    expect(saved.garmentOptions.fitted).toMatchObject({ dartIntake: 6, bustApexHorizontal: 65, bustApexVertical: 40 });

    const reopened = mount();
    expect(reopened.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Fitted tee");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="fitted-tee-digital-v1"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="dartIntake"]')!.value).toBe("6");
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="bustApexHorizontal"]')!.value).toBe("65");
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="bustApexVertical"]')!.value).toBe("40");
    clickId(reopened, "view-pattern");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(editedSvg);
    root.remove(); reopened.remove(); localStorage.clear();
  });

  it("selects, edits, saves, and reopens the F08 Cropped fitted Tee starter", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-fitted-tee-digital-v1");
    clickId(root, "view-pattern");
    const fittedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;

    clickId(root, "starter-fitted-cropped-tee-digital-v1");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Cropped fitted tee");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Cropped fitted Tee · software defaults");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("B1 technical review pending; physical validation not performed");
    const defaults: Record<string, string> = {
      chest: "100", shoulderWidth: "45", bicep: "38", length: "53",
      armholeDepth: "24", sleeveLength: "22", ease: "7",
    };
    for (const [field, value] of Object.entries(defaults)) {
      expect(root.querySelector<HTMLInputElement>('input[data-field="' + field + '"]')!.value).toBe(value);
    }
    const length = root.querySelector<HTMLInputElement>('input[data-field="length"]')!;
    expect([length.min, length.max, length.step, length.value]).toEqual(["40", "57", "1", "53"]);
    expect(root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    for (const [field, value] of Object.entries({ dartIntake: "4", bustApexHorizontal: "55", bustApexVertical: "28" })) {
      expect(root.querySelector<HTMLInputElement>('input[data-option="' + field + '"]')!.value).toBe(value);
    }

    clickId(root, "journey-next");
    expect(root.querySelector<HTMLElement>("#style-host")!.textContent).toContain("You're making a Cropped fitted tee.");
    expect(root.querySelector<HTMLElement>("#style-host")!.textContent)
      .not.toContain("flagged inputs or digital checks need review");
    clickId(root, "view-pattern");
    const croppedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(croppedSvg).not.toBe(fittedSvg);
    expect(croppedSvg).toContain("pattern-block-control");

    length.value = "58";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    expect(length.value).toBe("58");
    expect(root.querySelector<HTMLElement>("#error-length")!.textContent).toContain("40–57 cm");
    length.value = "54";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#error-length")!.textContent).toBe("");
    const dartIntake = root.querySelector<HTMLInputElement>('input[data-option="dartIntake"]')!;
    dartIntake.value = "6";
    dartIntake.dispatchEvent(new Event("input", { bubbles: true }));
    const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML;
    expect(editedSvg).not.toBe(croppedSvg);

    clickId(root, "view-spec");
    expect(root.querySelector<HTMLElement>("#canvas-host")!.textContent).toContain("Side seam (dart closed)");
    clickId(root, "save-pattern");
    const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(saved.workspace.starterOrigin).toMatchObject({
      entryId: "fitted-cropped-tee-digital-v1",
      entryRevision: "2026-10-24.1",
      recipeId: "fitted",
      recipeRevision: "fitted-cropped-v1",
      configurationSnapshot: {
        targetStyle: "Cropped fitted tee",
        measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 53, armholeDepth: 24, sleeveLength: 22, ease: 7 },
        options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28 },
      },
    });
    expect(saved.garmentOptions.fitted).toMatchObject({ dartIntake: 6 });

    const reopened = mount();
    expect(reopened.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Cropped fitted tee");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="length"]')!.value).toBe("54");
    expect(reopened.querySelector<HTMLInputElement>('input[data-option="dartIntake"]')!.value).toBe("6");
    expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="fitted-cropped-tee-digital-v1"]')!.getAttribute("aria-pressed"))
      .toBe("true");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Cropped fitted Tee · software defaults");
    clickId(reopened, "view-pattern");
    expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.innerHTML).toBe(editedSvg);
    root.remove();
    reopened.remove();
    localStorage.clear();
  });
  it("preserves the generic Tank Tech Pack bytes outside N01", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    window.electronAPI = {
      saveFile: vi.fn(async (filename: string, content: string) => {
        files.set(filename, content);
        return { saved: true, filePath: filename };
      }),
    };
    let root: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      clickId(root, "garment-tank");
      reachExportStage(root);
      clickId(root, "export-techpack");
      await vi.waitFor(() => expect(files.has("tank-techpack.pdf")).toBe(true));
      const pdf = files.get("tank-techpack.pdf")!;
      const text = visiblePdfText(pdf);
      expect(text).toContain("Body & sleeves");
      expect(text).toContain("Neckband");
      expect(text).not.toContain("not a validated grade for the N01 Classic scoop Tank starter");
      expect(createHash("sha256").update(pdf).digest("hex")).toBe("4f3cb090354df0e99c9d0d1661ad2630383b903ab0b075088a0c9eb77f36593f");
    } finally {
      root?.remove();
      delete window.electronAPI;
      localStorage.clear();
    }
  });

  it("selects, edits, saves, reopens, and exports the N02 higher-round High-neck Tank profile", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    const saveFile = vi.fn(async (filename: string, content: string) => {
      files.set(filename, content);
      return { saved: true, filePath: filename };
    });
    window.electronAPI = { saveFile };
    let root: HTMLDivElement | null = null;
    let reopened: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      const starterId = "tank-high-neck-digital-v1";
      const card = root.querySelector<HTMLButtonElement>(`#starter-${starterId}`)!;
      expect(card.textContent).toContain("High-neck Tank · software defaults");
      expect(card.textContent).toContain("higher round front-neckline Tank draft relative to N01");
      expect(card.textContent).toContain("B1 technical review pending · physical validation not-validated");
      expect(root.querySelector<HTMLElement>(`#starter-limits-${starterId}`)!.textContent)
        .toContain("No built-up neck, collar, neckband, facing, zipper");
      clickId(root, `starter-${starterId}`);
      expect(root.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)).toBeNull();
      expect(root.querySelector<HTMLElement>('[data-dim-row="neckDrop"] > span')?.textContent)
        .toContain("Additional front neckline drop");
      expect(root.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!.getAttribute("aria-label"))
        .toBe("Additional front neckline drop");

      expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Classic tank");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: High-neck Tank · software defaults");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("B1 technical review pending; physical validation not performed");
      const defaultControls: Record<string, string> = {
        chest: "100", shoulderWidth: "45", length: "70", armholeDepth: "24",
        strapWidth: "8", neckDrop: "0", neckWidthEase: "0", ease: "10",
      };
      for (const [field, expected] of Object.entries(defaultControls)) {
        expect(root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!.value, field).toBe(expected);
      }
      expect(root.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!.min).toBe("0");
      expect(root.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!.max).toBe("18");
      expect(root.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!.step).toBe("0.5");
      const controls = root.querySelector<HTMLElement>(`#starter-limits-${starterId}`)!.textContent;
      expect(controls).toContain("Additional front neckline drop (design input): 0–18 cm");
      expect(controls).toContain("not-validated");

      clickId(root, "journey-next");
      expect(root.querySelector<HTMLElement>("#style-host")!.textContent).toContain("You're making a Classic tank.");
      clickId(root, "view-pattern");
      const defaultSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(root.querySelectorAll("#pattern-annotation-key [data-pattern-piece-name]")).toHaveLength(2);
      expect(root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML.toLowerCase()).toContain("front");
      expect(root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML.toLowerCase()).toContain("back");

      const strapWidth = root.querySelector<HTMLInputElement>('input[data-field="strapWidth"]')!;
      strapWidth.value = "16";
      strapWidth.dispatchEvent(new Event("input", { bubbles: true }));
      expect(strapWidth.value).toBe("16");
      expect(root.querySelector<HTMLElement>("#error-strapWidth")!.textContent).toContain("0–15 cm");
      strapWidth.value = "8";
      strapWidth.dispatchEvent(new Event("input", { bubbles: true }));
      expect(root.querySelector<HTMLElement>("#error-strapWidth")!.textContent).toBe("");

      const neckDrop = root.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!;
      neckDrop.value = "1";
      neckDrop.dispatchEvent(new Event("input", { bubbles: true }));
      const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(editedSvg).not.toBe(defaultSvg);
      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: starterId,
        entryRevision: "2026-10-25.1",
        recipeId: "tank",
        recipeRevision: "tank-high-round-v1",
        configurationSnapshot: {
          targetStyle: "Classic tank",
          measurements: {
            chest: 100, shoulderWidth: 45, length: 70, armholeDepth: 24,
            strapWidth: 8, neckDrop: 0, neckWidthEase: 0, ease: 10,
          },
          options: {},
        },
      });
      expect(saved.measurements).toMatchObject({ neckDrop: 1, strapWidth: 8 });

      reopened = mount();
      expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: High-neck Tank · software defaults");
      expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("physical validation not performed");
      expect(reopened.querySelector<HTMLElement>('[data-dim-row="neckDrop"] > span')?.textContent)
        .toContain("Additional front neckline drop");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!.getAttribute("aria-label"))
        .toBe("Additional front neckline drop");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!.value).toBe("1");
      expect(reopened.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${starterId}"]`)!.getAttribute("aria-pressed"))
        .toBe("true");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(editedSvg);

      reachExportStage(reopened);
      expect(reopened.querySelector<HTMLSelectElement>("#export-size")!.options[
        reopened.querySelector<HTMLSelectElement>("#export-size")!.selectedIndex
      ]!.textContent!.trim()).toBe("M");
      reopened.querySelector<HTMLButtonElement>("#export-svg")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
      const svgOutput = files.get("tank-M.svg")!;
      expect(svgOutput).toContain("<svg");
      expect(svgOutput.toLowerCase()).toContain("front");
      expect(svgOutput.toLowerCase()).toContain("back");

      reopened.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
      const techPackText = visiblePdfText(files.get("tank-techpack.pdf")!);
      expect(techPackText).toContain("N02 is a higher round front neckline relative to N01.");
      expect(techPackText).toContain("No built-up neck, collar, facing or modeled stabilization is included");
      expect(techPackText).toContain("physical fit has not been validated");
      expect(techPackText).toContain("Front & back panels");
      expect(techPackText).toContain("Neckline & armholes");
      expect(techPackText).toContain("The generic Tank size run is not a validated N02 grade.");
      expect(techPackText).not.toContain("not a validated grade for the N01 Classic scoop Tank starter");
      expect(techPackText).not.toContain("Body & sleeves");
      expect(techPackText).not.toContain("Neckband");
    } finally {
      root?.remove();
      reopened?.remove();
      delete window.electronAPI;
      localStorage.clear();
    }
  });
  it("selects, edits, saves, reopens, and exports the N01 Classic scoop Tank starter", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    const saveFile = vi.fn(async (filename: string, content: string) => {
      files.set(filename, content);
      return { saved: true, filePath: filename };
    });
    window.electronAPI = { saveFile };
    let root: HTMLDivElement | null = null;
    let reopened: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      const starterId = "tank-classic-scoop-digital-v1";
      const card = root.querySelector<HTMLButtonElement>(`#starter-${starterId}`)!;
      expect(card.textContent).toContain("Classic scoop Tank · software defaults");
      expect(card.textContent).toContain("B1 technical review approved for digital scope · physical validation not-validated");
      clickId(root, `starter-${starterId}`);
      expect(root.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)).toBeNull();
      expect(root.querySelector<HTMLElement>('[data-dim-row="neckDrop"] > span')?.textContent)
        .toContain("Neck scoop depth");
      expect(root.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!.getAttribute("aria-label"))
        .toBe("Neck scoop depth");

      expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
      expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Tank");
      expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Classic tank");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Classic scoop Tank · software defaults");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("B1 technical review approved for digital scope; physical validation not performed");
      const defaultControls: Record<string, { value: string; min: string; max: string; step: string }> = {
        chest: { value: "100", min: "60", max: "160", step: "1" },
        shoulderWidth: { value: "45", min: "30", max: "70", step: "0.1" },
        length: { value: "70", min: "59", max: "74", step: "1" },
        armholeDepth: { value: "24", min: "12", max: "40", step: "1" },
        strapWidth: { value: "8", min: "0", max: "15", step: "0.5" },
        neckDrop: { value: "5", min: "0", max: "18", step: "0.5" },
        neckWidthEase: { value: "0", min: "-4", max: "12", step: "0.5" },
        ease: { value: "10", min: "5", max: "10", step: "1" },
      };
      for (const [field, expected] of Object.entries(defaultControls)) {
        const input = root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!;
        expect({ value: input.value, min: input.min, max: input.max, step: input.step }, field).toEqual(expected);
      }
      const limits = root.querySelector<HTMLElement>(`#starter-limits-${starterId}`)!;
      expect(limits.textContent).toContain("Armhole depth (design input)");
      expect(limits.textContent).toContain("not a sourced physical wide/narrow standard");
      expect(limits.textContent).toContain("not a validated N01 grade");

      clickId(root, "journey-next");
      expect(root.querySelector<HTMLElement>("#style-host")!.textContent).toContain("You're making a Classic tank.");
      expect(root.querySelector<HTMLElement>("#style-host")!.textContent)
        .not.toContain("flagged inputs or digital checks need review");
      clickId(root, "view-pattern");
      const originalSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      const pieceNames = [...root.querySelectorAll<HTMLButtonElement>("#pattern-annotation-key [data-pattern-piece-name]")]
        .map((button) => button.dataset.patternPieceName);
      expect(pieceNames).toHaveLength(2);
      expect(pieceNames).toEqual(expect.arrayContaining(["front", "back"]));

      const strapWidth = root.querySelector<HTMLInputElement>('input[data-field="strapWidth"]')!;
      strapWidth.value = "16";
      strapWidth.dispatchEvent(new Event("input", { bubbles: true }));
      expect(strapWidth.value).toBe("16");
      expect(root.querySelector<HTMLElement>("#error-strapWidth")!.textContent).toContain("0–15 cm");
      strapWidth.value = "10";
      strapWidth.dispatchEvent(new Event("input", { bubbles: true }));
      expect(strapWidth.value).toBe("10");
      expect(root.querySelector<HTMLElement>("#error-strapWidth")!.textContent).toBe("");
      const neckDrop = root.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!;
      neckDrop.value = "6";
      neckDrop.dispatchEvent(new Event("input", { bubbles: true }));
      const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(editedSvg).not.toBe(originalSvg);

      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: starterId,
        entryRevision: "2026-10-24.1",
        recipeId: "tank",
        recipeRevision: "tank-classic-scoop-v1",
        configurationSnapshot: {
          targetStyle: "Classic tank",
          measurements: {
            chest: 100, shoulderWidth: 45, length: 70, armholeDepth: 24,
            strapWidth: 8, neckDrop: 5, neckWidthEase: 0, ease: 10,
          },
          options: {},
        },
      });
      expect(saved.measurements).toMatchObject({ strapWidth: 10, neckDrop: 6 });

      reopened = mount();
      expect(reopened.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Classic tank");
      expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("B1 technical review approved for digital scope; physical validation not performed");
      expect(reopened.querySelector<HTMLElement>('[data-dim-row="neckDrop"] > span')?.textContent)
        .toContain("Neck scoop depth");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!.getAttribute("aria-label"))
        .toBe("Neck scoop depth");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="strapWidth"]')!.value).toBe("10");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!.value).toBe("6");
      expect(reopened.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${starterId}"]`)!.getAttribute("aria-pressed"))
        .toBe("true");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(editedSvg);

      reachExportStage(reopened);
      const selectedSize = reopened.querySelector<HTMLSelectElement>("#export-size")!;
      expect(selectedSize.options[selectedSize.selectedIndex]!.textContent!.trim()).toBe("M");
      reopened.querySelector<HTMLButtonElement>("#export-svg")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
      expect([...files.keys()]).toEqual(["tank-M.svg"]);
      const svgOutput = files.get("tank-M.svg")!;
      expect(svgOutput).toContain("<svg");
      expect(svgOutput.toLowerCase()).toContain("front");
      expect(svgOutput.toLowerCase()).toContain("back");

      reopened.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
      const [techPackName, techPack] = saveFile.mock.calls[1]!;
      expect(techPackName).toBe("tank-techpack.pdf");
      const techPackText = visiblePdfText(techPack);
      expect(techPackText).toContain("Tank - Pattern Piece Overview (1/1)");
      expect(techPackText).toContain("Digital draft only; this generic Tank size run is not a validated grade for the N01 Classic scoop Tank starter.");
      expect(techPackText).toContain("Front & back panels");
      expect(techPackText).toContain("Neckline & armholes");
      expect(techPackText).toContain("Not estimated; no binding template");
      expect(techPackText).not.toContain("Body & sleeves");
      expect(techPackText).not.toContain("Neckband");
      expect(techPackText).not.toContain("Strap width (finished)");

    } finally {
      if (root) root.remove();
      if (reopened) reopened.remove();
      delete window.electronAPI;
      localStorage.clear();
    }
  });
  it("selects, edits, saves, reopens, and exports the N03 Racerback Tank software blank", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    const saveFile = vi.fn(async (filename: string, content: string) => {
      files.set(filename, content);
      return { saved: true, filePath: filename };
    });
    window.electronAPI = { saveFile };
    let root: HTMLDivElement | null = null;
    let reopened: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      const card = root.querySelector<HTMLButtonElement>(`#starter-${TANK_RACERBACK_ENTRY_ID}`)!;
      expect(card.textContent).toContain("Racerback Tank · software defaults");
      expect(card.textContent).toContain("B1 technical review pending · physical validation not-validated");
      expect(root.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)).toBeNull();
      const limits = root.querySelector<HTMLElement>(`#starter-limits-${TANK_RACERBACK_ENTRY_ID}`)!.textContent;
      expect(limits).toContain("0–6 cm");
      expect(limits).toContain("not validated grading for N03");

      clickId(root, `starter-${TANK_RACERBACK_ENTRY_ID}`);
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Racerback Tank · software defaults");
      const option = root.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!;
      expect([option.getAttribute("aria-label"), option.min, option.max, option.step, option.value])
        .toEqual(["Back armhole cut-in (digital)", "0", "6", "0.5", "3"]);
      expect(root.querySelector<HTMLElement>(`[data-option-help="option-${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!.textContent)
        .toContain("not a sewn tolerance or fit result");
      const optionPage = option.closest<HTMLElement>("fieldset[data-control-page]")!;
      expect(optionPage.dataset.controlStage).toBe("fit");
      expect(optionPage.hidden).toBe(true);
      clickId(root, "journey-next");
      const activeOption = root.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!;
      const pageSelect = root.querySelector<HTMLSelectElement>("#control-page-select")!;
      pageSelect.value = activeOption.closest<HTMLElement>("fieldset[data-control-page]")!.dataset.controlPage!;
      pageSelect.dispatchEvent(new Event("change", { bubbles: true }));
      const visibleOption = root.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!;
      expect(visibleOption.closest<HTMLElement>("fieldset[data-control-page]")!.hidden).toBe(false);
      clickId(root, "view-pattern");
      const defaultSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      const optionForEdit = root.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!;
      optionForEdit.value = "5.25";
      optionForEdit.dispatchEvent(new Event("input", { bubbles: true }));
      expect(root.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!.value).toBe("5.25");
      expect(root.querySelector<HTMLElement>(`[data-input-error="option-${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!.textContent)
        .toContain("0.5 cm increments");
      const correctedOption = root.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!;
      correctedOption.value = "4.5";
      correctedOption.dispatchEvent(new Event("input", { bubbles: true }));
      expect(root.querySelector<HTMLElement>(`[data-input-error="option-${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!.textContent).toBe("");
      const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(editedSvg).not.toBe(defaultSvg);

      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.garmentOptions.tank[TANK_RACERBACK_BACK_CUT_IN_OPTION_ID]).toBe(4.5);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: TANK_RACERBACK_ENTRY_ID,
        entryRevision: "2026-10-25.1",
        recipeId: "tank",
        recipeRevision: "tank-racerback-v1",
        configurationSnapshot: {
          targetStyle: "Classic tank",
          options: { [TANK_RACERBACK_BACK_CUT_IN_OPTION_ID]: 3 },
        },
      });

      reopened = mount();
      expect(reopened.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!.value).toBe("4.5");
      expect(reopened.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${TANK_RACERBACK_ENTRY_ID}"]`)!.getAttribute("aria-pressed"))
        .toBe("true");
      expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("B1 technical review pending; physical validation not performed");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(editedSvg);

      reachExportStage(reopened);
      const selectedSize = reopened.querySelector<HTMLSelectElement>("#export-size")!;
      expect(selectedSize.options[selectedSize.selectedIndex]!.textContent!.trim()).toBe("M");
      const reopenedOption = reopened.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!;
      reopenedOption.value = "6.5";
      reopenedOption.dispatchEvent(new Event("input", { bubbles: true }));
      expect(reopenedOption.value).toBe("6.5");
      expect(reopened.querySelector<HTMLElement>(`[data-input-error="option-${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!.textContent)
        .toContain("0–6 cm");
      expect(reopened.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
      reopenedOption.value = "4.5";
      reopenedOption.dispatchEvent(new Event("input", { bubbles: true }));
      reachExportStage(reopened);
      expect(reopened.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(false);
      reopened.querySelector<HTMLButtonElement>("#export-svg")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
      const svgOutput = files.get("racerback-tank-M.svg")!;
      const chosenOptions = { [TANK_RACERBACK_BACK_CUT_IN_OPTION_ID]: 4.5 };
      const expectedSvg = exportSvg(
        blockPieces(TANK.draft(saved.measurements, chosenOptions)),
        TANK.allowances,
        notchesForRecipeOptions(TANK, chosenOptions),
      );
      const defaultOutputSvg = exportSvg(
        blockPieces(TANK.draft(saved.measurements, { [TANK_RACERBACK_BACK_CUT_IN_OPTION_ID]: 3 })),
        TANK.allowances,
        notchesForRecipeOptions(TANK, { [TANK_RACERBACK_BACK_CUT_IN_OPTION_ID]: 3 }),
      );
      expect(svgOutput).toBe(expectedSvg);
      expect(svgOutput).not.toBe(defaultOutputSvg);

      reopened.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
      const techPackName = [...files.keys()].find((name) => name.endsWith("-techpack.pdf"))!;
      expect(techPackName).toBe("racerback-tank-techpack.pdf");
      const techPack = files.get(techPackName)!;
      const techPackText = visiblePdfText(techPack).replace(/\s+/g, " ");
      expect(techPackText).toContain("Racerback Tank - Pattern Piece Overview");
      expect(techPackText).toContain("Racerback Tank - Measurement Worksheet");
      expect(techPackText).toContain("Digital N03 back-armhole cut-in: 4.5 cm.");
      expect(techPackText).toContain("Binding consumption is not estimated");
      expect(techPackText).toContain("no sewn tolerance is specified or validated");
      expect(techPackText).toContain("The generic Tank size run is not a validated N03 grade");
      expect(techPackText).toContain("Generic Tank size values are not a validated N03 grade.");
      expect(techPackText).toContain("physical fit has not been validated");
      expect(techPackText).toContain("Not estimated; no binding template");
      expect(techPackText).toContain("Measurement-only worksheet");
      expect(techPackText).not.toContain("Pass?");
      expect(techPackText).not.toContain("Tol +/-");
      expect(techPack).not.toContain("(1.3)");
      expect(techPackText).not.toContain("validated N03 grading");
    } finally {
      if (root) root.remove();
      if (reopened) reopened.remove();
      delete window.electronAPI;
      localStorage.clear();
    }
  });

  it("selects, edits, saves, reopens, and exports the F06 Cap-Sleeve fitted Tee", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const files = new Map<string, string>();
    window.electronAPI = {
      saveFile: vi.fn(async (filename: string, content: string) => {
        files.set(filename, content);
        return { saved: true, filePath: filename };
      }),
    };
    let root: HTMLDivElement | null = null;
    let reopened: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-cap-sleeve-tee-digital-v1");
      expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Fitted Cap-Sleeve Tee");
      root.querySelector<HTMLSelectElement>("#style-target")!.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Fitted Cap-Sleeve Tee");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Fitted Cap-Sleeve Tee · software defaults");
      const sleeveLength = root.querySelector<HTMLInputElement>('input[data-field="sleeveLength"]')!;
      expect(root.querySelector<HTMLElement>('label[data-dim-row="sleeveLength"]')!.textContent)
        .toContain("Sleeve length below modeled cap base");
      expect([sleeveLength.min, sleeveLength.max, sleeveLength.step, sleeveLength.value]).toEqual(["8", "10", "1", "8"]);
      const trim = root.querySelector<HTMLInputElement>('input[data-option="capSleeveUnderarmTrimCm"]')!;
      expect([trim.min, trim.max, trim.step, trim.value]).toEqual(["0", "1.5", "0.1", "0.6"]);

      sleeveLength.value = "11";
      sleeveLength.dispatchEvent(new Event("input", { bubbles: true }));
      expect(sleeveLength.value).toBe("11");
      expect(root.querySelector<HTMLElement>('[data-input-error="sleeveLength"]')!.textContent).toContain("8–10 cm");
      sleeveLength.value = "10";
      sleeveLength.dispatchEvent(new Event("input", { bubbles: true }));
      expect(root.querySelector<HTMLElement>('[data-input-error="sleeveLength"]')!.textContent).toBe("");
      trim.value = "1.2";
      trim.dispatchEvent(new Event("input", { bubbles: true }));
      root.querySelector<HTMLButtonElement>("#undo-pattern")!.click();
      expect(root.querySelector<HTMLElement>('label[data-dim-row="sleeveLength"]')!.textContent)
        .toContain("Sleeve length below modeled cap base");
      root.querySelector<HTMLButtonElement>("#redo-pattern")!.click();
      expect(root.querySelector<HTMLElement>('label[data-dim-row="sleeveLength"]')!.textContent)
        .toContain("Sleeve length below modeled cap base");
      clickId(root, "view-pattern");
      const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;

      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: "fitted-cap-sleeve-tee-digital-v1", entryRevision: "2026-10-24.1",
        recipeId: "fitted", recipeRevision: "fitted-cap-sleeve-v1",
        configurationSnapshot: {
          targetStyle: "Fitted tee",
          measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 8, ease: 7 },
          options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28, capSleeveUnderarmTrimCm: 0.6 },
        },
      });
      expect(saved.measurements.sleeveLength).toBe(10);
      expect(saved.garmentOptions.fitted.capSleeveUnderarmTrimCm).toBe(1.2);

      root.remove();
      reopened = mount();
      expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="fitted-cap-sleeve-tee-digital-v1"]')!.getAttribute("aria-pressed"))
        .toBe("true");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="sleeveLength"]')!.value).toBe("10");
      expect(reopened.querySelector<HTMLInputElement>('input[data-option="capSleeveUnderarmTrimCm"]')!.value).toBe("1.2");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(editedSvg);

      reachExportStage(reopened);
      clickId(reopened, "export-techpack");
      await vi.waitFor(() => expect([...files.keys()].some((filename) => filename.endsWith("-techpack.pdf"))).toBe(true),
        { timeout: 20_000 });
      const techPack = [...files.entries()].find(([filename]) => filename.endsWith("-techpack.pdf"))![1];
      expect(techPack).toContain("Fitted Cap-Sleeve Tee - Pattern Piece Overview");
      expect(techPack).toContain("short F06 sleeves flat");
      expect(techPack).toContain("taper each sleeve side by 1.2 cm from cap base to hem");
      expect(techPack).toContain("No sewn fit, comfort, wear, material,");
      expect(techPack).toContain("grading, or production result is represented.");
    } finally {
      root?.remove();
      reopened?.remove();
      vi.unstubAllGlobals();
      delete window.electronAPI;
      localStorage.clear();
    }
  });

  it("uses F07's valid guided sleeve preset and completes capture without manual correction", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const root = mount();
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-three-quarter-sleeve-tee-digital-v1");
      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector(".measurement-capture-panel__field")).not.toBeNull());

      const stalePreset = document.createElement("button");
      stalePreset.dataset.action = "capture-accept-preset";
      stalePreset.dataset.fieldId = "unsupported.capture.field";
      root.append(stalePreset);
      stalePreset.click();
      expect(root.querySelector<HTMLElement>("#g03-measurement-capture-status")!.textContent)
        .toContain("Measurement capture field is not defined by the active recipe.");
      stalePreset.remove();

      const definitions = getCaptureFieldDefinitions("fitted");
      const sleeve = definitions.find((definition) => definition.inputKey === "sleeveLength")!;
      for (const definition of definitions) {
        const field = root.querySelector<HTMLElement>(`[data-field-id="${definition.id}"]`)!;
        const presetDetails = field.querySelector<HTMLElement>(".measurement-capture-panel__preset-details")!;
        const preset = field.querySelector<HTMLButtonElement>('[data-action="capture-accept-preset"]')!;
        if (definition.inputKey === "sleeveLength") {
          expect(presetDetails.textContent).toContain("F07 sleeve digital preset");
          expect(presetDetails.textContent).toContain("38 cm below the modeled cap base");
        } else {
          expect(presetDetails.textContent).toContain("Standard M digital preset");
        }
        preset.click();
        if (definition.inputKey === "sleeveLength") {
          const updatedField = root.querySelector<HTMLElement>(`[data-field-id="${sleeve.id}"]`)!;
          expect(updatedField.querySelector(".measurement-capture-panel__reading-summary")?.textContent)
            .toContain("“38” cm");
          expect(updatedField.querySelector(".measurement-capture-panel__reading-details")?.textContent)
            .toContain("F07 sleeve software preset; not measured wearer data");
          expect(updatedField.textContent).toContain("Digital preset — not a measurement of the wearer");
        }
      }

      expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(false);
      clickId(root, "journey-next");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#infini-shell")?.dataset.stage).toBe("fit"));
      const sleeveControl = root.querySelector<HTMLInputElement>('input[data-field="sleeveLength"]')!;
      expect(sleeveControl.value).toBe("38");
      expect(root.querySelector<HTMLElement>('[data-input-error="sleeveLength"]')?.textContent).toBe("");
    } finally {
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  });

  it("keeps the generic Fitted sleeve preset at Standard M 22 cm without an F07 starter", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const root = mount();
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, "garment-fitted");
      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector(".measurement-capture-panel__field")).not.toBeNull());

      const sleeve = getCaptureFieldDefinitions("fitted").find((definition) => definition.inputKey === "sleeveLength")!;
      const field = root.querySelector<HTMLElement>(`[data-field-id="${sleeve.id}"]`)!;
      expect(field.querySelector(".measurement-capture-panel__preset-details")?.textContent)
        .toContain("Standard M digital preset: 22 cm");
      field.querySelector<HTMLButtonElement>('[data-action="capture-accept-preset"]')!.click();
      expect(root.querySelector<HTMLInputElement>('input[data-field="sleeveLength"]')!.value).toBe("22");
    } finally {
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  });

  it("keeps a manually entered 22 cm F07 sleeve value visible with its entry-specific correction", () => {
    localStorage.clear();
    const root = mount();
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-three-quarter-sleeve-tee-digital-v1");
      const sleeveLength = root.querySelector<HTMLInputElement>('input[data-field="sleeveLength"]')!;
      sleeveLength.value = "22";
      sleeveLength.dispatchEvent(new Event("input", { bubbles: true }));
      expect(sleeveLength.value).toBe("22");
      expect(root.querySelector<HTMLElement>('[data-input-error="sleeveLength"]')?.textContent)
        .toContain("34–44 cm");
    } finally {
      root.remove();
      localStorage.clear();
    }
  });

  it("selects, edits, saves, reopens, and exports the F07 three-quarter-sleeve fitted Tee", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const files = new Map<string, string>();
    window.electronAPI = {
      saveFile: vi.fn(async (filename: string, content: string) => {
        files.set(filename, content);
        return { saved: true, filePath: filename };
      }),
    };
    let root: HTMLDivElement | null = null;
    let reopened: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-three-quarter-sleeve-tee-digital-v1");
      expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Fitted Three-Quarter-Sleeve Tee");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Fitted Three-Quarter-Sleeve Tee · software defaults");
      const sleeveLength = root.querySelector<HTMLInputElement>('input[data-field="sleeveLength"]')!;
      expect(root.querySelector<HTMLElement>('label[data-dim-row="sleeveLength"]')!.textContent)
        .toContain("Sleeve length below modeled cap base");
      expect([sleeveLength.min, sleeveLength.max, sleeveLength.step, sleeveLength.value]).toEqual(["34", "44", "1", "38"]);
      expect(root.querySelector<HTMLInputElement>('input[data-option="capSleeveUnderarmTrimCm"]')).toBeNull();

      sleeveLength.value = "45";
      sleeveLength.dispatchEvent(new Event("input", { bubbles: true }));
      expect(sleeveLength.value).toBe("45");
      expect(root.querySelector<HTMLElement>('[data-input-error="sleeveLength"]')!.textContent).toContain("34–44 cm");
      sleeveLength.value = "40";
      sleeveLength.dispatchEvent(new Event("input", { bubbles: true }));
      expect(root.querySelector<HTMLElement>('[data-input-error="sleeveLength"]')!.textContent).toBe("");

      clickId(root, "view-pattern");
      const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: "fitted-three-quarter-sleeve-tee-digital-v1", entryRevision: "2026-10-24.1",
        recipeId: "fitted", recipeRevision: "fitted-three-quarter-sleeve-v1",
        configurationSnapshot: {
          targetStyle: "Fitted tee",
          measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 38, ease: 7 },
          options: { dartIntake: 4, bustApexHorizontal: 55, bustApexVertical: 28 },
        },
      });
      expect(saved.measurements.sleeveLength).toBe(40);

      root.remove();
      reopened = mount();
      expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="fitted-three-quarter-sleeve-tee-digital-v1"]')!
        .getAttribute("aria-pressed")).toBe("true");
      expect(reopened.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Fitted Three-Quarter-Sleeve Tee");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="sleeveLength"]')!.value).toBe("40");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(editedSvg);

      reachExportStage(reopened);
      clickId(reopened, "export-svg");
      clickId(reopened, "export-techpack");
      await vi.waitFor(() => expect(files.size).toBe(2), { timeout: 20_000 });
      const svg = [...files.entries()].find(([filename]) => filename.endsWith(".svg"))![1];
      const techPack = [...files.entries()].find(([filename]) => filename.endsWith("-techpack.pdf"))![1];
      const fittedRecipe = GARMENTS.find((candidate) => candidate.name === "fitted")!;
      const fittedNotches = notchesForRecipeOptions(fittedRecipe, saved.garmentOptions.fitted);
      const expectedPieces = blockPieces(fittedRecipe.draft(saved.measurements, saved.garmentOptions.fitted));
      expect(svg).toBe(exportSvg(expectedPieces, fittedRecipe.allowances, fittedNotches));
      expect(svg).toContain(">SLEEVE</text>");
      expect(techPack).toContain("Fitted Three-Quarter-Sleeve Tee - Pattern Piece Overview");
      expect(techPack).toContain("Sleeve length \\(cap-hem\\)");
      expect(techPack).toContain("Digital draft only; physical fit unvalidated. No elbow-to-wrist endpoint is guaranteed.");
    } finally {
      root?.remove();
      reopened?.remove();
      vi.unstubAllGlobals();
      delete window.electronAPI;
      localStorage.clear();
    }
  }, 20_000);

  it("freezes the F07 whole-run Tech Pack with its digital-only sleeve endpoint limit", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-f07-freeze-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-24T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-three-quarter-sleeve-tee-digital-v1");
      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("saved"),
        { timeout: 10_000 });
      reachExportStage(root);
      root.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;
      const freeze = root.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      await vi.waitFor(() => expect(freeze.disabled).toBe(false), { timeout: 10_000 });
      freeze.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain("Frozen"),
        { timeout: 20_000 });

      const manifest = workflow.snapshot.exportManifests[0]!;
      expect(manifest.artifacts.map((artifact) => artifact.artifactId)).toContain("whole-run-tech-pack-pdf");
      const frozenTechPack = await workflow.readFrozenArtifact(manifest.manifestId, "whole-run-tech-pack-pdf");
      expect(await frozenTechPack.artifact.bytes.text())
        .toContain("Digital draft only; physical fit unvalidated. No elbow-to-wrist endpoint is guaranteed.");
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 30_000);

  it("shows F06 sleeve context in guided capture and value history", async () => {
    localStorage.clear();
    const root = mount();
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-cap-sleeve-tee-digital-v1");
      clickId(root, "journey-guided");
      const fieldSelector = '[data-field-id="target.sleeve-cap-to-hem"]';
      await vi.waitFor(() => expect(root.querySelector(fieldSelector)).not.toBeNull());
      const field = root.querySelector<HTMLElement>(fieldSelector)!;
      expect(field.textContent).toContain("Sleeve length below modeled cap base");
      expect(field.textContent).toContain("F06 digital sleeve-length target from the modeled cap base to the hem");

      root.querySelector<HTMLButtonElement>('button[data-open-field-history="target.sleeve-cap-to-hem"]')!.click();
      expect(root.querySelector<HTMLDialogElement>("#field-history-dialog")!.textContent)
        .toContain("Sleeve length below modeled cap base — value source and history");

      const unknownField = document.createElement("button");
      unknownField.dataset.openFieldHistory = "target.unknown-field";
      unknownField.dataset.fieldHistoryRecipe = "fitted";
      unknownField.dataset.fieldHistoryKind = "measurement";
      unknownField.dataset.fieldHistoryKey = "unknownField";
      root.append(unknownField);
      unknownField.click();
      expect(root.querySelector<HTMLDialogElement>("#field-history-dialog")!.textContent)
        .toContain("This field is not defined for the selected recipe.");
      unknownField.remove();
    } finally {
      root.remove();
      localStorage.clear();
    }
  });

  it("shows N02 neckline context in guided capture and value history", async () => {
    localStorage.clear();
    const root = mount();
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-tank-high-neck-digital-v1");
      clickId(root, "journey-guided");
      const fieldSelector = '[data-field-id="style.tank-neck-drop"]';
      await vi.waitFor(() => expect(root.querySelector(fieldSelector)).not.toBeNull());
      const field = root.querySelector<HTMLElement>(fieldSelector)!;
      expect(field.textContent).toContain("Additional front neckline drop");
      expect(field.textContent).toContain("higher round front-neckline Tank profile relative to N01");
      expect(field.textContent).toContain("No qualified capture procedure or physical fit validation exists");
      expect(field.textContent).toContain("N02 software guardrail: 0–18 cm in 0.5 cm steps");

      root.querySelector<HTMLButtonElement>('button[data-open-field-history="style.tank-neck-drop"]')!.click();
      const history = root.querySelector<HTMLDialogElement>("#field-history-dialog")!.textContent!;
      expect(history).toContain("Additional front neckline drop — value source and history");
      expect(history).toContain("higher round front-neckline Tank profile relative to N01");
      expect(history).toContain("physical fit validation exists");
    } finally {
      root.remove();
      localStorage.clear();
    }
  });

  it("selects, renders, exports, saves, and reopens the F02 waist-darted Fitted Tee", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    const originalGetBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getBBox");
    const originalTextLength = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getComputedTextLength");
    Object.defineProperty(SVGElement.prototype, "getBBox", { configurable: true, value() {
      const text = this as SVGTextElement;
      return { x: 0, y: -0.2, width: (text.textContent?.length ?? 0) * 0.18, height: 0.25 };
    } });
    Object.defineProperty(SVGElement.prototype, "getComputedTextLength", { configurable: true, value() {
      return ((this as SVGTextElement).textContent?.length ?? 0) * 0.18;
    } });
    window.electronAPI = {
      saveFile: vi.fn(async (filename: string, content: string) => {
        files.set(filename, content);
        return { saved: true, filePath: filename };
      }),
    };
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    try {
      const root = mount();
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-waist-dart-tee-digital-v1");
      expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Fitted tee");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Waist-darted fitted Tee · software defaults");
      for (const [field, value] of Object.entries({
        waistDartWaistlineFromHps: "43", waistDartIntake: "2", waistDartLength: "10", waistDartPosition: "45",
      })) {
        expect(root.querySelector<HTMLInputElement>(`input[data-option="${field}"]`)!.value).toBe(value);
      }
      expect(root.querySelector<HTMLInputElement>('input[data-field="waistDartWaistlineFromHps"]')).toBeNull();

      clickId(root, "view-pattern");
      const initialSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(initialSvg).toContain('data-pattern-mark-name="waistDartUpperLeg"');
      expect(initialSvg).toContain('data-pattern-mark-name="waistDartLowerLeg"');
      expect(root.querySelector<HTMLElement>("#pattern-annotation-key")!.textContent).toContain("WAIST DART");
      clickId(root, "view-flat");
      const flatSvg = root.querySelector<SVGSVGElement>("[data-technical-flat-svg] svg")!.outerHTML;
      expect(flatSvg).toContain("pattern:fitted:mark:front:waistDartUpperLeg");
      expect(flatSvg).toContain("pattern:fitted:mark:front:waistDartLowerLeg");
      expect(flatSvg).toContain("WAIST DART");
      expect(root.querySelector("[data-technical-flat-issues]")).toBeNull();
      clickId(root, "view-pattern");

      const intake = root.querySelector<HTMLInputElement>('input[data-option="waistDartIntake"]')!;
      intake.value = "3";
      intake.dispatchEvent(new Event("input", { bubbles: true }));
      const editedSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(editedSvg).not.toBe(initialSvg);
      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: "fitted-waist-dart-tee-digital-v1", recipeRevision: "fitted-waist-dart-v1",
        configurationSnapshot: { targetStyle: "Fitted tee" },
      });
      expect(saved.garmentOptions.fitted).toMatchObject({ waistDartWaistlineFromHps: 43, waistDartIntake: 3,
        waistDartLength: 10, waistDartPosition: 45 });

      reachExportStage(root);
      root.querySelector<HTMLButtonElement>("#export-svg")!.click();
      root.querySelector<HTMLButtonElement>("#export-dxf")!.click();
      root.querySelector<HTMLButtonElement>("#export-pdf")!.click();
      root.querySelector<HTMLButtonElement>("#export-a0")!.click();
      root.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(files.size).toBe(5));
      const waitForPackageExport = async (filename: string, failurePrefix: string): Promise<void> => {
        await vi.waitFor(() => {
          const failed = root.querySelector<HTMLElement>("#persist-status")!.textContent!.includes(failurePrefix);
          expect(files.has(filename) || failed).toBe(true);
        }, { timeout: 30_000 });
        expect(files.has(filename), root.querySelector<HTMLElement>("#persist-status")!.textContent).toBe(true);
      };
      root.querySelector<HTMLButtonElement>("#export-cad-dxf")!.click();
      await waitForPackageExport("fitted-M-cad-exchange.dxf", "CAD exchange export failed");
      root.querySelector<HTMLButtonElement>("#export-dxf-source-package")!.click();
      await waitForPackageExport("fitted-M-cad-exchange-source.json", "Source package export failed");
      expect([...files.keys()].sort()).toEqual(["fitted-M-A0.pdf", "fitted-M-cad-exchange-source.json",
        "fitted-M-cad-exchange.dxf", "fitted-M.dxf", "fitted-M.pdf", "fitted-M.svg", "fitted-techpack.pdf"]);
      const svg = [...files.entries()].find(([name]) => name.endsWith(".svg"))![1];
      const dxf = [...files.entries()].find(([name]) => name.endsWith(".dxf") && !name.endsWith("-cad-exchange.dxf"))![1];
      const pdf = [...files.entries()].find(([name]) => name.endsWith(".pdf") && !name.endsWith("-techpack.pdf") && !name.endsWith("-A0.pdf"))![1];
      const a0 = [...files.entries()].find(([name]) => name.endsWith("-A0.pdf"))![1];
      const techPack = [...files.entries()].find(([name]) => name.endsWith("-techpack.pdf"))![1];
      const cadSource = [...files.entries()].find(([name]) => name.endsWith("-cad-exchange-source.json"))![1];
      const cadDxf = [...files.entries()].find(([name]) => name.endsWith("-cad-exchange.dxf"))![1];
      const cadPackage = JSON.parse(cadSource) as {
        dxf: string;
        manifest: { options: Record<string, number>; patternMarks: readonly { name: string }[] };
      };
      const fittedRecipe = GARMENTS.find((candidate) => candidate.name === "fitted")!;
      const fittedNotches = notchesForRecipeOptions(fittedRecipe, saved.garmentOptions.fitted);
      const expectedPieces = blockPieces(fittedRecipe.draft(saved.measurements, saved.garmentOptions.fitted));
      expect(svg).toBe(exportSvg(expectedPieces, fittedRecipe.allowances, fittedNotches));
      expect(dxf).toBe(exportDxf(expectedPieces, fittedRecipe.allowances));
      expect(pdf).toBe(exportPrintPdf(expectedPieces, fittedRecipe.allowances, undefined, 1, fittedNotches));
      expect(a0).toBe(exportA0Pdf(expectedPieces, fittedRecipe.allowances, fittedNotches, undefined,
        fittedRecipe.a0Overflow === true));
      expect(svg).toContain('data-pattern-mark-name="waistDartUpperLeg"');
      expect(dxf).toContain("MARK_PLACEMENTLINE");
      expect(pdf.startsWith("%PDF-")).toBe(true);
      expect(a0.startsWith("%PDF-")).toBe(true);
      expect(techPack).toContain("Sew the marked front waist dart by matching both legs to the apex");
      expect(cadPackage.manifest.options).toMatchObject({
        waistDartWaistlineFromHps: 43, waistDartIntake: 3, waistDartLength: 10, waistDartPosition: 45,
      });
      expect(cadPackage.manifest.patternMarks.map((mark) => mark.name)).toContain("waistDartUpperLeg");
      expect(cadPackage.manifest.patternMarks.map((mark) => mark.name)).toContain("waistDartLowerLeg");
      expect(cadDxf).toBe(cadPackage.dxf);

      const reopened = mount();
      expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="fitted-waist-dart-tee-digital-v1"]')
        ?.getAttribute("aria-pressed")).toBe("true");
      expect(reopened.querySelector<HTMLInputElement>('input[data-option="waistDartIntake"]')?.value).toBe("3");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(editedSvg);
      root.remove();
      reopened.remove();
    } finally {
      delete window.electronAPI;
      localStorage.clear();
      if (originalGetBBox) Object.defineProperty(SVGElement.prototype, "getBBox", originalGetBBox);
      else delete (SVGElement.prototype as unknown as { getBBox?: unknown }).getBBox;
      if (originalTextLength) Object.defineProperty(SVGElement.prototype, "getComputedTextLength", originalTextLength);
      else delete (SVGElement.prototype as unknown as { getComputedTextLength?: unknown }).getComputedTextLength;
    }
  }, 75_000);

  it("delivers the F03 princess-seam Tee through editing, save/reopen, flats, nests, and exports", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    const originalGetBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getBBox");
    const originalTextLength = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getComputedTextLength");
    Object.defineProperty(SVGElement.prototype, "getBBox", { configurable: true, value() {
      const text = this as SVGTextElement;
      return { x: 0, y: -0.2, width: (text.textContent?.length ?? 0) * 0.18, height: 0.25 };
    } });
    Object.defineProperty(SVGElement.prototype, "getComputedTextLength", { configurable: true, value() {
      return ((this as SVGTextElement).textContent?.length ?? 0) * 0.18;
    } });
    window.electronAPI = {
      saveFile: vi.fn(async (filename: string, content: string) => {
        files.set(filename, content);
        return { saved: true, filePath: filename };
      }),
    };
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    let root: HTMLElement | null = null;
    let reopened: HTMLElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-princess-tee-digital-v1");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Princess-seam fitted Tee · software defaults");
      expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Princess-seam fitted Tee");
      expect(root.querySelector<HTMLElement>("#g03-route-title")!.textContent)
        .toContain("Review Princess-seam fitted Tee measurements");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("B1 technical review pending; physical validation not performed");
      for (const [option, value] of Object.entries({ princessSeamShaping: "2", princessApexHorizontal: "55",
        princessApexVertical: "28", princessShoulderOrigin: "60" })) {
        expect(root.querySelector<HTMLInputElement>(`input[data-option="${option}"]`)?.value).toBe(value);
      }
      expect(root.querySelector<HTMLInputElement>('input[data-option="dartIntake"]')).toBeNull();

      clickId(root!, "view-edit");
      await vi.waitFor(() => expect(root!.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
      const editorRole = root!.querySelector<HTMLSelectElement>("#editor-role")!;
      expect([...editorRole.options].map((option) => option.value)).toEqual(["front", "frontSide", "back", "sleeve"]);
      const centerEditor = root!.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      editorRole.value = "frontSide";
      editorRole.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root!.querySelector<HTMLSelectElement>("#editor-role")!.value).toBe("frontSide");
      const sideEditor = root!.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(sideEditor).not.toBe(centerEditor);

      clickId(root!, "view-pattern");
      const defaultPattern = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      const patternKey = root.querySelector<HTMLElement>("#pattern-annotation-key")!.textContent!.toLowerCase();
      expect(patternKey).toContain("fitted front center");
      expect(patternKey).toContain("fitted side front (cut 2 mirrored)");
      expect(root.querySelectorAll("#canvas-host svg path").length).toBeGreaterThan(4);
      clickId(root, "view-flat");
      const flatPattern = root.querySelector<SVGSVGElement>("[data-technical-flat-svg] svg")!.outerHTML;
      expect(flatPattern).toContain("Princess-seam fitted Tee · front technical flat");
      expect(flatPattern).toContain("frontSide:outline:approved-view-pair");
      expect(root.querySelector("[data-technical-flat-issues]")).toBeNull();
      clickId(root, "view-pattern");

      const shaping = root.querySelector<HTMLInputElement>('input[data-option="princessSeamShaping"]')!;
      shaping.value = "3";
      shaping.dispatchEvent(new Event("input", { bubbles: true }));
      const editedPattern = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(editedPattern).not.toBe(defaultPattern);
      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: "fitted-princess-tee-digital-v1", entryRevision: "2026-10-23.1",
        recipeId: "fitted", recipeRevision: "fitted-princess-seam-v1",
        configurationSnapshot: { targetStyle: "Fitted tee", options: { princessSeamShaping: 2,
          princessApexHorizontal: 55, princessApexVertical: 28, princessShoulderOrigin: 60 } },
      });
      expect(saved.garmentOptions.fitted.princessSeamShaping).toBe(3);

      reopened = mount();
      expect(reopened.querySelector<HTMLButtonElement>('[data-starter-entry-id="fitted-princess-tee-digital-v1"]')
        ?.getAttribute("aria-pressed")).toBe("true");
      expect(reopened.querySelector<HTMLInputElement>('input[data-option="princessSeamShaping"]')?.value).toBe("3");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(editedPattern);
      clickId(reopened, "view-fabric");
      const singleNest = reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML.toLowerCase();
      expect(singleNest).toContain("fitted side front (cut 2 mirrored) (1 of 2)");
      expect(singleNest).toContain("fitted side front (cut 2 mirrored) (2 of 2)");
      clickId(reopened, "nest-marker");
      const markerNest = reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML.toLowerCase();
      expect(markerNest).toContain("xs fitted side front (cut 2 mirrored) (1 of 2)");
      expect(markerNest).toContain("xl fitted side front (cut 2 mirrored) (2 of 2)");

      reachExportStage(reopened);
      const exportIds = ["export-svg", "export-dxf", "export-pdf", "export-a0", "export-techpack",
        "export-cad-dxf", "export-dxf-source-package"];
      expect(exportIds.map((id) => [id, reopened!.querySelector<HTMLButtonElement>(`#${id}`)!.disabled]))
        .toEqual(exportIds.map((id) => [id, false]));
      for (const id of exportIds.slice(0, 5)) clickId(reopened, id);
      await vi.waitFor(() => expect(files.size).toBe(5), { timeout: 10_000 });
      const waitForPackageExport = async (filename: string, failurePrefix: string): Promise<void> => {
        await vi.waitFor(() => {
          const failed = reopened!.querySelector<HTMLElement>("#persist-status")!.textContent!.includes(failurePrefix);
          expect(files.has(filename) || failed).toBe(true);
        }, { timeout: 30_000 });
        expect(files.has(filename), reopened!.querySelector<HTMLElement>("#persist-status")!.textContent).toBe(true);
      };
      clickId(reopened, "export-cad-dxf");
      await waitForPackageExport("fitted-M-cad-exchange.dxf", "CAD exchange export failed");
      clickId(reopened, "export-dxf-source-package");
      await waitForPackageExport("fitted-M-cad-exchange-source.json", "Source package export failed");
      expect([...files.keys()].sort()).toEqual(["fitted-M-A0.pdf", "fitted-M-cad-exchange-source.json",
        "fitted-M-cad-exchange.dxf", "fitted-M.dxf", "fitted-M.pdf", "fitted-M.svg", "fitted-techpack.pdf"]);
      const svg = [...files.entries()].find(([name]) => name.endsWith(".svg"))![1];
      const dxf = [...files.entries()].find(([name]) => name.endsWith(".dxf") && !name.endsWith("-cad-exchange.dxf"))![1];
      const pdf = [...files.entries()].find(([name]) => name.endsWith(".pdf") && !name.endsWith("-techpack.pdf") && !name.endsWith("-A0.pdf"))![1];
      const a0 = [...files.entries()].find(([name]) => name.endsWith("-A0.pdf"))![1];
      const techPack = [...files.entries()].find(([name]) => name.endsWith("-techpack.pdf"))![1];
      const cadSource = [...files.entries()].find(([name]) => name.endsWith("-cad-exchange-source.json"))![1];
      const cadDxf = [...files.entries()].find(([name]) => name.endsWith("-cad-exchange.dxf"))![1];
      const fittedRecipe = GARMENTS.find((candidate) => candidate.name === "fitted")!;
      const fittedNotches = notchesForRecipeOptions(fittedRecipe, saved.garmentOptions.fitted);
      const expectedPieces = blockPieces(fittedRecipe.draft(saved.measurements, saved.garmentOptions.fitted));
      expect(svg).toBe(exportSvg(expectedPieces, fittedRecipe.allowances, fittedNotches));
      expect(dxf).toBe(exportDxf(expectedPieces, fittedRecipe.allowances));
      expect(pdf).toBe(exportPrintPdf(expectedPieces, fittedRecipe.allowances, undefined, 1, fittedNotches));
      expect(a0).toBe(exportA0Pdf(expectedPieces, fittedRecipe.allowances, fittedNotches, undefined,
        fittedRecipe.a0Overflow === true));
      expect(svg.toLowerCase()).toContain("fitted front center");
      expect(svg.toLowerCase()).toContain("fitted side front (cut 2 mirrored)");
      expect(pdf.startsWith("%PDF-")).toBe(true);
      expect(a0.startsWith("%PDF-")).toBe(true);
      expect(techPack).toContain("Princess-seam fitted Tee");
      expect(techPack).toContain("2 side-front pieces as a mirrored pair");
      expect(techPack).toContain("physical fit, comfort, wear, and production behavior are unvalidated");
      const cadPackage = JSON.parse(cadSource) as { dxf: string; manifest: {
        options: Record<string, number>; pieces: readonly { role: string; edges: readonly string[] }[];
      } };
      expect(cadPackage.manifest.options).toMatchObject({ princessSeamShaping: 3,
        princessApexHorizontal: 55, princessApexVertical: 28, princessShoulderOrigin: 60 });
      expect(cadPackage.manifest.pieces.find((piece) => piece.role === "front")?.edges).toContain("princessUpper");
      expect(cadDxf).toBe(cadPackage.dxf);
    } finally {
      delete window.electronAPI;
      root?.remove();
      reopened?.remove();
      localStorage.clear();
      if (originalGetBBox) Object.defineProperty(SVGElement.prototype, "getBBox", originalGetBBox);
      else delete (SVGElement.prototype as unknown as { getBBox?: unknown }).getBBox;
      if (originalTextLength) Object.defineProperty(SVGElement.prototype, "getComputedTextLength", originalTextLength);
      else delete (SVGElement.prototype as unknown as { getComputedTextLength?: unknown }).getComputedTextLength;
    }
  }, 75_000);

  it("freezes the F04 selected-size V-band while withholding graded-band and physical-fit claims", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const exportedFiles = new Map<string, string>();
    window.electronAPI = {
      saveFile: vi.fn(async (filename: string, content: string) => {
        exportedFiles.set(filename, content);
        return { saved: true, filePath: filename };
      }),
    };
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-fitted-vneck-freeze-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-23T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    let currentRoot = root;
    let reopenedRoot: HTMLDivElement | null = null;
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-vneck-tee-digital-v1");
      expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Fitted V-neck Tee");
      expect(root.querySelector<HTMLElement>("[data-export-scope='tee-neckband']")!.hidden).toBe(false);
      expect(root.querySelector<HTMLElement>("[data-export-format='export-tee-selected-techpack']")!.hidden).toBe(false);
      expect(root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.textContent).toBe("Fitted V-band SVG");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("B1 technical review pending; physical validation not performed");

      const vDrop = root.querySelector<HTMLInputElement>('input[data-option="teeVNeckDropCm"]')!;
      vDrop.value = "6";
      vDrop.dispatchEvent(new Event("input", { bubbles: true }));
      const bandLength = root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!;
      const bandWidth = root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]')!;
      bandLength.value = "84";
      bandLength.dispatchEvent(new Event("input", { bubbles: true }));
      bandWidth.value = "2.4";
      bandWidth.dispatchEvent(new Event("input", { bubbles: true }));
      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("saved"),
        { timeout: 10_000 });
      expect(workflow.snapshot.activeStyle.design.garmentOptions.fitted).toMatchObject({
        teeVNeckDropCm: 6,
        teeNeckbandLengthPercent: 84,
        teeNeckbandFinishedWidthCm: 2.4,
        dartIntake: 4,
      });

      root.remove();
      reopenedRoot = document.createElement("div");
      document.body.append(reopenedRoot);
      mountApp(reopenedRoot, { projectWorkflow: workflow });
      currentRoot = reopenedRoot;
      expect(currentRoot.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Fitted V-neck Tee");
      expect(currentRoot.querySelector<HTMLInputElement>('input[data-option="teeVNeckDropCm"]')!.value).toBe("6");
      expect(currentRoot.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!.value).toBe("84");
      expect(currentRoot.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]')!.value).toBe("2.4");

      reachExportStage(currentRoot);
      clickId(currentRoot, "export-tee-selected-techpack");
      await vi.waitFor(() => expect(exportedFiles.has("fitted-M-selected-techpack.pdf")).toBe(true), { timeout: 20_000 });
      const selectedPackExport = exportedFiles.get("fitted-M-selected-techpack.pdf")!;
      expect(selectedPackExport).toContain("Provisional digital V-band construction");
      expect(selectedPackExport).toContain("1 strip");
      expect(selectedPackExport).not.toContain("1 strip; see selected-size V-band SVG");
      expect(exportedFiles.get("fitted-M-selected-techpack.pdf")).toContain("Sew the bust darts; press them toward the hem.");
      const manager = currentRoot.querySelector<HTMLDetailsElement>(".project-manager-details")!;
      manager.open = true;
      const freeze = currentRoot.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      await vi.waitFor(() => expect(freeze.disabled).toBe(false), { timeout: 10_000 });
      freeze.click();
      await vi.waitFor(() => expect(currentRoot.querySelector("#project-manager-status")?.textContent).toContain("Frozen"),
        { timeout: 20_000 });

      expect(workflow.snapshot.exportManifests).toHaveLength(1);
      const manifest = workflow.snapshot.exportManifests[0]!;
      expect(manifest.schemaVersion).toBe(4);
      expect(manifest.artifacts.map((artifact) => artifact.artifactId)).toContain("selected-size-vneck-band-svg");
      expect(manifest.artifacts.map((artifact) => artifact.artifactId)).toContain("selected-size-vneck-band-tech-pack-pdf");
      const frozenBand = await workflow.readFrozenArtifact(manifest.manifestId, "selected-size-vneck-band-svg");
      const frozenVBandTechPack = await workflow.readFrozenArtifact(manifest.manifestId, "selected-size-vneck-band-tech-pack-pdf");
      const frozenWholeRunTechPack = await workflow.readFrozenArtifact(manifest.manifestId, "whole-run-tech-pack-pdf");
      const bandSvg = await frozenBand.artifact.bytes.text();
      expect(bandSvg).toContain("Fitted Tee V-neck band provisional cutting template");
      expect(bandSvg).toContain('data-front-v-drop-cm="14"');
      expect(bandSvg).toContain('data-v-forming-join="start"');
      expect(bandSvg).toContain("physical fit/material behavior unvalidated");
      const selectedText = await frozenVBandTechPack.artifact.bytes.text();
      expect(selectedText).toContain("Fitted V-neck Tee - M - Pattern Piece Overview");
      expect(selectedText).toContain("Sew the bust darts; press them toward the hem.");
      expect(selectedText).toContain("Measured selected-size body neckline");
      expect(selectedText).toContain("1 strip");
      expect(selectedText).not.toContain("1 strip; see selected-size V-band SVG");

      expect(selectedText).toContain("Finished width 2.4 cm");
      const wholeRunText = await frozenWholeRunTechPack.artifact.bytes.text();
      expect(wholeRunText).toContain("V-band output is available only in the selected-size V-band Tech Pack;");
      expect(wholeRunText).toContain("graded-size V-band instructions or pattern output.");
      expect(wholeRunText).not.toContain("V-band settings:");
    } finally {
      workflow.close();
      root.remove();
      reopenedRoot?.remove();
      vi.unstubAllGlobals();
      delete window.electronAPI;
      localStorage.clear();
    }
  }, 30_000);

  it("reports Fitted Scoop neckband geometry failures without enabling exports", () => {
    localStorage.clear();
    const generateBand = vi.spyOn(teeDrafting, "fittedScoopNeckbandTemplateSvg")
      .mockImplementation(() => { throw new Error("synthetic Fitted Scoop geometry failure"); });
    const root = mount();
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-scoop-tee-digital-v1");
      reachExportStage(root);
      expect(generateBand).toHaveBeenCalled();
      expect(root.querySelector<HTMLElement>("#tee-neckband-v-limitation")!.textContent)
        .toContain("synthetic Fitted Scoop geometry failure");
      expect(root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!.disabled).toBe(true);

      generateBand.mockImplementation(() => { throw "synthetic non-Error geometry failure"; });
      const scoopDrop = root.querySelector<HTMLInputElement>('input[data-option="teeScoopNeckDropCm"]')!;
      scoopDrop.value = "6";
      scoopDrop.dispatchEvent(new Event("input", { bubbles: true }));
      reachExportStage(root);
      expect(root.querySelector<HTMLElement>("#tee-neckband-v-limitation")!.textContent)
        .toContain("The selected Fitted Scoop neckband geometry could not be generated.");
      expect(root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(true);
    } finally {
      generateBand.mockRestore();
      root.remove();
      localStorage.clear();
    }
  });

  it("selects, saves, reopens and exports F05 Fitted Scoop outputs at one size", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const exportedFiles = new Map<string, string>();
    window.electronAPI = {
      saveFile: vi.fn(async (filename: string, content: string) => {
        exportedFiles.set(filename, content);
        return { saved: true, filePath: filename };
      }),
    };
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: "app-fitted-scoop-save-reopen",
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-23T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    let reopenedRoot: HTMLDivElement | null = null;
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-scoop-tee-digital-v1");

      expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Fitted Scoop-neck Tee");
      expect(root.querySelector<HTMLElement>("[data-export-scope='tee-neckband']")!.hidden).toBe(false);
      expect(root.querySelector<HTMLElement>("[data-export-format='export-tee-selected-techpack']")!.hidden).toBe(false);
      expect(root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.textContent).toBe("Fitted Scoop neckband SVG");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Fitted Scoop-neck Tee · software defaults");
      expect(root.querySelector<HTMLElement>("#tee-neckband-v-limitation")!.textContent)
        .toContain("no graded-size template is supplied");

      const scoopDrop = root.querySelector<HTMLInputElement>('input[data-option="teeScoopNeckDropCm"]')!;
      expect(scoopDrop.value).toBe("5");
      scoopDrop.value = "7.5";
      scoopDrop.dispatchEvent(new Event("input", { bubbles: true }));
      const bandLength = root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!;
      const bandWidth = root.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]')!;
      bandLength.value = "84";
      bandLength.dispatchEvent(new Event("input", { bubbles: true }));
      bandWidth.value = "2.4";
      bandWidth.dispatchEvent(new Event("input", { bubbles: true }));
      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("saved"),
        { timeout: 10_000 });
      expect(workflow.snapshot.activeStyle.design.garmentOptions.fitted).toMatchObject({
        teeScoopNeckDropCm: 7.5,
        teeNeckbandLengthPercent: 84,
        teeNeckbandFinishedWidthCm: 2.4,
        dartIntake: 4,
      });

      root.remove();
      reopenedRoot = document.createElement("div");
      document.body.append(reopenedRoot);
      mountApp(reopenedRoot, { projectWorkflow: workflow });
      expect(reopenedRoot.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Fitted Scoop-neck Tee");
      expect(reopenedRoot.querySelector<HTMLInputElement>('input[data-option="teeScoopNeckDropCm"]')!.value).toBe("7.5");
      expect(reopenedRoot.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!.value).toBe("84");
      expect(reopenedRoot.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]')!.value).toBe("2.4");
      expect(reopenedRoot.querySelector<HTMLButtonElement>('[data-starter-entry-id="fitted-scoop-tee-digital-v1"]')!.getAttribute("aria-pressed"))
        .toBe("true");

      reachExportStage(reopenedRoot);
      clickId(reopenedRoot, "export-tee-neckband");
      await vi.waitFor(() => expect(exportedFiles.has("fitted-M-scoop-neckband.svg")).toBe(true), { timeout: 20_000 });
      const bandSvg = exportedFiles.get("fitted-M-scoop-neckband.svg")!;
      expect(bandSvg).toContain('data-pattern-family="fitted-scoop-tee"');
      expect(bandSvg).toContain("Fitted Scoop-neck Tee neckband provisional cutting template");
      expect(bandSvg).toContain('data-calibration-length-cm="10"');
      expect(bandSvg).toContain("fit/recovery not validated");

      clickId(reopenedRoot, "export-tee-selected-techpack");
      await vi.waitFor(() => expect(exportedFiles.has("fitted-M-selected-techpack.pdf")).toBe(true), { timeout: 20_000 });
      const selectedPack = exportedFiles.get("fitted-M-selected-techpack.pdf")!;
      expect(selectedPack).toContain("Fitted Scoop-neck Tee - M - Pattern Piece Overview");
      expect(selectedPack).toContain("Provisional digital Scoop neckband construction");
      expect(selectedPack).toContain("Measured selected-size body neckline");
      expect(selectedPack).toContain("1 strip");
      expect(selectedPack).toContain("no graded-size band output is supplied");
      expect(selectedPack).toContain("Sew the bust darts; press them toward the hem.");

      const reopenedBandLength = reopenedRoot.querySelector<HTMLInputElement>('[data-tee-neckband-option="teeNeckbandLengthPercent"]')!;
      reopenedBandLength.value = "74";
      reopenedBandLength.dispatchEvent(new Event("input", { bubbles: true }));
      expect(reopenedBandLength.value).toBe("74");
      expect(reopenedRoot.querySelector<HTMLElement>("#tee-neckband-control-error")!.textContent)
        .toContain("75–90%");
      expect(reopenedRoot.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(true);
      expect(reopenedRoot.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!.disabled).toBe(true);
    } finally {
      workflow.close();
      root.remove();
      reopenedRoot?.remove();
      vi.unstubAllGlobals();
      delete window.electronAPI;
      localStorage.clear();
    }
  }, 30_000);

  it("uses approved synthetic digital grade-plan options in a selected-size Tee Tech Pack", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const now = "2026-10-23T13:00:00.000Z";
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-fitted-scoop-grade-plan-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => now,
    });
    const setupRoot = document.createElement("div");
    document.body.append(setupRoot);
    let outputRoot: HTMLDivElement | null = null;
    try {
      mountApp(setupRoot, { projectWorkflow: workflow });
      clickIfPresent(setupRoot, "welcome-start");
      const seededDesign = workflow.snapshot.activeStyle.design;
      const sessionStart = createMeasurementCaptureSession(
        webcrypto.randomUUID(), "tee", now, workflow.snapshot.activeStyle.id,
      );
      let session = sessionStart;
      for (const [index, definition] of getCaptureFieldDefinitions("tee").entries()) {
        session = addCaptureReadingForField(session, definition.id, {
          id: webcrypto.randomUUID(),
          rawValue: String(definition.defaultValue),
          enteredUnit: definition.unit,
          provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
          evidenceStatus: "UNCONFIRMED",
          sourceLabel: "Synthetic digital grade-plan fixture; no physical grading or fit assessment.",
          captureMethod: null,
          capturedAt: null,
          measurer: null,
        }, new Date(Date.parse(now) + index + 1).toISOString());
      }
      await workflow.loadMeasurementCapture("tee");
      await workflow.saveMeasurementCapture(session, []);
      const capturedDesign = materializeCustomSizeDesign(seededDesign, session);
      await workflow.createCustomSizeStyle("Synthetic Tee digital plan", capturedDesign);

      const style = workflow.snapshot.activeStyle;
      const options: GarmentOptions = capturedDesign.garmentOptions.tee ?? {};
      const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
      const sourceInputs = {
        measurements: Object.fromEntries(recipe.fields.map((field) => [field, capturedDesign.measurements[field]])),
        options: Object.fromEntries((recipe.options ?? []).flatMap((option) => {
          const value = options[option.id];
          return value === undefined ? [] : [[option.id, value]];
        })),
      };
      const sourceBlock = recipe.draft(capturedDesign.measurements, options);
      const fingerprint = await editEngine.semanticEditSourceFingerprint(
        recipe.name, sourceBlock, webcrypto as unknown as Crypto, sourceInputs,
      );
      await workflow.saveActiveDesign({
        ...style.design,
        semanticEdits: semanticEditEngine.emptySemanticEditDocument(recipe.name, fingerprint, sourceInputs),
      });
      const capture = await workflow.loadMeasurementCapture("tee");
      expect(capture).not.toBeNull();
      const contextResult = await gradePlanContext.createGradePlanContext(
        workflow.snapshot.project.id,
        workflow.snapshot.activeStyle,
        capture!,
        webcrypto as unknown as Crypto,
      );
      expect(contextResult.ok).toBe(true);
      if (!contextResult.ok) throw new Error(contextResult.errors.join(" "));

      const at = (offset: number): string => new Date(Date.parse(now) + 60_000 + offset).toISOString();
      const created = gradePlan.createGradePlanDraft(contextResult.value.binding, contextResult.value.targets, at(0));
      expect(created.ok).toBe(true);
      if (!created.ok) throw new Error(created.errors.join(" "));
      let plan = await workflow.saveGradePlan(created.value);
      const configured = gradePlan.configureGradePlan(created.value, {
        basis: { kind: "user-authored-digital-rule", decision: "Synthetic integration fixture only.",
          digitalRange: "S and M; no physical grading claim." },
        declaredRange: "S and M only; synthetic digital verification.",
        baseSizeLabel: "M",
        sizes: [{ label: "S", position: -1 }, { label: "M", position: 0 }],
        exceptions: [],
      }, at(1));
      expect(configured.ok).toBe(true);
      if (!configured.ok) throw new Error(configured.errors.join(" "));
      plan = await workflow.saveGradePlan(configured.value);
      const completedDraft = gradePlan.updateGradePlanDraft(plan, {
        basis: plan.basis,
        declaredRange: plan.declaredRange,
        baseSizeLabel: plan.baseSizeLabel,
        sizes: plan.sizes,
        targets: plan.targets.map((target) => ({
          ...target,
          deltas: target.deltas.map((delta) => ({
            ...delta,
            deltaFromBase: delta.sizeLabel === "S" ? 0 : delta.deltaFromBase,
          })),
        })),
        exceptions: plan.exceptions,
      }, at(2));
      expect(completedDraft.ok).toBe(true);
      if (!completedDraft.ok) throw new Error(completedDraft.errors.join(" "));
      plan = await workflow.saveGradePlan(completedDraft.value);
      const targetIds = plan.targets.map((target) => target.targetId);
      const reviewed = gradePlan.reviewGradePlan(plan, targetIds, contextResult.value.binding, at(100));
      expect(reviewed.ok).toBe(true);
      if (!reviewed.ok) throw new Error(reviewed.errors.join(" "));
      plan = await workflow.saveGradePlan(reviewed.value);
      const approved = gradePlan.approveGradePlan(plan, targetIds, contextResult.value.binding, at(101));
      expect(approved.ok).toBe(true);
      if (!approved.ok) throw new Error(approved.errors.join(" "));
      await workflow.saveGradePlan(approved.value);

      setupRoot.remove();
      outputRoot = document.createElement("div");
      document.body.append(outputRoot);
      mountApp(outputRoot, { projectWorkflow: workflow });
      await vi.waitFor(() => expect(outputRoot!.querySelector(".grade-plan-status")?.textContent)
        .toBe("Approved grade-plan record"), { timeout: 20_000 });
      reachExportStage(outputRoot);
      const exportedTechPacks = new Map<string, string>();
      const saveTechPack = vi.fn(async (filename: string, content: string) => {
        exportedTechPacks.set(filename, content);
        return { saved: true, filePath: filename };
      });
      window.electronAPI = {
        saveFile: saveTechPack,
      };
      const exportSize = outputRoot.querySelector<HTMLSelectElement>("#export-size")!;
      exportSize.value = "S";
      exportSize.dispatchEvent(new Event("change", { bubbles: true }));
      const selectedTechPack = outputRoot.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!;
      expect(selectedTechPack.disabled).toBe(false);
      selectedTechPack.click();
      await vi.waitFor(() => expect(exportedTechPacks.has("tee-S-selected-techpack.pdf")).toBe(true));
      expect(exportedTechPacks.get("tee-S-selected-techpack.pdf")).toContain("Attach the neckband");
    } finally {
      workflow.close();
      setupRoot.remove();
      outputRoot?.remove();
      vi.unstubAllGlobals();
      delete window.electronAPI;
      localStorage.clear();
    }
  }, 60_000);

  it("uses the F03 name in guided measurement capture", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const root = mount();
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-fitted-princess-tee-digital-v1");
      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#g03-measurement-capture-title")
        ?.textContent).toBe("Princess-seam fitted Tee guided measurements and targets"));
    } finally {
      root.remove();
      localStorage.clear();
    }
  });

  it("keeps raw Fitted inputs and warns when the dart mouth crosses the underarm", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-fitted-tee-digital-v1");
    const edit = (selector: string, value: string): HTMLInputElement => {
      const input = root.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return input;
    };
    expect(edit('input[data-field="length"]', "59").value).toBe("59");
    expect(edit('input[data-field="armholeDepth"]', "40").value).toBe("40");
    expect(edit('input[data-option="dartIntake"]', "8").value).toBe("8");
    expect(edit('input[data-option="bustApexVertical"]', "20").value).toBe("20");
    expect(root.querySelector<HTMLElement>("#guidance-host")!.textContent)
      .toContain("Move the apex toward the hem or reduce dart intake");
    root.remove(); localStorage.clear();
  });

  it("keeps F02 controls and marks unavailable on a manually selected Fitted style", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    const style = root.querySelector<HTMLSelectElement>("#style-target")!;
    style.value = "Fitted tee";
    style.dispatchEvent(new Event("change", { bubbles: true }));

    expect(root.querySelector<HTMLInputElement>('input[data-option="waistDartIntake"]')).toBeNull();
    clickId(root, "view-pattern");
    const svg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
    expect(svg).not.toContain('data-pattern-mark-name="waistDartUpperLeg"');
    expect(svg).not.toContain('data-pattern-mark-name="waistDartLowerLeg"');
    root.remove();
    localStorage.clear();
  });

  it("ignores invalid or no-op construction choices and blocks topology changes with semantic edits", async () => {
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    localStorage.clear();
    const root = mount();
    const initialConstruction = root.querySelector<HTMLSelectElement>("#tee-construction")!;
    initialConstruction.dispatchEvent(new Event("change", { bubbles: true }));
    expect(initialConstruction.value).toBe("set-in");

    const unsupported = new Option("Unsupported", "unsupported");
    initialConstruction.add(unsupported);
    initialConstruction.value = "unsupported";
    initialConstruction.dispatchEvent(new Event("change", { bubbles: true }));
    expect(initialConstruction.value).toBe("unsupported");
    unsupported.remove();
    initialConstruction.value = "set-in";
    initialConstruction.dispatchEvent(new Event("change", { bubbles: true }));

    clickId(root, "view-edit");
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const before = [...root.querySelectorAll<HTMLInputElement>('input[data-editor-coordinate][data-editor-axis="x"]')]
      .find((input) => input.dataset.editorHandleId?.includes("/control/"))!;
    before.value = String(Number(before.value) + 0.05);
    before.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const patternBeforeRejectedSwitch = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;

    const construction = root.querySelector<HTMLSelectElement>("#tee-construction")!;
    expect(construction.value).toBe("set-in");
    construction.value = "raglan";
    construction.dispatchEvent(new Event("change", { bubbles: true }));

    expect(root.querySelector<HTMLSelectElement>("#tee-construction")!.value).toBe("set-in");
    expect(root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(patternBeforeRejectedSwitch);
    expect(root.textContent).toContain("Clear pattern edits before changing Tee construction");
  });

  it("clears stale starter provenance on a manual construction change and remembers Raglan across garment navigation", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-classic-digital-v1");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.hidden).toBe(false);

    const construction = root.querySelector<HTMLSelectElement>("#tee-construction")!;
    construction.value = "raglan";
    construction.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.hidden).toBe(true);

    clickId(root, "garment-woven-shirt");
    expect(root.querySelector<HTMLElement>("#tee-construction-controls")!.hidden).toBe(true);
    clickId(root, "garment-tee");
    expect(root.querySelector<HTMLSelectElement>("#tee-construction")!.value).toBe("raglan");
    expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Raglan Tee");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.hidden).toBe(true);

    root.remove();
    localStorage.clear();
  });

  it("exports the selected Raglan pieces, measured neckband joins, and matching Tech Pack with distinct names", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    const saveFile = vi.fn(async (filename: string, content: string) => {
      files.set(filename, content);
      return { saved: true, filePath: filename };
    });
    window.electronAPI = { saveFile };
    let root: HTMLElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      clickId(root, "starter-tee-raglan-digital-v1");
      reachExportStage(root);
      clickId(root, "export-svg");
      clickId(root, "export-dxf");
      clickId(root, "export-tee-neckband");
      clickId(root, "export-tee-selected-techpack");
      await vi.waitFor(() => expect(files.size).toBe(4), { timeout: 10_000 });

      expect([...files.keys()].sort()).toEqual([
        "tee-raglan-M-neckband.svg",
        "tee-raglan-M-selected-techpack.pdf",
        "tee-raglan-M.dxf",
        "tee-raglan-M.svg",
      ]);
      const pattern = files.get("tee-raglan-M.svg")!;
      expect(pattern).toContain(">FRONT</text>");
      expect(pattern).toContain(">BACK</text>");
      expect(pattern).toContain(">SLEEVE</text>");
      const band = files.get("tee-raglan-M-neckband.svg")!;
      expect(band).toContain('data-neckband-anchor="center-back"');
      expect(band).toContain('data-neckband-match="center-front"');
      expect(band).toContain('data-neckband-match="front-raglan-1"');
      expect(band).toContain('data-neckband-match="back-raglan-1"');
      expect(band).not.toContain("data-quarter-notch");
      expect(files.get("tee-raglan-M-selected-techpack.pdf")).toContain("Raglan Tee");
      expect(files.get("tee-raglan-M-selected-techpack.pdf")).toContain("short ends at center back");
    } finally {
      delete window.electronAPI;
      root?.remove();
      localStorage.clear();
    }
  });

  it("separates generic fabric guidance from active Tee starter material and ease intent", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-classic-custom-v1");
    const guidance = root.querySelector("#guidance-host")!.textContent!;
    expect(guidance).toContain("generic material selector");
    expect(guidance).toContain("7 cm ease remains a product choice");
    expect(guidance).not.toContain("Cotton jersey stretches");
    const chestEase = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    chestEase.value = "7.25";
    chestEase.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#error-option-chestEase")!.textContent).toContain("0.5 cm increments");
    const ease = root.querySelector<HTMLInputElement>('input[data-field="ease"]')!;
    ease.value = "7.5";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#error-ease")!.textContent).toContain("1 cm increments");
  });

  it("keeps starter origin as provenance after Tee style change and preserves it on reopen", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-start");
    clickId(root, "starter-tee-classic-custom-v1");
    const style = root.querySelector<HTMLSelectElement>("#style-target")!;
    style.value = "Fitted tee";
    style.dispatchEvent(new Event("change", { bubbles: true }));
    const status = root.querySelector<HTMLElement>("#starter-origin-status")!;
    expect(status.textContent).toContain("Modified from");
    expect(status.textContent).toContain("Fitted tee");
    expect(status.textContent).toContain("Original B1 status: approved for digital scope");
    expect(root.querySelector<HTMLButtonElement>("#starter-tee-classic-custom-v1")!.getAttribute("aria-pressed")).toBe("false");
    const ease = root.querySelector<HTMLInputElement>('input[data-field="ease"]')!;
    ease.value = "5";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#error-ease")!.textContent).not.toContain("candidate supports");
    clickId(root, "save-pattern");
    const stored = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(stored.workspace.targetStyle).toBe("Fitted tee");
    expect(stored.workspace.starterOrigin.entryRevision).toBe("2026-10-19.3");
    const reopened = mount();
    expect(reopened.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Fitted tee");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent).toContain("Modified from");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent).toContain("Fitted tee");
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent).toContain("Original B1 status: approved for digital scope");
    expect(reopened.querySelector<HTMLInputElement>('input[data-field="ease"]')!.value).toBe("5");
    const reopenedStyle = reopened.querySelector<HTMLSelectElement>("#style-target")!;
    reopenedStyle.value = "Classic tee";
    reopenedStyle.dispatchEvent(new Event("change", { bubbles: true }));
    expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent).toContain("B1 technical review approved for digital scope");
    expect(reopened.querySelector<HTMLButtonElement>("#starter-tee-classic-custom-v1")!.getAttribute("aria-pressed")).toBe("true");
    expect(reopened.querySelector<HTMLElement>("#error-ease")!.textContent).toContain("candidate supports");
  });
  it("flushes pending Tee field history before selecting T06 and records its starter options", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-starter-field-history-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      now: () => "2026-10-19T05:00:00.000Z",
    });
    const recordFieldHistory = vi.spyOn(workflow, "recordFieldHistory");
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickIfPresent(root, "welcome-start");
      const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
      chest.value = "101";
      chest.dispatchEvent(new Event("input", { bubbles: true }));
      clickId(root, "starter-tee-vneck-digital-v1");
      await vi.waitFor(() => expect(recordFieldHistory).toHaveBeenCalledTimes(3));
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure"));
      const recordedInputs = recordFieldHistory.mock.calls.map((call) => call[2]);
      expect(recordedInputs).toEqual(expect.arrayContaining([
        expect.objectContaining({
          recipeId: "tee",
          inputKind: "measurement",
          inputKey: "chest",
        }),
        expect.objectContaining({
          recipeId: "tee",
          inputKind: "option",
          inputKey: "chestEase",
        }),
        expect.objectContaining({
          recipeId: "tee",
          inputKind: "option",
          inputKey: "teeVNeckDropCm",
        }),
      ]));
      await vi.waitFor(() => {
        const record = workflow.snapshot.fieldObservations.find((item) => item.styleId === workflow.snapshot.activeStyle.id)!;
        const vDepth = currentFieldObservation(record, getFieldDefinition("tee", "teeVNeckDropCm", "option")!);
        expect(vDepth).toMatchObject({ rawValue: "5", provenance: "USER_SELECTED" });
        expect(root.querySelector<HTMLElement>('[data-field-source-current="style.tee.tee-vneck-drop-cm"]')?.textContent)
          .toContain("User selected");
      });
      expect(root.querySelector<HTMLElement>('[data-field-source-current="style.tee.tee-vneck-drop-cm"]')?.textContent)
        .not.toContain("Inherited from another style");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Tee V-neck · software defaults");
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 10_000);

  it("restores the Raglan construction and exact candidate origin from an unfinished recovery draft", () => {
    localStorage.clear();
    const raglanEntry = STARTER_REGISTRY.entries.find((entry) => entry.entryId === "tee-raglan-digital-v1")!;
    const recovery = {
      savedAt: 123,
      measurements: { ...STANDARD_M },
      rawMeasurements: { chest: "100" },
      fabric: "#3A4150",
      appearance: DEFAULT_APPEARANCE,
      garmentOptions: { tee: { chestEase: 7 } },
      rawOptions: { tee: { chestEase: "7" } },
      workspace: {
        ...DEFAULT_WORKSPACE,
        teeConstruction: "raglan" as const,
        starterOrigin: starterOriginForEntry(raglanEntry),
      },
      materialSelectionExplicit: false,
      surface: {},
      rawNestingIntelligence: { buffer: "10", available: "", napAware: true },
      semanticEdits: null,
    } as const;
    expect(saveRecoveryToStorage(recovery)).toBe(true);
    const root = mount();
    clickId(root, "recovery-accept");
    expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
      .toContain("Starting design: Tee Raglan · software defaults");
    expect(root.querySelector<HTMLSelectElement>("#tee-construction")!.value).toBe("raglan");
    expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Raglan Tee");
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("100");
  });
});

describe("switching to Jeans (S1154)", () => {
  beforeEach(() => localStorage.clear());

  it("uses the current Jeans assessment in the Checks view", () => {
    const root = mount();
    clickId(root, "garment-jeans");
    clickId(root, "journey-step-fit");
    clickId(root, "journey-next");

    expect(root.querySelector<HTMLButtonElement>("#view-check")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#canvas-host")?.textContent).toContain("Digital checks pass");
  });

  it("activates the Jeans contract, renders its pattern-linked views, and gates knit material", () => {
    const root = mount();
    clickId(root, "garment-jeans");

    expect(root.querySelector<HTMLButtonElement>("#garment-jeans")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Cotton woven");
    expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Relaxed straight mid-rise jeans");
    expect(root.querySelector('input[data-field="chest"]')).toBeNull();
    expect(root.querySelector('input[data-field="thigh"]')?.closest("[data-control-page]")?.getAttribute("data-control-label"))
      .toBe("Finished targets");
    expect(root.querySelector<HTMLInputElement>('[data-option="backPocketDrop"]')!.value).toBe("7");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("Cotton woven is an unqualified woven, 0% stretch product seed");

    root.querySelector<HTMLButtonElement>('button[data-open-field-history="target.jeans-finished-knee-transition-girth"]')!.click();
    expect(root.querySelector<HTMLDialogElement>("#field-history-dialog")!.textContent)
      .toContain("internal pattern transition has no reviewed anatomical mapping");
    clickId(root, "view-body");
    expect(root.querySelectorAll("#analysis-host svg[data-renderer='jeans-body']")).toHaveLength(2);
    expect(root.querySelector("#analysis-host svg[data-view='front'] [data-source-role='frontLeft']")).not.toBeNull();
    expect(root.querySelector("#analysis-host svg[data-view='back'] [data-source-role='backYokeLeft']")).not.toBeNull();
    root.querySelector<HTMLButtonElement>("#body-back")!.click();
    expect(root.querySelector("#analysis-host svg[data-view='back']")).not.toBeNull();
    root.querySelector<HTMLButtonElement>("#body-front")!.click();
    expect(root.querySelector("#analysis-host svg[data-view='front']")).not.toBeNull();
    root.querySelector<HTMLButtonElement>("#body-side")!.click();
    expect(root.querySelector("#analysis-host [data-jeans-body-side-unavailable]")).not.toBeNull();
    expect(root.querySelector("#analysis-host svg[data-croquis-region]")).toBeNull();
    root.querySelector<HTMLButtonElement>("#body-front-back")!.click();

    clickId(root, "assembled-preview-toggle");
    expect(root.querySelector("#garment-host svg[data-renderer='jeans-assembled']")).not.toBeNull();
    expect(root.querySelector("#garment-host [data-component-role='flyShield']")).not.toBeNull();
    expect(root.querySelector("#garment-host [data-disclosure='assembled-component-schematic']")!.textContent)
      .toContain("NOT SEWN OR FIT SIMULATED");
    expect(root.querySelector("#garment-host svg[data-garment='skirt']")).toBeNull();
    clickId(root, "assembled-preview-toggle");
    clickId(root, "view-pattern");
    expect(root.querySelector("#analysis-host svg")).not.toBeNull();
    reachExportStage(root);
    clickId(root, "view-check");
    expect(root.querySelector<HTMLButtonElement>("#view-check")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#canvas-host")?.textContent).toContain("Digital checks pass");

    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(false);
    root.querySelector<HTMLButtonElement>('[data-material-option="Cotton jersey"]')!.click();
    expect(root.querySelector("#guidance-host")!.textContent).toContain("compatibility remains unassessed");
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
  });

  it("discloses when saved Jeans semantic edits are not reflected in Body or Assembled views", () => {
    const seed = mount();
    clickId(seed, "garment-jeans");
    clickId(seed, "save-pattern");
    const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!) as {
      measurements: typeof STANDARD_M;
      garmentOptions: Record<string, Record<string, number>>;
      workspace: typeof DEFAULT_WORKSPACE;
      fabric: string;
      appearance: typeof DEFAULT_APPEARANCE;
    };
    const recipe = GARMENTS.find((candidate) => candidate.name === "jeans")!;
    const savedOptions = saved.garmentOptions.jeans ?? {};
    const options = Object.fromEntries((recipe.options ?? []).flatMap((option) => {
      if (option.appliesToStyle !== undefined && option.appliesToStyle !== saved.workspace.targetStyle) return [];
      const value = savedOptions[option.id] ?? (option.optional ? undefined : option.defaultValue);
      return value === undefined ? [] : [[option.id, value] as const];
    }));
    const sourceInputs = {
      measurements: Object.fromEntries(recipe.fields.flatMap((field) => {
        const value = saved.measurements[field];
        return typeof value === "number" ? [[field, value] as const] : [];
      })),
      options,
    };
    // A structurally valid but stale saved edit record models the pending-edit
    // state; these schematic routes must disclose that they show the base draft.
    const sourceFingerprint = `semantic-edit:v2:sha256:${"a".repeat(64)}`;
    const document = semanticEditEngine.appendSemanticEditOperations(
      semanticEditEngine.emptySemanticEditDocument(recipe.name, sourceFingerprint, sourceInputs),
      [{
        schemaVersion: 2,
        id: "jeans-body-disclosure",
        kind: "move-anchors",
        recipeId: recipe.name,
        sourceFingerprint,
        moves: [{ anchorId: "jeans/frontLeft/fixture-control", signature: "saved-source-anchor", deltaCm: { x: 0.025, y: 0 } }],
      }],
    );
    expect(saveToStorage(saved.measurements, saved.fabric, saved.garmentOptions, saved.workspace,
      saved.appearance, {}, undefined, document)).toBe(true);
    seed.remove();

    const root = mount();
    clickId(root, "view-body");
    expect(root.querySelector("#analysis-host [data-jeans-edit-preview-notice]")?.textContent)
      .toContain("Saved pattern edits are not reflected in this parametric Jeans schematic");
    clickId(root, "assembled-preview-toggle");
    expect(root.querySelector("#garment-host .semantic-edit-preview-notice")?.textContent)
      .toContain("Saved pattern edits are not reflected in this schematic assembled illustration");
  });

  it("preserves Jeans options through undo, redo, and raw recovery", () => {
    const first = mount();
    clickId(first, "garment-jeans");
    const drop = first.querySelector<HTMLInputElement>('[data-option="backPocketDrop"]')!;
    drop.value = "8";
    drop.dispatchEvent(new Event("input", { bubbles: true }));
    expect(drop.value).toBe("8");
    clickId(first, "undo-pattern");
    expect(first.querySelector<HTMLInputElement>('[data-option="backPocketDrop"]')!.value).toBe("7");
    clickId(first, "redo-pattern");
    expect(first.querySelector<HTMLInputElement>('[data-option="backPocketDrop"]')!.value).toBe("8");

    const coinPocketWidth = first.querySelector<HTMLInputElement>('[data-option="coinPocketWidth"]')!;
    coinPocketWidth.value = "";
    coinPocketWidth.dispatchEvent(new Event("input", { bubbles: true }));
    const recovered = mount();
    clickId(recovered, "recovery-accept");
    expect(recovered.querySelector<HTMLButtonElement>("#garment-jeans")!.getAttribute("aria-pressed")).toBe("true");
    expect(recovered.querySelector<HTMLInputElement>('[data-option="backPocketDrop"]')!.value).toBe("8");
    expect(recovered.querySelector<HTMLInputElement>('[data-option="coinPocketWidth"]')!.value).toBe("");
    expect(recovered.querySelector<HTMLInputElement>('[data-option="coinPocketWidth"]')!.getAttribute("aria-invalid")).toBe("true");
  });

  it("pauses output for a relationship-invalid Jeans draft without changing the raw options", () => {
    const root = mount();
    clickId(root, "garment-jeans");

    const hipDepth = root.querySelector<HTMLInputElement>('input[data-field="hipDepth"]')!;
    hipDepth.value = "30";
    hipDepth.dispatchEvent(new Event("input", { bubbles: true }));
    const crotchDepth = root.querySelector<HTMLInputElement>('input[data-field="crotchDepth"]')!;
    crotchDepth.value = "29";
    crotchDepth.dispatchEvent(new Event("input", { bubbles: true }));

    expect(hipDepth.value).toBe("30");
    expect(crotchDepth.value).toBe("29");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("Hip depth");
    expect(root.querySelector("#canvas-host [data-jeans-output-paused]")).not.toBeNull();
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);

    root.querySelector<HTMLButtonElement>('[data-material-option="Cotton jersey"]')!.click();
    expect(root.querySelector("#guidance-host")!.textContent).toContain("compatibility remains unassessed");
    clickId(root, "view-body");
    expect(root.querySelector("#canvas-host [data-jeans-body-paused]")).not.toBeNull();
    clickId(root, "assembled-preview-toggle");
    expect(root.querySelector("#canvas-host [data-jeans-assembled-paused]")).not.toBeNull();
  });
});

describe("S1203 N04 Square-neck Tank", () => {
  it("selects, edits, saves, reopens, rejects a restored invalid corner, and exports the digital shell", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    const saveFile = vi.fn(async (filename: string, content: string) => {
      files.set(filename, content);
      return { saved: true, filePath: filename };
    });
    window.electronAPI = { saveFile };
    let root: HTMLDivElement | null = null;
    let reopened: HTMLDivElement | null = null;
    let invalidRestored: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      const card = root.querySelector<HTMLButtonElement>(`#starter-${TANK_N04_ENTRY_ID}`)!;
      expect(card.textContent).toContain("Square-neck Tank · software defaults");
      expect(root.querySelector<HTMLInputElement>(`input[data-option="${TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID}"]`)).toBeNull();
      clickId(root, `starter-${TANK_N04_ENTRY_ID}`);

      const radius = root.querySelector<HTMLInputElement>(`input[data-option="${TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID}"]`)!;
      expect([radius.getAttribute("aria-label"), radius.min, radius.max, radius.step, radius.value])
        .toEqual(["Square-corner easing (digital)", "0", "1.5", "0.5", "0"]);
      expect(root.querySelector<HTMLElement>(`[data-option-help="option-${TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID}"]`)!.textContent)
        .toContain("not a sewing radius or finish specification");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Square-neck Tank · software defaults");

      clickId(root, "journey-next");
      const optionPage = radius.closest<HTMLElement>("fieldset[data-control-page]")!;
      const pageSelect = root.querySelector<HTMLSelectElement>("#control-page-select")!;
      pageSelect.value = optionPage.dataset.controlPage!;
      pageSelect.dispatchEvent(new Event("change", { bubbles: true }));
      clickId(root, "view-pattern");
      const sharpCornerSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      radius.value = "1";
      radius.dispatchEvent(new Event("input", { bubbles: true }));
      expect(root.querySelector<HTMLElement>(`[data-input-error="option-${TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID}"]`)!.textContent).toBe("");
      const easedCornerSvg = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(easedCornerSvg).not.toBe(sharpCornerSvg);

      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.garmentOptions.tank[TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID]).toBe(1);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: TANK_N04_ENTRY_ID,
        recipeId: "tank",
        recipeRevision: "tank-square-neck-v1",
        configurationSnapshot: {
          targetStyle: "Classic tank",
          options: { [TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID]: 0 },
        },
      });

      reopened = mount();
      expect(reopened.querySelector<HTMLInputElement>(`input[data-option="${TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID}"]`)!.value)
        .toBe("1");
      expect(reopened.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${TANK_N04_ENTRY_ID}"]`)!.getAttribute("aria-pressed"))
        .toBe("true");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(easedCornerSvg);

      const invalidEdit = reopened.querySelector<HTMLInputElement>(`input[data-option="${TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID}"]`)!;
      invalidEdit.value = "2";
      invalidEdit.dispatchEvent(new Event("input", { bubbles: true }));
      expect(reopened.querySelector<HTMLElement>(`[data-input-error="option-${TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID}"]`)!.textContent)
        .toContain("0–1.5 cm");
      await vi.waitFor(() => expect(localStorage.getItem("patternworks_recovery_v1")).not.toBeNull());
      unmountApp();
      root.remove();
      reopened.remove();
      invalidRestored = mount();
      expect(invalidRestored.querySelector("#recovery-accept")).not.toBeNull();
      clickId(invalidRestored, "recovery-accept");
      const restoredRadius = invalidRestored.querySelector<HTMLInputElement>(`input[data-option="${TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID}"]`)!;
      expect(restoredRadius.value).toBe("2");
      expect(invalidRestored.querySelector<HTMLElement>(`[data-input-error="option-${TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID}"]`)!.textContent)
        .toContain("0–1.5 cm");
      expect(invalidRestored.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
      restoredRadius.value = "1";
      restoredRadius.dispatchEvent(new Event("input", { bubbles: true }));
      expect(invalidRestored.querySelector<HTMLElement>(`[data-input-error="option-${TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID}"]`)!.textContent).toBe("");

      reachExportStage(invalidRestored);
      invalidRestored.querySelector<HTMLButtonElement>("#export-svg")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
      const svgEntry = [...files.entries()].find(([filename]) => filename.endsWith("-M.svg"))!;
      expect(svgEntry[0]).toBe("square-neck-tank-M.svg");
      const svgOutput = svgEntry[1];
      expect([...files.keys()]).toEqual(["square-neck-tank-M.svg"]);
      const chosenOptions = { [TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID]: 1 };
      const expectedSvg = exportSvg(
        blockPieces(TANK.draft(saved.measurements, chosenOptions)),
        TANK.allowances,
        notchesForRecipeOptions(TANK, chosenOptions),
      );
      const defaultSvg = exportSvg(
        blockPieces(TANK.draft(saved.measurements, { [TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID]: 0 })),
        TANK.allowances,
        notchesForRecipeOptions(TANK, { [TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID]: 0 }),
      );
      expect(svgOutput).toContain("<svg");
      expect(svgOutput).toBe(expectedSvg);
      expect(svgOutput).not.toBe(defaultSvg);

      invalidRestored.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
      expect([...files.keys()]).toEqual(["square-neck-tank-M.svg", "square-neck-tank-techpack.pdf"]);
      const techPack = [...files.entries()].find(([filename]) => filename.endsWith("techpack.pdf"))?.[1];
      expect(techPack).toBeDefined();
      const techPackText = visiblePdfText(techPack!);
      expect(techPackText).toContain("Square-neck Tank");
      expect(techPackText).toContain("Digital N04 square-corner easing: 1 cm.");
      expect(techPackText).toContain("No sourcing or consumption estimate");
      expect(techPackText).toContain("no facing or binding template");
      expect(techPackText).not.toContain("Cotton jersey");
      expect(techPackText).not.toContain("Neckband");
    } finally {
      root?.remove();
      reopened?.remove();
      invalidRestored?.remove();
      delete window.electronAPI;
      localStorage.clear();
    }
  });
});

describe("S1207 N05 V-neck Tank", () => {
  it("selects, edits, saves, reopens, and exports the V-neck digital shell", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    const saveFile = vi.fn(async (filename: string, content: string) => {
      files.set(filename, content);
      return { saved: true, filePath: filename };
    });
    window.electronAPI = { saveFile };
    let root: HTMLDivElement | null = null;
    let reopened: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      const card = root.querySelector<HTMLButtonElement>(`#starter-${TANK_N05_ENTRY_ID}`)!;
      expect(card.textContent).toContain("V-neck Tank · software defaults");
      expect(card.textContent).toContain("B1 technical review pending · physical validation not-validated");
      clickId(root, `starter-${TANK_N05_ENTRY_ID}`);

      const neckDrop = root.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!;
      expect(neckDrop.getAttribute("aria-label")).toBe("Front neckline drop");
      expect(root.querySelector<HTMLElement>('[data-dim-row="neckDrop"] > span')!.textContent)
        .toContain("Front neckline drop");
      expect(neckDrop.value).toBe("5");
      expect(root.querySelector<HTMLInputElement>(`input[data-option="${TANK_N05_PROFILE_ROUTE_KEY}"]`)).toBeNull();
      expect(root.querySelector<HTMLElement>(`#starter-limits-${TANK_N05_ENTRY_ID}`)!.textContent)
        .toContain("No facing, binding template, sewn tolerance, or construction method is specified");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: V-neck Tank · software defaults");

      neckDrop.value = "7";
      neckDrop.dispatchEvent(new Event("input", { bubbles: true }));
      expect(root.querySelector<HTMLElement>("#error-neckDrop")!.textContent).toBe("");
      clickId(root, "view-pattern");
      const vPattern = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(vPattern).toContain("<svg");
      expect(root.querySelectorAll("#pattern-annotation-key [data-pattern-piece-name]")).toHaveLength(2);

      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: TANK_N05_ENTRY_ID,
        recipeId: "tank",
        recipeRevision: "tank-v-neck-v1",
        configurationSnapshot: {
          targetStyle: "Classic tank",
          measurements: { neckDrop: 5 },
          options: {},
        },
      });
      expect(saved.measurements.neckDrop).toBe(7);
      expect(saved.garmentOptions.tank).not.toHaveProperty(TANK_N05_PROFILE_ROUTE_KEY);

      reopened = mount();
      expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: V-neck Tank · software defaults");
      expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("physical validation not performed");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')!.value).toBe("7");
      expect(reopened.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${TANK_N05_ENTRY_ID}"]`)!.getAttribute("aria-pressed"))
        .toBe("true");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(vPattern);

      clickId(reopened, "view-body");
      const bodyView = reopened.querySelector("#canvas-host svg")!.innerHTML;
      expect(bodyView).toContain('data-edge="neckDrop"><path d="M -7 0 L 0 15 L 7 0"');
      expect(bodyView).toContain("Neck depth 7");
      clickId(reopened, "assembled-preview-toggle");
      const assembled = reopened.querySelector<SVGSVGElement>("#garment-host svg")!;
      const assembledPieces = [...assembled.querySelectorAll<SVGPathElement>('path[data-edge="ease"]')];
      expect(assembled.textContent).toContain("FRONT");
      expect(assembled.textContent).toContain("BACK");
      expect(assembledPieces).toHaveLength(2);
      expect(assembledPieces[0]!.getAttribute("d")).toContain("L -7 0 L 0 15 L 7 0 Z");

      reachExportStage(reopened);
      reopened.querySelector<HTMLButtonElement>("#export-svg")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
      const svgEntry = [...files.entries()].find(([filename]) => filename.endsWith("-M.svg"))!;
      expect(svgEntry).toBeDefined();
      const svgOutput = svgEntry[1];
      const routeOptions = { [TANK_N05_PROFILE_ROUTE_KEY]: 1 };
      const expectedSvg = exportSvg(
        blockPieces(TANK.draft(saved.measurements, routeOptions)),
        TANK.allowances,
        notchesForRecipeOptions(TANK, routeOptions),
      );
      expect(svgOutput).toBe(expectedSvg);

      reopened.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
      const techPackEntry = [...files.entries()].find(([filename]) => filename.endsWith("-techpack.pdf"))!;
      expect(techPackEntry).toBeDefined();
      const techPack = visiblePdfText(techPackEntry[1]);
      expect(techPack).toContain("V-neck Tank");
      expect(techPack).toContain("No sourcing or consumption estimate");
      expect(techPack).toContain("neckline finish unspecified");
      expect(techPack).toContain("no facing or binding template");
      expect(techPack).toContain("physical fit");
      expect(techPack).not.toContain("Cotton jersey");
      expect(techPack).not.toContain("Neckband");
    } finally {
      root?.remove();
      reopened?.remove();
      delete window.electronAPI;
      localStorage.clear();
    }
  });
});

describe("S1211 N06 Cropped Tank", () => {
  it("selects, preserves, blocks the invalid depth/length pair, reopens, and exports the digital shell", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    const saveFile = vi.fn(async (filename: string, content: string) => {
      files.set(filename, content);
      return { saved: true, filePath: filename };
    });
    window.electronAPI = { saveFile };
    let root: HTMLDivElement | null = null;
    let reopened: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      const card = root.querySelector<HTMLButtonElement>(`#starter-${TANK_N06_ENTRY_ID}`)!;
      expect(card.textContent).toContain("Cropped Tank · software defaults");
      expect(card.textContent).toContain("B1 technical review pending · physical validation not-validated");
      clickId(root, `starter-${TANK_N06_ENTRY_ID}`);
      expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Cropped Tank");
      expect(root.querySelector<HTMLInputElement>('input[data-field="length"]')!.value).toBe("53");
      expect(root.querySelector<HTMLInputElement>('input[data-field="ease"]')!.value).toBe("7");
      expect(root.querySelector<HTMLInputElement>(`input[data-option="${TANK_N06_PROFILE_ROUTE_KEY}"]`)).toBeNull();
      expect(root.querySelector<HTMLElement>(`#starter-limits-${TANK_N06_ENTRY_ID}`)!.textContent)
        .toContain("no physical crop location");

      clickId(root, "view-pattern");
      const initialPattern = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(initialPattern).not.toMatch(/NaN|Infinity/);
      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: TANK_N06_ENTRY_ID,
        recipeId: "tank",
        recipeRevision: "tank-cropped-v1",
        configurationSnapshot: {
          targetStyle: "Crop tank",
          measurements: { length: 53, ease: 7 },
          options: {},
        },
      });
      expect(saved.garmentOptions.tank).not.toHaveProperty(TANK_N06_PROFILE_ROUTE_KEY);

      reopened = mount();
      expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Cropped Tank · software defaults");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="length"]')!.value).toBe("53");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="ease"]')!.value).toBe("7");
      expect(reopened.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${TANK_N06_ENTRY_ID}"]`)!.getAttribute("aria-pressed"))
        .toBe("true");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(initialPattern);

      const setField = (field: string, value: string): void => {
        const input = reopened!.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!;
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      setField("length", "40");
      setField("armholeDepth", "40");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="length"]')!.value).toBe("40");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="armholeDepth"]')!.value).toBe("40");
      expect(reopened.querySelector<HTMLElement>("#error-armholeDepth")!.textContent)
        .toContain("must be less than body length");

      clickIfPresent(reopened, "welcome-start");
      clickId(reopened, "journey-step-fit");
      clickId(reopened, "journey-next");
      const blockedNext = reopened.querySelector<HTMLButtonElement>("#journey-next");
      expect(blockedNext === null || blockedNext.disabled).toBe(true);
      const blockedSvg = reopened.querySelector<HTMLButtonElement>("#export-svg")!;
      expect(blockedSvg.disabled).toBe(true);
      blockedSvg.click();
      expect(saveFile).not.toHaveBeenCalled();

      setField("armholeDepth", "39");
      expect(reopened.querySelector<HTMLElement>("#error-armholeDepth")!.textContent).toBe("");
      setField("length", "53");
      setField("armholeDepth", "24");
      reachExportStage(reopened);
      expect(reopened.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(false);
      reopened.querySelector<HTMLButtonElement>("#export-svg")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
      const svgEntry = [...files.entries()].find(([filename]) => filename.endsWith("-M.svg"))!;
      expect(svgEntry).toBeDefined();
      const expectedOptions = { [TANK_N06_PROFILE_ROUTE_KEY]: 1 };
      expect(svgEntry[1]).toBe(exportSvg(
        blockPieces(TANK.draft({ ...saved.measurements, length: 53, armholeDepth: 24 }, expectedOptions)),
        TANK.allowances,
        notchesForRecipeOptions(TANK, expectedOptions),
      ));

      reopened.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
      const techPackEntry = [...files.entries()].find(([filename]) => filename.endsWith("-techpack.pdf"))!;
      expect(techPackEntry).toBeDefined();
      const techPack = visiblePdfText(techPackEntry[1]);
      expect(techPack).toContain("Digital N06 Cropped Tank shell");
      expect(techPack).toContain("53 cm body length and 7 cm ease are editable software defaults");
      expect(techPack).toContain("no physical crop location");
      expect(techPack).toMatch(/physical fit/i);
      expect(techPack).toContain("Not estimated");
      expect(techPack).not.toContain("No sourcing or consumption estimate");
      expect(techPack).not.toContain("Neckband");
      expect(techPack).not.toContain("Bind the neckline");
      expect(techPack).not.toContain("Join the shoulder seams");
      expect(techPack).toContain("body-length profile");
      expect(techPack).not.toContain("Cotton jersey");
    } finally {
      root?.remove();
      reopened?.remove();
      delete window.electronAPI;
      localStorage.clear();
    }
  });
});

describe("S1213 N07 Longline Tank", () => {
  it("selects, saves, reopens, drafts boundary profiles, blocks invalid input, and exports digital-only output", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    const saveFile = vi.fn(async (filename: string, content: string) => {
      files.set(filename, content);
      return { saved: true, filePath: filename };
    });
    window.electronAPI = { saveFile };
    let root: HTMLDivElement | null = null;
    let reopened: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      const card = root.querySelector<HTMLButtonElement>(`#starter-${TANK_N07_ENTRY_ID}`)!;
      expect(card.textContent).toContain("Longline Tank · software defaults");
      expect(card.textContent).toContain("B1 technical review pending · physical validation not-validated");
      clickId(root, `starter-${TANK_N07_ENTRY_ID}`);
      expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Longline Tank");
      const lengthInput = root.querySelector<HTMLInputElement>('input[data-field="length"]')!;
      const easeInput = root.querySelector<HTMLInputElement>('input[data-field="ease"]')!;
      expect(lengthInput.value).toBe("89");
      expect(lengthInput.min).toBe("78");
      expect(lengthInput.max).toBe("100");
      expect(lengthInput.getAttribute("aria-valuemin")).toBe("78");
      expect(lengthInput.getAttribute("aria-valuemax")).toBe("100");
      expect(lengthInput.dataset.rangeMin).toBe("78");
      expect(lengthInput.dataset.rangeMax).toBe("100");
      expect(lengthInput.closest<HTMLElement>("[data-range-control]")!
        .querySelector<HTMLElement>('[data-range-endpoint="min"]')!.textContent).toBe("78");
      expect(lengthInput.closest<HTMLElement>("[data-range-control]")!
        .querySelector<HTMLElement>('[data-range-endpoint="max"]')!.textContent).toBe("100");
      expect(easeInput.value).toBe("10");
      expect(easeInput.min).toBe("5");
      expect(easeInput.max).toBe("14");
      expect(easeInput.getAttribute("aria-valuemin")).toBe("5");
      expect(easeInput.getAttribute("aria-valuemax")).toBe("14");
      expect(easeInput.closest<HTMLElement>("[data-range-control]")!
        .querySelector<HTMLElement>('[data-range-endpoint="min"]')!.textContent).toBe("5");
      expect(easeInput.closest<HTMLElement>("[data-range-control]")!
        .querySelector<HTMLElement>('[data-range-endpoint="max"]')!.textContent).toBe("14");
      expect(root.querySelector<HTMLElement>(`#starter-limits-${TANK_N07_ENTRY_ID}`)!.textContent)
        .toContain("no physical hem location");

      clickId(root, "view-pattern");
      const initialPattern = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(initialPattern).not.toMatch(/NaN|Infinity/);
      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: TANK_N07_ENTRY_ID,
        recipeId: "tank",
        recipeRevision: "tank-longline-v1",
        configurationSnapshot: {
          targetStyle: "Longline tank",
          measurements: { length: 89, ease: 10 },
          options: {},
        },
      });

      reopened = mount();
      expect(reopened.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Longline Tank · software defaults");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="length"]')!.value).toBe("89");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="ease"]')!.value).toBe("10");
      expect(reopened.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${TANK_N07_ENTRY_ID}"]`)!.getAttribute("aria-pressed"))
        .toBe("true");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(initialPattern);

      const setField = (field: string, value: string): void => {
        const input = reopened!.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!;
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      for (const length of [78, 89, 100]) {
        for (const ease of [5, 10, 14]) {
          setField("length", String(length));
          setField("ease", String(ease));
          expect(reopened.querySelector<HTMLElement>("#error-length")!.textContent).toBe("");
          expect(reopened.querySelector<HTMLElement>("#error-ease")!.textContent).toBe("");
          const svg = reopened.querySelector<SVGSVGElement>("#canvas-host svg")!;
          expect(svg.outerHTML).not.toMatch(/NaN|Infinity/);
          expect(svg.querySelectorAll("path").length).toBeGreaterThan(0);
        }
      }

      setField("length", "101");
      expect(reopened.querySelector<HTMLInputElement>('input[data-field="length"]')!.value).toBe("101");
      expect(reopened.querySelector<HTMLElement>("#error-length")!.textContent).toContain("78–100 cm");
      clickIfPresent(reopened, "welcome-start");
      clickId(reopened, "journey-step-fit");
      clickId(reopened, "journey-next");
      const blockedExport = reopened.querySelector<HTMLButtonElement>("#export-svg")!;
      expect(blockedExport.disabled).toBe(true);
      blockedExport.click();
      expect(saveFile).not.toHaveBeenCalled();

      setField("length", "89");
      setField("ease", "10");
      reachExportStage(reopened);
      const svgButton = reopened.querySelector<HTMLButtonElement>("#export-svg")!;
      expect(svgButton.disabled).toBe(false);
      svgButton.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
      const svgEntry = [...files.entries()].find(([filename]) => filename.endsWith("-M.svg"))!;
      expect(svgEntry).toBeDefined();
      expect(svgEntry[1]).toContain("<svg");
      expect(svgEntry[1]).not.toMatch(/NaN|Infinity/);

      reopened.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
      const techPackEntry = [...files.entries()].find(([filename]) => filename.endsWith("-techpack.pdf"))!;
      expect(techPackEntry).toBeDefined();
      const techPack = visiblePdfText(techPackEntry[1]);
      expect(techPack).toContain("Digital N07 Longline Tank shell");
      expect(techPack).toContain("89 cm body length and 10 cm ease are editable software defaults");
      expect(techPack).toContain("not a physical longline hem location");
      expect(techPack).toContain("generic Tank size run is not a validated N07 grade");
      expect(techPack).toContain("Not estimated");
      expect(techPack).not.toContain("Cotton jersey");
      expect(techPack).not.toContain("Bind the neckline");
      expect(techPack).not.toContain("Join the shoulder seams");
      expect(techPack).not.toContain("Hem the body");
      expect(techPack).not.toContain("Tol +/-");
      expect(techPack).not.toContain("Fit Pass");
    } finally {
      root?.remove();
      reopened?.remove();
      delete window.electronAPI;
      localStorage.clear();
    }
  });
});

describe("S1215 N08 Shelf-lined Tank", () => {
  it("selects, saves, restores invalid values, and exports the digital shelf pattern and Tech Pack", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const files = new Map<string, string>();
    const saveFile = vi.fn(async (filename: string, content: string) => {
      files.set(filename, content);
      return { saved: true, filePath: filename };
    });
    window.electronAPI = { saveFile };
    let root: HTMLDivElement | null = null;
    let reopened: HTMLDivElement | null = null;
    let invalidRestored: HTMLDivElement | null = null;
    try {
      root = mount();
      clickIfPresent(root, "welcome-start");
      const card = root.querySelector<HTMLButtonElement>(`#starter-${TANK_N08_ENTRY_ID}`)!;
      expect(card.textContent).toContain("Shelf-lined Tank · software defaults");
      expect(card.textContent).toContain("B1 technical review pending · physical validation not-validated");
      clickId(root, `starter-${TANK_N08_ENTRY_ID}`);
      expect(root.querySelector<HTMLElement>("#current-garment")!.textContent).toBe("Shelf-lined Tank");
      expect(root.querySelector<HTMLElement>("#starter-origin-status")!.textContent)
        .toContain("Starting design: Shelf-lined Tank · software defaults");

      const shelfDrop = root.querySelector<HTMLInputElement>(`input[data-option="${TANK_N08_SHELF_DROP_OPTION_ID}"]`)!;
      expect([shelfDrop.getAttribute("aria-label"), shelfDrop.min, shelfDrop.max, shelfDrop.step, shelfDrop.value])
        .toEqual(["Shelf hem below underarm (digital)", "2", "15", "1", "14"]);
      expect(root.querySelector<HTMLElement>(`[data-option-help="option-${TANK_N08_SHELF_DROP_OPTION_ID}"]`)!.textContent)
        .toContain("not an underbust measurement, support level, or physical-fit target");
      expect(root.querySelector<HTMLElement>(`#starter-limits-${TANK_N08_ENTRY_ID}`)!.textContent)
        .toContain("Elastic width, cut length, tension, material, sourcing and consumption are unspecified");

      clickId(root, "view-pattern");
      const defaultPattern = root.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML;
      expect(defaultPattern).toContain('data-pattern-mark-name="elasticAttachmentLine"');
      expect(root.querySelectorAll("#pattern-annotation-key [data-pattern-piece-name]")).toHaveLength(4);
      expect(root.querySelectorAll('#canvas-host [data-pattern-mark-name="elasticAttachmentLine"]')).toHaveLength(2);

      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.garmentOptions.tank[TANK_N08_SHELF_DROP_OPTION_ID]).toBe(14);
      expect(saved.garmentOptions.tank).not.toHaveProperty(TANK_N08_PROFILE_ROUTE_KEY);
      expect(saved.workspace.starterOrigin).toMatchObject({
        entryId: TANK_N08_ENTRY_ID,
        recipeId: "tank",
        recipeRevision: "tank-shelf-lined-v1",
        configurationSnapshot: {
          targetStyle: "Classic tank",
          options: { [TANK_N08_SHELF_DROP_OPTION_ID]: 14 },
        },
      });

      reopened = mount();
      expect(reopened.querySelector<HTMLInputElement>(`input[data-option="${TANK_N08_SHELF_DROP_OPTION_ID}"]`)!.value)
        .toBe("14");
      expect(reopened.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${TANK_N08_ENTRY_ID}"]`)!.getAttribute("aria-pressed"))
        .toBe("true");
      clickId(reopened, "view-pattern");
      expect(reopened.querySelector<SVGSVGElement>("#canvas-host svg")!.outerHTML).toBe(defaultPattern);

      let reopenedDrop = reopened.querySelector<HTMLInputElement>(`input[data-option="${TANK_N08_SHELF_DROP_OPTION_ID}"]`)!;
      reopenedDrop.value = "16";
      reopenedDrop.dispatchEvent(new Event("input", { bubbles: true }));
      expect(reopenedDrop.value).toBe("16");
      expect(reopened.querySelector<HTMLElement>(`[data-input-error="option-${TANK_N08_SHELF_DROP_OPTION_ID}"]`)!.textContent)
        .toContain("2–15 cm");
      await vi.waitFor(() => expect(localStorage.getItem("patternworks_recovery_v1")).not.toBeNull());
      unmountApp();
      root.remove();
      reopened.remove();
      invalidRestored = mount();
      expect(invalidRestored.querySelector("#recovery-accept")).not.toBeNull();
      clickId(invalidRestored, "recovery-accept");
      reopenedDrop = invalidRestored.querySelector<HTMLInputElement>(`input[data-option="${TANK_N08_SHELF_DROP_OPTION_ID}"]`)!;
      expect(reopenedDrop.value).toBe("16");
      expect(invalidRestored.querySelector<HTMLElement>(`[data-input-error="option-${TANK_N08_SHELF_DROP_OPTION_ID}"]`)!.textContent)
        .toContain("2–15 cm");
      expect(invalidRestored.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);

      reopenedDrop.value = "15";
      reopenedDrop.dispatchEvent(new Event("input", { bubbles: true }));
      expect(invalidRestored.querySelector<HTMLElement>(`[data-input-error="option-${TANK_N08_SHELF_DROP_OPTION_ID}"]`)!.textContent)
        .toBe("");
      reachExportStage(invalidRestored);
      expect(invalidRestored.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(false);
      invalidRestored.querySelector<HTMLButtonElement>("#export-svg")!.click();
      invalidRestored.querySelector<HTMLButtonElement>("#export-dxf")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
      expect(files.has("shelf-lined-tank-M.svg")).toBe(true);
      expect(files.has("shelf-lined-tank-M.dxf")).toBe(true);
      const expectedOptions = {
        [TANK_N08_PROFILE_ROUTE_KEY]: 1,
        [TANK_N08_SHELF_DROP_OPTION_ID]: 15,
      };
      const expectedSvg = exportSvg(
        blockPieces(TANK.draft(saved.measurements, expectedOptions)),
        TANK.allowances,
        notchesForRecipeOptions(TANK, expectedOptions),
      );
      expect(files.get("shelf-lined-tank-M.svg")).toBe(expectedSvg);
      expect(files.get("shelf-lined-tank-M.svg")).toContain('data-pattern-mark-name="elasticAttachmentLine"');
      expect(files.get("shelf-lined-tank-M.dxf")!.match(/\nPOLYLINE\n/gu)).toHaveLength(8);

      const packageButton = invalidRestored.querySelector<HTMLButtonElement>("#export-dxf-source-package")!;
      expect(packageButton.disabled).toBe(false);
      packageButton.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(3), { timeout: 15000 });
      const packageJson = JSON.parse(files.get("shelf-lined-tank-M-cad-exchange-source.json")!) as {
        readonly dxf: string;
        readonly manifest: {
          readonly options: Record<string, number>;
          readonly pieces: readonly { readonly role: string; readonly onFold: boolean }[];
          readonly patternMarks: readonly { readonly name: string }[];
        };
      };
      expect(packageJson.manifest.options[TANK_N08_SHELF_DROP_OPTION_ID]).toBe(15);
      expect(packageJson.manifest.pieces.map((piece) => piece.role)).toEqual(["front", "back", "shelfFront", "shelfBack"]);
      expect(packageJson.manifest.pieces.filter((piece) => piece.role.startsWith("shelf")).every((piece) => piece.onFold)).toBe(true);
      expect(packageJson.manifest.patternMarks.filter((mark) => mark.name === "elasticAttachmentLine")).toHaveLength(2);

      invalidRestored.querySelector<HTMLButtonElement>("#export-cad-dxf")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(4), { timeout: 15000 });
      expect(files.get("shelf-lined-tank-M-cad-exchange.dxf")).toBe(packageJson.dxf);

      invalidRestored.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(5));
      const techPack = visiblePdfText(files.get("shelf-lined-tank-techpack.pdf")!);
      expect(techPack).toContain("Shelf-lined Tank");
      expect(techPack).toContain("Digital N08 panel set");
      expect(techPack).toContain("15 cm below underarm (software)");
      expect(techPack).toContain("No sourcing or consumption estimate");
      expect(techPack).toContain("Elastic width, cut length, tension, material");
      expect(techPack).not.toContain("Cotton jersey");
      expect(techPack).not.toContain("Bind the neckline");
      expect(techPack).not.toContain("Join the shoulder seams");
      expect(techPack).not.toContain("Tol +/-");
      expect(techPack).not.toContain("Fit Pass");
    } finally {
      root?.remove();
      reopened?.remove();
      invalidRestored?.remove();
      delete window.electronAPI;
      localStorage.clear();
    }
  }, 30000);
});
