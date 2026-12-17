import type { FieldObservationRecord } from "./field-provenance";
import { parseFieldObservationRecord } from "./field-provenance";
import { parseSavedDesignRecord, type SavedDesign } from "./project-records";
import { parseTechPackRecord, type TechPackRecord } from "./tech-pack-records";

export const STYLE_REVISION_SCHEMA_VERSION = 1;
export const STYLE_REVISION_LEGACY_PAYLOAD_VERSION = 1;
export const STYLE_REVISION_PAYLOAD_VERSION = 2;
export const EXPORT_MANIFEST_SCHEMA_VERSION = 1;
export const GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION = 2;
export const TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION = 3;
export const VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION = 4;
export const EXPORTER_CONTRACT_VERSION = "infinidrip-exporters-v1";
export const TECH_PACK_SHARE_EXPORTER_VERSION = "infinidrip-techpack-share-v1";
export const VNECK_BAND_EXPORTER_VERSION = "infinidrip-vneck-band-export-v1";
export const STYLE_REVISION_RULE_VERSIONS = Object.freeze({
  designRecord: "savefile-v6",
  fieldHistory: "field-observations-v1",
  draftAndGrade: "recipe-rules-v1",
  outputDependencyMap: "artifact-dependencies-v1",
});

export interface RevisionArtworkDigest {
  readonly assetId: string;
  readonly mimeType: string;
  readonly byteLength: number;
  readonly sha256: string;
}

interface StyleRevisionPayloadBase {
  readonly styleId: string;
  readonly revisionId: string;
  readonly parentRevisionId: string | null;
  readonly revisionNumber: number;
  readonly ruleVersions: typeof STYLE_REVISION_RULE_VERSIONS;
  readonly design: SavedDesign;
  readonly fieldObservations: FieldObservationRecord;
  readonly artwork: readonly RevisionArtworkDigest[];
}

export interface LegacyStyleRevisionPayload extends StyleRevisionPayloadBase {
  readonly payloadVersion: typeof STYLE_REVISION_LEGACY_PAYLOAD_VERSION;
}

export interface CurrentStyleRevisionPayload extends StyleRevisionPayloadBase {
  readonly payloadVersion: typeof STYLE_REVISION_PAYLOAD_VERSION;
  readonly techPack: TechPackRecord;
}

export type StyleRevisionPayload = LegacyStyleRevisionPayload | CurrentStyleRevisionPayload;

export interface StyleRevisionRecord {
  readonly schemaVersion: typeof STYLE_REVISION_SCHEMA_VERSION;
  readonly revisionId: string;
  readonly styleId: string;
  readonly revisionNumber: number;
  readonly parentRevisionId: string | null;
  readonly createdAt: string;
  readonly canonicalization: "RFC8785";
  readonly digestAlgorithm: "SHA-256";
  readonly revisionContentDigest: string;
  readonly payload: StyleRevisionPayload;
}

export interface RevisionManifestArtifact {
  readonly artifactId: string;
  readonly path: string;
  readonly displayName: string;
  readonly mediaType: string;
  readonly byteLength: number;
  readonly sha256: string;
  readonly bytes: Blob;
}

export interface FrozenOutputManifestPayload {
  readonly schemaVersion: typeof EXPORT_MANIFEST_SCHEMA_VERSION | typeof GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION | typeof TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION | typeof VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION;
  readonly styleId: string;
  readonly revisionId: string;
  readonly revisionContentDigest: string;
  readonly audience: "local-user";
  readonly purpose: "digital-review-and-export";
  readonly selectedSizes: readonly { readonly sizeId: string; readonly label: string }[];
  readonly selectedColorwayIds: readonly string[];
  readonly ruleVersions: typeof STYLE_REVISION_RULE_VERSIONS;
  readonly exporterVersion: typeof EXPORTER_CONTRACT_VERSION | typeof TECH_PACK_SHARE_EXPORTER_VERSION | typeof VNECK_BAND_EXPORTER_VERSION;
  readonly approvalRefs: readonly string[];
  readonly unresolved: readonly string[];
  readonly artifacts: readonly Omit<RevisionManifestArtifact, "bytes">[];
  readonly selectedSections?: readonly string[];
}

export interface FrozenOutputManifestRecord {
  readonly schemaVersion: typeof EXPORT_MANIFEST_SCHEMA_VERSION | typeof GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION | typeof TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION | typeof VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION;
  readonly manifestId: string;
  readonly styleId: string;
  readonly revisionId: string;
  readonly capturedAt: string;
  readonly canonicalization: "RFC8785";
  readonly digestAlgorithm: "SHA-256";
  readonly packetDigest: string;
  readonly payload: FrozenOutputManifestPayload;
  readonly artifacts: readonly RevisionManifestArtifact[];
}

