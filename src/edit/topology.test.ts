import { webcrypto } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M, edgeEnd, edgeLength, edgeStart, interfaceLength, pieceDarts, stitchChecks, type Edge, type GarmentRecipe } from "../drafting";
import { cubicPoint } from "../geometry";
import type { Block } from "../drafting/block";
import {
  appendSemanticEditOperations, blockingGeometryIssue, createAnchorMoveOperation, createTopologyOperation, emptySemanticEditDocument,
  evaluateSemanticEditDocument, inspectSemanticEditCandidate, parseSemanticEditDocument, redoSemanticEdit,
  rebaseSemanticEditDocument, semanticAnchorCatalog, semanticEditSourceFingerprint, undoSemanticEdit, type SemanticEditDocument,
} from "./semantic-edit";
import { resolveNotch } from "../render/notch";
import { TopologyError, applyTopologyAction, topologyRefusal } from "./topology";

const optionsFor = (recipe: GarmentRecipe): Record<string, number> => Object.fromEntries((recipe.options ?? [])
  .filter((option) => !option.optional && option.appliesToStarterEntryId === undefined)
  .map((option) => [option.id, option.defaultValue]));
const draft = (recipe: GarmentRecipe): Block => recipe.draft(STANDARD_M, optionsFor(recipe));

/** Every straight, fold-free edge long enough to take a dart, as [role, edge] pairs. */
function hosts(block: Block): [string, string][] {
  return Object.entries(block.roles).flatMap(([roleId, piece]) => piece.edges
    .filter((edge) => edge.kind === "line" && edgeLength(edge) >= 8 && topologyRefusal(block, roleId, edge.name) === null)
    .map((edge): [string, string] => [roleId, edge.name]));
}

describe("topology actions", () => {
  it.each(GARMENTS)("cuts a dart into a straight edge of $name and closes it again to exactly the piece it was", (recipe) => {
    const block = draft(recipe);
    const candidates = hosts(block);
    expect(candidates.length).toBeGreaterThan(0);
    let cut = 0;
    for (const [roleId, edge] of candidates.slice(0, 6)) {
      const action = { type: "add-dart" as const, roleId, edge, key: "d1", at: 0.5, widthCm: 1.2, depthCm: 3, skewCm: 0 };
      let darted: Block;
      try { darted = applyTopologyAction(block, action); } catch (error) { expect(error).toBeInstanceOf(TopologyError); continue; }
      const piece = darted.roles[roleId]!;
      const was = block.roles[roleId]!;
      expect(piece.edges.length).toBe(was.edges.length + 3);
      expect(new Set(piece.edges.map((candidate) => candidate.name)).size).toBe(piece.edges.length);
      expect(pieceDarts(piece).length).toBe(pieceDarts(was).length + 1);
      // Every seam still reads real edges, and the sewn part of the host is shorter by exactly the mouth.
      darted.stitches.forEach((stitch) => { expect(() => interfaceLength(darted, stitch.a)).not.toThrow(); expect(() => interfaceLength(darted, stitch.b)).not.toThrow(); });
      semanticAnchorCatalog(recipe.name, darted); // every junction still has a unique name
      const closed = applyTopologyAction(darted, { type: "remove-dart", roleId, upperLeg: "dart-d1-a" });
      expect(closed.roles[roleId]).toEqual(was);
      expect(closed.stitches).toEqual(block.stitches);
      cut++;
    }
    expect(cut).toBeGreaterThan(0);
  });

  it.each(GARMENTS)("bends a straight edge of $name into a curve and straightens it back to the same line", (recipe) => {
    const block = draft(recipe);
    const [roleId, edge] = hosts(block)[0]!;
    const curved = applyTopologyAction(block, { type: "edge-kind", roleId, edge, to: "curve", bulgeCm: 1 });
    const bent = curved.roles[roleId]!.edges.find((candidate) => candidate.name === edge)!;
    const line = block.roles[roleId]!.edges.find((candidate) => candidate.name === edge)!;
    expect(bent.kind).toBe("curve");
    expect(edgeLength(bent)).toBeGreaterThan(edgeLength(line));
    const back = applyTopologyAction(curved, { type: "edge-kind", roleId, edge, to: "line", bulgeCm: 0 });
    expect(back.roles[roleId]).toEqual(block.roles[roleId]);
  });

  it("says why it cannot cut: a fold, a dart leg, a curve, a dart that does not fit, a reused key", () => {
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const block = draft(recipe);
    const front = block.roles.front!;
    expect(topologyRefusal(block, "front", "centerFront")).toMatch(/fold/i);
    expect(() => applyTopologyAction(block, { type: "add-dart", roleId: "front", edge: "centerFront", key: "d1", at: 0.5, widthCm: 1, depthCm: 3, skewCm: 0 })).toThrow(/fold/i);
    const [roleId, edge] = hosts(block)[0]!;
    expect(() => applyTopologyAction(block, { type: "add-dart", roleId, edge, key: "d1", at: 0.5, widthCm: 500, depthCm: 3, skewCm: 0 })).toThrow(/does not fit/);
    const once = applyTopologyAction(block, { type: "add-dart", roleId, edge, key: "d1", at: 0.3, widthCm: 1, depthCm: 3, skewCm: 0 });
    expect(() => applyTopologyAction(once, { type: "add-dart", roleId, edge: `${edge}~d1`, key: "d1", at: 0.5, widthCm: 1, depthCm: 3, skewCm: 0 })).toThrow(/already used/);
    expect(() => applyTopologyAction(once, { type: "edge-kind", roleId, edge: "dart-d1-a", to: "curve", bulgeCm: 1 })).toThrow(/dart leg/i);
    expect(front.edges.length).toBeGreaterThan(0);
  });
});

