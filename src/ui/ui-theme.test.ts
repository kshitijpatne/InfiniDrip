import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLUEPRINT } from "../render";
import { UI_CANVAS, UI_INLINE, UI_THEME } from "./ui-theme";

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
    expect(() => { (UI_THEME as { wine: string }).wine = "#0000ff"; }).toThrow(TypeError);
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
    expect(contrastRatio("#7b1e2c", "#7b1e2c")).toBe(1);
  });

  it("rejects colour formats it cannot measure", () => {
    expect(() => contrastRatio("#fff", "#000000")).toThrow("six-digit hex");
    expect(() => contrastRatio("wine", "#000000")).toThrow("six-digit hex");
  });

  it.each([
    ["body text on paper", UI_THEME.ink, UI_THEME.paper],
    ["body text on raised panels", UI_THEME.ink, UI_THEME.raised],
    ["secondary text on recessed groups", UI_THEME.inkSecondary, UI_THEME.sunk],
    ["secondary text on a selected card", UI_THEME.inkSecondary, UI_THEME.wineTint],
    ["wine links and selected labels", UI_THEME.wine, UI_THEME.raised],
    ["wine labels on recessed key rows", UI_THEME.wine, UI_THEME.sunk],
    ["text on a wine primary action", UI_INLINE.onActive, UI_THEME.wine],
    ["paper text on a wine action", UI_THEME.paper, UI_THEME.wine],
    ["selected wine tint rows", UI_THEME.ink, UI_THEME.wineTint],
    ["pattern key heading", UI_INLINE.patternHeading, UI_INLINE.background],
    ["pattern key label", UI_INLINE.patternLabel, UI_INLINE.background],
    ["pattern key instruction", UI_INLINE.patternInstruction, UI_INLINE.background],
    ["pattern canvas outline", UI_CANVAS.line, UI_CANVAS.background],
    ["selected pattern outline", UI_CANVAS.lineActive, UI_CANVAS.fillActive],
    ["pattern canvas construction marks", UI_CANVAS.marker, UI_CANVAS.background],
    ["success status", UI_THEME.ok, UI_THEME.okTint],
    ["warning status", UI_THEME.warn, UI_THEME.warnTint],
    ["error correction", UI_THEME.error, UI_THEME.errorTint],
  ])("keeps %s at or above 4.5:1", (_label, foreground, background) => {
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ["paper", UI_THEME.paper],
    ["raised panels", UI_THEME.raised],
    ["white fields", UI_THEME.field],
    ["recessed groups", UI_THEME.sunk],
    ["selected wine tint rows", UI_THEME.wineTint],
    ["success tint", UI_THEME.okTint],
    ["warning tint", UI_THEME.warnTint],
    ["error tint", UI_THEME.errorTint],
  ])("keeps a control boundary at or above 3:1 on %s", (_label, surface) => {
    expect(contrastRatio(UI_THEME.ruleStrong, surface)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(UI_THEME.wine, surface)).toBeGreaterThanOrEqual(3);
  });

  it("keeps the decorative rule light and the boundary rule distinct from it", () => {
    expect(UI_THEME.rule).toBe("#d8ccbd");
    expect(contrastRatio(UI_THEME.rule, UI_THEME.raised)).toBeLessThan(3);
  });

  it("keeps the shell CSS custom properties equal to the exported roles", () => {
    const css = readFileSync(new URL("./studio.css", import.meta.url), "utf8");
    const pairs: [string, string][] = [
      ["--ui-paper", UI_THEME.paper], ["--ui-raised", UI_THEME.raised], ["--ui-sunk", UI_THEME.sunk],
      ["--ui-field", UI_THEME.field], ["--ui-ink", UI_THEME.ink], ["--ui-ink-2", UI_THEME.inkSecondary],
      ["--ui-rule", UI_THEME.rule], ["--ui-rule-strong", UI_THEME.ruleStrong], ["--ui-wine", UI_THEME.wine],
      ["--ui-wine-pressed", UI_THEME.winePressed], ["--ui-wine-tint", UI_THEME.wineTint],
      ["--ui-ok", UI_THEME.ok], ["--ui-ok-tint", UI_THEME.okTint], ["--ui-warn", UI_THEME.warn],
      ["--ui-warn-tint", UI_THEME.warnTint], ["--ui-error", UI_THEME.error], ["--ui-error-tint", UI_THEME.errorTint],
    ];
    for (const [name, value] of pairs) expect(css).toContain(`${name}: ${value};`);
    // Each custom property is declared once, so no scoped block can quietly repaint the shell.
    for (const [name] of pairs) expect(css.match(new RegExp(`${name}:\\s`, "g"))).toHaveLength(1);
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
});
