// Shared jsdom setup, lifecycle hooks and helpers for the partitioned app test files.
// Mechanically extracted from the former single src/ui/app.test.ts; each importing test file
// evaluates this module in its own isolated worker, so the hooks register per file.
import { vi, beforeEach, afterEach } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import { createHash, webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
  exportablePieces,
  applySelectedCaptureValue,
  captureSessionForRecipe,
  captureSessionMatchesRecipe,
  type CaptureDraft,
  guidedCaptureStageBlocker,
  guidedCaptureFieldId,
  materialSnapshotFromExistingState,
  mountApp,
  unmountApp,
  serializeCaptureDrafts,
  renderSemanticEditorPiece,
  resolveSemanticEditorRole,
  selectedSizeLabel,
  renderForCaptureSession,
  semanticEditorHandles,
  semanticEditorPieceForRole,
  semanticSizeStepFor,
  stageBlockerFromNote,
  withSemanticEditorPiece,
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
} from "./app";
import { openProjectWorkflow } from "./project-workflow";
import { customOneSizeSpecMarkup, inspectionMarkup } from "./view";
import { isCustomOneSizeStyle } from "./project-records";
import { materializeCustomSizeDesign } from "./custom-size-materialization";
import * as gradePlanContext from "./grade-plan-context";
import * as gradePlan from "./grade-plan";
import type { ArtworkAssetStore, StoredArtworkAsset } from "../surface/artwork-store";
import type { InspectedArtworkFile } from "../surface/artwork-file";
import { ARTWORK_CATALOG } from "../surface/artwork-library/catalog";
import { GARMENTS, STANDARD_M, STRETCH_FABRICS, TANK, draftTshirt, gradeRun, notchesForRecipeOptions, rolePiece, type GarmentOptions, type GarmentRecipe } from "../drafting";
import { TANK_N04_ENTRY_ID, TANK_N05_ENTRY_ID, TANK_N05_PROFILE_ROUTE_KEY, TANK_N06_ENTRY_ID, TANK_N06_PROFILE_ROUTE_KEY, TANK_N07_ENTRY_ID,
  TANK_N08_ENTRY_ID, TANK_N08_PROFILE_ROUTE_KEY, TANK_N08_SHELF_DROP_OPTION_ID,
  TANK_RACERBACK_BACK_CUT_IN_OPTION_ID, TANK_RACERBACK_ENTRY_ID,
  TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID } from "../drafting/tank";
import { blockPieces } from "../drafting/block";
import { edgeLength, pieceEdge, type Piece } from "../drafting/piece";
import { exportA0Pdf, exportDxf, exportPrintPdf, exportSvg } from "../export";
import { teeNeckbandSettings, teeNeckbandTemplateSvg } from "../drafting/tshirt";
import * as teeDrafting from "../drafting/tshirt";
import * as editEngine from "../edit";
import * as semanticEditEngine from "../edit/semantic-edit";
import { pieceHandles, editorViewBox } from "../edit";
import { loadJourney, tutorialMarkup } from "./journey";
import { applyTutorialFoundation } from "./enhancements/foundation/tutorial-foundation";
import { DEFAULT_APPEARANCE } from "./appearance";
import { DEFAULT_WORKSPACE, saveRecoveryToStorage, saveToStorage } from "./persist";
import { STARTER_REGISTRY, starterOriginForEntry } from "./starter-registry";
import { currentFieldObservation, getCaptureFieldDefinitions, getFieldDefinition, getFieldDefinitions } from "./field-provenance";
import { createDxfInterchangePackage } from "../export/dxf-interchange-package";
import {
  assessCaptureField,
  addCaptureReadingForField,
  createMeasurementCaptureSession,
  selectCaptureReading,
} from "./measurement-capture";
import * as measurementHelp from "./measurement-help";
import { PATTERN_MEASUREMENT_MAP, type PatternMeasurementDefinition, type PatternMeasurementField } from "./pattern-measurements";
import { EMPTY_TRANSFORM } from "../surface/placement";
import { surfaceAdd, surfaceKey } from "../surface/store";
import { createProductionPackOutputs, PRODUCTION_PACK_ARCHIVE_LIMIT } from "./tech-pack-output";
import { parseTechPackPomRecordSet } from "./tech-pack-sample-qa-records";
import type { TechPackRecord } from "./tech-pack-records";
import * as productionPackOutput from "./tech-pack-output";

const mutablePatternMeasurementMap = PATTERN_MEASUREMENT_MAP as unknown as
  Record<string, Record<string, PatternMeasurementDefinition>>;

