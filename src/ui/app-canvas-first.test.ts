// @vitest-environment jsdom
// The canvas-first Garment entry, mounted: chooser, explicit steps, the Tee Length
// field, template apply, the switch guard, review marks and the tour.
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { openProjectWorkflow, type ProjectWorkflow } from "./project-workflow";
import { STARTER_REGISTRY } from "./starter-registry";

const roots: HTMLElement[] = [];

function mount(): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root);
  roots.push(root);
  return root;
}
const get = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T =>
  root.querySelector<Element>(selector) as T;
const click = (root: ParentNode, selector: string): void => { get(root, selector).click(); };
const shell = (root: HTMLElement): HTMLElement => get(root, "#infini-shell");
const view = (root: HTMLElement): string | undefined => shell(root).dataset.garmentView;
const stage = (root: HTMLElement): string | undefined => shell(root).dataset.stage;
const measureField = (root: HTMLElement): HTMLInputElement => get(root, '#controls-panel input[data-field="length"]');
const panelField = (root: HTMLElement): HTMLInputElement => get(root, "#hem-length");
const undo = (root: HTMLElement): HTMLButtonElement => get(root, "#undo-pattern");
const redo = (root: HTMLElement): HTMLButtonElement => get(root, "#redo-pattern");
const drawing = (root: HTMLElement): string => get(root, "#analysis-host > svg").innerHTML;
const confirm = (root: HTMLElement): HTMLElement => get(root, "#switch-confirm");
const key = (target: Element, name: string): void => {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
};
const enter = (input: HTMLInputElement, value: string, events: readonly string[]): void => {
  input.value = value;
  events.forEach((type) => input.dispatchEvent(new Event(type, { bubbles: true })));
};
function chooseTee(): HTMLElement {
  const root = mount();
  click(root, "#garment-tee");
  return root;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  unmountApp();
  roots.splice(0).forEach((root) => root.remove());
});

