// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  webcrypto,
  IDBFactory,
  guidedCaptureFieldId,
  mountApp,
  renderSemanticEditorPiece,
  resolveSemanticEditorRole,
  selectedSizeLabel,
  semanticEditorPieceForRole,
  semanticSizeStepFor,
  stageBlockerFromNote,
  withSemanticEditorPiece,
  openProjectWorkflow,
  isCustomOneSizeStyle,
  GARMENTS,
  STANDARD_M,
  STRETCH_FABRICS,
  TANK,
  TANK_RACERBACK_BACK_CUT_IN_OPTION_ID,
  TANK_RACERBACK_ENTRY_ID,
  editEngine,
  pieceHandles,
  editorViewBox,
  loadJourney,
  tutorialMarkup,
  applyTutorialFoundation,
  DEFAULT_WORKSPACE,
  saveToStorage,
  getCaptureFieldDefinitions,
  mount,
  invokeTrackedWindowListener,
  viewBox,
  clickId,
  clickIfPresent,
  reachExportStage,
} from "./app.test-support";

describe("technical flat reading layout", () => {
  it.each([646, 416])("keeps the drawing and readable key associated at inspection width %s", (width) => {
    localStorage.clear();
    let currentWidth = width;
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.id === "inspection-viewport" ? currentWidth : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.id === "inspection-viewport" ? 360 : 0;
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const wrappedHeight = Number.parseFloat(this.parentElement?.style.width ?? "0") < 520 ? 96 : 48;
      return new DOMRect(0, 0, 0, this.classList.contains("technical-flat-header") ? wrappedHeight : 0);
    });
    // Reuse the text metrics from the existing live-flat fixture: jsdom has no
    // SVG font engine. Browser paint and bounds are checked separately.
    const bbox = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getBBox");
    const textLength = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getComputedTextLength");
    Object.defineProperty(SVGElement.prototype, "getBBox", { configurable: true, value() {
      return { x: 0, y: -0.2, width: ((this as SVGTextElement).textContent?.length ?? 0) * 0.18, height: 0.25 };
    } });
    Object.defineProperty(SVGElement.prototype, "getComputedTextLength", { configurable: true, value() {
      return ((this as SVGTextElement).textContent?.length ?? 0) * 0.18;
    } });
    try {
    const root = mount();
    document.body.append(root);
    clickId(root, "journey-step-fit");
    clickId(root, "journey-next");
    clickId(root, "journey-next");
    clickId(root, "view-flat");
    const content = root.querySelector<HTMLElement>("#analysis-host")!;
    const svg = content.querySelector<SVGSVGElement>("svg")!;
    const key = content.querySelector<HTMLElement>(".flat-reading")!;
    expect(content.style.display).toBe("grid");
    expect(content.style.gridTemplateColumns).toBe(width === 646 ? "348px 270px" : "minmax(0, 1fr)");
    expect(content.style.gridTemplateRows).toBe(width === 646 ? "auto minmax(0, 1fr)" : "auto auto auto");
    expect(key.style.maxHeight).toBe(width === 646 ? "284px" : "none");
    expect(Number.parseFloat(svg.style.height)).toBeLessThanOrEqual(width === 646 ? 284 : 236);
    const originalWidth = Number.parseFloat(svg.style.width);
    const paths = () => [...svg.querySelectorAll("path")].map(path => path.getAttribute("d"));
    const originalPaths = paths();
    const row = [...key.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent!.includes("Neck width"))!;
    row.click();
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(svg.querySelector(".flat-reading-target")).not.toBeNull();
    root.querySelector<HTMLButtonElement>('[data-inspection-zoom="in"]')!.click();
    expect(Number.parseFloat(svg.style.width)).toBeGreaterThan(originalWidth);
    root.querySelector<HTMLButtonElement>('[data-inspection-zoom="fit"]')!.click();
    expect(Number.parseFloat(svg.style.width)).toBe(originalWidth);
    expect(row.getAttribute("aria-current")).toBe("true");
    currentWidth = width === 646 ? 416 : 646;
    window.dispatchEvent(new Event("resize"));
    expect(content.querySelector<HTMLElement>(".technical-flat-header")!.style.maxWidth).toBe(`${currentWidth - 16}px`);
    expect(Number.parseFloat(svg.style.height)).toBeLessThanOrEqual(currentWidth === 646 ? 284 : 236);
    expect(content.style.gridTemplateColumns).toBe(currentWidth === 646 ? "348px 270px" : "minmax(0, 1fr)");
    expect(paths()).toEqual(originalPaths);
    } finally {
      if (bbox) Object.defineProperty(SVGElement.prototype, "getBBox", bbox);
      else delete (SVGElement.prototype as unknown as { getBBox?: unknown }).getBBox;
      if (textLength) Object.defineProperty(SVGElement.prototype, "getComputedTextLength", textLength);
      else delete (SVGElement.prototype as unknown as { getComputedTextLength?: unknown }).getComputedTextLength;
    }
  });
});

describe("garment toggle", () => {
  const host = (root: HTMLElement): string => root.querySelector("#canvas-host")!.innerHTML;
  const pick = (root: HTMLElement, id: string): void => {
    root.querySelector<HTMLButtonElement>(id)!.dispatchEvent(new Event("click"));
  };

  it("opens the catalog directly from Style and preserves entered measurements when returning", () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    clickId(root, "journey-step-fit");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    const before = chest.value;
    clickId(root, "studio-nav-catalog");
    expect(root.querySelector<HTMLElement>("#garment-toggle-host")!.style.display).not.toBe("none");
    expect(document.activeElement).toBe(root.querySelector("#starter-catalog-search"));
    expect(chest.value).toBe(before);
    clickId(root, "studio-nav-catalog");
    clickId(root, "garment-fitted");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.studioRoute).toBe("design");
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe(before);
    clickId(root, "studio-nav-design");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.studioRoute).toBe("design");
    expect(chest.value).toBe(before);
  });

  it("opens a rail measurement in the selected controls pane and returns to the pattern without changing it", () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    const before = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value;
    const chest = [...root.querySelectorAll<HTMLButtonElement>(".measurement-rail__row")]
      .find((button) => button.textContent!.includes("Chest"))!;
    chest.click();
    expect(root.dataset.narrowPane).toBe("controls");
    expect(document.activeElement).toBe(root.querySelector('input[data-field="chest"]'));
    root.querySelector<HTMLButtonElement>("#narrow-workspace-toggle")!.click();
    expect(root.dataset.narrowPane).toBe("pattern");
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe(before);
  });

  it("swaps the Pattern view to the darted fitted front and back to the tee", () => {
    localStorage.clear();
    const root = mount();
    expect(host(root)).not.toContain('r="0.9"'); // tee front: no dart apex mark
    pick(root, "#garment-fitted");
    expect(host(root)).toContain('r="0.9"'); // fitted front: apex marked
    expect(host(root)).toContain("FITTED FRONT");
    pick(root, "#garment-tee");
    expect(host(root)).not.toContain('r="0.9"');
  });

  it("carries the garment through the Spec view (the fitted sheet reports its dart)", () => {
    localStorage.clear();
    const root = mount();
    pick(root, "#view-spec");
    expect(host(root)).not.toContain("Bust dart intake");
    pick(root, "#garment-fitted");
    expect(host(root)).toContain("Bust dart intake");
  });

  it("carries the garment through the Check view (the fitted report checks its dart)", () => {
    localStorage.clear();
    const root = mount();
    pick(root, "#view-check");
    expect(host(root)).not.toContain("Dart legs equal");
    pick(root, "#garment-fitted");
    expect(host(root)).toContain("Dart legs equal");
    expect(host(root)).toContain("Digital checks pass"); // the fitted block is sewable
  });

  it("re-snapshots the freeform editor when the garment changes", () => {
    localStorage.clear();
    const root = mount();
    pick(root, "#view-edit");
    const teeEditor = host(root);
    pick(root, "#garment-fitted");
    expect(host(root)).not.toBe(teeEditor); // now editing the fitted front
    expect(host(root)).toContain("editor-reset");
  });
});

describe("fitted graded dart clearance", () => {
  it("gates the selected invalid size and whole run while keeping a valid selected size available", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "garment-fitted");
    clickId(root, "view-fabric");
    const preReviewMarker = root.querySelector<HTMLButtonElement>("#nest-marker")!;
    expect(preReviewMarker.disabled).toBe(false);
    preReviewMarker.click();
    expect(preReviewMarker.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#canvas-host svg")?.innerHTML).toContain("XL FITTED FRONT");
    expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
    reachExportStage(root);
    clickId(root, "view-fabric");
    const marker = root.querySelector<HTMLButtonElement>("#nest-marker")!;
    expect(marker.disabled).toBe(false);
    marker.click();
    expect(marker.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#canvas-host svg")?.innerHTML).toContain("XL FITTED FRONT");

    for (const [field, value] of [["length", "53"], ["armholeDepth", "32"]] as const) {
      const input = root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const intake = root.querySelector<HTMLInputElement>('input[data-option="dartIntake"]')!;
    intake.value = "8";
    intake.dispatchEvent(new Event("input", { bubbles: true }));
    const apex = root.querySelector<HTMLInputElement>('input[data-option="bustApexVertical"]')!;
    apex.value = "20";
    apex.dispatchEvent(new Event("input", { bubbles: true }));
    expect(marker.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#analysis-host [role='status']")?.textContent).toContain("XS:");
    expect(root.querySelector("#analysis-host svg")).toBeNull();
    reachExportStage(root);

    const size = root.querySelector<HTMLSelectElement>("#export-size")!;
    const xs = [...size.options].find((option) => option.textContent === "XS")!;
    size.value = xs.value;
    size.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector("#guidance-host")?.textContent).toContain("XS:");
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>("#export-projector")!.disabled).toBe(true);
    expect(marker.disabled).toBe(true);
    expect(marker.title).toContain("XS:");
    marker.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(marker.getAttribute("aria-pressed")).toBe("true");

    const base = [...size.options].find((option) => option.textContent === "M")!;
    size.value = base.value;
    size.dispatchEvent(new Event("change", { bubbles: true }));
    expect(size.value).toBe(base.value);
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(false);
    expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>("#export-projector")!.disabled).toBe(true);
    expect(marker.disabled).toBe(true);

    clickId(root, "garment-tee");
    expect(root.querySelector<HTMLButtonElement>("#nest-marker")!.disabled).toBe(false);
    root.remove();
    localStorage.clear();
    const fitted = GARMENTS.find((candidate) => candidate.name === "fitted")!;
    expect(saveToStorage(
      { ...STANDARD_M, length: 53, armholeDepth: 32 },
      "#4C5A6A",
      { fitted: { dartIntake: 8, bustApexVertical: 20 } },
      {
        ...DEFAULT_WORKSPACE,
        garment: "fitted",
        targetStyle: fitted.styles[0]!.name,
        stretchFabric: "Cotton jersey",
        view: "fabric",
        nestScope: "marker",
      },
    )).toBe(true);
    const restored = mount();
    const restoredMarker = restored.querySelector<HTMLButtonElement>("#nest-marker")!;
    expect(restoredMarker.disabled).toBe(true);
    expect(restored.querySelector("#analysis-host [role='status']")?.textContent).toContain("XS:");
    expect(restored.querySelector("#analysis-host svg")).toBeNull();
    reachExportStage(restored);
    clickId(restored, "garment-tee");
    expect(restored.querySelector<HTMLButtonElement>("#nest-marker")!.disabled).toBe(false);
  });
});

describe("FITTED custom one-size guidance", () => {
  it("keeps actionable dart-clearance guidance on an invalid custom one-size draft", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: {
        name: "app-custom-fitted-clearance-" + Date.now(),
        factory: new IDBFactory(),
        crypto: webcrypto as unknown as Crypto,
      },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-18T00:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      clickId(root, "welcome-start");
      clickId(root, "garment-fitted");
      await vi.waitFor(() => expect(root.querySelector("#current-garment")?.textContent).toBe("Darted tee"));
      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector(".measurement-capture-panel__field")).not.toBeNull());
      for (const definition of getCaptureFieldDefinitions("fitted")) {
        const preset = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')]
          .find((button) => button.dataset.fieldId === definition.id);
        if (!preset) throw new Error("No digital preset button for " + definition.id);
        preset.click();
      }
      clickId(root, "journey-next");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#infini-shell")?.dataset.stage).toBe("fit"),
        { timeout: 60_000 });
      expect(workflow.snapshot.activeStyle.recipeId).toBe("fitted");
      expect(isCustomOneSizeStyle(workflow.snapshot.activeStyle)).toBe(true);

      for (const [field, value] of [["length", "52"], ["armholeDepth", "32"]] as const) {
        const input = root.querySelector<HTMLInputElement>('input[data-field="' + field + '"]')!;
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      for (const [option, value] of [["dartIntake", "8"], ["bustApexVertical", "20"]] as const) {
        const input = root.querySelector<HTMLInputElement>('input[data-option="' + option + '"]')!;
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }

      expect(root.querySelector("#guidance-host")?.textContent)
        .toContain("The upper bust-dart mouth reaches the underarm line.");
      expect(root.querySelector("#guidance-details summary")?.textContent).toContain("to review");
      expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
    } finally {
      workflow.close();
      root.remove();
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  }, 60_000);
});
describe("fabric width visibility", () => {
  it("shows the bolt-width box only in the Nesting view, where it does something", () => {
    localStorage.clear();
    const root = mount();
    const box = root.querySelector<HTMLDivElement>("#fabric-width-host")!;
    expect(box.style.display).toBe("none"); // Pattern view
    root.querySelector<HTMLButtonElement>("#view-fabric")!.dispatchEvent(new Event("click"));
    expect(box.style.display).toBe("flex");
    root.querySelector<HTMLButtonElement>("#view-spec")!.dispatchEvent(new Event("click"));
    expect(box.style.display).toBe("none");
  });
});

describe("woven hem-turn propagation", () => {
  it("rebuilds all cut-line exports without changing finished POM values", () => {
    localStorage.clear();
    const files = new Map<string, string>();
    window.electronAPI = {
      saveFile: vi.fn(async (filename, content) => {
        files.set(filename, content);
        return { saved: true, filePath: `C:/test/${filename}` };
      }),
    };
    try {
      const root = mount();
      clickId(root, "garment-woven-shirt");
      const input = root.querySelector<HTMLInputElement>('input[data-option="hemTurn"]')!;
      const exportIds = [
        "#export-svg", "#export-dxf", "#export-pdf", "#export-techpack",
        "#export-projector", "#export-a0",
      ];
      const exportAtTurn = (turn: number): string => {
        input.value = String(turn);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        reachExportStage(root);
        for (const id of exportIds) root.querySelector<HTMLButtonElement>(id)!.click();
        clickId(root, "view-spec");
        return root.querySelector<HTMLElement>("#canvas-host")!.textContent ?? "";
      };

      const defaultSpec = exportAtTurn(1);
      const defaultFiles = new Map(files);
      files.clear();
      const changedSpec = exportAtTurn(1.2);

      expect(changedSpec).toBe(defaultSpec);
      for (const filename of [
        "woven-shirt-M.svg", "woven-shirt-M.dxf", "woven-shirt-M.pdf",
        "woven-shirt-techpack.pdf", "woven-shirt-projector.svg", "woven-shirt-M-A0.pdf",
      ]) {
        expect(files.get(filename), filename).toBeDefined();
        expect(files.get(filename), filename).not.toBe(defaultFiles.get(filename));
      }
    } finally {
      delete window.electronAPI;
    }
  });
});

