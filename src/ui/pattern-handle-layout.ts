import type { Point } from "../geometry/point";

const HIT_RADIUS = 12;
const TARGET_GAP = 26;
const SYMBOL_SCALE = HIT_RADIUS / 1.6;

interface Bounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Keep each mark as close as possible to its anchor while giving it a distinct target. */
export function placePatternHandles(anchors: readonly Point[], bounds: Bounds): Point[] {
  const placed: Point[] = [];
  for (const anchor of anchors) {
    const preferred = {
      x: Math.max(bounds.left + HIT_RADIUS, Math.min(bounds.right - HIT_RADIUS, anchor.x)),
      y: Math.max(bounds.top + HIT_RADIUS, Math.min(bounds.bottom - HIT_RADIUS, anchor.y)),
    };
    const available = (p: Point): boolean =>
      p.x >= bounds.left + HIT_RADIUS && p.x <= bounds.right - HIT_RADIUS
      && p.y >= bounds.top + HIT_RADIUS && p.y <= bounds.bottom - HIT_RADIUS
      && placed.every((other) => (other.x - p.x) ** 2 + (other.y - p.y) ** 2 >= TARGET_GAP ** 2);
    if (available(preferred)) {
      placed.push(preferred);
      continue;
    }
    let closest: Point | undefined;
    // A finite, screen-space search. Early rings keep the leaders short even on small pieces.
    for (let ring = 1; !closest && ring <= 12; ring++) {
      const radius = ring * TARGET_GAP / 2;
      const count = ring * 8;
      let distance = Infinity;
      for (let i = 0; i < count; i++) {
        const angle = i * 2 * Math.PI / count;
        const point = { x: preferred.x + radius * Math.cos(angle), y: preferred.y + radius * Math.sin(angle) };
        const squared = (point.x - anchor.x) ** 2 + (point.y - anchor.y) ** 2;
        if (squared < distance && available(point)) {
          closest = point;
          distance = squared;
        }
      }
    }
    // On an unusually small drawing, the keyboard and exact positions remain usable.
    placed.push(closest ?? preferred);
  }
  return placed;
}

export function layoutPatternHandles(svg: SVGSVGElement): void {
  const overlay = svg.querySelector<SVGGElement>(":scope > [data-direct-handles]");
  const matrix = overlay?.getScreenCTM?.();
  if (!overlay || !matrix || !(matrix.a > 0 && matrix.d > 0)) return;
  const leaders = [...overlay.querySelectorAll<SVGLineElement>("[data-direct-leader]")];
  const handles = [...overlay.querySelectorAll<SVGGElement>("[data-direct-handle], [data-direct-edge]")];
  const marks = handles.map((element, index) => {
    const circle = element.querySelector("circle[data-direct-hit]")!;
    const x = Number(circle.getAttribute("cx"));
    const y = Number(circle.getAttribute("cy"));
    return { element, leader: leaders[index]!, x, y, anchor: { x: x * matrix.a + matrix.e, y: y * matrix.d + matrix.f } };
  });
  // Give existing corner and curve anchors first choice. Edge handles can move off the seam and point back to it.
  const ordered = [...marks.filter(({ element }) => element.hasAttribute("data-direct-handle")),
    ...marks.filter(({ element }) => element.hasAttribute("data-direct-edge"))];
  const centres = placePatternHandles(ordered.map(({ anchor }) => anchor), svg.getBoundingClientRect());
  ordered.forEach(({ element, leader, x, y, anchor }, index) => {
    const centre = centres[index]!;
    const dx = (centre.x - anchor.x) / matrix.a;
    const dy = (centre.y - anchor.y) / matrix.d;
    element.setAttribute("transform", "translate(" + (x + dx) + " " + (y + dy) + ") scale("
      + (SYMBOL_SCALE / matrix.a) + " " + (SYMBOL_SCALE / matrix.d) + ") translate(" + -x + " " + -y + ")");
    leader.setAttribute("x1", String(x));
    leader.setAttribute("y1", String(y));
    leader.setAttribute("x2", String(x + dx));
    leader.setAttribute("y2", String(y + dy));
    leader.toggleAttribute("data-displaced", Math.hypot(centre.x - anchor.x, centre.y - anchor.y) > 1);
  });
}