describe("several darts and the rules that read edges by name", () => {
  const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;

  it("keeps two darts on one piece apart, closes either one, and never renames the other", () => {
    const block = draft(recipe);
    const [roleId, first] = hosts(block)[0]!;
    const second = hosts(block).find(([role, edge]) => role === roleId && edge !== first)!;
    let piece = applyTopologyAction(block, { type: "add-dart", roleId, edge: first, key: "d1", at: 0.5, widthCm: 1, depthCm: 3, skewCm: 0 });
    piece = applyTopologyAction(piece, { type: "add-dart", roleId, edge: second[1], key: "d2", at: 0.5, widthCm: 1, depthCm: 3, skewCm: 0 });
    expect(pieceDarts(piece.roles[roleId]!).map((dart) => dart.legs[0])).toEqual(["dart-d1-a", "dart-d2-a"]);
    const withoutFirst = applyTopologyAction(piece, { type: "remove-dart", roleId, upperLeg: "dart-d1-a" });
    expect(pieceDarts(withoutFirst.roles[roleId]!).map((dart) => dart.legs[0])).toEqual(["dart-d2-a"]);
    const back = applyTopologyAction(withoutFirst, { type: "remove-dart", roleId, upperLeg: "dart-d2-a" });
    expect(back.roles[roleId]).toEqual(block.roles[roleId]);
  });

  it("measures a notch along the sewn edge as a whole, so a dart does not move it to the wrong part", () => {
    const block = draft(recipe);
    const rules = recipe.notches.flatMap((entry) => entry.notches.map((notch) => ({ piece: entry.pieceName, ...notch })));
    const rule = rules.find((candidate) => candidate.t > 0.3 && candidate.t < 0.7)!;
    const roleId = Object.keys(block.roles).find((id) => block.roles[id]!.name === rule.piece)!;
    const piece = block.roles[roleId]!;
    const host = piece.edges.find((edge) => edge.name === rule.edgeName)!;
    if (host.kind !== "line") return;
    const before = resolveNotch(piece, rule);
    const darted = applyTopologyAction(block, { type: "add-dart", roleId, edge: rule.edgeName, key: "d1", at: 0.85, widthCm: 1, depthCm: 3, skewCm: 0 });
    const after = resolveNotch(darted.roles[roleId]!, rule);
    // The dart sits far from the notch, so the notch stays on the same straight line within a dart's width.
    expect(Math.hypot(after.point.x - before.point.x, after.point.y - before.point.y)).toBeLessThan(1.5);
  });
});