describe("semantic Edit view", () => {
  beforeEach(() => vi.stubGlobal("crypto", webcrypto as unknown as Crypto));

  const enterFittedEditor = async (): Promise<HTMLElement> => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-fitted")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#view-edit")!.dispatchEvent(new Event("click"));
    await vi.waitFor(
      () => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull(),
      { timeout: 10_000 },
    );
    return root;
  };
  const firstCurveXCoordinate = (root: HTMLElement): HTMLInputElement =>
    [...root.querySelectorAll<HTMLInputElement>('input[data-editor-coordinate][data-editor-axis="x"]')]
      .find((input) => input.dataset.editorHandleId?.includes("/control/"))!;

  it("does not expose topology-changing dart shortcuts", async () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-edit")!.dispatchEvent(new Event("click"));
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    expect(root.querySelector("#dart-shoulder")).toBeNull();
    expect(root.querySelector('[data-editor-contract="semantic"]')?.textContent)
      .toContain("Dart transfer and seam truing are unavailable");
  });

  it("resolves only pieces present in the current semantic draft", () => {
    const tee = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const source = tee.draft(STANDARD_M, {});
    expect(semanticEditorPieceForRole(source, "front")).toBe(source.roles.front);
    expect(semanticEditorPieceForRole(source, "stale-role")).toBeNull();
    expect(semanticEditorPieceForRole(null, "front")).toBeNull();
  });

  it("renders an explicit empty state when the editable role has no piece", () => {
    const tee = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const piece = tee.draft(STANDARD_M, {}).roles.front;
    expect(renderSemanticEditorPiece(null, () => "unexpected piece")).toContain("no editable pattern pieces");
    expect(renderSemanticEditorPiece(piece, (resolved) => resolved.name)).toBe(piece.name);
  });

  it("keeps size routing exact and labels a single-size draft without a chart", () => {
    const sizes = [{ step: 0, label: "Base" }];
    expect(semanticSizeStepFor(sizes, (candidate) => candidate.step === 0)).toBe(0);
    expect(Number.isNaN(semanticSizeStepFor(sizes, () => false))).toBe(true);
    expect(selectedSizeLabel(sizes, 0)).toBe("Base");
    expect(selectedSizeLabel([], 0)).toBe("Selected size");
  });

  it("runs editor actions only while the target role exists", () => {
    const tee = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const piece = tee.draft(STANDARD_M, {}).roles.front;
    const action = vi.fn((current: typeof piece) => current.name);
    expect(withSemanticEditorPiece(null, action)).toBeUndefined();
    expect(action).not.toHaveBeenCalled();
    expect(withSemanticEditorPiece(piece, action)).toBe(piece.name);
    expect(action).toHaveBeenCalledWith(piece);
  });

  it("retains or safely selects an available semantic editor role", () => {
    expect(resolveSemanticEditorRole("back", ["front", "back"])).toBe("back");
    expect(resolveSemanticEditorRole("stale-role", ["front", "back"])).toBe("front");
    expect(resolveSemanticEditorRole(undefined, [])).toBe("");
  });

  it("labels an edit candidate when a recipe has no registered sizes", async () => {
    const tee = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const descriptor = Object.getOwnPropertyDescriptor(tee, "sizes")!;
    Object.defineProperty(tee, "sizes", { ...descriptor, value: [] });
    try {
      const root = mount();
      clickId(root, "view-edit");
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
      expect(root.querySelector("#nest-selected-size")?.textContent).toBe("Selected size");
    } finally {
      Object.defineProperty(tee, "sizes", descriptor);
    }
  });

  it("uses the local operation ID fallback when randomUUID is unavailable", async () => {
    localStorage.clear();
    vi.stubGlobal("crypto", { subtle: webcrypto.subtle } as unknown as Crypto);
    try {
      const root = mount();
      clickId(root, "view-edit");
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
      const coordinate = firstCurveXCoordinate(root);
      coordinate.value = String(Number(coordinate.value) + 0.05);
      coordinate.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!) as {
        semanticEdits?: { operations?: readonly { id: string }[] };
      };
      expect(saved.semanticEdits?.operations?.[0]?.id).toMatch(/^semantic-edit-\d+-\d+$/);
    } finally {
      vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    }
  });

  it("keeps Edit usable and outputs paused when source hashing fails", async () => {
    const checkFailure = async (failure: unknown, expected: string): Promise<void> => {
      localStorage.clear();
      vi.stubGlobal("crypto", {
        subtle: { digest: async () => { throw failure; } },
      } as unknown as Crypto);
      const root = mount();
      clickId(root, "view-edit");
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="failed"]')).not.toBeNull());
      expect(root.querySelector('[data-editor-validation="failed"]')?.textContent).toContain(expected);
      expect(root.querySelector("#canvas-host")?.textContent).toContain("Source unavailable");
      expect(root.querySelector<HTMLButtonElement>("#editor-undo")?.disabled).toBe(true);
    };
    try {
      await checkFailure(new Error("hash provider unavailable"), "hash provider unavailable");
      await checkFailure("hash provider unavailable", "SHA-256 source verification is unavailable.");
    } finally {
      vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    }
  }, 15_000);

  it("ignores a failed hash result after its source snapshot has been replaced", async () => {
    localStorage.clear();
    const requests: Array<{
      readonly algorithm: AlgorithmIdentifier;
      readonly data: BufferSource;
      readonly resolve: (digest: ArrayBuffer) => void;
      readonly reject: (error: unknown) => void;
    }> = [];
    vi.stubGlobal("crypto", {
      subtle: {
        digest: (algorithm: AlgorithmIdentifier, data: BufferSource) => new Promise<ArrayBuffer>((resolve, reject) => {
          requests.push({ algorithm, data, resolve, reject });
        }),
      },
    } as unknown as Crypto);
    try {
      const root = mount();
      clickId(root, "view-edit");
      await vi.waitFor(() => expect(requests).toHaveLength(1));
      const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
      chest.value = String(Number(chest.value) + 1);
      chest.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(requests).toHaveLength(2));

      requests[0]!.reject(new Error("obsolete hash failure"));
      await Promise.resolve();
      expect(root.querySelector("#canvas-host")?.textContent).not.toContain("obsolete hash failure");
      expect(root.querySelector('[data-editor-validation="checking"]')).not.toBeNull();

      const payload = requests[1]!.data;
      const digestBytes = ArrayBuffer.isView(payload)
        ? Buffer.from(payload.buffer as ArrayBuffer, payload.byteOffset, payload.byteLength)
        : Buffer.from(payload as ArrayBuffer);
      requests[1]!.resolve(await webcrypto.subtle.digest(requests[1]!.algorithm, digestBytes));
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    } finally {
      vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    }
  });

  it("keeps the rebase action harmless when source verification fails", async () => {
    const root = await enterFittedEditor();
    const coordinate = firstCurveXCoordinate(root);
    coordinate.value = String(Number(coordinate.value) + 0.05);
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    vi.stubGlobal("crypto", {
      subtle: { digest: async () => { throw new Error("rebase hash unavailable"); } },
    } as unknown as Crypto);
    try {
      const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
      chest.value = String(Number(chest.value) + 1);
      chest.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="failed"]')).not.toBeNull());
      const rebase = root.querySelector<HTMLButtonElement>("#editor-rebase")!;
      expect(rebase.hidden).toBe(true);
      rebase.click(); // stale or scripted activation must not clear the conflict
      expect(root.querySelector("[data-editor-feedback]")?.textContent).toContain("rebase hash unavailable");
      expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
    } finally {
      vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    }
  }, 15_000);

  it("asks the user to wait when rebase is activated during source verification", async () => {
    const root = await enterFittedEditor();
    const coordinate = firstCurveXCoordinate(root);
    coordinate.value = String(Number(coordinate.value) + 0.05);
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    let resolveDigest!: (digest: ArrayBuffer) => void;
    vi.stubGlobal("crypto", {
      subtle: { digest: () => new Promise<ArrayBuffer>((resolve) => { resolveDigest = resolve; }) },
    } as unknown as Crypto);
    try {
      const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
      chest.value = String(Number(chest.value) + 1);
      chest.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="checking"]')).not.toBeNull());
      root.querySelector<HTMLButtonElement>("#editor-rebase")!.click();
      expect(root.querySelector("[data-editor-feedback]")?.textContent)
        .toContain("Rebase is waiting for source verification.");
    } finally {
      resolveDigest(new ArrayBuffer(32));
      vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    }
  });

  it("shows a guarded source failure if a recipe draft cannot be generated", async () => {
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    for (const [failure, expected] of [
      [new Error("test recipe source failure"), "test recipe source failure"],
      ["non-Error recipe source failure", "could not be generated"],
    ] as const) {
      localStorage.clear();
      const root = mount();
      const draftSpy = vi.spyOn(recipe, "draft").mockImplementation(() => { throw failure; });
      try {
        clickId(root, "view-edit");
        await vi.waitFor(() => expect(root.querySelector("[data-semantic-source-unavailable]")).not.toBeNull());
        expect(root.querySelector("#canvas-host")?.textContent).toContain("could not be generated");
        expect(root.querySelector("#canvas-host")?.textContent).toContain(expected);
      } finally {
        draftSpy.mockRestore();
      }
    }
  });

  it("lists the fitted garment's recipe-authored roles for direct editing", async () => {
    const root = await enterFittedEditor();
    const select = root.querySelector<HTMLSelectElement>("#editor-role")!;
    const roles = [...select.options].map((option) => option.value);
    expect(roles).toContain("front");
    expect(roles).toContain("back");
    select.value = "back";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector<HTMLSelectElement>("#editor-role")?.value).toBe("back");
    expect(root.querySelector("[data-editor-handle-controls]")).not.toBeNull();
  });

  it("preserves edits when reselecting their recipe and clears them on a different recipe", async () => {
    const root = await enterFittedEditor();
    const coordinate = firstCurveXCoordinate(root);
    coordinate.value = String(Number(coordinate.value) + 0.05);
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(false);

    clickId(root, "garment-fitted");
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(false);

    clickId(root, "garment-tee");
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    expect(root.querySelector<HTMLButtonElement>("#editor-reset")!.disabled).toBe(true);
  }, 15_000);

  it("supports durable undo and redo as separate semantic history operations", async () => {
    const root = await enterFittedEditor();
    const coordinate = root.querySelector<HTMLInputElement>('input[data-editor-coordinate][data-editor-axis="x"]')!;
    const initial = Number(coordinate.value);
    coordinate.value = String(initial + 0.1);
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(false);
    root.querySelector<HTMLButtonElement>("#editor-undo")!.click();
    expect(root.querySelector<HTMLButtonElement>("#editor-redo")!.disabled).toBe(false);
    root.querySelector<HTMLButtonElement>("#editor-redo")!.click();
    expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(false);
  });

  it("keeps coordinate no-ops empty and commits an exact y-only movement", async () => {
    const root = await enterFittedEditor();
    const x = firstCurveXCoordinate(root);
    const anchorId = x.dataset.editorHandleId!;
    x.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(true);
    const y = [...root.querySelectorAll<HTMLInputElement>('input[data-editor-coordinate][data-editor-axis="y"]')]
      .find((input) => input.dataset.editorHandleId === anchorId)!;
    const initialY = Number(y.value);
    y.value = String(initialY + 0.05);
    y.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    expect(Number(y.value)).toBeCloseTo(initialY + 0.05, 5);
    expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(false);
  });

  it("does not persist a non-finite pointer movement", async () => {
    const root = await enterFittedEditor();
    const originalMoveHandle = editEngine.moveHandle;
    const moveSpy = vi.spyOn(editEngine, "moveHandle").mockImplementation((current, handle, to) =>
      originalMoveHandle(current, handle, { x: Number.POSITIVE_INFINITY, y: to.y }));
    const recipe = GARMENTS.find((candidate) => candidate.name === "fitted")!;
    const piece = recipe.draft(STANDARD_M, {}).roles.front;
    const vb = editorViewBox(piece);
    const rect = { left: 0, top: 0, width: vb.w, height: vb.h, right: vb.w, bottom: vb.h, x: 0, y: 0, toJSON() {} };
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = () => rect as DOMRect;
    try {
      const vertex = pieceHandles(piece).find((handle) => handle.kind === "vertex")!;
      const sx = vertex.pos.x - vb.minX;
      const sy = vertex.pos.y - vb.minY;
      const host = root.querySelector<HTMLDivElement>("#canvas-host")!;
      host.dispatchEvent(new MouseEvent("mousedown", { clientX: sx, clientY: sy, bubbles: true }));
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: sx + 1, clientY: sy + 1 }));
      window.dispatchEvent(new MouseEvent("mouseup"));
      expect(root.querySelector("[data-editor-feedback]")?.textContent).toContain("movement was not finite");
      expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(true);
    } finally {
      Element.prototype.getBoundingClientRect = original;
      moveSpy.mockRestore();
    }
  });

  it("does not create a semantic edit when a drag returns to its start", async () => {
    const root = await enterFittedEditor();
    const recipe = GARMENTS.find((candidate) => candidate.name === "fitted")!;
    const piece = recipe.draft(STANDARD_M, {}).roles.front;
    const vb = editorViewBox(piece);
    const rect = { left: 0, top: 0, width: vb.w, height: vb.h, right: vb.w, bottom: vb.h, x: 0, y: 0, toJSON() {} };
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = () => rect as DOMRect;
    try {
      const vertex = pieceHandles(piece).find((handle) => handle.kind === "vertex")!;
      const sx = vertex.pos.x - vb.minX;
      const sy = vertex.pos.y - vb.minY;
      root.querySelector<HTMLDivElement>("#canvas-host")!.dispatchEvent(
        new MouseEvent("mousedown", { clientX: sx, clientY: sy, bubbles: true }),
      );
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: sx, clientY: sy }));
      window.dispatchEvent(new MouseEvent("mouseup"));
      expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(true);
      expect(root.querySelector("[data-editor-feedback]")).toBeNull();
    } finally {
      Element.prototype.getBoundingClientRect = original;
    }
  });

  it("reports thrown operation-ID failures without losing the style draft", async () => {
    for (const [failure, message] of [
      ["operation ID unavailable", "The edit could not be saved."],
      [new Error("operation ID provider failed"), "operation ID provider failed"],
    ] as const) {
      const root = await enterFittedEditor();
      vi.stubGlobal("crypto", {
        subtle: webcrypto.subtle,
        randomUUID: () => { throw failure; },
      } as unknown as Crypto);
      const recipe = GARMENTS.find((candidate) => candidate.name === "fitted")!;
      const piece = recipe.draft(STANDARD_M, {}).roles.front;
      const vb = editorViewBox(piece);
      const rect = { left: 0, top: 0, width: vb.w, height: vb.h, right: vb.w, bottom: vb.h, x: 0, y: 0, toJSON() {} };
      const original = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = () => rect as DOMRect;
      try {
        const vertex = pieceHandles(piece).find((handle) => handle.kind === "vertex")!;
        const sx = vertex.pos.x - vb.minX;
        const sy = vertex.pos.y - vb.minY;
        const host = root.querySelector<HTMLDivElement>("#canvas-host")!;
        host.dispatchEvent(new MouseEvent("mousedown", { clientX: sx, clientY: sy, bubbles: true }));
        window.dispatchEvent(new MouseEvent("mousemove", { clientX: sx + 1, clientY: sy + 1 }));
        window.dispatchEvent(new MouseEvent("mouseup"));
        expect(root.querySelector("[data-editor-feedback]")?.textContent).toContain(message);
        expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(true);
      } finally {
        Element.prototype.getBoundingClientRect = original;
        vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
      }
    }
  }, 15_000);

  it("blocks a drag whose source changes before release", async () => {
    const root = await enterFittedEditor();
    const recipe = GARMENTS.find((candidate) => candidate.name === "fitted")!;
    const piece = recipe.draft(STANDARD_M, {}).roles.front;
    const vb = editorViewBox(piece);
    const rect = { left: 0, top: 0, width: vb.w, height: vb.h, right: vb.w, bottom: vb.h, x: 0, y: 0, toJSON() {} };
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = () => rect as DOMRect;
    try {
      const vertex = pieceHandles(piece).find((handle) => handle.kind === "vertex")!;
      const sx = vertex.pos.x - vb.minX;
      const sy = vertex.pos.y - vb.minY;
      const host = root.querySelector<HTMLDivElement>("#canvas-host")!;
      host.dispatchEvent(new MouseEvent("mousedown", { clientX: sx, clientY: sy, bubbles: true }));
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: sx + 1, clientY: sy + 1 }));
      const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
      chest.value = String(Number(chest.value) + 1);
      chest.dispatchEvent(new Event("input", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("mouseup"));
      expect(root.querySelector("[data-editor-feedback]")?.textContent).toContain("Editing is paused");
      expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(true);
    } finally {
      Element.prototype.getBoundingClientRect = original;
    }
  });

  it("does not commit if a dragged pattern anchor no longer resolves", async () => {
    const root = await enterFittedEditor();
    const recipe = GARMENTS.find((candidate) => candidate.name === "fitted")!;
    const piece = recipe.draft(STANDARD_M, {}).roles.front;
    const vb = editorViewBox(piece);
    const rect = { left: 0, top: 0, width: vb.w, height: vb.h, right: vb.w, bottom: vb.h, x: 0, y: 0, toJSON() {} };
    const originalRect = Element.prototype.getBoundingClientRect;
    const moveSpy = vi.spyOn(editEngine, "moveHandle").mockImplementation((current) => ({
      ...current,
      edges: current.edges.map((edge, index) => ({ ...edge, name: `unresolved-${index}` })),
    }));
    Element.prototype.getBoundingClientRect = () => rect as DOMRect;
    try {
      const vertex = pieceHandles(piece).find((handle) => handle.kind === "vertex")!;
      const sx = vertex.pos.x - vb.minX;
      const sy = vertex.pos.y - vb.minY;
      const host = root.querySelector<HTMLDivElement>("#canvas-host")!;
      host.dispatchEvent(new MouseEvent("mousedown", { clientX: sx, clientY: sy, bubbles: true }));
      window.dispatchEvent(new MouseEvent("mousemove", { clientX: sx + 1, clientY: sy + 1 }));
      window.dispatchEvent(new MouseEvent("mouseup"));
      expect(moveSpy).toHaveBeenCalledOnce();
      expect(root.querySelector("[data-editor-feedback]")?.textContent).toContain("anchor could not be resolved");
      expect(root.querySelector<HTMLButtonElement>("#editor-undo")!.disabled).toBe(true);
    } finally {
      moveSpy.mockRestore();
      Element.prototype.getBoundingClientRect = originalRect;
    }
  });

  it("saves semantic edits across reload and requires an explicit rebase after source changes", async () => {
    localStorage.clear();
    const first = mount();
    clickId(first, "view-edit");
    await vi.waitFor(() => expect(first.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const coordinate = firstCurveXCoordinate(first);
    const anchorId = coordinate.dataset.editorHandleId!;
    coordinate.value = String(Number(coordinate.value) + 0.05);
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(first.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const changedCoordinate = [...first.querySelectorAll<HTMLInputElement>("input[data-editor-coordinate]")]
      .find((input) => input.dataset.editorHandleId === anchorId && input.dataset.editorAxis === "x")!;
    const savedX = Number(changedCoordinate.value);
    clickId(first, "save-pattern");
    const persisted = JSON.parse(localStorage.getItem("patternworks_save_v1")!) as {
      semanticEdits?: { operations?: readonly unknown[] } | null;
    };
    expect(persisted.semanticEdits?.operations).toHaveLength(1);

    const reloaded = mount();
    expect(reloaded.querySelector<HTMLButtonElement>("#editor-reset")?.disabled).toBe(false);
    await vi.waitFor(() => expect(reloaded.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const restoredCoordinate = [...reloaded.querySelectorAll<HTMLInputElement>("input[data-editor-coordinate]")]
      .find((input) => input.dataset.editorHandleId === anchorId && input.dataset.editorAxis === "x")!;
    expect(Number(restoredCoordinate.value)).toBeCloseTo(savedX, 5);

    const chest = reloaded.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = String(Number(chest.value) + 2);
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(reloaded.querySelector('[data-editor-validation="rebase-required"]')).not.toBeNull());
    expect(reloaded.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
    const pausedCoordinate = firstCurveXCoordinate(reloaded);
    pausedCoordinate.value = String(Number(pausedCoordinate.value) + 0.05);
    pausedCoordinate.dispatchEvent(new Event("change", { bubbles: true }));
    expect(reloaded.querySelector('[data-editor-validation="rebase-required"]')).not.toBeNull();
    expect(reloaded.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
    reloaded.querySelector<HTMLButtonElement>("#editor-rebase")!.click();
    expect(reloaded.querySelector('[data-editor-validation="valid"]')).not.toBeNull();
    expect(reloaded.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
  }, 120_000);

  it("keeps an unresolvable edit blocked when explicit rebase fails", async () => {
    localStorage.clear();
    const root = await enterFittedEditor();
    const coordinate = firstCurveXCoordinate(root);
    coordinate.value = String(Number(coordinate.value) + 0.05);
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());

    const recipe = GARMENTS.find((candidate) => candidate.name === "fitted")!;
    const originalDraft = recipe.draft;
    const draftSpy = vi.spyOn(recipe, "draft").mockImplementation((measurements, options) => {
      const source = originalDraft(measurements, options);
      const roles = Object.fromEntries(Object.entries(source.roles).map(([role, piece]) => [role, {
        ...piece,
        name: `changed-${piece.name}`,
      }]));
      return { ...source, roles };
    });
    try {
      const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
      chest.value = String(Number(chest.value) + 2);
      chest.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="rebase-required"]')).not.toBeNull());
      root.querySelector<HTMLButtonElement>("#editor-rebase")!.click();
      expect(root.querySelector('[data-editor-validation="rebase-required"]')).not.toBeNull();
      expect(root.querySelector("[data-editor-feedback]")?.textContent).toContain("changed meaning");
      expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
    } finally {
      draftSpy.mockRestore();
    }
  }, 120_000);

  it("requires explicit edit review when tank shoulder width changes and directs users to strap width", async () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "garment-tank");
    clickId(root, "view-edit");
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());

    const coordinate = firstCurveXCoordinate(root);
    coordinate.value = String(Number(coordinate.value) + 0.05);
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());

    const shoulderWidth = root.querySelector<HTMLInputElement>('input[data-field="shoulderWidth"]')!;
    shoulderWidth.value = String(Number(shoulderWidth.value) + 1);
    shoulderWidth.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="rebase-required"]')).not.toBeNull());
    expect(root.querySelector('[data-editor-validation="rebase-required"]')?.textContent)
      .toContain("measurements.shoulderWidth");
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);

    root.querySelector<HTMLButtonElement>("#editor-rebase")!.click();
    expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull();
  });

  it("restores unsaved semantic operations from the versioned recovery record", async () => {
    localStorage.clear();
    const first = mount();
    clickId(first, "view-edit");
    await vi.waitFor(() => expect(first.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const coordinate = firstCurveXCoordinate(first);
    const anchorId = coordinate.dataset.editorHandleId!;
    coordinate.value = String(Number(coordinate.value) + 0.05);
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(first.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const changedCoordinate = [...first.querySelectorAll<HTMLInputElement>("input[data-editor-coordinate]")]
      .find((input) => input.dataset.editorHandleId === anchorId && input.dataset.editorAxis === "x")!;
    const recoveredX = Number(changedCoordinate.value);
    const recovery = JSON.parse(localStorage.getItem("patternworks_recovery_v1")!) as {
      v: number;
      semanticEdits?: { operations?: readonly unknown[] } | null;
    };
    expect(recovery.v).toBe(3);
    expect(recovery.semanticEdits?.operations).toHaveLength(1);

    const recovered = mount();
    expect(recovered.querySelector("#recovery-accept")).not.toBeNull();
    recovered.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    await vi.waitFor(() => expect(recovered.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    const restoredCoordinate = [...recovered.querySelectorAll<HTMLInputElement>("input[data-editor-coordinate]")]
      .find((input) => input.dataset.editorHandleId === anchorId && input.dataset.editorAxis === "x")!;
    expect(Number(restoredCoordinate.value)).toBeCloseTo(recoveredX, 5);
  }, 20_000);

  it("feeds saved semantic geometry into single-size and whole-run garment exports", async () => {
    localStorage.clear();
    const files = new Map<string, string>();
    window.electronAPI = {
      saveFile: vi.fn(async (filename, content) => {
        files.set(filename, content);
        return { saved: true, filePath: `C:/test/${filename}` };
      }),
    };
    try {
      const root = mount();
      reachExportStage(root);
      for (const id of ["#export-svg", "#export-techpack", "#export-projector"]) {
        root.querySelector<HTMLButtonElement>(id)!.click();
      }
      const baseline = new Map(files);

      clickId(root, "view-edit");
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
      const coordinate = firstCurveXCoordinate(root);
      coordinate.value = String(Number(coordinate.value) + 0.05);
      coordinate.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());

      reachExportStage(root);
      for (const id of ["#export-svg", "#export-techpack", "#export-projector"]) {
        expect(root.querySelector<HTMLButtonElement>(id)!.disabled).toBe(false);
        root.querySelector<HTMLButtonElement>(id)!.click();
      }
      expect(files.get("tee-M.svg")).not.toBe(baseline.get("tee-M.svg"));
      expect(files.get("tee-techpack.pdf")).not.toBe(baseline.get("tee-techpack.pdf"));
      expect(files.get("tee-projector.svg")).not.toBe(baseline.get("tee-projector.svg"));
    } finally {
      delete window.electronAPI;
    }
  });

  it("ignores clicks that are not semantic edit actions", async () => {
    const root = await enterFittedEditor();
    const before = root.querySelector("#canvas-host")!.innerHTML;
    root.querySelector("#canvas-host")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(root.querySelector("#canvas-host")!.innerHTML).toBe(before);
  });
});

describe("nesting scope toggle", () => {
  it("uses the selected export size for the Single size nest", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-fabric")!.dispatchEvent(new Event("click"));
    const before = viewBox(root);
    const size = root.querySelector<HTMLSelectElement>("#export-size")!;
    size.value = "1";
    size.dispatchEvent(new Event("change"));
    expect(root.querySelector("#nest-selected-size")!.textContent).toBe("L");
    expect(viewBox(root)).not.toBe(before);
  });

  it("switches the fabric view to a graded marker when Marker is clicked", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-fabric")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#fabric-width-host")!.textContent).toContain("Single size uses M");
    const single = root.querySelector("#canvas-host svg")!.innerHTML;
    root.querySelector<HTMLButtonElement>("#nest-marker")!.dispatchEvent(new Event("click"));
    const marker = root.querySelector("#canvas-host svg")!.innerHTML;
    // the marker carries size-labelled pieces the single nest never shows
    expect(single).not.toContain("XL FRONT");
    expect(marker).toContain("XL FRONT");
    // toggling back to Single drops the size labels again
    root.querySelector<HTMLButtonElement>("#nest-single")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host svg")!.innerHTML).not.toContain("XL FRONT");
  });
});

