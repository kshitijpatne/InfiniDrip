import { SKIRT_A_LINE_HEM_SWEEP_OPTION_ID, SKIRT_PENCIL_HEM_TAPER_OPTION_ID, SKIRT_GATHER_RATIO_OPTION_ID, SKIRT_CASING_DEPTH_OPTION_ID,
  SKIRT_BOX_PLEAT_COUNT_OPTION_ID, SKIRT_BOX_PLEAT_SPACING_OPTION_ID,
  SKIRT_TIER_COUNT_OPTION_ID, SKIRT_TIER_GATHER_RATIO_OPTION_ID,
  SKIRT_WRAP_OVERLAP_OPTION_ID, SKIRT_WRAP_FACING_WIDTH_OPTION_ID, SKIRT_CIRCLE_FULLNESS_OPTION_ID } from "./skirt";
import { describe, it, expect } from "vitest";
import { STANDARD_M } from "./measurements";
import { defaultGarmentOptions, type GarmentOptions } from "./options";
import { TEE, TEE_RAGLAN, FITTED, TANK, POLO, WOVEN_SHIRT, SKIRT, TROUSER, JEANS, SHORTS,
  CREWNECK, JOGGER, HOODIE, GARMENTS, garmentByName, garmentForConstruction,
  piecesForRecipeBlock, pomsForRecipeOptions, notchesForRecipeOptions, recipeA0OverflowEnabled, draftRecipeAtSize,
  draftRecipeReviewAtSize, gradeRecipeRun } from "./recipe";
import { raglanNecklineLength, raglanTeeGuidance, TEE_RAGLAN_GRAMMAR, TEE_RAGLAN_STITCHES } from "./tshirt-raglan";
import { TEE_SCOOP_NECK_DROP_OPTION_ID, TEE_V_NECK_DROP_OPTION_ID } from "./tshirt";
import { TEE_SELECTED_SIZE_NECKBAND_OUTPUT_OPTION, TEE_SELECTED_SIZE_VBAND_OUTPUT_OPTION, teeNeckbandTechPackOptions } from "./vneck-band-output";
import { dartIntake, dartOf } from "./dart";
import { rolePiece, blockPieces } from "./block";
import { edgeEnd, pieceEdge } from "./piece";
import { edgeLength } from "./piece";
import { derive } from "./measurements";
import { necklineEdge } from "./neckline";
import { garmentReport } from "../guidance/garment-check";
import { wovenShirtAllowances } from "./shirt";
import { teeNeckbandTemplateSvg, teeVNeckbandTemplateSvg } from "./tshirt";
import { exportSvg } from "../export/svg";
import { exportDxf } from "../export/dxf";
import { gradeRun } from "./grading";
import { stitchChecks } from "./stitch";
import { FITTED_PRINCESS_ENTRY_ID, FITTED_VNECK_ENTRY_ID } from "./fitted";
import {
  CREWNECK_DEFAULT_OPTIONS,
  CREWNECK_FIELDS,
  CREWNECK_OPTION_DEFINITIONS,
  CREWNECK_STABLE_KNIT_DEFAULT,
  CREWNECK_STYLES,
} from "./crewneck-contract";
import {
  CREWNECK_ALLOWANCES,
  CREWNECK_GRADE,
  CREWNECK_NOTCHES,
  CREWNECK_POMS,
  CREWNECK_SIZES,
  CREWNECK_TECH_PACK,
} from "./crewneck-tables";
import { CREWNECK_ROLE_ORDER } from "./crewneck";
import { crewneckBandMeasurements } from "./crewneck-components";
import { STRETCH_FABRICS } from "./ease";
import { CREWNECK as BARREL_CREWNECK, CREWNECK_STABLE_KNIT_DEFAULT as BARREL_STABLE_KNIT } from "./index";
import { JOGGER as BARREL_JOGGER } from "./index";
import { JOGGER_DEFAULT_OPTIONS, JOGGER_FIELDS, JOGGER_OPTION_DEFINITIONS, JOGGER_STYLES } from "./jogger-contract";
import { HOODIE_DEFAULT_OPTIONS, HOODIE_FIELDS, HOODIE_OPTION_DEFINITIONS, HOODIE_STYLES } from "./hoodie-contract";
import { HOODIE_ROLE_ORDER } from "./hoodie";
import { FITTED_CAP_SLEEVE_ENTRY_ID, FITTED_SCOOP_ENTRY_ID } from "./fitted";
import { DEFAULT_TROUSER_OPTIONS, TROUSER_CARGO_PROFILE_ROUTE_KEY } from "./trouser-contract";

describe("the garment registry", () => {
  it("fails closed on invalid R08 cargo geometry while retaining corrective notes", () => {
    const validOptions = { ...DEFAULT_TROUSER_OPTIONS, [TROUSER_CARGO_PROFILE_ROUTE_KEY]: 1 as const };
    const valid = draftRecipeReviewAtSize(TROUSER, STANDARD_M, 0, validOptions);
    expect(valid.block, JSON.stringify(valid.notes)).not.toBeNull();
    expect(valid.notes.some((note) => note.field?.startsWith("option-cargo"))).toBe(false);

    const invalid = draftRecipeReviewAtSize(TROUSER, STANDARD_M, 0, {
      ...validOptions, cargoPocketWidthCm: 100,
    });
    expect(invalid.block).toBeNull();
    expect(invalid.notes).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: "option-cargoPocketWidthCm", level: "warn" }),
    ]));
  });

  it("keeps default R08 digital geometry available across the Trouser XS–XL size run", () => {
    const options = { ...DEFAULT_TROUSER_OPTIONS, [TROUSER_CARGO_PROFILE_ROUTE_KEY]: 1 as const };
    const reviews = TROUSER.sizes.map(({ label, step }) => ({
      label,
      ...draftRecipeReviewAtSize(TROUSER, STANDARD_M, step, options),
    }));

    expect(reviews.map(({ label, block }) => [label, block !== null])).toEqual([
      ["XS", true], ["S", true], ["M", true], ["L", true], ["XL", true],
    ]);
    expect(reviews.flatMap(({ notes }) => notes)).toEqual([]);
  });

  it("lists every garment with a stable id and a display label", () => {
    expect(GARMENTS.map((g) => g.name)).toEqual(["tee", "fitted", "tank", "polo", "woven-shirt", "skirt", "trouser", "jeans", "shorts", "crewneck", "jogger", "hoodie"]);
    expect(GARMENTS.map((g) => g.label)).toEqual(["Tee", "Darted tee", "Tank", "Polo", "Woven shirt", "Skirt", "Trouser", "Jeans", "Shorts", "Crewneck sweatshirt", "Jogger", "Pullover hoodie"]);
  });

  it("looks a recipe up by name and falls back to the tee for an unknown one", () => {
    expect(garmentByName("fitted")).toBe(FITTED);
    expect(garmentByName("tee")).toBe(TEE);
    expect(garmentByName("polo")).toBe(POLO);
    expect(garmentByName("woven-shirt")).toBe(WOVEN_SHIRT);
    expect(garmentByName("trouser")).toBe(TROUSER);
    expect(garmentByName("jeans")).toBe(JEANS);
    expect(garmentByName("shorts")).toBe(SHORTS);
    expect(garmentByName("crewneck")).toBe(CREWNECK);
    expect(garmentByName("jogger")).toBe(JOGGER);
    expect(garmentByName("hoodie")).toBe(HOODIE);
    expect(garmentByName("kimono")).toBe(TEE);
  });

  it("registers the admitted Jeans draft with its own style, options, POMs, and XS–XL contract", () => {
    expect(JEANS.name).toBe("jeans");
    expect(JEANS.region).toBe("lower");
    expect(JEANS.styles).toEqual([{ name: "Relaxed straight mid-rise jeans", ranges: {} }]);
    expect(JEANS.styles).not.toEqual(TROUSER.styles);
    expect(JEANS.options?.map(({ id }) => id)).toContain("backPocketDrop");
    expect(JEANS.poms.length).toBeGreaterThan(0);
    expect(JEANS.sizes.map(({ label }) => label)).toEqual(["XS", "S", "M", "L", "XL"]);
    expect(JEANS.a0Overflow).toBe(true);
    expect(JEANS.tiledPdfLocalCoordinates).toBe(true);
    expect(garmentByName("jeans")).toBe(JEANS);

    const jeansBlock = JEANS.draft(STANDARD_M);
    const jeansPieces = blockPieces(jeansBlock);
    for (const piece of jeansPieces) {
      const rule = JEANS.notches.find(({ pieceName }) => pieceName === piece.name)!;
      expect(rule.notches.length, piece.name).toBeGreaterThan(0);
      expect(rule.notches.every(({ edgeName }) => piece.edges.some(({ name }) => name === edgeName)), piece.name).toBe(true);
      expect(piece.edges.some(({ name }) => name === rule.grainline.topEdge), piece.name).toBe(true);
      expect(piece.edges.some(({ name }) => name === rule.grainline.bottomEdge), piece.name).toBe(true);
    }
    expect(garmentReport(JEANS, STANDARD_M).ok).toBe(true);
  });
});

describe("recipe A0 overflow selection", () => {
  it("enables gathered K03 overflow while preserving sibling profiles and static opt-ins", () => {
    expect(recipeA0OverflowEnabled(SKIRT, {})).toBe(false);
    expect(notchesForRecipeOptions(SKIRT, {})).toBe(SKIRT.notches);
    expect(recipeA0OverflowEnabled(SKIRT, { [SKIRT_A_LINE_HEM_SWEEP_OPTION_ID]: 8 })).toBe(false);
    expect(recipeA0OverflowEnabled(SKIRT, { [SKIRT_PENCIL_HEM_TAPER_OPTION_ID]: 12 })).toBe(false);
    expect(recipeA0OverflowEnabled(SKIRT, {
      [SKIRT_GATHER_RATIO_OPTION_ID]: 1.5,
      [SKIRT_CASING_DEPTH_OPTION_ID]: 4,
    })).toBe(true);
    expect(recipeA0OverflowEnabled(TROUSER, {})).toBe(true);
    expect(recipeA0OverflowEnabled(JOGGER, {})).toBe(true);
    expect(recipeA0OverflowEnabled(SHORTS, {})).toBe(false);
  });
});

describe("Hoodie recipe activation (S1137)", () => {
  it("registers the existing adult P0 draft, options, views, and production contract", () => {
    expect(HOODIE.name).toBe("hoodie");
    expect(HOODIE.region).toBe("upper");
    expect(HOODIE_FIELDS).toEqual(["chest", "shoulderWidth", "bicep", "length", "armholeDepth", "sleeveLength", "ease"]);
    expect(HOODIE.fields).toEqual(HOODIE_FIELDS);
    expect(HOODIE.fields).not.toContain("neckDrop");
    expect(HOODIE.fields).not.toContain("neckWidthEase");
    expect(HOODIE_STYLES).toEqual([{ name: "Adult pullover hoodie P0", ranges: {} }]);
    expect(HOODIE.styles).toEqual(HOODIE_STYLES);
    expect(HOODIE.options).toEqual(HOODIE_OPTION_DEFINITIONS);
    expect(HOODIE_DEFAULT_OPTIONS.hoodHeight).toBe(32);
    expect(HOODIE.resolveOptionsForSize).toBeDefined();
    expect(HOODIE.a0Overflow).toBe(true);
    expect(HOODIE.tiledPdfLocalCoordinates).toBe(true);

    const drafted = HOODIE.draft(STANDARD_M);
    expect(Object.keys(drafted.roles)).toEqual([...HOODIE_ROLE_ORDER]);
    expect(HOODIE.guidance(drafted, STANDARD_M)).toEqual(expect.any(Array));
    expect(HOODIE.techPackForOptions?.({ ...HOODIE_DEFAULT_OPTIONS, hoodCasingWidth: 0 })
      .construction.join(" ")).toContain("not a cut length");
    expect(garmentByName("hoodie")).toBe(HOODIE);
  });
});

describe("recipe cut quantities", () => {
  it("expands only the declared F03 cut roles for marker and nesting geometry", () => {
    const options = defaultGarmentOptions(FITTED.options ?? [], FITTED_PRINCESS_ENTRY_ID);
    const block = FITTED.draft(STANDARD_M, options);
    const pieces = piecesForRecipeBlock(FITTED, block, options);
    expect(pieces.map((piece) => piece.name)).toEqual([
      "fitted front center", "fitted side front (cut 2 mirrored) (1 of 2)",
      "fitted side front (cut 2 mirrored) (2 of 2)", "back", "sleeve (1 of 2)", "sleeve (2 of 2)",
    ]);
    expect(pieces[1]!.edges).toEqual(pieces[2]!.edges);
    expect(pieces[4]!.edges).toEqual(pieces[5]!.edges);
    expect(piecesForRecipeBlock(FITTED, FITTED.draft(STANDARD_M)).map((piece) => piece.name))
      .toEqual(["fitted front", "back", "sleeve"]);
    const partialQuantities = piecesForRecipeBlock({ ...FITTED, pieceQuantitiesForOptions: () => ({ front: 1 }) },
      FITTED.draft(STANDARD_M));
    expect(partialQuantities.map((piece) => piece.name)).toEqual(["fitted front", "back", "sleeve"]);
    expect(piecesForRecipeBlock(TEE, TEE.draft(STANDARD_M)).map((piece) => piece.name))
      .toEqual(["front", "back", "sleeve"]);
  });

  it("rejects quantities that do not resolve to a present role and positive integer", () => {
    const block = FITTED.draft(STANDARD_M);
    expect(() => piecesForRecipeBlock({ ...FITTED, pieceQuantitiesForOptions: () => ({ ghost: 1 }) }, block))
      .toThrow('Declared cut quantity references missing role "ghost".');
    for (const quantity of [0, -1, 1.5, Number.NaN]) {
      expect(() => piecesForRecipeBlock({ ...FITTED, pieceQuantitiesForOptions: () => ({ front: quantity }) }, block))
        .toThrow('Cut quantity for role "front" must be a positive safe integer.');
    }
  });
});

