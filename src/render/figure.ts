// The body Figure: one standing human drawn from the measurements, the same way for every garment.
// Centimetres, y down, y = 0 at the high point of the shoulder, x = 0 on the centre line. The camera never moves:
// the frame is FIGURE_VIEWBOX whatever the numbers are, so a longer torso or wider hip reads as a change of the
// figure against a fixed ruler, not as a re-zoom.
//
// What is measured and what is a reference: every width comes from its circumference (an ellipse with the
// front-to-back ratio of that body region); shoulder width, armhole depth, waist-to-hip and waist-to-seat depths
// are read as given. The garment inseam is a FINISHED garment length, not a body length, so the leg below the seat
// runs to a fixed reference floor; the garment's own hem is drawn as a line. Those reference constants are named
// here and said on the drawing (the <desc>), not hidden.

import type { Measurements } from "../drafting";
import { derive } from "../drafting";
import type { CanvasPalette } from "./canvas";
import { BLUEPRINT } from "./theme";

export type FigureView = "front" | "back" | "side";

/** Fixed frame, cm: x −92…92, y −34…152. */
export const FIGURE_VIEWBOX = { x: -92, y: -34, width: 184, height: 186 } as const;

/** Reference constants — not measurements; named so nothing is hidden. */
export const FIGURE_REFERENCE = {
  /** High point of the shoulder down to the floor. */
  floorY: 141,
  /** Underarm down to the natural waist. */
  underarmToWaist: 18,
  /** Chin to the top of the head; the neck between shoulder and chin. */
  neckLength: 8,
  headHeight: 23,
  headWidth: 15.5,
  /** Front-to-back depth as a share of width, by region. */
  depthRatio: { neck: 1, chest: 0.72, waist: 0.7, hip: 0.72, limb: 1 },
  footLength: 25,
} as const;

const round = (n: number): number => Math.round(n * 100) / 100;
const num = (n: number): string => String(round(n));

/** Width (cm) of an ellipse with the given front-to-back ratio that has circumference `c` (Ramanujan). */
export function widthFromCircumference(c: number, ratio: number): number {
  const a = 0.5, b = ratio / 2;
  const perimeterOfUnit = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  return c / perimeterOfUnit;
}

export interface FigureLandmarks {
  readonly neckHalf: number; readonly shoulderHalf: number; readonly slope: number;
  readonly chestHalf: number; readonly waistHalf: number; readonly hipHalf: number;
  readonly underarmY: number; readonly waistY: number; readonly hipY: number; readonly seatY: number; readonly kneeY: number;
  readonly thighDia: number; readonly kneeDia: number; readonly ankleDia: number; readonly upperArmDia: number;
  readonly floorY: number;
  readonly chestDepth: number; readonly waistDepth: number; readonly hipDepth: number;
}

/** Every position of the figure, computed once from the measurements. */
export function figureLandmarks(m: Measurements): FigureLandmarks {
  const R = FIGURE_REFERENCE;
  const d = derive(m);
  const waistY = m.armholeDepth + R.underarmToWaist;
  const seatY = waistY + m.crotchDepth;
  const floorY = Math.max(R.floorY, seatY + 40);
  const chestW = widthFromCircumference(m.chest, R.depthRatio.chest);
  const waistW = widthFromCircumference(m.waist, R.depthRatio.waist);
  const hipW = widthFromCircumference(m.hip, R.depthRatio.hip);
  return {
    neckHalf: m.neck / Math.PI / 2, shoulderHalf: m.shoulderWidth / 2, slope: d.shoulderSlope,
    chestHalf: chestW / 2, waistHalf: waistW / 2, hipHalf: hipW / 2,
    underarmY: m.armholeDepth, waistY, hipY: waistY + m.hipDepth, seatY, kneeY: seatY + (floorY - seatY) * 0.52,
    thighDia: m.thigh / Math.PI, kneeDia: m.knee / Math.PI, ankleDia: Math.max(6, (m.knee / Math.PI) * 0.62),
    upperArmDia: m.bicep / Math.PI, floorY,
    chestDepth: chestW * R.depthRatio.chest, waistDepth: waistW * R.depthRatio.waist, hipDepth: hipW * R.depthRatio.hip,
  };
}

