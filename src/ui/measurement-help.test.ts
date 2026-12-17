import { describe, expect, it } from "vitest";
import { GARMENTS } from "../drafting";
import { FITTED_CAP_SLEEVE_ENTRY_ID, FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID } from "../drafting/fitted";
import { TANK_N05_ENTRY_ID } from "../drafting/tank";
import { getFieldDefinitions } from "./field-provenance";
import { MEASUREMENT_HELP, measurementHelpFor } from "./measurement-help";

const ALLOWED_SOURCE_IDS = new Set([
  "C03",
  "CODE",
  "S06",
  "S07",
  "S08",
  "S09",
  "S10",
  "S11",
  "S13",
  "S14",
  "SIZE-KOREA-8TH",
  "CDC-NHANES-III",
]);

/** Prescriptive measuring-step fragments that must never appear in help body text. */
const FORBIDDEN_PROCEDURE_FRAGMENTS = [
  "place the tape",
  "wrap the tape",
  "run the tape",
  "keep the tape",
  "parallel to the floor",
  "horizontal plane",
  "stand straight",
  "sit upright",
  "breathe",
  "exhal",
  "mirror",
  "palpate",
  "midaxillary",
  "hug position",
  "crossed arms",
  "get a helper",
  "ask someone",
  "wear tight",
  "undergarment",
  "non-stretch",
  "measure around",
  "measure from",
  "measure at",
  "plus 1 inch",
  "should fit",
  "will fit",
  "ensures fit",
  "guarantees fit",
  "proves fit",
  "fit is validated",
  "follow these steps",
  "take the average",
  "average your",
  "round to the",
  "you should measure",
  "you must measure",
];

/** Positive validation claims that must never appear; negated withholding is required instead. */
const FORBIDDEN_POSITIVE_CLAIMS = [
  "ensures fit",
  "guarantees fit",
  "proves fit",
  "validates fit",
  "fit is validated",
  "fit has been validated",
  "qualified to measure",
  "industry target is",
  "meets the standard",
];

function bodyTextOf(recipeId: string, fieldId: string): string {
  const entry = measurementHelpFor(recipeId, fieldId);
  if (!entry) throw new Error(`Missing help for ${recipeId} ${fieldId}`);
  return `${entry.meaning} ${entry.draftUse} ${entry.limits} ${entry.guardrailNote} ${entry.qualificationNote}`.toLowerCase();
}

