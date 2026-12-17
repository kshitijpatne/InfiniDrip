import { describe, expect, it } from "vitest";
import { blockPieces, GARMENTS, gradeRun, notchesForRecipeOptions, optionAppliesToStarterEntry,
  optionAppliesToStyle, piecesForRecipeBlock, pomsForRecipeOptions, specSheet, STANDARD_M,
  WOVEN_SHIRT as WOVEN_SHIRT_RECIPE, type GarmentOptions, type GarmentRecipe } from "../drafting";
import { exportA0Pdf, exportDxf, exportPdf, exportProjectorSvg, exportSvg, exportTechPackV2, flattenPiece, nestPieces } from "../export";
import { DEFAULT_WOVEN_SHIRT_OPTIONS } from "../drafting/shirt-contract";
import { wovenShirtAllowances } from "../drafting/shirt";
import { TANK_N08_ENTRY_ID, TANK_N08_PROFILE_ROUTE_KEY } from "../drafting/tank";
import {
  TROUSER_BARREL_BOW_OPTION,
  TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY,
  TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY,
  TROUSER_CARGO_PROFILE_ROUTE_KEY,
  TROUSER_OPTION_DEFINITIONS,
  TROUSER_PLEATED_FRONT_ENTRY_ID,
  TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY,
  TROUSER_TAPERED_PROFILE_ROUTE_KEY,
} from "../drafting/trouser-contract";
import {
  TROUSER_BARREL_LEG_ENTRY_ID,
  TROUSER_ELASTIC_PULLON_ENTRY_ID,
  TROUSER_CARGO_ENTRY_ID,
  TROUSER_TAPERED_ENTRY_ID,
} from "./starter-registry";
import {
  assertFieldArtifactCoverage,
  describeFieldArtifactImpact,
  describeFieldEffect,
  FIELD_DEPENDENT_ARTIFACTS,
  FIELD_INDEPENDENT_ARTIFACTS,
  getFieldArtifactDependency,
  getRecipeFieldArtifactMatrix,
} from "./artifact-dependencies";
import { getAllFieldDefinitions, getFieldDefinitions } from "./field-provenance";

function recipeOptionDefinitions(recipe: GarmentRecipe) {
  return recipe.name === "trouser" ? TROUSER_OPTION_DEFINITIONS : recipe.options ?? [];
}

function defaultOptions(recipeName: string, starterEntryId?: string, style?: string): GarmentOptions {
  const recipe = GARMENTS.find((item) => item.name === recipeName)!;
  // Optional choices are inactive until explicitly selected; loading all their
  // software defaults together can create impossible conflicting states.
  // Trouser profile-only controls are not part of the shared recipe catalog.
  const options = Object.fromEntries(recipeOptionDefinitions(recipe)
    .filter((option) => !option.optional && optionAppliesToStarterEntry(option, starterEntryId)
      && optionAppliesToStyle(option, style))
    .map((option) => [option.id, option.defaultValue])) as GarmentOptions;
  // The real N08 path derives this internal route marker from the saved starter identity.
  if (recipeName === "trouser" && starterEntryId === TROUSER_TAPERED_ENTRY_ID) {
    return { ...options, legOpening: 36, [TROUSER_TAPERED_PROFILE_ROUTE_KEY]: 1 };
  }
  if (recipeName === "trouser" && starterEntryId === TROUSER_BARREL_LEG_ENTRY_ID) {
    return {
      ...options,
      legOpening: 38,
      [TROUSER_BARREL_BOW_OPTION.id]: TROUSER_BARREL_BOW_OPTION.defaultValue,
      [TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY]: 1,
    };
  }
  if (recipeName === "trouser" && starterEntryId === TROUSER_PLEATED_FRONT_ENTRY_ID) {
    return { ...options, [TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY]: 1 };
  }
  if (recipeName === "trouser" && starterEntryId === TROUSER_ELASTIC_PULLON_ENTRY_ID) {
    return { ...options, [TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY]: 1 };
  }
  if (recipeName === "trouser" && starterEntryId === TROUSER_CARGO_ENTRY_ID) {
    return { ...options, [TROUSER_CARGO_PROFILE_ROUTE_KEY]: 1 };
  }
  return recipeName === "tank" && starterEntryId === TANK_N08_ENTRY_ID
    ? { ...options, [TANK_N08_PROFILE_ROUTE_KEY]: 1 }
    : options;
}

function adjacentAllowedValue(value: number, min: number, max: number, step: number): number {
  return value + step <= max ? value + step : value - step >= min ? value - step : value;
}

