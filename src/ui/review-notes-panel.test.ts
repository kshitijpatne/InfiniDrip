// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  renderReviewNotesPanel,
  type ReviewNoteCard,
  type ReviewNoteComposer,
  type ReviewNoteImportRow,
  type ReviewNotesImport,
  type ReviewNotesPanelModel,
} from "./review-notes-panel";

const NOTE_A = "11111111-1111-4111-8111-111111111111";
const NOTE_B = "22222222-2222-4222-8222-222222222222";
const NOTE_C = "33333333-3333-4333-8333-333333333333";
const HOSTILE = `<img src=x onerror="alert(1)"> & 'quoted' "text"`;

const card = (overrides: Partial<ReviewNoteCard> = {}): ReviewNoteCard => ({
  noteId: NOTE_A,
  body: "Print master still needs preparing before the next backup.",
  styleLabel: "Tee starter",
  revisionLabel: "Rev 4",
  targetLabel: "Whole style",
  relationship: "current",
  originLabel: "18:02 on this phone",
  ...overrides,
});

const composer = (overrides: Partial<ReviewNoteComposer> = {}): ReviewNoteComposer => ({
  mode: "new",
  revisionLabel: "Rev 4",
  body: "",
  targetChoices: [],
  targetId: null,
  status: { kind: "clean" },
  ...overrides,
});

function mount(model: ReviewNotesPanelModel): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderReviewNotesPanel(model);
  return host;
}

const ready = (overrides: Partial<ReviewNotesPanelModel> = {}): ReviewNotesPanelModel => ({
  availability: { kind: "ready" },
  notes: [],
  ...overrides,
});

const action = (host: HTMLElement, name: string, noteId?: string): HTMLButtonElement | null =>
  host.querySelector<HTMLButtonElement>(
    `button[data-review-note-action="${name}"]${noteId === undefined ? "" : `[data-review-note-id="${noteId}"]`}`,
  );

/** A disabled control's reason must be visible text reachable from the control. */
function reasonFor(host: HTMLElement, control: Element): string {
  const id = control.getAttribute("aria-describedby");
  expect(id).toBeTruthy();
  return host.querySelector(`#${id}`)!.textContent!;
}

const body = (host: HTMLElement): HTMLTextAreaElement =>
  host.querySelector<HTMLTextAreaElement>('textarea[data-review-note-field="body"]')!;

describe("availability", () => {
  it("names loading without offering any action", () => {
    const host = mount({ availability: { kind: "loading" }, notes: [card()], composer: composer() });
    const panel = host.querySelector("section.review-notes")!;
    expect(panel.getAttribute("aria-busy")).toBe("true");
    expect(panel.getAttribute("data-review-notes-panel")).toBe("loading");
    expect(host.querySelector('[role="status"]')!.textContent).toBe("Opening notes on this device…");
    expect(host.querySelectorAll("button, textarea, input, select")).toHaveLength(0);
  });

  it("shows the storage problem and its correction instead of notes or a composer", () => {
    const host = mount({
      availability: { kind: "unavailable", message: `Close other tabs. ${HOSTILE}` },
      notes: [card()],
    });
    const alert = host.querySelector('[role="alert"]')!;
    expect(alert.textContent).toBe(`Notes can't be opened on this device. Close other tabs. ${HOSTILE}`);
    expect(alert.querySelector("img")).toBeNull();
    expect(host.querySelector(".review-notes__list, textarea")).toBeNull();
    expect(action(host, "reopen")?.textContent).toBe("Reopen notes");
    const retainedDraft = mount({
      availability: { kind: "unavailable", message: "Storage is temporarily unavailable." },
      notes: [],
      composer: composer({ body: "Keep this draft", status: { kind: "dirty" } }),
    });
    expect(body(retainedDraft).value).toBe("Keep this draft");
  });

  it("keeps saved notes and the return file readable but offers no writes when read-only", () => {
    const host = mount({
      availability: { kind: "readonly", reason: "Another window is editing these notes." },
      notes: [card()],
      composer: composer({ body: "unsaved", status: { kind: "dirty" } }),
      receipt: { label: "Removed “Check the artwork”", available: true },
      exportNotes: { status: "idle", saveFirstPrompt: false },
      importNotes: { kind: "closed" },
    });
    expect(host.querySelector(".review-notes__notice")!.textContent).toBe("Read-only here. Another window is editing these notes.");
    expect(host.querySelector("textarea")).toBeNull();
    for (const name of ["edit", "delete", "rollback", "import", "save"]) expect(action(host, name)).toBeNull();
    expect(host.querySelector('[role="status"]')!.textContent).toBe("Removed “Check the artwork”");
    expect(action(host, "export")!.disabled).toBe(false);
    expect(host.querySelector(".review-notes__body")!.textContent).toBe(card().body);
  });

  it("renders the explicit discard confirmation as a closed native dialog", () => {
    const host = mount(ready({ discardPrompt: true, composer: composer({ body: "Keep this draft?", status: { kind: "dirty" } }) }));
    const dialog = host.querySelector<HTMLDialogElement>('dialog[data-review-notes-dialog="discard"]')!;
    expect(dialog.open).toBe(false);
    expect(host.querySelector(`#${dialog.getAttribute("aria-labelledby")}`)!.textContent).toBe("Discard unsaved note changes?");
    expect(dialog.querySelector("p")!.textContent).toBe("Your saved notes stay unchanged.");
    expect(action(host, "confirm-discard")!.textContent).toBe("Discard changes");
    expect(action(host, "cancel-discard")!.textContent).toBe("Keep editing");
  });
});

