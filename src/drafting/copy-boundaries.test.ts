// Boundary checks for the numbers the guidance sentences state: too little, too much,
// exactly at the limit, and several notes together. Each states a number only where
// the rule that produces it supports it, so the number is checked against the rule,
// not against a sentence.
import { describe, expect, it } from "vitest";
import {
  FITTED, JOGGER_DEFAULT_OPTIONS, POLO, SKIRT, STANDARD_M, TANK, TEE, TEE_RAGLAN, TROUSER, JEANS,
  TSHIRT_POMS, draftTshirt, joggerGuidance, draftJogger, poloGuidance, draftPolo, skirtGuidance, draftSkirt,
  trouserGuidance, draftTrouserWithPockets, tankGuidance, draftTank, hasConflictingTeeNecklineOptions,
  TEE_V_NECK_DROP_OPTION_ID, TEE_SCOOP_NECK_DROP_OPTION_ID, easeRange, armholeDepthCheck, draftJeansWithGuidance,
  skirtProblemText, SKIRT_CIRCLE_FULLNESS_OPTION_ID, SKIRT_GATHER_RATIO_OPTION_ID, SKIRT_CASING_DEPTH_OPTION_ID,
  SKIRT_BOX_PLEAT_COUNT_OPTION_ID, SKIRT_BOX_PLEAT_SPACING_OPTION_ID,
} from "./index";
import { guide } from "../guidance";
import { bandName, rangeCorrection, rangeText, screenFabricName, screenLabel } from "../guidance/wording";
import { lowerBodyText } from "./lower-body-wording";

const finishedChest = (ease: number): number => {
  const m = { ...STANDARD_M, ease };
  const pom = TSHIRT_POMS.find((p) => p.label === "Body chest (finished)")!;
  return pom.measure(draftTshirt(m));
};

describe("what the ease sentence says about the chest", () => {
  it.each([-8, -0.5, 0, 2, 4.5])("matches the drafted chest at %s cm ease", (ease) => {
    const note = easeRange({ ...STANDARD_M, ease }, "tee")!;
    const difference = finishedChest(ease) - STANDARD_M.chest;
    expect(difference).toBeCloseTo(ease, 6);
    if (ease < 0) expect(note.text).toContain(`Finished chest is ${Math.abs(difference)} cm smaller than your chest`);
    else if (ease === 0) expect(note.text).toContain("matches your chest");
    else expect(note.text).toContain(`is ${difference} cm larger than your chest`);
    expect(note.level).toBe("warn");
  });

  it("is silent at both ends of 5 to 16 cm and speaks just outside", () => {
    expect(easeRange({ ...STANDARD_M, ease: 4.99 })?.level).toBe("warn");
    expect(easeRange({ ...STANDARD_M, ease: 5 })).toBeNull();
    expect(easeRange({ ...STANDARD_M, ease: 16 })).toBeNull();
    const high = easeRange({ ...STANDARD_M, ease: 16.01 })!;
    expect(high.level).toBe("info");
    expect(finishedChest(16.01) - STANDARD_M.chest).toBeCloseTo(16.01, 6);
  });

  it("never blocks above 16 cm for any garment that shares the rule", () => {
    for (const recipe of [TEE, FITTED, TANK, POLO, TEE_RAGLAN]) {
      const m = { ...STANDARD_M, ease: 20, bicep: 38 };
      const block = recipe.draft(m, {});
      const ease = recipe.guidance(block, m, {}).filter((note) => note.field === "ease");
      expect(ease.every((note) => note.level === "info")).toBe(true);
    }
  });

  it("uses a factual chest comparison for the Tee and preserves the other recipe wording", () => {
    const label = (recipe: typeof TEE) => {
      const m = { ...STANDARD_M, ease: 0 };
      return recipe.guidance(recipe.draft(m, {}), m, {}).find((note) => note.field === "ease")?.text ?? "";
    };
    expect(label(TEE)).toContain("Finished chest matches your chest.");
    expect(label(FITTED)).toMatch(/^The fitted tee /);
    expect(label(TANK)).toMatch(/^The tank /);
    expect(label(POLO)).toMatch(/^The polo /);
    expect(label(TEE_RAGLAN)).toContain("Finished chest matches your chest.");
  });
});