describe("option-aware construction marks", () => {
  it("selects notch and grainline tables for the active Fitted panel topology", () => {
    const legacy = notchesForRecipeOptions(FITTED);
    expect(legacy.map(({ pieceName }) => pieceName)).toEqual(["fitted front", "back", "sleeve"]);

    const princessOptions = defaultGarmentOptions(FITTED.options ?? [], FITTED_PRINCESS_ENTRY_ID);
    const princess = notchesForRecipeOptions(FITTED, princessOptions);
    expect(princess.map(({ pieceName }) => pieceName)).toEqual([
      "fitted front center", "fitted side front (cut 2 mirrored)", "back", "sleeve",
    ]);
    expect(notchesForRecipeOptions(TEE)).toBe(TEE.notches);
  });
});

describe("T08 Raglan Tee construction variant", () => {
  it("keeps seven roots while resolving Tee construction to the correct digital recipe", () => {
    expect(GARMENTS.map((recipe) => recipe.name)).toEqual(expect.arrayContaining([
      "tee", "fitted", "tank", "polo", "woven-shirt", "skirt", "trouser",
    ]));
    expect(GARMENTS).not.toContain(TEE_RAGLAN);
    expect(garmentForConstruction("tee", "set-in")).toBe(TEE);
    expect(garmentForConstruction("tee", "raglan")).toBe(TEE_RAGLAN);
    expect(garmentForConstruction("polo", "raglan")).toBe(POLO);
    expect(TEE_RAGLAN.name).toBe("tee");
    expect(TEE_RAGLAN.label).toBe("Raglan Tee");
    expect(TEE_RAGLAN.grammar).toBe(TEE_RAGLAN_GRAMMAR);
    expect(TEE_RAGLAN.options?.map((option) => option.id)).not.toContain("teeVNeckDropCm");
    expect(TEE_RAGLAN.options?.map((option) => option.id)).not.toContain("teeScoopNeckDropCm");
  });

  it("drafts matched front and back Raglan seams with notches, POMs, and a digital neckline", () => {
    const block = TEE_RAGLAN.draft(STANDARD_M);
    const report = garmentReport(TEE_RAGLAN, STANDARD_M);
    expect(TEE_RAGLAN.guidance(block, STANDARD_M)).toEqual(raglanTeeGuidance(block, STANDARD_M));
    expect(TEE_RAGLAN.frontNeckline!(STANDARD_M)).toEqual(TEE_RAGLAN.backNeckline!(STANDARD_M));
    expect(blockPieces(block).map((piece) => piece.name)).toEqual(["front", "back", "sleeve"]);
    expect(report.checks.filter((check) => check.name.toLowerCase().includes("raglan")).every((check) => check.ok)).toBe(true);
    const sideToCuff = TEE_RAGLAN_STITCHES.find((stitch) => stitch.label.startsWith("Continuous side-to-cuff"))!;
    expect(sideToCuff.a.edges).toEqual([
      { piece: "front", edge: "side", reversed: true },
      { piece: "sleeve", edge: "sideLeft", reversed: true },
    ]);
    expect(sideToCuff.b.edges).toEqual([
      { piece: "sleeve", edge: "sideRight", reversed: true },
      { piece: "back", edge: "side" },
    ]);
    expect(report.checks.find((check) => check.name === sideToCuff.label)?.ok).toBe(true);
    expect(TEE_RAGLAN.notches.map((entry) => entry.pieceName)).toEqual(["front", "back", "sleeve"]);
    expect(TEE_RAGLAN.notches.flatMap((entry) => entry.notches).length).toBeGreaterThan(0);
    expect(TEE_RAGLAN.notches.find((entry) => entry.pieceName === "sleeve")?.notches)
      .toContainEqual({ edgeName: "backRaglan", t: 0.66 });
    expect(TEE_RAGLAN.poms).toHaveLength(9);
    expect(TEE_RAGLAN.poms.every((pom) => Number.isFinite(pom.measure(block)) && pom.measure(block) > 0)).toBe(true);
    expect(raglanNecklineLength(block)).toBeGreaterThan(0);
    expect(TEE_RAGLAN.techPack.construction.join(" ")).toContain("front body raglan seam");
    expect(TEE_RAGLAN.techPack.construction.join(" ")).toContain("short ends at center back");
    expect(TEE_RAGLAN.techPack.construction.join(" ")).toContain("side-to-cuff path in one continuous pass");
    expect(TEE_RAGLAN.techPack.construction.join(" ")).not.toMatch(/shoulder seam|set in|cap ease/i);
    expect(TEE_RAGLAN.techPack.bom.some((row) => row.placement === "Shoulder seams")).toBe(false);
    expect(TEE_RAGLAN.techPack.constructionNotice).toContain("no sewn sample");
    expect(TEE_RAGLAN.techPackForOptions?.({})).toEqual(TEE_RAGLAN.techPack);
    expect(TEE_RAGLAN.techPackForOptions?.({ teeScoopNeckDropCm: 2 })?.constructionNotice).toContain("crew-neck only");
    const neckband = teeNeckbandTemplateSvg(blockPieces(block), 85, 2.4);
    expect(neckband).toContain("<title>Raglan Tee neckband provisional cutting template</title>");
    expect(neckband).toContain("data-neckline-circumference-cm=");
    expect(neckband).toContain("both sleeve neckline edges");
    expect(neckband).toContain("data-neckband-anchor=\"center-back\"");
    expect(neckband).toContain("data-neckband-match=\"center-front\"");
    expect(neckband).not.toContain("data-quarter-notch");
    const neckbandCircumference = Number(neckband.match(/data-neckline-circumference-cm="([^"]+)"/)?.[1]);
    expect(neckbandCircumference).toBeCloseTo(raglanNecklineLength(block), 2);
    const notchMatches = [...neckband.matchAll(/data-neckband-match="([^"]+)" data-neckband-offset-cm="([^"]+)"/g)];
    const frontNeckline = edgeLength(pieceEdge(rolePiece(block, "front"), "neckline"));
    const backNeckline = edgeLength(pieceEdge(rolePiece(block, "back"), "neckline"));
    const sleeveNeckline = edgeLength(pieceEdge(rolePiece(block, "sleeve"), "neckline"));
    const expectedNotches = [
      ["back-raglan-1", backNeckline * 0.85],
      ["front-raglan-1", (backNeckline + sleeveNeckline) * 0.85],
      ["center-front", (backNeckline + sleeveNeckline + frontNeckline) * 0.85],
      ["front-raglan-2", (backNeckline + sleeveNeckline + 2 * frontNeckline) * 0.85],
      ["back-raglan-2", (backNeckline + sleeveNeckline + 2 * frontNeckline + sleeveNeckline) * 0.85],
    ] as const;
    expect(notchMatches.map((match) => match[1])).toEqual(expectedNotches.map(([name]) => name));
    notchMatches.forEach((match, index) => expect(Number(match[2])).toBeCloseTo(expectedNotches[index]![1], 3));
    const svg = exportSvg(blockPieces(block), TEE_RAGLAN.allowances!, TEE_RAGLAN.notches);
    expect(svg).toContain(">FRONT</text>");
    expect(svg).toContain(">BACK</text>");
    expect(svg).toContain(">SLEEVE</text>");
    const dxf = exportDxf(blockPieces(block), TEE_RAGLAN.allowances!);
    expect((dxf.match(/^POLYLINE$/gm) ?? []).length).toBe(6);
  });

  it("adds the inactive-neckline notice when the base Tech Pack has no construction notice", () => {
    const noNotice = TEE_RAGLAN.techPackForOptions!.call(
      {
        ...TEE_RAGLAN,
        techPack: { ...TEE_RAGLAN.techPack, constructionNotice: undefined },
      },
      { [TEE_SCOOP_NECK_DROP_OPTION_ID]: 2 },
    );

    expect(noNotice.constructionNotice).toMatch(/^ Raglan is crew-neck only;/);
  });

  it("redrafts the complete supported Tee size run with matching digital Raglan seams", () => {
    const run = gradeRun(STANDARD_M, TEE_RAGLAN.grade!, TEE_RAGLAN.sizes, TEE_RAGLAN.draft);
    expect(run.map((size) => size.label)).toEqual(TEE_RAGLAN.sizes.map((size) => size.label));
    for (const size of run) {
      expect(stitchChecks(size.block, size.block.stitches).every((check) => check.ok), size.label).toBe(true);
      expect(TEE_RAGLAN.poms.every((pom) => Number.isFinite(pom.measure(size.block))), size.label).toBe(true);
    }
  });

  it("reports invalid digital inputs and inactive Set-in neckline settings without clamping", () => {
    const shortSleeve = { ...STANDARD_M, sleeveLength: 2, armholeDepth: 40 };
    const block = TEE_RAGLAN.draft(shortSleeve);
    const guidance = raglanTeeGuidance(block, shortSleeve, { teeVNeckDropCm: 5 });
    expect(guidance.some((note) => note.field === "sleeveLength" && note.text.includes("Increase Sleeve length"))).toBe(true);
    expect(guidance.some((note) => note.field === "teeConstruction")).toBe(false);
    expect(guidance.every((note) => !note.text.includes("input was changed"))).toBe(true);
  });
});

describe("F02 waist-darted Fitted Tee Tech Pack", () => {
  it("adds a waist-dart sewing step only when the F02 entry options are active", () => {
    const f01 = FITTED.techPackForOptions!(FITTED.options!.slice(0, 3).reduce((values, option) => ({
      ...values, [option.id]: option.defaultValue,
    }), {}));
    const f02 = FITTED.techPackForOptions!({ waistDartWaistlineFromHps: 43, waistDartIntake: 2,
      waistDartLength: 10, waistDartPosition: 45 });
    const waistStep = "Sew the marked front waist dart by matching both legs to the apex; orient the sewn fold toward center front.";

    expect(f01).toBe(FITTED.techPack);
    expect(f01.construction).not.toContain(waistStep);
    expect(f02.construction).toContain(waistStep);
    expect(f02.construction.indexOf(waistStep)).toBe(f02.construction.indexOf("Sew the bust darts; press them toward the hem.") + 1);
  });
});

describe("F06 cap-sleeve Fitted Tee Tech Pack", () => {
  it("describes the short set-in sleeve and editable underarm taper only for F06", () => {
    const f06Options = defaultGarmentOptions(FITTED.options ?? [], FITTED_CAP_SLEEVE_ENTRY_ID);
    const f06 = FITTED.techPackForOptions!(f06Options);
    const f01 = FITTED.techPackForOptions!(defaultGarmentOptions(FITTED.options ?? [], "fitted-tee-digital-v1"));

    expect(f06Options.capSleeveUnderarmTrimCm).toBe(0.6);
    expect(f06.constructionNotice).toContain("cap is solved to the actual Fitted armhole");
    expect(f06.construction.some((step) => step.includes("short F06 sleeves flat"))).toBe(true);
    expect(f06.construction.join(" ")).toContain("taper each sleeve side by 0.6 cm from cap base to hem");
    expect(f06.constructionNotice).toContain("No sewn fit, comfort, wear, material, grading, or production result");
    expect(f01).toBe(FITTED.techPack);

    const invalid = FITTED.techPackForOptions!({ ...f06Options, capSleeveUnderarmTrimCm: 1.6 });
    expect(invalid.constructionNotice).toContain("unavailable while the underarm taper is invalid");
    expect(invalid.construction.join(" ")).not.toContain("taper each sleeve side by 1.6 cm");
  });
});

describe("F03 princess-seam fitted Tee pipeline", () => {
  const options = defaultGarmentOptions(FITTED.options ?? [], FITTED_PRINCESS_ENTRY_ID);

  it("redrafts every supported grade size with matched seams, explicit POMs, allowances and cut instructions", () => {
    const run = gradeRun(STANDARD_M, FITTED.grade, FITTED.sizes, FITTED.draft, options);
    expect(run.map((size) => size.label)).toEqual(FITTED.sizes.map((size) => size.label));
    for (const size of run) {
      expect(stitchChecks(size.block, size.block.stitches).every((check) => check.ok), size.label).toBe(true);
      expect(FITTED.checks(size.block, size.measurements).every((check) => check.ok), size.label).toBe(true);
      expect(FITTED.guidance(size.block, size.measurements, options).filter((note) => note.level === "warn"), size.label)
        .toEqual([]);
      expect(pomsForRecipeOptions(FITTED, options).every((pom) => Number.isFinite(pom.measure(size.block))), size.label)
        .toBe(true);
    }
    expect(pomsForRecipeOptions(FITTED, options).map((pom) => pom.label)).toContain("Modeled princess seam");
    expect(FITTED.allowances.byEdge).toMatchObject({ princessUpper: 1, princessLower: 1 });
    const techPack = FITTED.techPackForOptions!(options);
    expect(techPack.construction[0]).toContain("2 side-front pieces as a mirrored pair");
    expect(techPack.construction[0]).toContain("2 sleeves");
    expect(techPack.constructionNotice).toContain("physical fit");
  });
});

