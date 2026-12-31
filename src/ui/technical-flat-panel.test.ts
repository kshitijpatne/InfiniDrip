import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M, defaultGarmentOptions } from "../drafting";
import type { TechnicalFlatMeasureText } from "../render/technical-flat-svg";
import { SKIRT_GATHERED_ENTRY_ID, SKIRT_BOX_PLEAT_ENTRY_ID, SKIRT_BOX_PLEAT_COUNT_OPTION_ID,
  SKIRT_BOX_PLEAT_SPACING_OPTION_ID } from "../drafting/skirt";
import { flatMessageText, flatPartText, technicalFlatIssueList, technicalFlatPanelMarkup } from "./technical-flat-panel";
import { WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID } from "./starter-registry";

// Tee sleeve contours are correctly held by the current source map. Use Tank,
// the supported emitting fixture, for success-path panel markup assertions.
const recipe = GARMENTS.find((candidate) => candidate.name === "tank")!;
const block = recipe.draft(STANDARD_M, defaultGarmentOptions(recipe.options ?? []));
const measure: TechnicalFlatMeasureText = (text, size) => ({ widthCm: text.length * size * 0.3, ascentCm: size * 0.7, descentCm: size * 0.2 });
const base = {
  recipe,
  measurements: STANDARD_M,
  rawOptions: defaultGarmentOptions(recipe.options ?? []),
  revisionId: "live-tank-42",
  placements: [],
  colorHex: "#456789",
  texture: "woven" as const,
  shine: 12,
  sizeReady: true,
  block,
  measureText: measure,
};

