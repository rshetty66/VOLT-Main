import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertReadonly, bigqueryEnabled, setBqFetchForTests } from "../server/bigquery";
import { bigqueryTool } from "../server/bigqueryTools";

const queryResp = (rows: unknown[][], columns: string[]) => ({
  status: 200,
  json: {
    jobComplete: true,
    totalRows: String(rows.length),
    schema: { fields: columns.map((name) => ({ name, type: "STRING" })) },
    rows: rows.map((r) => ({ f: r.map((v) => ({ v })) })),
  },
});

describe("BigQuery console tools", () => {
  beforeEach(() => {
    vi.stubEnv("VOLT_BIGQUERY", "on");
    vi.stubEnv("BIGQUERY_PROJECT_ID", "volt-demo");
    vi.stubEnv("BIGQUERY_ACCESS_TOKEN", "token-123");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    setBqFetchForTests(null);
  });

  it("is off without the flag, project or token, and the tools say so instead of running", async () => {
    vi.stubEnv("VOLT_BIGQUERY", "");
    expect(bigqueryEnabled()).toBe(false);
    const r = await bigqueryTool("bigquery_query", { sql: "SELECT 1" });
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("VOLT_BIGQUERY=on");
  });

  it("read-only guard: single SELECT/WITH only, no writes, DDL or stacked statements", () => {
    expect(assertReadonly("SELECT a FROM t;")).toBe("SELECT a FROM t");
    expect(assertReadonly("  -- comment\nWITH x AS (SELECT 1 AS a) SELECT * FROM x")).toContain("WITH x AS");
    for (const bad of [
      "INSERT INTO t VALUES (1)",
      "UPDATE t SET a = 1",
      "DELETE FROM t",
      "DROP TABLE t",
      "CREATE TABLE t (a INT64)",
      "SELECT 1; DROP TABLE t",
      "SELECT * FROM t; SELECT 2",
      "MERGE INTO t USING s ON true WHEN MATCHED THEN DELETE",
      "",
    ]) {
      expect(() => assertReadonly(bad), bad).toThrow();
    }
  });

  it("bigquery_query runs the SELECT through the REST endpoint with a row cap and returns rows", async () => {
    const calls: { url: string; body?: string }[] = [];
    setBqFetchForTests(async (url, init) => {
      calls.push({ url, body: init?.body });
      return queryResp([["2026-01", "100"], ["2026-02", "120"]], ["period", "balance"]);
    });
    const r = await bigqueryTool("bigquery_query", { sql: "SELECT period, balance FROM fsdm.fct_gl_balance LIMIT 2", prompt: "monthly balances", limit: 50 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(calls[0].url).toContain("/projects/volt-demo/queries");
    expect(JSON.parse(calls[0].body!).maxResults).toBe(50);
    expect(JSON.parse(calls[0].body!).query).toContain("SELECT period");
    expect(r.data).toMatchObject({ columns: ["period", "balance"], totalRows: 2, returned: 2 });
    expect(r.summary).toContain("monthly balances");
  });

  it("bigquery_query refuses a write statement before any network call", async () => {
    let called = false;
    setBqFetchForTests(async () => {
      called = true;
      return queryResp([], []);
    });
    const r = await bigqueryTool("bigquery_query", { sql: "DELETE FROM fsdm.fct_gl_balance" });
    expect(r.ok).toBe(false);
    expect(called).toBe(false);
    expect((r as { error: string }).error).toContain("Read-only");
  });

  it("bigquery_datasets and bigquery_schema list and describe warehouse objects", async () => {
    setBqFetchForTests(async (url) => {
      if (url.includes("/datasets?")) return { status: 200, json: { datasets: [{ datasetReference: { datasetId: "fsdm" } }, { datasetReference: { datasetId: "osfi_banks" } }] } };
      if (url.includes("/tables?")) return { status: 200, json: { tables: [{ tableReference: { tableId: "fct_gl_balance" } }] } };
      return { status: 200, json: { schema: { fields: [{ name: "n_balance", type: "NUMERIC", mode: "REQUIRED" }] }, numRows: "12345", description: "GL balances" } };
    });
    const ds = await bigqueryTool("bigquery_datasets", {});
    expect(ds.ok && (ds.data as { datasets: string[] }).datasets).toEqual(["fsdm", "osfi_banks"]);
    const schema = await bigqueryTool("bigquery_schema", { dataset: "fsdm", table: "fct_gl_balance" });
    expect(schema.ok && (schema.data as { columns: { name: string }[] }).columns[0].name).toBe("n_balance");
    const tables = await bigqueryTool("bigquery_schema", { dataset: "fsdm" });
    expect(tables.ok && (tables.data as { tables: string[] }).tables).toEqual(["fct_gl_balance"]);
  });

  it("bigquery_lineage answers provenance from the finance model's lineage flows", async () => {
    const r = await bigqueryTool("bigquery_lineage", { table: "fsdm.fct_gl_balance" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((r.data as { table: string }).table).toBe("fsdm.fct_gl_balance");
    expect(Array.isArray((r.data as { flows: unknown[] }).flows)).toBe(true);
  });

  it("surfaces BigQuery errors as a clean tool error", async () => {
    setBqFetchForTests(async () => ({ status: 403, json: { error: { message: "Access Denied: dataset fsdm: bigquery.tables.get" } } }));
    const r = await bigqueryTool("bigquery_schema", { dataset: "fsdm", table: "x" });
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain("Access Denied");
  });
});
