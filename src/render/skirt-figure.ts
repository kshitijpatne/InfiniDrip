// The skirt's two figures, the lower-body siblings of render/garment.ts and
// render/body.ts:
//   • renderSkirtGarment — the assembled front/back panels, in fabric colour.
//   • renderSkirtBody     — an annotated lower-body figure with a dimension line
//                           for each raw input (waist, hip, hipDepth, length).
//
// Honesty (same rule as the tee body view): the figure only bends where we have a
// number. A skirt DOES measure the waist and hip, so unlike the tee the sides taper
// from waist to hip — that curve is earned. `ease` has no body dimension. Girths
// (waist, hip) are marked "(circ)": the drawn span is a body width, not the
// circumference, and the label says so.
//
// The body view draws a BODY and drapes CLOTH over it (Slice 43). Nothing above the
// waist: a head or shoulder stub would be decoration carrying no data. Below the
// waist everything is measured or structural — the hip flare, the waist-to-hip drop
// (`hipDepth`), and the hem. The legs are structural rather than measured: they
// exist so a hem always lands ON a body, and they run past the longest hem the
// length slider allows.
//
// Pure: measurements in, one SVG string out.

import { Measurements, skirtWidths, draftSkirt, type GarmentOptions } from "../drafting";
import type { Edge } from "../drafting/piece";
import { skirtHemAdjustmentQuarterCm, skirtHemWidthQuarterCm, isGatheredSkirtProfile, gatheredSkirtOptions,
  isBoxPleatedSkirtProfile, boxPleatGuideGroups, boxPleatGuideProblem,
  SKIRT_BOX_PLEAT_COUNT_OPTION_ID, SKIRT_BOX_PLEAT_SPACING_OPTION_ID,
  SKIRT_BOX_PLEAT_COUNT_OPTION, SKIRT_BOX_PLEAT_SPACING_OPTION,
  isTieredSkirtProfile, tieredSkirtOptions, tieredSkirtProblem,
  isWrapSkirtProfile, wrapSkirtOptions, wrapSkirtProblem,
  isCircleSkirtProfile, circleSkirtProblem, circleSkirtOptions } from "../drafting/skirt";
import { pieceBounds, pieceToPath } from "./shape";
import type { CanvasPalette } from "./canvas";
import { BLUEPRINT } from "./theme";
import { lowerCroquisFigure, lowerCroquisFlareCommand } from "./croquis";
import type { LowerCroquisAnchors } from "./croquis";

const round = (n: number): number => Math.round(n * 1000) / 1000;
const FONT = 'font-family="system-ui, sans-serif"';