export interface FrozenArtifactInput {
  readonly artifactId: string;
  readonly extension: string;
  readonly displayName: string;
  readonly mediaType: string;
  readonly content?: string;
  readonly bytes?: Uint8Array;
}

export const FROZEN_ARTIFACT_LIMIT = 32 * 1024 * 1024;
export const FROZEN_TECH_PACK_ARTIFACT_LIMIT = 128 * 1024 * 1024;
export const FROZEN_MANIFEST_ARTIFACT_LIMIT = 16;
export const FROZEN_MANIFEST_TOTAL_LIMIT = 128 * 1024 * 1024;
export const FROZEN_ARTIFACT_IDS = Object.freeze([
  "selected-size-a0-pdf",
  "selected-size-dxf",
  "selected-size-svg",
  "selected-size-tiled-pdf",
  "whole-run-projector-svg",
  "whole-run-surface-sheet-svg",
  "whole-run-tech-pack-pdf",
]);
export const FROZEN_VNECK_BAND_ARTIFACT_IDS = Object.freeze([
  ...FROZEN_ARTIFACT_IDS.slice(0, 4),
  "selected-size-vneck-band-svg",
  "selected-size-vneck-band-tech-pack-pdf",
  ...FROZEN_ARTIFACT_IDS.slice(4),
]);
const SHA256 = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TECH_PACK_SHARE_ARTIFACT_IDS = Object.freeze(["tech-pack-exchange-zip", "tech-pack-production-pdf"]);
const TECH_PACK_SHARE_SECTIONS = new Set([
  "identity", "materials-bom", "measurements-qa", "construction", "artwork", "sources-open-items", "approval-disclaimer",
]);

function exactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function canonicalTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return false;
  return new Date(Date.parse(value)).toISOString() === value;
}

function isDigest(value: unknown): value is string {
  return typeof value === "string" && SHA256.test(value);
}

export function parseStyleRevisionRecord(value: unknown): StyleRevisionRecord | null {
  const recordKeys = ["schemaVersion", "revisionId", "styleId", "revisionNumber", "parentRevisionId", "createdAt", "canonicalization", "digestAlgorithm", "revisionContentDigest", "payload"];
  const legacyPayloadKeys = ["payloadVersion", "styleId", "revisionId", "parentRevisionId", "revisionNumber", "ruleVersions", "design", "fieldObservations", "artwork"];
  const currentPayloadKeys = [...legacyPayloadKeys, "techPack"];
  const ruleKeys = Object.keys(STYLE_REVISION_RULE_VERSIONS);
  if (!exactKeys(value, recordKeys) || value.schemaVersion !== STYLE_REVISION_SCHEMA_VERSION
    || !UUID.test(String(value.revisionId)) || !UUID.test(String(value.styleId))
    || !Number.isSafeInteger(value.revisionNumber) || (value.revisionNumber as number) < 1
    || (value.parentRevisionId !== null && !UUID.test(String(value.parentRevisionId)))
    || !canonicalTimestamp(value.createdAt) || value.canonicalization !== "RFC8785"
    || value.digestAlgorithm !== "SHA-256" || !isDigest(value.revisionContentDigest)
    || typeof value.payload !== "object" || value.payload === null || Array.isArray(value.payload)) return null;
  const payload = value.payload as Record<string, unknown>;
  const payloadKeys = payload.payloadVersion === STYLE_REVISION_LEGACY_PAYLOAD_VERSION
    ? legacyPayloadKeys
    : payload.payloadVersion === STYLE_REVISION_PAYLOAD_VERSION ? currentPayloadKeys : null;
  if (!payloadKeys || !exactKeys(payload, payloadKeys)) return null;
  const payloadRules = payload.ruleVersions as Record<string, unknown>;
  const parsedDesign = parseSavedDesignRecord(payload.design);
  const parsedObservations = parseFieldObservationRecord(payload.fieldObservations);
  if (payload.styleId !== value.styleId
    || payload.revisionId !== value.revisionId || payload.parentRevisionId !== value.parentRevisionId
    || payload.revisionNumber !== value.revisionNumber || !exactKeys(payload.ruleVersions, ruleKeys)
    || ruleKeys.some((key) => payloadRules[key] !== (STYLE_REVISION_RULE_VERSIONS as Record<string, string>)[key])
    || !parsedDesign.ok || !parsedObservations.ok || parsedObservations.value.styleId !== payload.styleId
    || !Array.isArray(payload.artwork)) return null;
  const references = new Set<string>();
  for (const surface of Object.values(parsedDesign.value.surface) as readonly { readonly placements: readonly { readonly assetId?: string }[] }[]) {
    for (const placement of surface.placements) if (placement.assetId) references.add(placement.assetId);
  }
  const artworkIds = new Set<string>();
  let priorAssetId = "";
  for (const asset of payload.artwork) {
    if (!exactKeys(asset, ["assetId", "mimeType", "byteLength", "sha256"])
      || typeof asset.assetId !== "string" || !asset.assetId || artworkIds.has(asset.assetId)
      || typeof asset.mimeType !== "string" || !asset.mimeType
      || !Number.isSafeInteger(asset.byteLength) || (asset.byteLength as number) <= 0 || !isDigest(asset.sha256)) return null;
    if (asset.assetId <= priorAssetId) return null;
    priorAssetId = asset.assetId;
    artworkIds.add(asset.assetId);
  }
  if (artworkIds.size !== references.size || [...references].some((assetId) => !artworkIds.has(assetId))) return null;
  if (payload.payloadVersion === STYLE_REVISION_PAYLOAD_VERSION) {
    const parsedTechPack = parseTechPackRecord(payload.techPack);
    if (!parsedTechPack.ok || parsedTechPack.value.styleId !== payload.styleId
      || parsedTechPack.value.recipeId !== parsedDesign.value.workspace.garment
      || parsedTechPack.value.revisionId !== payload.revisionId
      || parsedTechPack.value.revisionNumber !== payload.revisionNumber
      || parsedTechPack.value.approval.state !== "DRAFT"
      || parsedTechPack.value.approval.revisionId !== null) return null;
  }
  return value as unknown as StyleRevisionRecord;
}

