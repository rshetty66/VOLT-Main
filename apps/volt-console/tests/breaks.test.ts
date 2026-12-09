/**
 * The break inventory reader, exercised without a warehouse.
 *
 * What matters: a missing table is a stated absence that names the notebook, not an empty result that
 * reads as "no breaks"; the close day comes from the category by the same rule that places the
 * inventory; the rate is a rate of the value compared rather than a bare count; and the drawn rows are
 * labelled SYNTHETIC with the split between the book's own quarter and the derived ones.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setTransport } from "../server/warehouse.js";
import { breakRows, breakView, clearBreakCache } from "../server/breaks.js";

type Row = Record<string, unknown>;

const configure = () => {
  process.env.DATABRICKS_HOST = "https://dbc-1234.cloud.databricks.com";
  process.env.DATABRICKS_TOKEN = "dapi-not-a-real-token";
  process.env.DATABRICKS_WAREHOUSE_ID = "warehouse-id";
};

const answer = (rows: Row[]) => {
  const columns = rows.length > 0 ? Object.keys(rows[0]) : ["n"];
  return {
    status: 200,
    json: {
      status: { state: "SUCCEEDED" },
      manifest: { schema: { columns: columns.map((name) => ({ name })) } },
      result: { data_array: rows.map((row) => columns.map((name) => row[name] ?? null)) },
    },
  };
};

const transport = (hooks: Array<[RegExp, Row[]]>) =>
  async ({ body }: { body: string }) => {
    const statement = String((JSON.parse(body) as { statement?: string }).statement ?? "");
    for (const [pattern, rows] of hooks) if (pattern.test(statement)) return answer(rows);
    return answer([]);
  };

describe("breakView", () => {
  beforeEach(() => {
    configure();
    clearBreakCache();
  });

  afterEach(() => {
    setTransport(null);
    clearBreakCache();
  });

  it("names the table and the notebook when the inventory has not been built", async () => {
    setTransport(async () => ({ status: 200, json: { status: { state: "FAILED", error: { message: "TABLE_OR_VIEW_NOT_FOUND: workspace.registry_close.fact_recon_break" } } } }));
    const view = await breakView();
    expect(view.available).toBe(false);
    expect(view.missing?.table).toContain("fact_recon_break");
    expect(view.missing?.notebook).toContain("16_build_recon_breaks");
    expect(view.note).toContain("has not been built");
    // nothing is drawn, so nothing can be read as zero
    expect(view.byCloseDay).toEqual([]);
    expect(view.totals.open).toBe(0);
  });

  it("treats an empty table as a stated absence, not as 'no breaks'", async () => {
    setTransport(transport([[/SELECT count\(\*\) AS breaks/, [{ breaks: "0" }]]]));
    const view = await breakView();
    expect(view.available).toBe(false);
    expect(view.missing?.detail).toContain("holds no row");
  });

  it("places a break on the close day its category belongs to", async () => {
    setTransport(
      transport([
        [/SELECT count\(\*\) AS breaks/, [{ breaks: "96" }]],
        [/max\(quarter\) AS as_of/, [{ as_of: "2026-Q1", basis: "SYNTHETIC", generator: "16_build_recon_breaks.py", seed: "20261208" }]],
        [/GROUP BY 1, 2/, [
          { tower: "Record to Report", quarter: "2026-Q1", breaks: "12", open_breaks: "7", open_value: "2602.03", compared: "100000.00", break_value: "14.00" },
          { tower: "Record to Report", quarter: "2025-Q4", breaks: "12", open_breaks: "1", open_value: "21.22", compared: "90000.00", break_value: "9.00" },
        ]],
        [/anchor_basis/, [{ anchor_basis: "BOOK", n: "12" }, { anchor_basis: "DERIVED", n: "84" }]],
        [/GROUP BY 1$/, [
          { category: "Recalculation", breaks: "40", open_breaks: "4", open_value: "400.00", compared: "50000.00", break_value: "5.00" },
          { category: "Report and disclosure tie-out", breaks: "56", open_breaks: "3", open_value: "200.00", compared: "50000.00", break_value: "4.00" },
        ]],
        [/age_days <= 5/, [{ bucket: "0-5", open_breaks: "7", open_value: "2602.03" }]],
      ]),
    );

    const view = await breakView();
    expect(view.available).toBe(true);
    expect(view.basis).toBe("SYNTHETIC");
    expect(view.seed).toBe(20261208);
    // the rule places Recalculation on BD2 and report/disclosure tie-out on BD6
    expect(view.byCloseDay.map((day) => day.day)).toEqual(["BD2", "BD6"]);
    expect(view.byCloseDay.map((day) => day.open)).toEqual([4, 3]);
    expect(view.byCloseDay[0].label).toContain("Business day");
    // a rate is basis points of the value compared, aggregated rather than averaged:
    // (14 + 9) / (100,000 + 90,000) x 10,000 = 1.21 bp
    expect(view.byTower[0].rateBp).toBeCloseTo(1.21, 2);
    expect(view.byTower[0].quarters.map((quarter) => quarter.quarter)).toEqual(["2025-Q4", "2026-Q1"]);
    expect(view.anchorBasis).toEqual({ book: 12, derived: 84 });
    // the ageing buckets are always present, so a missing bucket is a zero with a name
    expect(view.byAgeing.map((bucket) => bucket.bucket)).toEqual(["0-5", "6-30", "31-90", ">90"]);
  });
});

describe("breakRows", () => {
  beforeEach(() => {
    configure();
    clearBreakCache();
  });

  afterEach(() => {
    setTransport(null);
    clearBreakCache();
  });

  it("returns the rows behind a filter and how many the filter holds", async () => {
    setTransport(
      transport([
        [/count\(\*\) AS n/, [{ n: "40" }]],
        [/FROM \S+fact_recon_break/, [
          {
            break_id: "BRK-2026Q1-00001",
            quarter: "2026-Q1",
            l1_process: "Record to Report",
            category: "Recalculation",
            pattern: "RCALC",
            status: "OPEN",
            opened_date: "2026-03-04",
            cleared_date: null,
            age_days: "302",
            compared_value: "1000.00",
            break_value: "0.14",
            break_rate_bp: "1.4",
            owner: "Financial Reporting (Corporate Controller)",
            root_cause: "Timing: posted in the book before the subledger cut",
          },
        ]],
      ]),
    );

    const result = await breakRows({ closeDay: "BD6" });
    expect(result.total).toBe(40);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].aged).toBe(">90");
    expect(result.rows[0].rateBp).toBe(1.4);
  });

  it("sends no statement when the close day matches no category", async () => {
    let calls = 0;
    setTransport(async () => {
      calls += 1;
      return answer([]);
    });
    const result = await breakRows({ closeDay: "BD9" });
    expect(result.rows).toEqual([]);
    expect(calls).toBe(0);
  });
});