function txt(T: CanvasPalette, x: number, y: number, s: string, anchor = "middle", size = 3): string {
  return `<text x="${round(x)}" y="${round(y)}" fill="${T.label}" font-size="${size}" ` +
    `${FONT} text-anchor="${anchor}">${s}</text>`;
}
function line(x1: number, y1: number, x2: number, y2: number, color: string, opacity = 1): string {
  return `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" ` +
    `stroke="${color}" stroke-width="0.8" stroke-opacity="${opacity}" vector-effect="non-scaling-stroke"/>`;
}
function dimH(T: CanvasPalette, xa: number, xb: number, y: number, label: string): string {
  return line(xa, y, xb, y, T.marker) +
    line(xa, y - 1.2, xa, y + 1.2, T.marker) +
    line(xb, y - 1.2, xb, y + 1.2, T.marker) +
    txt(T, (xa + xb) / 2, y - 1.8, label);
}
// A vertical dimension line with end caps and a label to one side:
// side = 1 puts the label to the right of the line, side = -1 to the left.
function dimV(T: CanvasPalette, x: number, ya: number, yb: number, label: string, side: 1 | -1): string {
  return line(x, ya, x, yb, T.marker) +
    line(x - 1.2, ya, x + 1.2, ya, T.marker) +
    line(x - 1.2, yb, x + 1.2, yb, T.marker) +
    txt(T, x + side * 1.8, (ya + yb) / 2, label, side === 1 ? "start" : "end");
}
function seg(T: CanvasPalette, x1: number, y1: number, x2: number, y2: number, width: number): string {
  return `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" ` +
    `stroke="${T.line}" stroke-width="${width}" stroke-linecap="round" ` +
    `vector-effect="non-scaling-stroke"/>`;
}
// The curved sibling of `seg`: an outline overlay that follows a path, not a chord.
function curveSeg(T: CanvasPalette, d: string, width: number): string {
  return `<path d="${d}" fill="none" stroke="${T.line}" stroke-width="${width}" ` +
    `stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
}

type Pt = readonly [number, number];
const pt = (p: Pt): string => `${round(p[0])} ${round(p[1])}`;

// ── the assembled view ────────────────────────────────────────────────────────

// One full skirt panel silhouette (front or back), centred on x = 0, waist at y = 0.
// Full panel = two drafted quarters, so the half-width is (girth + ease) / 4.
function skirtPanelPath(waistHalf: number, hipHalf: number, hemHalf: number, len: number, hipDrop: number): string {
  return [
    `M ${round(-waistHalf)} 0`,
    `L ${round(waistHalf)} 0`,          // waist
    `L ${round(hipHalf)} ${round(hipDrop)}`, // taper out to the hip
    `L ${round(hemHalf)} ${round(len)}`,      // side seam blends from hip to the hem width
    `L ${round(-hemHalf)} ${round(len)}`,     // hem
    `L ${round(-hipHalf)} ${round(hipDrop)}`, // back up the other side
    "Z",
  ].join(" ");
}

function renderPanel(T: CanvasPalette, waistHalf: number, hipHalf: number, hemHalf: number, len: number, hipDrop: number, fabric: string,
                     cx: number, top: number, label: string): string {
  const path = `<path d="${skirtPanelPath(waistHalf, hipHalf, hemHalf, len, hipDrop)}" data-edge="ease" fill="${fabric}" ` +
    `stroke="${T.line}" stroke-width="1.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  const band = line(-waistHalf, 4, waistHalf, 4, T.marker, 0.6); // a hint of the waistband
  const group = `<g transform="translate(${round(cx)} ${round(top)})">${path}${band}</g>`;
  const tag = `<text x="${round(cx)}" y="${round(top - 3)}" fill="${T.label}" ` +
    `font-size="2.6" ${FONT} text-anchor="middle">${label}</text>`;
  return group + tag;
}

