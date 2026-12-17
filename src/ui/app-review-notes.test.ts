// @vitest-environment jsdom
// App-level proof that the mounted app reaches the real notes controller and
// store through its binding. Controller, panel and merge details are covered by
// their own module tests; these cases exercise only the integrated paths.
import { describe, it, expect, vi } from "vitest";
import {
  NodeBlob,
  webcrypto,
  IDBFactory,
  mountApp,
  unmountApp,
  openProjectWorkflow,
  deferred,
} from "./app.test-support";
import { openReviewNotesStore, type ReviewNotesStoreOptions } from "./review-notes-store";
import { createReviewNote, parseReviewNotesFile } from "./review-notes";

type Workflow = Awaited<ReturnType<typeof openProjectWorkflow>>;
const testCrypto = webcrypto as unknown as Crypto;
const MOUNT_TIMEOUT = 15_000;

const DESKTOP_WIDTH = 1024;
const PHONE_WIDTH = 390;
/** jsdom has no layout or matchMedia; only the width the app's resize handlers read is set. */
function resizeTo(width: number): void {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
  window.dispatchEvent(new Event("resize"));
}

interface NotesApp {
  readonly root: HTMLDivElement;
  readonly workflow: Workflow;
  readonly notesOptions: ReviewNotesStoreOptions;
  remount(): void;
}

async function withNotesApp(
  name: string,
  run: (app: NotesApp) => Promise<void>,
  setup: { readonly notesFactory?: IDBFactory; readonly onVersionChange?: () => void } = {},
): Promise<void> {
  localStorage.clear();
  vi.stubGlobal("crypto", testCrypto);
  vi.stubGlobal("Blob", NodeBlob);
  const originalWidth = Object.getOwnPropertyDescriptor(window, "innerWidth");
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: DESKTOP_WIDTH });
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: `${name}-${Date.now()}`, factory: new IDBFactory(), crypto: testCrypto },
    storage: localStorage,
    idFactory: () => webcrypto.randomUUID(),
    now: () => "2026-10-29T06:00:00.000Z",
  });
  const notesOptions: ReviewNotesStoreOptions = {
    factory: setup.notesFactory ?? new IDBFactory(),
    databaseName: `${name}-notes`,
    crypto: testCrypto,
    ...(setup.onVersionChange ? { onVersionChange: setup.onVersionChange } : {}),
  };
  const root = document.createElement("div");
  document.body.append(root);
  const remount = (): void => mountApp(root, { projectWorkflow: workflow, reviewNotesStoreOptions: notesOptions });
  try {
    remount();
    await run({ root, workflow, notesOptions, remount });
  } finally {
    unmountApp();
    workflow.close();
    root.remove();
    if (originalWidth) Object.defineProperty(window, "innerWidth", originalWidth);
    else delete (window as { innerWidth?: number }).innerWidth;
    vi.unstubAllGlobals();
    localStorage.clear();
  }
}

const notesPanel = (root: HTMLElement): HTMLElement => root.querySelector<HTMLElement>("section.review-notes")!;
const notesHost = (root: HTMLElement): HTMLElement => notesPanel(root).parentElement!;
const textarea = (root: HTMLElement): HTMLTextAreaElement => root.querySelector<HTMLTextAreaElement>("#review-notes-body")!;
const notesAction = (root: HTMLElement, action: string): HTMLButtonElement =>
  notesPanel(root).querySelector<HTMLButtonElement>(`[data-review-note-action="${action}"]`)!;
const typeNote = (root: HTMLElement, text: string): void => {
  const field = textarea(root);
  field.value = text;
  field.dispatchEvent(new Event("input", { bubbles: true }));
};
const waitReady = async (root: HTMLElement): Promise<void> => {
  await vi.waitFor(() => expect(root.querySelector('section.review-notes[data-review-notes-panel="ready"]')).not.toBeNull());
};
const notice = (root: HTMLElement): string | undefined =>
  notesPanel(root).querySelector("p.review-notes__notice")?.textContent ?? undefined;
const exportFeedback = (root: HTMLElement): string | undefined =>
  notesPanel(root).querySelector<HTMLElement>("[data-review-notes-export-feedback]")?.textContent ?? undefined;
