/** Flows > Capability map as the capability & agent studio (wireframe v15, Rakesh 2026-12-10). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FINANCE_TAXONOMY, activities, agentCandidate } from "../shared/financeTaxonomy";
import { handoffs, snake, variantPaths } from "../shared/studio";
import { CapabilityStudio, areaStats, type StudioFlow } from "../src/components/CapabilityStudio";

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
    expect(html).toContain("Variant path explorer");
    expect(html).toContain("Node inspector");
    expect(html.match(/<g [^>]*class="st-act/g)).toHaveLength(activities(FINANCE_TAXONOMY[0]).length);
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
