/** Schema map v16: one-table join explorer helpers and the key links the server adds. */
import { describe, expect, it } from "vitest";
import { buildSchemaMap } from "../server/schemaMap";
import { defaultFocus, findPath, joinSql, neighbours, questions, sayLink, shared, type XJoin, type XTable } from "../shared/schemaExplorer";

const t = (schema: string, table: string, cols: string[]): XTable => ({ schema, table, columns: cols.map((name) => ({ name, type: "string" })), total_columns: cols.length });
const tables = [
  t("r2r", "journal_entry", ["journal_entry_id", "entry_date"]),
  t("r2r", "journal_entry_line", ["journal_entry_line_id", "journal_entry_id", "gl_account_id", "amount"]),
  t("r2r", "gl_account", ["gl_account_id", "name"]),
  t("r2r", "trial_balance", ["gl_account_id", "balance"]),
  t("fx", "fact_exchange_rate", ["currency_code", "rate"]),
];
const joins: XJoin[] = [
  { from: "r2r.journal_entry", to: "r2r.journal_entry_line", on: ["journal_entry_id"], kind: "lineage" },
  { from: "r2r.gl_account", to: "r2r.journal_entry_line", on: ["gl_account_id"], kind: "key" },
  { from: "r2r.journal_entry_line", to: "r2r.trial_balance", on: ["gl_account_id"], kind: "lineage" },
];

describe("join explorer helpers", () => {
  it("opens on the most connected table and splits its links into reads and builds", () => {
    expect(defaultFocus(tables, joins)).toBe("r2r.journal_entry_line");
    const n = neighbours("r2r.journal_entry_line", joins);
    expect(n.reads.map((j) => j.from)).toEqual(["r2r.journal_entry", "r2r.gl_account"]);
    expect(n.builds.map((j) => j.to)).toEqual(["r2r.trial_balance"]);
  });
  it("finds the shortest chain in either direction, or none", () => {
    expect(findPath("r2r.journal_entry", "r2r.trial_balance", joins)).toEqual(["r2r.journal_entry", "r2r.journal_entry_line", "r2r.trial_balance"]);
    expect(findPath("r2r.gl_account", "r2r.journal_entry", joins)).toHaveLength(3);
    expect(findPath("r2r.journal_entry", "fx.fact_exchange_rate", joins)).toEqual([]);
  });
  it("offers only questions whose table exists", () => {
    const qs = questions(tables, joins).map((x) => x.q);
    expect(qs).toContain("What feeds the trial balance?");
    expect(qs).not.toContain("Which tables does the close read?");
  });
  it("writes the JOIN for a link and says when there is no shared key", () => {
    expect(joinSql(joins[0], "workspace")).toContain("ON b.journal_entry_id = a.journal_entry_id");
    expect(joinSql({ from: "a.x", to: "a.y", on: [] }, "workspace")).toContain("no shared key column");
    expect(sayLink(joins[1])).toBe("journal_entry_line carries gl_account's key. Join on gl_account_id.");
    expect(shared(tables[1], tables[2]).map((c) => c.name)).toEqual(["gl_account_id"]);
  });
});

describe("server key links", () => {
  const row = (s: string, tb: string, c: string) => ({ table_schema: s, table_name: tb, column_name: c, data_type: "STRING" });
  it("links a table that carries another table's id, only where lineage has no edge", () => {
    const map = buildSchemaMap(
      "workspace",
      [row("r", "dim_currency", "currency_id"), row("r", "fact_rate", "currency_id"), row("r", "gl_account", "gl_account_id"), row("r", "journal_line", "gl_account_id")],
      [],
      [{ source: "workspace.r.gl_account", target: "workspace.r.journal_line" }],
    );
    expect(map.joins).toEqual([
      { from: "r.gl_account", to: "r.journal_line", on: ["gl_account_id"], kind: "lineage" },
      { from: "r.dim_currency", to: "r.fact_rate", on: ["currency_id"], kind: "key" },
    ]);
  });
});

describe("table drill reads rows only from finance-model tables", () => {
  it("builds a quoted, paged read for a registry table and refuses anything else", async () => {
    const { sampleStatement } = await import("../server/schemaMap");
    expect(sampleStatement("workspace", "registry_r2r.journal_entry", 16)).toBe("SELECT * FROM `workspace`.`registry_r2r`.`journal_entry` LIMIT 9 OFFSET 16");
    expect(sampleStatement("workspace", "registry.x", -5)).toContain("OFFSET 0");
    for (const bad of ["other.t", "registry.t; DROP TABLE x", "registry.ops_audit", "registry", "registry.t`--"]) expect(sampleStatement("workspace", bad, 0)).toBeNull();
  });
});
