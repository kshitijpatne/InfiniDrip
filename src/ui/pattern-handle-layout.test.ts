// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { layoutPatternHandles, placePatternHandles } from "./pattern-handle-layout";

describe("screen-space pattern controls", () => {
  it("gives coincident anchors separate targets when space permits and keeps a target in a cramped drawing", () => {
    const anchors = [{ x: 50, y: 50 }, { x: 50, y: 50 }];
    const [first, second] = placePatternHandles(anchors, { left: 0, right: 100, top: 0, bottom: 100 });
    expect(first).toEqual(anchors[0]);
    expect(Math.hypot(second!.x - first!.x, second!.y - first!.y)).toBeCloseTo(26);
    expect(placePatternHandles(anchors, { left: 0, right: 24, top: 0, bottom: 24 }))
      .toEqual([{ x: 12, y: 12 }, { x: 12, y: 12 }]);
  });

  it("keeps the corner at its true point and leads the displaced edge handle back to the same point", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.innerHTML = '<g data-direct-handles>'
      + '<line data-direct-leader/><g data-direct-edge><circle data-direct-hit cx="25" cy="25"/></g>'
      + '<line data-direct-leader/><g data-direct-handle><circle data-direct-hit cx="25" cy="25"/></g></g>';
    const overlay = svg.firstElementChild!;
    Object.defineProperty(svg, "getBoundingClientRect", { value: () => new DOMRect(0, 0, 100, 100) });

    layoutPatternHandles(document.createElementNS(svg.namespaceURI!, "svg") as SVGSVGElement);
    layoutPatternHandles(svg); // SVG APIs unavailable, as in a detached rendering surface.
    expect(svg.querySelector("[data-direct-edge]")!.hasAttribute("transform")).toBe(false);
    Object.defineProperty(overlay, "getScreenCTM", { value: () => ({ a: 2, d: 2, e: 0, f: 0 }) });
    layoutPatternHandles(svg);

    const [edgeLeader, cornerLeader] = svg.querySelectorAll("[data-direct-leader]");
    expect(cornerLeader!.getAttribute("x2")).toBe("25");
    expect(cornerLeader!.getAttribute("y2")).toBe("25");
    expect(cornerLeader!.hasAttribute("data-displaced")).toBe(false);
    expect(edgeLeader!.getAttribute("x1")).toBe("25");
    expect(edgeLeader!.getAttribute("y1")).toBe("25");
    expect(edgeLeader!.hasAttribute("data-displaced")).toBe(true);
    expect(Math.hypot(Number(edgeLeader!.getAttribute("x2")) - 25, Number(edgeLeader!.getAttribute("y2")) - 25)).toBeCloseTo(13);
    expect(svg.querySelector("[data-direct-handle]")!.getAttribute("transform")).toContain("scale(3.75 3.75)");
  });
});