describe("composer", () => {
  it("blocks Save on an empty new note with a visible reason and offers the Create note route", () => {
    const host = mount(ready({ composer: composer({ contextLabel: "Draft for review on phone" }) }));
    expect(host.querySelector("h3")!.textContent).toBe("New note for Rev 4");
    expect(host.querySelector(".review-notes__meta")!.textContent).toBe("Draft for review on phone");
    const save = action(host, "save")!;
    expect(save.disabled).toBe(true);
    expect(save.className).toBe("review-notes__primary");
    expect(reasonFor(host, save)).toBe("Write a note to save it.");
    expect(body(host).getAttribute("aria-describedby")).toBe(save.getAttribute("aria-describedby"));
    expect(host.querySelector('select[data-review-note-field="target"]')).toBeNull();
    expect(host.querySelector('[data-review-note-field="device"]')).toBeNull();
    expect(action(host, "cancel-edit")?.disabled).toBe(true);
    const empty = host.querySelector(".review-notes__section:last-child p")!;
    expect(empty.textContent).toBe("No saved notes yet. Write a note, then choose Save note.");
    const route = empty.querySelector("a")!;
    expect(host.querySelector(route.getAttribute("href")!)).toBe(body(host));
  });

  it("offers Save for a dirty draft with the parent's actual targets and the typed device name", () => {
    const host = mount(ready({
      composer: composer({
        body: "Compare the neckline at 8 and 9 cm.",
        status: { kind: "dirty" },
        targetChoices: [{ targetId: "front", label: "Front" }, { targetId: "neckband", label: "Neckband" }],
        targetId: "neckband",
        deviceLabel: `My "phone"`,
      }),
    }));
    const save = action(host, "save")!;
    expect(save.disabled).toBe(false);
    expect(save.textContent).toBe("Save note");
    expect(reasonFor(host, save)).toBe("Not saved yet.");
    expect(body(host).value).toBe("Compare the neckline at 8 and 9 cm.");
    const select = host.querySelector<HTMLSelectElement>('select[data-review-note-field="target"]')!;
    expect([...select.options].map((option) => [option.value, option.textContent])).toEqual([
      ["", "Whole style"], ["front", "Front"], ["neckband", "Neckband"],
    ]);
    expect(select.value).toBe("neckband");
    expect(host.querySelector(`label[for="${select.id}"]`)!.textContent).toBe("About");
    const device = host.querySelector<HTMLInputElement>('input[data-review-note-field="device"]')!;
    expect(device.value).toBe(`My "phone"`);
    expect(device.disabled).toBe(false);
    expect(reasonFor(host, device)).toBe("Shown beside notes you return, such as “My phone”.");
  });

  it("selects Whole style when the note has no target among the supplied choices", () => {
    const host = mount(ready({
      composer: composer({ status: { kind: "dirty" }, body: "x", targetChoices: [{ targetId: "front", label: "Front" }] }),
    }));
    expect(host.querySelector<HTMLSelectElement>('select[data-review-note-field="target"]')!.value).toBe("");
  });

  it("keeps an unknown original target selected instead of rebinding it", () => {
    for (const targetChoices of [[], [{ targetId: "front", label: "Front" }]]) {
      const host = mount(ready({ composer: composer({ mode: "edit", editingNoteId: NOTE_A, body: "x", targetId: "pocket", targetChoices }) }));
      const select = host.querySelector<HTMLSelectElement>('select[data-review-note-field="target"]')!;
      expect(select.value).toBe("pocket");
      expect(select.selectedOptions[0]!.textContent).toBe("Original target (not in this revision)");
      expect(select.options[0]!.textContent).toBe("Whole style");
    }
  });

  it("retains an invalid draft in full and blocks Save with the parent's correction", () => {
    const long = "é".repeat(4001);
    const host = mount(ready({ composer: composer({ body: long, status: { kind: "dirty", invalidReason: "Shorten the note to 4,000 characters." } }) }));
    expect(body(host).value).toBe(long);
    expect(body(host).getAttribute("aria-invalid")).toBe("true");
    const save = action(host, "save")!;
    expect(save.disabled).toBe(true);
    expect(reasonFor(host, save)).toBe("Shorten the note to 4,000 characters.");
  });

  it("keeps text visible but locked while saving, and holds conflicting actions", () => {
    const host = mount(ready({
      notes: [card()],
      composer: composer({
        body: "Saving this text", status: { kind: "saving" }, deviceLabel: "",
        targetChoices: [{ targetId: "front", label: "Front" }],
      }),
      exportNotes: { status: "idle", saveFirstPrompt: false },
    }));
    expect(body(host).value).toBe("Saving this text");
    expect(body(host).readOnly).toBe(true);
    const save = action(host, "save")!;
    expect(save.disabled).toBe(true);
    expect(save.textContent).toBe("Saving…");
    expect(host.querySelector('[role="status"]')!.textContent).toBe("Saving…");
    expect(host.querySelector<HTMLSelectElement>('[data-review-note-field="target"]')!.disabled).toBe(true);
    expect(host.querySelector<HTMLInputElement>('[data-review-note-field="device"]')!.disabled).toBe(true);
    for (const name of ["edit", "delete"]) {
      const control = action(host, name, NOTE_A)!;
      expect(control.disabled).toBe(true);
      expect(reasonFor(host, control)).toBe("Edit and Remove return when saving finishes.");
    }
    const exportButton = action(host, "export")!;
    expect(exportButton.disabled).toBe(true);
    expect(reasonFor(host, exportButton)).toBe("Available when the note finishes saving.");
  });

  it("keeps the complete body after a failed save and offers Retry and Copy", () => {
    const text = "Compare the neckline at 8 and 9 cm.\nAlso check the artwork centre.";
    const host = mount(ready({ composer: composer({ body: text, status: { kind: "failed", message: `The browser refused the write. ${HOSTILE}` } }) }));
    const alert = host.querySelector('[role="alert"]')!;
    expect(alert.textContent).toBe(`Couldn't save this note. The browser refused the write. ${HOSTILE} Your text is still in the box.`);
    expect(alert.querySelector("img")).toBeNull();
    expect(body(host).value).toBe(text);
    expect(body(host).readOnly).toBe(false);
    expect(host.querySelector(".review-notes__state--error")!.textContent).toBe("Not saved.");
    expect(action(host, "save")).toBeNull();
    expect(action(host, "retry")!.className).toBe("review-notes__primary");
    expect(action(host, "retry")!.textContent).toBe("Retry save");
    expect(action(host, "copy")!.textContent).toBe("Copy note text");
    expect(host.querySelector('[role="status"]')).toBeNull();
  });

  it("reports the outcome of the explicit Copy press", () => {
    const copied = mount(ready({ composer: composer({ body: "x", status: { kind: "failed", message: "Full." }, copyStatus: "copied" }) }));
    expect(copied.querySelector('[role="status"]')!.textContent).toBe("Note text copied.");
    const failed = mount(ready({ composer: composer({ body: "x", status: { kind: "failed", message: "Full." }, copyStatus: "failed" }) }));
    expect(failed.querySelector('[role="status"]')!.textContent).toBe("Couldn't copy. Select the text in the box and copy it.");
  });
});

