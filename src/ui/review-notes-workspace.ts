import { createReviewNotesController, type ReviewNotesControllerOptions } from "./review-notes-controller";
import "./review-notes-panel.css";
import "./review-notes-workspace.css";

export interface ReviewNotesWorkspaceOptions extends Omit<ReviewNotesControllerOptions, "host"> {
  readonly desktopParent: HTMLElement;
}
export interface ReviewNotesWorkspace {
  readonly host: HTMLElement;
  refresh(): Promise<void>;
  attachPhonePanel(parent: HTMLElement | null): void;
  dispose(): void;
}

/** A single controller and DOM host follow the available review surface. */
export function mountReviewNotesWorkspace(options: ReviewNotesWorkspaceOptions): ReviewNotesWorkspace {
  // The same width boundary as the phone CSS and the app's phone resize handler.
  const isPhoneWidth = (): boolean => window.innerWidth <= 760;
  let phoneWidth = isPhoneWidth();
  const details = document.createElement("details");
  details.className = "review-notes-workspace";
  const summary = document.createElement("summary");
  summary.textContent = "Review notes and returned files";
  const host = document.createElement("div");
  details.append(summary, host);
  options.desktopParent.append(details);
  const controller = createReviewNotesController({ ...options, host });
  let phonePanel: HTMLElement | null = null;
  let disposed = false;
  const move = (): void => {
    if (disposed) return;
    const target = phoneWidth && phonePanel ? phonePanel : details;
    if (host.parentElement === target) return;
    const hasOpenDialog = host.querySelector("dialog[open]") !== null;
    const active = host.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const selection = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement
      ? { element: active, start: active.selectionStart, end: active.selectionEnd } : null;
    if ((active || hasOpenDialog) && target === phonePanel && phonePanel.hidden) {
      const tabId = phonePanel.getAttribute("aria-labelledby");
      const tab = tabId ? document.getElementById(tabId) : null;
      tab?.click();
      if (phonePanel.hidden) return;
    }
    if ((active || hasOpenDialog) && target === details) details.open = true;
    if (hasOpenDialog) controller.moveTo(target);
    else target.append(host);
    if (active && !hasOpenDialog) {
      active.focus({ preventScroll: true });
      if (selection && selection.start !== null && selection.end !== null) {
        selection.element.setSelectionRange(selection.start, selection.end);
      }
    }
  };
  const resize = (): void => { phoneWidth = isPhoneWidth(); move(); };
  window.addEventListener("resize", resize);
  return {
    host,
    refresh: () => controller.refresh(),
    attachPhonePanel(parent): void { phonePanel = parent; move(); },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      window.removeEventListener("resize", resize);
      controller.dispose();
      host.remove();
      details.remove();
    },
  };
}