describe("Polo recipe pipeline", () => {
  it("is a loose polo with V2 collar controls, full POMs, and complete production data", () => {
    expect(POLO.styles.map((style) => style.name)).toEqual(["Low-ease polo", "Classic polo", "Relaxed polo", "Cropped polo", "Longline polo"]);
    expect(POLO.options?.map((option) => option.id)).toEqual([
      "buttonCount", "placketLength", "placketWidth", "standHeight", "collarLeafDepth",
      "standFrontRise", "collarPointExtension", "sideVentDepth", "backHemDrop",
    ]);
    expect(POLO.poms.map((pom) => pom.label)).toEqual(expect.arrayContaining([
      "Finished placket length", "Finished placket width", "Button spacing",
      "Finished collar stand height", "Finished pointed collar leaf", "Stand front rise",
      "Collar point extension", "Front side-vent depth", "Back side-vent depth", "Front body length (HPS–hem)",
      "Back body length (HPS–hem)", "Back hem drop",
    ]));
    expect(POLO.poms.filter((pom) => pom.label === "Body length (HPS–hem)")).toHaveLength(0);
    expect(POLO.techPack.bom.find((row) => row.material === "Buttons")?.qty).toBe("3");
    expect(POLO.techPack.construction.join(" ")).toContain("knit-compatible stabilizer");
    expect(POLO.techPack.construction.join(" ")).toContain("diagonal corners");
    expect(POLO.techPack.construction.join(" ")).toContain("open side vents");
    expect(POLO.techPack.construction.join(" ")).toContain("front and back body edges separately");
  });

  it("passes generic production checks across its real, nine-piece block", () => {
    const report = garmentReport(POLO, STANDARD_M);
    expect(report.ok).toBe(true);
    expect(blockPieces(POLO.draft(STANDARD_M))).toHaveLength(9);
    expect(report.checks.map((check) => check.name)).toContain("Notches + grainline on every piece");
  });

  it("reports level and unresolved hem instructions for the corresponding option values", () => {
    const level = POLO.techPackForOptions!({ sideVentDepth: 0, backHemDrop: 0 });
    expect(level.construction[level.construction.length - 1]).toContain("Hem the front and back body edges level with each other");

    const unresolved = POLO.techPackForOptions!({ backHemDrop: -1 });
    expect(unresolved.construction[unresolved.construction.length - 1]).toContain("Resolve the back-hem value before cutting");

    const unresolvedVent = POLO.techPackForOptions!({ sideVentDepth: -1 });
    expect(unresolvedVent.construction).toContain(
      "Resolve the side-vent value before cutting; do not assume an open or closed vent topology.",
    );
  });

  it("keeps the default three-button Tech Pack unchanged and follows a valid selected count", () => {
    const defaultOutput = POLO.techPackForOptions!({});
    const twoButtonOutput = POLO.techPackForOptions!({ buttonCount: 2 });
    const threeButtonOutput = POLO.techPackForOptions!({ buttonCount: 3 });
    const buttonRow = (pack: typeof POLO.techPack) => pack.bom.find((row) => row.material === "Buttons")!;

    expect(defaultOutput).toEqual(POLO.techPack);
    expect(threeButtonOutput).toEqual(POLO.techPack);
    expect(buttonRow(twoButtonOutput)).toMatchObject({ placement: "Front placket", qty: "2" });
    expect(twoButtonOutput.construction).toContain(
      "Make buttonholes and attach 2 buttons at the marked 3.5 cm centres.",
    );
    expect(buttonRow(threeButtonOutput)).toMatchObject({ placement: "Front placket", qty: "3" });
    expect(twoButtonOutput.construction.join(" ")).not.toContain("attach three buttons");
  });

  it("rejects invalid button counts when creating Polo Tech Pack output", () => {
    for (const buttonCount of [1, 4, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => POLO.techPackForOptions!({ buttonCount })).toThrow(RangeError);
    }
  });

  it("routes P07 to one zipper-finish piece, zipper POMs, and a zipper-only Tech Pack", () => {
    const options = {
      zipperClosureProfile: 1,
      buttonCount: 2,
      placketLength: 14,
      placketWidth: 3,
    };
    const drafted = POLO.draft(STANDARD_M, options);
    expect(Object.keys(drafted.roles)).toEqual([
      "front", "back", "sleeve", "zipperFinish",
      "outerStand", "innerStand", "upperCollar", "underCollar",
    ]);
    expect(drafted.roles.buttonPlacket).toBeUndefined();
    expect(drafted.roles.buttonholePlacket).toBeUndefined();
    expect(drafted.roles.zipperFinish?.name).toBe("zipper finish");
    expect(drafted.roles.zipperFinish?.marks?.map((mark) => mark.name)).toEqual(expect.arrayContaining([
      "zipperFinishAttachmentLeft", "zipperFinishAttachmentRight", "zipperFinishFold",
      "zipperTapeLeft", "zipperTapeRight", "zipperTopAnchor", "zipperBottomAnchor",
    ]));
    const frontMarks = drafted.roles.front?.marks ?? [];
    expect(frontMarks.map((mark) => mark.name)).toContain("centerFront");
    expect(frontMarks.map((mark) => mark.name)).toContain("placketBaseReinforcement");
    expect(frontMarks.map((mark) => mark.name)).not.toContain("zipperTopAnchor");
    expect(drafted.roles.front?.marks?.some((mark) => mark.name === "zipperBottomAnchor")).toBe(false);
    expect(drafted.roles.zipperFinish?.marks?.some((mark) => mark.kind === "button" || mark.kind === "buttonhole")).toBe(false);
    expect(stitchChecks(drafted, drafted.stitches).every((result) => result.ok)).toBe(true);

    const poms = pomsForRecipeOptions(POLO, options);
    expect(poms.map((pom) => pom.label)).toContain("Modeled zipper opening length");
    expect(poms.map((pom) => pom.label)).toContain("Finished zipper-placket width");
    expect(poms.map((pom) => pom.label)).not.toContain("Button spacing");
    expect(poms.find((pom) => pom.label === "Modeled zipper opening length")!.measure(drafted)).toBeCloseTo(14);
    expect(poms.find((pom) => pom.label === "Finished zipper-placket width")!.measure(drafted)).toBeCloseTo(3);
    const notches = notchesForRecipeOptions(POLO, options);
    expect(notches.map((entry) => entry.pieceName)).toContain("zipper finish");
    expect(notches.map((entry) => entry.pieceName)).not.toContain("button placket");
    expect(notches.map((entry) => entry.pieceName)).not.toContain("buttonhole placket");

    const techPack = POLO.techPackForOptions!(options);
    expect(techPack.bom.find((row) => row.material === "Zipper (type and material unspecified)"))
      .toMatchObject({ qty: "1 modeled closure; physical product unspecified" });
    expect(techPack.bom.some((row) => row.material === "Stretch sewing thread")).toBe(false);
    expect(techPack.bom.some((row) => row.material.includes("stabilizer"))).toBe(false);
    expect(techPack.construction.join(" ")).toContain("two diagonal lower clip lines and a reinforcement-box placement line");
    expect(techPack.construction.join(" ")).toContain("Finish and bar-tack the open side vents");
    expect(techPack.construction.join(" ")).toContain("Hem front and back body edges separately");
    expect(techPack.bom.find((row) => row.material === "Buttons")).toBeUndefined();
    expect(techPack.construction.join(" ")).toContain("No buttons or buttonholes");
    expect(techPack.measurementSpecNote).toContain("not a validated P07 grade");
    expect(techPack.constructionNotice).toContain("physical fit, dimensions, comfort, wear");
    expect(() => POLO.techPackForOptions!({ ...options, placketLength: 14.25 })).toThrow(/0.5 cm increments/);
    expect(() => POLO.techPackForOptions!({ ...options, placketWidth: Number.NaN })).toThrow(/2–4 cm/);

    const levelNoVent = POLO.techPackForOptions!({
      ...options,
      sideVentDepth: 0,
      backHemDrop: 0,
    });
    expect(levelNoVent.construction.join(" ")).toContain("close the side and underarm seams continuously");
    expect(levelNoVent.construction.join(" ")).toContain("Hem the front and back body edges level with each other");
    expect(levelNoVent.construction.join(" ")).not.toContain("open side vents");
    const unresolved = POLO.techPackForOptions!({
      ...options,
      sideVentDepth: 0.25,
      backHemDrop: 0.25,
    });
    expect(unresolved.construction.join(" ")).toContain("Resolve the side-vent value before cutting");
    expect(unresolved.construction.join(" ")).toContain("Resolve the back-hem value before cutting");
  });

});

describe("Jeans recipe review", () => {
  it("routes the digital draft and guidance notes through the recipe review contract", () => {
    const review = JEANS.draftReview!(STANDARD_M);
    expect(review.block).not.toBeNull();
    expect(blockPieces(review.block!)).toHaveLength(blockPieces(JEANS.draft(STANDARD_M)).length);
    expect(review.notes).toEqual([]);
  });
});

describe("recipe-owned selected-size drafting", () => {
  it("drafts a registered Tank block at the requested size step", () => {
    const selected = draftRecipeAtSize(TANK, STANDARD_M, 1);
    expect(blockPieces(selected)).toHaveLength(blockPieces(TANK.draft(STANDARD_M)).length);
  });

  it("keeps the legacy POM fallback and fitted base POM selection", () => {
    expect(pomsForRecipeOptions(TANK)).toBe(TANK.poms);
    expect(pomsForRecipeOptions(FITTED)).toBe(FITTED.poms);
  });
});

describe("Tank fabric tech-pack selection", () => {
  it("selects woven construction steps and preserves the knit pack", () => {
    const woven = TANK.techPackForFabric!({ name: "Cotton woven", family: "woven", stretchPercent: 0 });
    const knit = TANK.techPackForFabric!({ name: "Cotton jersey", family: "knit", stretchPercent: 25 });
    expect(woven.construction).toContain("Bind the neckline and both armholes with self-fabric binding.");
    expect(knit).toEqual(TANK.techPack);
  });
});

describe("Skirt side-opening tech pack", () => {
  it("specifies one continuous side zipper and removes the old hook closure", () => {
    const zipper = SKIRT.techPack.bom.find((row) => row.material === "Invisible zip");
    expect(zipper).toEqual({
      material: "Invisible zip",
      placement: "One side seam, waistband top to hip",
      qty: "1",
    });
    expect(SKIRT.techPack.bom.some((row) => /button|hook|bar/i.test(row.material))).toBe(false);
    expect(SKIRT.techPack.construction).toEqual([
      "Overlock the exposed raw edges of the panels and waistband pieces.",
      "Join each waistband to its matching front or back panel waist edge, matching the center fold and side endpoint.",
      "Install one invisible zipper in a side opening, continuing from the waistband top through the upper skirt side seam to the hip notch.",
      "Sew the opposite side seam from waistband to hem; close the zipper-side seam from the hip notch to the hem and secure the zipper end.",
      "Turn up and hem the skirt.",
    ]);
  });
});

describe("recipes are self-describing", () => {
  it("each drafts a block of named pieces (two or more)", () => {
    for (const g of GARMENTS) {
      const pieces = blockPieces(g.draft(STANDARD_M));
      expect(pieces.length).toBeGreaterThanOrEqual(2);
      expect(pieces.every((p) => p.name.length > 0)).toBe(true);
    }
  });

  it("each declares notches for every piece it drafts", () => {
    for (const g of GARMENTS) {
      const missing = blockPieces(g.draft(STANDARD_M)).map((piece) => piece.name)
        .filter((pieceName) => !g.notches.some((notch) => notch.pieceName === pieceName));
      expect(missing, g.name).toEqual([]);
    }
  });

  it("carries tech-pack scaffolding — a BOM and construction steps — for every garment", () => {
    for (const g of GARMENTS) {
      expect(g.techPack.bom.length).toBeGreaterThan(0);
      expect(g.techPack.construction.length).toBeGreaterThan(0);
      expect(g.techPack.bom.every((r) => r.material && r.placement && r.qty)).toBe(true);
    }
  });

  it("gives every garment a sewability-check function and a size metric", () => {
    // The tee is undarted (no dart-leg check); the fitted is darted (has one).
    // Phase A2: the seam/cap facts now come from stitches (declared on the
    // block) plus recipe.checks for whatever isn't a stitch (a hem square to
    // the fold). garmentReport is where production combines the two — read
    // from there, not from recipe.checks alone, which only has the panel half.
    expect(dartOf(rolePiece(TEE.draft(STANDARD_M), "front"))).toBeNull();
    const teeChecks = garmentReport(TEE, STANDARD_M).checks.map((c) => c.name);
    expect(teeChecks).toContain("Side seam (front ↔ back)");
    expect(teeChecks).toContain("Hem square to the fold"); // trued hem
    expect(teeChecks).not.toContain("Dart legs equal");

    expect(dartOf(rolePiece(FITTED.draft(STANDARD_M), "front"))).not.toBeNull();
    const fittedChecks = garmentReport(FITTED, STANDARD_M).checks.map((c) => c.name);
    expect(fittedChecks).toContain("Dart legs equal");
    expect(fittedChecks).toContain("Side seam trued in closed reference");
    expect(fittedChecks).toContain("Bust dart closed before trueing");
    expect(fittedChecks).toContain("Hem level in dart-closed reference");
    expect(fittedChecks).toContain("Hem square to fold (dart-closed reference)");

    expect(typeof TEE.sizeMetric(TEE.draft(STANDARD_M))).toBe("number");
  });
});

