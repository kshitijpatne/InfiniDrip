// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountPhoneReview, type PhoneReviewFile, type PhoneReviewModel } from "./phone-review";

const patternFile: PhoneReviewFile = { id: "artifact:pattern/rev-4", label: "Pattern pieces", filename: "Pattern pieces.svg", revisionLabel: "Rev 4", available: true };
const techPackFile: PhoneReviewFile = { id: "artifact:tech-pack/rev-4", label: "Tech pack", filename: "Tech pack.pdf", revisionLabel: "Rev 4", available: true };
const printMaster: PhoneReviewFile = { id: "artifact:print-master/rev-4", label: "Artwork print master", filename: "Print master.png", revisionLabel: "Rev 4", available: false, reason: "Optional. Prepare it on desktop, then move a new backup to this phone." };

const baseModel: PhoneReviewModel = {
  projectName: "Tee study01",
  styleName: "Relaxed tee",
  revisionLabel: "Rev 4",
  previewStatus: "Saved Rev 4 preview",
  files: [patternFile, techPackFile, printMaster],
};

const disposers: Array<() => void> = [];

afterEach(() => {
  disposers.splice(0).forEach((dispose) => dispose());
  document.body.innerHTML = "";
});

function setup(model: PhoneReviewModel = baseModel) {
  const host = document.createElement("main");
  const sibling = document.createElement("p");
  sibling.textContent = "Caller content";
  host.append(sibling);
  document.body.append(host);
  const onImport = vi.fn();
  const onDownload = vi.fn();
  const handle = mountPhoneReview(host, model, { onImport, onDownload });
  disposers.push(() => handle.dispose());
  const { root } = handle;
  const tab = (name: string) => root.querySelector<HTMLButtonElement>(`[role=tab][data-section=${name}]`)!;
  const panelFor = (tabElement: HTMLElement) => document.getElementById(tabElement.getAttribute("aria-controls")!)!;
  const downloads = () => Array.from(root.querySelectorAll<HTMLButtonElement>(".phone-review__download"));
  const fileRows = () => Array.from(root.querySelectorAll<HTMLLIElement>(".phone-review__file"));
  const key = (target: HTMLElement, value: string) => {
    const event = new KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };
  return { host, sibling, handle, root, onImport, onDownload, tab, panelFor, downloads, fileRows, key };
}

