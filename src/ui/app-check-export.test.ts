// @vitest-environment jsdom
// The Tee's Check and Export steps, mounted: the pattern stays drawn, one list says
// what blocks a file and agrees with every export control, and each download is
// confirmed once, beside its button.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { unmountApp } from "./app";
import { GARMENTS } from "../drafting";
import * as patternExports from "../export";
import { DEFAULT_APPEARANCE } from "./appearance";
import { materializeCustomSizeDesign } from "./custom-size-materialization";
import { getCaptureFieldDefinitions } from "./field-provenance";
import { addCaptureReadingForField, createMeasurementCaptureSession } from "./measurement-capture";
import { serialize, DEFAULT_WORKSPACE } from "./persist";
import { type ProjectWorkflow } from "./project-workflow";
import { mount, get, click, edit, ease, next, stage, verdict, rows, enabledExports, result, teeAtStyle, teeWithWideLogo, teeAtExport, openTeeWorkflow, useCheckExportHarness } from "../../test-support/app-check-export";

let workflow: ProjectWorkflow | null = null;
const { savedProjectTee } = useCheckExportHarness({ get: () => workflow, set: (next) => { workflow = next; } });

describe("Tee Check", () => {
  it("keeps the sleeve-cap correction and open disclosures when artwork advice is set aside", () => {
    const root = teeWithWideLogo();
    const bicep = '#controls-panel input[data-field="bicep"]';
    edit(root, bicep, "60");
    click(root, "#view-check");
    expect(rows(root, "blocker").filter((row) => row.includes("sleeve top (cap)"))).toHaveLength(1);
    expect(rows(root, "blocker").join()).not.toContain("Sleeve-cap ease:");
    expect(get(root, '[data-output-check="fail"]').textContent).toContain("Sleeve-cap ease");
    const checks = () => get<HTMLDetailsElement>(root, '[data-output-section="checks"]');
    const more = () => get<HTMLDetailsElement>(root, '[data-output-section="more"]');
    checks().open = true;
    more().open = true;
    const dismiss = get<HTMLButtonElement>(root, '[data-output-dismiss="surface-0-scale"]');
    dismiss.focus();
    dismiss.click();
    expect(checks().open).toBe(true);
    expect(more().open).toBe(true);
    expect(document.activeElement).toBe(get(root, "#output-title"));
    expect(rows(root, "dismissed").join()).toContain('Artwork "logo"');
    expect(rows(root, "blocker").join()).toContain("sleeve top (cap)");
    expect(enabledExports(root)).toEqual([]);
  }, 60_000);

  it("takes a custom-size Tee from the whole-run refusal to its size plan", async () => {
    workflow = await openTeeWorkflow();
    const at = "2026-11-30T00:00:00.000Z";
    const active = workflow.snapshot.activeStyle;
    await workflow.loadMeasurementCapture("tee");
    let capture = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", at, active.id);
    for (const [index, field] of getCaptureFieldDefinitions("tee").entries()) {
      capture = addCaptureReadingForField(capture, field.id, {
        id: webcrypto.randomUUID(),
        rawValue: String(field.defaultValue),
        enteredUnit: field.unit,
        provenance: field.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
        evidenceStatus: "UNCONFIRMED",
        sourceLabel: "Digital test measurements",
        captureMethod: null, capturedAt: null, measurer: null,
      }, new Date(Date.parse(at) + index + 1).toISOString());
    }
    await workflow.saveMeasurementCapture(capture, []);
    const design = materializeCustomSizeDesign(active.design, capture);
    await workflow.createCustomSizeStyle("One-size Tee", design);
    const root = mount({ projectWorkflow: workflow });
    click(root, "#journey-step-fit");
    next(root);
    expect(stage(root)).toBe("refine");
    const action = [...root.querySelectorAll<HTMLButtonElement>("[data-output-blocker]")]
      .find((button) => button.textContent === "Review size plan")!;
    expect(action.closest("li")!.textContent).toContain("All-size files need a size plan you have approved.");
    action.click();
    expect(stage(root)).toBe("fit");
    expect(document.activeElement).toBe(get(root, "#grade-plan-title"));
  }, 60_000);

  it("returns from Check to the first unfinished guided measurement", () => {
    const root = mount({ uiqGuidanceEnabled: true });
    click(root, "#garment-tee");
    click(root, "#journey-guided");
    expect(stage(root)).toBe("measure");
    const first = get<HTMLInputElement>(root, 'input[data-action="capture-edit-raw"]');
    const fieldId = first.dataset.fieldId;
    click(root, "#view-check");
    expect(stage(root)).toBe("refine");
    const action = [...root.querySelectorAll<HTMLButtonElement>("[data-output-blocker]")]
      .find((button) => button.textContent === "Fix guided readings")!;
    action.click();
    expect(stage(root)).toBe("measure");
    expect(document.activeElement).toBe(get(root, `input[data-action="capture-edit-raw"][data-field-id="${fieldId}"]`));
    expect(enabledExports(root)).toEqual([]);

    click(root, "#view-check");
    const guidance = get<HTMLButtonElement>(root, ".uiq-guidance-correction");
    expect(guidance.closest(".uiq-guidance-blocker")?.textContent).toContain("Review correction");
    guidance.click();
    expect(stage(root)).toBe("measure");
    expect(document.activeElement).toBe(get(root, `input[data-action="capture-edit-raw"][data-field-id="${fieldId}"]`));
    expect(enabledExports(root)).toEqual([]);
  }, 60_000);

  it("uses a displayed Check field correction to focus its own guided reading", () => {
    const root = mount();
    click(root, "#garment-tee");
    click(root, "#journey-step-measure");
    edit(root, '#controls-panel input[data-field="length"]', "");
    click(root, "#journey-guided");
    click(root, "#view-check");

    const fix = [...root.querySelectorAll<HTMLButtonElement>("[data-output-blocker]")]
      .find((button) => button.textContent === "Fix length");
    expect(fix?.closest("li")?.textContent).toContain("Length");
    fix!.click();
    const target = get<HTMLInputElement>(root, '[data-action="capture-edit-raw"][data-field-id="target.top-hps-to-hem"]');
    expect(stage(root)).toBe("measure");
    expect(document.activeElement).toBe(target);
    expect(enabledExports(root)).toEqual([]);
  }, 60_000);

  it("offers Measure when a failed draft cannot produce a Check report", () => {
    const root = teeAtStyle();
    const tee = GARMENTS.find((recipe) => recipe.name === "tee")!;
    vi.spyOn(tee, "draft").mockImplementation(() => { throw new Error("The draft could not be evaluated"); });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    click(root, "#view-check");
    expect(stage(root)).toBe("refine");
    expect(get(root, "[data-render-failed]").textContent).toContain("cannot be drawn");
    expect(rows(root, "blocker")).toEqual([expect.stringContaining("cannot be drawn")]);
    expect(enabledExports(root)).toEqual([]);
    const action = get<HTMLButtonElement>(root, "[data-output-blocker]");
    expect(action.textContent).toBe("Review Measure");
    action.click();
    expect(stage(root)).toBe("measure");
    expect(document.activeElement).toBe(get(root, "#controls-panel input[data-field]"));
  }, 60_000);

  it("revalidates the exact inputs after a pending history write before saving", async () => {
    const root = await savedProjectTee();
    const active = workflow!.snapshot.activeStyle;
    const writeHistory = workflow!.recordFieldHistory.bind(workflow);
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const write = vi.spyOn(workflow!, "recordFieldHistory").mockImplementationOnce(async (...args) => {
      await pending;
      return writeHistory(...args);
    });
    const length = '#controls-panel input[data-field="length"]';
    try {
      click(root, "#journey-step-measure");
      edit(root, length, "74");
      await vi.waitFor(() => expect(write).toHaveBeenCalled());
      click(root, "#save-pattern");
      edit(root, length, "");
      release();
      await vi.waitFor(() => expect(get(root, "#persist-status").textContent).toMatch(/Save failed: Length.*enter a number/));
      expect(workflow!.snapshot.activeStyle.revisionHeadId).toBe(active.revisionHeadId);
      expect(get<HTMLInputElement>(root, length).value).toBe("");
    } finally {
      release();
    }
  }, 60_000);

  it("updates a refused Save as each unfinished measurement is fixed", () => {
    const root = teeAtStyle();
    click(root, "#journey-step-measure");
    const chest = '#controls-panel input[data-field="chest"]';
    const bicep = '#controls-panel input[data-field="bicep"]';
    edit(root, chest, "");
    edit(root, bicep, "");
    click(root, "#save-pattern");
    const status = get(root, "#persist-status");
    expect(status.textContent).toContain("Chest: enter a number");
    edit(root, chest, "100");
    expect(status.textContent).toMatch(/Save failed: Bicep.*enter a number/);
    expect(localStorage.getItem("patternworks_save_v1")).toBeNull();
    edit(root, bicep, "38");
    expect(status.textContent).not.toContain("Save failed");
    click(root, "#save-pattern");
    expect(localStorage.getItem("patternworks_save_v1")).not.toBeNull();
  }, 60_000);

  it("shows one blocker and one advice beside the drawing, and the blocker's action leads to the fix", () => {
    const root = teeWithWideLogo();
    ease(root, "-8");
    next(root);

    expect(stage(root)).toBe("refine");
    expect(root.querySelector("#analysis-host svg")).not.toBeNull();
    expect(get(root, "#view-pattern").getAttribute("aria-pressed")).toBe("true");
    expect(verdict(root).dataset.verdict).toBe("blocked");
    expect(verdict(root).textContent).toMatch(/\b1 thing\b/);
    expect(rows(root, "blocker")).toEqual([expect.stringContaining("8 cm smaller than your chest")]);
    expect(rows(root, "advice").join()).toContain("Artwork \"logo\"");
    expect(rows(root, "blocker").join()).not.toContain("Artwork");
    expect(root.querySelector('#output-body [data-output-kind="blocker"] [data-output-dismiss]')).toBeNull();
    expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(true);
    expect(get<HTMLButtonElement>(root, "#journey-step-output").disabled).toBe(true);
    expect(enabledExports(root)).toEqual([]);
    expect(get(root, "#output-body").textContent).not.toContain("surface-0");

    expect(get(root, "[data-output-blocker='0']").textContent).toBe("Adjust ease");
    click(root, "[data-output-blocker='0']");
    expect(stage(root)).toBe("fit");
    expect(document.activeElement).toBe(get(root, '#controls-panel input[data-field="ease"]'));

    ease(root, "10");
    next(root);
    expect(verdict(root).dataset.verdict).toBe("review");
    expect(rows(root, "blocker")).toEqual([]);
    expect(rows(root, "advice").join()).toContain("Artwork \"logo\"");
    expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(false);

    next(root);
    expect(stage(root)).toBe("output");
    expect(verdict(root).dataset.verdict).toBe("clear");
    // Export repeats no check result and shows no success banner.
    expect(verdict(root).textContent).toBe("");
    expect(get(root, "#output-body").textContent).toBe("");
    expect(enabledExports(root)).toContain("export-pdf");
    expect(get(root, "[data-output-to-check]").textContent).toContain("See advice on Check");
    click(root, "[data-output-to-check]");
    expect(stage(root)).toBe("refine");
  });

  it("drops a set-aside note the moment it starts to block, and offers no Dismiss or Restore on it", () => {
    const root = teeAtStyle();
    ease(root, "17");
    next(root);
    expect(rows(root, "blocker")).toEqual([]);
    click(root, "[data-output-dismiss=\"ease\"]");
    expect(rows(root, "dismissed")).toHaveLength(1);
    click(root, "#journey-step-fit");
    ease(root, "-8");
    next(root);
    // The same field now blocks files: one blocker row, its one action, nothing to set aside.
    expect(rows(root, "blocker")).toHaveLength(1);
    expect(rows(root, "dismissed")).toEqual([]);
    expect(root.querySelector("#output-body [data-output-dismiss], #output-body [data-output-restore]")).toBeNull();
    expect(get(root, "#output-body").textContent).not.toMatch(/still blocks|Dismissed/);
    // Back above the usual range it is advice again, offered fresh.
    click(root, "#journey-step-fit");
    ease(root, "17");
    next(root);
    expect(rows(root, "dismissed")).toEqual([]);
    expect(root.querySelector("#output-body [data-output-dismiss=\"ease\"]")).not.toBeNull();
  });

  it("dismisses and restores advice without changing what may be exported", () => {
    const root = teeWithWideLogo();
    next(root);
    const advice = rows(root, "advice").length;
    click(root, '[data-output-dismiss="surface-0-scale"]');
    expect(rows(root, "advice")).toHaveLength(advice - 1);
    expect(rows(root, "dismissed").join()).toContain("Artwork \"logo\"");
    expect(document.activeElement).toBe(get(root, "#output-title"));
    click(root, '[data-output-restore="surface-0-scale"]');
    expect(rows(root, "advice")).toHaveLength(advice);
    expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(false);
  });

  it("opens the artwork setting an advice names", () => {
    const root = teeWithWideLogo();
    next(root);
    [...root.querySelectorAll<HTMLButtonElement>("[data-output-advice]")]
      .find((button) => button.textContent === "Review artwork size")!.click();
    expect(stage(root)).toBe("fit");
    expect((document.activeElement as HTMLElement).dataset.guidanceControl).toBe("surface-0-scale");
  });

  it("states a blank value's range and never says finite number, on Check or Save", () => {
    const root = teeAtStyle();
    click(root, "#journey-step-measure");
    edit(root, '#controls-panel input[data-field="chest"]', "");
    click(root, "#save-pattern");
    expect(get(root, "#persist-status").textContent).toBe("Save failed: Chest: enter a number from 60 to 160.");
    click(root, "#view-check");
    expect(stage(root)).toBe("refine");
    expect(rows(root, "blocker").join()).toContain("Chest: enter a number from 60 to 160.");
    expect(get(root, "#output-panel").textContent).not.toContain("finite number");
    click(root, "[data-output-blocker='0']");
    expect(document.activeElement).toBe(get(root, '#controls-panel input[data-field="chest"]'));
  });

  it("never reads as a pass while a reopened design has every export disabled", () => {
    const root = teeAtExport();
    unmountApp();
    root.remove();
    const again = mount();
    expect(verdict(again).dataset.verdict).toBe("blocked");
    expect(rows(again, "blocker")).toHaveLength(1);
    expect(get<HTMLButtonElement>(again, "#journey-next").disabled).toBe(true);
    expect(enabledExports(again)).toEqual([]);
    expect(get(again, "#analysis-host svg")).not.toBeNull();
    [...again.querySelectorAll<HTMLButtonElement>("[data-output-blocker]")]
      .find((button) => button.textContent === "Review Style")!.click();
    expect(stage(again)).toBe("fit");
    expect(document.activeElement).toBe(get(again, "#journey-next"));
  });

  it("leaves other garments with their own check view, export words and downloads", async () => {
    window.electronAPI = { saveFile: async () => ({ saved: true }) };
    const root = mount();
    click(root, "#garment-skirt");
    click(root, "#journey-step-fit");
    next(root);
    expect(stage(root)).toBe("refine");
    expect(get<HTMLElement>(root, "#output-panel").hidden).toBe(true);
    expect(get(root, "#view-check").getAttribute("aria-pressed")).toBe("true");
    next(root);
    expect(root.querySelector<HTMLElement>("#tee-export")!.hidden).toBe(true);
    expect(get(root, "#export-pdf").textContent).toBe("PDF");
    click(root, "#export-pdf");
    // The same one confirmation, at the button, and no card over the drawing.
    await vi.waitFor(() => expect(result(root, "export-pdf")).toContain("skirt-M.pdf"));
    expect(root.querySelector("#journey-celebration")).toBeNull();
  }, 30_000);
});

