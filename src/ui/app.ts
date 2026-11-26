// The thin DOM glue: mount the shell, then on every measurement (or fabric)
// change re-draft, re-render the canvas, garment, guidance, and style. All real
// logic lives in the pure modules.
import { activateModalFocus } from "./modal-focus";
import { G04_TECHNICAL_FLAT_MAPPINGS } from "../render/technical-flat-mapping";

import { Measurements, STANDARD_M, Piece, STRETCH_FABRICS, fabricEaseNote, GarmentOptionsByRecipe, GarmentOptions, JeansOptions, defaultGarmentOptions, garmentOptionsForStyle, optionAppliesToStarterEntry, wovenHipStationY, wovenShirtBodyHalfWidths, wovenShirtHipStationY, withModeledPomLabels, pomsForRecipeOptions, notchesForRecipeOptions, piecesForRecipeBlock, recipeA0OverflowEnabled, optionalOptionStatusMessage, optionalOptionActionLabel, draftJeansWithGuidance, jeansSizeRunWithGuidance, dartOf, lineMark } from "../drafting";
import { gradeRecipeRun, gradeMeasurements, draftRecipeAtSize, draftRecipeReviewAtSize, specSheet, GARMENTS, GarmentRecipe, garmentByName, garmentForConstruction } from "../drafting";
import { block, blockPieces } from "../drafting";
import { grainlineMarkSegments, resolveGrainline } from "../render/notch";
import { teeNeckbandTechPackOptions, teeVBandTechPackOptions } from "../drafting/vneck-band-output";
import {
  TEE_NECKBAND_OPTIONS,
  TEE_SCOOP_NECK_DROP_OPTION_ID,
  TEE_V_NECK_DROP_OPTION_ID,
  hasConflictingTeeNecklineOptions,
  isTeeScoopNeckActive,
  isTeeVNeckActive,
  teeNeckbandSettings,
  fittedScoopNeckbandTemplateSvg,
  teeNeckbandTemplateSvg,
  teeVNeckbandTemplateSvg,
  type TeeConstruction,
} from "../drafting/tshirt";
import { wovenShirtAllowances } from "../drafting/shirt";
import type { AllowanceSpec } from "../drafting/allowance";
import { exportSvg, exportDxf, exportPrintPdf, exportTechPackV2, exportTechPackV2ForGradePlan, exportTechPackV2ForSelectedSize, exportProjectorSvg, exportA0Pdf, a0OversizedPieceNames, exportSurfaceSheet, flattenPiece, nestPieces, gradedMarker, gradedMarkerForRun, createDxfInterchangePackage, auditDxfInterchangeRoundTrip } from "../export";
import { renderBlueprint, renderGarment, renderCrewneckFigure, renderNest, renderFabricNest, renderEditor, renderBody, renderBodyPair, renderSkirtGarment, renderSkirtBody, renderTrouserGarment, renderTrouserBody, renderTrouserBodyPair, renderTrouserSide, renderShortsGarment, renderShortsBody, renderShortsBodyPair, renderShortsSide, renderJoggerGarment, renderJoggerBody, renderJoggerBodyPair, renderSideCroquis, DEFAULT_FABRIC } from "../render";
import { renderHoodieBody, renderHoodieBodyPair, renderHoodieGarment } from "../render";
import { renderJeansBody, renderJeansBodyPair, renderJeansAssembled } from "../render";
import { moveHandle, nearestHandle, editorViewBox, viewboxPointToCm, Handle } from "../edit";
import {
  appendSemanticEditOperations,
  createAnchorMoveOperation,
  emptySemanticEditDocument,
  evaluateSemanticEditDocument,
  inspectSemanticEditCandidate,
  requireSemanticEditEvaluation,
  requireSemanticEditSize,
  rebaseSemanticEditDocument,
  replaySemanticEditsForDrafts,
  redoSemanticEdit,
  semanticAnchorCatalog,
  semanticEditSourceFingerprint,
  undoSemanticEdit,
  type SemanticEditDocument,
  type SemanticEditEvaluation,
  type SemanticEditIssue,
  type SemanticEditSourceInputs,
} from "../edit/semantic-edit";
import type { Block } from "../drafting/block";
import { UI_CANVAS, UI_INLINE, UI_THEME } from "./ui-theme";
import { guide, Note } from "../guidance";
import { garmentReport, implausibleFields } from "../guidance";
import { surfaceGuidance } from "../guidance/surface-notes";
import { availableLengthError, bufferError } from "../export/nesting-intelligence";
import { matchStyle, styleNames } from "../style";
import { FIELDS, applyChange, inputError, numericRangePosition, numericRangeState, stepNumericValue } from "./controls";
import { appShellMarkup, controlsMarkup, fieldHistoryDialogContent, fieldObservationSummary, guidanceMarkup, styleMarkup, surfaceMarkup, artworkLibraryResultsMarkup, nestIntelReadout, specTableMarkup, customOneSizeSpecMarkup, checkMarkup, semanticEditorHintMarkup, editorHandleControlsMarkup, inspectionMarkup, patternAnnotationKeyMarkup, BodyCroquisView, type ArtworkLibraryPanelData } from "./view";
import { mountPhoneWorkspace, type PhoneWorkspaceHandle } from "./phone-workspace";
import { mountReviewNotesWorkspace, type ReviewNotesWorkspace } from "./review-notes-workspace";
import { buildReviewNotesContext } from "./review-notes-context";
import type { ReviewNotesStoreOptions } from "./review-notes-store";
import { mountMeasurementRail, type MeasurementRail } from "./measurement-rail";
import { mountNarrowWorkspace, type NarrowWorkspaceController } from "./narrow-workspace";
import "./narrow-workspace.css";
import "./tech-pack-reader.css";
import { mountStudioNavigation } from "./studio-navigation";
import { mountFlatReading } from "./flat-reading";
import { mountViewMenu } from "./view-menu";
import "./enhancements/inspection/inspection-toolbar.css";
import { applyInspectionToolbarCandidate } from "./enhancements/inspection/inspection-toolbar";
import { a0ExportStatus } from "./a0-export-status";
import { saveToStorage, loadFromStorage, readFromStorage, serialize, deserialize, DEFAULT_WORKSPACE, defaultStretchFabricForGarment, Workspace, SaveFile, RecoveryFile, readRecoveryFromStorage, saveRecoveryToStorage, clearRecoveryFromStorage } from "./persist";
import { starterOptionDefinitions, FITTED_CAP_SLEEVE_LENGTH_LABEL, FITTED_SLEEVE_LENGTH_BELOW_CAP_BASE_LABEL, POLO_BAND_COLLAR_ENTRY_ID, POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID, POLO_CLASSIC_LONG_SLEEVE_LENGTH_LABEL, POLO_CLASSIC_TWO_BUTTON_ENTRY_ID, POLO_CROPPED_ENTRY_ID, POLO_LONGLINE_ENTRY_ID, POLO_LOW_EASE_ENTRY_ID, POLO_RELAXED_ENTRY_ID, POLO_ZIP_PLACKET_ENTRY_ID, TROUSER_BARREL_LEG_ENTRY_ID, TROUSER_BOOTCUT_ENTRY_ID, TROUSER_CARGO_ENTRY_ID, TROUSER_CLASSIC_STRAIGHT_ENTRY_ID, TROUSER_PLEATED_FRONT_ENTRY_ID, TROUSER_ELASTIC_PULLON_ENTRY_ID, TROUSER_TAPERED_ENTRY_ID, TROUSER_WIDE_LEG_ENTRY_ID, WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID, WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID, WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID, WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID, WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_ENTRY_ID, WOVEN_SHIRT_TUNIC_LONGLINE_ENTRY_ID, starterControlError, starterEntryById, starterMeasurementFields, starterOriginForEntry, type StarterOrigin, starterRouteOptions } from "./starter-registry";
import { TROUSER_BARREL_BOW_OPTION, TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY, TROUSER_BOOTCUT_PROFILE_ROUTE_KEY, TROUSER_CARGO_PROFILE_ROUTE_KEY, TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY, TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY, TROUSER_TAPERED_PROFILE_ROUTE_KEY, TROUSER_OPTION_DEFINITIONS } from "../drafting/trouser-contract";
import { poloBandCollarRecipeForOutput, poloClassicLongSleeveRecipeForOutput, poloCroppedRecipeForOutput, poloLonglineRecipeForOutput, poloLowEaseRecipeForOutput, poloRelaxedRecipeForOutput, poloZipPlacketRecipeForOutput } from "./polo-starter-output";
import { DEFAULT_POLO_OPTIONS, POLO_BAND_COLLAR_PROFILE_OPTION_ID, POLO_ZIPPER_CLOSURE_PROFILE_OPTION_ID } from "../drafting/polo";
import { FITTED_CAP_SLEEVE_ENTRY_ID, FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID } from "../drafting/fitted";
import { TANK_N04_ENTRY_ID, TANK_N05_ENTRY_ID, TANK_N06_ENTRY_ID, TANK_N07_ENTRY_ID, TANK_N08_ENTRY_ID, TANK_N08_PROFILE_ROUTE_KEY, TANK_N08_SHELF_DROP_OPTION_ID, TANK_RACERBACK_BACK_CUT_IN_OPTION_ID, TANK_RACERBACK_ENTRY_ID, TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID, tankN06ArmholeLengthNote, tankNotchesForOptions, tankRacerbackControlOffsetCm } from "../drafting/tank";
import { SKIRT_A_LINE_ENTRY_ID, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, SKIRT_PENCIL_ENTRY_ID, SKIRT_PENCIL_HEM_TAPER_OPTION_ID, SKIRT_GATHERED_ENTRY_ID, SKIRT_GATHER_RATIO_OPTION_ID, SKIRT_CASING_DEPTH_OPTION_ID, SKIRT_BOX_PLEAT_ENTRY_ID, SKIRT_BOX_PLEAT_COUNT_OPTION_ID, SKIRT_BOX_PLEAT_SPACING_OPTION_ID, SKIRT_TIERED_ENTRY_ID, SKIRT_TIER_COUNT_OPTION_ID, SKIRT_TIER_GATHER_RATIO_OPTION_ID, SKIRT_WRAP_ENTRY_ID, SKIRT_WRAP_OVERLAP_OPTION_ID, SKIRT_WRAP_FACING_WIDTH_OPTION_ID, SKIRT_CIRCLE_ENTRY_ID, SKIRT_BIAS_CUT_ENTRY_ID, SKIRT_BIAS_CUT_PROFILE_ROUTE_KEY, biasCutSkirtNotches } from "../drafting/skirt";
import { guidedCapturePresetForEntry } from "./guided-capture-preset";
import { Appearance, APPEARANCE_TEXTURES, DEFAULT_APPEARANCE, applyAppearanceToSvg, hexToHsl, hslToHex, normalizeHex } from "./appearance";
import { emptyHistory, recordHistory, redoHistory, undoHistory, HistoryState } from "./history";
import { EMPTY_TRANSFORM, placementError, type ArtworkPlacement } from "../surface/placement";
import {
  ARTWORK_CATALOG,
  artworkSourceReferenceText,
  type ArtworkCatalogRecord,
  type ArtworkCategory,
  type ArtworkGarmentFamily,
  type ArtworkPieceRoleGroup,
  type ArtworkPrintUse,
} from "../surface/artwork-library/catalog";
import { assessArtworkUse, searchArtworkCatalog, type ArtworkCatalogFilters } from "../surface/artwork-library/search";
import { artworkCorners, boundingBox } from "../surface/transform";
import { overlayItem, surfaceOverlay } from "../render/surface-overlay";
import {
  nextZOrder, surfaceAdd, surfaceKey, surfaceList, surfacePlaceable, surfaceRemoveAt, surfaceSetAt,
  type SurfaceBook,
} from "../surface/store";
import { pieceFrames } from "../surface/piece-frames";
import { patternMeasurementDefinition, type PatternMeasurementField } from "./pattern-measurements";
import { describeFieldArtifactImpact, getFieldArtifactDependency, type FieldArtifactDependency } from "./artifact-dependencies";
import { inspectArtworkFile, type InspectedArtworkFile } from "../surface/artwork-file";
import { createDxfInterchangePanel, requireDxfInterchangeSourceBlock } from "./dxf-interchange-panel";
import {
  createElectronArtworkStore, createIndexedDbArtworkStore, createUnavailableArtworkStore,
  isLocalArtworkAssetId, loadArtworkAsset, storeArtworkFile,
  type ArtworkAssetBridge, type ArtworkAssetWireRecord,
  type ArtworkAssetStore, type StoredArtworkAsset,
} from "../surface/artwork-store";
import {
  JourneyStep, ViewName, StageReadiness, StageBlocker, TutorialStep, COACHED_STEPS, disclosureFor, stepView, journeyChecklist,
  journeyBarMarkup, checklistMarkup, tutorialMarkup, tutorialAnnouncement,
  tutorialStepForJourneyStep, celebrationMarkup, loadJourneyWithStatus, saveJourney,
} from "./journey";
import { ProjectWorkflow, type TechPackShareFreezeInput } from "./project-workflow";
import {
  createProductionPackOutputs,
  previewProductionPackImport,
  PRODUCTION_PACK_ARCHIVE_LIMIT,
  PRODUCTION_PACK_PRESETS,
  PRODUCTION_PACK_SECTIONS,
  type ProductionPackAttachmentInput,
  type ProductionPackImportPreview,
  type ProductionPackPreset,
  type ProductionPackSection,
} from "./tech-pack-output";
import {
  productionPackOutputMatchesCurrentRevision,
  renderProductionPackPanel,
  type ProductionPackPanelState,
  type ProductionPackRevisionBinding,
} from "./tech-pack-presentation";
import type { StyleRevisionRecord } from "./style-revisions";
import type { TechPackRecord } from "./tech-pack-records";
import { sampleRoundsMatchStyleHistory } from "./tech-pack-sample-qa-records";
import {
  productionPackImportCandidateEligible,
  renderTechPackImportReview,
  type TechPackImportReviewState,
} from "./tech-pack-import-review";
import {
  mountGuidancePanel,
  type GuidanceAction,
  type GuidancePanelControls,
  type GuidanceSnapshot,
} from "./enhancements/guidance/guidance-panel";
import { mountMaterialPanel, type MaterialSnapshot } from "./enhancements/material/material-panel";
import {
  customStyleCreationErrorMessage,
  gradedMarkerAvailabilityTitle,
  materializeCustomSizeDesign,
  requireMatchingCaptureSession,
  requireSavedCaptureCopy,
} from "./custom-size-materialization";
import { ProjectManager } from "./project-manager";
import { evaluateFeatureFlag } from "../platform/feature-flags";
import { applyTutorialFoundation } from "./enhancements/foundation/tutorial-foundation";
import { mountWelcomePanel } from "./enhancements/entry/welcome-panel";
import type { LoadedProject } from "./project-repository";
import { isCustomOneSizeStyle, type MeasurementCaptureDraft, type RecoveryPayload, type SavedDesign } from "./project-records";
import {
  addCaptureReadingForField,
  acceptCapturePreset,
  assessCaptureField,
  createMeasurementCaptureSession,
  measurementCaptureReadiness,
  selectCaptureReading,
  selectedCaptureValues,
  type CaptureMeasurer,
  type MeasurementCaptureSession,
} from "./measurement-capture";
import { getFieldDefinition, getFieldDefinitions, type FieldDefinition } from "./field-provenance";
import * as measurementHelp from "./measurement-help";
import {
  renderMeasurementCapturePanel,
  type MeasurementCapturePanelModel,
} from "./measurement-capture-panel";
import {
  approveGradePlan,
  createGradePlanDraft,
  refreshGradePlanDraft,
  gradePlanIsStale,
  reviewGradePlan,
  updateGradePlanDraft,
  type GradePlanBasis,
  type GradePlanRecord,
  type GradePlanSize,
} from "./grade-plan";
import { createGradePlanContext, type GradePlanContext } from "./grade-plan-context";
import { gradePlanPanelMarkup } from "./grade-plan-panel";
import { evaluateGradePlanRun, type GradePlanRunEvaluation, type GradePlanRunSize } from "./grade-plan-run";
import { gradePlanRunMarkup } from "./grade-plan-run-panel";
import {
  GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION,
  VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION,
  jcsSha256Hex,
} from "./style-revisions";
import { createBrowserTechnicalFlatTextMeasurer, type TechnicalFlatMeasureText } from "../render/technical-flat-svg";
import type { TechnicalFlatViewKind } from "../render/technical-flat";
import { technicalFlatPanelMarkup } from "./technical-flat-panel";

function escapeUiText(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

function pomExceptionRows(run: readonly GradePlanRunSize[]): { sizeLabel: string; pomLabel: string; reason: string }[] {
  return run.flatMap((size) => size.poms.flatMap((pom) => pom.exceptionReason
    ? [{ sizeLabel: size.label, pomLabel: pom.label, reason: pom.exceptionReason }]
    : []));
}

// The desktop shell's bridge (Slice 46) — see electron/preload.cts for the
// other end. Optional: undefined everywhere this app runs as a plain web page.
declare global {
  interface Window {
    electronAPI?: {
      saveFile(filename: string, content: string): Promise<{ saved: boolean; filePath?: string }>;
      saveProjectPackage?(filename: string, bytes: Uint8Array): Promise<{ saved: boolean; filePath?: string }>;
      putArtworkAsset?(asset: ArtworkAssetWireRecord): Promise<void>;
      getArtworkAsset?(assetId: string): Promise<ArtworkAssetWireRecord | null>;
      removeArtworkAsset?(assetId: string): Promise<void>;
      onExportRequested?(callback: (kind: string) => void): void;
    };
  }
}

interface DraftSnapshot {
  readonly measurements: Measurements;
  readonly rawMeasurements: Partial<Record<keyof Measurements, string>>;
  readonly fabric: string;
  readonly appearance: Appearance;
  readonly garmentOptions: GarmentOptionsByRecipe;
  readonly rawOptions: Record<string, Record<string, string>>;
  readonly garment: string;
  readonly teeConstruction: TeeConstruction;
  readonly targetStyle: string;
  readonly stretchFabric: string;
  readonly materialSelectionExplicit: boolean;
  readonly view: ViewName;
  readonly bodyCroquisView: BodyCroquisView;
  readonly exportStep: number;
  readonly fabricWidth: number;
  readonly nestScope: "single" | "marker";
  readonly starterOrigin: StarterOrigin | null;
}

interface PatternMeasurementDestination {
  readonly stage: "measure" | "fit";
  readonly pageIndex: number;
  readonly label: string;
  readonly fields: readonly PatternMeasurementField[];
}

interface PatternMeasurementNavigation {
  readonly garment: string;
  readonly pieceName: string;
  readonly destinations: readonly PatternMeasurementDestination[];
}

export interface CaptureDraft {
  readonly rawValue: string;
  readonly unit: string;
  readonly error: string | null;
  readonly sourceNote: string;
  readonly method: string;
  readonly captureDate: string;
  readonly measurer: CaptureMeasurer | "";
}

const emptyCaptureDraft = (unit = "cm"): CaptureDraft => ({
  rawValue: "", unit, error: null, sourceNote: "", method: "", captureDate: "", measurer: "",
});

const HISTORY_LIMIT = 30;

/** Map only existing caller-owned design state; never infer material compatibility. */
export function materialSnapshotFromExistingState(input: {
  readonly revisionLabel: string;
  readonly stretchFabric: (typeof STRETCH_FABRICS)[number];
  readonly notes: readonly Note[];
  readonly color: string;
  readonly appearance: Appearance;
}): MaterialSnapshot {
  const selectedFabric = STRETCH_FABRICS.find((candidate) =>
    candidate.name === input.stretchFabric.name &&
    candidate.family === input.stretchFabric.family &&
    candidate.stretchPercent === input.stretchFabric.stretchPercent);
  return {
    revisionLabel: input.revisionLabel,
    fabric: selectedFabric ?? null,
    easeGuidance: input.notes.find((note) => note.field === "ease")?.text ?? null,
    compatibility: {
      state: "unknown",
      detail: "The app has no separate fabric/material compatibility assessment.",
    },
    color: input.color,
    appearance: input.appearance,
  };
}

let activeMountRoot: HTMLElement | null = null;
let activeMountGeneration = 0;
let activeGuidancePanelControls: GuidancePanelControls | null = null;
let activeMaterialPanelControls: ReturnType<typeof mountMaterialPanel> | null = null;
let activeProductionPackCleanup: (() => void) | null = null;
let activeMountCleanups: Array<() => void> = [];
let semanticOperationSequence = 0;

export function unmountApp(): void {
  const cleanups = activeMountCleanups;
  activeMountCleanups = [];
  for (const cleanup of cleanups) cleanup();
  activeProductionPackCleanup?.();
  activeProductionPackCleanup = null;
  activeGuidancePanelControls?.dispose();
  activeGuidancePanelControls = null;
  activeMaterialPanelControls?.dispose();
  activeMaterialPanelControls = null;
  activeMountRoot = null;
  activeMountGeneration++;
}

function nextSemanticOperationId(): string {
  semanticOperationSequence++;
  return globalThis.crypto?.randomUUID?.()
    ?? `semantic-edit-${Date.now()}-${semanticOperationSequence}`;
}

const correctionStepForField = (field: string): JourneyStep =>
  field === "ease" || field === "stretchFabric" || field.startsWith("option-") ||
  field.startsWith("surface-") ? "fit" : field.startsWith("nesting-") || field === "fabric-width" ? "output" : "measure";

function starterFieldLabelOverrides(entryId: string | null | undefined): Readonly<Record<string, string>> {
  if (entryId === SKIRT_GATHERED_ENTRY_ID) return { waist: "Waist (gathered-to reference)" };
  if (entryId === POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID) {
    return { sleeveLength: POLO_CLASSIC_LONG_SLEEVE_LENGTH_LABEL };
  }
  if (entryId === FITTED_CAP_SLEEVE_ENTRY_ID) return { sleeveLength: FITTED_CAP_SLEEVE_LENGTH_LABEL };
  if (entryId === FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID) {
    return { sleeveLength: FITTED_SLEEVE_LENGTH_BELOW_CAP_BASE_LABEL };
  }
  if (entryId === TANK_N05_ENTRY_ID) return { neckDrop: "Front neckline drop" };
  if (entryId === "tank-high-neck-digital-v1") return { neckDrop: "Additional front neckline drop" };
  return {};
}

export function stageBlockerFromNote(note: Note | undefined): StageBlocker {
  if (!note) return { message: "Review the flagged digital checks.", step: "refine" };
  if (!note.field) return { message: note.text, step: "refine" };
  return { message: note.text, step: correctionStepForField(note.field), field: note.field };
}

/** Resolve a legacy recipe input key to the guided-capture field ID when available. */
export function guidedCaptureFieldId(recipeId: string, field: string): string {
  return getFieldDefinitions(recipeId)
    .find((definition) => definition.id === field || definition.inputKey === field)?.id
    ?? field;
}

export interface MountAppOptions {
  /** Local-only override for deterministic UIQ-02 fallback verification. */
  readonly uiqFoundationEnabled?: boolean;
  /** Local-only override for deterministic UIQ-03 fallback verification. */
  readonly uiqGuidanceEnabled?: boolean;
  /** Local-only override for deterministic UIQ-04 fallback verification. */
  readonly uiqMaterialEnabled?: boolean;
  /** Local-only override for deterministic UIQ-05 presentation fallback verification. */
  readonly uiqArtworkEnabled?: boolean;
  /** Local-only override for deterministic UIQ-06 readout fallback verification. */
  readonly uiqOperationalClarityEnabled?: boolean;
  /** Local-only override for deterministic UIQ-07 welcome presentation fallback verification. */
  readonly uiqWelcomeEnabled?: boolean;
  /** Local-only override for deterministic UIQ-08 inspection-toolbar fallback verification. */
  readonly uiqInspectionToolbarEnabled?: boolean;
  /** Injectable only to verify local asset behavior without a real browser DB. */
  readonly artworkAssetStore?: ArtworkAssetStore;
  readonly inspectArtworkFile?: (file: File) => Promise<InspectedArtworkFile>;
  /** The browser entry opens/migrates this local project before mount. */
  readonly projectWorkflow?: ProjectWorkflow;
  /** Separate local review-note storage, independent of garment/history data. */
  readonly reviewNotesStoreOptions?: ReviewNotesStoreOptions;
}

const captureFieldLabel = (recipeId: string, fieldId: string, starterEntryId?: string | null): string =>
  measurementHelp.measurementHelpFor(recipeId, fieldId, starterEntryId)?.label ?? fieldId;

/**
 * Field IDs whose selected reading differs from what a design holds, compared
 * exactly as applying would write it. `held` returns undefined for a value the
 * design does not use.
 */
export function recordedValuesNotInDesign(
  session: MeasurementCaptureSession,
  recipeId: string,
  held: (definition: FieldDefinition) => number | undefined,
): string[] {
  return session.fields.flatMap((field) => {
    let differs = false;
    applySelectedCaptureValue(session, recipeId, field.fieldId, (definition, canonicalValue) => {
      const current = held(definition);
      differs = current !== undefined && current !== canonicalValue;
    });
    return differs ? [field.fieldId] : [];
  });
}

/** Fail closed when the guided route has no current session for its garment. */
export function guidedCaptureStageBlocker(
  session: MeasurementCaptureSession | null,
  recipeId: string,
  starterEntryId?: string | null,
): StageBlocker | null {
  if (!session || session.recipeId !== recipeId) {
    return { message: "Start guided capture for the selected garment before continuing.", step: "measure" };
  }
  const firstUnresolved = measurementCaptureReadiness(session).unresolvedFieldIds[0];
  if (firstUnresolved) {
    return {
      message: `${captureFieldLabel(recipeId, firstUnresolved, starterEntryId)} needs an explicit value or a selected digital preset.`,
      field: firstUnresolved,
      step: "measure",
    };
  }
  if (recipeId === "woven-shirt") {
    // Readiness above guarantees each recipe field has one valid selection.
    const values = selectedCaptureValues(session)!;
    const length = values.length;
    const hipStationY = wovenHipStationY(length, values.armholeDepth, values.hipDepth);
    if (hipStationY > length && starterEntryId !== WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID) {
      return {
        message: `Current Woven shirt geometry puts the hip station at y=${hipStationY.toFixed(2)} cm, below the hem at y=${length} cm. Increase top length or reduce underarm drop or hip depth; recorded values stay unchanged.`,
        field: session.fields.find((candidate) => candidate.inputKey === "hipDepth")!.fieldId,
        step: "measure",
      };
    }
  }
  return null;
}

/** Keep only meaningful, user-entered guided drafts in the style record. */
export function serializeCaptureDrafts(
  session: MeasurementCaptureSession,
  drafts: ReadonlyMap<string, CaptureDraft>,
): MeasurementCaptureDraft[] {
  return session.fields.flatMap((field) => {
    const draft = drafts.get(field.fieldId);
    if (!draft) return [];
    const definition = getFieldDefinitions(session.recipeId).find((item) => item.id === field.fieldId)!;
    const isEmptyDefault = draft.rawValue === "" && draft.unit === definition.unit
      && draft.sourceNote === "" && draft.method === "" && draft.captureDate === "" && draft.measurer === "";
    if (isEmptyDefault) return [];
    return [{
      fieldId: field.fieldId,
      rawValue: draft.rawValue,
      enteredUnit: draft.unit,
      sourceNote: draft.sourceNote,
      captureMethod: draft.method,
      captureDate: draft.captureDate,
      measurer: draft.measurer,
    }];
  });
}

export function captureSessionMatchesRecipe(
  session: MeasurementCaptureSession | null,
  recipeId: string,
): boolean {
  return session !== null && session.recipeId === recipeId;
}

export function captureSessionForRecipe(
  session: MeasurementCaptureSession | null,
  recipeId: string,
  create: () => MeasurementCaptureSession,
): MeasurementCaptureSession {
  if (captureSessionMatchesRecipe(session, recipeId)) return session!;
  return create();
}

export function renderForCaptureSession(
  session: MeasurementCaptureSession | null,
  recipeId: string,
  render: (session: MeasurementCaptureSession) => string,
): string {
  if (!captureSessionMatchesRecipe(session, recipeId)) return "";
  return render(session!);
}

/** Apply only an explicitly selected, non-conflicting reading to its digital draft. */
export function applySelectedCaptureValue(
  session: MeasurementCaptureSession,
  recipeId: string,
  fieldId: string,
  apply: (definition: FieldDefinition, canonicalValue: number) => void,
): void {
  const captureField = session.fields.find((field) => field.fieldId === fieldId);
  const definition = getFieldDefinitions(recipeId).find((field) => field.id === fieldId);
  const selected = captureField?.readings.find((reading) => reading.id === captureField.selectedReadingId);
  if (!captureField || !definition || !selected || selected.canonicalValue === null) return;
  if (assessCaptureField(captureField, recipeId).issue === "conflicting-evidence") return;
  apply(definition, selected.canonicalValue);
}

/** Fail closed if an export action somehow bypasses its rendered readiness gate. */
export function exportablePieces(blockAtSize: Block | null, ready: boolean): Piece[] {
  if (!ready || blockAtSize === null) {
    throw new Error("This size's pattern export is paused until its semantic edits pass review.");
  }
  return [...blockPieces(blockAtSize)];
}

/** Correct Tank-starter Tech Pack placements without inventing binding consumption. */
export function tankStarterTechPackForOutput(techPack: GarmentRecipe["techPack"]): GarmentRecipe["techPack"] {
  return {
    ...techPack,
    bom: techPack.bom.map((row) => {
      if (row.placement === "Body & sleeves") return { ...row, placement: "Front & back panels" };
      if (row.placement === "Neckband" || /binding/i.test(row.material)) {
        return {
          material: "Binding (self-fabric or rib)",
          placement: "Neckline & armholes",
          qty: "Not estimated; no binding template",
        };
      }
      return row;
    }),
  };
}

/** Keep the exported N01 helper name for its existing callers and evidence. */
export function n01TankTechPackForOutput(techPack: GarmentRecipe["techPack"]): GarmentRecipe["techPack"] {
  return tankStarterTechPackForOutput(techPack);
}

export function tankStarterRecipeForOutput(
  recipe: GarmentRecipe,
  fabric: (typeof STRETCH_FABRICS)[number],
): GarmentRecipe {
  const techPack = recipe.techPackForFabric?.(fabric) ?? recipe.techPack;
  return {
    ...recipe,
    techPack: tankStarterTechPackForOutput(techPack),
    techPackForFabric: undefined,
  };
}

/** Keep the exported N01 recipe helper name for its existing callers and evidence. */
export function n01TankRecipeForOutput(
  recipe: GarmentRecipe,
  fabric: (typeof STRETCH_FABRICS)[number],
): GarmentRecipe {
  return tankStarterRecipeForOutput(recipe, fabric);
}

/** Keep N03's Tech Pack option-aware without estimating binding consumption. */
export function racerbackTankTechPackForOutput(
  techPack: GarmentRecipe["techPack"],
  options: GarmentOptions,
): GarmentRecipe["techPack"] {
  const tankPack = tankStarterTechPackForOutput(techPack);
  const cutIn = options[TANK_RACERBACK_BACK_CUT_IN_OPTION_ID];
  const setting = Number.isFinite(cutIn) ? `${cutIn} cm` : "unresolved";
  return {
    ...tankPack,
    measurementSpecNote: "Generic Tank size values are not a validated N03 grade. No sewn tolerance is specified or validated.",
    measurementSpecToleranceColumn: false,
    fitRecordStatusNote: "Digital N03 back-armhole cut-in is an InfiniDrip software setting. Physical fit has not been validated.",
    fitRecordPassColumn: false,
    fitRecordToleranceColumn: false,
    fitRecordTitle: "Measurement Worksheet",
    construction: [
      ...tankPack.construction,
      "Digital N03 back-armhole cut-in: " + setting + ". Binding consumption is not estimated; no sewn tolerance is specified or validated.",
    ],
  };
}

export function racerbackTankRecipeForOutput(
  recipe: GarmentRecipe,
  fabric: (typeof STRETCH_FABRICS)[number],
  options: GarmentOptions = {},
): GarmentRecipe {
  const fabricPack = recipe.techPackForFabric?.(fabric) ?? recipe.techPack;
  const techPackForOptions = (activeOptions: GarmentOptions): GarmentRecipe["techPack"] =>
    racerbackTankTechPackForOutput(fabricPack, activeOptions);
  return {
    ...recipe,
    label: "Racerback Tank",
    poms: recipe.poms.map((pom) => ({ ...pom, tolerance: undefined })),
    techPack: techPackForOptions(options),
    techPackForOptions,
    techPackForFabric: undefined,
  };
}

function squareNeckTankCornerSetting(options: GarmentOptions): string {
  const corner = options[TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID];
  return Number.isFinite(corner) ? `${corner} cm` : "unresolved";
}

/** Keep N04's Tech Pack honest about the digital shell's unspecified materials and neck finish. */
export function squareNeckTankTechPackForOutput(
  techPack: GarmentRecipe["techPack"],
  options: GarmentOptions,
): GarmentRecipe["techPack"] {
  const setting = squareNeckTankCornerSetting(options);
  const tankPack = tankStarterTechPackForOutput(techPack);
  return {
    ...tankPack,
    bom: [{ material: "Not specified", placement: "Materials and trim", qty: "No sourcing or consumption estimate" }],
    construction: [
      ...tankPack.construction.filter((step) => !/(neckline|neckband|binding)/i.test(step)),
      `Digital N04 square-corner easing: ${setting}.`,
    ],
    constructionNotice: "Digital N04 shell only. The square-neck finish and materials are unspecified; no facing or binding template, sewn tolerance, or production instruction is supplied.",
    measurementSpecNote: "N04 software geometry only. Values are not a validated size chart, grade, sewn tolerance, or physical-fit result.",
    measurementSpecToleranceColumn: false,
    fitRecordStatusNote: "N04 is an editable digital shell. Physical fit, comfort, wear, material performance, and a sewn neckline finish have not been validated.",
    fitRecordPassColumn: false,
    fitRecordToleranceColumn: false,
    fitRecordTitle: "Digital Measurement Worksheet",
  };
}

export function squareNeckTankRecipeForOutput(
  recipe: GarmentRecipe,
  fabric: (typeof STRETCH_FABRICS)[number],
  options: GarmentOptions = {},
): GarmentRecipe {
  const fabricPack = recipe.techPackForFabric?.(fabric) ?? recipe.techPack;
  const techPackForOptions = (activeOptions: GarmentOptions): GarmentRecipe["techPack"] =>
    squareNeckTankTechPackForOutput(fabricPack, activeOptions);
  return {
    ...recipe,
    label: "Square-neck Tank",
    techPack: techPackForOptions(options),
    techPackForOptions,
    techPackForFabric: undefined,
  };
}

/** Keep N05 output explicit about its digital V outline and unspecified finish. */
export function vNeckTankTechPackForOutput(techPack: GarmentRecipe["techPack"]): GarmentRecipe["techPack"] {
  const tankPack = tankStarterTechPackForOutput(techPack);
  return {
    ...tankPack,
    bom: [{ material: "Not specified", placement: "Materials and trim", qty: "No sourcing or consumption estimate" }],
    construction: ["Digital N05 V-neck front profile; neckline finish unspecified."],
    constructionNotice: "Digital N05 V-neck Tank shell only. Neckline finish and materials are unspecified; no facing or binding template, sewn tolerance, or production instruction is supplied.",
    measurementSpecNote: "N05 software geometry only. The generic Tank size run is not a validated N05 grade, size chart, sewn tolerance, or physical-fit result.",
    measurementSpecToleranceColumn: false,
    fitRecordStatusNote: "N05 is an editable digital shell. Physical fit, comfort, wear, material performance, and neckline finishing have not been validated.",
    fitRecordPassColumn: false,
    fitRecordToleranceColumn: false,
    fitRecordTitle: "Digital Measurement Worksheet",
  };
}

export function vNeckTankRecipeForOutput(
  recipe: GarmentRecipe,
  fabric: (typeof STRETCH_FABRICS)[number],
): GarmentRecipe {
  const fabricPack = recipe.techPackForFabric?.(fabric) ?? recipe.techPack;
  const techPack = vNeckTankTechPackForOutput(fabricPack);
  return {
    ...recipe,
    label: "V-neck Tank",
    poms: recipe.poms.map((pom) => ({ ...pom, tolerance: undefined })),
    techPack,
    techPackForOptions: () => techPack,
    techPackForFabric: undefined,
  };
}

/** N06 keeps the existing Tank outline while withholding an unchosen crop placement and sewn construction. */
export function croppedTankTechPackForOutput(techPack: GarmentRecipe["techPack"]): GarmentRecipe["techPack"] {
  const tankPack = tankStarterTechPackForOutput(techPack);
  return {
    ...tankPack,
    bom: [{ material: "Not specified", placement: "Materials and trim", qty: "Not estimated" }],
    construction: ["Digital N06 Cropped Tank body-length profile; crop placement and sewn construction unspecified."],
    constructionNotice: "Digital N06 Cropped Tank shell only. The HPS-to-hem length is a software control, not a physical crop landmark; no neckline finish, binding template, sewn tolerance, material, or production instruction is supplied.",
    measurementSpecNote: "N06 software geometry only. The generic Tank size run is not a validated N06 grade, physical crop reference, size chart, sewn tolerance, or fit result.",
    measurementSpecToleranceColumn: false,
    fitRecordStatusNote: "N06 is an editable digital shell. Physical crop placement, fit, comfort, wear, material performance, grading, and production have not been validated.",
    fitRecordPassColumn: false,
    fitRecordToleranceColumn: false,
    fitRecordTitle: "Digital Measurement Worksheet",
  };
}

export function croppedTankRecipeForOutput(
  recipe: GarmentRecipe,
  fabric: (typeof STRETCH_FABRICS)[number],
): GarmentRecipe {
  const fabricPack = recipe.techPackForFabric?.(fabric) ?? recipe.techPack;
  const techPack = croppedTankTechPackForOutput(fabricPack);
  return {
    ...recipe,
    label: "Cropped Tank",
    poms: recipe.poms.map((pom) => ({ ...pom, tolerance: undefined })),
    techPack,
    techPackForOptions: () => techPack,
    techPackForFabric: undefined,
  };
}

/** Keep N07's software length profile clear of generic Tank material and sewing claims. */
export function longlineTankTechPackForOutput(techPack: GarmentRecipe["techPack"]): GarmentRecipe["techPack"] {
  return {
    ...tankStarterTechPackForOutput(techPack),
    bom: [{ material: "Not specified", placement: "Materials and trim", qty: "Not estimated" }],
    construction: ["Digital N07 Longline Tank body-length profile; physical hem placement and sewn construction unspecified."],
    constructionNotice: "Digital N07 Longline Tank shell only. HPS-to-hem length is a software control, not a physical longline hem location. Materials, consumption, neckline and armhole finish, sewing, sewn tolerance, or production instruction are unspecified.",
    measurementSpecNote: "N07 software geometry only. The generic Tank size run is not a validated N07 grade, size chart, sewn tolerance, or physical-fit result.",
    measurementSpecToleranceColumn: false,
    fitRecordStatusNote: "N07 is an editable digital shell. Physical hem placement, fit, comfort, wear, material performance, grading, and production have not been validated.",
    fitRecordPassColumn: false,
    fitRecordToleranceColumn: false,
    fitRecordTitle: "Digital Measurement Worksheet",
  };
}

export function longlineTankRecipeForOutput(
  recipe: GarmentRecipe,
  fabric: (typeof STRETCH_FABRICS)[number],
): GarmentRecipe {
  const fabricPack = recipe.techPackForFabric?.(fabric) ?? recipe.techPack;
  const techPack = longlineTankTechPackForOutput(fabricPack);
  return {
    ...recipe,
    label: "Longline Tank",
    poms: recipe.poms.map((pom) => ({ ...pom, tolerance: undefined })),
    techPack,
    techPackForOptions: () => techPack,
    techPackForFabric: undefined,
  };
}

/** Keep N08's digital shelf parts distinct from physical support or elastic claims. */
export function shelfLinedTankTechPackForOutput(
  techPack: GarmentRecipe["techPack"],
  options: GarmentOptions,
): GarmentRecipe["techPack"] {
  const shelfDrop = options[TANK_N08_SHELF_DROP_OPTION_ID];
  const setting = Number.isFinite(shelfDrop) ? `${shelfDrop} cm below underarm (software)` : "unresolved (software)";
  return {
    ...tankStarterTechPackForOutput(techPack),
    bom: [{ material: "Not specified", placement: "Shell, shelf, elastic and trim", qty: "No sourcing or consumption estimate" }],
    construction: [
      "Digital N08 panel set: shell front/back plus separate inner shelf front/back panels.",
      `Digital shelf hem below underarm: ${setting}; the lower-edge mark identifies the elastic-attachment edge only.`,
    ],
    constructionNotice: "Digital N08 shelf-lined Tank pattern only. The software shelf drop does not establish an underbust position or physical support. Elastic width, cut length, tension, material, physical sewing method and production instructions are unspecified.",
    measurementSpecNote: "N08 software geometry only. The generic Tank size run is not a validated N08 grade, size chart, sewn tolerance, or physical-fit result.",
    measurementSpecToleranceColumn: false,
    fitRecordStatusNote: "N08 is an editable digital pattern. Physical support, fit, comfort, coverage, wear, material performance, grading and production have not been validated.",
    fitRecordPassColumn: false,
    fitRecordToleranceColumn: false,
    fitRecordTitle: "Digital Measurement Worksheet",
  };
}

export function shelfLinedTankRecipeForOutput(
  recipe: GarmentRecipe,
  fabric: (typeof STRETCH_FABRICS)[number],
  options: GarmentOptions,
): GarmentRecipe {
  const fabricPack = recipe.techPackForFabric?.(fabric) ?? recipe.techPack;
  const techPackForOptions = (activeOptions: GarmentOptions): GarmentRecipe["techPack"] =>
    shelfLinedTankTechPackForOutput(fabricPack, activeOptions);
  const routeOptions = (activeOptions: GarmentOptions = {}): GarmentOptions => ({
    ...activeOptions,
    [TANK_N08_PROFILE_ROUTE_KEY]: 1,
  });
  const draft = recipe.draft;
  return {
    ...recipe,
    draft: (measurements, activeOptions) => draft(measurements, routeOptions(activeOptions)),
    notchesForOptions: (activeOptions) => tankNotchesForOptions(routeOptions(activeOptions)),
    label: "Shelf-lined Tank",
    poms: recipe.poms.map((pom) => ({ ...pom, tolerance: undefined })),
    techPack: techPackForOptions(options),
    techPackForOptions,
    techPackForFabric: undefined,
  };
}
/** Keep output routing exact: an unknown measurement set cannot borrow a nearby size. */
export function semanticSizeStepFor<T extends { readonly step: number }>(
  sizes: readonly T[],
  matches: (candidate: T) => boolean,
): number {
  return sizes.find(matches)?.step ?? Number.NaN;
}

/** The single-size editor remains named even when a recipe has no size chart. */
export function selectedSizeLabel<T extends { readonly step: number; readonly label: string }>(
  sizes: readonly T[],
  step: number,
): string {
  return sizes.find((size) => size.step === step)?.label ?? "Selected size";
}

export function semanticEditorHandles(recipeId: string, source: Block, roleId: string): Handle[] {
  const piece = source.roles[roleId];
  if (!piece) return [];
  return semanticAnchorCatalog(recipeId, source)
    .filter((anchor) => anchor.roleId === roleId)
    .map((anchor): Handle => {
      if (anchor.kind === "junction") {
        return {
          id: anchor.id,
          kind: "vertex",
          edge: piece.edges.findIndex((edge) => edge.name === anchor.nextEdge),
          pos: anchor.pointCm,
        };
      }
      return {
        id: anchor.id,
        kind: "control",
        edge: piece.edges.findIndex((edge) => edge.name === anchor.edge),
        which: anchor.control,
        pos: anchor.pointCm,
      };
    });
}

/** Resolve an editable pattern piece without assuming a stale role still exists. */
export function semanticEditorPieceForRole(
  source: Block | null | undefined,
  roleId: string,
): Piece | null {
  return source?.roles[roleId] ?? null;
}

/** Render the safe empty state or delegate the current editable piece. */
export function renderSemanticEditorPiece(
  piece: Piece | null | undefined,
  render: (piece: Piece) => string,
): string {
  if (piece === null || piece === undefined) {
    return '<p role="status">This recipe has no editable pattern pieces.</p>';
  }
  return render(piece);
}

/** Run an edit action only while the requested piece exists in this draft. */
export function withSemanticEditorPiece<T>(
  piece: Piece | null | undefined,
  action: (piece: Piece) => T,
): T | undefined {
  return piece === null || piece === undefined ? undefined : action(piece);
}

/** Retain a valid role, otherwise select the first current piece without inventing one. */
export function resolveSemanticEditorRole(
  current: string | undefined,
  roles: readonly string[],
): string {
  const preferred = current ?? "";
  return roles.includes(preferred) ? preferred : roles[0] ?? "";
}

interface SemanticSourceRuntime {
  readonly key: string;
  readonly sourceInputs: SemanticEditSourceInputs;
  readonly baseBlock: Block | null;
  status: "checking" | "ready" | "failed";
  fingerprint?: string;
  error?: string;
}

export function defaultArtworkAssetStore(): ArtworkAssetStore {
  const desktop = window.electronAPI;
  if (!desktop) return createIndexedDbArtworkStore(globalThis.indexedDB);
  if (!desktop.putArtworkAsset || !desktop.getArtworkAsset || !desktop.removeArtworkAsset) {
    return createUnavailableArtworkStore("Desktop artwork storage is unavailable. Restart or update the app, then try again.");
  }
  const bridge: ArtworkAssetBridge = {
    putArtworkAsset: desktop.putArtworkAsset!,
    getArtworkAsset: desktop.getArtworkAsset!,
    removeArtworkAsset: desktop.removeArtworkAsset!,
  };
  return createElectronArtworkStore(bridge);
}

export function mountApp(root: HTMLElement, options: MountAppOptions = {}): void {
  unmountApp();
  activeMountRoot = root;
  const mountGeneration = ++activeMountGeneration;
  const addMountWindowListener = <K extends keyof WindowEventMap>(
    type: K,
    listener: (this: Window, event: WindowEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void => {
    window.addEventListener(type, listener, options);
    activeMountCleanups.push(() => window.removeEventListener(type, listener, options));
  };
  const registerMountCleanup = (cleanup: () => void): void => { activeMountCleanups.push(cleanup); };
  const uiqGuidanceEnabled = evaluateFeatureFlag(
    "uiq_guidance", new Date(), options.uiqGuidanceEnabled,
  ).enabled;
  const uiqMaterialEnabled = evaluateFeatureFlag(
    "uiq_material", new Date(), options.uiqMaterialEnabled,
  ).enabled;
  const uiqArtworkEnabled = evaluateFeatureFlag(
    "uiq_artwork", new Date(), options.uiqArtworkEnabled,
  ).enabled;
  const uiqOperationalClarityEnabled = evaluateFeatureFlag(
    "uiq_operational_clarity", new Date(), options.uiqOperationalClarityEnabled,
  ).enabled;
  const uiqWelcomeEnabled = evaluateFeatureFlag(
    "uiq_welcome", new Date(), options.uiqWelcomeEnabled,
  ).enabled;
  const uiqInspectionToolbarEnabled = evaluateFeatureFlag(
    "uiq_inspection_toolbar", new Date(), options.uiqInspectionToolbarEnabled,
  ).enabled;
  const isCurrentMount = (): boolean => activeMountRoot === root && activeMountGeneration === mountGeneration;
  const projectWorkflow = options.projectWorkflow;
  let phoneWorkspace: PhoneWorkspaceHandle | null = null;
  let notesWorkspace: ReviewNotesWorkspace | null = null;
  let notesSnapshot: LoadedProject | undefined;
  const refreshNotesSnapshot = (): void => {
    const next = projectWorkflow?.snapshot;
    if (next !== notesSnapshot) { notesSnapshot = next; void notesWorkspace?.refresh(); }
  };
  let measurementRail: MeasurementRail | null = null;
  let narrowWorkspace: NarrowWorkspaceController | null = null;
  const saved = projectWorkflow?.snapshot.activeStyle.design ?? loadFromStorage();
  const activeFieldObservations = () => {
    if (!projectWorkflow) return undefined;
    const styleId = projectWorkflow.snapshot.activeStyle.id;
    return projectWorkflow.snapshot.fieldObservations.find((record) => record.styleId === styleId);
  };
  let measurements: Measurements = saved ? saved.measurements : STANDARD_M;
  let fabric = saved ? saved.fabric : DEFAULT_FABRIC;
  let garmentOptions: GarmentOptionsByRecipe = saved ? saved.garmentOptions : {};
  let semanticEdits: SemanticEditDocument | null = saved?.semanticEdits ?? null;
  const initialWorkspace = saved?.workspace ?? {
    ...DEFAULT_WORKSPACE,
    stretchFabric: defaultStretchFabricForGarment(DEFAULT_WORKSPACE.garment),
  };
  let starterOrigin: StarterOrigin | null = initialWorkspace.starterOrigin ?? null;
  // Persist deserialization normalizes legacy workspaces to Set-in before mount.
  let teeConstruction: TeeConstruction = initialWorkspace.teeConstruction!;
  let recipe: GarmentRecipe = garmentForConstruction(initialWorkspace.garment, teeConstruction);
  const activeMeasurementFields = (forRecipe: GarmentRecipe = recipe) =>
    starterMeasurementFields(starterOrigin?.recipeId === forRecipe.name ? starterOrigin.entryId : null, forRecipe.fields);
  const initialTeeNeckbandOptions: GarmentOptions = Object.fromEntries(
    TEE_NECKBAND_OPTIONS.map((option) => [
      option.id,
      saved?.garmentOptions[recipe.name]?.[option.id] ?? option.defaultValue,
    ]),
  );
  let appearance: Appearance = saved?.appearance ?? DEFAULT_APPEARANCE;
  let surfaceBook: SurfaceBook = saved?.surface ?? {};
  let pendingArtwork: InspectedArtworkFile | null = null;
  let pendingBuiltInArtwork: ArtworkCatalogRecord | null = null;
  let pendingArtworkRejected = false;
  let pendingArtworkMessage = "Image optional — you can add a placement without a file.";
  const artworkAssetStore = options.artworkAssetStore ?? defaultArtworkAssetStore();
  const artworkInspector = options.inspectArtworkFile ?? inspectArtworkFile;
  let appearanceOpen = false;
  root.innerHTML = appShellMarkup(measurements, fabric, recipe.sizes, activeMeasurementFields(),
    initialWorkspace.stretchFabric, recipe.name, appearance, activeFieldObservations(), uiqMaterialEnabled,
    uiqOperationalClarityEnabled, initialTeeNeckbandOptions, starterOrigin?.entryId ?? null, teeConstruction,
    starterFieldLabelOverrides(starterOrigin?.entryId));
  const syncGarmentCards = (): void => {
    GARMENTS.forEach((garment) => {
      const button = root.querySelector<HTMLButtonElement>(`#garment-${garment.name}`);
      if (!button) return;
      const selected = garment.name === recipe.name;
      button.style.background = selected ? UI_THEME.wineTint : UI_INLINE.background;
      button.style.color = UI_INLINE.line;
      button.setAttribute("aria-pressed", String(selected));
    });
  };
  const studioNavigation = mountStudioNavigation(root, {
    onCatalog: () => setStep("start"),
    onDesign: () => { applyInspectionPresentation(); renderSpatialGuidance(); },
  });
  registerMountCleanup(() => studioNavigation.dispose());
  const flatReading = mountFlatReading(root);
  registerMountCleanup(() => flatReading.dispose());
  root.querySelector<HTMLElement>("#export-host")!.append(createDxfInterchangePanel({
    audit: (sourcePackage, returnedDxf) => auditDxfInterchangeRoundTrip(sourcePackage as never, returnedDxf),
    readFile: (file) => file.text(),
  }));

  const canvasHost = root.querySelector<HTMLDivElement>("#canvas-host")!;
  const teeSelectedTechPackExport = root.querySelector<HTMLElement>('[data-export-format="export-tee-selected-techpack"]')!;
  const teeNeckbandExportScope = root.querySelector<HTMLElement>('[data-export-scope="tee-neckband"]')!;
  const teeNeckbandControls = root.querySelector<HTMLFieldSetElement>('[data-tee-neckband-controls]')!;
  const teeNeckbandVLimitation = root.querySelector<HTMLElement>("#tee-neckband-v-limitation")!;
  let teeVBandOutputError = "";
  const teeNeckbandHelp = root.querySelector<HTMLElement>("#tee-neckband-control-help")!;
  const teeNeckbandDescription = root.querySelector<HTMLElement>("#export-tee-neckband-description")!;
  const a0Description = root.querySelector<HTMLElement>("#export-a0-description")!;
  let technicalFlatTextMeasurer: TechnicalFlatMeasureText | null = null;
  const guidanceHost = root.querySelector<HTMLDivElement>("#guidance-host")!;
  const styleHost = root.querySelector<HTMLDivElement>("#style-host")!;
  const materialClarityHost = uiqMaterialEnabled
    ? root.querySelector<HTMLDivElement>("#material-clarity-host")
    : null;
  const fabricWidthHost = root.querySelector<HTMLDivElement>("#fabric-width-host")!;
  const journeyHost = root.querySelector<HTMLDivElement>("#journey-host")!;
  const tutorialHost = root.querySelector<HTMLDivElement>("#tutorial-host")!;
  const recoveryHost = root.querySelector<HTMLDivElement>("#recovery-host")!;
  const projectManagerHost = root.querySelector<HTMLDivElement>("#project-manager-host")!;
  const projectPersistenceState = root.querySelector<HTMLSpanElement>("#project-persistence-state")!;
  const productionPackHost = root.querySelector<HTMLDivElement>("#production-pack-host")!;
  const productionPackImportHost = root.querySelector<HTMLDivElement>("#production-pack-import-review-host")!;
  projectManagerHost.hidden = !projectWorkflow;
  projectPersistenceState.hidden = !projectWorkflow;
  if (projectWorkflow) {
    projectPersistenceState.textContent = "Saved in this style";
    projectPersistenceState.dataset.state = "saved";
  }

  type ProductionPackContext = {
    readonly loaded: LoadedProject;
    readonly record: LoadedProject["activeStyle"]["techPack"];
    readonly revision: StyleRevisionRecord;
    readonly binding: ProductionPackRevisionBinding;
  };
  type ProductionPackContextResult =
    | { readonly ok: true; readonly value: ProductionPackContext }
    | { readonly ok: false; readonly message: string };
  const productionPackContext = (loaded: LoadedProject | null | undefined): ProductionPackContextResult => {
    if (!loaded) return { ok: false, message: "Open a saved local style to generate a revision-bound production pack." };
    const style = loaded.activeStyle;
    if (!style.revisionHeadId) {
      return { ok: false, message: "This style has no saved revision head. Save the style, then generate the production-pack preview." };
    }
    const revision = loaded.styleRevisions.find((item) => item.revisionId === style.revisionHeadId);
    if (!revision || revision.payload.payloadVersion !== 2) {
      return { ok: false, message: "This style has no verified current tech-pack snapshot. Save a current style revision before generating the production pack." };
    }
    const record = style.techPack;
    if (revision.styleId !== style.id || revision.revisionId !== style.revisionHeadId
      || revision.revisionNumber !== record.revisionNumber || record.styleId !== style.id
      || record.recipeId !== style.recipeId || record.revisionId !== revision.revisionId) {
      return { ok: false, message: "The saved style and tech-pack revision identities do not match. Reload the project and review its current saved revision." };
    }
    return {
      ok: true,
      value: {
        loaded,
        record,
        revision,
        binding: {
          styleId: style.id,
          recipeId: record.recipeId,
          recipeVersion: record.recipeVersion,
          revisionId: revision.revisionId,
          revisionNumber: revision.revisionNumber,
          revisionContentDigest: revision.revisionContentDigest,
          approvalState: record.approval.state,
          approvalRevisionId: record.approval.revisionId,
          approvalScopeFieldIds: [...record.approval.scopeFieldIds],
        },
      },
    };
  };
  const productionPackBindingKey = (binding: ProductionPackRevisionBinding): string => JSON.stringify([
    binding.styleId, binding.recipeId, binding.recipeVersion, binding.revisionId, binding.revisionNumber,
    binding.revisionContentDigest, binding.approvalState, binding.approvalRevisionId, binding.approvalScopeFieldIds,
  ]);
  const productionPackSnapshotStamp = (loaded: LoadedProject | null | undefined): string => {
    const context = productionPackContext(loaded);
    if (context.ok) return productionPackBindingKey(context.value.binding);
    if (!loaded) return "no-local-project";
    const style = loaded.activeStyle;
    return JSON.stringify([loaded.project.id, style.id, style.recipeId, style.revisionHeadId,
      style.techPack.revisionId, style.techPack.revisionNumber, style.techPack.approval]);
  };
  const initialPackContext = productionPackContext(projectWorkflow?.snapshot);
  let productionPackPreset: ProductionPackPreset = "complete-pack";
  let productionPackSections: ProductionPackSection[] = [...PRODUCTION_PACK_PRESETS[productionPackPreset]];
  const productionPackNotGenerated = "No preview has been generated for this saved revision yet. Choose sections, then generate the preview.";
  let productionPackState: ProductionPackPanelState = initialPackContext.ok
    ? { kind: "unavailable", message: productionPackNotGenerated }
    : { kind: "unavailable", message: initialPackContext.message };
  // Set while the chosen guided route is incomplete; see syncProductionPackCapture.
  let productionPackCaptureMessage: string | null = null;
  let productionPackRequest = 0;
  let productionPackBlockedByFreshness = false;
  let productionPackSnapshotKey = productionPackSnapshotStamp(projectWorkflow?.snapshot);
  let productionPackFocusAfterGeneration = false;
  let productionPackImportState: TechPackImportReviewState = { kind: "idle" };
  let productionPackImportRequest = 0;
  let productionPackImportBindingKey: string | null = null;
  const renderProductionPackImport = (): void => {
    productionPackImportHost.innerHTML = renderTechPackImportReview(productionPackImportState);
  };
  let disposeProductionPackReader: (() => void) | null = null;
  let restoreProductionPackReader: (() => void) | null = null;
  const closeProductionPackReader = (): boolean => {
    const dispose = disposeProductionPackReader;
    if (!dispose) return false;
    disposeProductionPackReader = null;
    const reader = root.querySelector<HTMLDialogElement>("#production-pack-reader")!;
    // The native modal must close before its disposer can return focus to the
    // opener; an open modal keeps everything outside it inert.
    if (typeof reader.close === "function") reader.close();
    else reader.removeAttribute("open");
    if (window.innerWidth > 760 && window.innerWidth < 1200) narrowWorkspace?.showControls();
    dispose();
    restoreProductionPackReader!();
    restoreProductionPackReader = null;
    return true;
  };
  const openProductionPackReader = (opener: HTMLElement): void => {
    const reader = productionPackHost.querySelector<HTMLDialogElement>("#production-pack-reader");
    if (!reader || disposeProductionPackReader) return;
    // The inspector can disappear at compact widths. Keep the modal outside
    // that subtree while retaining the document's scoped presentation styles.
    const parent = reader.parentNode!;
    const following = reader.nextSibling;
    const portal = document.createElement("div");
    portal.className = "tech-pack-presentation";
    portal.style.display = "contents";
    portal.addEventListener("click", handleProductionPackClick);
    root.append(portal);
    portal.append(reader);
    restoreProductionPackReader = () => { parent.insertBefore(reader, following); portal.remove(); };
    if (typeof reader.showModal === "function") reader.showModal();
    else reader.setAttribute("open", "");
    disposeProductionPackReader = activateModalFocus({
      panel: reader,
      root,
      initialFocus: reader.querySelector<HTMLElement>("#production-pack-reader-title")!,
      returnFocus: opener,
      onCancel: closeProductionPackReader,
    });
  };
  const renderProductionPack = (): void => {
    // A rerender always replaces the reader with the panel's new state, so an
    // open reader closes first and the new status message takes focus.
    const readerWasOpen = closeProductionPackReader();
    const active = document.activeElement instanceof HTMLElement && productionPackHost.contains(document.activeElement)
      ? document.activeElement : null;
    const focusId = active?.id || null;
    const focusSection = active?.dataset.packSectionToggle || null;
    const focusAction = active?.dataset.productionPackAction || null;
    const context = productionPackContext(projectWorkflow?.snapshot);
    productionPackHost.innerHTML = renderProductionPackPanel({
      preset: productionPackPreset,
      selectedSections: productionPackSections,
      controlsDisabled: !projectWorkflow || !context.ok || productionPackBlockedByFreshness
        || productionPackState.kind === "generating",
      canGenerate: Boolean(projectWorkflow && context.ok && !productionPackBlockedByFreshness && !productionPackCaptureMessage),
      state: productionPackCaptureMessage
        ? { kind: "unavailable", message: productionPackCaptureMessage } : productionPackState,
    });
    const selector = focusId ? `#${focusId}`
      : focusSection ? `[data-pack-section-toggle="${focusSection}"]`
        : focusAction ? `[data-production-pack-action="${focusAction}"]` : null;
    const replacement = selector ? productionPackHost.querySelector<HTMLElement>(selector) : null;
    if (replacement && !("disabled" in replacement && replacement.disabled)) replacement.focus({ preventScroll: true });
    if (productionPackFocusAfterGeneration && productionPackState.kind !== "generating") {
      productionPackFocusAfterGeneration = false;
      productionPackHost.querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')?.focus({ preventScroll: true });
    }
    if (readerWasOpen) productionPackHost.querySelector<HTMLElement>("[data-production-pack-status]")!.focus({ preventScroll: true });
  };
  const markProductionPackStale = (message: string): void => {
    productionPackRequest++;
    productionPackBlockedByFreshness = true;
    productionPackState = { kind: "stale", message };
    renderProductionPack();
  };
  const syncProductionPackSnapshot = (): void => {
    const nextKey = productionPackSnapshotStamp(projectWorkflow?.snapshot);
    if (nextKey === productionPackSnapshotKey) return;
    productionPackSnapshotKey = nextKey;
    productionPackRequest++;
    productionPackBlockedByFreshness = false;
    if (productionPackImportState.kind === "preview" || productionPackImportState.kind === "reading") {
      productionPackImportRequest++;
      productionPackImportBindingKey = null;
      productionPackImportState = {
        kind: "invalidated",
        message: "The saved style revision or scoped approval changed after preview. Select the package again to review the current head.",
      };
      renderProductionPackImport();
    }
    const context = productionPackContext(projectWorkflow?.snapshot);
    productionPackState = context.ok
      ? { kind: "stale", message: "The saved style revision or its review scope changed. Generate a new preview for the current revision." }
      : { kind: "unavailable", message: context.message };
    renderProductionPack();
  };
  const resolveProductionPackAttachments = async (revision: StyleRevisionRecord): Promise<ProductionPackAttachmentInput[]> => {
    const sources = new Map<string, string>();
    for (const surface of Object.values(revision.payload.design.surface as SurfaceBook)) {
      for (const candidate of surface.placements) {
        if (typeof candidate !== "object" || candidate === null) continue;
        const placement = candidate as { readonly assetId?: unknown; readonly sourceName?: unknown };
        if (typeof placement.assetId === "string" && typeof placement.sourceName === "string" && placement.sourceName.trim()) {
          sources.set(placement.assetId, placement.sourceName);
        }
      }
    }
    const attachments: ProductionPackAttachmentInput[] = [];
    for (const reference of revision.payload.artwork) {
      let name = reference.assetId;
      let mediaType = reference.mimeType;
      let sourceLabel: string | null = sources.get(reference.assetId) ?? "User-provided local artwork";
      let attribution: string | null = null;
      let bytes: Uint8Array;
      if (isLocalArtworkAssetId(reference.assetId)) {
        const stored = await loadArtworkAsset(reference.assetId, artworkAssetStore);
        if (!stored) throw new Error(`Local artwork ${reference.assetId} is missing. Choose or restore the local file, then retry.`);
        name = stored.name;
        mediaType = stored.mimeType;
        bytes = new Uint8Array(await stored.blob.arrayBuffer());
      } else {
        const bundled = ARTWORK_CATALOG.find((item) => item.assetId === reference.assetId);
        if (!bundled) throw new Error(`Artwork ${reference.assetId} is not available as a bundled or local asset. Re-add it through the artwork flow.`);
        const localUrl = new URL(bundled.image.localImageUrl, window.location.href);
        if (localUrl.origin !== window.location.origin || localUrl.protocol !== window.location.protocol
          || !["http:", "https:", "file:"].includes(localUrl.protocol)) {
          throw new Error(`Bundled artwork ${reference.assetId} is not available from this app's local origin. Open the local artwork preview in this app and retry.`);
        }
        const response = await fetch(localUrl.href, { credentials: "same-origin" });
        if (!response.ok) throw new Error(`Bundled local artwork ${reference.assetId} could not be read (HTTP ${response.status}). Retry in the app with its local artwork available.`);
        const responseUrl = new URL(response.url || localUrl.href, window.location.href);
        if (responseUrl.origin !== window.location.origin || responseUrl.protocol !== window.location.protocol) {
          throw new Error(`Bundled artwork ${reference.assetId} redirected outside the local app origin. The remote response was not used.`);
        }
        name = bundled.image.filename;
        mediaType = bundled.image.mimeType;
        sourceLabel = artworkSourceReferenceText(bundled);
        attribution = bundled.source.creditLine;
        bytes = new Uint8Array(await response.arrayBuffer());
      }
      attachments.push({
        assetId: reference.assetId,
        name,
        mediaType,
        sourceLabel,
        attribution,
        bytes,
      });
    }
    return attachments;
  };
  const readFreshProductionPackContext = async (): Promise<ProductionPackContextResult> => {
    const latest = await projectWorkflow!.repository.loadProject(projectWorkflow!.snapshot.project.id);
    return productionPackContext(latest);
  };
  const importCandidateFindings = (
    candidate: TechPackRecord,
    loaded: LoadedProject,
  ): ProductionPackImportPreview["findings"] => {
    if (candidate.pomData !== undefined
      && !sampleRoundsMatchStyleHistory(candidate.styleId, candidate.pomData, loaded.styleRevisions)) {
      return [{
        status: "INVALID",
        path: "pomData.sampleQaRounds",
        message: "A sample/QA round must target an existing revision in this style's immutable history.",
      }];
    }
    return [];
  };
  const inspectProductionPackImport = async (input: HTMLInputElement): Promise<void> => {
    const file = input.files?.[0];
    if (!file) return;
    const request = ++productionPackImportRequest;
    productionPackImportBindingKey = null;
    if (file.size > PRODUCTION_PACK_ARCHIVE_LIMIT) {
      productionPackImportState = { kind: "error", message: "The .techpack.zip file exceeds the 256 MiB compressed archive limit." };
      renderProductionPackImport();
      return;
    }
    if (!projectWorkflow) {
      productionPackImportState = { kind: "error", message: "Open a saved local style before reviewing a production-pack package." };
      renderProductionPackImport();
      return;
    }
    const expected = productionPackContext(projectWorkflow.snapshot);
    if (!expected.ok) {
      productionPackImportState = { kind: "error", message: expected.message };
      renderProductionPackImport();
      return;
    }
    const expectedKey = productionPackBindingKey(expected.value.binding);
    productionPackImportState = { kind: "reading", fileName: file.name };
    renderProductionPackImport();
    try {
      const fresh = await readFreshProductionPackContext();
      if (request !== productionPackImportRequest || !isCurrentMount()) return;
      if (!fresh.ok || productionPackBindingKey(fresh.value.binding) !== expectedKey) {
        productionPackImportState = {
          kind: "invalidated",
          message: fresh.ok
            ? "The saved style revision or scoped approval changed before package review. Reload the project and select the package again."
            : fresh.message,
        };
        renderProductionPackImport();
        return;
      }
      const archiveBytes = new Uint8Array(await file.arrayBuffer());
      if (request !== productionPackImportRequest || !isCurrentMount()) return;
      const result = await previewProductionPackImport({
        fileName: file.name,
        archiveBytes,
        revisionHistory: fresh.value.loaded.styleRevisions,
        currentHeadRevisionId: fresh.value.revision.revisionId,
        validateCandidate: (candidate) => importCandidateFindings(candidate, fresh.value.loaded),
      });
      if (request !== productionPackImportRequest || !isCurrentMount()) return;
      const after = await readFreshProductionPackContext();
      if (request !== productionPackImportRequest || !isCurrentMount()) return;
      if (!after.ok || productionPackBindingKey(after.value.binding) !== expectedKey) {
        productionPackImportState = {
          kind: "invalidated",
          message: after.ok
            ? "The saved style revision or scoped approval changed while this package was being checked. Select it again to review the current head."
            : after.message,
        };
        renderProductionPackImport();
        return;
      }
      productionPackImportBindingKey = expectedKey;
      productionPackImportState = {
        kind: "preview",
        fileName: file.name,
        result,
        currentApproval: after.value.record.approval,
      };
    } catch (error) {
      if (request !== productionPackImportRequest || !isCurrentMount()) return;
      productionPackImportBindingKey = null;
      productionPackImportState = {
        kind: "error",
        message: error instanceof Error ? error.message : "The package could not be checked against local revision history.",
      };
    }
    renderProductionPackImport();
  };
  const applyProductionPackImport = async (): Promise<void> => {
    if (!projectWorkflow || productionPackImportState.kind !== "preview" || !productionPackImportBindingKey) return;
    const { fileName, result } = productionPackImportState;
    const expectedKey = productionPackImportBindingKey;
    if (!productionPackImportCandidateEligible(result)) return;
    const current = productionPackContext(projectWorkflow.snapshot);
    if (!current.ok || productionPackBindingKey(current.value.binding) !== expectedKey
      || current.value.revision.revisionId !== result.baseRevision.revisionId) {
      productionPackImportBindingKey = null;
      productionPackImportState = {
        kind: "invalidated",
        message: "The style head or its scoped approval changed after preview. Select the package again and review its new diff.",
      };
      renderProductionPackImport();
      return;
    }
    const request = ++productionPackImportRequest;
    productionPackImportState = { kind: "applying", fileName };
    renderProductionPackImport();
    try {
      const fresh = await readFreshProductionPackContext();
      if (request !== productionPackImportRequest || !isCurrentMount()) return;
      if (!fresh.ok || productionPackBindingKey(fresh.value.binding) !== expectedKey
        || fresh.value.revision.revisionId !== result.baseRevision.revisionId) {
        productionPackImportBindingKey = null;
        productionPackImportState = {
          kind: "invalidated",
          message: "The saved head or scoped approval changed after preview. No apply was attempted; select the package again to review the current head.",
        };
        renderProductionPackImport();
        return;
      }
      const saved = await projectWorkflow.saveActiveTechPack(result.candidateRecord);
      if (request !== productionPackImportRequest || !isCurrentMount()) return;
      productionPackSnapshotKey = productionPackSnapshotStamp(saved);
      productionPackRequest++;
      productionPackBlockedByFreshness = false;
      const savedContext = productionPackContext(saved);
      productionPackState = savedContext.ok
        ? { kind: "stale", message: "The reviewed record was saved as a new revision. Generate a fresh production-pack preview for this revision." }
        : { kind: "unavailable", message: savedContext.message };
      productionPackImportBindingKey = productionPackSnapshotStamp(saved);
      productionPackImportState = {
        kind: "applied",
        styleId: saved.activeStyle.id,
        previousRevisionNumber: result.baseRevision.revisionNumber,
        revisionNumber: saved.activeStyle.techPack.revisionNumber,
      };
      renderProductionPack();
      renderProductionPackImport();
    } catch (error) {
      if (request !== productionPackImportRequest || !isCurrentMount()) return;
      productionPackImportBindingKey = null;
      productionPackImportState = {
        kind: "invalidated",
        message: `Apply could not be confirmed. Reopen or reload the local style and inspect its current revision before retrying. ${error instanceof Error ? error.message : "The save path returned an unknown error."}`,
      };
      renderProductionPackImport();
    }
  };
  const generateProductionPack = async (): Promise<void> => {
    if (!projectWorkflow || productionPackState.kind === "generating" || productionPackBlockedByFreshness
      || syncProductionPackCapture()) return;
    const expected = productionPackContext(projectWorkflow.snapshot);
    if (!expected.ok) {
      productionPackState = { kind: "unavailable", message: expected.message };
      renderProductionPack();
      return;
    }
    const request = ++productionPackRequest;
    productionPackState = { kind: "generating" };
    renderProductionPack();
    try {
      const fresh = await readFreshProductionPackContext();
      if (request !== productionPackRequest || !isCurrentMount()) return;
      if (!fresh.ok || productionPackBindingKey(fresh.value.binding) !== productionPackBindingKey(expected.value.binding)) {
        markProductionPackStale(fresh.ok
          ? "The saved revision or review scope changed in another window. Reload the project before generating a preview."
          : fresh.message);
        return;
      }
      const attachments = productionPackSections.includes("artwork")
        ? await resolveProductionPackAttachments(fresh.value.revision) : [];
      if (request !== productionPackRequest || !isCurrentMount()) return;
      const outputs = await createProductionPackOutputs({
        record: fresh.value.record,
        revision: fresh.value.revision,
        currentHeadRevisionId: fresh.value.revision.revisionId,
        preset: productionPackPreset,
        selectedSections: productionPackSections,
        attachments,
      });
      const after = await readFreshProductionPackContext();
      if (request !== productionPackRequest || !isCurrentMount()) return;
      if (!after.ok || !productionPackOutputMatchesCurrentRevision(outputs, after.value.binding)
        || productionPackBindingKey(expected.value.binding) !== productionPackBindingKey(after.value.binding)) {
        markProductionPackStale("The saved revision or review scope changed while the preview was generating. Reload the project, then generate again.");
        return;
      }
      productionPackBlockedByFreshness = false;
      productionPackState = { kind: "ready", outputs };
    } catch (error) {
      if (request !== productionPackRequest || !isCurrentMount()) return;
      productionPackState = {
        kind: "unavailable",
        message: `The production-pack preview could not be generated. ${error instanceof Error ? error.message : "Check the saved revision and local artwork, then retry."}`,
      };
    }
    renderProductionPack();
  };
  const downloadProductionPack = async (kind: "pdf" | "archive"): Promise<void> => {
    if (!projectWorkflow || productionPackState.kind !== "ready" || syncProductionPackCapture()) return;
    const outputs = productionPackState.outputs;
    const request = productionPackRequest;
    try {
      const fresh = await readFreshProductionPackContext();
      if (request !== productionPackRequest || !isCurrentMount()) return;
      if (!fresh.ok || !productionPackOutputMatchesCurrentRevision(outputs, fresh.value.binding)) {
        markProductionPackStale("This preview no longer matches the saved revision or review scope. Reload the project and generate a new preview before downloading.");
        return;
      }
      const bytes = kind === "pdf" ? outputs.pdfBytes : outputs.archiveBytes;
      const mime = kind === "pdf" ? "application/pdf" : "application/zip";
      const extension = kind === "pdf" ? "production-pack.pdf" : "techpack.zip";
      const filename = `${outputs.presentation.styleId}-r${outputs.presentation.revisionNumber}-${extension}`;
      const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer], { type: mime }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      productionPackState = {
        kind: "unavailable",
        message: `The ${kind === "pdf" ? "PDF" : "editable ZIP"} download could not start. ${error instanceof Error ? error.message : "Check browser download support, then retry."}`,
      };
      renderProductionPack();
    }
  };
  productionPackHost.addEventListener("change", (event) => {
    const target = event.target;
    if (target instanceof HTMLSelectElement && target.id === "production-pack-preset") {
      if (!(target.value in PRODUCTION_PACK_PRESETS)) return;
      productionPackPreset = target.value as ProductionPackPreset;
      productionPackSections = [...PRODUCTION_PACK_PRESETS[productionPackPreset]];
    } else if (target instanceof HTMLInputElement && target.dataset.packSectionToggle) {
      const section = target.dataset.packSectionToggle as ProductionPackSection;
      const selected = new Set(productionPackSections);
      if (target.checked) selected.add(section);
      else selected.delete(section);
      productionPackSections = PRODUCTION_PACK_PRESETS[productionPackPreset]
        .filter((candidate) => selected.has(candidate))
        .concat(PRODUCTION_PACK_SECTIONS.filter((candidate) => selected.has(candidate)
          && !PRODUCTION_PACK_PRESETS[productionPackPreset].includes(candidate)));
    } else return;
    productionPackRequest++;
    productionPackBlockedByFreshness = false;
    const context = productionPackContext(projectWorkflow?.snapshot);
    productionPackState = context.ok
      ? { kind: "stale", message: "Section selection changed. Generate a new preview to show the selected sections." }
      : { kind: "unavailable", message: context.message };
    renderProductionPack();
  });
  const handleProductionPackClick = (event: Event): void => {
    const tableScroll = event.target instanceof Element
      ? event.target.closest<HTMLButtonElement>("[data-pack-table-scroll]") : null;
    if (tableScroll) {
      const scope = tableScroll.closest(".tech-pack-reader") ?? productionPackHost;
      const tableWrap = scope.querySelector<HTMLDivElement>(".tech-pack-open-table-wrap");
      if (!tableWrap) return;
      tableWrap.scrollLeft = tableScroll.dataset.packTableScroll === "end"
        ? Math.max(0, tableWrap.scrollWidth - tableWrap.clientWidth) : 0;
      return;
    }
    const readerControl = event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-production-pack-reader], [data-pack-reader-jump]") : null;
    if (readerControl) {
      if (readerControl.dataset.productionPackReader === "close") closeProductionPackReader();
      else {
        const headingId = `production-pack-section-${readerControl.dataset.packReaderJump}`;
        [...readerControl.closest<HTMLElement>(".tech-pack-reader")!.querySelectorAll<HTMLElement>(".tech-pack-pack-section > h3")]
          .find((heading) => heading.id === headingId)?.focus();
      }
      return;
    }
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-production-pack-action], [data-production-pack-download]") : null;
    if (!target) return;
    if (target.dataset.productionPackAction === "generate") {
      productionPackFocusAfterGeneration = true;
      void generateProductionPack();
    } else if (target.dataset.productionPackAction === "read") {
      openProductionPackReader(target);
    } else if (target.dataset.productionPackDownload === "pdf" || target.dataset.productionPackDownload === "archive") {
      void downloadProductionPack(target.dataset.productionPackDownload);
    }
  };
  productionPackHost.addEventListener("click", handleProductionPackClick);
  productionPackImportHost.addEventListener("change", (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.dataset.productionPackImportFile !== undefined) {
      void inspectProductionPackImport(target);
    }
  });
  productionPackImportHost.addEventListener("click", (event) => {
    const target = event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-production-pack-import-action]") : null;
    if (target?.dataset.productionPackImportAction === "apply") void applyProductionPackImport();
  });
  productionPackImportHost.addEventListener("keydown", (event) => {
    if (!(event.target instanceof Element)) return;
    const region = event.target.closest<HTMLDivElement>(".tech-pack-import-table-wrap");
    if (!region || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    const distance = Math.max(48, Math.floor(region.clientWidth * 0.75));
    const maximum = Math.max(0, region.scrollWidth - region.clientWidth);
    const next = event.key === "ArrowRight"
      ? Math.min(maximum, region.scrollLeft + distance)
      : Math.max(0, region.scrollLeft - distance);
    if (next === region.scrollLeft) return;
    event.preventDefault();
    region.scrollLeft = next;
  });
  renderProductionPack();
  renderProductionPackImport();
  let productionPackObserver: MutationObserver | null = null;
  const recheckReadyProductionPack = async (): Promise<void> => {
    if (!projectWorkflow || productionPackState.kind !== "ready") return;
    const outputs = productionPackState.outputs;
    const request = productionPackRequest;
    try {
      const fresh = await readFreshProductionPackContext();
      if (request !== productionPackRequest || !isCurrentMount() || productionPackState.kind !== "ready"
        || productionPackState.outputs !== outputs) return;
      if (!fresh.ok || !productionPackOutputMatchesCurrentRevision(outputs, fresh.value.binding)) {
        markProductionPackStale("The saved revision or review scope changed while this tab was inactive. Reload the project, then generate a new preview.");
      }
    } catch {
      if (request === productionPackRequest && isCurrentMount()) {
        markProductionPackStale("The current saved revision could not be checked. Reopen the project before downloading this preview.");
      }
    }
  };
  const productionPackOnFocus = (): void => { void recheckReadyProductionPack(); void notesWorkspace?.refresh(); };
  const productionPackOnVisibility = (): void => {
    if (document.visibilityState === "visible") void recheckReadyProductionPack();
  };
  if (typeof MutationObserver !== "undefined") {
    productionPackObserver = new MutationObserver(() => {
      syncProductionPackSnapshot();
      phoneWorkspace?.refresh();
      refreshNotesSnapshot();
    });
    productionPackObserver.observe(projectManagerHost, { childList: true, subtree: true, attributes: true });
    productionPackObserver.observe(projectPersistenceState, { childList: true, characterData: true, attributes: true, subtree: true });
  }
  addMountWindowListener("focus", productionPackOnFocus);
  document.addEventListener("visibilitychange", productionPackOnVisibility);
  activeProductionPackCleanup = () => {
    closeProductionPackReader();
    productionPackObserver?.disconnect();
    window.removeEventListener("focus", productionPackOnFocus);
    document.removeEventListener("visibilitychange", productionPackOnVisibility);
  };
  const undoButton = root.querySelector<HTMLButtonElement>("#undo-pattern")!;
  const redoButton = root.querySelector<HTMLButtonElement>("#redo-pattern")!;

  // The guided journey (F2): a coached Start→Output path over the existing views.
  // Its state is presentation-only and persisted separately from the pattern.
  // The first-run repository creates a starter design so the editor has valid
  // data, but that starter is not evidence that the person has left Garment.
  const journeyLoad = loadJourneyWithStatus(Boolean(saved && !projectWorkflow?.initializedFirstRun));
  let tutorialStorageUnavailable = !journeyLoad.storageAvailable;
  let journey = journeyLoad.state;
  let measurementRoute: "guided" | "editor" = "editor";
  let measurementCapture: MeasurementCaptureSession | null = null;
  // Shown after leaving guided capture, until the next stage or style change.
  let editorReturnNotice = false;
  const captureDrafts = new Map<string, CaptureDraft>();
  // Routes of styles and garments that are not open. Kept for this visit only, never stored.
  const heldRoutes = new Map<string, {
    readonly session: MeasurementCaptureSession;
    readonly drafts: ReadonlyMap<string, CaptureDraft>;
    readonly saveError: string | null;
    readonly guided: boolean;
  }>();
  /** The garment whose route was open when each style was left. */
  const openRouteGarments = new Map<string, string>();
  const routeKey = (styleId: string | null | undefined, garment: string): string => `${styleId ?? ""}:${garment}`;
  // Waits that a change of style, garment, route or reading must not cut into. While one is
  // pending, actions are refused rather than queued; its operation releases it however it ends.
  type ActionHold = { readonly activity: string; readonly values: ReadonlyMap<EventTarget, string> };
  let actionHold: ActionHold | null = null;
  const holdActions = (activity: string): (() => void) => {
    const hold: ActionHold = {
      activity,
      values: new Map([...root.querySelectorAll<HTMLInputElement>("input, select, textarea")]
        .map((control) => [control, control.value])),
    };
    actionHold = hold;
    return () => { if (actionHold === hold) actionHold = null; };
  };
  const refuseWhileHeld = (): boolean => {
    if (!actionHold) return false;
    flash(`Please wait while ${actionHold.activity}. Nothing was changed.`, UI_INLINE.lineActive);
    return true;
  };
  const guardHeldAction = (event: Event): void => {
    if (!actionHold) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    // A press is followed by its click, which carries the message. A cancelled beforeinput has no input after it.
    if (event.type === "pointerdown" || event.type === "mousedown") return;
    const before = actionHold.values.get(event.target!);
    if (before !== undefined && (event.type === "input" || event.type === "change")) {
      (event.target as HTMLInputElement).value = before;
    }
    refuseWhileHeld();
  };
  for (const type of ["click", "pointerdown", "mousedown", "beforeinput", "input", "change", "drop"]) {
    root.addEventListener(type, guardHeldAction, true);
    registerMountCleanup(() => root.removeEventListener(type, guardHeldAction, true));
  }
  /** False once this mount, or the style or garment a project wait began with, has gone. */
  const unchangedSince = (): (() => boolean) => {
    const current = (): string => routeKey(projectWorkflow!.snapshot.activeStyle.id, recipe.name);
    const began = current();
    return () => isCurrentMount() && current() === began;
  };
  /** Applies a change only after pending writes finish, holding other actions meanwhile. */
  const afterPendingWrites = (
    flush: () => Promise<void>, apply: () => void, fail: (error: unknown) => void,
  ): void => {
    const unchanged = unchangedSince();
    // With nothing in flight the flush settles before another action can arrive.
    const release = writesPending() ? holdActions("pending changes are saved") : null;
    void flush().then(() => {
      release?.();
      if (unchanged()) apply();
    }).catch(fail).finally(() => release?.());
  };
  let captureAnnouncement: string | null = null;
  let captureIdSequence = 0;
  const captureUuid = (): string => {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    captureIdSequence += 1;
    const time = Date.now().toString(16).padStart(12, "0").slice(-12);
    const tail = captureIdSequence.toString(16).padStart(12, "0").slice(-12);
    return `00000000-0000-4000-8000-${(time + tail).slice(-12)}`;
  };
  const captureNow = (): string => new Date().toISOString();
  type GradePlanPanelState = {
    readonly styleId: string;
    loading: boolean;
    plan: GradePlanRecord | null;
    captureAvailable: boolean;
    context: GradePlanContext | null;
    message: string | null;
    dirty: boolean;
    semanticPending?: boolean;
  };
  let gradePlanState: GradePlanPanelState | null = null;
  let pendingGradeRefresh: { plan: GradePlanRecord; head: string } | null = null;
  let disposeGradeRefreshFocus: (() => void) | null = null;
  const closeGradeRefresh = (): void => {
    root.querySelector<HTMLElement>("#grade-plan-refresh-confirm")?.setAttribute("hidden", "");
    pendingGradeRefresh = null;
    disposeGradeRefreshFocus?.();
    disposeGradeRefreshFocus = null;
  };
  registerMountCleanup(closeGradeRefresh);
  let gradePlanLoadSequence = 0;
  let gradePlanSelectedLabel: string | null = null;
  let captureSaveTimer: number | null = null;
  registerMountCleanup(() => {
    if (captureSaveTimer !== null) window.clearTimeout(captureSaveTimer);
    captureSaveTimer = null;
  });
  let captureWrite = Promise.resolve();
  let captureWritesPending = 0;
  let captureSaveError: string | null = null;
  const saveCaptureNow = async (): Promise<void> => {
    if (captureSaveTimer !== null) {
      window.clearTimeout(captureSaveTimer);
      captureSaveTimer = null;
    }
    // A debounce can only be scheduled after these values are present, and all
    // state transitions flush it before clearing the active capture.
    const workflow = projectWorkflow!;
    const session = measurementCapture!;
    const drafts = serializeCaptureDrafts(session, captureDrafts);
    captureWritesPending++;
    // The written route may have been set aside meanwhile: the result is its own, not the open route's.
    const recordSaveResult = (saveError: string | null): void => {
      if (measurementCapture?.id === session.id) {
        captureSaveError = saveError;
        return;
      }
      for (const [key, held] of heldRoutes) {
        if (held.session.id === session.id) heldRoutes.set(key, { ...held, saveError });
      }
    };
    const write = captureWrite.then(async () => {
      projectPersistenceState.textContent = "Saving guided measurements…";
      projectPersistenceState.dataset.state = "saving";
      await workflow.saveMeasurementCapture(session, drafts);
      recordSaveResult(null);
      if (measurementCapture?.id === session.id) {
        projectPersistenceState.textContent = "Guided measurements saved in this style";
        projectPersistenceState.dataset.state = "saved";
      }
    });
    captureWrite = write.catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "Guided measurements could not be saved.";
      recordSaveResult(message);
      projectPersistenceState.textContent = message;
      projectPersistenceState.dataset.state = "failed";
    }).finally(() => { captureWritesPending--; });
    await captureWrite;
    if (captureSaveError) throw new Error(captureSaveError);
    if (projectWorkflow && customOneSizeStyle() && projectWorkflow.snapshot.activeStyle.recipeId === session.recipeId) {
      loadGradePlanPanel(projectWorkflow.snapshot.activeStyle.id);
    }
  };
  const scheduleCaptureSave = (): void => {
    if (!projectWorkflow || !measurementCapture) return;
    if (captureSaveTimer !== null) window.clearTimeout(captureSaveTimer);
    captureSaveTimer = window.setTimeout(() => {
      captureSaveTimer = null;
      void saveCaptureNow().catch(() => undefined);
    }, 250);
  };
  const flushCaptureSave = async (): Promise<void> => {
    if (captureSaveTimer !== null) await saveCaptureNow();
    await captureWrite;
    if (captureSaveError) throw new Error(captureSaveError);
  };
  /** Move the open route, whole, under its own style and garment. */
  const setRouteAside = (): void => {
    if (!measurementCapture) return;
    // A debounced entry belongs to the route being set aside: write it first.
    if (captureSaveTimer !== null) void saveCaptureNow().catch(() => undefined);
    heldRoutes.set(routeKey(measurementCapture.styleId, measurementCapture.recipeId), {
      session: measurementCapture, drafts: new Map(captureDrafts), saveError: captureSaveError,
      guided: measurementRoute === "guided",
    });
    measurementCapture = null;
    captureDrafts.clear();
    captureAnnouncement = null;
    captureSaveError = null;
    measurementRoute = "editor";
  };
  const takeRoute = (styleId: string | undefined, garment: string): void => {
    const key = routeKey(styleId, garment);
    const held = heldRoutes.get(key);
    if (!held) return;
    heldRoutes.delete(key);
    measurementCapture = held.session;
    held.drafts.forEach((draft, fieldId) => captureDrafts.set(fieldId, draft));
    captureSaveError = held.saveError;
    measurementRoute = held.guided ? "guided" : "editor";
    // Readings whose write failed exist only here, so try again.
    if (captureSaveError !== null) scheduleCaptureSave();
  };
  /** Undo and Load can bring a garment back without a garment choice. */
  const followGarment = (): void => {
    const styleId = projectWorkflow?.snapshot.activeStyle.id;
    if (!heldRoutes.has(routeKey(styleId, recipe.name))) return;
    setRouteAside();
    takeRoute(styleId, recipe.name);
  };
  const openGuidedCapture = async (): Promise<void> => {
    try {
      if (projectWorkflow) {
        const unchanged = unchangedSince();
        const release = holdActions("guided measurements open");
        try {
          // Finish any pending write before reading it back.
          await flushCaptureSave().catch(() => undefined);
          // Readings still held here after a failed write are newer than storage.
          const keepHeld = captureSaveError !== null && captureSessionMatchesRecipe(measurementCapture, recipe.name);
          const record = keepHeld ? null : await projectWorkflow.loadMeasurementCapture(recipe.name);
          if (!unchanged()) return;
          if (keepHeld) {
            scheduleCaptureSave();
          } else {
            // Another garment's route is set aside, not overwritten.
            if (measurementCapture?.recipeId !== recipe.name) setRouteAside();
            captureDrafts.clear();
            if (record) {
              measurementCapture = record.session;
              for (const draft of record.drafts) captureDrafts.set(draft.fieldId, {
                rawValue: draft.rawValue, unit: draft.enteredUnit, error: null, sourceNote: draft.sourceNote,
                method: draft.captureMethod, captureDate: draft.captureDate, measurer: draft.measurer,
              });
            } else {
              measurementCapture = createMeasurementCaptureSession(
                captureUuid(), recipe.name, captureNow(), projectWorkflow.snapshot.activeStyle.id,
              );
            }
          }
        } finally {
          release();
        }
      } else {
        // Without project storage, readings kept from this visit are the only copy.
        if (measurementCapture?.recipeId !== recipe.name) setRouteAside();
        measurementCapture = captureSessionForRecipe(measurementCapture, recipe.name,
          () => createMeasurementCaptureSession(captureUuid(), recipe.name, captureNow()));
      }
      captureSaveError = null;
      measurementRoute = "guided";
      captureAnnouncement = measurementCapture!.fields.some((field) => field.readings.length > 0)
        ? "Your saved guided measurements and unfinished entries are ready to review."
        : "Guided measurement capture opened. Each field explains its meaning and use.";
      setStep("measure");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Saved guided measurements could not be loaded.";
      projectPersistenceState.textContent = message;
      projectPersistenceState.dataset.state = "failed";
      flash(message, UI_INLINE.lineActive);
    }
  };
  let celebrating = false; // the light, dismissible export confirmation
  let styleReviewed = false;
  let checkReviewed = false;
  let outputRevision = 0;
  let savedRevision = 0;
  let designRevision = 0;
  let savedDesignRevision = 0;
  let persistentOutputRevision = 0;
  let savedPersistentOutputRevision = 0;
  let history: HistoryState<DraftSnapshot> = emptyHistory();
  let historyPresent: DraftSnapshot | null = null;
  let recoveryTrackingEnabled = false;
  let pendingRecovery: Omit<RecoveryFile, "v"> | null = projectWorkflow?.snapshot.activeRecovery?.payload ?? null;
  if (!projectWorkflow) {
    const recoveryRead = readRecoveryFromStorage();
    if (recoveryRead.ok) pendingRecovery = recoveryRead;
  }
  let pendingLoad: Omit<SaveFile, "v"> | null = null;
  let pendingLoadFocus: HTMLElement | null = null;
  let currentNotes: readonly Note[] = [];
  const ignoredGuidance = new Set<string>();
  const selectedControlPages = new Map<JourneyStep, number>();
  let patternMeasurementNavigation: PatternMeasurementNavigation | null = null;
  let patternMeasurementFeedback = "";

  let targetStyle = initialWorkspace.targetStyle;
  let artworkLibraryQuery = "";
  let artworkLibraryCategory: ArtworkCategory | "" = "";
  let artworkLibraryGarmentFamily: ArtworkGarmentFamily | "" = "";
  let artworkLibraryPieceRoleGroup: ArtworkPieceRoleGroup | "" = "";
  let artworkLibraryPrintUseFilter: ArtworkPrintUse | "" = "";
  let artworkLibraryAssessmentUse: ArtworkPrintUse = "placement";
  let artworkLibraryTargetIndex = "";
  let artworkLibraryTargetStyle = "";
  let artworkLibraryActionMessage = "Choose a reference to stage a new placement or attach it to a selected placement.";
  let artworkLibraryOpen = false;
  let stretchFabric = STRETCH_FABRICS.find((f) => f.name === initialWorkspace.stretchFabric)!;
  // A persisted workspace may still be carrying the original per-garment
  // material default. Treat that as a default so selecting another garment
  // can adopt its own construction-family material. A non-default saved
  // material remains an explicit user choice.
  let materialSelectionExplicit = saved !== null
    && saved.workspace.stretchFabric !== defaultStretchFabricForGarment(initialWorkspace.garment);
  let view: ViewName = saved ? initialWorkspace.view : stepView(journey.step);
  let technicalFlatFace: TechnicalFlatViewKind = "FRONT_FLAT";
  let bodyCroquisView: BodyCroquisView = initialWorkspace.bodyCroquisView;
  let editRoleId = recipe.editRole ?? "front";
  let editedFront: Piece | null = null; // transient pointer preview; committed moves live in semanticEdits
  let dragStart: { readonly handle: Handle; readonly piece: Piece; readonly roleId: string } | null = null;
  let selectedId: string | null = null; // handle highlighted in the editor
  let semanticSourceCache: SemanticSourceRuntime | null = null;
  let semanticEvaluationCache: {
    readonly sourceKey: string;
    readonly document: SemanticEditDocument;
    readonly result: SemanticEditEvaluation;
  } | null = null;
  let semanticEditFeedback = "";
  let fabricWidth = initialWorkspace.fabricWidth;
  let fabricWidthRaw = String(fabricWidth);
  let nestScope: "single" | "marker" = initialWorkspace.nestScope;
  // Nesting-intelligence planning state. Raw strings stay verbatim (invalid
  // included) like measurement inputs; the section persists validated values.
  let nestBufferRaw = "10";
  let nestAvailableRaw = "";
  let nestNap = true;
  const savedIntel = saved?.nestingIntelligence;
  if (savedIntel !== undefined) {
    nestBufferRaw = String(savedIntel.bufferPct);
    nestAvailableRaw = savedIntel.availableLengthCm === null ? "" : String(savedIntel.availableLengthCm);
    nestNap = savedIntel.napAware;
  }
  /** Nesting-intelligence planning state as validated numbers. Raw strings
   * stay in the inputs; only finite usable values reach the estimators. */
  const parseNestBuffer = (): number =>
    nestBufferRaw.trim() === "" ? NaN : Number(nestBufferRaw);
  const parseFabricWidth = (): number => fabricWidthRaw.trim() === "" ? NaN : Number(fabricWidthRaw);
  const fabricWidthError = (): string | null => Number.isFinite(parseFabricWidth()) && parseFabricWidth() > 0
    ? null : "Fabric width: enter a finite number above 0 cm. Invalid width is not saved.";
  const nestIntelErrors = (): Map<string, string> => {
    const errors = new Map<string, string>();
    const widthProblem = fabricWidthError();
    if (widthProblem) errors.set("fabric-width", widthProblem);
    const bufferProblem = bufferError(parseNestBuffer());
    if (bufferProblem) errors.set("nesting-buffer", bufferProblem);
    const availableProblem = availableLengthError(nestAvailableRaw);
    if (availableProblem) errors.set("nesting-available", availableProblem);
    return errors;
  };
  /** Push the current nest result through the planning readout into the panel. */
  const renderNestIntel = (requiredLengthCm: number, utilization: number): void => {
    const readout = nestIntelReadout(requiredLengthCm, utilization, nestBufferRaw,
      nestAvailableRaw, nestNap, nestScope === "marker" ? "Graded marker" : "Single size", fabricWidthError());
    const set = (id: string, text: string): void => {
      root.querySelector<HTMLElement>(`#${id}`)!.textContent = uiqOperationalClarityEnabled
        ? text.replace(/ · $/, "")
        : text;
    };
    set("nest-intel-scope", readout.scope);
    set("nest-required", readout.required);
    set("nest-planned", readout.planned);
    set("nest-waste", readout.waste);
    set("nest-available-state", readout.available);
    set("nest-verdict", readout.verdict);
    set("nest-nap-notice", readout.nap);
    set("error-nest-buffer", readout.bufferError);
    set("error-nest-available", readout.availableError);
    const bufferInput = root.querySelector<HTMLInputElement>("#nest-buffer")!;
    bufferInput.setAttribute("aria-invalid", String(readout.bufferError !== ""));
    bufferInput.setCustomValidity(readout.bufferError);
    const availableInput = root.querySelector<HTMLInputElement>("#nest-available")!;
    availableInput.setAttribute("aria-invalid", String(readout.availableError !== ""));
    availableInput.setCustomValidity(readout.availableError);
  };
  let exportStep = projectWorkflow && isCustomOneSizeStyle(projectWorkflow.snapshot.activeStyle)
    ? 0 : initialWorkspace.exportStep;
  let activeDim: string | null = null; // the measurement field spotlighted on the body view
  let hoveredDim: string | null = null;
  let focusedDim: string | null = null;
  let inspectionZoom = 1;
  let previewActive = false;
  const previewLabel = (): string => ["trouser", "jeans", "shorts", "jogger", "hoodie"].includes(recipe.name)
    ? "Component overview" : "Schematic silhouette";
  let inactiveInspection = { zoom: 1, left: 0, top: 0 };

  const currentWorkspace = (): Workspace => ({ garment: recipe.name, targetStyle, stretchFabric: stretchFabric.name,
    view, bodyCroquisView, exportStep, fabricWidth, nestScope, starterOrigin, teeConstruction });
  const exportRecipeName = (): string =>
    starterOrigin?.entryId === TROUSER_CARGO_ENTRY_ID && recipe.name === "trouser" ? "cargo-trouser"
      : starterOrigin?.entryId === TROUSER_BOOTCUT_ENTRY_ID && recipe.name === "trouser" ? "bootcut-trouser"
      : starterOrigin?.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID && recipe.name === "trouser" ? "elastic-pullon-trouser"
      : starterOrigin?.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID && recipe.name === "trouser" ? "pleated-front-trouser"
      : starterOrigin?.entryId === TROUSER_BARREL_LEG_ENTRY_ID && recipe.name === "trouser" ? "barrel-leg-trouser"
      : starterOrigin?.entryId === TROUSER_TAPERED_ENTRY_ID && recipe.name === "trouser" ? "tapered-trouser"
      : starterOrigin?.entryId === TROUSER_WIDE_LEG_ENTRY_ID && recipe.name === "trouser" ? "wide-leg-trouser"
      : starterOrigin?.entryId === TROUSER_CLASSIC_STRAIGHT_ENTRY_ID && recipe.name === "trouser" ? "classic-straight-trouser"
      : starterOrigin?.entryId === SKIRT_BIAS_CUT_ENTRY_ID && recipe.name === "skirt" ? "bias-cut-skirt"
      : starterOrigin?.entryId === SKIRT_CIRCLE_ENTRY_ID && recipe.name === "skirt" ? "circle-skirt"
      : starterOrigin?.entryId === SKIRT_PENCIL_ENTRY_ID && recipe.name === "skirt" ? "pencil-like-skirt"
      : starterOrigin?.entryId === SKIRT_A_LINE_ENTRY_ID && recipe.name === "skirt" ? "a-line-like-skirt"
      : starterOrigin?.entryId === SKIRT_GATHERED_ENTRY_ID && recipe.name === "skirt" ? "gathered-pull-on-skirt"
      : starterOrigin?.entryId === SKIRT_BOX_PLEAT_ENTRY_ID && recipe.name === "skirt" ? "pleated-skirt-box-pleat-guide"
      : starterOrigin?.entryId === SKIRT_TIERED_ENTRY_ID && recipe.name === "skirt" ? "tiered-gathered-skirt"
      : starterOrigin?.entryId === SKIRT_WRAP_ENTRY_ID && recipe.name === "skirt" ? "wrap-skirt-front-overlap"
      : starterOrigin?.entryId === WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID && recipe.name === "woven-shirt" ? "woven-shirt-band-collar"
      : starterOrigin?.entryId === WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID && recipe.name === "woven-shirt" ? "woven-shirt-camp-collar"
      : starterOrigin?.entryId === WOVEN_SHIRT_TUNIC_LONGLINE_ENTRY_ID && recipe.name === "woven-shirt" ? "woven-shirt-tunic-longline"
      : starterOrigin?.entryId === POLO_BAND_COLLAR_ENTRY_ID && recipe.name === "polo" ? "polo-band-collar"
      : starterOrigin?.entryId === POLO_ZIP_PLACKET_ENTRY_ID && recipe.name === "polo" ? "polo-zip-placket"
      : starterOrigin?.entryId === POLO_LOW_EASE_ENTRY_ID && recipe.name === "polo" ? "polo-low-ease"
      : starterOrigin?.entryId === POLO_LONGLINE_ENTRY_ID && recipe.name === "polo" ? "polo-longline"
      : starterOrigin?.entryId === POLO_CROPPED_ENTRY_ID && recipe.name === "polo" ? "polo-cropped"
      : starterOrigin?.entryId === POLO_RELAXED_ENTRY_ID && recipe.name === "polo" ? "polo-relaxed"
      : starterOrigin?.entryId === POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID && recipe.name === "polo" ? "polo-classic-long-sleeve"
      : starterOrigin?.entryId === TANK_N08_ENTRY_ID && recipe.name === "tank" ? "shelf-lined-tank"
      : starterOrigin?.entryId === TANK_N04_ENTRY_ID && recipe.name === "tank" ? "square-neck-tank"
      : starterOrigin?.entryId === TANK_RACERBACK_ENTRY_ID && recipe.name === "tank" ? "racerback-tank"
      : recipe.name === "tee" && teeConstruction === "raglan" ? "tee-raglan" : recipe.name;
  const currentSavedDesign = (): SavedDesign | null => {
    if (fabricWidthError()) return null;
    const result = deserialize(serialize(measurements, fabric, garmentOptions, currentWorkspace(), appearance, surfaceBook, {
      bufferPct: nestBufferRaw.trim() === "" ? NaN : Number(nestBufferRaw),
      availableLengthCm: nestAvailableRaw.trim() === "" ? null : Number(nestAvailableRaw),
      napAware: nestNap,
    }, semanticEdits));
    if (!result.ok) return null;
    const { ok: _ok, ...design } = result;
    return design;
  };
  const gradePlanDesignIsSaved = (): boolean => designRevision === savedDesignRevision;
  const gradePlanOutputBaseIsSaved = (): boolean => gradePlanDesignIsSaved()
    && persistentOutputRevision === savedPersistentOutputRevision;
  const gradePlanOutputSaveMessage = "Save the style, then refresh, review, and approve its grade plan before exporting graded sizes or whole-run files.";
  const blankSavedDesignForGarment = (
    blankRecipe: GarmentRecipe = garmentByName(DEFAULT_WORKSPACE.garment),
  ): SavedDesign => {
    const workspace = {
      ...DEFAULT_WORKSPACE,
      garment: blankRecipe.name,
      targetStyle: blankRecipe.styles[0]!.name,
      stretchFabric: defaultStretchFabricForGarment(blankRecipe.name),
      exportStep: 0,
      nestScope: "single" as const,
    };
    const result = deserialize(serialize(STANDARD_M, DEFAULT_FABRIC,
      { [blankRecipe.name]: defaultGarmentOptions(blankRecipe.options ?? [], undefined, workspace.targetStyle) },
      workspace, DEFAULT_APPEARANCE));
    if (!result.ok) throw new Error(`Default style is invalid: ${result.error}`);
    const { ok: _ok, ...design } = result;
    return design;
  };
  const blankSavedDesign = (): SavedDesign => blankSavedDesignForGarment();
  const copyOptions = (options: GarmentOptionsByRecipe): GarmentOptionsByRecipe =>
    Object.fromEntries(Object.entries(options).map(([name, values]) => [name, { ...values }])) as GarmentOptionsByRecipe;
  const currentRawMeasurements = (): Partial<Record<keyof Measurements, string>> =>
    Object.fromEntries([...root.querySelectorAll<HTMLInputElement>("input[data-field]")]
      .map((input) => [input.dataset.field, input.value])) as Partial<Record<keyof Measurements, string>>;
  const optionDefinitionsForRecipe = (
    forRecipe: GarmentRecipe = recipe, origin: Pick<StarterOrigin, "entryId"> | null = starterOrigin,
  ) => starterOptionDefinitions(forRecipe, origin?.entryId);
  const currentRawOptions = (): Record<string, Record<string, string>> => ({
    [recipe.name]: Object.fromEntries([...root.querySelectorAll<HTMLInputElement>("input[data-option]")]
      .filter((input) => {
        const id = input.dataset.option!;
        const definition = optionDefinitionsForRecipe().find((option) => option.id === id);
        return !definition?.optional || Object.prototype.hasOwnProperty.call(garmentOptions[recipe.name] ?? {}, id);
      })
      .map((input) => [input.dataset.option, input.value])),
  });
  const captureDraftSnapshot = (): DraftSnapshot => ({
    measurements: { ...measurements },
    rawMeasurements: currentRawMeasurements(),
    fabric,
    appearance: { ...appearance },
    garmentOptions: copyOptions(garmentOptions),
    rawOptions: currentRawOptions(),
    garment: recipe.name,
    teeConstruction,
    targetStyle,
    stretchFabric: stretchFabric.name,
    materialSelectionExplicit,
    view,
    bodyCroquisView,
    exportStep,
    fabricWidth,
    nestScope,
    starterOrigin,
  });
  const captureRecoveryFile = (): Omit<RecoveryFile, "v"> => ({
    savedAt: Date.now(),
    measurements: Object.fromEntries(FIELDS.map((field) => [field.id,
      Number.isFinite(measurements[field.id]) ? measurements[field.id] : null])) as RecoveryFile["measurements"],
    rawMeasurements: currentRawMeasurements(),
    fabric,
    appearance: { ...appearance },
    garmentOptions: Object.fromEntries(Object.entries(garmentOptions).map(([name, values]) => [name,
      Object.fromEntries(Object.entries(values).map(([id, value]) => [id, Number.isFinite(value) ? value : null]))])),
    rawOptions: currentRawOptions(),
    workspace: currentWorkspace(),
    materialSelectionExplicit,
    surface: surfaceBook,
    rawNestingIntelligence: { buffer: nestBufferRaw, available: nestAvailableRaw, napAware: nestNap },
    semanticEdits,
  });
  const sameSnapshot = (left: DraftSnapshot, right: DraftSnapshot): boolean =>
    JSON.stringify(left) === JSON.stringify(right);
  const syncHistoryControls = (): void => {
    undoButton.disabled = history.past.length === 0;
    redoButton.disabled = history.future.length === 0;
  };
  const renderRecoveryPrompt = (): void => {
    if (!pendingRecovery) {
      recoveryHost.replaceChildren();
      return;
    }
    const recoveryMessage = uiqOperationalClarityEnabled
      ? "Your last saved version stays unchanged until you choose Save. Recover the latest local draft? It may contain incomplete values, so drafting and export stay paused until they are corrected."
      : "Recover the last local edit? It may contain incomplete values; drafting and export stay paused until they are corrected.";
    recoveryHost.innerHTML = `<div class="workspace-recovery-card" role="dialog" aria-modal="true" aria-labelledby="workspace-recovery-title">` +
      `<h2 id="workspace-recovery-title">Unfinished draft found</h2>` +
      `<p>${recoveryMessage}</p>` +
      `<div class="workspace-recovery-actions"><button id="recovery-discard" type="button">Discard draft</button>` +
      `<button id="recovery-accept" type="button">Recover draft</button></div></div>`;
    recoveryHost.querySelector<HTMLButtonElement>("#recovery-discard")!.addEventListener("click", () => {
      pendingRecovery = null;
      clearStoredRecovery();
      renderRecoveryPrompt();
    });
    recoveryHost.querySelector<HTMLButtonElement>("#recovery-accept")!.addEventListener("click", () => {
      if (pendingRecovery) acceptRecovery(pendingRecovery);
    });
    recoveryHost.querySelector<HTMLButtonElement>("#recovery-accept")!.focus();
  };

  function clearStoredRecovery(styleId?: string): void {
    if (projectWorkflow) {
      const recoveryStyleId = styleId ?? projectWorkflow.snapshot.activeStyle.id;
      void projectWorkflow.clearRecovery(recoveryStyleId).then(() => {
        if (projectWorkflow.snapshot.activeStyle.id === recoveryStyleId && outputRevision === savedRevision) {
          projectPersistenceState.textContent = "Saved in this style";
          projectPersistenceState.dataset.state = "saved";
        }
      }).catch((error: unknown) => {
        if (projectWorkflow.snapshot.activeStyle.id !== recoveryStyleId) return;
        projectPersistenceState.textContent = `Recovery clear failed: ${error instanceof Error ? error.message : "storage error"}`;
        projectPersistenceState.dataset.state = "failed";
      });
      return;
    }
    clearRecoveryFromStorage();
  }

  /** Design options live per recipe, never in body measurements. Existing saved
   * values stay verbatim so guidance can explain an invalid combination. */
  const activeOptionDefinitions = (
    forRecipe: GarmentRecipe = recipe, style = targetStyle, origin = starterOrigin,
  ) => optionDefinitionsForRecipe(forRecipe, origin).filter((option) =>
    (option.appliesToStyle === undefined || option.appliesToStyle === style)
      && optionAppliesToStarterEntry(option, origin?.entryId))
      .map((option) => {
        if (origin?.entryId === WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID && forRecipe.name === "woven-shirt" && option.id === "buttonCount") {
          return { ...option, help: "Use 6 or 7 whole front-placket buttons. This standless W06 collar has no additional stand button." };
        }
        if (origin?.entryId === WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID && forRecipe.name === "woven-shirt" && option.id === "buttonCount") {
          return { ...option, help: "Use 6 or 7 whole front-placket buttons. W07 has no additional collar-band button or buttonhole." };
        }
        if (origin?.entryId === WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID && forRecipe.name === "woven-shirt" && option.id === "bandCollarHeight") {
          return { ...option, label: "Finished collar-band height", help: "Sets the finished digital height of both band layers; this is an editable software choice, not a physical standard." };
        }
        if (origin?.entryId === POLO_BAND_COLLAR_ENTRY_ID && forRecipe.name === "polo" && option.id === "standHeight") {
          return { ...option, label: "Finished band height", help: "Sets the modeled height of the two-layer collar band; this is an editable software choice, not a physical standard." };
        }
        if (origin?.entryId !== POLO_ZIP_PLACKET_ENTRY_ID || forRecipe.name !== "polo") return option;
        if (option.id === "placketLength") {
          return { ...option, label: "Modeled zipper opening length", help: "Sets the modeled centered zipper opening length; this is a software choice, not a physical zipper specification." };
        }
        if (option.id === "placketWidth") {
          return { ...option, label: "Finished zipper-placket width", help: "Sets the visible finished digital placket area; it does not specify a physical zipper-tape width." };
        }
        return option;
      });
  const recipeUserOptions = (forRecipe: GarmentRecipe): GarmentOptions =>
    garmentOptionsForStyle(
      optionDefinitionsForRecipe(forRecipe), garmentOptions[forRecipe.name] ?? {}, targetStyle, true, starterOrigin?.entryId,
    );
  const recipeOptions = (forRecipe: GarmentRecipe = recipe): GarmentOptions =>
    starterRouteOptions(forRecipe, recipeUserOptions(forRecipe), targetStyle, starterOrigin?.entryId);
  const racerbackBodyControlOffsetCm = (): number | undefined =>
    starterOrigin?.entryId === TANK_RACERBACK_ENTRY_ID && recipe.name === "tank"
      ? tankRacerbackControlOffsetCm(recipeOptions()[TANK_RACERBACK_BACK_CUT_IN_OPTION_ID] ?? 0)
      : undefined;
  const supportsTeeVBand = (forRecipe: GarmentRecipe = recipe): boolean =>
    forRecipe.name === "tee" || forRecipe.name === "fitted";
  const teeVBandFamilyLabel = (forRecipe: GarmentRecipe = recipe): string =>
    forRecipe.name === "fitted" ? "Fitted Tee" : "T06";
  const hasActiveVBand = (
    forRecipe: GarmentRecipe = recipe,
    options: GarmentOptions = recipeOptions(forRecipe),
  ): boolean => supportsTeeVBand(forRecipe) && isTeeVNeckActive(options);
  const hasActiveFittedScoopNeckband = (
    forRecipe: GarmentRecipe = recipe,
    options: GarmentOptions = recipeOptions(forRecipe),
  ): boolean => forRecipe.name === "fitted" && isTeeScoopNeckActive(options);
  const hasSelectedSizeVBandControls = (
    forRecipe: GarmentRecipe = recipe,
    options: GarmentOptions = recipeOptions(forRecipe),
  ): boolean => forRecipe.name === "tee"
    || (forRecipe.name === "fitted" && (hasActiveVBand(forRecipe, options)
      || hasActiveFittedScoopNeckband(forRecipe, options)));
  const recipeDisplayLabel = (forRecipe: GarmentRecipe = recipe,
    options: GarmentOptions = recipeOptions(forRecipe)): string =>
    starterOrigin?.entryId === TROUSER_BOOTCUT_ENTRY_ID && forRecipe.name === "trouser"
      ? "Bootcut trouser"
      : starterOrigin?.entryId === TROUSER_CARGO_ENTRY_ID && forRecipe.name === "trouser"
      ? "Cargo trouser"
      : starterOrigin?.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID && forRecipe.name === "trouser"
      ? "Elastic-waist pull-on trouser"
      : starterOrigin?.entryId === TROUSER_BARREL_LEG_ENTRY_ID && forRecipe.name === "trouser"
      ? "Barrel-leg trouser"
      : starterOrigin?.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID && forRecipe.name === "trouser"
      ? "Pleated-front trouser"
      : starterOrigin?.entryId === TROUSER_TAPERED_ENTRY_ID && forRecipe.name === "trouser"
      ? "Tapered trouser"
      : starterOrigin?.entryId === TROUSER_WIDE_LEG_ENTRY_ID && forRecipe.name === "trouser"
      ? "Wide-leg trouser"
      : starterOrigin?.entryId === TROUSER_CLASSIC_STRAIGHT_ENTRY_ID && forRecipe.name === "trouser"
      ? "Classic straight trouser"
      : starterOrigin?.entryId === SKIRT_BIAS_CUT_ENTRY_ID && forRecipe.name === "skirt"
      ? "Bias-cut skirt · 45° grainline"
      : starterOrigin?.entryId === SKIRT_CIRCLE_ENTRY_ID && forRecipe.name === "skirt"
      ? "Circle skirt · software-defined fullness"
      : starterOrigin?.entryId === SKIRT_BOX_PLEAT_ENTRY_ID && forRecipe.name === "skirt"
      ? "Pleated skirt · box-pleat guide"
      : starterOrigin?.entryId === SKIRT_TIERED_ENTRY_ID && forRecipe.name === "skirt"
      ? "Tiered skirt · gathered panels"
      : starterOrigin?.entryId === SKIRT_WRAP_ENTRY_ID && forRecipe.name === "skirt"
      ? "Wrap skirt · front overlap"
      : starterOrigin?.entryId === SKIRT_GATHERED_ENTRY_ID && forRecipe.name === "skirt"
      ? "Gathered pull-on skirt"
      : starterOrigin?.entryId === SKIRT_PENCIL_ENTRY_ID && forRecipe.name === "skirt"
      ? "Pencil-like skirt"
      : starterOrigin?.entryId === SKIRT_A_LINE_ENTRY_ID && forRecipe.name === "skirt"
      ? "A-line-like skirt"
      : starterOrigin?.entryId === WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID && forRecipe.name === "woven-shirt"
      ? "Band-collar Woven Shirt"
      : starterOrigin?.entryId === WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID && forRecipe.name === "woven-shirt"
      ? "Camp-collar Woven Shirt"
      : starterOrigin?.entryId === WOVEN_SHIRT_TUNIC_LONGLINE_ENTRY_ID && forRecipe.name === "woven-shirt"
      ? "Tunic / Longline Woven Shirt"
      : starterOrigin?.entryId === WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID && forRecipe.name === "woven-shirt"
      ? "Cropped Boxy Woven Shirt"
      : starterOrigin?.entryId === POLO_BAND_COLLAR_ENTRY_ID && forRecipe.name === "polo"
      ? "Polo Band-collar half-placket"
      : starterOrigin?.entryId === POLO_ZIP_PLACKET_ENTRY_ID && forRecipe.name === "polo"
      ? "Polo Zip-placket"
      : starterOrigin?.entryId === POLO_LOW_EASE_ENTRY_ID && forRecipe.name === "polo"
      ? "Polo Low-ease"
      : starterOrigin?.entryId === POLO_LONGLINE_ENTRY_ID && forRecipe.name === "polo"
      ? "Polo Longline"
      : starterOrigin?.entryId === POLO_CROPPED_ENTRY_ID && forRecipe.name === "polo"
      ? "Polo Cropped"
      : starterOrigin?.entryId === POLO_RELAXED_ENTRY_ID && forRecipe.name === "polo"
      ? "Polo Relaxed"
      : starterOrigin?.entryId === POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID && forRecipe.name === "polo"
      ? "Polo Classic long-sleeve"
      : starterOrigin?.entryId === TANK_N04_ENTRY_ID && forRecipe.name === "tank"
      ? "Square-neck Tank"
      : starterOrigin?.entryId === TANK_N05_ENTRY_ID && forRecipe.name === "tank"
      ? "V-neck Tank"
      : starterOrigin?.entryId === TANK_N06_ENTRY_ID && forRecipe.name === "tank"
      ? "Cropped Tank"
      : starterOrigin?.entryId === TANK_N07_ENTRY_ID && forRecipe.name === "tank"
      ? "Longline Tank"
      : starterOrigin?.entryId === TANK_N08_ENTRY_ID && forRecipe.name === "tank"
      ? "Shelf-lined Tank"
      : starterOrigin?.entryId === TANK_RACERBACK_ENTRY_ID && forRecipe.name === "tank"
      ? "Racerback Tank"
      : starterOrigin?.entryId === FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID
      && forRecipe.name === "fitted"
      ? "Fitted Three-Quarter-Sleeve Tee"
      : starterOrigin?.entryId === FITTED_CAP_SLEEVE_ENTRY_ID
      && forRecipe.name === "fitted"
      ? "Fitted Cap-Sleeve Tee"
      : forRecipe.name === "fitted" && options.princessSeamShaping !== undefined
      ? "Princess-seam fitted Tee"
      : forRecipe.name === "fitted" && hasActiveVBand(forRecipe, options)
        ? "Fitted V-neck Tee"
        : forRecipe.name === "fitted" && hasActiveFittedScoopNeckband(forRecipe, options)
          ? "Fitted Scoop-neck Tee" : forRecipe.label;
  const stylesForCurrentStarter = (forRecipe: GarmentRecipe = recipe) => forRecipe.styles.filter((style) =>
    style.appliesToStarterEntryId === undefined || style.appliesToStarterEntryId === starterOrigin?.entryId);
  const starterOutputStatusNote = (format: "tech-pack" | "projector" = "tech-pack"): string | undefined => {
    const isK01Starter = starterOrigin?.entryId === SKIRT_A_LINE_ENTRY_ID && recipe.name === "skirt";
    const isK02Starter = starterOrigin?.entryId === SKIRT_PENCIL_ENTRY_ID && recipe.name === "skirt";
    const isK03Starter = starterOrigin?.entryId === SKIRT_GATHERED_ENTRY_ID && recipe.name === "skirt";
    const isK04Starter = starterOrigin?.entryId === SKIRT_BOX_PLEAT_ENTRY_ID && recipe.name === "skirt";
    const isK05Starter = starterOrigin?.entryId === SKIRT_TIERED_ENTRY_ID && recipe.name === "skirt";
    const isK06Starter = starterOrigin?.entryId === SKIRT_WRAP_ENTRY_ID && recipe.name === "skirt";
    const isK07Starter = starterOrigin?.entryId === SKIRT_CIRCLE_ENTRY_ID && recipe.name === "skirt";
    const isK08Starter = starterOrigin?.entryId === SKIRT_BIAS_CUT_ENTRY_ID && recipe.name === "skirt";
    const isR01Starter = starterOrigin?.entryId === TROUSER_CLASSIC_STRAIGHT_ENTRY_ID && recipe.name === "trouser";
    const isR02Starter = starterOrigin?.entryId === TROUSER_WIDE_LEG_ENTRY_ID && recipe.name === "trouser";
    const isR03Starter = starterOrigin?.entryId === TROUSER_TAPERED_ENTRY_ID && recipe.name === "trouser";
    const isR04Starter = starterOrigin?.entryId === TROUSER_BARREL_LEG_ENTRY_ID && recipe.name === "trouser";
    const isR05Starter = starterOrigin?.entryId === TROUSER_BOOTCUT_ENTRY_ID && recipe.name === "trouser";
    const isR06Starter = starterOrigin?.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID && recipe.name === "trouser";
    const isR07Starter = starterOrigin?.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID && recipe.name === "trouser";
    const isR08Starter = starterOrigin?.entryId === TROUSER_CARGO_ENTRY_ID && recipe.name === "trouser";
    const isW03Starter = starterOrigin?.entryId === WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_ENTRY_ID && recipe.name === "woven-shirt";
    const isW04Starter = starterOrigin?.entryId === WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID && recipe.name === "woven-shirt";
    const isW05Starter = starterOrigin?.entryId === WOVEN_SHIRT_TUNIC_LONGLINE_ENTRY_ID && recipe.name === "woven-shirt";
    const isW06Starter = starterOrigin?.entryId === WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID && recipe.name === "woven-shirt";
    const isW07Starter = starterOrigin?.entryId === WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID && recipe.name === "woven-shirt";
    if (format === "projector") return isR08Starter
      ? "Digital R08 cargo Trouser; pocket dimensions, pleat intake and placement are software references. Pocket capacity, physical fit, material response, grading and production are not validated."
      : isR07Starter
      ? "Digital R07 elastic-waist pull-on Trouser; the opening ratio and casing depth are software references. Elastic specification, physical pull-on fit, fabric response, grading and comfort are not validated."
      : isR06Starter
      ? "Digital R06 pleated-front trouser; intake, position and stitch-down depth are software settings. Fabric response, stitched behavior, grading and physical fit are not validated."
      : isR05Starter
      ? "Digital R05 Bootcut trouser; the opening and knee-to-hem flare are software choices, not footwear measurements or fit claims; physical fit, material behavior and grading are not validated."
      : isR04Starter
      ? "Digital R04 Barrel-leg trouser; the outer-leg curve control is a software control-point offset. Physical fit, material behavior and grading are not validated."
      : isR03Starter
      ? "Digital R03 Tapered trouser; the balanced four-panel taper is software geometry. Foot clearance, physical fit and grading are not validated."
      : isR02Starter
      ? "Digital R02 Wide-leg trouser; option values are editable software choices, and physical fit and grading are not validated."
      : isR01Starter
      ? "Digital R01 Classic straight trouser; ease and dimensions are software defaults, and physical fit and grading are not validated."
      : isK08Starter
      ? "Digital K08 bias-cut skirt markers: the body-panel grainline is fixed at 45° to the CF/CB reference and intended to align parallel to selvage. Fabric response, nap/print direction and cutting layout are not modeled; grading and physical fit are not validated."
      : isK07Starter
      ? "Digital K07 circle-skirt geometry; fullness is a software setting, curves are flattened in outputs, and grading, material behavior and physical fit are not validated."
      : isK06Starter
      ? "Digital K06 front-overlap skirt with separate facing; overlap/facing widths are software settings, and physical coverage, fit, material behavior and grading are not validated."
      : isK05Starter
      ? "Digital K05 tiered skirt; gather ratios are software settings, and size grading, material behavior and physical fit are not validated."
      : isK04Starter
      ? "Digital box-pleat guide only; the straight Skirt outline has no added cut fullness, and the K04 size run and physical fit are not validated."
      : isK03Starter
      ? "Digital K03 gathered pull-on skirt; the size run, elastic specification and physical fit are not validated."
      : isK01Starter ? "Digital A-line-like hem sweep; grading is not validated."
      : isK02Starter ? "Digital Pencil-like hem taper; grading is not validated."
        : isW03Starter ? "W03 grade is not validated." : isW04Starter
      ? "W04 grade is not validated. The W04 hip station is a digital crop reference, not a physical hip-location or fit measure."
      : isW05Starter ? "W05 grade is not validated." : isW06Starter ? "W06 grade is not validated."
        : isW07Starter ? "W07 grade is not validated." : undefined;
    if (isR03Starter) {
      return "Digital R03 Tapered trouser profile. Ease, dimensions and taper are editable software choices, not sourced standards or fit claims. No instep measurement or sewn sample is available; foot clearance, physical fit, comfort, wear, grading, B1 approval and production readiness are not established.";
    }
    if (isR04Starter) {
      const options = recipeOptions();
      return `Digital R04 Barrel-leg trouser profile. The ${options.barrelBowCm} cm outer-leg curve control and dimensions are editable software choices, not sourced standards or fit claims. The R04 profile uses the existing four-panel Trouser draft. No sewn sample, physical fit, comfort, wear, material behavior, validated grading, B1 approval or production readiness is established.`;
    }
    if (isR05Starter) {
      const options = recipeOptions();
      return `Digital R05 Bootcut trouser profile. The ${options.legOpening} cm opening and knee-starting flare are editable software choices, not footwear measurements or fit targets. No sewn sample, boot clearance, physical fit, comfort, wear, material behavior, validated grading, B1 approval, supplier suitability or production readiness is established.`;
    }
    if (isR07Starter) {
      const options = recipeOptions();
      return `Digital R07 elastic-waist pull-on Trouser profile. The waist opening before gathering is ${((measurements.waist + measurements.ease) * options.waistGatherRatio).toFixed(1)} cm from a ${options.waistGatherRatio} digital ratio; casing depth is ${options.casingDepthCm} cm with a fixed 0.6 cm turn-under guide. Elastic width, length, material and compatibility are unspecified. No sewn sample, physical pull-on fit, comfort, wear, fabric response, validated grading, B1 approval or production readiness is established.`;
    }
    if (isR08Starter) {
      const options = recipeOptions();
      return `Digital R08 cargo Trouser profile. The paired pocket bodies use ${options.cargoPocketWidthCm} cm finished width, ${options.cargoPocketHeightCm} cm digital height and ${options.cargoPleatIntakeCm} cm centered cut intake; flap depth is ${options.cargoFlapDepthCm} cm and vertical offset is ${options.cargoPocketVerticalOffsetCm} cm from the digital mid-thigh anchor. The hook-and-loop mark is a placement reference. Materials, fastener performance, pocket capacity, physical fit, comfort, wear, fabric response, validated grading, B1 approval and production readiness are not established.`;
    }
    if (isR06Starter) {
      const options = recipeOptions();
      return `Digital R06 pleated-front trouser profile. Each front panel adds a ${options.frontPleatIntakeCm} cm digital cut intake at ${options.frontPleatOffsetCm} cm from centre front with an ${options.frontPleatStitchDepthCm} cm stitch-down guide. Fold direction is toward the pocket. Fabric response, stitched behavior, physical fit, grading, B1 approval and production readiness are not established.`;
    }
    if (isR01Starter) {
      return "Digital R01 Classic straight trouser profile. The 7 cm ease and 78 cm inseam defaults are editable product software choices, not fit standards. The generic Trouser size run is not validated grading for R01. No sewn sample, physical fit, comfort, wear, material behavior, B1 approval or production readiness is established.";
    }
    if (isR02Starter) {
      return "Digital R02 Wide-leg trouser profile. Thigh ease=12 cm, knee ease=12 cm and leg opening=52 cm are editable software choices, not sourced standards or physical fit claims. The generic Trouser size run is not validated grading for R02. No sewn sample, physical fit, comfort, wear, material behavior, B1 approval or production readiness is established.";
    }
    if (isK08Starter) {
      return "Digital K08 bias-cut skirt profile. Front and back body-panel grainline markers are fixed at 45 degrees to the CF/CB reference and intended to align parallel to fabric selvage. Fabric response, bias stretch, drape, recovery, nap/print direction and cutting layout are not modeled. The generic Skirt size run is not validated grading for K08. No sewn sample, physical fit, coverage, comfort, wear, material behavior, B1 approval or production readiness is established.";
    }
    if (isK07Starter) {
      return "Digital K07 circle-skirt geometry only. Fullness is an editable software setting; waist and hem POMs follow modeled curves. SVG, DXF, PDF and projector paths approximate curves with output points. The shared size run and grading are not validated for K07. No sewn sample, physical fit, coverage, comfort, wear, material behavior, B1 approval or production readiness is established.";
    }
    if (isW03Starter) {
      return "Digital W03 oversized loose-drop woven Shirt. The 28 cm ease default, 4 cm shoulder extension and 3 cm shoulder drop are InfiniDrip software choices, not physical standards. Multi-size values in these whole-run files have not been validated for W03 grading; the default run uses the generic Woven Shirt size range. Physical fit, comfort, wear, materials, grading, sewing and production remain unvalidated.";
    }
    if (isW04Starter) {
      return "Digital W04 cropped boxy Woven Shirt. The starting profile uses a 54 cm modeled HPS-to-hem length, 24 cm shared ease, 100% boxy side profile, 6 front buttons and 6 cm button spacing. These are editable InfiniDrip software defaults, not physical standards or validated fit targets. The W04 hip-width station is a digital crop reference. When the body-derived station would fall below the crop, W04 places it 1 cm above the side-vent opening; it is not a physical hip-location or fit measure. The generic Woven Shirt size run is not a validated W04 grade. Physical fit, comfort, wear, materials, grading, sewing and production remain unvalidated.";
    }
    if (isW05Starter) {
      return "Digital W05 Tunic / Longline Woven Shirt pattern. The 90 cm modeled HPS-to-hem length and 18 cm shared ease are editable InfiniDrip software defaults selected within existing Longline woven shirt ranges, not sourced physical standards or validated fit targets. The 3 cm side vent and 1 cm hem turn are also editable software choices. The generic Woven Shirt size run is not a validated W05 grade; physical fit, comfort, wear, materials, grading, sewing and production remain unvalidated.";
    }
    if (isW06Starter) {
      const options = recipeOptions();
      return `Digital W06 Camp-collar Woven Shirt. The ${options.campCollarDepth} cm modeled camp-collar depth, 72 cm modeled length and 21 cm ease are editable InfiniDrip software choices, not physical standards or validated fit targets. The upper and under collar layers join directly to the neckline; the existing separate front plackets remain, with no stand, stand button, stand buttonhole or cut-on front facing. The generic Woven Shirt size run is not a validated W06 grade; physical fit, comfort, wear, materials, grading, sewing and production remain unvalidated.`;
    }
    if (isW07Starter) {
      const options = recipeOptions();
      return `Digital W07 Band-collar Woven Shirt. The ${options.bandCollarHeight} cm band height, 72 cm modeled length and 21 cm ease are editable InfiniDrip software choices, not physical standards or validated fit targets. Two band layers meet at the center-front opening with the existing separate full-front plackets; no pointed collar leaf or extra collar-band button/buttonhole is modeled. The generic Woven Shirt size run is not a validated W07 grade; physical fit, comfort, wear, materials, grading, sewing and production remain unvalidated.`;
    }
    if (isK01Starter) {
      const sweep = recipeOptions()[SKIRT_A_LINE_HEM_SWEEP_OPTION_ID];
      return `Digital A-line-like skirt using a ${sweep} cm whole-garment hem-sweep software setting over a dartless block. This does not model literal dart transfer. Physical fit, comfort, wear, grading, materials, consumption, sewing performance and production remain unspecified or unvalidated.`;
    }
    if (isK02Starter) {
      const taper = recipeOptions()[SKIRT_PENCIL_HEM_TAPER_OPTION_ID];
      return "Digital Pencil-like skirt using a " + taper +
        " cm whole-garment hem-taper software setting over a dartless block. It does not model conventional darts or a center-back vent; walking performance, physical fit, comfort, wear, grading, materials, consumption and production remain unspecified or unvalidated.";
    }
    if (isK03Starter) {
      const options = recipeOptions();
      return `Digital K03 gathered pull-on skirt. The ${options[SKIRT_GATHER_RATIO_OPTION_ID]} gathering ratio and ${options[SKIRT_CASING_DEPTH_OPTION_ID]} cm casing guide are editable software choices, not physical standards. Elastic dimensions/material, fabric-specific gathering, sewing performance, the generic Skirt size run, physical fit, comfort, wear and production remain unspecified or unvalidated.`;
    }
    if (isK04Starter) {
      const options = recipeOptions();
      return `Digital box-pleat guide only: ${options[SKIRT_BOX_PLEAT_COUNT_OPTION_ID]} illustrative guide groups at ${options[SKIRT_BOX_PLEAT_SPACING_OPTION_ID]} cm spacing over the existing straight Skirt outline. These are software choices; no cut fullness, pleat intake, sewing-ready construction, validated grading, physical fit, comfort, wear, material performance or production readiness is established.`;
    }
    if (isK05Starter) {
      const options = recipeOptions();
      return `Digital K05 tiered skirt with ${options[SKIRT_TIER_COUNT_OPTION_ID]} total tiers and ${options[SKIRT_TIER_GATHER_RATIO_OPTION_ID]} per-join cut-to-seam software ratio. The upper tier keeps the generic waistband and zipper path to hip depth; lower-tier cut-width measurements are digital pattern dimensions, not material consumption. The generic size run is not validated K05 grading. Physical fit, comfort, wear, fabric-specific gathering, materials, sewing performance and production remain unvalidated.`;
    }
    if (isK06Starter) {
      const options = recipeOptions();
      return `Digital K06 front-overlap Wrap skirt with ${options[SKIRT_WRAP_OVERLAP_OPTION_ID]} cm overlap and a separate ${options[SKIRT_WRAP_FACING_WIDTH_OPTION_ID]} cm facing, both software settings. The existing Skirt waistband and side-zipper path are retained; tie/button closure is not modeled. POMs report digital geometry, not fabric consumption. The generic size run is not validated K06 grading; physical coverage, fit, comfort, wear, materials, sewing performance and production remain unvalidated.`;
    }
    if (starterOrigin?.entryId === POLO_BAND_COLLAR_ENTRY_ID && recipe.name === "polo") {
      const options = recipeOptions();
      return `Digital P08 band-collar half-placket Polo pattern. The ${options.standHeight} cm band height, ${options.placketLength} cm opening, ${options.placketWidth} cm finished width and ${options.buttonCount} buttons are editable software choices, not physical standards. Two collar-band layers and paired button-placket pieces are modeled; no pointed collar leaf or collar-band button is included. The generic Polo size run is not a validated P08 grade; physical fit, comfort, wear, materials, grading, sewing and production remain unvalidated.`;
    }
    if (starterOrigin?.entryId === POLO_ZIP_PLACKET_ENTRY_ID && recipe.name === "polo") {
      const options = recipeOptions();
      return `Digital P07 Zip-placket Polo pattern. The ${options.placketLength} cm modeled opening and ${options.placketWidth} cm finished zipper-placket width are editable software choices, not physical standards or a selected zipper specification. The generic Polo size run is not a validated P07 grade; physical fit, comfort, wear, zipper compatibility/performance, materials, grading, sewing, and production remain unvalidated.`;
    }
    return starterOrigin?.entryId === POLO_LONGLINE_ENTRY_ID
      ? "Digital P06 Longline Polo pattern. The 10 cm ease default and 89 cm modeled HPS-to-hem length, with editable 7–18 cm and 78–100 cm ranges, are software choices, not physical standards, hem targets, or validated fit targets. The generic Polo size run is not a validated P06 grade; physical fit, hem placement, comfort, wear, materials, grading, sewing, and production remain unvalidated."
      : starterOrigin?.entryId === POLO_LOW_EASE_ENTRY_ID
      ? "Digital P05 Low-ease Polo pattern. The 5 cm ease default and editable 3–6 cm range are InfiniDrip software choices, not sourced physical standards or validated fit targets. No darted or independently shaped waist construction is added. The generic Polo size run is not a validated P05 grade; physical fit, comfort, wear, materials, grading, and production remain unvalidated."
      : starterOrigin?.entryId === POLO_CROPPED_ENTRY_ID
      ? "Digital P04 Cropped Polo pattern. The 53 cm default and 44–57 cm range are editable software choices measured from modeled high point shoulder to hem, not a physical crop position or validated fit target. The generic Polo size run is not a validated P04 grade; physical fit, coverage, comfort, wear, materials, grading, and production remain unvalidated."
      : starterOrigin?.entryId === POLO_RELAXED_ENTRY_ID
      ? "Digital P03 Relaxed Polo. The 15 cm ease default is an editable software choice, not a sourced physical standard or validated fit target. The generic Polo size run is not a validated P03 grade; physical fit, comfort, wear, materials, grading, and production remain unvalidated."
      : starterOrigin?.entryId === POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID
      ? "Digital P02 Classic long-sleeve Polo pattern. Sleeve length is a software setting below the modeled cap base; the sleeve POM includes cap height. The generic Polo size run is not a validated P02 grade. The source-linked 2 cm sleeve-hem reference is not physically validated; physical fit, comfort, wear, materials, sewing, and production remain unvalidated."
      : starterOrigin?.entryId === TANK_N08_ENTRY_ID
      ? "Digital N08 shelf-lined Tank pattern. The shelf hem is set by a software offset below the underarm; it is not an underbust, support, or physical-fit target. Elastic dimensions/material, sewing method, grade validation, fit, comfort, wear and production remain unspecified or unvalidated."
      : starterOrigin?.entryId === TANK_N06_ENTRY_ID
      ? "Digital N06 Cropped Tank shell. The 53 cm body length and 7 cm ease are editable software defaults; no physical crop location, validated grade, material, finish, or construction method is specified. Physical fit, comfort, wear and production remain unvalidated."
      : starterOrigin?.entryId === TANK_N07_ENTRY_ID
      ? "Digital N07 Longline Tank shell. The 89 cm body length and 10 cm ease are editable software defaults; HPS-to-hem is not a physical hem-location target. The generic Tank size run is not validated for N07; physical fit, comfort, wear, materials, grading and production remain unvalidated."
      : starterOrigin?.entryId === TANK_N04_ENTRY_ID
      ? `Digital N04 Square-neck Tank shell. Square-corner easing: ${squareNeckTankCornerSetting(recipeOptions())}. Neckline finish, facing/binding template, sewn tolerance and physical fit are unspecified or unvalidated.`
      : starterOrigin?.entryId === TANK_N05_ENTRY_ID
      ? "Digital N05 V-neck Tank shell using software-default geometry. Neckline finish, materials, sewn tolerance, grading and physical fit are unspecified or unvalidated; no facing or binding template is supplied."
      : starterOrigin?.entryId === "tank-high-neck-digital-v1"
      ? "Digital draft only; N02 is a higher round front neckline relative to N01. No built-up neck, collar, facing or modeled stabilization is included; physical fit has not been validated. The generic Tank size run is not a validated N02 grade."
      : starterOrigin?.entryId === TANK_RACERBACK_ENTRY_ID
        ? "Digital draft only; the N03 back-armhole cut-in is an InfiniDrip software setting. The generic Tank size run is not a validated N03 grade; no sewn tolerance is specified and physical fit has not been validated."
      : starterOrigin?.entryId === "tank-classic-scoop-digital-v1"
        ? "Digital draft only; this generic Tank size run is not a validated grade for the N01 Classic scoop Tank starter."
        : starterOrigin?.entryId === FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID
          ? "Digital draft only; physical fit unvalidated. No elbow-to-wrist endpoint is guaranteed."
          : undefined;
  };
  const styleMatchMeasurements = (): Measurements => {
    const overrides = Object.fromEntries(activeOptionDefinitions()
      .filter((option) => option.fallbackMeasurement !== undefined && recipeOptions()[option.id] !== undefined)
      .map((option) => [option.fallbackMeasurement!, recipeOptions()[option.id]!])) as Partial<Measurements>;
    return Object.keys(overrides).length === 0 ? measurements : { ...measurements, ...overrides };
  };
  const currentSemanticSourceInputs = (): SemanticEditSourceInputs => {
    const sourceMeasurements = new Set<string>(activeMeasurementFields());
    // Tank shoulderWidth is deliberately not converted to strapWidth, but it is
    // a visible fit input that must still trigger explicit edit review/rebase.
    if (recipe.name === "tank") sourceMeasurements.add("shoulderWidth");
    const optionValues = recipeOptions();
    const sourceOptions: Record<string, number> = {};
    for (const option of optionDefinitionsForRecipe()) {
      const value = optionValues[option.id];
      if (value !== undefined) sourceOptions[option.id] = value;
    }
    return {
      measurements: Object.fromEntries([...sourceMeasurements].map((field) =>
        [field, measurements[field as keyof Measurements]])),
      options: sourceOptions,
    };
  };
  const resolveSemanticSource = (): SemanticSourceRuntime => {
    const sourceInputs = currentSemanticSourceInputs();
    let baseBlock: Block;
    try {
      baseBlock = recipe.draft(measurements, recipeOptions());
    } catch (error) {
      const key = JSON.stringify({ recipeId: recipe.name, sourceInputs, error: String(error) });
      if (semanticSourceCache?.key !== key) {
        semanticSourceCache = {
          key, sourceInputs, baseBlock: null, status: "failed",
          error: error instanceof Error ? error.message : "The current recipe draft could not be generated.",
        };
      }
      return semanticSourceCache;
    }
    const key = JSON.stringify({ recipeId: recipe.name, sourceInputs, baseBlock });
    if (semanticSourceCache?.key === key) return semanticSourceCache;
    const runtime: SemanticSourceRuntime = { key, sourceInputs, baseBlock, status: "checking" };
    semanticSourceCache = runtime;
    void semanticEditSourceFingerprint(recipe.name, baseBlock, globalThis.crypto, sourceInputs).then((fingerprint) => {
      if (semanticSourceCache !== runtime) return;
      runtime.fingerprint = fingerprint;
      runtime.status = "ready";
      draw();
    }).catch((error: unknown) => {
      if (semanticSourceCache !== runtime) return;
      runtime.error = error instanceof Error ? error.message : "SHA-256 source verification is unavailable.";
      runtime.status = "failed";
      draw();
    });
    return runtime;
  };
  const currentSemanticState = (): {
    readonly source: SemanticSourceRuntime;
    readonly evaluation: SemanticEditEvaluation | null;
  } | null => {
    if (!semanticEdits && view !== "edit") return null;
    const source = resolveSemanticSource();
    if (!semanticEdits || source.status !== "ready" || !source.fingerprint || !source.baseBlock) {
      return { source, evaluation: null };
    }
    if (semanticEvaluationCache?.sourceKey === source.key
      && semanticEvaluationCache.document === semanticEdits) {
      return { source, evaluation: semanticEvaluationCache.result };
    }
    const result = evaluateSemanticEditDocument(
      recipe, measurements, recipeOptions(), semanticEdits, source.fingerprint, source.sourceInputs,
      customOneSizeStyle() ? [{ label: "One size", step: 0 }] : recipe.sizes,
    );
    semanticEvaluationCache = { sourceKey: source.key, document: semanticEdits, result };
    return { source, evaluation: result };
  };
  const semanticRunReady = (): boolean => {
    if (!semanticEdits) return true;
    return currentSemanticState()?.evaluation?.canExportRun === true;
  };
  const semanticSizeReady = (step: number): boolean => {
    if (!semanticEdits) return true;
    return currentSemanticState()?.evaluation?.canExportSize(step) === true;
  };
  const semanticOutputIssues = (): readonly SemanticEditIssue[] => {
    const state = currentSemanticState();
    if (!state) return [];
    if (state.evaluation) return state.evaluation.issues;
    if (state.source.status === "failed") return [{
      code: "invalid-source", recipeId: recipe.name,
      message: state.source.error!,
    }];
    return [];
  };
  const semanticEditCanMutate = (): boolean => {
    if (!semanticEdits) return currentSemanticState()?.source.status === "ready";
    const state = currentSemanticState();
    return state?.source.status === "ready"
      && state.evaluation !== null
      && state.evaluation.sizes.length > 0
      && state.evaluation.status !== "rebase-required";
  };
  const semanticSizeBlock = (step: number): Block | null => {
    if (!semanticEdits) {
      const source = view === "edit" ? currentSemanticState()?.source : null;
      if (source?.status === "failed" && source.baseBlock === null) return null;
      return draftRecipeReviewAtSize(recipe, measurements, step, recipeOptions()).block;
    }
    return currentSemanticState()?.evaluation?.sizes.find((size) => size.step === step)?.block ?? null;
  };
  const semanticMeasurementKey = (value: Measurements): string =>
    FIELDS.map((field) => String(value[field.id])).join("|");
  const recipeForCurrentOutputs = (): GarmentRecipe => {
    const options = recipeOptions();
    const label = recipeDisplayLabel(recipe, options);
    const allowances = recipe.name === "woven-shirt"
      ? wovenShirtAllowances(options.hemTurn)
      : recipe.allowances;
    const poms = pomsForRecipeOptions(recipe, options);
    const withStarterTechPack = (outputRecipe: GarmentRecipe): GarmentRecipe =>
      starterOrigin?.entryId === POLO_ZIP_PLACKET_ENTRY_ID && recipe.name === "polo"
        ? poloZipPlacketRecipeForOutput(outputRecipe, options)
        : starterOrigin?.entryId === POLO_BAND_COLLAR_ENTRY_ID && recipe.name === "polo"
        ? poloBandCollarRecipeForOutput(outputRecipe, options)
        : starterOrigin?.entryId === POLO_LOW_EASE_ENTRY_ID && recipe.name === "polo"
        ? poloLowEaseRecipeForOutput(outputRecipe, options)
        : starterOrigin?.entryId === POLO_LONGLINE_ENTRY_ID && recipe.name === "polo"
        ? poloLonglineRecipeForOutput(outputRecipe, options)
        : starterOrigin?.entryId === POLO_CROPPED_ENTRY_ID && recipe.name === "polo"
        ? poloCroppedRecipeForOutput(outputRecipe, options)
        : starterOrigin?.entryId === POLO_RELAXED_ENTRY_ID && recipe.name === "polo"
        ? poloRelaxedRecipeForOutput(outputRecipe, options)
        : starterOrigin?.entryId === POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID && recipe.name === "polo"
        ? poloClassicLongSleeveRecipeForOutput(outputRecipe, options)
        : starterOrigin?.entryId === TANK_N08_ENTRY_ID
        ? shelfLinedTankRecipeForOutput(outputRecipe, stretchFabric, options)
        : starterOrigin?.entryId === TANK_N07_ENTRY_ID
        ? longlineTankRecipeForOutput(outputRecipe, stretchFabric)
        : starterOrigin?.entryId === TANK_N06_ENTRY_ID
        ? croppedTankRecipeForOutput(outputRecipe, stretchFabric)
        : starterOrigin?.entryId === TANK_N05_ENTRY_ID
        ? vNeckTankRecipeForOutput(outputRecipe, stretchFabric)
        : starterOrigin?.entryId === TANK_N04_ENTRY_ID
        ? squareNeckTankRecipeForOutput(outputRecipe, stretchFabric, recipeOptions())
        : starterOrigin?.entryId === TANK_RACERBACK_ENTRY_ID
        ? racerbackTankRecipeForOutput(outputRecipe, stretchFabric, recipeOptions())
        : starterOrigin?.entryId === "tank-classic-scoop-digital-v1"
          || starterOrigin?.entryId === "tank-high-neck-digital-v1"
          ? tankStarterRecipeForOutput(outputRecipe, stretchFabric)
          : starterOrigin?.entryId === SKIRT_BIAS_CUT_ENTRY_ID && recipe.name === "skirt"
          ? { ...outputRecipe, notchesForOptions: () => biasCutSkirtNotches() }
           : starterOrigin?.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID && recipe.name === "trouser"
           ? { ...outputRecipe, techPack: outputRecipe.techPackForOptions!.call(outputRecipe, options) }
        : starterOrigin?.entryId === TROUSER_CARGO_ENTRY_ID && recipe.name === "trouser"
        ? { ...outputRecipe, techPack: outputRecipe.techPackForOptions!.call(outputRecipe, options) }
          : starterOrigin?.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID && recipe.name === "trouser"
          ? {
            ...outputRecipe,
            techPack: outputRecipe.techPackForOptions!.call(outputRecipe, options),
          }
          : outputRecipe;
    if (!semanticEdits) return withStarterTechPack({ ...recipe, allowances, poms, label });
    const evaluation = requireSemanticEditEvaluation(currentSemanticState()?.evaluation);
    return withStarterTechPack({
      ...recipe,
      allowances,
      poms,
      label,
      draft: (value: Measurements): Block => {
        const step = semanticSizeStepFor(evaluation.sizes, (candidate) =>
          semanticMeasurementKey(gradeMeasurements(measurements, recipe.grade, candidate.step))
            === semanticMeasurementKey(value));
        return requireSemanticEditSize(evaluation, step);
      },
    });
  };
  // Both callers route only the canonical Trouser recipe, which declares its shared option list.
  const barrelLegRecipeForOutput = (canonicalTrouserRecipe: GarmentRecipe): GarmentRecipe => ({
    ...canonicalTrouserRecipe,
    options: [...canonicalTrouserRecipe.options!, TROUSER_BARREL_BOW_OPTION],
    draft: (value: Measurements, options: GarmentOptions = {}) =>
      canonicalTrouserRecipe.draft(value, { ...options, [TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY]: 1 }),
  });
  const bootcutRecipeForOutput = (canonicalTrouserRecipe: GarmentRecipe): GarmentRecipe => ({
    ...canonicalTrouserRecipe,
    draft: (value: Measurements, options: GarmentOptions = {}) =>
      canonicalTrouserRecipe.draft(value, { ...options, [TROUSER_BOOTCUT_PROFILE_ROUTE_KEY]: 1 }),
  });
  const pleatedFrontRecipeForOutput = (canonicalTrouserRecipe: GarmentRecipe): GarmentRecipe => ({
    ...canonicalTrouserRecipe,
    options: [...canonicalTrouserRecipe.options!, ...TROUSER_OPTION_DEFINITIONS.filter((option) =>
      option.appliesToStarterEntryId === TROUSER_PLEATED_FRONT_ENTRY_ID)],
    draft: (value: Measurements, options: GarmentOptions = {}) =>
      canonicalTrouserRecipe.draft(value, { ...options, [TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY]: 1 }),
    notchesForOptions: (options, block) => canonicalTrouserRecipe.notchesForOptions!(
      { ...options, [TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY]: 1 }, block),
    pomsForOptions: (options) => canonicalTrouserRecipe.pomsForOptions!(
      { ...options, [TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY]: 1 }),
  });
  const elasticPullonRecipeForOutput = (canonicalTrouserRecipe: GarmentRecipe): GarmentRecipe => ({
    ...canonicalTrouserRecipe,
    label: "Elastic-waist pull-on trouser",
    options: [
      ...canonicalTrouserRecipe.options!.filter((option) => option.id !== "waistbandDepth" && option.id !== "flyLength"),
      ...TROUSER_OPTION_DEFINITIONS.filter((option) =>
        option.appliesToStarterEntryId === TROUSER_ELASTIC_PULLON_ENTRY_ID),
    ],
    draft: (value: Measurements, options: GarmentOptions = {}) =>
      canonicalTrouserRecipe.draft(value, { ...options, [TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY]: 1 }),
    notchesForOptions: (options, block) => canonicalTrouserRecipe.notchesForOptions!(
      { ...options, [TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY]: 1 }, block),
    pomsForOptions: (options) => canonicalTrouserRecipe.pomsForOptions!(
      { ...options, [TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY]: 1 }),
    techPack: canonicalTrouserRecipe.techPackForOptions!.call(canonicalTrouserRecipe,
      { ...recipeOptions(canonicalTrouserRecipe), [TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY]: 1 }),
  });
  const cargoTrouserRecipeForOutput = (canonicalTrouserRecipe: GarmentRecipe): GarmentRecipe => ({
    ...canonicalTrouserRecipe,
    label: "Cargo trouser",
    options: [...canonicalTrouserRecipe.options!, ...TROUSER_OPTION_DEFINITIONS.filter((option) =>
      option.appliesToStarterEntryId === TROUSER_CARGO_ENTRY_ID)],
    draft: (value: Measurements, options: GarmentOptions = {}) =>
      canonicalTrouserRecipe.draft(value, { ...options, [TROUSER_CARGO_PROFILE_ROUTE_KEY]: 1 }),
    notchesForOptions: (options, block) => canonicalTrouserRecipe.notchesForOptions!(
      { ...options, [TROUSER_CARGO_PROFILE_ROUTE_KEY]: 1 }, block),
    pomsForOptions: (options) => canonicalTrouserRecipe.pomsForOptions!({
      ...options, [TROUSER_CARGO_PROFILE_ROUTE_KEY]: 1,
    }),
    techPack: canonicalTrouserRecipe.techPackForOptions!.call(canonicalTrouserRecipe,
      { ...recipeOptions(canonicalTrouserRecipe), [TROUSER_CARGO_PROFILE_ROUTE_KEY]: 1 }),
  });
  const recipeForTechPackOutputs = (): GarmentRecipe => {
    const outputRecipe = recipeForCurrentOutputs();
    return starterOrigin?.entryId === SKIRT_BIAS_CUT_ENTRY_ID && outputRecipe.name === "skirt"
      ? {
        ...outputRecipe,
        label: "Bias-cut skirt - 45-degree digital grainline",
        techPackOverviewGrainlines: biasCutSkirtNotches().filter((entry) =>
          entry.pieceName === "front" || entry.pieceName === "back"),
      }
      : starterOrigin?.entryId === SKIRT_CIRCLE_ENTRY_ID && outputRecipe.name === "skirt"
      ? { ...outputRecipe, label: "Circle skirt - software-defined fullness" }
      : starterOrigin?.entryId === SKIRT_TIERED_ENTRY_ID && outputRecipe.name === "skirt"
      ? { ...outputRecipe, label: "Tiered skirt - gathered panels" }
      : starterOrigin?.entryId === SKIRT_WRAP_ENTRY_ID && outputRecipe.name === "skirt"
      ? { ...outputRecipe, label: "Wrap skirt - front overlap" }
      : starterOrigin?.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID && outputRecipe.name === "trouser"
      ? pleatedFrontRecipeForOutput({ ...outputRecipe, label: "Pleated-front Trouser" })
      : starterOrigin?.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID && outputRecipe.name === "trouser"
      ? elasticPullonRecipeForOutput(outputRecipe)
      : starterOrigin?.entryId === TROUSER_CARGO_ENTRY_ID && outputRecipe.name === "trouser"
      ? cargoTrouserRecipeForOutput(outputRecipe)
      : outputRecipe;
  };
  const pdfMarkLabelLayout = (outputRecipe: GarmentRecipe): "inline" | "staggered-box-pleat-guides" | "line-aligned-box-pleat-guides" | "line-aligned-pleated-front-guides" =>
    outputRecipe.name === "trouser" && starterOrigin?.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID
      ? "line-aligned-pleated-front-guides"
      : outputRecipe.name === "skirt" && starterOrigin?.entryId === SKIRT_BOX_PLEAT_ENTRY_ID
      ? "line-aligned-box-pleat-guides"
      : "inline";
  const guideCurrentRecipe = (value: Measurements, options: GarmentOptions = recipeOptions()): Note[] => {
    const guidanceRecipe = starterOrigin?.entryId === POLO_LOW_EASE_ENTRY_ID && recipe.name === "polo"
      ? poloLowEaseRecipeForOutput(recipe, options)
      : recipe;
    return guide(guidanceRecipe, value, options);
  };
  const allowancesForOptions = (options: GarmentOptions): AllowanceSpec => recipe.name === "woven-shirt"
    ? wovenShirtAllowances(options.hemTurn)
    : recipe.allowances;
  const currentAllowances = (): AllowanceSpec => allowancesForOptions(recipeOptions());
  let surfaceRoleCacheKey = "";
  let surfaceRoleCache: readonly string[] = [];
  const surfaceRoleSuggestions = (): readonly string[] => {
    const options = recipeOptions();
    const key = `${recipe.name}:${JSON.stringify(options)}`;
    if (key !== surfaceRoleCacheKey) {
      surfaceRoleCacheKey = key;
      try {
        // Piece roles are structural for a recipe/options combination, so use
        // the standard profile even when the user's current measurements are
        // incomplete or temporarily invalid.
        surfaceRoleCache = Object.keys(recipe.draft(STANDARD_M, options).roles);
      } catch {
        surfaceRoleCache = [];
      }
    }
    return surfaceRoleCache;
  };

  /** Surface artwork sets live per garment/style pair, shared across graded
   * sizes by construction (sizes never enter the key). Drafting, checks, and
   * exports never read this state; cutting files cannot change under it. */
  const surfaceKeyNow = (): string => surfaceKey(recipe.name, targetStyle);
  const surfacePlacementsNow = (): readonly ArtworkPlacement[] =>
    surfaceList(surfaceBook, surfaceKeyNow());
  const round3 = (n: number): number => Math.round(n * 1000) / 1000;
  /** True-scale artwork-space preview. Unplaceable entries are listed with
   * their error and skipped here; positions on pieces arrive with print output. */
  const surfacePreviewSvg = (): string => {
    const items = surfacePlacementsNow().flatMap((p) =>
      surfacePlaceable(p) ? [overlayItem(p, artworkCorners(p.widthCm, p.heightCm, p.transform))] : []);
    if (items.length === 0) return "";
    const points = items.flatMap((item) => [...item.polygon]);
    // Non-empty by construction above: at least one four-corner polygon exists.
    const box = boundingBox(points)!;
    const pad = 2;
    const shifted = items.map((item) => ({ ...item,
      polygon: item.polygon.map((pt) => ({ x: pt.x - box.minX + pad, y: pt.y - box.minY + pad })) }));
    const width = box.maxX - box.minX + pad * 2;
    const height = box.maxY - box.minY + pad * 2;
    return `<svg viewBox="0 0 ${round3(width)} ${round3(height)}" width="100%" ` +
      `xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Surface artwork preview">` +
      surfaceOverlay(shifted) + `</svg>`;
  };
  /** Placement index → actionable error. Rows are identified by position so
   * duplicate or hostile ids can never confuse one row for another. */
  const surfaceErrorMap = (): Map<number, string> => {
    const errors = new Map<number, string>();
    surfacePlacementsNow().forEach((p, index) => {
      const error = placementError(p);
      if (error) errors.set(index, error);
    });
    return errors;
  };
  /** Surface inputs are rebuilt with the panel every draw, so validity syncs
   * here — right after the panel markup lands — mirroring the measurement loop. */
  const syncSurfaceValidity = (): void => {
    const errors = surfaceErrorMap();
    styleHost.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      "input[data-surface-index], select[data-surface-index]").forEach((input) => {
      const error = errors.get(Number(input.dataset.surfaceIndex));
      input.setAttribute("aria-invalid", String(error !== undefined));
      input.setCustomValidity(error ?? "");
    });
  };
  const artworkLibraryPanelData = (): ArtworkLibraryPanelData => {
    const styleKey = surfaceKeyNow();
    if (artworkLibraryTargetStyle !== styleKey) {
      artworkLibraryTargetStyle = styleKey;
      artworkLibraryTargetIndex = "";
    }
    const filters: ArtworkCatalogFilters = {
      ...(artworkLibraryCategory ? { categories: [artworkLibraryCategory] } : {}),
      ...(artworkLibraryGarmentFamily ? { garmentFamilies: [artworkLibraryGarmentFamily] } : {}),
      ...(artworkLibraryPieceRoleGroup ? { pieceRoleGroups: [artworkLibraryPieceRoleGroup] } : {}),
      ...(artworkLibraryPrintUseFilter ? { printUses: [artworkLibraryPrintUseFilter] } : {}),
    };
    const records = searchArtworkCatalog({ query: artworkLibraryQuery, filters });
    return {
      query: artworkLibraryQuery,
      category: artworkLibraryCategory,
      garmentFamily: artworkLibraryGarmentFamily,
      pieceRoleGroup: artworkLibraryPieceRoleGroup,
      printUseFilter: artworkLibraryPrintUseFilter,
      assessmentUse: artworkLibraryAssessmentUse,
      selectedPlacementIndex: artworkLibraryTargetIndex,
      actionMessage: artworkLibraryActionMessage,
      isOpen: artworkLibraryOpen,
      totalCount: ARTWORK_CATALOG.length,
      items: artworkLibraryOpen ? records.map((record) => ({
        record,
        assessment: assessArtworkUse(record, artworkLibraryAssessmentUse),
      })) : [],
    };
  };
  const updateArtworkLibraryResults = (): void => {
    const results = styleHost.querySelector<HTMLElement>("#surface-library-results");
    if (results) results.outerHTML = artworkLibraryResultsMarkup(artworkLibraryPanelData(), uiqArtworkEnabled);
  };
  const setArtworkLibraryActionMessage = (message: string): void => {
    artworkLibraryActionMessage = message;
    const status = styleHost.querySelector<HTMLElement>("#surface-library-action-status");
    if (status) status.textContent = message;
  };
  const renderSurface = (): string => {
    const placements = surfacePlacementsNow();
    return surfaceMarkup({
      style: targetStyle,
      placements,
      pieceRoles: surfaceRoleSuggestions(),
      errors: surfaceErrorMap(),
      artworkLibrary: artworkLibraryPanelData(),
      uiqArtworkEnabled,
      preview: surfacePreviewSvg(),
      pendingAssetMessage: pendingArtworkMessage,
    });
  };
  const assetPreviewCache = new Map<string, {
    readonly promise: Promise<StoredArtworkAsset | null>;
    objectUrl?: string;
  }>();
  const syncSurfaceAssetPreviews = (): void => {
    const referenced = new Set<string>();
    for (const surface of Object.values(surfaceBook)) {
      for (const placement of surface.placements) {
        if (typeof placement === "object" && placement !== null &&
            typeof (placement as { assetId?: unknown }).assetId === "string") {
          referenced.add((placement as { assetId: string }).assetId);
        }
      }
    }
    for (const [assetId, state] of assetPreviewCache) {
      if (referenced.has(assetId)) continue;
      if (state.objectUrl && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(state.objectUrl);
      assetPreviewCache.delete(assetId);
    }
    styleHost.querySelectorAll<HTMLImageElement>("[data-surface-asset-preview]").forEach((image) => {
      // surfaceAssetMarkup always provides both the stable-id attribute and
      // status region alongside every preview image.
      const assetId = image.dataset.assetId!;
      const status = image.closest<HTMLElement>("[data-surface-asset-row]")!.querySelector<HTMLElement>("[data-surface-asset-status]")!;
      if (assetId === "") {
        status.textContent = "No image attached to this placement.";
        image.hidden = true;
        return;
      }
      if (assetId.startsWith("builtin-")) {
        const record = ARTWORK_CATALOG.find((item) => item.assetId === assetId);
        if (!record) {
          image.hidden = true;
          image.removeAttribute("src");
          status.textContent = "This bundled artwork reference is no longer available in the app. Choose another reference or a local image.";
          return;
        }
        image.onerror = () => {
          if (!styleHost.contains(image) || !styleHost.contains(status)) return;
          image.hidden = true;
          status.textContent = `Bundled preview unavailable for ${record.image.filename}. The saved reference is unchanged.`;
        };
        image.src = record.image.localImageUrl;
        image.alt = `Bundled artwork reference: ${record.title}`;
        image.hidden = false;
        status.textContent = `Bundled reference: ${record.title} · ${record.image.filename} · ${record.source.rightsLabel}. Stored in the app, not the imported-artwork store.`;
        return;
      }
      let state = assetPreviewCache.get(assetId);
      if (!state) {
        state = { promise: loadArtworkAsset(assetId, artworkAssetStore) };
        assetPreviewCache.set(assetId, state);
      }
      const currentState = state;
      void currentState.promise.then((asset) => {
        if (!styleHost.contains(image) || !styleHost.contains(status)) return;
        if (!asset) {
          image.hidden = true;
          status.textContent = "Local image is missing. Choose or drop a replacement to restore it.";
          return;
        }
        if (typeof URL.createObjectURL !== "function") {
          status.textContent = `Stored locally: ${asset.name}. Image preview is unavailable in this browser.`;
          return;
        }
        if (!currentState.objectUrl) currentState.objectUrl = URL.createObjectURL(asset.blob);
        image.src = currentState.objectUrl;
        image.alt = `Artwork image preview: ${asset.name}`;
        image.hidden = false;
        status.textContent = `Stored locally: ${asset.name} (${Math.ceil(asset.blob.size / 1024)} KB).`;
      }).catch((error: unknown) => {
        if (!styleHost.contains(image) || !styleHost.contains(status)) return;
        image.hidden = true;
        status.textContent = `Could not access local artwork storage: ${error instanceof Error ? error.message : "unknown error"} Choose a replacement or retry.`;
      });
    });
  };
  const activeStarterEntry = () => {
    if (!starterOrigin) return null;
    const entry = starterEntryById(starterOrigin.entryId);
    return entry && entry.recipeId === recipe.name && entry.configuration.targetStyle === targetStyle
      && (entry.teeConstruction ?? "set-in") === teeConstruction
      ? entry : null;
  };
  const inputErrors = (): Map<string, string> => {
    const errors = new Map<string, string>();
    const activeStarterId = activeStarterEntry()?.entryId ?? null;
    const activeFields = new Set<string>(activeMeasurementFields());
    for (const field of FIELDS.filter((candidate) => activeFields.has(candidate.id))) {
      const error = starterControlError(activeStarterId, field.id, measurements[field.id])
        ?? inputError(measurements[field.id], field);
      if (error) errors.set(field.id, error);
    }
    if (activeStarterId === TANK_N06_ENTRY_ID && !errors.has("armholeDepth") && !errors.has("length")) {
      const relation = tankN06ArmholeLengthNote(measurements);
      if (relation) errors.set("armholeDepth", relation.text);
    }
    if (activeStarterId === SKIRT_A_LINE_ENTRY_ID && recipe.name === "skirt"
        && !errors.has("length") && !errors.has("hipDepth") && measurements.length <= measurements.hipDepth) {
      errors.set("length", `Length (${measurements.length} cm) does not clear the hip depth (${measurements.hipDepth} cm). Lengthen the skirt or reduce the hip depth; the K01 preview and exports stay paused.`);
    }
    if (activeStarterId === SKIRT_PENCIL_ENTRY_ID && recipe.name === "skirt"
        && !errors.has("length") && !errors.has("hipDepth") && measurements.length <= measurements.hipDepth) {
      errors.set("length", "Length (" + measurements.length + " cm) does not clear the hip depth (" +
        measurements.hipDepth + " cm). Lengthen the skirt or reduce the hip depth; the K02 preview and exports stay paused.");
    }
    for (const option of activeOptionDefinitions()) {
      const value = recipeOptions()[option.id];
      if (option.optional && value === undefined) continue;
      const error = starterControlError(activeStarterId, option.id, value as number)
        ?? inputError(value as number, option);
      if (error) errors.set(`option-${option.id}`, error);
    }
    return errors;
  };
  const syncOptionalOptionControls = (): void => {
    for (const option of activeOptionDefinitions()) {
      if (!option.optional) continue;
      const input = root.querySelector<HTMLInputElement>(`input[data-option="${option.id}"]`)!;
      const status = root.querySelector<HTMLElement>(`[data-option-mode="${option.id}"]`)!;
      const setButton = root.querySelector<HTMLButtonElement>(`[data-set-option="${option.id}"]`)!;
      const resetButton = root.querySelector<HTMLButtonElement>(`[data-reset-option="${option.id}"]`)!;
      const values = garmentOptions[recipe.name] ?? {};
      const explicit = Object.prototype.hasOwnProperty.call(values, option.id);
      if (!explicit) {
        input.value = String(option.fallbackMeasurement ? measurements[option.fallbackMeasurement] : option.defaultValue);
      }
      input.disabled = !explicit;
      status.textContent = optionalOptionStatusMessage(option, explicit, input.value || "enter a number");
      setButton.textContent = optionalOptionActionLabel(option, false);
      resetButton.textContent = optionalOptionActionLabel(option, true);
      setButton.hidden = explicit;
      resetButton.hidden = !explicit;
    }
  };
  const materialCompatibilityNote = (): Note | null => {
    if (recipe.name === "jeans" && (stretchFabric.family === "knit" || stretchFabric.stretchPercent > 0)) {
      return { level: "warn", field: "stretchFabric", text: "The Jeans digital seed is rigid woven with 0% stretch. Choose Cotton woven to match that unqualified category seed, or retain the current fabric while compatibility remains unassessed; no fiber, weight, stretch/recovery, or physical fit is verified." };
    }
    if (recipe.name === "jogger" && stretchFabric.family === "woven") {
      return { level: "warn", field: "stretchFabric", text: "Jogger P0 is drafted for knit material; choose Cotton jersey or Stable sweatshirt knit, or review the construction before using a woven fabric." };
    }
    if ((recipe.name === "woven-shirt" || recipe.name === "trouser" || recipe.name === "shorts")
      && stretchFabric.family === "knit") {
      return { level: "warn", field: "stretchFabric", text: `${recipe.label} is drafted for stable woven material; choose Cotton woven or Linen, or review the construction before using a knit.` };
    }
    return null;
  };
  type JeansUiAssessment = {
    readonly options: Partial<JeansOptions>;
    readonly draft: ReturnType<typeof draftJeansWithGuidance>;
    readonly sizeRun: ReturnType<typeof jeansSizeRunWithGuidance>;
    readonly guidance: Note[];
    readonly report: ReturnType<typeof garmentReport> | null;
  };
  let jeansUiAssessmentCache: {
    readonly recipe: GarmentRecipe;
    readonly style: string;
    readonly measurements: string;
    readonly options: string;
    readonly value: JeansUiAssessment;
  } | null = null;
  const currentJeansUiAssessment = (): JeansUiAssessment | null => {
    if (recipe.name !== "jeans") return null;
    const options = recipeOptions() as Partial<JeansOptions>;
    const measurementsKey = JSON.stringify(measurements);
    const optionsKey = JSON.stringify(options);
    const cached = jeansUiAssessmentCache;
    if (cached && cached.recipe === recipe && cached.style === targetStyle
      && cached.measurements === measurementsKey && cached.options === optionsKey) return cached.value;

    const draft = draftJeansWithGuidance(measurements, options);
    const sizeRun = jeansSizeRunWithGuidance(measurements, options);
    const value: JeansUiAssessment = {
      options,
      draft,
      sizeRun,
      guidance: guide(recipe, measurements, options),
      report: draft.ready && sizeRun.ready
        ? garmentReport(recipe, measurements, options, { includeSizeRun: !customOneSizeStyle() })
        : null,
    };
    jeansUiAssessmentCache = {
      recipe,
      style: targetStyle,
      measurements: measurementsKey,
      options: optionsKey,
      value,
    };
    return value;
  };
  // The parametric report stays separate; semantic edits have their own
  // all-size validator and never inherit a green result from the source draft.
  const baseDesignValid = (): boolean => {
    if (inputErrors().size > 0) return false;
    try {
      const jeansAssessment = currentJeansUiAssessment();
      if (jeansAssessment && (!jeansAssessment.draft.ready || !jeansAssessment.sizeRun.ready)) return false;
      const guidance = jeansAssessment?.guidance ?? guideCurrentRecipe(measurements, recipeOptions());
      if (guidance.some((note) => note.level === "warn") || materialCompatibilityNote() !== null) return false;
      return (jeansAssessment?.report ?? garmentReportForCurrentStyle(recipe)).ok;
    } catch {
      return false;
    }
  };
  const designValid = (): boolean => baseDesignValid() && semanticRunReady();
  const poloVisual = () => {
    if (recipe.name !== "polo") return undefined;
    const options = recipeOptions();
    return {
      placketLength: options.placketLength,
      placketWidth: options.placketWidth,
      standHeight: options.standHeight,
      collarLeafDepth: options.collarLeafDepth,
      ...(starterOrigin?.entryId === POLO_BAND_COLLAR_ENTRY_ID
        ? { collarProfile: "band" as const, buttonCount: options.buttonCount }
        : {}),
      standFrontRise: options.standFrontRise,
      collarPointExtension: options.collarPointExtension,
      sideVentDepth: options.sideVentDepth,
      backHemDrop: options.backHemDrop,
    };
  };
  const wovenShirtVisual = () => {
    if (recipe.name !== "woven-shirt") return undefined;
    const options = recipeOptions();
    const hasBoxyProfile = options.boxySideProfile !== undefined;
    const w08Front = starterOrigin?.entryId === WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID
      ? semanticSizeBlock(selectedOutputStep())?.roles.front
      : undefined;
    const bustDart = w08Front ? dartOf(w08Front) : null;
    const campCollar = starterOrigin?.entryId === WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID;
    const bandCollar = starterOrigin?.entryId === WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID;
    const neckWidthHalf = (measurements.neck + options.neckEase) / 4;
    return {
      neckWidthHalf,
      frontNeckDepth: neckWidthHalf * 0.8,
      backNeckDepth: neckWidthHalf * 0.3,
      buttonCount: options.buttonCount,
      buttonSpacing: options.buttonSpacing,
      frontOverlap: options.frontOverlap,
      placketWidth: options.placketWidth,
      ...(bandCollar
        ? { collarProfile: "band" as const, bandCollarHeight: options.bandCollarHeight }
        : campCollar
        ? { collarProfile: "camp" as const, campCollarDepth: options.campCollarDepth }
        : { collarProfile: "pointed" as const, standHeight: options.standHeight, collarLeafDepth: options.collarLeafDepth }),
      yokeDepth: options.yokeDepth,
      pocketWidth: options.pocketWidth,
      pocketHeight: options.pocketHeight,
      sleeveBandDepth: options.sleeveBandDepth,
      sideVentDepth: options.sideVentDepth,
      hemTurn: options.hemTurn,
      ...(bustDart ? { bustDart } : {}),
      ...(hasBoxyProfile ? { bodyWidths: wovenShirtBodyHalfWidths(measurements, options.boxySideProfile) } : {}),
      ...(hasBoxyProfile ? { hipStationY: wovenShirtHipStationY(measurements, options.sideVentDepth, true) } : {}),
    };
  };
  const wovenBodyNeckline = () => {
    if (recipe.name !== "woven-shirt") return undefined;
    const options = recipeOptions();
    const widthHalf = (measurements.neck + options.neckEase) / 4;
    return { widthHalf, frontDepth: widthHalf * 0.8, backDepth: widthHalf * 0.3 };
  };
  const wovenBodyLowerShape = () => {
    if (recipe.name !== "woven-shirt") return undefined;
    const waistY = measurements.armholeDepth +
      (measurements.length - measurements.armholeDepth) * 0.35;
    return {
      waistHalf: (measurements.waist + measurements.ease) / 4,
      hipHalf: (measurements.hip + measurements.ease) / 4,
      waistY,
      hipY: waistY + measurements.hipDepth,
    };
  };

  // Spotlight one measurement on the body view: its dimension line AND the outline
  // edges it shapes stay at full opacity, everything else drops back. A group
  // carries its field in `data-dim` (the dimension line) or `data-edge` (the
  // outline segments, plus the silhouette itself tagged "figure" — never a field
  // name, so it always dims). `null` restores the whole figure.
  const spotlight = (field: string | null): void => {
    const analysisHost = root.querySelector<HTMLElement>("#analysis-host");
    const assembledHost = root.querySelector<HTMLElement>("#garment-host");
    const hasTarget = (host: HTMLElement | null): boolean => host !== null && [...host.querySelectorAll<SVGElement>("[data-dim], [data-edge]")]
      .some((element) => (element.dataset.dim ?? element.dataset.edge) === field);
    root.querySelectorAll<HTMLElement>("#analysis-host, #garment-host").forEach((host) => {
      const elements = [...host.querySelectorAll<SVGElement>("[data-dim], [data-edge]")];
      const hostHasTarget = field !== null && elements.some((element) => (element.dataset.dim ?? element.dataset.edge) === field);
      elements.forEach((element) => {
        const owns = element.dataset.dim ?? element.dataset.edge;
        element.style.opacity = !hostHasTarget || owns === field ? "1" : "0.15";
      });
    });
    const cue = root.querySelector<HTMLElement>("#spatial-cue");
    const action = root.querySelector<HTMLButtonElement>("#spatial-cue-action");
    const text = root.querySelector<HTMLElement>("#spatial-cue-text");
    if (!cue || !action || !text || field === null || previewActive) {
      if (cue) cue.hidden = true;
      return;
    }
    const visibleTarget = hasTarget(analysisHost);
    const assembledTarget = hasTarget(assembledHost);
    const optionLabel = field.startsWith("option-")
      ? activeOptionDefinitions().find((option) => option.id === field.slice("option-".length))?.label
      : undefined;
    const label = optionLabel ?? (field.startsWith("option-")
      ? field.slice("option-".length).replace(/([A-Z])/g, " $1").toLowerCase()
      : FIELDS.find((candidate) => candidate.id === field)?.label ?? field);
    cue.hidden = visibleTarget;
    text.textContent = assembledTarget
      ? `${label} is highlighted in ${previewLabel()}.`
      : `No direct highlight for ${label} in this view.`;
    action.textContent = `Show in ${previewLabel()}`;
    action.hidden = !assembledTarget;
  };

  const measurementCapturePanel = (): string => renderForCaptureSession(
    measurementCapture,
    recipe.name,
    (session) => {
      const definitions = getFieldDefinitions(recipe.name);
      const panelModel: MeasurementCapturePanelModel = {
        panelId: "g03-measurement-capture",
        heading: `${recipeDisplayLabel()} guided measurements and targets`,
        intro: "Add your readings or choose a digital starting value. Body measurements, pattern targets and design controls are labeled separately.",
        emptyMessage: "No input fields are available for this garment.",
        announcement: captureAnnouncement,
        fields: session.fields.map((captureField) => {
          const definition = definitions.find((candidate) => candidate.id === captureField.fieldId)!;
          const preset = guidedCapturePresetForEntry(starterOrigin?.entryId, definition);
          const help = measurementHelp.measurementHelpFor(recipe.name, captureField.fieldId, starterOrigin?.entryId);
          const assessment = assessCaptureField(captureField, recipe.name);
          const draft = captureDrafts.get(captureField.fieldId);
          return {
            fieldId: captureField.fieldId,
            label: help?.label ?? definition.label,
            semanticKind: captureField.semanticKind,
            referenceFrame: definition.referenceFrame,
            unit: definition.unit,
            unitOptions: definition.unit === "cm" ? ["cm", "in"] : [definition.unit],
            meaning: help?.meaning ?? definition.meaning,
            currentUse: help?.draftUse ?? "Current draft use is not described.",
            sourceCaveat: help
              ? `${help.qualificationNote} ${help.limits}`
              : definition.captureBoundary,
            guardrail: help?.guardrailNote ?? `Existing software guardrail ${definition.min}–${definition.max} ${definition.unit}; not an industry standard.`,
            range: { min: definition.min, max: definition.max },
            draftRawValue: draft?.rawValue ?? "",
            draftUnit: draft?.unit ?? definition.unit,
            draftError: draft?.error ?? null,
            draftSourceNote: draft?.sourceNote ?? "",
            draftCaptureMethod: draft?.method ?? "",
            draftCaptureDate: draft?.captureDate ?? "",
            draftMeasurer: draft?.measurer ?? "",
            readings: captureField.readings,
            selectedReadingId: captureField.selectedReadingId,
            preset: {
              label: preset.label,
              valueText: preset.valueText,
            },
            state: assessment.state,
            correction: assessment.correction,
          };
        }),
      };
      return renderMeasurementCapturePanel(panelModel);
    },
  );

  const writeCaptureValue = (definition: FieldDefinition, canonicalValue: number): void => {
    const rawValue = String(canonicalValue);
    if (definition.inputKind === "measurement") {
      // Field definitions are generated from the shared FIELDS catalog.
      const field = FIELDS.find((candidate) => candidate.id === definition.inputKey)!;
      measurements = applyChange(measurements, field, rawValue);
      const input = [...root.querySelectorAll<HTMLInputElement>("#controls-panel input[data-field]")]
        .find((candidate) => candidate.dataset.field === definition.inputKey);
      if (input) input.value = rawValue;
    } else {
      const storedOptions = { ...recipeUserOptions(recipe), [definition.inputKey]: canonicalValue };
      delete storedOptions[TROUSER_TAPERED_PROFILE_ROUTE_KEY];
      delete storedOptions[TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY];
      garmentOptions = {
        ...garmentOptions,
        [recipe.name]: storedOptions,
      };
      const input = [...root.querySelectorAll<HTMLInputElement>("#controls-panel input[data-option]")]
        .find((candidate) => candidate.dataset.option === definition.inputKey);
      if (input) input.value = rawValue;
    }
  };

  const captureValueForField = (fieldId: string): void => {
    // Every caller has just updated a field in this same session.
    const session = measurementCapture!;
    applySelectedCaptureValue(session, recipe.name, fieldId, (definition, canonicalValue) => {
      writeCaptureValue(definition, canonicalValue);
      markOutputDirty();
    });
  };

  /** The live draft's value for a captured field; undefined when it does not use the field. */
  const designHolds = (definition: FieldDefinition): number | undefined =>
    definition.inputKind === "measurement"
      ? measurements[definition.inputKey as keyof Measurements]
      : activeOptionDefinitions().some((option) => option.id === definition.inputKey)
        ? recipeOptions()[definition.inputKey] : undefined;

  /** One explicit action, recorded as a single history step. */
  const useRecordedValues = (): void => {
    // Offered only beside the mismatch blocker, which requires a matching session.
    const session = measurementCapture!;
    for (const fieldId of recordedValuesNotInDesign(session, recipe.name, designHolds)) {
      applySelectedCaptureValue(session, recipe.name, fieldId, writeCaptureValue);
    }
    captureAnnouncement = "Recorded values applied to the design.";
    markOutputDirty();
    draw();
    root.querySelector<HTMLElement>('#journey-host [aria-current="step"]')!.focus();
  };

  const leaveGuidedCapture = (): void => {
    // Write a debounced entry now; a failure is reported by the saver and retried on return.
    void flushCaptureSave().catch(() => undefined);
    measurementRoute = "editor";
    captureAnnouncement = null;
    editorReturnNotice = true;
    draw();
    (root.querySelector<HTMLElement>("#journey-guided")
      ?? root.querySelector<HTMLElement>('#journey-host [aria-current="step"]')!).focus();
  };

  const readiness = (): StageReadiness => ({
    inputsOk: journey.hasAdvancedFromGarment === true
      && (measurementRoute !== "guided" || (measurementCapture !== null
        && measurementCapture.recipeId === recipe.name
        && measurementCaptureReadiness(measurementCapture).ready))
      && unappliedRecordedValues() === null
      && inputErrors().size === 0
      && implausibleFields(measurements, activeMeasurementFields()).length === 0,
    styleReviewed,
    checksOk: designValid(),
    checkReviewed,
    exported: journey.exported,
  });
  const customOneSizeStyle = (): boolean => !!projectWorkflow && isCustomOneSizeStyle(projectWorkflow.snapshot.activeStyle);
  const gradePlanApproved = (): boolean => !!projectWorkflow && !!gradePlanState?.plan && !!gradePlanState.context
    && gradePlanState.styleId === projectWorkflow.snapshot.activeStyle.id
    && gradePlanDesignIsSaved()
    && gradePlanState.context.binding.revisionHeadId === projectWorkflow.snapshot.activeStyle.revisionHeadId
    && gradePlanState.plan.status === "approved" && !gradePlanIsStale(gradePlanState.plan, gradePlanState.context.binding);
  let gradePlanRunCacheKey: string | null = null;
  let gradePlanRunCache: GradePlanRunEvaluation | null = null;
  const currentGradePlanRun = (): GradePlanRunEvaluation => {
    const semantic = semanticEdits ? currentSemanticState() : null;
    const options = recipeOptions();
    const cacheKey = JSON.stringify({
      recipe: recipe.name, measurements, options, designRevision,
      plan: gradePlanState?.plan ?? null, binding: gradePlanState?.context?.binding ?? null,
      targets: gradePlanState?.context?.targets ?? null, semanticEdits,
      semanticSource: semantic ? [semantic.source.status, semantic.source.fingerprint, semantic.source.error] : null,
    });
    if (cacheKey === gradePlanRunCacheKey && gradePlanRunCache) return gradePlanRunCache;
    const adjust = semanticEdits ? (
      size: { readonly label: string; readonly position: number },
      sizeMeasurements: Measurements,
      _sizeOptions: GarmentOptions,
      blockValue: Block,
    ) => {
      if (semantic?.source.status !== "ready" || !semantic.source.fingerprint) {
        return { block: blockValue, issues: [semantic?.source.error ?? "Saved semantic edits need review before the graded run can be generated."] };
      }
      const [replayed] = replaySemanticEditsForDrafts(recipe, semanticEdits!, semantic.source.fingerprint, [{
        label: size.label, measurements: sizeMeasurements, block: blockValue, options: _sizeOptions,
      }]);
      return { block: replayed!.block, issues: replayed!.issues.map((issue) => issue.message) };
    } : undefined;
    gradePlanRunCache = evaluateGradePlanRun(recipe, measurements, options, gradePlanState?.plan ?? null,
      gradePlanState?.context ?? null, adjust);
    gradePlanRunCacheKey = cacheKey;
    return gradePlanRunCache;
  };
  const gradePlanLabelKey = (label: string): string => label.toLocaleLowerCase("en-US");
  const selectedGradePlanSize = () => gradePlanSelectedLabel === null
    ? null : currentGradePlanRun().sizes.find((size) => gradePlanLabelKey(size.label) === gradePlanLabelKey(gradePlanSelectedLabel!));
  const loadGradePlanPanel = (styleId: string, message: string | null = null): void => {
    // Callers guard for an active custom style before starting this async load.
    const workflow = projectWorkflow!;
    const sequence = ++gradePlanLoadSequence;
    const style = workflow.snapshot.activeStyle;
    gradePlanState = {
      styleId, loading: true, plan: null, captureAvailable: false, context: null, message,
      dirty: false, semanticPending: false,
    };
    void (async () => {
      try {
        const [capture, plan] = await Promise.all([
          workflow.loadMeasurementCapture(style.recipeId),
          workflow.loadGradePlan(style.recipeId),
        ]);
        const semanticState = semanticEdits ? currentSemanticState() : null;
        if (semanticState?.source.status === "checking") {
          if (!isCurrentMount() || sequence !== gradePlanLoadSequence || workflow.snapshot.activeStyle.id !== styleId) return;
          gradePlanState = {
            styleId, loading: false, plan, captureAvailable: capture !== null, context: null, message: null,
            dirty: false, semanticPending: true,
          };
          draw();
          return;
        }
        const semanticBlock = semanticEdits ? semanticSizeBlock(0) : null;
        const semanticUnavailable = semanticEdits
          && (semanticState?.source.status !== "ready" || semanticBlock === null);
        const context = capture
          ? semanticUnavailable
            ? { ok: false as const, errors: [semanticState?.source.error
              ?? "Review or rebase the saved pattern before creating grade-plan targets."] }
            : await createGradePlanContext(workflow.snapshot.project.id, workflow.snapshot.activeStyle, capture,
              undefined, semanticEdits ? semanticBlock! : undefined)
          : null;
        if (!isCurrentMount() || sequence !== gradePlanLoadSequence || workflow.snapshot.activeStyle.id !== styleId) return;
        gradePlanState = {
          styleId, loading: false, plan, captureAvailable: capture !== null,
          context: context?.ok ? context.value : null,
          message: context && !context.ok ? context.errors.join(" ") : message,
          dirty: false,
        };
        if (plan?.status === "approved" && plan.baseSizeLabel
          && plan.sizes.some((size) => gradePlanLabelKey(size.label) === gradePlanLabelKey(plan.baseSizeLabel!))) {
          gradePlanSelectedLabel = null;
        }
        syncExportSizes();
        draw();
      } catch (error) {
        if (!isCurrentMount() || sequence !== gradePlanLoadSequence || workflow.snapshot.activeStyle.id !== styleId) return;
        gradePlanState = {
          styleId, loading: false, plan: null, captureAvailable: false, context: null,
          message: error instanceof Error ? error.message : "The grade plan could not be loaded.", dirty: false,
        };
        draw();
      }
    })();
  };
  const gradePlanPanel = (): string => {
    if (!projectWorkflow || !customOneSizeStyle()) {
      if (gradePlanState) { gradePlanState = null; gradePlanLoadSequence++; }
      return "";
    }
    const style = projectWorkflow.snapshot.activeStyle;
    if (!gradePlanState || gradePlanState.styleId !== style.id) {
      loadGradePlanPanel(style.id);
    }
    else if (gradePlanState.context && gradePlanState.context.binding.revisionHeadId !== style.revisionHeadId) {
      loadGradePlanPanel(style.id);
    }
    else if (gradePlanState.semanticPending && semanticEdits
      && currentSemanticState()?.source.status !== "checking") {
      loadGradePlanPanel(style.id);
    }
    const state = gradePlanState!;
    const context = state.context;
    // The grade-plan repository load and semantic-source verification can
    // finish in either order. Keep the visible blocker tied to the live
    // verifier state so the panel never tells the user to verify a pattern
    // while the app is already doing that work in the background.
    const semanticPending = state.semanticPending || (!!semanticEdits
      && currentSemanticState()?.source.status === "checking");
    const stale = !!state.plan && !state.semanticPending && (!context || gradePlanIsStale(state.plan, context.binding));
    const blocker = semanticPending ? "Verifying the saved pattern before creating grade-plan targets…"
      : state.loading ? "Loading the saved measurement capture and grade plan…"
      : !state.captureAvailable ? "Save a measurement capture for this style before creating a grade plan."
        : !context ? state.message! : null;
    return gradePlanPanelMarkup({
      recipeLabel: recipeDisplayLabel(),
      plan: state.plan,
      stale,
      canCreate: !state.loading && !state.plan && !!context,
      createBlocker: blocker,
      message: state.message,
    });
  };
  const gradePlanTimestamp = (prior?: string): string => {
    const now = Date.now();
    const time = prior ? Math.max(now, Date.parse(prior) + 1) : now;
    return new Date(time).toISOString();
  };
  const requiredGradePlanControl = <T extends Element>(selector: string): T => {
    const control = styleHost.querySelector<T>(selector);
    if (!control) throw new Error("The grade-plan form changed before it could be saved. Reopen the panel and try again.");
    return control;
  };
  const collectGradePlanDraft = (plan: GradePlanRecord):
    | { plan: GradePlanRecord; error: null }
    | { plan: null; error: string } => {
    const basisKind = requiredGradePlanControl<HTMLSelectElement>("[data-grade-plan-basis]").value;
    let basis: GradePlanBasis | null = null;
    if (basisKind === "population-source") {
      basis = {
        kind: "population-source",
        population: requiredGradePlanControl<HTMLInputElement>("[data-grade-plan-population]").value.trim(),
        sourceName: requiredGradePlanControl<HTMLInputElement>("[data-grade-plan-source-name]").value.trim(),
        sourceVersion: requiredGradePlanControl<HTMLInputElement>("[data-grade-plan-source-version]").value.trim(),
        sourceScope: requiredGradePlanControl<HTMLInputElement>("[data-grade-plan-source-scope]").value.trim(),
      };
    } else if (basisKind === "user-authored-digital-rule") {
      basis = {
        kind: "user-authored-digital-rule",
        decision: requiredGradePlanControl<HTMLInputElement>("[data-grade-plan-decision]").value.trim(),
        digitalRange: requiredGradePlanControl<HTMLInputElement>("[data-grade-plan-digital-range]").value.trim(),
      };
    } else if (basisKind !== "") return { plan: null, error: "Choose a supported grade-plan basis." };
    const labels = requiredGradePlanControl<HTMLTextAreaElement>("[data-grade-plan-sizes]").value
      .split(/\r?\n/).map((label) => label.trim()).filter(Boolean);
    const baseSizeLabel = requiredGradePlanControl<HTMLInputElement>("[data-grade-plan-base-size]").value.trim() || null;
    const baseIndex = labels.findIndex((label) => label.toLocaleLowerCase("en-US") === baseSizeLabel?.toLocaleLowerCase("en-US"));
    const sizes: GradePlanSize[] = labels.map((label, index) => ({ label, position: index - baseIndex }));
    const exceptions = [...styleHost.querySelectorAll<HTMLInputElement>("[data-grade-plan-exception]:checked")].map((checkbox) => ({
      targetId: checkbox.dataset.targetId!,
      sizeLabel: checkbox.dataset.sizeLabel!,
      reason: [...styleHost.querySelectorAll<HTMLTextAreaElement>("[data-grade-plan-exception-reason]")]
        .find((input) => input.dataset.targetId === checkbox.dataset.targetId && input.dataset.sizeLabel === checkbox.dataset.sizeLabel)!.value.trim(),
    }));
    const baseChanged = (plan.baseSizeLabel ?? "").toLocaleLowerCase("en-US") !== (baseSizeLabel ?? "").toLocaleLowerCase("en-US");
    const deltaInputs = [...styleHost.querySelectorAll<HTMLInputElement>("[data-grade-plan-delta]")];
    const targets = plan.targets.map((target) => ({
      ...target,
      deltas: sizes.map((size) => {
        if (size.label.toLocaleLowerCase("en-US") === (baseSizeLabel ?? "").toLocaleLowerCase("en-US")) {
          return { sizeLabel: size.label, deltaFromBase: 0 };
        }
        if (baseChanged) return { sizeLabel: size.label, deltaFromBase: null };
        const input = deltaInputs.find((candidate) => candidate.dataset.targetId === target.targetId
          && candidate.dataset.sizeLabel?.toLocaleLowerCase("en-US") === size.label.toLocaleLowerCase("en-US"));
        // The panel renders one control from this same target/size pair for every cell.
        const raw = input!.value.trim();
        const value = raw === "" ? null : Number(raw);
        if (value !== null && !Number.isFinite(value)) throw new Error("Each size change must be a finite number.");
        return { sizeLabel: size.label, deltaFromBase: value };
      }),
    }));
    const updated = updateGradePlanDraft(plan, {
      basis,
      declaredRange: requiredGradePlanControl<HTMLTextAreaElement>("[data-grade-plan-range]").value.trim(),
      baseSizeLabel,
      sizes,
      targets,
      exceptions,
    }, gradePlanTimestamp(plan.updatedAt));
    return updated.ok ? { plan: updated.value, error: null } : { plan: null, error: updated.errors.join(" ") };
  };
  const saveGradePlanPanelAction = async (action: string): Promise<void> => {
    if (!projectWorkflow || !gradePlanState || !gradePlanState.context) return;
    const state = gradePlanState;
    const context = state.context!;
    try {
      if (action === "cancel-refresh") { closeGradeRefresh(); return; }
      if (action === "refresh") {
        if (!state.plan) throw new Error("There is no grade plan to refresh.");
        if (state.dirty) {
          styleHost.querySelector<HTMLElement>("[data-grade-plan-message]")!.textContent = "Save your rule edits before refreshing the base. Your current entries are unchanged.";
          return;
        }
        const panel = styleHost.querySelector<HTMLElement>("#grade-plan-refresh-confirm")!;
        closeGradeRefresh();
        pendingGradeRefresh = { plan: state.plan, head: context.binding.revisionHeadId };
        panel.hidden = false;
        disposeGradeRefreshFocus = activateModalFocus({
          panel, root, initialFocus: panel.querySelector<HTMLButtonElement>('[data-grade-plan-action="cancel-refresh"]')!,
          returnFocus: styleHost.querySelector<HTMLButtonElement>('[data-grade-plan-action="refresh"]'), onCancel: closeGradeRefresh,
        });
        return;
      }
      if (action === "create") {
        if (state.plan) throw new Error("A grade plan already exists for this style.");
        const created = createGradePlanDraft(context.binding, context.targets, gradePlanTimestamp());
        if (!created.ok) throw new Error(created.errors.join(" "));
        state.plan = await projectWorkflow.saveGradePlan(created.value);
        state.message = "Draft saved. Add the basis, size range and explicit changes before review.";
      } else if (action === "confirm-refresh") {
        const request = pendingGradeRefresh;
        closeGradeRefresh();
        if (!request || request.head !== projectWorkflow.snapshot.activeStyle.revisionHeadId) {
          throw new Error("The style or grade plan changed. Reopen refresh and review the current base.");
        }
        const refreshed = refreshGradePlanDraft(request.plan, context.binding, context.targets, gradePlanTimestamp(request.plan.updatedAt));
        if (!refreshed.ok) throw new Error(refreshed.errors.join(" "));
        state.plan = await projectWorkflow.saveGradePlan(refreshed.value);
        state.message = "Base refreshed. Compatible saved rules were kept as a draft. Review every size and approve again before graded output.";
      } else if (action === "approve") {
        if (!state.plan || state.dirty) throw new Error("Save and review your current edits before approval.");
        const approved = approveGradePlan(state.plan, context.targets.map((target) => target.targetId), context.binding,
          gradePlanTimestamp(state.plan.updatedAt));
        if (!approved.ok) throw new Error(approved.errors.join(" "));
        state.plan = await projectWorkflow.saveGradePlan(approved.value);
        state.message = "Grade plan approved and recorded. Generating each declared size and reconciling its exact POM targets…";
      } else if (action === "save-draft" || action === "review") {
        if (!state.plan) throw new Error("Create a grade plan first.");
        const collected = collectGradePlanDraft(state.plan);
        if (!collected.plan) throw new Error(collected.error);
        state.plan = await projectWorkflow.saveGradePlan(collected.plan);
        if (action === "review") {
          const reviewed = reviewGradePlan(state.plan, context.targets.map((target) => target.targetId), context.binding,
            gradePlanTimestamp(state.plan.updatedAt));
          if (!reviewed.ok) throw new Error(reviewed.errors.join(" "));
          state.plan = await projectWorkflow.saveGradePlan(reviewed.value);
          state.message = "Review recorded. Confirm the plan, then approve it.";
        } else state.message = "Draft saved. Review becomes available when every required item is complete.";
      }
      state.dirty = false;
    } catch (error) {
      const message = error instanceof Error ? error.message : "The grade-plan action could not be completed.";
      if (context.binding.revisionHeadId !== projectWorkflow.snapshot.activeStyle.revisionHeadId) {
        loadGradePlanPanel(projectWorkflow.snapshot.activeStyle.id, message);
      } else state.message = message;
    }
    draw();
    syncExportSizes();
    projectManager?.refresh();
  };
  const selectedOutputStep = (): number => customOneSizeStyle() ? 0 : exportStep;
  const isK04Starter = (): boolean => starterOrigin?.entryId === SKIRT_BOX_PLEAT_ENTRY_ID && recipe.name === "skirt";
  const k04ReviewAtSize = (step: number) => draftRecipeReviewAtSize(recipe, measurements, step, recipeOptions());
  const k04SizeProblem = (step: number): Note | undefined => {
    if (!isK04Starter()) return undefined;
    const review = k04ReviewAtSize(step);
    return review.block ? undefined : review.notes.find((note) => note.level === "warn");
  };
  const k04RunProblems = (): Note[] => {
    if (!isK04Starter() || customOneSizeStyle()) return [];
    return recipe.sizes.filter((size) => size.step !== 0).flatMap((size) => {
      const problem = k04SizeProblem(size.step);
      return problem ? [{ ...problem, text: `${size.label}: ${problem.text}` }] : [];
    });
  };
  const k04RunProblem = (): Note | undefined => k04SizeProblem(0) ?? k04RunProblems()[0];
  const garmentReportForCurrentStyle = (checkRecipe: GarmentRecipe) =>
    garmentReport(checkRecipe, measurements, recipeOptions(), { includeSizeRun: !customOneSizeStyle() });
  const fittedDartClearanceNotesAt = (sizeMeasurements: Measurements): Note[] =>
    guide(recipe, sizeMeasurements, recipeOptions()).filter((note) =>
      note.level === "warn" && note.field === "option-bustApexVertical");
  const fittedSelectedSizeClearanceValid = (): boolean => recipe.name !== "fitted" || customOneSizeStyle()
    || fittedDartClearanceNotesAt(gradeMeasurements(measurements, recipe.grade, selectedOutputStep())).length === 0;
  const fittedRunClearanceNotes = (): Note[] => recipe.name !== "fitted" || customOneSizeStyle()
    ? []
    : recipe.sizes.flatMap((size) => fittedDartClearanceNotesAt(
      gradeMeasurements(measurements, recipe.grade, size.step),
    ).map((note) => ({ ...note, text: `${size.label}: ${note.text}` })));
  const fittedRunClearanceValid = (): boolean => fittedRunClearanceNotes().length === 0;
  const guidanceReviewLabel = (note: Note, field: string): string => {
    if (note.level === "warn") return "Review correction";
    const fieldLabel = activeOptionDefinitions().find((option) => option.id === field)?.label
      ?? FIELDS.find((candidate) => candidate.id === field)?.label;
    return fieldLabel ? `Review ${fieldLabel}` : "Review guidance";
  };
  // A deliberately chosen guided route exports only from recorded readings or
  // explicitly accepted presets; direct stage navigation must not bypass it.
  const recordedValuePhrase = (fieldIds: readonly string[]): string =>
    `recorded value${fieldIds.length > 1 ? "s" : ""} for ${fieldIds
      .map((fieldId) => captureFieldLabel(recipe.name, fieldId, starterOrigin?.entryId)).join(", ")}`;
  const routeBlocker = (): StageBlocker | null =>
    guidedCaptureStageBlocker(measurementCapture, recipe.name, starterOrigin?.entryId);
  /** A complete guided route whose draft no longer holds a selected reading. */
  const unappliedRecordedValues = (): StageBlocker | null => {
    if (measurementRoute !== "guided" || routeBlocker() !== null) return null;
    const fieldIds = recordedValuesNotInDesign(measurementCapture!, recipe.name, designHolds);
    return fieldIds.length === 0 ? null : {
      message: `Your design does not use the ${recordedValuePhrase(fieldIds)}. Choose “Use recorded values” before exporting.`,
      field: fieldIds[0],
      step: "measure",
    };
  };
  const guidedCaptureBlocker = (): StageBlocker | null => measurementRoute === "guided"
    ? routeBlocker() ?? unappliedRecordedValues()
    : null;
  /** Selected readings the saved design, which revision files and reviews use, does not hold. */
  const recordedValuesNotSaved = (): string[] => {
    const saved = projectWorkflow!.snapshot.activeStyle.design;
    return recordedValuesNotInDesign(measurementCapture!, recipe.name, (definition) => {
      if (designHolds(definition) === undefined) return undefined;
      if (saved.workspace.garment !== recipe.name) return Number.NaN;
      return definition.inputKind === "measurement"
        ? saved.measurements[definition.inputKey as keyof Measurements]
        : saved.garmentOptions[recipe.name]?.[definition.inputKey] ?? definition.defaultValue;
    });
  };
  /**
   * Choosing another garment sets a route aside but does not resolve it: while
   * the saved design is still that garment, its revision stays held.
   */
  const heldSavedBlocker = (stage: "review" | "files"): string | null => {
    if (!projectWorkflow) return null;
    const { id, design } = projectWorkflow.snapshot.activeStyle;
    const garment = design.workspace.garment;
    const held = heldRoutes.get(routeKey(id, garment));
    if (!held?.guided) return null;
    // A null origin is passed on, so the live draft starting design is never borrowed.
    const options = activeOptionDefinitions(garmentForConstruction(garment, design.workspace.teeConstruction!),
      design.workspace.targetStyle, design.workspace.starterOrigin ?? null);
    const differs = recordedValuesNotInDesign(held.session, garment, (definition) => {
      if (definition.inputKind === "measurement") {
        return design.measurements[definition.inputKey as keyof Measurements];
      }
      const used = options.some((option) => option.id === definition.inputKey);
      return used ? design.garmentOptions[garment]?.[definition.inputKey] ?? definition.defaultValue : undefined;
    }).length > 0;
    // As for an open route, files also need it complete; review needs matching values.
    if (!differs && (stage === "review" || guidedCaptureStageBlocker(held.session, garment) === null)) return null;
    const label = GARMENTS.find((candidate) => candidate.name === garment)!.label;
    // The held garment's actions are not on the open garment's page, so say where they are.
    const open = GARMENTS.find((candidate) => candidate.name === recipe.name)!.label;
    return `The saved style is still ${label}, whose guided readings are unresolved. ` +
      `Select ${label} again, then complete or use its recorded values and save, ` +
      `or choose “Back to standard editor” there. Saving ${open} now replaces the saved ${label} revision.`;
  };
  /** Production-pack files come from the saved revision, so it must hold the recorded values too. */
  const productionPackCaptureBlocker = (): string | null => {
    const live = guidedCaptureBlocker();
    if (live) return live.message;
    if (measurementRoute === "guided" && projectWorkflow) {
      const fieldIds = recordedValuesNotSaved();
      if (fieldIds.length > 0) {
        return `The saved style does not hold the ${recordedValuePhrase(fieldIds)}. Save the style, then generate its files.`;
      }
    }
    return heldSavedBlocker("files");
  };
  /** Start review and Approve are refused while a selected reading differs from the live or saved design. */
  const guidedReviewBlocker = (): string | null => {
    if (measurementRoute !== "guided") return heldSavedBlocker("review");
    // Readings for another garment cannot be compared field by field.
    if (!captureSessionMatchesRecipe(measurementCapture, recipe.name)) return routeBlocker()!.message;
    const fieldIds = [...new Set([
      ...recordedValuesNotInDesign(measurementCapture!, recipe.name, designHolds),
      ...recordedValuesNotSaved(),
    ])];
    return fieldIds.length === 0 ? heldSavedBlocker("review")
      : `Review needs the design and saved style to hold the ${recordedValuePhrase(fieldIds)}. ` +
        "Use the recorded values and save the style, or choose “Back to standard editor”.";
  };
  /** Holds production-pack files under the same blocker as every other export; true while held. */
  const syncProductionPackCapture = (): boolean => {
    const message = productionPackCaptureBlocker();
    if (message !== productionPackCaptureMessage) {
      productionPackCaptureMessage = message;
      // A preview prepared or still running before the hold is discarded, not merely hidden.
      if (message && (productionPackState.kind === "ready" || productionPackState.kind === "generating")) {
        productionPackRequest++;
        productionPackState = { kind: "unavailable", message: productionPackNotGenerated };
      }
      renderProductionPack();
    }
    return message !== null;
  };
  const canExport =(): boolean => styleReviewed && checkReviewed && baseDesignValid()
    && guidedCaptureBlocker() === null
    && fittedSelectedSizeClearanceValid()
    && (customOneSizeStyle()
      ? gradePlanSelectedLabel === null ? semanticSizeReady(0) : gradePlanOutputBaseIsSaved() && gradePlanApproved()
        && selectedGradePlanSize()?.ready === true
        && selectedGradePlanSize()?.poms.every((pom) => pom.exceptionReason === null) === true
      : semanticSizeReady(selectedOutputStep()));
  const canExportRun = (): boolean => styleReviewed && checkReviewed && baseDesignValid()
    && guidedCaptureBlocker() === null
    && fittedRunClearanceValid()
    && (customOneSizeStyle()
      ? gradePlanOutputBaseIsSaved() && gradePlanApproved() && currentGradePlanRun().wholeRunReady
      : semanticRunReady());
  const markerSelectionBlocked = (): boolean => customOneSizeStyle()
    ? !canExportRun()
    : recipe.name === "fitted" && !fittedRunClearanceValid();
  const markerAvailabilityTitle = (): string => recipe.name === "fitted" && !customOneSizeStyle()
    && !fittedRunClearanceValid()
      ? fittedRunClearanceNotes()[0]!.text
    : !customOneSizeStyle()
      ? gradedMarkerAvailabilityTitle(false)
    : canExportRun()
      ? "Estimate one garment in each approved declared size; this is a digital fabric-layout estimate."
      : !gradePlanOutputBaseIsSaved() && gradePlanState?.plan ? gradePlanOutputSaveMessage
      : gradePlanApproved()
        ? "The approved run must pass geometry and exact POM checks at every size before marker estimation."
        : gradedMarkerAvailabilityTitle(true, false);
  const stageBlocker = (): StageBlocker | undefined => {
    if (journey.step === "start") return undefined;
    if (journey.step === "measure" || journey.step === "refine" || journey.step === "output") {
      const captureBlocker = guidedCaptureBlocker();
      if (captureBlocker) return captureBlocker;
    }
    const error = inputErrors().entries().next().value;
    const implausible = implausibleFields(measurements, activeMeasurementFields())[0];
    if (error) return { message: error[1], field: error[0], step: correctionStepForField(error[0]) };
    if (implausible) return {
      message: "Review the highlighted measurement before continuing.", field: implausible, step: "measure",
    };
    if (journey.step === "refine" || journey.step === "output") {
      if (!styleReviewed) return { message: "Review your current fit and construction choices in Style.", step: "fit" };
      if (!designValid()) {
        return stageBlockerFromNote(currentNotes.find((candidate) => candidate.level === "warn"));
      }
    }
    return undefined;
  };
  const tutorialMaySkipStageBlocker = (): boolean => journey.tutorial.status === "in_progress"
    && (journey.step === "fit" || (journey.step === "measure" && measurementRoute !== "guided"));

  let guidancePanelControls: GuidancePanelControls | null = null;
  let materialPanelControls: ReturnType<typeof mountMaterialPanel> | null = null;
  let guidanceSummary: HTMLParagraphElement | null = null;
  const guidanceSnapshot = (status: StageReadiness, blocker?: StageBlocker): GuidanceSnapshot => {
    const semanticState = semanticEdits ? currentSemanticState() : null;
    const validity = status.checksOk;
    const validityUnknown = semanticEdits !== null && (
      semanticState?.source.status === "checking" ||
      (semanticState?.source.status === "ready" && semanticState.evaluation === null)
    );
    const validityState = validityUnknown ? "unknown" : validity ? "valid" : "invalid";
    const validityDetail = validityState === "valid"
      ? "Current digital design checks report no blocking issues."
      : validityState === "unknown"
        ? "Digital validity is not available while saved semantic edits are being checked."
        : "Current digital checks need review. Use the correction actions here or the existing Guidance & corrections section.";
    return {
      revisionLabel: `Local draft · ${recipeDisplayLabel()} · change ${designRevision}`,
      step: journey.step,
      readiness: status,
      blocker,
      // The journey bar already surfaces the active blocker with its own
      // correction action. Keep the panel's blocker card as its local action,
      // but do not repeat the identical note again in the notes list.
      notes: currentNotes.filter((note) => note.text !== blocker?.message).map((note, index) => {
        const field = note.field;
        return {
          id: `note-${index}-${field ?? "general"}`,
          note,
          ...(field ? {
            action: {
              label: guidanceReviewLabel(note, field),
              step: correctionStepForField(field),
              field,
            },
          } : {}),
        };
      }),
      fitIntent: styleReviewed ? targetStyle : null,
      validity: { state: validityState, detail: validityDetail },
    };
  };
  const focusGuidedCaptureField = (field: string): void => {
    const captureFieldId = guidedCaptureFieldId(recipe.name, field);
    [...root.querySelectorAll<HTMLInputElement>('input[data-action="capture-edit-raw"]')]
      .find((candidate) => candidate.dataset.fieldId === captureFieldId)?.focus();
  };
  const reviewGuidanceAction = (action: GuidanceAction): void => {
    if (action.field && action.step === "measure" && measurementRoute === "guided") {
      setStep("measure");
      focusGuidedCaptureField(action.field);
    } else if (action.field) {
      focusGuidanceField(action.field);
    } else {
      setStep(action.step);
    }
  };

  const tutorialTargets: Readonly<Record<TutorialStep, readonly string[]>> = {
    welcome: [],
    garment: ["#garment-toggle-host"],
    measure: ["#controls-panel"],
    style: ["#style-host", "#stretch-host", "#swatch-host", "#controls-panel"],
    check: ["#canvas-inspection", "#guidance-details", "#readiness-details", "#guidance-host", "#readiness-host"],
    export: ["#export-host", "#readiness-details", "#readiness-host"],
  };
  let renderedTutorialMarkup = "";
  let renderedTutorialWelcomeVisual = false;
  let welcomePanelController: ReturnType<typeof mountWelcomePanel> | null = null;
  const syncTutorialTargets = (): void => {
    root.querySelectorAll<HTMLElement>(".tutorial-target").forEach((target) => target.classList.remove("tutorial-target"));
    if (journey.tutorial.status !== "in_progress") return;
    tutorialTargets[journey.tutorial.step].forEach((selector) => {
      root.querySelector<HTMLElement>(selector)?.classList.add("tutorial-target");
    });
  };
  const renderTutorial = (announce = false): void => {
    const previousFocusId = tutorialHost.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).id
      : "";
    const markup = tutorialMarkup(journey.tutorial, tutorialStorageUnavailable);
    const showWelcomeVisual = uiqWelcomeEnabled && (
      journey.tutorial.status === "unseen"
      || (journey.tutorial.status === "in_progress" && journey.tutorial.step === "welcome")
    );
    if (renderedTutorialMarkup !== markup || renderedTutorialWelcomeVisual !== showWelcomeVisual) {
      welcomePanelController?.dispose();
      welcomePanelController = null;
      tutorialHost.replaceChildren();
      if (showWelcomeVisual) {
        welcomePanelController = mountWelcomePanel(tutorialHost);
        const candidateWordmark = welcomePanelController.root.querySelector<HTMLHeadingElement>(".uiq-entry__wordmark")!;
        const appWordmark = document.createElement("h2");
        appWordmark.className = candidateWordmark.className;
        appWordmark.textContent = candidateWordmark.textContent;
        candidateWordmark.replaceWith(appWordmark);
        const template = document.createElement("template");
        template.innerHTML = markup;
        welcomePanelController.root.querySelector<HTMLElement>(".uiq-entry__content")!.append(template.content);
      } else {
        tutorialHost.innerHTML = markup;
      }
      applyTutorialFoundation(
        tutorialHost,
        evaluateFeatureFlag("uiq_foundation", new Date(), options.uiqFoundationEnabled).enabled,
      );
      renderedTutorialMarkup = markup;
      renderedTutorialWelcomeVisual = showWelcomeVisual;
    }
    syncTutorialTargets();
    if (announce) {
      const status = tutorialHost.querySelector<HTMLElement>("#tutorial-announcement");
      if (status) status.textContent = tutorialAnnouncement(journey.tutorial);
      tutorialHost.querySelector<HTMLElement>("#tutorial-title")?.focus();
    } else if (previousFocusId) {
      tutorialHost.querySelector<HTMLElement>(`#${previousFocusId}`)?.focus();
    }
  };
  const persistJourney = (): boolean => {
    const savedJourney = saveJourney(journey);
    tutorialStorageUnavailable = !savedJourney;
    renderTutorial();
    return savedJourney;
  };

  const renderJourney = (): void => {
    const status = readiness();
    const parts: string[] = [];
    const tutorialActive = journey.tutorial.status === "in_progress";
    const blocker = tutorialMaySkipStageBlocker() ? undefined : stageBlocker();
    const previousFocusId = journeyHost.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).id
      : "";
    const nextLabel: Partial<Record<JourneyStep, string>> = {
      start: "Continue to Measure",
      measure: "Continue to Style",
      fit: "Continue to Check",
      refine: "Continue to Export",
    };
    parts.push(journeyBarMarkup(journey.step, status, blocker, {
      tutorialActive,
      nextLabel: journey.step === "start" && !tutorialActive
        ? `Use ${recipeDisplayLabel()} in the full editor →`
        : tutorialActive ? nextLabel[journey.step] : undefined,
      correctionLabel: tutorialActive && journey.step === "measure" && measurementRoute === "guided" && blocker?.field
        ? "Review first incomplete field"
        : tutorialActive && journey.step === "refine" && blocker
          ? "Review the first flagged item"
          : undefined,
      hideNextWhenBlocked: tutorialActive && journey.step === "refine",
      blockerAction: blocker && blocker.message === unappliedRecordedValues()?.message
        ? { id: "journey-use-recorded", label: "Use recorded values" } : undefined,
    }));
    if (measurementRoute === "guided") {
      parts.push(`<div class="g03-route-return">` +
        `<button class="journey-secondary-action" id="journey-editor" type="button">Back to standard editor</button></div>`);
    } else if (editorReturnNotice) {
      parts.push(`<div class="g03-route-return">` +
        `<p role="status">The standard editor values are now the ones used; your guided readings are kept.</p></div>`);
    }
    if (journey.step === "start" || (journey.step === "measure" && measurementRoute === "editor")) {
      parts.push(
        `<section class="g03-route-choice" aria-labelledby="g03-route-title">` +
        `<h2 id="g03-route-title">${journey.step === "start" ? `Choose how to begin with ${recipeDisplayLabel()}` : `Review ${recipeDisplayLabel()} measurements`}</h2>` +
        `<p>Use the familiar measurement editor, or review each input with source and draft-use explanations first.</p>` +
        `<button class="journey-secondary-action" id="journey-guided" type="button">Guide my measurements</button>` +
        `</section>`,
      );
    }
    if (journey.step === "measure" && measurementRoute === "guided") {
      parts.push(measurementCapturePanel());
    }
    if (celebrating) parts.push(celebrationMarkup(status.checksOk));
    const readinessHost = root.querySelector<HTMLElement>("#readiness-host")!;
    if (uiqGuidanceEnabled) {
      const snapshot = guidanceSnapshot(status, blocker);
      if (!guidanceSummary) {
        guidanceSummary = document.createElement("p");
        guidanceSummary.className = "journey-checklist-summary";
        readinessHost.append(guidanceSummary);
      }
      const checklist = journeyChecklist(status);
      const completion = checklist.filter((item) => item.done).length;
      guidanceSummary.textContent = `${completion} of ${checklist.length} to an exportable design`;
      if (guidancePanelControls) guidancePanelControls.update(snapshot);
      else {
        guidancePanelControls = mountGuidancePanel(readinessHost, {
          snapshot,
          onReview: reviewGuidanceAction,
        });
        activeGuidancePanelControls = guidancePanelControls;
      }
    } else {
      readinessHost.innerHTML = checklistMarkup(journeyChecklist(status));
    }
    journeyHost.innerHTML = parts.join("");
    if ((journey.tutorial.status === "unseen" || journey.tutorial.status === "in_progress") &&
      journey.tutorial.step === "welcome") {
      const next = root.querySelector<HTMLButtonElement>("#journey-next");
      if (next) next.hidden = true;
    }
    if (previousFocusId) {
      const replacement = journeyHost.querySelector<HTMLElement>(`#${previousFocusId}`);
      if (replacement && !replacement.hidden) replacement.focus();
      else if (tutorialActive && journey.step === "refine") {
        journeyHost.querySelector<HTMLElement>("#journey-correction")?.focus();
      }
    }
    renderTutorial();
  };
  const markOutputDirty = (designChanged = true, persistentOutputChanged = designChanged): void => {
    outputRevision++;
    if (designChanged || persistentOutputChanged) persistentOutputRevision++;
    if (designChanged) {
      designRevision++;
      ignoredGuidance.clear();
      styleReviewed = false;
      checkReviewed = false;
      if (journey.step === "output") journey = { ...journey, step: "refine" };
    }
    journey = { ...journey, exported: false };
    if (journey.tutorial.status === "in_progress" && journey.tutorial.step !== "welcome") {
      journey = { ...journey, tutorial: { ...journey.tutorial, step: tutorialStepForJourneyStep(journey.step) } };
    }
    if (customOneSizeStyle() && gradePlanState?.plan?.status === "approved"
      && (gradePlanSelectedLabel !== null || exportSizeEl.options.length > 1)
      && (designChanged || persistentOutputChanged)) syncExportSizes();
    celebrating = false;
    persistJourney();
    if (historyPresent) {
      const next = captureDraftSnapshot();
      if (!sameSnapshot(historyPresent, next)) {
        history = recordHistory(history, historyPresent, HISTORY_LIMIT);
        historyPresent = next;
      }
    }
    if (recoveryTrackingEnabled) {
      if (projectWorkflow) {
        const styleId = projectWorkflow.snapshot.activeStyle.id;
        projectPersistenceState.textContent = "Unsaved changes · saving style recovery…";
        projectPersistenceState.dataset.state = "unsaved";
        void projectWorkflow.saveRecovery(styleId, captureRecoveryFile()).then(() => {
          if (projectWorkflow.snapshot.activeStyle.id === styleId
            && projectPersistenceState.dataset.state !== "failed"
            && projectPersistenceState.dataset.state !== "stale") {
            projectPersistenceState.textContent = "Unsaved changes · style recovery saved";
            projectPersistenceState.dataset.state = "unsaved";
          }
        }).catch((error: unknown) => {
          if (projectWorkflow.snapshot.activeStyle.id !== styleId) return;
          const code = (error as { code?: unknown } | null)?.code;
          projectPersistenceState.textContent = code === "conflict"
            ? "Stale project · reload before continuing to save."
            : "Recovery save failed · the latest unsaved edits may be lost if the app closes.";
          projectPersistenceState.dataset.state = code === "conflict" ? "stale" : "failed";
        });
      } else {
        saveRecoveryToStorage(captureRecoveryFile());
      }
    }
    syncHistoryControls();
  };
  const renderGuidance = (notes: readonly Note[]): void => {
    currentNotes = notes;
    guidanceHost.innerHTML = guidanceMarkup(notes, ignoredGuidance);
    const warnings = notes.filter((note) => note.level === "warn").length;
    root.querySelector<HTMLElement>("#guidance-details summary")!.textContent = warnings
      ? `⚠ ${warnings} to review · Guidance` : "Guidance & material advice";
  };

  const updateMaterialClarity = (notes: readonly Note[]): void => {
    if (!uiqMaterialEnabled || !materialClarityHost) return;
    const snapshot = materialSnapshotFromExistingState({
      revisionLabel: `Design revision ${designRevision}`,
      stretchFabric,
      notes,
      color: fabric,
      appearance,
    });
    const reviewExistingControl = (target: "fabric" | "appearance"): void => {
      if (target === "fabric") {
        root.querySelector<HTMLButtonElement>("#stretch-host [data-material-option]")?.focus();
        return;
      }
      const appearanceToggle = root.querySelector<HTMLButtonElement>("#appearance-toggle");
      if (!appearanceOpen) appearanceToggle?.click();
      root.querySelector<HTMLInputElement>("#appearance-hex")?.focus();
    };
    if (materialPanelControls) {
      materialPanelControls.update(snapshot);
    } else {
      materialPanelControls = mountMaterialPanel(materialClarityHost, {
        snapshot,
        onReview: reviewExistingControl,
      });
      activeMaterialPanelControls = materialPanelControls;
    }
  };

  /** Keep every SVG inside a bounded, keyboard-reachable inspection viewport.
   * The SVG's aspect ratio is preserved; portrait drawings get a capped height,
   * while unusually wide drawings get an intentional horizontal inspection
   * surface instead of making the entire page microscopic. */
  const inspectionAspectRatio = (svg: SVGSVGElement): number => {
    const values = (svg.getAttribute("viewBox") ?? "0 0 100 100")
      .trim().split(/[ ,]+/).map(Number);
    return values.length === 4 && values[2] > 0 && values[3] > 0 ? values[2] / values[3] : 1;
  };
  const applyInspectionPresentation = (): void => {
    const section = root.querySelector<HTMLElement>("#canvas-inspection");
    const viewport = root.querySelector<HTMLElement>("#inspection-viewport");
    const content = root.querySelector<HTMLElement>(previewActive ? "#garment-host" : "#analysis-host");
    if (!section || !viewport || !content) return;
    const svgs = [...content.querySelectorAll<SVGSVGElement>("svg")];
    const patternKey = content.querySelector<HTMLElement>("#pattern-annotation-key");
    const title = section.querySelector<HTMLElement>("#inspection-title")?.textContent ?? "Canvas";
    svgs.forEach((svg, index) => {
      svg.classList.add("inspection-svg");
      svg.setAttribute("role", "img");
      if (!svg.getAttribute("aria-label")) {
        const label = view === "body" && svgs.length === 2
          ? `${title} ${index === 0 ? "front" : "back"}`
          : `${title} graphic`;
        svg.setAttribute("aria-label", label);
      }
    });
    if (view === "pattern" && !previewActive && patternKey && svgs.length > 0) {
      const svg = svgs[0];
      svg.setAttribute("role", "group");
      svg.setAttribute("aria-label", "Pattern pieces. Activate a piece to open its related measurements.");
      const keyButtons = [...patternKey.querySelectorAll<HTMLButtonElement>(".pattern-piece-key-select")];
      [...svg.querySelectorAll<SVGGElement>(":scope > g[transform]")].forEach((group, index) => {
        const keyButton = keyButtons[index]!;
        const pieceName = keyButton.dataset.patternPieceName!;
        group.dataset.patternPieceIndex = String(index);
        group.classList.add("pattern-block-control");
        group.setAttribute("tabindex", "0");
        group.setAttribute("role", "button");
        group.setAttribute("aria-label", `Open related measurements for ${pieceName.toUpperCase()} pattern block`);
        group.setAttribute("aria-pressed", String(keyButton.getAttribute("aria-pressed") === "true"));
      });
    }
    const viewportWidth = Math.max(260, viewport.clientWidth - 16 || 560);
    const zoomOutput = root.querySelector<HTMLOutputElement>("#inspection-zoom");
    if (svgs.length === 0) {
      content.style.width = "100%";
      content.style.display = "block";
      if (zoomOutput) zoomOutput.textContent = "";
      return;
    }
    const maxHeight = Math.max(1, (viewport.clientHeight || 536) - 16);
    if (svgs.length > 1) {
      content.style.display = "block";
      content.style.width = `${Math.max(100, Math.round(inspectionZoom * 100))}%`;
      const columnWidth = (viewportWidth - 8 * (svgs.length - 1)) / svgs.length;
      svgs.forEach((svg) => {
        const ratio = inspectionAspectRatio(svg);
        const height = Math.min(Math.max(1, maxHeight - 28), columnWidth / ratio) * inspectionZoom;
        svg.style.width = `${Math.round(height * ratio)}px`;
        svg.style.height = `${Math.round(height)}px`;
        svg.style.maxWidth = "none";
        svg.style.marginInline = "auto";
      });
      if (zoomOutput) zoomOutput.textContent = `${Math.round(inspectionZoom * 100)}%`;
      return;
    }
    const svg = svgs[0];
    const ratio = inspectionAspectRatio(svg);
    const readingKey = patternKey ?? content.querySelector<HTMLElement>(".flat-reading");
    if (readingKey) {
      const flatKey = readingKey.classList.contains("flat-reading");
      const compact = viewportWidth < (flatKey ? 520 : 700);
      const gap = 12;
      const keyWidth = compact ? 0 : Math.min(350, Math.max(270, Math.round(viewportWidth * 0.38)));
      const graphicColumnWidth = compact ? viewportWidth : Math.max(180, viewportWidth - keyWidth - gap);
      content.style.display = "grid";
      content.style.width = `${viewportWidth}px`;
      content.style.gridTemplateColumns = compact ? "minmax(0, 1fr)" : `${graphicColumnWidth}px ${keyWidth}px`;
      const header = content.querySelector<HTMLElement>(".technical-flat-header");
      if (header) header.style.maxWidth = `${viewportWidth}px`;
      const headerHeight = header?.getBoundingClientRect().height ?? 0;
      const graphicHeight = Math.max(1, maxHeight - (headerHeight > 0 ? headerHeight + gap : 0));
      let height = Math.min(graphicHeight, graphicColumnWidth / ratio);
      let width = height * ratio;
      width *= inspectionZoom;
      height *= inspectionZoom;
      svg.style.width = `${Math.round(width)}px`;
      svg.style.height = `${Math.round(height)}px`;
      svg.style.maxWidth = "none";
      svg.style.display = "block";
      svg.style.justifySelf = "center";
      content.style.display = "grid";
      content.style.alignItems = "start";
      content.style.gap = `${gap}px`;
      content.style.gridTemplateColumns = compact
        ? "minmax(0, 1fr)"
        : `${Math.max(Math.ceil(graphicColumnWidth), Math.ceil(width))}px ${keyWidth}px`;
      content.style.gridTemplateRows = flatKey
        ? compact ? "auto auto auto" : "auto minmax(0, 1fr)"
        : compact ? "auto auto" : "minmax(0, 1fr)";
      content.style.width = `${Math.max(viewportWidth, Math.ceil(width) + keyWidth + gap)}px`;
      readingKey.style.width = compact ? "100%" : `${keyWidth}px`;
      readingKey.style.maxHeight = compact ? "none" : `${Math.max(flatKey ? 44 : 200, graphicHeight)}px`;
      readingKey.style.overflowY = compact ? "visible" : "auto";
      if (zoomOutput) zoomOutput.textContent = `${Math.round(inspectionZoom * 100)}%`;
      return;
    }
    let height = Math.min(maxHeight, viewportWidth / ratio);
    let width = height * ratio;
    width *= inspectionZoom;
    height *= inspectionZoom;
    svg.style.width = `${Math.round(width)}px`;
    svg.style.height = `${Math.round(height)}px`;
    svg.style.maxWidth = "none";
    svg.style.display = "block";
    content.style.display = "flex";
    content.style.flexDirection = "column";
    content.style.alignItems = "center";
    content.style.width = `${Math.max(viewportWidth, Math.ceil(width))}px`;
    if (zoomOutput) zoomOutput.textContent = `${Math.round(inspectionZoom * 100)}%`;
  };

  /** Put actionable warnings beside the rendered seam or dimension they name.
   * The note is a screen overlay only: it never enters an SVG or an export. */
  const renderSpatialGuidance = (): void => {
    const host = root.querySelector<HTMLElement>("#spatial-guidance-host");
    if (!host) return;
    const section = root.querySelector<HTMLElement>("#canvas-inspection");
    const viewport = root.querySelector<HTMLElement>("#inspection-viewport");
    const targetHost = root.querySelector<HTMLElement>(previewActive ? "#garment-host" : "#analysis-host");
    const requiredSection = section!;
    const requiredViewport = viewport!;
    host.replaceChildren();
    requiredSection.querySelector(".spatial-guidance-more")?.remove();
    if (!targetHost) return;
    const candidates = [...new Map(currentNotes
      .filter((note) => note.level === "warn" && note.field !== undefined && !ignoredGuidance.has(note.field))
      .map((note) => [note.field!, note])).values()];
    if (candidates.length === 0) return;
    const sectionRect = requiredSection.getBoundingClientRect();
    const viewportRect = requiredViewport.getBoundingClientRect();
    const targetElements = [...targetHost.querySelectorAll<SVGElement>("[data-dim], [data-edge]")];
    const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
    const targeted = candidates.map((note) => {
      const target = targetElements.find((element) => {
        const owns = element.dataset.dim ?? element.dataset.edge;
        if (owns !== note.field) return false;
        const rect = element.getBoundingClientRect();
        return (rect.width > 0 || rect.height > 0) && rect.right >= viewportRect.left &&
          rect.left <= viewportRect.right && rect.bottom >= viewportRect.top && rect.top <= viewportRect.bottom;
      });
      return target ? { note, target } : null;
    }).filter((entry): entry is { note: Note; target: SVGElement } => entry !== null);
    const visible = targeted.slice(0, 4);
    const placed: { left: number; top: number; width: number; height: number }[] = [];
    const connections: { note: HTMLElement; target: SVGElement }[] = [];
    visible.forEach(({ note, target }) => {
      const targetRect = target.getBoundingClientRect();
      const targetX = targetRect.left + targetRect.width / 2;
      const targetY = targetRect.top + targetRect.height / 2;
      const noteElement = document.createElement("article");
      noteElement.className = "spatial-guidance-note";
      noteElement.dataset.guidanceField = note.field!;
      noteElement.setAttribute("role", "note");
      const copy = document.createElement("span");
      copy.className = "spatial-guidance-copy";
      copy.textContent = note.text;
      const ignore = document.createElement("button");
      ignore.type = "button";
      ignore.dataset.ignoreGuidance = note.field!;
      ignore.textContent = "Ignore for this draft";
      ignore.setAttribute("aria-label", `Ignore ${note.field} guidance for this draft`);
      noteElement.append(copy, ignore);
      const widthLimit = viewportRect.width > 0 ? Math.max(160, Math.min(230, viewportRect.width - 20)) : 230;
      noteElement.style.width = `${widthLimit}px`;
      host.append(noteElement);
      const width = noteElement.getBoundingClientRect().width || widthLimit;
      const height = noteElement.getBoundingClientRect().height || 92;
      const minLeft = viewportRect.left - sectionRect.left + 10;
      const maxLeft = Math.max(minLeft, viewportRect.right - sectionRect.left - width - 10);
      const minTop = viewportRect.top - sectionRect.top + 10;
      const maxTop = Math.max(minTop, viewportRect.bottom - sectionRect.top - height - 10);
      const centerLeft = clamp(targetX - sectionRect.left - width / 2, minLeft, maxLeft);
      const options = [
        { left: minLeft, top: minTop }, { left: maxLeft, top: minTop },
        { left: minLeft, top: maxTop }, { left: maxLeft, top: maxTop },
        { left: centerLeft, top: minTop }, { left: centerLeft, top: maxTop },
      ];
      const overlapArea = (a: { left: number; top: number; width: number; height: number }, b: { left: number; top: number; width: number; height: number }): number =>
        Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
        Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
      const targetBox = {
        left: targetRect.left - sectionRect.left - 8, top: targetRect.top - sectionRect.top - 8,
        width: targetRect.width + 16, height: targetRect.height + 16,
      };
      const clearOptions = options.filter((option) => {
        const candidate = { ...option, width, height };
        return option.left + width <= viewportRect.right - sectionRect.left - 10
          && option.top + height <= viewportRect.bottom - sectionRect.top - 10
          && overlapArea(candidate, targetBox) === 0
          && placed.every((existing) => overlapArea(candidate, existing) === 0);
      });
      if (clearOptions.length === 0) {
        noteElement.remove();
        return;
      }
      const choice = clearOptions.reduce((best, option) => {
        const distance = Math.hypot(targetX - sectionRect.left - option.left - width / 2,
          targetY - sectionRect.top - option.top - height / 2);
        return distance < best.score ? { option, score: distance } : best;
      }, { option: clearOptions[0], score: Number.POSITIVE_INFINITY }).option;
      const left = choice.left;
      const top = choice.top;
      noteElement.style.left = `${left}px`;
      noteElement.style.top = `${top}px`;
      placed.push({ left, top, width, height });
      connections.push({ note: noteElement, target });
    });
    connections.forEach(({ note, target }) => {
      const targetRect = target.getBoundingClientRect();
      const targetX = targetRect.left + targetRect.width / 2;
      const targetY = targetRect.top + targetRect.height / 2;
      const noteRect = note.getBoundingClientRect();
      const startX = clamp(targetX, noteRect.left, noteRect.right);
      const startY = clamp(targetY, noteRect.top, noteRect.bottom);
      const dx = targetX - startX;
      const dy = targetY - startY;
      const distance = Math.hypot(dx, dy);
      // Placement rejects the target's eight-pixel margin, so every connector
      // already spans at least eight pixels to its target centre.
      const connector = document.createElement("span");
      connector.className = "spatial-guidance-connector";
      connector.setAttribute("aria-hidden", "true");
      connector.style.left = `${startX - sectionRect.left}px`;
      connector.style.top = `${startY - sectionRect.top}px`;
      connector.style.width = `${distance}px`;
      connector.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
      host.append(connector);
    });
    if (candidates.length > connections.length) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "spatial-guidance-more";
      more.textContent = `+${candidates.length - connections.length} more in Guidance`;
      more.addEventListener("click", () => {
        narrowWorkspace?.showControls();
        const details = root.querySelector<HTMLDetailsElement>("#guidance-details")!;
        details.hidden = false;
        guidanceHost.style.display = "";
        details.open = true;
        details.querySelector<HTMLElement>("summary")!.focus();
      });
      requiredSection.append(more);
    }
  };

  /** Keep each boundary rail truthful after typing, a +/- action, a garment
   * switch, or a redraw. The input stays the source of truth; the rail is a
   * visual/accessibility projection of its declared range. */
  const syncRangeIndicators = (): void => {
    root.querySelectorAll<HTMLElement>("[data-range-control]").forEach((control) => {
      const input = control.querySelector<HTMLInputElement>("input");
      const rail = control.querySelector<HTMLElement>("[data-range-rail]");
      if (!input || !rail) return;
      const baseMin = control.dataset.baseRangeMin ?? control.dataset.rangeMin;
      const baseMax = control.dataset.baseRangeMax ?? control.dataset.rangeMax;
      if (control.dataset.baseRangeMin === undefined && baseMin !== undefined) control.dataset.baseRangeMin = baseMin;
      if (control.dataset.baseRangeMax === undefined && baseMax !== undefined) control.dataset.baseRangeMax = baseMax;
      const fieldId = input.dataset.field ?? input.dataset.option;
      const entry = activeStarterEntry();
      const candidateControl = entry?.supportedControls.find((item) => item.fieldId === fieldId);
      const minValue = candidateControl?.min ?? (baseMin === undefined ? undefined : Number(baseMin));
      const maxValue = candidateControl?.max ?? (baseMax === undefined ? undefined : Number(baseMax));
      const min = minValue;
      const max = maxValue;
      control.querySelector<HTMLElement>('[data-range-endpoint="min"]')!.textContent =
        min === undefined ? "−∞" : String(min);
      control.querySelector<HTMLElement>('[data-range-endpoint="max"]')!.textContent =
        max === undefined ? "+∞" : String(max);
      input.dataset.baseMin ??= input.min;
      input.dataset.baseMax ??= input.max;
      input.dataset.baseStep ??= input.step;
      if (candidateControl) {
        control.dataset.rangeMin = String(candidateControl.min);
        control.dataset.rangeMax = String(candidateControl.max);
        input.dataset.rangeMin = String(candidateControl.min);
        input.dataset.rangeMax = String(candidateControl.max);
        input.min = String(candidateControl.min);
        input.max = String(candidateControl.max);
        input.setAttribute("aria-valuemin", String(candidateControl.min));
        input.setAttribute("aria-valuemax", String(candidateControl.max));
        input.step = String(candidateControl.step);
      } else {
        if (baseMin === undefined) delete control.dataset.rangeMin;
        else control.dataset.rangeMin = baseMin;
        if (baseMax === undefined) delete control.dataset.rangeMax;
        else control.dataset.rangeMax = baseMax;
        input.min = input.dataset.baseMin!;
        input.max = input.dataset.baseMax!;
        if (input.min === "") input.removeAttribute("aria-valuemin");
        else input.setAttribute("aria-valuemin", input.min);
        if (input.max === "") input.removeAttribute("aria-valuemax");
        else input.setAttribute("aria-valuemax", input.max);
        if (baseMin === undefined) delete input.dataset.rangeMin;
        else input.dataset.rangeMin = baseMin;
        if (baseMax === undefined) delete input.dataset.rangeMax;
        else input.dataset.rangeMax = baseMax;
        input.step = input.dataset.baseStep!;
      }
      const state = numericRangeState(input.value, min, max);
      const position = numericRangePosition(input.value, min, max);
      const raw = input.value.trim();
      const value = raw === "" ? NaN : Number(raw);
      const unit = control.dataset.rangeUnit ? ` ${control.dataset.rangeUnit}` : "";
      const markerColor = state === "valid" ? UI_INLINE.ok
        : state === "empty" ? UI_INLINE.label : UI_INLINE.lineActive;
      const marker = control.querySelector<HTMLElement>("[data-range-marker]");
      const fill = control.querySelector<HTMLElement>("[data-range-fill]");
      if (marker) {
        marker.style.display = position === null ? "none" : "block";
        marker.style.background = markerColor;
        if (position !== null) marker.style.left = `${Math.max(0, Math.min(100, position))}%`;
      }
      if (fill) {
        fill.style.width = position === null ? "0%" : `${Math.max(0, Math.min(100, position))}%`;
        fill.style.background = markerColor;
      }
      control.dataset.rangeState = state;
      rail.dataset.rangeState = state;
      const allowed = min === undefined || max === undefined
        ? "Open range"
        : `Allowed range ${min}–${max}${unit}`;
      const current = !Number.isFinite(value)
        ? "current value unavailable"
        : `current value ${value}${unit}${state === "under" ? " (below minimum)" : state === "over" ? " (above maximum)" : ""}`;
      rail.setAttribute("aria-label", `${allowed}; ${current}`);
      if (Number.isFinite(value)) input.setAttribute("aria-valuenow", String(value));
      else input.removeAttribute("aria-valuenow");
      control.querySelectorAll<HTMLButtonElement>("button[data-step-direction]").forEach((button) => {
        const direction = button.dataset.stepDirection;
        button.disabled = state === "valid" && ((direction === "-1" && min !== undefined && value <= min) ||
          (direction === "1" && max !== undefined && value >= max));
      });
    });
  };

  const draw = (): void => {
    closeGradeRefresh();
    syncProductionPackCapture();
    const flatAvailable = G04_TECHNICAL_FLAT_MAPPINGS[recipe.name] !== undefined;
    const flatButton = root.querySelector<HTMLButtonElement>("#view-flat")!;
    const flatAvailability = root.querySelector<HTMLElement>("#flat-view-availability")!;
    flatButton.disabled = !flatAvailable;
    flatButton.textContent = flatAvailable ? "Technical flat" : "Technical flat · unavailable";
    flatButton.style.cursor = flatAvailable ? "pointer" : "not-allowed";
    flatButton.title = flatAvailable ? "" : `Technical flat is not available for ${recipeDisplayLabel()}. Use Pattern or Body.`;
    flatAvailability.hidden = flatAvailable;
    flatAvailability.textContent = flatButton.title;
    if (view === "flat" && !flatAvailable) { setView("pattern"); return; }
    const starter = starterOrigin ? starterEntryById(starterOrigin.entryId) : null;
    const activeStarter = activeStarterEntry();
    const starterStatus = root.querySelector<HTMLElement>("#starter-origin-status")!;
    starterStatus.hidden = starter === null;
    starterStatus.textContent = !starter ? "" : activeStarter
      ? "Starting design: " + starter.label + ". B1 technical review " + starter.gates.b1 + "; physical validation not performed."
      : "Modified from " + starter.label + " for " + targetStyle
        + ". Starter-specific limits are inactive; current style validation applies. Original B1 status: " + starter.gates.b1
        + "; physical validation has not been performed.";
    root.querySelectorAll<HTMLButtonElement>("[data-starter-entry-id]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.starterEntryId === activeStarter?.entryId));
      button.disabled = customOneSizeStyle();
    });
    const constructionSelect = root.querySelector<HTMLSelectElement>("#tee-construction");
    const constructionControls = root.querySelector<HTMLElement>("#tee-construction-controls");
    if (constructionSelect) constructionSelect.value = teeConstruction;
    if (constructionControls) constructionControls.hidden = recipe.name !== "tee";
    const selectedSizeVBandControlsVisible = hasSelectedSizeVBandControls(recipe, recipeOptions());
    teeSelectedTechPackExport.hidden = !selectedSizeVBandControlsVisible;
    teeNeckbandExportScope.hidden = !selectedSizeVBandControlsVisible;
    const currentTeeOptions = recipeOptions();
    const teeVNeckActive = hasActiveVBand(recipe, currentTeeOptions);
    const fittedScoopActive = hasActiveFittedScoopNeckband(recipe, currentTeeOptions);
    const neckbandOutputActive = teeVNeckActive || fittedScoopActive;
    const teeNecklineConflict = neckbandOutputActive && hasConflictingTeeNecklineOptions(currentTeeOptions);
    const neckbandHeading = teeNeckbandExportScope.querySelector<HTMLElement>(".export-scope-heading strong");
    if (neckbandHeading) neckbandHeading.textContent = fittedScoopActive
      ? "Fitted Scoop neckband" : recipe.name === "fitted" ? "Fitted Tee V-band" : "Tee neckband";
    const neckbandExportButton = root.querySelector<HTMLButtonElement>("#export-tee-neckband");
    if (neckbandExportButton && fittedScoopActive) neckbandExportButton.textContent = "Fitted Scoop neckband SVG";
    else if (neckbandExportButton && recipe.name === "fitted") neckbandExportButton.textContent = "Fitted V-band SVG";
    else if (neckbandExportButton) neckbandExportButton.textContent = "Neckband SVG";
    teeVBandOutputError = neckbandOutputActive && !teeNecklineConflict ? currentTeeVBandOutputError() : "";
    teeNeckbandControls.disabled = teeNecklineConflict;
    teeNeckbandVLimitation.hidden = !neckbandOutputActive;
    teeNeckbandHelp.textContent = fittedScoopActive
      ? "Fitted Scoop neckband length and width are product-software drafting choices. The selected-size rectangle does not validate fabric recovery, physical fit, comfort, or wear."
      : teeVNeckActive
        ? (recipe.name === "fitted" ? "Fitted Tee" : "Tee") + " V-band length and width are product-software drafting choices. They do not recommend fabric or predict material recovery, physical fit, comfort, or wear."
        : "These provisional drafting settings affect the neckband SVG only. They do not validate fabric recovery or physical fit.";
    teeNeckbandDescription.textContent = fittedScoopActive
      ? "Selected-size rectangle calculated from the active Fitted Scoop neckline. Check the 10 cm scale line; no graded-size band template is supplied."
      : teeVNeckActive
        ? (recipe.name === "fitted" ? "Fitted Tee" : "Tee") + " band strip with V-forming center-front join and CF, shoulder, and CB registrations. Selected-size digital output; check the 10 cm calibration mark."
        : "Cuttable rectangle calculated from the selected Tee neckline. Adjust the provisional ratio and width; verify the 10 cm scale line.";
    if (neckbandOutputActive) {
      teeNeckbandVLimitation.textContent = teeNecklineConflict
        ? "Both V and Scoop options are active. Reset one before generating neckband output; the preview uses crew while the conflict remains."
        : fittedScoopActive
          ? teeVBandOutputError || "Selected-size Fitted Scoop neckband output is available; no graded-size template is supplied. Physical fit and material behavior are unvalidated."
          : teeVBandOutputError || "V-specific provisional band output is available. This selected-size digital draft does not validate physical fit or material behavior.";
    }
    try {
      drawCurrentView();
    } catch (error) {
      const alert = document.createElement("p");
      alert.setAttribute("role", "alert");
      alert.dataset.renderFailed = "";
      alert.textContent = error instanceof Error
        ? `The current design could not be rendered: ${error.message}`
        : "The current design could not be rendered because a recipe source check failed.";
      canvasHost.replaceChildren(alert);
      root.querySelectorAll<HTMLButtonElement>("#export-host button").forEach((button) => {
        button.disabled = true;
        button.title = "Exports are paused because the current design could not be rendered.";
      });
    }
    measurementRail?.refresh();
    applyInspectionPresentation();
    syncPatternMeasurementNavigation();
    renderSpatialGuidance();
    syncPreviewToggle();
    const previewTitle = root.querySelector<HTMLElement>("#inspection-title");
    if (previewActive && previewTitle) {
      previewTitle.textContent = previewLabel();
      root.querySelector<HTMLElement>("#inspection-viewport")!.setAttribute("aria-label", `Scrollable ${previewLabel()}`);
      root.querySelector<HTMLElement>("#inspection-toolbar")!.setAttribute("aria-label", `${previewLabel()} controls`);
    }
  };

  const drawCurrentView = (): void => {
    applyDisclosure();
    const widthProblem = fabricWidthError();
    root.querySelector<HTMLElement>("#error-fabric-width")!.textContent = widthProblem ?? "";
    const widthControl = root.querySelector<HTMLInputElement>("#fabric-width")!;
    widthControl.setAttribute("aria-invalid", String(widthProblem !== null));
    widthControl.setCustomValidity(widthProblem ?? "");
    syncOptionalOptionControls();
    const errors = inputErrors();
    const jeansAssessment = errors.size === 0 ? currentJeansUiAssessment() : null;
    const jeansDraftReview = jeansAssessment?.draft ?? null;
    const jeansRunReview = jeansAssessment?.sizeRun ?? null;
    const jeansRepresentationBlock = jeansDraftReview?.ready === true && jeansRunReview?.ready === true
      ? jeansDraftReview.block
      : null;
    const valid = designValid();
    const semanticState = errors.size === 0 && (recipe.name !== "jeans"
      || (jeansDraftReview?.ready === true && jeansRunReview?.ready === true))
      && (semanticEdits !== null || view === "edit")
      ? currentSemanticState()
      : null;
    root.querySelectorAll<HTMLElement>("[data-finished]").forEach((total) => {
      const field = total.dataset.finished as keyof Measurements;
      const ease = field === "chest" ? recipeOptions().chestEase ?? measurements.ease : measurements.ease;
      const value = measurements[field] + ease;
      total.textContent = Number.isFinite(value) ? `${value} cm` : "Enter complete measurements";
    });
    root.querySelectorAll<HTMLInputElement>("[data-field], [data-option]").forEach((input) => {
      const key = input.dataset.field ?? `option-${input.dataset.option}`;
      const error = errors.get(key);
      input.setAttribute("aria-invalid", String(!!error));
      input.setCustomValidity(error ?? "");
      root.querySelector<HTMLElement>(`#error-${key}`)!.textContent = error ?? "";
    });
    syncRangeIndicators();
    const markerControl = root.querySelector<HTMLButtonElement>("#nest-marker");
    if (markerControl) {
      markerControl.disabled = markerSelectionBlocked();
      markerControl.title = markerAvailabilityTitle();
    }
    let oversizedA0Names: string[] = [];
    let a0CanOverflow = false;
    if (canExport()) {
      oversizedA0Names = a0OversizedPieceNames(exportPieces(), exportAllowances());
      a0CanOverflow = recipeA0OverflowEnabled(recipe, recipeOptions());
    }
    const a0Status = a0ExportStatus(oversizedA0Names, a0CanOverflow);
    a0Description.textContent = a0Status.description;
    root.querySelectorAll<HTMLButtonElement>('#export-host button[id^="export-"]').forEach((button) => {
      const needsArtwork = button.id === "export-surface-sheet" && surfacePlacementsNow().length === 0;
      const packageSizeUnsupported = customOneSizeStyle()
        && (button.id === "export-cad-dxf" || button.id === "export-dxf-source-package");
      const allowed = !packageSizeUnsupported && (button.id === "export-techpack" || button.id === "export-projector"
        ? canExportRun()
        : button.id === "export-surface-sheet"
          ? styleReviewed && checkReviewed && baseDesignValid() && guidedCaptureBlocker() === null
          : canExport());
      const fittedScoopActive = hasActiveFittedScoopNeckband(recipe, recipeOptions());
      const necklineOutputActive = hasActiveVBand() || fittedScoopActive;
      const neckbandOutputUnavailable = button.id === "export-tee-neckband" && hasSelectedSizeVBandControls()
        && (hasConflictingTeeNecklineOptions(recipeOptions())
          || (necklineOutputActive && teeVBandOutputError !== ""));
      const neckbandTechPackUnavailable = button.id === "export-tee-selected-techpack" && hasSelectedSizeVBandControls()
        && (hasConflictingTeeNecklineOptions(recipeOptions())
          || (necklineOutputActive && teeVBandOutputError !== ""));
      button.disabled = !allowed || needsArtwork || neckbandOutputUnavailable || neckbandTechPackUnavailable
        || (button.id === "export-a0" && a0Status.disabled);
      button.title = button.id === "export-a0" && a0Status.title !== null
        ? a0Status.title
        : !allowed
        ? packageSizeUnsupported
          ? "CAD exchange packages currently support registered recipe sizes, not custom one-size styles."
          : customOneSizeStyle() && (button.id === "export-techpack" || button.id === "export-projector")
        ? !gradePlanOutputBaseIsSaved() && gradePlanState?.plan ? gradePlanOutputSaveMessage
          : gradePlanApproved()
            ? currentGradePlanRun().issues[0] ?? "Review Style and the current digital checks before exporting."
            : "Whole-run output is unavailable until you review and approve a grade plan."
        // An unsaved output base clears any graded-size selection in
        // syncExportSizes() before the buttons are redrawn.
        : customOneSizeStyle() && gradePlanSelectedLabel !== null && selectedGradePlanSize()?.ready !== true
            ? selectedGradePlanSize()?.issues[0] ?? "The selected grade-plan size is no longer available. Refresh the plan or choose another size."
          : "Review Style and the current digital checks before exporting."
        : needsArtwork ? "Add artwork on the Style panel first." : "";
      if (button.id === "export-tee-neckband" && hasSelectedSizeVBandControls()
        && (hasActiveVBand() || fittedScoopActive)) {
        button.title = hasConflictingTeeNecklineOptions(recipeOptions())
          ? "Unavailable while V and Scoop options conflict. Reset one option; the preview uses crew while the conflict remains."
          : teeVBandOutputError || (fittedScoopActive
            ? "Export the selected-size Fitted Scoop rectangle; no graded-size band template is supplied."
            : "Export the selected-size V-band strip with its center-front join and registration marks.");
      }
      if (button.id === "export-tee-selected-techpack" && hasSelectedSizeVBandControls()
        && (hasConflictingTeeNecklineOptions(recipeOptions())
          || ((isTeeVNeckActive(recipeOptions()) || fittedScoopActive) && teeVBandOutputError !== ""))) {
        button.title = hasConflictingTeeNecklineOptions(recipeOptions())
          ? "Reset either V or Scoop before exporting the selected-size neckline Tech Pack."
          : teeVBandOutputError;
      }
    });
    if (errors.size > 0) {
      const pausedMessage = view === "edit"
        ? "Draft paused — correct the flagged inputs before the Edit preview or its geometry checks can be evaluated. Pattern output and exports are paused."
        : "Draft paused — correct the flagged inputs to render your current design.";
      canvasHost.innerHTML = inspectionMarkup(`<p role="status">${pausedMessage}</p>`, previewActive ? "assembled" : view);
      if (uiqInspectionToolbarEnabled) {
        applyInspectionToolbarCandidate(canvasHost);
        canvasHost.querySelector<HTMLElement>("#inspection-toolbar")!.classList.add("uiq-inspection-toolbar--opaque");
      }
      renderGuidance([...errors.entries()].map(([field, text]) => ({ level: "warn", field, text })));
      const visibleStyles = stylesForCurrentStarter();
      styleHost.innerHTML = styleMarkup(targetStyle, matchStyle(styleMatchMeasurements(), targetStyle, visibleStyles, recipeOptions()), styleNames(visibleStyles), false) + gradePlanPanel() + renderSurface();
      syncSurfaceValidity();
      syncSurfaceAssetPreviews();
      renderJourney();
      return;
    }
    if (recipe.name === "jeans" && (!jeansDraftReview?.ready || !jeansRunReview?.ready)) {
      const unavailableMarkup = previewActive
        ? '<p role="status" data-jeans-assembled-paused>Assembled Jeans view is paused until the selected measurements and options produce a safe draft across XS–XL. Review the Jeans guidance before continuing.</p>'
        : view === "body"
          ? '<p role="status" data-jeans-body-paused>Jeans Body view is paused until the selected measurements and options produce a safe draft across XS–XL. Review the Jeans guidance before continuing.</p>'
          : '<p role="status" data-jeans-output-paused>Jeans pattern output is paused until the flagged measurements and options produce a safe draft across XS–XL.</p>';
      canvasHost.innerHTML = inspectionMarkup(unavailableMarkup, previewActive ? "assembled" : view);
      const notes = [...jeansDraftReview!.notes, ...jeansRunReview!.notes];
      const materialNote = materialCompatibilityNote();
      renderGuidance(materialNote ? [...notes, materialNote] : notes);
      updateMaterialClarity(materialNote ? [...notes, materialNote] : notes);
      const visibleStyles = stylesForCurrentStarter();
      styleHost.innerHTML = styleMarkup(targetStyle, matchStyle(styleMatchMeasurements(), targetStyle, visibleStyles), styleNames(visibleStyles), false) + gradePlanPanel() + renderSurface();
      syncSurfaceValidity();
      syncSurfaceAssetPreviews();
      renderJourney();
      return;
    }
    // Presentation follows the recipe's declared body region. Legacy/custom
    // recipes without it retain the historical field-based fallback.
    const isTop = (recipe.region ?? (recipe.fields.includes("chest") ? "upper" : "lower")) === "upper";
    const isTrouser = recipe.name === "trouser";
    const isShorts = recipe.name === "shorts";
    const isJogger = recipe.name === "jogger";
    const isHoodie = recipe.name === "hoodie";
    // A sleeveless top (the tank) still carries a `sleeveLength` value on
    // `measurements` (fields not shown in a garment's UI don't disappear from
    // the object) — without this check both figures would draw it with a
    // short sleeve regardless (Slice 60).
    const hasSleeve = recipe.fields.includes("sleeveLength");
    const activeStarter = activeStarterEntry();
    const starterEase = activeStarter
      ? activeStarter.configuration.options.chestEase ?? activeStarter.configuration.measurements.ease
      : null;
    const starterMaterialNote = activeStarter
      ? activeStarter.intent.bodyMaterial.startsWith("No body-material compatibility claim.")
        ? activeStarter.intent.bodyMaterial
        : `The generic material selector and stretch heuristic do not validate this starter's declared material intent: ${activeStarter.intent.bodyMaterial}`
      : null;
    const fabricNote: Note = {
      level: "info",
      field: "ease",
      text: activeStarter && starterMaterialNote && starterEase !== null
        ? `${starterMaterialNote} ${starterEase} cm ease remains a product choice, not a fabric-derived recommendation.`
        : recipe.name === "jeans"
          ? "Jeans geometry does not respond to the selected fabric. Cotton woven is an unqualified woven, 0% stretch product seed; no fiber, weight, stretch/recovery, shrinkage, or physical fit has been validated."
        : recipe.name === "crewneck"
          ? "The stable-knit selector is a 10% width seed, not a measured material. It does not set sweatshirt ease or band length; stretch/recovery and physical fit have not been validated."
          : isHoodie
            ? "Hoodie geometry is independent of the selected material. Its stable-knit default is a 10% width seed, not a measured material; stretch/recovery and physical fit have not been validated."
          : isJogger
            ? "Jogger is a knit-only P0. Cotton jersey is a digital product default; the material selector does not model stretch/recovery or change the draft. Physical fit and material performance have not been validated."
            : fabricEaseNote(stretchFabric, isTop ? measurements.chest : measurements.hip),
    };
    const checkRecipe = semanticEdits && semanticState?.evaluation?.canExportSize(0)
      ? recipeForCurrentOutputs()
      : recipe;
    const sourceCannotDraft = semanticState?.source.status === "failed" && !semanticState.source.baseBlock;
    // The Jeans readiness gate above returns before this report is read.
    const checkRecipeReport = sourceCannotDraft ? null : checkRecipe === recipe && recipe.name === "jeans"
      ? jeansAssessment!.report!
      : garmentReportForCurrentStyle(checkRecipe);
    const failedChecks: Note[] = sourceCannotDraft || checkRecipeReport === null ? [] : checkRecipeReport.checks
      .filter((check) => !check.ok).map((check) => ({ field: CHECK_FIELDS[check.name], level: "warn", text: `${check.name}: ${check.detail}` }));
    const materialNote = materialCompatibilityNote();
    // Piece frames for surface bounds/coverage checks, at base size. Built
    // only when artwork exists, so empty styles cost nothing extra here.
    const surfaceBaseBlock = semanticSizeBlock(0);
    const surfaceFrames = surfacePlacementsNow().length === 0 || !semanticSizeReady(0) || surfaceBaseBlock === null
      ? null
      : pieceFrames(surfaceBaseBlock, currentAllowances());
    const editIssues = semanticOutputIssues();
    const savedTeeOptions = garmentOptions.tee ?? {};
    const inactiveNecklineOptions = Object.fromEntries(
      [TEE_V_NECK_DROP_OPTION_ID, TEE_SCOOP_NECK_DROP_OPTION_ID].flatMap((optionId) =>
        Object.prototype.hasOwnProperty.call(savedTeeOptions, optionId)
          ? [[optionId, savedTeeOptions[optionId]!]]
          : []),
    );
    const constructionGuidanceOptions = recipe.name === "tee" && teeConstruction === "raglan"
      ? { ...recipeOptions(), ...inactiveNecklineOptions }
      : recipeOptions();
    const guidanceNotes: Note[] = [
      ...(sourceCannotDraft ? [] : [
        ...(jeansAssessment?.guidance ?? guideCurrentRecipe(measurements, constructionGuidanceOptions).filter((note) =>
          recipe.name !== "fitted" || customOneSizeStyle()
            || note.field !== "option-bustApexVertical")),
        ...fittedRunClearanceNotes(),
        ...k04RunProblems(),
      ]),
      ...failedChecks,
      ...(semanticEdits && semanticState?.source.status === "checking"
        ? [{ level: "info" as const, field: "semantic-edit", text: "Verifying the saved edit against the current source. Dependent outputs are paused." }]
        : []),
      ...editIssues.map((issue) => ({ level: "warn" as const, field: "semantic-edit", text: issue.message })),
      fabricNote,
      ...(materialNote ? [materialNote] : []),
      // Surface artwork warnings ride the same panel: same warn-only contract,
      // same dismissal, same Review-to-control path. They never gate exports.
      ...surfaceGuidance(surfaceBook, surfaceKey(recipe.name, targetStyle), targetStyle,
        surfaceFrames ?? undefined),
      // Nesting-intelligence warnings are planning advice with the same
      // contract. They never pause the draft or gate exports.
      ...[...nestIntelErrors()].map(([field, text]) => ({ field, level: "warn" as const, text })),
    ];
    fabricWidthHost.style.display = view === "fabric" && !previewActive ? "flex" : "none";
    root.querySelector<HTMLElement>("#nest-intel-host")!.style.display =
      view === "fabric" && !previewActive ? "flex" : "none";
    bodyCroquisHost.style.display = view === "body" && !previewActive ? "flex" : "none";
    let canvasContent: string;
    if (view === "nest" && k04RunProblem()) {
      canvasContent = `<p role="alert" data-box-pleat-output-paused>${escapeUiText(k04RunProblem()!.text)}</p>`;
    } else if (view === "nest" && customOneSizeStyle()) {
      const run = currentGradePlanRun();
      canvasContent = run.wholeRunReady
        ? renderNest(run.sizes.map((size) => ({
          label: size.label, step: size.position, measurements: size.measurements!, block: size.block!,
        })))
        : `<p role="status">${escapeUiText(run.issues[0]!)}</p>`;
    } else if (view === "nest") {
      canvasContent = semanticRunReady()
        ? renderNest(gradeRecipeRun(recipeForCurrentOutputs(), measurements, recipe.sizes, recipeOptions()))
        : `<p role="status" data-semantic-output-paused>Graded nesting is paused. Review or rebase the saved edits in Edit.</p>`;
    } else if (view === "fabric") {
      renderNestIntel(NaN, NaN);
      const k04FabricProblem = nestScope === "marker" ? k04RunProblem() : k04SizeProblem(selectedOutputStep());
      if (k04FabricProblem) {
        canvasContent = `<p role="alert" data-box-pleat-output-paused>${escapeUiText(k04FabricProblem.text)}</p>`;
      } else if (fabricWidthError()) {
        canvasContent = `<p role="status">${fabricWidthError()} Correct the width to calculate a current layout and estimate.</p>`;
      } else if (recipe.name === "fitted" && nestScope === "marker" && !fittedRunClearanceValid()) {
        canvasContent = `<p role="status">${escapeUiText(markerAvailabilityTitle())}</p>`;
      } else if (customOneSizeStyle() && nestScope === "marker" && !canExportRun()) {
        canvasContent = `<p role="status">${escapeUiText(!gradePlanOutputBaseIsSaved() && gradePlanState?.plan
          ? gradePlanOutputSaveMessage : currentGradePlanRun().issues[0]!)}</p>`;
      } else if (customOneSizeStyle() && nestScope === "single" && gradePlanSelectedLabel !== null
        && selectedGradePlanSize()?.ready !== true) {
        canvasContent = `<p role="status">${escapeUiText(selectedGradePlanSize()?.issues[0] ?? "The selected grade-plan size is no longer available. Refresh the plan or choose another size.")}</p>`;
      } else if (nestScope === "marker" ? !semanticRunReady() : !semanticSizeReady(selectedOutputStep())) {
        canvasContent = `<p role="status" data-semantic-output-paused>Fabric nesting is paused. Review or rebase the saved edits in Edit.</p>`;
      } else {
        const outputRecipe = recipeForCurrentOutputs();
      const nest = nestScope === "marker"
          ? customOneSizeStyle()
            ? gradedMarkerForRun(outputRecipe, currentGradePlanRun().sizes.map((size) => ({
              label: size.label, block: size.block!, allowances: allowancesForOptions(size.options!), options: size.options!,
            })), fabricWidth)
            : gradedMarker(outputRecipe, measurements, fabricWidth, recipeOptions())
          : (() => {
            const plannedSize = customOneSizeStyle() && gradePlanSelectedLabel !== null ? selectedGradePlanSize() : null;
            const nestingBlock = plannedSize?.block ?? semanticSizeBlock(selectedOutputStep())!;
            const nestingOptions = plannedSize?.options ?? recipeOptions();
            const nestingAllowances = plannedSize ? allowancesForOptions(plannedSize.options!) : outputRecipe.allowances;
            return nestPieces(piecesForRecipeBlock(outputRecipe, nestingBlock, nestingOptions)
              .map((piece) => flattenPiece(piece, nestingAllowances)), fabricWidth);
          })();
        canvasContent = renderFabricNest(
          nest.placed, nest.fabricWidth, nest.fabricLength, nest.utilization, nest.fits);
        if (customOneSizeStyle() && nestScope === "marker") {
          const exceptions = pomExceptionRows(currentGradePlanRun().sizes);
          if (exceptions.length > 0) canvasContent += `<p class="grade-plan-pom-exceptions" role="note">` +
            `Not applicable under the approved grade plan: ${exceptions.map((entry) => `${escapeUiText(entry.sizeLabel)} · ${escapeUiText(entry.pomLabel)} — ${escapeUiText(entry.reason)}`).join("; ")}</p>`;
        }
        renderNestIntel(nest.fabricLength, nest.utilization);
      }
    } else if (view === "check") {
      const dismissedGuidance = guidanceNotes.filter((note) =>
        note.level === "warn" && note.field !== undefined && ignoredGuidance.has(note.field));
      const currentCheckReport = (): ReturnType<typeof garmentReport> => {
        const checkRecipe = recipeForCurrentOutputs();
        return recipe.name === "jeans" && checkRecipe.draft === recipe.draft
          ? jeansAssessment!.report!
          : garmentReportForCurrentStyle(checkRecipe);
      };
      canvasContent = semanticSizeReady(0)
        ? checkMarkup(currentCheckReport(), valid, dismissedGuidance,
          customOneSizeStyle(), gradePlanApproved(), gradePlanOutputBaseIsSaved(), !!gradePlanState?.plan)
          + (customOneSizeStyle() ? gradePlanRunMarkup(currentGradePlanRun(), gradePlanOutputBaseIsSaved(), !!gradePlanState?.plan, starterOrigin?.entryId ?? null) : "")
        : `<p role="status" data-semantic-output-paused>Checks are paused until the saved edits are valid or explicitly rebased.</p>`;
    } else if (view === "edit") {
      const sourceCannotDraft = semanticState?.source.status === "failed" && !semanticState.source.baseBlock;
      const draft = semanticSizeBlock(selectedOutputStep())
        ?? (sourceCannotDraft ? null
          : draftRecipeReviewAtSize(recipe, measurements, selectedOutputStep(), recipeOptions()).block);
      if (!draft) {
        const k04Problem = k04SizeProblem(selectedOutputStep());
        canvasContent = k04Problem
          ? `<p role="alert" data-box-pleat-output-paused>${escapeUiText(k04Problem.text)}</p>`
          : '<p role="alert" data-semantic-source-unavailable>The current recipe pattern could not be generated. Resolve the source issue before editing.</p>' +
          semanticEditorHintMarkup(semanticOutputIssues(), editRoleId, {
            status: "failed", roles: [], canUndo: false, canRedo: false,
            canRebase: false, hasEdits: semanticEdits !== null, feedback: semanticEditFeedback,
          });
      } else {
        const roles = Object.keys(draft.roles);
        editRoleId = resolveSemanticEditorRole(editRoleId, roles);
        const editRole = editRoleId;
        const piece = editedFront ?? draft.roles[editRole];
        canvasContent = renderSemanticEditorPiece(piece, (editablePiece) => {
          const previewBlock = { ...draft, roles: { ...draft.roles, [editRole]: editablePiece } };
          const previewMeasurements = gradeMeasurements(measurements, recipe.grade, selectedOutputStep());
          const sizeLabel = customOneSizeStyle() ? "One size" : selectedSizeLabel(recipe.sizes, selectedOutputStep());
          const previewIssues = inspectSemanticEditCandidate(recipe, previewMeasurements, previewBlock, sizeLabel, recipeOptions());
          const handles = semanticEditorHandles(recipe.name, previewBlock, editRole);
          const vb = editorViewBox(editablePiece);
          const evaluation = semanticState?.evaluation;
          const editStatus = semanticState?.source.status === "checking" ? "checking"
            : semanticState?.source.status === "failed" ? "failed"
              : evaluation?.status === "rebase-required" ? "rebase-required"
                : evaluation?.status === "blocked" || previewIssues.length > 0 ? "blocked"
                  : "ready";
          return renderEditor(editablePiece, handles, vb, selectedId) +
            semanticEditorHintMarkup(
              semanticEdits || semanticState?.source.status === "failed" ? semanticOutputIssues() : previewIssues,
              editRole, {
              status: editStatus,
              roles,
              canUndo: semanticEditCanMutate() && (semanticEdits?.past.length ?? 0) > 0,
              canRedo: semanticEditCanMutate() && (semanticEdits?.future.length ?? 0) > 0,
              canRebase: evaluation?.status === "rebase-required" && semanticState?.source.status === "ready",
              hasEdits: semanticEdits !== null,
              feedback: semanticEditFeedback,
            }) +
            editorHandleControlsMarkup(handles);
        });
      }
    } else if (view === "spec" && customOneSizeStyle()) {
      const outputRecipe = recipeForCurrentOutputs();
      canvasContent = customOneSizeSpecMarkup(
        semanticSizeBlock(0), measurements, outputRecipe.poms, semanticSizeReady(0), outputRecipe.name,
      );
    } else if (view === "spec") {
      if (k04RunProblem()) {
        canvasContent = `<p role="alert" data-box-pleat-output-paused>${escapeUiText(k04RunProblem()!.text)}</p>`;
      } else if (!semanticRunReady()) {
        canvasContent = `<p role="status" data-semantic-output-paused>Graded specifications are paused. Review or rebase the saved edits in Edit.</p>`;
      } else {
        const outputRecipe = recipeForCurrentOutputs();
        const graded = gradeRecipeRun(outputRecipe, measurements, recipe.sizes, recipeOptions());
        const baseIndex = graded.findIndex((g) => g.step === 0);
        canvasContent = specTableMarkup(
          specSheet(graded, withModeledPomLabels(outputRecipe.poms, outputRecipe.name === "tee")), graded.map((g) => g.label), baseIndex);
      }
    } else if (view === "flat") {
      const outputRecipe = recipeForCurrentOutputs();
      const technicalFlatRecipe = starterOrigin?.entryId === TROUSER_BOOTCUT_ENTRY_ID
        && outputRecipe.name === "trouser"
        ? bootcutRecipeForOutput(outputRecipe)
        : starterOrigin?.entryId === TROUSER_BARREL_LEG_ENTRY_ID
        && outputRecipe.name === "trouser"
        ? barrelLegRecipeForOutput(outputRecipe)
        : starterOrigin?.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID
        && outputRecipe.name === "trouser"
        ? pleatedFrontRecipeForOutput(outputRecipe)
        : starterOrigin?.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID
        && outputRecipe.name === "trouser"
        ? elasticPullonRecipeForOutput(outputRecipe)
        : starterOrigin?.entryId === TROUSER_CARGO_ENTRY_ID
        && outputRecipe.name === "trouser"
        ? cargoTrouserRecipeForOutput(outputRecipe)
        : outputRecipe;
      const outputStep = selectedOutputStep();
      const k04Problem = k04SizeProblem(outputStep);
      const flatRevisionId = `live-draft:${recipe.name}:${designRevision}:${outputRevision}`;
      const sizeReady = semanticSizeReady(outputStep);
      technicalFlatTextMeasurer ??= createBrowserTechnicalFlatTextMeasurer(root.ownerDocument);
      canvasContent = k04Problem
        ? `<p role="alert" data-box-pleat-output-paused>${escapeUiText(k04Problem.text)}</p>`
        : technicalFlatPanelMarkup({
        recipe: technicalFlatRecipe,
        measurements: gradeMeasurements(measurements, recipe.grade, outputStep),
        rawOptions: recipeUserOptions(technicalFlatRecipe),
        starterEntryId: starterOrigin?.entryId,
        style: targetStyle,
        revisionId: flatRevisionId,
        kind: technicalFlatFace,
        placements: surfacePlacementsNow(),
        colorHex: fabric,
        texture: appearance.texture,
        shine: appearance.shine,
        sizeReady,
        block: sizeReady ? semanticSizeBlock(outputStep) : null,
        measureText: technicalFlatTextMeasurer,
      });
    } else if (view === "body") {
      if (recipe.name === "jeans") {
        // The earlier Jeans readiness gate returns before rendering unless both
        // reviews are ready, so this is the already-approved shared source block.
        if (bodyCroquisView === "side") {
          canvasContent = '<p role="status" data-jeans-body-side-unavailable>Jeans side view is not included yet. Choose front, back, or front/back.</p>';
        } else if (bodyCroquisView === "front") {
          canvasContent = renderJeansBody(jeansRepresentationBlock!, "front");
        } else if (bodyCroquisView === "back") {
          canvasContent = renderJeansBody(jeansRepresentationBlock!, "back");
        } else {
          canvasContent = renderJeansBodyPair(jeansRepresentationBlock!);
        }
        if (semanticEdits !== null && jeansRepresentationBlock !== null) {
          canvasContent += '<p class="semantic-edit-preview-notice" role="status" data-jeans-edit-preview-notice>Saved pattern edits are not reflected in this parametric Jeans schematic. Pattern-linked 3D simulation is not available.</p>';
        }
      } else if (bodyCroquisView === "side") {
        canvasContent = isTrouser
          ? renderTrouserSide(measurements, recipeOptions())
          : isShorts
            ? renderShortsSide(measurements, recipeOptions())
            : renderSideCroquis(measurements, isTop ? "upper" : "lower");
      } else if (!isTop) {
        canvasContent = isTrouser
          ? bodyCroquisView === "front"
            ? renderTrouserBody(measurements, recipeOptions(), "front")
            : bodyCroquisView === "back"
              ? renderTrouserBody(measurements, recipeOptions(), "back")
              : renderTrouserBodyPair(measurements, recipeOptions())
          : isShorts
            ? bodyCroquisView === "front"
              ? renderShortsBody(measurements, recipeOptions(), "front")
              : bodyCroquisView === "back"
                ? renderShortsBody(measurements, recipeOptions(), "back")
                : renderShortsBodyPair(measurements, recipeOptions())
            : isJogger
              ? bodyCroquisView === "front"
                ? renderJoggerBody(measurements, recipeOptions(), "front")
                : bodyCroquisView === "back"
                  ? renderJoggerBody(measurements, recipeOptions(), "back")
                  : renderJoggerBodyPair(measurements, recipeOptions())
              : renderSkirtBody(measurements, recipeOptions());
      } else if (isHoodie) {
        canvasContent = bodyCroquisView === "front"
          ? renderHoodieBody(measurements, recipeOptions(), "front")
          : bodyCroquisView === "back"
            ? renderHoodieBody(measurements, recipeOptions(), "back")
            : renderHoodieBodyPair(measurements, recipeOptions());
      } else if (bodyCroquisView === "front") {
        canvasContent = renderBody(measurements, hasSleeve, recipe.frontNeckline?.(measurements, recipeOptions()), recipe.strapWidth?.(measurements), "front", poloVisual(), wovenBodyNeckline(), wovenBodyLowerShape());
      } else if (bodyCroquisView === "back") {
        canvasContent = renderBody(measurements, hasSleeve, recipe.backNeckline?.(measurements), recipe.strapWidth?.(measurements), "back", poloVisual(), wovenBodyNeckline(), wovenBodyLowerShape(), racerbackBodyControlOffsetCm());
      } else {
        canvasContent = renderBodyPair(measurements, hasSleeve, recipe.frontNeckline?.(measurements, recipeOptions()), recipe.backNeckline?.(measurements), recipe.strapWidth?.(measurements), poloVisual(), wovenBodyNeckline(), wovenBodyLowerShape(), racerbackBodyControlOffsetCm());
      }
    } else {
      const k04Problem = k04SizeProblem(selectedOutputStep());
      const block = semanticSizeBlock(selectedOutputStep());
      if (k04Problem) {
        canvasContent = `<p role="alert" data-box-pleat-output-paused>${escapeUiText(k04Problem.text)}</p>`;
      } else if (!semanticSizeReady(selectedOutputStep()) || block === null) {
        canvasContent = `<p role="status" data-semantic-output-paused>Pattern output is paused for this size. Review or rebase the saved edits in Edit.</p>`;
      } else {
        const outputRecipe = recipeForCurrentOutputs();
        const pieces = blockPieces(block);
        canvasContent = renderBlueprint(
          pieces,
          { active: pieces[0].name, notches: notchesForRecipeOptions(outputRecipe, recipeOptions(outputRecipe), block), allowances: outputRecipe.allowances,
            layout: recipe.name === "polo" ? "polo" : "linear", annotationMode: "external", palette: UI_CANVAS });
        canvasContent += patternAnnotationKeyMarkup(
          pieces,
          patternMeasurementNavigation?.garment === recipe.name ? patternMeasurementNavigation.pieceName : null,
          patternMeasurementFeedback,
        );
      }
    }
    const assembled = recipe.name === "jeans"
      ? renderJeansAssembled(jeansRepresentationBlock!)
      : recipe.name === "crewneck"
      ? renderCrewneckFigure(measurements, fabric, recipeOptions())
      : isHoodie
        ? renderHoodieGarment(measurements, fabric, recipeOptions())
        : isTop
        ? renderGarment(measurements, fabric, hasSleeve,
           recipe.frontNeckline?.(measurements, recipeOptions()), recipe.backNeckline?.(measurements), recipe.strapWidth?.(measurements), poloVisual(), wovenShirtVisual())
        : isTrouser
          ? renderTrouserGarment(measurements, fabric, recipeOptions())
          : isShorts
            ? renderShortsGarment(measurements, fabric, recipeOptions())
            : isJogger
              ? renderJoggerGarment(measurements, fabric, recipeOptions())
              : renderSkirtGarment(measurements, fabric, recipeOptions());
    const assembledPreview = applyAppearanceToSvg(assembled, fabric, appearance);
    const assembledEditNotice = semanticEdits
      ? '<p class="semantic-edit-preview-notice" role="status">Saved pattern edits are not reflected in this schematic illustration. Pattern-linked 3D simulation is not available.</p>'
      : "";
    canvasHost.innerHTML = inspectionMarkup(
      `<div id="analysis-host"${previewActive ? " hidden" : ""}>${canvasContent}</div>` +
      `<div id="garment-host"${previewActive ? "" : " hidden"}>${assembledEditNotice}${assembledPreview}</div>`,
      previewActive ? "assembled" : view,
    );
    if (uiqInspectionToolbarEnabled) {
      applyInspectionToolbarCandidate(canvasHost);
      canvasHost.querySelector<HTMLElement>("#inspection-toolbar")!.classList.add("uiq-inspection-toolbar--opaque");
    }
    syncRangeIndicators();
    // One sanity read for the whole frame: are the numbers a real body? It gates
    // every green "validated" signal — the check banner, the style ✓ — and flags
    // the offending fields, so geometry passing can never masquerade as "ready".
    const plausible = valid;
    renderGuidance(guidanceNotes);
    updateMaterialClarity(guidanceNotes);
    // Style = prescriptive: the gap from current measurements to the chosen target.
    const visibleStyles = stylesForCurrentStarter();
    styleHost.innerHTML = styleMarkup(targetStyle, matchStyle(styleMatchMeasurements(), targetStyle, visibleStyles, recipeOptions()), styleNames(visibleStyles), plausible) + gradePlanPanel() + renderSurface();
    syncSurfaceValidity();
    syncSurfaceAssetPreviews();
    // Amber-outline any measurement input whose value is out of plausible range
    // (same outline convention as the fabric swatches). Controls aren't re-rendered
    // per draw, so this is applied imperatively.
    const flagged = new Set<string>(implausibleFields(measurements, activeMeasurementFields()));
    root.querySelectorAll<HTMLInputElement>("[data-field]").forEach((inp) => {
      inp.style.outline = flagged.has(inp.dataset.field!) ? `2px solid ${UI_INLINE.lineActive}` : "";
    });
    // The body SVG was just re-rendered; restore any active dimension spotlight.
    if (activeDim !== null) spotlight(activeDim);
    renderJourney();
  };

  const viewBtns = {
    pattern: root.querySelector<HTMLButtonElement>("#view-pattern")!,
    body: root.querySelector<HTMLButtonElement>("#view-body")!,
    nest: root.querySelector<HTMLButtonElement>("#view-nest")!,
    spec: root.querySelector<HTMLButtonElement>("#view-spec")!,
    fabric: root.querySelector<HTMLButtonElement>("#view-fabric")!,
    check: root.querySelector<HTMLButtonElement>("#view-check")!,
    edit: root.querySelector<HTMLButtonElement>("#view-edit")!,
    flat: root.querySelector<HTMLButtonElement>("#view-flat")!,
  };
  const bodyCroquisHost = root.querySelector<HTMLElement>("#body-croquis-toggle-host")!;
  const bodyCroquisBtns = {
    frontBack: root.querySelector<HTMLButtonElement>("#body-front-back")!,
    front: root.querySelector<HTMLButtonElement>("#body-front")!,
    back: root.querySelector<HTMLButtonElement>("#body-back")!,
    side: root.querySelector<HTMLButtonElement>("#body-side")!,
  };
  const syncBodyCroquisButton = (button: HTMLButtonElement, on: boolean): void => {
    button.style.background = on ? UI_INLINE.lineActive : UI_INLINE.background;
    button.style.color = on ? UI_INLINE.background : UI_INLINE.line;
    button.setAttribute("aria-pressed", String(on));
  };
  const setBodyCroquisView = (v: BodyCroquisView): void => {
    bodyCroquisView = v;
    syncBodyCroquisButton(bodyCroquisBtns.frontBack, v === "front-back");
    syncBodyCroquisButton(bodyCroquisBtns.front, v === "front");
    syncBodyCroquisButton(bodyCroquisBtns.back, v === "back");
    syncBodyCroquisButton(bodyCroquisBtns.side, v === "side");
    draw();
  };
  const setView = (v: ViewName): void => {
    view = v;
    if (v === "check" && journey.step === "refine") checkReviewed = true;
    previewActive = false;
    inactiveInspection = { zoom: 1, left: 0, top: 0 };
    syncPreviewToggle();
    inspectionZoom = 1;
    (["pattern", "body", "nest", "spec", "fabric", "check", "edit", "flat"] as const).forEach((k) => {
      const on = k === v;
      viewBtns[k].style.background = on ? UI_INLINE.lineActive : UI_INLINE.background;
      viewBtns[k].style.color = on ? UI_INLINE.background : UI_INLINE.line;
      viewBtns[k].setAttribute("aria-pressed", String(on));
    });
    const advancedViews = root.querySelector<HTMLDetailsElement>("#advanced-views")!;
    const fromMenu = advancedViews.open;
    advancedViews.open = false;
    root.querySelector<HTMLElement>("#advanced-view-label")!.textContent = v === "pattern" || v === "body" ? "More views" : viewBtns[v].textContent;
    bodyCroquisHost.style.display = v === "body" ? "flex" : "none";
    draw();
    if (fromMenu) root.querySelector<HTMLElement>("#advanced-view-label")!.focus();
  };
  viewBtns.pattern.addEventListener("click", () => setView("pattern"));
  viewBtns.body.addEventListener("click", () => setView("body"));
  viewBtns.nest.addEventListener("click", () => setView("nest"));
  viewBtns.spec.addEventListener("click", () => setView("spec"));
  viewBtns.fabric.addEventListener("click", () => setView("fabric"));
  viewBtns.check.addEventListener("click", () => setStep("refine"));
  viewBtns.edit.addEventListener("click", () => setView("edit"));
  viewBtns.flat.addEventListener("click", () => setView("flat"));
  bodyCroquisBtns.frontBack.addEventListener("click", () => setBodyCroquisView("front-back"));
  bodyCroquisBtns.front.addEventListener("click", () => setBodyCroquisView("front"));
  bodyCroquisBtns.back.addEventListener("click", () => setBodyCroquisView("back"));
  bodyCroquisBtns.side.addEventListener("click", () => setBodyCroquisView("side"));

  // Progressive disclosure: each journey step reveals only what it needs; the
  // advanced views stay one click away once unlocked, never front-loaded.
  const applyDisclosure = (): void => {
    const d = disclosureFor(journey.step);
    root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage = journey.step;
    root.querySelector<HTMLElement>("#current-garment")!.textContent = recipeDisplayLabel();
    root.querySelector<HTMLElement>("#garment-toggle-host")!.style.display = journey.step === "start" ? "flex" : "none";
    root.querySelector<HTMLElement>("#controls-panel")!.style.display =
      d.controls && !(journey.step === "measure" && measurementRoute === "guided") ? "" : "none";
    root.querySelector<HTMLElement>("#stretch-host")!.style.display = d.stretch ? "flex" : "none";
    root.querySelector<HTMLElement>("#swatch-host")!.style.display = d.swatches ? "flex" : "none";
    const materialClarityDetails = root.querySelector<HTMLDetailsElement>("#material-clarity-details");
    if (materialClarityDetails) materialClarityDetails.hidden = !d.stretch;
    root.querySelector<HTMLElement>("#export-host")!.style.display = d.exports ? "flex" : "none";
    styleHost.style.display = d.style ? "" : "none";
    guidanceHost.style.display = d.guidance ? "" : "none";
    root.querySelector<HTMLElement>("#guidance-details")!.hidden = !d.guidance;
    root.querySelector<HTMLElement>("#readiness-details")!.hidden = journey.step !== "refine" && journey.step !== "output";
    if (journey.tutorial.status === "in_progress" && journey.tutorial.step === "check") {
      root.querySelector<HTMLDetailsElement>("#guidance-details")!.open = true;
      root.querySelector<HTMLDetailsElement>("#readiness-details")!.open = true;
    }
    const context = root.querySelector<HTMLElement>("#review-context")!;
    context.hidden = journey.step !== "refine" && journey.step !== "output";
    context.textContent = journey.step === "output"
      ? "Choose a size, then a cutting or reference file. Digital checks are not physical fit validation."
      : "Review the current draft and any guidance before exporting. Digital checks do not replace a sewn sample.";
    root.querySelector<HTMLElement>("#view-toggle-host")!.style.display = "flex";
    bodyCroquisHost.style.display = view === "body" && !previewActive && d.views.includes("body") ? "flex" : "none";
    root.querySelector<HTMLElement>("#advanced-views")!.hidden = journey.step === "start";
    syncControlPages();
    syncTutorialTargets();
  };

  const setStep = (s: JourneyStep, tutorialStatus?: "in_progress"): void => {
    if (s === "output" && !canExport()) return;
    let tutorial = journey.tutorial;
    if (tutorialStatus === "in_progress" || tutorial.status === "in_progress") {
      tutorial = { status: "in_progress", step: tutorialStepForJourneyStep(s) };
    } else if (tutorial.status === "unseen" && s !== "start") {
      tutorial = { status: "suppressed", step: tutorialStepForJourneyStep(s) };
    }
    journey = {
      ...journey,
      step: s,
      hasAdvancedFromGarment: journey.hasAdvancedFromGarment || s !== "start",
      familiar: tutorial.status !== "unseen",
      tutorial,
    };
    persistJourney();
    celebrating = false;
    editorReturnNotice = false;
    applyDisclosure();
    root.querySelector<HTMLElement>("#studio-inspector")!.scrollTop = 0;
    if (s === "measure" || s === "fit") narrowWorkspace?.showControls();
    else narrowWorkspace?.showPattern();
    setView(stepView(s));
    projectManager?.refresh();
    if (journey.tutorial.status === "in_progress" || journey.tutorial.status === "unseen") {
      renderTutorial(true);
    } else {
      root.querySelector<HTMLElement>('#journey-host [aria-current="step"]')?.focus();
    }
  };

  const focusGuidanceField = (field: string): void => {
    setStep(correctionStepForField(field));
    narrowWorkspace?.showControls();
    if (field === "fabric-width" || field.startsWith("nesting-")) setView("fabric");
    const control = root.querySelector<HTMLElement>(`[data-guidance-control="${field}"]`);
    if (!control) return;
    const page = control.closest<HTMLElement>("[data-control-page]");
    if (page) setControlPage(Number(page.dataset.controlPage));
    control.focus();
  };

  // The journey host is rebuilt every draw, so its clicks are delegated.
  root.addEventListener("click", (e) => {
    const element = e.target as HTMLElement;
    const menu = root.querySelector<HTMLDetailsElement>("#advanced-views")!;
    if (menu.open && !menu.contains(element)) menu.open = false;
    const target = element.closest<HTMLElement>("button");
    if (!target) return;
    const patternPage = target.closest<HTMLButtonElement>("button[data-pattern-measurement-page]");
    if (patternPage) {
      e.preventDefault();
      e.stopPropagation();
      navigateToPatternMeasurementPage(Number(patternPage.dataset.patternMeasurementPage));
      return;
    }
    const id = target.id;
    if (target.dataset.action?.startsWith("capture-")) {
      const fieldId = target.dataset.fieldId;
      const session = measurementCapture;
      if (!fieldId || !session) return;
      try {
        if (target.dataset.action === "capture-add-reading") {
          const definition = getFieldDefinitions(recipe.name).find((field) => field.id === fieldId);
          const draft = captureDrafts.get(fieldId) ?? emptyCaptureDraft(definition?.unit ?? "cm");
          const capturedAt = draft.captureDate === "" ? null : `${draft.captureDate}T00:00:00.000Z`;
          measurementCapture = addCaptureReadingForField(session, fieldId, {
            id: captureUuid(),
            rawValue: draft.rawValue,
            enteredUnit: draft.unit,
            provenance: definition?.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
            evidenceStatus: "UNCONFIRMED",
            sourceLabel: draft.sourceNote.trim() || (definition?.semanticKind === "BODY_MEASURE"
              ? "User-entered value; capture method and technique not qualified."
              : "User-selected digital target or design value."),
            captureMethod: draft.method.trim() === "" ? null : draft.method,
            capturedAt,
            measurer: draft.measurer === "" ? null : draft.measurer,
          }, captureNow());
          captureDrafts.set(fieldId, emptyCaptureDraft(draft.unit));
          captureAnnouncement = "Reading recorded. Review its status and select one reading when multiple values are listed.";
          captureValueForField(fieldId);
          scheduleCaptureSave();
        } else if (target.dataset.action === "capture-select-reading") {
          const readingId = target.dataset.readingId;
          if (!readingId) return;
          measurementCapture = selectCaptureReading(session, fieldId, readingId, captureNow());
          captureAnnouncement = "Selected reading updated for the digital draft.";
          captureValueForField(fieldId);
          scheduleCaptureSave();
        } else if (target.dataset.action === "capture-accept-preset") {
          const definition = getFieldDefinitions(recipe.name).find((candidate) => candidate.id === fieldId);
          if (!definition) throw new Error("Measurement capture field is not defined by the active recipe.");
          const preset = guidedCapturePresetForEntry(starterOrigin?.entryId, definition);
          measurementCapture = acceptCapturePreset(
            session, fieldId, captureUuid(), captureNow(), preset.sourceLabel, preset.value,
          );
          // acceptCapturePreset validates the requested field before returning.
          const captureField = measurementCapture.fields.find((field) => field.fieldId === fieldId)!;
          const readings = captureField.readings;
          const selected = readings[readings.length - 1];
          if (selected) {
            const previous = captureDrafts.get(fieldId) ?? emptyCaptureDraft(captureField.unit);
            captureDrafts.set(fieldId, emptyCaptureDraft(previous.unit));
            measurementCapture = selectCaptureReading(measurementCapture, fieldId, selected.id, captureNow());
            captureAnnouncement = preset.announcement;
            captureValueForField(fieldId);
            scheduleCaptureSave();
          }
        }
      } catch (error) {
        const existing = captureDrafts.get(fieldId) ?? emptyCaptureDraft();
        const message = error instanceof Error ? error.message : "This value could not be recorded.";
        captureDrafts.set(fieldId, { ...existing, error: message });
        captureAnnouncement = message;
      }
      draw();
      return;
    }
    const idx = COACHED_STEPS.findIndex((st) => st.id === journey.step);
    if (id === "journey-guided") {
      void openGuidedCapture();
    } else if (id === "journey-use-recorded") {
      useRecordedValues();
    } else if (id === "journey-editor") {
      leaveGuidedCapture();
    } else if (id === "welcome-start") {
      setStep("start", "in_progress");
    } else if (id === "welcome-skip" || id === "tutorial-skip") {
      journey = { ...journey, familiar: true, tutorial: { ...journey.tutorial, status: "skipped" } };
      persistJourney();
      renderJourney();
      tutorialHost.querySelector<HTMLButtonElement>("#tutorial-replay")?.focus();
    } else if (id === "tutorial-replay") {
      journey = { ...journey, step: "start", familiar: true, tutorial: { status: "in_progress", step: "welcome" } };
      persistJourney();
      applyDisclosure();
      setView("pattern");
      renderTutorial(true);
    } else if (id === "tutorial-finish") {
      journey = { ...journey, familiar: true, tutorial: { status: "completed", step: "export" } };
      persistJourney();
      renderJourney();
      tutorialHost.querySelector<HTMLButtonElement>("#tutorial-replay")?.focus();
    } else if (id === "journey-next" && (!stageBlocker() || tutorialMaySkipStageBlocker())) {
      if (journey.step === "start" && journey.tutorial.status !== "in_progress") {
        // Only the "… in the full editor" label chooses the editor; the guided readings stay.
        // Write a debounced entry now.
        void flushCaptureSave().catch(() => undefined);
        measurementRoute = "editor";
      }
      if (journey.step === "fit") styleReviewed = true;
      const advance = (): void => setStep(COACHED_STEPS[Math.min(idx + 1, COACHED_STEPS.length - 1)].id);
      if (journey.step === "measure" && measurementRoute === "guided" && projectWorkflow) {
        const unchanged = unchangedSince();
        const release = holdActions("the custom style is created");
        const nextButton = root.querySelector<HTMLButtonElement>("#journey-next");
        if (nextButton) {
          nextButton.disabled = true;
          nextButton.setAttribute("aria-busy", "true");
        }
        void (async () => {
          await flushCaptureSave();
          if (!unchanged()) return;
          measurementCapture = requireMatchingCaptureSession(measurementCapture, recipe.name);
          const seed = blankSavedDesignForGarment(recipe);
          const design = materializeCustomSizeDesign(seed, measurementCapture);
          const label = recipe.label;
          const existingNames = new Set(projectWorkflow.snapshot.styles.map((style) => style.name.toLocaleLowerCase()));
          let name = `Custom ${label}`;
          for (let suffix = 2; existingNames.has(name.toLocaleLowerCase()); suffix++) name = `Custom ${label} ${suffix}`;
          const loaded = await projectWorkflow.createCustomSizeStyle(name, design);
          const savedCapture = requireSavedCaptureCopy(await projectWorkflow.loadMeasurementCapture(recipe.name));
          // The new style is now active, so only a replaced mount can make this result stale.
          if (!isCurrentMount()) return;
          release();
          // The new style starts resolved; the original keeps its own route and guard.
          openRouteGarments.set(measurementCapture.styleId!, measurementCapture.recipeId);
          setRouteAside();
          measurementCapture = savedCapture.session;
          for (const draft of savedCapture.drafts) captureDrafts.set(draft.fieldId, {
            rawValue: draft.rawValue, unit: draft.enteredUnit, error: null, sourceNote: draft.sourceNote,
            method: draft.captureMethod, captureDate: draft.captureDate, measurer: draft.measurer,
          });
          applyLoaded(loaded.activeStyle.design, null, false);
          projectManager?.refresh("Custom one-size style created and saved.");
          projectPersistenceState.textContent = "Custom one-size style saved · selected-size pattern outputs are available";
          projectPersistenceState.dataset.state = "saved";
          advance();
        })().catch((error: unknown) => {
          const message = customStyleCreationErrorMessage(error);
          projectPersistenceState.textContent = message;
          projectPersistenceState.dataset.state = "failed";
          flash(message, UI_INLINE.lineActive);
        }).finally(() => {
          release();
          const currentNext = root.querySelector<HTMLButtonElement>("#journey-next");
          if (currentNext) {
            currentNext.disabled = false;
            currentNext.removeAttribute("aria-busy");
          }
        });
      } else {
        advance();
      }
    } else if (id === "journey-back") {
      setStep(COACHED_STEPS[Math.max(idx - 1, 0)].id);
    } else if (id === "journey-correction") {
      const field = target.dataset.correctionField;
      if (field && target.dataset.correctionStep === "measure" && measurementRoute === "guided") {
        // Check can carry the guided blocker; return to Measure before focusing.
        if (journey.step !== "measure") setStep("measure");
        focusGuidedCaptureField(field);
      } else if (field) focusGuidanceField(field);
      else setStep(target.dataset.correctionStep as JourneyStep);
    } else if (id === "celebrate-dismiss") {
      celebrating = false;
      renderJourney();
    } else if (id.startsWith("journey-step-")) {
      setStep(id.slice("journey-step-".length) as JourneyStep);
    }
  });
  root.addEventListener("keydown", (event) => {
    const menu = root.querySelector<HTMLDetailsElement>("#advanced-views")!;
    if (event.key !== "Escape" || !menu.open) return;
    menu.open = false;
    root.querySelector<HTMLElement>("#advanced-view-label")!.focus();
  });
  addMountWindowListener("resize", () => { applyInspectionPresentation(); renderSpatialGuidance(); });

  const previewToggle = root.querySelector<HTMLButtonElement>("#assembled-preview-toggle")!;
  const syncPreviewToggle = (): void => {
    previewToggle.setAttribute("aria-pressed", String(previewActive));
    previewToggle.textContent = previewActive ? `Return to ${viewBtns[view].textContent}` : previewLabel();
    previewToggle.setAttribute("aria-label", previewActive ? `Return to ${viewBtns[view].textContent} view` : `Show ${previewLabel()}`);
  };
  previewToggle.addEventListener("click", () => {
    const viewport = root.querySelector<HTMLElement>("#inspection-viewport")!;
    const current = { zoom: inspectionZoom, left: viewport.scrollLeft, top: viewport.scrollTop };
    previewActive = !previewActive;
    inspectionZoom = inactiveInspection.zoom;
    syncPreviewToggle();
    draw();
    const nextViewport = root.querySelector<HTMLElement>("#inspection-viewport")!;
    nextViewport.scrollLeft = inactiveInspection.left;
    nextViewport.scrollTop = inactiveInspection.top;
    inactiveInspection = current;
  });
  root.querySelector<HTMLButtonElement>("#spatial-cue-action")!.addEventListener("click", () => {
    if (!previewActive) previewToggle.click();
  });
  canvasHost.addEventListener("click", (event) => {
    const face = (event.target as Element | null)?.closest<HTMLButtonElement>("button[data-technical-flat-face]")?.dataset.technicalFlatFace;
    if (face === "FRONT_FLAT" || face === "BACK_FLAT") {
      technicalFlatFace = face;
      draw();
      return;
    }
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-ignore-guidance], button[data-restore-guidance]");
    if (!target) return;
    const field = target.dataset.ignoreGuidance ?? target.dataset.restoreGuidance;
    if (!field) return;
    if (target.dataset.ignoreGuidance) ignoredGuidance.add(field);
    else ignoredGuidance.delete(field);
    draw();
  });

  const syncControlPages = (): void => {
    const stage = journey.step === "fit" ? "fit" : "measure";
    const pages = [...root.querySelectorAll<HTMLElement>("[data-control-page]")];
    const available = pages.filter((page) => page.dataset.controlStage === stage);
    const current = available.find((page) => Number(page.dataset.controlPage) === selectedControlPages.get(stage)) ?? available[0];
    pages.forEach((page) => { page.hidden = page !== current; });
    const select = root.querySelector<HTMLSelectElement>("#control-page-select")!;
    select.replaceChildren(...available.map((page, index) =>
      new Option(`${index + 1} / ${available.length} · ${page.dataset.controlLabel}`, page.dataset.controlPage)));
    select.value = current.dataset.controlPage!;
    const position = available.indexOf(current);
    root.querySelector<HTMLButtonElement>('[data-control-page-step="-1"]')!.disabled = position === 0;
    root.querySelector<HTMLButtonElement>('[data-control-page-step="1"]')!.disabled = position === available.length - 1;
  };
  const setControlPage = (index: number): void => {
    selectedControlPages.set(journey.step === "fit" ? "fit" : "measure", index);
    syncControlPages();
    syncPatternMeasurementNavigation();
  };
  const patternMeasurementDestinations = (
    fields: readonly PatternMeasurementField[],
  ): readonly PatternMeasurementDestination[] | null => {
    const pages = new Map<string, {
      stage: "measure" | "fit";
      pageIndex: number;
      label: string;
      fields: PatternMeasurementField[];
    }>();
    for (const field of fields) {
      const input = root.querySelector<HTMLInputElement>(`input[data-field="${field}"]`);
      const page = input?.closest<HTMLElement>("[data-control-page]");
      const stage = page?.dataset.controlStage;
      const label = page?.dataset.controlLabel;
      const pageIndex = Number(page?.dataset.controlPage);
      if (!input || !page || (stage !== "measure" && stage !== "fit") || !label || !Number.isInteger(pageIndex)) {
        return null;
      }
      const key = `${stage}:${pageIndex}`;
      const destination = pages.get(key) ?? { stage, pageIndex, label, fields: [] };
      if (!destination.fields.includes(field)) destination.fields.push(field);
      pages.set(key, destination);
    }
    const order: Readonly<Record<string, number>> = {
      "Body measurements": 0,
      "Lengths & shape": 1,
      "Fit allowance": 2,
    };
    return [...pages.values()].sort((left, right) =>
      order[left.label] - order[right.label]);
  };
  const patternMeasurementFieldLabel = (field: PatternMeasurementField): string =>
    FIELDS.find((item) => item.id === field)!.label;
  const syncPatternMeasurementNavigation = (): void => {
    const host = root.querySelector<HTMLElement>("#pattern-measurement-navigation")!;
    const navigation = patternMeasurementNavigation;
    if (!navigation) {
      host.hidden = true;
      host.replaceChildren();
      delete host.dataset.navigationSignature;
      root.querySelectorAll<HTMLElement>("[data-dim-row]").forEach((row) => {
        row.classList.remove("pattern-measurement-match");
        row.querySelector(".pattern-measurement-match-badge")?.remove();
      });
      return;
    }

    const currentPage = [...root.querySelectorAll<HTMLElement>("[data-control-page]")]
      .find((page) => !page.hidden)!;
    const active = navigation.destinations.find((destination) =>
      destination.stage === currentPage.dataset.controlStage &&
      destination.pageIndex === Number(currentPage.dataset.controlPage));
    root.querySelectorAll<HTMLElement>("[data-dim-row]").forEach((row) => {
      row.classList.remove("pattern-measurement-match");
      row.querySelector(".pattern-measurement-match-badge")?.remove();
      const field = row.dataset.dimRow as PatternMeasurementField | undefined;
      if (!active || !field || !active.fields.includes(field)) return;
      row.classList.add("pattern-measurement-match");
      const label = row.querySelector<HTMLElement>(":scope > span");
      if (label) {
        const badge = document.createElement("span");
        badge.className = "pattern-measurement-match-badge";
        badge.textContent = "Linked from pattern";
        label.append(badge);
      }
    });

    const activeIndex = active ? navigation.destinations.indexOf(active) : -1;
    const signature = `${navigation.garment}:${navigation.pieceName}:${activeIndex}`;
    if (host.dataset.navigationSignature !== signature) {
      const section = document.createElement("section");
      section.className = "pattern-measurement-nav";
      section.setAttribute("aria-label", "Pattern block measurement links");
      const title = document.createElement("p");
      title.className = "pattern-measurement-nav-title";
      title.textContent = `Pattern block: ${navigation.pieceName}`;
      const detail = document.createElement("p");
      detail.className = "pattern-measurement-nav-detail";
      detail.textContent = active
        ? `Related fields on this page: ${active.fields.map(patternMeasurementFieldLabel).join(", ")}.`
        : "Choose a linked page below to show and highlight its related fields.";
      const links = document.createElement("nav");
      links.className = "pattern-measurement-nav-links";
      links.setAttribute("aria-label", `Measurement pages for ${navigation.pieceName}`);
      navigation.destinations.forEach((destination, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.patternMeasurementPage = String(index);
        button.textContent = destination.label;
        const fieldLabels = destination.fields.map(patternMeasurementFieldLabel);
        button.setAttribute("aria-label", `Open ${destination.label}; related fields: ${fieldLabels.join(", ")}`);
        if (index === activeIndex) button.setAttribute("aria-current", "page");
        links.append(button);
      });
      section.append(title, detail, links);
      host.replaceChildren(section);
      host.dataset.navigationSignature = signature;
    }
    host.hidden = false;
  };
  const syncPatternMeasurementFeedback = (): void => {
    const feedback = root.querySelector<HTMLElement>("#pattern-measurement-feedback");
    if (!feedback) return;
    feedback.textContent = patternMeasurementFeedback;
    feedback.hidden = patternMeasurementFeedback === "";
  };
  const focusPatternMeasurementDestination = (destination: PatternMeasurementDestination): void => {
    if (journey.step !== destination.stage) setStep(destination.stage);
    setControlPage(destination.pageIndex);
    syncPatternMeasurementNavigation();
    root.querySelector<HTMLInputElement>(`input[data-field="${destination.fields[0]}"]`)?.focus();
  };
  const syncPatternPieceSelection = (selectedIndex: number): void => {
    root.querySelectorAll<HTMLElement>("[data-pattern-piece-index]").forEach((piece) => {
      piece.setAttribute("aria-pressed", String(Number(piece.dataset.patternPieceIndex) === selectedIndex));
    });
  };
  const activatePatternPiece = (index: number): void => {
    const keyButton = root.querySelector<HTMLButtonElement>(
      `#pattern-annotation-key button[data-pattern-piece-index="${index}"]`,
    )!;
    const pieceName = keyButton.dataset.patternPieceName!;
    syncPatternPieceSelection(index);
    const definition = patternMeasurementDefinition(recipe.name, pieceName);
    if (!definition) {
      patternMeasurementNavigation = null;
      patternMeasurementFeedback = `No reviewed measurement mapping is recorded for ${pieceName}.`;
      syncPatternMeasurementFeedback();
      syncPatternMeasurementNavigation();
      return;
    }
    if (definition.fields.length === 0) {
      patternMeasurementNavigation = null;
      patternMeasurementFeedback = definition.noMeasurementReason ??
        `No related editable measurements are recorded for ${pieceName}.`;
      syncPatternMeasurementFeedback();
      syncPatternMeasurementNavigation();
      return;
    }
    const destinations = patternMeasurementDestinations(definition.fields);
    if (!destinations) {
      patternMeasurementNavigation = null;
      patternMeasurementFeedback = `No editable measurement page is available for ${pieceName} in this garment.`;
      syncPatternMeasurementFeedback();
      syncPatternMeasurementNavigation();
      return;
    }
    patternMeasurementNavigation = { garment: recipe.name, pieceName, destinations };
    patternMeasurementFeedback = `Related measurements for ${pieceName} are highlighted.`;
    syncPatternMeasurementFeedback();
    focusPatternMeasurementDestination(destinations[0]);
  };
  const navigateToPatternMeasurementPage = (index: number): void => {
    const navigation = patternMeasurementNavigation!;
    const destination = navigation.destinations[index];
    if (!destination) return;
    patternMeasurementFeedback = `Showing ${destination.label} fields for ${navigation.pieceName}.`;
    syncPatternMeasurementFeedback();
    focusPatternMeasurementDestination(destination);
  };
  canvasHost.addEventListener("click", (event) => {
    const target = (event.target as Element | null)?.closest<SVGElement | HTMLButtonElement>(
      "[data-pattern-piece-index]",
    );
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    activatePatternPiece(Number(target.dataset.patternPieceIndex));
  });
  canvasHost.addEventListener("keydown", (event) => {
    const target = (event.target as Element | null)?.closest<SVGElement>(
      "g.pattern-block-control[data-pattern-piece-index]",
    );
    if (!target || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    event.stopPropagation();
    if (refuseWhileHeld()) return;
    activatePatternPiece(Number(target.dataset.patternPieceIndex));
  });
  root.addEventListener("change", (event) => {
    const target = event.target as HTMLSelectElement;
    if (target.id === "control-page-select") setControlPage(Number(target.value));
  });
  let fieldHistorySelection: { recipeId: string; inputKind: "measurement" | "option"; inputKey: string; page: number } | null = null;
  const pendingFieldObservationTimers = new Map<string, {
    readonly timer: number;
    readonly styleId: string;
    readonly recipeId: string;
    readonly inputKind: "measurement" | "option";
    readonly inputKey: string;
  }>();
  const activeFieldObservationWrites = new Set<Promise<string | null>>();
  registerMountCleanup(() => {
    for (const pending of pendingFieldObservationTimers.values()) window.clearTimeout(pending.timer);
    pendingFieldObservationTimers.clear();
    activeFieldObservationWrites.clear();
  });
  let flushPendingFieldObservations: (() => Promise<void>) | undefined;
  const writesPending = (): boolean => pendingFieldObservationTimers.size > 0 || activeFieldObservationWrites.size > 0
    || captureSaveTimer !== null || captureWritesPending > 0;
  const fieldHistoryDialog = root.querySelector<HTMLDialogElement>("#field-history-dialog")!;
  const closeFieldHistory = (): void => {
    if (typeof fieldHistoryDialog.close === "function") fieldHistoryDialog.close();
    else fieldHistoryDialog.removeAttribute("open");
    fieldHistorySelection = null;
  };
  registerMountCleanup(() => { if (fieldHistoryDialog.open) closeFieldHistory(); });
  const syncFieldSourceSummaries = (): void => {
    const record = activeFieldObservations();
    root.querySelectorAll<HTMLButtonElement>("button[data-open-field-history]").forEach((button) => {
      const recipeId = button.dataset.fieldHistoryRecipe!;
      const inputKind = button.dataset.fieldHistoryKind as "measurement" | "option";
      const inputKey = button.dataset.fieldHistoryKey!;
      const definitionId = button.dataset.openFieldHistory!;
      const count = record?.observations.filter((observation) =>
        observation.fieldId === definitionId && observation.recipeId === recipeId).length ?? 0;
      button.textContent = `Value source & history (${count})`;
      const current = button.parentElement?.querySelector<HTMLElement>("[data-field-source-current]");
      if (current) current.textContent = fieldObservationSummary(recipeId, inputKind, inputKey, record);
    });
  };
  const renderFieldHistory = (): void => {
    // Every caller first selects a field or checks that a selection exists.
    const selection = fieldHistorySelection!;
    const record = activeFieldObservations();
    const definition = getFieldDefinition(selection.recipeId, selection.inputKey, selection.inputKind);
    const help = definition
      ? measurementHelp.measurementHelpFor(selection.recipeId, definition.id, starterOrigin?.entryId)
      : null;
    fieldHistoryDialog.innerHTML = fieldHistoryDialogContent(
      selection.recipeId,
      selection.inputKind,
      selection.inputKey,
      record,
      selection.page,
      25,
      help ? { label: help.label, meaning: help.meaning, captureBoundary: help.limits } : undefined,
    );
    fieldHistoryDialog.setAttribute("aria-labelledby", "field-history-title");
  };
  root.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const open = target.closest<HTMLButtonElement>("button[data-open-field-history]");
    if (open) {
      fieldHistorySelection = {
        recipeId: open.dataset.fieldHistoryRecipe!,
        inputKind: open.dataset.fieldHistoryKind as "measurement" | "option",
        inputKey: open.dataset.fieldHistoryKey!,
        page: 0,
      };
      const showFieldHistory = (): void => {
        if (!isCurrentMount() || pendingLoad) return;
        renderFieldHistory();
        if (!fieldHistoryDialog.open) {
          if (typeof fieldHistoryDialog.showModal === "function") fieldHistoryDialog.showModal();
          else fieldHistoryDialog.setAttribute("open", "");
        }
        fieldHistoryDialog.querySelector<HTMLElement>("#field-history-title")?.focus();
      };
      if (!projectWorkflow) {
        showFieldHistory();
      } else {
        void flushPendingFieldObservations!().then(showFieldHistory).catch((error: unknown) => {
          const message = error instanceof Error
            ? error.message
            : "Pending field history could not be saved; the displayed history is the last saved version.";
          projectPersistenceState.textContent = message;
          projectPersistenceState.dataset.state = "failed";
        });
      }
      return;
    }
    const page = target.closest<HTMLButtonElement>("button[data-field-history-page]");
    if (page && fieldHistorySelection) {
      fieldHistorySelection.page = Number(page.dataset.fieldHistoryPage);
      renderFieldHistory();
      return;
    }
    if (target.closest("button[data-close-field-history]")) {
      closeFieldHistory();
    }
  });
  root.addEventListener("input", (event) => {
    const input = (event.target as HTMLElement).closest<HTMLInputElement>('input[data-action^="capture-edit-"]');
    if (!input) return;
    const fieldId = input.dataset.fieldId;
    if (!fieldId) return;
    const definition = getFieldDefinitions(recipe.name).find((field) => field.id === fieldId);
    const previous = captureDrafts.get(fieldId) ?? emptyCaptureDraft(definition?.unit ?? "cm");
    switch (input.dataset.action) {
      case "capture-edit-raw": captureDrafts.set(fieldId, { ...previous, rawValue: input.value, error: null }); break;
      case "capture-edit-source": captureDrafts.set(fieldId, { ...previous, sourceNote: input.value }); break;
      case "capture-edit-method": captureDrafts.set(fieldId, { ...previous, method: input.value }); break;
      case "capture-edit-date": captureDrafts.set(fieldId, { ...previous, captureDate: input.value }); break;
    }
    scheduleCaptureSave();
  });
  root.addEventListener("change", (event) => {
    const select = (event.target as HTMLElement).closest<HTMLSelectElement>('select[data-action^="capture-change-"]');
    if (!select) return;
    const fieldId = select.dataset.fieldId;
    if (!fieldId) return;
    const definition = getFieldDefinitions(recipe.name).find((field) => field.id === fieldId);
    const previous = captureDrafts.get(fieldId) ?? emptyCaptureDraft(definition?.unit ?? "cm");
    if (select.dataset.action === "capture-change-unit") {
      captureDrafts.set(fieldId, { ...previous, unit: select.value, error: null });
    } else if (select.dataset.action === "capture-change-measurer") {
      captureDrafts.set(fieldId, { ...previous, measurer: select.value as CaptureMeasurer | "" });
    }
    scheduleCaptureSave();
  });
  root.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-control-page-step]");
    if (!button || button.disabled) return;
    const select = root.querySelector<HTMLSelectElement>("#control-page-select")!;
    const next = select.options[select.selectedIndex + Number(button.dataset.controlPageStep)];
    setControlPage(Number(next.value));
  });

  // Guidance rows are rebuilt every draw, so the stable host delegates their
  // correction affordance back to the matching control. This keeps warnings
  // actionable even when the controls are far away or the panel has wrapped.
  guidanceHost.addEventListener("click", (e) => {
    const element = e.target as HTMLElement;
    const restore = element.closest<HTMLButtonElement>("button[data-restore-guidance]");
    if (restore) {
      const field = restore.dataset.restoreGuidance;
      if (field) {
        ignoredGuidance.delete(field);
        draw();
      }
      return;
    }
    // Panel rows carry the same Set-aside affordance as canvas spatial cues,
    // so warnings without a canvas target (surface artwork) can be dismissed too.
    const ignore = element.closest<HTMLButtonElement>("button[data-ignore-guidance]");
    if (ignore) {
      const field = ignore.dataset.ignoreGuidance;
      if (field) {
        ignoredGuidance.add(field);
        draw();
      }
      return;
    }
    const target = element.closest<HTMLButtonElement>("button[data-guidance-focus]");
    if (!target) return;
    const field = target.dataset.guidanceFocus;
    if (!field) return;
    focusGuidanceField(field);
  });

  // The canvas preview is transient. A completed gesture becomes one durable,
  // source-fingerprinted semantic operation shared by the selected size and run.
  const handleAt = (
    e: MouseEvent,
    piece: Piece,
    roleId: string,
  ): { handle: Handle | null; at: ReturnType<typeof viewboxPointToCm> } => {
    const svg = canvasHost.querySelector("svg")!;
    const vb = editorViewBox(piece);
    const at = viewboxPointToCm(e.clientX, e.clientY, svg.getBoundingClientRect(), vb);
    const handles = semanticEditorHandles(recipe.name, block({ [roleId]: piece }, []), roleId);
    return { handle: nearestHandle(handles, at, 2), at };
  };
  const commitSemanticMove = (
    anchorId: string,
    delta: { readonly x: number; readonly y: number },
  ): boolean => {
    if (!Number.isFinite(delta.x) || !Number.isFinite(delta.y)) {
      editedFront = null;
      dragStart = null;
      semanticEditFeedback = "The edit was not saved because its movement was not finite.";
      draw();
      return false;
    }
    if (Math.hypot(delta.x, delta.y) < 1e-9) return false;
    if (!semanticEditCanMutate()) {
      editedFront = null;
      dragStart = null;
      semanticEditFeedback = "Editing is paused until the current source is verified or its saved edits are rebased.";
      draw();
      return false;
    }
    // semanticEditCanMutate resolved these same inputs synchronously, so the
    // source cannot change between the guard and this read.
    const source = resolveSemanticSource();
    try {
      const document = semanticEdits ?? emptySemanticEditDocument(
        recipe.name, source.fingerprint!, source.sourceInputs,
      );
      const operation = createAnchorMoveOperation(
        recipe.name, source.fingerprint!, source.baseBlock!, nextSemanticOperationId(), anchorId, delta,
      );
      semanticEdits = appendSemanticEditOperations(document, [operation]);
      semanticEvaluationCache = null;
      editedFront = null;
      dragStart = null;
      selectedId = anchorId;
      semanticEditFeedback = "Edit saved to this style and checked across its registered sizes.";
      markOutputDirty();
      draw();
      return true;
    } catch (error) {
      editedFront = null;
      dragStart = null;
      semanticEditFeedback = error instanceof Error ? error.message : "The edit could not be saved.";
      draw();
      return false;
    }
  };
  canvasHost.addEventListener("mousedown", (e) => {
    if (view !== "edit" || previewActive || inputErrors().size > 0 || !semanticEditCanMutate()) return;
    const piece = editedFront ?? semanticEditorPieceForRole(semanticSizeBlock(selectedOutputStep()), editRoleId);
    withSemanticEditorPiece(piece, (currentPiece) => {
      const hit = handleAt(e, currentPiece, editRoleId);
      if (hit.handle) {
        dragStart = { handle: hit.handle, piece: currentPiece, roleId: editRoleId };
        selectedId = hit.handle.id;
        draw();
      }
    });
  });
  canvasHost.addEventListener("change", (e) => {
    const target = e.target as HTMLElement;
    const roleSelect = target.closest<HTMLSelectElement>("#editor-role");
    if (roleSelect) {
      if (roleSelect.value !== editRoleId) {
        editRoleId = roleSelect.value;
        editedFront = null;
        selectedId = null;
        draw();
      }
      return;
    }
    const input = target.closest<HTMLInputElement>("input[data-editor-coordinate]");
    if (!input || view !== "edit" || inputErrors().size > 0 || !semanticEditCanMutate()) return;
    const axis = input.dataset.editorAxis;
    const raw = input.value.trim();
    const value = raw === "" ? NaN : Number(raw);
    if ((axis !== "x" && axis !== "y") || !Number.isFinite(value)) {
      input.setAttribute("aria-invalid", "true");
      input.setCustomValidity("Enter a finite coordinate.");
      return;
    }
    input.setAttribute("aria-invalid", "false");
    input.setCustomValidity("");
    const piece = editedFront ?? semanticEditorPieceForRole(semanticSizeBlock(selectedOutputStep()), editRoleId);
    withSemanticEditorPiece(piece, (currentPiece) => {
      const handle = semanticEditorHandles(recipe.name, block({ [editRoleId]: currentPiece }, []), editRoleId)
        .find((candidate) => candidate.id === input.dataset.editorHandleId);
      if (!handle) return;
      commitSemanticMove(handle.id, {
        x: axis === "x" ? value - handle.pos.x : 0,
        y: axis === "y" ? value - handle.pos.y : 0,
      });
    });
  });
  addMountWindowListener("mousemove", (e) => {
    if (!dragStart) return;
    editedFront = moveHandle(dragStart.piece, dragStart.handle, handleAt(e, dragStart.piece, dragStart.roleId).at);
    draw();
  });
  addMountWindowListener("mouseup", () => {
    if (!dragStart) return;
    const start = dragStart;
    const moved = editedFront;
    dragStart = null;
    if (!moved) return;
    const finalHandle = semanticEditorHandles(recipe.name, block({ [start.roleId]: moved }, []), start.roleId)
      .find((handle) => handle.id === start.handle.id);
    // Moving a handle changes only its coordinates. Recipe role, adjacent edge
    // names, and the semantic ID remain stable across this operation.
    if (!finalHandle) {
      editedFront = null;
      semanticEditFeedback = "The dragged pattern anchor could not be resolved; no edit was saved.";
      draw();
      return;
    }
    const didMove = Math.hypot(finalHandle.pos.x - start.handle.pos.x, finalHandle.pos.y - start.handle.pos.y) >= 1e-9;
    if (!didMove) {
      editedFront = null;
      draw();
      return;
    }
    commitSemanticMove(start.handle.id, {
      x: finalHandle.pos.x - start.handle.pos.x,
      y: finalHandle.pos.y - start.handle.pos.y,
    });
  });
  const clearSemanticEdits = (): void => {
    semanticEdits = null;
    semanticEvaluationCache = null;
    editedFront = null;
    dragStart = null;
    selectedId = null;
    semanticEditFeedback = "All saved pattern edits were cleared from this style.";
    markOutputDirty();
    draw();
  };
  canvasHost.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const zoomButton = target.closest<HTMLButtonElement>("button[data-inspection-zoom]");
    if (zoomButton) {
      const action = zoomButton.dataset.inspectionZoom;
      inspectionZoom = action === "fit" ? 1
        : action === "in" ? Math.min(2.5, inspectionZoom + 0.25)
          : Math.max(0.5, inspectionZoom - 0.25);
      applyInspectionPresentation();
      renderSpatialGuidance();
      return;
    }
    const id = target.id;
    if (id === "editor-reset") {
      clearSemanticEdits();
    } else if (id === "editor-undo" && semanticEdits && semanticEditCanMutate()) {
      semanticEdits = undoSemanticEdit(semanticEdits);
      semanticEvaluationCache = null;
      editedFront = null;
      semanticEditFeedback = "Last pattern edit undone.";
      markOutputDirty();
      draw();
    } else if (id === "editor-redo" && semanticEdits && semanticEditCanMutate()) {
      semanticEdits = redoSemanticEdit(semanticEdits);
      semanticEvaluationCache = null;
      editedFront = null;
      semanticEditFeedback = "Pattern edit restored.";
      markOutputDirty();
      draw();
    } else if (id === "editor-rebase" && semanticEdits) {
      const source = resolveSemanticSource();
      if (source.status !== "ready" || !source.baseBlock || !source.fingerprint) {
        semanticEditFeedback = source.error ?? "Rebase is waiting for source verification.";
        draw();
        return;
      }
      const result = rebaseSemanticEditDocument(
        semanticEdits, recipe, source.baseBlock, source.fingerprint, source.sourceInputs,
      );
      if (!result.ok) {
        semanticEditFeedback = result.issues.map((issue) => issue.message).join(" ");
        draw();
        return;
      }
      semanticEdits = result.document;
      semanticEvaluationCache = null;
      editedFront = null;
      semanticEditFeedback = "Edits rebased to the reviewed current source. Review every size before export.";
      markOutputDirty();
      draw();
    }
  });

  const setGarment = (
    name: string,
    afterSelection?: () => void,
    starterOptionKeys: readonly string[] = [],
    nextTeeConstruction: TeeConstruction = teeConstruction,
  ): void => {
    if (customOneSizeStyle() && name !== recipe.name) {
      flash("This custom one-size style keeps its garment. Create another style to design a different garment.", UI_INLINE.lineActive);
      return;
    }
    if (name === "tee" && nextTeeConstruction !== teeConstruction && semanticEdits !== null) {
      flash("Clear pattern edits before changing Tee construction. The saved edit basis is construction-specific.", UI_INLINE.lineActive);
      const constructionSelect = root.querySelector<HTMLSelectElement>("#tee-construction");
      if (constructionSelect) constructionSelect.value = teeConstruction;
      return;
    }
    const captureUnwritten = captureSaveError !== null || captureSaveTimer !== null || captureWritesPending > 0;
    if (projectWorkflow && (captureUnwritten || writesPending())) {
      afterPendingWrites(captureUnwritten ? flushCaptureSave : flushPendingFieldObservations!,
        () => setGarment(name, afterSelection, starterOptionKeys, nextTeeConstruction),
        (error) => {
          const message = error instanceof Error ? error.message : "Pending field history could not be saved.";
          projectPersistenceState.textContent = message;
          projectPersistenceState.dataset.state = "failed";
          flash(message, UI_INLINE.lineActive);
        });
      return;
    }
    patternMeasurementNavigation = null;
    patternMeasurementFeedback = "";
    const previousRecipe = recipe.name;
    const previousConstruction = teeConstruction;
    teeConstruction = nextTeeConstruction;
    recipe = garmentForConstruction(name, teeConstruction);
    if (previousRecipe !== recipe.name || previousConstruction !== teeConstruction) starterOrigin = null;
    // Choosing the current garment again leaves its guided state alone.
    if (previousRecipe !== recipe.name) {
      setRouteAside();
      takeRoute(projectWorkflow?.snapshot.activeStyle.id, recipe.name);
      editorReturnNotice = false;
    }
    if (!materialSelectionExplicit) {
      const defaultMaterial = defaultStretchFabricForGarment(recipe.name);
      stretchFabric = STRETCH_FABRICS.find((f) => f.name === defaultMaterial)!;
      stretchSelect.value = stretchFabric.name;
      syncMaterialCards();
    }
    selectedControlPages.clear();
    hoveredDim = null;
    focusedDim = null;
    highlightDim(null);
    syncBodyCroquisButton(bodyCroquisBtns.frontBack, bodyCroquisView === "front-back");
    syncBodyCroquisButton(bodyCroquisBtns.front, bodyCroquisView === "front");
    syncBodyCroquisButton(bodyCroquisBtns.back, bodyCroquisView === "back");
    syncBodyCroquisButton(bodyCroquisBtns.side, bodyCroquisView === "side");
    const availableStyles = stylesForCurrentStarter();
    if (!availableStyles.some((style) => style.name === targetStyle)) targetStyle = availableStyles[0].name;
    afterSelection?.();
    syncGarmentCards();
    editedFront = null; // a new garment or construction invalidates the semantic source and preview
    dragStart = null;
    semanticEdits = previousConstruction === teeConstruction && semanticEdits?.recipeId === recipe.name
      ? semanticEdits : null;
    semanticSourceCache = null;
    semanticEvaluationCache = null;
    const roleDraft = recipe.name === "jeans"
      ? recipe.draft(STANDARD_M, defaultGarmentOptions(recipe.options!))
      : recipe.draft(measurements, recipeOptions());
    editRoleId = resolveSemanticEditorRole(recipe.editRole, Object.keys(roleDraft.roles));
    selectedId = null;
    // Re-render the measurement panel to this garment's fields (a skirt shows
    // waist/hip, not chest/sleeve), then re-attach its listeners.
    root.querySelector<HTMLElement>("#controls-panel")!.outerHTML = controlsMarkup(
      measurements, activeMeasurementFields(), activeOptionDefinitions(), recipeOptions(), recipe.name, activeFieldObservations(),
      starterFieldLabelOverrides(starterOrigin?.entryId));
    wireMeasurementInputs();
    const constructionSelect = root.querySelector<HTMLSelectElement>("#tee-construction");
    const constructionControls = root.querySelector<HTMLElement>("#tee-construction-controls");
    if (constructionSelect) constructionSelect.value = teeConstruction;
    if (constructionControls) constructionControls.hidden = recipe.name !== "tee";
    if (projectWorkflow) {
      for (const inputKey of starterOptionKeys) {
        const input = [...root.querySelectorAll<HTMLInputElement>("input[data-option]")]
          .find((candidate) => candidate.dataset.option === inputKey);
        input?.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
    syncExportSizes();
    const fromCatalog = root.querySelector<HTMLElement>("#infini-shell")!.dataset.studioRoute === "catalog";
    if (fromCatalog) {
      studioNavigation.navigate("design");
    }
    if (afterSelection || fromCatalog) setStep("measure");
    applyDisclosure();
    markOutputDirty();
    draw();
  };
  GARMENTS.forEach((g) => {
    root.querySelector<HTMLButtonElement>(`#garment-${g.name}`)!
      .addEventListener("click", () => {
        if (g.name === "polo" && (starterOrigin?.entryId === POLO_CLASSIC_TWO_BUTTON_ENTRY_ID
          || starterOrigin?.entryId === POLO_BAND_COLLAR_ENTRY_ID
          || starterOrigin?.entryId === POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID
          || starterOrigin?.entryId === POLO_RELAXED_ENTRY_ID
          || starterOrigin?.entryId === POLO_CROPPED_ENTRY_ID
          || starterOrigin?.entryId === POLO_LOW_EASE_ENTRY_ID
          || starterOrigin?.entryId === POLO_LONGLINE_ENTRY_ID
          || starterOrigin?.entryId === POLO_ZIP_PLACKET_ENTRY_ID)) {
          garmentOptions = {
            ...garmentOptions,
            polo: { ...garmentOptions.polo!, buttonCount: DEFAULT_POLO_OPTIONS.buttonCount },
          };
          if (starterOrigin.entryId === POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID) {
            measurements = { ...measurements, sleeveLength: STANDARD_M.sleeveLength };
          }
          starterOrigin = null;
        }
        // Selecting the generic Skirt while a skirt blank is active does not
        // change the recipe name, so setGarment's recipe-change cleanup cannot
        // clear the entry-scoped controls on its own.
        if (g.name === "skirt" && (starterOrigin?.entryId === SKIRT_A_LINE_ENTRY_ID
            || starterOrigin?.entryId === SKIRT_PENCIL_ENTRY_ID
            || starterOrigin?.entryId === SKIRT_GATHERED_ENTRY_ID
            || starterOrigin?.entryId === SKIRT_BOX_PLEAT_ENTRY_ID
            || starterOrigin?.entryId === SKIRT_TIERED_ENTRY_ID
            || starterOrigin?.entryId === SKIRT_WRAP_ENTRY_ID
            || starterOrigin?.entryId === SKIRT_CIRCLE_ENTRY_ID
            || starterOrigin?.entryId === SKIRT_BIAS_CUT_ENTRY_ID)) starterOrigin = null;
        // A Trouser blank shares its recipe root with the generic selector.
        // Selecting the root clears only the catalog identity and keeps the
        // maker's current editable measurements and options.
        if (g.name === "trouser" && (starterOrigin?.entryId === TROUSER_CLASSIC_STRAIGHT_ENTRY_ID
          || starterOrigin?.entryId === TROUSER_WIDE_LEG_ENTRY_ID
          || starterOrigin?.entryId === TROUSER_TAPERED_ENTRY_ID
          || starterOrigin?.entryId === TROUSER_BARREL_LEG_ENTRY_ID
          || starterOrigin?.entryId === TROUSER_BOOTCUT_ENTRY_ID
          || starterOrigin?.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID
          || starterOrigin?.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID
          || starterOrigin?.entryId === TROUSER_CARGO_ENTRY_ID)) {
          if (starterOrigin.entryId === TROUSER_BARREL_LEG_ENTRY_ID || starterOrigin.entryId === TROUSER_BOOTCUT_ENTRY_ID
            || starterOrigin.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID
            || starterOrigin.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID
            || starterOrigin.entryId === TROUSER_CARGO_ENTRY_ID) {
            const trouserOptions = { ...(garmentOptions.trouser ?? {}) };
            if (starterOrigin.entryId === TROUSER_BARREL_LEG_ENTRY_ID) {
              delete trouserOptions.barrelBowCm;
              delete trouserOptions[TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY];
            }
            if (starterOrigin.entryId === TROUSER_BOOTCUT_ENTRY_ID) {
              delete trouserOptions[TROUSER_BOOTCUT_PROFILE_ROUTE_KEY];
            }
            if (starterOrigin.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID) {
              delete trouserOptions.frontPleatIntakeCm;
              delete trouserOptions.frontPleatOffsetCm;
              delete trouserOptions.frontPleatStitchDepthCm;
              delete trouserOptions[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY];
            }
            if (starterOrigin.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID) {
              delete trouserOptions.waistGatherRatio;
              delete trouserOptions.casingDepthCm;
              delete trouserOptions[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY];
            }
            if (starterOrigin.entryId === TROUSER_CARGO_ENTRY_ID) {
              delete trouserOptions.cargoPocketWidthCm;
              delete trouserOptions.cargoPocketHeightCm;
              delete trouserOptions.cargoPleatIntakeCm;
              delete trouserOptions.cargoFlapDepthCm;
              delete trouserOptions.cargoPocketVerticalOffsetCm;
              delete trouserOptions[TROUSER_CARGO_PROFILE_ROUTE_KEY];
            }
            garmentOptions = { ...garmentOptions, trouser: trouserOptions };
          }
          starterOrigin = null;
        }
        setGarment(g.name);
      });
  });
  root.querySelectorAll<HTMLButtonElement>("[data-starter-entry-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const entry = starterEntryById(button.dataset.starterEntryId ?? "");
      if (!entry) return;
      setGarment(entry.recipeId, () => {
        if (starterOrigin?.entryId === TROUSER_CARGO_ENTRY_ID
          && entry.entryId !== TROUSER_CARGO_ENTRY_ID) {
          const trouserOptions = { ...(garmentOptions.trouser ?? {}) };
          delete trouserOptions.cargoPocketWidthCm;
          delete trouserOptions.cargoPocketHeightCm;
          delete trouserOptions.cargoPleatIntakeCm;
          delete trouserOptions.cargoFlapDepthCm;
          delete trouserOptions.cargoPocketVerticalOffsetCm;
          delete trouserOptions[TROUSER_CARGO_PROFILE_ROUTE_KEY];
          garmentOptions = { ...garmentOptions, trouser: trouserOptions };
        }
        if (starterOrigin?.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID
          && entry.entryId !== TROUSER_ELASTIC_PULLON_ENTRY_ID) {
          const trouserOptions = { ...(garmentOptions.trouser ?? {}) };
          delete trouserOptions.waistGatherRatio;
          delete trouserOptions.casingDepthCm;
          delete trouserOptions[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY];
          garmentOptions = { ...garmentOptions, trouser: trouserOptions };
        }
        targetStyle = entry.configuration.targetStyle;
        measurements = { ...measurements, ...entry.configuration.measurements };
        garmentOptions = {
          ...garmentOptions,
          [entry.recipeId]: { ...(garmentOptions[entry.recipeId] ?? {}), ...entry.configuration.options },
        };
        starterOrigin = starterOriginForEntry(entry);
      }, Object.keys(entry.configuration.options), entry.teeConstruction ?? "set-in");
    });
  });
  const teeConstructionSelect = root.querySelector<HTMLSelectElement>("#tee-construction")!;
  teeConstructionSelect.addEventListener("change", () => {
    if (teeConstructionSelect.value !== "set-in" && teeConstructionSelect.value !== "raglan") return;
    if (recipe.name !== "tee" || teeConstructionSelect.value === teeConstruction) return;
    setGarment("tee", undefined, [], teeConstructionSelect.value);
  });
  const syncGarmentChoices = (): void => {
    GARMENTS.forEach((g) => {
      const button = root.querySelector<HTMLButtonElement>(`#garment-${g.name}`)!;
      button.disabled = customOneSizeStyle() && g.name !== recipe.name;
      button.title = button.disabled ? "Create another style to design a different garment." : "";
    });
  };
  syncGarmentChoices();

  const widthInput = root.querySelector<HTMLInputElement>("#fabric-width")!;
  widthInput.addEventListener("input", () => {
    fabricWidthRaw = widthInput.value;
    if (!fabricWidthError()) fabricWidth = parseFabricWidth();
    markOutputDirty(false, true);
    draw();
  });

  const single = root.querySelector<HTMLButtonElement>("#nest-single")!;
  const marker = root.querySelector<HTMLButtonElement>("#nest-marker")!;
  const setScope = (s: "single" | "marker"): void => {
    if (s === "marker" && markerSelectionBlocked()) {
      flash(markerAvailabilityTitle(), UI_INLINE.lineActive);
      return;
    }
    nestScope = s;
    // nestScope is a persisted workspace preference saved with the next Save.
    // Switching Single/Marker is preview-only and does not mark design or
    // output content unsaved; fabric dimensions and other nesting inputs do.
    single.style.background = s === "single" ? UI_INLINE.lineActive : "transparent";
    single.style.color = s === "single" ? UI_INLINE.background : UI_INLINE.label;
    single.setAttribute("aria-pressed", String(s === "single"));
    marker.style.background = s === "marker" ? UI_INLINE.lineActive : "transparent";
    marker.disabled = markerSelectionBlocked();
    marker.title = markerAvailabilityTitle();
    marker.style.color = s === "marker" ? UI_INLINE.background : UI_INLINE.label;
    marker.setAttribute("aria-pressed", String(s === "marker"));
    draw();
  };
  marker.disabled = markerSelectionBlocked();
  marker.title = markerAvailabilityTitle();
  single.addEventListener("click", () => setScope("single"));
  marker.addEventListener("click", () => setScope("marker"));

  // Nesting-intelligence planning inputs. Raw strings stay verbatim (invalid
  // included); the estimators only ever see validated numbers. Planning edits
  // never pause the draft — they mark output dirty like fabric-width edits.
  const bufferInput = root.querySelector<HTMLInputElement>("#nest-buffer")!;
  bufferInput.addEventListener("input", () => {
    nestBufferRaw = bufferInput.value;
    markOutputDirty(false, true);
    draw();
  });
  const availableInput = root.querySelector<HTMLInputElement>("#nest-available")!;
  availableInput.addEventListener("input", () => {
    nestAvailableRaw = availableInput.value;
    markOutputDirty(false, true);
    draw();
  });
  const napInput = root.querySelector<HTMLInputElement>("#nest-nap")!;
  napInput.addEventListener("change", () => {
    nestNap = napInput.checked;
    markOutputDirty(false, true);
    draw();
  });
  const syncNestIntelInputs = (): void => {
    bufferInput.value = nestBufferRaw;
    availableInput.value = nestAvailableRaw;
    napInput.checked = nestNap;
  };
  // Wire the measurement rows: value inputs + body-view hover linking. Extracted
  // so it can re-run after the controls panel is re-rendered on a garment switch
  // (a garment with different fields renders different inputs).
  const highlightDim = (field: string | null): void => {
    activeDim = field;
    spotlight(field);
  };
  const syncDimSpotlight = (): void => highlightDim(focusedDim ?? hoveredDim);
  const reportFieldImpact = (impact: FieldArtifactDependency | undefined): void => {
    const status = root.querySelector<HTMLElement>("#field-impact-status");
    if (!impact || !status) return;
    status.hidden = false;
    status.dataset.fieldId = impact.fieldId;
    status.querySelector<HTMLElement>("#field-impact-summary")!.textContent = impact.notRepresented.length
      ? `${impact.fieldLabel} changes the illustration and guidance only. ${impact.notRepresentedExplanation!}`
      : `${impact.fieldLabel} changed. The open view updates now; review highlighted checks before exporting.`;
    status.querySelector<HTMLElement>("#field-impact-details")!.textContent = describeFieldArtifactImpact(impact);
  };
  const wireMeasurementInputs = (): void => {
    const recordFieldChange = (recipeId: string, inputKind: "measurement" | "option", inputKey: string): Promise<string | null> => {
      // The only callers are guarded by the project-aware schedule/commit handlers.
      const workflow = projectWorkflow!;
      if (recipe.name !== recipeId) return Promise.resolve(null);
      const styleId = workflow.snapshot.activeStyle.id;
      return workflow.recordFieldHistory(styleId, captureRecoveryFile(), {
        recipeId,
        inputKind,
        inputKey,
      }).then(() => {
        if (workflow.snapshot.activeStyle.id !== styleId || recipe.name !== recipeId) return null;
        if (projectPersistenceState.dataset.state === "failed" || projectPersistenceState.dataset.state === "stale") {
          return null;
        }
        syncFieldSourceSummaries();
        const saved = outputRevision === savedRevision;
        projectPersistenceState.textContent = saved
          ? "Saved in this style · field history recorded"
          : "Unsaved changes · field value history recorded";
        projectPersistenceState.dataset.state = saved ? "saved" : "unsaved";
        return null;
      }).catch((error: unknown) => {
        if (workflow.snapshot.activeStyle.id !== styleId || recipe.name !== recipeId) return null;
        const code = (error as { code?: unknown } | null)?.code;
        const message = code === "conflict"
          ? "Stale project · reload before recording field history."
          : "Field history save failed · exact input is unsaved in this window; retry before leaving.";
        projectPersistenceState.textContent = message;
        projectPersistenceState.dataset.state = code === "conflict" ? "stale" : "failed";
        return message;
      });
    };
    const observationTimerKey = (styleId: string, recipeId: string, inputKind: "measurement" | "option", inputKey: string): string =>
      `${styleId}:${recipeId}:${inputKind}:${inputKey}`;
    const trackFieldObservationWrite = (write: Promise<string | null>): void => {
      activeFieldObservationWrites.add(write);
      void write.finally(() => activeFieldObservationWrites.delete(write));
    };
    const scheduleFieldObservation = (recipeId: string, inputKind: "measurement" | "option", inputKey: string): void => {
      if (!projectWorkflow) return;
      const styleId = projectWorkflow.snapshot.activeStyle.id;
      const key = observationTimerKey(styleId, recipeId, inputKind, inputKey);
      const existing = pendingFieldObservationTimers.get(key);
      if (existing) window.clearTimeout(existing.timer);
      const timer = window.setTimeout(() => {
        pendingFieldObservationTimers.delete(key);
        // A delayed callback from a detached/replaced app mount must not write
        // its captured draft after another mount has loaded the current style.
        if (isCurrentMount() && root.isConnected
          && projectWorkflow.snapshot.activeStyle.id === styleId && recipe.name === recipeId) {
          trackFieldObservationWrite(recordFieldChange(recipeId, inputKind, inputKey));
        }
      }, 350);
      pendingFieldObservationTimers.set(key, { timer, styleId, recipeId, inputKind, inputKey });
    };
    const commitFieldObservation = (recipeId: string, inputKind: "measurement" | "option", inputKey: string): void => {
      if (!projectWorkflow) return;
      const key = observationTimerKey(projectWorkflow.snapshot.activeStyle.id, recipeId, inputKind, inputKey);
      const existing = pendingFieldObservationTimers.get(key);
      if (existing) window.clearTimeout(existing.timer);
      pendingFieldObservationTimers.delete(key);
      trackFieldObservationWrite(recordFieldChange(recipeId, inputKind, inputKey));
    };
    if (projectWorkflow) {
      const workflow = projectWorkflow;
      flushPendingFieldObservations = async (): Promise<void> => {
      while (true) {
        const activeStyleId = workflow.snapshot.activeStyle.id;
        for (const [key, pending] of [...pendingFieldObservationTimers]) {
          window.clearTimeout(pending.timer);
          pendingFieldObservationTimers.delete(key);
          if (pending.styleId === activeStyleId && pending.recipeId === recipe.name) {
            trackFieldObservationWrite(recordFieldChange(pending.recipeId, pending.inputKind, pending.inputKey));
          }
        }
        const results = await Promise.all([...activeFieldObservationWrites]);
        const failure = results.find((message) => message !== null);
        if (failure) throw new Error(failure);
        if (pendingFieldObservationTimers.size === 0 && activeFieldObservationWrites.size === 0) return;
      }
      };
      const flushProjectEditorState = flushPendingFieldObservations;
      flushPendingFieldObservations = async (): Promise<void> => {
        await flushProjectEditorState?.();
        await flushCaptureSave();
      };
    }
    root.querySelectorAll<HTMLInputElement>("input[data-field]").forEach((input) => {
      const field = FIELDS.find((f) => f.id === input.dataset.field)!;
      const recipeId = recipe.name;
      input.addEventListener("input", () => {
        measurements = applyChange(measurements, field, input.value);
        markOutputDirty();
        draw();
        reportFieldImpact(getFieldArtifactDependency(recipeId, "measurement", field.id));
        scheduleFieldObservation(recipeId, "measurement", field.id);
      });
      const persistMeasurementObservation = (): void => commitFieldObservation(recipeId, "measurement", field.id);
      input.addEventListener("change", persistMeasurementObservation);
      input.addEventListener("focusout", persistMeasurementObservation);
    });
    root.querySelectorAll<HTMLInputElement>("input[data-option]").forEach((input) => {
      const id = input.dataset.option!;
      const recipeId = recipe.name;
      input.addEventListener("input", () => {
        const value = input.value.trim() === "" ? NaN : Number(input.value);
        const storedOptions = { ...(garmentOptions[recipe.name] ?? {}), ...recipeOptions(), [id]: value };
        delete storedOptions[TROUSER_TAPERED_PROFILE_ROUTE_KEY];
        delete storedOptions[TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY];
        delete storedOptions[TROUSER_BOOTCUT_PROFILE_ROUTE_KEY];
        delete storedOptions[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY];
        delete storedOptions[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY];
        delete storedOptions[TROUSER_CARGO_PROFILE_ROUTE_KEY];
        garmentOptions = {
          ...garmentOptions,
          [recipe.name]: storedOptions,
        };
        editedFront = null;
        markOutputDirty();
        draw();
        reportFieldImpact(getFieldArtifactDependency(recipeId, "option", id));
        scheduleFieldObservation(recipeId, "option", id);
      });
      const persistOptionObservation = (): void => commitFieldObservation(recipeId, "option", id);
      input.addEventListener("change", persistOptionObservation);
      input.addEventListener("focusout", persistOptionObservation);
    });
    root.querySelectorAll<HTMLButtonElement>("[data-set-option]").forEach((button) => {
      button.addEventListener("click", () => {
        const id = button.dataset.setOption!;
        const definition = optionDefinitionsForRecipe().find((option) => option.id === id)!;
        const input = root.querySelector<HTMLInputElement>(`input[data-option="${id}"]`);
        if (!input) return;
        input.disabled = false;
        input.value = String(definition.fallbackMeasurement ? measurements[definition.fallbackMeasurement] : definition.defaultValue);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.focus();
      });
    });
    root.querySelectorAll<HTMLButtonElement>("[data-reset-option]").forEach((button) => {
      button.addEventListener("click", () => {
        const id = button.dataset.resetOption!;
        const definition = optionDefinitionsForRecipe().find((option) => option.id === id)!;
        if (definition.appliesToStyle !== undefined && definition.appliesToStyle !== targetStyle) return;
        const explicit = { ...garmentOptions[recipe.name]! };
        delete explicit[id];
        garmentOptions = { ...garmentOptions, [recipe.name]: explicit };
        editedFront = null;
        markOutputDirty();
        draw();
        scheduleFieldObservation(recipe.name, "option", id);
        commitFieldObservation(recipe.name, "option", id);
      });
    });
    root.querySelectorAll<HTMLElement>("[data-dim-row]").forEach((row) => {
      const field = row.dataset.dimRow!;
      row.addEventListener("mouseenter", () => {
        hoveredDim = field;
        syncDimSpotlight();
      });
      row.addEventListener("mouseleave", () => {
        if (hoveredDim === field) hoveredDim = null;
        syncDimSpotlight();
      });
      row.addEventListener("focusin", () => {
        focusedDim = field;
        syncDimSpotlight();
      });
      row.addEventListener("focusout", () => {
        if (focusedDim === field) focusedDim = null;
        syncDimSpotlight();
      });
    });
  };
  wireMeasurementInputs();

  // +/- buttons are delegated from the stable root because controls are
  // replaced when the garment changes and editor coordinates are rebuilt on
  // every edit. A short delay followed by a steady repeat makes click/hold
  // useful without changing the direct-entry or validation contract.
  let activeStepper: HTMLButtonElement | null = null;
  let repeatDelay = 0;
  let repeatInterval = 0;
  let suppressNextStepperClick: HTMLButtonElement | null = null;
  const stopStepperRepeat = (suppressClick: boolean): void => {
    if (repeatDelay !== 0) window.clearTimeout(repeatDelay);
    if (repeatInterval !== 0) window.clearInterval(repeatInterval);
    if (suppressClick && activeStepper) suppressNextStepperClick = activeStepper;
    repeatDelay = 0;
    repeatInterval = 0;
    activeStepper = null;
  };
  registerMountCleanup(() => stopStepperRepeat(false));
  const stepFromButton = (button: HTMLButtonElement): HTMLButtonElement | null => {
    if (button.disabled) return null;
    const control = button.closest<HTMLElement>("[data-range-control]");
    const input = control?.querySelector<HTMLInputElement>("input");
    if (!control || !input) return null;
    const step = Number(control.dataset.rangeStep);
    if (!Number.isFinite(step) || step <= 0) return null;
    const min = control.dataset.rangeMin === undefined ? undefined : Number(control.dataset.rangeMin);
    const max = control.dataset.rangeMax === undefined ? undefined : Number(control.dataset.rangeMax);
    const direction: -1 | 1 = button.dataset.stepDirection === "1" ? 1 : -1;
    input.value = stepNumericValue(input.value, direction, step, min, max);
    const eventName = input.matches("[data-editor-coordinate]") ? "change"
      : input.matches("[data-surface-index]") ? "surface-step" : "input";
    input.dispatchEvent(new Event(eventName, { bubbles: true }));
    if (input.matches("[data-field], [data-option]")) {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const nextInput = input.id
      ? [...root.querySelectorAll<HTMLInputElement>("input")].find((candidate) => candidate.id === input.id) ?? input
      : input;
    nextInput?.focus();
    return root.querySelector<HTMLButtonElement>(
      `button[data-step-target="${control.dataset.rangeControl}"][data-step-direction="${direction}"]`
    );
  };
  root.addEventListener("pointerdown", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-step-direction]");
    if (!button || button.disabled) return;
    e.preventDefault();
    stopStepperRepeat(false);
    suppressNextStepperClick = null;
    activeStepper = stepFromButton(button);
    if (!activeStepper) return;
    repeatDelay = window.setTimeout(() => {
      if (!activeStepper || activeStepper.disabled || !root.contains(activeStepper)) {
        stopStepperRepeat(false);
        return;
      }
      repeatDelay = 0;
      repeatInterval = window.setInterval(() => {
        const current = activeStepper;
        if (!current || current.disabled || !root.contains(current)) {
          stopStepperRepeat(false);
          return;
        }
        activeStepper = stepFromButton(current) ?? current;
      }, 80);
    }, 350);
  });
  root.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-step-direction]");
    if (!button) return;
    if (suppressNextStepperClick === button) {
      suppressNextStepperClick = null;
      return;
    }
    stepFromButton(button);
  });
  addMountWindowListener("pointerup", () => stopStepperRepeat(true));
  addMountWindowListener("pointercancel", () => stopStepperRepeat(true));
  addMountWindowListener("blur", () => stopStepperRepeat(false));

  const swatchHost = root.querySelector<HTMLElement>("#swatch-host")!;
  const swatches = swatchHost.querySelectorAll<HTMLButtonElement>("button[data-fabric]");
  const syncAppearanceControls = (): void => {
    const hsl = hexToHsl(fabric)!;
    const hex = swatchHost.querySelector<HTMLInputElement>("#appearance-hex")!;
    const native = swatchHost.querySelector<HTMLInputElement>("#appearance-color-native")!;
    const lightness = swatchHost.querySelector<HTMLInputElement>("#appearance-lightness")!;
    const shine = swatchHost.querySelector<HTMLInputElement>("#appearance-shine")!;
    const wheel = swatchHost.querySelector<HTMLElement>("#appearance-wheel")!;
    const knob = swatchHost.querySelector<HTMLElement>("[data-wheel-knob]")!;
    const angle = (hsl.h - 90) * Math.PI / 180;
    hex.value = fabric;
    native.value = fabric;
    lightness.value = String(Math.round(hsl.l * 100));
    shine.value = String(appearance.shine);
    swatchHost.querySelector<HTMLElement>("#appearance-lightness-output")!.textContent = `${lightness.value}%`;
    swatchHost.querySelector<HTMLElement>("#appearance-shine-output")!.textContent = `${shine.value}%`;
    swatchHost.querySelector<HTMLElement>("#appearance-readout")!.textContent = `${fabric} · H ${Math.round(hsl.h)}°`;
    swatchHost.querySelector<HTMLElement>(".appearance-current-chip")!.style.background = fabric;
    wheel.style.setProperty("--wheel-hue", `${hsl.h}deg`);
    wheel.setAttribute("aria-valuenow", String(Math.round(hsl.h)));
    wheel.setAttribute("aria-valuetext", `Hue ${Math.round(hsl.h)}, saturation ${Math.round(hsl.s * 100)} percent`);
    knob.style.left = `${50 + Math.cos(angle) * hsl.s * 42}%`;
    knob.style.top = `${50 + Math.sin(angle) * hsl.s * 42}%`;
    swatches.forEach((swatch) => {
      const on = swatch.dataset.fabric === fabric;
      swatch.style.outline = on ? `2px solid ${UI_INLINE.lineActive}` : "none";
      swatch.setAttribute("aria-pressed", String(on));
    });
    swatchHost.querySelectorAll<HTMLButtonElement>("[data-texture]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.texture === appearance.texture));
    });
    const toggle = swatchHost.querySelector<HTMLButtonElement>("#appearance-toggle")!;
    const panel = swatchHost.querySelector<HTMLElement>("#appearance-editor")!;
    toggle.setAttribute("aria-expanded", String(appearanceOpen));
    panel.hidden = !appearanceOpen;
  };
  const commitColor = (value: string): boolean => {
    const next = normalizeHex(value.trim());
    const status = swatchHost.querySelector<HTMLElement>("#appearance-hex-status")!;
    const hex = swatchHost.querySelector<HTMLInputElement>("#appearance-hex")!;
    if (!next) {
      status.textContent = "Use #RRGGBB";
      hex.setCustomValidity("Enter a six-digit hexadecimal color.");
      return false;
    }
    status.textContent = "";
    hex.setCustomValidity("");
    fabric = next;
    markOutputDirty(false, true);
    syncAppearanceControls();
    draw();
    return true;
  };
  const commitAppearance = (next: Appearance): void => {
    appearance = next;
    markOutputDirty(false, true);
    syncAppearanceControls();
    draw();
  };
  swatches.forEach((swatch) => swatch.addEventListener("click", () => commitColor(swatch.dataset.fabric!)));
  const chooseWheelColor = (clientX: number, clientY: number): void => {
    const wheel = swatchHost.querySelector<HTMLElement>("#appearance-wheel")!;
    const rect = wheel.getBoundingClientRect();
    const radius = Math.min(rect.width, rect.height) / 2;
    if (radius <= 0) return;
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const hue = (Math.atan2(dy, dx) * 180 / Math.PI + 90 + 360) % 360;
    const saturation = Math.min(1, Math.hypot(dx, dy) / radius);
    const hsl = hexToHsl(fabric)!;
    commitColor(hslToHex(hue, saturation, hsl.l));
  };
  swatchHost.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const toggle = target.closest<HTMLButtonElement>("#appearance-toggle");
    if (toggle) {
      appearanceOpen = !appearanceOpen;
      syncAppearanceControls();
      if (appearanceOpen) {
        const panel = swatchHost.querySelector<HTMLElement>("#appearance-editor")!;
        if (typeof panel.scrollIntoView === "function") panel.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    const texture = target.closest<HTMLButtonElement>("[data-texture]");
    if (texture && APPEARANCE_TEXTURES.some((option) => option.id === texture.dataset.texture)) {
      commitAppearance({ ...appearance, texture: texture.dataset.texture as Appearance["texture"] });
    }
  });
  swatchHost.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    if (input.id === "appearance-hex") commitColor(input.value);
  });
  swatchHost.addEventListener("input", (e) => {
    const input = e.target as HTMLInputElement;
    if (input.id === "appearance-hex") {
      if (input.value.length === 7) commitColor(input.value);
    } else if (input.id === "appearance-color-native") {
      commitColor(input.value);
    } else if (input.id === "appearance-lightness") {
      const hsl = hexToHsl(fabric)!;
      commitColor(hslToHex(hsl.h, hsl.s, Number(input.value) / 100));
    } else if (input.id === "appearance-shine") {
      const shine = Number(input.value);
      if (Number.isFinite(shine) && shine >= 0 && shine <= 100) commitAppearance({ ...appearance, shine });
    }
  });
  swatchHost.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("#appearance-wheel")) chooseWheelColor(e.clientX, e.clientY);
  });
  swatchHost.addEventListener("pointermove", (e) => {
    if (actionHold) return;
    if (e.buttons > 0 && (e.target as HTMLElement).closest("#appearance-wheel")) chooseWheelColor(e.clientX, e.clientY);
  });
  swatchHost.addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement;
    if (!target.closest("#appearance-wheel")) return;
    const hsl = hexToHsl(fabric)!;
    let hue = hsl.h;
    let saturation = hsl.s;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") hue += e.key === "ArrowRight" ? 5 : -5;
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") saturation += e.key === "ArrowUp" ? 0.05 : -0.05;
    else return;
    e.preventDefault();
    if (refuseWhileHeld()) return;
    commitColor(hslToHex(hue, Math.min(1, Math.max(0, saturation)), hsl.l));
  });
  syncAppearanceControls();

  // Style target lives inside styleHost, which is rebuilt every draw — so we
  // delegate the change event from the stable host element.
  styleHost.addEventListener("change", (e) => {
    const sel = e.target as HTMLSelectElement;
    if (sel.matches("[data-grade-plan-basis]")) {
      styleHost.querySelectorAll<HTMLElement>("[data-grade-plan-basis-fields]").forEach((group) => {
        group.hidden = group.dataset.gradePlanBasisFields !== sel.value;
      });
      if (gradePlanState) gradePlanState.dirty = true;
      return;
    }
    if (sel.id === "style-target") {
      targetStyle = sel.value;
      root.querySelector<HTMLElement>("#controls-panel")!.outerHTML = controlsMarkup(
        measurements, activeMeasurementFields(), activeOptionDefinitions(), recipeOptions(), recipe.name, activeFieldObservations(),
        starterFieldLabelOverrides(starterOrigin?.entryId));
      wireMeasurementInputs();
      markOutputDirty();
      draw();
    }
  });
  styleHost.addEventListener("click", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-style-target]");
    if (!card) return;
    const select = styleHost.querySelector<HTMLSelectElement>("#style-target")!;
    if (select.value === card.dataset.styleTarget) return;
    select.value = card.dataset.styleTarget!;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  styleHost.addEventListener("toggle", (e) => {
    const details = e.target;
    if (!(details instanceof HTMLDetailsElement) || !details.classList.contains("artwork-library")) return;
    if (artworkLibraryOpen === details.open) return;
    artworkLibraryOpen = details.open;
    draw();
    styleHost.querySelector<HTMLDetailsElement>(".artwork-library > summary")?.focus();
  }, true);

  // Surface artwork rows are rebuilt every draw, so the stable style host
  // delegates their edits. Native controls retain keystrokes; change/blur
  // commits the preview and validation redraw.
  const TRANSFORM_FIELDS = new Set(["dx", "dy", "scale", "rotationDeg"]);
  const TEXT_FIELDS = new Set(["id", "kind", "pieceRole", "sourceName"]);
  const OPTIONAL_NUMERIC_FIELDS = new Set(["sourcePxWidth", "sourcePxHeight"]);
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);
  const applySurfaceField = (index: number, field: string, raw: string): void => {
    const key = surfaceKeyNow();
    const placements = surfaceList(surfaceBook, key);
    const current = placements[index];
    if (!current) return;
    const value: unknown = TEXT_FIELDS.has(field) ? raw
      : OPTIONAL_NUMERIC_FIELDS.has(field) && raw.trim() === "" ? undefined
      : raw.trim() === "" ? NaN : Number(raw);
    const base = isRecord(current.transform) ? current.transform : { ...EMPTY_TRANSFORM };
    const next = (TRANSFORM_FIELDS.has(field)
      ? { ...current, transform: { ...base, [field]: value } }
      : { ...current, [field]: value }) as ArtworkPlacement;
    surfaceBook = surfaceSetAt(surfaceBook, key, index, next);
    markOutputDirty(false, true);
    draw();
  };
  const removeSurfacePlacement = (index: number): void => {
    const selectedIndex = Number(artworkLibraryTargetIndex);
    if (artworkLibraryTargetIndex !== "" && selectedIndex === index) artworkLibraryTargetIndex = "";
    else if (artworkLibraryTargetIndex !== "" && selectedIndex > index) artworkLibraryTargetIndex = String(selectedIndex - 1);
    surfaceBook = surfaceRemoveAt(surfaceBook, surfaceKeyNow(), index);
    markOutputDirty(false, true);
    draw();
  };
  let pendingArtworkChecking = false;
  let surfaceAssetWriteInProgress = false;
  let newFileCheck = 0;
  const replacementChecks = new Map<number, number>();
  const updateNewArtworkStatus = (message: string, rejected: boolean): void => {
    pendingArtworkMessage = message;
    pendingArtworkRejected = rejected;
    const status = styleHost.querySelector<HTMLElement>("#surface-new-file-status");
    if (status) status.textContent = message;
    const clear = styleHost.querySelector<HTMLButtonElement>("#surface-new-clear-file");
    if (clear) clear.hidden = pendingArtwork === null && pendingBuiltInArtwork === null && !pendingArtworkChecking && !rejected;
    const choose = styleHost.querySelector<HTMLButtonElement>("#surface-new-choose-file");
    if (choose) choose.setAttribute("aria-invalid", String(rejected));
  };
  const artworkSourceReference = (record: ArtworkCatalogRecord): string => {
    return artworkSourceReferenceText(record);
  };
  const suggestedPlacementId = (record: ArtworkCatalogRecord): string => {
    const base = record.title.normalize("NFKD").replace(/[\u0300-\u036f]/gu, "")
      .toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || record.assetId;
    const existing = new Set(surfacePlacementsNow().map((placement) => placement.id));
    let candidate = base;
    let suffix = 2;
    while (existing.has(candidate)) candidate = `${base}-${suffix++}`;
    return candidate;
  };
  const stageBuiltInArtwork = (record: ArtworkCatalogRecord): void => {
    if (surfaceAssetWriteInProgress) return;
    newFileCheck += 1;
    pendingArtwork = null;
    pendingArtworkChecking = false;
    pendingBuiltInArtwork = record;
    pendingArtworkRejected = false;
    const name = styleHost.querySelector<HTMLInputElement>("#surface-new-id");
    const source = styleHost.querySelector<HTMLInputElement>("#surface-new-source");
    const width = styleHost.querySelector<HTMLInputElement>("#surface-new-width");
    const height = styleHost.querySelector<HTMLInputElement>("#surface-new-height");
    const role = styleHost.querySelector<HTMLInputElement>("#surface-new-role");
    if (name && name.value.trim() === "") name.value = suggestedPlacementId(record);
    if (source) source.value = artworkSourceReference(record);
    const suggestedWidth = record.use.suggestedPlacementWidthCm.maximum;
    const suggestedHeight = suggestedWidth * record.image.heightPx / record.image.widthPx;
    if (width) width.value = String(suggestedWidth);
    if (height) height.value = String(Math.round(suggestedHeight * 100) / 100);
    setArtworkLibraryActionMessage(`${record.title} is staged for a new placement. Review its suggested size, choose a pattern-piece role, then add the placement; this bundled image is not copied into imported-art storage.`);
    updateNewArtworkStatus(`Selected bundled reference: ${record.title}. Add the placement to attach its stable built-in ID; no file is copied to imported-art storage.`, false);
    styleHost.querySelector<HTMLElement>("#surface-form-error")?.replaceChildren();
    updateArtworkLibraryResults();
    role?.focus();
  };
  const attachBuiltInArtworkToExisting = (record: ArtworkCatalogRecord): void => {
    const index = Number(artworkLibraryTargetIndex);
    const current = artworkLibraryTargetIndex === "" ? undefined : surfacePlacementsNow()[index];
    if (!current) {
      setArtworkLibraryActionMessage("Choose an existing placement above before attaching this reference.");
      updateArtworkLibraryResults();
      return;
    }
    const next: ArtworkPlacement = {
      ...current,
      assetId: record.assetId,
      sourceName: artworkSourceReference(record),
      sourcePxWidth: record.image.widthPx,
      sourcePxHeight: record.image.heightPx,
    };
    surfaceBook = surfaceSetAt(surfaceBook, surfaceKeyNow(), index, next);
    setArtworkLibraryActionMessage(`Attached ${record.title} to ${current.id}. Type, role, size, placement, transform and stack order were preserved. Save the design to retain this reference.`);
    markOutputDirty(false, true);
    draw();
    flash(`Bundled reference attached to ${current.id}. Save the design to retain it.`, UI_INLINE.ok);
  };
  const fileReadyMessage = (file: InspectedArtworkFile): string =>
    `Ready: ${file.name} · ${file.mimeType}${file.widthPx && file.heightPx ? ` · ${file.widthPx}×${file.heightPx} px` : " · pixel size unknown"}. Add the placement to store it locally.`;
  const inspectNewArtworkFile = async (file: File): Promise<void> => {
    const check = ++newFileCheck;
    pendingArtwork = null;
    pendingBuiltInArtwork = null;
    pendingArtworkChecking = true;
    updateNewArtworkStatus(`Checking ${file.name}…`, false);
    try {
      const inspected = await artworkInspector(file);
      if (check !== newFileCheck) return;
      pendingArtwork = inspected;
      pendingArtworkChecking = false;
      updateNewArtworkStatus(fileReadyMessage(inspected), false);
    } catch (error) {
      if (check !== newFileCheck) return;
      pendingArtwork = null;
      pendingArtworkChecking = false;
      updateNewArtworkStatus(`File rejected: ${error instanceof Error ? error.message : "Artwork could not be checked."}`, true);
    }
  };
  const inspectReplacementFile = async (index: number, file: File): Promise<void> => {
    const check = (replacementChecks.get(index) ?? 0) + 1;
    replacementChecks.set(index, check);
    const key = surfaceKeyNow();
    const original = surfaceList(surfaceBook, key)[index];
    if (!original) return;
    const originalSnapshot = JSON.stringify(original);
    const row = styleHost.querySelector<HTMLElement>(`[data-surface-asset-row="${index}"]`);
    const status = row?.querySelector<HTMLElement>("[data-surface-asset-status]");
    if (status) status.textContent = `Checking ${file.name}…`;
    try {
      const inspected = await artworkInspector(file);
      if (replacementChecks.get(index) !== check) return;
      if (status) status.textContent = `Saving ${inspected.name} in this app profile…`;
      const assetId = await storeArtworkFile(inspected, artworkAssetStore);
      const latest = surfaceList(surfaceBook, key)[index];
      if (!latest || JSON.stringify(latest) !== originalSnapshot) {
        const currentStatus = styleHost.querySelector<HTMLElement>(`[data-surface-asset-row="${index}"] [data-surface-asset-status]`);
        if (currentStatus) currentStatus.textContent = "The placement changed while the file was being checked. The image is stored locally; choose it again to attach it.";
        return;
      }
      const replacement: ArtworkPlacement = {
        ...latest,
        assetId,
        sourceName: latest.sourceName || inspected.name,
        sourcePxWidth: inspected.widthPx,
        sourcePxHeight: inspected.heightPx,
      };
      surfaceBook = surfaceSetAt(surfaceBook, key, index, replacement);
      assetPreviewCache.set(assetId, { promise: Promise.resolve({
        assetId, name: inspected.name, mimeType: inspected.mimeType, blob: inspected.blob,
      }) });
      markOutputDirty(false, true);
      draw();
      flash("Artwork image stored locally and attached. Save the design to retain its reference.", UI_INLINE.ok);
    } catch (error) {
      if (replacementChecks.get(index) === check && status && styleHost.contains(status)) {
        status.textContent = `Could not attach image: ${error instanceof Error ? error.message : "local save failed"} The previous placement is unchanged.`;
      }
    }
  };
  const singleDroppedFile = (files: FileList | null): { file?: File; error?: string } => {
    if (!files || files.length === 0) return { error: "No file found. Choose one PNG, JPEG, WebP, or SVG image." };
    if (files.length !== 1) return { error: "Choose one artwork file at a time." };
    const file = files[0];
    return file ? { file } : { error: "The selected artwork file could not be read." };
  };
  const addSurfacePlacement = async (): Promise<void> => {
    const idInput = styleHost.querySelector<HTMLInputElement>("#surface-new-id")!;
    const kindSelect = styleHost.querySelector<HTMLSelectElement>("#surface-new-kind")!;
    const roleInput = styleHost.querySelector<HTMLInputElement>("#surface-new-role")!;
    const sourceInput = styleHost.querySelector<HTMLInputElement>("#surface-new-source")!;
    const widthInput = styleHost.querySelector<HTMLInputElement>("#surface-new-width")!;
    const heightInput = styleHost.querySelector<HTMLInputElement>("#surface-new-height")!;
    const formError = styleHost.querySelector<HTMLElement>("#surface-form-error")!;
    const chooseFile = styleHost.querySelector<HTMLButtonElement>("#surface-new-choose-file")!;
    styleHost.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      ".surface-add-form input, .surface-add-form select",
    ).forEach((input) => {
      input.removeAttribute("aria-invalid");
      input.setCustomValidity("");
    });
    const fail = (message: string, focus: HTMLInputElement): void => {
      formError.textContent = message;
      focus.setAttribute("aria-invalid", "true");
      focus.setCustomValidity(message);
      focus.focus();
    };
    const id = idInput.value.trim();
    if (id === "") { fail("Name the artwork before adding.", idInput); return; }
    if (surfacePlacementsNow().some((p) => p.id === id)) {
      fail(`"${id}" already exists on ${targetStyle}; pick another name.`, idInput);
      return;
    }
    const role = roleInput.value.trim();
    if (role === "") { fail("Name the piece role the artwork belongs to.", roleInput); return; }
    const positiveCentimetres = (input: HTMLInputElement, label: string): number | null => {
      const value = input.value.trim() === "" ? NaN : Number(input.value);
      if (!Number.isFinite(value) || value <= 0) {
        fail(`Enter a placement ${label} above 0 cm.`, input);
        return null;
      }
      return value;
    };
    const widthCm = positiveCentimetres(widthInput, "width");
    if (widthCm === null) return;
    const heightCm = positiveCentimetres(heightInput, "height");
    if (heightCm === null) return;
    if (pendingArtworkChecking) {
      formError.textContent = "Wait for the selected image to finish checking.";
      chooseFile.focus();
      return;
    }
    if (pendingArtworkRejected) {
      formError.textContent = "The selected image was rejected. Choose another file or clear the selection.";
      chooseFile.focus();
      return;
    }
    const key = surfaceKeyNow();
    const styleName = targetStyle;
    const basePlacement: ArtworkPlacement = {
      id,
      kind: kindSelect.value as ArtworkPlacement["kind"],
      pieceRole: role,
      widthCm,
      heightCm,
      transform: { ...EMPTY_TRANSFORM },
      zOrder: nextZOrder(surfacePlacementsNow()),
      sourceName: sourceInput.value.trim() || pendingArtwork?.name ||
        (pendingBuiltInArtwork ? artworkSourceReference(pendingBuiltInArtwork) : ""),
      ...((pendingBuiltInArtwork?.image.widthPx ?? pendingArtwork?.widthPx) === undefined
        ? {} : { sourcePxWidth: pendingBuiltInArtwork?.image.widthPx ?? pendingArtwork?.widthPx }),
      ...((pendingBuiltInArtwork?.image.heightPx ?? pendingArtwork?.heightPx) === undefined
        ? {} : { sourcePxHeight: pendingBuiltInArtwork?.image.heightPx ?? pendingArtwork?.heightPx }),
    };
    const pending = pendingArtwork;
    const pendingBuiltIn = pendingBuiltInArtwork;
    if ((pending || pendingBuiltIn) && surfaceAssetWriteInProgress) return;
    surfaceAssetWriteInProgress = true;
    const addButton = styleHost.querySelector<HTMLButtonElement>("#surface-add")!;
    addButton.disabled = true;
    if (pending) formError.textContent = "Saving the validated image locally…";
    try {
      let assetId: string | undefined = pendingBuiltIn?.assetId;
      if (pending) assetId = await storeArtworkFile(pending, artworkAssetStore);
      const placement: ArtworkPlacement = assetId ? { ...basePlacement, assetId } : basePlacement;
      surfaceBook = surfaceAdd(surfaceBook, key, styleName, placement);
      if (pending && assetId) {
        assetPreviewCache.set(assetId, { promise: Promise.resolve({
          assetId, name: pending.name, mimeType: pending.mimeType, blob: pending.blob,
        }) });
        pendingArtwork = null;
        pendingArtworkRejected = false;
        pendingArtworkMessage = "Image optional — you can add a placement without a file.";
      }
      if (pendingBuiltIn && assetId) {
        setArtworkLibraryActionMessage(`${pendingBuiltIn.title} was added as a placement with its bundled ID and source-pixel dimensions. Save the design to retain it.`);
        pendingBuiltInArtwork = null;
        pendingArtworkMessage = "Image optional — you can add a placement without a file.";
      }
    } catch (error) {
      formError.textContent = `Could not store the image locally: ${error instanceof Error ? error.message : "save failed"} The placement was not added; choose retry or use another file.`;
      return;
    } finally {
      surfaceAssetWriteInProgress = false;
      const currentAddButton = styleHost.querySelector<HTMLButtonElement>("#surface-add");
      if (currentAddButton) currentAddButton.disabled = false;
    }
    markOutputDirty(false, true);
    draw();
    styleHost.querySelector<HTMLInputElement>("#surface-new-id")?.focus();
    if (pending) flash("Placement and imported artwork image added. Use Save to retain the design reference.", UI_INLINE.ok);
    else if (pendingBuiltIn) flash("Placement and bundled reference added. Use Save to retain the design reference.", UI_INLINE.ok);
  };
  styleHost.addEventListener("change", (e) => {
    const target = e.target as HTMLInputElement | HTMLSelectElement;
    if (target.id === "surface-library-category") {
      artworkLibraryCategory = target.value as ArtworkCategory | "";
      updateArtworkLibraryResults();
      return;
    }
    if (target.id === "surface-library-family") {
      artworkLibraryGarmentFamily = target.value as ArtworkGarmentFamily | "";
      updateArtworkLibraryResults();
      return;
    }
    if (target.id === "surface-library-role") {
      artworkLibraryPieceRoleGroup = target.value as ArtworkPieceRoleGroup | "";
      updateArtworkLibraryResults();
      return;
    }
    if (target.id === "surface-library-use-filter") {
      artworkLibraryPrintUseFilter = target.value as ArtworkPrintUse | "";
      updateArtworkLibraryResults();
      return;
    }
    if (target.id === "surface-library-assess-use") {
      artworkLibraryAssessmentUse = target.value as ArtworkPrintUse;
      updateArtworkLibraryResults();
      return;
    }
    if (target.id === "surface-library-target") {
      const index = Number(target.value);
      const selectedPlacement = target.value !== "" && Number.isInteger(index) &&
        index >= 0 && index < surfacePlacementsNow().length ? surfacePlacementsNow()[index] : undefined;
      artworkLibraryTargetIndex = selectedPlacement ? target.value : "";
      setArtworkLibraryActionMessage(selectedPlacement
        ? `Placement ${selectedPlacement.id} selected. Choose a reference card to attach it.`
        : "Choose a reference to stage a new placement or attach it to a selected placement.");
      updateArtworkLibraryResults();
      return;
    }
    if (target instanceof HTMLInputElement && target.id === "surface-new-file") {
      const selection = singleDroppedFile(target.files);
      target.value = "";
      if (selection.error) updateNewArtworkStatus(selection.error, true);
      else if (selection.file) void inspectNewArtworkFile(selection.file);
      return;
    }
    if (target instanceof HTMLInputElement && target.dataset.surfaceAssetFile !== undefined) {
      const index = Number(target.dataset.surfaceAssetFile);
      const selection = singleDroppedFile(target.files);
      target.value = "";
      const status = styleHost.querySelector<HTMLElement>(`[data-surface-asset-row="${index}"] [data-surface-asset-status]`);
      if (selection.error) { if (status) status.textContent = selection.error; }
      else if (selection.file) void inspectReplacementFile(index, selection.file);
      return;
    }
    const control = target.closest<HTMLSelectElement>("select[data-surface-index]");
    if (control) applySurfaceField(Number(control.dataset.surfaceIndex), control.dataset.surfaceField!, control.value);
  });
  styleHost.addEventListener("input", (e) => {
    const target = e.target as HTMLInputElement;
    if (target.matches("[data-grade-plan-population], [data-grade-plan-source-name], [data-grade-plan-source-version], [data-grade-plan-source-scope], [data-grade-plan-decision], [data-grade-plan-digital-range], [data-grade-plan-range], [data-grade-plan-base-size], [data-grade-plan-sizes], [data-grade-plan-delta], [data-grade-plan-exception-reason]")) {
      if (gradePlanState) gradePlanState.dirty = true;
      return;
    }
    if (target.id !== "surface-library-search") return;
    artworkLibraryQuery = target.value;
    updateArtworkLibraryResults();
  });
  styleHost.addEventListener("surface-step", (e) => {
    const input = (e.target as HTMLElement).closest<HTMLInputElement>("input[data-surface-index]");
    if (!input) return;
    applySurfaceField(Number(input.dataset.surfaceIndex), input.dataset.surfaceField!, input.value);
  });
  styleHost.addEventListener("focusout", (e) => {
    const input = (e.target as HTMLElement).closest<HTMLInputElement>("input[data-surface-index]");
    if (!input) return;
    applySurfaceField(Number(input.dataset.surfaceIndex), input.dataset.surfaceField!, input.value);
  });
  styleHost.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const clearArtworkFilters = target.closest<HTMLButtonElement>("#surface-library-clear");
    if (clearArtworkFilters && uiqArtworkEnabled) {
      artworkLibraryQuery = "";
      artworkLibraryCategory = "";
      artworkLibraryGarmentFamily = "";
      artworkLibraryPieceRoleGroup = "";
      artworkLibraryPrintUseFilter = "";
      artworkLibraryAssessmentUse = "placement";
      const search = styleHost.querySelector<HTMLInputElement>("#surface-library-search");
      if (search) search.value = "";
      for (const id of [
        "surface-library-category", "surface-library-family", "surface-library-role",
        "surface-library-use-filter",
      ]) {
        const control = styleHost.querySelector<HTMLSelectElement>(`#${id}`);
        if (control) control.value = "";
      }
      const assessment = styleHost.querySelector<HTMLSelectElement>("#surface-library-assess-use");
      if (assessment) assessment.value = artworkLibraryAssessmentUse;
      updateArtworkLibraryResults();
      search?.focus();
      return;
    }
    const gradeAction = target.closest<HTMLButtonElement>("button[data-grade-plan-action]");
    if (gradeAction && !gradeAction.disabled) {
      void saveGradePlanPanelAction(gradeAction.getAttribute("data-grade-plan-action")!);
      return;
    }
    const stageArtwork = target.closest<HTMLButtonElement>("button[data-artwork-stage-id]");
    if (stageArtwork) {
      const record = ARTWORK_CATALOG.find((item) => item.assetId === stageArtwork.dataset.artworkStageId);
      if (record) stageBuiltInArtwork(record);
      return;
    }
    const applyArtwork = target.closest<HTMLButtonElement>("button[data-artwork-apply-id]");
    if (applyArtwork && !applyArtwork.disabled) {
      const record = ARTWORK_CATALOG.find((item) => item.assetId === applyArtwork.dataset.artworkApplyId);
      if (record) attachBuiltInArtworkToExisting(record);
      return;
    }
    const newFile = target.closest<HTMLButtonElement>("#surface-new-choose-file");
    if (newFile) {
      if (!surfaceAssetWriteInProgress) styleHost.querySelector<HTMLInputElement>("#surface-new-file")?.click();
      return;
    }
    const clearFile = target.closest<HTMLButtonElement>("#surface-new-clear-file");
    if (clearFile) {
      newFileCheck++;
      pendingArtwork = null;
      pendingBuiltInArtwork = null;
      pendingArtworkChecking = false;
      updateNewArtworkStatus("Image optional — you can add a placement without a file.", false);
      styleHost.querySelector<HTMLElement>("#surface-form-error")!.textContent = "";
      return;
    }
    const chooseAsset = target.closest<HTMLButtonElement>("button[data-surface-asset-choose]");
    if (chooseAsset) {
      const index = Number(chooseAsset.dataset.surfaceAssetChoose);
      styleHost.querySelector<HTMLInputElement>(`input[data-surface-asset-file="${index}"]`)?.click();
      return;
    }
    const remove = target.closest<HTMLButtonElement>("button[data-surface-remove-index]");
    if (remove) {
      removeSurfacePlacement(Number(remove.dataset.surfaceRemoveIndex));
      return;
    }
    if (target.closest<HTMLButtonElement>("#surface-add")) void addSurfacePlacement();
  });
  const dropTarget = (target: EventTarget | null): HTMLElement | null => {
    if (!(target instanceof HTMLElement)) return null;
    return target.closest<HTMLElement>("[data-surface-new-dropzone], [data-surface-row]");
  };
  styleHost.addEventListener("dragover", (e) => {
    const target = dropTarget(e.target);
    if (!target) return;
    e.preventDefault();
    target.classList.add("is-dragging");
  });
  styleHost.addEventListener("dragleave", (e) => {
    const target = dropTarget(e.target);
    if (target && (!e.relatedTarget || !target.contains(e.relatedTarget as Node))) target.classList.remove("is-dragging");
  });
  styleHost.addEventListener("drop", (e) => {
    const target = dropTarget(e.target);
    if (!target) return;
    e.preventDefault();
    target.classList.remove("is-dragging");
    const selection = singleDroppedFile(e.dataTransfer?.files ?? null);
    if (target.matches("[data-surface-new-dropzone]")) {
      if (selection.error) updateNewArtworkStatus(selection.error, true);
      else if (selection.file) void inspectNewArtworkFile(selection.file);
    } else {
      const index = Number(target.dataset.surfaceRow);
      const status = target.querySelector<HTMLElement>("[data-surface-asset-status]");
      if (selection.error) { if (status) status.textContent = selection.error; }
      else if (selection.file) void inspectReplacementFile(index, selection.file);
    }
  });

  const stretchSelect = root.querySelector<HTMLSelectElement>("#stretch-select")!;
  const stretchHost = root.querySelector<HTMLElement>("#stretch-host")!;
  const syncMaterialCards = (): void => {
    stretchHost.querySelectorAll<HTMLButtonElement>("[data-material-option]").forEach((card) => {
      card.setAttribute("aria-pressed", String(card.dataset.materialOption === stretchSelect.value));
    });
  };
  stretchSelect.addEventListener("change", () => {
    materialSelectionExplicit = true;
    stretchFabric = STRETCH_FABRICS.find((f) => f.name === stretchSelect.value)!;
    syncMaterialCards();
    markOutputDirty();
    draw();
  });
  stretchHost.addEventListener("click", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-material-option]");
    if (!card) return;
    materialSelectionExplicit = true;
    if (card.dataset.materialOption === stretchSelect.value) return;
    stretchSelect.value = card.dataset.materialOption!;
    stretchSelect.dispatchEvent(new Event("change", { bubbles: true }));
  });

  // Export-local state: which size the download buttons emit. Defaults to base (M);
  // it scopes ONLY the exports, never the other views.
  const exportSizeEl = root.querySelector<HTMLSelectElement>("#export-size")!;
  const syncNestSelectedSize = (): void => {
    const label = root.querySelector<HTMLElement>("#nest-selected-size");
    label!.textContent = customOneSizeStyle()
      ? gradePlanSelectedLabel ?? "One size"
      : selectedSizeLabel(recipe.sizes, selectedOutputStep());
  };
  const syncExportSizes = (): void => {
    if (customOneSizeStyle()) {
      exportStep = 0;
      const approvedRun = gradePlanOutputBaseIsSaved() && gradePlanApproved() ? currentGradePlanRun() : null;
      const options = [new Option("One size", "__one-size__")];
      if (approvedRun) options.push(...approvedRun.sizes.map((size) => new Option(size.label, size.label)));
      if (gradePlanSelectedLabel && !approvedRun?.sizes.some((size) =>
        gradePlanLabelKey(size.label) === gradePlanLabelKey(gradePlanSelectedLabel!))) {
        gradePlanSelectedLabel = null;
      }
      exportSizeEl.replaceChildren(...options);
      exportSizeEl.value = gradePlanSelectedLabel ?? "__one-size__";
    } else {
      if (!recipe.sizes.some((s) => s.step === exportStep)) exportStep = 0;
      exportSizeEl.replaceChildren(...recipe.sizes.map((size) => new Option(size.label, String(size.step))));
      exportSizeEl.value = String(exportStep);
    }
    syncNestSelectedSize();
  };
  exportSizeEl.addEventListener("change", () => {
    if (customOneSizeStyle()) {
      gradePlanSelectedLabel = exportSizeEl.value === "__one-size__" ? null : exportSizeEl.value;
    } else exportStep = Number(exportSizeEl.value);
    syncExportSizes();
    markOutputDirty(false, false);
    syncNestSelectedSize();
    draw();
    projectManager?.refresh();
  });
  // exportStep always comes from the picker, which is populated from recipe.sizes,
  // so the step is guaranteed to resolve to a real size.
  const exportSizeLabel = (): string =>
    customOneSizeStyle() ? gradePlanSelectedLabel ?? "One size" : selectedSizeLabel(recipe.sizes, selectedOutputStep());
  const exportPieces = (): Piece[] => {
    const step = selectedOutputStep();
    const customPlanSize = customOneSizeStyle() ? selectedGradePlanSize() : null;
    const drafted = customPlanSize?.block ?? (semanticEdits === null
      ? draftRecipeAtSize(recipe, measurements, step, recipeOptions())
      : semanticSizeBlock(step));
    return exportablePieces(drafted, customPlanSize ? customPlanSize.ready : semanticSizeReady(step));
  };
  const withBiasCutGrainlineMarks = (pieces: readonly Piece[], options: GarmentOptions): Piece[] => {
    if (starterOrigin?.entryId !== SKIRT_BIAS_CUT_ENTRY_ID || recipe.name !== "skirt") return [...pieces];
    const grainlines = notchesForRecipeOptions(recipe, options);
    return pieces.map((piece) => {
      const rule = grainlines.find((entry) => entry.pieceName === piece.name);
      if (!rule || (piece.name !== "front" && piece.name !== "back")) return piece;
      const grainline = resolveGrainline(piece, rule.grainline);
      const marks = grainlineMarkSegments(grainline, 0.3, rule.grainline.chevronsFollowGrainline).map((segment, index) => lineMark(
        "placementLine",
        `k08-${piece.name}-grainline-${index + 1}`,
        segment.start,
        segment.end,
      ));
      return { ...piece, marks: [...(piece.marks ?? []), ...marks] };
    });
  };
  const exportAllowances = (): AllowanceSpec => {
    const planned = customOneSizeStyle() ? selectedGradePlanSize() : null;
    return planned?.options ? allowancesForOptions(planned.options) : currentAllowances();
  };
  const createPackageForCurrentSelection = async () => {
    if (customOneSizeStyle()) throw new Error("CAD package export currently requires a registered recipe size.");
    const step = selectedOutputStep();
    const sourceBlock = requireDxfInterchangeSourceBlock(semanticSizeBlock(step));
    const sourceRecipe = recipeForCurrentOutputs();
    const outputRecipe = starterOrigin?.entryId === TROUSER_BOOTCUT_ENTRY_ID && sourceRecipe.name === "trouser"
      ? bootcutRecipeForOutput(sourceRecipe)
      : starterOrigin?.entryId === TROUSER_BARREL_LEG_ENTRY_ID && sourceRecipe.name === "trouser"
      ? barrelLegRecipeForOutput(sourceRecipe)
      : starterOrigin?.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID && sourceRecipe.name === "trouser"
      ? pleatedFrontRecipeForOutput(sourceRecipe)
      : starterOrigin?.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID && sourceRecipe.name === "trouser"
      ? elasticPullonRecipeForOutput(sourceRecipe)
      : starterOrigin?.entryId === TROUSER_CARGO_ENTRY_ID && sourceRecipe.name === "trouser"
      ? cargoTrouserRecipeForOutput(sourceRecipe)
      : starterOrigin?.entryId === TROUSER_TAPERED_ENTRY_ID && sourceRecipe.name === "trouser"
      ? { ...sourceRecipe, draft: (sizeMeasurements: Measurements, options: GarmentOptions = {}) =>
        sourceRecipe.draft(sizeMeasurements, { ...options, [TROUSER_TAPERED_PROFILE_ROUTE_KEY]: 1 }) }
      : sourceRecipe;
    const packageOptions = { ...recipeOptions(outputRecipe) };
    if (starterOrigin?.entryId === POLO_ZIP_PLACKET_ENTRY_ID) delete packageOptions[POLO_ZIPPER_CLOSURE_PROFILE_OPTION_ID];
    if (starterOrigin?.entryId === POLO_BAND_COLLAR_ENTRY_ID) delete packageOptions[POLO_BAND_COLLAR_PROFILE_OPTION_ID];
    if (starterOrigin?.entryId === TANK_N08_ENTRY_ID) delete packageOptions[TANK_N08_PROFILE_ROUTE_KEY];
    if (starterOrigin?.entryId === SKIRT_BIAS_CUT_ENTRY_ID) delete packageOptions[SKIRT_BIAS_CUT_PROFILE_ROUTE_KEY];
    if (starterOrigin?.entryId === TROUSER_TAPERED_ENTRY_ID) delete packageOptions[TROUSER_TAPERED_PROFILE_ROUTE_KEY];
    if (starterOrigin?.entryId === TROUSER_BARREL_LEG_ENTRY_ID) delete packageOptions[TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY];
    if (starterOrigin?.entryId === TROUSER_BOOTCUT_ENTRY_ID) delete packageOptions[TROUSER_BOOTCUT_PROFILE_ROUTE_KEY];
    if (starterOrigin?.entryId === TROUSER_PLEATED_FRONT_ENTRY_ID) delete packageOptions[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY];
    if (starterOrigin?.entryId === TROUSER_ELASTIC_PULLON_ENTRY_ID) delete packageOptions[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY];
    if (starterOrigin?.entryId === TROUSER_CARGO_ENTRY_ID) delete packageOptions[TROUSER_CARGO_PROFILE_ROUTE_KEY];
    return createDxfInterchangePackage(outputRecipe, {
      label: selectedSizeLabel(recipe.sizes, step),
      step,
      measurements: gradeMeasurements(measurements, recipe.grade, step),
      block: sourceBlock,
    }, packageOptions, starterOrigin?.entryId, targetStyle);
  };
  // The desktop shell's only bridge into this app (Slice 46): when running
  // inside Electron, `window.electronAPI` is set by electron/preload.cts via
  // contextBridge, and download() below routes through it instead of the
  // browser Blob-download trick. Absent it — `npm run dev` in a plain
  // browser, or any other web host — the app is exactly what it was before
  // this slice. Additive, not a fork: every export button, every test of
  // this function's browser path, is unchanged.
  const statusEl = root.querySelector<HTMLSpanElement>("#persist-status")!;
  let projectManager: ProjectManager | null = null;
  let statusTimer = 0;
  registerMountCleanup(() => {
    if (statusTimer !== 0) window.clearTimeout(statusTimer);
    statusTimer = 0;
  });
  const flash = (msg: string, color: string): void => {
    statusEl.textContent = msg;
    statusEl.style.color = color;
    clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => { statusEl.textContent = ""; }, 2000);
  };
  const confirmHost = root.querySelector<HTMLElement>("#workspace-confirm")!;
  const confirmCancel = root.querySelector<HTMLButtonElement>("#workspace-confirm-cancel")!;
  const confirmAccept = root.querySelector<HTMLButtonElement>("#workspace-confirm-accept")!;
  let disposeLoadFocus: (() => void) | null = null;
  const closeLoadConfirmation = (): void => {
    pendingLoad = null;
    confirmHost.hidden = true;
    disposeLoadFocus?.();
    disposeLoadFocus = null;
    pendingLoadFocus = null;
  };
  registerMountCleanup(closeLoadConfirmation);
  const applyLoaded = (
    loaded: Omit<SaveFile, "v">,
    recovery: RecoveryPayload | null = null,
    clearRecovery = true,
  ): void => {
    measurements = loaded.measurements;
    fabric = loaded.fabric;
    garmentOptions = loaded.garmentOptions;
    semanticEdits = loaded.semanticEdits;
    semanticSourceCache = null;
    semanticEvaluationCache = null;
    teeConstruction = loaded.workspace.teeConstruction!;
    recipe = garmentForConstruction(loaded.workspace.garment, teeConstruction);
    followGarment();
    starterOrigin = loaded.workspace.starterOrigin ?? null;
    targetStyle = loaded.workspace.targetStyle;
    stretchFabric = STRETCH_FABRICS.find((f) => f.name === loaded.workspace.stretchFabric)!;
    appearance = loaded.appearance;
    surfaceBook = loaded.surface;
    materialSelectionExplicit = true;
    view = loaded.workspace.view;
    bodyCroquisView = loaded.workspace.bodyCroquisView;
    exportStep = customOneSizeStyle() ? 0 : loaded.workspace.exportStep;
    fabricWidth = loaded.workspace.fabricWidth;
    nestScope = loaded.workspace.nestScope;
    if (customOneSizeStyle()) nestScope = "single";
    nestBufferRaw = String(loaded.nestingIntelligence.bufferPct);
    nestAvailableRaw = loaded.nestingIntelligence.availableLengthCm === null
      ? "" : String(loaded.nestingIntelligence.availableLengthCm);
    nestNap = loaded.nestingIntelligence.napAware;
    styleReviewed = false;
    checkReviewed = false;
    journey = { ...journey, exported: false };
    celebrating = false;
    persistJourney();
    savedRevision = outputRevision;
    savedDesignRevision = designRevision;
    savedPersistentOutputRevision = persistentOutputRevision;
    // Reconcile export choices against the loaded saved base, not the draft
    // that was active before Load.
    syncWorkspace(true);
    syncGarmentChoices();
    syncTeeNeckbandInputsFromState();
    history = emptyHistory();
    historyPresent = captureDraftSnapshot();
    pendingRecovery = recovery;
    if (clearRecovery) clearStoredRecovery();
    renderRecoveryPrompt();
    syncHistoryControls();
    flash("Loaded ✓", UI_INLINE.ok);
  };
  const requestLoad = (loaded: Omit<SaveFile, "v">): void => {
    if (!isCurrentMount() || pendingLoad || fieldHistoryDialog.open) return;
    if (outputRevision === savedRevision) {
      applyLoaded(loaded);
      return;
    }
    pendingLoad = loaded;
    pendingLoadFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    confirmHost.hidden = false;
    disposeLoadFocus = activateModalFocus({
      panel: confirmHost, root, initialFocus: confirmCancel,
      returnFocus: pendingLoadFocus, onCancel: closeLoadConfirmation,
    });
  };
  confirmCancel.addEventListener("click", closeLoadConfirmation);
  confirmAccept.addEventListener("click", () => {
    const loaded = pendingLoad;
    if (!loaded) {
      closeLoadConfirmation();
      return;
    }
    closeLoadConfirmation();
    applyLoaded(loaded);
  });
  const completeExport = (): void => {
    journey = { ...journey, step: "output", exported: true };
    if (journey.tutorial.status === "in_progress") {
      journey = { ...journey, tutorial: { ...journey.tutorial, step: "export" } };
    }
    persistJourney();
    celebrating = true;
    renderJourney();
  };
  const download = async (filename: string, text: string, mime: string): Promise<void> => {
    const requestedRevision = outputRevision;
    if (window.electronAPI) {
      try {
        const result = await window.electronAPI.saveFile(filename, text);
        if (!result.saved) {
          flash("Export canceled — choose a file location to complete it.", UI_INLINE.lineActive);
          return;
        }
        if (requestedRevision === outputRevision) completeExport();
        else flash("File saved for the earlier design — review the current design before exporting again.", UI_INLINE.lineActive);
        return;
      } catch {
        flash("Export failed — check the destination and retry.", UI_INLINE.lineActive);
        return;
      }
    }
    try {
      const url = URL.createObjectURL(new Blob([text], { type: mime }));
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      flash("Download started — verify the file before marking export complete.", UI_INLINE.label);
    } catch {
      flash("Export failed — the browser could not start the download.", UI_INLINE.lineActive);
    }
  };
  const approvedPlanStillCurrent = async (): Promise<boolean> => {
    const state = gradePlanState!;
    const workflow = projectWorkflow!;
    try {
      // Freshness probes must be read-only. ProjectWorkflow.reload() replaces
      // its editor snapshot with the globally active project, which may have
      // changed in another tab while this editor still holds unsaved inputs.
      const loaded = await workflow.repository.readActiveProject();
      if (!loaded) return false;
      const style = loaded.activeStyle;
      const binding = state.context!.binding;
      if (loaded.project.id !== binding.projectId || style.id !== state.styleId || style.id !== binding.styleId
        || style.recipeId !== binding.recipeId || style.revisionHeadId !== binding.revisionHeadId) return false;
      const [capture, plan] = await Promise.all([
        workflow.repository.readMeasurementCapture(style.id, style.recipeId),
        workflow.repository.readGradePlan(style.id, style.recipeId),
      ]);
      if (!capture || !plan || plan.status !== "approved"
        || await jcsSha256Hex(plan) !== await jcsSha256Hex(state.plan!)) return false;
      const fresh = await createGradePlanContext(loaded.project.id, style, capture);
      return fresh.ok && !gradePlanIsStale(plan, fresh.value.binding)
        && fresh.value.binding.fingerprint === state.context!.binding.fingerprint
        && fresh.value.binding.captureRevision === state.context!.binding.captureRevision;
    } catch {
      return false;
    }
  };
  const onExport = (id: string, action: () => void, allowed: () => boolean = canExport,
    requireApprovedPlan = false): void => {
    root.querySelector<HTMLButtonElement>(id)!.addEventListener("click", async () => {
      if (!allowed()) return;
      if (customOneSizeStyle() && (requireApprovedPlan || gradePlanSelectedLabel !== null)
        && !await approvedPlanStillCurrent()) {
        flash("The approved grade plan changed in another tab. Reload it before exporting.", UI_INLINE.lineActive);
        if (projectWorkflow) loadGradePlanPanel(projectWorkflow.snapshot.activeStyle.id);
        draw();
        return;
      }
      if (allowed()) action();
    });
  };
  const currentTeeNeckbandOptions = (): GarmentOptions => Object.fromEntries(
    TEE_NECKBAND_OPTIONS.map((option) => {
      const input = root.querySelector<HTMLInputElement>(
        '[data-tee-neckband-option="' + option.id + '"]',
      )!;
      return [option.id, Number(input.value)];
    }),
  );
  const teeNeckbandInputError = (option: typeof TEE_NECKBAND_OPTIONS[number], input: HTMLInputElement): string => {
    const raw = input.value.trim();
    const range = option.min + "–" + option.max + (option.unit === "%" ? "%" : " " + option.unit);
    if (raw === "") return option.label + ": enter a value from " + range + ".";
    const value = Number(raw);
    if (!Number.isFinite(value)) return option.label + ": enter a finite number from " + range + ".";
    if (value < option.min) return option.label + ": use a value from " + range + ".";
    if (value > option.max) return option.label + ": use a value from " + range + ".";
    const stepCount = (value - option.min) / option.step;
    if (Math.abs(stepCount - Math.round(stepCount)) > 1e-7) {
      return option.label + ": use increments of " + option.step + (option.unit === "%" ? "%" : " " + option.unit) + ".";
    }
    return "";
  };
  const validateTeeNeckbandInputs = (): string => {
    let firstError = "";
    root.querySelectorAll<HTMLInputElement>("[data-tee-neckband-option]").forEach((input) => {
      const option = TEE_NECKBAND_OPTIONS.find((candidate) => candidate.id === input.dataset.teeNeckbandOption)!;
      const error = teeNeckbandInputError(option, input);
      input.setCustomValidity(error);
      input.setAttribute("aria-invalid", String(error !== ""));
      if (firstError === "") firstError = error;
    });
    const feedback = root.querySelector<HTMLElement>("#tee-neckband-control-error")!;
    feedback.textContent = firstError;
    feedback.hidden = firstError === "";
    return firstError;
  };
  const currentTeeVBandOutputError = (): string => {
    const inputError = validateTeeNeckbandInputs();
    if (inputError !== "") return inputError;
    if (!canExport()) return "";
    try {
      const settings = teeNeckbandSettings(selectedGradePlanSize(), currentTeeNeckbandOptions());
      if (hasActiveFittedScoopNeckband(recipe, recipeOptions())) {
        fittedScoopNeckbandTemplateSvg(exportPieces(), settings.lengthPercent, settings.finishedWidthCm);
      } else {
        teeVNeckbandTemplateSvg(
          exportPieces(), settings.lengthPercent, settings.finishedWidthCm, teeVBandFamilyLabel(),
        );
      }
      return "";
    } catch (error) {
      return error instanceof Error ? error.message
        : hasActiveFittedScoopNeckband(recipe, recipeOptions())
          ? "The selected Fitted Scoop neckband geometry could not be generated."
          : "The selected V-band geometry could not be generated.";
    }
  };
  const syncTeeNeckbandInputsFromState = (): void => {
    root.querySelectorAll<HTMLInputElement>("[data-tee-neckband-option]").forEach((input) => {
      const option = TEE_NECKBAND_OPTIONS.find((candidate) => candidate.id === input.dataset.teeNeckbandOption)!;
      const stored = garmentOptions[recipe.name]?.[option.id];
      input.value = String(stored === undefined ? option.defaultValue : stored);
    });
    validateTeeNeckbandInputs();
  };
  root.querySelectorAll<HTMLInputElement>("[data-tee-neckband-option]").forEach((input) => {
    const option = TEE_NECKBAND_OPTIONS.find((candidate) => candidate.id === input.dataset.teeNeckbandOption)!;
    input.addEventListener("input", () => {
      const error = teeNeckbandInputError(option, input);
      if (error === "") {
        garmentOptions = {
          ...garmentOptions,
          [recipe.name]: { ...(garmentOptions[recipe.name] ?? {}), [option.id]: Number(input.value) },
        };
      }
      validateTeeNeckbandInputs();
      markOutputDirty(false, true);
      draw();
    });
  });
  onExport("#export-svg", () => {
    download(`${exportRecipeName()}-${exportSizeLabel()}.svg`, exportSvg(exportPieces(), exportAllowances(), notchesForRecipeOptions(recipe, recipeOptions())), "image/svg+xml");
  });
  onExport("#export-tee-neckband", () => {
    try {
      const inputError = validateTeeNeckbandInputs();
      if (inputError !== "") throw new Error(inputError);
      const settings = teeNeckbandSettings(selectedGradePlanSize(), currentTeeNeckbandOptions());
      const vNeck = hasActiveVBand(recipe, recipeOptions());
      const fittedScoop = hasActiveFittedScoopNeckband(recipe, recipeOptions());
      const suffix = fittedScoop ? "scoop-neckband" : vNeck ? "vneck-band" : "neckband";
      const output = vNeck
        ? teeVNeckbandTemplateSvg(
          exportPieces(), settings.lengthPercent, settings.finishedWidthCm, teeVBandFamilyLabel(),
        )
        : fittedScoop
          ? fittedScoopNeckbandTemplateSvg(exportPieces(), settings.lengthPercent, settings.finishedWidthCm)
          : teeNeckbandTemplateSvg(exportPieces(), settings.lengthPercent, settings.finishedWidthCm);
      download(`${exportRecipeName()}-${exportSizeLabel()}-${suffix}.svg`, output, "image/svg+xml");
    } catch (error) {
      flash(error instanceof Error ? error.message : "The neckband template could not be generated.", UI_INLINE.lineActive);
    }
  }, () => supportsTeeVBand(recipe) && (recipe.name === "tee" || hasActiveVBand(recipe, recipeOptions())
    || hasActiveFittedScoopNeckband(recipe, recipeOptions())) && !hasConflictingTeeNecklineOptions(recipeOptions())
    && (!(hasActiveVBand(recipe, recipeOptions()) || hasActiveFittedScoopNeckband(recipe, recipeOptions()))
      || teeVBandOutputError === "") && canExport());
  onExport("#export-dxf", () => {
    download(`${exportRecipeName()}-${exportSizeLabel()}.dxf`, exportDxf(
      withBiasCutGrainlineMarks(exportPieces(), recipeOptions()), exportAllowances(),
    ), "image/vnd.dxf");
  });
  onExport("#export-cad-dxf", () => {
    void createPackageForCurrentSelection().then((candidate) =>
      download(`${exportRecipeName()}-${exportSizeLabel()}-cad-exchange.dxf`, candidate.dxf, "image/vnd.dxf"),
    ).catch((error: unknown) => {
      flash(`CAD exchange export failed: ${error instanceof Error ? error.message : "source package could not be created."}`, UI_INLINE.lineActive);
    });
  });
  onExport("#export-dxf-source-package", () => {
    void createPackageForCurrentSelection().then((candidate) =>
      download(`${exportRecipeName()}-${exportSizeLabel()}-cad-exchange-source.json`, JSON.stringify(candidate, null, 2), "application/json"),
    ).catch((error: unknown) => {
      flash(`Source package export failed: ${error instanceof Error ? error.message : "source package could not be created."}`, UI_INLINE.lineActive);
    });
  });
  onExport("#export-pdf", () => {
    const outputRecipe = recipeForCurrentOutputs();
    download(`${exportRecipeName()}-${exportSizeLabel()}.pdf`, exportPrintPdf(
      exportPieces(), exportAllowances(), undefined, 1.0, notchesForRecipeOptions(outputRecipe, recipeOptions()),
      pdfMarkLabelLayout(outputRecipe),
    ), "application/pdf");
  });
  onExport("#export-tee-selected-techpack", () => {
    const planSize = customOneSizeStyle() ? selectedGradePlanSize() : null;
    const step = selectedOutputStep();
    const blockAtSize = planSize?.block ?? semanticSizeBlock(step);
    exportablePieces(blockAtSize, planSize?.ready ?? semanticSizeReady(step));
    const size = {
      label: exportSizeLabel(),
      measurements: planSize?.measurements ?? gradeMeasurements(measurements, recipe.grade, step),
      options: isTeeVNeckActive(recipeOptions())
        ? teeVBandTechPackOptions(
          planSize?.options ?? recipeOptions(),
          blockPieces(blockAtSize!),
          teeNeckbandSettings(planSize, currentTeeNeckbandOptions()),
          recipe.name === "fitted" ? "Fitted Tee" : "Tee",
        )
        : hasActiveFittedScoopNeckband(recipe, recipeOptions())
          ? teeNeckbandTechPackOptions(
            recipeOptions(),
            blockPieces(blockAtSize!),
            teeNeckbandSettings(planSize, currentTeeNeckbandOptions()),
            "Fitted Scoop-neck Tee",
          )
          : planSize?.options ?? recipeOptions(),
      block: blockAtSize!,
    };
    const output = exportTechPackV2ForSelectedSize(
      recipeForCurrentOutputs(), size, undefined, stretchFabric, surfacePlacementsNow(), targetStyle, false,
    );
    download(`${exportRecipeName()}-${size.label}-selected-techpack.pdf`, output, "application/pdf");
  }, () => supportsTeeVBand(recipe) && (recipe.name === "tee" || hasActiveVBand(recipe, recipeOptions())
    || hasActiveFittedScoopNeckband(recipe, recipeOptions())) && !hasConflictingTeeNecklineOptions(recipeOptions())
    && (!(hasActiveVBand(recipe, recipeOptions()) || hasActiveFittedScoopNeckband(recipe, recipeOptions()))
      || teeVBandOutputError === "") && canExport());
  // The draft tech pack is a whole-style document (paginated piece overview +
  // graded table), so it uses live measurements and ignores the size picker.
  // The overview is explicitly not to scale; cutting files remain separate.
  onExport("#export-techpack", () => {
    const techPackRecipe = recipeForTechPackOutputs();
    const planRun = customOneSizeStyle() ? currentGradePlanRun().sizes : null;
    const vNeckActive = isTeeVNeckActive(recipeOptions()) && !hasConflictingTeeNecklineOptions(recipeOptions());
    const wholeRunOptions = vNeckActive
      ? { ...recipeOptions(), ...currentTeeNeckbandOptions() }
      : recipeOptions();
    const output = planRun
      ? exportTechPackV2ForGradePlan(techPackRecipe, planRun.map((size) => ({
        label: size.label, measurements: size.measurements!,
        options: vNeckActive ? { ...size.options!, ...currentTeeNeckbandOptions() } : size.options!,
        block: size.block!,
      })), undefined, stretchFabric, surfacePlacementsNow(), targetStyle, gradePlanState!.plan!.baseSizeLabel!,
        pomExceptionRows(planRun), starterOutputStatusNote(), false)
      : exportTechPackV2(techPackRecipe, measurements, undefined, stretchFabric, wholeRunOptions, surfacePlacementsNow(), targetStyle,
        starterOutputStatusNote());
    download(`${exportRecipeName()}-techpack.pdf`, output, "application/pdf");
  }, canExportRun, true);
  // The projector file carries EVERY graded size as a toggleable layer, so it too
  // is a whole-style file and ignores the per-size picker.
  onExport("#export-projector", () => {
    const planRun = customOneSizeStyle() ? currentGradePlanRun().sizes : null;
    const projectorRun = planRun?.map((size) => ({
      label: size.label, step: size.position, block: size.block!,
      allowances: allowancesForOptions(size.options!),
      options: size.options!,
    }));
    download(`${exportRecipeName()}-projector.svg`, exportProjectorSvg(
      recipeForCurrentOutputs(), measurements, recipeOptions(), projectorRun, planRun ? pomExceptionRows(planRun) : [], starterOutputStatusNote("projector"),
    ), "image/svg+xml");
  }, canExportRun, true);
  // The print sheet carries one style's artwork at true scale, so like the
  // tech pack and projector it is a whole-style file and ignores the picker.
  onExport("#export-surface-sheet", () => {
    download(`${exportRecipeName()}-surface-sheet.svg`, exportSurfaceSheet(surfacePlacementsNow(), targetStyle), "image/svg+xml");
  }, () => styleReviewed && checkReviewed && baseDesignValid() && guidedCaptureBlocker() === null);
  onExport("#export-a0", () => {
    const options = recipeOptions();
    download(`${exportRecipeName()}-${exportSizeLabel()}-A0.pdf`, exportA0Pdf(
      exportPieces(), exportAllowances(), notchesForRecipeOptions(recipe, options), undefined,
      recipeA0OverflowEnabled(recipe, options), pdfMarkLabelLayout(recipe)
    ), "application/pdf");
  });

  // Slice 47: the desktop shell's File > Export menu clicks the SAME button
  // above rather than duplicating any export logic — main only knows which
  // kind was picked, never how to build the file. Absent electronAPI (a
  // plain browser tab), this is simply never registered.
  window.electronAPI?.onExportRequested?.((kind) => {
    const buttonId: Record<string, string> = {
      svg: "export-svg", dxf: "export-dxf", pdf: "export-pdf",
      techpack: "export-techpack", projector: "export-projector", a0: "export-a0",
    };
    const id = buttonId[kind];
    if (!id || refuseWhileHeld()) return;
    const wholeRun = kind === "techpack" || kind === "projector" || kind === "marker";
    if (wholeRun ? !canExportRun() : !canExport()) {
      setStep("refine");
      flash("Review Style and the current digital checks before exporting.", UI_INLINE.lineActive);
      return;
    }
    setStep("output");
    root.querySelector<HTMLButtonElement>(`#${id}`)?.click();
  });

  root.querySelector<HTMLButtonElement>("#save-pattern")!.addEventListener("click", () => {
    const saveCurrentDesign = (): void => {
    const widthProblem = fabricWidthError();
    if (widthProblem) { flash(`Save failed: ${widthProblem}`, UI_INLINE.lineActive); return; }
    const workspace = currentWorkspace();
    const bufferValue = nestBufferRaw.trim() === "" ? NaN : Number(nestBufferRaw);
    const availableValue = nestAvailableRaw.trim() === "" ? null : Number(nestAvailableRaw);
    const nestingIntelligence = { bufferPct: bufferValue, availableLengthCm: availableValue, napAware: nestNap };
    const validation = deserialize(serialize(measurements, fabric, garmentOptions, workspace, appearance, surfaceBook, nestingIntelligence, semanticEdits));
    if (!validation.ok) { flash(`Save failed: ${validation.error}`, UI_INLINE.lineActive); return; }
    const { ok: _ok, ...design } = validation;
    const saveRevision = outputRevision;
    if (projectWorkflow) {
      projectPersistenceState.textContent = "Saving this style…";
      projectPersistenceState.dataset.state = "unsaved";
      void projectWorkflow.saveActiveDesign(design).then(() => {
        const legacyProjectionSaved = saveToStorage(
          design.measurements,
          design.fabric,
          design.garmentOptions,
          design.workspace,
          design.appearance,
          design.surface,
          design.nestingIntelligence,
          design.semanticEdits,
        );
        pendingRecovery = null;
        renderRecoveryPrompt();
        if (outputRevision === saveRevision) {
          savedRevision = saveRevision;
          savedDesignRevision = designRevision;
          savedPersistentOutputRevision = persistentOutputRevision;
          syncExportSizes();
          draw();
          projectPersistenceState.textContent = legacyProjectionSaved
            ? "Saved in this style"
            : "Saved in this style · older single-style copy unavailable";
          projectPersistenceState.dataset.state = "saved";
        }
        projectManager?.refresh("This style is saved on this device.");
        flash(legacyProjectionSaved ? "Saved ✓" : "Saved in project; legacy copy unavailable.", UI_INLINE.ok);
      }).catch((error: unknown) => {
        const code = (error as { code?: unknown } | null)?.code;
        const message = code === "conflict"
          ? "Stale project · reload the project before saving these edits."
          : `Save failed: ${error instanceof Error ? error.message : "project storage error"}`;
        projectPersistenceState.textContent = message;
        projectPersistenceState.dataset.state = code === "conflict" ? "stale" : "failed";
        projectManager?.refresh(message);
        flash(message, UI_INLINE.lineActive);
      });
      return;
    }
    if (saveToStorage(measurements, fabric, garmentOptions, workspace, appearance, surfaceBook, nestingIntelligence, semanticEdits)) {
      savedRevision = outputRevision;
      savedDesignRevision = designRevision;
      savedPersistentOutputRevision = persistentOutputRevision;
      syncExportSizes();
      draw();
      pendingRecovery = null;
      clearStoredRecovery();
      renderRecoveryPrompt();
      flash("Saved ✓", UI_INLINE.ok);
    } else flash("Save failed", UI_INLINE.lineActive);
    };
    const reportFlushFailure = (error: unknown): void => {
      const message = error instanceof Error ? error.message : "Pending field history could not be saved.";
      projectPersistenceState.textContent = message;
      projectPersistenceState.dataset.state = "failed";
      projectManager?.refresh(message);
      flash(message, UI_INLINE.lineActive);
    };
    if (!projectWorkflow) {
      saveCurrentDesign();
      return;
    }
    void flushPendingFieldObservations!().then(saveCurrentDesign).catch(reportFlushFailure);
  });

  root.querySelector<HTMLButtonElement>("#load-pattern")!.addEventListener("click", () => {
    const loadCurrentDesign = (): void => {
      if (projectWorkflow) {
        requestLoad(projectWorkflow.snapshot.activeStyle.design);
        return;
      }
      const loaded = readFromStorage();
      if (!loaded.ok) { flash(loaded.error, UI_INLINE.label); return; }
      requestLoad(loaded);
    };
    const reportFlushFailure = (error: unknown): void => {
      const message = error instanceof Error ? error.message : "Pending field history could not be saved.";
      projectPersistenceState.textContent = message;
      projectPersistenceState.dataset.state = "failed";
      flash(message, UI_INLINE.lineActive);
    };
    if (!projectWorkflow) {
      loadCurrentDesign();
      return;
    }
    afterPendingWrites(flushPendingFieldObservations!, loadCurrentDesign, reportFlushFailure);
  });

  const syncWorkspace = (restoring: boolean): void => {
    patternMeasurementNavigation = null;
    patternMeasurementFeedback = "";
    selectedControlPages.clear();
    editedFront = null;
    selectedId = null;
    dragStart = null;
    activeDim = null;
    hoveredDim = null;
    focusedDim = null;
    root.querySelector<HTMLElement>("#controls-panel")!.outerHTML = controlsMarkup(
      measurements, activeMeasurementFields(), activeOptionDefinitions(), recipeOptions(), recipe.name, activeFieldObservations(),
      starterFieldLabelOverrides(starterOrigin?.entryId));
    wireMeasurementInputs();
    syncGarmentCards();
    swatches.forEach((swatch) => {
      const on = swatch.dataset.fabric === fabric;
      swatch.style.outline = on ? `2px solid ${UI_INLINE.lineActive}` : "none";
      swatch.setAttribute("aria-pressed", String(on));
    });
    stretchSelect.value = stretchFabric.name;
    syncMaterialCards();
    syncAppearanceControls();
    fabricWidthRaw = String(fabricWidth);
    widthInput.value = fabricWidthRaw;
    syncNestIntelInputs();
    syncExportSizes();
    if (restoring && journey.tutorial.status === "unseen") {
      journey = {
        ...journey,
        step: "measure",
        familiar: true,
        tutorial: { status: "suppressed", step: "measure" },
      };
      persistJourney();
    }
    setBodyCroquisView(bodyCroquisView);
    setScope(nestScope);
    setView(view);
    applyDisclosure();
  };

  const applyRawDraft = (
    rawMeasurements: Partial<Record<keyof Measurements, string>>,
    rawOptions: Record<string, Record<string, string>>
  ): void => {
    root.querySelectorAll<HTMLInputElement>("input[data-field]").forEach((input) => {
      const raw = rawMeasurements[input.dataset.field as keyof Measurements];
      if (raw !== undefined) input.value = raw;
    });
    const options = rawOptions[recipe.name] ?? {};
    root.querySelectorAll<HTMLInputElement>("input[data-option]").forEach((input) => {
      const raw = options[input.dataset.option!];
      if (raw !== undefined) input.value = raw;
    });
    syncTeeNeckbandInputsFromState();
  };

  function acceptRecovery(file: Omit<RecoveryFile, "v">): void {
    const nextMeasurements = { ...STANDARD_M };
    FIELDS.forEach((field) => {
      const value = file.measurements[field.id];
      nextMeasurements[field.id] = value === null ? NaN : value;
    });
    measurements = nextMeasurements;
    garmentOptions = Object.fromEntries(Object.entries(file.garmentOptions).map(([name, values]) => [name,
      Object.fromEntries(Object.entries(values).map(([id, value]) => [id, value === null ? NaN : value]))])) as GarmentOptionsByRecipe;
    fabric = file.fabric;
    appearance = { ...file.appearance };
    surfaceBook = file.surface;
    nestBufferRaw = file.rawNestingIntelligence.buffer;
    nestAvailableRaw = file.rawNestingIntelligence.available;
    nestNap = file.rawNestingIntelligence.napAware;
    semanticEdits = file.semanticEdits ?? null;
    semanticSourceCache = null;
    semanticEvaluationCache = null;
    teeConstruction = file.workspace.teeConstruction!;
    recipe = garmentForConstruction(file.workspace.garment, teeConstruction);
    followGarment();
    starterOrigin = file.workspace.starterOrigin ?? null;
    targetStyle = file.workspace.targetStyle;
    stretchFabric = STRETCH_FABRICS.find((candidate) => candidate.name === file.workspace.stretchFabric)!;
    materialSelectionExplicit = file.materialSelectionExplicit;
    view = file.workspace.view;
    bodyCroquisView = file.workspace.bodyCroquisView;
    exportStep = customOneSizeStyle() ? 0 : file.workspace.exportStep;
    fabricWidth = file.workspace.fabricWidth;
    nestScope = file.workspace.nestScope;
    styleReviewed = false;
    checkReviewed = false;
    journey = { ...journey, exported: false };
    celebrating = false;
    persistJourney();
    syncWorkspace(true);
    syncGarmentChoices();
    marker.disabled = customOneSizeStyle();
    marker.title = markerAvailabilityTitle();
    applyRawDraft(file.rawMeasurements, file.rawOptions);
    pendingRecovery = null;
    clearStoredRecovery();
    renderRecoveryPrompt();
    history = emptyHistory();
    historyPresent = captureDraftSnapshot();
    markOutputDirty(true);
    draw();
  }

  function applyHistorySnapshot(snapshot: DraftSnapshot): void {
    measurements = { ...snapshot.measurements };
    garmentOptions = copyOptions(snapshot.garmentOptions);
    fabric = snapshot.fabric;
    appearance = { ...snapshot.appearance };
    teeConstruction = snapshot.teeConstruction;
    recipe = garmentForConstruction(snapshot.garment, teeConstruction);
    followGarment();
    starterOrigin = snapshot.starterOrigin;
    targetStyle = snapshot.targetStyle;
    stretchFabric = STRETCH_FABRICS.find((candidate) => candidate.name === snapshot.stretchFabric)!;
    materialSelectionExplicit = snapshot.materialSelectionExplicit;
    view = snapshot.view;
    bodyCroquisView = snapshot.bodyCroquisView;
    exportStep = customOneSizeStyle() ? 0 : snapshot.exportStep;
    fabricWidth = snapshot.fabricWidth;
    nestScope = snapshot.nestScope;
    syncGarmentCards();
    root.querySelector<HTMLElement>("#controls-panel")!.outerHTML = controlsMarkup(
      measurements, activeMeasurementFields(), activeOptionDefinitions(), recipeOptions(), recipe.name, activeFieldObservations(),
      starterFieldLabelOverrides(starterOrigin?.entryId));
    wireMeasurementInputs();
    syncGarmentChoices();
    syncExportSizes();
    syncWorkspace(true);
    applyRawDraft(snapshot.rawMeasurements, snapshot.rawOptions);
    historyPresent = captureDraftSnapshot();
    markOutputDirty(true);
    draw();
  }

  const performUndo = (): boolean => {
    const current = historyPresent!;
    const transition = undoHistory(history, current);
    if (!transition) return false;
    history = transition.history;
    applyHistorySnapshot(transition.current);
    return true;
  };
  const performRedo = (): boolean => {
    const current = historyPresent!;
    const transition = redoHistory(history, current);
    if (!transition) return false;
    history = transition.history;
    applyHistorySnapshot(transition.current);
    return true;
  };

  const nativeEditingTarget = (target: EventTarget | null): boolean => {
    const element = target as HTMLElement | null;
    return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
      || element instanceof HTMLSelectElement || element?.isContentEditable === true;
  };
  addMountWindowListener("keydown", (event) => {
    if (activeMountRoot !== root) return;
    if (!(event.ctrlKey || event.metaKey) || event.altKey || nativeEditingTarget(event.target)) return;
    const key = event.key.toLowerCase();
    if ((key === "z" || key === "y") && refuseWhileHeld()) {
      event.preventDefault();
      return;
    }
    const handled = key === "z" ? (event.shiftKey ? performRedo() : performUndo())
      : key === "y" ? performRedo() : false;
    if (handled) event.preventDefault();
  });
  addMountWindowListener("beforeunload", (event) => {
    if (activeMountRoot !== root) return;
    if (outputRevision === savedRevision) return;
    event.preventDefault();
    event.returnValue = "";
  });

  syncWorkspace(saved !== null && !projectWorkflow?.initializedFirstRun);
  savedRevision = outputRevision;
  savedDesignRevision = designRevision;
  savedPersistentOutputRevision = persistentOutputRevision;
  historyPresent = captureDraftSnapshot();
  recoveryTrackingEnabled = true;
  undoButton.addEventListener("click", () => { performUndo(); });
  redoButton.addEventListener("click", () => { performRedo(); });
  syncHistoryControls();
  if (projectWorkflow) {
    projectManager = new ProjectManager({
      host: projectManagerHost,
      workflow: projectWorkflow,
      initialStatusMessage: uiqOperationalClarityEnabled
        ? "Project data is stored locally on this device."
        : "Saved project is ready on this device.",
      getCurrentDesign: currentSavedDesign,
      getBlankDesign: blankSavedDesign,
      hasUnsavedChanges: () => persistentOutputRevision !== savedPersistentOutputRevision,
      onStyleLoaded: (loaded: LoadedProject, recovery: RecoveryPayload | null) => {
        // A guided route, and its export guard, belongs to its style until the editor is chosen:
        // leaving the style sets it aside, and loading that style again brings it back.
        if (measurementCapture) openRouteGarments.set(measurementCapture.styleId!, measurementCapture.recipeId);
        setRouteAside();
        const { id, design } = loaded.activeStyle;
        const garment = design.workspace.garment;
        // Prefer the loaded garment's route; otherwise the one left open, which still holds.
        takeRoute(id, heldRoutes.has(routeKey(id, garment)) ? garment : openRouteGarments.get(id) ?? garment);
        openRouteGarments.delete(id);
        editorReturnNotice = false;
        applyLoaded(loaded.activeStyle.design, recovery, false);
        projectPersistenceState.textContent = recovery
          ? "Style loaded · unfinished recovery is available below"
          : "Saved in this style";
        projectPersistenceState.dataset.state = recovery ? "unsaved" : "saved";
      },
      getGuidedBlocker: (stage) => stage === "review" ? guidedReviewBlocker() : productionPackCaptureBlocker(),
      setBusy: (busy) => { root.inert = busy; phoneWorkspace?.refresh(); },
      // The manager flushes before it changes style, so that wait holds other actions too.
      flushPendingFieldObservations: async () => {
        const release = holdActions("pending changes are saved");
        try {
          await flushPendingFieldObservations!();
        } finally {
          release();
        }
      },
      holdEditor: () => holdActions("the style loads"),
      hasPendingFieldObservations: writesPending,
      artworkStore: artworkAssetStore,
      inspectAsset: artworkInspector,
      canFreezeOutputs: () => customOneSizeStyle()
        ? canExportRun() && gradePlanDesignIsSaved()
          && (gradePlanSelectedLabel === null || selectedGradePlanSize()?.poms.every((pom) => pom.exceptionReason === null) === true)
        : canExport() && styleReviewed && checkReviewed && baseDesignValid(),
      getFreezeBlocker: () => customOneSizeStyle()
        ? gradePlanApproved()
          ? currentGradePlanRun().issues[0]
            ?? (gradePlanSelectedLabel !== null && selectedGradePlanSize()?.poms.some((pom) => pom.exceptionReason !== null)
              ? "The selected-size files cannot carry a not-applicable POM reason; choose another size before freezing outputs."
              : canExportRun() ? null : "Review Style and the current digital checks before freezing outputs.")
          : "Whole-run output capture is unavailable until you review and approve a grade plan."
        : null,
      getTechPackShareOutput: async (expectedRevisionId: string): Promise<TechPackShareFreezeInput | null> => {
        const captureMessage = productionPackCaptureBlocker();
        if (captureMessage) throw new Error(captureMessage);
        const expected = productionPackContext(projectWorkflow.snapshot);
        if (!expected.ok || expected.value.revision.revisionId !== expectedRevisionId
          || expected.value.record.approval.state !== "APPROVED"
          || expected.value.record.approval.revisionId !== expectedRevisionId) {
          throw new Error(expected.ok
            ? "Approve the current saved Tech Pack revision before freezing its local share."
            : expected.message);
        }
        const expectedKey = productionPackBindingKey(expected.value.binding);
        const fresh = await readFreshProductionPackContext();
        if (!fresh.ok || productionPackBindingKey(fresh.value.binding) !== expectedKey) {
          throw new Error(fresh.ok
            ? "The saved revision or scoped approval changed in another window. Reload before freezing a local share."
            : fresh.message);
        }
        const sections = [...productionPackSections];
        const attachments = sections.includes("artwork")
          ? await resolveProductionPackAttachments(fresh.value.revision) : [];
        const outputs = await createProductionPackOutputs({
          record: fresh.value.record,
          revision: fresh.value.revision,
          currentHeadRevisionId: fresh.value.revision.revisionId,
          preset: productionPackPreset,
          selectedSections: sections,
          attachments,
        });
        const after = await readFreshProductionPackContext();
        if (!after.ok || productionPackBindingKey(after.value.binding) !== expectedKey
          || !productionPackOutputMatchesCurrentRevision(outputs, after.value.binding)
          || outputs.manifest.selectedSections.length !== sections.length
          || outputs.manifest.selectedSections.some((section, index) => section !== sections[index])) {
          throw new Error("The saved revision or scoped approval changed while the frozen Tech Pack files were generating. Reload and retry.");
        }
        // The design can still change while files generate (keyboard Undo), so check the readings again.
        const lateCaptureMessage = productionPackCaptureBlocker();
        if (lateCaptureMessage) throw new Error(`Nothing was frozen. ${lateCaptureMessage}`);
        return {
          revisionId: outputs.manifest.revisionId,
          revisionContentDigest: outputs.manifest.revisionContentDigest,
          selectedSections: outputs.manifest.selectedSections,
          artifacts: [
            {
              artifactId: "tech-pack-exchange-zip",
              extension: "zip",
              displayName: "production-pack.techpack.zip",
              mediaType: "application/zip",
              bytes: new Uint8Array(outputs.archiveBytes.buffer, outputs.archiveBytes.byteOffset, outputs.archiveBytes.byteLength),
            },
            {
              artifactId: "tech-pack-production-pdf",
              extension: "pdf",
              displayName: "production-pack.pdf",
              mediaType: "application/pdf",
              bytes: new Uint8Array(outputs.pdfBytes.buffer, outputs.pdfBytes.byteOffset, outputs.pdfBytes.byteLength),
            },
          ],
        };
      },
      getFrozenOutputSet: async () => {
        const customRun = customOneSizeStyle() ? currentGradePlanRun().sizes : null;
        if (customOneSizeStyle()
          ? !canExportRun() || !gradePlanDesignIsSaved()
            || (gradePlanSelectedLabel !== null && selectedGradePlanSize()?.poms.some((pom) => pom.exceptionReason !== null) === true)
          : !canExport() || !styleReviewed || !checkReviewed || !baseDesignValid()) return null;
        const currentRecipe = recipeForCurrentOutputs();
        const techPackRecipe = recipeForTechPackOutputs();
        const selectedPlanSize = customRun
          ? customRun.find((size) => gradePlanLabelKey(size.label)
            === gradePlanLabelKey(gradePlanSelectedLabel ?? gradePlanState!.plan!.baseSizeLabel!))
          : null;
        const label = customRun ? selectedPlanSize!.label : exportSizeLabel();
        const selectedBlock = customRun ? selectedPlanSize!.block! : semanticSizeBlock(selectedOutputStep())!;
        const pieces = customRun ? blockPieces(selectedBlock) : exportPieces();
        const allowances = customRun ? allowancesForOptions(selectedPlanSize!.options!) : currentAllowances();
        const vNeckActive = hasActiveVBand(currentRecipe, recipeOptions(currentRecipe));
        const vNeckConflict = vNeckActive && hasConflictingTeeNecklineOptions(recipeOptions(currentRecipe));
        const liveBandOptions = currentTeeNeckbandOptions();
        const frozenBandSettings = vNeckActive
          ? teeNeckbandSettings(selectedPlanSize, liveBandOptions)
          : null;
        const canFreezeVBand = vNeckActive && !vNeckConflict && teeVBandOutputError === "" && frozenBandSettings !== null;
        const projectorRun = customRun?.map((size) => ({
          label: size.label, step: size.position, block: size.block!, allowances: allowancesForOptions(size.options!),
          options: size.options!,
        }));
        const wholeRunOptions = vNeckActive && !vNeckConflict
          ? { ...recipeOptions(), ...liveBandOptions }
          : recipeOptions();
        const techPack = customRun
          ? exportTechPackV2ForGradePlan(techPackRecipe, customRun.map((size) => ({
            label: size.label, measurements: size.measurements!,
            options: vNeckActive && !vNeckConflict ? { ...size.options!, ...liveBandOptions } : size.options!,
            block: size.block!,
          })), undefined, stretchFabric, surfacePlacementsNow(), targetStyle, gradePlanState!.plan!.baseSizeLabel!,
            pomExceptionRows(customRun), starterOutputStatusNote(), false)
          : exportTechPackV2(techPackRecipe, measurements, undefined, stretchFabric, wholeRunOptions, surfacePlacementsNow(), targetStyle,
            starterOutputStatusNote());
        const selectedSizeOptions = recipeOptions(currentRecipe);
        const artifacts = [
          { artifactId: "selected-size-svg", extension: "svg", displayName: `${exportRecipeName()}-${label}.svg`, mediaType: "image/svg+xml", content: exportSvg(pieces, allowances, notchesForRecipeOptions(currentRecipe, selectedSizeOptions)) },
          { artifactId: "selected-size-dxf", extension: "dxf", displayName: `${exportRecipeName()}-${label}.dxf`, mediaType: "image/vnd.dxf", content: exportDxf(withBiasCutGrainlineMarks(pieces, selectedSizeOptions), allowances) },
          { artifactId: "selected-size-tiled-pdf", extension: "pdf", displayName: `${exportRecipeName()}-${label}.pdf`, mediaType: "application/pdf", content: exportPrintPdf(
            pieces, allowances, undefined, 1.0, notchesForRecipeOptions(currentRecipe, selectedSizeOptions), pdfMarkLabelLayout(currentRecipe),
          ) },
          { artifactId: "selected-size-a0-pdf", extension: "pdf", displayName: `${exportRecipeName()}-${label}-A0.pdf`, mediaType: "application/pdf", content: exportA0Pdf(pieces, allowances, notchesForRecipeOptions(currentRecipe, selectedSizeOptions), undefined, recipeA0OverflowEnabled(currentRecipe, selectedSizeOptions), pdfMarkLabelLayout(currentRecipe)) },
          { artifactId: "whole-run-tech-pack-pdf", extension: "pdf", displayName: `${exportRecipeName()}-techpack.pdf`, mediaType: "application/pdf", content: techPack },
          { artifactId: "whole-run-projector-svg", extension: "svg", displayName: `${exportRecipeName()}-projector.svg`, mediaType: "image/svg+xml", content: exportProjectorSvg(currentRecipe, measurements, recipeOptions(), projectorRun, customRun ? pomExceptionRows(customRun) : [], starterOutputStatusNote("projector")) },
          { artifactId: "whole-run-surface-sheet-svg", extension: "svg", displayName: `${exportRecipeName()}-surface-sheet.svg`, mediaType: "image/svg+xml", content: exportSurfaceSheet(surfacePlacementsNow(), targetStyle) },
        ];
        if (canFreezeVBand && frozenBandSettings) {
          const selectedBandOptions = teeVBandTechPackOptions(
            selectedPlanSize?.options ?? recipeOptions(currentRecipe), pieces, frozenBandSettings,
            currentRecipe.name === "fitted" ? "Fitted Tee" : "Tee",
          );
          const selectedBandTechPack = exportTechPackV2ForSelectedSize(currentRecipe, {
            label,
            measurements: selectedPlanSize?.measurements ?? gradeMeasurements(measurements, currentRecipe.grade, selectedOutputStep()),
            options: selectedBandOptions,
            block: selectedBlock,
          }, undefined, stretchFabric, surfacePlacementsNow(), targetStyle, false);
          artifacts.push(
            { artifactId: "selected-size-vneck-band-svg", extension: "svg", displayName: `${exportRecipeName()}-${label}-vneck-band.svg`, mediaType: "image/svg+xml", content: teeVNeckbandTemplateSvg(pieces, frozenBandSettings.lengthPercent, frozenBandSettings.finishedWidthCm, teeVBandFamilyLabel(currentRecipe)) },
            { artifactId: "selected-size-vneck-band-tech-pack-pdf", extension: "pdf", displayName: `${exportRecipeName()}-${label}-vneck-band-techpack.pdf`, mediaType: "application/pdf", content: selectedBandTechPack },
          );
        }
        const approvalRefs = customRun && gradePlanState?.plan
          ? [`grade-plan-sha256:${await jcsSha256Hex(gradePlanState.plan)}`]
          : [];
        const gradePlanFreeze = customRun && gradePlanState?.plan
          ? { record: gradePlanState.plan, approvalRef: approvalRefs[0]! }
          : undefined;
        return {
          selectedSizes: [{ sizeId: customRun
            ? `${recipe.name}-grade-plan-${gradePlanState!.plan!.revision}-${encodeURIComponent(label)}`
            : `${recipe.name}-step-${selectedOutputStep()}`, label }],
          ...(canFreezeVBand
            ? {
              schemaVersion: VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION,
              approvalRefs,
              ...(gradePlanFreeze ? { gradePlanFreeze } : {}),
            }
            : customRun ? {
              schemaVersion: GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION,
              approvalRefs,
              gradePlanFreeze,
            } : {}),
          artifacts,
        };
      },
      ...(window.electronAPI?.saveFile ? {
        saveFrozenArtifact: async (filename: string, bytes: Blob): Promise<boolean> => {
          const text = new TextDecoder("utf-8", { fatal: true }).decode(await bytes.arrayBuffer());
          const result = await window.electronAPI!.saveFile(filename, text);
          return result.saved;
        },
      } : {}),
      ...(window.electronAPI?.saveProjectPackage ? {
        savePackage: async (filename: string, blob: Blob): Promise<boolean> => {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const result = await window.electronAPI!.saveProjectPackage!(filename, bytes);
          return result.saved;
        },
      } : {}),
    });
  }
  measurementRail = mountMeasurementRail(root, { onSelect: focusGuidanceField });
  registerMountCleanup(() => measurementRail!.dispose());
  narrowWorkspace = mountNarrowWorkspace(root, {
    onChange: () => { applyInspectionPresentation(); renderSpatialGuidance(); },
  });
  registerMountCleanup(() => narrowWorkspace!.dispose());
  const viewMenu = mountViewMenu(root);
  registerMountCleanup(() => viewMenu.dispose());
  applyInspectionPresentation();
  renderSpatialGuidance();
  if (projectWorkflow) {
    notesWorkspace = mountReviewNotesWorkspace({
      desktopParent: root.querySelector<HTMLElement>("#studio-route-projects")!,
      getContext: () => buildReviewNotesContext(projectWorkflow.snapshot),
      storeOptions: options.reviewNotesStoreOptions,
      download: async (blob, filename) => {
        if (window.electronAPI?.saveFile) {
          const result = await window.electronAPI.saveFile(filename, await blob.text());
          return result.saved;
        }
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url; anchor.download = filename;
        try { anchor.click(); } finally { window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
        return true;
      },
      copyText: text => navigator.clipboard.writeText(text),
    });
    phoneWorkspace = mountPhoneWorkspace(root, {
      notesHost: notesWorkspace.host,
      getSnapshot: () => projectWorkflow.snapshot,
      readArtifact: (manifestId, artifactId) => projectWorkflow.readFrozenArtifact(manifestId, artifactId),
      getBusy: () => root.inert,
      getStatus: () => projectManagerHost.querySelector<HTMLElement>("#project-manager-status")!.textContent!,
      onImport: () => { projectManagerHost.querySelector<HTMLInputElement>("#project-package-file")!.click(); },
      onDownload: (manifestId, artifactId) => {
        const button = Array.from(projectManagerHost.querySelectorAll<HTMLButtonElement>('[data-project-action="download-frozen"]'))
          .find((candidate) => candidate.dataset.manifestId === manifestId && candidate.dataset.artifactId === artifactId);
        button?.click();
      },
    });
    notesWorkspace.attachPhonePanel(phoneWorkspace.notesPanel!);
    refreshNotesSnapshot();
    registerMountCleanup(() => { notesWorkspace!.attachPhonePanel(null); phoneWorkspace!.dispose(); notesWorkspace!.dispose(); });
    const closeDesktopOverlaysOnPhone = (): void => {
      if (window.innerWidth > 760) return;
      closeLoadConfirmation();
      closeGradeRefresh();
      if (fieldHistoryDialog.open) closeFieldHistory();
      if (closeProductionPackReader()) {
        root.querySelector<HTMLElement>(".phone-workspace [role='tab'][aria-selected='true']")!.focus();
      }
    };
    addMountWindowListener("resize", closeDesktopOverlaysOnPhone);
    closeDesktopOverlaysOnPhone();
  }
  renderRecoveryPrompt();
}

/** Geometry checks remain owned by their recipe, but a failed fact still needs
 * a useful correction target when it is repeated in Guidance. */
const CHECK_FIELDS: Readonly<Record<string, string>> = {
  "Shoulder seam (front ↔ back)": "shoulderWidth",
  "Side seam (front ↔ back)": "chest",
  "Sleeve underarm (left ↔ right)": "bicep",
  "Sleeve-cap ease": "bicep",
  "Dart legs equal": "chest",
  "Hem square to the fold": "length",
  "Waist square to the fold": "waist",
};