describe("phone review identity, preview and status", () => {
  it("returns focus to Open project backup after the chooser's later import finishes", () => {
    const { host, root, handle, onImport } = setup();
    const trigger = root.querySelector<HTMLButtonElement>(".phone-review__import")!;
    trigger.focus();
    trigger.click();
    expect(onImport).toHaveBeenCalledOnce();
    // A preview can settle while the native chooser is still open.
    handle.update({ ...baseModel, previewStatus: "Saved preview ready" });
    host.inert = true;
    trigger.blur();
    handle.update({ ...baseModel, busy: true });
    expect(trigger.disabled).toBe(true);
    host.inert = false;
    handle.update({ ...baseModel, styleName: "Imported style", status: "Imported project." });
    expect(document.activeElement).toBe(trigger);
    expect(trigger.disabled).toBe(false);
  });

  it("returns focus to the downloaded file after the caller's busy region becomes available", () => {
    const { host, handle, onDownload, downloads, tab, panelFor } = setup();
    tab("files").click();
    onDownload.mockImplementation(() => {
      host.inert = true;
      (document.activeElement as HTMLElement).blur();
      handle.update({ ...baseModel, busy: true });
    });
    downloads()[0].focus();
    downloads()[0].click();
    expect(downloads()[0].disabled).toBe(true);
    host.inert = false;
    handle.update({ ...baseModel, status: "Downloaded stored bytes." });
    expect(document.activeElement).toBe(downloads()[0]);
    expect(onDownload).toHaveBeenCalledOnce();
    downloads()[0].click();
    host.inert = false;
    handle.update({ ...baseModel, files: [] });
    expect(document.activeElement).toBe(panelFor(tab("files")));
  });

  it("shows the project identity, opens a backup through the caller and keeps a labelled read-only preview host", () => {
    const { root, handle, onImport } = setup();
    expect(root.getAttribute("aria-labelledby")).toBe(root.querySelector("h2")!.id);
    expect(root.querySelector("h2")!.textContent).toBe("Tee study01");
    expect(root.querySelector(".phone-review__subtitle")!.textContent).toBe("Relaxed tee · Rev 4");

    const importButton = Array.from(root.querySelectorAll("button")).find((button) => button.textContent === "Open project backup")!;
    importButton.click();
    expect(onImport).toHaveBeenCalledTimes(1);

    const preview = handle.previewHost;
    expect(preview.getAttribute("role")).toBe("region");
    expect(document.getElementById(preview.getAttribute("aria-labelledby")!)!.textContent).toBe("Saved design");
    expect(document.getElementById(preview.getAttribute("aria-describedby")!)!.textContent).toBe("Saved Rev 4 preview");
    expect(preview.childElementCount).toBe(0);
    expect(preview.querySelector("button, input, a, img, svg")).toBeNull();
    expect(root.querySelector(".phone-review__handoff")!.textContent).toBe("Read only on this phone. Edit this project on desktop.");
    expect(root.querySelector("details summary")!.textContent).toBe("About backups on this phone");
    // The desktop handoff is information only: the shell offers no edit or notes action.
    expect(Array.from(root.querySelectorAll("button")).map((button) => button.textContent))
      .toEqual(["Open project backup", "Review", "Files", "Download Pattern pieces.svg", "Download Tech pack.pdf"]);
  });

  it("distinguishes no preview status, checking and failure through persistent live regions", () => {
    const { root, handle } = setup({ ...baseModel, previewStatus: null });
    const previewStatus = root.querySelector<HTMLElement>(".phone-review__preview-status")!;
    const status = root.querySelector<HTMLElement>("[role=status]")!;
    const alert = root.querySelector<HTMLElement>("[role=alert]")!;
    expect(previewStatus.hidden).toBe(true);
    expect(handle.previewHost.hasAttribute("aria-describedby")).toBe(false);
    expect(status.textContent).toBe("");
    expect(alert.textContent).toBe("");

    handle.update({ ...baseModel, previewStatus: "Loading saved preview", status: "Checking backup contents" });
    expect(previewStatus.hidden).toBe(false);
    expect(previewStatus.textContent).toBe("Loading saved preview");
    expect(status.textContent).toBe("Checking backup contents");
    expect(root.querySelector("[role=status]")).toBe(status);

    handle.update({ ...baseModel, previewStatus: "Preview could not be shown", error: "This backup is missing the Ghost bloom 01 artwork source. Your Rev 3 copy is unchanged." });
    expect(status.textContent).toBe("");
    expect(alert.textContent).toBe("This backup is missing the Ghost bloom 01 artwork source. Your Rev 3 copy is unchanged.");
    expect(root.querySelector("[role=alert]")).toBe(alert);
  });

  it("renders long untrusted record text literally without creating markup", () => {
    const hostile = "<img src=x onerror=alert(1)><b>bold</b>" + "Ü".repeat(200);
    const { root, handle } = setup({
      projectName: hostile,
      styleName: "<script>bad()</script>",
      revisionLabel: "Rev <i>9</i>",
      previewStatus: "<svg onload=x>",
      status: "<em>status</em>",
      error: "<a href=javascript:x>error</a>",
      files: [
        { id: "<id>", label: "<u>label</u>", filename: `${"very-long-filename-".repeat(12)}<b>.pdf`, revisionLabel: "<s>Rev</s>", available: true },
        { id: "gone", label: "Gone", filename: "<i>gone</i>.png", revisionLabel: "Rev 9", available: false, reason: "<button>Steal</button>" },
      ],
    });
    expect(root.querySelector("h2")!.textContent).toBe(hostile);
    expect(root.querySelectorAll("img, b, script, i, svg, em, a, u, s").length).toBe(0);
    expect(root.querySelectorAll("button").length).toBe(4);
    expect(handle.previewHost.childElementCount).toBe(0);
    expect(root.querySelector(".phone-review__file-name")!.textContent).toBe(`${"very-long-filename-".repeat(12)}<b>.pdf`);
    expect(root.querySelector(".phone-review__missing-reason")!.textContent).toBe("<button>Steal</button>");
    expect(root.querySelector("[role=alert]")!.textContent).toBe("<a href=javascript:x>error</a>");
  });
});