function renderGatheredPanel(T: CanvasPalette, waistHalf: number, hipHalf: number, hemHalf: number, len: number, hipDrop: number,
  casingDepthCm: number, fabric: string, cx: number, top: number, label: string): string {
  const path = `<path d="${skirtPanelPath(waistHalf, hipHalf, hemHalf, len, hipDrop)}" data-part="gathered-skirt" fill="${fabric}" ` +
    `stroke="${T.line}" stroke-width="1.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  const guideHalf = hipDrop > 0
    ? waistHalf + (hipHalf - waistHalf) * casingDepthCm / hipDrop
    : waistHalf;
  const guide = `<line data-part="casing-stitch-guide" x1="${round(-guideHalf)}" y1="${round(casingDepthCm)}" ` +
    `x2="${round(guideHalf)}" y2="${round(casingDepthCm)}" stroke="${T.marker}" stroke-width="0.7" ` +
    `stroke-dasharray="1.2 1.1" vector-effect="non-scaling-stroke"/>`;
  const gathers = Array.from({ length: 9 }, (_, index) => {
    const x = -waistHalf + (2 * waistHalf * index) / 8;
    return line(x, 0.35, x, 1.6, T.marker, 0.75);
  }).join("");
  const group = `<g transform="translate(${round(cx)} ${round(top)})">${path}${guide}<g data-part="gather-marks">${gathers}</g></g>`;
  const tag = `<text x="${round(cx)}" y="${round(top - 3)}" fill="${T.label}" font-size="2.6" ${FONT} text-anchor="middle">${label}</text>`;
  return group + tag;
}

function renderBoxPleatGuides(T: CanvasPalette, m: Measurements, options: GarmentOptions): string {
  return boxPleatGuideGroups(m, options).flatMap((group) => [-1, 1].flatMap((side) => {
    const marks = [
      { x: group.leftFoldX, part: "box-pleat-fold", dash: "2 1" },
      { x: group.leftPlacementX, part: "box-pleat-placement", dash: "0.8 1" },
      { x: group.rollX, part: "box-pleat-roll", dash: "" },
      { x: group.rightPlacementX, part: "box-pleat-placement", dash: "0.8 1" },
      { x: group.rightFoldX, part: "box-pleat-fold", dash: "2 1" },
    ];
    return marks.map((mark) => `<line data-part="${mark.part}" data-group="${group.index}" ` +
      `x1="${round(mark.x * side)}" y1="0" x2="${round(mark.x * side)}" y2="${round(m.length)}" ` +
      `stroke="${T.marker}" stroke-width="${mark.part === "box-pleat-roll" ? "0.9" : "0.65"}" ` +
      `${mark.dash ? `stroke-dasharray="${mark.dash}" ` : ""}vector-effect="non-scaling-stroke"/>`);
  })).join("");
}

function renderWrapSkirtGarment(T: CanvasPalette, m: Measurements, fabric: string, options: GarmentOptions): string {
  const settings = wrapSkirtOptions(options);
  const { waistHalf, hipHalf } = skirtWidths(m);
  const top = 14;
  const margin = 6;
  const gap = 12;
  const frontWidth = settings.frontOverlapCm + hipHalf;
  const backCenter = margin + frontWidth + gap + hipHalf;
  const width = backCenter + hipHalf + margin;
  const height = top + m.length + margin;
  const frontPath = [
    "M 0 0",
    `L ${round(settings.frontOverlapCm + waistHalf)} 0`,
    `L ${round(settings.frontOverlapCm + hipHalf)} ${round(m.hipDepth)}`,
    `L ${round(settings.frontOverlapCm + hipHalf)} ${round(m.length)}`,
    `L 0 ${round(m.length)}`,
    "Z",
  ].join(" ");
  const front = `<g data-part="wrap-skirt-front" transform="translate(${margin} ${top})">` +
    `<path d="${frontPath}" fill="${fabric}" stroke="${T.line}" stroke-width="1.4" ` +
    `stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` +
    `<rect data-part="wrap-skirt-facing" x="0" y="0" width="${round(settings.overlapFacingWidthCm)}" ` +
    `height="${round(m.length)}" fill="${T.marker}" fill-opacity="0.28" stroke="${T.marker}" ` +
    `stroke-width="0.8" vector-effect="non-scaling-stroke"/>` +
    `<line data-part="wrap-skirt-underlap-edge" x1="${round(settings.frontOverlapCm)}" y1="0" ` +
    `x2="${round(settings.frontOverlapCm)}" y2="${round(m.length)}" stroke="${T.marker}" ` +
    `stroke-width="0.75" stroke-dasharray="2 1.5" vector-effect="non-scaling-stroke"/>` +
    `</g>` + txt(T, margin + frontWidth / 2, top - 3, "FRONT · OPEN OVERLAP", "middle", 2.6);
  const back = renderPanel(T, waistHalf, hipHalf, hipHalf, m.length, m.hipDepth, fabric, backCenter, top, "BACK");
  const heading = `<text data-part="wrap-skirt-summary" x="${round(width / 2)}" y="5" fill="${T.label}" ` +
    `font-size="2.5" ${FONT} text-anchor="middle">DIGITAL WRAP SKIRT · overlap ${settings.frontOverlapCm} cm · ` +
    `facing ${settings.overlapFacingWidthCm} cm · side-opening path retained</text>`;
  return `<svg viewBox="0 0 ${round(width)} ${round(height)}" width="100%" xmlns="http://www.w3.org/2000/svg" ` +
    `style="background:${T.background};border-radius:8px"><rect x="0" y="0" width="${round(width)}" ` +
    `height="${round(height)}" fill="${T.background}"/>${heading}${front}${back}</svg>`;
}

function renderCircleSkirtGarment(T: CanvasPalette, m: Measurements, fabric: string, options: GarmentOptions): string {
  const { fullnessPercent } = circleSkirtOptions(options);
  const block = draftSkirt(m, options);
  const front = block.roles.front!;
  const back = block.roles.back!;
  const bandFront = block.roles.waistbandFront!;
  const bandBack = block.roles.waistbandBack!;
  const bounds = pieceBounds(front);
  const margin = 8;
  const top = 20;
  const gap = 14;
  const width = margin * 2 + bounds.width * 2 + gap;
  const height = top + bounds.height + margin;
  const frontX = margin - bounds.minX;
  const backX = margin + bounds.width + gap - bounds.minX;
  const panelY = top - bounds.minY;
  // The Circle recipe authors each radial opening as a straight side edge.
  type CircleSide = Extract<Edge, { kind: "line" }>;
  const frontSide = front.edges.find((edge) => edge.name === "sideRight") as CircleSide;
  const backSide = back.edges.find((edge) => edge.name === "sideRight") as CircleSide;
  const sidePath = (edge: CircleSide, x: number): string =>
    `M ${round(edge.start.x + x)} ${round(edge.start.y + panelY)} L ${round(edge.end.x + x)} ${round(edge.end.y + panelY)}`;
  const heading = `<text data-part="circle-skirt-summary" x="${round(width / 2)}" y="7" fill="${T.label}" ` +
    `font-size="2.5" ${FONT} text-anchor="middle">DIGITAL CIRCLE SKIRT · ${fullnessPercent}% SOFTWARE FULLNESS · ` +
    `CURVE OUTPUTS ARE APPROXIMATED</text>`;
  const frontGroup = `<g data-part="circle-skirt-front-group" transform="translate(${round(frontX)} ${round(panelY)})">` +
    `<path data-part="circle-skirt-front" d="${pieceToPath(front)}" fill="${fabric}" stroke="${T.line}" ` +
    `stroke-width="1.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` +
    `<path data-part="circle-skirt-waistband-front" d="${pieceToPath(bandFront)}" fill="${T.marker}" fill-opacity="0.3" ` +
    `stroke="${T.line}" stroke-width="0.9" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` +
    `</g>` +
    `<path data-part="circle-skirt-side-opening" d="${sidePath(frontSide, frontX)}" fill="none" stroke="${T.marker}" ` +
    `stroke-width="0.8" stroke-dasharray="2 1.5" vector-effect="non-scaling-stroke"/>` +
    txt(T, margin + bounds.width / 2, top - 5, "FRONT");
  const backGroup = `<g data-part="circle-skirt-back-group" transform="translate(${round(backX)} ${round(panelY)})">` +
    `<path data-part="circle-skirt-back" d="${pieceToPath(back)}" fill="${fabric}" stroke="${T.line}" ` +
    `stroke-width="1.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` +
    `<path data-part="circle-skirt-waistband-back" d="${pieceToPath(bandBack)}" fill="${T.marker}" fill-opacity="0.3" ` +
    `stroke="${T.line}" stroke-width="0.9" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></g>` +
    `<path data-part="circle-skirt-side-opening" d="${sidePath(backSide, backX)}" fill="none" stroke="${T.marker}" ` +
    `stroke-width="0.8" stroke-dasharray="2 1.5" vector-effect="non-scaling-stroke"/>` +
    txt(T, margin + bounds.width + gap + bounds.width / 2, top - 5, "BACK");
  const openingNote = txt(T, width / 2, height - 2, "Dashed edge marks a digital side-opening path; no zipper hardware is specified.", "middle", 2.2);
  return `<svg viewBox="0 0 ${round(width)} ${round(height)}" width="100%" xmlns="http://www.w3.org/2000/svg" ` +
    `style="background:${T.background};border-radius:8px"><rect x="0" y="0" width="${round(width)}" ` +
    `height="${round(height)}" fill="${T.background}"/>${heading}${frontGroup}${backGroup}${openingNote}</svg>`;
}

