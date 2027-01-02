/** Strict, local-only .zip backup format for versioned project/style bundles. */
import { Zip, ZipPassThrough, Unzip, UnzipPassThrough } from "fflate";
import { inspectArtworkFile, type InspectedArtworkFile } from "../surface/artwork-file";
import {
  createLocalArtworkAssetId,
  isLocalArtworkAssetId,
  type ArtworkAssetStore,
  type StoredArtworkAsset,
} from "../surface/artwork-store";
import {
  createFieldObservationRecord,
  parseFieldObservationRecord,
  remapFieldObservationStyleId,
  type FieldObservationRecord,
} from "./field-provenance";
import {
  parseGradePlanRecord,
  type GradePlanRecord,
} from "./grade-plan";
import {
  createStyleRevision,
  reidentifyStyleRevisionForCopy,
  FROZEN_ARTIFACT_LIMIT,
  FROZEN_TECH_PACK_ARTIFACT_LIMIT,
  FROZEN_ARTIFACT_IDS,
  FROZEN_VNECK_BAND_ARTIFACT_IDS,
  jcsSha256Hex,
  parseFrozenOutputManifestRecord,
  parseStyleRevisionRecord,
  verifyFrozenOutputManifest,
  verifyFrozenOutputManifestMetadata,
  verifyStyleRevision,
  styleRevisionDesignMatches,
  type FrozenOutputManifestRecord,
  type RevisionManifestArtifact,
  type StyleRevisionRecord,
} from "./style-revisions";
import { ARTWORK_CATALOG } from "../surface/artwork-library/catalog";
import {
  BRAND_PROFILE_PROJECT_RECORD_VERSION,
  COLLECTION_PROJECT_RECORD_VERSION,
  SCENARIO_PROJECT_RECORD_VERSION,
  CUSTOM_STYLE_RECORD_VERSION,
  isCustomOneSizeStyle,
  parseMeasurementCaptureRecord,
  parseProjectRecord,
  parseRecoveryRecord,
  parseStyleRecord,
  projectCollections,
  validateProjectBundle,
  type MeasurementCaptureRecord,
  type ProjectRecord,
  type RecoveryRecord,
  type StyleRecord,
} from "./project-records";
import { resolveCollectionSourceStatuses } from "./collection-source-validation";
import type { BrandProfileRecord } from "./brand-profile-records";
import type { ScenarioDraftScope } from "./scenario-records";
import { bindTechPackToRevision, techPackRevisionContent, type TechPackRecord } from "./tech-pack-records";
import { sampleRoundsMatchStyleHistory } from "./tech-pack-sample-qa-records";
import {
  type ImportProjectBundleOutcome,
  type ProjectBundleSnapshot,
  type ProjectImportReceipt,
  type ProjectRepository,
} from "./project-repository";

export const PROJECT_PACKAGE_FORMAT = "infinidrip-project";
/** Written for every package without G03 capture sessions, byte-for-byte as before. */
export const PROJECT_PACKAGE_VERSION = 3;
/** Written only when at least one style has a saved G03 capture session. */
export const PROJECT_PACKAGE_CAPTURE_VERSION = 4;
/** Written only when at least one style is a schema-v5 custom one-size style.
 * It has the v4 key set; its capture list is always present and may be empty. */
export const PROJECT_PACKAGE_CUSTOM_STYLE_VERSION = 5;
/** Written only when at least one custom one-size style has a saved G03 grade plan.
 * It has the v5 key set plus an exact gradePlans list; its capture list is always
 * present and non-empty because every plan requires its matching capture. */
export const PROJECT_PACKAGE_GRADE_PLAN_VERSION = 6;
/** Written for every package containing a project Brand Profile. */
export const PROJECT_PACKAGE_BRAND_PROFILE_VERSION = 7;
/** Written for every project carrying the persisted collection graph. */
export const PROJECT_PACKAGE_COLLECTION_VERSION = 8;
/** Written for project schema v5, which adds editable user scenarios. */
export const PROJECT_PACKAGE_SCENARIO_VERSION = 9;
export const PROJECT_PACKAGE_MAX_BYTES = 256 * 1024 * 1024;
export const PROJECT_PACKAGE_MAX_CONTENT_BYTES = 256 * 1024 * 1024;
export const PROJECT_PACKAGE_MAX_ASSETS = 128;
export const PROJECT_PACKAGE_MAX_MANIFEST_BYTES = 32 * 1024 * 1024;
export const PROJECT_PACKAGE_MAX_FROZEN_MANIFESTS = 256;
export const PROJECT_PACKAGE_MAX_FROZEN_ARTIFACTS = PROJECT_PACKAGE_MAX_FROZEN_MANIFESTS
  * Math.max(FROZEN_ARTIFACT_IDS.length, FROZEN_VNECK_BAND_ARTIFACT_IDS.length);
export const PROJECT_PACKAGE_MAX_ZIP_ENTRIES = PROJECT_PACKAGE_MAX_ASSETS + PROJECT_PACKAGE_MAX_FROZEN_ARTIFACTS + 1;
const ZIP_EOCD_BYTES = 22;
const ZIP_EOCD_MAX_COMMENT = 0xffff;
const ZIP_LOCAL_HEADER_BYTES = 30;
const ZIP_CENTRAL_HEADER_BYTES = 46;
const ZIP_DATA_DESCRIPTOR_BYTES = 16;
const hasOwn = (value: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(value, key);
const ASSET_MIME_BY_SUFFIX = Object.freeze({
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
} as const);

export type ProjectPackageErrorCode =
  | "cancelled"
  | "invalid-package"
  | "limit-exceeded"
  | "missing-asset"
  | "conflict"
  | "storage"
  | "quota-exceeded"
  | "transaction";

export class ProjectPackageError extends Error {
  readonly code: ProjectPackageErrorCode;

  constructor(code: ProjectPackageErrorCode, message: string) {
    super(message);
    this.name = "ProjectPackageError";
    this.code = code;
  }
}

export interface ProjectPackageProgress {
  readonly phase: "prepare" | "write" | "validate" | "stage" | "commit";
  readonly completedBytes: number;
  readonly totalBytes: number;
}

export interface ProjectPackageOptions {
  readonly crypto?: Crypto;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: ProjectPackageProgress) => void;
  readonly now?: () => string;
  readonly idFactory?: () => string;
  readonly revisionIdFactory?: () => string;
  readonly inspectAsset?: (file: File) => Promise<InspectedArtworkFile>;
}

export interface ProjectPackageAssetRecord {
  readonly assetId: string;
  readonly path: string;
  readonly name: string;
  readonly mimeType: keyof typeof ASSET_MIME_BY_SUFFIX;
  readonly byteLength: number;
  readonly sha256: string;
  /** Existing placement source labels are preserved verbatim; no rights claim is inferred. */
  readonly attribution: readonly string[];
}

export interface ProjectPackageManifest {
  readonly format: typeof PROJECT_PACKAGE_FORMAT;
  readonly packageVersion: 1 | 2 | typeof PROJECT_PACKAGE_VERSION | typeof PROJECT_PACKAGE_CAPTURE_VERSION
    | typeof PROJECT_PACKAGE_CUSTOM_STYLE_VERSION | typeof PROJECT_PACKAGE_GRADE_PLAN_VERSION
    | typeof PROJECT_PACKAGE_BRAND_PROFILE_VERSION | typeof PROJECT_PACKAGE_COLLECTION_VERSION
    | typeof PROJECT_PACKAGE_SCENARIO_VERSION;
  readonly packageSha256: string;
  readonly project: ProjectRecord;
  readonly styles: readonly StyleRecord[];
  readonly recoveries: readonly RecoveryRecord[];
  readonly fieldObservations: readonly FieldObservationRecord[];
  readonly styleRevisions: readonly StyleRevisionRecord[];
  readonly exportManifests: readonly ProjectPackageFrozenManifest[];
  readonly assets: readonly ProjectPackageAssetRecord[];
  /** Present in v4–v8; required with each custom style's matching capture in v5+. */
  readonly measurementCaptures?: readonly MeasurementCaptureRecord[];
  /** Present in v6–v8; every entry names a custom one-size style in this project. */
  readonly gradePlans?: readonly GradePlanRecord[];
}

export interface ProjectPackageFrozenArtifact extends Omit<RevisionManifestArtifact, "bytes"> {
  readonly archivePath: string;
}

/** JSON-only metadata; exact bytes live in separately hashed ZIP members. */
export interface ProjectPackageFrozenManifest extends Omit<FrozenOutputManifestRecord, "artifacts"> {
  readonly artifacts: readonly ProjectPackageFrozenArtifact[];
}

export interface ProjectPackageEntry {
  readonly path: string;
  readonly localOffset: number;
  readonly dataOffset: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly crc32: number;
  readonly spanEnd: number;
}

export interface ProjectPackageArchive {
  readonly blob: Blob;
  readonly manifest: ProjectPackageManifest;
  readonly entries: ReadonlyMap<string, ProjectPackageEntry>;
  readonly frozenManifests: readonly FrozenOutputManifestRecord[];
  readonly packageSha256: string;
}

export type ProjectPackageImportOutcome =
  | { readonly status: "imported"; readonly projectId: string; readonly importedAsCopy: boolean }
  | { readonly status: "already-imported"; readonly receipt: ProjectImportReceipt }
  | { readonly status: "copy-required"; readonly reason: string };
type ProjectPackageImportedOutcome = Exclude<ProjectPackageImportOutcome, { readonly status: "copy-required" }>;
type ConfirmProjectPackageImport = (copyReason: string | null) => boolean | Promise<boolean>;
type ConfirmedProjectPackageOutcome = ProjectPackageImportedOutcome | { readonly status: "canceled" };

function progress(options: ProjectPackageOptions, phase: ProjectPackageProgress["phase"], completedBytes: number, totalBytes: number): void {
  checkCancelled(options.signal);
  options.onProgress?.({ phase, completedBytes, totalBytes });
  checkCancelled(options.signal);
}

function blobPart(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ProjectPackageError("cancelled", "Project package operation was canceled; no project records were changed.");
}

function subtleCrypto(options: ProjectPackageOptions): SubtleCrypto {
  const subtle = (options.crypto ?? globalThis.crypto)?.subtle;
  if (!subtle) throw new ProjectPackageError("storage", "SHA-256 is unavailable in this app context.");
  return subtle;
}