export function parseFrozenOutputManifestRecord(value: unknown): FrozenOutputManifestRecord | null {
  const recordKeys = ["schemaVersion", "manifestId", "styleId", "revisionId", "capturedAt", "canonicalization", "digestAlgorithm", "packetDigest", "payload", "artifacts"];
  const payloadKeys = ["schemaVersion", "styleId", "revisionId", "revisionContentDigest", "audience", "purpose", "selectedSizes", "selectedColorwayIds", "ruleVersions", "exporterVersion", "approvalRefs", "unresolved", "artifacts"];
  const ruleKeys = Object.keys(STYLE_REVISION_RULE_VERSIONS);
  if (!exactKeys(value, recordKeys) || ![EXPORT_MANIFEST_SCHEMA_VERSION, GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION, TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION, VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION].includes(value.schemaVersion as number)
    || !UUID.test(String(value.manifestId)) || !UUID.test(String(value.styleId)) || !UUID.test(String(value.revisionId))
    || !canonicalTimestamp(value.capturedAt) || value.canonicalization !== "RFC8785"
    || value.digestAlgorithm !== "SHA-256" || !isDigest(value.packetDigest)
    || !exactKeys(value.payload, value.schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
      ? [...payloadKeys, "selectedSections"] : payloadKeys) || !Array.isArray(value.artifacts)) return null;
  const payload = value.payload as Record<string, unknown>;
  const payloadRules = payload.ruleVersions as Record<string, unknown>;
  if (payload.schemaVersion !== value.schemaVersion || payload.styleId !== value.styleId
    || payload.revisionId !== value.revisionId || !isDigest(payload.revisionContentDigest)
    || payload.audience !== "local-user" || payload.purpose !== "digital-review-and-export"
    || !Array.isArray(payload.selectedSizes)
    || payload.selectedSizes.length !== (payload.schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION ? 0 : 1)
    || !Array.isArray(payload.selectedColorwayIds)
    || !exactKeys(payload.ruleVersions, ruleKeys)
    || ruleKeys.some((key) => payloadRules[key] !== (STYLE_REVISION_RULE_VERSIONS as Record<string, string>)[key])
    || payload.exporterVersion !== (payload.schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
      ? TECH_PACK_SHARE_EXPORTER_VERSION
      : payload.schemaVersion === VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION
        ? VNECK_BAND_EXPORTER_VERSION : EXPORTER_CONTRACT_VERSION) || !Array.isArray(payload.approvalRefs)
    || (payload.schemaVersion === EXPORT_MANIFEST_SCHEMA_VERSION && payload.approvalRefs.length !== 0)
    || (payload.schemaVersion === GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION
      && (payload.approvalRefs.length !== 1 || typeof payload.approvalRefs[0] !== "string"
        || !/^grade-plan-sha256:[0-9a-f]{64}$/.test(payload.approvalRefs[0])))
    || (payload.schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
      && (payload.approvalRefs.length !== 1 || typeof payload.approvalRefs[0] !== "string"
        || !/^tech-pack-approval-sha256:[0-9a-f]{64}$/.test(payload.approvalRefs[0])))
    || (payload.schemaVersion === VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION
      && !(payload.approvalRefs.length === 0 || (payload.approvalRefs.length === 1
        && typeof payload.approvalRefs[0] === "string"
        && /^grade-plan-sha256:[0-9a-f]{64}$/.test(payload.approvalRefs[0]))))
    || !Array.isArray(payload.unresolved) || payload.unresolved.length < 1
    || !Array.isArray(payload.artifacts)) return null;
  for (const size of payload.selectedSizes) {
    if (!exactKeys(size, ["sizeId", "label"]) || typeof size.sizeId !== "string" || !size.sizeId
      || typeof size.label !== "string" || !size.label) return null;
  }
  if (payload.schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
    && (!Array.isArray(payload.selectedSections) || payload.selectedSections.length < 1
      || !payload.selectedSections.every((section) => typeof section === "string" && TECH_PACK_SHARE_SECTIONS.has(section))
      || new Set(payload.selectedSections).size !== payload.selectedSections.length)) return null;
  if (![payload.selectedColorwayIds, payload.unresolved].every((list) => list.every((entry) => typeof entry === "string"))) return null;
  if (value.artifacts.length > FROZEN_MANIFEST_ARTIFACT_LIMIT) return null;
  const expectedArtifactIds = value.schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
    ? TECH_PACK_SHARE_ARTIFACT_IDS
    : value.schemaVersion === VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION
      ? FROZEN_VNECK_BAND_ARTIFACT_IDS : FROZEN_ARTIFACT_IDS;
  if (value.artifacts.length !== expectedArtifactIds.length || value.artifacts.length !== payload.artifacts.length) return null;
  const ids = new Set<string>();
  let priorArtifactId = "";
  let byteTotal = 0;
  for (let index = 0; index < value.artifacts.length; index += 1) {
    const artifact = value.artifacts[index] as Record<string, unknown>;
    const descriptor = payload.artifacts[index] as Record<string, unknown>;
    const keys = ["artifactId", "path", "displayName", "mediaType", "byteLength", "sha256"];
    if (!exactKeys(artifact, [...keys, "bytes"]) || !exactKeys(descriptor, keys)
      || typeof artifact.artifactId !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(artifact.artifactId)
      || ids.has(artifact.artifactId) || artifact.artifactId <= priorArtifactId || artifact.path !== descriptor.path
      || artifact.displayName !== descriptor.displayName || artifact.mediaType !== descriptor.mediaType
      || artifact.byteLength !== descriptor.byteLength || artifact.sha256 !== descriptor.sha256
      || artifact.path !== `artifacts/${artifact.artifactId}.${String(artifact.path).split(".").pop()}`
      || typeof artifact.displayName !== "string" || !artifact.displayName
      || typeof artifact.mediaType !== "string" || !artifact.mediaType
      || !Number.isSafeInteger(artifact.byteLength) || (artifact.byteLength as number) < 1
      || typeof artifact.path !== "string" || !/^artifacts\/[a-z0-9][a-z0-9-]{0,63}\.[a-z0-9]{1,8}$/.test(artifact.path)
      || (artifact.byteLength as number) > (value.schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
        || (value.schemaVersion === VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION
          && artifact.artifactId === "selected-size-vneck-band-tech-pack-pdf")
        ? FROZEN_TECH_PACK_ARTIFACT_LIMIT : FROZEN_ARTIFACT_LIMIT) || !isDigest(artifact.sha256)
      || typeof artifact.bytes !== "object" || artifact.bytes === null
      || typeof (artifact.bytes as Blob).arrayBuffer !== "function" || typeof (artifact.bytes as Blob).size !== "number"
      || (artifact.bytes as Blob).size !== artifact.byteLength) return null;
    ids.add(artifact.artifactId);
    priorArtifactId = artifact.artifactId;
    byteTotal += artifact.byteLength as number;
    if (byteTotal > FROZEN_MANIFEST_TOTAL_LIMIT) return null;
  }
  if (expectedArtifactIds.some((id) => !ids.has(id))) return null;
  if (value.schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION) {
    const zip = value.artifacts.find((artifact) => (artifact as Record<string, unknown>).artifactId === "tech-pack-exchange-zip") as Record<string, unknown> | undefined;
    const pdf = value.artifacts.find((artifact) => (artifact as Record<string, unknown>).artifactId === "tech-pack-production-pdf") as Record<string, unknown> | undefined;
    if (!zip || !pdf || zip.path !== "artifacts/tech-pack-exchange-zip.zip" || zip.mediaType !== "application/zip"
      || pdf.path !== "artifacts/tech-pack-production-pdf.pdf" || pdf.mediaType !== "application/pdf") return null;
  }
  return value as unknown as FrozenOutputManifestRecord;
}