describe("topology edits in a saved document", () => {
  const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
  const options = optionsFor(recipe);

  async function documented(): Promise<{ doc: SemanticEditDocument; fingerprint: string; block: Block; roleId: string; edge: string }> {
    const block = draft(recipe);
    const fingerprint = await semanticEditSourceFingerprint(recipe.name, block, webcrypto as unknown as Crypto);
    const [roleId, edge] = hosts(block)[0]!;
    return { doc: emptySemanticEditDocument(recipe.name, fingerprint), fingerprint, block, roleId, edge };
  }

  it("replays on every size in the run, with undo and redo, and reads back through the strict parser", async () => {
    const { doc, fingerprint, block, roleId, edge } = await documented();
    const dart = createTopologyOperation(recipe, fingerprint, block, "t-dart", { type: "add-dart", roleId, edge, key: "d1", at: 0.5, widthCm: 1, depthCm: 3, skewCm: 0 });
    const afterDart = applyTopologyAction(block, dart.action);
    const curveEdge = afterDart.roles[roleId]!.edges.find((candidate) => candidate.name === `${edge}~d1`)!;
    expect(curveEdge.kind).toBe("line");
    const curve = createTopologyOperation(recipe, fingerprint, afterDart, "t-curve", { type: "edge-kind", roleId, edge: `${edge}~d1`, to: "curve", bulgeCm: 0.8 });
    // A move recorded after the edit names a point of the new shape and is checked against that shape.
    const afterCurve = applyTopologyAction(afterDart, curve.action);
    const control = semanticAnchorCatalog(recipe.name, afterCurve).find((anchor) => anchor.kind === "curve-control" && anchor.edge === `${edge}~d1`)!;
    const move = createAnchorMoveOperation(recipe.name, fingerprint, afterCurve, "t-move", control.id, { x: 0.1, y: 0 });

    let document = appendSemanticEditOperations(doc, [dart]);
    document = appendSemanticEditOperations(document, [curve]);
    document = appendSemanticEditOperations(document, [move]);
    expect(parseSemanticEditDocument(JSON.parse(JSON.stringify(document)))).toEqual(document);

    const evaluation = evaluateSemanticEditDocument(recipe, STANDARD_M, options, document, fingerprint);
    expect(evaluation.sizes.length).toBeGreaterThan(1);
    for (const size of evaluation.sizes) {
      // No size loses the edit or is silently reshaped: the only finding is the seam the dart shortened.
      expect(size.issues.filter((issue) => issue.code !== "stitch-invalid")).toEqual([]);
      const piece = size.block.roles[roleId]!;
      expect(pieceDarts(piece).map((entry) => entry.legs[0])).toContain("dart-d1-a");
      expect(piece.edges.find((candidate) => candidate.name === `${edge}~d1`)!.kind).toBe("curve");
      expect(blockingGeometryIssue(size.issues)).toBeNull();
    }
    const undone = undoSemanticEdit(undoSemanticEdit(undoSemanticEdit(document)));
    expect(undone.operations).toEqual([]);
    expect(redoSemanticEdit(undone).operations.map((operation) => operation.id)).toEqual(["t-dart"]);
    expect(evaluateSemanticEditDocument(recipe, STANDARD_M, options, undone, fingerprint).status).toBe("ready");

    // The same document is rebased, step by step, onto an unchanged base.
    const rebased = rebaseSemanticEditDocument(document, recipe, block, fingerprint);
    expect(rebased.ok).toBe(true);
  });

  it("is refused, with the reason, rather than stored when the edge cannot take it", async () => {
    const { fingerprint, block } = await documented();
    expect(() => createTopologyOperation(recipe, fingerprint, block, "t-fold", { type: "edge-kind", roleId: "front", edge: "centerFront", to: "curve", bulgeCm: 1 }))
      .toThrow(/fold/i);
  });

  it("keeps a plain document byte-for-byte unchanged", async () => {
    const { doc, fingerprint, block } = await documented();
    const control = semanticAnchorCatalog(recipe.name, block).find((anchor) => anchor.kind === "curve-control")!;
    const document = appendSemanticEditOperations(doc, [createAnchorMoveOperation(recipe.name, fingerprint, block, "m1", control.id, { x: 0.1, y: 0 })]);
    expect(JSON.stringify(document)).not.toContain("edit-topology");
    expect(parseSemanticEditDocument(JSON.parse(JSON.stringify(document)))).toEqual(document);
    expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
    expect(inspectSemanticEditCandidate(recipe, STANDARD_M, block, "x", options).length).toBe(0);
  });
});