describe("recipe callbacks", () => {
  it("keeps every registered recipe's current draft and presentation callbacks callable", () => {
    for (const recipe of GARMENTS) {
      const options = defaultGarmentOptions(recipe.options ?? []);
      const block = recipe.draft(STANDARD_M, options);
      expect(recipe.checks(block, STANDARD_M)).toBeInstanceOf(Array);
      expect(recipe.guidance(block, STANDARD_M, options)).toBeInstanceOf(Array);
      expect(recipe.sizeMetric(block)).toBeGreaterThan(0);
      expect(recipe.techPackForOptions?.(options) ?? recipe.techPack).toBeTruthy();
      recipe.frontNeckline?.(STANDARD_M);
      recipe.backNeckline?.(STANDARD_M);
      recipe.strapWidth?.(STANDARD_M);
      recipe.techPackForFabric?.({ name: "Cotton woven", family: "woven", stretchPercent: 0 });
      recipe.techPackForFabric?.({ name: "Cotton jersey", family: "knit", stretchPercent: 25 });
    }
  });

  it("applies an optional Tee chest ease to the bodice while retaining shared sleeve ease", () => {
    const inherited = TEE.draft(STANDARD_M);
    expect(TEE.draft(STANDARD_M, {})).toEqual(inherited);
    const independent = TEE.draft(STANDARD_M, { chestEase: 8 });
    const inheritedFrontSide = pieceEdge(rolePiece(inherited, "front"), "side");
    const independentFrontSide = pieceEdge(rolePiece(independent, "front"), "side");
    expect(inheritedFrontSide.kind).toBe("line");
    expect(independentFrontSide.kind).toBe("line");
    if (inheritedFrontSide.kind !== "line" || independentFrontSide.kind !== "line") return;
    expect(inheritedFrontSide.start.x).toBeCloseTo(27.5);
    expect(independentFrontSide.start.x).toBeCloseTo(27);
    expect(edgeLength(pieceEdge(rolePiece(independent, "sleeve"), "hem")))
      .toBeCloseTo(edgeLength(pieceEdge(rolePiece(inherited, "sleeve"), "hem")));
  });

  it("drafts an option-driven V front with a crew back and matching preview parameters", () => {
    const options = { [TEE_V_NECK_DROP_OPTION_ID]: 6.5 };
    const block = TEE.draft(STANDARD_M, options);
    const crewBlock = TEE.draft(STANDARD_M, {});
    const front = pieceEdge(rolePiece(block, "front"), "neckline");
    const back = pieceEdge(rolePiece(block, "back"), "neckline");
    const crewFront = pieceEdge(rolePiece(crewBlock, "front"), "neckline");
    const declaredFront = TEE.frontNeckline!(STANDARD_M, options);
    const declaredBack = TEE.backNeckline!(STANDARD_M);

    expect(front.kind).toBe("line");
    expect(back.kind).toBe("curve");
    expect(crewFront.kind).toBe("curve");
    expect(declaredFront).toEqual({ shape: "v", widthEase: 0, frontDrop: 6.5 });
    expect(declaredBack).toEqual({ shape: "crew", widthEase: 0, frontDrop: 0 });
  });

  it("drafts an option-driven rounded Scoop front with a crew back and matching output seamline", () => {
    const options = { [TEE_SCOOP_NECK_DROP_OPTION_ID]: 5 };
    const block = TEE.draft(STANDARD_M, options);
    const crewBlock = TEE.draft(STANDARD_M, {});
    const front = pieceEdge(rolePiece(block, "front"), "neckline");
    const back = pieceEdge(rolePiece(block, "back"), "neckline");
    const crewFront = pieceEdge(rolePiece(crewBlock, "front"), "neckline");

    expect(front.kind).toBe("curve");
    expect(back.kind).toBe("curve");
    expect(crewFront.kind).toBe("curve");
    expect(edgeLength(front)).toBeGreaterThan(edgeLength(crewFront));
    expect(TEE.frontNeckline!(STANDARD_M, options)).toEqual({ shape: "scoop", widthEase: 0, frontDrop: 5 });
    expect(TEE.backNeckline!(STANDARD_M)).toEqual({ shape: "crew", widthEase: 0, frontDrop: 0 });
  });

  it("keeps crew output unchanged and supplies a V-specific neckband BOM and construction summary", () => {
    const crew = TEE.techPackForOptions!({});
    const vNeckOptions = {
      [TEE_V_NECK_DROP_OPTION_ID]: 5,
      teeNeckbandLengthPercent: 85,
      teeNeckbandFinishedWidthCm: 2.4,
      teeVNecklineCircumferenceCm: 40,
      teeVNeckbandTargetLengthCm: 34,
      [TEE_SELECTED_SIZE_VBAND_OUTPUT_OPTION]: 1,
    };
    const wholeRunVNeck = TEE.techPackForOptions!({ [TEE_V_NECK_DROP_OPTION_ID]: 5 });
    const vNeck = TEE.techPackForOptions!(vNeckOptions);

    expect(crew).toBe(TEE.techPack);
    expect(crew.bom.some((row) => row.placement === "Neckband")).toBe(true);
    expect(crew.construction.some((step) => step.startsWith("Attach the neckband"))).toBe(true);
    expect(wholeRunVNeck.constructionNotice).toContain("whole-run Tech Packs do not include graded-size V-band");
    expect(wholeRunVNeck.bom.some((row) => row.placement === "Provisional V-neck band")).toBe(false);
    expect(wholeRunVNeck.construction.join(" ")).not.toContain("V-band settings:");
    expect(vNeck.constructionNotice).toContain("Provisional digital V-band construction");
    expect(vNeck.bom.some((row) => row.placement === "Neckband")).toBe(false);
    expect(vNeck.bom).toContainEqual({
      material: "User-selected band material",
      placement: "Provisional V-neck band",
      qty: "1 strip; see selected-size V-band SVG",
    });
    expect(vNeck.construction).toContain("Mark and staystitch the front V point; clip to, but not through, the point stitching.");
    expect(vNeck.construction).toContain("Match the band center-front to the garment V point, then align shoulder and center-back registration notches.");
    expect(vNeck.construction.some((step) => step.startsWith("V-band settings: Measured selected-size body neckline 40.0 cm; selected band target 34.0 cm at 85%"))).toBe(true);
    expect(vNeck.construction.join(" ")).toContain("Finished width 2.4 cm");
    expect(vNeck.construction.join(" ")).toContain("no graded-size band output is supplied");
  });

  it("adds selected-size V-band instructions to F04 without losing its bust-dart construction", () => {
    const vNeckDrop = { [TEE_V_NECK_DROP_OPTION_ID]: 5 };
    const wholeRun = FITTED.techPackForOptions!(vNeckDrop);
    const selectedSize = FITTED.techPackForOptions!({
      ...vNeckDrop,
      teeNeckbandLengthPercent: 85,
      teeNeckbandFinishedWidthCm: 2.4,
      teeVNecklineCircumferenceCm: 40,
      teeVNeckbandTargetLengthCm: 34,
      [TEE_SELECTED_SIZE_VBAND_OUTPUT_OPTION]: 1,
    });
    const invalidSettings = FITTED.techPackForOptions!({
      ...vNeckDrop,
      teeNeckbandLengthPercent: 74,
      [TEE_SELECTED_SIZE_VBAND_OUTPUT_OPTION]: 1,
    });
    const fittedBlock = FITTED.draft(STANDARD_M, { ...vNeckDrop, dartIntake: 4,
      bustApexHorizontal: 55, bustApexVertical: 28 });
    const fittedPieces = blockPieces(fittedBlock);
    const svg = teeVNeckbandTemplateSvg(fittedPieces, 85, 2.4, "Fitted Tee");

    expect(FITTED.techPackForOptions!({})).toBe(FITTED.techPack);
    expect(wholeRun.constructionNotice).toContain("whole-run Tech Packs do not include graded-size V-band");
    expect(wholeRun.bom.some((row) => row.placement === "Provisional V-neck band")).toBe(false);
    expect(wholeRun.construction.join(" ")).toContain("Sew the bust darts; press them toward the hem.");
    expect(wholeRun.construction.join(" ")).not.toContain("V-band settings:");
    expect(selectedSize.constructionNotice).toContain("Provisional digital V-band construction");
    expect(selectedSize.construction.join(" ")).toContain("Sew the bust darts; press them toward the hem.");
    expect(selectedSize.construction.join(" ")).toContain("V-band settings: Measured selected-size body neckline");
    const fittedBandBom = selectedSize.bom.find((row) => row.placement === "Provisional V-neck band");
    expect(fittedBandBom?.qty).toBe("1 strip");
    expect(selectedSize.construction.join(" ")).toContain("separate selected-size band SVG");
    expect(invalidSettings.constructionNotice).toContain("Fitted Tee band settings");
    expect(invalidSettings.bom.some((row) => row.placement === "Provisional V-neck band")).toBe(false);
    expect(svg).toContain("Fitted Tee V-neck band provisional cutting template");
    expect(svg).toContain("Fitted Tee V-NECK BAND");
    expect(fittedPieces.some((piece) => piece.name === "fitted front")).toBe(true);
    expect(FITTED_VNECK_ENTRY_ID).toBe("fitted-vneck-tee-digital-v1");
  });

  it("adds selected-size rectangle neckband instructions to F05 without graded output claims", () => {
    const scoopOptions = {
      [TEE_SCOOP_NECK_DROP_OPTION_ID]: 5,
      dartIntake: 4,
      bustApexHorizontal: 55,
      bustApexVertical: 28,
    };
    const fittedBlock = FITTED.draft(STANDARD_M, scoopOptions);
    const bandOptions = teeNeckbandTechPackOptions(
      scoopOptions,
      blockPieces(fittedBlock),
      { lengthPercent: 84, finishedWidthCm: 2.4 },
      "Fitted Scoop-neck Tee",
    );
    const wholeRun = FITTED.techPackForOptions!(scoopOptions);
    const selectedSize = FITTED.techPackForOptions!(bandOptions);
    const invalidSettings = FITTED.techPackForOptions!({
      ...bandOptions,
      teeNeckbandFinishedWidthCm: 1.45,
    });
    const selectedDefaultsWithoutGeometryMetadata = FITTED.techPackForOptions!({
      ...scoopOptions,
      [TEE_SELECTED_SIZE_NECKBAND_OUTPUT_OPTION]: 1,
    });
    const conflict = FITTED.techPackForOptions!({
      ...scoopOptions,
      [TEE_V_NECK_DROP_OPTION_ID]: 6,
    });

    expect(FITTED_SCOOP_ENTRY_ID).toBe("fitted-scoop-tee-digital-v1");
    expect(bandOptions).toMatchObject({
      teeNeckbandLengthPercent: 84,
      teeNeckbandFinishedWidthCm: 2.4,
      [TEE_SELECTED_SIZE_NECKBAND_OUTPUT_OPTION]: 1,
    });
    expect(bandOptions.teeNecklineCircumferenceCm).toBeGreaterThan(0);
    expect(wholeRun.constructionNotice).toContain("whole-run Tech Packs do not include graded-size neckband");
    expect(wholeRun.bom.some((row) => row.placement === "Neckband")).toBe(false);
    expect(wholeRun.construction.some((step) => step.startsWith("Attach the neckband"))).toBe(false);
    expect(selectedSize.constructionNotice).toContain("Provisional digital Scoop neckband construction");
    expect(selectedSize.construction.join(" ")).toContain("Sew the bust darts; press them toward the hem.");
    expect(selectedSize.construction.join(" ")).toContain("Measured selected-size body neckline");
    expect(selectedSize.construction.join(" ")).toContain("follow the separate selected-size neckband SVG");
    expect(selectedSize.construction.join(" ")).toContain("no graded-size band output is supplied");
    expect(selectedSize.bom.find((row) => row.placement === "Provisional Scoop neckband")?.qty)
      .toBe("1 strip");
    expect(invalidSettings.constructionNotice).toContain("length or finished-width setting is invalid");
    expect(invalidSettings.bom.some((row) => row.placement === "Provisional Scoop neckband")).toBe(false);
    expect(invalidSettings.construction.some((step) => step.startsWith("Attach the band"))).toBe(false);
    expect(selectedDefaultsWithoutGeometryMetadata.construction.join(" "))
      .toContain("Selected band target 75% of the measured neckline");
    expect(selectedDefaultsWithoutGeometryMetadata.construction.join(" ")).toContain("Finished width 2.0 cm");
    expect(conflict.constructionNotice).toContain("Both V and Scoop neckline options are active");
    expect(conflict.bom.some((row) => row.placement === "Neckband")).toBe(false);
  });

  it("rejects selected-size Fitted Scoop neckband metadata when neckline geometry is zero", () => {
    const zeroNeckline = {
      kind: "line" as const,
      name: "neckline",
      start: { x: 0, y: 0 },
      end: { x: 0, y: 0 },
    };
    expect(() => teeNeckbandTechPackOptions(
      {},
      [
        { name: "front", onFold: true, edges: [zeroNeckline] },
        { name: "back", onFold: true, edges: [zeroNeckline] },
      ],
      { lengthPercent: 84, finishedWidthCm: 2.4 },
      "Fitted Scoop-neck Tee",
    )).toThrow("The selected Fitted Scoop-neck Tee neckline geometry is not usable for a neckband Tech Pack.");
  });

  it("uses default V band parameters when omitted and withholds band steps for invalid settings", () => {
    const defaults = TEE.techPackForOptions!({
      [TEE_V_NECK_DROP_OPTION_ID]: 5,
      [TEE_SELECTED_SIZE_VBAND_OUTPUT_OPTION]: 1,
    });
    expect(defaults.bom.some((row) => row.placement === "Provisional V-neck band")).toBe(true);
    expect(defaults.construction.join(" ")).toContain("Selected band target 75% of the measured neckline");
    expect(defaults.construction.join(" ")).toContain("Finished width 2.0 cm");

    const invalidSettings: Readonly<Record<string, number>>[] = [
      { teeNeckbandLengthPercent: Number.NaN },
      { teeNeckbandLengthPercent: 74 },
      { teeNeckbandLengthPercent: 91 },
      { teeNeckbandLengthPercent: 75.5 },
      { teeNeckbandFinishedWidthCm: Number.NaN },
      { teeNeckbandFinishedWidthCm: 1.4 },
      { teeNeckbandFinishedWidthCm: 3.1 },
      { teeNeckbandFinishedWidthCm: 2.05 },
    ];
    for (const settings of invalidSettings) {
      const invalid = TEE.techPackForOptions!({
        [TEE_V_NECK_DROP_OPTION_ID]: 5,
        [TEE_SELECTED_SIZE_VBAND_OUTPUT_OPTION]: 1,
        ...settings,
      });
      expect(invalid.constructionNotice).toContain("unavailable while its length or finished-width setting is invalid");
      expect(invalid.bom.some((row) => row.placement === "Provisional V-neck band")).toBe(false);
      expect(invalid.construction.some((step) => step.startsWith("Attach the neckband"))).toBe(false);
    }
  });

  it("keeps the provisional rounded-loop output for Scoop and explicitly withholds it on an option conflict", () => {
    const scoop = TEE.techPackForOptions!({ [TEE_SCOOP_NECK_DROP_OPTION_ID]: 5 });
    const conflictOptions = {
      [TEE_SCOOP_NECK_DROP_OPTION_ID]: 5,
      [TEE_V_NECK_DROP_OPTION_ID]: 6,
    };
    const conflict = TEE.techPackForOptions!(conflictOptions);

    expect(scoop).toBe(TEE.techPack);
    expect(scoop.bom.some((row) => row.placement === "Neckband")).toBe(true);
    expect(scoop.construction.some((step) => step.startsWith("Attach the neckband"))).toBe(true);
    expect(TEE.frontNeckline!(STANDARD_M, conflictOptions)).toEqual({ shape: "crew", widthEase: 0, frontDrop: 0 });
    expect(conflict.constructionNotice).toContain("Both V and Scoop neckline options are active");
    expect(conflict.bom.some((row) => row.placement === "Neckband")).toBe(false);
    expect(conflict.construction.some((step) => step.startsWith("Attach the neckband"))).toBe(false);
  });
});

