// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Blob as NodeBlob, File as NodeFile } from "node:buffer";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";
import { GARMENTS, STANDARD_M, TANK, TANK_RACERBACK_BACK_CUT_IN_OPTION_ID, TANK_RACERBACK_ENTRY_ID, TEE_RAGLAN } from "../drafting";
import {
  BRAND_PROFILE_PROJECT_RECORD_VERSION,
  CUSTOM_ONE_SIZE_MODE,
  CUSTOM_STYLE_RECORD_VERSION,
  migrateLegacySaveFile,
  projectScenarios,
  type SavedDesign,
  type StyleRecord,
} from "./project-records";
import { serialize } from "./persist";
import { ProjectManager, recoveryPayloadOrNull } from "./project-manager";
import type { LoadedProject } from "./project-repository";
import type { ProjectWorkflow, TechPackShareFreezeInput } from "./project-workflow";
import { openProjectWorkflow } from "./project-workflow";
import type { ArtworkAssetStore, StoredArtworkAsset } from "../surface/artwork-store";
import type { InspectedArtworkFile } from "../surface/artwork-file";
import { BRAND_PROFILE_RECORD_VERSION, type BrandProfileRecord } from "./brand-profile-records";
import { createProjectPackage, PROJECT_PACKAGE_MAX_ASSETS, readProjectPackage } from "./project-package";
import { createFieldObservationRecord } from "./field-provenance";
import { starterEntryById, starterOriginForEntry } from "./starter-registry";
import * as techPackT02Validation from "./tech-pack-t02-validation";
import * as techPackOperationReconciliation from "./tech-pack-operation-reconciliation";
import { emptyTechPackPomRecordSet } from "./tech-pack-sample-qa-records";
import {
  TECH_PACK_OPERATION_MAX_RECORDS,
  emptyTechPackOperationRecordSetV2,
  unresolvedTechPackOperation,
} from "./tech-pack-operation-records";
import { TECH_PACK_SHARE_ARTIFACTS } from "./tech-pack-sharing";
import { EMPTY_COVER_ACTION, EMPTY_COVER_REASON } from "./tech-pack-screen-text";
import { bindTechPackToRevision, createEmptyTechPackRecord, type TechPackRecord } from "./tech-pack-records";
import type { CollectionRecord } from "./collection-records";
import { createBlankScenarioRecord, type ScenarioRecord } from "./scenario-records";

const TIME = "2026-09-24T16:00:00.000Z";
const PROJECT_ID = "a02b8322-8f57-46bb-9d16-16ac1fcf6811";
const STYLE_ID = "b53a1a03-ea2e-4c4f-82dc-14ac86a29895";
const STYLE_TWO_ID = "e8ff457f-982e-4b50-a12b-74bc5cc8fdd4";
let techPackDatabaseSerial = 0;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

async function techPackHarness(options: {
  readonly techPackIdFactory?: () => string;
  readonly confirm?: (message: string) => boolean | Promise<boolean>;
  readonly canFreezeOutputs?: () => boolean;
  readonly hasPendingDesignSave?: () => boolean;
  readonly getFreezeBlocker?: () => string | null;
  readonly getTechPackShareOutput?: (revisionId: string, workflow: ProjectWorkflow) => Promise<TechPackShareFreezeInput | null>;
  readonly packageNow?: () => string;
  readonly artworkStore?: ArtworkAssetStore;
  readonly inspectAsset?: (file: File) => Promise<InspectedArtworkFile>;
  readonly initialBrandProfile?: BrandProfileRecord;
} = {}) {
  let sequence = 0;
  const ids = [PROJECT_ID, STYLE_ID];
  const fallback = (): string => `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`;
  const workflow = await openProjectWorkflow({
    repositoryOptions: {
      name: `project-manager-t01-${++techPackDatabaseSerial}`,
      factory: new IDBFactory(),
      crypto: webcrypto as unknown as Crypto,
    },
    storage: { getItem: () => null },
    idFactory: () => ids.shift() ?? fallback(),
    now: () => TIME,
    ...(options.artworkStore ? { artworkStore: options.artworkStore } : {}),
  });
  if (options.initialBrandProfile) await workflow.saveBrandProfile(options.initialBrandProfile);
  const host = document.createElement("div");
  document.body.append(host);
  let currentDesign: SavedDesign | null = workflow.snapshot.activeStyle.design;
  let unsavedChanges = false;
  const onStyleLoaded = vi.fn();
  const setBusy = vi.fn<(busy: boolean) => void>();
  const manager = new ProjectManager({
    host,
    workflow,
    getCurrentDesign: () => currentDesign,
    getBlankDesign: () => workflow.snapshot.activeStyle.design,
    hasUnsavedChanges: () => unsavedChanges,
    onStyleLoaded,
    setBusy,
    canFreezeOutputs: options.canFreezeOutputs ?? (() => true),
    ...(options.hasPendingDesignSave ? { hasPendingDesignSave: options.hasPendingDesignSave } : {}),
    getFrozenOutputSet: () => null,
    ...(options.artworkStore ? { artworkStore: options.artworkStore } : {}),
    ...(options.inspectAsset ? { inspectAsset: options.inspectAsset } : {}),
    ...(options.getTechPackShareOutput ? {
      getTechPackShareOutput: (revisionId: string) => options.getTechPackShareOutput!(revisionId, workflow),
    } : {}),
    ...(options.techPackIdFactory ? { techPackIdFactory: options.techPackIdFactory } : {}),
    ...(options.confirm ? { confirm: options.confirm } : {}),
    ...(options.getFreezeBlocker ? { getFreezeBlocker: options.getFreezeBlocker } : {}),
    ...(options.packageNow ? { packageOptions: { now: options.packageNow } } : {}),
  });
  host.querySelector<HTMLDetailsElement>(".project-manager-details")!.querySelector("summary")!.click();
  await vi.waitFor(() => expect(host.querySelector(".t01-editor")).not.toBeNull());
  return {
    workflow,
    host,
    manager,
    onStyleLoaded,
    setBusy,
    setCurrentDesign: (design: SavedDesign | null) => { currentDesign = design; },
    setUnsavedChanges: (value: boolean) => { unsavedChanges = value; },
    close: () => {
      workflow.close();
      host.remove();
      document.querySelector("#project-operation-cancel")?.remove();
    },
  };
}

/**
 * Runs one specification save and resolves when the Project Manager's own busy cycle for it
 * ends: setBusy(true) from the operation it started, then the setBusy(false) that follows.
 * Armed before the click so the cycle cannot be missed; a false before the true is ignored.
 */
async function awaitSpecificationSave(
  state: { readonly setBusy: { mockImplementation(implementation: (busy: boolean) => void): unknown } },
  click: () => void,
): Promise<void> {
  let started = false;
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => { finish = resolve; });
  state.setBusy.mockImplementation((busy) => {
    if (busy) started = true;
    else if (started) finish();
  });
  try {
    click();
    await finished;
    expect(started).toBe(true);
  } finally {
    state.setBusy.mockImplementation(() => undefined);
  }
}

function editT01Field(host: HTMLElement, fieldId: string, property: string, value: string): void {
  const control = host.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    `[data-t01-field-id="${fieldId}"][data-t01-field-property="${property}"]`,
  );
  if (!control) throw new Error(`Missing T01 control ${fieldId}.${property}`);
  control.value = value;
  const type = control instanceof HTMLSelectElement ? "change" : "input";
  control.dispatchEvent(new Event(type, { bubbles: true }));
}

function clickT01Action(host: HTMLElement, action: string, forceDisabled = false): void {
  const button = host.querySelector<HTMLButtonElement>(`[data-t01-action="${action}"]`);
  if (!button) throw new Error(`Missing T01 action ${action}`);
  if (forceDisabled) button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  else button.click();
}

function editCollectionField(host: HTMLElement, selector: string, value: string): void {
  const control = host.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(selector);
  if (!control) throw new Error(`Missing collection control ${selector}`);
  control.value = value;
  const type = control instanceof HTMLSelectElement ? "change" : "input";
  control.dispatchEvent(new Event(type, { bubbles: true }));
}

function editScenarioField(host: HTMLElement, selector: string, value: string): void {
  const control = host.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(selector);
  if (!control) throw new Error(`Missing scenario control ${selector}`);
  control.value = value;
  const type = control instanceof HTMLSelectElement ? "change" : "input";
  control.dispatchEvent(new Event(type, { bubbles: true }));
}

function clickCollectionAction(host: HTMLElement, action: string, selector = ""): void {
  const button = host.querySelector<HTMLButtonElement>(`[data-collection-action="${action}"]${selector}`);
  if (!button) throw new Error(`Missing collection action ${action}${selector}`);
  button.click();
}

let scenarioFixtureSerial = 0;

function scenarioFixtureId(): string {
  return `79000000-0000-4000-8000-${String(++scenarioFixtureSerial).padStart(12, "0")}`;
}

async function saveScenarioFixtureCollection(
  state: Awaited<ReturnType<typeof techPackHarness>>,
  variantCount = 2,
): Promise<CollectionRecord> {
  const { host, workflow } = state;
  clickT01Action(host, "add-colorway");
  const sourceColorwayId = host.querySelector<HTMLElement>("[data-t01-colorway]")?.dataset.t01Colorway;
  if (!sourceColorwayId) throw new Error("The saved Tech Pack does not expose a colorway for the scenario fixture.");
  const previousRevisionId = workflow.snapshot.activeStyle.revisionHeadId;
  host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!.click();
  await vi.waitFor(() => expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(previousRevisionId), { timeout: 10_000 });

  const style = workflow.snapshot.activeStyle;
  const colorwayId = scenarioFixtureId();
  const sizeIds = variantCount === 2
    ? ["M", "L"]
    : Array.from({ length: variantCount }, (_, index) => `SIZE-${index + 1}`);
  const variants = sizeIds.map((sizeId) => ({
    id: scenarioFixtureId(),
    skuCode: `TEE-${sizeId}-INK`,
    sizeId,
    colorwayId,
  }));
  const collection: CollectionRecord = {
    schemaVersion: 1,
    id: scenarioFixtureId(),
    projectId: workflow.snapshot.project.id,
    name: "Scenario fixture collection",
    createdAt: TIME,
    updatedAt: TIME,
    revision: 1,
    skus: [{
      id: scenarioFixtureId(),
      code: "TEE-CORE",
      name: "Core tee",
      styleId: style.id,
      styleRevisionId: style.revisionHeadId!,
      sizePlan: { id: scenarioFixtureId(), name: "Core sizes", sizeIds },
      colorways: [{ id: colorwayId, name: "Ink", sourceColorwayId }],
      variants,
    }],
    sharedMaterialGroups: [],
  };
  await workflow.saveCollections([collection]);
  state.manager.refresh();
  return collection;
}

function scenarioWithInputRowCount(scenario: ScenarioRecord, totalRows: number): ScenarioRecord {
  const nonUnitRows = scenario.prices.length + scenario.costs.length + scenario.moqs.length + scenario.capacityDelivery.length;
  const unitCount = totalRows - nonUnitRows;
  const unitTemplate = scenario.units[0];
  if (!unitTemplate || unitCount < 0) throw new Error("Scenario fixture cannot reach the requested input-row count.");
  return {
    ...scenario,
    units: Array.from({ length: unitCount }, (_, index) => ({
      ...unitTemplate,
      id: scenarioFixtureId(),
      variantId: "unresolved-" + scenario.id + "-" + index,
    })),
  };
}

function clickT02Action(host: HTMLElement, action: string, roundId?: string): void {
  const suffix = roundId ? `[data-t02-round-id="${roundId}"]` : "";
  const button = host.querySelector<HTMLButtonElement>(`[data-t02-action="${action}"]${suffix}`);
  if (!button) throw new Error(`Missing T02 action ${action}`);
  button.click();
}

function clickT03Action(host: HTMLElement, action: string, operationId?: string): void {
  const suffix = operationId ? `[data-t03-operation-id="${operationId}"]` : "";
  const button = host.querySelector<HTMLButtonElement>(`[data-t03-action="${action}"]${suffix}`);
  if (!button) throw new Error(`Missing T03 action ${action}`);
  button.click();
}

function editT02Control(host: HTMLElement, selector: string, value: string): void {
  const control = host.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(selector);
  if (!control) throw new Error(`Missing T02 control ${selector}`);
  control.value = value;
  const type = control instanceof HTMLSelectElement ? "change" : "input";
  control.dispatchEvent(new Event(type, { bubbles: true }));
}

function loadedProject(): LoadedProject {
  const result = migrateLegacySaveFile({
    json: serialize(STANDARD_M, "#3A4150"), projectId: PROJECT_ID, styleId: STYLE_ID, migratedAt: TIME,
  });
  if (!result.ok) throw new Error(result.error);
  const second = { ...result.value.style, id: STYLE_TWO_ID, name: "Second style" };
  const project = { ...result.value.project, styleIds: [STYLE_ID, STYLE_TWO_ID] };
  return {
    project,
    styles: [result.value.style, second],
    activeStyle: result.value.style,
    activeRecovery: null,
    fieldObservations: [
      createFieldObservationRecord(result.value.style, TIME, "existing-local-style"),
      createFieldObservationRecord(second, TIME, "existing-local-style"),
    ],
    styleRevisions: [],
    exportManifests: [],
  };
}

function memoryArtworkStore(initial: readonly StoredArtworkAsset[] = []): {
  readonly store: ArtworkAssetStore;
  readonly assets: Map<string, StoredArtworkAsset>;
} {
  const assets = new Map(initial.map((asset) => [asset.assetId, asset]));
  return {
    assets,
    store: {
      put: vi.fn(async (asset) => { assets.set(asset.assetId, asset); }),
      get: vi.fn(async (assetId) => assets.get(assetId) ?? null),
      remove: vi.fn(async (assetId) => { assets.delete(assetId); }),
    },
  };
}

async function prepareSavedPaletteAssignment(
  state: Awaited<ReturnType<typeof techPackHarness>>,
  colorId: string,
  assignmentId: string,
): Promise<HTMLButtonElement> {
  const { host, workflow } = state;
  clickT01Action(host, "add-colorway");
  clickT01Action(host, "add-fabric");
  host.querySelector<HTMLSelectElement>("[data-t01-new-bom-material]")!.value = "80000000-0000-4000-8000-000000000002";
  clickT01Action(host, "add-bom-row");
  const colorway = host.querySelector<HTMLElement>('[data-t01-colorway="80000000-0000-4000-8000-000000000001"]')!;
  colorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-row]")!.value = "80000000-0000-4000-8000-000000000003";
  colorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-material]")!.value = "80000000-0000-4000-8000-000000000002";
  clickT01Action(host, "add-assignment");
  const initialRevision = workflow.snapshot.activeStyle.techPack.revisionNumber;
  host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!.click();
  await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBeGreaterThan(initialRevision), { timeout: 10_000 });
  expect(workflow.snapshot.activeStyle.techPack.colorways.flatMap((entry) => entry.assignments)
    .some((entry) => entry.id === assignmentId)).toBe(true);

  const colorSelect = host.querySelector<HTMLSelectElement>("[data-brand-profile-color-selection]")!;
  colorSelect.value = colorId;
  colorSelect.dispatchEvent(new Event("change", { bubbles: true }));
  const assignmentSelect = host.querySelector<HTMLSelectElement>("[data-brand-profile-assignment-selection]")!;
  assignmentSelect.value = assignmentId;
  assignmentSelect.dispatchEvent(new Event("change", { bubbles: true }));
  const apply = host.querySelector<HTMLButtonElement>('[data-brand-profile-action="apply-color"]')!;
  await vi.waitFor(() => expect(apply.disabled).toBe(false));
  return apply;
}

function selectArtworkFiles(input: HTMLInputElement, files: readonly File[]): void {
  Object.defineProperty(input, "files", { configurable: true, value: files });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function harness(
  initialStatusMessage?: string,
  getFreezeBlocker?: () => string | null,
  confirm?: (message: string) => boolean | Promise<boolean>,
) {
  const initial = loadedProject();
  let snapshot = initial;
  const second = { ...initial.styles[1], archivedAt: null };
  const loadedSecond: LoadedProject = {
    project: { ...initial.project, activeStyleId: STYLE_TWO_ID },
    styles: [initial.styles[0], second], activeStyle: second,
    activeRecovery: { schemaVersion: 2, styleId: STYLE_TWO_ID, payload: {} } as LoadedProject["activeRecovery"],
    fieldObservations: initial.fieldObservations,
    styleRevisions: [],
    exportManifests: [],
  };
  const workflow = {
    get snapshot() { return snapshot; },
    createStyle: vi.fn(async (name: string) => {
      const created = { ...second, name };
      snapshot = { ...loadedSecond, styles: [initial.styles[0], created], activeStyle: created };
      return snapshot;
    }),
    renameActiveStyle: vi.fn(async (name: string) => {
      const renamed = { ...snapshot.activeStyle, name };
      snapshot = { ...snapshot, styles: snapshot.styles.map((style) => style.id === renamed.id ? renamed : style), activeStyle: renamed };
      return snapshot;
    }),
    reload: vi.fn(async () => { snapshot = loadedSecond; return snapshot; }),
    switchStyle: vi.fn(async (id: string) => { snapshot = id === STYLE_ID ? initial : loadedSecond; return snapshot; }),
    archiveStyle: vi.fn(async () => {
      const archived = { ...initial.styles[1], archivedAt: TIME };
      snapshot = { ...initial, styles: [initial.styles[0], archived] };
      return { ...snapshot, styles: [initial.styles[0]] };
    }),
    restoreStyle: vi.fn(async () => {
      snapshot = { ...loadedSecond, styles: [initial.styles[0]] };
      return snapshot;
    }),
  } as unknown as ProjectWorkflow;
  const host = document.createElement("div");
  document.body.append(host);
  const setBusy = vi.fn();
  const onStyleLoaded = vi.fn();
  let currentDesign: SavedDesign | null = initial.activeStyle.design;
  let unsavedChanges = true;
  const manager = new ProjectManager({
    host,
    workflow,
    getCurrentDesign: () => currentDesign,
    getBlankDesign: () => initial.activeStyle.design,
    hasUnsavedChanges: () => unsavedChanges,
    onStyleLoaded,
    setBusy,
    initialStatusMessage,
    getFreezeBlocker,
    ...(confirm ? { confirm } : {}),
  });
  return {
    host, manager, workflow, setBusy, onStyleLoaded,
    setCurrentDesign: (value: SavedDesign | null) => { currentDesign = value; },
    setUnsavedChanges: (value: boolean) => { unsavedChanges = value; },
    setSnapshot: (value: LoadedProject) => { snapshot = value; },
  };
}

async function clickAndSettle(host: HTMLElement, selector: string): Promise<void> {
  host.querySelector<HTMLButtonElement>(selector)!.click();
  await vi.waitFor(() => expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent).not.toBe("Saving the style change…"));
}

/**
 * For an action that first awaits the draft confirmation: the operation starts a microtask after the click, so the
 * status can still be the old one when the click returns. Wait for the operation itself to start (`started`),
 * then for its busy cycle to finish.
 */
async function clickAndSettleWhenStarted(host: HTMLElement, selector: string, started: () => void): Promise<void> {
  host.querySelector<HTMLButtonElement>(selector)!.click();
  await vi.waitFor(started);
  await vi.waitFor(() => expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent).not.toBe("Saving the style change…"));
}

describe("accessible project and style manager", () => {
  it("keeps keyboard focus on the replacement disclosure summary after it opens", () => {
    const { host } = harness();
    const details = host.querySelector<HTMLDetailsElement>(".project-manager-details")!;
    const originalSummary = details.querySelector("summary")!;

    originalSummary.focus();
    details.open = true;
    details.dispatchEvent(new Event("toggle", { bubbles: true }));

    const replacementDetails = host.querySelector<HTMLDetailsElement>(".project-manager-details")!;
    const replacementSummary = replacementDetails.querySelector("summary")!;
    expect(replacementDetails.open).toBe(true);
    expect(replacementSummary).not.toBe(originalSummary);
    expect(document.activeElement).toBe(replacementSummary);
  });

  it("does not move focus to the disclosure when another control had focus", () => {
    const { host } = harness();
    const details = host.querySelector<HTMLDetailsElement>(".project-manager-details")!;
    const externalControl = document.createElement("button");
    document.body.append(externalControl);
    externalControl.focus();

    details.open = true;
    details.dispatchEvent(new Event("toggle", { bubbles: true }));

    expect(host.querySelector<HTMLDetailsElement>(".project-manager-details")!.open).toBe(true);
    expect(document.activeElement).toBe(externalControl);
  });

  it("keeps a saved Classic-only option out of non-Classic Tee T02 and T03 evaluation", async () => {
    const t02 = vi.spyOn(techPackT02Validation, "evaluateTechPackT02");
    const t03 = vi.spyOn(techPackOperationReconciliation, "buildTechPackReferenceReconciliation");
    const state = await techPackHarness();
    try {
      const { workflow, manager } = state;
      const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
      const nonClassic = recipe.styles.find((candidate) => candidate.name !== "Classic tee")!;
      const design = workflow.snapshot.activeStyle.design;
      await workflow.saveActiveDesign({
        ...design,
        workspace: { ...design.workspace, targetStyle: nonClassic.name },
        garmentOptions: { ...design.garmentOptions, tee: { ...design.garmentOptions.tee, chestEase: 8 } },
      });
      t02.mockClear();
      t03.mockClear();
      manager.refresh();

      expect(t02).toHaveBeenCalledWith(expect.objectContaining({
        recipe,
        options: expect.not.objectContaining({ chestEase: 8 }),
      }));
      expect(t03).toHaveBeenCalledWith(expect.anything(), recipe, expect.anything(),
        expect.not.objectContaining({ chestEase: 8 }), expect.anything());
      expect(workflow.snapshot.activeStyle.design.garmentOptions.tee?.chestEase).toBe(8);
    } finally {
      t02.mockRestore();
      t03.mockRestore();
      state.close();
    }
  });

  it("passes the active N03 cut-in into both Living Tech Pack T02 and T03 consumers", async () => {
    const t02 = vi.spyOn(techPackT02Validation, "evaluateTechPackT02");
    const t03 = vi.spyOn(techPackOperationReconciliation, "buildTechPackReferenceReconciliation");
    const state = await techPackHarness();
    try {
      const entry = starterEntryById(TANK_RACERBACK_ENTRY_ID)!;
      const design = state.workflow.snapshot.activeStyle.design;
      await state.workflow.createStyle("N03 Racerback Tank", {
        ...design,
        workspace: {
          ...design.workspace,
          garment: "tank",
          targetStyle: entry.configuration.targetStyle,
          starterOrigin: starterOriginForEntry(entry),
        },
        garmentOptions: {
          ...design.garmentOptions,
          tank: { [TANK_RACERBACK_BACK_CUT_IN_OPTION_ID]: 4.5 },
        },
      }, "first-run-default");
      t02.mockClear();
      t03.mockClear();
      state.manager.refresh();

      expect(t02).toHaveBeenCalledWith(expect.objectContaining({
        recipe: TANK,
        options: expect.objectContaining({ [TANK_RACERBACK_BACK_CUT_IN_OPTION_ID]: 4.5 }),
      }));
      expect(t03).toHaveBeenCalledWith(expect.anything(), TANK, expect.anything(),
        expect.objectContaining({ [TANK_RACERBACK_BACK_CUT_IN_OPTION_ID]: 4.5 }), expect.anything());
    } finally {
      t02.mockRestore();
      t03.mockRestore();
      state.close();
    }
  });

  it("resolves the saved Tee construction for T02 POM review", async () => {
    const t02 = vi.spyOn(techPackT02Validation, "evaluateTechPackT02");
    const state = await techPackHarness();
    try {
      const design = state.workflow.snapshot.activeStyle.design;
      await state.workflow.saveActiveDesign({
        ...design,
        workspace: { ...design.workspace, teeConstruction: "raglan" },
      });
      t02.mockClear();
      state.manager.refresh();
      expect(t02).toHaveBeenCalledWith(expect.objectContaining({ recipe: TEE_RAGLAN }));
    } finally {
      t02.mockRestore();
      state.close();
    }
  });

  it("handles missing option definitions and unsupported T03 recipe references", async () => {
    const t02 = vi.spyOn(techPackT02Validation, "evaluateTechPackT02");
    const t03 = vi.spyOn(techPackOperationReconciliation, "buildTechPackReferenceReconciliation");
    const state = await techPackHarness();
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const optionsDescriptor = Object.getOwnPropertyDescriptor(recipe, "options");
    try {
      const { workflow, manager } = state;
      const nonClassic = recipe.styles.find((candidate) => candidate.name !== "Classic tee")!;
      const design = workflow.snapshot.activeStyle.design;
      await workflow.saveActiveDesign({
        ...design,
        workspace: { ...design.workspace, targetStyle: nonClassic.name },
        garmentOptions: { ...design.garmentOptions, tee: { ...design.garmentOptions.tee, chestEase: 8 } },
      });

      Object.defineProperty(recipe, "options", { ...optionsDescriptor, value: undefined });
      t02.mockClear();
      t03.mockClear();
      manager.refresh();
      expect(t02).toHaveBeenCalledWith(expect.objectContaining({ recipe, options: {} }));
      expect(t03).toHaveBeenCalledWith(expect.anything(), recipe, expect.anything(), {}, expect.anything());

      const record = workflow.snapshot.activeStyle.techPack;
      if (!record) throw new Error("The Tech Pack fixture did not create a record.");
      (manager as unknown as { techPackDraft: TechPackRecord | null }).techPackDraft = {
        ...record,
        recipeId: "unsupported-recipe",
      };
      t02.mockClear();
      t03.mockClear();
      manager.refresh();
      expect(t02).not.toHaveBeenCalled();
      expect(t03).toHaveBeenCalledWith(expect.objectContaining({ recipeId: "unsupported-recipe" }),
        null, expect.objectContaining({ ease: 10 }), {}, null);
    } finally {
      if (optionsDescriptor) Object.defineProperty(recipe, "options", optionsDescriptor);
      t02.mockRestore();
      t03.mockRestore();
      state.close();
    }
  });

  it("uses a custom one-size base only when its size ID is nonempty", () => {
    const state = harness();
    const { host, manager, workflow, setSnapshot } = state;
    host.querySelector<HTMLDetailsElement>(".project-manager-details")!.querySelector("summary")!.click();
    const initial = workflow.snapshot;
    const baseStyle = initial.activeStyle;
    const customStyle = (baseSizeId: string | null): StyleRecord => ({
      ...baseStyle,
      schemaVersion: CUSTOM_STYLE_RECORD_VERSION,
      sizeMode: CUSTOM_ONE_SIZE_MODE,
      techPack: {
        ...baseStyle.techPack,
        cover: {
          ...baseStyle.techPack.cover,
          baseSizeId: { ...baseStyle.techPack.cover.baseSizeId, value: baseSizeId },
        },
      },
    });
    const refreshForSize = (baseSizeId: string | null): void => {
      const style = customStyle(baseSizeId);
      setSnapshot({ ...initial, activeStyle: style, styles: initial.styles.map((candidate) => candidate.id === style.id ? style : candidate) });
      manager.refresh();
    };

    refreshForSize(null);
    expect(host.querySelector("[data-t02-validation-summary]")?.textContent).toContain("the sizes need fixing");
    expect(host.querySelector(".t02-validation")?.textContent).toContain("Sizes: none listed.");
    refreshForSize("   ");
    expect(host.querySelector(".t02-validation")?.textContent).toContain("Sizes: none listed.");
    refreshForSize("M");
    expect(host.querySelector(".t02-validation")?.textContent).toContain("Sizes: M.");
  });

  it("edits and saves revision-bound T02 POM actuals and QA observations", async () => {
    let nextId = 701;
    const state = await techPackHarness({
      techPackIdFactory: () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`,
      confirm: () => true,
    });
    try {
      const { workflow, host, manager } = state;
      expect(host.querySelector(".t02-editor")).not.toBeNull();
      const parentRevision = workflow.snapshot.styleRevisions.find((revision) =>
        revision.styleId === workflow.snapshot.activeStyle.id && revision.revisionId === workflow.snapshot.activeStyle.revisionHeadId);
      expect(parentRevision?.revisionNumber).toBe(1);

      const revisionSelect = host.querySelector<HTMLSelectElement>("[data-t02-new-round-revision]")!;
      revisionSelect.value = parentRevision!.revisionId;
      host.querySelector<HTMLInputElement>("[data-t02-new-round-label]")!.value = "First sample";
      host.querySelector<HTMLInputElement>("[data-t02-new-round-size]")!.value = "M";
      host.querySelector<HTMLInputElement>("[data-t02-new-round-recorder]")!.value = "Local maker";
      clickT02Action(host, "add-round");
      const round = host.querySelector<HTMLElement>(".t02-round");
      const roundId = round?.dataset.t02Round;
      expect(roundId).toBeDefined();
      expect(round?.querySelector("[data-t02-target-revision]")?.textContent).toContain(`r${parentRevision!.revisionNumber}`);
      expect(round?.querySelector("[data-t02-target-revision]")?.textContent).toContain("This round stays with that version.");
      const firstReadingGuidance = "Add a measurement above before recording a sample reading.";
      const emptyReadingNotes = round?.querySelectorAll("[data-t02-empty-readings]");
      expect(emptyReadingNotes).toHaveLength(1);
      expect(emptyReadingNotes?.[0].textContent).toBe(firstReadingGuidance);
      expect(round?.textContent).not.toContain("No sample readings yet.");
      expect(round?.textContent).not.toContain("Every measurement already has a reading");
      expect(round?.querySelector(".t02-add-reading")).toBeNull();

      host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = "chest-width";
      host.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = "Chest width";
      host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
      clickT02Action(host, "add-definition");
      expect(host.querySelector("[data-t02-definition-id='chest-width']")?.textContent).toContain("Measurement method · Not yet sourced");

      const definitions = host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!;
      const validDefinitionJson = definitions.value;
      definitions.value = "{";
      definitions.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(true);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("not in the expected shape");
      definitions.value = validDefinitionJson;
      definitions.dispatchEvent(new Event("input", { bubbles: true }));

      const readyRound = host.querySelector<HTMLElement>(`[data-t02-round="${roundId}"]`)!;
      expect(readyRound.textContent).not.toContain(firstReadingGuidance);
      expect(readyRound.querySelector("[data-t02-empty-readings]")?.textContent)
        .toBe("No sample readings yet. Pattern figures are kept separately.");
      const readingHost = host.querySelector<HTMLElement>(".t02-add-reading")!;
      readingHost.querySelector<HTMLSelectElement>(`[data-t02-new-reading-pom="${roundId}"]`)!.value = "chest-width";
      readingHost.querySelector<HTMLInputElement>(`[data-t02-new-reading-value="${roundId}"]`)!.value = "52.5";
      readingHost.querySelector<HTMLInputElement>(`[data-t02-new-reading-method="${roundId}"]`)!.value = "Measured flat with tape";
      readingHost.querySelector<HTMLTextAreaElement>(`[data-t02-new-reading-evidence="${roundId}"]`)!.value = "local-note-1";
      clickT02Action(host, "add-measured-reading", roundId);
      expect(host.querySelector(`[data-t02-reading='chest-width']`)?.textContent).toContain("Recorded sample actual");
      expect(host.querySelector("[data-t02-predicted-value]")).toBeNull();
      expect(host.querySelector(`[data-t02-round="${roundId}"]`)?.textContent)
        .toContain("Every measurement already has a reading in this round.");

      const observationHost = host.querySelector<HTMLElement>(".t02-add-observation")!;
      observationHost.querySelector<HTMLSelectElement>(`[data-t02-new-observation-status="${roundId}"]`)!.value = "OBSERVED";
      observationHost.querySelector<HTMLTextAreaElement>(`[data-t02-new-observation-note="${roundId}"]`)!.value = "Sample seam was observed for this review.";
      clickT02Action(host, "add-observation", roundId);
      expect(host.querySelector<HTMLSelectElement>(".t02-observation select")?.value).toBe("OBSERVED");
      expect(host.querySelector(".t02-observation")?.textContent).toContain("Sample seam was observed");
      expect(host.querySelector(".t02-observation select")?.textContent).not.toMatch(/pass|fail/i);

      await awaitSpecificationSave(state, () => host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!.click());
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Saved as version r2."));
      const saved = workflow.snapshot.activeStyle.techPack;
      expect(saved.schemaVersion).toBe(2);
      expect(saved.pomData?.sampleQaRounds).toHaveLength(1);
      expect(saved.pomData?.sampleQaRounds[0].targetRevisionId).toBe(parentRevision!.revisionId);
      expect(saved.pomData?.sampleQaRounds[0].targetRevisionNumber).toBe(parentRevision!.revisionNumber);
      expect(saved.pomData?.sampleQaRounds[0].readings[0]).toMatchObject({
        pomDefinitionId: "chest-width", status: "MEASURED", actualValue: 52.5, unit: "cm", method: "Measured flat with tape",
      });
      expect(saved.pomData?.sampleQaRounds[0].qaObservations[0]).toMatchObject({
        status: "OBSERVED", note: "Sample seam was observed for this review.",
      });
      expect(saved.revisionNumber).toBe(2);
      expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(parentRevision!.revisionId);

      manager.refresh();
      const refreshedRound = host.querySelector<HTMLElement>(`[data-t02-round="${roundId}"]`)!;
      const refreshedBinding = refreshedRound.querySelector("[data-t02-target-revision]");
      expect(refreshedBinding?.getAttribute("data-t02-target-revision")).toBe(parentRevision!.revisionId);
      expect(refreshedBinding?.textContent).toContain("For saved version r1.");
      expect(refreshedRound.querySelector<HTMLInputElement>("[data-t02-property='actualValue']")?.value).toBe("52.5");

      const managerActions = manager as unknown as {
        handle(action: "save-tech-pack" | "discard-tech-pack" | "export-package" | "freeze-outputs"): Promise<void>;
        freezeOutputs(): Promise<void>;
        confirmTechPackDraftDiscard(): boolean;
      };
      await managerActions.handle("save-tech-pack");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Nothing to save.");
      const actual = host.querySelector<HTMLInputElement>("[data-t02-property='actualValue']")!;
      actual.value = "52.5";
      actual.dispatchEvent(new Event("input", { bubbles: true }));
      await managerActions.handle("save-tech-pack");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Nothing changed. The saved version is still");

      host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = "waist-width";
      host.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = "Waist width";
      host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
      clickT02Action(host, "add-definition");
      expect(managerActions.confirmTechPackDraftDiscard()).toBe(true);
      expect(host.querySelector("#project-freeze-guidance")?.textContent).toContain("Save or discard your specification edits first.");
      await managerActions.handle("export-package");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save or discard your specification edits before exporting a backup.");
      await managerActions.handle("freeze-outputs");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save or discard your specification edits first.");
      await managerActions.freezeOutputs();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save or discard your specification edits first.");
      await managerActions.handle("discard-tech-pack");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Discarded. The saved version is unchanged.");
    } finally {
      state.close();
    }
  }, 20_000);

  it("edits T03 provenance, adds/removes unresolved shells, blocks invalid JSON, and saves/reloads schema v3", async () => {
    const state = await techPackHarness({ confirm: () => true });
    try {
      const { host, workflow } = state;
      expect(host.querySelector(".t03-editor")).not.toBeNull();
      expect(host.querySelector(".t03-reference-reconciliation [data-t03-component-id]")).not.toBeNull();
      expect(host.querySelector(".t03-reference-reconciliation [data-t03-seam-id]")).not.toBeNull();
      expect(host.querySelector(".t03-reference-reconciliation")?.textContent).toContain("Use the lowercase IDs shown here in construction details.");
      const initialRevisionId = workflow.snapshot.activeStyle.revisionHeadId;
      const editor = host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!;
      const empty = editor.value;

      editor.value = "{";
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(true);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("not in the expected shape");
      expect(host.querySelector(".t03-validation-error")?.textContent).toContain("not in the expected shape");
      editor.value = empty;
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector("[data-t03-validation-counts]")?.textContent).toContain("Not provided 1");
      expect(host.querySelector('[data-t03-finding="ABSENT"]')).not.toBeNull();

      clickT03Action(host, "add-unresolved-operation");
      expect(host.querySelector("[data-t03-operation-id='operation-1']")?.textContent).toContain("unresolved");
      clickT03Action(host, "remove-operation", "operation-1");
      expect(host.querySelector("[data-t03-operation-id='operation-1']")).toBeNull();
      clickT03Action(host, "add-unresolved-operation");

      const drafted = JSON.parse(host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!.value) as {
        operations: Array<Record<string, unknown>>;
      };
      drafted.operations[0]!.name = { status: "USER_DECISION", value: "Synthetic join step", rationale: "Synthetic UI test only." };
      drafted.operations[0]!.sequence = { status: "ESTIMATE", value: 1, method: "Fixture ordering", assumptions: "Synthetic UI test only." };
      const edited = host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!;
      edited.value = JSON.stringify(drafted, null, 2);
      edited.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector("[data-t03-validation-counts]")?.textContent)
        .toBe("Not provided 11 · Source unknown 2 · Sources disagree 0 · Recipe default 0 · Estimate 1 · Your decision 1 · Source confirmed 0");
      expect(host.querySelector('[data-t03-finding="UNRESOLVED"]')).not.toBeNull();
      expect(host.querySelector('[data-professional-record-id="operation-1"] [data-professional-fact="name"]')?.getAttribute("data-professional-status"))
        .toBe("USER_DECISION");
      expect(host.querySelector('[data-professional-record-id="operation-1"] [data-professional-fact="sequence"]')?.getAttribute("data-professional-status"))
        .toBe("ESTIMATE");
      expect(host.querySelector("[data-t03-operation-id='operation-1']")?.textContent)
        .toContain("Operation name · Your decision")
      expect(host.querySelector("[data-t03-operation-id='operation-1']")?.textContent)
        .toContain("Sequence · Estimate")
      expect(host.querySelector("[data-t03-operation-id='operation-1']")?.textContent)
        .toContain("Pattern components · Not yet sourced")
      expect(host.querySelector("[data-t03-operation-id='operation-1']")?.textContent)
        .toContain("Seams · Not yet sourced");

      await awaitSpecificationSave(state, () => host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!.click());
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Saved as version r2."));
      const saved = workflow.snapshot.activeStyle.techPack;
      const head = workflow.snapshot.styleRevisions.find((revision) => revision.revisionId === saved.revisionId)!;
      expect(saved.schemaVersion).toBe(3);
      expect(saved.pomData).toBeDefined();
      expect(saved.operationData?.schemaVersion).toBe(2);
      expect(saved.operationData?.operations[0]?.name.status).toBe("USER_DECISION");
      expect(saved.operationData?.operations[0]?.sequence.status).toBe("ESTIMATE");
      expect(head.payload.payloadVersion).toBe(2);
      if (head.payload.payloadVersion === 2) expect(head.payload.techPack.operationData).toEqual(saved.operationData);
      expect(saved.revisionId).not.toBe(initialRevisionId);

      await workflow.reload();
      expect(workflow.snapshot.activeStyle.techPack.operationData).toEqual(saved.operationData);
      await expect(workflow.saveActiveTechPack({ ...saved, revisionId: initialRevisionId })).rejects.toMatchObject({ code: "conflict" });
    } finally {
      state.close();
    }
  }, 20_000);

  it("rejects disconnected, malformed, unsupported, and over-limit T03 drafts and actions", async () => {
    const state = await techPackHarness();
    try {
      const { host, manager, workflow } = state;
      const record = workflow.snapshot.activeStyle.techPack;
      const direct = manager as unknown as {
        techPackDraft: any;
        techPackDefinitionsJsonDraft: string | null;
        techPackOperationsJsonDraft: string | null;
        t03Data(candidate: any): any;
        t03DataWithPendingDraft(candidate: any): any;
        pendingTechPackJsonError(candidate: any): string;
        applyT02Draft(candidate: any, data: any): void;
        applyT03Draft(candidate: any, data: any): void;
        updateT03OperationFeedback(data: any, error: string | null): void;
        updateT03TechPackFromControl(target: HTMLTextAreaElement): void;
        handleT03TechPackAction(target: HTMLElement): void;
        render(): void;
      };
      const emptyOperations = emptyTechPackOperationRecordSetV2("tee");
      const emptyPom = emptyTechPackPomRecordSet("tee");
      const action = (name: string, operationId?: string): HTMLElement => {
        const target = document.createElement("button");
        target.dataset.t03Action = name;
        if (operationId !== undefined) target.dataset.t03OperationId = operationId;
        return target;
      };

      direct.applyT03Draft(record, emptyOperations);
      expect(direct.t03Data(direct.techPackDraft)).toEqual(emptyOperations);
      direct.applyT02Draft(direct.techPackDraft, emptyPom);
      expect(direct.techPackDraft.operationData).toEqual(emptyOperations);
      expect(direct.pendingTechPackJsonError(direct.techPackDraft)).toBe("");

      direct.techPackOperationsJsonDraft = "{";
      expect(direct.t03DataWithPendingDraft(direct.techPackDraft).error).toContain("not in the expected shape");
      direct.techPackOperationsJsonDraft = JSON.stringify({ ...emptyOperations, extra: true });
      expect(direct.pendingTechPackJsonError(direct.techPackDraft))
        .toContain("Construction details need attention: Some construction details are missing or not recognized. Add the required ones and remove any extra ones.");
      direct.techPackDefinitionsJsonDraft = "{";
      expect(direct.pendingTechPackJsonError(direct.techPackDraft)).toContain("Measurement definition needs attention");
      direct.techPackDefinitionsJsonDraft = null;
      direct.techPackOperationsJsonDraft = null;

      expect(direct.t03Data({ ...record, recipeId: "custom" })).toBeNull();
      direct.applyT03Draft({ ...record, recipeId: "custom" }, emptyOperations);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Construction details need a garment with measurements.");
      direct.applyT03Draft(record, { schemaVersion: 2, recipeId: "polo", operations: [] });
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Construction detail edit needs attention: Construction details belong to a different garment.");

      const textarea = document.createElement("textarea");
      textarea.dataset.t03Input = "operations";
      direct.techPackDraft = { ...record, styleId: "another-style" };
      textarea.value = JSON.stringify(emptyOperations);
      direct.updateT03TechPackFromControl(textarea);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("belongs to another style");
      direct.techPackDraft = null;
      textarea.value = "{";
      direct.updateT03TechPackFromControl(textarea);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("not in the expected shape");
      textarea.value = JSON.stringify({ ...emptyOperations, extra: true });
      direct.updateT03TechPackFromControl(textarea);
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Construction details need attention: Some construction details are missing or not recognized. Add the required ones and remove any extra ones.");
      textarea.value = JSON.stringify({ ...emptyOperations, schemaVersion: 99 });
      direct.updateT03TechPackFromControl(textarea);
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Construction details need attention: Unsupported construction operation record version.");

      direct.techPackDraft = { ...record, styleId: "another-style" };
      direct.handleT03TechPackAction(action("add-unresolved-operation"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("belongs to another style");
      direct.techPackDraft = record;
      direct.techPackOperationsJsonDraft = "{";
      direct.handleT03TechPackAction(action("add-unresolved-operation"));
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Construction details need attention: This construction JSON is not in the expected shape. Check it against the example shown.");
      direct.techPackOperationsJsonDraft = null;
      direct.techPackDraft = { ...record, recipeId: "custom" };
      direct.render();
      expect(host.querySelector(".t03-editor")?.textContent).toContain("This garment has no construction details.");
      direct.handleT03TechPackAction(action("add-unresolved-operation"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("This garment has no construction details.");

      direct.techPackDraft = { ...record, schemaVersion: 3, pomData: emptyPom, operationData: emptyOperations };
      direct.handleT03TechPackAction(action("remove-operation", "missing"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("no longer exists");
      direct.handleT03TechPackAction(action("unknown"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That construction action is not supported.");

      const collidingOperations = { ...emptyOperations, operations: [unresolvedTechPackOperation("operation-1")] };
      direct.techPackDraft = { ...record, schemaVersion: 3, pomData: emptyPom, operationData: collidingOperations };
      direct.handleT03TechPackAction(action("add-unresolved-operation"));
      expect(host.querySelectorAll(".t03-operation")).toHaveLength(2);

      const maximumOperations = {
        ...emptyOperations,
        operations: Array.from({ length: TECH_PACK_OPERATION_MAX_RECORDS }, (_unused, index) =>
          unresolvedTechPackOperation(`operation-${index + 1}`)),
      };
      direct.techPackDraft = { ...record, schemaVersion: 3, pomData: emptyPom, operationData: maximumOperations };
      direct.techPackOperationsJsonDraft = null;
      direct.handleT03TechPackAction(action("add-unresolved-operation"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("exceeds the operation limit");

      const feedbackEditor = host.querySelector<HTMLElement>(".t03-editor")!;
      feedbackEditor.querySelector(".t03-validation")!.remove();
      direct.updateT03OperationFeedback(null, "validation target missing");
      expect(feedbackEditor.querySelector(".t03-validation")).toBeNull();
      feedbackEditor.remove();
      direct.updateT03OperationFeedback(null, "editor target missing");
    } finally {
      state.close();
    }
  });

  it("validates T02 collection actions and edits each sample/QA observation field", async () => {
    let nextId = 801;
    const state = await techPackHarness({
      techPackIdFactory: () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`,
      confirm: () => true,
    });
    try {
      const { host, workflow, manager } = state;
      const parentRevision = workflow.snapshot.styleRevisions.find((revision) =>
        revision.styleId === workflow.snapshot.activeStyle.id && revision.revisionId === workflow.snapshot.activeStyle.revisionHeadId)!;
      const addDefinition = (id: string, label: string) => {
        host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = id;
        host.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = label;
        host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
        clickT02Action(host, "add-definition");
      };
      addDefinition("chest-width", "Chest width");
      addDefinition("body-length", "Body length");

      const addRound = host.querySelector<HTMLButtonElement>("[data-t02-action='add-round']")!;
      addRound.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose a saved version");
      const revisionSelect = host.querySelector<HTMLSelectElement>("[data-t02-new-round-revision]")!;
      revisionSelect.value = "00000000-0000-4000-8000-000000009999";
      host.querySelector<HTMLInputElement>("[data-t02-new-round-label]")!.value = "Sample";
      host.querySelector<HTMLInputElement>("[data-t02-new-round-size]")!.value = "M";
      host.querySelector<HTMLInputElement>("[data-t02-new-round-recorder]")!.value = "Maker";
      addRound.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose a saved version");
      revisionSelect.value = parentRevision.revisionId;
      addRound.click();
      const roundId = host.querySelector<HTMLElement>(".t02-round")!.dataset.t02Round!;

      editT02Control(host, `[data-t02-input='round'][data-t02-round-id='${roundId}'][data-t02-property='sampleLabel']`, "Revised sample label");
      editT02Control(host, `[data-t02-input='round'][data-t02-round-id='${roundId}'][data-t02-property='sampleSizeId']`, "L");
      editT02Control(host, `[data-t02-input='round'][data-t02-round-id='${roundId}'][data-t02-property='recordedBy']`, "Reviewer");

      const measuredForm = host.querySelector<HTMLElement>(".t02-add-reading")!;
      const measuredSelect = measuredForm.querySelector<HTMLSelectElement>(`[data-t02-new-reading-pom='${roundId}']`)!;
      measuredSelect.value = "chest-width";
      clickT02Action(host, "add-measured-reading", roundId);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Enter the measured number and how you measured it.");
      measuredForm.querySelector<HTMLInputElement>(`[data-t02-new-reading-value='${roundId}']`)!.value = "51.25";
      measuredForm.querySelector<HTMLInputElement>(`[data-t02-new-reading-method='${roundId}']`)!.value = "Tape flat";
      clickT02Action(host, "add-measured-reading", roundId);
      editT02Control(host, `[data-t02-input='reading'][data-t02-round-id='${roundId}'][data-t02-pom-id='chest-width'][data-t02-property='actualValue']`, "");
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(true);
      editT02Control(host, `[data-t02-input='reading'][data-t02-round-id='${roundId}'][data-t02-pom-id='chest-width'][data-t02-property='actualValue']`, "51.5");
      editT02Control(host, `[data-t02-input='reading'][data-t02-round-id='${roundId}'][data-t02-pom-id='chest-width'][data-t02-property='method']`, "Measure laid flat");
      editT02Control(host, `[data-t02-input='reading'][data-t02-round-id='${roundId}'][data-t02-pom-id='chest-width'][data-t02-property='evidenceRefs']`, "photo-1\nmaker-note-2");

      const unresolvedForm = host.querySelector<HTMLElement>(".t02-add-unresolved-reading")!;
      unresolvedForm.querySelector<HTMLSelectElement>(`[data-t02-new-unresolved-pom='${roundId}']`)!.value = "body-length";
      clickT02Action(host, "add-unresolved-reading", roundId);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Say why there is no reading and what to do next.");
      unresolvedForm.querySelector<HTMLInputElement>(`[data-t02-new-unresolved-reason='${roundId}']`)!.value = "Sample not available";
      unresolvedForm.querySelector<HTMLInputElement>(`[data-t02-new-unresolved-action='${roundId}']`)!.value = "Measure next sample";
      clickT02Action(host, "add-unresolved-reading", roundId);
      editT02Control(host, `[data-t02-input='reading'][data-t02-round-id='${roundId}'][data-t02-pom-id='body-length'][data-t02-property='unresolvedReason']`, "Awaiting sample");
      editT02Control(host, `[data-t02-input='reading'][data-t02-round-id='${roundId}'][data-t02-pom-id='body-length'][data-t02-property='nextAction']`, "Measure the received sample");

      const observationForm = host.querySelector<HTMLElement>(".t02-add-observation")!;
      const observationStatus = observationForm.querySelector<HTMLSelectElement>(`[data-t02-new-observation-status='${roundId}']`)!;
      observationStatus.value = "UNRESOLVED";
      clickT02Action(host, "add-observation", roundId);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("enter a note");
      observationForm.querySelector<HTMLTextAreaElement>(`[data-t02-new-observation-note='${roundId}']`)!.value = "Need a seam review";
      clickT02Action(host, "add-observation", roundId);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("unresolved items also need a next action");
      observationForm.querySelector<HTMLInputElement>(`[data-t02-new-observation-action='${roundId}']`)!.value = "Review after pressing";
      clickT02Action(host, "add-observation", roundId);
      const observationId = host.querySelector<HTMLElement>(".t02-observation")!.dataset.t02Observation!;
      editT02Control(host, `[data-t02-input='observation'][data-t02-observation-id='${observationId}'][data-t02-property='status']`, "OBSERVED");
      editT02Control(host, `[data-t02-input='observation'][data-t02-observation-id='${observationId}'][data-t02-property='note']`, "Seam reviewed");
      editT02Control(host, `[data-t02-input='observation'][data-t02-observation-id='${observationId}'][data-t02-property='nextAction']`, "");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Unsaved changes. Save the technical specification to keep them.");

      host.querySelector<HTMLButtonElement>(`[data-t02-action='remove-definition'][data-t02-pom-id='chest-width']`)!.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Remove this measurement's sample readings before removing it.");
      host.querySelector<HTMLButtonElement>(`[data-t02-action='remove-reading'][data-t02-pom-id='body-length']`)!.click();
      host.querySelector<HTMLButtonElement>(`[data-t02-action='remove-definition'][data-t02-pom-id='body-length']`)!.click();
      expect(host.querySelector("[data-t02-definition-id='body-length']")).toBeNull();

      const extraObservationStatus = host.querySelector<HTMLSelectElement>(`[data-t02-new-observation-status='${roundId}']`)!;
      extraObservationStatus.value = "OBSERVED";
      host.querySelector<HTMLTextAreaElement>(`[data-t02-new-observation-note='${roundId}']`)!.value = "Second note";
      clickT02Action(host, "add-observation", roundId);
      const secondObservationId = host.querySelectorAll<HTMLElement>(".t02-observation")[1]!.dataset.t02Observation!;
      host.querySelector<HTMLButtonElement>(`[data-t02-action='remove-observation'][data-t02-observation-id='${secondObservationId}']`)!.click();
      expect(host.querySelectorAll(".t02-observation")).toHaveLength(1);

      const originalObservationId = host.querySelector<HTMLElement>(".t02-observation")!.dataset.t02Observation!;
      nextId = Number(originalObservationId.slice(-12));
      host.querySelector<HTMLSelectElement>(`[data-t02-new-observation-status='${roundId}']`)!.value = "OBSERVED";
      host.querySelector<HTMLTextAreaElement>(`[data-t02-new-observation-note='${roundId}']`)!.value = "Reject a repeated provider ID";
      clickT02Action(host, "add-observation", roundId);
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Measurement change needs attention: QA observation IDs must be unique within a round.");
      expect(host.querySelectorAll(".t02-observation")).toHaveLength(1);

      const unknownAction = document.createElement("button");
      unknownAction.dataset.t02Action = "unsupported";
      host.querySelector(".project-manager")!.append(unknownAction);
      unknownAction.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That action cannot be used on this sample entry.");

      const validDefinitions = host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!.value;
      const definitions = host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!;
      definitions.value = "{";
      definitions.dispatchEvent(new Event("input", { bubbles: true }));
      (manager as unknown as { handleT02TechPackAction(target: HTMLElement): void }).handleT02TechPackAction(unknownAction);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Measurement definition needs attention");
      definitions.value = validDefinitions;
      definitions.dispatchEvent(new Event("input", { bubbles: true }));

      definitions.value = "[]";
      definitions.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Measurement definition needs attention");
      const pendingControl = document.createElement("input");
      pendingControl.dataset.t02Input = "round";
      pendingControl.dataset.t02RoundId = roundId;
      pendingControl.dataset.t02Property = "sampleLabel";
      pendingControl.value = "Pending edit";
      (manager as unknown as { updateT02TechPackFromControl(target: HTMLInputElement): void }).updateT02TechPackFromControl(pendingControl);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Measurement definition needs attention");
      (manager as unknown as { handleT02TechPackAction(target: HTMLElement): void }).handleT02TechPackAction(unknownAction);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Measurement definition needs attention");
      definitions.value = validDefinitions;
      definitions.dispatchEvent(new Event("input", { bubbles: true }));

      const definitionForm = host.querySelector<HTMLElement>(".t02-add-definition")!;
      const newPomId = definitionForm.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!;
      const newPomLabel = definitionForm.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!;
      const newPomUnit = definitionForm.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!;
      newPomId.value = "waist-width";
      newPomLabel.value = "";
      newPomUnit.value = "cm";
      clickT02Action(host, "add-definition");
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Measurement definition needs attention: correct the highlighted fields.");
      expect(document.activeElement).toBe(newPomLabel);
      expect(newPomLabel.getAttribute("aria-invalid")).toBe("true");
      expect(newPomLabel.getAttribute("aria-describedby")).toContain("project-t02-pom-label-error");
      expect(definitionForm.querySelector("#project-t02-pom-label-error")?.textContent).toBe("Enter a measurement name.");
      newPomLabel.value = "Waist width";
      newPomUnit.value = "";
      clickT02Action(host, "add-definition");
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Measurement definition needs attention: correct the highlighted fields.");
      expect(document.activeElement).toBe(newPomUnit);
      expect(newPomUnit.getAttribute("aria-invalid")).toBe("true");
      expect(newPomUnit.getAttribute("aria-describedby")).toContain("project-t02-pom-unit-error");
      expect(definitionForm.querySelector("#project-t02-pom-unit-error")?.textContent).toBe("Choose cm, mm, or in.");
      newPomUnit.value = "cm";
      newPomId.value = "chest-width";
      clickT02Action(host, "add-definition");
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Measurement definition needs attention: correct the highlighted fields.");
      expect(document.activeElement).toBe(newPomId);
      expect(newPomId.getAttribute("aria-invalid")).toBe("true");
      expect(newPomId.getAttribute("aria-describedby")).toContain("project-t02-pom-id-error");
      expect(definitionForm.querySelector("#project-t02-pom-id-error")?.textContent)
        .toBe("Choose a measurement ID that is not already used.");

      const invokeAction = (action: string, round?: string, pom?: string, observation?: string) => {
        const button = document.createElement("button");
        button.dataset.t02Action = action;
        if (round !== undefined) button.dataset.t02RoundId = round;
        if (pom !== undefined) button.dataset.t02PomId = pom;
        if (observation !== undefined) button.dataset.t02ObservationId = observation;
        host.querySelector(".project-manager")!.append(button);
        button.click();
        button.remove();
      };
      invokeAction("remove-definition");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That measurement is no longer here. Reload before continuing.");
      invokeAction("remove-round");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That sample round is no longer here. Reload before continuing.");
      for (const action of ["add-measured-reading", "add-unresolved-reading", "remove-reading", "add-observation", "remove-observation"]) {
        invokeAction(action, "missing-round");
        expect(host.querySelector("#project-manager-status")?.textContent).toContain("That sample round is no longer here. Reload before continuing.");
      }

      const direct = manager as unknown as {
        updateT02TechPackFromControl(target: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): void;
        handleT02TechPackAction(target: HTMLElement): void;
        techPackDraft: unknown;
      };
      const makeInput = (kind?: string, round = roundId, property?: string, pom?: string, observation?: string, value = "") => {
        const input = document.createElement("input");
        input.value = value;
        if (kind !== undefined) input.dataset.t02Input = kind;
        if (round !== undefined) input.dataset.t02RoundId = round;
        if (property !== undefined) input.dataset.t02Property = property;
        if (pom !== undefined) input.dataset.t02PomId = pom;
        if (observation !== undefined) input.dataset.t02ObservationId = observation;
        return input;
      };
      direct.updateT02TechPackFromControl(makeInput("round", "missing-round", "sampleLabel"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That sample entry is no longer here. Reload before continuing.");
      direct.updateT02TechPackFromControl(makeInput(undefined, roundId));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That sample entry is no longer here. Reload before continuing.");
      direct.updateT02TechPackFromControl(makeInput("reading", roundId, "method", "missing-pom"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("The edited sample measurement no longer exists. Reload before continuing.");
      direct.updateT02TechPackFromControl(makeInput("reading", roundId, "unsupported", "chest-width"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That field cannot be edited. Reload before continuing.");
      direct.updateT02TechPackFromControl(makeInput("observation", roundId, "note", undefined, "missing-observation"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("QA observation no longer exists");
      direct.updateT02TechPackFromControl(makeInput("observation", roundId, "unsupported", undefined, observationId));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That field cannot be edited. Reload before continuing.");
      direct.updateT02TechPackFromControl(makeInput("round", roundId, "unsupported"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That field cannot be edited. Reload before continuing.");

      const noFormAction = (action: string, targetRound?: string) => {
        const button = document.createElement("button");
        button.dataset.t02Action = action;
        if (targetRound !== undefined) button.dataset.t02RoundId = targetRound;
        direct.handleT02TechPackAction(button);
      };
      const definitionIdsBeforeDetachedAction = [...host.querySelectorAll<HTMLElement>("[data-t02-definition-id]")]
        .map((definition) => definition.dataset.t02DefinitionId);
      noFormAction("add-definition");
      expect([...host.querySelectorAll<HTMLElement>("[data-t02-definition-id]")]
        .map((definition) => definition.dataset.t02DefinitionId)).toEqual(definitionIdsBeforeDetachedAction);
      expect(host.querySelector("#project-manager-status")?.textContent).not.toContain("correct the highlighted fields");
      noFormAction("add-round");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose a saved version");
      noFormAction("add-measured-reading", roundId);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose a measurement that has no reading in this round.");

      const roundForm = host.querySelector<HTMLElement>(".t02-add-round")!;
      roundForm.querySelector<HTMLSelectElement>("[data-t02-new-round-revision]")!.value = parentRevision.revisionId;
      roundForm.querySelector<HTMLInputElement>("[data-t02-new-round-label]")!.value = "Second sample";
      roundForm.querySelector<HTMLInputElement>("[data-t02-new-round-size]")!.value = "L";
      roundForm.querySelector<HTMLInputElement>("[data-t02-new-round-recorder]")!.value = "Reviewer";
      clickT02Action(host, "add-round");
      expect(host.querySelectorAll(".t02-round")).toHaveLength(2);

      const addDefinitionForm = host.querySelector<HTMLElement>(".t02-add-definition")!;
      addDefinitionForm.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = "waist-width";
      addDefinitionForm.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = "Waist width";
      addDefinitionForm.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
      clickT02Action(host, "add-definition");
      const secondDefinitionForm = host.querySelector<HTMLElement>(".t02-add-definition")!;
      secondDefinitionForm.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = "neck-width";
      secondDefinitionForm.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = "Neck width";
      secondDefinitionForm.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
      clickT02Action(host, "add-definition");

      const makeReadingForm = (className: string, action: string, targetRound: string, pom: string) => {
        const form = document.createElement("div");
        form.className = className;
        const select = document.createElement("select");
        select.dataset.t02NewReadingPom = targetRound;
        select.dataset.t02NewUnresolvedPom = targetRound;
        select.value = pom;
        const option = document.createElement("option");
        option.value = pom;
        option.textContent = pom;
        select.append(option);
        form.append(select);
        const button = document.createElement("button");
        button.dataset.t02Action = action;
        button.dataset.t02RoundId = targetRound;
        form.append(button);
        host.querySelector(".project-manager")!.append(form);
        return { form, button };
      };
      const measuredMissingMethod = makeReadingForm("t02-add-reading", "add-measured-reading", roundId, "waist-width");
      const measuredActual = document.createElement("input");
      measuredActual.type = "number";
      measuredActual.dataset.t02NewReadingValue = roundId;
      measuredActual.value = "50";
      measuredMissingMethod.form.append(measuredActual);
      measuredMissingMethod.button.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Enter the measured number and how you measured it.");
      measuredMissingMethod.form.remove();

      const measuredWithoutEvidence = makeReadingForm("t02-add-reading", "add-measured-reading", roundId, "waist-width");
      const measuredValue = document.createElement("input");
      measuredValue.type = "number";
      measuredValue.dataset.t02NewReadingValue = roundId;
      measuredValue.value = "50";
      const measuredMethod = document.createElement("input");
      measuredMethod.dataset.t02NewReadingMethod = roundId;
      measuredMethod.value = "Laid flat with tape";
      measuredWithoutEvidence.form.append(measuredValue, measuredMethod);
      measuredWithoutEvidence.button.click();
      measuredWithoutEvidence.form.remove();

      const duplicateMeasured = makeReadingForm("t02-add-reading", "add-measured-reading", roundId, "waist-width");
      duplicateMeasured.button.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("no reading in this round");
      duplicateMeasured.form.remove();

      const unresolvedWithoutFields = makeReadingForm("t02-add-unresolved-reading", "add-unresolved-reading", roundId, "neck-width");
      unresolvedWithoutFields.button.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Say why there is no reading and what to do next.");
      const unresolvedReason = document.createElement("input");
      unresolvedReason.dataset.t02NewUnresolvedReason = roundId;
      unresolvedReason.value = "No sample received";
      const unresolvedAction = document.createElement("input");
      unresolvedAction.dataset.t02NewUnresolvedAction = roundId;
      unresolvedAction.value = "Measure the next sample";
      unresolvedWithoutFields.form.append(unresolvedReason, unresolvedAction);
      unresolvedWithoutFields.button.click();
      unresolvedWithoutFields.form.remove();

      const observationWithoutHost = document.createElement("button");
      observationWithoutHost.dataset.t02Action = "add-observation";
      observationWithoutHost.dataset.t02RoundId = roundId;
      direct.handleT02TechPackAction(observationWithoutHost);
      const manualObservationForm = document.createElement("div");
      manualObservationForm.className = "t02-add-observation";
      const manualObservationStatus = document.createElement("select");
      manualObservationStatus.dataset.t02NewObservationStatus = roundId;
      manualObservationStatus.value = "UNRESOLVED";
      const unresolvedStatusOption = document.createElement("option");
      unresolvedStatusOption.value = "UNRESOLVED";
      unresolvedStatusOption.textContent = "Unresolved";
      manualObservationStatus.append(unresolvedStatusOption);
      manualObservationForm.append(manualObservationStatus);
      const observationButton = document.createElement("button");
      observationButton.dataset.t02Action = "add-observation";
      observationButton.dataset.t02RoundId = roundId;
      manualObservationForm.append(observationButton);
      host.querySelector(".project-manager")!.append(manualObservationForm);
      observationButton.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("enter a note");
      const observationNote = document.createElement("textarea");
      observationNote.dataset.t02NewObservationNote = roundId;
      observationNote.value = "A seam remains to review.";
      manualObservationForm.append(observationNote);
      observationButton.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("unresolved items also need a next action");
      const observationAction = document.createElement("input");
      observationAction.dataset.t02NewObservationAction = roundId;
      observationAction.value = "Review after sewing";
      manualObservationForm.append(observationAction);
      observationButton.click();
      manualObservationForm.remove();

      const latestObservationId = host.querySelectorAll<HTMLElement>(".t02-observation")[1]!.dataset.t02Observation!;
      direct.updateT02TechPackFromControl(makeInput("round", roundId, "sampleLabel", undefined, undefined, "Revised sample label"));
      const latestActual = makeInput("reading", roundId, "actualValue", "waist-width") as HTMLInputElement;
      latestActual.type = "number";
      latestActual.value = "50";
      direct.updateT02TechPackFromControl(latestActual);
      direct.updateT02TechPackFromControl(makeInput("observation", roundId, "nextAction", undefined, observationId, "Review the sample"));
      direct.updateT02TechPackFromControl(makeInput("observation", roundId, "status", undefined, observationId, "UNRESOLVED"));
      const missingObservationId = document.createElement("button");
      missingObservationId.dataset.t02Action = "remove-observation";
      missingObservationId.dataset.t02RoundId = roundId;
      direct.handleT02TechPackAction(missingObservationId);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That QA note is no longer here. Reload before continuing.");
      invokeAction("remove-reading", roundId);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That reading is no longer here. Reload before continuing.");
      invokeAction("remove-reading", roundId, "waist-width");
      invokeAction("remove-observation", roundId, undefined, latestObservationId);
      const secondRoundId = host.querySelectorAll<HTMLElement>(".t02-round")[1]!.dataset.t02Round!;
      host.querySelector<HTMLButtonElement>(`[data-t02-action='remove-round'][data-t02-round-id='${secondRoundId}']`)!.click();
      expect(host.querySelectorAll(".t02-round")).toHaveLength(1);

      const baseRecord = workflow.snapshot.activeStyle.techPack;
      const validDraft = direct.techPackDraft;
      direct.techPackDraft = { ...baseRecord, recipeId: "unsupported" };
      const unavailableAction = document.createElement("button");
      unavailableAction.dataset.t02Action = "unsupported";
      direct.handleT02TechPackAction(unavailableAction);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("This garment has no measurements to record.");
      const unsupportedDefinitions = document.createElement("textarea");
      unsupportedDefinitions.dataset.t02Input = "definitions";
      unsupportedDefinitions.value = "[]";
      direct.updateT02TechPackFromControl(unsupportedDefinitions);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("This garment has no measurements to record.");
      direct.updateT02TechPackFromControl(makeInput("round", roundId));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("This garment has no measurements to record.");
      direct.techPackDraft = validDraft;

      await workflow.createStyle("New style", workflow.snapshot.activeStyle.design);
      direct.updateT02TechPackFromControl(makeInput("round", roundId));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("belongs to another style");
      direct.handleT02TechPackAction(unavailableAction);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("belongs to another style");
    } finally {
      state.close();
    }
  }, 120_000);

  it.each(["id", "label", "unit"] as const)("fails closed when the rendered POM add form loses its %s input", async (missingField) => {
    const state = await techPackHarness();
    try {
      const { host } = state;
      const form = host.querySelector<HTMLElement>(".t02-add-definition")!;
      host.querySelector<HTMLElement>(".project-task-link[data-project-task='specification']")!.click();
      const selectors = {
        id: "[data-t02-new-pom-id]",
        label: "[data-t02-new-pom-label]",
        unit: "[data-t02-new-pom-unit]",
      } as const;
      form.querySelector<HTMLElement>(selectors[missingField])!.remove();
      const id = form.querySelector<HTMLInputElement>(selectors.id);
      const label = form.querySelector<HTMLInputElement>(selectors.label);
      const unit = form.querySelector<HTMLSelectElement>(selectors.unit);
      const definitionId = `fallback-${missingField}`;
      if (id) id.value = definitionId;
      if (label) label.value = "Fallback case";
      if (unit) unit.value = "cm";

      clickT02Action(host, "add-definition");

      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Measurement definition needs attention: correct the highlighted fields.");
      expect(host.querySelector(`[data-t02-definition-id="${definitionId}"]`)).toBeNull();
    } finally { state.close(); }
  });

  it("keeps POM required-field errors when an untagged select changes inside the add form", async () => {
    const state = await techPackHarness();
    try {
      const { host } = state;
      host.querySelector<HTMLElement>(".project-task-link[data-project-task='specification']")!.click();
      const form = host.querySelector<HTMLElement>(".t02-add-definition")!;
      clickT02Action(host, "add-definition");
      const idError = form.querySelector<HTMLElement>("#project-t02-pom-id-error")!;
      expect(idError.hidden).toBe(false);
      expect(idError.textContent).toBe("Enter a measurement ID.");

      const untaggedSelect = document.createElement("select");
      const option = document.createElement("option");
      option.value = "unrelated";
      option.textContent = "Unrelated choice";
      untaggedSelect.append(option);
      form.append(untaggedSelect);
      untaggedSelect.value = "unrelated";
      untaggedSelect.dispatchEvent(new Event("change", { bubbles: true }));

      expect(idError.hidden).toBe(false);
      expect(idError.textContent).toBe("Enter a measurement ID.");
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Measurement definition needs attention: correct the highlighted fields.");
    } finally { state.close(); }
  });

  it("edits and saves T01 from the project manager as one revision without replacing editor state", async () => {
    const state = await techPackHarness();
    try {
      const { workflow, host, manager } = state;
      const original = workflow.snapshot;
      const parentId = original.activeStyle.revisionHeadId!;
      const originalDesign = original.activeStyle.design;

      editT01Field(host, "cover.styleCode", "value", "TS-767");
      editT01Field(host, "cover.styleCode", "provenance", "USER_CAPTURED");
      editT01Field(host, "cover.styleCode", "provenance", "INHERITED");
      editT01Field(host, "cover.styleCode", "inheritedRevisionId", parentId);
      editT01Field(host, "cover.styleCode", "inheritedProvenance", "USER_CAPTURED");
      editT01Field(host, "cover.styleCode", "inheritedSourceRef", "parent-review-fixture");
      editT01Field(host, "cover.styleCode", "provenance", "USER_CAPTURED");
      editT01Field(host, "cover.styleCode", "evidenceStatus", "USER_CONFIRMED");
      editT01Field(host, "cover.styleCode", "validationStatus", "VALID");
      editT01Field(host, "cover.styleCode", "method", "Entered by the maker");
      editT01Field(host, "cover.styleCode", "capturedBy", "local maker");
      editT01Field(host, "cover.styleCode", "capturedAt", "2026-09-24T16:00:01.000Z");
      editT01Field(host, "cover.styleCode", "inputRefs", "maker-notes\nfit-session");
      editT01Field(host, "cover.styleCode", "evidenceRefs", "measurement-photo\nsource-document");
      editT01Field(host, "cover.styleCode", "unresolvedReason", "");
      editT01Field(host, "cover.styleCode", "nextAction", "");
      const unsupportedFieldProperty = document.createElement("input");
      unsupportedFieldProperty.dataset.t01Input = "true";
      unsupportedFieldProperty.dataset.t01FieldId = "cover.styleCode";
      unsupportedFieldProperty.dataset.t01FieldProperty = "unsupported";
      unsupportedFieldProperty.value = "ignored-property";
      host.append(unsupportedFieldProperty);
      unsupportedFieldProperty.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector("#project-manager-status")?.textContent).toBe("Unsaved changes. Save the technical specification to keep them.");
      unsupportedFieldProperty.remove();
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(false);
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")?.disabled).toBe(true);
      expect(host.querySelector("#project-freeze-guidance")?.textContent).toContain("Save or discard your specification edits first.");
      await (manager as unknown as { freezeOutputs(): Promise<void> }).freezeOutputs();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save or discard your specification edits first.");
      state.setUnsavedChanges(true);
      editT01Field(host, "cover.styleCode", "value", "TS-767");
      expect(host.querySelector("#project-freeze-guidance")?.textContent)
        .toContain("Save your style first.");

      const designDraft = {
        ...originalDesign,
        measurements: { ...originalDesign.measurements, chest: originalDesign.measurements.chest + 2 },
      };
      state.setCurrentDesign(designDraft);
      state.setUnsavedChanges(true);
      host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!.click();
      await vi.waitFor(
        () => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Saved as version r2."),
        { timeout: 15_000 },
      );

      const saved = workflow.snapshot;
      const appended = saved.styleRevisions.filter((revision) => revision.parentRevisionId === parentId);
      expect(appended).toHaveLength(1);
      expect(saved.styleRevisions).toHaveLength(original.styleRevisions.length + 1);
      expect(saved.activeStyle.revisionHeadId).toBe(appended[0]?.revisionId);
      expect(saved.activeStyle.design).toEqual(originalDesign);
      expect(saved.activeStyle.techPack).toMatchObject({
        revisionId: saved.activeStyle.revisionHeadId,
        revisionNumber: original.activeStyle.techPack.revisionNumber + 1,
        approval: { state: "DRAFT", revisionId: null, scopeFieldIds: [], changedBy: null, changedAt: null, manifestId: null },
        cover: { styleCode: {
          value: "TS-767", provenance: "USER_CAPTURED", inheritedFrom: null, method: "Entered by the maker",
          inputRefs: ["maker-notes", "fit-session"], evidenceRefs: ["measurement-photo", "source-document"],
        } },
      });
      expect(state.onStyleLoaded).not.toHaveBeenCalled();
      expect(state.manager).toBe(manager);
      expect(state.host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(true);
    } finally {
      state.close();
    }
  }, 60_000);

  it("returns a cover field to unresolved, with its reason and next step, when the maker empties what they typed, unless they confirmed it", async () => {
    const state = await techPackHarness();
    try {
      const { host } = state;
      const control = (property: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
        host.querySelector(`[data-t01-field-id="cover.styleCode"][data-t01-field-property="${property}"]`)!;
      editT01Field(host, "cover.styleCode", "value", "TS-767");
      expect(control("provenance").value).toBe("USER_SELECTED");
      expect(control("validationStatus").value).toBe("VALID");
      editT01Field(host, "cover.styleCode", "value", "");
      expect(control("provenance").value).toBe("UNRESOLVED");
      expect(control("validationStatus").value).toBe("INVALID");
      expect(control("unresolvedReason").value).toBe(EMPTY_COVER_REASON);
      expect(control("nextAction").value).toBe(EMPTY_COVER_ACTION);
      // Blank text in a field nobody has filled in leaves it unresolved.
      editT01Field(host, "cover.ownerLabel", "value", "   ");
      expect(host.querySelector<HTMLSelectElement>('[data-t01-field-id="cover.ownerLabel"][data-t01-field-property="provenance"]')!.value).toBe("UNRESOLVED");
      // Once the maker has confirmed the evidence, emptying the value does not quietly withdraw their decision.
      editT01Field(host, "cover.styleCode", "value", "TS-768");
      editT01Field(host, "cover.styleCode", "evidenceStatus", "USER_CONFIRMED");
      editT01Field(host, "cover.styleCode", "value", "");
      expect(control("provenance").value).toBe("USER_SELECTED");
      expect(control("evidenceStatus").value).toBe("USER_CONFIRMED");
    } finally {
      state.close();
    }
  }, 30_000);

  it("discards T01 drafts and blocks backup or freezing until the draft is resolved", async () => {
    const state = await techPackHarness();
    try {
      const { workflow, host, manager } = state;
      const handle = (manager as unknown as {
        handle(action: "discard-tech-pack" | "export-package" | "freeze-outputs"): Promise<void>;
      }).handle.bind(manager);
      const revisionHead = workflow.snapshot.activeStyle.revisionHeadId;

      editT01Field(host, "cover.styleCode", "value", "DRAFT-TO-DISCARD");
      await handle("discard-tech-pack");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Discarded. The saved version is unchanged.");
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(true);
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(revisionHead);

      editT01Field(host, "cover.styleCode", "value", "DRAFT-TO-KEEP-LOCAL");
      await handle("export-package");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("before exporting a backup");
      await handle("freeze-outputs");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save or discard your specification edits first.");
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(revisionHead);
      expect(workflow.snapshot.exportManifests).toHaveLength(0);
    } finally {
      state.close();
    }
  }, 20_000);

  it("reports empty and unchanged T01 save requests without adding a revision", async () => {
    const state = await techPackHarness();
    try {
      const { workflow, host, manager } = state;
      const initial = workflow.snapshot;
      const save = vi.spyOn(workflow, "saveActiveTechPack").mockResolvedValue(initial);
      const handle = (manager as unknown as {
        handle(action: "save-tech-pack"): Promise<void>;
      }).handle.bind(manager);

      await handle("save-tech-pack");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Nothing to save.");
      expect(save).not.toHaveBeenCalled();

      editT01Field(host, "cover.styleCode", "value", "UNCHANGED-RESPONSE");
      await handle("save-tech-pack");
      expect(save).toHaveBeenCalledTimes(1);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Nothing changed. The saved version is still");
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(initial.activeStyle.revisionHeadId);
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(true);
    } finally {
      state.close();
    }
  }, 20_000);

  it("confirms before leaving a T01 draft and respects the maker's response", async () => {
    let allowDiscard = false;
    const confirm = vi.fn(() => allowDiscard);
    const state = await techPackHarness({ confirm });
    try {
      const { host, manager, workflow } = state;
      const confirmDraftDiscard = (manager as unknown as {
        confirmTechPackDraftDiscard(): boolean;
      }).confirmTechPackDraftDiscard.bind(manager);
      const handle = (manager as unknown as {
        handle(action: "switch-project", styleId?: string, target?: HTMLElement): Promise<void>;
      }).handle.bind(manager);
      const other = document.createElement("button");
      other.dataset.projectId = "selected-local-project";
      const revisionHead = workflow.snapshot.activeStyle.revisionHeadId;

      expect(confirmDraftDiscard()).toBe(true);
      expect(confirm).not.toHaveBeenCalled();

      editT01Field(host, "cover.styleCode", "value", "UNSAVED-T01");
      expect(confirmDraftDiscard()).toBe(false);
      await handle("switch-project", undefined, other);
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Unsaved changes to discard: Specification"));
      expect(host.querySelector("#project-manager-status")?.textContent).toBe("Unsaved changes. Save the technical specification to keep them.");
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(revisionHead);

      allowDiscard = true;
      await handle("switch-project");
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(host.querySelector("#project-manager-status")?.textContent).toBe("That project is already open.");
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(revisionHead);
    } finally {
      state.close();
    }
  }, 20_000);

  it("rejects disconnected T01 controls and collection actions from a stale style draft", async () => {
    const state = await techPackHarness();
    try {
      const { host, manager, workflow } = state;
      const disconnected = document.createElement("input");
      disconnected.dataset.t01Input = "true";
      host.append(disconnected);
      disconnected.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("That field cannot be edited. Reload before continuing.");
      disconnected.remove();

      const missingAssignmentField = document.createElement("select");
      missingAssignmentField.dataset.t01Input = "true";
      missingAssignmentField.dataset.t01AssignmentField = "materialId";
      missingAssignmentField.dataset.t01AssignmentId = "missing-assignment";
      missingAssignmentField.value = "missing-material";
      host.append(missingAssignmentField);
      missingAssignmentField.dispatchEvent(new Event("change", { bubbles: true }));
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("That field cannot be edited. Reload before continuing.");
      missingAssignmentField.remove();

      const foreignDetails = document.createElement("details");
      host.append(foreignDetails);
      foreignDetails.dispatchEvent(new Event("toggle", { bubbles: true }));
      foreignDetails.remove();

      const missingField = document.createElement("input");
      missingField.dataset.t01Input = "true";
      missingField.dataset.t01FieldId = "missing.field";
      host.append(missingField);
      missingField.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("That field is no longer here. Reload before continuing.");
      missingField.remove();

      const nonFiniteNumber = document.createElement("input");
      nonFiniteNumber.type = "number";
      nonFiniteNumber.value = "2";
      nonFiniteNumber.dataset.t01Input = "true";
      nonFiniteNumber.dataset.t01FieldId = "cover.styleCode";
      Object.defineProperty(nonFiniteNumber, "valueAsNumber", { configurable: true, value: Number.NaN });
      host.append(nonFiniteNumber);
      nonFiniteNumber.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Enter a number, or mark the quantity as unknown.");
      nonFiniteNumber.remove();

      editT01Field(host, "cover.styleCode", "value", "OLD-STYLE-DRAFT");
      const previousStyleId = workflow.snapshot.activeStyle.id;
      await workflow.createStyle("Second T01 style", workflow.snapshot.activeStyle.design);
      expect(workflow.snapshot.activeStyle.id).not.toBe(previousStyleId);
      manager.refresh();
      expect(host.querySelector(".t01-editor")).not.toBeNull();
      clickT01Action(host, "add-colorway");
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("This edit belongs to another style. Reload the project before continuing.");
      expect(workflow.snapshot.activeStyle.techPack.colorways).toHaveLength(0);
      editT01Field(host, "cover.styleCode", "value", "LATE-OLD-STYLE-INPUT");
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("This edit belongs to another style. Reload the project before continuing.");
      expect(workflow.snapshot.activeStyle.techPack.cover.styleCode.value).not.toBe("LATE-OLD-STYLE-INPUT");

      // A late Advanced JSON commit is rejected for the stale draft but keeps the typed text and the open editor.
      const savedPomData = workflow.snapshot.activeStyle.techPack.pomData;
      const staleAdvanced = host.querySelector<HTMLDetailsElement>("[data-t02-advanced]")!;
      staleAdvanced.open = true;
      const staleDefinitions = host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!;
      staleDefinitions.value = "{ late";
      staleDefinitions.dispatchEvent(new Event("change", { bubbles: true }));
      expect(staleDefinitions.isConnected && staleAdvanced.open).toBe(true);
      expect(staleDefinitions.value).toBe("{ late");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("This edit belongs to another style. Reload the project before continuing.");
      expect(host.querySelector("[data-t02-empty='definitions']")).not.toBeNull();
      expect(workflow.snapshot.activeStyle.techPack.pomData).toEqual(savedPomData);
    } finally {
      state.close();
    }
  }, 20_000);

  it("adds, explicitly links, and safely removes local T01 material, BOM, colorway, and assignment records", async () => {
    const generatedIds = [
      "80000000-0000-4000-8000-000000000001", // colorway
      "80000000-0000-4000-8000-000000000002", // fabric
      "80000000-0000-4000-8000-000000000003", // trim
      "80000000-0000-4000-8000-000000000004", // BOM row
      "80000000-0000-4000-8000-000000000005", // assignment
      "80000000-0000-4000-8000-000000000006", // second BOM row
      "80000000-0000-4000-8000-000000000007", // second colorway
      "80000000-0000-4000-8000-000000000008", // second colorway assignment
    ];
    const colorwayId = "80000000-0000-4000-8000-000000000001";
    const secondColorwayId = "80000000-0000-4000-8000-000000000007";
    const secondAssignmentId = "80000000-0000-4000-8000-000000000008";
    const state = await techPackHarness({ techPackIdFactory: () => generatedIds.shift()! });
    try {
      const { host, manager, workflow } = state;
      const save = vi.spyOn(workflow, "saveActiveTechPack");
      clickT01Action(host, "add-bom-row", true);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Add a material before adding a BOM row");

      clickT01Action(host, "add-colorway");
      expect(host.querySelector(`[data-t01-colorway="${colorwayId}"]`)).not.toBeNull();
      const addAssignment = host.querySelector<HTMLButtonElement>(
        `[data-t01-colorway="${colorwayId}"] [data-t01-action="add-assignment"]`,
      )!;
      addAssignment.dataset.t01ColorwayId = "missing-colorway";
      addAssignment.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That colorway is no longer here. Reload before adding to it.");
      addAssignment.dataset.t01ColorwayId = colorwayId;
      clickT01Action(host, "add-assignment", true);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose a BOM row and a material first.");

      clickT01Action(host, "add-fabric");
      clickT01Action(host, "add-trim");
      const fabricId = "80000000-0000-4000-8000-000000000002";
      const trimId = "80000000-0000-4000-8000-000000000003";
      expect(host.querySelector(`[data-t01-material="${fabricId}"]`)).not.toBeNull();
      expect(host.querySelector(`[data-t01-material="${trimId}"]`)?.getAttribute("data-t01-material-category")).toBe("trim");

      const unattachedBomAction = document.createElement("button");
      unattachedBomAction.type = "button";
      unattachedBomAction.dataset.t01Action = "add-bom-row";
      host.append(unattachedBomAction);
      unattachedBomAction.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose a material for this BOM row");
      unattachedBomAction.remove();

      const materialCategory = host.querySelector<HTMLSelectElement>(`[data-t01-material-id="${fabricId}"][data-t01-material-field="category"]`)!;
      materialCategory.value = "bad-category";
      materialCategory.dispatchEvent(new Event("change", { bubbles: true }));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose Fabric or Trim");
      await (manager as unknown as {
        handle(action: "save-tech-pack"): Promise<void>;
      }).handle.call(manager, "save-tech-pack");
      expect(save).not.toHaveBeenCalled();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose Fabric or Trim");
      const repairedCategory = host.querySelector<HTMLSelectElement>(`[data-t01-material-id="${fabricId}"][data-t01-material-field="category"]`)!;
      const newBomMaterial = host.querySelector<HTMLSelectElement>("[data-t01-new-bom-material]")!;
      const fabricOption = newBomMaterial.options[1]!;
      expect(fabricOption.textContent).toBe("Material 1: Fabric");
      repairedCategory.value = "trim";
      repairedCategory.dispatchEvent(new Event("change", { bubbles: true }));
      expect(newBomMaterial.options[1]).toBe(fabricOption);
      expect(fabricOption.textContent).toBe("Material 1: Trim");
      repairedCategory.value = "fabric";
      repairedCategory.dispatchEvent(new Event("change", { bubbles: true }));
      editT01Field(host, `material.${fabricId}.name`, "value", "Cotton jersey");
      editT01Field(host, `material.${trimId}.name`, "value", "Cotton jersey");
      expect([...newBomMaterial.options].map((option) => [option.value, option.textContent])).toEqual([
        ["", "Choose a material"], [fabricId, "Material 1: Cotton jersey"], [trimId, "Material 2: Cotton jersey"],
      ]);
      expect(newBomMaterial.value).toBe("");
      clickT01Action(host, "add-bom-row");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose a material for this BOM row");
      newBomMaterial.selectedIndex = 2;
      expect(newBomMaterial.value).toBe(trimId);
      clickT01Action(host, "add-bom-row");
      const rowId = "80000000-0000-4000-8000-000000000004";
      expect(host.querySelector(`[data-t01-bom-row="${rowId}"]`)).not.toBeNull();
      for (const field of [`material.${fabricId}.name`, `material.${trimId}.name`]) {
        editT01Field(host, field, "provenance", "USER_CAPTURED");
        editT01Field(host, field, "method", "Entered in the specification");
      }
      const construction = host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!;
      const validConstruction = construction.value;
      construction.value = "{";
      construction.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("not in the expected shape");
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(true);

      const firstRowMaterial = host.querySelector<HTMLSelectElement>(`[data-t01-bom-field="materialId"][data-t01-bom-row-id="${rowId}"]`)!;
      expect(firstRowMaterial.value).toBe(trimId);
      const pendingMaterial = host.querySelector<HTMLSelectElement>("[data-t01-new-bom-material]")!;
      pendingMaterial.value = trimId;
      const trimOption = pendingMaterial.selectedOptions[0]!;
      const trimLabelText = trimOption.firstChild;
      const nameInput = host.querySelector<HTMLInputElement>(`[data-t01-field-id="material.${trimId}.name"][data-t01-field-property="value"]`)!;
      nameInput.focus();
      editT01Field(host, `material.${trimId}.name`, "value", "Cotton rib");
      expect(document.activeElement).toBe(nameInput);
      expect(host.querySelector("[data-t01-new-bom-material]")).toBe(pendingMaterial);
      expect(pendingMaterial.value).toBe(trimId);
      expect(pendingMaterial.selectedOptions[0]).toBe(trimOption);
      expect(trimOption.firstChild).toBe(trimLabelText);
      expect(trimOption.textContent).toBe("Material 2: Cotton rib");
      expect(firstRowMaterial.selectedOptions[0]?.textContent).toBe("Material 2: Cotton rib");
      expect(construction.value).toBe("{");
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(true);
      expect(host.querySelector<HTMLButtonElement>("[data-t01-row-save]")?.disabled).toBe(true);
      expect(save).not.toHaveBeenCalled();

      construction.value = validConstruction;
      construction.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(false);

      const pendingRow = host.querySelector<HTMLSelectElement>(`[data-t01-colorway="${colorwayId}"] [data-t01-new-assignment-row]`)!;
      pendingRow.value = rowId;
      const rowOption = pendingRow.selectedOptions[0]!;
      editT01Field(host, `bom.${rowId}.componentRef`, "value", "Front panel");
      expect(pendingRow.selectedOptions[0]).toBe(rowOption);
      expect(rowOption.textContent).toBe("BOM row 1: Front panel");

      host.querySelector<HTMLSelectElement>(`[data-t01-colorway="${colorwayId}"] [data-t01-new-assignment-row]`)!.value = rowId;
      host.querySelector<HTMLSelectElement>(`[data-t01-colorway="${colorwayId}"] [data-t01-new-assignment-material]`)!.value = fabricId;
      clickT01Action(host, "add-assignment");
      const assignmentId = "80000000-0000-4000-8000-000000000005";
      expect(host.querySelector(`[data-t01-assignment="${assignmentId}"]`)).not.toBeNull();
      expect(host.querySelector(`[data-t01-assignment="${assignmentId}"]`)?.getAttribute("data-t01-assignment-bom-row")).toBe(rowId);
      host.querySelector<HTMLSelectElement>(`[data-t01-colorway="${colorwayId}"] [data-t01-new-assignment-row]`)!.value = rowId;
      host.querySelector<HTMLSelectElement>(`[data-t01-colorway="${colorwayId}"] [data-t01-new-assignment-material]`)!.value = fabricId;
      clickT01Action(host, "add-assignment");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("This colorway already has an entry for that BOM row.");
      expect(host.querySelectorAll(`[data-t01-assignment="${assignmentId}"]`)).toHaveLength(1);

      const secondBomMaterial = host.querySelector<HTMLSelectElement>("[data-t01-new-bom-material]")!;
      secondBomMaterial.value = fabricId;
      clickT01Action(host, "add-bom-row");
      const secondRowId = "80000000-0000-4000-8000-000000000006";
      expect(host.querySelector(`[data-t01-bom-row="${secondRowId}"]`)).not.toBeNull();
      clickT01Action(host, "add-colorway");
      expect(host.querySelector(`[data-t01-colorway="${secondColorwayId}"]`)).not.toBeNull();
      const unattachedAssignmentAction = document.createElement("button");
      unattachedAssignmentAction.type = "button";
      unattachedAssignmentAction.dataset.t01Action = "add-assignment";
      unattachedAssignmentAction.dataset.t01ColorwayId = secondColorwayId;
      host.append(unattachedAssignmentAction);
      unattachedAssignmentAction.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose a BOM row and a material first.");
      unattachedAssignmentAction.remove();
      const secondColorway = host.querySelector(`[data-t01-colorway="${secondColorwayId}"]`)!;
      secondColorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-row]")!.value = secondRowId;
      secondColorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-material]")!.value = fabricId;
      secondColorway.querySelector<HTMLButtonElement>('[data-t01-action="add-assignment"]')!.click();
      expect(host.querySelector(`[data-t01-assignment="${secondAssignmentId}"]`)).not.toBeNull();
      const secondRowMaterial = host.querySelector<HTMLSelectElement>(
        `[data-t01-bom-field="materialId"][data-t01-bom-row-id="${secondRowId}"]`,
      )!;
      secondRowMaterial.value = trimId;
      secondRowMaterial.dispatchEvent(new Event("change", { bubbles: true }));
      expect(secondRowMaterial.value).toBe(trimId);
      secondRowMaterial.value = fabricId;
      secondRowMaterial.dispatchEvent(new Event("change", { bubbles: true }));
      const assignmentRow = host.querySelector<HTMLSelectElement>(
        `[data-t01-assignment-field="bomRowId"][data-t01-assignment-id="${assignmentId}"]`,
      )!;
      assignmentRow.value = secondRowId;
      assignmentRow.dispatchEvent(new Event("change", { bubbles: true }));
      expect(assignmentRow.value).toBe(secondRowId);
      assignmentRow.value = rowId;
      assignmentRow.dispatchEvent(new Event("change", { bubbles: true }));
      const assignmentMaterial = host.querySelector<HTMLSelectElement>(
        `[data-t01-assignment-field="materialId"][data-t01-assignment-id="${assignmentId}"]`,
      )!;
      assignmentMaterial.value = trimId;
      assignmentMaterial.dispatchEvent(new Event("change", { bubbles: true }));
      expect(assignmentMaterial.value).toBe(trimId);
      assignmentMaterial.value = fabricId;
      assignmentMaterial.dispatchEvent(new Event("change", { bubbles: true }));

      const unsupportedAssignmentField = document.createElement("select");
      unsupportedAssignmentField.dataset.t01Input = "true";
      unsupportedAssignmentField.dataset.t01AssignmentField = "unsupported";
      unsupportedAssignmentField.dataset.t01AssignmentId = assignmentId;
      host.append(unsupportedAssignmentField);
      unsupportedAssignmentField.dispatchEvent(new Event("change", { bubbles: true }));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That colorway field cannot be edited. Reload before continuing.");
      unsupportedAssignmentField.remove();
      assignmentMaterial.dispatchEvent(new Event("change", { bubbles: true }));

      editT01Field(host, `bom.${rowId}.componentRef`, "provenance", "USER_CAPTURED");
      editT01Field(host, `bom.${rowId}.componentRef`, "method", "Entered in the specification");
      await (manager as unknown as { handle(action: "save-tech-pack"): Promise<void> }).handle("save-tech-pack");
      const saved = workflow.snapshot.activeStyle.techPack;
      expect(saved.bomRows.map((row) => [row.id, row.materialId])).toEqual([[rowId, trimId], [secondRowId, fabricId]]);
      expect(saved.colorways.find((colorway) => colorway.id === colorwayId)?.assignments[0]?.materialId).toBe(fabricId);
      expect(saved.bomRows.find((row) => row.id === rowId)?.componentRef.value).toBe("Front panel");
      const savedMaterial = host.querySelector<HTMLSelectElement>(`[data-t01-bom-field="materialId"][data-t01-bom-row-id="${rowId}"]`)!;
      expect(savedMaterial.value).toBe(trimId);
      expect(savedMaterial.selectedOptions[0]?.textContent).toBe("Material 2: Cotton rib");

      editT01Field(host, `material.${fabricId}.unitCost`, "value", "2.75");
      editT01Field(host, `material.${fabricId}.currency`, "value", "USD");
      editT01Field(host, `material.${fabricId}.costBasis`, "value", "per metre");
      editT01Field(host, `material.${fabricId}.weight`, "unit", "g/m²");
      editT01Field(host, `bom.${rowId}.quantity`, "value", "3.5");
      editT01Field(host, `bom.${rowId}.quantityBasis`, "value", "per-garment");
      const unitCost = host.querySelector<HTMLInputElement>(`[data-t01-field-id="material.${fabricId}.unitCost"][data-t01-field-property="value"]`);
      const currency = host.querySelector<HTMLInputElement>(`[data-t01-field-id="material.${fabricId}.currency"][data-t01-field-property="value"]`);
      const costBasis = host.querySelector<HTMLInputElement>(`[data-t01-field-id="material.${fabricId}.costBasis"][data-t01-field-property="value"]`);
      const quantity = host.querySelector<HTMLInputElement>(`[data-t01-field-id="bom.${rowId}.quantity"][data-t01-field-property="value"]`);
      const quantityBasis = host.querySelector<HTMLInputElement>(`[data-t01-field-id="bom.${rowId}.quantityBasis"][data-t01-field-property="value"]`);
      expect(unitCost?.value).toBe("2.75");
      expect(currency?.value).toBe("USD");
      expect(costBasis?.value).toBe("per metre");
      expect(host.querySelector<HTMLInputElement>(
        `[data-t01-field-id="material.${fabricId}.weight"][data-t01-field-property="unit"]`,
      )?.value).toBe("g/m²");
      expect(quantity?.value).toBe("3.5");
      expect(quantityBasis?.value).toBe("per-garment");
      expect(host.querySelector("[data-t01-total]")).toBeNull();

      const requiredness = host.querySelector<HTMLSelectElement>(`[data-t01-bom-field="requiredness"][data-t01-bom-row-id="${rowId}"]`)!;
      requiredness.value = "false";
      requiredness.dispatchEvent(new Event("change", { bubbles: true }));
      requiredness.value = "";
      requiredness.dispatchEvent(new Event("change", { bubbles: true }));
      editT01Field(host, `material.${fabricId}.weight`, "value", "");
      expect(host.querySelector("#project-manager-status")?.textContent).toBe("Unsaved changes. Save the technical specification to keep them.");

      const removeFabric = host.querySelector<HTMLButtonElement>(
        `[data-t01-material="${fabricId}"] [data-t01-action="remove-material"]`,
      )!;
      removeFabric.dataset.t01MaterialId = "missing-material";
      removeFabric.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That material is no longer here. Reload before continuing.");
      expect(host.querySelector(`[data-t01-material="${fabricId}"]`)).not.toBeNull();
      removeFabric.dataset.t01MaterialId = fabricId;
      removeFabric.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Change or remove its BOM rows and colorway entries first.");
      const removeBomRow = host.querySelector<HTMLButtonElement>(
        `[data-t01-bom-row="${rowId}"] [data-t01-action="remove-bom-row"]`,
      )!;
      removeBomRow.dataset.t01BomRowId = "missing-bom-row";
      removeBomRow.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That BOM row is no longer here. Reload before continuing.");
      expect(host.querySelector(`[data-t01-bom-row="${rowId}"]`)).not.toBeNull();
      removeBomRow.dataset.t01BomRowId = rowId;
      removeBomRow.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Remove this row's colorway entries first.");
      host.querySelector<HTMLButtonElement>(
        `[data-t01-assignment="${secondAssignmentId}"] [data-t01-action="remove-assignment"]`,
      )!.click();
      expect(host.querySelector(`[data-t01-assignment="${secondAssignmentId}"]`)).toBeNull();
      const removeAssignment = host.querySelector<HTMLButtonElement>(
        `[data-t01-assignment="${assignmentId}"] [data-t01-action="remove-assignment"]`,
      )!;
      removeAssignment.dataset.t01AssignmentId = "missing-assignment";
      removeAssignment.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That colorway entry is no longer here. Reload before continuing.");
      expect(host.querySelector(`[data-t01-assignment="${assignmentId}"]`)).not.toBeNull();
      removeAssignment.dataset.t01AssignmentId = assignmentId;
      removeAssignment.click();
      expect(host.querySelector(`[data-t01-assignment="${assignmentId}"]`)).toBeNull();
      clickT01Action(host, "remove-bom-row");
      expect(host.querySelector(`[data-t01-bom-row="${rowId}"]`)).toBeNull();
      clickT01Action(host, "remove-bom-row");
      expect(host.querySelector(`[data-t01-bom-row="${secondRowId}"]`)).toBeNull();
      clickT01Action(host, "remove-material");
      expect(host.querySelector(`[data-t01-material="${fabricId}"]`)).toBeNull();
      clickT01Action(host, "remove-material");
      expect(host.querySelector(`[data-t01-material="${trimId}"]`)).toBeNull();
      const removeColorway = host.querySelector<HTMLButtonElement>(
        `[data-t01-colorway="${colorwayId}"] [data-t01-action="remove-colorway"]`,
      )!;
      removeColorway.dataset.t01ColorwayId = "missing-colorway";
      removeColorway.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("That colorway is no longer here. Reload before continuing.");
      expect(host.querySelector(`[data-t01-colorway="${colorwayId}"]`)).not.toBeNull();
      removeColorway.dataset.t01ColorwayId = colorwayId;
      removeColorway.click();
      expect(host.querySelector(`[data-t01-colorway="${colorwayId}"]`)).toBeNull();

      const unsupportedAction = document.createElement("button");
      unsupportedAction.type = "button";
      unsupportedAction.dataset.t01Action = "unsupported-action";
      host.append(unsupportedAction);
      unsupportedAction.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toBe("That action is not available here.");
    } finally {
      state.close();
    }
  }, 120_000);

  it("uses secure browser IDs as a fallback and rejects an empty generated ID", async () => {
    const browserId = "90000000-0000-4000-8000-000000000001";
    vi.stubGlobal("crypto", { randomUUID: () => browserId });
    try {
      const fallback = await techPackHarness();
      try {
        clickT01Action(fallback.host, "add-colorway");
        expect(fallback.host.querySelector(`[data-t01-colorway="${browserId}"]`)).not.toBeNull();
      } finally {
        fallback.close();
      }
    } finally {
      vi.unstubAllGlobals();
    }

    const rejected = await techPackHarness({ techPackIdFactory: () => "" });
    try {
      const action = document.createElement("button");
      action.dataset.t01Action = "add-colorway";
      expect(() => (rejected.manager as unknown as {
        handleTechPackAction(target: HTMLElement): void;
      }).handleTechPackAction(action)).toThrow("Secure local IDs are unavailable");
      expect(rejected.workflow.snapshot.activeStyle.techPack.colorways).toHaveLength(0);
    } finally {
      rejected.close();
    }
  }, 15_000);

  it("uses the exact legacy project message by default and the clearer local-storage message when enabled", () => {
    const legacy = harness();
    const clarity = harness("Project data is stored locally on this device.");
    try {
      expect(legacy.host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toBe("Saved project is ready on this device.");
      expect(clarity.host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toBe("Project data is stored locally on this device.");
    } finally {
      legacy.host.remove();
      clarity.host.remove();
      document.querySelector("#project-operation-cancel")?.remove();
    }
  });

  it("maps absent and present style recovery to the runtime payload consistently", () => {
    const loaded = loadedProject();
    expect(recoveryPayloadOrNull(loaded)).toBeNull();
    expect(recoveryPayloadOrNull({
      ...loaded,
      activeRecovery: { schemaVersion: 2, styleId: STYLE_ID, payload: { fabric: "#123456" } } as NonNullable<LoadedProject["activeRecovery"]>,
    })).toEqual({ fabric: "#123456" });
  });

  it("shows an actionable existing freeze blocker without enabling output capture", async () => {
    const { host, manager, setUnsavedChanges } = harness(undefined, () => "Review the approved plan first.");
    try {
      (manager as unknown as { busy: boolean }).busy = true;
      (manager as unknown as { updateTechPackStatus(message: string): void }).updateTechPackStatus("Working locally.");
      expect(host.querySelector("#project-freeze-guidance")?.textContent).toBe("");
      (manager as unknown as { busy: boolean }).busy = false;
      setUnsavedChanges(false);
      manager.refresh();
      expect(host.querySelector("#project-freeze-guidance")?.textContent)
        .toBe("Review the approved plan first.");
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")?.disabled).toBe(true);
    } finally {
      host.remove();
      document.querySelector("#project-operation-cancel")?.remove();
    }

    const getFreezeBlocker = vi.fn(() => null);
    const ready = await techPackHarness({ getFreezeBlocker });
    try {
      (ready.manager as unknown as { updateTechPackStatus(message: string): void }).updateTechPackStatus("Ready.");
      expect(ready.host.querySelector("#project-manager-status")?.textContent).toBe("Ready.");
      expect(getFreezeBlocker).toHaveBeenCalled();
      expect(ready.host.querySelector("#project-freeze-guidance")?.textContent).toBe("");
      expect(ready.host.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")?.disabled).toBe(false);
    } finally {
      ready.close();
    }

    const needsReview = await techPackHarness({ canFreezeOutputs: () => false, getFreezeBlocker: () => null });
    try {
      (needsReview.manager as unknown as { updateTechPackStatus(message: string): void }).updateTechPackStatus("Review needed.");
      expect(needsReview.host.querySelector("#project-freeze-guidance")?.textContent)
        .toBe("Fix the problems on Check, then save your style.");
      expect(needsReview.host.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")?.disabled).toBe(true);
    } finally {
      needsReview.close();
    }
  });

  it("labels unmatched frozen revisions as historical and forwards restore recovery to the editor", async () => {
    const rendered = harness();
    try {
      const snapshot = loadedProject();
      const knownRevisionId = "77777777-7777-4777-8777-777777777777";
      rendered.setSnapshot({
        ...snapshot,
        styleRevisions: [{
          revisionId: knownRevisionId,
          styleId: STYLE_ID,
          revisionNumber: 7,
          createdAt: TIME,
          parentRevisionId: null,
          revisionContentDigest: "c".repeat(64),
        } as unknown as LoadedProject["styleRevisions"][number]],
        exportManifests: [
          {
            manifestId: "33333333-3333-4333-8333-333333333333",
            styleId: STYLE_ID,
            revisionId: "44444444-4444-4444-8444-444444444444",
            capturedAt: TIME,
            packetDigest: "a".repeat(64),
            payload: { revisionId: "44444444-4444-4444-8444-444444444444" },
            artifacts: [{ artifactId: "selected-size-svg", displayName: "old.svg", byteLength: 8, sha256: "b".repeat(64) }],
          } as unknown as LoadedProject["exportManifests"][number],
          {
            manifestId: "88888888-8888-4888-8888-888888888888",
            styleId: STYLE_ID,
            revisionId: knownRevisionId,
            capturedAt: TIME,
            packetDigest: "d".repeat(64),
            payload: { revisionId: knownRevisionId },
            artifacts: [{ artifactId: "selected-size-svg", displayName: "captured.svg", byteLength: 10, sha256: "e".repeat(64) }],
          } as unknown as LoadedProject["exportManifests"][number],
        ],
      });
      rendered.manager.refresh();
      expect(rendered.host.querySelector(".project-revision-history")?.textContent)
        .toContain("Older version r7");
      const timeline = rendered.host.querySelector<HTMLOListElement>(".project-timeline")!;
      const kinds = [...timeline.children].map((entry) => (entry as HTMLElement).dataset.timelineKind);
      expect(kinds).toEqual(["draft", "saved"]);
      expect(timeline.children[0]!.textContent).toContain("Save the style to keep these changes as a version.");
      expect(timeline.children[0]!.textContent).not.toContain("recovery draft");
      const saved = timeline.children[1] as HTMLElement;
      expect(saved.getAttribute("aria-current")).toBeNull();
      expect(saved.querySelector<HTMLButtonElement>("[data-project-action='restore-revision']")!.disabled).toBe(false);
      expect(saved.querySelector(".project-timeline-frozen")?.textContent).toContain("Download captured.svg");
      expect(saved.querySelector(".project-timeline-frozen")?.textContent).not.toContain("old.svg");
      const unlinked = rendered.host.querySelector(".project-revision-history > ol.project-timeline:last-of-type")!;
      expect(unlinked.previousElementSibling?.textContent).toBe("Kept copies of versions not listed");
      expect(unlinked.textContent).toContain("Download old.svg");

      rendered.setUnsavedChanges(false);
      rendered.setSnapshot({
        ...snapshot,
        activeStyle: { ...snapshot.activeStyle, revisionHeadId: knownRevisionId },
        activeRecovery: { schemaVersion: 2, styleId: STYLE_ID, payload: {} } as LoadedProject["activeRecovery"],
        styleRevisions: [{
          revisionId: knownRevisionId, styleId: STYLE_ID, revisionNumber: 7, createdAt: TIME,
          parentRevisionId: null, revisionContentDigest: "c".repeat(64),
        } as unknown as LoadedProject["styleRevisions"][number]],
        exportManifests: [],
      });
      rendered.manager.refresh();
      const recovered = rendered.host.querySelector<HTMLOListElement>(".project-timeline")!;
      expect(recovered.children[0]!.textContent)
        .toBe("Recovery draftNo unsaved changes. A recovery draft of this style is on this device.");
      expect(recovered.children[1]!.getAttribute("aria-current")).toBe("true");
      expect(recovered.children[1]!.querySelector(".project-timeline-kind")?.textContent).toBe("Saved version r7 · current");
      expect(recovered.children[1]!.querySelector<HTMLButtonElement>("[data-project-action='restore-revision']")!.disabled).toBe(true);
      expect(recovered.children[1]!.querySelector(".project-timeline-frozen")).toBeNull();
      expect(rendered.host.querySelector(".project-revision-history")?.textContent).toContain("No kept copies yet.");

      rendered.setSnapshot({ ...snapshot, activeRecovery: { schemaVersion: 2, styleId: STYLE_TWO_ID, payload: {} } as LoadedProject["activeRecovery"] });
      rendered.manager.refresh();
      expect(rendered.host.querySelector(".project-timeline")).toBeNull();
      expect(rendered.host.querySelector(".project-revision-history")?.textContent).toContain("No earlier saved versions yet.");
    } finally {
      rendered.host.remove();
      document.querySelector("#project-operation-cancel")?.remove();
    }

    const restoredManager = harness();
    try {
      restoredManager.setUnsavedChanges(false);
      const base = loadedProject();
      const loaded: LoadedProject = {
        ...base,
        activeStyle: { ...base.activeStyle, revisionHeadId: "55555555-5555-4555-8555-555555555555" },
        activeRecovery: {
          schemaVersion: 2,
          styleId: STYLE_ID,
          payload: { fabric: "#123456" },
        } as LoadedProject["activeRecovery"],
        styleRevisions: [],
      };
      const workflow = restoredManager.workflow as unknown as {
        restoreStyleRevision: (revisionId: string) => Promise<LoadedProject>;
      };
      workflow.restoreStyleRevision = vi.fn(async () => loaded);
      const target = document.createElement("button");
      target.dataset.revisionId = "66666666-6666-4666-8666-666666666666";
      await (restoredManager.manager as unknown as {
        handle(action: string, styleId?: string, target?: HTMLElement | null): Promise<void>;
      }).handle("restore-revision", undefined, target);
      expect(restoredManager.onStyleLoaded).toHaveBeenCalledWith(loaded, { fabric: "#123456" });
      expect(restoredManager.host.querySelector("#project-manager-status")?.textContent).toContain("Restored as a new version.");
    } finally {
      restoredManager.host.remove();
      document.querySelector("#project-operation-cancel")?.remove();
    }
  });

  it("compares and restores immutable revisions, freezes all seven exact outputs, and retrieves stored bytes", async () => {
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    vi.stubGlobal("Blob", NodeBlob);
    const projectId = "11111111-1111-4111-8111-111111111111";
    const styleId = "22222222-2222-4222-8222-222222222222";
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `project-revision-ui-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: { getItem: () => null },
      idFactory: (() => {
        const ids = [projectId, styleId];
        return () => ids.shift() ?? "33333333-3333-4333-8333-333333333333";
      })(),
      now: () => TIME,
    });
    const host = document.createElement("div");
    document.body.append(host);
    const onStyleLoaded = vi.fn();
    const downloaded: Array<{ filename: string; content: string }> = [];
    let unsaved = false;
    let freezeReady = true;
    let permitDownload = true;
    const allArtifacts = [
      ["selected-size-a0-pdf", "pdf"], ["selected-size-dxf", "dxf"], ["selected-size-svg", "svg"],
      ["selected-size-tiled-pdf", "pdf"], ["whole-run-projector-svg", "svg"],
      ["whole-run-surface-sheet-svg", "svg"], ["whole-run-tech-pack-pdf", "pdf"],
    ] as const;
    const outputSet = {
      selectedSizes: [{ sizeId: "tee-step-1", label: "S" }],
      artifacts: allArtifacts.map(([artifactId, extension]) => ({
        artifactId,
        extension,
        displayName: artifactId === "selected-size-svg" ? "../unsafe.svg" : `${artifactId}.${extension}`,
        mediaType: extension === "svg" ? "image/svg+xml" : extension === "dxf" ? "image/vnd.dxf" : "application/pdf",
        content: `frozen:${artifactId}`,
      })),
    };
    const getFrozenOutputSet = vi.fn(async () => outputSet);
    const manager = new ProjectManager({
      host,
      workflow,
      getCurrentDesign: () => workflow.snapshot.activeStyle.design,
      getBlankDesign: () => workflow.snapshot.activeStyle.design,
      hasUnsavedChanges: () => unsaved,
      onStyleLoaded,
      setBusy: (busy) => { host.inert = busy; },
      confirm: () => false,
      canFreezeOutputs: () => freezeReady,
      getFrozenOutputSet,
      saveFrozenArtifact: async (filename, bytes) => {
        downloaded.push({ filename, content: await bytes.text() });
        return permitDownload;
      },
    });
    try {
      const firstRevisionId = workflow.snapshot.activeStyle.revisionHeadId!;
      const changed = {
        ...workflow.snapshot.activeStyle.design,
        measurements: { ...workflow.snapshot.activeStyle.design.measurements, chest: workflow.snapshot.activeStyle.design.measurements.chest + 5 },
      };
      await workflow.saveActiveDesign(changed);
      manager.refresh();
      const secondRevisionId = workflow.snapshot.activeStyle.revisionHeadId!;
      expect(secondRevisionId).not.toBe(firstRevisionId);
      expect(workflow.compareStyleRevisions(firstRevisionId, secondRevisionId)).toContain("design.measurements.chest");
      host.querySelector<HTMLSelectElement>("#revision-left")!.value = firstRevisionId;
      host.querySelector<HTMLSelectElement>("#revision-left")!.dispatchEvent(new Event("change", { bubbles: true }));
      host.querySelector<HTMLSelectElement>("#revision-right")!.value = secondRevisionId;
      host.querySelector<HTMLSelectElement>("#revision-right")!.dispatchEvent(new Event("change", { bubbles: true }));
      host.querySelector<HTMLButtonElement>("[data-project-action='compare-revisions']")!.click();
      expect(host.querySelector(".project-revision-comparison")?.textContent).toContain("design.measurements.chest");
      expect(host.querySelector(".project-revision-comparison")?.textContent).toContain("fieldObservations");

      const restore = host.querySelector<HTMLButtonElement>(`[data-project-action='restore-revision'][data-revision-id='${firstRevisionId}']`)!;
      restore.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Restored as version r3."));
      expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(STANDARD_M.chest);
      expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(firstRevisionId);
      expect(workflow.snapshot.styleRevisions).toHaveLength(3);
      expect(onStyleLoaded).toHaveBeenCalledOnce();

      const freezeButton = () => host.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
      const status = () => host.querySelector("#project-manager-status")?.textContent;
      const freezeOutputs = vi.spyOn(workflow, "freezeOutputs");
      const holdPreparation = (): (() => void) => {
        let release!: () => void;
        getFrozenOutputSet.mockImplementationOnce(() => {
          expect(host.inert).toBe(true);
          expect(freezeButton().disabled).toBe(true);
          return new Promise<typeof outputSet>((resolve) => { release = () => resolve(outputSet); });
        });
        expect(freezeButton().disabled).toBe(false);
        freezeButton().click();
        expect(release).toBeDefined();
        return release;
      };
      const expectNoCapture = async (): Promise<void> => {
        expect(host.inert).toBe(false);
        expect(freezeOutputs).not.toHaveBeenCalled();
        expect((await workflow.repository.readActiveProject())?.exportManifests).toEqual([]);
      };

      const releaseBeforeNewHead = holdPreparation();
      const restoredRevisionId = workflow.snapshot.activeStyle.revisionHeadId;
      const advanced = await workflow.saveActiveDesign(changed);
      const retryRevisionId = advanced.activeStyle.revisionHeadId;
      expect(retryRevisionId).not.toBe(restoredRevisionId);
      releaseBeforeNewHead();
      await vi.waitFor(() => expect(status()).toBe("The saved version changed. Keep a copy again."));
      await expectNoCapture();

      host.querySelector<HTMLDetailsElement>(".project-manager-details")!.querySelector("summary")!.click();
      await vi.waitFor(() => expect(host.querySelector(".t01-editor")).not.toBeNull());
      const releaseBeforeDraft = holdPreparation();
      const savedSpec = workflow.snapshot.activeStyle.techPack;
      const nameFieldId = savedSpec.cover.styleName.fieldId;
      const draftName = "Unsaved specification during preparation";
      // The inert UI blocks real edits. Dispatch a field event to exercise the post-await guard.
      editT01Field(host, nameFieldId, "value", draftName);
      releaseBeforeDraft();
      await vi.waitFor(() => expect(status()).toBe("Save or discard your specification edits, then keep a copy again."));
      await expectNoCapture();
      expect(freezeButton().disabled).toBe(true);
      expect(host.querySelector<HTMLInputElement>(
        `[data-t01-field-id="${nameFieldId}"][data-t01-field-property="value"]`,
      )?.value).toBe(draftName);
      expect((await workflow.repository.readActiveProject())?.activeStyle.techPack).toEqual(savedSpec);
      host.querySelector<HTMLButtonElement>("[data-project-action='discard-tech-pack']")!.click();

      const releaseBeforeUnsaved = holdPreparation();
      unsaved = true;
      releaseBeforeUnsaved();
      await vi.waitFor(() => expect(status()).toBe("Save your style, then keep a copy again."));
      await expectNoCapture();
      unsaved = false;
      manager.refresh();

      const releaseBeforeBlocked = holdPreparation();
      freezeReady = false;
      releaseBeforeBlocked();
      const notReady = "The files are not ready. Fix the problems on Check before keeping a copy again.";
      await vi.waitFor(() => expect(status()).toBe(notReady));
      await expectNoCapture();
      freezeReady = true;
      manager.refresh();
      getFrozenOutputSet.mockResolvedValueOnce(null as never);
      freezeButton().click();
      await vi.waitFor(() => expect(status()).toBe(notReady));
      await expectNoCapture();

      getFrozenOutputSet.mockRejectedValueOnce(new Error("File preparation failed. Keep a copy again."));
      freezeButton().click();
      await vi.waitFor(() => expect(status()).toBe("File preparation failed. Keep a copy again."));
      await expectNoCapture();

      expect(freezeButton().disabled).toBe(false);
      freezeButton().click();
      await vi.waitFor(() => expect(status()).toContain("Copy kept: 7 files"));
      expect(workflow.snapshot.exportManifests).toHaveLength(1);
      expect(workflow.snapshot.exportManifests[0]?.artifacts).toHaveLength(7);
      const frozen = workflow.snapshot.exportManifests[0]!;
      expect(frozen.revisionId).toBe(retryRevisionId);
      for (const artifact of frozen.artifacts) {
        expect(await artifact.bytes.text()).toBe(`frozen:${artifact.artifactId}`);
      }
      const selectedSvg = frozen.artifacts.find((artifact) => artifact.artifactId === "selected-size-svg")!;
      host.querySelector<HTMLButtonElement>(`[data-project-action='download-frozen'][data-manifest-id='${frozen.manifestId}'][data-artifact-id='selected-size-svg']`)!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Downloaded ..-unsafe.svg."));
      expect(downloaded).toEqual([{ filename: "..-unsafe.svg", content: "frozen:selected-size-svg" }]);
      expect(selectedSvg.bytes.size).toBe(new TextEncoder().encode("frozen:selected-size-svg").byteLength);

      permitDownload = false;
      host.querySelector<HTMLButtonElement>(`[data-project-action='download-frozen'][data-manifest-id='${frozen.manifestId}'][data-artifact-id='selected-size-dxf']`)!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Download canceled"));

      unsaved = true;
      manager.refresh();
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")?.disabled).toBe(true);
      await (manager as unknown as { freezeOutputs(): Promise<void> }).freezeOutputs();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save your style first.");
      host.querySelector<HTMLButtonElement>(`[data-project-action='restore-revision'][data-revision-id='${firstRevisionId}']`)!.click();
      expect(workflow.snapshot.styleRevisions).toHaveLength(4);
      expect(host.querySelector("#project-manager-status")?.textContent).not.toContain("Restoring immutable revision");
    } finally {
      workflow.close();
      host.remove();
      document.querySelector("#project-operation-cancel")?.remove();
      vi.unstubAllGlobals();
    }
  }, 10_000);

  it("reports missing revision and frozen-file identities and blocks captures without a ready output set", async () => {
    const { host, manager, workflow, setUnsavedChanges } = harness();
    setUnsavedChanges(false);
    manager.refresh();
    expect(host.querySelector("#project-freeze-guidance")?.textContent).toContain("Fix the problems on Check, then save your style.");
    await (manager as unknown as { freezeOutputs(): Promise<void> }).freezeOutputs();
    expect(host.querySelector("#project-manager-status")?.textContent).toContain("not ready");
    expect(workflow.snapshot.activeStyle.revisionHeadId).toBeNull();
    const missingRevision = document.createElement("button");
    missingRevision.dataset.projectAction = "restore-revision";
    host.append(missingRevision);
    missingRevision.click();
    expect(host.querySelector("#project-manager-status")?.textContent).toContain("That version cannot be found.");
    const missingArtifact = document.createElement("button");
    missingArtifact.dataset.projectAction = "download-frozen";
    missingArtifact.dataset.manifestId = "missing";
    host.append(missingArtifact);
    missingArtifact.click();
    expect(host.querySelector("#project-manager-status")?.textContent).toContain("That file cannot be found.");
  });

  it("handles identical and failed comparisons, then browser-downloads the stored frozen bytes", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const projectId = "11111111-1111-4111-8111-111111111111";
    const styleId = "22222222-2222-4222-8222-222222222222";
    const ids = [projectId, styleId];
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `project-revision-browser-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: { getItem: () => null },
      idFactory: () => ids.shift() ?? "33333333-3333-4333-8333-333333333333",
      now: () => TIME,
    });
    const host = document.createElement("div");
    document.body.append(host);
    const manager = new ProjectManager({
      host,
      workflow,
      getCurrentDesign: () => workflow.snapshot.activeStyle.design,
      getBlankDesign: () => workflow.snapshot.activeStyle.design,
      hasUnsavedChanges: () => false,
      onStyleLoaded: vi.fn(),
      setBusy: vi.fn(),
      canFreezeOutputs: () => true,
      getFrozenOutputSet: () => ({
        selectedSizes: [{ sizeId: "tee-step-1", label: "M" }],
        artifacts: [
          ["selected-size-a0-pdf", "pdf"], ["selected-size-dxf", "dxf"], ["selected-size-svg", "svg"],
          ["selected-size-tiled-pdf", "pdf"], ["whole-run-projector-svg", "svg"],
          ["whole-run-surface-sheet-svg", "svg"], ["whole-run-tech-pack-pdf", "pdf"],
        ].map(([artifactId, extension]) => ({
          artifactId: artifactId!, extension: extension!, displayName: `${artifactId}.${extension}`,
          mediaType: extension === "svg" ? "image/svg+xml" : extension === "dxf" ? "image/vnd.dxf" : "application/pdf",
          content: `frozen:${artifactId}`,
        })),
      }),
    });
    try {
      const firstRevisionId = workflow.snapshot.activeStyle.revisionHeadId!;
      await workflow.saveActiveDesign({
        ...workflow.snapshot.activeStyle.design,
        measurements: { ...workflow.snapshot.activeStyle.design.measurements, chest: workflow.snapshot.activeStyle.design.measurements.chest + 1 },
      });
      manager.refresh();
      const left = host.querySelector<HTMLSelectElement>("#revision-left")!;
      const right = host.querySelector<HTMLSelectElement>("#revision-right")!;
      left.value = firstRevisionId;
      right.value = firstRevisionId;
      const compare = host.querySelector<HTMLButtonElement>("[data-project-action='compare-revisions']")!;
      compare.disabled = false;
      compare.click();
      expect(host.querySelector(".project-revision-comparison")?.textContent)
        .toBe("The two versions are the same.");

      host.querySelector("#revision-left")?.remove();
      host.querySelector("#revision-right")?.remove();
      host.querySelector("[data-project-action='compare-revisions']")?.remove();
      const fallbackCompare = document.createElement("button");
      fallbackCompare.dataset.projectAction = "compare-revisions";
      host.append(fallbackCompare);
      fallbackCompare.click();
      expect(host.querySelector(".project-revision-comparison")?.textContent)
        .toBe("The two versions are the same.");

      vi.spyOn(workflow, "compareStyleRevisions").mockImplementation(() => { throw new Error("comparison source failed"); });
      host.querySelector("[data-project-action='compare-revisions']")!.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
      expect(host.querySelector(".project-revision-comparison")?.textContent).toBe("comparison source failed");

      await (manager as unknown as { freezeOutputs(): Promise<void> }).freezeOutputs();
      const manifest = workflow.snapshot.exportManifests[0]!;
      const artifact = manifest.artifacts[0]!;
      vi.spyOn(workflow, "readFrozenArtifact").mockResolvedValue({
        manifest,
        artifact: { ...artifact, displayName: "", bytes: artifact.bytes },
      });
      const urlApi = { createObjectURL: vi.fn(() => "blob:frozen-output"), revokeObjectURL: vi.fn() };
      vi.stubGlobal("URL", urlApi);
      const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
      const download = document.createElement("button");
      download.dataset.projectAction = "download-frozen";
      download.dataset.manifestId = manifest.manifestId;
      download.dataset.artifactId = artifact.artifactId;
      host.append(download);
      download.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Downloaded frozen-output."));
      expect(urlApi.createObjectURL).toHaveBeenCalledOnce();
      expect(anchorClick).toHaveBeenCalledOnce();
    } finally {
      workflow.close();
      host.remove();
      document.querySelector("#project-operation-cancel")?.remove();
      vi.unstubAllGlobals();
    }
  });

  it("forgets the last outcome once nothing is waiting, and keeps it while edits are unsaved", async () => {
    const { host, manager, setUnsavedChanges } = harness();
    const status = (): string | null => host.querySelector("#project-manager-status")!.textContent;
    setUnsavedChanges(false);
    await clickAndSettle(host, "[data-project-action='create']");
    const outcome = status();
    expect(outcome).not.toBe("Saved project is ready on this device.");
    setUnsavedChanges(true);
    manager.forgetOutcome();
    expect(status()).toBe(outcome);
    setUnsavedChanges(false);
    manager.forgetOutcome();
    expect(status()).toBe("Saved project is ready on this device.");
  });

  it("says which garment the saved specification and the unsaved design are for, and shows a retired garment by its stored name", () => {
    const { host, manager, setUnsavedChanges, setCurrentDesign, setSnapshot } = harness();
    const details = host.querySelector<HTMLDetailsElement>(".project-manager-details")!;
    details.open = true;
    details.dispatchEvent(new Event("toggle", { bubbles: true }));
    const scope = (): string => host.querySelector("[data-project-specification-scope]")!.textContent!;
    const tee = GARMENTS.find((garment) => garment.name === "tee")!.label;
    const shirt = GARMENTS.find((garment) => garment.name === "woven-shirt")!.label;
    const design = loadedProject().activeStyle.design;
    setUnsavedChanges(true);
    setCurrentDesign(null);
    manager.syncDesignSaveState();
    expect(scope()).toMatch(new RegExp(`^Specification for ${tee}, version \\d+\\. Design has unsaved changes to ${tee}\\. Save the design`));
    setCurrentDesign({ ...design, workspace: { ...design.workspace, garment: "woven-shirt" } });
    manager.syncDesignSaveState();
    expect(scope()).toMatch(new RegExp(`^Specification for ${tee}, version \\d+\\. Design has unsaved changes to ${shirt}\\.`));
    setUnsavedChanges(false);
    const loaded = loadedProject();
    setSnapshot({ ...loaded, activeStyle: { ...loaded.activeStyle, recipeId: "retired-garment" } });
    manager.syncDesignSaveState();
    expect(scope()).toMatch(/^Specification for retired-garment, version \d+\.$/);
  });

  it("creates, duplicates, renames, switches, archives, and restores styles", async () => {
    const confirm = vi.fn(() => true);
    const { host, workflow, setBusy, onStyleLoaded, setUnsavedChanges, setSnapshot, manager } = harness(undefined, undefined, confirm);
    expect(host.textContent).toContain("Current style: Untitled tee");
    expect(host.querySelectorAll("[data-project-action='switch']")).toHaveLength(2);
    expect(host.textContent).toContain("No archived styles.");
    host.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;

    host.querySelector<HTMLInputElement>("#project-style-name")!.value = "A <bright> & \"bold\" 'look'";
    host.querySelector<HTMLInputElement>("#project-style-name")!.dispatchEvent(new Event("input", { bubbles: true }));
    manager.refresh("Refreshing local project list.");
    expect(host.querySelector<HTMLInputElement>("#project-style-name")?.value).toBe("A <bright> & \"bold\" 'look'");
    await clickAndSettle(host, "[data-project-action='create']");
    expect(workflow.createStyle).toHaveBeenCalledWith("A <bright> & \"bold\" 'look'", expect.any(Object), "first-run-default");
    const escapedArchiveButtons = [...host.querySelectorAll<HTMLButtonElement>("button[aria-label^='Archive A']")];
    expect(escapedArchiveButtons[escapedArchiveButtons.length - 1]?.getAttribute("aria-label"))
      .toBe(`Archive A <bright> & "bold" 'look'`);
    expect(host.querySelector<HTMLDetailsElement>(".project-manager-details")!.open).toBe(true);
    expect(onStyleLoaded).toHaveBeenCalledOnce();
    expect(setBusy).toHaveBeenNthCalledWith(1, true);
    expect(setBusy).toHaveBeenNthCalledWith(2, false);

    await clickAndSettle(host, "[data-project-action='duplicate']");
    expect(workflow.createStyle).toHaveBeenLastCalledWith("Copy of A <bright> & \"bold\" 'look'", expect.any(Object), "copied-style");
    host.querySelector<HTMLInputElement>("#project-style-name")!.value = "Renamed";
    await clickAndSettle(host, "[data-project-action='rename']");
    expect(workflow.renameActiveStyle).toHaveBeenCalledWith("Renamed");
    await clickAndSettleWhenStarted(host, "[data-project-action='reload']", () => expect(workflow.reload).toHaveBeenCalledOnce());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Unsaved changes to discard: Design"));
    expect(host.textContent).toContain("latest stored project version is now loaded");
    await clickAndSettle(host, `[data-project-action='switch'][data-style-id='${STYLE_ID}']`);
    expect(workflow.switchStyle).toHaveBeenCalledWith(STYLE_ID);
    expect(host.textContent).toContain("latest stored version remains available");
    const second = workflow.snapshot.styles.find((style) => style.id === STYLE_TWO_ID)!;
    const noRecoveryReload = {
      ...workflow.snapshot,
      project: { ...workflow.snapshot.project, activeStyleId: STYLE_TWO_ID },
      activeStyle: second,
      activeRecovery: null,
    } as LoadedProject;
    setUnsavedChanges(false);
    setSnapshot(noRecoveryReload);
    vi.mocked(workflow.reload).mockResolvedValueOnce(noRecoveryReload);
    await clickAndSettleWhenStarted(host, "[data-project-action='reload']", () => expect(workflow.reload).toHaveBeenCalledTimes(2));
    expect(onStyleLoaded).toHaveBeenLastCalledWith(noRecoveryReload, null);
    await clickAndSettle(host, `[data-project-action='switch'][data-style-id='${STYLE_ID}']`);
    expect(workflow.switchStyle).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain("Switched to Untitled tee.");
    await clickAndSettle(host, `[data-project-action='switch'][data-style-id='${STYLE_TWO_ID}']`);
    expect(onStyleLoaded).toHaveBeenLastCalledWith(
      expect.objectContaining({ activeStyle: expect.objectContaining({ id: STYLE_TWO_ID }) }), {},
    );
    await clickAndSettle(host, `[data-project-action='switch'][data-style-id='${STYLE_ID}']`);
    await clickAndSettle(host, `[data-project-action='archive'][data-style-id='${STYLE_TWO_ID}']`);
    expect(workflow.archiveStyle).toHaveBeenCalledWith(STYLE_TWO_ID);
    expect(host.textContent).toContain("Archived style.");
    expect(host.textContent).toContain("Archived styles");
    await clickAndSettle(host, `[data-project-action='restore'][data-style-id='${STYLE_TWO_ID}']`);
    expect(workflow.restoreStyle).toHaveBeenCalledWith(STYLE_TWO_ID);
    expect(host.textContent).toContain("Restored style.");

    const archivedSnapshot = loadedProject();
    const archivedStyle = { ...archivedSnapshot.styles[1], archivedAt: TIME };
    setSnapshot({ ...archivedSnapshot, styles: [archivedSnapshot.styles[0], archivedStyle] });
    manager.refresh();
    const namedRestore = loadedProject();
    vi.mocked(workflow.restoreStyle).mockResolvedValueOnce(namedRestore);
    await clickAndSettle(host, `[data-project-action='restore'][data-style-id='${STYLE_TWO_ID}']`);
    expect(host.textContent).toContain("Restored Second style.");

    setSnapshot(loadedProject());
    manager.refresh();
    vi.mocked(workflow.archiveStyle).mockResolvedValueOnce(loadedProject());
    await clickAndSettle(host, `[data-project-action='archive'][data-style-id='${STYLE_TWO_ID}']`);
    expect(host.textContent).toContain("Archived Second style.");
    expect(onStyleLoaded).toHaveBeenCalledTimes(8);
  }, 30_000);

  it("exports, imports a clean-profile package, handles idempotency/copy conflicts, and switches projects", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("File", NodeFile);
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const localProjectId = "11111111-1111-4111-8111-111111111111";
    const localStyleId = "22222222-2222-4222-8222-222222222222";
    const sourceProjectId = "33333333-3333-4333-8333-333333333333";
    const sourceStyleId = "44444444-4444-4444-8444-444444444444";
    const copiedProjectId = "55555555-5555-4555-8555-555555555555";
    const copiedStyleId = "66666666-6666-4666-8666-666666666666";
    const assetId = "local-1234567890abcdef1234567890abcdef-svg";
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';
    const surface = { "tee/Untitled tee": { styleName: "Untitled tee", placements: [{
      id: "front-mark", kind: "print", pieceRole: "body-front", widthCm: 4, heightCm: 3,
      transform: { dx: 0, dy: 0, scale: 1, rotationDeg: 0 }, zOrder: 1, sourceName: "Studio mark", assetId,
    }] } };
    const source = migrateLegacySaveFile({
      json: serialize(STANDARD_M, "#3A4150", {}, undefined, undefined, surface),
      projectId: sourceProjectId, styleId: sourceStyleId, migratedAt: TIME, projectName: "Imported / Source",
    });
    if (!source.ok) throw new Error(source.error);
    const sourceAssets = new Map<string, StoredArtworkAsset>([[assetId, {
      assetId, name: "mark.svg", mimeType: "image/svg+xml", blob: new NodeBlob([svg], { type: "image/svg+xml" }),
    } as unknown as StoredArtworkAsset]]);
    const artworkStore: ArtworkAssetStore = {
      async put(asset) { if (sourceAssets.has(asset.assetId)) throw new Error("Artwork already exists."); sourceAssets.set(asset.assetId, asset); },
      async get(id) { return sourceAssets.get(id) ?? null; },
      async remove(id) { sourceAssets.delete(id); },
    };
    const sourcePackage = await createProjectPackage({ project: source.value.project, styles: [source.value.style], recoveries: [] }, artworkStore, {
      crypto: webcrypto as unknown as Crypto,
    });
    const inputFile = async (blob: Blob, name: string): Promise<File> => new NodeFile([await blob.arrayBuffer()], name, { type: "application/zip" }) as unknown as File;
    const setFile = (host: HTMLElement, file: File): void => {
      const input = host.querySelector<HTMLInputElement>("#project-package-file")!;
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };

    const idValues = [localProjectId, localStyleId];
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `project-manager-package-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => idValues.shift() ?? "77777777-7777-4777-8777-777777777777",
      now: () => TIME,
      artworkStore,
    });
    const host = document.createElement("div");
    document.body.append(host);
    const savedPackages: Array<{ filename: string; blob: Blob }> = [];
    const copyIds = ["77777777-7777-4777-8777-777777777777", copiedProjectId, copiedStyleId];
    let permitCopy = false;
    let unsaved = false;
    const confirm = vi.fn(() => permitCopy);
    const onStyleLoaded = vi.fn();
    const flushPendingFieldObservations = vi.fn(async () => undefined);
    const manager = new ProjectManager({
      host, workflow, artworkStore,
      inspectAsset: async (file) => ({ name: file.name, mimeType: "image/svg+xml", blob: file }),
      savePackage: async (filename, blob) => { savedPackages.push({ filename, blob }); return savedPackages.length > 1; },
      confirm,
      packageOptions: { now: () => TIME, idFactory: () => copyIds.shift() ?? "77777777-7777-4777-8777-777777777777" },
      getCurrentDesign: () => workflow.snapshot.activeStyle.design,
      getBlankDesign: () => workflow.snapshot.activeStyle.design,
      hasUnsavedChanges: () => unsaved,
      onStyleLoaded,
      setBusy: vi.fn(),
      flushPendingFieldObservations,
      hasPendingFieldObservations: () => true,
    });
    try {
      setFile(host, await inputFile(sourcePackage, "source.infinidrip.zip"));
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Imported project: Imported / Source"));
      expect(flushPendingFieldObservations).toHaveBeenCalled();
      expect(workflow.snapshot.project.id).toBe(sourceProjectId);
      expect(onStyleLoaded).toHaveBeenLastCalledWith(
        expect.objectContaining({ project: expect.objectContaining({ id: sourceProjectId }), activeRecovery: null }), null,
      );
      expect(sourceAssets.has(assetId)).toBe(true);

      setFile(host, await inputFile(sourcePackage, "source.infinidrip.zip"));
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("already imported"));

      await workflow.renameActiveStyle("Revised source style");
      manager.refresh();
      host.querySelector<HTMLButtonElement>("[data-project-action='export-package']")!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Backup export canceled"));
      expect(savedPackages[0]!.filename).toMatch(/\.infinidrip\.zip$/);
      host.querySelector<HTMLButtonElement>("[data-project-action='export-package']")!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Project backup exported"));
      const conflictPackage = savedPackages[1]!.blob;
      const validArchive = await readProjectPackage(conflictPackage, { crypto: webcrypto as unknown as Crypto });
      expect(validArchive.manifest.styles[0]?.name).toBe("Revised source style");

      permitCopy = false;
      setFile(host, await inputFile(conflictPackage, "conflict.infinidrip.zip"));
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("import canceled"));
      expect(workflow.snapshot.project.id).toBe(sourceProjectId);

      permitCopy = true;
      setFile(host, await inputFile(conflictPackage, "conflict.infinidrip.zip"));
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Imported a separate copy"));
      expect(workflow.snapshot.project.id).toBe(copiedProjectId);
      expect(workflow.snapshot.project.importedFrom).toMatchObject({ projectId: sourceProjectId, styleIds: [sourceStyleId] });
      expect(await workflow.repository.listProjects()).toHaveLength(3);

      setFile(host, await inputFile(conflictPackage, "conflict.infinidrip.zip"));
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("already imported"));

      // The project disclosure is already open here (a second summary click would close it and drop the planning panels).
      expect(host.querySelector<HTMLDetailsElement>(".project-manager-details")!.open).toBe(true);
      await vi.waitFor(() => expect(host.querySelector(".project-collection-editor")).not.toBeNull());
      // The real route: Planning, then its Collections destination, whose Add button must be enabled.
      host.querySelector<HTMLElement>("[data-project-task-target='project-destination-collections']")!.click();
      await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>('[data-collection-action="add-collection"]')?.disabled).toBe(false));
      clickCollectionAction(host, "add-collection");
      await vi.waitFor(() => expect(host.querySelector('[data-ce-scope="collection"][data-ce-field="name"]')).not.toBeNull());
      editCollectionField(host, '[data-ce-scope="collection"][data-ce-field="name"]', "Switch draft only");
      unsaved = false;
      permitCopy = false;
      confirm.mockClear();
      host.querySelector<HTMLSelectElement>("#project-select")!.value = localProjectId;
      host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Unsaved changes to discard: Collections")));
      expect(workflow.snapshot.project.id).toBe(copiedProjectId);
      expect(host.querySelector<HTMLInputElement>('[data-ce-scope="collection"][data-ce-field="name"]')?.value).toBe("Switch draft only");
      permitCopy = true;
      confirm.mockClear();
      host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.project.id).toBe(localProjectId));
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Opened My designs"));
      expect(workflow.snapshot.project.id).toBe(localProjectId);
      expect(host.querySelector('[data-ce-scope="collection"][data-ce-field="name"]')).toBeNull();

      unsaved = true;
      permitCopy = false;
      confirm.mockClear();
      host.querySelector<HTMLSelectElement>("#project-select")!.value = copiedProjectId;
      host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Unsaved changes to discard: Design.")));
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(workflow.snapshot.project.id).toBe(localProjectId);
      permitCopy = true;
      confirm.mockClear();
      host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.project.id).toBe(copiedProjectId));
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Opened"));
      expect(workflow.snapshot.project.id).toBe(copiedProjectId);

      unsaved = false;
      host.querySelector<HTMLSelectElement>("#project-select")!.value = localProjectId;
      host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Opened My designs"));
      host.querySelector<HTMLSelectElement>("#project-select")!.value = localProjectId;
      host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("already open"));

      // The editorial index opens another listed project by its exact ID, independent of the picker value.
      const rows = [...host.querySelectorAll<HTMLTableRowElement>(".project-index-table tbody tr")];
      expect(rows).toHaveLength(3);
      expect(rows[0]!.getAttribute("aria-current")).toBe("true");
      expect(rows[0]!.querySelector(".project-index-state")?.textContent).toBe("Open now");
      expect(rows[0]!.querySelector("[data-project-action]")).toBeNull();
      expect(rows.slice(1).map((row) => row.querySelector<HTMLElement>("[data-project-id]")?.dataset.projectId).sort())
        .toEqual([sourceProjectId, copiedProjectId].sort());
      host.querySelector<HTMLSelectElement>("#project-select")!.value = localProjectId;
      host.querySelector<HTMLButtonElement>(`.project-index-table [data-project-id="${copiedProjectId}"]`)!.click();
      await vi.waitFor(() => expect(workflow.snapshot.project.id).toBe(copiedProjectId));
      await vi.waitFor(() => expect(host.querySelector(".project-index-table tr[aria-current='true'] .project-index-state")).not.toBeNull());
      unsaved = true;
      (manager as unknown as { render(): void }).render();
      expect(host.querySelector(".project-index-table tr[aria-current='true'] .project-index-state")?.textContent).toBe("Open now · unsaved changes");
    } finally {
      workflow.close();
      host.remove();
      document.body.querySelectorAll("#project-operation-cancel").forEach((element) => element.remove());
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  }, 15_000);

  it("distinguishes same-named local, imported and repeatedly copied projects in the picker", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("File", NodeFile);
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const cryptoApi = webcrypto as unknown as Crypto;
    const sourceTime = "2026-03-02T09:15:00.000Z";
    const localProjectId = "11111111-1111-4111-8111-111111111111";
    const localStyleId = "22222222-2222-4222-8222-222222222222";
    const sourceProjectId = "33333333-3333-4333-8333-333333333333";
    const sourceStyleId = "44444444-4444-4444-8444-444444444444";
    const stamp = (iso: string): string => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    const assets = new Map<string, StoredArtworkAsset>();
    const artworkStore: ArtworkAssetStore = {
      async put(asset) { assets.set(asset.assetId, asset); },
      async get(id) { return assets.get(id) ?? null; },
      async remove(id) { assets.delete(id); },
    };
    const factory = new IDBFactory();
    const databaseName = `project-manager-identity-${Date.now()}`;
    const sourceIds = [sourceProjectId, sourceStyleId];
    const source = await openProjectWorkflow({
      repositoryOptions: { name: `${databaseName}-source`, factory, crypto: cryptoApi },
      storage: { getItem: () => null },
      idFactory: () => sourceIds.shift() ?? "88888888-8888-4888-8888-888888888888",
      now: () => sourceTime,
    });
    const exportSource = async (): Promise<File> => {
      const bundle = await source.repository.readProjectBundle(sourceProjectId);
      const blob = await createProjectPackage(bundle!, artworkStore, { crypto: cryptoApi });
      return new NodeFile([await blob.arrayBuffer()], "my-designs.infinidrip.zip", { type: "application/zip" }) as unknown as File;
    };
    // Every copy ID shares an eight-character prefix, so only a longer fragment can separate tied copies.
    let copySerial = 0;
    const copyId = (): string => `cccccccc-${(++copySerial).toString(16).padStart(4, "0")}-4000-8000-000000000000`;
    const localIds = [localProjectId, localStyleId];
    const openLocal = () => openProjectWorkflow({
      repositoryOptions: { name: databaseName, factory, crypto: cryptoApi },
      storage: { getItem: () => null },
      idFactory: () => localIds.shift() ?? "77777777-7777-4777-8777-777777777777",
      now: () => TIME,
      artworkStore,
    });
    const savedPackages: Blob[] = [];
    const confirm = vi.fn((_message: string) => true);
    const mount = (workflow: ProjectWorkflow): HTMLElement => {
      const host = document.createElement("div");
      document.body.append(host);
      new ProjectManager({
        host, workflow, artworkStore, confirm,
        savePackage: async (_filename, blob) => { savedPackages.push(blob); return true; },
        packageOptions: { now: () => TIME, idFactory: copyId },
        getCurrentDesign: () => workflow.snapshot.activeStyle.design,
        getBlankDesign: () => workflow.snapshot.activeStyle.design,
        hasUnsavedChanges: () => false,
        onStyleLoaded: vi.fn(),
        setBusy: vi.fn(),
      });
      return host;
    };
    const status = (host: HTMLElement): string => host.querySelector("#project-manager-status")?.textContent ?? "";
    const pickerOptions = (host: HTMLElement) => [...host.querySelectorAll<HTMLOptionElement>("#project-select option")]
      .map((option) => ({ value: option.value, text: option.textContent, selected: option.selected }));
    const importFile = async (host: HTMLElement, file: File, expected: string): Promise<void> => {
      const input = host.querySelector<HTMLInputElement>("#project-package-file")!;
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.waitFor(() => expect(status(host)).toContain(expected));
    };
    const openByLabel = async (host: HTMLElement, label: string): Promise<void> => {
      const select = host.querySelector<HTMLSelectElement>("#project-select")!;
      const matches = [...select.options].filter((option) => option.textContent === label);
      expect(matches).toHaveLength(1);
      select.value = matches[0]!.value;
      host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      await vi.waitFor(() => expect(status(host)).toBe(`Opened ${label}.`));
    };
    const exportCurrent = async (host: HTMLElement) => {
      const count = savedPackages.length;
      host.querySelector<HTMLButtonElement>("[data-project-action='export-package']")!.click();
      await vi.waitFor(() => expect(status(host)).toContain("Project backup exported"));
      expect(savedPackages).toHaveLength(count + 1);
      return (await readProjectPackage(savedPackages[count]!, { crypto: cryptoApi })).manifest;
    };

    let workflow = await openLocal();
    let host = mount(workflow);
    try {
      await vi.waitFor(() => expect(pickerOptions(host)).toHaveLength(1));
      expect(pickerOptions(host)[0]).toEqual({ value: localProjectId, text: "My designs", selected: true });

      // D02: a "My designs" backup from another profile imports directly beside this profile's own "My designs".
      const originalPackage = await exportSource();
      const localLabel = `My designs · Created ${stamp(TIME)}`;
      const importedLabel = `My designs · Created ${stamp(sourceTime)}`;
      await importFile(host, originalPackage, "Imported project:");
      expect(pickerOptions(host)).toEqual([
        { value: localProjectId, text: localLabel, selected: false },
        { value: sourceProjectId, text: importedLabel, selected: true },
      ]);
      expect(status(host)).toBe(`Imported project: ${importedLabel}.`);
      expect(host.querySelector(".project-current strong")?.textContent).toBe(importedLabel);

      await openByLabel(host, localLabel);
      expect(workflow.snapshot.project.id).toBe(localProjectId);
      expect(host.querySelector(".project-current strong")?.textContent).toBe(localLabel);
      host.querySelector<HTMLInputElement>("#project-style-name")!.value = "Local tee";
      host.querySelector<HTMLButtonElement>("[data-project-action='rename']")!.click();
      await vi.waitFor(() => expect(status(host)).toBe("Renamed style to Local tee."));
      expect((await workflow.repository.readProjectBundle(localProjectId))!.styles.map((style) => style.name)).toEqual(["Local tee"]);
      expect((await workflow.repository.readProjectBundle(sourceProjectId))!.styles.map((style) => style.name)).not.toContain("Local tee");
      const localManifest = await exportCurrent(host);
      expect(localManifest.project.id).toBe(localProjectId);
      expect(localManifest.styles.map((style) => style.name)).toEqual(["Local tee"]);

      // Two later backups of the same source become same-named copies created, updated and styled identically.
      await source.renameActiveStyle("Revised");
      const firstRevision = await exportSource();
      await source.renameActiveStyle("Interim");
      await source.renameActiveStyle("Revised");
      const secondRevision = await exportSource();
      await importFile(host, firstRevision, "Imported a separate copy: Copy of My designs.");
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining(`Already on this device: ${importedLabel}.\n\nImport this backup as a separate copy?`), "Import separate copy");
      const firstCopyId = workflow.snapshot.project.id;
      expect(workflow.snapshot.project.importedFrom?.projectId).toBe(sourceProjectId);
      await importFile(host, firstRevision, "already imported");
      expect(pickerOptions(host)).toHaveLength(3);
      await importFile(host, secondRevision, "Imported a separate copy: Copy of My designs · Imported copy");
      const secondCopyId = workflow.snapshot.project.id;
      expect(secondCopyId).not.toBe(firstCopyId);
      expect(firstCopyId.slice(0, 8)).toBe(secondCopyId.slice(0, 8));
      const tiedContext = `Imported copy · Created ${stamp(TIME)} · Style Revised · Updated ${stamp(TIME)}`;
      const firstCopyLabel = `Copy of My designs · ${tiedContext} · ID ${firstCopyId.slice(0, 13)}`;
      const secondCopyLabel = `Copy of My designs · ${tiedContext} · ID ${secondCopyId.slice(0, 13)}`;
      expect(status(host)).toBe(`Imported a separate copy: ${secondCopyLabel}.`);
      const labelled = pickerOptions(host);
      expect(labelled).toEqual([
        { value: firstCopyId, text: firstCopyLabel, selected: false },
        { value: secondCopyId, text: secondCopyLabel, selected: true },
        { value: localProjectId, text: localLabel, selected: false },
        { value: sourceProjectId, text: importedLabel, selected: false },
      ]);

      // A reopened profile reads the same records and therefore shows the same labels and selection.
      workflow.close();
      host.remove();
      workflow = await openLocal();
      host = mount(workflow);
      await vi.waitFor(() => expect(pickerOptions(host)).toEqual(labelled));
      expect(host.querySelector(".project-current strong")?.textContent).toBe(secondCopyLabel);
      await openByLabel(host, firstCopyLabel);
      expect(workflow.snapshot.project.id).toBe(firstCopyId);
      const copyManifest = await exportCurrent(host);
      expect(copyManifest.project.id).toBe(firstCopyId);
      expect(copyManifest.project.importedFrom?.projectId).toBe(sourceProjectId);
    } finally {
      workflow.close();
      source.close();
      document.body.replaceChildren();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  }, 30_000);

  it("escapes same-named malicious project labels while keeping exact option IDs", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("File", NodeFile);
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const cryptoApi = webcrypto as unknown as Crypto;
    const hostileName = `<img src=x onerror="alert(1)"> & "Studio"`;
    const firstId = "33333333-3333-4333-8333-333333333333";
    const secondId = "55555555-5555-4555-8555-555555555555";
    const store = new Map<string, StoredArtworkAsset>();
    const artworkStore: ArtworkAssetStore = {
      async put(asset) { store.set(asset.assetId, asset); },
      async get(id) { return store.get(id) ?? null; },
      async remove(id) { store.delete(id); },
    };
    const hostilePackage = async (projectId: string, styleId: string, migratedAt: string): Promise<File> => {
      const record = migrateLegacySaveFile({ json: serialize(STANDARD_M, "#3A4150", {}), projectId, styleId, migratedAt, projectName: hostileName });
      if (!record.ok) throw new Error(record.error);
      const blob = await createProjectPackage({ project: record.value.project, styles: [record.value.style], recoveries: [] }, artworkStore, { crypto: cryptoApi });
      return new NodeFile([await blob.arrayBuffer()], "hostile.infinidrip.zip", { type: "application/zip" }) as unknown as File;
    };
    const localIds = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `project-manager-hostile-${Date.now()}`, factory: new IDBFactory(), crypto: cryptoApi },
      storage: { getItem: () => null },
      idFactory: () => localIds.shift()!,
      now: () => TIME,
      artworkStore,
    });
    const host = document.createElement("div");
    document.body.append(host);
    const confirm = vi.fn((_message: string) => false);
    new ProjectManager({
      host, workflow, artworkStore, confirm,
      getCurrentDesign: () => workflow.snapshot.activeStyle.design,
      getBlankDesign: () => workflow.snapshot.activeStyle.design,
      hasUnsavedChanges: () => false,
      onStyleLoaded: vi.fn(),
      setBusy: vi.fn(),
    });
    const importFileExpecting = async (file: File, expected: string): Promise<void> => {
      const input = host.querySelector<HTMLInputElement>("#project-package-file")!;
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain(expected));
    };
    const importFile = (file: File): Promise<void> => importFileExpecting(file, "Imported project:");
    try {
      await importFile(await hostilePackage(firstId, "44444444-4444-4444-8444-444444444444", "2026-01-05T08:00:00.000Z"));
      await importFile(await hostilePackage(secondId, "66666666-6666-4666-8666-666666666666", "2026-02-07T08:00:00.000Z"));
      const options = [...host.querySelectorAll<HTMLOptionElement>("#project-select option")]
        .filter((option) => option.textContent?.startsWith(hostileName));
      expect(options.map((option) => option.value)).toEqual([firstId, secondId]);
      expect(new Set(options.map((option) => option.textContent)).size).toBe(2);
      expect(options[1]!.selected).toBe(true);
      expect(host.querySelector(".project-current strong")?.textContent).toBe(options[1]!.textContent);
      expect(host.querySelector("img")).toBeNull();
      expect(host.querySelector("#project-select")!.innerHTML).toContain("&lt;img src=x onerror=\"alert(1)\"&gt; &amp; \"Studio\"");

      // A new project whose style ID collides names no local project, because none shares its project ID.
      await importFileExpecting(
        await hostilePackage("77777777-7777-4777-8777-777777777777", "44444444-4444-4444-8444-444444444444", "2026-03-09T08:00:00.000Z"),
        "import canceled",
      );
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm.mock.calls[0]![0]).not.toContain("Already on this device");
      expect(host.querySelectorAll("#project-select option")).toHaveLength(3);
    } finally {
      workflow.close();
      document.body.replaceChildren();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  }, 15_000);

  it("shows storage, oversize, malformed, and cancel feedback for package actions", async () => {
    const { workflow } = harness();
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("File", NodeFile);
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const noStoreHost = document.createElement("div");
    document.body.append(noStoreHost);
    const noStore = new ProjectManager({
      host: noStoreHost,
      workflow,
      getCurrentDesign: () => workflow.snapshot.activeStyle.design,
      getBlankDesign: () => workflow.snapshot.activeStyle.design,
      hasUnsavedChanges: () => false,
      onStyleLoaded: vi.fn(),
      setBusy: vi.fn(),
    });
    const exportAction = document.createElement("button");
    exportAction.dataset.projectAction = "export-package";
    noStoreHost.append(exportAction);
    exportAction.click();
    expect(noStoreHost.textContent).toContain("artwork storage is unavailable on this device");
    const importAction = document.createElement("button");
    importAction.dataset.projectAction = "import-package";
    noStoreHost.append(importAction);
    importAction.click();
    expect(noStoreHost.textContent).toContain("artwork storage is unavailable on this device");
    await (noStore as unknown as { importPackage(file: File): Promise<void> }).importPackage(
      new NodeFile(["unused"], "unused.zip", { type: "application/zip" }) as unknown as File,
    );
    expect(noStoreHost.textContent).toContain("artwork storage is unavailable on this device");
    noStore.refresh("Reset");

    const assetStore: ArtworkAssetStore = { put: vi.fn(), get: vi.fn(async () => null), remove: vi.fn() };
    const host2 = document.createElement("div");
    document.body.append(host2);
    const manager = new ProjectManager({
      host: host2, workflow, artworkStore: assetStore,
      getCurrentDesign: () => workflow.snapshot.activeStyle.design,
      getBlankDesign: () => workflow.snapshot.activeStyle.design,
      hasUnsavedChanges: () => false,
      onStyleLoaded: vi.fn(),
      setBusy: vi.fn(),
      savePackage: async () => false,
    });
    const large = { size: 256 * 1024 * 1024 + 1 } as File;
    const fileInput = host2.querySelector<HTMLInputElement>("#project-package-file")!;
    Object.defineProperty(fileInput, "files", { configurable: true, value: [large] });
    fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(host2.textContent).toContain("over the size or file limit"));
    await vi.waitFor(() => expect(host2.querySelector(".project-manager")?.getAttribute("aria-busy")).toBe("false"));

    const invalid = new NodeFile(["not a ZIP archive; this content is not valid."], "bad.zip", { type: "application/zip" }) as unknown as File;
    await (manager as unknown as { importPackage(file: File): Promise<void> }).importPackage(invalid);
    expect(host2.querySelector("#project-manager-status")?.textContent).toContain("This file is not a usable InfiniDrip backup.");
    noStoreHost.remove();
    host2.remove();
    document.querySelector("#project-operation-cancel")?.remove();
    manager.refresh("done");
    vi.unstubAllGlobals();
  });

  it("keeps a package import behind an unresolved field-history save", async () => {
    const projectHost = document.createElement("div");
    document.body.append(projectHost);
    vi.stubGlobal("File", NodeFile);
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const imported = vi.fn();
    const artworkStore: ArtworkAssetStore = { get: async () => null, put: vi.fn(), remove: vi.fn() };
    const open = (name: string) => openProjectWorkflow({
      repositoryOptions: { name, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: { getItem: () => null },
      idFactory: () => webcrypto.randomUUID(),
      now: () => TIME,
    });
    const source = await open("pending-import-source");
    const workflow = await open("pending-import-target");
    const projectId = workflow.snapshot.project.id;
    const flush = vi.fn(async () => { throw new Error("field history is still saving"); });
    const bundle = await source.repository.readProjectBundle(source.snapshot.project.id);
    const blob = await createProjectPackage(bundle!, artworkStore, { crypto: webcrypto as unknown as Crypto });
    source.close();
    new ProjectManager({
      host: projectHost,
      workflow,
      getCurrentDesign: () => workflow.snapshot.activeStyle.design,
      getBlankDesign: () => workflow.snapshot.activeStyle.design,
      hasUnsavedChanges: () => false,
      onStyleLoaded: imported,
      setBusy: vi.fn(),
      artworkStore,
      confirm: () => true,
      flushPendingFieldObservations: flush,
      hasPendingFieldObservations: () => true,
    });
    const input = projectHost.querySelector<HTMLInputElement>("#project-package-file")!;
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [new NodeFile([await blob.arrayBuffer()], "held.zip", { type: "application/zip" })],
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(projectHost.querySelector("#project-manager-status")?.textContent)
      .toContain("field history is still saving"));
    expect(flush).toHaveBeenCalledOnce();
    expect(imported).not.toHaveBeenCalled();
    expect(artworkStore.put).not.toHaveBeenCalled();
    expect((await workflow.repository.readActiveProject())?.project.id).toBe(projectId);
    workflow.close();
    projectHost.remove();
    document.querySelector("#project-operation-cancel")?.remove();
    vi.unstubAllGlobals();
  });

  it("uses the browser download fallback and accepts an empty local-project selection", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const projectId = "11111111-1111-4111-8111-111111111111";
    const styleId = "22222222-2222-4222-8222-222222222222";
    const generatedIds = [projectId, styleId];
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: "project-manager-download-" + Date.now(), factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: { getItem: () => null },
      idFactory: () => generatedIds.shift() ?? "33333333-3333-4333-8333-333333333333",
      now: () => TIME,
    });
    const savedBundle = await workflow.repository.readProjectBundle(projectId);
    if (!savedBundle) throw new Error("Initial project bundle is missing.");
    await workflow.repository.saveProjectBundle({
      project: {
        ...savedBundle.project,
        name: "🧵",
        revision: savedBundle.project.revision + 1,
        updatedAt: "2026-09-24T16:00:01.000Z",
      },
      styles: savedBundle.styles,
      expectedProjectRevision: savedBundle.project.revision,
    });
    const host = document.createElement("div");
    document.body.append(host);
    const urlApi = { createObjectURL: vi.fn(() => "blob:backup"), revokeObjectURL: vi.fn() };
    vi.stubGlobal("URL", urlApi);
    let downloadedName = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloadedName = this.download;
    });
    const downloadManager = new ProjectManager({
      host,
      workflow,
      artworkStore: { put: async () => undefined, get: async () => null, remove: async () => undefined },
      getCurrentDesign: () => workflow.snapshot.activeStyle.design,
      getBlankDesign: () => workflow.snapshot.activeStyle.design,
      hasUnsavedChanges: () => false,
      onStyleLoaded: vi.fn(),
      setBusy: vi.fn(),
    });
    try {
      const progress = (downloadManager as unknown as {
        packageOptions(signal: AbortSignal): {
          onProgress(value: { phase: "commit"; completedBytes: number; totalBytes: number }): void;
        };
      }).packageOptions(new AbortController().signal);
      progress.onProgress({ phase: "commit", completedBytes: 0, totalBytes: 0 });
      expect(host.querySelector(".project-package-progress-label")?.textContent).toContain("100%");
      downloadManager.refresh();
      host.dispatchEvent(new Event("change", { bubbles: true }));
      host.querySelector<HTMLInputElement>("#project-package-file")!.dispatchEvent(new Event("change", { bubbles: true }));
      host.querySelector<HTMLSelectElement>("#project-select")!.value = "";
      host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose a local project first");

      host.querySelector<HTMLButtonElement>("[data-project-action='export-package']")!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Project backup exported"));
      expect(urlApi.createObjectURL).toHaveBeenCalledOnce();
      expect(click).toHaveBeenCalledOnce();
      await vi.waitFor(() => expect(urlApi.revokeObjectURL).toHaveBeenCalledWith("blob:backup"));
      expect(downloadedName).toBe("project.infinidrip.zip");
      expect(workflow.snapshot.project.id).toBe(projectId);

      const missingHost = document.createElement("div");
      document.body.append(missingHost);
      vi.spyOn(workflow.repository, "readProjectBundle").mockResolvedValueOnce(null);
      new ProjectManager({
        host: missingHost,
        workflow,
        artworkStore: { put: async () => undefined, get: async () => null, remove: async () => undefined },
        getCurrentDesign: () => workflow.snapshot.activeStyle.design,
        getBlankDesign: () => workflow.snapshot.activeStyle.design,
        hasUnsavedChanges: () => false,
        onStyleLoaded: vi.fn(),
        setBusy: vi.fn(),
      });
      missingHost.querySelector<HTMLButtonElement>("[data-project-action='export-package']")!.click();
      await vi.waitFor(() => expect(missingHost.querySelector("#project-manager-status")?.textContent).toContain("The backup could not be saved on this device"));
      missingHost.remove();

      const cancelHost = document.createElement("div");
      document.body.append(cancelHost);
      let finishSave!: (saved: boolean) => void;
      const cancelManager = new ProjectManager({
        host: cancelHost,
        workflow,
        artworkStore: { put: async () => undefined, get: async () => null, remove: async () => undefined },
        getCurrentDesign: () => workflow.snapshot.activeStyle.design,
        getBlankDesign: () => workflow.snapshot.activeStyle.design,
        hasUnsavedChanges: () => false,
        onStyleLoaded: vi.fn(),
        setBusy: vi.fn(),
        savePackage: () => new Promise<boolean>((resolve) => { finishSave = resolve; }),
      });
      cancelHost.querySelector<HTMLButtonElement>("[data-project-action='export-package']")!.click();
      await vi.waitFor(() => expect(finishSave).toBeTypeOf("function"));
      document.querySelector<HTMLButtonElement>("#project-operation-cancel button")!.click();
      finishSave(false);
      await vi.waitFor(() => expect(cancelHost.querySelector("#project-manager-status")?.textContent).toContain("Backup export canceled"));
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
      expect((cancelManager as unknown as { confirm(message: string): boolean }).confirm("fallback")).toBe(false);
      expect(confirm).not.toHaveBeenCalled();
      cancelHost.remove();
    } finally {
      workflow.close();
      host.remove();
      document.querySelector("#project-operation-cancel")?.remove();
      vi.unstubAllGlobals();
    }
  });

  it("keeps invalid duplicates visible and reports conflicts, generic failures, and missing style IDs", async () => {
    const { host, workflow, setCurrentDesign } = harness();
    setCurrentDesign(null);
    host.querySelector<HTMLButtonElement>("[data-project-action='duplicate']")!.click();
    expect(host.textContent).toContain("Correct invalid design values before duplicating");

    vi.mocked(workflow.renameActiveStyle).mockRejectedValueOnce(Object.assign(new Error("stale"), { code: "conflict" }));
    host.querySelector<HTMLInputElement>("#project-style-name")!.value = "Conflict";
    await clickAndSettle(host, "[data-project-action='rename']");
    expect(host.textContent).toContain("changed in another tab");

    vi.mocked(workflow.renameActiveStyle).mockRejectedValueOnce(new Error("Storage is unavailable."));
    await clickAndSettle(host, "[data-project-action='rename']");
    expect(host.textContent).toContain("Storage is unavailable.");

    vi.mocked(workflow.renameActiveStyle).mockRejectedValueOnce(null);
    await clickAndSettle(host, "[data-project-action='rename']");
    expect(host.textContent).toContain("The style change failed.");

    const missing = document.createElement("button");
    missing.dataset.projectAction = "archive";
    missing.textContent = "Missing ID";
    host.append(missing);
    missing.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => expect(host.textContent).toContain("missing its style ID"));

    const unsupported = document.createElement("button");
    unsupported.dataset.projectAction = "future";
    host.append(unsupported);
    unsupported.click();
    expect(host.textContent).toContain("That style action is not supported.");
    const text = document.createTextNode("non-element click target");
    host.append(text);
    text.dispatchEvent(new Event("click", { bubbles: true }));
    host.click();
  });

  it("rejects overlapping actions while the repository operation is pending and bounds copied names", async () => {
    const { host, workflow, setBusy } = harness();
    let finish!: (value: LoadedProject) => void;
    vi.mocked(workflow.createStyle).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    host.querySelector<HTMLInputElement>("#project-style-name")!.value = "Slow style";
    host.querySelector<HTMLButtonElement>("[data-project-action='create']")!.click();
    host.querySelector<HTMLButtonElement>("[data-project-action='create']")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(setBusy).toHaveBeenCalledTimes(1);
    finish(loadedProject());
    await vi.waitFor(() => expect(setBusy).toHaveBeenCalledTimes(2));

    const longLoaded = loadedProject();
    const longStyle = { ...longLoaded.activeStyle, name: "L".repeat(80) };
    const longWorkflow = {
      ...workflow,
      snapshot: { ...longLoaded, activeStyle: longStyle },
      createStyle: vi.fn(async () => longLoaded),
    } as unknown as ProjectWorkflow;
    const host2 = document.createElement("div");
    const manager2 = new ProjectManager({
      host: host2,
      workflow: longWorkflow,
      getCurrentDesign: () => longStyle.design,
      getBlankDesign: () => longStyle.design,
      hasUnsavedChanges: () => false,
      onStyleLoaded: vi.fn(),
      setBusy: vi.fn(),
    });
    host2.querySelector<HTMLButtonElement>("[data-project-action='duplicate']")!.click();
    await vi.waitFor(() => expect(vi.mocked(longWorkflow.createStyle)).toHaveBeenCalled());
    const copiedName = vi.mocked(longWorkflow.createStyle).mock.calls[0][0];
    expect(copiedName.length).toBeLessThanOrEqual(80);
    expect(copiedName.endsWith("…")).toBe(true);
    manager2.refresh("Done");
  });

  it("holds review and both Freeze actions while Design Save is pending", async () => {
    let pending = true;
    const confirm = vi.fn(() => true);
    const share = vi.fn(async () => null);
    const state = await techPackHarness({ hasPendingDesignSave: () => pending, confirm, getTechPackShareOutput: share });
    try {
      const { manager, host, workflow } = state;
      const begin = vi.spyOn(workflow, "beginActiveTechPackReview");
      const approve = vi.spyOn(workflow, "approveActiveTechPackReview");
      const freezeShare = vi.spyOn(workflow, "freezeTechPackShare");
      const write = vi.spyOn(workflow.repository, "saveProjectBundle");
      const actions = ["begin-tech-pack-review", "approve-tech-pack-review", "freeze-tech-pack-share", "freeze-outputs"] as const;
      const { handle } = manager as unknown as { handle(action: typeof actions[number] | "discard-tech-pack"): Promise<void> };
      const button = (action: string) => host.querySelector<HTMLButtonElement>(`[data-project-action="${action}"]`)!;
      const guidance = () => host.querySelector("#project-freeze-guidance")?.textContent;
      const stage = () => host.querySelector("[data-tech-pack-share-stage-text]")?.textContent;
      expect(button("freeze-outputs").disabled).toBe(true);
      expect(button("begin-tech-pack-review").disabled).toBe(true);
      expect(guidance()).toBe("Wait for Save to finish.");
      expect(stage()).toBe("Wait for Save to finish.");
      pending = false;
      manager.syncDesignSaveState();
      expect(button("freeze-outputs").disabled).toBe(false);
      const scope = host.querySelector<HTMLInputElement>("[data-tech-pack-share-scope='cover']")!;
      scope.checked = true;
      scope.dispatchEvent(new Event("change", { bubbles: true }));
      expect(button("begin-tech-pack-review").disabled).toBe(false);
      pending = true;
      manager.syncDesignSaveState();
      expect(button("freeze-outputs").disabled).toBe(true);
      expect(button("begin-tech-pack-review").disabled).toBe(true);
      for (const action of actions) await handle.call(manager, action);
      expect(guidance()).toBe("Wait for Save to finish.");
      expect(stage()).toBe("Wait for Save to finish.");
      for (const effect of [begin, approve, freezeShare, write, confirm, share]) expect(effect).not.toHaveBeenCalled();
      expect(workflow.snapshot.exportManifests).toEqual([]);
      editT01Field(host, "cover.styleCode", "value", "Uncommitted specification");
      await handle.call(manager, "discard-tech-pack");
      expect(host.querySelector("#project-manager-status")?.textContent).toBe("Discarded. The saved version is unchanged.");
      expect(button("discard-tech-pack").disabled).toBe(true);
      pending = false;
      manager.syncDesignSaveState();
      expect(button("freeze-outputs").disabled).toBe(false);
    } finally {
      state.close();
    }
  }, 20_000);

  it("offers an explicit scoped review, approval and exact local Tech Pack freeze flow", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    const urlApi = { createObjectURL: vi.fn(() => "blob:tech-pack-share"), revokeObjectURL: vi.fn() };
    vi.stubGlobal("URL", urlApi);
    let downloadedName = "";
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloadedName = this.download;
    });
    const confirm = vi.fn(() => true);
    const state = await techPackHarness({
      confirm,
      getTechPackShareOutput: async (revisionId, workflow) => {
        const revision = workflow.snapshot.styleRevisions.find((candidate) => candidate.revisionId === revisionId)!;
        return {
          revisionId,
          revisionContentDigest: revision.revisionContentDigest,
          selectedSections: ["identity", "approval-disclaimer"],
          artifacts: TECH_PACK_SHARE_ARTIFACTS.map((artifact, index) => ({
            ...artifact,
            bytes: new Uint8Array([80 + index, 75, 0, 255]),
          })),
        };
      },
    });
    try {
      const { workflow, host, onStyleLoaded } = state;
      const beginReview = vi.spyOn(workflow, "beginActiveTechPackReview");
      const approveReview = vi.spyOn(workflow, "approveActiveTechPackReview");
      const coverCheckbox = () => host.querySelector<HTMLInputElement>("[data-tech-pack-share-scope='cover']")!;
      const startButton = () => host.querySelector<HTMLButtonElement>("[data-project-action='begin-tech-pack-review']")!;
      const approveButton = () => host.querySelector<HTMLButtonElement>("[data-project-action='approve-tech-pack-review']")!;
      const reviewer = () => host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!;
      const reason = () => host.querySelector("[data-tech-pack-share-stage-text]");
      const discard = () => host.querySelector<HTMLButtonElement>("[data-project-action='discard-tech-pack']")!.click();

      const coverScope = coverCheckbox();
      coverScope.focus();
      coverScope.checked = true;
      coverScope.dispatchEvent(new Event("change", { bubbles: true }));
      expect(document.activeElement).toBe(coverScope);
      const start = startButton();
      expect(start.disabled).toBe(false);
      const actor = reviewer();
      actor.value = "Local reviewer";
      const styleCode = host.querySelector<HTMLInputElement>('[data-t01-field-id="cover.styleCode"][data-t01-field-property="value"]')!;
      const draftReason = reason();
      const beforeStart = workflow.snapshot;
      styleCode.focus();
      editT01Field(host, "cover.styleCode", "value", "Uncommitted review edit");
      expect(startButton()).toBe(start);
      expect(start.disabled).toBe(true);
      expect(reason()).toBe(draftReason);
      expect(draftReason?.textContent).toBe("Save or discard your edits first.");
      expect(host.querySelector("[data-tech-pack-share-scope-count]")?.textContent).toBe("6 fields selected");
      expect(document.activeElement).toBe(styleCode);
      expect(coverCheckbox()).toBe(coverScope);
      expect(coverScope.checked).toBe(true);
      expect(reviewer()).toBe(actor);
      expect(actor.value).toBe("Local reviewer");
      start.click();
      expect(beginReview).not.toHaveBeenCalled();
      expect(workflow.snapshot).toBe(beforeStart);
      discard();
      expect(coverCheckbox().checked).toBe(false);
      expect(startButton().disabled).toBe(true);
      expect(reason()?.textContent).toBe("Choose the fields to review.");
      coverCheckbox().checked = true;
      coverCheckbox().dispatchEvent(new Event("change", { bubbles: true }));
      expect(startButton().disabled).toBe(false);
      reviewer().value = "Local reviewer";
      startButton().click();
      await vi.waitFor(
        () => expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("REVIEW"),
        { timeout: 15_000 },
      );
      await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>("[data-project-action='approve-tech-pack-review']")?.disabled).toBe(false));
      expect(host.textContent).toContain("6 fields in this review");
      expect(onStyleLoaded).toHaveBeenCalled();

      const approve = approveButton();
      const beforeApprove = workflow.snapshot;
      reviewer().value = "Local approver";
      editT01Field(host, "cover.styleCode", "value", "Uncommitted approval edit");
      expect(approveButton()).toBe(approve);
      expect(approve.disabled).toBe(true);
      expect(reason()?.textContent).toBe("Save or discard your edits first.");
      expect(reviewer().value).toBe("Local approver");
      approve.click();
      expect(approveReview).not.toHaveBeenCalled();
      expect(workflow.snapshot).toBe(beforeApprove);
      discard();
      expect(startButton()).toBeNull();
      expect(coverCheckbox().checked).toBe(true);
      expect(coverCheckbox().disabled).toBe(true);
      expect(approveButton().disabled).toBe(false);
      reviewer().value = "Local approver";
      approveButton().click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("APPROVED"));
      await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>("[data-project-action='freeze-tech-pack-share']")?.disabled).toBe(false));
      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.value = "Local freezer";
      host.querySelector<HTMLButtonElement>("[data-project-action='freeze-tech-pack-share']")!.click();
      await vi.waitFor(() => expect(host.querySelector<HTMLElement>(".project-manager")?.getAttribute("aria-busy")).toBe("true"));
      await vi.waitFor(() => expect(host.querySelector<HTMLElement>(".project-manager")?.getAttribute("aria-busy")).toBe("false"));
      expect(workflow.snapshot.activeStyle.techPack.approval.state, host.querySelector("#project-manager-status")?.textContent).toBe("FROZEN_FOR_SHARE");
      // One prompt, naming the style and both files, with the accept button labelled "Keep copy".
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Keep a copy of"), "Keep copy");
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("production-pack.techpack.zip"), "Keep copy");
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("production-pack.pdf"), "Keep copy");
      expect(host.textContent).toContain("Copy kept: 2 files.");
      expect(host.textContent).toContain("Download production-pack.pdf");
      expect(host.textContent).toContain("Matches the current version");
      host.querySelector<HTMLButtonElement>("[data-project-action='download-frozen'][data-artifact-id='tech-pack-production-pdf']")!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Downloaded production-pack.pdf."));
      expect(urlApi.createObjectURL).toHaveBeenCalledOnce();
      expect(downloadedName).toBe("production-pack.pdf");
      await vi.waitFor(() => expect(urlApi.revokeObjectURL).toHaveBeenCalledWith("blob:tech-pack-share"));

      const originalManifest = workflow.snapshot.exportManifests.find((candidate) => candidate.schemaVersion === 3)!;
      const originalZip = [...new Uint8Array(await (await workflow.readFrozenArtifact(originalManifest.manifestId,
        "tech-pack-exchange-zip")).artifact.bytes.arrayBuffer())];
      const originalPdf = [...new Uint8Array(await (await workflow.readFrozenArtifact(originalManifest.manifestId,
        "tech-pack-production-pdf")).artifact.bytes.arrayBuffer())];
      const originalRevisionId = workflow.snapshot.activeStyle.revisionHeadId!;

      editT01Field(host, "cover.styleCode", "value", "TP-EDITED-AFTER-SHARE");
      editT01Field(host, "cover.styleCode", "provenance", "USER_CAPTURED");
      editT01Field(host, "cover.styleCode", "evidenceStatus", "USER_CONFIRMED");
      editT01Field(host, "cover.styleCode", "validationStatus", "VALID");
      editT01Field(host, "cover.styleCode", "method", "Edited after the local share");
      editT01Field(host, "cover.styleCode", "capturedBy", "local maker");
      editT01Field(host, "cover.styleCode", "capturedAt", "2026-09-24T16:00:02.000Z");
      editT01Field(host, "cover.styleCode", "unresolvedReason", "");
      editT01Field(host, "cover.styleCode", "nextAction", "");
      await awaitSpecificationSave(state, () => host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!.click());
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(originalRevisionId));
      await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")?.disabled).toBe(true));
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("DRAFT");
      expect(host.textContent).toContain("Earlier shared copies are of an older version.");
      expect(host.textContent).toContain("They are still under Saved versions.");
      expect(host.textContent).toContain("start a review, approve it and keep a new copy");
      expect(host.textContent).toContain("Older version r1");
      expect(host.querySelector<HTMLButtonElement>(`[data-project-action='download-frozen'][data-manifest-id='${originalManifest.manifestId}'][data-artifact-id='tech-pack-production-pdf']`)).not.toBeNull();
      expect([...new Uint8Array(await (await workflow.readFrozenArtifact(originalManifest.manifestId,
        "tech-pack-exchange-zip")).artifact.bytes.arrayBuffer())]).toEqual(originalZip);
      expect([...new Uint8Array(await (await workflow.readFrozenArtifact(originalManifest.manifestId,
        "tech-pack-production-pdf")).artifact.bytes.arrayBuffer())]).toEqual(originalPdf);

      const currentScope = host.querySelector<HTMLInputElement>("[data-tech-pack-share-scope='cover']")!;
      currentScope.checked = true;
      currentScope.dispatchEvent(new Event("change", { bubbles: true }));
      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.value = "Current revision reviewer";
      host.querySelector<HTMLButtonElement>("[data-project-action='begin-tech-pack-review']")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("REVIEW"));
      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.value = "Current revision approver";
      host.querySelector<HTMLButtonElement>("[data-project-action='approve-tech-pack-review']")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("APPROVED"));
      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.value = "Current revision freezer";
      host.querySelector<HTMLButtonElement>("[data-project-action='freeze-tech-pack-share']")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("FROZEN_FOR_SHARE"));
      await vi.waitFor(() => expect(host.textContent).toContain("Matches the current version"));
      expect(host.textContent).toContain("Older version r1");
      expect(workflow.snapshot.exportManifests.filter((candidate) => candidate.schemaVersion === 3)).toHaveLength(2);
      expect([...new Uint8Array(await (await workflow.readFrozenArtifact(originalManifest.manifestId,
        "tech-pack-exchange-zip")).artifact.bytes.arrayBuffer())]).toEqual(originalZip);
      expect([...new Uint8Array(await (await workflow.readFrozenArtifact(originalManifest.manifestId,
        "tech-pack-production-pdf")).artifact.bytes.arrayBuffer())]).toEqual(originalPdf);
    } finally {
      state.close();
      anchorClick.mockRestore();
      vi.unstubAllGlobals();
    }
  }, 60_000);

  it("shows stale-share guidance for all seven supported recipe IDs", async () => {
    const state = await techPackHarness();
    try {
      const renderShareControls = (state.manager as unknown as {
        renderTechPackShareControls(record: TechPackRecord, loaded: LoadedProject): string;
      }).renderTechPackShareControls.bind(state.manager);
      const base = state.workflow.snapshot;
      const currentRevisionId = "11111111-1111-4111-8111-111111111111";
      const priorRevisionId = "22222222-2222-4222-8222-222222222222";
      for (const recipe of GARMENTS) {
        const record = bindTechPackToRevision(
          createEmptyTechPackRecord(STYLE_ID, recipe.name, TIME, TIME), currentRevisionId, 2, TIME,
        );
        const loaded: LoadedProject = {
          ...base,
          activeStyle: {
            ...base.activeStyle,
            recipeId: recipe.name,
            revisionHeadId: currentRevisionId,
            techPack: record,
          },
          exportManifests: [{
            schemaVersion: 3,
            manifestId: "33333333-3333-4333-8333-333333333333",
            styleId: STYLE_ID,
            revisionId: priorRevisionId,
          } as unknown as LoadedProject["exportManifests"][number]],
        };
        const markup = renderShareControls(record, loaded);
        expect(markup, recipe.name).toContain("Earlier shared copies are of an older version.");
        expect(markup, recipe.name).toContain("They are still under Saved versions.");
        expect(markup, recipe.name).toContain("start a review, approve it and keep a new copy");
      }
    } finally {
      state.close();
    }
  });

  it("blocks review and freeze actions without a saved revision, clean draft or explicit scope", async () => {
    const state = await techPackHarness();
    const { workflow, host, manager } = state;
    const actions = manager as unknown as {
      beginTechPackReview(): Promise<void>;
      approveTechPackReview(): Promise<void>;
      freezeTechPackShare(): Promise<void>;
    };
    try {
      state.setUnsavedChanges(true);
      await actions.beginTechPackReview();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save or discard your edits before starting a review.");
      await actions.approveTechPackReview();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save or discard your edits before approving.");
      await actions.freezeTechPackShare();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save or discard your edits before keeping a copy to share.");

      state.setUnsavedChanges(false);
      const saved = workflow.snapshot;
      const internals = workflow as unknown as { loaded: LoadedProject };
      internals.loaded = { ...saved, activeStyle: { ...saved.activeStyle, revisionHeadId: null } };
      await actions.beginTechPackReview();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save your style before starting a review.");
      await actions.approveTechPackReview();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save the style before approving it.");
      await actions.freezeTechPackShare();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Approve the current version before keeping a copy to share.");
      internals.loaded = saved;

      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.remove();
      await actions.beginTechPackReview();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Type the reviewer's name (up to 120 characters).");
      manager.refresh();
      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.value = "Local reviewer";
      await actions.beginTechPackReview();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Choose at least one field."));
      const scope = host.querySelector<HTMLInputElement>("[data-tech-pack-share-scope='cover']")!;
      scope.checked = true;
      scope.dispatchEvent(new Event("change", { bubbles: true }));
      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.value = "Local reviewer";
      host.querySelector<HTMLButtonElement>("[data-project-action='begin-tech-pack-review']")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("REVIEW"), { timeout: 10_000 });
      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.remove();
      await actions.approveTechPackReview();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Type the reviewer's name (up to 120 characters).");
      manager.refresh();
      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.value = "Local approver";
      host.querySelector<HTMLButtonElement>("[data-project-action='approve-tech-pack-review']")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("APPROVED"), { timeout: 10_000 });
      manager.refresh();
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='freeze-tech-pack-share']")?.disabled).toBe(true);
      await actions.freezeTechPackShare();
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Approve the current version before keeping a copy to share.");
      const approved = workflow.snapshot;
      internals.loaded = {
        ...approved,
        activeStyle: {
          ...approved.activeStyle,
          techPack: { ...approved.activeStyle.techPack, approval: { ...approved.activeStyle.techPack.approval, state: "FROZEN_FOR_SHARE", manifestId: null } },
        },
      };
      manager.refresh();
      expect(host.textContent).toContain("Copy kept for sharing");
    } finally {
      state.close();
    }
  }, 60_000);

  it("retains approval when frozen-share generation is missing, mismatched, or canceled", async () => {
    type OutputMode = "missing" | "mismatch" | "valid";
    let outputMode: OutputMode = "missing";
    const state = await techPackHarness({
      confirm: () => false,
      getTechPackShareOutput: async (revisionId, workflow) => {
        if (outputMode === "missing") return null;
        const revision = workflow.snapshot.styleRevisions.find((candidate) => candidate.revisionId === revisionId)!;
        return {
          revisionId: outputMode === "mismatch" ? "33333333-3333-4333-8333-333333333333" : revisionId,
          revisionContentDigest: revision.revisionContentDigest,
          selectedSections: ["identity"],
          artifacts: TECH_PACK_SHARE_ARTIFACTS.map((artifact) => ({ ...artifact, bytes: new Uint8Array([1, 2, 3]) })),
        };
      },
    });
    const { workflow, host, manager } = state;
    const actions = manager as unknown as { freezeTechPackShare(): Promise<void> };
    try {
      const scope = host.querySelector<HTMLInputElement>("[data-tech-pack-share-scope='cover']")!;
      scope.checked = true;
      scope.dispatchEvent(new Event("change", { bubbles: true }));
      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.value = "Local reviewer";
      host.querySelector<HTMLButtonElement>("[data-project-action='begin-tech-pack-review']")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("REVIEW"));
      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.value = "Local approver";
      host.querySelector<HTMLButtonElement>("[data-project-action='approve-tech-pack-review']")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("APPROVED"));

      host.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.remove();
      await actions.freezeTechPackShare();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("The Tech Pack files do not match the saved version.");
      outputMode = "mismatch";
      await actions.freezeTechPackShare();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("The Tech Pack files do not match the saved version.");
      outputMode = "valid";
      await actions.freezeTechPackShare();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Canceled. No copy was kept; the approval stays.");
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("APPROVED");
    } finally {
      state.close();
    }
  }, 20_000);

  it("keeps Brand Profile saving blocked until local artwork references finish checking", async () => {
    const assetId = `local-${"a".repeat(32)}-png`;
    const storedAsset: StoredArtworkAsset = {
      assetId,
      name: "brand-mark.png",
      mimeType: "image/png",
      blob: new NodeBlob(["image"], { type: "image/png" }) as unknown as Blob,
    };
    const { store } = memoryArtworkStore([storedAsset]);
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: "a4444444-4444-4444-8444-000000000004", name: "Indigo", hex: "#112233" }],
      artworkAssetIds: [assetId],
      rules: [],
    };
    const state = await techPackHarness({ artworkStore: store, initialBrandProfile });
    let resolveAsset!: (asset: StoredArtworkAsset | null) => void;
    const pendingAsset = new Promise<StoredArtworkAsset | null>((resolve) => { resolveAsset = resolve; });
    const getSpy = vi.spyOn(store, "get").mockReturnValue(pendingAsset);
    try {
      const { host, workflow, manager } = state;
      manager.refresh();
      expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent)
        .toContain("Checking artwork files on this device");
      const saveProfile = vi.spyOn(workflow, "saveBrandProfile");
      const colorName = host.querySelector<HTMLInputElement>("[data-brand-profile-color-field='name']")!;
      colorName.value = "Indigo revised";
      colorName.dispatchEvent(new Event("input", { bubbles: true }));
      const save = host.querySelector<HTMLButtonElement>("[data-brand-profile-action='save-profile']")!;
      expect(save.disabled).toBe(true);
      expect(getSpy).toHaveBeenCalledWith(assetId);

      save.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      await Promise.resolve();
      expect(saveProfile).not.toHaveBeenCalled();
      expect(store.put).not.toHaveBeenCalled();
      manager.refresh();
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Wait for local artwork references to finish checking before saving.");
    } finally {
      resolveAsset(storedAsset);
      getSpy.mockRestore();
      await pendingAsset;
      await Promise.resolve();
      await Promise.resolve();
      state.close();
    }
  });

  it("asks before opening another project over an unsaved Brand Profile and keeps it on Cancel", async () => {
    let allowDiscard = false;
    const confirm = vi.fn(() => allowDiscard);
    const state = await techPackHarness({ confirm });
    try {
      const { host, workflow } = state;
      const projectId = workflow.snapshot.project.id;
      const otherId = "88000000-0000-4000-8000-000000000002";
      // The picker is redrawn after every operation, so it is looked up (and given the second project) each time.
      const openSelected = (id: string): void => {
        const projectSelect = host.querySelector<HTMLSelectElement>("#project-select")!;
        if (![...projectSelect.options].some((option) => option.value === otherId)) {
          const otherProject = document.createElement("option");
          otherProject.value = otherId;
          otherProject.textContent = "Other local project";
          projectSelect.add(otherProject);
        }
        projectSelect.value = id;
        host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      };
      const switchProject = vi.spyOn(workflow, "switchProject").mockResolvedValue(workflow.snapshot);
      const colorName = (): string => host.querySelector<HTMLInputElement>('[data-brand-profile-color-field="name"]')?.value ?? "";
      const staged = (): string => host.querySelector("[data-brand-profile-staged-files]")?.textContent ?? "";
      const nothingStaged = staged();

      // Nothing unsaved: opening another project is not interrupted.
      openSelected(otherId);
      await vi.waitFor(() => expect(switchProject).toHaveBeenCalledTimes(1));
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Opened"));
      expect(confirm).not.toHaveBeenCalled();
      switchProject.mockClear();

      // A colour and a staged artwork file are both unsaved.
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-color"]')!.click();
      const name = host.querySelector<HTMLInputElement>('[data-brand-profile-color-field="name"]')!;
      name.value = "Unsaved QC palette fixture";
      name.dispatchEvent(new Event("input", { bubbles: true }));
      const file = new NodeFile(["image"], "unsaved-mark.png", { type: "image/png" }) as unknown as File;
      selectArtworkFiles(host.querySelector<HTMLInputElement>("#brand-profile-artwork-files")!, [file]);
      expect(staged()).toContain("unsaved-mark.png");
      expect(host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!.disabled).toBe(false);

      // Cancel keeps the colour, the staged file, the project and the Save button, and changes nothing.
      openSelected(otherId);
      await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Unsaved changes to discard: Brand profile and staged artwork"));
      expect(switchProject).not.toHaveBeenCalled();
      expect(workflow.snapshot.project.id).toBe(projectId);
      expect(colorName()).toBe("Unsaved QC palette fixture");
      expect(staged()).toContain("unsaved-mark.png");
      expect(host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!.disabled).toBe(false);
      expect("brandProfile" in workflow.snapshot.project && workflow.snapshot.project.brandProfile).toBeFalsy();

      // Choosing the project that is already open neither asks nor discards.
      confirm.mockClear();
      openSelected(projectId);
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("already open"));
      expect(confirm).not.toHaveBeenCalled();
      expect(switchProject).not.toHaveBeenCalled();
      expect(colorName()).toBe("Unsaved QC palette fixture");
      expect(staged()).toContain("unsaved-mark.png");

      // Accepting discards only the named drafts, once, and opens the other project.
      allowDiscard = true;
      openSelected(otherId);
      await vi.waitFor(() => expect(switchProject).toHaveBeenCalledTimes(1));
      expect(switchProject).toHaveBeenCalledWith(otherId);
      expect(confirm).toHaveBeenCalledTimes(1);
      await vi.waitFor(() => expect(colorName()).toBe(""));
      expect(staged()).toBe(nothingStaged);
      expect("brandProfile" in workflow.snapshot.project && workflow.snapshot.project.brandProfile).toBeFalsy();
      switchProject.mockRestore();
    } finally {
      state.close();
    }
  }, 30_000);

  it("edits and saves a local Brand Profile only after explicit save, including staged artwork and text guidance", async () => {
    const { store, assets } = memoryArtworkStore();
    let nextId = 0;
    const inspectAsset = vi.fn(async (file: File): Promise<InspectedArtworkFile> => ({
      name: file.name,
      mimeType: "image/png",
      blob: new NodeBlob(["validated-image"], { type: "image/png" }) as unknown as Blob,
    }));
    const state = await techPackHarness({
      artworkStore: store,
      inspectAsset,
      techPackIdFactory: () => `a3333333-3333-4333-8333-${String(++nextId).padStart(12, "0")}`,
    });
    try {
      const { host, workflow } = state;
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-color"]')!.click();
      let color = host.querySelector<HTMLElement>("[data-brand-profile-color-row]")!;
      const colorId = color.dataset.brandProfileColorRow!;
      const colorName = color.querySelector<HTMLInputElement>('[data-brand-profile-color-field="name"]')!;
      colorName.value = "Indigo";
      colorName.dispatchEvent(new Event("input", { bubbles: true }));
      const colorHex = color.querySelector<HTMLInputElement>('[data-brand-profile-color-field="hex"]')!;
      colorHex.value = "#112233";
      colorHex.dispatchEvent(new Event("input", { bubbles: true }));

      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-rule"]')!.click();
      let rule = host.querySelector<HTMLElement>("[data-brand-profile-rule-row]")!;
      const ruleId = rule.dataset.brandProfileRuleRow!;
      const scope = rule.querySelector<HTMLSelectElement>('[data-brand-profile-rule-field="scope"]')!;
      scope.value = "supplier";
      scope.dispatchEvent(new Event("change", { bubbles: true }));
      rule = host.querySelector<HTMLElement>(`[data-brand-profile-rule-row="${ruleId}"]`)!;
      const kind = rule.querySelector<HTMLSelectElement>('[data-brand-profile-rule-field="kind"]')!;
      kind.value = "supplier-constraint";
      kind.dispatchEvent(new Event("change", { bubbles: true }));
      rule = host.querySelector<HTMLElement>(`[data-brand-profile-rule-row="${ruleId}"]`)!;
      const description = rule.querySelector<HTMLTextAreaElement>('[data-brand-profile-rule-field="description"]')!;
      description.value = "Use the approved Indigo palette token.";
      description.dispatchEvent(new Event("input", { bubbles: true }));

      const file = new NodeFile(["image"], "indigo-mark.png", { type: "image/png" }) as unknown as File;
      selectArtworkFiles(host.querySelector<HTMLInputElement>("#brand-profile-artwork-files")!, [file]);
      expect(inspectAsset).not.toHaveBeenCalled();
      expect(store.put).not.toHaveBeenCalled();
      expect(host.querySelector("[data-brand-profile-staged-files]")?.textContent).toContain("indigo-mark.png");

      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!.click();
      await vi.waitFor(() => expect("brandProfile" in workflow.snapshot.project).toBe(true), { timeout: 10_000 });
      await vi.waitFor(() => expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent).toContain("are on this device"));
      const saved = "brandProfile" in workflow.snapshot.project ? workflow.snapshot.project.brandProfile : null;
      expect(saved?.colors).toEqual([{ id: colorId, name: "Indigo", hex: "#112233" }]);
      expect(saved?.rules).toEqual([{ id: ruleId, scope: "supplier", kind: "supplier-constraint", description: "Use the approved Indigo palette token." }]);
      expect(saved?.artworkAssetIds).toHaveLength(1);
      expect(inspectAsset).toHaveBeenCalledTimes(1);
      expect(store.put).toHaveBeenCalledTimes(1);
      expect(assets.size).toBe(1);

      const revisionBeforeRuleRemoval = workflow.snapshot.project.revision;
      host.querySelector<HTMLButtonElement>(`[data-brand-profile-action="remove-rule"][data-rule-id="${ruleId}"]`)!.click();
      expect(host.querySelector(`[data-brand-profile-rule-row="${ruleId}"]`)).toBeNull();
      expect(workflow.snapshot.project.revision).toBe(revisionBeforeRuleRemoval);
      expect("brandProfile" in workflow.snapshot.project && workflow.snapshot.project.brandProfile?.rules)
        .toEqual([{ id: ruleId, scope: "supplier", kind: "supplier-constraint", description: "Use the approved Indigo palette token." }]);

      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!.click();
      await vi.waitFor(() => expect("brandProfile" in workflow.snapshot.project
        && workflow.snapshot.project.brandProfile?.rules).toEqual([]));
      expect(workflow.snapshot.project.revision).toBe(revisionBeforeRuleRemoval + 1);

      const revisionBeforeColorRemoval = workflow.snapshot.project.revision;
      host.querySelector<HTMLButtonElement>(`[data-brand-profile-action="remove-color"][data-color-id="${colorId}"]`)!.click();
      expect(host.querySelector(`[data-brand-profile-color-row="${colorId}"]`)).toBeNull();
      expect(workflow.snapshot.project.revision).toBe(revisionBeforeColorRemoval);
      expect("brandProfile" in workflow.snapshot.project && workflow.snapshot.project.brandProfile?.colors)
        .toEqual([{ id: colorId, name: "Indigo", hex: "#112233" }]);

      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!.click();
      await vi.waitFor(() => expect("brandProfile" in workflow.snapshot.project
        && workflow.snapshot.project.brandProfile?.colors).toEqual([]));
      expect(workflow.snapshot.project.revision).toBe(revisionBeforeColorRemoval + 1);

      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-color"]')!.click();
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="discard-profile"]')!.click();
      const reloaded = "brandProfile" in workflow.snapshot.project ? workflow.snapshot.project.brandProfile : null;
      expect(reloaded?.colors).toHaveLength(0);
      expect(host.querySelectorAll("[data-brand-profile-color-row]")).toHaveLength(0);
    } finally {
      state.close();
    }
  }, 21_000);

  it("preserves other Brand Profile rules while editing the selected rule", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-rule"]')!.click();
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-rule"]')!.click();
      const [firstRule, secondRule] = Array.from(host.querySelectorAll<HTMLElement>("[data-brand-profile-rule-row]"));
      const firstRuleId = firstRule.dataset.brandProfileRuleRow!;
      const secondRuleId = secondRule.dataset.brandProfileRuleRow!;
      const secondDescription = secondRule.querySelector<HTMLTextAreaElement>(
        '[data-brand-profile-rule-field="description"]',
      )!.value;

      const firstDescription = host.querySelector<HTMLTextAreaElement>(
        `[data-brand-profile-rule-row="${firstRuleId}"] [data-brand-profile-rule-field="description"]`,
      )!;
      firstDescription.value = "Keep the selected rule updated.";
      firstDescription.dispatchEvent(new Event("input", { bubbles: true }));

      expect(host.querySelector<HTMLTextAreaElement>(
        `[data-brand-profile-rule-row="${secondRuleId}"] [data-brand-profile-rule-field="description"]`,
      )!.value).toBe(secondDescription);
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!.click();
      await vi.waitFor(() => expect("brandProfile" in workflow.snapshot.project
        && workflow.snapshot.project.brandProfile?.rules.map((rule) => rule.description)).toEqual([
        "Keep the selected rule updated.",
        secondDescription,
      ]));
    } finally {
      state.close();
    }
  });

  it("discards a new Brand Profile draft to an empty unsaved profile", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      const revisionBefore = workflow.snapshot.project.revision;
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-color"]')!.click();
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-rule"]')!.click();
      expect(host.querySelectorAll("[data-brand-profile-color-row]")).toHaveLength(1);
      expect(host.querySelectorAll("[data-brand-profile-rule-row]")).toHaveLength(1);

      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="discard-profile"]')!.click();

      expect(host.querySelectorAll("[data-brand-profile-color-row]")).toHaveLength(0);
      expect(host.querySelectorAll("[data-brand-profile-rule-row]")).toHaveLength(0);
      expect(host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!.disabled).toBe(true);
      expect("brandProfile" in workflow.snapshot.project).toBe(false);
      expect(workflow.snapshot.project.revision).toBe(revisionBefore);
    } finally {
      state.close();
    }
  });

  it("rejects duplicate generated Brand Profile artwork IDs and cleans up staged assets", async () => {
    const { store, assets } = memoryArtworkStore();
    const inspectAsset = vi.fn(async (file: File): Promise<InspectedArtworkFile> => ({
      name: file.name,
      mimeType: "image/png",
      blob: new NodeBlob([file.name], { type: "image/png" }) as unknown as Blob,
    }));
    const state = await techPackHarness({ artworkStore: store, inspectAsset });
    const assetId = "90000000-0000-4000-8000-000000000001";
    const revisionBefore = state.workflow.snapshot.project.revision;
    const saveProfile = vi.spyOn(state.workflow, "saveBrandProfile");
    try {
      selectArtworkFiles(state.host.querySelector<HTMLInputElement>("#brand-profile-artwork-files")!, [
        new NodeFile(["first"], "first.png", { type: "image/png" }) as unknown as File,
        new NodeFile(["second"], "second.png", { type: "image/png" }) as unknown as File,
      ]);
      vi.stubGlobal("crypto", { randomUUID: () => assetId });
      state.host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!.click();

      await vi.waitFor(() => expect(state.host.querySelector("#project-manager-status")?.textContent)
        .toContain("duplicate artwork asset ID"));
      expect(inspectAsset).toHaveBeenCalledTimes(2);
      expect(store.put).toHaveBeenCalledTimes(2);
      expect(store.remove).toHaveBeenCalledTimes(2);
      expect(assets.size).toBe(0);
      expect(saveProfile).not.toHaveBeenCalled();
      expect("brandProfile" in state.workflow.snapshot.project).toBe(false);
      expect(state.workflow.snapshot.project.revision).toBe(revisionBefore);
    } finally {
      vi.unstubAllGlobals();
      state.close();
    }
  });

  it("confirms discarding a dirty profile on reload and replaces it with the latest same-project profile", async () => {
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [
        { id: "a4444444-4444-4444-8444-000000000004", name: "Indigo v1", hex: "#112233" },
        { id: "a4444444-4444-4444-8444-000000000005", name: "Moss", hex: "#334455" },
      ],
      artworkAssetIds: [],
      rules: [],
    };
    const latestBrandProfile: BrandProfileRecord = {
      ...initialBrandProfile,
      colors: [
        { ...initialBrandProfile.colors[0], name: "Indigo v2", hex: "#445566" },
        initialBrandProfile.colors[1],
      ],
    };
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    const state = await techPackHarness({ initialBrandProfile, confirm });
    try {
      const { host, workflow } = state;
      const saveProfile = host.querySelector<HTMLButtonElement>("[data-brand-profile-action='save-profile']")!;
      const colorName = host.querySelector<HTMLInputElement>("[data-brand-profile-color-field='name']")!;
      colorName.value = "Stale local v1";
      colorName.dispatchEvent(new Event("input", { bubbles: true }));
      expect(saveProfile.disabled).toBe(false);

      await workflow.saveBrandProfile(latestBrandProfile);
      const reloadSpy = vi.spyOn(workflow, "reload");
      const saveProfileSpy = vi.spyOn(workflow, "saveBrandProfile");

      await clickAndSettle(host, "[data-project-action='reload']");
      expect(confirm).toHaveBeenCalledWith(
        expect.stringContaining("Brand profile and staged artwork"),
      );
      expect(reloadSpy).not.toHaveBeenCalled();
      expect(colorName.value).toBe("Stale local v1");
      expect(saveProfile.disabled).toBe(false);
      expect(Array.from(host.querySelectorAll<HTMLInputElement>("[data-brand-profile-color-field='name']"))
        .map((input) => input.value)).toEqual(["Stale local v1", "Moss"]);
      expect(Array.from(host.querySelectorAll<HTMLInputElement>("[data-brand-profile-color-field='hex']"))
        .map((input) => input.value)).toEqual(["#112233", "#334455"]);

      // The accepted reload starts a microtask after the click; wait for it, then for the reloaded profile itself.
      await clickAndSettleWhenStarted(host, "[data-project-action='reload']", () => expect(reloadSpy).toHaveBeenCalledOnce());
      expect(confirm).toHaveBeenCalledTimes(2);
      await vi.waitFor(() => expect(host.querySelector<HTMLInputElement>("[data-brand-profile-color-field='name']")?.value).toBe("Indigo v2"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Reloaded");
      expect(saveProfileSpy).not.toHaveBeenCalled();
      const reloadedName = host.querySelector<HTMLInputElement>("[data-brand-profile-color-field='name']")!;
      expect(reloadedName.value).toBe("Indigo v2");
      expect(host.querySelector<HTMLInputElement>("[data-brand-profile-color-field='hex']")?.value).toBe("#445566");
      const reloadedColors = Array.from(host.querySelectorAll<HTMLInputElement>("[data-brand-profile-color-field='name']"));
      expect(reloadedColors.map((input) => input.value)).toEqual(["Indigo v2", "Moss"]);
      expect(Array.from(host.querySelectorAll<HTMLInputElement>("[data-brand-profile-color-field='hex']"))
        .map((input) => input.value)).toEqual(["#445566", "#334455"]);
      expect(host.querySelector<HTMLButtonElement>("[data-brand-profile-action='save-profile']")?.disabled).toBe(true);
      expect(host.querySelector<HTMLButtonElement>("[data-brand-profile-action='discard-profile']")?.disabled).toBe(true);
      expect("brandProfile" in workflow.snapshot.project && workflow.snapshot.project.brandProfile).toEqual(latestBrandProfile);
    } finally {
      state.close();
    }
  });

  it("blocks a Brand Profile artwork save that would exceed the project backup asset limit", async () => {
    const assets: StoredArtworkAsset[] = Array.from({ length: PROJECT_PACKAGE_MAX_ASSETS }, (_, index) => {
      const assetId = `local-${String(index + 1).padStart(32, "0")}-png`;
      return {
        assetId,
        name: `existing-${index + 1}.png`,
        mimeType: "image/png",
        blob: new NodeBlob(["image"], { type: "image/png" }) as unknown as Blob,
      };
    });
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: "a4444444-4444-4444-8444-000000000004", name: "Indigo", hex: "#112233" }],
      artworkAssetIds: assets.map((asset) => asset.assetId),
      rules: [],
    };
    const { store } = memoryArtworkStore(assets);
    const inspectAsset = vi.fn(async (file: File): Promise<InspectedArtworkFile> => ({
      name: file.name,
      mimeType: "image/png",
      blob: new NodeBlob(["validated-image"], { type: "image/png" }) as unknown as Blob,
    }));
    const state = await techPackHarness({ artworkStore: store, inspectAsset, initialBrandProfile });
    try {
      const { host, workflow } = state;
      const originalProfile = workflow.snapshot.project.schemaVersion === BRAND_PROFILE_PROJECT_RECORD_VERSION
        ? workflow.snapshot.project.brandProfile : null;
      const originalRevision = workflow.snapshot.project.revision;
      const colorName = host.querySelector<HTMLInputElement>("[data-brand-profile-color-field='name']")!;
      colorName.value = "Indigo updated";
      colorName.dispatchEvent(new Event("input", { bubbles: true }));
      selectArtworkFiles(host.querySelector<HTMLInputElement>("#brand-profile-artwork-files")!, [
        new NodeFile(["image"], "additional.png", { type: "image/png" }) as unknown as File,
      ]);
      await vi.waitFor(() => expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent)
        .toContain("All artwork files are on this device"));

      host.querySelector<HTMLButtonElement>("[data-brand-profile-action='save-profile']")!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("over the size or file limit"));

      expect(inspectAsset).not.toHaveBeenCalled();
      expect(store.put).not.toHaveBeenCalled();
      expect(workflow.snapshot.project.revision).toBe(originalRevision);
      expect(workflow.snapshot.project.schemaVersion === BRAND_PROFILE_PROJECT_RECORD_VERSION
        && workflow.snapshot.project.brandProfile).toEqual(originalProfile);
      expect(host.querySelector("[data-brand-profile-staged-files]")?.textContent).toContain("additional.png");
    } finally {
      state.close();
    }
  });

  it("discards staged files without writing and removes only new files when profile save fails", async () => {
    const { store, assets } = memoryArtworkStore();
    const inspectAsset = vi.fn(async (file: File): Promise<InspectedArtworkFile> => ({
      name: file.name,
      mimeType: "image/png",
      blob: new NodeBlob(["validated-image"], { type: "image/png" }) as unknown as Blob,
    }));
    const state = await techPackHarness({ artworkStore: store, inspectAsset });
    try {
      const { host, workflow } = state;
      const file = new NodeFile(["image"], "discard-me.png", { type: "image/png" }) as unknown as File;
      selectArtworkFiles(host.querySelector<HTMLInputElement>("#brand-profile-artwork-files")!, [file]);
      expect(host.querySelector("[data-brand-profile-staged-files]")?.textContent).toContain("discard-me.png");
      expect(store.put).not.toHaveBeenCalled();
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="discard-files"]')!.click();
      expect(host.querySelector("[data-brand-profile-staged-files]")?.textContent).toContain("No new files staged");
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Staged artwork files were discarded; nothing was written to local storage.");
      expect(inspectAsset).not.toHaveBeenCalled();
      expect(store.put).not.toHaveBeenCalled();

      vi.spyOn(workflow, "saveBrandProfile").mockRejectedValue(new Error("simulated project revision conflict"));
      selectArtworkFiles(host.querySelector<HTMLInputElement>("#brand-profile-artwork-files")!, [file]);
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!.click();
      await vi.waitFor(() => expect(store.remove).toHaveBeenCalledTimes(1));
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("simulated project revision conflict"));
      expect(inspectAsset).toHaveBeenCalledTimes(1);
      expect(store.put).toHaveBeenCalledTimes(1);
      expect(assets.size).toBe(0);
    } finally {
      state.close();
    }
  }, 10_000);

  it("shows inline palette hex guidance and saves the exact corrected value", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      const revisionBefore = workflow.snapshot.project.revision;
      const saveProfile = vi.spyOn(workflow, "saveBrandProfile");
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-color"]')!.click();
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-color"]')!.click();
      let rows = [...host.querySelectorAll<HTMLElement>("[data-brand-profile-color-row]")];
      expect(rows).toHaveLength(2);
      const firstName = rows[0]!.querySelector<HTMLInputElement>('[data-brand-profile-color-field="name"]')!;
      firstName.value = "Indigo";
      firstName.dispatchEvent(new Event("input", { bubbles: true }));
      const secondName = rows[1]!.querySelector<HTMLInputElement>('[data-brand-profile-color-field="name"]')!;
      secondName.value = "Forest";
      secondName.dispatchEvent(new Event("input", { bubbles: true }));
      let firstHex = rows[0]!.querySelector<HTMLInputElement>('[data-brand-profile-color-field="hex"]')!;
      const secondHex = rows[1]!.querySelector<HTMLInputElement>('[data-brand-profile-color-field="hex"]')!;
      firstHex.value = "#123";
      firstHex.dispatchEvent(new Event("input", { bubbles: true }));
      secondHex.value = "#445566";
      secondHex.dispatchEvent(new Event("input", { bubbles: true }));

      const save = host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!;
      const firstError = rows[0]!.querySelector<HTMLElement>("[data-brand-profile-color-error]")!;
      expect(save.disabled).toBe(true);
      expect(firstHex.value).toBe("#123");
      expect(firstHex.getAttribute("aria-describedby")).toBe(firstError.id);
      expect(firstHex.getAttribute("aria-invalid")).toBe("true");
      expect(firstError.hidden).toBe(false);
      expect(firstError.textContent).toBe("Enter a six-digit hex color, such as #2A4B6C.");
      expect(rows[1]!.querySelector<HTMLElement>("[data-brand-profile-color-error]")!.hidden).toBe(true);
      expect(host.querySelector("[data-brand-profile-validation]")?.textContent).toBe("");
      expect(host.textContent).not.toContain("brandProfile.colors[");
      save.disabled = false;
      save.click();

      expect(host.querySelector("#project-manager-status")?.textContent)
        .toBe("Enter a six-digit hex color, such as #2A4B6C.");
      expect(saveProfile).not.toHaveBeenCalled();
      expect(workflow.snapshot.project.revision).toBe(revisionBefore);

      rows = [...host.querySelectorAll<HTMLElement>("[data-brand-profile-color-row]")];
      firstHex = rows[0]!.querySelector<HTMLInputElement>('[data-brand-profile-color-field="hex"]')!;
      firstHex.value = "#A1b2C3";
      firstHex.dispatchEvent(new Event("input", { bubbles: true }));
      const correctedError = rows[0]!.querySelector<HTMLElement>("[data-brand-profile-color-error]")!;
      expect(firstHex.value).toBe("#A1b2C3");
      expect(firstHex.getAttribute("aria-invalid")).toBeNull();
      expect(firstHex.getAttribute("aria-describedby")).toBeNull();
      expect(correctedError.hidden).toBe(true);
      const correctedSave = host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!;
      expect(correctedSave.disabled).toBe(false);
      correctedSave.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toBe("Brand Profile saved to this local project."));
      expect(saveProfile).toHaveBeenCalledTimes(1);
      expect(saveProfile.mock.calls[0]![0].colors.map(({ name, hex }) => ({ name, hex }))).toEqual([
        { name: "Indigo", hex: "#A1b2C3" },
        { name: "Forest", hex: "#445566" },
      ]);
      expect(workflow.snapshot.project.revision).toBeGreaterThan(revisionBefore);
    } finally {
      state.close();
    }
  }, 10_000);

  it("shows missing color-name guidance and rechecks an invalid Brand Profile save", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      const revisionBefore = workflow.snapshot.project.revision;
      const saveProfile = vi.spyOn(workflow, "saveBrandProfile");
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-color"]')!.click();
      const row = host.querySelector<HTMLElement>("[data-brand-profile-color-row]")!;
      const colorName = row.querySelector<HTMLInputElement>('[data-brand-profile-color-field="name"]')!;
      colorName.value = " ";
      colorName.dispatchEvent(new Event("input", { bubbles: true }));

      const save = host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!;
      expect(host.querySelector("[data-brand-profile-validation]")?.textContent)
        .toBe("brandProfile.colors[0].name: enter a color name.");
      expect(save.disabled).toBe(true);
      expect(workflow.snapshot.project.revision).toBe(revisionBefore);

      save.disabled = false;
      save.click();

      expect(host.querySelector("#project-manager-status")?.textContent)
        .toBe("brandProfile.colors[0].name: enter a color name.");
      expect(saveProfile).not.toHaveBeenCalled();
      expect(workflow.snapshot.project.revision).toBe(revisionBefore);
    } finally {
      state.close();
    }
  });

  it("ignores unsupported delegated Brand Profile actions without rerendering or changing project state", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      const revisionBefore = workflow.snapshot.project.revision;
      const statusBefore = host.querySelector("#project-manager-status")?.textContent;
      const unsupportedAction = document.createElement("button");
      unsupportedAction.type = "button";
      unsupportedAction.dataset.brandProfileAction = "unsupported";
      host.append(unsupportedAction);

      unsupportedAction.click();

      expect(unsupportedAction.isConnected).toBe(true);
      expect(host.querySelector("#project-manager-status")?.textContent).toBe(statusBefore);
      expect(workflow.snapshot.project.revision).toBe(revisionBefore);
      expect("brandProfile" in workflow.snapshot.project).toBe(false);
    } finally {
      state.close();
    }
  });

  it("surfaces artwork cleanup failures and preserves profile-save errors when cleanup is unavailable", async () => {
    const noStoreProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: "a4444444-4444-4444-8444-000000000004", name: "Indigo", hex: "#112233" }],
      artworkAssetIds: [],
      rules: [],
    };
    const noStoreState = await techPackHarness({ initialBrandProfile: noStoreProfile });
    try {
      const { host, workflow } = noStoreState;
      vi.spyOn(workflow, "saveBrandProfile").mockRejectedValue(new Error("simulated project revision conflict"));
      const colorName = host.querySelector<HTMLInputElement>("[data-brand-profile-color-field='name']")!;
      colorName.value = "Deep Indigo";
      colorName.dispatchEvent(new Event("input", { bubbles: true }));
      host.querySelector<HTMLButtonElement>("[data-brand-profile-action='save-profile']")!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("simulated project revision conflict"));
    } finally {
      noStoreState.close();
    }

    const unavailableStorageState = await techPackHarness();
    try {
      const { host, workflow } = unavailableStorageState;
      const saveProfile = vi.spyOn(workflow, "saveBrandProfile");
      selectArtworkFiles(host.querySelector<HTMLInputElement>("#brand-profile-artwork-files")!, [
        new NodeFile(["image"], "unavailable-storage.png", { type: "image/png" }) as unknown as File,
      ]);
      const saveButton = host.querySelector<HTMLButtonElement>("[data-brand-profile-action='save-profile']")!;
      expect(saveButton.disabled).toBe(false);
      saveButton.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("The image could not be saved or read on this device."));
      expect(saveProfile).not.toHaveBeenCalled();
    } finally {
      unavailableStorageState.close();
    }

    const { store, assets } = memoryArtworkStore();
    vi.mocked(store.remove).mockRejectedValue(new Error("simulated local storage failure"));
    const inspectAsset = vi.fn(async (file: File): Promise<InspectedArtworkFile> => ({
      name: file.name,
      mimeType: "image/png",
      blob: new NodeBlob(["validated-image"], { type: "image/png" }) as unknown as Blob,
    }));
    const state = await techPackHarness({ artworkStore: store, inspectAsset });
    try {
      const { host, workflow } = state;
      vi.spyOn(workflow, "saveBrandProfile").mockRejectedValue(new Error("simulated project revision conflict"));
      selectArtworkFiles(host.querySelector<HTMLInputElement>("#brand-profile-artwork-files")!, [
        new NodeFile(["image"], "retain-for-diagnosis.png", { type: "image/png" }) as unknown as File,
      ]);
      host.querySelector<HTMLButtonElement>("[data-brand-profile-action='save-profile']")!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("could not be removed during cleanup"));
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("simulated project revision conflict");
      expect(store.remove).toHaveBeenCalledTimes(1);
      expect(assets.size).toBe(1);
    } finally {
      state.close();
    }
  }, 21_000);

  it("shows unresolved local artwork, blocks save and apply, and offers a corrective removal", async () => {
    const assetId = "local-11111111111141118111000000000001-png";
    const asset: StoredArtworkAsset = {
      assetId,
      name: "brand-mark.png",
      mimeType: "image/png",
      blob: new NodeBlob(["image"], { type: "image/png" }) as unknown as Blob,
    };
    const { store, assets } = memoryArtworkStore([asset]);
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: "a4444444-4444-4444-8444-000000000004", name: "Teal", hex: "#167C80" }],
      artworkAssetIds: [assetId],
      rules: [],
    };
    const state = await techPackHarness({ artworkStore: store, initialBrandProfile });
    const getSpy = vi.spyOn(store, "get");
    try {
      const { host, manager, workflow } = state;
      assets.delete(assetId);
      manager.refresh();
      await vi.waitFor(() => expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent).toContain("1 artwork file(s) are missing from this device"));
      expect(getSpy).toHaveBeenCalledWith(assetId);
      expect(host.querySelector("[data-brand-profile-asset-row]")?.textContent).toContain("Missing from this device");
      expect(host.querySelector<HTMLButtonElement>('[data-brand-profile-action="remove-artwork"]')?.textContent).toContain("Remove missing reference");

      getSpy.mockRejectedValueOnce(new Error("simulated local artwork read failure"));
      manager.refresh();
      expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent).toContain("Checking artwork files on this device");
      await vi.waitFor(() => expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent).toContain("1 artwork file(s) are missing from this device"));
      expect(getSpy).toHaveBeenCalledTimes(2);

      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-color"]')!.click();
      const saveButton = host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')!;
      expect(saveButton.disabled).toBe(true);
      expect(host.querySelector<HTMLButtonElement>('[data-brand-profile-action="apply-color"]')?.disabled).toBe(true);
      const saveProfile = vi.spyOn(workflow, "saveBrandProfile");
      saveButton.disabled = false;
      saveButton.click();
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Remove or restore every missing local artwork reference before saving the Brand Profile.");
      expect(saveProfile).not.toHaveBeenCalled();
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="remove-artwork"]')!.click();
      expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent).toContain("are on this device");
      expect(host.querySelector<HTMLButtonElement>('[data-brand-profile-action="save-profile"]')?.disabled).toBe(false);
    } finally {
      getSpy.mockRestore();
      state.close();
    }
  }, 10_000);

  it("ignores a stale artwork check after its reference is removed from the Brand Profile draft", async () => {
    const assetId = `local-${"b".repeat(32)}-png`;
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: "a4444444-4444-4444-8444-000000000004", name: "Teal", hex: "#167C80" }],
      artworkAssetIds: [assetId],
      rules: [],
    };
    const artwork: StoredArtworkAsset = {
      assetId,
      name: "brand-mark.png",
      mimeType: "image/png",
      blob: new NodeBlob(["image"], { type: "image/png" }) as unknown as Blob,
    };
    const { store } = memoryArtworkStore([artwork]);
    const state = await techPackHarness({ artworkStore: store, initialBrandProfile });
    let resolveAsset!: (asset: StoredArtworkAsset | null) => void;
    const pendingAsset = new Promise<StoredArtworkAsset | null>((resolve) => { resolveAsset = resolve; });
    const getSpy = vi.spyOn(store, "get").mockReturnValue(pendingAsset);
    const privateManager = state.manager as unknown as {
      updateBrandProfileAssetRows(missingIds: readonly string[]): void;
    };
    const updateRows = vi.spyOn(privateManager, "updateBrandProfileAssetRows");
    try {
      const { host, manager, workflow } = state;
      manager.refresh();
      await vi.waitFor(() => expect(getSpy).toHaveBeenCalledWith(assetId));
      expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent)
        .toContain("Checking artwork files on this device");

      host.querySelector<HTMLButtonElement>(`[data-brand-profile-action='remove-artwork'][data-asset-id="${assetId}"]`)!.click();
      expect(host.querySelector("[data-brand-profile-asset-row]")).toBeNull();
      expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent)
        .toBe("All artwork files are on this device.");
      expect("brandProfile" in workflow.snapshot.project
        && workflow.snapshot.project.brandProfile?.artworkAssetIds).toEqual([assetId]);

      resolveAsset(null);
      await pendingAsset;
      await Promise.resolve();
      await Promise.resolve();
      expect(updateRows).not.toHaveBeenCalled();
      expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent)
        .toBe("All artwork files are on this device.");
      expect(host.querySelector("[data-brand-profile-asset-row]")).toBeNull();
    } finally {
      resolveAsset(null);
      getSpy.mockRestore();
      await pendingAsset;
      state.close();
    }
  });

  it("renders T01 assignment labels from names, component refs, and placements with ID fallbacks", async () => {
    const colorId = "a5555555-5555-4555-8555-000000000005";
    const colorwayId = "80000000-0000-4000-8000-000000000001";
    const materialId = "80000000-0000-4000-8000-000000000002";
    const rowId = "80000000-0000-4000-8000-000000000003";
    const assignmentId = "80000000-0000-4000-8000-000000000004";
    const generatedIds = [colorwayId, materialId, rowId, assignmentId];
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: colorId, name: "Indigo", hex: "#112233" }],
      artworkAssetIds: [],
      rules: [],
    };
    const state = await techPackHarness({ initialBrandProfile, techPackIdFactory: () => generatedIds.shift()! });
    try {
      const { host } = state;
      clickT01Action(host, "add-colorway");
      clickT01Action(host, "add-fabric");
      host.querySelector<HTMLSelectElement>("[data-t01-new-bom-material]")!.value = materialId;
      clickT01Action(host, "add-bom-row");
      const colorway = host.querySelector<HTMLElement>(`[data-t01-colorway="${colorwayId}"]`)!;
      colorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-row]")!.value = rowId;
      colorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-material]")!.value = materialId;
      clickT01Action(host, "add-assignment");

      const assignmentSelector = "[data-brand-profile-assignment-selection]";
      const assignmentOption = () => host.querySelector<HTMLSelectElement>(assignmentSelector)
        ?.querySelector<HTMLOptionElement>(`option[value="${assignmentId}"]`)?.textContent;
      expect(assignmentOption()).toContain(`${colorwayId} · ${rowId} · ${materialId}`);

      editT01Field(host, `colorway.${colorwayId}.name`, "value", "Forest");
      editT01Field(host, `material.${materialId}.name`, "value", "Organic cotton");
      editT01Field(host, `bom.${rowId}.componentRef`, "value", "Main shell");
      const colorSelect = host.querySelector<HTMLSelectElement>("[data-brand-profile-color-selection]")!;
      colorSelect.value = colorId;
      colorSelect.dispatchEvent(new Event("change", { bubbles: true }));
      expect(assignmentOption()).toContain("Forest · Main shell · Organic cotton");

      editT01Field(host, `bom.${rowId}.componentRef`, "value", "");
      editT01Field(host, `bom.${rowId}.placement`, "value", "Left sleeve");
      const assignmentSelect = host.querySelector<HTMLSelectElement>(assignmentSelector)!;
      assignmentSelect.value = assignmentId;
      assignmentSelect.dispatchEvent(new Event("change", { bubbles: true }));
      expect(assignmentOption()).toContain("Forest · Left sleeve · Organic cotton");
    } finally {
      state.close();
    }
  }, 28_000);

  it("applies one selected palette color to the pending colorway field with truthful provenance, then saves the revision explicitly", async () => {
    const colorId = "a5555555-5555-4555-8555-000000000005";
    const colorwayId = "80000000-0000-4000-8000-000000000001";
    const materialId = "80000000-0000-4000-8000-000000000002";
    const rowId = "80000000-0000-4000-8000-000000000003";
    const assignmentId = "80000000-0000-4000-8000-000000000004";
    const generatedIds = [colorwayId, materialId, rowId, assignmentId];
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: colorId, name: "Indigo", hex: "#112233" }],
      artworkAssetIds: [],
      rules: [],
    };
    const state = await techPackHarness({ initialBrandProfile, techPackIdFactory: () => generatedIds.shift()! });
    try {
      const { host, manager, workflow } = state;
      const initialRevision = workflow.snapshot.activeStyle.techPack.revisionNumber;
      clickT01Action(host, "add-colorway");
      clickT01Action(host, "add-fabric");
      host.querySelector<HTMLSelectElement>("[data-t01-new-bom-material]")!.value = materialId;
      clickT01Action(host, "add-bom-row");
      const colorway = host.querySelector<HTMLElement>(`[data-t01-colorway="${colorwayId}"]`)!;
      colorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-row]")!.value = rowId;
      colorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-material]")!.value = materialId;
      clickT01Action(host, "add-assignment");
      expect(host.querySelector(`[data-t01-assignment="${assignmentId}"]`)).not.toBeNull();

      const colorSelect = host.querySelector<HTMLSelectElement>("[data-brand-profile-color-selection]")!;
      colorSelect.value = colorId;
      colorSelect.dispatchEvent(new Event("change", { bubbles: true }));
      const assignmentSelect = host.querySelector<HTMLSelectElement>("[data-brand-profile-assignment-selection]")!;
      assignmentSelect.value = assignmentId;
      assignmentSelect.dispatchEvent(new Event("change", { bubbles: true }));
      expect(host.querySelector("[data-brand-profile-conflict]")?.textContent).toContain("differs from assignment.");
      expect(host.querySelector<HTMLButtonElement>('[data-brand-profile-action="apply-color"]')?.disabled).toBe(false);

      const definitions = host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']");
      if (!definitions) throw new Error("The active recipe does not render its T02 definitions editor.");
      const pendingManager = manager as unknown as {
        render(): void;
        techPackDraft: TechPackRecord | null;
        techPackDefinitionsJsonDraft: string | null;
        techPackInputError: string;
      };
      const techPackBeforeInvalidApply = pendingManager.techPackDraft;
      const savedTechPackBeforeInvalidApply = workflow.snapshot.activeStyle.techPack;
      definitions.value = "{";
      definitions.dispatchEvent(new Event("input", { bubbles: true }));
      const applyColor = host.querySelector<HTMLButtonElement>('[data-brand-profile-action="apply-color"]')!;
      expect(applyColor.disabled).toBe(false);
      applyColor.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Measurement definition needs attention"), { timeout: 10_000 });
      expect(pendingManager.techPackDraft).toEqual(techPackBeforeInvalidApply);
      expect(workflow.snapshot.activeStyle.techPack).toEqual(savedTechPackBeforeInvalidApply);
      pendingManager.techPackDefinitionsJsonDraft = null;
      pendingManager.techPackInputError = "";
      pendingManager.render();

      const savedTechPack = workflow.snapshot.activeStyle.techPack;
      expect(savedTechPack.colorways.flatMap((entry) => entry.assignments).find((entry) => entry.id === assignmentId)?.color.value).toBeUndefined();
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="apply-color"]')!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Save the technical specification to keep it."), { timeout: 10_000 });
      const pending = (manager as unknown as { techPackDraft: TechPackRecord }).techPackDraft;
      const pendingField = pending.colorways.flatMap((entry) => entry.assignments).find((entry) => entry.id === assignmentId)!.color;
      expect(pendingField.value).toBe("#112233");
      expect(pendingField.provenance).toBe("USER_SELECTED");
      expect(pendingField.evidenceStatus).toBe("USER_CONFIRMED");
      expect(pendingField.validationStatus).toBe("VALID");
      expect(pendingField.sourceRef).toBe(`brand-profile-color:${colorId}`);
      expect(pendingField.method).toContain("design intent");
      expect(pendingField.method).toContain("not verified");
      expect(pendingField.capturedBy).toBe("Local user");
      expect(new Date(pendingField.capturedAt!).toISOString()).toBe(pendingField.capturedAt);
      const refreshedAssignment = host.querySelector<HTMLSelectElement>("[data-brand-profile-assignment-selection]")!;
      refreshedAssignment.dispatchEvent(new Event("change", { bubbles: true }));
      expect(host.querySelector("[data-brand-profile-conflict]")?.textContent).toContain("already matches");
      expect(host.querySelector<HTMLButtonElement>('[data-brand-profile-action="apply-color"]')?.disabled).toBe(true);
      expect(pendingField.inputRefs).toEqual([]);
      expect(pendingField.ruleId).toBeNull();
      expect(pendingField.ruleVersion).toBeNull();
      expect(pendingField.inheritedFrom).toBeNull();
      expect(pendingField.unresolvedReason).toBeNull();
      expect(pendingField.nextAction).toBeNull();
      expect(pendingField.evidenceRefs).toEqual([]);
      expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBe(initialRevision);
      expect(workflow.snapshot.activeStyle.techPack.colorways.flatMap((entry) => entry.assignments).find((entry) => entry.id === assignmentId)?.color.value).toBeUndefined();

      const privateManager = manager as unknown as {
        applyBrandProfileColor(): Promise<void>;
        brandProfileDraft: BrandProfileRecord;
        missingBrandProfileAssets(profile: BrandProfileRecord): Promise<string[]>;
        selectedBrandProfileAssignmentId: string;
        techPackDraft: TechPackRecord | null;
      };
      const savedProfileDraft = privateManager.brandProfileDraft;
      const pendingBeforeGuards = privateManager.techPackDraft;
      const savedTechPackBeforeGuards = workflow.snapshot.activeStyle.techPack;
      const projectRevisionBeforeGuards = workflow.snapshot.project.revision;
      privateManager.brandProfileDraft = {
        ...savedProfileDraft,
        colors: savedProfileDraft.colors.map((color) => ({ ...color, name: `${color.name} edit` })),
      };
      await privateManager.applyBrandProfileColor();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Save or discard your brand profile edits");
      expect(privateManager.techPackDraft).toEqual(pendingBeforeGuards);
      expect(workflow.snapshot.activeStyle.techPack).toEqual(savedTechPackBeforeGuards);
      expect(workflow.snapshot.project.revision).toBe(projectRevisionBeforeGuards);
      privateManager.brandProfileDraft = savedProfileDraft;

      const selectedAssignmentId = privateManager.selectedBrandProfileAssignmentId;
      privateManager.selectedBrandProfileAssignmentId = "80000000-0000-4000-8000-ffffffffffff";
      await privateManager.applyBrandProfileColor();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose a saved color and a colorway row first.");
      expect(privateManager.techPackDraft).toEqual(pendingBeforeGuards);
      expect(workflow.snapshot.activeStyle.techPack).toEqual(savedTechPackBeforeGuards);
      expect(workflow.snapshot.project.revision).toBe(projectRevisionBeforeGuards);
      privateManager.selectedBrandProfileAssignmentId = selectedAssignmentId;

      await privateManager.applyBrandProfileColor();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("already matches");
      const stableTechPackInput = host.querySelector<HTMLInputElement>(
        '[data-t01-input="true"][data-t01-field-id="cover.styleCode"]',
      );
      if (!stableTechPackInput) throw new Error("The current Tech Pack style-code input is not rendered.");
      stableTechPackInput.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector("[data-brand-profile-conflict]")?.textContent).toContain("already matches");
      expect(host.querySelector<HTMLButtonElement>('[data-brand-profile-action="apply-color"]')?.disabled).toBe(true);
      const originalMissingAssets = privateManager.missingBrandProfileAssets.bind(manager);
      privateManager.techPackDraft = {
        ...pending,
        colorways: pending.colorways.map((colorway) => ({
          ...colorway,
          assignments: colorway.assignments.map((item) => item.id === assignmentId
            ? { ...item, color: { ...item.color, value: null } }
            : item),
        })),
      };
      privateManager.missingBrandProfileAssets = async () => {
        privateManager.techPackDraft = pending;
        return [];
      };
      await privateManager.applyBrandProfileColor();
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("already matches");
      privateManager.missingBrandProfileAssets = originalMissingAssets;
      privateManager.techPackDraft = pending;

      const saveRevision = host.querySelector<HTMLButtonElement>('[data-project-action="save-tech-pack"]')!;
      expect(saveRevision.disabled).toBe(false);
      saveRevision.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBeGreaterThan(initialRevision), { timeout: 10_000 });
      const committedField = workflow.snapshot.activeStyle.techPack.colorways.flatMap((entry) => entry.assignments)
        .find((entry) => entry.id === assignmentId)!.color;
      expect(committedField.value).toBe("#112233");
      expect(committedField.sourceRef).toBe(`brand-profile-color:${colorId}`);
    } finally {
      state.close();
    }
  }, 60_000);

  it("rejects a palette apply when its saved Tech Pack assignment disappears during artwork verification", async () => {
    const colorId = "a5555555-5555-4555-8555-000000000005";
    const colorwayId = "80000000-0000-4000-8000-000000000001";
    const materialId = "80000000-0000-4000-8000-000000000002";
    const rowId = "80000000-0000-4000-8000-000000000003";
    const assignmentId = "80000000-0000-4000-8000-000000000004";
    const generatedIds = [colorwayId, materialId, rowId, assignmentId];
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: colorId, name: "Indigo", hex: "#112233" }],
      artworkAssetIds: [],
      rules: [],
    };
    const state = await techPackHarness({ initialBrandProfile, techPackIdFactory: () => generatedIds.shift()! });
    try {
      const { host, manager, workflow } = state;
      clickT01Action(host, "add-colorway");
      clickT01Action(host, "add-fabric");
      host.querySelector<HTMLSelectElement>("[data-t01-new-bom-material]")!.value = materialId;
      clickT01Action(host, "add-bom-row");
      const colorway = host.querySelector<HTMLElement>(`[data-t01-colorway="${colorwayId}"]`)!;
      colorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-row]")!.value = rowId;
      colorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-material]")!.value = materialId;
      clickT01Action(host, "add-assignment");
      const initialRevision = workflow.snapshot.activeStyle.techPack.revisionNumber;
      host.querySelector<HTMLButtonElement>('[data-project-action="save-tech-pack"]')!.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBeGreaterThan(initialRevision), { timeout: 10_000 });
      expect(workflow.snapshot.activeStyle.techPack.colorways.flatMap((entry) => entry.assignments)
        .some((entry) => entry.id === assignmentId)).toBe(true);

      const colorSelect = host.querySelector<HTMLSelectElement>("[data-brand-profile-color-selection]")!;
      colorSelect.value = colorId;
      colorSelect.dispatchEvent(new Event("change", { bubbles: true }));
      const assignmentSelect = host.querySelector<HTMLSelectElement>("[data-brand-profile-assignment-selection]")!;
      assignmentSelect.value = assignmentId;
      assignmentSelect.dispatchEvent(new Event("change", { bubbles: true }));
      const applyColor = host.querySelector<HTMLButtonElement>('[data-brand-profile-action="apply-color"]')!;
      await vi.waitFor(() => expect(applyColor.disabled).toBe(false));

      let releaseArtworkCheck!: (missingIds: string[]) => void;
      let artworkCheckStarted = false;
      const artworkCheck = new Promise<string[]>((resolve) => { releaseArtworkCheck = resolve; });
      const privateManager = manager as unknown as {
        missingBrandProfileAssets(profile: BrandProfileRecord): Promise<string[]>;
        techPackDraft: TechPackRecord | null;
      };
      const originalMissingAssets = privateManager.missingBrandProfileAssets.bind(manager);
      privateManager.missingBrandProfileAssets = async () => {
        artworkCheckStarted = true;
        return artworkCheck;
      };
      applyColor.click();
      await vi.waitFor(() => expect(artworkCheckStarted).toBe(true));

      const saved = workflow.snapshot.activeStyle.techPack;
      const withoutAssignment: TechPackRecord = {
        ...saved,
        colorways: saved.colorways.map((entry) => ({
          ...entry,
          assignments: entry.assignments.filter((item) => item.id !== assignmentId),
        })),
      };
      await workflow.saveActiveTechPack(withoutAssignment);
      releaseArtworkCheck([]);
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("That colorway row no longer exists."), { timeout: 10_000 });
      expect(privateManager.techPackDraft).toBeNull();
      expect(workflow.snapshot.activeStyle.techPack.colorways.flatMap((entry) => entry.assignments)
        .some((entry) => entry.id === assignmentId)).toBe(false);
      privateManager.missingBrandProfileAssets = originalMissingAssets;
    } finally {
      state.close();
    }
  }, 30_000);

  it("rejects a palette apply when referenced artwork disappears after its UI check", async () => {
    const colorId = "a5555555-5555-4555-8555-000000000005";
    const assetId = "local-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-png";
    const asset: StoredArtworkAsset = {
      assetId,
      name: "brand-mark.png",
      mimeType: "image/png",
      blob: new NodeBlob(["image"], { type: "image/png" }) as unknown as Blob,
    };
    const { store, assets } = memoryArtworkStore([asset]);
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: colorId, name: "Indigo", hex: "#112233" }],
      artworkAssetIds: [assetId],
      rules: [],
    };
    const ids = [
      "80000000-0000-4000-8000-000000000001",
      "80000000-0000-4000-8000-000000000002",
      "80000000-0000-4000-8000-000000000003",
      "80000000-0000-4000-8000-000000000004",
    ];
    const state = await techPackHarness({
      initialBrandProfile,
      artworkStore: store,
      techPackIdFactory: () => ids.shift()!,
    });
    try {
      const { host, manager, workflow } = state;
      const apply = await prepareSavedPaletteAssignment(state, colorId, "80000000-0000-4000-8000-000000000004");
      await vi.waitFor(() => expect(host.querySelector("[data-brand-profile-assets-status]")?.textContent)
        .toContain("All artwork files are on this device."));
      const savedTechPackBefore = workflow.snapshot.activeStyle.techPack;
      const projectRevisionBefore = workflow.snapshot.project.revision;
      const privateManager = manager as unknown as { techPackDraft: TechPackRecord | null };
      const draftBefore = privateManager.techPackDraft;

      assets.delete(assetId);
      apply.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Replace or remove the missing artwork before applying a color."), { timeout: 10_000 });

      expect(privateManager.techPackDraft).toEqual(draftBefore);
      expect(workflow.snapshot.activeStyle.techPack).toEqual(savedTechPackBefore);
      expect(workflow.snapshot.project.revision).toBe(projectRevisionBefore);
      expect(workflow.snapshot.activeStyle.techPack.colorways.flatMap((entry) => entry.assignments)
        .find((entry) => entry.id === "80000000-0000-4000-8000-000000000004")?.color.value).toBeNull();
    } finally {
      state.close();
    }
  }, 30_000);

  it("rejects a palette apply when the active style changes during artwork verification", async () => {
    const colorId = "a5555555-5555-4555-8555-000000000005";
    const assetId = "local-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-png";
    const asset: StoredArtworkAsset = {
      assetId,
      name: "brand-mark.png",
      mimeType: "image/png",
      blob: new NodeBlob(["image"], { type: "image/png" }) as unknown as Blob,
    };
    const { store } = memoryArtworkStore([asset]);
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: colorId, name: "Indigo", hex: "#112233" }],
      artworkAssetIds: [assetId],
      rules: [],
    };
    const ids = [
      "80000000-0000-4000-8000-000000000001",
      "80000000-0000-4000-8000-000000000002",
      "80000000-0000-4000-8000-000000000003",
      "80000000-0000-4000-8000-000000000004",
    ];
    const state = await techPackHarness({
      initialBrandProfile,
      artworkStore: store,
      techPackIdFactory: () => ids.shift()!,
    });
    let releaseArtworkCheck!: (stored: StoredArtworkAsset | null) => void;
    let restoreArtworkSpy: () => void = () => {};
    try {
      const { host, manager, workflow } = state;
      const originalStyleId = workflow.snapshot.activeStyle.id;
      const created = await workflow.createStyle("Other style", workflow.snapshot.activeStyle.design);
      const otherStyleId = created.activeStyle.id;
      await workflow.switchStyle(originalStyleId);
      manager.refresh();

      const apply = await prepareSavedPaletteAssignment(state, colorId, "80000000-0000-4000-8000-000000000004");
      editT01Field(host, "cover.styleCode", "value", "ORIGINAL-STYLE-PENDING");
      const privateManager = manager as unknown as { techPackDraft: TechPackRecord | null };
      const pendingDraft = privateManager.techPackDraft;
      expect(pendingDraft?.styleId).toBe(originalStyleId);
      await vi.waitFor(() => expect(apply.disabled).toBe(false));

      let artworkCheckStarted = false;
      const delayedArtworkCheck = new Promise<StoredArtworkAsset | null>((resolve) => { releaseArtworkCheck = resolve; });
      const getSpy = vi.spyOn(store, "get").mockImplementationOnce(() => {
        artworkCheckStarted = true;
        return delayedArtworkCheck;
      });
      restoreArtworkSpy = () => getSpy.mockRestore();
      apply.click();
      await vi.waitFor(() => expect(artworkCheckStarted).toBe(true));

      const otherStyleTechPackBefore = workflow.snapshot.styles.find((style) => style.id === otherStyleId)!.techPack;
      await workflow.switchStyle(otherStyleId);
      releaseArtworkCheck(asset);
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("The technical specification changed before the color could be applied."));

      expect(workflow.snapshot.activeStyle.id).toBe(otherStyleId);
      expect(workflow.snapshot.activeStyle.techPack).toEqual(otherStyleTechPackBefore);
      expect(privateManager.techPackDraft).toEqual(pendingDraft);
      expect(privateManager.techPackDraft?.colorways.flatMap((entry) => entry.assignments)
        .find((entry) => entry.id === "80000000-0000-4000-8000-000000000004")?.color.value).toBeNull();
    } finally {
      releaseArtworkCheck?.(asset);
      restoreArtworkSpy();
      state.close();
    }
  }, 30_000);

  it("renders the collection matrix and saved scenario comparison without mutating sources", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      const firstRevisionId = workflow.snapshot.activeStyle.revisionHeadId!;
      await workflow.saveActiveDesign({ ...workflow.snapshot.activeStyle.design, fabric: "#204060" });
      const currentRevisionId = workflow.snapshot.activeStyle.revisionHeadId!;
      const rows = [
        { id: "44000000-0000-4000-8000-000000000002", sizePlanId: "44000000-0000-4000-8000-000000000003", styleRevisionId: firstRevisionId, code: "TEE-OLD" },
        { id: "44000000-0000-4000-8000-000000000004", sizePlanId: "44000000-0000-4000-8000-000000000005", styleRevisionId: currentRevisionId, code: "TEE-CURRENT" },
      ];
      const collection = {
        schemaVersion: 1 as const,
        id: "44000000-0000-4000-8000-000000000001",
        projectId: workflow.snapshot.project.id,
        name: "Spring line",
        createdAt: TIME,
        updatedAt: TIME,
        revision: 1,
        skus: rows.map((row) => ({
          id: row.id,
          code: row.code,
          name: row.code,
          styleId: workflow.snapshot.activeStyle.id,
          styleRevisionId: row.styleRevisionId,
          sizePlan: { id: row.sizePlanId, name: "Core sizes", sizeIds: ["m"] },
          colorways: [],
          variants: [],
        })),
        sharedMaterialGroups: [],
      };
      await workflow.saveCollections([collection]);
      await workflow.saveScenarios([
        {
          schemaVersion: 1,
          id: "44000000-0000-4000-8000-000000000006",
          projectId: workflow.snapshot.project.id,
          collectionId: collection.id,
          name: "Spring baseline",
          revision: 1,
          createdAt: TIME,
          updatedAt: TIME,
          evaluationDate: "2026-10-24",
          currencyCode: "USD",
          units: [], prices: [], costs: [], moqs: [], capacityDelivery: [],
        },
        {
          schemaVersion: 1,
          id: "44000000-0000-4000-8000-000000000007",
          projectId: workflow.snapshot.project.id,
          collectionId: collection.id,
          name: "Summer comparison",
          revision: 1,
          createdAt: TIME,
          updatedAt: TIME,
          evaluationDate: "2026-10-24",
          currencyCode: "EUR",
          units: [], prices: [], costs: [], moqs: [], capacityDelivery: [],
        },
      ]);
      const savedProject = structuredClone(workflow.snapshot.project);
      const savedRevisions = structuredClone(workflow.snapshot.styleRevisions);
      host.querySelector<HTMLButtonElement>("[data-project-action='reload']")!.click();
      await vi.waitFor(() => expect(host.textContent).toContain("Collection and SKU matrix"));
      expect(host.textContent).toContain("Uses version r1; the style is now at r2.");
      expect(host.textContent).toContain("Uses the current version, r2.");
      expect(host.textContent).toContain("TEE-OLD · TEE-OLD");
      expect(host.textContent).toContain("Core sizes · m");
      expect(host.querySelector("[data-scenario-comparison='true']")).not.toBeNull();
      expect(host.querySelectorAll(".scenario-comparison thead th[scope='col']")).toHaveLength(3);
      expect(host.textContent).toContain("Spring baseline");
      expect(host.textContent).toContain("Summer comparison");
      expect(host.textContent).toContain("stale");
      expect(host.textContent).toContain("current");
      expect(host.querySelector("[data-collection-action='repin']")).toBeNull();
      expect(host.querySelector("[data-collection-action='edit']")).toBeNull();
      expect(workflow.snapshot.project).toEqual(savedProject);
      expect(workflow.snapshot.styleRevisions).toEqual(savedRevisions);
    } finally {
      state.close();
    }
  });

  it("edits collection drafts, advances metadata only on successful changed saves, and confirms reload discard", async () => {
    let allowDiscard = false;
    const confirm = vi.fn(() => allowDiscard);
    let packageTime = Date.parse(TIME);
    const packageNow = vi.fn(() => new Date(packageTime += 1_000).toISOString());
    const state = await techPackHarness({
      confirm,
      packageNow,
    });
    try {
      const { host, workflow } = state;
      expect(host.querySelector(".project-collection-editor")).not.toBeNull();
      const saveSpy = vi.spyOn(workflow, "saveCollections");

      clickCollectionAction(host, "add-collection");

      editCollectionField(host, '[data-ce-scope="collection"][data-ce-field="name"]', "Spring edit");
      host.querySelector<HTMLInputElement>('[data-ce-scope="collection"][data-ce-field="name"]')!
        .dispatchEvent(new Event("change", { bubbles: true }));
      expect(host.querySelector<HTMLInputElement>('[data-ce-scope="collection"][data-ce-field="name"]')?.value).toBe("Spring edit");
      expect(host.querySelector<HTMLButtonElement>('[data-collection-action="save"]')?.disabled).toBe(false);
      expect(workflow.snapshot.project.schemaVersion).not.toBe(4);

      clickCollectionAction(host, "save");
      await vi.waitFor(() => expect(workflow.snapshot.project.schemaVersion).toBe(4), { timeout: 10_000 });
      const firstProject = workflow.snapshot.project;
      if (firstProject.schemaVersion !== 4) throw new Error("Collection save did not upgrade to schema v4.");
      expect(firstProject.collections).toHaveLength(1);
      const firstSaved = firstProject.collections[0]!;
      expect(firstSaved).toMatchObject({ name: "Spring edit", revision: 1 });
      expect(host.querySelector<HTMLInputElement>('[data-ce-scope="collection"][data-ce-field="name"]')?.value).toBe("Spring edit");

      editCollectionField(host, '[data-ce-scope="collection"][data-ce-field="name"]', "Summer edit");
      clickCollectionAction(host, "save");
      await vi.waitFor(() => {
        const current = workflow.snapshot.project;
        return expect(current.schemaVersion === 4 && current.collections[0]?.revision).toBe(2);
      }, { timeout: 10_000 });
      const secondProject = workflow.snapshot.project;
      if (secondProject.schemaVersion !== 4) throw new Error("Changed collection save did not retain schema v4.");
      const secondSaved = secondProject.collections[0]!;
      expect(Date.parse(secondSaved.updatedAt)).toBeGreaterThan(Date.parse(firstSaved.updatedAt));
      expect(secondSaved.updatedAt).toBe(new Date(Date.parse(TIME) + 3_000).toISOString());
      expect(packageNow).toHaveBeenCalledTimes(3);

      editCollectionField(host, '[data-ce-scope="collection"][data-ce-field="name"]', "Discarded draft");
      clickCollectionAction(host, "discard");
      expect(host.querySelector<HTMLInputElement>('[data-ce-scope="collection"][data-ce-field="name"]')?.value).toBe("Summer edit");

      const savedBeforeConflict = structuredClone(workflow.snapshot.project);
      saveSpy.mockRejectedValueOnce(new Error("Simulated compare-and-swap conflict."));
      editCollectionField(host, '[data-ce-scope="collection"][data-ce-field="name"]', "Rejected draft");
      clickCollectionAction(host, "save");
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Simulated compare-and-swap conflict"));
      expect(workflow.snapshot.project).toEqual(savedBeforeConflict);
      expect(host.querySelector<HTMLInputElement>('[data-ce-scope="collection"][data-ce-field="name"]')?.value).toBe("Rejected draft");

      const externallyChanged = {
        ...secondSaved,
        name: "Saved outside the open draft",
        revision: secondSaved.revision + 1,
        updatedAt: new Date(Date.parse(secondSaved.updatedAt) + 1_000).toISOString(),
      };
      await workflow.saveCollections([externallyChanged]);
      const externallySavedProject = structuredClone(workflow.snapshot.project);
      const saveCallsBeforeStaleDraft = saveSpy.mock.calls.length;
      clickCollectionAction(host, "save");
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Saved collections changed after this draft opened"));
      expect(saveSpy).toHaveBeenCalledTimes(saveCallsBeforeStaleDraft);
      expect(workflow.snapshot.project).toEqual(externallySavedProject);
      expect(host.querySelector<HTMLInputElement>('[data-ce-scope="collection"][data-ce-field="name"]')?.value).toBe("Rejected draft");

      const reloadSpy = vi.spyOn(workflow, "reload");
      confirm.mockClear();
      host.querySelector<HTMLButtonElement>("[data-project-action='reload']")!.click();
      // Only the Collections draft is unsaved, so the one prompt names just that area.
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/^Reload this project\?\n\nUnsaved changes to discard: Collections\. Cancel keeps your drafts open\./));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(reloadSpy).not.toHaveBeenCalled();
      expect(host.querySelector<HTMLInputElement>('[data-ce-scope="collection"][data-ce-field="name"]')?.value).toBe("Rejected draft");

      allowDiscard = true;
      host.querySelector<HTMLButtonElement>("[data-project-action='reload']")!.click();
      await vi.waitFor(() => expect(host.querySelector<HTMLInputElement>('[data-ce-scope="collection"][data-ce-field="name"]')?.value)
        .toBe("Saved outside the open draft"));
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(reloadSpy).toHaveBeenCalledOnce();
      expect(workflow.snapshot.project).toEqual(externallySavedProject);
      saveSpy.mockRestore();
    } finally {
      state.close();
    }
  }, 23_000);

  it("saves collection drafts with the default timestamp", async () => {
    const beforeSave = Date.now();
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      clickCollectionAction(host, "add-collection");
      editCollectionField(host, '[data-ce-scope="collection"][data-ce-field="name"]', "Default clock collection");
      clickCollectionAction(host, "save");

      await vi.waitFor(() => expect(workflow.snapshot.project.schemaVersion).toBe(4), { timeout: 10_000 });
      const project = workflow.snapshot.project;
      if (project.schemaVersion !== 4) throw new Error("Collection save did not upgrade to schema v4.");
      const updatedAt = project.collections[0]!.updatedAt;
      expect(new Date(updatedAt).toISOString()).toBe(updatedAt);
      expect(Date.parse(updatedAt)).toBeGreaterThanOrEqual(beforeSave);
      expect(Date.parse(updatedAt)).toBeLessThanOrEqual(Date.now());
    } finally {
      state.close();
    }
  });

  it("removes nested colorway and variant drafts through their rendered actions without changing saved data", async () => {
    const confirm = vi.fn(() => false);
    const state = await techPackHarness({ confirm });
    try {
      const { host, workflow } = state;
      const savedProject = structuredClone(workflow.snapshot.project);
      clickCollectionAction(host, "add-collection");
      const collectionId = host.querySelector<HTMLButtonElement>("[data-collection-action='delete-collection']")?.dataset.ceCollectionId;
      if (!collectionId) throw new Error("Added collection does not expose its ID.");

      clickCollectionAction(host, "add-sku", `[data-ce-collection-id="${collectionId}"]`);
      const skuId = host.querySelector<HTMLButtonElement>(`[data-collection-action='delete-sku'][data-ce-collection-id="${collectionId}"]`)?.dataset.ceSkuId;
      if (!skuId) throw new Error("Added SKU does not expose its ID.");
      const skuSelector = `[data-ce-collection-id="${collectionId}"][data-ce-sku-id="${skuId}"]`;
      clickCollectionAction(host, "delete-sku", `[data-ce-sku-id="${skuId}"]`);
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining(`“${skuId.slice(0, 8)}”`));
      expect(host.querySelector(`[data-collection-action='delete-sku'][data-ce-sku-id="${skuId}"]`)).not.toBeNull();
      editCollectionField(host, `[data-ce-scope="sku"][data-ce-field="name"][data-ce-sku-id="${skuId}"]`, "Sample SKU");
      clickCollectionAction(host, "delete-sku", `[data-ce-sku-id="${skuId}"]`);
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("“Sample SKU”"));
      expect(host.querySelector(`[data-collection-action='delete-sku'][data-ce-sku-id="${skuId}"]`)).not.toBeNull();

      clickCollectionAction(host, "add-colorway", skuSelector);
      const colorwayId = host.querySelector<HTMLButtonElement>(`[data-collection-action='delete-colorway']${skuSelector}`)?.dataset.ceRecordId;
      if (!colorwayId) throw new Error("Added colorway does not expose its ID.");

      clickCollectionAction(host, "add-variant", skuSelector);
      const variantId = host.querySelector<HTMLButtonElement>(`[data-collection-action='delete-variant']${skuSelector}`)?.dataset.ceRecordId;
      if (!variantId) throw new Error("Added variant does not expose its ID.");

      clickCollectionAction(host, "delete-variant", `[data-ce-record-id="${variantId}"]`);
      expect(host.querySelector(`[data-collection-action='delete-variant'][data-ce-record-id="${variantId}"]`)).toBeNull();
      expect(host.querySelector(`[data-collection-action='delete-colorway'][data-ce-record-id="${colorwayId}"]`)).not.toBeNull();

      clickCollectionAction(host, "delete-colorway", `[data-ce-record-id="${colorwayId}"]`);
      expect(host.querySelector(`[data-collection-action='delete-colorway'][data-ce-record-id="${colorwayId}"]`)).toBeNull();
      expect(host.querySelector(`[data-collection-action='delete-sku'][data-ce-sku-id="${skuId}"]`)).not.toBeNull();
      expect(workflow.snapshot.project).toEqual(savedProject);
    } finally {
      state.close();
    }
  }, 12_000);

  it("edits, saves, reloads, and repairs a two-variant scenario while guarding dirty project navigation", async () => {
    let allowDiscard = false;
    const confirm = vi.fn(() => allowDiscard);
    let idSerial = 200;
    const idFactory = () => `77000000-0000-4000-8000-${String(idSerial++).padStart(12, "0")}`;
    const state = await techPackHarness({ confirm, techPackIdFactory: idFactory });
    try {
      const { host, workflow } = state;
      clickT01Action(host, "add-colorway");
      const sourceColorwayId = host.querySelector<HTMLElement>("[data-t01-colorway]")!.dataset.t01Colorway!;
      const oldRevisionId = workflow.snapshot.activeStyle.revisionHeadId;
      await awaitSpecificationSave(state, () => host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!.click());
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(oldRevisionId));
      const collectionId = idFactory();
      const skuId = idFactory();
      const sizePlanId = idFactory();
      const localColorwayId = idFactory();
      const firstVariantId = idFactory();
      const secondVariantId = idFactory();
      const collection = {
        schemaVersion: 1 as const,
        id: collectionId,
        projectId: workflow.snapshot.project.id,
        name: "Two-size tee",
        createdAt: TIME,
        updatedAt: TIME,
        revision: 1,
        skus: [{
          id: skuId,
          code: "TEE-CORE",
          name: "Core tee",
          styleId: workflow.snapshot.activeStyle.id,
          styleRevisionId: workflow.snapshot.activeStyle.revisionHeadId!,
          sizePlan: { id: sizePlanId, name: "Core sizes", sizeIds: ["M", "L"] },
          colorways: [{ id: localColorwayId, name: "Ink", sourceColorwayId }],
          variants: [
            { id: firstVariantId, skuCode: "TEE-M-INK", sizeId: "M", colorwayId: localColorwayId },
            { id: secondVariantId, skuCode: "TEE-L-INK", sizeId: "L", colorwayId: localColorwayId },
          ],
        }],
        sharedMaterialGroups: [],
      };
      await workflow.saveCollections([collection]);
      state.manager.refresh();
      expect(host.textContent).toContain("Scenario planner");
      expect(host.querySelectorAll("[data-scenario-action='create']")).toHaveLength(1);
      host.querySelector<HTMLButtonElement>("[data-scenario-action='create']")!.click();
      expect(host.querySelectorAll('[data-se-row-kind="units"][data-se-field="units"]')).toHaveLength(2);
      expect(host.querySelectorAll('[data-se-row-kind="prices"][data-se-field="amount"]')).toHaveLength(2);
      expect(host.querySelectorAll('[data-se-row-kind="costs"][data-se-field="amount"]')).toHaveLength(2);

      const draftScenarioId = host.querySelector<HTMLInputElement>('[data-se-row-kind="units"][data-se-field="units"]')?.dataset.seScenario;
      if (!draftScenarioId) throw new Error("Created scenario draft does not expose its ID.");
      editScenarioField(host, `[data-se-scenario="${draftScenarioId}"][data-se-field="name"]`, "Live draft comparison");
      host.querySelector<HTMLInputElement>(`[data-se-scenario="${draftScenarioId}"][data-se-field="name"]`)!
        .dispatchEvent(new Event("change", { bubbles: true }));
      expect(host.querySelector<HTMLInputElement>(`[data-se-scenario="${draftScenarioId}"][data-se-field="name"]`)?.value)
        .toBe("Live draft comparison");
      expect(host.querySelector(".scenario-comparison")?.textContent).toContain("Live draft comparison");

      editScenarioField(host, '[data-se-row-kind="units"][data-se-field="units"]', "not-an-integer");
      expect(host.textContent).toContain("PLANNED_UNITS_INVALID");
      expect(host.querySelector<HTMLElement>("[data-scenario-result]")?.textContent).toContain("Calculation state: blocked");
      expect(host.querySelector(".scenario-comparison")?.textContent).toContain("PLANNED_UNITS_INVALID");

      // Arrow keys on a closed native select fire input and change once per step; each step keeps keyboard focus.
      host.querySelector<HTMLElement>("[data-project-task='planning']")!.click();
      const sourceTypeSelector = `[data-se-scenario="${draftScenarioId}"][data-se-row-kind="units"][data-se-nested="provenance"][data-se-field="kind"]`;
      const firstSourceType = host.querySelector<HTMLSelectElement>(sourceTypeSelector)!;
      const sourceRowId = firstSourceType.dataset.seRowId!;
      const originalSourceType = firstSourceType.value;
      let sourceType = firstSourceType;
      sourceType.focus();
      for (const value of ["user-input", "estimate"]) {
        sourceType.value = value;
        sourceType.dispatchEvent(new Event("input", { bubbles: true }));
        sourceType.dispatchEvent(new Event("change", { bubbles: true }));
        const replacement = host.querySelector<HTMLSelectElement>(`${sourceTypeSelector}[data-se-row-id="${sourceRowId}"]`)!;
        expect(replacement).not.toBe(sourceType);
        expect(document.activeElement).toBe(replacement);
        expect(replacement.value).toBe(value);
        sourceType = replacement;
      }
      expect(host.querySelector<HTMLElement>("[data-project-task-panel='planning']")!.hidden).toBe(false);
      expect(host.querySelector<HTMLInputElement>('[data-se-row-kind="units"][data-se-field="units"]')!.value).toBe("not-an-integer");
      expect(host.querySelector<HTMLElement>("[data-scenario-result]")?.textContent).toContain("Calculation state: blocked");
      expect(host.textContent).toContain("PLANNED_UNITS_INVALID");
      sourceType.blur();
      sourceType.value = originalSourceType;
      sourceType.dispatchEvent(new Event("change", { bubbles: true }));
      expect(document.activeElement).toBe(document.body);
      expect(host.querySelector<HTMLSelectElement>(`${sourceTypeSelector}[data-se-row-id="${sourceRowId}"]`)!.value).toBe(originalSourceType);

      host.querySelector<HTMLButtonElement>("[data-scenario-action='save']")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.project.schemaVersion).toBe(5));
      await vi.waitFor(() => expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent).toContain("Saved scenario drafts"));
      if (workflow.snapshot.project.schemaVersion !== 5) throw new Error("Scenario save did not create schema v5.");
      const scenarioId = workflow.snapshot.project.scenarios[0]!.id;
      expect(workflow.snapshot.project.scenarios[0]!.units[0]!.units).toBe("not-an-integer");

      const reload = vi.spyOn(workflow, "reload");
      host.querySelector<HTMLButtonElement>("[data-project-action='reload']")!.click();
      await vi.waitFor(() => expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent).toContain("Reloaded"));
      await vi.waitFor(() => expect(host.querySelector<HTMLInputElement>(
        `[data-se-scenario="${scenarioId}"][data-se-row-kind="units"][data-se-field="units"]`,
      )?.value).toBe("not-an-integer"));
      expect(reload).toHaveBeenCalledOnce();

      editScenarioField(host, `[data-se-scenario="${scenarioId}"][data-se-field="evaluationDate"]`, "2026-09-24");
      editScenarioField(host, `[data-se-scenario="${scenarioId}"][data-se-field="currencyCode"]`, "USD");
      const unitRows = [...host.querySelectorAll<HTMLInputElement>(`[data-se-scenario="${scenarioId}"][data-se-row-kind="units"][data-se-field="units"]`)];
      unitRows.forEach((control, index) => {
        control.value = index === 0 ? "10" : "5";
        control.dispatchEvent(new Event("input", { bubbles: true }));
      });
      for (const kind of ["prices", "costs"] as const) {
        const amounts = [...host.querySelectorAll<HTMLInputElement>(`[data-se-scenario="${scenarioId}"][data-se-row-kind="${kind}"][data-se-field="amount"]`)];
        amounts.forEach((control) => {
          control.value = kind === "prices" ? "12.50" : "4.00";
          control.dispatchEvent(new Event("input", { bubbles: true }));
        });
        for (const control of host.querySelectorAll<HTMLInputElement>(`[data-se-scenario="${scenarioId}"][data-se-row-kind="${kind}"][data-se-field="currencyCode"]`)) {
          control.value = "USD";
          control.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
      for (const rowKind of ["units", "prices", "costs"] as const) {
        const rowIds = new Set([...host.querySelectorAll<HTMLInputElement>(`[data-se-scenario="${scenarioId}"][data-se-row-kind="${rowKind}"][data-se-nested="provenance"][data-se-field="kind"]`)]
          .map((control) => control.dataset.seRowId!));
        for (const rowId of rowIds) {
          for (const [field, value] of [["kind", "user-input"], ["sourceLabel", "Plan"], ["asOf", "2026-09-01"], ["validThrough", "2026-10-01"]]) {
            editScenarioField(host, `[data-se-scenario="${scenarioId}"][data-se-row-kind="${rowKind}"][data-se-row-id="${rowId}"][data-se-nested="provenance"][data-se-field="${field}"]`, value);
          }
        }
      }
      expect(host.querySelector<HTMLElement>(`[data-scenario-result="${scenarioId}"]`)?.textContent).toContain("Calculation state: partial");
      expect(host.querySelector<HTMLElement>(`[data-scenario-result="${scenarioId}"]`)?.textContent).toContain("Total margin");
      host.querySelector<HTMLButtonElement>("[data-scenario-action='save']")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.project.schemaVersion === 5
        && workflow.snapshot.project.scenarios[0]?.units[0]?.units).toBe("10"));
      await vi.waitFor(() => expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent).toContain("Saved scenario drafts"));

      editScenarioField(host, `[data-se-scenario="${scenarioId}"][data-se-row-kind="units"][data-se-field="units"]`, "98");
      host.querySelector<HTMLButtonElement>("[data-scenario-action='discard']")!.click();
      expect(host.querySelector<HTMLInputElement>(`[data-se-scenario="${scenarioId}"][data-se-row-kind="units"][data-se-field="units"]`)?.value).toBe("10");

      editScenarioField(host, `[data-se-scenario="${scenarioId}"][data-se-row-kind="units"][data-se-field="units"]`, "99");
      reload.mockClear();
      const beforeCancelledReload = reload;
      confirm.mockClear();
      host.querySelector<HTMLButtonElement>("[data-project-action='reload']")!.click();
      // Only the scenario draft is unsaved, so the one prompt names just that area and Cancel changes nothing.
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/^Reload this project\?\n\nUnsaved changes to discard: Scenarios\. Cancel keeps your drafts open\./));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(beforeCancelledReload).not.toHaveBeenCalled();
      expect(host.querySelector<HTMLInputElement>(`[data-se-scenario="${scenarioId}"][data-se-row-kind="units"][data-se-field="units"]`)?.value).toBe("99");
      allowDiscard = true;
      host.querySelector<HTMLButtonElement>("[data-project-action='reload']")!.click();
      await vi.waitFor(() => expect(beforeCancelledReload).toHaveBeenCalledOnce());
      expect(confirm).toHaveBeenCalledTimes(2);
      await vi.waitFor(() => expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent).toContain("Reloaded"));
      await vi.waitFor(() => expect(host.querySelector<HTMLInputElement>(`[data-se-scenario="${scenarioId}"][data-se-row-kind="units"][data-se-field="units"]`)?.value).toBe("10"));

      allowDiscard = false;
      editScenarioField(host, `[data-se-scenario="${scenarioId}"][data-se-row-kind="units"][data-se-field="units"]`, "77");
      const projectSelect = host.querySelector<HTMLSelectElement>("#project-select")!;
      const otherProject = document.createElement("option");
      otherProject.value = "88000000-0000-4000-8000-000000000001";
      otherProject.textContent = "Other local project";
      projectSelect.add(otherProject);
      projectSelect.value = otherProject.value;
      const switchProject = vi.spyOn(workflow, "switchProject").mockResolvedValue(workflow.snapshot);
      confirm.mockClear();
      host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/^Open this local project\?\n\nUnsaved changes to discard: Scenarios\. Cancel keeps your drafts open\./));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(switchProject).not.toHaveBeenCalled();
      expect(host.querySelector<HTMLInputElement>(`[data-se-scenario="${scenarioId}"][data-se-row-kind="units"][data-se-field="units"]`)?.value).toBe("77");
      allowDiscard = true;
      host.querySelector<HTMLButtonElement>("[data-project-action='switch-project']:not([data-project-id])")!.click();
      await vi.waitFor(() => expect(switchProject).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent).toContain("Opened"));
      expect(host.querySelector<HTMLInputElement>(`[data-se-scenario="${scenarioId}"][data-se-row-kind="units"][data-se-field="units"]`)?.value).toBe("10");
      switchProject.mockRestore();
      reload.mockRestore();
      beforeCancelledReload.mockRestore();
    } finally {
      state.close();
    }
  }, 83_000);

  it("blocks creating a scenario while its collection edits are unsaved", async () => {
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId });
    try {
      const { host, workflow } = state;
      await saveScenarioFixtureCollection(state);
      const createButton = host.querySelector<HTMLButtonElement>("[data-scenario-action='create']")!;
      expect(createButton.disabled).toBe(false);

      editCollectionField(host, '[data-ce-scope="collection"][data-ce-field="name"]', "Unsaved scenario source edit");
      expect(createButton.disabled).toBe(false);
      createButton.click();

      expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toContain("Save collection edits before creating a scenario so its blank rows match the saved variants.");
      expect(host.querySelectorAll('[data-se-row-kind="units"][data-se-field="units"]')).toHaveLength(0);
      expect(projectScenarios(workflow.snapshot.project)).toHaveLength(0);
      expect(host.querySelector<HTMLInputElement>('[data-ce-scope="collection"][data-ce-field="name"]')?.value)
        .toBe("Unsaved scenario source edit");
    } finally {
      state.close();
    }
  }, 47_000);

  it("saves a changed scenario collection from its select input using the configured creation clock", async () => {
    const packageNow = vi.fn(() => TIME);
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId, packageNow });
    try {
      const { host, workflow } = state;
      const firstCollection = await saveScenarioFixtureCollection(state);
      const secondCollection = {
        ...(await saveScenarioFixtureCollection(state)),
        name: "Second scenario fixture collection",
      };
      await workflow.saveCollections([firstCollection, secondCollection]);
      state.manager.refresh();

      const createCollection = host.querySelector<HTMLSelectElement>("#scenario-create-collection")!;
      createCollection.value = firstCollection.id;
      host.querySelector<HTMLButtonElement>("[data-scenario-action='create']")!.click();

      const scenarioCollection = host.querySelector<HTMLSelectElement>('[data-se-field="collectionId"]')!;
      scenarioCollection.value = secondCollection.id;
      scenarioCollection.dispatchEvent(new Event("input", { bubbles: true }));
      expect(scenarioCollection.value).toBe(secondCollection.id);
      expect(projectScenarios(workflow.snapshot.project)).toEqual([]);

      const saveScenarios = vi.spyOn(workflow, "saveScenarios");
      const saveButton = host.querySelector<HTMLButtonElement>("[data-scenario-action='save']")!;
      expect(saveButton.disabled).toBe(false);
      saveButton.click();
      await vi.waitFor(() => expect(saveScenarios).toHaveBeenCalledOnce());

      const [drafts] = saveScenarios.mock.calls[0]!;
      expect(drafts).toHaveLength(1);
      expect(drafts[0]).toMatchObject({
        collectionId: secondCollection.id,
        createdAt: TIME,
        updatedAt: TIME,
      });
      expect(packageNow).toHaveBeenCalledOnce();

      await vi.waitFor(() => expect(projectScenarios(workflow.snapshot.project)).toHaveLength(1));
      expect(projectScenarios(workflow.snapshot.project)[0]).toMatchObject({
        collectionId: secondCollection.id,
        createdAt: TIME,
        updatedAt: TIME,
      });
    } finally {
      state.close();
    }
  }, 30_000);

  it("rejects a stale scenario-create action after its saved collection disappears", async () => {
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state);
      const collectionSelect = host.querySelector<HTMLSelectElement>("#scenario-create-collection")!;
      collectionSelect.value = collection.id;
      const staleButton = host.querySelector<HTMLButtonElement>("[data-scenario-action='create']")!;
      expect(staleButton.disabled).toBe(false);

      await workflow.saveCollections([]);
      expect(staleButton.isConnected).toBe(true);
      staleButton.click();

      expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toContain("Choose a saved collection before creating a scenario.");
      expect(host.querySelectorAll('[data-se-row-kind="units"][data-se-field="units"]')).toHaveLength(0);
      expect(projectScenarios(workflow.snapshot.project)).toHaveLength(0);
    } finally {
      state.close();
    }
  }, 11_000);

  it("shows the row-limit recovery guidance when a saved collection is too large for a blank scenario", async () => {
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state, 167);
      const collectionSelect = host.querySelector<HTMLSelectElement>("#scenario-create-collection")!;
      collectionSelect.value = collection.id;
      const createButton = host.querySelector<HTMLButtonElement>("[data-scenario-action='create']")!;
      expect(createButton.disabled).toBe(false);

      createButton.click();

      expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toContain("Creating this scenario needs 501 input rows, above the 500-row scenario limit. Reduce or split the collection.");
      expect(host.querySelectorAll('[data-se-row-kind="units"][data-se-field="units"]')).toHaveLength(0);
      expect(projectScenarios(workflow.snapshot.project)).toHaveLength(0);
    } finally {
      state.close();
    }
  }, 16_000);

  it("shows the project-limit guidance when 100 saved scenarios already exist", async () => {
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state);
      const scenarios = Array.from({ length: 100 }, (_, index) => {
        const created = createBlankScenarioRecord({
          id: scenarioFixtureId(),
          projectId: workflow.snapshot.project.id,
          collection,
          name: `Scenario ${index + 1}`,
          now: TIME,
          uuid: scenarioFixtureId,
        });
        if (!created.ok) throw new Error(created.error);
        return { ...created.value, units: [], prices: [], costs: [] };
      });
      await workflow.saveScenarios(scenarios);
      state.manager.refresh();
      const createButton = host.querySelector<HTMLButtonElement>("[data-scenario-action='create']")!;
      expect(createButton.disabled).toBe(false);

      createButton.click();

      expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toContain("Creating this scenario would exceed the 100-scenario project limit.");
      expect(host.querySelectorAll("[data-scenario-card]")).toHaveLength(100);
      expect(projectScenarios(workflow.snapshot.project)).toHaveLength(100);
    } finally {
      state.close();
    }
  }, 38_000);

  it("adds missing collection variants to the scenario draft without changing saved inputs", async () => {
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state);
      const seeded = createBlankScenarioRecord({
        id: scenarioFixtureId(),
        projectId: workflow.snapshot.project.id,
        collection,
        name: "Partial variant plan",
        now: TIME,
        uuid: scenarioFixtureId,
      });
      if (!seeded.ok) throw new Error(seeded.error);
      const scenario: ScenarioRecord = {
        ...seeded.value,
        units: [{ ...seeded.value.units[0]!, units: "48" }],
        prices: [{ ...seeded.value.prices[0]!, amount: "22.50" }],
        costs: [{ ...seeded.value.costs[0]!, amount: "9.25" }],
      };
      const secondSeeded = createBlankScenarioRecord({
        id: scenarioFixtureId(),
        projectId: workflow.snapshot.project.id,
        collection,
        name: "Independent variant plan",
        now: TIME,
        uuid: scenarioFixtureId,
      });
      if (!secondSeeded.ok) throw new Error(secondSeeded.error);
      const secondScenario = secondSeeded.value;
      await workflow.saveScenarios([scenario, secondScenario]);
      state.manager.refresh();
      const savedBefore = structuredClone(projectScenarios(workflow.snapshot.project));
      const selector = `[data-scenario-action="add-missing"][data-se-scenario="${scenario.id}"]`;

      const rowValues = (scenarioId: string, kind: "units" | "prices" | "costs", field: "units" | "amount"): string[] =>
        [...host.querySelectorAll<HTMLInputElement>(`[data-se-scenario="${scenarioId}"][data-se-row-kind="${kind}"][data-se-field="${field}"]`)]
          .map((control) => control.value);
      const variantValues = (kind: "units" | "prices" | "costs"): string[] =>
        [...host.querySelectorAll<HTMLSelectElement>(`[data-se-scenario="${scenario.id}"][data-se-row-kind="${kind}"][data-se-field="variantId"]`)]
          .map((control) => control.value);
      const variantIds = collection.skus[0]!.variants.map((variant) => variant.id);
      const secondScenarioRows = {
        units: rowValues(secondScenario.id, "units", "units"),
        prices: rowValues(secondScenario.id, "prices", "amount"),
        costs: rowValues(secondScenario.id, "costs", "amount"),
      };

      host.querySelector<HTMLButtonElement>(selector)!.click();

      expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toContain("Added 3 blank rows for new collection variants.");
      expect(rowValues(scenario.id, "units", "units")).toEqual(["48", ""]);
      expect(rowValues(scenario.id, "prices", "amount")).toEqual(["22.50", ""]);
      expect(rowValues(scenario.id, "costs", "amount")).toEqual(["9.25", ""]);
      expect(rowValues(secondScenario.id, "units", "units")).toEqual(secondScenarioRows.units);
      expect(rowValues(secondScenario.id, "prices", "amount")).toEqual(secondScenarioRows.prices);
      expect(rowValues(secondScenario.id, "costs", "amount")).toEqual(secondScenarioRows.costs);
      for (const kind of ["units", "prices", "costs"] as const) expect(variantValues(kind)).toEqual(variantIds);
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBefore);
      expect(host.querySelector<HTMLButtonElement>("[data-scenario-action='save']")?.disabled).toBe(false);

      host.querySelector<HTMLButtonElement>(selector)!.click();

      expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toContain("Every saved collection variant already has a scenario row.");
      expect(rowValues(scenario.id, "units", "units")).toEqual(["48", ""]);
      expect(rowValues(secondScenario.id, "units", "units")).toEqual(secondScenarioRows.units);
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBefore);
    } finally {
      state.close();
    }
  }, 21_000);

  it("removes scenario MOQ and capacity/delivery draft rows through rendered actions without saving until Save", async () => {
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state);
      const seeded = createBlankScenarioRecord({
        id: scenarioFixtureId(),
        projectId: workflow.snapshot.project.id,
        collection,
        name: "Constraint removal plan",
        now: TIME,
        uuid: scenarioFixtureId,
      });
      if (!seeded.ok) throw new Error(seeded.error);
      await workflow.saveScenarios([seeded.value]);
      state.manager.refresh();

      host.querySelector<HTMLButtonElement>(`[data-scenario-action="add-moq"][data-se-scenario="${seeded.value.id}"]`)!.click();
      host.querySelector<HTMLButtonElement>(`[data-scenario-action="add-capacity-delivery"][data-se-scenario="${seeded.value.id}"]`)!.click();
      host.querySelector<HTMLButtonElement>("[data-scenario-action='save']")!.click();
      await vi.waitFor(() => {
        const saved = projectScenarios(workflow.snapshot.project).find((item) => item.id === seeded.value.id);
        expect(saved?.moqs).toHaveLength(1);
        expect(saved?.capacityDelivery).toHaveLength(1);
      });

      const savedBaseline = structuredClone(projectScenarios(workflow.snapshot.project));
      const moqSelector = `[data-scenario-action="delete-row"][data-se-scenario="${seeded.value.id}"][data-se-row-kind="moqs"]`;
      const capacitySelector = `[data-scenario-action="delete-row"][data-se-scenario="${seeded.value.id}"][data-se-row-kind="capacityDelivery"]`;
      const moqButton = host.querySelector<HTMLButtonElement>(moqSelector)!;
      const moqId = moqButton.dataset.seRowId!;

      delete moqButton.dataset.seRowId;
      moqButton.click();
      moqButton.dataset.seRowId = moqId;
      expect(host.querySelector<HTMLButtonElement>(moqSelector)).toBe(moqButton);
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBaseline);

      moqButton.dataset.seRowKind = "unsupported";
      moqButton.click();
      moqButton.dataset.seRowKind = "moqs";
      expect(host.querySelector<HTMLButtonElement>(moqSelector)).toBe(moqButton);
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBaseline);

      moqButton.click();
      expect(host.querySelector<HTMLButtonElement>(moqSelector)).toBeNull();
      expect(host.querySelector<HTMLButtonElement>(capacitySelector)).not.toBeNull();
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBaseline);

      host.querySelector<HTMLButtonElement>(capacitySelector)!.click();
      expect(host.querySelector<HTMLButtonElement>(moqSelector)).toBeNull();
      expect(host.querySelector<HTMLButtonElement>(capacitySelector)).toBeNull();
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBaseline);

      host.querySelector<HTMLButtonElement>("[data-scenario-action='save']")!.click();
      await vi.waitFor(() => {
        const saved = projectScenarios(workflow.snapshot.project).find((item) => item.id === seeded.value.id);
        expect(saved?.moqs).toHaveLength(0);
        expect(saved?.capacityDelivery).toHaveLength(0);
      });
    } finally {
      state.close();
    }
  }, 32_000);

  it("keeps scenario deletion in the draft until confirmation and explicit save", async () => {
    let allowDelete = false;
    const confirm = vi.fn(() => allowDelete);
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId, confirm });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state);
      const namedScenario = createBlankScenarioRecord({
        id: scenarioFixtureId(),
        projectId: workflow.snapshot.project.id,
        collection,
        name: "Review plan",
        now: TIME,
        uuid: scenarioFixtureId,
      });
      const unnamedScenario = createBlankScenarioRecord({
        id: scenarioFixtureId(),
        projectId: workflow.snapshot.project.id,
        collection,
        name: "",
        now: TIME,
        uuid: scenarioFixtureId,
      });
      if (!namedScenario.ok || !unnamedScenario.ok) throw new Error("Scenario delete fixtures could not be created.");
      await workflow.saveScenarios([namedScenario.value, unnamedScenario.value]);
      state.manager.refresh();
      const savedBaseline = structuredClone(projectScenarios(workflow.snapshot.project));

      host.querySelector<HTMLButtonElement>("[data-scenario-action='delete'][data-se-scenario='" + namedScenario.value.id + "']")!.click();
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Delete scenario “Review plan”"));
      expect(host.querySelector("[data-scenario-card='" + namedScenario.value.id + "']")).not.toBeNull();
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBaseline);

      allowDelete = true;
      host.querySelector<HTMLButtonElement>("[data-scenario-action='delete'][data-se-scenario='" + unnamedScenario.value.id + "']")!.click();
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Delete scenario “Untitled scenario”"));
      expect(host.querySelector("[data-scenario-card='" + unnamedScenario.value.id + "']")).toBeNull();
      expect(host.querySelector("[data-scenario-card='" + namedScenario.value.id + "']")).not.toBeNull();
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBaseline);
      expect(host.querySelector<HTMLButtonElement>("[data-scenario-action='save']")?.disabled).toBe(false);

      host.querySelector<HTMLButtonElement>("[data-scenario-action='save']")!.click();
      await vi.waitFor(() => {
        expect(projectScenarios(workflow.snapshot.project).map((item) => item.id)).toEqual([namedScenario.value.id]);
      });
    } finally {
      state.close();
    }
  }, 17_000);

  it("waits for an answer that arrives later before it takes a scenario out of the draft", async () => {
    let answer = false;
    const confirm = vi.fn(async () => answer);
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId, confirm });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state);
      const scenario = createBlankScenarioRecord({
        id: scenarioFixtureId(), projectId: workflow.snapshot.project.id, collection, name: "Late answer", now: TIME, uuid: scenarioFixtureId,
      });
      if (!scenario.ok) throw new Error("Scenario fixture could not be created.");
      await workflow.saveScenarios([scenario.value]);
      state.manager.refresh();
      const savedBaseline = structuredClone(projectScenarios(workflow.snapshot.project));
      const card = (): Element | null => host.querySelector("[data-scenario-card='" + scenario.value.id + "']");
      const remove = (): void => host.querySelector<HTMLButtonElement>("[data-scenario-action='delete'][data-se-scenario='" + scenario.value.id + "']")!.click();

      remove();
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Delete scenario \u201cLate answer\u201d"));
      expect(card()).not.toBeNull();
      await confirm.mock.results[0]!.value;
      await Promise.resolve();
      expect(card()).not.toBeNull();

      answer = true;
      remove();
      await vi.waitFor(() => expect(card()).toBeNull());
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBaseline);
    } finally {
      state.close();
    }
  }, 17_000);

  it("rejects an added MOQ row when the scenario already uses its input-row budget", async () => {
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state);
      const seeded = createBlankScenarioRecord({
        id: scenarioFixtureId(),
        projectId: workflow.snapshot.project.id,
        collection,
        name: "Scenario budget plan",
        now: TIME,
        uuid: scenarioFixtureId,
      });
      if (!seeded.ok) throw new Error(seeded.error);
      const capped = scenarioWithInputRowCount(seeded.value, 500);
      await workflow.saveScenarios([capped]);
      state.manager.refresh();
      const savedBaseline = structuredClone(projectScenarios(workflow.snapshot.project));

      const addButton = host.querySelector<HTMLButtonElement>("[data-scenario-action='add-moq'][data-se-scenario='" + capped.id + "']")!;
      expect(addButton.disabled).toBe(false);
      addButton.click();

      expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toContain("Adding this constraint needs 1 row; 0 rows are available.");
      expect(host.querySelectorAll("[data-se-scenario='" + capped.id + "'][data-se-row-kind='moqs']")).toHaveLength(0);
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBaseline);
    } finally {
      state.close();
    }
  }, 56_000);

  it("rejects an added MOQ row when project scenarios already use the project input-row budget", async () => {
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state);
      const makeScenario = (name: string): ScenarioRecord => {
        const created = createBlankScenarioRecord({
          id: scenarioFixtureId(),
          projectId: workflow.snapshot.project.id,
          collection,
          name,
          now: TIME,
          uuid: scenarioFixtureId,
        });
        if (!created.ok) throw new Error(created.error);
        return created.value;
      };
      const cappedScenarios = [scenarioWithInputRowCount(makeScenario("Budget plan one"), 500),
        scenarioWithInputRowCount(makeScenario("Budget plan two"), 500)];
      const target = makeScenario("Budget target");
      const emptyTarget = {
        ...target,
        units: [],
        prices: [],
        costs: [],
        moqs: [],
        capacityDelivery: [],
      };
      await workflow.saveScenarios([...cappedScenarios, emptyTarget]);
      state.manager.refresh();
      const savedBaseline = structuredClone(projectScenarios(workflow.snapshot.project));

      const addButton = host.querySelector<HTMLButtonElement>("[data-scenario-action='add-moq'][data-se-scenario='" + emptyTarget.id + "']")!;
      expect(addButton.disabled).toBe(false);
      addButton.click();

      expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toContain("Adding this constraint needs 1 row; 0 rows are available.");
      expect(host.querySelectorAll("[data-se-scenario='" + emptyTarget.id + "'][data-se-row-kind='moqs']")).toHaveLength(0);
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBaseline);
    } finally {
      state.close();
    }
  }, 98_000);

  it("rejects Add-missing when the linked collection disappears after the UI rendered", async () => {
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state);
      const seeded = createBlankScenarioRecord({
        id: scenarioFixtureId(),
        projectId: workflow.snapshot.project.id,
        collection,
        name: "Collection removal plan",
        now: TIME,
        uuid: scenarioFixtureId,
      });
      if (!seeded.ok) throw new Error(seeded.error);
      await workflow.saveScenarios([seeded.value]);
      state.manager.refresh();

      const selector = `[data-scenario-action="add-missing"][data-se-scenario="${seeded.value.id}"]`;
      const staleButton = host.querySelector<HTMLButtonElement>(selector)!;
      expect(staleButton.disabled).toBe(false);
      editScenarioField(host, `[data-se-scenario="${seeded.value.id}"][data-se-field="name"]`, "Local edit kept after collection removal");
      const savedBaseline = structuredClone(projectScenarios(workflow.snapshot.project));

      await workflow.saveCollections([]);
      expect(staleButton.isConnected).toBe(true);
      expect(staleButton.disabled).toBe(false);
      staleButton.click();

      expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
        .toContain("Choose a saved collection to add rows for its new variants.");
      expect(host.querySelector<HTMLInputElement>(`[data-se-scenario="${seeded.value.id}"][data-se-field="name"]`)?.value)
        .toBe("Local edit kept after collection removal");
      expect(host.querySelector<HTMLButtonElement>(selector)?.disabled).toBe(true);
      expect(projectScenarios(workflow.snapshot.project)).toEqual(savedBaseline);
    } finally {
      state.close();
    }
  }, 13_000);

  it("refuses to overwrite a saved scenario changed after its draft opened", async () => {
    const state = await techPackHarness({ techPackIdFactory: scenarioFixtureId });
    try {
      const { host, workflow } = state;
      const collection = await saveScenarioFixtureCollection(state);
      const seeded = createBlankScenarioRecord({
        id: scenarioFixtureId(),
        projectId: workflow.snapshot.project.id,
        collection,
        name: "Concurrent scenario",
        now: TIME,
        uuid: scenarioFixtureId,
      });
      if (!seeded.ok) throw new Error(seeded.error);
      await workflow.saveScenarios([seeded.value]);
      state.manager.refresh();
      editScenarioField(host, `[data-se-scenario="${seeded.value.id}"][data-se-field="name"]`, "Local draft edit");

      const saveSpy = vi.spyOn(workflow, "saveScenarios");
      try {
        await workflow.saveScenarios([{ ...seeded.value, name: "External saved revision" }]);
        const externalRecord = structuredClone(projectScenarios(workflow.snapshot.project));
        host.querySelector<HTMLButtonElement>("[data-scenario-action='save']")!.click();
        await vi.waitFor(() => expect(host.querySelector<HTMLElement>("#project-manager-status")?.textContent)
          .toContain("Saved scenarios changed after this draft opened. Reload the project before saving these edits."));

        expect(saveSpy).toHaveBeenCalledOnce();
        expect(projectScenarios(workflow.snapshot.project)).toEqual(externalRecord);
        expect(host.querySelector<HTMLInputElement>(`[data-se-scenario="${seeded.value.id}"][data-se-field="name"]`)?.value)
          .toBe("Local draft edit");
      } finally {
        saveSpy.mockRestore();
      }
    } finally {
      state.close();
    }
  }, 21_000);

  it("keeps an over-cap Add-missing action atomic and shows the row recovery guidance", async () => {
    let idSerial = 30_000;
    const idFactory = () => `77000000-0000-4000-8000-${String(idSerial++).padStart(12, "0")}`;
    const state = await techPackHarness({ techPackIdFactory: idFactory });
    try {
      const { host, workflow } = state;
      clickT01Action(host, "add-colorway");
      const sourceColorwayId = host.querySelector<HTMLElement>("[data-t01-colorway]")!.dataset.t01Colorway!;
      const oldRevisionId = workflow.snapshot.activeStyle.revisionHeadId;
      const saveButton = host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!;
      expect(saveButton.disabled).toBe(false);
      saveButton.click();
      await vi.waitFor(
        () => expect(host.querySelector("#project-manager-status")?.textContent)
          .toContain("Saved as version r2."),
        { timeout: 15_000 },
      );
      expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(oldRevisionId);

      const collectionId = idFactory();
      const localColorwayId = idFactory();
      const variantId = idFactory();
      const collection = {
        schemaVersion: 1 as const,
        id: collectionId,
        projectId: workflow.snapshot.project.id,
        name: "Boundary collection",
        createdAt: TIME,
        updatedAt: TIME,
        revision: 1,
        skus: [{
          id: idFactory(),
          code: "TEE-CORE",
          name: "Core tee",
          styleId: workflow.snapshot.activeStyle.id,
          styleRevisionId: workflow.snapshot.activeStyle.revisionHeadId!,
          sizePlan: { id: idFactory(), name: "Core sizes", sizeIds: ["M"] },
          colorways: [{ id: localColorwayId, name: "Ink", sourceColorwayId }],
          variants: [{ id: variantId, skuCode: "TEE-M-INK", sizeId: "M", colorwayId: localColorwayId }],
        }],
        sharedMaterialGroups: [],
      };
      await workflow.saveCollections([collection]);
      const blankProvenance = { kind: "", sourceLabel: "", asOf: "", validThrough: "" };
      const scenario: ScenarioRecord = {
        schemaVersion: 1,
        id: idFactory(),
        projectId: workflow.snapshot.project.id,
        collectionId,
        name: "Near-capacity draft",
        revision: 1,
        createdAt: TIME,
        updatedAt: TIME,
        evaluationDate: "",
        currencyCode: "",
        units: Array.from({ length: 498 }, (_, index) => ({
          id: idFactory(), variantId: `unresolved-${index}`, units: "", provenance: blankProvenance,
        })),
        prices: [],
        costs: [],
        moqs: [],
        capacityDelivery: [],
      };
      await workflow.saveScenarios([scenario]);
      state.manager.refresh();
      const savedBefore = JSON.stringify(projectScenarios(workflow.snapshot.project));
      expect(host.querySelectorAll(`[data-se-scenario="${scenario.id}"][data-se-row-kind="units"][data-se-field="units"]`)).toHaveLength(498);

      host.querySelector<HTMLButtonElement>(`[data-scenario-action="add-missing"][data-se-scenario="${scenario.id}"]`)!.click();

      const status = host.querySelector<HTMLElement>("#project-manager-status")?.textContent ?? "";
      expect(status).toContain("needs 3 rows; 2 rows are available");
      expect(status).toContain("Reduce or split the collection");
      expect(JSON.stringify(projectScenarios(workflow.snapshot.project))).toBe(savedBefore);
      expect(host.querySelectorAll(`[data-se-scenario="${scenario.id}"][data-se-row-kind="units"][data-se-field="units"]`)).toHaveLength(498);
      expect(host.querySelectorAll(`[data-se-scenario="${scenario.id}"][data-se-row-kind="prices"][data-se-field="amount"]`)).toHaveLength(0);
      expect(host.querySelectorAll(`[data-se-scenario="${scenario.id}"][data-se-row-kind="costs"][data-se-field="amount"]`)).toHaveLength(0);
      expect(host.querySelector<HTMLButtonElement>("[data-scenario-action='save']")?.disabled).toBe(true);
      expect(host.querySelector<HTMLButtonElement>("[data-scenario-action='discard']")?.disabled).toBe(true);
    } finally {
      state.close();
    }
  }, 62_000);

  it("confirms graph deletion consequences and keeps SKU material references repairable", async () => {
    let allowDelete = false;
    const confirm = vi.fn(() => allowDelete);
    const state = await techPackHarness({ confirm });
    try {
      const { host, workflow } = state;

      clickT01Action(host, "add-colorway");
      clickT01Action(host, "add-fabric");
      const frozenColorwayId = host.querySelector<HTMLElement>("[data-t01-colorway]")!.dataset.t01Colorway!;
      const frozenMaterialId = host.querySelector<HTMLElement>("[data-t01-material]")!.dataset.t01Material!;
      const initialHeadId = workflow.snapshot.activeStyle.revisionHeadId;
      host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(initialHeadId), { timeout: 10_000 });
      const frozenRevision = workflow.snapshot.styleRevisions.find(
        (revision) => revision.revisionId === workflow.snapshot.activeStyle.revisionHeadId,
      )!;
      expect(frozenRevision.payload.payloadVersion).toBe(2);
      if (frozenRevision.payload.payloadVersion !== 2) throw new Error("Fixture requires a frozen T01 v2 source revision.");
      expect(frozenRevision.payload.techPack.colorways.map((entry) => entry.id)).toContain(frozenColorwayId);
      expect(frozenRevision.payload.techPack.materials.map((entry) => entry.id)).toContain(frozenMaterialId);

      const sourceStyles = structuredClone(workflow.snapshot.styles);
      clickCollectionAction(host, "add-collection");
      editCollectionField(host, '[data-ce-scope="collection"][data-ce-field="name"]', "Capsule");
      const addSku = (): string => {
        clickCollectionAction(host, "add-sku");
        const inputs = host.querySelectorAll<HTMLInputElement>('[data-ce-scope="sku"][data-ce-field="code"]');
        return inputs.item(inputs.length - 1)!.dataset.ceSkuId!;
      };
      const fillSku = (skuId: string, code: string): void => {
        editCollectionField(host, `[data-ce-scope="sku"][data-ce-sku-id="${skuId}"][data-ce-field="code"]`, code);
        editCollectionField(host, `[data-ce-scope="sku"][data-ce-sku-id="${skuId}"][data-ce-field="name"]`, `${code} name`);
        editCollectionField(host, `[data-ce-scope="sku"][data-ce-sku-id="${skuId}"][data-ce-field="styleId"]`, workflow.snapshot.activeStyle.id);
        editCollectionField(host, `[data-ce-scope="sku"][data-ce-sku-id="${skuId}"][data-ce-field="styleRevisionId"]`, workflow.snapshot.activeStyle.revisionHeadId!);
        editCollectionField(host, `[data-ce-scope="sizePlan"][data-ce-sku-id="${skuId}"][data-ce-field="name"]`, "Core sizes");
        editCollectionField(host, `[data-ce-scope="sizePlan"][data-ce-sku-id="${skuId}"][data-ce-field="sizeIds"]`, "M");
      };
      const skuOne = addSku();
      fillSku(skuOne, "CAP-A");
      const skuTwo = addSku();
      fillSku(skuTwo, "CAP-B");

      clickCollectionAction(host, "add-colorway", `[data-ce-sku-id="${skuOne}"]`);
      const colorwayName = host.querySelector<HTMLInputElement>(
        `[data-ce-scope="colorway"][data-ce-sku-id="${skuOne}"][data-ce-field="name"]`,
      )!;
      const colorwayId = colorwayName.dataset.ceRecordId!;
      editCollectionField(host,
        `[data-ce-scope="colorway"][data-ce-sku-id="${skuOne}"][data-ce-record-id="${colorwayId}"][data-ce-field="name"]`,
        "Ink",
      );
      editCollectionField(host,
        `[data-ce-scope="colorway"][data-ce-sku-id="${skuOne}"][data-ce-record-id="${colorwayId}"][data-ce-field="sourceColorwayId"]`,
        frozenColorwayId,
      );
      clickCollectionAction(host, "add-variant", `[data-ce-sku-id="${skuOne}"]`);
      const variantCode = host.querySelector<HTMLInputElement>(
        `[data-ce-scope="variant"][data-ce-sku-id="${skuOne}"][data-ce-field="skuCode"]`,
      )!;
      const variantId = variantCode.dataset.ceRecordId!;
      editCollectionField(host,
        `[data-ce-scope="variant"][data-ce-sku-id="${skuOne}"][data-ce-record-id="${variantId}"][data-ce-field="skuCode"]`,
        "CAP-A-M-INK",
      );
      editCollectionField(host,
        `[data-ce-scope="variant"][data-ce-sku-id="${skuOne}"][data-ce-record-id="${variantId}"][data-ce-field="sizeId"]`,
        "M",
      );
      editCollectionField(host,
        `[data-ce-scope="variant"][data-ce-sku-id="${skuOne}"][data-ce-record-id="${variantId}"][data-ce-field="colorwayId"]`,
        colorwayId,
      );

      clickCollectionAction(host, "add-group");
      const firstGroupAdd = host.querySelector<HTMLButtonElement>('[data-collection-action="add-member"]')!;
      const group = firstGroupAdd.dataset.ceRecordId!;
      editCollectionField(host, `[data-ce-scope="group"][data-ce-record-id="${group}"][data-ce-field="name"]`, "Shared fabric");
      clickCollectionAction(host, "add-group");
      const groupIds = host.querySelectorAll<HTMLButtonElement>('[data-collection-action="add-member"]');
      const unusedGroup = groupIds.item(1)!.dataset.ceRecordId!;
      clickCollectionAction(host, "delete-group", `[data-ce-record-id="${unusedGroup}"]`);
      clickCollectionAction(host, "add-member", `[data-ce-record-id="${group}"]`);
      clickCollectionAction(host, "add-member", `[data-ce-record-id="${group}"]`);
      clickCollectionAction(host, "add-member", `[data-ce-record-id="${group}"]`);
      editCollectionField(host, `[data-ce-scope="member"][data-ce-record-id="${group}"][data-ce-index="0"][data-ce-field="skuId"]`, skuOne);
      editCollectionField(host, `[data-ce-scope="member"][data-ce-record-id="${group}"][data-ce-index="1"][data-ce-field="skuId"]`, skuTwo);
      editCollectionField(host, `[data-ce-scope="member"][data-ce-record-id="${group}"][data-ce-index="0"][data-ce-field="materialId"]`, frozenMaterialId);
      editCollectionField(host, `[data-ce-scope="member"][data-ce-record-id="${group}"][data-ce-index="1"][data-ce-field="materialId"]`, frozenMaterialId);
      clickCollectionAction(host, "delete-member", `[data-ce-record-id="${group}"][data-ce-index="2"]`);

      clickCollectionAction(host, "delete-sku", `[data-ce-sku-id="${skuOne}"]`);
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("removes 1 nested variant(s)"));
      expect(host.querySelectorAll(".project-collection-editor-sku")).toHaveLength(2);
      expect(host.querySelector(`[data-ce-scope="variant"][data-ce-record-id="${variantId}"]`)).not.toBeNull();

      allowDelete = true;
      clickCollectionAction(host, "delete-sku", `[data-ce-sku-id="${skuOne}"]`);
      expect(host.querySelectorAll(".project-collection-editor-sku")).toHaveLength(1);
      expect(host.querySelector(`[data-ce-scope="variant"][data-ce-record-id="${variantId}"]`)).toBeNull();
      expect(host.textContent).toContain("collection.sharedMaterialGroups[0].members[0].skuId: reference a SKU in this collection.");
      expect(host.textContent).toContain(`Unresolved saved ID · ${skuOne}`);
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Shared-material member references will remain in the draft"));

      editCollectionField(host, '[data-ce-scope="collection"][data-ce-field="name"]', "");
      allowDelete = false;
      clickCollectionAction(host, "delete-collection");
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("Delete collection “Unnamed collection”"));
      expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("1 SKU row(s), 0 nested variant(s), and 1 shared-material group(s)"));
      editCollectionField(host, '[data-ce-scope="collection"][data-ce-field="name"]', "Capsule");
      expect(host.querySelectorAll(".project-collection-editor-card")).toHaveLength(1);
      expect(host.querySelectorAll(".project-collection-editor-sku")).toHaveLength(1);
      expect(host.querySelectorAll('[data-ce-scope="member"][data-ce-field="skuId"]')).toHaveLength(2);
      expect(host.querySelector<HTMLInputElement>(
        `[data-ce-scope="member"][data-ce-record-id="${group}"][data-ce-index="0"][data-ce-field="skuId"]`,
      )?.value).toBe(skuOne);
      expect(host.querySelector<HTMLInputElement>(
        `[data-ce-scope="member"][data-ce-record-id="${group}"][data-ce-index="1"][data-ce-field="materialId"]`,
      )?.value).toBe(frozenMaterialId);
      expect(host.textContent).toContain("collection.sharedMaterialGroups[0].members[0].skuId: reference a SKU in this collection.");

      allowDelete = true;
      clickCollectionAction(host, "delete-collection");
      expect(host.querySelectorAll(".project-collection-editor-card")).toHaveLength(0);
      expect(workflow.snapshot.styles).toEqual(sourceStyles);
      expect(workflow.snapshot.project.schemaVersion).not.toBe(4);
    } finally {
      state.close();
    }
  }, 60_000);
  it("edits structured professional fields through the authoritative drafts without losing typed text", async () => {
    const state = await techPackHarness();
    try {
      const { host, manager, workflow } = state;
      host.querySelector<HTMLAnchorElement>(".project-task-link[data-project-task='specification']")!.click();
      expect(host.querySelector<HTMLElement>("[data-project-task-panel='specification']")?.hidden).toBe(false);
      host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = "chest-width";
      host.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = "Chest width";
      host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
      clickT02Action(host, "add-definition");
      const label = host.querySelector<HTMLInputElement>("[data-professional-kind='pom'][data-professional-path='label']")!;
      label.focus();
      label.value = "Chest <width>";
      label.dispatchEvent(new Event("input", { bubbles: true }));
      expect(document.activeElement).toBe(label);
      expect(host.querySelector("[data-professional-kind='pom'][data-professional-path='label']")).toBe(label);
      expect(JSON.parse(host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!.value).definitions[0].label).toBe("Chest <width>");
      const draftBeforeStaleInput = host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!.value;
      host.querySelector("[data-project-task-state='planning']")!.remove();
      label.value = "Chest <width>";
      label.dispatchEvent(new Event("input", { bubbles: true }));
      delete label.dataset.professionalRecord;
      label.value = "Ignored stale control";
      label.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!.value).toBe(draftBeforeStaleInput);
      label.dataset.professionalRecord = "chest-width";
      host.querySelector("[data-t02-input='definitions']")!.remove();
      label.dispatchEvent(new Event("input", { bubbles: true }));
      manager.refresh();
      expect(host.querySelector<HTMLInputElement>("[data-professional-kind='pom'][data-professional-path='label']")!.value).toBe("Chest <width>");
      const revision = workflow.snapshot.activeStyle.techPack.revisionNumber;
      const saveSpec = host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!;
      expect(saveSpec.disabled, host.querySelector("#project-manager-status")?.textContent ?? "Save specification unavailable").toBe(false);
      await awaitSpecificationSave(state, () => saveSpec.click());
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.revisionNumber,
        host.querySelector("#project-manager-status")?.textContent ?? "No specification save status").toBeGreaterThan(revision));
      manager.refresh();
      expect(workflow.snapshot.activeStyle.techPack.pomData?.definitions.definitions[0]?.label).toBe("Chest <width>");
      expect(host.querySelector<HTMLInputElement>("[data-professional-kind='pom'][data-professional-path='label']")!.value).toBe("Chest <width>");

      host.querySelector<HTMLButtonElement>("[data-t03-action='add-unresolved-operation']")!.click();
      const origin = host.querySelector<HTMLSelectElement>("[data-professional-kind='operations'][data-professional-path='sequence.status']")!;
      origin.focus();
      origin.value = "ESTIMATE";
      origin.dispatchEvent(new Event("change", { bubbles: true }));
      expect(document.activeElement).toBe(host.querySelector("[data-professional-kind='operations'][data-professional-path='sequence.status']"));
      const changedOrigin = host.querySelector<HTMLSelectElement>("[data-professional-kind='operations'][data-professional-path='sequence.status']")!;
      changedOrigin.blur();
      changedOrigin.dispatchEvent(new Event("change", { bubbles: true }));
      const sequence = host.querySelector<HTMLInputElement>("[data-professional-kind='operations'][data-professional-path='sequence.value']")!;
      sequence.focus();
      sequence.value = "not-a-number";
      sequence.dispatchEvent(new Event("input", { bubbles: true }));
      expect(document.activeElement).toBe(sequence);
      expect(host.querySelector("[data-professional-kind='operations'][data-professional-path='sequence.value']")).toBe(sequence);
      const json = host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!;
      expect(JSON.parse(json.value).operations[0].sequence.value).toBe("not-a-number");
      expect(host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!.disabled).toBe(true);
      manager.refresh();
      expect(host.querySelector<HTMLInputElement>("[data-professional-kind='operations'][data-professional-path='sequence.value']")!.value).toBe("not-a-number");
      host.querySelector<HTMLButtonElement>("[data-professional-kind='operations'][data-professional-path='facts#add']")!.click();
      expect(host.querySelector("[data-professional-path^='facts.0.value']")).not.toBeNull();
      host.querySelector<HTMLButtonElement>("[data-professional-kind='operations'][data-professional-path='facts.0#remove']")!.click();
      expect(host.querySelector("[data-professional-path^='facts.0.value']")).toBeNull();
      const raw = host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!;
      raw.value = "{ unfinished";
      raw.dispatchEvent(new Event("input", { bubbles: true }));
      const stillVisible = host.querySelector<HTMLInputElement>("[data-professional-kind='operations'][data-professional-path='sequence.value']")!;
      stillVisible.value = "22";
      stillVisible.dispatchEvent(new Event("input", { bubbles: true }));
      expect(raw.value).toBe("{ unfinished");
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Repair it before editing fields");
      const staleOrigin = host.querySelector<HTMLSelectElement>("[data-professional-kind='operations'][data-professional-path='sequence.status']")!;
      staleOrigin.focus();
      staleOrigin.dispatchEvent(new Event("change", { bubbles: true }));
      expect(host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!.value).toBe("{ unfinished");
      expect(host.querySelector("[data-professional-repair='json']")).not.toBeNull();
      host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!.dispatchEvent(new Event("change", { bubbles: true }));
      expect(host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!.value).toBe("{ unfinished");
    } finally { state.close(); }
  }, 20_000);

  it("restores typed text on returning to an origin, only within the same unsaved draft and record", async () => {
    const state = await techPackHarness({ confirm: () => true });
    try {
      const { host, workflow } = state;
      host.querySelector<HTMLAnchorElement>(".project-task-link[data-project-task='specification']")!.click();
      const field = <T extends HTMLInputElement | HTMLSelectElement = HTMLInputElement>(path: string, record = "operation-1"): T =>
        host.querySelector<T>(`[data-professional-record='${record}'][data-professional-path='${path}']`)!;
      // A closed select reports both events for each arrow-key step.
      const choose = (path: string, status: string, record?: string): void => {
        const select = field<HTMLSelectElement>(`${path}.status`, record);
        select.value = status;
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
      };
      const type = (path: string, value: string, record?: string): void => {
        const input = field(path, record);
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      const press = (selector: string): void => { host.querySelector<HTMLButtonElement>(selector)!.click(); };
      const addOperation = (): void => press("[data-t03-action='add-unresolved-operation']");
      const rationaleAfterChoosing = (path = "name"): string => {
        choose(path, "USER_DECISION");
        return field(`${path}.rationale`).value;
      };
      const typeThenLeave = (text: string, path = "name"): void => {
        choose(path, "USER_DECISION");
        type(`${path}.rationale`, text);
        choose(path, "UNRESOLVED");
        // Record add and remove actions wait for a draft that parses.
        type(`${path}.unresolvedReason`, "Not chosen.");
        type(`${path}.nextAction`, "Decide.");
      };
      const settled = async (): Promise<void> => {
        await vi.waitFor(() => expect(host.querySelector<HTMLButtonElement>("[data-t03-action='add-unresolved-operation']")!.disabled).toBe(false));
      };

      addOperation();
      choose("name", "ESTIMATE");
      type("name.value", "Join sides");
      type("name.method", "Prior style");
      type("name.assumptions", "Same fabric.");
      for (const status of ["USER_DECISION", "RECIPE_DEFAULT", "CONFLICT", "UNRESOLVED", "SOURCE_CONFIRMED", "ESTIMATE"]) choose("name", status);
      expect([field("name.value").value, field("name.method").value, field("name.assumptions").value])
        .toEqual(["Join sides", "Prior style", "Same fabric."]);

      // Discard
      press("[data-project-action='discard-tech-pack']");
      addOperation();
      choose("name", "ESTIMATE");
      expect(field("name.method").value).toBe("");

      // Save: the record holds only the chosen origin's keys, and nothing is remembered afterwards.
      type("name.value", "Join sides");
      type("name.method", "Unsaved estimate");
      choose("name", "USER_DECISION");
      type("name.rationale", "House rule.");
      const revision = workflow.snapshot.activeStyle.techPack.revisionNumber;
      await awaitSpecificationSave(state, () => press("[data-project-action='save-tech-pack']"));
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBeGreaterThan(revision));
      await settled();
      expect(workflow.snapshot.activeStyle.techPack.operationData!.operations[0]!.name)
        .toEqual({ status: "USER_DECISION", value: "Join sides", rationale: "House rule." });
      choose("name", "ESTIMATE");
      expect(field("name.method").value).toBe("");

      // Removing a record or fact forgets it, even though the replacement reuses its ID.
      typeThenLeave("Removed operation");
      press("[data-t03-action='remove-operation'][data-t03-operation-id='operation-1']");
      expect(host.querySelector("[data-t03-operation-id='operation-1']")).toBeNull();
      addOperation();
      expect(rationaleAfterChoosing()).toBe("");
      press("[data-professional-value='finish']");
      typeThenLeave("Removed fact", "facts.0.value");
      press("[data-professional-path='facts.0#remove']");
      expect(host.querySelector("[data-professional-path^='facts.0.']")).toBeNull();
      press("[data-professional-value='finish']");
      expect(rationaleAfterChoosing("facts.0.value")).toBe("");

      // Removal through Advanced JSON forgets too.
      typeThenLeave("Removed in JSON");
      const advanced = (): HTMLTextAreaElement => host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!;
      const commit = (value: string): void => {
        advanced().value = value;
        advanced().dispatchEvent(new Event("input", { bubbles: true }));
        advanced().dispatchEvent(new Event("change", { bubbles: true }));
      };
      const withOperation = advanced().value;
      commit(JSON.stringify({ ...JSON.parse(withOperation), operations: [] }));
      commit(withOperation);
      expect(rationaleAfterChoosing()).toBe("");

      // Measurement definitions
      const addDefinition = (): void => {
        host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = "chest-width";
        host.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = "Chest width";
        host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
        clickT02Action(host, "add-definition");
      };
      addDefinition();
      choose("method", "SOURCE_CONFIRMED", "chest-width");
      type("method.source.title", "Brand spec", "chest-width");
      choose("method", "UNRESOLVED", "chest-width");
      choose("method", "CONFLICT", "chest-width");
      choose("method", "SOURCE_CONFIRMED", "chest-width");
      expect(field("method.source.title", "chest-width").value).toBe("Brand spec");
      choose("method", "UNRESOLVED", "chest-width");
      press("[data-t02-action='remove-definition'][data-t02-pom-id='chest-width']");
      expect(host.querySelector("[data-professional-record='chest-width']")).toBeNull();
      addDefinition();
      choose("method", "SOURCE_CONFIRMED", "chest-width");
      expect(field("method.source.title", "chest-width").value).toBe("");

      // Reload: the saved record returns and the abandoned draft's text does not.
      typeThenLeave("Before reload");
      const reloadSpy = vi.spyOn(workflow, "reload");
      press("[data-project-action='reload']");
      // The reload starts after the draft confirmation resolves; wait for it and for its result, not for a control that was already enabled.
      await vi.waitFor(() => expect(reloadSpy).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Reloaded"));
      reloadSpy.mockRestore();
      await settled();
      choose("name", "UNRESOLVED");
      expect(field("name.unresolvedReason").value).toBe("");
      expect(rationaleAfterChoosing()).toBe("House rule.");

      // Style switch: another style's operation-1 starts empty.
      typeThenLeave("First style only");
      const firstStyle = workflow.snapshot.activeStyle.id;
      host.querySelector<HTMLInputElement>("#project-style-name")!.value = "Second style";
      press("[data-project-action='create']");
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.id).not.toBe(firstStyle));
      await settled();
      addOperation();
      expect(rationaleAfterChoosing()).toBe("");
    } finally { state.close(); }
  }, 30_000);

  it("keeps inline professional feedback in step with typed values without replacing the edited inputs", async () => {
    const state = await techPackHarness();
    try {
      const { host, manager, workflow } = state;
      const field = <T extends HTMLElement>(kind: string, record: string, path: string): T =>
        [...host.querySelectorAll<T>("input, select, textarea")].find((control) => control.dataset.professionalKind === kind
          && control.dataset.professionalRecord === record && control.dataset.professionalPath === path)!;
      const type = (control: HTMLInputElement, value: string): void => {
        control.focus();
        control.value = value;
        const caret = Math.min(1, value.length);
        control.setSelectionRange(caret, caret);
        control.dispatchEvent(new Event("input", { bubbles: true }));
        expect(control.isConnected).toBe(true);
        expect(document.activeElement).toBe(control);
        expect(control.value).toBe(value);
        expect([control.selectionStart, control.selectionEnd]).toEqual([caret, caret]);
      };
      const choose = (select: HTMLSelectElement, value: string): void => {
        select.focus();
        select.value = value;
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
      };
      // The field's own label holds at most one note, and aria-describedby resolves to exactly that note.
      const feedback = (control: HTMLElement): string | null => {
        const notes = control.closest("label")!.querySelectorAll(".pf-issue");
        const described = control.getAttribute("aria-describedby");
        if (described === null) {
          expect(control.hasAttribute("aria-invalid")).toBe(false);
          expect(notes).toHaveLength(0);
          return null;
        }
        expect(control.getAttribute("aria-invalid")).toBe("true");
        expect(notes).toHaveLength(1);
        expect(document.getElementById(described)).toBe(notes[0]);
        return notes[0]!.textContent;
      };
      const expectCoherentIssueIds = (): void => {
        const ids = [...host.querySelectorAll(".pf-issue[id]")].map((note) => note.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const control of host.querySelectorAll<HTMLElement>("[data-professional-path][aria-describedby]")) {
          expect(document.getElementById(control.getAttribute("aria-describedby")!)!.closest("label")).toBe(control.closest("label"));
        }
        for (const label of host.querySelectorAll(".pf-field")) expect(label.querySelectorAll(".pf-issue").length).toBeLessThanOrEqual(1);
      };
      const summary = (record: string, fact: string): string =>
        host.querySelector(`[data-professional-record-id='${record}'] [data-professional-fact='${fact}'] > summary`)!.textContent!;
      const caption = (record: string): string => host.querySelector(`[data-professional-record-id='${record}'] > h5`)!.textContent!;
      const save = () => host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!;

      // Two POM definitions: a cleared label is flagged on its own record only, and retyping clears it.
      for (const [id, label] of [["chest-width", "Chest width"], ["waist-width", "Waist width"]]) {
        host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = id!;
        host.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = label!;
        host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
        clickT02Action(host, "add-definition");
      }
      const pendingPomId = host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!;
      pendingPomId.value = "hip-width";
      const chestLabel = field<HTMLInputElement>("pom", "chest-width", "label");
      const waistLabel = field<HTMLInputElement>("pom", "waist-width", "label");
      expect([feedback(chestLabel), feedback(waistLabel)]).toEqual([null, null]);
      type(chestLabel, "");
      expect(feedback(chestLabel)).toBe("Required.");
      expect(caption("chest-width")).toBe("Unlabelled POM");
      expect(feedback(waistLabel)).toBeNull();
      expect(save().disabled).toBe(true);
      expectCoherentIssueIds();
      type(chestLabel, "Chest width (finished)");
      expect(feedback(chestLabel)).toBeNull();
      expect(caption("chest-width")).toBe("Chest width (finished)");
      expect(field("pom", "chest-width", "label")).toBe(chestLabel);
      expect(host.querySelector("[data-t02-new-pom-id]")).toBe(pendingPomId);
      expect(pendingPomId.value).toBe("hip-width");
      expect(save().disabled).toBe(false);

      // Two operations: the operation-name decision clears its Required notes as each value is typed.
      clickT03Action(host, "add-unresolved-operation");
      clickT03Action(host, "add-unresolved-operation");
      const nameOrigin = field<HTMLSelectElement>("operations", "operation-1", "name.status");
      nameOrigin.value = "USER_DECISION";
      nameOrigin.dispatchEvent(new Event("input", { bubbles: true }));
      // An origin switch changes the field set, so typed-edit sync leaves it to the change event's full render.
      expect(field("operations", "operation-1", "name.unresolvedReason")).toBeTruthy();
      expect(field("operations", "operation-1", "name.value")).toBeUndefined();
      choose(nameOrigin, "USER_DECISION");
      const nameValue = field<HTMLInputElement>("operations", "operation-1", "name.value");
      const nameRationale = field<HTMLInputElement>("operations", "operation-1", "name.rationale");
      const nameFact = host.querySelector<HTMLDetailsElement>("[data-professional-record-id='operation-1'] [data-professional-fact='name']")!;
      expect([feedback(nameValue), feedback(nameRationale)]).toEqual(["Required.", "Required."]);
      expect(summary("operation-1", "name")).toBe("Operation name · Your decision · needs attention");
      expect(nameFact.open).toBe(true);
      type(nameValue, "Join shoulders");
      expect([feedback(nameValue), feedback(nameRationale)]).toEqual([null, "Required."]);
      expect(summary("operation-1", "name")).toBe("Operation name · Your decision · needs attention");
      expect(caption("operation-1")).toBe("Join shoulders");
      type(nameRationale, "Synthetic review example");
      expect([feedback(nameValue), feedback(nameRationale)]).toEqual([null, null]);
      expect(summary("operation-1", "name")).toBe("Operation name · Your decision");
      expect(nameFact.open).toBe(true);
      nameFact.open = false;
      nameFact.open = true;
      expect(summary("operation-1", "name")).toBe("Operation name · Your decision");
      expectCoherentIssueIds();

      // The reviewed trace: a Sewing method decision with both required values filled leaves no stale error.
      const addFact = host.querySelector<HTMLDetailsElement>("[data-professional-record-id='operation-1'] .pf-add")!;
      addFact.open = true;
      addFact.querySelector<HTMLButtonElement>("[data-professional-value='method']")!.click();
      choose(field<HTMLSelectElement>("operations", "operation-1", "facts.0.value.status"), "USER_DECISION");
      const method = field<HTMLInputElement>("operations", "operation-1", "facts.0.value.value");
      const methodRationale = field<HTMLInputElement>("operations", "operation-1", "facts.0.value.rationale");
      const methodFact = host.querySelector<HTMLDetailsElement>("[data-professional-record-id='operation-1'] [data-professional-fact='facts.0.value']")!;
      expect(save().disabled).toBe(true);
      type(method, "Synthetic instruction: align and join the shoulder edges.");
      type(methodRationale, "Synthetic review example");
      expect([feedback(method), feedback(methodRationale)]).toEqual([null, null]);
      expect(summary("operation-1", "facts.0.value")).toBe("Sewing method · Your decision");
      expect(host.querySelector("[data-t03-validation-counts]")!.textContent).toContain("Your decision 2");
      const savedOperations = JSON.parse(host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!.value) as {
        operations: Array<{ id: string; facts: Array<{ value: { status: string } }> }>;
      };
      expect(savedOperations.operations.find((operation) => operation.id === "operation-1")?.facts[0]?.value.status)
        .toBe("USER_DECISION");
      expect(save().disabled).toBe(false);

      // Valid → invalid again: the note returns on that field only, and Save is blocked.
      type(method, "");
      expect([feedback(method), feedback(methodRationale)]).toEqual(["Required.", null]);
      expect(summary("operation-1", "facts.0.value")).toBe("Sewing method · Your decision · needs attention");
      expect(summary("operation-1", "name")).toBe("Operation name · Your decision");
      expect(methodFact.open).toBe(true);
      expect(save().disabled).toBe(true);
      expectCoherentIssueIds();

      // A sibling record's number field: its own wording and caption change, never operation-1's.
      // The origin switch is a full render, so the nodes to keep are taken after it.
      choose(field<HTMLSelectElement>("operations", "operation-2", "sequence.status"), "ESTIMATE");
      const step = field<HTMLInputElement>("operations", "operation-2", "sequence.value");
      const stepMethod = field<HTMLInputElement>("operations", "operation-2", "sequence.method");
      const renderedMethod = field<HTMLInputElement>("operations", "operation-1", "facts.0.value.value");
      const renderedName = field<HTMLInputElement>("operations", "operation-1", "name.value");
      expect(feedback(renderedMethod)).toBe("Required.");
      expect([feedback(step), feedback(stepMethod)]).toEqual(["Enter a number.", "Required."]);
      type(step, "abc");
      expect(feedback(step)).toBe("Not a number yet: “abc”. Enter digits, for example 1.5 or -1.");
      type(step, "3");
      expect(feedback(step)).toBeNull();
      expect(caption("operation-2")).toBe("Choose an origin to name this construction detail · step 3");
      expect(feedback(stepMethod)).toBe("Required.");
      expect(summary("operation-2", "sequence")).toBe("Sequence · Estimate · needs attention");
      expect(feedback(renderedMethod)).toBe("Required.");
      expect(caption("operation-1")).toBe("Join shoulders");
      for (let round = 0; round < 3; round += 1) {
        type(renderedMethod, round % 2 === 0 ? "Align" : "");
        expectCoherentIssueIds();
      }
      expect(feedback(renderedMethod)).toBeNull();
      expect(field("operations", "operation-1", "facts.0.value.value")).toBe(renderedMethod);
      expect(field("operations", "operation-1", "name.value")).toBe(renderedName);
      expect(field("operations", "operation-2", "sequence.value")).toBe(step);

      // Finishing the sibling's estimate lets the corrected draft save as typed.
      type(stepMethod, "Synthetic estimate");
      type(field<HTMLInputElement>("operations", "operation-2", "sequence.assumptions"), "Synthetic assumption");
      expect(summary("operation-2", "sequence")).toBe("Sequence · Estimate");
      expect(save().disabled).toBe(false);

      const activeRevision = workflow.snapshot.activeStyle.revisionHeadId;
      const links: Array<{ path: "componentRefs" | "seamRefs"; manual: string; selected: string }> = [];
      for (const [path, noun, inventoryKey, manual] of [
        ["componentRefs", "piece", "component", "legacy-piece"],
        ["seamRefs", "seam", "seam", "legacy-seam"],
      ] as const) {
        let draftField = field<HTMLTextAreaElement>("operations", "operation-1", `${path}.value`);
        expect(draftField).toBeUndefined();
        choose(field<HTMLSelectElement>("operations", "operation-1", `${path}.status`), "USER_DECISION");
        draftField = field<HTMLTextAreaElement>("operations", "operation-1", `${path}.value`);
        draftField.value = manual;
        draftField.dispatchEvent(new Event("input", { bubbles: true }));
        const rationale = field<HTMLInputElement>("operations", "operation-1", `${path}.rationale`);
        type(rationale, "Keep the legacy reference and add the saved pattern reference");
        const draftJson = host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!;
        const picker = draftField.closest("details")!.querySelector<HTMLElement>(`[data-t03-reference-picker="${path}"]`)!;
        const choice = picker.querySelector<HTMLSelectElement>("select")!;
        const add = picker.querySelector<HTMLButtonElement>("button")!;
        expect(choice.value).toBe("");
        expect(choice.options[0]?.text).toBe(`Choose a ${noun}`);
        expect(add.disabled).toBe(true);
        const named = choice.options[1]!;
        expect(named.text).toMatch(noun === "piece" ? /^Piece \d+: .+/ : /^Seam \d+: .+/);
        const selected = named.value;
        const inventory = [...host.querySelectorAll<HTMLElement>(`[data-t03-${inventoryKey}-id]`)];
        // Read the first saved inventory entry from the existing Piece and seam IDs panel.
        const expectedEntry = inventory[0]!;
        expect(selected).toBe(expectedEntry.getAttribute(`data-t03-${inventoryKey}-id`));
        const sourceName = expectedEntry.textContent!.split(" · ")[noun === "piece" ? 2 : 1]!.trim();
        expect(named.text).toBe(`${noun === "piece" ? "Piece" : "Seam"} 1: ${sourceName}`);
        if (noun === "seam") {
          expect(sourceName).not.toBe(selected);
          expect(named.text).not.toContain(selected);
        }
        const beforePick = draftJson.value;
        choose(choice, selected);
        expect(draftJson.value).toBe(beforePick);
        expect(add.disabled).toBe(false);
        add.focus();
        add.click();
        expect(document.activeElement).toBe(add);
        expect(field("operations", "operation-1", `${path}.value`)).toBe(draftField);
        expect(draftField.value).toBe(`${manual}\n${selected}`);
        expect(rationale.value).toBe("Keep the legacy reference and add the saved pattern reference");
        const afterAdd = draftJson.value;
        add.click();
        expect(draftJson.value).toBe(afterAdd);

        const unavailable = document.createElement("option");
        unavailable.value = "not-in-this-saved-pattern";
        choice.append(unavailable);
        choose(choice, unavailable.value);
        add.click();
        expect(draftJson.value).toBe(afterAdd);
        expect(host.querySelector("#project-manager-status")?.textContent).toContain("no longer available");
        expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(activeRevision);
        links.push({ path, manual, selected });
      }
      expect(save().disabled).toBe(false);
      const revision = workflow.snapshot.activeStyle.techPack.revisionNumber;
      save().click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBeGreaterThan(revision), { timeout: 10_000 });
      const saved = workflow.snapshot.activeStyle.techPack.operationData!.operations;
      expect(saved[0]!.facts[0]!.value).toEqual({ status: "USER_DECISION", value: "Align", rationale: "Synthetic review example" });
      expect(saved[1]!.sequence).toEqual({ status: "ESTIMATE", value: 3, method: "Synthetic estimate", assumptions: "Synthetic assumption" });
      manager.refresh();
      for (const { path, manual, selected } of links) {
        expect(saved[0]![path]).toEqual({
          status: "USER_DECISION", value: [manual, selected], rationale: "Keep the legacy reference and add the saved pattern reference",
        });
        expect(field<HTMLTextAreaElement>("operations", "operation-1", `${path}.value`).value).toBe(`${manual}\n${selected}`);
      }
    } finally { state.close(); }
  }, 41_000);

  it("keeps keyboard focus on the edited professional record after structural add and remove actions", async () => {
    const state = await techPackHarness();
    try {
      const { host } = state;
      host.querySelector<HTMLAnchorElement>(".project-task-link[data-project-task='specification']")!.click();
      expect(host.querySelector<HTMLElement>("[data-project-task-panel='specification']")?.hidden).toBe(false);
      const press = (button: HTMLButtonElement): void => { button.focus(); button.click(); };
      const field = <T extends HTMLElement = HTMLElement>(kind: string, record: string, path: string): T | undefined => [...host.querySelectorAll<HTMLElement>("[data-professional-path]")]
        .find((control) => control.dataset.professionalKind === kind && control.dataset.professionalRecord === record && control.dataset.professionalPath === path) as T | undefined;
      const expectFocus = (expected: Element | null | undefined): void => {
        expect(expected).toBeTruthy();
        expect(document.activeElement).toBe(expected);
        expect(expected!.isConnected).toBe(true);
        expect(host.contains(expected!)).toBe(true);
      };
      const operationsJson = () => JSON.parse(host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!.value) as {
        operations: Array<{ id: string; facts: unknown[] }>;
      };

      // Operations: the Advanced editor the maker opened stays open across inserts and removals.
      host.querySelector<HTMLDetailsElement>("[data-t03-advanced]")!.open = true;
      press(host.querySelector<HTMLButtonElement>("[data-t03-action='add-unresolved-operation']")!);
      const firstName = host.querySelector<HTMLDetailsElement>("[data-t03-operation-id='operation-1'] [data-professional-fact='name']")!;
      const firstOrigin = field("operations", "operation-1", "name.status") as HTMLSelectElement;
      expect(firstName.open).toBe(true);
      expectFocus(firstOrigin);
      expect(host.querySelector<HTMLDetailsElement>("[data-t03-advanced]")!.open).toBe(true);
      expect(field("operations", "operation-1", "name.value")).toBeUndefined();
      firstOrigin.focus();
      firstOrigin.value = "USER_DECISION";
      firstOrigin.dispatchEvent(new Event("change", { bubbles: true }));
      const firstNameValue = field<HTMLInputElement>("operations", "operation-1", "name.value");
      expect(firstNameValue).toBeTruthy();
      expect(firstNameValue?.closest("details")?.open).toBe(true);
      expect(firstNameValue?.closest("[hidden]")).toBeNull();
      expect(host.querySelector<HTMLDetailsElement>("[data-t03-advanced]")!.open).toBe(true);
      const firstNameRationale = field<HTMLInputElement>("operations", "operation-1", "name.rationale");
      expect(firstNameRationale).toBeTruthy();
      firstNameValue!.value = "Join shoulders";
      firstNameValue!.dispatchEvent(new Event("input", { bubbles: true }));
      firstNameRationale!.value = "Synthetic review example";
      firstNameRationale!.dispatchEvent(new Event("input", { bubbles: true }));
      press(host.querySelector<HTMLButtonElement>("[data-t03-action='add-unresolved-operation']")!);
      const secondName = host.querySelector<HTMLDetailsElement>("[data-t03-operation-id='operation-2'] [data-professional-fact='name']")!;
      expect(secondName.open).toBe(true);
      expectFocus(field("operations", "operation-2", "name.status"));
      expect(operationsJson().operations.map((operation) => operation.id)).toEqual(["operation-1", "operation-2"]);

      // A disclosure opened inside the surviving sibling stays open, so removal lands on its first field.
      host.querySelector<HTMLDetailsElement>("[data-t03-operation-id='operation-2'] [data-professional-fact='name']")!.open = true;
      press(host.querySelector<HTMLButtonElement>("[data-t03-action='remove-operation'][data-t03-operation-id='operation-1']")!);
      expectFocus(field("operations", "operation-2", "name.status"));
      expect(host.querySelector<HTMLDetailsElement>("[data-t03-advanced]")!.open).toBe(true);
      expect(operationsJson().operations.map((operation) => operation.id)).toEqual(["operation-2"]);

      // Nested construction facts: the new fact's first field, then the Add control when the last fact goes.
      const factAdd = host.querySelector<HTMLDetailsElement>("[data-t03-operation-id='operation-2'] .pf-add")!;
      factAdd.open = true;
      press(factAdd.querySelector<HTMLButtonElement>("[data-professional-edit='add']")!);
      expect(operationsJson().operations[0]!.facts).toHaveLength(1);
      const newFact = host.querySelector<HTMLDetailsElement>("[data-t03-operation-id='operation-2'] [data-professional-fact='facts.0.value']")!;
      expect(newFact.open).toBe(true);
      expectFocus(field("operations", "operation-2", "facts.0.value.status"));
      press(field("operations", "operation-2", "facts.0#remove") as HTMLButtonElement);
      expect(operationsJson().operations[0]!.facts).toHaveLength(0);
      const reopenedAdd = host.querySelector<HTMLDetailsElement>("[data-t03-operation-id='operation-2'] .pf-add")!;
      expect(reopenedAdd.open).toBe(true);
      expectFocus(field("operations", "operation-2", "facts#add"));

      // Raw invalid Advanced text blocks structural actions and keeps both the text and the pressed control.
      const raw = host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!;
      const valid = raw.value;
      raw.value = "{ unfinished";
      raw.dispatchEvent(new Event("input", { bubbles: true }));
      const blockedAdd = host.querySelector<HTMLButtonElement>("[data-t03-action='add-unresolved-operation']")!;
      press(blockedAdd);
      expectFocus(blockedAdd);
      expect(raw.value).toBe("{ unfinished");
      expect(host.querySelector("#project-manager-status")?.textContent)
        .toContain("Construction details need attention: This construction JSON is not in the expected shape. Check it against the example shown.");
      raw.value = valid;
      raw.dispatchEvent(new Event("input", { bubbles: true }));

      // Removing the only operation falls back to the insert control.
      press(host.querySelector<HTMLButtonElement>("[data-t03-action='remove-operation'][data-t03-operation-id='operation-2']")!);
      expect(host.querySelector("[data-t03-operation-id]")).toBeNull();
      expectFocus(host.querySelector("[data-t03-action='add-unresolved-operation']"));

      // POM definitions.
      host.querySelector<HTMLDetailsElement>("[data-t02-advanced]")!.open = true;
      const addDefinition = (id: string, label: string): void => {
        host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = id;
        host.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = label;
        host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
        press(host.querySelector<HTMLButtonElement>("[data-t02-action='add-definition']")!);
      };
      addDefinition("chest-width", "Chest width");
      expectFocus(field("pom", "chest-width", "label"));
      expect((document.activeElement as HTMLInputElement).value).toBe("Chest width");
      addDefinition("hip-width", "Hip width");
      expectFocus(field("pom", "hip-width", "label"));
      expect(host.querySelector<HTMLDetailsElement>("[data-t02-advanced]")!.open).toBe(true);
      press(host.querySelector<HTMLButtonElement>("[data-t02-action='remove-definition'][data-t02-pom-id='chest-width']")!);
      expectFocus(field("pom", "hip-width", "label"));
      press(host.querySelector<HTMLButtonElement>("[data-t02-action='remove-definition'][data-t02-pom-id='hip-width']")!);
      expect(host.querySelector("[data-t02-definition-id]")).toBeNull();
      expectFocus(host.querySelector("[data-t02-new-pom-id]"));
      expect(host.querySelector<HTMLDetailsElement>("[data-t02-advanced]")!.open).toBe(true);
      addDefinition("hip-width", "Hip width");
      expectFocus(field("pom", "hip-width", "label"));

      // Nested POM landmarks: add, remove a middle row, then remove the last row.
      const landmarks = field("pom", "hip-width", "landmarks.status") as HTMLSelectElement;
      landmarks.focus();
      landmarks.value = "SOURCE_CONFIRMED";
      landmarks.dispatchEvent(new Event("change", { bubbles: true }));
      const addLandmark = () => press(field("pom", "hip-width", "landmarks.value#add") as HTMLButtonElement);
      addLandmark();
      expectFocus(field("pom", "hip-width", "landmarks.value.0.id"));
      addLandmark();
      expectFocus(field("pom", "hip-width", "landmarks.value.1.id"));
      press(field("pom", "hip-width", "landmarks.value.0#remove") as HTMLButtonElement);
      expectFocus(field("pom", "hip-width", "landmarks.value.0#remove"));
      expect(field("pom", "hip-width", "landmarks.value.1.id")).toBeUndefined();
      press(field("pom", "hip-width", "landmarks.value.0#remove") as HTMLButtonElement);
      expectFocus(field("pom", "hip-width", "landmarks.value#add"));

      // The unfinished source makes the draft invalid, so removal is refused and focus stays on the pressed control.
      const blockedRemove = host.querySelector<HTMLButtonElement>("[data-t02-action='remove-definition'][data-t02-pom-id='hip-width']")!;
      press(blockedRemove);
      expectFocus(blockedRemove);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Measurement definition needs attention");
      expect(field("pom", "hip-width", "label")).toBeDefined();
    } finally { state.close(); }
  }, 20_000);

  it("shows a fresh style's empty cover with one shared note and every field's own Not set state", async () => {
    const state = await techPackHarness();
    try {
      const { host } = state;
      host.querySelector<HTMLAnchorElement>(".project-task-link[data-project-task='specification']")!.click();
      const cover = host.querySelector<HTMLFieldSetElement>("[data-t01-cover='true']")!;
      const notes = cover.querySelectorAll<HTMLElement>("[data-t01-cover-empty-note='true']");
      expect(notes).toHaveLength(1);
      expect(notes[0]!.textContent)
        .toBe("No cover values are recorded for this style yet. Enter your cover details. Source and evidence controls are available with each field.");
      expect(cover.querySelectorAll("[data-t01-unknown='true']")).toHaveLength(0);
      expect(cover.textContent).not.toContain("No sourced T01 cover value exists");
      const fields = [...cover.querySelectorAll<HTMLElement>("[data-t01-field]")];
      expect(fields.map((field) => field.querySelector(".t01-entry .t01-label")!.textContent))
        .toEqual(["Style code", "Style name", "Owner label", "Intended use", "Base size", "Measurement unit"]);
      for (const field of fields) {
        const maker = ["cover.styleCode", "cover.ownerLabel", "cover.intendedUse"].includes(field.dataset.t01Field!);
        expect(field.querySelectorAll("[data-t01-cover-value-status='not-set']"), field.dataset.t01Field).toHaveLength(maker ? 0 : 1);
        expect(field.querySelector<HTMLInputElement>("input[data-t01-field-property='value']")!.value).toBe("");
      }
    } finally { state.close(); }
  });

  it("ignores professional field changes from controls outside their owning editor", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      host.querySelector<HTMLElement>(".project-task-link[data-project-task='specification']")!.click();
      host.querySelector<HTMLButtonElement>("[data-t03-action='add-unresolved-operation']")!.click();
      const currentOrigin = host.querySelector<HTMLSelectElement>(
        "[data-professional-kind='operations'][data-professional-path='name.status']",
      )!;
      const outsideOrigin = currentOrigin.cloneNode(true) as HTMLSelectElement;
      host.querySelector<HTMLElement>(".project-manager")!.append(outsideOrigin);
      const beforeJson = host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!.value;
      const beforeOperations = workflow.snapshot.activeStyle.techPack.operationData;
      outsideOrigin.value = [...outsideOrigin.options].find((option) => option.value !== outsideOrigin.value)!.value;
      outsideOrigin.dispatchEvent(new Event("change", { bubbles: true }));

      expect(currentOrigin.isConnected).toBe(true);
      expect(currentOrigin.value).not.toBe(outsideOrigin.value);
      expect(host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!.value).toBe(beforeJson);
      expect(workflow.snapshot.activeStyle.techPack.operationData).toEqual(beforeOperations);
    } finally { state.close(); }
  });

  it("keeps keyboard focus local, sibling drafts and open checks across sample/QA round, reading and observation actions", async () => {
    let nextId = 901;
    const state = await techPackHarness({ techPackIdFactory: () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}` });
    try {
      const { host, workflow } = state;
      host.querySelector<HTMLElement>(".project-task-link[data-project-task='specification']")!.click();
      const press = (button: Element | null): void => { (button as HTMLButtonElement).focus(); (button as HTMLButtonElement).click(); };
      const expectFocus = (expected: Element | null | undefined): void => {
        expect(expected).toBeTruthy();
        expect(document.activeElement).toBe(expected);
        expect(expected!.isConnected).toBe(true);
        expect(host.querySelector(".t02-editor")!.contains(expected!)).toBe(true);
      };
      // jsdom has no Tab key; the next enabled, visible control in document order stands in for the next Tab stop.
      const nextStop = (): Element | undefined => {
        const stops = [...host.querySelectorAll<HTMLInputElement>("a[href], button, input, select, textarea")]
          .filter((control) => !control.disabled && !control.hidden && !control.closest("[hidden], details:not([open])"));
        return stops[stops.indexOf(document.activeElement as HTMLInputElement) + 1];
      };
      const type = (control: HTMLInputElement, value: string): void => {
        control.focus();
        control.value = value;
        control.dispatchEvent(new Event("input", { bubbles: true }));
        expect(document.activeElement).toBe(control);
      };
      const roundField = (roundId: string, property: string) => [...host.querySelectorAll<HTMLElement>("[data-t02-input='round']")]
        .find((control) => control.dataset.t02RoundId === roundId && control.dataset.t02Property === property);
      const roundIds = () => [...host.querySelectorAll<HTMLElement>(".t02-round")].map((round) => round.dataset.t02Round!);
      const draft = <T extends HTMLInputElement>(attribute: string, owner = "") =>
        [...host.querySelectorAll<T>(`[${attribute}]`)].find((control) => control.getAttribute(attribute) === owner)!;

      // Invalid measurement creation stays local, field-associated, and focused on the first correction.
      const newPomId = draft("data-t02-new-pom-id");
      const newPomLabel = draft("data-t02-new-pom-label");
      const newPomUnit = host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!;
      const pomUnitError = host.querySelector<HTMLElement>("#project-t02-pom-unit-error")!;
      newPomUnit.value = "cm";
      newPomUnit.dispatchEvent(new Event("change", { bubbles: true }));
      expect(pomUnitError.hidden).toBe(true);
      expect(newPomUnit.hasAttribute("aria-invalid")).toBe(false);
      newPomUnit.value = "";
      newPomId.scrollIntoView = vi.fn();
      press(host.querySelector("[data-t02-action='add-definition']"));
      expectFocus(newPomId);
      expect(newPomId.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
      expect(newPomId.getAttribute("aria-invalid")).toBe("true");
      expect(newPomLabel.getAttribute("aria-invalid")).toBe("true");
      expect(newPomUnit.getAttribute("aria-invalid")).toBe("true");
      expect(newPomId.getAttribute("aria-describedby")).toBe("project-t02-pom-id-help project-t02-pom-id-error");
      expect(host.querySelector<HTMLElement>("#project-t02-pom-id-error")?.textContent).toBe("Enter a measurement ID.");
      expect(host.querySelector<HTMLElement>("#project-t02-pom-id-error")?.hidden).toBe(false);
      expect(host.querySelector<HTMLElement>("#project-t02-pom-label-error")?.textContent).toBe("Enter a measurement name.");
      expect(host.querySelector<HTMLElement>("#project-t02-pom-unit-error")?.textContent).toBe("Choose cm, mm, or in.");
      newPomId.value = "FINAL-CHEST";
      newPomId.dispatchEvent(new Event("input", { bubbles: true }));
      newPomLabel.value = "Final chest";
      newPomLabel.dispatchEvent(new Event("input", { bubbles: true }));
      newPomUnit.value = "cm";
      newPomUnit.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector<HTMLElement>("#project-t02-pom-label-error")?.hidden).toBe(true);
      expect(host.querySelector<HTMLElement>("#project-t02-pom-unit-error")?.hidden).toBe(true);
      press(host.querySelector("[data-t02-action='add-definition']"));
      expectFocus(newPomId);
      expect(newPomId.getAttribute("aria-invalid")).toBe("true");
      expect(newPomId.getAttribute("aria-describedby")).toBe("project-t02-pom-id-help project-t02-pom-id-error");
      expect(host.querySelector<HTMLElement>("#project-t02-pom-id-error")?.textContent)
        .toBe("Use a unique lowercase ID starting with a letter; use letters, numbers, periods, or hyphens.");
      newPomId.value = "final-chest";
      newPomId.dispatchEvent(new Event("input", { bubbles: true }));
      expect(newPomId.hasAttribute("aria-invalid")).toBe(false);
      expect(host.querySelector<HTMLElement>("#project-t02-pom-id-error")?.hidden).toBe(true);
      press(host.querySelector("[data-t02-action='add-definition']"));
      expect(document.activeElement).toBe(host.querySelector("[data-professional-kind='pom'][data-professional-record='final-chest'][data-professional-path='label']"));
      expect(JSON.parse(host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!.value).definitions[0].id).toBe("final-chest");

      for (const [id, label] of [["chest-width", "Chest width"], ["hip-width", "Hip width"]]) {
        draft("data-t02-new-pom-id").value = id!;
        draft("data-t02-new-pom-label").value = label!;
        draft<HTMLInputElement>("data-t02-new-pom-unit").value = "cm";
        clickT02Action(host, "add-definition");
      }
      expect(host.querySelector(".t02-validation [role='alert']")).toBeNull();
      expect(host.querySelector("[data-t02-validation]")).not.toBeNull();
      clickT03Action(host, "add-unresolved-operation");
      expect(host.querySelector(".t03-validation .t03-validation-error")).toBeNull();
      expect(host.querySelector('[data-t03-finding="UNRESOLVED"]')).not.toBeNull();
      expect(host.querySelector(".t03-reference-reconciliation")).not.toBeNull();
      const disclosureCases = [
        ["measurement check details after valid definitions", "[data-t02-check-details]"],
        ["operation findings while the unresolved detail is valid", "[data-t03-finding-details]"],
        ["pattern reference details for the supported recipe", "[data-t03-reference-details]"],
      ] as const;
      const openChecks = disclosureCases.map(([scenario, selector]) => {
        const details = host.querySelector<HTMLDetailsElement>(selector);
        expect(details, `${scenario} should be rendered`).not.toBeNull();
        return selector;
      });
      for (const selector of openChecks) host.querySelector<HTMLDetailsElement>(selector)!.open = true;
      const expectChecksOpen = (): void => {
        for (const selector of openChecks) expect(host.querySelector<HTMLDetailsElement>(selector)!.open).toBe(true);
      };
      const originalNameOrigin = host.querySelector<HTMLSelectElement>("[data-professional-kind='operations'][data-professional-path='name.status']")!;
      originalNameOrigin.focus();
      originalNameOrigin.value = "USER_DECISION";
      originalNameOrigin.dispatchEvent(new Event("change", { bubbles: true }));
      const nameOrigin = host.querySelector<HTMLSelectElement>("[data-professional-kind='operations'][data-professional-path='name.status']")!;
      const nameFact = host.querySelector<HTMLDetailsElement>("[data-professional-kind='operations'][data-professional-path='name.status']")!.closest("details")!;
      expect(document.activeElement).toBe(nameOrigin);
      expect(nameFact.open).toBe(true);
      expect(nextStop()).toBe(host.querySelector("[data-professional-kind='operations'][data-professional-path='name.value']"));
      expect(host.querySelector(".t03-validation .t03-validation-error")).not.toBeNull();
      type(host.querySelector<HTMLInputElement>("[data-professional-kind='operations'][data-professional-path='name.value']")!, "Synthetic operation name");
      type(host.querySelector<HTMLInputElement>("[data-professional-kind='operations'][data-professional-path='name.rationale']")!, "Synthetic review decision");
      expect(host.querySelector(".t03-validation .t03-validation-error")).toBeNull();
      expect(host.querySelector('[data-t03-finding="UNRESOLVED"]')).not.toBeNull();
      expectChecksOpen();
      const revisionId = workflow.snapshot.activeStyle.revisionHeadId!;
      const createRound = (label: string): void => {
        draft("data-t02-new-round-revision").value = revisionId;
        draft("data-t02-new-round-label").value = label;
        draft("data-t02-new-round-size").value = "M";
        draft("data-t02-new-round-recorder").value = "Maker";
        press(host.querySelector("[data-t02-action='add-round']"));
      };

      // Rounds: the new round's first field takes focus and the next stop stays in that round; the used form clears.
      createRound("First sample");
      const [first] = roundIds();
      expectFocus(roundField(first!, "sampleLabel"));
      expect((document.activeElement as HTMLInputElement).value).toBe("First sample");
      expect(nextStop()).toBe(roundField(first!, "sampleSizeId"));
      expect(draft("data-t02-new-round-label").value).toBe("");
      expectChecksOpen();
      draft<HTMLTextAreaElement & HTMLInputElement>("data-t02-new-observation-note", first).value = "Unsubmitted note";
      draft("data-t02-new-pom-id").value = "waist-width";
      createRound("Second sample");
      const second = roundIds()[1]!;
      expectFocus(roundField(second, "sampleLabel"));
      expect(draft("data-t02-new-observation-note", first).value).toBe("Unsubmitted note");
      expect(draft("data-t02-new-pom-id").value).toBe("waist-width");

      // Readings: focus the new reading, then the surviving neighbour, then the round's own add control.
      draft<HTMLSelectElement & HTMLInputElement>("data-t02-new-reading-pom", first).value = "chest-width";
      draft("data-t02-new-reading-value", first).value = "52.5";
      draft("data-t02-new-reading-method", first).value = "Flat tape";
      press(host.querySelector(`[data-t02-action='add-measured-reading'][data-t02-round-id='${first}']`));
      const reading = (pomId: string, property: string) => [...host.querySelectorAll<HTMLElement>("[data-t02-input='reading']")]
        .find((control) => control.dataset.t02RoundId === first && control.dataset.t02PomId === pomId && control.dataset.t02Property === property);
      expectFocus(reading("chest-width", "actualValue"));
      expect(nextStop()).toBe(reading("chest-width", "method"));
      expect(draft("data-t02-new-observation-note", first).value).toBe("Unsubmitted note");
      draft<HTMLSelectElement & HTMLInputElement>("data-t02-new-unresolved-pom", first).value = "hip-width";
      draft("data-t02-new-unresolved-reason", first).value = "Sample not yet measured";
      draft("data-t02-new-unresolved-action", first).value = "Measure the hip";
      press(host.querySelector(`[data-t02-action='add-unresolved-reading'][data-t02-round-id='${first}']`));
      expectFocus(reading("hip-width", "unresolvedReason"));
      press(host.querySelector(`[data-t02-action='remove-reading'][data-t02-pom-id='chest-width']`));
      expectFocus(reading("hip-width", "unresolvedReason"));
      expectChecksOpen();
      press(host.querySelector(`[data-t02-action='remove-reading'][data-t02-pom-id='hip-width']`));
      expectFocus(draft("data-t02-new-reading-pom", first));
      expect(host.querySelector(`[data-t02-empty-readings='${first}']`)).not.toBeNull();

      // Observations: a refused add keeps focus and drafts; removal moves to the earlier sibling, then the add control.
      const addObservation = host.querySelector(`[data-t02-action='add-observation'][data-t02-round-id='${first}']`);
      press(addObservation);
      expectFocus(addObservation);
      expect(host.querySelector("#project-manager-status")?.textContent).toContain("Choose Observed or Unresolved");
      expect(draft("data-t02-new-observation-note", first).value).toBe("Unsubmitted note");
      const observationIds: string[] = [];
      for (const note of ["Seam observed", "Hem observed"]) {
        draft<HTMLSelectElement & HTMLInputElement>("data-t02-new-observation-status", first).value = "OBSERVED";
        draft("data-t02-new-observation-note", first).value = note;
        press(host.querySelector(`[data-t02-action='add-observation'][data-t02-round-id='${first}']`));
        const status = document.activeElement as HTMLSelectElement;
        expectFocus(status);
        expect(status.dataset.t02Property).toBe("status");
        expect(status.closest(".t02-observation")!.textContent).toContain(note);
        observationIds.push(status.dataset.t02ObservationId!);
      }
      expect(draft("data-t02-new-observation-note", first).value).toBe("");
      press(host.querySelector(`[data-t02-action='remove-observation'][data-t02-observation-id='${observationIds[1]}']`));
      expectFocus(host.querySelector(`[data-t02-observation='${observationIds[0]}'] [data-t02-property='status']`));
      press(host.querySelector(`[data-t02-action='remove-observation'][data-t02-observation-id='${observationIds[0]}']`));
      expectFocus(draft("data-t02-new-observation-status", first));

      // Removing a round lands on the surviving round; removing the last returns to the create form.
      press(host.querySelector(`[data-t02-action='remove-round'][data-t02-round-id='${first}']`));
      expectFocus(roundField(second, "sampleLabel"));
      press(host.querySelector(`[data-t02-action='remove-round'][data-t02-round-id='${second}']`));
      expectFocus(draft("data-t02-new-round-revision"));
      expect(nextStop()).toBe(draft("data-t02-new-round-label"));
      expect(roundIds()).toEqual([]);
      expect(draft("data-t02-new-pom-id").value).toBe("waist-width");
      expectChecksOpen();
    } finally { state.close(); }
  }, 38_000);

  it("refreshes only the T02 check summary on typed POM edits and keeps T03 checks open across edits and full renders", async () => {
    const state = await techPackHarness();
    try {
      const { host } = state;
      host.querySelector<HTMLAnchorElement>(".project-task-link[data-project-task='specification']")!.click();
      expect(host.querySelector<HTMLElement>("[data-project-task-panel='specification']")?.hidden).toBe(false);
      const field = <T extends HTMLElement>(kind: string, record: string, path: string): T =>
        [...host.querySelectorAll<T>("input, select, textarea")].find((control) => control.dataset.professionalKind === kind
          && control.dataset.professionalRecord === record && control.dataset.professionalPath === path)!;
      const type = (control: HTMLInputElement, value: string): void => {
        control.focus();
        control.value = value;
        control.setSelectionRange(1, 1);
        control.dispatchEvent(new Event("input", { bubbles: true }));
        expect(document.activeElement).toBe(control);
        expect(control.isConnected).toBe(true);
        expect([control.value, control.selectionStart, control.selectionEnd]).toEqual([value, Math.min(1, value.length), Math.min(1, value.length)]);
      };
      host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = "chest-width";
      host.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = "Chest width";
      host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
      clickT02Action(host, "add-definition");
      const pendingPomId = host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!;
      pendingPomId.value = "hip-width";
      const fieldNodes = [...host.querySelectorAll(".t02-editor input, .t02-editor select, .t02-editor textarea")];
      host.querySelector<HTMLDetailsElement>("[data-t02-check-details]")!.open = true;
      const label = field<HTMLInputElement>("pom", "chest-width", "label");

      // Temporarily invalid: the checks pause in place, then return open once the label is valid again.
      type(label, "");
      expect(host.querySelector(".t02-validation [role='alert']")?.textContent).toContain("Fix the measurement entries to see these checks");
      expect(host.querySelector("[data-t02-check-details]")).toBeNull();
      type(label, "Chest width (finished)");
      expect(host.querySelector(".t02-validation [role='alert']")).toBeNull();
      expect(host.querySelector("[data-t02-validation-summary]")).not.toBeNull();
      expect(host.querySelector<HTMLDetailsElement>("[data-t02-check-details]")!.open).toBe(true);
      expect([...host.querySelectorAll(".t02-editor input, .t02-editor select, .t02-editor textarea")]).toEqual(fieldNodes);
      expect(pendingPomId.value).toBe("hip-width");
      expect(JSON.parse(host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!.value).definitions[0].label)
        .toBe("Chest width (finished)");

      // T03: the findings stay open while a draft edit refreshes the counts, and across the full render of an origin change.
      clickT03Action(host, "add-unresolved-operation");
      const findings = () => host.querySelector<HTMLDetailsElement>("[data-t03-finding-details]")!;
      findings().open = true;
      host.querySelector<HTMLDetailsElement>("[data-t03-reference-details]")!.open = true;
      host.querySelector<HTMLDetailsElement>("[data-professional-record-id='operation-1'] [data-professional-fact='name']")!.open = true;
      type(field<HTMLInputElement>("operations", "operation-1", "name.unresolvedReason"), "Waiting on the maker");
      expect(host.querySelector("[data-t03-validation-counts]")!.textContent).toContain("Source unknown 4");
      expect(host.querySelector('[data-t03-finding="UNRESOLVED"]')).not.toBeNull();
      expect(findings().open).toBe(true);
      const origin = field<HTMLSelectElement>("operations", "operation-1", "name.status");
      origin.focus();
      origin.value = "USER_DECISION";
      origin.dispatchEvent(new Event("change", { bubbles: true }));
      expect(document.activeElement).toBe(field("operations", "operation-1", "name.status"));
      // The empty decision pauses the counts; completing it brings them back with the findings still open.
      expect(host.querySelector(".t03-validation .t03-validation-error")).not.toBeNull();
      expect(host.querySelector("[data-t03-finding-details]")).toBeNull();
      type(field<HTMLInputElement>("operations", "operation-1", "name.value"), "Join shoulders");
      type(field<HTMLInputElement>("operations", "operation-1", "name.rationale"), "Synthetic review example");
      expect(host.querySelector("[data-t03-validation-counts]")!.textContent).toContain("Your decision 1");
      expect(host.querySelector('[data-professional-record-id="operation-1"] [data-professional-fact="name"]')?.getAttribute("data-professional-status"))
        .toBe("USER_DECISION");
      expect(findings().open).toBe(true);
      expect(host.querySelector<HTMLDetailsElement>("[data-t03-reference-details]")!.open).toBe(true);
      expect(host.querySelector<HTMLDetailsElement>("[data-t02-check-details]")!.open).toBe(true);

      // A disclosure the maker closes stays closed through the next refresh.
      findings().open = false;
      type(field<HTMLInputElement>("operations", "operation-1", "name.value"), "Join the shoulders");
      expect(findings().open).toBe(false);
    } finally { state.close(); }
  }, 20_000);

  it("keeps keyboard focus local after collection and SKU add, delete and refused delete actions", async () => {
    let allow = true;
    const state = await techPackHarness({ confirm: () => allow });
    try {
      const { host } = state;
      host.querySelector<HTMLElement>(".project-task-link[data-project-task='planning']")!.click();
      const press = (button: Element | null | undefined): void => { (button as HTMLButtonElement).focus(); (button as HTMLButtonElement).click(); };
      const expectFocus = (expected: Element | null | undefined): void => {
        expect(expected).toBeTruthy();
        expect(document.activeElement).toBe(expected);
        expect(expected!.isConnected).toBe(true);
        expect(host.querySelector(".project-collection-editor")!.contains(expected!)).toBe(true);
      };
      const controls = (selector: string, key: "ceCollectionId" | "ceSkuId", id: string) =>
        [...host.querySelectorAll<HTMLInputElement>(selector)].filter((control) => control.dataset[key] === id);
      const collectionName = (id: string) => controls("[data-ce-scope='collection'][data-ce-field='name']", "ceCollectionId", id)[0];
      const skuCode = (id: string) => controls("[data-ce-scope='sku'][data-ce-field='code']", "ceSkuId", id)[0];
      const collectionIds = () => [...host.querySelectorAll<HTMLElement>("[data-collection-action='delete-collection']")].map((button) => button.dataset.ceCollectionId!);
      const skuIds = () => [...host.querySelectorAll<HTMLElement>("[data-collection-action='delete-sku']")].map((button) => button.dataset.ceSkuId!);

      press(host.querySelector("[data-collection-action='add-collection']"));
      const [first] = collectionIds();
      expectFocus(collectionName(first!));
      press(host.querySelector("[data-collection-action='add-collection']"));
      const second = collectionIds()[1]!;
      expectFocus(collectionName(second));
      editCollectionField(host, `[data-ce-scope='collection'][data-ce-collection-id='${second}'][data-ce-field='name']`, "Sibling draft");

      const addSku = () => controls("[data-collection-action='add-sku']", "ceCollectionId", first!)[0];
      press(addSku());
      expectFocus(skuCode(skuIds()[0]!));
      press(addSku());
      const [skuOne, skuTwo] = skuIds();
      expectFocus(skuCode(skuTwo!));

      allow = false;
      const refused = controls("[data-collection-action='delete-sku']", "ceSkuId", skuOne!)[0];
      press(refused);
      expectFocus(refused);
      expect(skuIds()).toEqual([skuOne, skuTwo]);
      allow = true;
      press(refused);
      expectFocus(skuCode(skuTwo!));
      press(controls("[data-collection-action='delete-sku']", "ceSkuId", skuTwo!)[0]);
      expect(skuIds()).toEqual([]);
      expectFocus(addSku());

      press(controls("[data-collection-action='delete-collection']", "ceCollectionId", first!)[0]);
      expectFocus(collectionName(second));
      expect(collectionName(second)!.value).toBe("Sibling draft");
      press(controls("[data-collection-action='delete-collection']", "ceCollectionId", second)[0]);
      expect(collectionIds()).toEqual([]);
      expectFocus(host.querySelector("[data-collection-action='add-collection']"));
    } finally { state.close(); }
  }, 20_000);

  it("commits Advanced JSON in place so the open editor, caret, pending inputs and the clicked Save stay connected", async () => {
    const state = await techPackHarness();
    try {
      const { host, manager, workflow } = state;
      const commit = (source: HTMLTextAreaElement, value: string): void => {
        source.value = value;
        source.setSelectionRange(3, 7);
        source.dispatchEvent(new Event("input", { bubbles: true }));
        source.dispatchEvent(new Event("change", { bubbles: true }));
      };
      const expectSameEditor = (source: HTMLTextAreaElement, advanced: HTMLDetailsElement, save: HTMLButtonElement): void => {
        expect(source.isConnected && advanced.isConnected && save.isConnected).toBe(true);
        expect(advanced.open).toBe(true);
        expect(document.activeElement).toBe(source);
        expect([source.selectionStart, source.selectionEnd]).toEqual([3, 7]);
      };

      host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = "chest-width";
      host.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = "Chest width";
      host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
      clickT02Action(host, "add-definition");
      const pomAdvanced = host.querySelector<HTMLDetailsElement>("[data-t02-advanced]")!;
      pomAdvanced.open = true;
      const definitions = host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!;
      const save = host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!;
      const pendingPomId = host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!;
      pendingPomId.value = "pending-hip";
      definitions.focus();
      const pomLabel = (): HTMLInputElement | null =>
        host.querySelector<HTMLInputElement>("[data-professional-kind='pom'][data-professional-record='chest-width'][data-professional-path='label']");
      const saved = JSON.parse(definitions.value) as { definitions: { label: string }[] };

      commit(definitions, "{ broken");
      expectSameEditor(definitions, pomAdvanced, save);
      expect(definitions.value).toBe("{ broken");
      expect(host.querySelector(".t02-definitions [data-professional-repair='json']")).not.toBeNull();
      expect(pomLabel()).toBeNull();
      expect(host.querySelector(".t02-validation")?.textContent).toContain("Fix the measurement entries to see these checks");
      expect(save.disabled).toBe(true);

      commit(definitions, JSON.stringify({ ...saved, definitions: [{ ...saved.definitions[0]!, label: "Hip width" }] }, null, 2));
      expectSameEditor(definitions, pomAdvanced, save);
      expect(host.querySelector(".t02-definitions [data-professional-repair]")).toBeNull();
      expect(pomLabel()?.value).toBe("Hip width");
      expect(host.querySelector(".t02-validation")?.textContent).not.toContain("Checks are paused");
      expect(pendingPomId.isConnected && pendingPomId.value).toBe("pending-hip");
      expect(host.querySelector("[data-project-task-state='specification']")?.textContent).toBe("Unsaved specification edits");
      const statusBeforeNoop = host.querySelector("#project-manager-status")!.textContent;
      definitions.dispatchEvent(new Event("change", { bubbles: true }));
      expectSameEditor(definitions, pomAdvanced, save);
      expect(pomLabel()?.value).toBe("Hip width");
      expect(host.querySelector("#project-manager-status")!.textContent).toBe(statusBeforeNoop);

      const revision = workflow.snapshot.activeStyle.techPack.revisionNumber;
      expect(save.disabled).toBe(false);
      save.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBe(revision + 1), { timeout: 10_000 });
      manager.refresh();
      expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBe(revision + 1);
      expect(workflow.snapshot.activeStyle.techPack.pomData?.definitions.definitions.map((definition) => definition.label)).toEqual(["Hip width"]);
      expect(pomLabel()?.value).toBe("Hip width");

      const emptyAdvanced = host.querySelector<HTMLDetailsElement>("[data-t02-advanced]")!;
      emptyAdvanced.open = true;
      const emptySource = host.querySelector<HTMLTextAreaElement>("[data-t02-input='definitions']")!;
      emptySource.focus();
      commit(emptySource, JSON.stringify({ ...saved, definitions: [] }));
      expectSameEditor(emptySource, emptyAdvanced, host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!);
      expect(host.querySelector("[data-t02-empty='definitions']")).not.toBeNull();
      expect(pomLabel()).toBeNull();
      host.querySelector<HTMLButtonElement>("[data-project-action='discard-tech-pack']")!.click();
      await vi.waitFor(() => expect(pomLabel()?.value).toBe("Hip width"));

      host.querySelector<HTMLButtonElement>("[data-t03-action='add-unresolved-operation']")!.click();
      const operationAdvanced = host.querySelector<HTMLDetailsElement>("[data-t03-advanced]")!;
      operationAdvanced.open = true;
      const operations = host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!;
      const operationSave = host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!;
      operations.focus();
      const operationSet = JSON.parse(operations.value) as { operations: { id: string }[] };
      const records = (): string[] => [...host.querySelectorAll<HTMLElement>(".t03-operations [data-t03-action='remove-operation']")]
        .map((control) => control.dataset.t03OperationId!);

      commit(operations, "{ unfinished");
      expectSameEditor(operations, operationAdvanced, operationSave);
      expect(operations.value).toBe("{ unfinished");
      expect(host.querySelector(".t03-operations [data-professional-repair='json']")).not.toBeNull();
      expect(host.querySelector(".t03-validation .t03-validation-error")).not.toBeNull();
      expect(operationSave.disabled).toBe(true);

      commit(operations, JSON.stringify({ unexpected: true }));
      expectSameEditor(operations, operationAdvanced, operationSave);
      expect(host.querySelector(".t03-operations [data-professional-repair='shape']")).not.toBeNull();
      expect(records()).toEqual([]);
      expect(operationSave.disabled).toBe(true);

      const twoOperations = { ...operationSet, operations: [operationSet.operations[0]!, { ...operationSet.operations[0]!, id: "operation-2" }] };
      commit(operations, JSON.stringify(twoOperations, null, 2));
      expectSameEditor(operations, operationAdvanced, operationSave);
      expect(records()).toEqual(["operation-1", "operation-2"]);
      expect(host.querySelector(".t03-validation .t03-validation-error")).toBeNull();
      expect(host.querySelector(".t03-reference-reconciliation")).not.toBeNull();
      const operationRevision = workflow.snapshot.activeStyle.techPack.revisionNumber;
      expect(operationSave.disabled).toBe(false);
      operationSave.click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBe(operationRevision + 1), { timeout: 10_000 });
      manager.refresh();
      expect(workflow.snapshot.activeStyle.techPack.operationData?.operations.map((operation) => operation.id)).toEqual(["operation-1", "operation-2"]);
      expect(records()).toEqual(["operation-1", "operation-2"]);
    } finally { state.close(); }
  }, 30_000);

  it("moves between Project, planning and specification sections without saving, discarding or re-rendering drafts", async () => {
    const shareOutput = vi.fn(async () => null);
    const state = await techPackHarness({ getTechPackShareOutput: shareOutput });
    try {
      const { host, workflow, manager } = state;
      const initial = workflow.snapshot;
      const initialStyle = initial.activeStyle;
      expect(initialStyle.recipeId).toBe("tee");
      const sampleRevision = initial.styleRevisions.find((item) => item.revisionId === initialStyle.revisionHeadId)!;
      expect(sampleRevision.revisionNumber).toBe(1);
      const pieceId = "front";
      expect(host.querySelector(`[data-t03-component-id="${pieceId}"]`)).not.toBeNull();
      const materialId = "80000000-0000-4000-8000-000000000201";
      const bomId = "80000000-0000-4000-8000-000000000202";
      const sampleId = "80000000-0000-4000-8000-000000000203";
      const materialName = "Cotton jersey";
      const materialNameId = `material.${materialId}.name`;
      const operationId = "join-front";
      const emptyField = (fieldId: string, semanticKind: TechPackRecord["cover"]["styleCode"]["semanticKind"] = "MATERIAL_PROPERTY") =>
        ({ ...initialStyle.techPack.cover.styleCode, fieldId, semanticKind, value: null });
      const material = {
        id: materialId, category: "fabric" as const,
        name: {
          ...emptyField(materialNameId), value: materialName, provenance: "USER_CAPTURED" as const,
          method: "Entered in the maker specification", capturedBy: "Local maker", capturedAt: TIME,
          validationStatus: "VALID" as const, unresolvedReason: null, nextAction: null,
        },
        supplier: emptyField("material.supplier"), articleId: emptyField("material.article"), lotId: emptyField("material.lot"),
        composition: emptyField("material.composition"), construction: emptyField("material.construction"),
        weight: emptyField("material.weight"), usableWidth: emptyField("material.width"), finish: emptyField("material.finish"),
        color: emptyField("material.color"), directionalBehavior: emptyField("material.direction"),
        unitCost: emptyField("material.cost"), currency: emptyField("material.currency"), costBasis: emptyField("material.cost-basis"),
      };
      const pomData = emptyTechPackPomRecordSet("tee");
      const unresolved = {
        status: "UNRESOLVED" as const, value: null, unresolvedReason: "No additional source recorded.", nextAction: "Check the sample.",
      };
      const saved = await workflow.saveActiveTechPack({
        ...initialStyle.techPack, schemaVersion: 3, materials: [material],
        bomRows: [{
          id: bomId, materialId, componentRef: emptyField("bom.component", "PANEL_GEOMETRY"),
          placement: emptyField("bom.placement", "STYLE_CONTROL"), quantity: emptyField("bom.quantity"),
          quantityBasis: emptyField("bom.quantity-basis"), requiredness: emptyField("bom.required", "STYLE_CONTROL"),
        }],
        pomData: {
          ...pomData,
          definitions: {
            ...pomData.definitions,
            definitions: [{ id: "chest-width", label: "Chest width", unit: "cm", method: unresolved,
              landmarks: unresolved, tolerance: unresolved, sizeRangeSource: unresolved, gradeRuleSource: unresolved }],
          },
          sampleQaRounds: [{
            id: sampleId, targetRevisionId: sampleRevision.revisionId, targetRevisionNumber: sampleRevision.revisionNumber,
            sampleLabel: "First Tee sample", sampleSizeId: "M", recordedAt: TIME, recordedBy: "Local maker",
            readings: [{
              pomDefinitionId: "chest-width", status: "MEASURED", actualValue: 52.5, unit: "cm",
              method: "Measured flat with tape", evidenceRefs: [], unresolvedReason: null, nextAction: null,
            }], qaObservations: [],
          }],
        },
        operationData: {
          ...emptyTechPackOperationRecordSetV2("tee"),
          operations: [{
            ...unresolvedTechPackOperation(operationId),
            name: { status: "USER_DECISION", value: "Join the front", rationale: "Maker route fixture" },
            componentRefs: { status: "USER_DECISION", value: [pieceId], rationale: "Use the saved front piece" },
          }],
        },
      });
      const savedHead = saved.activeStyle.revisionHeadId!;
      expect(saved.activeStyle.techPack.revisionNumber).toBe(2);
      await workflow.beginActiveTechPackReview("Local reviewer", [materialNameId], savedHead);
      const reviewed = await workflow.reload();
      expect(reviewed.activeStyle.techPack.approval).toMatchObject({
        state: "REVIEW", revisionId: savedHead, scopeFieldIds: [materialNameId],
      });
      manager.refresh();
      const database = (workflow.repository as unknown as { readonly database: IDBDatabase }).database;
      const transactions = vi.spyOn(database, "transaction");
      const approveReview = vi.spyOn(workflow, "approveActiveTechPackReview");
      const route = document.createElement("div");
      route.className = "studio-route";
      let scrollTop = 0;
      Object.defineProperty(route, "scrollTop", { get: () => scrollTop, set: (value: number) => { scrollTop = value; } });
      document.body.append(route);
      route.append(host);
      const navigation = () => host.querySelector<HTMLElement>("nav[aria-label='Project sections']")!;
      const nav = navigation();
      const groups = [...nav.querySelectorAll<HTMLAnchorElement>(".project-task-link")];
      expect(groups.map((link) => link.textContent)).toEqual(["Project and styles", "Brand and planning", "Technical specification"]);
      const destinations = [...nav.querySelectorAll<HTMLAnchorElement>(".project-task-destinations a")];
      expect(destinations.map((link) => link.textContent)).toEqual(["Projects on this device", "Saved versions", "Brand profile",
        "Collections", "Scenarios", "Cover and materials", "Measurements", "Construction"]);
      for (const link of [...groups, ...destinations]) {
        const target = host.querySelector<HTMLElement>(link.getAttribute("href")!)!;
        expect(target.textContent!.trim().length).toBeGreaterThan(0);
      }
      const panel = (task: string) => host.querySelector<HTMLElement>(`[data-project-task-panel="${task}"]`)!;
      const visible = () => ["project", "planning", "specification"].filter((task) => !panel(task).hidden);
      const current = () => navigation().querySelector(".project-task-link[aria-current='true']")?.textContent;
      const status = (task: string) => navigation().querySelector<HTMLElement>(`[data-project-task-state="${task}"]`)!;
      expect(visible()).toEqual(["project"]);
      expect(current()).toBe("Project and styles");
      expect(status("planning").textContent).toBe("No unsaved edits");
      expect(status("specification").textContent).toBe("No unsaved edits");
      expect(panel("project").querySelector("[data-project-task-return]")).toBeNull();
      expect(host.querySelector('[data-project-task-panel="project"] .project-revision-history')).not.toBeNull();

      const visit = (label: string) => {
        const link = [...navigation().querySelectorAll<HTMLAnchorElement>(".project-task-destinations a")]
          .find((candidate) => candidate.textContent === label)!;
        const headingId = label === "Saved versions" ? "revision-history-title"
          : label === "Projects on this device" ? "project-index-title" : null;
        const target = host.querySelector<HTMLElement>(link.getAttribute("href")!)!;
        const scroll = headingId ? vi.fn() : null;
        if (headingId && scroll) {
          expect(link.getAttribute("href")).toBe(`#${headingId}`);
          expect(target).toBe(host.querySelector(`h3#${headingId}`));
          expect(target.textContent).toBe(label);
          target.scrollIntoView = scroll;
        }
        link.click();
        expect(target.closest<HTMLElement>("[data-project-task-panel]")?.hidden).toBe(false);
        if (scroll) {
          expect(visible()).toEqual(["project"]);
          expect(scroll).toHaveBeenCalledWith({ block: "start" });
          expect(target.getAttribute("tabindex")).toBe("-1");
          expect(document.activeElement).toBe(target);
        } else {
          expect(target.getAttribute("tabindex")).toBe("-1");
          expect(document.activeElement).toBe(target);
        }
        return target;
      };
      const versions = visit("Saved versions");
      const history = versions.closest(".project-revision-history")!;
      expect(history.querySelector<HTMLSelectElement>("#revision-left")?.value).toBe(savedHead);
      const materialSection = visit("Cover and materials");
      const materialInput = materialSection.querySelector<HTMLInputElement>(`[data-t01-field-id="${materialNameId}"][data-t01-field-property="value"]`)!;
      expect(materialInput.value).toBe(materialName);
      const bomMaterial = materialSection.querySelector<HTMLSelectElement>(`[data-t01-bom-row-id="${bomId}"][data-t01-bom-field="materialId"]`)!;
      expect(bomMaterial.value).toBe(materialId);
      expect(bomMaterial.selectedOptions[0]?.text).toBe("Material 1: Cotton jersey");

      const measurements = visit("Measurements");
      const sample = measurements.querySelector<HTMLElement>(`[data-t02-round="${sampleId}"]`)!;
      expect(sample.textContent).toContain("First Tee sample");
      expect(sample.textContent).toContain("Chest width (cm)");
      expect(sample.querySelector("[data-t02-target-revision]")?.getAttribute("data-t02-target-revision")).toBe(sampleRevision.revisionId);
      expect(sample.querySelector<HTMLInputElement>("[data-t02-property='actualValue']")?.value).toBe("52.5");

      const construction = visit("Construction");
      const operation = construction.querySelector<HTMLElement>(`[data-t03-operation-id="${operationId}"]`)!;
      expect(operation.querySelector("h5")?.textContent).toBe("Join the front");
      const pieceField = operation.querySelector<HTMLTextAreaElement>('[data-professional-path="componentRefs.value"]')!;
      expect(pieceField.value).toBe(pieceId);
      const pieceOption = [...operation.querySelector<HTMLSelectElement>('[data-t03-reference-picker="componentRefs"] select')!.options]
        .find((option) => option.value === pieceId);
      expect(pieceOption?.text).toBe("Piece 1: front");
      const share = panel("specification").querySelector(".project-tech-pack-share")!;
      expect(share.textContent).toContain("In review");
      const approve = share.querySelector<HTMLButtonElement>("[data-project-action='approve-tech-pack-review']")!;
      expect(approve.disabled).toBe(false);

      visit("Cover and materials");
      editT01Field(host, materialNameId, "value", "Unsaved cotton rib");
      expect(materialInput.value).toBe("Unsaved cotton rib");
      expect(approve.disabled).toBe(true);
      expect(share.querySelector("[data-tech-pack-share-stage-text]")?.textContent).toBe("Save or discard your edits first.");
      approve.click();
      expect(approveReview).not.toHaveBeenCalled();
      visit("Projects on this device");
      visit("Construction");
      visit("Cover and materials");
      expect(host.querySelector(`[data-t01-field-id="${materialNameId}"][data-t01-field-property="value"]`)).toBe(materialInput);
      expect(materialInput.value).toBe("Unsaved cotton rib");
      expect(bomMaterial.value).toBe(materialId);
      expect(bomMaterial.selectedOptions[0]?.text).toBe("Material 1: Unsaved cotton rib");
      expect(approve.disabled).toBe(true);
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(savedHead);

      expect(transactions).not.toHaveBeenCalled();
      const persisted = await workflow.repository.readActiveProject();
      expect(persisted?.activeStyle.techPack).toEqual(reviewed.activeStyle.techPack);
      expect(persisted?.activeStyle.techPack.materials[0]?.name.value).toBe(materialName);
      expect(persisted?.styleRevisions).toEqual(reviewed.styleRevisions);
      expect(persisted?.exportManifests).toEqual(reviewed.exportManifests);
      expect(shareOutput).not.toHaveBeenCalled();
      expect(transactions.mock.calls.filter(([, mode]) => mode !== undefined && mode !== "readonly")).toEqual([]);

      const pom = destinations.find((link) => link.textContent === "Measurements")!;
      const pomSection = host.querySelector<HTMLElement>("#project-destination-pom")!;
      pomSection.scrollIntoView = vi.fn();
      pom.click();
      expect(visible()).toEqual(["specification"]);
      expect(current()).toBe("Technical specification");
      expect(document.activeElement).toBe(pomSection);
      expect(pomSection.scrollIntoView).toHaveBeenCalledWith({ block: "start" });

      const operations = host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!;
      const initialRevision = workflow.snapshot.activeStyle.techPack.revisionNumber;
      operations.value = "{ unfinished operations";
      operations.dispatchEvent(new Event("input", { bubbles: true }));
      expect(host.querySelector("[data-t03-input='operations']")).toBe(operations);
      expect(status("specification").textContent).toBe("Unsaved specification edits");
      expect(status("specification").dataset.unsaved).toBe("true");
      expect(host.querySelector("[data-project-task-state='project']")).toBeNull();
      scrollTop = 640;

      const scenarios = destinations.find((link) => link.textContent === "Scenarios")!;
      scenarios.click();
      expect(visible()).toEqual(["planning"]);
      expect(document.activeElement).toBe(host.querySelector("#project-destination-scenarios"));
      expect(host.querySelector("[data-t03-input='operations']")).toBe(operations);
      expect(operations.value).toBe("{ unfinished operations");
      host.querySelector<HTMLButtonElement>('[data-brand-profile-action="add-color"]')!.click();
      await vi.waitFor(() => expect(status("planning").textContent).toBe("Unsaved: Brand profile"));
      clickCollectionAction(host, "add-collection");
      await vi.waitFor(() => expect(status("planning").textContent).toBe("Unsaved: Brand profile, Collections"));
      expect(current()).toBe("Brand and planning");
      expect(visible()).toEqual(["planning"]);
      const regrouped = [...navigation().querySelectorAll<HTMLAnchorElement>(".project-task-link")];

      navigation().scrollIntoView = vi.fn();
      host.querySelector<HTMLElement>('[data-project-task-panel="planning"] [data-project-task-return]')!.click();
      expect(navigation().scrollIntoView).toHaveBeenCalledWith({ block: "start" });
      expect(document.activeElement).toBe(regrouped[1]);
      scrollTop = 0;
      regrouped[2]!.click();
      expect(visible()).toEqual(["specification"]);
      expect(scrollTop).toBe(640);
      expect(document.activeElement).toBe(panel("specification"));
      regrouped[2]!.click();
      expect(document.activeElement).toBe(panel("specification"));

      manager.refresh();
      expect(visible()).toEqual(["specification"]);
      expect(host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!.value).toBe("{ unfinished operations");
      expect(host.querySelector<HTMLInputElement>(`[data-t01-field-id="${materialNameId}"][data-t01-field-property="value"]`)?.value)
        .toBe("Unsaved cotton rib");
      expect(host.querySelector<HTMLElement>("[data-project-task-state='planning']")!.textContent).toBe("Unsaved: Brand profile, Collections");
      expect(workflow.snapshot.activeStyle.techPack.revisionNumber).toBe(initialRevision);
      expect("brandProfile" in workflow.snapshot.project).toBe(false);

      clickT01Action(host, "add-colorway");
      expect(host.querySelector<HTMLTextAreaElement>("[data-t03-input='operations']")!.value).toBe("{ unfinished operations");
      host.querySelector<HTMLButtonElement>('[data-project-action="discard-tech-pack"]')!.click();
      await vi.waitFor(() => expect(host.querySelector("[data-project-task-state='specification']")!.textContent).toBe("No unsaved edits"));
      expect(transactions.mock.calls.filter(([, mode]) => mode !== undefined && mode !== "readonly")).toEqual([]);
      expect(shareOutput).not.toHaveBeenCalled();
      route.remove();
    } finally {
      state.close();
    }
  }, 30_000);

  it("reports unsaved scenarios in the planning section status", async () => {
    const state = await techPackHarness();
    try {
      const { host } = state;
      await saveScenarioFixtureCollection(state);
      host.querySelector<HTMLButtonElement>('[data-scenario-action="create"]')!.click();
      expect(host.querySelector("[data-project-task-state='planning']")!.textContent).toBe("Unsaved: Scenarios");
      expect(host.querySelector<HTMLElement>("[data-project-task-state='planning']")!.dataset.unsaved).toBe("true");
    } finally {
      state.close();
    }
  }, 20_000);
  it("keeps Projects sections readable on narrow screens and hides unselected sections without removing them", () => {
    const css = readFileSync("src/ui/professional-navigation.css", "utf8").replace(/\r\n/g, "\n");
    const media = (width: number) => {
      const start = css.indexOf(`@media (max-width: ${width}px) {`);
      expect(start).toBeGreaterThanOrEqual(0);
      const next = css.indexOf("\n}\n", start);
      return css.slice(start, next).replace(/\s+/g, " ");
    };
    const flat = css.replace(/\s+/g, " ");
    expect(flat).toContain(".project-task-nav > ul { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));");
    expect(flat).toContain(".project-task-panel[hidden] { display: none !important; }");
    expect(flat).toContain("min-height: 44px");
    expect(flat).toContain(".project-task-state[data-unsaved=\"true\"] { color: var(--ui-warn); font-weight: 700; }");
    expect(flat).toContain(".project-task-panel:focus-visible, .project-destination:focus-visible");
    expect(media(900)).toContain(".project-task-panel[data-project-task-panel=\"project\"]:not([hidden]) { grid-template-columns: minmax(0, 1fr); }");
    expect(media(900)).toContain("> .project-revision-history { grid-column: 1; grid-row: auto;");
    expect(media(700)).toContain(".project-task-nav > ul { grid-template-columns: minmax(0, 1fr); }");
    expect(media(700)).toContain("border-left: 0;");
    expect(css).not.toMatch(/position:\s*sticky/);
  });
});

describe("tech-pack user origins, save errors and keyboard focus", () => {
  const ids = (): (() => string) => {
    let next = 0;
    return () => `90000000-0000-4000-8000-${String(++next).padStart(12, "0")}`;
  };
  const control = (host: HTMLElement, fieldId: string, property: string) =>
    host.querySelector<HTMLInputElement>(`[data-t01-field-id="${fieldId}"][data-t01-field-property="${property}"]`)!;
  const origin = (host: HTMLElement, fieldId: string, value: string) => editT01Field(host, fieldId, "provenance", value);
  const status = (host: HTMLElement) => host.querySelector("#project-manager-status")!.textContent!;
  const row = (host: HTMLElement, fieldId: string) =>
    host.querySelector<HTMLElement>(`[data-t01-field="${fieldId}"]`)!;
  const save = (host: HTMLElement) => host.querySelector<HTMLButtonElement>("[data-project-action='save-tech-pack']")!;
  const FIELD = "cover.styleCode";

  it("records a maker-entered style code and preserves explicit attribution for another source", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      const before = Date.now();
      const input = control(host, FIELD, "value");
      input.focus();
      editT01Field(host, FIELD, "value", "TS-1");
      expect(document.activeElement).toBe(input);
      expect(control(host, FIELD, "provenance").value).toBe("USER_SELECTED");
      expect(row(host, FIELD).querySelector("details")!.open).toBe(false);
      const capturedAt = control(host, FIELD, "capturedAt").value;
      expect(control(host, FIELD, "capturedBy").value).toBe("Local user");
      expect(new Date(capturedAt).toISOString()).toBe(capturedAt);
      expect(Date.parse(capturedAt)).toBeGreaterThanOrEqual(before);
      expect(control(host, FIELD, "method").value).toBe("Entered in Cover and materials");
      expect(control(host, FIELD, "method").closest(".t01-entry")).toBeNull();
      expect(row(host, FIELD).querySelector(".t01-needs")).toBeNull();
      expect(row(host, FIELD).querySelector(":scope > .t01-unknown")).toBeNull();
      const initialRevision = workflow.snapshot.activeStyle.revisionHeadId;
      save(host).click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(initialRevision), { timeout: 10_000 });
      expect(workflow.snapshot.activeStyle.techPack.cover.styleCode).toMatchObject({
        value: "TS-1", provenance: "USER_SELECTED", method: "Entered in Cover and materials", evidenceStatus: "UNCONFIRMED",
        validationStatus: "VALID", unresolvedReason: null, nextAction: null,
      });

      await vi.waitFor(() => expect(control(host, FIELD, "provenance").disabled).toBe(false));
      row(host, FIELD).querySelector("details")!.open = true;
      control(host, FIELD, "provenance").focus();
      origin(host, FIELD, "USER_CAPTURED");
      expect(control(host, FIELD, "capturedAt").value).toBe(capturedAt);
      expect(document.activeElement).toBe(control(host, FIELD, "provenance"));
      editT01Field(host, FIELD, "method", "Typed from the order sheet");
      const revision = workflow.snapshot.activeStyle.revisionHeadId;
      save(host).click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(revision), { timeout: 10_000 });
      expect(workflow.snapshot.activeStyle.techPack.cover.styleCode).toMatchObject({
        value: "TS-1", provenance: "USER_CAPTURED", capturedBy: "Local user", capturedAt, method: "Typed from the order sheet",
      });

      // Saved attribution is a recorded fact: a later origin change leaves it.
      await vi.waitFor(() => expect(control(host, FIELD, "provenance").disabled).toBe(false));
      origin(host, FIELD, "PRESET");
      expect(control(host, FIELD, "capturedBy").value).toBe("Local user");
      expect(control(host, FIELD, "capturedAt").value).toBe(capturedAt);
    } finally {
      state.close();
    }
  }, 30_000);

  it("clears only default warnings on saved material entries with source details", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      clickT01Action(host, "add-fabric");
      const id = host.querySelector<HTMLElement>("[data-t01-material]")!.dataset.t01Material!;
      const supplier = "material." + id + ".supplier";
      const finish = "material." + id + ".finish";
      editT01Field(host, supplier, "value", "Fabric mill");
      origin(host, supplier, "SUPPLIER");
      editT01Field(host, supplier, "sourceRef", "Mill sheet");
      editT01Field(host, supplier, "evidenceRefs", "Article 11A");
      editT01Field(host, supplier, "capturedBy", "Maker");
      editT01Field(host, supplier, "capturedAt", "2026-12-31T12:00:00.000Z");
      editT01Field(host, finish, "value", "Washed");
      origin(host, finish, "USER_SELECTED");
      editT01Field(host, finish, "method", "Selected for the sample");
      editT01Field(host, finish, "unresolvedReason", "Finish differs from the sample");
      editT01Field(host, finish, "nextAction", "Check the next sample");
      save(host).click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.techPack.materials).toHaveLength(1));
      expect(workflow.snapshot.activeStyle.techPack.materials[0]).toMatchObject({
        supplier: { value: "Fabric mill", validationStatus: "VALID", unresolvedReason: null, nextAction: null, sourceRef: "Mill sheet" },
        finish: { value: "Washed", validationStatus: "INVALID", unresolvedReason: "Finish differs from the sample" },
      });
    } finally {
      state.close();
    }
  }, 20000);

  it("keeps the base size note true at every step of an edit and after saving; each named step is accepted (S1347 FIX6)", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      const F = "cover.baseSizeId";
      const IN = "in its source, evidence and validation details";
      const note = () => row(host, F).querySelector(":scope > .t01-unknown")?.textContent ?? null;
      const finding = () => [...host.querySelectorAll(".t02-findings > li")]
        .find((item) => item.textContent!.includes("Style base size"))?.textContent ?? null;
      const announcer = () => host.querySelector("#t01-note-announcer")!.textContent;
      const accepted = () => {
        expect(save(host).disabled).toBe(false);
        expect(host.querySelector("#project-manager-status")!.textContent).toBe("Unsaved changes. Save the technical specification to keep them.");
      };

      // Untouched default: "Not set", no note; Measurements names the whole path.
      expect(note()).toBeNull();
      expect(row(host, F).querySelector("[data-t01-cover-value-status='not-set']")).not.toBeNull();
      expect(finding()).toContain("No base size has been entered for this style yet.");

      // 1. Type a value (as the empty note says). The note changes at once; the input, focus and caret stay.
      const input = control(host, F, "value");
      input.focus();
      editT01Field(host, F, "value", "M");
      accepted();
      expect(control(host, F, "value")).toBe(input);
      expect(document.activeElement).toBe(input);
      expect(row(host, F).querySelector("[data-t01-cover-value-status]")).toBeNull();
      expect(note()).toBe(`This base size has no source yet. Choose where it came from in Source, add the details it asks for, then set Validation status to Valid ${IN}.`);
      expect(row(host, F).querySelector(".t01-needs")).toBeNull();
      expect(announcer()).toBe(`Base size: ${note()}`);
      expect(finding()).toContain("This base size has no source yet.");
      expect(finding()).toContain("Under Cover and materials, choose where it came from in Source");

      // Typing on in the same state redraws nothing and announces nothing new.
      const noteNode = row(host, F).querySelector(":scope > .t01-unknown");
      host.querySelector("#t01-note-announcer")!.textContent = "";
      editT01Field(host, F, "value", "L");
      editT01Field(host, F, "value", "M");
      expect(row(host, F).querySelector(":scope > .t01-unknown")).toBe(noteNode);
      expect(announcer()).toBe("");

      // 2. Choose where it came from in Source.
      origin(host, F, "USER_CAPTURED");
      accepted();
      expect(control(host, F, "capturedBy").value).toBe("Local user");
      expect(note()).toBe(`This base size still needs its Method. Say how you got it in Method, then set Validation status to Valid ${IN}.`);
      expect(announcer()).toBe(`Base size: ${note()}`);

      // 3. Say how you got it in Method.
      editT01Field(host, F, "method", "Read from the brief");
      accepted();
      expect(note()).toBe(`This base size is entered but not marked valid yet. Set Validation status to Valid ${IN}.`);
      expect(finding()).toContain("This base size is entered but not marked valid yet.");
      expect(finding()).toContain("Under Cover and materials, set its Validation status to Valid.");

      // 4. Set Validation status to Valid: nothing is left, everywhere, before saving.
      editT01Field(host, F, "validationStatus", "VALID");
      accepted();
      expect(note()).toBeNull();
      expect(announcer()).toBe("Base size: nothing more is needed here.");
      expect(finding()).toBeNull();
      expect(row(host, F).dataset.t01ValidationStatus).toBe("VALID");
      expect(row(host, F).querySelector("[data-t01-validation-text]")!.textContent).toBe("Valid");

      // 5. Save is accepted and the saved field keeps its stored reason.
      const revision = workflow.snapshot.activeStyle.revisionHeadId;
      save(host).click();
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.revisionHeadId).not.toBe(revision), { timeout: 10_000 });
      expect(workflow.snapshot.activeStyle.techPack.cover.baseSizeId).toMatchObject({
        value: "M", provenance: "USER_CAPTURED", method: "Read from the brief", validationStatus: "VALID",
        unresolvedReason: "No sourced T01 cover value exists in the source style record.",
      });
      expect(status(host)).toContain("Saved as version");
      expect(note()).toBeNull();
      expect(finding()).toBeNull();
    } finally {
      state.close();
    }
  }, 30_000);

  it("scrolls a revealed control into view, and does nothing when the control is not there", async () => {
    const state = await techPackHarness();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      const { host, manager } = state;
      const value = host.querySelector<HTMLElement>(`[data-t01-field-id="${FIELD}"][data-t01-field-property="value"]`)!;
      manager.reveal("specification", "#nothing-is-drawn-here");
      expect(scroll.mock.contexts).not.toContain(value);
      manager.reveal("specification", `[data-t01-field-id="${FIELD}"][data-t01-field-property="value"]`);
      expect(scroll.mock.contexts).toContain(value);
      expect(document.activeElement).toBe(value);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      state.close();
    }
  }, 30_000);

  it("puts Not set back where it belongs when a value is cleared, and follows a note whose wording or kind changes", async () => {
    const state = await techPackHarness();
    try {
      const { host } = state;
      const F = "cover.baseSizeId";
      const status = () => row(host, F).querySelector(":scope > [data-t01-cover-value-status]");
      const note = () => row(host, F).querySelector<HTMLElement>(":scope > .t01-unknown");
      // With a note still showing, the status goes back above it, and the note then goes.
      editT01Field(host, F, "value", "M");
      expect(status()).toBeNull();
      expect(note()).not.toBeNull();
      editT01Field(host, F, "value", "");
      expect(status()!.textContent).toBe("Not set");
      expect(note()).toBeNull();
      // With nothing else showing, it is added at the end of the row.
      editT01Field(host, F, "value", "M");
      origin(host, F, "USER_CAPTURED");
      editT01Field(host, F, "method", "Read from the brief");
      editT01Field(host, F, "validationStatus", "VALID");
      expect(note()).toBeNull();
      expect(status()).toBeNull();
      editT01Field(host, F, "value", "");
      expect(status()!.textContent).toBe("Not set");
      // A custom reason replaces the guided note: the same note keeps its place but loses the guided mark.
      editT01Field(host, F, "value", "M");
      origin(host, F, "UNRESOLVED");
      expect(note()!.hasAttribute("data-t01-guided")).toBe(true);
      const reason = note()!.getAttribute("data-t01-unresolved-reason");
      editT01Field(host, F, "unresolvedReason", "Waiting for the buyer to confirm");
      expect(note()!.hasAttribute("data-t01-guided")).toBe(false);
      expect(note()!.getAttribute("data-t01-unresolved-reason")).not.toBe(reason);
      expect(note()!.getAttribute("data-t01-unresolved-reason")).toBe("Waiting for the buyer to confirm");
    } finally {
      state.close();
    }
  }, 30_000);

  it("updates the note without a save when Evidence status changes (S1347 FIX6)", async () => {
    const state = await techPackHarness();
    try {
      const { host } = state;
      const F = "cover.baseSizeId";
      const note = () => row(host, F).querySelector(":scope > .t01-unknown")?.textContent ?? null;
      editT01Field(host, F, "value", "M");
      origin(host, F, "USER_CAPTURED");
      editT01Field(host, F, "method", "Read from the brief");
      editT01Field(host, F, "evidenceStatus", "CONFLICT");
      expect(note()).toBe("The sources for this base size disagree. Change Evidence status from Sources disagree to what you found in its source, evidence and validation details, then set Validation status to Valid.");
      expect(row(host, F).querySelector("[data-t01-evidence-text]")!.textContent).toBe("Sources disagree");
      editT01Field(host, F, "validationStatus", "VALID");
      expect(note()).toBe("The sources for this base size disagree. Change Evidence status from Sources disagree to what you found in its source, evidence and validation details.");
      editT01Field(host, F, "evidenceStatus", "USER_CONFIRMED");
      expect(note()).toBeNull();
      expect(host.querySelector("#t01-note-announcer")!.textContent).toBe("Base size: nothing more is needed here.");
    } finally {
      state.close();
    }
  }, 30_000);

  it("withdraws only the values it filled, never typed ones", async () => {
    const state = await techPackHarness();
    try {
      const { host } = state;
      const attribution = () => [control(host, FIELD, "capturedBy").value, control(host, FIELD, "capturedAt").value];
      origin(host, FIELD, "USER_SELECTED");
      origin(host, FIELD, "SUPPLIER");
      expect(attribution()).toEqual(["", ""]);

      editT01Field(host, FIELD, "capturedBy", "Maker");
      origin(host, FIELD, "USER_CAPTURED");
      expect(control(host, FIELD, "capturedBy").value).toBe("Maker");
      expect(control(host, FIELD, "capturedAt").value).not.toBe("");
      origin(host, FIELD, "UNRESOLVED");
      expect(attribution()).toEqual(["Maker", ""]);

      editT01Field(host, FIELD, "capturedBy", "");
      origin(host, FIELD, "USER_SELECTED");
      editT01Field(host, FIELD, "capturedAt", "2026-09-24T12:00:00.000Z");
      editT01Field(host, FIELD, "capturedBy", "Local user");
      origin(host, FIELD, "IMAGE_OBSERVED");
      expect(attribution()).toEqual(["Local user", "2026-09-24T12:00:00.000Z"]);

      // Discarding the draft also forgets what had been filled.
      origin(host, FIELD, "USER_SELECTED");
      host.querySelector<HTMLButtonElement>("[data-project-action='discard-tech-pack']")!.click();
      await vi.waitFor(() => expect(attribution()).toEqual(["", ""]));
    } finally {
      state.close();
    }
  }, 30_000);

  it("keeps the attribution an applied Brand Profile colour records", async () => {
    const colorId = "a5555555-5555-4555-8555-000000000005";
    const initialBrandProfile: BrandProfileRecord = {
      schemaVersion: BRAND_PROFILE_RECORD_VERSION,
      colors: [{ id: colorId, name: "Indigo", hex: "#112233" }],
      artworkAssetIds: [],
      rules: [],
    };
    const generated = [1, 2, 3, 4].map((n) => `80000000-0000-4000-8000-00000000000${n}`);
    const state = await techPackHarness({ initialBrandProfile, techPackIdFactory: () => generated.shift()!, confirm: () => true });
    try {
      const { host } = state;
      const field = "assignment.80000000-0000-4000-8000-000000000004.color";
      const apply = await prepareSavedPaletteAssignment(state, colorId, "80000000-0000-4000-8000-000000000004");
      await vi.waitFor(() => expect(control(host, field, "provenance").disabled).toBe(false));
      origin(host, field, "USER_SELECTED");
      apply.click();
      await vi.waitFor(() => expect(control(host, field, "value").value).toBe("#112233"), { timeout: 10_000 });
      await vi.waitFor(() => expect(control(host, field, "provenance").disabled).toBe(false));
      origin(host, field, "SUPPLIER");
      expect(control(host, field, "capturedBy").value).toBe("Local user");
      expect(control(host, field, "capturedAt").value).not.toBe("");
    } finally {
      state.close();
    }
  }, 30_000);

  it("names the record, field, section and time format when a save is rejected", async () => {
    const state = await techPackHarness({ techPackIdFactory: ids() });
    try {
      const { host, workflow } = state;
      const revision = workflow.snapshot.activeStyle.revisionHeadId;
      clickT01Action(host, "add-fabric");
      const material = host.querySelector<HTMLElement>("[data-t01-material]")!.dataset.t01Material!;
      const composition = `material.${material}.composition`;
      editT01Field(host, composition, "value", "Cotton");
      origin(host, composition, "USER_SELECTED");
      save(host).click();
      await vi.waitFor(() => expect(status(host)).toBe(
        "Cover and materials needs attention: Material 1, Composition. " +
        "User-entered values require actor, time and capture/selection method. Missing: method."), { timeout: 10_000 });

      editT01Field(host, composition, "method", "Read from the mill card");
      editT01Field(host, composition, "capturedAt", "today");
      await vi.waitFor(() => expect(save(host).disabled).toBe(false));
      save(host).click();
      await vi.waitFor(() => expect(status(host)).toBe(
        "Cover and materials needs attention: Material 1, Composition. Captured at needs a date and time written like 2026-11-24T16:30:00.000Z," +
        " under Source, evidence and validation details."), { timeout: 10_000 });

      editT01Field(host, composition, "capturedAt", "2026-11-24T16:30:00.000Z");
      const cost = `material.${material}.unitCost`;
      editT01Field(host, cost, "value", "4");
      editT01Field(host, cost, "unit", "USD");
      origin(host, cost, "USER_SELECTED");
      editT01Field(host, cost, "method", "Quoted");
      await vi.waitFor(() => expect(save(host).disabled).toBe(false));
      save(host).click();
      await vi.waitFor(() => expect(status(host)).toBe(
        "Cover and materials needs attention: Material 1. A material cost requires its currency and cost basis."), { timeout: 10_000 });
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(revision);
    } finally {
      state.close();
    }
  }, 30_000);

  it("takes the person to the missing source, not the capture time, when an observed value lacks its evidence", async () => {
    const state = await techPackHarness();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      const { host } = state;
      editT01Field(host, FIELD, "value", "TS-1");
      origin(host, FIELD, "SAMPLE_ACTUAL");
      editT01Field(host, FIELD, "method", "Tape on the sample");
      editT01Field(host, FIELD, "capturedBy", "Maker");
      editT01Field(host, FIELD, "capturedAt", "2026-11-24T16:30:00.000Z");
      editT01Field(host, FIELD, "sourceRef", "Sample 1");
      await vi.waitFor(() => expect(save(host).disabled).toBe(false));
      save(host).click();
      await vi.waitFor(() => expect(status(host)).toContain("Observed values require source, method, actor/time and evidence."), { timeout: 10_000 });
      const source = control(host, FIELD, "sourceRef");
      expect(document.activeElement).toBe(source);
      expect(source.getAttribute("aria-invalid")).toBe("true");
      expect(scroll).toHaveBeenCalledWith({ block: "center" });
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      state.close();
    }
  }, 30_000);

  it.each([
    ["a valid record", "Typed"],
    ["a record with its own field problem", ""],
  ])("keeps a storage failure's own message for %s", async (_name, method) => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      vi.spyOn(workflow, "saveActiveTechPack").mockRejectedValueOnce(new Error("Synthetic storage failure."));
      editT01Field(host, FIELD, "value", "TS-2");
      origin(host, FIELD, "USER_SELECTED");
      editT01Field(host, FIELD, "method", method);
      save(host).click();
      await vi.waitFor(() => expect(status(host)).toBe("Synthetic storage failure."), { timeout: 10_000 });
    } finally {
      state.close();
    }
  }, 30_000);

  it("clears the link picker when a construction draft belongs to an earlier saved revision", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      clickT03Action(host, "add-unresolved-operation");
      const editor = () => host.querySelector<HTMLTextAreaElement>("[data-t03-input=operations]")!;
      const draft = JSON.parse(editor().value);
      draft.operations[0].componentRefs = { status: "USER_DECISION", value: ["front"], rationale: "Use the front" };
      editor().value = JSON.stringify(draft);
      editor().dispatchEvent(new Event("input", { bubbles: true }));
      const picker = () => host.querySelector('[data-t03-reference-picker="componentRefs"]');
      expect(picker()).not.toBeNull();
      expect(status(host)).toContain("Unsaved changes");
      const design = workflow.snapshot.activeStyle.design;
      const prior = workflow.snapshot.activeStyle.revisionHeadId;
      const latest = await workflow.saveActiveDesign({ ...design, measurements: { ...design.measurements, length: design.measurements.length + 1 } });
      expect(latest.activeStyle.revisionHeadId).not.toBe(prior);

      draft.operations[0].componentRefs.rationale = "Keep the original reference for review";
      editor().value = JSON.stringify(draft);
      editor().dispatchEvent(new Event("input", { bubbles: true }));
      expect(picker()).toBeNull();
      expect(editor().value).toContain("Keep the original reference for review");
      expect(workflow.snapshot.activeStyle.techPack.operationData).toBeUndefined();
    } finally {
      state.close();
    }
  }, 30_000);

  it("reports a non-Error storage refusal without replacing it with a field warning", async () => {
    const state = await techPackHarness();
    try {
      const { host, workflow } = state;
      const saved = workflow.snapshot.activeStyle.revisionHeadId;
      vi.spyOn(workflow, "saveActiveTechPack")
        .mockRejectedValueOnce(new Error("Device is read-only."))
        .mockRejectedValueOnce("write interrupted");
      editT01Field(host, FIELD, "value", "TS-2");
      origin(host, FIELD, "USER_SELECTED");
      editT01Field(host, FIELD, "method", "");
      save(host).click();
      await vi.waitFor(() => expect(status(host)).toBe("Device is read-only."));
      await vi.waitFor(() => expect(save(host).disabled).toBe(false));
      save(host).click();
      await vi.waitFor(() => expect(status(host)).toBe("The style change failed. The saved project was left unchanged."));
      expect(workflow.snapshot.activeStyle.revisionHeadId).toBe(saved);
      expect(control(host, FIELD, "value").value).toBe("TS-2");
    } finally {
      state.close();
    }
  }, 30_000);

  it.each(["construction", "measurement"] as const)(
    "does not blame a material problem on the %s editor", async (editor) => {
      const state = await techPackHarness({ techPackIdFactory: ids() });
      try {
        const { host } = state;
        clickT01Action(host, "add-fabric");
        const material = host.querySelector<HTMLElement>("[data-t01-material]")!.dataset.t01Material!;
        editT01Field(host, `material.${material}.name`, "value", "Jersey");
        origin(host, `material.${material}.name`, "USER_SELECTED");
        if (editor === "construction") clickT03Action(host, "add-unresolved-operation");
        else {
          host.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")!.value = "chest-width";
          host.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")!.value = "Chest width";
          host.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")!.value = "cm";
          clickT02Action(host, "add-definition");
        }
        expect(status(host)).toBe("Cover and materials needs attention: Material 1, Name. " +
          "User-entered values require actor, time and capture/selection method. Missing: method.");
      } finally {
        state.close();
      }
    }, 30_000);

  it("moves keyboard focus to the first field of each added record", async () => {
    const state = await techPackHarness({ techPackIdFactory: ids() });
    try {
      const { host } = state;
      const focused = () => document.activeElement as HTMLElement;
      const add = (action: string, scope: ParentNode = host) => {
        const button = scope.querySelector<HTMLButtonElement>(`[data-t01-action="${action}"]`)!;
        button.focus();
        button.click();
      };
      add("add-fabric");
      expect(focused().dataset.t01MaterialField).toBe("category");
      const fabric = focused().dataset.t01MaterialId!;
      add("add-trim");
      expect(focused().dataset.t01MaterialId).not.toBe(fabric);
      expect((focused() as HTMLSelectElement).value).toBe("trim");

      host.querySelector<HTMLSelectElement>("[data-t01-new-bom-material]")!.value = fabric;
      add("add-bom-row");
      const bomRow = focused().closest<HTMLElement>("[data-t01-bom-row]")!.dataset.t01BomRow!;
      expect(focused().dataset.t01FieldId).toBe(`bom.${bomRow}.componentRef`);

      add("add-colorway");
      const colorway = focused().closest<HTMLElement>("[data-t01-colorway]")!;
      expect(focused().dataset.t01FieldId).toBe(`colorway.${colorway.dataset.t01Colorway}.name`);
      colorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-row]")!.value = bomRow;
      colorway.querySelector<HTMLSelectElement>("[data-t01-new-assignment-material]")!.value = fabric;
      add("add-assignment", colorway);
      expect(focused().dataset.t01AssignmentField).toBe("bomRowId");
      expect(focused().closest("[data-t01-assignment]")).not.toBeNull();
    } finally {
      state.close();
    }
  }, 30_000);
});

it("focuses the actual invalid specification control and leaves the persisted version unchanged", async () => {
  const state = await techPackHarness();
  const { host, workflow, manager } = state;
  // Not a maker-authored cover label: typing a value into Style code, Owner or Intended use now records the entry
  // as the maker's own (covered by the cover-entry test), so those cannot reach these validation errors from the screen.
  const field = "cover.baseSizeId";
  const selector = (key: string) => `[data-t01-field-id="${field}"][data-t01-field-property="${key}"]`;
  const control = (key: string) => host.querySelector<HTMLInputElement>(selector(key))!;
  try {
    const before = await workflow.repository.readActiveProject();
    expect(before).not.toBeNull();
    manager.reveal("specification", selector("value"));
    expect(document.activeElement).toBe(control("value"));
    const cases = [
      { edits: { value: "CODE-DRAFT" }, target: "value", words: "Unresolved fields cannot carry a value" },
      { edits: { ruleVersion: "v2" }, target: "ruleId", words: "Field rule ID and version" },
      { edits: { ruleId: "maker-rule" }, target: "ruleVersion", words: "Field rule ID and version" },
      { edits: { value: "CODE-DRAFT", provenance: "PRESET", ruleId: "maker-rule", ruleVersion: "v2" },
        target: "sourceRef", words: "Preset values require a source" },
      { edits: { evidenceStatus: "CONFLICT", validationStatus: "VALID" },
        target: "validationStatus", words: "Unresolved fields cannot be marked valid" },
      { edits: { unit: "cm" }, target: "unit", words: "Field unit is invalid for its value type" },
      { edits: { value: "CODE-DRAFT", provenance: "USER_SELECTED", evidenceStatus: "CONFLICT",
          validationStatus: "VALID", capturedBy: "Maker", capturedAt: "2026-09-24T16:00:00.000Z",
          method: "Selected in the specification" },
        target: "evidenceStatus", words: "Conflicting evidence cannot be marked valid" },
      { edits: { unresolvedReason: "" }, target: "unresolvedReason", words: "require a reason and next action" },
      { edits: { nextAction: "" }, target: "nextAction", words: "require a reason and next action" },
    ] as const;

    for (const { edits, target, words } of cases) {
      for (const [key, value] of Object.entries(edits)) editT01Field(host, field, key, value);
      const save = host.querySelector<HTMLButtonElement>("[data-t01-row-save]")!;
      expect(save.disabled).toBe(false);
      await awaitSpecificationSave(state, () => save.click());
      expect(host.querySelector("#project-manager-status")?.textContent).toContain(words);
      expect(control(target).getAttribute("aria-invalid")).toBe("true");
      expect(control(target).getAttribute("aria-describedby")).toBe("project-manager-status");
      expect(document.activeElement).toBe(control(target));
      for (const [key, value] of Object.entries(edits)) expect(control(key).value).toBe(value);
      expect((await workflow.repository.readActiveProject())!.activeStyle).toEqual(before!.activeStyle);
      host.querySelector<HTMLButtonElement>("[data-project-action='discard-tech-pack']")!.click();
      await vi.waitFor(() => expect(host.querySelector("#project-manager-status")?.textContent).toContain("Discarded"));
    }

    state.setUnsavedChanges(true);
    manager.refresh();
    expect(host.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!.disabled).toBe(true);
    manager.reveal("project", "[data-project-action='freeze-outputs']");
    const reason = host.querySelector<HTMLElement>("#project-freeze-guidance")!;
    expect(reason.textContent).toBe("Save your style first.");
    expect(document.activeElement).toBe(reason);
  } finally {
    state.close();
  }
}, 60_000);
