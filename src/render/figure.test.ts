// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { STANDARD_M } from "../drafting";
import { FIGURE_VIEWBOX, figureLandmarks, renderFigure, renderFigures, widthFromCircumference, type FigureView } from "./figure";

const VIEWS: readonly FigureView[] = ["front", "back", "side"];
const viewBox = (svg: string): string => svg.match(/viewBox="([^"]+)"/)![1]!;

describe("body figure", () => {
  it("turns a circumference into the width of an ellipse with that perimeter", () => {
    for (const ratio of [0.6, 0.72, 1]) {
      const width = widthFromCircumference(100, ratio);
      const a = width / 2, b = (width * ratio) / 2;
      // Numerical perimeter of the ellipse.
      let perimeter = 0;
      const steps = 20000;
      for (let i = 0; i < steps; i++) {
        const t0 = (i / steps) * 2 * Math.PI, t1 = ((i + 1) / steps) * 2 * Math.PI;
        perimeter += Math.hypot(a * (Math.cos(t1) - Math.cos(t0)), b * (Math.sin(t1) - Math.sin(t0)));
      }
      expect(perimeter).toBeCloseTo(100, 1);
    }
  });

  it("draws widths from the measurements: more chest, hip, thigh and shoulder make a wider figure", () => {
    const base = figureLandmarks(STANDARD_M);
    const big = figureLandmarks({ ...STANDARD_M, chest: 120, hip: 120, waist: 100, thigh: 70, shoulderWidth: 50, bicep: 44 });
    expect(big.chestHalf / base.chestHalf).toBeCloseTo(1.2, 5);
    expect(big.hipHalf / base.hipHalf).toBeCloseTo(1.2, 5);
    expect(big.thighDia / base.thighDia).toBeCloseTo(70 / 58, 5);
    expect(big.shoulderHalf).toBe(25);
    expect(big.upperArmDia / base.upperArmDia).toBeCloseTo(44 / 38, 5);
  });

  it("reads the vertical measurements as given and keeps the leg on a fixed reference floor", () => {
    const base = figureLandmarks(STANDARD_M);
    expect(base.waistY - base.underarmY).toBeCloseTo(18, 5);
    expect(base.hipY - base.waistY).toBe(STANDARD_M.hipDepth);
    expect(base.seatY - base.waistY).toBe(STANDARD_M.crotchDepth);
    // The inseam measures the garment, so a short-inseam short does not shorten the body.
    expect(figureLandmarks({ ...STANDARD_M, inseam: 10 }).floorY).toBe(base.floorY);
    expect(figureLandmarks({ ...STANDARD_M, inseam: 110 }).floorY).toBe(base.floorY);
  });

  it("holds one camera: the frame is the same for every measurement and every view", () => {
    const frame = `${FIGURE_VIEWBOX.x} ${FIGURE_VIEWBOX.y} ${FIGURE_VIEWBOX.width} ${FIGURE_VIEWBOX.height}`;
    for (const m of [STANDARD_M, { ...STANDARD_M, chest: 140, hip: 150, length: 95, crotchDepth: 34 }, { ...STANDARD_M, chest: 70, hip: 80, shoulderWidth: 34 }]) {
      for (const view of VIEWS) expect(viewBox(renderFigure(m, view))).toBe(frame);
    }
  });

  it("draws finite, valid outlines in all three views, across extreme measurements", () => {
    const extremes = [STANDARD_M, { ...STANDARD_M, chest: 160, waist: 150, hip: 170, thigh: 90, knee: 60, bicep: 60, neck: 55 },
      { ...STANDARD_M, chest: 60, waist: 50, hip: 70, thigh: 35, knee: 25, bicep: 20, neck: 28, shoulderWidth: 30 }];
    for (const m of extremes) for (const view of VIEWS) {
      const svg = renderFigure(m, view);
      expect(svg).not.toMatch(/NaN|Infinity|undefined/);
      expect(svg.match(/<path /g)!.length).toBeGreaterThanOrEqual(view === "front" || view === "back" ? 9 : 5);
    }
  });

  it("marks every landmark as a focusable, named group wired to its measurement field", () => {
    const svg = renderFigure(STANDARD_M, "front", { used: ["chest", "hipDepth"] });
    const dom = document.createElement("div");
    dom.innerHTML = svg;
    const marks = [...dom.querySelectorAll("[data-landmark]")];
    expect(marks.map((mark) => mark.getAttribute("data-dim"))).toEqual(expect.arrayContaining(["neck", "shoulderWidth", "chest", "waist", "hip", "thigh", "knee", "bicep", "armholeDepth", "hipDepth", "crotchDepth"]));
    for (const mark of marks) {
      expect(mark.getAttribute("tabindex")).toBe("0");
      expect(mark.getAttribute("aria-label")).toMatch(/\d/);
    }
    expect(dom.querySelector('[data-landmark="chest"]')!.getAttribute("data-used")).toBe("true");
    expect(dom.querySelector('[data-landmark="waist"]')!.getAttribute("data-used")).toBe("false");
    expect(dom.querySelector("title")!.textContent).toBe("Front body figure");
    expect(dom.querySelector("desc")!.textContent).toContain("inseam measures the garment");
  });

  it("renders the given hem above or below the reference floor without moving it", () => {
    const svg = renderFigure(STANDARD_M, "side", { hems: () => [{ y: 152, label: "Hem 111", description: "Leg hem, 111 cm below waist" }] });
    expect(svg).toContain("Hem 111");
    expect(svg).toMatch(/data-landmark="hem"[^>]*><line [^>]*y1="152"[^>]*y2="152"/);
    expect(renderFigure(STANDARD_M, "front")).not.toContain('data-landmark="hem"');
  });

  it("the side view shows the chest, waist and hip depth, not width", () => {
    const L = figureLandmarks(STANDARD_M);
    expect(L.chestDepth / (L.chestHalf * 2)).toBeCloseTo(0.72, 5);
    const svg = renderFigure(STANDARD_M, "side");
    expect(svg).not.toContain('data-landmark="shoulderWidth"');
  });

  it("sets figures side by side under one label each", () => {
    const set = renderFigures(STANDARD_M, ["front", "back"]);
    expect((set.match(/<svg/g) ?? []).length).toBe(2);
    expect(set).toContain(">Front<");
    expect(set).toContain(">Back<");
  });
});

it("draws a hem that is only part of the width between its own ends", () => {
  const svg = renderFigure(STANDARD_M, "front", { hems: () => [{ y: 120, label: "Left leg hem", description: "Left leg hem, 70 cm", span: [-14, -3] }] });
  expect(svg).toMatch(/data-landmark="hem"[^>]*><line x1="-14" y1="120" x2="-3" y2="120"/);
});
