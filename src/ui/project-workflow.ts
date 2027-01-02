/** User-led local project/style operations layered over the transactional repository. */
import {
  openProjectRepository,
  ProjectRepositoryError,
  type LoadedProject,
  type ProjectRepository,
  type ProjectRepositoryOptions,
} from "./project-repository";
import {
  type BrandProfileRecord,
  parseBrandProfileRecord,
} from "./brand-profile-records";
import { parseCollectionRecord, type CollectionRecord } from "./collection-records";
import {
  BRAND_PROFILE_PROJECT_RECORD_VERSION,
  COLLECTION_PROJECT_RECORD_VERSION,
  SCENARIO_PROJECT_RECORD_VERSION,
  type BrandProfiledProjectRecord,
  MEASUREMENT_CAPTURE_RECORD_VERSION,
  isCustomOneSizeStyle,
  CUSTOM_ONE_SIZE_MODE,
  CUSTOM_STYLE_RECORD_VERSION,
  RECOVERY_RECORD_VERSION,
  STYLE_RECORD_VERSION,
  projectScenarios,
  followGarmentName,
  type MeasurementCaptureDraft,
  type MeasurementCaptureRecord,
  type RecoveryPayload,
  type SavedDesign,
  type ProjectRecord,
  type StyleRecord,
} from "./project-records";
import {
  parseScenarioRecord,
  prepareScenarioRecordsForSave,
  type ScenarioRecord,
} from "./scenario-records";
import type { MeasurementCaptureSession } from "./measurement-capture";
import type { GradePlanRecord } from "./grade-plan";
import { LEGACY_RECOVERY_STORAGE_KEY, LEGACY_SAVE_STORAGE_KEY } from "./persist";
import {
  appendRecoveryFieldObservations,
  createFieldObservationRecord,
  createFieldObservationRecordFromCapture,
  reconcileDesignFieldObservations,
  type FieldInputReference,
  type InitialObservationOrigin,
} from "./field-provenance";
import {
  ARTWORK_CATALOG,
} from "../surface/artwork-library/catalog";
import { isLocalArtworkAssetId, type ArtworkAssetStore } from "../surface/artwork-store";
import {
  VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION,
  canonicalizeJcs,
  createFrozenOutputManifest,
  createStyleRevision,
  sha256Hex,
  verifyFrozenOutputManifest,
  verifyStyleRevision,
  styleRevisionDesignMatches,
  type FrozenArtifactInput,
  type FrozenOutputManifestRecord,
  type RevisionArtworkDigest,
  type StyleRevisionRecord,
} from "./style-revisions";
import { sampleRoundsMatchStyleHistory } from "./tech-pack-sample-qa-records";
import {
  bindTechPackToRevision,
  createEmptyTechPackRecord,
  parseTechPackRecord,
  techPackRevisionContent,
  type TechPackRecord,
} from "./tech-pack-records";
import {
  approveTechPackReview as approveScopedTechPackReview,
  createTechPackApprovalRef,
  freezeTechPackApproval,
  startTechPackReview as startScopedTechPackReview,
  type TechPackShareArtifactInput,
} from "./tech-pack-sharing";

export interface TechPackShareFreezeInput {
  readonly revisionId: string;
  readonly revisionContentDigest: string;
  readonly selectedSections: readonly string[];
  readonly artifacts: readonly TechPackShareArtifactInput[];
}

export interface ProjectWorkflowOptions {
  readonly repositoryOptions?: ProjectRepositoryOptions;
  readonly storage?: Pick<Storage, "getItem">;
  readonly idFactory?: () => string;
  readonly now?: () => string;
  readonly revisionIdFactory?: () => string;
  readonly artworkStore?: ArtworkAssetStore;
  readonly openRepository?: (options?: ProjectRepositoryOptions) => Promise<ProjectRepository>;
}

function uuid(): string {
  const value = globalThis.crypto?.randomUUID?.();
  if (!value) throw new ProjectRepositoryError("unavailable", "Secure style IDs are unavailable in this application context.");
  return value;
}

function canonicalNow(): string {
  return new Date().toISOString();
}

function monotonicTimestamp(now: string, ...prior: string[]): string {
  const candidate = Date.parse(now);
  if (!Number.isFinite(candidate) || new Date(candidate).toISOString() !== now) {
    throw new ProjectRepositoryError("invalid-data", "Style update time must be canonical UTC ISO time.");
  }
  return new Date(Math.max(candidate, ...prior.map((value) => Date.parse(value)))).toISOString();
}

function cleanedName(value: string): string {
  if (typeof value !== "string") throw new ProjectRepositoryError("invalid-data", "Style name must be text.");
  const name = value.trim();
  if (!name || name.length > 80) throw new ProjectRepositoryError("invalid-data", "Style name must contain 1–80 characters.");
  return name;
}

function ensureUniqueName(name: string, styles: readonly StyleRecord[], exceptId?: string): void {
  const normalized = name.toLocaleLowerCase();
  if (styles.some((style) => style.id !== exceptId && style.name.trim().toLocaleLowerCase() === normalized)) {
    throw new ProjectRepositoryError("conflict", "A style with that name already exists in this project.");
  }
}

async function revisionArtworkDigests(
  design: SavedDesign,
  artworkStore?: ArtworkAssetStore,
  crypto?: Crypto,
  digestCache?: Map<string, RevisionArtworkDigest>,
): Promise<RevisionArtworkDigest[]> {
  const references = new Set<string>();
  for (const surface of Object.values(design.surface)) {
    const placements = (surface as { readonly placements?: readonly { readonly assetId?: string }[] } | null)?.placements ?? [];
    for (const placement of placements) {
      if (placement.assetId) references.add(placement.assetId);
    }
  }
  const digests: RevisionArtworkDigest[] = [];
  for (const assetId of [...references].sort()) {
    const cached = digestCache?.get(assetId);
    if (cached) {
      digests.push(cached);
      continue;
    }
    if (isLocalArtworkAssetId(assetId)) {
      if (!artworkStore) throw new ProjectRepositoryError("unavailable", `Revision capture is blocked because local artwork storage is unavailable for ${assetId}.`);
      const asset = await artworkStore.get(assetId);
      if (!asset) throw new ProjectRepositoryError("invalid-data", `Revision capture is blocked because referenced artwork ${assetId} is missing.`);
      const digest: RevisionArtworkDigest = {
        assetId,
        mimeType: asset.mimeType,
        byteLength: asset.blob.size,
        sha256: await sha256Hex(new Uint8Array(await asset.blob.arrayBuffer()), crypto),
      };
      digestCache?.set(assetId, digest);
      digests.push(digest);
      continue;
    }
    const bundled = ARTWORK_CATALOG.find((record) => record.assetId === assetId);
    if (!bundled) throw new ProjectRepositoryError("invalid-data", `Revision capture cannot verify artwork ${assetId}; select a bundled or locally stored asset.`);
    const digest: RevisionArtworkDigest = {
      assetId,
      mimeType: bundled.image.mimeType,
      byteLength: bundled.image.byteLength,
      sha256: bundled.image.sha256,
    };
    digestCache?.set(assetId, digest);
    digests.push(digest);
  }
  return digests;
}