describe("canvas-first entry", () => {
  it("opens one chooser with no selection claimed, no tour card and no auto-advance", () => {
    const root = mount();
    expect(view(root)).toBe("chooser");
    expect(shell(root).hasAttribute("data-garment-fresh")).toBe(true);
    expect(root.querySelector("#tutorial-panel, .uiq-entry")).toBeNull();
    expect(root.querySelector(".spotlight-tour")).toBeNull();
    click(root, "#garment-tee");
    expect(view(root)).toBe("garment");
    expect(stage(root)).toBe("start");
    expect(get(root, "#journey-next").textContent).toBe("Continue to Measure");
    expect(get(root, "#garment-panel-title").textContent).toBe("Tee");
    click(root, "#journey-next");
    expect(stage(root)).toBe("measure");
    expect(view(root)).toBe("none");
  });

  it("reports no garment as pressed until one is chosen", () => {
    const root = mount();
    const pressed = (): string[] => [...root.querySelectorAll<HTMLElement>(".garment-card[aria-pressed='true']")]
      .map((card) => card.id);
    expect(root.querySelectorAll(".garment-card[aria-pressed]").length).toBeGreaterThan(1);
    expect(pressed()).toEqual([]);
    click(root, "#garment-tee");
    expect(pressed()).toEqual(["garment-tee"]);
    click(root, "#change-garment");
    expect(pressed()).toEqual(["garment-tee"]);
  });

  it("shows the chosen garment's own pieces, also after switching, and returns from the catalog", () => {
    const root = chooseTee();
    const chips = (): string[] => [...root.querySelectorAll("[data-garment-piece]")].map((chip) => chip.textContent!);
    expect(chips()).toEqual(["front", "back", "sleeve"]);
    expect(get(root, "#garment-panel-piece-size").textContent).toContain("× 70.0 cm sew line · half, cut on fold");
    click(root, "#change-garment");
    expect(view(root)).toBe("chooser");
    click(root, "#garment-skirt");
    expect(stage(root)).toBe("start");
    expect(chips().join()).not.toContain("sleeve");
    expect(get(root, "#hem-panel").hidden).toBe(true);
    click(root, "#studio-nav-catalog");
    expect(view(root)).toBe("chooser");
    click(root, "#garment-skirt");
    expect(view(root)).toBe("garment");
    expect(shell(root).dataset.studioRoute).toBe("design");
    expect(confirm(root).hidden).toBe(true);
  });

  it("selects a piece on Garment without changing step, and opens measurements only when asked", () => {
    const root = chooseTee();
    get(root, 'g.pattern-block-control[data-pattern-piece-index="2"]')
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(stage(root)).toBe("start");
    expect(get(root, '[data-garment-piece="sleeve"]').getAttribute("aria-pressed")).toBe("true");
    key(get(root, 'g.pattern-block-control[data-pattern-piece-index="1"]'), "Enter");
    expect(stage(root)).toBe("start");
    expect(get(root, '[data-garment-piece="back"]').getAttribute("aria-pressed")).toBe("true");
    click(root, '[data-garment-piece="front"]');
    click(root, "#garment-panel-measure");
    expect(stage(root)).toBe("measure");
  });

  it("keeps the pattern key and every other view reachable, with the Marker name", () => {
    const root = chooseTee();
    expect(get(root, "#pattern-annotation-key").dataset.collapsed).toBe("true");
    click(root, "#pattern-key-toggle");
    expect(get(root, "#pattern-annotation-key").dataset.collapsed).toBe("false");
    expect(get(root, "#pattern-annotation-key").textContent).toContain("Cut on fold");
    expect(get(root, "#view-fabric").textContent).toBe("Marker");
    for (const id of ["view-pattern", "view-body", "view-nest", "view-spec", "view-fabric", "view-check",
      "view-flat", "assembled-preview-toggle", "load-pattern", "dxf-interchange-title", "export-svg", "export-dxf",
      "export-pdf", "export-a0", "export-techpack", "export-projector", "export-cad-dxf"]) {
      expect(root.querySelector(`#${id}`), id).not.toBeNull();
    }
  });

  it("has one named Undo and Redo pair with arrow icons", () => {
    const root = chooseTee();
    expect(root.querySelectorAll("#undo-pattern, #redo-pattern")).toHaveLength(2);
    expect(undo(root).getAttribute("aria-label")).toBe("Undo the last design change");
    expect(redo(root).getAttribute("aria-label")).toBe("Redo the last design change");
    expect(undo(root).querySelector("svg")).not.toBeNull();
    expect(root.querySelector("#product-subtitle")).toBeNull();
  });
});

