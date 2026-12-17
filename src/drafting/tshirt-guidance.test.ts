import { describe, it, expect } from "vitest";
import { point } from "../geometry";
import { Block, Piece, STANDARD_M, block, draftTshirt, draftFitted } from "./index";
import type { Measurements } from "./measurements";
import { draftPolo, poloGuidance } from "./polo";
import { fittedGuidance } from "./fitted";
import { draftTank, tankGuidance } from "./tank";
import type { Note } from "../guidance/note";
import { armholeMatch, easeRange, armholeDepthCheck, shoulderCheck, sleevedTopGuidance, teeArmholeLengthNote } from "./tshirt-guidance";

// A tiny fake block whose armhole and cap edges have chosen lengths, so we can drive
// armholeMatch into each outcome deterministically.
function blockWith(armholeHalf: number, capHalf: number): Block {
  const armPiece = (name: string, len: number): Piece => ({
    name,
    onFold: true,
    edges: [{ kind: "line", name: "armhole", start: point(0, 0), end: point(0, len) }],
  });
  const sleeve: Piece = {
    name: "sleeve",
    onFold: false,
    edges: [
      { kind: "line", name: "capLeft", start: point(0, 0), end: point(0, capHalf) },
      { kind: "line", name: "capRight", start: point(0, 0), end: point(0, capHalf) },
    ],
  };
  return block({ front: armPiece("front", armholeHalf), back: armPiece("back", armholeHalf), sleeve }, []);
}

describe("armholeMatch", () => {
  it("says nothing when the cap matches, up to both limits", () => {
    // armhole 40; cap 39, 42 and 44 give -1, +2 and +4
    for (const cap of [19.5, 21, 22]) expect(armholeMatch(blockWith(20, cap))).toBeNull();
  });
  it("warns when the cap is too long (bicep too wide)", () => {
    const note = armholeMatch(blockWith(20, 26))!; // diff +12
    expect(note).toMatchObject({ level: "warn", field: "bicep" });
    expect(note.text).toContain("12.0 cm longer");
    expect(armholeMatch(blockWith(20, 22.25))?.level).toBe("warn"); // just over +4
  });
  it("warns when the cap is too short", () => {
    const note = armholeMatch(blockWith(20, 15))!; // diff -10
    expect(note).toMatchObject({ level: "warn", field: "bicep" });
    expect(note.text).toContain("10.0 cm shorter");
    expect(armholeMatch(blockWith(20, 19.25))?.level).toBe("warn"); // just under -1
  });
});

describe("easeRange", () => {
  it("blocks below 5 cm, saying smaller only for negative ease and naming the value that clears it", () => {
    for (const ease of [-8, 0, 2, 4.5]) {
      const note = easeRange({ ...STANDARD_M, ease })!;
      expect(note).toMatchObject({ level: "warn", field: "ease" });
      expect(note.text).toContain("set Ease to at least 5 cm");
      expect(note.text.includes("smaller")).toBe(ease < 0);
    }
    expect(easeRange({ ...STANDARD_M, ease: -8 })!.text).toContain("8 cm smaller");
    expect(easeRange({ ...STANDARD_M, ease: 4.5 })!.text).toContain("4.5 cm bigger");
  });

  it("only informs above 16 cm and names the garment", () => {
    // Every sleeved top now uses the Tee's form (S1347 DZ-W3).
    const note = easeRange({ ...STANDARD_M, ease: 16.5 }, "tank")!;
    expect(note).toMatchObject({ level: "info", field: "ease" });
    expect(note.text).toBe("The tank is 16.5 cm bigger than your chest, for a loose shape. For a closer shape, set Ease to 16 cm or less.");
  });

  it("says nothing from 5 to 16 cm", () => {
    for (const ease of [5, 13, 16]) expect(easeRange({ ...STANDARD_M, ease })).toBeNull();
  });

  it("makes no claim about the chest size when a separate chest ease sets it", () => {
    const low = easeRange({ ...STANDARD_M, ease: -8 }, "tee", { chestEase: 10 })!;
    expect(low).toMatchObject({ level: "warn", field: "ease" });
    expect(low.text).not.toContain("smaller");
    const high = easeRange({ ...STANDARD_M, ease: 20 }, "tee", { chestEase: 10 })!;
    expect(high.level).toBe("info");
    expect(high.text).not.toContain("larger");
  });
});

