// @vitest-environment jsdom
// The Tee's Check and Export steps, mounted: the pattern stays drawn, one list says
// what blocks a file and agrees with every export control, and each download is
// confirmed once, beside its button.
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { SHARE_UNCHECKED_NOTE } from "./check-export";
import { GARMENTS, STANDARD_M } from "../drafting";
import * as patternExports from "../export";
import { DEFAULT_APPEARANCE } from "./appearance";
import { materializeCustomSizeDesign } from "./custom-size-materialization";
import { getCaptureFieldDefinitions } from "./field-provenance";
import { addCaptureReadingForField, createMeasurementCaptureSession } from "./measurement-capture";
import { serialize, DEFAULT_WORKSPACE } from "./persist";
import { openProjectWorkflow, type ProjectWorkflow } from "./project-workflow";
import { PROJECT_STORES } from "./project-repository";
import { jcsSha256Hex } from "./style-revisions";

const roots: HTMLElement[] = [];
let workflow: ProjectWorkflow | null = null;

function mount(options?: Parameters<typeof mountApp>[1]): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  mountApp(root, options);
  roots.push(root);
  return root;
}
const get = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T =>
  root.querySelector<Element>(selector) as T;
const click = (root: ParentNode, selector: string): void => { get<HTMLElement>(root, selector).click(); };
const edit = (root: HTMLElement, selector: string, value: string): void => {
  const input = get<HTMLInputElement>(root, selector);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const ease = (root: HTMLElement, value: string): void => edit(root, '#controls-panel input[data-field="ease"]', value);
const next = (root: HTMLElement): void => click(root, "#journey-next");
const stage = (root: HTMLElement): string => get(root, "#infini-shell").dataset.stage!;
const verdict = (root: HTMLElement): HTMLElement => get(root, "#output-verdict");
const rows = (root: HTMLElement, kind: string): string[] =>
  [...root.querySelectorAll(`#output-body [data-output-kind="${kind}"] p`)].map((row) => row.textContent!);
const buttons = (root: HTMLElement): HTMLButtonElement[] =>
  [...root.querySelectorAll<HTMLButtonElement>('#export-host button[id^="export-"]')];
const enabledExports = (root: HTMLElement): string[] => buttons(root).filter((button) => !button.disabled).map((button) => button.id);
const result = (root: HTMLElement, id: string): string => root.querySelector(`[data-export-result="${id}"]`)?.textContent ?? "";
/** The words a screen reader gets as a control's description, from the ids it names. */
const described = (root: HTMLElement, id: string): string =>
  (get(root, `#${id}`).getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean)
    .map((target) => get(root, `#${target}`).textContent).join(" ");
const blockedReason = (root: HTMLElement): string => get(root, "#export-blocked-reason").textContent!;

function teeAtStyle(options?: Parameters<typeof mountApp>[1]): HTMLElement {
  const root = mount(options);
  click(root, "#garment-tee");
  click(root, "#journey-step-fit");
  return root;
}
/** A saved logo wider than the Tee: advice that never blocks a file. */
function teeWithWideLogo(): HTMLElement {
  localStorage.setItem("patternworks_save_v1", serialize(STANDARD_M, "#3A4150", {}, DEFAULT_WORKSPACE, DEFAULT_APPEARANCE, {
    "tee/Classic tee": { styleName: "Classic tee", placements: [{
      id: "logo", kind: "print", pieceRole: "front", widthCm: 60, heightCm: 20,
      transform: { dx: -14, dy: -18, scale: 1, rotationDeg: 0 }, zOrder: 0, sourceName: "",
    }] },
  }));
  return teeAtStyle();
}
function teeAtExport(options?: Parameters<typeof mountApp>[1]): HTMLElement {
  const root = teeAtStyle(options);
  next(root);
  next(root);
  expect(stage(root)).toBe("output");
  return root;
}

let blobs: Blob[] = [];
const created = URL.createObjectURL;
const revoked = URL.revokeObjectURL;
beforeEach(() => {
  localStorage.clear();
  blobs = [];
  URL.createObjectURL = vi.fn((blob: Blob) => { blobs.push(blob); return "blob:tee"; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});
afterEach(() => {
  unmountApp();
  roots.splice(0).forEach((root) => root.remove());
  workflow?.close();
  workflow = null;
  URL.createObjectURL = created;
  URL.revokeObjectURL = revoked;
  delete window.electronAPI;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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

describe("Tee Export", () => {
  it("keeps A0 limits in Check and takes the user to the tiled PDF after review", () => {
    vi.spyOn(patternExports, "a0OversizedPieceNames").mockReturnValue(["front"]);
    const root = teeAtStyle();
    next(root);
    const action = [...root.querySelectorAll<HTMLButtonElement>("#output-body button")]
      .find((button) => button.textContent === "Use the tiled PDF")!;
    expect(action.closest("li")!.textContent).toContain("front");
    expect(get<HTMLButtonElement>(root, "#export-a0").disabled).toBe(true);
    action.click();
    expect(stage(root)).toBe("refine");
    expect(document.activeElement).toBe(get(root, "#journey-next"));
    next(root);
    expect(stage(root)).toBe("output");
    expect(document.activeElement).toBe(get(root, "#export-pdf"));
    click(root, "#export-pdf");
    expect(result(root, "export-pdf")).toContain("tee-M.pdf");
    expect(blobs[blobs.length - 1]?.type).toBe("application/pdf");
  }, 60_000);

  it("gives a CAD correction on a rejected package and keeps the ordinary drawing files available", async () => {
    const root = teeAtExport();
    vi.spyOn(patternExports, "createDxfInterchangePackage").mockRejectedValueOnce(new Error("Recipe identity does not match"));
    click(root, "#export-cad-dxf");
    await vi.waitFor(() => expect(result(root, "export-cad-dxf")).toContain("Review Measure and Style, then export again."));
    expect(blobs).toHaveLength(0);
    click(root, "#export-svg");
    expect(result(root, "export-svg")).toContain("tee-M.svg");
    expect(blobs[blobs.length - 1]?.type).toBe("image/svg+xml");
  }, 60_000);

  it("confirms each download once, beside its button, naming the file", () => {
    const root = teeAtExport();
    click(root, "#export-pdf");
    expect(result(root, "export-pdf")).toBe("Download started: tee-M.pdf");
    expect(get(root, "#persist-status").textContent).toBe("");
    expect(root.querySelector("#journey-celebration")).toBeNull();
    click(root, "#export-svg");
    expect(result(root, "export-svg")).toBe("Download started: tee-M.svg");
    expect(result(root, "export-pdf")).toBe("Download started: tee-M.pdf");
    // Another size is another file: the earlier words would name the wrong one.
    const size = get<HTMLSelectElement>(root, "#export-size");
    size.value = "1";
    size.dispatchEvent(new Event("change"));
    expect(result(root, "export-pdf")).toBe("");
    expect(result(root, "export-svg")).toBe("");
  });

  it("says what to do when the browser will not start a file", () => {
    URL.createObjectURL = vi.fn(() => { throw new Error("blocked"); });
    const root = teeAtExport();
    click(root, "#export-dxf");
    const note = get(root, '[data-export-result="export-dxf"]');
    expect(note.textContent).toBe("The browser did not start tee-M.dxf. Press the button to try again.");
    expect(note.hasAttribute("data-failed")).toBe(true);
  });

  it.each([
    ["a saved file under its chosen name", async () => ({ saved: true, filePath: "C:\\Downloads\\mine.svg" }), "Saved: mine.svg"],
    ["a saved file with no path", async () => ({ saved: true }), "Saved: tee-M.svg"],
    ["a cancelled save", async () => ({ saved: false }), "Not saved: tee-M.svg. Press the button again and choose a location."],
    ["a failed save", async () => { throw new Error("disk"); }, "Not saved: tee-M.svg. Check the destination, then press the button again."],
  ])("reports %s from the desktop shell", async (_name, saveFile, words) => {
    window.electronAPI = { saveFile };
    const root = teeAtExport();
    click(root, "#export-svg");
    await vi.waitFor(() => expect(result(root, "export-svg")).toBe(words));
    expect(root.querySelector("#journey-celebration")).toBeNull();
    expect(get(root, "#persist-status").textContent).toBe("");
  }, 30_000);

  it("keeps every format behind one main download, with other formats closed", () => {
    const root = teeAtExport();
    expect(buttons(root).map((button) => button.id).sort()).toEqual([
      "export-a0", "export-cad-dxf", "export-dxf", "export-dxf-source-package", "export-pdf", "export-projector",
      "export-surface-sheet", "export-svg", "export-techpack", "export-tee-neckband", "export-tee-selected-techpack",
    ]);
    expect(get(root, "#export-pdf").textContent).toBe("Download PDF");
    expect(get(root, "#export-pdf").closest(".tee-export-primary")).not.toBeNull();
    expect(get(root, "#export-size").closest("#tee-export")).not.toBeNull();
    const more = get<HTMLDetailsElement>(root, "#output-more-formats");
    expect(more.open).toBe(false);
    for (const id of ["export-a0", "export-svg", "export-dxf", "export-projector", "export-surface-sheet",
      "export-tee-neckband", "export-cad-dxf", "export-dxf-source-package"]) {
      expect(more.contains(get(root, `#${id}`))).toBe(true);
    }
    // One Tech Pack section; its files wait in the reader footer (DZ-02).
    for (const id of ["export-tee-selected-techpack", "export-techpack"]) {
      expect(get(root, `#${id}`).closest("#tech-pack-reader footer")).not.toBeNull();
    }
    expect(get(root, "#tech-pack-card h3").textContent).toBe("Tech Pack");
    expect(get(root, "#production-pack-details").closest("[hidden]")).not.toBeNull();
    expect(get(root, "#export-cad-dxf").closest("#output-cad-more")).not.toBeNull();
    expect(root.querySelector("#infini-shell")!.textContent).not.toMatch(/does not show fit/);
    expect(root.querySelector("#export-host")!.textContent).not.toMatch(/surface-\d|receiver-compatibility|USER_|⌘|Finder/);
  });

  it("puts what to do where the main download was, with one reason for every file it stops", () => {
    const root = teeAtExport();
    expect(blockedReason(root)).toBe("");
    expect(get<HTMLElement>(root, "#output-fix").hidden).toBe(true);
    // A refusal the panel cannot name still has its reason, said by the PDF button.
    edit(root, '[data-tee-neckband-option]', "5");
    expect(get<HTMLElement>(root, '[data-export-format="export-pdf"]').hidden).toBe(false);
    expect(get<HTMLDetailsElement>(root, "#output-more-formats").open).toBe(true);
    expect(described(root, "export-tee-neckband")).toContain("75 to 90%");
    edit(root, '[data-tee-neckband-option]', "80");
    expect(described(root, "export-tee-neckband")).not.toContain("75 to 90%");
  });

  it("puts every control back for another garment", () => {
    const root = teeAtExport();
    const words = get(root, "#export-pdf-description").textContent;
    click(root, "#export-pdf");
    click(root, "#journey-step-start");
    click(root, "#garment-skirt");
    expect(get(root, "#export-pdf-description").textContent).not.toBe(words);
    expect(get(root, "#export-pdf").textContent).toBe("PDF");
    expect([...root.querySelectorAll('[data-export-scope="selected-size"] button')].map((button) => button.id))
      .toEqual(["export-svg", "export-dxf", "export-pdf", "export-a0", "export-tee-selected-techpack"]);
    expect([...root.querySelectorAll('[data-export-scope="whole-run"] button')].map((button) => button.id))
      .toEqual(["export-techpack", "export-projector"]);
    expect(get(root, "#export-size").closest(".export-size-context")).not.toBeNull();
    expect(get<HTMLElement>(root, "#tee-export").hidden).toBe(true);
    expect(root.querySelector("#export-host #output-cad-more")).toBeNull();
    expect(root.querySelectorAll("#export-host .export-reason")).toHaveLength(0);
    expect([...root.querySelectorAll("#export-host .export-result")].map((note) => note.textContent).join("")).toBe("");
    expect(get(root, "#dxf-interchange-panel").closest("#export-host")).not.toBeNull();
    expect(get<HTMLElement>(root, "#output-print-help").hidden).toBe(true);
  });

  it("shows print facts on demand that match the file the button downloads", async () => {
    const root = teeAtExport();
    const help = get<HTMLDetailsElement>(root, "#output-print-help");
    expect(help.querySelectorAll("li")).toHaveLength(0);
    help.open = true;
    help.dispatchEvent(new Event("toggle"));
    click(root, "#export-pdf");
    const pdf = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blobs[blobs.length - 1]!);
    });
    const pages = pdf.match(/\/Type\s*\/Page(?![a-zA-Z])/g)!.length;
    expect(help.textContent).toContain(`Pages: ${pages}.`);
    expect(help.textContent).toContain("A4 (210 × 297 mm)");
    expect(help.textContent).toContain("1 cm seams, 2 cm hems");
  }, 30_000);

  it("says beside a disabled file why, with the way to enable it", () => {
    const root = teeAtExport();
    expect(get<HTMLButtonElement>(root, "#export-surface-sheet").disabled).toBe(true);
    expect(described(root, "export-surface-sheet")).toContain("Add artwork");
    expect(get(root, "#audit-dxf-return").nextElementSibling!.textContent).toBe("Choose both files above to enable this check.");
    click(root, "[data-export-add-artwork]");
    expect(stage(root)).toBe("fit");
    expect(document.activeElement).toBe(get(root, "#logo-add"));
    expect(get<HTMLDetailsElement>(root, "#style-artwork").open).toBe(true);
  });

  it("marks only the neckband files when its settings block them, and leads to the setting", () => {
    const root = teeAtStyle();
    click(root, '[data-set-option="teeVNeckDropCm"]');
    next(root);
    next(root);
    edit(root, '[data-tee-neckband-option]', "5");
    expect(verdict(root).dataset.verdict).toBe("partly");
    expect(get<HTMLButtonElement>(root, "#export-tee-neckband").disabled).toBe(true);
    expect(get<HTMLButtonElement>(root, "#export-tee-selected-techpack").disabled).toBe(true);
    expect(get<HTMLButtonElement>(root, "#export-pdf").disabled).toBe(false);
    // The Tech Pack sits outside "More formats", so its reason does too.
    expect(described(root, "export-tee-selected-techpack")).toContain("neckband");
    expect(described(root, "export-tee-neckband")).not.toBe("");
    click(root, "#export-notes [data-output-note='0']");
    expect(document.activeElement).toBe(get(root, "[data-tee-neckband-option]"));
    expect(get<HTMLDetailsElement>(root, "#output-more-formats").open).toBe(true);
    // Check lists the files it stops.
    click(root, "#journey-step-refine");
    expect(rows(root, "blocker").join()).toContain("Blocks: Neckband SVG, Tech Pack for this size.");
  });

  it("lists a refused crew neckband setting as stopping only the neckband file", () => {
    const root = teeAtExport();
    edit(root, '[data-tee-neckband-option]', "5");
    expect(verdict(root).dataset.verdict).toBe("partly");
    // The setting's own line is the one reason; nothing repeats it beside the files.
    expect(get(root, "#export-notes").textContent).toBe("");
    expect(get<HTMLButtonElement>(root, "#export-pdf").disabled).toBe(false);
    const neckband = get<HTMLButtonElement>(root, "#export-tee-neckband");
    expect(neckband.disabled).toBe(true);
    const words = get(root, "#tee-neckband-control-error").textContent!;
    expect(words).toContain("75 to 90%");
    expect(described(root, "export-tee-neckband")).toContain(words);
    expect(get<HTMLButtonElement>(root, "#export-tee-selected-techpack").disabled).toBe(false);
    // The click guard behind it still refuses a forced press.
    neckband.disabled = false;
    click(root, "#export-tee-neckband");
    expect(result(root, "export-tee-neckband")).toBe(words);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    edit(root, '[data-tee-neckband-option]', "80");
    expect(verdict(root).dataset.verdict).toBe("clear");
    expect(neckband.disabled).toBe(false);
    expect(described(root, "export-tee-neckband")).not.toContain(words);
    click(root, "#export-tee-neckband");
    expect(result(root, "export-tee-neckband")).toBe("Download started: tee-M-neckband.svg");
  }, 30_000);

  it("opens a Check correction that lives on Export once the checks are marked reviewed", () => {
    const root = teeAtStyle();
    click(root, '[data-set-option="teeVNeckDropCm"]');
    next(root);
    expect(stage(root)).toBe("refine");
    edit(root, '[data-tee-neckband-option]', "5");
    // Before the review mark the row says what will happen, and the button leads to the review button.
    expect(rows(root, "blocker").join()).toContain("after you mark the checks reviewed");
    click(root, "[data-output-blocker='0']");
    expect(stage(root)).toBe("refine");
    expect(document.activeElement).toBe(get(root, "#journey-next"));
    next(root);
    expect(stage(root)).toBe("output");
    expect(document.activeElement).toBe(get(root, "[data-tee-neckband-option]"));
    expect(get<HTMLDetailsElement>(root, "#output-more-formats").open).toBe(true);
  }, 30_000);

  it("lists the two-neckline conflict once, with the action that takes one off", () => {
    const root = teeAtStyle();
    click(root, '[data-set-option="teeVNeckDropCm"]');
    click(root, '[data-set-option="teeScoopNeckDropCm"]');
    next(root);
    expect(rows(root, "blocker")).toEqual([expect.stringContaining("V neck and scoop neck are both on")]);
    expect(verdict(root).textContent).toMatch(/\b1 thing\b/);
    expect(get(root, "#output-body").textContent!.match(/V neck and scoop neck are both on/g)).toHaveLength(1);
    expect(get(root, "[data-output-blocker='0']").textContent).toBe("Fix neckline");
    click(root, "[data-output-blocker='0']");
    expect(stage(root)).toBe("fit");
    expect(document.activeElement).toBe(get(root, '[data-reset-option="teeScoopNeckDropCm"]'));
    (document.activeElement as HTMLButtonElement).click();
    next(root);
    expect(rows(root, "blocker")).toEqual([]);
  }, 30_000);

  it("confirms each production-pack file at its own button, inside the saved-version record", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    // The card names the saved version; Open makes the pack and opens the reader (DZ-03, DZ-05).
    expect(get(root, "#tech-pack-card").textContent).toContain("Version 1");
    expect(get(root, "#tech-pack-card").textContent).not.toMatch(/last saved version/);
    click(root, "#tech-pack-open");
    expect(document.activeElement).toBe(get(root, "#tech-pack-reader-title"));
    await vi.waitFor(() => expect(root.querySelector('[data-production-pack-download="pdf"]')).not.toBeNull(),
      { timeout: 20_000 });
    for (const kind of ["pdf", "archive"]) {
      click(root, `[data-production-pack-download="${kind}"]`);
      await vi.waitFor(() => expect(result(root, `pack-${kind}`)).toContain("Download started: "));
    }
    for (const kind of ["pdf", "archive"]) {
      const button = get(root, `[data-production-pack-download="${kind}"]`);
      expect((button.nextElementSibling as HTMLElement).dataset.exportResult).toBe(`pack-${kind}`);
    }
    expect(result(root, "pack-pdf")).toContain("production-pack.pdf");
    expect(result(root, "pack-archive")).toContain("-r1-techpack.zip");
    expect(get(root, '[data-production-pack-download="pdf"]').textContent).toBe("Production pack PDF · version 1");
    expect(get(root, '[data-production-pack-download="archive"]').textContent).toBe("Editable pack (ZIP) · version 1");
  }, 30_000);

  it("refuses an invalid save from the Tech Pack card and keeps the saved version", async () => {
    const root = await savedProjectTee();
    const saved = workflow!.snapshot.activeStyle.revisionHeadId;
    const length = '#controls-panel input[data-field="length"]';
    ease(root, "11");
    edit(root, length, "");
    click(root, "#view-check");
    const save = () => get<HTMLButtonElement>(root, "#tech-pack-card [data-pack-save]");
    expect(save().textContent).toBe("Save as version 2");
    save().click();

    expect(get(root, "#tech-pack-save-result").textContent).toMatch(/Save failed:.*Length/);
    expect(document.activeElement).toBe(save());
    expect(get(root, "#tech-pack-version-id").textContent).toContain("Version 1");
    expect(workflow!.snapshot.activeStyle.revisionHeadId).toBe(saved);
    expect(get<HTMLInputElement>(root, length).value).toBe("");
    expect(enabledExports(root)).toEqual([]);

    const recordHistory = workflow!.recordFieldHistory.bind(workflow);
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const history = vi.spyOn(workflow!, "recordFieldHistory").mockImplementationOnce(async (...args) => {
      await pending;
      return recordHistory(...args);
    });
    try {
      click(root, "#journey-step-measure");
      edit(root, length, "74");
      await vi.waitFor(() => expect(history).toHaveBeenCalled());
      click(root, "#view-check");
      save().click();
      expect(get(root, "#tech-pack-save-result").textContent).toBe("");
      edit(root, length, "");
      release();

      await vi.waitFor(() => expect(get(root, "#tech-pack-save-result").textContent)
        .toMatch(/Save failed:.*Length/));
      expect(workflow!.snapshot.activeStyle.revisionHeadId).toBe(saved);
      expect(get<HTMLInputElement>(root, length).value).toBe("");
      expect(document.activeElement).toBe(save());
    } finally {
      release();
    }
  }, 60_000);

  it("says the pattern changed since the saved version and saves it as the next version", async () => {
    const root = await savedProjectTee();
    const ease = get<HTMLInputElement>(root, "#input-ease");
    ease.value = "11";
    ease.dispatchEvent(new Event("input", { bubbles: true }));
    next(root);
    next(root);
    const card = (): string => get(root, "#tech-pack-card").textContent!;
    expect(card()).toContain("Pattern changed");
    expect(card()).toContain("Save first to include your newer changes.");
    expect(get(root, "#tech-pack-card [data-pack-save]").textContent).toBe("Save as version 2");
    click(root, "#tech-pack-card [data-pack-save]");
    await vi.waitFor(() => expect(root.querySelector("#tech-pack-card [data-pack-save]")).toBeNull(), { timeout: 20_000 });
    expect(card()).toContain("Version 2");
    expect(card()).toContain("Latest · matches pattern");
    expect(card()).toContain("Changed from version 1: Ease 10 cm → 11 cm");
  }, 30_000);

  it("says at the Tech Pack share, passing or blocked, that it is no sign the checks passed", async () => {
    const root = await projectTee();
    const line = SHARE_UNCHECKED_NOTE;
    click(root, "#studio-nav-projects");
    get<HTMLDetailsElement>(root, ".project-manager-details").open = true;
    get(root, ".project-manager-details").dispatchEvent(new Event("toggle"));
    await vi.waitFor(() => expect(root.querySelector("[data-share-unchecked]")?.textContent).toBe(line));
    click(root, "#studio-nav-design");
    ease(root, "-8");
    click(root, "#studio-nav-projects");
    await vi.waitFor(() => expect(root.querySelector("[data-share-unchecked]")?.textContent).toBe(line));
  }, 30_000);

  it("names the blocker where Freeze is refused and leads back to Check", async () => {
    const root = await projectTee();
    ease(root, "-8");
    next(root);
    click(root, "#studio-nav-projects");
    get<HTMLDetailsElement>(root, ".project-manager-details").open = true;
    get(root, ".project-manager-details").dispatchEvent(new Event("toggle"));
    await vi.waitFor(() => expect(root.querySelector("[data-project-show-checks]")).not.toBeNull());
    expect(get<HTMLButtonElement>(root, '[data-project-action="freeze-outputs"]').disabled).toBe(true);
    click(root, "[data-project-show-checks]");
    expect(stage(root)).toBe("refine");
    expect(document.activeElement).toBe(get(root, "#output-title"));
  }, 30_000);

  it("links Export to Freeze and to the style name the production pack will carry", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    // Edit name: the Style name only, saved alone as the next version (DZ-07, DZ-Q1 = A).
    expect(get(root, "#tech-pack-card").textContent).toContain("Style name: not set");
    click(root, "#tech-pack-card [data-pack-edit-name]");
    const input = get<HTMLInputElement>(root, "#tech-pack-name-input");
    expect(document.activeElement).toBe(input);
    expect(get(root, "#tech-pack-name-dialog").querySelectorAll("input")).toHaveLength(1);
    input.value = "Weekend tee";
    get<HTMLFormElement>(root, "#tech-pack-name-dialog form").dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.waitFor(() => expect(get(root, "#tech-pack-card").textContent).toContain("Version 2 · Weekend tee"), { timeout: 20_000 });
    expect(root.querySelector("#tech-pack-name-dialog")).toBeNull();
    expect((document.activeElement as HTMLElement).hasAttribute("data-pack-edit-name")).toBe(true);
    // The name keeps its honest status: nothing is sourced, confirmed or valid.
    const field = workflow!.snapshot.activeStyle.techPack.cover.styleName;
    expect([field.value, field.provenance, field.evidenceStatus, field.validationStatus, field.sourceRef, field.method])
      .toEqual(["Weekend tee", "UNRESOLVED", "UNCONFIRMED", "INVALID", null, null]);
    expect(get(root, "#output-freeze-link").textContent).toBe("Keep a copy of version 2's files");
    click(root, "#output-freeze-link");
    expect(get(root, "#infini-shell").dataset.studioRoute).toBe("projects");
    expect((document.activeElement as HTMLElement).dataset.projectAction).toBe("freeze-outputs");
  }, 30_000);
});

