// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { GARMENTS, STANDARD_M, defaultGarmentOptions } from "../drafting";
import { TECHNICAL_FLAT_SCHEMA_VERSION, type TechnicalFlatPrimitive, type TechnicalFlatView } from "../render/technical-flat";
import { compileTechnicalFlatLiveView } from "../render/technical-flat-live";
import { renderTechnicalFlatSvg } from "../render/technical-flat-svg";
import { flatReadingMarkup, mountFlatReading, type FlatReading } from "./flat-reading";

const handles: FlatReading[] = [];
afterEach(() => {
  handles.splice(0).forEach((handle) => handle.dispose());
  document.body.innerHTML = "";
});

const revisionId = "rev-1227";
const src = (sourceId: string) => ({ sourceClass: "PATTERN_DERIVED" as const, sourceId, revisionId });
const point = { x: 1, y: 1 };
const callout = (id: string, text: string, anchor: string, key?: string): TechnicalFlatPrimitive => ({
  kind: "callout", id, layer: "CALLOUT", feature: "pom", source: src(`pom:${id}`), text,
  anchor: { primitiveId: anchor, point }, labelAt: point,
  ...(key === undefined ? {} : { presentation: { kind: "keyed-marker-schedule" as const, key, markerRadiusCm: 0.3 } }),
});

const primitives: TechnicalFlatPrimitive[] = [
  { kind: "path", id: "hem", layer: "SEAM", feature: "seam", source: src("pattern:hem"), commands: [{ op: "move", point }] },
  { kind: "path", id: "fold", layer: "CONSTRUCTION", feature: "seam", source: src("pattern:fold"), commands: [{ op: "move", point }],
    patternMark: { kind: "foldLine", name: "internal-fold-name", label: "Fold line" } },
  callout("c-hem", "Hem width", "hem"),
  callout("c-chest", "Chest width", "chest-edge", "A"),
  callout("c-body-1", "Body length", "side-edge", "B"),
  callout("c-body-2", "Body length", "back-edge", "B"),
  callout("c-chest", "Chest width duplicate", "chest-edge", "A"),
  callout("c-blank-key", "Sleeve opening", "cuff", " "),
  callout("c-empty", "   ", "hem"),
  { kind: "text", id: "t-care", layer: "ANNOTATION", feature: "annotation", source: src("note:care"), at: point, text: "Topstitch 0.6 cm" },
  { kind: "mark", id: "m-button", layer: "CLOSURE", feature: "closure", source: src("mark:button"), markKind: "button",
    markName: "internal-button-name", at: point, label: "Button" },
  { kind: "mark", id: "m-unlabelled", layer: "CLOSURE", feature: "closure", source: src("mark:hole"), markKind: "buttonhole",
    markName: "internal-hole", at: point },
  { kind: "artwork", id: "art-1", layer: "ARTWORK", feature: "artwork", source: src("art:1"), artworkKind: "print",
    placementId: "placement-1", sourceName: "Secret Art Name", targetRoleId: "front", widthCm: 2, heightCm: 2,
    transform: { dx: 0, dy: 0, scale: 1, rotationDegrees: 0 }, zOrder: 0 },
  { kind: "circle", id: "circle-1", layer: "CONSTRUCTION", feature: "pocket", source: src("circle:1"), center: point, radius: 1 },
];

