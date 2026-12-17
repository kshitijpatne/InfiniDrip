// The production-readiness report, driven by a garment recipe.
//
// Every check is a fact you could confirm with a tape measure on the drafted block.
//
// This file is now GARMENT-AGNOSTIC. It asks the recipe for its sewability checks
// (`recipe.checks`) and its size-run metric (`recipe.sizeMetric`) rather than naming
// any seam itself, so a structurally different garment — a skirt with no sleeve —
// runs through it without throwing. The only checks it still owns are true of ANY
// garment: every drafted piece declares its notches + grainline, and the graded run
// grows in order. The tee/fitted seam/cap/hem/dart checks live in
// `drafting/tshirt-checks.ts`, next to the recipe that owns them.
//
// It reports SEWABILITY, not fit — a muslin still decides fit.

import {
  blockPieces,
} from "../drafting/block";
import { gradeRecipeRun, notchesForRecipeOptions } from "../drafting/recipe";
import { stitchChecks } from "../drafting/stitch";
import type { Measurements } from "../drafting/measurements";
import type { GarmentOptions } from "../drafting/options";
import type { GarmentRecipe } from "../drafting/recipe";
import type { PieceNotches } from "../drafting/tshirt-notches";
import {
  Report,
  CheckResult,
  strictlyIncreasing,
  present,
  buildReport,
} from "./check";

/** Every piece must have notches + a grainline declared in the recipe table. */
export function notchGrainCheck(
  pieceNames: readonly string[],
  table: readonly PieceNotches[]
): CheckResult {
  const declared = pieceNames.every((n) => {
    const rule = table.find((r) => r.pieceName === n);
    return rule !== undefined && rule.notches.length > 0;
  });
  return present(
    "Notches + grainline on every piece",
    declared,
    declared ? `all ${pieceNames.length} pieces marked` : `a piece is missing its notches. This is a pattern fault: choose another garment or report it.`
  );
}

/** Run every readiness check for a garment and fold them into one verdict.
 *  Garment-agnostic: the garment-specific seam/cap/hem/dart checks come from
 *  `recipe.checks`, and the size-run orders by `recipe.sizeMetric`. The only checks
 *  this file still owns are the ones true of ANY garment — every drafted piece must
 *  declare its notches, and a graded run must grow in order.
 *
 *  Phase A2 (Slice 50): the seam checks that used to come entirely from
 *  `recipe.checks` now come from TWO sources, in this order — `stitchChecks`
 *  over the block's own declared `stitches` first, then `recipe.checks` for
 *  whatever isn't a stitch (a hem or waist being square to the fold — a
 *  property of one panel, not a seam between two). This order is what keeps
 *  every garment's check ordering byte-identical to before this slice: a
 *  stitch declares its label in the same position the old hand-written check
 *  used to push it in.
 *
 *  It reports SEWABILITY, not fit — a muslin still decides fit. */
export function garmentReport(
  recipe: GarmentRecipe,
  m: Measurements,
  options: GarmentOptions = {},
  reportOptions: { readonly includeSizeRun?: boolean } = {},
): Report {
  const review = recipe.draftReview?.(m, options);
  const b = review ? review.block : recipe.draft(m, options);
  if (!b) return buildReport([{
    name: "Draft geometry is available",
    ok: false,
    detail: review?.notes.map((note) => note.text).join(" ") || "These settings cannot be drawn. Check your measurements.",
  }]);

  const checks: CheckResult[] = [
    ...stitchChecks(b, b.stitches),
    ...recipe.checks(b, m),
    // Role-agnostic: every piece the garment drafted must declare its notches.
    notchGrainCheck(blockPieces(b).map((p) => p.name), notchesForRecipeOptions(recipe, options)),
  ];

  if (reportOptions.includeSizeRun !== false) {
    try {
      const graded = gradeRecipeRun(recipe, m, recipe.sizes, options);
      checks.push(strictlyIncreasing("Size run grows in order", graded.map((g) => recipe.sizeMetric(g.block))));
    } catch (error) {
      if (!(error instanceof RangeError) || !recipe.draftReview) throw error;
      checks.push({
        name: "Draft geometry is available across the size run",
        ok: false,
        detail: error.message,
      });
    }
  }

  return buildReport(checks);
}
