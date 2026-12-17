import { describe, it, expect } from "vitest";
import { STANDARD_M, blockPieces, draftFittedFront, draftTshirt, gradeRun, rolePiece, NECKLINE_DEFAULT, TSHIRT_GRADE, TSHIRT_SIZES } from "../drafting";
import { draftJeansCore } from "../drafting/jeans";
import { DEFAULT_TROUSER_OPTIONS } from "../drafting/trouser-contract";
import { SKIRT_BOX_PLEAT_COUNT_OPTION_ID, SKIRT_BOX_PLEAT_SPACING_OPTION_ID, SKIRT_CASING_DEPTH_OPTION_ID, SKIRT_CIRCLE_FULLNESS_OPTION_ID,
  SKIRT_GATHER_RATIO_OPTION_ID, SKIRT_TIER_COUNT_OPTION_ID, SKIRT_TIER_GATHER_RATIO_OPTION_ID, SKIRT_WRAP_FACING_WIDTH_OPTION_ID,
  SKIRT_WRAP_OVERLAP_OPTION_ID } from "../drafting/skirt";
import { editorViewBox, pieceHandles } from "../edit";
import { point } from "../geometry";
import { UI_CANVAS_DARK, UI_CANVAS_LIGHT } from "../ui/ui-theme";
import { renderBody, renderBodyPair, renderCrewneckFigure, renderEditor, renderFabricNest, renderGarment, renderHoodieBody,
  renderHoodieBodyPair, renderHoodieGarment, renderJeansAssembled, renderJeansBody, renderJeansBodyPair, renderJoggerBody,
  renderJoggerBodyPair, renderJoggerGarment, renderNest, renderShortsBody, renderShortsBodyPair, renderShortsGarment, renderShortsSide,
  renderSideCroquis, renderSkirtBody, renderSkirtGarment, renderTrouserBody, renderTrouserBodyPair, renderTrouserGarment,
  renderTrouserSide } from "./index";
import { draftPolo, POLO_ALLOWANCES, POLO_NOTCHES } from "../drafting/polo";
import { TSHIRT_NOTCHES } from "../drafting/tshirt-notches";
import { FITTED_NOTCHES } from "../drafting/fitted-tables";
import { renderBlueprint, type CanvasPalette, type RenderOptions } from "./canvas";
import { BLUEPRINT } from "./theme";

type Role = keyof typeof BLUEPRINT;
const ROLES = Object.keys(BLUEPRINT) as Role[];

// One distinct, equal-length test value per role, so a themed SVG can be
// mapped back to Blueprint unambiguously. These are not the accepted screen
// colours; the screen caller owns those.
const SCREEN = Object.fromEntries(
  ROLES.map((role, index) => [role, `#C3A0${String(index).padStart(2, "0")}`]),
) as CanvasPalette;

// The roles the pattern canvas actually draws with.
const DRAWN: readonly Role[] = ["background", "grid", "gridStrong", "line", "lineActive", "fill", "fillActive", "marker", "label"];

const tee = draftTshirt(STANDARD_M);
const polo = blockPieces(draftPolo(STANDARD_M));
const FIXTURES: Record<string, readonly [Parameters<typeof renderBlueprint>[0], RenderOptions]> = {
  tee: [["front", "back", "sleeve"].map((role) => rolePiece(tee, role)), { notches: TSHIRT_NOTCHES }],
  poloInline: [polo, { layout: "polo", notches: POLO_NOTCHES, allowances: POLO_ALLOWANCES }],
  poloExternal: [polo, { layout: "polo", notches: POLO_NOTCHES, allowances: POLO_ALLOWANCES, annotationMode: "external", active: "sleeve" }],
  fitted: [[draftFittedFront(STANDARD_M)], { notches: FITTED_NOTCHES }],
  empty: [[], {}],
};

function themed(name: string): string {
  const [pieces, options] = FIXTURES[name];
  return renderBlueprint(pieces, { ...options, palette: SCREEN });
}

