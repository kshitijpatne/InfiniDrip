import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M, type Piece } from "../drafting";
import type { Block } from "../drafting/block";
import { applyTopologyAction } from "../edit/topology";
import { nextDartKey, topologyPanelMarkup } from "./topology-panel";

const tee = GARMENTS.find((recipe) => recipe.name === "tee")!;
const block: Block = tee.draft(STANDARD_M, Object.fromEntries((tee.options ?? [])
  .filter((option) => !option.optional && option.appliesToStarterEntryId === undefined)
  .map((option) => [option.id, option.defaultValue])));
const roleId = Object.keys(block.roles)[0]!;

describe("the shape panel for one piece", () => {
  it("offers the first dart number not yet used on the piece, and keeps the last one when every number is taken", () => {
    const named = (names: string[]): Piece => ({ ...block.roles[roleId]!, edges: names.map((name) => ({ ...block.roles[roleId]!.edges[0]!, name })) });
    expect(nextDartKey(named(["hem", "side"]))).toBe("d1");
    expect(nextDartKey(named(["dart-d1-a", "dart-d2-a"]))).toBe("d3");
    expect(nextDartKey(named(["dart-d1-a", "dart-d3-a"]))).toBe("d2");
    const every = Array.from({ length: 99 }, (_, index) => `dart-d${index + 1}-a`);
    expect(nextDartKey(named(every))).toBe("d99");
  });

  it("draws nothing for a piece the pattern does not have", () => {
    expect(topologyPanelMarkup({ block, roleId: "no-such-piece", canEdit: true })).toBe("");
  });

  it("says when no edge can take a dart, and offers the form again once one can", () => {
    const piece = block.roles[roleId]!;
    const bare: Block = { ...block, roles: { ...block.roles, [roleId]: { ...piece, edges: [] } } };
    const none = topologyPanelMarkup({ block: bare, roleId, canEdit: true });
    expect(none).toContain("No edge on this piece can take a dart.");
    expect(none).not.toContain("id=\"dart-add\"");
    const some = topologyPanelMarkup({ block, roleId, canEdit: true });
    expect(some).not.toContain("No edge on this piece can take a dart.");
    expect(some).toContain("id=\"dart-add\"");
  });

  it("lists a dart's own edges only as part of the dart, so they cannot be reshaped on their own", () => {
    const host = block.roles[roleId]!.edges.find((edge) => edge.kind === "line")!;
    const darted = applyTopologyAction(block, { type: "add-dart", roleId, edge: host.name, key: "d1", at: 0.5, widthCm: 1.2, depthCm: 3, skewCm: 0 });
    const markup = topologyPanelMarkup({ block: darted, roleId, canEdit: true });
    expect(markup).not.toContain("data-topology-edge=\"dart-d1-a\"");
    expect(nextDartKey(darted.roles[roleId]!)).toBe("d2");
  });
});
