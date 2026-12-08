import express from "express";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import {
  activitySnapshot,
  ageBucket,
  ageing,
  exposureByCloseDay,
  isOpen,
  portfolioQuarters,
  processActivityRouter,
  quarterComparatives,
  varianceComparatives,
} from "../server/processActivity";

const snapshot = activitySnapshot()!;

describe("the activity snapshot", () => {
  it("is present, synthetic, and says so", () => {
    expect(snapshot).toBeTruthy();
    expect(snapshot.synthetic).toBe(true);
    expect(snapshot.seed).toBeGreaterThan(0);
    expect(snapshot.note.length).toBeGreaterThan(80);
    expect(snapshot.currency).toBe("CAD");
  });

  it("covers the inventory's own towers and quarters", () => {
    expect(snapshot.towers.length).toBe(12);
    expect(snapshot.periods).toEqual([
      "2025-Q1",
      "2025-Q2",
      "2025-Q3",
      "2025-Q4",
      "2026-Q1",
      "2026-Q2",
      "2026-Q3",
      "2026-Q4",
    ]);
    for (const tower of snapshot.towers) expect(tower.quarters.length).toBe(8);
  });

  it("gives every break a rail to its reconciliation", () => {
    for (const row of snapshot.breaks) {
      expect(row.rec_id).toMatch(/^REC-/);
      expect(row.difference).toBe(Math.abs(row.amount_a - row.amount_b));
      expect(row.difference).toBeGreaterThan(0);
      expect(row.age_days).toBeGreaterThanOrEqual(0);
      expect(["open", "cleared", "escalated"]).toContain(row.status);
      expect(["timing", "adjustment required", "investigate"]).toContain(row.classification);
    }
  });
});

describe("the arithmetic the screens rely on", () => {
  it("adds a period's break lines back to its tower totals, to the dollar", () => {
    for (const period of snapshot.line_level_periods) {
      for (const tower of snapshot.towers) {
        const quarter = tower.quarters.find((row) => row.period === period)!;
        const fromLines = snapshot.breaks
          .filter((row) => row.period === period && row.tower_code === tower.code)
          .reduce((sum, row) => sum + row.difference, 0);
        expect(fromLines).toBe(quarter.break_value);
        const fromCount = snapshot.breaks.filter(
          (row) => row.period === period && row.tower_code === tower.code,
        ).length;
        expect(fromCount).toBe(quarter.break_count);
      }
    }
  });

  it("partitions open exposure across the ageing buckets with nothing lost", () => {
    const buckets = ageing(snapshot.breaks);
    expect(buckets.map((row) => row.bucket)).toEqual(["0-30", "31-60", "61-90", "90+"]);
    const open = snapshot.breaks.filter(isOpen);
    expect(buckets.reduce((sum, row) => sum + row.count, 0)).toBe(open.length);
    expect(buckets.reduce((sum, row) => sum + row.exposure, 0)).toBe(
      open.reduce((sum, row) => sum + row.difference, 0),
    );
    const shares = buckets.reduce((sum, row) => sum + row.share, 0);
    expect(Math.abs(shares - 1)).toBeLessThan(1e-9);
  });

  it("carries items in every bucket, so ageing means something", () => {
    for (const row of ageing(snapshot.breaks)) expect(row.count).toBeGreaterThan(0);
  });

  it("places exposure on a close day for every open break", () => {
    const byDay = exposureByCloseDay(snapshot);
    const open = snapshot.breaks.filter(isOpen);
    expect(byDay.reduce((sum, row) => sum + row.count, 0)).toBe(open.length);
    expect(byDay.reduce((sum, row) => sum + row.exposure, 0)).toBe(
      open.reduce((sum, row) => sum + row.difference, 0),
    );
    for (const row of byDay) expect(row.stage).toMatch(/^BD\d$/);
  });
});

describe("ageBucket", () => {
  it("puts each age in one bucket and no other", () => {
    expect(ageBucket(0)).toBe("0-30");
    expect(ageBucket(30)).toBe("0-30");
    expect(ageBucket(31)).toBe("31-60");
    expect(ageBucket(60)).toBe("31-60");
    expect(ageBucket(61)).toBe("61-90");
    expect(ageBucket(90)).toBe("61-90");
    expect(ageBucket(91)).toBe("90+");
  });
});