export class CanonicalJsonError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CanonicalJsonError";
  }
}

function validUnicodeScalarString(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}

function exactArrayIndexes(value: readonly unknown[]): boolean {
  const names = Object.getOwnPropertyNames(value);
  if (names.length !== value.length + 1 || !names.includes("length")) return false;
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !("value" in descriptor)) return false;
  }
  return Object.getOwnPropertySymbols(value).length === 0;
}

function canonical(value: unknown, stack: Set<object>): string {
  if (value === null) return "null";
  if (typeof value === "string") {
    if (!validUnicodeScalarString(value)) throw new CanonicalJsonError("JCS input contains an unpaired UTF-16 surrogate.");
    return JSON.stringify(value);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new CanonicalJsonError("JCS input contains a non-finite number.");
    if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
      throw new CanonicalJsonError("JCS input contains an integer outside the interoperable safe-integer range.");
    }
    return JSON.stringify(value);
  }
  if (typeof value !== "object" || value === undefined) {
    throw new CanonicalJsonError("JCS input contains a value that JSON cannot represent.");
  }
  if (stack.has(value)) throw new CanonicalJsonError("JCS input contains a cycle.");
  stack.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype || !exactArrayIndexes(value)) {
        throw new CanonicalJsonError("JCS arrays must be dense arrays with no extra properties.");
      }
      return `[${value.map((item) => canonical(item, stack)).join(",")}]`;
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new CanonicalJsonError("JCS objects must be plain JSON objects.");
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new CanonicalJsonError("JCS objects cannot contain symbol properties.");
    }
    const names = Object.getOwnPropertyNames(value);
    const keys = Object.keys(value);
    if (keys.length !== names.length) throw new CanonicalJsonError("JCS objects cannot contain non-enumerable properties.");
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !("value" in descriptor) || !validUnicodeScalarString(key)) {
        throw new CanonicalJsonError("JCS object keys must be valid Unicode data properties.");
      }
    }
    keys.sort(); // ECMAScript string order compares UTF-16 code units as RFC 8785 requires.
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key], stack)}`).join(",")}}`;
  } finally {
    stack.delete(value);
  }
}