function renderTieredPanel(T: CanvasPalette, waistHalf: number, hipHalf: number, lowerCutHalfWidths: readonly number[], len: number,
  hipDrop: number, fabric: string, cx: number, top: number, label: string): string {
  const lowerLength = (len - hipDrop) / lowerCutHalfWidths.length;
  const right: { width: number; y: number }[] = [{ width: waistHalf, y: 0 }, { width: hipHalf, y: hipDrop }];
  const joinLines: string[] = [];
  let previousWidth = hipHalf;
  let previousY = hipDrop;
  lowerCutHalfWidths.forEach((cutWidth, index) => {
    const nextY = hipDrop + lowerLength * (index + 1);
    right.push({ width: cutWidth, y: nextY });
    joinLines.push(line(-previousWidth, previousY, previousWidth, previousY, T.marker, 0.9));
    const gatherTicks = Array.from({ length: 9 }, (_, tick) => {
      const x = -previousWidth + (2 * previousWidth * tick) / 8;
      return line(x, previousY - 0.6, x, previousY + 0.6, T.marker, 0.75);
    }).join("");
    joinLines.push(`<g data-part="tier-gather-marks" data-join="${index + 1}">${gatherTicks}</g>`);
    previousWidth = cutWidth;
    previousY = nextY;
  });
  const pathParts = [`M ${round(-waistHalf)} 0`, `L ${round(waistHalf)} 0`];
  for (const point of right.slice(1)) pathParts.push(`L ${round(point.width)} ${round(point.y)}`);
  pathParts.push(`L ${round(-previousWidth)} ${round(previousY)}`);
  for (let index = lowerCutHalfWidths.length - 1; index >= 0; index -= 1) {
    const startWidth = index === 0 ? hipHalf : lowerCutHalfWidths[index - 1]!;
    const startY = hipDrop + lowerLength * index;
    pathParts.push(`L ${round(-startWidth)} ${round(startY)}`);
  }
  pathParts.push(`L ${round(-waistHalf)} 0`, "Z");
  const outline = `<path d="${pathParts.join(" ")}" data-part="tiered-skirt" data-face="${label.toLowerCase()}" ` +
    `fill="${fabric}" stroke="${T.line}" stroke-width="1.4" stroke-linejoin="round" ` +
    `vector-effect="non-scaling-stroke"/>`;
  const seamLines = joinLines.join("");
  const group = `<g transform="translate(${round(cx)} ${round(top)})">${outline}${seamLines}</g>`;
  const tag = `<text x="${round(cx)}" y="${round(top - 3)}" fill="${T.label}" font-size="2.6" ${FONT} text-anchor="middle">${label}</text>`;
  return group + tag;
}

