import type { LoadedProject, ProjectRepositoryError } from "./project-repository";
import { projectCollections, projectScenarios, isCustomOneSizeStyle } from "./project-records";
import type { RecoveryPayload, SavedDesign, StyleRecord } from "./project-records";
import { GARMENTS, garmentForConstruction, garmentOptionsForStyle } from "../drafting";
import { SHARE_UNCHECKED_NOTE } from "./check-export";
import { plainRecordText, projectErrorText } from "./screen-errors";
import { ProjectWorkflow, type TechPackShareFreezeInput } from "./project-workflow";
import { storeArtworkFile, type ArtworkAssetStore } from "../surface/artwork-store";
import type { InspectedArtworkFile } from "../surface/artwork-file";
import {
  createProjectPackage,
  importProjectPackage,
  ProjectPackageError,
  PROJECT_PACKAGE_MAX_ASSETS,
  projectPackageReferencedAssetCount,
  readProjectPackage,
  type ProjectPackageOptions,
  type ProjectPackageProgress,
} from "./project-package";
import {
  TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION,
  VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION,
  type FrozenArtifactInput,
} from "./style-revisions";
import type { GradePlanRecord } from "./grade-plan";
import type { FieldEvidenceStatus, FieldProvenance, FieldValidationStatus } from "./field-provenance";
import { TECH_PACK_T02_RECORD_VERSION, TECH_PACK_T03_RECORD_VERSION, isMakerCoverField, locateTechPackRecordProblem, parseTechPackRecord } from "./tech-pack-records";
import type {
  TechPackBomRow,
  TechPackColorway,
  TechPackColorwayAssignment,
  TechPackField,
  TechPackFieldValue,
  TechPackMaterial,
  TechPackRecord,
  TechPackRecordProblem,
  TechPackSemanticKind,
} from "./tech-pack-records";
import { EMPTY_COVER_ACTION, EMPTY_COVER_REASON } from "./tech-pack-screen-text";
import { isUserOrigin, missingSourceDetails, renderTechPackEditor, techPackLinkLabels } from "./tech-pack-editor";
import { renderTechPackT02Editor, type TechPackT02EditorModel } from "./tech-pack-t02-editor";
import { evaluateTechPackT02 } from "./tech-pack-t02-validation";
import {
  constructionReferenceOptions,
  renderTechPackOperationEditor,
  renderTechPackOperationRows,
  renderTechPackOperationValidation,
  type TechPackOperationEditorModel,
} from "./tech-pack-operation-editor";
import { evaluateTechPackOperationRecordSet } from "./tech-pack-operation-validation";
import { buildTechPackReferenceReconciliation } from "./tech-pack-operation-reconciliation";
import {
  TECH_PACK_OPERATION_RECIPE_IDS,
  TECH_PACK_OPERATION_RECORD_VERSION_V2,
  emptyTechPackOperationRecordSetV2,
  parseTechPackOperationRecordSet,
  unresolvedTechPackOperation,
  type TechPackOperationRecipeId,
  type TechPackOperationRecordSet,
} from "./tech-pack-operation-records";
import { TECH_PACK_POM_RECIPE_IDS, TECH_PACK_POM_UNITS, type TechPackPomDefinition, type TechPackPomRecipeId } from "./tech-pack-pom-records";
import { techPackShareScopeGroups } from "./tech-pack-sharing";
import { BRAND_PROFILE_RECORD_VERSION, parseBrandProfileRecord } from "./brand-profile-records";
import type { BrandProfileColor, BrandProfileRecord, BrandProfileRule } from "./brand-profile-records";
import {
  BRAND_PROFILE_HEX_ERROR_MESSAGE,
  brandProfileArtworkState,
  brandProfileArtworkStatus,
  brandProfileColorHexErrorIndex,
  renderBrandProfileEditor,
  type BrandProfileAssignmentChoice,
} from "./brand-profile-editor";
import { renderCollectionMatrix } from "./collection-matrix";
import {
  collectionDraftsAreDirty,
  emptyCollectionColorway,
  emptyCollectionRecord,
  emptyCollectionSku,
  emptyCollectionVariant,
  emptySharedMaterialGroup,
  prepareCollectionRecordsForSave,
  reduceCollectionDrafts,
  renderCollectionEditor,
  updateCollectionDraftField,
  type CollectionEditorScope,
} from "./collection-editor";
import { parseCollectionRecord, type CollectionRecord } from "./collection-records";
import {
  PROJECT_SCENARIO_INPUT_ROW_LIMIT,
  SCENARIO_INPUT_ROW_LIMIT,
  addMissingScenarioVariantRows,
  createBlankScenarioRecord,
  createScenarioWithinProjectLimits,
  scenarioDraftsAreDirty,
  scenarioInputRowCount,
  type ScenarioDraftScope,
  type ScenarioRecord,
  type ScenarioRowKind,
} from "./scenario-records";
import {
  reduceScenarioDrafts,
  renderScenarioEditor,
  updateScenarioEditorControls,
} from "./scenario-editor";
import { renderScenarioComparison } from "./scenario-comparison";
import {
  emptyTechPackPomRecordSet,
  parseTechPackPomRecordSet,
  type TechPackPomRecordSet,
  type TechPackPomSampleQaRound,
  type TechPackPomSampleReading,
  type TechPackPomQaObservation,
} from "./tech-pack-sample-qa-records";
import {
  editProfessionalJsonDraft,
  pruneProfessionalOrigins,
  renderProfessionalDraft,
  type ProfessionalKind,
  type ProfessionalOriginMemory,
} from "./professional-fields";
import "./professional-navigation.css";

export interface ProjectManagerOptions {
  readonly host: HTMLElement;
  readonly workflow: ProjectWorkflow;
  readonly getCurrentDesign: () => SavedDesign | null;
  readonly getBlankDesign: () => SavedDesign;
  readonly hasUnsavedChanges: () => boolean;
  readonly onStyleLoaded: (loaded: LoadedProject, recovery: RecoveryPayload | null) => void;
  readonly setBusy: (busy: boolean) => void;
  readonly hasPendingDesignSave?: () => boolean;
  /** Called while an operation replaces what the editor holds; returns its release. */
  readonly holdEditor?: () => () => void;
  readonly flushPendingFieldObservations?: () => Promise<void>;
  readonly hasPendingFieldObservations?: () => boolean;
  readonly artworkStore?: ArtworkAssetStore;
  readonly inspectAsset?: (file: File) => Promise<InspectedArtworkFile>;
  /** Validates a backup's artwork, which is restored with its own bytes. */
  readonly inspectPackagedAsset?: (file: File) => Promise<InspectedArtworkFile>;
  readonly savePackage?: (filename: string, blob: Blob) => Promise<boolean>;
  readonly canFreezeOutputs?: () => boolean;
  readonly getFreezeBlocker?: () => string | null;
  /** Offers the way from a refused Freeze to the list of what blocks it. */
  readonly offersChecks?: () => boolean;
  readonly showChecks?: () => void;
  /** Offered beside a saved specification: back to the Export it was opened from. */
  readonly backToExport?: () => void;
  readonly getFrozenOutputSet?: () => {
    readonly artifacts: readonly FrozenArtifactInput[];
    readonly selectedSizes: readonly { readonly sizeId: string; readonly label: string }[];
    readonly schemaVersion?: 1 | 2 | typeof VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION;
    readonly approvalRefs?: readonly string[];
    readonly gradePlanFreeze?: { readonly record: GradePlanRecord; readonly approvalRef: string };
  } | null | Promise<{
    readonly artifacts: readonly FrozenArtifactInput[];
    readonly selectedSizes: readonly { readonly sizeId: string; readonly label: string }[];
    readonly schemaVersion?: 1 | 2 | typeof VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION;
    readonly approvalRefs?: readonly string[];
    readonly gradePlanFreeze?: { readonly record: GradePlanRecord; readonly approvalRef: string };
  } | null>;
  readonly getTechPackShareOutput?: (expectedRevisionId: string) => Promise<TechPackShareFreezeInput | null>;
  /** Why unresolved guided readings hold this stage right now, or null. */
  readonly getGuidedBlocker?: (stage: "review" | "share") => string | null;
  readonly saveFrozenArtifact?: (filename: string, bytes: Blob, mediaType: string) => Promise<boolean>;
  readonly confirm?: (message: string, accept?: string) => boolean | Promise<boolean>;
  readonly packageOptions?: Pick<ProjectPackageOptions, "idFactory" | "now">;
  readonly initialStatusMessage?: string;
  readonly techPackIdFactory?: () => string;
}

type ProjectAction = "create" | "duplicate" | "rename" | "reload" | "switch" | "archive" | "restore"
  | "switch-project" | "export-package" | "import-package" | "compare-revisions" | "restore-revision"
  | "freeze-outputs" | "download-frozen" | "save-tech-pack" | "discard-tech-pack"
  | "begin-tech-pack-review" | "approve-tech-pack-review" | "freeze-tech-pack-share";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
  })[character]!);
}

function constructionErrorMessage(error: string): string {
  if (error === "T03 record set has missing or unknown fields.") {
    return "Some construction details are missing or not recognized. Add the required ones and remove any extra ones.";
  }
  if (error === "T03 record set does not match the expected recipe.") {
    return "Construction details belong to a different garment.";
  }
  return error.replace(/\bT03\b/g, "construction");
}

function firstProfessionalField(editor: HTMLElement, at: number): HTMLElement | null | undefined {
  return editor.querySelectorAll(".pf-record")[at]?.querySelector<HTMLElement>("input, select, textarea");
}

const CHECK_DISCLOSURES = ".t02-validation details, .t03-validation details, .t03-reference-reconciliation details";

/** The record after a removed one, else the one before it: where keyboard focus continues in the removed row's place. */
function neighbor(ids: readonly string[], id: string): string | undefined {
  const at = ids.indexOf(id);
  return ids[at + 1] ?? ids[at - 1];
}

function errorMessage(error: unknown): string {
  const repositoryError = error as Partial<ProjectRepositoryError> | null;
  if (repositoryError?.code === "conflict") return "This project changed in another tab. Reload it before continuing.";
  const reworded = projectErrorText(error);
  if (reworded) return reworded;
  if (error instanceof Error && error.message) return error.message;
  return "The style change failed. The saved project was left unchanged.";
}

function styleLabel(style: StyleRecord): string {
  return `${style.name} · ${style.recipePresetId}`;
}

/** The garment's own name for a stored recipe id, so screens never show "woven-shirt". */
function garmentNameFor(recipeId: string): string {
  return GARMENTS.find((item) => item.name === recipeId)?.label ?? recipeId;
}

function recordTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Picker labels keyed by exact project ID. A unique name stays bare; projects whose names read alike add
 * the fewest stored facts that separate the whole group. `importedFrom` is set only on a copy created at
 * import, so "Imported copy" is the only provenance claimed; direct restores keep their source record.
 */
function projectLabels(projects: readonly LoadedProject[]): ReadonlyMap<string, string> {
  const groups = new Map<string, LoadedProject[]>();
  for (const entry of projects) {
    const key = entry.project.name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const labels = new Map<string, string>();
  for (const group of groups.values()) {
    if (group.length === 1) {
      labels.set(group[0]!.project.id, group[0]!.project.name);
      continue;
    }
    let idLength = 8;
    while (new Set(group.map((entry) => entry.project.id.slice(0, idLength))).size < group.length) idLength += 1;
    const facts = group.map(({ project, activeStyle }) => [
      [...(project.importedFrom ? ["Imported copy"] : []), `Created ${recordTime(project.createdAt)}`],
      [`Style ${activeStyle.name}`],
      [`Updated ${recordTime(project.updatedAt)}`],
      [`ID ${project.id.slice(0, idLength)}`],
    ]);
    // Project IDs are unique, so the ID fragment always ends the search.
    const distinct = [1, 2, 3, 4]
      .map((depth) => group.map((entry, index) => [entry.project.name, ...facts[index]!.slice(0, depth).flat()].join(" · ")))
      .find((candidate) => new Set(candidate).size === group.length)!;
    group.forEach((entry, index) => labels.set(entry.project.id, distinct[index]!));
  }
  return labels;
}

function projectPackageFilename(name: string): string {
  const safe = name.normalize("NFKC").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "project";
  return `${safe}.infinidrip.zip`;
}

const EMPTY_SPEC_REASON = "No sourced value has been entered.";
const EMPTY_SPEC_ACTION = "Enter a value with its source, or record why it remains unknown and the next action.";

function unresolvedTechPackField<T extends TechPackFieldValue>(
  fieldId: string,
  semanticKind: TechPackSemanticKind,
): TechPackField<T> {
  return {
    fieldId,
    semanticKind,
    value: null as T,
    unit: null,
    provenance: "UNRESOLVED",
    evidenceStatus: "UNCONFIRMED",
    validationStatus: "INVALID",
    sourceRef: null,
    method: null,
    capturedBy: null,
    capturedAt: null,
    inputRefs: [],
    ruleId: null,
    ruleVersion: null,
    inheritedFrom: null,
    unresolvedReason: EMPTY_SPEC_REASON,
    nextAction: EMPTY_SPEC_ACTION,
    evidenceRefs: [],
    confidence: "NOT_ASSESSED",
  };
}

function emptyTechPackMaterial(id: string): TechPackMaterial {
  const field = <T extends TechPackFieldValue>(name: string, kind: TechPackSemanticKind) =>
    unresolvedTechPackField<T>(`material.${id}.${name}`, kind);
  return {
    id,
    category: "fabric",
    name: field<string | null>("name", "MATERIAL_PROPERTY"),
    supplier: field<string | null>("supplier", "MATERIAL_PROPERTY"),
    articleId: field<string | null>("articleId", "MATERIAL_PROPERTY"),
    lotId: field<string | null>("lotId", "MATERIAL_PROPERTY"),
    composition: field<string | null>("composition", "MATERIAL_PROPERTY"),
    construction: field<string | null>("construction", "MATERIAL_PROPERTY"),
    weight: field<number | null>("weight", "MATERIAL_PROPERTY"),
    usableWidth: field<number | null>("usableWidth", "MATERIAL_PROPERTY"),
    finish: field<string | null>("finish", "MATERIAL_PROPERTY"),
    color: field<string | null>("color", "MATERIAL_PROPERTY"),
    directionalBehavior: field<string | null>("directionalBehavior", "MATERIAL_PROPERTY"),
    unitCost: field<number | null>("unitCost", "MATERIAL_PROPERTY"),
    currency: field<string | null>("currency", "MATERIAL_PROPERTY"),
    costBasis: field<string | null>("costBasis", "MATERIAL_PROPERTY"),
  };
}

function emptyTechPackBomRow(id: string, materialId: string): TechPackBomRow {
  const field = <T extends TechPackFieldValue>(name: string, kind: TechPackSemanticKind) =>
    unresolvedTechPackField<T>(`bom.${id}.${name}`, kind);
  return {
    id,
    componentRef: field<string | null>("componentRef", "PANEL_GEOMETRY"),
    placement: field<string | null>("placement", "STYLE_CONTROL"),
    materialId,
    quantity: field<number | null>("quantity", "MATERIAL_PROPERTY"),
    quantityBasis: field<TechPackBomRow["quantityBasis"]["value"]>("quantityBasis", "MATERIAL_PROPERTY"),
    requiredness: field<boolean | null>("requiredness", "STYLE_CONTROL"),
  };
}

function emptyTechPackColorway(id: string): TechPackColorway {
  return {
    id,
    name: unresolvedTechPackField<string | null>(`colorway.${id}.name`, "STYLE_CONTROL"),
    assignments: [],
  };
}

function emptyTechPackAssignment(
  id: string,
  bomRowId: string,
  materialId: string,
): TechPackColorwayAssignment {
  return {
    id,
    bomRowId,
    materialId,
    color: unresolvedTechPackField<string | null>(`assignment.${id}.color`, "MATERIAL_PROPERTY"),
  };
}

function techPackRecordId(factory?: () => string): string {
  const id = factory?.() ?? globalThis.crypto?.randomUUID?.();
  if (!id) throw new Error("Secure local IDs are unavailable; the tech-pack change was not applied.");
  return id;
}

function isTechPackField(value: unknown): value is TechPackField<TechPackFieldValue> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && typeof (value as { readonly fieldId?: unknown }).fieldId === "string";
}

function updateTechPackField(
  record: TechPackRecord,
  fieldId: string,
  property: string,
  value: unknown,
): TechPackRecord | null {
  let found = false;
  const update = (field: TechPackField<TechPackFieldValue>): TechPackField<TechPackFieldValue> => {
    if (field.fieldId !== fieldId) return field;
    found = true;
    if (property === "inheritedRevisionId" || property === "inheritedProvenance" || property === "inheritedSourceRef") {
      const prior = field.inheritedFrom;
      const inheritedFrom = {
        revisionId: prior?.revisionId ?? "",
        provenance: prior?.provenance ?? ("" as Exclude<FieldProvenance, "INHERITED" | "UNRESOLVED">),
        sourceRef: prior?.sourceRef ?? null,
      };
      if (property === "inheritedRevisionId") inheritedFrom.revisionId = value as string;
      if (property === "inheritedProvenance") inheritedFrom.provenance = value as Exclude<FieldProvenance, "INHERITED" | "UNRESOLVED">;
      if (property === "inheritedSourceRef") inheritedFrom.sourceRef = value as string | null;
      return { ...field, inheritedFrom };
    }
    if (property === "provenance" && value !== "INHERITED" && field.inheritedFrom !== null) {
      return { ...field, provenance: value as FieldProvenance, inheritedFrom: null };
    }
    if (property === "value") return { ...field, value: value as TechPackFieldValue };
    if (property === "unit") return { ...field, unit: value as string | null };
    if (property === "provenance") return { ...field, provenance: value as FieldProvenance };
    if (property === "evidenceStatus") return { ...field, evidenceStatus: value as FieldEvidenceStatus };
    if (property === "validationStatus") return { ...field, validationStatus: value as FieldValidationStatus };
    if (property === "sourceRef" || property === "method" || property === "capturedBy" || property === "capturedAt"
      || property === "ruleId" || property === "ruleVersion" || property === "unresolvedReason" || property === "nextAction") {
      return { ...field, [property]: value as string | null };
    }
    if (property === "inputRefs" || property === "evidenceRefs") {
      return { ...field, [property]: value as readonly string[] };
    }
    return field;
  };
  const updateFields = <T extends object>(source: T): T => {
    let changed = false;
    const result = { ...source } as Record<string, unknown>;
    for (const [key, member] of Object.entries(source)) {
      if (!isTechPackField(member)) continue;
      const next = update(member);
      if (next !== member) {
        result[key] = next;
        changed = true;
      }
    }
    return changed ? result as T : source;
  };
  const cover = updateFields(record.cover);
  const materials = record.materials.map((material) => updateFields(material));
  const bomRows = record.bomRows.map((row) => updateFields(row));
  const colorways = record.colorways.map((colorway) => ({
    ...colorway,
    ...updateFields(colorway),
    assignments: colorway.assignments.map((assignment) => updateFields(assignment)),
  }));
  return found ? { ...record, cover, materials, bomRows, colorways } : null;
}

function updateTechPackColorwayAssignment(
  record: TechPackRecord,
  targetAssignment: TechPackColorwayAssignment,
  update: (assignment: TechPackColorwayAssignment) => TechPackColorwayAssignment,
): TechPackRecord {
  const colorways = record.colorways.map((colorway) => ({
    ...colorway,
    assignments: colorway.assignments.map((assignment) => {
      if (assignment.id !== targetAssignment.id) return assignment;
      return update(assignment);
    }),
  }));
  return { ...record, colorways };
}

function appliedBrandProfileColor(
  field: TechPackField<string | null>,
  color: BrandProfileColor,
  selectedAt: string,
): TechPackField<string | null> {
  return {
    ...field,
    value: color.hex,
    unit: null,
    provenance: "USER_SELECTED",
    evidenceStatus: "USER_CONFIRMED",
    validationStatus: "VALID",
    sourceRef: `brand-profile-color:${color.id}`,
    method: "Selected as Brand Profile design intent; physical material is not verified.",
    capturedBy: "Local user",
    capturedAt: selectedAt,
    inputRefs: [],
    ruleId: null,
    ruleVersion: null,
    inheritedFrom: null,
    unresolvedReason: null,
    nextAction: null,
    evidenceRefs: [],
  };
}

function emptyBrandProfile(): BrandProfileRecord {
  return { schemaVersion: BRAND_PROFILE_RECORD_VERSION, colors: [], artworkAssetIds: [], rules: [] };
}

function techPackFields(record: TechPackRecord): TechPackField<TechPackFieldValue>[] {
  return [
    record.cover, ...record.materials, ...record.bomRows, ...record.colorways,
    ...record.colorways.flatMap((colorway) => colorway.assignments),
  ].flatMap((source) => Object.values(source).filter(isTechPackField));
}

function techPackControlValue(target: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, property: string): unknown {
  if (property === "inputRefs" || property === "evidenceRefs") {
    return target.value.split(/\r?\n/).filter((entry) => entry.length > 0);
  }
  if (property === "value") {
    if (target instanceof HTMLInputElement && target.type === "number") {
      if (target.value === "") return null;
      return Number.isFinite(target.valueAsNumber) ? target.valueAsNumber : Number.NaN;
    }
    if (target instanceof HTMLSelectElement && ["", "true", "false"].includes(target.value)) {
      return target.value === "" ? null : target.value === "true";
    }
    return target.value === "" ? null : target.value;
  }
  if (property === "inheritedRevisionId") return target.value;
  if (property === "value" || property === "unit" || property === "sourceRef" || property === "method"
    || property === "capturedBy" || property === "capturedAt" || property === "ruleId" || property === "ruleVersion"
    || property === "unresolvedReason" || property === "nextAction" || property === "inheritedSourceRef") return target.value === "" ? null : target.value;
  return target.value;
}

type ProjectTask = "project" | "planning" | "specification";

/** Three task groups own the Projects panel; each destination is an existing section. */
const PROJECT_TASKS: readonly {
  readonly task: ProjectTask;
  readonly label: string;
  readonly destinations: readonly { readonly id: string; readonly label: string }[];
}[] = [
  { task: "project", label: "Project and styles", destinations: [
    { id: "project-index-title", label: "Projects on this device" },
    { id: "revision-history-title", label: "Saved versions" },
  ] },
  { task: "planning", label: "Brand and planning", destinations: [
    { id: "project-destination-brand", label: "Brand profile" },
    { id: "project-destination-collections", label: "Collections" },
    { id: "project-destination-scenarios", label: "Scenarios" },
  ] },
  { task: "specification", label: "Technical specification", destinations: [
    { id: "project-destination-cover", label: "Cover and materials" },
    { id: "project-destination-pom", label: "Measurements" },
    { id: "project-destination-construction", label: "Construction" },
  ] },
];

function openEnclosingDetails(element: Element): void {
  for (let details = element.closest("details"); details; details = details.parentElement?.closest("details") ?? null) {
    details.open = true;
  }
}

/** The one entry a rejected field's message is about, as the editor names it. */
function refusedProperty(field: TechPackField<TechPackFieldValue>, error: string): string {
  const unrecorded = (["capturedBy", "capturedAt", "method"] as const).find((key) => field[key] === null);
  if (/capture time must/.test(error)) return "capturedAt";
  if (/actor/.test(error) && unrecorded) return unrecorded;
  if (/rule/.test(error)) return field.ruleId === null ? "ruleId" : "ruleVersion";
  if (/source/i.test(error)) return field.sourceRef === null ? "sourceRef" : unrecorded ?? "sourceRef";
  if (/unit/.test(error)) return "unit";
  if (/evidence status|Conflicting evidence/.test(error)) return "evidenceStatus";
  if (/reason and next action/.test(error)) return field.unresolvedReason === null ? "unresolvedReason" : "nextAction";
  if (/validation status|marked valid/.test(error)) return "validationStatus";
  return "value";
}

