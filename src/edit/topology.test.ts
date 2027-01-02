import { webcrypto } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import * as drafting from "../drafting";
import * as topology from "./topology";
import { GARMENTS, STANDARD_M, edgeEnd, edgeLength, edgeStart, interfaceLength, pieceDarts, stitchChecks, type Edge, type GarmentRecipe, type Piece } from "../drafting";
import { cubicLength, cubicPoint, type CubicBezier, type Point } from "../geometry";
import type { Block } from "../drafting/block";
import {
  appendSemanticEditOperations, blockingGeometryIssue, createAnchorMoveOperation, createTopologyOperation, emptySemanticEditDocument,
  evaluateSemanticEditDocument, inspectSemanticEditCandidate, parseSemanticEditDocument, redoSemanticEdit,
  mergeConcurrentEditOperations, rebaseSemanticEditDocument, replaySemanticEditsForDrafts, requireSemanticEditSize,
  semanticAnchorCatalog, semanticEditSourceFingerprint, undoSemanticEdit, type SemanticEditDocument,
} from "./semantic-edit";
import { outlinePoints } from "../render/allowance";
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
    const ready = evaluateSemanticEditDocument(recipe, STANDARD_M, options, undone, fingerprint);
    expect(ready.status).toBe("ready");
    expect(requireSemanticEditSize(ready, 0)).toEqual(block);
    // A close-dart action names the upper leg, not the original host edge.
    const close = createTopologyOperation(recipe, fingerprint, afterDart, "t-close", { type: "remove-dart", roleId, upperLeg: "dart-d1-a" });
    const closed = appendSemanticEditOperations(appendSemanticEditOperations(doc, [dart]), [close]);
    expect(parseSemanticEditDocument(JSON.parse(JSON.stringify(closed)))).toEqual(closed);
    for (const action of [{ ...close.action, upperLeg: "" }, { ...close.action, roleId: "" }, { ...curve.action, to: "arc" }]) {
      const original = action.type === "edge-kind" ? curve : close;
      expect(parseSemanticEditDocument({ ...doc, operations: [{ ...original, action }] })).toBeNull();
    }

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

it("refuses stale or invalid shape requests without changing the drafted block", () => {
  const block = draft(GARMENTS.find(({ name }) => name === "tee")!);
  const [roleId, edge] = hosts(block)[0]!;
  const bend = { type: "edge-kind", roleId, edge, to: "curve", bulgeCm: 1 } as const;
  const cut = { type: "add-dart", roleId, edge, key: "d1", at: 0.5, widthCm: 1, depthCm: 3, skewCm: 0 } as const;
  const baseline = JSON.stringify(block);
  expect(topologyRefusal(block, roleId, "missing-edge")).toMatch(/not on this piece/);
  expect(() => applyTopologyAction(block, { ...bend, roleId: "missing-piece" })).toThrow(/no "missing-piece" piece/);
  expect(() => applyTopologyAction(block, { ...bend, to: "line" })).toThrow(/already straight/);
  expect(() => applyTopologyAction(block, { ...bend, bulgeCm: NaN })).toThrow(/not a number/);
  expect(() => applyTopologyAction(block, { ...cut, key: "D1" })).toThrow(/lower-case key/);
  expect(() => applyTopologyAction(block, { ...cut, skewCm: Infinity })).toThrow(/not numbers/);
  expect(() => applyTopologyAction(block, { ...cut, depthCm: 0.5 })).toThrow(/depth of at least 1/);
  expect(() => applyTopologyAction(block, { ...cut, widthCm: 0 })).toThrow(/width above 0/);
  expect(() => applyTopologyAction(block, { ...cut, at: 1 })).toThrow(/does not fit/);
  expect(() => applyTopologyAction(block, { type: "remove-dart", roleId, upperLeg: "unavailable" })).toThrow(/not on this piece/);
  expect(JSON.stringify(block)).toBe(baseline);
});

