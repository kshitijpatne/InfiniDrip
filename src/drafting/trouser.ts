// The reusable lower-body block for Epic 3.
//
// Coordinates are centimetres, x increases toward the
// side seam, and y increases down from the body-panel waist reference.
//
// The curve is deliberately transparent digital drafting geometry: front and
// back crotch curves are separate cubic Béziers, while the inner leg and side
// profile are shared so the sewn inseams and side seams match exactly. It is a
// coherent approximation, not a universal fit formula.

import { cubicPoint, point, type Point } from "../geometry";
import { Block, block, rolePiece } from "./block";
import { Edge, Piece, edgeEnd, pieceEdge } from "./piece";
import { lineMark, pointMark, PatternMark } from "./pattern-mark";
import { edgeRef, iface, markRef, Stitch } from "./stitch";
import { Component, assembleComponents } from "./component";
import type { ComponentResult } from "./component";
import { componentNode, composeBlock, garmentGrammar } from "./grammar";
import {
  DEFAULT_TROUSER_OPTIONS,
  resolveTrouserOptions,
  TROUSER_TAPERED_PROFILE_ROUTE_KEY,
  TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY,
  TROUSER_BOOTCUT_PROFILE_ROUTE_KEY,
  TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY,
  TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY,
  TROUSER_CARGO_PROFILE_ROUTE_KEY,
  TROUSER_CASING_TURN_UNDER_CM,
  TROUSER_OPTION_DEFINITIONS,
  TrouserOptions,
} from "./trouser-contract";
import { Measurements } from "./measurements";
import { lowerBodyUpperMetrics } from "./lower-body-upper";
import type { LowerBodyUpperMetrics } from "./lower-body-upper";
import type { AllowanceSpec } from "./allowance";
import type { PieceNotches } from "./tshirt-notches";
import type { Note } from "../guidance/note";
import { rangeCorrection } from "../guidance/wording";
import { lowerBodyText } from "./lower-body-wording";

export interface TrouserDraftMetrics extends LowerBodyUpperMetrics {
  readonly finishedKnee: number;
  readonly hemY: number;
  readonly kneeY: number;
}

/** One source-of-truth conversion from the contract to drafted stations. */
export function trouserMetrics(
  m: Measurements, rawOptions: Partial<TrouserOptions> = {}
): TrouserDraftMetrics {
  const options = resolveTrouserOptions(rawOptions);
  const upper = lowerBodyUpperMetrics(m, options, m.thigh + options.thighEase);
  // The common inner crotch station keeps the front/back inseams sewable while
  // the center-front/center-back endpoints still expose separate rise values.
  const hemY = upper.backCrotchY + m.inseam;
  return {
    finishedWaist: upper.finishedWaist,
    finishedSeat: upper.finishedSeat,
    finishedThigh: upper.finishedThigh,
    finishedKnee: m.knee + options.kneeEase,
    frontRise: upper.frontRise,
    backRise: upper.backRise,
    frontCrotchY: upper.frontCrotchY,
    backCrotchY: upper.backCrotchY,
    hemY,
    kneeY: upper.backCrotchY + m.inseam * 0.52,
    thighY: upper.thighY,
  };
}

const profilePoints = (
  m: Measurements, metrics: TrouserDraftMetrics, options: TrouserOptions
) => {
  const waistQ = metrics.finishedWaist / 4;
  const seatQ = metrics.finishedSeat / 4;
  const thighQ = metrics.finishedThigh / 4;
  const kneeQ = metrics.finishedKnee / 4;
  const openingQ = options.legOpening / 4;
  const crotchX = seatQ * 0.32;
  const innerThighX = crotchX - 1.5;
  const innerKneeX = crotchX - 1.8;
  const centerHemOnKnee = options[TROUSER_TAPERED_PROFILE_ROUTE_KEY] === 1
    || options[TROUSER_BOOTCUT_PROFILE_ROUTE_KEY] === 1;
  const kneeMidpointX = innerKneeX + kneeQ / 2;
  const innerHemX = centerHemOnKnee ? kneeMidpointX - openingQ / 2 : crotchX - 2;
  const sideHemX = centerHemOnKnee ? kneeMidpointX + openingQ / 2 : innerHemX + openingQ;
  return {
    waistQ,
    seatQ,
    sideWaist: point(waistQ, 0),
    sideHip: point(seatQ, m.hipDepth),
    sideThigh: point(innerThighX + thighQ, metrics.thighY),
    sideKnee: point(innerKneeX + kneeQ, metrics.kneeY),
    sideHem: point(sideHemX, metrics.hemY),
    crotch: point(crotchX, metrics.backCrotchY),
    innerThigh: point(innerThighX, metrics.thighY),
    innerKnee: point(innerKneeX, metrics.kneeY),
    innerHem: point(innerHemX, metrics.hemY),
  };
};

function legMarks(
  waistQ: number, sideHemX: number, metrics: TrouserDraftMetrics, name: string
): PatternMark[] {
  const creaseX = (waistQ + sideHemX) / 2;
  return [
    lineMark("placementLine", "creaseLine", point(creaseX, 0), point(creaseX, metrics.hemY), "front crease"),
    pointMark("placementPoint", "hipLine", point(creaseX, metrics.thighY - 2.5), "hip balance"),
    pointMark("placementPoint", "kneeLine", point(creaseX, metrics.kneeY), "knee"),
    pointMark("placementPoint", "grainTop", point(creaseX, 4), `${name} grain`),
  ];
}

function frontPleatMarks(waistQ: number, options: TrouserOptions): PatternMark[] {
  // draftTrouserLegs resolves the identity defaults before the piece is built.
  const offset = options.frontPleatOffsetCm!;
  const intake = options.frontPleatIntakeCm!;
  const depth = options.frontPleatStitchDepthCm!;
  return [
    lineMark("placementLine", "frontWaistAfterPleat", point(0, 0), point(waistQ, 0), "post-fold waist seam"),
    lineMark("foldLine", "frontPleatFold", point(offset, 0), point(offset, depth), "fold toward pocket"),
    lineMark("placementLine", "frontPleatRoll", point(offset + intake / 2, 0), point(offset + intake / 2, depth), "pleat roll"),
    lineMark("placementLine", "frontPleatPlacement", point(offset + intake, 0), point(offset + intake, depth), "place on fold"),
  ];
}

function elasticCasingMarks(waistQ: number, options: TrouserOptions): PatternMark[] {
  const ratio = options.waistGatherRatio!;
  const depth = options.casingDepthCm!;
  const openingQ = waistQ * ratio;
  const topY = -(depth + TROUSER_CASING_TURN_UNDER_CM);
  const foldY = -depth;
  const foldX = openingQ + (waistQ - openingQ) * ((foldY - topY) / -topY);
  return [
    lineMark("foldLine", "casingFold", point(0, foldY), point(foldX, foldY), "digital casing fold"),
    lineMark("placementLine", "casingStitchGuide", point(0, 0), point(waistQ, 0),
      "digital gather-to waist reference and casing stitch guide"),
  ];
}