describe("Check reasons from a failed pattern check", () => {
  beforeEach(() => { document.body.innerHTML = ""; });
  it("keeps the drawing and offers Measure when guidance fails only after the Check panel is shown", async () => {
    const guidance = await import("../guidance");
    const original = guidance.guide;
    let root: HTMLElement | undefined;
    let failures = 0;
    // Check reads a copy of the cached guidance. Fail that read once, after
    // the panel is visible, while leaving the drawing and its earlier read intact.
    vi.spyOn(guidance, "guide").mockImplementation((...args) => {
      const notes = original(...args);
      const copy = notes.slice.bind(notes);
      notes.slice = (...range) => {
        if (root?.querySelector("#output-panel:not([hidden])") && failures === 0
          && new Error().stack?.includes("outputProblems")) {
          failures++;
          throw new Error("guidance unavailable");
        }
        return copy(...range);
      };
      return notes;
    });
    root = teeAtStyle();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    click(root, "#view-check");
    expect(failures).toBe(1);
    expect(stage(root)).toBe("refine");
    expect(root.querySelector("[data-render-failed]")).toBeNull();
    expect(root.querySelector("#analysis-host svg")).not.toBeNull();
    const generic = "✗ This garment cannot be drawn with these values. Check your measurements.";
    expect(rows(root, "blocker")[0]).toBe(generic);
    expect(enabledExports(root)).toEqual([]);
    const action = get<HTMLButtonElement>(root, "[data-output-blocker]");
    expect(action.textContent).toBe("Review Measure");
    action.click();
    expect(stage(root)).toBe("measure");
    expect(document.activeElement).toBe(get(root, "#controls-panel input[data-field]"));
    click(root, "#view-check");
    expect(rows(root, "blocker")).not.toContain(generic);
    expect(root.querySelector("[data-render-failed]")).toBeNull();
  }, 60_000);

  it("keeps the drawing and lists no A0 refusal when the A0 size estimate fails after the Export panel is shown", async () => {
    const root = teeAtStyle();
    const panel = get<HTMLElement>(root, "#output-panel");
    const original = patternExports.a0OversizedPieceNames;
    let failures = 0;
    vi.spyOn(patternExports, "a0OversizedPieceNames").mockImplementation((...args) => {
      if (!panel.hidden && failures === 0) { failures++; throw new Error("estimate unavailable"); }
      return original(...args);
    });
    next(root);
    expect(failures).toBe(1);
    expect(stage(root)).toBe("refine");
    expect(root.querySelector("[data-render-failed]")).toBeNull();
    expect(root.querySelector("#analysis-host svg")).not.toBeNull();
    expect(rows(root, "blocker")).toEqual([]);
    next(root);
    expect(stage(root)).toBe("output");
    expect(enabledExports(root)).toContain("export-pdf");
    expect(get<HTMLButtonElement>(root, "#export-a0").disabled).toBe(false);
  }, 60_000);

  it("keeps one blocker and one advice row when the browser reports which fields are visible", () => {
    const previous = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "checkVisibility");
    const asked: string[] = [];
    Object.defineProperty(HTMLElement.prototype, "checkVisibility", { configurable: true, value: function (this: HTMLElement) {
      asked.push(this.id || this.tagName);
      return this.closest("[hidden]") === null;
    } });
    try {
      const root = teeWithWideLogo();
      ease(root, "-8");
      next(root);
      expect(stage(root)).toBe("refine");
      expect(rows(root, "blocker")).toEqual([expect.stringContaining("8 cm smaller than your chest")]);
      expect(rows(root, "advice").join()).toContain("Artwork \"logo\"");
      expect(get<HTMLButtonElement>(root, "#journey-next").disabled).toBe(true);
      // The Check list asked the browser about the field slots it might repeat.
      expect(asked.some((name) => name === "ease-slot" || name === "INPUT")).toBe(true);
    } finally {
      if (previous) Object.defineProperty(HTMLElement.prototype, "checkVisibility", previous);
      else Reflect.deleteProperty(HTMLElement.prototype, "checkVisibility");
    }
  }, 60_000);

  it("takes the Add artwork button away when the garment stops being a Tee", () => {
    const root = teeAtExport();
    const add = (): HTMLButtonElement | null => root.querySelector<HTMLButtonElement>("#export-host [data-export-add-artwork]");
    expect(add()?.textContent).toBe("Add artwork");
    click(root, "#garment-skirt");
    expect(root.querySelector("#export-host [data-export-reason='export-surface-sheet']")).toBeNull();
    expect(add()).toBeNull();
    expect(root.querySelector("#export-host [data-export-add-artwork]")).toBeNull();
  }, 60_000);

  it("leaves opened print facts as they were while a Check edit has the files waiting for review", () => {
    const root = teeAtExport();
    const help = get<HTMLDetailsElement>(root, "#output-print-help");
    help.open = true;
    help.dispatchEvent(new Event("toggle"));
    const facts = help.textContent;
    expect(help.querySelectorAll("li").length).toBeGreaterThan(0);
    click(root, "#view-check");
    expect(stage(root)).toBe("refine");
    ease(root, "9");
    expect(get<HTMLButtonElement>(root, "#export-pdf").disabled).toBe(true);
    help.dispatchEvent(new Event("toggle"));
    expect(help.open).toBe(true);
    expect(help.textContent).toBe(facts);
  }, 60_000);

  it("lists a failed raglan seam as a blocker whose action leads to Measure", () => {
    localStorage.setItem("patternworks_save_v1", serialize({"neck":41,"chest":63.6,"shoulderWidth":39.7,"bicep":40.9,"length":84.2,"armholeDepth":18.7,"sleeveLength":45.7,"waist":72.9,"hip":146.5,"hipDepth":12.5,"crotchDepth":23.1,"thigh":78.7,"knee":49,"inseam":74.4,"ease":10,"strapWidth":10.9,"neckDrop":7.8,"neckWidthEase":-3.5} as never, "#3A4150", {},
      { ...DEFAULT_WORKSPACE, garment: "tee", teeConstruction: "raglan" }, DEFAULT_APPEARANCE, {}));
    const root = mount();
    click(root, "#journey-step-fit");
    click(root, "#view-check");
    const seam = [...root.querySelectorAll<HTMLButtonElement>("[data-output-blocker]")]
      .find((button) => button.closest("li")?.textContent?.includes("Front raglan seam (body ↔ sleeve): off by"));
    expect(seam?.closest("li")?.textContent).toContain("off by 0.9 cm (21.6 vs 22.5 cm)");
    expect(seam?.textContent).toBe("Review Measure");
    expect(enabledExports(root)).toEqual([]);
    seam!.click();
    expect(stage(root)).toBe("measure");
    expect(document.activeElement).toBe(get(root, "#controls-panel input[data-field]"));
  }, 60_000);
});