describe("body-view measurement linking", () => {
  it("renders the N03 cut-in in the Body back view while leaving the front unchanged", () => {
    const root = mount();
    const originalTankOptions = TANK.options;
    const mutableTank = TANK as unknown as { options?: typeof TANK.options };
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, `starter-${TANK_RACERBACK_ENTRY_ID}`);
      clickId(root, "view-body");
      clickId(root, "body-back");
      const backAtDefault = root.querySelector("#canvas-host svg")!.outerHTML;
      const armholeGeometry = (svg: string): string[] => [...svg.matchAll(/<g data-edge="armholeDepth"[^>]*>[\s\S]*?<\/g>/g)]
        .map((match) => match[0]!.replace(/\sstyle="[^"]*"/g, ""));
      const defaultBackArmhole = armholeGeometry(backAtDefault);
      const setCutIn = (value: string): void => {
        const option = root.querySelector<HTMLInputElement>(`input[data-option="${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!;
        option.value = value;
        option.dispatchEvent(new Event("input", { bubbles: true }));
      };
      setCutIn("6");
      const backAtMaximum = root.querySelector("#canvas-host svg")!.outerHTML;
      expect(armholeGeometry(backAtMaximum)).not.toEqual(defaultBackArmhole);

      clickId(root, "body-back");
      setCutIn("0");
      const backAtZero = armholeGeometry(root.querySelector("#canvas-host svg")!.outerHTML);
      clickId(root, "body-front");
      const frontAtMaximum = armholeGeometry(root.querySelector("#canvas-host svg")!.outerHTML);
      setCutIn("0");
      expect(armholeGeometry(root.querySelector("#canvas-host svg")!.outerHTML)).toEqual(frontAtMaximum);

      // If a saved recipe is missing the N03-only option definition, the Body
      // view keeps rendering with the documented zero-shift fallback.
      mutableTank.options = [];
      clickId(root, "body-back");
      expect(armholeGeometry(root.querySelector("#canvas-host svg")!.outerHTML)).toEqual(backAtZero);
    } finally {
      mutableTank.options = originalTankOptions;
      root.remove();
      localStorage.clear();
    }
  });

  it("keeps Edit source initialization usable when a recipe has no option definitions", () => {
    const root = mount();
    const originalTankOptions = TANK.options;
    const mutableTank = TANK as unknown as { options?: typeof TANK.options };
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, `starter-${TANK_RACERBACK_ENTRY_ID}`);
      mutableTank.options = undefined;
      clickId(root, "view-edit");
      expect(root.querySelector("#editor-role")).not.toBeNull();
      expect(root.querySelector("#canvas-host svg")).not.toBeNull();
    } finally {
      mutableTank.options = originalTankOptions;
      root.remove();
      localStorage.clear();
    }
  });

  it("uses the registered N03 option label in its spatial cue", () => {
    const root = mount();
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, `starter-${TANK_RACERBACK_ENTRY_ID}`);
      clickId(root, "view-body");
      const row = root.querySelector<HTMLElement>(`[data-dim-row="option-${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!;
      row.dispatchEvent(new Event("mouseenter"));
      const cue = root.querySelector<HTMLElement>("#spatial-cue-text")!.textContent!;
      expect(cue).toContain("Back armhole cut-in (digital)");
      expect(cue).not.toContain("tank racerback back cut in");
    } finally {
      root.remove();
      localStorage.clear();
    }
  });

  it("uses a readable fallback when the N03 option label is unavailable", () => {
    const root = mount();
    const definition = TANK.options?.find((option) => option.id === TANK_RACERBACK_BACK_CUT_IN_OPTION_ID);
    expect(definition).toBeDefined();
    const originalLabel = definition!.label;
    try {
      clickIfPresent(root, "welcome-start");
      clickId(root, `starter-${TANK_RACERBACK_ENTRY_ID}`);
      clickId(root, "view-body");
      (definition as { label?: string }).label = undefined;
      const row = root.querySelector<HTMLElement>(`[data-dim-row="option-${TANK_RACERBACK_BACK_CUT_IN_OPTION_ID}"]`)!;
      row.dispatchEvent(new Event("mouseenter"));
      const cue = root.querySelector<HTMLElement>("#spatial-cue-text")!.textContent!;
      expect(cue).toContain("tank racerback back cut in cm");
      expect(cue).not.toContain(TANK_RACERBACK_BACK_CUT_IN_OPTION_ID);
    } finally {
      (definition as { label: string }).label = originalLabel;
      root.remove();
      localStorage.clear();
    }
  });

  it("maps Tank-specific controls to their schematic dimensions and edges", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-tank")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#body-front")!.dispatchEvent(new Event("click"));
    for (const field of ["strapWidth", "neckDrop", "neckWidthEase"]) {
      const row = root.querySelector<HTMLElement>(`[data-dim-row="${field}"]`)!;
      row.dispatchEvent(new Event("mouseenter"));
      expect(root.querySelector<SVGGElement>(`#canvas-host [data-dim="${field}"]`)!.style.opacity).toBe("1");
      expect(root.querySelector<SVGGElement>(`#canvas-host [data-edge="${field}"]`)!.style.opacity).toBe("1");
      row.dispatchEvent(new Event("mouseleave"));
    }
    root.querySelector<HTMLButtonElement>("#body-back")!.dispatchEvent(new Event("click"));
  });

  it("makes Polo options live, persisted design controls separate from measurements", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-polo")!.dispatchEvent(new Event("click"));
    const placket = root.querySelector<HTMLInputElement>('input[data-option="placketLength"]')!;
    expect(placket.value).toBe("14");
    const before = root.querySelector("#garment-host")!.innerHTML;
    placket.value = "20";
    placket.dispatchEvent(new Event("input"));
    expect(root.querySelector("#garment-host")!.innerHTML).not.toBe(before);
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host")!.innerHTML).toContain('height="20"');
  });

  it("spotlights the Polo option's corresponding body feature", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-polo")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    for (const field of ["placketLength", "placketWidth", "standHeight", "collarLeafDepth", "standFrontRise", "collarPointExtension", "sideVentDepth", "backHemDrop"]) {
      const row = root.querySelector<HTMLElement>(`[data-dim-row="option-${field}"]`)!;
      row.dispatchEvent(new Event("mouseenter"));
      expect(root.querySelector<SVGGElement>(`#canvas-host [data-edge="option-${field}"]`)!.style.opacity).toBe("1");
      row.dispatchEvent(new Event("mouseleave"));
    }
    expect(root.querySelectorAll('#garment-host [data-garment-detail="polo"][data-position="front"]').length).toBe(1);
    expect(root.querySelectorAll('#garment-host [data-garment-detail="polo"][data-position="back"]').length).toBe(1);
    expect(root.querySelector('#garment-host [data-edge="option-sideVentDepth"]')).not.toBeNull();
    expect(root.querySelector('#garment-host [data-edge="option-backHemDrop"]')).not.toBeNull();
  });

  it("spotlights Woven options on matching assembled features", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-woven-shirt")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    for (const field of ["neckEase", "buttonCount", "buttonSpacing", "frontOverlap", "placketWidth", "standHeight", "collarLeafDepth", "yokeDepth", "pocketWidth", "pocketHeight", "sleeveBandDepth", "sideVentDepth", "hemTurn"]) {
      const row = root.querySelector<HTMLElement>(`[data-dim-row="option-${field}"]`)!;
      row.dispatchEvent(new Event("mouseenter"));
      expect(root.querySelector<SVGElement>(`#garment-host [data-edge="option-${field}"]`)!.style.opacity).toBe("1");
      row.dispatchEvent(new Event("mouseleave"));
    }
  });

  it("offers an honest Assembled route when the active Body view has no target", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "welcome-skip");
    clickId(root, "garment-woven-shirt");
    clickId(root, "view-body");
    const row = root.querySelector<HTMLElement>('[data-dim-row="option-pocketWidth"]')!;
    row.dispatchEvent(new Event("mouseenter"));
    expect(root.querySelector<HTMLElement>("#spatial-cue")!.hidden).toBe(false);
    expect(root.querySelector("#spatial-cue-text")!.textContent).toContain("highlighted in Schematic silhouette");
    expect(root.querySelector<HTMLButtonElement>("#spatial-cue-action")!.hidden).toBe(false);
    clickId(root, "spatial-cue-action");
    expect(root.querySelector<HTMLButtonElement>("#assembled-preview-toggle")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#inspection-title")!.textContent).toBe("Schematic silhouette");
    clickId(root, "assembled-preview-toggle");
    row.dispatchEvent(new Event("mouseleave"));
    expect(root.querySelector<HTMLElement>("#spatial-cue")!.hidden).toBe(true);
  });

  it("anchors a warning to its visible target and carries a dismissal into Check", () => {
    const root = mount();
    clickId(root, "view-body");
    const box = (left: number, top: number, width: number, height: number): DOMRect =>
      ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) } as DOMRect);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.id === "canvas-inspection") return box(0, 0, 900, 700);
      if (this.id === "inspection-viewport") return box(10, 40, 880, 640);
      if (this.classList.contains("spatial-guidance-note")) {
        return box(Number.parseFloat(this.style.left) || 0, Number.parseFloat(this.style.top) || 0, 230, 92);
      }
      return box(0, 0, 0, 0);
    });
    vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockReturnValue(box(420, 250, 24, 180));
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "150";
    chest.dispatchEvent(new Event("input"));
    expect(root.querySelector<HTMLElement>('.spatial-guidance-note[data-guidance-field="chest"]')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('#spatial-guidance-host [data-ignore-guidance="chest"]')!.click();
    expect(root.querySelector('.spatial-guidance-note[data-guidance-field="chest"]')).toBeNull();
    expect(root.querySelector('[data-guidance-field="chest"][data-guidance-ignored]')).not.toBeNull();
    const canvasRestore = document.createElement("button");
    canvasRestore.dataset.restoreGuidance = "chest";
    root.querySelector("#canvas-host")!.append(canvasRestore);
    canvasRestore.click();
    expect(root.querySelector<HTMLElement>('.spatial-guidance-note[data-guidance-field="chest"]')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('#spatial-guidance-host [data-ignore-guidance="chest"]')!.click();
    clickId(root, "view-check");
    expect(root.querySelector('[data-ignored-guidance-field="chest"]')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('[data-restore-guidance="chest"]')!.click();
    expect(root.querySelector('[data-ignored-guidance-field="chest"]')).toBeNull();
    chest.value = "100";
    chest.dispatchEvent(new Event("input"));
    expect(root.querySelector('[data-guidance-field="chest"][data-guidance-ignored]')).toBeNull();
  });

  it.each([
    ["tee", "Schematic silhouette"], ["fitted", "Schematic silhouette"],
    ["trouser", "Component overview"], ["jeans", "Component overview"],
    ["shorts", "Component overview"], ["jogger", "Component overview"], ["hoodie", "Component overview"],
  ])("labels %s's delivered two-dimensional view as %s", (garment, label) => {
    localStorage.clear();
    const root = mount();
    clickId(root, `garment-${garment}`);
    const toggle = root.querySelector<HTMLButtonElement>("#assembled-preview-toggle")!;
    expect(toggle.textContent).toBe(label);
    expect(toggle.getAttribute("aria-label")).toBe(`Show ${label}`);
    toggle.click();
    expect(root.querySelector("#inspection-title")!.textContent).toBe(label);
    expect(root.querySelector("#inspection-viewport")!.getAttribute("aria-label")).toBe(`Scrollable ${label}`);
    expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(false);
    toggle.click();
    expect(root.querySelector<HTMLElement>("#analysis-host")!.hidden).toBe(false);
  });

  it("keeps crowded guidance readable through a reachable overflow action", () => {
    const root = mount();
    document.body.append(root);
    clickId(root, "view-body");
    const box = (left: number, top: number, width: number, height: number): DOMRect =>
      ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) } as DOMRect);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.id === "canvas-inspection") return box(0, 0, 320, 200);
      if (this.id === "inspection-viewport") return box(0, 40, 320, 120);
      if (this.classList.contains("spatial-guidance-note")) return box(0, 0, 230, 92);
      return box(0, 0, 0, 0);
    });
    vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockReturnValue(box(140, 80, 40, 40));
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "150";
    chest.dispatchEvent(new Event("input"));
    expect(root.querySelectorAll(".spatial-guidance-note")).toHaveLength(0);
    const more = root.querySelector<HTMLButtonElement>("button.spatial-guidance-more")!;
    expect(more.textContent).toContain("more in Guidance");
    expect(more.closest("#spatial-guidance-host")).toBeNull();
    expect(root.dataset.narrowPane).toBe("pattern");
    more.click();
    expect(root.dataset.narrowPane).toBe("controls");
    expect(root.querySelector<HTMLDetailsElement>("#guidance-details")!.hidden).toBe(false);
    expect(root.querySelector<HTMLDetailsElement>("#guidance-details")!.open).toBe(true);
    expect(document.activeElement).toBe(root.querySelector("#guidance-details > summary"));
  });

  it("handles spatial guidance geometry fallbacks and missing overlay hosts", () => {
    localStorage.clear();
    const missingHost = mount();
    missingHost.querySelector("#spatial-guidance-host")!.remove();
    const missingChest = missingHost.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    missingChest.value = "150";
    missingChest.dispatchEvent(new Event("input"));

    missingHost.querySelector("#field-impact-status")!.remove();
    missingChest.value = "149";
    expect(() => missingChest.dispatchEvent(new Event("input"))).not.toThrow();
    expect(missingChest.value).toBe("149");

    const root = mount();
    clickIfPresent(root, "welcome-skip");
    clickId(root, "garment-woven-shirt");
    clickId(root, "journey-step-fit");
    const setInput = (selector: string, value: number): void => {
      const input = root.querySelector<HTMLInputElement>(selector)!;
      input.value = String(value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    setInput('input[data-field="neck"]', 70);
    setInput('input[data-field="shoulderWidth"]', 30);
    setInput('input[data-field="length"]', 60);
    setInput('input[data-field="armholeDepth"]', 12);
    setInput('input[data-field="ease"]', 4);
    setInput('[data-option="buttonSpacing"]', 9);
    setInput('[data-option="buttonCount"]', 6.5);
    setInput('[data-option="frontOverlap"]', 3);
    setInput('[data-option="placketWidth"]', 2);
    setInput('[data-option="standHeight"]', 3.5);
    setInput('[data-option="collarLeafDepth"]', 4);
    setInput('[data-option="yokeDepth"]', 12);
    const stretch = root.querySelector<HTMLSelectElement>("#stretch-select")!;
    stretch.value = "Cotton jersey";

    const box = (left: number, top: number, width: number, height: number): DOMRect =>
      ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) } as DOMRect);
    let mode: "normal" | "zero-target" | "zero-viewport" = "normal";
    const htmlRect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.id === "canvas-inspection") return box(0, 0, 900, 700);
      if (this.id === "inspection-viewport") {
        return mode === "zero-viewport" ? box(30, 40, 0, 0) : box(10, 40, 880, 640);
      }
      if (this.classList.contains("spatial-guidance-note")) {
        const left = Number.parseFloat(this.style.left) || 0;
        const top = Number.parseFloat(this.style.top) || 0;
        return mode === "zero-viewport" ? box(left, top, 0, 0) : box(left, top, 230, 92);
      }
      return box(0, 0, 0, 0);
    });
    const svgRect = vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockImplementation(() =>
      mode === "zero-target" ? box(0, 0, 0, 0)
        : mode === "zero-viewport" ? box(30, 40, 10, 20)
          : box(420, 250, 24, 180));
    try {
      stretch.dispatchEvent(new Event("change", { bubbles: true }));
      clickId(root, "assembled-preview-toggle");
      expect(root.querySelector<HTMLElement>(".spatial-guidance-more")?.textContent).toContain("more in Guidance");
      mode = "zero-target";
      stretch.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelectorAll(".spatial-guidance-note")).toHaveLength(0);
      mode = "zero-viewport";
      stretch.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelectorAll(".spatial-guidance-note")).toHaveLength(0);
      expect(root.querySelector("button.spatial-guidance-more")).not.toBeNull();
    } finally {
      htmlRect.mockRestore();
      svgRect.mockRestore();
    }
  });

  it("blocks Check-to-Export when a reviewed style has a material warning", () => {
    localStorage.clear();
    const root = mount();
    clickIfPresent(root, "welcome-skip");
    clickId(root, "garment-woven-shirt");
    clickId(root, "journey-step-fit");
    const stretch = root.querySelector<HTMLSelectElement>("#stretch-select")!;
    stretch.value = "Cotton jersey";
    stretch.dispatchEvent(new Event("change", { bubbles: true }));
    clickId(root, "journey-next");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("refine");
    expect(root.querySelector("#journey-blocker")!.textContent).toContain("stable woven material");
    clickId(root, "journey-next");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("refine");
  });

  it("switches to the woven-shirt recipe and renders its live design details", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-woven-shirt")!.dispatchEvent(new Event("click"));
    expect(root.querySelector<HTMLInputElement>('input[data-option="buttonCount"]')!.value).toBe("7");
    expect(root.querySelector("#garment-host")!.innerHTML).toContain('data-garment-detail="woven-shirt"');
    expect(root.querySelectorAll('[data-edge="woven-button"]').length).toBe(7);
    const buttonCount = root.querySelector<HTMLInputElement>('input[data-option="buttonCount"]')!;
    buttonCount.value = "6";
    buttonCount.dispatchEvent(new Event("input"));
    expect(root.querySelectorAll('[data-edge="woven-button"]').length).toBe(6);
  });

  it("keeps the woven neck measurement visible and live in Body view", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-woven-shirt")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    expect(root.querySelector('#canvas-host [data-dim="neck"]')).not.toBeNull();
    expect(root.querySelector("#canvas-host")!.textContent).toContain("Neck 40 (circ)");
    const neck = root.querySelector<HTMLInputElement>('input[data-field="neck"]')!;
    neck.value = "48";
    neck.dispatchEvent(new Event("input"));
    expect(root.querySelector("#canvas-host")!.textContent).toContain("Neck 48 (circ)");
  });

  it("maps Woven lower measurements to both Body figures and their side seams", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-woven-shirt")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#body-front-back")!.dispatchEvent(new Event("click"));
    for (const field of ["waist", "hip", "hipDepth"]) {
      expect(root.querySelectorAll(`#canvas-host [data-dim="${field}"]`)).toHaveLength(2);
      expect(root.querySelectorAll(`#canvas-host [data-edge="${field}"]`)).toHaveLength(2);
      const row = root.querySelector<HTMLElement>(`[data-dim-row="${field}"]`)!;
      row.dispatchEvent(new Event("mouseenter"));
      expect([...root.querySelectorAll<SVGGElement>(`#canvas-host [data-dim="${field}"]`)]
        .every((g) => g.style.opacity === "1")).toBe(true);
      expect([...root.querySelectorAll<SVGGElement>('#canvas-host [data-edge="figure"]')]
        .every((g) => g.style.opacity === "0.15")).toBe(true);
      row.dispatchEvent(new Event("mouseleave"));
    }
  });

  it("runs the woven shirt through every user-facing view at the component exit", () => {
    localStorage.clear();
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-woven-shirt")!.dispatchEvent(new Event("click"));

    root.querySelector<HTMLButtonElement>("#view-pattern")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host")!.textContent).toContain("WOVEN FRONT");

    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(2);
    root.querySelector<HTMLButtonElement>("#body-side")!.dispatchEvent(new Event("click"));
    expect(root.querySelector('#canvas-host svg[data-croquis-view="side"]')).not.toBeNull();
    root.querySelector<HTMLButtonElement>("#body-front-back")!.dispatchEvent(new Event("click"));

    for (const view of ["nest", "spec", "fabric", "check", "edit"] as const) {
      root.querySelector<HTMLButtonElement>(`#view-${view}`)!.dispatchEvent(new Event("click"));
      expect(root.querySelector("#canvas-host")!.innerHTML.length).toBeGreaterThan(0);
    }
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
  });

  it("spotlights the hovered measurement's dimension and fades the rest", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    const chestRow = root.querySelector<HTMLElement>('[data-dim-row="chest"]')!;
    chestRow.dispatchEvent(new Event("mouseenter"));
    const groups = [...root.querySelectorAll<SVGGElement>("#canvas-host [data-dim]")];
    const chest = groups.find((g) => g.dataset.dim === "chest")!;
    const other = groups.find((g) => g.dataset.dim === "length")!;
    expect(chest.style.opacity).toBe("1");
    expect(other.style.opacity).toBe("0.15");
    // leaving restores everything
    chestRow.dispatchEvent(new Event("mouseleave"));
    expect(groups.every((g) => g.style.opacity === "1")).toBe(true);
  });

  it("keeps the spotlight after a slider change redraws the body", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLElement>('[data-dim-row="chest"]')!.dispatchEvent(new Event("mouseenter"));
    // change chest -> draw() re-renders the body SVG; the spotlight must survive
    const input = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    input.value = "104";
    input.dispatchEvent(new Event("input"));
    const groups = [...root.querySelectorAll<SVGGElement>("#canvas-host [data-dim]")];
    expect(groups.find((g) => g.dataset.dim === "chest")!.style.opacity).toBe("1");
    expect(groups.find((g) => g.dataset.dim === "length")!.style.opacity).toBe("0.15");
  });

  it("lifts the outline edges the measurement shapes, and dims the silhouette", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    const chestRow = root.querySelector<HTMLElement>('[data-dim-row="chest"]')!;
    chestRow.dispatchEvent(new Event("mouseenter"));
    const edgeOf = (name: string): SVGGElement =>
      root.querySelector<SVGGElement>(`#canvas-host [data-edge="${name}"]`)!;
    expect(edgeOf("chest").style.opacity).toBe("1");   // the edges chest moves
    expect(edgeOf("length").style.opacity).toBe("0.15"); // edges it doesn't
    expect(edgeOf("figure").style.opacity).toBe("0.15"); // the body behind them
    // and the dimension line still lifts alongside its edges
    expect(root.querySelector<SVGGElement>('#canvas-host [data-dim="chest"]')!.style.opacity).toBe("1");
  });

  it("restores the silhouette and every edge on mouse leave", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    const row = root.querySelector<HTMLElement>('[data-dim-row="length"]')!;
    row.dispatchEvent(new Event("mouseenter"));
    row.dispatchEvent(new Event("mouseleave"));
    const all = [...root.querySelectorAll<SVGGElement>("#canvas-host [data-edge]")];
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((g) => g.style.opacity === "1")).toBe(true);
  });

  it("spotlights the outline from keyboard focus, not just hover", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    const row = root.querySelector<HTMLElement>('[data-dim-row="bicep"]')!;
    row.dispatchEvent(new Event("focusin"));
    expect(root.querySelector<SVGGElement>('#canvas-host [data-edge="bicep"]')!.style.opacity).toBe("1");
    expect(root.querySelector<SVGGElement>('#canvas-host [data-edge="figure"]')!.style.opacity).toBe("0.15");
    row.dispatchEvent(new Event("focusout"));
    expect(root.querySelector<SVGGElement>('#canvas-host [data-edge="figure"]')!.style.opacity).toBe("1");
  });

  it("keeps the outline spotlight after a slider change redraws the body", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLElement>('[data-dim-row="chest"]')!.dispatchEvent(new Event("mouseenter"));
    const input = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    input.value = "104";
    input.dispatchEvent(new Event("input"));
    expect(root.querySelector<SVGGElement>('#canvas-host [data-edge="chest"]')!.style.opacity).toBe("1");
    expect(root.querySelector<SVGGElement>('#canvas-host [data-edge="figure"]')!.style.opacity).toBe("0.15");
  });

  it("keeps keyboard focus spotlighted after the pointer leaves the row", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    const row = root.querySelector<HTMLElement>('[data-dim-row="chest"]')!;
    row.dispatchEvent(new Event("mouseenter"));
    row.dispatchEvent(new Event("focusin"));
    row.dispatchEvent(new Event("mouseleave"));
    expect(root.querySelector<SVGGElement>('#canvas-host [data-edge="chest"]')!.style.opacity).toBe("1");
    expect(root.querySelector<SVGGElement>('#canvas-host [data-edge="figure"]')!.style.opacity).toBe("0.15");
    row.dispatchEvent(new Event("focusout"));
    expect(root.querySelector<SVGGElement>('#canvas-host [data-edge="figure"]')!.style.opacity).toBe("1");
  });
});

