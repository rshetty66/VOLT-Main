import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { spendWindow, usageHeadline } from "../src/components/Usage";
import type { Run } from "../src/runState";

const day = 864e5;
const now = new Date(2026, 11, 11, 15).getTime();
const run = (daysAgo: number, cost: number) => ({ id: `r${daysAgo}`, prompt: "p", startedAt: now - daysAgo * day, usage: { input: 10, output: 5, cacheRead: 0, cost } }) as unknown as Run;

describe("board-ready Usage & billing (spec 2026-12-11, screen 10)", () => {
  it("builds 30 calendar days ending today, zero-filled, with total and peak from the runs", () => {
    const w = spendWindow([run(0, 1), run(5, 4), run(5, 1), run(40, 99)], now);
    expect(w.days).toHaveLength(30);
    expect(w.days[29].day).toBe("2026-12-11");
    expect(w.total).toBe(6);
    expect(w.peak).toEqual({ day: "2026-12-06", cost: 5 });
    expect(w.activeDays).toBe(2);
  });
  it("leads with a headline that carries the spend, the peak and its date", () => {
    const h = usageHeadline(spendWindow([run(5, 5)], now), 1);
    expect(h).toMatch(/^Estimated AI spend: CA\$\d+\.\d\d over 30 days, peak CA\$\d+\.\d\d on Dec 6\.$/);
    expect(usageHeadline(spendWindow([run(2, 0)], now), 1)).toBe("No estimated AI spend in the last 30 days across 1 saved run.");
    expect(usageHeadline(spendWindow([], now), 0)).toBe("No AI spend yet: no runs saved in this project.");
  });
  it("labels the axes and legends with units and shows no file paths", () => {
    const src = readFileSync(join(__dirname, "../src/components/Usage.tsx"), "utf8");
    expect(src).toContain("Y axis: estimated CA$ per day");
    expect(src).toContain('unit="tokens"');
    expect(src).not.toContain("DEVELOPER.md");
  });
});