describe("editing a saved note", () => {
  const notes = [card(), card({ noteId: NOTE_B, body: "Check the artwork stays centred." })];

  it("marks the card being edited and names an unchanged edit", () => {
    const host = mount(ready({ notes, composer: composer({ mode: "edit", editingNoteId: NOTE_A, body: card().body }) }));
    expect(host.querySelector("h3")!.textContent).toBe("Edit note for Rev 4");
    expect(reasonFor(host, action(host, "save")!)).toBe("No changes to save.");
    expect(action(host, "cancel-edit")!.disabled).toBe(false);
    const editing = host.querySelector(`[data-review-note-card="${NOTE_A}"]`)!;
    expect(editing.classList.contains("review-notes__item--editing")).toBe(true);
    expect(editing.querySelector(".review-notes__state")!.textContent).toBe("Editing below.");
    expect(action(host, "edit", NOTE_A)).toBeNull();
    expect(action(host, "delete", NOTE_A)).not.toBeNull();
    expect(action(host, "edit", NOTE_B)!.disabled).toBe(false);
    expect(host.querySelector(`[data-review-note-card="${NOTE_B}"] .review-notes__state`)).toBeNull();
  });

  it("shows the saved text on the card and pending changes as not saved", () => {
    const host = mount(ready({ notes, composer: composer({ mode: "edit", editingNoteId: NOTE_A, body: "changed", status: { kind: "dirty" } }) }));
    const editing = host.querySelector(`[data-review-note-card="${NOTE_A}"]`)!;
    expect(editing.querySelector(".review-notes__body")!.textContent).toBe(card().body);
    expect(editing.querySelector(".review-notes__meta")!.textContent).toBe("Saved · Tee starter · Rev 4 · Whole style · 18:02 on this phone");
    expect(editing.querySelector(".review-notes__state")!.textContent).toBe("Editing below. Changes aren't saved yet.");
    expect(body(host).value).toBe("changed");
  });

  it("holds Cancel edit while the edit is saving", () => {
    const host = mount(ready({ notes, composer: composer({ mode: "edit", editingNoteId: NOTE_A, body: "changed", status: { kind: "saving" } }) }));
    const cancel = action(host, "cancel-edit")!;
    expect(cancel.disabled).toBe(true);
    expect(reasonFor(host, cancel)).toBe("Saving…");
  });
});