describe("Tee length field", () => {
  it("applies a typed length through the Length field with one Undo and keeps focus out of the drawing's way", () => {
    const root = chooseTee();
    const original = drawing(root);
    enter(panelField(root), "70.5", ["input", "change"]);
    expect(measureField(root).value).toBe("70.5");
    expect(get(root, "#garment-panel-piece-size").textContent).toContain("× 70.5 cm");
    expect(drawing(root)).not.toBe(original);
    undo(root).click();
    expect(panelField(root).value).toBe("70");
    expect(drawing(root)).toBe(original);
    redo(root).click();
    expect(panelField(root).value).toBe("70.5");
  });

  it("has no hem arrow on the drawing: the hem edge is reshaped from Pattern like any other edge", () => {
    const root = chooseTee();
    expect(root.querySelector("[data-hem-handle], .hem-handle")).toBeNull();
    expect(get(root, "#hem-panel").textContent).toContain("move its edge");
  });

  it("refuses a typed length that would put the armhole as deep as the tee, and changes nothing", () => {
    const root = chooseTee();
    click(root, "#journey-next");
    const armhole = get<HTMLInputElement>(root, '#controls-panel input[data-field="armholeDepth"]');
    enter(armhole, "40", ["input", "change"]);
    enter(measureField(root), "41", ["input", "change"]);
    expect(measureField(root).value).toBe("41");
    click(root, "#journey-step-fit");
    click(root, "#view-pattern");
    enter(panelField(root), "40.5", ["input", "change"]);
    expect(measureField(root).value).toBe("40.5");
    const drawn = drawing(root);
    const stored = localStorage.getItem("patternworks_save_v1");
    // 40 cm would make the armhole as deep as the whole top: the length is refused, whoever tipped it.
    enter(panelField(root), "40", ["change"]);
    expect(measureField(root).value).toBe("40.5");
    expect(get(root, "#hem-length-error").textContent).toBe(
      "The armhole is as deep as the whole top. Reduce Target underarm drop below 40 cm or lengthen the tee; it is 40 cm now. The pattern stays at 40.5 cm.");
    expect(drawing(root)).toBe(drawn);
    expect(localStorage.getItem("patternworks_save_v1")).toBe(stored);
    undo(root).click();
    expect(measureField(root).value).toBe("41");
    redo(root).click();
    expect(measureField(root).value).toBe("40.5");
    // A length the rule allows still goes through the same field.
    enter(panelField(root), "42", ["change"]);
    expect(measureField(root).value).toBe("42");
    expect(get(root, "#hem-length-error").textContent).toBe("");
  });

  it("applies a typed panel length once", () => {
    const root = chooseTee();
    enter(panelField(root), "74", ["input", "change"]);
    expect(measureField(root).value).toBe("74");
    enter(panelField(root), "74", ["change"]);
    undo(root).click();
    expect(measureField(root).value).toBe("70");
    redo(root).click();
    expect(measureField(root).value).toBe("74");
  });

  it("keeps several keystrokes in the Measure field as one Undo step", () => {
    const root = chooseTee();
    click(root, "#journey-next");
    enter(measureField(root), "7", ["input"]);
    enter(measureField(root), "74", ["input"]);
    enter(measureField(root), "74", ["change"]);
    undo(root).click();
    expect(measureField(root).value).toBe("70");
    redo(root).click();
    expect(measureField(root).value).toBe("74");
  });

  it.each(["", "abc", "20", "120"])("refuses the typed length %j with the field's own rule and keeps the text", (text) => {
    const root = chooseTee();
    const original = drawing(root);
    enter(panelField(root), text, ["change"]);
    expect(panelField(root).value).toBe(text);
    expect(panelField(root).getAttribute("aria-invalid")).toBe("true");
    expect(get(root, "#hem-length-error").textContent).toBe("Length must be 40–100 cm. The pattern stays at 70 cm.");
    expect(measureField(root).value).toBe("70");
    expect(drawing(root)).toBe(original);
    expect(undo(root).disabled).toBe(true);
    enter(panelField(root), "70", ["change"]);
    expect(get(root, "#hem-length-error").textContent).toBe("");
  });

});