function legPiece(
  m: Measurements, metrics: TrouserDraftMetrics, options: TrouserOptions,
  position: "front" | "back", name: string
): Piece {
  const p = profilePoints(m, metrics, options);
  const centerY = position === "front" ? metrics.frontCrotchY : metrics.backCrotchY;
  const centerName = position === "front" ? "centerFront" : "centerBack";
  const crotch: Edge = position === "front"
    ? {
        kind: "curve", name: "crotch", curve: {
          start: p.crotch,
          control1: point(p.crotch.x - 2.2, p.crotch.y - 0.6),
          control2: point(p.crotch.x - 2.6, centerY + 0.8),
          end: point(0, centerY),
        },
      }
    : {
        kind: "curve", name: "crotch", curve: {
          start: p.crotch,
          control1: point(p.crotch.x + 2.8, p.crotch.y + 1.2),
          control2: point(p.crotch.x + 3.7, centerY - 1.6),
          end: point(0, centerY),
        },
      };
  const sideThigh = p.sideThigh;
  const sideKnee = p.sideKnee;
  const sideHem = p.sideHem;
  const barrelLeg = options[TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY] === 1;
  const barrelBow = options.barrelBowCm ?? 2;
  const upperSideSlope = sideKnee.y === sideThigh.y ? 0
    : (sideKnee.x - sideThigh.x) / (sideKnee.y - sideThigh.y);
  const lowerSideSlope = sideHem.y === sideKnee.y ? 0
    : (sideHem.x - sideKnee.x) / (sideHem.y - sideKnee.y);
  const kneeSideSlope = (upperSideSlope + lowerSideSlope) / 2;
  const upperSideHeight = sideKnee.y - sideThigh.y;
  const lowerSideHeight = sideHem.y - sideKnee.y;
  const sideThighToKnee: Edge = barrelLeg
    ? {
        kind: "curve",
        name: "sideThighToKnee",
        curve: {
          start: sideThigh,
          control1: point(
            sideThigh.x + (sideKnee.x - sideThigh.x) / 3 + barrelBow,
            sideThigh.y + upperSideHeight / 3,
          ),
          control2: point(
            sideKnee.x - kneeSideSlope * upperSideHeight / 3,
            sideKnee.y - upperSideHeight / 3,
          ),
          end: sideKnee,
        },
      }
    : { kind: "line", name: "sideThighToKnee", start: sideThigh, end: sideKnee };
  const sideKneeToHem: Edge = barrelLeg
    ? {
        kind: "curve",
        name: "sideKneeToHem",
        curve: {
          start: sideKnee,
          control1: point(
            sideKnee.x + kneeSideSlope * lowerSideHeight / 3,
            sideKnee.y + lowerSideHeight / 3,
          ),
          control2: point(
            sideHem.x - (sideHem.x - sideKnee.x) / 3 + barrelBow,
            sideHem.y - lowerSideHeight / 3,
          ),
          end: sideHem,
        },
      }
    : { kind: "line", name: "sideKneeToHem", start: sideKnee, end: sideHem };
  const pleatedFront = position === "front" && options[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY] === 1;
  const pleatOffset = options.frontPleatOffsetCm ?? 6;
  const pleatIntake = options.frontPleatIntakeCm ?? 4;
  const elasticPullon = options[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY] === 1;
  const casingDepth = options.casingDepthCm!;
  const openingQ = metrics.finishedWaist / 4 * options.waistGatherRatio!;
  const casingTopY = -(casingDepth + TROUSER_CASING_TURN_UNDER_CM);
  const waistEdges: Edge[] = elasticPullon
    ? [
      { kind: "line", name: "waist", start: point(0, casingTopY), end: point(openingQ, casingTopY) },
      { kind: "line", name: "casingSide", start: point(openingQ, casingTopY), end: p.sideWaist },
    ]
    : pleatedFront
    ? [
      { kind: "line", name: "waist", start: point(0, 0), end: point(pleatOffset, 0) },
      { kind: "line", name: "pleatCutFoldSide", start: point(pleatOffset, 0), end: point(pleatOffset, -pleatIntake / 2) },
      { kind: "line", name: "pleatCutTop", start: point(pleatOffset, -pleatIntake / 2), end: point(pleatOffset + pleatIntake, -pleatIntake / 2) },
      { kind: "line", name: "pleatCutPlacementSide", start: point(pleatOffset + pleatIntake, -pleatIntake / 2), end: point(pleatOffset + pleatIntake, 0) },
      { kind: "line", name: "waistAfterPleat", start: point(pleatOffset + pleatIntake, 0), end: p.sideWaist },
    ]
    : [{ kind: "line", name: "waist", start: point(0, 0), end: p.sideWaist }];
  const edges: Edge[] = [
    ...waistEdges,
    { kind: "line", name: "sideUpper", start: p.sideWaist, end: p.sideHip },
    { kind: "line", name: "sideHipToThigh", start: p.sideHip, end: sideThigh },
    sideThighToKnee,
    sideKneeToHem,
    { kind: "line", name: "hem", start: sideHem, end: p.innerHem },
    { kind: "line", name: "inseamLower", start: p.innerHem, end: p.innerKnee },
    { kind: "line", name: "inseamUpper", start: p.innerKnee, end: p.innerThigh },
    { kind: "line", name: "innerThighToCrotch", start: p.innerThigh, end: p.crotch },
    crotch,
    { kind: "line", name: centerName, start: point(0, centerY),
      end: point(0, elasticPullon ? casingTopY : 0) },
  ];
  return {
    name,
    onFold: false,
    edges,
    marks: [
      ...legMarks(metrics.finishedWaist / 4, sideHem.x, metrics, name),
      ...(elasticPullon ? elasticCasingMarks(metrics.finishedWaist / 4, options) : []),
      ...(pleatedFront ? frontPleatMarks(metrics.finishedWaist / 4, options) : []),
    ],
  };
}

function mirrorPoint(p: { readonly x: number; readonly y: number }) {
  return point(-p.x, p.y);
}

function mirrorPatternMark(mark: PatternMark): PatternMark {
  return "at" in mark
    ? { ...mark, at: mirrorPoint(mark.at) }
    : { ...mark, start: mirrorPoint(mark.start), end: mirrorPoint(mark.end) };
}

function mirrorPiece(piece: Piece, name: string): Piece {
  return {
    ...piece,
    name,
    edges: piece.edges.map((edge): Edge => edge.kind === "line"
      ? { ...edge, start: mirrorPoint(edge.start), end: mirrorPoint(edge.end) }
      : { ...edge, curve: {
          ...edge.curve,
          start: mirrorPoint(edge.curve.start),
          control1: mirrorPoint(edge.curve.control1),
          control2: mirrorPoint(edge.curve.control2),
          end: mirrorPoint(edge.curve.end),
        } }),
    marks: piece.marks?.map(mirrorPatternMark),
  };
}

