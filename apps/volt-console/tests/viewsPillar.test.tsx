/** Views pillar (UX redesign PR 5): Rakesh's finance process taxonomy, APQC-aligned, overlaid with Databricks data. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FINANCE_TAXONOMY, agentCandidate } from "../shared/financeTaxonomy";
import { findPcfElement } from "../server/pcf";
import { ArchitectureView, CapabilityMap, agentShare, archLayers, journalsByArea } from "../src/components/ViewsPillar";
import snapshot from "../server/knowledge/finance/finance.json";

const flows = (snapshot as { lineage: { flows: Parameters<typeof journalsByArea>[0] } }).lineage.flows;

describe("finance process taxonomy", () => {
  it("has the seven areas, Source to Pay included", () => {
    expect(FINANCE_TAXONOMY.map((a) => a.short)).toEqual(["R2R", "A2R", "FP&A", "Treasury", "Tax", "IR", "S2P"]);
    expect(FINANCE_TAXONOMY.find((a) => a.id === "s2p")!.sourced).toContain("Invoice validation");
  });

  it("cites only APQC elements that exist, by their real names", () => {
    for (const a of FINANCE_TAXONOMY) for (const p of a.apqc) expect(findPcfElement(p.id)?.name, `${a.id} ${p.id}`).toBe(p.name);
  });

  it("names no firm", () => {
    expect(JSON.stringify(FINANCE_TAXONOMY)).not.toMatch(/pwc|deloitte|kpmg|\bey\b|accenture/i);
  });

  it("maps only lineage domains that Databricks has", () => {
    const domains = new Set(flows.map((f) => f.domain));
    for (const a of FINANCE_TAXONOMY) for (const d of a.domains) expect(domains, d).toContain(d);
  });

  it("keeps approval and policy human, processing for agents", () => {
    expect(agentCandidate("Invoice validation")).toBe(true);
    expect(agentCandidate("Payment approvals")).toBe(false);
    expect(agentCandidate("Establish investment policy")).toBe(false);
    const s = agentShare(FINANCE_TAXONOMY[0]);
    expect(s.agent).toBeGreaterThan(0);
    expect(s.agent).toBeLessThan(s.total);
  });
});

describe("views from the data", () => {
  it("counts Databricks journals per area; FP&A and IR have none yet", () => {
    const j = journalsByArea(flows);
    expect(j.r2r).toBeGreaterThan(j.s2p);
    expect(j.s2p).toBeGreaterThan(0);
    expect(j.fpa).toBe(0);
    expect(j.ir).toBe(0);
  });

  it("draws every area, the overlay switch and the data legend", () => {
    const html = renderToStaticMarkup(<CapabilityMap flows={flows} initial="data" />);
    for (const a of FINANCE_TAXONOMY) expect(html).toContain(a.name.replace(/&/g, "&amp;"));
    expect(html).toContain("no data yet");
    expect(html).toContain("Agent candidates");
  });

  it("builds the architecture layers from the lineage and the gates", () => {
    const layers = archLayers(flows, { journals: { count: 8731, outside_lineage: 1 }, gates: { passed: 67, total: 67 } });
    expect(layers.map((l) => l.id)).toEqual(["biz", "src", "lake", "fim", "ctl", "agents", "use"]);
    expect(layers.find((l) => l.id === "ctl")!.items[0]).toBe("67/67 gates passing");
    expect(renderToStaticMarkup(<ArchitectureView flows={flows} overview={null} />)).toContain("Walk through");
  });
});

describe("agent rule edge cases", () => {
  it("keeps procedures and controls human, data support for agents", () => {
    expect(agentCandidate("Develop, manage, monitor and revise treasury procedures")).toBe(false);
    expect(agentCandidate("Maintain internal controls and SOX documentation")).toBe(false);
    expect(agentCandidate("Tax planning data support and analytics")).toBe(true);
    expect(agentCandidate("Prepare and review periodic plans / forecasts")).toBe(false);
  });
});
