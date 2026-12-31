import { describe, expect, it } from "vitest";
import { createEmptyTechPackRecord, parseTechPackRecord, type TechPackField, type TechPackRecord } from "./tech-pack-records";
import { coverActionText, coverFieldText, coverReasonText, EMPTY_COVER_ACTION, EMPTY_COVER_REASON } from "./tech-pack-screen-text";
import { projectErrorText } from "./screen-errors";
import { ProjectPackageError } from "./project-package";
import { ProductionPackError } from "./tech-pack-output";
import { CanonicalJsonError } from "./style-revisions";
import { ProjectRepositoryError } from "./project-repository";

const TIME = "2026-10-01T00:00:00.000Z";
const record = createEmptyTechPackRecord("00000000-0000-4000-8000-000000000001", "tee", TIME, TIME);
type Field = TechPackField<string | null>;
const base: Field = record.cover.baseSizeId;
const user = { provenance: "USER_CAPTURED", capturedBy: "Local user", capturedAt: TIME, method: "Typed from the brief" } as const;
const field = (overrides: Partial<Record<keyof Field, unknown>>): Field => ({ ...base, ...overrides }) as Field;
const withBaseSize = (cover: Field): TechPackRecord => ({ ...record, cover: { ...record.cover, baseSizeId: cover } });
const saves = (cover: Field): boolean => parseTechPackRecord(withBaseSize(cover)).ok;

const IN_DETAILS = "in its source, evidence and validation details";
const done = { ...user, value: "M", validationStatus: "VALID" } as const;

/** One row per reachable state in COVER-STATES.md: the field, whether it saves, the note
 *  (reason, beside the field, elsewhere), and the state after doing exactly what the note says. */
