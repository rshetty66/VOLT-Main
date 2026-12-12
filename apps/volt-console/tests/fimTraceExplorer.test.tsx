/** Data lineage > Lineage trace (Rakesh 2026-12-10): hops are the Databricks lineage columns, and drill to data. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lineageStages } from "../shared/bankingEvents";
import { toRows, type BankingData } from "../src/components/BankingEvents";
import { OUTSIDE_SQL, OutsidePanel, TraceExplorerView, drillQuery, hops, splitColumns, through } from "../src/components/FimTraceExplorer";
import { traceHeadline } from "../shared/bankingEvents";
import fimPillar from "../src/components/FimPillar.tsx?raw";

const snap = JSON.parse(readFileSync(join(__dirname, "../server/knowledge/finance/finance.json"), "utf8"));
const rows = toRows(snap.lineage.flows, snap.coverage.rows);
const data: BankingData = { generated: snap.generated, rows, stages: null, gates: snap.events.gates, outside: snap.lineage.journals_outside_lineage, accounts: snap.lineage.accounts };
const VENDORS = /temenos|tsys|murex|peoplesoft|obiee|calypso|oracle|\bsap\b/i;
const top = [...rows].sort((a, b) => b.journals - a.journals)[0];
const stages = lineageStages(rows);

describe("lineage trace data", () => {
  it("has one hop per lineage column, in the row's order, with Dr/Cr at the rule", () => {
    const h = hops(top, stages);
    expect(h.map((x) => x.label)).toEqual(stages.map((s) => s.label));
    expect(h.find((x) => x.key === "fpr")!.note).toBe(`Dr ${top.dr} / Cr ${top.cr}`);
    expect(h.find((x) => x.key === "account_name")!.note).toBe(`GL ${top.account}`);
  });
  it("follows the snapshot's own stage list when it has one", () => {
    const own = lineageStages(rows, [{ key: "event", label: "Event" }, { key: "segment", label: "Seg" }]);
    expect(hops(top, own).map((x) => x.label)).toEqual(["Event", "Seg"]);
  });
  it("counts the rows and journal lines through a hop", () => {
    const t = through(rows, "fpr", top.fpr);
    expect(t.rows.every((r) => r.fpr === top.fpr)).toBe(true);
    expect(t.journals).toBe(rows.filter((r) => r.fpr === top.fpr).reduce((s, r) => s + r.journals, 0));
  });
});

describe("lineage trace view", () => {
  const html = renderToStaticMarkup(<TraceExplorerView data={data} />);
  it("draws one column per lineage column with the path lit, the rows behind the open hop and the VOLT assistant", () => {
    expect(html.match(/class="dl-col"/g)).toHaveLength(stages.length);
    expect(html.match(/class="dl-node on/g)!.length).toBeGreaterThanOrEqual(stages.length);
    expect(html.match(/dl-node[^"]*open/g)).toHaveLength(1);
    expect(html).toContain("Data behind GL account");
    expect(html).toContain("VOLT assistant");
  });
  it("opens the event passed in from another Banking page", () => {
    const h = renderToStaticMarkup(<TraceExplorerView data={data} event="Loan repayment" />);
    expect(h).toMatch(/<option value="Loan repayment" selected="">/);
  });
  it("drills by code: GL account, posting rule, event code, segment; other hops stay on the lineage rows", () => {
    expect(drillQuery(rows, "account_name", top.account_name)).toEqual({ hop: "account", value: top.account });
    expect(drillQuery(rows, "fpr", top.fpr)).toEqual({ hop: "fpr", value: top.fpr });
    expect(drillQuery(rows, "event", top.event)).toEqual({ hop: "arc", value: top.arc });
    expect(drillQuery(rows, "segment", top.segment)).toEqual({ hop: "segment", value: top.segment });
    expect(drillQuery(rows, "src", top.src)).toBeNull();
    expect(drillQuery(rows, "fs_line", top.fs_line)).toBeNull();
    expect(drillQuery(rows, "fpr", "no-such-rule")).toBeNull();
  });
  it("invents no architecture stages", () => expect(html).not.toMatch(/landing|bronze|silver|staging|FSDF|accounting hub/i));
  it("shows no vendor names", () => expect(html).not.toMatch(VENDORS));
  it("Data lineage opens on the lineage trace, then schema map and dataset grid, no dashboard", () => {
    expect(fimPillar).toMatch(/<FimTraceExplorer event=\{event\} \/>/);
    expect(fimPillar).toMatch(/\["trace", "Lineage trace"\], \["schema", "Schema map"\], \["catalog", "Dataset grid"\]/);
    expect(fimPillar).toMatch(/initial = "trace"/);
    expect(fimPillar).not.toMatch(/DataDashboard|Lineage flow/);
  });
});

describe("board-ready Data lineage (spec 2026-12-11, screen 3)", () => {
  const html = renderToStaticMarkup(<TraceExplorerView data={data} />);
  const ev = [...new Map(rows.map((r) => [r.event, 0])).keys()];
  it("leads with a one-sentence headline that carries the figures", () => {
    const traced = rows.filter((r) => r.event === "Loan repayment");
    const lines = new Set(traced.map((r) => r.fs_line)).size;
    const h = traceHeadline("Loan repayment", traced, 7, 1);
    // No journal counts (Rakesh 2026-12-12): where it traces to, and whether the book has a break.
    expect(h).toContain(`Loan repayment traces through 7 hops to ${lines} statement line`);
    expect(h).toContain("lineage break: a journal in the book has no posting rule");
    expect(h).not.toMatch(/\d[\d,]* journals/);
    expect(traceHeadline("X", traced, 7, 0)).toContain("every journal in the book traces to a rule");
    expect(html).toContain('class="bd-headline"');
    expect(ev.length).toBeGreaterThan(1);
  });
  it("makes the outside-lineage chip a red button that opens the exception", () => {
    expect(html).toMatch(/<button class="bd-chip bad dl-exc-chip"[^>]*aria-pressed="false"/);
    const p = renderToStaticMarkup(<OutsidePanel n={1} onBack={() => {}} />);
    expect(p).toContain("Exception: 1 journal outside lineage");
    expect(p).toContain("What closes it.");
    expect(OUTSIDE_SQL).toContain("LEFT ANTI JOIN");
  });
  it("makes every '+N more' a keyboard-reachable button, with zoom and a way to give the rows the room", () => {
    expect(html).toMatch(/<button class="dl-more" aria-expanded="false">\+\d+ more<\/button>/);
    expect(html).not.toMatch(/\bjnl\b/);
    expect(html).not.toContain("number = journals");
    expect(html).toContain("Expand rows");
    expect(html).toContain('aria-label="Zoom in"');
  });
  it("never shows a raw API path or status code", () => {
    // A status code standing alone, not a count such as "1,500 journals".
    expect(html).not.toMatch(/\/api\/|(?<![\d,.])\b(401|403|500|502|503)\b(?![,.]?\d)/);
  });
  it("shows a column with one value across the rows once, above the table", () => {
    const sub = rows.filter((r) => r.fpr === top.fpr);
    const { same, vary } = splitColumns(stages, sub);
    expect(same.some((s) => s.key === "fpr")).toBe(true);
    expect(same.length + vary.length).toBe(stages.length);
    expect(splitColumns(stages, sub.slice(0, 1)).same).toEqual([]);
  });
});
