/**
 * The row-shape contract behind "Catalog 'undefined' was not found".
 *
 * `GET /api/warehouse/statement` returns rows as objects keyed by column. The Datasets tab read them
 * positionally, so `String(row[0])` was the string "undefined", that became the selected catalog, and
 * the next statement asked Databricks for `undefined.<schema>.<table>`. These tests pin both halves of
 * the repair: rows are read by the columns the warehouse names, and a qualified name with a missing
 * part is refused rather than assembled.
 */
import { describe, expect, it } from "vitest";
import { cellsOf, columnValues, qualified } from "../src/datasetRows";

describe("cellsOf", () => {
  it("reads keyed rows in the order the warehouse named the columns", () => {
    const result = { columns: ["catalog", "comment"], rows: [{ comment: "main", catalog: "workspace" }] };
    expect(cellsOf(result)).toEqual([["workspace", "main"]]);
  });

  it("reads positional rows unchanged, so either shape works", () => {
    expect(cellsOf({ columns: ["a", "b"], rows: [["x", 2]] })).toEqual([["x", 2]]);
  });

  it("gives null for a column a row does not carry, never the string undefined", () => {
    expect(cellsOf({ columns: ["a", "b"], rows: [{ a: "x" }] })).toEqual([["x", null]]);
  });

  it("keeps a zero and a false instead of treating them as absent", () => {
    expect(cellsOf({ columns: ["n", "flag"], rows: [{ n: 0, flag: false }] })).toEqual([[0, "false"]]);
  });
});

describe("columnValues", () => {
  it("picks the named column out of a SHOW result", () => {
    const catalogs = { columns: ["catalog"], rows: [{ catalog: "workspace" }, { catalog: "system" }] };
    expect(columnValues(catalogs, ["catalog", "catalog_name"])).toEqual(["workspace", "system"]);
  });

  it("finds a table name by the column the engine uses", () => {
    const tables = { columns: ["database", "tableName", "isTemporary"], rows: [{ database: "registry", tableName: "fact_event", isTemporary: "false" }] };
    expect(columnValues(tables, ["tableName", "table_name"])).toEqual(["fact_event"]);
  });

  it("falls back to the first column rather than returning nothing", () => {
    expect(columnValues({ columns: ["namespace"], rows: [{ namespace: "registry" }] }, ["databaseName"])).toEqual(["registry"]);
  });

  it("drops blanks and nulls, so a name list never holds an empty identifier", () => {
    expect(columnValues({ columns: ["catalog"], rows: [{ catalog: null }, { catalog: "" }, { catalog: "real" }] }, ["catalog"])).toEqual(["real"]);
  });
});

describe("qualified", () => {
  it("builds the name when every part is present", () => {
    expect(qualified("workspace", "registry", "fact_event")).toBe("workspace.registry.fact_event");
    expect(qualified("workspace", "registry")).toBe("workspace.registry");
  });

  it("refuses a missing part, which is what produced the undefined catalog", () => {
    expect(qualified(undefined, "registry", "fact_event")).toBeNull();
    expect(qualified("workspace", "", "fact_event")).toBeNull();
    expect(qualified("workspace", null)).toBeNull();
  });

  it("refuses the strings undefined and null, not just an absent value", () => {
    // the exact fault: a value that arrived as the string "undefined" and then became a catalog name
    expect(qualified("undefined", "registry", "fact_event")).toBeNull();
    expect(qualified("workspace", "registry", "null")).toBeNull();
  });

  it("trims what a user typed, and still refuses an empty result", () => {
    expect(qualified(" workspace ", " registry ")).toBe("workspace.registry");
    expect(qualified("   ", "registry")).toBeNull();
  });
});
