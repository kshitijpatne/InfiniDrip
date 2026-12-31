// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountHemHandle, type HemHandle, type HemHandleOptions } from "./hem-edit";

const SVG_NS = "http://www.w3.org/2000/svg";
const handles: HemHandle[] = [];
/** Animation frames wait here until a test lets them run, as a browser would between moves. */
let frames: FrameRequestCallback[] = [];
const flush = (): void => { const due = frames; frames = []; due.forEach((callback) => callback(0)); };

/** A 100×100 cm drawing shown at 5 px per cm. */
function drawing(viewBox = "0 0 100 100", pixels = 500): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  if (viewBox) svg.setAttribute("viewBox", viewBox);
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: pixels, height: pixels }) as DOMRect;
  document.body.append(svg);
  return svg;
}

function handle(svg = drawing(), value = 70) {
  const options = {
    pieceName: "front", value, range: { min: 40, max: 100 },
    validate: vi.fn((next: number) => next < 40 || next > 100 ? "Length: enter 40–100." : null),
    commit: vi.fn(), refuse: vi.fn(), limit: vi.fn(),
  } satisfies HemHandleOptions;
  const mounted = mountHemHandle(svg, { x: 5, y: 80, width: 27 }, options);
  handles.push(mounted);
  return { ...mounted, options, svg };
}

const pointer = (target: EventTarget, type: string, clientY: number, init: MouseEventInit = {}): void => {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientY, ...init }));
};
/** A move the screen has painted. */
const move = (clientY: number, init: MouseEventInit = {}): void => { pointer(window, "pointermove", clientY, init); flush(); };
const key = (target: EventTarget, name: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
};
const label = (): HTMLElement | null => document.querySelector<HTMLElement>(".hem-drag-label");
const ghostY = (element: SVGGElement): number => Number(element.querySelector(".hem-handle-ghost")!.getAttribute("y1"));