async function verifyRevisionArtworkHistory(
  loaded: LoadedProject,
  artworkStore?: ArtworkAssetStore,
  crypto?: Crypto,
): Promise<void> {
  const digestCache = new Map<string, RevisionArtworkDigest>();
  for (const revision of loaded.styleRevisions) {
    const actual = await revisionArtworkDigests(revision.payload.design, artworkStore, crypto, digestCache);
    if (canonicalizeJcs(actual) !== canonicalizeJcs(revision.payload.artwork)) {
      throw new ProjectRepositoryError("invalid-data", `The source artwork captured by style revision ${revision.revisionId} has changed or is unavailable.`);
    }
  }
}

export function changedPaths(before: unknown, after: unknown): readonly string[] {
  const result: string[] = [];
  const visit = (left: unknown, right: unknown, path: string): void => {
    if (Object.is(left, right)) return;
    const leftIsRecord = typeof left === "object" && left !== null && !Array.isArray(left);
    const rightIsRecord = typeof right === "object" && right !== null && !Array.isArray(right);
    if ((left === undefined && rightIsRecord) || (right === undefined && leftIsRecord)) {
      const leftRecord = leftIsRecord ? left as Record<string, unknown> : {};
      const rightRecord = rightIsRecord ? right as Record<string, unknown> : {};
      const keys = [...new Set([...Object.keys(leftRecord), ...Object.keys(rightRecord)])].sort();
      if (keys.length === 0) result.push(path || "$design");
      else for (const key of keys) visit(leftRecord[key], rightRecord[key], path ? `${path}.${key}` : key);
      return;
    }
    if (typeof left !== "object" || left === null || typeof right !== "object" || right === null
      || Array.isArray(left) !== Array.isArray(right)) {
      result.push(path || "$design");
      return;
    }
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const keys = [...new Set([...Object.keys(leftRecord), ...Object.keys(rightRecord)])].sort();
    for (const key of keys) visit(leftRecord[key], rightRecord[key], path ? `${path}.${key}` : key);
  };
  visit(before, after, "");
  return result;
}

async function seedRevisionHeadsForProject(
  repository: ProjectRepository,
  loaded: LoadedProject,
  artworkStore: ArtworkAssetStore | undefined,
  revisionIdFactory: () => string,
  now: () => string,
  crypto?: Crypto,
): Promise<LoadedProject> {
  const unseeded = loaded.styles.filter((style) => style.revisionHeadId === null);
  if (unseeded.length === 0) return loaded;
  const time = monotonicTimestamp(now(), loaded.project.updatedAt);
  const revisions: StyleRevisionRecord[] = [];
  const seedIds = new Map(unseeded.map((style) => [style.id, revisionIdFactory()]));
  const updatedStyles = loaded.styles.map((style) => {
    if (style.revisionHeadId !== null) return style;
    const observations = loaded.fieldObservations.find((record) => record.styleId === style.id);
    if (!observations) throw new ProjectRepositoryError("invalid-data", `Style ${style.id} has no field-history record to seed its first immutable revision.`);
    const revisionId = seedIds.get(style.id)!;
    return {
      ...style,
      revision: style.revision + 1,
      updatedAt: time,
      revisionHeadId: revisionId,
      techPack: bindTechPackToRevision(style.techPack, revisionId, 1, time),
    };
  });
  for (const style of updatedStyles) {
    const old = loaded.styles.find((candidate) => candidate.id === style.id)!;
    if (old.revisionHeadId !== null) continue;
    const observations = loaded.fieldObservations.find((record) => record.styleId === style.id)!;
    revisions.push(await createStyleRevision({
      styleId: style.id,
      revisionId: seedIds.get(style.id)!,
      parentRevisionId: null,
      revisionNumber: 1,
      design: style.design,
      fieldObservations: observations,
      artwork: await revisionArtworkDigests(style.design, artworkStore, crypto),
      techPack: style.techPack,
      createdAt: time,
    }, crypto));
  }
  const project = {
    ...loaded.project,
    revision: loaded.project.revision + 1,
    updatedAt: time,
  };
  await repository.saveProjectBundle({
    project,
    styles: updatedStyles,
    fieldObservations: loaded.fieldObservations,
    styleRevisions: revisions,
    expectedProjectRevision: loaded.project.revision,
  });
  const refreshed = await repository.loadProject(project.id);
  if (!refreshed) throw new ProjectRepositoryError("not-found", "The local project disappeared while its immutable history was initialized.");
  return refreshed;
}

async function seedRevisionHeadsWithRetry(
  repository: ProjectRepository,
  loaded: LoadedProject,
  artworkStore: ArtworkAssetStore | undefined,
  revisionIdFactory: () => string,
  now: () => string,
  crypto?: Crypto,
): Promise<LoadedProject> {
  try {
    return await seedRevisionHeadsForProject(repository, loaded, artworkStore, revisionIdFactory, now, crypto);
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code !== "conflict") throw error;
    const latest = await repository.loadProject(loaded.project.id);
    if (!latest) throw new ProjectRepositoryError("not-found", "The local project disappeared during revision initialization.");
    if (latest.styles.every((style) => style.revisionHeadId !== null)) return latest;
    return seedRevisionHeadsForProject(repository, latest, artworkStore, revisionIdFactory, now, crypto);
  }
}

function captureKey(styleId: string, recipeId: string): string {
  return JSON.stringify([styleId, recipeId]);
}

export class CommittedCustomStyleReloadError extends Error {
  constructor(readonly cause: unknown) {
    super("The custom style was saved. Reload before editing or saving.");
  }
}

export class ProjectWorkflow {
  private tail: Promise<void> = Promise.resolve();
  /** Last capture record read or written here, per style and recipe; the CAS base for the next save. */
  private readonly captureRecords = new Map<string, MeasurementCaptureRecord | null>();

  constructor(
    readonly repository: ProjectRepository,
    private loaded: LoadedProject,
    private readonly idFactory: () => string = uuid,
    private readonly now: () => string = canonicalNow,
    private readonly revisionIdFactory: () => string = uuid,
    private readonly artworkStore?: ArtworkAssetStore,
    private readonly cryptoProvider?: Crypto,
    /** True only for the browser session that created the empty first-run workspace. */
    readonly initializedFirstRun = false,
  ) {}

  get snapshot(): LoadedProject {
    return this.loaded;
  }