async function sha256(bytes: Uint8Array, options: ProjectPackageOptions): Promise<string> {
  const directBuffer = bytes.buffer;
  let input: ArrayBuffer;
  if (directBuffer instanceof ArrayBuffer && bytes.byteOffset === 0 && bytes.byteLength === directBuffer.byteLength) {
    input = directBuffer;
  } else {
    input = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(input).set(bytes);
  }
  const digest = await subtleCrypto(options).digest("SHA-256", input);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(",")}}`;
}

function exactObject(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => hasOwn(value, key));
}

function mimeForAssetId(assetId: string): ProjectPackageAssetRecord["mimeType"] | null {
  const suffix = assetId.slice(assetId.lastIndexOf("-") + 1) as keyof typeof ASSET_MIME_BY_SUFFIX;
  return hasOwn(ASSET_MIME_BY_SUFFIX, suffix) ? suffix : null;
}

function assetRefs(styles: readonly StyleRecord[]): Map<string, Set<string>> {
  const refs = new Map<string, Set<string>>();
  for (const style of styles) {
    for (const surface of Object.values(style.design.surface)) {
      for (const placement of surface.placements as readonly import("../surface/placement").ArtworkPlacement[]) {
        const assetId = placement.assetId;
        if (!assetId || !isLocalArtworkAssetId(assetId)) continue;
        const labels = refs.get(assetId) ?? new Set<string>();
        labels.add(placement.sourceName);
        refs.set(assetId, labels);
      }
    }
  }
  return refs;
}

function addDesignAssetRefs(refs: Map<string, Set<string>>, design: StyleRecord["design"], revisionId: string): void {
  for (const surface of Object.values(design.surface)) {
    for (const placement of surface.placements as readonly import("../surface/placement").ArtworkPlacement[]) {
      const assetId = placement.assetId;
      if (!assetId || !isLocalArtworkAssetId(assetId)) continue;
      const labels = refs.get(assetId) ?? new Set<string>();
      labels.add(`revision:${revisionId}`);
      refs.set(assetId, labels);
    }
  }
}

function historyAssetRefs(styles: readonly StyleRecord[], revisions: readonly StyleRevisionRecord[]): Map<string, Set<string>> {
  const refs = assetRefs(styles);
  for (const revision of revisions) addDesignAssetRefs(refs, revision.payload.design, revision.revisionId);
  return refs;
}

function projectAssetRefs(
  project: ProjectRecord,
  styles: readonly StyleRecord[],
  revisions: readonly StyleRevisionRecord[],
): Map<string, Set<string>> {
  const refs = historyAssetRefs(styles, revisions);
  const brandProfile = project.schemaVersion === BRAND_PROFILE_PROJECT_RECORD_VERSION
    ? project.brandProfile
    : project.schemaVersion === COLLECTION_PROJECT_RECORD_VERSION || project.schemaVersion === SCENARIO_PROJECT_RECORD_VERSION
      ? project.brandProfile : null;
  if (brandProfile) {
    for (const assetId of brandProfile.artworkAssetIds) {
      if (!refs.has(assetId)) refs.set(assetId, new Set());
    }
  }
  return refs;
}

export function projectPackageReferencedAssetCount(
  project: ProjectRecord,
  styles: readonly StyleRecord[],
  revisions: readonly StyleRevisionRecord[],
  brandProfile: BrandProfileRecord,
): number {
  const projectedProject: ProjectRecord = {
    ...project,
    schemaVersion: BRAND_PROFILE_PROJECT_RECORD_VERSION,
    brandProfile,
  } as ProjectRecord;
  return projectAssetRefs(projectedProject, styles, revisions).size;
}

function frozenArchivePath(manifestId: string, artifactPath: string): string {
  const filename = artifactPath.slice("artifacts/".length);
  if (!/^[a-z0-9][a-z0-9-]{0,63}\.[a-z0-9]{1,8}$/.test(filename)) {
    throw new ProjectPackageError("invalid-package", "Frozen output path is not a supported artifact filename.");
  }
  return `frozen/${manifestId}/${filename}`;
}

function packageFrozenManifest(record: FrozenOutputManifestRecord): ProjectPackageFrozenManifest {
  return {
    ...record,
    artifacts: record.artifacts.map(({ bytes: _bytes, ...artifact }) => ({
      ...artifact,
      archivePath: frozenArchivePath(record.manifestId, artifact.path),
    })),
  };
}

async function normalizeSnapshotHistory(
  snapshot: ProjectBundleSnapshot,
  artworkStore: ArtworkAssetStore,
  options: ProjectPackageOptions,
): Promise<{ styles: StyleRecord[]; revisions: StyleRevisionRecord[]; manifests: FrozenOutputManifestRecord[] }> {
  const idFactory = options.revisionIdFactory ?? freshUuid;
  const usedIds = new Set<string>();
  const revisions = [...(snapshot.styleRevisions ?? [])];
  const manifests = [...(snapshot.exportManifests ?? [])];
  const styles = [...snapshot.styles];
  for (const id of [snapshot.project.id, ...styles.map((style) => style.id)]) usedIds.add(id.toLowerCase());
  const observations = new Map((snapshot.fieldObservations ?? styles.map((style) =>
    createFieldObservationRecord(style, style.updatedAt, "existing-local-style"))).map((record) => [record.styleId, record]));
  if (projectAssetRefs(snapshot.project, styles, revisions).size > PROJECT_PACKAGE_MAX_ASSETS) {
    throw new ProjectPackageError("limit-exceeded", `A package can contain at most ${PROJECT_PACKAGE_MAX_ASSETS} referenced artwork files.`);
  }
  subtleCrypto(options);
  if (revisions.some((revision) => !styles.some((style) => style.id === revision.styleId))) {
    throw new ProjectPackageError("invalid-package", "A style revision references a style outside this project.");
  }
  for (const revision of revisions) {
    if (!parseStyleRevisionRecord(revision) || !await verifyStyleRevision(revision, options.crypto)) {
      throw new ProjectPackageError("invalid-package", `Style revision ${revision.revisionId} failed integrity validation.`);
    }
    usedIds.add(revision.revisionId.toLowerCase());
  }
  for (const manifest of manifests) {
    if (!parseFrozenOutputManifestRecord(manifest) || !await verifyFrozenOutputManifest(manifest, options.crypto)) {
      throw new ProjectPackageError("invalid-package", `Frozen output manifest ${manifest.manifestId} failed integrity validation.`);
    }
    usedIds.add(manifest.manifestId.toLowerCase());
  }
  for (let index = 0; index < styles.length; index += 1) {
    const style = styles[index]!;
    const history = revisions.filter((revision) => revision.styleId === style.id).sort((a, b) => a.revisionNumber - b.revisionNumber);
    if (history.length > 0) {
      const head = history[history.length - 1]!;
      if (!style.revisionHeadId || head.revisionId !== style.revisionHeadId
        || history[0]?.parentRevisionId !== null || history[0]?.revisionNumber !== 1
        || history.some((revision, at) => revision.revisionNumber !== at + 1
          || revision.parentRevisionId !== (at === 0 ? null : history[at - 1]!.revisionId))
        || !styleRevisionDesignMatches(head, style.design)
        || (head.payload.payloadVersion === 2
          && canonical(techPackRevisionContent(head.payload.techPack))
            !== canonical(techPackRevisionContent(style.techPack)))) {
        throw new ProjectPackageError("invalid-package", `Style ${style.id} does not point to the latest immutable revision.`);
      }
      continue;
    }
    if (style.revisionHeadId !== null) {
      throw new ProjectPackageError("invalid-package", `Style ${style.id} has a revision head but no included history.`);
    }
    const revisionId = uniqueUuid(idFactory, usedIds);
    const techPack = bindTechPackToRevision(style.techPack, revisionId, 1, style.updatedAt);
    const fieldObservations = observations.get(style.id);
    if (!fieldObservations) throw new ProjectPackageError("invalid-package", `Style ${style.id} has no field-history baseline.`);
    const references = new Set<string>();
    for (const surface of Object.values(style.design.surface)) {
      for (const placement of surface.placements as readonly import("../surface/placement").ArtworkPlacement[]) {
        if (placement.assetId) references.add(placement.assetId);
      }
    }
    const artwork = [];
    for (const assetId of [...references].sort()) {
      if (!isLocalArtworkAssetId(assetId)) {
        const bundled = ARTWORK_CATALOG.find((record) => record.assetId === assetId);
        if (!bundled) throw new ProjectPackageError("invalid-package", `Baseline revision artwork ${assetId} is not available in the local catalog.`);
        artwork.push({ assetId, mimeType: bundled.image.mimeType, byteLength: bundled.image.byteLength, sha256: bundled.image.sha256 });
        continue;
      }
      const asset = await artworkStore.get(assetId);
      if (!asset) throw new ProjectPackageError("missing-asset", `Baseline revision artwork ${assetId} disappeared from local storage during backup preparation.`);
      artwork.push({ assetId, mimeType: asset.mimeType, byteLength: asset.blob.size, sha256: await hashBlob(asset.blob, options) });
    }
    revisions.push(await createStyleRevision({
      styleId: style.id,
      revisionId,
      parentRevisionId: null,
      revisionNumber: 1,
      createdAt: style.updatedAt,
      design: style.design,
      fieldObservations,
      artwork,
      techPack,
    }, options.crypto));
    styles[index] = { ...style, revisionHeadId: revisionId, techPack };
  }
  if (manifests.length > PROJECT_PACKAGE_MAX_FROZEN_MANIFESTS) {
    throw new ProjectPackageError("limit-exceeded", `A package can include at most ${PROJECT_PACKAGE_MAX_FROZEN_MANIFESTS} frozen output captures.`);
  }
  const revisionById = new Map(revisions.map((revision) => [revision.revisionId, revision]));
  for (const manifest of manifests) {
    const revision = revisionById.get(manifest.revisionId);
    if (!revision || revision.styleId !== manifest.styleId
      || revision.revisionContentDigest !== manifest.payload.revisionContentDigest) {
      throw new ProjectPackageError("invalid-package", `Frozen output manifest ${manifest.manifestId} does not match an included immutable revision.`);
    }
  }
  return { styles, revisions, manifests };
}

/** Strictly validates capture sessions and their single style/recipe ownership inside one project. */
function packageMeasurementCaptures(
  values: readonly unknown[],
  project: ProjectRecord,
): MeasurementCaptureRecord[] {
  const records: MeasurementCaptureRecord[] = [];
  for (const value of values) {
    const parsed = parseMeasurementCaptureRecord(value);
    if (!parsed.ok) throw new ProjectPackageError("invalid-package", parsed.error);
    const record = parsed.value;
    if (record.projectId !== project.id || !project.styleIds.includes(record.styleId)) {
      throw new ProjectPackageError("invalid-package", "A measurement capture session references a style outside this project.");
    }
    if (records.some((item) => item.styleId === record.styleId && item.recipeId === record.recipeId)) {
      throw new ProjectPackageError("invalid-package", "A style has more than one capture session for the same recipe.");
    }
    records.push(record);
  }
  return records.sort((left, right) => left.styleId.localeCompare(right.styleId) || left.recipeId.localeCompare(right.recipeId));
}

/** True when a backup must use package v5. Custom styles are strictly parsed and
 * a size marker on any other style schema is rejected, never dropped. */
function snapshotHasCustomStyles(styles: readonly StyleRecord[]): boolean {
  let custom = false;
  for (const style of styles) {
    const raw = style as unknown as Record<string, unknown>;
    if (raw.schemaVersion !== CUSTOM_STYLE_RECORD_VERSION) {
      if (hasOwn(raw, "sizeMode")) {
        throw new ProjectPackageError("invalid-package", "Only style schema v5 custom one-size records may declare a size mode.");
      }
      continue;
    }
    const parsed = parseStyleRecord(style);
    if (!parsed.ok) throw new ProjectPackageError("invalid-package", parsed.error);
    custom = true;
  }
  return custom;
}

/** Every custom style must travel with its original selected/draft capture source. */
function requireCustomStyleCaptures(
  styles: readonly StyleRecord[],
  captures: readonly MeasurementCaptureRecord[],
): void {
  for (const style of styles) {
    if (!isCustomOneSizeStyle(style)) continue;
    if (!captures.some((capture) => capture.styleId === style.id
      && capture.projectId === style.projectId && capture.recipeId === style.recipeId)) {
      throw new ProjectPackageError("invalid-package", "A custom one-size style requires its matching measurement capture session.");
    }
  }
}

/** Strictly validates grade plans against their project, custom one-size style,
 * matching capture revision, and matching immutable revision head. Custom
 * one-size outputs remain withheld until approval, so this helper never enables
 * exports; it only proves the portable plan binding. */
function packageGradePlans(
  values: readonly unknown[],
  project: ProjectRecord,
  styles: readonly StyleRecord[],
  captures: readonly MeasurementCaptureRecord[],
): GradePlanRecord[] {
  const records: GradePlanRecord[] = [];
  const stylesById = new Map(styles.map((style) => [style.id, style]));
  for (const value of values) {
    const parsed = parseGradePlanRecord(value);
    if (!parsed.ok) throw new ProjectPackageError("invalid-package", parsed.errors.join("; "));
    const record = parsed.value;
    if (record.projectId !== project.id || !project.styleIds.includes(record.styleId)) {
      throw new ProjectPackageError("invalid-package", "A grade plan references a style outside this project.");
    }
    if (records.some((item) => item.styleId === record.styleId && item.recipeId === record.recipeId)) {
      throw new ProjectPackageError("invalid-package", "A style has more than one grade plan for the same recipe.");
    }
    // validateProjectBundle already proves every project style ID has a style
    // row, so a missing lookup here means the bundle itself is inconsistent.
    const style = stylesById.get(record.styleId)!;
    if (!isCustomOneSizeStyle(style)) {
      throw new ProjectPackageError("invalid-package", "Grade plans are supported only for custom one-size styles.");
    }
    if (style.recipeId !== record.recipeId) {
      throw new ProjectPackageError("invalid-package", "Grade-plan recipe must match its style recipe.");
    }
    if (style.revisionHeadId !== record.revisionHeadId) {
      throw new ProjectPackageError("invalid-package", "The grade plan names a different revision head than the saved style; refresh the grade-plan base before saving.");
    }
    const capture = captures.find((item) => item.styleId === record.styleId && item.recipeId === record.recipeId);
    if (!capture) {
      throw new ProjectPackageError("invalid-package", "A grade plan requires its matching measurement capture session.");
    }
    if (capture.revision !== record.captureRevision) {
      throw new ProjectPackageError("invalid-package", "The grade plan names a different capture revision than the saved session; refresh the grade-plan base before saving.");
    }
    records.push(record);
  }
  return records.sort((left, right) => left.styleId.localeCompare(right.styleId)
    || left.recipeId.localeCompare(right.recipeId));
}

function safeAssetMetadata(asset: StoredArtworkAsset): void {
  const suffix = mimeForAssetId(asset.assetId);
  if (!isLocalArtworkAssetId(asset.assetId) || suffix === null || ASSET_MIME_BY_SUFFIX[suffix] !== asset.mimeType
    || typeof asset.name !== "string" || asset.name.length < 1 || asset.name.length > 180
    || /[\\/\u0000-\u001f\u007f]/.test(asset.name) || asset.blob.size <= 0
    || asset.blob.size > 10 * 1024 * 1024 || asset.blob.type !== asset.mimeType
    || (asset.mimeType === "image/svg+xml" && asset.blob.size > 2 * 1024 * 1024)) {
    throw new ProjectPackageError("invalid-package", "A referenced artwork record has invalid metadata or exceeds its existing file limit.");
  }
}

function concat(chunks: readonly Uint8Array[], length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function throwZipError(error: unknown): never {
  if (error instanceof ProjectPackageError) throw error;
  throw new ProjectPackageError("invalid-package", error instanceof Error ? error.message : "ZIP processing failed.");
}

async function hashBlob(
  blob: Blob,
  options: ProjectPackageOptions,
  maxBytes = 10 * 1024 * 1024,
  limitMessage = "Artwork files must be 10 MiB or smaller.",
): Promise<string> {
  if (blob.size > maxBytes) throw new ProjectPackageError("limit-exceeded", limitMessage);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return sha256(bytes, options);
}

/** Streams each artwork file into the capped, uncompressed ZIP package writer. */
export async function createProjectPackage(
  snapshot: ProjectBundleSnapshot,
  artworkStore: ArtworkAssetStore,
  options: ProjectPackageOptions = {},
): Promise<Blob> {
  const customStyles = snapshotHasCustomStyles(snapshot.styles);
  const history = await normalizeSnapshotHistory(snapshot, artworkStore, options);
  const collectionSources = resolveCollectionSourceStatuses(snapshot.project, history.styles, history.revisions);
  if (!collectionSources.ok) throw new ProjectPackageError("invalid-package", collectionSources.error);
  const measurementCaptures = packageMeasurementCaptures(snapshot.measurementCaptures ?? [], snapshot.project);
  const gradePlans = packageGradePlans(snapshot.gradePlans ?? [], snapshot.project, history.styles, measurementCaptures);
  requireCustomStyleCaptures(history.styles, measurementCaptures);
  const hasCollections = snapshot.project.schemaVersion === COLLECTION_PROJECT_RECORD_VERSION
    || snapshot.project.schemaVersion === SCENARIO_PROJECT_RECORD_VERSION;
  const hasScenarios = snapshot.project.schemaVersion === SCENARIO_PROJECT_RECORD_VERSION;
  const hasBrandProfile = snapshot.project.schemaVersion === BRAND_PROFILE_PROJECT_RECORD_VERSION
    || (hasCollections && snapshot.project.brandProfile !== null);
  const packageVersion = hasScenarios ? PROJECT_PACKAGE_SCENARIO_VERSION
    : hasCollections ? PROJECT_PACKAGE_COLLECTION_VERSION
    : hasBrandProfile ? PROJECT_PACKAGE_BRAND_PROFILE_VERSION
    : gradePlans.length > 0 ? PROJECT_PACKAGE_GRADE_PLAN_VERSION
    : customStyles ? PROJECT_PACKAGE_CUSTOM_STYLE_VERSION
    : measurementCaptures.length > 0 ? PROJECT_PACKAGE_CAPTURE_VERSION : PROJECT_PACKAGE_VERSION;
  const refs = projectAssetRefs(snapshot.project, history.styles, history.revisions);
  const assetRecords: ProjectPackageAssetRecord[] = [];
  const sourceAssets: StoredArtworkAsset[] = [];
  let assetBytes = 0;
  const referenced = [...refs.keys()].sort();
  for (const assetId of referenced) {
    checkCancelled(options.signal);
    const asset = await artworkStore.get(assetId);
    if (!asset) {
      const profile = snapshot.project.schemaVersion === BRAND_PROFILE_PROJECT_RECORD_VERSION
        ? snapshot.project.brandProfile
        : snapshot.project.schemaVersion === COLLECTION_PROJECT_RECORD_VERSION
          || snapshot.project.schemaVersion === SCENARIO_PROJECT_RECORD_VERSION ? snapshot.project.brandProfile : null;
      const profileIndex = profile?.artworkAssetIds.indexOf(assetId) ?? -1;
      const reference = profileIndex >= 0 ? `brandProfile.artworkAssetIds[${profileIndex}] (${assetId})` : `artwork ${assetId}`;
      throw new ProjectPackageError("missing-asset", `Project backup is blocked because ${reference} disappeared from local storage during backup creation.`);
    }
    safeAssetMetadata(asset);
    assetBytes += asset.blob.size;
    if (assetBytes > PROJECT_PACKAGE_MAX_CONTENT_BYTES) {
      throw new ProjectPackageError("limit-exceeded", "Referenced artwork exceeds the 256 MiB uncompressed project-package limit.");
    }
    sourceAssets.push(asset);
  }
  let completed = 0;
  for (const asset of sourceAssets) {
    checkCancelled(options.signal);
    const assetSha = await hashBlob(asset.blob, options);
    const suffix = mimeForAssetId(asset.assetId)!;
    assetRecords.push({
      assetId: asset.assetId,
      path: `assets/${asset.assetId}`,
      name: asset.name,
      mimeType: suffix,
      byteLength: asset.blob.size,
      sha256: assetSha,
      attribution: [...refs.get(asset.assetId)!].sort(),
    });
    completed += asset.blob.size;
    progress(options, "prepare", completed, assetBytes);
  }

  const packageManifests = history.manifests.map(packageFrozenManifest);
  const frozenArtifacts = history.manifests.flatMap((record) => record.artifacts.map((artifact) => ({
    path: frozenArchivePath(record.manifestId, artifact.path),
    blob: artifact.bytes,
    byteLength: artifact.byteLength,
    sha256: artifact.sha256,
    name: artifact.displayName,
    limit: record.schemaVersion === 3
      || (record.schemaVersion === 4 && artifact.artifactId === "selected-size-vneck-band-tech-pack-pdf")
      ? FROZEN_TECH_PACK_ARTIFACT_LIMIT
      : FROZEN_ARTIFACT_LIMIT,
  })));
  for (const artifact of frozenArtifacts) {
    if (artifact.blob.size !== artifact.byteLength
      || await hashBlob(artifact.blob, options, artifact.limit,
        artifact.limit === FROZEN_TECH_PACK_ARTIFACT_LIMIT
          ? "Frozen Tech Pack artifacts must be 128 MiB or smaller."
          : "Frozen outputs must be 32 MiB or smaller.") !== artifact.sha256) {
      throw new ProjectPackageError("invalid-package", `Frozen output ${artifact.name} changed during backup creation.`);
    }
    assetBytes += artifact.byteLength;
    if (assetBytes > PROJECT_PACKAGE_MAX_CONTENT_BYTES) {
      throw new ProjectPackageError("limit-exceeded", "Project records, artwork and frozen outputs exceed the 256 MiB uncompressed package limit.");
    }
  }
  // Versions 1–6 retain their established exact key sets and digest inputs.
  // Versions 7–9 carry both optional-feature arrays; v9's scenarios are inside project.
  const body: Omit<ProjectPackageManifest, "packageSha256"> = {
    format: PROJECT_PACKAGE_FORMAT,
    packageVersion,
    project: snapshot.project,
    styles: history.styles,
    recoveries: snapshot.recoveries,
    fieldObservations: snapshot.fieldObservations ?? snapshot.styles.map((style) =>
      createFieldObservationRecord(style, style.updatedAt, "existing-local-style")),
    styleRevisions: history.revisions,
    exportManifests: packageManifests,
    assets: assetRecords,
    ...(packageVersion !== PROJECT_PACKAGE_VERSION ? { measurementCaptures } : {}),
    ...(packageVersion === PROJECT_PACKAGE_GRADE_PLAN_VERSION
      || packageVersion === PROJECT_PACKAGE_BRAND_PROFILE_VERSION
      || packageVersion === PROJECT_PACKAGE_COLLECTION_VERSION
      || packageVersion === PROJECT_PACKAGE_SCENARIO_VERSION ? { gradePlans } : {}),
  };
  const packageSha256 = await sha256(new TextEncoder().encode(canonical(body)), options);
  const manifest: ProjectPackageManifest = { ...body, packageSha256 };
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
  if (manifestBytes.byteLength > PROJECT_PACKAGE_MAX_MANIFEST_BYTES) {
    throw new ProjectPackageError("limit-exceeded", "Project manifest exceeds the 1 MiB package limit.");
  }
  const contentBytes = assetBytes;
  if (contentBytes + manifestBytes.byteLength > PROJECT_PACKAGE_MAX_CONTENT_BYTES) {
    throw new ProjectPackageError("limit-exceeded", "Project package content exceeds the 256 MiB uncompressed limit.");
  }
  const parts: BlobPart[] = [];
  let archiveBytes = 0;
  let writeCompleted = 0;
  let failure: ProjectPackageError | null = null;
  let resolveZip!: (archive: Blob) => void;
  let rejectZip!: (error: ProjectPackageError) => void;
  const result = new Promise<Blob>((resolve, reject) => { resolveZip = resolve; rejectZip = reject; });
  let zip!: Zip;
  zip = new Zip((error, chunk, final) => {
    if (failure) return;
    if (error) {
      failure = new ProjectPackageError("invalid-package", error.message);
      rejectZip(failure);
      return;
    }
    if (chunk.byteLength > 0) {
      archiveBytes += chunk.byteLength;
      if (archiveBytes > PROJECT_PACKAGE_MAX_BYTES) {
        failure = new ProjectPackageError("limit-exceeded", "Generated project backup exceeds the 256 MiB archive limit.");
        zip.terminate();
        rejectZip(failure);
        return;
      }
      parts.push(chunk);
    }
    if (final) resolveZip(new Blob(parts, { type: "application/zip" }));
  });

  try {
    const manifestFile = new ZipPassThrough("manifest.json");
    zip.add(manifestFile);
    manifestFile.push(manifestBytes, true);
    writeCompleted = manifestBytes.byteLength;
    progress(options, "write", writeCompleted, manifestBytes.byteLength + contentBytes);
    for (const record of assetRecords) {
      checkCancelled(options.signal);
      const asset = await artworkStore.get(record.assetId);
      if (!asset) throw new ProjectPackageError("missing-asset", `Artwork ${record.assetId} disappeared during backup creation.`);
      safeAssetMetadata(asset);
      if (asset.blob.size !== record.byteLength || await hashBlob(asset.blob, options) !== record.sha256) {
        throw new ProjectPackageError("invalid-package", `Artwork ${record.assetId} changed during backup creation; retry the backup.`);
      }
      const file = new ZipPassThrough(record.path);
      zip.add(file);
      let length = 0;
      const reader = asset.blob.stream().getReader();
      try {
        while (true) {
          checkCancelled(options.signal);
          const next = await reader.read();
          if (next.done) break;
          const chunk = next.value;
          length += chunk.byteLength;
          file.push(chunk);
          writeCompleted += chunk.byteLength;
          progress(options, "write", writeCompleted, manifestBytes.byteLength + contentBytes);
        }
        file.push(new Uint8Array(0), true);
      } finally {
        reader.releaseLock();
      }
      if (length !== record.byteLength) {
        throw new ProjectPackageError("invalid-package", `Artwork ${record.assetId} changed during backup creation; retry the backup.`);
      }
    }
    for (const artifact of frozenArtifacts) {
      checkCancelled(options.signal);
      const file = new ZipPassThrough(artifact.path);
      zip.add(file);
      let length = 0;
      const reader = artifact.blob.stream().getReader();
      try {
        while (true) {
          checkCancelled(options.signal);
          const next = await reader.read();
          if (next.done) break;
          const chunk = next.value;
          length += chunk.byteLength;
          file.push(chunk);
          writeCompleted += chunk.byteLength;
          progress(options, "write", writeCompleted, manifestBytes.byteLength + contentBytes);
        }
        file.push(new Uint8Array(0), true);
      } finally {
        reader.releaseLock();
      }
      if (length !== artifact.byteLength) {
        throw new ProjectPackageError("invalid-package", `Frozen output ${artifact.name} changed during backup creation.`);
      }
    }
    zip.end();
    return await result;
  } catch (error) {
    const packageError = error instanceof ProjectPackageError ? error
      : new ProjectPackageError("invalid-package", error instanceof Error ? error.message : "ZIP processing failed.");
    failure = packageError;
    zip.terminate();
    rejectZip(packageError);
    await result.catch(() => undefined);
    throw packageError;
  }
}

function findEocd(bytes: Uint8Array, absoluteStart: number): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = bytes.length - ZIP_EOCD_BYTES; offset >= Math.max(0, bytes.length - ZIP_EOCD_BYTES - ZIP_EOCD_MAX_COMMENT); offset -= 1) {
    if (view.getUint32(offset, true) !== 0x06054b50) continue;
    const commentLength = view.getUint16(offset + 20, true);
    if (offset + ZIP_EOCD_BYTES + commentLength === bytes.length) return absoluteStart + offset;
  }
  throw new ProjectPackageError("invalid-package", "The selected file is not a complete supported ZIP project package.");
}

function asciiName(bytes: Uint8Array): string {
  if (bytes.some((byte) => byte > 0x7f)) throw new ProjectPackageError("invalid-package", "Package entry names must be safe ASCII paths.");
  return String.fromCharCode(...bytes);
}

async function preflightZip(blob: Blob): Promise<Map<string, ProjectPackageEntry>> {
  if (blob.size > PROJECT_PACKAGE_MAX_BYTES) {
    throw new ProjectPackageError("limit-exceeded", "Project backup must be a ZIP archive no larger than 256 MiB.");
  }
  // Too short to be a ZIP at all is a wrong file, not a big one.
  if (blob.size < ZIP_EOCD_BYTES) {
    throw new ProjectPackageError("invalid-package", "The selected file is not a complete supported ZIP project package.");
  }
  const tailStart = Math.max(0, blob.size - ZIP_EOCD_BYTES - ZIP_EOCD_MAX_COMMENT);
  const tail = new Uint8Array(await blob.slice(tailStart).arrayBuffer());
  const eocdOffset = findEocd(tail, tailStart);
  const eocdInTail = eocdOffset - tailStart;
  const end = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  const disk = end.getUint16(eocdInTail + 4, true);
  const directoryDisk = end.getUint16(eocdInTail + 6, true);
  const diskCount = end.getUint16(eocdInTail + 8, true);
  const count = end.getUint16(eocdInTail + 10, true);
  const directoryBytes = end.getUint32(eocdInTail + 12, true);
  const directoryOffset = end.getUint32(eocdInTail + 16, true);
  const commentLength = end.getUint16(eocdInTail + 20, true);
  if (disk !== 0 || directoryDisk !== 0 || diskCount !== count || count < 1
    || count > PROJECT_PACKAGE_MAX_ZIP_ENTRIES || count === 0xffff
    || directoryBytes === 0xffffffff || directoryOffset === 0xffffffff
    || commentLength !== 0 || directoryBytes > PROJECT_PACKAGE_MAX_MANIFEST_BYTES
    || directoryOffset + directoryBytes !== eocdOffset) {
    throw new ProjectPackageError("invalid-package", "ZIP uses multiple disks, ZIP64, comments, or inconsistent directory limits.");
  }
  const directory = new Uint8Array(await blob.slice(directoryOffset, directoryOffset + directoryBytes).arrayBuffer());
  const view = new DataView(directory.buffer, directory.byteOffset, directory.byteLength);
  const entries = new Map<string, ProjectPackageEntry>();
  let position = 0;
  let expectedLocalOffset = 0;
  for (let index = 0; index < count; index += 1) {
    if (position + ZIP_CENTRAL_HEADER_BYTES > directory.byteLength || view.getUint32(position, true) !== 0x02014b50) {
      throw new ProjectPackageError("invalid-package", "ZIP central directory is truncated or malformed.");
    }
    const versionNeeded = view.getUint16(position + 6, true);
    const flags = view.getUint16(position + 8, true);
    const method = view.getUint16(position + 10, true);
    const crc = view.getUint32(position + 16, true);
    const compressedSize = view.getUint32(position + 20, true);
    const uncompressedSize = view.getUint32(position + 24, true);
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentSize = view.getUint16(position + 32, true);
    const startDisk = view.getUint16(position + 34, true);
    const internalAttributes = view.getUint16(position + 36, true);
    const externalAttributes = view.getUint32(position + 38, true);
    const localOffset = view.getUint32(position + 42, true);
    const fullLength = ZIP_CENTRAL_HEADER_BYTES + nameLength + extraLength + commentSize;
    if (position + fullLength > directory.byteLength || versionNeeded > 20 || flags !== 0x0008 || method !== 0
      || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff
      || compressedSize !== uncompressedSize || startDisk !== 0 || internalAttributes !== 0 || externalAttributes !== 0
      || nameLength < 1 || nameLength > 220 || extraLength !== 0 || commentSize !== 0
      || localOffset !== expectedLocalOffset) {
      throw new ProjectPackageError("invalid-package", "ZIP entry uses an unsupported feature or exceeds a strict package boundary.");
    }
    const path = asciiName(directory.subarray(position + ZIP_CENTRAL_HEADER_BYTES, position + ZIP_CENTRAL_HEADER_BYTES + nameLength));
    if (entries.has(path)) throw new ProjectPackageError("invalid-package", `ZIP contains duplicate entry ${path}.`);
    const localBytes = new Uint8Array(await blob.slice(localOffset, localOffset + ZIP_LOCAL_HEADER_BYTES + nameLength).arrayBuffer());
    if (localBytes.byteLength !== ZIP_LOCAL_HEADER_BYTES + nameLength) {
      throw new ProjectPackageError("invalid-package", `ZIP local header for ${path} is truncated.`);
    }
    const local = new DataView(localBytes.buffer, localBytes.byteOffset, localBytes.byteLength);
    if (local.getUint32(0, true) !== 0x04034b50 || local.getUint16(6, true) !== flags
      || local.getUint16(8, true) !== method || local.getUint32(14, true) !== 0
      || local.getUint32(18, true) !== 0 || local.getUint32(22, true) !== 0
      || local.getUint16(26, true) !== nameLength || local.getUint16(28, true) !== 0
      || asciiName(localBytes.subarray(ZIP_LOCAL_HEADER_BYTES)) !== path) {
      throw new ProjectPackageError("invalid-package", `ZIP local header for ${path} does not match its directory record.`);
    }
    const dataOffset = localOffset + ZIP_LOCAL_HEADER_BYTES + nameLength;
    const descriptorOffset = dataOffset + compressedSize;
    const descriptor = new Uint8Array(await blob.slice(descriptorOffset, descriptorOffset + ZIP_DATA_DESCRIPTOR_BYTES).arrayBuffer());
    if (descriptor.byteLength !== ZIP_DATA_DESCRIPTOR_BYTES) throw new ProjectPackageError("invalid-package", `ZIP data descriptor for ${path} is truncated.`);
    const descriptorView = new DataView(descriptor.buffer, descriptor.byteOffset, descriptor.byteLength);
    if (descriptorView.getUint32(0, true) !== 0x08074b50 || descriptorView.getUint32(4, true) !== crc
      || descriptorView.getUint32(8, true) !== compressedSize || descriptorView.getUint32(12, true) !== uncompressedSize) {
      throw new ProjectPackageError("invalid-package", `ZIP data descriptor for ${path} is inconsistent.`);
    }
    const spanEnd = descriptorOffset + ZIP_DATA_DESCRIPTOR_BYTES;
    if (spanEnd > directoryOffset) throw new ProjectPackageError("invalid-package", `ZIP entry ${path} overlaps the central directory.`);
    entries.set(path, { path, localOffset, dataOffset, compressedSize, uncompressedSize, crc32: crc, spanEnd });
    expectedLocalOffset = spanEnd;
    position += fullLength;
  }
  if (position !== directory.byteLength || expectedLocalOffset !== directoryOffset || !entries.has("manifest.json")) {
    throw new ProjectPackageError("invalid-package", "ZIP contains unlisted bytes, unsupported entries, or no leading manifest.");
  }
  const ordered = [...entries.values()];
  if (ordered[0]?.path !== "manifest.json") throw new ProjectPackageError("invalid-package", "The package manifest must be the first ZIP entry.");
  for (const entry of ordered.slice(1)) {
    if (!/^assets\/local-[0-9a-f]{32}-(?:png|jpg|webp|svg)$/i.test(entry.path)
      && !/^frozen\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[a-z0-9][a-z0-9-]{0,63}\.[a-z0-9]{1,8}$/i.test(entry.path)) {
      throw new ProjectPackageError("invalid-package", `ZIP entry path ${entry.path} is not a supported local artwork or frozen-output path.`);
    }
  }
  return entries;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < table.length; index += 1) {
    let crc = index;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
    table[index] = crc >>> 0;
  }
  return table;
})();

function updateCrc32(crc: number, bytes: Uint8Array): number {
  let current = crc;
  for (const byte of bytes) current = CRC_TABLE[(current ^ byte) & 0xff]! ^ (current >>> 8);
  return current >>> 0;
}

async function inflateStoredEntry(
  blob: Blob,
  entry: ProjectPackageEntry,
  options: ProjectPackageOptions,
  phase: "validate" | "stage",
  completedBefore: number,
  total: number,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  let crc = 0xffffffff;
  let fileCount = 0;
  let outputFailure: Error | null = null;
  let settled = false;
  let finish!: () => void;
  let fail!: (error: Error) => void;
  const completed = new Promise<void>((resolve, reject) => {
    finish = () => { if (!settled) { settled = true; resolve(); } };
    fail = (error) => { if (!settled) { settled = true; reject(error); } };
  });
  void completed.catch(() => undefined);
  const unzip = new Unzip((file) => {
    fileCount += 1;
    if (fileCount !== 1 || file.name !== entry.path || file.compression !== 0) {
      outputFailure = new Error("ZIP streaming reader found an unexpected member or compression method.");
      fail(outputFailure);
      return;
    }
    file.ondata = (error, chunk, final) => {
      if (error) {
        outputFailure = error;
        fail(error);
        return;
      }
      if (chunk.byteLength > 0) {
        length += chunk.byteLength;
        if (length > entry.uncompressedSize || length > PROJECT_PACKAGE_MAX_CONTENT_BYTES) {
          outputFailure = new Error("ZIP entry expands beyond its declared size.");
          fail(outputFailure);
          return;
        }
        crc = updateCrc32(crc, chunk);
        chunks.push(chunk.slice());
        progress(options, phase, completedBefore + length, total);
      }
      if (final) finish();
    };
    file.start();
  });
  unzip.register(UnzipPassThrough);
  try {
    const reader = blob.slice(entry.localOffset, entry.spanEnd).stream().getReader();
    try {
      while (true) {
        checkCancelled(options.signal);
        const chunk = await reader.read();
        if (chunk.done) {
          unzip.push(new Uint8Array(0), true);
          if (fileCount === 0 && !settled) fail(new Error("ZIP streaming reader found no file for the selected entry."));
          break;
        }
        unzip.push(chunk.value, false);
      }
    } finally {
      reader.releaseLock();
    }
    await completed;
  } catch (error) {
    throwZipError(outputFailure ?? error);
  }
  if (fileCount !== 1 || length !== entry.uncompressedSize || ((crc ^ 0xffffffff) >>> 0) !== entry.crc32) {
    throw new ProjectPackageError("invalid-package", `ZIP entry ${entry.path} failed its size or CRC check.`);
  }
  return concat(chunks, length);
}

function parsePackageFrozenManifest(value: unknown): ProjectPackageFrozenManifest {
  if (typeof value !== "object" || value === null || Array.isArray(value)
    || !Array.isArray((value as Record<string, unknown>).artifacts)) {
    throw new ProjectPackageError("invalid-package", "Frozen output manifest metadata is malformed.");
  }
  const raw = value as Record<string, unknown>;
  const rawArtifacts = raw.artifacts as unknown[];
  const artifacts = rawArtifacts.map((entry) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      throw new ProjectPackageError("invalid-package", "Frozen output artifact metadata is malformed.");
    }
    const artifact = entry as Record<string, unknown>;
    if (typeof artifact.byteLength !== "number" || !Number.isSafeInteger(artifact.byteLength)
      || artifact.byteLength < 1 || typeof artifact.path !== "string"
      || typeof raw.manifestId !== "string" || artifact.archivePath !== frozenArchivePath(raw.manifestId, artifact.path)) {
      throw new ProjectPackageError("invalid-package", "Frozen output archive paths or byte limits are invalid.");
    }
    return {
      artifactId: artifact.artifactId,
      path: artifact.path,
      displayName: artifact.displayName,
      mediaType: artifact.mediaType,
      byteLength: artifact.byteLength,
      sha256: artifact.sha256,
      bytes: metadataOnlyBlob(artifact.byteLength),
    };
  });
  const parsed = parseFrozenOutputManifestRecord({ ...raw, artifacts });
  if (!parsed) throw new ProjectPackageError("invalid-package", "Frozen output manifest metadata failed strict validation.");
  return { ...parsed, artifacts: rawArtifacts as ProjectPackageFrozenArtifact[] };
}

function metadataOnlyBlob(size: number): Blob {
  const placeholder = Object.create(Blob.prototype) as Blob;
  Object.defineProperty(placeholder, "size", { value: size, enumerable: true });
  return placeholder;
}

function validateManifestShape(value: unknown): ProjectPackageManifest {
  const version = typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>).packageVersion : undefined;
  const historyKeys = ["format", "packageVersion", "packageSha256", "project", "styles", "recoveries", "fieldObservations", "styleRevisions", "exportManifests", "assets"];
  const expectedKeys = version === 1
    ? ["format", "packageVersion", "packageSha256", "project", "styles", "recoveries", "assets"]
    : version === 2
      ? ["format", "packageVersion", "packageSha256", "project", "styles", "recoveries", "fieldObservations", "assets"]
      : version === PROJECT_PACKAGE_CAPTURE_VERSION || version === PROJECT_PACKAGE_CUSTOM_STYLE_VERSION
        ? [...historyKeys, "measurementCaptures"]
        : version === PROJECT_PACKAGE_GRADE_PLAN_VERSION
          ? [...historyKeys, "measurementCaptures", "gradePlans"]
          : version === PROJECT_PACKAGE_BRAND_PROFILE_VERSION || version === PROJECT_PACKAGE_COLLECTION_VERSION
            || version === PROJECT_PACKAGE_SCENARIO_VERSION
            ? [...historyKeys, "measurementCaptures", "gradePlans"] : historyKeys;
  if (!exactObject(value, expectedKeys)
    || value.format !== PROJECT_PACKAGE_FORMAT
    || (value.packageVersion !== 1 && value.packageVersion !== 2 && value.packageVersion !== PROJECT_PACKAGE_VERSION
      && value.packageVersion !== PROJECT_PACKAGE_CAPTURE_VERSION && value.packageVersion !== PROJECT_PACKAGE_CUSTOM_STYLE_VERSION
      && value.packageVersion !== PROJECT_PACKAGE_GRADE_PLAN_VERSION
      && value.packageVersion !== PROJECT_PACKAGE_BRAND_PROFILE_VERSION
      && value.packageVersion !== PROJECT_PACKAGE_COLLECTION_VERSION
      && value.packageVersion !== PROJECT_PACKAGE_SCENARIO_VERSION)
    || typeof value.packageSha256 !== "string" || !/^[0-9a-f]{64}$/.test(value.packageSha256)
    || !Array.isArray(value.styles) || !Array.isArray(value.recoveries) || !Array.isArray(value.assets)
    || (value.packageVersion >= 2 && !Array.isArray(value.fieldObservations))
    || (value.packageVersion >= PROJECT_PACKAGE_VERSION && (!Array.isArray(value.styleRevisions) || !Array.isArray(value.exportManifests)))
    || (value.packageVersion >= PROJECT_PACKAGE_CAPTURE_VERSION && !Array.isArray(value.measurementCaptures))
    || (value.packageVersion === PROJECT_PACKAGE_CAPTURE_VERSION && (value.measurementCaptures as unknown[]).length === 0)
    || (value.packageVersion >= PROJECT_PACKAGE_GRADE_PLAN_VERSION && !Array.isArray(value.gradePlans))
    || (value.packageVersion === PROJECT_PACKAGE_GRADE_PLAN_VERSION && (value.gradePlans as unknown[]).length === 0)) {
    throw new ProjectPackageError("invalid-package", "Project package manifest is incomplete, unknown, or unsupported.");
  }
  const project = parseProjectRecord(value.project);
  if (!project.ok) throw new ProjectPackageError("invalid-package", project.error);
  const expectedProjectVersion = value.packageVersion === PROJECT_PACKAGE_BRAND_PROFILE_VERSION
    ? BRAND_PROFILE_PROJECT_RECORD_VERSION
    : value.packageVersion === PROJECT_PACKAGE_COLLECTION_VERSION ? COLLECTION_PROJECT_RECORD_VERSION
      : value.packageVersion === PROJECT_PACKAGE_SCENARIO_VERSION ? SCENARIO_PROJECT_RECORD_VERSION : 2;
  if (project.value.schemaVersion !== expectedProjectVersion) {
    throw new ProjectPackageError("invalid-package", value.packageVersion === PROJECT_PACKAGE_SCENARIO_VERSION
      ? "Package v9 requires a schema-v5 scenario project record."
      : value.packageVersion === PROJECT_PACKAGE_COLLECTION_VERSION
        ? "Package v8 requires a collection project record; older package versions cannot carry one."
      : value.packageVersion === PROJECT_PACKAGE_BRAND_PROFILE_VERSION
        ? "Package v7 requires a Brand Profile project record; profileless package versions cannot carry one."
        : "Profileless package versions require a schema-v2 project record.");
  }
  const styles = value.styles.map((style) => {
    // Package v1 predates semantic edit documents. Its style record used the
    // prior v2 design shape even when its style schema marker was 3, so map
    // that exact legacy package case through the existing v2 upgrader.
    const legacyV1Style = value.packageVersion === 1
      && typeof style === "object" && style !== null && !Array.isArray(style)
      && (style as Record<string, unknown>).schemaVersion === 3
      && typeof (style as Record<string, unknown>).design === "object"
      && (style as Record<string, unknown>).design !== null
      && !Object.prototype.hasOwnProperty.call((style as Record<string, unknown>).design, "semanticEdits");
    const parsed = parseStyleRecord(legacyV1Style
      ? { ...(style as Record<string, unknown>), schemaVersion: 2 }
      : style);
    if (!parsed.ok) throw new ProjectPackageError("invalid-package", parsed.error);
    return parsed.value;
  });
  const bundle = validateProjectBundle(project.value, styles);
  if (!bundle.ok) throw new ProjectPackageError("invalid-package", bundle.error);
  // Package v5 exists only to carry custom one-size styles; earlier versions never may.
  // Package v6 exists only to carry grade plans for those custom styles.
  const customStyles = bundle.value.styles.some(isCustomOneSizeStyle);
  if (customStyles && value.packageVersion !== PROJECT_PACKAGE_CUSTOM_STYLE_VERSION
    && value.packageVersion !== PROJECT_PACKAGE_GRADE_PLAN_VERSION
    && value.packageVersion !== PROJECT_PACKAGE_BRAND_PROFILE_VERSION
    && value.packageVersion !== PROJECT_PACKAGE_COLLECTION_VERSION
    && value.packageVersion !== PROJECT_PACKAGE_SCENARIO_VERSION) {
    throw new ProjectPackageError("invalid-package", "Custom one-size styles require project package version 5 or later.");
  }
  if (!customStyles && value.packageVersion === PROJECT_PACKAGE_CUSTOM_STYLE_VERSION) {
    throw new ProjectPackageError("invalid-package", "Project package version 5 must contain a custom one-size style.");
  }
  if (!customStyles && value.packageVersion === PROJECT_PACKAGE_GRADE_PLAN_VERSION) {
    throw new ProjectPackageError("invalid-package", "Project package version 6 must contain a custom one-size style.");
  }
  const styleIds = new Set(styles.map((style) => style.id));
  const suppliedFieldObservations = Array.isArray(value.fieldObservations) ? value.fieldObservations : [];
  const recoveries = value.recoveries.map((recovery) => {
    const parsed = parseRecoveryRecord(recovery);
    if (!parsed.ok) throw new ProjectPackageError("invalid-package", parsed.error);
    if (!styleIds.has(parsed.value.styleId)) throw new ProjectPackageError("invalid-package", "Recovery data must reference a style in this project.");
    return parsed.value;
  });
  if (new Set(recoveries.map((recovery) => recovery.styleId)).size !== recoveries.length) {
    throw new ProjectPackageError("invalid-package", "Manifest has multiple recovery records for one style.");
  }
  const fieldObservations: FieldObservationRecord[] = value.packageVersion === 1
    ? bundle.value.styles.map((style) => createFieldObservationRecord(style, style.updatedAt, "package-v1"))
    : suppliedFieldObservations.map((record) => {
      const parsed = parseFieldObservationRecord(record);
      if (!parsed.ok) throw new ProjectPackageError("invalid-package", parsed.error);
      if (!styleIds.has(parsed.value.styleId)) {
        throw new ProjectPackageError("invalid-package", "Field history must reference a style in this project.");
      }
      return parsed.value;
    });
  if (fieldObservations.length !== styles.length
    || new Set(fieldObservations.map((record) => record.styleId)).size !== fieldObservations.length
    || styles.some((style) => !fieldObservations.some((record) => record.styleId === style.id))) {
    throw new ProjectPackageError("invalid-package", "Every style must have exactly one source-aware field history record.");
  }
  const suppliedRevisions = Array.isArray(value.styleRevisions) ? value.styleRevisions : [];
  const styleRevisions: StyleRevisionRecord[] = value.packageVersion < 3 ? [] : suppliedRevisions.map((revision: unknown) => {
    const parsed = parseStyleRevisionRecord(revision);
    if (!parsed || !styleIds.has(parsed.styleId)) {
      throw new ProjectPackageError("invalid-package", "A style revision is malformed or references a style outside this project.");
    }
    return parsed;
  });
  if (new Set(styleRevisions.map((revision) => revision.revisionId)).size !== styleRevisions.length) {
    throw new ProjectPackageError("invalid-package", "Package style revision IDs are duplicated.");
  }
  for (const style of styles) {
    const history = styleRevisions.filter((revision) => revision.styleId === style.id)
      .sort((left, right) => left.revisionNumber - right.revisionNumber);
    if (history.length === 0) {
      if (value.packageVersion >= 3 || style.revisionHeadId !== null) {
        throw new ProjectPackageError("invalid-package", `Style ${style.id} is missing its immutable revision history.`);
      }
      continue;
    }
    if (history[0]!.revisionNumber !== 1 || history[0]!.parentRevisionId !== null
      || history.some((revision, index) => revision.revisionNumber !== index + 1
        || revision.parentRevisionId !== (index === 0 ? null : history[index - 1]!.revisionId))
      || style.revisionHeadId !== history[history.length - 1]!.revisionId) {
      throw new ProjectPackageError("invalid-package", `Style ${style.id} revision history is not a complete parent-linked chain.`);
    }
  }
  for (const style of styles) {
    if (style.techPack.revisionId === null) continue;
    const revision = styleRevisions.find((candidate) => candidate.revisionId === style.techPack.revisionId);
    if (!revision || revision.styleId !== style.id || revision.revisionNumber !== style.techPack.revisionNumber) {
      throw new ProjectPackageError("invalid-package", `Style ${style.id} T01 record references a missing or mismatched style revision.`);
    }
  }
  for (const style of styles) {
    const history = styleRevisions.filter((revision) => revision.styleId === style.id)
      .sort((left, right) => left.revisionNumber - right.revisionNumber);
    if (style.techPack.pomData !== undefined
      && !sampleRoundsMatchStyleHistory(style.id, style.techPack.pomData, history)) {
      throw new ProjectPackageError("invalid-package", "Style sample/QA round targets another style or a missing revision.");
    }
    for (const revision of history) {
      if (revision.payload.payloadVersion === 2 && revision.payload.techPack.pomData !== undefined
        && !sampleRoundsMatchStyleHistory(style.id, revision.payload.techPack.pomData, history)) {
        throw new ProjectPackageError("invalid-package", "Historical sample/QA round targets another style or a missing revision.");
      }
    }
    const head = history[history.length - 1];
    if (head?.payload.payloadVersion === 2
      && (!styleRevisionDesignMatches(head, style.design)
        || canonical(techPackRevisionContent(head.payload.techPack))
          !== canonical(techPackRevisionContent(style.techPack)))) {
      throw new ProjectPackageError("invalid-package", `Style ${style.id} does not match its payload-v2 revision head.`);
    }
  }
  const collectionSources = resolveCollectionSourceStatuses(project.value, bundle.value.styles, styleRevisions);
  if (!collectionSources.ok) throw new ProjectPackageError("invalid-package", collectionSources.error);
  const suppliedManifests = Array.isArray(value.exportManifests) ? value.exportManifests : [];
  const exportManifests: ProjectPackageFrozenManifest[] = value.packageVersion < 3 ? [] : suppliedManifests.map(parsePackageFrozenManifest);
  if (exportManifests.length > PROJECT_PACKAGE_MAX_FROZEN_MANIFESTS) {
    throw new ProjectPackageError("limit-exceeded", "Package contains too many frozen output captures or artifacts.");
  }
  const revisionIds = new Set(styleRevisions.map((revision) => revision.revisionId));
  if (exportManifests.some((manifest) => !styleIds.has(manifest.styleId) || !revisionIds.has(manifest.revisionId))) {
    throw new ProjectPackageError("invalid-package", "A frozen output capture references a missing style or revision.");
  }
  if (value.assets.length > PROJECT_PACKAGE_MAX_ASSETS) {
    throw new ProjectPackageError("limit-exceeded", `A package can contain at most ${PROJECT_PACKAGE_MAX_ASSETS} artwork files.`);
  }
  const assets = value.assets.map((asset): ProjectPackageAssetRecord => {
    const keys = ["assetId", "path", "name", "mimeType", "byteLength", "sha256", "attribution"];
    if (!exactObject(asset, keys) || typeof asset.assetId !== "string" || !isLocalArtworkAssetId(asset.assetId)
      || typeof asset.path !== "string" || asset.path !== `assets/${asset.assetId}`
      || typeof asset.name !== "string" || asset.name.length < 1 || asset.name.length > 180
      || /[\\/\u0000-\u001f\u007f]/.test(asset.name)
      || typeof asset.mimeType !== "string" || !hasOwn(ASSET_MIME_BY_SUFFIX, asset.mimeType)
      || mimeForAssetId(asset.assetId) !== asset.mimeType
      || typeof asset.byteLength !== "number" || !Number.isSafeInteger(asset.byteLength) || asset.byteLength < 1
      || asset.byteLength > 10 * 1024 * 1024 || (asset.mimeType === "svg" && asset.byteLength > 2 * 1024 * 1024)
      || typeof asset.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(asset.sha256)
      || !Array.isArray(asset.attribution) || !asset.attribution.every((label) => typeof label === "string")) {
      throw new ProjectPackageError("invalid-package", "Project package asset metadata is malformed or exceeds the local artwork limits.");
    }
    if (new Set(asset.attribution).size !== asset.attribution.length) {
      throw new ProjectPackageError("invalid-package", "Project package asset attribution labels are duplicated.");
    }
    return asset as unknown as ProjectPackageAssetRecord;
  });
  if (new Set(assets.map((asset) => asset.assetId)).size !== assets.length) {
    throw new ProjectPackageError("invalid-package", "Project package asset IDs are duplicated.");
  }
  const refs = projectAssetRefs(project.value, styles, styleRevisions);
  const brandProfile = project.value.schemaVersion === BRAND_PROFILE_PROJECT_RECORD_VERSION
    ? project.value.brandProfile
    : project.value.schemaVersion === COLLECTION_PROJECT_RECORD_VERSION
      || project.value.schemaVersion === SCENARIO_PROJECT_RECORD_VERSION ? project.value.brandProfile : null;
  if (brandProfile) {
    for (const [index, assetId] of brandProfile.artworkAssetIds.entries()) {
      if (!assets.some((asset) => asset.assetId === assetId)) {
        throw new ProjectPackageError("invalid-package", `brandProfile.artworkAssetIds[${index}] references artwork missing from the package.`);
      }
    }
  }
  if (refs.size !== assets.length) throw new ProjectPackageError("invalid-package", "Manifest artwork does not exactly match the current and historical local artwork references.");
  for (const asset of assets) {
    const labels = [...(refs.get(asset.assetId) ?? [])].sort();
    if (JSON.stringify(labels) !== JSON.stringify([...asset.attribution].sort())) {
      throw new ProjectPackageError("invalid-package", `Attribution labels for ${asset.assetId} do not match the saved placements.`);
    }
  }
  const measurementCaptures = value.packageVersion >= PROJECT_PACKAGE_CAPTURE_VERSION
    ? packageMeasurementCaptures(value.measurementCaptures as unknown[], project.value)
    : [];
  const gradePlans = value.packageVersion >= PROJECT_PACKAGE_GRADE_PLAN_VERSION
    ? packageGradePlans(value.gradePlans as unknown[], project.value, bundle.value.styles, measurementCaptures)
    : [];
  requireCustomStyleCaptures(bundle.value.styles, measurementCaptures);
  return {
    format: PROJECT_PACKAGE_FORMAT,
    packageVersion: value.packageVersion as ProjectPackageManifest["packageVersion"],
    packageSha256: value.packageSha256,
    project: project.value,
    styles: bundle.value.styles,
    recoveries,
    fieldObservations,
    styleRevisions,
    exportManifests,
    assets,
    ...(value.packageVersion >= PROJECT_PACKAGE_CAPTURE_VERSION ? { measurementCaptures } : {}),
    ...(value.packageVersion >= PROJECT_PACKAGE_GRADE_PLAN_VERSION ? { gradePlans } : {}),
  };
}

export async function readProjectPackage(
  blob: Blob,
  options: ProjectPackageOptions = {},
): Promise<ProjectPackageArchive> {
  const entries = await preflightZip(blob);
  const manifestEntry = entries.get("manifest.json")!;
  if (manifestEntry.uncompressedSize > PROJECT_PACKAGE_MAX_MANIFEST_BYTES) {
    throw new ProjectPackageError("limit-exceeded", "Project package manifest exceeds the 32 MiB limit.");
  }
  const manifestBytes = await inflateStoredEntry(blob, manifestEntry, options, "validate", 0, manifestEntry.uncompressedSize);
  let parsed: unknown;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(manifestBytes);
    parsed = JSON.parse(text);
  } catch {
    throw new ProjectPackageError("invalid-package", "Project package manifest is not valid UTF-8 JSON.");
  }
  const manifest = validateManifestShape(parsed);
  const expectedEntries = new Map<string, number>();
  for (const asset of manifest.assets) expectedEntries.set(asset.path, asset.byteLength);
  for (const frozen of manifest.exportManifests) {
    for (const artifact of frozen.artifacts) expectedEntries.set(artifact.archivePath, artifact.byteLength);
  }
  if (entries.size !== expectedEntries.size + 1) throw new ProjectPackageError("invalid-package", "ZIP files and manifest asset entries do not match exactly.");
  // Preflight pins the manifest first. Its exact count, unique paths, and this
  // membership/length pass prove every expected member exists.
  for (const entry of [...entries.values()].slice(1)) {
    const expectedLength = expectedEntries.get(entry.path);
    if (expectedLength === undefined || entry.uncompressedSize !== expectedLength) {
      throw new ProjectPackageError("invalid-package", `ZIP member ${entry.path} does not match its manifest record.`);
    }
  }
  const rawManifest = parsed as Record<string, unknown>;
  const packageSha256 = rawManifest.packageSha256 as string;
  const { packageSha256: _digest, ...body } = rawManifest;
  const actualDigest = await sha256(new TextEncoder().encode(canonical(body)), options);
  if (actualDigest !== packageSha256) throw new ProjectPackageError("invalid-package", "Project package manifest SHA-256 does not match its contents.");
  for (const revision of manifest.styleRevisions) {
    if (!await verifyStyleRevision(revision, options.crypto)) {
      throw new ProjectPackageError("invalid-package", `Style revision ${revision.revisionId} failed its content digest.`);
    }
  }
  const frozenManifests: FrozenOutputManifestRecord[] = [];
  for (const metadata of manifest.exportManifests) {
    const artifacts: RevisionManifestArtifact[] = [];
    for (const artifact of metadata.artifacts) {
      const entry = entries.get(artifact.archivePath)!;
      // Exact member-set validation above proves this lookup exists.
      const bytes = await inflateStoredEntry(blob, entry, options, "validate", 0, entry.uncompressedSize);
      if (bytes.byteLength !== artifact.byteLength || await sha256(bytes, options) !== artifact.sha256) {
        throw new ProjectPackageError("invalid-package", `Frozen output ${artifact.artifactId} failed its byte digest.`);
      }
      artifacts.push({
        artifactId: artifact.artifactId,
        path: artifact.path,
        displayName: artifact.displayName,
        mediaType: artifact.mediaType,
        byteLength: artifact.byteLength,
        sha256: artifact.sha256,
        bytes: new Blob([blobPart(bytes)], { type: artifact.mediaType }),
      });
    }
    const record = { ...metadata, artifacts } as FrozenOutputManifestRecord;
    if (!parseFrozenOutputManifestRecord(record) || !await verifyFrozenOutputManifestMetadata(record, options.crypto)) {
      throw new ProjectPackageError("invalid-package", `Frozen output manifest ${metadata.manifestId} failed its metadata digest.`);
    }
    const revision = manifest.styleRevisions.find((candidate) => candidate.revisionId === record.revisionId);
    if (!revision || revision.revisionContentDigest !== record.payload.revisionContentDigest || revision.styleId !== record.styleId) {
      throw new ProjectPackageError("invalid-package", `Frozen output manifest ${record.manifestId} does not match its pinned style revision.`);
    }
    frozenManifests.push(record);
  }
  return { blob, manifest, entries, frozenManifests, packageSha256 };
}

async function validateArchiveAssets(
  archive: ProjectPackageArchive,
  options: ProjectPackageOptions,
): Promise<void> {
  const total = archive.entries.get("manifest.json")!.uncompressedSize
    + archive.manifest.assets.reduce((sum, asset) => sum + asset.byteLength, 0);
  let completed = archive.entries.get("manifest.json")!.uncompressedSize;
  const inspect = options.inspectAsset ?? inspectStoredArtwork;
  for (const record of archive.manifest.assets) {
    checkCancelled(options.signal);
    const entry = archive.entries.get(record.path);
    if (!entry) throw new ProjectPackageError("invalid-package", `Package asset ${record.assetId} has no ZIP entry.`);
    const bytes = await inflateStoredEntry(archive.blob, entry, options, "validate", completed, total);
    if (await sha256(bytes, options) !== record.sha256) throw new ProjectPackageError("invalid-package", `Artwork ${record.assetId} failed its SHA-256 check.`);
    const file = new File([blobPart(bytes)], record.name, { type: ASSET_MIME_BY_SUFFIX[record.mimeType] });
    let inspected: InspectedArtworkFile;
    try {
      inspected = await inspect(file);
    } catch (error) {
      throw new ProjectPackageError("invalid-package", `Artwork ${record.name} failed the local safe-image validator: ${error instanceof Error ? error.message : "invalid image"}`);
    }
    if (inspected.mimeType !== ASSET_MIME_BY_SUFFIX[record.mimeType]
      || inspected.blob.size !== record.byteLength || await hashBlob(inspected.blob, options) !== record.sha256) {
      throw new ProjectPackageError("invalid-package", `Artwork ${record.name} changed during safe-image validation.`);
    }
    completed += bytes.byteLength;
  }
}

/** A packaged asset is validated and then stored with its own bytes. */
const inspectStoredArtwork = (file: File): Promise<InspectedArtworkFile> => inspectArtworkFile(file, { keepOriginal: true });

function copyName(name: string): string {
  const prefix = "Copy of ";
  return `${prefix}${name}`.slice(0, 80);
}

function remapDesign(style: StyleRecord, assets: ReadonlyMap<string, string>): StyleRecord["design"] {
  return remapSavedDesign(style.design, assets);
}

function remapSavedDesign(design: StyleRecord["design"], assets: ReadonlyMap<string, string>): StyleRecord["design"] {
  const surface = Object.fromEntries(Object.entries(design.surface).map(([key, record]) => [key, {
    ...record,
    placements: (record.placements as readonly import("../surface/placement").ArtworkPlacement[]).map((placement) => {
      const assetId = placement.assetId;
      return assetId && assets.has(assetId) ? { ...placement, assetId: assets.get(assetId)! } : placement;
    }),
  }]));
  return { ...design, surface };
}

function remapTechPackFields<T extends object>(fields: T, revisionIds: ReadonlyMap<string, string>): T {
  const remapped = { ...fields } as Record<string, unknown>;
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value !== "object" || value === null || !("inheritedFrom" in value)) continue;
    const field = value as { readonly inheritedFrom: { readonly revisionId: string } | null };
    if (field.inheritedFrom === null) continue;
    const revisionId = revisionIds.get(field.inheritedFrom.revisionId.toLowerCase());
    if (revisionId === undefined) continue;
    remapped[key] = {
      ...(value as object),
      inheritedFrom: { ...field.inheritedFrom, revisionId },
    };
  }
  return remapped as T;
}

function remapTechPackForCopy(
  techPack: TechPackRecord,
  styleId: string,
  revisionIds: ReadonlyMap<string, string>,
): TechPackRecord {
  let revisionId: string | null = null;
  if (techPack.revisionId !== null) {
    const remappedRevision = revisionIds.get(techPack.revisionId.toLowerCase());
    if (!remappedRevision) {
      throw new ProjectPackageError("invalid-package", "A copied tech pack references a revision outside the copied style history.");
    }
    revisionId = remappedRevision;
  }
  const pomData = techPack.pomData === undefined ? undefined : {
    ...techPack.pomData,
    sampleQaRounds: techPack.pomData.sampleQaRounds.map((round) => {
      const targetRevisionId = revisionIds.get(round.targetRevisionId.toLowerCase());
      if (!targetRevisionId) {
        throw new ProjectPackageError("invalid-package", "A copied sample/QA round references a revision outside the copied style history.");
      }
      return { ...round, targetRevisionId };
    }),
  };
  return {
    ...techPack,
    ...(pomData === undefined ? {} : { pomData }),
    cover: remapTechPackFields(techPack.cover, revisionIds),
    materials: techPack.materials.map((material) => remapTechPackFields(material, revisionIds)),
    bomRows: techPack.bomRows.map((row) => remapTechPackFields(row, revisionIds)),
    colorways: techPack.colorways.map((colorway) => ({
      ...remapTechPackFields(colorway, revisionIds),
      assignments: colorway.assignments.map((assignment) => remapTechPackFields(assignment, revisionIds)),
    })),
    styleId,
    revisionId,
    approval: {
      state: "DRAFT",
      revisionId: null,
      scopeFieldIds: [],
      changedBy: null,
      changedAt: null,
      manifestId: null,
    },
  };
}

async function verifiedAssetBlob(
  archive: ProjectPackageArchive,
  asset: ProjectPackageAssetRecord,
  options: ProjectPackageOptions,
  completedBytes: number,
  totalBytes: number,
): Promise<Blob> {
  const entry = archive.entries.get(asset.path);
  if (!entry) throw new ProjectPackageError("invalid-package", `Artwork ${asset.assetId} is missing from the ZIP.`);
  const bytes = await inflateStoredEntry(archive.blob, entry, options, "stage", completedBytes, totalBytes);
  if (bytes.byteLength !== asset.byteLength || await sha256(bytes, options) !== asset.sha256) {
    throw new ProjectPackageError("invalid-package", `Artwork ${asset.assetId} changed between validation and staging.`);
  }
  const inspect = options.inspectAsset ?? inspectStoredArtwork;
  const inspected = await inspect(new File([blobPart(bytes)], asset.name, { type: ASSET_MIME_BY_SUFFIX[asset.mimeType] }));
  if (inspected.mimeType !== ASSET_MIME_BY_SUFFIX[asset.mimeType]
    || await hashBlob(inspected.blob, options) !== asset.sha256) {
    throw new ProjectPackageError("invalid-package", `Artwork ${asset.name} changed during validation.`);
  }
  return inspected.blob;
}

async function makeCopy(
  manifest: ProjectPackageManifest,
  frozenManifests: readonly FrozenOutputManifestRecord[],
  packageSha256: string,
  assetMap: ReadonlyMap<string, string>,
  now: string,
  idFactory: () => string,
  crypto?: Crypto,
): Promise<{
  project: ProjectRecord;
  styles: StyleRecord[];
  recoveries: RecoveryRecord[];
  fieldObservations: FieldObservationRecord[];
  styleRevisions: StyleRevisionRecord[];
  exportManifests: FrozenOutputManifestRecord[];
  measurementCaptures: MeasurementCaptureRecord[];
  gradePlans: GradePlanRecord[];
}> {
  const sourceCaptures = manifest.measurementCaptures ?? [];
  const sourcePlans = manifest.gradePlans ?? [];
  const sourceCollections = projectCollections(manifest.project);
  const sourceScenarios = manifest.project.schemaVersion === SCENARIO_PROJECT_RECORD_VERSION
    ? manifest.project.scenarios : [];
  const collectionOwnedIds = sourceCollections.flatMap((collection) => [
    collection.id,
    ...collection.skus.flatMap((sku) => [
      sku.id,
      sku.sizePlan.id,
      ...sku.colorways.map((colorway) => colorway.id),
      ...sku.variants.map((variant) => variant.id),
    ]),
    ...collection.sharedMaterialGroups.map((group) => group.id),
  ]);
  const usedIds = new Set([
    manifest.project.id,
    ...manifest.project.styleIds,
    ...manifest.styleRevisions.map((revision) => revision.revisionId),
    ...frozenManifests.map((record) => record.manifestId),
    ...sourceCaptures.map((record) => record.session.id),
    ...collectionOwnedIds,
    ...sourceScenarios.flatMap((scenario) => [
      scenario.id,
      ...scenario.units.map((row) => row.id),
      ...scenario.prices.map((row) => row.id),
      ...scenario.costs.map((row) => row.id),
      ...scenario.moqs.map((row) => row.id),
      ...scenario.capacityDelivery.map((row) => row.id),
    ]),
  ].map((id) => id.toLowerCase()));
  const projectId = uniqueUuid(idFactory, usedIds);
  const styleIds = new Map(manifest.styles.map((style) => [style.id.toLowerCase(), uniqueUuid(idFactory, usedIds)]));
  const revisionIds = new Map(manifest.styleRevisions.map((revision) => [revision.revisionId.toLowerCase(), uniqueUuid(idFactory, usedIds)]));
  const manifestIds = new Map(frozenManifests.map((record) => [record.manifestId, uniqueUuid(idFactory, usedIds)]));
  const collectionIds = new Map(sourceCollections.map((collection) => [collection.id.toLowerCase(), uniqueUuid(idFactory, usedIds)]));
  const skuIdsByCollection = new Map(sourceCollections.map((collection) => [collection.id.toLowerCase(), new Map(collection.skus.map((sku) =>
    [sku.id.toLowerCase(), uniqueUuid(idFactory, usedIds)] as const))] as const));
  const colorwayIdsByCollection = new Map(sourceCollections.map((collection) => [collection.id.toLowerCase(), new Map(collection.skus.flatMap((sku) => sku.colorways.map((colorway) =>
    [colorway.id.toLowerCase(), uniqueUuid(idFactory, usedIds)] as const)))] as const));
  const variantIdsByCollection = new Map(sourceCollections.map((collection) => [collection.id.toLowerCase(), new Map(collection.skus.flatMap((sku) => sku.variants.map((variant) =>
    [variant.id.toLowerCase(), uniqueUuid(idFactory, usedIds)] as const)))] as const));
  const sourceProfile = manifest.project.schemaVersion === BRAND_PROFILE_PROJECT_RECORD_VERSION
    ? manifest.project.brandProfile
    : manifest.project.schemaVersion === COLLECTION_PROJECT_RECORD_VERSION
      || manifest.project.schemaVersion === SCENARIO_PROJECT_RECORD_VERSION ? manifest.project.brandProfile : null;
  const brandProfile = sourceProfile
    ? {
      ...sourceProfile,
      // Manifest validation ensures each profile ID has an asset entry; import
      // maps every package asset before makeCopy runs.
      artworkAssetIds: sourceProfile.artworkAssetIds.map((assetId) => assetMap.get(assetId)!),
    }
    : undefined;
  const copiedCollections = sourceCollections.map((collection) => {
    const collectionKey = collection.id.toLowerCase();
    const skuIds = skuIdsByCollection.get(collectionKey)!;
    const colorwayIds = colorwayIdsByCollection.get(collectionKey)!;
    const variantIds = variantIdsByCollection.get(collectionKey)!;
    return {
      ...collection,
      id: collectionIds.get(collection.id.toLowerCase())!,
      projectId,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      skus: collection.skus.map((sku) => ({
        ...sku,
        id: skuIds.get(sku.id.toLowerCase())!,
        styleId: styleIds.get(sku.styleId.toLowerCase())!,
        styleRevisionId: revisionIds.get(sku.styleRevisionId.toLowerCase())!,
        sizePlan: { ...sku.sizePlan, id: uniqueUuid(idFactory, usedIds) },
        colorways: sku.colorways.map((colorway) => ({
          ...colorway,
          id: colorwayIds.get(colorway.id.toLowerCase())!,
        })),
        variants: sku.variants.map((variant) => ({
          ...variant,
          id: variantIds.get(variant.id.toLowerCase())!,
          colorwayId: colorwayIds.get(variant.colorwayId.toLowerCase())!,
        })),
      })),
      sharedMaterialGroups: collection.sharedMaterialGroups.map((group) => ({
        ...group,
        id: uniqueUuid(idFactory, usedIds),
        members: group.members.map((member) => ({
          ...member,
          skuId: skuIds.get(member.skuId.toLowerCase())!,
        })),
      })),
    };
  });
  const remapKnown = (value: string, mapping: ReadonlyMap<string, string>): string =>
    mapping.get(value.toLowerCase()) ?? value;
  const copiedScenarios = sourceScenarios.map((scenario) => {
    const collectionKey = scenario.collectionId.toLowerCase();
    const skuIds = skuIdsByCollection.get(collectionKey) ?? new Map<string, string>();
    const colorwayIds = colorwayIdsByCollection.get(collectionKey) ?? new Map<string, string>();
    const variantIds = variantIdsByCollection.get(collectionKey) ?? new Map<string, string>();
    const mapScope = (scope: ScenarioDraftScope): ScenarioDraftScope => ({
      ...scope,
      styleId: remapKnown(scope.styleId, styleIds),
      skuId: remapKnown(scope.skuId, skuIds),
      colorwayId: remapKnown(scope.colorwayId, colorwayIds),
      variantId: remapKnown(scope.variantId, variantIds),
    });
    return {
      ...scenario,
      id: uniqueUuid(idFactory, usedIds),
      projectId,
      collectionId: remapKnown(scenario.collectionId, collectionIds),
      revision: 1,
      createdAt: now,
      updatedAt: now,
      units: scenario.units.map((row) => ({
        ...row,
        id: uniqueUuid(idFactory, usedIds),
        variantId: remapKnown(row.variantId, variantIds),
      })),
      prices: scenario.prices.map((row) => ({
        ...row,
        id: uniqueUuid(idFactory, usedIds),
        variantId: remapKnown(row.variantId, variantIds),
      })),
      costs: scenario.costs.map((row) => ({
        ...row,
        id: uniqueUuid(idFactory, usedIds),
        variantId: remapKnown(row.variantId, variantIds),
      })),
      moqs: scenario.moqs.map((row) => ({
        ...row,
        id: uniqueUuid(idFactory, usedIds),
        scope: mapScope(row.scope),
      })),
      capacityDelivery: scenario.capacityDelivery.map((row) => ({
        ...row,
        id: uniqueUuid(idFactory, usedIds),
        scope: mapScope(row.scope),
      })),
    };
  });
  const copiedBase: ProjectRecord = {
    ...manifest.project,
    id: projectId,
    name: copyName(manifest.project.name),
    createdAt: now,
    updatedAt: now,
    revision: 1,
    styleIds: manifest.project.styleIds.map((id) => styleIds.get(id.toLowerCase())!),
    activeStyleId: styleIds.get(manifest.project.activeStyleId.toLowerCase())!,
    importedFrom: {
      projectId: manifest.project.id,
      styleIds: [...manifest.project.styleIds],
      packageSha256,
    },
  };
  const project: ProjectRecord = copiedBase.schemaVersion === SCENARIO_PROJECT_RECORD_VERSION
    ? { ...copiedBase, brandProfile: brandProfile ?? null, collections: copiedCollections, scenarios: copiedScenarios }
    : copiedBase.schemaVersion === COLLECTION_PROJECT_RECORD_VERSION
      ? { ...copiedBase, brandProfile: brandProfile ?? null, collections: copiedCollections }
    : copiedBase.schemaVersion === BRAND_PROFILE_PROJECT_RECORD_VERSION
      ? { ...copiedBase, brandProfile: brandProfile! }
      : copiedBase;
  const styles = manifest.styles.map((style) => ({
    ...style,
    id: styleIds.get(style.id.toLowerCase())!,
    projectId,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    revisionHeadId: style.revisionHeadId === null ? null : revisionIds.get(style.revisionHeadId.toLowerCase())!,
    archivedAt: style.archivedAt === null ? null : now,
    design: remapDesign(style, assetMap),
    techPack: remapTechPackForCopy(style.techPack, styleIds.get(style.id.toLowerCase())!, revisionIds),
  }));
  const recoveries = manifest.recoveries.map((recovery) => ({
    ...recovery,
    styleId: styleIds.get(recovery.styleId.toLowerCase())!,
  }));
  const fieldObservations = manifest.fieldObservations.map((record) =>
    remapFieldObservationStyleId(record, styleIds.get(record.styleId.toLowerCase())!));
  const styleRevisions: StyleRevisionRecord[] = [];
  for (const revision of manifest.styleRevisions) {
    const styleId = styleIds.get(revision.styleId.toLowerCase())!;
    const revisionId = revisionIds.get(revision.revisionId.toLowerCase())!;
    const parentRevisionId = revision.parentRevisionId === null ? null : revisionIds.get(revision.parentRevisionId.toLowerCase())!;
    const techPack = revision.payload.payloadVersion === 2
      ? remapTechPackForCopy(revision.payload.techPack, styleId, revisionIds)
      : undefined;
    styleRevisions.push(await reidentifyStyleRevisionForCopy({
      source: revision,
      styleId,
      revisionId,
      parentRevisionId,
      createdAt: revision.createdAt,
      design: remapSavedDesign(revision.payload.design, assetMap),
      fieldObservations: remapFieldObservationStyleId(revision.payload.fieldObservations, styleId),
      artwork: revision.payload.artwork.map((asset) => ({
        ...asset,
        assetId: assetMap.get(asset.assetId) ?? asset.assetId,
      })),
      ...(techPack ? { techPack } : {}),
    }, crypto));
  }
  const revisionById = new Map(styleRevisions.map((revision) => [revision.revisionId, revision]));
  const exportManifests: FrozenOutputManifestRecord[] = [];
  for (const frozen of frozenManifests) {
    const styleId = styleIds.get(frozen.styleId.toLowerCase())!;
    const revisionId = revisionIds.get(frozen.revisionId.toLowerCase())!;
    const revision = revisionById.get(revisionId);
    if (!revision) throw new ProjectPackageError("invalid-package", `Frozen output ${frozen.manifestId} points to a missing copied revision.`);
    const payload = {
      ...frozen.payload,
      styleId,
      revisionId,
      revisionContentDigest: revision.revisionContentDigest,
    };
    const record: FrozenOutputManifestRecord = {
      ...frozen,
      manifestId: manifestIds.get(frozen.manifestId)!,
      styleId,
      revisionId,
      payload,
      packetDigest: await jcsSha256Hex(payload, crypto),
      artifacts: frozen.artifacts,
    };
    if (!parseFrozenOutputManifestRecord(record) || !await verifyFrozenOutputManifest(record, crypto)) {
      throw new ProjectPackageError("invalid-package", `Copied frozen output ${record.manifestId} failed integrity validation.`);
    }
    exportManifests.push(record);
  }
  // Copied sessions belong only to the copied styles: every style, project and
  // session identity is replaced, while readings, raw text and drafts stay exact.
  const measurementCaptures: MeasurementCaptureRecord[] = sourceCaptures.map((record) => {
    const styleId = styleIds.get(record.styleId.toLowerCase())!;
    return {
      ...record,
      styleId,
      projectId,
      revision: 1,
      updatedAt: now,
      session: { ...record.session, id: uniqueUuid(idFactory, usedIds), styleId },
    };
  });
  // Copied grade plans are always rebased as fresh drafts: project, style and
  // revision-head identities move to the copy, authored rules and target values
  // are preserved only when the matching copied style and capture exist with
  // the same recipe, and review/approval never travels. Anything ambiguous fails closed.
  const stylesByNewId = new Map(styles.map((style) => [style.id, style]));
  const capturesByNewKey = new Map(measurementCaptures.map((record) => [`${record.styleId}\0${record.recipeId}`, record]));
  const gradePlans: GradePlanRecord[] = sourcePlans.map((plan) => {
    const styleId = styleIds.get(plan.styleId.toLowerCase());
    const revisionHeadId = revisionIds.get(plan.revisionHeadId.toLowerCase());
    if (!styleId || !revisionHeadId) {
      throw new ProjectPackageError("invalid-package", "A copied grade plan cannot establish a safe rebased identity.");
    }
    const style = stylesByNewId.get(styleId)!;
    if (style.recipeId !== plan.recipeId || style.revisionHeadId !== revisionHeadId) {
      throw new ProjectPackageError("invalid-package", "A copied grade plan does not match its rebased style revision head.");
    }
    const capture = capturesByNewKey.get(`${styleId}\0${plan.recipeId}`);
    if (!capture) {
      throw new ProjectPackageError("invalid-package", "A copied grade plan does not match its rebased capture session.");
    }
    const sourceCapture = sourceCaptures.find((item) => item.styleId === plan.styleId && item.recipeId === plan.recipeId)!;
    if (sourceCapture.revision !== plan.captureRevision) {
      throw new ProjectPackageError("invalid-package", "A copied grade plan does not match its rebased capture session.");
    }
    const rebased = {
      ...plan,
      projectId,
      styleId,
      revisionHeadId,
      captureRevision: capture.revision,
      revision: 1,
      status: "draft" as const,
      reviewedAt: null,
      approvedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const parsed = parseGradePlanRecord(rebased);
    if (!parsed.ok) throw new ProjectPackageError("invalid-package", parsed.errors.join("; "));
    return parsed.value;
  });
  return { project, styles, recoveries, fieldObservations, styleRevisions, exportManifests, measurementCaptures, gradePlans };
}

function canonicalNow(): string {
  return new Date().toISOString();
}

function freshUuid(): string {
  if (!globalThis.crypto?.randomUUID) throw new ProjectPackageError("storage", "Secure IDs are unavailable; import was not started.");
  return globalThis.crypto.randomUUID();
}

function uniqueUuid(idFactory: () => string, used: Set<string>): string {
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const value = idFactory();
    if (typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
      && !used.has(value.toLowerCase())) {
      used.add(value.toLowerCase());
      return value;
    }
  }
  throw new ProjectPackageError("storage", "Secure, unique project IDs could not be created; import was not started.");
}

function canonicalTimestamp(now: string): string {
  const time = Date.parse(now);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== now) throw new ProjectPackageError("invalid-package", "Import time must be canonical UTC ISO time.");
  return now;
}

/** Verifies the whole archive before writing, stages artwork, then commits records atomically. */
export function importProjectPackage(
  repository: ProjectRepository,
  artworkStore: ArtworkAssetStore,
  archive: ProjectPackageArchive,
  asCopy: true,
  options?: ProjectPackageOptions,
): Promise<ProjectPackageImportedOutcome>;
export function importProjectPackage(
  repository: ProjectRepository,
  artworkStore: ArtworkAssetStore,
  archive: ProjectPackageArchive,
  asCopy: false,
  options?: ProjectPackageOptions,
): Promise<ProjectPackageImportOutcome>;
export function importProjectPackage(
  repository: ProjectRepository,
  artworkStore: ArtworkAssetStore,
  archive: ProjectPackageArchive,
  confirm: ConfirmProjectPackageImport,
  options?: ProjectPackageOptions,
): Promise<ConfirmedProjectPackageOutcome>;
export async function importProjectPackage(
  repository: ProjectRepository,
  artworkStore: ArtworkAssetStore,
  archive: ProjectPackageArchive,
  decision: boolean | ConfirmProjectPackageImport,
  options: ProjectPackageOptions = {},
): Promise<ProjectPackageImportOutcome | ConfirmedProjectPackageOutcome> {
  checkCancelled(options.signal);
  const priorReceipt = await repository.readProjectImportReceipt(archive.packageSha256);
  if (priorReceipt) return { status: "already-imported", receipt: priorReceipt };
  const projectCollision = await repository.loadProject(archive.manifest.project.id);
  const styleCollision = await repository.hasStyleIdCollision(archive.manifest.styles.map((style) => style.id));
  let assetCollision = false;
  const currentAssets = new Map<string, StoredArtworkAsset | null>();
  for (const asset of archive.manifest.assets) {
    checkCancelled(options.signal);
    const existing = await artworkStore.get(asset.assetId);
    currentAssets.set(asset.assetId, existing);
    if (!existing) continue;
    safeAssetMetadata(existing);
    if (await hashBlob(existing.blob, options) !== asset.sha256) assetCollision = true;
  }
  const copyReason = projectCollision
    ? "A project with these source IDs is already on this device. Importing a separate copy keeps both versions safe."
    : styleCollision
      ? "A style ID in this backup is already on this device. Importing a separate copy keeps both versions safe."
      : assetCollision ? "An artwork ID on this device contains different bytes. Importing a separate copy keeps the existing artwork unchanged."
        : null;
  if (decision === false && copyReason) return { status: "copy-required", reason: copyReason };
  await validateArchiveAssets(archive, options);
  // Ask only once the backup is verified, before storing assets or activating a project.
  if (typeof decision === "function" && !await decision(copyReason)) return { status: "canceled" };
  checkCancelled(options.signal);
  const asCopy = decision === true || (typeof decision === "function" && copyReason !== null);
  const now = canonicalTimestamp((options.now ?? canonicalNow)());
  const uuid = options.idFactory ?? freshUuid;
  const assetMap = new Map<string, string>();
  const usedAssetIds = new Set<string>();
  for (const asset of archive.manifest.assets) {
    assetMap.set(asset.assetId, asCopy
      ? createLocalArtworkAssetId(ASSET_MIME_BY_SUFFIX[asset.mimeType], uniqueUuid(uuid, usedAssetIds))
      : asset.assetId);
  }
  const sourceBundle = asCopy
    ? await makeCopy(archive.manifest, archive.frozenManifests, archive.packageSha256, assetMap, now, uuid, options.crypto)
    : {
      project: archive.manifest.project,
      styles: [...archive.manifest.styles],
      recoveries: [...archive.manifest.recoveries],
      fieldObservations: [...archive.manifest.fieldObservations],
      styleRevisions: [...archive.manifest.styleRevisions],
      exportManifests: [...archive.frozenManifests],
      measurementCaptures: [...archive.manifest.measurementCaptures ?? []],
      gradePlans: [...archive.manifest.gradePlans ?? []],
    };
  const stagedIds: string[] = [];
  let completed = 0;
  const total = archive.manifest.assets.reduce((sum, asset) => sum + asset.byteLength, 0);
  try {
    for (const asset of archive.manifest.assets) {
      checkCancelled(options.signal);
      const blob = await verifiedAssetBlob(archive, asset, options, completed, total);
      const targetId = assetMap.get(asset.assetId)!;
      const existing = currentAssets.get(asset.assetId) ?? null;
      const canReuse = !asCopy && existing !== null && await hashBlob(existing.blob, options) === asset.sha256;
      if (!canReuse) {
        try {
          await artworkStore.put({
            assetId: targetId,
            name: asset.name,
            mimeType: ASSET_MIME_BY_SUFFIX[asset.mimeType],
            blob,
          });
          stagedIds.push(targetId);
        } catch (error) {
          const raced = await artworkStore.get(targetId).catch(() => null);
          if (!raced) {
            throw new ProjectPackageError("storage", `Local artwork storage could not save ${asset.name}: ${error instanceof Error ? error.message : "storage failed"}`);
          }
          if (await hashBlob(raced.blob, options) !== asset.sha256) {
            throw new ProjectPackageError("conflict", `Artwork ${targetId} was created or changed by another operation; retry as a copy.`);
          }
        }
        const stored = await artworkStore.get(targetId);
        if (!stored || stored.mimeType !== ASSET_MIME_BY_SUFFIX[asset.mimeType]
          || stored.blob.size !== asset.byteLength || await hashBlob(stored.blob, options) !== asset.sha256) {
          throw new ProjectPackageError("storage", `Staged artwork ${targetId} failed its read-back verification.`);
        }
      }
      completed += asset.byteLength;
    }
    progress(options, "commit", completed, total);
    const normalizedHistory = await normalizeSnapshotHistory({
      project: sourceBundle.project,
      styles: sourceBundle.styles,
      recoveries: sourceBundle.recoveries,
      fieldObservations: sourceBundle.fieldObservations,
      styleRevisions: sourceBundle.styleRevisions,
      exportManifests: sourceBundle.exportManifests,
    }, artworkStore, options);
    const { measurementCaptures, gradePlans, ...sourceRecords } = sourceBundle;
    const bundle = {
      ...sourceRecords,
      styles: normalizedHistory.styles,
      styleRevisions: normalizedHistory.revisions,
      exportManifests: normalizedHistory.manifests,
      ...(measurementCaptures.length > 0 ? { measurementCaptures } : {}),
      ...(gradePlans.length > 0 ? { gradePlans } : {}),
    };
    const receipt: ProjectImportReceipt = {
      packageSha256: archive.packageSha256,
      projectId: bundle.project.id,
      importedAt: now,
      importedAsCopy: asCopy,
    };
    // Repository import commits plans atomically with project, style and capture rows.
    // makeCopy rebases them as drafts; a direct restore retains the exact validated history.
    const result: ImportProjectBundleOutcome = await repository.importProjectBundle({
      ...bundle,
      recoveries: bundle.recoveries,
      receipt,
    });
    if (result.status === "already-imported") {
      const failures = await cleanupAssets(artworkStore, stagedIds);
      if (failures.length > 0) throw new ProjectPackageError("storage", `A concurrent import completed first, but unreferenced staged artwork could not be removed: ${failures.join(", ")}.`);
      return { status: "already-imported", receipt: result.receipt };
    }
    return { status: "imported", projectId: result.project.id, importedAsCopy: asCopy };
  } catch (error) {
    const cleanupErrors = await cleanupAssets(artworkStore, stagedIds);
    if (error instanceof ProjectPackageError && cleanupErrors.length === 0) throw error;
    const message = error instanceof Error ? error.message : "Project import failed.";
    const cleanupMessage = cleanupErrors.length ? ` Staged artwork cleanup also failed for ${cleanupErrors.join(", ")}; it is unreferenced.` : " Staged artwork was removed; the project records were not committed.";
    const repositoryCode = typeof error === "object" && error !== null && "code" in error ? error.code : null;
    const code = error instanceof ProjectPackageError ? error.code : repositoryCode === "quota-exceeded" ? "quota-exceeded" : "transaction";
    throw new ProjectPackageError(code, `${message}${cleanupMessage}`);
  }
}

async function cleanupAssets(store: ArtworkAssetStore, ids: readonly string[]): Promise<string[]> {
  const failures: string[] = [];
  for (const id of [...ids].reverse()) {
    try { await store.remove(id); } catch { failures.push(id); }
  }
  return failures;
}
