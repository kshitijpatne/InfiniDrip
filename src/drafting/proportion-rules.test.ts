import { describe, expect, it } from "vitest";
import { STANDARD_M } from "./index";
import { armholeReachesLength, teeArmholeLengthNote } from "./tshirt-guidance";
import { tankN06ArmholeLengthNote } from "./tank";
import { fittedArmholeLengthRefusal, draftFitted, fittedGuidance } from "./fitted";
import { draftWovenShirtBody, wovenHipBelowHem, wovenHipBelowHemNote, wovenShirtGuidance } from "./shirt";

const pair = (length: number, armholeDepth: number) => ({ length, armholeDepth });

describe("R1: the underarm reaches the hem", () => {
  it("is false below, true at and true past the Length (N-1, N, N+1)", () => {
    expect(armholeReachesLength(pair(40, 39))).toBe(false);
    expect(armholeReachesLength(pair(40, 40))).toBe(true);
    expect(armholeReachesLength(pair(40, 41))).toBe(true);
  });

  it("flips from Length alone and from the drop alone, in both directions", () => {
    expect(armholeReachesLength(pair(41, 40))).toBe(false);
    expect(armholeReachesLength(pair(40, 40))).toBe(true);
    expect(armholeReachesLength(pair(41, 40))).toBe(false);
    expect(armholeReachesLength(pair(40, 39))).toBe(false);
    expect(armholeReachesLength(pair(40, 40))).toBe(true);
    expect(armholeReachesLength(pair(40, 39))).toBe(false);
  });

  it("never trips on a value that is not a number", () => {
    expect(armholeReachesLength(pair(NaN, 40))).toBe(false);
    expect(armholeReachesLength(pair(40, NaN))).toBe(false);
    expect(armholeReachesLength(pair(Infinity, Infinity))).toBe(false);
  });

  it("is the one comparison every garment's note reads", () => {
    for (const [length, drop] of [[40, 39], [40, 40], [40, 41], [60, 24]] as const) {
      const tripped = armholeReachesLength(pair(length, drop));
      const m = { ...STANDARD_M, length, armholeDepth: drop };
      expect(teeArmholeLengthNote(m) !== null).toBe(tripped);
      expect(tankN06ArmholeLengthNote(m) !== null).toBe(tripped);
      expect(fittedArmholeLengthRefusal(m) !== null).toBe(tripped);
      const dartNote = fittedGuidance(draftFitted(STANDARD_M, {}), m, {})
        .some((note) => note.text.startsWith("There is no room below the underarm"));
      expect(dartNote).toBe(tripped);
    }
  });

  it("keeps the Tee and Tank sentences byte-for-byte, for equal and for longer", () => {
    for (const drop of [40, 45]) {
      const m = { ...STANDARD_M, length: 40, armholeDepth: drop };
      expect(teeArmholeLengthNote(m)?.text).toBe(
        `The armhole is as deep as the whole top. Reduce Target underarm drop below 40 cm or lengthen the tee; it is ${drop} cm now.`);
      expect(tankN06ArmholeLengthNote(m)?.text).toBe(
        `The armhole is as deep as the whole top. Reduce Target underarm drop below 40 cm or lengthen the tank; it is ${drop} cm now.`);
    }
  });

  it("gives the Darted tee two plain sentences that name the control, the number and the action", () => {
    expect(fittedArmholeLengthRefusal(pair(40, 40))).toBe(
      "Target underarm drop is the same as Length (40 cm), so there is no room for the bust dart. "
      + "Reduce Target underarm drop below 40 cm, or increase Length.");
    expect(fittedArmholeLengthRefusal(pair(40, 45))).toBe(
      "Target underarm drop (45 cm) is longer than Length (40 cm), so there is no room for the bust dart. "
      + "Reduce Target underarm drop below 40 cm, or increase Length.");
    expect(fittedArmholeLengthRefusal(pair(40, 39))).toBeNull();
    expect(fittedArmholeLengthRefusal(pair(40, 40))).not.toMatch(/L:|N06/);
  });
});

describe("R2: the Woven hip line falls below the hem", () => {
  // hipStation = drop + 0.35 * (Length - drop) + hipDepth
  const shirt = (length: number, armholeDepth: number, hipDepth: number) =>
    wovenHipBelowHem(length, armholeDepth, hipDepth, false);

  it("holds the live boundaries: Length 54 refused, 55 accepted at drop 24 and hip depth 20", () => {
    expect(shirt(54, 24, 20)).toBe(true);
    expect(shirt(55, 24, 20)).toBe(false);
    expect(wovenHipBelowHemNote({ ...STANDARD_M, length: 54, armholeDepth: 24, hipDepth: 20 }, false)?.text)
      .toBe("The hip line falls 0.50 cm below the hem. Increase Length, or reduce Target underarm drop or Hip depth.");
    expect(wovenHipBelowHemNote({ ...STANDARD_M, length: 45, armholeDepth: 24, hipDepth: 20 }, false)?.text)
      .toContain("falls 6.35 cm");
  });

  it("flips from the drop alone and from the hip depth alone at Length 70", () => {
    expect(shirt(70, 39, 20)).toBe(false);
    expect(shirt(70, 40, 20)).toBe(true);
    expect(shirt(70, 24, 29)).toBe(false);
    expect(shirt(70, 24, 30)).toBe(true);
  });

  it("exempts cropped boxy through the predicate and through the shirt's own guidance", () => {
    expect(wovenHipBelowHem(54, 24, 20, true)).toBe(false);
    const m = { ...STANDARD_M, length: 54, armholeDepth: 24, hipDepth: 20 };
    const hipNote = (options: Record<string, number>) => wovenShirtGuidance(draftWovenShirtBody(m, options), m, options)
      .find((note) => note.text.startsWith("The hip line falls"));
    expect(hipNote({})?.field).toBe("hipDepth");
    expect(hipNote({ boxySideProfile: 50 })).toBeUndefined();
  });

  it("never trips on a value that is not a number", () => {
    expect(shirt(NaN, 24, 20)).toBe(false);
    expect(shirt(54, NaN, 20)).toBe(false);
    expect(shirt(54, 24, NaN)).toBe(false);
  });
});
