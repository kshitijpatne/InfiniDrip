// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STANDARD_M, TEE, TSHIRT_SIZES } from "../drafting";
import { DEFAULT_FABRIC } from "../render";
import { mountNarrowWorkspace } from "./narrow-workspace";
import { appShellMarkup } from "./view";

function mountShell(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = appShellMarkup(STANDARD_M, DEFAULT_FABRIC, TSHIRT_SIZES, TEE.fields);
  document.body.append(root);
  return root;
}

const toggles = (root: HTMLElement) => root.querySelectorAll<HTMLButtonElement>("#narrow-workspace-toggle");
const toggle = (root: HTMLElement) => toggles(root)[0];

afterEach(() => {
  document.body.replaceChildren();
});

describe("mountNarrowWorkspace", () => {
  it("leaves a host without studio panes untouched", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>Project overview</p>";
    const onChange = vi.fn();
    const controller = mountNarrowWorkspace(root, { onChange });

    controller.showControls();
    controller.showPattern();
    controller.refresh();
    controller.dispose();

    expect(root.innerHTML).toBe("<p>Project overview</p>");
    expect(root.dataset.narrowPane).toBeUndefined();
    expect(onChange).not.toHaveBeenCalled();
  });


  it("adds one labelled toggle before the panes, starting on the pattern", () => {
    const root = mountShell();
    mountNarrowWorkspace(root);
    const body = root.querySelector<HTMLElement>("#studio-body")!;
    expect(toggles(root)).toHaveLength(1);
    expect(body.firstElementChild).toBe(toggle(root));
    expect(toggle(root).type).toBe("button");
    expect(toggle(root).textContent).toBe("Show design controls");
    expect(toggle(root).getAttribute("aria-controls")).toBe("studio-inspector");
    expect(toggle(root).getAttribute("aria-expanded")).toBe("false");
    expect(root.dataset.narrowPane).toBe("pattern");
  });

  it("switches panes from the toggle and reports each change", () => {
    const root = mountShell();
    const onChange = vi.fn();
    mountNarrowWorkspace(root, { onChange });

    toggle(root).click();
    expect(root.dataset.narrowPane).toBe("controls");
    expect(toggle(root).textContent).toBe("Return to pattern");
    expect(toggle(root).getAttribute("aria-expanded")).toBe("true");

    toggle(root).click();
    expect(root.dataset.narrowPane).toBe("pattern");
    expect(toggle(root).textContent).toBe("Show design controls");
    expect(onChange.mock.calls).toEqual([["controls"], ["pattern"]]);
  });

  it("lets the parent select a pane, reporting only real changes", () => {
    const root = mountShell();
    const onChange = vi.fn();
    const narrow = mountNarrowWorkspace(root, { onChange });

    narrow.showPattern();
    expect(onChange).not.toHaveBeenCalled();
    narrow.showControls();
    narrow.showControls();
    expect(root.dataset.narrowPane).toBe("controls");
    expect(toggle(root).textContent).toBe("Return to pattern");
    narrow.showPattern();
    expect(root.dataset.narrowPane).toBe("pattern");
    expect(onChange.mock.calls).toEqual([["controls"], ["pattern"]]);
  });

  it("switches without a change callback", () => {
    const root = mountShell();
    const narrow = mountNarrowWorkspace(root);
    narrow.showControls();
    expect(root.dataset.narrowPane).toBe("controls");
  });

  it("restores the unmanaged shell on dispose and ignores later calls", () => {
    const root = mountShell();
    const onChange = vi.fn();
    const narrow = mountNarrowWorkspace(root, { onChange });
    const button = toggle(root);
    narrow.showControls();
    onChange.mockClear();

    narrow.dispose();
    expect(toggles(root)).toHaveLength(0);
    expect(root.dataset.narrowPane).toBeUndefined();
    button.click();
    narrow.showPattern();
    narrow.dispose();
    expect(onChange).not.toHaveBeenCalled();
    expect(root.dataset.narrowPane).toBeUndefined();
  });

  it("keeps one toggle on remount and leaves the replaced controller inert", () => {
    const root = mountShell();
    const first = vi.fn();
    const stale = mountNarrowWorkspace(root, { onChange: first });
    stale.showControls();
    const second = vi.fn();
    const current = mountNarrowWorkspace(root, { onChange: second });

    expect(toggles(root)).toHaveLength(1);
    expect(root.dataset.narrowPane).toBe("pattern");
    first.mockClear();
    stale.showPattern();
    stale.showControls();
    stale.dispose();
    expect(first).not.toHaveBeenCalled();
    expect(toggles(root)).toHaveLength(1);
    expect(root.dataset.narrowPane).toBe("pattern");

    toggle(root).click();
    expect(second).toHaveBeenCalledWith("controls");
    current.dispose();
    expect(toggles(root)).toHaveLength(0);
  });

  it("cleans up a detached root", () => {
    const root = mountShell();
    const narrow = mountNarrowWorkspace(root);
    root.remove();
    narrow.dispose();
    expect(toggles(root)).toHaveLength(0);
    expect(root.dataset.narrowPane).toBeUndefined();
  });

  it("is an inert no-op without the Design panes", () => {
    const root = document.createElement("div");
    root.innerHTML = `<div id="studio-body"><aside id="studio-inspector"></aside></div>`;
    const onChange = vi.fn();
    const narrow = mountNarrowWorkspace(root, { onChange });
    narrow.showControls();
    narrow.showPattern();
    narrow.dispose();
    expect(toggles(root)).toHaveLength(0);
    expect(root.dataset.narrowPane).toBeUndefined();
    expect(onChange).not.toHaveBeenCalled();
    expect(() => mountNarrowWorkspace(document.createElement("div")).dispose()).not.toThrow();
  });
});