const sideInterface = (role: string, options: Partial<TrouserOptions> = {}) => iface(
  ...(options[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY] === 1 ? [edgeRef(role, "casingSide")] : []),
  edgeRef(role, "sideUpper"),
  edgeRef(role, "sideHipToThigh"),
  edgeRef(role, "sideThighToKnee"),
  edgeRef(role, "sideKneeToHem"),
);

const inseamInterface = (role: string) => iface(
  edgeRef(role, "inseamLower"),
  edgeRef(role, "inseamUpper"),
  edgeRef(role, "innerThighToCrotch"),
);

/** The four-panel leg block used by later waistband/fly/pocket assembly. */
export function draftTrouserLegs(
  m: Measurements, rawOptions: Partial<TrouserOptions> = {}
): Block {
  const options = resolveTrouserOptions(rawOptions);
  const metrics = trouserMetrics(m, options);
  const front = legPiece(m, metrics, options, "front", "trouser front left");
  const back = legPiece(m, metrics, options, "back", "trouser back left");
  const frontRight = mirrorPiece(front, "trouser front right");
  const backRight = mirrorPiece(back, "trouser back right");
  const roles = { frontLeft: front, frontRight, backLeft: back, backRight };
  const stitches: readonly Stitch[] = [
    { label: "Left side seam (front ↔ back)", a: sideInterface("frontLeft", options), b: sideInterface("backLeft", options) },
    { label: "Right side seam (front ↔ back)", a: sideInterface("frontRight", options), b: sideInterface("backRight", options) },
    { label: "Left inseam (front ↔ back)", a: inseamInterface("frontLeft"), b: inseamInterface("backLeft") },
    { label: "Right inseam (front ↔ back)", a: inseamInterface("frontRight"), b: inseamInterface("backRight") },
    ...(options[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY] === 1 ? [{
      label: "Center-front seam (left ↔ right)",
      a: iface(edgeRef("frontLeft", "centerFront")),
      b: iface(edgeRef("frontRight", "centerFront", true)),
    }] : []),
    { label: "Center-back seam (left ↔ right)", a: iface(edgeRef("backLeft", "centerBack")), b: iface(edgeRef("backRight", "centerBack")) },
  ];
  return block(roles, stitches);
}

/** Public defaults make the contract easy to inspect in tests and later
 * components without making callers reconstruct the option table. */
export const TROUSER_LEG_DEFAULT_OPTIONS = DEFAULT_TROUSER_OPTIONS;

/** Package the already-verified leg block for later component assembly. */
export const trouserLegsComponent: Component<TrouserOptions> = (m, options) => {
  const legs = draftTrouserLegs(m, options);
  return { pieces: legs.roles, stitches: legs.stitches, interfaces: {} };
};

/** Separate full-length waistband. Its lower edge equals the combined waist
 * edges of the four leg panels, so the later stitch is a real 1:1 seam. */
export interface TrouserWaistbandParams extends TrouserOptions {
  /** The measured waist interface of the preceding leg component. */
  readonly targetWaist?: number;
}

export const trouserWaistband: Component<TrouserWaistbandParams> = (m, rawOptions) => {
  const options = resolveTrouserOptions(rawOptions);
  const pleatedFront = options[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY] === 1;
  const finishedWaist = rawOptions.targetWaist ?? (m.waist + m.ease);
  const depth = options.waistbandDepth;
  const end = point(finishedWaist, 0);
  const endBottom = point(finishedWaist, depth);
  const bottom = point(0, depth);
  return {
    pieces: {
      waistband: {
        name: "trouser waistband",
        onFold: false,
        ...(pleatedFront ? { labelAnchor: point(finishedWaist / 4, depth / 2) } : {}),
        edges: [
          { kind: "line", name: "top", start: point(0, 0), end },
          { kind: "line", name: "endRight", start: end, end: endBottom },
          { kind: "line", name: "bottom", start: endBottom, end: bottom },
          { kind: "line", name: "endLeft", start: bottom, end: point(0, 0) },
        ],
        marks: [
          pointMark("placementPoint", "centerBack", point(0, depth / 2), "center back"),
          pointMark("placementPoint", "centerFront", point(finishedWaist / 2, depth / 2),
            pleatedFront ? undefined : "center front"),
          pointMark("button", "waistbandButton", point(finishedWaist / 2, depth / 2),
            pleatedFront ? "center front button" : "waistband button"),
        ],
      },
    },
    stitches: [],
    interfaces: { bottom: iface(edgeRef("waistband", "bottom")) },
  };
};

const FLY_SHIELD_WIDTH = 3.5;

/** Add a real front-fly mark to both front legs and return the marked block. */
function addFlyMarks(b: Block, flyLength: number): Block {
  const roles = Object.fromEntries(Object.entries(b.roles).map(([role, piece]) => {
    if (!role.startsWith("front")) return [role, piece];
      return [role, {
        ...piece,
        marks: [
        ...piece.marks!,
        lineMark("placementLine", "flyEdge", point(0, 0), point(0, flyLength), "front fly edge"),
      ],
    }];
  }));
  return block(roles, b.stitches);
}

/** A simple two-sided fly shield. Zip/hardware variants are intentionally not
 * modeled in V1; the attachment edges and buttonhole mark are explicit. */
export const trouserFly: Component<TrouserOptions> = (_m, rawOptions) => {
  const options = resolveTrouserOptions(rawOptions);
  const length = options.flyLength;
  const w = FLY_SHIELD_WIDTH;
  const underlap: Piece = {
    name: "trouser fly underlap",
    onFold: false,
    edges: [
      { kind: "line", name: "top", start: point(-w, 0), end: point(0, 0) },
      { kind: "line", name: "frontEdge", start: point(0, 0), end: point(0, length) },
      { kind: "line", name: "bottom", start: point(0, length), end: point(-w, length) },
      { kind: "line", name: "shieldEdge", start: point(-w, length), end: point(-w, 0) },
    ],
  };
  const piece: Piece = {
    name: "trouser fly shield",
    onFold: false,
    edges: [
      { kind: "line", name: "top", start: point(0, 0), end: point(w, 0) },
      { kind: "line", name: "right", start: point(w, 0), end: point(w, length) },
      { kind: "line", name: "bottom", start: point(w, length), end: point(0, length) },
      { kind: "line", name: "left", start: point(0, length), end: point(0, 0) },
    ],
    marks: [
      lineMark("foldLine", "flyFold", point(w / 2, 0), point(w / 2, length), "fly fold"),
      pointMark("buttonhole", "waistbandButtonhole", point(w / 2, 2), "waistband buttonhole"),
    ],
  };
  return {
    pieces: { flyShield: piece, flyUnderlap: underlap },
    stitches: [{
      label: "Fly underlap ↔ shield",
      a: iface(edgeRef("flyUnderlap", "shieldEdge")),
      b: iface(edgeRef("flyShield", "right")),
    }],
    interfaces: {
      left: iface(edgeRef("flyShield", "left")),
      right: iface(edgeRef("flyShield", "right")),
      underlapFront: iface(edgeRef("flyUnderlap", "frontEdge")),
    },
  };
};