describe("Saved-version files and the unsaved draft (S1347 QC)", () => {
  const rename = async (root: HTMLElement, name: string): Promise<void> => {
    click(root, "#tech-pack-card [data-pack-edit-name]");
    get<HTMLInputElement>(root, "#tech-pack-name-input").value = name;
    get<HTMLFormElement>(root, "#tech-pack-name-dialog form").dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.waitFor(() => expect(get(root, "#tech-pack-card").textContent).toContain(name), { timeout: 20_000 });
  };
  const save = async (root: HTMLElement): Promise<void> => {
    click(root, "#tech-pack-card [data-pack-save]");
    await vi.waitFor(() => expect(root.querySelector("#tech-pack-card [data-pack-save]")).toBeNull(), { timeout: 20_000 });
  };
  const head = () => {
    const { activeStyle, styleRevisions } = workflow!.snapshot;
    return styleRevisions.find((item) => item.revisionId === activeStyle.revisionHeadId)!;
  };

  it("keeps an unsaved V-neck neckband setting out of both version-labelled Tech Pack PDFs", async () => {
    const root = await projectTee();
    click(root, '[data-set-option="teeVNeckDropCm"]');
    next(root);
    next(root);
    await save(root);
    const download = async (id: string): Promise<string> => {
      const before = blobs.length;
      click(root, `#${id}`);
      expect(blobs).toHaveLength(before + 1);
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsText(blobs[before]!);
      });
    };
    const ids = ["export-tee-selected-techpack", "export-techpack"];
    const saved = [await download(ids[0]!), await download(ids[1]!)];
    // The words on the page, with the PDF's line wrapping taken out.
    const words = (pdf: string): string => [...pdf.matchAll(/\((.*?)\) Tj/g)].map((match) => match[1]).join(" ").replace(/\s+/g, " ");
    expect(words(saved[0]!)).toContain("at 75%");
    expect(words(saved[0]!)).toContain("Finished width 2.0 cm");
    edit(root, '[data-tee-neckband-option="teeNeckbandLengthPercent"]', "85");
    edit(root, '[data-tee-neckband-option="teeNeckbandFinishedWidthCm"]', "2.6");
    expect(get(root, "#tech-pack-card").textContent).toContain("Save first");
    expect(await download(ids[0]!)).toBe(saved[0]);
    expect(await download(ids[1]!)).toBe(saved[1]);
    // The all-sizes file prints no band figures; a refused value must not change it either.
    edit(root, '[data-tee-neckband-option="teeNeckbandLengthPercent"]', "5");
    expect(await download(ids[1]!)).toBe(saved[1]);
    // Once saved, the newer settings are in the files.
    edit(root, '[data-tee-neckband-option="teeNeckbandLengthPercent"]', "85");
    await save(root);
    const newer = words(await download(ids[0]!));
    expect(newer).toContain("at 85%");
    expect(newer).toContain("Finished width 2.6 cm");
  }, 60_000);

  it.each([
    ["geometry that cannot be drawn", { length: ["40", "70"], armholeDepth: ["40", "24"] }],
    ["Ease -8", { ease: ["-8", "10"] }],
  ] as const)("makes no Tech Pack PDF from a saved version that fails Check: %s", async (_name, values) => {
    const root = await projectTee();
    const field = (id: string): string => `#controls-panel input[data-field="${id}"]`;
    const set = (index: 0 | 1): void => Object.entries(values)
      .forEach(([id, pair]) => edit(root, field(id), pair[index]));
    set(0);
    click(root, "#save-pattern");
    await vi.waitFor(() => expect(head().revisionNumber).toBe(2), { timeout: 20_000 });
    set(1);
    click(root, "#journey-step-fit");
    next(root);
    next(root);
    expect(stage(root)).toBe("output");

    for (const id of ["export-tee-selected-techpack", "export-techpack"]) {
      click(root, `#${id}`);
      expect(result(root, id)).toBe(
        "No file was made. Version 2 has values that fail Check. Fix them and save a new version.");
    }
    expect(blobs).toHaveLength(0);
    for (const [id, pair] of Object.entries(values)) {
      expect(get<HTMLInputElement>(root, field(id)).value).toBe(pair[1]);
    }
    expect(head().revisionNumber).toBe(2);
    // The draft still passes: its own pattern file, then its saved version's Tech Packs.
    click(root, "#export-pdf");
    expect(blobs).toHaveLength(1);
    await save(root);
    click(root, "#export-tee-selected-techpack");
    click(root, "#export-techpack");
    expect(blobs).toHaveLength(3);
  }, 60_000);

  describe("with the Tech Pack reader open (S1347 R4)", () => {
    // A throw inside a listener reaches the window, not the test that clicked.
    const errors: string[] = [];
    const note = (event: ErrorEvent): void => { errors.push(event.message); };
    beforeEach(() => { errors.length = 0; window.addEventListener("error", note); });
    afterEach(() => window.removeEventListener("error", note));
    const reader = (root: HTMLElement): HTMLElement => get(root, "#tech-pack-reader");
    const open = (root: HTMLElement): boolean => reader(root).hasAttribute("open");
    const labels = (root: HTMLElement): string[] =>
      ["export-tee-selected-techpack", "export-techpack"].map((id) => get(root, `#${id}`).textContent!);
    const shortcut = (root: HTMLElement, key: string): void => {
      get(root, "#tech-pack-reader-title").dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: true, bubbles: true }));
    };
    const versionLabels = (number: number): string[] =>
      [`Tech Pack PDF · size M · version ${number}`, `Tech Pack PDF · all sizes · version ${number}`];
    /** Version 1, then one edit for each value, then the reader open on Export. */
    const readerAfter = async (...values: string[]): Promise<HTMLElement> => {
      const root = await savedProjectTee();
      values.forEach((value) => ease(root, value));
      click(root, "#journey-step-fit");
      next(root);
      next(root);
      click(root, "#tech-pack-open");
      expect(open(root)).toBe(true);
      return root;
    };

    it("saves from the reader and shows the new version and its downloads", async () => {
      const root = await readerAfter("11");
      const originalOpener = get(root, "#tech-pack-open");
      click(reader(root), "[data-pack-save]");
      await vi.waitFor(() => expect(reader(root).querySelector(".tech-pack-reader__heading p")!.textContent)
        .toMatch(/^Version 2 · .*Latest · matches your pattern/), { timeout: 20_000 });
      expect(open(root)).toBe(true);
      expect(labels(root)).toEqual(versionLabels(2));
      expect(document.activeElement).toBe(get(root, "#tech-pack-reader-title"));
      click(root, "#export-tee-selected-techpack");
      expect(blobs).toHaveLength(1);
      expect(originalOpener.isConnected).toBe(false);
      const dialog = get<HTMLDialogElement>(root, "#tech-pack-reader");
      const close = vi.fn(() => dialog.removeAttribute("open"));
      Object.defineProperty(dialog, "close", { configurable: true, value: close });
      click(dialog, '[data-tech-pack-reader="close"]');
      expect(close).toHaveBeenCalledOnce();
      expect(open(root)).toBe(false);
      expect(document.activeElement).toBe(get(root, "#tech-pack-open"));
      expect(errors).toEqual([]);
    }, 60_000);

    it("closes onto Check when Undo restores a failing value", async () => {
      const root = await readerAfter("-8", "12");
      shortcut(root, "z");
      expect(get<HTMLInputElement>(root, '#controls-panel input[data-field="ease"]').value).toBe("-8");
      expect(errors).toEqual([]);
      expect(open(root)).toBe(false);
      expect(stage(root)).toBe("refine");
      expect(root.querySelector("[inert]")).toBeNull();
      expect(get<HTMLButtonElement>(root, "#export-tee-selected-techpack").disabled).toBe(true);
      expect(get<HTMLButtonElement>(root, "#export-techpack").disabled).toBe(true);
    }, 60_000);

    it("closes onto Check on Undo and Redo of passing values, and reopens correctly", async () => {
      const root = await readerAfter("11", "12");
      const reopened = (): void => {
        expect(errors).toEqual([]);
        expect(open(root)).toBe(false);
        expect(stage(root)).toBe("refine");
        // The restored value's review marks were never given, so the style is confirmed again.
        click(root, "#journey-step-fit");
        next(root);
        next(root);
        expect(stage(root)).toBe("output");
        click(root, "#tech-pack-open");
        expect(reader(root).querySelector(".tech-pack-reader__heading p")!.textContent).toMatch(/^Version 1 · /);
        expect(labels(root)).toEqual(versionLabels(1));
        expect(get<HTMLButtonElement>(root, "#export-techpack").disabled).toBe(false);
      };
      shortcut(root, "z");
      reopened();
      shortcut(root, "y");
      reopened();
    }, 60_000);

    it("closes when the window becomes phone sized", async () => {
      const root = await readerAfter("11");
      const width = window.innerWidth;
      try {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 760 });
        window.dispatchEvent(new Event("resize"));
        expect(open(root)).toBe(false);
        expect(root.querySelector(".tech-pack-presentation > #tech-pack-reader")).toBeNull();
        expect(errors).toEqual([]);
      } finally {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
      }
    }, 60_000);
  });

  describe("across the 760 px boundary (S1347 R5)", () => {
    const width = window.innerWidth;
    const resize = (value: number): void => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value });
      window.dispatchEvent(new Event("resize"));
    };
    afterEach(() => { Object.defineProperty(window, "innerWidth", { configurable: true, value: width }); });
    /** Everything on Export that says which version a Tech Pack file comes from. */
    const exportFacts = (root: HTMLElement): unknown => ({
      card: root.querySelector("#tech-pack-card")!.textContent!.replace(/saved [^·]+·/, ""),
      inTeeLayout: ["export-tee-selected-techpack", "export-techpack"]
        .map((id) => get(root, `#${id}`).closest("#tech-pack-reader") !== null),
      buttons: ["export-pdf", "export-tee-selected-techpack", "export-techpack"].map((id) => {
        const button = get<HTMLButtonElement>(root, `#${id}`);
        return [button.textContent, button.disabled];
      }),
    });

    it("keeps Export's version labels and Save first after a redraw at phone width", async () => {
      const root = await savedProjectTee();
      ease(root, "11");
      next(root);
      next(root);
      const fresh = exportFacts(root);
      expect(JSON.stringify(fresh)).toContain("Tech Pack PDF · all sizes · version 1");
      expect(JSON.stringify(fresh)).toContain("Save first to include your newer changes.");
      for (const theme of ["dark", "light"]) {
        resize(760);
        click(root, `[data-theme-option="${theme}"]`);
        resize(761);
        expect(exportFacts(root)).toEqual(fresh);
      }
      // A redraw on the wide side, then crossing with none on the narrow side.
      click(root, '[data-theme-option="dark"]');
      resize(760);
      resize(1024);
      expect(exportFacts(root)).toEqual(fresh);
    }, 60_000);

    it("keeps typing, focus, Undo and zoom through the crossing", async () => {
      const root = await projectTee();
      ease(root, "11");
      click(root, '[data-inspection-zoom="in"]');
      const zoom = get(root, "#inspection-zoom").textContent;
      const field = get<HTMLInputElement>(root, '#controls-panel input[data-field="ease"]');
      const hem = get<HTMLInputElement>(root, "#hem-length");
      field.focus();
      field.value = "12";
      field.dispatchEvent(new Event("input", { bubbles: true }));
      hem.value = "7";
      for (const value of [760, 761]) {
        resize(value);
        expect(get(root, '#controls-panel input[data-field="ease"]')).toBe(field);
        expect(field.value).toBe("12");
        expect(hem.value).toBe("7");
        expect(document.activeElement).toBe(field);
        expect(get(root, "#inspection-zoom").textContent).toBe(zoom);
        expect(get<HTMLButtonElement>(root, "#undo-pattern").disabled).toBe(false);
      }
      // The phone layout hides the field and the browser drops focus; widening gives it back.
      resize(760);
      field.blur();
      resize(761);
      expect(document.activeElement).toBe(field);
      click(root, "#undo-pattern");
      expect(get<HTMLInputElement>(root, '#controls-panel input[data-field="ease"]').value).toBe("11");
    }, 60_000);
  });

  it("saves a name without the draft's field history, which the next Save then records", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    const before = head();
    edit(root, '#controls-panel input[data-field="length"]', "74");
    const draftLength = (): boolean => workflow!.snapshot.fieldObservations
      .find((record) => record.styleId === workflow!.snapshot.activeStyle.id)!
      .observations.some((item) => item.canonicalValue === 74);
    await vi.waitFor(() => expect(draftLength()).toBe(true), { timeout: 20_000 });
    click(root, "#journey-step-refine");
    next(root);

    await rename(root, "Weekend tee");
    expect(head().revisionNumber).toBe(2);
    expect(head().payload.design.measurements.length).toBe(70);
    expect(head().payload.fieldObservations).toEqual(before.payload.fieldObservations);
    expect(draftLength()).toBe(true);
    expect(get<HTMLInputElement>(root, '#controls-panel input[data-field="length"]').value).toBe("74");

    await save(root);
    expect(head().payload.design.measurements.length).toBe(74);
    expect(head().payload.fieldObservations.observations.some((item) => item.canonicalValue === 74)).toBe(true);
  }, 60_000);

  it("marks Finished chest as changed only when the figure moved", async () => {
    const root = await projectTee();
    click(root, '[data-set-option="chestEase"]');
    next(root);
    next(root);
    await save(root);
    const finished = (): string => [...root.querySelectorAll("#tech-pack-reader tr")]
      .find((row) => row.querySelector("th")?.textContent === "Finished chest")!.querySelector("td")!.textContent!;
    const read = async (): Promise<string> => {
      click(root, "#tech-pack-open");
      const words = finished();
      click(root, '#tech-pack-reader [data-tech-pack-reader="close"]');
      return words;
    };
    click(root, "#journey-step-measure");
    ease(root, "5");
    click(root, "#journey-step-refine");
    next(root);
    await save(root);
    expect(await read()).toBe("110 cm");
    click(root, "#journey-step-measure");
    edit(root, '#controls-panel input[data-field="chest"]', "102");
    click(root, "#journey-step-refine");
    next(root);
    await save(root);
    expect(await read()).toBe("112 cm · changed");
  }, 60_000);
});

