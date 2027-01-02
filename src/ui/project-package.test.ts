import { webcrypto } from "node:crypto";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
// @ts-expect-error jsdom is a test runtime dependency without bundled TypeScript declarations.
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnzipPassThrough, Zip, ZipPassThrough } from "fflate";
import { GARMENTS, STANDARD_M, defaultGarmentOptions } from "../drafting";
import {
  appendSemanticEditOperations,
  createAnchorMoveOperation,
  emptySemanticEditDocument,
  semanticAnchorCatalog,
  semanticEditSourceFingerprint,
  undoSemanticEdit,
} from "../edit/semantic-edit";
import type { ArtworkAssetStore, StoredArtworkAsset } from "../surface/artwork-store";
import { DEFAULT_APPEARANCE } from "./appearance";
import { createFieldObservationRecord } from "./field-provenance";
import { ARTWORK_CATALOG } from "../surface/artwork-library/catalog";
import {
  BRAND_PROFILE_PROJECT_RECORD_VERSION,
  COLLECTION_PROJECT_RECORD_VERSION,
  SCENARIO_PROJECT_RECORD_VERSION,
  CUSTOM_ONE_SIZE_MODE,
  CUSTOM_STYLE_RECORD_VERSION,
  MEASUREMENT_CAPTURE_RECORD_VERSION,
  STYLE_RECORD_VERSION,
  migrateLegacyRecovery,
  migrateLegacySaveFile,
  type CustomOneSizeStyleRecord,
  type MeasurementCaptureRecord,
  type ProjectRecord,
  type RecoveryRecord,
  type StyleRecord,
} from "./project-records";
import { bindTechPackToRevision, type TechPackField, type TechPackFieldValue, type TechPackSemanticKind } from "./tech-pack-records";
import { emptyTechPackPomRecordSet } from "./tech-pack-sample-qa-records";
import { emptyTechPackOperationRecordSetV2, unresolvedTechPackOperation } from "./tech-pack-operation-records";
import { addCaptureReadingForField, createMeasurementCaptureSession } from "./measurement-capture";
import {
  approveGradePlan,
  configureGradePlan,
  createGradePlanDraft,
  reviewGradePlan,
  type GradePlanBaseBinding,
  type GradePlanRecord,
} from "./grade-plan";
import { DEFAULT_WORKSPACE, serialize, serializeRecovery } from "./persist";
import { openProjectRepository, type ProjectBundleSnapshot, type ProjectRepository } from "./project-repository";
import {
  createProjectPackage,
  importProjectPackage,
  PROJECT_PACKAGE_CAPTURE_VERSION,
  PROJECT_PACKAGE_CUSTOM_STYLE_VERSION,
  PROJECT_PACKAGE_GRADE_PLAN_VERSION,
  PROJECT_PACKAGE_BRAND_PROFILE_VERSION,
  PROJECT_PACKAGE_COLLECTION_VERSION,
  PROJECT_PACKAGE_SCENARIO_VERSION,
  PROJECT_PACKAGE_VERSION,
  PROJECT_PACKAGE_MAX_ASSETS,
  PROJECT_PACKAGE_MAX_BYTES,
  PROJECT_PACKAGE_MAX_CONTENT_BYTES,
  PROJECT_PACKAGE_MAX_FROZEN_MANIFESTS,
  PROJECT_PACKAGE_MAX_MANIFEST_BYTES,
  ProjectPackageError,
  readProjectPackage,
  type ProjectPackageArchive,
} from "./project-package";
import {
  createFrozenOutputManifest,
  createStyleRevision,
  FROZEN_ARTIFACT_IDS,
  FROZEN_VNECK_BAND_ARTIFACT_IDS,
  TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION,
  VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION,
  jcsSha256Hex,
  sha256Hex,
  verifyFrozenOutputManifest,
  type CurrentStyleRevisionPayload,
  type LegacyStyleRevisionPayload,
  type StyleRevisionRecord,
} from "./style-revisions";

const crypto = webcrypto as unknown as Crypto;
const TIME = "2026-09-24T16:00:00.000Z";
const PROJECT_ID = "a02b8322-8f57-46bb-9d16-16ac1fcf6811";
const STYLE_ID = "b53a1a03-ea2e-4c4f-82dc-14ac86a29895";
const SECOND_PROJECT_ID = "c502163f-10be-4dce-89c9-35de897e9814";
const SECOND_STYLE_ID = "daef445b-e352-47a4-a552-d10447e9df08";
const ASSET_ID = "local-1234567890abcdef1234567890abcdef-png";
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
let sequence = 0;
const repositories: ProjectRepository[] = [];

function revisionPack(style: StyleRecord, revisionId: string, revisionNumber: number, time = TIME) {
  return bindTechPackToRevision(style.techPack, revisionId, revisionNumber, time);
}

async function legacyV1Revision(source: StyleRevisionRecord): Promise<StyleRevisionRecord> {
  if (source.payload.payloadVersion !== 2) return source;
  const current = source.payload as CurrentStyleRevisionPayload;
  const payload: LegacyStyleRevisionPayload = {
    payloadVersion: 1,
    styleId: current.styleId,
    revisionId: current.revisionId,
    parentRevisionId: current.parentRevisionId,
    revisionNumber: current.revisionNumber,
    ruleVersions: current.ruleVersions,
    design: current.design,
    fieldObservations: current.fieldObservations,
    artwork: current.artwork,
  };
  return { ...source, payload, revisionContentDigest: await jcsSha256Hex(payload, crypto) };
}

function bundle(name = "Tee project", projectId = PROJECT_ID, styleId = STYLE_ID): { project: ProjectRecord; style: StyleRecord } {
  const surface = {
    "tee/Untitled tee": {
      styleName: "Untitled tee",
      placements: [{
        id: "front-mark", kind: "print", pieceRole: "body-front", widthCm: 4, heightCm: 3,
        transform: { dx: 0, dy: 0, scale: 1, rotationDeg: 0 }, zOrder: 1,
        sourceName: "Studio reference", assetId: ASSET_ID,
      }],
    },
  };
  const migrated = migrateLegacySaveFile({
    json: serialize(STANDARD_M, "#3A4150", {}, undefined, undefined, surface),
    projectId,
    styleId,
    migratedAt: TIME,
    projectName: name,
  });
  if (!migrated.ok) throw new Error(migrated.error);
  return migrated.value;
}

function recoveryRecord(styleId = STYLE_ID): RecoveryRecord {
  const payload = {
    savedAt: 123,
    measurements: { ...STANDARD_M, chest: null },
    rawMeasurements: { chest: "", neck: "40" },
    fabric: "#3A4150",
    appearance: DEFAULT_APPEARANCE,
    garmentOptions: { tee: {} },
    rawOptions: { tee: {} },
    workspace: DEFAULT_WORKSPACE,
    materialSelectionExplicit: false,
    surface: {},
    rawNestingIntelligence: { buffer: "10", available: "", napAware: true },
  };
  const migrated = migrateLegacyRecovery(styleId, serializeRecovery(payload));
  if (!migrated.ok) throw new Error(migrated.error);
  return migrated.value;
}

function memoryAssets(): ArtworkAssetStore & { records: Map<string, StoredArtworkAsset> } {
  const records = new Map<string, StoredArtworkAsset>();
  return {
    records,
    async put(asset) {
      if (records.has(asset.assetId)) throw new Error("Artwork already exists.");
      records.set(asset.assetId, asset);
    },
    async get(id) { return records.get(id) ?? null; },
    async remove(id) { records.delete(id); },
  };
}

async function repository(): Promise<ProjectRepository> {
  const result = await openProjectRepository({
    name: `project-package-test-${++sequence}`,
    factory: new IDBFactory(),
    crypto,
  });
  repositories.push(result);
  return result;
}

function inspector(file: File) {
  return Promise.resolve({ name: file.name, mimeType: file.type as "image/png", blob: file });
}

function deterministicUuidFactory(): () => string {
  let next = 1;
  return () => `77777777-7777-4777-8777-${(next++).toString(16).padStart(12, "0")}`;
}

async function createSourcePackage(assets = memoryAssets(), projectName = "Tee project"): Promise<{
  blob: Blob;
  assets: ReturnType<typeof memoryAssets>;
}> {
  const source = bundle(projectName);
  assets.records.set(ASSET_ID, {
    assetId: ASSET_ID, name: "front.png", mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
  });
  const blob = await createProjectPackage({ project: source.project, styles: [source.style], recoveries: [] }, assets, { crypto });
  return { blob, assets };
}

async function createFrozenSourcePackage(): Promise<{
  blob: Blob;
  project: ProjectRecord;
  style: StyleRecord;
  observations: ReturnType<typeof createFieldObservationRecord>;
  revision: Awaited<ReturnType<typeof createStyleRevision>>;
  manifest: Awaited<ReturnType<typeof createFrozenOutputManifest>>;
}> {
  const source = bundle("Frozen package", SECOND_PROJECT_ID, SECOND_STYLE_ID);
  const { assetId: _assetId, ...placement } = source.style.design.surface["tee/Untitled tee"]!.placements[0] as import("../surface/placement").ArtworkPlacement;
  const style: StyleRecord = {
    ...source.style,
    revisionHeadId: null,
    design: {
      ...source.style.design,
      surface: { "tee/Untitled tee": { styleName: "Untitled tee", placements: [placement] } },
    },
  };
  const observations = createFieldObservationRecord(style, TIME, "existing-local-style");
  const techPack = revisionPack(style, "11111111-1111-4111-8111-111111111111", 1);
  const revision = await createStyleRevision({
    styleId: style.id,
    revisionId: "11111111-1111-4111-8111-111111111111",
    parentRevisionId: null,
    revisionNumber: 1,
    createdAt: TIME,
    design: style.design,
    fieldObservations: observations,
    artwork: [],
    techPack,
  }, crypto);
  const currentStyle = { ...style, revisionHeadId: revision.revisionId, techPack };
  const outputText = "<svg xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0\"/></svg>";
  const manifest = await createFrozenOutputManifest({
    manifestId: "22222222-2222-4222-8222-222222222222",
    styleId: currentStyle.id,
    revision,
    capturedAt: TIME,
    selectedSizes: [{ sizeId: "m", label: "M" }],
    unresolved: ["Physical fit, formal approval, supplier requirements and factory acceptance are not verified."],
    artifacts: FROZEN_ARTIFACT_IDS.map((artifactId) => {
      const extension = artifactId.includes("dxf") ? "dxf" : artifactId.endsWith("svg") ? "svg" : "pdf";
      return {
        artifactId,
        extension,
        displayName: `${artifactId}.${extension}`,
        mediaType: extension === "svg" ? "image/svg+xml" : extension === "dxf" ? "image/vnd.dxf" : "application/pdf",
        content: outputText,
      };
    }),
  }, crypto);
  const blob = await createProjectPackage({
    project: source.project,
    styles: [currentStyle],
    recoveries: [],
    fieldObservations: [observations],
    styleRevisions: [revision],
    exportManifests: [manifest],
  }, memoryAssets(), { crypto });
  return { blob, project: source.project, style: currentStyle, observations, revision, manifest };
}

async function createTwoAssetArchive(): Promise<{
  archive: Awaited<ReturnType<typeof readProjectPackage>>;
  ids: string[];
}> {
  const source = bundle();
  const ids = [1, 2].map((value) => `local-${value.toString(16).padStart(32, "0")}-png`);
  const [surfaceKey, surfaceRecord] = Object.entries(source.style.design.surface)[0]!;
  const first = (surfaceRecord.placements as readonly import("../surface/placement").ArtworkPlacement[])[0]!;
  const style: StyleRecord = {
    ...source.style,
    design: {
      ...source.style.design,
      surface: {
        ...source.style.design.surface,
        [surfaceKey]: {
          ...surfaceRecord,
          placements: ids.map((assetId, index) => ({
            ...first,
            id: `two-asset-${index}`,
            sourceName: `Two asset ${index}`,
            assetId,
          })),
        },
      },
    },
  };
  const project = { ...source.project, styleIds: [style.id], activeStyleId: style.id };
  const assets = memoryAssets();
  ids.forEach((assetId, index) => assets.records.set(assetId, {
    assetId,
    name: `two-${index}.png`,
    mimeType: "image/png",
    blob: new Blob([PNG, new Uint8Array([index])], { type: "image/png" }),
  }));
  const blob = await createProjectPackage({ project, styles: [style], recoveries: [] }, assets, { crypto });
  return { archive: await readProjectPackage(blob, { crypto }), ids };
}

function snapshotWithArtworkRefs(assetIds: readonly string[]): {
  project: ProjectRecord;
  styles: StyleRecord[];
  recoveries: [];
} {
  const source = bundle();
  const [surfaceKey, surfaceRecord] = Object.entries(source.style.design.surface)[0]!;
  const placement = (surfaceRecord.placements as readonly import("../surface/placement").ArtworkPlacement[])[0]!;
  const style: StyleRecord = {
    ...source.style,
    design: {
      ...source.style.design,
      surface: {
        ...source.style.design.surface,
        [surfaceKey]: {
          ...surfaceRecord,
          placements: assetIds.map((assetId, index) => ({
            ...placement,
            id: "package-ref-" + index,
            sourceName: "Package reference " + index,
            assetId,
          })),
        },
      },
    },
  };
  return {
    project: { ...source.project, styleIds: [style.id], activeStyleId: style.id },
    styles: [style],
    recoveries: [],
  };
}

async function duplicateEntryZip(): Promise<Blob> {
  const parts: BlobPart[] = [];
  return new Promise((resolve, reject) => {
    const zip = new Zip((error, chunk, final) => {
      if (error) { reject(error); return; }
      if (chunk.byteLength > 0) parts.push(chunk);
      if (final) resolve(new Blob(parts, { type: "application/zip" }));
    });
    for (const value of [1, 2]) {
      const entry = new ZipPassThrough("duplicate.bin");
      zip.add(entry);
      entry.push(new Uint8Array([value]), true);
    }
    zip.end();
  });
}

async function storedZip(entries: readonly { path: string; bytes: Uint8Array }[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  return new Promise((resolve, reject) => {
    const zip = new Zip((error, chunk, final) => {
      if (error) { reject(error); return; }
      if (chunk.byteLength > 0) parts.push(chunk);
      if (final) resolve(new Blob(parts, { type: "application/zip" }));
    });
    for (const entry of entries) {
      const file = new ZipPassThrough(entry.path);
      zip.add(file);
      file.push(entry.bytes, true);
    }
    zip.end();
  });
}

async function replacePackageManifest(
  source: Blob,
  mutate: (manifest: Record<string, unknown>) => void,
  resign = true,
): Promise<Blob> {
  const archive = await readProjectPackage(source, { crypto });
  const manifest = JSON.parse(JSON.stringify(archive.manifest)) as Record<string, unknown>;
  mutate(manifest);
  if (resign) {
    const { packageSha256: _oldDigest, ...body } = manifest;
    const canonical = (value: unknown): string => {
      if (value === null || typeof value !== "object") return JSON.stringify(value);
      if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
      const record = value as Record<string, unknown>;
      return "{" + Object.keys(record).sort().map((key) => JSON.stringify(key) + ":" + canonical(record[key])).join(",") + "}";
    };
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(body)));
    manifest.packageSha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  const entries = [{ path: "manifest.json", bytes: new TextEncoder().encode(JSON.stringify(manifest)) }];
  for (const asset of archive.manifest.assets) {
    const entry = archive.entries.get(asset.path)!;
    entries.push({
      path: entry.path,
      bytes: new Uint8Array(await archive.blob.slice(entry.dataOffset, entry.dataOffset + entry.uncompressedSize).arrayBuffer()),
    });
  }
  const originalFrozen = archive.manifest.exportManifests ?? [];
  const revisedFrozen = Array.isArray(manifest.exportManifests)
    ? manifest.exportManifests as Array<Record<string, unknown>>
    : [];
  for (const revised of revisedFrozen) {
    if (typeof revised.manifestId !== "string" || !Array.isArray(revised.artifacts)) continue;
    const original = originalFrozen.find((record) => record.manifestId === revised.manifestId) ?? originalFrozen[0];
    if (!original) continue;
    for (const item of revised.artifacts) {
      if (typeof item !== "object" || item === null || typeof (item as Record<string, unknown>).archivePath !== "string") continue;
      const artifactId = (item as Record<string, unknown>).artifactId;
      const sourceArtifact = original.artifacts.find((artifact) => artifact.artifactId === artifactId) ?? original.artifacts[0];
      if (!sourceArtifact) continue;
      const entry = archive.entries.get(sourceArtifact.archivePath)!;
      entries.push({
        path: (item as Record<string, unknown>).archivePath as string,
        bytes: new Uint8Array(await archive.blob.slice(entry.dataOffset, entry.dataOffset + entry.uncompressedSize).arrayBuffer()),
      });
    }
  }
  return storedZip(entries);
}

async function rewritePackageBytes(
  source: Blob,
  rewrite: (path: string, bytes: Uint8Array) => Uint8Array,
): Promise<Blob> {
  const archive = await readProjectPackage(source, { crypto });
  const entries = await Promise.all([...archive.entries.values()].map(async (entry) => ({
    path: entry.path,
    bytes: rewrite(entry.path, new Uint8Array(await archive.blob.slice(
      entry.dataOffset,
      entry.dataOffset + entry.uncompressedSize,
    ).arrayBuffer())),
  })));
  return storedZip(entries);
}