/** The V1 pocket-opening construction line on the left front panel. The
 * opening starts inboard of the side waist and travels down/inward at the
 * user's chosen angle; no renderer invents a second pocket geometry. */
export interface TrouserPocketOpening {
  readonly start: ReturnType<typeof point>;
  readonly end: ReturnType<typeof point>;
}

const POCKET_SIDE_WAIST_CLEARANCE = 3.5;

export function trouserPocketOpening(
  m: Measurements, rawOptions: Partial<TrouserOptions> = {}
): TrouserPocketOpening {
  const options = resolveTrouserOptions(rawOptions);
  const waistQ = (m.waist + m.ease) / 4;
  const angle = options.pocketAngle * Math.PI / 180;
  const start = point(waistQ - POCKET_SIDE_WAIST_CLEARANCE, options.pocketDrop);
  return {
    start,
    end: point(
      start.x - Math.cos(angle) * options.pocketOpening,
      start.y + Math.sin(angle) * options.pocketOpening,
    ),
  };
}

function pocketOpeningMark(opening: TrouserPocketOpening): PatternMark {
  return lineMark("placementLine", "pocketOpening", opening.start, opening.end, "pocket opening");
}

function pocketOpeningStartMark(opening: TrouserPocketOpening): PatternMark {
  return pointMark("placementPoint", "pocketOpeningStart", opening.start, "pocket start");
}

/** Add the same live opening mark to the two mirrored front panels. */
function addPocketMarks(b: Block, opening: TrouserPocketOpening): Block {
  const roles = Object.fromEntries(Object.entries(b.roles).map(([role, piece]) => {
    if (role === "frontLeft") {
      return [role, {
        ...piece,
        marks: [...piece.marks!, pocketOpeningMark(opening), pocketOpeningStartMark(opening)],
      }];
    }
    if (role === "frontRight") {
      return [role, {
        ...piece,
        marks: [...piece.marks!, pocketOpeningMark({
          start: mirrorPoint(opening.start), end: mirrorPoint(opening.end),
        }), pocketOpeningStartMark({
          start: mirrorPoint(opening.start), end: mirrorPoint(opening.end),
        })],
      }];
    }
    return [role, piece];
  }));
  return block(roles, b.stitches);
}

/** One minimal quadrilateral pocket bag. Its opening edge is the exact same
 * line as the front-panel mark, so the pocket join is a real stitch rather
 * than a decorative overlay. */
function pocketBagPiece(
  opening: TrouserPocketOpening, depth: number, name: string
): Piece {
  const bottomY = opening.end.y + depth;
  const bottomEnd = point(opening.end.x, bottomY);
  const bottomStart = point(opening.start.x, bottomY);
  return {
    name,
    onFold: false,
    edges: [
      { kind: "line", name: "opening", start: opening.start, end: opening.end },
      { kind: "line", name: "bagLower", start: opening.end, end: bottomEnd },
      { kind: "line", name: "bagOuter", start: bottomEnd, end: bottomStart },
      { kind: "line", name: "bagClose", start: bottomStart, end: opening.start },
    ],
    marks: [
      lineMark("placementLine", "bagOpeningMatch", opening.start, opening.end, "MATCH FRONT OPENING", "instruction"),
      pointMark("placementPoint", "bagBottom", point((bottomStart.x + bottomEnd.x) / 2, bottomY), "bag bottom"),
    ],
  };
}

/** Paired minimal bags, mirrored from the same opening/depth contract. */
export const trouserPocket: Component<TrouserOptions> = (m, rawOptions) => {
  const options = resolveTrouserOptions(rawOptions);
  const opening = trouserPocketOpening(m, options);
  const left = pocketBagPiece(opening, options.pocketBagDepth, "trouser pocket bag left");
  const right = mirrorPiece(left, "trouser pocket bag right");
  return {
    pieces: { pocketBagLeft: left, pocketBagRight: right },
    stitches: [],
    interfaces: {
      leftOpening: iface(edgeRef("pocketBagLeft", "opening")),
      rightOpening: iface(edgeRef("pocketBagRight", "opening")),
    },
  };
};

const trouserWaistInterface = (options: Partial<TrouserOptions> = {}) => {
  const pleatedFront = options[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY] === 1;
  return iface(
    edgeRef("backLeft", "waist"),
    pleatedFront ? markRef("frontLeft", "frontWaistAfterPleat", "left", true) : edgeRef("frontLeft", "waist", true),
    pleatedFront ? markRef("frontRight", "frontWaistAfterPleat", "right") : edgeRef("frontRight", "waist"),
    edgeRef("backRight", "waist", true),
  );
};

const trouserWaistStitch = (options: Partial<TrouserOptions> = {}): Stitch => ({
  label: "Waistband (four legs ↔ separate waistband)",
  // Trace one continuous waist seam from center back, around the left side,
  // across center front, and back around the right side. The authored front
  // left and back right edges run opposite to that perimeter direction.
  a: trouserWaistInterface(options),
  b: iface(edgeRef("waistband", "bottom")),
});

const trouserGrammarLegs = (m: Measurements, options: TrouserOptions): ComponentResult => {
  const opening = trouserPocketOpening(m, options);
  const withFly = addFlyMarks(draftTrouserLegs(m, options), options.flyLength);
  const legs = addPocketMarks(withFly, opening);
  const pleatedFront = options[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY] === 1;
  return {
    pieces: legs.roles,
    stitches: legs.stitches,
    interfaces: {
      waist: iface(
        pleatedFront ? markRef("frontLeft", "frontWaistAfterPleat", "left") : edgeRef("frontLeft", "waist"),
        pleatedFront ? markRef("frontRight", "frontWaistAfterPleat", "right") : edgeRef("frontRight", "waist"),
        edgeRef("backLeft", "waist"),
        edgeRef("backRight", "waist"),
      ),
      flyLeft: iface(markRef("frontLeft", "flyEdge", "left")),
      flyRight: iface(markRef("frontRight", "flyEdge", "right")),
      pocketLeft: iface(markRef("frontLeft", "pocketOpening", "left")),
      pocketRight: iface(markRef("frontRight", "pocketOpening", "right")),
    },
  };
};

/** Full trouser composition: the waistband is sized from the actual four-leg
 * waist interface, and all closure/pocket joins use exposed component
 * interfaces rather than retyping their role/mark references here. */
