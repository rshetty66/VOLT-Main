/** Banking > Ledger design (wireframe v13) and FIM & lineage > Schema map (wireframe v10, 2D). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { completeness, goLiveChecklist, ledgerHeadline, lobGroups, OTHER, postingPaths, productFlow, productHeadline, shortStage, stageOf, tiles, topAccounts } from "../shared/ledgerDesign";
import { productLifecycle } from "../server/finance";
import { friendlyError, NETWORK_MESSAGE } from "../src/netGuard";
import { buildSchemaMap } from "../server/schemaMap";
import { LedgerStudioView, PostingDiagram } from "../src/components/LedgerDesign";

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

  it("draws the one-product page: business headline, every product, life cycle, posting diagram, data tabs", () => {
    const top = all.filter((t) => t.posting).sort((a, b) => b.lines - a.lines)[0];
    const lc = { available: true, ...productLifecycle(snap.lifecycle, top.product) };
    const html = renderToStaticMarkup(<LedgerStudioView rows={snap.coverage.rows} flows={snap.lineage.flows} lifecycle={lc} />);
    expect(html.match(/class="ld4-prod[ "]/g)).toHaveLength(snap.coverage.rows.length);
    const paths = postingPaths(snap.lineage.flows, top.product);
    expect(html).toContain(productHeadline(top, paths, completeness(top, paths, lc)).replace(/'/g, "&#x27;"));
    expect(html).toContain("1 · Its life cycle");
    expect(html.match(/class="ld4-stage[ "]/g)).toHaveLength(lc.stages.length);
    expect(html).toContain(`How &quot;${paths[0].event}&quot; posts`);
    for (const t of ["Posting matrix", "Journals", "Instruments", "GAAP differences", "Is this ledger design complete?", 'aria-label="Zoom in"']) expect(html).toContain(t);
    // No counts of events or journals on screen (Rakesh 2026-12-12), and no repeat of the old variant paths.
    expect(html.match(/<h1[^>]*>[^<]*<\/h1>/)![0]).not.toMatch(/journals|events/);
    expect(html).not.toMatch(/\d[\d,]* journals|ld3-|Top \d+ paths/);
    expect(html).not.toMatch(/#f472b6|#e879f9|pink|temenos|murex|tsys|sourced|retained|\/api\//i);
  });

  it("builds each posting path from the lineage rows: rule, debit, credit, statement lines, segments", () => {
    const t = all.find((x) => x.posting)!;
    const paths = postingPaths(snap.lineage.flows, t.product);
    const rows = snap.lineage.flows.filter((f: { product: string }) => f.product === t.product);
    expect(paths).toHaveLength(new Set(rows.map((f: { arc: string; fpr: string }) => `${f.arc}|${f.fpr}`)).size);
    const p = paths[0];
    const mine = rows.filter((f: { arc: string; fpr: string }) => f.arc === p.arc && f.fpr === p.fpr);
    expect(p.debit.account).toBe(mine[0].rule_dr);
    expect(p.credit.account).toBe(mine[0].rule_cr);
    expect(new Set(p.statementLines)).toEqual(new Set(mine.map((f: { fs_line: string }) => f.fs_line)));
    expect(Math.round(p.amount)).toBe(Math.round(mine.reduce((s: number, f: { dr: number }) => s + f.dr, 0)));
    const html = renderToStaticMarkup(<PostingDiagram p={p} stage="Servicing" />);
    expect(html).toContain(p.fpr);
    expect(html).toContain(p.debit.account);
    expect(html).toMatch(/Raised by (Core banking|Cards|Markets &amp; treasury|Procure to pay|Period-end close|Manual adjustments|Other source)/);
  });

  it("orders the life cycle by registry stage and places every posting path at its earliest stage", () => {
    const lc = productLifecycle(snap.lifecycle, "PRD-05");
    const ids = lc.stages.map((x) => x.id);
    expect(ids).toEqual([...ids].sort());
    expect(lc.stages.every((x) => x.events.length > 0)).toBe(true);
    for (const p of lc.paths) for (const a of p.also) expect(a > p.stg).toBe(true);
    const full = { available: true, ...lc };
    // An exact (event, rule) match wins; an event declared under another rule falls back to the event alone.
    const p = lc.paths[0];
    expect(stageOf(full, p.arc, p.fpr)).toEqual({ stg: p.stg, exact: true });
    expect(stageOf(full, p.arc, "FPR-NONE")?.exact).toBe(false);
    expect(stageOf(full, "NO_SUCH_EVENT", "FPR-NONE")).toBeNull();
    expect(shortStage("Derecognition & Closure")).toBe("Derecognition");
    expect(shortStage("Origination / Trade Capture")).toBe("Origination");
  });

  it("flags posting paths the event catalogue does not declare for the product", () => {
    // PRD-22 posts hedge accounting paths that registry.evt_event_catalogue does not list for it (snapshot 2026-12-11).
    const t = all.find((x) => x.product === "PRD-22")!;
    const paths = postingPaths(snap.lineage.flows, t.product);
    const lc = { available: true, ...productLifecycle(snap.lifecycle, t.product) };
    const c = completeness(t, paths, lc).find((x) => x.label === "Every posting path is in the catalogue")!;
    expect(c.state).toBe("bad");
    expect(productHeadline(t, paths, completeness(t, paths, lc))).toMatch(/, but (one posting path is|some posting paths are) missing from the event catalogue\.$/);
    expect(completeness(t, paths, null).find((x) => x.label === "Every posting path is in the catalogue")!.state).toBe("wait");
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