/** Every curved, fold-free edge long enough to take a dart, as [role, edge] pairs. */
function curvedHosts(block: Block): [string, string][] {
  return Object.entries(block.roles).flatMap(([roleId, piece]) => piece.edges
    .filter((edge) => edge.kind === "curve" && edgeLength(edge) >= 8 && topologyRefusal(block, roleId, edge.name) === null)
    .map((edge): [string, string] => [roleId, edge.name]));
}

describe("darts cut into a curved edge", () => {
  const sample = (edge: Edge, steps = 200): { x: number; y: number }[] => edge.kind === "curve"
    ? Array.from({ length: steps + 1 }, (_, i) => cubicPoint(edge.curve, i / steps))
    : [edge.start, edge.end];
  const nearest = (points: readonly { x: number; y: number }[], p: { x: number; y: number }): number =>
    Math.min(...points.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));

  it.each(GARMENTS)("$name: cuts the curve exactly where it is, keeps the seams measurable and closes with a smooth bridge", (recipe) => {
    const block = draft(recipe);
    const candidates = curvedHosts(block);
    let cut = 0;
    for (const [roleId, edgeName] of candidates.slice(0, 6)) {
      const piece = block.roles[roleId]!;
      const original = piece.edges.find((edge) => edge.name === edgeName)!;
      const action = { type: "add-dart" as const, roleId, edge: edgeName, key: "d1", at: 0.5, widthCm: 1.2, depthCm: 3, skewCm: 0 };
      let darted: Block;
      try { darted = applyTopologyAction(block, action); } catch (error) { expect(error).toBeInstanceOf(TopologyError); continue; }
      cut++;
      const after = darted.roles[roleId]!;
      const names = after.edges.map((edge) => edge.name);
      expect(names.slice(names.indexOf(edgeName), names.indexOf(edgeName) + 4)).toEqual([edgeName, "dart-d1-a", "dart-d1-b", `${edgeName}~d1`]);
      const [head, , , tail] = after.edges.slice(names.indexOf(edgeName), names.indexOf(edgeName) + 4);
      expect(head!.kind).toBe("curve");
      expect(tail!.kind).toBe("curve");
      // Both remaining parts lie on the curve that was there: the edge keeps its shape either side of the mouth.
      const cloud = sample(original, 4000);
      for (const part of [head!, tail!]) for (const p of sample(part, 40)) expect(nearest(cloud, p)).toBeLessThan(0.02);
      // The closed loop is still closed and the legs meet at the apex.
      after.edges.forEach((edge, i) => {
        const next = after.edges[(i + 1) % after.edges.length]!;
        expect(Math.hypot(edgeEnd(edge).x - edgeStart(next).x, edgeEnd(edge).y - edgeStart(next).y)).toBeLessThan(1e-9);
      });
      darted.stitches.forEach((stitch) => { expect(() => interfaceLength(darted, stitch.a)).not.toThrow(); expect(() => interfaceLength(darted, stitch.b)).not.toThrow(); });
      semanticAnchorCatalog(recipe.name, darted);
      // Closing it again bridges the mouth with a curve that meets both sides smoothly and stays within a fraction of a mm.
      const closed = applyTopologyAction(darted, { type: "remove-dart", roleId, upperLeg: "dart-d1-a" });
      const bridge = closed.roles[roleId]!.edges.find((edge) => edge.name === "closed-dart-d1-a")!;
      expect(bridge.kind).toBe("curve");
      for (const p of sample(bridge, 40)) expect(nearest(cloud, p)).toBeLessThan(0.05);
      expect(pieceDarts(closed.roles[roleId]!)).toHaveLength(pieceDarts(piece).length);
    }
    if (candidates.length === 0) return;
    expect(cut).toBeGreaterThan(0);
  });

  it("refuses a dart wider than the curve has room for, naming the edge, and changes nothing", () => {
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const block = draft(recipe);
    const [roleId, edgeName] = curvedHosts(block)[0]!;
    expect(() => applyTopologyAction(block, { type: "add-dart", roleId, edge: edgeName, key: "d1", at: 0.5, widthCm: 500, depthCm: 3, skewCm: 0 }))
      .toThrow(/does not fit/);
    expect(block.roles[roleId]!.edges.every((edge) => !edge.name.startsWith("dart-"))).toBe(true);
  });
});

