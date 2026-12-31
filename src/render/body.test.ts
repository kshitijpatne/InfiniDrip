// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { STANDARD_M, derive, necklineEdge, NECKLINE_DEFAULT } from "../drafting";
import { tankFrontNeckline, tankBackNeckline } from "../drafting/tank";
import { renderBody, renderBodyPair } from "./body";
import { upperCroquisFigure } from "./croquis";

const svg = renderBody(STANDARD_M);

const viewBoxOf = (s: string): number[] =>
  s.match(/viewBox="([-\d. ]+)"/)![1].split(" ").map(Number);

describe("renderBody", () => {
  it("renders front and back figures together for Body view", () => {
    const pair = renderBodyPair(STANDARD_M, false, tankFrontNeckline(STANDARD_M), tankBackNeckline(STANDARD_M), STANDARD_M.strapWidth);
    expect(pair).toContain(">Front<");
    expect(pair).toContain(">Back<");
    expect((pair.match(/<svg/g) ?? []).length).toBe(2);
  });
  it("returns a self-contained SVG with a viewBox", () => {
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain("viewBox=");
  });

  it("draws a torso plus two arms (at least three paths)", () => {
    expect(svg.match(/<path/g)!.length).toBeGreaterThanOrEqual(3);
  });

  it("labels every raw measured input on the body", () => {
    expect(svg).toContain("Shoulder 45");
    expect(svg).toContain("Chest 100");
    expect(svg).toContain("Length 70");
    expect(svg).toContain("Armhole depth 24");
    expect(svg).toContain("Sleeve 22");
    expect(svg).toContain("Bicep 38");
  });

  it("keeps the longest left-side dimension label inside the viewBox", () => {
    const viewBoxMinX = viewBoxOf(svg)[0];
    const labelX = Number(svg.match(/<text x="(-?[\d.]+)"[^>]*text-anchor="end">Armhole depth 24<\/text>/)![1]);
    expect(labelX - viewBoxMinX).toBeGreaterThanOrEqual(34);
  });

  it("marks only the girth inputs (chest, bicep) as '(circ)', not the linear ones", () => {
    expect(svg).toContain("Chest 100 (circ)");
    expect(svg).toContain("Bicep 38 (circ)");
    expect(svg).not.toContain("Length 70 (circ)");
    // exactly the two circumference labels carry the marker
    expect(svg.match(/\(circ\)/g)!.length).toBe(2);
  });

  it("carries a faint head placeholder (orientation only, no data)", () => {
    expect(svg).toContain("<circle");
    expect(svg).toContain('stroke-opacity="0.5"');
  });

  it("scales the figure with the measurements — a longer body is taller", () => {
    const short = viewBoxOf(renderBody({ ...STANDARD_M, length: 60 }));
    const long = viewBoxOf(renderBody({ ...STANDARD_M, length: 90 }));
    expect(long[3]).toBeGreaterThan(short[3]); // viewBox height
  });

  it("takes its torso and arm paths from the shared upper croquis contract", () => {
    const d = derive(STANDARD_M);
    const neckline = necklineEdge(
      "front", d.neckWidthHalf, d.frontNeckDepth, d.shoulderHalf, STANDARD_M.armholeDepth, NECKLINE_DEFAULT);
    const figure = upperCroquisFigure(STANDARD_M, "front", { neckline });
    const paths = [...new DOMParser().parseFromString(svg, "image/svg+xml").querySelectorAll("path")]
      .map((p) => p.getAttribute("d"));

    expect(paths).toEqual([...figure.armPaths, figure.torsoPath]);
  });
});

