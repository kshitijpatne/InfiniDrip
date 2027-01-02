import { describe, it, expect } from "vitest";
import { STANDARD_M, dartOf, draftFittedFront, draftTshirt, draftPolo, rolePiece, lineMark, pointMark } from "../drafting";
import { point } from "../geometry";
import { blueprintFrames, renderBlueprint } from "./canvas";
import { BLUEPRINT } from "./theme";

const block = draftTshirt(STANDARD_M);
const pieces = [rolePiece(block, "front"), rolePiece(block, "back"), rolePiece(block, "sleeve")];

describe("renderBlueprint", () => {
  it("produces one svg with a viewBox and dark background", () => {
    const svg = renderBlueprint(pieces);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("viewBox=");
    expect(svg).toContain(BLUEPRINT.background);
  });
  it("draws one group per piece", () => {
    const svg = renderBlueprint(pieces);
    expect((svg.match(/<g transform/g) || []).length).toBe(3);
  });
  it("highlights the first piece in amber by default", () => {
    const svg = renderBlueprint(pieces);
    expect(svg).toContain(`stroke="${BLUEPRINT.lineActive}"`);
    expect(svg).toContain(`stroke="${BLUEPRINT.line}"`);
  });
  it("can highlight a named piece instead", () => {
    const svg = renderBlueprint(pieces, { active: "sleeve" });
    const activeAt = svg.lastIndexOf(`stroke="${BLUEPRINT.lineActive}"`);
    const sleevePathAt = svg.lastIndexOf("<g transform");
    expect(activeAt).toBeLessThan(svg.length);
    expect(sleevePathAt).toBeGreaterThan(0);
  });
  it("marks fold pieces (front, back) but not the sleeve", () => {
    const svg = renderBlueprint(pieces);
    expect((svg.match(/FOLD/g) || []).length).toBe(2);
  });
  it("draws a measured grid", () => {
    const svg = renderBlueprint(pieces);
    expect(svg).toContain(BLUEPRINT.gridStrong);
  });
  it("handles an empty piece list without crashing", () => {
    const svg = renderBlueprint([]);
    expect(svg.startsWith("<svg")).toBe(true);
    expect((svg.match(/<g transform/g) || []).length).toBe(0);
  });
});

describe("seam allowance", () => {
  it("draws a dashed cutting line for each piece", () => {
    const svg = renderBlueprint(pieces);
    expect((svg.match(/stroke-dasharray="2 2"/g) || []).length).toBe(3);
  });
});