/** The assembled skirt: front and back panels side by side, in fabric colour. */
export function renderSkirtGarment(m: Measurements, fabric: string, options: GarmentOptions = {}, palette: CanvasPalette = BLUEPRINT): string {
  const T = palette;
  if (isCircleSkirtProfile(options)) {
    const problem = circleSkirtProblem(m, options);
    if (problem) {
      return `<svg viewBox="0 0 100 24" width="100%" xmlns="http://www.w3.org/2000/svg" ` +
        `style="background:${T.background};border-radius:8px"><text data-part="circle-skirt-preview-paused" ` +
        `x="4" y="14" fill="${T.label}" font-size="3.2" ${FONT}>This circle skirt cannot be drawn yet.</text></svg>`;
    }
    return renderCircleSkirtGarment(T, m, fabric, options);
  }
  if (isWrapSkirtProfile(options)) {
    const problem = wrapSkirtProblem(m, options);
    if (problem) {
      return `<svg viewBox="0 0 100 24" width="100%" xmlns="http://www.w3.org/2000/svg" ` +
        `style="background:${T.background};border-radius:8px"><text data-part="wrap-skirt-preview-paused" ` +
        `x="4" y="14" fill="${T.label}" font-size="3.2" ${FONT}>This wrap skirt cannot be drawn yet.</text></svg>`;
    }
    return renderWrapSkirtGarment(T, m, fabric, options);
  }
  const tiered = isTieredSkirtProfile(options);
  if (tiered) {
    const problem = tieredSkirtProblem(m, options);
    if (problem) {
      return `<svg viewBox="0 0 100 24" width="100%" xmlns="http://www.w3.org/2000/svg" ` +
        `style="background:${T.background};border-radius:8px"><text data-part="tiered-skirt-preview-paused" ` +
        `x="4" y="14" fill="${T.label}" font-size="3.2" ${FONT}>These tiers cannot be drawn yet.</text></svg>`;
    }
  }
  if (isBoxPleatedSkirtProfile(options) && boxPleatGuideProblem(m, options)) {
    return `<svg viewBox="0 0 100 24" width="100%" xmlns="http://www.w3.org/2000/svg" ` +
      `style="background:${T.background};border-radius:8px"><text data-part="box-pleat-preview-paused" ` +
      `x="4" y="14" fill="${T.label}" font-size="3.2" ${FONT}>These pleat guides cannot be drawn yet.</text></svg>`;
  }
  const { hipHalf } = skirtWidths(m);
  const gathered = isGatheredSkirtProfile(options);
  const boxPleated = isBoxPleatedSkirtProfile(options);
  const tieredOptions = tiered ? tieredSkirtOptions(options) : undefined;
  const tierWidths = tieredOptions ? Array.from({ length: tieredOptions.tierCount - 1 }, (_, index) =>
    hipHalf * tieredOptions.gatherRatio ** (index + 1)) : [];
  const waistHalf = gathered ? m.waist / 4 : skirtWidths(m).waistHalf;
  const hemHalf = skirtHemWidthQuarterCm(m, options);
  const len = m.length;
  const hipDrop = m.hipDepth;

  const halfW = Math.max(hipHalf, hemHalf, ...tierWidths); // the widest half of one panel
  const margin = 6;
  const top = tiered ? 14 : 10;
  const gap = 12;
  const frontCx = margin + halfW;
  const backCx = frontCx + 2 * halfW + gap;
  const width = backCx + halfW + margin;
  const casingDepthCm = gathered ? gatheredSkirtOptions(options).casingDepthCm : 0;
  const height = top + len + margin;
  const boxPleatHeading = boxPleated
    ? `<text data-part="box-pleat-summary" x="${round(width / 2)}" y="4" fill="${T.label}" ` +
      `font-size="2.5" ${FONT} text-anchor="middle">DIGITAL BOX-PLEAT GUIDE · ` +
      `${options[SKIRT_BOX_PLEAT_COUNT_OPTION_ID] ?? SKIRT_BOX_PLEAT_COUNT_OPTION.defaultValue} groups · ` +
      `${options[SKIRT_BOX_PLEAT_SPACING_OPTION_ID] ?? SKIRT_BOX_PLEAT_SPACING_OPTION.defaultValue} cm spacing</text>`
    : "";
  const tieredHeading = tieredOptions
    ? `<text data-part="tiered-skirt-summary" x="${round(width / 2)}" y="5" fill="${T.label}" ` +
      `font-size="2.5" ${FONT} text-anchor="middle">DIGITAL TIERED SKIRT · ${tieredOptions.tierCount} tiers · ` +
      `gather ratio ${tieredOptions.gatherRatio.toFixed(2)}</text>`
    : "";
  const panelContent = tieredOptions
    ? renderTieredPanel(T, waistHalf, hipHalf, tierWidths, len, hipDrop, fabric, frontCx, top, "FRONT")
      + renderTieredPanel(T, waistHalf, hipHalf, tierWidths, len, hipDrop, fabric, backCx, top, "BACK")
    : gathered
    ? renderGatheredPanel(T, waistHalf, hipHalf, hemHalf, len, hipDrop, casingDepthCm, fabric, frontCx, top, "FRONT")
      + renderGatheredPanel(T, waistHalf, hipHalf, hemHalf, len, hipDrop, casingDepthCm, fabric, backCx, top, "BACK")
    : renderPanel(T, waistHalf, hipHalf, hemHalf, len, hipDrop, fabric, frontCx, top, "FRONT")
      + renderPanel(T, waistHalf, hipHalf, hemHalf, len, hipDrop, fabric, backCx, top, "BACK");
  const pleatGuides = boxPleated
    ? `<g data-part="box-pleat-guides-front" transform="translate(${round(frontCx)} ${round(top)})">${renderBoxPleatGuides(T, m, options)}</g>`
      + `<g data-part="box-pleat-guides-back" transform="translate(${round(backCx)} ${round(top)})">${renderBoxPleatGuides(T, m, options)}</g>`
    : "";

  return `<svg viewBox="0 0 ${round(width)} ${round(height)}" width="100%" ` +
    `xmlns="http://www.w3.org/2000/svg" style="background:${T.background};border-radius:8px">` +
    `<rect x="0" y="0" width="${round(width)}" height="${round(height)}" fill="${T.background}"/>` +
    boxPleatHeading + tieredHeading + panelContent + pleatGuides +
    `</svg>`;
}