describe("armholeDepthCheck", () => {
  it("warns when the armhole is too shallow", () => {
    expect(armholeDepthCheck({ ...STANDARD_M, armholeDepth: 10 })?.level).toBe("warn");
  });
  it("says nothing at a healthy depth", () => {
    expect(armholeDepthCheck(STANDARD_M)).toBeNull();
  });
});

describe("shoulderCheck", () => {
  it("warns when the shoulder runs past the side seam", () => {
    // Without a garment whose geometry is known, no figure is claimed (S1347 DZ-W4).
    const note = shoulderCheck({ ...STANDARD_M, shoulderWidth: 70, chest: 80, ease: 0 });
    expect(note?.level).toBe("warn");
    expect(note?.text).toBe("Shoulder width is more than half the finished chest. Reduce Shoulder width or increase Ease.");
    expect(note?.field).toBe("shoulderWidth");
  });
  it("says nothing for a normal shoulder", () => {
    expect(shoulderCheck(STANDARD_M)).toBeNull();
  });
});

describe("sleevedTopGuidance", () => {
  it("returns nothing when every check passes, and several notes together when they do not", () => {
    expect(sleevedTopGuidance(draftTshirt(STANDARD_M), STANDARD_M)).toEqual([]);
    const bad = { ...STANDARD_M, chest: 150, armholeDepth: 12, ease: -8 };
    const fields = sleevedTopGuidance(draftTshirt(bad), bad).map((note) => note.field);
    expect(fields).toEqual(expect.arrayContaining(["ease", "armholeDepth"]));
  });
  it("works for the fitted block too (shared sleeved-top guidance)", () => {
    expect(() => sleevedTopGuidance(draftFitted(STANDARD_M), STANDARD_M)).not.toThrow();
  });
});

// S1347 mentor copy: each sentence states the drafted change and the one value that clears it.
describe("Tee ease copy (S1347)", () => {
  const C100 = { ...STANDARD_M, chest: 100, bicep: 38 };
  it.each([
    [-8, "warn", "The tee is 8 cm smaller than your chest. The fabric has to stretch just to go around you. For more room, set Ease to at least 5 cm."],
    [0, "warn", "The tee is exactly your chest measurement, with no extra room. For more room, set Ease to at least 5 cm."],
    [3, "warn", "The tee is only 3 cm bigger than your chest, so there is little room. For more room, set Ease to at least 5 cm."],
    [17, "info", "The tee is 17 cm bigger than your chest, for a loose shape. For a closer shape, set Ease to 16 cm or less."],
  ] as const)("without Classic chest ease, at %s cm", (ease, level, text) => {
    expect(easeRange({ ...C100, ease }, "tee")).toEqual({ level, field: "ease", text });
  });

  it("says nothing inside 5 to 16 cm", () => {
    expect(easeRange({ ...C100, ease: 10 }, "tee")).toBeNull();
  });

  it.each([
    [-8, "warn", "Classic chest ease gives the chest 10 cm of room. Ease still sets the sleeve: at −8 cm the sleeve is 4 cm narrower than your bicep. For more room in the sleeve, set Ease to at least 5 cm."],
    [0, "warn", "Classic chest ease gives the chest 10 cm of room. Ease still sets the sleeve: at 0 cm the sleeve is exactly your bicep measurement. For more room in the sleeve, set Ease to at least 5 cm."],
    [3, "warn", "Classic chest ease gives the chest 10 cm of room. Ease still sets the sleeve: at 3 cm the sleeve is only 1.5 cm wider than your bicep. For more room in the sleeve, set Ease to at least 5 cm."],
    [17, "info", "Classic chest ease gives the chest 10 cm of room. Ease still sets the sleeve: at 17 cm the sleeve is 8.5 cm wider than your bicep. For a closer sleeve, set Ease to 16 cm or less."],
  ] as const)("with Classic chest ease 10, at %s cm, describes the sleeve the draft makes", (ease, level, text) => {
    const note = easeRange({ ...C100, ease }, "tee", { chestEase: 10 })!;
    expect(note).toEqual({ level, field: "ease", text });
    expect(note.text).not.toContain("smaller than your chest");
    // The stated sleeve difference is the drafted one: sleeve width = bicep + ease ÷ 2.
    const sleeve = draftTshirt({ ...C100, ease }).roles.sleeve!;
    const xs = sleeve.edges.flatMap((edge) => edge.kind === "line" ? [edge.start.x, edge.end.x]
      : [edge.curve.start.x, edge.curve.end.x]);
    const drafted = Math.max(...xs) - Math.min(...xs) - C100.bicep;
    expect(drafted).toBeCloseTo(ease / 2, 6);
  });
});