it("retains the new base and the saved edits when a curved host changes or a dart cannot fit another size", async () => {
  const recipe = GARMENTS.find(({ name }) => name === "tee")!;
  const block = draft(recipe);
  const fingerprint = await semanticEditSourceFingerprint(recipe.name, block, webcrypto as unknown as Crypto);
  const [roleId, edge] = hosts(block)[0]!;
  const action = { type: "add-dart", roleId, edge, key: "d1", at: 0.5, widthCm: 1.2, depthCm: 3, skewCm: 0 } as const;
  const empty = emptySemanticEditDocument(recipe.name, fingerprint);
  const cut = createTopologyOperation(recipe, fingerprint, block, "dart", action);
  const bent = applyTopologyAction(block, { type: "edge-kind", roleId, edge, to: "curve", bulgeCm: 1 });
  const shortHost = block.roles[roleId]!;
  const scale = (point: { x: number; y: number }) => ({ x: point.x * 0.01, y: point.y * 0.01 });
  const shorter: Block = { ...block, roles: { ...block.roles, [roleId]: { ...shortHost, edges: shortHost.edges.map((part) =>
    part.kind === "line" ? { ...part, start: scale(part.start), end: scale(part.end) }
      : { ...part, curve: { start: scale(part.curve.start), end: scale(part.curve.end),
        control1: scale(part.curve.control1), control2: scale(part.curve.control2) } }) } } };
  const saved = appendSemanticEditOperations(empty, [cut]);
  const digest = JSON.stringify(saved);
  expect(() => appendSemanticEditOperations(saved, [cut])).toThrow(/conflicts with the current source/);
  expect(() => createTopologyOperation(recipe, fingerprint, block, "", action)).toThrow(/stable ID/);
  expect(() => createTopologyOperation(recipe, "", block, "new", action)).toThrow(/source fingerprint/);
  expect(mergeConcurrentEditOperations([cut], []).issues).toEqual([expect.objectContaining({ code: "target-conflict" })]);
  for (const [input, code, label] of [[bent, "anchor-changed", "Curve"], [shorter, "invalid-operation", "Small"]] as const) {
    const [result] = replaySemanticEditsForDrafts(recipe, saved, fingerprint, [{ label, measurements: STANDARD_M, block: input }]);
    expect(result!.block).toBe(input);
    expect(result!.issues).toContainEqual(expect.objectContaining({ code, sizeLabel: label, operationId: "dart" }));
    const rebase = rebaseSemanticEditDocument(saved, recipe, input, fingerprint);
    expect(rebase.ok).toBe(false);
    expect(rebase.document).toBe(saved);
    expect(rebase.issues).toContainEqual(expect.objectContaining({ code, operationId: "dart" }));
  }
  const malformed = { ...saved, operations: [{ ...cut, sourceFingerprint: "different" }] };
  const [bad] = replaySemanticEditsForDrafts(recipe, malformed, fingerprint, [{ label: "Base", measurements: STANDARD_M, block }]);
  expect(bad!.block).toBe(block);
  expect(bad!.issues).toContainEqual(expect.objectContaining({ code: "invalid-operation", sizeLabel: "Base" }));
  expect(JSON.stringify(saved)).toBe(digest);
});

it("closes a native dart with a straight edge unless its curved neighbours can continue smoothly", () => {
  const block = draft(GARMENTS.find(({ name }) => name === "fitted")!);
  const action = { type: "remove-dart", roleId: "front", upperLeg: "bustDartUpper" } as const;
  const piece = block.roles.front!;
  const count = piece.edges.length;
  const upper = piece.edges.findIndex((edge) => edge.name === "bustDartUpper");
  const beforeAt = (upper - 1 + count) % count;
  const afterAt = (upper + 2) % count;
  const mouth1 = edgeStart(piece.edges[upper]!);
  const mouth2 = edgeEnd(piece.edges[(upper + 1) % count]!);
  const closedEdge = (after: Block): Edge => applyTopologyAction(after, action).roles.front!.edges.find((edge) => edge.name === "closed-bustDartUpper")!;
  const straight = closedEdge(block);
  expect(straight.kind).toBe("line");
  expect([edgeStart(straight), edgeEnd(straight)]).toEqual([mouth1, mouth2]);
  const along = (edge: Edge, fraction: number): Point => ({
    x: edgeStart(edge).x + (edgeEnd(edge).x - edgeStart(edge).x) * fraction, y: edgeStart(edge).y + (edgeEnd(edge).y - edgeStart(edge).y) * fraction,
  });
  const curved = (edge: Edge, control1: Point, control2: Point): Edge => ({ kind: "curve", name: edge.name, curve: { start: edgeStart(edge), end: edgeEnd(edge), control1, control2 } });
  const around = (leaving: Point): Block => ({ ...block, roles: { ...block.roles, front: { ...piece, edges: piece.edges.map((edge, index) =>
    index === beforeAt ? curved(edge, along(edge, 0.3), leaving)
      : index === afterAt ? curved(edge, along(edge, 0.3), along(edge, 0.7)) : edge) } } });
  // A tangent handle sitting on the mouth gives no direction to continue, so the mouth closes with a straight edge.
  expect(closedEdge(around(mouth1)).kind).toBe("line");
  const smooth = closedEdge(around(along(piece.edges[beforeAt]!, 0.7)));
  expect(smooth.kind).toBe("curve");
  expect([edgeStart(smooth), edgeEnd(smooth)]).toEqual([mouth1, mouth2]);
});

