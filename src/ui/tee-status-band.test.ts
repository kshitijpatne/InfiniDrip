// @vitest-environment jsdom
// The Tee's reserved status band as written in the stylesheet: each message has a fixed place
// inside the reserved room, so none can meet another or reach the drawing above. jsdom does no
// layout, so the places are resolved from the rules' own sizes at the window widths in scope.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const style = document.createElement("style");
style.textContent = readFileSync("src/ui/canvas-first.css", "utf8");
document.head.append(style);
const media = [...style.sheet!.cssRules].filter((rule): rule is CSSMediaRule => "media" in rule);

/** The width-only media rules that apply at this window width, in order. */
function rulesAt(width: number): CSSStyleRule[] {
  return media.filter((rule) => {
    const query = rule.media.mediaText;
    if (query.includes("aspect-ratio")) return false;
    const limit = (name: string): number | undefined => {
      const found = new RegExp(`${name}-width:\\s*(\\d+)px`).exec(query);
      return found ? Number(found[1]) : undefined;
    };
    return width >= (limit("min") ?? 0) && width <= (limit("max") ?? Infinity);
  }).flatMap((rule) => [...rule.cssRules]).filter((rule): rule is CSSStyleRule => "selectorText" in rule);
}

const SHELL = "#infini-shell[data-tee-quiet]";
const QUIET_SHELL = `${SHELL}:not([data-studio-route="projects"], [data-studio-route="catalog"])`;
const PLACES = {
  failure: `${SHELL} .save-state-notice:has(> :is([data-state="failed"], [data-state="stale"]))`,
  saved: `${SHELL} #workspace-actions #persist-status`,
  blocker: `${SHELL} #journey-host .journey-blocker`,
  action: `${SHELL} #journey-host .journey-blocker-action`,
  actions: `${SHELL} #journey-host :is(.journey-blocker-action, .journey-correction)`,
  stacked: `${SHELL} #journey-host .journey-blocker-action + .journey-correction`,
  highlight: `${SHELL} #spatial-cue`,
} as const;
const TWO_ACTIONS = `${SHELL}:has(.journey-blocker-action) #journey-host`;
const TWO_ACTIONS_NO_HIGHLIGHT = `${SHELL}:has(.journey-blocker-action):has(#spatial-cue[hidden]) #journey-host`;

const declared = (width: number, selector: string): Record<string, string> => Object.assign({}, ...rulesAt(width)
  .filter((rule) => rule.selectorText === selector)
  .map((rule) => Object.fromEntries(Array.from({ length: rule.style.length }, (_, index) => rule.style[index]!)
    .map((name) => [name, rule.style.getPropertyValue(name)]))));

/** Each message's [left, right, bottom, top] from the window's left and foot, and the room reserved. */
function layout(width: number, twoActions: boolean, highlight: boolean) {
  const variables: Record<string, string> = { ...declared(width, QUIET_SHELL),
    ...(twoActions ? declared(width, TWO_ACTIONS) : {}),
    ...(twoActions && !highlight ? declared(width, TWO_ACTIONS_NO_HIGHLIGHT) : {}) };
  const px = (value: string): number => {
    let text = value;
    while (text.includes("var(")) text = text.replace(/var\((--[\w-]+)\)/g, (_, name: string) => `(${variables[name]!.trim()})`);
    text = text.replace(/calc/g, "").replace(/100vw/g, String(width)).replace(/px/g, "");
    expect(text, value).toMatch(/^[\d\s.()+\-*/]+$/);
    return Function(`return ${text}`)() as number;
  };
  const box = (...selectors: string[]): [number, number, number, number] => {
    const own: Record<string, string> = Object.assign({}, ...selectors.map((selector) => declared(width, selector)));
    const wide = px(own.width!);
    const left = own.left ? px(own.left) : width - px(own.right!) - wide;
    return [left, left + wide, px(own.bottom!), px(own.bottom!) + px(own.height!)];
  };
  const places: Record<string, [number, number, number, number]> = {
    failure: box(PLACES.failure), saved: box(PLACES.saved), blocker: box(PLACES.blocker),
    correction: twoActions ? box(PLACES.actions, PLACES.stacked) : box(PLACES.actions),
    ...(twoActions ? { action: box(PLACES.actions, PLACES.action) } : {}),
    ...(highlight ? { highlight: box(PLACES.highlight) } : {}),
  };
  return { places, reserved: px(declared(width, `${SHELL} #studio-route-design`)["padding-bottom"]!) };
}

describe("Tee status band", () => {
  it("gives every message its own place inside the room reserved below the workspace", () => {
    for (const width of [761, 899, 900, 1001, 1280, 1440]) {
      for (const [twoActions, highlight] of [[false, true], [true, true], [true, false]] as const) {
        const { places, reserved } = layout(width, twoActions, highlight);
        const entries = Object.entries(places);
        for (const [name, [left, right, bottom, top]] of entries) {
          const at = `${width} ${name}`;
          expect(left, at).toBeGreaterThanOrEqual(0);
          expect(right, at).toBeLessThanOrEqual(width + 0.01);
          expect(right - left, at).toBeGreaterThanOrEqual(100);
          expect(top - bottom, at).toBeGreaterThanOrEqual(24);
          // The shell's own 6px below the route and the reserved padding hold the whole band.
          expect(top, at).toBeLessThanOrEqual(6 + reserved);
        }
        for (let i = 0; i < entries.length; i++) {
          for (let j = i + 1; j < entries.length; j++) {
            const [a, first] = entries[i]!;
            const [b, second] = entries[j]!;
            // The passing confirmation takes the failure's place; it is hidden while one shows.
            if (a === "failure" && b === "saved") continue;
            const apart = first[1] <= second[0] + 0.01 || second[1] <= first[0] + 0.01
              || first[3] <= second[2] + 0.01 || second[3] <= first[2] + 0.01;
            expect(apart, `${width} ${twoActions} ${a} meets ${b}`).toBe(true);
          }
        }
      }
    }
  });

  it("reserves the room whatever is in it, scrolls long wording and keeps the actions opaque", () => {
    // The reservation depends on the step alone, never on a message being present.
    expect(rulesAt(1001).filter((rule) => rule.selectorText.includes("#studio-route-design")
      && rule.style.getPropertyValue("padding-bottom") !== "").map((rule) => rule.selectorText))
      .toEqual([`${SHELL} #studio-route-design`]);
    for (const place of [PLACES.failure, PLACES.saved, PLACES.blocker]) {
      const rule = declared(1001, place);
      expect(rule.overflow, place).toBe("auto");
      expect(rule["text-overflow"], place).toBeUndefined();
      expect(rule["white-space"], place).toBeUndefined();
    }
    expect(declared(1001, `${SHELL} #journey-host .journey-correction:not(.tutorial-primary-action)`).background)
      .toBe("var(--ui-raised)");
    // A confirmation that would repeat a shown failure gives up the shared place.
    expect(declared(1001, `${SHELL} #workspace-actions:has(#project-persistence-state:is([data-state="failed"], [data-state="stale"])) #persist-status`).width)
      .toBe("1px");
  });
});