describe("measurement-plausibility surfacing (Slice 32)", () => {
  const setChest = (root: HTMLElement, v: string): void => {
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = v;
    chest.dispatchEvent(new Event("input"));
  };

  it("leaves fields un-outlined and the verdict clean for a sane body", () => {
    const root = mount();
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    expect(chest.style.outline === "" || chest.style.outline === "none").toBe(true);
    expect(root.querySelector("#guidance-host")!.innerHTML).toContain("Digital checks pass");
  });

  it("amber-outlines an implausible field and clears it when fixed", () => {
    const root = mount();
    setChest(root, "150"); // > 140 ceiling, but under the input's 160 max (no clamp)
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    expect(chest.style.outline).toContain("solid");
    // a field that is still fine does not get outlined
    const length = root.querySelector<HTMLInputElement>('input[data-field="length"]')!;
    expect(length.style.outline === "" || length.style.outline === "none").toBe(true);
    // fix it → outline clears
    setChest(root, "100");
    expect(chest.style.outline === "" || chest.style.outline === "none").toBe(true);
  });

  it("switches the guidance verdict to a review count on an implausible value", () => {
    const root = mount();
    setChest(root, "150");
    expect(root.querySelector("#guidance-host")!.innerHTML).toContain("to review");
    expect(root.querySelector("#guidance-host")!.innerHTML).not.toContain("Digital checks pass");
  });

  it("withholds the green Ready banner in the check view while implausible", () => {
    const root = mount();
    setChest(root, "150");
    root.querySelector<HTMLButtonElement>("#view-check")!.dispatchEvent(new Event("click"));
    const html = root.querySelector("#canvas-host")!.innerHTML;
    expect(html).not.toContain("✓ Digital checks pass");
    expect(html).toContain("Review the flagged inputs and design guidance");
  });

  it("stops the style panel reading green while implausible", () => {
    const root = mount();
    setChest(root, "150");
    expect(root.querySelector("#style-host")!.innerHTML).not.toContain("✓ You're making");
  });
});

// ── The guided journey (F2) ───────────────────────────────────────────────────