function derivedOutputs(recipeName: string, options: GarmentOptions, measurements = STANDARD_M) {
  const recipe = GARMENTS.find((item) => item.name === recipeName)!;
  const block = recipe.draft(measurements, options);
  const pieces = blockPieces(block);
  const nestingPieces = piecesForRecipeBlock(recipe, block, options);
  const graded = gradeRun(measurements, recipe.grade, recipe.sizes, recipe.draft, options);
  const flats = nestingPieces.map((piece) => flattenPiece(piece, recipe.allowances));
  return {
    pattern: block,
    pomSpec: specSheet(graded, pomsForRecipeOptions(recipe, options)),
    grade: graded,
    nesting: nestPieces(flats, 150),
    exports: {
      svg: exportSvg(pieces, recipe.allowances, notchesForRecipeOptions(recipe, options)),
      dxf: exportDxf(pieces, recipe.allowances),
      tiledPdf: exportPdf(pieces, recipe.allowances),
      techPackPdf: exportTechPackV2(recipe, measurements, undefined, undefined, options),
      projectorSvg: exportProjectorSvg(recipe, measurements, options),
      a0Pdf: exportA0Pdf(pieces, recipe.allowances, notchesForRecipeOptions(recipe, options)),
    },
  };
}

describe("field-to-artifact invalidation graph", () => {
  it("covers every measurement and construction option across all eleven recipes exactly once", () => {
    assertFieldArtifactCoverage();
    const total = GARMENTS.reduce((sum, recipe) => sum + recipe.fields.length
      + (recipe.name === "trouser" ? TROUSER_OPTION_DEFINITIONS.length : recipe.options?.length ?? 0), 0);
    expect(getAllFieldDefinitions()).toHaveLength(total);
    for (const recipe of GARMENTS) {
      const definitions = getFieldDefinitions(recipe.name);
      const matrix = getRecipeFieldArtifactMatrix(recipe.name);
      expect(matrix.map((row) => `${row.inputKind}/${row.inputKey}`)).toEqual(
        definitions.map((field) => `${field.inputKind}/${field.inputKey}`),
      );
      expect(matrix.every((row) => row.recipeId === recipe.name && row.affected.length > 0 && row.unaffected.length > 0)).toBe(true);
    }
  });

  it("derives R03 output probes from the saved starter identity and balanced taper route", () => {
    const options = defaultOptions("trouser", TROUSER_TAPERED_ENTRY_ID, "Tapered trouser");
    expect(options).toMatchObject({ legOpening: 36, [TROUSER_TAPERED_PROFILE_ROUTE_KEY]: 1 });
    const tapered = derivedOutputs("trouser", options);
    const generic = derivedOutputs("trouser", defaultOptions("trouser"));
    expect(tapered.pattern).not.toEqual(generic.pattern);
    expect(tapered.exports.svg).toContain("<svg");
    expect(tapered.exports.dxf).toContain("SECTION");
    expect(tapered.exports.tiledPdf).toMatch(/^%PDF/);
    expect(tapered.exports.a0Pdf).toMatch(/^%PDF/);
    expect(tapered.exports.techPackPdf).toMatch(/^%PDF/);
    expect(tapered.exports.projectorSvg).toContain("<svg");
    expect(tapered.exports.svg).not.toBe(generic.exports.svg);
    expect(tapered.exports.dxf).not.toBe(generic.exports.dxf);
    expect(tapered.exports.tiledPdf).not.toBe(generic.exports.tiledPdf);
    expect(tapered.exports.a0Pdf).not.toBe(generic.exports.a0Pdf);
  });

  it("rejects a recipe whose newly added input has no field definition and dependency row", () => {
    const tee = GARMENTS.find((recipe) => recipe.name === "tee")!;
    expect(() => assertFieldArtifactCoverage([{ ...tee, fields: [...tee.fields, "neck"] }])).toThrow(
      "tee field inputs do not have a complete artifact dependency row.",
    );
  });

  it("covers the dependency matrix for a registered recipe without an option catalog", () => {
    const source = GARMENTS.find((recipe) => recipe.name === "tee")!;
    const recipe = { ...source, name: "tee-optionless-artifact-test", options: undefined };
    const recipes = GARMENTS as unknown as GarmentRecipe[];
    recipes.push(recipe);
    try {
      expect(() => assertFieldArtifactCoverage([recipe])).not.toThrow();
      expect(getRecipeFieldArtifactMatrix(recipe.name)).toHaveLength(recipe.fields.length);
    } finally {
      recipes.splice(recipes.indexOf(recipe), 1);
    }
  });

  it("probes every field against the real recipe draft and records hem-turn cut dependencies", () => {
    for (const recipe of GARMENTS) {
      for (const definition of getFieldDefinitions(recipe.name)) {
        const availableOptionDefinitions = recipeOptionDefinitions(recipe);
        const optionDefinition = definition.inputKind === "option"
          ? availableOptionDefinitions.find((option) => option.id === definition.inputKey)
          : undefined;
        const starterEntryId = optionDefinition?.appliesToStarterEntryId;
        const style = optionDefinition?.appliesToStyle;
        const options = defaultOptions(recipe.name, starterEntryId, style);
        if (recipe.name === "trouser" && starterEntryId === TROUSER_PLEATED_FRONT_ENTRY_ID) {
          expect(options[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY]).toBe(1);
        }
        if (recipe.name === "trouser" && starterEntryId === TROUSER_ELASTIC_PULLON_ENTRY_ID) {
          expect(options[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY]).toBe(1);
        }
        if (recipe.name === "trouser" && starterEntryId === TROUSER_CARGO_ENTRY_ID) {
          expect(options[TROUSER_CARGO_PROFILE_ROUTE_KEY]).toBe(1);
        }
        const baselineBlock = recipe.draft(STANDARD_M, options);
        const dependency = getFieldArtifactDependency(recipe.name, definition.inputKind, definition.inputKey)!;
        const measured = definition.inputKind === "measurement"
          ? STANDARD_M[definition.inputKey as keyof typeof STANDARD_M]
          : undefined;
        const optionValue = definition.inputKind === "option" ? options[definition.inputKey] : undefined;
        const current = measured ?? optionValue ?? definition.defaultValue;
        const changed = adjacentAllowedValue(current, definition.min, definition.max, definition.step);
        const nextMeasurements = definition.inputKind === "measurement"
          ? { ...STANDARD_M, [definition.inputKey]: changed }
          : STANDARD_M;
        const nextOptions = definition.inputKind === "option"
          ? { ...options, [definition.inputKey]: changed }
          : options;
        const nextBlock = recipe.draft(nextMeasurements, nextOptions);
        if (recipe.name === "trouser" && definition.inputKey === TROUSER_BARREL_BOW_OPTION.id) {
          expect(starterEntryId).toBe(TROUSER_BARREL_LEG_ENTRY_ID);
          expect(options).toMatchObject({
            [TROUSER_BARREL_BOW_OPTION.id]: TROUSER_BARREL_BOW_OPTION.defaultValue,
            [TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY]: 1,
          });
          expect(nextBlock).not.toEqual(baselineBlock);
          expect(dependency.affected.map((artifact) => artifact.id)).toEqual([
            "pattern", "pom-spec", "grade-run", "nesting", "views", "garment-exports",
          ]);
          expect(dependency.unaffected.map((artifact) => artifact.id)).toEqual(["surface-sheet-svg"]);
          expect(dependency.notRepresented).toEqual([]);
          const baselineOutputs = derivedOutputs(recipe.name, options);
          const changedOutputs = derivedOutputs(recipe.name, nextOptions);
          expect(changedOutputs.pattern).not.toEqual(baselineOutputs.pattern);
          expect(changedOutputs.grade).not.toEqual(baselineOutputs.grade);
          expect(changedOutputs.nesting).not.toEqual(baselineOutputs.nesting);
          const outseamLabel = "Outseam (finished incl. waistband)";
          expect(changedOutputs.pomSpec.find((pom) => pom.label === outseamLabel)?.values)
            .not.toEqual(baselineOutputs.pomSpec.find((pom) => pom.label === outseamLabel)?.values);
          expect(changedOutputs.pomSpec.filter((pom) => pom.label !== outseamLabel))
            .toEqual(baselineOutputs.pomSpec.filter((pom) => pom.label !== outseamLabel));
          continue;
        }
        if (recipe.name === "jogger" && definition.inputKey === "drawcordLength") {
          const dependency = getFieldArtifactDependency(recipe.name, definition.inputKind, definition.inputKey)!;
          expect(nextBlock).toEqual(baselineBlock);
          expect(dependency.affected.map((artifact) => artifact.id)).toEqual(["tech-pack-pdf"]);
          expect(dependency.unaffected.map((artifact) => artifact.id)).toEqual([
            "pattern", "pom-spec", "grade-run", "nesting", "views",
            "jogger-pattern-exports", "surface-sheet-svg",
          ]);
          expect(dependency.notRepresented).toEqual([]);
          const baselineOutputs = derivedOutputs(recipe.name, options);
          const changedOutputs = derivedOutputs(recipe.name, nextOptions);
          expect(changedOutputs.pattern).toEqual(baselineOutputs.pattern);
          expect(changedOutputs.pomSpec).toEqual(baselineOutputs.pomSpec);
          expect(changedOutputs.grade).toEqual(baselineOutputs.grade);
          expect(changedOutputs.nesting).toEqual(baselineOutputs.nesting);
          expect(changedOutputs.exports.techPackPdf).not.toBe(baselineOutputs.exports.techPackPdf);
          expect(changedOutputs.exports.svg).toEqual(baselineOutputs.exports.svg);
          expect(changedOutputs.exports.dxf).toEqual(baselineOutputs.exports.dxf);
          expect(changedOutputs.exports.tiledPdf).toEqual(baselineOutputs.exports.tiledPdf);
          expect(changedOutputs.exports.projectorSvg).toEqual(baselineOutputs.exports.projectorSvg);
          expect(changedOutputs.exports.a0Pdf).toEqual(baselineOutputs.exports.a0Pdf);
          continue;
        }
        if (recipe.name === "hoodie" && definition.inputKey === "hoodDrawcordLength") {
          expect(nextBlock).toEqual(baselineBlock);
          expect(dependency.affected.map((artifact) => artifact.id)).toEqual(["tech-pack-pdf"]);
          expect(dependency.unaffected.map((artifact) => artifact.id)).toEqual([
            "pattern", "pom-spec", "grade-run", "nesting", "views",
            "hoodie-pattern-exports", "surface-sheet-svg",
          ]);
          expect(dependency.notRepresented).toEqual([]);
          const baselineOutputs = derivedOutputs(recipe.name, options);
          const changedOutputs = derivedOutputs(recipe.name, nextOptions);
          expect(changedOutputs.pattern).toEqual(baselineOutputs.pattern);
          expect(changedOutputs.pomSpec).toEqual(baselineOutputs.pomSpec);
          expect(changedOutputs.grade).toEqual(baselineOutputs.grade);
          expect(changedOutputs.nesting).toEqual(baselineOutputs.nesting);
          expect(changedOutputs.exports.techPackPdf).not.toBe(baselineOutputs.exports.techPackPdf);
          expect(changedOutputs.exports.svg).toEqual(baselineOutputs.exports.svg);
          expect(changedOutputs.exports.dxf).toEqual(baselineOutputs.exports.dxf);
          expect(changedOutputs.exports.tiledPdf).toEqual(baselineOutputs.exports.tiledPdf);
          expect(changedOutputs.exports.projectorSvg).toEqual(baselineOutputs.exports.projectorSvg);
          expect(changedOutputs.exports.a0Pdf).toEqual(baselineOutputs.exports.a0Pdf);
          continue;
        }
        if (recipe.name === "woven-shirt" && definition.inputKey === "hemTurn") {
          expect(JSON.stringify(nextBlock)).toBe(JSON.stringify(baselineBlock));
          expect(dependency.notRepresented).toEqual([]);
          expect(dependency.affected.map((artifact) => artifact.id)).toEqual([
            "pattern", "grade-run", "nesting", "views", "garment-exports",
          ]);
          continue;
        }
        if (recipe.name === "tank" && definition.inputKey === "shoulderWidth") {
          expect(JSON.stringify(nextBlock)).toBe(JSON.stringify(baselineBlock));
          expect(dependency.notRepresented.map((artifact) => artifact.id)).toEqual([
            "pattern", "pom-spec", "nesting", "garment-exports",
          ]);
          expect(dependency.affected.map((artifact) => artifact.id)).toEqual(["grade-run", "views.body-assembled-check"]);
          continue;
        }
        expect(JSON.stringify(nextBlock), `${recipe.name}/${definition.inputKey} must change a drafted piece or mark`).not.toBe(JSON.stringify(baselineBlock));
        expect(dependency.notRepresented).toEqual([]);
        if (recipe.name === "woven-shirt" && (definition.inputKey === "buttonCount" || definition.inputKey === "buttonSpacing")) {
          expect(dependency.affected.some((artifact) => artifact.id === "nesting")).toBe(false);
          expect(dependency.unaffected.some((artifact) => artifact.id === "nesting")).toBe(true);
        } else {
          expect(dependency.affected.some((artifact) => artifact.id === "nesting")).toBe(true);
        }
      }
    }
  });

  it("maps woven body hem turn to cut outputs while preserving the sleeve allowance", () => {
    const wovenBase = { ...DEFAULT_WOVEN_SHIRT_OPTIONS };
    const baseBlock = WOVEN_SHIRT_RECIPE.draft(STANDARD_M, wovenBase);
    const changedOptions = { ...wovenBase, hemTurn: wovenBase.hemTurn + 0.2 };
    const changedBlock = WOVEN_SHIRT_RECIPE.draft(STANDARD_M, changedOptions);
    const cutShapes = (block: typeof baseBlock, turn: number) => blockPieces(block)
      .map((piece) => flattenPiece(piece, wovenShirtAllowances(turn)));
    const baselineShapes = cutShapes(baseBlock, wovenBase.hemTurn);
    const changedShapes = cutShapes(changedBlock, changedOptions.hemTurn);
    const byName = (shapes: typeof baselineShapes, name: string) => shapes.find((shape) => shape.name === name)!;
    expect(byName(changedShapes, "woven front")).not.toEqual(byName(baselineShapes, "woven front"));
    expect(byName(changedShapes, "woven back lower")).not.toEqual(byName(baselineShapes, "woven back lower"));
    expect(byName(changedShapes, "woven short sleeve")).toEqual(byName(baselineShapes, "woven short sleeve"));
    expect(derivedOutputs("woven-shirt", changedOptions).pomSpec).toEqual(derivedOutputs("woven-shirt", wovenBase).pomSpec);
    const hemTurn = getFieldArtifactDependency("woven-shirt", "option", "hemTurn")!;
    expect(hemTurn.affected.map((artifact) => artifact.id)).toContain("pattern");
    expect(hemTurn.affected.map((artifact) => artifact.id)).toContain("nesting");
    expect(hemTurn.affected.map((artifact) => artifact.id)).not.toContain("pom-spec");
    expect(hemTurn.notRepresented).toEqual([]);

    const tankBaseOptions = defaultOptions("tank");
    const tankBase = derivedOutputs("tank", tankBaseOptions);
    const widerShoulders = { ...STANDARD_M, shoulderWidth: STANDARD_M.shoulderWidth + 1 };
    const tankWide = derivedOutputs("tank", tankBaseOptions, widerShoulders);
    expect(tankWide.pattern).toEqual(tankBase.pattern);
    expect(tankWide.pomSpec).toEqual(tankBase.pomSpec);
    expect(tankWide.grade.map((size) => size.measurements)).not.toEqual(tankBase.grade.map((size) => size.measurements));
    expect(tankWide.grade.map((size) => size.block)).toEqual(tankBase.grade.map((size) => size.block));
    expect(tankWide.nesting).toEqual(tankBase.nesting);
    expect(tankWide.exports).toEqual(tankBase.exports);
  });

  it("distinguishes mark-only woven-shirt edits from cut geometry and measures button spacing", () => {
    const recipe = WOVEN_SHIRT_RECIPE;
    const baseOptions = { ...DEFAULT_WOVEN_SHIRT_OPTIONS };
    const buttonCountOptions = { ...baseOptions, buttonCount: 6 };
    const spacingOptions = { ...baseOptions, buttonSpacing: 8.5 };
    const baseBlock = recipe.draft(STANDARD_M, baseOptions);
    const countBlock = recipe.draft(STANDARD_M, buttonCountOptions);
    const spacingBlock = recipe.draft(STANDARD_M, spacingOptions);
    const cutShapes = (block: typeof baseBlock) => blockPieces(block).map((piece) => flattenPiece(piece, recipe.allowances));

    expect(JSON.stringify(countBlock)).not.toBe(JSON.stringify(baseBlock));
    expect(JSON.stringify(cutShapes(countBlock))).toBe(JSON.stringify(cutShapes(baseBlock)));
    expect(JSON.stringify(spacingBlock)).not.toBe(JSON.stringify(baseBlock));
    expect(JSON.stringify(cutShapes(spacingBlock))).toBe(JSON.stringify(cutShapes(baseBlock)));
    const baseSpec = specSheet(gradeRun(STANDARD_M, recipe.grade, recipe.sizes, recipe.draft, baseOptions), recipe.poms);
    const spacingSpec = specSheet(gradeRun(STANDARD_M, recipe.grade, recipe.sizes, recipe.draft, spacingOptions), recipe.poms);
    expect(spacingSpec.find((row) => row.label === "Front button spacing")!.values)
      .not.toEqual(baseSpec.find((row) => row.label === "Front button spacing")!.values);
    const buttonCountDependency = getFieldArtifactDependency("woven-shirt", "option", "buttonCount")!;
    const buttonSpacingDependency = getFieldArtifactDependency("woven-shirt", "option", "buttonSpacing")!;
    expect(buttonCountDependency.affected.map((artifact) => artifact.id)).not.toContain("pom-spec");
    expect(buttonCountDependency.unaffected.map((artifact) => artifact.id)).toContain("pom-spec");
    expect(buttonSpacingDependency.affected.map((artifact) => artifact.id)).toContain("pom-spec");
    expect(derivedOutputs("woven-shirt", buttonCountOptions).pomSpec).toEqual(derivedOutputs("woven-shirt", baseOptions).pomSpec);
    expect(derivedOutputs("woven-shirt", buttonCountOptions).nesting).toEqual(derivedOutputs("woven-shirt", baseOptions).nesting);
    expect(derivedOutputs("woven-shirt", spacingOptions).nesting).toEqual(derivedOutputs("woven-shirt", baseOptions).nesting);
    expect(derivedOutputs("woven-shirt", buttonCountOptions).exports).not.toEqual(derivedOutputs("woven-shirt", baseOptions).exports);
    expect(derivedOutputs("woven-shirt", spacingOptions).exports).not.toEqual(derivedOutputs("woven-shirt", baseOptions).exports);
  });

  it("lists only stable artifact groups and reports unsupported semantic propagation plainly", () => {
    expect(FIELD_DEPENDENT_ARTIFACTS.map((artifact) => artifact.id)).toEqual([
      "pattern", "pom-spec", "grade-run", "nesting", "views", "garment-exports",
    ]);
    expect(FIELD_INDEPENDENT_ARTIFACTS.map((artifact) => artifact.id)).toEqual(["surface-sheet-svg"]);
    expect(getFieldArtifactDependency("tee", "measurement", "not-a-field")).toBeUndefined();
    expect(getRecipeFieldArtifactMatrix("not-a-recipe")).toEqual([]);

    const chest = getFieldArtifactDependency("tee", "measurement", "chest")!;
    expect(describeFieldArtifactImpact(chest)).toContain("pattern pieces");
    expect(describeFieldArtifactImpact(chest)).toContain("pattern pieces");

    const hemTurn = getFieldArtifactDependency("woven-shirt", "option", "hemTurn")!;
    const message = describeFieldArtifactImpact(hemTurn);
    expect(message).toContain("pattern pieces");
    expect(message).not.toContain("Not represented in current outputs");
    expect(message).not.toMatch(/fit or production readiness/);

    const tankShoulder = getFieldArtifactDependency("tank", "measurement", "shoulderWidth")!;
    const tankMessage = describeFieldArtifactImpact(tankShoulder);
    expect(tankMessage).toContain("body/assembled illustration and shoulder-width guidance/check status");
    expect(tankMessage).toContain("Use Strap width");
    expect(tankMessage).not.toContain("until the propagation gap is fixed");
    expect(describeFieldArtifactImpact({ ...tankShoulder, notRepresentedExplanation: undefined }))
      .not.toContain("do not consume");
  });
});

