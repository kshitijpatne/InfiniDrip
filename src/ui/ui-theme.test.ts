import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLUEPRINT } from "../render";
import { activeCanvasPalette, UI_CANVAS, UI_CANVAS_DARK, UI_CANVAS_LIGHT, UI_INLINE, UI_THEME, UI_THEME_DARK } from "./ui-theme";

function channel(value: number): number {
  const unit = value / 255;
  return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Expected a six-digit hex colour, received ${hex}.`);
  const value = Number.parseInt(match[1]!, 16);
  return 0.2126 * channel((value >> 16) & 255) + 0.7152 * channel((value >> 8) & 255) + 0.0722 * channel(value & 255);
}

/** WCAG 2.x contrast ratio between two opaque sRGB colours. */
function contrastRatio(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}

describe("interface theme", () => {
  it("is immutable and separate from the render palette", () => {
    expect(Object.isFrozen(UI_THEME)).toBe(true);
    expect(Object.isFrozen(UI_INLINE)).toBe(true);
    expect(Object.isFrozen(UI_CANVAS)).toBe(true);
    expect(() => { (UI_THEME as { accent: string }).accent = "#0000ff"; }).toThrow(TypeError);
    // Protected drafting/export colours are unchanged by the interface palette.
    expect(BLUEPRINT.background).toBe("#0E1A2B");
    expect(BLUEPRINT.lineActive).toBe("#E8B23A");
    for (const value of Object.values(UI_INLINE)) {
      expect(Object.values(BLUEPRINT)).not.toContain(value);
    }
  });

  it("measures the WCAG reference ratios for black, white and a mid grey", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
    expect(contrastRatio("#006c72", "#006c72")).toBe(1);
  });

  it("rejects colour formats it cannot measure", () => {
    expect(() => contrastRatio("#fff", "#000000")).toThrow("six-digit hex");
    expect(() => contrastRatio("accent", "#000000")).toThrow("six-digit hex");
  });

  describe.each([["Light", UI_THEME], ["Warm Dark", UI_THEME_DARK]] as const)("%s", (_theme, theme) => {
    it.each([
      ["body text on paper", "ink", "paper"],
      ["body text on raised panels", "ink", "raised"],
      ["body text on recessed groups", "ink", "sunk"],
      ["typed text in fields", "ink", "field"],
      ["secondary text on paper", "inkSecondary", "paper"],
      ["secondary text on raised panels", "inkSecondary", "raised"],
      ["secondary text on recessed groups", "inkSecondary", "sunk"],
      ["secondary text in fields", "inkSecondary", "field"],
      ["secondary text on a selected card", "inkSecondary", "accentTint"],
      ["accent labels on paper", "accent", "paper"],
      ["accent links and selected labels", "accent", "raised"],
      ["accent labels on recessed key rows", "accent", "sunk"],
      ["accent labels on a selected tint", "accent", "accentTint"],
      ["text on a accent action", "onAccent", "accent"],
      ["text on a pressed accent action", "onAccent", "accentPressed"],
      ["text on a success fill", "onAccent", "ok"],
      ["selected accent tint rows", "ink", "accentTint"],
      ["success status on paper", "ok", "paper"],
      ["success status on panels", "ok", "raised"],
      ["success status", "ok", "okTint"],
      ["warning status on paper", "warn", "paper"],
      ["warning status on panels", "warn", "raised"],
      ["warning status", "warn", "warnTint"],
      ["error status on paper", "error", "paper"],
      ["error status on panels", "error", "raised"],
      ["error correction", "error", "errorTint"],
    ] as const)("keeps %s at or above 4.5:1", (_label, foreground, background) => {
      expect(contrastRatio(theme[foreground], theme[background])).toBeGreaterThanOrEqual(4.5);
    });

    it.each(["paper", "raised", "field", "sunk"] as const)("keeps a control boundary at or above 3:1 on %s", (surface) => {
      expect(contrastRatio(theme.ruleStrong, theme[surface])).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(theme.accent, theme[surface])).toBeGreaterThanOrEqual(3);
    });

    it.each(["accentTint", "okTint", "warnTint", "errorTint"] as const)("keeps the accent outline at or above 3:1 on %s", (surface) => {
      expect(contrastRatio(theme.accent, theme[surface])).toBeGreaterThanOrEqual(3);
    });

    it("keeps the decorative rule light and the boundary rule distinct from it", () => {
      expect(contrastRatio(theme.rule, theme.raised)).toBeLessThan(3);
    });
  });

  it.each(["accentTint", "okTint", "warnTint", "errorTint"] as const)("keeps a Light control boundary at or above 3:1 on %s", (surface) => {
    expect(contrastRatio(UI_THEME.ruleStrong, UI_THEME[surface])).toBeGreaterThanOrEqual(3);
  });

  it("keeps Warm Dark off pure black with the same roles as Light", () => {
    expect(Object.isFrozen(UI_THEME_DARK)).toBe(true);
    expect(Object.keys(UI_THEME_DARK)).toEqual(Object.keys(UI_THEME));
    expect(Object.values(UI_THEME_DARK)).not.toContain("#000000");
    expect(UI_THEME_DARK.accentPressed).toBe("#87e1db");
    expect(contrastRatio(UI_THEME_DARK.onAccent, UI_THEME_DARK.accentPressed)).toBeCloseTo(11.42, 2);
    const dark = readFileSync(new URL("./studio.css", import.meta.url), "utf8").split(':root[data-theme="dark"] {')[1]!.split("}")[0]!;
    expect(dark).not.toContain("#000000");
  });

  it("points every inline role at a custom property declared for both themes", () => {
    const css = readFileSync(new URL("./studio.css", import.meta.url), "utf8");
    expect(UI_INLINE).toEqual({
      background: "var(--ui-raised)", panel: "var(--ui-raised)", border: "var(--ui-rule-strong)",
      line: "var(--ui-ink)", label: "var(--ui-ink-2)", lineActive: "var(--ui-accent)",
      activeTint: "var(--ui-accent-tint)", onActive: "var(--ui-on-accent)", marker: "var(--ui-accent)",
      gridStrong: "var(--ui-sunk)", patternHeading: "var(--ui-ink)", patternLabel: "var(--ui-accent)",
      patternInstruction: "var(--ui-warn)", ok: "var(--ui-ok)", warn: "var(--ui-warn)", error: "var(--ui-error)",
    });
    for (const value of Object.values(UI_INLINE)) {
      expect(css.split(`${value.slice(4, -1)}:`)).toHaveLength(3);
    }
  });

  it("keeps each theme's custom properties equal to its exported roles", () => {
    const css = readFileSync(new URL("./studio.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    const names = {
      paper: "--ui-paper", raised: "--ui-raised", sunk: "--ui-sunk", field: "--ui-field", ink: "--ui-ink",
      inkSecondary: "--ui-ink-2", rule: "--ui-rule", ruleStrong: "--ui-rule-strong", accent: "--ui-accent",
      accentPressed: "--ui-accent-pressed", accentTint: "--ui-accent-tint", ok: "--ui-ok", okTint: "--ui-ok-tint",
      warn: "--ui-warn", warnTint: "--ui-warn-tint", error: "--ui-error", errorTint: "--ui-error-tint",
      onAccent: "--ui-on-accent",
    } as const;
    const block = (selector: string): string => css.split(`\n${selector} {`)[1]!.split("}")[0]!;
    const light = block(":root");
    const dark = block(':root[data-theme="dark"]');
    for (const [role, name] of Object.entries(names) as [keyof typeof names, string][]) {
      expect(light).toContain(`${name}: ${UI_THEME[role]};`);
      expect(dark).toContain(`${name}: ${UI_THEME_DARK[role]};`);
      // Declared once per theme, so no scoped block can quietly repaint the shell.
      expect(css.match(new RegExp(`${name}:\\s`, "g"))).toHaveLength(2);
    }
    expect(light).toContain("color-scheme: light;");
    expect(dark).toContain("color-scheme: dark;");
    expect(dark).toContain("--ui-shadow: rgba(0, 0, 0, .42);");
    expect(dark).toContain("--ui-scrim: rgba(8, 10, 12, .68);");
  });

  describe.each([["Light", UI_CANVAS_LIGHT, UI_THEME], ["Warm Dark", UI_CANVAS_DARK, UI_THEME_DARK]] as const)(
    "%s drawing palette", (_theme, canvas, theme) => {
      it("is frozen, complete and drawn only from its theme", () => {
        expect(Object.isFrozen(canvas)).toBe(true);
        expect(Object.keys(canvas).sort()).toEqual(Object.keys(BLUEPRINT).sort());
        for (const value of Object.values(canvas)) expect(Object.values(theme)).toContain(value);
      });

      // grid, gridStrong, fill, fillActive and cloth are surfaces and guides, not marks to read.
      it.each(["line", "lineActive", "marker", "label", "patternHeading", "patternLabel", "patternInstruction"] as const)(
        "keeps %s at or above 4.5:1 on the canvas", (role) => {
          expect(contrastRatio(canvas[role], canvas.background)).toBeGreaterThanOrEqual(4.5);
        });

      it("keeps outlines readable on its own fills", () => {
        for (const surface of [canvas.fill, canvas.cloth, canvas.fillActive]) {
          expect(contrastRatio(canvas.line, surface)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(canvas.lineActive, surface)).toBeGreaterThanOrEqual(3);
        }
      });
    });

  it("selects the drawing palette for the resolved theme", () => {
    expect(activeCanvasPalette("light")).toBe(UI_CANVAS_LIGHT);
    expect(activeCanvasPalette("dark")).toBe(UI_CANVAS_DARK);
    expect(UI_CANVAS).toBe(UI_CANVAS_LIGHT);
  });

  it("keeps enhancement stylesheets on the same boundary tone", () => {
    for (const path of [
      "./enhancements/foundation/foundation.css", "./enhancements/guidance/guidance-panel.css",
      "./enhancements/artwork/artwork-panel.css", "./enhancements/artwork/artwork-integration.css",
      "./enhancements/inspection/inspection-toolbar.css",
    ]) {
      const css = readFileSync(new URL(path, import.meta.url), "utf8");
      expect(css, path).toContain(UI_THEME.ruleStrong);
      expect(css, path).not.toContain("#9e8f7d");
    }
  });

  const styleSheets = readdirSync(new URL(".", import.meta.url), { recursive: true, encoding: "utf8" })
    .map((name) => name.split("\\").join("/")).filter((name) => name.endsWith(".css")).sort();
  const source = (name: string): string => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "");

  it("sets no interface text below 12px in any stylesheet or the CAD exchange panel", () => {
    expect(styleSheets.length).toBeGreaterThan(0);
    expect(styleSheets).toContain("logo-panel.css");
    for (const name of [...styleSheets, "dxf-interchange-panel.ts"]) {
      const sizes = [...source(name).matchAll(/(?<![-\w])font(?:-size)?\s*:\s*[^;{}"]*?(\d*\.?\d+)(px|rem|em)\b/g)];
      for (const [declaration, size, unit] of sizes) {
        expect(Number(size) * (unit === "px" ? 1 : 16), `${name}: ${declaration}`).toBeGreaterThanOrEqual(12);
      }
    }
  });

  it("uses fixed paired fabric overlay colours and the measured SVG label floor", () => {
    const tokens = source("studio.css");
    const logo = source("logo-panel.css");
    expect(tokens).toContain("--ui-logo-light: #ffffff;");
    expect(tokens).toContain("--ui-logo-halo: #1f1a18;");
    expect(logo).toMatch(/\.logo-prompt-halo \{ stroke: var\(--ui-logo-halo\)/);
    for (const name of ["prompt", "dim"]) {
      expect(logo).toContain("max(var(--logo-" + name + "-size), var(--logo-label-min, var(--logo-" + name + "-size)))");
    }
  });

  // Colours drawn over a fabric swatch or on the white technical-flat sheet do not follow the theme.
  const themeIndependent: Readonly<Record<string, RegExp>> = {
    "enhancements/material/material-panel.css": /rgba\((?:255, 255, 255|0, 0, 0), [\d.]+\)/g,
    "flat-reading.css": /(?:stroke|fill): #006c72;/g,
  };

  it("takes every other stylesheet colour from a theme property", () => {
    for (const name of styleSheets.filter((sheet) => sheet !== "studio.css")) {
      const literal = source(name)
        .replace(/var\(--ui-[a-z0-9-]+,\s*(?:#[0-9a-fA-F]{3,6}|rgba?\([^)]*\))\s*\)/g, "")
        .replace(themeIndependent[name] ?? /(?!)/g, "");
      expect(literal.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g), name).toBeNull();
    }
  });
});