const ROWS: readonly (readonly [string, Partial<Record<keyof Field, unknown>>, boolean, string, string, string, Partial<Record<keyof Field, unknown>>])[] = [
  ["S1 empty, not yet sourced", {}, true,
    "No base size has been entered for this style yet.",
    `Type it in, choose where it came from in Source, add the details it asks for, then set Validation status to Valid ${IN_DETAILS}.`,
    "Under Cover and materials, enter it, choose where it came from in Source, add the details it asks for, then set its Validation status to Valid.",
    done],
  ["S2 empty, not yet sourced, sources disagree", { evidenceStatus: "CONFLICT" }, true,
    "No base size has been entered for this style yet.",
    `Type it in, choose where it came from in Source, add the details it asks for, change Evidence status from Sources disagree to what you found ${IN_DETAILS}, then set Validation status to Valid.`,
    "Under Cover and materials, enter it, choose where it came from in Source, add the details it asks for, change Evidence status from Sources disagree to what you found, then set its Validation status to Valid.",
    { ...done, evidenceStatus: "USER_CONFIRMED" }],
  ["D1 empty, not yet sourced, confirmed evidence", { evidenceStatus: "SOURCE_CONFIRMED" }, false,
    "No base size has been entered for this style yet.",
    `Type it in, choose where it came from in Source, add the details it asks for, then set Validation status to Valid ${IN_DETAILS}.`,
    "Under Cover and materials, enter it, choose where it came from in Source, add the details it asks for, then set its Validation status to Valid.",
    { ...done, evidenceStatus: "SOURCE_CONFIRMED" }],
  ["D1 empty, not yet sourced, Measured on a sample evidence (RF-A)", { evidenceStatus: "SAMPLE_MEASURED" }, false,
    "No base size has been entered for this style yet.",
    `Type it in, choose where it came from in Source, add the details it asks for, change Evidence status to match that Source ${IN_DETAILS}, then set Validation status to Valid.`,
    "Under Cover and materials, enter it, choose where it came from in Source, add the details it asks for, change its Evidence status to match that Source, then set its Validation status to Valid.",
    { ...done, evidenceStatus: "USER_CONFIRMED" }],
  ["D2 empty, not yet sourced, Measured on a sample evidence, Valid (RF-A)", { evidenceStatus: "SAMPLE_MEASURED", validationStatus: "VALID" }, false,
    "No base size has been entered for this style yet.",
    `Type it in, choose where it came from in Source, add the details it asks for, then change Evidence status to match that Source ${IN_DETAILS}.`,
    "Under Cover and materials, enter it, choose where it came from in Source, add the details it asks for, then change its Evidence status to match that Source.",
    { ...done, evidenceStatus: "UNCONFIRMED" }],
  ["D6 entered, not yet sourced, Measured on a sample evidence (RF-A)", { value: "M", evidenceStatus: "SAMPLE_MEASURED" }, false,
    "This base size has no source yet.",
    `Choose where it came from in Source, add the details it asks for, change Evidence status to match that Source ${IN_DETAILS}, then set Validation status to Valid.`,
    "Under Cover and materials, choose where it came from in Source, add the details it asks for, change its Evidence status to match that Source, then set its Validation status to Valid.",
    { ...done, evidenceStatus: "USER_CONFIRMED" }],
  ["D7 entered, Calculated, Measured on a sample evidence", { value: "M", provenance: "CALCULATED", evidenceStatus: "SAMPLE_MEASURED" }, false,
    "Calculated can't be saved for a text value like this base size.",
    `Choose a Source other than Calculated, add the details it asks for, change Evidence status to match that Source ${IN_DETAILS}, then set Validation status to Valid.`,
    "Under Cover and materials, choose a Source other than Calculated, add the details it asks for, change its Evidence status to match that Source, then set its Validation status to Valid.",
    { ...done, evidenceStatus: "USER_CONFIRMED" }],
  ["D2 empty, not yet sourced, Valid", { validationStatus: "VALID" }, false,
    "No base size has been entered for this style yet.",
    "Type it in, choose where it came from in Source, then add the details it asks for.",
    "Under Cover and materials, enter it, choose where it came from in Source, then add the details it asks for.",
    done],
  ["D3 empty, Source chosen", { ...user }, false,
    "No base size has been entered for this style yet.",
    `Type it in, then set Validation status to Valid ${IN_DETAILS}.`,
    "Under Cover and materials, enter it, then set its Validation status to Valid.",
    done],
  ["D4 blank text, not yet sourced", { value: "  " }, false,
    "No base size has been entered for this style yet.",
    `Type it in, choose where it came from in Source, add the details it asks for, then set Validation status to Valid ${IN_DETAILS}.`,
    "Under Cover and materials, enter it, choose where it came from in Source, add the details it asks for, then set its Validation status to Valid.",
    done],
  ["S3 blank text, Source complete", { ...user, value: "  " }, true,
    "No base size has been entered for this style yet.",
    `Type it in, then set Validation status to Valid ${IN_DETAILS}.`,
    "Under Cover and materials, enter it, then set its Validation status to Valid.",
    done],
  ["D5 blank text, Source complete, Valid", { ...user, value: "  ", validationStatus: "VALID" }, false,
    "No base size has been entered for this style yet.",
    "Type it in.",
    "Under Cover and materials, enter it.",
    done],
  ["D6 entered, not yet sourced", { value: "M" }, false,
    "This base size has no source yet.",
    `Choose where it came from in Source, add the details it asks for, then set Validation status to Valid ${IN_DETAILS}.`,
    "Under Cover and materials, choose where it came from in Source, add the details it asks for, then set its Validation status to Valid.",
    done],
  ["D7 entered, Calculated", { value: "M", provenance: "CALCULATED" }, false,
    "Calculated can't be saved for a text value like this base size.",
    `Choose a Source other than Calculated, add the details it asks for, then set Validation status to Valid ${IN_DETAILS}.`,
    "Under Cover and materials, choose a Source other than Calculated, add the details it asks for, then set its Validation status to Valid.",
    done],
  ["D8 entered, Unit filled", { ...user, value: "M", unit: "cm" }, false,
    "A text value like this base size can't have a unit.",
    `Clear Unit ${IN_DETAILS}, then set Validation status to Valid.`,
    "Under Cover and materials, clear its Unit, then set its Validation status to Valid.",
    { ...done, unit: null }],
  ["D9 entered, sample evidence with another Source", { ...user, value: "M", evidenceStatus: "SAMPLE_MEASURED" }, false,
    "Evidence “Measured on a sample” needs the Source “Measured on a sample”.",
    `Change Evidence status to match the Source ${IN_DETAILS}, then set Validation status to Valid.`,
    "Under Cover and materials, change its Evidence status to match the Source, then set its Validation status to Valid.",
    { ...done, evidenceStatus: "USER_CONFIRMED" }],
  ["D10 entered, your own entry without Method", { ...user, value: "M", method: null }, false,
    "This base size still needs its Method.",
    `Say how you got it in Method, then set Validation status to Valid ${IN_DETAILS}.`,
    "Under Cover and materials, say how you got it in Method, then set its Validation status to Valid.",
    done],
  ["D11 entered, Supplier without its details", { value: "M", provenance: "SUPPLIER" }, false,
    "This base size still needs its Source reference, Evidence references, Captured by and Captured at.",
    `Add its Source reference, Evidence references, Captured by and Captured at ${IN_DETAILS}, then set Validation status to Valid.`,
    "Under Cover and materials, add its Source reference, Evidence references, Captured by and Captured at, then set its Validation status to Valid.",
    { value: "M", provenance: "SUPPLIER", sourceRef: "Mill size sheet", evidenceRefs: ["sheet-1"], capturedBy: "Mill", capturedAt: TIME, validationStatus: "VALID" }],
  ["S4 entered, sources disagree", { ...user, value: "M", evidenceStatus: "CONFLICT" }, true,
    "The sources for this base size disagree.",
    `Change Evidence status from Sources disagree to what you found ${IN_DETAILS}, then set Validation status to Valid.`,
    "Under Cover and materials, change Evidence status from Sources disagree to what you found, then set its Validation status to Valid.",
    { ...done, evidenceStatus: "USER_CONFIRMED" }],
  ["D12 entered, sources disagree, Valid", { ...user, value: "M", evidenceStatus: "CONFLICT", validationStatus: "VALID" }, false,
    "The sources for this base size disagree.",
    `Change Evidence status from Sources disagree to what you found ${IN_DETAILS}.`,
    "Under Cover and materials, change Evidence status from Sources disagree to what you found.",
    { ...done, evidenceStatus: "USER_CONFIRMED" }],
  ["S5 entered, complete, not marked valid", { ...user, value: "M" }, true,
    "This base size is entered but not marked valid yet.",
    `Set Validation status to Valid ${IN_DETAILS}.`,
    "Under Cover and materials, set its Validation status to Valid.",
    done],
];

