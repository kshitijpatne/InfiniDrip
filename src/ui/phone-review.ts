import "./phone-review.css";

export interface PhoneReviewFile {
  readonly id: string;
  readonly label: string;
  readonly filename: string;
  readonly revisionLabel: string;
  readonly available: boolean;
  readonly reason?: string;
}

export interface PhoneReviewModel {
  readonly projectName: string;
  readonly styleName: string;
  readonly revisionLabel: string;
  readonly previewStatus: string | null;
  readonly files: readonly PhoneReviewFile[];
  readonly status?: string;
  readonly error?: string;
  /** Set by the caller while a project operation runs; never derived from status text. */
  readonly busy?: boolean;
}

export interface PhoneReviewOptions {
  readonly notesHost?: HTMLElement;
  readonly onImport: () => void;
  readonly onDownload: (id: string) => void;
  /** The person moved to another tab: what the last operation said belongs to where it happened. */
  readonly onSectionChange?: () => void;
}

export interface PhoneReviewHandle {
  readonly root: HTMLElement;
  readonly previewHost: HTMLElement;
  readonly notesPanel?: HTMLElement;
  update(model: PhoneReviewModel): void;
  dispose(): void;
}

type PhoneReviewSection = "review" | "notes" | "files";

const MISSING_FILE_TEXT = "Not included in this backup";

let mountCount = 0;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function filesSummary(files: readonly PhoneReviewFile[]): string {
  if (files.length === 0) return "This backup lists no saved files. In Projects on desktop, keep a copy of this design's files, export a new backup, then open it here.";
  const included = files.filter((file) => file.available).length;
  const missing = files.length - included;
  const includedText = `${included} ${included === 1 ? "file" : "files"} included`;
  return missing === 0 ? `${includedText}.` : `${includedText}; ${missing} not included in this backup.`;
}

/**
 * Reduced phone review shell: read-only saved preview plus the files frozen in
 * a manually transferred project backup. The caller owns every record, the
 * preview rendering inside `previewHost`, import and download operations.
 */
