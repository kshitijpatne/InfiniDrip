// @vitest-environment jsdom
// The Tee's Export step, mounted: each download is confirmed once, beside its button.
// Split from app-check-export.test.ts; harness in test-support/app-check-export.ts.
import { makerCall, waitForMaker } from "../../test-support/maker-settled";
import { describe, expect, it, vi } from "vitest";
import { commitField } from "../../test-support/maker-field";
import { SHARE_UNCHECKED_NOTE } from "./check-export";
import * as patternExports from "../export";
import { type ProjectWorkflow } from "./project-workflow";
import { get, click, edit, ease, next, stage, verdict, rows, buttons, enabledExports, result, described, blockedReason, teeAtStyle, teeAtExport, blobs, useCheckExportHarness } from "../../test-support/app-check-export";

let workflow: ProjectWorkflow | null = null;
const { projectTee, savedProjectTee } = useCheckExportHarness({ get: () => workflow, set: (next) => { workflow = next; } });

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
      await waitForMaker(() => expect(result(root, `pack-${kind}`)).toContain("Download started: "));
    }
    for (const kind of ["pdf", "archive"]) {
      const button = get(root, `[data-production-pack-download="${kind}"]`);
      expect((button.nextElementSibling as HTMLElement).dataset.exportResult).toBe(`pack-${kind}`);
    }
    expect(result(root, "pack-pdf")).toContain("production-pack.pdf");
    expect(result(root, "pack-archive")).toContain("-r1-techpack.zip");
    expect(get(root, '[data-production-pack-download="pdf"]').textContent).toBe("Production pack PDF · version 1");
    expect(get(root, '[data-production-pack-download="archive"]').textContent).toBe("Editable pack (ZIP) · version 1");
  }, 40_000);

  it("refuses an invalid save from the Tech Pack card and keeps the saved version", async () => {
    const root = await savedProjectTee();
    const saved = workflow!.snapshot.activeStyle.revisionHeadId;
    const length = '#controls-panel input[data-field="length"]';
    commitField(root, get<HTMLInputElement>(root, "#input-ease"), "11");
    commitField(root, get<HTMLInputElement>(root, length), "");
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
      commitField(root, get<HTMLInputElement>(root, length), "74");
      expect(history).toHaveBeenCalled();
      click(root, "#view-check");
      save().click();
      expect(get(root, "#tech-pack-save-result").textContent).toBe("");
      commitField(root, get<HTMLInputElement>(root, length), "");
      click(root, "#view-check");
      release();
      await makerCall(history);

      await waitForMaker(() => expect(get(root, "#tech-pack-save-result").textContent)
        .toMatch(/Save failed:.*Length/));
      expect(workflow!.snapshot.activeStyle.revisionHeadId).toBe(saved);
      expect(get<HTMLInputElement>(root, length).value).toBe("");
      expect(document.activeElement).toBe(save());
    } finally {
      release();
    }
  }, 75_000);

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
  }, 35_000);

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
  }, 35_000);
});