describe("repeated marks read as one row", () => {
  const mk = (id: string, sourceId: string, label: string): TechnicalFlatPrimitive => ({
    kind: "mark", id, layer: "CLOSURE", feature: "closure", source: src(sourceId), markKind: "button", markName: id, at: point, label });
  const items: TechnicalFlatPrimitive[] = [
    mk("b1", "mark:b1", "Button"), mk("b2", "mark:b2", "Button"), mk("b3", "mark:b3", "BUTTON"),
    mk("pocket", "mark:pocket", "Pocket placement"), mk("pocket:reflection", "mark:pocket", "Pocket placement"),
    callout("c1", "Body length", "a"), callout("c2", "Body length", "b"),
  ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><g data-entity-id="b1"></g><g data-entity-id="b2"></g><g data-entity-id="b3"></g>
    <g data-entity-id="pocket"></g><g data-entity-id="pocket:reflection"></g></svg>`;

  it("lists a repeated or mirrored mark once, keeps measurement rows apart", () => {
    const { root } = mount(flatReadingMarkup(view(items)), svg);
    const labels = [...root.querySelectorAll(".flat-reading__row")].map((row) => row.textContent);
    expect(labels).toEqual(["Button (3 places)", "Pocket placement (2 places)", "Body length", "Body length"]);
  });

  it("selecting the merged row marks every copy in the drawing", () => {
    const { root } = mount(flatReadingMarkup(view(items)), svg);
    rowFor(root, "b1").click();
    expect(marked(root, "flat-reading-target")).toEqual(["b1", "b2", "b3"]);
    expect(statusOf(root)).toBe("Selected: Button");
    rowFor(root, "pocket").click();
    expect(marked(root, "flat-reading-target")).toEqual(["pocket", "pocket:reflection"]);
  });
});

const view = (items: readonly TechnicalFlatPrimitive[] = primitives): TechnicalFlatView => ({
  schemaVersion: TECHNICAL_FLAT_SCHEMA_VERSION, viewId: "fixture-front", revisionId, recipeId: "tee",
  kind: "FRONT_FLAT", units: "cm", primitives: items, notices: [{ id: "n1", feature: "pom", reason: "HIDDEN_BY_VIEW", message: "Back notice" }],
});

/** Mirrors the renderer's identity attributes for each fixture entity. */
const fixtureSvg = (): string => `<svg xmlns="http://www.w3.org/2000/svg">
  <path data-entity-id="hem" class="seam-edge" tabindex="-1" d="M0 0"/>
  <path data-entity-id="fold" d="M0 0"/>
  <path data-entity-id="side-edge" d="M0 0"/>
  <g data-entity-id="c-hem" data-callout-target="hem"><path d="M0 0"/></g>
  <text data-label-for="c-hem">Hem width</text>
  <g data-entity-id="c-chest:key-marker" data-pom-key="A" data-callout-target="chest-edge"><text>A</text></g>
  <g data-entity-id="B:key-marker" data-pom-key="B" data-callout-target="side-edge|back-edge"><text>B</text></g>
  <text data-schedule-for="c-body-2" data-pom-key="B">B Body length</text>
  <g data-entity-id="forged-key-without-target" data-pom-key="B"></g>
  <text data-label-for="t-care">Topstitch 0.6 cm</text>
  <g data-entity-id="m-button"><circle r="1"/></g>
</svg>`;

function mount(markup: string, svg = fixtureSvg()): { root: HTMLElement; handle: FlatReading } {
  const root = document.createElement("div");
  root.innerHTML = `<div data-technical-flat-svg>${svg}</div>${markup}`;
  document.body.append(root);
  const handle = mountFlatReading(root);
  handles.push(handle);
  return { root, handle };
}

const rowFor = (root: HTMLElement, id: string): HTMLButtonElement =>
  [...root.querySelectorAll<HTMLButtonElement>(".flat-reading button")].find((button) => button.dataset.flatReadingEntity === id)!;
const statusOf = (root: HTMLElement) => root.querySelector(".flat-reading [data-flat-reading-status]")!.textContent;
const marked = (root: HTMLElement, cls: string) =>
  [...root.querySelectorAll(`svg .${cls}`)].map((element) =>
    element.getAttribute("data-entity-id") ?? element.getAttribute("data-label-for") ?? element.getAttribute("data-schedule-for"));

describe("flatReadingMarkup", () => {
  it("lists only source-authored readable labels once per entity with escaped data bindings", () => {
    const host = document.createElement("div");
    host.innerHTML = flatReadingMarkup(view());
    expect(host.querySelector("h3")!.textContent).toBe("Measurements & annotations");
    const rows = [...host.querySelectorAll<HTMLButtonElement>("button")];
    expect(rows.map((row) => [row.dataset.flatReadingEntity, row.textContent])).toEqual([
      ["fold", "Fold line"],
      ["c-hem", "Hem width"],
      ["c-chest", "AChest width"],
      ["c-body-1", "BBody length"],
      ["c-body-2", "BBody length"],
      ["c-blank-key", "Sleeve opening"],
      ["t-care", "Topstitch 0.6 cm"],
      ["m-button", "Button"],
    ]);
    expect(rows.every((row) => row.type === "button")).toBe(true);
    expect(rowFor(host, "c-body-2").dataset).toMatchObject({ flatReadingKey: "B", flatReadingAnchor: "back-edge", flatReadingSource: "pom:c-body-2" });
    expect(rowFor(host, "c-blank-key").hasAttribute("data-flat-reading-key")).toBe(false);
    expect(rowFor(host, "t-care").hasAttribute("data-flat-reading-anchor")).toBe(false);
    const visible = host.textContent!;
    for (const hidden of ["Secret Art Name", "internal-fold-name", "internal-button-name", "Back notice", "c-hem", "pom:"]) {
      expect(visible).not.toContain(hidden);
    }
    expect(host.querySelector("[style], [onclick], script")).toBeNull();
  });

  it("returns an empty string when the view has no readable annotation", () => {
    expect(flatReadingMarkup(view([]))).toBe("");
    expect(flatReadingMarkup(view([primitives[0]!, primitives[12]!, primitives[13]!, callout("c-empty", " ", "hem")]))).toBe("");
  });

  it("escapes hostile text, keys, ids and source bindings", () => {
    const hostile: TechnicalFlatPrimitive = {
      ...callout(`x" onclick="alert(1)`, `<img src=x onerror="alert(1)"> & more`, `a"><b>`, `<k>`),
      source: src(`s" data-evil="1`),
    };
    const host = document.createElement("div");
    host.innerHTML = flatReadingMarkup(view([hostile]));
    const button = host.querySelector("button")!;
    expect(host.querySelector("img, b, [onclick], [data-evil]")).toBeNull();
    expect(button.dataset).toMatchObject({ flatReadingEntity: `x" onclick="alert(1)`, flatReadingAnchor: `a"><b>`,
      flatReadingKey: "<k>", flatReadingSource: `s" data-evil="1` });
    expect(button.textContent).toBe(`<k><img src=x onerror="alert(1)"> & more`);
  });

  it("does not mutate the source view", () => {
    const source = view();
    const before = JSON.stringify(source);
    flatReadingMarkup(source);
    expect(JSON.stringify(source)).toBe(before);
  });
});