describe("saved notes", () => {
  it("lists bodies as text with revision relationship and unresolved reasons visible", () => {
    const long = `${"Long note ".repeat(10)}end`;
    const host = mount(ready({
      composer: composer(),
      notes: [
        card({ body: HOSTILE, originLabel: "" }),
        card({ noteId: NOTE_B, relationship: "older", revisionLabel: "Rev 3", body: long, originLabel: undefined }),
        card({ noteId: NOTE_C, relationship: "unresolved", targetLabel: "Pocket", unresolvedReason: "Pocket isn't in this style." }),
        card({ noteId: "44444444-4444-4444-8444-444444444444", relationship: "unresolved" }),
      ],
    }));
    expect(host.querySelector(".review-notes__section:nth-of-type(2) h3")!.textContent).toBe("Saved notes (4)");
    const [first, older, unresolved, fallback] = [...host.querySelectorAll(".review-notes__item")];
    expect(first!.querySelector("img")).toBeNull();
    expect(first!.querySelector(".review-notes__body")!.textContent).toBe(HOSTILE);
    expect(first!.querySelector(".review-notes__meta")!.textContent).toBe("Saved · Tee starter · Rev 4 · Whole style");
    expect(first!.querySelector(".review-notes__warning")).toBeNull();
    expect(action(host, "edit", NOTE_A)!.getAttribute("aria-label")).toBe(`Edit note: ${HOSTILE}`);
    expect(older!.querySelector(".review-notes__meta")!.textContent).toBe("Saved · Tee starter · Rev 3 (earlier revision) · Whole style");
    expect(action(host, "delete", NOTE_B)!.getAttribute("aria-label")).toBe(`Remove note: ${long.slice(0, 47)}…`);
    expect(action(host, "delete", NOTE_B)!.textContent).toBe("Remove");
    expect(unresolved!.querySelector(".review-notes__warning")!.textContent).toBe("Needs review. Pocket isn't in this style.");
    expect(fallback!.querySelector(".review-notes__warning")!.textContent)
      .toBe("Needs review. Its style, revision or target isn't found in this project.");
  });

  it("states an empty list plainly when there is no composer", () => {
    const host = mount(ready());
    expect(host.querySelector("p")!.textContent).toBe("No saved notes yet.");
    expect(host.querySelector("a")).toBeNull();
  });
});

describe("undo receipt", () => {
  it("offers Undo only for an available receipt", () => {
    const available = mount(ready({ receipt: { label: "Removed “Print master”", available: true } }));
    const undo = action(available, "rollback")!;
    expect(undo.disabled).toBe(false);
    expect(undo.textContent).toBe("Undo");
    expect(undo.hasAttribute("aria-describedby")).toBe(false);
    expect(available.querySelector('[role="status"] span')!.textContent).toBe("Removed “Print master”");
  });

  it("names why a receipt can no longer be undone", () => {
    const named = mount(ready({ receipt: { label: "Imported 3 notes", available: false, unavailableReason: "A note was edited after the import." } }));
    expect(action(named, "rollback")!.disabled).toBe(true);
    expect(reasonFor(named, action(named, "rollback")!)).toBe("A note was edited after the import.");
    const fallback = mount(ready({ receipt: { label: `Imported ${HOSTILE}`, available: false } }));
    expect(reasonFor(fallback, action(fallback, "rollback")!)).toBe("This change can no longer be undone.");
    expect(fallback.querySelector("img")).toBeNull();
  });

  it("holds a second Undo while one is running", () => {
    const host = mount(ready({ receipt: { label: "Removed a note", available: true, busy: true } }));
    expect(action(host, "rollback")!.disabled).toBe(true);
    expect(action(host, "rollback")!.textContent).toBe("Undoing…");
  });
});

