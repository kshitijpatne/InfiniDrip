// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import {
  NodeBlob,
  webcrypto,
  IDBFactory,
  exportablePieces,
  applySelectedCaptureValue,
  captureSessionForRecipe,
  captureSessionMatchesRecipe,
  type CaptureDraft,
  guidedCaptureStageBlocker,
  materialSnapshotFromExistingState,
  mountApp,
  serializeCaptureDrafts,
  renderForCaptureSession,
  semanticEditorHandles,
  stageBlockerFromNote,
  openProjectWorkflow,
  customOneSizeSpecMarkup,
  inspectionMarkup,
  type StoredArtworkAsset,
  ARTWORK_CATALOG,
  GARMENTS,
  STANDARD_M,
  draftTshirt,
  gradeRun,
  rolePiece,
  type GarmentRecipe,
  edgeLength,
  pieceEdge,
  type Piece,
  teeNeckbandSettings,
  teeNeckbandTemplateSvg,
  teeDrafting,
  semanticEditEngine,
  pieceHandles,
  editorViewBox,
  DEFAULT_APPEARANCE,
  STARTER_REGISTRY,
  getCaptureFieldDefinitions,
  getFieldDefinitions,
  createDxfInterchangePackage,
  assessCaptureField,
  addCaptureReadingForField,
  createMeasurementCaptureSession,
  selectCaptureReading,
  measurementHelp,
  type PatternMeasurementDefinition,
  type PatternMeasurementField,
  EMPTY_TRANSFORM,
  surfaceAdd,
  surfaceKey,
  PRODUCTION_PACK_ARCHIVE_LIMIT,
  productionPackOutput,
  mutablePatternMeasurementMap,
  mount,
  mountedRoots,
  viewBox,
  clickId,
  clickIfPresent,
  reachExportStage,
  addSyntheticNumericQaAndScopedReview,
  syntheticChangedPack,
  selectTechPackImport,
  deferredS777,
  memoryArtworkStore,
  setFileInput,
  deferred,
} from "./app.test-support";

