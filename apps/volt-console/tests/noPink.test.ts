/** RULE (Rakesh, 2026-11-27 and 2026-12-09): no pink, magenta or fuchsia anywhere in VOLT. Scans every source colour. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const hue = (hex: string): { h: number; spread: number } => {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  if (!d) return { h: 0, spread: 0 };
  let h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  return { h, spread: d };
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|css)$/.test(f) ? [p] : [];
  });
}

describe("no pink anywhere", () => {
  it("has no pink, magenta or fuchsia colour in src or shared", () => {
    const bad: string[] = [];
    for (const f of [...files(join(__dirname, "../src")), ...files(join(__dirname, "../shared"))]) {
      for (const m of readFileSync(f, "utf8").matchAll(/#([0-9a-fA-F]{6})\b/g)) {
        const { h, spread } = hue(m[1]);
        if (spread >= 0.2 && h >= 290 && h <= 345) bad.push(`${f.split("volt-console/")[1]} ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
