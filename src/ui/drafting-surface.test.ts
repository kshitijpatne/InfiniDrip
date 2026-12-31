import { describe, expect, it } from "vitest";
import { frameAt, frameDrawing, placeDrawing, reachableShift, viewBoxOf, zoomAbout, type ViewBox } from "./drafting-surface";

/** Where drawing point (x, y) lands, relative to the column and the unshifted top. */
const screen = (viewBox: ViewBox, frame: ReturnType<typeof frameDrawing>, anchor: "origin" | "centre",
                x: number, y: number): [number, number] => {
  const at = placeDrawing(viewBox, frame, anchor);
  const k = at.width / viewBox[2];
  return [at.left + (x - viewBox[0]) * k, at.top + (y - viewBox[1]) * k];
};

describe("drafting surface camera", () => {
  it("first shows the drawing exactly where the fitted frame had it, centred in its column", () => {
    const viewBox: ViewBox = [0, 4, 200, 100];
    const frame = frameDrawing(viewBox, 800, 1000, "origin");
    expect(placeDrawing(viewBox, frame, "origin")).toEqual({ width: 800, height: 400, left: 100, top: 0 });
  });

  it("keeps the pattern origin and scale while the drawing grows, shrinks or trims differently", () => {
    const first: ViewBox = [0, 4, 200, 100];
    const frame = frameDrawing(first, 800, 1000, "origin");
    const origin = screen(first, frame, "origin", 0, 20);
    for (const next of [[0, 6, 240, 130], [0, 2, 150, 80]] as const) {
      const at = placeDrawing(next, frame, "origin");
      expect(at.width / next[2]).toBeCloseTo(4, 10);
      expect(at.height / next[3]).toBeCloseTo(4, 10);
      screen(next, frame, "origin", 0, 20).forEach((value, axis) => expect(value).toBeCloseTo(origin[axis]!, 10));
    }
  });

  it("keeps a centred figure's centre line while it widens on both sides", () => {
    const first: ViewBox = [-50, -10, 100, 200];
    const frame = frameDrawing(first, 300, 500, "centre");
    const centre = screen(first, frame, "centre", 0, 0);
    const wider: ViewBox = [-70, -10, 140, 220];
    screen(wider, frame, "centre", 0, 0).forEach((value, axis) => expect(value).toBeCloseTo(centre[axis]!, 10));
  });

  it("does not push a drawing wider than its column past the left edge when first framed", () => {
    expect(placeDrawing([0, 0, 100, 100], frameDrawing([0, 0, 100, 100], 900, 400, "origin"), "origin").left).toBe(0);
  });

  it("rebuilds a camera from a placement, for either anchor", () => {
    const viewBox: ViewBox = [-20, 6, 200, 100];
    for (const anchor of ["origin", "centre"] as const) {
      const at = placeDrawing(viewBox, frameAt(viewBox, 3, { left: 12, top: -8 }, anchor), anchor);
      expect(at).toEqual({ width: 600, height: 300, left: 12, top: -8 });
    }
  });

  it("moves drawings together only as far as any of them starts before the scroll origin", () => {
    expect(reachableShift([{ left: 4, top: 0 }, { left: 9, top: 2 }])).toEqual({ x: 0, y: 0 });
    expect(reachableShift([{ left: -6, top: 3 }, { left: -2, top: -40 }])).toEqual({ x: 6, y: 40 });
    // A rounding trace hides nothing and moves nothing.
    expect(reachableShift([{ left: -0.4, top: -0.007 }])).toEqual({ x: 0, y: 0 });
    expect(reachableShift([{ left: -0.5, top: 0 }])).toEqual({ x: 0.5, y: 0 });
  });

  it("zooms about the viewport centre, shifting content only for what scrolling cannot express", () => {
    const centre = { x: 400, y: 300 };
    for (const [ratio, scroll] of [[1.25, { x: 0, y: 0 }], [0.8, { x: 500, y: 40 }], [0.5, { x: 0, y: 0 }]] as const) {
      const next = zoomAbout(ratio, scroll, centre);
      for (const axis of ["x", "y"] as const) {
        expect(next.scroll[axis]).toBeGreaterThanOrEqual(0);
        expect(next.shift[axis]).toBeGreaterThanOrEqual(0);
        // Any content point q is then seen at centre + ratio * (where it was seen - centre).
        for (const q of [0, 250, 900]) {
          expect(ratio * q + next.shift[axis] - next.scroll[axis])
            .toBeCloseTo(centre[axis] + ratio * (q - scroll[axis] - centre[axis]), 8);
        }
      }
    }
    expect(zoomAbout(1.25, { x: 0, y: 0 }, centre).shift).toEqual({ x: 0, y: 0 });
    // A least shift moves the content and the scroll position alike, so the screen is unchanged.
    const least = zoomAbout(0.8, { x: 500, y: 400 }, centre, { x: 0, y: 12 });
    expect(least.shift.y).toBe(12);
    expect(least.scroll.y - least.shift.y).toBeCloseTo(0.8 * 400 - 0.2 * 300, 8);
  });

  it("reads a view box and falls back when there is none to read", () => {
    const svg = (value: string | null) => ({ getAttribute: () => value }) as unknown as Element;
    expect(viewBoxOf(svg("-1 2 30 40"))).toEqual([-1, 2, 30, 40]);
    for (const bad of [null, "", "0 0 0 10", "a b c d"]) expect(viewBoxOf(svg(bad))).toEqual([0, 0, 100, 100]);
  });
});