/** RFC 8785 canonical JSON for validated application records. */
export function canonicalizeJcs(value: unknown): string {
  return canonical(value, new Set());
}

/** Compare saved-design meaning after supported migrations without changing the
 * immutable payload or its digest. Callers still verify the original revision. */
export function styleRevisionDesignMatches(revision: StyleRevisionRecord, design: SavedDesign): boolean {
  const parsed = parseSavedDesignRecord(revision.payload.design);
  return parsed.ok && canonicalizeJcs(parsed.value) === canonicalizeJcs(design);
}

function subtleCrypto(provider?: Crypto): SubtleCrypto {
  const subtle = (provider ?? globalThis.crypto)?.subtle;
  if (!subtle) throw new Error("SHA-256 is unavailable in this application context.");
  return subtle;
}

export async function sha256Hex(bytes: Uint8Array, provider?: Crypto): Promise<string> {
  const input = new Uint8Array(bytes.byteLength);
  input.set(bytes);
  const digest = await subtleCrypto(provider).digest("SHA-256", input.buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function jcsSha256Hex(value: unknown, provider?: Crypto): Promise<string> {
  return sha256Hex(new TextEncoder().encode(canonicalizeJcs(value)), provider);
}

export async function createFrozenOutputManifest(input: {
  readonly manifestId: string;
  readonly styleId: string;
  readonly revision: StyleRevisionRecord;
  readonly capturedAt: string;
  readonly selectedSizes: readonly { readonly sizeId: string; readonly label: string }[];
  readonly unresolved: readonly string[];
  readonly artifacts: readonly FrozenArtifactInput[];
  readonly schemaVersion?: typeof EXPORT_MANIFEST_SCHEMA_VERSION | typeof GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION | typeof TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION | typeof VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION;
  readonly approvalRefs?: readonly string[];
  readonly selectedSections?: readonly string[];
}, provider?: Crypto): Promise<FrozenOutputManifestRecord> {
  const schemaVersion = input.schemaVersion ?? EXPORT_MANIFEST_SCHEMA_VERSION;
  const approvalRefs = input.approvalRefs ?? [];
  if (!UUID.test(input.manifestId) || input.styleId !== input.revision.styleId
    || !canonicalTimestamp(input.capturedAt)
    || input.selectedSizes.length !== (schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION ? 0 : 1)
    || input.unresolved.length < 1 || input.artifacts.length < 1
    || (schemaVersion === EXPORT_MANIFEST_SCHEMA_VERSION && approvalRefs.length !== 0)
    || (schemaVersion === GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION
      && (approvalRefs.length !== 1 || !/^grade-plan-sha256:[0-9a-f]{64}$/.test(approvalRefs[0] ?? "")))
    || (schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
      && (approvalRefs.length !== 1 || !/^tech-pack-approval-sha256:[0-9a-f]{64}$/.test(approvalRefs[0] ?? "")
        || !Array.isArray(input.selectedSections) || input.selectedSections.length < 1
        || input.selectedSections.some((section) => !TECH_PACK_SHARE_SECTIONS.has(section))
        || new Set(input.selectedSections).size !== input.selectedSections.length))
    || (schemaVersion === VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION
      && !(approvalRefs.length === 0 || (approvalRefs.length === 1
        && /^grade-plan-sha256:[0-9a-f]{64}$/.test(approvalRefs[0] ?? ""))))
    || input.artifacts.length > FROZEN_MANIFEST_ARTIFACT_LIMIT) {
    throw new Error("Frozen output manifest identity or capture inputs are invalid.");
  }
  const sorted = [...input.artifacts].sort((left, right) => left.artifactId < right.artifactId ? -1 : left.artifactId > right.artifactId ? 1 : 0);
  if (new Set(sorted.map((artifact) => artifact.artifactId)).size !== sorted.length) throw new Error("Frozen output artifact IDs must be unique.");
  const expectedArtifactIds = schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
    ? TECH_PACK_SHARE_ARTIFACT_IDS
    : schemaVersion === VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION
      ? FROZEN_VNECK_BAND_ARTIFACT_IDS : FROZEN_ARTIFACT_IDS;
  if (sorted.length !== expectedArtifactIds.length
    || expectedArtifactIds.some((id) => !sorted.some((artifact) => artifact.artifactId === id))) {
    throw new Error("Frozen output manifest must contain the complete supported artifact set.");
  }
  let total = 0;
  const artifacts: RevisionManifestArtifact[] = [];
  for (const artifact of sorted) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(artifact.artifactId)
      || !/^[a-z0-9]{1,8}$/.test(artifact.extension) || !artifact.displayName.trim()
      || !/^[\w.+-]+(?:\/[\w.+-]+)?$/.test(artifact.mediaType)) {
      throw new Error("Frozen output artifact identity, extension, name, or media type is invalid.");
    }
    const artifactLimit = schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
      || (schemaVersion === VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION
        && artifact.artifactId === "selected-size-vneck-band-tech-pack-pdf")
      ? FROZEN_TECH_PACK_ARTIFACT_LIMIT : FROZEN_ARTIFACT_LIMIT;
    if (schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
      && artifact.bytes instanceof Uint8Array && artifact.bytes.byteLength > artifactLimit) {
      throw new Error(`A frozen output artifact is empty or exceeds the ${Math.floor(artifactLimit / 1024 / 1024)} MiB per-file limit.`);
    }
    const bytes = schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
      ? artifact.bytes instanceof Uint8Array ? new Uint8Array(artifact.bytes) : new Uint8Array()
      : typeof artifact.content === "string" ? new TextEncoder().encode(artifact.content) : new Uint8Array();
    if (bytes.byteLength < 1 || bytes.byteLength > artifactLimit) {
      throw new Error(`A frozen output artifact is empty or exceeds the ${Math.floor(artifactLimit / 1024 / 1024)} MiB per-file limit.`);
    }
    total += bytes.byteLength;
    if (total > FROZEN_MANIFEST_TOTAL_LIMIT) throw new Error("Frozen outputs exceed the 128 MiB per-manifest limit.");
    artifacts.push({
      artifactId: artifact.artifactId,
      path: `artifacts/${artifact.artifactId}.${artifact.extension}`,
      displayName: artifact.displayName,
      mediaType: artifact.mediaType,
      byteLength: bytes.byteLength,
      sha256: await sha256Hex(bytes, provider),
      bytes: new Blob([bytes], { type: artifact.mediaType }),
    });
  }
  const payload: FrozenOutputManifestPayload = {
    schemaVersion,
    styleId: input.styleId,
    revisionId: input.revision.revisionId,
    revisionContentDigest: input.revision.revisionContentDigest,
    audience: "local-user",
    purpose: "digital-review-and-export",
    selectedSizes: [...input.selectedSizes],
    selectedColorwayIds: [],
    ruleVersions: STYLE_REVISION_RULE_VERSIONS,
    exporterVersion: schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION
      ? TECH_PACK_SHARE_EXPORTER_VERSION
      : schemaVersion === VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION
        ? VNECK_BAND_EXPORTER_VERSION : EXPORTER_CONTRACT_VERSION,
    approvalRefs: [...approvalRefs],
    unresolved: [...input.unresolved],
    artifacts: artifacts.map(({ bytes: _bytes, ...descriptor }) => descriptor),
    ...(schemaVersion === TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION ? { selectedSections: [...input.selectedSections!] } : {}),
  };
  const record: FrozenOutputManifestRecord = {
    schemaVersion,
    manifestId: input.manifestId,
    styleId: input.styleId,
    revisionId: input.revision.revisionId,
    capturedAt: input.capturedAt,
    canonicalization: "RFC8785",
    digestAlgorithm: "SHA-256",
    packetDigest: await jcsSha256Hex(payload, provider),
    payload,
    artifacts,
  };
  if (!parseFrozenOutputManifestRecord(record)) throw new Error("Frozen output manifest failed strict validation.");
  return record;
}

