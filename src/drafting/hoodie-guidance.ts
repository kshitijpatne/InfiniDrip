import { cubicPoint, type Point } from "../geometry";
import type { Note } from "../guidance/note";
import { bandName, rangeCorrection } from "../guidance/wording";
import { hoodieCasingNotes, hoodieNecklineNotes } from "./hoodie";
import { hoodieBandMeasurements } from "./hoodie-tables";
import { HOODIE_OPTION_DEFINITIONS, resolveHoodieOptions, type HoodieOptions } from "./hoodie-contract";
import type { Block } from "./block";
import { edgeEnd, edgeStart, type Edge, type Piece } from "./piece";
import type { Measurements } from "./measurements";

const OUTLINE_CURVE_SEGMENTS = 64;
const POCKET_EDGE_SEGMENTS = 128;
const GEOMETRY_EPSILON = 1e-7;

interface BoundarySegment {
  readonly name: string;
  readonly start: Point;
  readonly end: Point;
}

function optionNotes(options: HoodieOptions): { readonly notes: Note[]; readonly blocksGeometryChecks: boolean } {
  const notes: Note[] = [];
  let blocksGeometryChecks = false;
  for (const definition of HOODIE_OPTION_DEFINITIONS) {
    const value = options[definition.id as keyof HoodieOptions];
    let step: number | undefined;
    let wrong = false;
    if (!Number.isFinite(value) || value < definition.min || value > definition.max) {
      wrong = true;
      blocksGeometryChecks = true;
    } else if (Math.abs((value - definition.min) / definition.step -
        Math.round((value - definition.min) / definition.step)) > 1e-8) {
      wrong = true;
      step = definition.step;
    }
    if (wrong) {
      notes.push({
        field: definition.id,
        level: "warn",
        text: rangeCorrection(definition.label, definition.min, definition.max, definition.unit!, step),
      });
    }
  }
  return { notes, blocksGeometryChecks };
}

function edgePoints(edge: Edge, segments: number): Point[] {
  if (edge.kind === "line") {
    return Array.from({ length: segments + 1 }, (_, index) => {
      const t = index / segments;
      return {
        x: edge.start.x + (edge.end.x - edge.start.x) * t,
        y: edge.start.y + (edge.end.y - edge.start.y) * t,
      };
    });
  }
  return Array.from({ length: segments + 1 }, (_, index) =>
    cubicPoint(edge.curve, index / segments));
}

function outlinePoints(piece: Piece): Point[] {
  const points: Point[] = [];
  for (const edge of piece.edges) {
    const sampled = edgePoints(edge, edge.kind === "line" ? 1 : OUTLINE_CURVE_SEGMENTS);
    points.push(...sampled.slice(points.length === 0 ? 0 : 1));
  }
  return points;
}

function pointSegmentDistance(value: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const projection = ((value.x - start.x) * dx + (value.y - start.y) * dy) /
    Math.max(lengthSquared, Number.EPSILON);
  const amount = Math.min(1, Math.max(0, projection));
  return Math.hypot(value.x - (start.x + amount * dx), value.y - (start.y + amount * dy));
}

function pointOnSegment(value: Point, start: Point, end: Point): boolean {
  return pointSegmentDistance(value, start, end) <= GEOMETRY_EPSILON;
}

function pointInsidePanel(value: Point, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const current = polygon[index]!;
    const prior = polygon[previous]!;
    if (pointOnSegment(value, prior, current)) return true;
    if ((current.y > value.y) !== (prior.y > value.y) &&
        value.x < (prior.x - current.x) * (value.y - current.y) /
          (prior.y - current.y) + current.x) {
      inside = !inside;
    }
  }
  return inside;
}

function boundarySegments(piece: Piece): BoundarySegment[] {
  const result: BoundarySegment[] = [];
  for (const edge of piece.edges) {
    const points = edgePoints(edge, edge.kind === "line" ? 1 : OUTLINE_CURVE_SEGMENTS);
    for (let index = 0; index < points.length - 1; index += 1) {
      result.push({ name: edge.name, start: points[index]!, end: points[index + 1]! });
    }
  }
  return result;
}

function nearestBoundary(value: Point, boundary: readonly BoundarySegment[]): string {
  let nearestName = "panel";
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const segment of boundary) {
    const currentDistance = pointSegmentDistance(value, segment.start, segment.end);
    if (currentDistance < nearestDistance) {
      nearestName = segment.name;
      nearestDistance = currentDistance;
    }
  }
  return nearestName;
}

function unusedPouchNotes(options: HoodieOptions): Note[] {
  if (options.pocketWidth !== 0 && options.pocketHeight !== 0) return [];
  return [{
    field: options.pocketWidth === 0 ? "pocketWidth" : "pocketHeight",
    level: "info",
    text: "No pouch: set Pouch width and Pouch height above 0 to add one.",
  }];
}

