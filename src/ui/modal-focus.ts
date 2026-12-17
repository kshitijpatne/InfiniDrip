export interface ModalFocusOptions {
  panel: HTMLElement;
  root: HTMLElement;
  initialFocus: HTMLElement;
  returnFocus: HTMLElement | null;
  onCancel: () => void;
}

const CONTROL_SELECTOR =
  "a[href], area[href], button, input:not([type=hidden]), select, textarea, iframe, summary, " +
  "[contenteditable]:not([contenteditable=false]), [tabindex]";

// Computed display already covers `[hidden]` through the user-agent stylesheet
// while still counting a hidden element that author CSS has made visible.
function isRendered(element: HTMLElement, panel: HTMLElement): boolean {
  for (let node: HTMLElement | null = element; node && node !== panel; node = node.parentElement) {
    if (getComputedStyle(node).display === "none") return false;
  }
  return true;
}

// Queried on every Tab so controls added, removed, disabled or hidden while the
// panel is open are honoured without the caller re-registering anything.
function tabbableControls(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)].filter(
    (control) => control.tabIndex >= 0 && !control.matches(":disabled") && isRendered(control, panel),
  );
}

/**
 * Contains keyboard focus in an already visible modal panel (custom element or
 * native dialog) until the returned disposer runs. Background subtrees beside
 * the panel's ancestor path inside `root` become inert; the panel and its
 * ancestors never do. The caller owns opening, closing and every data decision:
 * Escape and native close requests only call `onCancel`.
 */
export function activateModalFocus(options: ModalFocusOptions): () => void {
  const { panel, root, initialFocus, returnFocus, onCancel } = options;
  const doc = panel.ownerDocument;

  const inerted: Element[] = [];
  for (let node = panel; node !== root; node = node.parentElement!) {
    for (const sibling of node.parentElement!.children) {
      if (sibling === node || sibling.hasAttribute("inert")) continue;
      sibling.setAttribute("inert", "");
      inerted.push(sibling);
    }
  }

  // A heading or other non-control starting point needs a programmatic focus
  // target; -1 keeps it out of the Tab sequence.
  const addedTabindex = !initialFocus.hasAttribute("tabindex") && initialFocus.tabIndex < 0;
  if (addedTabindex) initialFocus.setAttribute("tabindex", "-1");

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      // Cancelling the keydown stops a native dialog from also raising its own
      // close request for the same key press.
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== "Tab") return;
    const controls = tabbableControls(panel);
    const index = controls.indexOf(doc.activeElement as HTMLElement);
    let target: HTMLElement | undefined;
    if (index < 0) target = event.shiftKey ? controls[controls.length - 1] : controls[0];
    else if (event.shiftKey && index === 0) target = controls[controls.length - 1];
    else if (!event.shiftKey && index === controls.length - 1) target = controls[0];
    else return;
    event.preventDefault();
    (target ?? initialFocus).focus();
  };
  const onFocusin = (event: FocusEvent): void => {
    if (!panel.contains(event.target as Node)) initialFocus.focus();
  };
  // Non-keyboard close requests (for example a platform back gesture) reach a
  // native dialog only as `cancel`. File inputs also fire a bubbling `cancel`.
  const onNativeCancel = (event: Event): void => {
    if (event.target !== panel) return;
    event.preventDefault();
    onCancel();
  };

  doc.addEventListener("keydown", onKeydown);
  doc.addEventListener("focusin", onFocusin);
  panel.addEventListener("cancel", onNativeCancel);
  initialFocus.focus();

  let active = true;
  return () => {
    if (!active) return;
    active = false;
    doc.removeEventListener("keydown", onKeydown);
    doc.removeEventListener("focusin", onFocusin);
    panel.removeEventListener("cancel", onNativeCancel);
    for (const element of inerted) element.removeAttribute("inert");
    if (addedTabindex) initialFocus.removeAttribute("tabindex");
    // Background must be interactive again before it can take focus back. A
    // trigger removed while the panel was open cannot take focus, so this is
    // then a no-op and focus stays where the caller left it.
    returnFocus?.focus();
  };
}