describe("Tee shoulder check (S1347, owner decision 2026-12-03)", () => {
  const tee = (shoulderWidth: number, ease: number) => ({ ...STANDARD_M, chest: 100, shoulderWidth, ease });

  it("names the drafted limit and both fixes at the real trigger, and either fix clears it", () => {
    const note = shoulderCheck(tee(52, -8), "tee")!;
    expect(note).toEqual({
      level: "warn", field: "shoulderWidth",
      text: "On the front and back, the shoulder ends 3 cm past the side seam, so the armhole has to turn back in. " +
        "Set Shoulder width to 46 cm or less, or Ease to at least 4 cm.",
    });
    expect(shoulderCheck(tee(46, -8), "tee")).toBeNull();
    expect(shoulderCheck(tee(52, 4), "tee")).toBeNull();
  });

  it("reads Classic chest ease when it is set, like the drafted side seam", () => {
    // Shoulder at 26 cm, side seam at (100 + 10) ÷ 4 = 27.5 cm: inside, so no note.
    expect(shoulderCheck(tee(52, -8), "tee", 10)).toBeNull();
    expect(sleevedTopGuidance(draftTshirt(tee(52, -8)), tee(52, -8), "front", "tee", 10)
      .map((note) => note.field)).not.toContain("shoulderWidth");
    const past = shoulderCheck(tee(54, 5), "tee", 7)!;
    // Shoulder 27 cm against a side seam at (100 + 7) ÷ 4 = 26.75 cm.
    expect(past.text).toBe("On the front and back, the shoulder ends 0.3 cm past the side seam, so the armhole has to turn back in. " +
      "Set Shoulder width to 53.5 cm or less, or Classic chest ease to at least 8 cm.");
    expect(shoulderCheck(tee(53.5, 5), "tee", 7)).toBeNull();
    expect(shoulderCheck(tee(54, 5), "tee", 8)).toBeNull();
    // A Classic chest ease the field cannot hold (it allows up to 12 cm) is not offered.
    const wide = shoulderCheck(tee(58, -8), "tee", 10)!;
    expect(wide.text).toMatch(/Set Shoulder width to 55 cm or less.$/);
    expect(shoulderCheck(tee(55, -8), "tee", 10)).toBeNull();
  });

  // Boundary: shoulder ÷ 2 = (chest + effective ease) ÷ 4, i.e. shoulder = 55 at chest 100 and ease 10.
  it.each([
    ["off", undefined, -999, 10],
    ["on", 10, -8, 10],
  ] as const)("with the override %s, fires only just above the boundary", (_mode, chestEase, ease, effective) => {
    const limit = (100 + effective) / 2;
    expect(shoulderCheck(tee(limit - 0.1, chestEase === undefined ? effective : ease), "tee", chestEase)).toBeNull();
    expect(shoulderCheck(tee(limit, chestEase === undefined ? effective : ease), "tee", chestEase)).toBeNull();
    const above = shoulderCheck(tee(limit + 0.1, chestEase === undefined ? effective : ease), "tee", chestEase)!;
    expect(above).toMatchObject({ level: "warn", field: "shoulderWidth" });
    const [, shoulder, other] = /Shoulder width to ([\d.]+) cm or less, or .* to at least (-?[\d.]+) cm/.exec(above.text)!;
    expect(shoulderCheck(tee(Number(shoulder), chestEase === undefined ? effective : ease), "tee", chestEase)).toBeNull();
    expect(shoulderCheck(tee(limit + 0.1, chestEase === undefined ? Number(other) : ease), "tee",
      chestEase === undefined ? undefined : Number(other))).toBeNull();
  });

  it("states no figure where the garment's geometry is not known", () => {
    expect(shoulderCheck(tee(52, -8))!.text).toMatch(/^Shoulder width is more than half the finished chest.*Reduce Shoulder width or increase Ease\.$/);
    expect(shoulderCheck(tee(52, -8))!.text).not.toMatch(/cannot be shaped|\d/);
  });
});

