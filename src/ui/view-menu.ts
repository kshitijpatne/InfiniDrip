/** Keep the existing view chooser inside the current window when it opens. */
export function mountViewMenu(root: HTMLElement): { dispose(): void } {
  const details = root.querySelector<HTMLDetailsElement>("#advanced-views");
  const trigger = root.querySelector<HTMLElement>("#advanced-view-label");
  const panel = root.querySelector<HTMLElement>(".advanced-view-menu");
  if (!details || !trigger || !panel) return { dispose: () => undefined };
  const position = (): void => {
    if (!details.open) return;
    const bounds = trigger.getBoundingClientRect();
    const below = Math.max(0, window.innerHeight - bounds.bottom - 8);
    const above = Math.max(0, bounds.top - 8);
    const openAbove = below < panel.scrollHeight && above > below;
    panel.style.maxHeight = `${Math.floor(openAbove ? above : below)}px`;
    panel.style.top = openAbove ? "auto" : "calc(100% + 6px)";
    panel.style.bottom = openAbove ? "calc(100% + 6px)" : "auto";
  };
  details.addEventListener("toggle", position);
  window.addEventListener("resize", position);
  return { dispose: () => {
    details.removeEventListener("toggle", position);
    window.removeEventListener("resize", position);
  } };
}
