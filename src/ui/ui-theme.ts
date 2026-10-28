/**
 * Interface chrome palette (R7 accepted direction: warm paper, wine actions).
 *
 * This is deliberately separate from the render BLUEPRINT: drafted SVG, canvas
 * and exported bytes keep their own colours, while HTML controls around them use
 * these roles. The CSS custom properties in studio.css mirror the same values.
 * ruleStrong is the R7 boundary tone darkened just enough to keep a control edge
 * at 3:1 on every surface a control sits on, including recessed and tinted rows.
 */
import type { CanvasPalette } from "../render/canvas";

export const UI_THEME = Object.freeze({
  paper: "#f5efe6",
  raised: "#fbf8f3",
  sunk: "#eee6da",
  field: "#ffffff",
  ink: "#221b18",
  inkSecondary: "#4f4540",
  rule: "#d8ccbd",
  ruleStrong: "#92816d",
  wine: "#7b1e2c",
  winePressed: "#5f1621",
  wineTint: "#f3e3e1",
  ok: "#2d5a39",
  okTint: "#e3ede2",
  warn: "#6e4300",
  warnTint: "#f5e8cf",
  error: "#8c2a12",
  errorTint: "#f8e2da",
  serif: "Georgia, \"Times New Roman\", serif",
  sans: "Arial, \"Helvetica Neue\", Helvetica, sans-serif",
});

/**
 * Role names used by the inline HTML builders in view.ts. They match the keys
 * those builders historically read from BLUEPRINT so the markup keeps one
 * lookup per role, but every value here is an interface colour.
 */
export const UI_INLINE = Object.freeze({
  background: UI_THEME.raised,
  panel: UI_THEME.raised,
  border: UI_THEME.ruleStrong,
  line: UI_THEME.ink,
  label: UI_THEME.inkSecondary,
  lineActive: UI_THEME.wine,
  onActive: UI_THEME.field,
  marker: UI_THEME.wine,
  gridStrong: UI_THEME.sunk,
  patternHeading: UI_THEME.ink,
  patternLabel: UI_THEME.wine,
  patternInstruction: UI_THEME.warn,
  ok: UI_THEME.ok,
  warn: UI_THEME.warn,
  error: UI_THEME.error,
});

/** Screen-only pattern colours; export callers retain the renderer default. */
export const UI_CANVAS: CanvasPalette = Object.freeze({
  background: UI_THEME.raised,
  grid: UI_THEME.paper,
  gridStrong: UI_THEME.rule,
  line: UI_THEME.ink,
  lineActive: UI_THEME.wine,
  fill: UI_THEME.raised,
  fillActive: UI_THEME.wineTint,
  cloth: UI_THEME.sunk,
  marker: UI_THEME.inkSecondary,
  label: UI_THEME.inkSecondary,
  patternHeading: UI_THEME.ink,
  patternLabel: UI_THEME.wine,
  patternInstruction: UI_THEME.warn,
});
