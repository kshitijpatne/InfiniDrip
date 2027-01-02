// @vitest-environment jsdom
// The frozen production package carries the same artwork placement pages as the downloaded Tech Pack:
// the uploaded picture's own bytes embedded once, a page for every size and piece.
import { waitForMaker, makerCall } from "../../test-support/maker-settled";
import { readFileSync } from "node:fs";
import { Blob as NodeBlob } from "node:buffer";
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { openProjectWorkflow } from "./project-workflow";
import { reachExportStage, addCaptureReadingForField, createMeasurementCaptureSession,
  getCaptureFieldDefinitions, gradePlan, gradePlanContext, materializeCustomSizeDesign } from "./app.test-support";
import { openPatternEdit, waitForPatternEdit } from "./pattern-edit.test-support";
import { ARTWORK_CATALOG } from "../surface/artwork-library/catalog";
import { SIZE_PLAN_SAVE_NOTE } from "./view";
import * as gradeRun from "./grade-plan-run";
import { WOVEN_SHIRT, type Block } from "../drafting";
import { defaultStretchFabricForGarment } from "./persist";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const record = ARTWORK_CATALOG[0]!;
const pixels = async () => ({ width: 2, height: 2, data: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 128]) });

// jsdom has no object URLs; the app gives a download's address back a second after the click, which can be after the
// test that made it has ended.
const revokeObjectURL = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");