it("bows an edge of a clockwise piece outward, not into the piece", () => {
  const block = draft(GARMENTS.find(({ name }) => name === "trouser")!);
  const area = (piece: Piece): number => Math.abs(outlinePoints(piece).reduce((sum, a, index, all) => {
    const b = all[(index + 1) % all.length]!;
    return sum + (a.x * b.y - b.x * a.y);
  }, 0) / 2);
  const piece = block.roles.frontRight!;
  const edges = hosts(block).filter(([roleId]) => roleId === "frontRight");
  expect(edges.length).toBeGreaterThan(0);
  for (const [roleId, edge] of edges) {
    const bent = applyTopologyAction(block, { type: "edge-kind", roleId, edge, to: "curve", bulgeCm: 1 });
    expect(area(bent.roles[roleId]!)).toBeGreaterThan(area(piece) + 1);
  }
});

it("removes one of several darts and keeps the others, in the order they were cut", () => {
  let block = draft(GARMENTS.find(({ name }) => name === "tee")!);
  const roleId = hosts(block)[0]![0];
  for (const key of ["d1", "d2", "d3"]) {
    const edge = hosts(block).find(([role]) => role === roleId)![1];
    block = applyTopologyAction(block, { type: "add-dart", roleId, edge, key, at: 0.5, widthCm: 1, depthCm: 3, skewCm: 0 });
  }
  expect(pieceDarts(block.roles[roleId]!).map((dart) => dart.legs[0])).toEqual(["dart-d1-a", "dart-d2-a", "dart-d3-a"]);
  const fewer = applyTopologyAction(block, { type: "remove-dart", roleId, upperLeg: "dart-d1-a" });
  expect(pieceDarts(fewer.roles[roleId]!).map((dart) => dart.legs[0])).toEqual(["dart-d2-a", "dart-d3-a"]);
  expect(fewer.roles[roleId]!.extraDarts).toHaveLength(1);
  const last = applyTopologyAction(fewer, { type: "remove-dart", roleId, upperLeg: "dart-d2-a" });
  expect(pieceDarts(last.roles[roleId]!).map((dart) => dart.legs[0])).toEqual(["dart-d3-a"]);
  expect(last.roles[roleId]!.extraDarts).toBeUndefined();
});