  close(): void {
    this.repository.close();
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation, operation);
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }

  private async reloadLoaded(): Promise<LoadedProject> {
    const loaded = await this.repository.loadProject(this.loaded.project.id);
    if (!loaded) throw new ProjectRepositoryError("not-found", "The local project no longer exists.");
    this.loaded = await this.ensureRevisionHeads(loaded);
    return this.loaded;
  }

  private async ensureRevisionHeads(loaded: LoadedProject): Promise<LoadedProject> {
    let ready: LoadedProject;
    try {
      ready = await seedRevisionHeadsForProject(
        this.repository, loaded, this.artworkStore, this.revisionIdFactory, this.now, this.cryptoProvider,
      );
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code !== "conflict") throw error;
      const latest = await this.repository.loadProject(loaded.project.id);
      if (!latest) throw new ProjectRepositoryError("not-found", "The local project disappeared during revision initialization.");
      ready = latest.styles.every((style) => style.revisionHeadId !== null)
        ? latest
        : await seedRevisionHeadsForProject(
          this.repository, latest, this.artworkStore, this.revisionIdFactory, this.now, this.cryptoProvider,
        );
    }
    await verifyRevisionArtworkHistory(ready, this.artworkStore, this.cryptoProvider);
    return ready;
  }

  async reload(): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const loaded = await this.repository.readActiveProject();
      if (!loaded) throw new ProjectRepositoryError("not-found", "There is no active local project.");
      this.loaded = await this.ensureRevisionHeads(loaded);
      return this.loaded;
    });
  }

  async saveRecovery(styleId: string, payload: RecoveryPayload): Promise<void> {
    return this.enqueue(async () => {
      const current = this.loaded;
      await this.repository.saveRecovery(
        { schemaVersion: RECOVERY_RECORD_VERSION, styleId, payload },
        current.project.revision,
        monotonicTimestamp(this.now(), current.project.updatedAt),
      );
      await this.reloadLoaded();
    });
  }

  async saveBrandProfile(profileInput: BrandProfileRecord): Promise<BrandProfiledProjectRecord> {
    return this.enqueue(async () => {
      const profile = parseBrandProfileRecord(profileInput);
      if (!profile.ok) throw new ProjectRepositoryError("invalid-data", profile.error);
      for (const [index, assetId] of profile.value.artworkAssetIds.entries()) {
        const asset = await this.artworkStore?.get(assetId);
        if (!asset) {
          throw new ProjectRepositoryError(
            "invalid-data",
            `brandProfile.artworkAssetIds[${index}]: ${assetId} is missing from local artwork storage; import the file or remove this reference.`,
          );
        }
      }
      const current = this.loaded;
      const saved = await this.repository.saveBrandProfile(
        current.project.id,
        profile.value,
        current.project.revision,
        monotonicTimestamp(this.now(), current.project.updatedAt),
      );
      this.loaded = { ...current, project: saved };
      return saved;
    });
  }

  /** Saves user-authored collection graphs with the existing project CAS and source-history validation. */
  async saveCollections(collectionInputs: readonly CollectionRecord[]): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const collections: CollectionRecord[] = [];
      for (const [index, input] of collectionInputs.entries()) {
        const parsed = parseCollectionRecord(input);
        if (!parsed.ok) throw new ProjectRepositoryError("invalid-data", `collections[${index}]: ${parsed.error}`);
        collections.push(parsed.value);
      }
      if (collections.length === 0 && current.project.schemaVersion !== COLLECTION_PROJECT_RECORD_VERSION
        && current.project.schemaVersion !== SCENARIO_PROJECT_RECORD_VERSION) {
        throw new ProjectRepositoryError("invalid-data", "Save at least one collection before creating the collection project record.");
      }
      const metadata = {
        revision: current.project.revision + 1,
        updatedAt: monotonicTimestamp(this.now(), current.project.updatedAt),
      };
      const candidate: ProjectRecord = current.project.schemaVersion === SCENARIO_PROJECT_RECORD_VERSION
        ? { ...current.project, collections, ...metadata }
        : {
          ...current.project,
          schemaVersion: COLLECTION_PROJECT_RECORD_VERSION,
          brandProfile: current.project.schemaVersion === COLLECTION_PROJECT_RECORD_VERSION
            || current.project.schemaVersion === BRAND_PROFILE_PROJECT_RECORD_VERSION ? current.project.brandProfile : null,
          collections,
          ...metadata,
        };
      await this.repository.saveProjectBundle({
        project: candidate,
        styles: current.styles,
        expectedProjectRevision: current.project.revision,
      });
      return this.reloadLoaded();
    });
  }

  /** Saves scenario drafts through the existing project transaction and revision CAS. */
  async saveScenarios(scenarioInputs: readonly ScenarioRecord[]): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const savedScenarios = projectScenarios(current.project);
      const parsedInputs: ScenarioRecord[] = [];
      for (const [index, input] of scenarioInputs.entries()) {
        const parsed = parseScenarioRecord(input, current.project.id);
        if (!parsed.ok) throw new ProjectRepositoryError("invalid-data", `scenarios[${index}]: ${parsed.error}`);
        parsedInputs.push(parsed.value);
      }
      const now = monotonicTimestamp(this.now(), current.project.updatedAt);
      const prepared = prepareScenarioRecordsForSave(parsedInputs, savedScenarios, now, current.project.id);
      if (!prepared.ok) throw new ProjectRepositoryError("invalid-data", prepared.error);
      if (JSON.stringify(prepared.value) === JSON.stringify(savedScenarios)) return current;
      const metadata = {
        scenarios: prepared.value,
        revision: current.project.revision + 1,
        updatedAt: now,
      };
      const candidate: ProjectRecord = current.project.schemaVersion === SCENARIO_PROJECT_RECORD_VERSION
        ? { ...current.project, ...metadata }
        : {
          ...current.project,
          schemaVersion: SCENARIO_PROJECT_RECORD_VERSION,
          brandProfile: current.project.schemaVersion === COLLECTION_PROJECT_RECORD_VERSION
            || current.project.schemaVersion === BRAND_PROFILE_PROJECT_RECORD_VERSION ? current.project.brandProfile : null,
          collections: current.project.schemaVersion === COLLECTION_PROJECT_RECORD_VERSION ? current.project.collections : [],
          ...metadata,
        };
      await this.repository.saveProjectBundle({
        project: candidate,
        styles: current.styles,
        expectedProjectRevision: current.project.revision,
      });
      return this.reloadLoaded();
    });
  }

  async recordFieldHistory(styleId: string, payload: RecoveryPayload, changedInput: FieldInputReference): Promise<void> {
    return this.enqueue(async () => {
      const current = this.loaded;
      if (styleId !== current.activeStyle.id) throw new ProjectRepositoryError("conflict", "The active style changed before its field edit was recorded.");
      const previous = current.fieldObservations.find((record) => record.styleId === styleId);
      if (!previous) throw new ProjectRepositoryError("invalid-data", "The active style has no field history record.");
      const time = monotonicTimestamp(this.now(), current.project.updatedAt);
      const next = appendRecoveryFieldObservations(previous, current.activeStyle, payload, time, changedInput);
      if (next === previous) return;
      await this.repository.saveRecovery(
        { schemaVersion: RECOVERY_RECORD_VERSION, styleId, payload },
        current.project.revision,
        time,
        next,
      );
      await this.reloadLoaded();
    });
  }

  async clearRecovery(styleId: string): Promise<void> {
    return this.enqueue(async () => {
      const current = this.loaded;
      await this.repository.clearRecovery(
        styleId,
        current.project.revision,
        monotonicTimestamp(this.now(), current.project.updatedAt),
      );
      await this.reloadLoaded();
    });
  }

  /**
   * Loads the active style's unfinished capture session and unrecorded drafts
   * for one recipe, or null. Load before saving an existing session: a save
   * never replaces a stored session this workflow has not read.
   */
  async loadMeasurementCapture(recipeId: string): Promise<MeasurementCaptureRecord | null> {
    return this.enqueue(async () => {
      const styleId = this.loaded.activeStyle.id;
      const record = await this.repository.readMeasurementCapture(styleId, recipeId);
      this.captureRecords.set(captureKey(styleId, recipeId), record);
      return record;
    });
  }

  /**
   * Persists a deliberate reading/selection change and the current unrecorded
   * drafts for the active style. Only the capture store is written; the
   * design, field history, recovery, revisions and project/style revisions
   * are untouched. Drafts are stored in recipe field order.
   */
  async saveMeasurementCapture(
    session: MeasurementCaptureSession,
    drafts: readonly MeasurementCaptureDraft[],
  ): Promise<MeasurementCaptureRecord> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const styleId = current.activeStyle.id;
      if (session.styleId !== styleId) {
        throw new ProjectRepositoryError("conflict", "This capture session belongs to another style; reload the active style's capture before saving.");
      }
      const key = captureKey(styleId, session.recipeId);
      const prior = this.captureRecords.get(key) ?? null;
      const order = new Map(session.fields.map((field, index) => [field.fieldId, index]));
      const record: MeasurementCaptureRecord = {
        schemaVersion: MEASUREMENT_CAPTURE_RECORD_VERSION,
        styleId,
        projectId: current.project.id,
        recipeId: session.recipeId,
        revision: prior === null ? 1 : prior.revision + 1,
        updatedAt: prior === null ? monotonicTimestamp(this.now()) : monotonicTimestamp(this.now(), prior.updatedAt),
        session,
        drafts: [...drafts].sort((left, right) => (order.get(left.fieldId) ?? -1) - (order.get(right.fieldId) ?? -1)),
      };
      const saved = await this.repository.saveMeasurementCapture(record, prior === null ? null : prior.revision);
      this.captureRecords.set(key, saved);
      return saved;
    });
  }

  async saveActiveDesign(design: SavedDesign): Promise<LoadedProject> {
    return this.enqueue(() => this.saveDesignInQueue(design, false));
  }

  /**
   * Saves the active style's authored T01 content as one immutable child.
   * The caller submits the exact style/revision snapshot from which the edit
   * began; stale tabs fail at that identity check or the repository CAS.
   */
  async saveActiveTechPack(
    candidate: TechPackRecord,
    // A name-only save leaves the draft unsaved, so its version keeps the head's own field history.
    options: { readonly keepHeadObservations?: boolean } = {},
  ): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const active = current.activeStyle;
      const stored = active.techPack;
      const head = current.styleRevisions.find((revision) => revision.revisionId === active.revisionHeadId);
      const isUnlinkedPayloadV1TechPack = head?.styleId === active.id
        && head.payload.payloadVersion === 1
        && stored.styleId === active.id
        && stored.recipeId === active.recipeId
        && stored.revisionId === null
        && stored.revisionNumber === 0;
      if (candidate.styleId !== active.id) {
        throw new ProjectRepositoryError("conflict", "This T01 edit is based on an older style revision. Reload the project before saving it.");
      }
      if (candidate.revisionId !== active.revisionHeadId && !isUnlinkedPayloadV1TechPack) {
        throw new ProjectRepositoryError("conflict", "This T01 edit is based on an older style revision. Reload the project before saving it.");
      }
      if (candidate.revisionId !== stored.revisionId) {
        throw new ProjectRepositoryError("conflict", "The saved T01 record no longer matches the active style head. Reload before saving.");
      }
      if (candidate.revisionNumber !== stored.revisionNumber) {
        throw new ProjectRepositoryError("conflict", "This T01 edit is based on an older T01 revision number. Reload before saving it.");
      }
      if (stored.recipeId !== active.recipeId) {
        throw new ProjectRepositoryError("invalid-data", "The active T01 recipe does not match its saved style recipe.");
      }
      if (candidate.recipeId !== stored.recipeId) {
        throw new ProjectRepositoryError("conflict", "The style recipe changed while this editor was open. Reload before saving.");
      }
      if (candidate.recipeVersion !== stored.recipeVersion) {
        throw new ProjectRepositoryError("conflict", "The T01 recipe-version identity changed while this editor was open. Reload before saving.");
      }
      if (candidate.createdAt !== stored.createdAt) {
        throw new ProjectRepositoryError("conflict", "The style recipe or T01 identity changed while this editor was open. Reload before saving.");
      }
      if (active.archivedAt !== null) {
        throw new ProjectRepositoryError("invalid-data", "Archived styles are read-only; restore this style before editing its tech pack.");
      }
      const parsed = parseTechPackRecord(candidate);
      if (!parsed.ok) throw new ProjectRepositoryError("invalid-data", parsed.error);
      if (!head) {
        throw new ProjectRepositoryError("invalid-data", "The active style has no matching verified immutable revision head.");
      }
      if (head.styleId !== active.id) {
        throw new ProjectRepositoryError("invalid-data", "The immutable revision head belongs to another style.");
      }
      if (head.revisionNumber !== stored.revisionNumber && !isUnlinkedPayloadV1TechPack) {
        throw new ProjectRepositoryError("invalid-data", "The active style has no matching verified immutable revision head.");
      }
      if (parsed.value.pomData !== undefined
        && !sampleRoundsMatchStyleHistory(active.id, parsed.value.pomData, current.styleRevisions)) {
        throw new ProjectRepositoryError("invalid-data", "A sample/QA round must target an existing revision in this style's immutable history.");
      }
      if (head.payload.payloadVersion === 2
        && canonicalizeJcs(techPackRevisionContent(head.payload.techPack))
          !== canonicalizeJcs(techPackRevisionContent(stored))) {
        throw new ProjectRepositoryError("invalid-data", "The active T01 record does not match its immutable revision head.");
      }
      if (canonicalizeJcs(techPackRevisionContent(parsed.value))
        === canonicalizeJcs(techPackRevisionContent(stored))) return current;

      const observations = current.fieldObservations.find((record) => record.styleId === active.id);
      if (!observations) throw new ProjectRepositoryError("invalid-data", "The active style has no field history record.");
      const time = monotonicTimestamp(this.now(), current.project.updatedAt, active.updatedAt, stored.updatedAt);
      const revisionId = this.revisionIdFactory();
      const techPack = bindTechPackToRevision(parsed.value, revisionId, head.revisionNumber + 1, time);
      const style: StyleRecord = {
        ...active,
        techPack,
        revision: active.revision + 1,
        revisionHeadId: revisionId,
        updatedAt: time,
      };
      const revision = await createStyleRevision({
        styleId: active.id,
        revisionId,
        parentRevisionId: head.revisionId,
        revisionNumber: head.revisionNumber + 1,
        design: active.design,
        fieldObservations: options.keepHeadObservations ? head.payload.fieldObservations : observations,
        artwork: await revisionArtworkDigests(active.design, this.artworkStore, this.cryptoProvider),
        techPack,
        createdAt: time,
      }, this.cryptoProvider);
      const project = {
        ...current.project,
        revision: current.project.revision + 1,
        updatedAt: time,
      };
      await this.repository.saveProjectBundle({
        project,
        styles: current.styles.map((styleRecord) => styleRecord.id === active.id ? style : styleRecord),
        ...(options.keepHeadObservations
          ? { keepHeadFieldObservationsStyleId: active.id }
          : { fieldObservations: [observations] }),
        styleRevisions: [revision],
        expectedProjectRevision: current.project.revision,
      });
      const refreshed = await this.reloadLoaded();
      if (refreshed.activeStyle.revisionHeadId !== revisionId
        || !refreshed.styleRevisions.some((record) => record.revisionId === revisionId
          && record.revisionContentDigest === revision.revisionContentDigest)) {
        throw new ProjectRepositoryError("invalid-data", "The committed T01 revision is not present after its atomic save.");
      }
      return refreshed;
    });
  }

  async beginActiveTechPackReview(
    actorLabel: string,
    scopeFieldIds: readonly string[],
    expectedRevisionId: string,
    assertWritable?: () => void,
  ): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const active = current.activeStyle;
      if (active.revisionHeadId !== expectedRevisionId || active.techPack.revisionId !== expectedRevisionId) {
        throw new ProjectRepositoryError("conflict", "The saved Tech Pack revision changed before review started. Reload and select its current revision.");
      }
      const time = monotonicTimestamp(this.now(), current.project.updatedAt, active.updatedAt, active.techPack.updatedAt);
      const reviewed = startScopedTechPackReview(active.techPack, actorLabel, scopeFieldIds, time);
      return this.saveTechPackApprovalOverlay(reviewed, time, expectedRevisionId, assertWritable);
    });
  }

  async approveActiveTechPackReview(
    actorLabel: string,
    expectedRevisionId: string,
    assertWritable?: () => void,
  ): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const active = current.activeStyle;
      if (active.revisionHeadId !== expectedRevisionId || active.techPack.revisionId !== expectedRevisionId) {
        throw new ProjectRepositoryError("conflict", "The saved Tech Pack revision changed before approval. Reload and review its current revision.");
      }
      const time = monotonicTimestamp(this.now(), current.project.updatedAt, active.updatedAt, active.techPack.updatedAt);
      const approved = approveScopedTechPackReview(active.techPack, actorLabel, time);
      return this.saveTechPackApprovalOverlay(approved, time, expectedRevisionId, assertWritable);
    });
  }

  async freezeTechPackShare(
    actorLabel: string,
    output: TechPackShareFreezeInput,
    assertWritable?: () => void,
  ): Promise<FrozenOutputManifestRecord> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const active = current.activeStyle;
      const head = current.styleRevisions.find((candidate) => candidate.revisionId === active.revisionHeadId);
      if (!head || head.revisionId !== output.revisionId || head.revisionContentDigest !== output.revisionContentDigest
        || active.techPack.revisionId !== head.revisionId || head.payload.payloadVersion !== 2
        || !await verifyStyleRevision(head, this.cryptoProvider)
        || canonicalizeJcs(techPackRevisionContent(head.payload.techPack))
          !== canonicalizeJcs(techPackRevisionContent(active.techPack))) {
        throw new ProjectRepositoryError("conflict", "The generated Tech Pack files no longer match the saved revision. Reload and generate them again.");
      }
      if (active.archivedAt !== null) {
        throw new ProjectRepositoryError("invalid-data", "Archived styles are read-only; restore this style before freezing a local share.");
      }
      const approvalRef = await createTechPackApprovalRef(
        active.techPack, head, output.selectedSections, output.artifacts, this.cryptoProvider,
      );
      const capturedAt = monotonicTimestamp(this.now(), current.project.updatedAt, active.updatedAt, active.techPack.updatedAt);
      const manifestId = this.revisionIdFactory();
      const manifest = await createFrozenOutputManifest({
        manifestId,
        styleId: active.id,
        revision: head,
        capturedAt,
        selectedSizes: [],
        selectedSections: output.selectedSections,
        unresolved: [
          "Local digital review only; no supplier or production acceptance is established.",
          "This digital package does not establish physical fit or production readiness.",
          "Unresolved and unconfirmed Tech Pack fields remain visible in the frozen package.",
        ],
        artifacts: output.artifacts.map((artifact) => ({
          artifactId: artifact.artifactId,
          extension: artifact.extension,
          displayName: artifact.displayName,
          mediaType: artifact.mediaType,
          bytes: artifact.bytes,
        })),
        schemaVersion: 3,
        approvalRefs: [approvalRef],
      }, this.cryptoProvider);
      const frozen = freezeTechPackApproval(active.techPack, actorLabel, manifestId, capturedAt);
      const nextStyle: StyleRecord = {
        ...active,
        techPack: frozen,
        revision: active.revision + 1,
        updatedAt: capturedAt,
      };
      const project = { ...current.project, revision: current.project.revision + 1, updatedAt: capturedAt };
      assertWritable?.();
      await this.repository.saveProjectBundle({
        project,
        styles: current.styles.map((style) => style.id === active.id ? nextStyle : style),
        exportManifests: [manifest],
        expectedProjectRevision: current.project.revision,
      });
      const loaded = await this.reloadLoaded();
      const saved = loaded.exportManifests.find((candidate) => candidate.manifestId === manifestId);
      if (loaded.activeStyle.techPack.approval.state !== "FROZEN_FOR_SHARE"
        || loaded.activeStyle.techPack.approval.manifestId !== manifestId || !saved
        || !await verifyFrozenOutputManifest(saved, this.cryptoProvider)) {
        throw new ProjectRepositoryError("invalid-data", "The frozen Tech Pack share was not present with verified bytes after its atomic save.");
      }
      return saved;
    });
  }

  private async saveTechPackApprovalOverlay(
    candidate: TechPackRecord,
    time: string,
    expectedRevisionId: string,
    assertWritable?: () => void,
  ): Promise<LoadedProject> {
    const current = this.loaded;
    const active = current.activeStyle;
    const head = current.styleRevisions.find((revision) => revision.revisionId === active.revisionHeadId);
    if (active.archivedAt !== null) throw new ProjectRepositoryError("invalid-data", "Archived styles are read-only; restore this style before changing review state.");
    if (!head || head.revisionId !== expectedRevisionId || active.revisionHeadId !== expectedRevisionId
      || !await verifyStyleRevision(head, this.cryptoProvider) || head.payload.payloadVersion !== 2
      || canonicalizeJcs(techPackRevisionContent(head.payload.techPack))
        !== canonicalizeJcs(techPackRevisionContent(active.techPack))) {
      throw new ProjectRepositoryError("conflict", "The saved Tech Pack changed before its review state could be stored. Reload the project and try again.");
    }
    const parsed = parseTechPackRecord(candidate);
    if (!parsed.ok || parsed.value.revisionId !== expectedRevisionId
      || canonicalizeJcs(techPackRevisionContent(parsed.value)) !== canonicalizeJcs(techPackRevisionContent(active.techPack))) {
      throw new ProjectRepositoryError("invalid-data", parsed.ok
        ? "A review-state change cannot edit the saved Tech Pack content."
        : parsed.error);
    }
    const nextStyle: StyleRecord = {
      ...active,
      techPack: parsed.value,
      revision: active.revision + 1,
      updatedAt: time,
    };
    const project = { ...current.project, revision: current.project.revision + 1, updatedAt: time };
    assertWritable?.();
    await this.repository.saveProjectBundle({
      project,
      styles: current.styles.map((style) => style.id === active.id ? nextStyle : style),
      expectedProjectRevision: current.project.revision,
    });
    return this.reloadLoaded();
  }

  private async saveDesignInQueue(design: SavedDesign, forceRevision: boolean): Promise<LoadedProject> {
      const current = this.loaded;
      if (isCustomOneSizeStyle(current.activeStyle) && design.workspace.garment !== current.activeStyle.recipeId) {
        throw new ProjectRepositoryError("invalid-data", "A custom one-size style cannot change its recipe.");
      }
      if (isCustomOneSizeStyle(current.activeStyle) && design.workspace.exportStep !== 0) {
        throw new ProjectRepositoryError("invalid-data", "A custom one-size style must stay on export step 0.");
      }
      const time = monotonicTimestamp(this.now(), current.project.updatedAt, current.activeStyle.updatedAt,
        current.activeStyle.techPack.updatedAt);
      let techPack = current.activeStyle.techPack;
      if (techPack.recipeId !== design.workspace.garment) {
        const emptyPrior = createEmptyTechPackRecord(
          techPack.styleId, techPack.recipeId, techPack.createdAt, techPack.createdAt,
        );
        const unboundForRecipeCheck = {
          ...techPack,
          revisionId: null,
          revisionNumber: 0,
          updatedAt: techPack.createdAt,
          approval: { state: "DRAFT" as const, revisionId: null, scopeFieldIds: [], changedBy: null, changedAt: null, manifestId: null },
        };
        if (canonicalizeJcs(techPackRevisionContent(unboundForRecipeCheck))
          !== canonicalizeJcs(techPackRevisionContent(emptyPrior))) {
          throw new ProjectRepositoryError(
            "invalid-data",
            "This style has T01 data for its current recipe. Create a separate style instead of moving pack facts across recipes.",
          );
        }
        techPack = createEmptyTechPackRecord(current.activeStyle.id, design.workspace.garment, time, time);
      }
      const previousObservations = current.fieldObservations.find((record) => record.styleId === current.activeStyle.id);
      if (!previousObservations) throw new ProjectRepositoryError("invalid-data", "The active style has no field history record.");
      const style: StyleRecord = {
        ...current.activeStyle,
        name: followGarmentName(current.activeStyle.name, current.activeStyle.recipeId, design.workspace.garment,
          current.styles.filter((other) => other.id !== current.activeStyle.id).map((other) => other.name)),
        recipeId: design.workspace.garment,
        recipePresetId: design.workspace.targetStyle,
        design,
        techPack,
        revision: current.activeStyle.revision + 1,
        updatedAt: time,
      };
      const observations = reconcileDesignFieldObservations(previousObservations, style, design, time);
      const head = current.styleRevisions.find((record) => record.revisionId === current.activeStyle.revisionHeadId);
      if (!head) throw new ProjectRepositoryError("invalid-data", "The active style has no verified immutable revision head.");
      const designChanged = !styleRevisionDesignMatches(head, design);
      const techPackChanged = head.payload.payloadVersion === 2
        && canonicalizeJcs(techPackRevisionContent(head.payload.techPack))
          !== canonicalizeJcs(techPackRevisionContent(techPack));
      const shouldCreateRevision = forceRevision || designChanged || techPackChanged;
      const revisionId = shouldCreateRevision ? this.revisionIdFactory() : null;
      const nextTechPack = revisionId
        ? bindTechPackToRevision(techPack, revisionId, head.revisionNumber + 1, time)
        : techPack;
      const newRevision = revisionId
        ? await createStyleRevision({
          styleId: style.id,
          revisionId,
          parentRevisionId: head.revisionId,
          revisionNumber: head.revisionNumber + 1,
          design,
          fieldObservations: observations,
          artwork: await revisionArtworkDigests(design, this.artworkStore, this.cryptoProvider),
          techPack: nextTechPack,
          createdAt: time,
        }, this.cryptoProvider)
        : null;
      const updatedStyle = newRevision ? { ...style, techPack: nextTechPack, revisionHeadId: newRevision.revisionId } : style;
      const project = {
        ...current.project,
        revision: current.project.revision + 1,
        updatedAt: time,
      };
      await this.repository.saveProjectBundle({
        project,
        styles: current.styles.map((candidate) => candidate.id === style.id ? updatedStyle : candidate),
        fieldObservations: [observations],
        styleRevisions: newRevision ? [newRevision] : [],
        clearRecoveryStyleIds: [style.id],
        expectedProjectRevision: current.project.revision,
      });
      return this.reloadLoaded();
  }

  compareStyleRevisions(leftId: string, rightId: string): readonly string[] {
    const left = this.loaded.styleRevisions.find((revision) => revision.styleId === this.loaded.activeStyle.id && revision.revisionId === leftId);
    const right = this.loaded.styleRevisions.find((revision) => revision.styleId === this.loaded.activeStyle.id && revision.revisionId === rightId);
    if (!left || !right) throw new ProjectRepositoryError("not-found", "Choose two revisions from the current style history.");
    return [
      ...changedPaths(left.payload.design, right.payload.design).map((path) => `design.${path}`),
      ...changedPaths(left.payload.fieldObservations, right.payload.fieldObservations).map((path) => `fieldObservations.${path}`),
    ];
  }

  async restoreStyleRevision(revisionId: string): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const revision = this.loaded.styleRevisions.find((candidate) => candidate.styleId === this.loaded.activeStyle.id && candidate.revisionId === revisionId);
      if (!revision || !await verifyStyleRevision(revision, this.cryptoProvider)) {
        throw new ProjectRepositoryError("invalid-data", "The selected revision is missing or failed its integrity check.");
      }
      const actualAssets = await revisionArtworkDigests(revision.payload.design, this.artworkStore, this.cryptoProvider);
      if (canonicalizeJcs(actualAssets) !== canonicalizeJcs(revision.payload.artwork)) {
        throw new ProjectRepositoryError("invalid-data", "The selected revision's source artwork has changed or is unavailable; restore was not applied.");
      }
      return this.saveDesignInQueue(revision.payload.design, true);
    });
  }

  async freezeOutputs(
    artifacts: readonly FrozenArtifactInput[],
    selectedSizes: readonly { readonly sizeId: string; readonly label: string }[],
    unresolved: readonly string[],
    expectedRevisionId: string,
    metadata: {
      readonly schemaVersion?: 1 | 2 | typeof VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION;
      readonly approvalRefs?: readonly string[];
      readonly gradePlanFreeze?: { readonly record: GradePlanRecord; readonly approvalRef: string };
    } = {},
  ): Promise<FrozenOutputManifestRecord> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const revision = current.styleRevisions.find((candidate) => candidate.revisionId === current.activeStyle.revisionHeadId);
      if (!revision || revision.revisionId !== expectedRevisionId) {
        throw new ProjectRepositoryError("conflict", "The saved style changed while outputs were being prepared; retry the capture.");
      }
      const capturedAt = monotonicTimestamp(this.now(), current.project.updatedAt, current.activeStyle.updatedAt);
      const manifest = await createFrozenOutputManifest({
        manifestId: this.revisionIdFactory(),
        styleId: current.activeStyle.id,
        revision,
        capturedAt,
        selectedSizes,
        unresolved,
        artifacts,
        schemaVersion: metadata.schemaVersion,
        approvalRefs: metadata.approvalRefs,
      }, this.cryptoProvider);
      const project = { ...current.project, revision: current.project.revision + 1, updatedAt: capturedAt };
      await this.repository.saveProjectBundle({
        project,
        styles: current.styles,
        exportManifests: [manifest],
        expectedProjectRevision: current.project.revision,
        ...(metadata.gradePlanFreeze ? { gradePlanFreeze: metadata.gradePlanFreeze } : {}),
      });
      const loaded = await this.reloadLoaded();
      const saved = loaded.exportManifests.find((candidate) => candidate.manifestId === manifest.manifestId);
      if (!saved) throw new ProjectRepositoryError("invalid-data", "The frozen output manifest was not present after its atomic save.");
      return saved;
    });
  }

  async readFrozenArtifact(manifestId: string, artifactId: string): Promise<{ readonly manifest: FrozenOutputManifestRecord; readonly artifact: FrozenOutputManifestRecord["artifacts"][number] }> {
    const manifest = this.loaded.exportManifests.find((candidate) => candidate.styleId === this.loaded.activeStyle.id && candidate.manifestId === manifestId);
    if (!manifest || !await verifyFrozenOutputManifest(manifest, this.cryptoProvider)) {
      throw new ProjectRepositoryError("invalid-data", "The frozen output capture or its artifact bytes failed integrity validation.");
    }
    const artifact = manifest.artifacts.find((candidate) => candidate.artifactId === artifactId);
    if (!artifact) throw new ProjectRepositoryError("not-found", "The selected frozen output file is not in this capture.");
    return { manifest, artifact };
  }

  async switchStyle(styleId: string): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const target = this.loaded.styles.find((style) => style.id === styleId);
      if (!target) throw new ProjectRepositoryError("not-found", "That style is not in this project.");
      if (target.archivedAt !== null) throw new ProjectRepositoryError("invalid-data", "Restore this archived style before switching to it.");
      if (target.id === this.loaded.activeStyle.id) return this.loaded;
      await this.repository.selectActiveStyle(
        this.loaded.project.id,
        target.id,
        this.loaded.project.revision,
        monotonicTimestamp(this.now(), this.loaded.project.updatedAt),
      );
      return this.reloadLoaded();
    });
  }

  async switchProject(projectId: string): Promise<LoadedProject> {
    return this.enqueue(async () => {
      if (projectId === this.loaded.project.id) return this.loaded;
      const loaded = await this.repository.selectActiveProject(projectId);
      this.loaded = await this.ensureRevisionHeads(loaded);
      return this.loaded;
    });
  }

  async createStyle(
    nameInput: string,
    design: SavedDesign,
    origin: Extract<InitialObservationOrigin, "first-run-default" | "copied-style"> = "copied-style",
  ): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const current = this.loaded;
      if (isCustomOneSizeStyle(current.activeStyle) && origin !== "first-run-default") {
        const recipeId = design.workspace.garment;
        if (recipeId !== current.activeStyle.recipeId) {
          throw new ProjectRepositoryError("invalid-data", "A custom one-size style cannot change its recipe.");
        }
        const key = captureKey(current.activeStyle.id, recipeId);
        let capture = this.captureRecords.get(key) ?? null;
        if (!capture) capture = await this.repository.readMeasurementCapture(current.activeStyle.id, recipeId);
        if (!capture) throw new ProjectRepositoryError("not-found", "A custom one-size style cannot be duplicated without its source capture.");
        this.captureRecords.set(key, capture);
        return this.createCustomSizeStyleInQueue(nameInput, design, capture);
      }
      const name = cleanedName(nameInput);
      ensureUniqueName(name, current.styles);
      const time = monotonicTimestamp(this.now(), current.project.updatedAt);
      const id = this.idFactory();
      const style: StyleRecord = {
        schemaVersion: STYLE_RECORD_VERSION,
        id,
        projectId: current.project.id,
        name,
        recipeId: design.workspace.garment,
        recipePresetId: design.workspace.targetStyle,
        createdAt: time,
        updatedAt: time,
        revision: 1,
        archivedAt: null,
        revisionHeadId: null,
        design,
        techPack: createEmptyTechPackRecord(id, design.workspace.garment, time, time),
      };
      const observations = createFieldObservationRecord(style, time, origin);
      const revisionId = this.revisionIdFactory();
      const techPack = bindTechPackToRevision(style.techPack, revisionId, 1, time);
      const revision = await createStyleRevision({
        styleId: style.id,
        revisionId,
        parentRevisionId: null,
        revisionNumber: 1,
        design,
        fieldObservations: observations,
        artwork: await revisionArtworkDigests(design, this.artworkStore, this.cryptoProvider),
        techPack,
        createdAt: time,
      }, this.cryptoProvider);
      const versionedStyle = { ...style, techPack, revisionHeadId: revision.revisionId };
      const project = {
        ...current.project,
        styleIds: [...current.project.styleIds, id],
        activeStyleId: id,
        revision: current.project.revision + 1,
        updatedAt: time,
      };
      await this.repository.saveProjectBundle({
        project,
        styles: [...current.styles, versionedStyle],
        fieldObservations: [observations],
        styleRevisions: [revision],
        expectedProjectRevision: current.project.revision,
      });
      return this.reloadLoaded();
    });
  }

  /** Loads the active style's explicit grade-plan record without changing its design revision. */
  async loadGradePlan(recipeId: string): Promise<GradePlanRecord | null> {
    return this.enqueue(async () => {
      const style = this.loaded.activeStyle;
      const plan = await this.repository.readGradePlan(style.id, recipeId);
      const otherPlans = (this.loaded.gradePlans ?? []).filter((record) =>
        record.styleId !== style.id || record.recipeId !== recipeId);
      this.loaded = {
        ...this.loaded,
        ...(plan || otherPlans.length > 0 ? { gradePlans: [...otherPlans, ...(plan ? [plan] : [])] } : { gradePlans: undefined }),
      };
      return plan;
    });
  }

  /** Saves one plan with compare-and-swap while leaving project/style revisions untouched. */
  async saveGradePlan(record: GradePlanRecord): Promise<GradePlanRecord> {
    return this.enqueue(async () => {
      const current = this.loaded;
      if (record.projectId !== current.project.id || record.styleId !== current.activeStyle.id) {
        throw new ProjectRepositoryError("conflict", "The active project or style changed before the grade plan was saved.");
      }
      const prior = (current.gradePlans ?? []).find((candidate) =>
        candidate.styleId === record.styleId && candidate.recipeId === record.recipeId);
      const saved = await this.repository.saveGradePlan(record, prior?.revision ?? null);
      const otherPlans = (current.gradePlans ?? []).filter((candidate) =>
        candidate.styleId !== saved.styleId || candidate.recipeId !== saved.recipeId);
      this.loaded = { ...current, gradePlans: [...otherPlans, saved] };
      return saved;
    });
  }

  /**
   * Materializes a ready guided capture as a new custom one-size style. The
   * style, its initial revision/provenance, and a newly identified copy of the
   * capture are committed together; the source style and its capture remain
   * untouched.
   */
  async createCustomSizeStyle(nameInput: string, design: SavedDesign): Promise<LoadedProject> {
    return this.enqueue(() => this.createCustomSizeStyleInQueue(nameInput, design));
  }

  private async createCustomSizeStyleInQueue(
    nameInput: string,
    design: SavedDesign,
    suppliedCapture?: MeasurementCaptureRecord,
  ): Promise<LoadedProject> {
      const current = this.loaded;
      const source = current.activeStyle;
      const recipeId = design.workspace.garment;
      const cachedCapture = suppliedCapture ?? this.captureRecords.get(captureKey(source.id, recipeId));
      if (!cachedCapture || cachedCapture.styleId !== source.id || cachedCapture.projectId !== current.project.id
        || cachedCapture.recipeId !== recipeId) {
        throw new ProjectRepositoryError("not-found", "Save the completed guided capture before creating its custom style.");
      }
      const name = cleanedName(nameInput);
      ensureUniqueName(name, current.styles);
      const time = monotonicTimestamp(this.now(), current.project.updatedAt, source.updatedAt,
        cachedCapture.updatedAt, cachedCapture.session.updatedAt);
      const id = this.idFactory();
      const observationsSeed: StyleRecord = {
        schemaVersion: CUSTOM_STYLE_RECORD_VERSION,
        id,
        projectId: current.project.id,
        name,
        recipeId,
        recipePresetId: design.workspace.targetStyle,
        createdAt: time,
        updatedAt: time,
        revision: 1,
        archivedAt: null,
        revisionHeadId: null,
        sizeMode: CUSTOM_ONE_SIZE_MODE,
        design,
        techPack: createEmptyTechPackRecord(id, recipeId, time, time),
      };
      const session: MeasurementCaptureSession = {
        ...cachedCapture.session,
        id: this.idFactory(),
        styleId: id,
        revision: cachedCapture.session.revision + 1,
        updatedAt: monotonicTimestamp(time, cachedCapture.session.updatedAt),
      };
      const capture: MeasurementCaptureRecord = {
        ...cachedCapture,
        styleId: id,
        projectId: current.project.id,
        revision: 1,
        updatedAt: time,
        session,
        drafts: cachedCapture.drafts.map((draft) => ({ ...draft })),
      };
      const observations = createFieldObservationRecordFromCapture(observationsSeed, time, session);
      const revisionId = this.revisionIdFactory();
      const techPack = bindTechPackToRevision(observationsSeed.techPack, revisionId, 1, time);
      const revision = await createStyleRevision({
        styleId: id,
        revisionId,
        parentRevisionId: null,
        revisionNumber: 1,
        design,
        fieldObservations: observations,
        artwork: await revisionArtworkDigests(design, this.artworkStore, this.cryptoProvider),
        techPack,
        createdAt: time,
      }, this.cryptoProvider);
      const style: StyleRecord = { ...observationsSeed, techPack, revisionHeadId: revision.revisionId };
      const project = {
        ...current.project,
        styleIds: [...current.project.styleIds, id],
        activeStyleId: id,
        revision: current.project.revision + 1,
        updatedAt: time,
      };
      await this.repository.saveProjectBundle({
        project,
        styles: [...current.styles, style],
        fieldObservations: [observations],
        styleRevisions: [revision],
        measurementCaptures: [capture],
        expectedProjectRevision: current.project.revision,
      });
      this.captureRecords.set(captureKey(id, recipeId), capture);
      try {
        return await this.reloadLoaded();
      } catch (error) {
        throw new CommittedCustomStyleReloadError(error);
      }
  }

  async renameActiveStyle(nameInput: string): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const previous = current.activeStyle;
      const name = cleanedName(nameInput);
      ensureUniqueName(name, current.styles, previous.id);
      const time = monotonicTimestamp(this.now(), current.project.updatedAt, previous.updatedAt);
      const style = { ...previous, name, revision: previous.revision + 1, updatedAt: time };
      const project = { ...current.project, revision: current.project.revision + 1, updatedAt: time };
      await this.repository.saveProjectBundle({
        project,
        styles: current.styles.map((candidate) => candidate.id === style.id ? style : candidate),
        expectedProjectRevision: current.project.revision,
      });
      return this.reloadLoaded();
    });
  }

  async archiveStyle(styleId: string): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const target = current.styles.find((style) => style.id === styleId);
      if (!target) throw new ProjectRepositoryError("not-found", "That style is not in this project.");
      if (target.id === current.activeStyle.id) throw new ProjectRepositoryError("invalid-data", "Switch to another style before archiving the active style.");
      if (target.archivedAt !== null) throw new ProjectRepositoryError("invalid-data", "That style is already archived.");
      const time = monotonicTimestamp(this.now(), current.project.updatedAt, target.updatedAt);
      return this.updateStyle(target, { archivedAt: time, revision: target.revision + 1, updatedAt: time });
    });
  }

  async restoreStyle(styleId: string): Promise<LoadedProject> {
    return this.enqueue(async () => {
      const current = this.loaded;
      const target = current.styles.find((style) => style.id === styleId);
      if (!target) throw new ProjectRepositoryError("not-found", "That style is not in this project.");
      if (target.archivedAt === null) throw new ProjectRepositoryError("invalid-data", "That style is already available.");
      const time = monotonicTimestamp(this.now(), current.project.updatedAt, target.updatedAt);
      return this.updateStyle(target, { archivedAt: null, revision: target.revision + 1, updatedAt: time });
    });
  }

  private async updateStyle(target: StyleRecord, update: Pick<StyleRecord, "archivedAt" | "revision" | "updatedAt">): Promise<LoadedProject> {
    const current = this.loaded;
    const style = { ...target, ...update };
    const project = { ...current.project, revision: current.project.revision + 1, updatedAt: update.updatedAt };
    await this.repository.saveProjectBundle({
      project,
      styles: current.styles.map((candidate) => candidate.id === style.id ? style : candidate),
      expectedProjectRevision: current.project.revision,
    });
    return this.reloadLoaded();
  }
}