beforeAll(() => {
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: () => undefined });
});
afterAll(() => {
  if (revokeObjectURL) Object.defineProperty(URL, "revokeObjectURL", revokeObjectURL);
  else Reflect.deleteProperty(URL, "revokeObjectURL");
});

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal("fetch", async () => new Response(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })));
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("frozen production package placement pages", () => {
  it("freezes an all-sizes Tech Pack whose placement pages hold the uploaded picture", async () => {
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `frozen-placement-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-09-27T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow, readArtworkPixels: pixels });
      root.querySelector<HTMLElement>("#welcome-skip")?.click();
      q(root, "#garment-woven-shirt").click();
      q(root, "#journey-step-fit").click();
      const library = q<HTMLDetailsElement>(root, "details.artwork-library");
      library.open = true;
      library.dispatchEvent(new Event("toggle", { bubbles: true }));
      q(root, `[data-artwork-stage-id="${record.assetId}"]`).click();
      q<HTMLInputElement>(root, "#surface-new-role").value = "front";
      q<HTMLInputElement>(root, "#surface-new-width").value = "5";
      q<HTMLInputElement>(root, "#surface-new-height").value = "5";
      q(root, "#surface-add").click();
      q(root, "#save-pattern").click();
      await vi.waitFor(() => expect(q(root, "#project-persistence-state").dataset.state).toBe("saved"), { timeout: 10_000 });
      reachExportStage(root);
      const manager = q<HTMLDetailsElement>(root, ".project-manager-details");
      manager.open = true;
      const freeze = q<HTMLButtonElement>(root, "[data-project-action='freeze-outputs']");
      await vi.waitFor(() => expect(freeze.disabled).toBe(false), { timeout: 10_000 });
      freeze.click();
      await vi.waitFor(() => expect(q(root, "#project-manager-status").textContent).toContain("Copy kept"), { timeout: 30_000 });
      const manifest = workflow.snapshot.exportManifests[0]!;
      const frozen = await workflow.readFrozenArtifact(manifest.manifestId, "whole-run-tech-pack-pdf");
      const pdf = await frozen.artifact.bytes.text();
      expect(pdf).toMatch(/Artwork placement/);
      expect((pdf.match(/\/Subtype \/Image/g) ?? []).length).toBe(2);
      expect(pdf).toContain("5.0 x 5.0 cm");
      // Coming back to Export, the reader says how many copies are kept and when the latest was made.
      reachExportStage(root);
      await waitForMaker(() => expect(q(root, "#export-reader").textContent).toMatch(/Kept copies of the files: 1, the latest /));
    } finally {
      workflow.close();
      root.remove();
    }
  }, 90_000);
});

const planDate = "2026-10-01T12:00:00.000Z";
async function createCustomRunStyle(workflow: Awaited<ReturnType<typeof openProjectWorkflow>>): Promise<void> {
  const source = workflow.snapshot.activeStyle;
  let session = createMeasurementCaptureSession(webcrypto.randomUUID(), "woven-shirt", planDate, source.id);
  for (const definition of getCaptureFieldDefinitions("woven-shirt")) {
    session = addCaptureReadingForField(session, definition.id, {
      id: webcrypto.randomUUID(), rawValue: String(definition.defaultValue), enteredUnit: definition.unit,
      provenance: "PRESET", evidenceStatus: "UNCONFIRMED", sourceLabel: "Digital starting values",
      captureMethod: null, capturedAt: null, measurer: null,
    }, planDate);
  }
  await workflow.loadMeasurementCapture("woven-shirt");
  await workflow.saveMeasurementCapture(session, []);
  await workflow.createCustomSizeStyle("Workshop graded shirt", materializeCustomSizeDesign(source.design, session));
}

async function saveCustomRunPlan(workflow: Awaited<ReturnType<typeof openProjectWorkflow>>, stopAt: "reviewed" | "approved",
  editedBase?: Block): Promise<void> {
  const capture = await workflow.loadMeasurementCapture("woven-shirt");
  const context = await gradePlanContext.createGradePlanContext(workflow.snapshot.project.id, workflow.snapshot.activeStyle, capture!, webcrypto as unknown as Crypto, editedBase);
  if (!context.ok) throw new Error(context.errors.join(" "));
  const targets = context.value.targets.map(({ targetId }) => targetId);
  const created = gradePlan.createGradePlanDraft(context.value.binding, context.value.targets, planDate);
  if (!created.ok) throw new Error(created.errors.join(" "));
  await workflow.saveGradePlan(created.value);
  const drafted = gradePlan.updateGradePlanDraft(created.value, {
    basis: { kind: "user-authored-digital-rule", decision: "Verify declared output sizes", digitalRange: "Base and Tall" },
    declaredRange: "Base and Tall", baseSizeLabel: "Base", sizes: [{ label: "Base", position: 0 }, { label: "Tall", position: 1 }],
    targets: created.value.targets.map((target) => ({ ...target,
      deltas: [{ sizeLabel: "Base", deltaFromBase: 0 }, { sizeLabel: "Tall", deltaFromBase: 0 }] })), exceptions: [],
  }, planDate);
  if (!drafted.ok) throw new Error(drafted.errors.join(" "));
  await workflow.saveGradePlan(drafted.value);
  const reviewed = gradePlan.reviewGradePlan(drafted.value, targets, context.value.binding, planDate);
  if (!reviewed.ok) throw new Error(reviewed.errors.join(" "));
  await workflow.saveGradePlan(reviewed.value);
  if (stopAt === "approved") {
    const approved = gradePlan.approveGradePlan(reviewed.value, targets, context.value.binding, planDate);
    if (!approved.ok) throw new Error(approved.errors.join(" "));
    await workflow.saveGradePlan(approved.value);
  }
}

async function prepareCustomRun(
  workflow: Awaited<ReturnType<typeof openProjectWorkflow>>, root: HTMLElement, stopAt: "reviewed" | "approved" = "approved",
): Promise<void> {
  await createCustomRunStyle(workflow);
  unmountApp();
  mountApp(root, { projectWorkflow: workflow, readArtworkPixels: pixels });
  openPatternEdit(root);
  await waitForPatternEdit(root, "valid");
  const position = q<HTMLInputElement>(root, 'input[data-editor-coordinate][data-editor-axis="x"][data-editor-handle-id*="/control/"]');
  position.value = String(Number(position.value) + 0.01);
  position.dispatchEvent(new Event("change", { bubbles: true }));
  await waitForPatternEdit(root, "valid");
  // The app binds a size plan to the edited base block it drew; bind the fixture to that identical block.
  const observed = vi.spyOn(gradePlanContext, "createGradePlanContext");
  const save = vi.spyOn(workflow, "saveActiveDesign");
  q(root, "#save-pattern").click();
  await makerCall(save);
  await waitForMaker(() => expect(q(root, "#project-persistence-state").dataset.state).toBe("saved"));
  save.mockRestore();
  expect(workflow.snapshot.activeStyle.design.semanticEdits?.operations).toHaveLength(1);
  await waitForMaker(() => expect(observed.mock.calls.some((call) => call[4] !== undefined)).toBe(true));
  const editedBase = observed.mock.calls.find((call) => call[4] !== undefined)![4];
  observed.mockRestore();
  await saveCustomRunPlan(workflow, stopAt, editedBase);
  unmountApp();
  mountApp(root, { projectWorkflow: workflow, readArtworkPixels: pixels });
  await vi.waitFor(() => expect(q(root, ".grade-plan-status").textContent)
    .toBe(stopAt === "approved" ? "Approved size plan" : "Reviewed. Approve it to use it"), { timeout: 20_000 });
}

it("downloads the production pack with placement pages that leave out a picture whose pixels cannot be read", async () => {
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: "unreadable-artwork-pack", factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage, idFactory: () => webcrypto.randomUUID(), now: () => "2026-09-27T12:00:00.000Z",
  });
  const root = document.body.appendChild(document.createElement("div"));
  const captured: Blob[] = [];
  const original = readFileSync("src/surface/artwork-library/assets/" + record.image.filename);
  vi.stubGlobal("fetch", async () => new Response(original, { headers: { "Content-Type": record.image.mimeType } }));
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL(blob: Blob) { captured.push(blob); return "blob:fixture-artwork"; }
    static revokeObjectURL() {}
  });
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  try {
    mountApp(root, { projectWorkflow: workflow, readArtworkPixels: async () => { throw new Error("The picture is damaged."); } });
    q(root, "#welcome-skip")?.click();
    q(root, "#garment-woven-shirt").click();
    q(root, "#journey-step-fit").click();
    const library = q<HTMLDetailsElement>(root, "details.artwork-library");
    library.open = true;
    library.dispatchEvent(new Event("toggle", { bubbles: true }));
    q(root, '[data-artwork-stage-id="' + record.assetId + '"]').click();
    q<HTMLInputElement>(root, "#surface-new-role").value = "front";
    q<HTMLInputElement>(root, "#surface-new-width").value = "5";
    q<HTMLInputElement>(root, "#surface-new-height").value = "5";
    q(root, "#surface-add").click();
    const save = vi.spyOn(workflow, "saveActiveDesign");
    q(root, "#save-pattern").click();
    await makerCall(save);
    await waitForMaker(() => expect(q(root, "#project-persistence-state").dataset.state).toBe("saved"));
    save.mockRestore();
    reachExportStage(root);
    q(root, '[data-production-pack-action="generate"]').click();
    const pdf = '[data-production-pack-download="pdf"]';
    await waitForMaker(() => expect(q<HTMLButtonElement>(root, pdf).disabled).toBe(false));
    q(root, pdf).click();
    await waitForMaker(() => expect(download.mock.contexts.some((anchor) => (anchor as HTMLAnchorElement).download.endsWith("-production-pack.pdf"))).toBe(true));
    const files = captured.filter((blob) => blob.type === "application/pdf");
    const content = await files[files.length - 1]!.text();
    expect(content.startsWith("%PDF-")).toBe(true);
    expect(content).toContain("Artwork placement");
    expect((content.match(/\/Subtype \/Image/g) ?? [])).toHaveLength(0);
  } finally {
    unmountApp();
    workflow.close();
    vi.restoreAllMocks();
  }
}, 120_000);

it("asks for an approved size plan, or a saved pattern, before the reader shows all of a custom style's sizes", async () => {
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: "reader-size-plan", factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage, idFactory: () => webcrypto.randomUUID(), now: () => "2026-09-27T12:00:00.000Z",
  });
  const root = document.body.appendChild(document.createElement("div"));
  try {
    mountApp(root, { projectWorkflow: workflow, readArtworkPixels: pixels });
    q(root, "#welcome-skip")?.click();
    q(root, "#garment-woven-shirt").click();
    const save = vi.spyOn(workflow, "saveActiveDesign");
    q(root, "#save-pattern").click();
    await makerCall(save);
    await waitForMaker(() => expect(q(root, "#project-persistence-state").dataset.state).toBe("saved"));
    save.mockRestore();
    await prepareCustomRun(workflow, root, "reviewed");
    reachExportStage(root);
    expect(q(root, "[data-reader-size-plan-status]").textContent).toBe("Approve a size plan to read the all-sizes Tech Pack.");
    expect(q(root, "[data-reader-size-plan]").textContent).toBe("Open size plan");
    // With an unsaved pattern edit, the reader asks for the save first, whatever the plan's state.
    openPatternEdit(root);
    await waitForPatternEdit(root, "valid");
    const position = q<HTMLInputElement>(root, 'input[data-editor-coordinate][data-editor-axis="x"][data-editor-handle-id*="/control/"]');
    position.value = String(Number(position.value) + 0.02);
    position.dispatchEvent(new Event("change", { bubbles: true }));
    await waitForPatternEdit(root, "valid");
    reachExportStage(root);
    expect(q(root, "[data-reader-size-plan-status]").textContent).toBe(SIZE_PLAN_SAVE_NOTE);
  } finally {
    unmountApp();
    workflow.close();
    vi.restoreAllMocks();
  }
}, 240_000);

it("downloads the production pack with the artwork from the saved Woven shirt with custom sizing", async () => {
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: "saved-artwork-placement", factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage, idFactory: () => webcrypto.randomUUID(), now: () => "2026-09-27T12:00:00.000Z",
  });
  const root = document.body.appendChild(document.createElement("div"));
  const captured: Blob[] = [];
  const original = readFileSync("src/surface/artwork-library/assets/" + record.image.filename);
  vi.stubGlobal("fetch", async () => new Response(original, { headers: { "Content-Type": record.image.mimeType } }));
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL(blob: Blob) { captured.push(blob); return "blob:fixture-artwork"; }
    static revokeObjectURL() {}
  });
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  try {
    mountApp(root, { projectWorkflow: workflow, readArtworkPixels: pixels });
    q(root, "#welcome-skip")?.click();
    q(root, "#garment-woven-shirt").click();
    q(root, "#journey-step-fit").click();
    const library = q<HTMLDetailsElement>(root, "details.artwork-library");
    library.open = true;
    library.dispatchEvent(new Event("toggle", { bubbles: true }));
    q(root, '[data-artwork-stage-id="' + record.assetId + '"]').click();
    q<HTMLInputElement>(root, "#surface-new-role").value = "front";
    q<HTMLInputElement>(root, "#surface-new-width").value = "5";
    q<HTMLInputElement>(root, "#surface-new-height").value = "5";
    q(root, "#surface-add").click();
    const save = vi.spyOn(workflow, "saveActiveDesign");
    q(root, "#save-pattern").click();
    await makerCall(save);
    await waitForMaker(() => expect(q(root, "#project-persistence-state").dataset.state).toBe("saved"));
    save.mockRestore();
    await prepareCustomRun(workflow, root);
    const head = workflow.snapshot.activeStyle.revisionHeadId;
    const revision = workflow.snapshot.styleRevisions.find(({ revisionId }) => revisionId === head)!;
    expect(revision.payload.design.workspace.garment).toBe("woven-shirt");
    reachExportStage(root);
    expect(q(root, "#export-reader").textContent).toContain("Latest saved version: Version " + revision.revisionNumber);
    expect(q(root, "#export-reader").textContent).toContain("Artwork, size Base");
    expect(q(root, "#export-reader").textContent).toContain("The file prints 2 sizes: Base, Tall.");
    q(root, '[data-production-pack-action="generate"]').click();
    const pdf = '[data-production-pack-download="pdf"]';
    await vi.waitFor(() => {
      if (!root.querySelector(pdf)) throw new Error(q(root, "[data-production-pack-status]").textContent ?? "No Pack status");
      expect(q<HTMLButtonElement>(root, pdf).disabled).toBe(false);
    }, { timeout: 30_000 });
    q(root, pdf).click();
    await waitForMaker(() => expect(download.mock.contexts.some((anchor) => (anchor as HTMLAnchorElement).download.endsWith("-r" + revision.revisionNumber + "-production-pack.pdf"))).toBe(true));
    const files = captured.filter((blob) => blob.type === "application/pdf");
    const content = await files[files.length - 1]!.text();
    expect(content.startsWith("%PDF-")).toBe(true);
    expect(content).toContain("Artwork placement");
    expect(content).toContain("5.0 x 5.0 cm");
    expect(content).toContain("Tall");
    expect((content.match(/\/Subtype \/Image/g) ?? [])).toHaveLength(2);
    expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(head);
    // The all-sizes Tech Pack carries each declared size's own placement pages too.
    q(root, "#export-techpack").click();
    await waitForMaker(() => expect(download.mock.contexts.some((anchor) => (anchor as HTMLAnchorElement).download.endsWith("-techpack.pdf"))).toBe(true));
    const sheets = captured.filter((blob) => blob.type === "application/pdf");
    const techPack = await sheets[sheets.length - 1]!.text();
    expect(techPack).toContain("Artwork placement");
    expect(techPack).toContain("Tall");
    expect((techPack.match(/\/Subtype \/Image/g) ?? [])).toHaveLength(2);
  } finally {
    unmountApp();
    workflow.close();
    vi.restoreAllMocks();
  }
}, 240_000);

it("keeps an approved grade reader and all-size files held when Tall fails, then recovers the saved run", async () => {
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: "approved-reader-recovery", factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage, idFactory: () => webcrypto.randomUUID(), now: () => "2026-09-27T12:00:00.000Z",
  });
  const root = document.body.appendChild(document.createElement("div"));
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  const standard = gradeRun.evaluateGradePlanRun;
  let mode: "detailed" | "generic" | null = "detailed";
  const evaluate = vi.spyOn(gradeRun, "evaluateGradePlanRun").mockImplementation((recipe, measurements, options, plan, context, adjust) => {
    if (plan?.status !== "approved" || mode === null) return standard(recipe, measurements, options, plan, context, adjust);
    const checked = standard(recipe, measurements, options, plan, context, (size, _values, _sizeOptions, block) => {
      if (size.label === "Tall") throw new Error("The sleeve cannot be drafted at these measurements.");
      return { block, issues: [] };
    });
    return mode === "detailed" ? checked : { ...checked, issues: [] };
  });
  try {
    const seed = workflow.snapshot.activeStyle.design;
    await workflow.saveActiveDesign({ ...seed, workspace: {
      ...seed.workspace, garment: "woven-shirt", targetStyle: WOVEN_SHIRT.styles[0]!.name,
      stretchFabric: defaultStretchFabricForGarment("woven-shirt"),
    } });
    await createCustomRunStyle(workflow);
    await saveCustomRunPlan(workflow, "approved");
    const head = workflow.snapshot.activeStyle.revisionHeadId;
    const show = async (): Promise<void> => {
      unmountApp();
      mountApp(root, { projectWorkflow: workflow, readArtworkPixels: pixels });
      await waitForMaker(() => expect(q(root, ".grade-plan-status").textContent).toBe("Approved size plan"));
      reachExportStage(root);
      expect(q(root, "[data-stage-state=active]").id, root.querySelector("#journey-blocker")?.textContent ?? undefined).toBe("journey-step-output");
    };
    const chooseTall = (): void => {
      const size = q<HTMLSelectElement>(root, "#export-size");
      expect([...size.options].map((option) => option.text)).toEqual(["One size", "Base", "Tall"]);
      size.value = "Tall";
      size.dispatchEvent(new Event("change", { bubbles: true }));
      expect(size.value).toBe("Tall");
    };
    for (const [fault, message] of [
      ["detailed", "Tall: The sleeve cannot be drafted at these measurements."],
      ["generic", "Check each size before reading the all-sizes Tech Pack."],
    ] as const) {
      mode = fault;
      await show();
      expect(q(root, "[data-reader-size-plan-status]").textContent).toBe(message);
      expect(q<HTMLButtonElement>(root, "#export-techpack").disabled).toBe(true);
      expect(root.querySelector("#export-reader table")).toBeNull();
      if (fault === "detailed") {
        q<HTMLDetailsElement>(root, "#export-reader").open = true;
        chooseTall();
        expect(q<HTMLButtonElement>(root, "#export-svg").disabled).toBe(true);
        expect(q(root, "[data-reader-size-plan-status]").textContent).toBe(message);
      }
      expect(download).not.toHaveBeenCalled();
      q(root, "[data-reader-size-plan]").click();
      expect(document.activeElement?.id).toBe("grade-plan-title");
    }
    evaluate.mockRestore();
    await show();
    expect(q(root, "#export-reader").textContent).toContain("The file prints 2 sizes: Base, Tall.");
    expect(q<HTMLButtonElement>(root, "#export-techpack").disabled).toBe(false);
    chooseTall();
    expect(q<HTMLButtonElement>(root, "#export-svg").disabled).toBe(false);
    expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(head);
  } finally {
    unmountApp();
    workflow.close();
    vi.restoreAllMocks();
  }
}, 240_000);
