import type { Block } from "../drafting/block";
import type { Measurements } from "../drafting";
import { edgeEnd, edgeStart } from "../drafting/piece";
import type { CanvasPalette } from "./canvas";
import { figureLandmarks, type FigureHemLandmark, type FigureView } from "./figure";
import { pieceToPath } from "./shape";
import { compileTechnicalFlatSourceGeometry } from "./technical-flat-geometry";
import { technicalFlatPathData } from "./technical-flat-svg";
import { assembleTechnicalFlatRoles } from "./technical-flat-assembly";
import { createG04TechnicalFlatProjectionMap } from "./technical-flat-projection";

interface FaceRoles {
  readonly body: readonly string[];
  readonly mirror?: boolean;
  readonly attached?: readonly string[];
}

interface FigureAssembly {
  readonly origin: "shoulder" | "waist";
  readonly front: FaceRoles;
  readonly back: FaceRoles;
}

const top = (front: FaceRoles, back: FaceRoles): FigureAssembly => ({ origin: "shoulder", front, back });
const bodice = (body: readonly string[], attached: readonly string[] = []): FaceRoles => ({ body, mirror: true, attached });
const legs: FigureAssembly = {
  origin: "waist",
  front: { body: ["frontLeft", "frontRight"] },
  back: { body: ["backLeft", "backRight"] },
};
const plainTop = top(bodice(["front"]), bodice(["back"]));

/** Roles whose sewing outlines share the recipe's shoulder or waist datum. */
const ASSEMBLY: Readonly<Record<string, FigureAssembly>> = {
  tee: top(bodice(["front"], ["sleeve"]), bodice(["back"], ["sleeve"])),
  fitted: top(bodice(["front", "frontSide"], ["sleeve"]), bodice(["back"], ["sleeve"])),
  tank: plainTop,
  polo: top(bodice(["front"], ["sleeve"]), bodice(["back"], ["sleeve"])),
  "woven-shirt": top(bodice(["front"], ["sleeve", "pocket"]), bodice(["back", "yoke"], ["sleeve"])),
  crewneck: top(bodice(["front"], ["sleeveLeft"]), bodice(["back"], ["sleeveRight"])),
  hoodie: plainTop,
  skirt: { origin: "waist", front: bodice(["front"]), back: bodice(["back"]) },
  shorts: legs,
  trouser: legs,
  jogger: legs,
  jeans: { ...legs, back: { body: ["backLowerLeft", "backLowerRight", "backYokeLeft", "backYokeRight"] } },
};

export interface GarmentOverlay {
  readonly svg: string;
  readonly placed: readonly string[];
  readonly omitted: readonly string[];
  readonly note: string;
  readonly hem?: FigureHemLandmark;
}

const round = (n: number): number => Math.round(n * 1000) / 1000;

/** Read the hem from the actual sewing edge, at the outside end of the piece. */
function hemLandmark(block: Block, roles: FaceRoles, originY: number, from: string, view: "front" | "back"): FigureHemLandmark | undefined {
  if (block.stitches.some((stitch) => stitch.gather !== undefined && stitch.label.startsWith("Gathered tier "))) return undefined;
  const points = roles.body.flatMap((role) =>
    block.roles[role]?.edges.filter((edge) => edge.name === "hem" || edge.name.startsWith("hem~"))
      .flatMap((edge) => [edgeStart(edge), edgeEnd(edge)]) ?? []);
  if (points.length === 0) return undefined;
  const side = points.reduce((outer, point) => Math.abs(point.x) > Math.abs(outer.x) ? point : outer);
  const panelJoin = block.roles.hemBand ? "Body hem join" : "Hem at side seam";
  const distance = Math.round(side.y * 10) / 10;
  return { y: originY + side.y, label: (block.roles.hemBand ? "Hem join " : "Hem ") + distance,
    description: panelJoin + ", " + view + ": " + distance + " cm below " + from };
}

