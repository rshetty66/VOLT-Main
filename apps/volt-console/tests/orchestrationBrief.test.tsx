/** Orchestration pillar: period flux and agent asks raised by the Databricks data, nothing invented. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrchestrationBriefView, asks, flux, type Overview } from "../src/components/OrchestrationBrief";

const runs = [
  { period: "2026-01", entities: 21, pre: 0, elim: 0, post: -8826337, cta: 0, status: "COMPLETE" },
  { period: "2026-02", entities: 21, pre: 0, elim: 0, post: -9952796, cta: 0, status: "COMPLETE" },
  { period: "2026-03", entities: 21, pre: 0, elim: 0, post: 263310, cta: 0, status: "COMPLETE" },
];
const overview = (over: Partial<Overview> = {}): Overview => ({
  generated: "g",
  journals: { count: 8731, outside_lineage: 1 },
  gates: { passed: 67, total: 67, failures: [] },
  exceptions: [],
  close: { latest: { period: "2026-03" }, tasks: [{ stage: "BD6", tasks: 2, complete: 2 }, { stage: "BD7", tasks: 3, complete: 2 }] },
  ...over,
});

describe("orchestration brief", () => {
  it("moves each period against the one before, and the first has none", () => {
    const f = flux(runs);
    expect(f[0].move).toBeNull();
    expect(f[1].move).toBe(-9952796 + 8826337);
    expect(f[2].move).toBe(263310 + 9952796);
  });
  it("asks only what the data raises: lineage gap, open close task, latest movement", () => {
    expect(asks(overview(), runs).map((a) => a.id)).toEqual(["lineage", "close", "flux"]);
    expect(asks(overview({ journals: { count: 1, outside_lineage: 0 }, close: { latest: null, tasks: [] } }), []).map((a) => a.id)).toEqual([]);
  });
  it("puts failing gates first", () => {
    const o = overview({ gates: { passed: 66, total: 67, failures: [{ gate: "every journal balances", status: "FAIL", detail: "3 offending rows" }] } });
    expect(asks(o, runs)[0].id).toBe("gate:every journal balances");
  });
  it("says variance is against the prior period because there is no forecast table", () => {
    const html = renderToStaticMarkup(<OrchestrationBriefView overview={overview()} runs={runs} onAsk={() => {}} />);
    expect(html).toContain("No plan or forecast table in Databricks yet");
    expect(html).toContain("1 journal outside lineage");
    expect(html).toContain("1 close task open at BD7");
    expect(html).toContain("First period: no prior to compare");
    expect(html).toContain("Period 2026-0");
    expect(html).toContain("CA$");
  });
});