describe("Woven shirt recipe integration", () => {
  it("declares the full woven measurement and design-control contract", () => {
    expect(WOVEN_SHIRT.fields).toEqual([
      "neck", "chest", "shoulderWidth", "bicep", "length", "armholeDepth",
      "sleeveLength", "waist", "hip", "hipDepth", "ease",
    ]);
    expect(WOVEN_SHIRT.options?.map((option) => option.id)).toEqual([
      "neckEase", "buttonCount", "buttonSpacing", "frontOverlap", "placketWidth",
      "standHeight", "collarLeafDepth", "campCollarDepth", "bandCollarHeight", "yokeDepth", "pocketWidth", "pocketHeight",
      "sleeveBandDepth", "sideVentDepth", "hemTurn", "shoulderExtension", "shoulderDrop", "boxySideProfile",
      "bustDartIntakeCm", "bustDartTargetAcrossFrontPercent", "bustDartTargetFromUnderarmToHemPercent",
    ]);
  });

  it("keeps the selected button count in the tech pack", () => {
    const six = WOVEN_SHIRT.techPackForOptions!({ buttonCount: 6 });
    const seven = WOVEN_SHIRT.techPackForOptions!({ buttonCount: 7 });
    const defaults = WOVEN_SHIRT.techPackForOptions!({});
    expect(six.bom.find((row) => row.material === "Buttons")?.qty).toBe("6 front + 1 stand");
    expect(seven.bom.find((row) => row.material === "Buttons")?.qty).toBe("7 front + 1 stand");
    expect(defaults.bom.find((row) => row.material === "Buttons")?.qty).toBe("7 front + 1 stand");
  });

  it("uses W06-only POMs and standless construction/BOM wording", () => {
    const options = { campCollarDepth: 6, buttonCount: 6 };
    const block = WOVEN_SHIRT.draft(STANDARD_M, options);
    const pack = WOVEN_SHIRT.techPackForOptions!(options);
    const poms = pomsForRecipeOptions(WOVEN_SHIRT, options);
    const campDepth = poms.find((pom) => pom.label === "Camp collar depth (modeled)")!;

    expect(poms).not.toBe(WOVEN_SHIRT.poms);
    expect(campDepth.measure(block)).toBe(6);
    expect(pack.bom.find((row) => row.material === "Buttons"))
      .toMatchObject({ placement: "Front placket", qty: "6 front" });
    expect(pack.bom.find((row) => row.material === "Fusible interfacing")?.placement)
      .toBe("Collar & front plackets");
    expect(pack.construction.join(" ")).toContain("W06 has no stand button");
    expect(pack.construction.join(" ")).toContain("attach both collar layers directly into the front/back-yoke neckline seam");
    expect(pack.construction.join(" ")).not.toContain("collar stand");
    expect(pack.construction.join(" ")).not.toContain("inner stand");
    expect(pomsForRecipeOptions(WOVEN_SHIRT, {}).some((pom) => pom.label === "Camp collar depth (modeled)"))
      .toBe(false);
  });

  it("uses W07 band-only POMs, notches, BOM quantities, and construction wording", () => {
    const options = { bandCollarHeight: 2.5, buttonCount: 7 };
    const block = WOVEN_SHIRT.draft(STANDARD_M, options);
    const poms = pomsForRecipeOptions(WOVEN_SHIRT, options);
    const bandHeight = poms.find((pom) => pom.label === "Finished collar-band height (modeled)")!;
    const rules = notchesForRecipeOptions(WOVEN_SHIRT, options);
    const pack = WOVEN_SHIRT.techPackForOptions!(options);
    const pieceNames = new Set(blockPieces(block).map((piece) => piece.name));

    expect(bandHeight.measure(block)).toBe(2.5);
    expect(rules.map((rule) => rule.pieceName)).toContain("outer woven collar band");
    expect(rules.map((rule) => rule.pieceName)).toContain("inner woven collar band");
    expect(rules.every((rule) => pieceNames.has(rule.pieceName))).toBe(true);
    expect(rules.map((rule) => rule.pieceName)).not.toContain("upper pointed woven collar");
    expect(rules.map((rule) => rule.pieceName)).not.toContain("under pointed woven collar");
    expect(garmentReport(WOVEN_SHIRT, STANDARD_M, options).checks.find((check) =>
      check.name === "Notches + grainline on every piece")).toMatchObject({ ok: true });
    expect(pack.bom.find((row) => row.material === "Buttons"))
      .toMatchObject({ placement: "Front placket", qty: "7 front" });
    expect(pack.bom.find((row) => row.material === "Fusible interfacing")?.placement)
      .toBe("Collar band & front plackets");
    expect(pack.construction.join(" ")).toContain("W07 has no collar-band button or buttonhole");
    expect(pack.construction.join(" ")).toContain("outer and inner band layers");
    expect(pack.construction.join(" ")).not.toContain("pointed collar");
    expect(pomsForRecipeOptions(WOVEN_SHIRT, {}).some((pom) => pom.label === "Finished collar-band height (modeled)"))
      .toBe(false);
  });

  it("keeps W08 dart geometry, checks, notches, POMs and sewing guidance synchronized", () => {
    const options = {
      bustDartIntakeCm: 4,
      bustDartTargetAcrossFrontPercent: 55,
      bustDartTargetFromUnderarmToHemPercent: 28,
    };
    const block = WOVEN_SHIRT.draft(STANDARD_M, options);
    const front = rolePiece(block, "front");
    const poms = pomsForRecipeOptions(WOVEN_SHIRT, options);
    const dartPom = poms.find((pom) => pom.label === "Bust dart intake (modeled)");
    const rules = notchesForRecipeOptions(WOVEN_SHIRT, options);
    const frontRule = rules.find((rule) => rule.pieceName === front.name);
    const pack = WOVEN_SHIRT.techPackForOptions!(options);
    const report = garmentReport(WOVEN_SHIRT, STANDARD_M, options);

    expect(dartOf(front)).not.toBeNull();
    expect(dartIntake(front)).toBeCloseTo(4, 8);
    expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
    expect(dartPom?.measure(block)).toBeCloseTo(4, 8);
    expect(frontRule?.notches.map(({ edgeName }) => edgeName)).toEqual(expect.arrayContaining([
      "bustDartUpper", "bustDartLower",
    ]));
    expect(report.checks.find((check) => check.name === "Notches + grainline on every piece"))
      .toMatchObject({ ok: true });
    expect(pack.construction.join(" ")).toContain("marked side bust-dart legs together");
    expect(pack.construction.join(" ")).toContain("not a physical fit standard");

    // The size run is software-generated geometry evidence only; this does not validate grading.
    const sizeRun = gradeRecipeRun(WOVEN_SHIRT, STANDARD_M, undefined, options);
    expect(sizeRun.length).toBeGreaterThan(1);
    expect(sizeRun.every((size) => dartOf(rolePiece(size.block, "front")) !== null)).toBe(true);
  });

  it("uses construction marks that match the fail-closed W08 front topology", () => {
    const options = {
      bustDartIntakeCm: 4,
      bustDartTargetAcrossFrontPercent: 80,
      bustDartTargetFromUnderarmToHemPercent: 28,
    };
    const block = WOVEN_SHIRT.draft(STANDARD_M, options);

    expect(dartOf(rolePiece(block, "front"))).toBeNull();
    expect(notchesForRecipeOptions(WOVEN_SHIRT, options, block)).toBe(WOVEN_SHIRT.notches);
    expect(notchesForRecipeOptions(WOVEN_SHIRT, options)).not.toBe(WOVEN_SHIRT.notches);
  });

  it("selects notch and grainline tables that match each Woven collar topology", () => {
    const markCheck = (options: GarmentOptions = {}) =>
      garmentReport(WOVEN_SHIRT, STANDARD_M, options).checks.find((check) =>
        check.name === "Notches + grainline on every piece");

    const standardBlock = WOVEN_SHIRT.draft(STANDARD_M, {});
    const standardPieceNames = new Set(blockPieces(standardBlock).map(({ name }) => name));
    const standardRules = notchesForRecipeOptions(WOVEN_SHIRT, {});
    expect(standardRules).toBe(WOVEN_SHIRT.notches);
    expect(standardRules.every(({ pieceName }) => standardPieceNames.has(pieceName))).toBe(true);
    expect(standardRules.map(({ pieceName }) => pieceName)).toContain("upper pointed woven collar");
    expect(standardRules.map(({ pieceName }) => pieceName)).not.toContain("upper camp collar");
    expect(standardRules.map(({ pieceName }) => pieceName)).not.toContain("under camp collar");

    for (const depth of [4, 6, 8]) {
      const options = { campCollarDepth: depth };
      const block = WOVEN_SHIRT.draft(STANDARD_M, options);
      const rules = notchesForRecipeOptions(WOVEN_SHIRT, options);
      const pieceNames = new Set(blockPieces(block).map(({ name }) => name));
      expect(rules.every(({ pieceName }) => pieceNames.has(pieceName))).toBe(true);
      expect(rules.map(({ pieceName }) => pieceName)).toContain("upper camp collar");
      expect(rules.map(({ pieceName }) => pieceName)).toContain("under camp collar");
      expect(rules.map(({ pieceName }) => pieceName)).not.toContain("outer woven stand");
      expect(rules.map(({ pieceName }) => pieceName)).not.toContain("upper pointed woven collar");
      for (const piece of blockPieces(block)) {
        const rule = rules.find(({ pieceName }) => pieceName === piece.name);
        expect(rule?.notches.length, piece.name).toBeGreaterThan(0);
        expect(piece.edges.some(({ name }) => name === rule?.grainline.topEdge), piece.name).toBe(true);
        expect(piece.edges.some(({ name }) => name === rule?.grainline.bottomEdge), piece.name).toBe(true);
      }
      expect(markCheck(options)).toMatchObject({ ok: true });
    }

    expect(markCheck({})).toMatchObject({ ok: true });
    expect(notchesForRecipeOptions(WOVEN_SHIRT, { campCollarDepth: 6 }))
      .toContainEqual({
        pieceName: "upper camp collar",
        notches: [{ edgeName: "neckline", t: 0.5 }],
        grainline: { topEdge: "neckline", topT: 0.5, bottomEdge: "outer", bottomT: 0.5 },
      });
    expect(notchesForRecipeOptions(WOVEN_SHIRT, { campCollarDepth: 6 }))
      .toContainEqual({
        pieceName: "under camp collar",
        notches: [{ edgeName: "neckline", t: 0.5 }],
        grainline: { topEdge: "neckline", topT: 0.5, bottomEdge: "outer", bottomT: 0.5 },
      });
  });

  it("records non-default body hem-turn allowance without changing the default pack", () => {
    const defaults = WOVEN_SHIRT.techPackForOptions!({});
    const edited = WOVEN_SHIRT.techPackForOptions!({ hemTurn: 1.2 });
    expect(defaults).toEqual(WOVEN_SHIRT.techPack);
    expect(defaults.construction.some((step) => step.includes("turn-under allowance"))).toBe(false);
    expect(edited.construction).toContain(
      "Apply a 1.2 cm turn-under allowance to the front body and lower-back body hems only; the sleeve hem remains at the default 1.0 cm allowance. This is a cutting allowance, not a finished POM.",
    );
  });

  it("rejects hem-turn allowances and tech-pack options outside the recipe range", () => {
    expect(() => wovenShirtAllowances(Number.NaN)).toThrow(/supported range/);
    expect(() => WOVEN_SHIRT.techPackForOptions!({ hemTurn: 99 })).toThrow(/supported range/);
  });

  it("evaluates every woven-shirt POM from the assembled block", () => {
    const block = WOVEN_SHIRT.draft(STANDARD_M);
    for (const pom of WOVEN_SHIRT.poms) expect(pom.measure(block)).toBeTypeOf("number");
  });

  it("adds geometry-derived waist and hip POMs only when the W04 option is active", () => {
    expect(pomsForRecipeOptions(WOVEN_SHIRT, {})).toBe(WOVEN_SHIRT.poms);
    const wovenOptions = defaultGarmentOptions(WOVEN_SHIRT.options!, undefined, "Oversized loose-drop woven shirt");
    expect(pomsForRecipeOptions(WOVEN_SHIRT, wovenOptions)).toBe(WOVEN_SHIRT.poms);

    for (const profile of [0, 50, 100]) {
      const options = { boxySideProfile: profile };
      const measurements = { ...STANDARD_M, length: 54, ease: 24, waist: 84, hip: 112 };
      const block = WOVEN_SHIRT.draft(measurements, options);
      const poms = pomsForRecipeOptions(WOVEN_SHIRT, options);
      const waist = poms.find((pom) => pom.label === "Body waist (finished)")!;
      const hip = poms.find((pom) => pom.label === "W04 cropped hip station (finished)")!;
      expect(waist.measure(block)).toBe(4 * edgeEnd(pieceEdge(block.roles.front!, "sideUpper")).x);
      expect(hip.measure(block)).toBe(4 * edgeEnd(pieceEdge(block.roles.front!, "sideMiddle")).x);
      for (const pom of poms) {
        expect(Number.isFinite(pom.measure(block))).toBe(true);
        for (const anchor of [pom.anchor?.(block), pom.backAnchor?.(block)]) {
          if (anchor) expect(Number.isFinite(anchor.x) && Number.isFinite(anchor.y)).toBe(true);
        }
        expect(pom.anchorAvailable?.(block) ?? true).toBe(true);
        expect(pom.backAnchorAvailable?.(block) ?? true).toBe(true);
      }
    }
  });
});