describe("templates and switching", () => {
  const teeTemplate = STARTER_REGISTRY.entries.find((entry) => entry.recipeId === "tee"
    && entry.configuration.measurements.length !== undefined && entry.configuration.measurements.length !== 70)!;

  it("previews without changing the design, then applies on request and stays on Garment", () => {
    const root = chooseTee();
    click(root, "#open-templates");
    expect(view(root)).toBe("templates");
    click(root, `[data-starter-entry-id="${teeTemplate.entryId}"]`);
    expect(get(root, "#template-preview").hidden).toBe(false);
    expect(get(root, "#template-preview").textContent).toContain("About this starter");
    expect(root.querySelector(".template-overlay")).not.toBeNull();
    expect(measureField(root).value).toBe("70");
    expect(undo(root).disabled).toBe(true);
    click(root, "#template-cancel");
    expect(get(root, "#template-preview").hidden).toBe(true);
    click(root, `[data-starter-entry-id="${teeTemplate.entryId}"]`);
    click(root, "#template-apply");
    expect(stage(root)).toBe("start");
    expect(view(root)).toBe("garment");
    expect(measureField(root).value).toBe(String(teeTemplate.configuration.measurements.length));
    expect(get(root, "#garment-panel-origin").textContent).toContain("Started from");
    undo(root).click();
    expect(measureField(root).value).toBe("70");
  });

  it("returns from Templates to the pattern", () => {
    const root = chooseTee();
    click(root, "#open-templates");
    click(root, "#templates-back");
    expect(view(root)).toBe("garment");
    expect(document.activeElement).toBe(get(root, "#open-templates"));
  });

  it("switches without asking when only the garment was chosen", () => {
    const root = chooseTee();
    click(root, "#garment-skirt");
    click(root, "#garment-tee");
    expect(confirm(root).hidden).toBe(true);
    expect(get(root, "#garment-panel-title").textContent).toBe("Tee");
  });

  it("keeps everything when an unsaved switch is cancelled", () => {
    const root = chooseTee();
    enter(panelField(root), "74", ["input", "change"]);
    const edited = drawing(root);
    click(root, "#garment-skirt");
    expect(confirm(root).hidden).toBe(false);
    expect(document.activeElement).toBe(get(root, "#switch-confirm-cancel"));
    click(root, "#switch-confirm-cancel");
    expect(confirm(root).hidden).toBe(true);
    expect(get(root, "#garment-panel-title").textContent).toBe("Tee");
    expect(drawing(root)).toBe(edited);
    expect(undo(root).disabled).toBe(false);
    click(root, "#garment-skirt");
    key(get(root, "#switch-confirm-cancel"), "Escape");
    expect(confirm(root).hidden).toBe(true);
    expect(measureField(root).value).toBe("74");
  });

  it("discards back to the saved design before switching, and Undo can recover the edit", () => {
    const root = chooseTee();
    click(root, "#save-pattern");
    enter(panelField(root), "74", ["input", "change"]);
    click(root, "#garment-skirt");
    click(root, "#switch-confirm-discard");
    expect(get(root, "#garment-panel-title").textContent).toBe("Skirt");
    expect(measureField(root).value).not.toBe("74");
    undo(root).click();
    undo(root).click();
    expect(get(root, "#current-garment").textContent).toBe("Tee");
    expect(measureField(root).value).toBe("74");
  });

  it("saves before switching when asked, through the normal Save", () => {
    const root = chooseTee();
    enter(panelField(root), "74", ["input", "change"]);
    click(root, "#garment-skirt");
    click(root, "#switch-confirm-save");
    expect(get(root, "#garment-panel-title").textContent).toBe("Skirt");
    expect(JSON.parse(localStorage.getItem("patternworks_save_v1")!).measurements.length).toBe(74);
  });

  it("asks before a template would replace unsaved work", () => {
    const root = chooseTee();
    enter(panelField(root), "74", ["input", "change"]);
    click(root, "#open-templates");
    click(root, `[data-starter-entry-id="${teeTemplate.entryId}"]`);
    click(root, "#template-apply");
    expect(confirm(root).hidden).toBe(false);
    click(root, "#switch-confirm-cancel");
    expect(measureField(root).value).toBe("74");
  });

  it("keeps sleeve construction beside the Style choices it changes", () => {
    const root = chooseTee();
    // Sleeve, then neckline and ease, then fit direction.
    expect(get(root, "#tee-construction-controls").nextElementSibling).toBe(get(root, "#controls-panel"));
    expect(get(root, "#controls-panel").nextElementSibling).toBe(get(root, "#style-fit-host"));
    // No permanent paragraph: the reason appears only while Raglan is chosen.
    const help = get<HTMLElement>(root, "#tee-construction-help");
    expect(help.hidden).toBe(true);
    const sleeve = get<HTMLSelectElement>(root, "#tee-construction");
    sleeve.value = "raglan";
    sleeve.dispatchEvent(new Event("change", { bubbles: true }));
    expect(help.hidden).toBe(false);
    expect(help.textContent).toContain("Raglan draws crew only.");
  });
});

