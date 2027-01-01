// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  mount, clickId, reachExportStage, openProjectWorkflow, IDBFactory, webcrypto,
  getCaptureFieldDefinitions,
} from "./app.test-support";

import { acceptCapturePreset, createMeasurementCaptureSession } from "./measurement-capture";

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

const fieldId = (recipeId: string, inputKey: string): string =>
  getCaptureFieldDefinitions(recipeId).find((definition) => definition.inputKey === inputKey)!.id;
const rawEntry = (root: HTMLElement, id: string): HTMLInputElement =>
  root.querySelector<HTMLInputElement>(`input[data-action="capture-edit-raw"][data-field-id="${id}"]`)!;
const enter = (root: HTMLElement, id: string, value: string): void => {
  const input = rawEntry(root, id);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
const add = (root: HTMLElement, id: string): void => {
  root.querySelector<HTMLButtonElement>(`button[data-action="capture-add-reading"][data-field-id="${id}"]`)!.click();
};
const acceptAll = (root: HTMLElement, recipeId: string, except?: string): void => {
  for (const definition of getCaptureFieldDefinitions(recipeId)) {
    if (definition.id === except) continue;
    root.querySelector<HTMLButtonElement>(`[data-action="capture-accept-preset"][data-field-id="${definition.id}"]`)!.click();
  }
};
const back = (root: HTMLElement) => root.querySelector<HTMLButtonElement>("#journey-editor");
const notice = (root: HTMLElement): string => root.querySelector(".g03-route-return [role='status']")?.textContent ?? "";
const controls = (root: HTMLElement) => root.querySelector<HTMLElement>("#controls-panel")!;
const chestControl = (root: HTMLElement) =>
  root.querySelector<HTMLInputElement>('#controls-panel input[data-field="chest"]')!;
const blocker = (root: HTMLElement): string => root.querySelector("#journey-blocker")?.textContent ?? "";
const packStatus = (root: HTMLElement): string =>
  root.querySelector("#production-pack-host [data-production-pack-status]")?.textContent ?? "";
const generate = (root: HTMLElement): HTMLButtonElement =>
  root.querySelector<HTMLButtonElement>('#production-pack-host [data-production-pack-action="generate"]')!;

async function chooseGuided(root: HTMLElement): Promise<void> {
  clickId(root, "journey-guided");
  await vi.waitFor(() => expect(root.querySelector('[data-action="capture-accept-preset"]')).not.toBeNull(), { timeout: 10_000 });
}

describe("leaving guided capture", () => {
  it("returns to the standard editor with an incomplete route, keeping readings and unfinished entries", async () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    expect(back(root)).toBeNull();
    await chooseGuided(root);
    const chest = fieldId("tee", "chest");
    const length = fieldId("tee", "length");
    enter(root, chest, "111");
    add(root, chest);
    enter(root, length, "7");
    expect(controls(root).style.display).toBe("none");
    expect(blocker(root)).not.toBe("");

    back(root)!.focus();
    back(root)!.click();
    expect(back(root)).toBeNull();
    expect(root.querySelector(".measurement-capture-panel")).toBeNull();
    expect(controls(root).style.display).toBe("");
    expect(chestControl(root).value).toBe("111");
    expect(notice(root)).toBe("Using the values in the editor. Your guided readings are kept.");
    expect(blocker(root)).toBe("");
    expect(document.activeElement!.id).toBe("journey-guided");

    // Editor values apply, even where they differ from the kept reading.
    chestControl(root).value = "104";
    chestControl(root).dispatchEvent(new Event("input", { bubbles: true }));
    reachExportStage(root);
    expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(false);
    expect(notice(root)).toBe("");

    clickId(root, "journey-step-measure");
    await chooseGuided(root);
    expect(root.querySelector(".measurement-capture-panel")!.textContent).toContain("“111”");
    expect(rawEntry(root, length).value).toBe("7");
    // Returning applies nothing by itself.
    expect(chestControl(root).value).toBe("104");
  }, 35_000);

  it("offers the way back on later stages too, and focuses that stage afterwards", async () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    await chooseGuided(root);
    clickId(root, "journey-step-fit");
    expect(back(root)).not.toBeNull();
    back(root)!.click();
    expect(notice(root)).not.toBe("");
    expect(document.activeElement!.id).toBe("journey-step-fit");
    clickId(root, "garment-skirt");
    expect(notice(root)).toBe("");
  }, 20_000);

  it("drops the return notice when another style is loaded", async () => {
    const workflow = await projectWorkflowFor("guided-return-notice");
    const root = mount({ projectWorkflow: workflow });
    document.body.append(root);
    await chooseGuided(root);
    back(root)!.click();
    expect(notice(root)).not.toBe("");
    const details = root.querySelector<HTMLDetailsElement>(".project-manager-details")!;
    if (!details.open) details.querySelector("summary")!.click();
    await vi.waitFor(() => expect(root.querySelector('[data-project-action="create"]')).not.toBeNull());
    const name = root.querySelector<HTMLInputElement>("#project-style-name")!;
    name.value = "Second style";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    root.querySelector<HTMLButtonElement>('[data-project-action="create"]')!.click();
    await vi.waitFor(() => expect(workflow.snapshot.styles).toHaveLength(2), { timeout: 15_000 });
    await vi.waitFor(() => expect(notice(root)).toBe(""));
    workflow.close();
    localStorage.clear();
  }, 60_000);

  it("writes a pending entry at once so it is stored before any reload", async () => {
    const workflow = await projectWorkflowFor("guided-return-pending");
    const save = vi.spyOn(workflow, "saveMeasurementCapture");
    const root = mount({ projectWorkflow: workflow });
    document.body.append(root);
    await chooseGuided(root);
    const chest = fieldId("tee", "chest");
    enter(root, chest, "111");
    expect(save).not.toHaveBeenCalled();
    back(root)!.click();
    // The debounce is flushed synchronously with the click, not left to its timer.
    await Promise.resolve();
    expect(save).toHaveBeenCalledTimes(1);
    await chooseGuided(root);
    expect(rawEntry(root, chest).value).toBe("111");
    workflow.close();
    localStorage.clear();
  }, 30_000);

  it("keeps unsaved readings and retries when their write failed", async () => {
    const workflow = await projectWorkflowFor("guided-return-failed");
    const save = vi.spyOn(workflow, "saveMeasurementCapture").mockRejectedValueOnce(new Error("Synthetic storage failure."));
    const root = mount({ projectWorkflow: workflow });
    document.body.append(root);
    await chooseGuided(root);
    const chest = fieldId("tee", "chest");
    enter(root, chest, "111");
    add(root, chest);
    back(root)!.click();
    await vi.waitFor(() => expect(root.querySelector("#project-persistence-state")!.textContent).toBe("Synthetic storage failure."));
    await chooseGuided(root);
    expect(root.querySelector(".measurement-capture-panel")!.textContent).toContain("“111”");
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    await vi.waitFor(async () => {
      const stored = await workflow.loadMeasurementCapture("tee");
      expect(stored?.session.fields.find((field) => field.fieldId === chest)?.readings).toHaveLength(1);
    });
    workflow.close();
    localStorage.clear();
  }, 30_000);
});