// ── the annotated body view ───────────────────────────────────────────────────

// A silhouette is walked as a CHAIN of cubic segments, not emitted as a fixed
// string. That matters: the left leg is the same chain walked BACKWARDS, so the
// outline runs waist → right hip → right leg → crotch → left leg → LEFT HIP →
// waist. Emitting the left leg forwards (the obvious way) skips the left hip
// entirely and closes the path straight back to the waist — a malformed figure
// that every "is it the right width / the right height" test still passes.
// The shared lower-body figure geometry lives in render/croquis.ts. This module
// retains the skirt-specific cloth overlay and annotated presentation around it.

/** The skirt cloth follows the waist and hip; an explicit K01 option blends its
 *  selected quarter-panel sweep from the hip to the hem. */
function clothPath(f: LowerCroquisAnchors, out: number, hemAdjustmentQuarterCm: number): string {
  const cw = f.waistHalf + out;
  const ch = f.hipHalf + out * 1.5;
  const hemHalf = f.hipHalf + hemAdjustmentQuarterCm + out * 1.5;
  return [
    `M ${pt([-cw, 0])}`,
    `L ${pt([cw, 0])}`,
    lowerCroquisFlareCommand(cw, ch, f.hipY, 1),
    `L ${pt([hemHalf, f.length])}`,
    `L ${pt([-hemHalf, f.length])}`,
    `L ${pt([-ch, f.hipY])}`,
    lowerCroquisFlareCommand(cw, ch, f.hipY, -1, true),
    "Z",
  ].join(" ");
}

