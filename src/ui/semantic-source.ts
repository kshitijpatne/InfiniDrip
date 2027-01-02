import type { Block, GarmentOptions, GarmentRecipe, Measurements } from "../drafting";
import type { SemanticEditSourceInputs } from "../edit/semantic-edit";

export interface SemanticSourceRuntime {
  readonly key: string;
  readonly sourceInputs: SemanticEditSourceInputs;
  readonly baseBlock: Block | null;
  status: "checking" | "ready" | "failed";
  fingerprint?: string;
  error?: string;
}

/** Keep a verified source when compatibility inputs change without changing its geometry or edit inputs. */
export function draftSemanticSource(recipe: GarmentRecipe, measurements: Measurements, options: GarmentOptions,
  sourceInputs: SemanticEditSourceInputs, previous: SemanticSourceRuntime | null): SemanticSourceRuntime {
  let baseBlock: Block;
  try {
    baseBlock = recipe.draft(measurements, options);
  } catch (failure) {
    const error = failure instanceof Error ? failure.message : "This garment could not be opened. Choose it again from the garment catalog.";
    const key = JSON.stringify({ recipeId: recipe.name, sourceInputs, error });
    return previous?.key === key ? previous : { key, sourceInputs, baseBlock: null, status: "failed", error };
  }
  const key = JSON.stringify({ recipeId: recipe.name, sourceInputs, baseBlock });
  return previous?.key === key ? previous : { key, sourceInputs, baseBlock, status: "checking" };
}