export async function createStyleRevision(
  input: Omit<CurrentStyleRevisionPayload, "payloadVersion" | "ruleVersions"> & { readonly createdAt: string },
  provider?: Crypto,
): Promise<StyleRevisionRecord> {
  const payload: CurrentStyleRevisionPayload = {
    payloadVersion: STYLE_REVISION_PAYLOAD_VERSION,
    styleId: input.styleId,
    revisionId: input.revisionId,
    parentRevisionId: input.parentRevisionId,
    revisionNumber: input.revisionNumber,
    ruleVersions: STYLE_REVISION_RULE_VERSIONS,
    design: input.design,
    fieldObservations: input.fieldObservations,
    artwork: [...input.artwork].sort((left, right) => left.assetId < right.assetId ? -1 : left.assetId > right.assetId ? 1 : 0),
    techPack: input.techPack,
  };
  const revisionContentDigest = await jcsSha256Hex(payload, provider);
  const record: StyleRevisionRecord = {
    schemaVersion: STYLE_REVISION_SCHEMA_VERSION,
    revisionId: input.revisionId,
    styleId: input.styleId,
    revisionNumber: input.revisionNumber,
    parentRevisionId: input.parentRevisionId,
    createdAt: input.createdAt,
    canonicalization: "RFC8785",
    digestAlgorithm: "SHA-256",
    revisionContentDigest,
    payload,
  };
  if (!parseStyleRevisionRecord(record)) throw new Error("Style revision failed strict validation.");
  return record;
}

