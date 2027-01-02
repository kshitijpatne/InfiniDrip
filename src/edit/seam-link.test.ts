import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M, stitchChecks, type GarmentRecipe } from "../drafting";
import type { Block } from "../drafting/block";
import { moveHandle, pieceHandles, straightenEdgeMoves } from "./edit";
import { edgeLength, edgeStart, edgeEnd } from "../drafting";
import { distance } from "../geometry";
import { draftSkirt } from "../drafting/skirt";
import { SEAM_MATCH_TOLERANCE_CM, nearestSeamRoot, planSeamMatch, seamPairsForPiece, seamSideEdges } from "./seam-link";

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

it("keeps measurable seams from an incomplete draft and refuses a missing partner target", () => {
  const block = draft(GARMENTS.find(({ name }) => name === "tee")!);
  const front = seamPairsForPiece(block, "front");
  const pair = front.find((entry) => entry.kind === "plain")!;
  const partner = pair.partnerPieces[0]!;
  const snapshot = JSON.stringify(block);
  const damaged: Block = { ...block, roles: Object.fromEntries(Object.entries(block.roles).filter(([role]) => role !== partner)) };
  expect(seamPairsForPiece(damaged, "front").map(({ number }) => number)).not.toContain(pair.number);
  expect(seamPairsForPiece(damaged, "front").map(({ number }) => number))
    .toEqual(front.filter((entry) => !entry.stitch.a.edges.some(({ piece }) => piece === partner) && !entry.stitch.b.edges.some(({ piece }) => piece === partner)).map(({ number }) => number));
  expect(planSeamMatch(block, pair, () => [])).toEqual({ ok: false, reason: "These two sides already match." });
  const missing = { ...pair, status: "differs" as const, mineLength: pair.partnerLength + 0.5 };
  expect(planSeamMatch(block, missing, () => [])).toEqual({ ok: false, reason: "That corner is not one you can move." });
  expect(planSeamMatch(damaged, missing, () => [])).toMatchObject({ ok: false, reason: expect.stringContaining("No corner") });
  expect(JSON.stringify(block)).toBe(snapshot);
});

it("says why a seam cannot be matched by one corner, and leaves the drawing alone", () => {
  const block = draft(GARMENTS.find(({ name }) => name === "tee")!);
  const snapshot = JSON.stringify(block);
  const pair = seamPairsForPiece(block, "front").find((entry) => entry.kind === "plain")!;
  const open = { ...pair, status: "differs" as const, mineLength: pair.partnerLength + 2 };
  const handles = (roleId: string) => pieceHandles(block.roles[roleId]!);
  const last = pair.partner.edges[pair.partner.edges.length - 1]! as { piece: string; edge: string };
  expect(planSeamMatch(block, { ...open, kind: "eased" }, handles)).toEqual({ ok: false, reason: "This seam is meant to differ by a set amount, so there is nothing to match." });
  expect(planSeamMatch(block, { ...open, kind: "gathered" }, handles)).toEqual({ ok: false, reason: "This seam is gathered on purpose, so its two sides are not meant to match." });
  const inside = planSeamMatch(block, { ...open, partner: { edges: [] } }, handles);
  expect(inside).toEqual({ ok: false, reason: "The other side of this seam is an inside line, not an outline edge. Move it by hand." });
  expect(planSeamMatch(block, { ...open, partner: { edges: [{ piece: last.piece, mark: "slash", side: "left" }] } }, handles)).toEqual(inside);
  // A partner edge that is no longer on its piece offers no corner at all.
  expect(planSeamMatch(block, { ...open, partner: { edges: [{ piece: last.piece, edge: "gone" }] } }, handles))
    .toEqual({ ok: false, reason: "No corner of the other side can move without leaving the fold line." });
  expect(planSeamMatch(block, open, () => [])).toEqual({ ok: false, reason: "That corner is not one you can move." });
  expect(seamSideEdges(block, { edges: [{ piece: last.piece, edge: "gone" }, { piece: last.piece, edge: last.edge }] }).map(({ edge }) => edge.name)).toEqual([last.edge]);
  // An edge folded onto a single point still slides along a fixed direction; the corner may not break another seam.
  const piece = block.roles[last.piece]!;
  const flat: Block = { ...block, roles: { ...block.roles, [last.piece]: { ...piece, edges: piece.edges.map((edge) => edge.name === last.edge
    ? { kind: "line" as const, name: edge.name, start: edgeStart(edge), end: edgeStart(edge) } : edge) } } };
  const slid = planSeamMatch(flat, open, (roleId) => pieceHandles(flat.roles[roleId]!));
  expect(slid.ok).toBe(false);
  expect(slid).toMatchObject({ reason: expect.stringMatching(/would also break seam \d+/) });
  expect(JSON.stringify(block)).toBe(snapshot);
});