async function makeVersionOnePackage(source: Blob): Promise<Blob> {
  const archive = await readProjectPackage(source, { crypto });
  const manifest = JSON.parse(JSON.stringify(archive.manifest)) as Record<string, unknown>;
  manifest.packageVersion = 1;
  delete manifest.fieldObservations;
  delete manifest.styleRevisions;
  delete manifest.exportManifests;
  manifest.styles = (manifest.styles as Array<Record<string, unknown>>).map((style) => {
    const legacy: Record<string, unknown> = { ...style, schemaVersion: 3 };
    delete legacy.revisionHeadId;
    delete legacy.techPack;
    if (typeof legacy.design === "object" && legacy.design !== null) {
      const { semanticEdits: _semanticEdits, ...legacyDesign } = legacy.design as Record<string, unknown>;
      legacy.design = legacyDesign;
    }
    return legacy;
  });
  manifest.assets = (manifest.assets as Array<Record<string, unknown>>).map((asset) => ({
    ...asset,
    attribution: ["Studio reference"],
  }));
  const { packageSha256: _oldDigest, ...body } = manifest;
  const canonical = (value: unknown): string => {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(",")}}`;
  };
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(body)));
  manifest.packageSha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const entries = [{ path: "manifest.json", bytes: new TextEncoder().encode(JSON.stringify(manifest)) }];
  for (const asset of archive.manifest.assets) {
    const entry = archive.entries.get(asset.path)!;
    entries.push({
      path: entry.path,
      bytes: new Uint8Array(await archive.blob.slice(entry.dataOffset, entry.dataOffset + entry.uncompressedSize).arrayBuffer()),
    });
  }
  return storedZip(entries);
}

async function makeVersionTwoPackage(source: Blob): Promise<Blob> {
  return replacePackageManifest(source, (manifest) => {
    manifest.packageVersion = 2;
    delete manifest.styleRevisions;
    delete manifest.exportManifests;
    manifest.styles = (manifest.styles as Array<Record<string, unknown>>).map((style) => {
      const legacy: Record<string, unknown> = { ...style, schemaVersion: 3 };
      delete legacy.revisionHeadId;
      delete legacy.techPack;
      return legacy;
    });
    manifest.assets = (manifest.assets as Array<Record<string, unknown>>).map((asset) => ({
      ...asset,
      attribution: ["Studio reference"],
    }));
  });
}

function zipCallback(zip: Zip): (error: Error | null, chunk: Uint8Array, final: boolean) => void {
  return (zip as unknown as {
    ondata: (error: Error | null, chunk: Uint8Array, final: boolean) => void;
  }).ondata;
}

function findPackageEocd(bytes: Uint8Array): number {
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 22 - 0xffff); index -= 1) {
    if (new DataView(bytes.buffer, bytes.byteOffset + index, 4).getUint32(0, true) === 0x06054b50) return index;
  }
  throw new Error("Test ZIP did not contain an end-of-central-directory record.");
}

async function pressurePackage(label: string, assetSizes: readonly number[]): Promise<{
  packageBytes: number;
  copiedAssetBytes: number;
}> {
  const source = bundle(`Pressure ${label}`);
  const assetIds = assetSizes.map((_, index) => `local-${(index + 1).toString(16).padStart(32, "0")}-png`);
  const surfaceEntries = Object.entries(source.style.design.surface);
  const [surfaceKey, surfaceRecord] = surfaceEntries[0]!;
  const sourcePlacement = (surfaceRecord.placements as readonly import("../surface/placement").ArtworkPlacement[])[0]!;
  const placements = assetIds.map((assetId, index) => ({
    ...sourcePlacement,
    id: `pressure-${index}`,
    sourceName: `Pressure artwork ${index}`,
    assetId,
  }));
  const style: StyleRecord = {
    ...source.style,
    design: {
      ...source.style.design,
      surface: {
        ...source.style.design.surface,
        [surfaceKey]: { ...surfaceRecord, placements },
      },
    },
  };
  const project = { ...source.project, styleIds: [style.id], activeStyleId: style.id };
  const sourceAssets = memoryAssets();
  const blobs = new Map<number, Blob>();
  for (const size of new Set(assetSizes)) blobs.set(size, new Blob([new Uint8Array(size).fill(0x5a)], { type: "image/png" }));
  assetIds.forEach((assetId, index) => sourceAssets.records.set(assetId, {
    assetId,
    name: `pressure-${index}.png`,
    mimeType: "image/png",
    blob: blobs.get(assetSizes[index]!)!,
  }));

  const started = performance.now();
  let peakRss = process.memoryUsage().rss;
  const sampleMemory = setInterval(() => { peakRss = Math.max(peakRss, process.memoryUsage().rss); }, 20);
  try {
    const archiveBlob = await createProjectPackage({ project, styles: [style], recoveries: [] }, sourceAssets, { crypto });
    const archive = await readProjectPackage(archiveBlob, { crypto });
    expect(archive.manifest.assets).toHaveLength(assetSizes.length);
    expect(archive.manifest.assets.reduce((sum, asset) => sum + asset.byteLength, 0))
      .toBe(assetSizes.reduce((sum, size) => sum + size, 0));

    const target = await repository();
    const targetAssets = memoryAssets();
    const imported = await importProjectPackage(target, targetAssets, archive, false, {
      crypto,
      now: () => TIME,
      inspectAsset: inspector,
    });
    expect(imported).toMatchObject({ status: "imported", projectId: PROJECT_ID, importedAsCopy: false });
    expect(targetAssets.records.size).toBe(assetSizes.length);
    const copiedAssetBytes = [...targetAssets.records.values()].reduce((sum, asset) => sum + asset.blob.size, 0);
    expect(copiedAssetBytes).toBe(assetSizes.reduce((sum, size) => sum + size, 0));
    const elapsedMs = Math.round(performance.now() - started);
    console.info(`PROJECT_PACKAGE_PRESSURE ${JSON.stringify({
      label,
      assets: assetSizes.length,
      uncompressedBytes: copiedAssetBytes,
      archiveBytes: archiveBlob.size,
      elapsedMs,
      peakRssBytes: peakRss,
    })}`);
    return { packageBytes: archiveBlob.size, copiedAssetBytes };
  } finally {
    clearInterval(sampleMemory);
  }
}

afterEach(() => {
  for (const item of repositories.splice(0)) item.close();
  vi.restoreAllMocks();
});

describe("portable local project package", () => {
  it("exports migrated designs with original verified historical revision payloads", async () => {
    const source = await createFrozenSourcePackage();
    const workspace = { ...source.revision.payload.design.workspace };
    delete workspace.teeConstruction;
    delete workspace.starterOrigin;
    const payload = { ...source.revision.payload, design: { ...source.revision.payload.design, workspace } };
    const historical = { ...source.revision, payload, revisionContentDigest: await jcsSha256Hex(payload, crypto) };
    const original = JSON.stringify(historical);
    const snapshot = { project: source.project, styles: [source.style], recoveries: [], fieldObservations: [source.observations], styleRevisions: [historical], exportManifests: [] };
    const blob = await createProjectPackage(snapshot, memoryAssets(), { crypto });
    const archive = await readProjectPackage(blob, { crypto });
    expect(archive.manifest.styleRevisions).toEqual([historical]);
    expect(archive.manifest.styles).toEqual([source.style]);
    expect(JSON.stringify(historical)).toBe(original);
    const changedDesign = await replacePackageManifest(blob, (manifest) => {
      manifest.styles = (manifest.styles as StyleRecord[]).map(style => ({
        ...style, design: { ...style.design, measurements: { ...style.design.measurements, chest: 101 } },
      }));
    });
    await expect(readProjectPackage(changedDesign, { crypto })).rejects.toMatchObject({
      code: "invalid-package", message: expect.stringContaining("does not match its payload-v2 revision head"),
    });
    const wrongPayload = { ...payload, design: { ...payload.design, measurements: { ...payload.design.measurements, chest: 101 } } };
    const wrong = { ...historical, payload: wrongPayload, revisionContentDigest: await jcsSha256Hex(wrongPayload, crypto) };
    await expect(createProjectPackage({ ...snapshot, styleRevisions: [wrong] }, memoryAssets(), { crypto }))
      .rejects.toThrow("does not point to the latest immutable revision");
  });

  it("rejects inconsistent immutable history and resolves only proven artwork references", async () => {
    const source = await createFrozenSourcePackage();
    const base: ProjectBundleSnapshot = {
      project: source.project,
      styles: [source.style],
      recoveries: [],
      fieldObservations: [source.observations],
      styleRevisions: [source.revision],
      exportManifests: [source.manifest],
    };
    const emptyAssets = memoryAssets();
    const makePackage = (snapshot: Partial<ProjectBundleSnapshot>, store = emptyAssets) => createProjectPackage({
      ...base,
      ...snapshot,
    }, store, { crypto });

    await expect(makePackage({ styleRevisions: [{ ...source.revision, styleId: PROJECT_ID }] }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("outside this project") });
    await expect(makePackage({ styleRevisions: [{ ...source.revision, revisionContentDigest: "0".repeat(64) }] }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("failed integrity validation") });
    await expect(makePackage({ exportManifests: [{ ...source.manifest, packetDigest: "0".repeat(64) }] }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("failed integrity validation") });
    await expect(makePackage({
      styles: [{ ...source.style, revisionHeadId: "33333333-3333-4333-8333-333333333333" }],
    })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("latest immutable revision") });
    await expect(makePackage({ styleRevisions: [], exportManifests: [] }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("no included history") });
    await expect(makePackage({
      styles: [{ ...source.style, revisionHeadId: null }],
      fieldObservations: [],
      styleRevisions: [],
      exportManifests: [],
    }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("no field-history baseline") });

    const surfaceEntry = Object.entries(source.style.design.surface)[0]!;
    const originalPlacement = surfaceEntry[1].placements[0] as import("../surface/placement").ArtworkPlacement;
    const withAsset = (assetId: string, baseStyle = source.style): StyleRecord => ({
      ...baseStyle,
      revisionHeadId: null,
      design: {
        ...baseStyle.design,
        surface: {
          ...baseStyle.design.surface,
          [surfaceEntry[0]]: {
            ...surfaceEntry[1],
            placements: [{ ...originalPlacement, assetId }],
          },
        },
      },
    });
    const unknownBaseline = withAsset("unknown-reference");
    await expect(makePackage({
      styles: [unknownBaseline],
      fieldObservations: [createFieldObservationRecord(unknownBaseline, TIME, "existing-local-style")],
      styleRevisions: [],
      exportManifests: [],
    })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("not available in the local catalog") });

    const manyAssetIds = Array.from({ length: PROJECT_PACKAGE_MAX_ASSETS + 1 }, (_, index) =>
      `local-${(index + 1).toString(16).padStart(32, "0")}-png`);
    const manyReferences: StyleRecord = {
      ...source.style,
      revisionHeadId: null,
      design: {
        ...source.style.design,
        surface: {
          ...source.style.design.surface,
          [surfaceEntry[0]]: {
            ...surfaceEntry[1],
            placements: manyAssetIds.map((assetId, index) => ({
              ...originalPlacement,
              id: `package-ref-${index}`,
              assetId,
            })),
          },
        },
      },
    };
    await expect(createProjectPackage({
      project: source.project,
      styles: [manyReferences],
      recoveries: [],
      fieldObservations: [createFieldObservationRecord(manyReferences, TIME, "existing-local-style")],
    }, emptyAssets, { crypto })).rejects.toMatchObject({
      code: "limit-exceeded",
      message: expect.stringContaining("at most 128 referenced artwork files"),
    });

    const missingLocal = withAsset(ASSET_ID);
    await expect(makePackage({
      styles: [missingLocal],
      fieldObservations: [createFieldObservationRecord(missingLocal, TIME, "existing-local-style")],
      styleRevisions: [],
      exportManifests: [],
    })).rejects.toMatchObject({ code: "missing-asset", message: expect.stringContaining("disappeared from local storage") });

    const bundledAssetId = ARTWORK_CATALOG[0]!.assetId;
    const bundledBaseline = withAsset(bundledAssetId);
    const bundledArchive = await createProjectPackage({
      project: source.project,
      styles: [bundledBaseline],
      recoveries: [],
      fieldObservations: [createFieldObservationRecord(bundledBaseline, TIME, "existing-local-style")],
    }, emptyAssets, { crypto });
    const bundledRead = await readProjectPackage(bundledArchive, { crypto });
    expect(bundledRead.manifest.styleRevisions[0]?.payload.artwork).toMatchObject([
      { assetId: bundledAssetId, mimeType: ARTWORK_CATALOG[0]!.image.mimeType },
    ]);

    const historicalAssetStyle = withAsset(ASSET_ID);
    const historicalObservations = createFieldObservationRecord(historicalAssetStyle, TIME, "existing-local-style");
    const historicalTechPack = revisionPack(historicalAssetStyle, "33333333-3333-4333-8333-333333333333", 1);
    const first = await createStyleRevision({
      styleId: historicalAssetStyle.id,
      revisionId: "33333333-3333-4333-8333-333333333333",
      parentRevisionId: null,
      revisionNumber: 1,
      createdAt: TIME,
      design: historicalAssetStyle.design,
      fieldObservations: historicalObservations,
      artwork: [{ assetId: ASSET_ID, mimeType: "image/png", byteLength: PNG.byteLength, sha256: await sha256Hex(PNG, crypto) }],
      techPack: historicalTechPack,
    }, crypto);
    const latestTechPack = revisionPack(source.style, "44444444-4444-4444-8444-444444444444", 2);
    const latest = await createStyleRevision({
      styleId: source.style.id,
      revisionId: "44444444-4444-4444-8444-444444444444",
      parentRevisionId: first.revisionId,
      revisionNumber: 2,
      createdAt: TIME,
      design: source.style.design,
      fieldObservations: source.observations,
      artwork: [],
      techPack: latestTechPack,
    }, crypto);
    const historicalOnlyAsset = memoryAssets();
    historicalOnlyAsset.records.set(ASSET_ID, {
      assetId: ASSET_ID,
      name: "historical.png",
      mimeType: "image/png",
      blob: new Blob([PNG], { type: "image/png" }),
    });
    const historicalPackage = await createProjectPackage({
      project: source.project,
      styles: [{ ...source.style, revisionHeadId: latest.revisionId, techPack: latestTechPack }],
      recoveries: [],
      fieldObservations: [source.observations],
      styleRevisions: [first, latest],
    }, historicalOnlyAsset, { crypto });
    const historicalRead = await readProjectPackage(historicalPackage, { crypto });
    expect(historicalRead.manifest.assets.map((asset) => asset.assetId)).toContain(ASSET_ID);
  });

  it("enforces the immutable capture count and manifest-to-revision binding", async () => {
    const source = await createFrozenSourcePackage();
    const manyManifests = Array.from({ length: PROJECT_PACKAGE_MAX_FROZEN_MANIFESTS + 1 }, (_, index) => ({
      ...source.manifest,
      manifestId: `77777777-7777-4777-8777-${(index + 1).toString(16).padStart(12, "0")}`,
    }));
    await expect(createProjectPackage({
      project: source.project,
      styles: [source.style],
      recoveries: [],
      fieldObservations: [source.observations],
      styleRevisions: [source.revision],
      exportManifests: manyManifests,
    }, memoryAssets(), { crypto })).rejects.toMatchObject({
      code: "limit-exceeded",
      message: expect.stringContaining("at most 256 frozen output captures"),
    });

    const overLimitPackage = await replacePackageManifest(source.blob, (manifest) => {
      const original = (manifest.exportManifests as Array<Record<string, unknown>>)[0]!;
      manifest.exportManifests = manyManifests.map((record) => ({
        ...original,
        manifestId: record.manifestId,
        artifacts: (original.artifacts as Array<Record<string, unknown>>).map((artifact) => ({
          ...artifact,
          archivePath: `frozen/${record.manifestId}/${String(artifact.path).slice("artifacts/".length)}`,
        })),
      }));
    });
    await expect(readProjectPackage(overLimitPackage, { crypto })).rejects.toMatchObject({
      code: "limit-exceeded",
      message: expect.stringContaining("too many frozen output captures"),
    });

    const absentRevision = await createStyleRevision({
      styleId: source.style.id,
      revisionId: "88888888-8888-4888-8888-888888888888",
      parentRevisionId: source.revision.revisionId,
      revisionNumber: 2,
      createdAt: TIME,
      design: source.style.design,
      fieldObservations: source.observations,
      artwork: [],
      techPack: revisionPack(source.style, "88888888-8888-4888-8888-888888888888", 2),
    }, crypto);
    const absentManifest = await createFrozenOutputManifest({
      manifestId: "99999999-9999-4999-8999-999999999999",
      styleId: source.style.id,
      revision: absentRevision,
      capturedAt: TIME,
      selectedSizes: [{ sizeId: "m", label: "M" }],
      unresolved: ["Physical fit and factory acceptance are not verified."],
      artifacts: FROZEN_ARTIFACT_IDS.map((artifactId) => {
        const extension = artifactId.includes("dxf") ? "dxf" : artifactId.endsWith("svg") ? "svg" : "pdf";
        return {
          artifactId,
          extension,
          displayName: `${artifactId}.${extension}`,
          mediaType: extension === "svg" ? "image/svg+xml" : extension === "dxf" ? "image/vnd.dxf" : "application/pdf",
          content: "<svg xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0\"/></svg>",
        };
      }),
    }, crypto);
    await expect(createProjectPackage({
      project: source.project,
      styles: [source.style],
      recoveries: [],
      fieldObservations: [source.observations],
      styleRevisions: [source.revision],
      exportManifests: [absentManifest],
    }, memoryAssets(), { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("does not match an included immutable revision"),
    });
  }, 30_000);

  it("backs up a frozen artifact larger than the artwork cap but within its own limit", async () => {
    const source = await createFrozenSourcePackage();
    const largeBytes = 10 * 1024 * 1024 + 1;
    const largeManifest = await createFrozenOutputManifest({
      manifestId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      styleId: source.style.id,
      revision: source.revision,
      capturedAt: TIME,
      selectedSizes: [{ sizeId: "m", label: "M" }],
      unresolved: ["Physical fit and factory acceptance are not verified."],
      artifacts: FROZEN_ARTIFACT_IDS.map((artifactId, index) => {
        const extension = artifactId.includes("dxf") ? "dxf" : artifactId.endsWith("svg") ? "svg" : "pdf";
        return {
          artifactId,
          extension,
          displayName: `${artifactId}.${extension}`,
          mediaType: extension === "svg" ? "image/svg+xml" : extension === "dxf" ? "image/vnd.dxf" : "application/pdf",
          content: index === 0 ? "x".repeat(largeBytes) : "x",
        };
      }),
    }, crypto);
    const packed = await createProjectPackage({
      project: source.project,
      styles: [source.style],
      recoveries: [],
      fieldObservations: [source.observations],
      styleRevisions: [source.revision],
      exportManifests: [largeManifest],
    }, memoryAssets(), { crypto });
    const archive = await readProjectPackage(packed, { crypto });
    expect(archive.frozenManifests[0]?.artifacts[0]?.byteLength).toBe(largeBytes);
    expect(archive.frozenManifests[0]?.artifacts[0]?.bytes.size).toBe(largeBytes);
  }, 30_000);

  it("surfaces streaming ZIP writer failures and enforces the generated archive limit", async () => {
    const source = bundle("Writer failure");
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID,
      name: "front.png",
      mimeType: "image/png",
      blob: new Blob([PNG], { type: "image/png" }),
    });
    const snapshot = { project: source.project, styles: [source.style], recoveries: [] } as const;
    vi.spyOn(Zip.prototype, "terminate").mockImplementation(function (this: Zip) {
      zipCallback(this)(new Error("secondary writer termination"), new Uint8Array(), true);
    });
    vi.spyOn(Zip.prototype, "end").mockImplementation(function (this: Zip) {
      zipCallback(this)(new Error("synthetic streaming writer failure"), new Uint8Array(), false);
    });

    await expect(createProjectPackage(snapshot, assets, { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: "synthetic streaming writer failure",
    });
  });

  it("rejects an oversized ZIP writer chunk without retaining it", async () => {
    const source = bundle("Archive cap");
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID,
      name: "front.png",
      mimeType: "image/png",
      blob: new Blob([PNG], { type: "image/png" }),
    });
    const snapshot = { project: source.project, styles: [source.style], recoveries: [] } as const;
    vi.spyOn(Zip.prototype, "terminate").mockImplementation(function (this: Zip) {
      zipCallback(this)(new Error("secondary writer termination"), new Uint8Array(), true);
    });
    vi.spyOn(Zip.prototype, "end").mockImplementation(function (this: Zip) {
      const overLimitChunk = new Proxy(new Uint8Array([1]), {
        get(target, key) {
          return key === "byteLength" ? PROJECT_PACKAGE_MAX_BYTES + 1 : Reflect.get(target, key, target);
        },
      });
      zipCallback(this)(null, overLimitChunk, false);
    });

    await expect(createProjectPackage(snapshot, assets, { crypto })).rejects.toMatchObject({
      code: "limit-exceeded",
      message: expect.stringContaining("256 MiB archive limit"),
    });
  });

  it("enforces the uncompressed package cap without allocating hundreds of megabytes", async () => {
    const source = await createFrozenSourcePackage();
    const artifactBytes = 13 * 1024 * 1024;
    const emptyDigest = await sha256Hex(new Uint8Array(0), crypto);
    const createSizedManifest = async (manifestId: string) => {
      const artifacts = source.manifest.artifacts.map((artifact) => ({
        ...artifact,
        byteLength: artifactBytes,
        sha256: emptyDigest,
        bytes: {
          size: artifactBytes,
          arrayBuffer: async () => new ArrayBuffer(0),
          stream: () => new ReadableStream<Uint8Array>({ start(controller) { controller.close(); } }),
        } as unknown as Blob,
      }));
      const payload = {
        ...source.manifest.payload,
        artifacts: artifacts.map(({ bytes: _bytes, ...artifact }) => artifact),
      };
      return {
        ...source.manifest,
        manifestId,
        payload,
        packetDigest: await jcsSha256Hex(payload, crypto),
        artifacts,
      };
    };
    const manifests = await Promise.all([
      createSizedManifest("33333333-3333-4333-8333-333333333333"),
      createSizedManifest("44444444-4444-4444-8444-444444444444"),
      createSizedManifest("55555555-5555-4555-8555-555555555555"),
    ]);
    await expect(createProjectPackage({
      project: source.project,
      styles: [source.style],
      recoveries: [],
      fieldObservations: [source.observations],
      styleRevisions: [source.revision],
      exportManifests: manifests,
    }, memoryAssets(), { crypto })).rejects.toMatchObject({
      code: "limit-exceeded",
      message: expect.stringContaining("Project records, artwork and frozen outputs exceed the 256 MiB"),
    });
  });

  it("detects artwork and frozen-output changes during backup preparation and streaming", async () => {
    const source = bundle();
    const baseAsset: StoredArtworkAsset = {
      assetId: ASSET_ID,
      name: "front.png",
      mimeType: "image/png",
      blob: new Blob([PNG], { type: "image/png" }),
    };
    const snapshot = { project: source.project, styles: [source.style], recoveries: [] };
    const racingStore = (thirdRead: (asset: StoredArtworkAsset) => StoredArtworkAsset | null) => {
      const store = memoryAssets();
      store.records.set(ASSET_ID, baseAsset);
      let reads = 0;
      store.get = async (id) => {
        if (id !== ASSET_ID) return null;
        reads += 1;
        return reads === 3 ? thirdRead(baseAsset) : baseAsset;
      };
      return store;
    };

    await expect(createProjectPackage(snapshot, racingStore(() => null), { crypto }))
      .rejects.toMatchObject({ code: "missing-asset", message: expect.stringContaining("disappeared during backup creation") });

    const changedPng = new Uint8Array(PNG);
    changedPng[0] = changedPng[0]! ^ 1;
    await expect(createProjectPackage(snapshot, racingStore((asset) => ({
      ...asset,
      blob: new Blob([changedPng], { type: "image/png" }),
    })), { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("changed during backup creation"),
    });

    const shortAssetBlob = {
      size: PNG.byteLength,
      type: "image/png",
      arrayBuffer: async () => PNG.buffer.slice(PNG.byteOffset, PNG.byteOffset + PNG.byteLength),
      stream: () => new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(PNG.slice(0, PNG.byteLength - 1));
          controller.close();
        },
      }),
    } as unknown as Blob;
    await expect(createProjectPackage(snapshot, racingStore((asset) => ({ ...asset, blob: shortAssetBlob })), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("changed during backup creation") });

    const frozen = await createFrozenSourcePackage();
    const firstOutput = frozen.manifest.artifacts[0]!;
    const originalBytes = new Uint8Array(await firstOutput.bytes.arrayBuffer());
    const changedAfterValidation = new Blob([originalBytes], { type: firstOutput.mediaType });
    let reads = 0;
    Object.defineProperty(changedAfterValidation, "arrayBuffer", {
      value: async () => {
        reads += 1;
        const bytes = new Uint8Array(originalBytes);
        if (reads === 2) bytes[0] = bytes[0]! ^ 1;
        return bytes.buffer;
      },
    });
    const changingManifest = {
      ...frozen.manifest,
      artifacts: frozen.manifest.artifacts.map((artifact, index) => index === 0
        ? { ...artifact, bytes: changedAfterValidation }
        : artifact),
    };
    await expect(createProjectPackage({
      project: frozen.project,
      styles: [frozen.style],
      recoveries: [],
      fieldObservations: [frozen.observations],
      styleRevisions: [frozen.revision],
      exportManifests: [changingManifest],
    }, memoryAssets(), { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("changed during backup creation"),
    });

    const shortOutputBlob = new Blob([originalBytes], { type: firstOutput.mediaType });
    Object.defineProperty(shortOutputBlob, "stream", {
      value: () => new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(originalBytes.slice(0, originalBytes.byteLength - 1));
          controller.close();
        },
      }),
    });
    const shorteningManifest = {
      ...frozen.manifest,
      artifacts: frozen.manifest.artifacts.map((artifact, index) => index === 0
        ? { ...artifact, bytes: shortOutputBlob }
        : artifact),
    };
    await expect(createProjectPackage({
      project: frozen.project,
      styles: [frozen.style],
      recoveries: [],
      fieldObservations: [frozen.observations],
      styleRevisions: [frozen.revision],
      exportManifests: [shorteningManifest],
    }, memoryAssets(), { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("changed during backup creation"),
    });
  });

  it("rejects tampered frozen-output archive metadata, revision links, and bytes", async () => {
    const source = await createFrozenSourcePackage();
    const mutateFirstManifest = (manifest: Record<string, unknown>, mutate: (record: Record<string, unknown>) => void) => {
      const records = manifest.exportManifests as Array<Record<string, unknown>>;
      mutate(records[0]!);
    };

    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      mutateFirstManifest(manifest, (record) => {
        const artifacts = record.artifacts as Array<Record<string, unknown>>;
        artifacts[0]!.path = "artifacts/../unsupported.pdf";
      });
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("supported artifact filename") });

    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      mutateFirstManifest(manifest, (record) => { record.artifacts = {}; });
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("metadata is malformed") });

    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      mutateFirstManifest(manifest, (record) => {
        const artifacts = record.artifacts as unknown[];
        artifacts[0] = null;
      });
    }), { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("artifact metadata is malformed"),
    });

    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      mutateFirstManifest(manifest, (record) => {
        const artifacts = record.artifacts as Array<Record<string, unknown>>;
        artifacts[0]!.artifactId = "unknown-output-kind";
      });
    }), { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("metadata failed strict validation"),
    });

    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      mutateFirstManifest(manifest, (record) => {
        const artifacts = record.artifacts as Array<Record<string, unknown>>;
        artifacts[0]!.archivePath = "frozen/22222222-2222-4222-8222-222222222222/wrong.pdf";
      });
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("archive paths or byte limits") });

    const foreign = bundle("Foreign revision", PROJECT_ID, PROJECT_ID);
    const foreignObservations = createFieldObservationRecord(foreign.style, TIME, "existing-local-style");
    const foreignRevision = await createStyleRevision({
      styleId: foreign.style.id,
      revisionId: "55555555-5555-4555-8555-555555555555",
      parentRevisionId: null,
      revisionNumber: 1,
      createdAt: TIME,
      design: foreign.style.design,
      fieldObservations: foreignObservations,
      artwork: [{ assetId: ASSET_ID, mimeType: "image/png", byteLength: PNG.byteLength, sha256: await sha256Hex(PNG, crypto) }],
      techPack: revisionPack(foreign.style, "55555555-5555-4555-8555-555555555555", 1),
    }, crypto);
    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      manifest.styleRevisions = [foreignRevision];
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("outside this project") });

    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      const revisions = manifest.styleRevisions as Array<Record<string, unknown>>;
      manifest.styleRevisions = [revisions[0], revisions[0]];
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("IDs are duplicated") });

    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      manifest.styleRevisions = [];
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("missing its immutable revision history") });

    const secondRevision = await createStyleRevision({
      styleId: source.style.id,
      revisionId: "66666666-6666-4666-8666-666666666666",
      parentRevisionId: "77777777-7777-4777-8777-777777777777",
      revisionNumber: 2,
      createdAt: TIME,
      design: source.style.design,
      fieldObservations: source.observations,
      artwork: [],
      techPack: revisionPack(source.style, "66666666-6666-4666-8666-666666666666", 2),
    }, crypto);
    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      const styles = manifest.styles as Array<Record<string, unknown>>;
      styles[0]!.revisionHeadId = secondRevision.revisionId;
      manifest.styleRevisions = [...(manifest.styleRevisions as Array<Record<string, unknown>>), secondRevision];
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("complete parent-linked chain") });

    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      const records = manifest.exportManifests as Array<Record<string, unknown>>;
      records[0]!.revisionId = "88888888-8888-4888-8888-888888888888";
      (records[0]!.payload as Record<string, unknown>).revisionId = records[0]!.revisionId;
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("missing style or revision") });

    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      const revisions = manifest.styleRevisions as Array<Record<string, unknown>>;
      revisions[0]!.revisionContentDigest = "0".repeat(64);
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("failed its content digest") });

    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      mutateFirstManifest(manifest, (record) => { record.packetDigest = "0".repeat(64); });
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("metadata digest") });

    const alternateRevision = await createStyleRevision({
      styleId: source.style.id,
      revisionId: source.revision.revisionId,
      parentRevisionId: null,
      revisionNumber: 1,
      createdAt: TIME,
      design: {
        ...source.style.design,
        measurements: { ...source.style.design.measurements, chest: source.style.design.measurements.chest + 1 },
      },
      fieldObservations: source.observations,
      artwork: [],
      techPack: revisionPack(source.style, source.revision.revisionId, 1),
    }, crypto);
    const alternateManifest = await createFrozenOutputManifest({
      manifestId: source.manifest.manifestId,
      styleId: source.style.id,
      revision: alternateRevision,
      capturedAt: TIME,
      selectedSizes: [{ sizeId: "m", label: "M" }],
      unresolved: ["Physical fit and factory acceptance are not verified."],
      artifacts: FROZEN_ARTIFACT_IDS.map((artifactId) => {
        const extension = artifactId.includes("dxf") ? "dxf" : artifactId.endsWith("svg") ? "svg" : "pdf";
        return {
          artifactId,
          extension,
          displayName: `${artifactId}.${extension}`,
          mediaType: extension === "svg" ? "image/svg+xml" : extension === "dxf" ? "image/vnd.dxf" : "application/pdf",
          content: "<svg xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0\"/></svg>",
        };
      }),
    }, crypto);
    await expect(readProjectPackage(await replacePackageManifest(source.blob, (manifest) => {
      mutateFirstManifest(manifest, (record) => {
        record.packetDigest = alternateManifest.packetDigest;
        record.payload = alternateManifest.payload;
      });
    }), { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("does not match its pinned style revision") });

    const archive = await readProjectPackage(source.blob, { crypto });
    const artifactArchivePath = source.manifest.artifacts[0]!.path.replace(/^artifacts\//, `frozen/${source.manifest.manifestId}/`);
    const artifactEntry = archive.entries.get(artifactArchivePath)!;
    const corruptedOutput = await rewritePackageBytes(source.blob, (path, bytes) => {
      if (path !== artifactArchivePath) return bytes;
      bytes[0] = bytes[0]! ^ 1;
      return bytes;
    });
    await expect(readProjectPackage(corruptedOutput, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("failed its byte digest") });
    expect(artifactEntry.uncompressedSize).toBeGreaterThan(0);
  }, 20_000);

  it("copies historical v1 revision chains without inventing T01 snapshot content", async () => {
    const source = bundle("Historical v1", SECOND_PROJECT_ID, SECOND_STYLE_ID);
    const observations = createFieldObservationRecord(source.style, TIME, "existing-local-style");
    const revisionId = "11111111-1111-4111-8111-111111111111";
    const techPack = revisionPack(source.style, revisionId, 1);
    const currentRevision = await createStyleRevision({
      styleId: source.style.id,
      revisionId,
      parentRevisionId: null,
      revisionNumber: 1,
      createdAt: TIME,
      design: source.style.design,
      fieldObservations: observations,
      artwork: [{ assetId: ASSET_ID, mimeType: "image/png", byteLength: PNG.byteLength, sha256: await sha256Hex(PNG, crypto) }],
      techPack,
    }, crypto);
    const legacyRevision = await legacyV1Revision(currentRevision);
    const style = { ...source.style, revisionHeadId: revisionId, techPack };
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID,
      name: "front.png",
      mimeType: "image/png",
      blob: new Blob([PNG], { type: "image/png" }),
    });
    const archiveBlob = await createProjectPackage({
      project: source.project,
      styles: [style],
      recoveries: [],
      fieldObservations: [observations],
      styleRevisions: [legacyRevision],
    }, assets, { crypto });
    const archive = await readProjectPackage(archiveBlob, { crypto });
    const target = await repository();
    const imported = await importProjectPackage(target, memoryAssets(), archive, true, {
      crypto,
      now: () => TIME,
      idFactory: deterministicUuidFactory(),
      inspectAsset: inspector,
    });
    if (imported.status !== "imported") throw new Error("Historical v1 package copy did not complete.");
    const copied = await target.readProjectBundle(imported.projectId);
    const copiedRevision = copied?.styleRevisions?.[0];
    expect(copiedRevision?.payload.payloadVersion).toBe(1);
    expect(copiedRevision?.payload).not.toHaveProperty("techPack");
    expect(copiedRevision?.revisionContentDigest).not.toBe(legacyRevision.revisionContentDigest);
    expect(copied?.styles[0]?.techPack.revisionId).toBe(copiedRevision?.revisionId);
    expect(copied?.styles[0]?.revisionHeadId).toBe(copiedRevision?.revisionId);
  });

  it("round-trips immutable revision history and exact frozen artifacts through v3 and copy remapping", async () => {
    const source = bundle("Frozen archive", SECOND_PROJECT_ID, SECOND_STYLE_ID);
    const { assetId: _assetId, ...placement } = source.style.design.surface["tee/Untitled tee"]!.placements[0] as import("../surface/placement").ArtworkPlacement;
    const style: StyleRecord = {
      ...source.style,
      revisionHeadId: null,
      design: {
        ...source.style.design,
        surface: { "tee/Untitled tee": { styleName: "Untitled tee", placements: [placement] } },
      },
    };
    const observations = createFieldObservationRecord(style, TIME, "existing-local-style");
    const baseTechPack = revisionPack(style, "11111111-1111-4111-8111-111111111111", 1);
    const operationData = {
      ...emptyTechPackOperationRecordSetV2("tee"),
      operations: [unresolvedTechPackOperation("operation-1")],
    };
    const techPack = bindTechPackToRevision({
      ...baseTechPack,
      schemaVersion: 3,
      pomData: emptyTechPackPomRecordSet("tee"),
      operationData,
    }, baseTechPack.revisionId!, baseTechPack.revisionNumber, TIME);
    const revision = await createStyleRevision({
      styleId: style.id,
      revisionId: "11111111-1111-4111-8111-111111111111",
      parentRevisionId: null,
      revisionNumber: 1,
      createdAt: TIME,
      design: style.design,
      fieldObservations: observations,
      artwork: [],
      techPack,
    }, crypto);
    const currentStyle = { ...style, revisionHeadId: revision.revisionId, techPack };
    const outputText = "<svg xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0\"/></svg>";
    const frozen = await createFrozenOutputManifest({
      manifestId: "22222222-2222-4222-8222-222222222222",
      styleId: currentStyle.id,
      revision,
      capturedAt: TIME,
      selectedSizes: [{ sizeId: "m", label: "M" }],
      unresolved: ["Physical fit, formal approval, supplier requirements and factory acceptance are not verified."],
      artifacts: FROZEN_ARTIFACT_IDS.map((artifactId) => {
        const extension = artifactId.includes("dxf") ? "dxf" : artifactId.endsWith("svg") ? "svg" : "pdf";
        return {
          artifactId,
          extension,
          displayName: `${artifactId}.${extension}`,
          mediaType: extension === "svg" ? "image/svg+xml" : extension === "dxf" ? "image/vnd.dxf" : "application/pdf",
          content: outputText,
        };
      }),
    }, crypto);
    const store = memoryAssets();
    const packed = await createProjectPackage({
      project: source.project,
      styles: [currentStyle],
      recoveries: [],
      fieldObservations: [observations],
      styleRevisions: [revision],
      exportManifests: [frozen],
    }, store, { crypto });
    const archive = await readProjectPackage(packed, { crypto });
    expect(archive.manifest.packageVersion).toBe(3);
    expect(archive.manifest.styles[0]?.techPack.schemaVersion).toBe(3);
    expect(archive.manifest.styles[0]?.techPack.operationData).toEqual(operationData);
    expect(archive.manifest.styleRevisions).toHaveLength(1);
    expect(archive.manifest.styleRevisions[0]?.payload.payloadVersion).toBe(2);
    if (archive.manifest.styleRevisions[0]?.payload.payloadVersion === 2) {
      expect(archive.manifest.styleRevisions[0].payload.techPack.operationData).toEqual(operationData);
    }
    expect(archive.manifest.exportManifests[0]?.artifacts[0]?.archivePath)
      .toBe(`frozen/${frozen.manifestId}/selected-size-a0-pdf.pdf`);
    expect(await archive.frozenManifests[0]?.artifacts[0]?.bytes.text()).toBe(outputText);
    expect(await sha256Hex(new Uint8Array(await archive.frozenManifests[0]!.artifacts[0]!.bytes.arrayBuffer()), crypto))
      .toBe(frozen.artifacts[0]?.sha256);

    const target = await repository();
    const copied = await importProjectPackage(target, memoryAssets(), archive, true, {
      crypto,
      now: () => TIME,
      idFactory: deterministicUuidFactory(),
    });
    expect(copied).toMatchObject({ status: "imported", importedAsCopy: true });
    if (copied.status !== "imported") throw new Error("Frozen package copy import did not complete.");
    const restored = await target.loadProject(copied.projectId);
    expect(restored?.styleRevisions).toHaveLength(1);
    expect(restored?.styles[0]?.techPack.operationData).toEqual(operationData);
    const copiedHead = restored?.styleRevisions[0];
    expect(copiedHead?.payload.payloadVersion).toBe(2);
    if (copiedHead?.payload.payloadVersion === 2) expect(copiedHead.payload.techPack.operationData).toEqual(operationData);
    expect(restored?.exportManifests).toHaveLength(1);
    expect(restored?.exportManifests[0]?.packetDigest).not.toBe(frozen.packetDigest);
    expect(await restored?.exportManifests[0]?.artifacts[0]?.bytes.text()).toBe(outputText);
    const reExported = await createProjectPackage({
      project: restored!.project,
      styles: restored!.styles,
      recoveries: [],
      fieldObservations: restored!.fieldObservations,
      styleRevisions: restored!.styleRevisions,
      exportManifests: restored!.exportManifests,
    }, memoryAssets(), { crypto });
    const reloaded = await readProjectPackage(reExported, { crypto });
    expect(await reloaded.frozenManifests[0]?.artifacts[0]?.bytes.text()).toBe(outputText);
    expect(reloaded.manifest.styles[0]?.techPack.operationData).toEqual(operationData);
  });

  it("round-trips selected-size V-band frozen outputs through project backup and copy import", async () => {
    const source = await createFrozenSourcePackage();
    const svg = "<svg xmlns=\"http://www.w3.org/2000/svg\"><path data-v-join=\"true\" d=\"M0 0 L1 1\"/></svg>";
    const pdf = "%PDF-1.7\nselected-size V-band Tech Pack\n";
    const frozen = await createFrozenOutputManifest({
      manifestId: "33333333-3333-4333-8333-333333333333",
      styleId: source.style.id,
      revision: source.revision,
      capturedAt: TIME,
      selectedSizes: [{ sizeId: "m", label: "M" }],
      unresolved: ["Digital selected-size review only; physical fit and material performance are not validated."],
      schemaVersion: VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION,
      artifacts: FROZEN_VNECK_BAND_ARTIFACT_IDS.map((artifactId) => {
        const extension = artifactId.includes("dxf") ? "dxf" : artifactId.endsWith("svg") ? "svg" : "pdf";
        const content = artifactId === "selected-size-vneck-band-svg" ? svg
          : artifactId === "selected-size-vneck-band-tech-pack-pdf" ? pdf
            : "frozen base output";
        return {
          artifactId,
          extension,
          displayName: `${artifactId}.${extension}`,
          mediaType: extension === "svg" ? "image/svg+xml" : extension === "dxf" ? "image/vnd.dxf" : "application/pdf",
          content,
        };
      }),
    }, crypto);
    const packed = await createProjectPackage({
      project: source.project,
      styles: [source.style],
      recoveries: [],
      fieldObservations: [source.observations],
      styleRevisions: [source.revision],
      exportManifests: [frozen],
    }, memoryAssets(), { crypto });
    const archive = await readProjectPackage(packed, { crypto });
    expect(archive.manifest.exportManifests[0]?.schemaVersion).toBe(VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION);
    expect(archive.manifest.exportManifests[0]?.artifacts).toHaveLength(FROZEN_VNECK_BAND_ARTIFACT_IDS.length);
    const archivedArtifacts = archive.frozenManifests[0]?.artifacts ?? [];
    expect(await archivedArtifacts.find((artifact) => artifact.artifactId === "selected-size-vneck-band-svg")?.bytes.text()).toBe(svg);
    expect(await archivedArtifacts.find((artifact) => artifact.artifactId === "selected-size-vneck-band-tech-pack-pdf")?.bytes.text()).toBe(pdf);

    const target = await repository();
    const copied = await importProjectPackage(target, memoryAssets(), archive, true, {
      crypto,
      now: () => TIME,
      idFactory: deterministicUuidFactory(),
    });
    expect(copied).toMatchObject({ status: "imported", importedAsCopy: true });
    if (copied.status !== "imported") throw new Error("V-band frozen package copy did not complete.");
    const restored = await target.loadProject(copied.projectId);
    const restoredArtifacts = restored?.exportManifests[0]?.artifacts ?? [];
    expect(restored?.exportManifests[0]?.schemaVersion).toBe(VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION);
    expect(await restoredArtifacts.find((artifact) => artifact.artifactId === "selected-size-vneck-band-svg")?.bytes.text()).toBe(svg);
    expect(await restoredArtifacts.find((artifact) => artifact.artifactId === "selected-size-vneck-band-tech-pack-pdf")?.bytes.text()).toBe(pdf);
  });

  it("packages and reopens binary Tech Pack shares above the legacy 32 MiB text artifact limit", async () => {
    const source = await createFrozenSourcePackage();
    const zipBytes = new Uint8Array(32 * 1024 * 1024 + 1);
    zipBytes[0] = 80;
    zipBytes[1] = 75;
    const manifest = await createFrozenOutputManifest({
      manifestId: "33333333-3333-4333-8333-333333333333",
      styleId: source.style.id,
      revision: source.revision,
      capturedAt: "2026-10-13T17:00:00.000Z",
      selectedSizes: [],
      selectedSections: ["identity", "approval-disclaimer"],
      unresolved: ["Local digital review only; physical fit and production readiness are not established."],
      artifacts: [
        { artifactId: "tech-pack-exchange-zip", extension: "zip", displayName: "production-pack.techpack.zip", mediaType: "application/zip", bytes: zipBytes },
        { artifactId: "tech-pack-production-pdf", extension: "pdf", displayName: "production-pack.pdf", mediaType: "application/pdf", bytes: new Uint8Array([37, 80, 68, 70, 0, 255]) },
      ],
      schemaVersion: TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION,
      approvalRefs: [`tech-pack-approval-sha256:${"d".repeat(64)}`],
    }, crypto);
    const packed = await createProjectPackage({
      project: source.project,
      styles: [source.style],
      recoveries: [],
      fieldObservations: [source.observations],
      styleRevisions: [source.revision],
      exportManifests: [manifest],
    }, memoryAssets(), { crypto });
    const reopened = await readProjectPackage(packed, { crypto });
    expect(reopened.frozenManifests).toHaveLength(1);
    expect(reopened.manifest.exportManifests[0]?.schemaVersion).toBe(3);
    expect(reopened.manifest.exportManifests[0]?.artifacts[0]?.byteLength).toBe(zipBytes.byteLength);
    const restoredZip = new Uint8Array(await reopened.frozenManifests[0]!.artifacts[0]!.bytes.arrayBuffer());
    expect(restoredZip.byteLength).toBe(zipBytes.byteLength);
    expect(await sha256Hex(restoredZip, crypto)).toBe(manifest.artifacts[0]?.sha256);
    expect([...new Uint8Array(await reopened.frozenManifests[0]!.artifacts[1]!.bytes.arrayBuffer())])
      .toEqual([37, 80, 68, 70, 0, 255]);
  }, 60_000);

  it("preserves T01 data and review on restore, then remaps packaged provenance and resets review on copy", async () => {
    const source = await createFrozenSourcePackage();
    const revision = source.revision;
    const makeField = <T extends TechPackFieldValue>(
      fieldId: string,
      semanticKind: TechPackSemanticKind,
      value: T,
      inheritedRevisionId: string | null = null,
    ): TechPackField<T> => ({
      fieldId,
      semanticKind,
      value,
      unit: null,
      provenance: inheritedRevisionId === null ? "UNRESOLVED" : "INHERITED",
      evidenceStatus: "UNCONFIRMED",
      validationStatus: inheritedRevisionId === null ? "INVALID" : "VALID",
      sourceRef: null,
      method: null,
      capturedBy: null,
      capturedAt: null,
      inputRefs: [],
      ruleId: null,
      ruleVersion: null,
      inheritedFrom: inheritedRevisionId === null ? null : {
        revisionId: inheritedRevisionId,
        provenance: "USER_CAPTURED",
        sourceRef: "prior style revision",
      },
      unresolvedReason: inheritedRevisionId === null ? "No source exists in this fixture." : null,
      nextAction: inheritedRevisionId === null ? "Enter a sourced value." : null,
      evidenceRefs: [],
      confidence: "NOT_ASSESSED",
    });
    const externalRevisionId = "99999999-9999-4999-8999-999999999999";
    const unresolved = (fieldId: string, semanticKind: TechPackSemanticKind) => makeField(fieldId, semanticKind, null);
    const inherited = (fieldId: string, semanticKind: TechPackSemanticKind, value: string, revisionId: string) =>
      makeField(fieldId, semanticKind, value, revisionId);
    const styleCode = {
      ...source.style.techPack.cover.styleCode,
      value: "TP-001",
      provenance: "USER_CAPTURED" as const,
      evidenceStatus: "USER_CONFIRMED" as const,
      validationStatus: "VALID" as const,
      method: "entered from an identified source",
      capturedBy: "fixture reviewer",
      capturedAt: TIME,
      unresolvedReason: null,
      nextAction: null,
    };
    const reviewedTechPack: StyleRecord["techPack"] = {
      ...source.style.techPack,
      schemaVersion: 2,
      pomData: {
        schemaVersion: 1,
        definitions: { schemaVersion: 1, recipeId: "tee", definitions: [] },
        sampleQaRounds: [{
          id: "77777777-7777-4777-8777-777777777777",
          targetRevisionId: revision.revisionId,
          targetRevisionNumber: 1,
          sampleLabel: "Sample A",
          sampleSizeId: "M",
          recordedAt: TIME,
          recordedBy: "fixture reviewer",
          readings: [],
          qaObservations: [],
        }],
      },
      revisionId: "abcdefab-cdef-4abc-8def-abcdefabcdef",
      revisionNumber: 2,
      cover: {
        ...source.style.techPack.cover,
        styleCode,
        styleName: inherited("cover.styleName.inherited", "STYLE_CONTROL", "Inherited name", revision.revisionId),
        ownerLabel: inherited("cover.ownerLabel.external", "STYLE_CONTROL", "External owner", externalRevisionId),
      },
      materials: [{
        id: "33333333-3333-4333-8333-333333333333",
        category: "fabric",
        name: inherited("material.name.inherited", "MATERIAL_PROPERTY", "Cotton", revision.revisionId),
        supplier: unresolved("material.supplier", "MATERIAL_PROPERTY"),
        articleId: unresolved("material.articleId", "MATERIAL_PROPERTY"),
        lotId: unresolved("material.lotId", "MATERIAL_PROPERTY"),
        composition: unresolved("material.composition", "MATERIAL_PROPERTY"),
        construction: unresolved("material.construction", "MATERIAL_PROPERTY"),
        weight: unresolved("material.weight", "MATERIAL_PROPERTY"),
        usableWidth: unresolved("material.usableWidth", "MATERIAL_PROPERTY"),
        finish: unresolved("material.finish", "MATERIAL_PROPERTY"),
        color: unresolved("material.color", "MATERIAL_PROPERTY"),
        directionalBehavior: unresolved("material.directionalBehavior", "MATERIAL_PROPERTY"),
        unitCost: unresolved("material.unitCost", "MATERIAL_PROPERTY"),
        currency: unresolved("material.currency", "MATERIAL_PROPERTY"),
        costBasis: unresolved("material.costBasis", "MATERIAL_PROPERTY"),
      }],
      bomRows: [{
        id: "44444444-4444-4444-8444-444444444444",
        componentRef: inherited("bom.componentRef.inherited", "PANEL_GEOMETRY", "body-front", revision.revisionId),
        placement: unresolved("bom.placement", "STYLE_CONTROL"),
        materialId: "33333333-3333-4333-8333-333333333333",
        quantity: unresolved("bom.quantity", "MATERIAL_PROPERTY"),
        quantityBasis: unresolved("bom.quantityBasis", "MATERIAL_PROPERTY"),
        requiredness: unresolved("bom.requiredness", "STYLE_CONTROL"),
      }],
      colorways: [{
        id: "55555555-5555-4555-8555-555555555555",
        name: unresolved("colorway.name", "STYLE_CONTROL"),
        assignments: [{
          id: "66666666-6666-4666-8666-666666666666",
          bomRowId: "44444444-4444-4444-8444-444444444444",
          materialId: "33333333-3333-4333-8333-333333333333",
          color: inherited("colorway.color.inherited", "MATERIAL_PROPERTY", "Navy", revision.revisionId),
        }],
      }],
      approval: {
        state: "REVIEW",
        revisionId: "abcdefab-cdef-4abc-8def-abcdefabcdef",
        scopeFieldIds: [styleCode.fieldId],
        changedBy: "fixture reviewer",
        changedAt: TIME,
        manifestId: null,
      },
    };
    const reviewedRevisionTechPack = bindTechPackToRevision(
      reviewedTechPack, "abcdefab-cdef-4abc-8def-abcdefabcdef", 2, TIME,
    );
    const reviewedRevision = await createStyleRevision({
      styleId: source.style.id,
      revisionId: "abcdefab-cdef-4abc-8def-abcdefabcdef",
      parentRevisionId: revision.revisionId,
      revisionNumber: 2,
      createdAt: TIME,
      design: source.style.design,
      fieldObservations: source.observations,
      artwork: revision.payload.artwork,
      techPack: reviewedRevisionTechPack,
    }, crypto);
    const reviewedStyle: StyleRecord = {
      ...source.style,
      revisionHeadId: reviewedRevision.revisionId,
      techPack: reviewedTechPack,
    };
    const packed = await createProjectPackage({
      project: source.project,
      styles: [reviewedStyle],
      recoveries: [],
      fieldObservations: [source.observations],
      styleRevisions: [revision, reviewedRevision],
    }, memoryAssets(), { crypto });
    const archive = await readProjectPackage(packed, { crypto });

    const missingSampleRevision = "88888888-8888-4888-8888-888888888888";
    const invalidCurrentRound = await replacePackageManifest(packed, (manifest) => {
      const styles = manifest.styles as Array<Record<string, unknown>>;
      const techPack = styles[0]!.techPack as Record<string, unknown>;
      const pomData = techPack.pomData as Record<string, unknown>;
      const rounds = pomData.sampleQaRounds as Array<Record<string, unknown>>;
      rounds[0]!.targetRevisionId = missingSampleRevision;
    });
    await expect(readProjectPackage(invalidCurrentRound, { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("Style sample/QA round targets another style or a missing revision."),
    });

    const historicalPayload = reviewedRevision.payload;
    if (historicalPayload.payloadVersion !== 2) throw new Error("The T02 historical fixture requires a payload-v2 revision.");
    const invalidHistoricalTechPack = {
      ...historicalPayload.techPack,
      pomData: {
        ...historicalPayload.techPack.pomData!,
        sampleQaRounds: historicalPayload.techPack.pomData!.sampleQaRounds.map((round) => ({
          ...round,
          targetRevisionId: missingSampleRevision,
        })),
      },
    };
    const invalidHistoricalRevision = await createStyleRevision({
      styleId: historicalPayload.styleId,
      revisionId: historicalPayload.revisionId,
      parentRevisionId: historicalPayload.parentRevisionId,
      revisionNumber: historicalPayload.revisionNumber,
      createdAt: reviewedRevision.createdAt,
      design: historicalPayload.design,
      fieldObservations: historicalPayload.fieldObservations,
      artwork: historicalPayload.artwork,
      techPack: invalidHistoricalTechPack,
    }, crypto);
    const invalidHistoricalRound = await replacePackageManifest(packed, (manifest) => {
      const revisions = manifest.styleRevisions as Array<Record<string, unknown>>;
      const index = revisions.findIndex((candidate) => candidate.revisionId === invalidHistoricalRevision.revisionId);
      if (index < 0) throw new Error("The T02 historical revision is missing from the package fixture.");
      revisions[index] = invalidHistoricalRevision as unknown as Record<string, unknown>;
    });
    await expect(readProjectPackage(invalidHistoricalRound, { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("Historical sample/QA round targets another style or a missing revision."),
    });

    const nonCopyTarget = await repository();
    await expect(importProjectPackage(nonCopyTarget, memoryAssets(), archive, false, { crypto, now: () => TIME }))
      .resolves.toMatchObject({ status: "imported", projectId: source.project.id, importedAsCopy: false });
    expect((await nonCopyTarget.readProjectBundle(source.project.id))?.styles[0]?.techPack).toEqual(reviewedTechPack);

    const invalidLink = await replacePackageManifest(packed, (manifest) => {
      const styles = manifest.styles as Array<Record<string, unknown>>;
      const techPack = styles[0]!.techPack as Record<string, unknown>;
      techPack.revisionNumber = 3;
    });
    await expect(readProjectPackage(invalidLink, { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("T01 record references a missing or mismatched style revision"),
    });

    const missingCopyRevision = "99999999-9999-4999-8999-999999999999";
    const inconsistentArchive = {
      ...archive,
      manifest: {
        ...archive.manifest,
        styles: archive.manifest.styles.map((candidate) => candidate.id === reviewedStyle.id
          ? { ...candidate, techPack: { ...reviewedTechPack, revisionId: missingCopyRevision } }
          : candidate),
      },
    } as ProjectPackageArchive;
    const rejectedCopyTarget = await repository();
    await expect(importProjectPackage(rejectedCopyTarget, memoryAssets(), inconsistentArchive, true, {
      crypto,
      now: () => "2026-09-24T16:00:01.000Z",
      idFactory: deterministicUuidFactory(),
    })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("references a revision outside the copied style history"),
    });
    await expect(rejectedCopyTarget.readActiveProject()).resolves.toBeNull();

    const invalidCopyRoundArchive = {
      ...archive,
      manifest: {
        ...archive.manifest,
        styles: archive.manifest.styles.map((candidate) => candidate.id === reviewedStyle.id
          ? {
            ...candidate,
            techPack: {
              ...candidate.techPack,
              pomData: {
                ...candidate.techPack.pomData!,
                sampleQaRounds: candidate.techPack.pomData!.sampleQaRounds.map((round) => ({
                  ...round,
                  targetRevisionId: missingSampleRevision,
                })),
              },
            },
          }
          : candidate),
      },
    } as ProjectPackageArchive;
    const rejectedCopyRoundTarget = await repository();
    await expect(importProjectPackage(rejectedCopyRoundTarget, memoryAssets(), invalidCopyRoundArchive, true, {
      crypto,
      now: () => "2026-09-24T16:00:01.000Z",
      idFactory: deterministicUuidFactory(),
    })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("A copied sample/QA round references a revision outside the copied style history."),
    });
    await expect(rejectedCopyRoundTarget.readActiveProject()).resolves.toBeNull();

    const copyTarget = await repository();
    const copied = await importProjectPackage(copyTarget, memoryAssets(), archive, true, {
      crypto,
      now: () => "2026-09-24T16:00:01.000Z",
      idFactory: deterministicUuidFactory(),
    });
    if (copied.status !== "imported") throw new Error("T01 package copy import did not complete.");
    const copiedBundle = await copyTarget.readProjectBundle(copied.projectId);
    const copiedStyle = copiedBundle?.styles[0];
    const copiedBaseRevision = copiedBundle?.styleRevisions?.[0];
    const copiedRevision = copiedBundle?.styleRevisions?.find((candidate) => candidate.revisionId === copiedStyle?.revisionHeadId);
    expect(copiedStyle).toBeDefined();
    expect(copiedBaseRevision).toBeDefined();
    expect(copiedRevision).toBeDefined();
    const remapFixtureField = <T extends TechPackFieldValue>(field: TechPackField<T>): TechPackField<T> =>
      field.inheritedFrom?.revisionId === revision.revisionId
        ? { ...field, inheritedFrom: { ...field.inheritedFrom, revisionId: copiedBaseRevision!.revisionId } }
        : field;
    expect(copiedStyle!.techPack).toEqual({
      ...reviewedTechPack,
      pomData: {
        ...reviewedTechPack.pomData!,
        sampleQaRounds: reviewedTechPack.pomData!.sampleQaRounds.map((round) => ({
          ...round,
          targetRevisionId: copiedBaseRevision!.revisionId,
        })),
      },
      styleId: copiedStyle!.id,
      revisionId: copiedRevision!.revisionId,
      cover: {
        ...reviewedTechPack.cover,
        styleName: remapFixtureField(reviewedTechPack.cover.styleName),
      },
      materials: reviewedTechPack.materials.map((material) => ({
        ...material,
        name: remapFixtureField(material.name),
      })),
      bomRows: reviewedTechPack.bomRows.map((row) => ({
        ...row,
        componentRef: remapFixtureField(row.componentRef),
      })),
      colorways: reviewedTechPack.colorways.map((colorway) => ({
        ...colorway,
        assignments: colorway.assignments.map((assignment) => ({
          ...assignment,
          color: remapFixtureField(assignment.color),
        })),
      })),
      approval: {
        state: "DRAFT",
        revisionId: null,
        scopeFieldIds: [],
        changedBy: null,
        changedAt: null,
        manifestId: null,
      },
    });
    expect(archive.manifest.styles[0]?.techPack).toEqual(reviewedTechPack);
    expect(copiedStyle!.techPack.revisionId).toBe(copiedStyle!.revisionHeadId);
    expect(copiedRevision!.payload.payloadVersion).toBe(2);
    if (copiedRevision!.payload.payloadVersion === 2) {
      expect(copiedRevision!.payload.techPack.pomData?.sampleQaRounds[0]?.targetRevisionId)
        .toBe(copiedBaseRevision!.revisionId);
    }
  });

  it("remaps a multi-revision chain and its local artwork when copying a v3 package", async () => {
    const source = bundle("Revision chain", SECOND_PROJECT_ID, SECOND_STYLE_ID);
    const initialStyle = { ...source.style, revisionHeadId: null };
    const initialObservations = createFieldObservationRecord(initialStyle, TIME, "existing-local-style");
    const sourceArtwork = {
      assetId: ASSET_ID,
      mimeType: "image/png" as const,
      byteLength: PNG.byteLength,
      sha256: await sha256Hex(PNG, crypto),
    };
    const firstTechPack = revisionPack(initialStyle, "11111111-1111-4111-8111-111111111111", 1);
    const first = await createStyleRevision({
      styleId: initialStyle.id,
      revisionId: "11111111-1111-4111-8111-111111111111",
      parentRevisionId: null,
      revisionNumber: 1,
      createdAt: TIME,
      design: initialStyle.design,
      fieldObservations: initialObservations,
      artwork: [sourceArtwork],
      techPack: firstTechPack,
    }, crypto);
    const currentDesign = {
      ...initialStyle.design,
      measurements: { ...initialStyle.design.measurements, chest: initialStyle.design.measurements.chest + 1 },
    };
    const currentStyle = { ...initialStyle, design: currentDesign, revisionHeadId: "22222222-2222-4222-8222-222222222222" };
    const currentObservations = createFieldObservationRecord(currentStyle, TIME, "existing-local-style");
    const secondTechPack = revisionPack(initialStyle, currentStyle.revisionHeadId, 2);
    const second = await createStyleRevision({
      styleId: initialStyle.id,
      revisionId: currentStyle.revisionHeadId,
      parentRevisionId: first.revisionId,
      revisionNumber: 2,
      createdAt: TIME,
      design: currentDesign,
      fieldObservations: currentObservations,
      artwork: [sourceArtwork],
      techPack: secondTechPack,
    }, crypto);
    const versionedCurrentStyle = { ...currentStyle, techPack: secondTechPack };
    const sourceAssets = memoryAssets();
    sourceAssets.records.set(ASSET_ID, {
      assetId: ASSET_ID,
      name: "front.png",
      mimeType: "image/png",
      blob: new Blob([PNG], { type: "image/png" }),
    });
    const packageBlob = await createProjectPackage({
      project: source.project,
      styles: [versionedCurrentStyle],
      recoveries: [],
      fieldObservations: [currentObservations],
      styleRevisions: [first, second],
    }, sourceAssets, { crypto });
    const archive = await readProjectPackage(packageBlob, { crypto });
    const target = await repository();
    const targetAssets = memoryAssets();
    const copied = await importProjectPackage(target, targetAssets, archive, true, {
      crypto,
      now: () => TIME,
      idFactory: deterministicUuidFactory(),
      inspectAsset: inspector,
    });
    expect(copied).toMatchObject({ status: "imported", importedAsCopy: true });
    if (copied.status !== "imported") throw new Error("Revision-chain copy did not complete.");
    const restored = await target.readProjectBundle(copied.projectId);
    const restoredRevisions = restored?.styleRevisions ?? [];
    expect(restoredRevisions).toHaveLength(2);
    expect(restoredRevisions[0]?.parentRevisionId).toBeNull();
    expect(restoredRevisions[1]?.parentRevisionId).toBe(restoredRevisions[0]?.revisionId);
    expect(restored?.styles[0]?.revisionHeadId).toBe(restoredRevisions[1]?.revisionId);
    const copiedPlacement = (restored?.styles[0]?.design.surface["tee/Untitled tee"]?.placements[0]) as import("../surface/placement").ArtworkPlacement | undefined;
    const copiedAssetId = copiedPlacement?.assetId;
    expect(copiedAssetId).not.toBe(ASSET_ID);
    expect(restoredRevisions.map((revision) => revision.payload.artwork[0]?.assetId)).toEqual([copiedAssetId, copiedAssetId]);
    expect(targetAssets.records.get(copiedAssetId ?? "")?.blob.size).toBe(PNG.byteLength);
  });

  it("preserves bundled artwork identity when copying revision history", async () => {
    const source = bundle("Bundled artwork copy");
    const builtInAsset = ARTWORK_CATALOG[0]!.assetId;
    const [surfaceKey, surfaceRecord] = Object.entries(source.style.design.surface)[0]!;
    const placement = surfaceRecord.placements[0] as import("../surface/placement").ArtworkPlacement;
    const style: StyleRecord = {
      ...source.style,
      revisionHeadId: null,
      design: {
        ...source.style.design,
        surface: {
          ...source.style.design.surface,
          [surfaceKey]: { ...surfaceRecord, placements: [{ ...placement, assetId: builtInAsset }] },
        },
      },
    };
    const project = { ...source.project, styleIds: [style.id], activeStyleId: style.id };
    const packageBlob = await createProjectPackage({ project, styles: [style], recoveries: [] }, memoryAssets(), { crypto });
    const archive = await readProjectPackage(packageBlob, { crypto });
    const target = await repository();
    const copied = await importProjectPackage(target, memoryAssets(), archive, true, {
      crypto,
      now: () => TIME,
      idFactory: deterministicUuidFactory(),
    });
    expect(copied.status).toBe("imported");
    if (copied.status !== "imported") throw new Error("Bundled-art copy did not complete.");
    const restored = await target.readProjectBundle(copied.projectId);
    expect(restored?.styleRevisions?.[0]?.payload.artwork[0]?.assetId).toBe(builtInAsset);
    const restoredPlacement = (restored?.styles[0]?.design.surface[surfaceKey]?.placements[0]) as import("../surface/placement").ArtworkPlacement | undefined;
    expect(restoredPlacement?.assetId).toBe(builtInAsset);
  });

  it("rejects a mutated archive copy when frozen-output revision links or bytes no longer verify", async () => {
    const source = await createFrozenSourcePackage();
    const archive = await readProjectPackage(source.blob, { crypto });
    const originalFrozen = archive.frozenManifests[0]!;
    const missingRevisionId = "99999999-9999-4999-8999-999999999999";
    const missingRevision = {
      ...originalFrozen,
      revisionId: missingRevisionId,
      payload: { ...originalFrozen.payload, revisionId: missingRevisionId },
    };
    const targetWithMissingRevision = await repository();
    await expect(importProjectPackage(targetWithMissingRevision, memoryAssets(), {
      ...archive,
      frozenManifests: [missingRevision],
    }, true, { crypto, now: () => TIME, idFactory: deterministicUuidFactory() })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("points to a missing copied revision"),
    });
    expect(await targetWithMissingRevision.readActiveProject()).toBeNull();

    const originalArtifact = originalFrozen.artifacts[0]!;
    const changedArtifact = new Blob([new Uint8Array(originalArtifact.byteLength).fill(0x41)], { type: originalArtifact.mediaType });
    const changedFrozen = {
      ...originalFrozen,
      artifacts: originalFrozen.artifacts.map((artifact, index) => index === 0
        ? { ...artifact, bytes: changedArtifact }
        : artifact),
    };
    const targetWithChangedBytes = await repository();
    await expect(importProjectPackage(targetWithChangedBytes, memoryAssets(), {
      ...archive,
      frozenManifests: [changedFrozen],
    }, true, { crypto, now: () => TIME, idFactory: deterministicUuidFactory() })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("Copied frozen output"),
    });
    expect(await targetWithChangedBytes.readActiveProject()).toBeNull();
  });

  it("reads package v1 without inventing provenance and imports it as unresolved history", async () => {
    const source = await createSourcePackage();
    const legacyBlob = await makeVersionOnePackage(source.blob);
    const archive = await readProjectPackage(legacyBlob, { crypto });
    expect(archive.manifest.packageVersion).toBe(1);
    expect(archive.manifest.fieldObservations[0]?.observations[0]).toMatchObject({
      provenance: "UNRESOLVED",
      evidenceStatus: "UNCONFIRMED",
      confidence: "NOT_ASSESSED",
      recordedAt: null,
      sourceLabel: expect.stringContaining("version 1 did not record"),
    });
    const target = await repository();
    const imported = await importProjectPackage(target, memoryAssets(), archive, false, { crypto, inspectAsset: inspector });
    expect(imported.status).toBe("imported");
    const restored = await target.readProjectBundle(PROJECT_ID);
    expect(restored?.fieldObservations).toEqual(archive.manifest.fieldObservations);
    expect(restored?.styleRevisions).toHaveLength(1);
    expect(restored?.styles[0]?.revisionHeadId).toBe(restored?.styleRevisions?.[0]?.revisionId);
    expect(restored?.styles[0]?.design.semanticEdits).toBeNull();
  });

  it("copies package v2 with its saved semantic state and creates a new honest baseline revision", async () => {
    const source = await createSourcePackage();
    const legacyBlob = await makeVersionTwoPackage(source.blob);
    const archive = await readProjectPackage(legacyBlob, { crypto });
    expect(archive.manifest.packageVersion).toBe(2);
    expect(archive.manifest.styleRevisions).toHaveLength(0);
    expect(archive.manifest.styles[0]?.revisionHeadId).toBeNull();

    const target = await repository();
    const targetAssets = memoryAssets();
    const copied = await importProjectPackage(target, targetAssets, archive, true, {
      crypto,
      now: () => TIME,
      idFactory: deterministicUuidFactory(),
      inspectAsset: inspector,
    });
    expect(copied).toMatchObject({ status: "imported", importedAsCopy: true });
    if (copied.status !== "imported") throw new Error("Version-two package copy did not complete.");
    const restored = await target.readProjectBundle(copied.projectId);
    expect(restored?.styleRevisions).toHaveLength(1);
    expect(restored?.styleRevisions?.[0]?.parentRevisionId).toBeNull();
    expect(restored?.styles[0]?.revisionHeadId).toBe(restored?.styleRevisions?.[0]?.revisionId);
    expect(restored?.styles[0]?.design.semanticEdits).toBe(archive.manifest.styles[0]?.design.semanticEdits);
    const copiedPlacement = (restored?.styles[0]?.design.surface["tee/Untitled tee"]?.placements[0]) as import("../surface/placement").ArtworkPlacement | undefined;
    const copiedAssetId = copiedPlacement?.assetId;
    expect(copiedAssetId).not.toBe(ASSET_ID);
    expect(targetAssets.records.get(copiedAssetId ?? "")?.blob.size).toBe(PNG.byteLength);
  });

  it("uses the global WebCrypto fallback and hashes nonzero-offset encoded byte views", async () => {
    const source = await createSourcePackage();
    const NativeTextEncoder = globalThis.TextEncoder;
    class OffsetTextEncoder extends NativeTextEncoder {
      override encode(input?: string): Uint8Array<ArrayBuffer> {
        const encoded = super.encode(input);
        const padded = new Uint8Array(encoded.byteLength + 4);
        padded.set(encoded, 2);
        return padded.subarray(2, 2 + encoded.byteLength);
      }
    }
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "TextEncoder");
    Object.defineProperty(globalThis, "TextEncoder", { configurable: true, writable: true, value: OffsetTextEncoder });
    try {
      expect(globalThis.crypto?.subtle).toBeDefined();
      expect(new TextEncoder().encode("view").byteOffset).toBeGreaterThan(0);
      const archive = await readProjectPackage(source.blob);
      expect(archive.manifest.project.id).toBe(PROJECT_ID);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "TextEncoder", descriptor);
    }
  });

  it("exports a strict stored ZIP and imports style artwork with byte identity", async () => {
    const source = await createSourcePackage();
    const archive = await readProjectPackage(source.blob, { crypto });
    expect(archive.manifest.format).toBe("infinidrip-project");
    expect(archive.manifest.assets[0]).toMatchObject({ path: `assets/${ASSET_ID}`, attribution: expect.arrayContaining(["Studio reference"]) });

    const target = await repository();
    const targetAssets = memoryAssets();
    const imported = await importProjectPackage(target, targetAssets, archive, false, { crypto, inspectAsset: inspector });
    expect(imported).toEqual({ status: "imported", projectId: PROJECT_ID, importedAsCopy: false });
    const restored = await target.readProjectBundle(PROJECT_ID);
    expect(restored?.styles).toHaveLength(1);
    expect(restored?.styles[0]?.design.surface).toEqual(bundle().style.design.surface);
    expect([...new Uint8Array(await targetAssets.records.get(ASSET_ID)!.blob.arrayBuffer())]).toEqual([...PNG]);
    expect(await target.readProjectImportReceipt(archive.packageSha256)).toMatchObject({ projectId: PROJECT_ID, importedAsCopy: false });
  });

  it("enforces manifest-first ZIP order and rejects unlisted valid-shaped members", async () => {
    const source = await createSourcePackage();
    const original = await readProjectPackage(source.blob, { crypto });
    const entries = await Promise.all([...original.entries.values()].map(async (entry) => ({
      path: entry.path,
      bytes: new Uint8Array(await original.blob.slice(entry.dataOffset, entry.dataOffset + entry.uncompressedSize).arrayBuffer()),
    })));
    const manifest = entries.find((entry) => entry.path === "manifest.json")!;
    const nonManifest = entries.filter((entry) => entry.path !== "manifest.json");
    const manifestLast = await storedZip([...nonManifest, manifest]);
    await expect(readProjectPackage(manifestLast, { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("manifest must be the first ZIP entry"),
    });

    const unlisted = await storedZip([
      manifest,
      ...nonManifest,
      { path: "assets/local-99999999999999999999999999999999-png", bytes: new Uint8Array([0x7f]) },
    ]);
    await expect(readProjectPackage(unlisted, { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("ZIP files and manifest asset entries do not match exactly"),
    });
  });

  it("normalizes non-Error failures from the package writer", async () => {
    const source = bundle();
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
    });
    await expect(createProjectPackage({ project: source.project, styles: [source.style], recoveries: [] }, assets, {
      crypto,
      onProgress: (value) => { if (value.phase === "write") throw "writer callback failed"; },
    })).rejects.toMatchObject({ code: "invalid-package", message: "ZIP processing failed." });
  });

  it("is idempotent for the same package and requires an explicit copy for source-ID collisions", async () => {
    const firstPackage = await createSourcePackage();
    const secondPackage = await createSourcePackage(memoryAssets(), "Revised source name");
    const target = await repository();
    const assets = memoryAssets();
    const options = { crypto, inspectAsset: inspector };
    const firstArchive = await readProjectPackage(firstPackage.blob, { crypto });
    const first = await importProjectPackage(target, assets, firstArchive, false, options);
    expect(first.status).toBe("imported");
    expect(await importProjectPackage(target, assets, firstArchive, false, options)).toMatchObject({ status: "already-imported" });

    const secondArchive = await readProjectPackage(secondPackage.blob, { crypto });
    expect(await importProjectPackage(target, assets, secondArchive, false, options)).toMatchObject({ status: "copy-required" });
    const copied = await importProjectPackage(target, assets, secondArchive, true, options);
    expect(copied).toMatchObject({ status: "imported", importedAsCopy: true });
    if (copied.status !== "imported") throw new Error("Copy import did not complete.");
    const copy = await target.loadProject(copied.projectId);
    expect(copy?.project.importedFrom).toEqual({ projectId: PROJECT_ID, styleIds: [STYLE_ID], packageSha256: secondArchive.packageSha256 });
    expect(copy?.activeStyle.design.surface).not.toEqual(bundle().style.design.surface);
    expect(assets.records.size).toBe(2);
  });

  it("rejects corruption and cancellation before touching project or asset storage", async () => {
    const source = await createSourcePackage();
    const bytes = new Uint8Array(await source.blob.arrayBuffer());
    bytes[45] ^= 0xff;
    const corrupted = new Blob([bytes], { type: "application/zip" });
    await expect(readProjectPackage(corrupted, { crypto })).rejects.toMatchObject({ code: "invalid-package" });
    const oversized = { size: PROJECT_PACKAGE_MAX_BYTES + 1 } as Blob;
    await expect(readProjectPackage(oversized, { crypto })).rejects.toMatchObject({ code: "limit-exceeded" });

    const target = await repository();
    const targetAssets = memoryAssets();
    const archive = await readProjectPackage(source.blob, { crypto });
    const controller = new AbortController();
    controller.abort();
    await expect(importProjectPackage(target, targetAssets, archive, false, { crypto, signal: controller.signal }))
      .rejects.toMatchObject({ code: "cancelled" });
    expect(await target.readActiveProject()).toBeNull();
    expect(targetAssets.records.size).toBe(0);
  });

  it("reports a streaming ZIP decoder error after structural preflight", async () => {
    const source = await createSourcePackage();
    vi.spyOn(UnzipPassThrough.prototype, "push").mockImplementation(function (this: UnzipPassThrough) {
      this.ondata(Object.assign(new Error("synthetic stored-entry decoder failure"), { code: 13 }), new Uint8Array(), true);
    });

    await expect(readProjectPackage(source.blob, { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: "synthetic stored-entry decoder failure",
    });
  });

  it("calls a tiny non-ZIP file an unusable backup, not an oversized one", async () => {
    const tiny = new Blob(["this is not a zip\n"], { type: "application/zip" });
    await expect(readProjectPackage(tiny, { crypto })).rejects.toMatchObject({ code: "invalid-package" });
  });

  it("rejects truncated, ZIP64, duplicate-path, unsafe-path, and unsupported-compression archives", async () => {
    const source = await createSourcePackage();
    const original = new Uint8Array(await source.blob.arrayBuffer());
    const findEocd = (bytes: Uint8Array): number => {
      for (let index = bytes.length - 22; index >= 0; index -= 1) {
        if (new DataView(bytes.buffer, bytes.byteOffset + index, 4).getUint32(0, true) === 0x06054b50) return index;
      }
      throw new Error("Test ZIP did not contain an end-of-central-directory record.");
    };
    const eocd = findEocd(original);
    await expect(readProjectPackage(new Blob([original.slice(0, original.length - 10)]), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package" });

    const zip64 = original.slice();
    const zip64View = new DataView(zip64.buffer);
    zip64View.setUint16(eocd + 8, 0xffff, true);
    zip64View.setUint16(eocd + 10, 0xffff, true);
    await expect(readProjectPackage(new Blob([zip64]), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("ZIP64") });

    await expect(readProjectPackage(await duplicateEntryZip(), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("duplicate entry") });

    const centralOffset = zip64View.getUint32(eocd + 16, true);
    const firstNameLength = zip64View.getUint16(centralOffset + 28, true);
    const secondCentral = centralOffset + 46 + firstNameLength;
    const secondLocal = zip64View.getUint32(secondCentral + 42, true);
    const nameLength = zip64View.getUint16(secondCentral + 28, true);
    const unsafePath = original.slice();
    unsafePath[secondCentral + 46] = 0x2e;
    unsafePath[secondLocal + 30] = 0x2e;
    await expect(readProjectPackage(new Blob([unsafePath]), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("supported local artwork or frozen-output path") });

    const compressed = original.slice();
    new DataView(compressed.buffer).setUint16(secondCentral + 10, 8, true);
    await expect(readProjectPackage(new Blob([compressed]), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("unsupported feature") });
    expect(nameLength).toBeGreaterThan(0);
  });

  it("rejects inconsistent ZIP envelope, entry, local-header, and descriptor fields", async () => {
    const source = await createSourcePackage();
    const valid = new Uint8Array(await source.blob.arrayBuffer());
    const eocd = findPackageEocd(valid);
    const initial = new DataView(valid.buffer, valid.byteOffset, valid.byteLength);
    const centralOffset = initial.getUint32(eocd + 16, true);
    const firstNameLength = initial.getUint16(centralOffset + 28, true);
    const secondCentral = centralOffset + 46 + firstNameLength;
    const secondNameLength = initial.getUint16(secondCentral + 28, true);
    const secondLocal = initial.getUint32(secondCentral + 42, true);
    const assetDataOffset = secondLocal + 30 + secondNameLength;
    const assetSize = initial.getUint32(secondCentral + 24, true);
    const descriptorOffset = assetDataOffset + assetSize;
    const mutations: Array<{ label: string; apply: (bytes: Uint8Array) => Uint8Array }> = [
      { label: "multi-disk archive", apply: (bytes) => { new DataView(bytes.buffer).setUint16(eocd + 4, 1, true); return bytes; } },
      { label: "directory on another disk", apply: (bytes) => { new DataView(bytes.buffer).setUint16(eocd + 6, 1, true); return bytes; } },
      { label: "disk entry count mismatch", apply: (bytes) => { new DataView(bytes.buffer).setUint16(eocd + 8, 1, true); return bytes; } },
      { label: "empty directory", apply: (bytes) => { const view = new DataView(bytes.buffer); view.setUint16(eocd + 8, 0, true); view.setUint16(eocd + 10, 0, true); return bytes; } },
      { label: "too many entries", apply: (bytes) => { const view = new DataView(bytes.buffer); view.setUint16(eocd + 8, 130, true); view.setUint16(eocd + 10, 130, true); return bytes; } },
      { label: "ZIP64 entry count", apply: (bytes) => { const view = new DataView(bytes.buffer); view.setUint16(eocd + 8, 0xffff, true); view.setUint16(eocd + 10, 0xffff, true); return bytes; } },
      { label: "ZIP64 directory length", apply: (bytes) => { new DataView(bytes.buffer).setUint32(eocd + 12, 0xffffffff, true); return bytes; } },
      { label: "ZIP64 directory offset", apply: (bytes) => { new DataView(bytes.buffer).setUint32(eocd + 16, 0xffffffff, true); return bytes; } },
      { label: "directory above manifest cap", apply: (bytes) => { new DataView(bytes.buffer).setUint32(eocd + 12, PROJECT_PACKAGE_MAX_MANIFEST_BYTES + 1, true); return bytes; } },
      { label: "directory offset inconsistency", apply: (bytes) => { new DataView(bytes.buffer).setUint32(eocd + 16, 1, true); return bytes; } },
      {
        label: "archive comment",
        apply: (bytes) => { const next = new Uint8Array(bytes.length + 1); next.set(bytes); new DataView(next.buffer).setUint16(eocd + 20, 1, true); return next; },
      },
      { label: "central directory signature", apply: (bytes) => { bytes[centralOffset] = 0; return bytes; } },
      { label: "central directory truncated", apply: (bytes) => { const view = new DataView(bytes.buffer); view.setUint16(eocd + 8, 3, true); view.setUint16(eocd + 10, 3, true); return bytes; } },
      { label: "unsupported version", apply: (bytes) => { new DataView(bytes.buffer).setUint16(centralOffset + 6, 21, true); return bytes; } },
      { label: "unsupported flags", apply: (bytes) => { new DataView(bytes.buffer).setUint16(centralOffset + 8, 0, true); return bytes; } },
      { label: "unsupported method", apply: (bytes) => { new DataView(bytes.buffer).setUint16(centralOffset + 10, 8, true); return bytes; } },
      { label: "ZIP64 compressed size", apply: (bytes) => { new DataView(bytes.buffer).setUint32(centralOffset + 20, 0xffffffff, true); return bytes; } },
      { label: "ZIP64 uncompressed size", apply: (bytes) => { new DataView(bytes.buffer).setUint32(centralOffset + 24, 0xffffffff, true); return bytes; } },
      { label: "unequal stored sizes", apply: (bytes) => { const view = new DataView(bytes.buffer); view.setUint32(centralOffset + 20, view.getUint32(centralOffset + 20, true) + 1, true); return bytes; } },
      { label: "entry on another disk", apply: (bytes) => { new DataView(bytes.buffer).setUint16(centralOffset + 34, 1, true); return bytes; } },
      { label: "unsupported internal attributes", apply: (bytes) => { new DataView(bytes.buffer).setUint16(centralOffset + 36, 1, true); return bytes; } },
      { label: "unsupported external attributes", apply: (bytes) => { new DataView(bytes.buffer).setUint32(centralOffset + 38, 1, true); return bytes; } },
      { label: "missing path", apply: (bytes) => { new DataView(bytes.buffer).setUint16(centralOffset + 28, 0, true); return bytes; } },
      { label: "oversized path", apply: (bytes) => { new DataView(bytes.buffer).setUint16(centralOffset + 28, 221, true); return bytes; } },
      { label: "extra fields", apply: (bytes) => { new DataView(bytes.buffer).setUint16(centralOffset + 30, 1, true); return bytes; } },
      { label: "entry comment", apply: (bytes) => { new DataView(bytes.buffer).setUint16(centralOffset + 32, 1, true); return bytes; } },
      { label: "unexpected entry offset", apply: (bytes) => { new DataView(bytes.buffer).setUint32(centralOffset + 42, 1, true); return bytes; } },
      { label: "non-ASCII path", apply: (bytes) => { bytes[centralOffset + 46] = 0xff; return bytes; } },
      { label: "local header signature", apply: (bytes) => { bytes[secondLocal] = 0; return bytes; } },
      { label: "local header flags", apply: (bytes) => { new DataView(bytes.buffer).setUint16(secondLocal + 6, 0, true); return bytes; } },
      { label: "local header method", apply: (bytes) => { new DataView(bytes.buffer).setUint16(secondLocal + 8, 8, true); return bytes; } },
      { label: "local header CRC", apply: (bytes) => { new DataView(bytes.buffer).setUint32(secondLocal + 14, 1, true); return bytes; } },
      { label: "local header sizes", apply: (bytes) => { new DataView(bytes.buffer).setUint32(secondLocal + 18, 1, true); return bytes; } },
      { label: "local header name length", apply: (bytes) => { new DataView(bytes.buffer).setUint16(secondLocal + 26, 1, true); return bytes; } },
      { label: "local header extra field", apply: (bytes) => { new DataView(bytes.buffer).setUint16(secondLocal + 28, 1, true); return bytes; } },
      { label: "local header path", apply: (bytes) => { bytes[secondLocal + 30] ^= 1; return bytes; } },
      { label: "descriptor CRC", apply: (bytes) => { new DataView(bytes.buffer).setUint32(descriptorOffset + 4, 1, true); return bytes; } },
      { label: "descriptor sizes", apply: (bytes) => { new DataView(bytes.buffer).setUint32(descriptorOffset + 8, 1, true); return bytes; } },
    ];
    for (const candidate of mutations) {
      const bytes = candidate.apply(valid.slice());
      await expect(readProjectPackage(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer]), { crypto }), candidate.label)
        .rejects.toBeInstanceOf(ProjectPackageError);
    }
    const assetFirst = await storedZip([
      { path: "assets/" + ASSET_ID, bytes: PNG },
      { path: "manifest.json", bytes: new TextEncoder().encode("{}") },
    ]);
    await expect(readProjectPackage(assetFirst, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("manifest must be the first") });
  });

  it("rejects truncated descriptors, central-directory overlap, and stream/preflight disagreement", async () => {
    const source = await createSourcePackage();
    const original = new Uint8Array(await source.blob.arrayBuffer());
    const view = new DataView(original.buffer);
    const eocd = findPackageEocd(original);
    const directoryOffset = view.getUint32(eocd + 16, true);
    const localOffset = view.getUint32(directoryOffset + 42, true);
    const compressedSize = view.getUint32(directoryOffset + 20, true);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const descriptorOffset = localOffset + 30 + localNameLength + compressedSize;
    const spanEnd = descriptorOffset + 16;

    const truncatedDescriptor = {
      size: source.blob.size,
      slice(start?: number, end?: number, contentType?: string): Blob {
        if (start === descriptorOffset && end === spanEnd) return new Blob([original.subarray(start, end - 1)]);
        return source.blob.slice(start, end, contentType);
      },
    } as Blob;
    await expect(readProjectPackage(truncatedDescriptor, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("descriptor") });

    const overlapBytes = original.slice();
    const overlapView = new DataView(overlapBytes.buffer);
    const entryCount = overlapView.getUint16(eocd + 10, true);
    const directoryBytes = overlapView.getUint32(eocd + 12, true);
    overlapView.setUint32(eocd + 16, directoryOffset - 1, true);
    overlapView.setUint32(eocd + 12, directoryBytes + 1, true);
    const tailStart = Math.max(0, source.blob.size - 22 - 65_535);
    const overlappingDirectory = {
      size: source.blob.size,
      slice(start?: number, end?: number, contentType?: string): Blob {
        if (start === directoryOffset - 1 && end === eocd) {
          return new Blob([original.subarray(directoryOffset, eocd)], { type: contentType });
        }
        if (start === tailStart && end === undefined) return new Blob([overlapBytes.subarray(tailStart)]);
        return source.blob.slice(start, end, contentType);
      },
    } as Blob;
    expect(entryCount).toBeGreaterThan(0);
    await expect(readProjectPackage(overlappingDirectory, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("overlaps the central directory") });

    const noFileStream = {
      size: source.blob.size,
      slice(start?: number, end?: number, contentType?: string): Blob {
        if (start === localOffset && end === spanEnd) {
          const bytes = original.slice(localOffset, spanEnd);
          bytes.fill(0, 0, 4);
          return new Blob([bytes], { type: contentType });
        }
        return source.blob.slice(start, end, contentType);
      },
    } as Blob;
    await expect(readProjectPackage(noFileStream, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("found no file") });

    const primitiveStreamError = {
      size: source.blob.size,
      slice(start?: number, end?: number, contentType?: string): Blob {
        if (start === localOffset && end === spanEnd) {
          return {
            size: spanEnd - localOffset,
            stream: () => new ReadableStream<Uint8Array>({ start(controller) { controller.error("stream failed"); } }),
          } as Blob;
        }
        return source.blob.slice(start, end, contentType);
      },
    } as Blob;
    await expect(readProjectPackage(primitiveStreamError, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: "ZIP processing failed." });

    const controller = new AbortController();
    await expect(readProjectPackage(source.blob, {
      crypto,
      signal: controller.signal,
      onProgress: (value) => { if (value.phase === "validate") controller.abort(); },
    })).rejects.toMatchObject({ code: "cancelled" });
  });

  it("rejects truncated local headers, unlisted bytes, and ZIP members that disagree with the manifest", async () => {
    const source = await createSourcePackage();
    const original = new Uint8Array(await source.blob.arrayBuffer());
    const eocd = findPackageEocd(original);
    const originalView = new DataView(original.buffer);
    const centralOffset = originalView.getUint32(eocd + 16, true);
    const manifestNameLength = originalView.getUint16(centralOffset + 28, true);
    const manifestLocalLength = 30 + manifestNameLength;
    const truncatedBlob = {
      size: source.blob.size,
      slice(start?: number, end?: number, contentType?: string): Blob {
        if (start === 0 && end === manifestLocalLength) return new Blob([]);
        return source.blob.slice(start, end, contentType);
      },
    } as Blob;
    await expect(readProjectPackage(truncatedBlob, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("local header") });

    const injected = new Uint8Array(original.length + 1);
    injected.set(original.slice(0, centralOffset));
    injected[centralOffset] = 0x7f;
    injected.set(original.slice(centralOffset), centralOffset + 1);
    new DataView(injected.buffer).setUint32(eocd + 1 + 16, centralOffset + 1, true);
    await expect(readProjectPackage(new Blob([injected.buffer as ArrayBuffer]), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("unlisted bytes") });

    const secondCentral = centralOffset + 46 + manifestNameLength;
    const secondNameLength = originalView.getUint16(secondCentral + 28, true);
    const secondLocal = originalView.getUint32(secondCentral + 42, true);
    const renamed = original.slice();
    const hexIndex = secondNameLength - 5;
    const nextHex = renamed[secondCentral + 46 + hexIndex] === 0x30 ? 0x31 : 0x30;
    renamed[secondCentral + 46 + hexIndex] = nextHex;
    renamed[secondLocal + 30 + hexIndex] = nextHex;
    await expect(readProjectPackage(new Blob([renamed.buffer as ArrayBuffer]), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("does not match its manifest") });
  });

  it("rejects altered ZIP streams and declared-size expansion before project records are committed", async () => {
    const source = await createSourcePackage();
    const archive = await readProjectPackage(source.blob, { crypto });
    const asset = archive.manifest.assets[0]!;
    const originalEntry = archive.entries.get(asset.path)!;
    const unexpectedEntries = new Map(archive.entries);
    unexpectedEntries.set(asset.path, { ...originalEntry, path: "assets/local-ffffffffffffffffffffffffffffffff-png" });
    const target = await repository();
    await expect(importProjectPackage(target, memoryAssets(), {
      ...archive, entries: unexpectedEntries,
    }, false, { crypto, inspectAsset: inspector })).rejects.toMatchObject({ code: "invalid-package" });

    const oversizedEntries = new Map(archive.entries);
    oversizedEntries.set(asset.path, { ...originalEntry, uncompressedSize: 1 });
    await expect(importProjectPackage(target, memoryAssets(), {
      ...archive, entries: oversizedEntries,
    }, false, { crypto, inspectAsset: inspector })).rejects.toMatchObject({ code: "invalid-package" });
    expect(await target.readActiveProject()).toBeNull();

    const missingDuringValidation = new Map(archive.entries);
    missingDuringValidation.delete(asset.path);
    await expect(importProjectPackage(target, memoryAssets(), {
      ...archive, entries: missingDuringValidation,
    }, false, { crypto, inspectAsset: inspector }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("has no ZIP entry") });
    const removedDuringValidation = new Map(archive.entries);
    await expect(importProjectPackage(target, memoryAssets(), {
      ...archive, entries: removedDuringValidation,
    }, false, {
      crypto,
      inspectAsset: inspector,
      onProgress: (value) => { if (value.phase === "validate") removedDuringValidation.delete(asset.path); },
    })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("is missing from the ZIP") });
  });

  it("detects an artwork change between validation and staging and rejects altered inspector output", async () => {
    const source = await createSourcePackage();
    const archive = await readProjectPackage(source.blob, { crypto });
    const asset = archive.manifest.assets[0]!;
    const entry = archive.entries.get(asset.path)!;
    const manifestEntry = archive.entries.get("manifest.json")!;
    const manifestBytes = new Uint8Array(await archive.blob.slice(
      manifestEntry.dataOffset, manifestEntry.dataOffset + manifestEntry.uncompressedSize,
    ).arrayBuffer());
    const data = new Uint8Array(await archive.blob.slice(entry.dataOffset, entry.dataOffset + entry.uncompressedSize).arrayBuffer());
    data[0] ^= 1;
    const changedBlob = await storedZip([
      { path: "manifest.json", bytes: manifestBytes },
      { path: entry.path, bytes: data },
    ]);
    const changedArchive = await readProjectPackage(changedBlob, { crypto });
    const changedEntry = changedArchive.entries.get(asset.path)!;
    const reads = { count: 0 };
    const shiftingBlob = {
      size: archive.blob.size,
      slice(start?: number, end?: number, contentType?: string): Blob {
        if (start === entry.localOffset && end === entry.spanEnd) {
          reads.count += 1;
          return reads.count === 1
            ? archive.blob.slice(start, end, contentType)
            : changedArchive.blob.slice(changedEntry.localOffset, changedEntry.spanEnd, contentType);
        }
        return archive.blob.slice(start, end, contentType);
      },
    } as Blob;
    const mutableEntries = new Map(archive.entries);
    const target = await repository();
    await expect(importProjectPackage(target, memoryAssets(), {
      ...archive, blob: shiftingBlob, entries: mutableEntries,
    }, false, {
      crypto,
      inspectAsset: inspector,
      onProgress: (value) => {
        if (value.phase === "validate") mutableEntries.set(asset.path, { ...entry, crc32: changedEntry.crc32 });
      },
    })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("changed between validation and staging") });
    expect(reads.count).toBe(2);

    let inspection = 0;
    await expect(importProjectPackage(target, memoryAssets(), archive, false, {
      crypto,
      inspectAsset: async (file) => {
        inspection += 1;
        return inspection === 1
          ? { name: file.name, mimeType: "image/png", blob: file }
          : { name: file.name, mimeType: "image/png", blob: new Blob([PNG, new Uint8Array([1])], { type: "image/png" }) };
      },
    })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("changed during validation") });
    expect(inspection).toBe(2);

    let oversizeInspection = 0;
    await expect(importProjectPackage(target, memoryAssets(), archive, false, {
      crypto,
      inspectAsset: async (file) => {
        oversizeInspection += 1;
        return oversizeInspection === 1
          ? { name: file.name, mimeType: "image/png", blob: file }
          : {
            name: file.name,
            mimeType: "image/png",
            blob: { size: 10 * 1024 * 1024 + 1, type: "image/png", arrayBuffer: async () => new ArrayBuffer(0) } as unknown as Blob,
          };
      },
    })).rejects.toMatchObject({ code: "limit-exceeded", message: expect.stringContaining("10 MiB") });
  });

  it("handles artwork write races, read-back failure, and concurrent duplicate imports safely", async () => {
    const source = await createSourcePackage();
    const archive = await readProjectPackage(source.blob, { crypto });
    const target = await repository();
    let gets = 0;
    const raceStore: ArtworkAssetStore = {
      put: async () => { throw new Error("write raced with another tab"); },
      get: async (id) => {
        gets += 1;
        return gets === 1 ? null : {
          assetId: id, name: "other.png", mimeType: "image/png",
          blob: new Blob([PNG, new Uint8Array([7])], { type: "image/png" }),
        };
      },
      remove: async () => undefined,
    };
    await expect(importProjectPackage(target, raceStore, archive, false, { crypto, inspectAsset: inspector }))
      .rejects.toMatchObject({ code: "conflict", message: expect.stringContaining("created or changed by another operation") });

    const nonErrorWriteFailure: ArtworkAssetStore = {
      put: async () => { throw "disk unavailable"; },
      get: async () => null,
      remove: async () => undefined,
    };
    await expect(importProjectPackage(target, nonErrorWriteFailure, archive, false, { crypto, inspectAsset: inspector }))
      .rejects.toMatchObject({ code: "storage", message: expect.stringContaining("storage failed") });

    const stored = new Map<string, StoredArtworkAsset>();
    const badReadback: ArtworkAssetStore = {
      put: async (assetRecord) => { stored.set(assetRecord.assetId, assetRecord); },
      get: async (id) => {
        gets += 1;
        return gets === 1 ? null : ({
          assetId: id, name: "wrong.png", mimeType: "image/jpeg",
          blob: new Blob([PNG], { type: "image/jpeg" }),
        } as unknown as StoredArtworkAsset);
      },
      remove: async (id) => { stored.delete(id); },
    };
    gets = 0;
    await expect(importProjectPackage(target, badReadback, archive, false, { crypto, inspectAsset: inspector }))
      .rejects.toMatchObject({ code: "storage", message: expect.stringContaining("read-back verification") });
    expect(stored.size).toBe(0);

    const concurrentRepository = new Proxy(target, {
      get(repositoryTarget, property) {
        if (property === "importProjectBundle") {
          return async () => ({
            status: "already-imported" as const,
            receipt: {
              packageSha256: archive.packageSha256,
              projectId: archive.manifest.project.id,
              importedAt: TIME,
              importedAsCopy: false,
            },
          });
        }
        const value = Reflect.get(repositoryTarget, property, repositoryTarget) as unknown;
        return typeof value === "function" ? value.bind(repositoryTarget) : value;
      },
    });
    const concurrentAssets = memoryAssets();
    const duplicate = await importProjectPackage(concurrentRepository, concurrentAssets, archive, false, {
      crypto, inspectAsset: inspector,
    });
    expect(duplicate.status).toBe("already-imported");
    expect(concurrentAssets.records.size).toBe(0);

    const orphaningAssets: ArtworkAssetStore = {
      put: async (assetRecord) => { concurrentAssets.records.set(assetRecord.assetId, assetRecord); },
      get: async (id) => concurrentAssets.records.get(id) ?? null,
      remove: async () => { throw new Error("cleanup is blocked"); },
    };
    await expect(importProjectPackage(concurrentRepository, orphaningAssets, archive, false, {
      crypto, inspectAsset: inspector,
    })).rejects.toMatchObject({ code: "storage", message: expect.stringContaining("unreferenced") });

    const importFailure = (failure: unknown): ProjectRepository => new Proxy(target, {
      get(repositoryTarget, property) {
        if (property === "importProjectBundle") return async () => { throw failure; };
        const value = Reflect.get(repositoryTarget, property, repositoryTarget) as unknown;
        return typeof value === "function" ? value.bind(repositoryTarget) : value;
      },
    });
    const primitiveFailureAssets = memoryAssets();
    await expect(importProjectPackage(importFailure("transaction failed"), primitiveFailureAssets, archive, false, {
      crypto, inspectAsset: inspector,
    })).rejects.toMatchObject({ code: "transaction", message: expect.stringContaining("Project import failed") });
    expect(primitiveFailureAssets.records.size).toBe(0);

    const quotaFailure = Object.assign(new Error("quota exhausted"), { code: "quota-exceeded" });
    await expect(importProjectPackage(importFailure(quotaFailure), memoryAssets(), archive, false, {
      crypto, inspectAsset: inspector,
    })).rejects.toMatchObject({ code: "quota-exceeded", message: expect.stringContaining("quota exhausted") });
  });

  it("rejects malformed manifests, excess assets, stale hashes, and oversized JSON before import", async () => {
    const source = await createSourcePackage();
    const mutations: Array<{ label: string; mutate: (manifest: Record<string, unknown>) => void; resign?: boolean }> = [
      { label: "unknown manifest key", mutate: (manifest) => { manifest.extra = true; } },
      { label: "unsupported format", mutate: (manifest) => { manifest.format = "other"; } },
      { label: "unsupported package version", mutate: (manifest) => { manifest.packageVersion = 6; } },
      { label: "custom-style package version without its capture list", mutate: (manifest) => { manifest.packageVersion = 5; } },
      {
        label: "custom-style package version without a custom style",
        mutate: (manifest) => { manifest.packageVersion = 5; manifest.measurementCaptures = []; },
      },
      { label: "capture package version without capture sessions", mutate: (manifest) => { manifest.packageVersion = 4; } },
      { label: "malformed field observations", mutate: (manifest) => { manifest.fieldObservations = [{}]; } },
      {
        label: "field history references a foreign style",
        mutate: (manifest) => {
          const observations = manifest.fieldObservations as Array<Record<string, unknown>>;
          observations[0] = { ...observations[0], styleId: "77777777-7777-4777-8777-777777777777" };
        },
      },
      { label: "missing field history", mutate: (manifest) => { manifest.fieldObservations = []; } },
      {
        label: "duplicate field history",
        mutate: (manifest) => {
          const observations = manifest.fieldObservations as unknown[];
          manifest.fieldObservations = [observations[0], observations[0]];
        },
      },
      { label: "malformed package digest", mutate: (manifest) => { manifest.packageSha256 = "bad"; }, resign: false },
      { label: "malformed project", mutate: (manifest) => { manifest.project = null; } },
      { label: "project/style membership mismatch", mutate: (manifest) => { manifest.styles = []; } },
      { label: "malformed style", mutate: (manifest) => { manifest.styles = [{}]; } },
      { label: "malformed recovery", mutate: (manifest) => { manifest.recoveries = [{}]; } },
      {
        label: "too many assets",
        mutate: (manifest) => {
          const assets = manifest.assets as unknown[];
          manifest.assets = Array.from({ length: 129 }, () => assets[0]);
        },
      },
      {
        label: "duplicate asset attribution",
        mutate: (manifest) => {
          const assets = manifest.assets as Array<Record<string, unknown>>;
          assets[0] = { ...assets[0], attribution: ["Studio reference", "Studio reference"] };
        },
      },
      {
        label: "attribution does not match saved placements",
        mutate: (manifest) => {
          const assets = manifest.assets as Array<Record<string, unknown>>;
          assets[0] = { ...assets[0], attribution: [] };
        },
      },
      {
        label: "unsafe artwork name",
        mutate: (manifest) => {
          const assets = manifest.assets as Array<Record<string, unknown>>;
          assets[0] = { ...assets[0], name: "../front.png" };
        },
      },
      {
        label: "duplicate asset identity",
        mutate: (manifest) => {
          const assets = manifest.assets as unknown[];
          manifest.assets = [assets[0], assets[0]];
        },
      },
      {
        label: "artwork IDs do not match style references",
        mutate: (manifest) => {
          const assets = manifest.assets as Array<Record<string, unknown>>;
          assets[0] = {
            ...assets[0],
            assetId: "local-ffffffffffffffffffffffffffffffff-png",
            path: "assets/local-ffffffffffffffffffffffffffffffff-png",
          };
        },
      },
      { label: "referenced artwork omitted from manifest", mutate: (manifest) => { manifest.assets = []; } },
    ];
    for (const candidate of mutations) {
      const malformed = await replacePackageManifest(source.blob, candidate.mutate, candidate.resign);
      await expect(readProjectPackage(malformed, { crypto }), candidate.label)
        .rejects.toBeInstanceOf(ProjectPackageError);
    }

    const noReferenceButExtraFile = await replacePackageManifest(source.blob, (manifest) => {
      const styles = manifest.styles as Array<Record<string, unknown>>;
      const style = styles[0]!;
      const design = style.design as Record<string, unknown>;
      const surface = design.surface as Record<string, Record<string, unknown>>;
      const [key, record] = Object.entries(surface)[0]!;
      const placements = record.placements as Array<Record<string, unknown>>;
      const nextRecord = { ...record, placements: placements.map(({ assetId: _assetId, ...placement }) => placement) };
      surface[key] = nextRecord;
      manifest.assets = [];
    });
    await expect(readProjectPackage(noReferenceButExtraFile, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package" });

    const staleDigest = await replacePackageManifest(source.blob, (manifest) => {
      const project = manifest.project as Record<string, unknown>;
      manifest.project = { ...project, name: "A changed but otherwise valid project name" };
    }, false);
    await expect(readProjectPackage(staleDigest, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("SHA-256") });

    const archive = await readProjectPackage(source.blob, { crypto });
    const originalManifest = new Uint8Array(await archive.blob.slice(
      archive.entries.get("manifest.json")!.dataOffset,
      archive.entries.get("manifest.json")!.dataOffset + archive.entries.get("manifest.json")!.uncompressedSize,
    ).arrayBuffer());
    await expect(readProjectPackage(await storedZip([
      { path: "manifest.json", bytes: new Uint8Array([...originalManifest, ...new Uint8Array(PROJECT_PACKAGE_MAX_MANIFEST_BYTES + 1 - originalManifest.length)]) },
      ...archive.manifest.assets.map((asset) => {
        const entry = archive.entries.get(asset.path)!;
        return {
          path: entry.path,
          bytes: new Uint8Array(),
        };
      }),
    ]), { crypto })).rejects.toMatchObject({ code: "limit-exceeded" });
    await expect(readProjectPackage(await storedZip([{ path: "manifest.json", bytes: new Uint8Array([0xff, 0xfe]) }]), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package" });
    await expect(readProjectPackage(await storedZip([{ path: "manifest.json", bytes: new Uint8Array([0x7b]) }]), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("not valid UTF-8 JSON") });
    await expect(readProjectPackage(await storedZip([{ path: "manifest.json", bytes: new TextEncoder().encode("[]") }]), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package" });
    await expect(readProjectPackage(await storedZip([{ path: "manifest.json", bytes: new TextEncoder().encode("null") }]), { crypto }))
      .rejects.toMatchObject({ code: "invalid-package" });
  }, 30_000);

  it.each([false, true])("confirms before storing or activating a verified backup (collision: %s)", async (collision) => {
    const source = await createSourcePackage();
    const archive = await readProjectPackage(source.blob, { crypto });
    const target = await repository();
    const originalId = collision ? PROJECT_ID : SECOND_PROJECT_ID;
    await target.initializeFirstRun(originalId, collision ? STYLE_ID : SECOND_STYLE_ID, TIME);
    const original = await target.loadProject(originalId);
    const assets = memoryAssets();
    const options = { crypto, inspectAsset: inspector, now: () => TIME };
    const decline = vi.fn(() => false);
    await expect(importProjectPackage(target, assets, archive, decline, options))
      .resolves.toEqual({ status: "canceled" });
    expect(decline).toHaveBeenCalledTimes(1);
    expect(decline).toHaveBeenCalledWith(collision ? expect.stringContaining("source IDs") : null);
    expect((await target.readActiveProject())?.project.id).toBe(originalId);
    expect(await target.readProjectImportReceipt(archive.packageSha256)).toBeNull();
    expect(await target.loadProject(originalId)).toEqual(original);
    expect(assets.records.size).toBe(0);

    const accept = vi.fn(() => true);
    const result = await importProjectPackage(target, assets, archive, accept, options);
    expect(result).toMatchObject({ status: "imported", importedAsCopy: collision });
    expect(accept).toHaveBeenCalledTimes(1);
    expect((await target.readActiveProject())?.project.id).not.toBe(originalId);
    expect(await target.loadProject(originalId)).toEqual(original);
    expect(assets.records.size).toBe(1);
    const duplicate = vi.fn(() => true);
    await expect(importProjectPackage(target, assets, archive, duplicate, options))
      .resolves.toMatchObject({ status: "already-imported" });
    expect(duplicate).not.toHaveBeenCalled();
  });

  it("validates artwork checksums and safe-image output before touching project storage", async () => {
    const source = await createSourcePackage();
    const archive = await readProjectPackage(source.blob, { crypto });
    const manifestEntry = archive.entries.get("manifest.json")!;
    const manifestBytes = new Uint8Array(await archive.blob.slice(
      manifestEntry.dataOffset, manifestEntry.dataOffset + manifestEntry.uncompressedSize,
    ).arrayBuffer());
    const asset = archive.manifest.assets[0]!;
    const assetEntry = archive.entries.get(asset.path)!;
    const changedBytes = new Uint8Array(await archive.blob.slice(
      assetEntry.dataOffset, assetEntry.dataOffset + assetEntry.uncompressedSize,
    ).arrayBuffer());
    changedBytes[0] ^= 0xff;

    const changedArchive = await readProjectPackage(await storedZip([
      { path: "manifest.json", bytes: manifestBytes },
      { path: assetEntry.path, bytes: changedBytes },
    ]), { crypto });
    const target = await repository();
    const assets = memoryAssets();
    const confirm = vi.fn(() => true);
    await expect(importProjectPackage(target, assets, changedArchive, confirm, { crypto, inspectAsset: inspector }))
      .rejects.toMatchObject({ code: "invalid-package" });
    expect(confirm).not.toHaveBeenCalled();
    expect(await target.readActiveProject()).toBeNull();
    expect(assets.records.size).toBe(0);

    const rawCorruption = new Uint8Array(await archive.blob.arrayBuffer());
    rawCorruption[assetEntry.dataOffset] ^= 0xff;
    const crcArchive = await readProjectPackage(new Blob([rawCorruption.buffer as ArrayBuffer]), { crypto });
    await expect(importProjectPackage(target, assets, crcArchive, false, { crypto, inspectAsset: inspector }))
      .rejects.toMatchObject({ code: "invalid-package" });
    expect(await target.readActiveProject()).toBeNull();

    await expect(importProjectPackage(target, assets, archive, false, {
      crypto,
      inspectAsset: async (file) => ({ name: file.name, mimeType: "image/jpeg", blob: file }),
    })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("safe-image validation") });
    await expect(importProjectPackage(target, assets, archive, false, {
      crypto,
      inspectAsset: async () => { throw "inspector failed"; },
    })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("invalid image") });
    await expect(importProjectPackage(target, assets, archive, false, {
      crypto,
      inspectAsset: async (file) => ({ name: file.name, mimeType: file.type as "image/png", blob: new Blob([PNG, new Uint8Array([5])], { type: file.type }) }),
    })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("changed during safe-image validation") });
  });

  it("rejects orphaned or duplicate recovery records and remaps a valid recovery with copied style IDs", async () => {
    const source = await createSourcePackage();
    const orphaned = await replacePackageManifest(source.blob, (manifest) => {
      manifest.recoveries = [recoveryRecord(SECOND_STYLE_ID)];
    });
    await expect(readProjectPackage(orphaned, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("must reference a style") });

    const recovery = recoveryRecord();
    const duplicate = await replacePackageManifest(source.blob, (manifest) => {
      manifest.recoveries = [recovery, recovery];
    });
    await expect(readProjectPackage(duplicate, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("multiple recovery") });

    const valid = await replacePackageManifest(source.blob, (manifest) => {
      manifest.recoveries = [recovery];
    });
    const archive = await readProjectPackage(valid, { crypto });
    const target = await repository();
    const outcome = await importProjectPackage(target, memoryAssets(), archive, true, {
      crypto,
      now: () => TIME,
      idFactory: deterministicUuidFactory(),
      inspectAsset: inspector,
    });
    expect(outcome).toMatchObject({ status: "imported", importedAsCopy: true });
    if (outcome.status !== "imported") throw new Error("Copy import did not complete.");
    const copied = await target.readProjectBundle(outcome.projectId);
    expect(copied?.recoveries).toHaveLength(1);
    expect(copied?.recoveries[0]?.styleId).toBe(copied?.styles[0]?.id);
    expect(copied?.recoveries[0]?.styleId).not.toBe(STYLE_ID);
  });

  it("preserves archived secondary styles while remapping an artwork-free project copy", async () => {
    const initial = bundle("Archived copy", SECOND_PROJECT_ID, STYLE_ID);
    const removeArtwork = (style: StyleRecord): StyleRecord => ({
      ...style,
      design: {
        ...style.design,
        surface: Object.fromEntries(Object.entries(style.design.surface).map(([key, record]) => [
          key,
          {
            ...record,
            placements: (record.placements as readonly import("../surface/placement").ArtworkPlacement[])
              .map(({ assetId: _assetId, ...placement }) => placement),
          },
        ])),
      },
    });
    const active = removeArtwork(initial.style);
    const archived = {
      ...removeArtwork(initial.style),
      id: SECOND_STYLE_ID,
      name: "Archived style",
      archivedAt: TIME,
      techPack: { ...initial.style.techPack, styleId: SECOND_STYLE_ID },
    };
    const project = {
      ...initial.project,
      styleIds: [active.id, archived.id],
      activeStyleId: active.id,
    };
    const packed = await createProjectPackage({ project, styles: [active, archived], recoveries: [] }, memoryAssets(), { crypto });
    const archive = await readProjectPackage(packed, { crypto });
    const target = await repository();
    const imported = await importProjectPackage(target, memoryAssets(), archive, true, {
      crypto,
      now: () => TIME,
      idFactory: deterministicUuidFactory(),
    });
    expect(imported).toMatchObject({ status: "imported", importedAsCopy: true });
    if (imported.status !== "imported") throw new Error("Copy import did not complete.");
    const copied = await target.loadProject(imported.projectId);
    expect(copied?.styles).toHaveLength(2);
    expect(copied?.styles.find((style) => style.name === "Archived style")?.archivedAt).toBe(TIME);
    expect(copied?.styles.every((style) => style.id !== STYLE_ID && style.id !== SECOND_STYLE_ID)).toBe(true);
  });

  it("round-trips semantic edit source, operation order, undo/redo history, and recovery in a project package", async () => {
    const source = bundle("Semantic backup");
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const options = defaultGarmentOptions(recipe.options ?? []);
    const sourceInputs = {
      measurements: Object.fromEntries(recipe.fields.map((field) => [field, STANDARD_M[field]])),
      options,
    };
    const base = recipe.draft(STANDARD_M, options);
    const fingerprint = await semanticEditSourceFingerprint(recipe.name, base, crypto, sourceInputs);
    const anchors = semanticAnchorCatalog(recipe.name, base).filter((anchor) => anchor.roleId === "front");
    const first = createAnchorMoveOperation(recipe.name, fingerprint, base, "edit-1", anchors[0]!.id, { x: 0.05, y: 0 });
    const second = createAnchorMoveOperation(recipe.name, fingerprint, base, "edit-2", anchors[1]!.id, { x: 0, y: 0.05 });
    const edited = appendSemanticEditOperations(
      appendSemanticEditOperations(emptySemanticEditDocument(recipe.name, fingerprint, sourceInputs), [first]),
      [second],
    );
    const semanticEdits = undoSemanticEdit(edited);
    const style: StyleRecord = {
      ...source.style,
      design: { ...source.style.design, semanticEdits },
    };
    const recovery = recoveryRecord();
    const recoveries = [{
      ...recovery,
      payload: { ...recovery.payload, semanticEdits },
    }];
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png",
      blob: new Blob([PNG], { type: "image/png" }),
    });
    const packed = await createProjectPackage({
      project: source.project, styles: [style], recoveries,
    }, assets, { crypto });
    const archive = await readProjectPackage(packed, { crypto });
    const target = await repository();
    const targetAssets = memoryAssets();
    await importProjectPackage(target, targetAssets, archive, false, { crypto, inspectAsset: inspector });
    const imported = await target.readProjectBundle(PROJECT_ID);
    expect(imported?.styles[0]?.design.semanticEdits).toEqual(semanticEdits);
    expect(imported?.recoveries[0]?.payload.semanticEdits).toEqual(semanticEdits);
    expect((imported?.styles[0]?.design.semanticEdits as typeof semanticEdits).operations.map((operation) => operation.id))
      .toEqual(["edit-1"]);
    expect((imported?.styles[0]?.design.semanticEdits as typeof semanticEdits).future[0]?.map((operation) => operation.id))
      .toEqual(["edit-1", "edit-2"]);
  });

  it("rejects non-canonical import clocks and exhausts repeated invalid copy identities without writing", async () => {
    const source = await createSourcePackage();
    const archive = await readProjectPackage(source.blob, { crypto });
    const target = await repository();
    await expect(importProjectPackage(target, memoryAssets(), archive, false, {
      crypto,
      now: () => "yesterday",
      inspectAsset: inspector,
    })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("canonical UTC") });
    const emptyTarget = await repository();
    await expect(importProjectPackage(emptyTarget, memoryAssets(), archive, true, {
      crypto,
      now: () => TIME,
      idFactory: () => "invalid-id",
      inspectAsset: inspector,
    })).rejects.toMatchObject({ code: "storage", message: expect.stringContaining("Secure, unique project IDs") });
    expect(await emptyTarget.readActiveProject()).toBeNull();

    const noSecureIds = await repository();
    vi.stubGlobal("crypto", { subtle: crypto.subtle });
    try {
      await expect(importProjectPackage(noSecureIds, memoryAssets(), archive, true, {
        crypto,
        now: () => TIME,
        inspectAsset: inspector,
      })).rejects.toMatchObject({ code: "storage", message: expect.stringContaining("Secure IDs are unavailable") });
      expect(await noSecureIds.readActiveProject()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("uses the built-in safe SVG inspector when an importer does not provide an override", async () => {
    const source = bundle();
    const assetId = "local-abcdefabcdefabcdefabcdefabcdefab-svg";
    const [surfaceKey, surfaceRecord] = Object.entries(source.style.design.surface)[0]!;
    const placements = surfaceRecord.placements as readonly import("../surface/placement").ArtworkPlacement[];
    const style: StyleRecord = {
      ...source.style,
      design: {
        ...source.style.design,
        surface: {
          ...source.style.design.surface,
          [surfaceKey]: {
            ...surfaceRecord,
            placements: [{ ...placements[0]!, assetId, sourceName: "SVG source" }],
          },
        },
      },
    };
    const project = { ...source.project, styleIds: [style.id], activeStyleId: style.id };
    const sourceAssets = memoryAssets();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="8"><rect width="12" height="8" fill="#336699"/></svg>';
    sourceAssets.records.set(assetId, {
      assetId, name: "front.svg", mimeType: "image/svg+xml", blob: new Blob([svg], { type: "image/svg+xml" }),
    });
    const packed = await createProjectPackage({ project, styles: [style], recoveries: [] }, sourceAssets, { crypto });
    const archive = await readProjectPackage(packed, { crypto });
    const target = await repository();
    const targetAssets = memoryAssets();
    const dom = new JSDOM();
    vi.stubGlobal("DOMParser", dom.window.DOMParser);
    vi.stubGlobal("XMLSerializer", dom.window.XMLSerializer);
    try {
      const imported = await importProjectPackage(target, targetAssets, archive, false, { crypto });
      expect(imported).toEqual({ status: "imported", projectId: project.id, importedAsCopy: false });
      const stored = targetAssets.records.get(assetId)!;
      expect(stored.mimeType).toBe("image/svg+xml");
      expect(await stored.blob.text()).toContain("<svg");
      expect(await stored.blob.text()).toContain('width="12"');
    } finally {
      dom.window.close();
      vi.unstubAllGlobals();
    }
  });

  it("reuses identical asset bytes and requires an explicit copy when an asset ID has different bytes", async () => {
    const source = bundle("Distinct project", SECOND_PROJECT_ID, SECOND_STYLE_ID);
    const sourceAssets = memoryAssets();
    sourceAssets.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
    });
    const blob = await createProjectPackage({ project: source.project, styles: [source.style], recoveries: [] }, sourceAssets, { crypto });
    const archive = await readProjectPackage(blob, { crypto });
    const identicalTarget = await repository();
    const identicalAssets = memoryAssets();
    const existing = { assetId: ASSET_ID, name: "already-here.png", mimeType: "image/png" as const, blob: new Blob([PNG], { type: "image/png" }) };
    identicalAssets.records.set(ASSET_ID, existing);
    const identicalPut = vi.spyOn(identicalAssets, "put");
    expect(await importProjectPackage(identicalTarget, identicalAssets, archive, false, { crypto, inspectAsset: inspector }))
      .toMatchObject({ status: "imported", projectId: SECOND_PROJECT_ID });
    expect(identicalPut).not.toHaveBeenCalled();
    expect(identicalAssets.records.get(ASSET_ID)).toBe(existing);

    const differentTarget = await repository();
    const differentAssets = memoryAssets();
    const original = { ...existing, blob: new Blob([PNG, new Uint8Array([99])], { type: "image/png" }) };
    differentAssets.records.set(ASSET_ID, original);
    const blocked = await importProjectPackage(differentTarget, differentAssets, archive, false, { crypto, inspectAsset: inspector });
    expect(blocked.status).toBe("copy-required");
    expect(blocked.status === "copy-required" && blocked.reason).toContain("artwork ID");
    const copied = await importProjectPackage(differentTarget, differentAssets, archive, true, {
      crypto, inspectAsset: inspector, now: () => TIME, idFactory: deterministicUuidFactory(),
    });
    expect(copied).toMatchObject({ status: "imported", importedAsCopy: true });
    if (copied.status !== "imported") throw new Error("Asset collision copy was not created.");
    const copy = await differentTarget.loadProject(copied.projectId);
    expect(copy?.project.importedFrom?.projectId).toBe(SECOND_PROJECT_ID);
    const copiedAssetId = (copy?.activeStyle.design.surface[Object.keys(copy.activeStyle.design.surface)[0]!]!.placements[0] as import("../surface/placement").ArtworkPlacement).assetId;
    expect(copiedAssetId).not.toBe(ASSET_ID);
    expect(differentAssets.records.get(ASSET_ID)).toBe(original);
    expect(differentAssets.records.get(copiedAssetId!)?.blob.size).toBe(PNG.byteLength);
  });

  it("reports a style-ID collision separately when the source project ID is new", async () => {
    const source = bundle("Style collision", SECOND_PROJECT_ID, STYLE_ID);
    const sourceAssets = memoryAssets();
    sourceAssets.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png",
      blob: new Blob([PNG], { type: "image/png" }),
    });
    const packed = await createProjectPackage({
      project: source.project, styles: [source.style], recoveries: [],
    }, sourceAssets, { crypto });
    const archive = await readProjectPackage(packed, { crypto });
    const target = await repository();
    await target.initializeFirstRun(PROJECT_ID, STYLE_ID, TIME);
    const result = await importProjectPackage(target, memoryAssets(), archive, false, { crypto, inspectAsset: inspector });
    expect(result.status).toBe("copy-required");
    expect(result.status === "copy-required" && result.reason).toContain("style ID");
  });

  it("cleans staged artwork after a repository abort and reports when cleanup itself fails", async () => {
    const { archive, ids } = await createTwoAssetArchive();
    const target = await repository();
    const targetAssets = memoryAssets();
    const originalAdd = IDBObjectStore.prototype.add;
    const addSpy = vi.spyOn(IDBObjectStore.prototype, "add").mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if (this.name === "imports") throw new DOMException("simulated package-receipt failure", "QuotaExceededError");
      return originalAdd.call(this, value, key);
    });
    await expect(importProjectPackage(target, targetAssets, archive, false, { crypto, inspectAsset: inspector }))
      .rejects.toMatchObject({ code: "quota-exceeded", message: expect.stringContaining("Staged artwork was removed") });
    addSpy.mockRestore();
    expect(targetAssets.records.size).toBe(0);
    expect(await target.readActiveProject()).toBeNull();
    await target.readProjectImportReceipt(archive.packageSha256);

    const cleanupTarget = await repository();
    let puts = 0;
    const staged = new Map<string, StoredArtworkAsset>();
    const cleanupAssets: ArtworkAssetStore = {
      async put(asset) {
        puts += 1;
        if (puts === 2) throw new Error("simulated storage write failure");
        staged.set(asset.assetId, asset);
      },
      async get(id) { return staged.get(id) ?? null; },
      async remove() { throw new Error("simulated cleanup failure"); },
    };
    await expect(importProjectPackage(cleanupTarget, cleanupAssets, archive, false, { crypto, inspectAsset: inspector }))
      .rejects.toMatchObject({ code: "storage", message: expect.stringContaining("unreferenced") });
    expect([...staged.keys()]).toEqual([ids[0]]);
    expect(await cleanupTarget.readActiveProject()).toBeNull();
  });

  it("cancels after staging begins and removes every asset staged by the incomplete import", async () => {
    const { archive } = await createTwoAssetArchive();
    const target = await repository();
    const controller = new AbortController();
    const staged = memoryAssets();
    const put = staged.put.bind(staged);
    vi.spyOn(staged, "put").mockImplementation(async (asset) => {
      await put(asset);
      if (staged.records.size === 1) controller.abort();
    });
    await expect(importProjectPackage(target, staged, archive, false, {
      crypto, signal: controller.signal, inspectAsset: inspector,
    })).rejects.toMatchObject({ code: "cancelled" });
    expect(staged.records.size).toBe(0);
    expect(await target.readActiveProject()).toBeNull();
  });

  it("leaves no project record or staged asset when the safe image inspection rejects", async () => {
    const source = await createSourcePackage();
    const archive = await readProjectPackage(source.blob, { crypto });
    const target = await repository();
    const assets = memoryAssets();
    await expect(importProjectPackage(target, assets, archive, false, {
      crypto,
      inspectAsset: async () => { throw new Error("fake image bytes"); },
    })).rejects.toBeInstanceOf(ProjectPackageError);
    expect(await target.readActiveProject()).toBeNull();
    expect(assets.records.size).toBe(0);
  });

  it("reports determinate, monotonic package progress and does not change source records", async () => {
    const source = await createSourcePackage();
    const progress = vi.fn();
    const snapshot = { project: bundle().project, styles: [bundle().style], recoveries: [] };
    const exported = await createProjectPackage(snapshot, source.assets, { crypto, onProgress: progress });
    expect(exported.size).toBeGreaterThan(0);
    const writes = progress.mock.calls.map(([value]) => value).filter((value) => value.phase === "write");
    expect(writes.length).toBeGreaterThan(0);
    const finalWrite = writes[writes.length - 1];
    expect(finalWrite).toMatchObject({ completedBytes: finalWrite.totalBytes });
    expect(source.assets.records.size).toBe(1);
  });

  it("enforces export asset, content, manifest, integrity, and cancellation boundaries", async () => {
    const ids = (count: number): string[] => Array.from({ length: count }, (_, index) =>
      "local-" + (index + 1).toString(16).padStart(32, "0") + "-png");
    const tooMany = snapshotWithArtworkRefs(ids(PROJECT_PACKAGE_MAX_ASSETS + 1));
    const untouchedStore = { put: vi.fn(), get: vi.fn(async () => null), remove: vi.fn() };
    await expect(createProjectPackage(tooMany, untouchedStore, { crypto }))
      .rejects.toMatchObject({ code: "limit-exceeded" });
    expect(untouchedStore.get).not.toHaveBeenCalled();

    const refIds = ids(26);
    const overLimitSnapshot = snapshotWithArtworkRefs(refIds);
    const sizes = [...Array.from({ length: 25 }, () => 10 * 1024 * 1024), 7 * 1024 * 1024];
    const fakeAssets = new Map<string, StoredArtworkAsset>();
    refIds.forEach((assetId, index) => fakeAssets.set(assetId, {
      assetId,
      name: "large-" + index + ".png",
      mimeType: "image/png",
      blob: { size: sizes[index]!, type: "image/png", arrayBuffer: async () => new ArrayBuffer(0) } as unknown as Blob,
    }));
    const fakeStore: ArtworkAssetStore = {
      put: async () => undefined,
      get: async (assetId) => fakeAssets.get(assetId) ?? null,
      remove: async () => undefined,
    };
    await expect(createProjectPackage(overLimitSnapshot, fakeStore, { crypto }))
      .rejects.toMatchObject({ code: "limit-exceeded", message: expect.stringContaining("uncompressed") });

    const exactSnapshot = snapshotWithArtworkRefs(refIds);
    const exactSizes = [...Array.from({ length: 25 }, () => 10 * 1024 * 1024), 6 * 1024 * 1024];
    exactSizes.forEach((size, index) => {
      const assetId = refIds[index]!;
      fakeAssets.set(assetId, {
        assetId,
        name: "large-" + index + ".png",
        mimeType: "image/png",
        blob: { size, type: "image/png", arrayBuffer: async () => new ArrayBuffer(0) } as unknown as Blob,
      });
    });
    await expect(createProjectPackage(exactSnapshot, fakeStore, { crypto }))
      .rejects.toMatchObject({ code: "limit-exceeded", message: expect.stringContaining("content") });
    expect(PROJECT_PACKAGE_MAX_CONTENT_BYTES).toBe(256 * 1024 * 1024);

    const noArt = snapshotWithArtworkRefs([]);
    const noAssets: ArtworkAssetStore = { put: async () => undefined, get: async () => null, remove: async () => undefined };
    await expect(createProjectPackage(noArt, noAssets, { crypto: {} as Crypto }))
      .rejects.toMatchObject({ code: "storage", message: expect.stringContaining("SHA-256 is unavailable") });
    const hugeManifest = {
      ...noArt,
      project: { ...noArt.project, name: "P".repeat(PROJECT_PACKAGE_MAX_MANIFEST_BYTES + 1) },
    };
    await expect(createProjectPackage(hugeManifest, noAssets, { crypto }))
      .rejects.toMatchObject({ code: "limit-exceeded", message: expect.stringContaining("manifest") });

    const missing = snapshotWithArtworkRefs([ASSET_ID]);
    await expect(createProjectPackage(missing, { put: async () => undefined, get: async () => null, remove: async () => undefined }, { crypto }))
      .rejects.toMatchObject({ code: "missing-asset" });
    const badAsset: StoredArtworkAsset = {
      assetId: ASSET_ID,
      name: "../unsafe.png",
      mimeType: "image/png",
      blob: new Blob([PNG], { type: "image/png" }),
    };
    await expect(createProjectPackage(missing, {
      put: async () => undefined, get: async () => badAsset, remove: async () => undefined,
    }, { crypto })).rejects.toMatchObject({ code: "invalid-package" });
    const unsupportedAsset = { ...badAsset, assetId: "local-1234567890abcdef1234567890abcdef-gif", name: "front.gif" };
    await expect(createProjectPackage(missing, {
      put: async () => undefined, get: async () => unsupportedAsset, remove: async () => undefined,
    }, { crypto })).rejects.toMatchObject({ code: "invalid-package" });

    const valid = await createSourcePackage();
    const validRecord = valid.assets.records.get(ASSET_ID)!;
    let reads = 0;
    const disappearing: ArtworkAssetStore = {
      put: async () => undefined,
      get: async () => ++reads === 1 ? validRecord : null,
      remove: async () => undefined,
    };
    await expect(createProjectPackage(snapshotWithArtworkRefs([ASSET_ID]), disappearing, { crypto }))
      .rejects.toMatchObject({ code: "missing-asset", message: expect.stringContaining("disappeared") });

    let changingReads = 0;
    const changedDuringExport: ArtworkAssetStore = {
      put: async () => undefined,
      get: async () => {
        changingReads += 1;
        return changingReads < 3 ? validRecord : {
          ...validRecord,
          blob: new Blob([PNG, new Uint8Array([4])], { type: "image/png" }),
        };
      },
      remove: async () => undefined,
    };
    await expect(createProjectPackage(snapshotWithArtworkRefs([ASSET_ID]), changedDuringExport, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("changed during backup") });

    const changingBlob = new Blob([PNG], { type: "image/png" });
    Object.defineProperty(changingBlob, "stream", {
      value: () => new ReadableStream<Uint8Array>({
        start(controller) { controller.enqueue(PNG.slice(0, 2)); controller.close(); },
      }),
    });
    const shortStreamAsset = { ...validRecord, blob: changingBlob };
    await expect(createProjectPackage(snapshotWithArtworkRefs([ASSET_ID]), {
      put: async () => undefined, get: async () => shortStreamAsset, remove: async () => undefined,
    }, { crypto })).rejects.toMatchObject({ code: "invalid-package", message: expect.stringContaining("changed during backup") });

    const progressBundle = bundle();
    await expect(createProjectPackage({ project: progressBundle.project, styles: [progressBundle.style], recoveries: [] }, valid.assets, {
      crypto,
      onProgress: (value) => { if (value.phase === "write") throw new Error("progress callback failed"); },
    })).rejects.toMatchObject({ code: "invalid-package", message: "progress callback failed" });
  });

  it("exports, validates, and imports bounded and near-cap package fixtures", async () => {
    const coverageRun = process.env.INFINIDRIP_COVERAGE === "1";
    const bounded = await pressurePackage(
      coverageRun ? "4-MiB-coverage" : "64-MiB",
      (coverageRun ? [1, 1, 1, 1] : [10, 10, 10, 10, 10, 10, 4])
        .map((mebibytes) => mebibytes * 1024 * 1024),
    );
    const boundedBytes = (coverageRun ? 4 : 64) * 1024 * 1024;
    expect(bounded.copiedAssetBytes).toBe(boundedBytes);
    expect(bounded.packageBytes).toBeLessThan(PROJECT_PACKAGE_MAX_BYTES);

    if (!coverageRun) {
      const nearCap = await pressurePackage("near-cap", Array.from({ length: 25 }, () => 10 * 1024 * 1024));
      expect(nearCap.copiedAssetBytes).toBe(250 * 1024 * 1024);
      expect(nearCap.packageBytes).toBeLessThan(PROJECT_PACKAGE_MAX_BYTES);
    }
  }, 300_000);
});

describe("G03 capture sessions in project backups", () => {
  const CHEST = "body.chest-girth";
  const CAPTURE_SESSION_ID = "3f0c6a2e-8d1b-4c5e-9a7f-2b6d8e1c4a90";
  const NEXT_TIME = "2026-09-24T16:00:05.000Z";
  const V3_KEYS = [
    "format", "packageVersion", "project", "styles", "recoveries", "fieldObservations",
    "styleRevisions", "exportManifests", "assets", "packageSha256",
  ];

  function packageCapture(styleId = STYLE_ID, projectId = PROJECT_ID): MeasurementCaptureRecord {
    const session = addCaptureReadingForField(createMeasurementCaptureSession(CAPTURE_SESSION_ID, "tee", TIME, styleId), CHEST, {
      id: "d34a5104-ae25-4b54-9a2b-fcc35237ff71",
      rawValue: "40.125",
      enteredUnit: "in",
      provenance: "USER_CAPTURED",
      evidenceStatus: "UNCONFIRMED",
      sourceLabel: "User-entered value; capture method and technique not qualified.",
      captureMethod: "Tape over a T-shirt",
      capturedAt: "2026-09-24T00:00:00.000Z",
      measurer: "HELPER",
    }, "2026-09-24T16:00:01.000Z");
    return {
      schemaVersion: MEASUREMENT_CAPTURE_RECORD_VERSION,
      styleId,
      projectId,
      recipeId: "tee",
      revision: 1,
      updatedAt: TIME,
      session,
      drafts: [{
        fieldId: CHEST, rawValue: "40 1/8", enteredUnit: "in", sourceNote: "Second try", captureMethod: "",
        captureDate: "2026-09-24", measurer: "SELF",
      }],
    };
  }

  function sourceSnapshot(): { snapshot: ProjectBundleSnapshot; assets: ReturnType<typeof memoryAssets> } {
    const source = bundle();
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
    });
    return { snapshot: { project: source.project, styles: [source.style], recoveries: [] }, assets };
  }

  async function manifestText(blob: Blob): Promise<string> {
    const archive = await readProjectPackage(blob, { crypto });
    const entry = archive.entries.get("manifest.json")!;
    return new TextDecoder().decode(await blob.slice(entry.dataOffset, entry.dataOffset + entry.uncompressedSize).arrayBuffer());
  }

  it("keeps capture-free backups at exact v3 and adds captures only as package v4", async () => {
    const { snapshot, assets } = sourceSnapshot();
    const plain = await createProjectPackage(snapshot, assets, { crypto, revisionIdFactory: deterministicUuidFactory() });
    const emptyCaptures = await createProjectPackage({ ...snapshot, measurementCaptures: [] }, assets, {
      crypto, revisionIdFactory: deterministicUuidFactory(),
    });
    const plainText = await manifestText(plain);
    expect(await manifestText(emptyCaptures)).toBe(plainText);
    expect(Object.keys(JSON.parse(plainText))).toEqual(V3_KEYS);
    const plainArchive = await readProjectPackage(plain, { crypto });
    expect(plainArchive.manifest.packageVersion).toBe(PROJECT_PACKAGE_VERSION);
    expect(plainArchive.manifest).not.toHaveProperty("measurementCaptures");

    const capture = packageCapture();
    const packed = await createProjectPackage({ ...snapshot, measurementCaptures: [capture] }, assets, {
      crypto, revisionIdFactory: deterministicUuidFactory(),
    });
    const packedText = JSON.parse(await manifestText(packed)) as Record<string, unknown>;
    expect(Object.keys(packedText)).toEqual([...V3_KEYS.slice(0, -1), "measurementCaptures", "packageSha256"]);
    const { packageVersion: _v4, measurementCaptures: _captures, packageSha256: _d4, ...v4Rest } = packedText;
    const { packageVersion: _v3, packageSha256: _d3, ...v3Rest } = JSON.parse(plainText) as Record<string, unknown>;
    expect(v4Rest).toEqual(v3Rest);
    const archive = await readProjectPackage(packed, { crypto });
    expect(archive.manifest.packageVersion).toBe(PROJECT_PACKAGE_CAPTURE_VERSION);
    expect(archive.manifest.measurementCaptures).toEqual([capture]);
    expect(archive.manifest.styles).toEqual(plainArchive.manifest.styles);
    expect(archive.manifest.styleRevisions).toEqual(plainArchive.manifest.styleRevisions);
    expect(archive.manifest.assets).toEqual(plainArchive.manifest.assets);

    await expect(createProjectPackage({ ...snapshot, measurementCaptures: [{ ...capture, drafts: "x" } as unknown as MeasurementCaptureRecord] }, assets, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package" });
    await expect(createProjectPackage({ ...snapshot, measurementCaptures: [packageCapture(STYLE_ID, SECOND_PROJECT_ID)] }, assets, { crypto }))
      .rejects.toMatchObject({ code: "invalid-package" });
  });

  it("restores captured values on import and remaps them only onto copied styles", async () => {
    const { snapshot, assets } = sourceSnapshot();
    const capture = packageCapture();
    const archive = await readProjectPackage(await createProjectPackage({ ...snapshot, measurementCaptures: [capture] }, assets, {
      crypto, revisionIdFactory: deterministicUuidFactory(),
    }), { crypto });
    const target = await repository();
    const targetAssets = memoryAssets();
    const imported = await importProjectPackage(target, targetAssets, archive, false, { crypto, now: () => TIME, inspectAsset: inspector });
    expect(imported).toMatchObject({ status: "imported", projectId: PROJECT_ID, importedAsCopy: false });
    expect(await target.readMeasurementCapture(STYLE_ID, "tee")).toEqual(capture);

    const updated: MeasurementCaptureRecord = {
      ...capture,
      revision: 2,
      updatedAt: NEXT_TIME,
      drafts: [{ ...capture.drafts[0]!, rawValue: "40 3/16" }],
    };
    await target.saveMeasurementCapture(updated, 1);
    const backup = await target.readProjectBundle(PROJECT_ID);
    const reArchive = await readProjectPackage(await createProjectPackage(backup!, targetAssets, { crypto }), { crypto });
    const options = { crypto, now: () => NEXT_TIME, idFactory: deterministicUuidFactory(), inspectAsset: inspector };
    expect(await importProjectPackage(target, targetAssets, reArchive, false, options)).toMatchObject({ status: "copy-required" });
    const copied = await importProjectPackage(target, targetAssets, reArchive, true, options);
    if (copied.status !== "imported") throw new Error("Capture package copy did not import.");
    expect(copied.projectId).not.toBe(PROJECT_ID);
    const copy = await target.readProjectBundle(copied.projectId);
    const copyStyleId = copy!.project.styleIds[0]!;
    expect(copyStyleId).not.toBe(STYLE_ID);
    const copiedCapture = await target.readMeasurementCapture(copyStyleId, "tee");
    expect(copiedCapture).toMatchObject({
      styleId: copyStyleId, projectId: copied.projectId, recipeId: "tee", revision: 1, updatedAt: NEXT_TIME, drafts: updated.drafts,
    });
    expect(copiedCapture!.session.id).not.toBe(updated.session.id);
    expect(copiedCapture!.session).toEqual({ ...updated.session, id: copiedCapture!.session.id, styleId: copyStyleId });
    expect(copy!.measurementCaptures).toEqual([copiedCapture]);
    // The source project's session is unchanged and still belongs only to the source style.
    expect(await target.readMeasurementCapture(STYLE_ID, "tee")).toEqual(updated);
    expect((await target.readProjectBundle(PROJECT_ID))!.measurementCaptures).toEqual([updated]);
  });

  it("rejects malformed, foreign, duplicate, empty, or misversioned capture data in a package", async () => {
    const { snapshot, assets } = sourceSnapshot();
    const packed = await createProjectPackage({ ...snapshot, measurementCaptures: [packageCapture()] }, assets, { crypto });
    const captureMutations: Array<{ label: string; mutate: (manifest: Record<string, unknown>) => void }> = [
      { label: "empty capture list", mutate: (manifest) => { manifest.measurementCaptures = []; } },
      { label: "capture list is not an array", mutate: (manifest) => { manifest.measurementCaptures = "x"; } },
      { label: "missing capture key", mutate: (manifest) => { delete manifest.measurementCaptures; } },
      { label: "capture key in a v3 package", mutate: (manifest) => { manifest.packageVersion = 3; } },
      { label: "malformed capture", mutate: (manifest) => { manifest.measurementCaptures = [{}]; } },
      {
        label: "capture for another project",
        mutate: (manifest) => { manifest.measurementCaptures = [packageCapture(STYLE_ID, SECOND_PROJECT_ID)]; },
      },
      {
        label: "capture for a style outside the project",
        mutate: (manifest) => { manifest.measurementCaptures = [packageCapture(SECOND_STYLE_ID, PROJECT_ID)]; },
      },
      {
        label: "duplicate style/recipe capture",
        mutate: (manifest) => { manifest.measurementCaptures = [packageCapture(), packageCapture()]; },
      },
    ];
    for (const candidate of captureMutations) {
      const malformed = await replacePackageManifest(packed, candidate.mutate);
      await expect(readProjectPackage(malformed, { crypto }), candidate.label)
        .rejects.toMatchObject({ code: "invalid-package" });
    }
  });

  describe("custom one-size styles (package v5)", () => {
    const STYLE_KEYS = [
      "schemaVersion", "id", "projectId", "name", "recipeId", "recipePresetId",
      "createdAt", "updatedAt", "revision", "archivedAt", "revisionHeadId", "design", "techPack",
    ];
    const CAPTURE_KEYS = [...V3_KEYS.slice(0, -1), "measurementCaptures", "packageSha256"];

    function customStyle(style: StyleRecord): CustomOneSizeStyleRecord {
      return { ...style, schemaVersion: CUSTOM_STYLE_RECORD_VERSION, sizeMode: CUSTOM_ONE_SIZE_MODE };
    }

    function firstStyle(manifest: Record<string, unknown>): Record<string, unknown> {
      return (manifest.styles as Array<Record<string, unknown>>)[0]!;
    }

    /** Manifest body without the fields that are allowed to differ between v3 and v5. */
    function sharedBody(text: string): Record<string, unknown> {
      const manifest = JSON.parse(text) as Record<string, unknown>;
      delete manifest.packageVersion;
      delete manifest.packageSha256;
      delete manifest.measurementCaptures;
      for (const style of manifest.styles as Array<Record<string, unknown>>) {
        delete style.schemaVersion;
        delete style.sizeMode;
      }
      return manifest;
    }

    it("writes custom styles only as package v5 and keeps legacy v3 and capture-only v4 manifests unchanged", async () => {
      const { snapshot, assets } = sourceSnapshot();
      const options = () => ({ crypto, revisionIdFactory: deterministicUuidFactory() });
      const capture = packageCapture();
      const v3Text = await manifestText(await createProjectPackage(snapshot, assets, options()));
      const v4Text = await manifestText(await createProjectPackage({ ...snapshot, measurementCaptures: [capture] }, assets, options()));
      expect(JSON.parse(v3Text)).toMatchObject({ packageVersion: PROJECT_PACKAGE_VERSION });
      expect(Object.keys(JSON.parse(v3Text))).toEqual(V3_KEYS);
      expect(JSON.parse(v4Text)).toMatchObject({ packageVersion: PROJECT_PACKAGE_CAPTURE_VERSION, measurementCaptures: [capture] });
      expect(Object.keys(JSON.parse(v4Text))).toEqual(CAPTURE_KEYS);
      for (const text of [v3Text, v4Text]) {
        expect(text).not.toContain("sizeMode");
        const styles = (JSON.parse(text) as { styles: Array<Record<string, unknown>> }).styles;
        expect(styles.map((style) => Object.keys(style))).toEqual([STYLE_KEYS]);
        expect(styles[0]!.schemaVersion).toBe(STYLE_RECORD_VERSION);
      }

      const style = customStyle(snapshot.styles[0]!);
      expect(style).toMatchObject({ id: capture.styleId, projectId: capture.projectId, recipeId: capture.recipeId });
      const customOnly = await createProjectPackage({ ...snapshot, styles: [style], measurementCaptures: [capture] }, assets, options());
      const customText = await manifestText(customOnly);
      const customManifest = JSON.parse(customText) as Record<string, unknown>;
      expect(Object.keys(customManifest)).toEqual(CAPTURE_KEYS);
      expect(customManifest).toMatchObject({ packageVersion: PROJECT_PACKAGE_CUSTOM_STYLE_VERSION, measurementCaptures: [capture] });
      expect(Object.keys(firstStyle(customManifest))).toEqual([...STYLE_KEYS, "sizeMode"]);
      expect(firstStyle(customManifest)).toMatchObject({ schemaVersion: CUSTOM_STYLE_RECORD_VERSION, sizeMode: CUSTOM_ONE_SIZE_MODE });
      // Only the version, capture list and size marker distinguish it from the legacy v3 body.
      expect(sharedBody(customText)).toEqual(sharedBody(v3Text));
      const archive = await readProjectPackage(customOnly, { crypto });
      expect(archive.manifest.packageVersion).toBe(PROJECT_PACKAGE_CUSTOM_STYLE_VERSION);
      expect(archive.manifest.measurementCaptures).toEqual([capture]);
      const baselineRevision = archive.manifest.styleRevisions[0]!;
      expect(archive.manifest.styles).toEqual([{
        ...style,
        revisionHeadId: baselineRevision.revisionId,
        techPack: bindTechPackToRevision(style.techPack, baselineRevision.revisionId, 1, style.updatedAt),
      }]);

      const withCapture = await readProjectPackage(await createProjectPackage({
        ...snapshot, styles: [style], measurementCaptures: [capture],
      }, assets, options()), { crypto });
      expect(withCapture.manifest.packageVersion).toBe(PROJECT_PACKAGE_CUSTOM_STYLE_VERSION);
      expect(withCapture.manifest.measurementCaptures).toEqual([capture]);
      expect(withCapture.manifest.styles).toEqual(archive.manifest.styles);
      expect(withCapture.manifest.styles[0]).toMatchObject({ id: STYLE_ID, projectId: PROJECT_ID, sizeMode: CUSTOM_ONE_SIZE_MODE });

      // A mixed project stays package v5 while regular and custom style children keep their own schemas.
      const legacy = bundle("Tee project", PROJECT_ID, SECOND_STYLE_ID).style;
      const mixed = await readProjectPackage(await createProjectPackage({
        project: { ...snapshot.project, styleIds: [STYLE_ID, SECOND_STYLE_ID] },
        styles: [style, legacy],
        recoveries: [],
        measurementCaptures: [capture],
      }, assets, options()), { crypto });
      expect(mixed.manifest.packageVersion).toBe(PROJECT_PACKAGE_CUSTOM_STYLE_VERSION);
      expect(mixed.manifest.measurementCaptures).toEqual([capture]);
      expect(mixed.manifest.styles.map((record) => record.schemaVersion)).toEqual([CUSTOM_STYLE_RECORD_VERSION, STYLE_RECORD_VERSION]);
      expect(mixed.manifest.styles[1]).not.toHaveProperty("sizeMode");
    });

    it("reads package v7 when a Brand Profile and a custom style are both present", async () => {
      const { snapshot, assets } = sourceSnapshot();
      const profile = { schemaVersion: 1 as const, colors: [], artworkAssetIds: [], rules: [] };
      const project = {
        ...snapshot.project,
        schemaVersion: BRAND_PROFILE_PROJECT_RECORD_VERSION as 3,
        brandProfile: profile,
      };
      const style = customStyle(snapshot.styles[0]!);
      const packed = await createProjectPackage({
        ...snapshot,
        project,
        styles: [style],
        measurementCaptures: [packageCapture()],
      }, assets, { crypto, revisionIdFactory: deterministicUuidFactory() });
      const archive = await readProjectPackage(packed, { crypto });
      expect(archive.manifest.packageVersion).toBe(PROJECT_PACKAGE_BRAND_PROFILE_VERSION);
      expect(Object.keys(JSON.parse(await manifestText(packed)))).toEqual([
        ...V3_KEYS.slice(0, -1), "measurementCaptures", "gradePlans", "packageSha256",
      ]);
      expect(archive.manifest.styles[0]).toMatchObject({
        schemaVersion: CUSTOM_STYLE_RECORD_VERSION, sizeMode: CUSTOM_ONE_SIZE_MODE,
      });
    });

    it("round-trips package v8 source pins, optional profile, and every copied collection identity", async () => {
      const { snapshot, assets } = sourceSnapshot();
      const sourceRevisionId = "55000000-0000-4a00-8b00-00000000000f";
      const headRevisionId = "55000000-0000-4b00-8c00-00000000000e";
      const sourceMaterialId = "55000000-0000-4000-8000-000000000002";
      const sourceColorwayId = "55000000-0000-4000-8000-000000000003";
      const unresolvedField = <T extends TechPackFieldValue>(fieldId: string, semanticKind: TechPackSemanticKind): TechPackField<T> => ({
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
        unresolvedReason: "No source value is present in this fixture.",
        nextAction: "Enter a sourced value.",
        evidenceRefs: [],
        confidence: "NOT_ASSESSED",
      });
      const sourceStyle = snapshot.styles[0]!;
      const materialField = (name: string) => unresolvedField<string | null>(`collection-source-material.${name}`, "MATERIAL_PROPERTY");
      const sourceTechPack: StyleRecord["techPack"] = {
        ...sourceStyle.techPack,
        materials: [{
          id: sourceMaterialId,
          category: "fabric",
          name: materialField("name"),
          supplier: materialField("supplier"),
          articleId: materialField("articleId"),
          lotId: materialField("lotId"),
          composition: materialField("composition"),
          construction: materialField("construction"),
          weight: unresolvedField<number | null>("collection-source-material.weight", "MATERIAL_PROPERTY"),
          usableWidth: unresolvedField<number | null>("collection-source-material.usableWidth", "MATERIAL_PROPERTY"),
          finish: materialField("finish"),
          color: materialField("color"),
          directionalBehavior: materialField("directionalBehavior"),
          unitCost: unresolvedField<number | null>("collection-source-material.unitCost", "MATERIAL_PROPERTY"),
          currency: materialField("currency"),
          costBasis: materialField("costBasis"),
        }],
        colorways: [{
          id: sourceColorwayId,
          name: unresolvedField<string | null>("collection-source-colorway.name", "STYLE_CONTROL"),
          assignments: [],
        }],
      };
      const style = customStyle({ ...sourceStyle, techPack: sourceTechPack });
      const observations = createFieldObservationRecord(style, TIME, "existing-local-style");
      const sourceArtwork = [{
        assetId: ASSET_ID,
        mimeType: "image/png" as const,
        byteLength: PNG.byteLength,
        sha256: await sha256Hex(PNG, crypto),
      }];
      const pinnedRevision = await createStyleRevision({
        styleId: style.id,
        revisionId: sourceRevisionId,
        parentRevisionId: null,
        revisionNumber: 1,
        createdAt: TIME,
        design: style.design,
        fieldObservations: observations,
        artwork: sourceArtwork,
        techPack: revisionPack(style, sourceRevisionId, 1),
      }, crypto);
      const currentRevision = await createStyleRevision({
        styleId: style.id,
        revisionId: headRevisionId,
        parentRevisionId: sourceRevisionId,
        revisionNumber: 2,
        createdAt: NEXT_TIME,
        design: style.design,
        fieldObservations: observations,
        artwork: sourceArtwork,
        techPack: revisionPack(style, headRevisionId, 2),
      }, crypto);
      const currentStyle = {
        ...style,
        revisionHeadId: headRevisionId,
        techPack: revisionPack(style, headRevisionId, 2),
      };
      const profileAssetId = "local-fedcba0987654321fedcba0987654321-png";
      assets.records.set(profileAssetId, {
        assetId: profileAssetId,
        name: "brand-reference.png",
        mimeType: "image/png",
        blob: new Blob([PNG], { type: "image/png" }),
      });
      const profile = { schemaVersion: 1 as const, colors: [], artworkAssetIds: [profileAssetId], rules: [] };
      const collectionId = "55000000-0000-4000-8000-000000000004";
      const skuOneId = "55000000-0000-4000-8000-000000000005";
      const skuTwoId = "55000000-0000-4000-8000-000000000006";
      const localColorwayOneId = "55000000-0000-4000-8000-000000000007";
      const localColorwayTwoId = "55000000-0000-4000-8000-000000000008";
      const variantOneId = "55000000-0000-4000-8000-000000000009";
      const variantTwoId = "55000000-0000-4000-8000-000000000010";
      const sizePlanOneId = "55000000-0000-4000-8000-000000000011";
      const sizePlanTwoId = "55000000-0000-4000-8000-000000000012";
      const groupId = "55000000-0000-4000-8000-000000000013";
      const collection = {
        schemaVersion: 1 as const,
        id: collectionId,
        projectId: snapshot.project.id,
        name: "Spring line",
        createdAt: TIME,
        updatedAt: TIME,
        revision: 1,
        skus: [
          {
            id: skuOneId, code: "TEE-A", name: "Core tee A", styleId: style.id.toUpperCase(), styleRevisionId: sourceRevisionId.toUpperCase(),
            sizePlan: { id: sizePlanOneId, name: "Core sizes", sizeIds: ["m"] },
            colorways: [{ id: localColorwayOneId, name: "Ink", sourceColorwayId }],
            variants: [{ id: variantOneId, skuCode: "TEE-A-M-INK", sizeId: "m", colorwayId: localColorwayOneId }],
          },
          {
            id: skuTwoId, code: "TEE-B", name: "Core tee B", styleId: style.id.toUpperCase(), styleRevisionId: headRevisionId.toUpperCase(),
            sizePlan: { id: sizePlanTwoId, name: "Core sizes", sizeIds: ["m"] },
            colorways: [{ id: localColorwayTwoId, name: "Ink", sourceColorwayId }],
            variants: [{ id: variantTwoId, skuCode: "TEE-B-M-INK", sizeId: "m", colorwayId: localColorwayTwoId }],
          },
        ],
        sharedMaterialGroups: [{
          id: groupId,
          name: "Shared shell material",
          members: [
            { skuId: skuOneId, materialId: sourceMaterialId },
            { skuId: skuTwoId, materialId: sourceMaterialId },
          ],
        }],
      };
      const project = {
        ...snapshot.project,
        schemaVersion: COLLECTION_PROJECT_RECORD_VERSION as 4,
        brandProfile: profile,
        collections: [collection],
      };
      const capture = packageCapture();
      await expect(createProjectPackage({
        ...snapshot,
        project: { ...project, collections: [{ ...collection, projectId: "66000000-0000-4000-8000-000000000001" }] },
        styles: [currentStyle],
        fieldObservations: [observations],
        styleRevisions: [pinnedRevision, currentRevision],
        measurementCaptures: [capture],
      }, assets, { crypto, revisionIdFactory: () => sourceRevisionId })).rejects.toMatchObject({
        code: "invalid-package", message: expect.stringContaining("collection must belong to this project"),
      });
      const missingProfileAssetId = "local-00000000000040008000000000000000-png";
      await expect(createProjectPackage({
        ...snapshot,
        project: {
          ...project,
          brandProfile: { ...profile, artworkAssetIds: [missingProfileAssetId] },
        },
        styles: [currentStyle],
        fieldObservations: [observations],
        styleRevisions: [pinnedRevision, currentRevision],
        measurementCaptures: [capture],
      }, assets, { crypto, revisionIdFactory: () => sourceRevisionId })).rejects.toMatchObject({
        code: "missing-asset", message: expect.stringContaining("brandProfile.artworkAssetIds[0]"),
      });
      const packed = await createProjectPackage({
        ...snapshot,
        project,
        styles: [currentStyle],
        fieldObservations: [observations],
        styleRevisions: [pinnedRevision, currentRevision],
        measurementCaptures: [capture],
      }, assets, { crypto, revisionIdFactory: () => sourceRevisionId });
      const archive = await readProjectPackage(packed, { crypto });
      const missingPinnedSource = await replacePackageManifest(packed, (manifest) => {
        const project = manifest.project as { collections: Array<{ skus: Array<Record<string, unknown>> }> };
        project.collections[0]!.skus[0]!.colorways = [{
          id: localColorwayOneId,
          name: "Ink",
          sourceColorwayId: sourceMaterialId,
        }];
      });
      await expect(readProjectPackage(missingPinnedSource, { crypto })).rejects.toMatchObject({
        code: "invalid-package",
        message: expect.stringContaining("not present in the pinned revision's frozen T01 colorways"),
      });
      const mismatchedPackageVersion = await replacePackageManifest(packed, (manifest) => {
        manifest.packageVersion = PROJECT_PACKAGE_BRAND_PROFILE_VERSION;
      });
      await expect(readProjectPackage(mismatchedPackageVersion, { crypto })).rejects.toMatchObject({
        code: "invalid-package",
        message: expect.stringContaining("Package v7 requires a Brand Profile project record"),
      });
      const schemaV2InPackageV8 = await replacePackageManifest(packed, (manifest) => {
        const project = manifest.project as Record<string, unknown>;
        delete project.brandProfile;
        delete project.collections;
        project.schemaVersion = 2;
      });
      await expect(readProjectPackage(schemaV2InPackageV8, { crypto })).rejects.toMatchObject({
        code: "invalid-package",
        message: expect.stringContaining("Package v8 requires a collection project record"),
      });
      expect(archive.manifest.packageVersion).toBe(PROJECT_PACKAGE_COLLECTION_VERSION);
      expect(Object.keys(JSON.parse(await manifestText(packed)))).toEqual([
        ...V3_KEYS.slice(0, -1), "measurementCaptures", "gradePlans", "packageSha256",
      ]);
      expect(archive.manifest.project).toMatchObject({ schemaVersion: 4, brandProfile: profile, collections: [collection] });
      expect(archive.manifest.styles[0]).toMatchObject({ schemaVersion: CUSTOM_STYLE_RECORD_VERSION, sizeMode: CUSTOM_ONE_SIZE_MODE });

      const withoutProfile = await createProjectPackage({
        ...snapshot,
        project: { ...project, brandProfile: null },
        styles: [currentStyle],
        fieldObservations: [observations],
        styleRevisions: [pinnedRevision, currentRevision],
        measurementCaptures: [capture],
      }, assets, { crypto, revisionIdFactory: () => sourceRevisionId });
      expect((await readProjectPackage(withoutProfile, { crypto })).manifest.project)
        .toMatchObject({ schemaVersion: 4, brandProfile: null, collections: [collection] });
      const withoutProfileArchive = await readProjectPackage(withoutProfile, { crypto });
      const noProfileCopyTarget = await repository();
      const noProfileCopyAssets = memoryAssets();
      const noProfileCopy = await importProjectPackage(noProfileCopyTarget, noProfileCopyAssets, withoutProfileArchive, true, {
        crypto, now: () => "2026-09-24T16:00:02.000Z", idFactory: deterministicUuidFactory(), inspectAsset: inspector,
      });
      if (noProfileCopy.status !== "imported") throw new Error("Profileless collection package copy did not import.");
      expect(await noProfileCopyTarget.readProjectBundle(noProfileCopy.projectId)).toMatchObject({
        project: {
          schemaVersion: 4,
          brandProfile: null,
          collections: [expect.objectContaining({ name: collection.name })],
        },
      });

      const directTarget = await repository();
      const directAssets = memoryAssets();
      await expect(importProjectPackage(directTarget, directAssets, archive, false, {
        crypto, now: () => TIME, inspectAsset: inspector,
      })).resolves.toMatchObject({ status: "imported", projectId: PROJECT_ID, importedAsCopy: false });
      const direct = await directTarget.readProjectBundle(PROJECT_ID);
      expect(direct?.project).toMatchObject({ schemaVersion: 4, brandProfile: profile, collections: [collection] });
      const directLoaded = await directTarget.loadProject(PROJECT_ID);
      expect(directLoaded?.collectionSourceStatuses).toMatchObject([
        { styleRevisionId: sourceRevisionId, pinnedRevisionNumber: 1, headRevisionNumber: 2, isStale: true, isArchived: false },
        { styleRevisionId: headRevisionId, pinnedRevisionNumber: 2, headRevisionNumber: 2, isStale: false, isArchived: false },
      ]);
      expect(directAssets.records.has(profileAssetId)).toBe(true);
      const reArchive = await readProjectPackage(await createProjectPackage(direct!, directAssets, { crypto }), { crypto });
      expect(reArchive.manifest.packageVersion).toBe(PROJECT_PACKAGE_COLLECTION_VERSION);
      expect(reArchive.manifest.project).toMatchObject({ brandProfile: profile, collections: [collection] });

      const copyTarget = await repository();
      const copyAssets = memoryAssets();
      const copied = await importProjectPackage(copyTarget, copyAssets, archive, true, {
        crypto, now: () => "2026-09-24T16:00:01.000Z", idFactory: deterministicUuidFactory(), inspectAsset: inspector,
      });
      if (copied.status !== "imported") throw new Error("Collection package copy did not import.");
      const copy = await copyTarget.readProjectBundle(copied.projectId);
      if (!copy || copy.project.schemaVersion !== COLLECTION_PROJECT_RECORD_VERSION) throw new Error("Copied collection project is missing.");
      const copiedCollection = copy.project.collections[0]!;
      const copiedSkus = copiedCollection.skus;
      if (!copy.project.brandProfile) throw new Error("Copied collection project lost its Brand Profile.");
      expect(copy.project.brandProfile.colors).toEqual(profile.colors);
      expect(copy.project.brandProfile.artworkAssetIds).toHaveLength(1);
      expect(copy.project.brandProfile.artworkAssetIds).not.toContain(profileAssetId);
      expect(copyAssets.records.has(copy.project.brandProfile.artworkAssetIds[0]!)).toBe(true);
      expect(copiedCollection.id).not.toBe(collection.id);
      expect(copiedCollection.projectId).toBe(copy.project.id);
      expect(copiedSkus.map((sku) => sku.id)).not.toEqual(collection.skus.map((sku) => sku.id));
      expect(copiedSkus.map((sku) => sku.styleId)).toEqual([copy.project.styleIds[0], copy.project.styleIds[0]]);
      expect(copiedSkus.map((sku) => sku.styleRevisionId)).not.toContain(sourceRevisionId);
      expect(copiedSkus[0]?.sizePlan.id).not.toBe(sizePlanOneId);
      expect(copiedSkus[0]?.colorways[0]?.id).not.toBe(localColorwayOneId);
      expect(copiedSkus[0]?.colorways[0]?.sourceColorwayId).toBe(sourceColorwayId);
      expect(copiedSkus[0]?.variants[0]?.id).not.toBe(variantOneId);
      expect(copiedSkus[0]?.variants[0]?.colorwayId).toBe(copiedSkus[0]?.colorways[0]?.id);
      expect(copiedCollection.sharedMaterialGroups[0]?.id).not.toBe(groupId);
      expect(copiedCollection.sharedMaterialGroups[0]?.members[0]?.skuId).toBe(copiedSkus[0]?.id);
      expect(copiedCollection.sharedMaterialGroups[0]?.members[0]?.materialId).toBe(sourceMaterialId);
      const copiedLoaded = await copyTarget.loadProject(copied.projectId);
      expect(copiedLoaded?.collectionSourceStatuses).toMatchObject([
        { pinnedRevisionNumber: 1, headRevisionNumber: 2, isStale: true, isArchived: false },
        { pinnedRevisionNumber: 2, headRevisionNumber: 2, isStale: false, isArchived: false },
      ]);
      const copiedArchive = await readProjectPackage(await createProjectPackage(copy, copyAssets, { crypto }), { crypto });
      expect(copiedArchive.manifest.packageVersion).toBe(PROJECT_PACKAGE_COLLECTION_VERSION);
      expect(copiedArchive.manifest.project).toMatchObject({
        schemaVersion: 4,
        brandProfile: { colors: profile.colors, artworkAssetIds: copy.project.brandProfile.artworkAssetIds },
      });
    });

    it("round-trips package v9 raw scenarios and remaps known references on copy while retaining unresolved inputs", async () => {
      const { snapshot, assets } = sourceSnapshot();
      const collectionId = "56000000-0000-4000-8000-000000000001";
      const scenarioId = "56000000-0000-4000-8000-000000000002";
      const rowId = "56000000-0000-4000-8000-000000000003";
      const unresolvedRowId = "56000000-0000-4000-8000-000000000004";
      const skuId = "56000000-0000-4000-8000-000000000005";
      const sizePlanId = "56000000-0000-4000-8000-000000000006";
      const localColorwayId = "56000000-0000-4000-8000-000000000007";
      const sourceColorwayId = "56000000-0000-4000-8000-000000000008";
      const variantId = "56000000-0000-4000-8000-000000000009";
      const sourceRevisionId = "77777777-7777-4777-8777-000000000001";
      const unresolved = "variant-removed-from-the-source-collection";
      const sourceStyle = snapshot.styles[0]!;
      const style = {
        ...sourceStyle,
        techPack: {
          ...sourceStyle.techPack,
          colorways: [{
            id: sourceColorwayId,
            name: { ...sourceStyle.techPack.cover.styleName, fieldId: "scenario-source-colorway.name" },
            assignments: [],
          }],
        },
      };
      const collection = {
        schemaVersion: 1 as const,
        id: collectionId,
        projectId: snapshot.project.id,
        name: "Scenario source collection",
        createdAt: TIME,
        updatedAt: TIME,
        revision: 1,
        skus: [{
          id: skuId,
          code: "TEE-CORE",
          name: "Core tee",
          styleId: style.id,
          styleRevisionId: sourceRevisionId,
          sizePlan: { id: sizePlanId, name: "Core sizes", sizeIds: ["M"] },
          colorways: [{ id: localColorwayId, name: "Ink", sourceColorwayId }],
          variants: [{ id: variantId, skuCode: "TEE-M-INK", sizeId: "M", colorwayId: localColorwayId }],
        }],
        sharedMaterialGroups: [],
      };
      const provenance = { kind: "unknown-source", sourceLabel: "", asOf: "bad-date", validThrough: "" };
      const scenario = {
        schemaVersion: 1 as const,
        id: scenarioId,
        projectId: snapshot.project.id,
        collectionId,
        name: "Raw draft",
        revision: 3,
        createdAt: TIME,
        updatedAt: TIME,
        evaluationDate: "not-a-date",
        currencyCode: "",
        units: [
          { id: rowId, variantId, units: "keep raw text", provenance },
          { id: unresolvedRowId, variantId: unresolved, units: "unresolved row", provenance },
        ],
        prices: [{ id: "56000000-0000-4000-8000-000000000010", variantId, amount: "not-money", currencyCode: "", provenance }],
        costs: [{ id: "56000000-0000-4000-8000-000000000011", variantId, amount: "unknown-cost", currencyCode: "", provenance }],
        moqs: [{
          id: "56000000-0000-4000-8000-000000000012",
          scope: { kind: "variant", styleId: style.id, skuId, colorwayId: localColorwayId, variantId },
          unit: "piece", minimumUnits: "5", provenance,
        }, {
          id: "56000000-0000-4000-8000-000000000013",
          scope: { kind: "unknown-scope", styleId: "removed-style", skuId: "removed-sku", colorwayId: "removed-colorway", variantId: unresolved },
          unit: "unknown-unit", minimumUnits: "not-an-integer", provenance,
        }],
        capacityDelivery: [{
          id: "56000000-0000-4000-8000-000000000014",
          scope: { kind: "variant", styleId: style.id, skuId, colorwayId: localColorwayId, variantId },
          unitsPerPeriod: "not-a-number", periodUnit: "raw-unit", minimumPeriods: "", maximumPeriods: "", provenance,
        }],
      };
      const project = {
        ...snapshot.project,
        schemaVersion: SCENARIO_PROJECT_RECORD_VERSION as 5,
        brandProfile: null,
        collections: [collection],
        scenarios: [scenario],
      };
      const missingProfileAssetId = "56000000-0000-4000-8000-000000000099";
      await expect(createProjectPackage({
        ...snapshot,
        project: {
          ...project,
          brandProfile: { schemaVersion: 1 as const, colors: [], artworkAssetIds: [missingProfileAssetId], rules: [] },
        },
        styles: [style],
      }, assets, { crypto, revisionIdFactory: deterministicUuidFactory() })).rejects.toMatchObject({
        code: "missing-asset",
        message: expect.stringContaining("brandProfile.artworkAssetIds[0]"),
      });
      const packed = await createProjectPackage({ ...snapshot, project, styles: [style] }, assets, {
        crypto, revisionIdFactory: deterministicUuidFactory(),
      });
      const archive = await readProjectPackage(packed, { crypto });
      expect(archive.manifest.packageVersion).toBe(PROJECT_PACKAGE_SCENARIO_VERSION);
      expect(archive.manifest.project).toMatchObject({ schemaVersion: 5, collections: [collection], scenarios: [scenario] });
      expect(Object.keys(JSON.parse(await manifestText(packed)))).not.toContain("scenarios");
      const v9WithoutScenarioProject = await replacePackageManifest(packed, (manifest) => {
        const project = manifest.project as Record<string, unknown>;
        delete project.scenarios;
        project.schemaVersion = COLLECTION_PROJECT_RECORD_VERSION;
      });
      await expect(readProjectPackage(v9WithoutScenarioProject, { crypto })).rejects.toMatchObject({
        code: "invalid-package",
        message: expect.stringContaining("Package v9 requires a schema-v5 scenario project record"),
      });

      const directTarget = await repository();
      const directAssets = memoryAssets();
      const direct = await importProjectPackage(directTarget, directAssets, archive, false, {
        crypto, now: () => TIME, inspectAsset: inspector,
      });
      expect(direct).toMatchObject({ status: "imported", projectId: snapshot.project.id, importedAsCopy: false });
      const directBundle = await directTarget.readProjectBundle(snapshot.project.id);
      if (!directBundle || directBundle.project.schemaVersion !== SCENARIO_PROJECT_RECORD_VERSION) throw new Error("Direct scenario package import was not retained.");
      expect(directBundle.project.scenarios).toEqual([scenario]);

      const copyTarget = await repository();
      const copyAssets = memoryAssets();
      const copied = await importProjectPackage(copyTarget, copyAssets, archive, true, {
        crypto, now: () => "2026-09-24T16:00:01.000Z", idFactory: deterministicUuidFactory(), inspectAsset: inspector,
      });
      if (copied.status !== "imported") throw new Error("Scenario package copy import did not complete.");
      const copy = await copyTarget.readProjectBundle(copied.projectId);
      if (!copy || copy.project.schemaVersion !== SCENARIO_PROJECT_RECORD_VERSION) throw new Error("Copied scenario project is missing.");
      const copiedScenario = copy.project.scenarios[0]!;
      expect(copy.project.collections[0]?.id).not.toBe(collectionId);
      expect(copiedScenario.id).not.toBe(scenarioId);
      expect(copiedScenario.projectId).toBe(copy.project.id);
      expect(copiedScenario.collectionId).toBe(copy.project.collections[0]?.id);
      expect(copiedScenario.units[0]?.id).not.toBe(rowId);
      const copiedSku = copy.project.collections[0]?.skus[0]!;
      const copiedVariant = copiedSku.variants[0]!;
      const copiedColorway = copiedSku.colorways[0]!;
      expect(copiedScenario.units[0]?.variantId).toBe(copiedVariant.id);
      expect(copiedScenario.units[1]?.variantId).toBe(unresolved);
      expect(copiedScenario.units[0]?.units).toBe("keep raw text");
      expect(copiedScenario.prices[0]?.variantId).toBe(copiedVariant.id);
      expect(copiedScenario.costs[0]?.variantId).toBe(copiedVariant.id);
      expect(copiedScenario.moqs[0]?.scope).toEqual({
        kind: "variant",
        styleId: copy.project.activeStyleId,
        skuId: copiedSku.id,
        colorwayId: copiedColorway.id,
        variantId: copiedVariant.id,
      });
      expect(copiedScenario.moqs[1]?.scope).toEqual(scenario.moqs[1]?.scope);
      expect(copiedScenario.moqs[0]?.provenance).toEqual(provenance);
      expect(copiedScenario.capacityDelivery[0]?.scope).toEqual(copiedScenario.moqs[0]?.scope);
      expect(copiedScenario.capacityDelivery[0]?.unitsPerPeriod).toBe("not-a-number");
    });

    it("round-trips a custom style through import, re-export, and copy import without losing its size mode", async () => {
      const { snapshot, assets } = sourceSnapshot();
      const style = customStyle(snapshot.styles[0]!);
      const capture = packageCapture();
      const archive = await readProjectPackage(await createProjectPackage({
        ...snapshot, styles: [style], measurementCaptures: [capture],
      }, assets, { crypto, revisionIdFactory: deterministicUuidFactory() }), { crypto });

      const target = await repository();
      const targetAssets = memoryAssets();
      expect(await importProjectPackage(target, targetAssets, archive, false, { crypto, now: () => TIME, inspectAsset: inspector }))
        .toMatchObject({ status: "imported", projectId: PROJECT_ID, importedAsCopy: false });
      const restored = await target.readProjectBundle(PROJECT_ID);
      expect(restored!.styles).toEqual(archive.manifest.styles);
      expect(restored!.styles[0]).toMatchObject({
        id: STYLE_ID, projectId: PROJECT_ID, schemaVersion: CUSTOM_STYLE_RECORD_VERSION, sizeMode: CUSTOM_ONE_SIZE_MODE,
      });
      expect(restored!.measurementCaptures).toEqual([capture]);
      const reArchive = await readProjectPackage(await createProjectPackage(restored!, targetAssets, { crypto }), { crypto });
      expect(reArchive.manifest.packageVersion).toBe(PROJECT_PACKAGE_CUSTOM_STYLE_VERSION);
      expect(reArchive.manifest.styles).toEqual(restored!.styles);
      expect(reArchive.manifest.measurementCaptures).toEqual([capture]);

      const copyTarget = await repository();
      const copyAssets = memoryAssets();
      const copied = await importProjectPackage(copyTarget, copyAssets, archive, true, {
        crypto, now: () => NEXT_TIME, idFactory: deterministicUuidFactory(), inspectAsset: inspector,
      });
      if (copied.status !== "imported") throw new Error("Custom-style package copy did not import.");
      const copy = await copyTarget.readProjectBundle(copied.projectId);
      const copiedStyle = copy!.styles[0]!;
      expect(copied.projectId).not.toBe(PROJECT_ID);
      expect(copiedStyle.id).not.toBe(STYLE_ID);
      expect(copiedStyle).toMatchObject({
        projectId: copied.projectId, recipeId: "tee", schemaVersion: CUSTOM_STYLE_RECORD_VERSION, sizeMode: CUSTOM_ONE_SIZE_MODE,
      });
      expect(copy!.measurementCaptures).toMatchObject([{ styleId: copiedStyle.id, projectId: copied.projectId, recipeId: "tee" }]);
      const copyArchive = await readProjectPackage(await createProjectPackage(copy!, copyAssets, { crypto }), { crypto });
      expect(copyArchive.manifest.packageVersion).toBe(PROJECT_PACKAGE_CUSTOM_STYLE_VERSION);
      expect(copyArchive.manifest.styles[0]).toMatchObject({ id: copiedStyle.id, sizeMode: CUSTOM_ONE_SIZE_MODE });
    });

    it("rejects malformed size markers and package versions that do not match custom styles", async () => {
      const { snapshot, assets } = sourceSnapshot();
      const legacy = snapshot.styles[0]!;
      const style = customStyle(legacy);
      const { sizeMode: _sizeMode, ...unmarked } = style;
      const writerCases: ReadonlyArray<{ label: string; style: unknown }> = [
        { label: "legacy style with a size marker", style: { ...legacy, sizeMode: CUSTOM_ONE_SIZE_MODE } },
        { label: "custom style with another size mode", style: { ...style, sizeMode: "graded" } },
        { label: "custom style without a size mode", style: unmarked },
      ];
      for (const candidate of writerCases) {
        await expect(createProjectPackage({ ...snapshot, styles: [candidate.style as StyleRecord] }, assets, { crypto }), candidate.label)
          .rejects.toMatchObject({ code: "invalid-package" });
      }
      await expect(createProjectPackage({ ...snapshot, styles: [style] }, assets, { crypto }))
        .rejects.toMatchObject({
          code: "invalid-package",
          message: expect.stringContaining("requires its matching measurement capture session"),
        });

      const customPackage = await createProjectPackage({ ...snapshot, styles: [style], measurementCaptures: [packageCapture()] }, assets, { crypto });
      const capturePackage = await createProjectPackage({ ...snapshot, measurementCaptures: [packageCapture()] }, assets, { crypto });
      const plainPackage = await createProjectPackage(snapshot, assets, { crypto });
      const requiresV5 = "Custom one-size styles require project package version 5 or later.";
      const requiresCustom = "Project package version 5 must contain a custom one-size style.";
      const markCustom = (manifest: Record<string, unknown>) => {
        Object.assign(firstStyle(manifest), { schemaVersion: CUSTOM_STYLE_RECORD_VERSION, sizeMode: CUSTOM_ONE_SIZE_MODE });
      };
      const readerCases: ReadonlyArray<{
        label: string;
        source: Blob;
        mutate: (manifest: Record<string, unknown>) => void;
        message?: string;
      }> = [
        { label: "custom style in a v4 package", source: customPackage, mutate: (manifest) => { manifest.packageVersion = 4; }, message: requiresV5 },
        {
          label: "custom style in a v3 package",
          source: customPackage,
          mutate: (manifest) => { manifest.packageVersion = 3; delete manifest.measurementCaptures; },
          message: requiresV5,
        },
        {
          label: "custom style in a v2 package",
          source: customPackage,
          mutate: (manifest) => {
            manifest.packageVersion = 2;
            delete manifest.measurementCaptures;
            delete manifest.styleRevisions;
            delete manifest.exportManifests;
          },
          message: requiresV5,
        },
        { label: "custom style added to a capture-only v4 package", source: capturePackage, mutate: markCustom, message: requiresV5 },
        { label: "custom style added to a v3 package", source: plainPackage, mutate: markCustom, message: requiresV5 },
        { label: "v5 package without its capture list", source: customPackage, mutate: (manifest) => { delete manifest.measurementCaptures; } },
        { label: "v5 package without the custom style's matching capture", source: customPackage, mutate: (manifest) => { manifest.measurementCaptures = []; } },
        { label: "v5 capture list is not an array", source: customPackage, mutate: (manifest) => { manifest.measurementCaptures = "x"; } },
        { label: "v5 package with a malformed capture", source: customPackage, mutate: (manifest) => { manifest.measurementCaptures = [{}]; } },
        {
          label: "v5 capture for a style outside the project",
          source: customPackage,
          mutate: (manifest) => { manifest.measurementCaptures = [packageCapture(SECOND_STYLE_ID)]; },
        },
        { label: "unsupported size mode", source: customPackage, mutate: (manifest) => { firstStyle(manifest).sizeMode = "graded"; } },
        { label: "missing size mode", source: customPackage, mutate: (manifest) => { delete firstStyle(manifest).sizeMode; } },
        {
          label: "size marker on a legacy style schema",
          source: customPackage,
          mutate: (manifest) => { firstStyle(manifest).schemaVersion = STYLE_RECORD_VERSION; },
        },
        {
          label: "v5 package whose styles are all legacy",
          source: customPackage,
          mutate: (manifest) => {
            firstStyle(manifest).schemaVersion = STYLE_RECORD_VERSION;
            delete firstStyle(manifest).sizeMode;
          },
          message: requiresCustom,
        },
        {
          label: "capture-only v4 package relabeled as v5",
          source: capturePackage,
          mutate: (manifest) => { manifest.packageVersion = 5; },
          message: requiresCustom,
        },
      ];
      for (const candidate of readerCases) {
        const malformed = await replacePackageManifest(candidate.source, candidate.mutate);
        await expect(readProjectPackage(malformed, { crypto }), candidate.label).rejects.toMatchObject({
          code: "invalid-package",
          ...(candidate.message ? { message: candidate.message } : {}),
        });
      }
    });
  });
});

describe("G03 grade plans in project backups (package v6)", () => {
  const FINGERPRINT = "c".repeat(64);
  const V6_NEXT_TIME = "2026-09-24T16:00:05.000Z";
  const V6_APPROVE_TIME = "2026-09-24T16:00:06.000Z";
  const V6_SESSION_ID = "5e9f4c2a-8d1b-4c5e-9a7f-2b6d8e1c4a91";
  const V3_KEYS = [
    "format", "packageVersion", "project", "styles", "recoveries", "fieldObservations",
    "styleRevisions", "exportManifests", "assets", "packageSha256",
  ];
  const V6_KEYS = [...V3_KEYS.slice(0, -1), "measurementCaptures", "gradePlans", "packageSha256"];

  function v6Capture(styleId = STYLE_ID, projectId = PROJECT_ID): MeasurementCaptureRecord {
    const session = addCaptureReadingForField(createMeasurementCaptureSession(V6_SESSION_ID, "tee", TIME, styleId), "body.chest-girth", {
      id: "d34a5104-ae25-4b54-9a2b-fcc35237ff71",
      rawValue: "40.125",
      enteredUnit: "in",
      provenance: "USER_CAPTURED",
      evidenceStatus: "UNCONFIRMED",
      sourceLabel: "User-entered value; capture method and technique not qualified.",
      captureMethod: "Tape over a T-shirt",
      capturedAt: "2026-09-24T00:00:00.000Z",
      measurer: "HELPER",
    }, "2026-09-24T16:00:01.000Z");
    return {
      schemaVersion: MEASUREMENT_CAPTURE_RECORD_VERSION,
      styleId,
      projectId,
      recipeId: "tee",
      revision: 1,
      updatedAt: TIME,
      session,
      drafts: [{
        fieldId: "body.chest-girth", rawValue: "40 1/8", enteredUnit: "in", sourceNote: "Second try", captureMethod: "",
        captureDate: "2026-09-24", measurer: "SELF",
      }],
    };
  }

  function v6CustomStyle(style: StyleRecord): CustomOneSizeStyleRecord {
    return { ...style, schemaVersion: CUSTOM_STYLE_RECORD_VERSION, sizeMode: CUSTOM_ONE_SIZE_MODE };
  }

  function v6Binding(headId: string, captureRevision = 1): GradePlanBaseBinding {
    return {
      projectId: PROJECT_ID,
      styleId: STYLE_ID,
      recipeId: "tee",
      revisionHeadId: headId,
      captureRevision,
      fingerprint: FINGERPRINT,
    };
  }

  function v6Draft(headId: string): GradePlanRecord {
    const draft = createGradePlanDraft(v6Binding(headId), [], TIME);
    if (!draft.ok) throw new Error(draft.errors.join("; "));
    return draft.value;
  }

  function v6Reviewed(headId: string): GradePlanRecord {
    const draft = v6Draft(headId);
    const configured = configureGradePlan(draft, {
      basis: { kind: "population-source", population: "Test wearers", sourceName: "Test chart", sourceVersion: "v1", sourceScope: "Digital range" },
      declaredRange: "S to M digital range",
      baseSizeLabel: "M",
      sizes: [{ label: "S", position: -1 }, { label: "M", position: 0 }],
      exceptions: [],
    }, TIME);
    if (!configured.ok) throw new Error(configured.errors.join("; "));
    const reviewed = reviewGradePlan(configured.value, [], v6Binding(headId), V6_NEXT_TIME);
    if (!reviewed.ok) throw new Error(reviewed.errors.join("; "));
    return reviewed.value;
  }

  function v6Approved(headId: string): GradePlanRecord {
    const reviewed = v6Reviewed(headId);
    const approved = approveGradePlan(reviewed, [], v6Binding(headId), V6_APPROVE_TIME);
    if (!approved.ok) throw new Error(approved.errors.join("; "));
    return approved.value;
  }

  async function v6DraftPackage(): Promise<{ blob: Blob; archive: Awaited<ReturnType<typeof readProjectPackage>>; capture: MeasurementCaptureRecord; plan: GradePlanRecord }> {
    const source = bundle();
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
    });
    const custom = v6CustomStyle(source.style);
    const capture = v6Capture();
    const seed = await createProjectPackage({ project: source.project, styles: [custom], recoveries: [], measurementCaptures: [capture] }, assets, {
      crypto, revisionIdFactory: deterministicUuidFactory(),
    });
    const seedArchive = await readProjectPackage(seed, { crypto });
    const head = seedArchive.manifest.styles[0]!.revisionHeadId!;
    const plan = v6Draft(head);
    const snapshot: ProjectBundleSnapshot = {
      project: seedArchive.manifest.project,
      styles: [...seedArchive.manifest.styles],
      recoveries: [],
      fieldObservations: [...seedArchive.manifest.fieldObservations],
      styleRevisions: [...seedArchive.manifest.styleRevisions],
      exportManifests: [],
      measurementCaptures: [capture],
      gradePlans: [plan],
    };
    const blob = await createProjectPackage(snapshot, assets, { crypto });
    const archive = await readProjectPackage(blob, { crypto });
    return { blob, archive, capture, plan };
  }

  async function manifestJson(blob: Blob): Promise<Record<string, unknown>> {
    const archive = await readProjectPackage(blob, { crypto });
    const entry = archive.entries.get("manifest.json")!;
    return JSON.parse(new TextDecoder().decode(await blob.slice(entry.dataOffset, entry.dataOffset + entry.uncompressedSize).arrayBuffer()));
  }

  it("writes grade plans only as package v6 and keeps v3/v4/v5 bodies unchanged", async () => {
    const source = bundle();
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
    });
    const options = { crypto, revisionIdFactory: deterministicUuidFactory() };
    const v3Text = JSON.stringify(await manifestJson(await createProjectPackage({ project: source.project, styles: [source.style], recoveries: [] }, assets, options)));
    expect(Object.keys(JSON.parse(v3Text))).toEqual(V3_KEYS);
    expect(JSON.parse(v3Text)).toMatchObject({ packageVersion: PROJECT_PACKAGE_VERSION });
    const capture = v6Capture();
    const v4Blob = await createProjectPackage({ project: source.project, styles: [source.style], recoveries: [], measurementCaptures: [capture] }, assets, options);
    const v4Text = JSON.stringify(await manifestJson(v4Blob));
    expect(Object.keys(JSON.parse(v4Text))).toEqual([...V3_KEYS.slice(0, -1), "measurementCaptures", "packageSha256"]);
    expect(JSON.parse(v4Text)).toMatchObject({ packageVersion: PROJECT_PACKAGE_CAPTURE_VERSION });
    const custom = v6CustomStyle(source.style);
    const v5Blob = await createProjectPackage({ project: source.project, styles: [custom], recoveries: [], measurementCaptures: [capture] }, assets, options);
    const v5Text = JSON.stringify(await manifestJson(v5Blob));
    expect(Object.keys(JSON.parse(v5Text))).toEqual([...V3_KEYS.slice(0, -1), "measurementCaptures", "packageSha256"]);
    expect(JSON.parse(v5Text)).toMatchObject({ packageVersion: PROJECT_PACKAGE_CUSTOM_STYLE_VERSION });
    expect(v5Text).not.toContain("gradePlans");

    const { blob, archive, plan } = await v6DraftPackage();
    const v6Json = await manifestJson(blob);
    expect(Object.keys(v6Json)).toEqual(V6_KEYS);
    expect(v6Json).toMatchObject({ packageVersion: PROJECT_PACKAGE_GRADE_PLAN_VERSION });
    expect(archive.manifest.packageVersion).toBe(PROJECT_PACKAGE_GRADE_PLAN_VERSION);
    expect(archive.manifest.gradePlans).toEqual([plan]);
    expect(archive.manifest.measurementCaptures).toHaveLength(1);
    // Custom-style packages without plans remain v5 with identical keys.
    expect(v5Text).not.toContain("gradePlans");
  });

  it("round-trips a draft grade plan through export, import, and re-export without enabling outputs", async () => {
    const { archive, capture, plan } = await v6DraftPackage();
    expect(archive.manifest.exportManifests).toEqual([]);
    expect(archive.frozenManifests).toEqual([]);
    const target = await repository();
    const targetAssets = memoryAssets();
    const imported = await importProjectPackage(target, targetAssets, archive, false, { crypto, now: () => TIME, inspectAsset: inspector });
    expect(imported).toMatchObject({ status: "imported", projectId: PROJECT_ID, importedAsCopy: false });
    expect(await target.readGradePlan(STYLE_ID, "tee")).toEqual(plan);
    expect(await target.readMeasurementCapture(STYLE_ID, "tee")).toEqual(capture);
    const restored = await target.readProjectBundle(PROJECT_ID);
    expect(restored?.gradePlans).toEqual([plan]);
    const reExported = await createProjectPackage(restored!, targetAssets, { crypto });
    const reloaded = await readProjectPackage(reExported, { crypto });
    expect(reloaded.manifest.packageVersion).toBe(PROJECT_PACKAGE_GRADE_PLAN_VERSION);
    expect(reloaded.manifest.gradePlans).toEqual([plan]);
    expect(reloaded.manifest.exportManifests).toEqual([]);
  });

  it("rejects malformed, duplicate, foreign, and mismatched grade plans", async () => {
    const { blob } = await v6DraftPackage();
    const valid = await readProjectPackage(blob, { crypto });
    const head = valid.manifest.styles[0]!.revisionHeadId!;
    const good = valid.manifest.gradePlans![0]!;
    const cases: Array<{ label: string; mutate: (manifest: Record<string, unknown>) => void }> = [
      { label: "gradePlans is not an array", mutate: (m) => { m.gradePlans = "x"; } },
      { label: "missing gradePlans key", mutate: (m) => { delete m.gradePlans; } },
      { label: "empty gradePlans list", mutate: (m) => { m.gradePlans = []; } },
      { label: "malformed grade plan", mutate: (m) => { m.gradePlans = [{}]; } },
      { label: "duplicate grade plans", mutate: (m) => { m.gradePlans = [good, good]; } },
      { label: "foreign project", mutate: (m) => { m.gradePlans = [{ ...good, projectId: SECOND_PROJECT_ID }]; } },
      { label: "foreign style", mutate: (m) => { m.gradePlans = [{ ...good, styleId: SECOND_STYLE_ID }]; } },
      { label: "recipe mismatch", mutate: (m) => { m.gradePlans = [{ ...good, recipeId: "skirt" }]; } },
      { label: "revision head mismatch", mutate: (m) => { m.gradePlans = [{ ...good, revisionHeadId: "77777777-7777-4777-8777-777777777777" }]; } },
      { label: "capture revision mismatch", mutate: (m) => { m.gradePlans = [{ ...good, captureRevision: 2 }]; } },
      { label: "missing capture", mutate: (m) => { m.measurementCaptures = []; } },
      { label: "gradePlans in a v5 package", mutate: (m) => { m.packageVersion = 5; } },
      { label: "gradePlans in a v4 package", mutate: (m) => { m.packageVersion = 4; } },
      { label: "gradePlans in a v3 package", mutate: (m) => { m.packageVersion = 3; delete m.measurementCaptures; delete m.gradePlans; m.gradePlans = [good]; } },
      { label: "v6 without a custom style", mutate: (m) => {
        const styles = m.styles as Array<Record<string, unknown>>;
        styles[0] = { ...styles[0], schemaVersion: STYLE_RECORD_VERSION };
        delete styles[0]!.sizeMode;
      } },
      { label: "v6 capture list is not an array", mutate: (m) => { m.measurementCaptures = "x"; } },
    ];
    for (const candidate of cases) {
      const malformed = await replacePackageManifest(blob, candidate.mutate);
      await expect(readProjectPackage(malformed, { crypto }), candidate.label).rejects.toMatchObject({ code: "invalid-package" });
    }
    // Writer rejects a plan for a legacy (non-custom) style without inventing a version.
    const source = bundle();
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
    });
    const legacyHead = "88888888-8888-4888-8888-888888888888";
    const legacyPlan = v6Draft(legacyHead);
    await expect(createProjectPackage({
      project: source.project, styles: [source.style], recoveries: [], measurementCaptures: [v6Capture()], gradePlans: [{ ...legacyPlan, revisionHeadId: legacyHead }],
    }, assets, { crypto })).rejects.toMatchObject({ code: "invalid-package" });
    expect(head).not.toBe(legacyHead);
  });

  it("remaps a reviewed plan to a draft copy without carrying approval", async () => {
    const source = bundle();
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
    });
    const custom = v6CustomStyle(source.style);
    const capture = v6Capture();
    const seed = await createProjectPackage({ project: source.project, styles: [custom], recoveries: [], measurementCaptures: [capture] }, assets, {
      crypto, revisionIdFactory: deterministicUuidFactory(),
    });
    const seedArchive = await readProjectPackage(seed, { crypto });
    const head = seedArchive.manifest.styles[0]!.revisionHeadId!;
    const approved = v6Approved(head);
    expect(approved.status).toBe("approved");
    const snapshot: ProjectBundleSnapshot = {
      project: seedArchive.manifest.project,
      styles: [...seedArchive.manifest.styles],
      recoveries: [],
      fieldObservations: [...seedArchive.manifest.fieldObservations],
      styleRevisions: [...seedArchive.manifest.styleRevisions],
      exportManifests: [],
      measurementCaptures: [capture],
      gradePlans: [approved],
    };
    const blob = await createProjectPackage(snapshot, assets, { crypto });
    const archive = await readProjectPackage(blob, { crypto });
    expect(archive.manifest.gradePlans![0]!.status).toBe("approved");

    // A direct restore preserves the exact identity-bound approval.
    const directTarget = await repository();
    const direct = await importProjectPackage(directTarget, memoryAssets(), archive, false, {
      crypto, now: () => TIME, inspectAsset: inspector,
    });
    expect(direct).toMatchObject({ status: "imported", projectId: PROJECT_ID, importedAsCopy: false });
    expect(await directTarget.readGradePlan(STYLE_ID, "tee")).toEqual(approved);

    // Copy import rebinds identities, preserves rules, and resets approval.
    const target = await repository();
    const targetAssets = memoryAssets();
    const copied = await importProjectPackage(target, targetAssets, archive, true, {
      crypto, now: () => V6_NEXT_TIME, idFactory: deterministicUuidFactory(), inspectAsset: inspector,
    });
    expect(copied).toMatchObject({ status: "imported", importedAsCopy: true });
    if (copied.status !== "imported") throw new Error("Grade-plan copy did not import.");
    expect(copied.projectId).not.toBe(PROJECT_ID);
    const copy = await target.readProjectBundle(copied.projectId);
    const copyStyleId = copy!.project.styleIds[0]!;
    expect(copyStyleId).not.toBe(STYLE_ID);
    const restored = copy!.gradePlans![0]!;
    expect(restored.projectId).toBe(copied.projectId);
    expect(restored.styleId).toBe(copyStyleId);
    expect(restored.revisionHeadId).toBe(copy!.styles[0]!.revisionHeadId);
    expect(restored.captureRevision).toBe(1);
    expect(restored.status).toBe("draft");
    expect(restored.reviewedAt).toBeNull();
    expect(restored.approvedAt).toBeNull();
    expect(restored.revision).toBe(1);
    expect(restored.createdAt).toBe(V6_NEXT_TIME);
    expect(restored.updatedAt).toBe(V6_NEXT_TIME);
    expect(restored.sizes).toEqual(approved.sizes);
    expect(restored.targets).toEqual(approved.targets);
    expect(restored.basis).toEqual(approved.basis);
    expect(restored.declaredRange).toEqual(approved.declaredRange);
    // The source project was never created by the failed direct import.
    expect(await target.readMeasurementCapture(copyStyleId, "tee")).toMatchObject({ styleId: copyStyleId, projectId: copied.projectId });
  });

  it("preserves schema-v2 frozen bytes as source history when the copied plan is rebased to draft", async () => {
    const { archive, capture } = await v6DraftPackage();
    const assets = memoryAssets();
    assets.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
    });
    const style = archive.manifest.styles[0]!;
    const approved = v6Approved(style.revisionHeadId!);
    const approvalRef = `grade-plan-sha256:${await jcsSha256Hex(approved, crypto)}`;
    const revision = archive.manifest.styleRevisions[0]!;
    const manifestId = "99999999-9999-4999-8999-999999999991";
    const manifest = await createFrozenOutputManifest({
      schemaVersion: 2,
      manifestId,
      styleId: style.id,
      revision,
      capturedAt: V6_APPROVE_TIME,
      selectedSizes: [{ sizeId: "tee-grade-plan-1-M", label: "M" }],
      unresolved: ["Digital output evidence only; no physical fit claim."],
      approvalRefs: [approvalRef],
      artifacts: FROZEN_ARTIFACT_IDS.map((artifactId) => {
        const extension = artifactId.includes("dxf") ? "dxf" : artifactId.endsWith("svg") ? "svg" : "pdf";
        return {
          artifactId,
          extension,
          displayName: `${artifactId}.${extension}`,
          mediaType: extension === "svg" ? "image/svg+xml" : extension === "dxf" ? "image/vnd.dxf" : "application/pdf",
          content: `historical-approved-run:${artifactId}`,
        };
      }),
    }, crypto);
    const snapshot: ProjectBundleSnapshot = {
      ...archive.manifest,
      recoveries: [],
      gradePlans: [approved],
      measurementCaptures: [capture],
      exportManifests: [manifest],
    };
    const packageBlob = await createProjectPackage(snapshot, assets, { crypto });
    const packageArchive = await readProjectPackage(packageBlob, { crypto });
    const target = await repository();
    const targetAssets = memoryAssets();
    const imported = await importProjectPackage(target, targetAssets, packageArchive, true, {
      crypto, now: () => V6_NEXT_TIME, idFactory: deterministicUuidFactory(), inspectAsset: inspector,
    });
    if (imported.status !== "imported") throw new Error("The grade-plan archive copy did not import.");
    const copied = await target.readProjectBundle(imported.projectId);
    expect(copied?.gradePlans).toHaveLength(1);
    expect(copied?.gradePlans?.[0]?.status).toBe("draft");
    expect(copied?.exportManifests).toHaveLength(1);
    const historical = copied!.exportManifests![0]!;
    expect(historical.schemaVersion).toBe(2);
    expect(historical.payload.approvalRefs).toEqual([approvalRef]);
    expect(historical.payload.approvalRefs[0]).not.toBe(
      `grade-plan-sha256:${await jcsSha256Hex(copied!.gradePlans![0]!, crypto)}`,
    );
    expect(await verifyFrozenOutputManifest(historical, crypto)).toBe(true);
    const artifact = historical.artifacts.find((candidate) => candidate.artifactId === "whole-run-tech-pack-pdf")!;
    expect(new TextDecoder().decode(await artifact.bytes.arrayBuffer())).toBe("historical-approved-run:whole-run-tech-pack-pdf");
  });

  it("fails closed when a copied grade plan cannot establish a safe rebind", async () => {
    const { archive } = await v6DraftPackage();
    const copyWith = async (mutate: (manifest: Record<string, unknown>) => void) => {
      const mutated: ProjectPackageArchive = {
        ...archive,
        manifest: JSON.parse(JSON.stringify(archive.manifest)),
      };
      mutate(mutated.manifest as unknown as Record<string, unknown>);
      const target = await repository();
      await expect(importProjectPackage(target, memoryAssets(), mutated, true, {
        crypto, now: () => V6_NEXT_TIME, idFactory: deterministicUuidFactory(), inspectAsset: inspector,
      })).rejects.toMatchObject({ code: "invalid-package" });
      expect(await target.readActiveProject()).toBeNull();
    };
    await copyWith((m) => { m.gradePlans = [{ ...(m.gradePlans as GradePlanRecord[])[0]!, styleId: SECOND_STYLE_ID }]; });
    await copyWith((m) => { m.gradePlans = [{ ...(m.gradePlans as GradePlanRecord[])[0]!, revisionHeadId: "77777777-7777-4777-8777-777777777777" }]; });
    await copyWith((m) => { m.gradePlans = [{ ...(m.gradePlans as GradePlanRecord[])[0]!, recipeId: "skirt" }]; });
    await copyWith((m) => { m.measurementCaptures = []; });
    await copyWith((m) => { m.gradePlans = [{ ...(m.gradePlans as GradePlanRecord[])[0]!, captureRevision: 2 }]; });
    await copyWith((m) => { m.gradePlans = [{ ...(m.gradePlans as GradePlanRecord[])[0]!, sizes: "corrupt" } as unknown as GradePlanRecord]; });
    // A style head that no longer matches the plan's pinned head fails the rebased comparison.
    await copyWith((m) => {
      const styles = m.styles as Array<Record<string, unknown>>;
      styles[0] = { ...styles[0], revisionHeadId: "99999999-9999-4999-8999-999999999999" };
    });
  });
});

describe("Brand Profiles in project backups (package v7)", () => {
  it("carries profile-only artwork with empty attribution and remaps it on copy", async () => {
    const profileOnlyId = "local-abcdef1234567890abcdef1234567890-png";
    const source = bundle();
    const project = {
      ...source.project,
      schemaVersion: BRAND_PROFILE_PROJECT_RECORD_VERSION as 3,
      brandProfile: {
        schemaVersion: 1 as const,
        colors: [{ id: "11111111-1111-4111-8111-111111111111", name: "Ink", hex: "#24334A" }],
        artworkAssetIds: [ASSET_ID, profileOnlyId],
        rules: [{
          id: "22222222-2222-4222-8222-222222222222",
          scope: "design" as const,
          kind: "preference" as const,
          description: "Keep marks low contrast.",
        }],
      },
    };
    const assets = memoryAssets();
    for (const [assetId, name] of [[ASSET_ID, "front.png"], [profileOnlyId, "brand.png"]]) {
      assets.records.set(assetId!, {
        assetId: assetId!, name: name!, mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
      });
    }
    const blob = await createProjectPackage({ project, styles: [source.style], recoveries: [] }, assets, { crypto });
    const archive = await readProjectPackage(blob, { crypto });
    expect(archive.manifest.packageVersion).toBe(PROJECT_PACKAGE_BRAND_PROFILE_VERSION);
    expect(archive.manifest.measurementCaptures).toEqual([]);
    expect(archive.manifest.gradePlans).toEqual([]);
    expect(archive.manifest.assets.find((asset) => asset.assetId === ASSET_ID)?.attribution).toContain("Studio reference");
    expect(archive.manifest.assets.find((asset) => asset.assetId === profileOnlyId)?.attribution).toEqual([]);
    const profileInProfilelessPackage = await replacePackageManifest(blob, (manifest) => {
      manifest.packageVersion = PROJECT_PACKAGE_VERSION;
      delete manifest.measurementCaptures;
      delete manifest.gradePlans;
    });
    await expect(readProjectPackage(profileInProfilelessPackage, { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("Profileless package versions require a schema-v2 project record"),
    });

    const missingProfileAsset = memoryAssets();
    missingProfileAsset.records.set(ASSET_ID, {
      assetId: ASSET_ID, name: "front.png", mimeType: "image/png", blob: new Blob([PNG], { type: "image/png" }),
    });
    await expect(createProjectPackage({ project, styles: [source.style], recoveries: [] }, missingProfileAsset, { crypto }))
      .rejects.toMatchObject({
        code: "missing-asset",
        message: expect.stringContaining("brandProfile.artworkAssetIds[1]"),
      });

    const dangling = await replacePackageManifest(blob, (manifest) => {
      manifest.assets = (manifest.assets as Array<Record<string, unknown>>)
        .filter((asset) => asset.assetId !== profileOnlyId);
    });
    await expect(readProjectPackage(dangling, { crypto })).rejects.toMatchObject({
      code: "invalid-package",
      message: expect.stringContaining("brandProfile.artworkAssetIds[1]"),
    });

      const directTarget = await repository();
      const directAssets = memoryAssets();
      const directlyRestored = await importProjectPackage(directTarget, directAssets, archive, false, {
        crypto, now: () => TIME, inspectAsset: inspector,
      });
      expect(directlyRestored).toMatchObject({
        status: "imported",
        projectId: project.id,
        importedAsCopy: false,
      });
      const directBundle = await directTarget.readProjectBundle(project.id);
      expect(directBundle?.project.schemaVersion).toBe(BRAND_PROFILE_PROJECT_RECORD_VERSION);
      if (directBundle?.project.schemaVersion !== BRAND_PROFILE_PROJECT_RECORD_VERSION) {
        throw new Error("Directly restored Brand Profile project did not persist.");
      }
      expect(directBundle.project.brandProfile).toEqual(project.brandProfile);
      expect(directBundle.project.brandProfile.artworkAssetIds).toEqual([ASSET_ID, profileOnlyId]);
      for (const id of directBundle.project.brandProfile.artworkAssetIds) expect(directAssets.records.has(id)).toBe(true);

    const target = await repository();
    const copiedAssets = memoryAssets();
    const copied = await importProjectPackage(target, copiedAssets, archive, true, {
      crypto, now: () => TIME, idFactory: deterministicUuidFactory(), inspectAsset: inspector,
    });
    if (copied.status !== "imported") throw new Error("Brand Profile package copy did not import.");
    const copiedBundle = await target.readProjectBundle(copied.projectId);
    if (!copiedBundle || copiedBundle.project.schemaVersion !== BRAND_PROFILE_PROJECT_RECORD_VERSION) {
      throw new Error("Copied Brand Profile project did not persist.");
    }
    const copiedIds = copiedBundle.project.brandProfile.artworkAssetIds;
    expect(copiedIds).toHaveLength(2);
    expect(copiedIds).not.toContain(ASSET_ID);
    expect(copiedIds).not.toContain(profileOnlyId);
    for (const id of copiedIds) expect(copiedAssets.records.has(id)).toBe(true);
    const copiedArchive = await readProjectPackage(
      await createProjectPackage(copiedBundle, copiedAssets, { crypto }),
      { crypto },
    );
    expect(copiedArchive.manifest.packageVersion).toBe(PROJECT_PACKAGE_BRAND_PROFILE_VERSION);
    expect(copiedArchive.manifest.assets.find((asset) => asset.assetId === copiedIds[1])?.attribution).toEqual([]);
  });
});