describe("mountFlatReading", () => {
  it("selects an actual callout and its anchor, reports the label, scrolls nearest and restores original metadata", () => {
    const { root } = mount(flatReadingMarkup(view()));
    const svgBefore = root.querySelector("svg")!.outerHTML;
    const scroll = vi.fn();
    const calloutGroup = root.querySelector("svg g")!;
    (calloutGroup as unknown as { scrollIntoView: typeof scroll }).scrollIntoView = scroll;

    rowFor(root, "c-hem").click();
    expect(marked(root, "flat-reading-target")).toEqual(["c-hem", "c-hem"]);
    expect(marked(root, "flat-reading-anchor")).toEqual(["hem"]);
    expect(root.querySelector('[data-entity-id="hem"]')!.getAttribute("class")).toBe("seam-edge flat-reading-anchor");
    expect(rowFor(root, "c-hem").getAttribute("aria-current")).toBe("true");
    expect(statusOf(root)).toBe("Selected: Hem width");
    expect(scroll).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });

    rowFor(root, "t-care").click();
    expect(marked(root, "flat-reading-target")).toEqual(["t-care"]);
    expect(marked(root, "flat-reading-anchor")).toEqual([]);
    expect(rowFor(root, "c-hem").hasAttribute("aria-current")).toBe(false);
    expect(root.querySelector('[data-entity-id="hem"]')!.getAttribute("class")).toBe("seam-edge");
    expect(statusOf(root)).toBe("Selected: Topstitch 0.6 cm");

    handles[0]!.dispose();
    expect(root.querySelector("svg")!.outerHTML).toBe(svgBefore);
    expect(root.querySelector('[data-entity-id="hem"]')!.getAttribute("tabindex")).toBe("-1");
    expect(statusOf(root)).toBe("");
    expect(root.querySelector("[aria-current]")).toBeNull();
    rowFor(root, "c-hem").click();
    expect(root.querySelector(".flat-reading-target")).toBeNull();
  });

  it("routes keyed callouts to their own and shared markers using exact anchors", () => {
    const { root } = mount(flatReadingMarkup(view()));
    rowFor(root, "c-chest").click();
    expect(marked(root, "flat-reading-target")).toEqual(["c-chest:key-marker"]);
    expect(statusOf(root)).toBe("Selected: A – Chest width");

    rowFor(root, "c-body-1").click();
    expect(marked(root, "flat-reading-target")).toEqual(["B:key-marker"]);
    expect(marked(root, "flat-reading-anchor")).toEqual(["side-edge"]);
    rowFor(root, "c-body-2").click();
    expect(marked(root, "flat-reading-target")).toEqual(["B:key-marker", "c-body-2"]);
    expect(marked(root, "flat-reading-anchor")).toEqual([]);
  });

  it("supports keyboard activation through the native focused button", () => {
    const { root } = mount(flatReadingMarkup(view()));
    const button = rowFor(root, "m-button");
    button.focus();
    // Native Enter/Space activation dispatches click on a focused <button>.
    button.click();
    expect(document.activeElement).toBe(button);
    expect(marked(root, "flat-reading-target")).toEqual(["m-button"]);
    expect(statusOf(root)).toBe("Selected: Button");
  });

  it("reports a stale target as unavailable without selecting another entity", () => {
    const { root } = mount(flatReadingMarkup(view()));
    rowFor(root, "c-hem").click();
    rowFor(root, "fold").click();
    expect(marked(root, "flat-reading-target")).toEqual(["fold"]);
    root.querySelector('[data-entity-id="fold"]')!.remove();
    rowFor(root, "fold").click();
    expect(root.querySelector(".flat-reading-target, .flat-reading-anchor")).toBeNull();
    expect(statusOf(root)).toBe("Fold line is not shown in the current view.");
    rowFor(root, "c-blank-key").click();
    expect(statusOf(root)).toBe("Sleeve opening is not shown in the current view.");
    expect(root.querySelector(".flat-reading-target")).toBeNull();
  });

  it("routes to replacement face markup and key rows without new listeners", () => {
    const { root } = mount(flatReadingMarkup(view()));
    rowFor(root, "c-hem").click();
    const oldGroup = root.querySelector('[data-entity-id="c-hem"]')!;
    root.querySelector("[data-technical-flat-svg]")!.innerHTML = fixtureSvg();
    root.querySelector(".flat-reading")!.outerHTML = flatReadingMarkup(view([callout("c-hem", "Hem width", "hem")]));
    rowFor(root, "c-hem").click();
    expect(oldGroup.hasAttribute("class")).toBe(false);
    expect(root.querySelector('[data-entity-id="c-hem"]')!.getAttribute("class")).toBe("flat-reading-target");
    expect(statusOf(root)).toBe("Selected: Hem width");
    expect(mountFlatReading(root)).toBe(handles[0]);
  });

  it("ignores forged buttons outside the current key and SVG-lookalike targets inside it", () => {
    const outside = document.createElement("section");
    outside.className = "flat-reading";
    outside.innerHTML = flatReadingMarkup(view());
    const { root } = mount(`<button data-flat-reading-entity="hem">Forged</button>${flatReadingMarkup(view())}`);
    root.querySelector(".flat-reading")!.insertAdjacentHTML("beforeend", '<svg><path data-entity-id="t-care"/></svg>');
    document.body.prepend(outside);

    (root.querySelector(":scope > button") as HTMLButtonElement).click();
    rowFor(outside, "c-hem").click();
    root.querySelector("svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(document.querySelector(".flat-reading-target, [aria-current]")).toBeNull();
    expect(statusOf(root)).toBe("");

    rowFor(root, "t-care").click();
    expect(marked(root, "flat-reading-target")).toEqual(["t-care"]);
    expect(root.querySelector(".flat-reading svg .flat-reading-target")).toBeNull();
  });

  it("ignores a key that encloses the mounted root and tolerates a key without status or label", () => {
    const outer = document.createElement("section");
    outer.className = "flat-reading";
    document.body.append(outer);
    const root = document.createElement("div");
    root.innerHTML = `${fixtureSvg()}<button data-flat-reading-entity="hem">Edge</button>`;
    outer.append(root);
    handles.push(mountFlatReading(root));
    root.querySelector("button")!.click();
    expect(root.querySelector(".flat-reading-target")).toBeNull();

    const { root: bare } = mount('<div class="flat-reading"><button data-flat-reading-entity="hem"></button><button data-flat-reading-entity="gone"></button></div>');
    bare.querySelector<HTMLButtonElement>('[data-flat-reading-entity="hem"]')!.click();
    expect(marked(bare, "flat-reading-target")).toEqual(["hem"]);
    bare.querySelector<HTMLButtonElement>('[data-flat-reading-entity="gone"]')!.click();
    expect(bare.querySelector(".flat-reading-target")).toBeNull();
    expect(bare.querySelector('[data-flat-reading-entity="gone"]')!.getAttribute("aria-current")).toBe("true");
  });

  it("keeps one mount per root and an idempotent dispose that leaves later mounts working", () => {
    const { root, handle } = mount(flatReadingMarkup(view()));
    expect(mountFlatReading(root)).toBe(handle);
    handle.dispose();
    handle.dispose();
    const next = mountFlatReading(root);
    handles.push(next);
    expect(next).not.toBe(handle);
    handle.dispose();
    rowFor(root, "c-hem").click();
    expect(statusOf(root)).toBe("Selected: Hem width");
  });
});