export async function openProjectWorkflow(options: ProjectWorkflowOptions = {}): Promise<ProjectWorkflow> {
  const repository = await (options.openRepository ?? openProjectRepository)(options.repositoryOptions);
  let initializedFirstRun = false;
  try {
    let loaded = await repository.readActiveProject();
    if (!loaded) {
      const storage = options.storage ?? globalThis.localStorage;
      if (!storage) throw new ProjectRepositoryError("unavailable", "Local storage is unavailable; legacy data was not changed.");
      const saveJson = storage.getItem(LEGACY_SAVE_STORAGE_KEY);
      const recoveryJson = storage.getItem(LEGACY_RECOVERY_STORAGE_KEY);
      if (saveJson !== null || recoveryJson !== null) {
        try {
          await repository.migrateLegacy({
            saveJson,
            recoveryJson,
            projectId: (options.idFactory ?? uuid)(),
            styleId: (options.idFactory ?? uuid)(),
            migratedAt: (options.now ?? canonicalNow)(),
          });
        } catch (error) {
          loaded = await repository.readActiveProject();
          if (!loaded) throw error;
        }
      } else {
        try {
          await repository.initializeFirstRun(
            (options.idFactory ?? uuid)(),
            (options.idFactory ?? uuid)(),
            (options.now ?? canonicalNow)(),
          );
          initializedFirstRun = true;
        } catch (error) {
          loaded = await repository.readActiveProject();
          if (!loaded) throw error;
        }
      }
      loaded ??= await repository.readActiveProject();
    }
    if (!loaded) throw new ProjectRepositoryError("not-found", "Local project setup finished without an active style.");
    const revisionIdFactory = options.revisionIdFactory ?? uuid;
    const projects = typeof repository.listProjects === "function" ? await repository.listProjects() : [loaded];
    for (const project of projects) {
      const latest = typeof repository.loadProject === "function"
        ? await repository.loadProject(project.project.id) : project;
      if (latest && latest.styles.some((style) => style.revisionHeadId === null)) {
        const seeded = await seedRevisionHeadsWithRetry(
          repository,
          latest,
          options.artworkStore,
          revisionIdFactory,
          options.now ?? canonicalNow,
          options.repositoryOptions?.crypto,
        );
        if (seeded.project.id === loaded.project.id) loaded = seeded;
      }
    }
    if (typeof repository.listProjects === "function") loaded = await repository.readActiveProject();
    if (!loaded) throw new ProjectRepositoryError("not-found", "Revision initialization finished without an active style.");
    await verifyRevisionArtworkHistory(loaded, options.artworkStore, options.repositoryOptions?.crypto);
    return new ProjectWorkflow(
      repository,
      loaded,
      options.idFactory ?? uuid,
      options.now ?? canonicalNow,
      revisionIdFactory,
      options.artworkStore,
      options.repositoryOptions?.crypto,
      initializedFirstRun,
    );
  } catch (error) {
    repository.close();
    throw error;
  }
}
