import { gradeRecipeRun, type GarmentOptions, type GarmentRecipe, type Measurements, type SizeStep } from "../drafting";
import type { TechPackPomDefinition } from "./tech-pack-pom-records";
import type { TechPackPomRecordSet } from "./tech-pack-sample-qa-records";
import type { TechPackRecord } from "./tech-pack-records";

export type TechPackT02FindingStatus = "UNRESOLVED" | "CONFLICT" | "INVALID";

export interface TechPackT02Finding {
  readonly calloutLabel: string | null;
  readonly field: string;
  readonly status: TechPackT02FindingStatus;
  readonly message: string;
  readonly nextAction: string;
}

export interface TechPackT02CalloutCheck {
  readonly label: string;
  readonly definitionId: string | null;
  readonly ready: boolean;
}

export interface TechPackT02Prediction {
  readonly label: string;
  readonly values: readonly {
    readonly sizeId: string;
    readonly value: number | null;
  }[];
}

export interface TechPackT02Validation {
  readonly recipeId: string;
  readonly sizeIds: readonly string[];
  readonly baseSizeId: string | null;
  readonly callouts: readonly TechPackT02CalloutCheck[];
  readonly predictions: readonly TechPackT02Prediction[];
  readonly findings: readonly TechPackT02Finding[];
  readonly completeCalloutCount: number;
  readonly sizeRunReady: boolean;
  readonly ready: boolean;
}

export interface EvaluateTechPackT02Input {
  readonly record: TechPackRecord;
  readonly data: TechPackPomRecordSet;
  readonly recipe: GarmentRecipe;
  readonly measurements: Measurements;
  readonly options: GarmentOptions;
  readonly sizeSteps: readonly SizeStep[];
}

function messageOf(error: unknown): string {
  return error instanceof Error && error.message.length > 0 ? error.message : "The pattern could not be calculated.";
}

function addFinding(
  findings: TechPackT02Finding[],
  calloutLabel: string | null,
  field: string,
  status: TechPackT02FindingStatus,
  message: string,
  nextAction: string,
): void {
  findings.push({ calloutLabel, field, status, message, nextAction });
}

function checkSource(
  findings: TechPackT02Finding[],
  label: string,
  field: string,
  value: TechPackPomDefinition["method"] | TechPackPomDefinition["landmarks"]
    | TechPackPomDefinition["tolerance"] | TechPackPomDefinition["sizeRangeSource"]
    | TechPackPomDefinition["gradeRuleSource"],
): void {
  if (value.status === "SOURCE_CONFIRMED") return;
  addFinding(
    findings,
    label,
    field,
    value.status === "CONFLICT" ? "CONFLICT" : "UNRESOLVED",
    value.unresolvedReason,
    value.nextAction,
  );
}