describe("mountApp", () => {
  it("fails unresolved material and missing ease guidance to null without inference", () => {
    const snapshot = materialSnapshotFromExistingState({
      revisionLabel: "Design revision test",
      stretchFabric: { name: "Unresolved", family: "woven", stretchPercent: 0 },
      notes: [],
      color: "#123456",
      appearance: DEFAULT_APPEARANCE,
    });
    expect(snapshot).toMatchObject({
      revisionLabel: "Design revision test",
      fabric: null,
      easeGuidance: null,
      compatibility: {
        state: "unknown",
        detail: "The app has no separate fabric/material compatibility assessment.",
      },
      color: "#123456",
      appearance: DEFAULT_APPEARANCE,
    });
  });

  it("persists Single/Marker as a preview preference without dirtying or adding undo history", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-nesting-scope-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-09-28T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      const state = root.querySelector<HTMLElement>("#project-persistence-state")!;
      expect(state.dataset.state).toBe("saved");
      expect(root.querySelector<HTMLButtonElement>("#undo-pattern")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#redo-pattern")!.disabled).toBe(true);
      clickId(root, "view-fabric");
      root.querySelector<HTMLButtonElement>("#nest-marker")!.click();
      expect(root.querySelector<HTMLButtonElement>("#nest-marker")!.getAttribute("aria-pressed")).toBe("true");
      expect(state.dataset.state).toBe("saved");
      expect(root.querySelector<HTMLButtonElement>("#undo-pattern")!.disabled).toBe(true);
      expect(root.querySelector<HTMLButtonElement>("#redo-pattern")!.disabled).toBe(true);

      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.design.workspace.nestScope).toBe("marker"));
      expect(state.dataset.state).toBe("saved");
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 15_000);

  it("shows the revision-bound production pack as unavailable without a saved local style", () => {
    let productionPackClick: EventListener | null = null;
    const originalAddEventListener = HTMLElement.prototype.addEventListener;
    const addEventListener = vi.spyOn(HTMLElement.prototype, "addEventListener").mockImplementation(function (
      this: HTMLElement,
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) {
      if (this.id === "production-pack-host" && type === "click" && typeof listener === "function") {
        productionPackClick = listener;
      }
      originalAddEventListener.call(this, type, listener, options);
    });
    const root = mount();
    addEventListener.mockRestore();
    const panel = root.querySelector("#production-pack-host")!;
    expect(panel.textContent).toContain("Open a saved local style");
    expect(root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.disabled).toBe(true);
    expect(root.querySelector<HTMLSelectElement>("#production-pack-preset")!.disabled).toBe(true);
    root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const unavailableDownload = document.createElement("button");
    unavailableDownload.dataset.productionPackDownload = "pdf";
    panel.append(unavailableDownload);
    unavailableDownload.click();
    const unavailableTableControl = document.createElement("button");
    unavailableTableControl.dataset.packTableScroll = "end";
    panel.append(unavailableTableControl);
    unavailableTableControl.click();
    const unrelatedClick = document.createElement("button");
    panel.append(unrelatedClick);
    unrelatedClick.click();
    productionPackClick!({ target: document.createTextNode("not an element") } as unknown as Event);
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
  });

  it("generates the production pack from the current saved revision, applies presets, and rejects a later revision", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-production-pack-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-01T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      const generate = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!;
      generate().click();
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());
      const originalHead = workflow.snapshot.activeStyle.revisionHeadId!;
      expect(root.querySelector(".tech-pack-ready")!.getAttribute("data-revision-id")).toBe(originalHead);
      expect(root.querySelector('[data-pack-section="materials-bom"]')).not.toBeNull();

      const preset = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      preset.value = "measurements-qa";
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector(".tech-pack-ready")).toBeNull();
      expect(root.querySelector('#production-pack-host [role="alert"]')?.textContent).toContain("Section selection changed");
      generate().click();
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());
      expect(root.querySelector('[data-pack-section="measurements-qa"]')).not.toBeNull();
      expect(root.querySelector('[data-pack-section="materials-bom"]')).toBeNull();

      const tableWrap = root.querySelector<HTMLDivElement>(".tech-pack-open-table-wrap")!;
      Object.defineProperty(tableWrap, "scrollWidth", { configurable: true, value: 560 });
      Object.defineProperty(tableWrap, "clientWidth", { configurable: true, value: 300 });
      tableWrap.scrollLeft = 42;
      root.querySelector<HTMLButtonElement>('[data-pack-table-scroll="start"]')!.click();
      expect(tableWrap.scrollLeft).toBe(0);
      root.querySelector<HTMLButtonElement>('[data-pack-table-scroll="end"]')!.click();
      expect(tableWrap.scrollLeft).toBe(260);
      Object.defineProperty(tableWrap, "scrollWidth", { configurable: true, value: 100 });
      Object.defineProperty(tableWrap, "clientWidth", { configurable: true, value: 300 });
      root.querySelector<HTMLButtonElement>('[data-pack-table-scroll="end"]')!.click();
      expect(tableWrap.scrollLeft).toBe(0);

      const current = workflow.snapshot.activeStyle.techPack;
      const currentName = current.cover.styleName;
      await workflow.saveActiveTechPack({
        ...current,
        cover: {
          ...current.cover,
          styleName: {
            ...currentName,
            value: "Synthetic UIQ-10 review fixture",
            provenance: "USER_CAPTURED",
            evidenceStatus: "UNCONFIRMED",
            validationStatus: "VALID",
            method: "synthetic UIQ-10 test value",
            capturedBy: "S776 integration test",
            capturedAt: "2026-10-01T12:00:00.000Z",
            unresolvedReason: null,
            nextAction: null,
          },
        },
      });
      expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(originalHead);
      window.dispatchEvent(new Event("focus"));
      await vi.waitFor(() => expect(root.querySelector('#production-pack-host [role="alert"]')?.textContent)
        .toContain("changed while this tab was inactive"));
      expect(root.querySelector(".tech-pack-ready")).toBeNull();
      expect(generate().disabled).toBe(true);
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 20_000);

  it("previews an editable numeric package without saving, then explicitly applies it as a DRAFT revision", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-tech-pack-import-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-13T09:10:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      expect(workflow.snapshot.activeStyle.recipeId).toBe("tee");
      await addSyntheticNumericQaAndScopedReview(workflow);
      const baseHeadId = workflow.snapshot.activeStyle.revisionHeadId!;
      const baseRevisionNumber = workflow.snapshot.activeStyle.techPack.revisionNumber;
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("REVIEW");
      expect(workflow.snapshot.activeStyle.techPack.approval.scopeFieldIds).toEqual([
        workflow.snapshot.activeStyle.techPack.cover.styleName.fieldId,
      ]);

      mountApp(root, { projectWorkflow: workflow });
      selectTechPackImport(root, "synthetic-tee.techpack.zip", await syntheticChangedPack(workflow));
      const reviewHost = root.querySelector<HTMLDivElement>("#production-pack-import-review-host")!;
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("52.375"));
      expect(reviewHost.textContent).toContain("52.25");
      expect(reviewHost.textContent).toContain("actualValue");
      expect(reviewHost.textContent).toContain("REVIEW");
      expect(reviewHost.textContent).toContain("cover.styleName");
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(baseHeadId);
      expect(workflow.snapshot.activeStyle.techPack.pomData?.sampleQaRounds[0]?.readings[0]?.actualValue).toBe(52.25);
      expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).not.toBeNull();

      const diffRegion = reviewHost.querySelector<HTMLDivElement>(".tech-pack-import-table-wrap")!;
      const keyboardEvent = (key: string): KeyboardEvent => new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      Object.defineProperty(diffRegion, "clientWidth", { configurable: true, value: 0 });
      Object.defineProperty(diffRegion, "scrollWidth", { configurable: true, value: 0 });
      const noOverflowArrow = keyboardEvent("ArrowRight");
      diffRegion.dispatchEvent(noOverflowArrow);
      expect(diffRegion.scrollLeft).toBe(0);
      expect(noOverflowArrow.defaultPrevented).toBe(false);
      Object.defineProperty(diffRegion, "clientWidth", { configurable: true, value: 300 });
      Object.defineProperty(diffRegion, "scrollWidth", { configurable: true, value: 520 });
      diffRegion.dispatchEvent(keyboardEvent("ArrowRight"));
      expect(diffRegion.scrollLeft).toBe(220);
      diffRegion.dispatchEvent(keyboardEvent("ArrowLeft"));
      expect(diffRegion.scrollLeft).toBe(0);
      const leftAtStart = keyboardEvent("ArrowLeft");
      diffRegion.dispatchEvent(leftAtStart);
      expect(leftAtStart.defaultPrevented).toBe(false);
      diffRegion.dispatchEvent(keyboardEvent("ArrowDown"));
      reviewHost.dispatchEvent(keyboardEvent("ArrowRight"));
      const textEventTarget = document.createTextNode("keyboard target guard");
      Object.defineProperty(textEventTarget, "closest", { configurable: true, value: () => null });
      reviewHost.append(textEventTarget);
      textEventTarget.dispatchEvent(keyboardEvent("ArrowRight"));
      textEventTarget.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      textEventTarget.remove();

      reviewHost.querySelector<HTMLButtonElement>('[data-production-pack-import-action="apply"]')!.click();
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("Saved"));
      expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(baseHeadId);
      expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBe(baseRevisionNumber + 1);
      expect(workflow.snapshot.activeStyle.techPack.pomData?.sampleQaRounds[0]?.readings[0]?.actualValue).toBe(52.375);
      expect(workflow.snapshot.activeStyle.techPack.approval).toMatchObject({ state: "DRAFT", scopeFieldIds: [], revisionId: null });
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 25_000);

  it("invalidates a reviewed package when the saved head moves before explicit apply", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-tech-pack-import-race-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-13T09:20:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      await addSyntheticNumericQaAndScopedReview(workflow);
      const baseHeadId = workflow.snapshot.activeStyle.revisionHeadId!;
      mountApp(root, { projectWorkflow: workflow });
      selectTechPackImport(root, "synthetic-race.techpack.zip", await syntheticChangedPack(workflow));
      const reviewHost = root.querySelector<HTMLDivElement>("#production-pack-import-review-host")!;
      await vi.waitFor(() => expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).not.toBeNull());

      const current = workflow.snapshot.activeStyle.techPack;
      const round = current.pomData!.sampleQaRounds[0]!;
      await workflow.saveActiveTechPack({
        ...current,
        pomData: {
          ...current.pomData!,
          sampleQaRounds: [{
            ...round,
            readings: [{ ...round.readings[0]!, actualValue: 53.25 }],
          }],
        },
      });
      reviewHost.querySelector<HTMLButtonElement>('[data-production-pack-import-action="apply"]')?.click();
      await vi.waitFor(() => expect(reviewHost.textContent).toMatch(/changed after preview|Select the package again/));
      expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(baseHeadId);
      expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBe(3);
      expect(workflow.snapshot.activeStyle.techPack.pomData?.sampleQaRounds[0]?.readings[0]?.actualValue).toBe(53.25);
      expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).toBeNull();
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 25_000);

  it("invalidates a reviewed package when a project-manager update observes a changed saved head", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-tech-pack-import-observer-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-13T09:22:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      await addSyntheticNumericQaAndScopedReview(workflow);
      mountApp(root, { projectWorkflow: workflow });
      const reviewHost = root.querySelector<HTMLDivElement>("#production-pack-import-review-host")!;
      const beforeImport = workflow.snapshot.activeStyle.techPack;
      const beforeImportRound = beforeImport.pomData!.sampleQaRounds[0]!;
      await workflow.saveActiveTechPack({
        ...beforeImport,
        pomData: {
          ...beforeImport.pomData!,
          sampleQaRounds: [{ ...beforeImportRound, readings: [{ ...beforeImportRound.readings[0]!, actualValue: 54.125 }] }],
        },
      });
      root.querySelector("#project-manager-host")!.append(document.createTextNode("saved project update before import"));
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("saved style revision or its review scope changed"));
      selectTechPackImport(root, "synthetic-observer.techpack.zip", await syntheticChangedPack(workflow));
      await vi.waitFor(() => expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).not.toBeNull());

      const current = workflow.snapshot.activeStyle.techPack;
      const round = current.pomData!.sampleQaRounds[0]!;
      await workflow.saveActiveTechPack({
        ...current,
        pomData: {
          ...current.pomData!,
          sampleQaRounds: [{ ...round, readings: [{ ...round.readings[0]!, actualValue: 54.25 }] }],
        },
      });
      root.querySelector("#project-manager-host")!.append(document.createTextNode("saved project update"));
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("saved style revision or scoped approval changed after preview"));
      expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).toBeNull();
      expect(workflow.snapshot.activeStyle.techPack.pomData?.sampleQaRounds[0]?.readings[0]?.actualValue).toBe(54.25);
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 25_000);

  it("ignores superseded import work while reading the head, file, preview, and final head", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-tech-pack-import-cancel-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-13T09:24:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      await addSyntheticNumericQaAndScopedReview(workflow);
      mountApp(root, { projectWorkflow: workflow });
      const reviewHost = root.querySelector<HTMLDivElement>("#production-pack-import-review-host")!;
      const packageBytes = await syntheticChangedPack(workflow);
      const brokenBytes = new Uint8Array([80, 75, 3, 4]);
      const expectReplacementError = async (): Promise<void> => {
        await vi.waitFor(() => expect(reviewHost.querySelector('[role="alert"]')?.textContent).toContain("ZIP"));
      };
      const flushPendingWork = async (): Promise<void> => {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      };
      const originalLoad = workflow.repository.loadProject.bind(workflow.repository);

      const headGate = deferredS777<Awaited<ReturnType<typeof workflow.repository.loadProject>>>();
      const headStarted = deferredS777<void>();
      const delayedHead = vi.spyOn(workflow.repository, "loadProject").mockImplementationOnce(async () => {
        headStarted.resolve(undefined);
        return await headGate.promise;
      });
      selectTechPackImport(root, "waiting-for-head.techpack.zip", packageBytes);
      await headStarted.promise;
      selectTechPackImport(root, "replacement-head-error.techpack.zip", brokenBytes);
      await expectReplacementError();
      headGate.resolve(workflow.snapshot);
      await flushPendingWork();
      expect(reviewHost.querySelector('[role="alert"]')?.textContent).toContain("ZIP");
      delayedHead.mockRestore();

      const fileGate = deferredS777<ArrayBuffer>();
      const fileStarted = deferredS777<void>();
      selectTechPackImport(root, "waiting-for-file.techpack.zip", packageBytes, packageBytes.byteLength, async () => {
        fileStarted.resolve(undefined);
        return await fileGate.promise;
      });
      await fileStarted.promise;
      selectTechPackImport(root, "replacement-file-error.techpack.zip", brokenBytes);
      await expectReplacementError();
      fileGate.resolve(packageBytes.slice().buffer as ArrayBuffer);
      await flushPendingWork();
      expect(reviewHost.querySelector('[role="alert"]')?.textContent).toContain("ZIP");

      const previewGate = deferredS777<Awaited<ReturnType<typeof productionPackOutput.previewProductionPackImport>>>();
      const previewStarted = deferredS777<Awaited<ReturnType<typeof productionPackOutput.previewProductionPackImport>>>();
      const originalPreview = productionPackOutput.previewProductionPackImport.bind(productionPackOutput);
      const delayedPreview = vi.spyOn(productionPackOutput, "previewProductionPackImport").mockImplementationOnce(async (options) => {
        const preview = await originalPreview(options);
        previewStarted.resolve(preview);
        return await previewGate.promise;
      });
      selectTechPackImport(root, "waiting-for-preview.techpack.zip", packageBytes);
      const pendingPreview = await previewStarted.promise;
      selectTechPackImport(root, "replacement-preview-error.techpack.zip", brokenBytes);
      await expectReplacementError();
      previewGate.resolve(pendingPreview);
      await flushPendingWork();
      expect(reviewHost.querySelector('[role="alert"]')?.textContent).toContain("ZIP");
      delayedPreview.mockRestore();

      const finalHeadGate = deferredS777<Awaited<ReturnType<typeof workflow.repository.loadProject>>>();
      const finalHeadStarted = deferredS777<void>();
      let loadCount = 0;
      const delayedFinalHead = vi.spyOn(workflow.repository, "loadProject").mockImplementation(async (projectId) => {
        loadCount += 1;
        if (loadCount === 2) {
          finalHeadStarted.resolve(undefined);
          return await finalHeadGate.promise;
        }
        return await originalLoad(projectId);
      });
      selectTechPackImport(root, "waiting-for-final-head.techpack.zip", packageBytes);
      await finalHeadStarted.promise;
      selectTechPackImport(root, "replacement-final-head-error.techpack.zip", brokenBytes);
      await expectReplacementError();
      finalHeadGate.resolve(workflow.snapshot);
      await flushPendingWork();
      expect(reviewHost.querySelector('[role="alert"]')?.textContent).toContain("ZIP");
      delayedFinalHead.mockRestore();

      const failedHeadGate = deferredS777<Awaited<ReturnType<typeof workflow.repository.loadProject>>>();
      const failedHeadStarted = deferredS777<void>();
      const delayedFailedHead = vi.spyOn(workflow.repository, "loadProject").mockImplementationOnce(async () => {
        failedHeadStarted.resolve(undefined);
        return await failedHeadGate.promise;
      });
      selectTechPackImport(root, "waiting-before-reader-error.techpack.zip", packageBytes);
      await failedHeadStarted.promise;
      selectTechPackImport(root, "replacement-reader-error.techpack.zip", brokenBytes);
      await expectReplacementError();
      failedHeadGate.reject(new Error("superseded reader failure"));
      await flushPendingWork();
      expect(reviewHost.querySelector('[role="alert"]')?.textContent).toContain("ZIP");
      delayedFailedHead.mockRestore();

      const originalHead = workflow.snapshot.activeStyle.revisionHeadId;
      selectTechPackImport(root, "apply-waiting-for-head.techpack.zip", packageBytes);
      await vi.waitFor(() => expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).not.toBeNull());
      const applyHeadGate = deferredS777<Awaited<ReturnType<typeof workflow.repository.loadProject>>>();
      const applyHeadStarted = deferredS777<void>();
      const delayedApplyHead = vi.spyOn(workflow.repository, "loadProject").mockImplementationOnce(async () => {
        applyHeadStarted.resolve(undefined);
        return await applyHeadGate.promise;
      });
      reviewHost.querySelector<HTMLButtonElement>('[data-production-pack-import-action="apply"]')!.click();
      await applyHeadStarted.promise;
      selectTechPackImport(root, "replacement-apply-error.techpack.zip", brokenBytes);
      await expectReplacementError();
      applyHeadGate.resolve(workflow.snapshot);
      await flushPendingWork();
      expect(reviewHost.querySelector('[role="alert"]')?.textContent).toContain("ZIP");
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(originalHead);
      delayedApplyHead.mockRestore();

      const saveGate = deferredS777<typeof workflow.snapshot>();
      const saveStarted = deferredS777<void>();
      const delayedSave = vi.spyOn(workflow, "saveActiveTechPack").mockImplementationOnce(async () => {
        saveStarted.resolve(undefined);
        return await saveGate.promise;
      });
      selectTechPackImport(root, "apply-waiting-for-save.techpack.zip", packageBytes);
      await vi.waitFor(() => expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).not.toBeNull());
      reviewHost.querySelector<HTMLButtonElement>('[data-production-pack-import-action="apply"]')!.click();
      await saveStarted.promise;
      selectTechPackImport(root, "replacement-save-error.techpack.zip", brokenBytes);
      await expectReplacementError();
      saveGate.reject(new Error("superseded save failure"));
      await flushPendingWork();
      expect(reviewHost.querySelector('[role="alert"]')?.textContent).toContain("ZIP");
      expect(reviewHost.textContent).not.toContain("Apply could not be confirmed");
      delayedSave.mockRestore();
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 30_000);

  it("invalidates changed saved review scope and reports current and unknown history-read failures", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-tech-pack-import-scope-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-13T09:26:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      await addSyntheticNumericQaAndScopedReview(workflow);
      mountApp(root, { projectWorkflow: workflow });
      const reviewHost = root.querySelector<HTMLDivElement>("#production-pack-import-review-host")!;
      const bytes = await syntheticChangedPack(workflow);
      const original = workflow.snapshot;
      const changedApprovalSnapshot = {
        ...original,
        activeStyle: {
          ...original.activeStyle,
          techPack: {
            ...original.activeStyle.techPack,
            approval: {
              ...original.activeStyle.techPack.approval,
              scopeFieldIds: [...original.activeStyle.techPack.approval.scopeFieldIds, "cover.styleCode"],
            },
          },
        },
      } as typeof workflow.snapshot;

      const beforeReview = vi.spyOn(workflow.repository, "loadProject").mockResolvedValueOnce(changedApprovalSnapshot);
      const firstRead = vi.fn(async () => bytes.slice().buffer as ArrayBuffer);
      selectTechPackImport(root, "changed-scope-before-review.techpack.zip", bytes, bytes.byteLength, firstRead);
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("changed before package review"));
      expect(firstRead).not.toHaveBeenCalled();
      beforeReview.mockRestore();

      const originalLoad = workflow.repository.loadProject.bind(workflow.repository);
      let loadCount = 0;
      const whileChecking = vi.spyOn(workflow.repository, "loadProject").mockImplementation(async (projectId) => {
        loadCount += 1;
        return loadCount === 1 ? await originalLoad(projectId) : changedApprovalSnapshot;
      });
      selectTechPackImport(root, "changed-scope-during-review.techpack.zip", bytes);
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("changed while this package was being checked"));
      expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).toBeNull();
      whileChecking.mockRestore();

      const readError = vi.spyOn(workflow.repository, "loadProject").mockRejectedValueOnce(new Error("Local revision history is unavailable."));
      selectTechPackImport(root, "history-error.techpack.zip", bytes);
      await vi.waitFor(() => expect(reviewHost.querySelector('[role="alert"]')?.textContent).toContain("Local revision history is unavailable."));
      readError.mockRestore();

      const unknownError = vi.spyOn(workflow.repository, "loadProject").mockRejectedValueOnce("untyped history error");
      selectTechPackImport(root, "unknown-history-error.techpack.zip", bytes);
      await vi.waitFor(() => expect(reviewHost.querySelector('[role="alert"]')?.textContent)
        .toContain("could not be checked against local revision history"));
      unknownError.mockRestore();

      let finalReadCount = 0;
      const missingFinalHead = {
        ...workflow.snapshot,
        activeStyle: { ...workflow.snapshot.activeStyle, revisionHeadId: null },
      } as typeof workflow.snapshot;
      const failedFinalRead = vi.spyOn(workflow.repository, "loadProject").mockImplementation(async (projectId) => {
        finalReadCount += 1;
        if (finalReadCount === 2) return missingFinalHead;
        return await originalLoad(projectId);
      });
      selectTechPackImport(root, "final-history-error.techpack.zip", bytes);
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("This style has no saved revision head."));
      expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).toBeNull();
      failedFinalRead.mockRestore();
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 30_000);

  it("rechecks the head before apply, contains failed saves, and ignores a disposed completion", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-tech-pack-import-apply-guards-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-13T09:28:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      await addSyntheticNumericQaAndScopedReview(workflow);
      mountApp(root, { projectWorkflow: workflow });
      const reviewHost = root.querySelector<HTMLDivElement>("#production-pack-import-review-host")!;
      const pack = async (name: string): Promise<void> => {
        selectTechPackImport(root, name, await syntheticChangedPack(workflow));
        await vi.waitFor(() => expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).not.toBeNull());
      };
      const baseHead = workflow.snapshot.activeStyle.revisionHeadId;
      const missingFreshHead = {
        ...workflow.snapshot,
        activeStyle: { ...workflow.snapshot.activeStyle, revisionHeadId: null },
      } as typeof workflow.snapshot;

      await pack("fresh-head-check.techpack.zip");
      const freshHead = vi.spyOn(workflow.repository, "loadProject").mockResolvedValueOnce(missingFreshHead);
      const saveNotAttempted = vi.spyOn(workflow, "saveActiveTechPack");
      reviewHost.querySelector<HTMLButtonElement>('[data-production-pack-import-action="apply"]')!.click();
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("No apply was attempted"));
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(baseHead);
      expect(saveNotAttempted).not.toHaveBeenCalled();
      freshHead.mockRestore();
      saveNotAttempted.mockRestore();

      await pack("invalid-saved-context.techpack.zip");
      const invalidSave = vi.spyOn(workflow, "saveActiveTechPack").mockResolvedValueOnce(missingFreshHead);
      reviewHost.querySelector<HTMLButtonElement>('[data-production-pack-import-action="apply"]')!.click();
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("Saved"));
      expect(root.querySelector("#production-pack-host")?.textContent).toContain("no saved revision head");
      invalidSave.mockRestore();

      await pack("save-error.techpack.zip");
      const failedSave = vi.spyOn(workflow, "saveActiveTechPack").mockRejectedValueOnce(new Error("local write failed"));
      reviewHost.querySelector<HTMLButtonElement>('[data-production-pack-import-action="apply"]')!.click();
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("Apply could not be confirmed"));
      expect(reviewHost.textContent).toContain("local write failed");
      failedSave.mockRestore();

      await pack("unknown-save-error.techpack.zip");
      const unknownSave = vi.spyOn(workflow, "saveActiveTechPack").mockRejectedValueOnce("untyped local write error");
      reviewHost.querySelector<HTMLButtonElement>('[data-production-pack-import-action="apply"]')!.click();
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("The save path returned an unknown error."));
      unknownSave.mockRestore();

      await pack("disposed-save.techpack.zip");
      const savedGate = deferredS777<typeof workflow.snapshot>();
      const savedStarted = deferredS777<void>();
      const delayedSave = vi.spyOn(workflow, "saveActiveTechPack").mockImplementationOnce(async () => {
        savedStarted.resolve(undefined);
        return await savedGate.promise;
      });
      reviewHost.querySelector<HTMLButtonElement>('[data-production-pack-import-action="apply"]')!.click();
      await savedStarted.promise;
      mount();
      savedGate.resolve(workflow.snapshot);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(reviewHost.textContent).toContain("Saving the reviewed changes");
      expect(reviewHost.textContent).not.toContain("Saved");
      delayedSave.mockRestore();
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 30_000);

  it("rejects oversized packages before reading and asks for a saved local style", async () => {
    const root = mount();
    const readFile = vi.fn(async () => new ArrayBuffer(1));
    const importHost = root.querySelector<HTMLDivElement>("#production-pack-import-review-host")!;
    importHost.dispatchEvent(new Event("change"));
    const input = importHost.querySelector<HTMLInputElement>("[data-production-pack-import-file]")!;
    Object.defineProperty(input, "files", { configurable: true, value: [] as unknown as FileList });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(importHost.textContent).toContain("No package selected.");
    const unexpectedApply = document.createElement("button");
    unexpectedApply.dataset.productionPackImportAction = "apply";
    importHost.append(unexpectedApply);
    unexpectedApply.click();
    unexpectedApply.remove();
    selectTechPackImport(root, "oversized.techpack.zip", new Uint8Array([1]), PRODUCTION_PACK_ARCHIVE_LIMIT + 1, readFile);
    await vi.waitFor(() => expect(root.querySelector("#production-pack-import-review-host")?.textContent)
      .toContain("256 MiB compressed archive limit"));
    expect(readFile).not.toHaveBeenCalled();

    selectTechPackImport(root, "without-style.techpack.zip", new Uint8Array([1]), 1, readFile);
    await vi.waitFor(() => expect(root.querySelector("#production-pack-import-review-host")?.textContent)
      .toContain("Open a saved local style"));
    expect(readFile).not.toHaveBeenCalled();
  });

  it("keeps a candidate with a sample round outside immutable history read-only", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-tech-pack-import-semantic-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-13T09:25:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      await addSyntheticNumericQaAndScopedReview(workflow);
      const baseHeadId = workflow.snapshot.activeStyle.revisionHeadId;
      mountApp(root, { projectWorkflow: workflow });
      selectTechPackImport(root, "invalid-sample-target.techpack.zip",
        await syntheticChangedPack(workflow, { invalidSampleTarget: true }));
      const reviewHost = root.querySelector<HTMLDivElement>("#production-pack-import-review-host")!;
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("existing revision in this style's immutable history"));
      expect(reviewHost.textContent).toContain("INVALID");
      expect(reviewHost.textContent).toContain("52.375");
      expect(reviewHost.querySelector('[data-production-pack-import-action="apply"]')).toBeNull();

      const unexpectedApply = document.createElement("button");
      unexpectedApply.dataset.productionPackImportAction = "apply";
      reviewHost.append(unexpectedApply);
      unexpectedApply.click();
      await Promise.resolve();
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(baseHeadId);
      expect(workflow.snapshot.activeStyle.techPack.pomData?.sampleQaRounds[0]?.readings[0]?.actualValue).toBe(52.25);
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 25_000);

  it("shows a malformed-package correction and invalidates preview when the fresh head cannot be verified", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-tech-pack-import-invalid-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-13T09:30:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      const baseHeadId = workflow.snapshot.activeStyle.revisionHeadId;
      selectTechPackImport(root, "broken.techpack.zip", new Uint8Array([80, 75, 3, 4]));
      const reviewHost = root.querySelector<HTMLDivElement>("#production-pack-import-review-host")!;
      await vi.waitFor(() => expect(reviewHost.querySelector('[role="alert"]')?.textContent)
        .toContain("ZIP"));
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(baseHeadId);

      const unresolvedHead = {
        ...workflow.snapshot,
        activeStyle: { ...workflow.snapshot.activeStyle, revisionHeadId: null },
      } as typeof workflow.snapshot;
      const freshLoad = vi.spyOn(workflow.repository, "loadProject").mockResolvedValue(unresolvedHead);
      const readFile = vi.fn(async () => new ArrayBuffer(1));
      selectTechPackImport(root, "unverified-head.techpack.zip", new Uint8Array([1]), 1, readFile);
      await vi.waitFor(() => expect(reviewHost.querySelector('[role="alert"]')?.textContent)
        .toContain("saved revision head"));
      expect(readFile).not.toHaveBeenCalled();
      freshLoad.mockRestore();

      const internals = workflow as unknown as { loaded: typeof workflow.snapshot };
      internals.loaded = {
        ...workflow.snapshot,
        activeStyle: { ...workflow.snapshot.activeStyle, revisionHeadId: null },
      };
      selectTechPackImport(root, "missing-head.techpack.zip", new Uint8Array([1]), 1, readFile);
      await vi.waitFor(() => expect(reviewHost.textContent).toContain("no saved revision head"));
      expect(readFile).not.toHaveBeenCalled();
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 20_000);

  it("keeps malformed or mismatched saved revision identities unavailable", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-production-pack-invalid-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-01T12:00:00.000Z",
    });
    const base = workflow.snapshot;
    const mutableWorkflow = workflow as unknown as { loaded: typeof base };
    const cases: Array<{ name: string; loaded: typeof base; message: string }> = [
      {
        name: "missing head",
        loaded: { ...base, activeStyle: { ...base.activeStyle, revisionHeadId: null } },
        message: "no saved revision head",
      },
      {
        name: "missing revision",
        loaded: { ...base, styleRevisions: [] },
        message: "no verified current tech-pack snapshot",
      },
      {
        name: "unsupported snapshot version",
        loaded: {
          ...base,
          styleRevisions: base.styleRevisions.map((revision) => ({
            ...revision,
            payload: { ...revision.payload, payloadVersion: 1 },
          })) as unknown as typeof base.styleRevisions,
        },
        message: "no verified current tech-pack snapshot",
      },
      {
        name: "revision style identity",
        loaded: {
          ...base,
          styleRevisions: base.styleRevisions.map((revision, index) => index === 0
            ? { ...revision, styleId: "00000000-0000-4000-8000-000000000001" }
            : revision),
        },
        message: "identities do not match",
      },
      {
        name: "record revision identity",
        loaded: {
          ...base,
          activeStyle: {
            ...base.activeStyle,
            techPack: { ...base.activeStyle.techPack, revisionId: "00000000-0000-4000-8000-000000000002" },
          },
        },
        message: "identities do not match",
      },
    ];
    try {
      for (const [index, scenario] of cases.entries()) {
        mutableWorkflow.loaded = scenario.loaded;
        const root = document.createElement("div");
        document.body.append(root);
        mountApp(root, { projectWorkflow: workflow });
        expect(root.querySelector("#production-pack-host")?.textContent, scenario.name).toContain(scenario.message);
        expect(root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')?.disabled, scenario.name).toBe(true);
        root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!
          .dispatchEvent(new MouseEvent("click", { bubbles: true }));
        const unavailableDownload = document.createElement("button");
        unavailableDownload.dataset.productionPackDownload = "pdf";
        root.querySelector("#production-pack-host")!.append(unavailableDownload);
        unavailableDownload.click();
        root.remove();
        mutableWorkflow.loaded = base;
        if (index < cases.length - 1) await Promise.resolve();
      }
    } finally {
      mutableWorkflow.loaded = base;
      workflow.close();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 20_000);

  it("updates section selection only for valid controls and retains focus through rerender", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-production-pack-sections-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-01T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      const panel = root.querySelector<HTMLElement>("#production-pack-host")!;
      const preset = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      preset.value = "not-a-preset";
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector<HTMLSelectElement>("#production-pack-preset")?.value).toBe("");

      preset.focus();
      preset.value = "materials-construction";
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      expect(document.activeElement).toBe(root.querySelector("#production-pack-preset"));
      expect(root.querySelector('[data-pack-section-toggle="construction"]')).not.toBeNull();
      expect(root.querySelector<HTMLInputElement>('[data-pack-section-toggle="measurements-qa"]')?.checked).toBe(false);

      preset.value = "measurements-qa";
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      const addArtwork = root.querySelector<HTMLInputElement>('[data-pack-section-toggle="artwork"]')!;
      addArtwork.checked = true;
      addArtwork.focus();
      addArtwork.dispatchEvent(new Event("change", { bubbles: true }));
      expect(document.activeElement).toBe(root.querySelector('[data-pack-section-toggle="artwork"]'));
      expect(root.querySelector('#production-pack-host [role="alert"]')?.textContent).toContain("Section selection changed");

      const removeArtwork = root.querySelector<HTMLInputElement>('[data-pack-section-toggle="artwork"]')!;
      removeArtwork.checked = false;
      removeArtwork.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector<HTMLInputElement>('[data-pack-section-toggle="artwork"]')?.checked).toBe(false);

      const unrelatedInput = document.createElement("input");
      panel.append(unrelatedInput);
      unrelatedInput.dispatchEvent(new Event("change", { bubbles: true }));
      panel.dispatchEvent(new Event("change", { bubbles: true }));
      const textTarget = document.createTextNode("not an action element");
      panel.append(textTarget);
      panel.addEventListener("click", (event) => event.stopPropagation(), { once: true });
      textTarget.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      const unrelatedAction = document.createElement("button");
      unrelatedAction.dataset.productionPackAction = "unknown";
      panel.append(unrelatedAction);
      unrelatedAction.click();
      panel.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 20_000);

  it("includes referenced local artwork and reports missing or unreadable local files", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const assets = memoryArtworkStore();
    const assetId = "local-0123456789abcdef0123456789abcdef-png";
    const storedAsset: StoredArtworkAsset = {
      assetId,
      name: "synthetic-logo.png",
      mimeType: "image/png",
      blob: new NodeBlob(["synthetic local artwork bytes"], { type: "image/png" }) as unknown as Blob,
    };
    assets.records.set(assetId, storedAsset);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-production-pack-artwork-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-01T12:00:00.000Z",
      artworkStore: assets.store,
    });
    const style = workflow.snapshot.activeStyle;
    const design = style.design;
    const key = surfaceKey(style.recipeId, style.name);
    const nextSurface = surfaceAdd(design.surface, key, style.name, {
      id: "synthetic-logo",
      kind: "print",
      pieceRole: "front",
      widthCm: 5,
      heightCm: 5,
      transform: EMPTY_TRANSFORM,
      zOrder: 1,
      sourceName: "",
      assetId,
    });
    await workflow.saveActiveDesign({ ...design, surface: nextSurface });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets.store });
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());
      expect(root.querySelector(".tech-pack-ready")?.textContent).toContain("synthetic-logo.png");
      expect(root.querySelector(".tech-pack-ready")?.textContent).toContain("Revision-bound local artwork attachments");
      expect(root.querySelector(".tech-pack-ready")?.textContent).toContain("User-provided local artwork");

      assets.records.delete(assetId);
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')?.click();
      await vi.waitFor(() => expect(root.querySelector('#production-pack-host [role="status"]')?.textContent)
        .toContain("Local artwork"));
      expect(root.querySelector(".tech-pack-ready")).toBeNull();

      vi.mocked(assets.store.get).mockRejectedValueOnce("local profile unavailable");
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')?.click();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("Check the saved revision and local artwork, then retry."));

      const pendingAsset = deferred<StoredArtworkAsset | null>();
      vi.mocked(assets.store.get).mockReturnValueOnce(pendingAsset.promise);
      const beforePendingRead = vi.mocked(assets.store.get).mock.calls.length;
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(vi.mocked(assets.store.get).mock.calls.length).toBe(beforePendingRead + 1));
      const preset = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      preset.value = "measurements-qa";
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      pendingAsset.resolve(null);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      expect(root.querySelector('#production-pack-host [role="alert"]')?.textContent)
        .toContain("Section selection changed");

      assets.records.set(assetId, storedAsset);
      const completePreset = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      completePreset.value = "complete-pack";
      completePreset.dispatchEvent(new Event("change", { bubbles: true }));
      const detachedAssetRead = deferred<StoredArtworkAsset | null>();
      vi.mocked(assets.store.get).mockReturnValueOnce(detachedAssetRead.promise);
      const beforeDetachedAsset = vi.mocked(assets.store.get).mock.calls.length;
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(vi.mocked(assets.store.get).mock.calls.length).toBe(beforeDetachedAsset + 1));
      mountApp(root, { projectWorkflow: workflow, artworkAssetStore: assets.store });
      detachedAssetRead.resolve(storedAsset);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      expect(root.querySelector(".tech-pack-ready")).toBeNull();
      expect(root.querySelector("#production-pack-host")?.textContent).toContain("No preview has been generated");
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 25_000);

  it("resolves bundled artwork only from the local app origin and rejects failed or redirected reads", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const bundled = ARTWORK_CATALOG[0]!;
    const mutableImage = bundled.image as { localImageUrl: string };
    const originalImageUrl = mutableImage.localImageUrl;
    const styleName = "Bundled artwork review";
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-production-pack-bundled-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-01T12:00:00.000Z",
    });
    const style = workflow.snapshot.activeStyle;
    await workflow.saveActiveDesign({
      ...style.design,
      surface: surfaceAdd(style.design.surface, surfaceKey(style.recipeId, style.name), style.name, {
        id: "bundled-textile-study",
        kind: "print",
        pieceRole: "front",
        widthCm: 8,
        heightCm: 8,
        transform: EMPTY_TRANSFORM,
        zOrder: 1,
        sourceName: styleName,
        assetId: bundled.assetId,
      }),
    });
    const root = document.createElement("div");
    document.body.append(root);
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      url: "",
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    } as Response));
    try {
      mountApp(root, { projectWorkflow: workflow });
      const base = workflow.snapshot;
      const headId = base.activeStyle.revisionHeadId!;
      const head = base.styleRevisions.find((revision) => revision.revisionId === headId)!;
      const replaceHead = (revision: typeof head): typeof base => ({
        ...base,
        styleRevisions: base.styleRevisions.map((candidate) => candidate.revisionId === headId ? revision : candidate),
      });
      const unknownReferenceRevision = {
        ...head,
        payload: {
          ...head.payload,
          artwork: [{ assetId: "builtin-not-in-catalog", mimeType: "image/png", byteLength: 1, sha256: "a".repeat(64) }],
        },
      } as typeof head;
      const missingBundledRecord = vi.spyOn(workflow.repository, "loadProject")
        .mockResolvedValueOnce(replaceHead(unknownReferenceRevision));
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("not available as a bundled or local asset"));
      missingBundledRecord.mockRestore();

      const design = head.payload.design;
      const key = surfaceKey(base.activeStyle.recipeId, base.activeStyle.name);
      const malformedPlacementRevision = {
        ...head,
        payload: {
          ...head.payload,
          design: {
            ...design,
            surface: {
              ...design.surface,
              [key]: { styleName: base.activeStyle.name, placements: ["non-object raw placement"] },
            },
          },
        },
      } as typeof head;
      const malformedPlacement = vi.spyOn(workflow.repository, "loadProject")
        .mockResolvedValueOnce(replaceHead(malformedPlacementRevision));
      mutableImage.localImageUrl = `${window.location.origin}/bundled-artwork.jpg`;
      vi.stubGlobal("fetch", fetchMock);
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("The saved style revision is invalid or has no supported tech-pack snapshot."));
      malformedPlacement.mockRestore();

      const fetchCountBeforeOriginCheck = fetchMock.mock.calls.length;
      mutableImage.localImageUrl = "https://remote.invalid/artwork.jpg";
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("not available from this app's local origin"));
      expect(fetchMock).toHaveBeenCalledTimes(fetchCountBeforeOriginCheck);

      mutableImage.localImageUrl = `${window.location.origin}/bundled-artwork.jpg`;
      fetchMock.mockImplementationOnce(async () => ({
        ok: false,
        status: 503,
        url: "",
        arrayBuffer: async () => new ArrayBuffer(0),
      } as Response));
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("could not be read (HTTP 503)"));

      fetchMock.mockImplementationOnce(async () => ({
        ok: true,
        status: 200,
        url: "https://remote.invalid/redirected-artwork.jpg",
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      } as Response));
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("redirected outside the local app origin"));

      fetchMock.mockImplementationOnce(async () => ({
        ok: true,
        status: 200,
        url: "",
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      } as Response));
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("does not match the saved revision"));
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      mutableImage.localImageUrl = originalImageUrl;
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 25_000);

  it("freezes approved local Tech Pack files only while the scoped revision binding stays current", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-tech-pack-freeze-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-13T12:00:00.000Z",
    });
    const initial = workflow.snapshot;
    const revisionId = initial.activeStyle.revisionHeadId;
    if (!revisionId) throw new Error("The synthetic initial style has no saved revision.");
    const scopeFieldIds = [initial.activeStyle.techPack.cover.styleName.fieldId];
    await workflow.beginActiveTechPackReview("Synthetic S778 reviewer", scopeFieldIds, revisionId);
    await workflow.approveActiveTechPackReview("Synthetic S778 approver", revisionId);
    const approved = workflow.snapshot;
    const changed = {
      ...approved,
      activeStyle: {
        ...approved.activeStyle,
        techPack: {
          ...approved.activeStyle.techPack,
          approval: {
            ...approved.activeStyle.techPack.approval,
            scopeFieldIds: [...scopeFieldIds, approved.activeStyle.techPack.cover.styleCode.fieldId],
          },
        },
      },
    };
    const root = mount({ projectWorkflow: workflow });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      clickIfPresent(root, "welcome-skip");
      clickId(root, "journey-step-fit");
      const details = root.querySelector<HTMLDetailsElement>(".project-manager-details")!;
      if (!details.open) details.querySelector("summary")!.click();
      await vi.waitFor(() => expect(root.querySelector(".project-tech-pack-share")).not.toBeNull());
      const preset = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      preset.value = "measurements-qa";
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      const originalLoad = workflow.repository.loadProject.bind(workflow.repository);
      const staleBeforeGeneration = vi.spyOn(workflow.repository, "loadProject").mockResolvedValueOnce(changed);
      root.querySelector<HTMLButtonElement>('[data-project-action="freeze-tech-pack-share"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent)
        .toContain("changed in another window"), { timeout: 20000 });
      expect(staleBeforeGeneration).toHaveBeenCalledOnce();
      expect(confirm).not.toHaveBeenCalled();
      staleBeforeGeneration.mockRestore();

      const missingFreshStyle = vi.spyOn(workflow.repository, "loadProject").mockResolvedValueOnce(null);
      root.querySelector<HTMLButtonElement>('[data-project-action="freeze-tech-pack-share"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent)
        .toContain("Open a saved local style"), { timeout: 20000 });
      expect(missingFreshStyle).toHaveBeenCalledOnce();
      expect(confirm).not.toHaveBeenCalled();
      missingFreshStyle.mockRestore();

      let reads = 0;
      const staleRead = vi.spyOn(workflow.repository, "loadProject").mockImplementation(async (projectId) => {
        reads += 1;
        return reads === 2 ? changed : originalLoad(projectId);
      });
      const freezeAction = root.querySelector<HTMLButtonElement>('[data-project-action="freeze-tech-pack-share"]');
      if (!freezeAction) throw new Error(`The approved share action did not render: share=${root.querySelector(".project-tech-pack-share")?.textContent} details=${root.querySelector(".project-manager-details")?.outerHTML.slice(-1800)}`);
      freezeAction.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent)
        .toContain("changed while the frozen Tech Pack files were generating"), { timeout: 20000 });
      expect(reads).toBe(2);
      expect(confirm).not.toHaveBeenCalled();
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("APPROVED");
      staleRead.mockRestore();

      const completePreset = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      completePreset.value = "complete-pack";
      completePreset.dispatchEvent(new Event("change", { bubbles: true }));
      root.querySelector<HTMLButtonElement>('[data-project-action="freeze-tech-pack-share"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent)
        .toContain("Frozen 2 Tech Pack share files"), { timeout: 45000 });
      expect(confirm).toHaveBeenCalledOnce();
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("FROZEN_FOR_SHARE");
      const frozenShares = workflow.snapshot.exportManifests.filter((manifest) => manifest.schemaVersion === 3);
      expect(frozenShares).toHaveLength(1);
      expect(frozenShares[0].payload.selectedSections).toContain("artwork");
      expect(workflow.snapshot.activeStyle.techPack.approval.revisionId).toBe(revisionId);
    } finally {
      workflow.close();
      localStorage.clear();
    }
  }, 60000);

  it("fails closed when the approved share loses a valid current Tech Pack context before generation", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: `app-tech-pack-freeze-context-${Date.now()}`,
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-13T12:00:00.000Z",
    });
    const initial = workflow.snapshot;
    const revisionId = initial.activeStyle.revisionHeadId;
    if (!revisionId) throw new Error("The synthetic initial style has no saved revision.");
    const scopeFieldIds = [initial.activeStyle.techPack.cover.styleName.fieldId];
    await workflow.beginActiveTechPackReview("Synthetic S778 reviewer", scopeFieldIds, revisionId);
    await workflow.approveActiveTechPackReview("Synthetic S778 approver", revisionId);
    const approved = workflow.snapshot;
    const unapproved = {
      ...approved,
      activeStyle: {
        ...approved.activeStyle,
        techPack: {
          ...approved.activeStyle.techPack,
          approval: { ...approved.activeStyle.techPack.approval, state: "REVIEW" as const },
        },
      },
    };
    const missingRevision = { ...approved, styleRevisions: [] };
    const root = mount({ projectWorkflow: workflow });
    try {
      clickIfPresent(root, "welcome-skip");
      clickId(root, "journey-step-fit");
      const details = root.querySelector<HTMLDetailsElement>(".project-manager-details")!;
      if (!details.open) details.querySelector("summary")!.click();
      await vi.waitFor(() => expect(root.querySelector(".project-tech-pack-share")).not.toBeNull());
      const originalSnapshot = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(workflow), "snapshot")!.get!;
      const assertCallbackRejectsSnapshot = async (replacement: typeof approved, message: string): Promise<void> => {
        let reads = 0;
        Object.defineProperty(workflow, "snapshot", {
          configurable: true,
          get: () => ++reads === 1 ? originalSnapshot.call(workflow) : replacement,
        });
        try {
          root.querySelector<HTMLButtonElement>('[data-project-action="freeze-tech-pack-share"]')!.click();
        } finally {
          Reflect.deleteProperty(workflow, "snapshot");
        }
        await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent)
          .toContain(message), { timeout: 20000 });
      };
      await assertCallbackRejectsSnapshot(unapproved, "Approve the current saved Tech Pack revision");
      await assertCallbackRejectsSnapshot(missingRevision, "no verified current tech-pack snapshot");
    } finally {
      workflow.close();
      localStorage.clear();
    }
  }, 60000);

  it("discards stale generation work and rechecks ready previews after saved-state or tab changes", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-production-pack-freshness-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-01T12:00:00.000Z",
    });
    const base = workflow.snapshot;
    const changed = {
      ...base,
      activeStyle: {
        ...base.activeStyle,
        techPack: {
          ...base.activeStyle.techPack,
          approval: {
            ...base.activeStyle.techPack.approval,
            scopeFieldIds: [...base.activeStyle.techPack.approval.scopeFieldIds, "cover.styleCode"],
          },
        },
      },
    };
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      const originalLoadProject = workflow.repository.loadProject.bind(workflow.repository);
      const earlyRead = deferred<typeof base | null>();
      const earlyLoad = vi.spyOn(workflow.repository, "loadProject").mockReturnValueOnce(earlyRead.promise);
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(earlyLoad).toHaveBeenCalledTimes(1));
      const earlyPreset = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      earlyPreset.value = "measurements-qa";
      earlyPreset.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector("#production-pack-host")?.textContent).toContain("Section selection changed");
      earlyRead.resolve(base);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      expect(root.querySelector(".tech-pack-ready")).toBeNull();
      earlyLoad.mockRestore();

      const detachedRead = deferred<typeof base | null>();
      const detachedLoad = vi.spyOn(workflow.repository, "loadProject").mockReturnValueOnce(detachedRead.promise);
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(detachedLoad).toHaveBeenCalledTimes(1));
      mountApp(root, { projectWorkflow: workflow });
      detachedRead.resolve(base);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      expect(root.querySelector(".tech-pack-ready")).toBeNull();
      expect(root.querySelector("#production-pack-host")?.textContent).toContain("No preview has been generated");
      detachedLoad.mockRestore();

      const lateRead = deferred<typeof base | null>();
      let readCount = 0;
      const loadProject = vi.spyOn(workflow.repository, "loadProject").mockImplementation((projectId) => {
        readCount++;
        return readCount === 2 ? lateRead.promise : originalLoadProject(projectId);
      });
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(readCount).toBe(2));
      lateRead.resolve(changed);
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("review scope changed while the preview was generating"));
      expect(root.querySelector(".tech-pack-ready")).toBeNull();
      loadProject.mockRestore();

      mountApp(root, { projectWorkflow: workflow });
      const postOutputRead = deferred<typeof base | null>();
      let postOutputReadCount = 0;
      const postOutputLoad = vi.spyOn(workflow.repository, "loadProject").mockImplementation((projectId) => {
        postOutputReadCount++;
        return postOutputReadCount === 2 ? postOutputRead.promise : originalLoadProject(projectId);
      });
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(postOutputReadCount).toBe(2));
      const pendingPreset = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      pendingPreset.value = "measurements-qa";
      pendingPreset.dispatchEvent(new Event("change", { bubbles: true }));
      postOutputRead.resolve(base);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      expect(root.querySelector("#production-pack-host")?.textContent).toContain("Section selection changed");
      expect(root.querySelector(".tech-pack-ready")).toBeNull();
      postOutputLoad.mockRestore();

      mountApp(root, { projectWorkflow: workflow });
      const noCurrentProject = vi.spyOn(workflow.repository, "loadProject").mockResolvedValueOnce(null);
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("Open a saved local style"));
      noCurrentProject.mockRestore();

      mountApp(root, { projectWorkflow: workflow });
      const changedBeforeGeneration = vi.spyOn(workflow.repository, "loadProject").mockResolvedValueOnce(changed);
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("changed in another window"));
      changedBeforeGeneration.mockRestore();

      mountApp(root, { projectWorkflow: workflow });
      const readFailure = vi.spyOn(workflow.repository, "loadProject")
        .mockRejectedValueOnce(new Error("read-only local store"));
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("The production-pack preview could not be generated. read-only local store"));
      readFailure.mockRestore();

      mountApp(root, { projectWorkflow: workflow });
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());

      root.querySelector<HTMLElement>("#project-manager-host")!.setAttribute("data-recheck", "same-binding");
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());

      const mutableWorkflow = workflow as unknown as { loaded: typeof base };
      const missingHead = {
        ...base,
        activeStyle: { ...base.activeStyle, revisionHeadId: null },
      };
      mutableWorkflow.loaded = missingHead;
      root.querySelector<HTMLElement>("#project-persistence-state")!.textContent = "Current revision missing";
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("no saved revision head"));
      const invalidContextPreset = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      invalidContextPreset.value = "materials-construction";
      invalidContextPreset.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector("#production-pack-host")?.textContent).toContain("no saved revision head");
      mutableWorkflow.loaded = base;
      root.querySelector<HTMLElement>("#project-persistence-state")!.textContent = "Saved in this style";
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("saved style revision or its review scope changed"));
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());

      mutableWorkflow.loaded = changed;
      root.querySelector<HTMLElement>("#project-persistence-state")!.textContent = "Saved review scope changed";
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("saved style revision or its review scope changed"));
      expect(root.querySelector(".tech-pack-ready")).toBeNull();
      mutableWorkflow.loaded = base;
      root.querySelector<HTMLElement>("#project-persistence-state")!.textContent = "Saved in this style";
      await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
        .toContain("saved style revision or its review scope changed"));

      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());
      const freshRead = vi.spyOn(workflow.repository, "loadProject");
      window.dispatchEvent(new Event("focus"));
      await vi.waitFor(() => expect(freshRead).toHaveBeenCalledTimes(1));
      expect(root.querySelector(".tech-pack-ready")).not.toBeNull();

      const priorVisibility = Object.getOwnPropertyDescriptor(document, "visibilityState");
      try {
        Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
        const hiddenCallCount = freshRead.mock.calls.length;
        document.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
        expect(freshRead).toHaveBeenCalledTimes(hiddenCallCount);
        Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
        document.dispatchEvent(new Event("visibilitychange"));
        await vi.waitFor(() => expect(freshRead).toHaveBeenCalledTimes(hiddenCallCount + 1));
        freshRead.mockRejectedValueOnce(new Error("local revision store unavailable"));
        window.dispatchEvent(new Event("focus"));
        await vi.waitFor(() => expect(root.querySelector("#production-pack-host")?.textContent)
          .toContain("current saved revision could not be checked"));
      } finally {
        if (priorVisibility) Object.defineProperty(document, "visibilityState", priorVisibility);
        else Reflect.deleteProperty(document, "visibilityState");
      }
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
      const blockedDownload = document.createElement("button");
      blockedDownload.dataset.productionPackDownload = "pdf";
      root.querySelector("#production-pack-host")!.append(blockedDownload);
      blockedDownload.click();
      freshRead.mockRestore();
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 60_000);

  it("downloads both revision-matched outputs and blocks stale or unsupported downloads", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-production-pack-download-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-01T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    const originalUrl = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    const createUrl = vi.fn(() => "blob:synthetic-production-pack");
    const revokeUrl = vi.fn();
    const downloads: HTMLAnchorElement[] = [];
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this);
    });
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeUrl });
    try {
      mountApp(root, { projectWorkflow: workflow });
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());

      for (const [kind, expectedName] of [
        ["pdf", "production-pack.pdf"],
        ["archive", "techpack.zip"],
      ] as const) {
        root.querySelector<HTMLButtonElement>(`[data-production-pack-download="${kind}"]`)!.click();
        await vi.waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(kind === "pdf" ? 1 : 2));
        expect(downloads[downloads.length - 1]?.download).toContain(expectedName);
      }
      expect(createUrl).toHaveBeenCalledTimes(2);
      await vi.waitFor(() => expect(revokeUrl).toHaveBeenCalledTimes(2), { timeout: 5_000 });
      expect(revokeUrl).toHaveBeenCalledTimes(2);

      const pendingDownloadRead = deferred<typeof workflow.snapshot | null>();
      const pendingDownload = vi.spyOn(workflow.repository, "loadProject").mockReturnValueOnce(pendingDownloadRead.promise);
      root.querySelector<HTMLButtonElement>('[data-production-pack-download="pdf"]')!.click();
      await vi.waitFor(() => expect(pendingDownload).toHaveBeenCalledTimes(1));
      const selectionDuringDownload = root.querySelector<HTMLSelectElement>("#production-pack-preset")!;
      selectionDuringDownload.value = "measurements-qa";
      selectionDuringDownload.dispatchEvent(new Event("change", { bubbles: true }));
      pendingDownloadRead.resolve(workflow.snapshot);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      expect(root.querySelector('#production-pack-host [role="alert"]')?.textContent)
        .toContain("Section selection changed");
      expect(anchorClick).toHaveBeenCalledTimes(2);
      pendingDownload.mockRestore();

      mountApp(root, { projectWorkflow: workflow });
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());
      const detachedDownloadRead = deferred<typeof workflow.snapshot | null>();
      const detachedDownload = vi.spyOn(workflow.repository, "loadProject").mockReturnValueOnce(detachedDownloadRead.promise);
      root.querySelector<HTMLButtonElement>('[data-production-pack-download="pdf"]')!.click();
      await vi.waitFor(() => expect(detachedDownload).toHaveBeenCalledTimes(1));
      mountApp(root, { projectWorkflow: workflow });
      detachedDownloadRead.resolve(workflow.snapshot);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      expect(anchorClick).toHaveBeenCalledTimes(2);
      detachedDownload.mockRestore();

      mountApp(root, { projectWorkflow: workflow });
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());
      const loadProject = vi.spyOn(workflow.repository, "loadProject").mockResolvedValueOnce(null);
      root.querySelector<HTMLButtonElement>('[data-production-pack-download="pdf"]')!.click();
      await vi.waitFor(() => expect(root.querySelector('#production-pack-host [role="alert"]')?.textContent)
        .toContain("no longer matches the saved revision"));
      expect(anchorClick).toHaveBeenCalledTimes(2);
      loadProject.mockRestore();

      mountApp(root, { projectWorkflow: workflow });
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());
      createUrl.mockImplementationOnce(() => { throw new Error("blocked blob URL"); });
      root.querySelector<HTMLButtonElement>('[data-production-pack-download="archive"]')!.click();
      await vi.waitFor(() => expect(root.querySelector('#production-pack-host [role="status"]')?.textContent)
        .toContain("editable ZIP download could not start"));
      expect(anchorClick).toHaveBeenCalledTimes(2);

      mountApp(root, { projectWorkflow: workflow });
      root.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!.click();
      await vi.waitFor(() => expect(root.querySelector(".tech-pack-ready")).not.toBeNull());
      createUrl.mockImplementationOnce(() => { throw "blocked PDF URL"; });
      root.querySelector<HTMLButtonElement>('[data-production-pack-download="pdf"]')!.click();
      await vi.waitFor(() => expect(root.querySelector('#production-pack-host [role="status"]')?.textContent)
        .toContain("The PDF download could not start. Check browser download support, then retry."));
    } finally {
      workflow.close();
      root.remove();
      anchorClick.mockRestore();
      if (originalUrl) Object.defineProperty(URL, "createObjectURL", originalUrl);
      else Reflect.deleteProperty(URL, "createObjectURL");
      if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
      else Reflect.deleteProperty(URL, "revokeObjectURL");
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 60_000);

  it("serializes only meaningful saved drafts and preserves every optional draft field", () => {
    const session = createMeasurementCaptureSession(
      "00000000-0000-4000-8000-000000000016", "woven-shirt", "2026-09-26T00:00:00.000Z",
    );
    const [raw, unit, source, method, date, measurer, empty] = session.fields;
    const drafts = new Map<string, CaptureDraft>([
      [raw!.fieldId, { rawValue: "12", unit: "cm", error: null, sourceNote: "", method: "", captureDate: "", measurer: "" }],
      [unit!.fieldId, { rawValue: "", unit: "in", error: null, sourceNote: "", method: "", captureDate: "", measurer: "" }],
      [source!.fieldId, { rawValue: "", unit: source!.unit, error: null, sourceNote: "noted", method: "", captureDate: "", measurer: "" }],
      [method!.fieldId, { rawValue: "", unit: method!.unit, error: null, sourceNote: "", method: "tape", captureDate: "", measurer: "" }],
      [date!.fieldId, { rawValue: "", unit: date!.unit, error: null, sourceNote: "", method: "", captureDate: "2026-09-25", measurer: "" }],
      [measurer!.fieldId, { rawValue: "", unit: measurer!.unit, error: null, sourceNote: "", method: "", captureDate: "", measurer: "HELPER" }],
      [empty!.fieldId, { rawValue: "", unit: empty!.unit, error: null, sourceNote: "", method: "", captureDate: "", measurer: "" }],
    ]);
    const serialized = serializeCaptureDrafts(session, drafts);
    expect(serialized).toHaveLength(6);
    expect(serialized.map((draft) => draft.fieldId)).toEqual(session.fields.slice(0, 6).map((field) => field.fieldId));
    expect(serialized[0]).toMatchObject({ fieldId: raw!.fieldId, rawValue: "12", enteredUnit: "cm" });
    expect(serialized[1]).toMatchObject({ fieldId: unit!.fieldId, rawValue: "", enteredUnit: "in" });
    expect(serialized[2]).toMatchObject({ fieldId: source!.fieldId, sourceNote: "noted" });
    expect(serialized[3]).toMatchObject({ fieldId: method!.fieldId, captureMethod: "tape" });
    expect(serialized[4]).toMatchObject({ fieldId: date!.fieldId, captureDate: "2026-09-25" });
    expect(serialized[5]).toMatchObject({ fieldId: measurer!.fieldId, measurer: "HELPER" });
    expect(serializeCaptureDrafts(session, new Map())).toEqual([]);
  });

  it("keeps semantic-editor and export helper boundaries safe for missing roles and stale output", () => {
    expect(semanticEditorHandles("tee", { roles: {}, stitches: [] }, "front")).toEqual([]);
    const source = { roles: {}, stitches: [] };
    expect(exportablePieces(source, true)).toEqual([]);
    expect(() => exportablePieces(source, false)).toThrow(/pattern export is paused/);
    expect(() => exportablePieces(null, true)).toThrow(/pattern export is paused/);
  });

  it("fails closed when the guided capture session is missing, belongs to another recipe, or is incomplete", () => {
    expect(guidedCaptureStageBlocker(null, "woven-shirt")).toMatchObject({
      message: "Start guided capture for the selected garment before continuing.", step: "measure",
    });
    const teeSession = createMeasurementCaptureSession("00000000-0000-4000-8000-000000000001", "tee", "2026-09-26T00:00:00.000Z");
    expect(captureSessionMatchesRecipe(null, "woven-shirt")).toBe(false);
    expect(captureSessionMatchesRecipe(teeSession, "woven-shirt")).toBe(false);
    expect(captureSessionMatchesRecipe(teeSession, "tee")).toBe(true);
    const create = vi.fn(() => createMeasurementCaptureSession(
      "00000000-0000-4000-8000-000000000005", "woven-shirt", "2026-09-26T00:00:00.000Z",
    ));
    expect(captureSessionForRecipe(teeSession, "tee", create)).toBe(teeSession);
    expect(captureSessionForRecipe(teeSession, "woven-shirt", create)).toBe(create.mock.results[0]!.value);
    expect(captureSessionForRecipe(null, "woven-shirt", create)).toBe(create.mock.results[1]!.value);
    expect(create).toHaveBeenCalledTimes(2);
    const render = vi.fn(() => "rendered panel");
    expect(renderForCaptureSession(null, "woven-shirt", render)).toBe("");
    expect(renderForCaptureSession(teeSession, "woven-shirt", render)).toBe("");
    expect(renderForCaptureSession(teeSession, "tee", render)).toBe("rendered panel");
    expect(render).toHaveBeenCalledOnce();
    expect(guidedCaptureStageBlocker(teeSession, "woven-shirt")).toMatchObject({
      message: "Start guided capture for the selected garment before continuing.", step: "measure",
    });
    const wovenSession = createMeasurementCaptureSession("00000000-0000-4000-8000-000000000002", "woven-shirt", "2026-09-26T00:00:00.000Z");
    expect(guidedCaptureStageBlocker(wovenSession, "woven-shirt")).toMatchObject({
      step: "measure", field: getFieldDefinitions("woven-shirt")[0]!.id,
    });
    const captureTime = "2026-09-26T00:00:00.000Z";
    const invalidWovenCapture = getFieldDefinitions("woven-shirt").reduce((session, definition, index) =>
      addCaptureReadingForField(session, definition.id, {
        id: `00000000-0000-4000-8000-${String(index + 20).padStart(12, "0")}`,
        rawValue: definition.inputKey === "length" ? "45" : String(definition.defaultValue),
        enteredUnit: definition.unit,
        provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
        evidenceStatus: "UNCONFIRMED",
        sourceLabel: "Explicit test value",
        captureMethod: null,
        capturedAt: null,
        measurer: null,
      }, captureTime), createMeasurementCaptureSession(
        "00000000-0000-4000-8000-000000000003", "woven-shirt", captureTime,
      ));
    expect(guidedCaptureStageBlocker(invalidWovenCapture, "woven-shirt")).toMatchObject({
      step: "measure", field: "body.wear-line-to-hip-level",
      message: expect.stringContaining("hip station at y=51.35 cm, below the hem at y=45 cm"),
    });

    const tankCaptureTime = "2026-09-26T00:00:00.000Z";
    const tankWithOnlyNeckDropMissing = getCaptureFieldDefinitions("tank")
      .filter((definition) => definition.inputKey !== "neckDrop")
      .reduce((session, definition, index) => addCaptureReadingForField(session, definition.id, {
        id: `00000000-0000-4000-8000-${String(index + 240).padStart(12, "0")}`,
        rawValue: String(definition.defaultValue),
        enteredUnit: definition.unit,
        provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
        evidenceStatus: "UNCONFIRMED",
        sourceLabel: "Explicit test value",
        captureMethod: null,
        capturedAt: null,
        measurer: null,
      }, tankCaptureTime), createMeasurementCaptureSession(
        "00000000-0000-4000-8000-000000000004", "tank", tankCaptureTime,
      ));
    expect(guidedCaptureStageBlocker(tankWithOnlyNeckDropMissing, "tank", "tank-high-neck-digital-v1"))
      .toMatchObject({
        field: "style.tank-neck-drop", step: "measure",
        message: "Additional front neckline drop needs an explicit value or a selected digital preset.",
      });
    expect(guidedCaptureStageBlocker(tankWithOnlyNeckDropMissing, "tank", "tank-classic-scoop-digital-v1"))
      .toMatchObject({
        field: "style.tank-neck-drop", step: "measure",
        message: "Neck scoop depth needs an explicit value or a selected digital preset.",
      });
  });

  it("does not apply a selected reading while its evidence is conflicting", () => {
    const recipeId = "tee";
    const field = getFieldDefinitions(recipeId)[0]!;
    const now = "2026-09-26T00:00:00.000Z";
    const initial = createMeasurementCaptureSession("00000000-0000-4000-8000-000000000003", recipeId, now);
    const withConflict = addCaptureReadingForField(initial, field.id, {
      id: "00000000-0000-4000-8000-000000000004",
      rawValue: String(field.defaultValue),
      enteredUnit: field.unit,
      provenance: "USER_CAPTURED",
      evidenceStatus: "CONFLICT",
      sourceLabel: "Conflicting source record",
      captureMethod: null,
      capturedAt: null,
      measurer: null,
    }, now);
    const selected = selectCaptureReading(withConflict, field.id, "00000000-0000-4000-8000-000000000004", now);
    expect(guidedCaptureStageBlocker(selected, recipeId)).toMatchObject({ step: "measure", field: field.id });
    const captureField = selected.fields.find((candidate) => candidate.fieldId === field.id)!;
    expect(captureField.readings.find((reading) => reading.id === captureField.selectedReadingId)).toMatchObject({
      canonicalValue: field.defaultValue,
      evidenceStatus: "CONFLICT",
    });
    expect(assessCaptureField(captureField, recipeId).issue).toBe("conflicting-evidence");
    const apply = vi.fn();
    applySelectedCaptureValue(selected, recipeId, field.id, apply);
    expect(apply).not.toHaveBeenCalled();

    const resolvedId = "00000000-0000-4000-8000-000000000005";
    const resolvedSession = selectCaptureReading(addCaptureReadingForField(initial, field.id, {
      id: resolvedId,
      rawValue: String(field.defaultValue),
      enteredUnit: field.unit,
      provenance: "USER_CAPTURED",
      evidenceStatus: "UNCONFIRMED",
      sourceLabel: "Explicit test value",
      captureMethod: null,
      capturedAt: null,
      measurer: null,
    }, now), field.id, resolvedId, now);
    const applyResolved = vi.fn();
    applySelectedCaptureValue(resolvedSession, recipeId, field.id, applyResolved);
    expect(applyResolved).toHaveBeenCalledWith(field, field.defaultValue);
  });

  it("shows a render failure and disables exports when the current source throws", () => {
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    for (const [failure, expected] of [
      [new Error("render source failure"), "render source failure"],
      ["non-Error render failure", "could not be rendered because a recipe source check failed"],
    ] as const) {
      const draftSpy = vi.spyOn(recipe, "draft").mockImplementation(() => { throw failure; });
      try {
        const root = mount();
        expect(root.querySelector<HTMLElement>("[data-render-failed]")?.textContent).toContain(expected);
        expect([...root.querySelectorAll<HTMLButtonElement>("#export-host button")].every((button) => button.disabled)).toBe(true);
      } finally {
        draftSpy.mockRestore();
      }
    }
  });

  it("reports the refreshed and on-demand outputs for a changed measurement", () => {
    const root = mount();
    const input = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    input.value = "101";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const status = root.querySelector<HTMLElement>("#field-impact-status")!;
    expect(status.hidden).toBe(false);
    expect(status.dataset.fieldId).toBe("body.chest-girth");
    expect(status.querySelector("#field-impact-summary")!.textContent).toContain("Chest changed.");
    expect(status.querySelector<HTMLDetailsElement>("details")!.open).toBe(false);
    expect(status.textContent).toContain("Changing Chest invalidates for recomputation: pattern pieces");
    expect(status.textContent).toContain("The open view updates now; other views and exports rebuild on open/export.");
    expect(status.textContent).toContain("graded measurements and pattern pieces");
    expect(status.textContent).toContain("SVG, DXF, tiled PDF");
    expect(status.textContent).toContain("surface-art sheet SVG");
  });

  it("maps woven hem turn to cutting outputs while keeping finished POMs independent", () => {
    const root = mount();
    clickId(root, "garment-woven-shirt");
    const input = root.querySelector<HTMLInputElement>('input[data-option="hemTurn"]')!;
    input.value = "1.2";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const status = root.querySelector<HTMLElement>("#field-impact-status")!;
    expect(status.textContent).toContain("pattern pieces");
    expect(status.textContent).toContain("graded measurements and pattern pieces");
    expect(status.textContent).not.toContain("Not represented in current outputs");
    expect(status.textContent).toContain("POM/spec values");
    expect(status.textContent).toContain("Unaffected:");
  });

  it("warns when tank shoulder width is not consumed by the drafted pattern", () => {
    const root = mount();
    clickId(root, "garment-tank");
    const input = root.querySelector<HTMLInputElement>('input[data-field="shoulderWidth"]')!;
    input.value = "46";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const status = root.querySelector<HTMLElement>("#field-impact-status")!;
    expect(status.textContent).toContain("body/assembled illustration and shoulder-width guidance/check status");
    expect(status.textContent).toContain("Not represented in current outputs");
    expect(status.textContent).toContain("Body shoulder width does not determine the tank pattern's strap width");
    expect(status.textContent).toContain("Review or change Strap width to change the strap/armhole geometry");
    expect(status.textContent).toContain("unchanged pattern geometry is not evidence of fit");
    expect(status.querySelector("#field-impact-summary")!.textContent).toContain("Review or change Strap width");
  });

  it("routes warning notes through explicit stage blocker fallbacks", () => {
    expect(stageBlockerFromNote(undefined)).toEqual({
      message: "Review the flagged digital checks.", step: "refine",
    });
    expect(stageBlockerFromNote({ level: "warn", text: "Review the style." })).toEqual({
      message: "Review the style.", step: "refine",
    });
    expect(stageBlockerFromNote({ level: "warn", text: "Adjust ease.", field: "ease" })).toEqual({
      message: "Adjust ease.", step: "fit", field: "ease",
    });
  });

  it("draws the canvas and the garment on mount", () => {
    localStorage.clear();
    const root = mount();
    expect(root.querySelector("h1#product-title")!.textContent).toBe("InfiniDrip");
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
    expect(root.querySelector("#pattern-annotation-key")).not.toBeNull();
    expect(root.querySelector("#analysis-host svg text")).toBeNull();
    expect(root.querySelector("#garment-host svg")).not.toBeNull();
    expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(true);
  });

  it("keeps every garment's Pattern labels and instructions in a piece-grouped key", () => {
    localStorage.clear();
    const root = mount();
    for (let index = 0; index < 7; index += 1) {
      root.querySelectorAll<HTMLButtonElement>(".garment-card")[index].click();
      const key = root.querySelector<HTMLElement>("#pattern-annotation-key")!;
      expect(key.querySelectorAll(".pattern-piece-key-item").length).toBeGreaterThan(0);
      expect(key.querySelector(".pattern-piece-key-heading")!.textContent).toContain("01");
      expect(key.querySelectorAll("button[data-pattern-piece-index]")).toHaveLength(
        key.querySelectorAll(".pattern-piece-key-item").length,
      );
      expect(root.querySelectorAll("#analysis-host svg g.pattern-block-control")).toHaveLength(
        key.querySelectorAll(".pattern-piece-key-item").length,
      );
      expect(root.querySelector("#analysis-host svg text")).toBeNull();
    }
    clickId(root, "view-body");
    expect(root.querySelector("#pattern-annotation-key")).toBeNull();
  });

  it("lays out the Pattern key beside wide canvases and below narrow canvases", () => {
    localStorage.clear();
    const root = mount();
    const viewport = root.querySelector<HTMLElement>("#inspection-viewport")!;
    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 1000 });
    Object.defineProperty(viewport, "clientHeight", { configurable: true, value: 360 });
    root.querySelector<HTMLButtonElement>('button[data-inspection-zoom="fit"]')!.click();
    expect(root.querySelector<HTMLElement>("#analysis-host")!.style.display).toBe("grid");
    expect(root.querySelector<HTMLElement>("#analysis-host")!.style.gridTemplateColumns).toContain("350px");
    expect(root.querySelector<HTMLElement>("#pattern-annotation-key")!.style.overflowY).toBe("auto");

    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 600 });
    root.querySelector<HTMLButtonElement>('button[data-inspection-zoom="fit"]')!.click();
    expect(root.querySelector<HTMLElement>("#analysis-host")!.style.gridTemplateColumns).toContain("1fr");
    expect(root.querySelector<HTMLElement>("#pattern-annotation-key")!.style.overflowY).toBe("visible");
    expect(root.querySelector("#analysis-host")!.firstElementChild?.tagName.toLowerCase()).toBe("svg");

    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 480 });
    root.querySelector<HTMLButtonElement>('button[data-inspection-zoom="fit"]')!.click();
    expect(root.querySelector<HTMLElement>("#analysis-host")!.style.gridTemplateColumns).toContain("1fr");
    expect(root.querySelector("#analysis-host")!.firstElementChild?.tagName.toLowerCase()).toBe("svg");
  });

  it("starts a fresh Tee workspace with a knit-appropriate material", () => {
    localStorage.clear();
    const root = mount();
    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Cotton jersey");
    const measure = root.querySelector<HTMLButtonElement>("#journey-step-measure")!;
    expect(measure.getAttribute("aria-label")).toBe("2 Measure");
    expect(measure.dataset.stageState).toBe("pending");
    clickId(root, "journey-next");
    expect(root.querySelector<HTMLButtonElement>("#journey-step-measure")!.getAttribute("aria-label"))
      .toBe("2 Measure — current stage");
    clickId(root, "journey-next");
    expect(root.querySelector<HTMLButtonElement>("#journey-step-measure")!.getAttribute("aria-label"))
      .toBe("2 Measure — complete");
  });

  it("keeps the Classic Tee chest allowance optional, independent, resettable, and persistent", async () => {
    localStorage.clear();
    let root = mount();
    const chooseStyle = (name: string): void => {
      const target = root.querySelector<HTMLSelectElement>("#style-target")!;
      target.value = name;
      target.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const modeledChest = (): string => root.querySelector<HTMLElement>('[data-finished="chest"]')!.textContent!;
    chooseStyle("Classic tee");

    let chestEase = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    expect(chestEase.disabled).toBe(true);
    expect(root.querySelector<HTMLElement>('[data-option-mode="chestEase"]')!.textContent)
      .toContain("Inherited from shared fit allowance: 10 cm");

    const sharedEase = root.querySelector<HTMLInputElement>('input[data-field="ease"]')!;
    sharedEase.value = "5";
    sharedEase.dispatchEvent(new Event("input", { bubbles: true }));
    expect(modeledChest()).toBe("105 cm");
    expect(chestEase.disabled).toBe(true);
    root.querySelector<HTMLButtonElement>('[data-set-option="chestEase"]')!.click();
    chestEase = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    expect(chestEase.disabled).toBe(false);
    expect(chestEase.value).toBe("5");
    expect(chestEase.getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector<HTMLElement>("#error-option-chestEase")!.textContent).toContain("7");

    chestEase.value = "8";
    chestEase.dispatchEvent(new Event("input", { bubbles: true }));
    expect(chestEase.getAttribute("aria-invalid")).toBe("false");
    expect(modeledChest()).toBe("108 cm");
    chestEase.value = "";
    chestEase.dispatchEvent(new Event("input", { bubbles: true }));
    expect(chestEase.getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector<HTMLElement>('[data-option-mode="chestEase"]')!.textContent)
      .toContain("enter a number");
    chestEase.value = "8";
    chestEase.dispatchEvent(new Event("input", { bubbles: true }));
    root.querySelector<HTMLButtonElement>('[data-reset-option="chestEase"]')!.click();
    chestEase = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    expect(chestEase.disabled).toBe(true);
    expect(modeledChest()).toBe("105 cm");

    root.querySelector<HTMLButtonElement>('[data-set-option="chestEase"]')!.click();
    chestEase = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    chestEase.value = "8";
    chestEase.dispatchEvent(new Event("input", { bubbles: true }));
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    root.remove();

    root = mount();
    chooseStyle("Classic tee");
    chestEase = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    expect(chestEase.value).toBe("8");
    expect(chestEase.disabled).toBe(false);
    expect(modeledChest()).toBe("108 cm");
    const staleSet = root.querySelector<HTMLButtonElement>('[data-set-option="chestEase"]')!;
    const staleReset = root.querySelector<HTMLButtonElement>('[data-reset-option="chestEase"]')!;
    chooseStyle("Relaxed tee");
    expect(root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    expect(root.querySelector<HTMLInputElement>('input[data-option="waistDartIntake"]')).toBeNull();
    expect(modeledChest()).toBe("105 cm");
    staleSet.click();
    staleReset.click();
    chooseStyle("Classic tee");
    chestEase = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    expect(chestEase.value).toBe("8");
    expect(modeledChest()).toBe("108 cm");
    clickId(root, "garment-polo");
    expect(root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    expect(root.querySelector<HTMLInputElement>('input[data-option="placketLength"]')).not.toBeNull();
    clickId(root, "garment-skirt");
    expect(root.querySelector<HTMLElement>('[data-finished="hip"]')!.textContent).toBe("105 cm");
    clickId(root, "garment-trouser");
    expect(root.querySelector<HTMLElement>('[data-finished="waist"]')!.textContent).toBe("89 cm");
    expect(root.querySelector<HTMLElement>('[data-finished="hip"]')!.textContent).toBe("105 cm");
    clickId(root, "garment-fitted");
    expect(root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')).toBeNull();
    clickId(root, "garment-tee");
    chooseStyle("Classic tee");
    chestEase = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    expect(chestEase.value).toBe("8");
    expect(modeledChest()).toBe("108 cm");
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    clickId(root, "view-edit");
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
  });

  it("validates semantic editing with an explicit Classic Tee chest allowance", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const fingerprintSpy = vi.spyOn(semanticEditEngine, "semanticEditSourceFingerprint");
    const root = mount();
    clickId(root, "garment-tee");
    const style = root.querySelector<HTMLSelectElement>("#style-target")!;
    style.value = "Classic tee";
    style.dispatchEvent(new Event("change", { bubbles: true }));
    root.querySelector<HTMLButtonElement>('[data-set-option="chestEase"]')!.click();
    const chestEase = root.querySelector<HTMLInputElement>('input[data-option="chestEase"]')!;
    chestEase.value = "8";
    chestEase.dispatchEvent(new Event("input", { bubbles: true }));
    expect(chestEase.getAttribute("aria-invalid")).toBe("false");
    clickId(root, "view-edit");
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const lastFingerprintCall = fingerprintSpy.mock.calls[fingerprintSpy.mock.calls.length - 1];
    expect(lastFingerprintCall?.[3]?.options).toEqual({ chestEase: 8 });
  });

  it("opens the guided capture route with recipe help and keeps the full editor available", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "garment-woven-shirt");
    expect(root.querySelector<HTMLButtonElement>("#journey-step-measure")!.dataset.stageState).toBe("pending");
    expect(root.querySelector<HTMLButtonElement>("#journey-guided")!.textContent).toBe("Guide my measurements");
    const captureWithoutSession = document.createElement("button");
    captureWithoutSession.dataset.action = "capture-add-reading";
    captureWithoutSession.dataset.fieldId = "body.chest-girth";
    root.append(captureWithoutSession);
    captureWithoutSession.click();
    captureWithoutSession.remove();

    const fallbackDefinition = getFieldDefinitions("woven-shirt")[0]!;
    const originalHelpLookup = measurementHelp.measurementHelpFor;
    const missingHelp = vi.spyOn(measurementHelp, "measurementHelpFor").mockImplementation((recipeId, fieldId) =>
      fieldId === fallbackDefinition.id ? null : originalHelpLookup(recipeId, fieldId));
    const originalCrypto = globalThis.crypto;
    const captureFallbackCrypto = new Proxy(originalCrypto, {
      get(target, property) {
        if (property === "randomUUID") return undefined;
        const value = Reflect.get(target, property, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    try {
      vi.stubGlobal("crypto", captureFallbackCrypto);
      clickId(root, "journey-guided");
      const fallbackCaveat = root.querySelector<HTMLElement>(
        `[data-field-id="${fallbackDefinition.id}"] .measurement-capture-panel__caveat`,
      )!;
      expect(fallbackCaveat.textContent).toContain(fallbackDefinition.captureBoundary);
    } finally {
      vi.stubGlobal("crypto", originalCrypto);
      missingHelp.mockRestore();
    }
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector<HTMLElement>("#controls-panel")!.style.display).toBe("none");
    expect(root.querySelectorAll(".measurement-capture-panel__field")).toHaveLength(getFieldDefinitions("woven-shirt").length);
    expect(root.querySelector(".measurement-capture-panel__field")!.textContent).toContain("How the draft uses it");
    expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(true);

    const uninitializedDraftFailure = document.createElement("button");
    uninitializedDraftFailure.dataset.action = "capture-add-reading";
    uninitializedDraftFailure.dataset.fieldId = "body.neck-base-girth";
    root.append(uninitializedDraftFailure);
    const throwingErrorCrypto = new Proxy(originalCrypto, {
      get(target, property) {
        if (property === "randomUUID") return () => { throw new Error("synthetic capture failure"); };
        const value = Reflect.get(target, property, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    try {
      vi.stubGlobal("crypto", throwingErrorCrypto);
      uninitializedDraftFailure.click();
    } finally {
      vi.stubGlobal("crypto", originalCrypto);
      uninitializedDraftFailure.remove();
    }
    expect(root.querySelector<HTMLElement>("#g03-measurement-capture-status")!.textContent)
      .toContain("synthetic capture failure");

    const initialChestUnit = root.querySelector<HTMLSelectElement>(
      '[data-action="capture-change-unit"][data-field-id="body.chest-girth"]',
    )!;
    initialChestUnit.dispatchEvent(new Event("change", { bubbles: true }));
    const staleCaptureInput = document.createElement("input");
    staleCaptureInput.dataset.action = "capture-edit-raw";
    staleCaptureInput.dataset.fieldId = "stale.capture-field";
    root.append(staleCaptureInput);
    staleCaptureInput.dispatchEvent(new Event("input", { bubbles: true }));
    staleCaptureInput.remove();
    const unnamedCaptureInput = document.createElement("input");
    unnamedCaptureInput.dataset.action = "capture-edit-raw";
    root.append(unnamedCaptureInput);
    unnamedCaptureInput.dispatchEvent(new Event("input", { bubbles: true }));
    unnamedCaptureInput.remove();
    const staleCaptureSelect = document.createElement("select");
    staleCaptureSelect.dataset.action = "capture-change-unit";
    staleCaptureSelect.dataset.fieldId = "stale.capture-unit-field";
    staleCaptureSelect.value = "in";
    root.append(staleCaptureSelect);
    staleCaptureSelect.dispatchEvent(new Event("change", { bubbles: true }));
    staleCaptureSelect.remove();
    const unnamedCaptureSelect = document.createElement("select");
    unnamedCaptureSelect.dataset.action = "capture-change-unit";
    root.append(unnamedCaptureSelect);
    unnamedCaptureSelect.dispatchEvent(new Event("change", { bubbles: true }));
    unnamedCaptureSelect.remove();
    const unnamedCaptureAction = document.createElement("button");
    unnamedCaptureAction.dataset.action = "capture-add-reading";
    root.append(unnamedCaptureAction);
    unnamedCaptureAction.click();
    unnamedCaptureAction.remove();
    const missingReadingId = document.createElement("button");
    missingReadingId.dataset.action = "capture-select-reading";
    missingReadingId.dataset.fieldId = "body.chest-girth";
    root.append(missingReadingId);
    missingReadingId.click();
    missingReadingId.remove();
    const nonErrorCaptureFailure = document.createElement("button");
    nonErrorCaptureFailure.dataset.action = "capture-add-reading";
    nonErrorCaptureFailure.dataset.fieldId = "stale.capture-error-field";
    root.append(nonErrorCaptureFailure);
    const throwingCrypto = new Proxy(originalCrypto, {
      get(target, property) {
        if (property === "randomUUID") return () => { throw "synthetic capture failure"; };
        const value = Reflect.get(target, property, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    try {
      vi.stubGlobal("crypto", throwingCrypto);
      nonErrorCaptureFailure.click();
    } finally {
      vi.stubGlobal("crypto", originalCrypto);
      nonErrorCaptureFailure.remove();
    }
    expect(root.querySelector<HTMLElement>("#g03-measurement-capture-status")!.textContent)
      .toContain("This value could not be recorded.");

    const correction = root.querySelector<HTMLButtonElement>("#journey-correction")!;
    const correctionInput = root.querySelector<HTMLInputElement>(
      `[data-action="capture-edit-raw"][data-field-id="${correction.dataset.correctionField}"]`,
    )!;
    const focusCorrection = vi.spyOn(correctionInput, "focus");
    clickId(root, "journey-correction");
    expect(focusCorrection).toHaveBeenCalledOnce();
    const chest = root.querySelector<HTMLInputElement>('[data-action="capture-edit-raw"][data-field-id="body.chest-girth"]')!;
    chest.value = "40.5";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    const unit = root.querySelector<HTMLSelectElement>('[data-action="capture-change-unit"][data-field-id="body.chest-girth"]')!;
    unit.value = "in";
    unit.dispatchEvent(new Event("change", { bubbles: true }));
    const optional = chest.closest("li")!.querySelector<HTMLDetailsElement>(".measurement-capture-panel__optional-details")!;
    optional.open = true;
    const sourceNote = optional.querySelector<HTMLInputElement>('[data-action="capture-edit-source"]')!;
    sourceNote.value = "User's sewing notebook";
    sourceNote.dispatchEvent(new Event("input", { bubbles: true }));
    const methodNote = optional.querySelector<HTMLInputElement>('[data-action="capture-edit-method"]')!;
    methodNote.value = "User supplied method note";
    methodNote.dispatchEvent(new Event("input", { bubbles: true }));
    const dateNote = optional.querySelector<HTMLInputElement>('[data-action="capture-edit-date"]')!;
    dateNote.value = "2026-09-25";
    dateNote.dispatchEvent(new Event("input", { bubbles: true }));
    const measurer = optional.querySelector<HTMLSelectElement>('[data-action="capture-change-measurer"]')!;
    measurer.value = "HELPER";
    measurer.dispatchEvent(new Event("change", { bubbles: true }));
    clickId(root, chest.closest("li")!.querySelector<HTMLButtonElement>('[data-action="capture-add-reading"]')!.id);
    expect(root.querySelector('[data-reading-id] .measurement-capture-panel__reading-summary')!.textContent)
      .toContain("40.5” in = 102.87 cm");
    const chestReadingDetails = root.querySelector<HTMLElement>('[data-field-id="body.chest-girth"] .measurement-capture-panel__reading-details')!;
    expect(chestReadingDetails.textContent).toContain("Source: User's sewing notebook");
    expect(chestReadingDetails.textContent).toContain("Method: User supplied method note");
    expect(chestReadingDetails.textContent).toContain("Captured: 2026-09-25 (UTC)");
    expect(chestReadingDetails.textContent).toContain("Measured by: a helper");

    const firstReading = root.querySelector<HTMLElement>('[data-field-id="body.chest-girth"] [data-reading-id]')!.dataset.readingId!;
    const repeatedChest = root.querySelector<HTMLInputElement>('[data-action="capture-edit-raw"][data-field-id="body.chest-girth"]')!;
    repeatedChest.value = "40.75";
    repeatedChest.dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, repeatedChest.closest("li")!.querySelector<HTMLButtonElement>('[data-action="capture-add-reading"]')!.id);
    expect(root.querySelector<HTMLElement>('[data-field-id="body.chest-girth"]')!.dataset.state).toBe("ambiguous");
    const chooseFirst = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-select-reading"]')]
      .find((button) => button.dataset.readingId === firstReading)!;
    clickId(root, chooseFirst.id);
    expect(root.querySelector<HTMLElement>('[data-field-id="body.chest-girth"]')!.dataset.state).toBe("resolved");
    expect(root.querySelector<HTMLInputElement>('#controls-panel input[data-field="chest"]')!.value).toBe("102.87");

    const option = getFieldDefinitions("woven-shirt").find((definition) => definition.inputKind === "option")!;
    const optionPreset = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')]
      .find((button) => button.dataset.fieldId === option.id)!;
    clickId(root, optionPreset.id);
    const optionInput = [...root.querySelectorAll<HTMLInputElement>("#controls-panel input[data-option]")]
      .find((input) => input.dataset.option === option.inputKey)!;
    expect(optionInput.value).toBe(String(option.defaultValue));

    const finishedLength = root.querySelector<HTMLInputElement>(
      '[data-action="capture-edit-raw"][data-field-id="target.top-hps-to-hem"]',
    )!;
    finishedLength.value = "62";
    finishedLength.dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, finishedLength.closest("li")!.querySelector<HTMLButtonElement>('[data-action="capture-add-reading"]')!.id);
    expect(root.querySelector<HTMLElement>(
      '[data-field-id="target.top-hps-to-hem"] .measurement-capture-panel__reading-details',
    )!.textContent).toContain("Source: User-selected digital target or design value.");

    const rejectedField = getFieldDefinitions("woven-shirt").find((definition) =>
      definition.id !== "body.chest-girth" && definition.id !== option.id)!;
    const rejectedInput = [...root.querySelectorAll<HTMLInputElement>('[data-action="capture-edit-raw"]')]
      .find((input) => input.dataset.fieldId === rejectedField.id)!;
    rejectedInput.value = "1".repeat(4097);
    rejectedInput.dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, rejectedInput.closest("li")!.querySelector<HTMLButtonElement>('[data-action="capture-add-reading"]')!.id);
    expect(root.querySelector<HTMLElement>(`[data-field-id="${rejectedField.id}"] .measurement-capture-panel__draft-error`)!.textContent)
      .toContain("raw value is invalid");

    for (const definition of getFieldDefinitions("woven-shirt")) {
      const preset = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')]
        .find((button) => button.dataset.fieldId === definition.id)!;
      clickId(root, preset.id);
    }
    expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(false);

    clickId(root, "journey-next");
    expect(root.querySelector<HTMLButtonElement>("#journey-step-measure")!.dataset.stageState).toBe("complete");
    expect(root.querySelector<HTMLElement>("#controls-panel")!.style.display).not.toBe("none");
    expect(root.querySelector<HTMLInputElement>('#controls-panel input[data-field="chest"]')!.value).toBe("100");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("fit");
  });

  it("renders and gates guided capture against every current recipe field list", () => {
    const semanticLabels = {
      BODY_MEASURE: "Body input",
      GARMENT_MEASURE: "Finished-garment target",
      FINISHED_POM: "Derived output",
      PATTERN_PARAMETER: "Pattern target",
      STYLE_CONTROL: "Style control",
    } as const;
    const frameLabels = {
      body: "the wearer's body",
      "finished-garment": "the finished garment",
      pattern: "the flat pattern",
      "design-control": "a design choice",
    } as const;
    for (const recipe of GARMENTS) {
      localStorage.clear();
      const root = mount();
      clickId(root, `garment-${recipe.name}`);
      clickId(root, "journey-guided");

      const fields = [...root.querySelectorAll<HTMLElement>(".measurement-capture-panel__field")];
      const definitions = getCaptureFieldDefinitions(recipe.name);
      expect(fields.map((field) => field.dataset.fieldId), recipe.name)
        .toEqual(definitions.map((definition) => definition.id));
      for (let index = 0; index < fields.length; index += 1) {
        expect(fields[index]!.querySelector("legend")?.textContent, recipe.name)
          .toBe(definitions[index]!.label);
        expect(fields[index]!.querySelector(".measurement-capture-panel__kind")?.textContent, recipe.name)
          .toContain(semanticLabels[definitions[index]!.semanticKind]);
        expect(fields[index]!.querySelector(".measurement-capture-panel__kind")?.textContent, recipe.name)
          .toContain(frameLabels[definitions[index]!.referenceFrame]);
      }
      expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled, recipe.name).toBe(true);

      for (const definition of definitions) {
        const preset = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')]
          .find((button) => button.dataset.fieldId === definition.id);
        expect(preset, recipe.name).toBeDefined();
        clickId(root, preset!.id);
      }
      expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled, recipe.name).toBe(false);
      if (recipe.name === "woven-shirt") {
        const lengthDefinition = definitions.find((definition) => definition.inputKey === "length")!;
        const lengthField = root.querySelector<HTMLElement>(`[data-field-id="${lengthDefinition.id}"]`)!;
        const lengthInput = lengthField.querySelector<HTMLInputElement>('[data-action="capture-edit-raw"]')!;
        lengthInput.value = "45";
        lengthInput.dispatchEvent(new Event("input", { bubbles: true }));
        clickId(root, lengthField.querySelector<HTMLButtonElement>('[data-action="capture-add-reading"]')!.id);
        expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(true);
        const secondLength = [...root.querySelectorAll<HTMLButtonElement>(
          `[data-field-id="${lengthDefinition.id}"] [data-action="capture-select-reading"]`,
        )].find((button) => button.textContent?.includes("reading 2"))!;
        clickId(root, secondLength.id);
        expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(true);
        expect(root.querySelector<HTMLElement>("#journey-blocker")!.textContent)
          .toContain("hip station at y=51.35 cm, below the hem at y=45 cm");
        const firstLength = [...root.querySelectorAll<HTMLButtonElement>(
          `[data-field-id="${lengthDefinition.id}"] [data-action="capture-select-reading"]`,
        )].find((button) => button.textContent?.includes("reading 1"))!;
        clickId(root, firstLength.id);
        expect(root.querySelector("#journey-blocker")).toBeNull();
        expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(false);
      }
      clickId(root, "journey-next");
      expect(root.querySelector<HTMLButtonElement>("#journey-step-measure")!.dataset.stageState, recipe.name)
        .toBe("complete");
      root.remove();
      // Do not retain each detached app tree until the full recipe matrix ends.
      mountedRoots.delete(root);
    }
  });

  it("keeps an incomplete guided route browsable but fails every export closed until values are explicit", () => {
    localStorage.clear();
    const downloads: string[] = [];
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const originalAnchorClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = vi.fn(() => "blob:s1332");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    const exportIds = [
      "export-svg", "export-tee-neckband", "export-dxf", "export-cad-dxf", "export-dxf-source-package",
      "export-pdf", "export-tee-selected-techpack", "export-techpack", "export-projector",
      "export-surface-sheet", "export-a0",
    ];
    const stage = (root: HTMLElement): string | undefined => root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage;
    const root = mount();
    // Attach so keyboard focus is observable through document.activeElement.
    document.body.append(root);
    try {
      clickIfPresent(root, "welcome-skip");
      const chestBefore = root.querySelector<HTMLInputElement>('#controls-panel input[data-field="chest"]')!.value;
      clickId(root, "journey-guided");
      expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(true);

      // Style and Check stay available for browsing and editing.
      clickId(root, "journey-step-fit");
      expect(stage(root)).toBe("fit");
      clickId(root, "journey-next");
      expect(stage(root)).toBe("refine");
      const firstField = getCaptureFieldDefinitions("tee")[0]!;
      expect(root.querySelector("#journey-blocker")!.textContent)
        .toBe(`${measurementHelp.measurementHelpFor("tee", firstField.id)!.label} needs an explicit value or a selected digital preset.`);
      expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(true);
      const correction = root.querySelector<HTMLButtonElement>("#journey-correction")!;
      expect(correction.textContent).toBe("Review in Measure");
      expect(correction.dataset.correctionField).toBe(firstField.id);

      // Direct DOM dispatch cannot reach Export or write any file.
      root.querySelector<HTMLButtonElement>("#journey-next")!.dispatchEvent(new Event("click", { bubbles: true }));
      root.querySelector<HTMLButtonElement>("#journey-step-output")!.dispatchEvent(new Event("click", { bubbles: true }));
      expect(stage(root)).toBe("refine");
      for (const id of exportIds) {
        const button = root.querySelector<HTMLButtonElement>(`#${id}`)!;
        expect(button.disabled, id).toBe(true);
        button.dispatchEvent(new Event("click"));
      }
      expect(downloads).toEqual([]);
      expect(URL.createObjectURL).not.toHaveBeenCalled();

      // Review in Measure returns to the first unresolved guided field.
      clickId(root, "journey-correction");
      expect(stage(root)).toBe("measure");
      const focused = document.activeElement as HTMLInputElement;
      expect(focused.dataset.action).toBe("capture-edit-raw");
      expect(focused.dataset.fieldId).toBe(firstField.id);
      expect(root.querySelectorAll('.measurement-capture-panel__field[data-state="resolved"]')).toHaveLength(0);
      expect(root.querySelector<HTMLInputElement>('#controls-panel input[data-field="chest"]')!.value).toBe(chestBefore);

      // Explicitly accepted named presets complete the route and restore export.
      for (const definition of getCaptureFieldDefinitions("tee")) {
        const preset = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')]
          .find((button) => button.dataset.fieldId === definition.id)!;
        clickId(root, preset.id);
      }
      clickId(root, "journey-next");
      expect(stage(root)).toBe("fit");
      clickId(root, "journey-next");
      expect(root.querySelector("#journey-blocker")).toBeNull();
      clickId(root, "journey-next");
      expect(stage(root)).toBe("output");
      expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(false);
      root.querySelector<HTMLButtonElement>("#export-svg")!.dispatchEvent(new Event("click"));
      expect(downloads).toEqual(["tee-M.svg"]);
    } finally {
      root.remove();
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      HTMLAnchorElement.prototype.click = originalAnchorClick;
    }
  });

  it("replaces the active canvas with Assembled, then returns to the same view", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#assembled-preview-toggle")!
      .dispatchEvent(new Event("click", { bubbles: true }));
    expect(root.querySelector<HTMLButtonElement>("#assembled-preview-toggle")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLElement>("#analysis-host")!.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(false);
    expect(root.querySelector("#inspection-title")!.textContent).toBe("Schematic silhouette");
    root.querySelector<HTMLButtonElement>("#assembled-preview-toggle")!
      .dispatchEvent(new Event("click", { bubbles: true }));
    expect(root.querySelector<HTMLButtonElement>("#assembled-preview-toggle")!.getAttribute("aria-pressed")).toBe("false");
    expect(root.querySelector<HTMLElement>("#analysis-host")!.hidden).toBe(false);
    expect(root.querySelector("#inspection-title")!.textContent).toBe("Pattern inspection");
  });

  it("redraws the canvas when a measurement changes", () => {
    const root = mount();
    const before = viewBox(root);
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "150";
    chest.dispatchEvent(new Event("input"));
    expect(viewBox(root)).not.toBe(before);
  });

  it("uses flank +/- buttons and keeps the live boundary rail truthful", () => {
    localStorage.clear();
    const root = mount();
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    const control = chest.closest<HTMLElement>("[data-range-control]")!;
    const plus = control.querySelector<HTMLButtonElement>('button[data-step-direction="1"]')!;
    const minus = control.querySelector<HTMLButtonElement>('button[data-step-direction="-1"]')!;

    plus.dispatchEvent(new Event("click", { bubbles: true }));
    expect(chest.value).toBe("101");
    expect(control.dataset.rangeState).toBe("valid");
    expect(control.querySelector("[data-range-rail]")!.getAttribute("aria-label"))
      .toContain("current value 101 cm");
    expect(control.querySelector<HTMLElement>("[data-range-marker]")!.style.left).toBe("41%");

    chest.value = "60";
    chest.dispatchEvent(new Event("input"));
    expect(minus.disabled).toBe(true);
    minus.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    minus.dispatchEvent(new Event("click", { bubbles: true }));
    expect(chest.value).toBe("60");

    // Defensive delegation paths: a stable root can receive unrelated or
    // malformed controls without turning them into measurement changes.
    root.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    const orphan = document.createElement("span");
    orphan.dataset.rangeControl = "orphan";
    root.append(orphan);
    chest.dispatchEvent(new Event("input")); // syncRangeIndicators skips it
    const orphanButton = document.createElement("button");
    orphanButton.type = "button";
    orphanButton.dataset.stepDirection = "1";
    root.append(orphanButton);
    orphanButton.dispatchEvent(new Event("click", { bubbles: true }));
    const anonymous = document.createElement("span");
    anonymous.dataset.rangeControl = "anonymous";
    anonymous.dataset.rangeStep = "1";
    const anonymousInput = document.createElement("input");
    anonymousInput.type = "number";
    anonymousInput.value = "1";
    const anonymousButton = document.createElement("button");
    anonymousButton.type = "button";
    anonymousButton.dataset.stepDirection = "1";
    anonymous.append(anonymousInput, anonymousButton);
    root.append(anonymous);
    anonymousButton.dispatchEvent(new Event("click", { bubbles: true }));
    expect(anonymousInput.value).toBe("2"); // no id uses the existing input for focus
    const malformed = document.createElement("span");
    malformed.dataset.rangeControl = "malformed";
    malformed.dataset.rangeStep = "not-a-step";
    const malformedInput = document.createElement("input");
    malformedInput.type = "number";
    const malformedButton = document.createElement("button");
    malformedButton.type = "button";
    malformedButton.dataset.stepDirection = "1";
    malformed.append(malformedInput, malformedButton);
    root.append(malformed);
    malformedButton.dispatchEvent(new Event("pointerdown", { bubbles: true }));

    chest.value = "999";
    chest.dispatchEvent(new Event("input"));
    expect(control.dataset.rangeState).toBe("over");
    expect(control.querySelector("[data-range-rail]")!.getAttribute("aria-label"))
      .toContain("above maximum");
    minus.dispatchEvent(new Event("click", { bubbles: true }));
    expect(chest.value).toBe("160"); // an explicit action recovers to the boundary
    expect(plus.disabled).toBe(true);

    chest.value = "";
    chest.dispatchEvent(new Event("input"));
    expect(control.dataset.rangeState).toBe("empty");
    expect(control.querySelector("[data-range-rail]")!.getAttribute("aria-label"))
      .toContain("current value unavailable");
    expect(chest.getAttribute("aria-valuenow")).toBeNull();
  });

  it("repeats a held stepper and suppresses the synthetic click", () => {
    localStorage.clear();
    vi.useFakeTimers();
    try {
      const root = mount();
      const plus = root.querySelector<HTMLButtonElement>('input[data-field="chest"]')!
        .closest<HTMLElement>("[data-range-control]")!
        .querySelector<HTMLButtonElement>('button[data-step-direction="1"]')!;
      const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;

      plus.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      expect(chest.value).toBe("101"); // immediate response
      vi.advanceTimersByTime(350);
      vi.advanceTimersByTime(240); // three 80 ms repeats
      const held = Number(chest.value);
      expect(held).toBeGreaterThan(101);
      window.dispatchEvent(new Event("pointerup"));
      plus.dispatchEvent(new Event("click", { bubbles: true }));
      expect(Number(chest.value)).toBe(held); // no double-step after release
      vi.advanceTimersByTime(500);
      expect(Number(chest.value)).toBe(held); // release stopped the interval

      chest.value = "158";
      chest.dispatchEvent(new Event("input"));
      plus.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      expect(chest.value).toBe("159");
      vi.advanceTimersByTime(350);
      vi.advanceTimersByTime(160); // the interval reaches 160, then stops on disabled +
      expect(chest.value).toBe("160");
      window.dispatchEvent(new Event("pointerup"));

      chest.value = "159";
      chest.dispatchEvent(new Event("input"));
      plus.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      expect(chest.value).toBe("160");
      vi.advanceTimersByTime(350); // the delayed repeat also stops at a boundary
      window.dispatchEvent(new Event("pointerup"));

      chest.value = "100";
      chest.dispatchEvent(new Event("input"));
      plus.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      expect(chest.value).toBe("101");
      window.dispatchEvent(new Event("blur"));
      const blurred = chest.value;
      vi.advanceTimersByTime(500);
      expect(chest.value).toBe(blurred);

      plus.setAttribute("data-step-target", "chest");
      chest.value = "100";
      chest.dispatchEvent(new Event("input"));
      plus.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      plus.removeAttribute("data-step-target");
      vi.advanceTimersByTime(350);
      vi.advanceTimersByTime(80); // a redraw can remove the replacement button; current is retained
      window.dispatchEvent(new Event("pointerup"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the same +/- and range contract for recipe options, nesting width, and Edit coordinates", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-polo")!.dispatchEvent(new Event("click"));
    const option = root.querySelector<HTMLInputElement>('input[data-option="placketLength"]')!;
    const optionControl = option.closest<HTMLElement>("[data-range-control]")!;
    optionControl.querySelector<HTMLButtonElement>('button[data-step-direction="1"]')!
      .dispatchEvent(new Event("click", { bubbles: true }));
    expect(option.value).toBe("14.5");
    expect(optionControl.querySelector("[data-range-rail]")!.getAttribute("aria-label"))
      .toContain("Allowed range");

    root.querySelector<HTMLButtonElement>("#view-fabric")!.dispatchEvent(new Event("click"));
    const width = root.querySelector<HTMLInputElement>("#fabric-width")!;
    root.querySelector<HTMLElement>('[data-range-control="fabric-width"]')!
      .querySelector<HTMLButtonElement>('button[data-step-direction="1"]')!
      .dispatchEvent(new Event("click", { bubbles: true }));
    expect(width.value).toBe("151");
    expect(root.querySelector('[data-range-control="fabric-width"] [data-range-rail]')!.getAttribute("aria-label"))
      .toContain("30–300 cm");

    root.querySelector<HTMLButtonElement>("#view-edit")!.dispatchEvent(new Event("click"));
    const coordinate = root.querySelector<HTMLInputElement>('input[data-editor-coordinate][data-editor-axis="x"]')!;
    const before = Number(coordinate.value);
    coordinate.closest<HTMLElement>("[data-range-control]")!
      .querySelector<HTMLButtonElement>('button[data-step-direction="1"]')!
      .dispatchEvent(new Event("click", { bubbles: true }));
    const after = [...root.querySelectorAll<HTMLInputElement>("input")]
      .find((input) => input.id === coordinate.id)!;
    expect(Number(after.value)).toBeCloseTo(before + 0.1, 5);
    expect(after.closest<HTMLElement>("[data-range-control]")!.querySelector("[data-range-rail]")!.getAttribute("aria-label"))
      .toContain("Open range");
    expect(after.closest<HTMLElement>("[data-range-control]")!.querySelector<HTMLElement>("[data-range-marker]")!.style.display)
      .toBe("none");
  });

  it("falls back to the original control if a stepper event detaches its input", () => {
    const root = mount();
    const input = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    input.addEventListener("input", () => input.remove(), { once: true });
    const plus = input.closest<HTMLElement>("[data-range-control]")!
      .querySelector<HTMLButtonElement>('button[data-step-direction="1"]')!;
    expect(() => plus.click()).not.toThrow();
    expect(input.isConnected).toBe(false);
  });

  it("preserves an out-of-range field with an actionable correction on change", () => {
    const root = mount();
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    const control = chest.closest<HTMLElement>("[data-range-control]")!;
    chest.value = "59";
    chest.dispatchEvent(new Event("input"));
    expect(control.dataset.rangeState).toBe("under");
    expect(control.querySelector("[data-range-rail]")!.getAttribute("aria-label"))
      .toContain("below minimum");
    chest.value = "999";
    chest.dispatchEvent(new Event("input"));
    chest.dispatchEvent(new Event("change"));
    expect(chest.value).toBe("999");
    expect(chest.getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector("#error-chest")!.textContent).toContain("60–160");
    expect(root.querySelector("#canvas-host")!.textContent).toContain("Draft paused");
  });

  it("recolours the garment when a fabric swatch is clicked", () => {
    const root = mount();
    const swatches = root.querySelectorAll<HTMLButtonElement>("button[data-fabric]");
    const target = swatches[swatches.length - 1];
    target.dispatchEvent(new Event("click"));
    const garment = root.querySelector("#garment-host svg")!.innerHTML;
    expect(garment).toContain(`fill="${target.dataset.fabric}"`);
  });

  it("opens the contextual appearance editor and updates color, texture, and shine", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "welcome-skip");
    clickId(root, "journey-step-fit");
    clickId(root, "appearance-toggle");
    expect(root.querySelector<HTMLElement>("#appearance-editor")!.hidden).toBe(false);
    const hex = root.querySelector<HTMLInputElement>("#appearance-hex")!;
    hex.value = "#112233";
    hex.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector("#garment-host svg")!.innerHTML).toContain('fill="#112233"');
    root.querySelector<HTMLButtonElement>('[data-texture="woven"]')!.click();
    expect(root.querySelector("#garment-host svg")!.innerHTML).toContain("url(#appearance-texture)");
    const shine = root.querySelector<HTMLInputElement>("#appearance-shine")!;
    shine.value = "60";
    shine.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector("#garment-host svg")!.innerHTML).toContain("url(#appearance-sheen)");
    expect(root.querySelector<HTMLElement>("#appearance-shine-output")!.textContent).toBe("60%");
    const wheel = root.querySelector<HTMLElement>("#appearance-wheel")!;
    const beforeWheel = root.querySelector<HTMLElement>("#appearance-readout")!.textContent;
    wheel.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(root.querySelector<HTMLElement>("#appearance-readout")!.textContent).not.toBe(beforeWheel);
  });

  it("covers native appearance controls, wheel pointer input, and ignored keys", () => {
    localStorage.clear();
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: scrollIntoView });
    try {
      const root = mount();
      clickId(root, "welcome-skip");
      clickId(root, "journey-step-fit");
      clickId(root, "appearance-toggle");
      expect(scrollIntoView).toHaveBeenCalled();
      const hex = root.querySelector<HTMLInputElement>("#appearance-hex")!;
      hex.value = "#1234";
      hex.dispatchEvent(new Event("input", { bubbles: true }));
      hex.value = "#ABCDEF";
      hex.dispatchEvent(new Event("input", { bubbles: true }));
      const native = root.querySelector<HTMLInputElement>("#appearance-color-native")!;
      native.value = "#224466";
      native.dispatchEvent(new Event("input", { bubbles: true }));
      const lightness = root.querySelector<HTMLInputElement>("#appearance-lightness")!;
      lightness.value = "65";
      lightness.dispatchEvent(new Event("input", { bubbles: true }));
      const shine = root.querySelector<HTMLInputElement>("#appearance-shine")!;
      shine.value = "bad";
      shine.dispatchEvent(new Event("input", { bubbles: true }));
      const wheel = root.querySelector<HTMLElement>("#appearance-wheel")!;
      wheel.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 0, clientY: 0 }));
      vi.spyOn(wheel, "getBoundingClientRect").mockReturnValue({ left: 10, top: 10, right: 210, bottom: 210, width: 200, height: 200, x: 10, y: 10, toJSON: () => ({}) } as DOMRect);
      wheel.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 180, clientY: 100 }));
      wheel.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, buttons: 1, clientX: 160, clientY: 120 }));
      for (const key of ["ArrowLeft", "ArrowUp", "ArrowDown", "Escape"]) {
        wheel.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      }
      hex.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      expect(root.querySelector<HTMLInputElement>("#appearance-hex")!.value).toMatch(/^#[0-9A-F]{6}$/);
    } finally {
      delete (HTMLElement.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
      vi.restoreAllMocks();
    }
  });

  it("rejects an incomplete exact color without changing the live preview", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "welcome-skip");
    clickId(root, "journey-step-fit");
    const before = root.querySelector("#garment-host svg")!.innerHTML;
    clickId(root, "appearance-toggle");
    const hex = root.querySelector<HTMLInputElement>("#appearance-hex")!;
    hex.value = "#1234";
    hex.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector("#garment-host svg")!.innerHTML).toBe(before);
    expect(root.querySelector("#appearance-hex-status")!.textContent).toContain("#RRGGBB");
    expect(hex.validationMessage).toContain("six-digit");
  });

  it("round-trips appearance choices through the existing local workspace save", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "welcome-skip");
    clickId(root, "journey-step-fit");
    clickId(root, "appearance-toggle");
    const hex = root.querySelector<HTMLInputElement>("#appearance-hex")!;
    hex.value = "#456789";
    hex.dispatchEvent(new Event("change", { bubbles: true }));
    root.querySelector<HTMLButtonElement>('[data-texture="rib"]')!.click();
    const shine = root.querySelector<HTMLInputElement>("#appearance-shine")!;
    shine.value = "35";
    shine.dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, "save-pattern");
    hex.value = "#AABBCC";
    hex.dispatchEvent(new Event("change", { bubbles: true }));
    clickId(root, "load-pattern");
    clickId(root, "workspace-confirm-accept");
    expect(root.querySelector<HTMLInputElement>("#appearance-hex")!.value).toBe("#456789");
    expect(root.querySelector<HTMLButtonElement>('[data-texture="rib"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLInputElement>("#appearance-shine")!.value).toBe("35");
  });

  it("switches the canvas to the body view when Body is clicked", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    const canvas = root.querySelector("#canvas-host svg")!.innerHTML;
    expect(canvas).toContain("Armhole depth"); // a body-view dimension label
    expect(canvas).toContain("(circ)"); // girth labels are marked
    expect(root.querySelector<HTMLButtonElement>("#view-body")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLButtonElement>("#view-pattern")!.getAttribute("aria-pressed")).toBe("false");
  });

  it("moves focus from a guidance note to its associated control", () => {
    localStorage.clear();
    const root = mount();
    document.body.appendChild(root);
    const review = root.querySelector<HTMLButtonElement>('button[data-guidance-focus="ease"]')!;
    review.dispatchEvent(new Event("click", { bubbles: true }));
    expect(document.activeElement).toBe(root.querySelector('input[data-field="ease"]'));
    const guidanceHost = root.querySelector<HTMLElement>("#guidance-host")!;
    guidanceHost.dispatchEvent(new Event("click", { bubbles: true }));
    const emptyFocus = document.createElement("button");
    emptyFocus.setAttribute("data-guidance-focus", "");
    guidanceHost.append(emptyFocus);
    emptyFocus.dispatchEvent(new Event("click", { bubbles: true }));
    root.remove();
  });

  it("handles inspector menus, missing guidance targets, and preview spotlights safely", () => {
    localStorage.clear();
    const root = mount();
    const row = root.querySelector<HTMLElement>('[data-dim-row="chest"]')!;
    row.dispatchEvent(new Event("mouseenter"));
    clickId(root, "assembled-preview-toggle");
    row.dispatchEvent(new Event("mouseenter"));
    clickId(root, "assembled-preview-toggle");
    const unknownRow = document.createElement("div");
    unknownRow.dataset.dimRow = "mystery";
    root.append(unknownRow);
    clickId(root, "garment-tee");
    unknownRow.dispatchEvent(new Event("mouseenter"));

    const advanced = root.querySelector<HTMLDetailsElement>("#advanced-views")!;
    advanced.open = true;
    clickId(root, "view-nest");
    advanced.open = true;
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    root.querySelector<HTMLElement>("#style-host")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    root.querySelector<HTMLButtonElement>('[data-style-target="Classic tee"]')!.click();
    root.querySelector<HTMLElement>("#stretch-host")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    root.querySelector<HTMLButtonElement>('[data-material-option="Cotton jersey"]')!.click();

    const missingFocus = document.createElement("button");
    missingFocus.dataset.guidanceFocus = "missing";
    root.querySelector("#guidance-host")!.append(missingFocus);
    missingFocus.click();
    const missingCorrection = document.createElement("button");
    missingCorrection.id = "journey-correction";
    missingCorrection.dataset.correctionStep = "measure";
    root.append(missingCorrection);
    missingCorrection.click();
    const outsideMenu = document.createElement("button");
    outsideMenu.id = "outside-menu";
    root.append(outsideMenu);
    advanced.open = true;
    outsideMenu.click();
    const emptyIgnore = document.createElement("button");
    emptyIgnore.dataset.ignoreGuidance = "";
    root.querySelector("#canvas-host")!.append(emptyIgnore);
    emptyIgnore.click();
    const emptyRestore = document.createElement("button");
    emptyRestore.dataset.restoreGuidance = "";
    root.querySelector("#canvas-host")!.append(emptyRestore);
    emptyRestore.click();
    root.querySelector<HTMLButtonElement>("#journey-step-output")!.dispatchEvent(new Event("click", { bubbles: true }));

    const invalid = mount();
    clickIfPresent(invalid, "welcome-skip");
    clickId(invalid, "garment-woven-shirt");
    const option = invalid.querySelector<HTMLInputElement>('[data-option="buttonCount"]')!;
    option.value = "6.5";
    option.dispatchEvent(new Event("input"));
    clickId(invalid, "journey-step-fit");
    clickId(invalid, "journey-next");
    expect(invalid.querySelector("#journey-host")!.textContent).toContain("Current stage: 4 Check");
  });

  it("routes a field-backed journey correction to its input", () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    clickIfPresent(root, "welcome-skip");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "";
    chest.dispatchEvent(new Event("input"));
    clickId(root, "journey-step-fit");
    root.querySelector<HTMLButtonElement>("#journey-correction")!.click();
    expect(document.activeElement).toBe(root.querySelector('input[data-field="chest"]'));
    root.remove();
  });

  it("supports readable single-figure body focus and bounded zoom", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#body-front")!.dispatchEvent(new Event("click"));
    expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(1);
    expect(root.querySelector<HTMLButtonElement>("#body-front")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#inspection-content svg")!.getAttribute("aria-label")).toContain("Body figure inspection");
    root.querySelector<HTMLButtonElement>('button[data-inspection-zoom="in"]')!
      .dispatchEvent(new Event("click", { bubbles: true }));
    expect(root.querySelector("#inspection-zoom")!.textContent).toBe("125%");
    root.querySelector<HTMLButtonElement>('button[data-inspection-zoom="fit"]')!
      .dispatchEvent(new Event("click", { bubbles: true }));
    expect(root.querySelector("#inspection-zoom")!.textContent).toBe("100%");
    root.querySelector<HTMLButtonElement>('button[data-inspection-zoom="out"]')!
      .dispatchEvent(new Event("click", { bubbles: true }));
    expect(root.querySelector("#inspection-zoom")!.textContent).toBe("75%");
  });

  it("uses the solid inspection-toolbar grouping by default and preserves exact flag-off markup", () => {
    localStorage.clear();
    const enabled = mount();
    const enabledToolbar = enabled.querySelector<HTMLElement>("#inspection-toolbar")!;
    expect(enabledToolbar.classList.contains("uiq-inspection-toolbar")).toBe(true);
    expect(enabledToolbar.classList.contains("uiq-inspection-toolbar--opaque")).toBe(true);
    expect(enabledToolbar.querySelectorAll("button[data-inspection-zoom]")).toHaveLength(3);
    expect(enabledToolbar.querySelectorAll(".uiq-inspection-toolbar__button")).toHaveLength(3);
    enabled.querySelector<HTMLButtonElement>('button[data-inspection-zoom="out"]')!.click();
    expect(enabled.querySelector("#inspection-zoom")!.textContent).toBe("75%");
    enabled.querySelector<HTMLButtonElement>('button[data-inspection-zoom="fit"]')!.click();
    expect(enabled.querySelector("#inspection-zoom")!.textContent).toBe("100%");

    const disabled = mount({ uiqInspectionToolbarEnabled: false });
    const expected = document.createElement("div");
    expected.innerHTML = inspectionMarkup("<p>fixture</p>", "pattern");
    const disabledToolbar = disabled.querySelector<HTMLElement>("#inspection-toolbar")!;
    expect(disabledToolbar.outerHTML).toBe(expected.querySelector<HTMLElement>("#inspection-toolbar")!.outerHTML);
    expect(disabledToolbar.classList.contains("uiq-inspection-toolbar")).toBe(false);
    expect(disabledToolbar.querySelectorAll(".uiq-inspection-toolbar__button")).toHaveLength(0);
    disabled.querySelector<HTMLButtonElement>('button[data-inspection-zoom="out"]')!.click();
    expect(disabled.querySelector("#inspection-zoom")!.textContent).toBe("75%");
  });

  it("keeps solid-only toolbar classes on paused renders and exact legacy fallback when disabled", () => {
    localStorage.clear();
    const enabled = mount({ uiqInspectionToolbarEnabled: true });
    const enabledChest = enabled.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    enabledChest.value = "";
    enabledChest.dispatchEvent(new Event("input", { bubbles: true }));
    expect(enabled.querySelector("#canvas-host [role='status']")?.textContent).toContain("Draft paused");
    expect(enabled.querySelector<HTMLElement>("#inspection-toolbar")!.classList.contains("uiq-inspection-toolbar--opaque")).toBe(true);

    const disabled = mount({ uiqInspectionToolbarEnabled: false });
    const disabledChest = disabled.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    disabledChest.value = "";
    disabledChest.dispatchEvent(new Event("input", { bubbles: true }));
    expect(disabled.querySelector("#canvas-host [role='status']")?.textContent).toContain("Draft paused");
    const expected = document.createElement("div");
    expected.innerHTML = inspectionMarkup("<p>fixture</p>", "pattern");
    const disabledToolbar = disabled.querySelector<HTMLElement>("#inspection-toolbar")!;
    expect(disabledToolbar.outerHTML).toBe(expected.querySelector<HTMLElement>("#inspection-toolbar")!.outerHTML);
  });

  it("keeps the back body figure named and fits a wide inspection SVG", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#body-back")!.dispatchEvent(new Event("click"));
    expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(1);
    expect(root.querySelector<HTMLButtonElement>("#body-back")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#inspection-content svg")!.getAttribute("aria-label")).toContain("Body figure inspection");

    const viewport = root.querySelector<HTMLElement>("#inspection-viewport")!;
    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 600 });
    root.querySelector<HTMLElement>("#analysis-host")!.innerHTML = '<svg viewBox="0 0 100 100"></svg>';
    window.dispatchEvent(new Event("resize"));
    expect(root.querySelector<SVGSVGElement>("#analysis-host svg")!.style.width).toBe("520px");
    expect(root.querySelector<SVGSVGElement>("#analysis-host svg")!.style.height).toBe("520px");

    root.querySelector<HTMLElement>("#inspection-title")!.remove();
    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 16 });
    root.querySelector<HTMLElement>("#analysis-host")!.innerHTML = '<svg viewBox="0 0 0 100"></svg>';
    window.dispatchEvent(new Event("resize"));
    root.querySelector<HTMLElement>("#analysis-host")!.innerHTML = "<svg></svg>";
    window.dispatchEvent(new Event("resize"));
  });

  it("fits both body figures within a short viewport and preserves their aspect ratios through zoom and reset", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "garment-hoodie");
    clickId(root, "view-body");
    const viewport = root.querySelector<HTMLElement>("#inspection-viewport")!;
    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 600 });
    Object.defineProperty(viewport, "clientHeight", { configurable: true, value: 140 });
    root.querySelector<HTMLButtonElement>('button[data-inspection-zoom="fit"]')!.click();
    const figures = [...root.querySelectorAll<SVGSVGElement>("#analysis-host svg")];
    expect(figures).toHaveLength(2);
    for (const figure of figures) {
      const [, , width, height] = figure.getAttribute("viewBox")!.split(" ").map(Number);
      expect(parseFloat(figure.style.height)).toBe(96);
      expect(parseFloat(figure.style.width)).toBeCloseTo(96 * width / height, 0);
    }
    root.querySelector<HTMLButtonElement>('button[data-inspection-zoom="in"]')!.click();
    expect(parseFloat(figures[0].style.height)).toBe(120);
    root.querySelector<HTMLButtonElement>('button[data-inspection-zoom="fit"]')!.click();
    expect(parseFloat(figures[0].style.height)).toBe(96);
  });

  it("offers the schematic Side body view for both upper and lower garments", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#welcome-skip")!.dispatchEvent(new Event("click", { bubbles: true }));
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    expect(root.querySelector<HTMLElement>("#body-croquis-toggle-host")!.style.display).toBe("flex");

    root.querySelector<HTMLButtonElement>("#body-side")!.dispatchEvent(new Event("click"));
    let side = root.querySelector("#canvas-host svg")!;
    expect(side.getAttribute("data-croquis-region")).toBe("upper");
    expect(side.getAttribute("data-croquis-view")).toBe("side");
    expect(side.querySelector('[data-part="side-silhouette"]')).not.toBeNull();
    expect(side.querySelector("[data-dim]")).toBeNull(); // no side-specific measurements exist
    expect(side.textContent).toContain("SIDE · SCHEMATIC");
    expect(root.querySelector<HTMLButtonElement>("#body-side")!.getAttribute("aria-pressed")).toBe("true");

    root.querySelector<HTMLButtonElement>("#garment-skirt")!.dispatchEvent(new Event("click"));
    side = root.querySelector("#canvas-host svg")!;
    expect(side.getAttribute("data-croquis-region")).toBe("lower");
    expect(side.getAttribute("data-croquis-view")).toBe("side");
    expect(side.querySelector('[data-part="side-silhouette"]')).not.toBeNull();
    expect(root.querySelector<HTMLElement>("#body-croquis-toggle-host")!.style.display).toBe("flex");
    expect(root.querySelector<HTMLButtonElement>("#body-side")!.getAttribute("aria-pressed")).toBe("true");

    root.querySelector<HTMLButtonElement>("#body-front-back")!.dispatchEvent(new Event("click"));
    expect(root.querySelector('[data-dim="waist"]')).not.toBeNull();
    expect(root.querySelector('[data-part="side-silhouette"]')).toBeNull();
    expect(root.querySelector<HTMLButtonElement>("#body-front-back")!.getAttribute("aria-pressed")).toBe("true");

    root.querySelector<HTMLButtonElement>("#garment-polo")!.dispatchEvent(new Event("click"));
    expect(root.querySelector<HTMLElement>("#body-croquis-toggle-host")!.style.display).toBe("flex");
    expect(root.querySelector<HTMLButtonElement>("#body-front-back")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(2);
  });

  it("integrates shorts controls, woven material, real-role Body views, and assembled output", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "garment-shorts");

    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Cotton woven");
    expect(root.querySelector<HTMLInputElement>('[data-option="shortsInseam"]')!.value).toBe("20");
    expect(root.querySelector<HTMLInputElement>('[data-option="hemOpening"]')!.value).toBe("60");
    expect(root.querySelector<HTMLInputElement>('[data-option="pocketBagDepth"]')!.value).toBe("13");
    expect(root.querySelector('input[data-field="knee"]')).toBeNull();
    expect(root.querySelector("#controls-panel")!.textContent).toContain("Target finished thigh girth");
    const thighTarget = root.querySelector<HTMLElement>('[data-dim-row="thigh"]')!;
    expect(thighTarget.textContent).toContain("finished · circ");
    expect(thighTarget.closest("[data-control-page]")?.getAttribute("data-control-label")).toBe("Finished targets");

    const length = root.querySelector<HTMLInputElement>('[data-option="shortsInseam"]')!;
    length.value = "46";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    expect(length.value).toBe("46");
    expect(length.getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector<HTMLElement>("#error-option-shortsInseam")!.textContent).toContain("45");
    length.value = "20";
    length.dispatchEvent(new Event("input", { bubbles: true }));

    root.querySelector<HTMLButtonElement>('[data-material-option="Cotton jersey"]')!.click();
    expect(root.querySelector("#guidance-host")!.textContent).toContain("stable woven material");
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
    root.querySelector<HTMLButtonElement>('[data-material-option="Cotton woven"]')!.click();

    clickId(root, "view-body");
    let svgs = root.querySelectorAll<SVGSVGElement>("#analysis-host svg");
    expect(svgs).toHaveLength(2);
    expect(svgs[0].getAttribute("data-croquis-view")).toBe("front");
    expect(svgs[0].querySelector('[data-role="frontLeft"]')).not.toBeNull();
    expect(svgs[0].querySelector('[data-role="waistband"]')).not.toBeNull();
    expect(svgs[0].querySelector('[data-role="pocketBagLeft"]')).not.toBeNull();
    expect(svgs[0].querySelector('[data-dim="thigh"]')?.textContent).toContain("Finished thigh target");
    expect(`${svgs[0].textContent}${svgs[0].innerHTML}`).not.toMatch(/knee/i);

    clickId(root, "body-front");
    svgs = root.querySelectorAll<SVGSVGElement>("#analysis-host svg");
    expect(svgs).toHaveLength(1);
    expect(svgs[0].getAttribute("data-croquis-view")).toBe("front");
    expect(svgs[0].querySelector('[data-role="frontLeft"]')).not.toBeNull();

    clickId(root, "body-back");
    svgs = root.querySelectorAll<SVGSVGElement>("#analysis-host svg");
    expect(svgs).toHaveLength(1);
    expect(svgs[0].getAttribute("data-croquis-view")).toBe("back");
    expect(svgs[0].querySelector('[data-role="backLeft"]')).not.toBeNull();

    clickId(root, "body-side");
    const side = root.querySelector<SVGSVGElement>("#analysis-host svg")!;
    expect(side.getAttribute("data-croquis-view")).toBe("side");
    expect(side.querySelector('[data-part="side-silhouette"]')).not.toBeNull();
    expect(side.textContent).toContain("SHORTS DRAFT");
    expect(side.textContent).not.toMatch(/knee/i);

    clickId(root, "assembled-preview-toggle");
    const assembled = root.querySelector<SVGSVGElement>("#garment-host svg")!;
    expect(assembled.getAttribute("data-garment")).toBe("shorts");
    expect(assembled.querySelector('[data-role="frontLeft"]')).not.toBeNull();
    expect(assembled.querySelector('[data-role="backLeft"]')).not.toBeNull();
    expect(assembled.querySelector('[data-role="waistband"]')).not.toBeNull();
    expect(assembled.querySelector('[data-role="flyShield"]')).not.toBeNull();
    expect(assembled.querySelector('[data-role="pocketBagRight"]')).not.toBeNull();
    expect(assembled.querySelector("parsererror")).toBeNull();
    expect(assembled.textContent).not.toMatch(/knee/i);
  });

  it("preserves shorts option raw state through recovery and bounded undo/redo", () => {
    localStorage.clear();
    const first = mount();
    clickId(first, "garment-shorts");
    const length = first.querySelector<HTMLInputElement>('[data-option="shortsInseam"]')!;
    const waist = first.querySelector<HTMLInputElement>('[data-field="waist"]')!.value;
    length.value = "24";
    length.dispatchEvent(new Event("input", { bubbles: true }));
    clickId(first, "undo-pattern");
    expect(first.querySelector<HTMLInputElement>('[data-option="shortsInseam"]')!.value).toBe("20");
    expect(first.querySelector<HTMLInputElement>('[data-field="waist"]')!.value).toBe(waist);
    clickId(first, "redo-pattern");
    expect(first.querySelector<HTMLInputElement>('[data-option="shortsInseam"]')!.value).toBe("24");

    const pocketDrop = first.querySelector<HTMLInputElement>('[data-option="pocketDrop"]')!;
    pocketDrop.value = "";
    pocketDrop.dispatchEvent(new Event("input", { bubbles: true }));
    const recovered = mount();
    recovered.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    expect(recovered.querySelector<HTMLButtonElement>("#garment-shorts")!.getAttribute("aria-pressed")).toBe("true");
    expect(recovered.querySelector<HTMLInputElement>('[data-option="shortsInseam"]')!.value).toBe("24");
    expect(recovered.querySelector<HTMLInputElement>('[data-option="pocketDrop"]')!.value).toBe("");
    expect(recovered.querySelector<HTMLInputElement>('[data-option="pocketDrop"]')!.getAttribute("aria-invalid")).toBe("true");
  });

  it("draws the tank without a sleeve, in both the body view and the assembled view (Slice 60)", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-tank")!.dispatchEvent(new Event("click"));

    const garment = root.querySelector("#garment-host svg")!.innerHTML;
    expect(garment).not.toContain("stroke-dasharray"); // no armhole seam — nothing sews to it
    expect(garment).toContain("C 13.75 9 20 19 27.5 24"); // exact drafted armhole
    expect(root.querySelector('input[data-field="neckWidthEase"]')).not.toBeNull();

    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    const body = root.querySelector("#canvas-host svg")!.innerHTML;
    expect(body).not.toContain("Sleeve"); // sleeveLength isn't one of the tank's fields
    expect(body).not.toContain("Bicep");
    expect(body).toContain("Armhole depth"); // the tank DOES still use this one
    expect(body).toContain("C 13.75 9 20 19 27.5 24");
  });

  it("still draws the tee WITH a sleeve — the fix is garment-specific, not global", () => {
    const root = mount();
    const garment = root.querySelector("#garment-host svg")!.innerHTML;
    expect(garment).toContain("stroke-dasharray");
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host svg")!.innerHTML).toContain("Sleeve");
  });

  it("creates a scale-marked Tee neckband template from the live half-necklines", () => {
    const tee = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const block = tee.draft(STANDARD_M);
    const front = rolePiece(block, "front");
    const back = rolePiece(block, "back");
    const svg = teeNeckbandTemplateSvg([front, back], 75, 2);
    const document = new DOMParser().parseFromString(svg, "image/svg+xml");
    const root = document.documentElement;
    const necklineCm = 2 * (
      edgeLength(pieceEdge(front, "neckline")) + edgeLength(pieceEdge(back, "neckline"))
    );
    const cutLengthCm = necklineCm * 0.75 + 2;
    const cutWidthCm = 2 * (2 + 0.6);
    const formatted = (value: number): string => Number(value.toFixed(3)).toString();

    expect(document.querySelector("parsererror")).toBeNull();
    expect(root.getAttribute("width")).toBe(`${formatted(cutLengthCm + 2)}cm`);
    expect(root.getAttribute("height")).toBe(`${formatted(2 + cutWidthCm + 2.4)}cm`);
    expect(root.getAttribute("data-neckline-circumference-cm")).toBe(formatted(necklineCm));
    expect(root.getAttribute("data-loop-seamline-cm")).toBe(formatted(necklineCm * 0.75));
    expect(root.getAttribute("data-cut-length-cm")).toBe(formatted(cutLengthCm));
    expect(root.getAttribute("data-cut-width-cm")).toBe(formatted(cutWidthCm));
    expect(root.querySelectorAll("[data-neckline-seamline]")).toHaveLength(2);
    expect(root.querySelectorAll("[data-end-seamline]")).toHaveLength(2);
    expect(root.querySelectorAll("[data-quarter-notch]")).toHaveLength(3);
    expect(root.querySelector("[data-fold-line]")).not.toBeNull();
    expect(root.querySelector("[data-stretch-direction='lengthwise']")).not.toBeNull();
    const cutInstruction = [...root.querySelectorAll("text")].find((node) => node.textContent?.includes("CUT 1 RIB"))!;
    const cutOutline = root.querySelector("[data-cut-outline]")!;
    expect(cutInstruction.textContent).toContain("FOLD ON DASH-DOT LINE");
    expect(Number(cutInstruction.getAttribute("y"))).toBeLessThan(Number(cutOutline.getAttribute("y")));
    expect([...root.querySelectorAll("text")].find((node) => node.textContent?.includes("seam allowance"))
      ?.getAttribute("font-size")).toBe("0.22");
    const calibration = root.querySelector("[data-calibration-length-cm='10']")!;
    expect(calibration.getAttribute("x2")).toBe(String(Number(calibration.getAttribute("x1")) + 10));
    expect(root.textContent).toContain("75.0%");
    expect(root.textContent).toContain("fit/recovery not validated");
  });

  it("uses frozen custom-size neckband options and falls back to live Tee controls", () => {
    const current = { teeNeckbandLengthPercent: 75, teeNeckbandFinishedWidthCm: 2 };
    const planned = { options: { teeNeckbandLengthPercent: 86, teeNeckbandFinishedWidthCm: 2.4 } };
    const legacy = { options: { chestEase: 10 } };
    const partial = { options: { teeNeckbandLengthPercent: 86 } };

    expect(teeNeckbandSettings(undefined, current)).toEqual({ lengthPercent: 75, finishedWidthCm: 2 });
    expect(teeNeckbandSettings(planned, current)).toEqual({ lengthPercent: 86, finishedWidthCm: 2.4 });
    expect(teeNeckbandSettings(legacy, current)).toEqual({ lengthPercent: 75, finishedWidthCm: 2 });
    expect(teeNeckbandSettings(partial, current)).toEqual({ lengthPercent: 86, finishedWidthCm: 2 });
  });

  it("rejects invalid neckband settings and incomplete or unusable Tee geometry", () => {
    const tee = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const block = tee.draft(STANDARD_M);
    const front = rolePiece(block, "front");
    const back = rolePiece(block, "back");
    const linePiece = (name: string, endX: number): Piece => ({
      name,
      onFold: true,
      edges: [{ kind: "line", name: "neckline", start: { x: 0, y: 0 }, end: { x: endX, y: 0 } }],
    });

    expect(() => teeNeckbandTemplateSvg([back], 75, 2)).toThrow("front and back pieces");
    expect(() => teeNeckbandTemplateSvg([front], 75, 2)).toThrow("front and back pieces");
    expect(() => teeNeckbandTemplateSvg([
      { ...front, edges: front.edges.filter((edge) => edge.name !== "neckline") }, back,
    ], 75, 2)).toThrow('has no edge named "neckline"');
    expect(() => teeNeckbandTemplateSvg([linePiece("front", Number.POSITIVE_INFINITY), linePiece("back", 3)], 75, 2))
      .toThrow("geometry is not usable");
    expect(() => teeNeckbandTemplateSvg([linePiece("front", 3), linePiece("back", 0)], 75, 2))
      .toThrow("geometry is not usable");
    expect(() => teeNeckbandTemplateSvg([front, back], 74, 2)).toThrow("Neckband length must be");
    expect(() => teeNeckbandTemplateSvg([front, back], 91, 2)).toThrow("Neckband length must be");
    expect(() => teeNeckbandTemplateSvg([front, back], Number.NaN, 2)).toThrow("Neckband length must be");
    expect(() => teeNeckbandTemplateSvg([front, back], 75, 1.4)).toThrow("Finished neckband width must be");
    expect(() => teeNeckbandTemplateSvg([front, back], 75, 3.1)).toThrow("Finished neckband width must be");
    expect(() => teeNeckbandTemplateSvg([front, back], 75, Number.NaN)).toThrow("Finished neckband width must be");
    expect(() => teeNeckbandTemplateSvg([front, back], 90, 3)).not.toThrow();
  });

  it("keeps the neckband control Tee-only and downloads the selected adjustable template separately", async () => {
    const files = new Map<string, string>();
    window.electronAPI = {
      saveFile: vi.fn(async (filename: string, content: string) => {
        files.set(filename, content);
        return { saved: true, filePath: filename };
      }),
    };
    try {
      const root = mount();
      const teeRecipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
      expect(teeRecipe.options?.map((option) => option.id)).not.toEqual(expect.arrayContaining([
        "teeNeckbandLengthPercent", "teeNeckbandFinishedWidthCm",
      ]));
      expect(root.querySelector('#controls-panel input[data-option="teeNeckbandLengthPercent"]')).toBeNull();
      expect(root.querySelector('#controls-panel input[data-option="teeNeckbandFinishedWidthCm"]')).toBeNull();
      const ratio = root.querySelector<HTMLInputElement>('input[data-tee-neckband-option="teeNeckbandLengthPercent"]')!;
      const finishedWidth = root.querySelector<HTMLInputElement>('input[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]')!;
      expect(ratio.value).toBe("75");
      expect(finishedWidth.value).toBe("2");
      reachExportStage(root);
      ratio.value = "85";
      ratio.dispatchEvent(new Event("input", { bubbles: true }));
      finishedWidth.value = "2.3";
      finishedWidth.dispatchEvent(new Event("input", { bubbles: true }));
      expect(root.querySelector<HTMLButtonElement>("#journey-step-output")?.getAttribute("aria-current")).toBe("step");
      clickId(root, "export-tee-neckband");
      await vi.waitFor(() => expect(files.has("tee-M-neckband.svg")).toBe(true));

      expect([...files.keys()]).toEqual(["tee-M-neckband.svg"]);
      expect(files.get("tee-M-neckband.svg")).toContain("at 85.0%");
      expect(files.get("tee-M-neckband.svg")).toContain('data-cut-width-cm="5.8"');
      expect(files.get("tee-M-neckband.svg")).toContain('data-calibration-length-cm="10"');

      const scope = root.querySelector<HTMLElement>('[data-export-scope="tee-neckband"]')!;
      clickId(root, "garment-tank");
      expect(scope.hidden).toBe(true);
      root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled = false;
      clickId(root, "export-tee-neckband");
      expect(files.size).toBe(1);
      clickId(root, "garment-tee");
      expect(scope.hidden).toBe(false);
    } finally {
      delete window.electronAPI;
    }
  });

  it("derives the selected-size Scoop neckband output from the active rounded neckline", async () => {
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
      clickId(root, "starter-tee-scoop-digital-v1");
      reachExportStage(root);
      expect(root.querySelector<HTMLButtonElement>("#export-tee-neckband")!.disabled).toBe(false);
      clickId(root, "export-tee-neckband");
      await vi.waitFor(() => expect(files.has("tee-M-neckband.svg")).toBe(true));

      const output = files.get("tee-M-neckband.svg")!;
      const circumference = Number(output.match(/data-neckline-circumference-cm="([^"]+)"/)?.[1]);
      const entry = STARTER_REGISTRY.entries.find((candidate) => candidate.entryId === "tee-scoop-digital-v1")!;
      const tee = GARMENTS.find((candidate) => candidate.name === "tee")!;
      const selectedBlock = tee.draft(
        { ...STANDARD_M, ...entry.configuration.measurements },
        entry.configuration.options,
      );
      const expectedCircumference = 2 * (
        edgeLength(pieceEdge(rolePiece(selectedBlock, "front"), "neckline")) +
        edgeLength(pieceEdge(rolePiece(selectedBlock, "back"), "neckline"))
      );
      expect(circumference).toBeCloseTo(expectedCircumference, 3);
      expect(output).toContain("selected Tee front and back neckline curves");
      root.remove();
    } finally {
      delete window.electronAPI;
      localStorage.clear();
    }
  });

  it("round-trips neckband settings across a Tee body-option edit, Save/Load, and export", async () => {
    localStorage.clear();
    const root = mount();
    const style = root.querySelector<HTMLSelectElement>("#style-target")!;
    style.value = "Classic tee";
    style.dispatchEvent(new Event("change", { bubbles: true }));
    root.querySelector<HTMLButtonElement>('[data-set-option="chestEase"]')!.click();
    const chestEase = root.querySelector<HTMLInputElement>('[data-option="chestEase"]')!;
    chestEase.value = "7";
    chestEase.dispatchEvent(new Event("input", { bubbles: true }));
    const ratio = root.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandLengthPercent]')!;
    const width = root.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandFinishedWidthCm]')!;
    clickId(root, "save-pattern");
    ratio.value = "84";
    ratio.dispatchEvent(new Event("input", { bubbles: true }));
    width.value = "2.4";
    width.dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, "load-pattern");
    clickId(root, "workspace-confirm-accept");
    expect(ratio.value).toBe("75");
    expect(width.value).toBe("2");
    ratio.value = "84";
    ratio.dispatchEvent(new Event("input", { bubbles: true }));
    width.value = "2.4";
    width.dispatchEvent(new Event("input", { bubbles: true }));
    chestEase.value = "8";
    chestEase.dispatchEvent(new Event("input", { bubbles: true }));
    expect(ratio.value).toBe("84");
    expect(width.value).toBe("2.4");
    clickId(root, "save-pattern");
    ratio.value = "78";
    ratio.dispatchEvent(new Event("input", { bubbles: true }));
    width.value = "2.1";
    width.dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, "load-pattern");
    clickId(root, "workspace-confirm-accept");
    expect(ratio.value).toBe("84");
    expect(width.value).toBe("2.4");
    expect(root.querySelector<HTMLInputElement>('[data-option="chestEase"]')!.value).toBe("8");

    const files = new Map<string, string>();
    window.electronAPI = {
      saveFile: vi.fn(async (filename: string, content: string) => {
        files.set(filename, content);
        return { saved: true, filePath: filename };
      }),
    };
    try {
      reachExportStage(root);
      clickId(root, "export-tee-neckband");
      await vi.waitFor(() => expect(files.has("tee-M-neckband.svg")).toBe(true));
      expect(files.get("tee-M-neckband.svg")).toContain("at 84.0%");
      expect(files.get("tee-M-neckband.svg")).toContain('data-cut-width-cm="6"');
    } finally {
      delete window.electronAPI;
    }
  });
  it("hydrates saved neckband output settings when reopening the workspace", () => {
    localStorage.clear();
    const first = mount();
    const ratio = first.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandLengthPercent]')!;
    const width = first.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandFinishedWidthCm]')!;
    ratio.value = "87";
    ratio.dispatchEvent(new Event("input", { bubbles: true }));
    width.value = "2.7";
    width.dispatchEvent(new Event("input", { bubbles: true }));
    clickId(first, "save-pattern");

    const reopened = mount();
    expect(reopened.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandLengthPercent]')!.value).toBe("87");
    expect(reopened.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandFinishedWidthCm]')!.value).toBe("2.7");
  });

  it("restores neckband output settings from local recovery", () => {
    localStorage.clear();
    const first = mount();
    const ratio = first.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandLengthPercent]')!;
    const width = first.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandFinishedWidthCm]')!;
    ratio.value = "86";
    ratio.dispatchEvent(new Event("input", { bubbles: true }));
    width.value = "2.6";
    width.dispatchEvent(new Event("input", { bubbles: true }));

    const recovered = mount();
    expect(recovered.querySelector("#recovery-host")?.textContent).toContain("Unfinished draft found");
    recovered.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    expect(recovered.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandLengthPercent]')!.value).toBe("86");
    expect(recovered.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandFinishedWidthCm]')!.value).toBe("2.6");
  });

  it("rejects invalid neckband output settings with a specific correction and no download", () => {
    const saveFile = vi.fn(async () => ({ saved: true }));
    window.electronAPI = { saveFile };
    try {
      const root = mount();
      reachExportStage(root);
      const ratio = root.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandLengthPercent]')!;
      const width = root.querySelector<HTMLInputElement>('[data-tee-neckband-option=teeNeckbandFinishedWidthCm]')!;
      ratio.value = "74";
      ratio.dispatchEvent(new Event("input", { bubbles: true }));
      expect(ratio.validationMessage).toContain("75–90%");
      expect(root.querySelector("#tee-neckband-control-error")?.textContent).toContain("75–90%");
      ratio.value = "91";
      ratio.dispatchEvent(new Event("input", { bubbles: true }));
      expect(ratio.validationMessage).toContain("75–90%");
      ratio.value = "75.5";
      ratio.dispatchEvent(new Event("input", { bubbles: true }));
      expect(ratio.validationMessage).toContain("increments of 1%");
      width.value = "2.35";
      width.dispatchEvent(new Event("input", { bubbles: true }));
      expect(width.validationMessage).toContain("0.1 cm");
      ratio.value = "";
      ratio.dispatchEvent(new Event("input", { bubbles: true }));
      expect(ratio.validationMessage).toContain("enter a value");
      Object.defineProperty(ratio, "value", { configurable: true, value: "1e999" });
      ratio.dispatchEvent(new Event("input", { bubbles: true }));
      expect(ratio.getAttribute("aria-invalid")).toBe("true");
      clickId(root, "export-tee-neckband");
      expect(saveFile).not.toHaveBeenCalled();
      expect(root.querySelector("#persist-status")?.textContent).toContain("finite number");
    } finally {
      delete window.electronAPI;
    }
  });
  it("reports neckband template generation errors without writing a partial file", () => {
    const generate = vi.spyOn(teeDrafting, "teeNeckbandTemplateSvg")
      .mockImplementationOnce(() => { throw new Error("neckline geometry unavailable"); })
      .mockImplementationOnce(() => { throw "non-Error geometry failure"; });
    const saveFile = vi.fn(async () => ({ saved: true }));
    window.electronAPI = { saveFile };
    try {
      const root = mount();
      reachExportStage(root);
      clickId(root, "export-tee-neckband");
      expect(saveFile).not.toHaveBeenCalled();
      expect(root.querySelector("#persist-status")?.textContent).toContain("neckline geometry unavailable");

      const fallbackRoot = mount();
      reachExportStage(fallbackRoot);
      clickId(fallbackRoot, "export-tee-neckband");
      expect(saveFile).not.toHaveBeenCalled();
      expect(fallbackRoot.querySelector("#persist-status")?.textContent)
        .toContain("The neckband template could not be generated.");
    } finally {
      generate.mockRestore();
      delete window.electronAPI;
    }
  });

  it("downloads a file when an export button is clicked", () => {
    const created: string[] = [];
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
      created.push(this.download);
    });
    const root = mount();
    reachExportStage(root);
    root.querySelector<HTMLButtonElement>("#export-svg")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#export-dxf")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#export-pdf")!.dispatchEvent(new Event("click"));
    expect(created).toEqual(["tee-M.svg", "tee-M.dxf", "tee-M.pdf"]);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(3);
  });

  it("exports the opt-in source-bound CAD DXF and integrity package without changing the legacy DXF", async () => {
    const files = new Map<string, string>();
    window.electronAPI = { saveFile: vi.fn(async (filename: string, content: string) => {
      files.set(filename, content);
      return { saved: true, filePath: filename };
    }) };
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    try {
      const root = mount();
      reachExportStage(root);
      root.querySelector<HTMLButtonElement>("#export-cad-dxf")!.click();
      root.querySelector<HTMLButtonElement>("#export-dxf-source-package")!.click();
      await vi.waitFor(() => expect(files.size).toBe(2), { timeout: 10_000 });

      expect([...files.keys()].sort()).toEqual([
        "tee-M-cad-exchange-source.json", "tee-M-cad-exchange.dxf",
      ]);
      const packageJson = JSON.parse(files.get("tee-M-cad-exchange-source.json")!) as {
        dxf: string; manifest: { schemaVersion: string; profileLabel: string; units: { length: string } };
      };
      expect(files.get("tee-M-cad-exchange.dxf")).toBe(packageJson.dxf);
      expect(packageJson.manifest.schemaVersion).toBe("infinidrip.g04.dxf-package/5");
      expect(packageJson.manifest.profileLabel).toBe("generic-dxf-centimeters-with-recipe-marks");
      expect(packageJson.manifest.units.length).toBe("cm");
      expect(packageJson.dxf).toContain("$INSUNITS");
      expect(packageJson.dxf).toContain("POLYLINE");
    } finally {
      delete window.electronAPI;
    }
  });

  it("audits a returned CAD DXF from the app panel using local file readers", async () => {
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const graded = gradeRun(STANDARD_M, recipe.grade, recipe.sizes, recipe.draft)[0]!;
    const sourcePackage = await createDxfInterchangePackage(recipe, graded);
    const sourceFile = new File([""], "source.json");
    const returnedFile = new File([""], "returned.dxf");
    Object.defineProperty(sourceFile, "text", { value: async () => JSON.stringify(sourcePackage) });
    Object.defineProperty(returnedFile, "text", { value: async () => sourcePackage.dxf });
    const root = mount();
    try {
      reachExportStage(root);
      setFileInput(root.querySelector<HTMLInputElement>("#dxf-source-package-file")!, sourceFile);
      setFileInput(root.querySelector<HTMLInputElement>("#dxf-returned-file")!, returnedFile);
      root.querySelector<HTMLButtonElement>("#audit-dxf-return")!.click();
      await vi.waitFor(() => expect(root.querySelector("#dxf-audit-status")?.textContent).toContain("Passed:"));
      expect(root.querySelector("#dxf-audit-status")?.textContent).toContain("maximum difference 0.000000 cm");
    } finally {
      root.remove();
      vi.unstubAllGlobals();
    }
  }, 15_000);

  it("reports source-package export failures without silently producing either file", async () => {
    window.electronAPI = { saveFile: vi.fn(async () => ({ saved: true })) };
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const digest = vi.spyOn(webcrypto.subtle, "digest");
    try {
      const root = mount();
      reachExportStage(root);
      digest.mockRejectedValueOnce(new Error("hash unavailable"));
      root.querySelector<HTMLButtonElement>("#export-cad-dxf")!.click();
      await vi.waitFor(() => expect(root.querySelector("#persist-status")?.textContent)
        .toContain("CAD exchange export failed: hash unavailable"));

      digest.mockRejectedValueOnce("unknown CAD package failure");
      root.querySelector<HTMLButtonElement>("#export-cad-dxf")!.click();
      await vi.waitFor(() => expect(root.querySelector("#persist-status")?.textContent)
        .toContain("CAD exchange export failed: source package could not be created."));

      digest.mockRejectedValueOnce("unknown digest failure");
      root.querySelector<HTMLButtonElement>("#export-dxf-source-package")!.click();
      await vi.waitFor(() => expect(root.querySelector("#persist-status")?.textContent)
        .toContain("Source package export failed: source package could not be created."));

      digest.mockRejectedValueOnce(new Error("source package hash unavailable"));
      root.querySelector<HTMLButtonElement>("#export-dxf-source-package")!.click();
      await vi.waitFor(() => expect(root.querySelector("#persist-status")?.textContent)
        .toContain("Source package export failed: source package hash unavailable"));
      expect(window.electronAPI.saveFile).not.toHaveBeenCalled();
    } finally {
      digest.mockRestore();
      delete window.electronAPI;
    }
  });

  it("routes the download through window.electronAPI when running inside the desktop shell (Slice 46), skipping the Blob path entirely", async () => {
    const saveFile = vi.fn().mockResolvedValue({ saved: true, filePath: "/tmp/tee-M.svg" });
    window.electronAPI = { saveFile };
    URL.createObjectURL = vi.fn(() => "blob:test"); // must NOT be called on this path
    HTMLAnchorElement.prototype.click = vi.fn();
    try {
      const root = mount();
      reachExportStage(root);
      root.querySelector<HTMLButtonElement>("#export-svg")!.dispatchEvent(new Event("click"));
      await Promise.resolve();
      expect(saveFile).toHaveBeenCalledTimes(1);
      const [filename, content] = saveFile.mock.calls[0];
      expect(filename).toBe("tee-M.svg");
      expect(content).toContain("<svg"); // the real exported SVG text, not a stub
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
    } finally {
      // Every other test in this file assumes the plain-browser path — leaving
      // this set would silently break them by taking the Electron branch instead.
      delete window.electronAPI;
    }
  });

  it("routes a menu-triggered export (Slice 47) through the SAME button the mouse click uses, not a duplicated export path", async () => {
    const saveFile = vi.fn().mockResolvedValue({ saved: true });
    let registered: ((kind: string) => void) | undefined;
    window.electronAPI = {
      saveFile,
      onExportRequested: (cb) => { registered = cb; },
    };
    try {
      const root = mount();
      reachExportStage(root);
      expect(registered).toBeTypeOf("function"); // app.ts really registered a listener
      registered!("dxf"); // simulates "File > Export > DXF" being clicked in the real menu
      await Promise.resolve();
      expect(saveFile).toHaveBeenCalledTimes(1);
      const [filename, content] = saveFile.mock.calls[0];
      expect(filename).toBe("tee-M.dxf"); // proves #export-dxf's own handler ran, not a copy
      expect(content).toContain("POLYLINE"); // real DXF content, not a stub
    } finally {
      delete window.electronAPI;
    }
  });

  it("registers no menu listener at all when electronAPI has no onExportRequested (a plain browser tab)", () => {
    // Guards the optional chaining: mounting outside Electron must not throw
    // just because window.electronAPI is entirely absent.
    expect(() => mount()).not.toThrow();
  });

  it("downloads a whole-style tech pack, ignoring the per-size picker", () => {
    const created: string[] = [];
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
      created.push(this.download);
    });
    const root = mount();
    reachExportStage(root);
    const size = root.querySelector<HTMLSelectElement>("#export-size")!;
    const opts = [...root.querySelectorAll<HTMLOptionElement>("#export-size option")];
    size.value = opts[opts.length - 1].value;
    size.dispatchEvent(new Event("change"));
    root.querySelector<HTMLButtonElement>("#export-techpack")!.dispatchEvent(new Event("click"));
    expect(created).toEqual(["tee-techpack.pdf"]); // size picker does not rename it
  });

  it("downloads one selected-size Tee Tech Pack and preserves the whole-run bytes", async () => {
    const saveFile = vi.fn(async (filename: string, content: string) => ({ saved: true, filePath: `${filename}:${content.length}` }));
    window.electronAPI = { saveFile };
    try {
      const root = mount();
      reachExportStage(root);
      root.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
      const wholeRunBytes = saveFile.mock.calls[0]![1];

      const size = root.querySelector<HTMLSelectElement>("#export-size")!;
      size.value = "1";
      size.dispatchEvent(new Event("change", { bubbles: true }));
      const selectedLabel = size.options[size.selectedIndex]!.textContent!.trim();
      const selectedTechPack = root.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!;
      expect(selectedTechPack.disabled).toBe(false);
      expect(selectedTechPack.closest<HTMLElement>("[data-export-format]")!.hidden).toBe(false);
      selectedTechPack.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));

      const [filename, content] = saveFile.mock.calls[1]!;
      expect(filename).toBe(`tee-${selectedLabel}-selected-techpack.pdf`);
      expect(content).toContain(`Tee - ${selectedLabel} - Pattern Piece Overview \\(1/1\\)`);
      expect(content).toContain("Digital draft only; physical fit has not been validated.");
      for (const otherSize of ["XS", "S", "M", "L", "XL"].filter((label) => label !== selectedLabel)) {
        expect(content).not.toContain(`Tee - ${otherSize} - Pattern Piece Overview`);
      }

      root.querySelector<HTMLButtonElement>("#export-techpack")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledTimes(3));
      expect(saveFile.mock.calls[2]![1]).toBe(wholeRunBytes);
    } finally {
      delete window.electronAPI;
    }
  });

  it("hides and rejects the Tee selected-size Tech Pack for other garments", () => {
    const saveFile = vi.fn(async () => ({ saved: true }));
    window.electronAPI = { saveFile };
    try {
      const root = mount();
      clickId(root, "garment-tank");
      reachExportStage(root);
      const action = root.querySelector<HTMLButtonElement>("#export-tee-selected-techpack")!;
      expect(action.closest<HTMLElement>("[data-export-format]")!.hidden).toBe(true);
      action.click();
      expect(saveFile).not.toHaveBeenCalled();
    } finally {
      delete window.electronAPI;
    }
  });

  it("downloads a whole-run projector file, ignoring the per-size picker", () => {
    const created: string[] = [];
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
      created.push(this.download);
    });
    const root = mount();
    reachExportStage(root);
    const size = root.querySelector<HTMLSelectElement>("#export-size")!;
    size.value = "1";
    size.dispatchEvent(new Event("change"));
    root.querySelector<HTMLButtonElement>("#export-projector")!.dispatchEvent(new Event("click"));
    // every size rides in the file as a layer, so the picker does not rename it
    expect(created).toEqual(["tee-projector.svg"]);
  });

  it("downloads the A0 file at the picked size", () => {
    const created: string[] = [];
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
      created.push(this.download);
    });
    const root = mount();
    reachExportStage(root);
    const size = root.querySelector<HTMLSelectElement>("#export-size")!;
    size.value = "1";
    size.dispatchEvent(new Event("change"));
    root.querySelector<HTMLButtonElement>("#export-a0")!.dispatchEvent(new Event("click"));
    expect(created).toEqual(["tee-L-A0.pdf"]);
  });

  it("exports the chosen size: the picker drives the filename and the geometry", () => {
    const created: string[] = [];
    const blobs: string[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => { void b; return "blob:test"; }) as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const captured: string[] = [];
    // capture the SVG text handed to the blob so we can prove size L != size M
    const RealBlob = globalThis.Blob;
    globalThis.Blob = class extends RealBlob {
      constructor(parts: BlobPart[], opts?: BlobPropertyBag) {
        super(parts, opts);
        captured.push(String(parts[0]));
      }
    } as unknown as typeof Blob;
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
      created.push(this.download);
    });
    try {
      const root = mount();
      reachExportStage(root);
      const size = root.querySelector<HTMLSelectElement>("#export-size")!;
      // default is base M
      root.querySelector<HTMLButtonElement>("#export-svg")!.dispatchEvent(new Event("click"));
      const mSvg = captured.pop()!;
      // switch to L and export again
      size.value = "1";
      size.dispatchEvent(new Event("change"));
      root.querySelector<HTMLButtonElement>("#export-svg")!.dispatchEvent(new Event("click"));
      const lSvg = captured.pop()!;
      blobs.push(mSvg, lSvg);
      expect(created).toEqual(["tee-M.svg", "tee-L.svg"]);
      expect(lSvg).not.toBe(mSvg); // a larger size is genuinely different geometry
    } finally {
      globalThis.Blob = RealBlob;
    }
    expect(blobs).toHaveLength(2);
  });

  it("offers one export size per graded step, defaulting to the base", () => {
    const root = mount();
    const opts = [...root.querySelectorAll<HTMLOptionElement>("#export-size option")];
    expect(opts.map((o) => o.textContent)).toEqual(["XS", "S", "M", "L", "XL"]);
    expect(opts.find((o) => o.selected)!.textContent).toBe("M");
  });

  it("Save writes to localStorage and Load protects unsaved edits before restoring", () => {
    localStorage.clear();
    const root = mount();
    // Change a measurement then save
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "120";
    chest.dispatchEvent(new Event("input"));
    const savedCanvas = root.querySelector("#canvas-host svg")!.getAttribute("viewBox");
    root.querySelector<HTMLButtonElement>("#save-pattern")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#load-pattern")!.dispatchEvent(new Event("click"));
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("120");

    // Reset to default and verify it's different
    const currentChest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    currentChest.value = "100";
    currentChest.dispatchEvent(new Event("input"));
    const resetCanvas = root.querySelector("#canvas-host svg")!.getAttribute("viewBox");
    expect(resetCanvas).not.toBe(savedCanvas);

    // A dirty workspace must ask before replacing the current edit.
    root.querySelector<HTMLButtonElement>("#load-pattern")!.dispatchEvent(new Event("click"));
    const confirmation = root.querySelector<HTMLElement>("#workspace-confirm")!;
    expect(confirmation.hidden).toBe(false);
    root.querySelector<HTMLButtonElement>("#workspace-confirm-cancel")!.click();
    expect(confirmation.hidden).toBe(true);
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("100");

    // Accepting the same request restores the saved state.
    root.querySelector<HTMLButtonElement>("#load-pattern")!.click();
    root.querySelector<HTMLButtonElement>("#workspace-confirm-accept")!.click();
    expect(root.querySelector("#canvas-host svg")!.getAttribute("viewBox")).toBe(savedCanvas);
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("120");
  });

  it("closes the dirty-load confirmation with Escape and returns focus", () => {
    localStorage.clear();
    const root = mount();
    document.body.appendChild(root);
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "120";
    chest.dispatchEvent(new Event("input"));
    const load = root.querySelector<HTMLButtonElement>("#load-pattern")!;
    load.focus();
    load.click();
    const confirmation = root.querySelector<HTMLElement>("#workspace-confirm")!;
    expect(confirmation.hidden).toBe(false);
    confirmation.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(confirmation.hidden).toBe(true);
    expect(document.activeElement).toBe(load);
    root.remove();
  });

  it("closes a load confirmation safely when its pending request is gone", () => {
    localStorage.clear();
    const root = mount();
    const confirmation = root.querySelector<HTMLElement>("#workspace-confirm")!;
    confirmation.hidden = false;
    root.querySelector<HTMLButtonElement>("#workspace-confirm-accept")!.click();
    expect(confirmation.hidden).toBe(true);
  });

  it("recovers an unfinished input without allowing drafting or Save to accept it", () => {
    localStorage.clear();
    const first = mount();
    clickIfPresent(first, "welcome-skip");
    clickId(first, "garment-woven-shirt");
    const buttonCount = first.querySelector<HTMLInputElement>('[data-option="buttonCount"]')!;
    buttonCount.value = "6";
    buttonCount.dispatchEvent(new Event("input"));
    const firstChest = first.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    firstChest.value = "";
    firstChest.dispatchEvent(new Event("input"));

    const recovered = mount();
    expect(recovered.querySelector("#recovery-host")!.textContent).toContain("Unfinished draft found");
    recovered.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    expect(recovered.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("");
    expect(recovered.querySelector<HTMLInputElement>('[data-option="buttonCount"]')!.value).toBe("6");
    expect(recovered.querySelector("#canvas-host")!.textContent).toContain("Draft paused");
    recovered.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    expect(recovered.querySelector("#persist-status")!.textContent).toContain("Save failed");
  });

  it("discards an unfinished recovery draft explicitly", () => {
    localStorage.clear();
    const first = mount();
    const chest = first.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "";
    chest.dispatchEvent(new Event("input"));
    const recovered = mount();
    recovered.querySelector<HTMLButtonElement>("#recovery-discard")!.click();
    expect(recovered.querySelector("#recovery-host")!.textContent).toBe("");
    expect(localStorage.getItem("patternworks_recovery_v1")).toBeNull();
  });

  it("recovers when the local option map predates the active recipe", () => {
    localStorage.clear();
    const first = mount();
    const chest = first.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "";
    chest.dispatchEvent(new Event("input"));
    const recovery = JSON.parse(localStorage.getItem("patternworks_recovery_v1")!);
    delete recovery.rawOptions.tee;
    localStorage.setItem("patternworks_recovery_v1", JSON.stringify(recovery));
    const recovered = mount();
    recovered.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    expect(recovered.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("");
  });

  it("preserves an incomplete recipe option through recovery", () => {
    localStorage.clear();
    const first = mount();
    clickIfPresent(first, "welcome-skip");
    clickId(first, "garment-woven-shirt");
    const option = first.querySelector<HTMLInputElement>('[data-option="buttonCount"]')!;
    option.value = "";
    option.dispatchEvent(new Event("input"));
    const recovered = mount();
    recovered.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    expect(recovered.querySelector<HTMLInputElement>('[data-option="buttonCount"]')!.value).toBe("");
  });

  it("keeps the assembled inspection frame selected when invalid input pauses the draft", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "assembled-preview-toggle");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "9999";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector("#canvas-host")!.textContent).toContain("Draft paused");
    expect(root.querySelector("#inspection-title")!.textContent).toBe("Schematic silhouette");
  });

  it("rebuilds the semantic Edit source when a recipe option changes", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "garment-polo");
    clickId(root, "view-edit");
    const option = root.querySelector<HTMLInputElement>('input[data-option="placketLength"]')!;
    option.value = "15";
    option.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
    expect(root.querySelectorAll("input[data-editor-coordinate]").length).toBeGreaterThan(0);
    expect(root.querySelector('[data-editor-contract="semantic"]')?.textContent).toContain("registered size run");
  });

  it("opens field history immediately when the app has no project workflow", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>('button[data-open-field-history="body.chest-girth"]')!.click();
    expect(root.querySelector<HTMLDialogElement>("#field-history-dialog")!.open).toBe(true);
    expect(root.querySelector("#field-history-dialog")?.textContent).toContain("No value history is recorded");
  });

  it("selects the conventional front role for recipes without an explicit Edit role", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "garment-tee");
    clickId(root, "view-edit");
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
    expect(root.querySelector<HTMLSelectElement>("#editor-role")?.value).toBe("front");
    expect(root.querySelector('[data-editor-contract="semantic"]')).not.toBeNull();
  });

  it("keeps the reviewed journey incomplete when Electron cancels a file write", async () => {
    localStorage.clear();
    const saveFile = vi.fn().mockResolvedValue({ saved: false });
    window.electronAPI = { saveFile };
    try {
      const root = mount();
      reachExportStage(root);
      clickId(root, "export-svg");
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce(), { timeout: 20_000 });
      await vi.waitFor(() => expect(root.querySelector("#persist-status")?.textContent)
        .toContain("Export canceled"), { timeout: 20_000 });
      expect(root.querySelector("#journey-celebration")).toBeNull();
    } finally {
      delete window.electronAPI;
      localStorage.clear();
    }
  });

  it("does not mark an older Electron export complete after the design changes", async () => {
    localStorage.clear();
    let finishWrite!: (result: { saved: boolean }) => void;
    const saveFile = vi.fn(() => new Promise<{ saved: boolean }>((resolve) => { finishWrite = resolve; }));
    window.electronAPI = { saveFile };
    try {
      const root = mount();
      reachExportStage(root);
      clickId(root, "export-svg");
      expect(saveFile).toHaveBeenCalledOnce();
      const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
      chest.value = "101";
      chest.dispatchEvent(new Event("input", { bubbles: true }));
      finishWrite({ saved: true });
      await Promise.resolve();
      expect(root.querySelector("#persist-status")!.textContent).toContain("earlier design");
      expect(root.querySelector("#journey-celebration")).toBeNull();
    } finally {
      delete window.electronAPI;
      localStorage.clear();
    }
  });

  it("reports an Electron export write error without confirming export", async () => {
    localStorage.clear();
    const saveFile = vi.fn().mockRejectedValue(new Error("disk unavailable"));
    window.electronAPI = { saveFile };
    try {
      const root = mount();
      reachExportStage(root);
      clickId(root, "export-svg");
      expect(saveFile).toHaveBeenCalledOnce();
      await Promise.resolve();
      expect(root.querySelector("#persist-status")!.textContent).toContain("Export failed");
      expect(root.querySelector("#journey-celebration")).toBeNull();
    } finally {
      delete window.electronAPI;
      localStorage.clear();
    }
  });

  it("reports when a browser cannot create the local export download", () => {
    const previousCreate = URL.createObjectURL;
    URL.createObjectURL = vi.fn(() => { throw new Error("blob unavailable"); });
    try {
      const root = mount();
      reachExportStage(root);
      clickId(root, "export-svg");
      expect(root.querySelector("#persist-status")!.textContent)
        .toContain("the browser could not start the download");
      expect(root.querySelector("#journey-celebration")).toBeNull();
    } finally {
      URL.createObjectURL = previousCreate;
    }
  });

  it("resets a selected export size when the next recipe does not support it", () => {
    localStorage.clear();
    const recipes = GARMENTS as unknown as GarmentRecipe[];
    const index = recipes.findIndex((recipe) => recipe.name === "trouser");
    const original = recipes[index];
    if (!original) throw new Error("Trouser recipe fixture is missing.");
    recipes[index] = { ...original, sizes: original.sizes.filter((size) => size.step !== 2) };
    try {
      const root = mount();
      const size = root.querySelector<HTMLSelectElement>("#export-size")!;
      size.value = "2";
      size.dispatchEvent(new Event("change", { bubbles: true }));
      expect(size.value).toBe("2");
      clickId(root, "garment-trouser");
      expect(size.value).toBe("0");
      expect(root.querySelector("#nest-selected-size")!.textContent).toContain("M");
    } finally {
      recipes[index] = original;
    }
  });

  it("opens linked pages in inventory order and highlights only the mapped fields without editing values", () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    clickId(root, "welcome-skip");
    const valuesBefore = [...root.querySelectorAll<HTMLInputElement>("input[data-field], input[data-option]")]
      .map((input) => [input.dataset.field ?? input.dataset.option, input.value]);

    root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="front"]')!.click();
    expect(root.querySelector("#journey-step-measure")!.getAttribute("aria-current")).toBe("step");
    expect(root.querySelector<HTMLElement>('[data-control-page][data-control-label="Body measurements"]')!.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>('[data-dim-row="chest"]')!.classList.contains("pattern-measurement-match")).toBe(true);
    expect(root.querySelector<HTMLElement>('[data-dim-row="shoulderWidth"]')!.classList.contains("pattern-measurement-match")).toBe(true);
    expect(root.querySelector<HTMLElement>('[data-dim-row="length"]')!.classList.contains("pattern-measurement-match")).toBe(false);
    expect(root.querySelectorAll("#pattern-measurement-navigation [data-pattern-measurement-page]")).toHaveLength(3);
    expect(document.activeElement).toBe(root.querySelector('input[data-field="chest"]'));
    root.querySelector<HTMLButtonElement>('#pattern-measurement-navigation [data-pattern-measurement-page="0"]')!.click();

    clickId(root, "view-pattern");
    expect(root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="front"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="back"]')!.getAttribute("aria-pressed")).toBe("false");
    expect(root.querySelector<SVGGElement>('#analysis-host svg g.pattern-block-control[data-pattern-piece-index="0"]')!.getAttribute("aria-pressed")).toBe("true");
    root.querySelector<HTMLButtonElement>('#pattern-measurement-navigation [data-pattern-measurement-page="1"]')!.click();
    expect(root.querySelector<HTMLElement>('[data-control-page][data-control-label="Lengths & shape"]')!.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>('[data-dim-row="chest"]')!.classList.contains("pattern-measurement-match")).toBe(false);
    expect(root.querySelector<HTMLElement>('[data-dim-row="length"]')!.classList.contains("pattern-measurement-match")).toBe(true);
    expect(root.querySelector<HTMLElement>('[data-dim-row="armholeDepth"]')!.classList.contains("pattern-measurement-match")).toBe(true);

    root.querySelector<HTMLButtonElement>('#pattern-measurement-navigation [data-pattern-measurement-page="2"]')!.click();
    expect(root.querySelector("#journey-step-fit")!.getAttribute("aria-current")).toBe("step");
    expect(root.querySelector<HTMLElement>('[data-control-page][data-control-label="Fit allowance"]')!.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>('[data-dim-row="ease"]')!.classList.contains("pattern-measurement-match")).toBe(true);
    expect(document.activeElement).toBe(root.querySelector('input[data-field="ease"]'));
    expect([...root.querySelectorAll<HTMLInputElement>("input[data-field], input[data-option]")]
      .map((input) => [input.dataset.field ?? input.dataset.option, input.value])).toEqual(valuesBefore);
  });

  it("steps through the measurement groups with the control-page buttons", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "journey-step-measure");
    const select = root.querySelector<HTMLSelectElement>("#control-page-select")!;
    const previous = root.querySelector<HTMLButtonElement>('[data-control-page-step="-1"]')!;
    const next = root.querySelector<HTMLButtonElement>('[data-control-page-step="1"]')!;
    expect(previous.disabled).toBe(true);
    previous.dispatchEvent(new Event("click", { bubbles: true }));
    expect(select.value).toBe("0");
    next.dispatchEvent(new Event("click", { bubbles: true }));
    expect(select.value).toBe("1");
    root.dispatchEvent(new Event("click", { bubbles: true }));
    previous.dispatchEvent(new Event("click", { bubbles: true }));
    expect(select.value).toBe("0");
  });

  it("opens the first linked page from a keyboard-activated SVG piece", () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    clickId(root, "welcome-skip");
    const piece = root.querySelector<SVGGElement>("#analysis-host svg g.pattern-block-control[data-pattern-piece-index='2']")!;
    expect(piece.getAttribute("role")).toBe("button");
    expect(piece.getAttribute("tabindex")).toBe("0");
    root.querySelector("#canvas-host")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    piece.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    expect(root.querySelector<HTMLElement>("#pattern-measurement-navigation")!.hidden).toBe(true);
    piece.focus();
    piece.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(root.querySelector("#journey-step-measure")!.getAttribute("aria-current")).toBe("step");
    expect(document.activeElement).toBe(root.querySelector('input[data-field="chest"]'));
    clickId(root, "view-pattern");
    expect(root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="sleeve"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<SVGGElement>('#analysis-host svg g.pattern-block-control[data-pattern-piece-index="2"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLElement>('[data-dim-row="bicep"]')!.classList.contains("pattern-measurement-match")).toBe(true);
    root.querySelector<SVGGElement>('#analysis-host svg g.pattern-block-control[data-pattern-piece-index="1"]')!
      .dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    expect(root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="back"]')!.getAttribute("aria-pressed")).toBe("true");
  });

  it("explains option-only blocks without navigating to an unrelated measurement", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "welcome-skip");
    clickId(root, "garment-polo");
    const valuesBefore = [...root.querySelectorAll<HTMLInputElement>("input[data-field], input[data-option]")]
      .map((input) => [input.dataset.field ?? input.dataset.option, input.value]);
    root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="front"]')!.click();
    expect(root.querySelector("#journey-step-measure")!.getAttribute("aria-current")).toBe("step");
    expect(root.querySelectorAll(".pattern-measurement-match-badge").length).toBeGreaterThan(0);
    clickId(root, "view-pattern");
    root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="button placket"]')!.click();
    expect(root.querySelector("#journey-step-measure")!.getAttribute("aria-current")).toBe("step");
    expect(root.querySelector<HTMLElement>("#pattern-measurement-feedback")!.textContent).toContain("Front closure options");
    expect(root.querySelector<HTMLElement>("#pattern-measurement-navigation")!.hidden).toBe(true);
    expect(root.querySelectorAll(".pattern-measurement-match")).toHaveLength(0);
    expect(root.querySelectorAll(".pattern-measurement-match-badge")).toHaveLength(0);
    expect([...root.querySelectorAll<HTMLInputElement>("input[data-field], input[data-option]")]
      .map((input) => [input.dataset.field ?? input.dataset.option, input.value])).toEqual(valuesBefore);
  });

  it("explains when a live pattern block has no reviewed mapping", () => {
    const original = mutablePatternMeasurementMap.tee.front;
    mutablePatternMeasurementMap.tee.front = undefined as unknown as PatternMeasurementDefinition;
    try {
      localStorage.clear();
      const root = mount();
      clickId(root, "welcome-skip");
      root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="front"]')!.click();
      expect(root.querySelector<HTMLElement>("#pattern-measurement-feedback")!.textContent)
        .toContain("No reviewed measurement mapping is recorded for front.");
      expect(root.querySelector<HTMLElement>("#pattern-measurement-navigation")!.hidden).toBe(true);
    } finally {
      mutablePatternMeasurementMap.tee.front = original;
    }
  });

  it("clears highlights on an unrelated page and ignores a stale page link", () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    clickId(root, "welcome-skip");
    clickId(root, "garment-polo");
    root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="outer collar stand"]')!.click();
    expect(root.querySelector("#journey-step-measure")!.getAttribute("aria-current")).toBe("step");

    clickId(root, "view-body");
    root.querySelector<HTMLButtonElement>('#pattern-measurement-navigation [data-pattern-measurement-page="0"]')!.click();
    const pageSelect = root.querySelector<HTMLSelectElement>("#control-page-select")!;
    const unrelatedPage = [...pageSelect.options].find((option) => option.textContent?.includes("Lengths & shape"))!;
    pageSelect.value = unrelatedPage.value;
    pageSelect.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelectorAll(".pattern-measurement-match")).toHaveLength(0);
    expect(root.querySelector<HTMLElement>(".pattern-measurement-nav-detail")!.textContent)
      .toContain("Choose a linked page below");
    expect(root.querySelector('[data-pattern-measurement-page="0"]')!.getAttribute("aria-current")).toBeNull();

    const stalePageLink = root.querySelector<HTMLButtonElement>('[data-pattern-measurement-page="0"]')!;
    const currentPage = pageSelect.value;
    stalePageLink.dataset.patternMeasurementPage = "99";
    stalePageLink.click();
    expect(pageSelect.value).toBe(currentPage);
  });

  it("uses an explicit fallback when an option-only mapping has no explanatory text", () => {
    const original = mutablePatternMeasurementMap.polo["button placket"];
    mutablePatternMeasurementMap.polo["button placket"] = { fields: [] };
    try {
      localStorage.clear();
      const root = mount();
      clickId(root, "welcome-skip");
      clickId(root, "garment-polo");
      root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="button placket"]')!.click();
      expect(root.querySelector<HTMLElement>("#pattern-measurement-feedback")!.textContent)
        .toContain("No related editable measurements are recorded for button placket.");
      expect(root.querySelector<HTMLElement>("#pattern-measurement-navigation")!.hidden).toBe(true);
    } finally {
      mutablePatternMeasurementMap.polo["button placket"] = original;
    }
  });

  it("explains when a mapped field has no page in the active garment", () => {
    const original = mutablePatternMeasurementMap.tee.front;
    mutablePatternMeasurementMap.tee.front = { fields: ["waist" as PatternMeasurementField] };
    try {
      localStorage.clear();
      const root = mount();
      clickId(root, "welcome-skip");
      root.querySelector<HTMLButtonElement>('#pattern-annotation-key [data-pattern-piece-name="front"]')!.click();
      expect(root.querySelector<HTMLElement>("#pattern-measurement-feedback")!.textContent)
        .toContain("No editable measurement page is available for front in this garment.");
      expect(root.querySelector<HTMLElement>("#pattern-measurement-navigation")!.hidden).toBe(true);
    } finally {
      mutablePatternMeasurementMap.tee.front = original;
    }
  });

  it("preserves an incomplete Polo V2 option through recovery", () => {
    localStorage.clear();
    const first = mount();
    clickIfPresent(first, "welcome-skip");
    clickId(first, "garment-polo");
    const option = first.querySelector<HTMLInputElement>('[data-option="sideVentDepth"]')!;
    option.value = "";
    option.dispatchEvent(new Event("input"));
    const recovered = mount();
    recovered.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    expect(recovered.querySelector<HTMLInputElement>('[data-option="sideVentDepth"]')!.value).toBe("");
  });

  it("undoes and redoes a Polo V2 option without changing body measurements", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-skip");
    clickId(root, "garment-polo");
    const option = root.querySelector<HTMLInputElement>('[data-option="backHemDrop"]')!;
    const chest = root.querySelector<HTMLInputElement>('[data-field="chest"]')!;
    option.value = "5";
    option.dispatchEvent(new Event("input"));
    expect(option.value).toBe("5");
    clickId(root, "undo-pattern");
    expect(root.querySelector<HTMLInputElement>('[data-option="backHemDrop"]')!.value).toBe("1.5");
    expect(root.querySelector<HTMLInputElement>('[data-field="chest"]')!.value).toBe(chest.value);
    clickId(root, "redo-pattern");
    expect(root.querySelector<HTMLInputElement>('[data-option="backHemDrop"]')!.value).toBe("5");
  });

  it("replays history when one garment selector is missing", () => {
    localStorage.clear();
    const root = mount();
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    const initialChest = chest.value;
    chest.value = String(Number(initialChest) + 1);
    chest.dispatchEvent(new Event("input"));

    const nativeQuerySelector = root.querySelector.bind(root);
    let skipTankLookup = true;
    root.querySelector = ((selector: string) => {
      if (selector === "#garment-tank" && skipTankLookup) {
        skipTankLookup = false;
        return null;
      }
      return nativeQuerySelector(selector);
    }) as typeof root.querySelector;
    try {
      clickId(root, "undo-pattern");
    } finally {
      root.querySelector = nativeQuerySelector as typeof root.querySelector;
    }

    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe(initialChest);
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
    expect(root.querySelector("#garment-tank")).not.toBeNull();
  });

  it("guards navigation while dirty and clears the guard after a valid Save", () => {
    localStorage.clear();
    const root = mount();
    const cleanEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanEvent);
    expect(cleanEvent.defaultPrevented).toBe(false);
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "120";
    chest.dispatchEvent(new Event("input"));
    const dirtyEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyEvent);
    expect(dirtyEvent.defaultPrevented).toBe(true);
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    const savedEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(savedEvent);
    expect(savedEvent.defaultPrevented).toBe(false);
  });

  it("keeps bounded Undo/Redo separate from native text editing", () => {
    localStorage.clear();
    const root = mount();
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "101";
    chest.dispatchEvent(new Event("input"));
    chest.value = "102";
    chest.dispatchEvent(new Event("input"));
    root.querySelector<HTMLButtonElement>("#undo-pattern")!.click();
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("101");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "y", ctrlKey: true, bubbles: true }));
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("102");
    root.querySelector<HTMLButtonElement>("#undo-pattern")!.click();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, shiftKey: true, bubbles: true }));
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("102");
    root.querySelector<HTMLButtonElement>("#redo-pattern")!.click();
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("102");
    chest.focus();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    expect(chest.value).toBe("102");
  });

  it("keeps empty history and unrelated shortcuts as no-ops", () => {
    localStorage.clear();
    const root = mount();
    const shortcut = (key: string): void => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: true, bubbles: true }));
    };
    shortcut("z");
    shortcut("y");
    shortcut("x");

    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "101";
    chest.dispatchEvent(new Event("input"));
    shortcut("z");
    shortcut("z");
    shortcut("y");
    shortcut("y");
    expect(chest.value).toBe("101");
  });

  it("Save shows a failure message when localStorage throws", () => {
    const originalWindowStorage = window.localStorage;
    const originalGlobalStorage = globalThis.localStorage;
    const unavailableStorage = {
      clear: (): void => undefined,
      getItem: (): null => null,
      key: (): null => null,
      removeItem: (): void => undefined,
      setItem: (): never => { throw new Error("quota"); },
      get length(): number { return 0; },
    } as unknown as Storage;
    Object.defineProperty(window, "localStorage", { configurable: true, value: unavailableStorage });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: unavailableStorage });
    try {
      const root = mount();
      root.querySelector<HTMLButtonElement>("#save-pattern")!.dispatchEvent(new Event("click"));
      expect(root.querySelector<HTMLSpanElement>("#persist-status")!.textContent).toContain("failed");
    } finally {
      Object.defineProperty(window, "localStorage", { configurable: true, value: originalWindowStorage });
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: originalGlobalStorage });
    }
  });

  it("routes an unready menu export back to the current review stage", () => {
    let registered: ((kind: string) => void) | undefined;
    window.electronAPI = {
      saveFile: vi.fn(),
      onExportRequested: (cb) => { registered = cb; },
    };
    try {
      const root = mount();
      registered!("svg");
      registered!("techpack");
      registered!("unknown");
      expect(root.querySelector("#persist-status")!.textContent).toContain("Review Style and the current digital checks");
    } finally {
      delete window.electronAPI;
    }
  });

  it("Load is a no-op when nothing has been saved", () => {
    localStorage.clear();
    const root = mount();
    const before = root.querySelector("#canvas-host svg")!.getAttribute("viewBox");
    root.querySelector<HTMLButtonElement>("#load-pattern")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host svg")!.getAttribute("viewBox")).toBe(before);
    expect(root.querySelector<HTMLSpanElement>("#persist-status")!.textContent).toContain("Nothing");
  });

  it("keeps dirty Load safe when no HTMLElement owns focus", () => {
    localStorage.clear();
    const root = mount();
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "120";
    chest.dispatchEvent(new Event("input"));
    root.querySelector<HTMLButtonElement>("#save-pattern")!.click();
    chest.value = "121";
    chest.dispatchEvent(new Event("input"));
    const descriptor = Object.getOwnPropertyDescriptor(document, "activeElement");
    try {
      Object.defineProperty(document, "activeElement", { configurable: true, value: null });
      root.querySelector<HTMLButtonElement>("#load-pattern")!.click();
      expect(root.querySelector<HTMLElement>("#workspace-confirm")!.hidden).toBe(false);
    } finally {
      if (descriptor) Object.defineProperty(document, "activeElement", descriptor);
      else Reflect.deleteProperty(document, "activeElement");
    }
    root.querySelector<HTMLButtonElement>("#workspace-confirm-cancel")!.click();
  });

  it("changing the target style updates the style panel gap, not the measurements", () => {
    localStorage.clear();
    const root = mount();
    const before = viewBox(root);
    const target = root.querySelector<HTMLSelectElement>("#style-target")!;
    target.value = "Oversized tee";
    target.dispatchEvent(new Event("change", { bubbles: true }));
    expect(viewBox(root)).toBe(before);
    expect(root.querySelector("#style-host")!.innerHTML).toContain("To reach Oversized tee");
  });

  it("uses fit and material cards without bypassing the native state controls", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "welcome-skip");
    clickId(root, "journey-step-fit");
    root.querySelector<HTMLButtonElement>('[data-style-target="Classic tee"]')!.click();
    root.querySelector<HTMLButtonElement>('[data-style-target="Oversized tee"]')!.click();
    expect(root.querySelector<HTMLSelectElement>("#style-target")!.value).toBe("Oversized tee");
    expect(root.querySelector<HTMLButtonElement>('[data-style-target="Oversized tee"]')!.getAttribute("aria-pressed")).toBe("true");
    root.querySelector<HTMLButtonElement>('[data-material-option="Linen"]')!.click();
    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Linen");
    expect(root.querySelector<HTMLButtonElement>('[data-material-option="Linen"]')!.getAttribute("aria-pressed")).toBe("true");
    clickId(root, "journey-step-measure");
    clickId(root, "journey-step-fit");
    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Linen");
    expect(root.querySelector<HTMLButtonElement>('[data-style-target="Oversized tee"]')!.getAttribute("aria-pressed")).toBe("true");
  });

  it("surfaces a material mismatch when a woven garment gets an explicit knit choice", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "welcome-skip");
    clickId(root, "journey-step-start");
    clickId(root, "garment-woven-shirt");
    clickId(root, "journey-step-fit");
    root.querySelector<HTMLButtonElement>('[data-material-option="Cotton jersey"]')!.click();
    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Cotton jersey");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("stable woven material");
    expect(root.querySelector<HTMLButtonElement>('[data-material-option="Cotton jersey"]')!.getAttribute("aria-pressed")).toBe("true");
  });

  it("uses a garment-family material default until the user makes an explicit choice", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "journey-step-start");
    clickId(root, "garment-woven-shirt");
    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Cotton woven");
    expect(root.querySelector("#guidance-host")!.textContent).not.toContain("stable woven material");
    root.querySelector<HTMLButtonElement>('[data-material-option="Cotton jersey"]')!.click();
    clickId(root, "garment-tee");
    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Cotton jersey");
    clickId(root, "garment-woven-shirt");
    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Cotton jersey");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("stable woven material");
  });

  it("shows a fabric-stretch ease note and updates it when fabric changes", () => {
    localStorage.clear();
    const root = mount();
    expect(root.querySelector("#guidance-host")!.textContent).toContain("Cotton jersey preset assumes 25% stretch");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("Draft allowance estimate:");
    const stretch = root.querySelector<HTMLSelectElement>("#stretch-select")!;
    stretch.value = "Spandex blend";
    stretch.dispatchEvent(new Event("change"));
    expect(root.querySelector("#guidance-host")!.innerHTML).toContain("negative ease");
  });

  it("confirms Export only after Electron confirms the reviewed write", async () => {
    localStorage.clear();
    const saveFile = vi.fn().mockResolvedValue({ saved: true });
    window.electronAPI = { saveFile };
    try {
      const root = mount();
      reachExportStage(root);
      clickId(root, "export-svg");
      await Promise.resolve();
      expect(root.querySelector("#journey-host")!.textContent).toContain("Current stage: 5 Export");
      expect(root.querySelector("#journey-step-output")!.getAttribute("aria-current")).toBe("step");
      expect(root.querySelector("#readiness-host")!.textContent).toContain("5 of 5");
      expect(root.querySelector("#journey-celebration")!.textContent).toContain("Files exported");
      clickId(root, "celebrate-dismiss");
      expect(root.querySelector("#journey-celebration")).toBeNull();
    } finally {
      delete window.electronAPI;
    }
  });

  it("explains and gates a knit material selected for the woven shirt", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-woven-shirt")!.dispatchEvent(new Event("click"));
    const stretch = root.querySelector<HTMLSelectElement>("#stretch-select")!;
    stretch.value = "Spandex blend";
    stretch.dispatchEvent(new Event("change"));
    expect(root.querySelector("#stretch-host")!.textContent).toContain("Material / stretch");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("stable woven material");
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
  });

  it("shows the auto-measured spec sheet in the Spec view", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-spec")!.dispatchEvent(new Event("click"));
    const html = root.querySelector("#canvas-host")!.innerHTML;
    expect(html).toContain("<table");
    expect(html).toContain("Modeled chest circumference");
    expect(html).not.toContain("Body chest (finished)");
    expect(html).toContain("Measurement (cm)");
    const tee = GARMENTS.find((recipe) => recipe.name === "tee")!;
    const customSpec = customOneSizeSpecMarkup(tee.draft(STANDARD_M), STANDARD_M, tee.poms, true, tee.name);
    expect(customSpec).toContain("Modeled chest circumference");
    expect(customSpec).not.toContain("Body chest (finished)");
    const tank = GARMENTS.find((recipe) => recipe.name === "tank")!;
    const tankSpec = customOneSizeSpecMarkup(tank.draft(STANDARD_M), STANDARD_M, tank.poms, true, tank.name);
    expect(tankSpec).toContain("Body chest (finished)");
    expect(tankSpec).not.toContain("Modeled chest circumference");
    // back to pattern clears the table
    root.querySelector<HTMLButtonElement>("#view-pattern")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host")!.innerHTML).not.toContain("<table");
  });

  it("shows the fabric nesting estimate in the Nesting view", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-fabric")!.dispatchEvent(new Event("click"));
    const html = root.querySelector("#canvas-host")!.innerHTML;
    expect(html).toContain("cm wide");
    expect(html).toContain("% used");
    // back to pattern clears the estimate
    root.querySelector<HTMLButtonElement>("#view-pattern")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host")!.innerHTML).not.toContain("% used");
  });

  it("re-nests for valid width, pauses invalid width and restores the corrected layout", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-fabric")!.dispatchEvent(new Event("click"));
    const before = viewBox(root);
    const width = root.querySelector<HTMLInputElement>("#fabric-width")!;
    // A narrower bolt forces more shelves → a taller sheet → a new viewBox.
    width.value = "60";
    width.dispatchEvent(new Event("input"));
    const after = viewBox(root);
    expect(after).not.toBe(before);
    // Number inputs expose an unparseable entry as blank; stale estimates pause.
    width.value = "abc";
    width.dispatchEvent(new Event("input"));
    expect(width.value).toBe("");
    expect(width.getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector("#error-fabric-width")!.textContent).toContain("Fabric width");
    expect(root.querySelector("#analysis-host svg")).toBeNull();
    expect(root.querySelector("#nest-required")!.textContent).toContain("unavailable");
    width.value = "60";
    width.dispatchEvent(new Event("input"));
    expect(width.getAttribute("aria-invalid")).toBe("false");
    expect(root.querySelector("#error-fabric-width")!.textContent).toBe("");
    expect(root.querySelector("#analysis-host svg")).not.toBeNull();
    expect(viewBox(root)).toBe(after);
  });

  it("renders the freeform editor with handles and a reset in the Edit view", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-edit")!.dispatchEvent(new Event("click"));
    const host = root.querySelector("#canvas-host")!;
    expect(host.querySelector("svg")).not.toBeNull();
    expect(host.innerHTML).toContain('id="editor-reset"');
    // leaving Edit clears the editor
    root.querySelector<HTMLButtonElement>("#view-pattern")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host")!.innerHTML).not.toContain("editor-reset");
  });

  it("persists an invalid semantic edit and pauses dependent outputs until correction", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const root = mount();
    clickId(root, "view-edit");
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const coordinate = root.querySelector<HTMLInputElement>('input[data-editor-coordinate][data-editor-axis="x"]')!;
    coordinate.value = "1000";
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));

    const diagnostic = root.querySelector<HTMLElement>('[data-editor-validation="invalid"]');
    expect(diagnostic).not.toBeNull();
    expect(diagnostic?.getAttribute("role")).toBe("alert");
    expect(diagnostic?.textContent).toContain("Saved edit is blocked");
    expect(diagnostic?.textContent).toContain("dependent outputs and exports are paused");
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);

    clickId(root, "view-nest");
    expect(root.querySelector("#canvas-host")?.textContent).toContain("Graded nesting is paused.");
    clickId(root, "view-fabric");
    expect(root.querySelector("#canvas-host")?.textContent).toContain("Fabric nesting is paused.");
    clickId(root, "nest-single");
    expect(root.querySelector("#canvas-host")?.textContent).toContain("Fabric nesting is paused.");
    clickId(root, "view-check");
    expect(root.querySelector("#canvas-host")?.textContent).toContain("Checks are paused");
    clickId(root, "view-spec");
    expect(root.querySelector("#canvas-host")?.textContent).toContain("Graded specifications are paused.");
    clickId(root, "view-pattern");
    expect(root.querySelector("#canvas-host")?.textContent).toContain("Pattern output is paused for this size.");
    clickId(root, "view-flat");
    expect(root.querySelector("#canvas-host")?.textContent).toContain("Technical flat withheld.");
    expect(root.querySelector("#canvas-host")?.textContent).toContain("DRAFT_FAILED");

    clickId(root, "view-edit");
    root.querySelector<HTMLButtonElement>("#editor-reset")!.click();
    expect(root.querySelector('[data-editor-validation="invalid"]')).toBeNull();
    expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull();
  }, 15_000);

  it("does not present preview checks as current when source input is invalid", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "view-edit");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "9999";
    chest.dispatchEvent(new Event("input", { bubbles: true }));

    expect(root.querySelector("#canvas-host")?.textContent)
      .toContain("correct the flagged inputs before the Edit preview or its geometry checks can be evaluated");
    expect(root.querySelector<HTMLButtonElement>("#export-svg")?.disabled).toBe(true);
    expect(root.querySelector('[data-editor-validation="valid"]')).toBeNull();
    expect(root.querySelector('[data-editor-validation="invalid"]')).toBeNull();
  });

  it("applies keyboard coordinate edits and rejects incomplete or unknown coordinates", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-edit")!.dispatchEvent(new Event("click"));
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const host = root.querySelector<HTMLDivElement>("#canvas-host")!;
    const coordinate = host.querySelector<HTMLInputElement>('input[data-editor-coordinate][data-editor-axis="x"]')!;
    const before = host.innerHTML;
    coordinate.value = String(Number(coordinate.value) + 3);
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));
    expect(host.innerHTML).not.toBe(before);
    expect(host.querySelector<HTMLInputElement>(`input[data-editor-handle-id="${coordinate.dataset.editorHandleId}"][data-editor-axis="x"]`)!.value)
      .toBe(coordinate.value);

    host.dispatchEvent(new Event("change", { bubbles: true })); // no editor input target
    const current = host.querySelector<HTMLInputElement>('input[data-editor-coordinate]')!;
    current.value = "";
    current.dispatchEvent(new Event("change", { bubbles: true }));
    expect(current.getAttribute("aria-invalid")).toBe("true");
    expect(current.validationMessage).toContain("finite coordinate");

    const unknown = document.createElement("input");
    unknown.type = "number";
    unknown.dataset.editorCoordinate = "";
    unknown.dataset.editorHandleId = "unknown";
    unknown.dataset.editorAxis = "x";
    unknown.value = "1";
    host.appendChild(unknown);
    unknown.dispatchEvent(new Event("change", { bubbles: true }));
    expect(unknown.getAttribute("aria-invalid")).toBe("false");

    const badAxis = host.querySelector<HTMLInputElement>('input[data-editor-coordinate]')!;
    badAxis.dataset.editorAxis = "z";
    badAxis.value = "1";
    badAxis.dispatchEvent(new Event("change", { bubbles: true }));
    expect(badAxis.getAttribute("aria-invalid")).toBe("true");
  });

  it("commits one durable semantic operation for a drag and clears it on reset", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    // 1 cm == 1 px, origin aligned, so screen coords map straight to cm - vb.min
    const vb = editorViewBox(rolePiece(draftTshirt(STANDARD_M), "front"));
    const rect = { left: 0, top: 0, width: vb.w, height: vb.h, right: vb.w, bottom: vb.h, x: 0, y: 0, toJSON() {} };
    const orig = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = () => rect as DOMRect;
    try {
      const root = mount();
      const host = root.querySelector<HTMLDivElement>("#canvas-host")!;
      // A mousedown outside Edit view does nothing.
      host.dispatchEvent(new MouseEvent("mousedown", { clientX: 5, clientY: 5, bubbles: true }));
      // A stray mousemove with no active drag does nothing (no throw).
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: 5, clientY: 5 }));

      root.querySelector<HTMLButtonElement>("#view-edit")!.dispatchEvent(new Event("click"));
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
      window.dispatchEvent(new MouseEvent("mouseup", { clientX: 5, clientY: 5 }));
      const vertex = pieceHandles(rolePiece(draftTshirt(STANDARD_M), "front")).find((h) => h.kind === "vertex")!;
      const sx = vertex.pos.x - vb.minX;
      const sy = vertex.pos.y - vb.minY;

      // Miss: click empty margin (>2 cm from any handle) selects nothing.
      host.dispatchEvent(new MouseEvent("mousedown", { clientX: 0.5, clientY: 0.5, bubbles: true }));
      expect(host.innerHTML).not.toContain('stroke="#FFFFFF"');

      // A press and release with no movement remains an explicit no-op.
      host.dispatchEvent(new MouseEvent("mousedown", { clientX: sx, clientY: sy, bubbles: true }));
      window.dispatchEvent(new MouseEvent("mouseup", {}));
      expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(true);

      const before = host.innerHTML;
      // Hit: grab the vertex, drag it +6 cm, release.
      host.dispatchEvent(new MouseEvent("mousedown", { clientX: sx, clientY: sy, bubbles: true }));
      expect(host.innerHTML).toContain('stroke="#FFFFFF"'); // selection ring shows
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: sx + 6, clientY: sy + 6 }));
      const dragged = host.innerHTML;
      expect(dragged).not.toBe(before); // the outline changed
      window.dispatchEvent(new MouseEvent("mouseup", {}));

      // Clear removes the durable semantic operation and returns to the source draft.
      host.querySelector<HTMLButtonElement>("#editor-reset")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(host.innerHTML).not.toBe(dragged);
      expect(host.querySelector('[data-editor-validation="valid"]')).not.toBeNull();
    } finally {
      Element.prototype.getBoundingClientRect = orig;
    }
  });

  it("shows the production-readiness verdict in the Check view", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-check")!.dispatchEvent(new Event("click"));
    const html = root.querySelector("#canvas-host")!.innerHTML;
    expect(html).toContain("Digital checks pass");
    expect(html).toContain("Shoulder seam");
    root.querySelector<HTMLButtonElement>("#view-pattern")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host")!.innerHTML).not.toContain("Digital checks pass");
  });

  it("toggles the canvas between the pattern and the graded size run", () => {
    localStorage.clear();
    const root = mount();
    // Pattern view: a single highlighted piece, no size legend.
    expect(root.querySelector("#canvas-host")!.innerHTML).not.toContain("(base)");
    root.querySelector<HTMLButtonElement>("#view-nest")!.dispatchEvent(new Event("click"));
    // Size-run view: the nest legend marks the base size.
    expect(root.querySelector("#canvas-host")!.innerHTML).toContain("(base)");
    expect(root.querySelector("#canvas-host")!.innerHTML).toContain(">XL<");
    // Back to pattern.
    root.querySelector<HTMLButtonElement>("#view-pattern")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host")!.innerHTML).not.toContain("(base)");
  });

  it("restores a previous save automatically on mount", () => {
    localStorage.clear();
    // Save a non-default state
    const root1 = mount();
    const chest = root1.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "130";
    chest.dispatchEvent(new Event("input"));
    root1.querySelector<HTMLButtonElement>("#save-pattern")!.dispatchEvent(new Event("click"));
    const savedView = root1.querySelector("#canvas-host svg")!.getAttribute("viewBox");

    // A fresh mount should open that save automatically
    const root2 = mount();
    expect(root2.querySelector("#canvas-host svg")!.getAttribute("viewBox")).toBe(savedView);
  });
});