export function mountPhoneReview(host: HTMLElement, model: PhoneReviewModel, options: PhoneReviewOptions): PhoneReviewHandle {
  const sections: readonly PhoneReviewSection[] = options.notesHost ? ["review", "notes", "files"] : ["review", "files"];
  const prefix = `phone-review-${++mountCount}`;
  let current = model;
  let selected: PhoneReviewSection = "review";
  let pendingDownloadId: string | undefined;
  let downloadWasBusy = false;
  let pendingImport = false;
  let importWasBusy = false;
  let disposed = false;

  const root = element("section", "phone-review");
  root.setAttribute("aria-labelledby", `${prefix}-title`);

  const header = element("header", "phone-review__header");
  const identity = element("div", "phone-review__identity");
  const title = element("h2", "phone-review__title");
  title.id = `${prefix}-title`;
  const subtitle = element("p", "phone-review__subtitle");
  identity.append(title, subtitle);
  const importButton = element("button", "phone-review__import", "Open project backup");
  importButton.type = "button";
  header.append(identity, importButton);

  const status = element("p", "phone-review__status");
  status.setAttribute("role", "status");
  const error = element("p", "phone-review__error");
  error.setAttribute("role", "alert");

  const tabList = element("div", "phone-review__tabs");
  tabList.setAttribute("role", "tablist");
  tabList.setAttribute("aria-label", "Review sections");

  const tabs = new Map<PhoneReviewSection, HTMLButtonElement>();
  const panels = new Map<PhoneReviewSection, HTMLElement>();
  for (const section of sections) {
    const tab = element("button", "phone-review__tab", section === "review" ? "Review" : section === "notes" ? "Notes" : "Files");
    tab.type = "button";
    tab.id = `${prefix}-tab-${section}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `${prefix}-panel-${section}`);
    tab.dataset.section = section;
    tabList.append(tab);
    tabs.set(section, tab);
    const panel = element("div", "phone-review__panel");
    panel.id = `${prefix}-panel-${section}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panel.tabIndex = -1;
    panels.set(section, panel);
  }
  const reviewPanel = panels.get("review")!;
  const filesPanel = panels.get("files")!;
  const notesPanel = panels.get("notes");
  const noteFocus = options.notesHost?.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
  const selection = noteFocus instanceof HTMLInputElement || noteFocus instanceof HTMLTextAreaElement
    ? { element: noteFocus, start: noteFocus.selectionStart, end: noteFocus.selectionEnd } : null;
  if (notesPanel && options.notesHost) notesPanel.append(options.notesHost);

  const previewHeading = element("h3", "phone-review__section-title", "Saved design");
  previewHeading.id = `${prefix}-preview-title`;
  const previewHost = element("div", "phone-review__preview");
  previewHost.setAttribute("role", "region");
  previewHost.setAttribute("aria-labelledby", previewHeading.id);
  const previewStatus = element("p", "phone-review__preview-status");
  previewStatus.id = `${prefix}-preview-status`;
  const facts = element("dl", "phone-review__facts");
  const styleValue = element("dd", "phone-review__fact-value");
  const revisionValue = element("dd", "phone-review__fact-value");
  facts.append(
    element("dt", "phone-review__fact-label", "Style"), styleValue,
    element("dt", "phone-review__fact-label", "Revision"), revisionValue,
  );
  const handoff = element("p", "phone-review__handoff", "Read only on this phone. Edit this project on desktop.");
  const about = element("details", "phone-review__about");
  const aboutSummary = element("summary", "phone-review__about-summary", "About backups on this phone");
  const aboutText = element("p", "phone-review__about-text", "This review copy stays on this phone. Nothing signs in or syncs.");
  const steps = element("ol", "phone-review__steps");
  steps.append(
    element("li", "", "On desktop, export a project backup."),
    element("li", "", "Copy the file to this phone with a cable, memory card or file app."),
    element("li", "", "Here, choose Open project backup."),
  );
  about.append(aboutSummary, aboutText, steps);
  reviewPanel.append(previewHeading, previewHost, previewStatus, facts, handoff, about);

  const filesHeading = element("h3", "phone-review__section-title", "Files in this backup");
  const filesSummaryText = element("p", "phone-review__files-summary");
  const fileList = element("ul", "phone-review__files");
  filesPanel.append(filesHeading, filesSummaryText, fileList);

  root.append(header, status, error, tabList, reviewPanel);
  if (notesPanel) root.append(notesPanel);
  root.append(filesPanel);

  function select(section: PhoneReviewSection, focus: boolean): void {
    selected = section;
    for (const candidate of sections) {
      const isSelected = candidate === section;
      const tab = tabs.get(candidate)!;
      tab.setAttribute("aria-selected", String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      panels.get(candidate)!.hidden = !isSelected;
    }
    if (focus) tabs.get(section)!.focus();
  }

  function renderFiles(): void {
    const active = document.activeElement;
    const focusedId = active instanceof HTMLButtonElement && fileList.contains(active) ? active.dataset.fileId : undefined;
    fileList.replaceChildren();
    for (const file of current.files) {
      const item = element("li", "phone-review__file");
      item.dataset.available = String(file.available);
      const text = element("div", "phone-review__file-text");
      text.append(
        element("p", "phone-review__file-name", file.filename),
        element("p", "phone-review__file-meta", `${file.label} · ${file.revisionLabel}`),
      );
      item.append(text);
      if (file.available) {
        const download = element("button", "phone-review__download", "Download");
        download.type = "button";
        download.disabled = current.busy === true;
        download.dataset.fileId = file.id;
        download.append(element("span", "phone-review__visually-hidden", ` ${file.filename}`));
        item.append(download);
      } else {
        const missing = element("p", "phone-review__missing", MISSING_FILE_TEXT);
        text.append(missing);
        if (file.reason) text.append(element("p", "phone-review__missing-reason", file.reason));
      }
      fileList.append(item);
    }
    if (current.busy === true) {
      downloadWasBusy = pendingDownloadId !== undefined;
      return;
    }
    const restoreId = focusedId ?? (downloadWasBusy ? pendingDownloadId : undefined);
    pendingDownloadId = undefined;
    downloadWasBusy = false;
    if (restoreId === undefined) return;
    const restored = Array.from(fileList.querySelectorAll<HTMLButtonElement>("button[data-file-id]"))
      .find((button) => button.dataset.fileId === restoreId);
    (restored ?? filesPanel).focus();
  }

  function render(): void {
    title.textContent = current.projectName;
    subtitle.textContent = `${current.styleName} · ${current.revisionLabel}`;
    status.textContent = current.status ?? "";
    error.textContent = current.error ?? "";
    root.setAttribute("aria-busy", String(current.busy === true));
    importButton.disabled = current.busy === true;
    styleValue.textContent = current.styleName;
    revisionValue.textContent = current.revisionLabel;
    previewStatus.textContent = current.previewStatus ?? "";
    previewStatus.hidden = current.previewStatus === null;
    if (current.previewStatus === null) previewHost.removeAttribute("aria-describedby");
    else previewHost.setAttribute("aria-describedby", previewStatus.id);
    filesSummaryText.textContent = filesSummary(current.files);
    renderFiles();
    if (current.busy === true) {
      if (pendingImport) importWasBusy = true;
    } else if (importWasBusy) {
      pendingImport = false;
      importWasBusy = false;
      importButton.focus();
    }
  }

  // Disabled buttons are not the only guard: a forced or synthetic click while
  // the caller reports work in progress must not start a second operation.
  const onImportClick = (): void => {
    if (current.busy !== true) {
      pendingImport = true;
      pendingDownloadId = undefined;
      downloadWasBusy = false;
      options.onImport();
    }
  };
  const onTabClick = (event: MouseEvent): void => {
    const tab = (event.target as Element).closest<HTMLButtonElement>("[role=tab]");
    if (!tab) return;
    const section = tab.dataset.section as PhoneReviewSection;
    const changed = section !== selected;
    select(section, false);
    if (changed) options.onSectionChange?.();
  };
  const onTabKey = (event: KeyboardEvent): void => {
    const index = sections.indexOf(selected);
    const last = sections.length - 1;
    const next = event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
        : event.key === "Home" ? 0
          : event.key === "End" ? last
            : -1;
    if (next < 0) return;
    event.preventDefault();
    const changed = sections[next] !== selected;
    select(sections[next], true);
    if (changed) options.onSectionChange?.();
  };
  const onFileClick = (event: MouseEvent): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button[data-file-id]");
    if (!button || current.busy === true) return;
    // Act only on the current record so a stale or altered control cannot
    // request a file that this backup does not include.
    const file = current.files.find((candidate) => candidate.id === button.dataset.fileId);
    if (!file?.available) return;
    pendingImport = false;
    importWasBusy = false;
    pendingDownloadId = file.id;
    options.onDownload(file.id);
    if (!current.busy) pendingDownloadId = undefined;
  };

  importButton.addEventListener("click", onImportClick);
  tabList.addEventListener("click", onTabClick);
  tabList.addEventListener("keydown", onTabKey);
  fileList.addEventListener("click", onFileClick);

  select(noteFocus ? "notes" : "review", false);
  render();
  host.append(root);
  noteFocus?.focus({ preventScroll: true });
  if (selection && selection.start !== null && selection.end !== null) selection.element.setSelectionRange(selection.start, selection.end);

  return {
    root,
    previewHost,
    ...(notesPanel ? { notesPanel } : {}),
    update(next: PhoneReviewModel): void {
      if (disposed) return;
      current = next;
      render();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      importButton.removeEventListener("click", onImportClick);
      tabList.removeEventListener("click", onTabClick);
      tabList.removeEventListener("keydown", onTabKey);
      fileList.removeEventListener("click", onFileClick);
      root.remove();
    },
  };
}