async function openTeeWorkflow(): Promise<ProjectWorkflow> {
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  return openProjectWorkflow({
    repositoryOptions: { name: `tee-output-${Date.now()}-${Math.random()}`, factory: new IDBFactory(),
      crypto: webcrypto as unknown as Crypto },
    storage: localStorage,
    now: () => "2026-11-30T00:00:00.000Z",
  });
}

async function projectTee(): Promise<HTMLElement> {
  workflow = await openTeeWorkflow();
  const root = teeAtStyle({ projectWorkflow: workflow });
  await vi.waitFor(() => expect(get(root, "#project-persistence-state").textContent).toBeTruthy());
  return root;
}

async function savedProjectTee(): Promise<HTMLElement> {
  const root = await projectTee();
  const status = get<HTMLElement>(root, "#project-persistence-state");
  expect(status.textContent).toBe("Unsaved changes");
  const initial = workflow!.snapshot.activeStyle;
  click(root, "#save-pattern");
  await vi.waitFor(() => expect(status.dataset.state).toBe("saved"), { timeout: 20_000 });
  const loaded = await workflow!.repository.readActiveProject();
  expect(loaded?.activeStyle.design).toEqual(initial.design);
  expect(loaded?.styleRevisions.find((row) => row.revisionId === loaded.activeStyle.revisionHeadId)?.revisionNumber).toBe(1);
  return root;
}

