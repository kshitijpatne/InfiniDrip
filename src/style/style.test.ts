import { describe, it, expect } from "vitest";
import { STANDARD_M } from "../drafting";
import { DEFAULT_TROUSER_OPTIONS, TROUSER_BOOTCUT_ENTRY_ID, TROUSER_BOOTCUT_PROFILE_ROUTE_KEY,
  TROUSER_PLEATED_FRONT_ENTRY_ID, TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY } from "../drafting/trouser-contract";
import type { GarmentOptions } from "../drafting/options";
import { currentStyles, nearbyStyles, styleSuggestions, styleNames, matchStyle, TEE_STYLES, FITTED_STYLES, SKIRT_STYLES, TROUSER_STYLES, POLO_STYLES, WOVEN_SHIRT_STYLES } from "./style";

const defaultTrouserStyleOptions: GarmentOptions = { ...DEFAULT_TROUSER_OPTIONS };
const genericTrouserStyles = TROUSER_STYLES.filter((style) => style.appliesToStarterEntryId === undefined);

describe("FITTED_STYLES", () => {
  it("classifies the darted construction without using ease as a fit standard", () => {
    expect(currentStyles({ ...STANDARD_M, ease: 7 }, FITTED_STYLES)).toEqual(["Fitted tee"]);
    expect(currentStyles({ ...STANDARD_M, ease: 12 }, FITTED_STYLES)).toEqual(["Fitted tee"]);
    expect(FITTED_STYLES[0]?.ranges.ease).toBeUndefined();
  });
});

describe("FITTED_STYLES crop classification", () => {
  it("classifies the cropped profile inside its separate digital length envelope", () => {
    expect(currentStyles({ ...STANDARD_M, length: 40 }, FITTED_STYLES)).toEqual(["Cropped fitted tee"]);
    expect(currentStyles({ ...STANDARD_M, length: 53 }, FITTED_STYLES)).toEqual(["Cropped fitted tee"]);
    expect(currentStyles({ ...STANDARD_M, length: 57 }, FITTED_STYLES)).toEqual(["Cropped fitted tee"]);
    expect(currentStyles({ ...STANDARD_M, length: 58 }, FITTED_STYLES)).toEqual([]);
    expect(currentStyles({ ...STANDARD_M, length: 59 }, FITTED_STYLES)).toEqual(["Fitted tee"]);
  });
});

describe("POLO_STYLES cropped classification", () => {
  it("classifies only the admitted Polo crop length envelope", () => {
    for (const length of [44, 53, 57]) {
      expect(currentStyles({ ...STANDARD_M, ease: 10, length }, POLO_STYLES)).toEqual(["Cropped polo"]);
    }
    for (const length of [43, 58]) {
      expect(currentStyles({ ...STANDARD_M, ease: 10, length }, POLO_STYLES)).toEqual([]);
    }
  });
});

describe("POLO_STYLES low-ease classification", () => {
  it("classifies the P05 ease band without overlapping other Polo profiles", () => {
    for (const ease of [3, 5, 6]) {
      expect(currentStyles({ ...STANDARD_M, ease }, POLO_STYLES)).toEqual(["Low-ease polo"]);
    }
    expect(currentStyles({ ...STANDARD_M, ease: 2 }, POLO_STYLES)).toEqual([]);
    expect(currentStyles({ ...STANDARD_M, ease: 7 }, POLO_STYLES)).toEqual(["Classic polo"]);
  });
});

describe("currentStyles", () => {
  it("classifies the standard block as a Classic tee", () => {
    expect(currentStyles(STANDARD_M, TEE_STYLES)).toEqual(["Classic tee"]);
  });
  it("classifies a short, regular-ease block as a Crop tee", () => {
    expect(currentStyles({ ...STANDARD_M, length: 50 }, TEE_STYLES)).toContain("Crop tee");
  });
  it("returns nothing when the measurements fall between styles", () => {
    expect(currentStyles({ ...STANDARD_M, length: 76 }, TEE_STYLES)).toEqual([]);
  });
});

describe("nearbyStyles", () => {
  const nearby = nearbyStyles(STANDARD_M, TEE_STYLES);
  it("ranks the closest style first", () => {
    expect(nearby[0].name).toBe("Relaxed tee"); // +3 ease, the smallest step
  });
  it("tells you the exact change to reach a style", () => {
    const relaxed = nearby.find((n) => n.name === "Relaxed tee")!;
    expect(relaxed.deltas).toContainEqual({ id: "ease", change: 3 });
    const longline = nearbyStyles(STANDARD_M, TEE_STYLES, 9).find((n) => n.name === "Longline tee")!;
    expect(longline.deltas).toContainEqual({ id: "length", change: 8 });
  });
  it("never includes a style you are already in", () => {
    expect(nearby.map((n) => n.name)).not.toContain("Classic tee");
  });
  it("limits how many it returns", () => {
    expect(nearbyStyles(STANDARD_M, TEE_STYLES, 2)).toHaveLength(2);
  });
});