export const TROUSER_GRAMMAR = garmentGrammar(
  "trouser",
  [
    componentNode("legs", "trouser-legs", trouserGrammarLegs, (context) => resolveTrouserOptions(context.options)),
    componentNode(
      "waistband",
      "waistband",
      trouserWaistband,
      (context) => ({
        ...resolveTrouserOptions(context.options),
        targetWaist: context.interfaceLength("legs", "waist"),
      }),
      ["legs"],
    ),
    componentNode(
      "fly",
      "fly",
      trouserFly,
      (context) => resolveTrouserOptions(context.options),
      ["legs"],
    ),
    componentNode(
      "pockets",
      "pocket",
      trouserPocket,
      (context) => resolveTrouserOptions(context.options),
      ["legs"],
    ),
  ],
  (context) => [
    {
      label: "Waistband (four legs ↔ separate waistband)",
      a: trouserWaistInterface(context.options as Partial<TrouserOptions>),
      b: context.interfaceOf("waistband", "bottom"),
    },
    {
      label: "Left front fly ↔ shield",
      a: context.interfaceOf("legs", "flyLeft"),
      b: context.interfaceOf("fly", "left"),
    },
    {
      label: "Right front fly ↔ underlap",
      a: context.interfaceOf("legs", "flyRight"),
      b: context.interfaceOf("fly", "underlapFront"),
    },
    {
      label: "Left pocket opening ↔ bag",
      a: context.interfaceOf("legs", "pocketLeft"),
      b: context.interfaceOf("pockets", "leftOpening"),
    },
    {
      label: "Right pocket opening ↔ bag",
      a: context.interfaceOf("legs", "pocketRight"),
      b: context.interfaceOf("pockets", "rightOpening"),
    },
  ],
);

/** Slice 97's assembled lower-body block: legs + separate waistband + fly. */
export function draftTrouserWithClosure(
  m: Measurements, rawOptions: Partial<TrouserOptions> = {}
): Block {
  const options = resolveTrouserOptions(rawOptions);
  const legs = addFlyMarks(draftTrouserLegs(m, options), options.flyLength);
  const combined = assembleComponents([
    { pieces: legs.roles, stitches: legs.stitches, interfaces: {} },
    trouserWaistband(m, options),
    trouserFly(m, options),
  ]);
  const stitches: Stitch[] = [
    ...combined.stitches,
    trouserWaistStitch(options),
    { label: "Left front fly ↔ shield", a: iface(markRef("frontLeft", "flyEdge", "left")), b: iface(edgeRef("flyShield", "left")) },
    { label: "Right front fly ↔ underlap", a: iface(markRef("frontRight", "flyEdge", "right")), b: iface(edgeRef("flyUnderlap", "frontEdge")) },
  ];
  return block(combined.roles, stitches);
}

/** Slice 98's complete digital trouser block: closure plus paired pocket bags
 * attached to the real front-panel opening marks. */
export function draftTrouserWithPockets(
  m: Measurements, rawOptions: Partial<TrouserOptions> = {}
): Block {
  const options = resolveTrouserOptions(rawOptions);
  if (options[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY] === 1) {
    const opening = trouserPocketOpening(m, options);
    const legs = addPocketMarks(draftTrouserLegs(m, options), opening);
    const combined = assembleComponents([
      { pieces: legs.roles, stitches: legs.stitches, interfaces: {} },
      trouserPocket(m, options),
    ]);
    return block(combined.roles, [
      ...combined.stitches,
      { label: "Left pocket opening ↔ bag", a: iface(markRef("frontLeft", "pocketOpening", "left")),
        b: iface(edgeRef("pocketBagLeft", "opening")) },
      { label: "Right pocket opening ↔ bag", a: iface(markRef("frontRight", "pocketOpening", "right")),
        b: iface(edgeRef("pocketBagRight", "opening")) },
    ]);
  }
  if (options[TROUSER_CARGO_PROFILE_ROUTE_KEY] === 1) {
    return draftTrouserCargoBlock(m, options);
  }
  return composeBlock(TROUSER_GRAMMAR, m, rawOptions);
}

interface CargoRect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

interface CargoLayout {
  readonly cutWidth: number;
  readonly finishedWidth: number;
  readonly bodyHeight: number;
  readonly pleatIntake: number;
  readonly flapDepth: number;
  readonly bodyRect: CargoRect;
  readonly flapRect: CargoRect;
  readonly hipY: number;
  readonly kneeY: number;
  readonly hemY: number;
}

function normalizedCargoRect(rect: CargoRect): CargoRect {
  return {
    left: Math.min(rect.left, rect.right),
    right: Math.max(rect.left, rect.right),
    top: Math.min(rect.top, rect.bottom),
    bottom: Math.max(rect.top, rect.bottom),
  };
}

function cargoLayout(front: Piece, m: Measurements, options: TrouserOptions): CargoLayout {
  const metrics = trouserMetrics(m, options);
  const hipY = edgeEnd(pieceEdge(front, "sideUpper")).y;
  const kneeY = edgeEnd(pieceEdge(front, "sideThighToKnee")).y;
  const centerY = (hipY + kneeY) / 2 + options.cargoPocketVerticalOffsetCm!;
  const finishedWidth = options.cargoPocketWidthCm!;
  const pleatIntake = options.cargoPleatIntakeCm!;
  const cutWidth = finishedWidth + pleatIntake;
  const bodyHeight = options.cargoPocketHeightCm!;
  const flapDepth = options.cargoFlapDepthCm!;
  const bodyTop = centerY - bodyHeight / 2;
  const bodyBottom = bodyTop + bodyHeight;
  const flapTop = bodyTop - flapDepth;
  const boundaryYs = [flapTop, (flapTop + bodyTop) / 2, bodyTop,
    (bodyTop + bodyBottom) / 2, bodyBottom];
  const boundaryXs = boundaryYs.map((y) => sideBoundaryXAtY(front, y));
  const sideLimit = boundaryXs.every((x): x is number => x !== null)
    ? Math.min(...boundaryXs)
    : sideBoundaryXAtY(front, centerY);
  // The cuttable cargo pieces span the side seam. Each technical face and
  // panel receives its own inward half-width placement outline. Use the most
  // restrictive sampled side-seam position across both outlines so their
  // placement edges remain inside the curved panel envelope.
  const bodyRight = (sideLimit ?? edgeEnd(pieceEdge(front, "sideUpper")).x) - 1;
  const bodyLeft = bodyRight - cutWidth / 2;
  const flapWidth = finishedWidth / 2;
  const flapRect = {
    left: bodyRight - flapWidth,
    right: bodyRight,
    top: flapTop,
    bottom: bodyTop,
  };
  return {
    cutWidth,
    finishedWidth,
    bodyHeight,
    pleatIntake,
    flapDepth,
    bodyRect: { left: bodyLeft, right: bodyRight, top: bodyTop, bottom: bodyBottom },
    flapRect,
    hipY,
    kneeY,
    hemY: metrics.hemY,
  };
}

function cargoRectFitsPanel(piece: Piece, rawRect: CargoRect): boolean {
  const rect = normalizedCargoRect(rawRect);
  const sampleYs = [rect.top, (rect.top + rect.bottom) / 2, rect.bottom];
  return rect.left > 0 && sampleYs.every((y) => {
    const side = sideBoundaryXAtY(piece, y);
    return side !== null && rect.right <= side - 1 + 1e-6;
  });
}