function visiblePdfText(pdf: string): string {
  const streams = [...pdf.matchAll(/>>\nstream\n([\s\S]*?)\nendstream/g)].map((match) => match[1]!);
  return streams.flatMap((stream) =>
    [...stream.matchAll(/\(((?:[^()\\]|\\.)*)\) Tj/g)].map((match) => match[1]!.replace(/\\(.)/g, "$1")),
  ).join(" ");
}

function mount(options: Parameters<typeof mountApp>[1] = {}): HTMLDivElement {
  const root = document.createElement("div");
  mountApp(root, options);
  mountedRoots.add(root);
  return root;
}

type TrackedWindowListener = {
  readonly type: string;
  readonly listener: EventListenerOrEventListenerObject;
  readonly options?: boolean | AddEventListenerOptions;
};

const mountedRoots = new Set<HTMLDivElement>();
const trackedWindowListeners: TrackedWindowListener[] = [];
const addNativeWindowListener = window.addEventListener.bind(window);
const removeNativeWindowListener = window.removeEventListener.bind(window);

function invokeTrackedWindowListener(type: string, event: Event): void {
  const entry = trackedWindowListeners.find((candidate) => candidate.type === type);
  if (!entry) throw new Error(`No tracked ${type} window listener`);
  if (typeof entry.listener === "function") entry.listener.call(window, event);
  else entry.listener.handleEvent(event);
}

beforeEach(() => {
  trackedWindowListeners.length = 0;
  vi.spyOn(window, "addEventListener").mockImplementation((type, listener, options) => {
    trackedWindowListeners.push({ type, listener, options });
    addNativeWindowListener(type, listener, options);
  });
});