describe("cover field states and their words (S1347 FIX6, COVER-STATES.md)", () => {
  it.each(ROWS)("%s", (_name, overrides, savesAsIs, reason, beside, elsewhere, fix) => {
    const state = field(overrides);
    expect(saves(state)).toBe(savesAsIs);
    expect(coverFieldText(state, "cover")).toEqual({ reason, action: beside });
    expect(coverFieldText(state, "elsewhere")).toEqual({ reason, action: elsewhere });
    expect(coverReasonText(EMPTY_COVER_REASON, state)).toBe(reason);
    expect(coverActionText(EMPTY_COVER_ACTION, state, "cover")).toBe(beside);
    expect(coverActionText(EMPTY_COVER_ACTION, state, "elsewhere")).toBe(elsewhere);
    for (const text of [reason, beside, elsewhere]) expect(text).not.toMatch(/T0\d|sourced|source style record|tech-pack editor|USER_|UNRESOLVED|CONFLICT|INVALID/);
    // Doing exactly what the note says is accepted on save and leaves nothing open.
    const fixed = field(fix);
    expect(saves(fixed)).toBe(true);
    expect(coverFieldText(fixed, "cover")).toBeNull();
    expect(fixed.unresolvedReason).toBe(EMPTY_COVER_REASON);
  });

  it("follows the RF-A note with the Source “Measured on a sample” too: that path also saves (record bound to a saved version, as in Projects)", () => {
    const bound = { ...record, revisionId: "00000000-0000-4000-8000-000000000099", revisionNumber: 1 };
    const start = field({ value: "M", evidenceStatus: "SAMPLE_MEASURED" });
    expect(parseTechPackRecord({ ...bound, cover: { ...bound.cover, baseSizeId: start } }).ok).toBe(false);
    // Choose where it came from in Source: Measured on a sample. The note then names that Source's details.
    const chosen = field({ value: "M", evidenceStatus: "SAMPLE_MEASURED", provenance: "SAMPLE_ACTUAL" });
    expect(coverFieldText(chosen, "cover")).toEqual({
      reason: "This base size still needs its Source reference, Method, Evidence references, Captured by and Captured at.",
      action: `Add its Source reference, Method, Evidence references, Captured by and Captured at ${IN_DETAILS}, then set Validation status to Valid.`,
    });
    const fixed = field({ value: "M", evidenceStatus: "SAMPLE_MEASURED", provenance: "SAMPLE_ACTUAL", sourceRef: "Sample 1", method: "Tape on the sample",
      evidenceRefs: ["photo-1"], capturedBy: "Maker", capturedAt: TIME, validationStatus: "VALID" });
    expect(coverFieldText(fixed, "cover")).toBeNull();
    expect(parseTechPackRecord({ ...bound, cover: { ...bound.cover, baseSizeId: fixed } }).ok).toBe(true);
  });

  it("asks for no source details when an entered value carries no source at all", () => {
    const unsourced = field({ ...done, provenance: undefined });
    expect(coverFieldText(unsourced, "cover")).toBeNull();

    const blank = coverFieldText(field({ ...done, value: null, provenance: undefined }), "cover");
    expect(blank?.reason).toContain("No base size has been entered");
    expect(blank?.action).toContain("choose where it came from in Source");
  });

  it("S6 entered, complete and Valid: saved, nothing open, no note", () => {
    expect(saves(field(done))).toBe(true);
    expect(coverFieldText(field(done), "cover")).toBeNull();
    expect(coverFieldText(field(done), "elsewhere")).toBeNull();
  });

  it("names each of the six cover fields and keeps the stored text", () => {
    const names: Record<string, string> = {
      styleCode: "style code", styleName: "style name", ownerLabel: "owner",
      intendedUse: "intended use", baseSizeId: "base size", measurementUnit: "measurement unit",
    };
    const cover = record.cover as unknown as Record<string, Field>;
    for (const [key, name] of Object.entries(names)) {
      expect(cover[key]!.unresolvedReason).toBe(EMPTY_COVER_REASON);
      expect(cover[key]!.nextAction).toBe(EMPTY_COVER_ACTION);
      expect(coverFieldText(cover[key]!, "cover")!.reason).toBe(`No ${name} has been entered for this style yet.`);
      expect(coverFieldText({ ...cover[key]!, value: "x" }, "cover")!.reason).toBe(`This ${name} has no source yet.`);
      expect(coverFieldText({ ...cover[key]!, ...user, value: "x" }, "cover")!.reason).toBe(`This ${name} is entered but not marked valid yet.`);
    }
  });

  it("shows any other stored reason or action as it is", () => {
    expect(coverReasonText("Supplier has not confirmed.", base)).toBe("Supplier has not confirmed.");
    expect(coverActionText("Ask the supplier.", base, "elsewhere")).toBe("Ask the supplier.");
    expect(coverFieldText({ fieldId: "cover.unknown", value: null }, "cover")!.reason).toBe("No value has been entered for this style yet.");
  });

  it("says the different-garment refusal without the record code", () => {
    const text = projectErrorText(new ProjectRepositoryError("invalid-data", "This style has T01 data for its current recipe. Create a separate style instead of moving pack facts across recipes."));
    expect(text).toBe("This style already has specification details for its garment. Create a separate style for a different garment.");
  });
});

