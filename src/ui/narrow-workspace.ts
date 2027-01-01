/**
 * Selected-pane switching for the Design area at 761–1199px.
 *
 * Narrow-workspace.css shows the pattern pane full size, or the design controls
 * as a drawer under a shortened drawing, instead of squeezing both side by side. This module only adds the toggle button
 * and records the transient pane choice on the root dataset; it reads no
 * project, renderer or store state and stores nothing.
 */
export type NarrowPane = "pattern" | "controls";

export interface NarrowWorkspaceOptions {
  /** Called after the selected pane changes, e.g. so the parent can remeasure the canvas. */
  onChange?(pane: NarrowPane): void;
  /** A name for the toggle while the pane holds something more specific. */
  label?(pane: NarrowPane): string | undefined;
}

export interface NarrowWorkspaceController {
  showControls(): void;
  showPattern(): void;
  /** Re-read the toggle's name. */
  refresh(): void;
  dispose(): void;
}

const TOGGLE_ID = "narrow-workspace-toggle";
const LABELS: Record<NarrowPane, string> = { pattern: "Show design controls", controls: "Return to pattern" };

/** Call after the shell HTML is mounted; dispose() restores the unmanaged shell. */
export function mountNarrowWorkspace(root: HTMLElement, options: NarrowWorkspaceOptions = {}): NarrowWorkspaceController {
  const body = root.querySelector<HTMLElement>("#studio-body");
  const inspector = root.querySelector<HTMLElement>("#studio-inspector");
  const workspace = root.querySelector<HTMLElement>("#infini-workspace");
  if (!body || !inspector || !workspace) {
    return { showControls: () => undefined, showPattern: () => undefined, refresh: () => undefined, dispose: () => undefined };
  }

  // A remount without dispose() must not leave two toggles in the body.
  root.querySelector(`#${TOGGLE_ID}`)?.remove();
  const button = document.createElement("button");
  button.type = "button";
  button.id = TOGGLE_ID;
  button.className = "narrow-workspace-toggle";
  button.setAttribute("aria-controls", inspector.id);
  body.prepend(button);

  let pane: NarrowPane = "pattern";
  // A controller whose toggle was replaced by a remount (or disposed) is inert.
  const mounted = (): boolean => button.parentNode !== null;
  const render = (): void => {
    root.dataset.narrowPane = pane;
    const label = options.label?.(pane) ?? LABELS[pane];
    if (button.textContent !== label) button.textContent = label;
    button.setAttribute("aria-expanded", String(pane === "controls"));
  };
  const select = (next: NarrowPane): void => {
    if (!mounted() || next === pane) return;
    pane = next;
    render();
    options.onChange?.(pane);
  };
  const onClick = (): void => select(pane === "pattern" ? "controls" : "pattern");

  button.addEventListener("click", onClick);
  render();

  return {
    showControls: () => select("controls"),
    showPattern: () => select("pattern"),
    refresh: () => { if (mounted()) render(); },
    dispose: () => {
      button.removeEventListener("click", onClick);
      if (!mounted()) return;
      button.remove();
      delete root.dataset.narrowPane;
    },
  };
}
