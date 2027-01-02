// @vitest-environment jsdom
// Saved-version files, the unsaved draft and the Tech Pack names, mounted.
// Split from app-check-export.test.ts; harness in test-support/app-check-export.ts.
import { makerCall, waitForMaker } from "../../test-support/maker-settled";
import { commitField } from "../../test-support/maker-field";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ProjectWorkflow } from "./project-workflow";
import { get, click, edit, ease, next, stage, result, blobs, useCheckExportHarness } from "../../test-support/app-check-export";

import * as productionPack from "./tech-pack-output";

let workflow: ProjectWorkflow | null = null;
const { projectTee, savedProjectTee } = useCheckExportHarness({ get: () => workflow, set: (next) => { workflow = next; } });

it("records setting, renaming and clearing the name across saved Pack versions", async () => {
  const root = await savedProjectTee();
  for (const value of ["Workshop Tee", "Weekend Tee", null]) {
    const { techPack } = workflow!.snapshot.activeStyle;
    await workflow!.saveActiveTechPack({
      ...techPack,
      cover: { ...techPack.cover, styleName: { ...techPack.cover.styleName, value } },
    });
  }
  next(root);
  next(root);
  expect(stage(root)).toBe("output");
  expect(get(root, "#tech-pack-version-id").textContent).toBe("Version 4");
  expect(get(root, ".tech-pack-change").textContent).toContain("Style name “Weekend Tee” removed");

  const earlier = get<HTMLDetailsElement>(root, ".tech-pack-older");
  earlier.open = true;
  const reader = get<HTMLDialogElement>(root, "#tech-pack-reader");
  for (const [version, name, change] of [
    [2, "Workshop Tee", "Style name set"],
    [3, "Weekend Tee", "Style name changed from “Workshop Tee”"],
  ] as const) {
    click(earlier, `[data-pack-open-version="${version}"]`);
    expect(get(reader, "#tech-pack-reader-title").textContent).toContain(name);
    expect(reader.textContent).toContain(change);
    click(reader, '[data-tech-pack-reader="close"]');
  }
}, 60_000);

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
    expect(head().payload.design.workspace.stretchFabric).toBe("Cotton jersey");
    click(root, '[data-material-option="Stable sweatshirt knit (10% width seed)"]');
    await save(root);
    expect(head().payload.design.workspace.stretchFabric).toBe("Stable sweatshirt knit (10% width seed)");
    expect(get(root, ".tech-pack-change").textContent).toContain("Fabric Cotton jersey → Stable sweatshirt knit");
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
      const control = () => get<HTMLInputElement>(root, '#controls-panel input[data-field="ease"]');
      for (const value of values) commitField(root, control(), value);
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

describe("Tech Pack refused save", () => {
  it("keeps the details open, marks the field and focuses it", async () => {
    const root = await projectTee();
    click(root, "#studio-nav-projects");
    get<HTMLDetailsElement>(root, ".project-manager-details").open = true;
    get(root, ".project-manager-details").dispatchEvent(new Event("toggle"));
    await waitForMaker(() => expect(root.querySelector('[data-t01-field="cover.styleName"]')).not.toBeNull());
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

    await waitForMaker(() => expect(get(root, "#project-manager-status").textContent).toContain("Captured at"));
    await waitForMaker(() => expect(get<HTMLDetailsElement>(row(), "details.t01-controls").open).toBe(true));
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
    await waitForMaker(() => expect(get(dialog()!, "#tech-pack-name-save-result").textContent).toMatch(/^Not saved\./));
    expect(input().getAttribute("aria-invalid")).toBeNull();
    expect(document.activeElement).toBe(get(dialog()!, "[data-name-save]"));
    expect((await saved())!.activeStyle.revisionHeadId).toBe(initialId);

    send();
    await waitForMaker(() => expect(dialog()).toBeNull());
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
    await waitForMaker(() => expect(root.querySelector('[data-t01-field="cover.styleName"]')).not.toBeNull());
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
    const save = vi.spyOn(workflow!, "saveActiveTechPack");
    (row().nextElementSibling as HTMLButtonElement).click();
    await makerCall(save);
    expect(workflow!.snapshot.activeStyle.techPack.cover.styleName.value).toBe("Weekend tee");
    await waitForMaker(() => expect(get(root, "#project-manager-status").textContent).toMatch(/^Saved as version r2\./));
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
  const validation = vi.spyOn(productionPack, "validatedExportInputs");
  opener.click();
  await makerCall(validation, 1);
  await waitForMaker(() => expect(panel.hidden).toBe(false));
  expect(reads).toHaveBeenCalledTimes(2);
  const heading = get(panel, "#inline-pack-title");
  expect(heading.textContent).toBe("Production pack for saved version 1");
  expect(document.activeElement).toBe(heading);
  heading.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  expect(panel.hidden).toBe(true);
  expect(document.activeElement).toBe(opener);

  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let secondReadHeld = false;
  reads.mockClear().mockImplementationOnce(loadProject).mockImplementationOnce(async (id) => {
    const original = await loadProject(id);
    secondReadHeld = true;
    await gate;
    return original;
  });
  try {
    opener.click();
    await waitForMaker(() => expect(secondReadHeld).toBe(true));
    expect(reads).toHaveBeenCalledTimes(2);
    get<HTMLButtonElement>(root, "#journey-step-measure").focus();
    click(root, "#journey-step-measure");
    expect(stage(root)).toBe("measure");
    release();
    await makerCall(validation, 3);
    expect(panel.hidden).toBe(true);
    expect(panel.childElementCount).toBe(0);
    expect(root.querySelector("#inline-pack-title")).toBeNull();
    expect(document.activeElement).not.toBe(opener);

    click(root, "#journey-step-fit");
    next(root);
    next(root);
    opener.click();
    await waitForMaker(() => expect(panel.hidden).toBe(false));
    expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1");
    close();
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(opener);
  } finally {
    release();
  }
}, 75_000);
