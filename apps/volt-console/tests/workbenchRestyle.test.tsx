/** PR 5: tabs [01], [02] and [04] in the workbench grammar. Client-safe text, generic names, data-only figures. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CloseAgentFlow, agentFor, closeTelemetry, dataLabel, plainMissing, shortPcf, stageColor } from "../src/components/ProcessFlows";
import { ArchitectureView } from "../src/components/ViewsPillar";
import { CapabilityStudio } from "../src/components/CapabilityStudio";
import { OrchestrationBriefView, type Overview } from "../src/components/OrchestrationBrief";
import { FUTURE_RULE } from "../server/processFlows.js";

const stages = [
  { code: "BD0", name: "BD0", purpose: "", pcf: "9.3.2.2 Process journal entries [10820]", tasks: 2, complete: 2 },
  { code: "BD4", name: "BD4", purpose: "", pcf: "9.7.4.6 Process and oversee foreign currency transactions [10912]", tasks: 3, complete: 3 },
  { code: "BD7", name: "BD7", purpose: "", pcf: "9.3.4.2 Prepare consolidated financial statements [10838]", tasks: 3, complete: 2 },
];
const flow = { mode: "snapshot" as const, period: null, rule: FUTURE_RULE, sources: ["server/knowledge/finance/finance.json (snapshot of workspace.registry_close.fact_close_task, 2026-12-07 14:44)"], missing: [], stages, tasks: [], forecast: [] };

describe("[01] process flows in the workbench grammar", () => {
  it("names the data without file paths", () => {
    expect(dataLabel(flow)).toBe("Databricks snapshot of 2026-12-07 14:44");
    expect(dataLabel({ ...flow, mode: "live", period: "2026-03" })).toBe("Databricks, live · period 2026-03");
  });
  it("says a data gap without environment variable names", () => {
    const m = "Task rows need the Databricks warehouse (Snapshot: DATABRICKS_HOST, DATABRICKS_TOKEN not set). The snapshot only carries task counts per stage.";
    expect(plainMissing(m)).not.toMatch(/DATABRICKS_|\.json/);
    expect(plainMissing(m)).toContain("warehouse");
    expect(plainMissing("registry_close.fact_close_task holds no row.")).toBe("registry_close.fact_close_task holds no row.");
  });
  it("names a generic agent per stage from its process", () => {
    expect(shortPcf(stages[0].pcf)).toBe("Process journal entries");
    expect(stages.map((s) => agentFor(s.pcf))).toEqual(["Journal agent", "FX agent", "Reporting agent"]);
  });
  it("puts open stages first in the telemetry, as warnings to the controller", () => {
    const t = closeTelemetry(stages);
    expect(t[0]).toMatchObject({ who: "Reporting agent", to: "Controller", warn: true });
    expect(t[0].text).toContain("1 of 3 tasks open");
    expect(t.filter((l) => l.warn)).toHaveLength(1);
  });
  it("draws the flow with the open stage thinking and no pink", () => {
    const html = renderToStaticMarkup(<CloseAgentFlow flow={flow} cursor={null} />);
    expect(html).toContain("Human checkpoints");
    expect(html).toContain("Reporting agent");
    expect(html).not.toMatch(/#f472b6|#e879f9|#ec4899|pink|magenta|fuchsia/i);
    for (let i = 0; i < 8; i++) expect(stageColor(i)).not.toMatch(/#f472b6|#e879f9|#ec4899/i);
  });
});

describe("[02] taxonomy and architecture", () => {
  it("shows generic source names, never vendor product names", () => {
    const flows = ["Murex MX.3", "TSYS", "Temenos Transact", "Core banking"].map((src) => ({ src, domain: "d", journals: 1, arc: "", fpr: "", account: "", fs_line: "", event: "", rule_dr: "", rule_cr: "", account_name: "", line: "" }));
    const html = renderToStaticMarkup(<ArchitectureView flows={flows} overview={null} />);
    expect(html).not.toMatch(/murex|tsys|temenos/i);
  });
  it("adds a status line over the capability studio", () => {
    const html = renderToStaticMarkup(<CapabilityStudio flows={[]} overview={null} />);
    expect(html).toContain("process areas");
    expect(html).toContain("Agent-ready");
  });
});

describe("[04] agentic telemetry home", () => {
  const overview: Overview = {
    generated: "g",
    journals: { count: 8731, outside_lineage: 1 },
    gates: { passed: 67, total: 67, failures: [] },
    exceptions: [],
    close: { latest: { period: "2026-03" }, tasks: [{ stage: "BD7", tasks: 3, complete: 2 }] },
  };
  it("routes each ask from an agent to a person, with KPIs from the data", () => {
    const html = renderToStaticMarkup(<OrchestrationBriefView overview={overview} runs={[]} onAsk={() => {}} />);
    expect(html).toContain("Reconcile agent");
    expect(html).toContain("Controller");
    expect(html).toContain("67 of 67");
    expect(html).toContain("Agent team");
  });
});

describe("[05] VOLT console and [06] Workflows as their own tabs", async () => {
  const { screenName } = await import("../src/components/Workflows");
  it("keeps vendor product names and file paths off the workflow cards", () => {
    expect(screenName("SAP Bank Analyzer Implementation")).toBe("Bank analytics subledger Implementation");
    expect(screenName("SAP FPSL Implementation")).toBe("Financial products subledger Implementation");
    expect(screenName("End-to-end SAP Concur — Expense")).toBe("End-to-end Travel and expense platform — Expense");
    expect(screenName("AP automation. Method source: docs/design/intelligent-payables-plan.md.")).toBe("AP automation.");
    expect(screenName("Finance Close Optimization")).toBe("Finance Close Optimization");
  });
});