describe("phone review sections", () => {
  it("switches Review and Files by click with a stable selected state and one visible panel", () => {
    const { tab, panelFor, root } = setup();
    const review = tab("review");
    const files = tab("files");
    expect(root.querySelector("[role=tablist]")!.getAttribute("aria-label")).toBe("Review sections");
    expect(review.getAttribute("aria-selected")).toBe("true");
    expect(files.getAttribute("aria-selected")).toBe("false");
    expect(panelFor(review).hidden).toBe(false);
    expect(panelFor(files).hidden).toBe(true);
    expect(panelFor(files).getAttribute("aria-labelledby")).toBe(files.id);

    files.click();
    expect(files.getAttribute("aria-selected")).toBe("true");
    expect([review.tabIndex, files.tabIndex]).toEqual([-1, 0]);
    expect(panelFor(review).hidden).toBe(true);
    expect(panelFor(files).hidden).toBe(false);

    // A click on the tab strip outside a tab does not change the selection.
    root.querySelector<HTMLElement>("[role=tablist]")!.click();
    expect(files.getAttribute("aria-selected")).toBe("true");
  });

  it("moves selection and focus with arrow, Home and End keys and ignores other keys", () => {
    const { tab, key } = setup();
    const review = tab("review");
    const files = tab("files");
    review.focus();

    expect(key(review, "ArrowRight").defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(files);
    expect(files.getAttribute("aria-selected")).toBe("true");
    key(files, "ArrowRight");
    expect(document.activeElement).toBe(review);
    key(review, "ArrowLeft");
    expect(document.activeElement).toBe(files);
    key(files, "ArrowLeft");
    expect(document.activeElement).toBe(review);
    key(review, "End");
    expect(document.activeElement).toBe(files);
    key(files, "Home");
    expect(document.activeElement).toBe(review);

    const ignored = key(review, "Enter");
    expect(ignored.defaultPrevented).toBe(false);
    expect(review.getAttribute("aria-selected")).toBe("true");
  });

  it("keeps the selected section through updates, including missing and empty file sets", () => {
    const { tab, panelFor, handle, root } = setup();
    tab("files").click();
    const summary = root.querySelector(".phone-review__files-summary")!;
    expect(summary.textContent).toBe("2 files included; 1 not included in this backup.");

    handle.update({ ...baseModel, files: [printMaster] });
    expect(tab("files").getAttribute("aria-selected")).toBe("true");
    expect(panelFor(tab("files")).hidden).toBe(false);
    expect(summary.textContent).toBe("0 files included; 1 not included in this backup.");

    handle.update({ ...baseModel, files: [] });
    expect(tab("files").getAttribute("aria-selected")).toBe("true");
    expect(summary.textContent).toBe("This backup lists no saved files. In Projects on desktop, keep a copy of this design's files, export a new backup, then open it here.");
    expect(root.querySelectorAll(".phone-review__file").length).toBe(0);

    handle.update({ ...baseModel, files: [patternFile] });
    expect(summary.textContent).toBe("1 file included.");
    expect(tab("review").getAttribute("aria-selected")).toBe("false");
  });
});

describe("phone review files", () => {
  it("lists included files with download and missing files with text reason and no action", () => {
    const { fileRows, downloads } = setup();
    const rows = fileRows();
    expect(rows.map((row) => row.querySelector(".phone-review__file-name")!.textContent)).toEqual(["Pattern pieces.svg", "Tech pack.pdf", "Print master.png"]);
    expect(rows.map((row) => row.querySelector(".phone-review__file-meta")!.textContent)).toEqual(["Pattern pieces · Rev 4", "Tech pack · Rev 4", "Artwork print master · Rev 4"]);
    expect(downloads().map((button) => button.textContent)).toEqual(["Download Pattern pieces.svg", "Download Tech pack.pdf"]);
    expect(rows[2].dataset.available).toBe("false");
    expect(rows[2].querySelector("button")).toBeNull();
    expect(rows[2].querySelector(".phone-review__missing")!.textContent).toBe("Not included in this backup");
    expect(rows[2].querySelector(".phone-review__missing-reason")!.textContent).toBe(printMaster.reason);
  });

  it("omits the reason line when a missing file has none", () => {
    const { fileRows } = setup({ ...baseModel, files: [{ ...printMaster, reason: undefined }] });
    expect(fileRows()[0].querySelector(".phone-review__missing")!.textContent).toBe("Not included in this backup");
    expect(fileRows()[0].querySelector(".phone-review__missing-reason")).toBeNull();
  });

  it("calls onDownload with the exact supplied id", () => {
    const oddId = "artifact:\"tech pack\"/rev-4?<x>";
    const { downloads, onDownload } = setup({ ...baseModel, files: [patternFile, { ...techPackFile, id: oddId }] });
    downloads()[1].click();
    downloads()[0].click();
    expect(onDownload.mock.calls).toEqual([[oddId], [patternFile.id]]);
  });

  it("never requests a missing or unknown file even when a click is forced", () => {
    const { downloads, fileRows, onDownload } = setup();
    fileRows()[2].click();
    fileRows()[2].querySelector<HTMLElement>(".phone-review__missing")!.click();

    const forced = downloads()[0];
    forced.dataset.fileId = printMaster.id;
    forced.click();
    forced.dataset.fileId = "artifact:not-in-backup";
    forced.click();
    expect(onDownload).not.toHaveBeenCalled();
  });

  it("drops the download action when an update marks the file missing", () => {
    const { handle, downloads, fileRows, onDownload } = setup();
    const stale = downloads()[0];
    handle.update({ ...baseModel, files: [{ ...patternFile, available: false }, techPackFile] });
    expect(stale.isConnected).toBe(false);
    stale.click();
    expect(fileRows()[0].querySelector("button")).toBeNull();
    expect(downloads().map((button) => button.dataset.fileId)).toEqual([techPackFile.id]);
    expect(onDownload).not.toHaveBeenCalled();
  });
});

describe("phone review updates and focus", () => {
  it("preserves the preview host element and its caller-rendered content across repeated updates", () => {
    const { handle, root } = setup();
    const preview = handle.previewHost;
    const rendering = document.createElement("canvas");
    preview.append(rendering);
    for (let index = 5; index <= 7; index += 1) {
      handle.update({ ...baseModel, revisionLabel: `Rev ${index}`, previewStatus: `Saved Rev ${index} preview` });
    }
    expect(handle.previewHost).toBe(preview);
    expect(root.contains(preview)).toBe(true);
    expect(Array.from(preview.children)).toEqual([rendering]);
    expect(root.querySelector(".phone-review__subtitle")!.textContent).toBe("Relaxed tee · Rev 7");
    expect(Array.from(root.querySelectorAll(".phone-review__fact-value")).map((value) => value.textContent)).toEqual(["Relaxed tee", "Rev 7"]);
  });

  it("restores focus to the same file's download after an update and falls back to the files panel", () => {
    const { handle, tab, panelFor, downloads } = setup();
    tab("files").click();
    downloads()[1].focus();
    handle.update({ ...baseModel, status: "Preparing Tech pack.pdf" });
    expect(document.activeElement).toBe(downloads()[1]);
    expect(downloads()[1].dataset.fileId).toBe(techPackFile.id);

    handle.update({ ...baseModel, files: [patternFile, { ...techPackFile, available: false }] });
    expect(document.activeElement).toBe(panelFor(tab("files")));
  });

  it("leaves focus outside the file list untouched during updates", () => {
    const { handle, root } = setup();
    const importButton = root.querySelector<HTMLButtonElement>(".phone-review__import")!;
    importButton.focus();
    handle.update({ ...baseModel, status: "Checking backup contents" });
    expect(document.activeElement).toBe(importButton);
  });
});

describe("phone review busy state", () => {
  it("disables import and downloads while busy, blocks forced clicks, keeps tabs usable and clears on update", () => {
    const { root, handle, onImport, onDownload, downloads, tab } = setup({ ...baseModel, busy: true, status: "Importing project backup" });
    const importButton = root.querySelector<HTMLButtonElement>(".phone-review__import")!;
    expect(root.getAttribute("aria-busy")).toBe("true");
    expect(importButton.disabled).toBe(true);
    expect(downloads().map((button) => button.disabled)).toEqual([true, true]);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      importButton.disabled = false;
      importButton.click();
      downloads()[0].disabled = false;
      downloads()[0].click();
    }
    expect(onImport).not.toHaveBeenCalled();
    expect(onDownload).not.toHaveBeenCalled();
    tab("files").click();
    expect(tab("files").getAttribute("aria-selected")).toBe("true");

    handle.update({ ...baseModel, busy: true, status: "Verifying", error: "Import failed. Your project is unchanged." });
    expect(root.querySelector("[role=alert]")!.textContent).toBe("Import failed. Your project is unchanged.");
    expect(importButton.disabled).toBe(true);

    // Status text alone never implies busy.
    handle.update({ ...baseModel, status: "Importing project backup" });
    expect(root.getAttribute("aria-busy")).toBe("false");
    expect(importButton.disabled).toBe(false);
    importButton.click();
    downloads()[0].click();
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(onDownload).toHaveBeenCalledWith(patternFile.id);
  });
});