it("distinguishes saved-pack, backup, and storage refusals", () => {
  expect(projectErrorText(new ProductionPackError("head-mismatch", "Different head"))).toContain("older than your saved version");
  expect(projectErrorText(new ProductionPackError("invalid-package", "ZIP end record missing"))).toContain("Choose the ZIP, not the PDF");
  expect(projectErrorText(new ProductionPackError("invalid-package", "Unknown layout"))).toContain("not a usable production pack");
  expect(projectErrorText(new CanonicalJsonError("Inconsistent saved version"))).toContain("could not be checked");
  expect(projectErrorText(new ProjectRepositoryError("quota-exceeded", "Capacity exhausted"))).toContain("Your last save is safe");
  expect(projectErrorText(new ProjectRepositoryError("blocked", "Upgrade blocked"))).toContain("Close other InfiniDrip tabs");
  expect(projectErrorText(new ProjectRepositoryError("unsupported-version", "Unknown store version"))).toContain("Open the latest");
  expect(projectErrorText(new ProjectRepositoryError("transaction", "Aborted"))).not.toBeNull();
  expect(projectErrorText(new ProjectPackageError("missing-asset", "Artwork unavailable"))).toContain("Add it again");
  expect(projectErrorText(new ProjectPackageError("limit-exceeded", "Zip too large"))).toContain("256 MB");
  expect(projectErrorText(new ProjectPackageError("storage", "No storage"))).toContain("Nothing was changed");
  expect(projectErrorText(new ProjectPackageError("invalid-package", "Hash mismatch during backup creation"))).toContain("a saved file changed");
  expect(projectErrorText(new ProjectPackageError("invalid-package", "Bad central directory"))).toContain("not a usable InfiniDrip backup");
});

it("offers a usable cover explanation for stored fields with incomplete source metadata", () => {
  const imported = { fieldId: "cover.olderCustomField", value: "M", provenance: "PREVIOUS_IMPORT" };
  expect(coverFieldText(imported, "cover")?.reason).toBe("This value is entered but not marked valid yet.");
  const blank = { fieldId: imported.fieldId, value: undefined };
  expect(coverFieldText(blank, "cover")?.reason).toBe("No value has been entered for this style yet.");
  expect(coverFieldText(blank, "cover")?.action).toContain("choose where it came from in Source");

  const confirmed = { ...imported, validationStatus: "VALID" };
  expect(coverReasonText(EMPTY_COVER_REASON, confirmed)).toBe("Nothing more is needed for this value.");
  const styleCode = { ...record.cover.styleCode, ...user, value: "TEE-01", validationStatus: "VALID" as const };
  expect(parseTechPackRecord({ ...record, cover: { ...record.cover, styleCode } }).ok).toBe(true);
  expect(coverReasonText(EMPTY_COVER_REASON, styleCode)).toBe("Nothing more is needed for this style code.");
  expect(coverActionText(EMPTY_COVER_ACTION, confirmed, "elsewhere")).toBe("Save the specification to keep it.");
});