describe("describeFieldEffect", () => {
  const effect = (recipe: string, kind: "measurement" | "option", key: string): string =>
    describeFieldEffect(getFieldArtifactDependency(recipe, kind, key)!);

  it("says what the value does to the garment, in plain words", () => {
    expect(effect("tee", "measurement", "chest")).toBe(
      "Changing Chest redraws the pattern pieces and every size, so files made afterwards use the new shape.");
    expect(effect("woven-shirt", "option", "hemTurn")).toContain("The finished measurements stay the same.");
    expect(effect("woven-shirt", "option", "buttonCount")).toContain("The cut shape stays the same.");
    expect(effect("jogger", "option", "drawcordLength")).toContain("The pattern pieces stay the same.");
    expect(effect("tank", "measurement", "shoulderWidth")).toContain("changes the body picture and the shoulder advice");
  });

  it("names no output family, file format or internal word", () => {
    for (const recipe of ["tee", "woven-shirt", "tank", "jogger", "hoodie"]) {
      for (const row of getRecipeFieldArtifactMatrix(recipe)) {
        expect(describeFieldEffect(row), `${recipe}/${row.inputKey}`).not.toMatch(/SVG|DXF|PDF|projector|nesting|POM|spec|views|invalidat|recomput/i);
      }
    }
  });
});
