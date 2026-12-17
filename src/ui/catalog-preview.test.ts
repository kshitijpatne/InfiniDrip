// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GARMENTS,
  STANDARD_M,
  TANK,
  TANK_N05_ENTRY_ID,
  TANK_N05_PROFILE_ROUTE_KEY,
  TANK_N06_ENTRY_ID,
  TANK_N06_PROFILE_ROUTE_KEY,
  TANK_N08_ENTRY_ID,
  TANK_N08_PROFILE_ROUTE_KEY,
  TEE,
} from "../drafting";
import { BLUEPRINT } from "../render/theme";
import type { CanvasPalette } from "../render/canvas";
import { STARTER_REGISTRY, starterEntryById, starterRouteOptions, type StarterEntry } from "./starter-registry";
import {
  CATALOG_PREVIEW_CAPTION,
  CATALOG_PREVIEW_UNAVAILABLE,
  catalogPreviewMarkup,
  type CatalogPreviewRequest,
} from "./catalog-preview";
import { UI_CANVAS_DARK, UI_CANVAS_LIGHT } from "./ui-theme";

// Ink and wine on paper, the catalog's approved screen roles.
const PAPER: CanvasPalette = {
  background: "#fbf8f3",
  grid: "#efe7dc",
  gridStrong: "#e2d6c6",
  line: "#221b18",
  lineActive: "#7b1e2c",
  fill: "rgba(34,27,24,0.04)",
  fillActive: "rgba(123,30,44,0.10)",
  cloth: "rgba(34,27,24,0.08)",
  marker: "#7b1e2c",
  label: "#5c4f47",
  patternHeading: "#221b18",
  patternLabel: "#7b1e2c",
  patternInstruction: "#5c4f47",
};

const preview = (request: Omit<CatalogPreviewRequest, "palette">): string =>
  catalogPreviewMarkup({ palette: PAPER, ...request });

function parse(markup: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = markup;
  return host.firstElementChild as HTMLElement;
}

const entry = (entryId: string): StarterEntry => starterEntryById(entryId)!;
const entryPreview = (starter: StarterEntry, withEntryId = true): string =>
  preview({
    recipeId: starter.recipeId,
    configuration: starter.configuration,
    teeConstruction: starter.teeConstruction,
    starterEntryId: withEntryId ? starter.entryId : undefined,
  });
function svgElement(markup: string): SVGSVGElement {
  const image = parse(markup).querySelector("img")!;
  const decoded = decodeURIComponent(image.getAttribute("src")!.split(",").slice(1).join(","));
  const host = document.createElement("div");
  host.innerHTML = decoded;
  return host.querySelector("svg")!;
}
const svgOf = (markup: string): string => svgElement(markup).outerHTML;

afterEach(() => vi.restoreAllMocks());