describe("Trouser recipe integration (Slice 100)", () => {
  it("registers the complete lower-body contract as one recipe", () => {
    expect(TROUSER.region).toBe("lower");
    expect(TROUSER.editRole).toBe("frontLeft");
    expect(TROUSER.fields).toEqual([
      "waist", "hip", "hipDepth", "crotchDepth", "thigh", "knee", "inseam", "ease",
    ]);
    expect(TROUSER.options?.map((option) => option.id)).toHaveLength(11);
    expect(TROUSER.options?.some((option) => option.id === "barrelBowCm")).toBe(false);
    expect(TROUSER.styles.map((style) => style.name)).toContain("Relaxed straight trouser");
  });

  it("runs the live nine-role block through the generic production report", () => {
    const block = TROUSER.draft(STANDARD_M);
    expect(Object.keys(block.roles)).toEqual([
      "frontLeft", "frontRight", "backLeft", "backRight",
      "waistband", "flyShield", "flyUnderlap", "pocketBagLeft", "pocketBagRight",
    ]);
    expect(garmentReport(TROUSER, STANDARD_M).ok).toBe(true);
    expect(TROUSER.sizeMetric(block)).toBeGreaterThan(0);
    for (const pom of TROUSER.poms) expect(pom.measure(block)).toBeTypeOf("number");
  });
});

describe("shorts recipe integration (Slice 1100)", () => {
  it("registers the shorts-owned fields, options, and actual nine-role draft", () => {
    expect(SHORTS.region).toBe("lower");
    expect(SHORTS.editRole).toBe("frontLeft");
    expect(SHORTS.fields).toEqual(["waist", "hip", "hipDepth", "crotchDepth", "thigh", "ease"]);
    expect(SHORTS.fields).not.toContain("knee");
    expect(SHORTS.options?.map((option) => option.id)).toEqual([
      "shortsInseam", "hemOpening", "frontRiseEase", "backRiseEase", "waistbandDepth",
      "flyLength", "pocketOpening", "pocketAngle", "pocketBagDepth", "pocketDrop",
    ]);
    expect(SHORTS.styles.map((style) => style.name)).toEqual(["Relaxed woven shorts"]);
    expect(Object.keys(SHORTS.draft(STANDARD_M).roles)).toEqual([
      "frontLeft", "frontRight", "backLeft", "backRight", "waistband", "flyShield",
      "flyUnderlap", "pocketBagLeft", "pocketBagRight",
    ]);
    expect(SHORTS.sizeMetric(SHORTS.draft(STANDARD_M))).toBeGreaterThan(0);
    expect(garmentReport(SHORTS, STANDARD_M).ok).toBe(true);
    for (const pom of SHORTS.poms) expect(pom.measure(SHORTS.draft(STANDARD_M))).toBeTypeOf("number");
  });
});

describe("recipe fields (per-garment measurement set)", () => {
  it("the tee and fitted declare the upper-body set, without waist/hip", () => {
    for (const g of [TEE, FITTED]) {
      expect(g.fields).toContain("chest");
      expect(g.fields).toContain("ease");
      expect(g.fields).not.toContain("waist");
      expect(g.fields).not.toContain("hip");
    }
  });

  it("every declared field exists on Measurements (STANDARD_M has it)", () => {
    for (const id of TEE.fields) {
      expect(STANDARD_M[id]).toBeTypeOf("number");
    }
  });
});

describe("recipe.frontNeckline/backNeckline actually match what draft() produces (Slice 61)", () => {
  // The whole point of declaring these on the recipe is so the body/garment
  // preview views can draw the REAL neckline. A declared shape that quietly
  // drifted from what bodice()/draftTank() actually draft would be exactly
  // the "reads correct, isn't" failure mode Slice 60 shipped — so this checks
  // the declared params reproduce the real drafted edge, not just that both
  // exist.
  const cases: readonly { recipe: typeof TEE; label: string }[] = [
    { recipe: TEE, label: "tee" },
    { recipe: FITTED, label: "fitted" },
    { recipe: TANK, label: "tank" },
  ];

  for (const { recipe, label } of cases) {
    it(`${label}: front/back declared neckline reproduces the real drafted edge`, () => {
      const d = derive(STANDARD_M);
      const block = recipe.draft(STANDARD_M);
      for (const position of ["front", "back"] as const) {
        const drafted = pieceEdge(rolePiece(block, position), "neckline");
        const baseDepth = position === "front" ? d.frontNeckDepth : d.backNeckDepth;
        const declared = (position === "front" ? recipe.frontNeckline : recipe.backNeckline)?.(STANDARD_M);
        const { edge: expected } = necklineEdge(
          position, d.neckWidthHalf, baseDepth, d.shoulderHalf, STANDARD_M.armholeDepth, declared);
        expect(drafted.kind).toBe(expected.kind);
        if (drafted.kind === "curve" && expected.kind === "curve") {
          expect(drafted.curve).toEqual(expected.curve);
        } else if (drafted.kind === "line" && expected.kind === "line") {
          expect(drafted.start).toEqual(expected.start);
          expect(drafted.end).toEqual(expected.end);
        }
      }
    });
  }
});

describe("internal crewneck recipe contract (S1110)", () => {
  it("defines only the accepted existing fields, digital style, and stable option contract", () => {
    expect(CREWNECK_FIELDS).toEqual([
      "chest", "shoulderWidth", "bicep", "length", "armholeDepth",
      "sleeveLength", "ease", "neckDrop", "neckWidthEase",
    ]);
    expect(CREWNECK.styles).toEqual(CREWNECK_STYLES);
    expect(CREWNECK_STYLES).toEqual([{
      name: "Classic crewneck sweatshirt",
      ranges: { ease: [7, 12], length: [59, 74] },
    }]);
    expect(CREWNECK.options).toBe(CREWNECK_OPTION_DEFINITIONS);
    expect(CREWNECK_OPTION_DEFINITIONS.map(({ id, defaultValue, min, max, step }) =>
      [id, defaultValue, min, max, step])).toEqual([
      ["neckbandDepth", 2.5, 1, 8, 0.5],
      ["cuffDepth", 6, 2, 15, 0.5],
      ["hemBandDepth", 6, 2, 15, 0.5],
      ["neckbandLength", 40.5, 1, 120, 0.5],
      ["cuffLength", 31.5, 1, 100, 0.5],
      ["hemBandLength", 93.5, 1, 200, 0.5],
    ]);
    expect(CREWNECK_DEFAULT_OPTIONS).toEqual({
      neckbandDepth: 2.5,
      cuffDepth: 6,
      hemBandDepth: 6,
      neckbandLength: 40.5,
      cuffLength: 31.5,
      hemBandLength: 93.5,
    });
    expect(BARREL_CREWNECK).toBe(CREWNECK);
    expect(BARREL_STABLE_KNIT).toBe(CREWNECK_STABLE_KNIT_DEFAULT);
    expect(CREWNECK_STABLE_KNIT_DEFAULT).toEqual({
      name: "Stable sweatshirt knit (10% width seed)",
      family: "knit",
      stretchPercent: 10,
    });
    expect(STRETCH_FABRICS).toContain(CREWNECK_STABLE_KNIT_DEFAULT);
  });

  it("activates the fully-tabled recipe in the picker and shared material selector", () => {
    expect(CREWNECK.name).toBe("crewneck");
    expect(CREWNECK.label).toBe("Crewneck sweatshirt");
    expect(CREWNECK.region).toBe("upper");
    expect(CREWNECK.editRole).toBe("front");
    expect(GARMENTS).toContain(CREWNECK);
    expect(garmentByName("crewneck")).toBe(CREWNECK);
    expect(CREWNECK.grade).toBe(CREWNECK_GRADE);
    expect(CREWNECK_GRADE).toBe(TEE.grade);
    expect(CREWNECK.sizes).toBe(CREWNECK_SIZES);
    expect(CREWNECK_SIZES.map(({ label, step }) => [label, step])).toEqual([
      ["XS", -2], ["S", -1], ["M", 0], ["L", 1], ["XL", 2],
    ]);
    expect(CREWNECK.resolveOptionsForSize).toBeTypeOf("function");
    expect(CREWNECK.frontNeckline?.(STANDARD_M)).toEqual({
      shape: "crew", widthEase: STANDARD_M.neckWidthEase, frontDrop: STANDARD_M.neckDrop,
    });
    expect(CREWNECK.backNeckline?.(STANDARD_M)).toEqual(CREWNECK.frontNeckline?.(STANDARD_M));

    const drafted = CREWNECK.draft(STANDARD_M);
    expect(Object.keys(drafted.roles)).toEqual(CREWNECK_ROLE_ORDER);
    expect(CREWNECK.checks(drafted, STANDARD_M).map((check) => check.name)).toContain("Hem square to the fold");
    expect(CREWNECK.sizeMetric(drafted)).toBeGreaterThan(0);
    expect(CREWNECK.draft(STANDARD_M, {}).roles.neckband?.edges[0]?.kind).toBe("line");
    expect(crewneckBandMeasurements(drafted, CREWNECK_DEFAULT_OPTIONS).every((item) => item.analysis.calculable)).toBe(true);
  });

  it("declares matching marks, seam allowances, live digital POMs, and an explicit BOM limitation", () => {
    const drafted = CREWNECK.draft(STANDARD_M, CREWNECK_DEFAULT_OPTIONS);
    const draftedPieces = blockPieces(drafted);
    expect(CREWNECK_NOTCHES.map(({ pieceName }) => pieceName)).toEqual(draftedPieces.map(({ name }) => name));
    expect(CREWNECK.allowances).toEqual(CREWNECK_ALLOWANCES);
    expect(CREWNECK_ALLOWANCES).toEqual({ default: 1, byEdge: { centerFront: 0, centerBack: 0 } });
    expect(CREWNECK.poms).toBe(CREWNECK_POMS);
    expect(CREWNECK_POMS.every((pom) => pom.tolerance === undefined)).toBe(true);
    expect(CREWNECK_POMS.every((pom) => Number.isFinite(pom.measure(drafted)))).toBe(true);
    for (const pom of CREWNECK_POMS) {
      if (pom.anchor) {
        const point = pom.anchor(drafted);
        expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true);
      }
    }
    expect(CREWNECK_POMS.find((pom) => pom.label === "Neckband join length (digital)")?.measure(drafted)).toBeCloseTo(40.5);
    expect(CREWNECK_POMS.find((pom) => pom.label === "Left cuff join length (digital)")?.measure(drafted)).toBeCloseTo(31.5);
    expect(CREWNECK_POMS.find((pom) => pom.label === "Hem-band join length (digital)")?.measure(drafted)).toBeCloseTo(93.5);

    expect(CREWNECK.techPack).toBe(CREWNECK_TECH_PACK);
    const rib = CREWNECK_TECH_PACK.bom.find((row) => row.material === "Rib knit (secondary)");
    expect(rib?.qty).toContain("yardage unknown");
    expect(CREWNECK_TECH_PACK.constructionNotice).toContain("no physical sample");
    expect(CREWNECK_TECH_PACK.construction.join(" ")).toContain("greatest-stretch direction mark");
  });

  it("grades the live band joins proportionally across XS–XL without changing the selected ratio", () => {
    const graded = gradeRecipeRun(CREWNECK, STANDARD_M, CREWNECK.sizes, CREWNECK_DEFAULT_OPTIONS);
    expect(graded.map(({ label }) => label)).toEqual(["XS", "S", "M", "L", "XL"]);
    const bySize = graded.map(({ block }) => crewneckBandMeasurements(block, CREWNECK_DEFAULT_OPTIONS));
    const base = bySize[2]!;
    for (const role of ["neckband", "cuffLeft", "cuffRight", "hemBand"] as const) {
      const baseBand = base.find((item) => item.role === role)!;
      const baseRatio = baseBand.bandEdgeLengthCm / baseBand.openingLengthCm;
      for (const size of bySize) {
        const current = size.find((item) => item.role === role)!;
        expect(current.bandEdgeLengthCm / current.openingLengthCm).toBeCloseTo(baseRatio, 9);
      }
    }
  });

  it("reports ratios as math and gives actionable corrections for invalid options and geometry", () => {
    const goodBlock = CREWNECK.draft(STANDARD_M, CREWNECK_DEFAULT_OPTIONS);
    const good = CREWNECK.guidance(goodBlock, STANDARD_M, CREWNECK_DEFAULT_OPTIONS);
    const ratioNote = good.find((note) => note.field === "neckbandLength");
    expect(ratioNote?.level).toBe("info");
    expect(ratioNote?.text).toContain("cm opening");
    expect(ratioNote?.text).toContain("stretch");
    expect(ratioNote?.level).toBe("info");
    // The internal fabric seed is never shown.
    expect(good.some((note) => note.text.includes("width seed"))).toBe(false);

    const invalidOptions = { ...CREWNECK_DEFAULT_OPTIONS, neckbandLength: 0, cuffDepth: Number.NaN };
    const invalidBlock = CREWNECK.draft(STANDARD_M, invalidOptions);
    const invalid = CREWNECK.guidance(invalidBlock, STANDARD_M, invalidOptions);
    expect(invalid.some((note) => note.level === "warn" && note.field === "neckbandLength" && note.text.includes("more than 0 cm"))).toBe(true);
    expect(invalid.some((note) => note.level === "warn" && note.field === "cuffDepth" && note.text.includes("from"))).toBe(true);
    expect(invalidOptions.neckbandLength).toBe(0);
    expect(Number.isNaN(invalidOptions.cuffDepth)).toBe(true);

    const outOfRangeOptions = { ...CREWNECK_DEFAULT_OPTIONS, hemBandLength: 201 };
    const outOfRangeBlock = CREWNECK.draft(STANDARD_M, outOfRangeOptions);
    const outOfRange = CREWNECK.guidance(outOfRangeBlock, STANDARD_M, outOfRangeOptions);
    expect(outOfRange.some((note) => note.level === "warn" && note.field === "hemBandLength" && note.text.includes("1 to 200"))).toBe(true);
    expect(outOfRangeOptions.hemBandLength).toBe(201);

    const invalidMeasurements = { ...STANDARD_M, chest: Number.NaN };
    const invalidGeometry = CREWNECK.guidance(
      CREWNECK.draft(invalidMeasurements, CREWNECK_DEFAULT_OPTIONS),
      invalidMeasurements,
      CREWNECK_DEFAULT_OPTIONS,
    );
    expect(invalidGeometry.some((note) => note.level === "warn" && note.text.includes("opening cannot be measured"))).toBe(true);

    const tinyOptions = { ...CREWNECK_DEFAULT_OPTIONS, neckbandLength: Number.MIN_VALUE };
    const tiny = CREWNECK.guidance(CREWNECK.draft(STANDARD_M, tinyOptions), STANDARD_M, tinyOptions);
    expect(tiny.some((note) => note.level === "warn" && note.text.includes("cannot be worked out"))).toBe(true);
  });
});

