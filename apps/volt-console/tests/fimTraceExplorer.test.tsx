/** FIM & lineage > Lineage trace (Rakesh 2026-12-10): hops are the Databricks lineage columns, never fixed stages. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lineageStages } from "../shared/bankingEvents";
import { toRows, type BankingData } from "../src/components/BankingEvents";
import { TraceExplorerView, hops, through } from "../src/components/FimTraceExplorer";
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
  it("draws a hop node and a fan-out column per lineage column, and the rows behind the hop", () => {
    expect(html.match(/class="te-node/g)).toHaveLength(stages.length);
    expect(html.match(/class="te-fcol"/g)).toHaveLength(stages.length);
    expect(html).toContain("Everything that flows through");
    expect(html).toContain("Rows behind");
  });
  it("invents no architecture stages", () => expect(html).not.toMatch(/landing|bronze|silver|staging|FSDF|accounting hub/i));
  it("shows no vendor names", () => expect(html).not.toMatch(VENDORS));
  it("FIM & lineage has three tabs and no dashboard", () => {
    expect(fimPillar).toMatch(/<FimTraceExplorer \/>/);
    expect(fimPillar).not.toMatch(/DataDashboard|Lineage flow/);
  });
});