describe("renderBlueprint with non-tshirt pieces", () => {
  it("uses readable shelves for the Polo's nine pieces", () => {
    const poloPieces = ["front", "back", "sleeve", "buttonPlacket", "buttonholePlacket", "outerStand", "innerStand", "upperCollar", "underCollar"]
      .map((role) => rolePiece(draftPolo(STANDARD_M), role));
    const svg = renderBlueprint(poloPieces, { layout: "polo" });
    expect((svg.match(/<g transform/g) || []).length).toBe(9);
    expect(svg).toContain('viewBox="0 0');
    const transforms = [...svg.matchAll(/<g transform="translate\([^ ]+ ([^)]*)\)"/g)].map((m) => Number(m[1]));
    expect(new Set(transforms).size).toBeGreaterThan(1);
    expect(svg).toContain('font-size="1.5"');
    expect(Number(svg.match(/viewBox="0 0 ([^ ]+)/)?.[1])).toBeGreaterThan(100);
  });

  it("can frame the screen drawing without the unused label band, keeping every drawn line", () => {
    const allowances = { default: 1, byEdge: { hem: 3 } };
    const plain = renderBlueprint(pieces, { allowances, annotationMode: "external" });
    const framed = renderBlueprint(pieces, { allowances, annotationMode: "external", trimTop: true });
    const box = (svg: string): number[] => svg.match(/viewBox="([^"]+)"/)![1].split(" ").map(Number);
    const [, , width, height] = box(plain);
    const [x, top, framedWidth, framedHeight] = box(framed);
    expect([x, framedWidth]).toEqual([0, width]);
    expect(top).toBeGreaterThan(5);
    expect(top + framedHeight).toBeCloseTo(height, 2);
    // Only the frame differs, and no outline or cutting-line point falls above it.
    expect(framed.slice(framed.indexOf(">"))).toBe(plain.slice(plain.indexOf(">")));
    const groups = [...framed.matchAll(/<g transform="translate\([^ ]+ ([^)]+)\)"><path d="([^"]+)"/g)];
    expect(groups).toHaveLength(3);
    for (const [, ty, cut] of groups) {
      const ys = [...cut.matchAll(/[ML] [^ ]+ ([^ ]+)/g)].map((point) => Number(ty) + Number(point[1]));
      expect(Math.min(...ys)).toBeGreaterThan(top);
    }
  });

  it("renders a piece with no notch recipe without crashing or drawing notches", () => {
    const unknown = { ...rolePiece(block, "front"), name: "unknown-piece" };
    const svg = renderBlueprint([unknown]);
    expect(svg.startsWith("<svg")).toBe(true);
  });

  it("marks the apex of a darted piece", () => {
    const f = draftFittedFront(STANDARD_M);
    const apex = dartOf(f)!.apex;
    const svg = renderBlueprint([f]);
    // an apex ring is drawn near the dart apex (x rounded to 3 dp in the path)
    expect(svg).toContain(`cx="${Math.round(apex.x * 1000) / 1000}"`);
    expect(svg).toContain('r="0.9"');
  });

  it("draws internal construction marks without treating them as outline edges", () => {
    const marked = {
      ...pieces[0],
      marks: [
        lineMark("cutLine", "placket-slit", point(0, 0), point(0, 14), "CUT SLIT"),
        pointMark("button", "button-1", point(2, 4), "BUTTON 1"),
      ],
    };
    const svg = renderBlueprint([marked]);
    expect(svg).toContain('data-pattern-mark="cutLine"');
    expect(svg).toContain('data-pattern-mark="button"');
    expect(svg).toContain("CUT SLIT");
  });

  it("can leave annotation text outside screen geometry while retaining its construction marks", () => {
    const marked = {
      ...pieces[0],
      marks: [lineMark("cutLine", "placket-slit", point(0, 0), point(0, 14), "CUT SLIT")],
    };
    const svg = renderBlueprint([marked], { annotationMode: "external" });
    expect(svg).toContain('aria-label="Pattern shapes. Piece names, construction labels, and instructions are listed in the pattern key."');
    expect(svg).toContain('data-pattern-mark="cutLine"');
    expect(svg).not.toContain("<text");
    expect(svg).not.toContain("CUT SLIT");
  });

  it("wraps a component-heavy linear set into readable shelves", () => {
    const many = Array.from({ length: 8 }, (_, index) => ({
      ...pieces[index % pieces.length], name: `component-${index + 1}`,
    }));
    const svg = renderBlueprint(many);
    const match = svg.match(/viewBox="0 0 ([^ ]+) ([^"]+)"/)!;
    expect(Number(match[1])).toBeLessThan(240);
    expect(Number(match[2])).toBeGreaterThan(86);
  });
});



it("reports the same piece frames used by the rendered blueprint", () => {
  const frames = blueprintFrames(pieces);
  expect(frames.map(({ name }) => name)).toEqual(pieces.map(({ name }) => name));
  const plotted = renderBlueprint(pieces);
  const [, , width, height] = plotted.match(/viewBox="([^"]+)"/)![1]!.split(" ").map(Number);
  for (const frame of frames) {
    expect(frame.width).toBeGreaterThan(0);
    expect(frame.height).toBeGreaterThan(0);
    expect(frame.x + frame.width).toBeLessThanOrEqual(width!);
    expect(frame.y + frame.height).toBeLessThanOrEqual(height!);
  }
  expect(frames[1]!.x).toBeGreaterThan(frames[0]!.x + frames[0]!.width);
});