describe("measurement help catalog", () => {
  it("covers every field definition of all twelve recipes exactly once", () => {
    expect(GARMENTS).toHaveLength(12);
    expect(Object.keys(MEASUREMENT_HELP).sort()).toEqual(GARMENTS.map((recipe) => recipe.name).sort());
    for (const recipe of GARMENTS) {
      const definitions = getFieldDefinitions(recipe.name);
      expect(definitions.length).toBeGreaterThan(0);
      const byField = MEASUREMENT_HELP[recipe.name];
      expect(Object.keys(byField!).sort()).toEqual(definitions.map((definition) => definition.id).sort());
      for (const definition of definitions) {
        const entry = measurementHelpFor(recipe.name, definition.id)!;
        expect(entry).toBeDefined();
        expect(entry.recipeId).toBe(recipe.name);
        expect(entry.fieldId).toBe(definition.id);
        expect(entry.inputKey).toBe(definition.inputKey);
        expect(entry.inputKind).toBe(definition.inputKind);
        expect(entry.label).toBe(definition.label);
        expect(entry.meaning).toBe(definition.meaning);
        expect(entry.referenceFrame).toBe(definition.referenceFrame);
        expect(entry.semanticKind).toBe(definition.semanticKind);
        expect(entry.guardrailNote).toContain(`${definition.min}–${definition.max} ${definition.unit}`);
        expect(entry.guardrailNote).not.toMatch(/industry standard|guardrail/i);
      }
    }
  });

  it("describes Hoodie shared ease and recipe-owned hood controls in context", () => {
    const definitions = getFieldDefinitions("hoodie");
    const ease = definitions.find(({ inputKey, inputKind }) => inputKey === "ease" && inputKind === "measurement")!;
    const easeHelp = measurementHelpFor("hoodie", ease.id)!;
    expect(easeHelp.draftUse).toContain("Ease adds room to the body and sleeves");
    const hoodHeight = definitions.find(({ inputKey, inputKind }) => inputKey === "hoodHeight" && inputKind === "option")!;
    const hoodHeightHelp = measurementHelpFor("hoodie", hoodHeight.id)!;
    expect(hoodHeightHelp.recipeId).toBe("hoodie");
    expect(hoodHeightHelp.inputKind).toBe("option");
    expect(hoodHeightHelp.meaning).toContain("same for every size");
    expect(hoodHeightHelp.techniqueQualified).toBe(false);
  });

  it("returns stable entries and explicit null for unknown or stale IDs", () => {
    const first = measurementHelpFor("tee", "body.chest-girth");
    const second = measurementHelpFor("tee", "body.chest-girth");
    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(measurementHelpFor("unknown-recipe", "body.chest-girth")).toBeNull();
    expect(measurementHelpFor("tee", "unknown-field")).toBeNull();
    expect(measurementHelpFor("tee", "")).toBeNull();
    expect(measurementHelpFor("", "body.chest-girth")).toBeNull();
    // Stale: a trouser-only target is not part of the tee route.
    expect(measurementHelpFor("tee", "target.finished-thigh-girth")).toBeNull();
    // Stale: a woven-only body input is not part of the skirt route.
    expect(measurementHelpFor("skirt", "body.neck-base-girth")).toBeNull();
    // Unknown recipe never throws and stays null on repeat.
    expect(measurementHelpFor("nope", "nope")).toBeNull();
    expect(measurementHelpFor("nope", "nope")).toBeNull();
  });

  it("marks every technique as unqualified with explicit withholding copy", () => {
    for (const recipe of GARMENTS) {
      for (const definition of getFieldDefinitions(recipe.name)) {
        const entry = measurementHelpFor(recipe.name, definition.id)!;
        expect(entry.techniqueQualified).toBe(false);
        expect(entry.qualificationNote).toContain("no tested home measuring method");
        expect(entry.limits).not.toMatch(/NOT_ASSESSED|gate G-/);
        expect(entry.limits.length).toBeGreaterThan(10);
        expect(entry.draftUse.length).toBeGreaterThan(20);
      }
    }
  });

  it("keeps shorts thigh and length help in finished-target and recipe-control terms", () => {
    const thigh = measurementHelpFor("shorts", "target.shorts-finished-thigh-girth")!;
    expect(thigh.semanticKind).toBe("GARMENT_MEASURE");
    expect(thigh.referenceFrame).toBe("finished-garment");
    expect(thigh.meaning).toContain("finished width you want around each leg");
    expect(thigh.draftUse).toContain("finished width you want");
    expect(thigh.limits).toContain("not your thigh measurement");

    const length = measurementHelpFor("shorts", "style.shorts.shorts-inseam")!;
    expect(length.inputKind).toBe("option");
    expect(length.draftUse).toContain("length of the leg from the crotch to the hem");
    expect(length.limits).toContain("up to 45 cm can pass the knee");
  });

  it("describes Jeans thigh, knee transition, and inseam as digital targets without Trouser mapping", () => {
    const thigh = measurementHelpFor("jeans", "target.jeans-finished-thigh-girth")!;
    const knee = measurementHelpFor("jeans", "target.jeans-finished-knee-transition-girth")!;
    const inseam = measurementHelpFor("jeans", "target.jeans-crotch-to-hem")!;
    for (const entry of [thigh, knee, inseam]) {
      expect(entry.techniqueQualified).toBe(false);
      expect(entry.qualificationNote).toContain("no tested home measuring method");
      expect(entry.limits).not.toContain("NOT_ASSESSED");
      expect(`${entry.draftUse} ${entry.limits}`.toLowerCase()).not.toContain("trouser");
    }
    expect(thigh.draftUse).toContain("finished width you want");
    expect(thigh.limits).toContain("not a body measurement");
    expect(knee.limits).toContain("not a body measurement");
    expect(knee.draftUse.toLowerCase()).not.toContain("52 percent");
    expect(knee.limits.toLowerCase()).not.toContain("52-percent");
    expect(inseam.draftUse).toContain("finished leg length below the crotch");
    expect(inseam.draftUse).toContain("sewn seam may measure slightly longer");
    expect(inseam.limits).toContain("not your body's inseam");
  });

  it("describes crewneck neckline controls against the crewneck draft", () => {
    const depth = measurementHelpFor("crewneck", "style.crewneck-front-neck-depth")!;
    const width = measurementHelpFor("crewneck", "style.crewneck-neckline-width-per-side")!;
    expect(depth.meaning).toContain("front crew neckline");
    expect(depth.draftUse).toContain("front neckline deeper");
    expect(depth.draftUse).not.toContain("tank");
    expect(width.draftUse).toContain("front and back necklines");
    expect(width.draftUse).not.toContain("tank");
    expect(measurementHelpFor("crewneck", "style.tank-neck-drop")).toBeNull();
  });

  it("describes Jogger inputs and recipe options without assigning anatomy to the inherited knee station", () => {
    const definitions = getFieldDefinitions("jogger");
    expect(definitions.map(({ inputKey }) => inputKey)).toEqual([
      "waist", "hip", "hipDepth", "crotchDepth", "thigh", "knee", "inseam", "ease",
      "frontRiseEase", "backRiseEase", "waistbandDepth", "thighEase", "kneeEase", "legOpening",
      "elasticWidth", "pocketOpening", "pocketAngle", "pocketBagDepth", "pocketDrop",
      "drawcordLength", "drawcordCutWidth", "drawcordExitSpacing", "drawcordExit",
    ]);
    const kneeDefinition = definitions.find(({ inputKey }) => inputKey === "knee")!;
    const knee = measurementHelpFor("jogger", kneeDefinition.id)!;
    expect(knee.recipeId).toBe("jogger");
    expect(knee.draftUse).toContain("Knee ease");
    expect(knee.techniqueQualified).toBe(false);

    const casingDefinition = definitions.find(({ inputKey }) => inputKey === "waistbandDepth")!;
    const casing = measurementHelpFor("jogger", casingDefinition.id)!;
    expect(casing.inputKind).toBe("option");
    expect(casing.meaning).toContain("elastic and drawcord");
  });

  it("describes the accepted Tee source methods without prescribing a home procedure", () => {
    const chest = measurementHelpFor("tee", "body.chest-girth")!;
    expect(chest.limits).toContain("No. 041");
    expect(chest.limits).toContain("armpit level");
    expect(chest.limits).toContain("not the fullest bust");
    expect(chest.limits).toContain("halfway through a breath");
    expect(chest.limits).toContain("standing");
    expect(chest.limits).toContain("no tested home method");
    expect(chest.limits).toContain("Korean Agency for Technology and Standards (KATS)");
    expect(chest.limits).toContain("KATRI report");
    expect(chest.limits).toContain("https://sizekorea.kr/human-info/meas-report?measDegree=8");
    expect(chest.limits).toContain("https://sizekorea.kr/support/pds/view?bbsCntntsSeq=725&currentPageNo=1");
    expect(chest.sources.map((source) => source.id)).toContain("SIZE-KOREA-8TH");
    expect(chest.techniqueQualified).toBe(false);

    const bicep = measurementHelpFor("tee", "body.upper-arm-girth")!;
    expect(bicep.limits).toContain("No. 036");
    expect(bicep.limits).toContain("relaxed right upper arm");
    expect(bicep.limits).toContain("armpit level");
    expect(bicep.limits).toContain("arm hanging");
    expect(bicep.limits).toContain("halfway through a breath");
    expect(bicep.limits).toContain("no tested home method");
    expect(bicep.limits).toContain("Korean Agency for Technology and Standards (KATS)");
    expect(bicep.limits).toContain("KATRI report");
    expect(bicep.limits).toContain("https://sizekorea.kr/human-info/meas-report?measDegree=8");
    expect(bicep.limits).toContain("https://sizekorea.kr/support/pds/view?bbsCntntsSeq=725&currentPageNo=1");
    expect(bicep.sources.map((source) => source.id)).toContain("SIZE-KOREA-8TH");
    expect(bicep.techniqueQualified).toBe(false);

    const fittedChest = measurementHelpFor("fitted", "body.chest-girth")!;
    expect(fittedChest.limits).not.toContain("G-chest-path");
    expect(fittedChest.sources.map((source) => source.id)).not.toContain("SIZE-KOREA-8TH");
  });

  it("cites only directly supporting sources with a fit-disclaiming scope", () => {
    for (const recipe of GARMENTS) {
      for (const definition of getFieldDefinitions(recipe.name)) {
        const entry = measurementHelpFor(recipe.name, definition.id)!;
        expect(entry.sources.length).toBeGreaterThanOrEqual(3);
        for (const source of entry.sources) {
          expect(ALLOWED_SOURCE_IDS.has(source.id)).toBe(true);
          expect(source.scope.length).toBeGreaterThan(0);
        }
      }
    }
    // Waist disagreement is evidenced by two distinct sites, not one authoritative path.
    const trouserWaist = measurementHelpFor("trouser", "body.girth-at-wear-line")!;
    expect(trouserWaist.sources.map((source) => source.id)).toContain("S06");
    expect(trouserWaist.sources.map((source) => source.id)).toContain("S08");
    expect(trouserWaist.limits.toLowerCase()).toContain("different waist lines");
    // Tank shoulder input is disclosed as not consumed by its pattern block.
    const tankShoulder = measurementHelpFor("tank", "body.shoulder-breadth")!;
    expect(tankShoulder.draftUse).toContain("not this tank's strap");
    expect(tankShoulder.draftUse).toContain("Strap width");
    const teeShoulder = measurementHelpFor("tee", "body.shoulder-breadth")!;
    expect(teeShoulder.meaning).toContain("outer tips of the shoulder bones");
    expect(teeShoulder.sources.map((source) => source.id)).toContain("CDC-NHANES-III");
    expect(teeShoulder.limits).toContain("examiner-operated sliding calipers");
    expect(teeShoulder.limits).toContain("reports biacromial breadth to 0.1 cm");
    expect(teeShoulder.limits).toContain("https://wwwn.cdc.gov/nchs/Data/Nhanes3/Manuals/anthro.pdf");
    expect(teeShoulder.qualificationNote).toContain("no tested home measuring method");
    // Skirt guided range keeps the Maxi contradiction visible without clamping.
    const skirtLength = measurementHelpFor("skirt", "target.skirt-waistline-to-hem")!;
    expect(skirtLength.guardrailNote).toContain("40–100 cm");
    expect(skirtLength.limits).toContain("Lengths above 100 cm are not available yet.");
    // Sleeve and trouser stations preserve the Slice 245 executed dispositions.
    expect(measurementHelpFor("tee", "target.sleeve-cap-to-hem")!.draftUse).toContain("includes the cap");
    expect(measurementHelpFor("trouser", "target.finished-thigh-girth")!.draftUse).toContain("width of the leg at the upper thigh");
    expect(measurementHelpFor("trouser", "target.trouser-finished-inseam")!.draftUse).toContain("reads slightly longer");
    expect(measurementHelpFor("woven-shirt", "body.neck-base-girth")!.draftUse).toContain("how wide the neckline is cut");
    expect(measurementHelpFor("woven-shirt", "target.top-hps-to-hem")!.limits)
      .toContain("The hip line has to stay above the hem.");
  });

  it("contains no invented procedure, ease, target, or fit-validation copy", () => {
    for (const recipe of GARMENTS) {
      for (const definition of getFieldDefinitions(recipe.name)) {
        const text = bodyTextOf(recipe.name, definition.id);
        for (const fragment of FORBIDDEN_PROCEDURE_FRAGMENTS) {
          expect(text).not.toContain(fragment);
        }
        for (const claim of FORBIDDEN_POSITIVE_CLAIMS) {
          expect(text).not.toContain(claim);
        }
        // Concise novice copy: no dossier dump in any single entry.
        const entry = measurementHelpFor(recipe.name, definition.id)!;
        expect(entry.meaning.length).toBeLessThan(300);
        expect(entry.draftUse.length).toBeLessThan(600);
        expect(entry.limits.length).toBeLessThan(600);
        expect(entry.guardrailNote.length).toBeLessThan(300);
      }
    }
  });

  it("exposes an immutable lookup", () => {
    expect(Object.isFrozen(MEASUREMENT_HELP)).toBe(true);
    for (const recipe of GARMENTS) {
      const byField = MEASUREMENT_HELP[recipe.name]!;
      expect(Object.isFrozen(byField)).toBe(true);
      for (const definition of getFieldDefinitions(recipe.name)) {
        const entry = byField[definition.id]!;
        expect(Object.isFrozen(entry)).toBe(true);
        expect(Object.isFrozen(entry.sources)).toBe(true);
      }
    }
  });

  it("uses cap-base sleeve-length meaning for F06 without changing legacy fitted wording", () => {
    const generic = measurementHelpFor("fitted", "target.sleeve-cap-to-hem")!;
    const f06 = measurementHelpFor("fitted", "target.sleeve-cap-to-hem", FITTED_CAP_SLEEVE_ENTRY_ID)!;

    expect(generic.label).toBe("Sleeve length (cap to hem target)");
    expect(generic.limits).toContain("cap");
    expect(f06.label).toBe("Sleeve length below modeled cap base");
    expect(f06.meaning).toContain("base of the sleeve cap to the hem");
    expect(f06.draftUse).toContain("how far below the cap");
    expect(f06.guardrailNote).toContain("8 to 10 cm in 1 cm steps");
    expect(f06.limits).not.toContain("cap");
  });

  it("uses the F07 digital style boundary without implying anatomical sleeve placement", () => {
    const generic = measurementHelpFor("fitted", "target.sleeve-cap-to-hem")!;
    const f07 = measurementHelpFor("fitted", "target.sleeve-cap-to-hem", FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID)!;

    expect(f07.label).toBe("Sleeve length below modeled cap base");
    expect(f07.meaning).toContain("base of the sleeve cap");
    expect(f07.draftUse).toContain("how far below the cap");
    expect(f07.limits).toContain("Three-quarter does not say where it will end");
    expect(f07.guardrailNote).toContain("34 to 44 cm in 1 cm steps");
    expect(f07.limits).not.toContain("cap");
    expect(generic.label).toBe("Sleeve length (cap to hem target)");
  });

  it("uses N02 neckline meaning only for the High-neck Tank starter", () => {
    const generic = measurementHelpFor("tank", "style.tank-neck-drop")!;
    const n01 = measurementHelpFor("tank", "style.tank-neck-drop", "tank-classic-scoop-digital-v1")!;
    const n02 = measurementHelpFor("tank", "style.tank-neck-drop", "tank-high-neck-digital-v1")!;

    expect(n02.label).toBe("Additional front neckline drop");
    expect(n02.meaning).toContain("high front neckline");
    expect(n02.meaning).toContain("At 0 it sits 5 cm higher");
    expect(n02.draftUse).toContain("Only the front neckline changes");
    expect(n02.guardrailNote).toContain("0–18 cm in 0.5 cm steps");
    expect(n02.techniqueQualified).toBe(false);
    expect(n02.qualificationNote).toContain("no tested home measuring method");
    expect(n02).not.toBe(generic);
    expect(n01).toBe(generic);
    expect(n01.label).toBe("Neck scoop depth");
  });

  it("explains N05 front-drop help without turning the software value into a physical target", () => {
    const n05 = measurementHelpFor("tank", "style.tank-neck-drop", TANK_N05_ENTRY_ID)!;

    expect(n05.label).toBe("Front neckline drop");
    expect(n05.meaning).toContain("front V deeper");
    expect(n05.limits).toContain("not a body measurement");
    expect(n05.draftUse).toContain("neckline width adjustment");
    expect(n05.draftUse).toContain("back stays a crew neck");
    expect(n05.guardrailNote).toContain("0–18 cm");
    expect(n05.techniqueQualified).toBe(false);
    expect(n05).not.toBe(measurementHelpFor("tank", "style.tank-neck-drop"));
  });
});
