import type { Block, GarmentOptions, GarmentRecipe, Measurements } from "../drafting";
import { semanticEditSourceFingerprint, type SemanticEditSourceInputs } from "../edit/semantic-edit";

export interface SemanticSourceRuntime {
  readonly key: string;
  readonly sourceInputs: SemanticEditSourceInputs;
  readonly baseBlock: Block | null;
  status: "checking" | "ready" | "failed";
  fingerprint?: string;
  error?: string;
}

/** Keep a verified source when compatibility inputs change without changing its geometry or edit inputs. */
function draftSemanticSource(recipe: GarmentRecipe, measurements: Measurements, options: GarmentOptions,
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

/** Memoize full drafting inputs and verify each new source while its mount owns it. */
export function createSemanticSourceResolver(isCurrentMount: () => boolean, notify: () => void) {
  let memo: { recipe: GarmentRecipe; inputKey: string; runtime: SemanticSourceRuntime } | undefined;
  return {
    reset(): void { memo = undefined; },
    resolve(recipe: GarmentRecipe, measurements: Measurements, options: GarmentOptions,
      sourceInputs: SemanticEditSourceInputs): SemanticSourceRuntime {
      const inputKey = JSON.stringify({ measurements, options, sourceInputs });
      const previous = memo?.runtime;
      if (memo?.recipe === recipe && memo.inputKey === inputKey) return memo.runtime;
      const runtime = draftSemanticSource(recipe, measurements, options, sourceInputs, previous ?? null);
      memo = { recipe, inputKey, runtime };
      if (runtime === previous || runtime.baseBlock === null) return runtime;
      const ownsRuntime = (): boolean => isCurrentMount() && memo?.runtime === runtime;
      void semanticEditSourceFingerprint(recipe.name, runtime.baseBlock, globalThis.crypto, sourceInputs).then((fingerprint) => {
        if (!ownsRuntime()) return;
        runtime.fingerprint = fingerprint;
        runtime.status = "ready";
        notify();
      }, (error: unknown) => {
        if (!ownsRuntime()) return;
        runtime.error = error instanceof Error ? error.message : "Your edits could not be checked on this device.";
        runtime.status = "failed";
        notify();
      });
      return runtime;
    },
  };
}