describe("styleSuggestions", () => {
  it("bundles current and nearby together", () => {
    const s = styleSuggestions(STANDARD_M, TEE_STYLES);
    expect(s.current).toEqual(["Classic tee"]);
    expect(s.nearby.length).toBeGreaterThan(0);
  });
});

describe("styleNames", () => {
  it("lists every style as a selectable target", () => {
    const names = styleNames(TEE_STYLES);
    expect(names).toContain("Classic tee");
    expect(names).toContain("Oversized tee");
    expect(names.length).toBeGreaterThan(5);
  });
});

describe("matchStyle", () => {
  it("reports zero deltas when you already match the chosen style", () => {
    const match = matchStyle(STANDARD_M, "Classic tee", TEE_STYLES);
    expect(match.deltas).toEqual([]);
    expect(match.distance).toBe(0);
  });

  it("reports the signed gap to a chosen target you are not in", () => {
    const match = matchStyle(STANDARD_M, "Oversized tee", TEE_STYLES);
    expect(match.distance).toBeGreaterThan(0);
    expect(match.deltas).toContainEqual({ id: "ease", change: 9 });
  });

  it("reports a length gap for a length-defined target", () => {
    const match = matchStyle(STANDARD_M, "Crop tee", TEE_STYLES);
    expect(match.deltas).toContainEqual({ id: "length", change: -13 });
  });

  it("throws on an unknown style name", () => {
    expect(() => matchStyle(STANDARD_M, "Nonexistent tee", TEE_STYLES)).toThrow();
  });
});

describe("SKIRT_STYLES (recipe-owned, Slice 39)", () => {
  it("classifies a mid-length skirt as Midi", () => {
    const m = { ...STANDARD_M, length: 75 };
    expect(currentStyles(m, SKIRT_STYLES)).toContain("Midi skirt");
  });
  it("offers skirt targets, none of them tees", () => {
    const names = styleNames(SKIRT_STYLES);
    expect(names).toContain("Mini skirt");
    expect(names).toContain("Maxi skirt");
    expect(names.join(" ")).not.toContain("tee");
  });
  it("reports the length gap to a chosen skirt target", () => {
    const m = { ...STANDARD_M, length: 45 }; // a mini
    const match = matchStyle(m, "Maxi skirt", SKIRT_STYLES);
    expect(match.deltas).toContainEqual({ id: "length", change: 50 }); // 95 - 45
  });
});