describe("guided journey", () => {
  beforeEach(() => localStorage.clear());

  it("maps recipe input keys to guided-capture field IDs and preserves unknown keys", () => {
    expect(guidedCaptureFieldId("tee", "chest")).toBe("body.chest-girth");
    expect(guidedCaptureFieldId("tee", "future-field")).toBe("future-field");
  });

  const jclick = (root: HTMLElement, id: string): void => {
    root.querySelector<HTMLElement>(`#${id}`)!
      .dispatchEvent(new Event("click", { bubbles: true }));
  };
  const setChest = (root: HTMLElement, v: string): void => {
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = v;
    chest.dispatchEvent(new Event("input"));
  };
  const hidden = (root: HTMLElement, sel: string): boolean =>
    root.querySelector<HTMLElement>(sel)!.style.display === "none";
  const walkToOutput = (root: HTMLElement): void => reachExportStage(root);
  const mockDownloads = (): void => {
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();
  };

  it("invalidates reviewed Export readiness when a design input changes", () => {
    const root = mount();
    walkToOutput(root);

    const output = root.querySelector<HTMLButtonElement>("#journey-step-output")!;
    expect(output.disabled).toBe(false);
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("output");

    setChest(root, "101");

    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("refine");
    expect(root.querySelector<HTMLButtonElement>("#journey-step-output")!.disabled).toBe(true);
  });

  it("keeps the current tour DOM intact when the local foundation override is off", () => {
    const root = mount({ uiqFoundationEnabled: false });
    const panel = root.querySelector<HTMLElement>("#tutorial-panel");
    expect(panel?.classList.contains("uiq-foundation-panel")).toBe(false);
    expect(panel?.querySelector(".uiq-foundation-panel-title")).toBeNull();
    expect(root.querySelector("#tutorial-title")?.textContent).toBe("Welcome");
    expect(root.querySelector("#welcome-start")?.textContent).toBe("Start the tour");
    expect(root.querySelector("#welcome-skip")).not.toBeNull();
    root.remove();
  });

  it("mounts UIQ guidance inside Design readiness without replacing stage navigation", () => {
    const root = mount();
    const readiness = root.querySelector<HTMLDetailsElement>("#readiness-details")!;
    readiness.open = true;

    expect(root.querySelector("#readiness-host .uiq-guidance")).not.toBeNull();
    expect(root.querySelector("#readiness-host .journey-checklist")).toBeNull();
    expect(root.querySelector(".uiq-guidance-fit-value")?.textContent).toBe("No fit preference supplied");
    expect(root.querySelector("#journey-step-fit")).not.toBeNull();
    expect(root.querySelector("#journey-next")).not.toBeNull();

    clickId(root, "journey-step-fit");
    clickId(root, "journey-next");
    expect(root.querySelector(".uiq-guidance-fit-value")?.textContent).not.toBe("No fit preference supplied");
    expect(root.querySelector<HTMLElement>('.uiq-guidance-stage[data-step="refine"] .uiq-guidance-badge--current')?.hidden)
      .toBe(false);
    root.remove();
  });

  it("labels guidance actions by the field for passing notes", () => {
    const root = mount();
    walkToOutput(root);
    const easeNote = [...root.querySelectorAll<HTMLElement>(".uiq-guidance-note")]
      .find((note) => note.textContent?.includes("Draft allowance estimate:"))!;
    expect(easeNote.dataset.level).toBe("info");
    expect(easeNote.querySelector<HTMLButtonElement>(".uiq-guidance-note-action")?.textContent).toBe("Review Ease");
    root.remove();
  });

  it("retains the exact legacy readiness checklist when UIQ guidance is disabled", () => {
    const root = mount({ uiqGuidanceEnabled: false });
    expect(root.querySelector("#readiness-host .uiq-guidance")).toBeNull();
    expect(root.querySelector("#readiness-host .journey-checklist")?.textContent)
      .toContain("Garment chosen");
    expect(root.querySelector("#journey-step-fit")).not.toBeNull();
    expect(root.querySelector("#journey-next")).not.toBeNull();
    root.remove();
  });

  it("mounts the UIQ-04 material panel as a collapsed, read-only view of existing state", () => {
    const root = mount();
    document.body.append(root);
    const disclosure = root.querySelector<HTMLDetailsElement>("#material-clarity-details")!;
    expect(disclosure.hidden).toBe(true);
    clickId(root, "journey-step-fit");
    expect(disclosure.hidden).toBe(false);
    const panel = root.querySelector<HTMLElement>("#material-clarity-host .uiq-material")!;
    const selectedFabric = root.querySelector<HTMLSelectElement>("#stretch-select")!.value;
    const currentColor = root.querySelector<HTMLInputElement>("#appearance-hex")!.value;
    const currentShine = root.querySelector<HTMLInputElement>("#appearance-shine")!.value;
    const selectedPreset = STRETCH_FABRICS.find((candidate) => candidate.name === selectedFabric)!;

    expect(disclosure.open).toBe(false);
    disclosure.open = true;
    expect(panel.textContent).toContain(`Design revision`);
    expect(panel.textContent).toContain(`${selectedPreset.name} (${selectedPreset.family}) — Known preset.`);
    expect(panel.querySelector(".uiq-material-compatibility-label")?.textContent).toBe("Unknown");
    expect(panel.querySelector(".uiq-material-compatibility-detail")?.textContent)
      .toBe("The app has no separate fabric/material compatibility assessment.");
    const existingEaseNote = root.querySelector<HTMLElement>(
      '#guidance-host [data-guidance-field="ease"] > span:nth-child(2)',
    )?.textContent;
    expect(panel.querySelector(".uiq-material-ease-guidance")?.textContent).toBe(existingEaseNote);

    const reviewFabric = panel.querySelector<HTMLButtonElement>(".uiq-material-review-fabric")!;
    reviewFabric.click();
    expect(document.activeElement).toBe(root.querySelector<HTMLButtonElement>("#stretch-host [data-material-option]"));

    const reviewAppearance = panel.querySelector<HTMLButtonElement>(".uiq-material-review-appearance")!;
    reviewAppearance.click();
    expect(root.querySelector<HTMLElement>("#appearance-editor")!.hidden).toBe(false);
    expect(document.activeElement).toBe(root.querySelector<HTMLInputElement>("#appearance-hex"));
    reviewAppearance.focus();
    reviewAppearance.click();
    expect(root.querySelector<HTMLElement>("#appearance-editor")!.hidden).toBe(false);
    expect(document.activeElement).toBe(root.querySelector<HTMLInputElement>("#appearance-hex"));

    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe(selectedFabric);
    expect(root.querySelector<HTMLInputElement>("#appearance-hex")!.value).toBe(currentColor);
    expect(root.querySelector<HTMLInputElement>("#appearance-shine")!.value).toBe(currentShine);
    root.remove();
  });

  it("keeps the exact legacy material and appearance shell when UIQ material is disabled", () => {
    const root = mount({ uiqMaterialEnabled: false });
    expect(root.querySelector("#material-clarity-details")).toBeNull();
    expect(root.querySelector("#stretch-host [data-material-option]")).not.toBeNull();
    expect(root.querySelector("#swatch-host #appearance-toggle")).not.toBeNull();
    expect(root.querySelector("#stretch-select")).not.toBeNull();
    expect(root.querySelector("#appearance-editor")).not.toBeNull();
    root.remove();
  });

  it("updates the same UIQ material panel when existing material or appearance state changes", () => {
    const root = mount();
    clickId(root, "journey-step-fit");
    const panel = root.querySelector<HTMLElement>("#material-clarity-host .uiq-material")!;
    const reviewButton = panel.querySelector<HTMLButtonElement>(".uiq-material-review-fabric")!;
    const before = root.querySelector<HTMLSelectElement>("#stretch-select")!.value;
    const nextCard = [...root.querySelectorAll<HTMLButtonElement>("#stretch-host [data-material-option]")]
      .find((button) => button.dataset.materialOption !== before)!;
    nextCard.click();

    expect(root.querySelector("#material-clarity-host .uiq-material")).toBe(panel);
    expect(panel.querySelector<HTMLButtonElement>(".uiq-material-review-fabric")).toBe(reviewButton);
    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe(nextCard.dataset.materialOption);
    expect(panel.textContent).toContain(`${nextCard.dataset.materialOption} (`);
    expect(panel.textContent).toContain("Design revision");
    root.remove();
  });

  it("routes UIQ blocker review through existing correction focus without changing the input", () => {
    const root = mount();
    document.body.append(root);
    clickId(root, "journey-step-measure");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "0";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, "journey-step-refine");
    root.querySelector<HTMLDetailsElement>("#readiness-details")!.open = true;

    expect(root.querySelector(".uiq-guidance-blocker-message")?.textContent).toBeTruthy();
    expect(root.querySelector(".uiq-guidance-correction")).not.toBeNull();
    const blockerMessage = root.querySelector(".uiq-guidance-blocker-message")!.textContent!;
    expect([...root.querySelectorAll(".uiq-guidance-note-text")]
      .filter((note) => note.textContent === blockerMessage)).toHaveLength(0);
    clickId(root, "journey-step-measure");
    clickId(root, "journey-step-refine");
    const review = root.querySelector<HTMLButtonElement>(".uiq-guidance-correction")!;
    review.click();

    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(document.activeElement).toBe(chest);
    expect(chest.value).toBe("0");
    root.remove();
  });

  it("routes recipe-field guidance into guided capture and tolerates a stale capture target", () => {
    const root = mount();
    document.body.append(root);
    clickId(root, "journey-next");
    const editorChest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    editorChest.value = "0";
    editorChest.dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, "journey-guided");
    clickId(root, "journey-step-refine");
    root.querySelector<HTMLDetailsElement>("#readiness-details")!.open = true;

    const findChestAction = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>(".uiq-guidance-correction")!;
    expect(findChestAction()?.closest(".uiq-guidance")?.textContent).toContain("Chest: enter 60–160.");
    findChestAction().click();
    const captureChest = root.querySelector<HTMLInputElement>(
      '[data-action="capture-edit-raw"][data-field-id="body.chest-girth"]',
    )!;
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(document.activeElement).toBe(captureChest);

    clickId(root, "journey-step-refine");
    root.querySelector<HTMLDetailsElement>("#readiness-details")!.open = true;
    const correction = findChestAction();
    const originalQueryAll = root.querySelectorAll.bind(root);
    const queryAllSpy = vi.spyOn(root, "querySelectorAll").mockImplementation((selector: string) => {
      if (selector === 'input[data-action="capture-edit-raw"]') return [] as unknown as NodeListOf<Element>;
      return originalQueryAll(selector);
    });
    expect(() => correction.click()).not.toThrow();
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(queryAllSpy).toHaveBeenCalledWith('input[data-action="capture-edit-raw"]');
    queryAllSpy.mockRestore();
    root.remove();
  });

  it("routes a blocker without a field to its existing stage", () => {
    const root = mount();
    clickId(root, "journey-step-refine");
    const correction = root.querySelector<HTMLButtonElement>(".uiq-guidance-correction")!;
    expect(correction).toBeTruthy();
    correction.click();
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("fit");
    root.remove();
  });

  it("opens the first run on the approved non-modal Welcome without hiding Garment", () => {
    const root = mount();
    expect(root.querySelector("#tutorial-panel")?.textContent).toContain("fits your design intent");
    expect(root.querySelector("#tutorial-panel")?.getAttribute("role")).toBe("region");
    expect(root.querySelector("#tutorial-panel")?.classList.contains("uiq-foundation-panel")).toBe(true);
    expect(root.querySelector("#tutorial-title")?.textContent).toBe("Welcome");
    expect(root.querySelector("#welcome-start")?.textContent).toBe("Start the tour");
    expect(root.querySelector("#tutorial-host")).not.toBeNull();
    expect(root.querySelector<HTMLButtonElement>("#journey-next")!.hidden).toBe(true);
    expect(hidden(root, "#garment-toggle-host")).toBe(false);
    expect(hidden(root, "#controls-panel")).toBe(true);
    expect(hidden(root, "#export-host")).toBe(true);
    expect(hidden(root, "#view-toggle-host")).toBe(false);
    expect(root.querySelector<HTMLElement>("#advanced-views")!.hidden).toBe(true);
    expect(hidden(root, "#style-host")).toBe(true);
  });

  it("integrates the branded visual into only the existing first-run welcome", () => {
    const root = mount();
    const welcome = root.querySelector<HTMLElement>(".uiq-entry");
    expect(welcome).not.toBeNull();
    expect(welcome?.querySelector(".uiq-entry__wordmark")?.tagName).toBe("H2");
    expect(root.querySelectorAll("#infini-shell h1")).toHaveLength(1);
    expect(welcome?.querySelector("#tutorial-title")?.textContent).toBe("Welcome");
    expect(welcome?.querySelector("#tutorial-panel")?.textContent)
      .toContain("Nothing has been sewn or fit-tested");
    expect(welcome?.querySelector<HTMLButtonElement>("#welcome-start")?.textContent)
      .toBe("Start the tour");
    expect(welcome?.querySelector<HTMLButtonElement>("#welcome-skip")?.textContent)
      .toBe("Skip for now");

    jclick(root, "welcome-start");
    expect(root.querySelector(".uiq-entry")).toBeNull();
    expect(root.querySelector("#tutorial-title")?.textContent).toContain("Choose what to design");
    root.remove();
  });

  it("retains the exact legacy tutorial welcome when UIQ welcome is disabled", () => {
    const root = mount({ uiqWelcomeEnabled: false });
    const expectedHost = document.createElement("div");
    expectedHost.innerHTML = tutorialMarkup(loadJourney().tutorial, false);
    applyTutorialFoundation(expectedHost, true);
    expect(root.querySelector(".uiq-entry")).toBeNull();
    expect(root.querySelector<HTMLElement>("#tutorial-host")?.innerHTML)
      .toBe(expectedHost.innerHTML);
    expect(root.querySelector("#welcome-start")?.textContent).toBe("Start the tour");
    expect(root.querySelector("#welcome-skip")?.textContent).toBe("Skip for now");
    root.remove();
  });

  it("ignores a resize after the inspection content host is detached", () => {
    const root = mount();
    root.querySelector("#garment-host")?.remove();
    root.querySelector("#analysis-host")?.remove();
    expect(() => window.dispatchEvent(new Event("resize"))).not.toThrow();
  });

  it("ignores global shortcuts from an app mount that has been replaced", () => {
    const replacedRoot = mount();
    const chest = replacedRoot.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "101";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    chest.value = "102";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    expect(replacedRoot.querySelector<HTMLButtonElement>("#undo-pattern")!.disabled).toBe(false);
    mount();
    const shortcut = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, cancelable: true });
    invokeTrackedWindowListener("keydown", shortcut);
    expect(shortcut.defaultPrevented).toBe(false);
    expect(chest.value).toBe("102");
    expect(() => window.dispatchEvent(shortcut)).not.toThrow();
    expect(shortcut.defaultPrevented).toBe(false);
  });

  it("does not let a replaced app mount block before-unload", () => {
    const replacedRoot = mount();
    const chest = replacedRoot.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "120";
    chest.dispatchEvent(new Event("input", { bubbles: true }));
    mount();
    const staleBeforeUnload = new Event("beforeunload", { cancelable: true });
    invokeTrackedWindowListener("beforeunload", staleBeforeUnload);
    expect(staleBeforeUnload.defaultPrevented).toBe(false);
    const beforeUnload = new Event("beforeunload", { cancelable: true });
    expect(() => window.dispatchEvent(beforeUnload)).not.toThrow();
    expect(beforeUnload.defaultPrevented).toBe(false);
  });

  it("starts on Garment, then advances to Measure without choosing a garment", () => {
    const root = mount();
    jclick(root, "welcome-start");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("start");
    expect(root.querySelector("#tutorial-title")!.textContent).toContain("Choose what to design");
    expect(root.querySelector("#garment-toggle-host")!.classList.contains("tutorial-target")).toBe(true);
    expect(hidden(root, "#controls-panel")).toBe(true);
    expect(root.querySelector<HTMLButtonElement>("#garment-tee")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLHeadingElement>("#tutorial-title")!.getAttribute("tabindex")).toBe("-1");
    expect(root.querySelector("#tutorial-announcement")!.textContent).toBe("Step 1 of 5");
    expect(root.querySelector<HTMLButtonElement>("#journey-next")!.textContent).toBe("Continue to Measure");
    jclick(root, "journey-next");
    expect(hidden(root, "#controls-panel")).toBe(false);
    expect(root.querySelector("#canvas-host")!.innerHTML).toContain("(circ)");
    expect(hidden(root, "#view-body")).toBe(false);
    expect(root.querySelector<HTMLElement>("#advanced-views")!.hidden).toBe(false);
    expect(hidden(root, "#export-host")).toBe(true);
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
  });

  it("keeps the guided tour on Measure until required capture fields are ready", () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    jclick(root, "welcome-start");
    jclick(root, "journey-next");
    clickId(root, "journey-guided");

    const firstField = getCaptureFieldDefinitions("tee")[0]!;
    const next = root.querySelector<HTMLButtonElement>("#journey-next")!;
    const blocker = root.querySelector<HTMLElement>("#journey-blocker")!;
    const correction = root.querySelector<HTMLButtonElement>("#journey-correction")!;
    const firstInput = root.querySelector<HTMLInputElement>(
      `[data-action="capture-edit-raw"][data-field-id="${firstField.id}"]`,
    )!;
    expect(loadJourney().tutorial.status).toBe("in_progress");
    expect(blocker.textContent).toBe(`${firstField.label} needs an explicit value or a selected digital preset.`);
    expect(next.disabled).toBe(true);
    expect(correction.textContent).toBe("Review first incomplete field");
    expect(root.querySelector("#project-persistence-state")?.textContent).not.toContain("needs an explicit value");
    expect(root.querySelector("#persist-status")?.textContent).toBe("");
    correction.click();
    expect(document.activeElement).toBe(firstInput);

    for (const definition of getCaptureFieldDefinitions("tee")) {
      const preset = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')]
        .find((button) => button.dataset.fieldId === definition.id)!;
      preset.click();
    }
    expect(root.querySelector("#journey-blocker")).toBeNull();
    expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(false);
    jclick(root, "journey-next");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("fit");
    root.remove();
  });

  it("suppresses the undecided Welcome when someone navigates directly to another stage", () => {
    const root = mount();
    jclick(root, "journey-step-measure");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector("#tutorial-title")!.textContent).toBe("Need a quick guide?");
    expect(root.querySelector("#tutorial-replay")!.textContent).toBe("Take the tour");
    expect(loadJourney().tutorial).toEqual({ status: "suppressed", step: "measure" });
  });

  it("opens an older saved workspace at Measure without auto-opening the tour", () => {
    const original = mount();
    clickId(original, "save-pattern");
    localStorage.removeItem("patternworks_journey_v1");

    const restored = mount();
    expect(restored.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(restored.querySelector("#tutorial-replay")?.textContent).toBe("Take the tour");
    expect(restored.querySelector("#tutorial-title")?.textContent).toBe("Need a quick guide?");
  });

  it("restores the active tour step and target after a reload", () => {
    const root = mount();
    jclick(root, "welcome-start");
    jclick(root, "journey-next");
    expect(JSON.parse(localStorage.getItem("patternworks_journey_v1")!).tutorial).toEqual({
      status: "in_progress", step: "measure",
    });
    const reloaded = mount();
    expect(reloaded.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(reloaded.querySelector("#tutorial-title")!.textContent).toContain("Review measurements");
    expect(reloaded.querySelector("#controls-panel")!.classList.contains("tutorial-target")).toBe(true);
  });

  it("keeps the workspace usable and warns when tutorial persistence fails", () => {
    const root = mount();
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("storage unavailable");
    });
    jclick(root, "welcome-start");
    expect(root.querySelector(".tutorial-storage-notice")?.textContent)
      .toContain("progress may not survive a reload");
    expect(root.querySelector(".tutorial-storage-notice .uiq-foundation-status-label")?.textContent)
      .toBe("Warning");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("start");
    expect(root.querySelector("#tutorial-title")!.textContent).toContain("Choose what to design");
  });

  it("reaches Export through the reviewed stage path, with exports finally revealed", () => {
    const root = mount();
    walkToOutput(root);
    expect(hidden(root, "#export-host")).toBe(false);
    expect(hidden(root, "#view-nest")).toBe(false);
    expect(hidden(root, "#view-spec")).toBe(false);
    // standard measurements: plausible + on-target + checks pass, not yet exported
    expect(root.querySelector("#readiness-host")!.innerHTML).toContain("4 of 5");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("output");
  });

  it("does not claim a browser download was written", () => {
    mockDownloads();
    const root = mount();
    walkToOutput(root);
    jclick(root, "export-svg");
    const journeyHtml = (): string => root.querySelector("#readiness-host")!.innerHTML;
    expect(root.querySelector("#journey-celebration")).toBeNull();
    expect(journeyHtml()).toContain("4 of 5");
    expect(journeyHtml()).not.toContain("✓Files exported");
    expect(root.querySelector("#persist-status")!.textContent).toContain("Download started");
  });

  it("never celebrates green while a measurement is implausible", () => {
    mockDownloads();
    const root = mount();
    walkToOutput(root);
    setChest(root, "160");
    jclick(root, "export-svg");
    expect(root.querySelector("#journey-celebration")).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("skips without changing the current stage or design and retains replay", () => {
    const root = mount();
    const before = root.querySelector<HTMLButtonElement>("#garment-tee")!.getAttribute("aria-pressed");
    jclick(root, "welcome-skip");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("start");
    expect(root.querySelector("#tutorial-replay")!.textContent).toBe("Take the tour");
    expect(hidden(root, "#controls-panel")).toBe(true);
    expect(hidden(root, "#export-host")).toBe(true);
    expect(root.querySelector<HTMLButtonElement>("#garment-tee")!.getAttribute("aria-pressed")).toBe(before);
    expect(JSON.parse(localStorage.getItem("patternworks_journey_v1")!).tutorial.status).toBe("skipped");
    expect(root.querySelector("#journey-host")!.textContent).not.toContain("Tour complete");
    expect(root.querySelector("#readiness-host")!.textContent).not.toContain("5 of 5");
    expect(root.querySelector(".uiq-entry")).toBeNull();
    clickId(root, "save-pattern");
    clickId(root, "tutorial-replay");
    expect(root.querySelector("#tutorial-title")!.textContent).toBe("Welcome");
    expect(root.querySelector(".uiq-entry")).not.toBeNull();
    expect(JSON.parse(localStorage.getItem("patternworks_journey_v1")!).tutorial).toEqual({
      status: "in_progress", step: "welcome",
    });
    expect(loadJourney(true).tutorial).toEqual({ status: "in_progress", step: "welcome" });
    const reloaded = mount();
    expect(loadJourney(true).tutorial).toEqual({ status: "in_progress", step: "welcome" });
    expect(reloaded.querySelector("#tutorial-title")!.textContent).toBe("Welcome");
    expect(reloaded.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("start");
  });

  it("lets the active tour explain later stages while preserving invalid measurements and the Export gate", () => {
    const root = mount();
    jclick(root, "welcome-start");
    jclick(root, "journey-next"); // Measure
    setChest(root, "160");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    expect(chest.value).toBe("160");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("Chest");
    jclick(root, "journey-next"); // invalid values stay visible; Style is still explained
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("fit");
    expect(root.querySelector("#tutorial-title")!.textContent).toContain("Shape the design");
    expect(chest.value).toBe("160");
    jclick(root, "journey-next"); // Check is visible, Export remains gated
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("refine");
    expect(root.querySelector("#canvas-inspection")!.getAttribute("data-inspection-view")).toBe("check");
    expect(root.querySelector<HTMLDetailsElement>("#guidance-details")!.open).toBe(true);
    expect(root.querySelector<HTMLDetailsElement>("#readiness-details")!.open).toBe(true);
    expect(hidden(root, "#export-host")).toBe(true);
    expect(root.querySelector<HTMLButtonElement>("#journey-next")).toBeNull();
    expect(root.querySelector<HTMLButtonElement>("#journey-correction")!.textContent).toBe("Review the first flagged item");
    expect(root.querySelector("#controls-panel input[data-field='chest']")!.getAttribute("value")).not.toBe("160");
    expect(chest.value).toBe("160");
    jclick(root, "journey-correction");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector("#tutorial-title")!.textContent).toContain("Review measurements");
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("160");
  });

  it("moves focus to the Check correction when a newly flagged value removes Next", () => {
    const root = mount();
    document.body.append(root);
    jclick(root, "welcome-start");
    jclick(root, "journey-next"); // Measure
    jclick(root, "journey-next"); // Style
    jclick(root, "journey-next"); // Check
    const next = root.querySelector<HTMLButtonElement>("#journey-next")!;
    next.focus();
    expect(document.activeElement).toBe(next);

    setChest(root, "160");
    const correction = root.querySelector<HTMLButtonElement>("#journey-correction")!;
    expect(root.querySelector("#journey-next")).toBeNull();
    expect(document.activeElement).toBe(correction);
  });

  it("finishes without exporting and keeps a replay action", () => {
    mockDownloads();
    const root = mount();
    walkToOutput(root);
    jclick(root, "tutorial-finish");
    expect(JSON.parse(localStorage.getItem("patternworks_journey_v1")!).tutorial).toEqual({
      status: "completed", step: "export",
    });
    expect(root.querySelector("#tutorial-replay")!.textContent).toBe("Take the tour");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("output");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it("returns the inspector to the new stage context when navigation changes stage", () => {
    const root = mount();
    clickId(root, "welcome-skip");
    root.querySelector<HTMLElement>("#studio-inspector")!.scrollTop = 480;
    clickId(root, "journey-step-fit");
    expect(root.querySelector<HTMLElement>("#studio-inspector")!.scrollTop).toBe(0);
    expect(root.querySelector(".fit-intent-cards")).not.toBeNull();
  });

  it("resumes a persisted journey where it left off", () => {
    localStorage.setItem("patternworks_journey_v1",
      JSON.stringify({ v: 1, step: "refine", exported: false }));
    const root = mount();
    expect(root.querySelector("#tutorial-panel")).not.toBeNull();
    expect(root.querySelector("#tutorial-replay")?.textContent).toBe("Take the tour");
    expect(root.querySelector("#tutorial-title")?.textContent).toBe("Need a quick guide?");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("refine");
    expect(root.querySelector("#canvas-inspection")!.getAttribute("data-inspection-view")).toBe("check");
    expect(hidden(root, "#export-host")).toBe(true);
  });

  it("steps back with the Back button", () => {
    const root = mount();
    jclick(root, "welcome-start"); // → Garment
    jclick(root, "journey-next"); // → Measure
    jclick(root, "journey-next"); // → Style
    expect(hidden(root, "#style-host")).toBe(false);
    jclick(root, "journey-back"); // → Measure again
    expect(hidden(root, "#style-host")).toBe(true);
    expect(hidden(root, "#controls-panel")).toBe(false);
  });

  it("lets the first four stage chips revisit their stage and preferred view", () => {
    const root = mount();
    jclick(root, "welcome-skip");
    jclick(root, "journey-step-start");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("start");
    expect(root.querySelector("#canvas-inspection")!.getAttribute("data-inspection-view")).toBe("pattern");
    jclick(root, "journey-step-measure");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(root.querySelector("#canvas-inspection")!.getAttribute("data-inspection-view")).toBe("body");
    jclick(root, "journey-step-fit");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("fit");
    expect(root.querySelector("#canvas-inspection")!.getAttribute("data-inspection-view")).toBe("body");
    jclick(root, "journey-step-refine");
    expect(root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("refine");
    expect(root.querySelector("#canvas-inspection")!.getAttribute("data-inspection-view")).toBe("check");
    expect(root.querySelector<HTMLButtonElement>("#journey-step-output")!.disabled).toBe(true);
  });

  it("keeps the legacy Done state from bypassing the reviewed journey", () => {
    const root = mount();
    jclick(root, "welcome-skip");
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    localStorage.setItem("patternworks_journey_v1",
      JSON.stringify({ v: 1, step: "done", exported: true }));
    const restored = mount();
    expect(restored.querySelector<HTMLElement>("#infini-shell")!.dataset.stage).toBe("measure");
    expect(restored.querySelector("#canvas-inspection")!.getAttribute("data-inspection-view")).toBe("body");
    expect(restored.querySelector<HTMLButtonElement>("#journey-step-output")!.disabled).toBe(true);
    expect(restored.querySelector("#readiness-host")!.textContent).not.toContain("5 of 5");
  });

  it("keeps the Slice-30 hover spotlight alive inside the journey", () => {
    const root = mount();
    jclick(root, "welcome-start");
    jclick(root, "journey-next"); // Measure renders the body view
    root.querySelector<HTMLElement>('[data-dim-row="chest"]')!
      .dispatchEvent(new Event("mouseenter"));
    const groups = [...root.querySelectorAll<SVGGElement>("#canvas-host [data-edge]")];
    expect(groups.find((g) => g.dataset.edge === "chest")!.style.opacity).toBe("1");
    expect(groups.find((g) => g.dataset.edge === "figure")!.style.opacity).toBe("0.15");
  });
});

describe("switching to the skirt (Slice 38)", () => {
  it("swaps the measurement controls to the skirt's fields", () => {
    const root = mount();
    // tee shows chest + sleeve, not waist
    expect(root.querySelector('input[data-field="chest"]')).not.toBeNull();
    expect(root.querySelector('input[data-field="waist"]')).toBeNull();

    root.querySelector<HTMLButtonElement>("#garment-skirt")!.dispatchEvent(new Event("click"));

    // skirt shows waist + hip, not chest/sleeve
    expect(root.querySelector('input[data-field="waist"]')).not.toBeNull();
    expect(root.querySelector('input[data-field="hip"]')).not.toBeNull();
    expect(root.querySelector('input[data-field="chest"]')).toBeNull();
    expect(root.querySelector('input[data-field="sleeveLength"]')).toBeNull();
  });

  it("keeps the re-rendered skirt inputs live (listeners re-wired)", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-skirt")!.dispatchEvent(new Event("click"));
    const before = root.querySelector("#canvas-host")!.innerHTML;
    const waist = root.querySelector<HTMLInputElement>('input[data-field="waist"]')!;
    waist.value = "78";
    waist.dispatchEvent(new Event("input"));
    expect(root.querySelector("#canvas-host")!.innerHTML).not.toBe(before); // redrew
  });

  it("draws the skirt in both the assembled view and the body view (Slice 40)", () => {
    const root = mount();
    // tee assembled view has a neckline curve (Slice 61: real necklineEdge()
    // geometry, cubic "C" commands — no longer the old placeholder "Q")
    expect(root.querySelector("#garment-host")!.innerHTML).toMatch(/C /);

    root.querySelector<HTMLButtonElement>("#garment-skirt")!.dispatchEvent(new Event("click"));

    // assembled view is now a skirt: FRONT/BACK panels, no tee neckline
    const assembled = root.querySelector("#garment-host")!.innerHTML;
    expect(assembled).toContain(">FRONT<");
    expect(assembled).not.toMatch(/C /);

    // the style panel offers the skirt's own presets (Slice 39)
    expect(root.querySelector("#style-host")!.innerHTML).toContain("skirt");

    // the body view now draws the annotated skirt figure, not a placeholder
    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    const body = root.querySelector("#canvas-host")!.innerHTML;
    expect(body).not.toContain("isn't available");
    expect(body).toContain('data-dim="waist"');
  });
});

describe("skirt styles are selectable (Slice 39)", () => {
  it("populates the target dropdown with skirt styles and switches target", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-skirt")!.dispatchEvent(new Event("click"));
    const sel = root.querySelector<HTMLSelectElement>("#style-target")!;
    const opts = [...sel.options].map((o) => o.textContent);
    expect(opts).toContain("Midi skirt");
    expect(opts.join(" ")).not.toContain("tee");
  });
});

describe("switching to the trouser recipe (Slice 100)", () => {
  beforeEach(() => localStorage.clear());

  it("routes all six export buttons through the live trouser recipe and picked size", () => {
    const created: string[] = [];
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
      created.push(this.download);
    });

    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-trouser")!.dispatchEvent(new Event("click"));
    const material = root.querySelector<HTMLSelectElement>("#stretch-select")!;
    material.value = "Cotton woven";
    material.dispatchEvent(new Event("change"));
    reachExportStage(root);
    const size = root.querySelector<HTMLSelectElement>("#export-size")!;
    size.value = "1";
    size.dispatchEvent(new Event("change"));

    for (const id of ["#export-svg", "#export-dxf", "#export-pdf", "#export-techpack", "#export-projector", "#export-a0"]) {
      expect(root.querySelector<HTMLButtonElement>(id)!.disabled).toBe(false);
      root.querySelector<HTMLButtonElement>(id)!.dispatchEvent(new Event("click"));
    }

    expect(created).toEqual([
      "trouser-L.svg",
      "trouser-L.dxf",
      "trouser-L.pdf",
      "trouser-techpack.pdf",
      "trouser-projector.svg",
      "trouser-L-A0.pdf",
    ]);
  });

  it("routes the registered lower-body recipe through controls, views, and Edit", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-trouser")!.dispatchEvent(new Event("click"));

    expect(root.querySelector('input[data-field="chest"]')).toBeNull();
    for (const field of ["waist", "hip", "hipDepth", "crotchDepth", "thigh", "knee", "inseam", "ease"]) {
      expect(root.querySelector(`input[data-field="${field}"]`)).not.toBeNull();
    }
    expect(root.querySelectorAll("input[data-option]")).toHaveLength(11);
    expect(root.querySelector('[data-finished="waist"]')).not.toBeNull();
    expect(root.querySelector('[data-finished="hip"]')).not.toBeNull();
    expect(root.querySelector('#garment-host svg[data-garment="trouser"]')).not.toBeNull();
    expect(root.querySelector("#style-host")!.textContent).toContain("straight trouser");

    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    expect(root.querySelector<HTMLElement>("#body-croquis-toggle-host")!.style.display).toBe("flex");
    expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(2);
    expect(root.querySelector('[data-dim="crotchDepth"]')).not.toBeNull();
    expect(root.querySelector('[data-edge="option-frontRiseEase"]')).not.toBeNull();

    root.querySelector<HTMLButtonElement>("#body-back")!.dispatchEvent(new Event("click"));
    expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(1);
    expect(root.querySelector('[data-edge="option-backRiseEase"]')).not.toBeNull();
    root.querySelector<HTMLButtonElement>("#body-side")!.dispatchEvent(new Event("click"));
    expect(root.querySelector('#canvas-host svg[data-croquis-view="side"]')).not.toBeNull();

    root.querySelector<HTMLButtonElement>("#view-pattern")!.dispatchEvent(new Event("click"));
    expect(root.querySelector("#canvas-host")!.textContent).toContain("TROUSER FRONT LEFT");
    root.querySelector<HTMLButtonElement>("#view-edit")!.dispatchEvent(new Event("click"));
    expect(root.querySelector('[data-editor-contract="semantic"]')).not.toBeNull();
    root.querySelector<HTMLButtonElement>("#garment-tee")!.dispatchEvent(new Event("click"));
  });

  it("keeps option and measurement changes live in the shared draft-backed previews", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-trouser")!.dispatchEvent(new Event("click"));
    const before = root.querySelector("#garment-host")!.innerHTML;
    const legOpening = root.querySelector<HTMLInputElement>('input[data-option="legOpening"]')!;
    legOpening.value = "48";
    legOpening.dispatchEvent(new Event("input"));
    expect(root.querySelector("#garment-host")!.innerHTML).not.toBe(before);

    root.querySelector<HTMLButtonElement>("#view-body")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#body-front")!.dispatchEvent(new Event("click"));
    const bodyBefore = root.querySelector("#canvas-host")!.innerHTML;
    const inseam = root.querySelector<HTMLInputElement>('input[data-field="inseam"]')!;
    inseam.value = "90";
    inseam.dispatchEvent(new Event("input"));
    expect(root.querySelector("#canvas-host")!.innerHTML).not.toBe(bodyBefore);
    expect(root.querySelector('[data-dim="inseam"]')).not.toBeNull();
  });

  it("pauses invalid trouser options, reports material incompatibility, and restores saved state", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>("#garment-trouser")!.dispatchEvent(new Event("click"));
    const angle = root.querySelector<HTMLInputElement>('input[data-option="pocketAngle"]')!;
    angle.value = "99";
    angle.dispatchEvent(new Event("input"));
    expect(angle.getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector("#canvas-host")!.textContent).toContain("Draft paused");
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);

    angle.value = "58";
    angle.dispatchEvent(new Event("input"));
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
    const material = root.querySelector<HTMLSelectElement>("#stretch-select")!;
    material.value = "Cotton jersey";
    material.dispatchEvent(new Event("change"));
    expect(root.querySelector("#guidance-host")!.textContent).toContain("stable woven material");
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);

    material.value = "Cotton woven";
    material.dispatchEvent(new Event("change"));
    const drop = root.querySelector<HTMLInputElement>('input[data-option="pocketDrop"]')!;
    drop.value = "5";
    drop.dispatchEvent(new Event("input"));
    root.querySelector<HTMLButtonElement>("#save-pattern")!.dispatchEvent(new Event("click"));
    expect(localStorage.getItem("patternworks_save_v1")).toContain('"trouser"');

    root.querySelector<HTMLButtonElement>("#garment-tee")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#load-pattern")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#workspace-confirm-accept")!.click();
    expect(root.querySelector<HTMLButtonElement>("#garment-trouser")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLInputElement>('input[data-option="pocketDrop"]')!.value).toBe("5");
  });
});