function standard(name: string): string {
  const [pieces, options] = FIXTURES[name];
  return renderBlueprint(pieces, options);
}

/** Map every screen value back to its Blueprint value (test oracle only). */
function asBlueprint(svg: string): string {
  return ROLES.reduce((out, role) => out.split(SCREEN[role]).join(BLUEPRINT[role]), svg);
}

const count = (svg: string, fragment: string): number => svg.split(fragment).length - 1;

describe("renderBlueprint screen palette", () => {
  it("accepts BLUEPRINT itself as a palette and keys every Blueprint role", () => {
    const blueprint: CanvasPalette = BLUEPRINT;
    expect(Object.keys(SCREEN).sort()).toEqual(Object.keys(blueprint).sort());
    // @ts-expect-error a palette must supply every Blueprint role
    const partial: CanvasPalette = { background: "#FFFFFF" };
    expect(partial.background).toBe("#FFFFFF");
  });

  it.each(Object.keys(FIXTURES))("keeps %s byte-for-byte when the palette is omitted or explicitly Blueprint", (name) => {
    const [pieces, options] = FIXTURES[name];
    expect(renderBlueprint(pieces, { ...options, palette: BLUEPRINT })).toBe(standard(name));
    for (const role of ROLES) expect(standard(name)).not.toContain(SCREEN[role]);
  });

  it.each(Object.keys(FIXTURES))("recolours %s without moving or reshaping anything", (name) => {
    const svg = themed(name);
    expect(svg).not.toBe(standard(name));
    expect(asBlueprint(svg)).toBe(standard(name));
    for (const role of DRAWN) {
      if (name === "empty" && !["background", "grid", "gridStrong"].includes(role)) continue;
      if (name === "poloExternal" && role === "label") continue;
      expect(svg).not.toContain(BLUEPRINT[role]);
    }
  });

  it("colours the background, grid, outlines, allowance, fold, notches, grain and labels of a drafted tee", () => {
    const svg = themed("tee");
    expect(svg).toContain(`style="background:${SCREEN.background};border-radius:8px"`);
    expect(svg).toMatch(new RegExp(`<rect x="0" y="0" width="[^"]+" height="[^"]+" fill="${SCREEN.background}"/>`));
    expect(count(svg, `stroke="${SCREEN.grid}" stroke-width="1" vector-effect`)).toBeGreaterThan(0);
    expect(count(svg, `stroke="${SCREEN.gridStrong}" stroke-width="1" vector-effect`)).toBeGreaterThan(0);
    // front is active by default; back and sleeve are plain outlines
    expect(count(svg, `fill="${SCREEN.fillActive}" stroke="${SCREEN.lineActive}" stroke-width="2"`)).toBe(1);
    expect(count(svg, `fill="${SCREEN.fill}" stroke="${SCREEN.line}" stroke-width="1.4"`)).toBe(2);
    expect(count(svg, `stroke="${SCREEN.marker}" stroke-width="1" stroke-dasharray="2 2"`)).toBe(3);
    expect(count(svg, `stroke="${SCREEN.gridStrong}" stroke-width="1.4" vector-effect="non-scaling-stroke" stroke-dasharray="1.4 1.2"`)).toBe(2);
    expect(count(svg, `fill="${SCREEN.marker}" font-size="2.2"`)).toBe(2);
    expect(count(svg, `stroke="${SCREEN.marker}" stroke-width="1.2"`)).toBeGreaterThan(0);
    expect(count(svg, `fill="none" stroke="${SCREEN.marker}" stroke-width="1" vector-effect`)).toBe(6);
    expect(count(svg, `fill="${SCREEN.label}" font-size="2.6"`)).toBe(3);
  });

  it("colours drafted Polo construction marks and their inline labels", () => {
    const svg = themed("poloInline");
    const marks = svg.match(/<[^>]*data-pattern-mark="[^"]+"[^>]*>/g) ?? [];
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) expect(mark).toContain(`stroke="${SCREEN.marker}"`);
    expect(svg).toContain(`fill="${SCREEN.marker}"`);
    expect(svg).toContain("SEW TO FRONT SLIT");
  });

  it("keeps external annotation text out of a themed Polo while colouring its geometry", () => {
    const svg = themed("poloExternal");
    expect(svg).not.toContain("<text");
    expect(svg).not.toContain(SCREEN.label);
    expect(count(svg, `stroke="${SCREEN.lineActive}" stroke-width="2"`)).toBe(1);
    expect(svg).toContain(`data-pattern-mark`);
  });

  it("colours a darted piece's apex ring", () => {
    expect(themed("fitted")).toContain(`r="0.9" fill="none" stroke="${SCREEN.marker}"`);
  });

  it("colours the grid and background of an empty canvas", () => {
    const svg = themed("empty");
    expect(svg).toContain(`fill="${SCREEN.background}"`);
    expect(svg).toContain(`stroke="${SCREEN.gridStrong}"`);
    expect(svg).not.toContain("<g transform");
  });
});

