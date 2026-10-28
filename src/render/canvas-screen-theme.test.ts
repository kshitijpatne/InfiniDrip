import { describe, it, expect } from "vitest";
import { STANDARD_M, blockPieces, draftFittedFront, draftTshirt, rolePiece } from "../drafting";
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