describe("CREWNECK activation (Slice 1114)", () => {
  beforeEach(() => localStorage.clear());

  it("uses the crewneck material default when the project still has its garment default", async () => {
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `app-crewneck-default-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-10-20T14:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow });
      expect(workflow.snapshot.activeStyle.design.workspace.stretchFabric).toBe("Cotton jersey");
      clickId(root, "garment-crewneck");
      expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value)
        .toBe("Stable sweatshirt knit (10% width seed)");
    } finally {
      workflow.close();
      root.remove();
      localStorage.clear();
      vi.unstubAllGlobals();
    }
  }, 10_000);

  it("preserves a non-default saved material choice when switching to crewneck", () => {
    expect(saveToStorage(STANDARD_M, "#123456", {}, {
      ...DEFAULT_WORKSPACE,
      stretchFabric: "Linen",
    })).toBe(true);
    const root = mount();
    try {
      clickId(root, "garment-crewneck");
      expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Linen");
    } finally {
      root.remove();
      localStorage.clear();
    }
  });

  it("routes the selectable crewneck through its material, controls, save/load, and distinct views", () => {
    const root = mount();
    clickId(root, "garment-crewneck");

    expect(root.querySelector<HTMLButtonElement>("#garment-crewneck")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')).not.toBeNull();
    expect(root.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')).not.toBeNull();
    expect(root.querySelector<HTMLInputElement>('input[data-field="knee"]')).toBeNull();
    expect(root.querySelectorAll("input[data-option]")).toHaveLength(6);

    const material = root.querySelector<HTMLSelectElement>("#stretch-select")!;
    expect(material.value).toBe("Stable sweatshirt knit (10% width seed)");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("10% width seed");
    expect(root.querySelector("#guidance-host")!.textContent).not.toContain("negative ease");

    const cuffDepth = root.querySelector<HTMLInputElement>('input[data-option="cuffDepth"]')!;
    cuffDepth.value = "7.5";
    cuffDepth.dispatchEvent(new Event("input", { bubbles: true }));
    material.value = "Linen";
    material.dispatchEvent(new Event("change", { bubbles: true }));
    clickId(root, "save-pattern");

    const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(saved.v).toBe(8);
    expect(saved.workspace).toMatchObject({
      garment: "crewneck",
      targetStyle: "Classic crewneck sweatshirt",
      stretchFabric: "Linen",
    });
    expect(saved.garmentOptions.crewneck.cuffDepth).toBe(7.5);

    clickId(root, "garment-tee");
    clickId(root, "load-pattern");
    clickId(root, "workspace-confirm-accept");
    expect(root.querySelector<HTMLButtonElement>("#garment-crewneck")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Linen");
    expect(root.querySelector<HTMLInputElement>('input[data-option="cuffDepth"]')!.value).toBe("7.5");

    clickId(root, "view-body");
    expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(2);
    expect(root.querySelector("#analysis-host [data-crewneck-legend-background]")).toBeNull();
    clickId(root, "assembled-preview-toggle");
    expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(false);
    expect(root.querySelector("#garment-host [data-crewneck-legend-background]")).not.toBeNull();
    expect(root.querySelector("#garment-host")!.textContent).toContain("SCHEMATIC ONLY");
  });
});

describe("HOODIE activation (S1137)", () => {
  beforeEach(() => localStorage.clear());

  it("uses the stable-knit default on a fresh Hoodie selection and retains an explicit material", () => {
    const root = mount();
    try {
      clickId(root, "garment-hoodie");
      expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value)
        .toBe("Stable sweatshirt knit (10% width seed)");
      expect(root.querySelector("#guidance-host")!.textContent)
        .toContain("Hoodie geometry is independent of the selected material");
    } finally {
      root.remove();
      localStorage.clear();
    }

    expect(saveToStorage(STANDARD_M, "#123456", {}, {
      ...DEFAULT_WORKSPACE,
      stretchFabric: "Linen",
    })).toBe(true);
    const secondRoot = mount();
    try {
      clickId(secondRoot, "garment-hoodie");
      expect(secondRoot.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Linen");
    } finally {
      secondRoot.remove();
      localStorage.clear();
    }
  });

  it("routes Hoodie controls and source-geometry views through v8 save/load", () => {
    const root = mount();
    try {
      clickId(root, "garment-hoodie");
      expect(root.querySelector<HTMLButtonElement>("#garment-hoodie")!.getAttribute("aria-pressed")).toBe("true");
      expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')).not.toBeNull();
      expect(root.querySelector<HTMLInputElement>('input[data-field="neckDrop"]')).toBeNull();
      expect(root.querySelector<HTMLInputElement>('input[data-field="neckWidthEase"]')).toBeNull();
      expect(root.querySelectorAll("input[data-option]")).toHaveLength(18);

      const height = root.querySelector<HTMLInputElement>('input[data-option="hoodHeight"]')!;
      height.value = "36";
      height.dispatchEvent(new Event("input", { bubbles: true }));
      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.v).toBe(8);
      expect(saved.workspace).toMatchObject({
        garment: "hoodie",
        targetStyle: "Adult pullover hoodie P0",
        stretchFabric: "Stable sweatshirt knit (10% width seed)",
      });
      expect(saved.garmentOptions.hoodie.hoodHeight).toBe(36);

      clickId(root, "view-body");
      expect(root.querySelectorAll('#analysis-host svg[data-source-geometry="draftHoodie"]')).toHaveLength(2);
      clickId(root, "body-front");
      expect(root.querySelector('#analysis-host svg [data-role="front"]')).not.toBeNull();
      expect(root.querySelectorAll('#analysis-host svg[data-source-geometry="draftHoodie"]')).toHaveLength(1);
      clickId(root, "body-back");
      expect(root.querySelector('#analysis-host svg [data-role="back"]')).not.toBeNull();
      clickId(root, "body-front-back");
      expect(root.querySelectorAll('#analysis-host svg[data-source-geometry="draftHoodie"]')).toHaveLength(2);

      clickId(root, "assembled-preview-toggle");
      expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(false);
      expect(root.querySelector('#garment-host svg[data-garment="hoodie"] [data-source-role="hoodOuterLeft"]')).not.toBeNull();
      expect(root.querySelector('#garment-host svg[data-garment="hoodie"] [data-source-role="hoodLiningRight"]')).not.toBeNull();
      expect(root.querySelector("#garment-host")!.textContent).toContain("SCHEMATIC ONLY");

      clickId(root, "garment-tee");
      clickId(root, "load-pattern");
      clickId(root, "workspace-confirm-accept");
      expect(root.querySelector<HTMLButtonElement>("#garment-hoodie")!.getAttribute("aria-pressed")).toBe("true");
      expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value)
        .toBe("Stable sweatshirt knit (10% width seed)");
      expect(root.querySelector<HTMLInputElement>('input[data-option="hoodHeight"]')!.value).toBe("36");
    } finally {
      root.remove();
      localStorage.clear();
    }
  });
});

describe("JOGGER activation (Slice 1119)", () => {
  beforeEach(() => localStorage.clear());

  it("uses the knit default, Jogger-specific views, and version-8 save/load", () => {
    const root = mount();
    try {
      clickId(root, "garment-trouser");
      expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Cotton woven");
      clickId(root, "garment-jogger");

      expect(root.querySelector<HTMLButtonElement>("#garment-jogger")!.getAttribute("aria-pressed")).toBe("true");
      expect(root.querySelector<HTMLInputElement>('input[data-field="knee"]')).not.toBeNull();
      expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')).toBeNull();
      expect(root.querySelectorAll('input[data-option]')).toHaveLength(15);
      expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Cotton jersey");
      expect(root.querySelector("#guidance-host")!.textContent).toContain("Jogger is a knit-only P0");
      expect(root.querySelector("#guidance-host")!.textContent).toContain("does not model stretch/recovery");

      clickId(root, "view-body");
      expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(2);
      expect(root.querySelector("#analysis-host svg")!.getAttribute("aria-label")).toContain("Jogger front body figure");
      clickId(root, "body-front");
      expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(1);
      expect(root.querySelector("#analysis-host svg")!.getAttribute("aria-label")).toBe("Jogger front body figure");
      clickId(root, "body-back");
      expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(1);
      expect(root.querySelector("#analysis-host svg")!.getAttribute("aria-label")).toBe("Jogger back body figure");
      clickId(root, "body-front-back");
      expect(root.querySelectorAll("#analysis-host svg")).toHaveLength(2);
      clickId(root, "assembled-preview-toggle");
      expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(false);
      expect(root.querySelector("#garment-host [data-garment=\"jogger\"]")).not.toBeNull();

      const drawcord = root.querySelector<HTMLInputElement>('input[data-option="drawcordLength"]')!;
      drawcord.value = "132";
      drawcord.dispatchEvent(new Event("input", { bubbles: true }));
      clickId(root, "save-pattern");
      const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
      expect(saved.v).toBe(8);
      expect(saved.workspace).toMatchObject({ garment: "jogger", targetStyle: "Adult knit jogger P0", stretchFabric: "Cotton jersey" });
      expect(saved.garmentOptions.jogger.drawcordLength).toBe(132);
      expect(DEFAULT_WORKSPACE.garment).toBe("tee");

      clickId(root, "garment-tee");
      clickId(root, "load-pattern");
      clickId(root, "workspace-confirm-accept");
      expect(root.querySelector<HTMLButtonElement>("#garment-jogger")!.getAttribute("aria-pressed")).toBe("true");
      expect(root.querySelector<HTMLInputElement>('input[data-option="drawcordLength"]')!.value).toBe("132");
      expect(root.querySelector<HTMLSelectElement>("#stretch-select")!.value).toBe("Cotton jersey");
    } finally {
      root.remove();
      localStorage.clear();
    }
  });

  it("retains explicit woven material and invalid option input with actionable Jogger guidance", () => {
    const root = mount();
    try {
      const material = root.querySelector<HTMLSelectElement>("#stretch-select")!;
      material.value = "Cotton woven";
      material.dispatchEvent(new Event("change", { bubbles: true }));
      clickId(root, "garment-jogger");
      expect(material.value).toBe("Cotton woven");
      expect(root.querySelector("#guidance-host")!.textContent).toContain("Jogger P0 is drafted for knit material");

      const casing = root.querySelector<HTMLInputElement>('input[data-option="waistbandDepth"]')!;
      casing.value = "2";
      casing.dispatchEvent(new Event("input", { bubbles: true }));
      expect(casing.value).toBe("2");
      expect(root.querySelector("#guidance-host")!.textContent).toContain("below the declared elastic/drawcord channel need");
      expect(root.querySelector("#guidance-host")!.textContent).toContain("increase casing depth or reduce elastic width/drawcord cut width");
    } finally {
      root.remove();
      localStorage.clear();
    }
  });

  it("keeps woven compatibility guidance and the Skirt route after Jogger registration", () => {
    const root = mount();
    try {
      const material = root.querySelector<HTMLSelectElement>("#stretch-select")!;
      for (const garment of ["woven-shirt", "trouser", "shorts"]) {
        clickId(root, `garment-${garment}`);
        material.value = "Cotton jersey";
        material.dispatchEvent(new Event("change", { bubbles: true }));
        expect(root.querySelector("#guidance-host")!.textContent).toContain("stable woven material");
      }

      clickId(root, "garment-skirt");
      clickId(root, "view-body");
      expect(root.querySelector("#analysis-host svg")).not.toBeNull();
      clickId(root, "assembled-preview-toggle");
      expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(false);
      expect(root.querySelector("#garment-host svg")).not.toBeNull();
    } finally {
      root.remove();
      localStorage.clear();
    }
  });
});

describe("surface artwork panel (Slice 126)", () => {
  const toFitStep = (root: HTMLElement): void => {
    clickIfPresent(root, "welcome-skip");
    clickId(root, "journey-step-fit");
  };
  const addArtwork = (root: HTMLElement, id: string, role = "front"): void => {
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = id;
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = role;
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
  };
  const widthInput = (root: HTMLElement): HTMLInputElement =>
    root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="widthCm"]')!;

  it("renders the panel with an add form on the fit step", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    expect(root.querySelector("#style-host")!.textContent).toContain("Surface");
    expect(root.querySelector("#surface-add")).not.toBeNull();
    expect(root.querySelector("#style-host")!.textContent).toContain("No artwork placements on");
  });

  it("rejects empty and duplicate names without adding anything", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    expect(root.querySelector("#surface-form-error")!.textContent).toContain("Name the artwork");
    addArtwork(root, "chest-print");
    addArtwork(root, "chest-print");
    expect(root.querySelector("#surface-form-error")!.textContent).toContain("already exists");
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "ok";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "";
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    expect(root.querySelector("#surface-form-error")!.textContent).toContain("piece role");
  });

  it("adds a placement with a true-scale preview polygon", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1);
    const polygon = root.querySelector('#surface-preview polygon[data-placement="chest-print"]')!;
    expect(polygon.getAttribute("points")).toBe("2,2 22,2 22,27 2,27");
    expect(polygon.getAttribute("data-piece")).toBe("front");
    expect(polygon.getAttribute("stroke")).toBe("currentColor");
  });

  it("creates a placement with its entered size and optional provenance reference", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "hem-print";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    root.querySelector<HTMLInputElement>("#surface-new-width")!.value = "12";
    root.querySelector<HTMLInputElement>("#surface-new-height")!.value = "15";
    root.querySelector<HTMLInputElement>("#surface-new-source")!.value = "Studio archive · https://example.test/art";
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();

    expect(root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="widthCm"]')!.value).toBe("12");
    expect(root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="heightCm"]')!.value).toBe("15");
    expect(root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="sourceName"]')!.value)
      .toBe("Studio archive · https://example.test/art");
    expect(root.querySelector('#surface-preview polygon[data-placement="hem-print"]')!.getAttribute("points"))
      .toBe("2,2 14,2 14,17 2,17");
  });

  it("suggests the current garment's exact piece roles, including lower-body roles", () => {
    localStorage.clear();
    const root = mount();
    clickId(root, "garment-trouser");
    toFitStep(root);
    const roles = [...root.querySelectorAll<HTMLOptionElement>("#surface-piece-role-options option")]
      .map((option) => option.value);
    expect(roles).toContain("frontLeft");
    expect(roles).toContain("backRight");

    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "front-panel-print";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "frontLeft";
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    expect(root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="pieceRole"]')!.value)
      .toBe("frontLeft");
    expect(root.querySelector("#guidance-host")!.textContent).not.toContain("is not in the current block");
  });

  it("falls back to manual role entry when the current draft cannot supply roles", () => {
    localStorage.clear();
    const root = mount();
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "101";
    chest.dispatchEvent(new Event("input", { bubbles: true }));

    const trouser = GARMENTS.find((recipe) => recipe.name === "trouser")!;
    const draft = trouser.draft;
    const unavailable = vi.spyOn(trouser, "draft").mockImplementation((measurements, options) => {
      if (measurements === STANDARD_M) throw new Error("Role structure unavailable");
      return draft(measurements, options);
    });
    try {
      clickId(root, "garment-trouser");
      expect(root.querySelectorAll<HTMLOptionElement>("#surface-piece-role-options option")).toHaveLength(0);
      expect(root.querySelector("#surface-new-role-help")!.textContent)
        .toContain("Role suggestions are unavailable");
    } finally {
      unavailable.mockRestore();
    }
  });

  it("keeps an invalid creation dimension visible and gives field-specific feedback", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "invalid-size";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    const width = root.querySelector<HTMLInputElement>("#surface-new-width")!;
    width.value = "0";
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(0);
    expect(width.value).toBe("0");
    expect(width.getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector("#surface-form-error")!.textContent).toBe("Enter a placement width above 0 cm.");
  });

  it("rejects a blank placement height without filling or hiding the input", () => {
    localStorage.clear();
    const root = mount();
    document.body.appendChild(root);
    toFitStep(root);
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = "blank-height";
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = "front";
    const height = root.querySelector<HTMLInputElement>("#surface-new-height")!;
    height.value = "";
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(0);
    expect(height.value).toBe("");
    expect(height.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(height);
    expect(root.querySelector("#surface-form-error")!.textContent).toBe("Enter a placement height above 0 cm.");
  });

  it("keeps invalid values visible with an actionable error while drafting continues", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    const gateBefore = root.querySelector<HTMLButtonElement>("#export-svg")!.disabled;
    const width = widthInput(root);
    width.value = "0";
    width.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(widthInput(root).getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector("#error-surface-0")!.textContent).toContain("widthCm");
    expect(widthInput(root).value).toBe("0");
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(gateBefore);
    expect(root.querySelector("#surface-preview polygon")).toBeNull();
    expect(root.querySelector<HTMLElement>("[data-surface-preview-shell]")!.hidden).toBe(true);
    const retry = widthInput(root);
    retry.value = "abc";
    retry.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(widthInput(root).getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector("#error-surface-0")!.textContent).toContain("widthCm");
  });

  it("recovers through the stepper and the kind select", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    const broken = widthInput(root);
    broken.value = "abc";
    broken.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(widthInput(root).getAttribute("aria-invalid")).toBe("true");
    const control = widthInput(root).closest<HTMLElement>("[data-range-control]")!;
    control.querySelector<HTMLButtonElement>('button[data-step-direction="1"]')!.click();
    expect(widthInput(root).getAttribute("aria-invalid")).toBe("false");
    expect(root.querySelector("#surface-preview polygon")).not.toBeNull();
    const kind = root.querySelector<HTMLSelectElement>('select[data-surface-index="0"]')!;
    kind.value = "patch";
    kind.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector('#surface-preview polygon[data-placement="chest-print"]')!.getAttribute("data-kind")).toBe("patch");
  });

  it("edits transform fields into the nested transform", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    const dx = root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="dx"]')!;
    dx.value = "5";
    dx.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="dx"]')!.value).toBe("5");
    expect(root.querySelector("#error-surface-0")!.textContent).toBe("");
    const rotation = root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="rotationDeg"]')!;
    rotation.value = "90";
    rotation.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(root.querySelector('#surface-preview polygon[data-placement="chest-print"]')!.getAttribute("points"))
      .toBe("27,2 27,22 2,22 2,2");
    expect(root.querySelector("#error-surface-0")!.textContent).toBe("");
  });

  it("does not replace a manually edited numeric field while capturing raw input", () => {
    localStorage.clear();
    const root = mount();
    document.body.appendChild(root);
    toFitStep(root);
    addArtwork(root, "chest-print");
    const width = widthInput(root);
    width.focus();
    width.value = "3";
    width.dispatchEvent(new Event("input", { bubbles: true }));
    expect(widthInput(root)).toBe(width);
    widthInput(root).value = "37";
    widthInput(root).dispatchEvent(new Event("input", { bubbles: true }));
    expect(widthInput(root).value).toBe("37");
    expect(widthInput(root)).toBe(width);
    width.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(root.querySelector("#error-surface-0")!.textContent).toBe("");
    root.remove();
  });

  it("removes a placement explicitly", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    root.querySelector<HTMLButtonElement>('button[data-surface-remove-index="0"]')!.click();
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(0);
    expect(root.querySelector("#style-host")!.textContent).toContain("No artwork placements on");
  });

  it("round-trips artwork, including raw invalid values, through save and load", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    const width = widthInput(root);
    width.value = "0";
    width.dispatchEvent(new Event("focusout", { bubbles: true }));
    clickId(root, "save-pattern");
    expect(localStorage.getItem("patternworks_save_v1")).toContain("chest-print");
    widthInput(root).value = "10";
    widthInput(root).dispatchEvent(new Event("focusout", { bubbles: true }));
    root.querySelector<HTMLButtonElement>('button[data-surface-remove-index="0"]')!.click();
    clickId(root, "load-pattern");
    clickId(root, "workspace-confirm-accept");
    expect(widthInput(root).value).toBe("0");
    expect(root.querySelector("#error-surface-0")!.textContent).toContain("widthCm");
  });

  it("loads pre-surface saves with an empty set", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    clickId(root, "save-pattern");
    const raw = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    delete raw.surface;
    localStorage.setItem("patternworks_save_v1", JSON.stringify(raw));
    const reloaded = mount();
    toFitStep(reloaded);
    expect(reloaded.querySelectorAll("[data-surface-row]")).toHaveLength(0);
    expect(reloaded.querySelector("#style-host")!.textContent).toContain("No artwork placements on");
  });

  it("isolates artwork sets per style and shares them across sizes", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    const styles = [...root.querySelectorAll<HTMLButtonElement>("[data-style-target]")]
      .map((card) => card.dataset.styleTarget!);
    expect(styles.length).toBeGreaterThan(1);
    addArtwork(root, "chest-print");
    const current = root.querySelector<HTMLSelectElement>("#style-target")!.value;
    const other = styles.find((name) => name !== current)!;
    root.querySelector<HTMLButtonElement>(`[data-style-target="${other}"]`)!.click();
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(0);
    root.querySelector<HTMLButtonElement>(`[data-style-target="${current}"]`)!.click();
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1);
  });

  it("renders the panel for all seven garments with the assembled preview intact", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    for (const garment of ["tee", "fitted", "tank", "polo", "woven-shirt", "skirt", "trouser"]) {
      root.querySelector<HTMLButtonElement>(`#garment-${garment}`)!.dispatchEvent(new Event("click"));
      expect(root.querySelector("#surface-add")).not.toBeNull();
      expect(root.querySelector("#garment-host svg")).not.toBeNull();
    }
    root.querySelector<HTMLButtonElement>("#assembled-preview-toggle")!
      .dispatchEvent(new Event("click", { bubbles: true }));
    expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(false);
    expect(root.querySelector("#garment-host svg")).not.toBeNull();
  });

  it("renders at narrow and wide widths without errors", () => {
    localStorage.clear();
    const root = mount();
    document.body.appendChild(root);
    toFitStep(root);
    addArtwork(root, "chest-print");
    const viewport = root.querySelector<HTMLElement>("#inspection-viewport")!;
    for (const width of [1280, 900, 700, 560, 390]) {
      Object.defineProperty(viewport, "clientWidth", { configurable: true, value: width });
      window.dispatchEvent(new Event("resize"));
      expect(root.querySelector("#surface-add")).not.toBeNull();
      expect(root.querySelector('#surface-preview polygon[data-placement="chest-print"]')).not.toBeNull();
    }
    root.remove();
  });

  it("treats a cleared field as explicitly incomplete", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    const width = root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="widthCm"]')!;
    width.value = "";
    width.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(root.querySelector("#error-surface-0")!.textContent).toContain("widthCm");
    expect(root.querySelector("#surface-preview polygon")).toBeNull();
    expect(root.querySelector<HTMLElement>("[data-surface-preview-shell]")!.hidden).toBe(true);
  });

  it("ignores stray surface controls that name no row", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    const ghost = document.createElement("input");
    ghost.setAttribute("data-surface-index", "99");
    ghost.setAttribute("data-surface-field", "widthCm");
    root.querySelector("#style-host")!.appendChild(ghost);
    root.querySelector("#style-host")!.dispatchEvent(new Event("surface-step", { bubbles: true }));
    ghost.dispatchEvent(new Event("surface-step", { bubbles: true }));
    ghost.value = "5";
    ghost.dispatchEvent(new Event("input", { bubbles: true }));
    const ghostRemove = document.createElement("button");
    ghostRemove.setAttribute("data-surface-remove-index", "99");
    root.querySelector("#style-host")!.appendChild(ghostRemove);
    ghostRemove.click();
    const ghostNaN = document.createElement("button");
    ghostNaN.setAttribute("data-surface-remove-index", "abc");
    root.querySelector("#style-host")!.appendChild(ghostNaN);
    ghostNaN.click();
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(1);
    expect(root.querySelector('#surface-preview polygon[data-placement="chest-print"]')).not.toBeNull();
  });

  it("ignores typing in the add form until Add is pressed", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    const name = root.querySelector<HTMLInputElement>("#surface-new-id")!;
    name.value = "draft";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelectorAll("[data-surface-row]")).toHaveLength(0);
  });

  it("survives a hostile save and recovers through explicit edits", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    clickId(root, "save-pattern");
    const raw = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    const key = Object.keys(raw.surface)[0];
    raw.surface[key].placements.push({
      id: "hostile", kind: "print", pieceRole: "front", widthCm: 20, heightCm: 25,
      transform: null, zOrder: 1, sourceName: "",
    });
    localStorage.setItem("patternworks_save_v1", JSON.stringify(raw));
    const reloaded = mount();
    toFitStep(reloaded);
    expect(reloaded.querySelectorAll("[data-surface-row]")).toHaveLength(2);
    expect(reloaded.querySelector("#error-surface-1")!.textContent).toContain("Transform");
    const dx = reloaded.querySelector<HTMLInputElement>('input[data-surface-index="1"][data-surface-field="dx"]')!;
    dx.value = "2";
    dx.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(reloaded.querySelector("#error-surface-1")!.textContent).toBe("");
    expect(reloaded.querySelectorAll('#surface-preview polygon')).toHaveLength(2);
  });
});