describe("truthful step marks and help", () => {
  const state = (root: HTMLElement, id: string): string => get(root, `#journey-step-${id}`).dataset.stageState!;

  it("earns no mark from navigation and requires the named review actions for Export", () => {
    const root = chooseTee();
    click(root, "#journey-next");
    click(root, "#journey-next");
    expect(state(root, "start")).toBe("pending");
    expect(state(root, "measure")).toBe("pending");
    expect(get(root, "#journey-next").textContent).toBe("Confirm style and continue");
    click(root, "#journey-step-refine");
    expect(state(root, "refine")).toBe("active");
    click(root, "#journey-step-start");
    expect(state(root, "refine")).toBe("pending");
    expect(state(root, "fit")).toBe("pending");
    expect(get<HTMLButtonElement>(root, "#journey-step-output").disabled).toBe(true);
    click(root, "#journey-step-fit");
    click(root, "#journey-next");
    expect(get<HTMLButtonElement>(root, "#journey-step-output").disabled).toBe(true);
    expect(get(root, "#journey-next").textContent).toBe("Mark checks reviewed and continue");
    click(root, "#journey-next");
    expect(stage(root)).toBe("output");
    expect(state(root, "fit")).toBe("complete");
    expect(state(root, "refine")).toBe("complete");
  });

  it("marks Measure only after a measurement is changed there", () => {
    const root = chooseTee();
    click(root, "#journey-next");
    enter(measureField(root), "72", ["input", "change"]);
    click(root, "#journey-step-fit");
    expect(state(root, "measure")).toBe("complete");
  });

  it("clears every review mark when a template is applied, and Undo brings back the restored state's marks", () => {
    const root = chooseTee();
    click(root, "#journey-next");
    enter(measureField(root), "72", ["input", "change"]);
    click(root, "#journey-step-fit");
    click(root, "#journey-next");
    click(root, "#journey-next");
    click(root, "#save-pattern");
    click(root, "#journey-step-start");
    click(root, "#open-templates");
    click(root, `[data-starter-entry-id="${STARTER_REGISTRY.entries.find((entry) => entry.recipeId === "tee")!.entryId}"]`);
    click(root, "#template-apply");
    expect(confirm(root).hidden).toBe(true);
    click(root, "#journey-step-measure");
    expect(["fit", "refine"].map((id) => state(root, id))).toEqual(["pending", "pending"]);
    click(root, "#journey-step-fit");
    expect(state(root, "measure")).toBe("pending");
    undo(root).click();
    expect(measureField(root).value).toBe("72");
    expect(state(root, "measure")).toBe("complete");
    expect(state(root, "refine")).toBe("complete");
    redo(root).click();
    expect(state(root, "measure")).toBe("pending");
    expect(state(root, "refine")).toBe("pending");
  });

  it("takes the Measure mark away when Undo reverses the edit that earned it", () => {
    const root = chooseTee();
    click(root, "#journey-next");
    enter(measureField(root), "72", ["input", "change"]);
    undo(root).click();
    expect(measureField(root).value).toBe("70");
    click(root, "#journey-step-fit");
    expect(state(root, "measure")).toBe("pending");
    redo(root).click();
    expect(state(root, "measure")).toBe("complete");
  });

  it("offers the spotlight tour from Help only, and returns focus to Help", () => {
    const root = chooseTee();
    const help = get<HTMLDetailsElement>(root, "#help-menu");
    expect(root.querySelector("#help-stage-hint")).toBeNull();
    help.open = true;
    key(get(root, "#tour-start"), "Escape");
    expect(help.open).toBe(false);
    help.open = true;
    click(root, "#tour-start");
    expect(help.open).toBe(false);
    const titles = ["Steps", "Your pattern", "Undo and Redo"];
    titles.forEach((title, index) => {
      expect(get(root, "#spotlight-title").textContent).toBe(title);
      expect(get(root, ".spotlight-progress").textContent).toBe(`${index + 1} of ${titles.length}`);
      const next = get<HTMLButtonElement>(root, '[data-tour="next"]');
      expect(next.textContent).toBe(index === titles.length - 1 ? "Done" : "Next");
      if (index < titles.length - 1) next.click();
    });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect(root.querySelector(".spotlight-tour")).toBeNull();
    expect(document.activeElement).toBe(get(help, "summary"));
  });

  it("tours the chooser when nothing is chosen yet", () => {
    const root = mount();
    click(root, "#tour-start");
    expect(get(root, "#spotlight-title").textContent).toBe("Choose a garment");
  });

  it("keeps the earlier tour cards available behind the flag", () => {
    const root = document.createElement("div");
    mountApp(root, { uiqCanvasTourEnabled: false });
    expect(root.querySelector(".uiq-entry, #tutorial-panel")).not.toBeNull();
  });
});