describe("a dart on an unusual curved edge", () => {
  const recipe = GARMENTS.find(({ name }) => name === "skirt")!;
  const hostWith = (curve: CubicBezier): { block: Block; roleId: string } => {
    const block = draft(recipe);
    const roleId = "front";
    const piece = block.roles[roleId]!;
    const edges = piece.edges.map((edge): Edge => edge.name === "hem" ? { kind: "curve", name: "hem", curve } : edge);
    return { block: { ...block, roles: { ...block.roles, [roleId]: { ...piece, edges } } }, roleId };
  };

  it("sits a dart at the very far end of an edge longer than a metre, inside the last stretch of its walk", () => {
    const long: CubicBezier = { start: { x: 0, y: 0 }, control1: { x: 100, y: 5 }, control2: { x: 200, y: -5 }, end: { x: 300, y: 0 } };
    const { block, roleId } = hostWith(long);
    const darted = applyTopologyAction(block, { type: "add-dart", roleId, edge: "hem", key: "d1", at: 0.9975, widthCm: 0.2, depthCm: 2, skewCm: 0 });
    const names = darted.roles[roleId]!.edges.map((edge) => edge.name);
    expect(names.slice(names.indexOf("hem"), names.indexOf("hem") + 4)).toEqual(["hem", "dart-d1-a", "dart-d1-b", "hem~d1"]);
    const [toMouth, , , fromMouth] = darted.roles[roleId]!.edges.slice(names.indexOf("hem"), names.indexOf("hem") + 4);
    const whole = cubicLength(long, 256);
    expect(edgeLength(toMouth!)).toBeCloseTo(0.9975 * whole - 0.1, 1);
    expect(edgeLength(fromMouth!)).toBeCloseTo(whole - (0.9975 * whole + 0.1), 1);
    expect(fromMouth!.kind).toBe("curve");
  });

  it("keeps a dart finite where the curve doubles back on itself, so its direction is undefined", () => {
    const { block, roleId } = hostWith({ start: { x: 0, y: 0 }, control1: { x: 10, y: 10 }, control2: { x: 10, y: 10 }, end: { x: 0, y: 0 } });
    const darted = applyTopologyAction(block, { type: "add-dart", roleId, edge: "hem", key: "d1", at: 0.5, widthCm: 1, depthCm: 2, skewCm: 1 });
    const points = darted.roles[roleId]!.edges.flatMap((edge) => [edgeStart(edge), edgeEnd(edge)]);
    expect(points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    expect(pieceDarts(darted.roles[roleId]!).map((dart) => dart.legs[0])).toEqual(["dart-d1-a"]);
  });
});

it("reports a saved shape change whose piece or edge is gone from the new pattern, and one that sits beside a moved point", async () => {
  const recipe = GARMENTS.find(({ name }) => name === "tee")!;
  const block = draft(recipe);
  const fingerprint = await semanticEditSourceFingerprint(recipe.name, block, webcrypto as unknown as Crypto);
  const [roleId, edge] = hosts(block)[0]!;
  const cut = createTopologyOperation(recipe, fingerprint, block, "dart", { type: "add-dart", roleId, edge, key: "d1", at: 0.5, widthCm: 1.2, depthCm: 3, skewCm: 0 });
  const saved = appendSemanticEditOperations(emptySemanticEditDocument(recipe.name, fingerprint), [cut]);
  const piece = block.roles[roleId]!;
  const withoutPiece: Block = { ...block, roles: Object.fromEntries(Object.entries(block.roles).filter(([id]) => id !== roleId)) };
  const withoutEdge: Block = { ...block, roles: { ...block.roles, [roleId]: { ...piece, edges: piece.edges.map((part) => part.name === edge ? { ...part, name: "renamed" } : part) } } };
  for (const changed of [withoutPiece, withoutEdge]) {
    const [result] = replaySemanticEditsForDrafts(recipe, saved, fingerprint, [{ label: "Base", measurements: STANDARD_M, block: changed }]);
    expect(result!.block).toBe(changed);
    expect(result!.issues).toContainEqual(expect.objectContaining({ code: "anchor-changed", operationId: "dart", sizeLabel: "Base" }));
  }
  // A dart and the move of its tip rebase together, step by step, onto an unchanged base.
  const darted = applyTopologyAction(block, cut.action);
  const tip = semanticAnchorCatalog(recipe.name, darted).find((anchor) => anchor.id.endsWith("/dart-d1-a/dart-d1-b"))!;
  const moved = appendSemanticEditOperations(saved, [createAnchorMoveOperation(recipe.name, fingerprint, darted, "tip", tip.id, { x: 0.4, y: 1 })]);
  const rebased = rebaseSemanticEditDocument(moved, recipe, block, fingerprint);
  expect(rebased.issues).toEqual([]);
  expect(rebased.ok).toBe(true);
  expect(rebased.document.operations.map((operation) => operation.id)).toEqual(["dart", "tip"]);
});

it("reports a moved point that is gone, or means something else, in the new pattern after a shape change it follows", async () => {
  const recipe = GARMENTS.find(({ name }) => name === "tee")!;
  const block = draft(recipe);
  const fingerprint = await semanticEditSourceFingerprint(recipe.name, block, webcrypto as unknown as Crypto);
  const [roleId, edge] = hosts(block).find(([role]) => role !== "sleeve")!;
  const cut = createTopologyOperation(recipe, fingerprint, block, "dart", { type: "add-dart", roleId, edge, key: "d1", at: 0.5, widthCm: 1.2, depthCm: 3, skewCm: 0 });
  const darted = applyTopologyAction(block, cut.action);
  const sleeveAnchor = semanticAnchorCatalog(recipe.name, darted).find((anchor) => anchor.roleId === "sleeve")!;
  const saved = appendSemanticEditOperations(appendSemanticEditOperations(emptySemanticEditDocument(recipe.name, fingerprint), [cut]),
    [createAnchorMoveOperation(recipe.name, fingerprint, darted, "sleeve-move", sleeveAnchor.id, { x: 0.2, y: 0 })]);
  const withoutSleeve: Block = { ...block, roles: Object.fromEntries(Object.entries(block.roles).filter(([id]) => id !== "sleeve")) };
  const missing = rebaseSemanticEditDocument(saved, recipe, withoutSleeve, fingerprint);
  expect(missing.ok).toBe(false);
  expect(missing.issues).toContainEqual(expect.objectContaining({ code: "anchor-missing", operationId: "sleeve-move", anchorId: sleeveAnchor.id }));
  const renamed: Block = { ...block, roles: { ...block.roles, sleeve: { ...block.roles.sleeve!, name: "renamed sleeve" } } };
  const changed = rebaseSemanticEditDocument(saved, recipe, renamed, fingerprint);
  expect(changed.ok).toBe(false);
  expect(changed.issues).toContainEqual(expect.objectContaining({ code: "anchor-changed", operationId: "sleeve-move", anchorId: sleeveAnchor.id }));
  expect(changed.document).toBe(saved);
});

it("says why a shape change cannot be made: an edge already that kind, with no length, or a dart whose legs have come apart", () => {
  const block = draft(GARMENTS.find(({ name }) => name === "tee")!);
  const [roleId, edge] = hosts(block)[0]!;
  expect(() => applyTopologyAction(block, { type: "edge-kind", roleId, edge, to: "line", bulgeCm: 0 }))
    .toThrow(new TopologyError(`The ${edge.replace(/([A-Z])/g, " $1").toLowerCase()} edge is already straight.`));
  const curved = applyTopologyAction(block, { type: "edge-kind", roleId, edge, to: "curve", bulgeCm: 1 });
  expect(() => applyTopologyAction(curved, { type: "edge-kind", roleId, edge, to: "curve", bulgeCm: 2 })).toThrow(/edge is already curved\.$/);
  const piece = block.roles[roleId]!;
  const found = piece.edges.find((candidate) => candidate.name === edge)!;
  const flat: Block = { ...block, roles: { ...block.roles, [roleId]: { ...piece, edges: piece.edges.map((candidate) => candidate === found
    ? { kind: "line" as const, name: candidate.name, start: edgeStart(candidate), end: edgeStart(candidate) } : candidate) } } };
  expect(() => applyTopologyAction(flat, { type: "edge-kind", roleId, edge, to: "curve", bulgeCm: 1 })).toThrow("This edge has no length to curve.");
  const darted = applyTopologyAction(block, { type: "add-dart", roleId, edge, key: "d1", at: 0.5, widthCm: 1.2, depthCm: 3, skewCm: 0 });
  const cut = darted.roles[roleId]!;
  const upper = cut.edges.findIndex((candidate) => candidate.name === "dart-d1-a");
  const apart: Block = { ...darted, roles: { ...darted.roles, [roleId]: { ...cut, edges: cut.edges.map((candidate, index) => index === (upper + 1) % cut.edges.length
    ? { ...candidate, name: "moved-apart" } : candidate) } } };
  expect(() => applyTopologyAction(apart, { type: "remove-dart", roleId, upperLeg: "dart-d1-a" })).toThrow("The dart's two legs are no longer side by side.");
  expect(topologyRefusal(block, "missing-piece", edge)).toBe('This garment has no "missing-piece" piece.');
});

it("refuses to offer a shape change after an unexpected dart lookup failure", () => {
  const block = draft(GARMENTS.find(({ name }) => name === "tee")!);
  const [roleId, edge] = hosts(block)[0]!;
  const before = structuredClone(block);
  const lookup = vi.spyOn(drafting, "pieceDarts");
  try {
    lookup.mockImplementationOnce(() => { throw null; });
    expect(topologyRefusal(block, roleId, edge)).toBe("This edge cannot be changed.");
    lookup.mockImplementationOnce(() => { throw "Dart data could not be read"; });
    expect(() => applyTopologyAction(block, { type: "add-dart", roleId, edge, key: "d1",
      at: 0.5, widthCm: 1, depthCm: 3, skewCm: 0 })).toThrow("This edge cannot be changed.");
    expect(block).toEqual(before);
    expect(topologyRefusal(block, roleId, edge)).toBeNull();
    expect(topologyRefusal(block, roleId, "lost-edge")).toMatch(/not on this piece/);
  } finally {
    lookup.mockRestore();
  }
});

it("keeps malformed host geometry out of shape changes", () => {
  const block = draft(GARMENTS.find(({ name }) => name === "tee")!);
  const [roleId, edge] = hosts(block)[0]!;
  const curved = applyTopologyAction(block, { type: "edge-kind", roleId, edge, to: "curve", bulgeCm: 1 });
  const piece = curved.roles[roleId]!;
  const edges = piece.edges.map((part) => part.name === edge && part.kind === "curve" ? {
    ...part, curve: { ...part.curve, control1: { ...part.curve.control1, x: NaN }, end: { x: Infinity, y: 0 } },
  } : part);
  const malformed = { ...curved, roles: { ...curved.roles, [roleId]: { ...piece, edges } } };
  const before = structuredClone(malformed);
  expect(() => applyTopologyAction(malformed, { type: "add-dart", roleId, edge, key: "d1",
    at: 0.5, widthCm: 1, depthCm: 3, skewCm: 0 })).toThrow("cannot be measured for a dart");
  expect(() => applyTopologyAction(malformed, { type: "edge-kind", roleId, edge, to: "line", bulgeCm: 0 }))
    .toThrow("cannot be measured to change its shape");
  expect(malformed).toEqual(before);
});

it("keeps size replay and saved history intact if applying a genuine shape change throws unexpectedly", async () => {
  const recipe = GARMENTS.find(({ name }) => name === "tee")!;
  const block = draft(recipe);
  const fingerprint = await semanticEditSourceFingerprint(recipe.name, block, webcrypto as unknown as Crypto);
  const [roleId, edge] = hosts(block)[0]!;
  const cut = createTopologyOperation(recipe, fingerprint, block, "dart", { type: "add-dart", roleId, edge, key: "d1",
    at: 0.5, widthCm: 1.2, depthCm: 3, skewCm: 0 });
  const saved = appendSemanticEditOperations(emptySemanticEditDocument(recipe.name, fingerprint), [cut]);
  const copy = structuredClone(saved);
  const apply = vi.spyOn(topology, "applyTopologyAction");
  try {
    apply.mockImplementationOnce(() => { throw "Unexpected geometry failure"; });
    const [result] = replaySemanticEditsForDrafts(recipe, saved, fingerprint, [{ label: "Base", measurements: STANDARD_M, block }]);
    expect(result!.block).toBe(block);
    expect(result!.issues).toContainEqual(expect.objectContaining({
      code: "invalid-operation", operationId: "dart", sizeLabel: "Base", message: "Size Base: A shape change could not be applied.",
    }));
    apply.mockImplementationOnce(() => { throw new Error("Unexpected geometry failure"); });
    const refused = rebaseSemanticEditDocument(saved, recipe, block, fingerprint);
    expect(refused.ok).toBe(false);
    expect(refused.issues).toContainEqual(expect.objectContaining({
      code: "invalid-operation", operationId: "dart", message: "A shape change cannot be applied to the new pattern.",
    }));
    expect(refused.document).toBe(saved);
    expect(saved).toEqual(copy);
    apply.mockImplementationOnce(() => { throw new TopologyError("There is no room for the dart."); });
    expect(rebaseSemanticEditDocument(saved, recipe, block, fingerprint).issues[0]?.message).toBe("There is no room for the dart.");
    expect(rebaseSemanticEditDocument(saved, recipe, block, fingerprint).ok).toBe(true);
  } finally {
    apply.mockRestore();
  }
});
