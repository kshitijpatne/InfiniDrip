// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { GARMENTS } from "../drafting";
import { mountApp } from "./app";
import { openPatternEdit } from "./pattern-edit.test-support";

let root: HTMLDivElement;
const click = (selector: string): void => {
  root.querySelector<HTMLButtonElement>(selector)!.click();
};
const changeGroup = (index: number): void => {
  const select = root.querySelector<HTMLSelectElement>("#control-page-select")!;
  select.value = String(index);
  select.dispatchEvent(new Event("change", { bubbles: true }));
};

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = "<div id='app'></div>";
  root = document.querySelector<HTMLDivElement>("#app")!;
  mountApp(root);
});

describe("bounded measurement groups", () => {
  it.each(GARMENTS)("keeps every $label field reachable exactly once through groups", (recipe) => {
    click(`#garment-${recipe.name}`);
    if (recipe.name === "tee") {
      const style = root.querySelector<HTMLSelectElement>("#style-target")!;
      style.value = "Classic tee";
      style.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const pages = [...root.querySelectorAll<HTMLFieldSetElement>("[data-control-page]")];
    const inputs = [...root.querySelectorAll<HTMLInputElement>("#controls-panel input")];
    const activeStyle = root.querySelector<HTMLSelectElement>("#style-target")?.value;
    const starterOptions = recipe.options?.filter((option) => option.appliesToStarterEntryId === undefined
      && (option.appliesToStyle === undefined || option.appliesToStyle === activeStyle)) ?? [];
    expect(inputs).toHaveLength(recipe.fields.length + starterOptions.length);
    expect(new Set(inputs.map((input) => input.id)).size).toBe(inputs.length);
    expect(inputs.filter((input) => input.dataset.field !== undefined)
      .map((input) => input.dataset.field).sort())
      .toEqual([...recipe.fields].map(String).sort());
    const checkStagePages = (stage: "measure" | "fit"): HTMLFieldSetElement[] => {
      click(`#journey-step-${stage === "measure" ? "measure" : "fit"}`);
      const stagePages = pages.filter((page) => page.dataset.controlStage === stage);
      expect(stagePages.length).toBeGreaterThan(0);
      // The Tee shows every group of a step at once, with no paging.
      if (recipe.name === "tee") {
        expect(pages.filter((candidate) => !candidate.hidden)).toEqual(stagePages);
        stagePages.forEach((page) => expect(page.querySelector("input")).not.toBeNull());
        return stagePages;
      }
      stagePages.forEach((page) => {
        changeGroup(Number(page.dataset.controlPage));
        expect(stagePages.filter((candidate) => !candidate.hidden)).toEqual([page]);
        expect(page.querySelector("input")).not.toBeNull();
      });
      changeGroup(Number(stagePages[0].dataset.controlPage));
      expect(root.querySelector<HTMLButtonElement>('[data-control-page-step="-1"]')!.disabled).toBe(true);
      if (stagePages.length > 1) {
        click('[data-control-page-step="1"]');
        expect(stagePages[1].hidden).toBe(false);
        changeGroup(Number(stagePages[stagePages.length - 1].dataset.controlPage));
        expect(root.querySelector<HTMLButtonElement>('[data-control-page-step="1"]')!.disabled).toBe(true);
        click('[data-control-page-step="-1"]');
        expect(stagePages[stagePages.length - 2].hidden).toBe(false);
      } else {
        expect(root.querySelector<HTMLButtonElement>('[data-control-page-step="1"]')!.disabled).toBe(true);
      }
      return stagePages;
    };
    checkStagePages("measure");
    checkStagePages("fit");
    if (recipe.name === "woven-shirt") {
      expect(root.querySelector('input[data-option="shoulderExtension"]')).toBeNull();
      const style = root.querySelector<HTMLSelectElement>("#style-target")!;
      style.value = "Oversized loose-drop woven shirt";
      style.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector('input[data-option="shoulderExtension"]')).not.toBeNull();
      expect(root.querySelector('input[data-option="shoulderDrop"]')).not.toBeNull();
    }
    click("#view-body");
    click("#body-front-back");

    const matching = (host: string, field: string): SVGElement[] =>
      [...root.querySelectorAll<SVGElement>(
        `${host} [data-dim="${field}"], ${host} [data-edge="${field}"]`,
      )];
    const assertCorrelation = (field: string): void => {
      const bodyTargets = matching("#analysis-host", field);
      const assembledTargets = matching("#garment-host", field);
      expect(bodyTargets.length + assembledTargets.length, `${recipe.name}/${field} has a truthful diagram target`)
        .toBeGreaterThan(0);
      expect([...bodyTargets, ...assembledTargets].every((target) => target.style.opacity === "1")).toBe(true);
      if (recipe.name === "shorts" && field === "ease") {
        for (const target of [...bodyTargets, ...assembledTargets]) {
          let ancestor = target.parentElement;
          while (ancestor && ancestor !== root.querySelector("#analysis-host") && ancestor !== root.querySelector("#garment-host")) {
            expect(ancestor.style.opacity).not.toBe("0.15");
            ancestor = ancestor.parentElement;
          }
        }
      }
      const cue = root.querySelector<HTMLElement>("#spatial-cue")!;
      if (bodyTargets.length > 0) {
        expect(cue.hidden).toBe(true);
      } else {
        expect(cue.hidden).toBe(false);
        expect(root.querySelector<HTMLElement>("#spatial-cue-text")!.textContent)
          .toContain(["trouser", "jeans", "shorts", "jogger", "hoodie"].includes(recipe.name)
            ? "highlighted in Component overview" : "highlighted in Schematic silhouette");
        expect(root.querySelector<HTMLButtonElement>("#spatial-cue-action")!.hidden).toBe(false);
      }
    };

    for (const id of recipe.fields) {
      const input = root.querySelector<HTMLInputElement>(`input[data-field="${id}"]`)!;
      const page = input.closest<HTMLFieldSetElement>("[data-control-page]")!;
      click(page.dataset.controlStage === "fit" ? "#journey-step-fit" : "#journey-step-measure");
      click("#view-body"); // field-to-diagram correlation is a Body view feature
      changeGroup(Number(page.dataset.controlPage));
      expect(page.hidden).toBe(false);
      expect(input.type).toBe("number");
      expect(input.disabled).toBe(false);
      expect(input.getAttribute("aria-label")).toBeTruthy();

      const control = input.closest<HTMLElement>("[data-range-control]")!;
      expect(control.querySelector<HTMLButtonElement>('button[data-step-direction="-1"]')).not.toBeNull();
      expect(control.querySelector<HTMLButtonElement>('button[data-step-direction="1"]')).not.toBeNull();

      input.focus();
      // The Tee's Measure and Style steps name only a field that was just edited.
      if (recipe.name === "tee") {
        expect(root.querySelector<HTMLElement>("#spatial-cue")!.hidden).toBe(true);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      assertCorrelation(String(id));
      const row = input.closest<HTMLElement>("[data-dim-row]")!;
      row.dispatchEvent(new Event("mouseenter"));
      assertCorrelation(String(id));
      row.dispatchEvent(new Event("mouseleave"));
      input.blur();
    }

    const representative = root.querySelector<HTMLInputElement>(`input[data-field="${recipe.fields[0]}"]`)!;
    const representativePage = representative.closest<HTMLFieldSetElement>("[data-control-page]")!;
    click(representativePage.dataset.controlStage === "fit" ? "#journey-step-fit" : "#journey-step-measure");
    changeGroup(Number(representativePage.dataset.controlPage));
    const representativeControl = representative.closest<HTMLElement>("[data-range-control]")!;
    const increment = representativeControl.querySelector<HTMLButtonElement>('button[data-step-direction="1"]')!;
    const step = Number(representativeControl.dataset.rangeStep);
    const before = Number(representative.value);
    increment.click();
    expect(Number(representative.value)).toBeCloseTo(before + step, 8);
    expect(representative.getAttribute("aria-invalid")).toBe("false");
  });

  it("exposes the four waist-dart controls only when the F02 starter is selected", () => {
    click('[data-starter-entry-id="fitted-waist-dart-tee-digital-v1"]');
    click("#template-apply");
    const options = [...root.querySelectorAll<HTMLInputElement>("#controls-panel input[data-option]")]
      .map((input) => input.dataset.option);
    expect(options.filter((id) => id?.startsWith("waistDart"))).toEqual([
      "waistDartWaistlineFromHps", "waistDartIntake", "waistDartLength", "waistDartPosition",
    ]);
    expect(new Set(options).size).toBe(options.length);
  });

  it("reveals a guidance target in its group before focusing the named input", () => {
    // An ease note with an action: the Tee's fabric note names no ease, so it offers none.
    const ease = root.querySelector<HTMLInputElement>("#input-ease")!;
    ease.value = "-8";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    ease.dispatchEvent(new Event("change", { bubbles: true }));
    click('#guidance-details summary');
    click('[data-guidance-focus="ease"]');
    const input = root.querySelector<HTMLInputElement>("#input-ease")!;
    expect(document.activeElement).toBe(input);
    expect(input.closest<HTMLFieldSetElement>("[data-control-page]")!.hidden).toBe(false);
    expect(input.getAttribute("aria-label")).toBe("Ease");
    expect(root.querySelector("#canvas-inspection")).not.toBeNull();
  });

  it("keeps local workspace actions outside stage-specific export controls", () => {
    click("#journey-step-measure");
    expect(root.querySelector<HTMLElement>("#export-host")!.style.display).toBe("none");
    expect(root.querySelector("#workspace-actions #save-pattern")).not.toBeNull();
    expect(root.querySelector("#workspace-actions #load-pattern")).not.toBeNull();
  });

  it("never dims a complete figure when the active view has no truthful field target", () => {
    click("#garment-woven-shirt");
    click("#view-body");
    const row = root.querySelector<HTMLElement>('[data-dim-row="option-pocketHeight"]')!;
    row.dispatchEvent(new Event("mouseenter"));
    const bodyEdges = [...root.querySelectorAll<SVGElement>("#analysis-host [data-edge]")];
    expect(bodyEdges.length).toBeGreaterThan(0);
    expect(bodyEdges.every((edge) => edge.style.opacity === "1")).toBe(true);
    click("#assembled-preview-toggle");
    expect(root.querySelector<SVGElement>('#garment-host [data-edge="option-pocketHeight"]')!.style.opacity).toBe("1");
    expect(root.querySelector<SVGElement>('#garment-host [data-edge="option-pocketWidth"]')!.style.opacity).toBe("0.15");
  });
});

describe("reversible assembled lens", () => {
  it.each(["pattern", "body", "nest", "spec", "fabric", "check"])("returns to %s without losing the analysis or zoom context", (view) => {
    click(`#view-${view}`);
    click('[data-inspection-zoom="in"]');
    const analysis = root.querySelector("#analysis-host")!.innerHTML;
    const viewport = root.querySelector<HTMLElement>("#inspection-viewport")!;
    viewport.scrollTop = 48;
    viewport.scrollLeft = 17;
    click("#assembled-preview-toggle");
    expect(root.querySelector<HTMLElement>("#canvas-inspection")!.dataset.inspectionView).toBe("assembled");
    expect(root.querySelector<HTMLElement>("#analysis-host")!.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(false);
    expect(root.querySelectorAll("#canvas-inspection")).toHaveLength(1);
    click("#assembled-preview-toggle");
    // The Tee's Check keeps the pattern drawn beside the check panel (S1347).
    expect(root.querySelector<HTMLElement>("#canvas-inspection")!.dataset.inspectionView)
      .toBe(view === "check" ? "pattern" : view);
    expect(root.querySelector("#analysis-host")!.innerHTML).toBe(analysis);
    expect(root.querySelector<HTMLElement>("#inspection-viewport")!.scrollTop).toBe(48);
    expect(root.querySelector<HTMLElement>("#inspection-viewport")!.scrollLeft).toBe(17);
  });

  it("preserves transient Edit coordinates and blocks dragging the assembled picture", () => {
    openPatternEdit(root);
    const coordinate = root.querySelector<HTMLInputElement>('input[data-editor-handle-id*="/control/"][data-editor-axis="x"]')!;
    coordinate.value = String(Number(coordinate.value) + 0.5);
    coordinate.dispatchEvent(new Event("change", { bubbles: true }));
    const edited = root.querySelector("#analysis-host")!.innerHTML;
    click("#assembled-preview-toggle");
    root.querySelector("#garment-host svg")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    click("#assembled-preview-toggle");
    expect(root.querySelector("#analysis-host")!.innerHTML).toBe(edited);
    click("#assembled-preview-toggle");
    click("#view-body");
    expect(root.querySelector<HTMLElement>("#garment-host")!.hidden).toBe(true);
    expect(root.querySelector("#assembled-preview-toggle")!.getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps the paused frame honest when incomplete input is toggled", () => {
    click("#journey-step-measure");
    click("#view-pattern");
    const chest = () => root.querySelector<HTMLInputElement>("#input-chest")!;
    const shownPattern = (): SVGSVGElement => root.querySelector("#canvas-host svg")!;
    const geometry = () => ({ frame: shownPattern().getAttribute("viewBox"),
      paths: [...shownPattern().querySelectorAll("path[d]")].filter((path) => !path.closest("[data-direct-handles], [data-seam-marks]")).map((path) => path.getAttribute("d")) });
    const held = geometry();
    const originalChest = chest().value;
    expect(held.paths.length).toBe(12);
    chest().focus();
    chest().value = "";
    chest().dispatchEvent(new Event("input", { bubbles: true }));
    chest().dispatchEvent(new Event("change", { bubbles: true }));
    const blocked = () => expect(root.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(true);
    const paused = (lens: string) => {
      expect(root.querySelector("#canvas-host svg")).toBeNull();
      expect(root.querySelector("[data-paused]")?.getAttribute("data-paused")).toBe(lens);
      expect(root.querySelector("[data-paused]")?.textContent).toContain("Fix the highlighted values");
    };
    expect(chest().getAttribute("aria-invalid")).toBe("true");
    expect(geometry()).toEqual(held);
    expect(root.querySelector("#held-drawing-note")?.textContent).toBe("Last valid drawing");
    blocked();
    click("#assembled-preview-toggle");
    expect(root.querySelector("#assembled-preview-toggle")?.getAttribute("aria-pressed")).toBe("true");
    paused("assembled");
    blocked();
    click("#assembled-preview-toggle");
    expect(root.querySelector("#assembled-preview-toggle")?.getAttribute("aria-pressed")).toBe("false");
    paused("pattern");
    blocked();
    chest().value = originalChest;
    chest().dispatchEvent(new Event("input", { bubbles: true }));
    chest().dispatchEvent(new Event("change", { bubbles: true }));
    expect(chest().getAttribute("aria-invalid")).toBe("false");
    expect(root.querySelector("#held-drawing-note")).toBeNull();
    expect(geometry().paths).toEqual(held.paths);
    click("#assembled-preview-toggle");
    expect(root.querySelector("#assembled-preview-toggle")?.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#garment-host svg")).not.toBeNull();
    expect(root.querySelector<HTMLElement>("#garment-host")?.hidden).toBe(false);
    click("#assembled-preview-toggle");
    expect(geometry().paths).toEqual(held.paths);
  });
});