function projectDestination(id: string, label: string, content: string): string {
  return `<section class="project-destination" id="${id}" tabindex="-1" aria-label="${label}">${content}</section>`;
}

function progressLabel(value: ProjectPackageProgress): string {
  const percent = value.totalBytes === 0 ? 100 : Math.min(100, Math.floor((value.completedBytes / value.totalBytes) * 100));
  const phase = value.phase === "prepare" ? "Preparing artwork" : value.phase === "write" ? "Writing backup"
    : value.phase === "validate" ? "Checking package" : value.phase === "stage" ? "Staging artwork" : "Saving project records";
  return `${phase} · ${percent}%`;
}

export function recoveryPayloadOrNull(loaded: LoadedProject): RecoveryPayload | null {
  const recovery = loaded.activeRecovery;
  return recovery ? recovery.payload : null;
}

export class ProjectManager {
  private message: string;
  /** The last specification save succeeded; its confirmation offers the way back to Export. */
  private savedSpecification = false;
  private busy = false;
  private controller: AbortController | null = null;
  private progressState: ProjectPackageProgress | null = null;
  private progressPaintedBytes = 0;
  private styleNameDraft = "";
  private revisionComparison = "";
  private compareLeftId = "";
  private compareRightId = "";
  private techPackDraft: TechPackRecord | null = null;
  /** Actor and time this editor filled in for a user origin and may still withdraw, by field ID. */
  private readonly automaticAttribution = new Map<string, Partial<Record<"capturedBy" | "capturedAt" | "method", string>>>();
  private techPackDefinitionsJsonDraft: string | null = null;
  private techPackOperationsJsonDraft: string | null = null;
  private readonly professionalOrigins: ProfessionalOriginMemory = new Map();
  private techPackInputError = "";
  private brandProfileProjectId = "";
  private brandProfileDraft = emptyBrandProfile();
  private brandProfileFiles: File[] = [];
  private brandProfileAssetStatusKey = "";
  private brandProfileMissingIds: readonly string[] | null = null;
  private selectedBrandProfileColorId = "";
  private selectedBrandProfileAssignmentId = "";
  private collectionDraftProjectId = "";
  private collectionDrafts: readonly CollectionRecord[] = [];
  private collectionDraftBase: readonly CollectionRecord[] = [];
  private scenarioDraftProjectId = "";
  private scenarioDrafts: readonly ScenarioRecord[] = [];
  private scenarioDraftBase: readonly ScenarioRecord[] = [];
  private projectManagerOpen = false;
  private selectedTask: ProjectTask = "project";
  private readonly taskScrollPositions = new Map<ProjectTask, number>();
  /** Open state of each T02/T03 check disclosure by class, kept while an invalid draft hides it so a correction restores it. */
  private readonly checkDisclosures = new Map<string, boolean>();
  private projects: readonly LoadedProject[];
  private readonly cancelPortal: HTMLDivElement;