describe("narrow-workspace.css", () => {
  // jsdom gives import.meta.url a non-file scheme, so resolve from the project root.
  const css = readFileSync("src/ui/narrow-workspace.css", "utf8");
  it("limits pane switching to 761–1199px and scopes compact chrome to managed Design", () => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    try {
      const rules = [...style.sheet!.cssRules];
      const outside = rules.filter(rule => rule.type !== CSSRule.MEDIA_RULE) as CSSStyleRule[];
      expect(outside).toHaveLength(1);
      expect(outside[0].selectorText).toBe("#narrow-workspace-toggle");
      expect(outside[0].style.display).toBe("none");
      const mediaRules = rules.filter(rule => rule.type === CSSRule.MEDIA_RULE) as CSSMediaRule[];
      expect(mediaRules.map(rule => rule.media.mediaText)).toEqual([
        "(min-width: 761px) and (max-width: 1199px), (min-width: 1200px) and (max-height: 760px)",
        "(min-width: 761px) and (max-width: 1199px)",
      ]);
      for (const mediaRule of mediaRules) {
        const selectors = [...mediaRule.cssRules].flatMap(rule => (rule as CSSStyleRule).selectorText.split(","));
        expect(selectors.length).toBeGreaterThan(0);
        for (const selector of selectors) {
          expect(selector.trim()).toMatch(/^\[data-narrow-pane(="(pattern|controls)")?\] #infini-shell\[data-studio-route="design"\] /);
        }
      }
      const chromeSelectors = [...mediaRules[0].cssRules].map(rule => (rule as CSSStyleRule).selectorText);
      expect(chromeSelectors.every(selector => !selector.includes('[data-narrow-pane="pattern"]') && !selector.includes('[data-narrow-pane="controls"]'))).toBe(true);
      expect(chromeSelectors.some(selector => selector.includes("#studio-body"))).toBe(false);
      const paneSelectors = [...mediaRules[1].cssRules].map(rule => (rule as CSSStyleRule).selectorText);
      expect(paneSelectors.some(selector => selector.includes('[data-narrow-pane="pattern"]'))).toBe(true);
      expect(paneSelectors.some(selector => selector.includes('[data-narrow-pane="controls"]'))).toBe(true);
    } finally {
      style.remove();
    }
  });

  it("never positions panes as overlays", () => {
    expect(css).not.toMatch(/position\s*:\s*(fixed|absolute)/);
    expect(css).not.toMatch(/z-index/);
  });
});

describe("mountNarrowWorkspace toggle naming", () => {
  it("uses a more specific name while the pane holds it, falls back to the default, and rereads on refresh", () => {
    const root = mountShell();
    let specific: string | undefined = "Return to pattern from Measure";
    const controller = mountNarrowWorkspace(root, { label: (pane) => pane === "controls" ? specific : undefined });

    expect(toggle(root)!.textContent).toBe("Show design controls");
    controller.showControls();
    expect(toggle(root)!.textContent).toBe("Return to pattern from Measure");
    expect(toggle(root)!.getAttribute("aria-expanded")).toBe("true");

    specific = "Return to pattern from Style";
    controller.refresh();
    expect(toggle(root)!.textContent).toBe("Return to pattern from Style");

    specific = undefined;
    controller.refresh();
    expect(toggle(root)!.textContent).toBe("Return to pattern");

    controller.dispose();
    specific = "Ignored after dispose";
    controller.refresh();
    expect(toggles(root)).toHaveLength(0);
  });
});