beforeEach(() => {
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { frames.push(callback); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
});
afterEach(() => {
  handles.splice(0).forEach((item) => item.dispose());
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("Tee hem handle", () => {
  it("is a named, focusable button on the hem edge", () => {
    const { element } = handle();
    expect(element.getAttribute("role")).toBe("button");
    expect(element.getAttribute("tabindex")).toBe("0");
    expect(element.getAttribute("aria-label")).toContain("Hem of front, length 70 cm");
    expect(element.querySelector(".hem-handle-edge")!.getAttribute("y1")).toBe("80");
  });

  it("lengthens with down, shortens with up and uses 2 cm with Shift, without scrolling the page", () => {
    const { element, options } = handle();
    const scrolled = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
    element.dispatchEvent(scrolled);
    expect(scrolled.defaultPrevented).toBe(true);
    key(element, "ArrowUp");
    key(element, "ArrowDown", { shiftKey: true });
    key(element, "ArrowUp", { shiftKey: true });
    key(element, "Enter");
    expect(options.commit.mock.calls).toEqual([[70.5], [69.5], [72], [68]]);
  });

  it("stops a key step at the limit and says so as a tip, without a refusal", () => {
    const top = handle(drawing(), 100);
    key(top.element, "ArrowDown");
    expect(top.options.commit).not.toHaveBeenCalled();
    expect(top.options.refuse).not.toHaveBeenCalled();
    expect(top.options.limit).toHaveBeenCalledWith("100 cm is the longest length.");
    const bottom = handle(drawing(), 40);
    key(bottom.element, "ArrowUp");
    expect(bottom.options.limit).toHaveBeenCalledWith("40 cm is the shortest length.");
    // One step short of a limit, a large step lands on the limit itself.
    const near = handle(drawing(), 99.5);
    key(near.element, "ArrowDown", { shiftKey: true });
    expect(near.options.commit).toHaveBeenCalledWith(100);
  });

  it("moves the hem ghost and both side lines with the pointer and commits once on release", () => {
    const { element, options } = handle();
    pointer(element, "pointerdown", 400);
    move(410);
    move(420);
    // 20 px at 5 px/cm is 4 cm: the ghost sits where the hem will be.
    expect(ghostY(element)).toBe(84);
    for (const side of element.querySelectorAll(".hem-handle-ghost-side")) {
      expect(side.getAttribute("y1")).toBe("80");
      expect(side.getAttribute("y2")).toBe("84");
    }
    expect(label()!.textContent).toBe("74 cm (+4)");
    expect(options.commit).not.toHaveBeenCalled();
    pointer(window, "pointerup", 420);
    pointer(window, "pointerup", 420);
    expect(options.commit.mock.calls).toEqual([[74]]);
    expect(label()).toBeNull();
  });

  it("draws once per frame, from the latest pointer position only", () => {
    const { element, options } = handle();
    pointer(element, "pointerdown", 400);
    pointer(window, "pointermove", 1000);
    pointer(window, "pointermove", 380);
    expect(frames).toHaveLength(1);
    flush();
    expect(label()!.textContent).toBe("66 cm (−4)");
    // A fast reverse is released where the pointer is, not where a queued frame was.
    pointer(window, "pointermove", 1000);
    pointer(window, "pointerup", 360);
    expect(options.commit.mock.calls).toEqual([[62]]);
  });

  it("drags in 0.1 cm steps with Shift", () => {
    const { element, options } = handle();
    pointer(element, "pointerdown", 400);
    move(407, { shiftKey: true });
    pointer(window, "pointerup", 407, { shiftKey: true });
    expect(options.commit).toHaveBeenCalledWith(71.4);
  });

  it("keeps keys and drag, with or without Shift, on a length rule's grid", () => {
    const options = {
      pieceName: "front", value: 70, range: { min: 59, max: 74 }, rule: { min: 59, step: 1 },
      validate: () => null, commit: vi.fn(), refuse: vi.fn(),
    } satisfies HemHandleOptions;
    const mounted = mountHemHandle(drawing(), { x: 5, y: 80, width: 27 }, options);
    handles.push(mounted);
    const { element } = mounted;
    expect(element.getAttribute("aria-label")).toContain("Steps of 1 cm. Hold Shift for 2 cm.");
    key(element, "ArrowDown");
    key(element, "ArrowUp", { shiftKey: true });
    for (const shiftKey of [false, true]) {
      pointer(element, "pointerdown", 400);
      move(408, { shiftKey });
      pointer(window, "pointerup", 408, { shiftKey });
    }
    expect(options.commit.mock.calls).toEqual([[71], [68], [72], [72]]);
  });

  it("holds a drag past either limit at the limit, labels it and commits exactly the limit", () => {
    const { element, options } = handle();
    pointer(element, "pointerdown", 400);
    move(400 - 600);
    expect(element.getAttribute("data-hem-limit")).toBe("min");
    expect(label()!.textContent).toBe("40 cm · shortest");
    expect(ghostY(element)).toBe(50);
    pointer(window, "pointerup", 400 - 600);
    expect(options.commit.mock.calls).toEqual([[40]]);
    expect(options.refuse).not.toHaveBeenCalled();
    // Let go past the end: the limit is applied and said.
    expect(options.limit).toHaveBeenCalledWith("40 cm is the shortest length.");
    pointer(element, "pointerdown", 400);
    move(400 + 600);
    expect(label()!.textContent).toBe("100 cm · longest");
    pointer(window, "pointerup", 400 + 600);
    expect(options.commit.mock.calls).toEqual([[40], [100]]);
    expect(element.hasAttribute("data-hem-limit")).toBe(false);
  });

  it("cancels on Escape, pointer cancel, a lost capture or a window blur, and ignores a click without movement", () => {
    const { element, options } = handle();
    const focus = vi.spyOn(element, "focus");
    pointer(element, "pointerdown", 400);
    move(420);
    key(window, "a");
    key(window, "Escape");
    expect(label()).toBeNull();
    expect(element.querySelector(".hem-handle-ghost-set")!.getAttribute("visibility")).toBe("hidden");
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    // After Escape the next move previews nothing and the release applies nothing.
    move(440);
    expect(label()).toBeNull();
    pointer(window, "pointerup", 440);
    for (const end of [
      () => pointer(window, "pointercancel", 420),
      () => element.dispatchEvent(new Event("lostpointercapture")),
      () => window.dispatchEvent(new Event("blur")),
    ]) {
      pointer(element, "pointerdown", 400);
      move(420);
      end();
      pointer(window, "pointerup", 420);
    }
    pointer(element, "pointerdown", 400);
    move(400);
    pointer(window, "pointerup", 400);
    expect(options.commit).not.toHaveBeenCalled();
    expect(options.refuse).not.toHaveBeenCalled();
  });

  it("captures the pointer, holds the wheel still during a drag and releases both after", () => {
    const { element } = handle();
    const capture = vi.fn();
    const release = vi.fn();
    Object.assign(element, { setPointerCapture: capture, hasPointerCapture: () => true, releasePointerCapture: release });
    const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientY: 400 });
    Object.defineProperty(down, "pointerId", { value: 7 });
    element.dispatchEvent(down);
    expect(capture).toHaveBeenCalledWith(7);
    const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 100 });
    document.body.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    pointer(window, "pointerup", 420);
    expect(release).toHaveBeenCalledWith(7);
    const after = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 100 });
    document.body.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it("keeps a hem drag usable when the browser loses pointer capture", () => {
    const { element, options } = handle();
    const capture = vi.fn(() => { throw new DOMException("No active pointer", "NotFoundError"); });
    const release = vi.fn(() => { throw new DOMException("Pointer already ended", "NotFoundError"); });
    Object.assign(element, { setPointerCapture: capture, hasPointerCapture: () => true, releasePointerCapture: release });

    const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientY: 400 });
    Object.defineProperty(down, "pointerId", { value: 7 });
    element.dispatchEvent(down);
    move(420);
    pointer(window, "pointerup", 420);

    expect(capture).toHaveBeenCalledWith(7);
    expect(release).toHaveBeenCalledWith(7);
    expect(options.commit.mock.calls).toEqual([[74]]);
    expect(label()).toBeNull();
  });

  it("keeps the live length clear of nearby controls", () => {
    const host = document.createElement("div");
    host.getBoundingClientRect = () => ({ left: 0, top: 0, right: 500, bottom: 500, width: 500, height: 500 }) as DOMRect;
    const avoid = [{ left: 0, right: 200, top: 405, bottom: 450 },
      { left: 160, right: 260, top: 405, bottom: 450 }] as DOMRect[];
    document.body.append(host);
    const svg = drawing();
    const mounted = mountHemHandle(svg, { x: 5, y: 80, width: 27 }, {
      pieceName: "front", value: 70, range: { min: 40, max: 100 }, labelHost: host, avoid: () => avoid,
      validate: () => null, commit: vi.fn(), refuse: vi.fn(),
    });
    handles.push(mounted);

    pointer(mounted.element, "pointerdown", 400);
    const live = label()!;
    Object.defineProperties(live, { offsetWidth: { value: 80 }, offsetHeight: { value: 20 } });
    move(420);

    expect(live.style.left).toBe("168px");
    expect(live.style.top).toBe("381px");
    pointer(window, "pointerup", 420);
    expect(label()).toBeNull();
  });
  it("places the live length beside the side seam, and left of the piece when the right edge is near", () => {
    const host = document.createElement("div");
    host.getBoundingClientRect = () => ({ left: 0, top: 0, right: 500, bottom: 500, width: 500, height: 500 }) as DOMRect;
    document.body.append(host);
    const svg = drawing();
    const options = {
      pieceName: "front", value: 70, range: { min: 40, max: 100 }, labelHost: host,
      validate: () => null, commit: vi.fn(), refuse: vi.fn(),
    } satisfies HemHandleOptions;
    const near = mountHemHandle(svg, { x: 5, y: 80, width: 27 }, options);
    handles.push(near);
    const widthBefore = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    const heightBefore = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 80 });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 20 });
    try {
      pointer(near.element, "pointerdown", 400);
      move(420);
      // Side seam at (5 + 27) cm × 5 px = 160 px; 8 px beyond it. Ghost at 84 cm → 420 px.
      expect(label()!.parentElement).toBe(host);
      expect(label()!.style.left).toBe("168px");
      expect(label()!.style.top).toBe("410px");
      pointer(window, "pointerup", 420);
      const wide = mountHemHandle(svg, { x: 70, y: 80, width: 25 }, options);
      handles.push(wide);
      pointer(wide.element, "pointerdown", 400);
      move(420);
      // The right edge would be crossed, so the label sits 8 px left of the piece (350 − 8 − 80).
      expect(label()!.style.left).toBe("262px");
      pointer(window, "pointerup", 420);
    } finally {
      // Put jsdom's own layout getters back, so later tests read them as before.
      if (widthBefore) Object.defineProperty(HTMLElement.prototype, "offsetWidth", widthBefore);
      if (heightBefore) Object.defineProperty(HTMLElement.prototype, "offsetHeight", heightBefore);
    }
  });

  it("scrolls the drawing near its bottom edge, at most 12 px a frame, keeping the length tied to the edge", () => {
    // A 400 px tall viewport over a drawing that scrolls with it.
    const viewport = document.createElement("div");
    let scroll = 0;
    Object.defineProperty(viewport, "scrollTop", { get: () => scroll, set: (value: number) => { scroll = Math.max(0, Math.min(1000, value)); } });
    Object.defineProperty(viewport, "clientHeight", { value: 400 });
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 500, bottom: 400, width: 500, height: 400 }) as DOMRect;
    document.body.append(viewport);
    const svg = drawing();
    // The drawing's box follows its own height, as a browser lays it out.
    svg.getBoundingClientRect = () => ({ left: 0, top: -scroll, width: 500,
      height: Number.parseFloat(svg.style.height) || 500 }) as DOMRect;
    const options = {
      pieceName: "front", value: 70, range: { min: 40, max: 100 }, viewport,
      validate: () => null, commit: vi.fn(), refuse: vi.fn(),
    } satisfies HemHandleOptions;
    const mounted = mountHemHandle(svg, { x: 5, y: 76, width: 27 }, options);
    handles.push(mounted);
    // The hem is drawn at 380 px; grab it there and hold the pointer 4 px from the bottom.
    pointer(mounted.element, "pointerdown", 380);
    // The drawing itself grows down to the longest length, at the same scale, so the
    // preview is painted wherever it can scroll.
    expect(svg.getAttribute("viewBox")).toBe(`0 0 100 ${100 + (30 * 5 + 32) / 5}`);
    expect(svg.style.height).toBe(`${500 + 30 * 5 + 32}px`);
    pointer(window, "pointermove", 396);
    flush();
    expect(scroll).toBe(10);
    flush();
    flush();
    expect(scroll).toBe(30);
    // 16 px of pointer travel plus 30 px of scrolled drawing: 46 px at 5 px/cm is 9.2 cm → 79 on the 0.5 grid.
    expect(label()!.textContent).toBe("79 cm (+9)");
    pointer(window, "pointerup", 396);
    expect(options.commit).toHaveBeenCalledWith(79);
    expect(scroll).toBe(30);
  });

  /** A 400 px viewport over a drawing laid out at 5 px/cm that scrolls with it. */
  function scrolled(value: number, startScroll = 0, hemY = 76) {
    const viewport = document.createElement("div");
    let scroll = startScroll;
    Object.defineProperty(viewport, "scrollTop", { get: () => scroll, set: (next: number) => { scroll = Math.max(0, Math.min(1000, next)); } });
    Object.defineProperty(viewport, "clientHeight", { value: 400 });
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 500, bottom: 400, width: 500, height: 400 }) as DOMRect;
    const svg = drawing();
    svg.getBoundingClientRect = () => ({ left: 0, top: -scroll, width: 500,
      height: Number.parseFloat(svg.style.height) || 500 }) as DOMRect;
    const options = {
      pieceName: "front", value, range: { min: 40, max: 100 }, viewport,
      validate: () => null, commit: vi.fn(), refuse: vi.fn(), limit: vi.fn(),
    } satisfies HemHandleOptions;
    const mounted = mountHemHandle(svg, { x: 5, y: hemY, width: 27 }, options);
    handles.push(mounted);
    return { mounted, options, scroll: () => scroll, svg };
  }

  it("at the limit, scrolls only until the limit line is drawn clear of the edge, then stops", () => {
    // Hem at 380 px; 100 cm is drawn 10 px lower, at 390, inside the 24 px edge zone.
    const { mounted, options, scroll } = scrolled(98);
    pointer(mounted.element, "pointerdown", 380);
    pointer(window, "pointermove", 396);
    for (let frame = 0; frame < 10; frame += 1) flush();
    expect(label()!.textContent).toBe("100 cm · longest");
    // 10 px a frame until the 100 cm line (390 − scroll) is at or above 400 − 24 = 376.
    expect(scroll()).toBe(20);
    pointer(window, "pointerup", 396);
    expect(options.commit).toHaveBeenCalledWith(100);
    expect(options.limit).toHaveBeenCalledWith("100 cm is the longest length.");
  });

  it.each([6, 20, 40])("reveals the longest line when the pointer goes straight to %i px below the view", (below) => {
    const { mounted, scroll } = scrolled(70);
    pointer(mounted.element, "pointerdown", 380);
    pointer(window, "pointermove", 400 + below);
    for (let frame = 0; frame < 80; frame += 1) flush();
    expect(label()!.textContent).toBe("100 cm · longest");
    // The 100 cm line is drawn at 380 + 30 × 5 − scroll; panning stops once it is ≤ 376.
    const drawn = 380 + 150 - scroll();
    expect(drawn).toBeLessThanOrEqual(376);
    expect(drawn).toBeGreaterThan(376 - 12);
    pointer(window, "pointerup", 400 + below);
  });

  it.each([6, 20, 40])("reveals the shortest line when the pointer goes straight to %i px above the view", (above) => {
    // Scrolled 300 px down, the hem (80 cm into the drawing) is drawn at 100; 40 cm lies
    // 150 px higher, at −50, above the view.
    const { mounted, scroll } = scrolled(70, 300, 80);
    pointer(mounted.element, "pointerdown", 100);
    pointer(window, "pointermove", -above);
    for (let frame = 0; frame < 80; frame += 1) flush();
    expect(label()!.textContent).toBe("40 cm · shortest");
    const drawn = 100 - 150 + (300 - scroll());
    expect(drawn).toBeGreaterThanOrEqual(24);
    expect(drawn).toBeLessThan(24 + 12);
    pointer(window, "pointerup", -above);
  });

  it("puts the scroll and the drawing's room back when a drag is cancelled", () => {
    const viewport = document.createElement("div");
    let scroll = 5;
    Object.defineProperty(viewport, "scrollTop", { get: () => scroll, set: (value: number) => { scroll = value; } });
    Object.defineProperty(viewport, "clientHeight", { value: 400 });
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 500, bottom: 400, width: 500, height: 400 }) as DOMRect;
    const svg = drawing();
    svg.getBoundingClientRect = () => ({ left: 0, top: -scroll, width: 500,
      height: Number.parseFloat(svg.style.height) || 500 }) as DOMRect;
    const options = {
      pieceName: "front", value: 70, range: { min: 40, max: 100 }, viewport,
      validate: () => null, commit: vi.fn(), refuse: vi.fn(),
    } satisfies HemHandleOptions;
    const mounted = mountHemHandle(svg, { x: 5, y: 76, width: 27 }, options);
    handles.push(mounted);
    pointer(mounted.element, "pointerdown", 380);
    pointer(window, "pointermove", 398);
    flush();
    expect(scroll).toBeGreaterThan(5);
    key(window, "Escape");
    expect(scroll).toBe(5);
    expect(svg.getAttribute("viewBox")).toBe("0 0 100 100");
    expect(svg.style.height).toBe("");
    expect(options.commit).not.toHaveBeenCalled();
  });

  it("reports a refused gesture from the shared validation without adjusting it", () => {
    const options = {
      pieceName: "front", value: 70, range: { min: 40, max: 100 },
      validate: () => "Length: the template allows 59 to 74.", commit: vi.fn(), refuse: vi.fn(),
    } satisfies HemHandleOptions;
    const mounted = mountHemHandle(drawing(), { x: 5, y: 80, width: 27 }, options);
    handles.push(mounted);
    key(mounted.element, "ArrowDown");
    expect(options.refuse).toHaveBeenCalledWith("Length: the template allows 59 to 74.");
    expect(options.commit).not.toHaveBeenCalled();
  });

  it("still changes the length from the keyboard when the drawing cannot be measured for the pointer", () => {
    for (const svg of [drawing("", 500), drawing("0 0 0 100", 500), drawing("0 0 100 100", 0)]) {
      const { element, options } = handle(svg);
      key(element, "ArrowDown");
      expect(options.commit.mock.calls).toEqual([[70.5]]);
      expect(options.refuse).not.toHaveBeenCalled();
      expect(label()).toBeNull();
    }
  });

  it("keeps the last length when the drawing stops being measurable during a drag", () => {
    const { element, options, svg } = handle();
    pointer(element, "pointerdown", 400);
    move(420);
    expect(label()!.textContent).toBe("74 cm (+4)");
    svg.removeAttribute("viewBox");
    move(900);
    expect(label()!.textContent).toBe("74 cm (+4)");
    pointer(window, "pointerup", 900);
    expect(options.commit.mock.calls).toEqual([[74]]);
  });

  it("stops scrolling toward a limit when the drawing stops being measurable", () => {
    const viewport = document.createElement("div");
    let scroll = 5;
    Object.defineProperty(viewport, "scrollTop", { get: () => scroll, set: (value: number) => { scroll = value; } });
    Object.defineProperty(viewport, "clientHeight", { value: 400 });
    viewport.getBoundingClientRect = () => ({ left: 0, top: 0, right: 500, bottom: 400, width: 500, height: 400 }) as DOMRect;
    const svg = drawing();
    svg.getBoundingClientRect = () => ({ left: 0, top: -scroll, width: 500, height: Number.parseFloat(svg.style.height) || 500 }) as DOMRect;
    const options = {
      pieceName: "front", value: 99.5, range: { min: 40, max: 100 }, viewport,
      validate: () => null, commit: vi.fn(), refuse: vi.fn(),
    } satisfies HemHandleOptions;
    const mounted = mountHemHandle(svg, { x: 5, y: 76, width: 27 }, options);
    handles.push(mounted);
    pointer(mounted.element, "pointerdown", 380);
    pointer(window, "pointermove", 399);
    flush();
    svg.removeAttribute("viewBox");
    const held = scroll;
    pointer(window, "pointermove", 399);
    flush();
    expect(scroll).toBe(held);
    key(window, "Escape");
    expect(options.commit).not.toHaveBeenCalled();
  });

  it("ignores secondary buttons, a second pointer and drawings it cannot measure", () => {
    for (const svg of [drawing("", 500), drawing("0 0 0 100", 500), drawing("0 0 100 100", 0)]) {
      const { element, options } = handle(svg);
      pointer(element, "pointerdown", 400);
      move(420);
      pointer(window, "pointerup", 420);
      expect(options.commit).not.toHaveBeenCalled();
    }
    const { element, options } = handle();
    pointer(element, "pointerdown", 400, { button: 2 });
    pointer(window, "pointerup", 420);
    pointer(element, "pointerdown", 400);
    pointer(element, "pointerdown", 100);
    move(420);
    pointer(window, "pointerup", 420);
    expect(options.commit.mock.calls).toEqual([[74]]);
  });

  it("does not let a hem click reach piece selection, and disposes cleanly mid-drag", () => {
    const { element, options, svg, dispose } = handle();
    const clicked = vi.fn();
    svg.addEventListener("click", clicked);
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clicked).not.toHaveBeenCalled();
    pointer(element, "pointerdown", 400);
    dispose();
    move(420);
    pointer(window, "pointerup", 420);
    expect(options.commit).not.toHaveBeenCalled();
    expect(svg.querySelector(".hem-handle")).toBeNull();
    expect(label()).toBeNull();
  });
});
