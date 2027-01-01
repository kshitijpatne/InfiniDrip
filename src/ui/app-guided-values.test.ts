// @vitest-environment jsdom
import { makerCall, waitForMaker } from "../../test-support/maker-settled";
import { describe, expect, it, vi } from "vitest";
import {
  mount, clickId, reachExportStage, openProjectWorkflow, IDBFactory, webcrypto, NodeBlob, unmountApp,
  exportSvg, draftTshirt, blockPieces, notchesForRecipeOptions, STANDARD_M, GARMENTS,
  getCaptureFieldDefinitions, createMeasurementCaptureSession, addCaptureReadingForField, productionPackOutput,
} from "./app.test-support";
import { acceptCapturePreset } from "./measurement-capture";
import { recordedValuesNotInDesign } from "./app";

const fieldId = (recipeId: string, inputKey: string): string =>
  getCaptureFieldDefinitions(recipeId).find((definition) => definition.inputKey === inputKey)!.id;
const control = (root: HTMLElement, inputKey: string): HTMLInputElement =>
  root.querySelector<HTMLInputElement>(`#controls-panel input[data-field="${inputKey}"]`)!;
const blocker = (root: HTMLElement): string => root.querySelector("#journey-blocker")?.textContent ?? "";
const useRecorded = (root: HTMLElement): HTMLButtonElement | null =>
  root.querySelector<HTMLButtonElement>("#journey-use-recorded");
const exportButton = (root: HTMLElement, id = "export-svg"): HTMLButtonElement =>
  root.querySelector<HTMLButtonElement>(`#${id}`)!;
const MISMATCH = "Your pattern is not using your reading";

async function chooseGuided(root: HTMLElement): Promise<void> {
  clickId(root, "journey-guided");
  await waitForMaker(() => expect(root.querySelector('[data-action="capture-accept-preset"]')).not.toBeNull());
}

function type(root: HTMLElement, recipeId: string, inputKey: string, value: string, unit?: string): void {
  const id = fieldId(recipeId, inputKey);
  if (unit) {
    const select = root.querySelector<HTMLSelectElement>(`select[data-action="capture-change-unit"][data-field-id="${id}"]`)!;
    select.value = unit;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const input = root.querySelector<HTMLInputElement>(`input[data-action="capture-edit-raw"][data-field-id="${id}"]`)!;
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  root.querySelector<HTMLButtonElement>(`button[data-action="capture-add-reading"][data-field-id="${id}"]`)!.click();
}

/** Accepts the digital preset for every field that is not typed afterwards. */
function acceptPresets(root: HTMLElement, recipeId: string, except: readonly string[]): void {
  for (const definition of getCaptureFieldDefinitions(recipeId)) {
    if (except.includes(definition.inputKey)) continue;
    root.querySelector<HTMLButtonElement>(`[data-action="capture-accept-preset"][data-field-id="${definition.id}"]`)!.click();
  }
}

function recordAll(root: HTMLElement, chest = "111", unit?: string): void {
  acceptPresets(root, "tee", ["chest"]);
  type(root, "tee", "chest", chest, unit);
}

function expectBlocked(root: HTMLElement, label: string): void {
  clickId(root, "journey-step-fit");
  clickId(root, "journey-step-refine");
  expect(blocker(root)).toContain(MISMATCH);
  expect(blocker(root)).toContain(label);
  expect(useRecorded(root)).not.toBeNull();
  expect(root.querySelector<HTMLButtonElement>("#journey-step-output")!.disabled).toBe(true);
  clickId(root, "journey-step-output");
  expect(root.querySelector("#journey-step-output")!.getAttribute("aria-current")).toBeNull();
  for (const button of root.querySelectorAll<HTMLButtonElement>('#export-host button[id^="export-"]')) {
    expect(button.disabled, button.id).toBe(true);
  }
}

function captureDownloads(): Blob[] {
  const downloads: Blob[] = [];
  vi.stubGlobal("Blob", NodeBlob);
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true, value: (blob: Blob) => { downloads.push(blob); return "blob:guided-values"; },
  });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => {} });
  return downloads;
}

type Workflow = Awaited<ReturnType<typeof openProjectWorkflow>>;