const lowerShape = { waistHalf: 22, hipHalf: 26, waistY: 40, hipY: 58 };
const polo2 = {
  placketLength: 14, placketWidth: 3, buttonCount: 2, standHeight: 2, collarLeafDepth: 5, collarProfile: "band" as const,
  standFrontRise: 0, collarPointExtension: 0.5, sideVentDepth: 4, backHemDrop: 2,
};
const teeFront = rolePiece(tee, "front");
const handles = pieceHandles(teeFront);
const placed = [{ name: "front", cut: [point(1, 1), point(11, 1), point(11, 21), point(1, 21)] }];
const jeans = draftJeansCore(STANDARD_M);
const graded = gradeRun(STANDARD_M, TSHIRT_GRADE, TSHIRT_SIZES, draftTshirt);
const FABRIC = "#123456";
const circle = { [SKIRT_CIRCLE_FULLNESS_OPTION_ID]: 75 };
const wrap = { [SKIRT_WRAP_OVERLAP_OPTION_ID]: 20, [SKIRT_WRAP_FACING_WIDTH_OPTION_ID]: 5 };

type Draw = (palette?: CanvasPalette) => string;

// Every renderer the app draws on screen, with the palette as its trailing argument.
const SCREEN_RENDERERS: Record<string, Draw> = {
  body: (p) => renderBody(STANDARD_M, true, NECKLINE_DEFAULT, undefined, "front", undefined, undefined, undefined, undefined, p),
  sleevelessBody: (p) => renderBody(STANDARD_M, false, NECKLINE_DEFAULT, 8, "front", undefined, undefined, undefined, undefined, p),
  poloShapedBody: (p) => renderBody(STANDARD_M, true, NECKLINE_DEFAULT, undefined, "back", polo2,
    { widthHalf: 10, frontDepth: 8, backDepth: 3 }, lowerShape, undefined, p),
  bodyPair: (p) => renderBodyPair(STANDARD_M, true, NECKLINE_DEFAULT, NECKLINE_DEFAULT, undefined, undefined, undefined, undefined, undefined, p),
  sideCroquis: (p) => renderSideCroquis(STANDARD_M, "upper", p),
  lowerSideCroquis: (p) => renderSideCroquis(STANDARD_M, "lower", p),
  garment: (p) => renderGarment(STANDARD_M, FABRIC, true, NECKLINE_DEFAULT, NECKLINE_DEFAULT, undefined, undefined, undefined, p),
  poloGarment: (p) => renderGarment(STANDARD_M, FABRIC, true, NECKLINE_DEFAULT, NECKLINE_DEFAULT, undefined, polo2, undefined, p),
  crewneck: (p) => renderCrewneckFigure(STANDARD_M, FABRIC, undefined, p),
  invalidCrewneck: (p) => renderCrewneckFigure(STANDARD_M, FABRIC, { neckbandDepth: 99 }, p),
  nest: (p) => renderNest(graded, p),
  fabricNest: (p) => renderFabricNest(placed, 150, 30, 0.42, true, p),
  narrowFabricNest: (p) => renderFabricNest(placed, 8, 30, 0.42, false, p),
  editor: (p) => renderEditor(teeFront, handles, editorViewBox(teeFront), handles[0]!.id, p),
  hoodieBody: (p) => renderHoodieBody(STANDARD_M, {}, "front", p),
  hoodiePair: (p) => renderHoodieBodyPair(STANDARD_M, {}, p),
  hoodie: (p) => renderHoodieGarment(STANDARD_M, FABRIC, {}, p),
  jeansBody: (p) => renderJeansBody(jeans, "back", p),
  jeansPair: (p) => renderJeansBodyPair(jeans, p),
  jeans: (p) => renderJeansAssembled(jeans, p),
  joggerBody: (p) => renderJoggerBody(STANDARD_M, {}, "front", p),
  joggerPair: (p) => renderJoggerBodyPair(STANDARD_M, {}, p),
  jogger: (p) => renderJoggerGarment(STANDARD_M, FABRIC, {}, p),
  shortsBody: (p) => renderShortsBody(STANDARD_M, {}, "back", p),
  shortsPair: (p) => renderShortsBodyPair(STANDARD_M, {}, p),
  shorts: (p) => renderShortsGarment(STANDARD_M, FABRIC, {}, p),
  shortsSide: (p) => renderShortsSide(STANDARD_M, {}, p),
  trouserBody: (p) => renderTrouserBody(STANDARD_M, DEFAULT_TROUSER_OPTIONS, "front", p),
  trouserPair: (p) => renderTrouserBodyPair(STANDARD_M, DEFAULT_TROUSER_OPTIONS, p),
  trouser: (p) => renderTrouserGarment(STANDARD_M, FABRIC, DEFAULT_TROUSER_OPTIONS, p),
  trouserSide: (p) => renderTrouserSide(STANDARD_M, DEFAULT_TROUSER_OPTIONS, p),
  skirt: (p) => renderSkirtGarment(STANDARD_M, FABRIC, {}, p),
  gatheredSkirt: (p) => renderSkirtGarment(STANDARD_M, FABRIC, { [SKIRT_GATHER_RATIO_OPTION_ID]: 1.5, [SKIRT_CASING_DEPTH_OPTION_ID]: 4 }, p),
  pleatedSkirt: (p) => renderSkirtGarment(STANDARD_M, FABRIC, { [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: 4, [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: 3 }, p),
  pausedPleatSkirt: (p) => renderSkirtGarment(STANDARD_M, FABRIC, { [SKIRT_BOX_PLEAT_COUNT_OPTION_ID]: 12, [SKIRT_BOX_PLEAT_SPACING_OPTION_ID]: 12 }, p),
  tieredSkirt: (p) => renderSkirtGarment(STANDARD_M, FABRIC, { [SKIRT_TIER_COUNT_OPTION_ID]: 3, [SKIRT_TIER_GATHER_RATIO_OPTION_ID]: 1.4 }, p),
  pausedTieredSkirt: (p) => renderSkirtGarment(STANDARD_M, FABRIC, { [SKIRT_TIER_COUNT_OPTION_ID]: 99, [SKIRT_TIER_GATHER_RATIO_OPTION_ID]: 1.4 }, p),
  wrapSkirt: (p) => renderSkirtGarment(STANDARD_M, FABRIC, wrap, p),
  pausedWrapSkirt: (p) => renderSkirtGarment(STANDARD_M, FABRIC, { ...wrap, [SKIRT_WRAP_OVERLAP_OPTION_ID]: 50 }, p),
  circleSkirt: (p) => renderSkirtGarment(STANDARD_M, FABRIC, circle, p),
  pausedCircleSkirt: (p) => renderSkirtGarment(STANDARD_M, FABRIC, { ...circle, ...wrap }, p),
  skirtBody: (p) => renderSkirtBody(STANDARD_M, {}, p),
};

/** Retired dark-canvas accents that live outside the Blueprint roles. */
const BLUEPRINT_ONLY = ["#1B2A3D", "#2E496B", "#5FA8D8", "#FFFFFF", "#FFAE9E", "rgba(232,178,58", "rgb(232,178,58)", "rgb(90,165,235)", "font-size:11px"];
const shapeOnly = (svg: string): string =>
  svg.replace(/#[0-9A-Fa-f]{6}|rgba?\([^)]*\)/g, "COLOR").replace(/font-size:1[14]px/g, "font-size:CAPTION");

describe.each(Object.entries(SCREEN_RENDERERS))("%s screen palette", (_name, draw) => {
  it("keeps Blueprint bytes when the palette is omitted", () => {
    expect(draw()).toBe(draw(BLUEPRINT));
  });

  it("recolours every Blueprint value without moving or reshaping anything", () => {
    const svg = draw(SCREEN);
    expect(svg).toContain(SCREEN.background);
    for (const value of [...Object.values(BLUEPRINT), ...BLUEPRINT_ONLY]) expect(svg).not.toContain(value);
    expect(shapeOnly(svg)).toBe(shapeOnly(draw()));
  });

  it.each([["Light", UI_CANVAS_LIGHT], ["Warm Dark", UI_CANVAS_DARK]] as const)("draws on the %s canvas", (_theme, palette) => {
    const svg = draw(palette);
    expect(svg).toContain(`background:${palette.background}`);
    expect(svg).not.toContain(BLUEPRINT.background);
    expect(svg).not.toContain(BLUEPRINT.line);
  });
});

describe("size-run ramp", () => {
  const strokes = (svg: string): string[] => [...new Set([...svg.matchAll(/stroke="(rgb[^"]+)"/g)].map((match) => match[1]!))];

  it("ramps the Dark screen palette from its ink through amber to its accent", () => {
    const ramp = strokes(renderNest(graded, UI_CANVAS_DARK));
    // Rings are drawn largest first: accent, half-way, amber, half-way, ink.
    expect(ramp).toEqual(["rgb(224,122,136)", "rgb(227,150,114)", "rgb(230,178,92)", "rgb(237,207,160)", "rgb(243,236,227)"]);
  });

  it("ramps the Light screen palette across teal, ochre and wine", () => {
    const ramp = strokes(renderNest(graded, UI_CANVAS_LIGHT));
    expect(ramp).toEqual(["rgb(123,30,44)", "rgb(131,56,22)", "rgb(138,82,0)", "rgb(85,84,52)", "rgb(31,86,104)"]);
  });

  it("draws a single size in the starting colour", () => {
    expect(strokes(renderNest(graded.slice(0, 1), UI_CANVAS_LIGHT))).toEqual(["rgb(31,86,104)"]);
    expect(strokes(renderNest(graded.slice(0, 1)))).toEqual(["rgb(90,165,235)"]);
  });
});

describe("Polo band-collar screen contrast", () => {
  it("picks contrast-safe detail colour by fabric luminance on screen palettes while preserving Blueprint", () => {
    const draw = (fabric: string, palette?: CanvasPalette) =>
      renderGarment(STANDARD_M, fabric, true, NECKLINE_DEFAULT, NECKLINE_DEFAULT, undefined, polo2, undefined, palette);
    expect(draw("#3A4150")).toContain(`<g color="${BLUEPRINT.line}">`);
    expect(draw("#3A4150", UI_CANVAS_LIGHT)).toContain(`<g color="#fbf8f3">`);
    expect(draw("#051020", UI_CANVAS_DARK)).toContain(`<g color="#fbf8f3">`);
    expect(draw("#D8CDB8", UI_CANVAS_LIGHT)).toContain(`<g color="#221b18">`);
    expect(draw("navy", UI_CANVAS_LIGHT)).toContain(`<g color="${UI_CANVAS_LIGHT.line}">`);
  });
});