  constructor(private readonly options: ProjectManagerOptions) {
    this.message = options.initialStatusMessage ?? "Saved project is ready on this device.";
    this.projects = [options.workflow.snapshot];
    let portal = document.querySelector<HTMLDivElement>("#project-operation-cancel");
    if (!portal) {
      portal = document.createElement("div");
      portal.id = "project-operation-cancel";
      portal.className = "project-operation-cancel";
      portal.innerHTML = `<span role="status" aria-live="polite">Project backup in progress.</span><button type="button">Cancel</button>`;
      document.body.append(portal);
    }
    this.cancelPortal = portal;
    this.cancelPortal.querySelector("button")!.onclick = () => this.controller?.abort();
    options.host.addEventListener("toggle", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLDetailsElement) || !target.classList.contains("project-manager-details")) return;
      if (target.open === this.projectManagerOpen) return;
      const summaryHadFocus = target.querySelector("summary") === document.activeElement;
      this.projectManagerOpen = target.open;
      this.render();
      if (summaryHadFocus) {
        this.options.host.querySelector<HTMLElement>(".project-manager-details > summary")?.focus();
      }
    }, true);
    options.host.addEventListener("input", (event) => {
      const target = event.target;
      if (target instanceof HTMLInputElement && target.id === "project-style-name") {
        this.styleNameDraft = target.value;
        return;
      }
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        if ((target instanceof HTMLInputElement || target instanceof HTMLSelectElement) && target.closest(".t02-add-definition")) {
          this.clearT02DefinitionFieldError(target);
        }
        if (target.dataset.professionalKind) this.updateProfessionalField(target, target.value, false);
        else if (this.updateScenarioFieldDraft(target)) {
          this.updateScenarioEditorControls();
          this.updateScenarioComparison();
        }
        else if (this.updateCollectionFieldDraft(target)) this.updateCollectionEditorControls();
        else if (this.updateBrandProfileFieldDraft(target)) this.updateBrandProfileControls();
        else if (target.dataset.t01Input === "true") {
          // A refused mark belongs to the words that were refused.
          target.removeAttribute("aria-invalid");
          this.updateTechPackFromControl(target);
        }
        else if (target.dataset.t02Input) this.updateT02TechPackFromControl(target);
        else if (target.dataset.t03Input === "operations" && target instanceof HTMLTextAreaElement) this.updateT03TechPackFromControl(target);
        this.updateTaskStates();
      }
    });
    options.host.addEventListener("click", (event) => {
      const taskLink = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-project-task]") : null;
      if (taskLink) {
        event.preventDefault();
        this.selectTask(taskLink.dataset.projectTask as ProjectTask, taskLink.dataset.projectTaskTarget);
        return;
      }
      if (event.target instanceof Element && event.target.closest("[data-project-show-checks]")) {
        this.options.showChecks?.();
        return;
      }
      if (event.target instanceof Element && event.target.closest("[data-project-back-to-export]")) {
        this.savedSpecification = false;
        this.options.backToExport?.();
        return;
      }
      if (event.target instanceof Element && event.target.closest("[data-project-task-return]")) {
        event.preventDefault();
        this.returnToTaskNav();
        return;
      }
      const professionalAction = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-professional-edit]") : null;
      if (professionalAction && !this.busy) {
        event.preventDefault();
        this.updateProfessionalField(professionalAction, professionalAction.dataset.professionalValue ?? "", true);
        return;
      }
      const scenarioTarget = event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-scenario-action]") : null;
      if (scenarioTarget && !this.busy) {
        event.preventDefault();
        this.handleScenarioEditorAction(scenarioTarget);
        return;
      }
      const collectionTarget = event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-collection-action]") : null;
      if (collectionTarget && !this.busy) {
        event.preventDefault();
        this.handleCollectionEditorAction(collectionTarget);
        return;
      }
      const brandProfileTarget = event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-brand-profile-action]") : null;
      if (brandProfileTarget && !this.busy) {
        event.preventDefault();
        void this.handleBrandProfileAction(brandProfileTarget);
        return;
      }
      const referenceAdd = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-t03-reference-add]") : null;
      if (referenceAdd && !this.busy && !referenceAdd.disabled) {
        this.addConstructionReference(referenceAdd);
        return;
      }
      const t03Target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-t03-action]") : null;
      if (t03Target && !this.busy) {
        event.preventDefault();
        this.handleT03TechPackAction(t03Target);
        return;
      }
      const t02Target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-t02-action]") : null;
      if (t02Target && !this.busy) {
        event.preventDefault();
        this.handleT02TechPackAction(t02Target);
        return;
      }
      const t01Target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-t01-action]") : null;
      if (t01Target && !this.busy) {
        event.preventDefault();
        this.handleTechPackAction(t01Target);
        return;
      }
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-project-action]") : null;
      const action = target?.dataset.projectAction as ProjectAction | undefined;
      if (!action || this.busy) return;
      event.preventDefault();
      if (action === "import-package") {
        void this.handle(action, target?.dataset.styleId, target);
        return;
      }
      if (!this.options.flushPendingFieldObservations
        || this.options.hasPendingFieldObservations?.() === false) {
        void this.handle(action, target?.dataset.styleId, target);
        return;
      }
      void this.runAfterFieldHistory(() => this.handle(action, target?.dataset.styleId, target));
    });
    options.host.addEventListener("change", (event) => {
      const target = event.target;
      if (target instanceof HTMLSelectElement && target.hasAttribute("data-t03-reference-select")) {
        const add = target.closest("[data-t03-reference-picker]")?.querySelector<HTMLButtonElement>("[data-t03-reference-add]");
        if (add) add.disabled = this.busy || target.disabled || target.value === "";
        return;
      }
      if (target instanceof HTMLSelectElement && target.closest(".t02-add-definition")) {
        this.clearT02DefinitionFieldError(target);
      }
      if (target instanceof HTMLTextAreaElement && (target.dataset.t02Input === "definitions" || target.dataset.t03Input === "operations")) {
        const kind: ProfessionalKind = target.dataset.t02Input ? "pom" : "operations";
        if (kind === "pom") this.updateT02TechPackFromControl(target);
        else this.updateT03TechPackFromControl(target, false);
        this.syncProfessionalRecords(kind);
        this.updateTaskStates();
        return;
      }
      if (target instanceof HTMLSelectElement && target.dataset.professionalKind) {
        const focused = document.activeElement === target;
        const editorSelector = target.dataset.professionalKind === "pom" ? ".t02-editor" : ".t03-editor";
        const currentEditor = target.closest<HTMLElement>(editorSelector);
        if (!currentEditor) return;
        const disclosureKey = (details: HTMLDetailsElement) => [
          details.className,
          details.dataset.professionalFact,
          details.closest<HTMLElement>("[data-professional-record-id]")?.dataset.professionalRecordId,
        ].join("|");
        const openDisclosures = new Set(
          [...currentEditor.querySelectorAll<HTMLDetailsElement>("details[open]")].map(disclosureKey),
        );
        this.updateProfessionalField(target, target.value, false);
        this.render();
        for (const details of this.options.host.querySelectorAll<HTMLDetailsElement>(`${editorSelector} details`)) {
          if (openDisclosures.has(disclosureKey(details))) details.open = true;
        }
        if (focused) this.focusReplacement(target, ["professionalKind", "professionalRecord", "professionalPath"]);
        return;
      }
      if ((target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement)
        && this.updateScenarioFieldDraft(target)) {
        // A closed native select changes on every arrow key, so its replacement keeps keyboard focus.
        const focused = document.activeElement === target;
        this.render();
        if (focused) this.focusReplacement(target, ["seScenario", "seRowKind", "seRowId", "seField", "seNested"]);
        return;
      }
      if ((target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement)
        && this.updateCollectionFieldDraft(target)) {
        this.render();
        return;
      }
      if (target instanceof HTMLInputElement && target.id === "brand-profile-artwork-files") {
        this.brandProfileFiles = Array.from(target.files!);
        target.value = "";
        this.render();
        return;
      }
      if (target instanceof HTMLSelectElement && target.dataset.brandProfileColorSelection === "true") {
        this.selectedBrandProfileColorId = target.value;
        this.render();
        return;
      }
      if (target instanceof HTMLSelectElement && target.dataset.brandProfileAssignmentSelection === "true") {
        this.selectedBrandProfileAssignmentId = target.value;
        this.render();
        return;
      }
      if (target instanceof HTMLSelectElement && this.updateBrandProfileFieldDraft(target)) {
        this.render();
        return;
      }
      if (target instanceof HTMLInputElement && target.dataset.techPackShareScope) {
        this.syncTechPackShareControls();
        return;
      }
      if (target instanceof HTMLSelectElement && target.id === "revision-left") {
        this.compareLeftId = target.value;
        return;
      }
      if (target instanceof HTMLSelectElement && target.id === "revision-right") {
        this.compareRightId = target.value;
        return;
      }
      if (target instanceof HTMLSelectElement && target.dataset.t01Input === "true") {
        this.updateTechPackFromControl(target);
        return;
      }
      if (target instanceof HTMLSelectElement && target.dataset.t02Input) {
        this.updateT02TechPackFromControl(target);
        return;
      }
      if (!(target instanceof HTMLInputElement) || target.id !== "project-package-file") return;
      const file = target.files?.[0] ?? null;
      target.value = "";
      if (file) {
        if (this.options.flushPendingFieldObservations
          && this.options.hasPendingFieldObservations?.() !== false) {
          void this.runAfterFieldHistory(() => this.importPackage(file));
        }
        else void this.importPackage(file);
      }
    });
    this.render();
    const repository = options.workflow.repository as ProjectWorkflow["repository"] | undefined;
    if (repository && typeof repository.listProjects === "function") {
      void repository.listProjects().then((projects) => { this.projects = projects; this.render(); }).catch(() => undefined);
    }
  }

  refresh(message?: string): void {
    if (message !== undefined) this.message = message;
    this.brandProfileAssetStatusKey = "";
    this.brandProfileMissingIds = null;
    this.render();
  }

  /** The outcome of the last operation (a refused import, a restore) is said where it happened and is not carried
   * to other screens. Messages that still need the person's action (unsaved edits, a draft) stay. */
  forgetOutcome(): void {
    if (this.busy || this.techPackDraft !== null || this.options.hasUnsavedChanges()) return;
    this.message = this.options.initialStatusMessage ?? "Saved project is ready on this device.";
    const status = this.options.host.querySelector<HTMLElement>("#project-manager-status");
    if (status) status.textContent = this.message;
  }

  syncDesignSaveState(): void {
    this.updateTechPackStatus(this.message);
    const scope = this.options.host.querySelector("[data-project-specification-scope]");
    if (scope) scope.textContent = this.specificationScope(this.options.workflow.snapshot);
  }

  private currentTechPackRecord(): TechPackRecord | null {
    const active = this.options.workflow.snapshot.activeStyle;
    if (this.techPackDraft && this.techPackDraft.styleId !== active.id) return null;
    return this.techPackDraft ?? active.techPack;
  }

  /** The record the tech-pack editors show: a stale other-style draft yields to the active style's saved record. */
  private renderedTechPackRecord(): TechPackRecord {
    return this.currentTechPackRecord() ?? this.options.workflow.snapshot.activeStyle.techPack;
  }

  private savedBrandProfile(): BrandProfileRecord | null {
    const project = this.options.workflow.snapshot.project;
    return "brandProfile" in project ? project.brandProfile : null;
  }

  private syncBrandProfileProject(force = false): void {
    const loaded = this.options.workflow.snapshot;
    if (!force && this.brandProfileProjectId === loaded.project.id) return;
    this.brandProfileProjectId = loaded.project.id;
    this.brandProfileDraft = this.savedBrandProfile() ?? emptyBrandProfile();
    this.brandProfileFiles = [];
    this.brandProfileAssetStatusKey = "";
    this.brandProfileMissingIds = null;
    this.selectedBrandProfileColorId = "";
    this.selectedBrandProfileAssignmentId = "";
  }

  private savedCollections(): readonly CollectionRecord[] {
    return projectCollections(this.options.workflow.snapshot.project);
  }

  private savedScenarios(): readonly ScenarioRecord[] {
    return projectScenarios(this.options.workflow.snapshot.project);
  }

  private syncScenarioProject(force = false): void {
    const loaded = this.options.workflow.snapshot;
    const saved = this.savedScenarios();
    const sameProject = this.scenarioDraftProjectId === loaded.project.id;
    const draftChanged = scenarioDraftsAreDirty(this.scenarioDrafts, this.scenarioDraftBase);
    if (!force && sameProject && draftChanged) return;
    if (!force && sameProject && !scenarioDraftsAreDirty(saved, this.scenarioDraftBase)) return;
    this.scenarioDraftProjectId = loaded.project.id;
    this.scenarioDraftBase = saved;
    this.scenarioDrafts = saved;
  }

  private scenarioDraftIsDirty(): boolean {
    return scenarioDraftsAreDirty(this.scenarioDrafts, this.scenarioDraftBase);
  }

  private updateScenarioFieldDraft(
    target: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  ): boolean {
    const scenarioId = target.dataset.seScenario;
    const field = target.dataset.seField;
    if (!scenarioId || !field) return false;
    const rowKind = target.dataset.seRowKind as ScenarioRowKind | undefined;
    const rowId = target.dataset.seRowId;
    const nested = target.dataset.seNested;
    if (rowKind && rowId) {
      this.scenarioDrafts = reduceScenarioDrafts(this.scenarioDrafts, {
        type: "update-row", scenarioId, rowKind, rowId, field, value: target.value,
        ...(nested === "scope" || nested === "provenance" ? { nested } : {}),
      });
    } else {
      this.scenarioDrafts = reduceScenarioDrafts(this.scenarioDrafts, { type: "update", scenarioId, field, value: target.value });
    }
    return true;
  }

  private updateScenarioEditorControls(): void {
    updateScenarioEditorControls(
      this.options.host,
      this.scenarioDrafts,
      this.savedCollections(),
      this.savedScenarios(),
      this.busy,
    );
  }

  private handleScenarioEditorAction(target: HTMLElement): void {
    const action = target.dataset.scenarioAction;
    const scenarioId = target.dataset.seScenario!;
    const nextId = (): string => techPackRecordId(this.options.techPackIdFactory);
    const now = (): string => this.options.packageOptions?.now?.() ?? new Date().toISOString();
    if (action === "create") {
      if (this.collectionDraftIsDirty()) {
        this.message = "Save collection edits before creating a scenario so its blank rows match the saved variants.";
        this.render();
        return;
      }
      const collectionId = this.options.host.querySelector<HTMLSelectElement>("#scenario-create-collection")?.value;
      const collection = this.savedCollections().find((item) => item.id.toLowerCase() === collectionId?.toLowerCase());
      if (!collection) {
        this.message = "Choose a saved collection before creating a scenario.";
        this.render();
        return;
      }
      const candidate = createBlankScenarioRecord({
        id: nextId(), projectId: this.options.workflow.snapshot.project.id, collection, name: "", now: now(), uuid: nextId,
      });
      if (!candidate.ok) {
        this.message = candidate.error;
        this.render();
        return;
      }
      const limited = createScenarioWithinProjectLimits(candidate.value, this.scenarioDrafts);
      if (!limited.ok) {
        this.message = limited.error;
        this.render();
        return;
      }
      this.scenarioDrafts = [...this.scenarioDrafts, limited.value];
      this.message = "Created a blank scenario draft. No quantities, prices, costs, dates or sources were assumed.";
      this.render();
      return;
    }
    if (action === "save") {
      void this.saveScenarioDrafts();
      return;
    }
    if (action === "discard") {
      this.syncScenarioProject(true);
      this.message = "Unsaved scenario edits were discarded; saved scenario records are unchanged.";
      this.render();
      return;
    }
    const scenario = this.scenarioDrafts.find((item) => item.id.toLowerCase() === scenarioId.toLowerCase())!;
    if (action === "delete") {
      this.whenConfirmed(`Delete scenario “${scenario.name || "Untitled scenario"}” from this draft? Saved scenario data remains until you save this change.`, () => {
        this.scenarioDrafts = reduceScenarioDrafts(this.scenarioDrafts, { type: "delete", scenarioId });
        this.render();
        this.options.host.querySelector<HTMLButtonElement>("[data-scenario-action='create']")?.focus();
      });
      return;
    }
    if (action === "add-moq" || action === "add-capacity-delivery") {
      const rowCount = scenarioInputRowCount(scenario);
      const projectRows = this.scenarioDrafts.reduce((sum, item) => sum + scenarioInputRowCount(item), 0);
      const scenarioAvailable = SCENARIO_INPUT_ROW_LIMIT - rowCount;
      const projectAvailable = PROJECT_SCENARIO_INPUT_ROW_LIMIT - projectRows;
      if (scenarioAvailable < 1 || projectAvailable < 1) {
        const availableRows = Math.max(0, Math.min(scenarioAvailable, projectAvailable));
        this.message = `Adding this constraint needs 1 row; ${availableRows} rows are available. Reduce or split the collection/scenario first.`;
        this.render();
        return;
      }
      const scope: ScenarioDraftScope = { kind: "", styleId: "", skuId: "", colorwayId: "", variantId: "" };
      const provenance = { kind: "", sourceLabel: "", asOf: "", validThrough: "" };
      this.scenarioDrafts = action === "add-moq"
        ? reduceScenarioDrafts(this.scenarioDrafts, { type: "add-moq", scenarioId, row: {
          id: nextId(), scope, unit: "", minimumUnits: "", provenance,
        } })
        : reduceScenarioDrafts(this.scenarioDrafts, { type: "add-capacity-delivery", scenarioId, row: {
          id: nextId(), scope, unitsPerPeriod: "", periodUnit: "", minimumPeriods: "", maximumPeriods: "", provenance,
        } });
      this.render();
      return;
    }
    if (action === "delete-row") {
      const rowId = target.dataset.seRowId;
      const rowKind = target.dataset.seRowKind;
      if (rowId && (rowKind === "moqs" || rowKind === "capacityDelivery")) {
        this.scenarioDrafts = reduceScenarioDrafts(this.scenarioDrafts, { type: "delete-row", scenarioId, rowKind, rowId });
        this.render();
      }
      return;
    }
    if (action === "add-missing") {
      const collection = this.savedCollections().find((item) => item.id.toLowerCase() === scenario.collectionId.toLowerCase());
      if (!collection) {
        this.message = "Choose a saved collection to add rows for its new variants.";
        this.render();
        return;
      }
      const updated = addMissingScenarioVariantRows(scenario, collection, this.scenarioDrafts, nextId);
      if (!updated.ok) {
        this.message = updated.error;
        this.render();
        return;
      }
      const count = scenarioInputRowCount(updated.value) - scenarioInputRowCount(scenario);
      this.scenarioDrafts = this.scenarioDrafts.map((item) => item.id.toLowerCase() === scenarioId.toLowerCase() ? updated.value : item);
      this.message = count === 0 ? "Every saved collection variant already has a scenario row." : `Added ${count} blank rows for new collection variants.`;
      this.render();
      return;
    }
  }

  private async saveScenarioDrafts(): Promise<void> {
    await this.run(async () => {
      if (scenarioDraftsAreDirty(this.scenarioDraftBase, this.savedScenarios())) {
        throw new Error("Saved scenarios changed after this draft opened. Reload the project before saving these edits.");
      }
      const loaded = await this.options.workflow.saveScenarios(this.scenarioDrafts);
      this.syncScenarioProject(true);
      this.message = `Saved scenario drafts in ${loaded.project.name}. Raw inputs remain editable and local to this project.`;
    }, "Saving scenario drafts…");
  }

  private syncCollectionProject(force = false): void {
    const loaded = this.options.workflow.snapshot;
    const saved = this.savedCollections();
    const sameProject = this.collectionDraftProjectId === loaded.project.id;
    const draftChanged = collectionDraftsAreDirty(this.collectionDrafts, this.collectionDraftBase);
    if (!force && sameProject && draftChanged) return;
    if (!force && sameProject && !collectionDraftsAreDirty(saved, this.collectionDraftBase)) return;
    this.collectionDraftProjectId = loaded.project.id;
    this.collectionDraftBase = saved;
    this.collectionDrafts = saved;
  }

  private collectionDraftIsDirty(): boolean {
    return collectionDraftsAreDirty(this.collectionDrafts, this.collectionDraftBase);
  }

  private updateCollectionFieldDraft(
    target: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  ): boolean {
    const scope = target.dataset.ceScope as CollectionEditorScope | undefined;
    const collectionId = target.dataset.ceCollectionId;
    const fieldName = target.dataset.ceField;
    if (!scope || !collectionId || !fieldName) return false;
    const indexValue = target.dataset.ceIndex;
    this.collectionDrafts = updateCollectionDraftField(this.collectionDrafts, {
      scope,
      collectionId,
      field: fieldName,
      value: target.value,
      ...(target.dataset.ceSkuId ? { skuId: target.dataset.ceSkuId } : {}),
      ...(target.dataset.ceRecordId ? { recordId: target.dataset.ceRecordId } : {}),
      ...(indexValue !== undefined ? { index: Number(indexValue) } : {}),
    });
    return true;
  }

  private updateCollectionEditorControls(): void {
    for (const collection of this.collectionDrafts) {
      const validation = this.options.host.querySelector<HTMLElement>(`[data-ce-validation-for="${collection.id}"]`)!;
      const parsed = parseCollectionRecord(collection);
      validation.textContent = parsed.ok ? "" : parsed.error;
    }
    const dirty = this.collectionDraftIsDirty();
    const invalid = this.collectionDrafts.some((collection) => !parseCollectionRecord(collection).ok);
    const save = this.options.host.querySelector<HTMLButtonElement>("[data-collection-action='save']");
    if (save) save.disabled = this.busy || !dirty || invalid;
    const discard = this.options.host.querySelector<HTMLButtonElement>("[data-collection-action='discard']");
    if (discard) discard.disabled = this.busy || !dirty;
  }

  private handleCollectionEditorAction(target: HTMLElement): void {
    const action = target.dataset.collectionAction;
    const collectionId = target.dataset.ceCollectionId;
    const skuId = target.dataset.ceSkuId;
    const recordId = target.dataset.ceRecordId;
    const nextId = (): string => techPackRecordId(this.options.techPackIdFactory);
    // A structural render replaces every control, so `focus` names the one a keyboard user continues from.
    const update = (draftAction: Parameters<typeof reduceCollectionDrafts>[1], focus?: () => HTMLElement | undefined): void => {
      this.collectionDrafts = reduceCollectionDrafts(this.collectionDrafts, draftAction);
      this.render();
      focus?.()?.focus();
    };
    const firstField = (scope: CollectionEditorScope, matches: (control: HTMLElement) => boolean) => () =>
      [...this.options.host.querySelectorAll<HTMLElement>(`[data-ce-scope="${scope}"]`)].find(matches);
    const addButton = (name: string, owner?: string) => () =>
      [...this.options.host.querySelectorAll<HTMLElement>(`[data-collection-action="${name}"]`)].find((button) => button.dataset.ceCollectionId === owner);
    if (action === "add-collection") {
      const now = this.options.packageOptions?.now?.() ?? new Date().toISOString();
      const collection = emptyCollectionRecord(this.options.workflow.snapshot.project.id, nextId(), now);
      update({ type: "add-collection", collection }, firstField("collection", (control) => control.dataset.ceCollectionId === collection.id));
      return;
    }
    if (action === "delete-collection" && collectionId) {
      const collection = this.collectionDrafts.find((item) => item.id === collectionId)!;
      const variants = collection.skus.reduce((count, sku) => count + sku.variants.length, 0);
      const next = neighbor(this.collectionDrafts.map((item) => item.id), collectionId);
      this.whenConfirmed(
        `Delete collection “${collection.name || "Unnamed collection"}”? This removes ${collection.skus.length} SKU row(s), ${variants} nested variant(s), and ${collection.sharedMaterialGroups.length} shared-material group(s) from the draft. Linked source styles remain unchanged.`,
        () => update({ type: "delete-collection", collectionId }, next
          ? firstField("collection", (control) => control.dataset.ceCollectionId === next) : addButton("add-collection")),
      );
      return;
    }
    if (action === "add-sku" && collectionId) {
      const sku = emptyCollectionSku(nextId(), nextId());
      update({ type: "add-sku", collectionId, sku }, firstField("sku", (control) => control.dataset.ceSkuId === sku.id));
      return;
    }
    if (action === "delete-sku" && collectionId && skuId) {
      const collection = this.collectionDrafts.find((item) => item.id === collectionId)!;
      const sku = collection.skus.find((item) => item.id === skuId)!;
      const next = neighbor(collection.skus.map((item) => item.id), skuId);
      this.whenConfirmed(
        `Delete SKU “${sku.code || sku.name || sku.id.slice(0, 8)}”? This removes ${sku.variants.length} nested variant(s). Shared-material member references will remain in the draft and need deliberate repair before saving.`,
        () => update({ type: "delete-sku", collectionId, skuId }, next
          ? firstField("sku", (control) => control.dataset.ceSkuId === next) : addButton("add-sku", collectionId)),
      );
      return;
    }
    if (action === "add-colorway" && collectionId && skuId) {
      update({ type: "add-colorway", collectionId, skuId, colorway: emptyCollectionColorway(nextId()) });
      return;
    }
    if (action === "delete-colorway" && collectionId && skuId && recordId) {
      update({ type: "delete-colorway", collectionId, skuId, colorwayId: recordId });
      return;
    }
    if (action === "add-variant" && collectionId && skuId) {
      update({ type: "add-variant", collectionId, skuId, variant: emptyCollectionVariant(nextId()) });
      return;
    }
    if (action === "delete-variant" && collectionId && skuId && recordId) {
      update({ type: "delete-variant", collectionId, skuId, variantId: recordId });
      return;
    }
    if (action === "add-group" && collectionId) {
      update({ type: "add-group", collectionId, group: emptySharedMaterialGroup(nextId()) });
      return;
    }
    if (action === "delete-group" && collectionId && recordId) {
      update({ type: "delete-group", collectionId, groupId: recordId });
      return;
    }
    if (action === "add-member" && collectionId && recordId) {
      update({ type: "add-member", collectionId, groupId: recordId });
      return;
    }
    if (action === "delete-member" && collectionId && recordId && target.dataset.ceIndex !== undefined) {
      update({ type: "delete-member", collectionId, groupId: recordId, index: Number(target.dataset.ceIndex) });
      return;
    }
    if (action === "discard") {
      this.syncCollectionProject(true);
      this.message = "Unsaved collection edits were discarded; saved collection data is unchanged.";
      this.render();
      return;
    }
    if (action === "save") void this.saveCollectionDrafts();
  }

  private async saveCollectionDrafts(): Promise<void> {
    await this.run(async () => {
      if (collectionDraftsAreDirty(this.collectionDraftBase, this.savedCollections())) {
        throw new Error("Saved collections changed after this draft opened. Reload the project before saving these edits.");
      }
      const now = this.options.packageOptions?.now?.() ?? new Date().toISOString();
      const candidate = prepareCollectionRecordsForSave(this.collectionDrafts, this.savedCollections(), now);
      const loaded = await this.options.workflow.saveCollections(candidate);
      this.syncCollectionProject(true);
      this.message = `Saved collection changes in ${loaded.project.name}. Linked styles and their revisions were unchanged.`;
    }, "Saving collection changes…");
  }

  private brandProfileIsDirty(): boolean {
    return this.brandProfileFiles.length > 0
      || JSON.stringify(this.brandProfileDraft) !== JSON.stringify(this.savedBrandProfile() ?? emptyBrandProfile());
  }

  private async missingBrandProfileAssets(profile: BrandProfileRecord): Promise<string[]> {
    const ids = profile.artworkAssetIds;
    const exists = await Promise.all(ids.map(async (assetId) => {
      try {
        return Boolean(await this.options.artworkStore?.get(assetId));
      } catch {
        return false;
      }
    }));
    return ids.filter((_, index) => !exists[index]);
  }

  private refreshBrandProfileAssetStatus(): void {
    const ids = this.brandProfileDraft.artworkAssetIds;
    const key = JSON.stringify(ids);
    if (key === this.brandProfileAssetStatusKey) return;
    this.brandProfileAssetStatusKey = key;
    if (ids.length === 0) {
      this.brandProfileMissingIds = [];
      return;
    }
    this.brandProfileMissingIds = null;
    const projectId = this.brandProfileProjectId;
    void this.missingBrandProfileAssets(this.brandProfileDraft).then((missingIds) => {
      if (this.brandProfileProjectId !== projectId || this.brandProfileAssetStatusKey !== key) return;
      this.brandProfileMissingIds = missingIds;
      this.updateBrandProfileAssetRows(missingIds);
    });
  }

  private brandProfileAssignmentChoices(record: TechPackRecord | null): BrandProfileAssignmentChoice[] {
    if (!record) return [];
    const materialNames = new Map(record.materials.map((material) => [
      material.id,
      material.name.value?.trim() || material.id,
    ]));
    const bomNames = new Map(record.bomRows.map((row) => [
      row.id,
      row.componentRef.value?.trim() || row.placement.value?.trim() || row.id,
    ]));
    return record.colorways.flatMap((colorway) => colorway.assignments.map((assignment) => ({
      id: assignment.id,
      label: `${colorway.name.value?.trim() || colorway.id} · ${bomNames.get(assignment.bomRowId)!} · ${materialNames.get(assignment.materialId)!}`,
      fieldId: assignment.color.fieldId,
      color: assignment.color.value,
    })));
  }

  private brandProfileApplyBlockedReason(): string | null {
    if (this.brandProfileIsDirty()) return "Save or discard your brand profile edits before applying a color.";
    const assetKey = JSON.stringify(this.brandProfileDraft.artworkAssetIds);
    if (assetKey !== this.brandProfileAssetStatusKey || this.brandProfileMissingIds === null) {
      return "Wait for local artwork references to finish checking.";
    }
    if (this.brandProfileMissingIds.length > 0) return "Replace or remove the missing artwork before applying a color.";
    if (!this.savedBrandProfile()) return "Save a brand profile color first.";
    return null;
  }

  private brandProfileConflictMessage(): string {
    const blocked = this.brandProfileApplyBlockedReason();
    if (blocked) return blocked;
    const color = this.savedBrandProfile()?.colors.find((item) => item.id === this.selectedBrandProfileColorId);
    const assignment = this.brandProfileAssignmentChoices(this.currentTechPackRecord())
      .find((item) => item.id === this.selectedBrandProfileAssignmentId);
    if (!color || !assignment) return "Choose a saved color and a colorway row to compare.";
    if (assignment.color?.trim().toLowerCase() === color.hex.toLowerCase()) {
      return `${color.name} already matches this colorway row.`;
    }
    return `${color.name} (${color.hex}) differs from this colorway row (${assignment.color ?? "empty"}). Apply changes only this row; save afterwards to keep it.`;
  }

  private updateBrandProfileControls(): void {
    const profile = this.brandProfileDraft;
    const parsed = parseBrandProfileRecord(profile);
    const hexErrorIndex = parsed.ok ? null : brandProfileColorHexErrorIndex(parsed.error);
    const dirty = this.brandProfileIsDirty();
    const key = JSON.stringify(profile.artworkAssetIds);
    const statusReady = key === this.brandProfileAssetStatusKey && this.brandProfileMissingIds !== null;
    const assetsValid = statusReady && this.brandProfileMissingIds!.length === 0;
    const validation = this.options.host.querySelector<HTMLElement>("[data-brand-profile-validation]");
    if (validation) validation.textContent = parsed.ok || hexErrorIndex !== null ? "" : parsed.error;
    for (const row of this.options.host.querySelectorAll<HTMLElement>("[data-brand-profile-color-row]")) {
      const colorIndex = profile.colors.findIndex((color) => color.id === row.dataset.brandProfileColorRow);
      const inlineError = colorIndex === hexErrorIndex;
      const error = row.querySelector<HTMLElement>("[data-brand-profile-color-error]");
      const hex = row.querySelector<HTMLInputElement>("[data-brand-profile-color-field='hex']");
      if (error) {
        error.textContent = inlineError ? BRAND_PROFILE_HEX_ERROR_MESSAGE : "";
        error.hidden = !inlineError;
      }
      if (hex) {
        if (inlineError && error) {
          hex.setAttribute("aria-describedby", error.id);
          hex.setAttribute("aria-invalid", "true");
        } else {
          hex.removeAttribute("aria-describedby");
          hex.removeAttribute("aria-invalid");
        }
      }
    }
    const save = this.options.host.querySelector<HTMLButtonElement>("[data-brand-profile-action='save-profile']");
    if (save) save.disabled = this.busy || !dirty || !parsed.ok || !assetsValid;
    const discard = this.options.host.querySelector<HTMLButtonElement>("[data-brand-profile-action='discard-profile']");
    if (discard) discard.disabled = this.busy || !dirty;
    const color = this.savedBrandProfile()?.colors.find((item) => item.id === this.selectedBrandProfileColorId);
    const assignment = this.brandProfileAssignmentChoices(this.currentTechPackRecord())
      .find((item) => item.id === this.selectedBrandProfileAssignmentId);
    const matches = color && assignment?.color?.trim().toLowerCase() === color.hex.toLowerCase();
    const apply = this.options.host.querySelector<HTMLButtonElement>("[data-brand-profile-action='apply-color']");
    if (apply) apply.disabled = this.busy || Boolean(this.brandProfileApplyBlockedReason()) || !color || !assignment || Boolean(matches);
    const conflict = this.options.host.querySelector<HTMLElement>("[data-brand-profile-conflict]");
    if (conflict) conflict.textContent = this.brandProfileConflictMessage();
  }

  private updateBrandProfileAssetRows(missing: readonly string[]): void {
    const status = this.options.host.querySelector<HTMLElement>("[data-brand-profile-assets-status]");
    if (status) status.textContent = brandProfileArtworkStatus(missing);
    for (const row of this.options.host.querySelectorAll<HTMLElement>("[data-brand-profile-asset-row]")) {
      const assetId = row.dataset.brandProfileAssetRow!;
      const unresolved = missing.includes(assetId);
      const state = row.querySelector<HTMLElement>("[data-brand-profile-asset-state]");
      if (state) state.textContent = brandProfileArtworkState(missing, assetId);
      const remove = row.querySelector<HTMLButtonElement>("[data-brand-profile-action='remove-artwork']");
      if (remove) remove.textContent = unresolved ? "Remove missing reference" : "Remove reference";
    }
    this.updateBrandProfileControls();
  }

  private renderBrandProfile(techPack: TechPackRecord | null): string {
    this.syncBrandProfileProject();
    this.refreshBrandProfileAssetStatus();
    const savedColors = this.savedBrandProfile()?.colors ?? [];
    if (!savedColors.some((color) => color.id === this.selectedBrandProfileColorId)) this.selectedBrandProfileColorId = "";
    const assignments = this.brandProfileAssignmentChoices(techPack);
    if (!assignments.some((assignment) => assignment.id === this.selectedBrandProfileAssignmentId)) this.selectedBrandProfileAssignmentId = "";
    const validation = parseBrandProfileRecord(this.brandProfileDraft);
    return renderBrandProfileEditor({
      profile: this.brandProfileDraft,
      savedColors,
      assignments,
      missingArtworkIds: this.brandProfileMissingIds,
      stagedArtworkNames: this.brandProfileFiles.map((file) => file.name),
      selectedColorId: this.selectedBrandProfileColorId,
      selectedAssignmentId: this.selectedBrandProfileAssignmentId,
      validationError: validation.ok ? null : validation.error,
      applyBlockedReason: this.brandProfileApplyBlockedReason(),
      artworkAvailable: Boolean(this.options.artworkStore && this.options.inspectAsset),
      disabled: this.busy,
      dirty: this.brandProfileIsDirty(),
    });
  }

  private updateBrandProfileFieldDraft(target: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): boolean {
    const colorId = target.dataset.brandProfileColorId;
    const colorField = target.dataset.brandProfileColorField;
    if (colorId && (colorField === "name" || colorField === "hex")) {
      this.brandProfileDraft = {
        ...this.brandProfileDraft,
        colors: this.brandProfileDraft.colors.map((color) => color.id === colorId
          ? { ...color, [colorField]: target.value }
          : color),
      };
      return true;
    }
    const ruleId = target.dataset.brandProfileRuleId;
    const ruleField = target.dataset.brandProfileRuleField;
    if (ruleId && (ruleField === "scope" || ruleField === "kind" || ruleField === "description")) {
      this.brandProfileDraft = {
        ...this.brandProfileDraft,
        rules: this.brandProfileDraft.rules.map((rule) => rule.id === ruleId
          ? { ...rule, [ruleField]: target.value }
          : rule),
      };
      return true;
    }
    return false;
  }

  private async handleBrandProfileAction(target: HTMLElement): Promise<void> {
    const action = target.dataset.brandProfileAction;
    if (action === "add-color") {
      const color: BrandProfileColor = { id: techPackRecordId(this.options.techPackIdFactory), name: "New color", hex: "#000000" };
      this.brandProfileDraft = { ...this.brandProfileDraft, colors: [...this.brandProfileDraft.colors, color] };
    } else if (action === "remove-color") {
      const colorId = target.dataset.colorId;
      this.brandProfileDraft = { ...this.brandProfileDraft, colors: this.brandProfileDraft.colors.filter((color) => color.id !== colorId) };
    } else if (action === "add-rule") {
      const rule: BrandProfileRule = {
        id: techPackRecordId(this.options.techPackIdFactory),
        scope: "design",
        kind: "preference",
        description: "Add user-authored guidance",
      };
      this.brandProfileDraft = { ...this.brandProfileDraft, rules: [...this.brandProfileDraft.rules, rule] };
    } else if (action === "remove-rule") {
      const ruleId = target.dataset.ruleId;
      this.brandProfileDraft = { ...this.brandProfileDraft, rules: this.brandProfileDraft.rules.filter((rule) => rule.id !== ruleId) };
    } else if (action === "remove-artwork") {
      const assetId = target.dataset.assetId;
      this.brandProfileDraft = { ...this.brandProfileDraft, artworkAssetIds: this.brandProfileDraft.artworkAssetIds.filter((id) => id !== assetId) };
    } else if (action === "discard-files") {
      this.brandProfileFiles = [];
    } else if (action === "discard-profile") {
      this.brandProfileDraft = this.savedBrandProfile() ?? emptyBrandProfile();
      this.brandProfileFiles = [];
      this.selectedBrandProfileColorId = "";
      this.selectedBrandProfileAssignmentId = "";
    } else if (action === "save-profile") {
      await this.saveBrandProfile();
      return;
    } else if (action === "apply-color") {
      await this.applyBrandProfileColor();
      return;
    } else {
      return;
    }
    this.message = action === "discard-files"
      ? "Staged artwork files were discarded; nothing was written to local storage."
      : action === "discard-profile"
        ? "Unsaved Brand Profile edits and staged artwork files were discarded; nothing was written to local storage."
        : this.message;
    this.render();
  }

  private async saveBrandProfile(): Promise<void> {
    const parsed = parseBrandProfileRecord(this.brandProfileDraft);
    if (!parsed.ok) {
      const hexErrorIndex = brandProfileColorHexErrorIndex(parsed.error);
      this.message = hexErrorIndex !== null ? BRAND_PROFILE_HEX_ERROR_MESSAGE : parsed.error;
      this.render();
      return;
    }
    const assetKey = JSON.stringify(parsed.value.artworkAssetIds);
    if (assetKey !== this.brandProfileAssetStatusKey || this.brandProfileMissingIds === null) {
      this.message = "Wait for local artwork references to finish checking before saving.";
      return;
    }
    if (this.brandProfileMissingIds.length > 0) {
      this.message = "Remove or restore every missing local artwork reference before saving the Brand Profile.";
      this.render();
      return;
    }
    return this.run(async () => {
      const storedIds: string[] = [];
      try {
        const snapshot = this.options.workflow.snapshot;
        const projectedAssetCount = projectPackageReferencedAssetCount(
          snapshot.project,
          snapshot.styles,
          snapshot.styleRevisions,
          parsed.value,
        ) + this.brandProfileFiles.length;
        if (projectedAssetCount > PROJECT_PACKAGE_MAX_ASSETS) {
          throw new ProjectPackageError(
            "limit-exceeded",
            `Brand Profile cannot be saved because project backup supports at most ${PROJECT_PACKAGE_MAX_ASSETS} referenced artwork files. Remove another artwork reference before adding more.`,
          );
        }
        for (const file of this.brandProfileFiles) {
          if (!this.options.artworkStore || !this.options.inspectAsset) {
            throw new Error("Local artwork storage is unavailable; no Brand Profile files were saved.");
          }
          const inspected = await this.options.inspectAsset(file);
          storedIds.push(await storeArtworkFile(inspected, this.options.artworkStore));
        }
        const candidate = parseBrandProfileRecord({
          ...parsed.value,
          artworkAssetIds: [...parsed.value.artworkAssetIds, ...storedIds],
        });
        if (!candidate.ok) throw new Error(candidate.error);
        await this.options.workflow.saveBrandProfile(candidate.value);
        this.brandProfileDraft = candidate.value;
        this.brandProfileFiles = [];
        this.message = "Brand Profile saved to this local project.";
      } catch (error) {
        this.brandProfileAssetStatusKey = "";
        this.brandProfileMissingIds = null;
        const cleanup = this.options.artworkStore
          ? await Promise.allSettled(storedIds.map((assetId) => this.options.artworkStore!.remove(assetId)))
          : [];
        const cleanupFailed = cleanup.some((result) => result.status === "rejected");
        if (cleanupFailed) {
          throw new Error(`${errorMessage(error)} A newly stored artwork file could not be removed during cleanup.`);
        }
        throw error;
      }
    }, "Saving the Brand Profile…");
  }

  private async applyBrandProfileColor(): Promise<void> {
    const blocked = this.brandProfileApplyBlockedReason();
    if (blocked) {
      this.message = blocked;
      this.render();
      return;
    }
    const profile = this.savedBrandProfile();
    const color = profile?.colors.find((item) => item.id === this.selectedBrandProfileColorId);
    const before = this.currentTechPackRecord();
    const assignment = this.brandProfileAssignmentChoices(before).find((item) => item.id === this.selectedBrandProfileAssignmentId);
    if (!profile || !color || !before || !assignment) {
      this.message = "Choose a saved color and a colorway row first.";
      this.render();
      return;
    }
    if (assignment.color?.trim().toLowerCase() === color.hex.toLowerCase()) {
      this.message = `${color.name} already matches. Nothing changed.`;
      this.render();
      return;
    }
    return this.run(async () => {
      const missingIds = await this.missingBrandProfileAssets(profile);
      this.brandProfileAssetStatusKey = JSON.stringify(profile.artworkAssetIds);
      this.brandProfileMissingIds = missingIds;
      if (missingIds.length > 0) throw new Error("Replace or remove the missing artwork before applying a color.");
      const latest = this.currentTechPackRecord();
      if (!latest) throw new Error("The technical specification changed before the color could be applied. Try again.");
      const latestAssignment = latest.colorways.flatMap((colorway) => colorway.assignments)
        .find((item) => item.id === assignment.id);
      if (!latestAssignment) throw new Error("That colorway row no longer exists. Choose another.");
      if (latestAssignment.color.value?.trim().toLowerCase() === color.hex.toLowerCase()) {
        this.message = `${color.name} already matches. Nothing changed.`;
        return;
      }
      const updated = updateTechPackColorwayAssignment(latest, latestAssignment, (item) => ({
        ...item,
        color: appliedBrandProfileColor(item.color, color, new Date().toISOString()),
      }));
      // The applied colour records its own actor and time; they are no longer automatic.
      this.automaticAttribution.delete(latestAssignment.color.fieldId);
      const validationError = this.pendingTechPackJsonError(updated);
      if (validationError) throw new Error(validationError);
      this.techPackDraft = updated;
      this.techPackInputError = "";
      this.message = `Applied ${color.name}. Save the technical specification to keep it.`;
    }, "Applying the color…");
  }

  private updateTechPackStatus(message: string): void {
    this.message = message;
    const status = this.options.host.querySelector<HTMLElement>("#project-manager-status");
    if (status) status.textContent = message;
    this.options.host.querySelectorAll<HTMLButtonElement>("[data-project-action='save-tech-pack']").forEach((save) => {
      save.disabled = this.busy || this.techPackDraft === null || this.techPackInputError.length > 0;
    });
    const discard = this.options.host.querySelector<HTMLButtonElement>("[data-project-action='discard-tech-pack']");
    if (discard) discard.disabled = this.busy || this.techPackDraft === null;
    const freeze = this.options.host.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']");
    const hasUnsavedDesign = this.options.hasUnsavedChanges();
    const outputsReady = this.options.canFreezeOutputs?.() === true;
    const freezeBlocker = this.options.getFreezeBlocker?.() ?? null;
    const canFreeze = !this.busy && !this.options.hasPendingDesignSave?.() && !hasUnsavedDesign && this.techPackDraft === null && outputsReady && freezeBlocker === null;
    if (freeze) freeze.disabled = !canFreeze;
    const guidance = this.options.hasPendingDesignSave?.() ? "Wait for Save to finish." : this.busy ? "" : hasUnsavedDesign
      ? "Save your style first."
      : this.techPackDraft !== null
        ? "Save or discard your specification edits first."
        : freezeBlocker ?? (outputsReady ? "" : "Fix the problems on Check, then save your style.");
    const freezeGuidance = this.options.host.querySelector<HTMLElement>("#project-freeze-guidance");
    if (freezeGuidance) freezeGuidance.textContent = guidance;
    this.syncTechPackShareControls();
    this.updateBrandProfileControls();
  }

  /** Clears only the local add-measurement feedback edited by this control. */
  private clearT02DefinitionFieldError(target: HTMLInputElement | HTMLSelectElement): void {
    const field = target.dataset.t02NewPomId !== undefined ? "pom-id"
      : target.dataset.t02NewPomLabel !== undefined ? "pom-label"
        : target.dataset.t02NewPomUnit !== undefined ? "pom-unit" : null;
    if (field === null) return;
    const error = this.options.host.querySelector<HTMLElement>(`#project-t02-${field}-error`);
    if (!error || error.hidden) return;
    error.hidden = true;
    error.textContent = "";
    target.removeAttribute("aria-invalid");
    if (field === "pom-id") target.setAttribute("aria-describedby", "project-t02-pom-id-help");
    else target.removeAttribute("aria-describedby");
    const form = target.closest<HTMLElement>(".t02-add-definition");
    if (form && form.querySelectorAll<HTMLElement>(".t02-add-error:not([hidden])").length === 0
      && this.techPackInputError.startsWith("Measurement definition needs attention:")) {
      this.techPackInputError = "";
      this.updateTechPackStatus("Unsaved changes. Save the technical specification to keep them.");
    }
  }

  private updateTechPackFromControl(target: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): void {
    const record = this.currentTechPackRecord();
    if (!record) {
      this.techPackInputError = "This edit belongs to another style. Reload the project before continuing.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    const fieldId = target.dataset.t01FieldId;
    const property = target.dataset.t01FieldProperty ?? (fieldId ? "value" : undefined);
    let updated: TechPackRecord | null = null;
    if (fieldId && property) {
      const value = techPackControlValue(target, property);
      if (typeof value === "number" && Number.isNaN(value)) {
        this.techPackInputError = "Enter a number, or mark the quantity as unknown.";
        this.updateTechPackStatus(this.techPackInputError);
        return;
      }
      updated = updateTechPackField(record, fieldId, property, value);
      if (!updated) {
        this.techPackInputError = "That field is no longer here. Reload before continuing.";
        this.updateTechPackStatus(this.techPackInputError);
        return;
      }
      if (property === "value" && isMakerCoverField(fieldId)) updated = this.recordMakerCoverValue(updated, fieldId);
      if (property === "provenance") updated = this.attributeUserOrigin(updated, fieldId);
      else if (property === "capturedBy" || property === "capturedAt" || property === "method") delete this.automaticAttribution.get(fieldId)?.[property];
    } else if (target.dataset.t01MaterialField === "category" && target.dataset.t01MaterialId) {
      if (target.value !== "fabric" && target.value !== "trim") {
        this.techPackInputError = "Choose Fabric or Trim for this material.";
        this.updateTechPackStatus(this.techPackInputError);
        return;
      }
      const materialId = target.dataset.t01MaterialId;
      updated = {
        ...record,
        materials: record.materials.map((material) => material.id === materialId
          ? { ...material, category: target.value as TechPackMaterial["category"] }
          : material),
      };
    } else if (target.dataset.t01BomField === "materialId" && target.dataset.t01BomRowId) {
      const rowId = target.dataset.t01BomRowId;
      updated = {
        ...record,
        bomRows: record.bomRows.map((row) => row.id === rowId ? { ...row, materialId: target.value } : row),
      };
    } else if (target.dataset.t01AssignmentField && target.dataset.t01AssignmentId) {
      const assignmentId = target.dataset.t01AssignmentId;
      const propertyName = target.dataset.t01AssignmentField;
      if (propertyName !== "bomRowId" && propertyName !== "materialId") {
        this.techPackInputError = "That colorway field cannot be edited. Reload before continuing.";
        this.updateTechPackStatus(this.techPackInputError);
        return;
      }
      const assignment = record.colorways.flatMap((colorway) => colorway.assignments)
        .find((candidate) => candidate.id === assignmentId);
      updated = assignment
        ? updateTechPackColorwayAssignment(record, assignment, (candidate) => ({
          ...candidate,
          [propertyName]: target.value,
        }))
        : null;
    }
    if (!updated) {
      this.techPackInputError = "That field cannot be edited. Reload before continuing.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    this.techPackDraft = updated;
    this.techPackInputError = this.pendingTechPackJsonError(updated);
    if (target.dataset.t01MaterialField === "category" && target.dataset.t01MaterialId) {
      this.syncTechPackLinkLabel(updated, "material", target.dataset.t01MaterialId);
    } else if (fieldId && property === "value") {
      const material = updated.materials.find((item) => item.name.fieldId === fieldId);
      if (material) this.syncTechPackLinkLabel(updated, "material", material.id);
      const row = updated.bomRows.find((item) => item.componentRef.fieldId === fieldId);
      if (row) this.syncTechPackLinkLabel(updated, "bomRow", row.id);
    }
    if (fieldId && target.dataset.t01Input === "true" && this.techPackFieldRow(this.options.host, fieldId)) {
      const before = this.techPackFieldNoteText(fieldId);
      // A new origin changes which entries and requirements belong beside the value; any other
      // edit changes only what the field's notes say, so only those are brought up to date.
      if (property === "provenance") this.refreshTechPackFieldRow(updated, fieldId, target);
      else this.syncTechPackFieldNotes(updated, fieldId);
      this.announceTechPackFieldNote(fieldId, before);
      if (fieldId === "cover.baseSizeId" && this.options.host.querySelector(".t02-validation")) this.syncT02Validation();
      this.placeRowSave(fieldId);
    }
    this.updateTechPackStatus("Unsaved changes. Save the technical specification to keep them.");
  }

  private syncTechPackLinkLabel(record: TechPackRecord, kind: "material" | "bomRow", id: string): void {
    // Every id passed in comes from this record, so its label exists.
    const label = techPackLinkLabels(record, kind).get(id)!;
    const editor = this.options.host.querySelector(".t01-editor");
    const selectors = kind === "material"
      ? 'select[data-t01-new-bom-material], select[data-t01-bom-field="materialId"], ' +
        'select[data-t01-new-assignment-material], select[data-t01-assignment-field="materialId"]'
      : 'select[data-t01-new-assignment-row], select[data-t01-assignment-field="bomRowId"]';
    editor?.querySelectorAll<HTMLSelectElement>(selectors).forEach((select) => {
      const option = Array.from(select.options).find((candidate) => candidate.value === id);
      const text = option?.firstChild;
      if (text && text.nodeValue !== label) text.nodeValue = label;
    });
  }

  /** While a field has unsaved edits, the same Save follows that row, so it is never off screen above it. */
  private placeRowSave(fieldId: string): void {
    const row = this.techPackFieldRow(this.options.host, fieldId);
    let save = this.options.host.querySelector<HTMLButtonElement>("[data-t01-row-save]");
    if (!save) {
      save = document.createElement("button");
      save.type = "button";
      save.dataset.projectAction = "save-tech-pack";
      save.dataset.t01RowSave = "true";
      save.className = "t01-row-save";
      save.textContent = "Save specification";
    }
    if (row.nextElementSibling !== save) row.after(save);
    save.disabled = this.busy || this.techPackDraft === null || this.techPackInputError.length > 0;
  }

  /** What a field's notes say now: the requirement line, the value status and the note. */
  private techPackFieldNoteText(fieldId: string): string {
    const row = this.techPackFieldRow(this.options.host, fieldId);
    return [...row.querySelectorAll(":scope > .t01-needs, :scope > [data-t01-cover-value-status], :scope > .t01-unknown")]
      .map((note) => note.textContent!.trim()).join(" ");
  }

  /**
   * Brings one field's notes, its recorded line and its state attributes up to date after an edit.
   * A node is touched only when what it says changes, so typing does not redraw it, and no input,
   * focus or caret is replaced.
   */
  private syncTechPackFieldNotes(record: TechPackRecord, fieldId: string): void {
    const live = this.techPackFieldRow(this.options.host, fieldId);
    const template = document.createElement("template");
    template.innerHTML = renderTechPackEditor({ record, recipeLabel: garmentNameFor(record.recipeId) });
    // The same editor draws both rows, so the one that exists on screen exists in the fresh copy.
    const fresh = this.techPackFieldRow(template.content, fieldId);
    for (const name of ["data-t01-provenance", "data-t01-evidence-status", "data-t01-validation-status"]) {
      const value = fresh.getAttribute(name);
      if (value !== null && live.getAttribute(name) !== value) live.setAttribute(name, value);
    }
    const sync = (selector: string, place: (node: Element) => void): void => {
      const was = live.querySelector(selector);
      const now = fresh.querySelector(selector);
      if (was && now) {
        if (was.outerHTML === now.outerHTML) return;
        for (const attribute of [...was.attributes]) if (!now.hasAttribute(attribute.name)) was.removeAttribute(attribute.name);
        for (const attribute of [...now.attributes]) if (was.getAttribute(attribute.name) !== attribute.value) was.setAttribute(attribute.name, attribute.value);
        if (was.innerHTML !== now.innerHTML) was.innerHTML = now.innerHTML;
      } else if (was) {
        was.remove();
      } else if (now) {
        place(now);
      }
    };
    sync(":scope > .t01-needs", (node) => live.querySelector(":scope > .t01-entry")!.after(node));
    sync(":scope > [data-t01-cover-value-status]", (node) => {
      const note = live.querySelector(":scope > .t01-unknown");
      if (note) note.before(node);
      else live.append(node);
    });
    sync(":scope > .t01-unknown", (node) => live.append(node));
    sync(".t01-controls-fields > .t01-meta:first-child", () => undefined);
    if (isMakerCoverField(fieldId)) {
      for (const property of ["provenance", "validationStatus", "capturedBy", "capturedAt", "method", "unresolvedReason", "nextAction"]) {
        const selector = `[data-t01-field-property="${property}"]`;
        const control = live.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
        if (control !== document.activeElement) control.value = fresh.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!.value;
      }
    }
  }

  /** Says a field's new note once, through one quiet live region, only when it changed. */
  private announceTechPackFieldNote(fieldId: string, before: string): void {
    const after = this.techPackFieldNoteText(fieldId);
    const announcer = this.options.host.querySelector<HTMLElement>("#t01-note-announcer");
    if (after === before || !announcer) return;
    const label = this.techPackFieldRow(this.options.host, fieldId).querySelector(".t01-entry .t01-label")!.textContent!.trim();
    announcer.textContent = after ? `${label}: ${after}` : `${label}: nothing more is needed here.`;
  }

  private recordMakerCoverValue(record: TechPackRecord, fieldId: string): TechPackRecord {
    const field = techPackFields(record).find((candidate) => candidate.fieldId === fieldId)!;
    if (field.provenance === "UNRESOLVED" && typeof field.value === "string" && field.value.trim() !== "") {
      const entered = updateTechPackField(record, fieldId, "provenance", "USER_SELECTED")!;
      return this.attributeUserOrigin(updateTechPackField(entered, fieldId, "validationStatus", "VALID")!, fieldId);
    }
    if (field.provenance === "USER_SELECTED" && field.value === null && field.evidenceStatus === "UNCONFIRMED") {
      let cleared = updateTechPackField(record, fieldId, "provenance", "UNRESOLVED")!;
      cleared = updateTechPackField(cleared, fieldId, "validationStatus", "INVALID")!;
      cleared = updateTechPackField(cleared, fieldId, "unresolvedReason", field.unresolvedReason ?? EMPTY_COVER_REASON)!;
      cleared = updateTechPackField(cleared, fieldId, "nextAction", field.nextAction ?? EMPTY_COVER_ACTION)!;
      return this.attributeUserOrigin(cleared, fieldId);
    }
    return field.provenance === "USER_SELECTED" ? this.attributeUserOrigin(record, fieldId) : record;
  }

  /** Records the local editor attribution and withdraws automatic values when the source changes. */
  private attributeUserOrigin(record: TechPackRecord, fieldId: string): TechPackRecord {
    const field = techPackFields(record).find((candidate) => candidate.fieldId === fieldId)!;
    const userOrigin = isUserOrigin(field.provenance);
    const filled = this.automaticAttribution.get(fieldId) ?? {};
    let next = record;
    for (const [property, automatic] of [["capturedBy", "Local user"], ["capturedAt", new Date().toISOString()]] as const) {
      if (userOrigin && field[property] === null) {
        next = updateTechPackField(next, fieldId, property, automatic)!;
        filled[property] = automatic;
      } else if (!userOrigin && filled[property] !== undefined) {
        next = updateTechPackField(next, fieldId, property, null)!;
        delete filled[property];
      }
    }
    const authoredInCover = field.provenance === "USER_SELECTED" && isMakerCoverField(fieldId) && field.value !== null;
    if (authoredInCover && field.method === null) {
      // This is the action that actually supplied the value. It carries no supplier or sample evidence.
      const method = "Entered in Cover and materials";
      next = updateTechPackField(next, fieldId, "method", method)!;
      filled.method = method;
    } else if (!authoredInCover && filled.method !== undefined) {
      next = updateTechPackField(next, fieldId, "method", null)!;
      delete filled.method;
    }
    this.automaticAttribution.set(fieldId, filled);
    return next;
  }

  /** Retire placeholder warnings for complete entries. The strict save parser still checks values and sources. */
  private finalizeSpecEntries(draft: TechPackRecord): TechPackRecord {
    let completed = draft;
    for (const field of techPackFields(draft)) {
      if (field.value === null || field.provenance === "UNRESOLVED" || field.evidenceStatus === "CONFLICT") continue;
      const seededSpec = field.unresolvedReason === EMPTY_SPEC_REASON && field.nextAction === EMPTY_SPEC_ACTION;
      const seededCover = isMakerCoverField(field.fieldId) && field.validationStatus === "VALID"
        && field.unresolvedReason === EMPTY_COVER_REASON && field.nextAction === EMPTY_COVER_ACTION;
      if (!seededSpec && !seededCover) continue;
      completed = updateTechPackField(completed, field.fieldId, "validationStatus", "VALID")!;
      completed = updateTechPackField(completed, field.fieldId, "unresolvedReason", null)!;
      completed = updateTechPackField(completed, field.fieldId, "nextAction", null)!;
    }
    return completed;
  }

  private techPackFieldRow(root: ParentNode, fieldId: string): HTMLElement {
    return [...root.querySelectorAll<HTMLElement>("[data-t01-field]")].find((row) => row.dataset.t01Field === fieldId)!;
  }

  /** Re-renders one field in place, keeping its open details and keyboard focus. */
  private refreshTechPackFieldRow(record: TechPackRecord, fieldId: string, control: HTMLElement): void {
    const live = this.techPackFieldRow(this.options.host, fieldId);
    const template = document.createElement("template");
    template.innerHTML = renderTechPackEditor({ record, recipeLabel: garmentNameFor(record.recipeId) });
    const fresh = this.techPackFieldRow(template.content, fieldId);
    const focused = document.activeElement === control;
    fresh.querySelector("details")!.open = live.querySelector("details")!.open;
    live.replaceWith(fresh);
    if (focused) fresh.querySelector<HTMLElement>("[data-t01-field-property='provenance']")!.focus();
  }

  /** After a refused save the details stay open and the field at fault takes focus. */
  private showRefusedField(problem: TechPackRecordProblem): void {
    const field = problem.field;
    if (!field) return;
    const row = this.techPackFieldRow(this.options.host, field.fieldId);
    const property = refusedProperty(field, problem.error);
    const control = row.querySelector<HTMLElement>(`[data-t01-field-property="${property}"]`)!;
    openEnclosingDetails(control);
    control.setAttribute("aria-invalid", "true");
    control.setAttribute("aria-describedby", "project-manager-status");
    control.scrollIntoView?.({ block: "center" });
    control.focus({ preventScroll: true });
  }

  /** Opens Projects at one section and focuses a control there, or the words
   * that explain why a disabled control cannot be used yet. */
  reveal(task: ProjectTask, selector: string): void {
    const host = this.options.host;
    // Opening the Projects area marks the section open; its editors render only
    // on the later toggle event, which would take the focus away again.
    if (!this.projectManagerOpen) {
      host.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;
      this.render();
    }
    this.selectTask(task, undefined);
    let control = host.querySelector<HTMLElement>(selector);
    if (control instanceof HTMLButtonElement && control.disabled) {
      control = host.querySelector<HTMLElement>(`#${control.getAttribute("aria-describedby")}`);
      control?.setAttribute("tabindex", "-1");
    }
    if (!control) return;
    openEnclosingDetails(control);
    control.scrollIntoView?.({ block: "center" });
    control.focus({ preventScroll: true });
  }

  /** Names the Cover and materials record and field behind a rejected record, or null when none is at fault. */
  private describeTechPackProblem(record: TechPackRecord): string | null {
    const problem = locateTechPackRecordProblem(record);
    if (!problem) return null;
    const { where, field, error } = problem;
    const label = field
      ? `, ${this.techPackFieldRow(this.options.host, field.fieldId).querySelector(".t01-entry .t01-label")!.textContent}`
      : "";
    const missing = field ? missingSourceDetails(field) : "";
    const detail = error === "Field capture time must be a canonical UTC timestamp."
      ? "Captured at needs a date and time written like 2026-11-24T16:30:00.000Z, under Source, evidence and validation details."
      : `${error}${missing ? ` Missing: ${missing}.` : ""}`;
    return `Cover and materials needs attention: ${where}${label}. ${detail}`;
  }

  private discardTechPackDraft(): void {
    this.techPackDraft = null;
    this.automaticAttribution.clear();
    this.techPackDefinitionsJsonDraft = null;
    this.techPackOperationsJsonDraft = null;
    this.professionalOrigins.clear();
    this.techPackInputError = "";
  }

  private t02Data(record: TechPackRecord): TechPackPomRecordSet | null {
    if (record.pomData) return record.pomData;
    if (!TECH_PACK_POM_RECIPE_IDS.includes(record.recipeId as TechPackPomRecipeId)) return null;
    return emptyTechPackPomRecordSet(record.recipeId as TechPackPomRecipeId);
  }

  private t02DataWithPendingDefinitionDraft(record: TechPackRecord): { data: TechPackPomRecordSet | null; error: string | null } {
    const data = this.t02Data(record);
    if (!data || this.techPackDefinitionsJsonDraft === null) return { data, error: null };
    try {
      const parsedJson: unknown = JSON.parse(this.techPackDefinitionsJsonDraft);
      const parsed = parseTechPackPomRecordSet({ ...data, definitions: parsedJson }, record.recipeId);
      return parsed.ok ? { data: parsed.value, error: null } : { data: null, error: parsed.error };
    } catch {
      return { data: null, error: "This measurement JSON is not in the expected shape. Check it against the example shown." };
    }
  }

  private applyT02Draft(record: TechPackRecord, data: TechPackPomRecordSet): void {
    const candidate: TechPackRecord = record.schemaVersion === TECH_PACK_T03_RECORD_VERSION
      ? { ...record, pomData: data }
      : { ...record, schemaVersion: TECH_PACK_T02_RECORD_VERSION, pomData: data };
    const parsed = parseTechPackRecord(candidate);
    this.techPackDraft = parsed.ok ? parsed.value : candidate;
    const located = parsed.ok ? null : this.describeTechPackProblem(candidate);
    this.techPackInputError = parsed.ok ? this.pendingTechPackJsonError(parsed.value) : plainRecordText(located ?? parsed.error);
    this.updateTechPackStatus(parsed.ok
      ? "Unsaved changes. Save the technical specification to keep them."
      : located ?? `Measurement edit needs attention: ${plainRecordText(parsed.error)}`);
  }

  private t03Data(record: TechPackRecord): TechPackOperationRecordSet | null {
    if (record.operationData) return record.operationData;
    if (!TECH_PACK_OPERATION_RECIPE_IDS.includes(record.recipeId as TechPackOperationRecipeId)) return null;
    return emptyTechPackOperationRecordSetV2(record.recipeId as TechPackOperationRecipeId);
  }

  private t03DataWithPendingDraft(record: TechPackRecord): { data: TechPackOperationRecordSet | null; error: string | null } {
    const data = this.t03Data(record);
    if (!data || this.techPackOperationsJsonDraft === null) return { data, error: null };
    try {
      const parsedJson: unknown = JSON.parse(this.techPackOperationsJsonDraft);
      const parsed = parseTechPackOperationRecordSet(parsedJson, record.recipeId as TechPackOperationRecipeId);
      return parsed.ok ? { data: parsed.value, error: null } : { data: null, error: constructionErrorMessage(parsed.error) };
    } catch {
      return { data: null, error: "This construction JSON is not in the expected shape. Check it against the example shown." };
    }
  }

  private pendingTechPackJsonError(record: TechPackRecord): string {
    const t02 = this.t02DataWithPendingDefinitionDraft(record);
    if (t02.error) return `Measurement definition needs attention: ${plainRecordText(t02.error)}`;
    const t03 = this.t03DataWithPendingDraft(record);
    return t03.error ? `Construction details need attention: ${plainRecordText(t03.error)}` : "";
  }

  private applyT03Draft(record: TechPackRecord, data: TechPackOperationRecordSet): void {
    const pomData = record.pomData ?? (TECH_PACK_POM_RECIPE_IDS.includes(record.recipeId as TechPackPomRecipeId)
      ? emptyTechPackPomRecordSet(record.recipeId as TechPackPomRecipeId)
      : null);
    if (!pomData) {
      this.techPackInputError = "Construction details need a garment with measurements.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    const candidate: TechPackRecord = {
      ...record,
      schemaVersion: TECH_PACK_T03_RECORD_VERSION,
      pomData,
      operationData: data,
    };
    const parsed = parseTechPackRecord(candidate);
    const located = parsed.ok ? null : this.describeTechPackProblem(candidate);
    const invalidRecordMessage = parsed.ok ? "" : located ?? constructionErrorMessage(parsed.error);
    this.techPackDraft = parsed.ok ? parsed.value : candidate;
    this.techPackInputError = parsed.ok ? this.pendingTechPackJsonError(parsed.value) : invalidRecordMessage;
    this.updateTechPackStatus(parsed.ok
      ? "Unsaved changes. Save the technical specification to keep them."
      : located ?? `Construction detail edit needs attention: ${invalidRecordMessage}`);
  }

  private addConstructionReference(button: HTMLButtonElement): void {
    // The button is drawn only inside its picker, and a picker only inside the fact it adds to.
    const picker = button.closest<HTMLElement>("[data-t03-reference-picker]")!;
    const field = picker.dataset.t03ReferencePicker;
    const select = picker.querySelector<HTMLSelectElement>("[data-t03-reference-select]");
    const fact = picker.closest<HTMLElement>("[data-professional-fact]")!;
    const origin = fact.dataset.professionalStatus;
    const input = [...fact.querySelectorAll<HTMLTextAreaElement>("textarea[data-professional-path]")]
      .find((control) => control.dataset.professionalPath === `${field}.value`);
    const loaded = this.options.workflow.snapshot;
    const context = this.constructionReferenceLinkContext(loaded, this.currentTechPackRecord());
    if ((field !== "componentRefs" && field !== "seamRefs") || !select?.value || select.disabled || !input || input.disabled || !origin
      || !context || context.styleId !== picker.dataset.t03ReferenceStyle || context.revisionId !== picker.dataset.t03ReferenceRevision
      || !constructionReferenceOptions(this.constructionReferenceReconciliation(loaded, loaded.activeStyle.techPack, null), field)
        .some((option) => option.id === select.value)) {
      this.updateTechPackStatus("That piece or seam is no longer available for this saved style. Choose again.");
      return;
    }
    this.updateProfessionalField(input, select.value, false, origin);
  }

  private updateProfessionalField(target: HTMLElement, raw: string, structural: boolean, referenceOrigin?: string): void {
    const kind = target.dataset.professionalKind as ProfessionalKind;
    const recordId = target.dataset.professionalRecord;
    const path = target.dataset.professionalPath;
    const selector = kind === "pom" ? "[data-t02-input='definitions']" : "[data-t03-input='operations']";
    const source = this.options.host.querySelector<HTMLTextAreaElement>(selector);
    if (!source || !recordId || !path) return;
    try {
      const next = editProfessionalJsonDraft(source.value, kind, recordId, path, raw, this.professionalOrigins, referenceOrigin);
      if (referenceOrigin !== undefined) {
        if (next === source.value) return;
        const operation = (JSON.parse(next) as TechPackOperationRecordSet).operations.find((item) => item.id === recordId)!;
        const field = path === "componentRefs.value" ? operation.componentRefs : operation.seamRefs;
        (target as HTMLTextAreaElement).value = field.value!.join("\n");
      }
      source.value = next;
      if (kind === "pom") this.updateT02TechPackFromControl(source);
      else this.updateT03TechPackFromControl(source, false);
      this.updateTaskStates();
      if (structural) this.renderProfessionalEdit(target);
      else {
        this.syncProfessionalFeedback(kind, source.value);
        if (kind === "pom") this.syncT02Validation();
      }
    } catch (error) {
      const message = errorMessage(error);
      if (referenceOrigin === undefined) this.techPackInputError = message;
      this.updateTechPackStatus(message);
    }
  }

  private updateT03TechPackFromControl(target: HTMLTextAreaElement, refreshRows = true): void {
    const record = this.currentTechPackRecord();
    if (!record) {
      this.techPackInputError = "This edit belongs to another style. Reload the project before continuing.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    this.techPackOperationsJsonDraft = target.value;
    let operationData: unknown;
    try {
      operationData = JSON.parse(target.value);
    } catch {
      const error = "This construction JSON is not in the expected shape. Check it against the example shown.";
      this.techPackInputError = error;
      this.updateTechPackStatus(this.techPackInputError);
      this.updateT03OperationFeedback(null, error);
      return;
    }
    const parsed = parseTechPackOperationRecordSet(operationData, record.recipeId as TechPackOperationRecipeId);
    if (!parsed.ok) {
      const error = `Construction details need attention: ${constructionErrorMessage(parsed.error)}`;
      this.techPackInputError = error;
      this.updateTechPackStatus(this.techPackInputError);
      this.updateT03OperationFeedback(null, error);
      return;
    }
    this.applyT03Draft(record, parsed.value);
    this.updateT03OperationFeedback(parsed.value, null, refreshRows);
  }

  private updateT03OperationFeedback(data: TechPackOperationRecordSet | null, error: string | null, refreshRows = true): void {
    const editor = this.options.host.querySelector<HTMLElement>(".t03-editor");
    if (!editor) return;
    const operations = editor.querySelector<HTMLElement>(".t03-operations");
    if (refreshRows && data && operations) {
      const loaded = this.options.workflow.snapshot;
      const record = this.renderedTechPackRecord();
      const context = this.constructionReferenceLinkContext(loaded, record);
      operations.innerHTML = renderTechPackOperationRows(data, this.busy, context ? {
        referenceLinkContext: context,
        referenceReconciliation: this.constructionReferenceReconciliation(loaded, record, data),
      } : undefined);
    }
    const validation = editor.querySelector<HTMLElement>(".t03-validation");
    if (!validation) return;
    this.rememberCheckDisclosures();
    validation.innerHTML = renderTechPackOperationValidation(
      data ? evaluateTechPackOperationRecordSet(data) : null,
      error,
      data,
      this.renderedTechPackRecord(),
    );
    this.restoreCheckDisclosures();
  }

  private handleT03TechPackAction(target: HTMLElement): void {
    const record = this.currentTechPackRecord();
    if (!record) {
      this.techPackInputError = "This edit belongs to another style. Reload the project before continuing.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    const pending = this.t03DataWithPendingDraft(record);
    if (pending.error) {
      this.techPackInputError = `Construction details need attention: ${plainRecordText(pending.error)}`;
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    if (!pending.data) {
      this.techPackInputError = "This garment has no construction details.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    let operations = [...pending.data.operations];
    const action = target.dataset.t03Action;
    let place: (editor: HTMLElement) => HTMLElement | null | undefined;
    if (action === "add-unresolved-operation") {
      let sequence = 1;
      let operationId = `operation-${sequence}`;
      while (operations.some((operation) => operation.id === operationId)) {
        sequence += 1;
        operationId = `operation-${sequence}`;
      }
      operations.push(unresolvedTechPackOperation(operationId));
      const at = operations.length - 1;
      place = (editor) => {
        const recordEditor = editor.querySelectorAll<HTMLElement>(".pf-record")[at];
        const name = recordEditor?.querySelector<HTMLDetailsElement>('[data-professional-fact="name"]');
        if (name) name.open = true;
        return name?.querySelector<HTMLElement>('[data-professional-path="name.status"]');
      };
    } else if (action === "remove-operation") {
      const operationId = target.dataset.t03OperationId;
      const at = operations.findIndex((operation) => operation.id === operationId);
      if (at < 0) {
        this.techPackInputError = "The selected construction detail no longer exists.";
        this.updateTechPackStatus(this.techPackInputError);
        return;
      }
      operations = operations.filter((operation) => operation.id !== operationId);
      place = (editor) => firstProfessionalField(editor, at)
        ?? editor.querySelector<HTMLElement>("[data-t03-action='add-unresolved-operation']");
    } else {
      this.techPackInputError = "That construction action is not supported.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    const parsed = parseTechPackOperationRecordSet({
      schemaVersion: TECH_PACK_OPERATION_RECORD_VERSION_V2,
      recipeId: pending.data.recipeId,
      operations,
    }, record.recipeId as TechPackOperationRecipeId);
    if (!parsed.ok) {
      this.techPackInputError = `Construction detail edit needs attention: ${plainRecordText(parsed.error)}`;
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    this.techPackOperationsJsonDraft = JSON.stringify(parsed.value, null, 2);
    this.applyT03Draft(record, parsed.value);
    this.renderProfessionalAction("operations", place);
  }

  private updateT02TechPackFromControl(target: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): void {
    const record = this.currentTechPackRecord();
    if (!record) {
      this.techPackInputError = "This edit belongs to another style. Reload the project before continuing.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    const inputKind = target.dataset.t02Input;
    if (inputKind === "definitions" && target instanceof HTMLTextAreaElement) {
      this.techPackDefinitionsJsonDraft = target.value;
      let definitions: unknown;
      try {
        definitions = JSON.parse(target.value);
      } catch {
        this.techPackInputError = "This measurement JSON is not in the expected shape. Check it against the example shown.";
        this.updateTechPackStatus(this.techPackInputError);
        return;
      }
      const prior = this.t02Data(record);
      if (!prior) {
        this.techPackInputError = "This garment has no measurements to record.";
        this.updateTechPackStatus(this.techPackInputError);
        return;
      }
      const parsed = parseTechPackPomRecordSet({ ...prior, definitions }, record.recipeId);
      if (!parsed.ok) {
        this.techPackInputError = `Measurement definition needs attention: ${plainRecordText(parsed.error)}`;
        this.updateTechPackStatus(this.techPackInputError);
        return;
      }
      this.applyT02Draft(record, parsed.value);
      return;
    }
    const pending = this.t02DataWithPendingDefinitionDraft(record);
    const data = pending.data;
    if (pending.error) {
      this.techPackInputError = `Measurement definition needs attention: ${plainRecordText(pending.error)}`;
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    if (!data) {
      this.techPackInputError = "This garment has no measurements to record.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    const roundId = target.dataset.t02RoundId;
    const round = data.sampleQaRounds.find((candidate) => candidate.id === roundId);
    if (!round || !inputKind) {
      this.techPackInputError = "That sample entry is no longer here. Reload before continuing.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    const property = target.dataset.t02Property;
    const value = target.value;
    let updatedRound: TechPackPomSampleQaRound | null = null;
    if (inputKind === "round" && (property === "sampleLabel" || property === "sampleSizeId" || property === "recordedBy")) {
      updatedRound = { ...round, [property]: value };
    } else if (inputKind === "reading") {
      const pomId = target.dataset.t02PomId;
      const reading = round.readings.find((candidate) => candidate.pomDefinitionId === pomId);
      if (!reading || !property) {
        this.techPackInputError = "The edited sample measurement no longer exists. Reload before continuing.";
        this.updateTechPackStatus(this.techPackInputError);
        return;
      }
      let next: TechPackPomSampleReading | null = null;
      if (reading.status === "MEASURED" && property === "actualValue" && target instanceof HTMLInputElement) {
        next = { ...reading, actualValue: target.value === "" ? null : target.valueAsNumber };
      } else if (reading.status === "MEASURED" && property === "method") {
        next = { ...reading, method: value };
      } else if (reading.status === "MEASURED" && property === "evidenceRefs" && target instanceof HTMLTextAreaElement) {
        next = { ...reading, evidenceRefs: value.split(/\r?\n/).filter((entry) => entry.length > 0) };
      } else if (reading.status === "UNRESOLVED" && property === "unresolvedReason") {
        next = { ...reading, unresolvedReason: value };
      } else if (reading.status === "UNRESOLVED" && property === "nextAction") {
        next = { ...reading, nextAction: value };
      }
      if (next) updatedRound = { ...round, readings: round.readings.map((candidate) => candidate.pomDefinitionId === pomId ? next! : candidate) };
    } else if (inputKind === "observation") {
      const observationId = target.dataset.t02ObservationId;
      const observation = round.qaObservations.find((candidate) => candidate.id === observationId);
      if (!observation || !property) {
        this.techPackInputError = "The edited sample QA observation no longer exists. Reload before continuing.";
        this.updateTechPackStatus(this.techPackInputError);
        return;
      }
      let next: TechPackPomQaObservation | null = null;
      if (property === "status" && (value === "OBSERVED" || value === "UNRESOLVED")) {
        next = { ...observation, status: value };
      } else if (property === "note") {
        next = { ...observation, note: value };
      } else if (property === "nextAction") {
        next = { ...observation, nextAction: value === "" ? null : value };
      }
      if (next) updatedRound = { ...round, qaObservations: round.qaObservations.map((candidate) => candidate.id === observationId ? next! : candidate) };
    }
    if (!updatedRound) {
      this.techPackInputError = "That field cannot be edited. Reload before continuing.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    const updatedData = { ...data, sampleQaRounds: data.sampleQaRounds.map((candidate) => candidate.id === roundId ? updatedRound! : candidate) };
    this.applyT02Draft(record, updatedData);
  }

  private handleT02TechPackAction(target: HTMLElement): void {
    const record = this.currentTechPackRecord();
    if (!record) {
      this.techPackInputError = "This edit belongs to another style. Reload the project before continuing.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    const pending = this.t02DataWithPendingDefinitionDraft(record);
    const data = pending.data;
    if (pending.error) {
      this.techPackInputError = `Measurement definition needs attention: ${plainRecordText(pending.error)}`;
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    if (!data) {
      this.updateTechPackStatus("This garment has no measurements to record.");
      return;
    }
    const action = target.dataset.t02Action;
    const id = () => techPackRecordId(this.options.techPackIdFactory);
    const rounds = [...data.sampleQaRounds];
    const definitions = [...data.definitions.definitions];
    let nextData: TechPackPomRecordSet = data;
    let place: (editor: HTMLElement) => HTMLElement | null | undefined;
    const used = target.closest("[class^='t02-add-']");
    const roundId = target.dataset.t02RoundId;
    const round = rounds.find((candidate) => candidate.id === roundId);
    const invalid = (message: string): void => { this.updateTechPackStatus(message); };
    const firstField = (input: string, matches: (control: HTMLElement) => boolean) => (editor: HTMLElement) =>
      [...editor.querySelectorAll<HTMLElement>(`[data-t02-input="${input}"]`)].find(matches);
    const addField = (attribute: string, owner: string) => (editor: HTMLElement) =>
      [...editor.querySelectorAll<HTMLElement>(`[${attribute}]`)].find((control) => control.getAttribute(attribute) === owner);
    if (action === "add-definition") {
      const host = target.closest<HTMLElement>(".t02-add-definition");
      if (!host) return;
      const pomId = host?.querySelector<HTMLInputElement>("[data-t02-new-pom-id]")?.value ?? "";
      const label = host?.querySelector<HTMLInputElement>("[data-t02-new-pom-label]")?.value ?? "";
      const unit = host?.querySelector<HTMLSelectElement>("[data-t02-new-pom-unit]")?.value ?? "";
      const stableId = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
      const trimmedId = pomId.trim();
      const errors = {
        "pom-id": !trimmedId
          ? "Enter a measurement ID."
          : !stableId.test(trimmedId)
            ? "Use a unique lowercase ID starting with a letter; use letters, numbers, periods, or hyphens."
            : definitions.some((definition) => definition.id === trimmedId) ? "Choose a measurement ID that is not already used." : "",
        "pom-label": !label.trim() ? "Enter a measurement name." : "",
        "pom-unit": !TECH_PACK_POM_UNITS.includes(unit as TechPackPomDefinition["unit"]) ? "Choose cm, mm, or in." : "",
      };
      for (const [field, message] of Object.entries(errors)) {
        const id = `project-t02-${field}-error`;
        const error = host?.querySelector<HTMLElement>(`#${id}`);
        const control = host?.querySelector<HTMLInputElement | HTMLSelectElement>(field === "pom-id"
          ? "[data-t02-new-pom-id]" : field === "pom-label" ? "[data-t02-new-pom-label]" : "[data-t02-new-pom-unit]");
        if (!error || !control) continue;
        error.textContent = message;
        error.hidden = message.length === 0;
        if (message) {
          control.setAttribute("aria-invalid", "true");
          control.setAttribute("aria-describedby", field === "pom-id" ? `project-t02-pom-id-help ${id}` : id);
        } else {
          control.removeAttribute("aria-invalid");
          if (field === "pom-id") control.setAttribute("aria-describedby", "project-t02-pom-id-help");
          else control.removeAttribute("aria-describedby");
        }
      }
      const firstInvalidField = (Object.keys(errors) as (keyof typeof errors)[]).find((field) => errors[field]);
      if (firstInvalidField) {
        this.techPackInputError = "Measurement definition needs attention: correct the highlighted fields.";
        this.updateTechPackStatus(this.techPackInputError);
        const selector = firstInvalidField === "pom-id" ? "[data-t02-new-pom-id]"
          : firstInvalidField === "pom-label" ? "[data-t02-new-pom-label]" : "[data-t02-new-pom-unit]";
        const control = host?.querySelector<HTMLElement>(selector);
        control?.scrollIntoView?.({ block: "nearest" });
        control?.focus({ preventScroll: true });
        return;
      }
      const unresolved = (fact: string) => ({
        status: "UNRESOLVED" as const, value: null, unresolvedReason: "No source has been recorded for this POM fact.",
        nextAction: `Review an authoritative garment source for ${fact}.`,
      });
      const definition: TechPackPomDefinition = {
        id: trimmedId, label: label.trim(), unit: unit as TechPackPomDefinition["unit"],
        method: unresolved("the measurement method"), landmarks: unresolved("the measurement landmarks"),
        tolerance: unresolved("the tolerance"), sizeRangeSource: unresolved("the size range"), gradeRuleSource: unresolved("the grade rule"),
      };
      nextData = { ...data, definitions: { ...data.definitions, definitions: [...definitions, definition] } };
      this.techPackDefinitionsJsonDraft = null;
      place = (editor) => firstProfessionalField(editor, definitions.length);
    } else if (action === "remove-definition") {
      const pomId = target.dataset.t02PomId;
      const at = definitions.findIndex((definition) => definition.id === pomId);
      if (at < 0) { invalid("That measurement is no longer here. Reload before continuing."); return; }
      if (rounds.some((candidate) => candidate.readings.some((reading) => reading.pomDefinitionId === pomId))) {
        invalid("Remove this measurement's sample readings before removing it."); return;
      }
      nextData = { ...data, definitions: { ...data.definitions, definitions: definitions.filter((definition) => definition.id !== pomId) } };
      this.techPackDefinitionsJsonDraft = null;
      place = (editor) => firstProfessionalField(editor, at) ?? editor.querySelector<HTMLElement>("[data-t02-new-pom-id]");
    } else if (action === "add-round") {
      const host = target.closest<HTMLElement>(".t02-add-round");
      const revisionId = host?.querySelector<HTMLSelectElement>("[data-t02-new-round-revision]")?.value ?? "";
      const sampleLabel = host?.querySelector<HTMLInputElement>("[data-t02-new-round-label]")?.value.trim() ?? "";
      const sampleSizeId = host?.querySelector<HTMLInputElement>("[data-t02-new-round-size]")?.value.trim() ?? "";
      const recordedBy = host?.querySelector<HTMLInputElement>("[data-t02-new-round-recorder]")?.value.trim() ?? "";
      const activeStyleId = this.options.workflow.snapshot.activeStyle.id;
      const revision = this.options.workflow.snapshot.styleRevisions.find((candidate) => candidate.styleId === activeStyleId && candidate.revisionId === revisionId);
      if (!revision || !sampleLabel || !sampleSizeId || !recordedBy) {
        invalid("Choose a saved version, then enter a sample name, a size and your name."); return;
      }
      const added = id();
      rounds.push({ id: added, targetRevisionId: revision.revisionId, targetRevisionNumber: revision.revisionNumber,
        sampleLabel, sampleSizeId, recordedAt: new Date().toISOString(), recordedBy, readings: [], qaObservations: [] });
      nextData = { ...data, sampleQaRounds: rounds };
      place = firstField("round", (control) => control.dataset.t02RoundId === added);
    } else if (action === "remove-round") {
      if (!roundId || !round) { invalid("That sample round is no longer here. Reload before continuing."); return; }
      nextData = { ...data, sampleQaRounds: rounds.filter((candidate) => candidate.id !== roundId) };
      const next = neighbor(rounds.map((candidate) => candidate.id), roundId);
      place = next ? firstField("round", (control) => control.dataset.t02RoundId === next) : addField("data-t02-new-round-revision", "");
    } else if (action === "add-measured-reading" || action === "add-unresolved-reading") {
      if (!round) { invalid("That sample round is no longer here. Reload before continuing."); return; }
      const host = target.closest<HTMLElement>(action === "add-measured-reading" ? ".t02-add-reading" : ".t02-add-unresolved-reading");
      const selector = action === "add-measured-reading" ? `[data-t02-new-reading-pom="${round.id}"]` : `[data-t02-new-unresolved-pom="${round.id}"]`;
      const pomId = host?.querySelector<HTMLSelectElement>(selector)?.value ?? "";
      const definition = definitions.find((candidate) => candidate.id === pomId);
      if (!definition || round.readings.some((reading) => reading.pomDefinitionId === pomId)) {
        invalid("Choose a measurement that has no reading in this round."); return;
      }
      let reading: TechPackPomSampleReading;
      if (action === "add-measured-reading") {
        const actual = host?.querySelector<HTMLInputElement>(`[data-t02-new-reading-value="${round.id}"]`);
        const method = host?.querySelector<HTMLInputElement>(`[data-t02-new-reading-method="${round.id}"]`)?.value.trim() ?? "";
        const evidence = host?.querySelector<HTMLTextAreaElement>(`[data-t02-new-reading-evidence="${round.id}"]`)?.value ?? "";
        if (!actual || actual.value === "" || !Number.isFinite(actual.valueAsNumber) || !method) {
          invalid("Enter the measured number and how you measured it."); return;
        }
        reading = { pomDefinitionId: pomId, status: "MEASURED", actualValue: actual.valueAsNumber, unit: definition.unit, method,
          evidenceRefs: evidence.split(/\r?\n/).filter((entry) => entry.length > 0), unresolvedReason: null, nextAction: null };
      } else {
        const reason = host?.querySelector<HTMLInputElement>(`[data-t02-new-unresolved-reason="${round.id}"]`)?.value.trim() ?? "";
        const nextAction = host?.querySelector<HTMLInputElement>(`[data-t02-new-unresolved-action="${round.id}"]`)?.value.trim() ?? "";
        if (!reason || !nextAction) { invalid("Say why there is no reading and what to do next."); return; }
        reading = { pomDefinitionId: pomId, status: "UNRESOLVED", actualValue: null, unit: null, method: null, evidenceRefs: [], unresolvedReason: reason, nextAction };
      }
      const updatedRound = { ...round, readings: [...round.readings, reading] };
      nextData = { ...data, sampleQaRounds: rounds.map((candidate) => candidate.id === round.id ? updatedRound : candidate) };
      place = firstField("reading", (control) => control.dataset.t02RoundId === round.id && control.dataset.t02PomId === pomId);
    } else if (action === "remove-reading") {
      if (!round) { invalid("That sample round is no longer here. Reload before continuing."); return; }
      const pomId = target.dataset.t02PomId;
      if (!pomId || !round.readings.some((reading) => reading.pomDefinitionId === pomId)) { invalid("That reading is no longer here. Reload before continuing."); return; }
      nextData = { ...data, sampleQaRounds: rounds.map((candidate) => candidate.id === round.id
        ? { ...candidate, readings: candidate.readings.filter((reading) => reading.pomDefinitionId !== pomId) } : candidate) };
      const next = neighbor(round.readings.map((reading) => reading.pomDefinitionId), pomId);
      place = next ? firstField("reading", (control) => control.dataset.t02RoundId === round.id && control.dataset.t02PomId === next)
        : addField("data-t02-new-reading-pom", round.id);
    } else if (action === "add-observation") {
      if (!round) { invalid("That sample round is no longer here. Reload before continuing."); return; }
      const host = target.closest<HTMLElement>(".t02-add-observation");
      const status = host?.querySelector<HTMLSelectElement>(`[data-t02-new-observation-status="${round.id}"]`)?.value ?? "";
      const note = host?.querySelector<HTMLTextAreaElement>(`[data-t02-new-observation-note="${round.id}"]`)?.value.trim() ?? "";
      const actionText = host?.querySelector<HTMLInputElement>(`[data-t02-new-observation-action="${round.id}"]`)?.value.trim() ?? "";
      if ((status !== "OBSERVED" && status !== "UNRESOLVED") || !note || (status === "UNRESOLVED" && !actionText)) {
        invalid("Choose Observed or Unresolved and enter a note; unresolved items also need a next action."); return;
      }
      const observation: TechPackPomQaObservation = { id: id(), status, note, nextAction: actionText || null };
      nextData = { ...data, sampleQaRounds: rounds.map((candidate) => candidate.id === round.id
        ? { ...candidate, qaObservations: [...candidate.qaObservations, observation] } : candidate) };
      place = firstField("observation", (control) => control.dataset.t02ObservationId === observation.id);
    } else if (action === "remove-observation") {
      if (!round) { invalid("That sample round is no longer here. Reload before continuing."); return; }
      const observationId = target.dataset.t02ObservationId;
      if (!observationId || !round.qaObservations.some((observation) => observation.id === observationId)) { invalid("That QA note is no longer here. Reload before continuing."); return; }
      nextData = { ...data, sampleQaRounds: rounds.map((candidate) => candidate.id === round.id
        ? { ...candidate, qaObservations: candidate.qaObservations.filter((observation) => observation.id !== observationId) } : candidate) };
      const next = neighbor(round.qaObservations.map((observation) => observation.id), observationId);
      place = next ? firstField("observation", (control) => control.dataset.t02ObservationId === next)
        : addField("data-t02-new-observation-status", round.id);
    } else {
      invalid("That action cannot be used on this sample entry."); return;
    }
    const parsed = parseTechPackPomRecordSet(nextData, record.recipeId);
    if (!parsed.ok) { invalid(`Measurement change needs attention: ${plainRecordText(parsed.error)}`); return; }
    this.applyT02Draft(record, parsed.value);
    this.renderProfessionalAction("pom", place, used);
  }

  private handleTechPackAction(target: HTMLElement): void {
    const record = this.currentTechPackRecord();
    if (!record) {
      this.techPackInputError = "This edit belongs to another style. Reload the project before continuing.";
      this.updateTechPackStatus(this.techPackInputError);
      return;
    }
    const action = target.dataset.t01Action;
    const nextId = () => techPackRecordId(this.options.techPackIdFactory);
    let updated: TechPackRecord;
    const message = "Unsaved changes. Save the technical specification to keep them.";
    // The ID of a newly added record, so keyboard focus can continue at its first field.
    let added: string | null = null;
    if (action === "add-fabric" || action === "add-trim") {
      const material = emptyTechPackMaterial(nextId());
      added = material.id;
      updated = { ...record, materials: [...record.materials, { ...material, category: action === "add-fabric" ? "fabric" : "trim" }] };
    } else if (action === "add-bom-row") {
      if (record.materials.length === 0) {
        this.updateTechPackStatus("Add a material before adding a BOM row. Each row needs one.");
        return;
      }
      const select = target.closest<HTMLElement>(".t01-bom")?.querySelector<HTMLSelectElement>("[data-t01-new-bom-material]");
      const materialId = select?.value ?? "";
      if (!record.materials.some((material) => material.id === materialId)) {
        this.updateTechPackStatus("Choose a material for this BOM row before adding it.");
        return;
      }
      const row = emptyTechPackBomRow(nextId(), materialId);
      added = row.id;
      updated = { ...record, bomRows: [...record.bomRows, row] };
    } else if (action === "add-colorway") {
      const colorway = emptyTechPackColorway(nextId());
      added = colorway.id;
      updated = { ...record, colorways: [...record.colorways, colorway] };
    } else if (action === "add-assignment") {
      const colorwayId = target.dataset.t01ColorwayId;
      const colorwayHost = target.closest<HTMLElement>("[data-t01-colorway]");
      const rowId = colorwayHost?.querySelector<HTMLSelectElement>("[data-t01-new-assignment-row]")?.value ?? "";
      const materialId = colorwayHost?.querySelector<HTMLSelectElement>("[data-t01-new-assignment-material]")?.value ?? "";
      if (!record.colorways.some((colorway) => colorway.id === colorwayId)) {
        this.updateTechPackStatus("That colorway is no longer here. Reload before adding to it.");
        return;
      }
      if (!record.bomRows.some((row) => row.id === rowId) || !record.materials.some((material) => material.id === materialId)) {
        this.updateTechPackStatus("Choose a BOM row and a material first.");
        return;
      }
      const duplicate = record.colorways.find((colorway) => colorway.id === colorwayId)
        ?.assignments.some((assignment) => assignment.bomRowId === rowId);
      if (duplicate) {
        this.updateTechPackStatus("This colorway already has an entry for that BOM row. Edit or remove it instead.");
        return;
      }
      const assignment = emptyTechPackAssignment(nextId(), rowId, materialId);
      added = assignment.id;
      updated = {
        ...record,
        colorways: record.colorways.map((colorway) => colorway.id === colorwayId
          ? { ...colorway, assignments: [...colorway.assignments, assignment] }
          : colorway),
      };
    } else if (action === "remove-material") {
      const materialId = target.dataset.t01MaterialId;
      if (!materialId || !record.materials.some((material) => material.id === materialId)) {
        this.updateTechPackStatus("That material is no longer here. Reload before continuing.");
        return;
      }
      if (record.bomRows.some((row) => row.materialId === materialId)
        || record.colorways.some((colorway) => colorway.assignments.some((assignment) => assignment.materialId === materialId))) {
        this.updateTechPackStatus("This material is in use. Change or remove its BOM rows and colorway entries first.");
        return;
      }
      updated = { ...record, materials: record.materials.filter((material) => material.id !== materialId) };
    } else if (action === "remove-bom-row") {
      const rowId = target.dataset.t01BomRowId;
      if (!rowId || !record.bomRows.some((row) => row.id === rowId)) {
        this.updateTechPackStatus("That BOM row is no longer here. Reload before continuing.");
        return;
      }
      if (record.colorways.some((colorway) => colorway.assignments.some((assignment) => assignment.bomRowId === rowId))) {
        this.updateTechPackStatus("Remove this row's colorway entries first.");
        return;
      }
      updated = { ...record, bomRows: record.bomRows.filter((row) => row.id !== rowId) };
    } else if (action === "remove-colorway") {
      const colorwayId = target.dataset.t01ColorwayId;
      if (!colorwayId || !record.colorways.some((colorway) => colorway.id === colorwayId)) {
        this.updateTechPackStatus("That colorway is no longer here. Reload before continuing.");
        return;
      }
      updated = { ...record, colorways: record.colorways.filter((colorway) => colorway.id !== colorwayId) };
    } else if (action === "remove-assignment") {
      const colorwayId = target.dataset.t01ColorwayId;
      const assignmentId = target.dataset.t01AssignmentId;
      const colorway = record.colorways.find((candidate) => candidate.id === colorwayId);
      if (!colorway || !assignmentId || !colorway.assignments.some((assignment) => assignment.id === assignmentId)) {
        this.updateTechPackStatus("That colorway entry is no longer here. Reload before continuing.");
        return;
      }
      updated = {
        ...record,
        colorways: record.colorways.map((candidate) => candidate.id === colorwayId
          ? { ...candidate, assignments: candidate.assignments.filter((assignment) => assignment.id !== assignmentId) }
          : candidate),
      };
    } else {
      this.updateTechPackStatus("That action is not available here.");
      return;
    }
    this.techPackDraft = updated;
    this.techPackInputError = "";
    this.updateTechPackStatus(message);
    this.render();
    if (added !== null) {
      this.options.host.querySelector<HTMLElement>(["material", "bom-row", "colorway", "assignment"]
        .map((kind) => `[data-t01-${kind}="${added}"] [data-t01-input]`).join(", "))!.focus();
    }
  }

  private confirmTechPackDraftDiscard(): boolean | Promise<boolean> {
    if (!this.techPackDraft) return true;
    return this.confirm("Discard your unsaved technical specification changes? The saved version stays.");
  }

  private renderStyles(styles: readonly StyleRecord[], activeId: string): string {
    const available = styles.filter((style) => style.archivedAt === null);
    const archived = styles.filter((style) => style.archivedAt !== null);
    return `<section class="project-style-list" aria-labelledby="available-styles-title">` +
      `<h3 id="available-styles-title">Available styles</h3><ul>` + available.map((style) =>
        `<li><button type="button" data-project-action="switch" data-style-id="${escapeHtml(style.id)}"` +
        ` aria-current="${style.id === activeId ? "true" : "false"}"${style.id === activeId || this.busy ? " disabled" : ""}>` +
        `${escapeHtml(styleLabel(style))}${style.id === activeId ? " · Current" : ""}</button>` +
        `<button type="button" data-project-action="archive" data-style-id="${escapeHtml(style.id)}"` +
        `${style.id === activeId || this.busy ? " disabled" : ""} aria-label="Archive ${escapeHtml(style.name)}">Archive</button></li>`
      ).join("") + `</ul></section>` +
      `<section class="project-style-list" aria-labelledby="archived-styles-title">` +
      `<h3 id="archived-styles-title">Archived styles</h3>` +
      (archived.length ? `<ul>${archived.map((style) =>
        `<li><span>${escapeHtml(styleLabel(style))}</span>` +
        `<button type="button" data-project-action="restore" data-style-id="${escapeHtml(style.id)}"` +
        `${this.busy ? " disabled" : ""} aria-label="Restore ${escapeHtml(style.name)}">Restore</button></li>`
      ).join("")}</ul>` : `<p>No archived styles.</p>`) + `</section>`;
  }

  private techPackShareControlState(loaded: LoadedProject, checkedGroups?: ReadonlySet<string>) {
    const { techPack: record, revisionHeadId } = loaded.activeStyle;
    const { approval } = record;
    const groups = techPackShareScopeGroups(record);
    const selected = new Set(approval.scopeFieldIds);
    const checked = checkedGroups ?? new Set(groups
      .filter((group) => group.fieldIds.every((fieldId) => selected.has(fieldId))).map((group) => group.id));
    const state = approval.state;
    const unsaved = this.techPackDraft !== null || this.options.hasUnsavedChanges();
    const savingDesign = this.options.hasPendingDesignSave?.() === true;
    const fieldsDisabled = this.busy || savingDesign || unsaved || !revisionHeadId || record.revisionId !== revisionHeadId;
    const scopeDisabled = fieldsDisabled || state !== "DRAFT";
    const checkedCount = groups.filter((group) => checked.has(group.id))
      .reduce((sum, group) => sum + group.fieldIds.length, 0);
    const stageAction = state === "DRAFT" ? "begin-tech-pack-review"
      : state === "REVIEW" ? "approve-tech-pack-review"
        : state === "APPROVED" ? "freeze-tech-pack-share" : null;
    const stageDisabled = fieldsDisabled || groups.length === 0
      || (state === "DRAFT" && checkedCount === 0)
      || (state === "APPROVED" && !this.options.getTechPackShareOutput);
    const stageText = savingDesign ? "Wait for Save to finish." : unsaved ? "Save or discard your edits first."
      : state === "DRAFT" ? "Choose the fields to review."
        : state === "REVIEW" ? "These saved fields are under review."
          : state === "APPROVED" ? "The kept copy will hold the ZIP and PDF of this saved version."
            : "A copy of this saved version is kept.";
    const scopeText = state === "DRAFT" ? `${checkedCount} fields selected` : `${approval.scopeFieldIds.length} fields in this review`;
    return { groups, checked, state, fieldsDisabled, scopeDisabled, stageAction, stageDisabled, stageText, scopeText };
  }

  private syncTechPackShareControls(): void {
    const section = this.options.host.querySelector(".project-tech-pack-share");
    if (!section) return;
    const scopes = section.querySelectorAll<HTMLInputElement>("[data-tech-pack-share-scope]");
    const checked = new Set([...scopes].filter((input) => input.checked).map((input) => input.dataset.techPackShareScope!));
    const state = this.techPackShareControlState(this.options.workflow.snapshot, checked);
    scopes.forEach((input) => { input.disabled = state.scopeDisabled; });
    const actor = section.querySelector<HTMLInputElement>("#tech-pack-share-actor");
    if (actor) actor.disabled = state.fieldsDisabled;
    const action = state.stageAction && section.querySelector<HTMLButtonElement>(`[data-project-action="${state.stageAction}"]`);
    if (action) action.disabled = state.stageDisabled;
    const reason = section.querySelector("[data-tech-pack-share-stage-text]");
    if (reason && reason.textContent !== state.stageText) reason.textContent = state.stageText;
    const count = section.querySelector("[data-tech-pack-share-scope-count]");
    if (count && count.textContent !== state.scopeText) count.textContent = state.scopeText;
  }

  private renderTechPackShareControls(record: TechPackRecord, loaded: LoadedProject): string {
    const { groups, checked, state, fieldsDisabled, scopeDisabled, stageAction, stageDisabled, stageText, scopeText } =
      this.techPackShareControlState(loaded);
    const hasHistoricalShare = loaded.exportManifests.some((manifest) => manifest.styleId === record.styleId
      && manifest.schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
      && manifest.revisionId !== loaded.activeStyle.revisionHeadId);
    const stageLabel = state === "DRAFT" ? "Draft" : state === "REVIEW" ? "In review"
      : state === "APPROVED" ? "Approved" : "Copy kept for sharing";
    const historicalShareNextStep = state === "DRAFT"
      ? "To share this version, start a review, approve it and keep a new copy."
      : state === "REVIEW"
        ? "To share this version, approve the review and keep a new copy."
        : state === "APPROVED"
          ? "Keep a copy of this approved version to share it."
          : "The new copy is kept. Earlier files are under Saved versions.";
    const scopeControls = groups.map((group) =>
      `<label><input type="checkbox" data-tech-pack-share-scope="${escapeHtml(group.id)}"${checked.has(group.id) ? " checked" : ""}`
      + `${scopeDisabled ? " disabled" : ""}> ${escapeHtml(group.label)} · ${group.fieldIds.length} fields</label>`,
    ).join("");
    const actor = loaded.activeStyle.techPack.approval.changedBy ?? "";
    return `<section class="project-tech-pack-share" aria-label="Local Tech Pack review and share">`
      + `<h4>Review and share</h4>`
      + `<p>Status: <strong>${stageLabel}</strong>. The reviewer name is typed by the reviewer; it is not verified.</p>`
      + (hasHistoricalShare ? `<p class="project-tech-pack-share-stale" role="status" aria-live="polite">Earlier shared copies are of an older version. They are still under Saved versions. ${historicalShareNextStep}</p>` : "")
      + `<label for="tech-pack-share-actor">Reviewer name</label>`
      + `<input id="tech-pack-share-actor" type="text" maxlength="120" autocomplete="name" value="${escapeHtml(actor)}"${fieldsDisabled ? " disabled" : ""}>`
      + `<fieldset><legend>Fields to review</legend>${scopeControls}</fieldset>`
      + `<p><span data-tech-pack-share-stage-text>${escapeHtml(stageText)}</span> <span data-tech-pack-share-scope-count>${escapeHtml(scopeText)}</span></p>`
      + (stageAction ? `<button type="button" data-project-action="${stageAction}"${stageDisabled ? " disabled" : ""}>`
        + `${state === "DRAFT" ? "Start review" : state === "REVIEW" ? "Approve this version" : "Keep a copy to share"}</button>` : "")
      + (record.recipeId === "tee" ? `<p data-share-unchecked>${SHARE_UNCHECKED_NOTE}</p>` : "")
      + `<p>Saving a change starts the review again. Earlier copies stay available.</p>`
      + `</section>`;
  }

  private renderRevisionHistory(loaded: LoadedProject): string {
    const revisions = loaded.styleRevisions.filter((revision) => revision.styleId === loaded.activeStyle.id)
      .slice().sort((left, right) => right.revisionNumber - left.revisionNumber);
    const manifests = loaded.exportManifests.filter((manifest) => manifest.styleId === loaded.activeStyle.id)
      .slice().sort((left, right) => right.capturedAt.localeCompare(left.capturedAt));
    const leftId = revisions.some((revision) => revision.revisionId === this.compareLeftId)
      ? this.compareLeftId : revisions[0]?.revisionId ?? "";
    const rightId = revisions.some((revision) => revision.revisionId === this.compareRightId)
      ? this.compareRightId : revisions[1]?.revisionId ?? revisions[0]?.revisionId ?? "";
    const revisionOptions = (selectedId: string): string => revisions.map((revision) =>
      `<option value="${escapeHtml(revision.revisionId)}"${revision.revisionId === selectedId ? " selected" : ""}>Version ${revision.revisionNumber} · ${escapeHtml(recordTime(revision.createdAt))}</option>`).join("");
    const hasUnsavedChanges = this.options.hasUnsavedChanges();
    const frozenRow = (manifest: (typeof manifests)[number]): string => {
      const sourceRevision = revisions.find((revision) => revision.revisionId === manifest.revisionId);
      const revisionStatus = manifest.revisionId === loaded.activeStyle.revisionHeadId
        ? "Matches the current version"
        : `Older${sourceRevision ? ` version r${sourceRevision.revisionNumber}` : " version"}`;
      return `<li class="project-timeline-entry" data-timeline-kind="frozen"><span class="project-timeline-kind">Kept copy</span>` +
        `<span>Kept ${escapeHtml(manifest.capturedAt)} · ${revisionStatus} · ${manifest.artifacts.length} files</span>` +
        `<details><summary>File set verification</summary><code>${escapeHtml(manifest.packetDigest)}</code></details>` +
        `<ul>${manifest.artifacts.map((artifact) => `<li><button type="button" data-project-action="download-frozen"` +
          ` data-manifest-id="${escapeHtml(manifest.manifestId)}" data-artifact-id="${escapeHtml(artifact.artifactId)}"${this.busy ? " disabled" : ""}>Download ${escapeHtml(artifact.displayName)}</button>` +
          ` · ${artifact.byteLength} bytes<details><summary>File verification</summary>SHA-256 ${escapeHtml(artifact.sha256.slice(0, 12))}</details></li>`).join("")}</ul></li>`;
    };
    const frozenFor = (revisionId: string): string => {
      const rows = manifests.filter((manifest) => manifest.revisionId === revisionId).map(frozenRow).join("");
      return rows ? `<ol class="project-timeline-frozen" aria-label="Kept copies of this version">${rows}</ol>` : "";
    };
    const hasRecoveryDraft = loaded.activeRecovery?.styleId === loaded.activeStyle.id;
    const draftRow = hasUnsavedChanges || hasRecoveryDraft
      ? `<li class="project-timeline-entry" data-timeline-kind="draft"><span class="project-timeline-kind">${hasUnsavedChanges ? "Unsaved working copy" : "Recovery draft"}</span>` +
        `<span>${hasUnsavedChanges ? "Save the style to keep these changes as a version." : "No unsaved changes."}` +
        `${hasRecoveryDraft ? " A recovery draft of this style is on this device." : ""}</span></li>`
      : "";
    const historyRows = revisions.length || draftRow
      ? `<ol class="project-timeline" aria-label="Saved versions, newest first">${draftRow}${revisions.map((revision) => {
        const current = revision.revisionId === loaded.activeStyle.revisionHeadId;
        return `<li class="project-timeline-entry" data-timeline-kind="saved"${current ? " aria-current=\"true\"" : ""}>` +
          `<span class="project-timeline-kind">Saved version r${revision.revisionNumber}${current ? " · current" : ""}</span>` +
          `<span><time datetime="${escapeHtml(revision.createdAt)}">${escapeHtml(recordTime(revision.createdAt))}</time>${revision.parentRevisionId ? "" : " · first version"}` +
          `</span><details><summary>Saved content verification</summary><code>${escapeHtml(revision.revisionContentDigest)}</code> · SHA-256 verified</details>` +
          `<button type="button" data-project-action="restore-revision" data-revision-id="${escapeHtml(revision.revisionId)}"` +
          `${this.busy || current ? " disabled" : ""}>Restore as new version</button>${frozenFor(revision.revisionId)}</li>`;
      }).join("")}</ol>`
      : "";
    const unlinkedManifests = manifests.filter((manifest) => !revisions.some((revision) => revision.revisionId === manifest.revisionId));
    const frozenRows = !manifests.length
      ? `<p>No kept copies yet.</p>`
      : unlinkedManifests.length
        ? `<h4>Kept copies of versions not listed</h4><ol class="project-timeline">${unlinkedManifests.map(frozenRow).join("")}</ol>`
        : "";
    const hasUnsavedTechPack = this.techPackDraft !== null;
    const outputsReady = this.options.canFreezeOutputs?.() === true;
    const freezeBlocker = this.options.getFreezeBlocker?.() ?? null;
    const canFreeze = !this.busy && !this.options.hasPendingDesignSave?.() && !hasUnsavedChanges && !hasUnsavedTechPack && outputsReady && freezeBlocker === null;
    const freezeGuidance = this.options.hasPendingDesignSave?.() ? "Wait for Save to finish." : this.busy ? "" : hasUnsavedChanges
      ? "Save your style first."
      : hasUnsavedTechPack
        ? "Save or discard your specification edits first."
        : freezeBlocker ?? (outputsReady ? "" : "Fix the problems on Check, then save your style.");
    return `<section class="project-revision-history" aria-labelledby="revision-history-title">` +
      `<h3 id="revision-history-title" tabindex="-1">Saved versions</h3>` +
      `${historyRows || "<p>No earlier saved versions yet.</p>"}` +
      `<div class="project-revision-compare"><label for="revision-left">Compare</label><select id="revision-left"${this.busy || revisions.length < 2 ? " disabled" : ""}>${revisionOptions(leftId)}</select>` +
      `<label for="revision-right">with</label><select id="revision-right"${this.busy || revisions.length < 2 ? " disabled" : ""}>${revisionOptions(rightId)}</select>` +
      `<button type="button" data-project-action="compare-revisions"${this.busy || revisions.length < 2 ? " disabled" : ""}>Compare versions</button></div>` +
      `<p class="project-revision-comparison" role="status" aria-live="polite">${escapeHtml(this.revisionComparison)}</p>` +
      `<button type="button" data-project-action="freeze-outputs" aria-describedby="project-freeze-guidance"${canFreeze ? "" : " disabled"}>Keep a copy of these files</button>` +
      `<p id="project-freeze-guidance" class="project-freeze-guidance" role="status" aria-live="polite">${escapeHtml(freezeGuidance)}</p>` +
      (this.options.offersChecks?.() ? `<button type="button" data-project-show-checks="true">Show problems on Check</button>` : "") +
      `<p>Keeps a copy of the files for your chosen size and for all sizes.</p>` +
      `${frozenRows}</section>`;
  }

  private renderCollectionMatrix(loaded: LoadedProject): string {
    const collections = projectCollections(loaded.project);
    if (collections.length === 0) return "";
    return renderCollectionMatrix({
      collections,
      sourceStatuses: loaded.collectionSourceStatuses,
      styleRevisions: loaded.styleRevisions,
    });
  }

  private renderCollectionEditorPanel(loaded: LoadedProject): string {
    this.syncCollectionProject();
    return renderCollectionEditor({
      project: loaded.project,
      collections: this.collectionDrafts,
      savedCollections: this.savedCollections(),
      styles: loaded.styles,
      styleRevisions: loaded.styleRevisions,
      sourceStatuses: loaded.collectionSourceStatuses,
      disabled: this.busy,
    });
  }

  private renderScenarioEditorPanel(loaded: LoadedProject): string {
    this.syncScenarioProject();
    const collections = projectCollections(loaded.project);
    return renderScenarioEditor({
      scenarios: this.scenarioDrafts,
      savedScenarios: this.savedScenarios(),
      collections,
      disabled: this.busy,
    }) + this.scenarioComparisonMarkup(loaded);
  }

  private scenarioComparisonMarkup(loaded: LoadedProject): string {
    return renderScenarioComparison({
      scenarios: this.scenarioDrafts,
      collections: projectCollections(loaded.project),
      collectionSourceStatuses: loaded.collectionSourceStatuses ?? [],
    });
  }

  private updateScenarioComparison(): void {
    const comparison = this.options.host.querySelector<HTMLElement>("[data-scenario-comparison='true']");
    if (comparison) comparison.outerHTML = this.scenarioComparisonMarkup(this.options.workflow.snapshot);
  }

  /** Professional draft status per task group; separate from the design editor's global Saved state. */
  private taskState(task: Exclude<ProjectTask, "project">): { readonly text: string; readonly unsaved: boolean } {
    const unsaved = task === "planning"
      ? [
          ...(this.brandProfileIsDirty() ? ["Brand profile"] : []),
          ...(this.collectionDraftIsDirty() ? ["Collections"] : []),
          ...(this.scenarioDraftIsDirty() ? ["Scenarios"] : []),
        ]
      : this.techPackDraft || this.techPackDefinitionsJsonDraft !== null || this.techPackOperationsJsonDraft !== null
        ? ["tech-pack edits"] : [];
    if (unsaved.length === 0) return { text: "No unsaved edits", unsaved: false };
    return { text: task === "planning" ? `Unsaved: ${unsaved.join(", ")}` : "Unsaved specification edits", unsaved: true };
  }

  private renderTaskNav(): string {
    return `<nav class="project-task-nav" id="project-task-nav" aria-label="Project sections"><ul>` + PROJECT_TASKS.map(({ task, label, destinations }) => {
      const state = task === "project" ? null : this.taskState(task);
      return `<li class="project-task-group"><a class="project-task-link" href="#project-task-panel-${task}" data-project-task="${task}"` +
        `${task === this.selectedTask ? " aria-current=\"true\"" : ""}>${label}</a>` +
        (state ? `<span class="project-task-state" data-project-task-state="${task}" data-unsaved="${state.unsaved}">${state.text}</span>` : "") +
        `<ul class="project-task-destinations">${destinations.map((destination) =>
          `<li><a href="#${destination.id}" data-project-task="${task}" data-project-task-target="${destination.id}">${destination.label}</a></li>`).join("")}</ul></li>`;
    }).join("") + `</ul></nav>`;
  }

  private renderTaskPanel(task: ProjectTask, content: string): string {
    const label = PROJECT_TASKS.find((entry) => entry.task === task)!.label;
    const back = task === "project" ? ""
      : `<a class="project-task-return" href="#project-task-nav" data-project-task-return="true">Back to project sections</a>`;
    return `<div class="project-task-panel" id="project-task-panel-${task}" data-project-task-panel="${task}" role="region" aria-label="${label}" tabindex="-1"` +
      `${task === this.selectedTask ? "" : " hidden"}>${content}${back}</div>`;
  }

  /** Refreshes only the nav status text so typing never re-renders the host or moves focus. */
  private updateTaskStates(): void {
    for (const task of ["planning", "specification"] as const) {
      const element = this.options.host.querySelector<HTMLElement>(`[data-project-task-state="${task}"]`);
      if (!element) continue;
      const state = this.taskState(task);
      element.textContent = state.text;
      element.dataset.unsaved = String(state.unsaved);
    }
  }

  private scrollOwner(): HTMLElement | null {
    return this.options.host.closest<HTMLElement>(".studio-route");
  }

  /**
   * Shows one task group without re-rendering, so drafts, typed buffers and file choices stay in place.
   * A group link returns to the position last used in that group; a destination link moves to that section.
   */
  private selectTask(task: ProjectTask, targetId: string | undefined): void {
    const host = this.options.host;
    const owner = this.scrollOwner();
    const previous = this.selectedTask;
    if (owner) this.taskScrollPositions.set(previous, owner.scrollTop);
    this.selectedTask = task;
    for (const panel of host.querySelectorAll<HTMLElement>("[data-project-task-panel]")) {
      panel.hidden = panel.dataset.projectTaskPanel !== task;
    }
    for (const link of host.querySelectorAll<HTMLElement>(".project-task-link")) {
      if (link.dataset.projectTask === task) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    const panel = host.querySelector<HTMLElement>(`[data-project-task-panel="${task}"]`)!;
    const target = (targetId ? host.querySelector<HTMLElement>(`#${targetId}`) : null) ?? panel;
    const remembered = target === panel && task !== previous ? this.taskScrollPositions.get(task) : undefined;
    if (owner && remembered !== undefined) owner.scrollTop = remembered;
    else target.scrollIntoView?.({ block: "start" });
    target.focus({ preventScroll: true });
  }

  private returnToTaskNav(): void {
    const link = this.options.host.querySelector<HTMLElement>(".project-task-link[aria-current='true']")!;
    this.options.host.querySelector<HTMLElement>(".project-task-nav")!.scrollIntoView?.({ block: "start" });
    link.focus({ preventScroll: true });
  }

  /** Focuses the re-rendered control with the same data attributes; dataset equality avoids selector interpolation. */
  private focusReplacement(previous: HTMLElement, keys: readonly string[]): void {
    // Search visible task panels only; a host-wide fallback could target stale controls in hidden panels.
    const replacement = [...this.options.host.querySelectorAll<HTMLElement>(
      `[data-project-task-panel]:not([hidden]) ${previous.tagName.toLowerCase()}`,
    )].find((control) => keys.every((key) => control.dataset[key] === previous.dataset[key]));
    let details: HTMLDetailsElement | null = replacement?.closest<HTMLDetailsElement>("details") ?? null;
    while (details) {
      details.open = true;
      details = details.parentElement?.closest<HTMLDetailsElement>("details") ?? null;
    }
    replacement?.focus({ preventScroll: true });
  }

  /** Sub-row add/remove: focus the new row's first field, else the control now in the removed row's place, else its add button. */
  private renderProfessionalEdit(target: HTMLElement): void {
    const { professionalKind: kind, professionalRecord: recordId, professionalPath: path, professionalEdit: edit } = target.dataset;
    const controls = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-professional-path]")]
      .filter((control) => control.dataset.professionalKind === kind && control.dataset.professionalRecord === recordId);
    const known = new Set(controls(this.options.host).map((control) => control.dataset.professionalPath));
    const addPath = path!.replace(/\.\d+#remove$/, "#add");
    this.renderProfessionalAction(kind as ProfessionalKind, (editor) => {
      const next = controls(editor);
      return (edit === "add" ? next.find((control) => !known.has(control.dataset.professionalPath)) : undefined)
        ?? next.find((control) => control.dataset.professionalPath === path)
        ?? next.find((control) => control.dataset.professionalPath === addPath);
    });
  }

  /**
   * Re-renders after a structural professional action without dropping keyboard focus to the document:
   * disclosures open before the action reopen, and a target inside a collapsed disclosure yields its summary.
   * Unsubmitted T02 add-row drafts survive, except the `used` row whose values the action consumed.
   */
  private renderProfessionalAction(kind: ProfessionalKind, place: (editor: HTMLElement) => HTMLElement | null | undefined,
    used: Element | null = null): void {
    const selector = kind === "pom" ? ".t02-editor" : ".t03-editor";
    const key = (details: HTMLDetailsElement) => [details.className, details.dataset.professionalFact,
      details.closest<HTMLElement>("[data-professional-record-id]")?.dataset.professionalRecordId].join("|");
    const open = new Set([...this.options.host.querySelectorAll<HTMLDetailsElement>(`${selector} details[open]`)].map(key));
    const draftKey = (control: Element) => {
      const attribute = [...control.attributes].find((candidate) => candidate.name.startsWith("data-t02-new-"));
      return attribute && `${attribute.name}=${attribute.value}`;
    };
    const drafts = (root: Element) => [...root.querySelectorAll<HTMLInputElement>("input, select, textarea")]
      .flatMap((control) => { const draft = draftKey(control); return draft ? [[draft, control] as const] : []; });
    const kept = new Map(drafts(this.options.host.querySelector(selector)!)
      .filter(([, control]) => !used?.contains(control)).map(([draft, control]) => [draft, control.value]));
    this.render();
    const editor = this.options.host.querySelector<HTMLElement>(selector)!;
    this.pruneRemovedOrigins(kind, editor);
    for (const details of editor.querySelectorAll("details")) if (open.has(key(details))) details.open = true;
    for (const [draft, control] of drafts(editor)) if (kept.has(draft)) control.value = kept.get(draft)!;
    const target = place(editor);
    let focus = target;
    for (let details = target?.closest("details"); details; details = details.parentElement!.closest("details")) {
      if (!details.open) focus = details.querySelector("summary");
    }
    focus?.focus();
  }

  private constructionReferenceLinkContext(loaded: LoadedProject, record: TechPackRecord | null) {
    const { id, revisionHeadId, techPack } = loaded.activeStyle;
    return revisionHeadId && techPack.revisionId === revisionHeadId
      && record?.styleId === id && record.revisionId === revisionHeadId
      ? { styleId: id, revisionId: revisionHeadId } : undefined;
  }

  private constructionReferenceReconciliation(loaded: LoadedProject, record: TechPackRecord, data: TechPackOperationRecordSet | null) {
    const design = loaded.activeStyle.design;
    const recipe = GARMENTS.some((item) => item.name === record.recipeId)
      ? garmentForConstruction(record.recipeId, design.workspace.teeConstruction) : null;
    return buildTechPackReferenceReconciliation(record, recipe, design.measurements,
      recipe ? garmentOptionsForStyle(recipe.options ?? [], design.garmentOptions[recipe.name] ?? {},
        design.workspace.targetStyle, false, design.workspace.starterOrigin?.entryId) : {}, data);
  }

  private techPackEditorModels(loaded: LoadedProject, record: TechPackRecord): {
    readonly t02: TechPackT02EditorModel;
    readonly t03: TechPackOperationEditorModel;
  } {
    const pendingT02 = this.t02DataWithPendingDefinitionDraft(record);
    const t02Recipe = GARMENTS.some((recipe) => recipe.name === record.recipeId)
      ? garmentForConstruction(record.recipeId, loaded.activeStyle.design.workspace.teeConstruction)
      : undefined;
    const customOneSizeId = record.cover.baseSizeId.value;
    const t02SizeSteps = t02Recipe
      ? isCustomOneSizeStyle(loaded.activeStyle)
        ? typeof customOneSizeId === "string" && customOneSizeId.trim().length > 0
          ? [{ label: customOneSizeId, step: 0 }]
          : []
        : t02Recipe.sizes
      : [];
    const t02Validation = pendingT02.data && t02Recipe
      ? evaluateTechPackT02({
          record,
          data: pendingT02.data,
          recipe: t02Recipe,
          measurements: loaded.activeStyle.design.measurements,
          options: garmentOptionsForStyle(t02Recipe.options ?? [],
            loaded.activeStyle.design.garmentOptions[t02Recipe.name] ?? {}, loaded.activeStyle.design.workspace.targetStyle, false,
            loaded.activeStyle.design.workspace.starterOrigin?.entryId),
          sizeSteps: t02SizeSteps,
        })
      : null;
    const pendingT03 = this.t03DataWithPendingDraft(record);
    const referenceLinkContext = this.constructionReferenceLinkContext(loaded, record);
    return {
      t02: {
        record,
        revisions: loaded.styleRevisions.filter((revision) => revision.styleId === loaded.activeStyle.id)
          .map((revision) => ({ revisionId: revision.revisionId, revisionNumber: revision.revisionNumber })),
        definitionsJsonDraft: this.techPackDefinitionsJsonDraft,
        disabled: this.busy,
        validation: t02Validation,
        validationError: pendingT02.error,
      },
      t03: {
        record,
        operationsJsonDraft: this.techPackOperationsJsonDraft,
        disabled: this.busy,
        validation: evaluateTechPackOperationRecordSet(pendingT03.data),
        validationError: pendingT03.error,
        referenceReconciliation: this.constructionReferenceReconciliation(loaded, record, pendingT03.data),
        ...(referenceLinkContext ? { referenceLinkContext } : {}),
      },
    };
  }

  /**
   * Replaces only the structured records and the checks derived from them after an Advanced JSON commit.
   * The Advanced disclosure, its textarea, the save/discard actions and unsaved add-row inputs keep their nodes,
   * so a click that caused the commit still lands and the caret stays put. Advanced opens, never closes, for repair.
   */
  private syncProfessionalRecords(kind: ProfessionalKind): void {
    const loaded = this.options.workflow.snapshot;
    const models = this.techPackEditorModels(loaded, this.renderedTechPackRecord());
    const fresh = document.createElement("template");
    fresh.innerHTML = kind === "pom" ? renderTechPackT02Editor(models.t02) : renderTechPackOperationEditor(models.t03);
    const live = this.options.host.querySelector<HTMLElement>(kind === "pom" ? ".t02-editor" : ".t03-editor")!;
    const regions = kind === "pom" ? [".t02-validation"] : [".t03-operations", ".t03-validation", ".t03-reference-reconciliation"];
    if (kind === "pom") {
      // T02 records are direct grid children between the heading and the add-definition row.
      const heading = live.querySelector(".t02-definitions > h4")!;
      const addRow = live.querySelector(".t02-add-definition")!;
      while (heading.nextSibling !== addRow) heading.nextSibling!.remove();
      const freshAddRow = fresh.content.querySelector(".t02-add-definition")!;
      const records: Node[] = [];
      for (let node = fresh.content.querySelector(".t02-definitions > h4")!.nextSibling; node !== freshAddRow; node = node!.nextSibling) records.push(node!);
      addRow.before(...records);
    }
    this.rememberCheckDisclosures();
    for (const selector of regions) live.querySelector(selector)!.replaceWith(fresh.content.querySelector(selector)!);
    this.restoreCheckDisclosures();
    if (fresh.content.querySelector<HTMLDetailsElement>(".pf-advanced")!.open) live.querySelector<HTMLDetailsElement>(".pf-advanced")!.open = true;
    this.pruneRemovedOrigins(kind, live);
  }

  private pruneRemovedOrigins(kind: ProfessionalKind, editor: HTMLElement): void {
    const advanced = editor.querySelector<HTMLTextAreaElement>(".pf-advanced textarea")!;
    pruneProfessionalOrigins(this.professionalOrigins, kind, advanced.value);
  }

  /**
   * Brings field feedback in line with the raw draft after a typed edit: issue notes, aria-invalid/describedby,
   * fact summaries and record captions come from a detached render of the same draft, while every input keeps its
   * node, text, caret and open disclosure. Issue IDs are numbered across the whole set, so all fields take notes and
   * links from that one render. A changed field set (an origin switch) is left to the full render its change event runs.
   */
  private syncProfessionalFeedback(kind: ProfessionalKind, json: string): void {
    const live = this.options.host.querySelector<HTMLElement>(kind === "pom" ? ".t02-editor" : ".t03-editor")!;
    const fresh = document.createElement("template");
    fresh.innerHTML = renderProfessionalDraft(kind, json, this.busy).html;
    const fieldKey = (field: HTMLElement) => `${field.dataset.professionalRecord}\n${field.dataset.professionalPath}`;
    const fields = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>(
      "input[data-professional-path], select[data-professional-path], textarea[data-professional-path]")];
    const liveFields = new Map(fields(live).map((field) => [fieldKey(field), field]));
    const freshFields = fields(fresh.content);
    if (freshFields.length !== liveFields.size || freshFields.some((field) => !liveFields.has(fieldKey(field)))) return;
    for (const freshField of freshFields) {
      const field = liveFields.get(fieldKey(freshField))!;
      for (const name of ["aria-invalid", "aria-describedby"]) {
        const value = freshField.getAttribute(name);
        if (value === null) field.removeAttribute(name);
        else field.setAttribute(name, value);
      }
      field.parentElement!.querySelector(":scope > .pf-issue")?.remove();
      const note = freshField.parentElement!.querySelector(":scope > .pf-issue");
      if (note) field.after(note);
    }
    const recordKey = (element: Element, part: string) =>
      `${element.closest<HTMLElement>("[data-professional-record-id]")!.dataset.professionalRecordId}\n${part}`;
    const liveFacts = new Map([...live.querySelectorAll<HTMLElement>("details.pf-fact")]
      .map((details) => [recordKey(details, details.dataset.professionalFact!), details]));
    for (const details of fresh.content.querySelectorAll<HTMLElement>("details.pf-fact")) {
      liveFacts.get(recordKey(details, details.dataset.professionalFact!))!.querySelector(":scope > summary")!.textContent =
        details.querySelector(":scope > summary")!.textContent;
    }
    const liveCaptions = new Map([...live.querySelectorAll("[data-professional-record-id] > h5")]
      .map((caption) => [recordKey(caption, ""), caption]));
    for (const caption of fresh.content.querySelectorAll("[data-professional-record-id] > h5")) {
      liveCaptions.get(recordKey(caption, ""))!.innerHTML = caption.innerHTML;
    }
  }

  /** Replaces only the T02 check summary after a typed POM edit; no field or input node is touched. */
  private syncT02Validation(): void {
    const fresh = document.createElement("template");
    fresh.innerHTML = renderTechPackT02Editor(this.techPackEditorModels(this.options.workflow.snapshot, this.renderedTechPackRecord()).t02);
    this.rememberCheckDisclosures();
    this.options.host.querySelector(".t02-validation")!.replaceWith(fresh.content.querySelector(".t02-validation")!);
    this.restoreCheckDisclosures();
  }

  private rememberCheckDisclosures(): void {
    for (const details of this.options.host.querySelectorAll<HTMLDetailsElement>(CHECK_DISCLOSURES)) {
      this.checkDisclosures.set(details.className, details.open);
    }
  }

  private restoreCheckDisclosures(): void {
    for (const details of this.options.host.querySelectorAll<HTMLDetailsElement>(CHECK_DISCLOSURES)) {
      details.open = this.checkDisclosures.get(details.className) ?? details.open;
    }
  }

  private specificationScope(loaded: LoadedProject): string {
    const garment = garmentNameFor(loaded.activeStyle.recipeId);
    const saved = `Specification for ${garment}, version ${loaded.activeStyle.techPack.revisionNumber}.`;
    if (!this.options.hasUnsavedChanges()) return saved;
    const workingGarment = this.options.getCurrentDesign()?.workspace.garment;
    const name = workingGarment ? garmentNameFor(workingGarment) : garment;
    return `${saved} Design has unsaved changes to ${name}. Save the design to bring those changes into a new version.`;
  }

  private render(): void {
    const loaded = this.options.workflow.snapshot;
    const open = this.options.host.querySelector<HTMLDetailsElement>(".project-manager-details")?.open ?? false;
    this.projectManagerOpen = open;
    const activeTechPackRecord = open ? this.renderedTechPackRecord() : null;
    const brandProfileEditor = open ? this.renderBrandProfile(activeTechPackRecord) : "";
    const collectionMatrix = open ? this.renderCollectionMatrix(loaded) : "";
    const collectionEditor = open ? this.renderCollectionEditorPanel(loaded) : "";
    const scenarioEditor = open ? this.renderScenarioEditorPanel(loaded) : "";
    const techPackModels = activeTechPackRecord ? this.techPackEditorModels(loaded, activeTechPackRecord) : null;
    const techPackEditor = techPackModels
      ? `<section class="project-tech-pack" aria-labelledby="project-tech-pack-title">` +
        `<h3 id="project-tech-pack-title">Technical specification</h3>` +
        `<p data-project-specification-scope>${escapeHtml(this.specificationScope(loaded))}</p>` +
`<p>Save your specification here. Use Review and share to select the details for your maker.</p>` +
        `<p id="t01-note-announcer" class="studio-visually-hidden" role="status" aria-live="polite" aria-atomic="true"></p>` +
        `<div class="project-tech-pack-actions">` +
        `<button type="button" data-project-action="save-tech-pack"${this.busy || !this.techPackDraft || this.techPackInputError ? " disabled" : ""}>Save specification</button>` +
        `<button type="button" data-project-action="discard-tech-pack"${this.busy || !this.techPackDraft ? " disabled" : ""}>Discard specification edits</button></div>` +
        `${this.renderTechPackShareControls(techPackModels.t02.record, loaded)}` +
        projectDestination("project-destination-cover", "Cover and materials",
          renderTechPackEditor({ record: techPackModels.t02.record, recipeLabel: garmentNameFor(loaded.activeStyle.recipeId), disabled: this.busy })) +
        projectDestination("project-destination-pom", "Measurements", renderTechPackT02Editor(techPackModels.t02)) +
        projectDestination("project-destination-construction", "Construction", renderTechPackOperationEditor(techPackModels.t03)) +
        `</section>`
      : "";
    const labels = this.projectLabels(loaded);
    // A field's source details opened by the person stay open when the panel is redrawn.
    const sourceDisclosures = "details[data-t01-controls], details[data-t01-material-specs]";
    const disclosureKey = (details: HTMLDetailsElement): string => details.dataset.t01Controls
      ?? "material:" + details.dataset.t01MaterialSpecs;
    const openSourceDetails = new Set([...this.options.host.querySelectorAll<HTMLDetailsElement>(sourceDisclosures)]
      .filter((details) => details.open).map(disclosureKey));
    this.rememberCheckDisclosures();
    this.options.host.innerHTML = `<details class="project-manager-details"${open ? " open" : ""}>` +
      `<summary>Project & styles · ${escapeHtml(loaded.activeStyle.name)}</summary>` +
      `<div class="project-manager" aria-busy="${this.busy}">` +
      `<p class="project-current"><strong>${escapeHtml(labels.get(loaded.project.id)!)}</strong>` +
      `<span>Current style: ${escapeHtml(loaded.activeStyle.name)}</span></p>` +
      `<p id="project-manager-status" role="status" aria-live="polite">${escapeHtml(this.message)}</p>` +
      (this.savedSpecification && this.options.backToExport
        ? `<button type="button" class="project-back-to-export" data-project-back-to-export="true">Back to Export</button>` : "") +
      `${this.progressState ? `<progress id="project-package-progress" max="${Math.max(1, this.progressState.totalBytes)}" value="${Math.min(this.progressState.completedBytes, this.progressState.totalBytes)}" aria-label="Project package progress"></progress><p class="project-package-progress-label">${escapeHtml(progressLabel(this.progressState))}</p>` : ""}` +
      this.renderTaskNav() + this.renderTaskPanel("project",
      this.renderProjectIndex(loaded, labels) + `<section class="project-backup-controls" aria-label="Project backup and switching">` +
      `<label for="project-select">Local project</label><select id="project-select"${this.busy ? " disabled" : ""}>` +
      this.projects.map((project) => `<option value="${escapeHtml(project.project.id)}"${project.project.id === loaded.project.id ? " selected" : ""}>${escapeHtml(labels.get(project.project.id)!)}</option>`).join("") +
      `</select><button type="button" data-project-action="switch-project"${this.busy ? " disabled" : ""}>Open selected project</button>` +
      `<div class="project-manager-actions"><button type="button" data-project-action="export-package"${this.busy || !this.options.artworkStore ? " disabled" : ""}>Export project backup</button>` +
      `<button type="button" data-project-action="import-package"${this.busy || !this.options.artworkStore ? " disabled" : ""}>Import project backup</button></div>` +
      `<input id="project-package-file" type="file" accept=".zip,application/zip" hidden aria-label="Choose an InfiniDrip project backup"/>` +
      `</section>` +
      `<label for="project-style-name">Style name</label>` +
      `<input id="project-style-name" type="text" maxlength="80" autocomplete="off" placeholder="Name a new style or rename this one" value="${escapeHtml(this.styleNameDraft)}">` +
      `<div class="project-manager-actions">` +
      `<button type="button" data-project-action="create"${this.busy ? " disabled" : ""}>Create blank style</button>` +
      `<button type="button" data-project-action="duplicate"${this.busy ? " disabled" : ""}>Duplicate current design</button>` +
      `<button type="button" data-project-action="rename"${this.busy ? " disabled" : ""}>Rename current style</button>` +
      `<button type="button" data-project-action="reload"${this.busy ? " disabled" : ""}>Reload project</button>` +
      `</div>` + this.renderStyles(loaded.styles, loaded.activeStyle.id) + this.renderRevisionHistory(loaded)) +
      this.renderTaskPanel("planning", open
        ? projectDestination("project-destination-brand", "Brand profile", brandProfileEditor) +
          projectDestination("project-destination-collections", "Collections", collectionMatrix + collectionEditor) +
          projectDestination("project-destination-scenarios", "Scenarios", scenarioEditor)
        : "") +
      this.renderTaskPanel("specification", techPackEditor) + `</div></details>`;
    this.restoreCheckDisclosures();
    for (const details of this.options.host.querySelectorAll<HTMLDetailsElement>(sourceDisclosures)) {
      if (openSourceDetails.has(disclosureKey(details))) details.open = true;
    }
    this.cancelPortal.hidden = !(this.busy && this.controller);
    if (this.busy && this.controller) {
      this.cancelPortal.querySelector("span")!.textContent = this.message;
    }
  }

  /** Editorial index of local projects. The open project uses its live snapshot; other rows open by exact ID. */
  private renderProjectIndex(loaded: LoadedProject, labels: ReadonlyMap<string, string>): string {
    const entries = [loaded, ...this.projects.filter((entry) => entry.project.id !== loaded.project.id)];
    const rows = entries.map((entry) => {
      const label = escapeHtml(labels.get(entry.project.id)!);
      const current = entry.project.id === loaded.project.id;
      const state = current
        ? `<span class="project-index-state">Open now${this.options.hasUnsavedChanges() ? " · unsaved changes" : ""}</span>`
        : `<button type="button" data-project-action="switch-project" data-project-id="${escapeHtml(entry.project.id)}"` +
          ` aria-label="Open ${label}"${this.busy ? " disabled" : ""}>Open</button>`;
      return `<tr${current ? " aria-current=\"true\"" : ""}><th scope="row">${label}</th>` +
        `<td>${escapeHtml(entry.activeStyle.name)}</td><td class="project-index-number">${entry.styles.length}</td>` +
        `<td>${escapeHtml(recordTime(entry.project.updatedAt))}</td><td>${state}</td></tr>`;
    }).join("");
    return `<section class="project-index" aria-labelledby="project-index-title"><h3 id="project-index-title" tabindex="-1">Projects on this device</h3>` +
      `<div class="project-index-scroll"><table class="project-index-table"><thead><tr><th scope="col">Project</th>` +
      `<th scope="col">Current style</th><th scope="col">Styles</th><th scope="col">Last updated</th><th scope="col">Status</th></tr></thead>` +
      `<tbody>${rows}</tbody></table></div></section>`;
  }

  /** Labels the listed projects with the open snapshot in place of its possibly older list entry. */
  private projectLabels(current: LoadedProject): ReadonlyMap<string, string> {
    return projectLabels([current, ...this.projects.filter((entry) => entry.project.id !== current.project.id)]);
  }

  /** For operations that load a style: editor actions are held until they settle. */
  private async runReplacingEditor(operation: () => Promise<void>, message?: string): Promise<void> {
    const release = this.options.holdEditor?.();
    try {
      await this.run(operation, message);
    } finally {
      release?.();
    }
  }

  private async run(operation: () => Promise<void>, message = "Saving the style change…"): Promise<void> {
    this.busy = true;
    this.message = message;
    this.options.setBusy(true);
    this.render();
    try {
      await operation();
    } catch (error) {
      this.message = errorMessage(error);
    } finally {
      this.busy = false;
      this.controller = null;
      this.progressState = null;
      this.options.setBusy(false);
      this.render();
    }
  }

  private async runAfterFieldHistory(operation: () => Promise<void>): Promise<void> {
    try {
      await this.options.flushPendingFieldObservations?.();
      await operation();
    } catch (error) {
      this.message = errorMessage(error);
      this.render();
    }
  }

  private nameInput(): HTMLInputElement {
    return this.options.host.querySelector<HTMLInputElement>("#project-style-name")!;
  }

  private async handle(action: ProjectAction, styleId?: string, target?: HTMLElement | null): Promise<void> {
    if (this.options.hasPendingDesignSave?.() && (action === "begin-tech-pack-review"
      || action === "approve-tech-pack-review" || action === "freeze-tech-pack-share" || action === "freeze-outputs")) {
      this.syncDesignSaveState();
      return;
    }
    this.savedSpecification = false;
    if (action === "save-tech-pack") {
      const draft = this.techPackDraft;
      if (!draft) {
        this.message = "Nothing to save.";
        this.render();
        return;
      }
      if (this.techPackInputError) {
        this.message = this.techPackInputError;
        this.render();
        return;
      }
      const candidate = this.finalizeSpecEntries(draft);
      let refused: TechPackRecordProblem | null = null;
      await this.run(async () => {
        const loaded = await this.options.workflow.saveActiveTechPack(candidate).catch((error: unknown) => {
          const parsed = parseTechPackRecord(candidate);
          const located = !parsed.ok && (error instanceof Error ? error.message : "") === parsed.error ? this.describeTechPackProblem(candidate) : null;
          if (located) refused = locateTechPackRecordProblem(candidate);
          throw located ? new Error(located) : error;
        });
        this.discardTechPackDraft();
        const revisionNumber = loaded.activeStyle.techPack.revisionNumber;
        this.message = loaded.activeStyle.revisionHeadId === candidate.revisionId
          ? `Nothing changed. The saved version is still r${revisionNumber}.`
          : `Saved as version r${revisionNumber}. Any unsaved design changes are still there.`;
        this.savedSpecification = true;
      }, "Saving the specification…");
      if (refused) this.showRefusedField(refused);
      return;
    }
    if (action === "discard-tech-pack") {
      this.discardTechPackDraft();
      this.message = "Discarded. The saved version is unchanged.";
      this.render();
      return;
    }
    if (action === "begin-tech-pack-review") return this.beginTechPackReview();
    if (action === "approve-tech-pack-review") return this.approveTechPackReview();
    if (action === "freeze-tech-pack-share") return this.freezeTechPackShare();
    if (this.techPackDraft && (action === "export-package" || action === "freeze-outputs")) {
      this.message = action === "export-package"
        ? "Save or discard your specification edits before exporting a backup."
        : "Save or discard your specification edits first.";
      this.render();
      return;
    }
    const mayLeaveT01Draft = action === "import-package" || action === "switch-project" || action === "create"
      || action === "duplicate" || action === "reload" || action === "switch" || action === "restore-revision";
    const combinedConfirmation = action === "switch-project" || action === "reload" || action === "restore-revision";
    if (this.techPackDraft && mayLeaveT01Draft && !combinedConfirmation && !await this.confirmTechPackDraftDiscard()) return;
    if (action === "export-package") return this.exportPackage();
    if (action === "import-package") {
      this.options.host.querySelector<HTMLInputElement>("#project-package-file")?.click();
      return;
    }
    if (action === "compare-revisions") {
      const left = this.options.host.querySelector<HTMLSelectElement>("#revision-left")?.value ?? this.compareLeftId;
      const right = this.options.host.querySelector<HTMLSelectElement>("#revision-right")?.value ?? this.compareRightId;
      try {
        const paths = this.options.workflow.compareStyleRevisions(left, right);
        this.revisionComparison = paths.length ? paths.map((path) => `• ${path}`).join("\n") : "The two versions are the same.";
        this.compareLeftId = left;
        this.compareRightId = right;
      } catch (error) {
        this.revisionComparison = errorMessage(error);
      }
      this.render();
      return;
    }
    if (action === "restore-revision") {
      const revisionId = target?.dataset.revisionId;
      if (!revisionId) {
        this.message = "That version cannot be found. Reload the project.";
        this.render();
        return;
      }
      if (!await this.confirmDraftReplacement("Restore this saved version as a new one?", [
        this.options.hasUnsavedChanges() && "Design",
      ])) return;
      return this.runReplacingEditor(async () => {
        const loaded = await this.options.workflow.restoreStyleRevision(revisionId);
        this.options.onStyleLoaded(loaded, loaded.activeRecovery?.payload ?? null);
        this.discardTechPackDraft();
        this.revisionComparison = "";
        const head = loaded.styleRevisions.find((revision) => revision.revisionId === loaded.activeStyle.revisionHeadId);
        this.message = head ? `Restored as version r${head.revisionNumber}.` : "Restored as a new version.";
      }, "Restoring the saved version…");
    }
    if (action === "freeze-outputs") return this.freezeOutputs();
    if (action === "download-frozen") {
      const manifestId = target?.dataset.manifestId;
      const artifactId = target?.dataset.artifactId;
      if (!manifestId || !artifactId) {
        this.message = "That file cannot be found. Reload the project.";
        this.render();
        return;
      }
      return this.downloadFrozenArtifact(manifestId, artifactId);
    }
    if (action === "switch-project") {
      const selectedId = target?.dataset.projectId ?? this.options.host.querySelector<HTMLSelectElement>("#project-select")?.value;
      if (!selectedId) {
        this.message = "Choose a local project first.";
        this.render();
        return;
      }
      if (selectedId === this.options.workflow.snapshot.project.id) {
        this.message = "That project is already open.";
        this.render();
        return;
      }
      if (!await this.confirmDraftReplacement("Open this local project?", [
        this.options.hasUnsavedChanges() && "Design",
        this.collectionDraftIsDirty() && "Collections",
        this.scenarioDraftIsDirty() && "Scenarios",
        this.brandProfileIsDirty() && "Brand profile and staged artwork",
      ])) return;
      return this.runReplacingEditor(async () => {
        const loaded = await this.options.workflow.switchProject(selectedId);
        this.options.onStyleLoaded(loaded, recoveryPayloadOrNull(loaded));
        this.syncBrandProfileProject(true);
        this.syncCollectionProject(true);
        this.syncScenarioProject(true);
        this.discardTechPackDraft();
        this.projects = await this.options.workflow.repository.listProjects();
        this.message = `Opened ${this.projectLabels(loaded).get(loaded.project.id)}.`;
      }, "Opening project…");
    }
    if (action === "create") {
      const name = this.nameInput().value;
      return this.runReplacingEditor(async () => {
        const loaded = await this.options.workflow.createStyle(name, this.options.getBlankDesign(), "first-run-default");
        this.styleNameDraft = "";
        this.options.onStyleLoaded(loaded, loaded.activeRecovery?.payload ?? null);
        this.discardTechPackDraft();
        this.message = `Created ${loaded.activeStyle.name}.`;
      });
    }
    if (action === "duplicate") {
      const design = this.options.getCurrentDesign();
      if (!design) {
        this.message = "Correct invalid design values before duplicating this style.";
        this.render();
        return;
      }
      const base = `Copy of ${this.options.workflow.snapshot.activeStyle.name}`;
      const name = base.length <= 80 ? base : `${base.slice(0, 74)}…`;
      return this.runReplacingEditor(async () => {
        const loaded = await this.options.workflow.createStyle(name, design, "copied-style");
        this.options.onStyleLoaded(loaded, loaded.activeRecovery?.payload ?? null);
        this.discardTechPackDraft();
        this.message = `Created a copy named ${loaded.activeStyle.name}.`;
      });
    }
    if (action === "rename") {
      const name = this.nameInput().value;
      return this.run(async () => {
        const loaded = await this.options.workflow.renameActiveStyle(name);
        this.styleNameDraft = "";
        this.message = `Renamed style to ${loaded.activeStyle.name}.`;
      });
    }
    if (action === "reload") {
      const hadUnsaved = this.options.hasUnsavedChanges();
      if (!await this.confirmDraftReplacement("Reload this project?", [
        hadUnsaved && "Design",
        this.collectionDraftIsDirty() && "Collections",
        this.scenarioDraftIsDirty() && "Scenarios",
        this.brandProfileIsDirty() && "Brand profile and staged artwork",
      ])) return;
      return this.runReplacingEditor(async () => {
        const loaded = await this.options.workflow.reload();
        this.syncBrandProfileProject(true);
        this.syncCollectionProject(true);
        this.syncScenarioProject(true);
        this.options.onStyleLoaded(loaded, loaded.activeRecovery?.payload ?? null);
        this.discardTechPackDraft();
        this.message = hadUnsaved
          ? `Reloaded ${loaded.activeStyle.name}. The latest stored project version is now loaded.`
          : `Reloaded ${loaded.activeStyle.name}.`;
      });
    }
    if (action !== "switch" && action !== "archive" && action !== "restore") {
      this.message = "That style action is not supported.";
      this.render();
      return;
    }
    if (!styleId) {
      this.message = "The selected style action is missing its style ID.";
      this.render();
      return;
    }
    if (action === "switch") {
      const hadUnsaved = this.options.hasUnsavedChanges();
      return this.runReplacingEditor(async () => {
        const loaded = await this.options.workflow.switchStyle(styleId);
        this.options.onStyleLoaded(loaded, loaded.activeRecovery?.payload ?? null);
        this.discardTechPackDraft();
        this.message = hadUnsaved
          ? `Switched to ${loaded.activeStyle.name}. The previous style's latest stored version remains available.`
          : `Switched to ${loaded.activeStyle.name}.`;
      });
    }
    if (action === "archive") {
      return this.run(async () => {
        const loaded = await this.options.workflow.archiveStyle(styleId);
        this.message = `Archived ${loaded.styles.find((style) => style.id === styleId)?.name ?? "style"}.`;
      });
    }
    if (action === "restore") {
      return this.run(async () => {
        const loaded = await this.options.workflow.restoreStyle(styleId);
        this.message = `Restored ${loaded.styles.find((style) => style.id === styleId)?.name ?? "style"}.`;
      });
    }
  }

  private async freezeOutputs(): Promise<void> {
    if (this.techPackDraft !== null) {
      this.message = "Save or discard your specification edits first.";
      this.render();
      return;
    }
    if (this.options.hasUnsavedChanges()) {
      this.message = "Save your style first.";
      this.render();
      return;
    }
    const { project, activeStyle } = this.options.workflow.snapshot;
    const revisionId = activeStyle.revisionHeadId;
    if (!revisionId || !this.options.canFreezeOutputs?.()) {
      this.message = "The files are not ready. Fix the problems on Check first.";
      this.render();
      return;
    }
    return this.run(async () => {
      const outputSet = await this.options.getFrozenOutputSet?.();
      const current = this.options.workflow.snapshot;
      if (current.project.id !== project.id || current.activeStyle.id !== activeStyle.id
        || current.activeStyle.revisionHeadId !== revisionId) {
        throw new Error("The saved version changed. Keep a copy again.");
      }
      if (this.techPackDraft !== null) {
        throw new Error("Save or discard your specification edits, then keep a copy again.");
      }
      if (this.options.hasUnsavedChanges()) {
        throw new Error("Save your style, then keep a copy again.");
      }
      if (!outputSet || !this.options.canFreezeOutputs?.()) {
        throw new Error("The files are not ready. Fix the problems on Check before keeping a copy again.");
      }
      const manifest = await this.options.workflow.freezeOutputs(
        outputSet.artifacts,
        outputSet.selectedSizes,
        ["Physical fit, formal colorway approval, supplier-specific requirements and factory acceptance are not verified by this digital capture."],
        revisionId,
        {
          schemaVersion: outputSet.schemaVersion,
          approvalRefs: outputSet.approvalRefs,
          gradePlanFreeze: outputSet.gradePlanFreeze,
        },
      );
      this.message = `Copy kept: ${manifest.artifacts.length} files.`;
    }, "Keeping a copy of the files…");
  }

  /** Runs inside the workflow queue, after its awaits and immediately before the write. */
  private assertGuidedReadings(stage: "review" | "share"): () => void {
    return () => {
      const reason = this.options.getGuidedBlocker?.(stage);
      if (reason) throw new Error(stage === "share" ? `No copy was kept. ${reason}` : reason);
    };
  }

  private async beginTechPackReview(): Promise<void> {
    if (this.techPackDraft || this.options.hasUnsavedChanges()) {
      this.message = "Save or discard your edits before starting a review.";
      this.render();
      return;
    }
    const loaded = this.options.workflow.snapshot;
    const revisionId = loaded.activeStyle.revisionHeadId;
    if (!revisionId) {
      this.message = "Save your style before starting a review.";
      this.render();
      return;
    }
    const selectedGroups = new Set([...this.options.host.querySelectorAll<HTMLInputElement>("[data-tech-pack-share-scope]:checked")]
      .map((input) => input.dataset.techPackShareScope));
    const scopeFieldIds = techPackShareScopeGroups(loaded.activeStyle.techPack)
      .filter((group) => selectedGroups.has(group.id)).flatMap((group) => group.fieldIds);
    const actor = this.options.host.querySelector<HTMLInputElement>("#tech-pack-share-actor")?.value ?? "";
    return this.run(async () => {
      const updated = await this.options.workflow.beginActiveTechPackReview(
        actor, scopeFieldIds, revisionId, this.assertGuidedReadings("review"));
      this.options.onStyleLoaded(updated, recoveryPayloadOrNull(updated));
      this.message = `Review started for ${scopeFieldIds.length} fields.`;
    }, "Starting the review…");
  }

  private async approveTechPackReview(): Promise<void> {
    if (this.techPackDraft || this.options.hasUnsavedChanges()) {
      this.message = "Save or discard your edits before approving.";
      this.render();
      return;
    }
    const loaded = this.options.workflow.snapshot;
    const revisionId = loaded.activeStyle.revisionHeadId;
    if (!revisionId) {
      this.message = "Save the style before approving it.";
      this.render();
      return;
    }
    const actor = this.options.host.querySelector<HTMLInputElement>("#tech-pack-share-actor")?.value ?? "";
    return this.run(async () => {
      const updated = await this.options.workflow.approveActiveTechPackReview(
        actor, revisionId, this.assertGuidedReadings("review"));
      this.options.onStyleLoaded(updated, recoveryPayloadOrNull(updated));
      this.message = "Approval recorded.";
    }, "Recording the approval…");
  }

  private async freezeTechPackShare(): Promise<void> {
    if (this.techPackDraft || this.options.hasUnsavedChanges()) {
      this.message = "Save or discard your edits before keeping a copy to share.";
      this.render();
      return;
    }
    const loaded = this.options.workflow.snapshot;
    const revisionId = loaded.activeStyle.revisionHeadId;
    const record = loaded.activeStyle.techPack;
    const callback = this.options.getTechPackShareOutput;
    if (!revisionId || record.approval.state !== "APPROVED" || !callback) {
      this.message = "Approve the current version before keeping a copy to share.";
      this.render();
      return;
    }
    const actor = this.options.host.querySelector<HTMLInputElement>("#tech-pack-share-actor")?.value ?? "";
    await this.run(async () => {
      const output = await callback(revisionId);
      if (!output || output.revisionId !== revisionId) {
        throw new Error("The Tech Pack files do not match the saved version. Reload and try again.");
      }
      const artifacts = output.artifacts.map((artifact) => `${artifact.displayName} (${artifact.bytes.byteLength} bytes)`).join("; ");
      const prompt = `Keep a copy of ${loaded.activeStyle.name} to share?\n\n` +
        `Reviewed fields: ${record.approval.scopeFieldIds.length}\n` +
        `Pack sections: ${output.selectedSections.join(", ")}\n` +
        `Files: ${artifacts}\n\n` +
        `The ZIP and PDF are saved on this device.`;
      if (!await this.confirm(prompt, "Keep copy")) {
        this.message = "Canceled. No copy was kept; the approval stays.";
        return;
      }
      const manifest = await this.options.workflow.freezeTechPackShare(actor, output, this.assertGuidedReadings("share"));
      const latest = this.options.workflow.snapshot;
      this.options.onStyleLoaded(latest, recoveryPayloadOrNull(latest));
      this.message = `Copy kept: ${manifest.artifacts.length} files.`;
    }, "Keeping a copy to share…");
    this.restoreProjectActionFocus("freeze-tech-pack-share");
  }

  private async downloadFrozenArtifact(manifestId: string, artifactId: string): Promise<void> {
    return this.run(async () => {
      const { manifest, artifact } = await this.options.workflow.readFrozenArtifact(manifestId, artifactId);
      const filename = artifact.displayName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").slice(0, 120) || "frozen-output";
      const saved = manifest.schemaVersion === 3
        ? await this.downloadPackage(filename, artifact.bytes)
        : this.options.saveFrozenArtifact
        ? await this.options.saveFrozenArtifact(filename, artifact.bytes, artifact.mediaType)
        : await this.downloadPackage(filename, artifact.bytes);
      this.message = saved ? `Downloaded ${filename}.` : `Download canceled for ${filename}.`;
    }, "Checking the kept file…");
  }

  private packageOptions(signal: AbortSignal) {
    return {
      signal,
      inspectAsset: this.options.inspectPackagedAsset ?? this.options.inspectAsset,
      ...this.options.packageOptions,
      onProgress: (value: ProjectPackageProgress): void => {
        if (value.phase === "commit") this.controller = null;
        const shouldPaint = value.completedBytes >= this.progressPaintedBytes + 1024 * 1024
          || value.completedBytes >= value.totalBytes || value.phase !== this.progressState?.phase;
        this.progressState = value;
        if (shouldPaint) {
          this.progressPaintedBytes = value.completedBytes;
          this.message = progressLabel(value);
          this.render();
        }
      },
    };
  }

  private async exportPackage(): Promise<void> {
    const artworkStore = this.options.artworkStore;
    if (!artworkStore) {
      this.message = "A backup cannot be made or opened because artwork storage is unavailable on this device.";
      this.render();
      return;
    }
    return this.run(async () => {
      const controller = new AbortController();
      this.controller = controller;
      this.progressPaintedBytes = 0;
      this.render();
      const snapshot = await this.options.workflow.repository.readProjectBundle(this.options.workflow.snapshot.project.id);
      if (!snapshot) throw new ProjectPackageError("storage", "The active project disappeared before its backup could be created.");
      const blob = await createProjectPackage(snapshot, artworkStore, this.packageOptions(controller.signal));
      const saved = this.options.savePackage
        ? await this.options.savePackage(projectPackageFilename(snapshot.project.name), blob)
        : await this.downloadPackage(projectPackageFilename(snapshot.project.name), blob);
      this.message = saved ? "Project backup exported." : "Backup export canceled; the project was unchanged.";
    }, "Preparing project backup…");
  }

  private async importPackage(file: File): Promise<void> {
    const artworkStore = this.options.artworkStore;
    if (!artworkStore) {
      this.message = "A backup cannot be made or opened because artwork storage is unavailable on this device.";
      this.render();
      return;
    }
    await this.runReplacingEditor(async () => {
      const controller = new AbortController();
      this.controller = controller;
      this.progressPaintedBytes = 0;
      this.render();
      if (file.size > 256 * 1024 * 1024) throw new ProjectPackageError("limit-exceeded", "Project backup must be no larger than 256 MiB.");
      const archive = await readProjectPackage(file, this.packageOptions(controller.signal));
      const options = this.packageOptions(controller.signal);
      const initialResult = await importProjectPackage(
        this.options.workflow.repository, artworkStore, archive, false, options,
      );
      let result: Exclude<typeof initialResult, { readonly status: "copy-required" }>;
      if (initialResult.status === "copy-required") {
        const existing = this.projectLabels(this.options.workflow.snapshot).get(archive.manifest.project.id);
        const existingContext = existing ? `\n\nAlready on this device: ${existing}.` : "";
        if (!await this.confirm(initialResult.reason + existingContext + "\n\nImport this backup as a separate copy?", "Import separate copy")) {
          this.message = "Project backup import canceled; local data was unchanged.";
          return;
        }
        result = await importProjectPackage(
          this.options.workflow.repository, artworkStore, archive, true, options,
        );
      } else {
        result = initialResult;
      }
      if (result.status === "already-imported") {
        this.message = `This project backup was already imported on ${new Date(result.receipt.importedAt).toLocaleString()}.`;
        this.projects = await this.options.workflow.repository.listProjects();
        return;
      }
      const loaded = await this.options.workflow.reload();
      this.options.onStyleLoaded(loaded, recoveryPayloadOrNull(loaded));
      this.discardTechPackDraft();
      this.projects = await this.options.workflow.repository.listProjects();
      const label = this.projectLabels(loaded).get(loaded.project.id);
      this.message = result.importedAsCopy
        ? `Imported a separate copy: ${label}.`
        : `Imported project: ${label}.`;
    }, "Checking project backup…");
    this.restoreProjectActionFocus("import-package");
  }

  private async downloadPackage(filename: string, blob: Blob): Promise<boolean> {
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      return true;
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    }
  }

  private confirmDraftReplacement(message: string, drafts: readonly (string | false)[]): boolean | Promise<boolean> {
    const areas = [...drafts, this.techPackDraft !== null && "Specification"].filter(Boolean);
    return areas.length === 0 || this.confirm(message + "\n\nUnsaved changes to discard: " + areas.join(", ")
      + ". Cancel keeps your drafts open. Your saved versions stay available.");
  }

  private whenConfirmed(message: string, proceed: () => void): void {
    const result = this.confirm(message);
    if (typeof result === "boolean") { if (result) proceed(); }
    else void result.then((accepted) => { if (accepted) proceed(); });
  }

  private restoreProjectActionFocus(action: ProjectAction): void {
    // The operation ran with the workspace inert and replaced its original trigger.
    const target = this.options.host.querySelector<HTMLButtonElement>('[data-project-action="' + action + '"]');
    if (!target || target.disabled) return;
    openEnclosingDetails(target);
    target.focus({ preventScroll: true });
  }

  private confirm(message: string, accept?: string): boolean | Promise<boolean> {
    if (!this.options.confirm) return false;
    return accept ? this.options.confirm(message, accept) : this.options.confirm(message);
  }
}
