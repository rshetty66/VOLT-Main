/** Tab [03] lineage trace explorer (wireframes v4): one flow hop by hop, values from the Databricks snapshot. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TraceExplorerView, backward, hops } from "../src/components/FimTraceExplorer";
import type { Overview } from "../src/components/FimWorkbench";
import type { Flow } from "../src/components/FimTrace";
import fimPillar from "../src/components/FimPillar.tsx?raw";

const snap = JSON.parse(readFileSync(join(__dirname, "../server/knowledge/finance/finance.json"), "utf8"));
const flows: Flow[] = snap.lineage.flows;
const overview: Overview = {
  generated: snap.generated, catalog: snap.catalog,
  journals: { count: snap.lineage.journals, lines: snap.lineage.lines, outside_lineage: snap.lineage.journals_outside_lineage },
  taxonomy: { fim_lines: snap.lineage.taxonomy, fim_lines_in_use: snap.lineage.fprs, rules: snap.lineage.rules },
  gates: { passed: 67, total: 67 },
};
const VENDORS = /temenos|tsys|murex|peoplesoft|obiee|calypso|oracle|sap\b/i;
const top = [...flows].sort((a, b) => b.journals - a.journals)[0];

describe("trace explorer data", () => {
  it("runs six hops source to report from the flow's own fields", () => {
    const h = hops(top);
    expect(h.map((x) => x.stage)).toEqual(["src", "land", "fsdf", "hub", "gl", "mis"]);
    expect(h[3].lines).toContain(`Dr ${top.rule_dr} / Cr ${top.rule_cr}`);
    expect(h[4].lines[0]).toBe(`Post to ${top.account}`);
    expect(h[5].lines[0]).toBe(top.fs_line);
  });
  it("traces back from the reported line to rules, products and sources", () => {
    const b = backward(flows, top);
    const acct = flows.filter((f) => f.account === top.account);
    expect(b.acctJournals).toBe(acct.reduce((t, f) => t + f.journals, 0));
    expect(b.rules).toBe(new Set(acct.map((f) => f.fpr)).size);
    expect(b.lineDr).toBeCloseTo(flows.filter((f) => f.fs_line === top.fs_line).reduce((t, f) => t + f.dr, 0));
  });
});

describe("trace explorer view", () => {
  const html = renderToStaticMarkup(<TraceExplorerView flows={flows} overview={overview} />);
  it("shows KPIs, six hop nodes, six agent rings, the backward trace and the drilldown", () => {
    expect(html.match(/class="te-node/g)).toHaveLength(6);
    expect(html.match(/class="wb-ring"/g)).toHaveLength(6);
    expect(html).toContain("Backward trace");
    expect(html).toContain("Transaction drilldown inspector");
    expect(html).toContain("67/67");
    expect(html).toContain(`Rule ${top.fpr}`);
  });
  it("flags the journal outside lineage", () => expect(html).toContain("journal outside lineage"));
  it("shows no vendor names", () => expect(html).not.toMatch(VENDORS));
  it("replaces the old trace in tab [03]", () => expect(fimPillar).toMatch(/<FimTraceExplorer \/>/));
});