describe("renderBody — measurement linking", () => {
  it("wraps each dimension in a group tagged with its measurement field", () => {
    for (const field of ["chest", "shoulderWidth", "length", "armholeDepth", "sleeveLength", "bicep"]) {
      expect(svg).toContain(`data-dim="${field}"`);
    }
  });

  it("has one tagged group per raw input (six), and none for ease", () => {
    expect(svg.match(/data-dim="/g)!.length).toBe(6);
    expect(svg).not.toContain('data-dim="ease"');
  });
});

describe("renderBody — outline edge linking", () => {
  const RAW = ["chest", "shoulderWidth", "length", "armholeDepth", "sleeveLength", "bicep"];

  it("tags outline segments for every raw input, plus the silhouette", () => {
    for (const field of RAW) expect(svg).toContain(`data-edge="${field}"`);
    expect(svg).toContain('data-edge="figure"');
  });

  it("tags exactly the six raw inputs and the figure — nothing for ease", () => {
    expect(svg.match(/data-edge="/g)!.length).toBe(RAW.length + 1);
    expect(svg).not.toContain('data-edge="ease"');
  });

  it("names edge groups from the same vocabulary as the dimension groups", () => {
    const named = (attr: string): string[] =>
      [...svg.matchAll(new RegExp(`${attr}="([^"]+)"`, "g"))]
        .map((mm) => mm[1])
        .filter((v) => v !== "figure")
        .sort();
    // A row hovers by field name; if the two maps ever drift, the hover silently
    // lights the dimension line but no outline. Pin them together.
    expect(named("data-edge")).toEqual(named("data-dim"));
  });

  it("gives every measurement a non-empty, non-overlapping set of real segments", () => {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();

    const seen = new Set<string>();
    for (const field of RAW) {
      const g = doc.querySelector(`[data-edge="${field}"]`)!;
      const lines = [...g.querySelectorAll("line")];
      expect(lines.length).toBeGreaterThan(0);
      for (const ln of lines) {
        // a real segment, not a zero-length stub
        const x1 = Number(ln.getAttribute("x1")), y1 = Number(ln.getAttribute("y1"));
        const x2 = Number(ln.getAttribute("x2")), y2 = Number(ln.getAttribute("y2"));
        expect(Math.hypot(x2 - x1, y2 - y1)).toBeGreaterThan(0);
        // no segment is claimed by two measurements
        const key = [x1, y1, x2, y2].join(",");
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }
  });

  it("draws the overlay on top of the silhouette it highlights", () => {
    // Painter's order: if an edge were drawn first, the figure would cover it.
    expect(svg.indexOf('data-edge="figure"')).toBeLessThan(svg.indexOf('data-edge="chest"'));
  });

  it("moves the tagged edges when the measurement they own changes", () => {
    const hemOf = (s: string): string =>
      s.match(/data-edge="length">(.*?)<\/g>/)![1];
    expect(hemOf(renderBody({ ...STANDARD_M, length: 60 })))
      .not.toBe(hemOf(renderBody({ ...STANDARD_M, length: 90 })));
  });
});

describe("renderBody — sleeveless (Slice 60)", () => {
  const sleeveless = renderBody(STANDARD_M, false);

  it("still returns a valid, self-contained SVG", () => {
    expect(sleeveless.startsWith("<svg")).toBe(true);
    expect(sleeveless).toContain("viewBox=");
  });

  it("draws torso plus neckline hover overlays — no arm quads", () => {
    expect(sleeveless.match(/<path/g)!.length).toBe(3);
  });

  it("carries no Sleeve or Bicep dimension/edge — neither measurement drives this garment", () => {
    expect(sleeveless).not.toContain("Sleeve");
    expect(sleeveless).not.toContain("Bicep");
    expect(sleeveless).not.toContain('data-dim="sleeveLength"');
    expect(sleeveless).not.toContain('data-dim="bicep"');
    expect(sleeveless).not.toContain('data-edge="sleeveLength"');
    expect(sleeveless).not.toContain('data-edge="bicep"');
  });

  it("still labels the four inputs a sleeveless garment DOES use", () => {
    expect(sleeveless).toContain("Shoulder 45");
    expect(sleeveless).toContain("Chest 100");
    expect(sleeveless).toContain("Length 70");
    expect(sleeveless).toContain("Armhole depth 24");
  });

  it("is narrower than the sleeved figure — no margin reserved for an arm that isn't drawn", () => {
    const vb = viewBoxOf(sleeveless);
    const vbSleeved = viewBoxOf(svg);
    expect(vb[2]).toBeLessThan(vbSleeved[2]); // viewBox width
  });

  it("defaults hasSleeve to true when omitted", () => {
    expect(renderBody(STANDARD_M)).toEqual(renderBody(STANDARD_M, true));
  });
});

describe("renderBody — real chest width and neckline sync (Slice 61)", () => {
  it("draws the torso at derive()'s real chestWidthHalf, not an independent guess", () => {
    const d = derive(STANDARD_M);
    // Slice 60 shipped this at bodyHalf = chest * 0.22 = 22, silently
    // diverging from the pattern's real 27.5 (chest 100 + ease 10) / 4.
    // Confirm the fix reads the SAME derived value the draft uses, not just
    // a coincidentally-updated literal.
    expect(d.chestWidthHalf).toBe(27.5);
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    // The chest DIMENSION line spans the full width horizontally (the two
    // "chest" EDGE lines are each one vertical side seam, not a span).
    const chestDim = doc.querySelector('[data-dim="chest"] line')!;
    const width = Math.abs(Number(chestDim.getAttribute("x2")) - Number(chestDim.getAttribute("x1")));
    expect(width).toBeCloseTo(2 * d.chestWidthHalf);
  });

  it("draws the real front collar geometry from necklineEdge(), not a fixed placeholder", () => {
    const d = derive(STANDARD_M);
    // Compute the expected curve the SAME way the render function does —
    // not a hardcoded literal that could drift from necklineEdge() unnoticed.
    const { cNeck, hps } = necklineEdge(
      "front", d.neckWidthHalf, d.frontNeckDepth, d.shoulderHalf, STANDARD_M.armholeDepth, NECKLINE_DEFAULT);
    const torso = svg.match(/<path d="([^"]+)" fill="[^"]*" stroke="[^"]*" stroke-width="1.4"/)![1];
    expect(torso).toContain(`${hps.x} 0`); // the collar meets the shoulder at the real width
    expect(torso).toContain(`0 ${cNeck.y}`); // the collar's deepest point is the real front depth
    expect(torso).toContain("C "); // a real cubic curve, not the old "Q" placeholder
  });

  it("draws a genuinely different collar for a deeper neckline shape (scoop vs crew)", () => {
    const crew = renderBody(STANDARD_M);
    const scoop = renderBody(STANDARD_M, true, tankFrontNeckline(STANDARD_M));
    const torsoOf = (s: string): string =>
      s.match(/<path d="([^"]+)" fill="[^"]*" stroke="[^"]*" stroke-width="1.4"/)![1];
    expect(torsoOf(scoop)).not.toBe(torsoOf(crew));
  });
});

describe("renderBody — real strap position for a sleeveless garment (Slice 63)", () => {
  const torsoOf = (s: string): string =>
    s.match(/<path d="([^"]+)" fill="[^"]*" stroke="[^"]*" stroke-width="1.4"/)![1];

  it("draws the torso's shoulder corner at the REAL strapWidth, not the full sleeved shoulder point", () => {
    const svgStrap = renderBody(STANDARD_M, false, tankFrontNeckline(STANDARD_M), 8);
    const torso = torsoOf(svgStrap);
    expect(torso).toContain("15 3.15"); // strapX at body.ts's own schematic shoulder slope
    expect(torso).not.toContain("22.5 3.15"); // NOT the full sleeved shoulderHalf
  });

  it("defaults to the full sleeved shoulder point when strapWidth is omitted — byte-identical to before Slice 63", () => {
    expect(renderBody(STANDARD_M, true, tankFrontNeckline(STANDARD_M)))
      .toEqual(renderBody(STANDARD_M, true, tankFrontNeckline(STANDARD_M), undefined));
  });

  it("moves the drawn strap point when strapWidth changes", () => {
    const narrow = torsoOf(renderBody(STANDARD_M, false, tankFrontNeckline(STANDARD_M), 12));
    const wide = torsoOf(renderBody(STANDARD_M, false, tankFrontNeckline(STANDARD_M), 20));
    expect(narrow).not.toBe(wide);
  });

  it("uses the drafted curved armhole for a tank, not a straight diagonal", () => {
    const svgStrap = renderBody(STANDARD_M, false, tankFrontNeckline(STANDARD_M), 8);
    expect(svgStrap).toContain("C 13.75 9 20 19 27.5 24");
  });

  it("shows an N03 back-armhole shift only in the back Body figure", () => {
    const back = (controlOffset: number) => renderBody(
      STANDARD_M, false, tankBackNeckline(STANDARD_M), STANDARD_M.strapWidth,
      "back", undefined, undefined, undefined, controlOffset,
    );
    const front = (controlOffset: number) => renderBody(
      STANDARD_M, false, tankFrontNeckline(STANDARD_M), STANDARD_M.strapWidth,
      "front", undefined, undefined, undefined, controlOffset,
    );

    expect(back(8)).not.toBe(back(0));
    expect(front(8)).toBe(front(0));
  });
});

describe("renderBody — Polo V1", () => {
  it("adds exact selected collar, stand, placket, and three button references to Front only", () => {
    const pair = renderBodyPair(STANDARD_M, true, NECKLINE_DEFAULT, NECKLINE_DEFAULT, undefined, {
      placketLength: 14, placketWidth: 3, standHeight: 2, collarLeafDepth: 5,
    });
    expect(pair).toContain('width="3" height="14"');
    expect((pair.match(/r="0.35"/g) ?? []).length).toBe(3);
  });
});

describe("renderBody — Polo V2", () => {
  const POLO_V2 = {
    placketLength: 14, placketWidth: 3, standHeight: 2, collarLeafDepth: 5,
    standFrontRise: 0.75, collarPointExtension: 1.5, sideVentDepth: 6, backHemDrop: 1.5,
  };

  it("keeps the shaped stand, collar, vent and drop linked on both Body views", () => {
    const pair = renderBodyPair(STANDARD_M, true, NECKLINE_DEFAULT, NECKLINE_DEFAULT, undefined, POLO_V2);
    expect((pair.match(/data-garment-detail="polo"/g) ?? []).length).toBe(2);
    expect(pair).toContain('data-position="front"');
    expect(pair).toContain('data-position="back"');
    for (const option of ["placketLength", "placketWidth", "standHeight", "collarLeafDepth", "standFrontRise", "collarPointExtension", "sideVentDepth", "backHemDrop"]) {
      expect(pair).toContain(`data-edge="option-${option}"`);
    }
    expect(pair).toContain("Length 70");
  });

  it("keeps a closed-vent, level-hem V2 body valid", () => {
    const svg = renderBody(STANDARD_M, true, NECKLINE_DEFAULT, undefined, "back", {
      placketLength: 14, placketWidth: 3, standHeight: 2, collarLeafDepth: 5,
      standFrontRise: 0, collarPointExtension: 0.5, sideVentDepth: 0, backHemDrop: 0,
    });
    expect(svg).toContain('data-edge="option-sideVentDepth"');
    expect(svg).toContain('data-edge="option-backHemDrop"');
    expect(svg).toContain('data-garment-detail="polo" data-position="back"');
  });

  it("uses safe defaults when a saved V2 Body option map is incomplete", () => {
    const options = {
      placketLength: 14, placketWidth: 3, standHeight: 2, collarLeafDepth: 5,
      standFrontRise: 0.75, collarPointExtension: 1.5,
    };
    const svg = renderBody(STANDARD_M, true, NECKLINE_DEFAULT, undefined, "back", options);
    const front = renderBody(STANDARD_M, true, NECKLINE_DEFAULT, undefined, "front", options);
    expect(svg).toContain('data-garment-detail="polo" data-position="back"');
    expect(svg).toContain('data-edge="option-backHemDrop"');
    expect(front).toContain('data-garment-detail="polo" data-position="front"');
  });
});

describe("renderBody — P08 band-collar schematic", () => {
  it.each([2, 3])("shows the band without pointed-leaf overlays and matches the %i-button choice", (buttonCount) => {
    const pair = renderBodyPair(STANDARD_M, true, NECKLINE_DEFAULT, NECKLINE_DEFAULT, undefined, {
      placketLength: 14, placketWidth: 3, standHeight: 2, collarLeafDepth: 5,
      collarProfile: "band", buttonCount, standFrontRise: 0,
    });
    expect((pair.match(/data-garment-detail="polo"/g) ?? []).length).toBe(2);
    expect(pair).toContain('data-edge="option-standHeight"><path');
    expect(pair).toContain('data-edge="option-standFrontRise"><path');
    expect(pair).not.toContain('data-edge="option-collarLeafDepth"');
    expect(pair).not.toContain('data-edge="option-collarPointExtension"');
    expect(pair).toContain('data-edge="option-placketLength"><rect');
    const placketGroups = [...pair.matchAll(/data-edge="option-placketLength">([\s\S]*?)<\/g>/g)];
    expect(placketGroups.flatMap(([, markup]) => [...markup.matchAll(/<circle/g)]).length).toBe(buttonCount);
  });

  it.each([2.5, Number.MAX_SAFE_INTEGER])("uses the bounded three-button fallback for invalid count %s", (buttonCount) => {
    const pair = renderBodyPair(STANDARD_M, true, NECKLINE_DEFAULT, NECKLINE_DEFAULT, undefined, {
      placketLength: 14, placketWidth: 3, standHeight: 2, collarLeafDepth: 5,
      collarProfile: "band", buttonCount, standFrontRise: 0,
    });
    const placketGroups = [...pair.matchAll(/data-edge="option-placketLength">([\s\S]*?)<\/g>/g)];
    expect(placketGroups.flatMap(([, markup]) => [...markup.matchAll(/<circle/g)]).length).toBe(3);
  });
});

describe("renderBody — woven-shirt independent neck", () => {
  it("uses the recipe-owned neck geometry and exposes the neck measurement", () => {
    const svg = renderBody(STANDARD_M, true, NECKLINE_DEFAULT, undefined, "front", undefined, {
      widthHalf: 10, frontDepth: 8, backDepth: 3,
    });
    const torso = svg.match(/<path d="([^\"]+)" fill="[^\"]*" stroke="[^\"]*" stroke-width="1.4"/)![1];
    expect(torso).toContain("10 0");
    expect(torso).toContain("0 8");
    expect(svg).toContain('data-dim="neck"');
    expect(svg).toContain("Neck 40 (circ)");
    expect(svg).toContain('data-edge="neck"');
  });

  it("keeps front and back depths distinct in the paired view", () => {
    const pair = renderBodyPair(STANDARD_M, true, NECKLINE_DEFAULT, NECKLINE_DEFAULT, undefined, undefined, {
      widthHalf: 10, frontDepth: 8, backDepth: 3,
    });
    expect(pair).toContain("0 8");
    expect(pair).toContain("0 3");
  });

  it("uses the woven shirt's measured lower shaping and exposes every lower field", () => {
    const lowerShape = {
      waistHalf: (STANDARD_M.waist + STANDARD_M.ease) / 4,
      hipHalf: (STANDARD_M.hip + STANDARD_M.ease) / 4,
      waistY: STANDARD_M.armholeDepth +
        (STANDARD_M.length - STANDARD_M.armholeDepth) * 0.35,
      hipY: STANDARD_M.armholeDepth +
        (STANDARD_M.length - STANDARD_M.armholeDepth) * 0.35 + STANDARD_M.hipDepth,
    };
    const svg = renderBody(STANDARD_M, true, NECKLINE_DEFAULT, undefined, "front", undefined, {
      widthHalf: 10, frontDepth: 8, backDepth: 3,
    }, lowerShape);
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    for (const field of ["waist", "hip", "hipDepth"]) {
      expect(doc.querySelector(`[data-dim="${field}"]`)).not.toBeNull();
      expect(doc.querySelector(`[data-edge="${field}"]`)).not.toBeNull();
    }
    expect(svg).toContain("Waist 84 (circ)");
    expect(svg).toContain("Hip 100 (circ)");
    expect(svg).toContain("Hip depth 20");
    expect(svg).toContain("23.5 40.1");
    expect(svg).toContain("27.5 60.1");
  });

  it("keeps the lower body preview tied to live waist, hip, and hip-depth values", () => {
    const shape = (waist: number, hip: number, hipDepth: number) => {
      const waistY = STANDARD_M.armholeDepth +
        (STANDARD_M.length - STANDARD_M.armholeDepth) * 0.35;
      return {
        waistHalf: (waist + STANDARD_M.ease) / 4,
        hipHalf: (hip + STANDARD_M.ease) / 4,
        waistY,
        hipY: waistY + hipDepth,
      };
    };
    const base = renderBody(STANDARD_M, true, NECKLINE_DEFAULT, undefined, "front", undefined, {
      widthHalf: 10, frontDepth: 8, backDepth: 3,
    }, shape(84, 100, 20));
    const changedMeasurements = { ...STANDARD_M, waist: 96, hip: 124, hipDepth: 24, length: 76 };
    const changed = renderBody(changedMeasurements, true, NECKLINE_DEFAULT, undefined, "front", undefined, {
      widthHalf: 10, frontDepth: 8, backDepth: 3,
    }, shape(changedMeasurements.waist, changedMeasurements.hip, changedMeasurements.hipDepth));
    expect(changed).not.toBe(base);
    expect(changed).toContain("Waist 96 (circ)");
    expect(changed).toContain("Hip 124 (circ)");
    expect(changed).toContain("Hip depth 24");
  });
});


describe("sleeved recipe neckline measurement targets", () => {
  it("highlights adjustable Crewneck neckline fields on the live front and back edges", () => {
    const neckline = {
      shape: "crew" as const,
      widthEase: STANDARD_M.neckWidthEase,
      frontDrop: STANDARD_M.neckDrop,
    };
    const front = renderBody(STANDARD_M, true, neckline);
    const back = renderBody(STANDARD_M, true, neckline, undefined, "back");

    expect(front).toContain('data-dim="neckDrop"');
    expect(front).toContain('data-edge="neckDrop"');
    expect(front).toContain('data-dim="neckWidthEase"');
    expect(front).toContain('data-edge="neckWidthEase"');
    expect(back).not.toContain('data-dim="neckDrop"');
    expect(back).toContain('data-dim="neckWidthEase"');
    expect(back).toContain('data-edge="neckWidthEase"');
  });
});
