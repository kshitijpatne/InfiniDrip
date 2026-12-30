import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { STARTER_REGISTRY } from "./starter-registry";
import { STARTER_WORDS, screenGarmentName, starterScreenText } from "./starter-screen-text";

// What the screen says about a starter lives in starter-screen-text.ts. The registry is data
// that saved designs, digests and other tests read, so its strings must not move.
const REGISTRY_DATA_SHA256 = "dcfe1fd0f5cc027f5792fabc56217ea04e0ad90bee22dd2414e4dd73ea47adb0";
const SOFTWARE_TALK = /POM|digital|software|validated|physical|claim|STANDARD_M|InfiniDrip|\b[A-Z]\d{2}\b|\bB1\b|Preconfigured|editable before saving/;

describe("starter screen text", () => {
  it("leaves the registry's own strings exactly as they were", () => {
    const data = STARTER_REGISTRY.entries.map((entry) => ({
      id: entry.entryId, label: entry.label, intent: entry.intent, limits: entry.limits, controls: entry.supportedControls,
    }));
    expect(createHash("sha256").update(JSON.stringify(data)).digest("hex")).toBe(REGISTRY_DATA_SHA256);
    expect(STARTER_REGISTRY.entries.some((entry) => /POM/.test(entry.limits.join(" ")))).toBe(true);
  });

  it("describes every starter by its id, and only the starters that exist", () => {
    expect(Object.keys(STARTER_WORDS).sort()).toEqual(STARTER_REGISTRY.entries.map((entry) => entry.entryId).sort());
  });

  it("says what each starter is and what it starts with, with no caveat, id or software word", () => {
    for (const entry of STARTER_REGISTRY.entries) {
      const text = starterScreenText(entry);
      for (const line of [text.summary, text.about, text.startsWith, ...text.changes]) {
        expect(line, `${entry.entryId}: ${line}`).not.toMatch(SOFTWARE_TALK);
      }
      expect(text.about.length, entry.entryId).toBeGreaterThan(20);
      expect(text.changes).toHaveLength(entry.supportedControls.length);
    }
  });

  it("describes a starter with new copy and no or one editable design default", () => {
    const tee = STARTER_REGISTRY.entries.find((entry) => entry.entryId === "tee-classic-digital-v1")!;
    const entry = { ...tee, entryId: "named-trial-tee", label: "Trial tee · software defaults" };
    const measurement = tee.supportedControls.find((control) => control.kind === "measurement")!;
    const ease = tee.supportedControls.find((control) => control.label === "Ease")!;
    expect(starterScreenText({ ...entry, supportedControls: [measurement] })).toMatchObject({
      summary: "Trial tee.", about: "A starting point for the trial tee.", startsWith: "",
    });
    expect(starterScreenText({ ...entry, supportedControls: [measurement, ease] }).startsWith).toBe("Starts with ease 7 cm.");
  });

  it("builds the starting values from the registry's defaults", () => {
    const tee = STARTER_REGISTRY.entries.find((entry) => entry.entryId === "tee-classic-digital-v1")!;
    const text = starterScreenText(tee);
    expect(text.summary).toBe("Classic crew-neck tee, ready to edit.");
    expect(text.startsWith).toMatch(/ease 7 cm/);
    expect(text.changes).toContain("Chest (body measurement): 60–160 cm");
    const racerback = starterScreenText(STARTER_REGISTRY.entries.find((entry) => entry.entryId === "tank-racerback-digital-v1")!);
    expect(racerback.changes.join("|")).toContain("Back armhole cut-in (design option): 0–6 cm");
    expect(racerback.changes.join("|")).not.toContain("(digital)");
    const circle = starterScreenText(STARTER_REGISTRY.entries.find((entry) => entry.entryId === "skirt-circle-digital-v1")!);
    expect(circle.changes.join("|")).toContain("Circle fullness (design option)");
    expect(circle.changes.join("|")).not.toContain("software setting");
  });
});

describe("garment names on screen (S1347 FIX3)", () => {
  it("leaves out a software suffix and keeps the stored name", () => {
    expect(screenGarmentName("Circle skirt · software-defined fullness")).toBe("Circle skirt");
    expect(screenGarmentName("Tee Classic · software defaults")).toBe("Tee Classic");
    expect(screenGarmentName("Bias-cut skirt · 45° grainline")).toBe("Bias-cut skirt · 45° grainline");
    expect(STARTER_REGISTRY.entries.find((entry) => entry.entryId === "skirt-circle-digital-v1")!.label)
      .toBe("Circle skirt · software-defined fullness");
    for (const entry of STARTER_REGISTRY.entries) expect(screenGarmentName(entry.label)).not.toMatch(/software/);
  });
});
