/** Schema map, snapshot first (Rakesh 2026-12-12): stored rows draw the map; a live failure is worded, not raw. */
import { describe, expect, it } from "vitest";
import { quoteIdent, snapshotSchemaMap } from "../server/schemaMap";
import { apiReason } from "../server/warehouse";
import { liveFailure } from "../src/components/FimSchemaMap";

describe("snapshotSchemaMap", () => {
  it("is null when the snapshot stored no tables", () => {
    expect(snapshotSchemaMap("workspace", "2026-12-11 18:55", undefined)).toBeNull();
    expect(snapshotSchemaMap("workspace", "2026-12-11 18:55", { columns: [], counts: [], edges: [] })).toBeNull();
  });
  it("builds the same map as a live read, marked snapshot with its date", () => {
    const map = snapshotSchemaMap("workspace", "2026-12-11 18:55", {
      columns: [
        { table_schema: "registry", table_name: "dim_product", column_name: "prd_id", data_type: "STRING" },
        { table_schema: "registry_r2r", table_name: "journal_entry_line", column_name: "prd_id", data_type: "STRING" },
      ],
      counts: [{ table_schema: "registry", table_name: "dim_product", n: 9 }],
      edges: [{ source: "workspace.registry.dim_product", target: "workspace.registry_r2r.journal_entry_line" }],
    });
    expect(map?.mode).toBe("snapshot");
    expect(map?.generated).toBe("2026-12-11 18:55");
    expect(map?.tables).toHaveLength(2);
    expect(map?.joins.length).toBeGreaterThan(0);
  });
});

describe("live read helpers", () => {
  it("quotes the catalog so a name with a hyphen still parses", () => {
    expect(quoteIdent("dev-finance")).toBe("`dev-finance`");
    expect(quoteIdent("a`b")).toBe("`a``b`");
  });
  it("reads the Statement Execution API's reason from an error body", () => {
    expect(apiReason({ error_code: "BAD_REQUEST", message: "bad  wait_timeout" })).toBe(" (BAD_REQUEST: bad wait_timeout)");
    expect(apiReason(null)).toBe("");
    expect(apiReason({})).toBe("");
  });
  it("words a failed live read for the screen and keeps the warehouse's reason as detail", () => {
    const f = liveFailure(new Error("/api/finance/schema?live=1: 424 (Unity Catalog did not answer: the warehouse refused the statement: HTTP 400 (BAD_REQUEST: x))"));
    expect(f.title).toBe("Couldn't read the tables live from Unity Catalog.");
    expect(f.title).not.toMatch(/424|api/);
    expect(f.detail).toBe("the warehouse refused the statement: HTTP 400 (BAD_REQUEST: x)");
  });
});