describe("surface output (Slice 127)", () => {
  const toFitStep = (root: HTMLElement): void => {
    clickIfPresent(root, "welcome-skip");
    clickId(root, "journey-step-fit");
  };
  const addArtwork = (root: HTMLElement, id: string, role = "front"): void => {
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = id;
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = role;
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
  };
  const captureDownloads = (): string[] => {
    const created: string[] = [];
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
      created.push(this.download);
    });
    return created;
  };

  it("disables the print sheet with an artwork reason when the style is empty", () => {
    localStorage.clear();
    const root = mount();
    captureDownloads();
    reachExportStage(root);
    const button = root.querySelector<HTMLButtonElement>("#export-surface-sheet")!;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe("Add artwork on the Style panel first.");
  });

  it("downloads the print sheet for the current style, ignoring the size picker", () => {
    localStorage.clear();
    const root = mount();
    const created = captureDownloads();
    toFitStep(root);
    addArtwork(root, "chest-print");
    reachExportStage(root);
    const button = root.querySelector<HTMLButtonElement>("#export-surface-sheet")!;
    expect(button.disabled).toBe(false);
    const size = root.querySelector<HTMLSelectElement>("#export-size")!;
    const opts = [...root.querySelectorAll<HTMLOptionElement>("#export-size option")];
    size.value = opts[opts.length - 1].value;
    size.dispatchEvent(new Event("change"));
    button.dispatchEvent(new Event("click"));
    expect(created).toEqual(["tee-surface-sheet.svg"]);
  });

  it("downloads the tech pack with the artwork section for the current style", () => {
    localStorage.clear();
    const root = mount();
    const created = captureDownloads();
    toFitStep(root);
    addArtwork(root, "chest-print");
    reachExportStage(root);
    root.querySelector<HTMLButtonElement>("#export-techpack")!.dispatchEvent(new Event("click"));
    expect(created).toEqual(["tee-techpack.pdf"]);
  });

  it("leaves export filenames stable when the style is empty", () => {
    localStorage.clear();
    const root = mount();
    const created = captureDownloads();
    reachExportStage(root);
    root.querySelector<HTMLButtonElement>("#export-svg")!.dispatchEvent(new Event("click"));
    root.querySelector<HTMLButtonElement>("#export-techpack")!.dispatchEvent(new Event("click"));
    expect(created).toEqual(["tee-M.svg", "tee-techpack.pdf"]);
  });
});