describe("phone review disposal", () => {
  it("removes only its own region, detaches handlers and ignores later updates", () => {
    const { host, sibling, handle, root, onImport, onDownload, tab, downloads, key } = setup();
    const importButton = root.querySelector<HTMLButtonElement>(".phone-review__import")!;
    const download = downloads()[0];
    const files = tab("files");
    const review = tab("review");

    handle.dispose();
    expect(root.isConnected).toBe(false);
    expect(Array.from(host.children)).toEqual([sibling]);

    importButton.click();
    download.click();
    files.click();
    key(review, "End");
    expect(onImport).not.toHaveBeenCalled();
    expect(onDownload).not.toHaveBeenCalled();
    expect(review.getAttribute("aria-selected")).toBe("true");

    handle.update({ ...baseModel, projectName: "Changed after dispose" });
    expect(root.querySelector("h2")!.textContent).toBe("Tee study01");
    handle.dispose();
    expect(Array.from(host.children)).toEqual([sibling]);
  });

  it("gives each mounted instance distinct element ids", () => {
    const first = setup();
    const second = setup();
    const ids = [first.root, second.root].flatMap((root) => Array.from(root.querySelectorAll("[id]")).map((node) => node.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

it("adds Notes between Review and Files only when a notes host is provided", () => {
  const host = document.createElement("div"), notes = document.createElement("div");
  document.body.append(host); notes.textContent = "Draft note";
  const handle = mountPhoneReview(host, baseModel, { onImport: vi.fn(), onDownload: vi.fn(), notesHost: notes });
  disposers.push(() => handle.dispose());
  const tabs = [...handle.root.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  expect(tabs.map(tab => tab.textContent)).toEqual(["Review", "Notes", "Files"]);
  expect(handle.notesPanel?.contains(notes)).toBe(true);
  tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  expect(tabs[1].getAttribute("aria-selected")).toBe("true");
  expect(handle.notesPanel?.hidden).toBe(false);
  tabs[1].dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
  expect(tabs[2].getAttribute("aria-selected")).toBe("true");
  expect(handle.notesPanel?.hidden).toBe(true);
});

it("preserves an active note when the phone shell mounts", () => {
  const host = document.createElement("div"), notes = document.createElement("div"), textarea = document.createElement("textarea");
  document.body.append(notes, host); notes.append(textarea); textarea.value = "draft"; textarea.focus(); textarea.setSelectionRange(1, 3);
  const handle = mountPhoneReview(host, baseModel, { onImport: vi.fn(), onDownload: vi.fn(), notesHost: notes });
  disposers.push(() => handle.dispose());
  expect(handle.notesPanel?.hidden).toBe(false);
  expect(document.activeElement).toBe(textarea); expect([textarea.selectionStart, textarea.selectionEnd]).toEqual([1, 3]);
});