/** The skirt body view: an annotated lower-body figure, measurement-honest. */
export function renderSkirtBody(m: Measurements, options: GarmentOptions = {}, palette: CanvasPalette = BLUEPRINT): string {
  const T = palette;
  const croquis = lowerCroquisFigure(m);
  const f = croquis.anchors;
  const hemAdjustmentQuarterCm = skirtHemAdjustmentQuarterCm(options);
  const CLOTH_OUT = 1.0;                          // how far the cloth stands off the body
  const hemClothHalf = f.hipHalf + hemAdjustmentQuarterCm + CLOTH_OUT * 1.5;
  const clothHalf = Math.max(f.hipHalf + CLOTH_OUT * 1.5, hemClothHalf);
  // The dimension gutters must clear the widest thing DRAWN. Normally that is the
  // cloth at the hip, but a waist wider than the hip is a reachable (and warned)
  // state, and then the cloth at the WAIST is widest — the figure would otherwise
  // run straight through its own dimension lines.
  const widest = Math.max(clothHalf, f.waistHalf + CLOTH_OUT);

  const bodyPath = `<path data-part="silhouette" d="${croquis.silhouettePath}" fill="${T.fill}" ` +
    `stroke="${T.line}" stroke-width="1.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  const cloth = `<path data-part="cloth" d="${clothPath(f, CLOTH_OUT, hemAdjustmentQuarterCm)}" fill="${T.cloth}" ` +
    `stroke="${T.line}" stroke-width="1.2" stroke-linejoin="round" stroke-opacity="0.75" ` +
    `vector-effect="non-scaling-stroke"/>`;

  // Dimension lines for the raw inputs (ease has none — it isn't a body measurement).
  const rightDimX = widest + 6;
  const leftDimX = -(widest + 6);
  const dim = (field: string, s: string): string => `<g data-dim="${field}">${s}</g>`;
  const dims =
    dim("waist", dimH(T, -f.waistHalf, f.waistHalf, -6, `Waist ${m.waist} (circ)`)) +
    // The hip dim sits just ABOVE the hip line, offset so it never doubles the
    // hipDepth edge. It cannot collide with the waist dim (fixed at y = -6, and
    // hipDepth is never below 10), and below the line it would land on the crotch
    // whenever hipDepth is shallow.
    dim("hip", dimH(T, -f.hipHalf, f.hipHalf, f.hipY - 2.5, `Hip ${m.hip} (circ)`)) +
    dim("hipDepth", dimV(T, leftDimX, 0, f.hipY, `Hip depth ${m.hipDepth}`, -1)) +
    dim("length", dimV(T, rightDimX, 0, f.length, `Length ${m.length}`, 1));

  // measurement → the outline segments it shapes (no overlap, so a hover is
  // unambiguous):  waist → the waist edge,  hip → the two flare seams,
  // hipDepth → the hip line,  length → the hem.
  const edge = (field: string, s: string): string => `<g data-edge="${field}">${s}</g>`;
  const flareOverlay = (sx: 1 | -1): string => {
    return curveSeg(T, `M ${pt([sx * f.waistHalf, 0])} ${lowerCroquisFlareCommand(
      f.waistHalf, f.hipHalf, f.hipY, sx)}`, 1.4);
  };
  const edges =
    edge("waist", seg(T, -f.waistHalf, 0, f.waistHalf, 0, 1.4)) +
    edge("hip", flareOverlay(1) + flareOverlay(-1)) +
    edge("hipDepth", seg(T, -f.hipHalf, f.hipY, f.hipHalf, f.hipY, 1.4)) +
    edge("length", seg(T, -hemClothHalf, f.length, hemClothHalf, f.length, 1.4));

  const minX = leftDimX - 26;
  const maxX = rightDimX + 26;
  const minY = -13;
  const maxY = f.ankleY + 8;
  const width = maxX - minX;
  const height = maxY - minY;

  return `<svg viewBox="${round(minX)} ${round(minY)} ${round(width)} ${round(height)}" ` +
    `width="100%" xmlns="http://www.w3.org/2000/svg" ` +
    `style="background:${T.background};border-radius:8px">` +
    `<rect x="${round(minX)}" y="${round(minY)}" width="${round(width)}" height="${round(height)}" ` +
    `fill="${T.background}"/>` +
    // The body + cloth are tagged "figure" — never a measurement name — so they
    // always fall to the dimmed state when a row is active, letting the tagged
    // edge read as the highlight.
    `<g data-edge="figure">${bodyPath}${cloth}</g>` +
    edges + dims +
    `</svg>`;
}