function sameOrderedValues(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function evaluateTechPackT02(input: EvaluateTechPackT02Input): TechPackT02Validation {
  const { record, data, recipe, measurements, options, sizeSteps } = input;
  const findings: TechPackT02Finding[] = [];
  const sizeIds = sizeSteps.map((size) => size.label);
  const baseSteps = sizeSteps.filter((size) => size.step === 0);
  const recipeId = recipe.name;

  if (record.recipeId !== recipe.name || data.definitions.recipeId !== recipe.name) {
    addFinding(findings, null, "Recipe", "INVALID",
      "These measurement entries belong to a different garment.",
      "Reload the style, then edit its measurements.");
  }
  if (sizeIds.length === 0) {
    addFinding(findings, null, "Size run", "INVALID", "This garment lists no sizes.",
      "Choose another garment or report this.");
  }
  if (new Set(sizeIds).size !== sizeIds.length) {
    addFinding(findings, null, "Size run", "INVALID", "This garment lists the same size twice.",
      "Choose another garment or report this.");
  }
  if (baseSteps.length !== 1) {
    addFinding(findings, null, "Base size", "INVALID",
      `This garment needs exactly one base size; it has ${baseSteps.length}.`,
      "Choose another garment or report this.");
  }

  const predictions: TechPackT02Prediction[] = [];
  let graded: ReturnType<typeof gradeRecipeRun> | null = null;
  try {
    graded = gradeRecipeRun(recipe, measurements, sizeSteps, options);
  } catch (error) {
    addFinding(findings, null, "Size run", "INVALID",
      `The size measurements could not be calculated: ${messageOf(error)}`,
      "Fix the design problems on Check, then save.");
  }

  for (const pom of recipe.poms) {
    const values = sizeSteps.map((size, index) => {
      if (!graded) return { sizeId: size.label, value: null };
      try {
        const value = pom.measure(graded[index]!.block);
        if (typeof value !== "number" || !Number.isFinite(value)) {
          addFinding(findings, pom.label, "Pattern prediction", "INVALID",
            `This measurement cannot be calculated for size ${size.label}.`,
            "Fix the design problems on Check, then save.");
          return { sizeId: size.label, value: null };
        }
        return { sizeId: size.label, value: Math.round(value * 10) / 10 };
      } catch (error) {
        addFinding(findings, pom.label, "Pattern prediction", "INVALID",
          `This measurement could not be calculated for size ${size.label}: ${messageOf(error)}`,
          "Fix the design problems on Check, then save.");
        return { sizeId: size.label, value: null };
      }
    });
    predictions.push({ label: pom.label, values });

    const matches = data.definitions.definitions.filter((definition) => definition.label === pom.label);
    if (matches.length === 0) {
      addFinding(findings, pom.label, "Measurement", "UNRESOLVED",
        "No measurement entry has this name.",
        "Add one with this exact name, then its method, landmarks, tolerance, size range and grade rule, with sources.");
      continue;
    }
    if (matches.length > 1) {
      addFinding(findings, pom.label, "Measurement", "INVALID",
        `${matches.length} measurement entries have this name.`,
        "Keep one and remove or rename the others.");
      continue;
    }
    const definition = matches[0]!;
    checkSource(findings, pom.label, "Method", definition.method);
    checkSource(findings, pom.label, "Landmarks", definition.landmarks);
    checkSource(findings, pom.label, "Tolerance", definition.tolerance);
    checkSource(findings, pom.label, "Size-range source", definition.sizeRangeSource);
    checkSource(findings, pom.label, "Grade-rule source", definition.gradeRuleSource);
  }

  for (const definition of data.definitions.definitions) {
    if (!recipe.poms.some((pom) => pom.label === definition.label)) {
      addFinding(findings, definition.label, "Measurement", "INVALID",
        "This garment has no measurement with this name.",
        "Use the exact name of one of its measurements.");
    }
  }

  const supportedRunIds = baseSteps.length === 1 ? sizeIds : [];
  const sourceRanges = data.definitions.definitions.flatMap((definition) =>
    definition.sizeRangeSource.status === "SOURCE_CONFIRMED"
      ? [{ definition, value: definition.sizeRangeSource.value }]
      : []);
  const uniqueRangeIds = new Set(sourceRanges.map(({ value }) => JSON.stringify(value)));
  const canonicalRange = sourceRanges[0]?.value ?? null;

  if (sourceRanges.length === 0) {
    addFinding(findings, null, "Size run", "UNRESOLVED",
      "No size range with a source is recorded.",
      "Record a size range and base size, with their source, for every measurement.");
  } else {
    if (uniqueRangeIds.size > 1) {
      addFinding(findings, null, "Size run", "INVALID",
        "The measurements cite different size ranges or base sizes.",
        "Check the sources and use one size range for all of them.");
    }
    if (!sameOrderedValues(canonicalRange!.sizeIds, supportedRunIds)) {
      addFinding(findings, null, "Size run", "INVALID",
        `The recorded sizes (${canonicalRange!.sizeIds.join(", ")}) differ from this garment's sizes (${supportedRunIds.join(", ")}).`,
        "Record a size range that matches this garment's sizes.");
    }
    if (!canonicalRange!.sizeIds.includes(canonicalRange!.baseSizeId)) {
      addFinding(findings, null, "Base size", "INVALID",
        "The base size is not in its own size range.",
        "Choose a base size from that range.");
    }
    if (baseSteps.length === 1 && canonicalRange!.baseSizeId !== baseSteps[0]!.label) {
      addFinding(findings, null, "Base size", "INVALID",
        `The recorded base size ${canonicalRange!.baseSizeId} differs from this garment's base size ${baseSteps[0]!.label}.`,
        "Record this garment's base size.");
    }
    for (const round of data.sampleQaRounds) {
      if (!canonicalRange!.sizeIds.includes(round.sampleSizeId)) {
        addFinding(findings, null, "Sample size", "INVALID",
          `Sample ${round.sampleLabel} uses size ${round.sampleSizeId}, which is not in the recorded size range.`,
          "Correct the sample size or the recorded range.");
      }
    }
  }

  const styleBaseSizeId = record.cover.baseSizeId.value;
  if (typeof styleBaseSizeId !== "string" || styleBaseSizeId.trim().length === 0) {
    addFinding(findings, null, "Style base size", "UNRESOLVED",
      record.cover.baseSizeId.unresolvedReason ?? "The style's base size is not recorded.",
      record.cover.baseSizeId.nextAction ?? "Record the base size under Cover and materials.");
  } else if (record.cover.baseSizeId.validationStatus === "INVALID") {
    addFinding(findings, null, "Style base size", "INVALID",
      record.cover.baseSizeId.unresolvedReason ?? "The style's base size is marked as wrong.",
      record.cover.baseSizeId.nextAction ?? "Correct the base size under Cover and materials.");
  } else if (canonicalRange && styleBaseSizeId !== canonicalRange.baseSizeId) {
    addFinding(findings, null, "Style base size", "INVALID",
      `The style's base size ${styleBaseSizeId} differs from the recorded base size ${canonicalRange.baseSizeId}.`,
      "Check the source and use one base size.");
  }

  const sizeRunFields = new Set(["Size run", "Base size", "Style base size", "Sample size"]);
  const sizeRunReady = findings.every((finding) => !sizeRunFields.has(finding.field)
    && finding.field !== "Size-range source" && finding.field !== "Grade-rule source");
  const callouts = recipe.poms.map((pom) => {
    const definition = data.definitions.definitions.find((candidate) => candidate.label === pom.label);
    const ready = sizeRunReady && !findings.some((finding) => finding.calloutLabel === pom.label);
    return { label: pom.label, definitionId: definition?.id ?? null, ready };
  });

  return {
    recipeId,
    sizeIds,
    baseSizeId: canonicalRange?.baseSizeId ?? (baseSteps.length === 1 ? baseSteps[0]!.label : null),
    callouts,
    predictions,
    findings,
    completeCalloutCount: callouts.filter((callout) => callout.ready).length,
    sizeRunReady,
    ready: findings.length === 0,
  };
}
