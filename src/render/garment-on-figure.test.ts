// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { HOODIE, SHORTS, SKIRT, TEE, TROUSER, WOVEN_SHIRT } from "../drafting/recipe";
import type { Block } from "../drafting/block";
import type { Edge, Piece } from "../drafting/piece";
import { STANDARD_M } from "../drafting";
import { SKIRT_TIER_COUNT_OPTION_ID, SKIRT_TIER_GATHER_RATIO_OPTION_ID, SKIRT_WRAP_OVERLAP_OPTION_ID } from "../drafting/skirt";
import { BLUEPRINT } from "./theme";
import { figureLandmarks, FIGURE_VIEWBOX } from "./figure";
import { garmentOverlay, overlayNote } from "./garment-on-figure";

const bounds = (svg: string): { minX: number; maxX: number; minY: number; maxY: number } => {
  const d = svg.match(/ d="([^"]+)"/)![1]!;
  const nums = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((p) => [Number(p[1]), Number(p[2])] as const);
  return {
    minX: Math.min(...nums.map((p) => p[0])), maxX: Math.max(...nums.map((p) => p[0])),
    minY: Math.min(...nums.map((p) => p[1])), maxY: Math.max(...nums.map((p) => p[1])),
  };
};

describe("garment on the figure", () => {
  it("lays a top's front from the shoulder high point, centred, at the figure's scale", () => {
    const block = TEE.draft(STANDARD_M, {});
    const overlay = garmentOverlay(block, STANDARD_M, "front", "tee", BLUEPRINT);
    expect(overlay.placed.length).toBeGreaterThan(0);
    const box = bounds(overlay.svg);
    // Half the body (front piece) is 27.5 cm wide at the chest; mirrored, the garment is centred on x = 0.
    expect(overlay.svg).toContain('transform="scale(-1 1)"');
    expect(box.minY).toBeCloseTo(0, 1);
    expect(overlay.hems[0]!.y).toBeCloseTo(STANDARD_M.length, 0);
    expect(overlay.svg).toContain('data-mirrored="true"');
  });

  it("starts a skirt or trousers at the figure's waist", () => {
    const waist = figureLandmarks(STANDARD_M).waistY;
    for (const recipe of [SKIRT, TROUSER]) {
      const overlay = garmentOverlay(recipe.draft(STANDARD_M, {}), STANDARD_M, "front", recipe.name, BLUEPRINT);
      expect(overlay.placed.length).toBeGreaterThan(0);
      expect(overlay.svg).toContain('transform="translate(0 ' + waist + ')"');
    }
  });

  it("keeps a trouser pair as it is drawn and mirrors only a lone half", () => {
    const trouser = garmentOverlay(TROUSER.draft(STANDARD_M, {}), STANDARD_M, "front", "trouser", BLUEPRINT);
    expect(trouser.svg).not.toContain("data-mirrored");
    const shirt = garmentOverlay(WOVEN_SHIRT.draft(STANDARD_M, {}), STANDARD_M, "back", "woven-shirt", BLUEPRINT);
    expect(shirt.placed).toEqual(expect.arrayContaining(["woven back lower", "woven back yoke"]));
    expect(shirt.svg.match(/data-mirrored/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("moves with the measurements: more ease is a wider garment on the same frame", () => {
    const wide = { ...STANDARD_M, chest: STANDARD_M.chest + 20 };
    const a = bounds(garmentOverlay(TEE.draft(STANDARD_M, {}), STANDARD_M, "front", "tee", BLUEPRINT).svg);
    const b = bounds(garmentOverlay(TEE.draft(wide, {}), wide, "front", "tee", BLUEPRINT).svg);
    expect(b.maxX - a.maxX).toBeGreaterThan(4);
    expect(b.maxX).toBeLessThan(FIGURE_VIEWBOX.x + FIGURE_VIEWBOX.width);
  });

  it("does not pretend the side view or the small parts are placed, and says so", () => {
    const block = HOODIE.draft(STANDARD_M, {});
    const side = garmentOverlay(block, STANDARD_M, "side", "hoodie", BLUEPRINT);
    expect(side.svg).toBe("");
    expect(side.note).toMatch(/no garment depth/);
    const front = garmentOverlay(block, STANDARD_M, "front", "hoodie", BLUEPRINT);
    const note = overlayNote([front]);
    expect(note).toMatch(/Drape is not simulated/);
    expect(note).toMatch(/Outside this projection:/);
    expect(note).toMatch(/hood/i);
  });
});

/** Lengthen one piece by dropping every point on its lowest line, as a separately edited hem would. */
function lowerHem(piece: Piece, by: number): Piece {
  const lowest = Math.max(...piece.edges.flatMap((edge) => edge.kind === "line" ? [edge.start.y, edge.end.y] : [edge.curve.start.y, edge.curve.end.y]));
  const drop = (point: { x: number; y: number }): { x: number; y: number } => point.y > lowest - 0.001 ? { x: point.x, y: point.y + by } : point;
  const edges: Edge[] = piece.edges.map((edge) => edge.kind === "line"
    ? { ...edge, start: drop(edge.start), end: drop(edge.end) }
    : { ...edge, curve: { start: drop(edge.curve.start), control1: drop(edge.curve.control1), control2: drop(edge.curve.control2), end: drop(edge.curve.end) } });
  return { ...piece, edges };
}
const withRoles = (block: Block, roles: Record<string, Piece>): Block => ({ ...block, roles: { ...block.roles, ...roles } });

describe("hems of separately edited pieces", () => {
  const drawn = SHORTS.draft(STANDARD_M, {});
  const waist = figureLandmarks(STANDARD_M).waistY;
  const hemLength = Math.max(...drawn.roles.frontLeft!.edges.flatMap((edge) => edge.kind === "line" ? [edge.end.y] : [edge.curve.end.y]));
  const tenths = (cm: number): string => String(Math.round(cm * 10) / 10);
  const rightLonger = withRoles(drawn, { frontRight: lowerHem(drawn.roles.frontRight!, 3), backRight: lowerHem(drawn.roles.backRight!, 3) });

  it("keeps one label when both legs end together", () => {
    const front = garmentOverlay(drawn, STANDARD_M, "front", "shorts", BLUEPRINT);
    expect(front.hems).toHaveLength(1);
    expect(front.hems[0]!.span).toBeUndefined();
    expect(front.hems[0]!.y).toBeCloseTo(waist + hemLength, 3);
  });

  it("reports each leg's own hem when only one leg was lengthened, on both faces", () => {
    for (const view of ["front", "back"] as const) {
      const overlay = garmentOverlay(rightLonger, STANDARD_M, view, "shorts", BLUEPRINT);
      expect(overlay.hems).toHaveLength(2);
      expect(overlay.hems.map((hem) => hem.label).sort()).toEqual(["Hem " + tenths(hemLength), "Hem " + tenths(hemLength + 3)].sort());
      const longer = overlay.hems.find((hem) => hem.label === "Hem " + tenths(hemLength + 3))!;
      const shorter = overlay.hems.find((hem) => hem.label === "Hem " + tenths(hemLength))!;
      expect(longer.y - shorter.y).toBeCloseTo(3, 3);
      // Each line covers only its own leg: the lengthened right leg is on the negative side of the figure.
      expect(longer.span![1]).toBeLessThan(0);
      expect(shorter.span![0]).toBeGreaterThan(0);
      expect(overlayNote([overlay])).toContain("shorts " + view + " right");
    }
  });

  it("says the side view has no single hem line instead of plotting a false one", () => {
    const side = garmentOverlay(rightLonger, STANDARD_M, "side", "shorts", BLUEPRINT);
    expect(side.hems).toEqual([]);
    expect(side.note).toMatch(/not the same length on every piece, so no single hem line/);
    expect(side.note).toContain(tenths(hemLength + 3) + " cm");
    expect(side.note).toContain(tenths(hemLength) + " cm");
  });

  it("returns to one shared line once the right pieces are matched back", () => {
    const matched = withRoles(rightLonger, { frontRight: drawn.roles.frontRight!, backRight: drawn.roles.backRight! });
    expect(garmentOverlay(matched, STANDARD_M, "front", "shorts", BLUEPRINT).hems).toHaveLength(1);
    expect(garmentOverlay(matched, STANDARD_M, "side", "shorts", BLUEPRINT).hems[0]!.description).toContain("front and back");
  });

  it("states a front and back difference even when each face is uniform", () => {
    const longerFront = withRoles(drawn, { frontLeft: lowerHem(drawn.roles.frontLeft!, 2), frontRight: lowerHem(drawn.roles.frontRight!, 2) });
    const side = garmentOverlay(longerFront, STANDARD_M, "side", "shorts", BLUEPRINT);
    expect(side.hems).toEqual([]);
    expect(side.note).toMatch(/not the same length/);
    expect(side.note).toContain(tenths(hemLength + 2) + " cm");
  });
});

it("explains an unsupported or unprojectable edit without implying an assembled view", () => {
  const tee = TEE.draft(STANDARD_M, {});
  const unlabelled = garmentOverlay({ ...tee, roles: {} }, STANDARD_M, "front", "tee", BLUEPRINT);
  expect(unlabelled.svg).toBe("");
  expect(unlabelled.placed).toEqual([]);
  expect(unlabelled.hems).toEqual([]);
  expect(overlayNote([unlabelled])).toContain("assembled projection");
});

describe("overlays for patterns the figure cannot fully assemble", () => {
  const wearing = (block: Block, recipe: string, view: "front" | "back" = "front") => garmentOverlay(block, STANDARD_M, view, recipe, BLUEPRINT);
  const everyPiece = (block: Block, change: (piece: Piece) => Piece): Block =>
    ({ ...block, roles: Object.fromEntries(Object.entries(block.roles).map(([role, piece]) => [role, change(piece)])) });

  it("names a pattern that has no figure placement, and lists every piece as left out", () => {
    const tee = TEE.draft(STANDARD_M, {});
    const overlay = wearing(tee, "not-a-garment");
    expect(overlay).toMatchObject({ svg: "", placed: [], hems: [], note: "There is no figure placement for this pattern." });
    expect(overlay.omitted).toEqual(Object.values(tee.roles).map((piece) => piece.name));
  });

  it("draws no single hem line for gathered tiers", () => {
    const tiered = SKIRT.draft(STANDARD_M, { [SKIRT_TIER_COUNT_OPTION_ID]: 3, [SKIRT_TIER_GATHER_RATIO_OPTION_ID]: 1.5 });
    const overlay = wearing(tiered, "skirt");
    expect(overlay.placed).toEqual(["front"]);
    expect(overlay.hems).toEqual([]);
  });

  it("never mirrors one half of a wrap skirt to invent its overlap on the front view", () => {
    const wrap = SKIRT.draft(STANDARD_M, { [SKIRT_WRAP_OVERLAP_OPTION_ID]: 20 });
    expect(wrap.roles.frontUnderlap).toBeDefined();
    expect(wearing(wrap, "skirt")).toMatchObject({ svg: "", placed: [], note: "This face needs an assembled projection. The figure shows the body and its landmarks." });
    expect(wearing(wrap, "skirt", "back").placed).toEqual(["back"]);
  });

  it("leaves out a sleeve the seams cannot place, and reads the hem whichever way its edge runs", () => {
    const tee = TEE.draft(STANDARD_M, {});
    const apart = wearing({ ...tee, stitches: [] }, "tee");
    expect(apart.placed).toEqual(["front"]);
    expect(apart.omitted).toEqual(["back", "sleeve"]);
    const reversed = everyPiece(tee, (piece) => ({ ...piece, edges: piece.edges.map((edge) => edge.name === "hem" && edge.kind === "line"
      ? { ...edge, start: edge.end, end: edge.start } : edge) }));
    expect(wearing(reversed, "tee").hems[0]!.y).toBeCloseTo(wearing(tee, "tee").hems[0]!.y, 9);
    const hemless = everyPiece(tee, (piece) => ({ ...piece, edges: piece.edges.map((edge) => edge.name === "hem" ? { ...edge, name: "bottom" } : edge) }));
    expect(wearing(hemless, "tee")).toMatchObject({ placed: ["front"], hems: [] });
  });
});

it("keeps the Woven body when a mapped attached role is absent", () => {
  const shirt = WOVEN_SHIRT.draft(STANDARD_M, {});
  const roles = { ...shirt.roles };
  expect(roles.sleeve).toBeDefined();
  expect(roles.pocket).toBeDefined();
  delete roles.sleeve;
  const overlay = garmentOverlay({ ...shirt, roles }, STANDARD_M, "front", "woven-shirt", BLUEPRINT);
  expect(overlay.placed).toEqual([roles.front!.name]);
  expect(overlay.omitted).toContain(roles.pocket!.name);
  expect(overlay.svg).toContain('data-garment-piece="front"');
  expect(overlay.svg).not.toMatch(/data-garment-piece="(?:sleeve|pocket)"/);
  expect(overlayNote([overlay])).toContain("Outside this projection:");
});