type P = readonly [number, number];
/** A smooth closed outline through the points (Catmull-Rom as cubic Béziers). */
function smoothClosed(points: readonly P[]): string {
  const n = points.length;
  const at = (i: number): P => points[(i + n) % n]!;
  let d = `M ${num(at(0)[0])} ${num(at(0)[1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    d += ` C ${num(p1[0] + (p2[0] - p0[0]) / 6)} ${num(p1[1] + (p2[1] - p0[1]) / 6)}` +
      ` ${num(p2[0] - (p3[0] - p1[0]) / 6)} ${num(p2[1] - (p3[1] - p1[1]) / 6)} ${num(p2[0])} ${num(p2[1])}`;
  }
  return `${d} Z`;
}
const mirror = (points: readonly P[]): P[] => points.map(([x, y]): P => [-x, y]).reverse();

/** Outline of the silhouette parts of one figure, as separate closed paths. */
export function figureShapes(m: Measurements, view: FigureView): { readonly torso: string; readonly legs: readonly string[]; readonly arms: readonly string[]; readonly head: string; readonly feet: readonly string[]; readonly neck: string } {
  const L = figureLandmarks(m);
  const R = FIGURE_REFERENCE;
  const headCy = -(R.neckLength + R.headHeight / 2);
  if (view === "side") {
    // Profile, facing +x: front = +x. Hips sit slightly behind the chest's centre.
    const f = (half: number, shift = 0): [number, number] => [half + shift, -half + shift];
    const [cF, cB] = f(L.chestDepth / 2);
    const [wF, wB] = f(L.waistDepth / 2);
    const [hF, hB] = f(L.hipDepth / 2, -L.hipDepth * 0.04);
    const nD = m.neck / Math.PI / 2;
    const torso = smoothClosed([
      [nD, 0], [cF * 0.9, L.underarmY * 0.55], [cF, L.underarmY], [wF, L.waistY], [hF, L.hipY], [hF * 0.9, L.seatY],
      [hB * 0.9, L.seatY], [hB - 0.8, L.hipY], [wB, L.waistY], [cB, L.underarmY], [cB * 0.92, L.underarmY * 0.45], [-nD, 0],
    ]);
    const legX = hF * 0.1;
    const leg = smoothClosed([
      [legX + L.thighDia / 2, L.seatY - 2], [legX + L.kneeDia / 2, L.kneeY], [legX + L.ankleDia / 2, L.floorY - 6],
      [legX - L.ankleDia / 2, L.floorY - 6], [legX - L.kneeDia / 2, L.kneeY], [legX - L.thighDia / 2, L.seatY - 2],
    ]);
    const foot = smoothClosed([
      [legX - L.ankleDia / 2, L.floorY - 6], [legX + L.ankleDia / 2, L.floorY - 6], [legX + R.footLength - 6, L.floorY - 2.5],
      [legX + R.footLength - 5, L.floorY], [legX - 4, L.floorY],
    ]);
    const arm = smoothClosed([
      [L.upperArmDia / 2, L.slope], [L.upperArmDia * 0.42, L.waistY], [L.upperArmDia * 0.28, L.seatY],
      [-L.upperArmDia * 0.28, L.seatY], [-L.upperArmDia * 0.42, L.waistY], [-L.upperArmDia / 2, L.slope],
    ]);
    return { torso, legs: [leg], arms: [arm], head: headEllipse(R.headWidth * 1.08 / 2, R.headHeight / 2, 1.5, headCy), feet: [foot], neck: neckShape(nD, nD * 0.9, 1) };
  }
  // Front and back share one silhouette (a standing human is symmetric to this drawing's accuracy).
  const right: P[] = [
    [L.neckHalf, 0], [L.shoulderHalf, L.slope], [L.chestHalf + 0.6, L.underarmY], [L.waistHalf, L.waistY],
    [L.hipHalf, L.hipY], [L.hipHalf * 0.97, L.seatY - 1],
  ];
  const torso = smoothClosed([...right, ...mirror(right)]);
  const gap = 1;
  const legC = Math.max(L.hipHalf * 0.5, gap + L.thighDia / 2);
  const legRight = (sign: 1 | -1): P[] => [
    [sign * (legC + L.thighDia / 2), L.seatY + 3], [sign * (legC + L.kneeDia / 2), L.kneeY], [sign * (legC + L.ankleDia / 2), L.floorY - 6],
    [sign * (legC - L.ankleDia / 2), L.floorY - 6], [sign * (legC - L.kneeDia / 2), L.kneeY], [sign * gap, L.seatY - 1],
  ];
  const legs = [smoothClosed(legRight(1)), smoothClosed(legRight(-1))];
  const feet = ([1, -1] as const).map((s) => smoothClosed([
    [s * (legC - L.ankleDia / 2), L.floorY - 6], [s * (legC + L.ankleDia / 2), L.floorY - 6], [s * (legC + L.ankleDia / 2 + 3), L.floorY - 1],
    [s * (legC + 1), L.floorY], [s * (legC - L.ankleDia / 2 - 1), L.floorY - 1],
  ]));
  const armC = Math.max(L.shoulderHalf - L.upperArmDia / 2 + 1.5, L.chestHalf + L.upperArmDia * 0.42 + 1);
  const wristY = L.seatY - 2;
  const armRight = (sign: 1 | -1): P[] => [
    [sign * (armC + L.upperArmDia / 2), L.slope + 1], [sign * (armC + L.upperArmDia * 0.42 + 0.6), L.waistY], [sign * (armC + L.upperArmDia * 0.3 + 1.2), wristY],
    [sign * (armC - L.upperArmDia * 0.3 + 1.2), wristY], [sign * (armC - L.upperArmDia * 0.42 + 0.6), L.waistY], [sign * (armC - L.upperArmDia / 2), L.slope + 1],
  ];
  const hand = (sign: 1 | -1): string => smoothClosed([
    [sign * (armC + L.upperArmDia * 0.3 + 1.2), wristY], [sign * (armC + 4.4), wristY + 9], [sign * (armC + 1.2), wristY + 17],
    [sign * (armC - 2.4), wristY + 9], [sign * (armC - L.upperArmDia * 0.3 + 1.2), wristY],
  ]);
  return {
    torso, legs, feet, arms: [smoothClosed(armRight(1)), smoothClosed(armRight(-1)), hand(1), hand(-1)],
    head: headEllipse(R.headWidth / 2, R.headHeight / 2, 0, headCy), neck: neckShape(L.neckHalf, L.neckHalf * 0.9, 0),
  };
}

function neckShape(baseHalf: number, topHalf: number, shift: number): string {
  const top = -FIGURE_REFERENCE.neckLength - 1;
  return `M ${num(-baseHalf)} 0.6 L ${num(-topHalf + shift)} ${num(top)} L ${num(topHalf + shift)} ${num(top)} L ${num(baseHalf)} 0.6 Z`;
}

function headEllipse(rx: number, ry: number, cx: number, cy: number): string {
  return `M ${num(cx - rx)} ${num(cy)} A ${num(rx)} ${num(ry)} 0 1 0 ${num(cx + rx)} ${num(cy)} A ${num(rx)} ${num(ry)} 0 1 0 ${num(cx - rx)} ${num(cy)} Z`;
}

export interface FigureOptions {
  /** Measurement fields the garment uses; their landmarks are drawn strong, the rest are quiet. */
  readonly used?: readonly string[];
  /** The garment's hem as a line on the figure. */
  readonly hem?: { readonly y: number; readonly label: string };
  readonly palette?: CanvasPalette;
  /** Markup drawn over the body in the same frame, by view (the garment on the figure). */
  readonly overlay?: (view: FigureView) => string;
}

const FONT = 'font-family="system-ui, sans-serif"';
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The hem a garment draws on the figure: its length from the shoulder (tops), from the seat down (legs) or from the waist (skirts). */
export function figureHem(m: Measurements, fields: readonly string[], region: "upper" | "lower"): { readonly y: number; readonly label: string } {
  const L = figureLandmarks(m);
  if (region === "upper") return { y: m.length, label: `Hem ${m.length}` };
  if (fields.includes("inseam")) return { y: Math.min(L.seatY + m.inseam, L.floorY), label: `Hem ${round(m.inseam)} below seat` };
  return { y: Math.min(L.waistY + m.length, L.floorY), label: `Hem ${m.length} below waist` };
}

/** One figure as a self-contained SVG. Landmarks are keyboard-focusable groups carrying `data-dim` so the existing
 *  measurement spotlight (hover and focus on a row ↔ the line on the figure) works unchanged. */
export function renderFigure(m: Measurements, view: FigureView, options: FigureOptions = {}): string {
  const T = options.palette ?? BLUEPRINT;
  const L = figureLandmarks(m);
  const shapes = figureShapes(m, view);
  const used = new Set(options.used ?? []);
  const vb = FIGURE_VIEWBOX;
  const fill = `fill="${T.fill}" stroke="${T.line}" stroke-width="1.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"`;
  const body = [shapes.neck, shapes.head, ...shapes.legs, ...shapes.feet, ...shapes.arms, shapes.torso].map((d) => `<path d="${d}" ${fill}/>`).join("");
  const side = view === "side";
  const xr = side ? 34 : Math.max(L.shoulderHalf, L.hipHalf) + 20;
  const xl = -xr;
  const GAP = 6;
  /** Spread label heights so no two labels touch; returns the label y for each input y, in input order. */
  const spread = (ys: readonly number[]): number[] => {
    const order = ys.map((y, i) => [y, i] as const).sort((p, q) => p[0] - q[0]);
    const out: number[] = new Array(ys.length).fill(0);
    let last = -Infinity;
    for (const [y, i] of order) { last = Math.max(y, last + GAP); out[i] = last; }
    return out;
  };
  const text = (x: number, y: number, anchor: "start" | "end", s: string): string =>
    `<text x="${num(x)}" y="${num(y + 1.7)}" font-size="5" text-anchor="${anchor}" fill="${T.label}" ${FONT}>${esc(s)}</text>`;
  const stroke = (strong: boolean): string => strong ? T.lineActive : T.marker;
  const lineAttrs = (strong: boolean): string => `stroke="${stroke(strong)}" stroke-width="${strong ? 1.6 : 0.9}" vector-effect="non-scaling-stroke"${strong ? "" : ' stroke-dasharray="2 2"'}`;
  const thin = `stroke="${T.marker}" stroke-width="0.7" stroke-opacity="0.7" vector-effect="non-scaling-stroke"`;
  const circ = (name: string, v: number): string => `${name} ${round(v)} cm around`;
  const legC = Math.max(L.hipHalf * 0.5, 1 + L.thighDia / 2);
  const armC = Math.max(L.shoulderHalf - L.upperArmDia / 2 + 1.5, L.chestHalf + L.upperArmDia * 0.42 + 1);

  interface Across { readonly field: string; readonly label: string; readonly y: number; readonly half: number; readonly aria: string }
  const across: Across[] = [
    { field: "neck", label: `Neck ${round(m.neck)} (circ)`, y: -4, half: m.neck / Math.PI / 2, aria: circ("Neck", m.neck) },
    ...(side ? [] : [{ field: "shoulderWidth", label: `Shoulder ${round(m.shoulderWidth)}`, y: L.slope + 1, half: L.shoulderHalf, aria: `Shoulder width ${round(m.shoulderWidth)} cm` }]),
    { field: "chest", label: `Chest ${round(m.chest)} (circ)`, y: L.underarmY, half: side ? L.chestDepth / 2 : L.chestHalf, aria: circ("Chest", m.chest) },
    ...(side ? [] : [{ field: "bicep", label: `Bicep ${round(m.bicep)} (circ)`, y: L.underarmY + 10, half: armC + L.upperArmDia / 2, aria: circ("Bicep", m.bicep) }]),
    { field: "waist", label: `Waist ${round(m.waist)} (circ)`, y: L.waistY, half: side ? L.waistDepth / 2 : L.waistHalf, aria: circ("Waist", m.waist) },
    { field: "hip", label: `Hip ${round(m.hip)} (circ)`, y: L.hipY, half: side ? L.hipDepth / 2 : L.hipHalf, aria: circ("Hip", m.hip) },
    { field: "thigh", label: `Thigh ${round(m.thigh)} (circ)`, y: L.seatY + 8, half: (side ? 0 : legC) + L.thighDia / 2, aria: circ("Thigh", m.thigh) },
    { field: "knee", label: `Knee ${round(m.knee)} (circ)`, y: L.kneeY, half: (side ? 0 : legC) + L.kneeDia / 2, aria: circ("Knee", m.knee) },
  ];
  if (options.hem) across.push({ field: "length", label: options.hem.label, y: options.hem.y, half: xr - 2, aria: `${options.hem.label} cm` });
  const rightYs = spread(across.map((row) => row.y));
  const acrossMarks = across.map((row, i) => {
    const strong = used.has(row.field) || row.field === "length";
    const ty = rightYs[i]!;
    const leader = Math.abs(ty - row.y) > 0.1 ? `<polyline points="${num(xr)},${num(row.y)} ${num(xr + 1)},${num(ty)}" fill="none" ${thin}/>` : "";
    const tick = (x: number): string => `<line x1="${num(x)}" y1="${num(row.y - 1.6)}" x2="${num(x)}" y2="${num(row.y + 1.6)}" ${thin}/>`;
    return `<g data-dim="${row.field}" data-landmark="${row.field === "length" ? "hem" : row.field}" data-used="${strong}" tabindex="0" role="img" aria-label="${esc(row.aria)}">` +
      `<line x1="${num(-row.half)}" y1="${num(row.y)}" x2="${num(row.half)}" y2="${num(row.y)}" ${lineAttrs(strong)}/>` +
      `<line x1="${num(row.half)}" y1="${num(row.y)}" x2="${num(xr)}" y2="${num(row.y)}" ${thin}/>${leader}` +
      `${tick(-row.half)}${tick(row.half)}${text(xr + 1.5, ty, "start", row.label)}</g>`;
  });

  interface Down { readonly field: string; readonly label: string; readonly y1: number; readonly y2: number; readonly x: number; readonly aria: string }
  const down: Down[] = [
    { field: "armholeDepth", label: `Armhole depth ${round(m.armholeDepth)}`, y1: 0, y2: L.underarmY, x: xl, aria: `Armhole depth ${round(m.armholeDepth)} cm` },
    { field: "hipDepth", label: `Waist to hip ${round(m.hipDepth)}`, y1: L.waistY, y2: L.hipY, x: xl, aria: `Waist to hip ${round(m.hipDepth)} cm` },
    { field: "crotchDepth", label: `Waist to seat ${round(m.crotchDepth)}`, y1: L.waistY, y2: L.seatY, x: xl + 5, aria: `Waist to seat ${round(m.crotchDepth)} cm` },
  ];
  const leftYs = spread(down.map((row) => (row.y1 + row.y2) / 2));
  const downMarks = down.map((row, i) => {
    const strong = used.has(row.field);
    const mid = (row.y1 + row.y2) / 2;
    const ty = leftYs[i]!;
    // Labels keep to the left column; a bracket nearer the figure reaches over with a leader.
    const lx = xl - 2;
    const leader = row.x !== xl || Math.abs(ty - mid) > 0.1 ? `<polyline points="${num(row.x)},${num(mid)} ${num(xl - 1)},${num(ty)}" fill="none" ${thin}/>` : "";
    const cap = (y: number): string => `<line x1="${num(row.x - 1.6)}" y1="${num(y)}" x2="${num(row.x + 1.6)}" y2="${num(y)}" ${thin}/>`;
    return `<g data-dim="${row.field}" data-landmark="${row.field}" data-used="${strong}" tabindex="0" role="img" aria-label="${esc(row.aria)}">` +
      `<line x1="${num(row.x)}" y1="${num(row.y1)}" x2="${num(row.x)}" y2="${num(row.y2)}" ${lineAttrs(strong)}/>${cap(row.y1)}${cap(row.y2)}${leader}` +
      `${text(lx, ty, "end", row.label)}</g>`;
  });
  const marks = acrossMarks;
  const hem = downMarks.join("");
  const title = `${view === "front" ? "Front" : view === "back" ? "Back" : "Side"} body figure`;
  const desc = `Drawn from your measurements on a fixed 1 cm scale. Widths come from the circumferences; leg length below the seat is a fixed reference, ` +
    `because the inseam measures the garment, not your body.`;
  const grid: string[] = [];
  for (let y = Math.ceil(vb.y / 10) * 10; y <= vb.y + vb.height; y += 10) grid.push(`<line x1="${vb.x}" y1="${y}" x2="${vb.x + vb.width}" y2="${y}" stroke="${T.grid}" stroke-width="${y % 50 === 0 ? 0.5 : 0.25}"/>`);
  for (let x = Math.ceil(vb.x / 10) * 10; x <= vb.x + vb.width; x += 10) grid.push(`<line x1="${x}" y1="${vb.y}" x2="${x}" y2="${vb.y + vb.height}" stroke="${T.grid}" stroke-width="${x % 50 === 0 ? 0.5 : 0.25}"/>`);
  return `<svg viewBox="${vb.x} ${vb.y} ${vb.width} ${vb.height}" width="100%" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="${title}" data-figure="${view}" ` +
    `style="background:${T.background};border-radius:8px"><title>${title}</title><desc>${esc(desc)}</desc>` +
    `<g data-figure-grid aria-hidden="true">${grid.join("")}</g>` +
    `<g data-edge="figure" data-figure-body>${body}</g>` + (options.overlay?.(view) ?? "") +
    (view === "back" ? `<line x1="0" y1="0" x2="0" y2="${num(L.seatY)}" stroke="${T.marker}" stroke-width="0.6" stroke-dasharray="3 2" vector-effect="non-scaling-stroke" aria-hidden="true"/>` : "") +
    `<g data-figure-landmarks>${marks.join("")}${hem}</g></svg>`;
}

/** Front and back (or any chosen set) side by side, sharing the fixed camera. */
export function renderFigures(m: Measurements, views: readonly FigureView[], options: FigureOptions = {}): string {
  const T = options.palette ?? BLUEPRINT;
  const name: Record<FigureView, string> = { front: "Front", back: "Back", side: "Side" };
  return `<div data-figure-set style="display:flex;gap:8px;width:100%">` + views.map((view) =>
    `<div style="flex:1;min-width:0"><div style="font-size:14px;color:${T.label};text-transform:uppercase;text-align:center;margin-bottom:4px">${name[view]}</div>` +
    `${renderFigure(m, view, options)}</div>`).join("") + `</div>`;
}
