/**
 * Zoom and pan maths for diagram panes (Rakesh 2026-12-12: "make sure we have zoom in capabilities for the
 * diagrams"). Pure functions so the behaviour is tested without a browser.
 */
export interface View {
  /** Scale, 1 = natural size. */
  k: number;
  /** Translation in screen pixels, applied before the scale (transform-origin 0 0). */
  x: number;
  y: number;
}

export const MIN_K = 0.4;
export const MAX_K = 4;
export const STEP = 1.25;
export const IDENTITY: View = { k: 1, x: 0, y: 0 };

export const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

/** Zoom to scale `k` keeping the screen point (px, py) fixed under the pointer. */
export function zoomAt(v: View, k: number, px: number, py: number): View {
  const nk = clampK(k);
  const f = nk / v.k;
  return { k: nk, x: px - (px - v.x) * f, y: py - (py - v.y) * f };
}

/** One button step in or out, about the centre of a pane of size (w, h). */
export function step(v: View, dir: 1 | -1, w: number, h: number): View {
  return zoomAt(v, dir > 0 ? v.k * STEP : v.k / STEP, w / 2, h / 2);
}

/** Wheel delta to a zoom factor: smooth for trackpads, one notch ~ 10% for mice. */
export function wheelFactor(deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(-Math.max(-100, Math.min(100, px)) / 500);
}

/** Scale and centre content of size (cw, ch) inside a pane of size (w, h), with a margin. Never above 1:1 * MAX_K. */
export function fit(cw: number, ch: number, w: number, h: number, margin = 8): View {
  if (cw <= 0 || ch <= 0 || w <= 0 || h <= 0) return IDENTITY;
  const k = clampK(Math.min((w - 2 * margin) / cw, (h - 2 * margin) / ch));
  return { k, x: (w - cw * k) / 2, y: (h - ch * k) / 2 };
}

export const pct = (v: View) => `${Math.round(v.k * 100)}%`;