describe("armhole depth, shoulder and cap limits", () => {
  it.each([150, 120, 93.3, 80.1])("states a minimum underarm drop that clears the rule at chest %s", (chest) => {
    const m = { ...STANDARD_M, chest, armholeDepth: 5 };
    const stated = Number(/at least ([\d.]+) cm/.exec(armholeDepthCheck(m)!.text)![1]);
    expect(armholeDepthCheck({ ...m, armholeDepth: stated })).toBeNull();
    expect(armholeDepthCheck({ ...m, armholeDepth: stated - 0.1 })).not.toBeNull();
  });

  it("holds exactly at the drop limit", () => {
    expect(armholeDepthCheck({ ...STANDARD_M, chest: 96, armholeDepth: 12 })).toBeNull();
    expect(armholeDepthCheck({ ...STANDARD_M, chest: 96, armholeDepth: 11.99 })).not.toBeNull();
  });

  it("lists several faults together, each on its own field", () => {
    const m = { ...STANDARD_M, chest: 150, ease: -8, armholeDepth: 12, shoulderWidth: 80 };
    const fields = TEE.guidance(TEE.draft(m, {}), m, {}).map((note) => note.field);
    expect(fields).toEqual(expect.arrayContaining(["ease", "armholeDepth", "shoulderWidth"]));
    expect(new Set(fields).size).toBe(fields.length);
  });

  it("does not claim the chest size when Classic chest ease sets it", () => {
    const m = { ...STANDARD_M, ease: -8 };
    const options = { chestEase: 10 };
    const note = TEE.guidance(TEE.draft(m, options), m, options).find((n) => n.field === "ease")!;
    expect(note.level).toBe("warn");
    expect(note.text).toBe("Sleeve width is 4 cm smaller than your bicep. For more room in the sleeve, set Ease to at least 5 cm.");
    expect(note.text).not.toContain("chest");
  });
});

