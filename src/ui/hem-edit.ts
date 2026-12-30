// The one canvas edit this stage offers: drag or arrow-key the Tee hem. The
// handle only proposes a length inside the active Length range. The caller
// validates it with the same rules as the typed measurement and writes it through
// that same field, so this module never rounds a typed value and never holds
// design state. A gesture shows its result beside the moving edge and applies
// once, on release; nothing is drafted while the pointer moves.

const SVG_NS = "http://www.w3.org/2000/svg";

/** Pointer and arrow-key increments, in centimetres, when no length rule applies. Down lengthens, as drawn. */
export const HEM_STEP_CM = 0.5;
export const HEM_LARGE_STEP_CM = 2;
export const HEM_FINE_STEP_CM = 0.1;
/** Screen gap between the moving edge's side seam and its length label. */
const LABEL_GAP_PX = 8;
/** Near the drawing's top or bottom edge a drag scrolls it, at most this much a frame. */
const EDGE_ZONE_PX = 24;
const EDGE_STEP_PX = 12;

export interface HemFrame {
  /** Left edge, hem line height and width of the piece, in SVG centimetres. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

export interface HemHandleOptions {
  readonly pieceName: string;
  /** The committed length the drawn hem represents. */
  readonly value: number;
  /** The Length range in force: a gesture never proposes a value outside it. */
  readonly range: { readonly min: number; readonly max: number };
  /** The active template's Length rule: allowed values are `min` plus whole `step`s. */
  readonly rule?: { readonly min: number; readonly step: number };
  /** Where the live length label is placed; it must be a positioned element. */
  readonly labelHost?: HTMLElement;
  /** The scrolled area the label must stay inside; defaults to the label host. */
  readonly viewport?: HTMLElement;
  /** Screen rectangles the label must not cover, read at each frame. */
  avoid?(): readonly DOMRect[];
  /** The shared field validation; null means the length may be applied. */
  validate(next: number): string | null;
  /** Apply one accepted length. Called at most once per gesture. */
  commit(next: number): void;
  /** A refused gesture; nothing was applied. */
  refuse(message: string): void;
  /** An arrow key pressed at a limit: nothing changes and this says why. */
  limit?(message: string): void;
}

export interface HemHandle {
  readonly element: SVGGElement;
  /** True between a pointer press and its release or cancel. */
  readonly dragging: boolean;
  dispose(): void;
}

const roundTo = (value: number, step: number, origin: number): number =>
  Number((origin + Math.round((value - origin) / step) * step).toFixed(1));
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const decimal = (value: number): string => String(Number(value.toFixed(1)));