describe("Tech Pack refused save", () => {
  it("keeps the details open, marks the field and focuses it", async () => {
    const root = await projectTee();
    click(root, "#studio-nav-projects");
    get<HTMLDetailsElement>(root, ".project-manager-details").open = true;
    get(root, ".project-manager-details").dispatchEvent(new Event("toggle"));
    await vi.waitFor(() => expect(root.querySelector('[data-t01-field="cover.styleName"]')).not.toBeNull());
    const row = (): HTMLElement => get(root, '[data-t01-field="cover.styleName"]');
    const set = (property: string, value: string): void => {
      const control = get<HTMLInputElement>(row(), `[data-t01-field-property="${property}"]`);
      control.value = value;
      control.dispatchEvent(new Event("input", { bubbles: true }));
      control.dispatchEvent(new Event("change", { bubbles: true }));
    };
    set("provenance", "USER_SELECTED");
    set("value", "Weekend tee");
    set("method", "typed");
    set("capturedAt", "today");
    get<HTMLDetailsElement>(row(), "details.t01-controls").open = false;
    click(root, '[data-project-action="save-tech-pack"]');

    await vi.waitFor(() => expect(get(root, "#project-manager-status").textContent).toContain("Captured at"));
    await vi.waitFor(() => expect(get<HTMLDetailsElement>(row(), "details.t01-controls").open).toBe(true));
    const at = get<HTMLInputElement>(row(), '[data-t01-field-property="capturedAt"]');
    expect(at.value).toBe("today");
    expect(at.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(at);
    set("capturedAt", "2026-11-30T16:30:00.000Z");
    expect(get(row(), '[data-t01-field-property="capturedAt"]').hasAttribute("aria-invalid")).toBe(false);
  }, 30_000);
});

describe("Tech Pack style name from Export (S1347)", () => {
  it("keeps the saved Pack version when a name is blank, unchanged, or cannot be written", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    expect(stage(root)).toBe("output");
    const saved = () => workflow!.repository.readActiveProject();
    const previous = await saved();
    const initialId = previous!.activeStyle.revisionHeadId;
    const dialog = () => root.querySelector<HTMLDialogElement>("#tech-pack-name-dialog");
    const input = () => get<HTMLInputElement>(dialog()!, "#tech-pack-name-input");
    const send = () => click(dialog()!, "[data-name-save]");
    click(root, "[data-pack-edit-name]");

    input().value = "   ";
    send();
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(get(dialog()!, "#tech-pack-name-error").textContent).toBe("Type a name, or Cancel.");
    expect(document.activeElement).toBe(input());
    expect((await saved())!.activeStyle.revisionHeadId).toBe(initialId);

    const fail = vi.spyOn(workflow!.repository, "saveProjectBundle").mockRejectedValueOnce(new Error("This device is read-only."));
    input().value = "Workshop tee";
    send();
    await vi.waitFor(() => expect(get(dialog()!, "#tech-pack-name-save-result").textContent).toMatch(/^Not saved\./));
    expect(input().getAttribute("aria-invalid")).toBeNull();
    expect(document.activeElement).toBe(get(dialog()!, "[data-name-save]"));
    expect((await saved())!.activeStyle.revisionHeadId).toBe(initialId);

    send();
    await vi.waitFor(() => expect(dialog()).toBeNull());
    const current = (await saved())!.activeStyle;
    expect(current.revisionHeadId).not.toBe(initialId);
    expect(current.design).toEqual(previous!.activeStyle.design);
    expect(current.techPack.cover.styleName.value).toBe("Workshop tee");
    const writes = fail.mock.calls.length;

    click(root, "[data-pack-edit-name]");
    expect(input().value).toBe("Workshop tee");
    send();
    expect(dialog()).toBeNull();
    expect(fail).toHaveBeenCalledTimes(writes);
    expect((await saved())!.activeStyle.revisionHeadId).toBe(current.revisionHeadId);
  }, 60_000);


  it("saves the name beside the edited row, goes back to Export and shows the saved name there at once", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    expect(stage(root)).toBe("output");
    // The advanced route from the name dialog opens the unchanged Projects specification.
    click(root, "[data-pack-edit-name]");
    click(root, "[data-name-advanced]");
    await vi.waitFor(() => expect(root.querySelector('[data-t01-field="cover.styleName"]')).not.toBeNull());
    const row = (): HTMLElement => get(root, '[data-t01-field="cover.styleName"]');
    const set = (property: string, value: string): void => {
      const control = get<HTMLInputElement>(row(), `[data-t01-field-property="${property}"]`);
      control.value = value;
      control.dispatchEvent(new Event("input", { bubbles: true }));
      control.dispatchEvent(new Event("change", { bubbles: true }));
    };
    set("value", "Weekend tee");
    // The same Save follows the edited row, so it is in reach without scrolling back up.
    expect(row().nextElementSibling!.textContent).toBe("Save specification");
    expect(row().nextElementSibling!.getAttribute("data-project-action")).toBe("save-tech-pack");
    // A name typed alone saves (owner decision DZ-Q1 = A), still not sourced.
    (row().nextElementSibling as HTMLButtonElement).click();
    await vi.waitFor(() => expect(get(root, "#project-manager-status").textContent).toMatch(/^Saved as version r2\./));
    click(root, "[data-project-back-to-export]");
    expect(get(root, "#infini-shell").dataset.studioRoute).toBe("design");
    expect(stage(root)).toBe("output");
    expect(get(root, "#tech-pack-card").textContent).toContain("Version 2 · Weekend tee");
  }, 30_000);
});

