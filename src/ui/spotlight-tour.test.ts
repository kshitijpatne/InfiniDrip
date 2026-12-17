// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { openSpotlightTour, type TourStop } from "./spotlight-tour";

const stops: readonly TourStop[] = [
  { selector: "#one", title: "First", body: "First body" },
  { selector: "#missing", title: "Missing", body: "Never shown" },
  { selector: "#hidden-parent button", title: "Hidden", body: "Never shown" },
  { selector: "#styled", title: "Styled away", body: "Never shown" },
  { selector: "#two", title: "Second", body: "Second body" },
];

function screen() {
  const root = document.createElement("div");
  root.innerHTML = '<button id="help">Help</button><button id="one">One</button>'
    + '<div id="hidden-parent" hidden><button>Hidden</button></div>'
    + '<div style="display:none"><span id="styled">x</span></div><button id="two">Two</button>';
  document.body.append(root);
  return { root, help: root.querySelector<HTMLElement>("#help")! };
}
const press = (name: string, init: KeyboardEventInit = {}): void => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: name, cancelable: true, ...init }));
};
const title = (root: HTMLElement): string => root.querySelector("#spotlight-title")!.textContent!;
const act = (root: HTMLElement, action: string): void => {
  root.querySelector<HTMLButtonElement>(`[data-tour="${action}"]`)!.click();
};

afterEach(() => {
  press("Escape");
  document.body.replaceChildren();
});

describe("spotlight tour", () => {
  it("walks only the shown targets and returns focus when done", () => {
    const { root, help } = screen();
    openSpotlightTour(root, stops, help);
    expect(root.querySelector(".spotlight-progress")!.textContent).toBe("1 of 2");
    expect(title(root)).toBe("First");
    expect(root.querySelector<HTMLElement>('[data-tour="back"]')!.hidden).toBe(true);
    expect(document.activeElement).toBe(root.querySelector("#spotlight-title"));
    act(root, "next");
    expect(title(root)).toBe("Second");
    expect(root.querySelector('[data-tour="next"]')!.textContent).toBe("Done");
    act(root, "back");
    expect(title(root)).toBe("First");
    act(root, "next");
    act(root, "next");
    expect(root.querySelector(".spotlight-tour")).toBeNull();
    expect(document.activeElement).toBe(help);
  });

  it("is not modal, dims around the target and keeps the page clickable under the cutout", () => {
    const { root, help } = screen();
    openSpotlightTour(root, stops, help);
    expect(root.querySelector(".spotlight-card")!.getAttribute("aria-modal")).toBe("false");
    expect(root.querySelectorAll(".spotlight-shade")).toHaveLength(4);
    const clicked = vi.fn();
    root.querySelector("#one")!.addEventListener("click", clicked);
    root.querySelector<HTMLElement>("#one")!.click();
    expect(clicked).toHaveBeenCalled();
    root.querySelector<HTMLElement>(".spotlight-card")!.click();
    expect(root.querySelector(".spotlight-tour")).not.toBeNull();
  });

  it("keeps Tab on the tour controls and closes on Skip or Escape", () => {
    const { root, help } = screen();
    openSpotlightTour(root, stops, help);
    const skip = root.querySelector('[data-tour="skip"]');
    const next = root.querySelector('[data-tour="next"]');
    press("Tab");
    expect(document.activeElement).toBe(skip);
    press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(next);
    press("Tab");
    expect(document.activeElement).toBe(skip);
    (help as HTMLButtonElement).focus();
    press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(next);
    press("a");
    window.dispatchEvent(new Event("resize"));
    act(root, "skip");
    expect(document.activeElement).toBe(help);
    openSpotlightTour(root, stops, help);
    press("Escape");
    expect(root.querySelector(".spotlight-tour")).toBeNull();
  });

  it.each([
    ["below the target when there is room", 100, "154px"],
    ["above it when only that fits", 640, "526px"],
    ["inside the window when neither fits", 40, "660px", 760],
  ])("places the card %s", (_where, top, expected, height = 0) => {
    const { root, help } = screen();
    const scrolled = vi.fn();
    const target = root.querySelector<HTMLElement>("#one")!;
    target.scrollIntoView = scrolled;
    target.getBoundingClientRect = () => ({ left: 20, top, right: 120, bottom: top + (height || 40) }) as DOMRect;
    const sizes = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(100);
    try {
      openSpotlightTour(root, stops, help);
      const card = root.querySelector<HTMLElement>(".spotlight-card")!;
      expect(card.style.top).toBe(expected);
      expect(scrolled).toHaveBeenCalledWith({ block: "nearest" });
    } finally {
      sizes.mockRestore();
    }
  });

  it("does nothing when no target is shown, and closing twice is harmless", () => {
    const { root, help } = screen();
    expect(openSpotlightTour(root, [stops[1]], help)).toBeNull();
    const tour = openSpotlightTour(root, stops, help)!;
    root.querySelector("#one")!.remove();
    window.dispatchEvent(new Event("resize"));
    tour.close();
    tour.close();
    expect(root.querySelector(".spotlight-tour")).toBeNull();
  });
});