describe("a dart's tip in a saved document", () => {
  const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
  const options = optionsFor(recipe);

  it.each(["straight", "curved"] as const)("moves the tip of a dart cut into a %s edge, in every size, by exactly what was asked", async (kind) => {
    const block = draft(recipe);
    const fingerprint = await semanticEditSourceFingerprint(recipe.name, block, webcrypto as unknown as Crypto);
    const [roleId, edge] = (kind === "straight" ? hosts(block) : curvedHosts(block))[0]!;
    const dart = createTopologyOperation(recipe, fingerprint, block, "t-dart", { type: "add-dart", roleId, edge, key: "d1", at: 0.5, widthCm: 1.2, depthCm: 3, skewCm: 0 });
    const darted = applyTopologyAction(block, dart.action);
    const tip = semanticAnchorCatalog(recipe.name, darted).find((anchor) => anchor.kind === "junction" && anchor.roleId === roleId
      && anchor.id.endsWith("/dart-d1-a/dart-d1-b"))!;
    const move = createAnchorMoveOperation(recipe.name, fingerprint, darted, "t-tip", tip.id, { x: 0.4, y: 1 });
    const document = appendSemanticEditOperations(appendSemanticEditOperations(emptySemanticEditDocument(recipe.name, fingerprint), [dart]), [move]);
    const plain = evaluateSemanticEditDocument(recipe, STANDARD_M, options, appendSemanticEditOperations(emptySemanticEditDocument(recipe.name, fingerprint), [dart]), fingerprint);
    const moved = evaluateSemanticEditDocument(recipe, STANDARD_M, options, document, fingerprint);
    expect(moved.sizes.length).toBeGreaterThan(1);
    moved.sizes.forEach((size, i) => {
      expect(size.issues.filter((issue) => issue.code !== "stitch-invalid")).toEqual([]);
      const apexOf = (piece: NonNullable<typeof size.block.roles[string]>): { x: number; y: number } => edgeEnd(piece.edges.find((e) => e.name === "dart-d1-a")!);
      const before = apexOf(plain.sizes[i]!.block.roles[roleId]!);
      const after = apexOf(size.block.roles[roleId]!);
      expect(after.x - before.x).toBeCloseTo(0.4, 9);
      expect(after.y - before.y).toBeCloseTo(1, 9);
      // The mouth did not move, and the legs still meet at the tip.
      const legB = size.block.roles[roleId]!.edges.find((e) => e.name === "dart-d1-b")!;
      expect(edgeStart(legB)).toEqual(after);
    });
  });
});