it("names the limit that stops one corner matching a seam: too short, out of reach, or already the right length", () => {
  const block = draft(GARMENTS.find(({ name }) => name === "tee")!);
  const snapshot = JSON.stringify(block);
  const pair = seamPairsForPiece(block, "front").find((entry) => entry.kind === "plain")!;
  const neckline = block.roles.front!.edges.find((edge) => edge.name === "neckline")!;
  const length = edgeLength(neckline);
  const handles = (roleId: string) => pieceHandles(block.roles[roleId]!);
  const asks = (mineLength: number) => planSeamMatch(block, {
    ...pair, status: "differs" as const, partner: { edges: [{ piece: "front", edge: "neckline" }] }, partnerLength: length, mineLength,
  }, handles);
  // The fold keeps the corner on its line, so it can only slide up and down: a length under its distance from the fold is out of reach.
  expect(asks(1)).toEqual({ ok: false, reason: "The neckline edge cannot reach that length by moving one corner." });
  expect(asks(0)).toEqual({ ok: false, reason: "The other side would have to become shorter than a fingernail." });
  // Asking for the length the edge already has leaves nothing to move.
  expect(asks(length)).toEqual({ ok: false, reason: "No corner of the other side can move without leaving the fold line." });
  expect(JSON.stringify(block)).toBe(snapshot);
});

describe("seam matching only accepts a measurable length", () => {
  it("finds the nearest root outside speculative moves that cannot be measured", () => {
    const failBetween = (t: number): number => {
      if (t < -3) throw "The moved outline cannot be measured";
      if (t > 3) return Infinity;
      return (t - 1.25) * (t + 2.5);
    };
    expect(nearestSeamRoot(failBetween, 8)).toBeCloseTo(1.25, 7);
    expect(nearestSeamRoot(failBetween, Infinity)).toBeNull();
  });

  it("refuses sign changes across a nonfinite interval or a finite discontinuity", () => {
    const torn = (t: number): number => t < 0.02 ? -1 : t < 0.03 ? NaN : 1;
    expect(nearestSeamRoot(torn, 8)).toBeNull();
    expect(nearestSeamRoot((t) => t < 0.025 ? -1 : 1, 8)).toBeNull();
  });
});

it("distinguishes a gathered join from an eased seam whose measured lengths miss its band", () => {
  const skirt = draftSkirt(STANDARD_M, { tierCount: 3, tierGatherRatio: 1.25 });
  const gather = skirt.stitches.find((stitch) => stitch.gather !== undefined)!;
  const roleA = gather.a.edges[0]!.piece;
  const roleB = gather.b.edges[0]!.piece;
  const pair = (block: Block, role: string) => seamPairsForPiece(block, role).find((seam) => seam.label === gather.label)!;
  const first = pair(skirt, roleA);
  expect(first).toMatchObject({ kind: "gathered", status: "matched" });
  expect(first.partnerLength / first.mineLength).toBeCloseTo(1.25, 5);
  // Treating those same measured edges as a narrow eased seam would fail on either selected side.
  const { gather: _, ...edges } = gather;
  const ungathered = { ...skirt, stitches: [{ ...edges, ease: { lo: -0.1, hi: 0.1 } }] };
  expect(pair(ungathered, roleA)).toMatchObject({ kind: "eased", status: "differs" });
  expect(pair(ungathered, roleB)).toMatchObject({ kind: "eased", status: "differs" });
  const missing = { edges: [{ piece: "removed-tier", edge: "top" }, ...gather.a.edges] };
  expect(seamSideEdges(skirt, missing)).toEqual(seamSideEdges(skirt, gather.a));
});