describe("Tee Length on a template", () => {
  const templates = STARTER_REGISTRY.entries.filter((entry) => entry.recipeId === "tee");
  const length = (root: HTMLElement): number => Number(measureField(root).value);
  function applyTemplate(entryId: string): HTMLElement {
    const root = chooseTee();
    click(root, "#open-templates");
    click(root, `[data-starter-entry-id="${entryId}"]`);
    click(root, "#template-apply");
    return root;
  }

  it("covers all nine Tee templates", () => {
    expect(templates).toHaveLength(9);
  });

  it.each(templates.map((entry) => [entry.entryId, entry] as const))(
    "types %s's Length on its own rule, one Undo each, and refuses off-grid values", (entryId, entry) => {
      const rule = entry.supportedControls.find((control) => control.fieldId === "length")!;
      const root = applyTemplate(entryId);
      const start = length(root);
      enter(panelField(root), String(start + rule.step), ["input", "change"]);
      expect(length(root)).toBe(start + rule.step);
      expect(panelField(root).value).toBe(String(start + rule.step));
      undo(root).click();
      expect(length(root)).toBe(start);
      enter(panelField(root), String(start + 0.5), ["change"]);
      expect(get(root, "#hem-length-error").textContent).toContain(`in steps of ${rule.step}`);
      expect(length(root)).toBe(start);
    });

  it("refuses a length past the template's limit and keeps the pattern where it was", () => {
    const root = applyTemplate("tee-classic-custom-v1");
    enter(panelField(root), "74", ["change"]);
    expect(length(root)).toBe(74);
    enter(panelField(root), "76", ["change"]);
    expect(length(root)).toBe(74);
    expect(get(root, "#hem-length-error").textContent).toContain("The pattern stays at 74 cm.");
    undo(root).click();
    expect(length(root)).toBe(70);
  });
});