/** Re-identifies an already verified historical revision for a project copy.
 * Legacy payloads keep their exact v1 shape and do not gain retroactive T01 facts.
 */
export async function reidentifyStyleRevisionForCopy(input: {
  readonly source: StyleRevisionRecord;
  readonly styleId: string;
  readonly revisionId: string;
  readonly parentRevisionId: string | null;
  readonly design: SavedDesign;
  readonly fieldObservations: FieldObservationRecord;
  readonly artwork: readonly RevisionArtworkDigest[];
  readonly techPack?: TechPackRecord;
  readonly createdAt: string;
}, provider?: Crypto): Promise<StyleRevisionRecord> {
  if (!parseStyleRevisionRecord(input.source) || !await verifyStyleRevision(input.source, provider)) {
    throw new Error("Only an integrity-verified source revision can be re-identified for a project copy.");
  }
  if (input.source.payload.payloadVersion === STYLE_REVISION_PAYLOAD_VERSION) {
    if (!input.techPack) throw new Error("A copied v2 style revision requires its remapped T01 snapshot.");
    return createStyleRevision({
      styleId: input.styleId,
      revisionId: input.revisionId,
      parentRevisionId: input.parentRevisionId,
      revisionNumber: input.source.revisionNumber,
      createdAt: input.createdAt,
      design: input.design,
      fieldObservations: input.fieldObservations,
      artwork: input.artwork,
      techPack: input.techPack,
    }, provider);
  }
  if (input.techPack !== undefined) throw new Error("A copied v1 style revision must retain its legacy payload shape.");
  const payload: LegacyStyleRevisionPayload = {
    payloadVersion: STYLE_REVISION_LEGACY_PAYLOAD_VERSION,
    styleId: input.styleId,
    revisionId: input.revisionId,
    parentRevisionId: input.parentRevisionId,
    revisionNumber: input.source.revisionNumber,
    ruleVersions: STYLE_REVISION_RULE_VERSIONS,
    design: input.design,
    fieldObservations: input.fieldObservations,
    artwork: [...input.artwork].sort((left, right) => left.assetId < right.assetId ? -1 : left.assetId > right.assetId ? 1 : 0),
  };
  const record: StyleRevisionRecord = {
    schemaVersion: STYLE_REVISION_SCHEMA_VERSION,
    revisionId: input.revisionId,
    styleId: input.styleId,
    revisionNumber: input.source.revisionNumber,
    parentRevisionId: input.parentRevisionId,
    createdAt: input.createdAt,
    canonicalization: "RFC8785",
    digestAlgorithm: "SHA-256",
    revisionContentDigest: await jcsSha256Hex(payload, provider),
    payload,
  };
  if (!parseStyleRevisionRecord(record)) throw new Error("Copied legacy style revision failed strict validation.");
  return record;
}