function cargoBodyPiece(layout: CargoLayout, name: string): Piece {
  const width = layout.cutWidth;
  const height = layout.bodyHeight;
  const centerX = width / 2;
  const leftFoldX = centerX - layout.pleatIntake / 2;
  const rightFoldX = centerX + layout.pleatIntake / 2;
  return {
    name,
    onFold: false,
    edges: [
      { kind: "line", name: "top", start: point(0, 0), end: point(width, 0) },
      { kind: "line", name: "right", start: point(width, 0), end: point(width, height) },
      { kind: "line", name: "bottom", start: point(width, height), end: point(0, height) },
      { kind: "line", name: "left", start: point(0, height), end: point(0, 0) },
    ],
    marks: [
      lineMark("foldLine", "cargoPleatLeftFold", point(leftFoldX, 0), point(leftFoldX, height), "fold toward center"),
      lineMark("foldLine", "cargoPleatRightFold", point(rightFoldX, 0), point(rightFoldX, height), "fold toward center"),
      lineMark("placementLine", "cargoPleatCenter", point(centerX, 0), point(centerX, height), "centered box-pleat reference"),
    ],
  };
}

function cargoFlapPiece(layout: CargoLayout, name: string): Piece {
  const width = layout.finishedWidth;
  const height = layout.flapDepth;
  return {
    name,
    onFold: false,
    edges: [
      { kind: "line", name: "top", start: point(0, 0), end: point(width, 0) },
      { kind: "line", name: "right", start: point(width, 0), end: point(width, height) },
      { kind: "line", name: "bottom", start: point(width, height), end: point(0, height) },
      { kind: "line", name: "left", start: point(0, height), end: point(0, 0) },
    ],
    marks: [lineMark("placementLine", "cargoHookLoopPlacement", point(0, height / 2),
      point(width, height / 2), "hook-and-loop placement reference")],
  };
}

function cargoLegPlacementMarks(layout: CargoLayout): readonly PatternMark[] {
  const { bodyRect, flapRect } = layout;
  return [
    lineMark("placementLine", "cargoBodyPlacementTop", point(bodyRect.left, bodyRect.top), point(bodyRect.right, bodyRect.top), "cargo pocket body placement half at side seam"),
    lineMark("placementLine", "cargoBodyPlacementRight", point(bodyRect.right, bodyRect.top), point(bodyRect.right, bodyRect.bottom)),
    lineMark("placementLine", "cargoBodyPlacementBottom", point(bodyRect.right, bodyRect.bottom), point(bodyRect.left, bodyRect.bottom)),
    lineMark("placementLine", "cargoBodyPlacementLeft", point(bodyRect.left, bodyRect.bottom), point(bodyRect.left, bodyRect.top)),
    lineMark("placementLine", "cargoFlapPlacementTop", point(flapRect.left, flapRect.top), point(flapRect.right, flapRect.top), "cargo flap placement half at side seam"),
    lineMark("placementLine", "cargoFlapPlacementBase", point(flapRect.left, flapRect.bottom), point(flapRect.right, flapRect.bottom)),
    pointMark("placementPoint", "cargoPocketPlacementCenter", point((bodyRect.left + bodyRect.right) / 2,
      (bodyRect.top + bodyRect.bottom) / 2), "digital mid-thigh placement anchor"),
  ];
}

function draftTrouserCargoBlock(m: Measurements, options: TrouserOptions): Block {
  const base = composeBlock(TROUSER_GRAMMAR, m, { ...options });
  const front = rolePiece(base, "frontLeft");
  const frontRight = rolePiece(base, "frontRight");
  const back = rolePiece(base, "backLeft");
  const backRight = rolePiece(base, "backRight");
  const frontMarks = cargoLegPlacementMarks(cargoLayout(front, m, options));
  const backMarks = cargoLegPlacementMarks(cargoLayout(back, m, options));
  const layout = cargoLayout(front, m, options);
  const bodyLeft = cargoBodyPiece(layout, "cargo pocket body left");
  const flapLeft = cargoFlapPiece(layout, "cargo pocket flap left");
  return block({
    ...base.roles,
    frontLeft: { ...front, marks: [...front.marks!, ...frontMarks] },
    frontRight: { ...frontRight, marks: [...frontRight.marks!, ...frontMarks.map(mirrorPatternMark)] },
    backLeft: { ...back, marks: [...back.marks!, ...backMarks] },
    backRight: { ...backRight, marks: [...backRight.marks!, ...backMarks.map(mirrorPatternMark)] },
    cargoPocketBodyLeft: bodyLeft,
    cargoPocketBodyRight: mirrorPiece(bodyLeft, "cargo pocket body right"),
    cargoPocketFlapLeft: flapLeft,
    cargoPocketFlapRight: mirrorPiece(flapLeft, "cargo pocket flap right"),
  }, base.stitches);
}

function cargoSegmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const cross = (first: Point, second: Point, third: Point) =>
    (second.x - first.x) * (third.y - first.y) - (second.y - first.y) * (third.x - first.x);
  const onSegment = (start: Point, end: Point, candidate: Point) =>
    candidate.x >= Math.min(start.x, end.x) - 1e-8 && candidate.x <= Math.max(start.x, end.x) + 1e-8
    && candidate.y >= Math.min(start.y, end.y) - 1e-8 && candidate.y <= Math.max(start.y, end.y) + 1e-8;
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  if (((abC > 1e-8 && abD < -1e-8) || (abC < -1e-8 && abD > 1e-8))
    && ((cdA > 1e-8 && cdB < -1e-8) || (cdA < -1e-8 && cdB > 1e-8))) return true;
  return (Math.abs(abC) <= 1e-8 && onSegment(a, b, c))
    || (Math.abs(abD) <= 1e-8 && onSegment(a, b, d))
    || (Math.abs(cdA) <= 1e-8 && onSegment(c, d, a))
    || (Math.abs(cdB) <= 1e-8 && onSegment(c, d, b));
}

function cargoSegmentIntersectsRect(start: Point, end: Point, rawRect: CargoRect): boolean {
  const rect = normalizedCargoRect(rawRect);
  const inside = (candidate: Point) => candidate.x >= rect.left && candidate.x <= rect.right
    && candidate.y >= rect.top && candidate.y <= rect.bottom;
  if (inside(start) || inside(end)) return true;
  const corners = [point(rect.left, rect.top), point(rect.right, rect.top),
    point(rect.right, rect.bottom), point(rect.left, rect.bottom)];
  return corners.some((corner, index) => cargoSegmentsIntersect(start, end, corner, corners[(index + 1) % corners.length]!));
}

/** Deterministic R08 construction checks. They use the authored block and
 * retain invalid option values; output gating is applied by the recipe review. */
