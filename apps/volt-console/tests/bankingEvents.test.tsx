/** Banking > Business events, Accounting events, FIM & lineage (wireframes v8, Rakesh 2026-12-10). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { accountsHit, businessEvents, filterRows, lineageStages, options, postingRules, stageNodes } from "../shared/bankingEvents";
import { AccountingEventsView, BusinessEventsView, LineageFlowView, toRows, type BankingData } from "../src/components/BankingEvents";

const snap = JSON.parse(readFileSync(join(__dirname, "../server/knowledge/finance/finance.json"), "utf8"));
const rows = toRows(snap.lineage.flows, snap.coverage.rows);
const data: BankingData = { generated: snap.generated, rows, stages: null, gates: snap.events.gates, outside: snap.lineage.journals_outside_lineage, accounts: snap.lineage.accounts };
const VENDORS = /temenos|tsys|murex|peoplesoft|obiee|calypso|oracle|\bsap\b/i;

describe("business and accounting events from the lineage rows", () => {
  it("groups the snapshot into its events and posting rules, journals adding up", () => {
    const total = rows.reduce((t, r) => t + r.journals, 0);
    const ev = businessEvents(rows);
    const ru = postingRules(rows);
    expect(ev.length).toBe(new Set(snap.lineage.flows.map((f: { event: string }) => f.event)).size);
    expect(ru.length).toBe(new Set(snap.lineage.flows.map((f: { fpr: string }) => f.fpr)).size);
    expect(ev.reduce((t, e) => t + e.journals, 0)).toBe(total);
    expect(ru.reduce((t, r) => t + r.journals, 0)).toBe(total);
    expect(ev[0].journals).toBeGreaterThanOrEqual(ev[1].journals);
  });

  it("filters on any column and on free text", () => {
    const cards = filterRows(rows, { src: "Cards", segment: "retail" });
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((r) => r.src === "Cards" && r.segment === "retail")).toBe(true);
    expect(filterRows(rows, { q: "write-off" }).every((r) => JSON.stringify(r).toLowerCase().includes("write-off"))).toBe(true);
    expect(filterRows(rows, {}).length).toBe(rows.length);
    expect(options(rows, "src")).toContain("Core banking");
    expect(accountsHit(cards)).toBeGreaterThan(0);
  });

  it("names source systems by what they do, never by vendor", () => {
    expect(options(rows, "src").join(" ")).not.toMatch(VENDORS);
    for (const html of [renderToStaticMarkup(<BusinessEventsView data={data} />), renderToStaticMarkup(<AccountingEventsView data={data} />), renderToStaticMarkup(<LineageFlowView data={data} />)]) {
      expect(html).not.toMatch(VENDORS);
      expect(html).toMatch(/Clear filters/);
    }
  });
});

describe("FIM & lineage stages come from the data, not a fixed architecture", () => {
  it("uses the lineage columns in order, and the snapshot's own stage list when it has one", () => {
    expect(lineageStages(rows).map((s) => s.label)).toEqual(["Source system", "Business event", "Posting rule", "GL account", "FIM line", "Statement line", "Segment"]);
    expect(lineageStages(rows, [{ key: "event", label: "Event" }, { key: "segment", label: "Seg" }, { key: "nope", label: "Missing" }]).map((s) => s.label)).toEqual(["Event", "Seg"]);
  });

  it("marks the traced path in every stage", () => {
    const traced = rows.filter((r) => r.event === "Loan repayment");
    const nodes = stageNodes(rows, "fpr", traced);
    expect(nodes.filter((n) => n.on).map((n) => n.value).sort()).toEqual([...new Set(traced.map((r) => r.fpr))].sort());
  });

  it("draws no FSDF or accounting hub box on any Banking page", () => {
    const html = renderToStaticMarkup(<LineageFlowView data={data} />);
    expect(html).not.toMatch(/FSDF|accounting hub|rules engine/i);
    for (const f of ["BankingEvents.tsx", "FimPillar.tsx", "FimTraceExplorer.tsx", "FimLayerMap.tsx", "OperatingModel.tsx"]) {
      const src = readFileSync(join(__dirname, "../src/components", f), "utf8");
      expect(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), f).not.toMatch(/FSDF|Accounting hub|Accounting rules engine/);
    }
  });
});