export function garmentOverlay(
  block: Block, m: Measurements, view: FigureView, recipeId: string, palette: CanvasPalette,
): GarmentOverlay {
  const assembly = ASSEMBLY[recipeId];
  const omitted = Object.values(block.roles).map((piece) => piece.name);
  if (!assembly) return { svg: "", placed: [], omitted, note: "There is no figure placement for this pattern." };
  const offsetY = assembly.origin === "waist" ? figureLandmarks(m).waistY : 0;
  const from = assembly.origin === "waist" ? "the waist seam reference" : "the shoulder reference";
  if (view === "side") {
    const frontHem = hemLandmark(block, assembly.front, offsetY, from, "front");
    const backHem = hemLandmark(block, assembly.back, offsetY, from, "back");
    const hem = frontHem && backHem && Math.abs(frontHem.y - backHem.y) < 0.001
      ? { ...frontHem, description: frontHem.description.replace(", front:", ", front and back:") } : undefined;
    return { svg: "", placed: [], omitted,
      note: "Side view shows body depth. The flat pattern gives no garment depth."
        + (hem ? " " + hem.description + "." : ""), ...(hem ? { hem } : {}) };
  }
  const face = assembly[view];
  const shapes: string[] = [];
  const placed: string[] = [];
  const add = (role: string, transform: string, mirror: boolean, projected?: string): void => {
    const piece = block.roles[role];
    if (!piece) return;
    const d = projected ?? pieceToPath(piece);
    const first = '<path d="' + d + '" data-garment-piece="' + role + '" transform="' + transform
      + '" vector-effect="non-scaling-stroke"' + (projected ? ' fill="none"' : "") + "/>";
    shapes.push(first);
    if (mirror) shapes.push('<g transform="scale(-1 1)">' + first.replace("/>", ' data-mirrored="true"/>') + "</g>");
    placed.push(piece.name);
  };

  for (const role of face.body) {
    const piece = block.roles[role];
    if (!piece) continue;
    // Wrap skirts have real asymmetric front pieces. Never mirror a single half to invent the overlap.
    const asymmetricSkirt = recipeId === "skirt" && Boolean(block.roles.frontUnderlap);
    if (asymmetricSkirt && view === "front") continue;
    const mirror = face.mirror === true && (piece.onFold || role === "frontSide" || recipeId === "polo" || recipeId === "woven-shirt");
    add(role, "", mirror);
  }
  if (face.attached?.some((role) => block.roles[role])) {
    const kind = view === "front" ? "FRONT_FLAT" : "BACK_FLAT";
    const projection = createG04TechnicalFlatProjectionMap(recipeId, block, "figure-reference");
    const sewn = assembleTechnicalFlatRoles(recipeId, block, kind, projection);
    const source = compileTechnicalFlatSourceGeometry(recipeId, block, "figure-reference", kind, projection);
    // Only reuse a role the established seam graph could place. The source sleeve remains at full pattern scale.
    for (const role of face.attached) {
      const pose = sewn.transforms[role];
      if (!pose || sewn.issues.some((issue) => issue.sourceId === role)) continue;
      const outline = source.primitives.find((item) => item.kind === "path"
        && item.source.sourceId === "pattern:" + recipeId + ":role:" + role);
      if (outline?.kind !== "path") continue;
      const transform = "translate(" + round(pose.offset.x) + " " + round(pose.offset.y) + ") rotate("
        + round(pose.rotationDegrees) + ")" + (pose.mirrorX ? " scale(-1 1)" : "");
      add(role, transform, role !== "pocket", technicalFlatPathData(outline.commands));
    }
  }
  const unplaced = omitted.filter((name) => !placed.includes(name));
  if (placed.length === 0) {
    return { svg: "", placed, omitted: unplaced,
      note: "This face needs an assembled projection. The figure shows the body and its landmarks." };
  }
  const hem = hemLandmark(block, face, offsetY, from, view);
  const svg = '<g data-figure-garment aria-hidden="true" transform="translate(0 ' + round(offsetY) + ')" fill="'
    + palette.lineActive + '" fill-opacity="0.16" stroke="' + palette.lineActive + '" stroke-width="1.4" stroke-linejoin="round">'
    + shapes.join("") + "</g>";
  return { svg, placed, omitted: unplaced, note: "", ...(hem ? { hem } : {}) };
}

/** Caption refers only to placements in the currently visible orientations. */
export function overlayNote(overlays: readonly GarmentOverlay[]): string {
  const placed = [...new Set(overlays.flatMap((overlay) => overlay.placed))];
  const notes = overlays.map((overlay) => overlay.note).filter(Boolean);
  if (placed.length === 0) return notes.join(" ");
  const omitted = [...new Set(overlays.flatMap((overlay) => overlay.omitted))].filter((name) => !placed.includes(name));
  const landmarks = overlays.flatMap((overlay) => overlay.hem ? [overlay.hem.description + "."] : []);
  const limitations = omitted.length === 0 ? "" : " Outside this projection: " + omitted.join(", ") + ".";
  return ["Flat sewing outlines at the figure's scale. Drape is not simulated.", ...landmarks, ...notes].join(" ") + limitations;
}
