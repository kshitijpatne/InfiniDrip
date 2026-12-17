import type { GarmentOptionsByRecipe, Measurements } from "../drafting";
import { GARMENTS, STANDARD_M } from "../drafting";
import { getCaptureFieldDefinitions } from "./field-provenance";
import type { SavedDesign } from "./project-records";
import {
  measurementCaptureReadiness,
  parseMeasurementCaptureSession,
  selectedCaptureValues,
  type MeasurementCaptureSession,
} from "./measurement-capture";

/**
 * Applies one ready M01 capture to a fresh, recipe-specific design seed.
 * The caller supplies the seed so its non-capture defaults remain explicit
 * and inspectable; this helper never reads another style or another recipe.
 */
export function materializeCustomSizeDesign(
  seed: SavedDesign,
  session: MeasurementCaptureSession,
): SavedDesign {
  const parsedSession = parseMeasurementCaptureSession(session);
  if (!parsedSession.ok) throw new Error("Reload, then try again.");
  session = parsedSession.value;
  const recipe = GARMENTS.find((candidate) => candidate.name === session.recipeId);
  if (!recipe || seed.workspace.garment !== recipe.name) {
    throw new Error("Choose this garment's starting design, then try again.");
  }
  const definitions = getCaptureFieldDefinitions(recipe.name);
  if (!measurementCaptureReadiness(session).ready) {
    throw new Error("Finish every measurement first.");
  }
  const values = selectedCaptureValues(session);
  if (!values) throw new Error("Finish every measurement first.");

  // SaveFile still has a complete shared measurement object. Start its
  // non-recipe slots at the explicit digital baseline so no values from an
  // earlier style or garment can leak into this new recipe.
  const measurements: Measurements = { ...STANDARD_M };
  const seedOptions = seed.garmentOptions[recipe.name] ?? {};
  const recipeOptions: Record<string, number> = Object.fromEntries((recipe.options ?? []).flatMap((option) => {
    if (option.appliesToStyle === undefined || option.appliesToStyle !== seed.workspace.targetStyle
      || option.appliesToStarterEntryId !== undefined) return [];
    const hasSeedValue = Object.prototype.hasOwnProperty.call(seedOptions, option.id);
    if (option.optional && !hasSeedValue) return [];
    return [[option.id, hasSeedValue ? seedOptions[option.id] : option.defaultValue]];
  }));
  for (const definition of definitions) {
    const value = values[definition.inputKey];
    if (value === undefined || !Number.isFinite(value)) {
      throw new Error(`${definition.label}: choose a reading first.`);
    }
    if (definition.inputKind === "measurement") {
      (measurements as unknown as Record<string, number>)[definition.inputKey] = value;
    } else {
      recipeOptions[definition.inputKey] = value;
    }
  }

  const garmentOptions: GarmentOptionsByRecipe = { [recipe.name]: recipeOptions };
  return {
    ...seed,
    measurements,
    garmentOptions,
    workspace: {
      ...seed.workspace,
      garment: recipe.name,
      exportStep: 0,
      nestScope: "single",
      starterOrigin: null,
    },
    semanticEdits: null,
  };
}

export function requireMatchingCaptureSession(
  session: MeasurementCaptureSession | null,
  recipeId: string,
): MeasurementCaptureSession {
  if (!session || session.recipeId !== recipeId) {
    throw new Error("Reload your guided measurements, then try again.");
  }
  return session;
}

export function requireSavedCaptureCopy<T extends { readonly session: MeasurementCaptureSession }>(capture: T | null): T {
  if (!capture) throw new Error("Your custom style was saved, but its measurements could not be reloaded. Reload the page.");
  return capture;
}

export function customStyleCreationErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Your custom style could not be saved.";
}

export function gradedMarkerAvailabilityTitle(isCustomOneSize: boolean, gradePlanApproved = false): string {
  if (!isCustomOneSize) return "Nest every graded size";
  return gradePlanApproved
    ? "Your size plan is approved."
    : "Approve your size plan to see a layout for all sizes.";
}