function pouchOpeningNotes(pouch: Piece): Note[] {
  const opening = pouch.edges.find(({ name }) => name === "opening");
  const fold = pouch.edges.find(({ name }) => name === "fold");
  const bottom = pouch.edges.find(({ name }) => name === "bottom");
  if (opening === undefined || fold === undefined || bottom === undefined) {
    return [{
      field: "pocketOpeningLength",
      level: "warn",
      text: "The pouch is missing part of its outline. Reload the project.",
    }];
  }

  const endpoint = edgeEnd(opening);
  const foldStart = edgeStart(fold);
  const foldEnd = edgeEnd(fold);
  const bottomY = (edgeStart(bottom).y + edgeEnd(bottom).y) / 2;
  const notes: Note[] = [];
  if (endpoint.x <= Math.max(foldStart.x, foldEnd.x) + GEOMETRY_EPSILON) {
    notes.push({
      field: "pocketOpeningLength",
      level: "warn",
      text: "The pouch opening crosses the fold. Reduce Each side opening length or increase Side opening angle.",
    });
    notes.push({
      field: "pocketOpeningAngle",
      level: "warn",
      text: "The pouch opening crosses the fold. Reduce Each side opening length or increase Side opening angle.",
    });
  }
  if (endpoint.y >= bottomY - GEOMETRY_EPSILON) {
    notes.push({
      field: "pocketOpeningLength",
      level: "warn",
      text: "The pouch opening reaches the bottom of the pouch. Reduce Each side opening length or Side opening angle, or increase Pouch height.",
    });
    notes.push({
      field: "pocketOpeningAngle",
      level: "warn",
      text: "The pouch opening reaches the bottom of the pouch. Reduce Each side opening length or Side opening angle, or increase Pouch height.",
    });
  }
  return notes;
}

function pouchPanelNotes(pouch: Piece, front: Piece, alreadyReported: ReadonlySet<string>): Note[] {
  const polygon = outlinePoints(front);
  const boundary = boundarySegments(front);
  const collisions = new Set<string>();
  for (const edge of pouch.edges) {
    for (const value of edgePoints(edge, POCKET_EDGE_SEGMENTS)) {
      if (pointInsidePanel(value, polygon)) continue;
      const boundaryName = nearestBoundary(value, boundary);
      let field: string;
      if (boundaryName === "side") {
        field = "pocketWidth";
      } else if (boundaryName === "hem") {
        field = "pocketHemClearance";
      } else if (edge.name === "opening") {
        field = "pocketOpeningLength";
      } else {
        field = "pocketHeight";
      }
      collisions.add(field);
    }
  }

  const notes: Note[] = [];
  for (const field of collisions) {
    if (alreadyReported.has(field)) continue;
    const text = field === "pocketWidth"
      ? "The pouch runs past the side of the front. Reduce Pouch width."
      : field === "pocketHemClearance"
        ? "The pouch reaches the hem band. Increase Pouch hem clearance to move it up."
        : field === "pocketOpeningLength"
          ? "The pouch opening leaves the front. Reduce Each side opening length or change Side opening angle."
          : "The top of the pouch leaves the front. Reduce Pouch height or Pouch hem clearance.";
    notes.push({ field, level: "warn", text });
  }
  return notes;
}

function pouchNotes(drafted: Block, options: HoodieOptions): Note[] {
  const unused = unusedPouchNotes(options);
  if (unused.length > 0) return unused;
  const pouch = drafted.roles.pocket;
  const front = drafted.roles.front;
  if (pouch === undefined) {
    return [{
      field: "pocketWidth",
      level: "warn",
      text: "The pouch is missing from this pattern. Reload the project.",
    }];
  }
  if (front === undefined) {
    return [{
      field: "pocketHeight",
      level: "warn",
      text: "The front is missing from this pattern. Reload the project.",
    }];
  }
  const openingNotes = pouchOpeningNotes(pouch);
  const reportedFields = new Set(openingNotes.map(({ field }) => field!));
  return [...openingNotes, ...pouchPanelNotes(pouch, front, reportedFields)];
}

function bandMathNotes(drafted: Block, options: HoodieOptions): Note[] {
  const requiredEdges: Readonly<Record<string, readonly string[]>> = {
    front: ["hem"],
    back: ["hem"],
    sleeveLeft: ["hem"],
    sleeveRight: ["hem"],
    cuffLeft: ["join"],
    cuffRight: ["join"],
    hemBand: ["join"],
  };
  if (Object.entries(requiredEdges).some(([role, names]) => {
    const piece = drafted.roles[role];
    return piece === undefined || names.some((name) => !piece.edges.some((edge) => edge.name === name));
  })) return [];
  const notes: Note[] = [];
  for (const measurement of hoodieBandMeasurements(drafted, options)) {
    if (measurement.analysis.calculable) continue;
    for (const issue of measurement.analysis.issues) {
      const part = bandName(measurement.role);
      notes.push({
        level: "warn",
        text: issue.field === "openingLengthCm"
          ? `The ${part} opening cannot be measured. Check your measurements.`
          : `The ${part} cannot be sized. Check the band and opening lengths.`,
      });
    }
  }
  return notes;
}

/** Complete internal Hoodie guidance; geometry and raw options remain untouched. */
export function hoodieGuidance(
  drafted: Block,
  measurements: Measurements,
  rawOptions: Partial<HoodieOptions> = {},
): Note[] {
  const options = resolveHoodieOptions(rawOptions);
  const validation = optionNotes(options);
  const notes = validation.notes;
  if (validation.blocksGeometryChecks) return notes;

  notes.push(...hoodieNecklineNotes(measurements, options));
  notes.push(...hoodieCasingNotes(measurements, options));
  notes.push(...pouchNotes(drafted, options));
  notes.push(...bandMathNotes(drafted, options));
  return notes;
}