async function saveNote(root: HTMLElement, text: string): Promise<void> {
  typeNote(root, text);
  notesAction(root, "save").click();
  await vi.waitFor(() => expect(notice(root)).toBe("Note saved on this device."));
}
async function storedNotes(options: ReviewNotesStoreOptions, projectId: string) {
  const store = await openReviewNotesStore(options);
  try { return (await store.list(projectId)).map((record) => record.note); } finally { store.close(); }
}
const headRevision = (workflow: Workflow) => {
  const active = workflow.snapshot.activeStyle;
  return workflow.snapshot.styleRevisions.find((row) => row.styleId === active.id && row.revisionId === active.revisionHeadId)!;
};
async function createStyleThroughProjects(root: HTMLElement, workflow: Workflow, name: string): Promise<void> {
  const previous = workflow.snapshot.activeStyle.id;
  const manager = root.querySelector<HTMLElement>("#project-manager-host")!;
  const field = manager.querySelector<HTMLInputElement>("#project-style-name")!;
  field.value = name;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  manager.querySelector<HTMLButtonElement>("[data-project-action='create']")!.click();
  await vi.waitFor(() => expect(workflow.snapshot.activeStyle.id).not.toBe(previous));
}
const flushTasks = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

describe("app review-notes binding", () => {
  it("opens notes from the Projects route on the exact saved revision, saves and reopens without changing the garment", async () => {
    await withNotesApp("app-notes-route", async ({ root, workflow, notesOptions, remount }) => {
      await waitReady(root);
      root.querySelector<HTMLButtonElement>("#studio-nav-projects")!.click();
      const route = root.querySelector<HTMLElement>("#studio-route-projects")!;
      expect(route.hidden).toBe(false);
      const details = route.querySelector<HTMLDetailsElement>("details.review-notes-workspace")!;
      expect(details.querySelector("summary")!.textContent).toBe("Review notes and returned files");
      expect(details.contains(notesPanel(root))).toBe(true);
      details.open = true;

      const project = workflow.snapshot.project;
      const style = workflow.snapshot.activeStyle;
      const head = headRevision(workflow);
      const designBefore = JSON.parse(JSON.stringify(style.design)) as unknown;
      const revisionsBefore = workflow.snapshot.styleRevisions.map((row) => [row.revisionId, row.revisionContentDigest]);
      expect(root.querySelector("#review-notes-composer-title")!.textContent).toBe(`New note for Saved revision ${head.revisionNumber}`);
      expect(notesPanel(root).querySelector("[data-review-notes-composer] .review-notes__meta")!.textContent)
        .toBe(`${project.name} · ${style.name}`);

      const body = "Hem sits 1 cm high at the side seam.\n<b>Check</b> the back 🧵";
      await saveNote(root, body);
      expect(notesPanel(root).querySelector(".review-notes__list .review-notes__body")!.textContent).toBe(body);
      expect(notesPanel(root).querySelector(".review-notes__list b")).toBeNull();
      expect(textarea(root).value).toBe("");

      const [note, ...rest] = await storedNotes(notesOptions, project.id);
      expect(rest).toEqual([]);
      expect(note).toMatchObject({ projectId: project.id, styleId: style.id, reviewedRevisionHash: head.revisionContentDigest, body });

      const reloaded = await workflow.reload();
      expect(reloaded.activeStyle.revisionHeadId).toBe(head.revisionId);
      expect(reloaded.styleRevisions.map((row) => [row.revisionId, row.revisionContentDigest])).toEqual(revisionsBefore);
      expect(reloaded.activeStyle.design).toEqual(designBefore);

      unmountApp();
      expect(root.querySelector("section.review-notes")).toBeNull();
      remount();
      await waitReady(root);
      const card = notesPanel(root).querySelector<HTMLElement>(`[data-review-note-card="${note!.noteId}"]`)!;
      expect(card.querySelector(".review-notes__body")!.textContent).toBe(body);
      expect(card.querySelector(".review-notes__meta")!.textContent)
        .toBe(`Saved · ${style.name} · Saved revision ${head.revisionNumber} · Whole style`);
    });
  }, 20_000);

  it("has one Notes tab and one controller on the phone host, and narrow changes move the same host with the draft", async () => {
    await withNotesApp("app-notes-phone", async ({ root }) => {
      await waitReady(root);
      const ids = [...root.querySelectorAll("[id]")].map((element) => element.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(root.querySelectorAll("section.review-notes")).toHaveLength(1);
      expect(root.querySelectorAll("textarea[data-review-note-field='body']")).toHaveLength(1);

      const tab = root.querySelector<HTMLButtonElement>('.phone-review [role="tab"][data-section="notes"]')!;
      expect(tab.textContent).toBe("Notes");
      const phonePanel = document.getElementById(tab.getAttribute("aria-controls")!)!;
      const details = root.querySelector<HTMLDetailsElement>("details.review-notes-workspace")!;
      const host = notesHost(root);
      expect(details.contains(host)).toBe(true);
      expect(phonePanel.hidden).toBe(true);

      textarea(root).focus();
      typeNote(root, "Phone draft keeps its place");
      textarea(root).setSelectionRange(2, 7);
      const field = textarea(root);
      resizeTo(PHONE_WIDTH);
      expect(phonePanel.contains(host)).toBe(true);
      expect(phonePanel.hidden).toBe(false);
      expect(tab.getAttribute("aria-selected")).toBe("true");
      expect(document.activeElement).toBe(field);
      expect([field.value, field.selectionStart, field.selectionEnd]).toEqual(["Phone draft keeps its place", 2, 7]);
      expect(root.querySelectorAll("section.review-notes")).toHaveLength(1);

      details.open = false;
      resizeTo(DESKTOP_WIDTH);
      expect(details.contains(host)).toBe(true);
      expect(details.open).toBe(true);
      expect(document.activeElement).toBe(field);
      expect(notesAction(root, "save").disabled).toBe(false);
    });
  }, MOUNT_TIMEOUT);

  it("mounts without matchMedia and leaves no unload guard or resize mover after unmount", async () => {
    await withNotesApp("app-notes-no-media", async ({ root }) => {
      expect((window as { matchMedia?: unknown }).matchMedia).toBeUndefined();
      await waitReady(root);
      typeNote(root, "Collar stands away from the neck");
      const guarded = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(guarded);
      expect(guarded.defaultPrevented).toBe(true);
      const host = notesHost(root);
      const field = textarea(root);

      unmountApp();
      expect(host.parentElement).toBeNull();
      expect(root.querySelector("details.review-notes-workspace")).toBeNull();
      resizeTo(PHONE_WIDTH);
      expect(host.parentElement).toBeNull();
      expect(field.value).toBe("Collar stands away from the neck");
      const unguarded = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(unguarded);
      expect(unguarded.defaultPrevented).toBe(false);
    });
  }, MOUNT_TIMEOUT);

  it("returns the saved notes file through Electron and keeps notes on cancel or rejection", async () => {
    const saveFile = vi.fn<(filename: string, content: string) => Promise<{ saved: boolean }>>();
    window.electronAPI = { saveFile };
    try {
      await withNotesApp("app-notes-electron", async ({ root, workflow, notesOptions }) => {
        await waitReady(root);
        await saveNote(root, "Neckband stretches unevenly");
        const projectId = workflow.snapshot.project.id;
        const stored = await storedNotes(notesOptions, projectId);

        const pending = deferred<{ saved: boolean }>();
        saveFile.mockReturnValueOnce(pending.promise);
        notesAction(root, "export").click();
        await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce());
        expect(notesAction(root, "export").textContent).toBe("Preparing…");
        expect(notesAction(root, "export").disabled).toBe(true);
        pending.resolve({ saved: true });
        await vi.waitFor(() => expect(exportFeedback(root)).toBe("Notes file ready to transfer."));
        const [filename, text] = saveFile.mock.calls[0]!;
        expect(filename).toBe(`infinidrip-${projectId}-review-notes.json`);
        const file = await parseReviewNotesFile(text, testCrypto);
        expect(file.projectId).toBe(projectId);
        expect(file.notes).toEqual(stored);

        saveFile.mockResolvedValueOnce({ saved: false });
        notesAction(root, "export").click();
        await vi.waitFor(() => expect(exportFeedback(root)).toBe("Download cancelled. Saved notes are unchanged."));
        expect(notesPanel(root).querySelector('[role="alert"]')).toBeNull();

        saveFile.mockRejectedValueOnce(new Error("The destination folder is read-only."));
        notesAction(root, "export").click();
        await vi.waitFor(() => expect(notesPanel(root).querySelector('[data-review-notes-export] [role="alert"]')?.textContent)
          .toBe("Couldn't prepare the notes file. The destination folder is read-only."));
        expect(notesAction(root, "export").disabled).toBe(false);
        expect(notesPanel(root).querySelectorAll(".review-notes__list [data-review-note-card]")).toHaveLength(1);
        expect(await storedNotes(notesOptions, projectId)).toEqual(stored);
        expect(saveFile).toHaveBeenCalledTimes(3);
      });
    } finally {
      delete window.electronAPI;
    }
  }, MOUNT_TIMEOUT);

  it("downloads the notes file in a browser through an object URL and revokes it", async () => {
    const createObjectURL = vi.fn((_blob: Blob) => "blob:review-notes-test");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    try {
      await withNotesApp("app-notes-browser", async ({ root, workflow, notesOptions }) => {
        const anchors: { href: string; download: string }[] = [];
        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
          anchors.push({ href: this.getAttribute("href")!, download: this.download });
        });
        await waitReady(root);
        await saveNote(root, "Armhole binding puckers");
        const projectId = workflow.snapshot.project.id;
        notesAction(root, "export").click();
        await vi.waitFor(() => expect(exportFeedback(root)).toBe("Notes file ready to transfer."));
        expect(anchors).toEqual([{ href: "blob:review-notes-test", download: `infinidrip-${projectId}-review-notes.json` }]);
        expect(createObjectURL).toHaveBeenCalledOnce();
        const file = await parseReviewNotesFile(await createObjectURL.mock.calls[0]![0].text(), testCrypto);
        expect(file.notes).toEqual(await storedNotes(notesOptions, projectId));
        expect(revokeObjectURL).not.toHaveBeenCalled();
        await vi.waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:review-notes-test"), { timeout: 3000 });
      });
    } finally {
      delete (URL as Partial<typeof URL>).createObjectURL;
      delete (URL as Partial<typeof URL>).revokeObjectURL;
    }
  }, 30_000);

  it("asks to save a dirty draft first, keeps it on Cancel and returns it with its original style revision after a style change", async () => {
    const showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
    const close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: showModal });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: close });
    const saveFile = vi.fn(async (_filename: string, _content: string) => ({ saved: true }));
    window.electronAPI = { saveFile };
    try {
      await withNotesApp("app-notes-save-first", async ({ root, workflow, notesOptions }) => {
        await waitReady(root);
        const project = workflow.snapshot.project;
        const original = workflow.snapshot.activeStyle;
        const originalHead = headRevision(workflow);
        typeNote(root, "Shoulder seam drifts forward");

        notesAction(root, "export").click();
        const prompt = notesPanel(root).querySelector<HTMLDialogElement>('dialog[data-review-notes-dialog="save-first"]')!;
        expect(prompt.open).toBe(true);
        expect(showModal).toHaveBeenCalledOnce();
        notesAction(root, "cancel-export").click();
        expect(notesPanel(root).querySelector("dialog")).toBeNull();
        expect(document.activeElement).toBe(notesAction(root, "export"));
        expect(textarea(root).value).toBe("Shoulder seam drifts forward");
        expect(saveFile).not.toHaveBeenCalled();
        expect(await storedNotes(notesOptions, project.id)).toEqual([]);

        await createStyleThroughProjects(root, workflow, "Second style");
        await vi.waitFor(() => expect(notice(root)).toBe(
          "Your unsaved note still belongs to the project, style and revision shown below. Save it or cancel it before starting another."));
        expect(notesPanel(root).querySelector("[data-review-notes-composer] .review-notes__meta")!.textContent)
          .toBe(`${project.name} · ${original.name}`);
        expect(textarea(root).value).toBe("Shoulder seam drifts forward");

        notesAction(root, "export").click();
        notesAction(root, "save-and-export").click();
        await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce());
        const [filename, text] = saveFile.mock.calls[0]!;
        expect(filename).toBe(`infinidrip-${project.id}-review-notes.json`);
        const file = await parseReviewNotesFile(text, testCrypto);
        expect(file.notes).toHaveLength(1);
        expect(file.notes[0]).toMatchObject({
          projectId: project.id, styleId: original.id, reviewedRevisionHash: originalHead.revisionContentDigest,
          body: "Shoulder seam drifts forward",
        });
        expect(file.notes).toEqual(await storedNotes(notesOptions, project.id));
        await vi.waitFor(() => expect(notesPanel(root).querySelector("[data-review-notes-composer] .review-notes__meta")!.textContent)
          .toBe(`${project.name} · Second style`));
        expect(textarea(root).value).toBe("");
      });
    } finally {
      delete window.electronAPI;
      delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
      delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
    }
  }, MOUNT_TIMEOUT);

  it("reloads notes on a committed snapshot or window focus, not on unrelated Project DOM changes", async () => {
    await withNotesApp("app-notes-refresh", async ({ root, workflow, notesOptions }) => {
      await waitReady(root);
      const style = workflow.snapshot.activeStyle;
      const head = headRevision(workflow);
      const other = await openReviewNotesStore(notesOptions);
      const external = await createReviewNote({
        noteId: webcrypto.randomUUID(), projectId: workflow.snapshot.project.id, styleId: style.id,
        reviewedRevisionHash: head.revisionContentDigest, body: "Written in another window",
        createdAt: "2026-10-29T06:05:00.000Z", updatedAt: "2026-10-29T06:05:00.000Z",
      }, testCrypto);
      await other.save(external, null);
      other.close();

      const field = textarea(root);
      const manager = root.querySelector<HTMLElement>("#project-manager-host")!;
      const styleName = manager.querySelector<HTMLInputElement>("#project-style-name")!;
      for (const value of ["N", "Ne", "New"]) {
        styleName.value = value;
        styleName.dispatchEvent(new Event("input", { bubbles: true }));
        manager.setAttribute("data-test-keystroke", value);
        await flushTasks();
      }
      expect(textarea(root)).toBe(field);
      expect(notesPanel(root).textContent).toContain("Saved notes (0)");

      window.dispatchEvent(new Event("focus"));
      await vi.waitFor(() => expect(notesPanel(root).textContent).toContain("Saved notes (1)"));
      expect(notesPanel(root).querySelector(`[data-review-note-card="${external.noteId}"] .review-notes__body`)!.textContent)
        .toBe("Written in another window");

      await createStyleThroughProjects(root, workflow, "Next style");
      await vi.waitFor(() => expect(notesPanel(root).querySelector("[data-review-notes-composer] .review-notes__meta")!.textContent)
        .toBe(`${workflow.snapshot.project.name} · Next style`));
      expect(root.querySelector("#review-notes-composer-title")!.textContent)
        .toBe(`New note for Saved revision ${headRevision(workflow).revisionNumber}`);
      expect(notesPanel(root).querySelector(`[data-review-note-card="${external.noteId}"] .review-notes__meta`)!.textContent)
        .toBe(`Saved · ${style.name} · Saved revision ${head.revisionNumber} · Whole style`);
    });
  }, MOUNT_TIMEOUT);

  it("removes notes listeners and closes the store on unmount, ignoring a pending export", async () => {
    const versionChanges = vi.fn();
    const saveFile = vi.fn<(filename: string, content: string) => Promise<{ saved: boolean }>>();
    window.electronAPI = { saveFile };
    try {
      await withNotesApp("app-notes-unmount", async ({ root, notesOptions }) => {
        await waitReady(root);
        await saveNote(root, "Sleeve cap sits flat");
        typeNote(root, "Unsaved thought");
        const guarded = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(guarded);
        expect(guarded.defaultPrevented).toBe(true);
        typeNote(root, "");

        const pending = deferred<{ saved: boolean }>();
        saveFile.mockReturnValueOnce(pending.promise);
        notesAction(root, "export").click();
        await vi.waitFor(() => expect(saveFile).toHaveBeenCalledOnce());
        const host = notesHost(root);
        const field = textarea(root);
        unmountApp();
        expect(root.querySelector("details.review-notes-workspace")).toBeNull();
        expect(host.isConnected).toBe(false);
        const frozen = host.innerHTML;
        pending.resolve({ saved: true });
        window.dispatchEvent(new Event("focus"));
        await flushTasks();
        expect(host.innerHTML).toBe(frozen);
        expect(host.textContent).not.toContain("Notes file ready to transfer.");

        field.value = "Typed after unmount";
        field.dispatchEvent(new Event("input", { bubbles: true }));
        const unguarded = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(unguarded);
        expect(unguarded.defaultPrevented).toBe(false);

        await new Promise<void>((resolve, reject) => {
          const upgrade = notesOptions.factory!.open(notesOptions.databaseName!, 2);
          upgrade.onblocked = () => reject(new Error("The unmounted app kept its notes connection open."));
          upgrade.onsuccess = () => { upgrade.result.close(); resolve(); };
          upgrade.onerror = () => reject(upgrade.error);
        });
        expect(versionChanges).not.toHaveBeenCalled();
      }, { onVersionChange: versionChanges });
    } finally {
      delete window.electronAPI;
    }
  }, MOUNT_TIMEOUT);

  it("keeps raw note text through unavailable storage, Copy and Retry until storage reopens", async () => {
    const real = new IDBFactory();
    let failOpen = true;
    const factory = {
      open: (name: string, version?: number) => {
        if (failOpen) throw new DOMException("Storage is disabled for this profile.", "SecurityError");
        return real.open(name, version);
      },
      deleteDatabase: (name: string) => real.deleteDatabase(name),
      cmp: (a: unknown, b: unknown) => real.cmp(a, b),
      databases: () => real.databases(),
    } as IDBFactory;
    const writeText = vi.fn<(text: string) => Promise<void>>();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      await withNotesApp("app-notes-unavailable", async ({ root, workflow, notesOptions }) => {
        const unavailable = "Notes storage is unavailable in this browser profile. Existing notes were not changed.";
        await vi.waitFor(() => expect(root.querySelector('section.review-notes[data-review-notes-panel="unavailable"]')).not.toBeNull());
        expect(notesPanel(root).querySelector('[role="alert"]')!.textContent).toBe(`Notes can't be opened on this device. ${unavailable}`);
        notesAction(root, "reopen").click();
        await vi.waitFor(() => expect(root.querySelector('section.review-notes[data-review-notes-panel="unavailable"]')).not.toBeNull());

        const raw = "  Waist ease 3 cm?\n<keep> exact spacing  ";
        typeNote(root, raw);
        notesAction(root, "save").click();
        await vi.waitFor(() => expect(notesPanel(root).querySelector("[data-review-notes-composer] [role=alert]")?.textContent)
          .toBe(`Couldn't save this note. ${unavailable} Your text is still in the box.`));
        expect(textarea(root).value).toBe(raw);

        writeText.mockRejectedValueOnce(new DOMException("Clipboard blocked", "NotAllowedError"));
        notesAction(root, "copy").click();
        await vi.waitFor(() => expect(notesPanel(root).textContent).toContain("Couldn't copy. Select the text in the box and copy it."));
        writeText.mockResolvedValueOnce();
        notesAction(root, "copy").click();
        await vi.waitFor(() => expect(notesPanel(root).textContent).toContain("Note text copied."));
        expect(writeText.mock.calls).toEqual([[raw], [raw]]);
        expect(textarea(root).value).toBe(raw);

        failOpen = false;
        notesAction(root, "retry").click();
        await vi.waitFor(() => expect(notice(root)).toBe("Note saved on this device."));
        const [note, ...rest] = await storedNotes(notesOptions, workflow.snapshot.project.id);
        expect(rest).toEqual([]);
        expect(note!.body).toBe(raw);
        expect(notesPanel(root).dataset.reviewNotesPanel).toBe("ready");
      }, { notesFactory: factory });
    } finally {
      delete (navigator as { clipboard?: unknown }).clipboard;
    }
  }, MOUNT_TIMEOUT);
});
