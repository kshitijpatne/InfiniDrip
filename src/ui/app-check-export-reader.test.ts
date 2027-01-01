// @vitest-environment jsdom
// The saved Pack reader and its recovery paths, mounted.
// Split from app-check-export.test.ts; harness in test-support/app-check-export.ts.
import { makerCall, waitForMaker } from "../../test-support/maker-settled";
import { describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { GARMENTS } from "../drafting";
import * as productionPack from "./tech-pack-output";
import { PROJECT_STORES } from "./project-repository";
import { jcsSha256Hex } from "./style-revisions";
import { type ProjectWorkflow } from "./project-workflow";
import { mount, get, click, edit, next, stage, openTeeWorkflow, useCheckExportHarness } from "../../test-support/app-check-export";

import { commitField } from "../../test-support/maker-field";

const lengthField = '#controls-panel input[data-field="length"]';
function editLengthAndReview(root: HTMLElement, value: string): void {
  commitField(root, get<HTMLInputElement>(root, lengthField), value);
  click(root, "#journey-step-fit");
  next(root);
  next(root);
  expect(stage(root)).toBe("output");
}

let workflow: ProjectWorkflow | null = null;
async function saveEditedLength(root: HTMLElement, length: number, version: number): Promise<void> {
  const save = vi.spyOn(workflow!, "saveActiveDesign");
  try {
    click(root, "#tech-pack-card [data-pack-save]");
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce(), { timeout: 20_000 });
    await save.mock.results[0]!.value;
    await vi.waitFor(() => expect(get(root, "#tech-pack-version-id").textContent).toContain("Version " + version), { timeout: 20_000 });
    expect(workflow!.snapshot.activeStyle.design.measurements.length).toBe(length);
  } finally {
    save.mockRestore();
  }
}
const { savedProjectTee } = useCheckExportHarness({ get: () => workflow, set: (next) => { workflow = next; } });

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
    const validate = vi.spyOn(productionPack, "validatedExportInputs");
    try {
      opener.click();
      await waitForMaker(() => expect(reads).toHaveBeenCalledTimes(2));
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
      await makerCall(validate, 1);
      expect(get(root, "[data-inline-pack-status]").textContent).toBe("");
      expect(panel.hidden).toBe(true);
      expect(panel.childElementCount).toBe(0);

      opener.click();
      await waitForMaker(() => expect(panel.hidden).toBe(false));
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
    const validate = vi.spyOn(productionPack, "validatedExportInputs");
    try {
      opener.click();
      await waitForMaker(() => expect(reads).toHaveBeenCalledTimes(1));
      expect(panel.hidden).toBe(true);
      click(root, "#journey-step-fit");
      expect(stage(root)).toBe("fit");
      release();
      await makerCall(validate, 1);
      expect(get(root, "[data-inline-pack-status]").textContent).toBe("");
      expect(panel.hidden).toBe(true);
      expect(panel.childElementCount).toBe(0);
      next(root);
      next(root);
      expect(stage(root)).toBe("output");
      opener.click();
      await waitForMaker(() => expect(panel.hidden).toBe(false));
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
      await waitForMaker(() => expect(reads).toHaveBeenCalledTimes(2));
      expect(panel.hidden).toBe(true);
      rects.mockReturnValue([] as unknown as DOMRectList);
      release();
      await reads.mock.results[1]!.value;
      await waitForMaker(() => expect(get(root, "[data-inline-pack-status]").textContent)
        .toBe("The saved version could not be matched. Reload the project, then try again."));
      expect(panel.hidden).toBe(true);
      expect(panel.childElementCount).toBe(0);

      rects.mockReturnValue(shown);
      opener.click();
      await waitForMaker(() => expect(panel.hidden).toBe(false));
      expect(get(root, "[data-inline-pack-status]").textContent).toBe("");
      expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1");
    } finally {
      release();
    }
  }, 60_000);

  it("opens nothing when the saved version a button names is not in the active style", async () => {
    const root = await savedProjectTee();
    editLengthAndReview(root, "73");
    await saveEditedLength(root, 73, 2);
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
    editLengthAndReview(root, "73");
    await saveEditedLength(root, 73, 2);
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
    const validate = vi.spyOn(productionPack, "validatedExportInputs");
    try {
      opener.click();
      await waitForMaker(() => expect(reads).toHaveBeenCalledTimes(1));
      expect(panel.hidden).toBe(true);
      resize(760);
      expect(stage(root)).toBe("output");
      release();
      await makerCall(validate, 1);
      expect(get(root, "[data-inline-pack-status]").textContent).toBe("");
      expect(panel.hidden).toBe(true);
      expect(panel.childElementCount).toBe(0);
      resize(1024);
      opener.click();
      await waitForMaker(() => expect(panel.hidden).toBe(false));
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
    const validate = vi.spyOn(productionPack, "validatedExportInputs");
    opener.click();
    await waitForMaker(() => expect(panel.hidden).toBe(false));
    const heading = get(panel, "#inline-pack-title");
    const opened = reads.mock.calls.length;

    // A recheck that finds the same saved version leaves the reader exactly as it was.
    window.dispatchEvent(new Event("focus"));
    await waitForMaker(() => expect(reads.mock.calls.length).toBeGreaterThan(opened));
    await makerCall(validate, 2);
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
      await waitForMaker(() => expect(reads.mock.calls.length).toBeGreaterThan(opened + 1));
      const preset = get<HTMLSelectElement>(root, "#production-pack-preset");
      preset.value = [...preset.options].find((item) => item.value !== preset.value)!.value;
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      expect(panel.hidden).toBe(true);
      expect(panel.childElementCount).toBe(0);
    } finally {
      release();
    }
    await makerCall(validate, 3);
    expect(panel.hidden).toBe(true);
    expect(status.textContent).toBe("");
    opener.click();
    await waitForMaker(() => expect(panel.hidden).toBe(false));
    expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1");
  }, 60_000);

  it("preserves earlier-version focus on redraw and returns focus from the reader", async () => {
    const root = await savedProjectTee();
    editLengthAndReview(root, "73");
    await saveEditedLength(root, 73, 2);

    const earlier = () => get<HTMLDetailsElement>(root, ".tech-pack-older");
    const summary = () => get<HTMLElement>(earlier(), "summary");
    const first = () => get<HTMLButtonElement>(earlier(), '[data-pack-open-version="1"]');
    editLengthAndReview(root, "74");
    earlier().open = true;
    earlier().dispatchEvent(new Event("toggle"));
    const redraw = (): void => {
      const original = window.innerWidth;
      const svg = get(root, "#analysis-host svg");
      try {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: original <= 760 ? 1024 : 760 });
        window.dispatchEvent(new Event("resize"));
      } finally {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: original });
        window.dispatchEvent(new Event("resize"));
      }
      expect(svg.isConnected).toBe(false);
      expect(get(root, "#analysis-host svg")).not.toBeNull();
    };
    const previousSummary = summary();
    previousSummary.focus();
    redraw();
    expect(previousSummary.isConnected).toBe(false);
    expect(document.activeElement).toBe(summary());
    expect(earlier().open).toBe(true);
    expect(get(root, "#tech-pack-card").textContent).toContain("Pattern changed");

    await saveEditedLength(root, 74, 3);
    earlier().open = false;
    earlier().dispatchEvent(new Event("toggle"));
    editLengthAndReview(root, "75");
    earlier().open = true;
    earlier().dispatchEvent(new Event("toggle"));
    const previousRow = first();
    previousRow.focus();
    redraw();
    expect(previousRow.isConnected).toBe(false);
    expect(document.activeElement).toBe(first());
    const opener = first();
    opener.click();
    const reader = get<HTMLDialogElement>(root, "#tech-pack-reader");
    const nativeClose = vi.fn(() => reader.removeAttribute("open"));
    Object.defineProperty(reader, "close", { configurable: true, value: nativeClose });
    click(reader, '[data-tech-pack-reader="close"]');
    expect(nativeClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(opener);
  }, 90_000);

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
    click(root, '[data-tech-pack-reader="close"]');

    const { techPack } = workflow.snapshot.activeStyle;
    await workflow.saveActiveTechPack({
      ...techPack, cover: { ...techPack.cover, styleName: { ...techPack.cover.styleName, value: "Modern Tee" } },
    });
    const reopened = mount({ projectWorkflow: workflow });
    click(reopened, "#journey-step-fit");
    next(reopened);
    next(reopened);
    expect(get(reopened, "#tech-pack-version-id").textContent).toMatch(/Version 3.*Modern Tee/);
    const earlier = get<HTMLDetailsElement>(reopened, ".tech-pack-older");
    earlier.open = true;
    click(earlier, '[data-pack-open-version="2"]');
    const reader = get(reopened, "#tech-pack-reader");
    expect(reader.textContent).toContain("From the pattern saved in version 2.");
    expect(get(reader, "#tech-pack-reader-title").textContent).not.toMatch(/Legacy Tee|Modern Tee/);
    expect(get(reader, "#export-techpack").closest("[hidden]")).not.toBeNull();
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
    const reader = get<HTMLDialogElement>(root, "#tech-pack-reader");
    const first = workflow!.snapshot.activeStyle.design.measurements.length;
    editLengthAndReview(root, String(first + 2));
    await saveEditedLength(root, first + 2, 2);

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
    await waitForMaker(() => expect(panel.hidden).toBe(false));
    expect(document.activeElement).toBe(get(panel, "#inline-pack-title"));

    layout.mockReturnValue([] as unknown as DOMRectList);
    opener.hidden = true;
    await waitForMaker(() => expect(panel.hidden).toBe(true));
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
    await waitForMaker(() => expect(panel.hidden).toBe(false));
    const heading = get<HTMLElement>(panel, "#inline-pack-title");

    window.dispatchEvent(new Event("focus"));
    await waitForMaker(() => expect(reads.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(get(panel, "#inline-pack-title")).toBe(heading);

    reads.mockRejectedValueOnce(new Error("Device could not read the saved project"));
    window.dispatchEvent(new Event("focus"));
    await waitForMaker(() => expect(status.textContent).toContain("Reload the project, then try again."));
    expect(panel.hidden).toBe(true);
    expect(panel.childElementCount).toBe(0);
    expect(document.activeElement).toBe(opener);

    reads.mockRejectedValueOnce(new Error("Device is still unavailable"));
    opener.click();
    await waitForMaker(() => expect(status.textContent).toContain("Reload the project, then try again."));
    expect(panel.hidden).toBe(true);

    opener.click();
    await waitForMaker(() => expect(get(panel, "#inline-pack-title").textContent).toBe("Production pack for saved version 1"));
    expect(status.textContent).toBe("");
  }, 60_000);
});
