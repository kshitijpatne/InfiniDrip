// The thin DOM glue: mount the shell, then on every measurement (or fabric)
// change re-draft, re-render the canvas, garment, guidance, and style. All real
// logic lives in the pure modules.
import { activateModalFocus } from "./modal-focus";
import { G04_TECHNICAL_FLAT_MAPPINGS } from "../render/technical-flat-mapping";

import { Measurements, STANDARD_M, Piece, STRETCH_FABRICS, GarmentOptionsByRecipe, GarmentOptions, JeansOptions, defaultGarmentOptions, garmentOptionsForStyle, optionAppliesToStarterEntry, wovenHipBelowHem, wovenHipBelowHemNote, usesFittedPrincessSeam, fittedArmholeLengthRefusal, wovenShirtBodyHalfWidths, wovenShirtHipStationY, withModeledPomLabels, pomsForRecipeOptions, notchesForRecipeOptions, piecesForRecipeBlock, recipeA0OverflowEnabled, optionalOptionActionLabel, draftJeansWithGuidance, jeansSizeRunWithGuidance, dartOf, lineMark } from "../drafting";
import { gradeRecipeRun, gradeMeasurements, draftRecipeAtSize, draftRecipeReviewAtSize, specSheet, GARMENTS, GarmentRecipe, garmentByName, garmentForConstruction } from "../drafting";
import { block, blockPieces } from "../drafting";
import { pieceToPath } from "../render/shape";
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
  neckbandErrorText,
  type TeeConstruction,
} from "../drafting/tshirt";
import { rangeCorrection, screenFabricName, screenLabel } from "../guidance/wording";
import { wovenShirtAllowances } from "../drafting/shirt";
import type { AllowanceSpec } from "../drafting/allowance";
import { exportSvg, exportDxf, exportPdf, exportPrintPdf, exportTechPackV2, exportTechPackV2ForGradePlan, exportTechPackV2ForSelectedSize, exportProjectorSvg, exportA0Pdf, a0OversizedPieceNames, exportSurfaceSheet, exportSurfacePlacementPdf, placementReference, placementPagesForPack, type PlacementPages, type SurfacePlacementReference, flattenPiece, nestPieces, gradedMarker, gradedMarkerForRun, createDxfInterchangePackage, auditDxfInterchangeRoundTrip } from "../export";
import { renderSeamMarks, edgePath } from "../render/editor";
import { planSeamMatch, seamPairsForPiece, seamSideEdges, type SeamPair } from "../edit/seam-link";
import { edgeShapesMarkup, seamColourSlot, seamLegendMarkup } from "./seam-legend";
import { plainPatternName } from "../edit/plain-names";
import { editIssueDetails, editIssueSummary, groupEditIssues, withoutInternalSize } from "../edit/issue-groups";
import { latestMemo } from "./latest-memo";
import { renderBlueprint, renderGarment, renderCrewneckFigure, renderNest, renderFabricNest, renderDirectHandles, renderBody, renderBodyPair, renderSkirtGarment, renderSkirtBody, renderTrouserGarment, renderTrouserBody, renderTrouserBodyPair, renderTrouserSide, renderShortsGarment, renderShortsBody, renderShortsBodyPair, renderShortsSide, renderJoggerGarment, renderJoggerBody, renderJoggerBodyPair, renderSideCroquis, renderFigures, garmentOverlay, overlayNote, artworkLayerMarkup, artworkItemsMarkup, piecePreviewSvg, DEFAULT_FABRIC, type FigureView, type ArtworkDrawItem } from "../render";
import { renderHoodieBody, renderHoodieBodyPair, renderHoodieGarment } from "../render";
import { renderJeansBody, renderJeansBodyPair, renderJeansAssembled } from "../render";
import { moveHandle, edgeHandles, edgeMiddle, straightenEdgeMoves, Handle } from "../edit";
import {
  appendSemanticEditOperations,
  blockingGeometryIssue,
  createAnchorMoveOperation,
  createTopologyOperation,
  emptySemanticEditDocument,
  foldEdgeName,
  handleAxisLock,
  evaluateSemanticEditDocument,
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
  type SemanticEditOperation,
  type SemanticEditSourceInputs,
} from "../edit/semantic-edit";
import type { TopologyAction } from "../edit/topology";
import { DEFAULT_DART, nextDartKey, topologyPanelMarkup } from "./topology-panel";
import { dartTips, dartWords } from "../edit/dart-tip";
import type { Block } from "../drafting/block";
import { activeCanvasPalette, UI_INLINE } from "./ui-theme";
import { createThemeController, mountThemeSettings, type ThemeController } from "./theme-controller";
import { guide, Note } from "../guidance";
import { garmentReport, guidanceMeasurementFields, implausibleFields, MEASUREMENT_BOUNDS, plausibilityChecks, RATIO_BOUNDS } from "../guidance";
import { surfaceGuidance } from "../guidance/surface-notes";
import { availableLengthError, bufferError } from "../export/nesting-intelligence";
import { matchStyle, styleNames } from "../style";
import { FIELDS, applyChange, inputError, numericRangePosition, numericRangeState, stepNumericValue } from "./controls";
import { appShellMarkup, controlsMarkup, teeRangeText, optionStatusText, optionResetText, guidanceMarkup, styleMarkup, surfaceMarkup, artworkLibraryResultsMarkup, nestIntelReadout, specTableMarkup, customOneSizeSpecMarkup, checkMarkup, editIssueListMarkup, gradePlanNoticeMarkup, SIZE_PLAN_SAVE_NOTE, semanticEditorHintMarkup, editorHandleControlsMarkup, inspectionMarkup, patternAnnotationKeyMarkup, refreshCatalogThumbnails, BodyCroquisView, type ArtworkLibraryPanelData } from "./view";
import { mountPhoneWorkspace, type PhoneWorkspaceHandle } from "./phone-workspace";
import { mountReviewNotesWorkspace, type ReviewNotesWorkspace } from "./review-notes-workspace";
import { buildReviewNotesContext } from "./review-notes-context";
import type { ReviewNotesStoreOptions } from "./review-notes-store";
import { mountMeasurementRail, type MeasurementRail } from "./measurement-rail";
import { mountNarrowWorkspace, type NarrowWorkspaceController } from "./narrow-workspace";
import { adviceRow } from "./output-advice";
import { teeLiveFrame } from "./tee-fold";
import "./narrow-workspace.css";
import "./canvas-first.css";
import "./check-export.css";
import {
  NECKLINE_CONFLICT_NOTE, SIZE_REMOVED_NOTE, primaryExportProblem, selectedSizeExceptionNote, teeExportLayout, checkDetailText, outputPanelMarkup, outputTargetName, outputVerdict, outputVerdictText,
  printAtHomeFacts, type OutputItem, type OutputPanelModel,
} from "./check-export";
import type { CheckResult } from "../guidance/check";
import { fieldSlotMessage } from "./message-slots";
import {
  frameAt, frameDrawing, placeDrawing, reachableShift, viewBoxOf, zoomAbout,
  type DrawingAnchor, type DrawingFrame, type Point,
} from "./drafting-surface";
import { openSpotlightTour, type SpotlightTour, type TourStop } from "./spotlight-tour";
import { templateDifferences, templateOverlayMarkup } from "./template-preview";
import { pieceBounds } from "../render/shape";
import "./tech-pack-reader.css";
import { mountStudioNavigation } from "./studio-navigation";
import { mountFlatReading } from "./flat-reading";
import { mountViewMenu } from "./view-menu";
import "./enhancements/inspection/inspection-toolbar.css";
import { applyInspectionToolbarCandidate } from "./enhancements/inspection/inspection-toolbar";
import { a0ExportStatus } from "./a0-export-status";
import { projectErrorText } from "./screen-errors";
import { saveToStorage, loadFromStorage, readFromStorage, loadErrorText, serialize, deserialize, DEFAULT_WORKSPACE, defaultStretchFabricForGarment, Workspace, SaveFile, RecoveryFile, readRecoveryFromStorage, saveRecoveryToStorage, clearRecoveryFromStorage } from "./persist";
import { screenGarmentName, starterScreenText } from "./starter-screen-text";
import { starterOptionDefinitions, FITTED_CAP_SLEEVE_LENGTH_LABEL, FITTED_SLEEVE_LENGTH_BELOW_CAP_BASE_LABEL, POLO_BAND_COLLAR_ENTRY_ID, POLO_CLASSIC_LONG_SLEEVE_ENTRY_ID, POLO_CLASSIC_LONG_SLEEVE_LENGTH_LABEL, POLO_CLASSIC_TWO_BUTTON_ENTRY_ID, POLO_CROPPED_ENTRY_ID, POLO_LONGLINE_ENTRY_ID, POLO_LOW_EASE_ENTRY_ID, POLO_RELAXED_ENTRY_ID, POLO_ZIP_PLACKET_ENTRY_ID, TROUSER_BARREL_LEG_ENTRY_ID, TROUSER_BOOTCUT_ENTRY_ID, TROUSER_CARGO_ENTRY_ID, TROUSER_CLASSIC_STRAIGHT_ENTRY_ID, TROUSER_PLEATED_FRONT_ENTRY_ID, TROUSER_ELASTIC_PULLON_ENTRY_ID, TROUSER_TAPERED_ENTRY_ID, TROUSER_WIDE_LEG_ENTRY_ID, WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID, WOVEN_SHIRT_CAMP_COLLAR_ENTRY_ID, WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID, WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID, WOVEN_SHIRT_OVERSIZED_LOOSE_DROP_ENTRY_ID, WOVEN_SHIRT_TUNIC_LONGLINE_ENTRY_ID, starterControlError, STARTER_REGISTRY, starterEntryById, starterMeasurementFields, starterOriginForEntry, type StarterOrigin, starterRouteOptions } from "./starter-registry";
import { TROUSER_BARREL_BOW_OPTION, TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY, TROUSER_BOOTCUT_PROFILE_ROUTE_KEY, TROUSER_CARGO_PROFILE_ROUTE_KEY, TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY, TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY, TROUSER_TAPERED_PROFILE_ROUTE_KEY, TROUSER_OPTION_DEFINITIONS } from "../drafting/trouser-contract";
import { poloBandCollarRecipeForOutput, poloClassicLongSleeveRecipeForOutput, poloCroppedRecipeForOutput, poloLonglineRecipeForOutput, poloLowEaseRecipeForOutput, poloRelaxedRecipeForOutput, poloZipPlacketRecipeForOutput } from "./polo-starter-output";
import { DEFAULT_POLO_OPTIONS, POLO_BAND_COLLAR_PROFILE_OPTION_ID, POLO_ZIPPER_CLOSURE_PROFILE_OPTION_ID } from "../drafting/polo";
import { FITTED_CAP_SLEEVE_ENTRY_ID, FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID } from "../drafting/fitted";
import { teeArmholeLengthNote, teeEaseComparison } from "../drafting/tshirt-guidance";
import { TANK_N04_ENTRY_ID, TANK_N05_ENTRY_ID, TANK_N06_ENTRY_ID, TANK_N07_ENTRY_ID, TANK_N08_ENTRY_ID, TANK_N08_PROFILE_ROUTE_KEY, TANK_N08_SHELF_DROP_OPTION_ID, TANK_RACERBACK_BACK_CUT_IN_OPTION_ID, TANK_RACERBACK_ENTRY_ID, TANK_SQUARE_NECK_CORNER_RADIUS_OPTION_ID, tankN06ArmholeLengthNote, tankNotchesForOptions, tankRacerbackControlOffsetCm } from "../drafting/tank";
import { SKIRT_A_LINE_ENTRY_ID, SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, SKIRT_PENCIL_ENTRY_ID, SKIRT_PENCIL_HEM_TAPER_OPTION_ID, SKIRT_GATHERED_ENTRY_ID, SKIRT_GATHER_RATIO_OPTION_ID, SKIRT_CASING_DEPTH_OPTION_ID, SKIRT_BOX_PLEAT_ENTRY_ID, SKIRT_BOX_PLEAT_COUNT_OPTION_ID, SKIRT_BOX_PLEAT_SPACING_OPTION_ID, SKIRT_TIERED_ENTRY_ID, SKIRT_TIER_COUNT_OPTION_ID, SKIRT_TIER_GATHER_RATIO_OPTION_ID, SKIRT_WRAP_ENTRY_ID, SKIRT_WRAP_OVERLAP_OPTION_ID, SKIRT_WRAP_FACING_WIDTH_OPTION_ID, SKIRT_CIRCLE_ENTRY_ID, SKIRT_BIAS_CUT_ENTRY_ID, SKIRT_BIAS_CUT_PROFILE_ROUTE_KEY, biasCutSkirtNotches } from "../drafting/skirt";
import { guidedCapturePresetForEntry } from "./guided-capture-preset";
import { Appearance, APPEARANCE_TEXTURES, DEFAULT_APPEARANCE, applyAppearanceToSvg, hexToHsl, hslToHex, normalizeHex } from "./appearance";
import { draftMeasurements } from "./draft-measurements";
import { layoutPatternHandles } from "./pattern-handle-layout";
import { emptyHistory, recordHistory, redoHistory, undoHistory, HistoryState } from "./history";
import { EMPTY_TRANSFORM, effectiveSize, placementError, placementErrorText, type ArtworkPlacement } from "../surface/placement";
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
import { artworkInPiece, pieceFrames, resolvePieceFrame, type PieceFrame } from "../surface/piece-frames";
import { checkMark, type PrintArea } from "../surface/print-area";
import { artworkReadout, moveArtwork, resizeArtwork, resizeArtworkBy, type ArtworkGesture } from "../surface/artwork-drag";
import { inkIsSmaller, inkRectangle, type InkShare } from "../surface/ink-box";
import { sheetImages } from "../surface/sheet-images";
import { clearOffset } from "../surface/default-position";
import { patternMeasurementDefinition, type PatternMeasurementField } from "./pattern-measurements";
import { getFieldArtifactDependency, type FieldArtifactDependency } from "./artifact-dependencies";
import { inspectArtworkFile, type InspectedArtworkFile } from "../surface/artwork-file";
import { measureArtwork, readArtworkAnalysis, readPixels, type MeasuredArtwork, type ReadPixels } from "../surface/visible-mark";
import { exportPlacementPdf, placementNotReadyPdf } from "../export/placement-pdf";
import { PAGE_A4 } from "../export/pdf";
import { techPackReading, techPackReadingForGradePlan } from "../export/techpack";
import { exportReaderMarkup } from "./export-reader";
import { LogoController } from "./logo-controller";
import { frontRecordKind } from "../surface/tee-logo";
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
  tutorialStepForJourneyStep, loadJourneyWithStatus, saveJourney,
} from "./journey";
import { CommittedCustomStyleReloadError, ProjectWorkflow, type TechPackShareFreezeInput } from "./project-workflow";
import {
  createProductionPackOutputs,
  validatedExportInputs,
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
  PRODUCTION_PACK_NOT_GENERATED,
  productionPackPresetLabel,
  renderProductionPackFooter,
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
import { getFieldDefinitions, type FieldDefinition } from "./field-provenance";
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
import { evaluateGradePlanRun, type GradePlanBlockAdjustment, type GradePlanRunEvaluation, type GradePlanRunSize } from "./grade-plan-run";
import { gradePlanRunMarkup } from "./grade-plan-run-panel";
import {
  GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION,
  VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION,
  jcsSha256Hex,
} from "./style-revisions";
import { createBrowserTechnicalFlatTextMeasurer, type TechnicalFlatMeasureText } from "../render/technical-flat-svg";
import type { TechnicalFlatViewKind } from "../render/technical-flat";
import { technicalFlatPanelMarkup } from "./technical-flat-panel";

// Upstream's tiled writer is the default. The home-print writer is opt-in only: older
// routes upstream already prints completely without a literal pin, and (alternative B)
// the routes upstream prints with blank pages.
const HOME_PRINT_STARTER_IDS: ReadonlySet<string> = new Set([
  "tee-classic-digital-v1", "tee-relaxed-digital-v1", "tee-boxy-crop-digital-v1", "tee-cropped-digital-v1",
  "tee-longline-digital-v1", "tee-vneck-digital-v1", "tee-scoop-digital-v1", "tee-raglan-digital-v1",
  "fitted-tee-digital-v1", "fitted-waist-dart-tee-digital-v1", "fitted-princess-tee-digital-v1",
  "fitted-vneck-tee-digital-v1", "fitted-scoop-tee-digital-v1", "fitted-cap-sleeve-tee-digital-v1",
  "fitted-three-quarter-sleeve-tee-digital-v1", "fitted-cropped-tee-digital-v1",
  "tank-classic-scoop-digital-v1", "tank-high-neck-digital-v1", "tank-racerback-digital-v1",
  "tank-square-neck-digital-v1", "tank-v-neck-digital-v1", "tank-cropped-digital-v1",
  "tank-longline-digital-v1", "tank-shelf-lined-digital-v1",
  "tee-classic-custom-v1",
]);
const HOME_PRINT_CARD_RECIPES: ReadonlySet<string> = new Set(["woven-shirt", "jeans", "shorts", "jogger", "hoodie",
  "tee", "fitted", "tank", "polo", "skirt", "crewneck"]);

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
  /** Artwork placements; held by reference (the book is replaced, never mutated) so Undo restores the same object. */
  readonly surfaceBook: SurfaceBook;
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
      detail: "",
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

const SKIRT_HEM_NOTE = "The hem sits at or above the fullest part of the hip. Lengthen the skirt or reduce the hip depth.";
const STYLE_CONFIRM_NOTE = "Return to Style and choose Confirm style and continue.";
const JEANS_PAUSE_NOTE = "This view cannot be drawn until the flagged jeans values are fixed.";
/** How long a press that never produces a click may hold the highlight cue still. */
const PRESS_BACKSTOP_MS = 1000;
const EDITS_PAUSE_CHECKS_NOTE = "Your saved pattern edits need review before checks can run.";
/** What a thrown storage or file error says on screen: the screen sentence when one is
 * written for it, otherwise the error's own message. */
const shownError = (error: unknown, fallback: string): string =>
  projectErrorText(error) ?? (error instanceof Error ? error.message : fallback);

/** The CAD package refuses with the names of its own checks; the person gets the next step. */
const cadFailureText = (error: unknown): string => {
  const message = error instanceof Error ? error.message : "";
  return /option|identity|metadata|does not match|block does not match/.test(message)
    ? "This pattern cannot be packaged for CAD as it stands. Review Measure and Style, then export again."
    : message || "Try again.";
};

const BAND_GEOMETRY_NOTE = "This neckline cannot make a band with these settings. Change the band settings or the neckline.";
const PACK_SAVE_FIRST_NOTE = "Save your style first.";
const CAD_STANDARD_SIZES_NOTE = "CAD exchange works with standard sizes only, not a custom size.";
class ArtworkProblem extends Error {}
const artworkProblem = (what: "is missing" | "could not be read", name: string): ArtworkProblem =>
  new ArtworkProblem(`An artwork file ${what}: ${name}. Add it again, then retry.`);

export function stageBlockerFromNote(note: Note | undefined): StageBlocker {
  if (!note) return { message: "Something on this garment needs a change before you can continue.", step: "refine" };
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
  /** The page's theme controller; omitted means this mount creates and disposes its own. */
  readonly themeController?: ThemeController;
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
  /** Local-only override for the canvas-first tour; false keeps the earlier tour cards. */
  readonly uiqCanvasTourEnabled?: boolean;
  /** Local-only override for deterministic UIQ-08 inspection-toolbar fallback verification. */
  readonly uiqInspectionToolbarEnabled?: boolean;
  /** Injectable only to verify local asset behavior without a real browser DB. */
  readonly artworkAssetStore?: ArtworkAssetStore;
  readonly inspectArtworkFile?: (file: File) => Promise<InspectedArtworkFile>;
  /** Visible-mark measurement and rasterisation for Tee logos (browser canvas). */
  readonly measureArtwork?: (blob: Blob, mimeType: string) => Promise<MeasuredArtwork>;
  readonly readArtworkPixels?: ReadPixels;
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
    return { message: "Choose “Guide my measurements” for this garment before continuing.", step: "measure" };
  }
  const firstUnresolved = measurementCaptureReadiness(session).unresolvedFieldIds[0];
  if (firstUnresolved) {
    return {
      message: `Add a reading for ${captureFieldLabel(recipeId, firstUnresolved, starterEntryId)}, or use the starting value.`,
      field: firstUnresolved,
      step: "measure",
    };
  }
  if (recipeId === "woven-shirt") {
    // Readiness above guarantees each recipe field has one valid selection.
    const values = selectedCaptureValues(session)!;
    const length = values.length;
    if (wovenHipBelowHem(length, values.armholeDepth, values.hipDepth,
      starterEntryId === WOVEN_SHIRT_CROPPED_BOXY_ENTRY_ID)) {
      return {
        message: "The hip line falls below the hem. Lengthen the shirt, or reduce the underarm drop or hip depth.",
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
    throw new Error("Review your pattern edits first.");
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
    return createUnavailableArtworkStore("Artwork storage is unavailable. Restart the app.");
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
  const canvasTourEnabled = evaluateFeatureFlag(
    "uiq_canvas_tour", new Date(), options.uiqCanvasTourEnabled,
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
  const activeGuidanceFields = () => guidanceMeasurementFields(recipe, measurements, activeMeasurementFields());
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
  let pendingArtworkMessage = "Image optional.";
  const artworkAssetStore = options.artworkAssetStore ?? defaultArtworkAssetStore();
  const artworkInspector = options.inspectArtworkFile ?? inspectArtworkFile;
  let appearanceOpen = false;
  const themeController = options.themeController ?? createThemeController();
  if (!options.themeController) registerMountCleanup(() => themeController.dispose());
  let screenTheme = themeController.state().theme;
  root.innerHTML = appShellMarkup(measurements, fabric, recipe.sizes, activeMeasurementFields(),
    initialWorkspace.stretchFabric, recipe.name, appearance, activeFieldObservations(), uiqMaterialEnabled,
    uiqOperationalClarityEnabled, initialTeeNeckbandOptions, starterOrigin?.entryId ?? null, teeConstruction,
    starterFieldLabelOverrides(starterOrigin?.entryId), screenTheme);
  registerMountCleanup(mountThemeSettings(root, themeController));
  const syncGarmentCards = (): void => {
    GARMENTS.forEach((garment) => {
      const button = root.querySelector<HTMLButtonElement>(`#garment-${garment.name}`);
      if (!button) return;
      const selected = garment.name === recipe.name;
      button.style.background = selected ? UI_INLINE.activeTint : UI_INLINE.background;
      button.style.color = UI_INLINE.line;
      button.setAttribute("aria-pressed", String(selected));
    });
  };
  /** Set once Export exists: a saved record's name shows as soon as Design is back. */
  let refreshPackRecord: () => void;
  const studioNavigation = mountStudioNavigation(root, {
    onCatalog: () => { setStep("start"); showGarmentSurface("chooser"); },
    onDesign: () => { applyInspectionPresentation(); renderSpatialGuidance(); refreshPackRecord(); },
    onLeaveProjects: () => projectManager?.forgetOutcome(),
    onProjects: () => {
      if (canvasDrag) draw();
      projectManager?.syncDesignSaveState();
    },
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
  const teeNeckbandDescription = root.querySelector<HTMLElement>("#export-tee-neckband-description")!;
  const a0Description = root.querySelector<HTMLElement>("#export-a0-description")!;
  let technicalFlatTextMeasurer: TechnicalFlatMeasureText | null = null;
  const guidanceHost = root.querySelector<HTMLDivElement>("#guidance-host")!;
  const styleHost = root.querySelector<HTMLDivElement>("#style-host")!;
  // The Tee's fit direction sits above fabric and colour; artwork stays in styleHost below them.
  const styleFitHost = root.querySelector<HTMLDivElement>("#style-fit-host")!;
  /** Whether the person opened or closed the artwork section; unset, it is open
   * until there is a logo, so "Add logo" is on screen on arrival. */
  let artworkSectionChoice: boolean | null = null;
  let artworkSectionShown = false;
  /** The person chose the pattern drawing over the garment with its logo, until the step changes. */
  let logoPreviewDismissed = false;
  const teeAllowances = (): AllowanceSpec => garmentForConstruction("tee", teeConstruction).allowances;
  const teeBlockAt = (step: number): Block | null => {
    try {
      if (recipe.name === "tee") return semanticSizeReady(step) ? semanticSizeBlock(step) : null;
      const tee = garmentForConstruction("tee", teeConstruction);
      return tee.draft(measurements, garmentOptions.tee ?? {});
    } catch {
      return null;
    }
  };
  const logo = new LogoController({
    root,
    assetStore: artworkAssetStore,
    inspect: options.inspectArtworkFile ?? ((file) => inspectArtworkFile(file, { keepOriginal: true })),
    measure: options.measureArtwork ?? measureArtwork,
    readPixels: options.readArtworkPixels ?? readPixels,
    isTee: () => recipe.name === "tee",
    key: () => surfaceKeyNow(),
    projectStyleId: () => projectWorkflow?.snapshot.activeStyle.id ?? null,
    styleName: () => targetStyle,
    book: () => surfaceBook,
    setBook: (book) => { surfaceBook = book; },
    body: (styleName) => {
      // The saved choices themselves: switching style or garment is not a change to the Tee.
      const tee = garmentOptions.tee ?? {};
      return {
        chest: measurements.chest, ease: measurements.ease, shoulderWidth: measurements.shoulderWidth,
        length: measurements.length, armholeDepth: measurements.armholeDepth,
        options: Object.fromEntries(Object.entries(tee).filter(([id]) => id !== "chestEase" || styleName === "Classic tee")),
        raglan: teeConstruction === "raglan",
      };
    },
    bodyValid: () => [measurements.chest, measurements.ease, measurements.shoulderWidth, measurements.length,
      measurements.armholeDepth].every(Number.isFinite) && (recipe.name !== "tee" || inputErrors().size === 0),
    sampleFront: () => teeBlockAt(0)?.roles.front ?? null,
    outputFront: () => {
      const planSize = customOneSizeStyle() ? selectedGradePlanSize() : null;
      const step = selectedOutputStep();
      return { label: exportSizeLabel(), front: (planSize?.block ?? teeBlockAt(step))?.roles.front ?? null };
    },
    sizeFronts: () => customOneSizeStyle()
      ? (currentGradePlanRun().sizes ?? []).map((size) => ({ label: size.label, front: size.block?.roles.front ?? null }))
      : recipe.sizes.map((size) => ({ label: size.label, front: teeBlockAt(size.step)?.roles.front ?? null })),
    liveFrame: () => {
      const block = teeBlockAt(0);
      if (!block) return null;
      const frame = pieceFrames(block, teeAllowances()).frames.get("front")!;
      return teeLiveFrame(frame, block.roles.front!);
    },
    catalogAsset: (assetId) => {
      const record = ARTWORK_CATALOG.find((item) => item.assetId === assetId);
      return record ? { url: record.image.localImageUrl, name: record.title, mimeType: record.image.mimeType } : null;
    },
    commit: (gesture) => {
      historyGesture = gesture;
      markOutputDirty(false, true);
      draw();
    },
    endGesture: () => closeHistoryGesture(),
    redraw: () => { if (isCurrentMount()) draw(); },
    promptOnGarment: () => journey.step === "fit",
    revealControls: () => {
      artworkSectionChoice = true;
      logo.element.open = true;
      // Only where one pane hides the other.
      if (logo.element.getClientRects().length === 0) narrowWorkspace?.showControls();
    },
    revealDrawing: () => {
      // A person who has just placed a logo is working in that section.
      artworkSectionChoice = true;
      logoPreviewDismissed = stylePatternChosen = false;
      if (view !== "pattern") setView("pattern");
      else draw();
      // Only where one pane hides the other.
      if (canvasHost.getClientRects().length > 0) return;
      narrowWorkspace?.showPattern();
      draftingCamera = null;
      draw();
    },
  });
  registerMountCleanup(() => logo.dispose());
  const logoArtworkText = (placement: ArtworkPlacement): string | null => logo.artworkText(placement);
  const placementPdf = async (): Promise<string> => {
    const planSize = customOneSizeStyle() ? selectedGradePlanSize() : null;
    const sized = planSize?.measurements ?? gradeMeasurements(measurements, recipe.grade, selectedOutputStep());
    return exportPlacementPdf(await logo.reference(`${garmentScreenName()} front`,
      `chest ${sized.chest}, ease ${sized.ease}, length ${sized.length}, shoulder ${sized.shoulderWidth} cm`));
  };
  /** A freeze is not held back by artwork: it records why no placement was drawn. */
  const frozenPlacementPdf = async (): Promise<string> => {
    await logo.imagesReady();
    const problem = logo.referenceProblem();
    return problem === null ? placementPdf() : placementNotReadyPdf(`${garmentScreenName()} front`, problem);
  };
  /** With a logo, the Tee's artwork file is the placement PDF, beside the original image. */
  /** Every garment but the Tee reads its Tech Pack on the Export screen, from what the file will print. */
  /** Which design the file is made from: the style, the latest saved version, the kept copies, and whether the screen has moved on. */
  const exportReaderFacts = (): string[] => {
    const when = (iso: string): string => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    const unsaved = persistentOutputRevision !== savedPersistentOutputRevision;
    const facts: string[] = [];
    if (projectWorkflow) {
      const snapshot = projectWorkflow.snapshot;
      const style = snapshot.activeStyle;
      facts.push(`Style: ${style.name}.`);
      const head = style.revisionHeadId === null ? undefined : snapshot.styleRevisions.find((revision) => revision.revisionId === style.revisionHeadId);
      facts.push(head ? `Latest saved version: Version ${head.revisionNumber}, ${when(head.createdAt)}.` : "No saved version of this style yet.");
      const kept = snapshot.exportManifests.filter((manifest) => manifest.styleId === style.id);
      if (kept.length > 0) {
        const latest = kept.reduce((a, b) => (a.capturedAt >= b.capturedAt ? a : b));
        facts.push(`Kept copies of the files: ${kept.length}, the latest ${when(latest.capturedAt)}.`);
      }
    } else {
      facts.push(`Style: ${targetStyle}.`);
    }
    facts.push(unsaved ? "The files are made from the design on screen, which has changes that are not saved yet." : "The files are made from the design on screen, which is saved.");
    return facts;
  };
  const syncExportReader = (): void => {
    const details = root.querySelector<HTMLDetailsElement>("#export-reader");
    if (!details) return;
    const show = recipe.name !== "tee" && journey.step === "output";
    details.hidden = !show;
    if (!show) return;
    const body = details.querySelector<HTMLElement>("#export-reader-body")!;
    let markup: string;
    try {
      const techPackRecipe = recipeForTechPackOutputs();
      const own = customOneSizeStyle() ? currentGradePlanRun().sizes : null;
      if (own && !(gradePlanApproved() && gradePlanOutputBaseIsSaved() && currentGradePlanRun().wholeRunReady)) {
        const note = !gradePlanOutputBaseIsSaved() && gradePlanState?.plan ? SIZE_PLAN_SAVE_NOTE
          : !gradePlanApproved() ? "Approve a size plan to read the all-sizes Tech Pack."
            : currentGradePlanRun().issues[0] ?? "Check each size before reading the all-sizes Tech Pack.";
        body.dataset.markup = "";
        if (!body.querySelector("[data-reader-size-plan]")) {
          body.innerHTML = '<p data-reader-size-plan-status></p><button type="button" data-reader-size-plan>Open size plan</button>';
          body.querySelector("[data-reader-size-plan]")!.addEventListener("click", openGradePlan);
        }
        body.querySelector("[data-reader-size-plan-status]")!.textContent = note;
        return;
      }
      // A style with its own size plan reads the declared sizes, exactly as its file prints them.
      const reading = own
        ? techPackReadingForGradePlan(techPackRecipe, own.map((size) => ({ label: size.label, options: size.options!, block: size.block! })),
          stretchFabric, gradePlanState!.plan!.baseSizeLabel!, pomExceptionRows(own))
        : techPackReading(techPackRecipe, measurements, stretchFabric, recipeOptions());
      const placements = surfacePlacementsNow();
      const base = recipe.sizes.find((size) => size.step === 0)!;
      const customBase = own?.find((size) => gradePlanLabelKey(size.label) === gradePlanLabelKey(gradePlanState!.plan!.baseSizeLabel!));
      // Each picture's visible ink is measured once from its file; the reader judges what prints, as the file does.
      for (const placement of placements) if (typeof placement.assetId === "string") wantInk(placement.assetId);
      const artwork = placements.length === 0 ? null : placementReference({
        garment: garmentScreenName(), sizeLabel: customBase?.label ?? base.label,
        block: customBase ? customBase.block : semanticSizeReady(base.step) ? semanticSizeBlock(base.step) : null,
        allowances: customBase?.options ? allowancesForOptions(customBase.options) : currentAllowances(),
        placements, pictures: new Map(), ink: inkOf,
      });
      markup = exportReaderMarkup({
        garment: garmentScreenName(), sizes: reading.sizes, rows: reading.rows,
        ...(reading.outputTechPack.measurementSpecNote === undefined ? {} : { measurementNote: reading.outputTechPack.measurementSpecNote }),
        showTolerance: reading.outputTechPack.measurementSpecToleranceColumn !== false,
        bom: reading.outputTechPack.bom, construction: reading.outputTechPack.construction,
        ...(reading.outputTechPack.constructionNotice === undefined ? {} : { constructionNotice: reading.outputTechPack.constructionNotice }),
        artwork, ...(own ? { ownSizes: own.map((size) => size.label) } : {}), facts: exportReaderFacts(),
      });
    } catch {
      markup = `<p>The tech pack cannot be read until the pattern passes Check. Fix the values that fail, then come back.</p>`;
    }
    if (body.dataset.markup !== markup) {
      body.dataset.markup = markup;
      body.innerHTML = markup;
    }
  };
  const syncLogoExports = (): void => {
    const sheet = root.querySelector<HTMLButtonElement>("#export-surface-sheet")!;
    const placed = logo.hasImageLogo();
    const label = placed ? "Placement PDF" : "Print sheet";
    if (sheet.textContent !== label) sheet.textContent = label;
    const description = root.querySelector<HTMLElement>("#export-surface-sheet-description")!;
    const words = placed ? "Where the logo goes, with a true-size page" : "Artwork at true size";
    if (description.textContent !== words) description.textContent = words;
    if (placed) sheet.title = sheet.disabled ? sheet.title : words;
    // Every other garment: where each picture goes on its piece, as a file a maker can print.
    const pictured = recipe.name !== "tee" && surfacePlacementsNow().some((p) => typeof p.assetId === "string");
    let pieces = root.querySelector<HTMLButtonElement>("#surface-placement-pdf");
    if (!pictured) pieces?.remove();
    else {
      if (!pieces) {
        pieces = document.createElement("button");
        pieces.type = "button";
        pieces.id = "surface-placement-pdf";
        pieces.className = "export-format-button";
        pieces.textContent = "Placement PDF";
        pieces.title = "Each picture at true size on its pattern piece, with the numbers to place it";
        sheet.closest(".export-format")!.append(pieces);
      }
      pieces.disabled = sheet.disabled;
    }
    let original = root.querySelector<HTMLButtonElement>("#logo-original-download");
    if (!placed || logo.original() === null) {
      original?.remove();
      return;
    }
    if (original) return;
    original = document.createElement("button");
    original.type = "button";
    original.id = "logo-original-download";
    original.className = "export-format-button";
    original.textContent = "Original image";
    sheet.closest(".export-format")!.append(original);
  };
  logo.element.addEventListener("toggle", () => {
    if (logo.element.open !== artworkSectionShown) artworkSectionChoice = artworkSectionShown = logo.element.open;
  });
  /** On Measure and Style the one reason sits with the drawing. Check lists it
   * as advice and Export says it beside its own button. */
  const syncLogoProblem = (): void => logo.syncProblem(canvasHost, teeEditStep() && inputErrors().size === 0);
  /** On Measure and Style a Tee with a logo shows the garment that carries it. */
  const showLogoOnGarment = (): void => {
    if (previewActive || logoPreviewDismissed || view !== "pattern" || !teeEditStep()
      || !(logo.hasLogo() || journey.step === "fit")) return;
    previewActive = true;
  };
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
  /** The project's first-run starter: its built-in values, with no save yet. A style the person
   * made in Projects, or one migrated from older storage, is already kept on this device. */
  const styleNeverSaved = (loaded: LoadedProject): boolean => {
    const { project, activeStyle, styleRevisions, fieldObservations } = loaded;
    return project.importedFrom === null && activeStyle.id === project.styleIds[0]
      && styleRevisions.find((item) => item.revisionId === activeStyle.revisionHeadId)?.revisionNumber === 1
      && fieldObservations.some((record) => record.styleId === activeStyle.id
        && record.observations.some((item) => item.provenance === "PRESET"))
      && loadFromStorage() === null;
  };
  /** False until this style has really been saved, here or in an earlier session. */
  let styleSavedOnce = projectWorkflow !== undefined && !styleNeverSaved(projectWorkflow.snapshot);
  const savedWording = (): string => styleSavedOnce ? "Saved in this style" : "Unsaved changes";
  const savedState = (): string => styleSavedOnce ? "saved" : "unsaved";
  projectManagerHost.hidden = !projectWorkflow;
  projectPersistenceState.hidden = !projectWorkflow;
  if (projectWorkflow) {
    projectPersistenceState.textContent = savedWording();
    projectPersistenceState.dataset.state = savedState();
  }
  // On the Tee's Measure and Style steps the header says only whether the style is
  // saved, or what failed. Background writes carry on without narrating themselves.
  const quietSaveStatus = (): boolean => teeSurfaceStep() && window.innerWidth > 760;
  /** The background failure now shown, if one is; only the same write withdraws it. */
  let backgroundFailure: { readonly source: "recovery" | "history"; readonly message: string } | null = null;
  const ownFailureShown = (source: "recovery" | "history"): boolean => saveFailureShown()
    && backgroundFailure?.source === source && projectPersistenceState.textContent === backgroundFailure.message;
  const saveFailureShown = (): boolean => projectPersistenceState.dataset.state === "failed"
    || projectPersistenceState.dataset.state === "stale";
  /** Writes only a change: rewriting a live region would announce it again. */
  const setSaveStatus = (message: string, state: string): void => {
    if (projectPersistenceState.textContent !== message) projectPersistenceState.textContent = message;
    if (projectPersistenceState.dataset.state !== state) projectPersistenceState.dataset.state = state;
  };
  /** The one decision for every Save, background-write and flush failure: an existing sentence and
   * whether it is stale (another window changed the project) or failed. Named once, in the header. */
  type ProjectFailure = { readonly message: string; readonly state: "failed" | "stale" };
  const projectFailure = (error: unknown, failed: string, stale?: string): ProjectFailure => {
    const code = (error as { code?: unknown } | null)?.code;
    return code === "conflict" && stale !== undefined
      ? { message: stale, state: "stale" }
      : { message: failed, state: "failed" };
  };
  const showProjectFailure = (failure: ProjectFailure): void => setSaveStatus(failure.message, failure.state);
  const showBackgroundFailure = (source: "recovery" | "history", failure: ProjectFailure): void => {
    // On the quiet steps two failing writes must not take turns in one live region.
    if (quietSaveStatus() && saveFailureShown() && failure.state !== "stale" && !ownFailureShown(source)) return;
    backgroundFailure = { source, message: failure.message };
    showProjectFailure(failure);
  };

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
    if (!loaded) return { ok: false, message: PACK_SAVE_FIRST_NOTE };
    const style = loaded.activeStyle;
    if (!style.revisionHeadId) {
      return { ok: false, message: PACK_SAVE_FIRST_NOTE };
    }
    const revision = loaded.styleRevisions.find((item) => item.revisionId === style.revisionHeadId);
    if (!revision || revision.payload.payloadVersion !== 2) {
      return { ok: false, message: PACK_SAVE_FIRST_NOTE };
    }
    const record = style.techPack;
    if (revision.styleId !== style.id || revision.revisionId !== style.revisionHeadId
      || revision.revisionNumber !== record.revisionNumber || record.styleId !== style.id
      || record.recipeId !== style.recipeId || record.revisionId !== revision.revisionId) {
      return { ok: false, message: "The saved version could not be matched. Reload the project, then try again." };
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
  const productionPackNotGenerated = PRODUCTION_PACK_NOT_GENERATED;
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
  /** Set while the Tee's Tech Pack reader holds the production pack: the saved version number. */
  let packFooterVersion: number | null = null;
  let afterProductionPackRender = (): void => undefined;
  let invalidateInlinePack: (conflict?: boolean) => void;
  let recheckInlinePack: () => void;
  let leaveInlinePack: () => void;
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
    const panelInput = {
      preset: productionPackPreset,
      selectedSections: productionPackSections,
      controlsDisabled: !projectWorkflow || !context.ok || productionPackBlockedByFreshness
        || productionPackState.kind === "generating",
      canGenerate: Boolean(projectWorkflow && context.ok && !productionPackBlockedByFreshness && !productionPackCaptureMessage),
      state: productionPackCaptureMessage
        ? { kind: "unavailable" as const, message: productionPackCaptureMessage } : productionPackState,
    };
    // The Tee's reader footer names the saved version each file comes from (DZ-18).
    productionPackHost.innerHTML = packFooterVersion === null
      ? renderProductionPackPanel(panelInput) : renderProductionPackFooter(panelInput, packFooterVersion);
    afterProductionPackRender();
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
    invalidateInlinePack(false);
    productionPackRequest++;
    productionPackBlockedByFreshness = false;
    if (productionPackImportState.kind === "preview" || productionPackImportState.kind === "reading") {
      productionPackImportRequest++;
      productionPackImportBindingKey = null;
      productionPackImportState = {
        kind: "invalidated",
        message: "The saved version changed. Choose the file again.",
      };
      renderProductionPackImport();
    }
    const context = productionPackContext(projectWorkflow?.snapshot);
    productionPackState = context.ok
      ? { kind: "stale", message: "The saved version changed. Make a new preview." }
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
        if (!stored) throw artworkProblem("is missing", sourceLabel);
        name = stored.name;
        mediaType = stored.mimeType;
        bytes = new Uint8Array(await stored.blob.arrayBuffer());
      } else {
        const bundled = ARTWORK_CATALOG.find((item) => item.assetId === reference.assetId);
        if (!bundled) throw artworkProblem("is missing", sourceLabel);
        const localUrl = new URL(bundled.image.localImageUrl, window.location.href);
        if (localUrl.origin !== window.location.origin || localUrl.protocol !== window.location.protocol
          || !["http:", "https:", "file:"].includes(localUrl.protocol)) {
          throw artworkProblem("could not be read", bundled.title);
        }
        const response = await fetch(localUrl.href, { credentials: "same-origin" });
        if (!response.ok) throw artworkProblem("could not be read", bundled.title);
        const responseUrl = new URL(response.url || localUrl.href, window.location.href);
        if (responseUrl.origin !== window.location.origin || responseUrl.protocol !== window.location.protocol) {
          throw artworkProblem("could not be read", bundled.title);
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
        message: "Choose a saved version of this style for this sample.",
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
      productionPackImportState = { kind: "error", message: "This file is too large (over 256 MB)." };
      renderProductionPackImport();
      return;
    }
    if (!projectWorkflow) {
      productionPackImportState = { kind: "error", message: "Open a saved style first." };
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
        message: shownError(error, "The package could not be checked against local revision history."),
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
        ? { kind: "stale", message: "Saved as a new version. Make a new preview." }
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
        message: "We could not confirm the save. Reload and check the version before trying again.",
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
          ? "The saved version changed in another window. Reload the project, then make a new preview."
          : fresh.message);
        return;
      }
      const artwork = await productionPackArtwork(fresh.value, productionPackSections);
      if (request !== productionPackRequest || !isCurrentMount()) return;
      const outputs = await createProductionPackOutputs({
        record: fresh.value.record,
        revision: fresh.value.revision,
        currentHeadRevisionId: fresh.value.revision.revisionId,
        preset: productionPackPreset,
        selectedSections: productionPackSections,
        ...artwork,
      });
      const after = await readFreshProductionPackContext();
      if (request !== productionPackRequest || !isCurrentMount()) return;
      if (!after.ok || !productionPackOutputMatchesCurrentRevision(outputs, after.value.binding)
        || productionPackBindingKey(expected.value.binding) !== productionPackBindingKey(after.value.binding)) {
        markProductionPackStale("The saved version changed. Reload the project, then make a new preview.");
        return;
      }
      productionPackBlockedByFreshness = false;
      productionPackState = { kind: "ready", outputs };
    } catch (error) {
      if (request !== productionPackRequest || !isCurrentMount()) return;
      productionPackState = {
        kind: "unavailable",
        message: error instanceof ArtworkProblem ? error.message
          : "The preview could not be made. Check the saved version and artwork, then retry.",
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
        markProductionPackStale("The saved version changed. Reload the project, then make a new preview.");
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
      if (journey.step === "output") showExportResult(`pack-${kind}`, `Download started: ${filename}`);
    } catch (error) {
      productionPackState = {
        kind: "unavailable",
        message: "The download did not start. Make a new preview and try again.",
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
    // A read of the saved record for the old sections must not open for the new ones.
    invalidateInlinePack(false);
    productionPackRequest++;
    productionPackBlockedByFreshness = false;
    const context = productionPackContext(projectWorkflow?.snapshot);
    productionPackState = context.ok
      ? { kind: "stale", message: "Make a new preview to show your new sections." }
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
        markProductionPackStale("The saved version changed. Reload the project, then make a new preview.");
      }
    } catch {
      if (request === productionPackRequest && isCurrentMount()) {
        markProductionPackStale("The saved version could not be checked. Reopen the project before downloading this preview.");
      }
    }
  };
  const productionPackOnFocus = (): void => { recheckInlinePack(); void recheckReadyProductionPack(); void notesWorkspace?.refresh(); };
  const productionPackOnVisibility = (): void => {
    if (document.visibilityState === "visible") { recheckInlinePack(); void recheckReadyProductionPack(); }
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
  // It stays unsaved while it is the project's first style, made from built-in
  // values, with no design revision after the first and no single-style save.
  // Record write counters are not evidence: a rename moves them too.
  const untouchedStarter = projectWorkflow !== undefined && styleNeverSaved(projectWorkflow.snapshot);
  const journeyLoad = loadJourneyWithStatus(Boolean(saved) && !untouchedStarter);
  let tutorialStorageUnavailable = !journeyLoad.storageAvailable;
  let journey = journeyLoad.state;
  // The spotlight tour replaces the tour cards, so a stored card position is set aside.
  if (canvasTourEnabled && (journey.tutorial.status === "unseen" || journey.tutorial.status === "in_progress")) {
    journey = { ...journey, tutorial: { status: "suppressed", step: tutorialStepForJourneyStep(journey.step) } };
  }
  // Presentation only: which Garment-stage surface is open and what is selected.
  // A design the person saved or made reopens as chosen.
  let chooserOpen = journey.step === "start" && journey.hasAdvancedFromGarment !== true
    && (!saved || untouchedStarter);
  // Until a first choice, no card claims to be the selected one.
  let garmentChosen = !chooserOpen;
  let templatesOpen = false;
  let previewEntry: ReturnType<typeof starterEntryById> | null = null;
  let selectedPieceName: string | null = null;
  let drawnBlock: Block | null = null;
  let patternKeyOpen = false;
  /** The one Length message: a typed length that was not applied, and why. */
  let hemRefusal: { readonly message: string; readonly length: number; readonly typed: string } | null = null;
  /** The one polite announcer for every message slot. Slots are not live regions;
   * each new message is said here once, and again only after it has cleared. */
  /** True when the element is shown and wholly inside the window and every scrolling or
   * clipping box around it, so a person can read it without scrolling. Without a layout
   * engine (no checkVisibility) only the hidden attribute can be judged. */
  const onScreen = (element: Element | null): boolean => {
    if (!element) return false;
    if (typeof (element as HTMLElement).checkVisibility !== "function") return element.closest("[hidden]") === null;
    if (!(element as HTMLElement).checkVisibility()) return false;
    const box = element.getBoundingClientRect();
    let [left, top, right, bottom] = [0, 0, window.innerWidth, window.innerHeight];
    for (let around = element.parentElement; around; around = around.parentElement) {
      const style = getComputedStyle(around);
      if (/(auto|scroll|hidden|clip)/.test(style.overflowX + style.overflowY)) {
        const clip = around.getBoundingClientRect();
        left = Math.max(left, clip.left + around.clientLeft);
        top = Math.max(top, clip.top + around.clientTop);
        right = Math.min(right, clip.left + around.clientLeft + around.clientWidth);
        bottom = Math.min(bottom, clip.top + around.clientTop + around.clientHeight);
      }
      if (style.position === "fixed") break;
    }
    return box.left >= left - 1 && box.top >= top - 1 && box.right <= right + 1 && box.bottom <= bottom + 1;
  };
  /** A Tee field's slot (its row with the help line) is readable where it stands. */
  const fieldSlotOnScreen = (field: string): boolean => {
    const input = root.querySelector<HTMLElement>(
      `#controls-panel input[data-field="${field}"], #controls-panel input[data-option="${field}"]`);
    return onScreen(input?.closest(".tee-field") ?? input);
  };
  /** The field whose slot hides the band's blocker while that slot can be read. */
  let blockerSlotField: string | null = null;
  /** The Tee field being typed in: every slot waits for its commit (blur, Enter, a step). */
  let typingKey: string | null = null;
  /** Measurement fields whose typed text is not a usable number yet (blank, "-", "9." or outside the
   * declared range while the field has focus). Their text never reaches `measurements`, history or recovery. */
  const pendingTokens = new Map<string, string>();
  /** Fields whose blank or non-numeric entry was committed on blur: refused, with the last number kept. */
  const committedInvalid = new Set<string>();
  /** Recipes whose messages wait for a typed value to be committed (the Tee, and the garments with a proportion rule). */
  const TYPING_HELD_RECIPES: ReadonlySet<string> = new Set(["tee", "tank", "fitted", "woven-shirt"]);
  /** The field whose commit made a proportion rule true; the refusal stays on it while the rule holds. */
  let relationTrigger: string | null = null;
  const announcedSlots = new Map<string, string>();
  let announcer: HTMLElement | null = null;
  const announce = (slot: string, text: string): void => {
    if ((announcedSlots.get(slot) ?? "") === text) return;
    announcedSlots.set(slot, text);
    if (text === "") return;
    if (!announcer?.isConnected) {
      announcer = document.createElement("p");
      announcer.id = "message-announcer";
      announcer.className = "studio-visually-hidden";
      announcer.setAttribute("aria-live", "polite");
      root.append(announcer);
    }
    announcer.textContent = text;
    // Said once, then gone: the words stay only in their slot, never as a second copy to browse.
    const said = announcer;
    window.setTimeout(() => { if (said.textContent === text) said.textContent = ""; }, 3000);
  };
  let spotlightTour: SpotlightTour | null = null;
  registerMountCleanup(() => { spotlightTour?.close(); });
  // A real measurement edit on Measure, never navigation, earns that stage's mark.
  let measurementsReviewed = false;
  // True only for changes a person made; choosing a garment or template is not work to lose.
  let editedSinceSave = false;
  let savedBaseline: SavedDesign | null = null;
  /** M2-5: a refused Save's words, kept until the reason it names no longer holds (or the draft is discarded). */
  let saveFailure: { readonly message: string } | null = null;
  // Keystrokes in one entry of the Tee length share a single Undo step.
  let historyGesture: string | null = null;
  let openHistoryGesture: string | null = null;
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
  const routeKey = (styleId: string | null | undefined, garment: string): string => `${styleId ?? ""}:${garment}`;
  const savedGuidedRoutes = new Map<string, boolean>();
  const labelGuidedRoute = (button: HTMLButtonElement): void => {
    const styleId = projectWorkflow?.snapshot.activeStyle.id;
    const garment = recipe.name;
    const key = routeKey(styleId, garment);
    if (savedGuidedRoutes.get(key) || (measurementCapture && captureSessionMatchesRecipe(measurementCapture, garment)
      && measurementCapture.styleId === styleId
      && (captureDrafts.size > 0 || measurementCapture.fields.some((field) => field.readings.length > 0)))) {
      button.textContent = "Resume guided measurements";
      return;
    }
    if (!styleId || savedGuidedRoutes.has(key)) return;
    savedGuidedRoutes.set(key, false);
    // A label lookup never refreshes the compare-and-swap base of an open capture.
    void projectWorkflow!.repository.readMeasurementCapture(styleId, garment).then((record) => {
      savedGuidedRoutes.set(key, record !== null);
      if (!record || !isCurrentMount() || key !== routeKey(projectWorkflow?.snapshot.activeStyle.id, recipe.name)) return;
      const current = root.querySelector<HTMLButtonElement>("#journey-guided");
      if (current) current.textContent = "Resume guided measurements";
    }).catch(() => { /* The guided editor can still be opened or retried. */ });
  };
  // Waits that a change of style, garment, route or reading must not cut into. While one is
  // pending, actions are refused rather than queued; its operation releases it however it ends.
  type ActionHold = { readonly activity: string; readonly values: ReadonlyMap<EventTarget, string>; readonly recoveryMessage?: string };
  let actionHold: ActionHold | null = null;
  const holdActions = (activity: string, recoveryMessage?: string): (() => void) => {
    const hold: ActionHold = {
      activity, recoveryMessage,
      values: new Map([...root.querySelectorAll<HTMLInputElement>("input, select, textarea")]
        .map((control) => [control, control.value])),
    };
    actionHold = hold;
    return () => { if (actionHold === hold) actionHold = null; };
  };
  const refuseWhileHeld = (): boolean => {
    if (!actionHold) return false;
    flash(actionHold.recoveryMessage ?? `Please wait while ${actionHold.activity}. Nothing was changed.`, UI_INLINE.lineActive);
    return true;
  };
  const guardHeldAction = (event: Event): void => {
    if (!actionHold || (event.target instanceof Element && event.target.closest("#workspace-confirm[open]"))) return;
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
  /** Only the transition times out. Its storage write keeps its original owner and may still finish. */
  const waitForWorkspaceWrites = async (flush: () => Promise<void>): Promise<void> => {
    let timer = 0;
    const deadline = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error(
        "The save is still pending. This action stopped. Try again when it finishes, or reload to open the last saved version.",
      )), 15_000);
    });
    try {
      await Promise.race([flush(), deadline]);
    } finally {
      window.clearTimeout(timer);
    }
  };

  /** Applies a change only after pending writes finish, holding other actions meanwhile. */
  const afterPendingWrites = (
    flush: () => Promise<void>, apply: () => void, fail: (error: unknown) => void,
  ): void => {
    const unchanged = unchangedSince();
    // With nothing in flight the flush settles before another action can arrive.
    const release = writesPending() ? holdActions("pending changes are saved") : null;
    const writing = release ? waitForWorkspaceWrites(flush) : flush();
    void writing.then(() => {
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
      if (!quietSaveStatus()) {
        projectPersistenceState.textContent = "Saving guided measurements…";
        projectPersistenceState.dataset.state = "saving";
      }
      await workflow.saveMeasurementCapture(session, drafts);
      savedGuidedRoutes.set(routeKey(session.styleId, session.recipeId), true);
      recordSaveResult(null);
      if (measurementCapture?.id === session.id && quietSaveStatus()) showDesignSaveState();
      else if (measurementCapture?.id === session.id) {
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
  const setRouteAside = (keepGuided = true): void => {
    if (!measurementCapture) return;
    // A debounced entry belongs to the route being set aside: write it first.
    if (captureSaveTimer !== null) void saveCaptureNow().catch(() => undefined);
    heldRoutes.set(routeKey(measurementCapture.styleId, measurementCapture.recipeId), {
      session: measurementCapture, drafts: new Map(captureDrafts), saveError: captureSaveError,
      guided: keepGuided && measurementRoute === "guided",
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
  const followGarment = (previousRecipe: string): void => {
    if (previousRecipe !== recipe.name) {
      announcedSlots.clear();
      if (announcer) announcer.textContent = "";
    }
    const styleId = projectWorkflow?.snapshot.activeStyle.id;
    if (measurementCapture?.styleId === styleId && measurementCapture?.recipeId === recipe.name) return;
    setRouteAside();
    takeRoute(styleId, recipe.name);
    editorReturnNotice = false;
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
      captureAnnouncement = captureDrafts.size > 0 || measurementCapture!.fields.some((field) => field.readings.length > 0)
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
  /** The Tee edit that left the current entry refused, if one did. */
  let refusedGesture: string | null = null;
  // Review marks belong to the design state they were given to, so Undo and Redo restore them.
  // Pattern edits are outside that history; Style and Check apply only while they match.
  const reviewMarks = new WeakMap<DraftSnapshot, {
    readonly measurementsReviewed: boolean;
    readonly styleReviewed: boolean;
    readonly checkReviewed: boolean;
    readonly semanticEdits: typeof semanticEdits;
    readonly surfaceBook: SurfaceBook;
  }>();
  const rememberReviewMarks = (): void => {
    if (historyPresent) reviewMarks.set(historyPresent,
      { measurementsReviewed, styleReviewed, checkReviewed, semanticEdits, surfaceBook });
  };
  let recoveryTrackingEnabled = false;
  let pendingRecovery: Omit<RecoveryFile, "v"> | null = projectWorkflow?.snapshot.activeRecovery?.payload ?? null;
  if (!projectWorkflow) {
    const recoveryRead = readRecoveryFromStorage();
    if (recoveryRead.ok) pendingRecovery = recoveryRead;
  }
  let currentNotes: readonly Note[] = [];
  let currentBlockingNotes: ReadonlySet<Note> = new Set();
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
  /** The bare figure replaces the garment croquis in the Body view; a view choice, not saved with the project. */
  let bodyFigureOn = false;
  /** The garment's own pattern pieces over the Figure; it needs the Figure, so it turns that on. */
  let bodyGarmentOn = false;
  let selectedId: string | null = null; // handle highlighted in the editor
  let semanticSourceCache: SemanticSourceRuntime | null = null;
  /** The drafting inputs that produced semanticSourceCache, so an unchanged design is not drafted again on every draw. */
  let semanticSourceInputMemo: { readonly recipe: GarmentRecipe; readonly key: string; readonly runtime: SemanticSourceRuntime } | null = null;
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
    ? null : "Fabric width: enter a number above 0 cm.";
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
    // "Fit" names the garment's fit elsewhere, so the Tee says what the fabric does.
    // With the clarity flag off the readout keeps its earlier words exactly.
    set("nest-verdict", recipe.name !== "tee" || !uiqOperationalClarityEnabled ? readout.verdict : readout.verdict
      .replace("Fit: fits the fabric on hand.", "Enough fabric on hand.")
      .replace("Fit: short by", "Short by")
      .replace("Fit: unknown", "Fabric: unknown"));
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
  // Tee Measure/Style: the field the last edit changed, until the next design or step change.
  let editedDim: { readonly field: string; readonly revision: number; readonly step: string } | null = null;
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
    if (!result.ok) throw new Error("This garment could not be opened. Choose it again from the garment catalog.");
    const { ok: _ok, ...design } = result;
    return design;
  };
  const blankSavedDesign = (): SavedDesign => blankSavedDesignForGarment();
  const copyOptions = (options: GarmentOptionsByRecipe): GarmentOptionsByRecipe =>
    Object.fromEntries(Object.entries(options).map(([name, values]) => [name, { ...values }])) as GarmentOptionsByRecipe;
  /** What each field shows, except a field holding unapplied or refused-blank text: that one is
   * saved as its last committed number, never as the half-typed text. */
  const currentRawMeasurements = (): Partial<Record<keyof Measurements, string>> =>
    Object.fromEntries([...root.querySelectorAll<HTMLInputElement>("input[data-field]")]
      .map((input) => {
        const id = input.dataset.field as keyof Measurements;
        const held = (pendingTokens.has(id) || committedInvalid.has(id)) && Number.isFinite(measurements[id]);
        return [id, held ? String(measurements[id]) : input.value];
      })) as Partial<Record<keyof Measurements, string>>;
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
    surfaceBook,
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
  /** True only when the draft is the stored record: nothing typed-but-unapplied, and what Save would write
   * is what was last saved or loaded (M2-5, Aegis 3). */
  const draftEqualsStoredRecord = (): boolean => {
    if (!styleSavedOnce || pendingTokens.size > 0 || committedInvalid.size > 0 || savedBaseline === null) return false;
    if (outputRevision === savedRevision) return true;
    const now = currentSavedDesign();
    return now !== null && JSON.stringify(now) === JSON.stringify(savedBaseline);
  };
  /** The header once a failure has been cleared: "Saved in this style" only on equality, else unsaved. */
  const showRecomputedSaveHeader = (): void => {
    if (!projectWorkflow || saveFailureShown() || saveFailure !== null) return;
    if (draftEqualsStoredRecord()) setSaveStatus(savedWording(), savedState());
    else setSaveStatus("Unsaved changes", "unsaved");
  };
  /** The refused Save's words go away, and the header is worked out again from the draft. */
  const withdrawSaveFailure = (): void => {
    if (saveFailure === null) return;
    const { message } = saveFailure;
    saveFailure = null;
    delete statusEl.dataset.saveFailure;
    if (statusEl.textContent === message) {
      statusEl.textContent = "";
      window.clearTimeout(statusTimer);
    }
    showRecomputedSaveHeader();
  };
  /** Called after each redraw: a failure stands only while the reason it names still holds. */
  const syncSaveFailure = (): void => {
    if (saveFailure === null) return;
    const attempt = saveAttempt();
    if (attempt.failure === null) { withdrawSaveFailure(); return; }
    if (attempt.failure !== saveFailure.message) {
      if (statusEl.textContent === saveFailure.message) statusEl.textContent = attempt.failure;
      saveFailure = { message: attempt.failure };
    }
  };
  const showDesignSaveState = (): void => {
    backgroundFailure = null;
    // The header follows the stored record itself: saved only when the draft is that record (D-1).
    if (saveFailure === null && draftEqualsStoredRecord()) setSaveStatus(savedWording(), savedState());
    else setSaveStatus("Unsaved changes", "unsaved");
  };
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
      withdrawSaveFailure();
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
          showRecomputedSaveHeader();
        }
      }).catch((error: unknown) => {
        if (projectWorkflow.snapshot.activeStyle.id !== recoveryStyleId) return;
        showProjectFailure(projectFailure(error, `Recovery clear failed: ${shownError(error, "storage error")}`));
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
          return { ...option, help: "Use 6 or 7 front buttons." };
        }
        if (origin?.entryId === WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID && forRecipe.name === "woven-shirt" && option.id === "buttonCount") {
          return { ...option, help: "Use 6 or 7 front buttons." };
        }
        if (origin?.entryId === WOVEN_SHIRT_BAND_COLLAR_ENTRY_ID && forRecipe.name === "woven-shirt" && option.id === "bandCollarHeight") {
          return { ...option, label: "Finished collar-band height", help: "Sets the height of the collar band." };
        }
        if (origin?.entryId === POLO_BAND_COLLAR_ENTRY_ID && forRecipe.name === "polo" && option.id === "standHeight") {
          return { ...option, label: "Finished band height", help: "Sets the height of the collar band." };
        }
        if (origin?.entryId !== POLO_ZIP_PLACKET_ENTRY_ID || forRecipe.name !== "polo") return option;
        if (option.id === "placketLength") {
          return { ...option, label: "Modeled zipper opening length", help: "Sets the zip opening length." };
        }
        if (option.id === "placketWidth") {
          return { ...option, label: "Finished zipper-placket width", help: "Sets the width of the placket (not the zip tape)." };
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
  /** The garment name on screen. File labels keep recipeDisplayLabel(). */
  const garmentScreenName = (): string => screenGarmentName(recipeDisplayLabel());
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
  const semanticSourceInputsFor = (sourceRecipe: GarmentRecipe, sourceValues: Measurements,
    sourceOptions: GarmentOptions, origin: StarterOrigin | null): SemanticEditSourceInputs => {
    const sourceMeasurements = new Set<string>(starterMeasurementFields(origin?.recipeId === sourceRecipe.name ? origin.entryId : null, sourceRecipe.fields));
    // Tank shoulderWidth is deliberately not converted to strapWidth, but it is
    // a visible fit input that must still trigger explicit edit review/rebase.
    if (sourceRecipe.name === "tank") sourceMeasurements.add("shoulderWidth");
    const optionValues: Record<string, number> = {};
    for (const option of optionDefinitionsForRecipe(sourceRecipe, origin)) {
      const value = sourceOptions[option.id];
      if (value !== undefined) optionValues[option.id] = value;
    }
    return {
      measurements: Object.fromEntries([...sourceMeasurements].map((field) =>
        [field, sourceValues[field as keyof Measurements]])),
      options: optionValues,
    };
  };
  const currentSemanticSourceInputs = (): SemanticEditSourceInputs =>
    semanticSourceInputsFor(recipe, measurements, recipeOptions(), starterOrigin);
  // The base block is a pure function of the recipe, measurements and options, so the same inputs keep the same source.
  const resolveSemanticSource = (): SemanticSourceRuntime => {
    const inputKey = JSON.stringify({ measurements, options: recipeOptions(), sourceInputs: currentSemanticSourceInputs() });
    const memo = semanticSourceInputMemo;
    if (memo && memo.recipe === recipe && memo.key === inputKey && semanticSourceCache === memo.runtime) return memo.runtime;
    const runtime = draftSemanticSource();
    semanticSourceInputMemo = { recipe, key: inputKey, runtime };
    return runtime;
  };
  const draftSemanticSource = (): SemanticSourceRuntime => {
    const sourceInputs = currentSemanticSourceInputs();
    let baseBlock: Block;
    try {
      baseBlock = recipe.draft(measurements, recipeOptions());
    } catch (error) {
      const key = JSON.stringify({ recipeId: recipe.name, sourceInputs, error: String(error) });
      if (semanticSourceCache?.key !== key) {
        semanticSourceCache = {
          key, sourceInputs, baseBlock: null, status: "failed",
          error: error instanceof Error ? error.message : "This garment could not be opened. Choose it again from the garment catalog.",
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
      runtime.error = error instanceof Error ? error.message : "Your edits could not be checked on this device.";
      runtime.status = "failed";
      draw();
    });
    return runtime;
  };
  const evaluateSemanticDocument = (
    document: SemanticEditDocument, fingerprint: string, sourceInputs: SemanticSourceRuntime["sourceInputs"],
  ): SemanticEditEvaluation => evaluateSemanticEditDocument(
    recipe, measurements, recipeOptions(), document, fingerprint, sourceInputs,
    customOneSizeStyle() ? [{ label: "One size", step: 0 }] : recipe.sizes,
  );
  const currentSemanticState = (direct = false): {
    readonly source: SemanticSourceRuntime;
    readonly evaluation: SemanticEditEvaluation | null;
  } | null => {
    if (!semanticEdits && !direct) return null;
    const source = resolveSemanticSource();
    if (!semanticEdits || source.status !== "ready" || !source.fingerprint || !source.baseBlock) {
      return { source, evaluation: null };
    }
    if (semanticEvaluationCache?.sourceKey === source.key
      && semanticEvaluationCache.document === semanticEdits) {
      return { source, evaluation: semanticEvaluationCache.result };
    }
    const result = evaluateSemanticDocument(semanticEdits, source.fingerprint, source.sourceInputs);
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
    if (state.evaluation) return customOneSizeStyle() ? withoutInternalSize(state.evaluation.issues) : state.evaluation.issues;
    if (state.source.status === "failed") return [{
      code: "invalid-source", recipeId: recipe.name,
      message: state.source.error!,
    }];
    return [];
  };
  /** What the pattern edit broke, as one row per issue that names no check and one row for the seams and checks
   * that fail in particular sizes, so each size is named once and the exact values stay one click away. */
  const editIssueNotes = (issues: readonly SemanticEditIssue[]): Note[] => {
    const groups = groupEditIssues(issues);
    const sized = groups.filter((group) => group.rows.length > 0);
    return [
      ...groups.filter((group) => group.rows.length === 0)
        .map((group): Note => ({ level: "warn", field: "semantic-edit", text: group.title })),
      ...(sized.length === 0 ? [] : [{ level: "warn", field: "semantic-edit", text: editIssueSummary(sized),
        detail: editIssueDetails(sized) } satisfies Note]),
    ];
  };
  /** A size with edits stays drawn unless its geometry is unsound; files still wait on every other issue. */
  const semanticSizeDrawable = (step: number): boolean => !semanticEdits
    || blockingGeometryIssue(currentSemanticState()?.evaluation?.sizes.find((size) => size.step === step)?.issues ?? []) === null;
  const semanticEditCanMutate = (): boolean => {
    if (!semanticEdits) return currentSemanticState(true)?.source.status === "ready";
    const state = currentSemanticState(true);
    return state?.source.status === "ready"
      && state.evaluation !== null
      && state.evaluation.sizes.length > 0
      && state.evaluation.status !== "rebase-required";
  };
  const semanticSizeBlock = (step: number): Block | null => {
    if (!semanticEdits) {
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
  const tiledPdfOptionsFor = (outputRecipe: GarmentRecipe) => ({
    labelAllPieces: outputRecipe.name === "skirt" && starterOrigin?.entryId === SKIRT_CIRCLE_ENTRY_ID,
  });
  const usesHomePrintWriter = (outputRecipe: GarmentRecipe): boolean => starterOrigin
    ? starterOrigin.recipeId === outputRecipe.name && HOME_PRINT_STARTER_IDS.has(starterOrigin.entryId)
    : HOME_PRINT_CARD_RECIPES.has(outputRecipe.name);
  const heldGuidance = latestMemo<Note[]>();
  const guideCurrentRecipe = (value: Measurements, options: GarmentOptions = recipeOptions()): Note[] => {
    const guidanceRecipe = starterOrigin?.entryId === POLO_LOW_EASE_ENTRY_ID && recipe.name === "polo"
      ? poloLowEaseRecipeForOutput(recipe, options)
      : recipe;
    return heldGuidance(
      [guidanceRecipe.name, guidanceRecipe.fields, guidanceRecipe.draft, guidanceRecipe.draftReview, guidanceRecipe.guidance],
      JSON.stringify({ value, options }),
      () => guide(guidanceRecipe, value, options),
    ).slice();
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
      if (error) errors.set(index, placementErrorText(error));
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
      piecePreview: artworkPiecePreview(),
      pendingAssetMessage: pendingArtworkMessage,
    });
  };
  const assetPreviewCache = new Map<string, {
    readonly promise: Promise<StoredArtworkAsset | null>;
    objectUrl?: string;
  }>();
  /** The URL an artwork image can be drawn from, when it is already loaded; loading starts the first time it is asked for. */
  const artworkUrl = (assetId: string): string | null => {
    if (assetId.startsWith("builtin-")) return ARTWORK_CATALOG.find((item) => item.assetId === assetId)?.image.localImageUrl ?? null;
    let state = assetPreviewCache.get(assetId);
    if (!state) {
      const created = { promise: loadArtworkAsset(assetId, artworkAssetStore) } as { promise: Promise<StoredArtworkAsset | null>; objectUrl?: string };
      assetPreviewCache.set(assetId, created);
      state = created;
      void created.promise.then((asset) => {
        if (!asset || created.objectUrl || typeof URL.createObjectURL !== "function") return;
        created.objectUrl = URL.createObjectURL(asset.blob);
        fillArtworkImages();
      }).catch(() => undefined);
    }
    return state.objectUrl ?? null;
  };
  /** Images drawn before their bytes were read get their address as soon as it exists. */
  const fillArtworkImages = (): void => {
    root.querySelectorAll<SVGImageElement>("image[data-artwork-asset]:not([href])").forEach((image) => {
      const url = artworkUrl(image.dataset.artworkAsset!);
      if (url) image.setAttribute("href", url);
    });
  };
  /** The pictures the print sheet carries, read from the artwork store or the bundled catalog; none when no placement has one. */
  const printSheetImages = async (): Promise<ReadonlyMap<string, import("../surface/sheet-images").SheetImage> | undefined> => {
    const placements = surfacePlacementsNow();
    if (!placements.some((p) => typeof p.assetId === "string")) return undefined;
    return sheetImages(placements, {
      local: async (id) => (await loadArtworkAsset(id, artworkAssetStore))?.blob ?? null,
      builtinUrl: (id) => ARTWORK_CATALOG.find((item) => item.assetId === id)?.image.localImageUrl ?? null,
      fetchBlob: async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`the bundled image could not be loaded (${response.status})`);
        return response.blob();
      },
    });
  };
  /** Artwork on one piece at the size on screen: where it is, how big, and whether the real shape has room for it. */
  const artworkDrawItems = (block: Block, role: string): { readonly piece: Piece; readonly items: readonly ArtworkDrawItem[] } | null => {
    const piece = block.roles[role];
    if (!piece || recipe.name === "tee") return null;
    const frames = pieceFrames(block, currentAllowances(), (placement) => inkOf(placement));
    const frame = frames.frames.get(role)!;
    const area = frames.area?.(role) ?? null;
    const items: ArtworkDrawItem[] = [];
    for (const placement of surfacePlacementsNow()) {
      if (!surfacePlaceable(placement) || resolvePieceFrame(frames, placement.pieceRole) !== frame) continue;
      items.push(artworkDrawItem(placement, frame, area));
    }
    return items.length === 0 ? null : { piece, items };
  };
  // The visible ink of a picture (what prints) against its file canvas, measured once from the file and kept for the
  // session. The same ink bounds drive the readout, grips and clearance while the saved file-box numbers stay intact.
  const artworkBlob = async (assetId: string): Promise<Blob | null> => {
    if (assetId.startsWith("builtin-")) {
      const url = ARTWORK_CATALOG.find((item) => item.assetId === assetId)?.image.localImageUrl;
      return url ? (await fetch(url)).blob() : null;
    }
    return (await loadArtworkAsset(assetId, artworkAssetStore))?.blob ?? null;
  };
  const inkShares = new Map<string, InkShare | null>();
  const inkRequested = new Set<string>();
  const wantInk = (assetId: string): void => {
    if (inkRequested.has(assetId)) return;
    inkRequested.add(assetId);
    void (async () => {
      const blob = await artworkBlob(assetId);
      if (!blob) return null;
      const measured = await (options.measureArtwork ?? measureArtwork)(blob, blob.type);
      return measured.ink.unitsW > 0 && measured.ink.unitsH > 0
        ? { w: measured.ink.w / measured.ink.unitsW, h: measured.ink.h / measured.ink.unitsH,
          x: measured.ink.x / measured.ink.unitsW, y: measured.ink.y / measured.ink.unitsH } : null;
    })().then((share) => {
      inkShares.set(assetId, share);
      // The visible mark, not the file canvas, is what is judged: a picture with transparent margins is drawn again
      // once it has been measured, so the frame, the clearance and the notes all follow what prints.
      if (inkIsSmaller(share) && root.isConnected) draw();
    }, () => { inkShares.set(assetId, null); });
  };
  const inkOf = (placement: ArtworkPlacement): InkShare | null =>
    typeof placement.assetId === "string" ? inkShares.get(placement.assetId) ?? null : null;
  /** One placement as drawn on its piece. `clear` overrides the clearance verdict (a live gesture says what it found). */
  const artworkDrawItem = (placement: ArtworkPlacement, frame: PieceFrame, area: PrintArea | null, clear?: boolean): ArtworkDrawItem => {
    const size = effectiveSize(placement);
    const assetId = typeof placement.assetId === "string" ? placement.assetId : null;
    if (assetId) wantInk(assetId);
    return {
      id: placement.id, assetId, zOrder: placement.zOrder, rotationDeg: placement.transform.rotationDeg,
      cx: (frame.minX + frame.maxX) / 2 + placement.transform.dx, cy: (frame.minY + frame.maxY) / 2 + placement.transform.dy,
      width: size.widthCm, height: size.heightCm,
      clear: clear ?? (area ? checkMark(area, artworkInPiece(placement, frame, inkOf(placement))).ok : true),
      url: assetId ? artworkUrl(assetId) : null,
      ...(inkIsSmaller(inkOf(placement)) ? { ink: inkRectangle(inkOf(placement)!) } : {}),
      label: `Artwork ${placement.id}. ${artworkReadout(placement, inkOf(placement))}. Drag to move, or use the arrow keys.`,
    };
  };
  /** Everything the artwork placement pages need: each piece with artwork, its marks, and the pictures read from their files. */
  const surfacePlacementData = async (): Promise<SurfacePlacementReference | null> => {
    if (recipe.name === "tee" || !semanticSizeReady(0)) return null;
    const block = semanticSizeBlock(0);
    if (block === null) return null;
    const placements = surfacePlacementsNow();
    return placementReference({
      garment: garmentScreenName(), sizeLabel: recipe.sizes.find((size) => size.step === 0)?.label ?? "M", block,
      allowances: currentAllowances(), placements, pictures: await artworkPictures(placements),
    });
  };
  /** Use the same pixel grid as the on-screen ink measurement, including normalized vector canvases. */
  const artworkPictures = async (placements: readonly ArtworkPlacement[]): Promise<Map<string, { width: number; height: number; rgba: Uint8Array | Uint8ClampedArray } | null>> => {
    const pictures = new Map<string, { width: number; height: number; rgba: Uint8Array | Uint8ClampedArray } | null>();
    const read = options.readArtworkPixels ?? readPixels;
    for (const assetId of new Set(placements.flatMap((p) => typeof p.assetId === "string" ? [p.assetId] : []))) {
      try {
        const blob = await artworkBlob(assetId);
        const pixels = blob ? (await readArtworkAnalysis(blob, blob.type, read)).pixels : null;
        pictures.set(assetId, pixels ? { width: pixels.width, height: pixels.height, rgba: pixels.data } : null);
      } catch {
        pictures.set(assetId, null);
      }
    }
    return pictures;
  };
  /** The placement pages that go inside the all-sizes tech pack: each size's own pieces, the pictures embedded once.
   *  The Tee keeps its own placement flow. */
  const techPackPlacementPages = async (): Promise<PlacementPages | null> => {
    if (recipe.name === "tee") return null;
    const placements = surfacePlacementsNow();
    if (placements.length === 0) return null;
    const pictures = await artworkPictures(placements);
    const garment = garmentScreenName();
    const planRun = customOneSizeStyle() ? currentGradePlanRun().sizes : null;
    const refs = planRun
      ? planRun.map((size) => placementReference({
        garment, sizeLabel: size.label, block: size.ready ? size.block : null,
        allowances: allowancesForOptions(size.options ?? recipeOptions()), placements, pictures,
      }))
      : recipe.sizes.map((size) => placementReference({
        garment, sizeLabel: size.label, block: semanticSizeReady(size.step) ? semanticSizeBlock(size.step) : null,
        allowances: currentAllowances(), placements, pictures,
      }));
    return placementPagesForPack(refs, PAGE_A4);
  };
  /** The exchange PDF derives its placement pages from the bound saved revision, even with another draft open. */
  const productionPackArtwork = async (context: ProductionPackContext, sections: readonly ProductionPackSection[]) => {
    if (!sections.includes("artwork")) return { attachments: [] };
    const { revision, loaded } = context;
    const attachments = await resolveProductionPackAttachments(revision);
    const design = revision.payload.design;
    const { garment, teeConstruction: construction, targetStyle: style, starterOrigin: origin = null } = design.workspace;
    const placements = surfaceList(design.surface, surfaceKey(garment, style));
    if (garment === "tee" || placements.length === 0) return { attachments };

    const sourceRecipe = garmentForConstruction(garment, construction ?? "set-in");
    const definitions = optionDefinitionsForRecipe(sourceRecipe, origin);
    const optionsForDraft = starterRouteOptions(sourceRecipe,
      garmentOptionsForStyle(definitions, design.garmentOptions[garment] ?? {}, style, true, origin?.entryId), style, origin?.entryId);
    const custom = isCustomOneSizeStyle(loaded.activeStyle);
    const sizes = custom ? [{ label: "One size", step: 0 }] : sourceRecipe.sizes;
    const edits = design.semanticEdits;
    const sourceInputs = semanticSourceInputsFor(sourceRecipe, design.measurements, optionsForDraft, origin);
    const fingerprint = edits ? await semanticEditSourceFingerprint(sourceRecipe.name,
      sourceRecipe.draft(design.measurements, optionsForDraft), globalThis.crypto, sourceInputs) : null;
    const evaluated = edits && fingerprint ? evaluateSemanticEditDocument(sourceRecipe, design.measurements, optionsForDraft,
      edits, fingerprint, sourceInputs, sizes) : null;
    const blockAt = (step: number): Block | null => evaluated
      ? evaluated.canExportSize(step) ? evaluated.sizes.find((size) => size.step === step)?.block ?? null : null
      : draftRecipeReviewAtSize(sourceRecipe, design.measurements, step, optionsForDraft).block;
    let draftSizes = sizes.map(({ label, step }) => ({ label, block: blockAt(step), options: optionsForDraft }));
    if (custom) {
      const [capture, plan] = await Promise.all([
        projectWorkflow!.loadMeasurementCapture(garment), projectWorkflow!.loadGradePlan(garment),
      ]);
      const baseBlock = draftSizes[0]?.block;
      if (capture && plan?.status === "approved" && baseBlock) {
        const gradeContext = await createGradePlanContext(loaded.project.id, loaded.activeStyle, capture, undefined, baseBlock);
        if (gradeContext.ok) {
          const adjust: GradePlanBlockAdjustment | undefined = edits && fingerprint ? (size, values, sizeOptions, block) => {
            const [replayed] = replaySemanticEditsForDrafts(sourceRecipe, edits, fingerprint,
              [{ label: size.label, measurements: values, block, options: sizeOptions }]);
            return { block: replayed!.block, issues: replayed!.issues.map((issue) => issue.message) };
          } : undefined;
          const run = evaluateGradePlanRun(sourceRecipe, design.measurements, optionsForDraft, plan, gradeContext.value, adjust);
          if (run.sizes.length > 0) draftSizes = run.sizes.map((size) => ({
            label: size.label, block: size.ready ? size.block : null, options: size.options ?? optionsForDraft,
          }));
        }
      }
    }
    const pictures = new Map<string, { width: number; height: number; rgba: Uint8Array | Uint8ClampedArray } | null>();
    const read = options.readArtworkPixels ?? readPixels;
    for (const attachment of attachments) {
      const blob = new Blob([new Uint8Array(attachment.bytes)], { type: attachment.mediaType });
      try {
        const { pixels } = await readArtworkAnalysis(blob, attachment.mediaType, read);
        pictures.set(attachment.assetId, pixels ? { width: pixels.width, height: pixels.height, rgba: pixels.data } : null);
      } catch {
        pictures.set(attachment.assetId, null);
      }
    }
    const label = screenGarmentName(recipeDisplayLabel(sourceRecipe, optionsForDraft));
    const refs = draftSizes.map((size) => placementReference({
      garment: label, sizeLabel: size.label, block: size.block, placements, pictures,
      allowances: sourceRecipe.name === "woven-shirt" ? wovenShirtAllowances(size.options.hemTurn) : sourceRecipe.allowances,
    }));
    return { attachments, placementPages: await placementPagesForPack(refs, PAGE_A4) };
  };
  /** The artwork on the pieces at true scale, in the Surface panel. Empty when there is nothing to draw it on. */
  /** New artwork starts where the piece's real shape has room for it, not at the box centre of a shaped piece. */
  const startingOffset = (role: string, widthCm: number, heightCm: number): { dx?: number; dy?: number } => {
    const block = recipe.name === "tee" || !semanticSizeReady(0) ? null : semanticSizeBlock(0);
    if (!block) return {};
    const frames = pieceFrames(block, currentAllowances());
    const frame = resolvePieceFrame(frames, role);
    const area = frame ? frames.area?.(role) ?? null : null;
    const offset = frame && area ? clearOffset(area, frame, widthCm, heightCm) : null;
    return offset && (offset.dx !== 0 || offset.dy !== 0) ? offset : {};
  };
  const artworkPiecePreview = (): string => {
    if (recipe.name === "tee" || surfacePlacementsNow().length === 0) return "";
    const block = semanticSizeBlock(0);
    if (block === null || !semanticSizeReady(0)) return "";
    const previews = Object.keys(block.roles).flatMap((role) => {
      const drawn = artworkDrawItems(block, role);
      return drawn ? [{ piece: drawn.piece, role, items: drawn.items }] : [];
    });
    return piecePreviewSvg(previews);
  };
  /** Artwork images on the Pattern view, true size on the piece they are set on. */
  const mountArtworkLayers = (svg: SVGSVGElement): void => {
    svg.querySelectorAll(":scope > [data-artwork-layer]").forEach((layer) => layer.remove());
    if (!drawnBlock || recipe.name === "tee" || surfacePlacementsNow().length === 0) return;
    const groups = svg.querySelectorAll<SVGGElement>(PIECE_GROUPS);
    const pieces = drawnPieces();
    for (const role of Object.keys(drawnBlock.roles)) {
      const drawn = artworkDrawItems(drawnBlock, role);
      const transform = drawn ? groups[pieces.findIndex((candidate) => candidate.name === drawn.piece.name)]?.getAttribute("transform") : null;
      if (drawn && transform) svg.insertAdjacentHTML("beforeend", artworkLayerMarkup(transform, drawn.items, role, journey.step !== "output"));
    }
  };
  // Artwork is moved and resized right on its piece. A move or resize the piece has no room for is refused with
  // the reason; nothing is nudged, shrunk or saved behind the person's back.
  let artworkNote = "";
  type ArtworkDrag = {
    readonly kind: "artwork";
    readonly id: string; readonly mode: "move" | "resize"; readonly role: string; readonly start: ArtworkPlacement;
    readonly frame: PieceFrame; readonly area: PrintArea | null; readonly ink: InkShare | null; readonly svg: SVGSVGElement; readonly transform: string;
    readonly origin: Point; result: ArtworkGesture;
  };
  let canvasDrag: ((DirectDrag | ArtworkDrag) & { readonly pointerId: number }) | null = null;
  const artworkGestureContext = (id: string, role: string): { index: number; start: ArtworkPlacement; frame: PieceFrame; area: PrintArea | null; ink: InkShare | null } | null => {
    if (!drawnBlock || recipe.name === "tee") return null;
    const list = surfacePlacementsNow();
    const index = list.findIndex((placement) => placement.id === id);
    const frames = pieceFrames(drawnBlock, currentAllowances());
    const frame = frames.frames.get(role);
    return index < 0 || !frame ? null : { index, start: list[index]!, frame, area: frames.area?.(role) ?? null, ink: inkOf(list[index]!) };
  };
  const finishArtworkGesture = (index: number, id: string, gesture: ArtworkGesture, verb: string): void => {
    if (gesture.ok) {
      surfaceBook = surfaceSetAt(surfaceBook, surfaceKeyNow(), index, gesture.placement);
      artworkNote = `${verb} artwork "${id}". ${artworkReadout(gesture.placement, inkOf(gesture.placement))}.`;
      markOutputDirty(false, true);
    } else {
      artworkNote = `${gesture.message} Nothing was changed.`;
    }
    draw();
    [...canvasHost.querySelectorAll<SVGElement>("[data-artwork-grab]")].find((element) => element.dataset.artworkGrab === id)?.focus();
  };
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
        status.textContent = "No image yet.";
        image.hidden = true;
        return;
      }
      if (assetId.startsWith("builtin-")) {
        const record = ARTWORK_CATALOG.find((item) => item.assetId === assetId);
        if (!record) {
          image.hidden = true;
          image.removeAttribute("src");
          status.textContent = "This built-in image is no longer available. Choose another.";
          return;
        }
        image.onerror = () => {
          if (!styleHost.contains(image) || !styleHost.contains(status)) return;
          image.hidden = true;
          status.textContent = "This built-in image could not be shown. Your placement is unchanged.";
        };
        image.src = record.image.localImageUrl;
        image.alt = `Bundled artwork reference: ${record.title}`;
        image.hidden = false;
        status.textContent = `${record.title} · built-in image · ${record.source.rightsLabel}`;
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
          status.textContent = "Image missing: add it again.";
          return;
        }
        if (typeof URL.createObjectURL !== "function") {
          status.textContent = `${asset.name}: this browser cannot show a preview.`;
          return;
        }
        if (!currentState.objectUrl) currentState.objectUrl = URL.createObjectURL(asset.blob);
        fillArtworkImages();
        image.src = currentState.objectUrl;
        image.alt = `Artwork image preview: ${asset.name}`;
        image.hidden = false;
        status.textContent = `${asset.name} (${Math.ceil(asset.blob.size / 1024)} KB)`;
      }).catch(() => {
        if (!styleHost.contains(image) || !styleHost.contains(status)) return;
        image.hidden = true;
        status.textContent = "Artwork storage is unavailable. Restart the app, or choose the image again.";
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
  /** "Chest: enter a number from 60 to 160." for a field, as its own refusal would word it. */
  const rangeLine = (field: (typeof FIELDS)[number]): string =>
    inputError(NaN, recipe.name === "tee" && field.id === "shoulderWidth"
      ? { ...field, label: measurementHelp.TEE_SHOULDER_LABEL } : field)!;
  /** The range line for text still being typed: the starter's own range where it has one. */
  const pendingLine = (field: (typeof FIELDS)[number], raw: string): string =>
    starterControlError(activeStarterEntry()?.entryId ?? null, field.id, raw.trim() === "" ? NaN : Number(raw))
      ?? rangeLine(field);
  /** Each active field's own range refusal. A blank or non-numeric entry committed on blur
   * counts as not a number, while `measurements` keeps the last committed one. */
  const measurementRangeErrors = (activeStarterId: string | null): Map<string, string> => {
    const errors = new Map<string, string>();
    const activeFields = new Set<string>(activeMeasurementFields());
    for (const field of FIELDS.filter((candidate) => activeFields.has(candidate.id))) {
      const value = committedInvalid.has(field.id) ? NaN : measurements[field.id];
      const error = starterControlError(activeStarterId, field.id, value)
        ?? inputError(value, recipe.name === "tee" && field.id === "shoulderWidth"
          ? { ...field, label: measurementHelp.TEE_SHOULDER_LABEL } : field);
      if (error) errors.set(field.id, error);
    }
    return errors;
  };
  /** The two proportion rules (R1 armhole reaches the hem, R2 Woven hip line below the hem).
   * Each is one comparison in the drafting layer; this only chooses the rule and its words.
   * A rule is weighed only while neither field it compares has its own range refusal. */
  const proportionRefusal = (rangeErrors: ReadonlyMap<string, string>):
    { text: string; participants: readonly string[]; repair: string } | null => {
    const armhole = (text: string | null | undefined) => text
      ? { text, participants: ["length", "armholeDepth"], repair: "armholeDepth" } : null;
    const relation = recipe.name === "tee" ? armhole(teeArmholeLengthNote(measurements)?.text)
      : recipe.name === "tank" ? armhole(tankN06ArmholeLengthNote(measurements)?.text)
      : recipe.name === "fitted" && !usesFittedPrincessSeam(recipeOptions())
        ? armhole(fittedArmholeLengthRefusal(measurements))
      : recipe.name === "woven-shirt"
        ? (() => {
          const note = wovenHipBelowHemNote(measurements,
            Object.prototype.hasOwnProperty.call(recipeOptions(), "boxySideProfile"));
          return note ? { text: note.text, participants: ["length", "armholeDepth", "hipDepth"], repair: "hipDepth" } : null;
        })()
      : null;
    return relation && relation.participants.every((id) => !rangeErrors.has(id)) ? relation : null;
  };
  const currentProportionRefusal = () =>
    proportionRefusal(measurementRangeErrors(activeStarterEntry()?.entryId ?? null));
  const proportionRefused = (): boolean => currentProportionRefusal() !== null;
  const inputErrors = (): Map<string, string> => {
    const activeStarterId = activeStarterEntry()?.entryId ?? null;
    const activeFields = new Set<string>(activeMeasurementFields());
    const errors = measurementRangeErrors(activeStarterId);
    const relation = proportionRefusal(errors);
    if (relation) {
      // The refusal sits at the field whose commit tipped the rule, else at the field the rule
      // names for repair (restored, reopened or undone data has no live trigger).
      const key = [relationTrigger, relation.repair, ...relation.participants]
        .find((id) => id !== null && relation.participants.includes(id) && activeFields.has(id));
      if (key) errors.set(key, relation.text);
    } else relationTrigger = null;
    if (activeStarterId === SKIRT_A_LINE_ENTRY_ID && recipe.name === "skirt"
        && !errors.has("length") && !errors.has("hipDepth") && measurements.length <= measurements.hipDepth) {
      errors.set("length", SKIRT_HEM_NOTE);
    }
    if (activeStarterId === SKIRT_PENCIL_ENTRY_ID && recipe.name === "skirt"
        && !errors.has("length") && !errors.has("hipDepth") && measurements.length <= measurements.hipDepth) {
      errors.set("length", SKIRT_HEM_NOTE);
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
      const mode = optionStatusText(recipe.name, option, explicit, input.value || "enter a number");
      if (status.textContent !== mode) status.textContent = mode;
      setButton.textContent = optionalOptionActionLabel(option, false);
      resetButton.textContent = optionResetText(recipe.name, option);
      setButton.hidden = explicit;
      resetButton.hidden = !explicit;
    }
  };
  const materialCompatibilityNote = (): Note | null => {
    if (recipe.name === "jeans" && (stretchFabric.family === "knit" || stretchFabric.stretchPercent > 0)) {
      return { level: "warn", field: "stretchFabric", text: "These jeans are drafted for a fabric that does not stretch. Choose Cotton woven." };
    }
    if (recipe.name === "jogger" && stretchFabric.family === "woven") {
      return { level: "warn", field: "stretchFabric", text: "These joggers are drafted for knit fabric. Choose Cotton jersey or Stable sweatshirt knit." };
    }
    if ((recipe.name === "woven-shirt" || recipe.name === "trouser" || recipe.name === "shorts")
      && stretchFabric.family === "knit") {
      const garment = recipe.name === "woven-shirt" ? "This shirt is" : recipe.name === "trouser" ? "These trousers are" : "These shorts are";
      return { level: "warn", field: "stretchFabric", text: `${garment} drafted for fabric that does not stretch. Choose Cotton woven or Linen.` };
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
    root.querySelectorAll<HTMLElement>("#analysis-host, #garment-host").forEach((host) => {
      const elements = [...host.querySelectorAll<SVGElement>("[data-dim], [data-edge]")];
      const hostHasTarget = field !== null && elements.some((element) => (element.dataset.dim ?? element.dataset.edge) === field);
      elements.forEach((element) => {
        const owns = element.dataset.dim ?? element.dataset.edge;
        element.style.opacity = !hostHasTarget || owns === field ? "1" : "0.15";
      });
    });
    syncSpatialCue(field);
  };
  const teeEditStep = (): boolean => recipe.name === "tee" && (journey.step === "measure" || journey.step === "fit");
  /** The tops that share the Tee's notes (polo, fitted tee, tank, and since M2 the Woven shirt): each note
   * sits in the slot of its own field, not on the canvas (S1347 DZ-16; M2-2c). */
  const slottedTop = (): boolean => recipe.name === "polo" || recipe.name === "fitted" || recipe.name === "tank"
    || recipe.name === "woven-shirt";
  /** The Tee's Check and Export steps keep the garment drawn beside one panel.
   * Phone widths keep their own read-only review. */
  const teeOutputStep = (): boolean => recipe.name === "tee"
    && (journey.step === "refine" || journey.step === "output") && window.innerWidth > 760;
  /** Steps that hold the drawing still and keep status quiet. */
  const teeSurfaceStep = (): boolean => teeEditStep() || teeOutputStep();
  /** The highlight words. On the Tee's Measure and Style steps they name only the field
   * just edited, never one that merely has hover or focus. */
  // The cue sits in the flow above the edit controls, so showing or hiding it moves them. A press that also moves
  // the focus (a measurement's stepper loses it as Undo is pressed) would then end on whatever slid under the
  // pointer and the click would be lost. So the cue holds still for the whole activation, which is longer than the
  // pointer: a touch tap delivers its compatibility mousedown, focus change, mouseup and click after pointerup.
  // The activation ends at the click, at a cancelled pointer, or when the window loses focus. A press that can
  // never click (released on a disabled control, or dragged away) is released by a single backstop timer so the
  // cue cannot stay stale; a new press clears it.
  let pointerPressed = false;
  let cueWaiting = false;
  let pressBackstop: number | undefined;
  let pressSequence = 0;
  const settleCueAfterPress = (): void => {
    window.clearTimeout(pressBackstop);
    pressBackstop = undefined;
    if (!pointerPressed) return;
    pointerPressed = false;
    if (!cueWaiting) return;
    cueWaiting = false;
    syncSpatialCue(activeDim);
  };
  root.addEventListener("pointerdown", () => {
    window.clearTimeout(pressBackstop);
    pressSequence += 1;
    pointerPressed = true;
  }, true);
  // Captured on the window, so the click reaches its control first; the cue moves after the click is delivered,
  // and only if no newer press has begun since.
  for (const type of ["click", "pointercancel"] as const) {
    addMountWindowListener(type, () => {
      const ended = pressSequence;
      window.setTimeout(() => { if (ended === pressSequence) settleCueAfterPress(); }, 0);
    }, true);
  }
  addMountWindowListener("pointerup", () => {
    window.clearTimeout(pressBackstop);
    pressBackstop = window.setTimeout(settleCueAfterPress, PRESS_BACKSTOP_MS);
  }, true);
  addMountWindowListener("blur", settleCueAfterPress);
  registerMountCleanup(() => window.clearTimeout(pressBackstop));
  const syncSpatialCue = (pointed: string | null): void => {
    if (pointerPressed) {
      cueWaiting = true;
      return;
    }
    const cue = root.querySelector<HTMLElement>("#spatial-cue")!;
    const before = `${cue.hidden} ${cue.textContent}`;
    if (editedDim && (editedDim.revision !== designRevision || editedDim.step !== journey.step)) editedDim = null;
    writeSpatialCue(teeSurfaceStep() ? editedDim?.field ?? null : pointed);
    // On the held steps the cue lies over the drawing, so nothing needs refitting.
    if (recipe.name === "tee" && !teeSurfaceStep() && before !== `${cue.hidden} ${cue.textContent}`) {
      applyInspectionPresentation();
      renderSpatialGuidance();
    }
  };
  const writeSpatialCue = (field: string | null): void => {
    const analysisHost = root.querySelector<HTMLElement>("#analysis-host");
    const assembledHost = root.querySelector<HTMLElement>("#garment-host");
    const hasTarget = (host: HTMLElement | null): boolean => host !== null && [...host.querySelectorAll<SVGElement>("[data-dim], [data-edge]")]
      .some((element) => (element.dataset.dim ?? element.dataset.edge) === field);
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
    const label = screenLabel(optionLabel ?? (field.startsWith("option-")
      ? field.slice("option-".length).replace(/([A-Z])/g, " $1").toLowerCase()
      : FIELDS.find((candidate) => candidate.id === field)!.label));
    // On the edit steps a cue with nothing to open is noise while typing.
    cue.hidden = visibleTarget || (teeEditStep() && !assembledTarget);
    const wording = assembledTarget
      ? `${label} is highlighted in ${previewLabel()}.`
      : `No direct highlight for ${label} in this view.`;
    if (text.textContent !== wording) text.textContent = wording;
    if (action.textContent !== `Show in ${previewLabel()}`) action.textContent = `Show in ${previewLabel()}`;
    action.hidden = !assembledTarget;
  };

  const measurementCapturePanel = (): string => renderForCaptureSession(
    measurementCapture,
    recipe.name,
    (session) => {
      const definitions = getFieldDefinitions(recipe.name);
      const panelModel: MeasurementCapturePanelModel = {
        panelId: "g03-measurement-capture",
        heading: `${garmentScreenName()} guided measurements and targets`,
        intro: "Add your own readings, or use a starting value. Body measurements and garment choices are labelled.",
        emptyMessage: "No input fields are available for this garment.",
        announcement: captureAnnouncement,
        fields: session.fields.map((captureField) => {
          const definition = definitions.find((candidate) => candidate.id === captureField.fieldId)!;
          const preset = guidedCapturePresetForEntry(starterOrigin?.entryId, definition);
          const help = measurementHelp.measurementHelpFor(recipe.name, captureField.fieldId, starterOrigin?.entryId);
          const assessment = assessCaptureField(captureField, recipe.name);
          const draft = captureDrafts.get(captureField.fieldId);
          // The Tee leads with the plain cue; the sourced wording stays under About.
          const cue = recipe.name === "tee" && definition.inputKind === "measurement"
            ? measurementHelp.TEE_PLAIN_CUES[definition.inputKey] : undefined;
          return {
            fieldId: captureField.fieldId,
            label: recipe.name === "tee" && definition.inputKey === "shoulderWidth"
              ? measurementHelp.TEE_SHOULDER_LABEL : help?.label ?? definition.label,
            semanticKind: captureField.semanticKind,
            referenceFrame: definition.referenceFrame,
            unit: definition.unit,
            unitOptions: definition.unit === "cm" ? ["cm", "in"] : [definition.unit],
            meaning: cue ?? help?.meaning ?? definition.meaning,
            currentUse: help?.draftUse ?? "",
            sourceCaveat: help
              ? recipe.name === "tee"
                ? measurementHelp.plainSourceNote(`${cue ? `${help.meaning} ` : ""}${help.qualificationNote} ${help.limits}`)
                : `${help.qualificationNote} ${help.limits}`
              : definition.captureBoundary,
            guardrail: help?.guardrailNote ?? `Allowed: ${definition.min}–${definition.max} ${definition.unit}.`,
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
    measurementsReviewed = true;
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
    measurementsReviewed = true;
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
      && pendingTokens.size === 0
      && implausibleFields(measurements, activeGuidanceFields()).length === 0,
    styleReviewed,
    checksOk: designValid(),
    checkReviewed,
    exported: journey.exported,
    inputsReviewed: measurementsReviewed,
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
        return { block: blockValue, issues: [semantic?.source.error ?? "Review your pattern edits first."] };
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
              ?? "Review your pattern edits before creating a size plan."] }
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
          message: shownError(error, "The size plan could not be loaded."), dirty: false,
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
    const blocker = semanticPending ? "Checking your pattern edits before creating a size plan…"
      : state.loading ? "Loading your saved measurements and size plan…"
      : !state.captureAvailable ? "Save your guided measurements in this style before creating a size plan."
        : !context ? state.message! : null;
    return gradePlanPanelMarkup({
      recipeLabel: garmentScreenName(),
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
    if (!control) throw new Error("The size plan form changed before it could be saved. Reopen the panel and try again.");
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
    } else if (basisKind !== "") return { plan: null, error: "Choose a size plan basis from the list." };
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
        if (value !== null && !Number.isFinite(value)) throw new Error("Each size change must be a number.");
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
        if (!state.plan) throw new Error("There is no size plan to refresh.");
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
        if (state.plan) throw new Error("A size plan already exists for this style.");
        const created = createGradePlanDraft(context.binding, context.targets, gradePlanTimestamp());
        if (!created.ok) throw new Error(created.errors.join(" "));
        state.plan = await projectWorkflow.saveGradePlan(created.value);
        state.message = "Draft saved. Add the basis, size range and each change before review.";
      } else if (action === "confirm-refresh") {
        const request = pendingGradeRefresh;
        closeGradeRefresh();
        if (!request || request.head !== projectWorkflow.snapshot.activeStyle.revisionHeadId) {
          throw new Error("The style or size plan changed. Reopen refresh and check the current base.");
        }
        const refreshed = refreshGradePlanDraft(request.plan, context.binding, context.targets, gradePlanTimestamp(request.plan.updatedAt));
        if (!refreshed.ok) throw new Error(refreshed.errors.join(" "));
        state.plan = await projectWorkflow.saveGradePlan(refreshed.value);
        state.message = "Base refreshed. Rules that still apply were kept as a draft. Review every size and approve again before exporting all sizes.";
      } else if (action === "approve") {
        if (!state.plan || state.dirty) throw new Error("Save and review your current edits before approval.");
        const approved = approveGradePlan(state.plan, context.targets.map((target) => target.targetId), context.binding,
          gradePlanTimestamp(state.plan.updatedAt));
        if (!approved.ok) throw new Error(approved.errors.join(" "));
        state.plan = await projectWorkflow.saveGradePlan(approved.value);
        state.message = "Size plan approved. Checking each size…";
      } else if (action === "save-draft" || action === "review") {
        if (!state.plan) throw new Error("Create a size plan first.");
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
      const message = shownError(error, "That size plan step did not finish. Try again.");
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
  // The report and the guidance read only the recipe's own members, the measurements and the options. A pattern edit
  // changes none of them, yet every draw asks for each several times and every run re-drafts the whole size run.
  const heldReport = latestMemo<ReturnType<typeof garmentReport>>();
  const garmentReportForCurrentStyle = (checkRecipe: GarmentRecipe): ReturnType<typeof garmentReport> => {
    // A pattern edit is checked across the size run only while every size of it can be drawn; a size that cannot
    // is named by the edit issues, and the run's files stay paused, rather than sending the whole screen to failure.
    const includeSizeRun = !customOneSizeStyle() && (checkRecipe === recipe || semanticRunReady());
    return heldReport(
      [checkRecipe.name, checkRecipe.draft, checkRecipe.draftReview, checkRecipe.checks, checkRecipe.notches, checkRecipe.notchesForOptions,
        checkRecipe.sizeMetric, checkRecipe.sizes, checkRecipe.grade, checkRecipe.resolveOptionsForSize],
      JSON.stringify({ measurements, options: recipeOptions(), includeSizeRun }),
      () => garmentReport(checkRecipe, measurements, recipeOptions(), { includeSizeRun }));
  };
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
    if (field === "ease") return "Adjust ease";
    if (note.level === "warn") return "Review correction";
    const fieldLabel = activeOptionDefinitions().find((option) => option.id === field)?.label
      ?? FIELDS.find((candidate) => candidate.id === field)?.label;
    return fieldLabel ? `Review ${fieldLabel}` : "Review guidance";
  };
  // A deliberately chosen guided route exports only from recorded readings or
  // explicitly accepted presets; direct stage navigation must not bypass it.
  const recordedValuePhrase = (fieldIds: readonly string[]): string =>
    `reading${fieldIds.length > 1 ? "s" : ""} for ${fieldIds
      .map((fieldId) => captureFieldLabel(recipe.name, fieldId, starterOrigin?.entryId)).join(", ")}`;
  const routeBlocker = (): StageBlocker | null =>
    guidedCaptureStageBlocker(measurementCapture, recipe.name, starterOrigin?.entryId);
  /** A complete guided route whose draft no longer holds a selected reading. */
  const unappliedRecordedValues = (): StageBlocker | null => {
    if (measurementRoute !== "guided" || routeBlocker() !== null) return null;
    const fieldIds = recordedValuesNotInDesign(measurementCapture!, recipe.name, designHolds);
    return fieldIds.length === 0 ? null : {
      message: `Your pattern is not using your ${recordedValuePhrase(fieldIds)}. Choose “Use recorded values”.`,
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
        return `Save the style so it holds your ${recordedValuePhrase(fieldIds)}.`;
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
      : `Before review, use your ${recordedValuePhrase(fieldIds)} and save the style, ` +
        "or choose “Back to standard editor”.";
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
  /** The single-size files could be made, review marks aside. */
  const selectedSizeFilesReady = (): boolean => baseDesignValid()
    && guidedCaptureBlocker() === null
    && fittedSelectedSizeClearanceValid()
    && (customOneSizeStyle()
      ? gradePlanSelectedLabel === null ? semanticSizeReady(0) : gradePlanOutputBaseIsSaved() && gradePlanApproved()
        && selectedGradePlanSize()?.ready === true
        && selectedGradePlanSize()?.poms.every((pom) => pom.exceptionReason === null) === true
      : semanticSizeReady(selectedOutputStep()));
  const canExport = (): boolean => styleReviewed && checkReviewed && selectedSizeFilesReady();
  /** The all-size files could be made, review marks aside. */
  const runFilesReady = (): boolean => baseDesignValid()
    && guidedCaptureBlocker() === null
    && fittedRunClearanceValid()
    && (customOneSizeStyle()
      ? gradePlanOutputBaseIsSaved() && gradePlanApproved() && currentGradePlanRun().wholeRunReady
      : semanticRunReady());
  const canExportRun = (): boolean => styleReviewed && checkReviewed && runFilesReady();
  /** Entering Export never depends on the size picked there, so its tab and Next
   * always lead somewhere. Each file keeps `canExport()` or `canExportRun()`. */
  const canEnterExport = (): boolean => canExport()
    || (styleReviewed && checkReviewed && designValid() && guidedCaptureBlocker() === null);
  const markerSelectionBlocked = (): boolean => customOneSizeStyle()
    ? !canExportRun()
    : recipe.name === "fitted" && !fittedRunClearanceValid();
  const markerAvailabilityTitle = (): string => recipe.name === "fitted" && !customOneSizeStyle()
    && !fittedRunClearanceValid()
      ? fittedRunClearanceNotes()[0]!.text
    : !customOneSizeStyle()
      ? gradedMarkerAvailabilityTitle(false)
    : canExportRun()
      ? "Fabric estimate for one garment in each size."
      : !gradePlanOutputBaseIsSaved() && gradePlanState?.plan ? SIZE_PLAN_SAVE_NOTE
      : gradePlanApproved()
        ? "Every size must be ready first."
        : gradedMarkerAvailabilityTitle(true, false);
  /** A refused Tee value, as the band says it when it stands in for the field: Length out of
   * its range names the range end and the way back; every other refusal keeps its words. */
  const teeBandRefusal = (field: string, message: string): string => {
    if (field !== "length" || !Number.isFinite(measurements.length)) return message;
    const { min, max } = lengthRange();
    if (measurements.length > max) return `Length can't go past ${max} cm. Type a shorter length.`;
    if (measurements.length < min) return `Length can't go below ${min} cm. Type a longer length.`;
    return message;
  };
  /** An unusual Tee value, named with its number and the usual adult range it is outside. */
  const teeBandUnusual = (field: keyof Measurements): string => {
    const note = plausibilityChecks(measurements, activeGuidanceFields()).find((candidate) => candidate.field === field)!;
    const bound = MEASUREMENT_BOUNDS[field];
    if (field !== "length" || !bound) return note.text;
    const longer = measurements.length > bound.max;
    return `Length is ${measurements.length} cm, ${longer ? "longer" : "shorter"} than the usual ${bound.min}–${bound.max} cm. ` +
      `Check the number.`;
  };
  /** The field's own name, as its row shows it. */
  const fieldScreenName = (field: string): string =>
    root.querySelector(`#controls-panel input[data-field="${field}"], #controls-panel input[data-option="${field}"]`)
      ?.getAttribute("aria-label")
    ?? measurementHelp.measurementHelpFor(recipe.name, field)?.label
    ?? outputName(field);
  /** The fields in the order the measurement panel shows them (M2-1: "panel order"). */
  const inPanelOrder = (ids: readonly string[]): string[] => {
    const shown = [...root.querySelectorAll<HTMLInputElement>("#controls-panel input[data-field]")]
      .map((input) => input.dataset.field!);
    const rank = (id: string): number => { const at = shown.indexOf(id); return at < 0 ? shown.length : at; };
    return [...ids].sort((left, right) => rank(left) - rank(right));
  };
  const stageBlocker = (): StageBlocker | undefined => {
    if (journey.step === "start") return undefined;
    if (journey.step === "measure" || journey.step === "refine" || journey.step === "output") {
      const captureBlocker = guidedCaptureBlocker();
      if (captureBlocker) return captureBlocker;
    }
    const error = inputErrors().entries().next().value;
    const implausible = implausibleFields(measurements, activeGuidanceFields())[0];
    const pendingField = FIELDS.find((candidate) => pendingTokens.has(candidate.id));
    if (!error && pendingField) {
      return { message: pendingLine(pendingField, pendingTokens.get(pendingField.id)!), field: pendingField.id, step: "measure" };
    }
    if (error) {
      return { message: recipe.name === "tee" ? teeBandRefusal(error[0], error[1]) : error[1],
        field: error[0], step: correctionStepForField(error[0]) };
    }
    if (implausible) {
      // The Tee's band names the field and its numbers; it stands in for that field's slot.
      // Everywhere else the bar names every field that blocks Continue and the range it needs;
      // its action goes to the first of them in panel order.
      const outside = inPanelOrder(implausibleFields(measurements, activeGuidanceFields()));
      return {
        message: recipe.name === "tee" ? teeBandUnusual(implausible)
          : "One measurement looks unusual. Check the highlighted field.",
        field: recipe.name === "tee" ? implausible : outside[0], step: "measure",
      };
    }
    if (journey.step === "refine" || journey.step === "output") {
      if (!styleReviewed) return { message: STYLE_CONFIRM_NOTE, step: "fit" };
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
      ? ""
      : validityState === "unknown"
        ? "Checking your pattern edits…"
        : "Something needs a change. Use the Fix buttons here.";
    return {
      revisionLabel: `Local draft · ${garmentScreenName()} · change ${designRevision}`,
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
    style: ["#style-fit-host", "#style-host", "#stretch-host", "#swatch-host", "#controls-panel"],
    check: ["#output-panel", "#canvas-inspection", "#guidance-details", "#readiness-details", "#guidance-host", "#readiness-host"],
    export: ["#output-panel", "#export-host", "#readiness-details", "#readiness-host"],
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
    if (canvasTourEnabled) return;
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

  let bandAlertSaid = "";
  /** The band's blocker as last committed: while a Tee field is typed in, the band waits too. */
  let committedBlocker: StageBlocker | undefined;
  let journeyMarkup = "";
  const renderJourney = (): void => {
    const status = readiness();
    const parts: string[] = [];
    const tutorialActive = journey.tutorial.status === "in_progress";
    const liveBlocker = tutorialMaySkipStageBlocker() ? undefined : stageBlocker();
    // Nobody is typing while focus is in the band, so a value changed then is already final.
    const holdBand = typingKey !== null && teeSurfaceStep() && !journeyHost.contains(document.activeElement);
    const blocker = holdBand ? committedBlocker : liveBlocker;
    if (!holdBand) committedBlocker = liveBlocker;
    const previousFocusId = journeyHost.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).id
      : "";
    // Style and Check are reviewed by these named actions, never by arriving.
    const nextLabel: Partial<Record<JourneyStep, string>> = {
      start: "Continue to Measure",
      measure: "Continue to Style",
      fit: "Confirm style and continue",
      refine: "Mark checks reviewed and continue",
    };
    parts.push(journeyBarMarkup(journey.step, status, blocker, {
      tutorialActive,
      checkCount: currentNotes.filter((note) => note.level === "warn").length,
      nextLabel: nextLabel[journey.step],
      correctionLabel: tutorialActive && journey.step === "measure" && measurementRoute === "guided" && blocker?.field
        ? "Review first incomplete field"
        : tutorialActive && journey.step === "refine" && blocker
          ? "Review the first flagged item"
          // On the Tee a band that points at one field names it, on every step.
          : recipe.name === "tee" && blocker?.field !== undefined
            ? `Go to ${fieldScreenName(blocker.field)}`
            : slottedTop() && blocker?.field === "ease" ? "Adjust ease"
              : blocker?.field === "semantic-edit" ? "Review pattern edit"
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
        `<p role="status">Using the values in the editor. Your guided readings are kept.</p></div>`);
    }
    if (journey.step === "start" || (journey.step === "measure" && measurementRoute === "editor")) {
      parts.push(
        `<section class="g03-route-choice" aria-labelledby="g03-route-title">` +
        `<h2 id="g03-route-title">${journey.step === "start" ? `Choose how to begin with ${garmentScreenName()}` : `Review ${garmentScreenName()} measurements`}</h2>` +
        `<p>Type your measurements, or answer them one at a time.</p>` +
        `<button class="journey-secondary-action" id="journey-guided" type="button">Guide my measurements</button>` +
        `</section>`,
      );
    }
    if (journey.step === "measure" && measurementRoute === "guided") {
      parts.push(measurementCapturePanel());
    }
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
    // Unchanged words are not rewritten, so nothing in the band moves or is said again.
    const markup = parts.join("");
    const rewritten = !teeSurfaceStep() || markup !== journeyMarkup || !journeyHost.firstElementChild;
    if (rewritten) journeyHost.innerHTML = markup;
    journeyMarkup = markup;
    const guided = journeyHost.querySelector<HTMLButtonElement>("#journey-guided");
    if (guided) labelGuidedRoute(guided);
    // A bar sentence that is only the pending hint is styled as one (neutral, no error colour).
    journeyHost.querySelector("#journey-blocker")?.toggleAttribute("data-pending", blocker?.field !== undefined
      && inputErrors().size === 0 && pendingTokens.has(blocker.field));
    // Outside the Tee the bar is an alert: it speaks once, when the typed value is committed, not
    // while it is typed, not again for the same words on a later redraw, and not at all when the
    // same words already stand in the on-screen field slot (the slot is then the one voice).
    if (!teeSurfaceStep()) {
      const words = blocker?.message ?? "";
      const alert = journeyHost.querySelector("#journey-blocker");
      const atField = words !== "" && blocker?.field !== undefined && fieldSlotOnScreen(blocker.field)
        && root.querySelector<HTMLElement>(`#error-${blocker.field}`)?.textContent === words;
      if (words !== "" && (typingKey !== null || atField || words === bandAlertSaid)) alert?.removeAttribute("role");
      if (typingKey === null) bandAlertSaid = words;
    }
    // The Tee's field already says it. The bar keeps the words for the disabled button
    // without moving the drawing or announcing them again on every keystroke.
    // An unusual value is flagged in its own field's slot too, so the bar does not repeat it.
    // While typing, the band keeps where it was too; it moves on the commit.
    if (!holdBand) {
      blockerSlotField = teeEditStep() && blocker?.step === journey.step && blocker.field !== undefined
        && (inputErrors().has(blocker.field)
          || implausibleFields(measurements, activeGuidanceFields()).includes(blocker.field as keyof Measurements))
        ? blocker.field : null;
    }
    // Only a slot that can be read where it stands stands in for the band (R1).
    const atField = holdBand ? journeyHost.hasAttribute("data-blocker-at-field")
      : blockerSlotField !== null && fieldSlotOnScreen(blockerSlotField);
    journeyHost.toggleAttribute("data-blocker-at-field", atField);
    // The Tee's check panel lists what blocks beside the drawing; the bar keeps its words unseen.
    const inPanel = teeOutputStep() && !tutorialActive;
    journeyHost.toggleAttribute("data-blocker-in-panel", inPanel);
    if (teeSurfaceStep()) {
      // The Tee speaks through its one polite announcer; the bar never interrupts.
      journeyHost.querySelector("#journey-blocker")?.removeAttribute("role");
      announce("band", atField || inPanel || typingKey !== null ? "" : blocker?.message ?? "");
    }
    // The band's words wait for the commit; the guards never do: a value typed in that is
    // refused keeps Next disabled at once.
    if (holdBand) {
      const nextButton = journeyHost.querySelector<HTMLButtonElement>("#journey-next");
      if (nextButton) nextButton.disabled = liveBlocker !== undefined;
    }
    if ((journey.tutorial.status === "unseen" || journey.tutorial.status === "in_progress") &&
      journey.tutorial.step === "welcome") {
      const next = root.querySelector<HTMLButtonElement>("#journey-next");
      if (next) next.hidden = true;
    }
    if (previousFocusId) {
      const replacement = journeyHost.querySelector<HTMLElement>(`#${previousFocusId}`);
      if (replacement && !replacement.hidden && !replacement.matches(":disabled")) replacement.focus();
      else if (tutorialActive && journey.step === "refine") {
        journeyHost.querySelector<HTMLElement>("#journey-correction")?.focus();
      }
    }
    renderTutorial();
  };
  /** Ends one typed edit: later keystrokes are a new Undo step, and a value typed back is no step. */
  const closeHistoryGesture = (): void => {
    const previous = history.past[history.past.length - 1];
    if (openHistoryGesture !== null && previous && historyPresent && sameSnapshot(previous, historyPresent)) {
      history = { ...history, past: history.past.slice(0, -1) };
      syncHistoryControls();
    }
    openHistoryGesture = null;
  };

  const markOutputDirty = (designChanged = true, persistentOutputChanged = designChanged): void => {
    outputRevision++;
    // A confirmation belongs to the file as it was.
    clearExportResults();
    if (designChanged || persistentOutputChanged) persistentOutputRevision++;
    editedSinceSave ||= designChanged || persistentOutputChanged;
    if (designChanged) {
      if (canvasDrag?.kind === "direct") {
        semanticEditFeedback = "Editing waits for the updated pattern. Start the edit again.";
      }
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
    // A changed Tee carries its logos with the neck seam, inside this same Undo step.
    logo.settle();
    if (customOneSizeStyle() && gradePlanState?.plan?.status === "approved"
      && (gradePlanSelectedLabel !== null || exportSizeEl.options.length > 1)
      && (designChanged || persistentOutputChanged)) syncExportSizes();
    persistJourney();
    if (historyPresent) {
      const next = captureDraftSnapshot();
      if (!sameSnapshot(historyPresent, next)) {
        // A refused entry was never a committed value, so correcting that same field
        // leaves Undo pointing at the last value that was.
        if (historyGesture === null || (historyGesture !== openHistoryGesture && historyGesture !== refusedGesture)) {
          history = recordHistory(history, historyPresent, HISTORY_LIMIT);
        } else history = { ...history, future: [] };
        openHistoryGesture = historyGesture;
        historyPresent = next;
        // "tee:measurement:chest" and "tee:option:id" name the keys inputErrors() uses.
        const [, kind, id] = historyGesture?.split(":") ?? [];
        refusedGesture = id !== undefined && inputErrors().has(kind === "option" ? `option-${id}` : id)
          ? historyGesture : null;
      }
      historyGesture = null;
      rememberReviewMarks();
    }
    if (recoveryTrackingEnabled) {
      if (projectWorkflow) {
        const styleId = projectWorkflow.snapshot.activeStyle.id;
        // A routine write never overwrites a failure that is standing (every garment).
        if (!saveFailureShown()) setSaveStatus("Unsaved changes", "unsaved");
        void projectWorkflow.saveRecovery(styleId, captureRecoveryFile()).then(() => {
          if (projectWorkflow.snapshot.activeStyle.id !== styleId) return;
          // A recovery that now succeeds withdraws its own failure; a draft that is the stored record is saved (D-1).
          if (ownFailureShown("recovery") || (!saveFailureShown() && saveFailure === null && draftEqualsStoredRecord())) showDesignSaveState();
        }).catch((error: unknown) => {
          if (projectWorkflow.snapshot.activeStyle.id !== styleId) return;
          showBackgroundFailure("recovery", projectFailure(error,
            "Recovery save failed · the latest unsaved edits may be lost if the app closes.",
            "Stale project · reload before continuing to save."));
        });
      } else {
        saveRecoveryToStorage(captureRecoveryFile());
      }
    }
    syncHistoryControls();
  };
  /** `advisory` lists the warnings that never stop a file; every other warning does,
   * so it is not offered "Dismiss" (setting it aside would not lift the block). */
  /** A Tee note that a slot on this step already says: the Ease slot's ease note, or a
   * shown field's validation or unusual-value note (what syncMessageSlots puts there). */
  const shownInSlot = (note: Note): boolean => {
    if (note.field === undefined) return false;
    // Shown on this step (scrolling does not matter, so the list never flickers while panning).
    const displayed = (element: Element | null): boolean => element !== null
      && (typeof (element as HTMLElement).checkVisibility === "function"
        ? (element as HTMLElement).checkVisibility() : element.closest("[hidden]") === null);
    // An option's note names it as option-<id>; its input carries the bare id.
    const bare = note.field.startsWith("option-") ? note.field.slice("option-".length) : note.field;
    const lookup = (): HTMLInputElement | null => root.querySelector<HTMLInputElement>(
      `#controls-panel input[data-field="${note.field}"], #controls-panel input[data-option="${bare}"]`);
    if (slottedTop()) {
      const input = lookup();
      if (!input || !displayed(input)) return false;
      const slot = root.querySelector<HTMLElement>(`#error-${input.dataset.field ?? `option-${input.dataset.option}`}`);
      return slot !== null && slot.textContent === note.text;
    }
    if (note.field === "ease") return displayed(root.querySelector("#ease-slot"));
    const input = lookup();
    if (!input || !displayed(input)) return false;
    const key = input.dataset.field ?? `option-${input.dataset.option}`;
    return note.text === inputErrors().get(key)
      || plausibilityChecks(measurements, activeGuidanceFields()).some((unusual) => unusual.text === note.text);
  };
  /** A slotted top's shoulder note names an Ease fix only where this garment's Ease field
   * accepts it (a template such as Low-ease polo allows only 3–6 cm). */
  const enterableShoulderFix = (note: Note): Note => {
    if (note.field !== "shoulderWidth") return note;
    const fix = /, or Ease to at least (-?\d+(?:\.\d+)?) cm\.$/.exec(note.text);
    if (!fix || starterControlError(activeStarterEntry()?.entryId ?? null, "ease", Number(fix[1])) === null) return note;
    return { ...note, text: note.text.slice(0, fix.index) + "." };
  };
  const renderGuidance = (given: readonly Note[], givenAdvisory: ReadonlySet<Note> = new Set()): void => {
    const slottedNotes = slottedTop() ? new Map(given.map((note) => [note, enterableShoulderFix(note)])) : null;
    const notes = slottedNotes ? given.map((note) => slottedNotes.get(note)!) : given;
    const advisory = slottedNotes
      ? new Set([...givenAdvisory].map((note) => slottedNotes.get(note) ?? note)) : givenAdvisory;
    currentNotes = notes;
    currentBlockingNotes = new Set(notes.filter((note) => note.level === "warn" && !advisory.has(note)));
    // A field set aside while its note was only advice cannot stay set aside once the note blocks.
    for (const note of currentBlockingNotes) if (note.field !== undefined) ignoredGuidance.delete(note.field);
    // While a Tee field is typed in, the list waits for the commit like every slot does.
    if (recipe.name === "tee" && typingKey !== null) return;
    // The slotted tops' slots speak first, so the list can leave out what they say.
    if (slottedTop()) syncMessageSlots();
    // On the Tee a note already said in a slot on this step is not listed again.
    const listedNotes = recipe.name === "tee" || slottedTop() ? notes.filter((note) => !shownInSlot(note)) : notes;
    guidanceHost.innerHTML = guidanceMarkup(listedNotes, ignoredGuidance, currentBlockingNotes, Object.fromEntries(
      [...FIELDS, ...activeOptionDefinitions()].map((item) => [item.id, item.label])));
    const warnings = notes.filter((note) => note.level === "warn").length;
    if (teeEditStep() && inputErrors().size > 0) return;
    // On the Tee each note already stands at its field; this list is opened on request.
    const listed = listedNotes.filter((note) => note.level !== "ok").length;
    const summary = recipe.name === "tee" || slottedTop() ? `More suggestions (${listed})`
      : warnings ? `⚠ ${warnings} to review · Guidance` : "Guidance & material advice";
    const shown = root.querySelector<HTMLElement>("#guidance-details summary")!;
    if (shown.textContent !== summary) shown.textContent = summary;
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
  // Every garment, on every step above 760 px, draws on one surface that holds its camera:
  // only a view or step change, Fit, zoom, pan or a window resize moves it.
  // A zoom keeps the held camera, scaled; Fit, a resize or a new view take another.
  const draftingSurfaceActive = (): boolean => (view === "pattern" || view === "body") && window.innerWidth > 760;
  const draftingSurfaceKey = (): string => JSON.stringify([projectWorkflow?.snapshot.activeStyle.id ?? "",
    recipe.name, journey.step, measurementRoute, view, previewActive, bodyCroquisView, bodyFigureOn, patternKeyOpen,
    selectedOutputStep()]);
  const surfaceAnchor = (): DrawingAnchor => view === "pattern" && !previewActive ? "origin" : "centre";
  /** `grid` is where the grid starts; a new camera puts it at the scroll origin. */
  let draftingCamera: {
    readonly key: string; readonly frames: readonly DrawingFrame[]; readonly width: number; readonly height: number;
    readonly grid: Point;
  } | null = null;
  /** True while the drawing on screen still belongs to this view and step. */
  const lastDrawingHeld = (): boolean => draftingSurfaceActive() && journey.step !== "start"
    && canvasHost.querySelector<HTMLElement>("#canvas-inspection")?.dataset.surfaceKey === draftingSurfaceKey();
  /** The Garment step is on the surface too, so a dragged hem never re-frames the drawing. */
  const cameraHoldActive = (): boolean => draftingSurfaceActive();
  type SizedDrawing = { readonly svg: SVGSVGElement; readonly width: number; readonly columnWidth: number };
  const holdDraftingCamera = (viewport: HTMLElement, content: HTMLElement, sized: readonly SizedDrawing[]): void => {
    if (!cameraHoldActive()) return;
    const key = draftingSurfaceKey();
    const anchor = surfaceAnchor();
    const held = draftingCamera?.key === key && draftingCamera.frames.length === sized.length ? draftingCamera : null;
    const frames = held?.frames ?? sized.map(({ svg, width, columnWidth }) =>
      frameDrawing(viewBoxOf(svg), width, svg.parentElement!.clientWidth || columnWidth, anchor));
    const placements = sized.map(({ svg }, index) => placeDrawing(viewBoxOf(svg), frames[index]!, anchor));
    // A drawing that outgrew its held place above or to the left could never be scrolled to.
    const shift = reachableShift(placements);
    viewport.style.setProperty("--drafting-grid-x", `${held?.grid.x ?? 0}px`);
    viewport.style.setProperty("--drafting-grid-y", `${held?.grid.y ?? 0}px`);
    sized.forEach(({ svg }, index) => {
      const at = placements[index]!;
      svg.style.width = `${at.width}px`;
      svg.style.height = `${at.height}px`;
      svg.style.marginTop = `${at.top + shift.y}px`;
      svg.style.marginRight = "0px";
      svg.style.marginBottom = "0px";
      svg.style.marginLeft = `${at.left + shift.x}px`;
      svg.style.alignSelf = "flex-start";
      svg.style.justifySelf = "start";
      svg.style.flex = "none";
    });
    if (held) {
      // A drawing that shrinks must not pull the panned area, and the grid, along.
      if (held.width > 0) content.style.width = `${held.width}px`;
      if (held.height > 0) content.style.minHeight = `${held.height}px`;
    } else if (viewport.clientWidth > 0) {
      // A hidden pane has no size yet; its camera is taken when it is first shown.
      // A held height left from an earlier, larger camera must not be measured again.
      content.style.minHeight = "";
      draftingCamera = { key, frames, width: content.offsetWidth, height: content.offsetHeight, grid: { x: 0, y: 0 } };
    }
  };
  /** Zoom the picture on screen instead of fitting again: drawing and grid by one ratio,
   * about the middle of the viewport. False when no camera is held for what is shown. */
  const zoomDraftingCamera = (previousZoom: number): boolean => {
    const viewport = root.querySelector<HTMLElement>("#inspection-viewport");
    const camera = draftingCamera;
    if (!viewport || !camera || !cameraHoldActive() || camera.key !== draftingSurfaceKey()) return false;
    const svgs = [...viewport.querySelectorAll<SVGSVGElement>("svg.inspection-svg")];
    if (svgs.length !== camera.frames.length) return false;
    const ratio = inspectionZoom / previousZoom;
    const margin = (value: string): number => Number.parseFloat(value) || 0;
    // Where layout puts each drawing before its own offsets, in scrolled coordinates.
    const flowOrigins = (): Point[] => svgs.map((svg) => {
      const rect = svg.getBoundingClientRect();
      const frame = viewport.getBoundingClientRect();
      return rect.width > 0 ? {
        x: rect.left - frame.left + viewport.scrollLeft - margin(svg.style.marginLeft),
        y: rect.top - frame.top + viewport.scrollTop - margin(svg.style.marginTop),
      } : { x: 0, y: 0 };
    });
    const before = flowOrigins();
    const shown = svgs.map((svg, index) => ({
      x: before[index]!.x + margin(svg.style.marginLeft), y: before[index]!.y + margin(svg.style.marginTop),
    }));
    // A figure's name above it does not scale; leave it room rather than start above the origin.
    const zoom = zoomAbout(ratio, { x: viewport.scrollLeft, y: viewport.scrollTop },
      { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 },
      { x: 0, y: Math.max(0, ...before.map((origin, index) => origin.y - ratio * shown[index]!.y)) });
    const framesFrom = (origins: readonly Point[]): DrawingFrame[] => camera.frames.map((frame, index) =>
      frameAt(viewBoxOf(svgs[index]!), frame.k * ratio, {
        left: ratio * shown[index]!.x + zoom.shift.x - origins[index]!.x,
        top: ratio * shown[index]!.y + zoom.shift.y - origins[index]!.y,
      }, surfaceAnchor()));
    draftingCamera = {
      key: camera.key, frames: framesFrom(before),
      width: Math.max(ratio * camera.width + zoom.shift.x, zoom.scroll.x + viewport.clientWidth),
      height: Math.max(ratio * camera.height + zoom.shift.y, zoom.scroll.y + viewport.clientHeight),
      grid: { x: ratio * camera.grid.x + zoom.shift.x, y: ratio * camera.grid.y + zoom.shift.y },
    };
    applyInspectionPresentation();
    // Two figures share the width, so their columns move with it; place them from where they now are.
    draftingCamera = { ...draftingCamera, frames: framesFrom(flowOrigins()) };
    applyInspectionPresentation();
    viewport.scrollLeft = zoom.scroll.x;
    viewport.scrollTop = zoom.scroll.y;
    return true;
  };
  const showZoom = (output: HTMLOutputElement | null): void => {
    const label = `${Math.round(inspectionZoom * 100)}%`;
    if (output && output.textContent !== label) output.textContent = label;
  };
  // Direct manipulation on the shared drafting surface: the selected piece's corners and curve controls are
  // handles drawn in that piece's own cm space. A finished gesture is one semantic operation (one Undo step).
  /** The drawn pieces' own groups, apart from the screen overlays that sit beside them. */
  const PIECE_GROUPS = ":scope > g[transform]:not([data-direct-handles]):not([data-seam-marks]):not([data-artwork-layer])";
  /** The seams of one piece of the drawn block, and for each plain seam that differs the one repair (or why none). */
  const seamsOf = (roleId: string): { pairs: SeamPair[]; refusals: Map<number, string> } => {
    const pairs = seamPairsForPiece(drawnBlock!, roleId); // only asked for the piece of a drawn block
    const refusals = new Map<number, string>();
    for (const pair of pairs) {
      if (pair.kind !== "plain" || pair.status !== "differs") continue;
      const plan = planSeamMatch(drawnBlock!, pair, (id) => seamHandlesOf(id));
      if (!plan.ok) refusals.set(pair.number, plan.reason);
    }
    return { pairs, refusals };
  };
  const seamHandlesOf = (roleId: string): Handle[] =>
    drawnBlock?.roles[roleId] ? directHandlesFor({ roleId, piece: drawnBlock.roles[roleId]! }) : [];
  /** The selected piece of the drawing on Pattern, whether or not it can be edited right now. */
  const directPieceTarget = (): { readonly roleId: string; readonly piece: Piece; readonly index: number } | null => {
    if (view !== "pattern" || previewActive || journey.step === "start" || !drawnBlock || inputErrors().size > 0) return null;
    const roles = drawnBlock.roles;
    const roleId = Object.keys(roles).find((id) => roles[id]!.name === selectedPieceName);
    const index = drawnPieces().findIndex((piece) => piece.name === selectedPieceName);
    return roleId && index >= 0 ? { roleId, piece: roles[roleId]!, index } : null;
  };
  /** The same piece, only while its edits can be taken (the source is checked and nothing is waiting on review). */
  const directHandleTarget = (): ReturnType<typeof directPieceTarget> => semanticEditCanMutate() ? directPieceTarget() : null;
  const dartTipIds = (piece: Piece, handles: readonly Handle[]): ReadonlySet<string> => {
    const tips = dartTips(piece);
    return new Set(handles.filter((handle) => handle.kind === "vertex" && tips.some((tip) => tip.edgeIndex === handle.edge)).map((handle) => handle.id));
  };
  const patternEdgeName = plainPatternName;
  const directHandleLabel = (piece: Piece, handle: Handle): string => {
    const plain = patternEdgeName;
    const count = piece.edges.length;
    const lock = handleAxisLock(piece, handle);
    const nudge = lock.x ? " Move along the fold with Up and Down. Each step is 0.1 cm; Shift makes it 1 cm."
      : " Arrow keys move it 0.1 cm; Shift moves 1 cm.";
    const tip = handle.kind === "vertex" ? dartTips(piece).find((candidate) => candidate.edgeIndex === handle.edge) : undefined;
    if (tip) return `Move the dart's tip: now ${dartWords(tip)}. The mouth stays where it is.${nudge}`;
    const edge = piece.edges[handle.edge]!;
    const position = ` Position ${handle.pos.x.toFixed(2)}, ${handle.pos.y.toFixed(2)} cm on the piece.`;
    return handle.kind === "vertex"
      ? `Move the corner where ${plain(piece.edges[(handle.edge - 1 + count) % count]!.name)} meets ${plain(edge.name)}.${position}${nudge}`
      : `Shape the ${handle.id.endsWith("/1") ? "start" : "end"} of the ${plain(edge.name)} curve.${position}${nudge}`;
  };
  const directHandlesFor = (target: { readonly roleId: string; readonly piece: Piece }): Handle[] =>
    semanticEditorHandles(recipe.name, block({ [target.roleId]: target.piece }, []), target.roleId);
  // The middle of each free edge is a target that slides the whole edge in or out, square to its own line.
  const directEdgesFor = (target: { readonly roleId: string; readonly piece: Piece }): { index: number; at: Point; label: string }[] =>
    target.piece.edges.flatMap((edge, index) => {
      const { at, normal } = edgeMiddle(target.piece, index);
      if (!normal || (target.piece.onFold && foldEdgeName(edge.name))) return [];
      return [{ index, at, label: `Move the ${patternEdgeName(edge.name)} edge in or out. Arrow keys move it 0.1 cm; Shift moves 1 cm.` }];
    });
  /** The one edit panel under the drawing: status, the reasons an edit or its files are paused, Undo, Redo, Clear,
   * Update, and every handle's exact position for keyboard and assistive-technology use. */
  let topologyPanelOpen = false;
  let editMoreOpen = false;
  const editPanelHtml = (target: { readonly roleId: string; readonly piece: Piece } | null): string => {
    const state = currentSemanticState(true);
    const evaluation = state?.evaluation ?? null;
    const status = state?.source.status === "checking" ? "checking"
      : state?.source.status === "failed" ? "failed"
        : evaluation?.status === "rebase-required" ? "rebase-required"
          : evaluation?.status === "blocked" ? "blocked" : "ready";
    const mutable = semanticEditCanMutate();
    const issues: readonly SemanticEditIssue[] = evaluation ? evaluation.issues
      : state?.source.status === "failed"
        ? [{ code: "invalid-source", recipeId: recipe.name, message: state.source.error! }] : [];
    const hint = semanticEditorHintMarkup(issues, {
      status,
      canUndo: mutable && (semanticEdits?.past.length ?? 0) > 0,
      canRedo: mutable && (semanticEdits?.future.length ?? 0) > 0,
      canRebase: evaluation?.status === "rebase-required" && state?.source.status === "ready",
      hasEdits: semanticEdits !== null,
      feedback: semanticEditFeedback,
    });
    const seamSet = target ? seamsOf(target.roleId) : null;
    const seams = seamSet ? seamLegendMarkup(seamSet.pairs, {
      canEdit: mutable, refusals: seamSet.refusals, pieceName: (roleId) => drawnBlock?.roles[roleId]?.name ?? plainPatternName(roleId),
    }) : "";
    const curved = target ? target.piece.edges.flatMap((edge, index) => edge.kind === "curve"
      ? [{ index, name: edge.name, flat: straightenEdgeMoves(target.piece, directHandlesFor(target), index).length === 0 }] : []) : [];
    const shapes = edgeShapesMarkup(curved, mutable);
    const topology = target && drawnBlock
      ? topologyPanelMarkup({ block: drawnBlock, roleId: target.roleId, canEdit: mutable }).replace("<details ", topologyPanelOpen ? "<details open " : "<details ") : "";
    const positions = target
      ? `<details data-editor-positions><summary>Type exact positions</summary>${editorHandleControlsMarkup(directHandlesFor(target), dartTipIds(target.piece, directHandlesFor(target)))}</details>` : "";
    // The seams stay in view; the rest of the ways to shape the piece wait behind one quiet control.
    const more = shapes + topology + positions === "" ? "" :
      `<details class="edit-more" data-edit-more${editMoreOpen ? " open" : ""}><summary>More ways to shape this piece</summary>${shapes}${topology}${positions}</details>`;
    const note = artworkNote ? `<p class="artwork-note" role="status" data-artwork-note>${escapeUiText(artworkNote)}</p>` : "";
    return `<section id="pattern-edit-panel" class="direct-edit-bar" tabindex="-1" aria-label="Pattern edits">${hint}${note}${seams}${more}</section>`;
  };
  const mountDirectHandles = (svg: SVGSVGElement, content: HTMLElement): void => {
    svg.querySelector(":scope > [data-direct-handles]")?.remove();
    svg.querySelectorAll(":scope > [data-seam-marks]").forEach((marks) => marks.remove());
    content.querySelector("#pattern-edit-panel")?.remove();
    if (view !== "pattern" || previewActive || journey.step === "start" || inputErrors().size > 0) return;
    mountArtworkLayers(svg);
    // Export reads the pattern; it does not edit it, and the drawing keeps the room.
    if (journey.step === "output") return;
    const piece = directPieceTarget();
    const target = piece && directHandleTarget();
    const transform = svg.querySelectorAll(PIECE_GROUPS)[target?.index ?? -1]?.getAttribute("transform");
    if (piece && drawnBlock) {
      // The numbered, colour-matched seam marks of the selected piece, on both of each seam's sides.
      const groups = svg.querySelectorAll<SVGGElement>(PIECE_GROUPS);
      const byRole = new Map<string, { transform: string; marks: { number: number; slot: number; d: string; at: Point }[] }>();
      for (const pair of seamsOf(piece.roleId).pairs) {
        for (const side of [pair.mine, pair.partner]) {
          for (const { roleId, edge } of seamSideEdges(drawnBlock, side)) {
            const pieceOfEdge = drawnBlock.roles[roleId]!;
            const group = groups[drawnPieces().findIndex((candidate) => candidate.name === pieceOfEdge.name)];
            const placed = group?.getAttribute("transform");
            if (!placed) continue;
            const at = edgeMiddle(pieceOfEdge, pieceOfEdge.edges.indexOf(edge)).at;
            const entry = byRole.get(roleId) ?? { transform: placed, marks: [] };
            entry.marks.push({ number: pair.number, slot: seamColourSlot(pair.number), d: edgePath(edge), at });
            byRole.set(roleId, entry);
          }
        }
      }
      if (byRole.size > 0) svg.insertAdjacentHTML("beforeend", renderSeamMarks([...byRole.values()]));
    }
    if (target && transform) {
      svg.insertAdjacentHTML("beforeend", renderDirectHandles(
        target.piece, directHandlesFor(target), selectedId, activeCanvasPalette(screenTheme),
        (handle) => directHandleLabel(target.piece, handle), transform, directEdgesFor(target), dartTipIds(target.piece, directHandlesFor(target))));
    }
    // Under the drawing, so its status, seam list and refusals never push the drawing down or out of the viewport.
    content.insertAdjacentHTML("beforeend", editPanelHtml(piece));
    syncRangeIndicators();
  };
  const applyInspectionPresentation = (): void => {
    const section = root.querySelector<HTMLElement>("#canvas-inspection");
    const viewport = root.querySelector<HTMLElement>("#inspection-viewport");
    const content = root.querySelector<HTMLElement>(previewActive ? "#garment-host" : "#analysis-host");
    if (section && viewport) {
      section.toggleAttribute("data-drafting-surface", draftingSurfaceActive());
      // The grid is screen decoration: it follows zoom and pan and states no measured scale.
      viewport.style.setProperty("--drafting-grid", `${24 * inspectionZoom}px`);
    }
    if (!section || !viewport || !content) return;
    const svgs = [...content.querySelectorAll<SVGSVGElement>("svg")];
    const patternKey = content.querySelector<HTMLElement>("#pattern-annotation-key");
    const openKey = patternKeyOpen ? patternKey : null;
    const title = section.querySelector<HTMLElement>("#inspection-title")?.textContent ?? "Canvas";
    svgs.forEach((svg, index) => {
      svg.classList.add("inspection-svg");
      svg.setAttribute("role", svg.querySelector("[data-logo-prompt], [data-logo-mark]") ? "group" : "img");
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
      svg.setAttribute("aria-label", journey.step === "start"
        ? "Pattern pieces. Activate a piece to select it."
        : "Pattern pieces. Activate a piece to open its related measurements.");
      const keyButtons = [...patternKey.querySelectorAll<HTMLButtonElement>(".pattern-piece-key-select")];
      [...svg.querySelectorAll<SVGGElement>(PIECE_GROUPS)].forEach((group, index) => {
        const keyButton = keyButtons[index]!;
        const pieceName = keyButton.dataset.patternPieceName!;
        group.dataset.patternPieceIndex = String(index);
        group.classList.add("pattern-block-control");
        group.setAttribute("tabindex", "0");
        group.setAttribute("role", "button");
        group.setAttribute("aria-label", journey.step === "start"
          ? `Select ${pieceName.toUpperCase()} pattern block`
          : `Open related measurements for ${pieceName.toUpperCase()} pattern block`);
        group.setAttribute("aria-pressed", String(keyButton.getAttribute("aria-pressed") === "true"));
      });
      mountDirectHandles(svg, content);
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
      const pair = svgs.map((svg) => {
        const ratio = inspectionAspectRatio(svg);
        const height = Math.min(Math.max(1, maxHeight - 28), columnWidth / ratio) * inspectionZoom;
        svg.style.width = `${Math.round(height * ratio)}px`;
        svg.style.height = `${Math.round(height)}px`;
        svg.style.maxWidth = "none";
        svg.style.marginInline = "auto";
        return { svg, width: height * ratio, columnWidth };
      });
      holdDraftingCamera(viewport, content, pair);
      showZoom(zoomOutput);
      return;
    }
    const svg = svgs[0];
    const ratio = inspectionAspectRatio(svg);
    const readingKey = openKey ?? content.querySelector<HTMLElement>(".flat-reading");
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
      holdDraftingCamera(viewport, content, [{ svg, width,
        columnWidth: compact ? viewportWidth : Math.max(Math.ceil(graphicColumnWidth), Math.ceil(width)) }]);
      layoutPatternHandles(svg);
      showZoom(zoomOutput);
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
    holdDraftingCamera(viewport, content, [{ svg, width, columnWidth: Math.max(viewportWidth, Math.ceil(width)) }]);
    layoutPatternHandles(svg);
    logo.sizeCanvasLabels(svg);
    showZoom(zoomOutput);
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
    // A refused entry is reported at its field, not a second time over the held drawing.
    // The Tee's Check and Export panel already lists every note beside the drawing.
    // On the Tee every note has a reserved slot beside its field, so nothing is laid
    // over the drawing; the edge highlight still points at the part.
    if (!targetHost || requiredSection.hasAttribute("data-held") || recipe.name === "tee"
      // The Woven shirt gets field slots in M2 but keeps its base on-drawing notes (existing behaviour, unchanged).
      || (slottedTop() && recipe.name !== "woven-shirt")) return;
    // Only a note that blocks is laid over the drawing; advice (artwork, nesting) names no seam or
    // dimension and is set aside from its own list, so it never has a place here.
    const candidates = [...new Map(currentNotes
      .filter((note) => note.level === "warn" && note.field !== undefined && currentBlockingNotes.has(note)
        && !ignoredGuidance.has(note.field))
      .map((note) => [note.field!, note])).values()];
    host.setAttribute("aria-live", "polite");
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
      noteElement.append(copy);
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

  /** Last value each field held while valid and committed: the way back from a bad entry. */
  const restorableValues = new Map<string, string>();
  const rememberRestorable = (input: HTMLInputElement): void => {
    const key = input.dataset.field ?? `option-${input.dataset.option}`;
    if (!input.disabled && input.value.trim() !== "" && !inputErrors().has(key)) restorableValues.set(key, input.value);
  };
  /** Offered only beside a Tee field that is currently refused; nothing is restored unasked. */
  const syncFieldRestore = (key: string, invalid: boolean): void => {
    const button = root.querySelector<HTMLButtonElement>(`button[data-restore-field="${key}"]`);
    if (!button) return;
    const value = restorableValues.get(key);
    button.hidden = !invalid || value === undefined;
    button.textContent = value === undefined ? "" : `Restore ${value} cm`;
  };

  /** Keep each boundary rail truthful after typing, a +/- action, a garment
   * switch, or a redraw. The input stays the source of truth; the rail is a
   * visual/accessibility projection of its declared range. */
  const syncRangeIndicators = (): void => {
    // M2-6: text still being typed is a hint, never a refusal: its field carries no red border.
    root.querySelectorAll<HTMLInputElement>("input[data-field]").forEach((input) => {
      input.toggleAttribute("data-entry-pending", pendingTokens.has(input.dataset.field!));
    });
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
      const rangeText = control.closest("label")?.querySelector<HTMLElement>("[data-range-text]");
      if (rangeText) rangeText.textContent = teeRangeText(min!, max!, control.dataset.rangeUnit!);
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

  // ---- Tee Check and Export: one list of what blocks a file -------------------
  type OutputProblem = OutputItem & { readonly run: () => void; readonly runSecondary?: () => void };
  const outputPanel = root.querySelector<HTMLElement>("#output-panel")!;
  const outputTitle = root.querySelector<HTMLElement>("#output-title")!;
  const outputVerdictLine = root.querySelector<HTMLElement>("#output-verdict")!;
  const outputBody = root.querySelector<HTMLElement>("#output-body")!;
  let outputProblemsShown: readonly OutputProblem[] = [];
  let outputAdviceShown: readonly OutputProblem[] = [];
  let outputBodyShown = "";
  let renderFailure: string | null = null;
  /** The Tee shows its pattern where other garments show the Check view. */
  let checkViewSetAside = false;

  const outputName = (field: string): string => outputTargetName(field, Object.fromEntries(
    [...FIELDS, ...activeOptionDefinitions()].map((item) => [item.id, item.label])));
  const focusIn = (selector: string): void => root.querySelector<HTMLElement>(selector)?.focus();
  const openStyleReview = (): void => {
    setStep("fit");
    focusIn("#journey-next");
  };
  const openMeasure = (): void => {
    setStep("measure");
    focusIn('#controls-panel input[data-field]');
  };
  const openGradePlan = (): void => {
    setStep("fit");
    const heading = root.querySelector<HTMLElement>("#grade-plan-title");
    heading?.setAttribute("tabindex", "-1");
    heading?.focus();
  };
  const openCorrection = (field: string): void => {
    if (field === "semantic-edit") {
      setView("pattern");
      focusIn("#pattern-edit-panel");
    } else if (measurementRoute === "guided" && correctionStepForField(field) === "measure") {
      setStep("measure");
      focusGuidedCaptureField(field);
    } else focusGuidanceField(field);
  };
  let pendingExportFocus: string | null = null;
  /** A control inside a closed disclosure is shown before it takes focus. */
  const focusExportControl = (selector: string): void => {
    const control = root.querySelector<HTMLElement>(selector);
    for (let details = control?.closest("details"); details; details = details.parentElement?.closest("details")) {
      details.open = true;
    }
    control?.focus();
  };
  /** Export-only controls open on Export. Before the checks are marked reviewed
   * the review button is the next thing to do, and the control follows it. */
  const openExportControl = (selector: string): void => {
    if (journey.step !== "output" && !canEnterExport()) {
      pendingExportFocus = selector;
      root.querySelector<HTMLElement>("#journey-next")?.focus({ focusVisible: true } as FocusOptions);
      return;
    }
    if (journey.step !== "output") setStep("output");
    focusExportControl(selector);
  };
  const fieldProblem = (field: string | undefined, text: string): OutputProblem => field === undefined
    ? { text, action: "Review Measure", run: openMeasure }
    : { text, action: field === "ease" ? "Adjust ease" : `Fix ${outputName(field)}`, run: () => openCorrection(field) };

  const openNecklineReset = (): void => {
    setStep("fit");
    focusIn('[data-reset-option="teeScoopNeckDropCm"]');
  };
  /** The files the size picker applies to; `canExport()` guards each of them. */
  const SELECTED_SIZE_BUTTONS: ReadonlySet<string> = new Set(["export-pdf", "export-a0", "export-svg", "export-dxf",
    "export-tee-selected-techpack", "export-tee-neckband"]);
  /** Why the picked size makes no single-size file, if the size itself is why. */
  const selectedSizeRefusal = (): string => {
    const cannot = (label: string, reason: string): string =>
      `Size ${label} cannot be made yet: ${reason.startsWith(`${label}: `) ? reason.slice(label.length + 2) : reason}`;
    if (!customOneSizeStyle()) {
      if (fittedSelectedSizeClearanceValid()) return "";
      const note = fittedDartClearanceNotesAt(gradeMeasurements(measurements, recipe.grade, selectedOutputStep()))[0]!;
      return cannot(selectedSizeLabel(recipe.sizes, selectedOutputStep()), note.text);
    }
    if (gradePlanSelectedLabel === null) return "";
    const size = selectedGradePlanSize();
    if (!size) return SIZE_REMOVED_NOTE;
    if (!size.ready) return cannot(size.label, size.issues[0]!);
    return size.poms.some((pom) => pom.exceptionReason !== null) ? selectedSizeExceptionNote(size.label) : "";
  };
  /** Said on a Check row whose button leads to a control on Export. */
  const waitsForReview = (): { note?: string } => journey.step === "refine" && !checkReviewed
    ? { note: "Opens on Export after you mark the checks reviewed." } : {};
  /** The size-set list judges the whole set, where a size with a "not applicable"
   * measurement passes. It must not also read as ready for its own files. */
  const sizeRunMarkup = (): string => {
    const run = currentGradePlanRun();
    const saved = gradePlanOutputBaseIsSaved();
    const markup = gradePlanRunMarkup(run, saved, !!gradePlanState?.plan, starterOrigin?.entryId ?? null);
    return run.sizes.reduce((shown, size) => {
      if (!saved || !size.ready || size.poms.every((pom) => pom.exceptionReason === null)) return shown;
      const opening = `<summary>${escapeUiText(size.label)} — `;
      const start = shown.indexOf(opening);
      if (start < 0) return shown;
      const end = shown.indexOf("</summary>", start);
      return `${shown.slice(0, start + opening.length)}no single-size files${shown.slice(end)}`;
    }, markup);
  };

  /** Every reason a file cannot be made, read from the conditions the export
   * guards use. `noted` collects the guidance wording already shown as a block. */
  const outputProblems = (noted: Set<string> = new Set()): OutputProblem[] => {
    const problems: OutputProblem[] = [];
    if (renderFailure !== null) {
      return [{ text: renderFailure, action: "Review Measure", run: openMeasure }];
    }
    const guided = guidedCaptureBlocker();
    if (guided) {
      noted.add(guided.message);
      problems.push(unappliedRecordedValues()
        ? { text: guided.message, action: "Use recorded values", run: useRecordedValues }
        : { text: guided.message, action: "Fix guided readings", run: () => {
          setStep("measure");
          if (guided.field) focusGuidedCaptureField(guided.field);
        } });
    }
    const errors = inputErrors();
    errors.forEach((error, field) => {
      noted.add(error);
      problems.push(fieldProblem(field, error));
    });
    if (errors.size === 0) {
      try {
        const warnings = guideCurrentRecipe(measurements, recipeOptions()).filter((note) => note.level === "warn");
        for (const note of warnings) {
          noted.add(note.text);
          const problem = fieldProblem(note.field, note.text);
          // One sentence is one row, however many fields it names.
          const same = problems.findIndex((shown) => shown.text === problem.text);
          if (same < 0) problems.push(problem);
          // Only taking one neckline off clears the two-neckline conflict.
          else if (hasConflictingTeeNecklineOptions(recipeOptions())) {
            problems[same] = { ...problem, ...problems[same]!, action: "Fix neckline", run: openNecklineReset };
          }
        }
        for (const check of garmentReportForCurrentStyle(recipe).checks.filter((item) => !item.ok)) {
          noted.add(`${check.name}: ${check.detail}`);
          // The sleeve-cap guidance row already says this; the check stays listed below.
          if (check.name === "Sleeve-cap ease"
            && warnings.some((note) => note.field === "bicep" && /armhole/i.test(note.text))) continue;
          problems.push(fieldProblem(CHECK_FIELDS[check.name], `${check.name}: ${checkDetailText(check.detail)}`));
        }
        if (semanticEdits !== null) {
          for (const issue of semanticOutputIssues()) noted.add(issue.message);
          for (const note of editIssueNotes(semanticOutputIssues())) {
            noted.add(note.text);
            problems.push(fieldProblem("semantic-edit", note.text));
          }
        }
        if (problems.length === 0 && !semanticRunReady()) {
          // Only saved pattern edits can leave the run unready, so the row always leads to them.
          problems.push(fieldProblem("semantic-edit", "One size in the set is not ready. Review your pattern edits."));
        }
      } catch (error) {
        console.error(error);
        problems.push(fieldProblem(undefined, "This garment cannot be drawn with these values. Check your measurements."));
      }
    }
    if (!styleReviewed) {
      problems.push({ text: STYLE_CONFIRM_NOTE,
        action: "Review Style", run: openStyleReview });
    }
    if (problems.length > 0) return problems;
    let selectedReady = true;
    if (customOneSizeStyle()) {
      selectedReady = gradePlanSelectedLabel === null ? semanticSizeReady(0)
        : gradePlanOutputBaseIsSaved() && gradePlanApproved() && selectedGradePlanSize()?.ready === true
          && selectedGradePlanSize()?.poms.every((pom) => pom.exceptionReason === null) === true;
      if (!selectedReady) {
        problems.push({ text: selectedSizeRefusal(), selectedSize: true,
          files: "PDF, A0, SVG, DXF, Tech Pack for this size, Neckband SVG",
          action: "Choose another size", run: () => openExportControl("#export-size"),
          secondary: "Review size plan", runSecondary: openGradePlan, ...waitsForReview() });
      }
      // The all-size files ignore the size picker, so they are judged on their own.
      if (!(gradePlanOutputBaseIsSaved() && gradePlanApproved() && currentGradePlanRun().wholeRunReady)) {
        const text = !gradePlanOutputBaseIsSaved() && gradePlanState?.plan ? SIZE_PLAN_SAVE_NOTE
          : !gradePlanApproved() ? "All-size files need a size plan you have approved."
          : "All-size files need every size in your size plan to be ready.";
        problems.push({ text, files: "Tech Pack for all sizes, Projector", action: "Review size plan", run: openGradePlan });
      }
    }
    // Limits on single files, found here so they show before the review mark too.
    const designReady = selectedReady && problems.every((problem) => problem.files !== undefined)
      && inputErrors().size === 0;
    if (hasSelectedSizeVBandControls()) {
      const band = hasActiveVBand() || hasActiveFittedScoopNeckband(recipe, recipeOptions());
      const files = band ? "Neckband SVG, Tech Pack for this size" : "Neckband SVG";
      const error = validateTeeNeckbandInputs() || (band && designReady ? teeNeckbandGeometryError() : "");
      if (error !== "") {
        problems.push({ text: error, files, action: "Fix neckband settings",
          run: () => openExportControl("[data-tee-neckband-option]"), ...waitsForReview() });
      }
    }
    if (designReady) {
      try {
        const a0 = a0ExportStatus(a0OversizedPieceNames(exportPieces(), exportAllowances()),
          recipeA0OverflowEnabled(recipe, recipeOptions()));
        if (a0.disabled) {
          problems.push({ text: a0.title!, files: "A0", action: "Use the tiled PDF",
            run: () => openExportControl("#export-pdf"), ...waitsForReview() });
        }
      } catch {
        // A size that cannot be drafted is already named by the guards above.
      }
    }
    return problems;
  };

  const outputAdvice = (noted: ReadonlySet<string>): { advice: OutputProblem[]; dismissed: OutputItem[]; passed: string[] } => {
    const advice: OutputProblem[] = [];
    const dismissed: OutputItem[] = [];
    for (const note of currentNotes) {
      if (note.level === "ok" || noted.has(note.text)) continue;
      const field = note.field;
      if (field !== undefined && ignoredGuidance.has(field)) {
        dismissed.push({ text: note.text, restore: field });
        continue;
      }
      advice.push(adviceRow(note, (named) => `Review ${outputName(named)}`, openCorrection));
    }
    return { advice, dismissed, passed: currentNotes.filter((note) => note.level === "ok").map((note) => note.text) };
  };

  const outputChecks = (): readonly CheckResult[] => {
    if (inputErrors().size > 0 || renderFailure !== null) return [];
    try {
      return garmentReportForCurrentStyle(recipeForCurrentOutputs()).checks;
    } catch {
      return [];
    }
  };

  const syncOutputPanel = (): void => {
    const on = teeOutputStep();
    shellElement.toggleAttribute("data-tee-output", on);
    outputPanel.hidden = !on;
    if (!on) return;
    const stage = journey.step === "output" ? "export" : "check";
    const noted = new Set<string>();
    const problems = outputProblems(noted);
    const { advice, dismissed, passed } = outputAdvice(noted);
    outputProblemsShown = problems;
    outputAdviceShown = advice;
    const model: OutputPanelModel = {
      stage, blockers: problems, advice, dismissed, passed, checks: outputChecks(),
      pendingReview: !checkReviewed,
      noFileReady: !selectedSizeFilesReady() && !runFilesReady(),
    };
    const title = stage === "export" ? "Export" : "Check";
    if (outputTitle.textContent !== title) outputTitle.textContent = title;
    // Written only on change, so the same verdict is announced once. Export says
    // its one reason beside the download instead.
    const verdict = stage === "export" ? "" : outputVerdictText(model);
    if (outputVerdictLine.textContent !== verdict) outputVerdictLine.textContent = verdict;
    outputVerdictLine.dataset.verdict = outputVerdict(model);
    const planNote = !customOneSizeStyle() || stage === "export" ? ""
      : gradePlanNoticeMarkup(gradePlanApproved(), gradePlanOutputBaseIsSaved(), !!gradePlanState?.plan) + sizeRunMarkup();
    // Saved edits that cannot be applied leave nothing to check.
    const paused = semanticSizeReady(0) ? ""
      : `<p data-semantic-output-paused>${EDITS_PAUSE_CHECKS_NOTE}</p>`;
    const markup = paused + outputPanelMarkup(paused ? { ...model, checks: [], passed: [] } : model) + planNote;
    if (markup === outputBodyShown) return;
    const open = [...outputBody.querySelectorAll<HTMLDetailsElement>("details[data-output-section]")]
      .filter((details) => details.open).map((details) => details.dataset.outputSection);
    const hadFocus = outputBody.contains(document.activeElement);
    outputBody.innerHTML = markup;
    outputBodyShown = markup;
    for (const section of open) {
      const details = outputBody.querySelector<HTMLDetailsElement>(`details[data-output-section="${section}"]`);
      if (details) details.open = true;
    }
    if (hadFocus) outputTitle.focus();
  };

  /** Freeze is refused exactly when the files are; this only says why. */
  const teeFreezeBlocker = (): string => {
    const first = outputProblems().find((problem) => problem.files === undefined);
    return first ? `To keep a copy: ${first.text}` : "To keep a copy, mark the checks reviewed first.";
  };

  outputPanel.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button || refuseWhileHeld()) return;
    const { outputBlocker, outputSecondary, outputAdvice: adviceIndex, outputDismiss, outputRestore } = button.dataset;
    if (outputBlocker !== undefined) outputProblemsShown[Number(outputBlocker)]!.run();
    else if (outputSecondary !== undefined) outputProblemsShown[Number(outputSecondary)]!.runSecondary!();
    else if (adviceIndex !== undefined) outputAdviceShown[Number(adviceIndex)]!.run();
    else if (outputDismiss !== undefined || outputRestore !== undefined) {
      if (outputDismiss !== undefined) ignoredGuidance.add(outputDismiss);
      else ignoredGuidance.delete(outputRestore!);
      draw();
      outputTitle.focus();
    }
  });
  // ---- Tee Export: one main download, help on demand, one result per control ----
  const exportHost = root.querySelector<HTMLElement>("#export-host")!;
  const TEE_EXPORT_COPY: Readonly<Record<string, string>> = {
    "#export-pdf": "Download PDF",
    "#export-tee-selected-techpack": "Tech Pack · this size",
    "#export-techpack": "Tech Pack · all sizes",
    "#export-pdf-description": "Print at home · A4 pages to tape",
    "#export-svg-description": "Vector outline for cutting tools",
    "#export-dxf-description": "For CAD software",
    // The reader footer labels say what each file is; no second description (DZ-X10).
    "#export-tee-selected-techpack-description": "",
    "#export-techpack-description": "",
    "#export-projector-description": "For projector cutting",
    "#export-surface-sheet-description": "Artwork at true size",
    "#dxf-interchange-panel > p:first-of-type":
      "Export the DXF with its reference file (JSON), then check the DXF your CAD software returns. Files stay on this device.",
  };
  const sharedExportCopy = new Map<HTMLElement, string>();
  /** The file buttons. The open Tech Pack reader takes two of them out of `#export-host`,
   * so a control it can hold is looked up from `root`, never from `exportHost`. */
  const FILE_BUTTONS = '#export-host button[id^="export-"], #tech-pack-reader button[id^="export-"]';
  /** " · version N" for the saved version the Tee Tech Pack files come from, or nothing. */
  let packVersionWords: () => string;
  const syncExportCopy = (tee: boolean): void => {
    const size = exportHost.querySelector<HTMLSelectElement>("#export-size")!.selectedOptions[0]?.textContent ?? "";
    for (const [selector, words] of Object.entries(TEE_EXPORT_COPY)) {
      const element = root.querySelector<HTMLElement>(selector)!;
      if (!sharedExportCopy.has(element)) sharedExportCopy.set(element, element.textContent!);
      // Each Tech Pack file says which size and which saved version it comes from (DZ-18).
      const teeWords = selector === "#export-tee-selected-techpack"
        ? `Tech Pack PDF · ${size !== "" && size !== "One size" ? `size ${size}` : "this size"}${packVersionWords()}`
        : selector === "#export-techpack" ? `Tech Pack PDF · all sizes${packVersionWords()}` : words;
      const next = tee ? teeWords : sharedExportCopy.get(element)!;
      if (element.textContent !== next) element.textContent = next;
    }
    // The A0 description is rewritten by every draw, so only the Tee wording is set here.
    if (tee && a0Description.textContent === a0ExportStatus([], false).description) {
      a0Description.textContent = "Print shop · one A0 sheet";
    }
  };

  const addElement = <K extends keyof HTMLElementTagNameMap>(tag: K, id: string, markup = ""): HTMLElementTagNameMap[K] => {
    const element = document.createElement(tag);
    element.id = id;
    element.hidden = true;
    element.innerHTML = markup;
    return element;
  };
  const printHelp = addElement("details", "output-print-help", "<summary>Printing at home</summary><ul></ul>");
  const cadMore = addElement("details", "output-cad-more", "<summary>CAD exchange</summary>");
  const packContext = addElement("div", "production-pack-context");
  const freezeLink = addElement("button", "output-freeze-link");
  freezeLink.type = "button";
  freezeLink.textContent = "Keep a copy of these files";
  exportHost.querySelector('[data-export-scope="selected-size"]')!.append(printHelp);
  productionPackHost.before(packContext);
  exportHost.querySelector("#production-pack-details")!.before(freezeLink);
  const teeLayout = teeExportLayout(exportHost, { printHelp, cadMore, freezeLink });

  let printHelpShown = "";
  const syncPrintHelp = (): void => {
    if (!printHelp.open || printHelp.hidden) return;
    // Hidden while the PDF is blocked; the reason is said where the button was.
    if (!canExport()) return;
    const key = `${outputRevision}:${selectedOutputStep()}:${recipeDisplayLabel()}`;
    if (key === printHelpShown) return;
    printHelpShown = key;
    const allowances = exportAllowances();
    const facts = printAtHomeFacts(
      exportTiledPdf(exportPieces(), allowances, recipeForCurrentOutputs(), recipeOptions()), allowances);
    printHelp.querySelector("ul")!.replaceChildren(...facts.map((fact) => {
      const item = document.createElement("li");
      item.textContent = fact;
      return item;
    }));
  };
  printHelp.addEventListener("toggle", syncPrintHelp);

  /** The place beside a control where its result or its reason is said. */
  const noteBeside = (id: string, kind: "export-result" | "export-reason"): HTMLElement => {
    let note = root.querySelector<HTMLElement>(`[data-${kind}="${id}"]`);
    if (note) return note;
    const control = root.querySelector<HTMLElement>(id.startsWith("pack-")
      ? `[data-production-pack-download="${id.slice("pack-".length)}"]` : `#${id}`)!;
    const cell = control.closest<HTMLElement>(".export-format");
    note = document.createElement("span");
    note.className = kind;
    note.setAttribute(`data-${kind}`, id);
    if (kind === "export-result") note.setAttribute("role", "status");
    if (cell) cell.append(note);
    else (control.id.startsWith("export-") ? control.parentElement! : control).after(note);
    return note;
  };
  let exportingButton = "";
  const showExportResult = (id: string, message: string, failed = false): void => {
    const note = noteBeside(id, "export-result");
    note.textContent = "";
    note.textContent = message;
    note.toggleAttribute("data-failed", failed);
  };
  const clearExportResults = (): void => {
    root.querySelectorAll<HTMLElement>("[data-export-result]").forEach((note) => {
      note.textContent = "";
      note.removeAttribute("data-failed");
    });
  };

  /** One result region per control, in the page before its first words, and one
   * visible reason for the files a control's own text does not explain. */
  const syncExportReasons = (tee: boolean): void => {
    const stage = journey.step === "output";
    if (stage) {
      root.querySelectorAll<HTMLButtonElement>(FILE_BUTTONS).forEach((button) => {
        noteBeside(button.id, "export-result");
      });
    }
    const wholeDesign = primaryExportProblem(outputProblemsShown);
    const sheet = exportHost.querySelector<HTMLButtonElement>("#export-surface-sheet")!;
    const placementBlocked = tee && stage && sheet.disabled
      && !(wholeDesign && wholeDesign.files === undefined);
    const needsArtwork = placementBlocked && surfacePlacementsNow().length === 0;
    // A logo that cannot be printed where it sits blocks only the placement file.
    const notReady = placementBlocked && logo.hasImageLogo() ? logo.referenceProblem() : null;
    const words = needsArtwork ? "Add artwork to make this sheet. " : notReady === null ? "" : `Not ready: ${notReady} `;
    let reason = exportHost.querySelector<HTMLElement>('[data-export-reason="export-surface-sheet"]');
    if (words === "") reason?.remove();
    else if (reason?.dataset.words !== words) {
      reason ??= noteBeside("export-surface-sheet", "export-reason");
      reason.id = "export-surface-reason";
      reason.dataset.words = words;
      const add = document.createElement("button");
      add.type = "button";
      add.dataset.exportAddArtwork = "";
      add.textContent = needsArtwork ? "Add artwork" : "Show on the Tee";
      reason.replaceChildren(words, add);
    }
    // Both CAD buttons share one line.
    const cadRefused = tee && stage && customOneSizeStyle();
    const cadReason = exportHost.querySelector<HTMLElement>("#export-cad-reason");
    if (!cadRefused) cadReason?.remove();
    else if (!cadReason) {
      const line = document.createElement("p");
      line.id = "export-cad-reason";
      line.className = "export-reason";
      line.textContent = CAD_STANDARD_SIZES_NOTE;
      exportHost.querySelector("#export-dxf-source-package")!.parentElement!.after(line);
    }
    // Other garments keep their layout; a refused size still says why and where to go.
    const refusal = !tee && stage ? selectedSizeRefusal() : "";
    let line = exportHost.querySelector<HTMLElement>("[data-export-size-refusal]");
    if (refusal === "") line?.remove();
    else if (line?.dataset.words !== refusal) {
      if (!line) {
        line = document.createElement("p");
        line.className = "export-reason";
        line.dataset.exportSizeRefusal = "";
        line.id = "export-size-refusal";
        line.setAttribute("role", "status");
        exportHost.querySelector(".export-size-context")!.after(line);
      }
      line.dataset.words = refusal;
      const choose = document.createElement("button");
      choose.type = "button";
      choose.dataset.exportChooseSize = "";
      choose.textContent = "Choose another size";
      line.replaceChildren(refusal, " ", choose);
    }
  };

  /** The Tee's Export screen: one main download or what to do instead, and every
   * disabled control described by the one reason shown for it. */
  const staticDescriptions = new Map<HTMLButtonElement, string>();
  let primaryShown: OutputProblem | undefined;
  let notesShown: readonly OutputProblem[] = [];
  let notesMarkup = "";
  let neckbandErrorShown = "";
  const setWords = (element: HTMLElement, words: string): void => {
    if (element.textContent !== words) element.textContent = words;
  };
  const syncTeeScreen = (tee: boolean): void => {
    const stage = tee && journey.step === "output";
    const problems = stage ? outputProblemsShown : [];
    const pdf = exportHost.querySelector<HTMLButtonElement>("#export-pdf")!;
    const primary = primaryExportProblem(problems);
    const blocked = stage && (primary !== undefined || pdf.disabled);
    const buttons = [...root.querySelectorAll<HTMLButtonElement>(FILE_BUTTONS)];
    primaryShown = primary;
    pdf.closest<HTMLElement>(".export-format")!.hidden = blocked;
    if (tee) printHelp.hidden = blocked;
    setWords(teeLayout.reason, blocked ? primary?.text ?? pdf.title : "");
    teeLayout.fix.hidden = !blocked || primary?.action === undefined;
    setWords(teeLayout.fix, primary?.action ?? "");
    teeLayout.fixSecondary.hidden = !blocked || primary?.secondary === undefined;
    setWords(teeLayout.fixSecondary, primary?.secondary ?? "");
    teeLayout.others.hidden = !blocked || buttons.every((button) => button.disabled);
    // A0 says its own limit, and a neckband-only fault is said at its setting.
    notesShown = problems.filter((problem) => problem !== primary && problem.files !== undefined
      && problem.files !== "A0" && problem.files !== "Neckband SVG");
    const markup = notesShown.map((problem, index) => {
      const words = problem.files!.startsWith("Neckband")
        ? "The Tech Pack for this size also waits for the neckband fix." : problem.text;
      return `<p><span id="export-note-${index}">${escapeUiText(words)}</span> ` +
        `<button type="button" data-output-note="${index}">${escapeUiText(problem.action!)}</button></p>`;
    }).join("");
    if (markup !== notesMarkup) {
      notesMarkup = markup;
      teeLayout.notes.innerHTML = markup;
    }
    // A fault inside "More formats" opens it, once, so it is never hidden.
    const neckbandError = problems.filter((problem) => problem.files?.startsWith("Neckband"))
      .map((problem) => problem.text).join(" ");
    if (neckbandError !== "" && neckbandError !== neckbandErrorShown) teeLayout.more.open = true;
    neckbandErrorShown = neckbandError;
    const noteFor = (files: string): string => {
      const index = notesShown.findIndex((problem) => problem.files!.startsWith(files));
      return index < 0 ? "" : `export-note-${index}`;
    };
    for (const button of buttons) {
      if (!staticDescriptions.has(button)) staticDescriptions.set(button, button.getAttribute("aria-describedby") ?? "");
      let reasonId = "";
      if (stage && button.disabled) {
        const all = button.id === "export-techpack" || button.id === "export-projector";
        const wholeDesign = primary !== undefined && primary.files === undefined;
        if (wholeDesign) reasonId = "export-blocked-reason";
        else if (all) reasonId = noteFor("Tech Pack for all sizes");
        else if (customOneSizeStyle() && (button.id === "export-cad-dxf" || button.id === "export-dxf-source-package")) {
          reasonId = "export-cad-reason";
        } else if (button.id === "export-surface-sheet") reasonId = "export-surface-reason";
        else if (primary?.selectedSize) reasonId = "export-blocked-reason";
        else if (button.id === "export-tee-neckband" && neckbandError !== "") {
          reasonId = "tee-neckband-control-error";
        } else if (button.id === "export-tee-selected-techpack") reasonId = noteFor("Neckband");
      }
      const described = [staticDescriptions.get(button)!, reasonId].filter(Boolean).join(" ");
      if (described === "") button.removeAttribute("aria-describedby");
      else button.setAttribute("aria-describedby", described);
    }
    teeLayout.advice.hidden = !stage || outputAdviceShown.length === 0;
    setWords(teeLayout.advice, `See advice on Check (${outputAdviceShown.length})`);
  };

  // ---- Tee Tech Pack: one card for the saved version the files are made from ----
  // DZ-02/03/04/05/07/18: the card names the version, says whether the pattern still
  // matches it, and opens one reader whose footer holds every Tech Pack file.
  const PACK_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const savedWhen = (iso: string): string => {
    const at = new Date(iso);
    const two = (value: number): string => String(value).padStart(2, "0");
    return `${at.getDate()} ${PACK_MONTHS[at.getMonth()]}, ${two(at.getHours())}:${two(at.getMinutes())}`;
  };
  const styleVersions = (): readonly StyleRevisionRecord[] => {
    const { activeStyle, styleRevisions } = projectWorkflow!.snapshot;
    return styleRevisions.filter((revision) => revision.styleId === activeStyle.id)
      .sort((left, right) => left.revisionNumber - right.revisionNumber);
  };
  const headVersion = (): StyleRevisionRecord | null => {
    if (!projectWorkflow) return null;
    const headId = projectWorkflow.snapshot.activeStyle.revisionHeadId;
    return styleVersions().find((revision) => revision.revisionId === headId)!;
  };
  const versionRecord = (version: StyleRevisionRecord): TechPackRecord | null =>
    version.payload.payloadVersion === 2 ? version.payload.techPack
      : projectWorkflow && version.revisionId === projectWorkflow.snapshot.activeStyle.revisionHeadId
        ? projectWorkflow.snapshot.activeStyle.techPack : null;
  const versionName = (version: StyleRevisionRecord): string | null => {
    const value = versionRecord(version)?.cover.styleName.value;
    return typeof value === "string" && value.trim() !== "" ? value : null;
  };
  type PackFact = "length" | "chest" | "shoulderWidth" | "ease" | "classic" | "fabric";
  const versionFacts = (version: StyleRevisionRecord): Readonly<Record<PackFact, number | string | undefined>> => {
    const design = version.payload.design;
    const chestEase = ((design.garmentOptions[design.workspace.garment] ?? {}) as Readonly<Record<string, number | undefined>>).chestEase;
    return {
      length: design.measurements.length,
      chest: design.measurements.chest,
      shoulderWidth: design.measurements.shoulderWidth,
      ease: design.measurements.ease,
      classic: Number.isFinite(chestEase) ? chestEase : undefined,
      fabric: screenFabricName(design.workspace.stretchFabric),
    };
  };
  const PACK_FACT_LABELS: readonly (readonly [PackFact, string])[] = [
    ["length", "Length"], ["chest", "Chest"], ["shoulderWidth", "Shoulder width"],
    ["ease", "Ease"], ["classic", "Classic chest ease"], ["fabric", "Fabric"],
  ];
  const packValue = (value: number | string | undefined): string => typeof value === "string" ? value
    : value === undefined || !Number.isFinite(value) ? "not set" : `${Math.round(value * 10) / 10} cm`;
  /** What changed from the version before, read from the two saved payloads' values (DZ-04). */
  const versionChanges = (version: StyleRevisionRecord): string[] => {
    const before = styleVersions().find((candidate) => candidate.revisionNumber === version.revisionNumber - 1);
    if (!before) return [];
    const changes: string[] = [];
    const [name, priorName] = [versionName(version), versionName(before)];
    // The new name already leads the identity line, so it is not said a second time (DZ-18).
    if (name !== priorName) {
      if (priorName === null) changes.push("Style name set");
      else if (name === null) changes.push(`Style name “${escapeUiText(priorName)}” removed`);
      else changes.push(`Style name changed from “${escapeUiText(priorName)}”`);
    }
    const [now, prior] = [versionFacts(version), versionFacts(before)];
    for (const [key, label] of PACK_FACT_LABELS) {
      if (now[key] !== prior[key]) {
        changes.push(`${label} ${escapeUiText(packValue(prior[key]))} → ${escapeUiText(packValue(now[key]))}`);
      }
    }
    return changes;
  };
  const packUnsaved = (): boolean => persistentOutputRevision !== savedPersistentOutputRevision;
  /** The last refused or failed save, said beside the button that made it (DZ-03 X, DZ-S13). */
  let packSaveFailure = "";
  /** What the last name save made, said beside Edit name. */
  let packNameResult = "";
  let packOlderOpen = false;
  const packSaveResult = (id: string): string =>
    `<span class="tech-pack-save-result" id="${id}" role="status"${packSaveFailure ? " data-failed" : ""}>` +
    `${escapeUiText(packSaveFailure)}</span>`;
  const packSaveButton = (next: number, resultId: string): string =>
    `<button type="button" data-pack-save aria-describedby="${resultId}">Save as version ${next}</button>${packSaveResult(resultId)}`;
  const packIdentityMarkup = (): string => {
    const head = headVersion();
    if (!head || !styleSavedOnce) {
      return `<p class="tech-pack-version"><strong>No saved version yet</strong></p>` + (projectWorkflow
        ? `<p class="tech-pack-unsaved">Save your pattern to make version 1. ${packSaveButton(1, "tech-pack-save-result")}</p>`
        : `<p class="tech-pack-unsaved">Saved versions need storage on this device, and it is not available.</p>`);
    }
    const number = head.revisionNumber;
    const name = versionName(head);
    const unsaved = packUnsaved();
    const changes = versionChanges(head);
    const older = styleVersions().filter((version) => version.revisionNumber < number).reverse();
    return `<p class="tech-pack-version"><strong id="tech-pack-version-id">Version ${number}` +
      `${name ? ` · ${escapeUiText(name)}` : ""}</strong> ` +
      `<span class="tech-pack-badge" data-pack-badge="${unsaved ? "changed" : "latest"}">` +
      `${unsaved ? "Pattern changed" : "Latest · matches pattern"}</span></p>` +
      `<p class="tech-pack-saved">Saved ${savedWhen(head.createdAt)} · Length ${escapeUiText(packValue(versionFacts(head).length))}</p>` +
      (changes.length > 0 ? `<p class="tech-pack-change">Changed from version ${number - 1}: ${changes.join(", ")}</p>`
        : number === 1 ? `<p class="tech-pack-change">First saved version</p>` : "") +
      (unsaved ? `<p class="tech-pack-unsaved">Your pattern has changes that are not in version ${number}. ` +
        `Save first to include your newer changes. ${packSaveButton(number + 1, "tech-pack-save-result")}</p>` : "") +
      `<button type="button" id="tech-pack-open" class="tech-pack-open" aria-haspopup="dialog" ` +
      `data-pack-open-version="${number}">Open Tech Pack · version ${number}</button>` +
      `<p class="tech-pack-name-row">${name ? "" : `Style name: <span class="tech-pack-muted">not set</span> `}` +
      `<button type="button" class="tech-pack-link" data-pack-edit-name>Edit name</button>` +
      `<span class="tech-pack-save-result" role="status">${escapeUiText(packNameResult)}</span></p>` +
      (older.length > 0 ? `<details class="tech-pack-older"${packOlderOpen ? " open" : ""}>` +
        `<summary>Earlier versions (${older.length})</summary><ol>` +
        older.map((version) => {
          const olderName = versionName(version);
          return `<li><span><strong>Version ${version.revisionNumber}</strong>` +
            `${olderName ? ` · ${escapeUiText(olderName)}` : ""}<br><span class="tech-pack-muted">Saved ` +
            `${savedWhen(version.createdAt)} · Length ${escapeUiText(packValue(versionFacts(version).length))}</span></span>` +
            `<button type="button" data-pack-open-version="${version.revisionNumber}" ` +
            `aria-label="Open version ${version.revisionNumber}">Open</button></li>`;
        }).join("") + `</ol></details>` : "");
  };
  const syncPackIdentity = (): void => {
    const host = teeLayout.identity;
    const markup = packIdentityMarkup();
    if (host.dataset.markup === markup) return;
    // A re-render keeps focus on the same control, or on Open when that control is gone.
    const active = document.activeElement instanceof HTMLElement && host.contains(document.activeElement)
      ? document.activeElement : null;
    const key = !active ? null : active.hasAttribute("data-pack-save") ? "[data-pack-save]"
      : active.hasAttribute("data-pack-edit-name") ? "[data-pack-edit-name]"
        : active.id === "tech-pack-open" ? "#tech-pack-open"
          : active.dataset.packOpenVersion ? `[data-pack-open-version="${active.dataset.packOpenVersion}"]:not(#tech-pack-open)`
            : ".tech-pack-older > summary";
    host.dataset.markup = markup;
    host.innerHTML = markup;
    if (key !== null) {
      (host.querySelector<HTMLElement>(key) ?? host.querySelector<HTMLElement>("#tech-pack-open"))
        ?.focus({ preventScroll: true });
    }
  };
  teeLayout.identity.addEventListener("toggle", (event) => {
    if ((event.target as Element).matches(".tech-pack-older")) packOlderOpen = (event.target as HTMLDetailsElement).open;
  }, true);

  // ---- The reader: one saved version, its measurements first, its files in the footer ----
  let readerVersion: number | null = null;
  /** The reader belongs to one saved version of one style, not to a version number. */
  let readerRevisionId: string | null = null;
  let disposeTechPackReader: (() => void) | null = null;
  let restoreTechPackReader: (() => void) | null = null;
  let techPackReaderOpener: HTMLElement | null = null;
  const COVER_LABELS: readonly (readonly [keyof TechPackRecord["cover"], string])[] = [
    ["styleCode", "Style code"], ["styleName", "Style name"], ["ownerLabel", "Owner label"],
    ["intendedUse", "Intended use"], ["baseSizeId", "Base size"], ["measurementUnit", "Measurement unit"],
  ];
  const selectedSizeName = (): string =>
    exportHost.querySelector<HTMLSelectElement>("#export-size")!.selectedOptions[0]?.textContent ?? "";
  const packFileFacts = (): string => {
    const head = headVersion();
    const state = productionPackState;
    if (!head || readerVersion !== head.revisionNumber || state.kind !== "ready"
      || state.outputs.presentation.revisionId !== head.revisionId) return "";
    const pdf = state.outputs.manifest.artifacts.find((item) => item.role === "production-pdf");
    return `<tr><th scope="row">Production pack PDF SHA-256</th><td><code>${escapeUiText(pdf?.sha256 ?? "Unavailable")}</code></td></tr>` +
      `<tr><th scope="row">Editable pack (ZIP) size</th><td>${state.outputs.archiveBytes.byteLength.toLocaleString()} bytes</td></tr>`;
  };
  const techPackReaderMarkup = (version: StyleRevisionRecord): string => {
    const head = headVersion()!;
    const number = version.revisionNumber;
    const latest = version.revisionId === head.revisionId;
    const unsaved = packUnsaved();
    const name = versionName(version);
    const record = versionRecord(version);
    const design = version.payload.design;
    const facts = versionFacts(version);
    const before = styleVersions().find((candidate) => candidate.revisionNumber === number - 1);
    const prior = before ? versionFacts(before) : null;
    const changed = (...keys: PackFact[]): boolean => prior !== null && keys.some((key) => prior[key] !== facts[key]);
    const changes = versionChanges(version);
    const sameGarment = design.workspace.garment === recipe.name;
    const sizeName = selectedSizeName();
    const step = customOneSizeStyle() ? 0 : exportStep;
    const graded = (sizeStep: number) => gradeMeasurements(design.measurements, recipe.grade, sizeStep);
    const chestAround = (value: Measurements, classic: number | string | undefined): number =>
      value.chest + (typeof classic === "number" ? classic : value.ease);
    const finishedChest = (sizeStep: number): number => chestAround(graded(sizeStep), facts.classic);
    const row = (label: string, value: string, isChanged: boolean): string =>
      `<tr${isChanged ? " data-pack-changed" : ""}><th scope="row">${label}</th>` +
      `<td>${escapeUiText(value)}${isChanged ? " <strong>· changed</strong>" : ""}</td></tr>`;
    const measurementsMarkup = !sameGarment
      ? `<p class="tech-pack-muted">This version was saved for another garment. Open it from Projects.</p>`
      : `<p class="tech-pack-muted">From the pattern saved in version ${number}.` +
        `${record?.pomData === undefined ? " Sample measurements: none recorded." : ""}</p>` +
        `<table class="tech-pack-kv"><tbody>` +
        row("Length (shoulder to hem)", packValue(graded(step).length), changed("length")) +
        // Marked only when the figure itself moved: Ease can change under a Classic chest ease.
        row("Finished chest", packValue(finishedChest(step)), before !== undefined && prior !== null
          && packValue(finishedChest(step)) !== packValue(chestAround(
            gradeMeasurements(before.payload.design.measurements, recipe.grade, step), prior.classic))) +
        row("Ease", packValue(facts.ease), changed("ease")) +
        row("Classic chest ease", facts.classic === undefined ? "Not set" : packValue(facts.classic), changed("classic")) +
        row("Shoulder width", packValue(graded(step).shoulderWidth), changed("shoulderWidth")) +
        row("Fabric", String(facts.fabric), changed("fabric")) + `</tbody></table>`;
    const allSizes = sameGarment && !customOneSizeStyle()
      ? `<section><details><summary>All sizes</summary><table class="tech-pack-kv"><thead><tr><th scope="col">Size</th>` +
        `<th scope="col">Length</th><th scope="col">Finished chest</th></tr></thead><tbody>` +
        recipe.sizes.map((size) => `<tr><th scope="row">${escapeUiText(size.label)}</th>` +
          `<td>${packValue(graded(size.step).length)}</td><td>${packValue(finishedChest(size.step))}</td></tr>`).join("") +
        `</tbody></table></details></section>` : "";
    const materials = record?.materials.length ?? 0;
    const construction = record?.operationData !== undefined;
    const openItems = record ? COVER_LABELS.flatMap(([key, label]) => {
      const field = record.cover[key];
      if (field.value === null) return [`${label}: not entered`];
      return field.provenance === "UNRESOLVED" ? [`${label}: entered, where it comes from is not recorded`] : [];
    }) : [];
    const badge = latest
      ? `<span class="tech-pack-badge" data-pack-badge="${unsaved ? "changed" : "latest"}">` +
        `${unsaved ? "Latest saved · your pattern has newer changes" : "Latest · matches your pattern"}</span>`
      : `<span class="tech-pack-badge" data-pack-badge="earlier">Earlier version</span>`;
    return `<header class="tech-pack-reader__header"><div class="tech-pack-reader__heading">` +
      `<h2 id="tech-pack-reader-title" tabindex="-1">Tech Pack · ${escapeUiText(name ?? "Unnamed style")}</h2>` +
      `<p>Version ${number} · saved ${savedWhen(version.createdAt)} · ${badge}</p></div>` +
      `<button type="button" data-tech-pack-reader="close">Close</button></header>` +
      `<div class="tech-pack-reader__document">` +
      (latest ? "" : `<p class="tech-pack-callout" data-pack-newer>Version ${head.revisionNumber} is newer. ` +
        `Give your maker the latest version. <button type="button" data-pack-open-version="${head.revisionNumber}">` +
        `Open version ${head.revisionNumber}</button></p>`) +
      (changes.length > 0 ? `<p class="tech-pack-callout"><strong>Changed from version ${number - 1}:</strong> ${changes.join(", ")}</p>` : "") +
      `<section><h3>Measurements · size ${escapeUiText(sizeName)}</h3>${measurementsMarkup}</section>${allSizes}` +
      `<section><h3>Materials and construction</h3><p>` +
      `${materials > 0 ? `${materials} material${materials === 1 ? "" : "s"} entered.` : "No materials entered yet."} ` +
      `${construction ? "Construction steps entered." : "No construction steps entered yet."} ` +
      `Add or change them in <button type="button" class="tech-pack-link" data-pack-spec>Specification details</button>.</p></section>` +
      (openItems.length > 0 ? `<section><details><summary>Still to fill in (${openItems.length})</summary><ul>` +
        openItems.map((item) => `<li>${escapeUiText(item)}</li>`).join("") + `</ul></details></section>` : "") +
      `<section><details><summary>Details for checking</summary><table class="tech-pack-kv"><tbody>` +
      `<tr><th scope="row">Saved version ID</th><td><code>${escapeUiText(version.revisionId)}</code></td></tr>` +
      `<tr><th scope="row">Saved content SHA-256</th><td><code>${escapeUiText(version.revisionContentDigest)}</code></td></tr>` +
      `<tr><th scope="row">Garment rules</th><td>${escapeUiText(design.workspace.garment)}</td></tr>` +
      (latest ? `<tr><th scope="row">Sections</th><td>${escapeUiText(productionPackPresetLabel(productionPackPreset))}</td></tr>` : "") +
      `</tbody><tbody data-pack-file-facts>${latest ? packFileFacts() : ""}</tbody><tbody>` +
      `<tr><th scope="row">About this pack</th><td>A record of saved version ${number}. ` +
      `It is not a check of your current pattern.</td></tr></tbody></table></details></section></div>`;
  };
  const techPackReaderNote = (version: StyleRevisionRecord): string => {
    const head = headVersion()!;
    if (version.revisionId !== head.revisionId) {
      return `<p class="tech-pack-muted">Files are made from the latest saved version, version ${head.revisionNumber}.</p>`;
    }
    return packUnsaved() ? `<p class="tech-pack-unsaved">These files are version ${head.revisionNumber}. ` +
      `Save first to include your newer changes. ${packSaveButton(head.revisionNumber + 1, "tech-pack-reader-save-result")}</p>` : "";
  };
  const renderTechPackReader = (): void => {
    const version = styleVersions().find((candidate) => candidate.revisionNumber === readerVersion);
    if (!version) return;
    const latest = version.revisionId === headVersion()?.revisionId;
    teeLayout.readerBody.innerHTML = techPackReaderMarkup(version);
    const note = techPackReaderNote(version);
    teeLayout.readerNote.dataset.markup = note;
    teeLayout.readerNote.innerHTML = note;
    teeLayout.readerFiles.hidden = !latest;
    productionPackHost.hidden = !latest;
    syncExportCopy(true);
  };
  const ensureReaderPack = (): void => {
    const head = headVersion();
    if (!head || readerVersion !== head.revisionNumber || productionPackState.kind === "generating") return;
    if (productionPackState.kind === "ready" && productionPackState.outputs.presentation.revisionId === head.revisionId) return;
    if (productionPackBlockedByFreshness || productionPackCaptureMessage) return;
    void generateProductionPack();
  };
  afterProductionPackRender = () => {
    if (readerVersion === null) return;
    const facts = teeLayout.readerBody.querySelector<HTMLElement>("[data-pack-file-facts]");
    if (facts) facts.innerHTML = packFileFacts();
    // A new saved version or new sections make the pack again while the reader is open.
    if (productionPackState.kind === "stale") queueMicrotask(ensureReaderPack);
  };
  const closeTechPackReader = (): void => {
    const dispose = disposeTechPackReader;
    if (!dispose) return;
    disposeTechPackReader = null;
    readerVersion = null;
    readerRevisionId = null;
    const reader = teeLayout.reader;
    if (typeof reader.close === "function") reader.close();
    else reader.removeAttribute("open");
    if (window.innerWidth > 760 && window.innerWidth < 1200) narrowWorkspace?.showControls();
    dispose();
    restoreTechPackReader?.();
    restoreTechPackReader = null;
    const back = techPackReaderOpener?.isConnected ? techPackReaderOpener
      : teeLayout.identity.querySelector<HTMLElement>("#tech-pack-open");
    back?.focus();
  };
  const openTechPackReader = (number: number, opener: HTMLElement): void => {
    const opened = styleVersions().find((version) => version.revisionNumber === number);
    if (!opened) return;
    readerVersion = number;
    readerRevisionId = opened.revisionId;
    renderTechPackReader();
    const reader = teeLayout.reader;
    const title = (): HTMLElement => reader.querySelector<HTMLElement>("#tech-pack-reader-title")!;
    if (disposeTechPackReader) {
      title().focus();
      ensureReaderPack();
      return;
    }
    techPackReaderOpener = opener;
    // Like the production pack reader: the modal leaves the panel, which can hide at compact widths.
    const parent = reader.parentNode!;
    const following = reader.nextSibling;
    const portal = document.createElement("div");
    portal.className = "tech-pack-presentation";
    portal.style.display = "contents";
    root.append(portal);
    portal.append(reader);
    restoreTechPackReader = () => { parent.insertBefore(reader, following); portal.remove(); };
    if (typeof reader.showModal === "function") reader.showModal();
    else reader.setAttribute("open", "");
    disposeTechPackReader = activateModalFocus({
      panel: reader, root, initialFocus: title(), returnFocus: opener, onCancel: closeTechPackReader,
    });
    title().focus();
    ensureReaderPack();
  };

  // ---- Save as version N+1, from the card or the reader ----
  const packSave = (): void => {
    packSaveFailure = "";
    packNameResult = "";
    syncPackIdentity();
    const fromReader = readerVersion !== null;
    requestSave(() => {
      draw();
      const head = headVersion();
      if (fromReader && head && disposeTechPackReader) {
        openTechPackReader(head.revisionNumber, techPackReaderOpener ?? teeLayout.reader);
      } else teeLayout.identity.querySelector<HTMLElement>("#tech-pack-open")?.focus();
    }, (message) => {
      packSaveFailure = message;
      syncPackIdentity();
      if (readerVersion !== null) renderTechPackReader();
      const scope = readerVersion !== null ? teeLayout.readerNote : teeLayout.identity;
      scope.querySelector<HTMLElement>("[data-pack-save]")?.focus();
    });
  };

  // ---- Edit name: the Style name alone, saved as version N+1 (DZ-07, DZ-Q1 = A) ----
  let disposeNameDialog: (() => void) | null = null;
  const closeNameDialog = (): void => {
    const dispose = disposeNameDialog;
    if (!dispose) return;
    disposeNameDialog = null;
    const dialog = root.querySelector<HTMLDialogElement>("#tech-pack-name-dialog")!;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
    dispose();
    dialog.remove();
    teeLayout.identity.querySelector<HTMLElement>("[data-pack-edit-name]")?.focus();
  };
  const saveStyleName = async (dialog: HTMLDialogElement): Promise<void> => {
    const input = dialog.querySelector<HTMLInputElement>("#tech-pack-name-input")!;
    const error = dialog.querySelector<HTMLElement>("#tech-pack-name-error")!;
    const save = dialog.querySelector<HTMLButtonElement>("[data-name-save]")!;
    const result = dialog.querySelector<HTMLElement>("#tech-pack-name-save-result")!;
    const name = input.value.trim();
    result.textContent = "";
    if (name === "") {
      error.textContent = "Type a name, or Cancel.";
      input.setAttribute("aria-invalid", "true");
      input.focus();
      return;
    }
    error.textContent = "";
    input.removeAttribute("aria-invalid");
    const head = headVersion();
    if (!projectWorkflow || !head) return;
    if (versionName(head) === name) {
      closeNameDialog();
      return;
    }
    // Only the value changes: Source, Method and Validation keep what they were.
    const record = projectWorkflow.snapshot.activeStyle.techPack;
    const candidate: TechPackRecord = {
      ...record, cover: { ...record.cover, styleName: { ...record.cover.styleName, value: name } },
    };
    save.disabled = true;
    try {
      await projectWorkflow.saveActiveTechPack(candidate, { keepHeadObservations: true });
    } catch (failure) {
      if (!isCurrentMount() || !dialog.isConnected) return;
      save.disabled = false;
      result.textContent = `Not saved. ${shownError(failure, "This device did not keep the name. Try again.")}`;
      save.focus();
      return;
    }
    if (!isCurrentMount()) return;
    const saved = headVersion()?.revisionNumber ?? head.revisionNumber;
    packNameResult = `Saved as version ${saved}`;
    projectManager?.refresh(`Name saved as version ${saved}.`);
    syncProductionPackSnapshot();
    syncTeeExport();
    closeNameDialog();
  };
  const openNameDialog = (): void => {
    const head = headVersion();
    if (!projectWorkflow || !head || disposeNameDialog) return;
    packNameResult = "";
    const dialog = document.createElement("dialog");
    dialog.id = "tech-pack-name-dialog";
    dialog.className = "tech-pack-name-dialog";
    dialog.setAttribute("aria-labelledby", "tech-pack-name-title");
    dialog.innerHTML = `<form class="tech-pack-name-form" novalidate>` +
      `<h2 id="tech-pack-name-title">Style name</h2>` +
      `<label for="tech-pack-name-input" class="studio-visually-hidden">Style name</label>` +
      `<input id="tech-pack-name-input" type="text" autocomplete="off" maxlength="160" ` +
      `aria-describedby="tech-pack-name-error tech-pack-name-help" value="${escapeUiText(versionName(head) ?? "")}">` +
      `<p id="tech-pack-name-error" class="tech-pack-name-error" role="status"></p>` +
      `<p id="tech-pack-name-help" class="tech-pack-muted">Saving makes version ${head.revisionNumber + 1}. ` +
      `Your pattern is not changed.</p><div class="tech-pack-name-actions">` +
      `<button type="button" class="tech-pack-link" data-name-advanced>All specification details</button>` +
      `<span class="tech-pack-spacer"></span><button type="button" data-name-cancel>Cancel</button>` +
      `<button type="submit" data-name-save aria-describedby="tech-pack-name-save-result">Save name</button></div>` +
      `<p id="tech-pack-name-save-result" class="tech-pack-save-result" role="status"></p></form>`;
    root.append(dialog);
    const input = dialog.querySelector<HTMLInputElement>("#tech-pack-name-input")!;
    dialog.querySelector("form")!.addEventListener("submit", (event) => {
      event.preventDefault();
      void saveStyleName(dialog);
    });
    dialog.querySelector("[data-name-cancel]")!.addEventListener("click", closeNameDialog);
    dialog.querySelector("[data-name-advanced]")!.addEventListener("click", () => {
      closeNameDialog();
      openSpecification();
    });
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    disposeNameDialog = activateModalFocus({
      panel: dialog, root, initialFocus: input, returnFocus: null, onCancel: closeNameDialog,
    });
    input.focus();
    input.select();
  };
  const openSpecification = (): void => {
    closeTechPackReader();
    openProjectsAt("specification", '[data-t01-field-id="cover.styleName"][data-t01-field-property="value"]');
  };
  teeLayout.reader.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button) return;
    if (button.dataset.techPackReader === "close") closeTechPackReader();
    else if (button.dataset.packOpenVersion) openTechPackReader(Number(button.dataset.packOpenVersion), techPackReaderOpener ?? button);
    else if (button.hasAttribute("data-pack-spec")) openSpecification();
    else if (button.hasAttribute("data-pack-save")) packSave();
  });

  const inlinePackOpener = exportHost.querySelector<HTMLButtonElement>("[data-inline-pack-read]")!;
  const inlinePackRegion = exportHost.querySelector<HTMLElement>("[data-inline-pack-region]")!;
  const inlinePackStatus = exportHost.querySelector<HTMLElement>("[data-inline-pack-status]")!;
  let inlinePackRequest = 0;
  let inlinePackPending = false;
  let inlinePackKey: string | null = null;
  const inlinePackReachable = (): boolean => teeOutputStep() && journey.step === "output"
    && inlinePackOpener.isConnected && inlinePackOpener.getClientRects().length > 0;
  const inlineKey = (binding: ProductionPackRevisionBinding, preset: ProductionPackPreset,
    sections: readonly ProductionPackSection[]): string => JSON.stringify([productionPackBindingKey(binding), preset, sections]);
  const closeInlinePack = (focus: boolean): void => {
    inlinePackRequest++;
    inlinePackPending = false;
    inlinePackKey = null;
    inlinePackRegion.hidden = true;
    inlinePackRegion.replaceChildren();
    if (focus) {
      const fallback = root.querySelector<HTMLElement>("#output-title");
      if (inlinePackReachable()) inlinePackOpener.focus();
      else if (fallback?.getClientRects().length) fallback.focus();
    }
  };
  invalidateInlinePack = (conflict = true) => {
    if (!inlinePackRegion.hidden) {
      const focus = inlinePackRegion.contains(document.activeElement);
      closeInlinePack(focus);
      inlinePackStatus.textContent = conflict ? "The saved version could not be matched. Reload the project, then try again." : "";
    } else {
      inlinePackRequest++;
      inlinePackPending = false;
    }
  };
  leaveInlinePack = () => closeInlinePack(inlinePackRegion.contains(document.activeElement));
  recheckInlinePack = () => {
    if (inlinePackKey === null || !projectWorkflow) return;
    const key = inlinePackKey;
    const request = inlinePackRequest;
    const preset = productionPackPreset;
    const sections = [...productionPackSections];
    void (async () => {
      try {
        const fresh = await readFreshProductionPackContext();
        if (!fresh.ok || inlineKey(fresh.value.binding, preset, sections) !== key) throw new Error("stale");
        await validatedExportInputs({ record: fresh.value.record, revision: fresh.value.revision,
          currentHeadRevisionId: fresh.value.revision.revisionId, preset, selectedSections: sections });
        const current = productionPackContext(projectWorkflow?.snapshot);
        if (request !== inlinePackRequest || inlinePackKey !== key || !isCurrentMount()) return;
        if (!current.ok || inlineKey(current.value.binding, productionPackPreset, productionPackSections) !== key
          || !inlinePackReachable() || productionPackBlockedByFreshness || productionPackCaptureMessage) throw new Error("stale");
      } catch {
        if (request === inlinePackRequest && inlinePackKey === key && isCurrentMount()) invalidateInlinePack();
      }
    })();
  };
  const inlinePackObserver = new MutationObserver(() => {
    if (!inlinePackReachable() && (inlinePackKey !== null || inlinePackPending)) leaveInlinePack();
  });
  inlinePackObserver.observe(root, { attributes: true, attributeFilter: ["data-narrow-pane", "hidden", "style"], subtree: true });
  const openInlinePack = async (): Promise<void> => {
    closeInlinePack(false);
    inlinePackStatus.textContent = "";
    const request = inlinePackRequest;
    if (!inlinePackReachable() || !styleSavedOnce) return;
    inlinePackPending = true;
    const initial = productionPackContext(projectWorkflow?.snapshot);
    if (!projectWorkflow || !initial.ok || productionPackBlockedByFreshness || productionPackCaptureMessage) {
      inlinePackPending = false;
      inlinePackStatus.textContent = initial.ok ? "The saved version could not be matched. Reload the project, then try again." : initial.message;
      return;
    }
    const key = productionPackBindingKey(initial.value.binding);
    const preset = productionPackPreset;
    const selectedSections = [...productionPackSections];
    try {
      const fresh = await readFreshProductionPackContext();
      if (!fresh.ok || productionPackBindingKey(fresh.value.binding) !== key) throw new Error("stale");
      await validatedExportInputs({ record: fresh.value.record, revision: fresh.value.revision,
        currentHeadRevisionId: fresh.value.revision.revisionId, preset, selectedSections });
      const after = await readFreshProductionPackContext();
      if (!after.ok || productionPackBindingKey(after.value.binding) !== key) throw new Error("stale");
      const valid = await validatedExportInputs({ record: after.value.record, revision: after.value.revision,
        currentHeadRevisionId: after.value.revision.revisionId, preset, selectedSections });
      const current = productionPackContext(projectWorkflow.snapshot);
      if (request !== inlinePackRequest || !isCurrentMount()) return;
      if (!inlinePackReachable() || !styleSavedOnce || !current.ok
        || productionPackBindingKey(current.value.binding) !== key || productionPackBlockedByFreshness
        || productionPackCaptureMessage || preset !== productionPackPreset
        || selectedSections.join("|") !== productionPackSections.join("|")) {
        throw new Error("stale");
      }
      const record = valid.record;
      const name = record.cover.styleName.value;
      const section = new Set(valid.sections);
      const facts = [
        section.has("materials-bom") ? `<p>Materials: ${record.materials.length}. BOM rows: ${record.bomRows.length}.</p>` : "",
        section.has("measurements-qa") ? `<p>Measurements and sample checks: ${record.pomData === undefined ? "not recorded" : "recorded"}.</p>` : "",
        section.has("construction") ? `<p>Construction: ${record.operationData === undefined ? "not recorded" : "recorded"}.</p>` : "",
      ].join("");
      inlinePackRegion.innerHTML = `<h3 id="inline-pack-title" tabindex="-1">Production pack for saved version ${valid.revision.revisionNumber}</h3>` +
        (typeof name === "string" && name.trim() ? `<p>${escapeUiText(name)}</p>` : "") + facts +
        `<button type="button" data-inline-pack-close>Close reader</button>`;
      inlinePackKey = inlineKey(after.value.binding, preset, selectedSections);
      inlinePackPending = false;
      inlinePackRegion.hidden = false;
      inlinePackRegion.querySelector<HTMLElement>("#inline-pack-title")!.focus();
    } catch {
      if (request !== inlinePackRequest || !isCurrentMount()) return;
      inlinePackPending = false;
      inlinePackStatus.textContent = "The saved version could not be matched. Reload the project, then try again.";
    }
  };
  inlinePackRegion.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); closeInlinePack(true); }
  });
  const syncPackContext = (on: boolean): void => {
    // The Tee's card replaces the old record note; other garments keep the record as it was.
    packContext.hidden = true;
    const footer = on && projectWorkflow ? headVersion()!.revisionNumber : null;
    if (footer !== packFooterVersion) {
      packFooterVersion = footer;
      renderProductionPack();
    }
    if (!on || journey.step !== "output") {
      if (!inlinePackRegion.hidden || inlinePackPending) closeInlinePack(false);
    }
    if (!on) {
      closeTechPackReader();
      productionPackHost.hidden = false;
      return;
    }
    syncPackIdentity();
    inlinePackOpener.hidden = !styleSavedOnce;
    const head = headVersion();
    setWords(freezeLink, head ? `Keep a copy of version ${head.revisionNumber}'s files` : "Keep a copy of these files");
    if (readerVersion !== null) {
      const reading = styleVersions().find((version) => version.revisionId === readerRevisionId);
      if (!reading) closeTechPackReader();
      else {
        const note = techPackReaderNote(reading);
        if (teeLayout.readerNote.dataset.markup !== note) {
          teeLayout.readerNote.dataset.markup = note;
          teeLayout.readerNote.innerHTML = note;
        }
      }
    }
  };

  refreshPackRecord = () => syncPackContext(teeOutputStep());
  packVersionWords = () => {
    const head = teeOutputStep() ? headVersion() : null;
    return head ? ` · version ${head.revisionNumber}` : "";
  };
  const syncTeeExport = (): void => {
    const on = teeOutputStep();
    // The reader belongs to Export: a change that leaves it takes the reader with it.
    if (!on || journey.step !== "output") closeTechPackReader();
    // Every control goes back before another garment's layout is touched.
    if (!on) teeLayout.arrange(false);
    syncExportCopy(on);
    printHelp.hidden = !on;
    freezeLink.hidden = !on || !projectWorkflow;
    const cad = exportHost.querySelector<HTMLElement>("#dxf-interchange-panel")!;
    if (on && cad.parentElement !== cadMore) {
      cad.before(cadMore);
      cadMore.append(cad);
    } else if (!on && cad.parentElement === cadMore) cadMore.replaceWith(cad);
    cadMore.hidden = !on;
    if (!on) cad.querySelector(".export-reason")?.remove();
    if (on && !cad.querySelector(".export-reason")) {
      const hint = document.createElement("span");
      hint.className = "export-reason";
      hint.textContent = "Choose both files above to enable this check.";
      cad.querySelector("#audit-dxf-return")!.after(hint);
    }
    if (on) teeLayout.arrange(true);
    syncExportReasons(on);
    syncPackContext(on);
    syncTeeScreen(on);
    if (on) syncPrintHelp();
  };

  const openProjectsAt = (task: "project" | "specification", selector: string): void => {
    root.querySelector<HTMLButtonElement>("#studio-nav-projects")!.click();
    projectManager?.reveal(task, selector);
  };
  freezeLink.addEventListener("click", () => openProjectsAt("project", '[data-project-action="freeze-outputs"]'));
  teeLayout.fix.addEventListener("click", () => { if (!refuseWhileHeld()) primaryShown!.run(); });
  teeLayout.fixSecondary.addEventListener("click", () => { if (!refuseWhileHeld()) primaryShown!.runSecondary!(); });
  teeLayout.notes.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button[data-output-note]");
    if (button && !refuseWhileHeld()) notesShown[Number(button.dataset.outputNote)]!.run();
  });
  teeLayout.advice.addEventListener("click", () => {
    setStep("refine");
    outputTitle.focus();
  });
  exportHost.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button) return;
    if (button.hasAttribute("data-inline-pack-read")) {
      void openInlinePack();
    } else if (button.hasAttribute("data-inline-pack-close")) {
      closeInlinePack(true);
    } else if (button.hasAttribute("data-export-choose-size")) {
      focusExportControl("#export-size");
    } else if (button.hasAttribute("data-export-add-artwork")) {
      setStep("fit");
      const artwork = root.querySelector<HTMLDetailsElement>("#style-artwork");
      if (artwork) artwork.open = artworkSectionChoice = true;
      logo.focusLogo();
    } else if (button.hasAttribute("data-pack-edit-name")) {
      openNameDialog();
    } else if (button.hasAttribute("data-pack-save")) {
      packSave();
    } else if (button.dataset.packOpenVersion) {
      openTechPackReader(Number(button.dataset.packOpenVersion), button);
    }
  });
  const draw = (): void => {
    // A redraw replaces the drawing and its coordinate frame, so any preview is invalid.
    canvasDrag = null;
    closeGradeRefresh();
    syncProductionPackCapture();
    logo.prime();
    showLogoOnGarment();
    const flatAvailable = G04_TECHNICAL_FLAT_MAPPINGS[recipe.name] !== undefined;
    const flatButton = root.querySelector<HTMLButtonElement>("#view-flat")!;
    const flatAvailability = root.querySelector<HTMLElement>("#flat-view-availability")!;
    flatButton.disabled = !flatAvailable;
    flatButton.textContent = flatAvailable ? "Technical flat" : "Technical flat · unavailable";
    flatButton.style.cursor = flatAvailable ? "pointer" : "not-allowed";
    flatButton.title = flatAvailable ? "" : `There is no technical drawing for ${garmentScreenName()} yet. Use Pattern or Body.`;
    flatAvailability.hidden = flatAvailable;
    flatAvailability.textContent = flatButton.title;
    if (view === "flat" && !flatAvailable) { setView("pattern"); return; }
    // The Tee's checks sit beside the drawing, so a stored Check view shows the pattern.
    if (view === "check" && teeOutputStep()) { checkViewSetAside = true; setView("pattern"); return; }
    // Another garment reached from the Tee's Check still gets its own Check view.
    if (checkViewSetAside && recipe.name !== "tee") {
      checkViewSetAside = false;
      if (journey.step === "refine" && view === "pattern") { setView("check"); return; }
    }
    const starter = starterOrigin ? starterEntryById(starterOrigin.entryId) : null;
    const activeStarter = activeStarterEntry();
    const starterStatus = root.querySelector<HTMLElement>("#starter-origin-status")!;
    starterStatus.hidden = starter === null;
    const startedFrom = (starter ? screenGarmentName(starter.label) : undefined);
    starterStatus.textContent = !starter ? "" : activeStarter
      ? "Started from " + startedFrom + "."
      : "Started from " + startedFrom + ", then changed for " + targetStyle + ".";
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
    teeNeckbandDescription.textContent = neckbandOutputActive
      ? "Band strip for this size only. Print at 100% and check the 10 cm line."
      : "Rib strip sized from this neckline. Print at 100% and check the 10 cm line.";
    // Said only when something stops the band; a working band needs no note.
    teeNeckbandVLimitation.textContent = !neckbandOutputActive ? ""
      : teeNecklineConflict ? NECKLINE_CONFLICT_NOTE : teeVBandOutputError;
    teeNeckbandVLimitation.hidden = teeNeckbandVLimitation.textContent === "";
    // The frame is rebuilt on every draw; a pan must survive the rebuild.
    const panned = canvasHost.querySelector<HTMLElement>("#inspection-viewport");
    const pan = panned && draftingCamera ? { key: draftingCamera.key, left: panned.scrollLeft, top: panned.scrollTop } : null;
    renderFailure = null;
    try {
      drawCurrentView();
    } catch (error) {
      const alert = document.createElement("p");
      alert.setAttribute("role", "alert");
      alert.dataset.renderFailed = "";
      console.error(error);
      alert.textContent = "The pattern cannot be drawn from these values, so files are paused.";
      renderFailure = alert.textContent;
      canvasHost.replaceChildren(alert);
      root.querySelectorAll<HTMLButtonElement>(`#export-host button, ${FILE_BUTTONS}`).forEach((button) => {
        button.disabled = true;
        button.title = "Files are paused: the pattern cannot be drawn from these values.";
      });
    }
    measurementRail?.refresh();
    syncCanvasFirst();
    applyInspectionPresentation();
    if (pan && cameraHoldActive() && pan.key === draftingSurfaceKey()) {
      const viewport = canvasHost.querySelector<HTMLElement>("#inspection-viewport")!;
      viewport.scrollLeft = pan.left;
      viewport.scrollTop = pan.top;
    }
    syncPatternMeasurementNavigation();
    renderSpatialGuidance();
    syncPreviewToggle();
    const previewTitle = root.querySelector<HTMLElement>("#inspection-title");
    if (previewActive && previewTitle) {
      previewTitle.textContent = previewLabel();
      root.querySelector<HTMLElement>("#inspection-viewport")!.setAttribute("aria-label", `Scrollable ${previewLabel()}`);
      root.querySelector<HTMLElement>("#inspection-toolbar")!.setAttribute("aria-label", `${previewLabel()} controls`);
    }
    syncOutputPanel();
    syncTeeExport();
    syncLogoExports();
    syncExportReader();
    syncLogoProblem();
    narrowWorkspace?.refresh();
    // Slots may have grown or moved: the band re-reads what can be seen once layout settles.
    scheduleBandRecheck();
  };

  const NEW_ARTWORK_FIELDS = ["surface-new-id", "surface-new-kind", "surface-new-role", "surface-new-source", "surface-new-width", "surface-new-height"] as const;
  let clearNewArtworkForm = false;
  const newArtworkDraft = (): { readonly values: ReadonlyMap<string, string>; readonly focus: string | null; readonly selection: [number | null, number | null] } | null => {
    if (clearNewArtworkForm) { clearNewArtworkForm = false; return null; }
    const values = new Map<string, string>();
    for (const id of NEW_ARTWORK_FIELDS) {
      const field = styleHost.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`);
      if (field) values.set(id, field.value);
    }
    if (values.size === 0) return null;
    const active = document.activeElement as HTMLInputElement | null;
    const focus = active && styleHost.contains(active) && NEW_ARTWORK_FIELDS.includes(active.id as never) ? active.id : null;
    return { values, focus, selection: [active?.selectionStart ?? null, active?.selectionEnd ?? null] };
  };
  const restoreNewArtworkDraft = (draft: NonNullable<ReturnType<typeof newArtworkDraft>>): void => {
    // Captured and restored inside one synchronous redraw, so the style and garment cannot change in between.
    for (const [id, value] of draft.values) {
      const field = styleHost.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`);
      if (field && field.value !== value) field.value = value;
    }
    const focused = draft.focus ? styleHost.querySelector<HTMLInputElement>(`#${draft.focus}`) : null;
    if (focused) {
      focused.focus();
      if (draft.selection[0] !== null) focused.setSelectionRange(draft.selection[0], draft.selection[1]); // a caret was only captured from a field that keeps one
    }
  };
  const renderStyleHosts = (
    match: Parameters<typeof styleMarkup>[1], names: readonly string[], plausible: boolean,
  ): void => {
    const tee = recipe.name === "tee";
    const fit = styleMarkup(targetStyle, match, names, plausible, tee);
    // A refused entry is reported at its field. The last result keeps its room, unseen,
    // so nothing moves and no stale match is claimed.
    const lastResult = teeEditStep() && inputErrors().size > 0
      ? [...styleFitHost.querySelectorAll<HTMLElement>("[data-fit-result]")]
        .find((result) => result.dataset.fitResult === targetStyle) : undefined;
    styleFitHost.innerHTML = tee ? fit : "";
    if (lastResult) {
      lastResult.style.visibility = "hidden";
      styleFitHost.querySelector("[data-fit-result]")!.replaceWith(lastResult);
    }
    if (!tee) {
      logo.element.remove();
      // A redraw for any other reason (a check finishing, a size changing) must not take what is being typed
      // into the new-artwork form; only adding the artwork clears it.
      const draft = newArtworkDraft();
      styleHost.innerHTML = fit + gradePlanPanel() + renderSurface();
      if (draft) restoreNewArtworkDraft(draft);
      return;
    }
    // The artwork section is kept, not rebuilt, so focus stays on its controls.
    styleHost.innerHTML = gradePlanPanel();
    // The artwork section leads the Style panel, and is kept rather than
    // rebuilt so focus stays on its controls.
    const inspector = root.querySelector<HTMLElement>("#studio-inspector")!;
    if (inspector.firstElementChild !== logo.element) inspector.prepend(logo.element);
    logo.element.hidden = journey.step !== "fit";
    logo.render();
    const open = artworkSectionChoice ?? !logo.hasLogo();
    artworkSectionShown = open;
    if (logo.element.open !== open) logo.element.open = open;
  };

  /** Which neckline is drawn, said beside the choice; Raglan explains itself only while chosen. */
  const syncTeeNeckline = (): void => {
    const note = root.querySelector<HTMLElement>("#tee-construction-help")!;
    const saved = garmentOptions.tee ?? {};
    const depth = (id: string): string => Number.isFinite(saved[id]) ? ` at ${saved[id]} cm` : "";
    const has = (id: string): boolean => Object.prototype.hasOwnProperty.call(saved, id);
    const raglan = recipe.name === "tee" && teeConstruction === "raglan";
    const kept = [
      ...(has(TEE_V_NECK_DROP_OPTION_ID) ? [`V-neck${depth(TEE_V_NECK_DROP_OPTION_ID)}`] : []),
      ...(has(TEE_SCOOP_NECK_DROP_OPTION_ID) ? [`Scoop${depth(TEE_SCOOP_NECK_DROP_OPTION_ID)}`] : []),
    ];
    const message = !raglan ? "" : "Neckline: crew. Raglan draws crew only." +
      (kept.length ? ` Your ${kept.join(" and ")} ${kept.length > 1 ? "return" : "returns"} with Set-in.` : "");
    // Rewriting an unchanged live region would announce it again on every keystroke.
    if (note.textContent !== message) note.textContent = message;
    note.hidden = !raglan;
    const now = root.querySelector<HTMLElement>("[data-neckline-now]");
    // While the last drawing is held, the line still describes it and nothing moves.
    if (!now || (inputErrors().size > 0 && lastDrawingHeld())) return;
    const v = has(TEE_V_NECK_DROP_OPTION_ID), scoop = has(TEE_SCOOP_NECK_DROP_OPTION_ID);
    // A refused input pauses the draft, so nothing is "drawn now".
    const drawn = inputErrors().size > 0 ? "" : v && scoop ? "Drawn now: crew. V and Scoop are both on; switch one back to crew."
      : v ? "Drawn now: V-neck."
        : scoop ? "Drawn now: Scoop." : "Drawn now: crew.";
    if (now.textContent !== drawn) now.textContent = drawn;
  };

  /** A refused field's words, once: on the Tee the label is already above, so it is
   * only spoken. The full sentence stays the element's text. */
  const showFieldError = (host: HTMLElement, message: string): void => {
    if (host.textContent === message) return;
    const parts = recipe.name === "tee" ? /^([^:]+: )(.+)$/.exec(message) : null;
    if (!parts) {
      host.textContent = message;
      return;
    }
    host.replaceChildren(...[[parts[1]!, "studio-visually-hidden"], [parts[2]!, "field-error-shown"]]
      .filter(([text]) => text !== "").map(([text, name]) => {
      const part = document.createElement("span");
      part.className = name!;
      part.textContent = text!;
      return part;
    }));
  };

  /** Leave the last valid drawing up while an entry is refused. It is a picture only:
   * the design model is already refused, so every output guard behaves as before. */
  const holdLastDrawing = (): void => {
    const section = canvasHost.querySelector<HTMLElement>("#canvas-inspection")!;
    if (section.hasAttribute("data-held")) return;
    section.setAttribute("data-held", "");
    const note = document.createElement("p");
    note.id = "held-drawing-note";
    note.textContent = "Last valid drawing";
    section.querySelector("#inspection-toolbar")!.append(note);
  };

  /** A slotted top's notes for one field, in the order its slot weighs them: the garment's
   * own rule notes, then an unusual value, then a proportion note, which waits behind a rule
   * note on the same field (S1347 DZ-15, DZ-W5). Each is given the field's name for the slot. */
  const slottedFieldNotes = (key: string, fieldName: string, unusual: readonly Note[]): Note[] => {
    const own = (note: Note): boolean => note.field === fieldName || note.field === key;
    const shown = (note: Note): boolean => own(note) && note.level !== "ok"
      && (currentBlockingNotes.has(note) || !ignoredGuidance.has(note.field!));
    const proportion = (note: Note): boolean => RATIO_BOUNDS.some((ratio) => note.text.startsWith(ratio.text));
    const unusualTexts = new Set(unusual.map((note) => note.text));
    const rule = currentNotes.filter((note) => shown(note) && !proportion(note) && !unusualTexts.has(note.text));
    const ratio = currentNotes.filter((note) => shown(note) && proportion(note));
    return [...rule, ...unusual.filter(own), ...ratio].map((note) => ({ ...note, field: fieldName }));
  };
  /** The Tee's field and Ease slots: each shows its one top message, written only on a
   * commit. While a field is typed in, the only change allowed is clearing that field's
   * own validation once the value is valid. */
  const syncMessageSlots = (): void => {
    const slotted = slottedTop();
    if (recipe.name !== "tee" && !slotted) return;
    const errors = inputErrors();
    // A field's help row holds two short lines: its validation, else an unusual-value note.
    // Ease has a slot of its own, big enough for what the number does to the tee.
    const unusual = plausibilityChecks(measurements, activeGuidanceFields());
    const easeNotes = currentNotes.filter((note) => note.field === "ease" && !ignoredGuidance.has("ease"));
    const easeSlot = root.querySelector<HTMLElement>("#ease-slot");
    root.querySelectorAll<HTMLInputElement>("#controls-panel input[data-field], #controls-panel input[data-option]")
      .forEach((input) => {
        const key = input.dataset.field ?? `option-${input.dataset.option}`;
        // Every generated field and option row carries its #error-<key> slot beside the input.
        const fieldHost = root.querySelector<HTMLElement>(`#error-${key}`)!;
        const slot = key === "ease" && easeSlot ? easeSlot : fieldHost;
        const fieldName = input.dataset.field ?? input.dataset.option!;
        let message = slotted
          ? fieldSlotMessage(errors.get(key), slottedFieldNotes(key, fieldName, unusual), fieldName)
          : fieldSlotMessage(errors.get(key), slot === easeSlot ? easeNotes : unusual, fieldName);
        if (recipe.name === "tee" && easeSlot && slot === easeSlot && message && message.level !== "validation") {
          const comparison = teeEaseComparison(measurements.ease, recipeOptions().chestEase !== undefined);
          if (message.text.startsWith(comparison)) message = { ...message, text: comparison };
        }
        if (typingKey !== null) {
          const ownValidationCleared = key === typingKey && slot.dataset.level === "validation" && !errors.has(key);
          if (!ownValidationCleared) return;
          message = null;
        }
        const text = message?.text ?? "";
        // D-2: a note for a field on a page that is not shown is not written (nothing perceivable changes);
        // the page's own sync writes it when the page is shown. The Tee keeps its own behaviour.
        if (slotted && recipe.name !== "tee" && text !== "" && slot.textContent !== text && slot.closest("[hidden]") !== null) return;
        if (message?.level === "validation") showFieldError(slot, text);
        else if (slot.textContent !== text) slot.textContent = text;
        slot.dataset.level = message?.level ?? "";
        syncFieldRestore(key, message?.level === "validation");
        // Outside the Tee the slot is itself a status region, so it is the one voice (RW1).
        if (recipe.name === "tee") announce(`field:${key}`, text);
      });
  };
  /** Ends the typing of one Tee field: its slots may now speak. */
  const commitTyping = (key: string): void => {
    if (typingKey !== key) return;
    typingKey = null;
    draw();
  };

  /** M2-2: a field outside the range Continue requires carries the warn mark (2px --ui-warn, drawn by
   * the stylesheet and replaced by the focus ring while the field has focus); red stays for refusals. */
  const syncOutsideRangeMarks = (): void => {
    const flagged = new Set<string>(implausibleFields(measurements, activeGuidanceFields()));
    root.querySelectorAll<HTMLInputElement>("[data-field]").forEach((inp) => {
      inp.toggleAttribute("data-outside-range", flagged.has(inp.dataset.field!));
    });
  };
  const drawCurrentView = (): void => {
    drawnBlock = null;
    applyDisclosure();
    // On the drafting surface the grid behind the drawing shows through it.
    const surface = draftingSurfaceActive();
    const palette = surface
      ? { ...activeCanvasPalette(screenTheme), background: "transparent" } : activeCanvasPalette(screenTheme);
    const widthProblem = fabricWidthError();
    root.querySelector<HTMLElement>("#error-fabric-width")!.textContent = widthProblem ?? "";
    const widthControl = root.querySelector<HTMLInputElement>("#fabric-width")!;
    widthControl.setAttribute("aria-invalid", String(widthProblem !== null));
    widthControl.setCustomValidity(widthProblem ?? "");
    syncOptionalOptionControls();
    syncTeeNeckline();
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
      && semanticEdits !== null
      ? currentSemanticState()
      : null;
    const draftReading = root.querySelector<HTMLElement>("#draft-measurements")!;
    draftReading.hidden = true;
    root.querySelectorAll<HTMLInputElement>("[data-field], [data-option]").forEach((input) => {
      const key = input.dataset.field ?? `option-${input.dataset.option}`;
      const error = errors.get(key);
      const shown = error ?? "";
      input.setAttribute("aria-invalid", String(!!error));
      input.setCustomValidity(shown);
      // The Tee's slots are written after the notes are known, and only on commit; the
      // slotted tops' slots after the notes are known (renderGuidance).
      if (recipe.name === "tee" || slottedTop()) return;
      // While a field is typed in, only that field may clear its own refusal; the rest waits for the commit.
      if (typingKey !== null && !(key === typingKey && !error)) return;
      showFieldError(root.querySelector<HTMLElement>(`#error-${key}`)!, shown);
      syncFieldRestore(key, !!error);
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
    root.querySelectorAll<HTMLButtonElement>(FILE_BUTTONS).forEach((button) => {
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
      // The crew neckband's own settings stop only its file; the Tee panel says so.
      const crewNeckbandError = button.id === "export-tee-neckband" && teeOutputStep() && !necklineOutputActive
        ? validateTeeNeckbandInputs() : "";
      const placementProblem = button.id === "export-surface-sheet" && logo.hasImageLogo() ? logo.referenceProblem() : null;
      button.disabled = !allowed || needsArtwork || placementProblem !== null
        || neckbandOutputUnavailable || neckbandTechPackUnavailable
        || crewNeckbandError !== "" || (button.id === "export-a0" && a0Status.disabled);
      button.title = button.id === "export-a0" && a0Status.title !== null
        ? a0Status.title
        : !allowed
        ? packageSizeUnsupported
          ? CAD_STANDARD_SIZES_NOTE
          : customOneSizeStyle() && (button.id === "export-techpack" || button.id === "export-projector")
        ? !gradePlanOutputBaseIsSaved() && gradePlanState?.plan ? SIZE_PLAN_SAVE_NOTE
          : gradePlanApproved()
            ? currentGradePlanRun().issues[0] ?? "Confirm your style and checks first."
            : "All-size files need a size plan you have approved."
        // An unsaved output base clears any graded-size selection in
        // syncExportSizes() before the buttons are redrawn.
        : customOneSizeStyle() && gradePlanSelectedLabel !== null && selectedGradePlanSize()?.ready !== true
            ? selectedGradePlanSize()?.issues[0] ?? SIZE_REMOVED_NOTE
          : "Confirm your style and checks first."
        : needsArtwork ? "Add artwork to make this sheet." : placementProblem ?? crewNeckbandError;
      if (button.id === "export-tee-neckband" && hasSelectedSizeVBandControls()
        && (hasActiveVBand() || fittedScoopActive)) {
        button.title = hasConflictingTeeNecklineOptions(recipeOptions())
          ? NECKLINE_CONFLICT_NOTE
          : teeVBandOutputError || (fittedScoopActive
            ? "Export the selected-size Fitted Scoop rectangle; no graded-size band template is supplied."
            : "Export the selected-size V-band strip with its center-front join and registration marks.");
      }
      if (button.id === "export-tee-selected-techpack" && hasSelectedSizeVBandControls()
        && (hasConflictingTeeNecklineOptions(recipeOptions())
          || ((isTeeVNeckActive(recipeOptions()) || fittedScoopActive) && teeVBandOutputError !== ""))) {
        button.title = hasConflictingTeeNecklineOptions(recipeOptions())
          ? NECKLINE_CONFLICT_NOTE
          : teeVBandOutputError;
      }
      if (SELECTED_SIZE_BUTTONS.has(button.id)) button.title = selectedSizeRefusal() || button.title;
    });
    if (errors.size > 0) {
      if (recipe.name === "tee") syncSpatialCue(activeDim);
      const pausedMessage = "Fix the highlighted values to see your pattern.";
      if (lastDrawingHeld()) {
        holdLastDrawing();
      } else {
        // The words are written only when they change, so a redraw never speaks them again.
        const pausedView = previewActive ? "assembled" : view;
        const standing = canvasHost.querySelector<HTMLElement>("p[data-paused]");
        if (!(standing && standing.dataset.paused === pausedView && standing.textContent === pausedMessage)) {
          canvasHost.innerHTML = inspectionMarkup(
            `<p role="status" data-paused="${pausedView}">${pausedMessage.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`,
            pausedView);
          if (uiqInspectionToolbarEnabled) {
            applyInspectionToolbarCandidate(canvasHost);
            canvasHost.querySelector<HTMLElement>("#inspection-toolbar")!.classList.add("uiq-inspection-toolbar--opaque");
          }
        }
      }
      renderGuidance([...errors.entries()].map(([field, text]) => ({ level: "warn", field, text })));
      const visibleStyles = stylesForCurrentStarter();
      renderStyleHosts(matchStyle(styleMatchMeasurements(), targetStyle, visibleStyles, recipeOptions()), styleNames(visibleStyles), false);
      syncSurfaceValidity();
      syncSurfaceAssetPreviews();
      syncOutsideRangeMarks();
      renderJourney();
      syncSaveFailure();
      return;
    }
    if (recipe.name === "jeans" && (!jeansDraftReview?.ready || !jeansRunReview?.ready)) {
      const unavailableMarkup = previewActive
        ? `<p role="status" data-jeans-assembled-paused>${JEANS_PAUSE_NOTE}</p>`
        : view === "body"
          ? `<p role="status" data-jeans-body-paused>${JEANS_PAUSE_NOTE}</p>`
          : `<p role="status" data-jeans-output-paused>${JEANS_PAUSE_NOTE}</p>`;
      canvasHost.innerHTML = inspectionMarkup(unavailableMarkup, previewActive ? "assembled" : view);
      const notes = [...jeansDraftReview!.notes, ...jeansRunReview!.notes];
      const materialNote = materialCompatibilityNote();
      renderGuidance(materialNote ? [...notes, materialNote] : notes);
      updateMaterialClarity(materialNote ? [...notes, materialNote] : notes);
      const visibleStyles = stylesForCurrentStarter();
      renderStyleHosts(matchStyle(styleMatchMeasurements(), targetStyle, visibleStyles), styleNames(visibleStyles), false);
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
    // A material note only where it changes a decision. The fabric's stretch
    // assumption is for choosing fabric, so Check and Export leave it out; a
    // starting garment with its own material intent has no generic suggestion.
    const reviewing = journey.step === "refine" || journey.step === "output";
    // No garment states the fabric's preset stretch, woven or knit: it is not a proven
    // minimum, and the Ease warning and its action already guide the user
    // (owner, 2026-12-03; S1347 DZ-13 for the Tee, DZ-W2 for every other garment).
    const fabricText = recipe.name === "tee" || recipe.name === "jeans" || activeStarter || reviewing ? ""
      : recipe.name === "crewneck" || isHoodie ? "Fabric choice does not change this pattern; test your band rib."
        : isJogger ? "Drafted for knit fabric." : "";
    const fabricNote: readonly Note[] = fabricText === "" ? [] : [{ level: "info", field: "ease", text: fabricText }];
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
    if (surfaceBaseBlock && errors.size === 0 && semanticSizeReady(0)
      && (journey.step === "measure" || journey.step === "fit")) {
      const active = activeMeasurementFields();
      const rows = draftMeasurements(surfaceBaseBlock, recipeForCurrentOutputs().poms,
        recipe.name === "shorts" ? [...active, "shortsInseam"] : active);
      const definitions = getFieldDefinitions(recipe.name);
      const comparison = rows.map(({ field, value, label }) => {
        const body = definitions.find((definition) => definition.inputKey === field && definition.inputKind === "measurement")?.semanticKind === "BODY_MEASURE";
        const entered = field === "shortsInseam" ? recipeOptions().shortsInseam! : measurements[field];
        const ease = Math.round((value - entered) * 10) / 10;
        return "<li><strong>" + escapeUiText(fieldScreenName(field)) + "</strong><span>"
          + (body ? "Body " : "Entered ") + entered + " cm &middot; Draft <span data-finished=\"" + field + "\">"
          + value + " cm</span>" + (body ? " &middot; Ease " + (ease > 0 ? "+" : "") + ease + " cm" : "")
          + "</span><small>" + escapeUiText(label) + "</small></li>";
      }).join("");
      draftReading.hidden = rows.length === 0;
      draftReading.innerHTML = "<h3>Base-size pattern measurements</h3><ul>" + comparison + "</ul>";
    }
    const surfaceFrames = surfacePlacementsNow().length === 0 || !semanticSizeReady(0) || surfaceBaseBlock === null
      ? null
      : pieceFrames(surfaceBaseBlock, currentAllowances(), (placement) => inkOf(placement));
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
    // Surface artwork warnings ride the same panel: same warn-only contract, same
    // dismissal, same Review-to-control path. They never gate exports. Nesting-
    // intelligence warnings are planning advice with the same contract.
    const advisoryNotes: Note[] = [
      ...surfaceGuidance(surfaceBook, surfaceKey(recipe.name, targetStyle), targetStyle,
        // The Tee front is judged by its print area, not by the cut box.
        recipe.name === "tee" ? undefined : surfaceFrames ?? undefined),
      // Measure and Style show the reason beside the drawing instead.
      ...(recipe.name === "tee" && !teeEditStep() ? logo.guidance() : []),
      ...[...nestIntelErrors()].map(([field, text]) => ({ field, level: "warn" as const, text })),
    ];
    const listedNotes: Note[] = [
      ...(sourceCannotDraft ? [] : [
        ...(jeansAssessment?.guidance ?? guideCurrentRecipe(measurements, constructionGuidanceOptions).filter((note) =>
          recipe.name !== "fitted" || customOneSizeStyle()
            || note.field !== "option-bustApexVertical")),
        ...fittedRunClearanceNotes(),
        ...k04RunProblems(),
      ]),
      ...failedChecks,
      ...(semanticEdits && semanticState?.source.status === "checking"
        ? [{ level: "info" as const, field: "semantic-edit", text: "Checking your pattern edits. Files wait until it is done." }]
        : []),
      ...editIssueNotes(editIssues),
      ...fabricNote,
      ...(materialNote ? [materialNote] : []),
      ...advisoryNotes,
    ];
    // One fault, one line: when the sleeve-cap note already says it, with its Bicep action,
    // the failed "Sleeve-cap ease" check is not listed a second time (it stays in the check list).
    const capNoteShown = listedNotes.some((note) => note.level === "warn" && note.field === "bicep"
      && /armhole/i.test(note.text) && !note.text.startsWith("Sleeve-cap ease:"));
    const guidanceNotes = capNoteShown ? listedNotes.filter((note) => !note.text.startsWith("Sleeve-cap ease:")) : listedNotes;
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
        })), palette)
        : `<p role="status">${escapeUiText(run.issues[0]!)}</p>`;
    } else if (view === "nest") {
      canvasContent = semanticRunReady()
        ? renderNest(gradeRecipeRun(recipeForCurrentOutputs(), measurements, recipe.sizes, recipeOptions()), palette)
        : `<p role="status" data-semantic-output-paused>Review your pattern edits to see the layout.</p>`;
    } else if (view === "fabric") {
      renderNestIntel(NaN, NaN);
      const k04FabricProblem = nestScope === "marker" ? k04RunProblem() : k04SizeProblem(selectedOutputStep());
      if (k04FabricProblem) {
        canvasContent = `<p role="alert" data-box-pleat-output-paused>${escapeUiText(k04FabricProblem.text)}</p>`;
      } else if (fabricWidthError()) {
        canvasContent = `<p role="status">${fabricWidthError()} Fix the fabric width to see the layout.</p>`;
      } else if (recipe.name === "fitted" && nestScope === "marker" && !fittedRunClearanceValid()) {
        canvasContent = `<p role="status">${escapeUiText(markerAvailabilityTitle())}</p>`;
      } else if (customOneSizeStyle() && nestScope === "marker" && !canExportRun()) {
        canvasContent = `<p role="status">${escapeUiText(!gradePlanOutputBaseIsSaved() && gradePlanState?.plan
          ? SIZE_PLAN_SAVE_NOTE : currentGradePlanRun().issues[0]!)}</p>`;
      } else if (customOneSizeStyle() && nestScope === "single" && gradePlanSelectedLabel !== null
        && selectedGradePlanSize()?.ready !== true) {
        canvasContent = `<p role="status">${escapeUiText(selectedGradePlanSize()?.issues[0] ?? SIZE_REMOVED_NOTE)}</p>`;
      } else if (nestScope === "marker" ? !semanticRunReady() : !semanticSizeReady(selectedOutputStep())) {
        canvasContent = `<p role="status" data-semantic-output-paused>Review your pattern edits to see the layout.</p>`;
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
          nest.placed, nest.fabricWidth, nest.fabricLength, nest.utilization, nest.fits, palette);
        if (customOneSizeStyle() && nestScope === "marker") {
          const exceptions = pomExceptionRows(currentGradePlanRun().sizes);
          if (exceptions.length > 0) canvasContent += `<p class="grade-plan-pom-exceptions" role="note">` +
            `Not applicable in your size plan: ${exceptions.map((entry) => `${escapeUiText(entry.sizeLabel)} · ${escapeUiText(entry.pomLabel)} — ${escapeUiText(entry.reason)}`).join("; ")}</p>`;
        }
        renderNestIntel(nest.fabricLength, nest.utilization);
      }
    } else if (view === "check") {
      const teeStop = (): OutputProblem | undefined => recipe.name === "tee"
        ? outputProblems().find((problem) => problem.files === undefined || problem.selectedSize) : undefined;
      const dismissedGuidance = guidanceNotes.filter((note) =>
        note.level === "warn" && note.field !== undefined && ignoredGuidance.has(note.field));
      const currentCheckReport = (): ReturnType<typeof garmentReport> => {
        const checkRecipe = recipeForCurrentOutputs();
        return recipe.name === "jeans" && checkRecipe.draft === recipe.draft
          ? jeansAssessment!.report!
          : garmentReportForCurrentStyle(checkRecipe);
      };
      const stop = semanticSizeReady(0) ? teeStop() : undefined;
      canvasContent = semanticSizeReady(0)
        ? checkMarkup(currentCheckReport(), valid, dismissedGuidance,
          customOneSizeStyle(), gradePlanApproved(), gradePlanOutputBaseIsSaved(), !!gradePlanState?.plan,
          stop?.text ?? null, stop?.selectedSize,
          semanticEdits === null ? null : { baseLabel: recipe.sizes.find((size) => size.step === 0)!.label, groups: groupEditIssues(editIssues) })
          + (customOneSizeStyle() ? sizeRunMarkup() : "")
        : `<p role="status" data-semantic-output-paused>${EDITS_PAUSE_CHECKS_NOTE}</p>`
          + (editIssues.length === 0 ? "" : editIssueListMarkup(groupEditIssues(editIssues), "Sizes to fix"));
    } else if (view === "spec" && customOneSizeStyle()) {
      const outputRecipe = recipeForCurrentOutputs();
      canvasContent = customOneSizeSpecMarkup(
        semanticSizeBlock(0), measurements, outputRecipe.poms, semanticSizeReady(0), outputRecipe.name,
      );
    } else if (view === "spec") {
      if (k04RunProblem()) {
        canvasContent = `<p role="alert" data-box-pleat-output-paused>${escapeUiText(k04RunProblem()!.text)}</p>`;
      } else if (!semanticRunReady()) {
        canvasContent = `<p role="status" data-semantic-output-paused>Review your saved pattern edits to see these measurements.</p>`;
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
        // This view judges artwork by the cut box. A Tee image logo has its own
        // print area, so it is shown on the garment drawing only.
        placements: recipe.name === "tee"
          ? surfacePlacementsNow().filter((item) => frontRecordKind(item) !== "logo" || !item.assetId)
          : surfacePlacementsNow(),
        colorHex: fabric,
        texture: appearance.texture,
        shine: appearance.shine,
        sizeReady,
        block: sizeReady ? semanticSizeBlock(outputStep) : null,
        measureText: technicalFlatTextMeasurer,
      });
    } else if (view === "body") {
      if (bodyFigureOn) {
        const shown: readonly FigureView[] = bodyCroquisView === "front-back" ? ["front", "back"] : [bodyCroquisView];
        const baseBlock = bodyGarmentOn && semanticSizeReady(0) ? semanticSizeBlock(0) : null;
        const overlays = new Map<FigureView, ReturnType<typeof garmentOverlay>>();
        if (baseBlock) for (const v of shown) overlays.set(v, garmentOverlay(baseBlock, measurements, v, recipe.name, palette));
        canvasContent = renderFigures(measurements, shown, {
          used: recipe.fields, hems: (v) => overlays.get(v)?.hems ?? [], palette,
          ...(baseBlock ? { overlay: (v: FigureView) => overlays.get(v)?.svg ?? "" } : {}),
        });
        if (bodyGarmentOn) {
          canvasContent += `<p class="figure-garment-note" role="status" data-figure-garment-note>${escapeUiText(
            baseBlock ? overlayNote([...overlays.values()]) : "The pattern cannot be drawn at this size yet, so the garment is not placed.")}</p>`;
        }
      } else if (recipe.name === "jeans") {
        // The earlier Jeans readiness gate returns before rendering unless both
        // reviews are ready, so this is the already-approved shared source block.
        if (bodyCroquisView === "side") {
          canvasContent = '<p role="status" data-jeans-body-side-unavailable>Jeans have no side view yet. Choose front, back, or both.</p>';
        } else if (bodyCroquisView === "front") {
          canvasContent = renderJeansBody(jeansRepresentationBlock!, "front", palette);
        } else if (bodyCroquisView === "back") {
          canvasContent = renderJeansBody(jeansRepresentationBlock!, "back", palette);
        } else {
          canvasContent = renderJeansBodyPair(jeansRepresentationBlock!, palette);
        }
        if (semanticEdits !== null && jeansRepresentationBlock !== null) {
          canvasContent += '<p class="semantic-edit-preview-notice" role="status" data-jeans-edit-preview-notice>Your pattern edits do not show in this drawing.</p>';
        }
      } else if (bodyCroquisView === "side") {
        canvasContent = isTrouser
          ? renderTrouserSide(measurements, recipeOptions(), palette)
          : isShorts
            ? renderShortsSide(measurements, recipeOptions(), palette)
            : renderSideCroquis(measurements, isTop ? "upper" : "lower", palette);
      } else if (!isTop) {
        canvasContent = isTrouser
          ? bodyCroquisView === "front"
            ? renderTrouserBody(measurements, recipeOptions(), "front", palette)
            : bodyCroquisView === "back"
              ? renderTrouserBody(measurements, recipeOptions(), "back", palette)
              : renderTrouserBodyPair(measurements, recipeOptions(), palette)
          : isShorts
            ? bodyCroquisView === "front"
              ? renderShortsBody(measurements, recipeOptions(), "front", palette)
              : bodyCroquisView === "back"
                ? renderShortsBody(measurements, recipeOptions(), "back", palette)
                : renderShortsBodyPair(measurements, recipeOptions(), palette)
            : isJogger
              ? bodyCroquisView === "front"
                ? renderJoggerBody(measurements, recipeOptions(), "front", palette)
                : bodyCroquisView === "back"
                  ? renderJoggerBody(measurements, recipeOptions(), "back", palette)
                  : renderJoggerBodyPair(measurements, recipeOptions(), palette)
              : renderSkirtBody(measurements, recipeOptions(), palette);
      } else if (isHoodie) {
        canvasContent = bodyCroquisView === "front"
          ? renderHoodieBody(measurements, recipeOptions(), "front", palette)
          : bodyCroquisView === "back"
            ? renderHoodieBody(measurements, recipeOptions(), "back", palette)
            : renderHoodieBodyPair(measurements, recipeOptions(), palette);
      } else if (bodyCroquisView === "front") {
        canvasContent = renderBody(measurements, hasSleeve, recipe.frontNeckline?.(measurements, recipeOptions()), recipe.strapWidth?.(measurements), "front", poloVisual(), wovenBodyNeckline(), wovenBodyLowerShape(), undefined, palette);
      } else if (bodyCroquisView === "back") {
        canvasContent = renderBody(measurements, hasSleeve, recipe.backNeckline?.(measurements), recipe.strapWidth?.(measurements), "back", poloVisual(), wovenBodyNeckline(), wovenBodyLowerShape(), racerbackBodyControlOffsetCm(), palette);
      } else {
        canvasContent = renderBodyPair(measurements, hasSleeve, recipe.frontNeckline?.(measurements, recipeOptions()), recipe.backNeckline?.(measurements), recipe.strapWidth?.(measurements), poloVisual(), wovenBodyNeckline(), wovenBodyLowerShape(), racerbackBodyControlOffsetCm(), palette);
      }
    } else {
      const k04Problem = k04SizeProblem(selectedOutputStep());
      const block = semanticSizeBlock(selectedOutputStep());
      if (k04Problem) {
        canvasContent = `<p role="alert" data-box-pleat-output-paused>${escapeUiText(k04Problem.text)}</p>`;
      } else if (!semanticSizeDrawable(selectedOutputStep()) || block === null) {
        canvasContent = `<p role="status" data-semantic-output-paused>Review your pattern edits to see this size.</p>` + editPanelHtml(null);
      } else {
        const outputRecipe = recipeForCurrentOutputs();
        const pieces = blockPieces(block);
        drawnBlock = block;
        if (!pieces.some((piece) => piece.name === selectedPieceName)) selectedPieceName = pieces[0].name;
        canvasContent = renderBlueprint(
          pieces,
          { active: selectedPieceName!, notches: notchesForRecipeOptions(outputRecipe, recipeOptions(outputRecipe), block), allowances: outputRecipe.allowances,
            layout: recipe.name === "polo" ? "polo" : "linear", annotationMode: "external", palette, trimTop: true,
            showGrid: !surface });
        canvasContent += patternAnnotationKeyMarkup(
          pieces,
          patternMeasurementNavigation?.garment === recipe.name ? patternMeasurementNavigation.pieceName : null,
          patternMeasurementFeedback,
        );
      }
    }
    const assembled = recipe.name === "jeans"
      ? renderJeansAssembled(jeansRepresentationBlock!, palette)
      : recipe.name === "crewneck"
      ? renderCrewneckFigure(measurements, fabric, recipeOptions(), palette)
      : isHoodie
        ? renderHoodieGarment(measurements, fabric, recipeOptions(), palette)
        : isTop
        ? renderGarment(measurements, fabric, hasSleeve,
           recipe.frontNeckline?.(measurements, recipeOptions()), recipe.backNeckline?.(measurements), recipe.strapWidth?.(measurements), poloVisual(), wovenShirtVisual(), palette)
        : isTrouser
          ? renderTrouserGarment(measurements, fabric, recipeOptions(), palette)
          : isShorts
            ? renderShortsGarment(measurements, fabric, recipeOptions(), palette)
            : isJogger
              ? renderJoggerGarment(measurements, fabric, recipeOptions(), palette)
              : renderSkirtGarment(measurements, fabric, recipeOptions(), palette);
    const assembledPreview = applyAppearanceToSvg(assembled, fabric, appearance);
    const assembledEditNotice = semanticEdits
      ? '<p class="semantic-edit-preview-notice" role="status">This drawing does not show your pattern edits.</p>'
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
    if (surface && canvasHost.querySelector(previewActive ? "#garment-host svg" : "#analysis-host svg")) {
      canvasHost.querySelector<HTMLElement>("#canvas-inspection")!.dataset.surfaceKey = draftingSurfaceKey();
    }
    logo.draw(canvasHost);
    syncRangeIndicators();
    // One sanity read for the whole frame: are the numbers a real body? It gates
    // every green "validated" signal — the check banner, the style ✓ — and flags
    // the offending fields, so geometry passing can never masquerade as "ready".
    const plausible = valid;
    renderGuidance(guidanceNotes, new Set(advisoryNotes));
    updateMaterialClarity(guidanceNotes);
    // Style = prescriptive: the gap from current measurements to the chosen target.
    const visibleStyles = stylesForCurrentStarter();
    renderStyleHosts(matchStyle(styleMatchMeasurements(), targetStyle, visibleStyles, recipeOptions()), styleNames(visibleStyles), plausible);
    syncSurfaceValidity();
    syncSurfaceAssetPreviews();
    // Amber-outline any measurement input whose value is out of plausible range
    // (same outline convention as the fabric swatches). Controls aren't re-rendered
    // per draw, so this is applied imperatively.
    syncOutsideRangeMarks();
    // The body SVG was just re-rendered; restore any active dimension spotlight.
    if (activeDim !== null) spotlight(activeDim);
    renderJourney();
    syncSaveFailure();
    // After the step bar, so a refit sees the final height.
    if (recipe.name === "tee") syncSpatialCue(activeDim);
  };

  const shellElement = root.querySelector<HTMLElement>("#infini-shell")!;
  const garmentHost = root.querySelector<HTMLElement>("#garment-toggle-host")!;
  const hemInput = root.querySelector<HTMLInputElement>("#hem-length")!;
  const hemError = root.querySelector<HTMLElement>("#hem-length-error")!;
  const templatePreviewHost = root.querySelector<HTMLElement>("#template-preview")!;
  // Sleeve construction lives with the Style choices it changes.
  styleFitHost.before(root.querySelector<HTMLElement>("#tee-construction-controls")!);
  /**
   * Tee Style reads sleeve, neckline, ease, fit direction, fabric, colour, then
   * artwork. Other garments keep their order. Nodes move only when the garment
   * changes kind, so focus is never pulled out from under someone typing.
   */
  const placeTeePanels = (tee: boolean): void => {
    const inspector = root.querySelector<HTMLElement>("#studio-inspector")!;
    if (inspector.hasAttribute("data-tee-order") === tee) return;
    inspector.toggleAttribute("data-tee-order", tee);
    const controls = root.querySelector<HTMLElement>("#controls-panel")!;
    const guidance = root.querySelector<HTMLElement>("#guidance-details")!;
    if (tee) {
      root.querySelector<HTMLElement>("#tee-construction-controls")!.after(controls);
      guidance.before(styleHost);
    } else {
      guidance.before(controls);
      root.querySelector<HTMLElement>("#stretch-host")!.before(styleHost);
    }
  };

  const drawnPieces = (): readonly Piece[] => drawnBlock ? blockPieces(drawnBlock) : [];
  /** The typed field's own validation, asked about a length not yet applied. */
  /** Asks whether a proposed Length would be refused, without keeping anything of the question:
   * a relation (armhole against length) refuses at the field whose change tipped it, so the
   * proposal is judged as the Length being the one that changed, and the trigger is put back. */
  const lengthError = (next: number, proposal = true): string | null => {
    const current = measurements;
    const trigger = relationTrigger;
    measurements = { ...measurements, length: next };
    if (proposal) relationTrigger = "length";
    try {
      return inputErrors().get("length") ?? null;
    } finally {
      measurements = current;
      relationTrigger = trigger;
    }
  };
  /** Drag, keys and the panel field all enter through the canonical Length input. */
  const commitLength = (raw: string): void => {
    const input = root.querySelector<HTMLInputElement>('#controls-panel input[data-field="length"]')!;
    hemRefusal = null;
    input.value = raw;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  /** The Length range in force: the active template's control, otherwise the field's own. */
  const lengthRange = (): { readonly min: number; readonly max: number } => {
    const rule = activeStarterEntry()?.supportedControls.find((control) => control.fieldId === "length");
    const field = FIELDS.find((candidate) => candidate.id === "length")!;
    return { min: rule?.min ?? field.min, max: rule?.max ?? field.max };
  };
  const refuseLength = (message: string, typed: string): void => {
    const { min, max } = lengthRange();
    const next = Number(typed.trim());
    const range = !Number.isFinite(next) || next < min || next > max;
    hemRefusal = {
      message: `${range ? `Length must be ${min}–${max} cm.` : message} The pattern stays at ${measurements.length} cm.`,
      length: measurements.length, typed,
    };
    syncHemFeedback();
  };
  const syncHemFeedback = (): void => {
    if (hemRefusal && hemRefusal.length !== measurements.length) hemRefusal = null;
    hemInput.value = hemRefusal?.typed ?? (Number.isFinite(measurements.length) ? String(measurements.length) : "");
    const fieldError = hemRefusal?.message ?? lengthError(measurements.length, false);
    hemInput.setAttribute("aria-invalid", String(fieldError !== null));
    if (hemError.textContent !== (fieldError ?? "")) hemError.textContent = fieldError ?? "";
    hemError.dataset.level = "validation";
    // The Measure step's Length field is the same slot there (syncMessageSlots).
    syncMessageSlots();
    syncHemBand();
  };
  /** Marks the row the active message is about, so it stands out from rows merely linked to the piece. */
  const syncHemBand = (): void => {
    // The row the active message is about stands out from rows merely linked to the piece.
    const sourceField = teeEditStep() ? committedBlocker?.field : undefined;
    const sourceRow = sourceField === undefined ? null
      : root.querySelector(`#controls-panel input[data-field="${sourceField}"], #controls-panel input[data-option="${sourceField}"]`)
        ?.closest<HTMLElement>(".tee-field") ?? null;
    root.querySelectorAll<HTMLElement>(".tee-field[data-message-source]").forEach((row) => {
      if (row !== sourceRow) row.removeAttribute("data-message-source");
    });
    if (sourceRow && !sourceRow.hasAttribute("data-message-source")) sourceRow.setAttribute("data-message-source", "");
  };
  /** Scrolling a panel or resizing the window can hide or reveal a slot: the band then takes
   * or gives back its message, at most once a frame and never while a field is typed in. */
  let bandFrame = 0;
  const recheckBand = (): void => {
    bandFrame = 0;
    if (typingKey !== null || !root.isConnected) return;
    const atField = blockerSlotField !== null && fieldSlotOnScreen(blockerSlotField);
    if (journeyHost.hasAttribute("data-blocker-at-field") !== atField) journeyHost.toggleAttribute("data-blocker-at-field", atField);
    syncHemBand();
  };
  const scheduleBandRecheck = (): void => {
    if (bandFrame !== 0 || recipe.name !== "tee") return;
    bandFrame = (window.requestAnimationFrame ?? ((callback: FrameRequestCallback) => window.setTimeout(callback, 16)))(recheckBand);
  };
  root.addEventListener("scroll", scheduleBandRecheck, true);
  addMountWindowListener("resize", scheduleBandRecheck);
  const syncPatternKeyDisclosure = (): void => {
    const key = canvasHost.querySelector<HTMLElement>("#pattern-annotation-key");
    if (!key || key.querySelector("#pattern-key-toggle")) return;
    key.dataset.collapsed = String(!patternKeyOpen);
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.id = "pattern-key-toggle";
    toggle.textContent = "Pieces & cutting";
    toggle.setAttribute("aria-expanded", String(patternKeyOpen));
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      patternKeyOpen = !patternKeyOpen;
      draw();
      root.querySelector<HTMLButtonElement>("#pattern-key-toggle")?.focus();
    });
    key.prepend(toggle);
  };
  const syncGarmentPanel = (): void => {
    root.querySelector<HTMLElement>("#garment-panel-title")!.textContent = garmentScreenName();
    const origin = root.querySelector<HTMLElement>("#garment-panel-origin")!;
    const starter = starterOrigin ? starterEntryById(starterOrigin.entryId) : null;
    origin.hidden = !starter;
    origin.textContent = starter ? `Started from ${screenGarmentName(starter.label)}` : "";
    root.querySelector<HTMLButtonElement>("#open-templates")!.hidden =
      !STARTER_REGISTRY.entries.some((entry) => entry.recipeId === recipe.name);
    const pieces = drawnPieces();
    root.querySelector<HTMLElement>("#garment-panel-pieces")!.replaceChildren(...pieces.map((piece) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.dataset.garmentPiece = piece.name;
      chip.textContent = piece.name;
      chip.setAttribute("aria-pressed", String(piece.name === selectedPieceName));
      return chip;
    }));
    const selected = pieces.find((piece) => piece.name === selectedPieceName);
    root.querySelector<HTMLElement>("#garment-panel-piece")!.hidden = !selected;
    root.querySelector<HTMLButtonElement>("#garment-panel-measure")!.hidden = !selected;
    if (selected) {
      const bounds = pieceBounds(selected);
      root.querySelector<HTMLElement>("#garment-panel-piece-name")!.textContent = selected.name;
      root.querySelector<HTMLElement>("#garment-panel-piece-size")!.textContent =
        `${bounds.width.toFixed(1)} × ${bounds.height.toFixed(1)} cm sew line${selected.onFold ? " · half, cut on fold" : ""}`;
    }
    root.querySelector<HTMLElement>("#hem-panel")!.hidden = recipe.name !== "tee";
  };
  let renderedPreview = "";
  const renderTemplatePreview = (): void => {
    const entry = previewEntry;
    if (!entry) {
      templatePreviewHost.hidden = true;
      templatePreviewHost.replaceChildren();
      renderedPreview = "";
    } else {
      const overlay = templateOverlayMarkup({ entry, recipe, measurements, options: recipeOptions() });
      const differences = templateDifferences(entry, measurements);
      const markup = `<h3 id="template-preview-title" tabindex="-1">${escapeUiText(screenGarmentName(entry.label))}</h3>`
        + `<p>${escapeUiText(starterScreenText(entry).about)}</p>${overlay}`
        + (differences.length ? `<ul class="template-differences">${differences.map((line) => `<li>${escapeUiText(line)}</li>`).join("")}</ul>` : "")
        + `<div class="template-actions"><button id="template-apply" type="button">Apply template</button>`
        + `<button id="template-cancel" type="button">Close preview</button></div>`;
      if (markup !== renderedPreview) {
        renderedPreview = markup;
        templatePreviewHost.innerHTML = markup;
        const card = garmentHost.querySelector<HTMLElement>(`[data-starter-entry="${entry.entryId}"]`)!;
        const picture = card.querySelector(".catalog-preview");
        if (!overlay && picture) templatePreviewHost.querySelector("p")!.after(picture.cloneNode(true));
        const limits = card.querySelector("details")!.cloneNode(true) as HTMLElement;
        limits.removeAttribute("id");
        // The preview already leads with what the starter is; the details keep the rest.
        limits.querySelector("p")?.remove();
        templatePreviewHost.append(limits);
      }
      templatePreviewHost.hidden = false;
    }
    garmentHost.querySelectorAll<HTMLElement>("[data-starter-entry-id]").forEach((card) => {
      card.toggleAttribute("data-previewing", card.dataset.starterEntryId === entry?.entryId);
    });
  };
  const syncCanvasFirst = (): void => {
    shellElement.dataset.garmentView = journey.step !== "start" ? "none"
      : chooserOpen ? "chooser" : templatesOpen ? "templates" : "garment";
    // Work on a design claims it: past the chooser, or with changes of the person's own.
    garmentChosen ||= !chooserOpen || editedSinceSave;
    shellElement.toggleAttribute("data-garment-fresh", !garmentChosen);
    // Until a first choice no card is pressed, matching what the chooser shows.
    GARMENTS.forEach((garment) => root.querySelector(`#garment-${garment.name}`)
      ?.setAttribute("aria-pressed", String(garmentChosen && garment.name === recipe.name)));
    const note = root.querySelector<HTMLElement>("#help-starter-note")!;
    const status = root.querySelector<HTMLElement>("#starter-origin-status")!;
    note.hidden = status.hidden;
    note.textContent = status.textContent;
    garmentHost.querySelectorAll<HTMLElement>("[data-starter-entry]").forEach((card) => {
      card.toggleAttribute("data-other-recipe",
        starterEntryById(card.dataset.starterEntry!)?.recipeId !== recipe.name);
    });
    syncGarmentPanel();
    syncPatternKeyDisclosure();
    syncHemFeedback();
    renderTemplatePreview();
  };

  const syncSearchState = (): void => {
    garmentHost.dataset.searching = String(root.querySelector<HTMLInputElement>("#starter-catalog-search")!.value.trim() !== "");
  };
  garmentHost.addEventListener("input", syncSearchState);
  garmentHost.addEventListener("keyup", syncSearchState);
  garmentHost.addEventListener("click", syncSearchState);

  const showGarmentSurface = (next: "chooser" | "templates" | "garment"): void => {
    garmentChosen ||= next !== "chooser";
    chooserOpen = next === "chooser";
    templatesOpen = next === "templates";
    previewEntry = null;
    draw();
  };
  root.querySelector<HTMLButtonElement>("#change-garment")!.addEventListener("click", () => {
    showGarmentSurface("chooser");
    garmentHost.querySelector<HTMLElement>('.garment-card[aria-pressed="true"]')?.focus();
  });
  root.querySelector<HTMLButtonElement>("#open-templates")!.addEventListener("click", () => {
    showGarmentSurface("templates");
    root.querySelector<HTMLButtonElement>("#templates-back")!.focus();
  });
  root.querySelector<HTMLButtonElement>("#templates-back")!.addEventListener("click", () => {
    showGarmentSurface("garment");
    root.querySelector<HTMLButtonElement>("#open-templates")!.focus();
  });
  root.querySelector<HTMLElement>("#garment-panel-pieces")!.addEventListener("click", (event) => {
    const name = (event.target as Element).closest<HTMLElement>("[data-garment-piece]")?.dataset.garmentPiece;
    if (name === undefined || refuseWhileHeld()) return;
    selectedPieceName = name;
    draw();
    [...root.querySelectorAll<HTMLButtonElement>("[data-garment-piece]")]
      .find((chip) => chip.dataset.garmentPiece === name)?.focus();
  });
  root.querySelector<HTMLButtonElement>("#garment-panel-measure")!.addEventListener("click", () => {
    if (refuseWhileHeld()) return;
    activatePatternPiece(drawnPieces().findIndex((piece) => piece.name === selectedPieceName));
    // Asking for the related measurements is the user-initiated move; picking the piece alone is not.
    const destination = patternMeasurementNavigation?.destinations[0];
    if (destination) navigateToPatternMeasurementPage(0);
  });
  hemInput.addEventListener("change", () => {
    if (refuseWhileHeld()) return;
    const raw = hemInput.value.trim();
    const next = raw === "" ? NaN : Number(raw);
    const error = lengthError(next);
    if (error) refuseLength(error, hemInput.value);
    else if (next !== measurements.length) commitLength(raw);
    else { hemRefusal = null; syncHemFeedback(); }
  });

  const switchHost = root.querySelector<HTMLElement>("#switch-confirm")!;
  const switchCancel = root.querySelector<HTMLButtonElement>("#switch-confirm-cancel")!;
  let pendingSwitch: (() => void) | null = null;
  let disposeSwitchFocus: (() => void) | null = null;
  const closeSwitchConfirm = (): void => {
    pendingSwitch = null;
    switchHost.hidden = true;
    disposeSwitchFocus?.();
    disposeSwitchFocus = null;
  };
  registerMountCleanup(closeSwitchConfirm);
  const unsavedEdits = (): boolean => editedSinceSave && persistentOutputRevision !== savedPersistentOutputRevision;
  /** Ask before a garment or template change would drop unsaved work or pattern edits. */
  const guardSwitch = (targetRecipe: string, proceed: () => void): void => {
    const losesEdits = semanticEdits !== null && targetRecipe !== recipe.name;
    if (!unsavedEdits() && !losesEdits) { proceed(); return; }
    pendingSwitch = proceed;
    root.querySelector<HTMLElement>("#switch-confirm-detail")!.textContent = losesEdits
      ? "Changing garment removes the saved pattern edits from this working draft. Cancel keeps everything as it is."
      : "This design has changes that are not saved. Cancel keeps everything as it is.";
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    switchHost.hidden = false;
    disposeSwitchFocus = activateModalFocus({
      panel: switchHost, root, initialFocus: switchCancel, returnFocus: opener, onCancel: closeSwitchConfirm,
    });
  };
  switchCancel.addEventListener("click", closeSwitchConfirm);
  root.querySelector<HTMLButtonElement>("#switch-confirm-discard")!.addEventListener("click", () => {
    const proceed = pendingSwitch!;
    closeSwitchConfirm();
    if (unsavedEdits() && savedBaseline) {
      // Undo can still bring the discarded changes back.
      const before = historyPresent!;
      const prior = history;
      applyLoaded(savedBaseline);
      history = recordHistory(prior, before, HISTORY_LIMIT);
      syncHistoryControls();
    }
    withdrawSaveFailure();
    proceed();
  });
  root.querySelector<HTMLButtonElement>("#switch-confirm-save")!.addEventListener("click", () => {
    const proceed = pendingSwitch!;
    closeSwitchConfirm();
    requestSave(proceed);
  });

  const helpMenu = root.querySelector<HTMLDetailsElement>("#help-menu")!;
  const helpSummary = helpMenu.querySelector<HTMLElement>("summary")!;
  helpMenu.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !helpMenu.open) return;
    helpMenu.open = false;
    helpSummary.focus();
  });
  const tourStops = (): readonly TourStop[] => chooserOpen && journey.step === "start" ? [
    { selector: "#garment-toggle-host .garment-card-grid", title: "Choose a garment",
      body: "Pick one to see its own pattern pieces. Nothing moves on until you press Continue." },
  ] : [
    { selector: ".journey-stage-rail", title: "Steps", body: "Open any step. Opening one changes nothing in your design." },
    { selector: "#canvas-host", title: "Your pattern", body: "The pieces drafted from your current values. Zoom with the buttons above." },
    { selector: "#undo-pattern", title: "Undo and Redo", body: "One pair for your design changes. Ctrl+Z and Ctrl+Y also work." },
  ];
  root.querySelector<HTMLButtonElement>("#tour-start")!.addEventListener("click", () => {
    helpMenu.open = false;
    spotlightTour?.close();
    spotlightTour = openSpotlightTour(root, tourStops(), helpSummary);
  });

  const viewBtns = {
    pattern: root.querySelector<HTMLButtonElement>("#view-pattern")!,
    body: root.querySelector<HTMLButtonElement>("#view-body")!,
    nest: root.querySelector<HTMLButtonElement>("#view-nest")!,
    spec: root.querySelector<HTMLButtonElement>("#view-spec")!,
    fabric: root.querySelector<HTMLButtonElement>("#view-fabric")!,
    check: root.querySelector<HTMLButtonElement>("#view-check")!,
    flat: root.querySelector<HTMLButtonElement>("#view-flat")!,
  };
  const bodyCroquisHost = root.querySelector<HTMLElement>("#body-croquis-toggle-host")!;
  const bodyFigureButton = root.querySelector<HTMLButtonElement>("#body-figure")!;
  const bodyCroquisBtns = {
    frontBack: root.querySelector<HTMLButtonElement>("#body-front-back")!,
    front: root.querySelector<HTMLButtonElement>("#body-front")!,
    back: root.querySelector<HTMLButtonElement>("#body-back")!,
    side: root.querySelector<HTMLButtonElement>("#body-side")!,
  };
  const bodyGarmentButton = root.querySelector<HTMLButtonElement>("#body-garment")!;
  const syncFigureButtons = (): void => {
    syncBodyCroquisButton(bodyFigureButton, bodyFigureOn && !bodyGarmentOn);
    syncBodyCroquisButton(bodyGarmentButton, bodyFigureOn && bodyGarmentOn);
    root.querySelector<HTMLElement>("#body-figure-scale-note")!.hidden = !(bodyFigureOn && bodyGarmentOn);
  };
  const chooseFigure = (garment: boolean): void => {
    if (garment) {
      bodyGarmentOn = !(bodyFigureOn && bodyGarmentOn);
      bodyFigureOn = true;
    } else {
      bodyFigureOn = !bodyFigureOn || bodyGarmentOn;
      bodyGarmentOn = false;
    }
    syncFigureButtons();
    draw();
  };
  bodyFigureButton.addEventListener("click", () => chooseFigure(false));
  bodyGarmentButton.addEventListener("click", () => chooseFigure(true));
  const syncBodyCroquisButton = (button: HTMLButtonElement, on: boolean): void => {
    button.style.background = on ? UI_INLINE.lineActive : UI_INLINE.background;
    button.style.color = on ? UI_INLINE.onActive : UI_INLINE.line;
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
    // Re-applying the view a held drawing is already shown in (Undo, Redo, a restore)
    // keeps its zoom, so the readout keeps naming the drawing's scale.
    const keepZoom = v === view && !previewActive && cameraHoldActive();
    view = v;
    previewActive = false;
    syncPreviewToggle();
    if (!keepZoom) {
      inactiveInspection = { zoom: 1, left: 0, top: 0 };
      inspectionZoom = 1;
    }
    (["pattern", "body", "nest", "spec", "fabric", "check", "flat"] as const).forEach((k) => {
      const on = k === v;
      viewBtns[k].style.background = on ? UI_INLINE.lineActive : UI_INLINE.background;
      viewBtns[k].style.color = on ? UI_INLINE.onActive : UI_INLINE.line;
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
  viewBtns.pattern.addEventListener("click", () => {
    logoPreviewDismissed = true;
    setView("pattern");
  });
  viewBtns.body.addEventListener("click", () => setView("body"));
  viewBtns.nest.addEventListener("click", () => setView("nest"));
  viewBtns.spec.addEventListener("click", () => setView("spec"));
  viewBtns.fabric.addEventListener("click", () => setView("fabric"));
  viewBtns.check.addEventListener("click", () => setStep("refine"));
  viewBtns.flat.addEventListener("click", () => setView("flat"));
  bodyCroquisBtns.frontBack.addEventListener("click", () => setBodyCroquisView("front-back"));
  bodyCroquisBtns.front.addEventListener("click", () => setBodyCroquisView("front"));
  bodyCroquisBtns.back.addEventListener("click", () => setBodyCroquisView("back"));
  bodyCroquisBtns.side.addEventListener("click", () => setBodyCroquisView("side"));

  // Progressive disclosure: each journey step reveals only what it needs; the
  // advanced views stay one click away once unlocked, never front-loaded.
  const applyDisclosure = (): void => {
    const d = disclosureFor(journey.step);
    const shell = root.querySelector<HTMLElement>("#infini-shell")!;
    shell.dataset.stage = journey.step;
    // The Tee's Measure panel sits beside the drawing where there is width for both.
    shell.toggleAttribute("data-tee-panel", recipe.name === "tee");
    shell.toggleAttribute("data-tee-dock", recipe.name === "tee"
      && (journey.step === "fit" || (journey.step === "measure" && measurementRoute === "editor") || teeOutputStep()));
    placeTeePanels(recipe.name === "tee");
    shell.toggleAttribute("data-tee-quiet", teeSurfaceStep());
    // On the Tee the cards are the one control: the mirrored select is not a second stop.
    const mirror = root.querySelector<HTMLSelectElement>("#stretch-select")!;
    if (recipe.name === "tee") {
      mirror.setAttribute("tabindex", "-1");
      mirror.setAttribute("aria-hidden", "true");
    } else {
      mirror.removeAttribute("tabindex");
      mirror.removeAttribute("aria-hidden");
    }
    root.querySelector<HTMLElement>("#current-garment")!.textContent = garmentScreenName();
    root.querySelector<HTMLElement>("#garment-toggle-host")!.style.display = journey.step === "start" ? "flex" : "none";
    root.querySelector<HTMLElement>("#controls-panel")!.style.display =
      d.controls && !(journey.step === "measure" && measurementRoute === "guided") ? "" : "none";
    root.querySelector<HTMLElement>("#stretch-host")!.style.display = d.stretch ? "flex" : "none";
    root.querySelector<HTMLElement>("#swatch-host")!.style.display = d.swatches ? "flex" : "none";
    const materialClarityDetails = root.querySelector<HTMLDetailsElement>("#material-clarity-details");
    if (materialClarityDetails) materialClarityDetails.hidden = !d.stretch;
    root.querySelector<HTMLElement>("#export-host")!.style.display = d.exports ? "flex" : "none";
    styleFitHost.style.display = d.style ? "" : "none";
    styleHost.style.display = d.style ? "" : "none";
    guidanceHost.style.display = d.guidance ? "" : "none";
    root.querySelector<HTMLElement>("#guidance-details")!.hidden = !d.guidance;
    root.querySelector<HTMLElement>("#readiness-details")!.hidden = journey.step !== "refine" && journey.step !== "output";
    if (journey.tutorial.status === "in_progress" && journey.tutorial.step === "check") {
      root.querySelector<HTMLDetailsElement>("#guidance-details")!.open = true;
      root.querySelector<HTMLDetailsElement>("#readiness-details")!.open = true;
    }
    root.querySelector<HTMLElement>("#view-toggle-host")!.style.display = "flex";
    bodyCroquisHost.style.display = view === "body" && !previewActive && d.views.includes("body") ? "flex" : "none";
    root.querySelector<HTMLElement>("#advanced-views")!.hidden = journey.step === "start";
    syncControlPages();
    syncTutorialTargets();
  };

  /** At one-pane widths, the pane a Tee's Style step was last left on. Unset until it has been left. */
  let stylePaneLeft: "pattern" | "controls" | null = null;
  /** Choosing Pattern on Style is kept for Style only; other steps choose their own view. */
  let stylePatternChosen = false;
  /** Style opens on the Tee drawing until there is a logo to work on or the person chose controls. */
  const teeStylePane = (): "pattern" | "controls" =>
    stylePaneLeft ?? (!logo.hasLogo() && !logoPreviewDismissed ? "pattern" : "controls");
  const setStep = (s: JourneyStep, tutorialStatus?: "in_progress"): void => {
    if (s === "output" && !canEnterExport()) return;
    if (s !== "output") leaveInlinePack();
    const wasStyle = journey.step === "fit";
    if (wasStyle && s !== "fit") stylePatternChosen = logoPreviewDismissed;
    if (wasStyle && s !== "fit" && recipe.name === "tee" && root.dataset.narrowPane) {
      stylePaneLeft = root.dataset.narrowPane === "pattern" ? "pattern" : "controls";
    }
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
    editorReturnNotice = false;
    logoPreviewDismissed = s !== "fit" ? false : wasStyle ? logoPreviewDismissed : stylePatternChosen;
    templatesOpen = false;
    previewEntry = null;
    if (s !== "start") chooserOpen = false;
    applyDisclosure();
    root.querySelector<HTMLElement>("#studio-inspector")!.scrollTop = 0;
    if (s === "fit" && recipe.name === "tee" ? teeStylePane() === "controls" : s === "measure" || s === "fit" || teeOutputStep()) {
      narrowWorkspace?.showControls();
    } else narrowWorkspace?.showPattern();
    checkViewSetAside = teeOutputStep() && stepView(s) === "check";
    setView(teeOutputStep() ? "pattern" : stepView(s));
    projectManager?.refresh();
    if (journey.tutorial.status === "in_progress" || journey.tutorial.status === "unseen") {
      renderTutorial(true);
    } else {
      root.querySelector<HTMLElement>('#journey-host [aria-current="step"]')?.focus();
    }
    // A correction that had to wait for the review mark lands once Export opens.
    if (s === "output" && pendingExportFocus) focusExportControl(pendingExportFocus);
    if (s !== "refine") pendingExportFocus = null;
  };

  const focusGuidanceField = (field: string): void => {
    setStep(correctionStepForField(field));
    narrowWorkspace?.showControls();
    if (field === "fabric-width" || field.startsWith("nesting-")) setView("fabric");
    const control = root.querySelector<HTMLElement>(`[data-guidance-control="${field}"]`);
    if (!control) return;
    const page = control.closest<HTMLElement>("[data-control-page]");
    if (page) setControlPage(Number(page.dataset.controlPage));
    // An artwork control has to be shown before it can take focus.
    const artwork = control.closest<HTMLDetailsElement>("#style-artwork");
    if (artwork) artwork.open = artworkSectionChoice = true;
    control.focus();
    // The field takes the focus; its refusal sits just under it and has to be in view too.
    const refusal = root.querySelector<HTMLElement>(`#error-${field}`);
    if (refusal?.textContent && typeof refusal.scrollIntoView === "function") refusal.scrollIntoView({ block: "nearest" });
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
      if (journey.step === "refine") checkReviewed = true;
      rememberReviewMarks();
      const advance = (): void => setStep(COACHED_STEPS[Math.min(idx + 1, COACHED_STEPS.length - 1)].id);
      if (journey.step === "measure" && measurementRoute === "guided" && projectWorkflow) {
        const unchanged = unchangedSince();
        const release = holdActions("the custom style is created");
        let committed = false;
        const nextButton = root.querySelector<HTMLButtonElement>("#journey-next");
        if (nextButton) {
          nextButton.disabled = true;
          nextButton.setAttribute("aria-busy", "true");
        }
        void (async () => {
          await waitForWorkspaceWrites(flushCaptureSave);
          if (!unchanged()) return;
          measurementCapture = requireMatchingCaptureSession(measurementCapture, recipe.name);
          const seed = blankSavedDesignForGarment(recipe);
          const design = materializeCustomSizeDesign(seed, measurementCapture);
          const label = recipe.label;
          const existingNames = new Set(projectWorkflow.snapshot.styles.map((style) => style.name.toLocaleLowerCase()));
          let name = `Custom ${label}`;
          for (let suffix = 2; existingNames.has(name.toLocaleLowerCase()); suffix++) name = `Custom ${label} ${suffix}`;
          const loaded = await projectWorkflow.createCustomSizeStyle(name, design);
          committed = true;
          const savedCapture = requireSavedCaptureCopy(await projectWorkflow.loadMeasurementCapture(recipe.name));
          // The new style is now active, so only a replaced mount can make this result stale.
          if (!isCurrentMount()) return;
          release();
          // The new style starts resolved; the original keeps its own route and guard.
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
          if (!isCurrentMount()) return;
          const reload = committed || error instanceof CommittedCustomStyleReloadError;
          const message = reload ? "The custom style was saved. Reload before editing or saving."
            : customStyleCreationErrorMessage(error);
          // A committed new style cannot receive any writes from the old editor session.
          if (reload) holdActions("the saved style reloads", message);
          projectPersistenceState.textContent = message;
          projectPersistenceState.dataset.state = "failed";
          flash(message, UI_INLINE.lineActive);
        }).finally(() => {
          release();
          const currentNext = root.querySelector<HTMLButtonElement>("#journey-next");
          if (currentNext) {
            currentNext.disabled = actionHold?.recoveryMessage !== undefined;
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
  addMountWindowListener("resize", () => {
    draftingCamera = null;
    applyInspectionPresentation();
    renderSpatialGuidance();
  });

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
    logoPreviewDismissed = !previewActive;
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
    const unpaged = root.querySelector<HTMLElement>("#controls-panel")!.dataset.controlsLayout === "tee";
    pages.forEach((page) => { page.hidden = unpaged ? page.dataset.controlStage !== stage : page !== current; });
    const select = root.querySelector<HTMLSelectElement>("#control-page-select")!;
    select.replaceChildren(...available.map((page, index) =>
      new Option(`${index + 1} / ${available.length} · ${page.dataset.controlLabel}`, page.dataset.controlPage)));
    select.value = current.dataset.controlPage!;
    const position = available.indexOf(current);
    root.querySelector<HTMLButtonElement>('[data-control-page-step="-1"]')!.disabled = position === 0;
    root.querySelector<HTMLButtonElement>('[data-control-page-step="1"]')!.disabled = position === available.length - 1;
    // Slots of the page just shown were left alone while it was hidden (D-2).
    if (slottedTop() && recipe.name !== "tee") syncMessageSlots();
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

    const shownPage = root.querySelector<HTMLSelectElement>("#control-page-select")!.value;
    const currentPage = root.querySelector<HTMLElement>(`[data-control-page="${shownPage}"]`)!;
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
  const selectPatternPiece = (index: number): void => {
    selectedPieceName = drawnPieces()[index]!.name;
    draw();
    root.querySelector<SVGElement>(`g.pattern-block-control[data-pattern-piece-index="${index}"]`)?.focus();
  };
  const activatePatternPiece = (index: number): void => {
    const picked = drawnPieces()[index]?.name ?? selectedPieceName;
    const repaint = picked !== selectedPieceName;
    selectedPieceName = picked;
    // The drawing paints the selected piece, so a new selection repaints it before anything else reads the key.
    if (repaint) draw();
    const keyButton = root.querySelector<HTMLButtonElement>(
      `#pattern-annotation-key button[data-pattern-piece-index="${index}"]`,
    )!;
    const pieceName = keyButton.dataset.patternPieceName!;
    syncPatternPieceSelection(index);
    const definition = patternMeasurementDefinition(recipe.name, pieceName);
    if (!definition) {
      patternMeasurementNavigation = null;
      patternMeasurementFeedback = `No measurement is linked to ${pieceName}.`;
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
    // Picking a piece only picks it: the stage, the page and the focus stay where they were.
    // Related measurements on this stage are marked; the others are one link away.
    const here = destinations.find((destination) => destination.stage === journey.step);
    patternMeasurementFeedback = here
      ? `Related measurements for ${pieceName} are highlighted.`
      : `${pieceName} has related measurements on other stages. Use the links to open them.`;
    syncPatternMeasurementFeedback();
    if (here) setControlPage(here.pageIndex);
    syncPatternMeasurementNavigation();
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
    const index = Number(target.dataset.patternPieceIndex);
    if (journey.step === "start" && !(target instanceof HTMLButtonElement)) selectPatternPiece(index);
    else activatePatternPiece(index);
  });
  canvasHost.addEventListener("keydown", (event) => {
    const target = (event.target as Element | null)?.closest<SVGElement>(
      "g.pattern-block-control[data-pattern-piece-index]",
    );
    if (!target || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    event.stopPropagation();
    if (refuseWhileHeld()) return;
    const index = Number(target.dataset.patternPieceIndex);
    if (journey.step === "start") selectPatternPiece(index);
    else activatePatternPiece(index);
  });
  root.addEventListener("change", (event) => {
    const target = event.target as HTMLSelectElement;
    if (target.id === "control-page-select") setControlPage(Number(target.value));
  });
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

  // A finished gesture becomes one durable, source-fingerprinted semantic operation shared by the selected size and run.
  const commitSemanticMove = (anchorId: string, delta: { readonly x: number; readonly y: number }): boolean =>
    commitSemanticMoves([{ anchorId, delta }]);
  // One gesture, one history step: every moved anchor is appended together or not at all.
  const commitSemanticMoves = (
    moves: readonly { readonly anchorId: string; readonly delta: { readonly x: number; readonly y: number } }[],
    saved = "Edit saved.",
  ): boolean => {
    if (moves.some(({ delta }) => !Number.isFinite(delta.x) || !Number.isFinite(delta.y))) {
      semanticEditFeedback = "The edit could not be saved.";
      draw();
      return false;
    }
    const real = moves.filter(({ delta }) => Math.hypot(delta.x, delta.y) >= 1e-9);
    if (real.length === 0) return false;
    // A point is named on the pattern as it stands now: a corner a dart made (its tip, its mouth) exists only after
    // the dart's own edit, and the replay reaches it in that order. Every size resolves the same name.
    const drawn = drawnBlock;
    return commitSemanticOperations((source) => real.map(({ anchorId, delta }) => createAnchorMoveOperation(
      recipe.name, source.fingerprint!, drawn ?? source.baseBlock!, nextSemanticOperationId(), anchorId, delta,
    )), saved, real.length === 1 ? real[0]!.anchorId : null);
  };
  // One change of shape (a line bent, a dart cut or closed): one operation, one history step, refused with its reason.
  const commitTopology = (action: TopologyAction, saved: string): boolean => {
    if (!drawnBlock) return false;
    const block = drawnBlock;
    return commitSemanticOperations((source) => [createTopologyOperation(
      recipe, source.fingerprint!, block, nextSemanticOperationId(), action,
    )], saved, null);
  };
  const commitSemanticOperations = (
    build: (source: SemanticSourceRuntime) => readonly SemanticEditOperation[], saved: string, selection: string | null,
  ): boolean => {
    if (!semanticEditCanMutate()) {
      semanticEditFeedback = "Editing waits until your edits are checked against your measurements.";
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
      const candidate = appendSemanticEditOperations(document, build(source));
      // A dangerous edit is refused before it exists, so the sheet never holds one. Restored or rebased edits that
      // turn out unsound still pause the files and wait for Undo, Clear or Update.
      const evaluation = evaluateSemanticDocument(candidate, source.fingerprint!, source.sourceInputs);
      const refused = blockingGeometryIssue(evaluation.sizes.flatMap((size) => size.issues));
      if (refused) {
        semanticEditFeedback = `Not applied. ${refused.message.replace(/\s*Undo[^.]*\.$/, "").replace(/\.?$/, ".")}`;
        draw();
        return false;
      }
      semanticEdits = candidate;
      // The same evaluation the next draw would compute: same document, source fingerprint and inputs.
      semanticEvaluationCache = { sourceKey: source.key, document: candidate, result: evaluation };
      selectedId = selection;
      semanticEditFeedback = saved;
      markOutputDirty();
      draw();
      return true;
    } catch (error) {
      semanticEditFeedback = error instanceof Error ? error.message : "The edit could not be saved.";
      draw();
      return false;
    }
  };
  // Pointer and keyboard gestures on the selected piece's handles (see mountDirectHandles).
  type DirectTarget = { readonly roleId: string; readonly piece: Piece; readonly index: number };
  // A gesture moves one handle, or every handle of an edge square to that edge, as one undoable step.
  type DirectGesture = {
    readonly selector: string; readonly handles: readonly Handle[]; readonly normal: Point | null; readonly selected: string | null;
  };
  type DirectDrag = {
    readonly kind: "direct";
    readonly gesture: DirectGesture; readonly target: DirectTarget;
    readonly svg: SVGSVGElement; readonly transform: string; readonly origin: Point; delta: Point;
  };
  const directGestureFor = (element: Element, target: DirectTarget): DirectGesture | null => {
    const all = directHandlesFor(target);
    const edgeIndex = element.closest<SVGElement>("[data-direct-edge]")?.dataset.directEdge;
    if (edgeIndex !== undefined) {
      const index = Number(edgeIndex);
      const normal = edgeMiddle(target.piece, index).normal;
      const handles = edgeHandles(target.piece, all, index);
      return normal && handles.length > 0
        ? { selector: `[data-direct-edge="${index}"]`, handles, normal, selected: null } : null;
    }
    const id = element.closest<SVGElement>("[data-direct-handle]")?.dataset.directHandle;
    const handle = all.find((candidate) => candidate.id === id);
    return handle ? { selector: `[data-direct-handle="${handle.id}"]`, handles: [handle], normal: null, selected: handle.id } : null;
  };
  // What each handle of the gesture does for a pointer or key movement of `raw` cm.
  const directMoves = (target: DirectTarget, gesture: DirectGesture, raw: Point): { handle: Handle; delta: Point }[] => {
    const normal = gesture.normal;
    const along = normal ? raw.x * normal.x + raw.y * normal.y : 0;
    const free = normal ? { x: normal.x * along, y: normal.y * along } : raw;
    return gesture.handles.map((handle) => {
      const lock = handleAxisLock(target.piece, handle);
      return { handle, delta: { x: lock.x ? 0 : free.x, y: lock.y ? 0 : free.y } };
    });
  };
  const directPoint = (svg: SVGSVGElement, transform: string, at: { readonly clientX: number; readonly clientY: number }): Point | null => {
    const box = (svg.getAttribute("viewBox") ?? "").trim().split(/\s+/).map(Number);
    const rect = svg.getBoundingClientRect();
    const shift = /translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)\s*\)/.exec(transform);
    if (box.length !== 4 || box.some((n) => !Number.isFinite(n)) || !(rect.width > 0) || !(rect.height > 0) || !shift) return null;
    const scale = Math.min(rect.width / box[2]!, rect.height / box[3]!);
    return {
      x: box[0]! + (at.clientX - rect.left - (rect.width - box[2]! * scale) / 2) / scale - Number(shift[1]),
      y: box[1]! + (at.clientY - rect.top - (rect.height - box[3]! * scale) / 2) / scale - Number(shift[2]),
    };
  };
  const previewDirectDrag = (drag: DirectDrag): void => {
    const moved = directMoves(drag.target, drag.gesture, drag.delta).reduce((piece, { handle, delta }) =>
      moveHandle(piece, handle, { x: handle.pos.x + delta.x, y: handle.pos.y + delta.y }), drag.target.piece);
    const group = drag.svg.querySelectorAll(PIECE_GROUPS)[drag.target.index];
    group?.querySelector("path:not([stroke-dasharray])")?.setAttribute("d", pieceToPath(moved));
    group?.querySelector("path[stroke-dasharray]")?.setAttribute("visibility", "hidden");
    drag.svg.querySelectorAll(":scope > [data-seam-marks]").forEach((marks) => marks.setAttribute("visibility", "hidden"));
    const overlay = drag.svg.querySelector(":scope > [data-direct-handles]");
    const shown = { roleId: drag.target.roleId, piece: moved };
    overlay?.insertAdjacentHTML("afterend", renderDirectHandles(
      moved, directHandlesFor(shown), drag.gesture.selected, activeCanvasPalette(screenTheme),
      (handle) => directHandleLabel(moved, handle), drag.transform, directEdgesFor(shown), dartTipIds(moved, directHandlesFor(shown))));
    overlay?.remove();
    layoutPatternHandles(drag.svg);
  };
  const commitDirectGesture = (target: DirectTarget, gesture: DirectGesture, raw: Point): void => {
    const moves = directMoves(target, gesture, raw).map(({ handle, delta }) => ({ anchorId: handle.id, delta }));
    commitSemanticMoves(moves);
    canvasHost.querySelector<SVGElement>(gesture.selector)?.focus({ preventScroll: true });
  };
  const shiftSemanticHistory = (direction: "undo" | "redo"): void => {
    if (!semanticEdits || !semanticEditCanMutate()) return;
    const next = direction === "undo" ? undoSemanticEdit(semanticEdits) : redoSemanticEdit(semanticEdits);
    if (next === semanticEdits) return;

    const focused = document.activeElement;
    const handle = focused?.closest<SVGElement>("[data-direct-handle], [data-direct-edge]");
    const button = focused?.id === "editor-undo" || focused?.id === "editor-redo" ? focused.id : null;
    const inEditPanel = focused?.closest("#pattern-edit-panel");
    semanticEdits = next;
    semanticEvaluationCache = null;
    semanticEditFeedback = direction === "undo" ? "Last pattern edit undone." : "Pattern edit restored.";
    markOutputDirty();
    draw();
    const equivalent = handle && [...canvasHost.querySelectorAll<SVGElement>("[data-direct-handle], [data-direct-edge]")]
      .find((candidate) => candidate.dataset.directHandle === handle.dataset.directHandle
        && candidate.dataset.directEdge === handle.dataset.directEdge);
    if (equivalent) equivalent.focus({ preventScroll: true });
    else if (handle || inEditPanel) {
      const available = (button && canvasHost.querySelector<HTMLButtonElement>("#" + button + ":enabled"))
        || canvasHost.querySelector<HTMLButtonElement>("#editor-undo:enabled, #editor-redo:enabled")
        || canvasHost.querySelector<HTMLElement>("#pattern-edit-panel");
      available?.focus({ preventScroll: true });
    }
  };
  canvasHost.addEventListener("pointerdown", (event) => {
    if (canvasDrag) return;
    const element = event.target as Element | null;
    const svg = element?.closest<SVGSVGElement>("svg");
    const transform = svg?.querySelector(":scope > [data-direct-handles]")?.getAttribute("transform");
    const grabbed = element?.closest("[data-direct-handle], [data-direct-edge]");
    const target = grabbed && event.button <= 0 && !refuseWhileHeld() ? directHandleTarget() : null;
    const gesture = target && directGestureFor(element!, target);
    const origin = svg && transform ? directPoint(svg, transform, event) : null;
    if (!target || !svg || !transform || !gesture || !origin) return;
    event.preventDefault();
    (grabbed as SVGElement).focus({ preventScroll: true });
    selectedId = gesture.selected;
    canvasDrag = { kind: "direct", pointerId: event.pointerId, gesture, target, svg, transform, origin, delta: { x: 0, y: 0 } };
  });
  canvasHost.addEventListener("pointerdown", (event) => {
    if (canvasDrag) return;
    const grab = (event.target as Element | null)?.closest<SVGElement>("[data-artwork-grab], [data-artwork-resize]");
    const layer = grab?.closest<SVGElement>("[data-artwork-layer]");
    const svg = grab?.closest<SVGSVGElement>("svg");
    const transform = layer?.getAttribute("transform");
    const mode = grab?.hasAttribute("data-artwork-resize") ? "resize" : "move";
    const id = grab?.dataset.artworkGrab ?? grab?.dataset.artworkResize;
    const role = layer?.dataset.pieceRole;
    if (!grab || !svg || !transform || !id || !role || event.button > 0 || refuseWhileHeld()) return;
    const context = artworkGestureContext(id, role);
    const origin = context ? directPoint(svg, transform, event) : null;
    if (!context || !origin) return;
    event.preventDefault();
    artworkNote = "";
    canvasDrag = {
      kind: "artwork", pointerId: event.pointerId, id, mode, role, start: context.start, frame: context.frame, area: context.area, ink: context.ink, svg, transform, origin,
      result: { placement: context.start, attempted: context.start, ok: true, message: "" },
    };
  });
  addMountWindowListener("pointermove", (event) => {
    const drag = canvasDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const at = directPoint(drag.svg, drag.transform, event);
    if (!at) return;
    if (drag.kind === "direct") {
      drag.delta = { x: at.x - drag.origin.x, y: at.y - drag.origin.y };
      previewDirectDrag(drag);
      return;
    }
    drag.result = drag.mode === "move"
      ? moveArtwork(drag.start, drag.frame, drag.area, { x: at.x - drag.origin.x, y: at.y - drag.origin.y }, drag.role, drag.ink)
      : resizeArtwork(drag.start, drag.frame, drag.area, at, drag.role, drag.ink);
    const item = [...drag.svg.querySelectorAll<SVGElement>("[data-artwork-item]")].find((element) => element.dataset.artworkItem === drag.id);
    if (!item) return;
    item.insertAdjacentHTML("afterend", artworkItemsMarkup(
      [artworkDrawItem(drag.result.attempted, drag.frame, drag.area, drag.result.ok)], true));
    item.remove();
  });
  addMountWindowListener("pointerup", (event) => {
    const drag = canvasDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    canvasDrag = null;
    if (drag.kind === "direct") {
      if (Math.hypot(drag.delta.x, drag.delta.y) < 1e-9) { draw(); return; }
      commitDirectGesture(drag.target, drag.gesture, drag.delta);
      return;
    }
    const context = artworkGestureContext(drag.id, drag.role);
    const unchanged = drag.result.ok && drag.result.attempted === drag.start;
    if (!context || unchanged) { draw(); return; }
    finishArtworkGesture(context.index, drag.id, drag.result, drag.mode === "move" ? "Moved" : "Resized");
  });
  addMountWindowListener("pointercancel", (event) => {
    if (canvasDrag && canvasDrag.pointerId === event.pointerId) draw();
  });
  addMountWindowListener("blur", () => {
    if (canvasDrag) draw();
  });
  addMountWindowListener("keydown", (event) => {
    if (canvasDrag && event.key === "Escape") draw();
  });
  canvasHost.addEventListener("keydown", (event) => {
    const grab = (event.target as Element | null)?.closest<SVGElement>("[data-artwork-grab], [data-artwork-resize]");
    const layer = grab?.closest<SVGElement>("[data-artwork-layer]");
    const id = grab?.dataset.artworkGrab ?? grab?.dataset.artworkResize;
    const role = layer?.dataset.pieceRole;
    const direction = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number] | undefined>)[event.key];
    if (canvasDrag || !grab || !id || !role || !direction || event.ctrlKey || event.metaKey || event.altKey || refuseWhileHeld()) return;
    const context = artworkGestureContext(id, role);
    if (!context) return;
    event.preventDefault();
    const step = event.shiftKey ? 1 : 0.1;
    const gesture = grab.hasAttribute("data-artwork-resize")
      ? resizeArtworkBy(context.start, context.frame, context.area, (direction[0] + direction[1]) * step, role, context.ink)
      : moveArtwork(context.start, context.frame, context.area, { x: direction[0] * step, y: direction[1] * step }, role, context.ink);
    artworkNote = "";
    finishArtworkGesture(context.index, id, gesture, grab.hasAttribute("data-artwork-resize") ? "Resized" : "Moved");
  });
  canvasHost.addEventListener("keydown", (event) => {
    const element = event.target as Element | null;
    if (canvasDrag || !element?.closest("[data-direct-handle], [data-direct-edge]") || event.defaultPrevented
      || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    const direction = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, number[]>)[key];
    if (!direction) return;
    event.preventDefault();
    const target = refuseWhileHeld() ? null : directHandleTarget();
    const gesture = target && directGestureFor(element, target);
    if (!target || !gesture) return;
    const step = event.shiftKey ? 1 : 0.1;
    const normal = gesture.normal;
    // On an edge the arrow that points in or out of the piece moves it; the sideways arrows wait.
    const pointing = normal ? direction[0]! * normal.x + direction[1]! * normal.y : 1;
    if (Math.abs(pointing) < 0.5) return;
    const sign = normal ? Math.sign(pointing) * step : step;
    commitDirectGesture(target, gesture, normal ? { x: normal.x * sign, y: normal.y * sign } : { x: direction[0]! * step, y: direction[1]! * step });
  });
  canvasHost.addEventListener("change", (e) => {
    const input = (e.target as HTMLElement).closest<HTMLInputElement>("input[data-editor-coordinate]");
    const shown = input ? directPieceTarget() : null;
    if (!input || !shown) return;
    const axis = input.dataset.editorAxis;
    const raw = input.value.trim();
    const value = raw === "" ? NaN : Number(raw);
    if ((axis !== "x" && axis !== "y") || !Number.isFinite(value)) {
      input.setAttribute("aria-invalid", "true");
      input.setCustomValidity("Enter a number in cm.");
      return;
    }
    input.setAttribute("aria-invalid", "false");
    input.setCustomValidity("");
    const handle = directHandlesFor(shown).find((candidate) => candidate.id === input.dataset.editorHandleId);
    if (!handle) return;
    commitSemanticMove(handle.id, { x: axis === "x" ? value - handle.pos.x : 0, y: axis === "y" ? value - handle.pos.y : 0 });
    canvasHost.querySelector<HTMLElement>(`input[data-editor-handle-id="${handle.id}"][data-editor-axis="${axis}"]`)?.focus();
  });
  // A plain seam that no longer matches is repaired by one compensating corner move on its other side: one history step.
  canvasHost.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-seam-match]");
    const shown = button ? directPieceTarget() : null;
    if (!button || !shown || !drawnBlock) return;
    const pair = seamsOf(shown.roleId).pairs.find((candidate) => String(candidate.number) === button.dataset.seamMatch);
    if (!pair) return;
    const plan = planSeamMatch(drawnBlock, pair, seamHandlesOf);
    if (!plan.ok) {
      semanticEditFeedback = `Not applied. ${plan.reason}`;
      draw();
      return;
    }
    commitSemanticMoves([{ anchorId: plan.anchorId, delta: plan.delta }], plan.summary);
  });
  canvasHost.addEventListener("toggle", (e) => {
    const target = e.target as HTMLElement;
    const details = target.closest<HTMLDetailsElement>("details[data-topology-panel]");
    if (details) topologyPanelOpen = details.open;
    else if (target.matches("details[data-edit-more]")) editMoreOpen = (target as HTMLDetailsElement).open;
  }, true);
  // Shape changes: bend or straighten an edge, cut a dart, close a dart.
  canvasHost.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const shown = directPieceTarget();
    if (!shown) return;
    const kind = target.closest<HTMLButtonElement>("button[data-edge-kind]");
    const remove = target.closest<HTMLButtonElement>("button[data-remove-dart]");
    const add = target.closest<HTMLButtonElement>("#dart-add");
    const words = plainPatternName;
    if (kind) {
      const to = kind.dataset.to === "curve" ? "curve" : "line";
      commitTopology({ type: "edge-kind", roleId: shown.roleId, edge: kind.dataset.edgeKind!, to, bulgeCm: 0.8 },
        to === "curve" ? `Made the ${words(kind.dataset.edgeKind!)} edge curved.` : `Made the ${words(kind.dataset.edgeKind!)} edge a straight line.`);
    } else if (remove) {
      commitTopology({ type: "remove-dart", roleId: shown.roleId, upperLeg: remove.dataset.removeDart! }, "Dart closed.");
    } else if (add) {
      const value = (id: string, fallback: number): number => {
        const raw = canvasHost.querySelector<HTMLInputElement>(`#${id}`)?.value.trim() ?? "";
        return raw === "" ? fallback : Number(raw);
      };
      const edge = canvasHost.querySelector<HTMLSelectElement>("#dart-edge")?.value;
      if (!edge) return;
      commitTopology({
        type: "add-dart", roleId: shown.roleId, edge, key: nextDartKey(shown.piece), skewCm: 0,
        at: value("dart-at", DEFAULT_DART.at), widthCm: value("dart-width", DEFAULT_DART.widthCm), depthCm: value("dart-depth", DEFAULT_DART.depthCm),
      }, `Dart cut into the ${words(edge)} edge. Check the seam it shortens.`);
    }
  });
  // Lay a curved edge flat: its two control anchors move onto the chord as one history step; the corners stay.
  canvasHost.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-straighten-edge]");
    const shown = button ? directPieceTarget() : null;
    if (!button || !shown) return;
    const index = Number(button.dataset.straightenEdge);
    const moves = straightenEdgeMoves(shown.piece, directHandlesFor(shown), index);
    if (moves.length === 0) return;
    commitSemanticMoves(moves, `Straightened the ${plainPatternName(shown.piece.edges[index]!.name)} edge.`);
  });
  const clearSemanticEdits = (): void => {
    semanticEdits = null;
    semanticEvaluationCache = null;
    selectedId = null;
    semanticEditFeedback = "All pattern edits were cleared.";
    markOutputDirty();
    draw();
  };
  canvasHost.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const zoomButton = target.closest<HTMLButtonElement>("button[data-inspection-zoom]");
    if (zoomButton) {
      const action = zoomButton.dataset.inspectionZoom;
      const previousZoom = inspectionZoom;
      inspectionZoom = action === "fit" ? 1
        : action === "in" ? Math.min(2.5, inspectionZoom + 0.25)
          : Math.max(0.5, inspectionZoom - 0.25);
      // Only Fit fits again. + and − scale the drafting surface as it stands.
      if (action !== "fit" && zoomDraftingCamera(previousZoom)) {
        renderSpatialGuidance();
        return;
      }
      draftingCamera = null;
      if (action === "fit" && draftingSurfaceActive()) {
        const viewport = root.querySelector<HTMLElement>("#inspection-viewport")!;
        viewport.scrollLeft = 0;
        viewport.scrollTop = 0;
        // Fit takes the camera from the current drawing, not from a held one.
        if (inputErrors().size === 0) {
          draw();
          root.querySelector<HTMLButtonElement>('[data-inspection-zoom="fit"]')!.focus();
          return;
        }
      }
      applyInspectionPresentation();
      renderSpatialGuidance();
      return;
    }
    const id = target.id;
    if (id === "editor-reset") {
      clearSemanticEdits();
    } else if (id === "editor-undo" || id === "editor-redo") {
      shiftSemanticHistory(id === "editor-undo" ? "undo" : "redo");
    } else if (id === "editor-rebase" && semanticEdits) {
      const source = resolveSemanticSource();
      if (source.status !== "ready" || !source.baseBlock || !source.fingerprint) {
        semanticEditFeedback = source.error ?? "Your edits are still being checked. Try again in a moment.";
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
      semanticEditFeedback = "Edits updated to your new measurements. Check every size before export.";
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
      flash("Clear your pattern edits before changing the sleeve construction.", UI_INLINE.lineActive);
      const constructionSelect = root.querySelector<HTMLSelectElement>("#tee-construction");
      if (constructionSelect) constructionSelect.value = teeConstruction;
      return;
    }
    const captureUnwritten = captureSaveError !== null || captureSaveTimer !== null || captureWritesPending > 0;
    if (projectWorkflow && (captureUnwritten || writesPending())) {
      afterPendingWrites(captureUnwritten ? flushCaptureSave : flushPendingFieldObservations!,
        () => setGarment(name, afterSelection, starterOptionKeys, nextTeeConstruction),
        (error) => {
          showProjectFailure(projectFailure(error, shownError(error, "The change history could not be saved.")));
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
    if (previousRecipe !== recipe.name) followGarment(previousRecipe);
    if (!materialSelectionExplicit) {
      const defaultMaterial = defaultStretchFabricForGarment(recipe.name);
      stretchFabric = STRETCH_FABRICS.find((f) => f.name === defaultMaterial)!;
      stretchSelect.value = stretchFabric.name;
      syncMaterialCards();
    }
    selectedControlPages.clear();
    hoveredDim = null;
    focusedDim = null;
    editedDim = null;
    highlightDim(null);
    syncBodyCroquisButton(bodyCroquisBtns.frontBack, bodyCroquisView === "front-back");
    syncBodyCroquisButton(bodyCroquisBtns.front, bodyCroquisView === "front");
    syncBodyCroquisButton(bodyCroquisBtns.back, bodyCroquisView === "back");
    syncBodyCroquisButton(bodyCroquisBtns.side, bodyCroquisView === "side");
    const availableStyles = stylesForCurrentStarter();
    if (!availableStyles.some((style) => style.name === targetStyle)) targetStyle = availableStyles[0].name;
    afterSelection?.();
    syncGarmentCards();
    semanticEdits = previousConstruction === teeConstruction && semanticEdits?.recipeId === recipe.name
      ? semanticEdits : null;
    semanticSourceCache = null;
    semanticEvaluationCache = null;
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
    // Choosing a garment or template never advances; Continue does.
    garmentChosen = true;
    chooserOpen = false;
    templatesOpen = false;
    previewEntry = null;
    if (previousRecipe !== recipe.name) {
      measurementsReviewed = false;
      selectedPieceName = null;
    }
    applyDisclosure();
    const wasEdited = editedSinceSave;
    markOutputDirty();
    editedSinceSave = wasEdited || (afterSelection === undefined && previousConstruction !== teeConstruction);
    draw();
    // The card that had focus is no longer shown.
    if (journey.step === "start" && previousConstruction === teeConstruction) {
      root.querySelector<HTMLElement>("#garment-panel-title")!.focus();
    }
  };
  GARMENTS.forEach((g) => {
    const choose = (): void => {
        const originBefore = starterOrigin;
        const optionsBefore = garmentOptions;
        const measurementsBefore = measurements;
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
        if (g.name === recipe.name && starterOrigin === originBefore && garmentOptions === optionsBefore
          && measurements === measurementsBefore) {
          // Choosing the open garment again returns to it and changes nothing.
          if (shellElement.dataset.studioRoute === "catalog") studioNavigation.navigate("design");
          syncExportSizes();
          showGarmentSurface("garment");
          root.querySelector<HTMLElement>("#garment-panel-title")!.focus();
          return;
        }
        setGarment(g.name);
    };
    root.querySelector<HTMLButtonElement>(`#garment-${g.name}`)!.addEventListener("click", () => {
      if (g.name === recipe.name) choose();
      else guardSwitch(g.name, choose);
    });
  });
  const applyTemplate = (entry: NonNullable<ReturnType<typeof starterEntryById>>): void => {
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
        // The reviewed values are replaced, so no mark carries over.
        measurementsReviewed = false;
      }, Object.keys(entry.configuration.options), entry.teeConstruction ?? "set-in");
  };
  // A template is previewed first; only Apply changes the design.
  root.querySelectorAll<HTMLButtonElement>("[data-starter-entry-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const entry = starterEntryById(button.dataset.starterEntryId ?? "");
      if (!entry) return;
      previewEntry = entry;
      renderTemplatePreview();
      templatePreviewHost.querySelector<HTMLElement>("#template-preview-title")!.focus();
    });
  });
  templatePreviewHost.addEventListener("click", (event) => {
    const id = (event.target as Element).closest("button")?.id;
    const entry = previewEntry;
    if (!entry) return;
    if (id === "template-apply") guardSwitch(entry.recipeId, () => applyTemplate(entry));
    else if (id === "template-cancel") {
      previewEntry = null;
      renderTemplatePreview();
      garmentHost.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${entry.entryId}"]`)?.focus();
    }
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
    single.style.color = s === "single" ? UI_INLINE.onActive : UI_INLINE.label;
    single.setAttribute("aria-pressed", String(s === "single"));
    marker.style.background = s === "marker" ? UI_INLINE.lineActive : "transparent";
    marker.disabled = markerSelectionBlocked();
    marker.title = markerAvailabilityTitle();
    marker.style.color = s === "marker" ? UI_INLINE.onActive : UI_INLINE.label;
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
    if (!status) return;
    const message = impact?.notRepresentedExplanation ?? "";
    const summary = status.querySelector<HTMLElement>("#field-impact-summary")!;
    if (summary.textContent !== message) summary.textContent = message;
    status.hidden = !message;
  };
  const wireMeasurementInputs = (): void => {
    // The inputs are new, so whatever the old ones were holding is gone with them.
    pendingTokens.clear();
    committedInvalid.clear();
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
        const retried = ownFailureShown("history");
        if (saveFailureShown() && !retried) return null;
        showDesignSaveState();
        return null;
      }).catch((error: unknown) => {
        if (workflow.snapshot.activeStyle.id !== styleId || recipe.name !== recipeId) return null;
        const failure = projectFailure(error,
          "Field history save failed · exact input is unsaved in this window; retry before leaving.",
          "Stale project · reload before recording change history.");
        showBackgroundFailure("history", failure);
        return failure.message;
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
        // While a Tee field is still being typed in, a half-typed number is not history:
        // the entry stays pending for its change, blur or the next flush.
        const typing = document.activeElement;
        if (recipeId === "tee" && typing instanceof HTMLInputElement && root.contains(typing)
          && (inputKind === "measurement" ? typing.dataset.field : typing.dataset.option) === inputKey) return;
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
      // Ease has a slot of its own on the Tee and the slotted tops; every other field speaks in its error row.
      const slot = (): HTMLElement | null => (field.id === "ease" ? root.querySelector<HTMLElement>("#ease-slot") : null)
        ?? root.querySelector<HTMLElement>(`#error-${field.id}`);
      const clearPendingLine = (): void => {
        const host = slot();
        if (!host || host.dataset.pending === undefined) return;
        delete host.dataset.pending;
        host.removeAttribute("aria-live");
        host.textContent = "";
      };
      /** One typed edit, applied: a single Undo step whatever the typing speed. */
      const applyMeasurementEdit = (raw: string): void => {
        committedInvalid.delete(field.id);
        const wasRefused = proportionRefused();
        measurements = applyChange(measurements, field, raw);
        if (!wasRefused && proportionRefused()) relationTrigger = field.id;
        if (journey.step === "measure") measurementsReviewed = true;
        historyGesture = `${recipeId}:measurement:${field.id}`;
        if (TYPING_HELD_RECIPES.has(recipeId)) typingKey = field.id;
        markOutputDirty();
        draw();
        reportFieldImpact(getFieldArtifactDependency(recipeId, "measurement", field.id));
        scheduleFieldObservation(recipeId, "measurement", field.id);
      };
      input.addEventListener("input", () => {
        const raw = input.value.trim();
        const token = raw === "" || raw.endsWith(".") ? NaN : Number(raw);
        const declaredMin = Number(input.min);
        const declaredMax = Number(input.max);
        if (!Number.isFinite(token) || token < declaredMin || token > declaredMax) {
          // Not a usable number yet: it stays in the field and nowhere else.
          pendingTokens.set(field.id, input.value);
          typingKey = field.id;
          const host = slot();
          if (host) {
            showFieldError(host, pendingLine(field, input.value));
            host.dataset.pending = "";
            host.setAttribute("aria-live", "off");
          }
          syncRangeIndicators();
          renderJourney();
          return;
        }
        pendingTokens.delete(field.id);
        clearPendingLine();
        applyMeasurementEdit(input.value);
      });
      const commitPendingToken = (raw: string): void => {
        pendingTokens.delete(field.id);
        clearPendingLine();
        const token = raw.trim() === "" ? NaN : Number(raw);
        if (Number.isFinite(token)) applyMeasurementEdit(raw);
        else committedInvalid.add(field.id);
      };
      const persistMeasurementObservation = (): void => {
        const pending = pendingTokens.get(field.id);
        if (pending !== undefined) commitPendingToken(pending);
        closeHistoryGesture();
        rememberRestorable(input);
        if (!committedInvalid.has(field.id)) commitFieldObservation(recipeId, "measurement", field.id);
        commitTyping(field.id);
      };
      input.addEventListener("change", persistMeasurementObservation);
      input.addEventListener("focusout", persistMeasurementObservation);
      input.addEventListener("keydown", (event) => { if (event.key === "Enter") commitTyping(field.id); });
      rememberRestorable(input);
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
        historyGesture = recipeId === "tee" ? `tee:option:${id}` : null;
        if (recipeId === "tee") typingKey = `option-${id}`;
        markOutputDirty();
        draw();
        reportFieldImpact(getFieldArtifactDependency(recipeId, "option", id));
        scheduleFieldObservation(recipeId, "option", id);
      });
      const persistOptionObservation = (): void => {
        closeHistoryGesture();
        rememberRestorable(input);
        commitFieldObservation(recipeId, "option", id);
        commitTyping(`option-${id}`);
      };
      input.addEventListener("change", persistOptionObservation);
      input.addEventListener("focusout", persistOptionObservation);
      input.addEventListener("keydown", (event) => { if (event.key === "Enter") commitTyping(`option-${id}`); });
      rememberRestorable(input);
    });
    root.querySelectorAll<HTMLButtonElement>("[data-restore-field]").forEach((button) => {
      button.addEventListener("click", () => {
        const key = button.dataset.restoreField!;
        const input = root.querySelector<HTMLInputElement>(`input[data-guidance-control="${key}"]`)!;
        input.value = restorableValues.get(key)!;
        // Restore stays a step of its own, so Undo brings the refused number back.
        refusedGesture = null;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.focus();
      });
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
        // Choosing the option and then typing its value are two edits.
        closeHistoryGesture();
        // The switched-on value was not typed: its slot may say at once why it is refused.
        commitTyping(`option-${id}`);
        // The value just switched on is the way back if the first typed one is refused.
        rememberRestorable(input);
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
        markOutputDirty();
        draw();
        scheduleFieldObservation(recipe.name, "option", id);
        commitFieldObservation(recipe.name, "option", id);
        // Tee: the pressed button is now hidden; focus goes to the one that replaces it.
        if (recipe.name === "tee") root.querySelector<HTMLButtonElement>(`[data-set-option="${id}"]`)!.focus();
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
  // Bubbling, so the input's own handler has already applied the edit and moved the revision.
  const noteEditedDim = (event: Event): void => {
    const field = (event.target as Element).closest<HTMLElement>("#controls-panel [data-dim-row]")?.dataset.dimRow;
    if (!field || !teeEditStep()) return;
    editedDim = { field, revision: designRevision, step: journey.step };
    syncSpatialCue(activeDim);
  };
  root.addEventListener("input", noteEditedDim);
  root.addEventListener("change", noteEditedDim);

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
    // A pointer press on a stepper keeps focus in the field, so a typed value ends here.
    closeHistoryGesture();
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
      hex.setCustomValidity("Enter a colour code like #3A5F8A.");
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
    if (sel.id === "style-target") chooseTargetStyle(sel.value);
  });
  /** A fit direction is guidance: it changes which options show, never a number. */
  const chooseTargetStyle = (name: string): void => {
    targetStyle = name;
    root.querySelector<HTMLElement>("#controls-panel")!.outerHTML = controlsMarkup(
      measurements, activeMeasurementFields(), activeOptionDefinitions(), recipeOptions(), recipe.name, activeFieldObservations(),
      starterFieldLabelOverrides(starterOrigin?.entryId));
    wireMeasurementInputs();
    markOutputDirty();
    draw();
  };
  const chooseFitCard = (e: Event): void => {
    const card = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-style-target]");
    if (!card) return;
    const host = e.currentTarget as HTMLElement;
    const select = host.querySelector<HTMLSelectElement>("#style-target")!;
    const name = card.dataset.styleTarget!;
    if (select.value === name) return;
    const hadFocus = document.activeElement === card;
    select.value = name;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    // The cards are redrawn; keyboard focus stays on the one just chosen.
    if (hadFocus) {
      [...host.querySelectorAll<HTMLButtonElement>("[data-style-target]")]
        .find((candidate) => candidate.dataset.styleTarget === name)?.focus();
    }
  };
  styleHost.addEventListener("click", chooseFitCard);
  styleFitHost.addEventListener("click", chooseFitCard);
  styleFitHost.addEventListener("change", (e) => {
    const select = e.target as HTMLSelectElement;
    if (select.id === "style-target") chooseTargetStyle(select.value);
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
    // Keep the keyboard's place: the next row, else the previous one, else the empty state.
    // None of these is a form field, so Ctrl+Z still undoes the removal.
    const titles = styleHost.querySelectorAll<HTMLElement>("[data-surface-row] .surface-placement-header h3");
    const target = titles[Math.min(index, titles.length - 1)]
      ?? styleHost.querySelector<HTMLElement>(".surface-empty");
    if (target) {
      target.tabIndex = -1;
      target.focus();
    }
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
    setArtworkLibraryActionMessage(`${record.title} ready to place: choose a pattern piece, then add.`);
    updateNewArtworkStatus(`Selected image: ${record.title}.`, false);
    styleHost.querySelector<HTMLElement>("#surface-form-error")?.replaceChildren();
    updateArtworkLibraryResults();
    role?.focus();
  };
  const attachBuiltInArtworkToExisting = (record: ArtworkCatalogRecord): void => {
    const index = Number(artworkLibraryTargetIndex);
    const current = artworkLibraryTargetIndex === "" ? undefined : surfacePlacementsNow()[index];
    if (!current) {
      setArtworkLibraryActionMessage("Choose a placement above first.");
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
    setArtworkLibraryActionMessage(`Attached ${record.title} to ${current.id}. Its size and position did not change.`);
    // One announcement: the library's own status line, otherwise the toast.
    const libraryLineAnnounced = styleHost.querySelector<HTMLDetailsElement>("details.artwork-library")?.open === true;
    markOutputDirty(false, true);
    draw();
    if (!libraryLineAnnounced) flash("Attached. Save to keep it.", UI_INLINE.ok);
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
      updateNewArtworkStatus(`File rejected: ${shownError(error, "Artwork could not be checked.")}`, true);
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
        status.textContent = `Could not attach image: ${shownError(error, "local save failed")} The previous placement is unchanged.`;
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
      transform: { ...EMPTY_TRANSFORM, ...startingOffset(role, widthCm, heightCm) },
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
    if (pending) formError.textContent = "Saving the image…";
    let libraryLineAnnounced = false;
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
        pendingArtworkMessage = "Image optional.";
      }
      if (pendingBuiltIn && assetId) {
        setArtworkLibraryActionMessage(`${pendingBuiltIn.title} added. Save to keep it.`);
        // A closed library hides its status line, so it says nothing then.
        libraryLineAnnounced = styleHost.querySelector<HTMLDetailsElement>("details.artwork-library")?.open === true;
        pendingBuiltInArtwork = null;
        pendingArtworkMessage = "Image optional.";
      }
    } catch (error) {
      console.error(error);
      formError.textContent = "The image could not be stored, so nothing was added. Try again or use another file.";
      return;
    } finally {
      surfaceAssetWriteInProgress = false;
      const currentAddButton = styleHost.querySelector<HTMLButtonElement>("#surface-add");
      if (currentAddButton) currentAddButton.disabled = false;
    }
    markOutputDirty(false, true);
    clearNewArtworkForm = true;
    draw();
    clearNewArtworkForm = false;
    // Confirm where the new row is: a note inside it, with focus on its title.
    const addedIndex = surfacePlacementsNow().findIndex((placement) => placement.id === basePlacement.id);
    const addedRow = addedIndex < 0 ? null
      : styleHost.querySelector<HTMLElement>(`[data-surface-row="${addedIndex}"]`);
    const addedTitle = addedRow?.querySelector<HTMLElement>(".surface-placement-header h3");
    if (addedRow && addedTitle) {
      const note = document.createElement("p");
      note.className = "surface-added-note";
      note.textContent = "Added. Save to keep it.";
      addedRow.querySelector(".surface-placement-header")!.after(note);
      addedTitle.tabIndex = -1;
      addedTitle.focus();
      addedRow.scrollIntoView?.({ block: "nearest" });
    } else {
      styleHost.querySelector<HTMLInputElement>("#surface-new-id")?.focus();
    }
    // One announcement per add: the library's own status line, otherwise the toast.
    if (!libraryLineAnnounced) flash("Added. Save to keep it.", UI_INLINE.ok);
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
        ? `Placement ${selectedPlacement.id} selected. Choose an image to attach to it.`
        : "Choose an image for a new or selected placement.");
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
      updateNewArtworkStatus("Image optional.", false);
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
  // Shared by the live download and the frozen selected-size file. Every route left on
  // upstream's writer already placed its tiles page-locally upstream.
  const exportTiledPdf = (
    pieces: readonly Piece[], allowances: AllowanceSpec, outputRecipe: GarmentRecipe, options: GarmentOptions,
  ): string => usesHomePrintWriter(outputRecipe)
    ? exportPrintPdf(pieces, allowances, undefined, 1.0, notchesForRecipeOptions(outputRecipe, options),
      pdfMarkLabelLayout(outputRecipe))
    : exportPdf(withBiasCutGrainlineMarks(pieces, options), allowances, undefined, 1.0, true,
      pdfMarkLabelLayout(outputRecipe), tiledPdfOptionsFor(outputRecipe));
  const createPackageForCurrentSelection = async () => {
    if (customOneSizeStyle()) throw new Error(CAD_STANDARD_SIZES_NOTE);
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
  const confirmHost = root.querySelector<HTMLDialogElement>("#workspace-confirm")!;
  const confirmCancel = root.querySelector<HTMLButtonElement>("#workspace-confirm-cancel")!;
  const confirmAccept = root.querySelector<HTMLButtonElement>("#workspace-confirm-accept")!;
  let settleConfirmation: ((accepted: boolean) => void) | null = null;
  let disposeConfirmFocus: (() => void) | null = null;
  const finishConfirmation = (accepted = false): void => {
    const done = settleConfirmation;
    settleConfirmation = null;
    if (typeof confirmHost.close === "function") confirmHost.close();
    else confirmHost.removeAttribute("open");
    confirmHost.hidden = true;
    disposeConfirmFocus?.();
    disposeConfirmFocus = null;
    done?.(accepted);
  };
  const presentConfirmation = (title: string, message: string, accept: string, cancel: string, done: (accepted: boolean) => void): void => {
    if (!isCurrentMount() || settleConfirmation) { done(false); return; }
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    settleConfirmation = done;
    confirmHost.querySelector("#workspace-confirm-title")!.textContent = title;
    confirmHost.querySelector("#workspace-confirm-detail")!.textContent = message;
    confirmAccept.textContent = accept;
    confirmCancel.textContent = cancel;
    confirmHost.hidden = false;
    if (typeof confirmHost.showModal === "function") confirmHost.showModal();
    else confirmHost.setAttribute("open", "");
    disposeConfirmFocus = activateModalFocus({
      panel: confirmHost, root, initialFocus: confirmCancel, returnFocus: opener, onCancel: finishConfirmation,
    });
  };
  confirmCancel.addEventListener("click", () => finishConfirmation());
  confirmAccept.addEventListener("click", () => finishConfirmation(true));
  registerMountCleanup(finishConfirmation);
  const applyLoaded = (
    loaded: Omit<SaveFile, "v">,
    recovery: RecoveryPayload | null = null,
    clearRecovery = true,
  ): void => {
    // Another design's values are not a way back for this one.
    restorableValues.clear();
    measurements = loaded.measurements;
    fabric = loaded.fabric;
    garmentOptions = loaded.garmentOptions;
    semanticEdits = loaded.semanticEdits;
    semanticSourceCache = null;
    semanticEvaluationCache = null;
    const previousRecipe = recipe.name;
    teeConstruction = loaded.workspace.teeConstruction!;
    recipe = garmentForConstruction(loaded.workspace.garment, teeConstruction);
    followGarment(previousRecipe);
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
    refusedGesture = null;
    // A loaded design is a new drawing: the camera is taken from it.
    draftingCamera = null;
    garmentChosen = true;
    chooserOpen = false;
    templatesOpen = false;
    previewEntry = null;
    logoPreviewDismissed = stylePatternChosen = false;
    measurementsReviewed = false;
    hemRefusal = null;
    editedSinceSave = false;
    savedBaseline = currentSavedDesign();
    draw();
    pendingRecovery = recovery;
    if (clearRecovery) clearStoredRecovery();
    renderRecoveryPrompt();
    syncHistoryControls();
    flash("Loaded ✓", UI_INLINE.ok);
  };
  const requestLoad = (loaded: Omit<SaveFile, "v">): void => {
    if (!isCurrentMount() || settleConfirmation) return;
    if (outputRevision === savedRevision) {
      applyLoaded(loaded);
      return;
    }
    presentConfirmation("Replace this workspace?", "Loading the last local save replaces your current unsaved changes.",
      "Load saved workspace", "Keep editing", (accepted) => { if (accepted) applyLoaded(loaded); });
  };
  const completeExport = (): void => {
    // A save that finishes after the person went back to Style must not carry them to Export again.
    journey = { ...journey, exported: true };
    if (journey.tutorial.status === "in_progress") {
      journey = { ...journey, tutorial: { ...journey.tutorial, step: "export" } };
    }
    persistJourney();
    // The result is said once, beside its control; no card moves the drawing.
    renderJourney();
  };
  const download = async (filename: string, text: string, mime: string, control = exportingButton): Promise<void> => {
    const requestedRevision = outputRevision;
    const report = (words: string, color: string, failed = true): void => {
      // A design edit during a slow save leaves Export; the control is then out of sight.
      if (journey.step === "output") showExportResult(control, words, failed);
      else flash(words, color);
    };
    if (window.electronAPI) {
      try {
        const result = await window.electronAPI.saveFile(filename, text);
        if (!result.saved) {
          report(`Not saved: ${filename}. Press the button again and choose a location.`, UI_INLINE.lineActive);
          return;
        }
        const saved = result.filePath?.split(/[\\/]/).pop() || filename;
        if (requestedRevision === outputRevision) {
          completeExport();
          showExportResult(control, `Saved: ${saved}`);
        } else {
          report(`Saved ${saved}, but you changed the design while it was saving. Download it again.`, UI_INLINE.lineActive);
        }
        return;
      } catch {
        report(`Not saved: ${filename}. Check the destination, then press the button again.`, UI_INLINE.lineActive);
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
      report(`Download started: ${filename}`, UI_INLINE.label, false);
    } catch {
      report(`The browser did not start ${filename}. Press the button to try again.`, UI_INLINE.lineActive);
    }
  };
  const exportFailure = (control: string, message: string): void => {
    if (journey.step === "output") showExportResult(control, message, true);
    else flash(message, UI_INLINE.lineActive);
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
      if (customOneSizeStyle() && (requireApprovedPlan || gradePlanSelectedLabel !== null)) {
        const requestedRevision = outputRevision;
        const planIsCurrent = await approvedPlanStillCurrent();
        if (requestedRevision !== outputRevision) {
          exportFailure(id.slice(1), "Size or design changed. Export again.");
          return;
        }
        if (!planIsCurrent) {
          flash("Your size plan changed in another tab. Reload, then export.", UI_INLINE.lineActive);
          if (projectWorkflow) loadGradePlanPanel(projectWorkflow.snapshot.activeStyle.id);
          draw();
          return;
        }
      }
      if (!allowed()) return;
      exportingButton = id.slice(1);
      if (journey.step === "output") showExportResult(exportingButton, "");
      try {
        action();
      } catch (error) {
        exportFailure(exportingButton, `No file was made. ${error instanceof Error ? error.message : "Try again."}`);
        // The reader's footer scrolls on short screens; a refusal must not sit below its edge.
        root.querySelector(`[data-export-result="${exportingButton}"]`)?.scrollIntoView?.({ block: "nearest" });
      }
    });
  };
  /** Read from the design, never from the inputs: a saved-version file swaps `garmentOptions`
   * for the saved ones. The input handler keeps the design's last valid value here. */
  const currentTeeNeckbandOptions = (): GarmentOptions => Object.fromEntries(
    TEE_NECKBAND_OPTIONS.map((option) => [option.id, garmentOptions[recipe.name]?.[option.id] ?? option.defaultValue]),
  );
  const teeNeckbandInputError = (option: typeof TEE_NECKBAND_OPTIONS[number], input: HTMLInputElement): string => {
    const raw = input.value.trim();
    const value = Number(raw);
    const stepCount = (value - option.min) / option.step;
    return raw === "" || !Number.isFinite(value) || value < option.min || value > option.max
      || Math.abs(stepCount - Math.round(stepCount)) > 1e-7
      ? rangeCorrection(option.label, option.min, option.max, option.unit, option.step) : "";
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
    // Written only on change, so a live region says each sentence once.
    if (feedback.textContent !== firstError) feedback.textContent = firstError;
    feedback.hidden = firstError === "";
    return firstError;
  };
  const currentTeeVBandOutputError = (): string => {
    const inputError = validateTeeNeckbandInputs();
    if (inputError !== "") return inputError;
    return canExport() ? teeNeckbandGeometryError() : "";
  };
  /** Why the active neckline's band cannot be drawn with these settings, if it cannot. */
  const teeNeckbandGeometryError = (): string => {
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
      return error instanceof Error ? neckbandErrorText(error.message) : BAND_GEOMETRY_NOTE;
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
      exportFailure("export-tee-neckband",
        error instanceof Error ? error.message : BAND_GEOMETRY_NOTE);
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
      download(`${exportRecipeName()}-${exportSizeLabel()}-cad-exchange.dxf`, candidate.dxf, "image/vnd.dxf", "export-cad-dxf"),
    ).catch((error: unknown) => {
      exportFailure("export-cad-dxf",
        `The CAD exchange file was not made. ${cadFailureText(error)}`);
    });
  });
  onExport("#export-dxf-source-package", () => {
    void createPackageForCurrentSelection().then((candidate) =>
      download(`${exportRecipeName()}-${exportSizeLabel()}-cad-exchange-source.json`, JSON.stringify(candidate, null, 2),
        "application/json", "export-dxf-source-package"),
    ).catch((error: unknown) => {
      exportFailure("export-dxf-source-package",
        `The reference file was not made. ${cadFailureText(error)}`);
    });
  });
  onExport("#export-pdf", () => {
    const outputRecipe = recipeForCurrentOutputs();
    download(`${exportRecipeName()}-${exportSizeLabel()}.pdf`, exportTiledPdf(
      exportPieces(), exportAllowances(), outputRecipe, recipeOptions(),
    ), "application/pdf");
  });
  /** DZ-Q2 = A: on the Tee's Export the Tech Pack PDFs come from the saved version named
   * beside them. With nothing unsaved the current pattern is that version, so the same code
   * makes the same bytes. With newer edits, the saved design stands in for this one file, so
   * `filesReady`, the guard the button already uses on the draft, must pass on it too. */
  const fromSavedVersion = (filesReady: () => boolean, action: () => void): void => {
    const unsaved = persistentOutputRevision !== savedPersistentOutputRevision;
    if (!projectWorkflow || !teeOutputStep() || !unsaved) {
      action();
      return;
    }
    const saved = projectWorkflow.snapshot.activeStyle.design;
    const sameGarment = saved.workspace.garment === recipe.name
      && (saved.workspace.teeConstruction ?? "set-in") === teeConstruction
      && (saved.workspace.starterOrigin?.entryId ?? null) === (starterOrigin?.entryId ?? null)
      && !semanticEdits && !saved.semanticEdits;
    if (!sameGarment) throw new Error("Save first to include your newer changes.");
    const live = { measurements, fabric, garmentOptions, surfaceBook, targetStyle, stretchFabric };
    try {
      measurements = saved.measurements;
      fabric = saved.fabric;
      garmentOptions = saved.garmentOptions;
      surfaceBook = saved.surface;
      targetStyle = saved.workspace.targetStyle;
      stretchFabric = STRETCH_FABRICS.find((candidate) => candidate.name === saved.workspace.stretchFabric) ?? stretchFabric;
      if (!filesReady()) {
        throw new Error(`Version ${headVersion()!.revisionNumber} has values that fail Check. Fix them and save a new version.`);
      }
      action();
    } finally {
      ({ measurements, fabric, garmentOptions, surfaceBook, targetStyle, stretchFabric } = live);
    }
  };
  onExport("#export-tee-selected-techpack", () => fromSavedVersion(selectedSizeFilesReady, () => {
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
      logoArtworkText,
    );
    download(`${exportRecipeName()}-${size.label}-selected-techpack.pdf`, output, "application/pdf");
  }), () => supportsTeeVBand(recipe) && (recipe.name === "tee" || hasActiveVBand(recipe, recipeOptions())
    || hasActiveFittedScoopNeckband(recipe, recipeOptions())) && !hasConflictingTeeNecklineOptions(recipeOptions())
    && (!(hasActiveVBand(recipe, recipeOptions()) || hasActiveFittedScoopNeckband(recipe, recipeOptions()))
      || teeVBandOutputError === "") && canExport());
  // The draft tech pack is a whole-style document (paginated piece overview +
  // graded table), so it uses live measurements and ignores the size picker.
  // The overview is explicitly not to scale; cutting files remain separate.
  const downloadTechPack = (placementPages: PlacementPages | null): void => fromSavedVersion(runFilesReady, () => {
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
        pomExceptionRows(planRun), starterOutputStatusNote(), false, logoArtworkText, placementPages ?? undefined)
      : exportTechPackV2(techPackRecipe, measurements, undefined, stretchFabric, wholeRunOptions, surfacePlacementsNow(), targetStyle,
        starterOutputStatusNote(), logoArtworkText, placementPages ?? undefined);
    download(`${exportRecipeName()}-techpack.pdf`, output, "application/pdf");
  });
  // Placed artwork adds pages with the pictures, which take a moment to read; with none the file is made at once.
  onExport("#export-techpack", () => {
    if (recipe.name === "tee" || surfacePlacementsNow().length === 0) { downloadTechPack(null); return; }
    void techPackPlacementPages().then(downloadTechPack).catch((error: unknown) => exportFailure("export-techpack",
      `No file was made. ${error instanceof Error ? error.message : "Try again."}`));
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
    if (logo.hasImageLogo()) {
      const filename = `${exportRecipeName()}-placement.pdf`;
      void placementPdf().then((output) => download(filename, output, "application/pdf", "export-surface-sheet"))
        .catch((error: unknown) => exportFailure("export-surface-sheet",
          `No file was made. ${error instanceof Error ? error.message : "Try again."}`));
      return;
    }
    const filename = `${exportRecipeName()}-surface-sheet.svg`;
    if (!surfacePlacementsNow().some((p) => typeof p.assetId === "string")) {
      download(filename, exportSurfaceSheet(surfacePlacementsNow(), targetStyle), "image/svg+xml");
      return;
    }
    // Pictures are read first, so the one file carries them at true size.
    void printSheetImages().then((images) => download(filename, exportSurfaceSheet(surfacePlacementsNow(), targetStyle, images), "image/svg+xml", "export-surface-sheet"))
      .catch((error: unknown) => exportFailure("export-surface-sheet",
        `No file was made. ${error instanceof Error ? error.message : "Try again."}`));
  }, () => styleReviewed && checkReviewed && baseDesignValid() && guidedCaptureBlocker() === null
    && (!logo.hasImageLogo() || logo.referenceProblem() === null));
  root.querySelector<HTMLElement>("#export-host")!.addEventListener("click", (event) => {
    if (!(event.target as Element).closest("#surface-placement-pdf")) return;
    if (refuseWhileHeld() || !(styleReviewed && checkReviewed && baseDesignValid() && guidedCaptureBlocker() === null)) return;
    exportingButton = "surface-placement-pdf";
    if (journey.step === "output") showExportResult(exportingButton, "");
    const filename = `${exportRecipeName()}-artwork-placement.pdf`;
    void surfacePlacementData().then((data) => data ? exportSurfacePlacementPdf(data) : null).then((output) => {
      if (output === null) exportFailure("surface-placement-pdf", "No file was made. No picture is placed on a piece yet.");
      else download(filename, output, "application/pdf", "surface-placement-pdf");
    }).catch((error: unknown) => exportFailure("surface-placement-pdf",
      `No file was made. ${error instanceof Error ? error.message : "Try again."}`));
  });
  /** The picture is the person's own file: its bytes leave exactly as added. */
  root.querySelector<HTMLElement>("#export-host")!.addEventListener("click", (event) => {
    if (!(event.target as Element).closest("#logo-original-download")) return;
    const original = logo.original();
    if (!original) return;
    const url = URL.createObjectURL(original.blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = original.name;
    anchor.click();
    URL.revokeObjectURL(url);
    flash(`Downloaded ${original.name}.`, UI_INLINE.ok);
  });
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
    if ((wholeRun ? !canExportRun() : !canExport()) && !canEnterExport()) {
      setStep("refine");
      flash("Confirm your style and checks first.", UI_INLINE.lineActive);
      return;
    }
    setStep("output");
    root.querySelector<HTMLButtonElement>(`#${id}`)?.click();
  });

  const markSaved = (): void => {
    editedSinceSave = false;
    savedBaseline = currentSavedDesign();
  };
  /** What Save would write, or the words it refuses with. Nothing is stored, changed or clamped here. */
  function saveAttempt() {
    const widthProblem = fabricWidthError();
    if (widthProblem) return { failure: `Save failed: ${widthProblem}` } as const;
    const workspace = currentWorkspace();
    const bufferValue = nestBufferRaw.trim() === "" ? NaN : Number(nestBufferRaw);
    const availableValue = nestAvailableRaw.trim() === "" ? null : Number(nestAvailableRaw);
    const nestingIntelligence = { bufferPct: bufferValue, availableLengthCm: availableValue, napAware: nestNap };
    // Text in a field that is not a usable number is not saved, and nothing else is saved in its place:
    // Save refuses it with the field's own range sentence (the start tree's path), keeping the old record.
    const unusable = new Set<string>([...pendingTokens.keys(), ...committedInvalid]);
    const saving = unusable.size === 0 ? measurements
      : { ...measurements, ...Object.fromEntries([...unusable].map((id) => [id, NaN])) };
    const validation = deserialize(serialize(saving, fabric, garmentOptions, workspace, appearance, surfaceBook, nestingIntelligence, semanticEdits));
    if (!validation.ok) return { failure: `Save failed: ${validation.error}` } as const;
    return { failure: null, validation, workspace, nestingIntelligence } as const;
  }
  /** A refused Save: the words stay until their reason ends, the header says unsaved, the stored record is untouched. */
  function showSaveFailure(message: string): void {
    saveFailure = { message };
    statusEl.dataset.saveFailure = "";
    flash(message, UI_INLINE.lineActive);
    window.clearTimeout(statusTimer);
    if (projectWorkflow && !saveFailureShown()) setSaveStatus("Unsaved changes", "unsaved");
  }
  /** Save through the one existing path; the pending flag covers its flush and write. */
  let projectSavePending = false;
  function requestSave(done?: () => void, failed?: (message: string) => void): void {
    const saveCurrentDesign = (): Promise<void> | void => {
    const attempt = saveAttempt();
    if (attempt.failure !== null) { showSaveFailure(attempt.failure); failed?.(attempt.failure); return; }
    const { workspace, nestingIntelligence } = attempt;
    const { ok: _ok, ...design } = attempt.validation;
    saveFailure = null;
    delete statusEl.dataset.saveFailure;
    const saveRevision = outputRevision;
    if (projectWorkflow) {
      projectPersistenceState.textContent = "Saving this style…";
      projectPersistenceState.dataset.state = "unsaved";
      return projectWorkflow.saveActiveDesign(design).then(() => {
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
        styleSavedOnce = true;
        if (outputRevision === saveRevision) {
          savedRevision = saveRevision;
          savedDesignRevision = designRevision;
          savedPersistentOutputRevision = persistentOutputRevision;
          markSaved();
          syncExportSizes();
          draw();
          projectPersistenceState.textContent = "Saved in this style";
          projectPersistenceState.dataset.state = "saved";
        }
        projectManager?.refresh("This style is saved on this device.");
        flash(legacyProjectionSaved ? "Saved ✓" : "Saved in project; legacy copy unavailable.", UI_INLINE.ok);
        if (isCurrentMount() && outputRevision === saveRevision) done?.();
      }).catch((error: unknown) => {
        const failure = projectFailure(error, `Save failed: ${shownError(error, "project storage error")}`,
          "Stale project · reload the project before saving these edits.");
        showProjectFailure(failure);
        projectManager?.refresh(failure.message);
        failed?.(failure.message);
      });
    }
    if (saveToStorage(measurements, fabric, garmentOptions, workspace, appearance, surfaceBook, nestingIntelligence, semanticEdits)) {
      savedRevision = outputRevision;
      savedDesignRevision = designRevision;
      savedPersistentOutputRevision = persistentOutputRevision;
      markSaved();
      syncExportSizes();
      draw();
      pendingRecovery = null;
      clearStoredRecovery();
      renderRecoveryPrompt();
      flash("Saved ✓", UI_INLINE.ok);
      done?.();
    } else {
      flash("Save failed", UI_INLINE.lineActive);
    }
    };
    const reportFlushFailure = (error: unknown): void => {
      const failure = projectFailure(error, shownError(error, "The change history could not be saved."));
      showProjectFailure(failure);
      projectManager?.refresh(failure.message);
      failed?.(failure.message);
    };
    if (!projectWorkflow) {
      saveCurrentDesign();
      return;
    }
    // A local refusal should be visible even if a separate pending write fails.
    const attempt = saveAttempt();
    if (attempt.failure !== null) {
      showSaveFailure(attempt.failure);
      failed?.(attempt.failure);
      return;
    }
    if (projectSavePending) {
      failed?.("Wait for Save to finish, then try again.");
      return;
    }
    projectSavePending = true;
    projectManager?.syncDesignSaveState();
    void flushPendingFieldObservations!().then(() => {
      // A pending switch belongs to this mount; a replaced app neither saves nor redraws for it.
      if (done && !isCurrentMount()) return;
      return saveCurrentDesign();
    }).catch(reportFlushFailure).finally(() => {
      projectSavePending = false;
      projectManager?.syncDesignSaveState();
    });
  }
  root.querySelector<HTMLButtonElement>("#save-pattern")!.addEventListener("click", () => requestSave());
  root.querySelector<HTMLButtonElement>("#save-retry")!.addEventListener("click", () => requestSave());

  root.querySelector<HTMLButtonElement>("#load-pattern")!.addEventListener("click", () => {
    const loadCurrentDesign = (): void => {
      if (projectWorkflow) {
        requestLoad(projectWorkflow.snapshot.activeStyle.design);
        return;
      }
      const loaded = readFromStorage();
      if (!loaded.ok) { flash(loadErrorText(loaded.error), UI_INLINE.label); return; }
      requestLoad(loaded);
    };
    const reportFlushFailure = (error: unknown): void => {
      showProjectFailure(projectFailure(error, shownError(error, "The change history could not be saved.")));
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
    selectedId = null;
    activeDim = null;
    hoveredDim = null;
    focusedDim = null;
    editedDim = null;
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
    restorableValues.clear();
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
    const previousRecipe = recipe.name;
    teeConstruction = file.workspace.teeConstruction!;
    recipe = garmentForConstruction(file.workspace.garment, teeConstruction);
    followGarment(previousRecipe);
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

  function applyHistorySnapshot(snapshot: DraftSnapshot, redoing = false): void {
    const before = measurements;
    const optionsBefore = garmentOptions[snapshot.garment] ?? {};
    // M2-7: where focus stood when the step was asked for; the step keeps it there when it can.
    const focusBefore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // K-1: a control inside the measurement panel is rebuilt by the step; remember which control it was
    // (by its own id or data identity) so the equivalent one in the redrawn row can keep the focus.
    const panelControlSelectors = ((): string[] => {
      const el = focusBefore;
      if (!el || !el.closest("#controls-panel")) return [];
      const quote = (value: string): string => value.replace(/["\\]/g, "\\$&");
      const history = el.closest<HTMLElement>("[data-open-field-history]")?.dataset.openFieldHistory;
      const step = el.closest<HTMLElement>("[data-step-target]");
      const source = el.closest<HTMLElement>("details[data-field-source]")?.dataset.fieldSource;
      return [
        el.id ? `#${quote(el.id)}` : "",
        history ? `button[data-open-field-history="${quote(history)}"]` : "",
        step ? `button[data-step-target="${quote(step.dataset.stepTarget!)}"][data-step-direction="${step.dataset.stepDirection}"]` : "",
        // The history button sits inside a collapsed help row after the redraw: its row's summary is the same stop.
        source ? `details[data-field-source="${quote(source)}"] > summary` : "",
      ].filter((selector) => selector !== "");
    })();
    measurements = { ...snapshot.measurements };
    garmentOptions = copyOptions(snapshot.garmentOptions);
    fabric = snapshot.fabric;
    appearance = { ...snapshot.appearance };
    const previousRecipe = recipe.name;
    teeConstruction = snapshot.teeConstruction;
    recipe = garmentForConstruction(snapshot.garment, teeConstruction);
    followGarment(previousRecipe);
    starterOrigin = snapshot.starterOrigin;
    targetStyle = snapshot.targetStyle;
    stretchFabric = STRETCH_FABRICS.find((candidate) => candidate.name === snapshot.stretchFabric)!;
    // A step brings back committed values: typed-but-unapplied text is gone. Undo or Redo into a
    // refusal links it to the field that step changed (M2-4); a reopened record has no step, so its
    // refusal sits at the repair field.
    pendingTokens.clear();
    committedInvalid.clear();
    const refusal = currentProportionRefusal();
    const changedMeasurement = FIELDS.find((field) => !Object.is(before[field.id], measurements[field.id]))?.id ?? null;
    const changedOption = Object.keys({ ...optionsBefore, ...(garmentOptions[snapshot.garment] ?? {}) })
      .find((id) => !Object.is(optionsBefore[id], (garmentOptions[snapshot.garment] ?? {})[id])) ?? null;
    const changedKey: string | null = changedMeasurement ?? (changedOption === null ? null : `option-${changedOption}`);
    relationTrigger = refusal
      ? refusal.participants.find((id) => !Object.is(before[id as keyof Measurements], measurements[id as keyof Measurements])) ?? null
      : null;
    void redoing;
    materialSelectionExplicit = snapshot.materialSelectionExplicit;
    view = snapshot.view;
    bodyCroquisView = snapshot.bodyCroquisView;
    exportStep = customOneSizeStyle() ? 0 : snapshot.exportStep;
    fabricWidth = snapshot.fabricWidth;
    nestScope = snapshot.nestScope;
    surfaceBook = snapshot.surfaceBook;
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
    refusedGesture = null;
    markOutputDirty(true);
    const marks = reviewMarks.get(snapshot);
    const sameDrawing = marks?.semanticEdits === semanticEdits && marks?.surfaceBook === surfaceBook;
    measurementsReviewed = marks?.measurementsReviewed === true;
    styleReviewed = sameDrawing && marks?.styleReviewed === true;
    checkReviewed = sameDrawing && marks?.checkReviewed === true;
    rememberReviewMarks();
    typingKey = null;
    draw();
    // M2-7: the pager shows the page of the field the step changed, so the field and its message are in view.
    const changedControl = changedKey === null ? null
      : root.querySelector<HTMLElement>(`#controls-panel [data-guidance-control="${changedKey}"]`);
    const changedPage = changedControl?.closest<HTMLElement>("[data-control-page]");
    if (changedPage && changedPage.dataset.controlStage === (journey.step === "fit" ? "fit" : "measure")) {
      setControlPage(Number(changedPage.dataset.controlPage));
    }
    // Focus stays on the control that asked (the Undo or Redo button, a link) while it is
    // still shown and usable; otherwise it goes to the revealed changed field, never to a hidden element.
    const usable = (element: HTMLElement | null): element is HTMLElement => element !== null && element !== document.body
      && element.isConnected && root.contains(element) && !(element as HTMLButtonElement).disabled
      && (typeof element.checkVisibility === "function" ? element.checkVisibility() : true)
      && element.closest("[hidden], [inert]") === null;
    let equivalent: HTMLElement | null = null;
    if (usable(focusBefore)) {
      if (document.activeElement !== focusBefore) focusBefore.focus({ preventScroll: true });
    } else if ((equivalent = panelControlSelectors.map((selector) => root.querySelector<HTMLElement>(
      `#controls-panel ${selector}`)).find((candidate) => usable(candidate ?? null)) ?? null) !== null) {
      // K-1: the same control in the redrawn row keeps the focus, so the next shortcut still reaches the app.
      equivalent.focus({ preventScroll: true });
    } else if (usable(changedControl)) {
      changedControl.focus();
      const refusalText = root.querySelector<HTMLElement>(`#error-${changedKey}`);
      if (refusalText?.textContent && typeof refusalText.scrollIntoView === "function") {
        refusalText.scrollIntoView({ block: "nearest" });
      }
    } else if (!usable(document.activeElement as HTMLElement | null)) {
      // Nothing usable is focused (undoing the first logo step switches Undo off and takes the logo's own
      // controls with it). A step always fills the opposite stack, so one of the two can still act: Undo,
      // else Redo.
      (!undoButton.disabled ? undoButton : redoButton).focus({ preventScroll: true });
    }
  }

  // Undo and Redo end any edit in progress, even if focus never left the field.
  const performUndo = (): boolean => {
    closeHistoryGesture();
    const current = historyPresent!;
    const transition = undoHistory(history, current);
    if (!transition) return false;
    history = transition.history;
    applyHistorySnapshot(transition.current);
    return true;
  };
  const performRedo = (): boolean => {
    closeHistoryGesture();
    const current = historyPresent!;
    const transition = redoHistory(history, current);
    if (!transition) return false;
    history = transition.history;
    applyHistorySnapshot(transition.current, true);
    return true;
  };

  const nativeEditingTarget = (target: EventTarget | null): boolean => {
    const element = target as HTMLElement | null;
    return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
      || element instanceof HTMLSelectElement || element?.isContentEditable === true;
  };
  addMountWindowListener("keydown", (event) => {
    if (activeMountRoot !== root || event.defaultPrevented || event.isComposing
      || !(event.ctrlKey || event.metaKey) || event.altKey || nativeEditingTarget(event.target)) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    const target = event.target instanceof Element ? event.target : null;
    const dialog = target?.closest("dialog");
    // The read-only Tech Pack can close onto Check when design history changes.
    if (target?.closest("#studio-route-projects") || (dialog && dialog !== teeLayout.reader)) return;
    if (refuseWhileHeld()) {
      event.preventDefault();
      return;
    }
    const redo = key === "y" || event.shiftKey;
    // Focus owns the shortcut even when its pattern history is empty.
    if (target?.closest("[data-direct-handles], #pattern-edit-panel")) {
      event.preventDefault();
      shiftSemanticHistory(redo ? "redo" : "undo");
    } else if (redo ? performRedo() : performUndo()) {
      event.preventDefault();
    }
  });
  addMountWindowListener("beforeunload", (event) => {
    if (activeMountRoot !== root) return;
    const unsavedCapture = captureSaveTimer !== null || captureWritesPending > 0 || captureSaveError !== null
      || [...heldRoutes.values()].some((route) => route.saveError !== null);
    if (outputRevision === savedRevision && !unsavedCapture) return;
    event.preventDefault();
    event.returnValue = "";
  });

  syncWorkspace(saved !== null && !untouchedStarter);
  savedRevision = outputRevision;
  savedDesignRevision = designRevision;
  savedPersistentOutputRevision = persistentOutputRevision;
  historyPresent = captureDraftSnapshot();
  recoveryTrackingEnabled = true;
  editedSinceSave = false;
  savedBaseline = currentSavedDesign();
  undoButton.addEventListener("click", () => { performUndo(); });
  redoButton.addEventListener("click", () => { performRedo(); });
  syncHistoryControls();
  if (projectWorkflow) {
    projectManager = new ProjectManager({
      host: projectManagerHost,
      workflow: projectWorkflow,
      confirm: (message, accept = "Continue") => new Promise((resolve) =>
        presentConfirmation("Confirm project action", message, accept, "Cancel", resolve)),
      initialStatusMessage: uiqOperationalClarityEnabled
        ? "Project data is stored locally on this device."
        : "Saved project is ready on this device.",
      getCurrentDesign: currentSavedDesign,
      getBlankDesign: blankSavedDesign,
      hasUnsavedChanges: () => persistentOutputRevision !== savedPersistentOutputRevision,
      onStyleLoaded: (loaded: LoadedProject, recovery: RecoveryPayload | null) => {
        const { id, design } = loaded.activeStyle;
        // Reload can replace an unsaved garment. Keep its entries available through Resume
        // while restoring the saved garment's own editor and file checks.
        setRouteAside(measurementCapture?.styleId !== id || measurementCapture.recipeId === design.workspace.garment);
        editorReturnNotice = false;
        applyLoaded(design, recovery, false);
        styleSavedOnce = !styleNeverSaved(loaded);
        projectPersistenceState.textContent = recovery
          ? "Style loaded · unfinished recovery is available below"
          : savedWording();
        projectPersistenceState.dataset.state = recovery ? "unsaved" : savedState();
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
      hasPendingDesignSave: () => projectSavePending,
      artworkStore: artworkAssetStore,
      inspectAsset: artworkInspector,
      inspectPackagedAsset: options.inspectArtworkFile ?? ((file: File) => inspectArtworkFile(file, { keepOriginal: true })),
      canFreezeOutputs: () => customOneSizeStyle()
        ? canExportRun() && gradePlanDesignIsSaved()
          && (gradePlanSelectedLabel === null || selectedGradePlanSize()?.poms.every((pom) => pom.exceptionReason === null) === true)
        : canExport() && styleReviewed && checkReviewed && baseDesignValid(),
      getFreezeBlocker: () => customOneSizeStyle()
        ? gradePlanApproved()
          ? currentGradePlanRun().issues[0]
            ?? (gradePlanSelectedLabel !== null && selectedGradePlanSize()?.poms.some((pom) => pom.exceptionReason !== null)
              ? selectedSizeExceptionNote(selectedGradePlanSize()!.label)
              : canExportRun() ? null : "Confirm your style and checks before keeping a copy.")
          : "To keep a copy, approve your size plan first."
        : recipe.name !== "tee" || canExport() ? null : teeFreezeBlocker(),
      // The Tee's problems are listed on Check; Freeze offers the way there.
      showChecks: () => {
        root.querySelector<HTMLButtonElement>("#studio-nav-design")!.click();
        setStep("refine");
        outputTitle.focus();
      },
      offersChecks: () => recipe.name === "tee" && !canExport(),
      // After a specification save: Export again, with the saved record open.
      backToExport: () => {
        root.querySelector<HTMLButtonElement>("#studio-nav-design")!.click();
        if (journey.step !== "output" && canEnterExport()) setStep("output");
        refreshPackRecord();
        const record = root.querySelector<HTMLDetailsElement>("#production-pack-details");
        if (!record) return;
        record.open = true;
        record.querySelector<HTMLElement>("summary")!.focus();
      },
      getTechPackShareOutput: async (expectedRevisionId: string): Promise<TechPackShareFreezeInput | null> => {
        const captureMessage = productionPackCaptureBlocker();
        if (captureMessage) throw new Error(captureMessage);
        const expected = productionPackContext(projectWorkflow.snapshot);
        if (!expected.ok || expected.value.revision.revisionId !== expectedRevisionId
          || expected.value.record.approval.state !== "APPROVED"
          || expected.value.record.approval.revisionId !== expectedRevisionId) {
          throw new Error(expected.ok
            ? "Approve the saved version first."
            : expected.message);
        }
        const expectedKey = productionPackBindingKey(expected.value.binding);
        const fresh = await readFreshProductionPackContext();
        if (!fresh.ok || productionPackBindingKey(fresh.value.binding) !== expectedKey) {
          throw new Error(fresh.ok
            ? "The saved version or its approval changed in another window. Reload, then keep a copy."
            : fresh.message);
        }
        const sections = [...productionPackSections];
        const artwork = await productionPackArtwork(fresh.value, sections);
        const outputs = await createProductionPackOutputs({
          record: fresh.value.record,
          revision: fresh.value.revision,
          currentHeadRevisionId: fresh.value.revision.revisionId,
          preset: productionPackPreset,
          selectedSections: sections,
          ...artwork,
        });
        const after = await readFreshProductionPackContext();
        if (!after.ok || productionPackBindingKey(after.value.binding) !== expectedKey
          || !productionPackOutputMatchesCurrentRevision(outputs, after.value.binding)
          || outputs.manifest.selectedSections.length !== sections.length
          || outputs.manifest.selectedSections.some((section, index) => section !== sections[index])) {
          throw new Error("The saved version changed while the copy was being made. Reload and try again.");
        }
        // The design can still change while files generate (keyboard Undo), so check the readings again.
        const lateCaptureMessage = productionPackCaptureBlocker();
        if (lateCaptureMessage) throw new Error(`No copy was kept. ${lateCaptureMessage}`);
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
        // The Tech Pack reads the logo state before the placement sheet is built.
        // Settle that read first so only the placement sheet reports a missing image.
        if (logo.hasImageLogo()) await logo.imagesReady();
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
        const bandOptions = currentTeeNeckbandOptions();
        const frozenBandSettings = vNeckActive
          ? teeNeckbandSettings(selectedPlanSize, bandOptions)
          : null;
        const canFreezeVBand = vNeckActive && !vNeckConflict && teeVBandOutputError === "" && frozenBandSettings !== null;
        const projectorRun = customRun?.map((size) => ({
          label: size.label, step: size.position, block: size.block!, allowances: allowancesForOptions(size.options!),
          options: size.options!,
        }));
        const wholeRunOptions = vNeckActive && !vNeckConflict
          ? { ...recipeOptions(), ...bandOptions }
          : recipeOptions();
        const frozenPlacementPages = (await techPackPlacementPages()) ?? undefined;
        const techPack = customRun
          ? exportTechPackV2ForGradePlan(techPackRecipe, customRun.map((size) => ({
            label: size.label, measurements: size.measurements!,
            options: vNeckActive && !vNeckConflict ? { ...size.options!, ...bandOptions } : size.options!,
            block: size.block!,
          })), undefined, stretchFabric, surfacePlacementsNow(), targetStyle, gradePlanState!.plan!.baseSizeLabel!,
            pomExceptionRows(customRun), starterOutputStatusNote(), false, logoArtworkText, frozenPlacementPages)
          : exportTechPackV2(techPackRecipe, measurements, undefined, stretchFabric, wholeRunOptions, surfacePlacementsNow(), targetStyle,
            starterOutputStatusNote(), logoArtworkText, frozenPlacementPages);
        const selectedSizeOptions = recipeOptions(currentRecipe);
        const artifacts = [
          { artifactId: "selected-size-svg", extension: "svg", displayName: `${exportRecipeName()}-${label}.svg`, mediaType: "image/svg+xml", content: exportSvg(pieces, allowances, notchesForRecipeOptions(currentRecipe, selectedSizeOptions)) },
          { artifactId: "selected-size-dxf", extension: "dxf", displayName: `${exportRecipeName()}-${label}.dxf`, mediaType: "image/vnd.dxf", content: exportDxf(withBiasCutGrainlineMarks(pieces, selectedSizeOptions), allowances) },
          { artifactId: "selected-size-tiled-pdf", extension: "pdf", displayName: `${exportRecipeName()}-${label}.pdf`, mediaType: "application/pdf", content: exportTiledPdf(
            pieces, allowances, currentRecipe, selectedSizeOptions,
          ) },
          { artifactId: "selected-size-a0-pdf", extension: "pdf", displayName: `${exportRecipeName()}-${label}-A0.pdf`, mediaType: "application/pdf", content: exportA0Pdf(pieces, allowances, notchesForRecipeOptions(currentRecipe, selectedSizeOptions), undefined, recipeA0OverflowEnabled(currentRecipe, selectedSizeOptions), pdfMarkLabelLayout(currentRecipe)) },
          { artifactId: "whole-run-tech-pack-pdf", extension: "pdf", displayName: `${exportRecipeName()}-techpack.pdf`, mediaType: "application/pdf", content: techPack },
          { artifactId: "whole-run-projector-svg", extension: "svg", displayName: `${exportRecipeName()}-projector.svg`, mediaType: "image/svg+xml", content: exportProjectorSvg(currentRecipe, measurements, recipeOptions(), projectorRun, customRun ? pomExceptionRows(customRun) : [], starterOutputStatusNote("projector")) },
          // A Tee logo keeps this slot's id but holds the placement PDF; every
          // other design freezes the same surface sheet as before.
          logo.hasImageLogo()
            ? { artifactId: "whole-run-surface-sheet-svg", extension: "pdf", displayName: `${exportRecipeName()}-placement.pdf`, mediaType: "application/pdf", content: await frozenPlacementPdf() }
            : { artifactId: "whole-run-surface-sheet-svg", extension: "svg", displayName: `${exportRecipeName()}-surface-sheet.svg`, mediaType: "image/svg+xml", content: exportSurfaceSheet(surfacePlacementsNow(), targetStyle, await printSheetImages()) },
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
          }, undefined, stretchFabric, surfacePlacementsNow(), targetStyle, false, logoArtworkText);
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
    onChange: (pane) => {
      applyInspectionPresentation();
      renderSpatialGuidance();
      syncLogoProblem();
      // "Edit logo size and position" leads to those fields, open and in view.
      if (pane === "controls" && journey.step === "fit" && logo.hasLogo()) {
        logo.element.open = artworkSectionShown = artworkSectionChoice = true;
        logo.element.scrollIntoView?.({ block: "nearest" });
      }
    },
    // With a logo the drawing pane is the garment, so the toggle says so.
    label: (pane) => !teeEditStep() || !previewActive || !logo.hasLogo() ? undefined
      : pane === "controls" ? "Show logo on the Tee"
        : journey.step === "fit" ? "Edit logo size and position" : undefined,
  });
  registerMountCleanup(() => narrowWorkspace!.dispose());
  const viewMenu = mountViewMenu(root);
  registerMountCleanup(() => viewMenu.dispose());
  // Those three change the drawing area, so a camera taken before them would not be Fit (DZ-11).
  draftingCamera = null;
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
      finishConfirmation();
      closeGradeRefresh();
      const techPackWasOpen = readerVersion !== null;
      closeTechPackReader();
      if (closeProductionPackReader() || techPackWasOpen) {
        root.querySelector<HTMLElement>(".phone-workspace [role='tab'][aria-selected='true']")!.focus();
      }
    };
    addMountWindowListener("resize", closeDesktopOverlaysOnPhone);
    closeDesktopOverlaysOnPhone();
  }
  // The Tee's layout, labels and drawing surface differ above and below 760 px, and only a
  // draw applies them. Added last, so an overlay closed for the phone keeps its focus move.
  let phoneWidth = window.innerWidth <= 760;
  // The phone layout hides the design fields, so the browser drops focus from the one in use,
  // sometimes before the resize is reported. Leaving a field on the wide layout forgets it.
  let fieldInUse: HTMLElement | null = null;
  root.addEventListener("focusin", (event) => {
    const target = event.target as HTMLElement;
    fieldInUse = target.matches("input, select, textarea") ? target : null;
  });
  root.addEventListener("focusout", (event) => {
    if (window.innerWidth > 760 && !event.relatedTarget) fieldInUse = null;
  });
  addMountWindowListener("resize", () => {
    if (window.innerWidth <= 760 === phoneWidth) return;
    phoneWidth = !phoneWidth;
    let focused = document.activeElement as HTMLElement;
    if (!phoneWidth && focused === document.body && fieldInUse) focused = fieldInUse;
    // A draw rewrites this box from the pattern; a length still being typed stays.
    const typedLength = hemInput.value;
    draw();
    if (typedLength !== "" || focused === hemInput) hemInput.value = typedLength;
    // As at mount, the camera is taken from the finished layout.
    draftingCamera = null;
    applyInspectionPresentation();
    renderSpatialGuidance();
    if (focused !== document.activeElement && focused !== document.body && focused.isConnected) {
      focused.focus({ preventScroll: true });
    }
  });
  // Inline styles follow the custom properties; SVG drawings and thumbnails hold literal colours.
  registerMountCleanup(themeController.subscribeTheme(({ theme }) => {
    if (theme === screenTheme) return;
    screenTheme = theme;
    refreshCatalogThumbnails(root, theme);
    draw();
  }));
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