describe("Tee guidance wording (S1347)", () => {
  it("never says the body cannot be shaped, nor adds a routine fit caveat", () => {
    for (const ease of [-8, 0, 3, 10, 17]) for (const chestEase of [undefined, 10]) {
      for (const shoulderWidth of [45, 52, 60]) {
        const m = { ...STANDARD_M, ease, shoulderWidth, armholeDepth: 12, bicep: 50 };
        const texts = sleevedTopGuidance(draftTshirt(m), m, "front", "tee", chestEase).map((note) => note.text).join(" ");
        expect(texts).not.toMatch(/cannot be shaped there|may pull|stretches enough|will fit|fits you|comfortable/i);
      }
    }
  });

});

// S1347 DZ-W3/W4: the sleeved tops outside the Tee print a figure only where their drafted
// front and back confirm it on a C100 fixture; both named shoulder fixes clear the rule.
describe("Sleeved tops outside the Tee (S1347 DZ-W3, DZ-W4)", () => {
  type Garment = {
    readonly label: string;
    readonly draft: (m: Measurements) => Block;
    readonly guide: (b: Block, m: Measurements) => Note[];
    readonly front: string;
  };
  const GARMENTS: readonly Garment[] = [
    { label: "polo", draft: (m) => draftPolo(m), guide: (b, m) => poloGuidance(b, m), front: "front" },
    { label: "fitted tee", draft: (m) => draftFitted(m), guide: (b, m) => fittedGuidance(b, m), front: "front" },
    { label: "fitted tee", draft: (m) => draftFitted(m, { princessSeamShaping: 1 }),
      guide: (b, m) => fittedGuidance(b, m, { princessSeamShaping: 1 }), front: "frontSide" },
    { label: "tank", draft: (m) => draftTank(m), guide: (b, m) => tankGuidance(b, m), front: "front" },
  ];
  const C100 = (ease: number, shoulderWidth = STANDARD_M.shoulderWidth): Measurements =>
    ({ ...STANDARD_M, chest: 100, ease, shoulderWidth });
  const edgeEnd = (piece: Piece, name: string) => {
    const edge = piece.edges.find((candidate) => candidate.name === name)!;
    return edge.kind === "line" ? edge.end : edge.curve.end;
  };
  const noteFor = (g: Garment, m: Measurements, field: string) => g.guide(g.draft(m), m).find((note) => note.field === field);

  it.each(GARMENTS.map((g) => [`${g.label} (${g.front})`, g] as const))(
    "%s: prints the ease difference only where finished chest = chest + Ease", (_name, g) => {
      for (const ease of [-8, 0, 3, 17]) {
        const m = C100(ease);
        const block = g.draft(m);
        // Both pieces are cut on the fold (or the side piece is mirrored): the underarm point is a quarter.
        const frontUnderarm = edgeEnd(block.roles[g.front]!, "armhole").x;
        const backUnderarm = edgeEnd(block.roles.back!, "armhole").x;
        expect(frontUnderarm).toBeCloseTo((100 + ease) / 4, 6);
        expect(backUnderarm).toBeCloseTo((100 + ease) / 4, 6);
        const text = noteFor(g, m, "ease")!.text;
        expect(text).not.toMatch(/may pull across|stretches enough|start with/);
        expect(text).toMatch(new RegExp(`^The ${g.label} `));
        const printed = /(\d+(?:\.\d+)?) cm (smaller|bigger)/.exec(text);
        if (g.front === "frontSide") {
          // The princess front's two pieces do not add to a quarter at the underarm: no figure.
          expect(printed).toBeNull();
          expect(text).toContain(ease > 16 ? "set Ease to 16 cm or less" : "set Ease to at least 5 cm");
        } else if (ease === 0) {
          expect(text).toContain("exactly your chest measurement");
        } else {
          const drafted = 2 * (frontUnderarm + backUnderarm) - 100;
          expect(Number(printed![1]) * (printed![2] === "smaller" ? -1 : 1)).toBeCloseTo(drafted, 6);
        }
      }
      expect(noteFor(g, C100(10), "ease")).toBeUndefined();
    });

  it("checks that the princess front really is not a quarter at the underarm", () => {
    const m = C100(10);
    const block = draftFitted(m, { princessSeamShaping: 1 });
    const front = block.roles.front!;
    // The centre piece ends at the princess line, so the side piece's underarm alone is not the front width.
    expect(front.edges.some((edge) => edge.name === "armhole")).toBe(false);
  });

  it.each(GARMENTS.map((g) => [`${g.label} (${g.front})`, g] as const))(
    "%s: the shoulder note names the drafted overhang and both fixes clear it", (_name, g) => {
      const m = C100(-8, 60);
      const block = g.draft(m);
      const note = noteFor(g, m, "shoulderWidth")!;
      expect(note.level).toBe("warn");
      expect(note.text).not.toMatch(/cannot be shaped/);
      const shoulderX = edgeEnd(block.roles[g.front]!, "shoulder").x;
      const sideX = edgeEnd(block.roles[g.front]!, "armhole").x;
      if (g.label === "tank") {
        // The tank's armhole starts at the strap, not at Shoulder width ÷ 2: no figure.
        expect(shoulderX).toBeLessThan(30);
        expect(note.text).toBe("Shoulder width is more than half the finished chest. Reduce Shoulder width or increase Ease.");
        expect(noteFor(g, C100(-8, 46), "shoulderWidth")).toBeUndefined();
        expect(noteFor(g, C100(20, 60), "shoulderWidth")).toBeUndefined();
        return;
      }
      expect(shoulderX).toBeCloseTo(30, 6);
      expect(sideX).toBeCloseTo(23, 6);
      const where = g.front === "frontSide" ? "On the front side piece and back" : "On the front and back";
      expect(note.text).toBe(`${where}, the shoulder ends 7 cm past the side seam, so the armhole has to turn back in. ` +
        "Set Shoulder width to 46 cm or less, or Ease to at least 20 cm.");
      expect(shoulderX - sideX).toBeCloseTo(7, 6);
      expect(noteFor(g, C100(-8, 46), "shoulderWidth")).toBeUndefined();
      expect(noteFor(g, C100(20, 60), "shoulderWidth")).toBeUndefined();
    });
});

describe("teeArmholeLengthNote (T-DROP)", () => {
  it("accepts a drop below the Length, refuses a drop that reaches or exceeds it", () => {
    expect(teeArmholeLengthNote({ length: 40, armholeDepth: 39 })).toBeNull();
    const reached = teeArmholeLengthNote({ length: 40, armholeDepth: 40 });
    expect(reached).toMatchObject({ level: "warn", field: "armholeDepth" });
    expect(reached!.text).toBe(
      "The armhole is as deep as the whole top. Reduce Target underarm drop below 40 cm or lengthen the tee; it is 40 cm now.");
    expect(teeArmholeLengthNote({ length: 40, armholeDepth: 41 })).not.toBeNull();
    expect(teeArmholeLengthNote({ length: 70, armholeDepth: 24 })).toBeNull();
  });
});
