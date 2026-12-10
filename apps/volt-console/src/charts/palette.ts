/**
 * Chart colours. "dark" matches the console (styles.css tokens); "light" is used for every download, so a
 * chart pasted into a Word page or a slide reads on white. Literal values, because a downloaded SVG cannot
 * resolve the console's CSS variables.
 */
export interface Palette {
  bg: string;
  ink: string;
  muted: string;
  grid: string;
  band: [string, string, string, string];
  series: string;
  series2: string;
  negative: string;
  pass: string;
  fail: string;
  notRun: string;
  /** Rises in a waterfall or a KPI that moved the right way. */
  positive: string;
  /** Text for falls and misses: the negative colour, adjusted to pass 4.5:1 on the background. */
  negInk: string;
  /** A KPI tile's background. */
  tile: string;
  /** Categorical colours for stacked bars, donut slices and extra series. */
  cats: string[];
  font: string;
}

const font = "Inter, system-ui, -apple-system, Segoe UI, sans-serif";

/** Black ground with the Sanatan Dharma hues: quartile bands run from neel (top) through chandan and
 *  swarna to sindoor (bottom). No green anywhere. See src/styles.css for the matching tokens. */
export const DARK: Palette = {
  bg: "#000000",
  ink: "#f7eddd",
  muted: "#c9ae86",
  grid: "rgba(244,226,196,0.14)",
  band: ["#1a2450", "#3b2f1e", "#4a3a12", "#4d1c12"],
  series: "#ff9e2c",
  series2: "#e8b94a",
  negative: "#e0452b",
  pass: "#e8b94a",
  fail: "#e0452b",
  notRun: "#8a7a63",
  positive: "#8f9ede",
  negInk: "#f0775c",
  tile: "#0a0805",
  cats: ["#ff9e2c", "#e8b94a", "#7c90e8", "#2dd4bf", "#d3b58a", "#e0452b"],
  font,
};

/** For downloads: the same hues darkened to read on a white page. */
export const LIGHT: Palette = {
  bg: "#fffdf8",
  ink: "#1b1208",
  muted: "#6b5540",
  grid: "#e6d8c1",
  band: ["#dfe2f6", "#efe6d5", "#f6ecd2", "#f8ddd3"],
  series: "#1b1208",
  series2: "#a8551a",
  negative: "#b3301a",
  pass: "#8a6412",
  fail: "#b3301a",
  notRun: "#8a7a63",
  positive: "#3f4a9e",
  negInk: "#b3301a",
  tile: "#f7f0e4",
  cats: ["#1b1208", "#a8551a", "#3f4a9e", "#0f766e", "#8a6412", "#b3301a"],
  font,
};

/** The palette for charts drawn on screen: follows the console's theme (light or dark). Downloads always use LIGHT. */
export function screenPalette(): Palette {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "light" ? LIGHT : DARK;
}