it("reads the focused inline Pack and discards its second saved read when leaving Export", async () => {
  const root = await savedProjectTee();
  next(root);
  next(root);
  expect(stage(root)).toBe("output");
  const opener = get<HTMLButtonElement>(root, "[data-inline-pack-read]");
  const panel = get<HTMLElement>(root, "[data-inline-pack-region]");
  const close = () => click(panel, "[data-inline-pack-close]");
  const rectangle = new DOMRect(600, 120, 128, 32);
  Object.defineProperty(opener, "getClientRects", { value: () => ({
    0: rectangle, length: 1, item: (index: number) => index === 0 ? rectangle : null,
  }) });
  const repository = workflow!.repository;
  const loadProject = repository.loadProject.bind(repository);
  const reads = vi.spyOn(repository, "loadProject");
  opener.click();
  await vi.waitFor(() => expect(panel.hidden).toBe(false));
  expect(reads).toHaveBeenCalledTimes(2);
  const heading = get(panel, "#inline-pack-title");
  expect(heading.textContent).toBe("Production pack for saved version 1");
  expect(document.activeElement).toBe(heading);
  heading.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  expect(panel.hidden).toBe(true);
  expect(document.activeElement).toBe(opener);

  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  reads.mockClear().mockImplementationOnce(loadProject).mockImplementationOnce(async (id) => {
    const original = await loadProject(id);
    await gate;
    return original;
  });
  try {
    opener.click();
    await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(2));
    get<HTMLButtonElement>(root, "#journey-step-measure").focus();
    click(root, "#journey-step-measure");
    expect(stage(root)).toBe("measure");
    release();
    await reads.mock.results[1]!.value;
    expect(panel.hidden).toBe(true);
    expect(panel.childElementCount).toBe(0);
    expect(root.querySelector("#inline-pack-title")).toBeNull();
    expect(document.activeElement).not.toBe(opener);

    click(root, "#journey-step-fit");
    next(root);
    next(root);
    opener.click();
    await vi.waitFor(() => expect(panel.hidden).toBe(false));
    expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1");
    close();
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(opener);
  } finally {
    release();
  }
}, 60_000);


