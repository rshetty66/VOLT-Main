/** Flows > Capability map as the capability & agent studio (wireframe v15, Rakesh 2026-12-10). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FINANCE_TAXONOMY, activities, agentCandidate } from "../shared/financeTaxonomy";
import { handoffs, snake, variantPaths } from "../shared/studio";
import { CapabilityStudio, READY, areaStats, latestSignals, studioHeadline, type StudioFlow } from "../src/components/CapabilityStudio";

const snap = JSON.parse(readFileSync(join(__dirname, "../server/knowledge/finance/finance.json"), "utf8"));
const flows: StudioFlow[] = snap.lineage.flows;
const VENDORS = /temenos|tsys|murex|peoplesoft|obiee|calypso|oracle|\bsap\b/i;

describe("studio helpers", () => {
  it("lays activities out as a snake and counts hand-offs", () => {
    const p = snake(9, 4, 10, 50, 2);
    expect(p[3]).toEqual({ x: 36, y: 0 });
    expect(p[4]).toEqual({ x: 36, y: 50 });
    expect(p[8]).toEqual({ x: 0, y: 100 });
    expect(handoffs([true, true, false, true])).toBe(2);
  });
  it("ranks variant paths by journal lines with shares that add up", () => {
    const v = variantPaths(flows, ["event", "fpr"], 1000);
    expect(v[0].journals).toBeGreaterThanOrEqual(v[1].journals);
    expect(v.reduce((t, x) => t + x.share, 0)).toBeCloseTo(1);
  });
  it("scores an area over all its activities, with its Databricks journals", () => {
    const r2r = areaStats(FINANCE_TAXONOMY[0], flows);
    expect(r2r.acts).toEqual(activities(FINANCE_TAXONOMY[0]));
    expect(r2r.agent).toBe(r2r.acts.filter(agentCandidate).length);
    expect(r2r.journals).toBeGreaterThan(0);
  });
});

describe("capability studio", () => {
  const html = renderToStaticMarkup(<CapabilityStudio flows={flows} overview={{ gates: { passed: 67, total: 67 }, journals: { outside_lineage: 1 } }} />);
  it("draws the data path, every area card, the variant explorer and the inspector", () => {
    expect(html.match(/class="st-node st-card/g)).toHaveLength(FINANCE_TAXONOMY.length);
    expect(html).toContain("Node inspector");
    const path = renderToStaticMarkup(<CapabilityStudio flows={flows} overview={null} initialPane="path" />);
    expect(path.match(/class="st-node[^"]*"[^>]*aria-pressed/g)?.length).toBeGreaterThanOrEqual(6);
    const v = renderToStaticMarkup(<CapabilityStudio flows={flows} overview={null} initialPane="variants" />);
    expect(v.match(/<li [^>]*class="st-act/g)).toHaveLength(activities(FINANCE_TAXONOMY[0]).length);
  });
  it("has no sourced vs retained split and no vendor names", () => {
    expect(html).not.toMatch(/sourced|retained|shared service/i);
    expect(html).not.toMatch(VENDORS);
  });
  it("leaves the split out of every screen's code", () => {
    for (const f of ["CapabilityStudio.tsx", "ViewsPillar.tsx", "OperatingModel.tsx", "LedgerDesign.tsx"]) {
      const src = readFileSync(join(__dirname, "../src/components", f), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(src, f).not.toMatch(/sourced|retained/i);
    }
  });
});

describe("board-ready Agent studio (spec 2026-12-11, screen 5)", () => {
  const ov = { gates: { passed: 67, total: 67 }, journals: { outside_lineage: 1 } };
  const html = renderToStaticMarkup(<CapabilityStudio flows={flows} overview={ov} />);
  const stats = FINANCE_TAXONOMY.map((a) => ({ a, ...areaStats(a, flows) }));
  it("leads with a headline computed from readiness", () => {
    const ready = stats.filter((s) => s.pct >= READY).length;
    const low = [...stats].sort((a, b) => a.pct - b.pct)[0];
    expect(studioHeadline(stats)).toBe(`Agents can run ${ready} of 7 finance areas today; ${low.a.short} is the biggest gap at ${low.pct}% agent-ready.`);
    expect(html).toContain('class="bd-headline"');
  });
  it("draws readiness as bars sorted high to low, before the area cards", () => {
    const pcts = [...html.matchAll(/class="st-rbar[^"]*"[\s\S]*?<em class="bd-num">(\d+)%<\/em>/g)].map((m) => Number(m[1]));
    expect(pcts).toHaveLength(7);
    expect([...pcts].sort((a, b) => b - a)).toEqual(pcts);
    expect(html.indexOf("Agent readiness by area")).toBeLessThan(html.indexOf("finance process areas"));
  });
  it("replaces the ticker with at most 3 static signals in the inspector", () => {
    expect(latestSignals(stats, flows, ov).length).toBeLessThanOrEqual(3);
    expect(html).toContain("Latest agent signals");
    expect(html).not.toContain("st-log");
  });
  it("fits one screen: detail sits in tabs, one pane at a time", () => {
    expect(html.match(/role="tab"/g)).toHaveLength(3);
    expect(html).not.toContain("st-flowgrid");
    expect(html).not.toContain("st-pipe");
  });
  it("never cuts an activity name short", () => {
    const v = renderToStaticMarkup(<CapabilityStudio flows={flows} overview={ov} initialPane="variants" />);
    for (const a of activities(FINANCE_TAXONOMY[0])) expect(v).toContain(`<span>${a.replace(/&/g, "&amp;")}</span>`);
    expect(html).not.toMatch(/…<\/text>/);
  });
});