describe("Jogger recipe activation (S1119)", () => {
  it("registers the existing P0 contract without adding a numeric style fit range", () => {
    expect(BARREL_JOGGER).toBe(JOGGER);
    expect(GARMENTS.slice(-2)).toEqual([JOGGER, HOODIE]);
    expect(JOGGER).toMatchObject({
      name: "jogger",
      label: "Jogger",
      region: "lower",
      editRole: "frontLeft",
      fields: JOGGER_FIELDS,
      styles: JOGGER_STYLES,
      options: JOGGER_OPTION_DEFINITIONS,
      a0Overflow: true,
      tiledPdfLocalCoordinates: true,
    });
    expect(JOGGER_STYLES).toEqual([{ name: "Adult knit jogger P0", ranges: {} }]);
    expect(JOGGER.grammar).toBeDefined();
    expect(JOGGER.allowances).toBeDefined();
    expect(JOGGER.notches.length).toBeGreaterThan(0);
    expect(JOGGER.poms.length).toBeGreaterThan(0);
    expect(JOGGER.sizes.map(({ label }) => label)).toEqual(["XS", "S", "M", "L", "XL"]);
    expect(JOGGER.techPack.construction.join(" ")).toContain("Do not use a fixed waist-reduction rule");
  });

  it("projects the drawcord seed into Tech Pack guidance without calling it a cut length", () => {
    const defaultPack = JOGGER.techPackForOptions!({});
    const editedPack = JOGGER.techPackForOptions!({ drawcordLength: 132 });
    const invalidPack = JOGGER.techPackForOptions!({ drawcordLength: 181 });
    const nonFinitePack = JOGGER.techPackForOptions!({ drawcordLength: Number.NaN });

    expect(defaultPack).toEqual(JOGGER.techPackForOptions!({ drawcordLength: JOGGER_DEFAULT_OPTIONS.drawcordLength }));
    expect(defaultPack.construction[0]).toContain("Digital drawcord seed: 120 cm");
    expect(editedPack.construction[0]).toContain("Digital drawcord seed: 132 cm");
    expect(editedPack.construction[0]).toContain("not a cut length");
    expect(editedPack.construction[0]).toContain("measure/test-fit cord before cutting");
    expect(invalidPack.construction[0]).toContain("181 cm is outside the 80–180 cm control range");
    expect(nonFinitePack.construction[0]).toContain("NaN cm is outside the 80–180 cm control range");
    expect(defaultPack.bom).toEqual(JOGGER.techPack.bom);
    expect(editedPack.bom).toEqual(JOGGER.techPack.bom);
  });

  it("routes the registered recipe through its Jogger draft and actionable guidance", () => {
    const drafted = JOGGER.draft(STANDARD_M, JOGGER_DEFAULT_OPTIONS);
    expect(Object.keys(drafted.roles)).toEqual([
      "frontLeft", "frontRight", "backLeft", "backRight", "waistband", "pocketBagLeft", "pocketBagRight",
    ]);
    expect(JOGGER.guidance(drafted, STANDARD_M, JOGGER_DEFAULT_OPTIONS).filter(({ level }) => level === "warn")).toEqual([]);
    expect(Number.isFinite(JOGGER.sizeMetric(drafted))).toBe(true);

    const invalidOptions = { ...JOGGER_DEFAULT_OPTIONS, waistbandDepth: 2 };
    const invalid = JOGGER.guidance(JOGGER.draft(STANDARD_M, invalidOptions), STANDARD_M, invalidOptions);
    expect(invalid.some((note) => note.field === "option-waistbandDepth" && note.text.includes("Increase Casing depth"))).toBe(true);
  });
});

describe("K01 A-line-like skirt recipe", () => {
  it("derives the hem POM and size metric from the same option-driven draft without changing plain Skirt", () => {
    const optionId = "hemSweepCm";
    const plainBlock = SKIRT.draft(STANDARD_M, {});
    const plainPoms = pomsForRecipeOptions(SKIRT, {});
    const plainPack = SKIRT.techPackForOptions!({});
    expect(plainPack).toEqual(SKIRT.techPack);
    expect(plainPack.bom.length).toBeGreaterThan(0);
    expect(plainPoms.some((pom) => pom.label === "Hem circumference (modeled)")).toBe(false);

    for (const sweep of [4, 12, 24]) {
      const options = { [optionId]: sweep };
      const block = SKIRT.draft(STANDARD_M, options);
      const poms = pomsForRecipeOptions(SKIRT, options);
      const hem = poms.find((pom) => pom.label === "Hem circumference (modeled)")!;
      const pack = SKIRT.techPackForOptions!(options);
      expect(hem.measure(block) - plainPoms.find((pom) => pom.label === "Hip (finished)")!.measure(plainBlock))
        .toBeCloseTo(sweep, 8);
      expect(SKIRT.sizeMetric(block) - SKIRT.sizeMetric(plainBlock)).toBeCloseTo(sweep / 4, 8);
      expect(poms.find((pom) => pom.label === "Waist (finished)")!.measure(block))
        .toBeCloseTo(plainPoms.find((pom) => pom.label === "Waist (finished)")!.measure(plainBlock), 8);
      expect(poms.find((pom) => pom.label === "Hip (finished)")!.measure(block))
        .toBeCloseTo(plainPoms.find((pom) => pom.label === "Hip (finished)")!.measure(plainBlock), 8);
      expect(poms.find((pom) => pom.label === "Length (waist–hem)")!.measure(block))
        .toBeCloseTo(plainPoms.find((pom) => pom.label === "Length (waist–hem)")!.measure(plainBlock), 8);
      expect(pack.bom).toEqual([]);
      expect(pack.constructionNotice).toContain("material selection, consumption");
      expect(pack.construction.join(" ")).toContain("does not model literal dart transfer");
    }
  });
});
describe("K02 Pencil-like skirt recipe", () => {
  it("derives the hem POM, size metric and no-material-claim Tech Pack from the tapered draft", () => {
    const plainBlock = SKIRT.draft(STANDARD_M, {});
    const plainPoms = pomsForRecipeOptions(SKIRT, {});
    const plainPack = SKIRT.techPackForOptions!({});
    const plainHip = plainPoms.find((pom) => pom.label === "Hip (finished)")!;
    const plainWaist = plainPoms.find((pom) => pom.label === "Waist (finished)")!;
    const plainLength = plainPoms.find((pom) => pom.label === "Length (waist–hem)")!;
    expect(plainPoms.some((pom) => pom.label === "Hem circumference (modeled)")).toBe(false);
    expect(plainPack.bom.length).toBeGreaterThan(0);

    for (const taper of [4, 8, 12]) {
      const options = { [SKIRT_PENCIL_HEM_TAPER_OPTION_ID]: taper };
      const block = SKIRT.draft(STANDARD_M, options);
      const poms = pomsForRecipeOptions(SKIRT, options);
      const hem = poms.find((pom) => pom.label === "Hem circumference (modeled)")!;
      const pack = SKIRT.techPackForOptions!(options);
      expect(hem.measure(block) - plainHip.measure(plainBlock)).toBeCloseTo(-taper, 8);
      expect(SKIRT.sizeMetric(block) - SKIRT.sizeMetric(plainBlock)).toBeCloseTo(-taper / 4, 8);
      expect(poms.find((pom) => pom.label === "Waist (finished)")!.measure(block))
        .toBeCloseTo(plainWaist.measure(plainBlock), 8);
      expect(poms.find((pom) => pom.label === "Hip (finished)")!.measure(block))
        .toBeCloseTo(plainHip.measure(plainBlock), 8);
      expect(poms.find((pom) => pom.label === "Length (waist–hem)")!.measure(block))
        .toBeCloseTo(plainLength.measure(plainBlock), 8);
      expect(pack.bom).toEqual([]);
      expect(pack.constructionNotice).toContain("Pencil-like hem taper");
      expect(pack.constructionNotice).toContain("material selection, consumption");
      expect(pack.construction.join(" ")).toContain("does not model conventional darts or a center-back vent");
      expect(plainPack).toEqual(SKIRT.techPack);
    }
  });
});

describe("K03 gathered pull-on skirt recipe", () => {
  it("selects the K03 POM, notch and digital-only Tech Pack contracts from its scoped options", () => {
    const options = { [SKIRT_GATHER_RATIO_OPTION_ID]: 1.5, [SKIRT_CASING_DEPTH_OPTION_ID]: 4 };
    const block = SKIRT.draft(STANDARD_M, options);
    const poms = pomsForRecipeOptions(SKIRT, options);
    const notches = notchesForRecipeOptions(SKIRT, options, block);
    const pack = SKIRT.techPackForOptions!(options);
    expect(Object.keys(block.roles)).toEqual(["front", "back"]);
    expect(poms.map((pom) => pom.label)).toEqual([
      "Cut waist edge (before gathering)",
      "Measured waist (digital gathered-to reference)",
      "Hip (modeled)",
      "Length (finished top fold–hem)",
    ]);
    expect(poms.map((pom) => pom.measure(block))).toEqual([
      STANDARD_M.waist * 1.5,
      STANDARD_M.waist,
      STANDARD_M.hip + STANDARD_M.ease,
      STANDARD_M.length,
    ]);
    expect(pack.construction.join(" ")).toContain("gathered to that measured waist as a digital target");
    expect(notches.map(({ pieceName }) => pieceName)).toEqual(["front", "back"]);
    expect(garmentReport(SKIRT, STANDARD_M, options).ok).toBe(true);
    expect(pack.bom).toEqual([]);
    expect(pack.construction.join(" ")).toContain("not a sourced fabric or sewing standard");
    expect(pack.construction.join(" ")).toContain("No separate waistband, zipper");
    expect(pack.constructionNotice).toContain("elastic specification");
    const fallbackPack = SKIRT.techPackForOptions!({ [SKIRT_GATHER_RATIO_OPTION_ID]: undefined } as unknown as GarmentOptions);
    expect(fallbackPack.construction.join(" ")).toContain("at 1.5 times the measured waist");
    expect(fallbackPack.construction.join(" ")).toContain("the 4 cm placement line");
    expect(SKIRT.techPackForOptions!({})).toEqual(SKIRT.techPack);
  });
});