function node<K extends keyof SVGElementTagNameMap>(
  doc: Document, name: K, attributes: Readonly<Record<string, string | number>>,
): SVGElementTagNameMap[K] {
  const element = doc.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

/** Screen placement of SVG centimetres, honouring the default centred meet fit. */
/** Null when the drawing has no usable viewBox or no size on screen. */
function screenMap(svg: SVGSVGElement): { readonly scale: number; x(value: number): number; y(value: number): number } | null {
  const box = (svg.getAttribute("viewBox") ?? "").trim().split(/[ ,]+/).map(Number);
  const rect = svg.getBoundingClientRect();
  if (box.length !== 4 || !(box[2] > 0) || !(box[3] > 0)) return null;
  const scale = Math.min(rect.width / box[2], rect.height / box[3]);
  if (!(scale > 0)) return null;
  const left = (rect.left ?? 0) + (rect.width - box[2] * scale) / 2;
  const top = (rect.top ?? 0) + (rect.height - box[3] * scale) / 2;
  return { scale, x: (value) => left + (value - box[0]) * scale, y: (value) => top + (value - box[1]) * scale };
}

const overlaps = (a: { left: number; top: number; right: number; bottom: number }, b: DOMRect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

export function mountHemHandle(svg: SVGSVGElement, frame: HemFrame, options: HemHandleOptions): HemHandle {
  const doc = svg.ownerDocument;
  const view = doc.defaultView!;
  const middle = frame.x + frame.width / 2;
  const right = frame.x + frame.width;
  // A rule replaces every increment, so a gesture only proposes values it allows.
  const rule = options.rule;
  const step = rule?.step ?? HEM_STEP_CM;
  const fineStep = rule?.step ?? HEM_FINE_STEP_CM;
  const largeStep = Math.ceil(HEM_LARGE_STEP_CM / step) * step;
  const { min, max } = options.range;
  const group = node(doc, "g", {
    class: "hem-handle", role: "button", tabindex: 0, "data-hem-handle": options.pieceName,
    "aria-label": `Hem of ${options.pieceName}, length ${options.value} cm. `
      + "Drag, or press the down arrow to lengthen and the up arrow to shorten. "
      + `Steps of ${step} cm. Hold Shift for ${largeStep} cm. Escape cancels a drag.`,
  });
  const edge = node(doc, "line", {
    class: "hem-handle-edge", x1: frame.x, x2: right, y1: frame.y, y2: frame.y,
    "vector-effect": "non-scaling-stroke",
  });
  const hit = node(doc, "rect", {
    class: "hem-handle-hit", x: frame.x, y: frame.y - 2.5, width: frame.width, height: 5,
  });
  const grip = node(doc, "rect", {
    class: "hem-handle-grip", x: middle - 4, y: frame.y - 1.8, width: 8, height: 3.6, rx: 1.8,
    "vector-effect": "non-scaling-stroke",
  });
  const arrows = node(doc, "path", {
    class: "hem-handle-arrows", "vector-effect": "non-scaling-stroke",
    d: `M ${middle - 1.1} ${frame.y - 0.35} l 1.1 -0.9 l 1.1 0.9 M ${middle - 1.1} ${frame.y + 0.35} l 1.1 0.9 l 1.1 -0.9`,
  });
  // The preview is an outline only: the moved hem and both side lines carried to it.
  const ghost = node(doc, "g", { class: "hem-handle-ghost-set", visibility: "hidden" });
  const ghostHem = node(doc, "line", {
    class: "hem-handle-ghost", x1: frame.x, x2: right, y1: frame.y, y2: frame.y, "vector-effect": "non-scaling-stroke",
  });
  const ghostSides = [frame.x, right].map((x) => node(doc, "line", {
    class: "hem-handle-ghost-side", x1: x, x2: x, y1: frame.y, y2: frame.y, "vector-effect": "non-scaling-stroke",
  }));
  const caps = [frame.x, right].map((x) => node(doc, "line", {
    class: "hem-handle-ghost-cap", x1: x, x2: x, y1: frame.y - 1.2, y2: frame.y + 1.2, "vector-effect": "non-scaling-stroke",
  }));
  ghost.append(...ghostSides, ghostHem, ...caps);
  group.append(ghost, edge, hit, grip, arrows);
  svg.append(group);
  // The drawing carries no standing text; a length appears beside the edge only mid-drag.
  const label = doc.createElement("div");
  label.className = "hem-drag-label";
  label.setAttribute("aria-hidden", "true");

  /** One gesture, one outcome: refused lengths are reported, never adjusted. */
  const propose = (next: number): void => {
    if (next === options.value) return;
    const error = options.validate(next);
    if (error) options.refuse(error);
    else options.commit(next);
  };

  const onKey = (event: KeyboardEvent): void => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    // The handle owns these keys: the drawing never scrolls under them.
    event.preventDefault();
    event.stopPropagation();
    if (endDrag) return;
    const down = event.key === "ArrowDown";
    const atLimit = down ? options.value >= max : options.value <= min;
    if (atLimit) {
      options.limit?.(down ? `${max} cm is the longest length.` : `${min} cm is the shortest length.`);
      return;
    }
    const change = event.shiftKey ? largeStep : step;
    propose(clamp(Number((options.value + (down ? change : -change)).toFixed(1)), min, max));
  };

  let endDrag: ((commit: boolean) => void) | null = null;
  const onPointerDown = (event: Event): void => {
    const start = event as PointerEvent;
    if (start.button > 0 || endDrag) return;
    const map = screenMap(svg);
    if (!map) return;
    start.preventDefault();
    start.stopPropagation();
    group.focus({ preventScroll: true });
    try {
      if (start.pointerId !== undefined) group.setPointerCapture?.(start.pointerId);
    } catch {
      // A pointer that is already gone ends the gesture through its own events.
    }
    const host = options.labelHost ?? svg.parentElement;
    host?.append(label);
    let candidate = options.value;
    let latest = { clientY: start.clientY, shiftKey: start.shiftKey };
    let frameRequest = 0;
    // The edit is tied to the drawn edge, not to the screen: when the drawing scrolls under
    // a held pointer, the pointer's offset from the hem is what sets the length.
    const grab = start.clientY - map.y(frame.y);
    const viewport = options.viewport;
    const startScroll = viewport ? { top: viewport.scrollTop, left: viewport.scrollLeft } : null;
    // Room in the drawing itself, down to the longest length, for this drag only: the viewBox
    // and the height grow by the same amount, so the scale and the piece stay where they are
    // and the preview is painted wherever the drawing can scroll.
    const viewBoxBefore = svg.getAttribute("viewBox");
    const heightBefore = svg.style.height;
    if (viewport && viewBoxBefore) {
      const box = viewBoxBefore.trim().split(/[ ,]+/).map(Number);
      const room = (max - options.value) * map.scale + 32;
      svg.setAttribute("viewBox", `${box[0]} ${box[1]} ${box[2]} ${box[3]! + room / map.scale}`);
      svg.style.height = `${svg.getBoundingClientRect().height + room}px`;
    }
    const restoreDrawing = (): void => {
      if (viewBoxBefore === null) return;
      svg.setAttribute("viewBox", viewBoxBefore);
      svg.style.height = heightBefore;
    };
    let panned = false;
    /** The pointer is past the clamped end of the range, in the direction it is held. */
    let beyond: "min" | "max" | null = null;
    const valueAt = (clientY: number, shiftKey: boolean): number => {
      beyond = null;
      if (clientY === start.clientY && !panned) return options.value;
      const now = screenMap(svg);
      // A drawing that stops being measurable mid-drag leaves the length where it was.
      if (!now) return candidate;
      const raw = options.value + (clientY - now.y(frame.y) - grab) / now.scale;
      const snapped = roundTo(raw, shiftKey ? fineStep : step, rule?.min ?? 0);
      if (snapped > max) beyond = "max";
      else if (snapped < min) beyond = "min";
      return clamp(snapped, min, max);
    };
    /** Scroll the drawing while the pointer is held near its top or bottom edge. Once the
     * length is held at its limit, scrolling goes on only until the limit line as drawn, and
     * its label, stand clear of that edge (by the edge zone), so the clamped preview is
     * always seen; then it stops. */
    const edgePan = (now: number): boolean => {
      if (!viewport) return false;
      const box = viewport.getBoundingClientRect();
      const top = box.top + viewport.clientTop;
      const bottom = top + viewport.clientHeight;
      const y = latest.clientY;
      const push = y > bottom - EDGE_ZONE_PX ? Math.min(EDGE_STEP_PX, Math.ceil((y - (bottom - EDGE_ZONE_PX)) / 2))
        : y < top + EDGE_ZONE_PX ? -Math.min(EDGE_STEP_PX, Math.ceil((top + EDGE_ZONE_PX - y) / 2)) : 0;
      if (push === 0) return false;
      const atLimit = push > 0 ? now >= max : now <= min;
      if (atLimit) {
        const limitMap = screenMap(svg);
        if (!limitMap) return false;
        const limitY = limitMap.y(frame.y + ((push > 0 ? max : min) - options.value));
        const halfLabel = (label.offsetHeight || 0) / 2;
        const clear = push > 0 ? limitY + halfLabel <= bottom - EDGE_ZONE_PX : limitY - halfLabel >= top + EDGE_ZONE_PX;
        if (clear) return false;
      }
      const before = viewport.scrollTop;
      viewport.scrollTop = before + push;
      if (viewport.scrollTop === before) return false;
      panned = true;
      return true;
    };
    const placeLabel = (): void => {
      if (!host) return;
      const map = screenMap(svg);
      if (!map) return;
      const ghostY = map.y(frame.y + (candidate - options.value));
      const hostRect = host.getBoundingClientRect();
      const bounds = (options.viewport ?? host).getBoundingClientRect();
      const width = label.offsetWidth;
      const height = label.offsetHeight;
      let left = map.x(right) + LABEL_GAP_PX;
      if (left + width > bounds.right - LABEL_GAP_PX) left = map.x(frame.x) - LABEL_GAP_PX - width;
      let top = clamp(ghostY - height / 2, bounds.top + LABEL_GAP_PX,
        Math.max(bounds.top + LABEL_GAP_PX, bounds.bottom - LABEL_GAP_PX - height));
      const gripRect = grip.getBoundingClientRect();
      const box = () => ({ left, top, right: left + width, bottom: top + height });
      if (overlaps(box(), gripRect)) top = gripRect.bottom + 4;
      for (const rect of options.avoid?.() ?? []) {
        if (overlaps(box(), rect)) top = rect.top - height - 4;
      }
      label.style.left = `${left - hostRect.left + host.scrollLeft}px`;
      label.style.top = `${top - hostRect.top + host.scrollTop}px`;
    };
    const paint = (): void => {
      frameRequest = 0;
      const moving = edgePan(valueAt(latest.clientY, latest.shiftKey));
      candidate = valueAt(latest.clientY, latest.shiftKey);
      const y = frame.y + (candidate - options.value);
      ghostHem.setAttribute("y1", String(y));
      ghostHem.setAttribute("y2", String(y));
      for (const side of ghostSides) side.setAttribute("y2", String(y));
      for (const cap of caps) {
        cap.setAttribute("y1", String(y - 1.2));
        cap.setAttribute("y2", String(y + 1.2));
      }
      ghost.setAttribute("visibility", "visible");
      const limit = candidate <= min ? "min" : candidate >= max ? "max" : "";
      if (limit) group.setAttribute("data-hem-limit", limit);
      else group.removeAttribute("data-hem-limit");
      const change = candidate - options.value;
      label.textContent = limit === "min" ? `${min} cm · shortest`
        : limit === "max" ? `${max} cm · longest`
          : change === 0 ? `${candidate} cm`
            : `${candidate} cm (${change > 0 ? "+" : "−"}${decimal(Math.abs(change))})`;
      label.hidden = false;
      placeLabel();
      // A held pointer in the edge zone keeps the drawing moving, one step a frame.
      if (moving) frameRequest = view.requestAnimationFrame(paint);
    };
    const onMove = (move: Event): void => {
      const pointer = move as PointerEvent;
      latest = { clientY: pointer.clientY, shiftKey: pointer.shiftKey };
      if (frameRequest === 0) frameRequest = view.requestAnimationFrame(paint);
    };
    const finish = (commit: boolean): void => {
      if (frameRequest !== 0) view.cancelAnimationFrame(frameRequest);
      frameRequest = 0;
      view.removeEventListener("pointermove", onMove);
      view.removeEventListener("pointerup", onUp);
      view.removeEventListener("pointercancel", onCancel);
      view.removeEventListener("keydown", onEscape, true);
      view.removeEventListener("blur", onCancel);
      view.removeEventListener("wheel", swallowWheel, { capture: true });
      group.removeEventListener("lostpointercapture", onCancel);
      endDrag = null;
      try {
        if (start.pointerId !== undefined && group.hasPointerCapture?.(start.pointerId)) {
          group.releasePointerCapture(start.pointerId);
        }
      } catch {
        // Capture already ended with the pointer.
      }
      ghost.setAttribute("visibility", "hidden");
      group.removeAttribute("data-hem-limit");
      label.remove();
      label.textContent = "";
      if (!commit) {
        // A cancelled drag leaves the drawing as it found it, scroll included.
        restoreDrawing();
        if (viewport && startScroll) {
          viewport.scrollTop = startScroll.top;
          viewport.scrollLeft = startScroll.left;
        }
        return;
      }
      // The scroll is kept through the commit's redraw; the drag's extra room goes with it.
      const held = beyond;
      propose(candidate);
      if (svg.isConnected) restoreDrawing();
      // Let go past the end of the range: the limit was applied, and that is said.
      if (held === "max") options.limit?.(`${max} cm is the longest length.`);
      else if (held === "min") options.limit?.(`${min} cm is the shortest length.`);
    };
    // The value comes from where the pointer was let go, never from a queued frame.
    const onUp = (up: Event): void => {
      candidate = valueAt((up as PointerEvent).clientY, (up as PointerEvent).shiftKey);
      finish(true);
    };
    const onCancel = (): void => { finish(false); };
    const onEscape = (key: KeyboardEvent): void => {
      if (key.key !== "Escape") return;
      key.preventDefault();
      key.stopPropagation();
      finish(false);
      group.focus({ preventScroll: true });
    };
    view.addEventListener("pointermove", onMove);
    view.addEventListener("pointerup", onUp);
    view.addEventListener("pointercancel", onCancel);
    view.addEventListener("keydown", onEscape, true);
    view.addEventListener("blur", onCancel);
    view.addEventListener("wheel", swallowWheel, { capture: true, passive: false });
    group.addEventListener("lostpointercapture", onCancel);
    endDrag = finish;
  };
  // The camera holds still while the edge is held.
  const swallowWheel = (event: Event): void => { event.preventDefault(); event.stopPropagation(); };
  // The canvas treats clicks as piece selection; a hem gesture is not one.
  const swallow = (event: Event): void => { event.preventDefault(); event.stopPropagation(); };
  group.addEventListener("keydown", onKey);
  group.addEventListener("pointerdown", onPointerDown);
  group.addEventListener("click", swallow);

  return {
    element: group,
    get dragging() { return endDrag !== null; },
    dispose: () => {
      endDrag?.(false);
      group.removeEventListener("keydown", onKey);
      group.removeEventListener("pointerdown", onPointerDown);
      group.removeEventListener("click", swallow);
      group.remove();
    },
  };
}