export function trouserCargoNotes(
  drafted: Block, m: Measurements, rawOptions: Partial<TrouserOptions> = {}
): Note[] {
  const options = resolveTrouserOptions(rawOptions);
  if (options[TROUSER_CARGO_PROFILE_ROUTE_KEY] !== 1) return [];
  const front = rolePiece(drafted, "frontLeft");
  const frontLayout = cargoLayout(front, m, options);
  const back = rolePiece(drafted, "backLeft");
  const backLayout = cargoLayout(back, m, options);
  const layout = backLayout;
  const notes: Note[] = [];
  if (layout.finishedWidth <= 0) {
    notes.push({ field: "option-cargoPocketWidthCm", level: "warn",
      text: "The cargo pocket has no width. Increase Cargo pocket finished width." });
  }
  if (layout.flapDepth >= layout.bodyHeight) {
    notes.push({ field: "option-cargoFlapDepthCm", level: "warn",
      text: "The cargo flap is as deep as the pocket. Reduce Cargo pocket flap depth or increase Cargo pocket body height." });
  }
  const bodyFits = cargoRectFitsPanel(front, frontLayout.bodyRect) && cargoRectFitsPanel(back, backLayout.bodyRect);
  const flapFits = cargoRectFitsPanel(front, frontLayout.flapRect) && cargoRectFitsPanel(back, backLayout.flapRect);
  if (!bodyFits) {
    const field = layout.bodyRect.left <= 0 ? "option-cargoPocketWidthCm"
      : options.cargoPocketVerticalOffsetCm !== 0 ? "option-cargoPocketVerticalOffsetCm" : "option-cargoPocketHeightCm";
    const correction = field === "option-cargoPocketWidthCm"
      ? "Reduce the cargo pocket width or pleat intake."
      : field === "option-cargoPocketVerticalOffsetCm"
        ? "Move the pocket toward mid-thigh."
        : "Reduce Cargo pocket body height.";
    notes.push({ field, level: "warn",
      text: `The cargo pocket does not fit on the leg. ${correction}` });
  } else if (!flapFits) {
    const field = options.cargoPocketVerticalOffsetCm !== 0
      ? "option-cargoPocketVerticalOffsetCm" : "option-cargoFlapDepthCm";
    const correction = field === "option-cargoPocketVerticalOffsetCm"
      ? "Move the pocket toward mid-thigh."
      : "Reduce Cargo pocket flap depth.";
    notes.push({ field, level: "warn",
      text: `The cargo flap does not fit on the leg. ${correction}` });
  }
  if (layout.flapRect.top <= options.waistbandDepth + 1) {
    notes.push({ field: "option-cargoPocketVerticalOffsetCm", level: "warn",
      text: "The cargo flap sits too close to the waistband. Move the pocket down toward mid-thigh or reduce Cargo pocket flap depth." });
  }
  if (layout.bodyRect.bottom >= layout.kneeY - 1 || layout.bodyRect.bottom >= layout.hemY - 1) {
    notes.push({ field: "option-cargoPocketVerticalOffsetCm", level: "warn",
      text: "The cargo pocket reaches the knee or hem. Move it up toward mid-thigh or reduce Cargo pocket body height." });
  }
  const opening = trouserPocketOpening(m, options);
  if (cargoSegmentIntersectsRect(opening.start, opening.end, frontLayout.bodyRect)
    || cargoSegmentIntersectsRect(opening.start, opening.end, frontLayout.flapRect)) {
    notes.push({ field: "option-cargoPocketWidthCm", level: "warn",
      text: "The cargo pocket crosses the front pocket opening. Reduce its width or move it toward the side seam." });
  }
  return notes;
}

/** V1 woven trouser cutting allowances. All roles are off-fold; a future
 * material-specific recipe may replace this table without changing sewing
 * geometry. */
export const TROUSER_ALLOWANCES: AllowanceSpec = {
  default: 1,
  byPieceEdge: {
    "cargo pocket body left": { top: 1, right: 1, bottom: 1, left: 1 },
    "cargo pocket body right": { top: 1, right: 1, bottom: 1, left: 1 },
    "cargo pocket flap left": { top: 1, right: 1, bottom: 1, left: 1 },
    "cargo pocket flap right": { top: 1, right: 1, bottom: 1, left: 1 },
  },
  byEdge: {
    hem: 2,
    waist: 1,
    centerFront: 1,
    centerBack: 1,
    crotch: 1,
    opening: 1,
    bagLower: 1,
    bagOuter: 1,
    bagClose: 1,
    top: 1,
    bottom: 1,
    endRight: 1,
    endLeft: 1,
    left: 1,
    right: 1,
  },
};

/** V1 balance and grain rules for every physical trouser piece. */
export const TROUSER_NOTCHES: readonly PieceNotches[] = [
  ...["trouser front left", "trouser front right"].map((pieceName) => ({
    pieceName,
    notches: [
      { edgeName: "sideUpper", t: 0.5 },
      { edgeName: "sideThighToKnee", t: 0.5 },
      { edgeName: "inseamUpper", t: 0.5 },
      { edgeName: "hem", t: 0.5 },
    ],
    grainline: { topEdge: "waist", topT: 0.5, bottomEdge: "hem", bottomT: 0.5 },
  })),
  ...["trouser back left", "trouser back right"].map((pieceName) => ({
    pieceName,
    notches: [
      { edgeName: "sideUpper", t: 0.5 },
      { edgeName: "sideThighToKnee", t: 0.5 },
      { edgeName: "inseamUpper", t: 0.5 },
      { edgeName: "centerBack", t: 0.5 },
      { edgeName: "hem", t: 0.5 },
    ],
    grainline: { topEdge: "waist", topT: 0.5, bottomEdge: "hem", bottomT: 0.5 },
  })),
  {
    pieceName: "trouser waistband",
    notches: [{ edgeName: "top", t: 0.5 }, { edgeName: "bottom", t: 0.5 }],
    grainline: { topEdge: "top", topT: 0.5, bottomEdge: "bottom", bottomT: 0.5 },
  },
  {
    pieceName: "trouser fly shield",
    notches: [{ edgeName: "left", t: 0.5 }],
    grainline: { topEdge: "top", topT: 0.5, bottomEdge: "bottom", bottomT: 0.5 },
  },
  {
    pieceName: "trouser fly underlap",
    notches: [{ edgeName: "shieldEdge", t: 0.5 }],
    // Keep the underlap's lengthwise grain aligned with the adjacent shield.
    // The maintainer approved this same-t midpoint location convention from
    // flyShield.left; shieldEdge itself joins flyShield.right in the stitch graph.
    // The free short edges remain unmarked.
    grainline: { topEdge: "top", topT: 0.5, bottomEdge: "bottom", bottomT: 0.5 },
  },
  ...["trouser pocket bag left", "trouser pocket bag right"].map((pieceName) => ({
    pieceName,
    notches: [{ edgeName: "opening", t: 0.5 }, { edgeName: "bagOuter", t: 0.5 }],
    grainline: { topEdge: "opening", topT: 0.5, bottomEdge: "bagOuter", bottomT: 0.5 },
  })),
];

/** R08 placement notches identify the body/flap center alignment. They do not
 * describe an edge-to-edge seam interface with the trouser leg. */
