/** Tab [03] Operating model view (wireframe v5 r2): workforce maths, demo fallback, labels, no names. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { OperatingModelView, STAGE_HOME, agentShare } from "../src/components/OperatingModel";
import { BENCHMARKS, CHANNELS, byChannel, categoryShift, efficiency, modelMix, rebalance, released, DEFAULT_ASSUMPTIONS, type Workforce } from "../shared/workforce";
import { demoWorkforce, readWorkforce } from "../server/workforce";
import { setTransport } from "../server/warehouse.js";
import fimPillar from "../src/components/ViewsPillar.tsx?raw";

const demo: Workforce = demoWorkforce("test");

describe("workforce maths", () => {
  it("totals the synthetic sample: 400 FTE today, 340 next-gen", () => {
    const c = byChannel(demo.headcount, "current");
    const t = byChannel(demo.headcount, "target");
    expect(Math.round(CHANNELS.reduce((s, x) => s + c[x.id].fte, 0))).toBe(400);
    expect(Math.round(CHANNELS.reduce((s, x) => s + t[x.id].fte, 0))).toBe(340);
  });
  it("releases capacity from activity FTE times the automation assumption", () => {
    const r = released(demo.activities);
    expect(Math.round(r.automation + r.process + r.none)).toBe(Math.round(demo.activities.reduce((s, a) => s + a.fte * a.automation_pct_assumption, 0)));
    const more = released(demo.activities, 1.2);
    expect(more.automation).toBeGreaterThan(r.automation);
  });
  it("keeps the mix at 100% when one channel moves", () => {
    const mix = { corporate_centre: 22, shared_service: 28, coe: 30, business_located: 20 };
    const next = rebalance(mix, "coe", 40);
    expect(next.coe).toBe(40);
    expect(Object.values(next).reduce((s, v) => s + v, 0)).toBeCloseTo(100);
    expect(modelMix(demo.headcount, next).total).toBeCloseTo(340, 0);
  });
  it("computes FTEs per $1B and cost per $1,000 from the assumptions", () => {
    const e = efficiency(400, 47_292_800, DEFAULT_ASSUMPTIONS);
    expect(Math.round(e.ftePerBn)).toBe(77);
    expect(e.costPer1000).toBeCloseTo(15.16, 1);
  });
  it("shifts Run down and Partner up", () => {
    const s = categoryShift(demo.activities, 340);
    expect(s.find((x) => x.cat === "run")!.next).toBeLessThan(s.find((x) => x.cat === "run")!.today);
    expect(s.find((x) => x.cat === "partner")!.next).toBeGreaterThan(s.find((x) => x.cat === "partner")!.today);
  });
  it("cites cross-industry benchmarks", () => {
    expect(BENCHMARKS.ftePerBn).toEqual({ median: 65, topQuartile: 33, bottomQuartile: 100 });
    expect(BENCHMARKS.source).toMatch(/cross-industry/);
  });
  it("scores agent potential from the taxonomy", () => expect(agentShare(["Account reconciliation", "Approve budget"])).toBe(50));
});

describe("workforce route", () => {
  afterEach(() => setTransport(null));
  it("falls back to the labelled demo sample without a warehouse", async () => {
    const w = await readWorkforce();
    expect(w.mode).toBe("demo");
    expect(w.headcount.length).toBeGreaterThan(0);
  });
});

describe("operating model view", () => {
  const html = renderToStaticMarkup(<OperatingModelView data={demo} overview={null} />);
  it("labels demo data, benchmarks and assumptions", () => {
    expect(html).toContain("demo assumptions");
    expect(html).toContain("benchmark");
    expect(html).toContain("Assumptions:");
  });
  it("shows four channels, six stages, eight domains and the waterfall", () => {
    for (const c of CHANNELS) expect(html).toContain(c.label);
    expect(html.match(/class="om-stg/g)).toHaveLength(6);
    expect(html.match(/class="wb-tx"/g)).toHaveLength(8);
    expect(html).toContain("Next-gen");
  });
  it("maps every stage to a channel", () => expect(Object.values(STAGE_HOME).every((c) => c.length > 0)).toBe(true));
  it("names no institution, firm or vendor", () => {
    const raw = readFileSync(join(__dirname, "../server/knowledge/workforce/demo-workforce.json"), "utf8") + html;
    expect(raw).not.toMatch(/\bBMO\b|bank of montreal|pwc|deloitte|kpmg|\bEY\b|accenture|blackline|bedrock|anaplan|\bSAP\b|oracle/i);
  });
  it("is a view under Banking > Flows", () => expect(fimPillar).toMatch(/\["operating", "Operating model"\]/));
});
