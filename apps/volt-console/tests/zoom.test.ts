import { describe, expect, it } from "vitest";
import { IDENTITY, MAX_K, MIN_K, clampK, fit, step, wheelFactor, zoomAt } from "../shared/zoom";

describe("diagram zoom maths", () => {
  it("keeps the point under the pointer fixed", () => {
    const v = zoomAt(IDENTITY, 2, 100, 50);
    // content point (100,50) maps to screen (100,50) before and after
    expect(100 * v.k + v.x).toBeCloseTo(100);
    expect(50 * v.k + v.y).toBeCloseTo(50);
  });
  it("clamps scale between the limits", () => {
    expect(clampK(10)).toBe(MAX_K);
    expect(clampK(0.01)).toBe(MIN_K);
  });
  it("steps in and out about the centre and returns to 1", () => {
    const a = step(IDENTITY, 1, 400, 200);
    expect(a.k).toBeCloseTo(1.25);
    const b = step(a, -1, 400, 200);
    expect(b.k).toBeCloseTo(1);
    expect(b.x).toBeCloseTo(0);
  });
  it("wheel up zooms in, wheel down zooms out", () => {
    expect(wheelFactor(-100)).toBeGreaterThan(1);
    expect(wheelFactor(100)).toBeLessThan(1);
  });
  it("fits wide content and centres it", () => {
    const v = fit(1600, 400, 816, 416, 8);
    expect(v.k).toBeCloseTo(0.5);
    expect(v.x).toBeCloseTo(8);
    expect(v.y).toBeCloseTo(108);
  });
});