describe("flat reading with an actual compiled technical flat", () => {
  it("binds every listed annotation to the actual rendered SVG entity", () => {
    const recipe = GARMENTS.find((candidate) => candidate.name === "crewneck")!;
    const block = recipe.draft(STANDARD_M, defaultGarmentOptions(recipe.options ?? []));
    const result = compileTechnicalFlatLiveView({ recipe, block, revisionId: "crewneck-s1227", kind: "FRONT_FLAT",
      placements: [], colorHex: "#456789", texture: "smooth", shine: 0 });
    const actual = result.view!;
    const before = JSON.stringify(actual);
    const rendered = renderTechnicalFlatSvg(actual, { measureText: () => ({ widthCm: 2, ascentCm: 0.3, descentCm: 0.1 }), colorway: result.colorway! });
    expect(rendered.issues).toEqual([]);
    const markup = flatReadingMarkup(actual);
    const { root } = mount(markup, rendered.svg!);
    const svgBefore = root.querySelector("svg")!.outerHTML;
    const rows = [...root.querySelectorAll<HTMLButtonElement>(".flat-reading button")];
    const callouts = actual.primitives.filter((primitive) => primitive.kind === "callout");
    expect(callouts.length).toBeGreaterThan(0);
    expect(rows.map((row) => row.dataset.flatReadingEntity)).toEqual(expect.arrayContaining(callouts.map((item) => item.id)));
    for (const row of rows) {
      const primitive = actual.primitives.find((item) => item.id === row.dataset.flatReadingEntity)!;
      expect(row.querySelector(".flat-reading__label")!.textContent).toBe(
        primitive.kind === "callout" || primitive.kind === "text" ? primitive.text
          : primitive.kind === "mark" ? primitive.label : (primitive as { patternMark: { label: string } }).patternMark.label);
      row.click();
      expect(root.querySelectorAll("svg .flat-reading-target").length, row.dataset.flatReadingEntity).toBeGreaterThan(0);
      expect(statusOf(root)).toMatch(/^Selected: /u);
    }
    handles[0]!.dispose();
    expect(root.querySelector("svg")!.outerHTML).toBe(svgBefore);
    expect(JSON.stringify(actual)).toBe(before);
  });
});

it.each(["{broken", '{"first":"hem"}'])("leaves the selected measurement usable with stale merged-target data %s", (value) => {
  const { root } = mount(flatReadingMarkup(view()), fixtureSvg());
  const row = rowFor(root, "c-hem");
  row.setAttribute("data-flat-reading-entities", value);
  row.click();
  expect(statusOf(root)).toBe("Selected: Hem width");
  expect(marked(root, "flat-reading-target")).toEqual(["c-hem", "c-hem"]);
  expect(marked(root, "flat-reading-target")).not.toContain("fold");
});