describe("K04 box-pleat guide skirt recipe", () => {
  const options = { [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: 4, [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: 3 };

  it("keeps the base skirt POM/size rules and emits digital-only Tech Pack guidance", () => {
    const block = SKIRT.draft(STANDARD_M, options);
    const base = SKIRT.draft(STANDARD_M, {});
    const pack = SKIRT.techPackForOptions!(options);
    expect(block.roles.front!.edges).toEqual(base.roles.front!.edges);
    expect(pomsForRecipeOptions(SKIRT, options)).toEqual(SKIRT.poms);
    expect(notchesForRecipeOptions(SKIRT, options, block)).toEqual(SKIRT.notches);
    expect(recipeA0OverflowEnabled(SKIRT, options)).toBe(false);
    expect(pack.bom).toEqual([]);
    expect(pack.constructionNotice).toContain("not a sewing-ready pleat pattern");
    expect(pack.construction.join(" ")).toContain("4 groups and 3 cm spacing");
    expect(pack.construction.join(" ")).toContain("with no added cut fullness");
    expect(pack.construction.join(" ")).toContain("existing waistband and side-zipper");
    expect(garmentReport(SKIRT, STANDARD_M, options).ok).toBe(true);
    expect(SKIRT.techPackForOptions!({})).toEqual(SKIRT.techPack);
    const defaultedPack = SKIRT.techPackForOptions!({
      [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: undefined,
      [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: undefined,
    } as unknown as GarmentOptions);
    expect(defaultedPack.construction[0]).toContain("4 groups and 3 cm spacing");
  });

  it("resolves an existing size-specific recipe and preserves the legacy unreviewed run path", () => {
    const resolved = draftRecipeReviewAtSize(CREWNECK, STANDARD_M, 1);
    expect(resolved.block).not.toBeNull();
    expect(resolved.notes).toEqual([]);
    expect(draftRecipeAtSize(TANK, STANDARD_M, 1).roles.front).toBeDefined();
    expect(gradeRecipeRun(TEE, STANDARD_M)).toHaveLength(TEE.sizes.length);
  });

  it("supplies a safe failure when a recipe rejects a draft without a note", () => {
    const rejected = { ...TEE, draftReview: () => ({ block: null, notes: [] }) };
    expect(() => draftRecipeAtSize(rejected, STANDARD_M, 0)).toThrow("The recipe draft is not available for this size.");
    expect(() => gradeRecipeRun(rejected, STANDARD_M)).toThrow("The recipe draft is not available for this size.");
  });

  it("preserves invalid guide values and withholds base or graded drafts with actionable findings", () => {
    const overlap = { [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: 12, [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: 3 };
    const review = draftRecipeReviewAtSize(SKIRT, STANDARD_M, 0, overlap);
    expect(review.block).toBeNull();
    expect(review.notes[0]).toMatchObject({ level: "warn", field: `option-${SKIRT_BOX_PLEAT_SPACING_OPTION_ID}` });
    expect(review.notes[0]!.text).toContain("closer spacing");
    expect(overlap).toEqual({ [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: 12, [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: 3 });
    expect(() => draftRecipeAtSize(SKIRT, STANDARD_M, 0, overlap)).toThrow(/overlap or cross the fold/);
    expect(garmentReport(SKIRT, STANDARD_M, overlap).ok).toBe(false);

    const narrowWaist = { ...STANDARD_M, ease: 0 };
    const sizeSensitive = { [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: 12, [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: 2.5 };
    expect(draftRecipeReviewAtSize(SKIRT, narrowWaist, 0, sizeSensitive).block).not.toBeNull();
    expect(() => gradeRecipeRun(SKIRT, narrowWaist, SKIRT.sizes, sizeSensitive)).toThrow(/overlap or cross/);
    const report = garmentReport(SKIRT, narrowWaist, sizeSensitive);
    expect(report.ok).toBe(false);
    expect(report.checks.find((check) => check.name === "Draft geometry is available across the size run")?.detail)
      .toContain("overlap or cross");
  });
});

describe("K05 tiered gathered skirt recipe", () => {
  const options = { [SKIRT_TIER_COUNT_OPTION_ID]: 3, [SKIRT_TIER_GATHER_RATIO_OPTION_ID]: 1.25 };

  it("routes the K05 POM, notches, A0 overflow and digital-only Tech Pack from scoped options", () => {
    const block = SKIRT.draft(STANDARD_M, options);
    const poms = SKIRT.pomsForOptions!(options);
    expect(poms.map((pom) => pom.label)).toEqual([
      "Upper tier waist edge (modeled digital width)",
      "Upper tier hip seam (modeled digital width)",
      "Upper tier length (digital)",
      "Tier 1 cut width before gathering (digital)",
      "Tier 1 cut panel length (digital)",
      "Tier 2 cut width before gathering (digital)",
      "Tier 2 cut panel length (digital)",
      "Total modeled skirt length (digital)",
    ]);
    expect(poms[poms.length - 1]?.measure(block)).toBeCloseTo(STANDARD_M.length, 8);
    expect(poms[2]?.measure(block)).toBeCloseTo(STANDARD_M.hipDepth, 8);
    const lowerTierLength = (STANDARD_M.length - STANDARD_M.hipDepth) / 2;
    expect(poms[4]?.measure(block)).toBeCloseTo(lowerTierLength, 8);
    expect(poms[6]?.measure(block)).toBeCloseTo(lowerTierLength, 8);
    expect(SKIRT.notchesForOptions!(options).map((entry) => entry.pieceName)).toEqual([
      "front", "back", "waistbandFront", "waistbandBack", "tier1Front", "tier1Back", "tier2Front", "tier2Back",
    ]);
    expect(SKIRT.a0OverflowForOptions!(options)).toBe(true);
    expect(SKIRT.a0OverflowForOptions!({ [SKIRT_GATHER_RATIO_OPTION_ID]: 1.5 })).toBe(true);
    expect(SKIRT.a0OverflowForOptions!({})).toBe(false);
    const techPack = SKIRT.techPackForOptions!(options);
    expect(techPack.bom).toEqual([]);
    expect(techPack.construction.join(" ")).toContain("3 total tiers");
    expect(techPack.construction.join(" ")).toContain("1.25 software ratio");
    expect(techPack.construction.join(" ")).toContain("not marker efficiency, fabric consumption or material quantities");
    expect(techPack.constructionNotice).toContain("physical fit");
  });

  it("pauses invalid K05 recipe drafts and leaves unrelated skirt profiles on their own contract", () => {
    const invalidCount = SKIRT.draftReview!(STANDARD_M, { ...options, [SKIRT_TIER_COUNT_OPTION_ID]: 5 });
    expect(invalidCount.block).toBeNull();
    expect(invalidCount.notes[0]).toMatchObject({ level: "warn", field: `option-${SKIRT_TIER_COUNT_OPTION_ID}` });

    const invalid = { ...options, [SKIRT_TIER_GATHER_RATIO_OPTION_ID]: 1.4 };
    const review = SKIRT.draftReview!(STANDARD_M, invalid);
    expect(review.block).toBeNull();
    expect(review.notes[0]).toMatchObject({ level: "warn", field: `option-${SKIRT_TIER_GATHER_RATIO_OPTION_ID}` });
    expect(review.notes[0]?.text).toContain("1.25 or 1.5");
    expect(SKIRT.pomsForOptions!({ [SKIRT_GATHER_RATIO_OPTION_ID]: 1.5 })).toBeDefined();
    expect(SKIRT.notchesForOptions!({})).toEqual(SKIRT.notches);
    expect(SKIRT.techPackForOptions!({}).constructionNotice).toBe(SKIRT.techPack.constructionNotice);
  });

  it("routes each K05 geometry correction to its measurement control", () => {
    const invalidLength = SKIRT.draftReview!({ ...STANDARD_M, length: STANDARD_M.hipDepth }, options);
    expect(invalidLength.block).toBeNull();
    expect(invalidLength.notes[0]).toMatchObject({ level: "warn", field: "length" });
    expect(invalidLength.notes[0]?.text).toContain("Lengthen the skirt");

    const invalidHipDepth = SKIRT.draftReview!({ ...STANDARD_M, hipDepth: 0 }, options);
    expect(invalidHipDepth.block).toBeNull();
    expect(invalidHipDepth.notes[0]).toMatchObject({ level: "warn", field: "hipDepth" });

    const invalidWidth = SKIRT.draftReview!({ ...STANDARD_M, waist: 50, ease: -60 }, options);
    expect(invalidWidth.block).toBeNull();
    expect(invalidWidth.notes[0]).toMatchObject({ level: "warn", field: "ease" });
  });
});

describe("K06 front-overlap Wrap skirt recipe", () => {
  const options = { [SKIRT_WRAP_OVERLAP_OPTION_ID]: 20, [SKIRT_WRAP_FACING_WIDTH_OPTION_ID]: 5 };

  it("routes K06 geometry, POMs, notches, A0 overflow and digital-only Tech Pack", () => {
    const block = SKIRT.draft(STANDARD_M, options);
    expect(block.roles.front?.onFold).toBe(false);
    expect(block.roles.frontUnderlap?.onFold).toBe(false);
    expect(block.roles.overlapFacing?.name).toBe("Wrap overlap facing");
    expect(SKIRT.checks(block, STANDARD_M).every((check) => check.ok)).toBe(true);
    expect(SKIRT.pomsForOptions!(options).map((pom) => pom.label)).toContain("Front overlap (software setting)");
    expect(SKIRT.pomsForOptions!(options).map((pom) => pom.label)).toContain("Overlap facing width (software setting)");
    expect(SKIRT.notchesForOptions!(options).map((notch) => notch.pieceName)).toEqual(blockPieces(block).map((piece) => piece.name));
    expect(garmentReport(SKIRT, STANDARD_M, options).checks.find((check) =>
      check.name === "Notches + grainline on every piece")).toMatchObject({ ok: true, detail: "all 6 pieces marked" });
    expect(recipeA0OverflowEnabled(SKIRT, options)).toBe(true);
    const techPack = SKIRT.techPackForOptions!(options);
    expect(techPack.constructionNotice).toContain("Digital K06");
    expect(techPack.construction.join(" ")).toContain("side-zipper path");
    expect(techPack.construction.join(" ")).toContain("does not model a tie, button");
    expect(techPack.construction.join(" ")).toContain("not fabric consumption");
    expect(techPack.construction.join(" ")).toContain("coverage in motion");
    expect(SKIRT.draftReview!(STANDARD_M, {}).block?.roles.front?.onFold).toBe(true);
  });

  it("maps retained invalid K06 values and profile conflicts to actionable controls", () => {
    const invalidFacing = SKIRT.draftReview!(STANDARD_M, { ...options, [SKIRT_WRAP_FACING_WIDTH_OPTION_ID]: 5.25 });
    expect(invalidFacing.block).toBeNull();
    expect(invalidFacing.notes[0]).toMatchObject({ level: "warn", field: `option-${SKIRT_WRAP_FACING_WIDTH_OPTION_ID}` });

    const invalidOverlap = SKIRT.draftReview!(STANDARD_M, { ...options, [SKIRT_WRAP_OVERLAP_OPTION_ID]: 12 });
    expect(invalidOverlap.block).toBeNull();
    expect(invalidOverlap.notes[0]).toMatchObject({ level: "warn", field: `option-${SKIRT_WRAP_OVERLAP_OPTION_ID}` });

    const conflict = SKIRT.draftReview!(STANDARD_M, { ...options, [SKIRT_TIER_COUNT_OPTION_ID]: 3 });
    expect(conflict.block).toBeNull();
    expect(conflict.notes[0]).toMatchObject({ field: `option-${SKIRT_WRAP_OVERLAP_OPTION_ID}` });

    expect(SKIRT.draftReview!({ ...STANDARD_M, length: STANDARD_M.hipDepth }, options).notes[0])
      .toMatchObject({ field: "length" });
    expect(SKIRT.draftReview!({ ...STANDARD_M, hipDepth: 0 }, options).notes[0])
      .toMatchObject({ field: "hipDepth" });
    expect(SKIRT.draftReview!({ ...STANDARD_M, waist: 50, ease: -100 }, options).notes[0])
      .toMatchObject({ field: "ease" });
  });
});

describe("K07 Circle skirt recipe outputs", () => {
  const options = { [SKIRT_CIRCLE_FULLNESS_OPTION_ID]: 75 };

  it("routes geometry, POMs, notches, size metric and digital-only Tech Pack wording", () => {
    const block = SKIRT.draft(STANDARD_M, options);
    const poms = pomsForRecipeOptions(SKIRT, options);
    const notches = notchesForRecipeOptions(SKIRT, options);
    const techPack = SKIRT.techPackForOptions!(options);

    expect(block.roles.front?.edges.some((edge) => edge.kind === "curve" && edge.name === "hemRight")).toBe(true);
    expect(SKIRT.checks(block, STANDARD_M).every((check) => check.ok)).toBe(true);
    expect(poms.map((pom) => pom.label)).toEqual([
      "Waist circumference (modeled waist + ease)", "Hem circumference (modeled digital arc)",
      "Radial skirt length (digital)", "Circle fullness (software setting)",
    ]);
    expect(poms[0]!.measure(block)).toBeCloseTo(STANDARD_M.waist + STANDARD_M.ease, 2);
    expect(poms[3]!.measure(block)).toBe(75);
    expect(notches.map((entry) => entry.pieceName)).toEqual(blockPieces(block).map((piece) => piece.name));
    expect(SKIRT.sizeMetric(block)).toBeCloseTo(poms[1]!.measure(block), 7);
    expect(recipeA0OverflowEnabled(SKIRT, options)).toBe(true);
    expect(techPack.bom).toEqual([]);
    expect(techPack.constructionNotice).toContain("digital-pattern model");
    expect(techPack.construction.join(" ")).toContain("no zipper product, hardware");
    expect(techPack.construction.join(" ")).toContain("do not preserve circle semantics");
    expect(techPack.measurementSpecNote).toContain("not validated K07 grading");
    expect(techPack.measurementSpecToleranceColumn).toBe(false);
    expect(techPack.fitRecordPassColumn).toBe(false);
    expect(techPack.fitRecordToleranceColumn).toBe(false);
  });

  it("holds invalid fullness, conflicting profiles and invalid active dimensions at draft review", () => {
    const invalidFullness = SKIRT.draftReview!(STANDARD_M, { ...options, [SKIRT_CIRCLE_FULLNESS_OPTION_ID]: 40 });
    expect(invalidFullness.block).toBeNull();
    expect(invalidFullness.notes[0]).toMatchObject({ level: "warn", field: `option-${SKIRT_CIRCLE_FULLNESS_OPTION_ID}` });

    const conflict = SKIRT.draftReview!(STANDARD_M, { ...options, [SKIRT_WRAP_OVERLAP_OPTION_ID]: 20 });
    expect(conflict.block).toBeNull();
    expect(conflict.notes[0]).toMatchObject({ field: `option-${SKIRT_CIRCLE_FULLNESS_OPTION_ID}` });

    expect(SKIRT.draftReview!({ ...STANDARD_M, length: 0 }, options).notes[0]).toMatchObject({ field: "length" });
    expect(SKIRT.draftReview!({ ...STANDARD_M, ease: Number.NaN }, options).notes[0]).toMatchObject({ field: "ease" });
    expect(SKIRT.draftReview!({ ...STANDARD_M, waist: Number.NaN }, options).notes[0]).toMatchObject({ field: "waist" });
    expect(SKIRT.draftReview!({ ...STANDARD_M, waist: 20, ease: -30 }, options).notes[0]).toMatchObject({ field: "ease" });
  });
});