describe("technicalFlatPanelMarkup", () => {
  it("names the affected part for a non-geometry refusal and escapes its message", () => {
    const markup = technicalFlatIssueList([{
      stage: "overlay",
      sourceId: "pattern:tee:role:front",
      message: "cannot show <artwork>",
    }]);

    expect(markup).toContain("<strong>The front:</strong> Cannot show &lt;artwork&gt;");
    expect(markup).not.toContain("<artwork>");
    expect(markup).not.toContain("Affects");
  });


  it("renders K03 casing fold and stitch guides on their front and back technical flats", () => {
    const skirt = GARMENTS.find((candidate) => candidate.name === "skirt")!;
    const rawOptions = defaultGarmentOptions(skirt.options ?? [], SKIRT_GATHERED_ENTRY_ID);
    const block = skirt.draft(STANDARD_M, rawOptions);

    for (const [kind, roleId] of [["FRONT_FLAT", "front"], ["BACK_FLAT", "back"]] as const) {
      const markup = technicalFlatPanelMarkup({
        ...base,
        recipe: skirt,
        rawOptions,
        starterEntryId: SKIRT_GATHERED_ENTRY_ID,
        block,
        revisionId: `live-k03-${roleId}-1284`,
        kind,
      });
      expect(markup).toContain("data-technical-flat-svg");
      expect(markup).toContain(`pattern:skirt:mark:${roleId}:casingFold`);
      expect(markup).toContain(`pattern:skirt:mark:${roleId}:casingStitchGuide`);
      expect(markup).not.toContain("technical drawing cannot be shown");
      expect(markup).not.toContain("data-technical-flat-issues");
    }
  });

  it("renders K04 box-pleat guide annotations while retaining the cut-geometry caveat", () => {
    const skirt = GARMENTS.find((candidate) => candidate.name === "skirt")!;
    const rawOptions = {
      [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: 4,
      [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: 3,
    };
    const skirtBlock = skirt.draft(STANDARD_M, rawOptions);

    for (const [kind, roleId] of [["FRONT_FLAT", "front"], ["BACK_FLAT", "back"]] as const) {
      const markup = technicalFlatPanelMarkup({
        ...base,
        recipe: skirt,
        measurements: STANDARD_M,
        rawOptions,
        starterEntryId: SKIRT_BOX_PLEAT_ENTRY_ID,
        block: skirtBlock,
        revisionId: `live-k04-${roleId}-1289`,
        kind,
      });
      expect(markup).toContain("data-technical-flat-svg");
      expect(markup).toContain(`pattern:skirt:mark:${roleId}:boxPleat1LeftFold`);
      expect(markup).toContain(`pattern:skirt:mark:${roleId}:boxPleat1Roll`);
      expect(markup).toContain(`pattern:skirt:mark:${roleId}:boxPleat1RightPlacement`);
      expect(markup).not.toContain("technical drawing cannot be shown");
    }
  });

  it("keeps F02 waist-dart marks in the flat only with the matching starter origin", () => {
    const fitted = GARMENTS.find((candidate) => candidate.name === "fitted")!;
    const starterEntryId = "fitted-waist-dart-tee-digital-v1";
    const options = defaultGarmentOptions(fitted.options ?? [], starterEntryId);
    const fittedBlock = fitted.draft(STANDARD_M, options);
    const markup = technicalFlatPanelMarkup({
      ...base, recipe: fitted, measurements: STANDARD_M, rawOptions: options, starterEntryId, block: fittedBlock,
      revisionId: "live-fitted-f02-42", kind: "FRONT_FLAT",
    });
    expect(markup).toContain("data-technical-flat-svg");
    expect(markup).toContain("pattern:fitted:mark:front:waistDartUpperLeg");
    expect(markup).toContain("pattern:fitted:mark:front:waistDartLowerLeg");
    expect(markup).not.toContain("technical drawing cannot be shown");
  });

  it("withholds F02-only controls when a generic Fitted draft has no matching origin", () => {
    const fitted = GARMENTS.find((candidate) => candidate.name === "fitted")!;
    const options = defaultGarmentOptions(fitted.options ?? []);
    const fittedBlock = fitted.draft(STANDARD_M, options);
    const markup = technicalFlatPanelMarkup({
      ...base, recipe: fitted, measurements: STANDARD_M, rawOptions: options, block: fittedBlock,
      revisionId: "live-fitted-generic-42", kind: "FRONT_FLAT",
    });
    expect(markup).toContain("data-technical-flat-svg");
    expect(markup).not.toContain("waistDartUpperLeg");
    expect(markup).not.toContain("waistDartLowerLeg");
  });

  it("renders the W08 modeled dart and leg marks in the matching Woven front flat", () => {
    const woven = GARMENTS.find((candidate) => candidate.name === "woven-shirt")!;
    const options = defaultGarmentOptions(woven.options ?? [], WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID,
      "Relaxed woven shirt");
    const wovenBlock = woven.draft(STANDARD_M, options);
    const markup = technicalFlatPanelMarkup({
      ...base,
      recipe: woven,
      measurements: STANDARD_M,
      rawOptions: options,
      starterEntryId: WOVEN_SHIRT_DARTED_BLOUSE_ENTRY_ID,
      style: "Relaxed woven shirt",
      block: wovenBlock,
      revisionId: "live-w08-42",
      kind: "FRONT_FLAT",
    });

    expect(markup).toContain("data-technical-flat-svg");
    expect(markup).toContain("pattern:woven-shirt:dart:front:bustDartUpper:bustDartLower");
    expect(markup).toContain("pattern:woven-shirt:mark:front:bustDartUpperLeg");
    expect(markup).toContain("pattern:woven-shirt:mark:front:bustDartLowerLeg");
    expect(markup).not.toContain("technical drawing cannot be shown");
  });

  it("validates W03 technical-flat options against its active style", () => {
    const woven = GARMENTS.find((candidate) => candidate.name === "woven-shirt")!;
    const style = "Oversized loose-drop woven shirt";
    const options = defaultGarmentOptions(woven.options ?? [], undefined, style);
    const active = technicalFlatPanelMarkup({ ...base, recipe: woven, rawOptions: options, style,
      sizeReady: false, block: null, revisionId: "live-w03-42", kind: "FRONT_FLAT" });
    expect(active).toContain("Review your pattern edits");
    expect(active).not.toContain("Fix the listed problems");

    const inactive = technicalFlatPanelMarkup({ ...base, recipe: woven, rawOptions: options,
      sizeReady: false, block: null, revisionId: "live-woven-generic-42", kind: "FRONT_FLAT" });
    expect(inactive).toContain("Fix the listed problems");
    expect(inactive).toContain("Shoulder extension is inactive for the selected style");
  });

  it("preserves the original row for a single matching edge diagnostic", () => {
    const markup = technicalFlatIssueList([{
      stage: "geometry", sourceId: "pattern:sample:role:panel:edge:waist",
      message: "Visible FRONT_FLAT is withheld because edge “panel.waist” is unresolved: add its source map.",
    }]);
    expect(markup).toContain("Affects the waist of the panel.");
    expect(markup).toContain("because an edge is unresolved: add its source map");
    expect(markup).not.toMatch(/pattern:sample|FRONT_FLAT|geometry ·/);
  });

  it("groups repeated edge diagnostics from one source role into a readable row", () => {
    const markup = technicalFlatIssueList([
      { stage: "geometry", sourceId: "pattern:sample:role:panel:edge:waist",
        message: "Visible FRONT_FLAT is withheld because edge “panel.waist” is unresolved: add its source map." },
      { stage: "geometry", sourceId: "pattern:sample:role:panel:edge:side",
        message: "Visible FRONT_FLAT is withheld because edge “panel.side” is unresolved: add its source map." },
    ]);
    expect(markup.match(/Affects /gu)).toHaveLength(1);
    expect(markup.match(/<li>/gu)).toHaveLength(1);
    expect(markup).toContain("the waist of the panel; the side of the panel");
    expect(markup).not.toContain("pattern:sample");
  });

  it("renders a measured front or back face with a revision-bound status", () => {
    for (const kind of ["FRONT_FLAT", "BACK_FLAT"] as const) {
      const markup = technicalFlatPanelMarkup({ ...base, kind });
      expect(markup).toContain(`data-technical-flat-revision="${base.revisionId}"`);
      expect(markup).toContain(`${kind === "FRONT_FLAT" ? "Front" : "Back"} · Current draft`);
      expect(markup).toContain(`<code>${base.revisionId}</code>`);
      expect(markup).toContain("About this drawing</summary>");
      expect(markup).toContain(`data-technical-flat-svg data-revision-id="${base.revisionId}"`);
      expect(markup).toContain("viewBox=");
    }
  });

  it("shows actionable raw option errors before looking up a block", () => {
    const polo = GARMENTS.find((candidate) => candidate.name === "polo")!;
    const options = defaultGarmentOptions(polo.options ?? []);
    const option = polo.options!.find((candidate) => candidate.step > 0 && candidate.min < candidate.max)!;
    const markup = technicalFlatPanelMarkup({ ...base, kind: "FRONT_FLAT", recipe: polo,
      rawOptions: { ...options, [option.id]: option.min + option.step / 2 }, block: null });
    expect(markup).not.toContain("OPTION_OFF_STEP");
    expect(markup).toContain("in steps of");
    expect(markup).toContain("technical drawing cannot be shown");
  });

  it("withholds unready or unavailable selected sizes", () => {
    expect(technicalFlatPanelMarkup({ ...base, kind: "FRONT_FLAT", sizeReady: false, block: null }))
      .toContain("cannot be shown");
    expect(technicalFlatPanelMarkup({ ...base, kind: "BACK_FLAT", block: null }))
      .toContain("Choose an available size");
  });

  it("surfaces missing mapped source roles without showing a partial face", () => {
    const broken = { ...block, roles: { ...block.roles, front: undefined } } as unknown as typeof block;
    const markup = technicalFlatPanelMarkup({ ...base, kind: "FRONT_FLAT", block: broken });
    expect(markup).toContain("Fix the problems below");
    expect(markup).toContain("absent from the exact drafted block");
    expect(markup).not.toMatch(/geometry ·|pattern:/);
  });

  it("renders the accepted Woven projection and its detached band detail", () => {
    const woven = GARMENTS.find((candidate) => candidate.name === "woven-shirt")!;
    const markup = technicalFlatPanelMarkup({ ...base, recipe: woven,
      rawOptions: defaultGarmentOptions(woven.options ?? []), block: woven.draft(STANDARD_M, defaultGarmentOptions(woven.options ?? [])),
      kind: "FRONT_FLAT" });
    expect(markup).toContain("data-technical-flat-svg");
    expect(markup).toContain("pattern:woven-shirt:role:front");
    expect(markup).not.toContain("technical drawing cannot be shown");
    expect(markup).not.toContain("Woven source still lacks a front/back sleeve-cap boundary");
  });

  it("renders the accepted Polo stand and collar projections", () => {
    const polo = GARMENTS.find((candidate) => candidate.name === "polo")!;
    const markup = technicalFlatPanelMarkup({ ...base, recipe: polo,
      rawOptions: defaultGarmentOptions(polo.options ?? []), block: polo.draft(STANDARD_M, defaultGarmentOptions(polo.options ?? [])),
      kind: "FRONT_FLAT" });
    expect(markup).toContain("data-technical-flat-svg");
    expect(markup).toContain("pattern:polo:role:outerStand");
    expect(markup).toContain("pattern:polo:role:upperCollar");
    expect(markup).not.toContain("technical drawing cannot be shown");
    expect(markup).not.toContain("has no authored front/back split landmark");
  });

  it("withholds geometry when browser measured text overlaps", () => {
    const excessiveText: TechnicalFlatMeasureText = (text, size) => ({ widthCm: text.length * size * 20, ascentCm: size, descentCm: size });
    const markup = technicalFlatPanelMarkup({ ...base, kind: "BACK_FLAT", measureText: excessiveText });
    expect(markup).toContain("cannot be read");
    expect(markup).not.toContain("INVALID_FONT_METRICS");
  });

  it("escapes revision and recipe labels and provides source fallbacks in issue rows", () => {
    const hostile = { ...recipe, label: "Tank <sample> & 'fit'" };
    const markup = technicalFlatPanelMarkup({ ...base, recipe: hostile, revisionId: 'live-<draft>&"', kind: "FRONT_FLAT" });
    expect(markup).toContain("Tank &lt;sample&gt; &amp; &#39;fit&#39;");
    expect(markup).toContain("data-technical-flat-revision=\"live-&lt;draft&gt;&amp;&quot;\"");
  });
});

describe("drawing faults in words", () => {
  it("names the piece, seam or mark a source id points at", () => {
    expect(flatPartText("pattern:tee:role:frontLeft:edge:sideSeam")).toBe("the side seam of the front left");
    expect(flatPartText("pattern:tee:role:sleeve")).toBe("the sleeve");
    expect(flatPartText("pattern:tee:mark:front:waistDartUpperLeg")).toBe("the waist dart upper leg mark on the front");
    expect(flatPartText("pom.chest")).toBeUndefined();
  });

  it("says ids, view codes and internal words plainly", () => {
    const text = flatMessageText("Visible FRONT_FLAT needs the same-revision POM “front.sideSeam” and one source POMs set.");
    expect(text).toBe("Visible front view needs the measurement the side seam of the front and one source measurements set.");
    expect(text).not.toMatch(/FRONT_FLAT|POM|“|same-revision/);
  });

  it("prints no code, stage or id for a fault that names no part", () => {
    const markup = technicalFlatIssueList([{ code: "DRAFT_FAILED", message: "The recipe rejected these values." }]);
    expect(markup).toContain("The recipe rejected these values.");
    expect(markup).not.toContain("DRAFT_FAILED");
  });
});