const TROUSER_CARGO_NOTCHES: readonly PieceNotches[] = [
  ...["cargo pocket body left", "cargo pocket body right"].map((pieceName) => ({
    pieceName,
    notches: [{ edgeName: "top", t: 0.5 }],
    grainline: { topEdge: "top", topT: 0.5, bottomEdge: "bottom", bottomT: 0.5 },
  })),
  ...["cargo pocket flap left", "cargo pocket flap right"].map((pieceName) => ({
    pieceName,
    notches: [{ edgeName: "bottom", t: 0.5 }],
    grainline: { topEdge: "top", topT: 0.5, bottomEdge: "bottom", bottomT: 0.5 },
  })),
];

/** Route each profile's grainline to its authored waist reference while the
 * existing trouser profiles keep the edge-based rule above unchanged. */
export function trouserNotchesForOptions(rawOptions: Partial<TrouserOptions> = {}): readonly PieceNotches[] {
  if (rawOptions[TROUSER_CARGO_PROFILE_ROUTE_KEY] === 1) {
    return [...TROUSER_NOTCHES, ...TROUSER_CARGO_NOTCHES];
  }
  if (rawOptions[TROUSER_ELASTIC_PULLON_PROFILE_ROUTE_KEY] === 1) {
    return TROUSER_NOTCHES.filter((rule) => rule.pieceName.startsWith("trouser front ")
      || rule.pieceName.startsWith("trouser back ")
      || rule.pieceName.startsWith("trouser pocket bag "));
  }
  if (rawOptions[TROUSER_PLEATED_FRONT_PROFILE_ROUTE_KEY] !== 1) return TROUSER_NOTCHES;
  return TROUSER_NOTCHES.map((rule) => {
    if (!rule.pieceName.startsWith("trouser front ")) return rule;
    return {
      ...rule,
      grainline: {
        ...rule.grainline,
        resolve: (piece) => {
          const waist = piece.marks?.find((mark) => mark.name === "frontWaistAfterPleat");
          const waistEdge = piece.edges.find((edge) => edge.name === "waist");
          const hem = piece.edges.find((edge) => edge.name === "hem");
          const topStart = waist && "start" in waist ? waist.start
            : waistEdge?.kind === "line" ? waistEdge.start : { x: 0, y: 0 };
          const topEnd = waist && "start" in waist ? waist.end
            : waistEdge?.kind === "line" ? waistEdge.end : topStart;
          const bottomStart = hem?.kind === "line" ? hem.start : topStart;
          const bottomEnd = hem?.kind === "line" ? hem.end : bottomStart;
          return {
            top: { x: (topStart.x + topEnd.x) / 2, y: (topStart.y + topEnd.y) / 2 },
            bottom: { x: (bottomStart.x + bottomEnd.x) / 2, y: (bottomStart.y + bottomEnd.y) / 2 },
          };
        },
      },
    };
  });
}

function sideBoundaryXAtY(piece: Piece, y: number): number | null {
  for (const edge of piece.edges) {
    if (!edge.name.startsWith("side")) continue;
    const start = edge.kind === "line" ? edge.start : edge.curve.start;
    const end = edge.kind === "line" ? edge.end : edge.curve.end;
    const low = Math.min(start.y, end.y);
    const high = Math.max(start.y, end.y);
    if (y < low || y > high) continue;
    if (edge.kind === "line") {
      const dy = edge.end.y - edge.start.y;
      if (Math.abs(dy) < 1e-9) continue;
      const t = (y - edge.start.y) / dy;
      return edge.start.x + (edge.end.x - edge.start.x) * t;
    }
    if (Math.abs(edge.curve.end.y - edge.curve.start.y) < 1e-9) continue;
    let lowT = 0;
    let highT = 1;
    const increasing = edge.curve.end.y > edge.curve.start.y;
    for (let iteration = 0; iteration < 32; iteration++) {
      const middleT = (lowT + highT) / 2;
      const middle = cubicPoint(edge.curve, middleT);
      if ((middle.y < y) === increasing) lowT = middleT;
      else highT = middleT;
    }
    return cubicPoint(edge.curve, (lowT + highT) / 2).x;
  }
  return null;
}

function frontPanelPointInside(piece: Piece, p: ReturnType<typeof point>): boolean {
  const side = sideBoundaryXAtY(piece, p.y);
  return p.x > 0 && side !== null && p.x < side;
}

/** Pocket-specific guidance. It reports the supplied finite option values and
 * geometry as-is; it never repairs an invalid opening or silently clamps a
 * bag back into the panel. */
export function trouserPocketGuidance(
  drafted: Block, m: Measurements, rawOptions: Partial<TrouserOptions> = {}
): Note[] {
  const options = resolveTrouserOptions(rawOptions);
  const notes: Note[] = [];
  for (const definition of TROUSER_OPTION_DEFINITIONS.filter((d) => d.group === "Pocket")) {
    const value = options[definition.id as Exclude<
      keyof TrouserOptions,
      typeof TROUSER_TAPERED_PROFILE_ROUTE_KEY | typeof TROUSER_BARREL_LEG_PROFILE_ROUTE_KEY
        | typeof TROUSER_BOOTCUT_PROFILE_ROUTE_KEY
    >];
    if (typeof value !== "number" || !Number.isFinite(value) || value < definition.min || value > definition.max) {
      notes.push({
        field: `option-${definition.id}`,
        level: "warn",
        text: rangeCorrection(definition.label, definition.min, definition.max, definition.unit === "°" ? "°" : "cm"),
      });
    }
  }

  const opening = trouserPocketOpening(m, options);
  const metrics = trouserMetrics(m, options);
  const front = rolePiece(drafted, "frontLeft");
  const bottomY = opening.end.y + options.pocketBagDepth;
  if (!frontPanelPointInside(front, opening.start) || !frontPanelPointInside(front, opening.end)) {
    notes.push({
      field: "option-pocketOpening",
      level: "warn",
      text: lowerBodyText.pocketLeavesFront,
    });
  }
  if (opening.end.y >= metrics.frontCrotchY) {
    notes.push({
      field: "option-pocketDrop",
      level: "warn",
      text: lowerBodyText.pocketReachesRise(opening.end.y, metrics.frontCrotchY),
    });
  }
  const bagStart = point(opening.start.x, bottomY);
  const bagEnd = point(opening.end.x, bottomY);
  if (bottomY >= metrics.kneeY) {
    notes.push({
      field: "option-pocketBagDepth",
      level: "warn",
      text: lowerBodyText.bagReachesKnee(bottomY),
    });
  }
  if (bottomY >= metrics.hemY) {
    notes.push({
      field: "option-pocketBagDepth",
      level: "warn",
      text: lowerBodyText.bagReachesHem(bottomY, metrics.hemY),
    });
  }
  if (bottomY < metrics.hemY &&
      (!frontPanelPointInside(front, bagStart) || !frontPanelPointInside(front, bagEnd))) {
    notes.push({
      field: "option-pocketBagDepth",
      level: "warn",
      text: lowerBodyText.bagLeavesSide,
    });
  }
  return notes;
}
