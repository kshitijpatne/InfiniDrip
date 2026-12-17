// A short, optional tour over the real screen. Four shades dim everything except
// the current target, which stays clickable. It is opened only on request, reads
// no project state and changes nothing.

export interface TourStop {
  /** The first shown match is spotlighted; a stop with none is left out. */
  readonly selector: string;
  readonly title: string;
  readonly body: string;
}

export interface SpotlightTour {
  readonly element: HTMLElement;
  close(): void;
}

/** Hidden by attribute or by style anywhere above it means not on screen. */
function isShown(element: Element): boolean {
  const view = element.ownerDocument.defaultView!;
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.hasAttribute("hidden") || view.getComputedStyle(node).display === "none") return false;
  }
  return true;
}

export function openSpotlightTour(
  root: HTMLElement,
  stops: readonly TourStop[],
  returnFocus: HTMLElement,
): SpotlightTour | null {
  const doc = root.ownerDocument;
  const view = doc.defaultView!;
  const found = (stop: TourStop): HTMLElement | undefined =>
    [...root.querySelectorAll<HTMLElement>(stop.selector)].find(isShown);
  const shown = stops.filter((stop) => found(stop) !== undefined);
  if (shown.length === 0) return null;

  const layer = doc.createElement("div");
  layer.className = "spotlight-tour";
  layer.innerHTML = '<div class="spotlight-shade" data-side="top"></div><div class="spotlight-shade" data-side="right"></div>'
    + '<div class="spotlight-shade" data-side="bottom"></div><div class="spotlight-shade" data-side="left"></div>'
    + '<div class="spotlight-hole" aria-hidden="true"></div>'
    + '<div class="spotlight-card" role="dialog" aria-modal="false" aria-labelledby="spotlight-title" aria-describedby="spotlight-body">'
    + '<p class="spotlight-progress"></p><h2 id="spotlight-title" tabindex="-1"></h2><p id="spotlight-body"></p>'
    + '<div class="spotlight-actions"><button type="button" data-tour="skip">Skip tour</button>'
    + '<button type="button" data-tour="back">Back</button><button type="button" data-tour="next"></button></div></div>';
  root.append(layer);

  const part = <T extends HTMLElement>(selector: string): T => layer.querySelector<T>(selector)!;
  const card = part(".spotlight-card");
  const title = part("#spotlight-title");
  const back = part<HTMLButtonElement>('[data-tour="back"]');
  const next = part<HTMLButtonElement>('[data-tour="next"]');
  let index = 0;

  const box = (element: HTMLElement, left: number, top: number, width: number, height: number): void => {
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
    element.style.width = `${Math.max(0, width)}px`;
    element.style.height = `${Math.max(0, height)}px`;
  };
  const position = (): void => {
    const target = found(shown[index]);
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const width = view.innerWidth;
    const height = view.innerHeight;
    const left = Math.max(0, rect.left - 4);
    const top = Math.max(0, rect.top - 4);
    const right = Math.min(width, rect.right + 4);
    const bottom = Math.min(height, rect.bottom + 4);
    box(part('[data-side="top"]'), 0, 0, width, top);
    box(part('[data-side="bottom"]'), 0, bottom, width, height - bottom);
    box(part('[data-side="left"]'), 0, top, left, bottom - top);
    box(part('[data-side="right"]'), right, top, width - right, bottom - top);
    box(part(".spotlight-hole"), left, top, right - left, bottom - top);
    // Below the target when it fits, else above, else inside the window's lower edge.
    const cardHeight = card.offsetHeight;
    const cardWidth = card.offsetWidth;
    const below = bottom + 10;
    const above = top - cardHeight - 10;
    card.style.top = `${below + cardHeight <= height ? below : above >= 0 ? above : Math.max(8, height - cardHeight - 8)}px`;
    card.style.left = `${Math.max(8, Math.min(left, width - cardWidth - 8))}px`;
  };
  const show = (): void => {
    const stop = shown[index];
    part(".spotlight-progress").textContent = `${index + 1} of ${shown.length}`;
    title.textContent = stop.title;
    part("#spotlight-body").textContent = stop.body;
    back.hidden = index === 0;
    next.textContent = index === shown.length - 1 ? "Done" : "Next";
    found(stop)?.scrollIntoView?.({ block: "nearest" });
    position();
    title.focus();
  };

  const close = (): void => {
    if (!layer.parentNode) return;
    layer.remove();
    view.removeEventListener("resize", position);
    view.removeEventListener("keydown", onKey, true);
    returnFocus.focus();
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const buttons = [...card.querySelectorAll<HTMLButtonElement>("button")].filter((button) => !button.hidden);
    const at = buttons.indexOf(doc.activeElement as HTMLButtonElement);
    const to = at < 0 ? (event.shiftKey ? buttons.length - 1 : 0)
      : (at + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[to].focus();
  };
  layer.addEventListener("click", (event) => {
    const action = (event.target as Element).closest<HTMLElement>("[data-tour]")?.dataset.tour;
    event.stopPropagation();
    if (action === "skip") close();
    else if (action === "back") { index -= 1; show(); }
    else if (action === "next") {
      if (index === shown.length - 1) close();
      else { index += 1; show(); }
    }
  });
  view.addEventListener("resize", position);
  view.addEventListener("keydown", onKey, true);
  show();
  return { element: layer, close };
}