describe("return notes file", () => {
  it("explains the ordered manual handoff in a closed disclosure beside the file actions", () => {
    const desktop = mount(ready({
      notes: [card()],
      exportNotes: { status: "idle", saveFirstPrompt: false },
      importNotes: { kind: "closed" },
      notice: "Returned notes are ready to review.",
    }));
    expect(desktop.querySelector('[role="status"]')!.textContent).toBe("Returned notes are ready to review.");
    const desktopPanel = desktop.querySelector("section.review-notes")!;
    const desktopHelp = desktop.querySelector<HTMLDetailsElement>("details.review-notes__handoff")!;
    expect(desktopPanel.lastElementChild).toBe(desktopHelp);
    expect(desktopHelp.open).toBe(false);
    expect(desktopHelp.querySelector("summary")!.textContent).toBe("Review on another device");
    expect([...desktopHelp.querySelectorAll("ol > li")].map((step) => step.textContent)).toEqual([
      "In Projects on desktop, export a project backup; transfer it to the phone and open it.",
      "On the phone, save notes, choose Return notes file, and transfer that JSON file back.",
      "On desktop, open the original project, choose Import returned notes, then check the preview before applying.",
    ]);
    expect(desktopHelp.querySelector("p")!.textContent).toBe("Project backups and notes files are separate.");
    expect(action(desktop, "export")).not.toBeNull();
    expect(action(desktop, "import")).not.toBeNull();

    const phone = mount(ready({
      notes: [card()],
      exportNotes: { status: "idle", saveFirstPrompt: false },
    }));
    const phoneHelp = phone.querySelector<HTMLDetailsElement>("details.review-notes__handoff")!;
    expect(phone.querySelector("section.review-notes")!.lastElementChild).toBe(phoneHelp);
    expect(phoneHelp.open).toBe(false);
    expect(action(phone, "export")).not.toBeNull();
    expect(action(phone, "import")).toBeNull();
    expect(phoneHelp.textContent).toBe(desktopHelp.textContent);
  });

  it("needs a saved note before returning a file", () => {
    const host = mount(ready({ exportNotes: { status: "idle", saveFirstPrompt: false } }));
    const exportButton = action(host, "export")!;
    expect(exportButton.disabled).toBe(true);
    expect(reasonFor(host, exportButton)).toBe("Save a note before returning a file.");
  });

  it("returns saved notes only and states that", () => {
    const host = mount(ready({ notes: [card()], exportNotes: { status: "idle", saveFirstPrompt: false } }));
    expect(action(host, "export")!.disabled).toBe(false);
    expect(action(host, "export")!.textContent).toBe("Return notes file");
    expect(reasonFor(host, action(host, "export")!)).toBe("Includes saved notes only.");
    expect(host.querySelector("dialog")).toBeNull();
  });

  it("keeps export feedback beside the local return controls", () => {
    const single = mount(ready({ notes: [card()], exportNotes: {
      status: "idle", saveFirstPrompt: false, feedback: "Notes file ready to transfer.",
    } }));
    const singleSection = single.querySelector<HTMLElement>("[data-review-notes-export]")!;
    const singleFeedback = singleSection.querySelector<HTMLElement>("[data-review-notes-export-feedback]")!;
    expect(singleFeedback.getAttribute("role")).toBe("status");
    expect(singleFeedback.textContent).toBe("Notes file ready to transfer.");
    expect(singleFeedback.previousElementSibling?.classList.contains("review-notes__actions")).toBe(true);

    const multipart = mount(ready({ notes: [card()], exportNotes: {
      status: "ready", saveFirstPrompt: false, feedback: "2 files ready to download.",
      parts: [
        { partNumber: 1, totalParts: 2, noteCount: 1, byteLength: 512 },
        { partNumber: 2, totalParts: 2, noteCount: 1, byteLength: 512 },
      ],
    } }));
    const multiSection = multipart.querySelector<HTMLElement>("[data-review-notes-export]")!;
    const multiFeedback = multiSection.querySelector<HTMLElement>("[data-review-notes-export-feedback]")!;
    expect(multiFeedback.getAttribute("role")).toBe("status");
    expect(multiFeedback.textContent).toBe("2 files ready to download.");
    expect(multiFeedback.previousElementSibling?.textContent).toContain("Select all parts together on desktop");
  });

  it("shows each prepared sidecar as a separate download with its own count and byte size", () => {
    const host = mount(ready({ notes: [card()], exportNotes: {
      status: "ready", saveFirstPrompt: false,
      parts: [
        { partNumber: 1, totalParts: 2, noteCount: 300, byteLength: 750 * 1024 },
        { partNumber: 2, totalParts: 2, noteCount: 1, byteLength: 1024 * 1024 },
      ],
    } }));
    expect(host.querySelectorAll("[data-review-notes-export-part]")).toHaveLength(2);
    expect([...host.querySelectorAll("[data-review-notes-export-part]")].map(row => row.textContent)).toEqual([
      "Project notes · Part 1 of 2300 notes · 750 KiB · JSONDownload part 1",
      "Project notes · Part 2 of 21 note · 1 MiB · JSONDownload part 2",
    ]);
    expect([...host.querySelectorAll<HTMLButtonElement>('[data-review-note-action="export-part"]')].map(button => button.dataset.reviewNotePartIndex))
      .toEqual(["0", "1"]);
    expect(host.textContent).toContain("Select all parts together on desktop");
    expect(action(host, "prepare-export")!.textContent).toBe("Prepare files again");
  });

  it("keeps prepared part downloads available after one part download fails", () => {
    const host = mount(ready({ notes: [card()], exportNotes: {
      status: "failed", message: "Allow downloads, then try again.", saveFirstPrompt: false,
      parts: [{ partNumber: 1, totalParts: 2, noteCount: 1, byteLength: 512 }],
    } }));
    expect(host.querySelector('[role="alert"]')!.textContent).toBe("Couldn't download this notes part. Allow downloads, then try again.");
    expect(action(host, "export-part")!.disabled).toBe(false);
    expect(host.textContent).toContain("1 note · 512 bytes · JSON");
  });

  it("announces and locks the part currently being downloaded", () => {
    const host = mount(ready({ notes: [card()], exportNotes: {
      status: "exporting", activePartNumber: 2, saveFirstPrompt: false,
      parts: [
        { partNumber: 1, totalParts: 2, noteCount: 1, byteLength: 1 },
        { partNumber: 2, totalParts: 2, noteCount: 1, byteLength: 1 },
      ],
    } }));
    expect(host.querySelector('[role="status"]')!.textContent).toBe("Downloading part 2…");
    expect([...host.querySelectorAll<HTMLButtonElement>('[data-review-note-action="export-part"]')].map(control => [control.textContent, control.disabled]))
      .toEqual([["Download part 1", true], ["Downloading…", true]]);

    const noActivePart = mount(ready({ notes: [card()], exportNotes: {
      status: "exporting", saveFirstPrompt: false,
      parts: [{ partNumber: 1, totalParts: 2, noteCount: 1, byteLength: 1 }],
    } }));
    expect(noActivePart.querySelector('[role="status"]')!.textContent).toBe("Downloading part …");
  });

  it("holds duplicate exports while preparing and reports failure with a correction", () => {
    const exporting = mount(ready({ notes: [card()], exportNotes: { status: "exporting", saveFirstPrompt: false } }));
    expect(action(exporting, "export")!.disabled).toBe(true);
    expect(action(exporting, "export")!.textContent).toBe("Preparing…");
    expect(exporting.querySelector('[role="status"]')!.textContent).toBe("Preparing the notes file…");
    const failed = mount(ready({ notes: [card()], exportNotes: { status: "failed", message: "Allow downloads, then try again.", saveFirstPrompt: false } }));
    expect(failed.querySelector('[role="alert"]')!.textContent).toBe("Couldn't prepare the notes file. Allow downloads, then try again.");
    expect(action(failed, "export")!.disabled).toBe(false);
    const fallback = mount(ready({ notes: [card()], exportNotes: { status: "failed", saveFirstPrompt: false } }));
    expect(fallback.querySelector('[role="alert"]')!.textContent).toBe("Couldn't prepare the notes file. Try again.");
  });

  it("renders a closed, labelled Save first dialog for the parent to open", () => {
    const host = mount(ready({
      notes: [card()],
      composer: composer({ body: "unsaved", status: { kind: "dirty" } }),
      exportNotes: { status: "idle", saveFirstPrompt: true },
    }));
    const dialog = host.querySelector<HTMLDialogElement>('dialog[data-review-notes-dialog="save-first"]')!;
    expect(dialog.hasAttribute("open")).toBe(false);
    expect(host.querySelector(`#${dialog.getAttribute("aria-labelledby")}`)!.textContent).toBe("Save your note first?");
    expect(host.querySelector(`#${dialog.getAttribute("aria-describedby")}`)!.textContent)
      .toBe("The notes file includes saved notes only. Your unsaved text isn't in it yet.");
    expect(dialog.querySelector('[data-review-note-action="save-and-export"]')!.textContent).toBe("Save first");
    expect(dialog.querySelector('[data-review-note-action="cancel-export"]')!.textContent).toBe("Cancel");
  });
});