describe("skirt ease and shape", () => {
  it("is silent from 2 to 12 cm and speaks just outside, naming where it applies", () => {
    const at = (ease: number, options = {}) => {
      const m = { ...STANDARD_M, ease };
      return skirtGuidance(draftSkirt(m, options), m, options).find((note) => note.field === "ease");
    };
    expect(at(2)).toBeUndefined();
    expect(at(12)).toBeUndefined();
    expect(at(1.99)).toMatchObject({ level: "warn" });
    expect(at(12.01)).toMatchObject({ level: "info" });
    expect(at(-3)!.text).toContain("3 cm smaller than the body around the waist and hip");
    expect(at(0)!.text).toContain("measures the same as the body");
    expect(at(1)!.text).toContain("only 1 cm larger");
    expect(at(1, { [SKIRT_GATHER_RATIO_OPTION_ID]: 1.5, [SKIRT_CASING_DEPTH_OPTION_ID]: 4 })!.text)
      .toContain("around the hip,");
  });

  it("keeps the circle skirt's own field for each fault", () => {
    const options = { [SKIRT_CIRCLE_FULLNESS_OPTION_ID]: 100 };
    const fieldFor = (m: typeof STANDARD_M) => skirtGuidance({} as ReturnType<typeof draftSkirt>, m, options)[0]?.field;
    expect(fieldFor({ ...STANDARD_M, waist: Number.NaN })).toBe("waist");
    expect(fieldFor({ ...STANDARD_M, ease: Number.NaN })).toBe("ease");
    expect(fieldFor({ ...STANDARD_M, length: 0 })).toBe("length");
    expect(skirtGuidance({} as ReturnType<typeof draftSkirt>, STANDARD_M, { [SKIRT_CIRCLE_FULLNESS_OPTION_ID]: 12 })[0]?.field)
      .toBe(`option-${SKIRT_CIRCLE_FULLNESS_OPTION_ID}`);
  });

  it("translates a draft problem for the screen without losing the original", () => {
    expect(skirtProblemText("K05 total tier count must be 2, 3 or 4; the saved value is retained until corrected"))
      .toBe("Total skirt tiers: choose 2, 3 or 4.");
    expect(skirtProblemText("K06 front overlap (60 cm) must be smaller than the 30 cm modeled digital front width. Reduce."))
      .toContain("below 30 cm");
    expect(skirtProblemText("something unexpected")).toBe("something unexpected");
    const options = { [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: 12, [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: 3 };
    expect(() => draftSkirt(STANDARD_M, options)).toThrow(/Reduce guide spacing/);
  });
});

describe("limits the sentence states for polo and jogger", () => {
  it("states a placket maximum that clears the rule and one step above does not", () => {
    const m = { ...STANDARD_M, length: 30 };
    const base = { placketLength: 21, sideVentDepth: 0, backHemDrop: 0 };
    const notesFor = (options: typeof base) => poloGuidance(draftPolo(m, options), m, options)
      .filter((n) => n.field === "option-placketLength");
    const stated = Number(/Shorten it to ([\d.]+) cm or less/.exec(notesFor(base)[0]!.text)![1]);
    expect(notesFor({ ...base, placketLength: stated })).toEqual([]);
    expect(notesFor({ ...base, placketLength: stated + 0.5 }).length).toBeGreaterThan(0);
  });

  it("states a side vent maximum that clears the rule", () => {
    const base = { sideVentDepth: 60, backHemDrop: 0 };
    const text = poloGuidance(draftPolo(STANDARD_M, base), STANDARD_M, base).find((n) => /less than 4 cm of side seam/.test(n.text))!.text;
    const stated = Number(/Use ([\d.]+) cm or less/.exec(text)![1]);
    const ok = { sideVentDepth: stated, backHemDrop: 0 };
    expect(poloGuidance(draftPolo(STANDARD_M, ok), STANDARD_M, ok).some((n) => /less than 4 cm of side seam/.test(n.text))).toBe(false);
  });

  it("states a casing depth that clears the elastic and drawcord rule", () => {
    const base = { ...JOGGER_DEFAULT_OPTIONS, waistbandDepth: 5, elasticWidth: 5, drawcordCutWidth: 5 };
    const text = joggerGuidance(draftJogger(STANDARD_M, base), STANDARD_M, base).find((n) => /too shallow for the elastic/.test(n.text))!.text;
    const stated = Number(/to at least ([\d.]+) cm/.exec(text)![1]);
    const ok = { ...base, waistbandDepth: stated };
    expect(joggerGuidance(draftJogger(STANDARD_M, ok), STANDARD_M, ok).some((n) => /too shallow for the elastic/.test(n.text))).toBe(false);
    expect(joggerGuidance(draftJogger(STANDARD_M, { ...base, waistbandDepth: stated - 0.1 }), STANDARD_M,
      { ...base, waistbandDepth: stated - 0.1 }).some((n) => /too shallow for the elastic/.test(n.text))).toBe(true);
  });

  it("reads the same lower-body fault the same way on trousers, jeans and joggers", () => {
    const m = { ...STANDARD_M, waist: 100, hip: 100 };
    const expected = lowerBodyText.waistHip(100, 100);
    expect(trouserGuidance(draftTrouserWithPockets(m, {}), m, {}).map((n) => n.text)).toContain(expected);
    expect(joggerGuidance(draftJogger(m, JOGGER_DEFAULT_OPTIONS), m, JOGGER_DEFAULT_OPTIONS).map((n) => n.text)).toContain(expected);
    expect(draftJeansWithGuidance(m, {}).notes.map((n) => n.text)).toContain(expected);
  });
});

describe("shared wording helpers", () => {
  it("writes ranges with a true minus, a unit and an optional step", () => {
    expect(rangeText(-30, 30)).toBe("from −30 to 30");
    expect(rangeText(75, 90, "%")).toBe("from 75 to 90%");
    expect(rangeText(0, 1.5, "cm", 0.1)).toBe("from 0 to 1.5 cm in steps of 0.1");
    expect(rangeCorrection("Ease", -30, 30)).toBe("Ease: enter a number from −30 to 30.");
  });

  it("names a band by its role", () => {
    expect(bandName("cuffLeft")).toBe("left cuff");
    expect(bandName("hemBand")).toBe("hem band");
    expect(bandName("unknown")).toBe("band");
  });

  it("keeps a conflicting V and scoop neckline in one shared sentence", () => {
    const conflicting = { [TEE_V_NECK_DROP_OPTION_ID]: 7, [TEE_SCOOP_NECK_DROP_OPTION_ID]: 5 };
    expect(hasConflictingTeeNecklineOptions(conflicting)).toBe(true);
    const texts = TEE.guidance(TEE.draft(STANDARD_M, conflicting), STANDARD_M, conflicting)
      .filter((note) => note.level === "warn").map((note) => note.text);
    expect(new Set(texts).size).toBe(1);
  });
});

describe("no routine caveat reaches the screen in any garment", () => {
  it("has none in the notes for each recipe's default and a faulty draft", () => {
    const caveat = /does not assess|not a fit|software (check|guardrail|warning)|physical fit|unvalidated|not validated|not an industry/i;
    for (const recipe of [TEE, FITTED, TANK, POLO, SKIRT, TROUSER, JEANS]) {
      for (const m of [STANDARD_M, { ...STANDARD_M, ease: -8, chest: 150, armholeDepth: 12, waist: 120 }]) {
        let notes: ReturnType<typeof guide> = [];
        try { notes = guide(recipe, m); } catch { /* an undrawable draft has no notes to read */ }
        for (const note of notes) expect(note.text).not.toMatch(caveat);
      }
    }
    expect(tankGuidance(draftTank(STANDARD_M), STANDARD_M).length).toBe(0);
  });
});

describe("screenLabel", () => {
  it("leaves the software word out of what the screen says", () => {
    expect(screenLabel("Back armhole cut-in (digital)")).toBe("Back armhole cut-in");
    expect(screenLabel("Digital casing depth")).toBe("Casing depth");
    expect(screenLabel("Body hem-band opening length (walked, digital)")).toBe("Body hem-band opening length (walked)");
    expect(screenLabel("Pouch height (digital; 0 when omitted)")).toBe("Pouch height (0 when omitted)");
    expect(screenLabel("Upper tier waist edge (modeled digital width)")).toBe("Upper tier waist edge (modeled width)");
    expect(screenLabel("Front waist width including digital overlap")).toBe("Front waist width including overlap");
    expect(screenLabel("Chest")).toBe("Chest");
  });

  it("is what a correction sentence names, and the stored label is unchanged", () => {
    expect(rangeCorrection("Shelf hem below underarm (digital)", 2, 15, "cm", 1))
      .toBe("Shelf hem below underarm: enter a number from 2 to 15 cm in steps of 1.");
    expect(TANK.options!.find((option) => option.label.includes("Shelf hem"))!.label).toBe("Shelf hem below underarm (digital)");
  });
});

describe("screen words for stored names (S1347 FIX3)", () => {
  it("drops the (software setting) suffix and the width-seed note on screen only", () => {
    expect(screenLabel("Waist gathering ratio (software setting)")).toBe("Waist gathering ratio");
    expect(rangeCorrection("Circle fullness (software setting)", 25, 100, "%", 25))
      .toBe("Circle fullness: enter a number from 25 to 100% in steps of 25.");
    expect(screenFabricName("Stable sweatshirt knit (10% width seed)")).toBe("Stable sweatshirt knit");
    expect(screenFabricName("Cotton jersey")).toBe("Cotton jersey");
  });
});

it("retains the name of an unlisted lower-body measurement in its correction", () => {
  expect(lowerBodyText.blankMeasurement("Seat arc")).toBe("Seat arc: enter a number.");
  expect(lowerBodyText.notPositive("Seat arc", 0)).toBe("Seat arc is 0 cm. Enter a number above 0.");
});
