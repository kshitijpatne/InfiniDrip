/**
 * Interface chrome palette (R7 accepted direction: warm paper, accent actions).
 *
 * This is deliberately separate from the render BLUEPRINT: drafted SVG, canvas
 * and exported bytes keep their own colours, while HTML controls around them use
 * these roles. The CSS custom properties in studio.css mirror the same values,
 * including the Warm Dark set below.
 * ruleStrong is the R7 boundary tone darkened just enough to keep a control edge
 * at 3:1 on every surface a control sits on, including recessed and tinted rows.
 */
import type { CanvasPalette } from "../render/canvas";
import type { ResolvedTheme } from "./theme-controller";

export const UI_THEME = Object.freeze({
  paper: "#f3f5f6",
  raised: "#ffffff",
  sunk: "#e9edf0",
  field: "#ffffff",
  ink: "#18222b",
  inkSecondary: "#4d5c66",
  rule: "#d7dee3",
  ruleStrong: "#758591",
  accent: "#006c72",
  accentPressed: "#00545a",
  accentTint: "#e6f3f2",
  ok: "#2d5a39",
  okTint: "#e3ede2",
  warn: "#6e4300",
  warnTint: "#f5e8cf",
  error: "#8c2a12",
  errorTint: "#f8e2da",
  onAccent: "#ffffff",
  serif: "Georgia, \"Times New Roman\", serif",
  sans: "Arial, \"Helvetica Neue\", Helvetica, sans-serif",
});

/** Warm Dark: the same paper, ink and accent hues, with no pure-black surface. */
export const UI_THEME_DARK = Object.freeze({
  paper: "#151b21",
  raised: "#1e272f",
  sunk: "#11171d",
  field: "#26313a",
  ink: "#edf2f4",
  inkSecondary: "#b9c6ce",
  rule: "#3b4953",
  ruleStrong: "#82939f",
  accent: "#6dd6d1",
  accentPressed: "#87e1db",
  accentTint: "#153737",
  ok: "#73c28a",
  okTint: "#1d3324",
  warn: "#e6b25c",
  warnTint: "#382b17",
  error: "#f08c73",
  errorTint: "#3d201a",
  onAccent: "#101c21",
  serif: UI_THEME.serif,
  sans: UI_THEME.sans,
});

/**
 * Role names used by the inline HTML builders in view.ts. They match the keys
 * those builders historically read from BLUEPRINT so the markup keeps one
 * lookup per role. Every value is a custom property declared in studio.css, so
 * inline styles follow the active theme without re-rendering.
 */
export const UI_INLINE = Object.freeze({
  background: "var(--ui-raised)",
  panel: "var(--ui-raised)",
  border: "var(--ui-rule-strong)",
  line: "var(--ui-ink)",
  label: "var(--ui-ink-2)",
  lineActive: "var(--ui-accent)",
  activeTint: "var(--ui-accent-tint)",
  onActive: "var(--ui-on-accent)",
  marker: "var(--ui-accent)",
  gridStrong: "var(--ui-sunk)",
  patternHeading: "var(--ui-ink)",
  patternLabel: "var(--ui-accent)",
  patternInstruction: "var(--ui-warn)",
  ok: "var(--ui-ok)",
  warn: "var(--ui-warn)",
  error: "var(--ui-error)",
});

/** SVG strings (including data-URI thumbnails) cannot read page properties, so they take literal values. */
function canvasPalette(theme: typeof UI_THEME | typeof UI_THEME_DARK): CanvasPalette {
  return Object.freeze({
    background: theme.raised,
    grid: theme.paper,
    gridStrong: theme.rule,
    line: theme.ink,
    lineActive: theme.accent,
    fill: theme.raised,
    fillActive: theme.raised,
    cloth: theme.sunk,
    marker: theme.inkSecondary,
    label: theme.inkSecondary,
    patternHeading: theme.ink,
    patternLabel: theme.accent,
    patternInstruction: theme.warn,
  });
}

/** Screen-only pattern colours; export callers retain the renderer default. */
export const UI_CANVAS_LIGHT = canvasPalette(UI_THEME);
export const UI_CANVAS_DARK = canvasPalette(UI_THEME_DARK);
export const UI_CANVAS = UI_CANVAS_LIGHT;

export function activeCanvasPalette(theme: ResolvedTheme): CanvasPalette {
  return theme === "dark" ? UI_CANVAS_DARK : UI_CANVAS_LIGHT;
}