describe("importing returned notes", () => {
  const withImport = (importNotes: ReviewNotesImport): HTMLElement => mount(ready({ notes: [card()], importNotes }));

  it("starts from a named Import action", () => {
    const host = withImport({ kind: "closed" });
    expect(action(host, "import")!.textContent).toBe("Import returned notes");
    expect(host.querySelector("input[type=file]")).toBeNull();
  });

  it("offers a labelled JSON picker that the parent reads, with whole-file rejection reasons", () => {
    const host = withImport({ kind: "choose" });
    const input = host.querySelector<HTMLInputElement>("input[type=file][data-review-notes-file]")!;
    expect(input.accept).toBe("application/json,.json");
    expect(host.querySelector(`label[for="${input.id}"]`)!.textContent).toBe("Choose returned notes files");
    expect(input.multiple).toBe(true);
    expect(input.hasAttribute("aria-describedby")).toBe(false);
    expect(action(host, "cancel-import")).not.toBeNull();
    const rejected = withImport({ kind: "choose", error: `These notes belong to another project. Open that project first. ${HOSTILE}` });
    const alert = rejected.querySelector<HTMLElement>('[role="alert"]')!;
    expect(alert.getAttribute("data-review-notes-import-focus")).toBe("error");
    expect(alert.tabIndex).toBe(-1);
    expect(alert.textContent).toBe(`This file can't be imported. These notes belong to another project. Open that project first. ${HOSTILE} Nothing was changed.`);
    expect(alert.querySelector("img")).toBeNull();
    expect(reasonFor(rejected, rejected.querySelector("input[type=file]")!)).toBe(alert.textContent);
  });

  it("names file checking and allows cancelling it", () => {
    const host = withImport({ kind: "reading" });
    expect(host.querySelector('[data-review-notes-import="reading"]')!.getAttribute("aria-busy")).toBe("true");
    expect(host.querySelector('[role="status"]')!.textContent).toBe("Checking the returned files…");
    expect(action(host, "cancel-import")!.disabled).toBe(false);
  });

  const desktop = card({ noteId: NOTE_B, body: "Check the artwork stays centred if the neckline moves to 9 cm.", revisionLabel: "Rev 5", originLabel: "Edited 27 Oct, 09:20 on this computer" });
  const returned = card({ noteId: NOTE_B, body: "Check the artwork stays centred after the neckline change.", relationship: "older", originLabel: "“My phone”, 26 Oct 18:09" });
  const rows: ReviewNoteImportRow[] = [
    { kind: "add", incoming: card({ noteId: NOTE_A, body: HOSTILE, relationship: "older" }) },
    { kind: "unchanged", incoming: card({ noteId: NOTE_C, body: "Print master still needs preparing." }) },
    { kind: "conflict", incoming: returned, desktop, reason: "This note was changed on desktop after it was last returned.", choice: "undecided" },
  ];

  it("previews every row with counts, both conflict bodies and no clock-based winner", () => {
    const host = withImport({ kind: "preview", sourceLabel: "“My phone”", rows, canApply: false, blockedReason: "Choose a version for 1 edited note.", status: "ready" });
    const heading = host.querySelector<HTMLHeadingElement>('[data-review-notes-import-focus="preview"]')!;
    expect(heading.textContent).toBe("Returned notes from “My phone”");
    expect(heading.tabIndex).toBe(-1);
    expect([...host.querySelectorAll(".review-notes__counts li")].map((item) => item.textContent))
      .toEqual(["3 notes", "1 to add", "1 unchanged", "1 edited on both devices"]);
    const [add, unchanged, conflict] = [...host.querySelectorAll<HTMLElement>("[data-review-note-row]")];
    expect(add!.querySelector("img")).toBeNull();
    expect(add!.querySelector(".review-notes__body")!.textContent).toBe(HOSTILE);
    expect(add!.querySelector(".review-notes__meta")!.textContent).toBe("Tee starter · Rev 4 (earlier revision) · Whole style · 18:02 on this phone");
    expect(add!.querySelector(".review-notes__tag")!.textContent).toBe("Will add");
    expect(unchanged!.querySelector(".review-notes__tag")!.textContent).toBe("Unchanged");
    expect(conflict!.querySelector("strong")!.textContent).toBe("Edited on both devices");
    expect(conflict!.querySelector(".review-notes__tag--conflict")!.textContent).toBe("Needs a choice");
    expect([...conflict!.querySelectorAll(".review-notes__copy")].map((copy) => [
      copy.querySelector("h4")!.textContent, copy.querySelector(".review-notes__meta")!.textContent, copy.querySelector(".review-notes__body")!.textContent,
    ])).toEqual([
      ["Desktop copy", "Tee starter · Rev 5 · Whole style · Edited 27 Oct, 09:20 on this computer", desktop.body],
      ["Returned copy", "Tee starter · Rev 4 (earlier revision) · Whole style · “My phone”, 26 Oct 18:09", returned.body],
    ]);
    const choice = conflict!.querySelector<HTMLSelectElement>(`select[data-review-note-choice="${NOTE_B}"]`)!;
    expect([...choice.options].map((option) => [option.value, option.textContent])).toEqual([
      ["undecided", "Choose a version…"], ["keep-desktop", "Keep desktop copy"], ["use-returned", "Use returned copy"], ["keep-both", "Keep both"],
    ]);
    expect(choice.value).toBe("undecided");
    expect(host.querySelector(`label[for="${choice.id}"]`)!.textContent).toBe("Keep which version?");
    const apply = action(host, "apply-import")!;
    expect(apply.disabled).toBe(true);
    expect(apply.textContent).toBe("Import returned notes");
    expect(reasonFor(host, apply)).toBe("Choose a version for 1 edited note.");
    expect(action(host, "cancel-import")!.disabled).toBe(false);
    expect(host.querySelector("details summary")!.textContent).toBe("Note source details");
    expect(host.querySelector("details p")!.textContent).toContain("don't decide which copy is kept");
  });

  it("shows a decided conflict, an update's two bodies and unresolved acknowledgement", () => {
    const unresolved = card({ noteId: NOTE_C, relationship: "unresolved", targetLabel: "Pocket", unresolvedReason: "Pocket isn't part of this style." });
    const host = withImport({
      kind: "preview", sourceLabel: "notes.json", canApply: true, status: "ready",
      rows: [
        { kind: "conflict", incoming: returned, desktop, reason: "Changed on both.", choice: "keep-both" },
        { kind: "update", incoming: card({ body: "Returned text" }), desktop: card({ body: "Desktop text" }) },
        { kind: "add", incoming: unresolved, acknowledged: false },
        { kind: "add", incoming: { ...unresolved, noteId: "44444444-4444-4444-8444-444444444444" }, acknowledged: true },
      ],
    });
    expect([...host.querySelectorAll(".review-notes__counts li")].map((item) => item.textContent))
      .toEqual(["4 notes", "2 to add", "1 to update", "1 edited on both devices"]);
    const [conflict, update, pending, acknowledged] = [...host.querySelectorAll<HTMLElement>("[data-review-note-row]")];
    expect(conflict!.querySelector(".review-notes__tag")!.textContent).toBe("Choice: Keep both");
    expect(conflict!.querySelector(".review-notes__tag--conflict")).toBeNull();
    expect(conflict!.querySelector("select")!.value).toBe("keep-both");
    expect(update!.querySelector(".review-notes__tag")!.textContent).toBe("Will update");
    expect([...update!.querySelectorAll(".review-notes__copy")].map((copy) => [copy.querySelector("h4")!.textContent, copy.querySelector(".review-notes__body")!.textContent]))
      .toEqual([["Desktop copy now", "Desktop text"], ["Returned update", "Returned text"]]);
    expect(pending!.querySelector(".review-notes__warning")!.textContent).toBe("Needs review. Pocket isn't part of this style.");
    const ack = pending!.querySelector<HTMLInputElement>(`input[type=checkbox][data-review-note-ack="${NOTE_C}"]`)!;
    expect(ack.checked).toBe(false);
    expect(ack.closest("label")!.textContent).toBe("Import as unresolved. It stays unattached to any garment part.");
    expect(acknowledged!.querySelector<HTMLInputElement>("input[type=checkbox]")!.checked).toBe(true);
    const apply = action(host, "apply-import")!;
    expect(apply.disabled).toBe(false);
    expect(reasonFor(host, apply)).toBe("Ready to import.");
  });

  it("uses a general reason when the parent blocks Apply without one", () => {
    const host = withImport({ kind: "preview", sourceLabel: "x", rows: [rows[0]!], canApply: false, status: "ready" });
    expect(host.querySelector(".review-notes__counts li")!.textContent).toBe("1 note");
    expect(reasonFor(host, action(host, "apply-import")!)).toBe("Complete the choices above to import.");
  });

  it("counts only the kinds present and titles a non-conflicting update", () => {
    const host = withImport({
      kind: "preview", sourceLabel: "x", canApply: true, status: "ready",
      rows: [{ kind: "update", incoming: card({ body: "Returned text" }), desktop: card({ body: "Desktop text" }) }],
    });
    expect([...host.querySelectorAll(".review-notes__counts li")].map((item) => item.textContent)).toEqual(["1 note", "1 to update"]);
    expect(host.querySelector("[data-review-note-row] strong")!.textContent).toBe("Changed on the returning device");
  });

  it("locks every choice while applying", () => {
    const host = withImport({
      kind: "preview", sourceLabel: "x", canApply: true, status: "applying",
      rows: [rows[2]!, { kind: "add", incoming: card({ relationship: "unresolved" }), acknowledged: true }],
    });
    expect(host.querySelector('[data-review-notes-import="preview"]')!.getAttribute("aria-busy")).toBe("true");
    const apply = action(host, "apply-import")!;
    expect(apply.disabled).toBe(true);
    expect(apply.textContent).toBe("Importing…");
    expect(host.querySelector('[role="status"]')!.textContent).toBe("Importing returned notes…");
    expect(action(host, "cancel-import")!.disabled).toBe(true);
    expect(reasonFor(host, action(host, "cancel-import")!)).toBe("Importing returned notes…");
    expect(host.querySelector<HTMLSelectElement>("select[data-review-note-choice]")!.disabled).toBe(true);
    expect(host.querySelector<HTMLInputElement>("input[data-review-note-ack]")!.disabled).toBe(true);
  });

  it("keeps the preview after a failed apply and offers to try again", () => {
    const host = withImport({ kind: "preview", sourceLabel: "x", rows, canApply: true, status: "failed", message: "Another window changed a note. Review the preview again." });
    expect(host.querySelector('[role="alert"]')!.textContent)
      .toBe("Couldn't import these notes. Another window changed a note. Review the preview again. Your existing notes are unchanged and this preview is kept.");
    expect(host.querySelectorAll("[data-review-note-row]")).toHaveLength(3);
    expect(action(host, "apply-import")!.textContent).toBe("Try import again");
    expect(action(host, "apply-import")!.disabled).toBe(false);
    const fallback = withImport({ kind: "preview", sourceLabel: "x", rows, canApply: true, status: "failed" });
    expect(fallback.querySelector('[role="alert"]')!.textContent).toContain("Couldn't import these notes. Try again.");
  });
});

