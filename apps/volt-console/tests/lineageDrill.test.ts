/** Data lineage drill to data (Rakesh 2026-12-10: "lineage should drill to data"): pure parts of GET /api/finance/lineage/rows. */
import { describe, expect, it } from "vitest";
import { drillStatement, isHop, isPrefer, rankDrillTables } from "../server/schemaMap";

describe("lineage hop drill", () => {
  it("knows its hops", () => {
    expect(["account", "fpr", "arc", "segment"].every(isHop)).toBe(true);
    expect(isHop("src")).toBe(false);
    expect(isHop("__proto__")).toBe(false);
  });

  it("ranks journal tables first, then facts, skips ops tables, one entry per table", () => {
    const got = rankDrillTables("account", [
      { table_schema: "registry", table_name: "dim_gl_account", column_name: "account_code" },
      { table_schema: "registry_r2r", table_name: "fact_balance", column_name: "gl_account_code" },
      { table_schema: "registry_r2r", table_name: "journal_entry_line", column_name: "ACCOUNT_CODE" },
      { table_schema: "registry_r2r", table_name: "journal_entry_line", column_name: "account" },
      { table_schema: "registry", table_name: "ops_run_log", column_name: "account_code" },
      { table_schema: "registry", table_name: "dim_other", column_name: "not_a_key" },
    ]);
    expect(got).toEqual([
      { table: "registry_r2r.journal_entry_line", column: "account_code" },
      { table: "registry_r2r.fact_balance", column: "gl_account_code" },
      { table: "registry.dim_gl_account", column: "account_code" },
    ]);
  });

  it("filters on the hop value as a quoted literal and refuses anything but plain names", () => {
    expect(drillStatement("workspace", "registry_r2r.journal_entry_line", "account_code", "210100", 0)).toBe(
      "SELECT * FROM `workspace`.`registry_r2r`.`journal_entry_line` WHERE CAST(`account_code` AS STRING) = '210100' LIMIT 9 OFFSET 0",
    );
    const evil = drillStatement("workspace", "registry.x", "segment", "x' OR '1'='1", 0)!;
    expect(evil).toContain("= 'x\\' OR \\'1\\'=\\'1'");
    expect(drillStatement("workspace", "registry.x", "a`b", "1", 0)).toBeNull();
    expect(drillStatement("workspace", "registry.x", "a; DROP", "1", 0)).toBeNull();
    expect(drillStatement("workspace", "other.x", "account_code", "1", 0)).toBeNull();
    expect(drillStatement("workspace", "registry.x", "account_code", "", 0)).toBeNull();
    expect(drillStatement("workspace", "registry.x", "account_code", "x".repeat(201), 0)).toBeNull();
  });
});

describe("ledger design drill (2026-12-12): one product's journals or instruments, optionally one rule", () => {
  const cols = [
    { table_schema: "registry_r2r", table_name: "journal_entry_line", column_name: "product_code" },
    { table_schema: "registry", table_name: "fact_instrument", column_name: "prd_id" },
    { table_schema: "registry", table_name: "fact_event", column_name: "prd_id" },
  ];
  it("drills by product and puts the preferred table first", () => {
    expect(isHop("product")).toBe(true);
    expect(rankDrillTables("product", cols)[0]).toEqual({ table: "registry_r2r.journal_entry_line", column: "product_code" });
    expect(rankDrillTables("product", cols, "instrument")[0]).toEqual({ table: "registry.fact_instrument", column: "prd_id" });
    expect(isPrefer("instrument") && isPrefer("journal") && !isPrefer("x")).toBe(true);
  });
  it("narrows to a rule with a second quoted filter, refusing unsafe names or values", () => {
    expect(drillStatement("workspace", "registry.fact_event", "prd_id", "PRD-05", 8, { column: "fpr_id", value: "FPR-A013" })).toBe(
      "SELECT * FROM `workspace`.`registry`.`fact_event` WHERE CAST(`prd_id` AS STRING) = 'PRD-05' AND CAST(`fpr_id` AS STRING) = 'FPR-A013' LIMIT 9 OFFSET 8",
    );
    expect(drillStatement("workspace", "registry.fact_event", "prd_id", "PRD-05", 0, { column: "fpr`id", value: "x" })).toBeNull();
    expect(drillStatement("workspace", "registry.fact_event", "prd_id", "PRD-05", 0, { column: "fpr_id", value: "" })).toBeNull();
    expect(drillStatement("workspace", "registry.fact_event", "prd_id", "PRD-05", 0, { column: "fpr_id", value: "a' OR '1'='1" })).toContain("= 'a\\' OR \\'1\\'=\\'1'");
  });
});