describe("TROUSER_STYLES (recipe-owned, Slice 100)", () => {
  it("classifies the standard lower-body block as relaxed straight", () => {
    expect(currentStyles(STANDARD_M, genericTrouserStyles, defaultTrouserStyleOptions)).toEqual(["Relaxed straight trouser"]);
  });

  it("uses inseam for lower-body length and keeps targets trouser-specific", () => {
    const names = styleNames(TROUSER_STYLES);
    expect(names).toContain("Cropped straight trouser");
    expect(names).toContain("Long straight trouser");
    expect(names).toContain("Wide-leg trouser");
    expect(names.join(" ")).not.toContain("tee");
    expect(matchStyle({ ...STANDARD_M, inseam: 60 }, "Long straight trouser", TROUSER_STYLES, defaultTrouserStyleOptions).deltas)
      .toContainEqual({ id: "inseam", change: 25 });
  });

  it("requires complete option context before confirming straight or wide-leg styles", () => {
    const missing = matchStyle(STANDARD_M, "Wide-leg trouser", TROUSER_STYLES);
    expect(missing).toMatchObject({ optionsComplete: false, distance: Infinity, deltas: [] });
    expect(currentStyles(STANDARD_M, TROUSER_STYLES)).toEqual([]);
    expect(nearbyStyles(STANDARD_M, TROUSER_STYLES)).not.toContainEqual(expect.objectContaining({ name: "Wide-leg trouser" }));
  });

  it("classifies generic, R01, R02 and R03 profiles uniquely from measurements and current options", () => {
    const r01: GarmentOptions = { thighEase: 8, kneeEase: 5, legOpening: 40 };
    const r02: GarmentOptions = { ...r01, thighEase: 12, kneeEase: 12, legOpening: 52 };
    const r03: GarmentOptions = { ...r01, legOpening: 36 };
    expect(currentStyles(STANDARD_M, genericTrouserStyles, defaultTrouserStyleOptions)).toEqual(["Relaxed straight trouser"]);
    expect(currentStyles({ ...STANDARD_M, ease: 7 }, genericTrouserStyles, r01)).toEqual(["Classic straight trouser"]);
    expect(currentStyles(STANDARD_M, genericTrouserStyles, r02)).toEqual(["Wide-leg trouser"]);
    expect(currentStyles({ ...STANDARD_M, ease: 7 }, genericTrouserStyles, r03)).toEqual(["Tapered trouser"]);
    expect(currentStyles({ ...STANDARD_M, ease: 7 }, genericTrouserStyles, { ...r03, legOpening: 37.5 })).toEqual(["Tapered trouser"]);
    expect(currentStyles({ ...STANDARD_M, ease: 7 }, genericTrouserStyles, { ...r03, legOpening: 38 })).toEqual(["Classic straight trouser"]);
  });

  it("keeps the Bootcut target specific to the R05 catalog identity", () => {
    const bootcutStyles = TROUSER_STYLES.filter((style) => style.appliesToStarterEntryId === TROUSER_BOOTCUT_ENTRY_ID);
    const bootcutOptions = {
      ...DEFAULT_TROUSER_OPTIONS,
      legOpening: 52,
      [TROUSER_BOOTCUT_PROFILE_ROUTE_KEY]: 1,
    };
    expect(styleNames(bootcutStyles)).toEqual(["Bootcut trouser"]);
    expect(currentStyles({ ...STANDARD_M, ease: 7, inseam: 78 }, bootcutStyles, bootcutOptions))
      .toEqual(["Bootcut trouser"]);
    expect(currentStyles({ ...STANDARD_M, ease: 7, inseam: 78 }, genericTrouserStyles, bootcutOptions))
      .not.toContain("Bootcut trouser");
  });

  it("keeps the pleated-front style specific to R06 and its three active controls", () => {
    const r06Styles = TROUSER_STYLES.filter((style) => style.appliesToStarterEntryId === TROUSER_PLEATED_FRONT_ENTRY_ID);
    const options = {
      ...DEFAULT_TROUSER_OPTIONS,
      frontPleatIntakeCm: 4,
      frontPleatOffsetCm: 6,
      frontPleatStitchDepthCm: 8,
      [TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY]: 1,
    };
    expect(styleNames(r06Styles)).toEqual(["Pleated-front trouser"]);
    expect(currentStyles({ ...STANDARD_M, ease: 7, inseam: 78 }, r06Styles, options)).toEqual(["Pleated-front trouser"]);
    expect(currentStyles({ ...STANDARD_M, ease: 7, inseam: 78 }, genericTrouserStyles, options))
      .not.toContain("Pleated-front trouser");
    expect(matchStyle({ ...STANDARD_M, ease: 7, inseam: 78 }, "Pleated-front trouser", r06Styles, options).optionsComplete)
      .toBe(true);
  });

  it("reports labeled option corrections when a wide-leg profile targets a straight silhouette", () => {
    const r02: GarmentOptions = { ...defaultTrouserStyleOptions, thighEase: 12, kneeEase: 12, legOpening: 52 };
    const match = matchStyle(STANDARD_M, "Relaxed straight trouser", TROUSER_STYLES, r02);
    expect(match.deltas).toEqual([
      { id: "option:thighEase", label: "Thigh ease", unit: "cm", change: -0.5 },
      { id: "option:kneeEase", label: "Knee ease", unit: "cm", change: -0.5 },
      { id: "option:legOpening", label: "Leg opening", unit: "cm", change: -0.5 },
    ]);
    expect(match.distance).toBe(1.5);
    expect(styleSuggestions(STANDARD_M, genericTrouserStyles, r02).current).toEqual(["Wide-leg trouser"]);
  });
});

describe("WOVEN_SHIRT_STYLES oversized loose-drop profile", () => {
  it("classifies the selected digital ease and length range", () => {
    for (const [ease, length] of [[25, 62], [28, 70], [32, 82]]) {
      expect(currentStyles({ ...STANDARD_M, ease, length }, WOVEN_SHIRT_STYLES))
        .toEqual(["Oversized loose-drop woven shirt"]);
    }
    expect(currentStyles({ ...STANDARD_M, ease: 24, length: 70 }, WOVEN_SHIRT_STYLES)).toEqual(["Relaxed woven shirt"]);
    expect(currentStyles({ ...STANDARD_M, ease: 28, length: 83 }, WOVEN_SHIRT_STYLES)).toEqual([]);
  });
});
