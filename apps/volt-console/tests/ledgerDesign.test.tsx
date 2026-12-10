/** Banking > Ledger design (wireframe v13) and FIM & lineage > Schema map (wireframe v10, 2D). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lobGroups, OTHER, productFlow, tiles, topAccounts } from "../shared/ledgerDesign";
import { cardHeight, layoutSchema } from "../shared/schemaLayout";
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

  it("draws the studio: all products, the pipeline, variant paths and the inspector", () => {
    const html = renderToStaticMarkup(<LedgerStudioView rows={snap.coverage.rows} flows={snap.lineage.flows} gates={snap.coverage.gates} />);
    expect(html.match(/class="ld2-tile[ "]/g)).toHaveLength(snap.coverage.rows.length);
    expect(html).toContain("Ledger design studio · 26 products");
    expect(html).toContain("Product inspector");
    expect(html.match(/class="st-curve"/g)!.length).toBeGreaterThan(0);
    expect(html).not.toMatch(/#f472b6|#e879f9|pink|temenos|murex|tsys|sourced|retained/i);
  });

  it("says a gap product has no journal lines instead of drawing paths", () => {
    expect(renderToStaticMarkup(<VariantPaths rows={[]} />)).toContain("instruments are not loaded");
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
    expect(map.joins).toEqual([{ from: "registry.fact_instrument", to: "registry.fact_event", on: ["instrument_id"] }]);
  });

  it("lays every table out inside the height, one band per schema", () => {
    const lay = layoutSchema(map.tables, 120);
    expect(lay.bands.map((b) => b.schema)).toEqual(map.schemas);
    expect(lay.placed).toHaveLength(map.tables.length);
    expect(lay.placed.every((p) => p.y + p.h <= Math.max(120, 16 + cardHeight(p)))).toBe(true);
  });
});