describe("surface guidance (Slice 128)", () => {
  const toFitStep = (root: HTMLElement): void => {
    clickIfPresent(root, "welcome-skip");
    clickId(root, "journey-step-fit");
  };
  const addArtwork = (root: HTMLElement, id: string, role = "front"): void => {
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = id;
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = role;
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
  };
  const breakWidth = (root: HTMLElement): void => {
    const width = root.querySelector<HTMLInputElement>(
      'input[data-surface-index="0"][data-surface-field="widthCm"]')!;
    width.value = "0";
    width.dispatchEvent(new Event("focusout", { bubbles: true }));
  };

  it("routes surface fields to the fit step for correction", () => {
    expect(stageBlockerFromNote({ level: "warn", text: "x", field: "surface-0-widthCm" })).toEqual({
      message: "x", step: "fit", field: "surface-0-widthCm",
    });
  });

  it("shows artwork warnings in guidance with a Review action", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    breakWidth(root);
    const host = root.querySelector("#guidance-host")!;
    expect(host.textContent).toContain("Artwork 'chest-print'");
    expect(host.textContent).toContain("widthCm");
    const review = host.querySelector<HTMLButtonElement>('button[data-guidance-focus="surface-0-widthCm"]')!;
    expect(review).not.toBeNull();
  });

  it("focuses the failing control from the Review action", () => {
    localStorage.clear();
    const root = mount();
    document.body.appendChild(root);
    try {
      toFitStep(root);
      addArtwork(root, "chest-print");
      breakWidth(root);
      const focused: Element[] = [];
      const spy = vi.spyOn(HTMLInputElement.prototype, "focus").mockImplementation(
        function (this: HTMLInputElement) { focused.push(this); });
      try {
        root.querySelector<HTMLButtonElement>('button[data-guidance-focus="surface-0-widthCm"]')!.click();
        // Review navigates (setView redraws), so resolve the control post-click.
        const fresh = root.querySelector('input[data-guidance-control="surface-0-widthCm"]')!;
        expect(focused).toContain(fresh);
      } finally {
        spy.mockRestore();
      }
    } finally {
      root.remove();
    }
  });

  it("dismisses the warning until a pattern change brings it back", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    breakWidth(root);
    const host = (): string => root.querySelector("#guidance-host")!.textContent ?? "";
    const ignoredRow = (): string | null =>
      root.querySelector('[data-guidance-field="surface-0-widthCm"][data-guidance-ignored]')?.textContent ?? null;
    root.querySelector<HTMLButtonElement>('button[data-ignore-guidance="surface-0-widthCm"]')!.click();
    expect(ignoredRow()).toContain("Set aside for this draft");
    root.querySelector<HTMLButtonElement>('button[data-restore-guidance="surface-0-widthCm"]')!.click();
    expect(host()).toContain("Artwork 'chest-print'");
    expect(ignoredRow()).toBeNull();
    root.querySelector<HTMLButtonElement>('button[data-ignore-guidance="surface-0-widthCm"]')!.click();
    const ghost = document.createElement("button");
    ghost.setAttribute("data-ignore-guidance", "");
    root.querySelector("#guidance-host")!.append(ghost);
    ghost.click();
    const dx = root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="dx"]')!;
    dx.value = "3";
    dx.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(ignoredRow()).toContain("Set aside for this draft");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "101";
    chest.dispatchEvent(new Event("input"));
    expect(ignoredRow()).toBeNull();
    expect(host()).toContain("Artwork 'chest-print'");
  });

  it("keeps artwork warnings visible on the Check view without gating exports", () => {
    localStorage.clear();
    const root = mount();
    const created: string[] = [];
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
      created.push(this.download);
    });
    toFitStep(root);
    addArtwork(root, "chest-print");
    breakWidth(root);
    root.querySelector<HTMLButtonElement>("#view-check")!.dispatchEvent(new Event("click"));
    expect(root.querySelector<HTMLButtonElement>("#view-check")!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("Artwork 'chest-print'");
    reachExportStage(root);
    root.querySelector<HTMLButtonElement>("#export-svg")!.dispatchEvent(new Event("click"));
    expect(created).toEqual(["tee-M.svg"]);
  });
});

describe("surface frame guidance (Slice 130)", () => {
  const toFitStep = (root: HTMLElement): void => {
    clickIfPresent(root, "welcome-skip");
    clickId(root, "journey-step-fit");
  };
  const addArtwork = (root: HTMLElement, id: string, role = "front"): void => {
    root.querySelector<HTMLInputElement>("#surface-new-id")!.value = id;
    root.querySelector<HTMLInputElement>("#surface-new-role")!.value = role;
    root.querySelector<HTMLButtonElement>("#surface-add")!.click();
  };
  const setNumeric = (root: HTMLElement, index: number, field: string, value: string): void => {
    const input = root.querySelector<HTMLInputElement>(
      `input[data-surface-index="${index}"][data-surface-field="${field}"]`)!;
    input.value = value;
    input.dispatchEvent(new Event("focusout", { bubbles: true }));
  };

  it("repairs an empty name through Review focus on the Name input", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    clickId(root, "save-pattern");
    const raw = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    const key = Object.keys(raw.surface)[0];
    raw.surface[key].placements[0].id = "";
    localStorage.setItem("patternworks_save_v1", JSON.stringify(raw));
    const reloaded = mount();
    toFitStep(reloaded);
    expect(reloaded.querySelector("#guidance-host")!.textContent).toContain("Placement id");
    const focused: Element[] = [];
    const spy = vi.spyOn(HTMLInputElement.prototype, "focus").mockImplementation(
      function (this: HTMLInputElement) { focused.push(this); });
    try {
      reloaded.querySelector<HTMLButtonElement>('button[data-guidance-focus="surface-0-id"]')!.click();
      const fresh = reloaded.querySelector('input[data-guidance-control="surface-0-id"]')!;
      expect(focused).toContain(fresh);
    } finally {
      spy.mockRestore();
    }
    const name = reloaded.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="id"]')!;
    name.value = "chest-print";
    name.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(reloaded.querySelector("#error-surface-0")!.textContent).toBe("");
    expect(reloaded.querySelector("#guidance-host")!.textContent).not.toContain("Placement id");
  });

  it("warns when artwork leaves its piece and when it covers the whole piece", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    setNumeric(root, 0, "scale", "10");
    const host = root.querySelector("#guidance-host")!.textContent ?? "";
    expect(host).toContain("extends beyond the front piece");
    expect(host).toContain("covers about");
    expect(host).toContain("full-coverage print intent");
  });

  it("names unknown piece roles with the available choices", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print", "hood");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("not in the current block");
  });

  it("warns below the print floor for rated sources and stays silent otherwise", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    expect(root.querySelector("#guidance-host")!.textContent).not.toContain("px/cm");
    setNumeric(root, 0, "sourcePxWidth", "200");
    setNumeric(root, 0, "sourcePxHeight", "200");
    const host = root.querySelector("#guidance-host")!.textContent ?? "";
    expect(host).toContain("about 8 px/cm");
    expect(host).toContain("59 px/cm floor");
  });

  it("treats cleared optional source dimensions as unknown, not invalid", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    setNumeric(root, 0, "sourcePxWidth", "2400");
    setNumeric(root, 0, "sourcePxWidth", "");
    expect(root.querySelector("#error-surface-0")!.textContent).toBe("");
    expect(root.querySelector("#guidance-host")!.textContent).not.toContain("px/cm");
  });

  it("round-trips source dimensions through save and load", () => {
    localStorage.clear();
    const root = mount();
    toFitStep(root);
    addArtwork(root, "chest-print");
    setNumeric(root, 0, "sourcePxWidth", "2400");
    clickId(root, "save-pattern");
    expect(localStorage.getItem("patternworks_save_v1")).toContain("2400");
    setNumeric(root, 0, "sourcePxWidth", "100");
    clickId(root, "load-pattern");
    clickId(root, "workspace-confirm-accept");
    expect(root.querySelector<HTMLInputElement>('input[data-surface-index="0"][data-surface-field="sourcePxWidth"]')!.value).toBe("2400");
  });
});

describe("nesting intelligence (Slice 133)", () => {
  const toFabricView = (root: HTMLElement): void => {
    clickIfPresent(root, "welcome-skip");
    clickId(root, "journey-step-fit");
    clickId(root, "journey-next");
    clickId(root, "journey-next");
    root.querySelector<HTMLButtonElement>("#view-fabric")!.dispatchEvent(new Event("click"));
  };
  const bufferInput = (root: HTMLElement): HTMLInputElement =>
    root.querySelector<HTMLInputElement>("#nest-buffer")!;
  const availableInput = (root: HTMLElement): HTMLInputElement =>
    root.querySelector<HTMLInputElement>("#nest-available")!;

  it("routes nesting fields to the output step for correction", () => {
    expect(stageBlockerFromNote({ level: "warn", text: "x", field: "nesting-buffer" })).toEqual({
      message: "x", step: "output", field: "nesting-buffer",
    });
  });

  it("renders planning controls and estimate readouts on the fabric view", () => {
    localStorage.clear();
    const root = mount();
    toFabricView(root);
    expect(root.querySelector("#nest-intel-host")).not.toBeNull();
    expect(bufferInput(root).value).toBe("10");
    expect(availableInput(root).value).toBe("");
    expect(root.querySelector("#nest-required")!.textContent).toContain("Requires");
    expect(root.querySelector("#nest-required")!.textContent).toContain("cm of cloth");
    expect(root.querySelector("#nest-planned")!.textContent).toContain("Planned with buffer:");
    expect(root.querySelector("#nest-waste")!.textContent).toContain("Waste:");
    expect(root.querySelector("#nest-waste")!.textContent).toContain("% of cloth");
    expect(root.querySelector("#nest-verdict")!.textContent).toContain("unknown");
    expect(root.querySelector("#nest-nap-notice")!.textContent).toContain("never rotate");
    expect(root.querySelector("#nest-readout")!.classList.contains("nest-readout--clarity")).toBe(true);
    expect(root.querySelector("#nest-planned")!.textContent).not.toMatch(/ · $/);
  });

  it("retains the exact legacy Nesting readout when UIQ-06 is disabled", () => {
    localStorage.clear();
    const root = mount({ uiqOperationalClarityEnabled: false });
    toFabricView(root);
    expect(root.querySelector("#nest-readout")!.tagName).toBe("DIV");
    expect(root.querySelector("#nest-readout")!.classList.contains("nest-readout--clarity")).toBe(false);
    expect(root.querySelector("#nest-required")!.textContent).toMatch(/ · $/);
    expect(root.querySelector("#nest-verdict")!.textContent).toContain("Fit:");
  });

  it("renders the estimate for all seven garments without leaking values", () => {
    localStorage.clear();
    const root = mount();
    toFabricView(root);
    const buffer = bufferInput(root);
    buffer.value = "25";
    buffer.dispatchEvent(new Event("input", { bubbles: true }));
    for (const garment of ["tee", "fitted", "tank", "polo", "woven-shirt", "skirt", "trouser"]) {
      root.querySelector<HTMLButtonElement>(`#garment-${garment}`)!.dispatchEvent(new Event("click"));
      expect(root.querySelector("#nest-required")!.textContent).toContain("Requires");
      expect(root.querySelector("#nest-planned")!.textContent).toContain("Planned with buffer:");
      expect(root.querySelector("#nest-waste")!.textContent).toContain("% of cloth");
      expect(bufferInput(root).value).toBe("25");
    }
    expect(root.querySelector("#garment-host svg")).not.toBeNull();
  });

  it("recomputes truthfully across single-size and marker scopes", () => {
    localStorage.clear();
    const root = mount();
    toFabricView(root);
    const singleRequired = root.querySelector("#nest-required")!.textContent;
    const singleScope = root.querySelector("#nest-intel-scope")!.textContent;
    expect(singleScope).toContain("Single size");
    root.querySelector<HTMLButtonElement>("#nest-marker")!.click();
    expect(root.querySelector("#nest-intel-scope")!.textContent).toContain("Graded marker");
    expect(root.querySelector("#nest-required")!.textContent).not.toBe(singleRequired);
    root.querySelector<HTMLButtonElement>("#nest-single")!.click();
    expect(root.querySelector("#nest-required")!.textContent).toBe(singleRequired);
  });

  it("keeps invalid buffer visible with guidance while drafting continues", () => {
    localStorage.clear();
    const root = mount();
    toFabricView(root);
    const buffer = bufferInput(root);
    buffer.value = "60";
    buffer.dispatchEvent(new Event("input", { bubbles: true }));
    expect(bufferInput(root).getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector("#error-nest-buffer")!.textContent).toContain("0–50");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("Cutting buffer");
    expect(root.querySelector("#canvas-host svg")).not.toBeNull();
    expect(root.querySelector("#nest-planned")!.textContent).toContain("unavailable");
    buffer.value = "";
    buffer.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector("#error-nest-buffer")!.textContent).toContain("finite");
  });

  it("judges fits and shortage against fabric on hand", () => {
    localStorage.clear();
    const root = mount();
    toFabricView(root);
    const available = availableInput(root);
    available.value = "10000";
    available.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector("#nest-verdict")!.textContent).toBe("Fit: fits the fabric on hand.");
    available.value = "1";
    available.dispatchEvent(new Event("input", { bubbles: true }));
    expect(root.querySelector("#nest-verdict")!.textContent).toContain("short by");
    expect(root.querySelector("#nest-verdict")!.textContent).toContain("cm.");
    available.value = "0";
    available.dispatchEvent(new Event("input", { bubbles: true }));
    expect(availableInput(root).getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector("#guidance-host")!.textContent).toContain("Fabric on hand");
  });

  it("toggles the directional notice without changing placements", () => {
    localStorage.clear();
    const root = mount();
    toFabricView(root);
    const before = root.querySelector("#canvas-host")!.innerHTML;
    const nap = root.querySelector<HTMLInputElement>("#nest-nap")!;
    expect(nap.checked).toBe(true);
    nap.checked = false;
    nap.dispatchEvent(new Event("change", { bubbles: true }));
    expect(root.querySelector("#nest-nap-notice")!.textContent).toContain("no rotation");
    expect(root.querySelector("#canvas-host")!.innerHTML).toBe(before);
  });

  it("focuses the failing control from the Review action", () => {
    localStorage.clear();
    const root = mount();
    document.body.appendChild(root);
    try {
      toFabricView(root);
      bufferInput(root).value = "60";
      bufferInput(root).dispatchEvent(new Event("input", { bubbles: true }));
      const focused: Element[] = [];
      const spy = vi.spyOn(HTMLInputElement.prototype, "focus").mockImplementation(
        function (this: HTMLInputElement) { focused.push(this); });
      try {
        root.querySelector<HTMLButtonElement>('button[data-guidance-focus="nesting-buffer"]')!.click();
        const fresh = root.querySelector('input[data-guidance-control="nesting-buffer"]')!;
        expect(focused).toContain(fresh);
      } finally {
        spy.mockRestore();
      }
    } finally {
      root.remove();
    }
  });

  it("round-trips planning values through save and load", () => {
    localStorage.clear();
    const root = mount();
    toFabricView(root);
    bufferInput(root).value = "25";
    bufferInput(root).dispatchEvent(new Event("input", { bubbles: true }));
    availableInput(root).value = "300";
    availableInput(root).dispatchEvent(new Event("input", { bubbles: true }));
    const napBox = root.querySelector<HTMLInputElement>("#nest-nap")!;
    napBox.checked = false;
    napBox.dispatchEvent(new Event("change", { bubbles: true }));
    clickId(root, "save-pattern");
    bufferInput(root).value = "10";
    bufferInput(root).dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, "load-pattern");
    clickId(root, "workspace-confirm-accept");
    expect(bufferInput(root).value).toBe("25");
    expect(availableInput(root).value).toBe("300");
    expect(root.querySelector<HTMLInputElement>("#nest-nap")!.checked).toBe(false);
    expect(root.querySelector("#nest-verdict")!.textContent).toContain("Fit:");
  });

  it("rejects an invalid buffer visibly at save time", () => {
    localStorage.clear();
    const root = mount();
    toFabricView(root);
    bufferInput(root).value = "60";
    bufferInput(root).dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, "save-pattern");
    expect(root.querySelector("#persist-status")!.textContent).toContain("Save failed");
    expect(root.querySelector("#persist-status")!.textContent).toContain("nesting intelligence");
    bufferInput(root).value = "";
    bufferInput(root).dispatchEvent(new Event("input", { bubbles: true }));
    clickId(root, "save-pattern");
    expect(root.querySelector("#persist-status")!.textContent).toContain("Save failed");
  });

  it("loads a null on-hand value as a blank input", () => {
    localStorage.clear();
    const root = mount();
    toFabricView(root);
    clickId(root, "save-pattern");
    const raw = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    raw.nestingIntelligence.availableLengthCm = null;
    raw.nestingIntelligence.bufferPct = 25;
    localStorage.setItem("patternworks_save_v1", JSON.stringify(raw));
    const reloaded = mount();
    toFabricView(reloaded);
    expect(bufferInput(reloaded).value).toBe("25");
    expect(availableInput(reloaded).value).toBe("");
    expect(reloaded.querySelector("#nest-verdict")!.textContent).toContain("unknown");
    raw.nestingIntelligence.availableLengthCm = 300;
    localStorage.setItem("patternworks_save_v1", JSON.stringify(raw));
    const valued = mount();
    toFabricView(valued);
    expect(availableInput(valued).value).toBe("300");
    expect(valued.querySelector("#nest-verdict")!.textContent).toContain("Fit:");
  });

  it("loads pre-intelligence saves with planning defaults", () => {
    localStorage.clear();
    const root = mount();
    toFabricView(root);
    clickId(root, "save-pattern");
    const raw = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    delete raw.nestingIntelligence;
    localStorage.setItem("patternworks_save_v1", JSON.stringify(raw));
    const reloaded = mount();
    toFabricView(reloaded);
    expect(bufferInput(reloaded).value).toBe("10");
    expect(availableInput(reloaded).value).toBe("");
    expect(reloaded.querySelector<HTMLInputElement>("#nest-nap")!.checked).toBe(true);
  });

  it("restores raw invalid planning values through recovery", () => {
    localStorage.clear();
    const first = mount();
    toFabricView(first);
    bufferInput(first).value = "60";
    bufferInput(first).dispatchEvent(new Event("input", { bubbles: true }));
    const recovered = mount();
    expect(recovered.querySelector("#recovery-host")!.textContent).toContain("Unfinished draft found");
    recovered.querySelector<HTMLButtonElement>("#recovery-accept")!.click();
    expect(recovered.querySelector<HTMLInputElement>("#nest-buffer")!.value).toBe("60");
    expect(recovered.querySelector("#error-nest-buffer")!.textContent).toContain("0–50");
  });

  it("renders planning readouts at narrow and wide widths without errors", () => {
    localStorage.clear();
    const root = mount();
    document.body.appendChild(root);
    try {
      toFabricView(root);
      const viewport = root.querySelector<HTMLElement>("#inspection-viewport")!;
      for (const width of [1280, 900, 700, 560, 390]) {
        Object.defineProperty(viewport, "clientWidth", { configurable: true, value: width });
        window.dispatchEvent(new Event("resize"));
        expect(root.querySelector("#nest-intel-host")).not.toBeNull();
        expect(root.querySelector("#nest-required")!.textContent).toContain("Requires");
      }
    } finally {
      root.remove();
    }
  });
});