async function projectWorkflowFor(name: string): Promise<Workflow> {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  let tick = 0;
  return openProjectWorkflow({
    repositoryOptions: { name: `${name}-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage,
    idFactory: () => webcrypto.randomUUID(),
    now: () => new Date(Date.parse("2026-11-24T06:00:00.000Z") + 1000 * tick++).toISOString(),
  });
}

describe("recorded guided values the design does not hold", () => {
  const session = (() => {
    const base = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", "2026-11-24T00:00:00.000Z");
    return addCaptureReadingForField(base, fieldId("tee", "chest"), {
      id: webcrypto.randomUUID(), rawValue: "43", enteredUnit: "in", provenance: "USER_CAPTURED",
      evidenceStatus: "UNCONFIRMED", sourceLabel: "Synthetic", captureMethod: null, capturedAt: null, measurer: null,
    }, "2026-11-24T00:00:01.000Z");
  })();

  it("compares after the unit conversion applying uses, and ignores values the design does not use", () => {
    expect(recordedValuesNotInDesign(session, "tee", () => 43 * 2.54)).toEqual([]);
    expect(recordedValuesNotInDesign(session, "tee", () => 109.2)).toEqual([fieldId("tee", "chest")]);
    expect(recordedValuesNotInDesign(session, "tee", () => Number.NaN)).toEqual([fieldId("tee", "chest")]);
    expect(recordedValuesNotInDesign(session, "tee", () => undefined)).toEqual([]);
  });
});

describe("guided exports use the recorded values or stay blocked", () => {
  it("blocks every file after Undo, names the field and applies recorded values only on request", async () => {
    localStorage.clear();
    const downloads = captureDownloads();
    const root = mount();
    document.body.append(root);
    await chooseGuided(root);
    recordAll(root);
    expect(blocker(root)).toBe("");
    expect(useRecorded(root)).toBeNull();

    clickId(root, "undo-pattern");
    // Visible on Measure too, and nothing is applied silently.
    expect(blocker(root)).toContain(MISMATCH);
    expect(blocker(root)).toContain("Chest");
    expect(control(root, "chest").value).toBe("100");
    expectBlocked(root, "Chest");
    expect(root.querySelector<HTMLButtonElement>("#journey-next")!.disabled).toBe(true);

    // The correction action returns to Measure and focuses the named field.
    clickId(root, "journey-correction");
    expect((document.activeElement as HTMLElement).dataset.fieldId).toBe(fieldId("tee", "chest"));

    // Redo restores the recorded value; Undo diverges again.
    clickId(root, "redo-pattern");
    expect(blocker(root)).toBe("");
    clickId(root, "undo-pattern");
    clickId(root, "journey-step-refine");

    useRecorded(root)!.focus();
    useRecorded(root)!.click();
    expect(control(root, "chest").value).toBe("111");
    expect(useRecorded(root)).toBeNull();
    expect(blocker(root)).not.toContain(MISMATCH);
    expect(document.activeElement!.getAttribute("aria-current")).toBe("step");
    clickId(root, "journey-step-measure");
    expect(root.querySelector(".measurement-capture-panel__status")!.textContent)
      .toContain("Recorded values applied to the design.");

    reachExportStage(root);
    expect(exportButton(root).disabled).toBe(false);
    exportButton(root).click();
    await vi.waitFor(() => expect(downloads).toHaveLength(1));
    const measurements = { ...STANDARD_M, chest: 111 };
    const tee = GARMENTS.find((garment) => garment.name === "tee")!;
    expect(await downloads[0]!.text()).toBe(exportSvg(
      blockPieces(draftTshirt(measurements, {})), tee.allowances, notchesForRecipeOptions(tee, {}),
    ));
  }, 115_000);

  it("raises no false block for an inch entry and names every differing field", async () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    await chooseGuided(root);
    recordAll(root, "43", "in");
    expect(blocker(root)).toBe("");
    reachExportStage(root);
    expect(exportButton(root).disabled).toBe(false);

    // Editor edits outside the capture panel diverge the design again.
    for (const [key, value] of [["chest", "100"], ["length", "80"]] as const) {
      control(root, key).value = value;
      control(root, key).dispatchEvent(new Event("input", { bubbles: true }));
    }
    expectBlocked(root, "Chest");
    expect(blocker(root)).toContain("readings for");
    expect(blocker(root)).toContain("Length");
    useRecorded(root)!.click();
    expect(control(root, "chest").value).toBe(String(43 * 2.54));
    expect(useRecorded(root)).toBeNull();
    // One Undo reverts the whole apply, which blocks again.
    clickId(root, "undo-pattern");
    expect(blocker(root)).toContain("readings for");
  }, 70_000);

  it("compares garment options as well as measurements", async () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    clickId(root, "garment-woven-shirt");
    await chooseGuided(root);
    const option = getCaptureFieldDefinitions("woven-shirt").find((definition) => definition.inputKind === "option")!;
    const recorded = String(option.defaultValue + option.step);
    acceptPresets(root, "woven-shirt", [option.inputKey]);
    type(root, "woven-shirt", option.inputKey, recorded);
    expect(blocker(root)).toBe("");
    clickId(root, "undo-pattern");
    expect(blocker(root)).toContain(MISMATCH);
    expect(blocker(root)).toContain(option.label);
    useRecorded(root)!.click();
    expect(blocker(root)).toBe("");
    expect(root.querySelector<HTMLInputElement>(`#controls-panel input[data-option="${option.inputKey}"]`)!.value).toBe(recorded);
  }, 245_000);

  it("blocks after Load replaces the recorded design", async () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    clickId(root, "save-pattern");
    await chooseGuided(root);
    recordAll(root);
    reachExportStage(root);
    clickId(root, "load-pattern");
    clickId(root, "workspace-confirm-accept");
    expect(blocker(root)).toContain(MISMATCH);
    expect(useRecorded(root)).not.toBeNull();
    expect(exportButton(root).disabled).toBe(true);
  }, 55_000);

  it("blocks saved readings reopened over an unrecovered design, and holds saved-revision files until Save", async () => {
    const workflow = await projectWorkflowFor("guided-values-reload");
    const outputs = vi.spyOn(productionPackOutput, "createProductionPackOutputs");
    const time = "2026-11-24T06:00:00.000Z";
    const initial = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", time, workflow.snapshot.activeStyle.id);
    const earlier = getCaptureFieldDefinitions("tee").filter((field) => field.inputKey !== "chest")
      .reduce((session, field) => acceptCapturePreset(session, field.id, webcrypto.randomUUID(), time), initial);
    await workflow.saveMeasurementCapture(earlier, []);
    const capture = vi.spyOn(workflow, "saveMeasurementCapture");
    const root = mount({ projectWorkflow: workflow });
    document.body.append(root);
    await chooseGuided(root);
    type(root, "tee", "chest", "111");
    await makerCall(capture);
    const saved = await workflow.loadMeasurementCapture("tee");
    expect(saved?.session.fields.every((field) => field.readings.length === 1)).toBe(true);
    expect(saved?.session.fields.find((field) => field.fieldId === fieldId("tee", "chest"))?.readings[0]?.rawValue).toBe("111");
    await vi.waitFor(() => expect(workflow.snapshot.activeRecovery).not.toBeNull(), { timeout: 10_000 });
    unmountApp();
    root.remove();

    const reopened = mount({ projectWorkflow: workflow });
    document.body.append(reopened);
    const discard = vi.spyOn(workflow, "clearRecovery");
    reopened.querySelector<HTMLButtonElement>("#recovery-discard")!.click();
    await makerCall(discard);
    expect(workflow.snapshot.activeRecovery).toBeNull();
    clickId(reopened, "journey-step-measure");
    await waitForMaker(() => expect(reopened.querySelector("#journey-guided")?.textContent).toBe("Resume guided measurements"));
    await chooseGuided(reopened);
    expect(blocker(reopened)).toContain(MISMATCH);
    expectBlocked(reopened, "Chest");

    const pack = reopened.querySelector<HTMLElement>("#production-pack-host")!;
    const generate = () => pack.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!;
    const packStatus = () => pack.querySelector("[data-production-pack-status]")?.textContent ?? "";
    expect(packStatus()).toContain(MISMATCH);
    expect(generate().disabled).toBe(true);

    // The live design now matches, but the saved revision the files are built from does not.
    useRecorded(reopened)!.click();
    expect(useRecorded(reopened)).toBeNull();
    expect(packStatus()).toContain("Save the style so it holds your reading for");
    expect(packStatus()).toContain("Chest");
    expect(generate().disabled).toBe(true);
    expect(outputs).not.toHaveBeenCalled();

    const save = vi.spyOn(workflow, "saveActiveDesign");
    clickId(reopened, "save-pattern");
    await makerCall(save);
    await vi.waitFor(() => expect(generate().disabled).toBe(false), { timeout: 20_000 });
    expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(111);
    workflow.close();
    localStorage.clear();
  }, 75_000);

  it("does not freeze share files while the design differs from the recorded values", async () => {
    const workflow = await projectWorkflowFor("guided-values-share");
    const revisionId = workflow.snapshot.activeStyle.revisionHeadId!;
    await workflow.beginActiveTechPackReview("Synthetic reviewer", [workflow.snapshot.activeStyle.techPack.cover.styleName.fieldId], revisionId);
    await workflow.approveActiveTechPackReview("Synthetic approver", revisionId);
    // Saved readings from an earlier visit over the approved, unchanged design.
    let session = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", "2026-11-24T05:00:00.000Z",
      workflow.snapshot.activeStyle.id);
    for (const [index, definition] of getCaptureFieldDefinitions("tee").entries()) {
      session = addCaptureReadingForField(session, definition.id, {
        id: webcrypto.randomUUID(), rawValue: definition.inputKey === "chest" ? "111" : String(definition.defaultValue),
        enteredUnit: definition.unit,
        provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
        evidenceStatus: "UNCONFIRMED", sourceLabel: "Synthetic", captureMethod: null, capturedAt: null, measurer: null,
      }, `2026-11-24T05:00:${String(index + 1).padStart(2, "0")}.000Z`);
    }
    await workflow.saveMeasurementCapture(session, []);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const outputs = vi.spyOn(productionPackOutput, "createProductionPackOutputs");
    const root = mount({ projectWorkflow: workflow });
    document.body.append(root);
    await chooseGuided(root);
    expect(blocker(root)).toContain(MISMATCH);

    const details = root.querySelector<HTMLDetailsElement>(".project-manager-details")!;
    if (!details.open) details.querySelector("summary")!.click();
    await vi.waitFor(() => expect(root.querySelector('[data-project-action="freeze-tech-pack-share"]')).not.toBeNull());
    root.querySelector<HTMLButtonElement>('[data-project-action="freeze-tech-pack-share"]')!.click();
    await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain(MISMATCH), { timeout: 20000 });
    expect(outputs).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(workflow.snapshot.exportManifests).toHaveLength(0);
    workflow.close();
    localStorage.clear();
  }, 60_000);
});
