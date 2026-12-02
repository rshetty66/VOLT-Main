import { describe, expect, it } from "vitest";
import { analyticsReport, correlation, maxDrawdown, monthlyReturns } from "../server/quantAnalytics";

const periods = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];

describe("monthlyReturns", () => {
  it("computes each month's growth over the previous one", () => {
    const r = monthlyReturns([100, 110, 99]);
    expect(r[0]).toBeCloseTo(0.1, 12);
    expect(r[1]).toBeCloseTo(-0.1, 12);
  });

  it("returns 0 where the previous balance is 0, instead of dividing by zero", () => {
    expect(monthlyReturns([0, 100, 150])).toEqual([0, 0.5]);
  });
});

describe("maxDrawdown", () => {
  it("finds the largest peak-to-trough fall and its months", () => {
    const dd = maxDrawdown([100, 120, 90, 95, 130], periods.slice(0, 5));
    expect(dd.drawdown).toBeCloseTo(0.25);
    expect(dd.peak).toBe("2026-02");
    expect(dd.trough).toBe("2026-03");
  });

  it("reports no drawdown when the series only rises", () => {
    const dd = maxDrawdown([100, 110, 120], periods.slice(0, 3));
    expect(dd.drawdown).toBe(0);
    expect(dd.peak).toBeNull();
    expect(dd.trough).toBeNull();
  });
});

describe("correlation", () => {
  it("gives 1 for a series against itself and null under three points", () => {
    const a = [0.01, 0.02, -0.01, 0.03];
    expect(correlation(a, a)).toBeCloseTo(1);
    expect(correlation([0.1, 0.2], [0.1, 0.2])).toBeNull();
  });

  it("is null for a flat series", () => {
    expect(correlation([1, 1, 1, 1], [0.01, 0.02, 0.03, 0.04])).toBeNull();
  });
});

describe("analyticsReport", () => {
  // MORT grows steadily; CARD shrinks then recovers; TD is flat (zero-volatility edge case).
  const series = [
    { product: "MORT", balances: [100e6, 102e6, 104e6, 106e6, 108e6, 110e6] },
    { product: "CARD", balances: [50e6, 45e6, 40e6, 44e6, 48e6, 52e6] },
    { product: "TD", balances: [30e6, 30e6, 30e6, 30e6, 30e6, 30e6] },
  ];
  const report = analyticsReport(series, periods);

  it("computes each book's share of the latest total and the concentration", () => {
    const mort = report.books.find((b) => b.product === "MORT")!;
    expect(mort.share).toBeCloseTo(110 / 192, 5);
    expect(report.hhi).toBeGreaterThan(0.4);
    expect(report.hhi).toBeLessThan(0.5);
  });

  it("carries performance, risk and trend metrics per book", () => {
    const mort = report.books.find((b) => b.product === "MORT")!;
    expect(mort.annualisedReturn).not.toBeNull();
    expect(mort.annualisedVol).toBeCloseTo(0, 1); // 2% every month: no dispersion
    expect(mort.sharpe).toBeGreaterThan(2); // steady growth, almost no vol
    expect(mort.maxDrawdown).toBe(0);
    expect(mort.sma3).toBe((106e6 + 108e6 + 110e6) / 3);
    expect(mort.momentum3).toBeCloseTo(110 / 104 - 1, 5);
    expect(mort.monthlyReturns).toHaveLength(5);
  });

  it("marks the drawdown with its peak and trough months", () => {
    const card = report.books.find((b) => b.product === "CARD")!;
    expect(card.maxDrawdown).toBeCloseTo(0.2);
    expect(card.drawdownPeak).toBe("2026-01");
    expect(card.drawdownTrough).toBe("2026-03");
  });

  it("correlates every pair of books and drops the flat series to null", () => {
    const pairs = report.correlations.map((c) => `${c.a}/${c.b}`).sort();
    expect(pairs.sort()).toEqual(["CARD/TD", "MORT/CARD", "MORT/TD"]);
    const cardTd = report.correlations.find((c) => c.a === "CARD" && c.b === "TD")!;
    expect(cardTd.r).toBeNull(); // TD's returns are all 0
  });

  it("drops series whose length does not match the periods", () => {
    const short = analyticsReport([...series, { product: "BAD", balances: [1, 2] }], periods);
    expect(short.books.map((b) => b.product)).not.toContain("BAD");
  });
});