describe("recorded values the current design does not use", () => {
  it("does not block on options the chosen starting design excludes, before or after Save", async () => {
    const workflow = await projectWorkflowFor("guided-return-excluded");
    const root = mount({ projectWorkflow: workflow });
    document.body.append(root);
    const entryId = "fitted-princess-tee-digital-v1";
    root.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${entryId}"]`)!.click();
    root.querySelector<HTMLButtonElement>("#template-apply")!.click();
    await chooseGuided(root);
    acceptAll(root, "fitted");
    expect(blocker(root)).not.toContain("Your pattern is not using");
    expect(root.querySelector("#journey-use-recorded")).toBeNull();

    // The saved revision is still the Tee: only values this design uses are named.
    const excluded = getCaptureFieldDefinitions("fitted")
      .filter((definition) => ["dartIntake", "bustApexHorizontal", "bustApexVertical"].includes(definition.inputKey));
    expect(excluded).toHaveLength(3);
    expect(packStatus(root)).toContain("Save the style so it holds your readings for Chest");
    for (const definition of excluded) expect(packStatus(root)).not.toContain(definition.label);

    clickId(root, "save-pattern");
    await vi.waitFor(() => expect(generate(root).disabled).toBe(false), { timeout: 20_000 });
    workflow.close();
    localStorage.clear();
  }, 120_000);

  it("holds saved-revision files for an unsaved garment change or a differing saved option", async () => {
    const workflow = await projectWorkflowFor("guided-return-saved-option");
    const root = mount({ projectWorkflow: workflow });
    document.body.append(root);
    clickId(root, "garment-woven-shirt");
    await chooseGuided(root);
    const definitions = getCaptureFieldDefinitions("woven-shirt");
    const option = definitions.find((definition) => definition.inputKind === "option")!;
    acceptAll(root, "woven-shirt", option.id);
    enter(root, option.id, String(option.defaultValue + option.step));
    add(root, option.id);
    // The saved revision is still the Tee, so none of the shirt readings are in it.
    expect(packStatus(root)).toContain("Save the style so it holds your readings for");
    expect(packStatus(root)).toContain(option.label);
    expect(generate(root).disabled).toBe(true);

    clickId(root, "save-pattern");
    await vi.waitFor(() => expect(generate(root).disabled).toBe(false), { timeout: 20_000 });

    // Selecting a newer option reading leaves only that saved option behind.
    enter(root, option.id, String(option.defaultValue + 2 * option.step));
    add(root, option.id);
    root.querySelectorAll<HTMLButtonElement>(`[data-action="capture-select-reading"][data-field-id="${option.id}"]`)[1]!.click();
    expect(packStatus(root)).toContain(`Save the style so it holds your reading for ${option.label}.`);
    expect(generate(root).disabled).toBe(true);
    workflow.close();
    localStorage.clear();
  }, 240_000);

  it("reads an option the saved design never stored as its default", async () => {
    const workflow = await projectWorkflowFor("guided-return-default-option");
    const root = mount({ projectWorkflow: workflow });
    document.body.append(root);
    clickId(root, "garment-woven-shirt");
    clickId(root, "save-pattern");
    await vi.waitFor(() => expect(workflow.snapshot.activeStyle.design.workspace.garment).toBe("woven-shirt"),
      { timeout: 20_000 });
    const definitions = getCaptureFieldDefinitions("woven-shirt");
    const option = definitions.find((definition) => definition.inputKind === "option")!;
    expect(workflow.snapshot.activeStyle.design.garmentOptions["woven-shirt"]?.[option.inputKey]).toBeUndefined();
    await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state).toBe("saved"), { timeout: 10_000 });
    // Arrive with earlier preset readings already stored. Only the missing option needs a new entry.
    const timestamp = "2026-11-24T06:00:00.000Z";
    const initial = createMeasurementCaptureSession(webcrypto.randomUUID(), "woven-shirt", timestamp, workflow.snapshot.activeStyle.id);
    const readings = definitions.filter(({ id }) => id !== option.id).reduce((session, field) =>
      acceptCapturePreset(session, field.id, webcrypto.randomUUID(), timestamp), initial);
    await workflow.saveMeasurementCapture(readings, []);
    clickId(root, "journey-step-measure");
    await chooseGuided(root);
    expect(generate(root).disabled).toBe(true);
    root.querySelector<HTMLButtonElement>('[data-action="capture-accept-preset"][data-field-id="' + option.id + '"]')!.click();
    expect(packStatus(root)).not.toContain("does not hold");
    expect(generate(root).disabled).toBe(false);
    workflow.close();
    localStorage.clear();
  }, 90_000);
});
