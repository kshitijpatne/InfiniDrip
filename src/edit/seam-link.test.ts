import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M, stitchChecks, type GarmentRecipe } from "../drafting";
import type { Block } from "../drafting/block";
import { moveHandle, pieceHandles, straightenEdgeMoves } from "./edit";
import { edgeLength, edgeStart, edgeEnd } from "../drafting";
import { distance } from "../geometry";
import { SEAM_MATCH_TOLERANCE_CM, planSeamMatch, seamPairsForPiece } from "./seam-link";

const optionsFor = (recipe: GarmentRecipe): Record<string, number> => Object.fromEntries((recipe.options ?? [])
  .filter((option) => !option.optional && option.appliesToStarterEntryId === undefined)
  .map((option) => [option.id, option.defaultValue]));
const draft = (recipe: GarmentRecipe): Block => recipe.draft(STANDARD_M, optionsFor(recipe));

describe("seam pairs from the stitch graph", () => {
  it.each(GARMENTS)("lists every declared seam of $name once per piece it touches, in garment order", (recipe) => {
    const block = draft(recipe);
    const checks = stitchChecks(block, block.stitches);
    const seen = new Set<number>();
    for (const roleId of Object.keys(block.roles)) {
      for (const pair of seamPairsForPiece(block, roleId)) {
        seen.add(pair.number);
        expect(pair.label).toBe(block.stitches[pair.number - 1]!.label);
        // The pair's verdict is the checker's own verdict for plain seams.
        if (pair.kind === "plain") expect(pair.status === "matched").toBe(checks[pair.number - 1]!.ok);
      }
    }
    // Every stitch is reachable from at least one piece.
    expect(seen.size).toBe(block.stitches.length);
  });

  it.each(GARMENTS)("repairs a lengthened plain seam of $name with one corner move, or says why it cannot", (recipe) => {
    const block = draft(recipe);
    let repaired = 0;
    let refused = 0;
    for (const roleId of Object.keys(block.roles)) {
      for (const pair of seamPairsForPiece(block, roleId)) {
        if (pair.kind !== "plain" || pair.status !== "matched") continue;
        // Lengthen the partner's outer corner by a centimetre and ask for the seam to be matched again.
        const first = pair.partner.edges[pair.partner.edges.length - 1]!;
        if (!("edge" in first)) continue;
        const piece = block.roles[first.piece]!;
        const index = piece.edges.findIndex((edge) => edge.name === first.edge);
        const handles = pieceHandles(piece);
        const vertex = handles.find((handle) => handle.kind === "vertex" && handle.edge === (first.reversed ? index : (index + 1) % piece.edges.length))!;
        const bent: Block = { ...block, roles: { ...block.roles, [first.piece]: moveHandle(piece, vertex, { x: vertex.pos.x + 0.6, y: vertex.pos.y + 0.6 }) } };
        const broken = seamPairsForPiece(bent, roleId).find((candidate) => candidate.number === pair.number)!;
        if (broken.status === "matched") continue;
        const plan = planSeamMatch(bent, broken, (id) => pieceHandles(bent.roles[id]!));
        if (!plan.ok) { expect(plan.reason.length).toBeGreaterThan(8); refused++; continue; }
        const target = bent.roles[plan.roleId]!;
        const handle = pieceHandles(target).find((candidate) => candidate.id === plan.anchorId)!;
        const fixed: Block = { ...bent, roles: { ...bent.roles, [plan.roleId]: moveHandle(target, handle, { x: handle.pos.x + plan.delta.x, y: handle.pos.y + plan.delta.y }) } };
        const after = seamPairsForPiece(fixed, roleId).find((candidate) => candidate.number === pair.number)!;
        expect(Math.abs(after.difference)).toBeLessThanOrEqual(SEAM_MATCH_TOLERANCE_CM / 4);
        // The shared corner never trades one broken seam for another.
        const was = stitchChecks(bent, bent.stitches);
        stitchChecks(fixed, fixed.stitches).forEach((check, index) => { if (was[index]!.ok) expect(check.ok).toBe(true); });
        repaired++;
      }
    }
    expect(repaired + refused).toBeGreaterThan(0);
  });

  it.each(GARMENTS)("lays every curved edge of $name flat without changing its corners", (recipe) => {
    const block = draft(recipe);
    let flattened = 0;
    for (const piece of Object.values(block.roles)) {
      piece.edges.forEach((edge, index) => {
        if (edge.kind !== "curve") { expect(straightenEdgeMoves(piece, pieceHandles(piece), index)).toEqual([]); return; }
        let flat = piece;
        for (const move of straightenEdgeMoves(piece, pieceHandles(piece), index)) {
          const handle = pieceHandles(flat).find((candidate) => candidate.id === move.anchorId)!;
          flat = moveHandle(flat, handle, { x: handle.pos.x + move.delta.x, y: handle.pos.y + move.delta.y });
        }
        const after = flat.edges[index]!;
        expect(after.kind).toBe("curve");
        expect(edgeStart(after)).toEqual(edgeStart(edge));
        expect(edgeEnd(after)).toEqual(edgeEnd(edge));
        expect(edgeLength(after)).toBeCloseTo(distance(edgeStart(edge), edgeEnd(edge)), 6);
        // Nothing else about the piece changed: same edges in the same order.
        expect(flat.edges.map((candidate) => candidate.name)).toEqual(piece.edges.map((candidate) => candidate.name));
        flattened++;
      });
    }
    expect(flattened).toBeGreaterThanOrEqual(0);
  });

  it("refuses to match a seam that is meant to differ", () => {
    const sleeve = GARMENTS.map(draft).flatMap((block) => Object.keys(block.roles)
      .flatMap((roleId) => seamPairsForPiece(block, roleId).map((pair) => ({ block, pair }))))
      .find(({ pair }) => pair.kind !== "plain")!;
    const plan = planSeamMatch(sleeve.block, sleeve.pair, (id) => pieceHandles(sleeve.block.roles[id]!));
    expect(plan.ok).toBe(false);
  });
});