describe("quarterComparatives", () => {
  const rows = quarterComparatives(portfolioQuarters(snapshot));

  it("computes quarter on quarter from the previous quarter and nothing else", () => {
    expect(rows[0].qoq_value).toBeNull();
    const index = 3;
    const qoq = (rows[index].value_compared - rows[index - 1].value_compared) / rows[index - 1].value_compared;
    expect(rows[index].qoq_value).toBeCloseTo(qoq, 12);
  });

  it("computes year on year from four quarters back", () => {
    expect(rows[3].yoy_value).toBeNull();
    expect(rows[4].yoy_value).not.toBeNull();
    const yoy = (rows[4].value_compared - rows[0].value_compared) / rows[0].value_compared;
    expect(rows[4].yoy_value).toBeCloseTo(yoy, 12);
  });

  it("reports a null comparative rather than a fake zero where there is no prior period", () => {
    expect(rows[0].qoq_break_value).toBeNull();
    expect(rows[1].yoy_break_count).toBeNull();
  });

  it("adds the towers up to the portfolio for every quarter", () => {
    for (const [index, period] of snapshot.periods.entries()) {
      const fromTowers = snapshot.towers.reduce(
        (sum, tower) => sum + (tower.quarters.find((row) => row.period === period)?.value_compared ?? 0),
        0,
      );
      expect(rows[index].value_compared).toBe(fromTowers);
    }
  });

  it("states a break rate in basis points of value compared", () => {
    for (const row of rows) {
      expect(row.break_rate).not.toBeNull();
      expect(row.break_rate!).toBeGreaterThan(0);
      expect(row.break_rate!).toBeLessThan(0.02);
    }
  });
});

describe("varianceComparatives", () => {
  const rows = varianceComparatives(snapshot.variance_cases);

  it("gives every case a quarter and a year to compare against", () => {
    expect(rows.length).toBe(135);
    for (const row of rows) {
      expect(row.prior_quarter).toBeGreaterThan(0);
      expect(row.prior_year).toBeGreaterThan(0);
      expect(row.qoq).not.toBeNull();
      expect(row.yoy).not.toBeNull();
      expect(row.drivers.length).toBe(3);
      expect(new Set(row.drivers).size).toBe(3);
    }
  });

  it("flags a movement outside the explanation band and leaves the rest alone", () => {
    for (const row of rows) {
      const outside = Math.abs(row.yoy!) > 0.1 || Math.abs(row.qoq!) > 0.05;
      expect(row.needs_explanation).toBe(outside);
    }
    expect(rows.some((row) => row.needs_explanation)).toBe(true);
    expect(rows.some((row) => !row.needs_explanation)).toBe(true);
  });
});

describe("process activity routes", () => {
  const withServer = async (run: (base: string) => Promise<void>) => {
    const app = express();
    app.use("/api/process-activity", processActivityRouter());
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    try {
      await run(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };

  it("serves a summary whose totals agree with the ageing it reports", async () => {
    await withServer(async (base) => {
      const body = await (await fetch(`${base}/api/process-activity/summary`)).json();
      expect(body.synthetic).toBe(true);
      expect(body.totals.breaks).toBe(snapshot.breaks.length);
      expect(body.totals.recon_periods).toBeGreaterThan(0);
      expect(body.totals.reconciliations_raising).toBeLessThanOrEqual(321);
      expect(body.totals.open_exposure).toBe(body.ageing.reduce((n: number, row: { exposure: number }) => n + row.exposure, 0));
      expect(body.byTower.length).toBe(12);
      expect(body.exposureByCloseDay.length).toBeGreaterThan(0);
      expect(body.classifications.reduce((n: number, row: { count: number }) => n + row.count, 0)).toBe(
        body.totals.open_breaks,
      );
    });
  });

  it("filters breaks and keeps the sort worth reading", async () => {
    await withServer(async (base) => {
      const all = await (await fetch(`${base}/api/process-activity/breaks?limit=906`)).json();
      expect(all.total).toBe(snapshot.breaks.length);
      const first = all.rows[0];
      expect(first.difference).toBeGreaterThanOrEqual(all.rows[1].difference);

      const tower = await (await fetch(`${base}/api/process-activity/breaks?tower=TRE&limit=906`)).json();
      expect(tower.total).toBeLessThan(all.total);
      for (const row of tower.rows) expect(row.tower_code).toBe("TRE");

      const bucket = await (await fetch(`${base}/api/process-activity/breaks?bucket=90%2B&limit=906`)).json();
      for (const row of bucket.rows) expect(row.age_days).toBeGreaterThan(90);
      expect(bucket.total).toBeGreaterThan(0);

      const open = await (await fetch(`${base}/api/process-activity/breaks?status=open&limit=906`)).json();
      for (const row of open.rows) expect(row.status).not.toBe("cleared");
    });
  });

  it("serves comparatives for the portfolio and for one tower", async () => {
    await withServer(async (base) => {
      const all = await (await fetch(`${base}/api/process-activity/comparatives`)).json();
      expect(all.tower).toBe("ALL");
      expect(all.rows.length).toBe(8);
      expect(all.rows[0].qoq_value).toBeNull();

      const one = await (await fetch(`${base}/api/process-activity/comparatives?tower=R2R`)).json();
      expect(one.tower).toBe("R2R");
      expect(one.rows.length).toBe(8);

      const missing = await fetch(`${base}/api/process-activity/comparatives?tower=ZZZ`);
      expect(missing.status).toBe(404);
    });
  });

  it("serves variance cases with their flags", async () => {
    await withServer(async (base) => {
      const all = await (await fetch(`${base}/api/process-activity/variances`)).json();
      expect(all.total).toBe(135);
      const explain = await (await fetch(`${base}/api/process-activity/variances?flag=explain`)).json();
      expect(explain.total).toBeLessThan(all.total);
      for (const row of explain.rows) expect(row.needs_explanation).toBe(true);
    });
  });
});
