/** Banking > Ledger design (wireframe v13) and FIM & lineage > Schema map (wireframe v10, 2D). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { goLiveChecklist, ledgerHeadline, lobGroups, OTHER, productFlow, tiles, topAccounts } from "../shared/ledgerDesign";
import { friendlyError, NETWORK_MESSAGE } from "../src/netGuard";
import { buildSchemaMap } from "../server/schemaMap";
import { LedgerStudioView, VariantPaths } from "../src/components/LedgerDesign";

const snap = JSON.parse(readFileSync(join(__dirname, "../server/knowledge/finance/finance.json"), "utf8"));
const all = tiles(snap.coverage.rows, snap.lineage.flows);

describe("ledger design tiles", () => {
  it("has one tile for every product in the master, posting and gaps both shown", () => {
    expect(all).toHaveLength(snap.coverage.products_total);
    expect(all.filter((t) => t.posting)).toHaveLength(snap.coverage.posted);
    expect(all.filter((t) => !t.posting)).toHaveLength(snap.coverage.uninstantiated);
    expect(all.filter((t) => !t.posting).every((t) => t.lines === 0 && t.rules === 0)).toBe(true);
  });

  it("groups by line of business in master order, every product once", () => {
    const g = lobGroups(all);
    expect(g.flatMap((x) => x.tiles.map((t) => t.product)).sort()).toEqual(all.map((t) => t.product).sort());
    expect(g.map((x) => x.lob)).toEqual([...new Set(snap.coverage.rows.map((r: { lob: string }) => r.lob))]);
    expect(g.reduce((s, x) => s + x.posting, 0)).toBe(snap.coverage.posted);
  });

  it("builds a product flow whose bands add up to the product's journal lines", () => {
    const t = all.find((x) => x.posting)!;
    const f = productFlow(snap.lineage.flows, t.product, t.group, 5);
    expect(f.total).toBe(t.lines);
    expect(f.columns[1].length).toBeLessThanOrEqual(6);
    expect(f.columns[1].reduce((s, n) => s + n.value, 0)).toBe(t.lines);
    expect(f.columns[2].reduce((s, n) => s + n.value, 0)).toBe(t.lines);
    expect(f.links.filter((l) => l.from[0] === 1).reduce((s, l) => s + l.value, 0)).toBe(t.lines);
    if (f.columns[2].length === 6) expect(f.columns[2][5].name).toBe(OTHER);
    expect(topAccounts(snap.lineage.flows, t.product)[0].lines).toBeGreaterThan(0);
  });

  it("draws the board-ready page: headline, all products, the pipeline and the inspector", () => {
    const html = renderToStaticMarkup(<LedgerStudioView rows={snap.coverage.rows} flows={snap.lineage.flows} meta={{ accountsAll: 102, outside: 1 }} />);
    expect(html.match(/class="ld3-tile[ "]/g)).toHaveLength(snap.coverage.rows.length);
    const gaps = all.filter((t) => !t.posting).length;
    expect(html).toContain(ledgerHeadline(all));
    expect(html).toContain(`Gaps (${gaps})`);
    expect(html).toContain("of 102 in the chart of accounts");
    expect(html).toContain("1 journal outside lineage");
    expect(html).toContain("Product inspector");
    expect(html.match(/class="ld3-stage"/g)).toHaveLength(5);
    // The duplicate badge and the design-view note are gone; status is never colour alone.
    expect(html).not.toContain("post to the ledger</span>");
    expect(html).not.toContain("design view");
    expect(html.match(/Awaiting instruments/g) ?? []).toHaveLength(gaps);
    expect(html).not.toMatch(/#f472b6|#e879f9|pink|temenos|murex|tsys|sourced|retained|\/api\//i);
  });

  it("answers for a gap product: what is designed, what is missing, what is needed to go live", () => {
    // The live data may post every product, so build a gap tile from a real row with no instruments.
    const gap = tiles([{ ...snap.coverage.rows[0], status: "NO_INSTRUMENTS", instruments: 0, journals: 0, fim_lines: 0 }], [])[0];
    expect(gap.posting).toBe(false);
    const c = goLiveChecklist(gap);
    expect(c[0].done).toBe(true);
    expect(c.slice(1).every((x) => !x.done)).toBe(true);
    expect(goLiveChecklist(all.find((t) => t.posting)!).every((x) => x.done)).toBe(true);
    const posting = all.filter((t) => t.posting);
    expect(ledgerHeadline(posting)).toBe(`${posting.length} of ${posting.length} products post to the ledger today.`);
  });

  it("says a gap product has no journal lines instead of drawing paths, and captions the top paths", () => {
    expect(renderToStaticMarkup(<VariantPaths rows={[]} />)).toContain("No journal lines for this product yet.");
    const t = all.find((x) => x.posting)!;
    expect(renderToStaticMarkup(<VariantPaths rows={snap.lineage.flows.filter((f: { product: string }) => f.product === t.product)} />)).toMatch(/Top 6 paths = \d+% of lines; the long tail is where design risk sits\./);
  });
});

describe("friendly errors", () => {
  it("never shows a path or a status code", () => {
    expect(friendlyError(new Error("/api/finance/coverage: 403"), "Sign in to see the ledger design.")).toEqual({ kind: "auth", title: "Sign in to see the ledger design." });
    expect(friendlyError(new Error("/api/finance/coverage: 502 (warehouse said no)")).title).toBe("Couldn't reach Databricks.");
    expect(friendlyError(new Error(NETWORK_MESSAGE)).kind).toBe("down");
    expect(friendlyError(new Error("/api/x: 404")).title).not.toMatch(/api|404/);
  });
});

describe("schema map from Unity Catalog rows", () => {
  const cols = [
    { table_schema: "registry", table_name: "fact_event", column_name: "event_id", data_type: "STRING" },
    { table_schema: "registry", table_name: "fact_event", column_name: "instrument_id", data_type: "STRING" },
    { table_schema: "registry", table_name: "fact_instrument", column_name: "instrument_id", data_type: "STRING" },
    { table_schema: "registry_r2r", table_name: "journal_entry", column_name: "journal_entry_id", data_type: "STRING" },
  ];
  const map = buildSchemaMap("workspace", cols, [{ table_schema: "registry", table_name: "fact_event", n: 9 }], [
    { source: "workspace.registry.fact_instrument", target: "workspace.registry.fact_event" },
    { source: "workspace.registry.fact_instrument", target: "workspace.registry.fact_event" },
    { source: "other.x.y", target: "workspace.registry.fact_event" },
  ]);

  it("keeps tables, column counts and de-duplicated joins on shared keys", () => {
    expect(map.schemas).toEqual(["registry", "registry_r2r"]);
    expect(map.tables.find((t) => t.table === "fact_event")?.total_columns).toBe(9);
    expect(map.joins).toEqual([{ from: "registry.fact_instrument", to: "registry.fact_event", on: ["instrument_id"], kind: "lineage" }]);
  });
});