describe("reopening a design saved on the Garment step", () => {
  let workflow: ProjectWorkflow | null = null;
  let database = { name: "", factory: new IDBFactory() };
  let runs = 0;
  async function open(): Promise<HTMLElement> {
    unmountApp();
    workflow?.close();
    roots.splice(0).forEach((root) => root.remove());
    workflow = await openProjectWorkflow({
      repositoryOptions: { ...database, crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
    });
    const root = document.createElement("div");
    document.body.append(root);
    mountApp(root, { projectWorkflow: workflow });
    roots.push(root);
    return root;
  }
  async function save(root: HTMLElement): Promise<void> {
    const before = workflow!.snapshot.activeStyle.revision;
    click(root, "#save-pattern");
    await vi.waitFor(() => {
      expect(workflow!.snapshot.activeStyle.revision).toBeGreaterThan(before);
      expect(get(root, "#project-persistence-state").textContent).toContain("Saved in this style");
    }, { timeout: 20_000 });
  }
  const expectSavedGarment = (root: HTMLElement, id: string): void => {
    expect(stage(root)).toBe("start");
    expect(view(root)).toBe("garment");
    expect(shell(root).hasAttribute("data-garment-fresh")).toBe(false);
    expect(get(root, `#${id}`).getAttribute("aria-pressed")).toBe("true");
    expect(get(root, "#project-persistence-state").textContent).toBe("Saved in this style");
  };

  beforeEach(() => { database = { name: `canvas-first-reopen-${++runs}`, factory: new IDBFactory() }; });
  afterEach(() => { unmountApp(); workflow?.close(); workflow = null; });

  it("shows another saved garment as chosen", async () => {
    let root = await open();
    click(root, "#garment-hoodie");
    const title = get(root, "#garment-panel-title").textContent;
    await save(root);
    root = await open();
    expectSavedGarment(root, "garment-hoodie");
    expect(get(root, "#garment-panel-title").textContent).toBe(title);
  }, 60_000);

  it("shows a saved Tee hem length", async () => {
    let root = await open();
    click(root, "#garment-tee");
    enter(panelField(root), "72", ["input", "change"]);
    await save(root);
    root = await open();
    expectSavedGarment(root, "garment-tee");
    expect(panelField(root).value).toBe("72");
  }, 60_000);

  it("shows the starting Tee as chosen once the person has saved it unchanged", async () => {
    let root = await open();
    click(root, "#garment-hoodie");
    click(root, "#garment-tee");
    await save(root);
    root = await open();
    expectSavedGarment(root, "garment-tee");
  }, 60_000);

  it("keeps the chooser when a garment was tried but never saved", async () => {
    let root = await open();
    click(root, "#garment-hoodie");
    root = await open();
    expect(view(root)).toBe("chooser");
    root = await open();
    expect(view(root)).toBe("chooser");
    expect(shell(root).hasAttribute("data-garment-fresh")).toBe(true);
  }, 60_000);

  const expectFreshChooser = (root: HTMLElement): void => {
    expect(stage(root)).toBe("start");
    expect(view(root)).toBe("chooser");
    expect(shell(root).hasAttribute("data-garment-fresh")).toBe(true);
    expect(root.querySelector(".garment-card[aria-pressed='true']")).toBeNull();
    // Nothing was ever saved, and the header does not say so.
    expect(get(root, "#project-persistence-state").textContent).toBe("Unsaved changes");
  };
  /** The journey a session stores once someone has been on Garment without continuing. */
  const stayedOnGarment = (): void => localStorage.setItem("patternworks_journey_v1", JSON.stringify({
    v: 4, step: "start", hasAdvancedFromGarment: false, exported: false, familiar: true,
    tutorial: { status: "suppressed", step: "garment" },
  }));

  it("reopens a never-saved first-run starter on the chooser", async () => {
    await open();
    expectFreshChooser(await open());
  }, 60_000);

  it("reopens a renamed, never-saved first-run starter on the chooser", async () => {
    await open();
    await workflow!.renameActiveStyle("Renamed starter");
    expectFreshChooser(await open());
  }, 60_000);

  it("keeps a style created in Projects chosen after it is renamed once", async () => {
    await open();
    const design = workflow!.snapshot.activeStyle.design;
    await workflow!.createStyle("Created", design, "first-run-default");
    await workflow!.renameActiveStyle("Created renamed");
    stayedOnGarment();
    expectSavedGarment(await open(), "garment-tee");
  }, 60_000);

  it("keeps a legacy-migrated style that was never saved again chosen", async () => {
    const legacy = mount();
    click(legacy, "#garment-hoodie");
    click(legacy, "#save-pattern");
    unmountApp();
    stayedOnGarment();
    expectSavedGarment(await open(), "garment-hoodie");
  }, 60_000);

  it("treats a locally saved design as chosen when projects are unavailable", () => {
    const first = mount();
    click(first, "#garment-hoodie");
    click(first, "#save-pattern");
    unmountApp();
    const root = mount();
    expect(view(root)).toBe("garment");
    expect(shell(root).hasAttribute("data-garment-fresh")).toBe(false);
  });
});
