/** Data lineage > Lineage trace (Rakesh 2026-12-10): hops are the Databricks lineage columns, and drill to data. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lineageStages } from "../shared/bankingEvents";
import { toRows, type BankingData } from "../src/components/BankingEvents";
import { TraceExplorerView, drillQuery, hops, through } from "../src/components/FimTraceExplorer";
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
