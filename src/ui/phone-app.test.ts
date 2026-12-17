// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { mount, clickId, openProjectWorkflow, IDBFactory, webcrypto, createMeasurementCaptureSession,
  getCaptureFieldDefinitions, addCaptureReadingForField, materializeCustomSizeDesign, gradePlanContext, gradePlan,
  unmountApp, deferred, NodeBlob } from "./app.test-support";

type Workflow = Awaited<ReturnType<typeof openProjectWorkflow>>;

async function openWorkflow(name: string, now: () => string = () => "2026-10-27T16:00:00.000Z"): Promise<Workflow> {
  return openProjectWorkflow({
    repositoryOptions: { name: `${name}-${webcrypto.randomUUID()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage, idFactory: () => webcrypto.randomUUID(), now,
  });
}

/** Same stale approved custom tee fixture as app-c2-planning.test.ts; test files cannot share local helpers. */
async function staleApprovedPlanWorkflow(name: string, now: string): Promise<Workflow> {
  const workflow = await openWorkflow(name, () => now);
  let session = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", now, workflow.snapshot.activeStyle.id);
  for (const definition of getCaptureFieldDefinitions("tee")) {
    session = addCaptureReadingForField(session, definition.id, {
      id: webcrypto.randomUUID(), rawValue: String(definition.defaultValue), enteredUnit: definition.unit,
      provenance: "PRESET", evidenceStatus: "UNCONFIRMED", sourceLabel: "Synthetic digital preset",
      captureMethod: null, capturedAt: null, measurer: null,
    }, now);
  }
  await workflow.loadMeasurementCapture("tee"); await workflow.saveMeasurementCapture(session, []);
  await workflow.createCustomSizeStyle("Refresh rules", materializeCustomSizeDesign(workflow.snapshot.activeStyle.design, session));
  const capture = await workflow.loadMeasurementCapture("tee");
  const context = await gradePlanContext.createGradePlanContext(workflow.snapshot.project.id, workflow.snapshot.activeStyle, capture!, webcrypto as unknown as Crypto);
  if (!context.ok) throw new Error(context.errors.join(" "));
  const targetIds = context.value.targets.map((t) => t.targetId);
  const created = gradePlan.createGradePlanDraft(context.value.binding, context.value.targets, now);
  if (!created.ok) throw new Error(created.errors.join(" "));
  await workflow.saveGradePlan(created.value);
  const drafted = gradePlan.updateGradePlanDraft(created.value, {
    basis: { kind: "user-authored-digital-rule", decision: "Authored digital rules", digitalRange: "M to L only" },
    declaredRange: "M and L; other sizes unresolved", baseSizeLabel: "M",
    sizes: [{ label: "M", position: 0 }, { label: "L", position: 1 }],
    targets: created.value.targets.map((target) => ({ ...target, deltas: [{ sizeLabel: "M", deltaFromBase: 0 }, { sizeLabel: "L", deltaFromBase: 0 }] })), exceptions: [],
  }, now);
  if (!drafted.ok) throw new Error(drafted.errors.join(" "));
  await workflow.saveGradePlan(drafted.value);
  const reviewed = gradePlan.reviewGradePlan(drafted.value, targetIds, context.value.binding, now);
  if (!reviewed.ok) throw new Error(reviewed.errors.join(" "));
  await workflow.saveGradePlan(reviewed.value);
  const approved = gradePlan.approveGradePlan(reviewed.value, targetIds, context.value.binding, now);
  if (!approved.ok) throw new Error(approved.errors.join(" "));
  await workflow.saveGradePlan(approved.value);
  const design = workflow.snapshot.activeStyle.design;
  await workflow.saveActiveDesign({ ...design, measurements: { ...design.measurements, chest: design.measurements.chest + 1 } });
  return workflow;
}

const phone = (root: HTMLElement) => ({
  host: () => root.querySelector<HTMLElement>(".phone-workspace"),
  review: () => root.querySelector<HTMLElement>(".phone-review")!,
  subtitle: () => root.querySelector(".phone-review__subtitle")!.textContent,
  status: () => root.querySelector(".phone-review__status")!.textContent,
  importButton: () => root.querySelector<HTMLButtonElement>(".phone-review__import")!,
  download: (manifestId: string, artifactId: string) => Array.from(root.querySelectorAll<HTMLButtonElement>(".phone-review__download"))
    .find((button) => button.dataset.fileId === JSON.stringify([manifestId, artifactId])),
});

function editChest(root: HTMLElement, value: string): void {
  const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
  chest.value = value;
  chest.dispatchEvent(new Event("input", { bubbles: true }));
}

/** jsdom has no layout; only the width the app's resize handler reads is set. */
function resizeTo(width: number): void {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
  window.dispatchEvent(new Event("resize"));
}

function countPackageInputClicks(root: HTMLElement): () => number {
  let clicks = 0;
  // The project manager re-renders its markup, so observe the real input through delegation.
  root.addEventListener("click", (event) => {
    if ((event.target as Element).id === "project-package-file") clicks += 1;
  });
  return () => clicks;
}

const DESKTOP_WIDTH = window.innerWidth;
const FROZEN_ARTIFACTS = [
  ["selected-size-a0-pdf", "pdf"], ["selected-size-dxf", "dxf"], ["selected-size-svg", "svg"],
  ["selected-size-tiled-pdf", "pdf"], ["whole-run-projector-svg", "svg"],
  ["whole-run-surface-sheet-svg", "svg"], ["whole-run-tech-pack-pdf", "pdf"],
] as const;

describe("phone review mounted by the app", () => {
  it("does not mount without a project workflow", () => {
    localStorage.clear();
    const root = mount(); document.body.append(root);
    expect(phone(root).host()).toBeNull();
    expect(root.classList.contains("phone-workspace-root")).toBe(false);
  });

  it("shows the saved identity over a dirty desktop draft, follows parent saves and forwards import to the real file input", async () => {
    localStorage.clear(); vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openWorkflow("phone-app-identity");
    const root = mount({ projectWorkflow: workflow }); document.body.append(root);
    try {
      const view = phone(root);
      const style = workflow.snapshot.activeStyle;
      const revision = workflow.snapshot.styleRevisions.find((record) => record.revisionId === style.revisionHeadId)!;
      expect(root.classList.contains("phone-workspace-root")).toBe(true);
      expect(root.querySelectorAll(".phone-workspace")).toHaveLength(1);
      expect(root.querySelector(".phone-review__title")!.textContent).toBe(workflow.snapshot.project.name);
      expect(view.subtitle()).toBe(`${style.name} · Revision ${revision.revisionNumber}`);

      editChest(root, "108");
      await vi.waitFor(() => expect(workflow.snapshot.activeRecovery).not.toBeNull());
      expect(root.querySelector<HTMLElement>("#project-persistence-state")!.dataset.state).toBe("unsaved");
      expect(root.querySelector("#project-persistence-state")!.textContent).toBe("Unsaved changes");
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(revision.revisionId);
      expect(view.subtitle()).toBe(`${style.name} · Revision ${revision.revisionNumber}`);

      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(revision.revisionId));
      expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(108);
      // No direct phone call follows a save; the observed persistence status drives the refresh.
      await vi.waitFor(() => expect(view.subtitle()).toBe(`${style.name} · Revision ${revision.revisionNumber + 1}`));

      const packageClicks = countPackageInputClicks(root);
      view.importButton().click();
      expect(packageClicks()).toBe(1);
      expect(root.querySelector<HTMLInputElement>("#project-package-file")!.type).toBe("file");
    } finally { workflow.close(); vi.unstubAllGlobals(); }
  }, 30_000);

  it("verifies the saved preview through the repository and downloads the exact frozen pair through the project manager", async () => {
    localStorage.clear(); vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    // jsdom Blob lacks arrayBuffer; existing frozen-output app tests use the Node implementation.
    vi.stubGlobal("Blob", NodeBlob);
    let minute = 0;
    const workflow = await openWorkflow("phone-app-frozen", () => `2026-10-27T16:${String(minute).padStart(2, "0")}:00.000Z`);
    const head = workflow.snapshot.activeStyle.revisionHeadId!;
    // The repository accepts only the complete supported artifact set.
    const freeze = (label: string) => workflow.freezeOutputs(FROZEN_ARTIFACTS.map(([artifactId, extension]) => ({
      artifactId,
      extension,
      displayName: artifactId === "selected-size-svg" ? `${label}-pattern.svg` : `${label}-${artifactId}.${extension}`,
      mediaType: extension === "svg" ? "image/svg+xml" : extension === "dxf" ? "image/vnd.dxf" : "application/pdf",
      content: `<svg data-capture="${label}" data-artifact="${artifactId}"/>`,
    })), [{ sizeId: "tee-step-1", label: "M" }], ["Digital output only."], head);
    minute = 1; const older = await freeze("older");
    minute = 2; const newer = await freeze("newer");
    const previewBlobs: Blob[] = [];
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = vi.fn((blob: Blob) => { previewBlobs.push(blob); return `blob:phone-app/${previewBlobs.length}`; });
    URL.revokeObjectURL = vi.fn();
    const save = deferred<{ saved: boolean; filePath: string }>();
    const saveFile = vi.fn((_filename: string, _content: string) => save.promise);
    window.electronAPI = { saveFile };
    const root = mount({ projectWorkflow: workflow }); document.body.append(root);
    try {
      const view = phone(root);
      // Both captures share artifact ids, so only the exact manifest/artifact pair identifies a file.
      await vi.waitFor(() => expect(root.querySelector<HTMLImageElement>(".phone-workspace__preview-image")).not.toBeNull());
      const image = root.querySelector<HTMLImageElement>(".phone-workspace__preview-image")!;
      expect(image.alt).toContain("newer-pattern.svg");
      expect(image.getAttribute("src")).toBe("blob:phone-app/1");
      expect(previewBlobs).toHaveLength(1);
      expect(await previewBlobs[0]!.text()).toBe('<svg data-capture="newer" data-artifact="selected-size-svg"/>');
      expect(root.querySelector(".phone-review__preview-status")!.textContent).toContain("Showing saved newer-pattern.svg");

      const packageClicks = countPackageInputClicks(root);
      view.download(older.manifestId, "selected-size-svg")!.click();
      await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce());
      // The manager's busy state reaches the phone through setBusy and its status through the observer.
      expect(root.inert).toBe(true);
      expect(view.review().getAttribute("aria-busy")).toBe("true");
      expect(view.importButton().disabled).toBe(true);
      expect(view.download(newer.manifestId, "selected-size-svg")!.disabled).toBe(true);
      await vi.waitFor(() => expect(view.status()).toBe("Checking the kept file…"));
      view.importButton().click();
      expect(packageClicks()).toBe(0);

      expect(saveFile.mock.calls[0]).toEqual(["older-pattern.svg", '<svg data-capture="older" data-artifact="selected-size-svg"/>']);
      save.resolve({ saved: true, filePath: "older-pattern.svg" });
      await vi.waitFor(() => expect(view.status()).toBe("Downloaded older-pattern.svg."));
      expect(root.inert).toBe(false);
      expect(view.review().getAttribute("aria-busy")).toBe("false");
      expect(view.importButton().disabled).toBe(false);
      expect(workflow.snapshot.exportManifests.map((manifest) => manifest.manifestId).sort())
        .toEqual([older.manifestId, newer.manifestId].sort());

      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
      unmountApp();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:phone-app/1");
      expect(phone(root).host()).toBeNull();
    } finally {
      // Unmount while the URL stubs exist; jsdom itself has no object-URL API for dispose to call.
      unmountApp();
      delete window.electronAPI; URL.createObjectURL = createObjectURL; URL.revokeObjectURL = revokeObjectURL;
      workflow.close(); vi.unstubAllGlobals();
    }
  }, 30_000);

  it.each([
    { width: 761, closes: false },
    { width: 760, closes: true },
  ])("at width $width resize closes Load: $closes, without touching saved or recovery data", async ({ width, closes }) => {
    localStorage.clear(); vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openWorkflow(`phone-app-resize-${width}`);
    const root = mount({ projectWorkflow: workflow }); document.body.append(root);
    try {
      const persistence = root.querySelector<HTMLElement>("#project-persistence-state")!;
      editChest(root, "108");
      await vi.waitFor(() => expect(workflow.snapshot.activeRecovery).not.toBeNull());
      expect(persistence.dataset.state).toBe("unsaved");
      expect(persistence.textContent).toBe("Unsaved changes");
      const savedStyle = workflow.snapshot.activeStyle;
      const confirm = root.querySelector<HTMLElement>("#workspace-confirm")!;
      // Opening or cancelling an overlay may itself rewrite recovery, so only the resize is bracketed.
      const saveRecovery = vi.spyOn(workflow, "saveRecovery");
      const clearRecovery = vi.spyOn(workflow, "clearRecovery");
      const resizeKeepsData = async (target: number): Promise<void> => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        const recovery = workflow.snapshot.activeRecovery;
        const writes = saveRecovery.mock.calls.length + clearRecovery.mock.calls.length;
        resizeTo(target);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(saveRecovery.mock.calls.length + clearRecovery.mock.calls.length).toBe(writes);
        expect(workflow.snapshot.activeRecovery).toEqual(recovery);
        expect(workflow.snapshot.activeStyle).toEqual(savedStyle);
        expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("108");
      };

      clickId(root, "load-pattern");
      await vi.waitFor(() => expect(confirm.hidden).toBe(false));
      await resizeKeepsData(DESKTOP_WIDTH);
      expect(confirm.hidden).toBe(false);
      await resizeKeepsData(width);
      expect(confirm.hidden).toBe(closes);
      if (!closes) clickId(root, "workspace-confirm-cancel");
      resizeTo(DESKTOP_WIDTH);

      expect(root.querySelector("[data-open-field-history], #field-history-dialog")).toBeNull();
      await resizeKeepsData(DESKTOP_WIDTH);
      await resizeKeepsData(width);
      expect(workflow.snapshot.activeRecovery).not.toBeNull();
    } finally {
      resizeTo(DESKTOP_WIDTH);
      workflow.close(); vi.unstubAllGlobals();
    }
  }, 30_000);

  it("closes an open grade-plan refresh confirmation at phone width and keeps the saved plan", async () => {
    localStorage.clear(); vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await staleApprovedPlanWorkflow("phone-app-grade-refresh", "2026-10-27T16:30:00.000Z");
    const root = mount({ projectWorkflow: workflow }); document.body.append(root);
    try {
      clickId(root, "view-check");
      await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")!.textContent).toBe("Out of date. Refresh and approve again"), { timeout: 15_000 });
      const prior = await workflow.loadGradePlan("tee");
      const panel = root.querySelector<HTMLElement>("#grade-plan-refresh-confirm")!;
      root.querySelector<HTMLButtonElement>('[data-grade-plan-action="refresh"]')!.click();
      expect(panel.hidden).toBe(false);
      resizeTo(DESKTOP_WIDTH);
      expect(panel.hidden).toBe(false);
      resizeTo(390);
      expect(panel.hidden).toBe(true);
      expect(root.querySelector("[inert]")).toBeNull();
      expect(await workflow.loadGradePlan("tee")).toEqual(prior);
    } finally {
      resizeTo(DESKTOP_WIDTH);
      workflow.close(); vi.unstubAllGlobals();
    }
  }, 45_000);

  it("disposes the phone adapter and its resize listener on unmount and remount", async () => {
    localStorage.clear(); vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openWorkflow("phone-app-remount");
    const first = mount({ projectWorkflow: workflow }); document.body.append(first);
    try {
      const firstImport = phone(first).importButton();
      const firstClicks = countPackageInputClicks(first);
      editChest(first, "108");
      clickId(first, "load-pattern");
      const firstConfirm = first.querySelector<HTMLElement>("#workspace-confirm")!;
      await vi.waitFor(() => expect(firstConfirm.hidden).toBe(false));

      unmountApp();
      expect(phone(first).host()).toBeNull();
      expect(first.classList.contains("phone-workspace-root")).toBe(false);
      firstImport.click();
      expect(firstClicks()).toBe(0);

      // Mounting a second root implicitly unmounts the previous one as well.
      const second = mount({ projectWorkflow: workflow }); document.body.append(second);
      const third = mount({ projectWorkflow: workflow }); document.body.append(third);
      expect(phone(second).host()).toBeNull();
      expect(document.querySelectorAll(".phone-workspace")).toHaveLength(1);
      expect(phone(third).host()).not.toBeNull();

      const revisionNumber = workflow.snapshot.styleRevisions
        .find((record) => record.revisionId === workflow.snapshot.activeStyle.revisionHeadId)!.revisionNumber;
      editChest(third, "109");
      clickId(third, "load-pattern");
      const thirdConfirm = third.querySelector<HTMLElement>("#workspace-confirm")!;
      await vi.waitFor(() => expect(thirdConfirm.hidden).toBe(false));
      resizeTo(390);
      expect(thirdConfirm.hidden).toBe(true);
      resizeTo(DESKTOP_WIDTH);

      clickId(third, "save-pattern");
      await vi.waitFor(() => expect(phone(third).subtitle()).toContain(`Revision ${revisionNumber + 1}`));
      expect(document.querySelectorAll(".phone-workspace")).toHaveLength(1);
    } finally {
      resizeTo(DESKTOP_WIDTH);
      workflow.close(); vi.unstubAllGlobals();
    }
  }, 30_000);
});