export async function verifyStyleRevision(record: StyleRevisionRecord, provider?: Crypto): Promise<boolean> {
  if (!parseStyleRevisionRecord(record) || record.schemaVersion !== STYLE_REVISION_SCHEMA_VERSION || record.canonicalization !== "RFC8785"
    || record.digestAlgorithm !== "SHA-256" || record.payload.revisionId !== record.revisionId
    || record.payload.styleId !== record.styleId || record.payload.parentRevisionId !== record.parentRevisionId
    || record.payload.revisionNumber !== record.revisionNumber) return false;
  return await jcsSha256Hex(record.payload, provider) === record.revisionContentDigest;
}

export function packetDigestPayload(record: FrozenOutputManifestRecord): FrozenOutputManifestPayload {
  return record.payload;
}

export async function verifyFrozenOutputManifest(record: FrozenOutputManifestRecord, provider?: Crypto): Promise<boolean> {
  if (!await verifyFrozenOutputManifestMetadata(record, provider)) return false;
  for (let index = 0; index < record.artifacts.length; index += 1) {
    const artifact = record.artifacts[index]!;
    if (artifact.bytes.size !== artifact.byteLength
      || await sha256Hex(new Uint8Array(await artifact.bytes.arrayBuffer()), provider) !== artifact.sha256) return false;
  }
  return true;
}

export async function verifyFrozenOutputManifestMetadata(record: FrozenOutputManifestRecord, provider?: Crypto): Promise<boolean> {
  if (![EXPORT_MANIFEST_SCHEMA_VERSION, GRADE_PLAN_EXPORT_MANIFEST_SCHEMA_VERSION, TECH_PACK_SHARE_EXPORT_MANIFEST_SCHEMA_VERSION, VNECK_BAND_EXPORT_MANIFEST_SCHEMA_VERSION].includes(record.schemaVersion)
    || record.schemaVersion !== record.payload.schemaVersion || record.canonicalization !== "RFC8785"
    || record.digestAlgorithm !== "SHA-256" || record.payload.styleId !== record.styleId
    || record.payload.revisionId !== record.revisionId) return false;
  if (await jcsSha256Hex(packetDigestPayload(record), provider) !== record.packetDigest) return false;
  if (record.artifacts.length !== record.payload.artifacts.length) return false;
  for (let index = 0; index < record.artifacts.length; index += 1) {
    const artifact = record.artifacts[index]!;
    const descriptor = record.payload.artifacts[index]!;
    if (artifact.artifactId !== descriptor.artifactId || artifact.path !== descriptor.path
      || artifact.displayName !== descriptor.displayName || artifact.mediaType !== descriptor.mediaType
      || artifact.byteLength !== descriptor.byteLength || artifact.sha256 !== descriptor.sha256
      || artifact.bytes.size !== artifact.byteLength) {
      return false;
    }
  }
  return true;
}