afterEach(() => {
  unmountApp();
  for (const { type, listener, options } of trackedWindowListeners) {
    removeNativeWindowListener(type, listener, options);
  }
  trackedWindowListeners.length = 0;
  for (const root of mountedRoots) root.remove();
  mountedRoots.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const viewBox = (root: HTMLElement): string =>
  root.querySelector("#canvas-host svg")!.getAttribute("viewBox")!;
const clickId = (root: HTMLElement, id: string): void => {
  root.querySelector<HTMLElement>(`#${id}`)!.click();
  // A template card previews first; applying it is the explicit second step.
  if (id.startsWith("starter-")) root.querySelector<HTMLButtonElement>("#template-apply")?.click();
};
const clickIfPresent = (root: HTMLElement, id: string): void => {
  root.querySelector<HTMLElement>(`#${id}`)?.click();
};
/** Navigate the real reviewed path used by export-writer tests. */
const reachExportStage = (root: HTMLElement): void => {
  clickIfPresent(root, "welcome-start");
  clickId(root, "journey-step-fit");
  clickId(root, "journey-next"); // accept the current Style choices → Check
  clickId(root, "journey-next"); // reviewed Check → Export
};

async function addSyntheticNumericQaAndScopedReview(
  workflow: Awaited<ReturnType<typeof openProjectWorkflow>>,
): Promise<void> {
  const initial = workflow.snapshot;
  const recipeId = initial.activeStyle.recipeId;
  if (recipeId !== "tee" && recipeId !== "woven-shirt") throw new Error(`Unsupported test recipe ${recipeId}`);
  const targetRevision = initial.styleRevisions.find((revision) => revision.revisionId === initial.activeStyle.revisionHeadId)!;
  const pomData = parseTechPackPomRecordSet({
    schemaVersion: 1,
    definitions: {
      schemaVersion: 1,
      recipeId,
      definitions: [{
        id: "synthetic.finished-chest",
        label: "Synthetic finished chest width",
        method: { status: "UNRESOLVED", value: null, unresolvedReason: "Synthetic fixture only.", nextAction: "Replace with an identified construction source." },
        landmarks: { status: "UNRESOLVED", value: null, unresolvedReason: "Synthetic fixture only.", nextAction: "Record reviewed measurement landmarks." },
        unit: "cm",
        tolerance: { status: "UNRESOLVED", value: null, unresolvedReason: "Synthetic fixture only.", nextAction: "Review a sourced tolerance." },
        sizeRangeSource: { status: "UNRESOLVED", value: null, unresolvedReason: "Synthetic fixture only.", nextAction: "Attach a reviewed size range." },
        gradeRuleSource: { status: "UNRESOLVED", value: null, unresolvedReason: "Synthetic fixture only.", nextAction: "Attach a versioned grade rule." },
      }],
    },
    sampleQaRounds: [{
      id: "20000000-0000-4000-8000-000000000017",
      targetRevisionId: targetRevision.revisionId,
      targetRevisionNumber: targetRevision.revisionNumber,
      sampleLabel: "Synthetic sample; no physical garment",
      sampleSizeId: "M",
      recordedAt: "2026-10-13T09:00:00.000Z",
      recordedBy: "S777 synthetic fixture",
      readings: [{
        pomDefinitionId: "synthetic.finished-chest",
        status: "MEASURED",
        actualValue: 52.25,
        unit: "cm",
        method: "Synthetic numeric value for import review only.",
        evidenceRefs: ["S777 synthetic fixture"],
        unresolvedReason: null,
        nextAction: null,
      }],
      qaObservations: [],
    }],
  }, recipeId);
  if (!pomData.ok) throw new Error(pomData.error);
  const numericRecord = await workflow.saveActiveTechPack({
    ...initial.activeStyle.techPack,
    schemaVersion: 2,
    pomData: pomData.value,
  } as TechPackRecord);
  const reviewedPack = {
    ...numericRecord.activeStyle.techPack,
    approval: {
      state: "REVIEW" as const,
      revisionId: numericRecord.activeStyle.revisionHeadId,
      scopeFieldIds: [numericRecord.activeStyle.techPack.cover.styleName.fieldId],
      changedBy: "S777 synthetic reviewer",
      changedAt: "2026-10-13T09:05:00.000Z",
      manifestId: null,
    },
  };
  const internals = workflow as unknown as { loaded: typeof numericRecord };
  internals.loaded = {
    ...numericRecord,
    activeStyle: { ...numericRecord.activeStyle, techPack: reviewedPack },
    styles: numericRecord.styles.map((style) => style.id === numericRecord.activeStyle.id
      ? { ...style, techPack: reviewedPack }
      : style),
  };
  await workflow.saveActiveDesign(numericRecord.activeStyle.design);
}

async function syntheticChangedPack(
  workflow: Awaited<ReturnType<typeof openProjectWorkflow>>,
  options: { readonly invalidSampleTarget?: boolean } = {},
): Promise<Uint8Array> {
  const loaded = workflow.snapshot;
  const revision = loaded.styleRevisions.find((item) => item.revisionId === loaded.activeStyle.revisionHeadId)!;
  if (revision.payload.payloadVersion !== 2) throw new Error("The S777 fixture requires a current style revision.");
  const outputs = await createProductionPackOutputs({
    record: loaded.activeStyle.techPack,
    revision,
    currentHeadRevisionId: revision.revisionId,
    preset: "complete-pack",
    attachments: [],
    crypto: webcrypto as unknown as Crypto,
  });
  const entries = unzipSync(outputs.archiveBytes);
  const record = JSON.parse(strFromU8(entries["records/tech-pack.json"]!)) as {
    pomData?: { sampleQaRounds: { targetRevisionId: string; readings: { actualValue: number }[] }[] };
  };
  const reading = record.pomData?.sampleQaRounds[0]?.readings[0];
  if (!reading) throw new Error("The synthetic numeric QA reading is missing from the exported record.");
  reading.actualValue = 52.375;
  if (options.invalidSampleTarget) {
    const round = record.pomData!.sampleQaRounds[0]!;
    round.targetRevisionId = "99999999-9999-4999-8999-999999999999";
  }
  entries["records/tech-pack.json"] = strToU8(JSON.stringify(record));
  return zipSync(entries);
}

function selectTechPackImport(
  root: HTMLElement,
  fileName: string,
  bytes: Uint8Array,
  reportedSize = bytes.byteLength,
  readFile?: () => Promise<ArrayBuffer>,
): void {
  const input = root.querySelector<HTMLInputElement>("[data-production-pack-import-file]")!;
  const file = {
    name: fileName,
    size: reportedSize,
    arrayBuffer: readFile ?? (async () => bytes.slice().buffer as ArrayBuffer),
  } as File;
  Object.defineProperty(input, "files", { configurable: true, value: [file] as unknown as FileList });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function deferredS777<T>(): {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function memoryArtworkStore(): {
  readonly store: ArtworkAssetStore;
  readonly records: Map<string, StoredArtworkAsset>;
  setFailWrites(value: boolean): void;
} {
  const records = new Map<string, StoredArtworkAsset>();
  let failWrites = false;
  return {
    records,
    setFailWrites: (value) => { failWrites = value; },
    store: {
      put: vi.fn(async (asset) => {
        if (failWrites) throw new Error("profile is read-only");
        records.set(asset.assetId, asset);
      }),
      get: vi.fn(async (assetId) => records.get(assetId) ?? null),
      remove: vi.fn(async (assetId) => { records.delete(assetId); }),
    },
  };
}

function makeFileList(files: readonly (File | undefined)[], length = files.length): FileList {
  return { 0: files[0], length, item: (index: number) => files[index] ?? null } as unknown as FileList;
}

function setFileList(input: HTMLInputElement, files: readonly (File | undefined)[], length = files.length): void {
  Object.defineProperty(input, "files", {
    configurable: true,
    value: makeFileList(files, length),
  });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function setFileInput(input: HTMLInputElement, selected: File): void {
  setFileList(input, [selected]);
}

function dispatchArtworkDrop(
  target: HTMLElement,
  files?: readonly (File | undefined)[],
  length = files?.length ?? 0,
): Event {
  const event = new Event("drop", { bubbles: true, cancelable: true });
  if (files) Object.defineProperty(event, "dataTransfer", { value: { files: makeFileList(files, length) } });
  target.dispatchEvent(event);
  return event;
}

function dispatchArtworkDrag(target: Node, type: "dragover" | "dragleave", relatedTarget?: EventTarget | null): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  if (type === "dragleave" && relatedTarget !== undefined) {
    Object.defineProperty(event, "relatedTarget", { value: relatedTarget });
  }
  target.dispatchEvent(event);
  return event;
}

function deferred<T>(): { promise: Promise<T>; resolve(value: T): void; reject(error: unknown): void } {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function inspectedArtwork(file: File, includeDimensions = true): InspectedArtworkFile {
  return {
    name: file.name,
    mimeType: "image/png",
    blob: new Blob(["already validated test artwork"], { type: "image/png" }),
    ...(includeDimensions ? { widthPx: 800, heightPx: 600 } : {}),
  };
}

export {
  NodeBlob,
  createHash,
  webcrypto,
  IDBFactory,
  exportablePieces,
  applySelectedCaptureValue,
  captureSessionForRecipe,
  captureSessionMatchesRecipe,
  guidedCaptureStageBlocker,
  guidedCaptureFieldId,
  materialSnapshotFromExistingState,
  mountApp,
  unmountApp,
  serializeCaptureDrafts,
  renderSemanticEditorPiece,
  resolveSemanticEditorRole,
  selectedSizeLabel,
  renderForCaptureSession,
  semanticEditorHandles,
  semanticEditorPieceForRole,
  semanticSizeStepFor,
  stageBlockerFromNote,
  withSemanticEditorPiece,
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
  customOneSizeSpecMarkup,
  inspectionMarkup,
  isCustomOneSizeStyle,
  materializeCustomSizeDesign,
  gradePlanContext,
  gradePlan,
  ARTWORK_CATALOG,
  GARMENTS,
  STANDARD_M,
  STRETCH_FABRICS,
  TANK,
  draftTshirt,
  gradeRun,
  notchesForRecipeOptions,
  rolePiece,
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
  edgeLength,
  pieceEdge,
  exportA0Pdf,
  exportDxf,
  exportPrintPdf,
  exportSvg,
  teeNeckbandSettings,
  teeNeckbandTemplateSvg,
  teeDrafting,
  editEngine,
  semanticEditEngine,
  pieceHandles,
  editorViewBox,
  loadJourney,
  tutorialMarkup,
  applyTutorialFoundation,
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
  createDxfInterchangePackage,
  assessCaptureField,
  addCaptureReadingForField,
  createMeasurementCaptureSession,
  selectCaptureReading,
  measurementHelp,
  EMPTY_TRANSFORM,
  surfaceAdd,
  surfaceKey,
  PRODUCTION_PACK_ARCHIVE_LIMIT,
  productionPackOutput,
  mutablePatternMeasurementMap,
  visiblePdfText,
  mount,
  mountedRoots,
  invokeTrackedWindowListener,
  viewBox,
  clickId,
  clickIfPresent,
  reachExportStage,
  addSyntheticNumericQaAndScopedReview,
  syntheticChangedPack,
  selectTechPackImport,
  deferredS777,
  memoryArtworkStore,
  setFileList,
  setFileInput,
  dispatchArtworkDrop,
  dispatchArtworkDrag,
  deferred,
  inspectedArtwork,
};
export type {
  CaptureDraft,
  StoredArtworkAsset,
  InspectedArtworkFile,
  GarmentOptions,
  GarmentRecipe,
  Piece,
  PatternMeasurementDefinition,
  PatternMeasurementField,
};