describe("catalog pattern preview", () => {
  it("draws the tee's actual pattern as a hidden, focus-free thumbnail in the supplied palette", () => {
    const markup = preview({ recipeId: "tee" });
    const root = parse(markup);

    expect(root.getAttribute("aria-hidden")).toBe("true");
    expect(root.dataset.catalogPreviewState).toBe("ready");
    expect(root.dataset.catalogPreviewRecipe).toBe("tee");
    expect(root.querySelector(".catalog-preview__caption")!.textContent).toBe(CATALOG_PREVIEW_CAPTION);
    expect(CATALOG_PREVIEW_CAPTION).toBe("Pattern preview");
    const image = root.querySelector(".catalog-preview__graphic img")!;
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(image.getAttribute("decoding")).toBe("async");
    expect(image.getAttribute("alt")).toBe("");
    expect(root.querySelector("svg")).toBeNull();
    const svg = svgElement(markup);
    expect(svg.getAttribute("focusable")).toBe("false");
    expect(svg.querySelectorAll("path").length).toBeGreaterThan(0);
    // No text inside the drawing: piece names would be illegible at thumbnail size.
    expect(svg.querySelectorAll("text")).toHaveLength(0);
    expect(root.querySelectorAll("[id], [tabindex], a, button, input, select, textarea")).toHaveLength(0);
    expect(svg.outerHTML).toContain(PAPER.background);
    expect(svg.outerHTML).toContain(PAPER.line);
    expect(svg.outerHTML).not.toContain(BLUEPRINT.background);
    // No piece is singled out in a catalog thumbnail (the renderer's active outline is 2 wide).
    expect(svg.querySelectorAll('path[stroke-width="2"]')).toHaveLength(0);
    expect(svg.querySelectorAll(':scope > line[stroke-width="1"]')).toHaveLength(0);
    expect(svg.querySelectorAll(':scope > line[stroke-width="1.4"]')).toHaveLength(2);
  });

  it("distinguishes Tee constructions and garment families with their real drafts", () => {
    const setIn = svgOf(preview({ recipeId: "tee" }));
    const raglan = svgOf(preview({ recipeId: "tee", teeConstruction: "raglan" }));
    const fitted = svgOf(preview({ recipeId: "fitted" }));
    const trouser = svgOf(preview({ recipeId: "trouser" }));
    const hoodie = svgOf(preview({ recipeId: "hoodie" }));

    expect(new Set([setIn, raglan, fitted, trouser, hoodie]).size).toBe(5);
    // Raglan is a Tee construction, so it keeps the stable Tee identity.
    expect(parse(preview({ recipeId: "tee", teeConstruction: "raglan" })).dataset.catalogPreviewRecipe).toBe("tee");
    // A construction only applies to the Tee root.
    expect(svgOf(preview({ recipeId: "fitted", teeConstruction: "raglan" }))).toBe(fitted);
  });

  it("previews every registered recipe from software defaults", () => {
    for (const garment of GARMENTS) {
      const root = parse(preview({ recipeId: garment.name }));
      expect(root.dataset.catalogPreviewState, garment.name).toBe("ready");
      expect(root.dataset.catalogPreviewRecipe).toBe(garment.name);
    }
  });

  it("previews every starter entry from its own configuration, including tank profile routes", () => {
    for (const starter of STARTER_REGISTRY.entries) {
      expect(parse(entryPreview(starter)).dataset.catalogPreviewState, starter.entryId).toBe("ready");
    }
    // The configured inputs reach the draft: a starter differs from plain defaults.
    const vNeck = entry(TANK_N05_ENTRY_ID);
    expect(svgOf(entryPreview(vNeck))).not.toBe(svgOf(preview({ recipeId: "tank" })));
    // The entry id selects the tank's own profile and entry-scoped options, as in the studio.
    expect(svgOf(entryPreview(vNeck))).not.toBe(svgOf(entryPreview(vNeck, false)));
    const shelfLined = entry(TANK_N08_ENTRY_ID);
    expect(svgOf(entryPreview(shelfLined))).not.toBe(svgOf(entryPreview(shelfLined, false)));
  });

  it("adds the studio's tank profile routes only for their starter entries", () => {
    const options = { strapWidth: 8 };
    expect(starterRouteOptions(TEE, options, "Classic tee", TANK_N05_ENTRY_ID)).toBe(options);
    expect(starterRouteOptions(TANK, options, "Classic tank", TANK_N05_ENTRY_ID))
      .toEqual({ ...options, [TANK_N05_PROFILE_ROUTE_KEY]: 1 });
    expect(starterRouteOptions(TANK, options, "Classic tank", TANK_N08_ENTRY_ID))
      .toEqual({ ...options, [TANK_N08_PROFILE_ROUTE_KEY]: 1 });
    expect(starterRouteOptions(TANK, options, "Crop tank", TANK_N06_ENTRY_ID))
      .toEqual({ ...options, [TANK_N06_PROFILE_ROUTE_KEY]: 1 });
    expect(starterRouteOptions(TANK, options, "Classic tank", TANK_N06_ENTRY_ID)).toBe(options);
    expect(starterRouteOptions(TANK, options, "Classic tank")).toBe(options);
  });

  it("states the preview is unavailable for unknown recipes instead of falling back to the tee", () => {
    for (const recipeId of ["", "cardigan", "TEE", "__proto__"]) {
      const root = parse(preview({ recipeId }));
      expect(root.dataset.catalogPreviewState, recipeId).toBe("unavailable");
      expect(root.getAttribute("aria-hidden")).toBe("true");
      expect(root.textContent).toBe(CATALOG_PREVIEW_UNAVAILABLE);
      expect(root.querySelector("svg")).toBeNull();
      expect(root.dataset.catalogPreviewRecipe).toBeUndefined();
    }
  });

  it("rejects malformed or out-of-range configurations rather than clamping them", () => {
    const base = entry("tee-classic-custom-v1").configuration;
    const malformed: unknown[] = [
      null,
      [],
      "Classic tee",
      { ...base, targetStyle: 7 },
      { ...base, targetStyle: "Crop tank" },
      { ...base, measurements: null },
      { ...base, measurements: { chest: Number.NaN } },
      { ...base, measurements: { chest: "100" } },
      { ...base, measurements: { wingspan: 180 } },
      { ...base, options: [] as unknown },
      { ...base, options: { chestEase: Number.POSITIVE_INFINITY } },
      { ...base, options: { chestEase: 500 } },
      { ...base, options: { chestEase: -1 } },
    ];
    for (const configuration of malformed) {
      const markup = preview({ recipeId: "tee", configuration: configuration as StarterEntry["configuration"] });
      expect(parse(markup).dataset.catalogPreviewState, JSON.stringify(configuration)).toBe("unavailable");
    }
    // Keys the recipe does not declare are left to the option resolver, as in the studio.
    const extra = { ...base, options: { ...base.options, notATeeOption: 3 } };
    expect(parse(preview({ recipeId: "tee", configuration: extra })).dataset.catalogPreviewState).toBe("ready");
    // A recipe with no design controls still drafts its configured measurements.
    const skirt = { targetStyle: "Mini skirt", measurements: { waist: 70 }, options: {} };
    const skirtPreview = preview({ recipeId: "skirt", configuration: skirt });
    expect(parse(skirtPreview).dataset.catalogPreviewState).toBe("ready");
    expect(svgOf(skirtPreview)).not.toBe(svgOf(preview({ recipeId: "skirt" })));
  });

  it("states unavailable when a fail-closed recipe review withholds its block", () => {
    const configuration = {
      targetStyle: GARMENTS.find((garment) => garment.name === "jeans")!.styles[0].name,
      measurements: { waist: 300 },
      options: {},
    };
    expect(parse(preview({ recipeId: "jeans", configuration })).dataset.catalogPreviewState).toBe("unavailable");
  });

  it("never throws from a draft failure so the catalog still mounts", () => {
    vi.spyOn(TEE, "draft").mockImplementation(() => {
      throw new RangeError("draft failed");
    });
    expect(parse(preview({ recipeId: "tee" })).dataset.catalogPreviewState).toBe("unavailable");
  });

  it("leaves the shared defaults untouched", () => {
    const before = structuredClone(STANDARD_M);
    const starter = entry("tee-classic-custom-v1");
    const configuration = structuredClone(starter.configuration);
    entryPreview(starter);
    preview({ recipeId: "hoodie" });
    expect(STANDARD_M).toEqual(before);
    expect(starter.configuration).toEqual(configuration);
  });
});

describe("catalog preview screen themes", () => {
  it("draws the same pattern on the Light and Warm Dark canvases", () => {
    const light = svgOf(catalogPreviewMarkup({ recipeId: "tee", palette: UI_CANVAS_LIGHT }));
    const dark = svgOf(catalogPreviewMarkup({ recipeId: "tee", palette: UI_CANVAS_DARK }));
    expect(light).toContain(UI_CANVAS_LIGHT.background);
    expect(dark).toContain(UI_CANVAS_DARK.background);
    expect(dark).not.toContain(UI_CANVAS_LIGHT.background);
    const geometry = (svg: string): string => svg.replace(/#[0-9a-f]{6}/gi, "COLOR");
    expect(geometry(dark)).toBe(geometry(light));
  });
});