describe("Saved Pack reader recovery", () => {
  it("drops a pending inline Pack read when the selected preset changes", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    const opener = get<HTMLButtonElement>(root, "[data-inline-pack-read]");
    const panel = get<HTMLElement>(root, "[data-inline-pack-region]");
    vi.spyOn(opener, "getClientRects").mockReturnValue([new DOMRect(20, 20, 100, 32)] as unknown as DOMRectList);
    const repository = workflow!.repository;
    const loadProject = repository.loadProject.bind(repository);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const reads = vi.spyOn(repository, "loadProject").mockImplementationOnce(loadProject)
      .mockImplementationOnce(async (id) => {
        const loaded = await loadProject(id);
        await gate;
        return loaded;
      });
    try {
      opener.click();
      await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(2));
      click(root, "#tech-pack-open");
      const reader = get<HTMLDialogElement>(root, "#tech-pack-reader");
      const preset = () => get<HTMLSelectElement>(root, "#production-pack-preset");
      await vi.waitFor(() => expect(preset()?.disabled).toBe(false), { timeout: 20_000 });
      const prior = preset().value;
      const replacement = [...preset().options].find((item) => item.value !== prior)!.value;
      preset().value = replacement;
      preset().dispatchEvent(new Event("change", { bubbles: true }));
      expect(preset().value).toBe(replacement);
      click(reader, '[data-tech-pack-reader="close"]');
      release();
      await reads.mock.results[1]!.value;
      await vi.waitFor(() => expect(get(root, "[data-inline-pack-status]").textContent).toBe(""));
      expect(panel.hidden).toBe(true);
      expect(panel.childElementCount).toBe(0);

      opener.click();
      await vi.waitFor(() => expect(panel.hidden).toBe(false));
      expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1");
    } finally {
      release();
    }
  }, 60_000);

  it("closes a reader opened on one style's version when another style is loaded, even at the same version number", async () => {
    const root = await savedProjectTee();
    const first = workflow!.snapshot.activeStyle;
    const name = get<HTMLInputElement>(root, "#project-style-name");
    name.value = "Second tee";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    click(root, '[data-project-action="duplicate"]');
    await vi.waitFor(() => expect(workflow!.snapshot.activeStyle.id).not.toBe(first.id), { timeout: 20_000 });
    const second = workflow!.snapshot.activeStyle;
    const switchTo = async (styleId: string): Promise<void> => {
      await vi.waitFor(() => expect(root.querySelector('[data-project-action="switch"][data-style-id="' + styleId + '"]')).not.toBeNull(), { timeout: 20_000 });
      click(root, '[data-project-action="switch"][data-style-id="' + styleId + '"]');
      await vi.waitFor(() => expect(workflow!.snapshot.activeStyle.id).toBe(styleId), { timeout: 20_000 });
    };
    await switchTo(first.id);
    click(root, "#journey-step-fit");
    next(root);
    next(root);
    expect(stage(root)).toBe("output");
    click(root, "#tech-pack-open");
    const reader = get<HTMLDialogElement>(root, "#tech-pack-reader");
    expect(reader.hasAttribute("open")).toBe(true);
    expect(get(reader, ".tech-pack-reader__heading p").textContent).toMatch(/^Version 1/);
    await switchTo(second.id);
    expect(reader.hasAttribute("open")).toBe(false);
  }, 90_000);

  it("drops an inline Pack read still loading when the person leaves Export", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    const opener = get<HTMLButtonElement>(root, "[data-inline-pack-read]");
    const panel = get<HTMLElement>(root, "[data-inline-pack-region]");
    vi.spyOn(opener, "getClientRects").mockReturnValue([new DOMRect(20, 20, 100, 32)] as unknown as DOMRectList);
    const repository = workflow!.repository;
    const loadProject = repository.loadProject.bind(repository);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const reads = vi.spyOn(repository, "loadProject").mockImplementationOnce(async (id) => {
      const loaded = await loadProject(id);
      await gate;
      return loaded;
    });
    try {
      opener.click();
      await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(1));
      expect(panel.hidden).toBe(true);
      click(root, "#journey-step-fit");
      expect(stage(root)).toBe("fit");
      release();
      await reads.mock.results[0]!.value;
      await vi.waitFor(() => expect(get(root, "[data-inline-pack-status]").textContent).toBe(""));
      expect(panel.hidden).toBe(true);
      expect(panel.childElementCount).toBe(0);
      next(root);
      next(root);
      expect(stage(root)).toBe("output");
      opener.click();
      await vi.waitFor(() => expect(panel.hidden).toBe(false));
      expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1");
    } finally {
      release();
    }
  }, 60_000);

  it("says the saved version could not be matched when the Pack button is hidden during a read", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    const opener = get<HTMLButtonElement>(root, "[data-inline-pack-read]");
    const panel = get<HTMLElement>(root, "[data-inline-pack-region]");
    const shown = [new DOMRect(20, 20, 100, 32)] as unknown as DOMRectList;
    const rects = vi.spyOn(opener, "getClientRects").mockReturnValue(shown);
    const repository = workflow!.repository;
    const loadProject = repository.loadProject.bind(repository);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const reads = vi.spyOn(repository, "loadProject").mockImplementationOnce(loadProject)
      .mockImplementationOnce(async (id) => {
        const loaded = await loadProject(id);
        await gate;
        return loaded;
      });
    try {
      opener.click();
      await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(2));
      expect(panel.hidden).toBe(true);
      rects.mockReturnValue([] as unknown as DOMRectList);
      release();
      await reads.mock.results[1]!.value;
      await vi.waitFor(() => expect(get(root, "[data-inline-pack-status]").textContent)
        .toBe("The saved version could not be matched. Reload the project, then try again."));
      expect(panel.hidden).toBe(true);
      expect(panel.childElementCount).toBe(0);

      rects.mockReturnValue(shown);
      opener.click();
      await vi.waitFor(() => expect(panel.hidden).toBe(false));
      expect(get(root, "[data-inline-pack-status]").textContent).toBe("");
      expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1");
    } finally {
      release();
    }
  }, 60_000);

  it("opens nothing when the saved version a button names is not in the active style", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    edit(root, '#controls-panel input[data-field="length"]', "73");
    click(root, "#tech-pack-card [data-pack-save]");
    await vi.waitFor(() => expect(get(root, "#tech-pack-version-id").textContent).toContain("Version 2"));
    const opener = get<HTMLButtonElement>(root, "#tech-pack-open");
    expect(opener.dataset.packOpenVersion).toBe("2");
    const first = workflow!.snapshot.activeStyle;
    await workflow!.createStyle("Second tee", first.design);
    expect(workflow!.snapshot.activeStyle.id).not.toBe(first.id);
    opener.click();
    const reader = get<HTMLDialogElement>(root, "#tech-pack-reader");
    expect(reader.hasAttribute("open")).toBe(false);
    expect(root.querySelector("[inert]")).toBeNull();
  }, 60_000);

  it("moves focus to the new Open button when the earlier version it was on belongs to a style no longer active", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    edit(root, '#controls-panel input[data-field="length"]', "73");
    click(root, "#tech-pack-card [data-pack-save]");
    await vi.waitFor(() => expect(get(root, "#tech-pack-version-id").textContent).toContain("Version 2"));
    const earlier = get<HTMLDetailsElement>(root, ".tech-pack-older");
    earlier.open = true;
    earlier.dispatchEvent(new Event("toggle"));
    const row = get<HTMLButtonElement>(earlier, '[data-pack-open-version="1"]');
    row.focus();
    expect(document.activeElement).toBe(row);
    const first = workflow!.snapshot.activeStyle;
    await workflow!.createStyle("Second tee", first.design);
    expect(workflow!.snapshot.activeStyle.id).not.toBe(first.id);
    window.dispatchEvent(new Event("resize"));
    edit(root, '#controls-panel input[data-field="length"]', "74");
    expect(row.isConnected).toBe(false);
    expect(document.activeElement).toBe(get(root, "#tech-pack-open"));
  }, 60_000);

  it("drops an inline Pack read still loading when the window narrows on Export", async () => {
    const width = window.innerWidth;
    const resize = (value: number): void => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value });
      window.dispatchEvent(new Event("resize"));
    };
    const root = await savedProjectTee();
    next(root);
    next(root);
    const opener = get<HTMLButtonElement>(root, "[data-inline-pack-read]");
    const panel = get<HTMLElement>(root, "[data-inline-pack-region]");
    vi.spyOn(opener, "getClientRects").mockReturnValue([new DOMRect(20, 20, 100, 32)] as unknown as DOMRectList);
    const repository = workflow!.repository;
    const loadProject = repository.loadProject.bind(repository);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const reads = vi.spyOn(repository, "loadProject").mockImplementationOnce(async (id) => {
      const loaded = await loadProject(id);
      await gate;
      return loaded;
    });
    try {
      opener.click();
      await vi.waitFor(() => expect(reads).toHaveBeenCalledTimes(1));
      expect(panel.hidden).toBe(true);
      resize(760);
      expect(stage(root)).toBe("output");
      release();
      await reads.mock.results[0]!.value;
      await vi.waitFor(() => expect(get(root, "[data-inline-pack-status]").textContent).toBe(""));
      expect(panel.hidden).toBe(true);
      expect(panel.childElementCount).toBe(0);
      resize(1024);
      opener.click();
      await vi.waitFor(() => expect(panel.hidden).toBe(false));
      expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1");
    } finally {
      release();
      Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    }
  }, 60_000);

  it("keeps an open inline Pack through a focus recheck that still matches, and closes it when the sections change during one", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    const opener = get<HTMLButtonElement>(root, "[data-inline-pack-read]");
    const panel = get<HTMLElement>(root, "[data-inline-pack-region]");
    const status = get<HTMLElement>(root, "[data-inline-pack-status]");
    vi.spyOn(opener, "getClientRects").mockReturnValue([new DOMRect(20, 20, 100, 32)] as unknown as DOMRectList);
    const repository = workflow!.repository;
    const loadProject = repository.loadProject.bind(repository);
    const reads = vi.spyOn(repository, "loadProject");
    opener.click();
    await vi.waitFor(() => expect(panel.hidden).toBe(false));
    const heading = get(panel, "#inline-pack-title");
    const opened = reads.mock.calls.length;

    // A recheck that finds the same saved version leaves the reader exactly as it was.
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(reads.mock.calls.length).toBeGreaterThan(opened));
    await Promise.all(reads.mock.results.map((read) => read.value));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(panel.hidden).toBe(false);
    expect(get(panel, "#inline-pack-title")).toBe(heading);
    expect(status.textContent).toBe("");

    // A recheck stalled on its read, and the person picks other sections meanwhile: the reader closes at once.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    reads.mockImplementationOnce(async (id) => {
      const loaded = await loadProject(id);
      await gate;
      return loaded;
    });
    try {
      window.dispatchEvent(new Event("focus"));
      await vi.waitFor(() => expect(reads.mock.calls.length).toBeGreaterThan(opened + 1));
      const preset = get<HTMLSelectElement>(root, "#production-pack-preset");
      preset.value = [...preset.options].find((item) => item.value !== preset.value)!.value;
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      expect(panel.hidden).toBe(true);
      expect(panel.childElementCount).toBe(0);
    } finally {
      release();
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(panel.hidden).toBe(true);
    expect(status.textContent).toBe("");
    opener.click();
    await vi.waitFor(() => expect(panel.hidden).toBe(false));
    expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1");
  }, 60_000);

  it("preserves earlier-version focus on redraw and returns focus from the reader", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    const length = '#controls-panel input[data-field="length"]';
    edit(root, length, "73");
    click(root, "#tech-pack-card [data-pack-save]");
    await vi.waitFor(() => expect(get(root, "#tech-pack-version-id").textContent).toContain("Version 2"));

    const earlier = () => get<HTMLDetailsElement>(root, ".tech-pack-older");
    const summary = () => get<HTMLElement>(earlier(), "summary");
    const first = () => get<HTMLButtonElement>(earlier(), '[data-pack-open-version="1"]');
    earlier().open = true;
    earlier().dispatchEvent(new Event("toggle"));
    summary().focus();
    edit(root, length, "74");
    expect(document.activeElement).toBe(summary());
    expect(earlier().open).toBe(true);
    expect(get(root, "#tech-pack-card").textContent).toContain("Pattern changed");

    click(root, "#tech-pack-card [data-pack-save]");
    await vi.waitFor(() => expect(get(root, "#tech-pack-version-id").textContent).toContain("Version 3"));
    first().focus();
    edit(root, length, "75");
    expect(document.activeElement).toBe(first());
    const opener = first();
    opener.click();
    const reader = get<HTMLDialogElement>(root, "#tech-pack-reader");
    const nativeClose = vi.fn(() => reader.removeAttribute("open"));
    Object.defineProperty(reader, "close", { configurable: true, value: nativeClose });
    click(reader, '[data-tech-pack-reader="close"]');
    expect(nativeClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(opener);
  }, 60_000);

  it("opens a stored legacy Pack head using its bound cover and saved pattern", async () => {
    workflow = await openTeeWorkflow();
    const previous = workflow.snapshot.activeStyle;
    const cover = previous.techPack.cover;
    const saved = await workflow.saveActiveTechPack({
      ...previous.techPack, cover: { ...cover, styleName: { ...cover.styleName, value: "Legacy Tee" } },
    });
    const head = saved.styleRevisions.find((version) => version.revisionId === saved.activeStyle.revisionHeadId)!;
    if (head.payload.payloadVersion !== 2) throw new Error("Expected the seeded modern Tech Pack");
    const { techPack: _techPack, ...pattern } = head.payload;
    const payload = { ...pattern, payloadVersion: 1 as const };
    const digest = await jcsSha256Hex(payload, webcrypto as unknown as Crypto);
    const { database } = workflow.repository as unknown as { readonly database: IDBDatabase };
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(PROJECT_STORES.styleRevisions, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Legacy fixture write failed"));
      transaction.objectStore(PROJECT_STORES.styleRevisions).put({ ...head, payload, revisionContentDigest: digest });
    });
    await workflow.reload();

    const root = mount({ projectWorkflow: workflow });
    click(root, "#journey-step-fit");
    next(root);
    next(root);
    expect(get(root, "#tech-pack-version-id").textContent).toMatch(/Version 2.*Legacy Tee/);
    click(root, "#tech-pack-open");
    expect(get(root, "#tech-pack-reader-title").textContent).toContain("Legacy Tee");
    expect(get(root, "#tech-pack-reader").textContent).toContain("From the pattern saved in version 2.");
  }, 60_000);

  it("withholds Tee measurements and files from a version saved for another garment", async () => {
    workflow = await openTeeWorkflow();
    const tee = workflow.snapshot.activeStyle.design;
    const skirt = GARMENTS.find((recipe) => recipe.name === "skirt")!;
    const savedSkirt = await workflow.saveActiveDesign({
      ...tee, workspace: { ...tee.workspace, garment: "skirt", targetStyle: skirt.styles[0]!.name },
    });
    const version = savedSkirt.styleRevisions.find((row) => row.revisionId === savedSkirt.activeStyle.revisionHeadId)!;
    await workflow.saveActiveDesign(tee);
    const root = mount({ projectWorkflow: workflow });
    click(root, "#journey-step-fit");
    next(root);
    next(root);
    expect(stage(root)).toBe("output");
    const earlier = get<HTMLDetailsElement>(root, ".tech-pack-older");
    earlier.open = true;
    const opener = get<HTMLButtonElement>(earlier, `[data-pack-open-version="${version.revisionNumber}"]`);
    opener.click();
    const reader = get<HTMLDialogElement>(root, "#tech-pack-reader");
    expect(reader.textContent).toContain("This version was saved for another garment. Open it from Projects.");
    expect(reader.textContent).not.toContain("Length (shoulder to hem)");
    expect(get(reader, "#export-techpack").closest("[hidden]")).not.toBeNull();
    click(reader, "[data-tech-pack-reader=close]");
    expect(document.activeElement).toBe(opener);
  }, 60_000);

  it("shows the earlier version's measurements and returns to the latest files", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    const reader = get<HTMLDialogElement>(root, "#tech-pack-reader");
    const first = workflow!.snapshot.activeStyle.design.measurements.length;
    edit(root, '#controls-panel input[data-field="length"]', String(first + 2));
    click(root, "#tech-pack-card [data-pack-save]");
    await vi.waitFor(() => expect(get(root, "#tech-pack-version-id").textContent).toContain("Version 2"));

    const earlier = get<HTMLDetailsElement>(root, ".tech-pack-older");
    earlier.open = true;
    earlier.dispatchEvent(new Event("toggle"));
    const opener = get<HTMLButtonElement>(earlier, '[data-pack-open-version="1"]');
    opener.click();
    expect(get(reader, '[data-pack-badge="earlier"]').textContent).toBe("Earlier version");
    expect(reader.textContent).toContain("From the pattern saved in version 1.");
    const length = () => [...reader.querySelectorAll("tr")]
      .find((row) => row.textContent?.includes("Length (shoulder to hem)"))!;
    expect(length().textContent).toContain(first + " cm");
    expect(get(reader, "#export-techpack").closest("[hidden]")).not.toBeNull();

    click(reader, '[data-pack-open-version="2"]');
    expect(get(reader, '[data-pack-badge="latest"]').textContent).toContain("Latest");
    expect(length().textContent).toContain((first + 2) + " cm");
    expect(get(reader, "#export-techpack").closest("[hidden]")).toBeNull();
    click(reader, '[data-tech-pack-reader="close"]');
    expect(document.activeElement).toBe(opener);
    expect(earlier.open).toBe(true);
  }, 60_000);

  it("keeps a stale Production Pack closed after freshness checking fails", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    click(root, "#tech-pack-open");
    const reader = get<HTMLDialogElement>(root, "#tech-pack-reader");
    const download = () => get<HTMLButtonElement>(root, `[data-production-pack-download="pdf"]`);
    await vi.waitFor(() => expect(download()?.disabled).toBe(false), { timeout: 30_000 });
    const reads = vi.spyOn(workflow!.repository, "loadProject").mockRejectedValueOnce(new Error("Saved project offline"));
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(get(root, "[data-production-pack-status]").textContent)
      .toContain("Reopen the project before downloading this preview."));
    expect(download()?.disabled ?? true).toBe(true);
    click(reader, '[data-tech-pack-reader="close"]');

    const opener = get<HTMLButtonElement>(root, "[data-inline-pack-read]");
    vi.spyOn(opener, "getClientRects").mockReturnValue([new DOMRect(20, 20, 100, 32)] as unknown as DOMRectList);
    reads.mockClear();
    opener.click();
    expect(get(root, "[data-inline-pack-status]").textContent).toContain("Reload the project, then try again.");
    expect(get<HTMLElement>(root, "[data-inline-pack-region]").hidden).toBe(true);
    expect(reads).not.toHaveBeenCalled();
  }, 60_000);

  it("moves inline Pack focus to Export when the reader opener disappears from the pane", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    const opener = get<HTMLButtonElement>(root, "[data-inline-pack-read]");
    const title = get<HTMLElement>(root, "#output-title");
    const panel = get<HTMLElement>(root, "[data-inline-pack-region]");
    const shown = [new DOMRect(20, 20, 100, 32)] as unknown as DOMRectList;
    const layout = vi.spyOn(opener, "getClientRects").mockReturnValue(shown);
    vi.spyOn(title, "getClientRects").mockReturnValue(shown);
    opener.click();
    await vi.waitFor(() => expect(panel.hidden).toBe(false));
    expect(document.activeElement).toBe(get(panel, "#inline-pack-title"));

    layout.mockReturnValue([] as unknown as DOMRectList);
    opener.hidden = true;
    await vi.waitFor(() => expect(panel.hidden).toBe(true));
    expect(document.activeElement).toBe(title);
    expect(panel.childElementCount).toBe(0);
  }, 60_000);

  it("keeps a verified inline record on focus and closes it when the saved read fails", async () => {
    const root = await savedProjectTee();
    next(root);
    next(root);
    const opener = get<HTMLButtonElement>(root, "[data-inline-pack-read]");
    const panel = get<HTMLElement>(root, "[data-inline-pack-region]");
    const status = get<HTMLElement>(root, "[data-inline-pack-status]");
    vi.spyOn(opener, "getClientRects").mockReturnValue([new DOMRect(20, 20, 100, 32)] as unknown as DOMRectList);
    const reads = vi.spyOn(workflow!.repository, "loadProject");
    opener.click();
    await vi.waitFor(() => expect(panel.hidden).toBe(false));
    const heading = get<HTMLElement>(panel, "#inline-pack-title");

    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(reads.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(get(panel, "#inline-pack-title")).toBe(heading);

    reads.mockRejectedValueOnce(new Error("Device could not read the saved project"));
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(status.textContent).toContain("Reload the project, then try again."));
    expect(panel.hidden).toBe(true);
    expect(panel.childElementCount).toBe(0);
    expect(document.activeElement).toBe(opener);

    reads.mockRejectedValueOnce(new Error("Device is still unavailable"));
    opener.click();
    await vi.waitFor(() => expect(status.textContent).toContain("Reload the project, then try again."));
    expect(panel.hidden).toBe(true);

    opener.click();
    await vi.waitFor(() => expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1"));
    expect(status.textContent).toBe("");
  }, 60_000);
});
describe("Check reasons from a failed pattern check", () => {
  beforeEach(() => { document.body.innerHTML = ""; });
  it("keeps the drawing and offers Measure when guidance fails only after the Check panel is shown", async () => {
    const root = teeAtStyle();
    const guidance = await import("../guidance");
    const original = guidance.guide;
    const panel = get<HTMLElement>(root, "#output-panel");
    let failures = 0;
    // The drawing is made while the panel is still hidden; the panel's own list is read right after it opens.
    vi.spyOn(guidance, "guide").mockImplementation((...args) => {
      if (!panel.hidden && failures === 0) { failures++; throw new Error("guidance unavailable"); }
      return original(...args);
    });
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
