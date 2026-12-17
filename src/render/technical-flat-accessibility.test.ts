// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import axe from "axe-core";
import { TECHNICAL_FLAT_SCHEMA_VERSION, type TechnicalFlatView } from "./technical-flat";
import { renderTechnicalFlatSvg } from "./technical-flat-svg";

afterEach(() => { document.body.replaceChildren(); });

it("gives named flat layers semantic roles that support their accessible names", async () => {
  const view: TechnicalFlatView = {
    schemaVersion: TECHNICAL_FLAT_SCHEMA_VERSION, viewId: "tee-front", revisionId: "revision-1",
    recipeId: "tee", kind: "FRONT_FLAT", units: "cm", notices: [],
    primitives: [{
      kind: "path", id: "front", layer: "GARMENT_SILHOUETTE", feature: "silhouette",
      source: { sourceClass: "PATTERN_DERIVED", sourceId: "pattern:tee:role:front", revisionId: "revision-1" },
      commands: [
        { op: "move", point: { x: 0, y: 0 } }, { op: "line", point: { x: 10, y: 0 } },
        { op: "line", point: { x: 10, y: 20 } }, { op: "close" },
      ],
    }],
  };
  const rendered = renderTechnicalFlatSvg(view, { measureText: (text, size) => ({
    widthCm: text.length * size * 0.35, ascentCm: size * 0.7, descentCm: size * 0.2,
  }) });
  expect(rendered.issues).toEqual([]);
  expect(rendered.svg).not.toBeNull();
  document.body.innerHTML = rendered.svg!;
  const layers = [...document.querySelectorAll("g[data-layer-group][aria-label]")];
  expect(layers.length).toBeGreaterThan(0);
  const result = await axe.run(document.body, { runOnly: { type: "rule", values: ["aria-prohibited-attr", "aria-allowed-attr", "aria-roles"] } });
  expect(result.violations).toEqual([]);
  expect(layers.every((layer) => layer.getAttribute("role") === "group")).toBe(true);
});
