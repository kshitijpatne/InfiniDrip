import { GARMENTS, garmentForConstruction, garmentOptionsForStyle, optionAppliesToStarterEntry, pomsForRecipeOptions, type GarmentRecipe } from "../drafting";
import { FIELDS } from "./controls";
import { canonicalizeJcs, sha256Hex } from "./style-revisions";
import { isCustomOneSizeStyle, type MeasurementCaptureRecord, type StyleRecord } from "./project-records";
import type { GradePlanBaseBinding, GradePlanResult, GradePlanTargetKind } from "./grade-plan";
import type { Block } from "../drafting/block";

export interface GradePlanContext {
  readonly binding: GradePlanBaseBinding;
  readonly targets: readonly {
    readonly targetId: string;
    readonly kind: GradePlanTargetKind;
    readonly label: string;
    readonly unit: string;
    readonly baseValue: number;
  }[];
}

function invalid(message: string): GradePlanResult<never> {
  return { ok: false, errors: [message] };
}

function requireRecipe(name: string): GarmentRecipe | null {
  return GARMENTS.find((candidate) => candidate.name === name) ?? null;
}

/** Builds the explicit base catalog from the current custom style and saved capture. */
export async function createGradePlanContext(
  projectId: string,
  style: StyleRecord,
  capture: MeasurementCaptureRecord,
  crypto?: Crypto,
  baseBlockOverride?: Block,
): Promise<GradePlanResult<GradePlanContext>> {
  if (!isCustomOneSizeStyle(style)) return invalid("Size plans are for custom one-size styles.");
  if (style.projectId !== projectId || capture.projectId !== projectId || capture.styleId !== style.id
    || capture.recipeId !== style.recipeId || capture.revision < 1) {
    return invalid("A size plan needs this style's saved measurements.");
  }
  if (!style.revisionHeadId) return invalid("Save the style first.");
  const recipe = style.recipeId === "tee"
    ? garmentForConstruction(style.recipeId, style.design.workspace.teeConstruction ?? "set-in")
    : requireRecipe(style.recipeId);
  if (!recipe) return invalid("This version of InfiniDrip does not support that garment.");
  const baseOptions = garmentOptionsForStyle(
    recipe.options ?? [], style.design.garmentOptions[recipe.name] ?? {}, style.design.workspace.targetStyle, false,
    style.design.workspace.starterOrigin?.entryId,
  );
  const applicableOptions = (recipe.options ?? []).filter((option) =>
    (option.appliesToStyle === undefined || option.appliesToStyle === style.design.workspace.targetStyle)
      && optionAppliesToStarterEntry(option, style.design.workspace.starterOrigin?.entryId));
  const optionTargets = applicableOptions.flatMap((option) => {
    const value = baseOptions[option.id];
    // An unset optional control means the recipe inherits its normal inputs.
    // Keep that behavior across grade sizes by leaving it out of the target set.
    if (option.optional && value === undefined) return [];
    if (typeof value !== "number" || !Number.isFinite(value)) return [null];
    return [{
      targetId: `option.${recipe.name}.${option.id}`,
      kind: "option" as const,
      label: option.label,
      unit: option.unit ?? "unitless",
      baseValue: value,
    }];
  });
  if (optionTargets.some((target) => target === null)) {
    return invalid("Save a value for every setting before creating a size plan.");
  }
  const measurementTargets = recipe.fields.map((field) => {
    const baseValue = style.design.measurements[field];
    if (typeof baseValue !== "number" || !Number.isFinite(baseValue)) return null;
    return {
      targetId: `measurement.${String(field)}`,
      kind: "measurement" as const,
      label: FIELDS.find((definition) => definition.id === field)?.label ?? String(field),
      unit: "cm",
      baseValue,
    };
  });
  if (measurementTargets.some((target) => target === null)) {
    return invalid("Some saved measurements are missing. Correct them and save the style.");
  }
  const resolvedMeasurementTargets = measurementTargets.filter((target) => target !== null);
  const resolvedOptionTargets = optionTargets.filter((target) => target !== null);

  let pomTargets: GradePlanContext["targets"];
  try {
    const block = baseBlockOverride ?? recipe.draft(style.design.measurements, baseOptions);
    pomTargets = pomsForRecipeOptions(recipe, baseOptions).map((pom) => ({
      targetId: `pom.${recipe.name}.${encodeURIComponent(pom.label)}`,
      kind: "pom" as const,
      label: pom.label,
      unit: "cm",
      baseValue: pom.measure(block),
    }));
  } catch (error) {
    return invalid(error instanceof Error
      ? `The saved ${recipe.label} measurements cannot be calculated: ${error.message}`
      : `The saved ${recipe.label} measurements cannot be calculated.`);
  }
  const targets = [...resolvedMeasurementTargets, ...resolvedOptionTargets, ...pomTargets];
  if (targets.some((target) => !Number.isFinite(target.baseValue))) {
    return invalid("A saved value is not a number. Correct it and save the style.");
  }
  try {
    const fingerprint = await sha256Hex(new TextEncoder().encode(canonicalizeJcs({
      schemaVersion: 1,
      recipeId: recipe.name,
      design: style.design,
    })), crypto);
    return {
      ok: true,
      value: {
        binding: {
          projectId,
          styleId: style.id,
          recipeId: style.recipeId,
          revisionHeadId: style.revisionHeadId,
          captureRevision: capture.revision,
          fingerprint,
        },
        targets: targets as GradePlanContext["targets"],
      },
    };
  } catch (error) {
    return invalid(error instanceof Error ? error.message : "The size plan could not be started. Try again.");
  }
}
