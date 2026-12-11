/**
 * Process flows pillar: the close read from Databricks, drawn as current and future swimlanes.
 * What matters: no task row is invented without the warehouse; the future-state rule keeps judgement tasks
 * with people; PCF IDs come from the APQC file; play-the-close uses the Databricks forecast curve.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setTransport } from "../server/warehouse.js";
import { FUTURE_RULE, futureLaneOf, processFlow } from "../server/processFlows.js";
import { ProcessFlowView, completionAt, lanesOf } from "../src/components/ProcessFlows";

type Row = Record<string, unknown>;
const answer = (rows: Row[]) => {
  const columns = rows.length ? Object.keys(rows[0]) : ["n"];
  return { status: 200, json: { status: { state: "SUCCEEDED" }, manifest: { schema: { columns: columns.map((name) => ({ name })) } }, result: { data_array: rows.map((r) => columns.map((c) => r[c] ?? null)) } } };
};
const transport = (hooks: Array<[RegExp, Row[]]>) => async ({ body }: { body: string }) => {
  const statement = String((JSON.parse(body) as { statement?: string }).statement ?? "");
  for (const [p, rows] of hooks) if (p.test(statement)) return answer(rows);
  return answer([]);
};
const task = (stage: string, name: string, owner: string, status = "COMPLETE", due = 0) => ({ period_name: "2026-03", stage_code: stage, task_name: name, task_type: "T", owner_role: owner, status, due_bd: due, completed_bd: status === "COMPLETE" ? due : null, evidence: "derived from data" });

describe("process flows from Databricks", () => {
  afterEach(() => setTransport(null));

  describe("without a warehouse", () => {
    beforeEach(() => { delete process.env.DATABRICKS_HOST; delete process.env.DATABRICKS_TOKEN; delete process.env.DATABRICKS_WAREHOUSE_ID; });
    it("draws stage counts only and says the task rows need the warehouse", async () => {
      const flow = await processFlow();
      expect(flow.mode).toBe("snapshot");
      expect(flow.tasks).toEqual([]);
      expect(flow.forecast).toEqual([]);
      expect(flow.missing[0]).toMatch(/need the Databricks warehouse/);
    });
  });

  describe("with a warehouse", () => {
    beforeEach(() => {
      process.env.DATABRICKS_HOST = "https://dbc-1234.cloud.databricks.com";
      process.env.DATABRICKS_TOKEN = "dapi-not-a-real-token";
      process.env.DATABRICKS_WAREHOUSE_ID = "warehouse-id";
    });
    afterEach(() => { delete process.env.DATABRICKS_HOST; delete process.env.DATABRICKS_TOKEN; delete process.env.DATABRICKS_WAREHOUSE_ID; });

    it("reads the latest period's tasks, stages and forecast, with PCF from the APQC file", async () => {
      setTransport(transport([
        [/fact_close_task/, [task("BD2", "Run subledger to GL reconciliation", "Controller", "COMPLETE", 2), task("BD7", "Controller sign-off", "Controller", "OPEN", 5)]],
        [/dim_close_stage/, [{ stage_code: "BD2", stage_name: "Reconciliation and breaks", purpose: "p", stage_order: 2 }, { stage_code: "BD7", stage_name: "Review and sign-off", purpose: "p", stage_order: 7 }]],
        [/fact_close_forecast/, [{ banking_day: 2, tasks_total: 2, tasks_complete: 1 }, { banking_day: 5, tasks_total: 2, tasks_complete: 1 }]],
      ]));
      const flow = await processFlow();
      expect(flow.mode).toBe("live");
      expect(flow.period).toBe("2026-03");
      expect(flow.stages.map((s) => [s.code, s.name, s.tasks, s.complete])).toEqual([["BD2", "Reconciliation and breaks", 1, 1], ["BD7", "Review and sign-off", 1, 0]]);
      expect(flow.stages[0].pcf).toBe("9.3.2.6 Reconcile general ledger accounts [10824]");
      expect(flow.tasks.find((t) => t.name === "Controller sign-off")?.agentic).toBe(false);
      expect(flow.forecast).toEqual([{ bd: 2, complete: 1, total: 2 }, { bd: 5, complete: 1, total: 2 }]);
      expect(flow.missing).toEqual([]);
    });

    it("falls back to the snapshot, with the warehouse's answer, when the task read is refused", async () => {
      setTransport(async () => ({ status: 403, json: { message: "Invalid access token" } }));
      const flow = await processFlow();
      expect(flow.mode).toBe("snapshot");
      expect(flow.missing[0]).toMatch(/fact_close_task failed: the warehouse refused the statement: HTTP 403/);
    });

    it("falls back to the snapshot when the table is missing", async () => {
      setTransport(async () => ({ status: 200, json: { status: { state: "FAILED", error: { message: "[TABLE_OR_VIEW_NOT_FOUND] registry_close.fact_close_task" } } } }));
      const flow = await processFlow();
      expect(flow.mode).toBe("snapshot");
      expect(flow.missing[0]).toMatch(/TABLE_OR_VIEW_NOT_FOUND/);
    });
  });

  it("keeps judgement tasks with people and moves the rest to agents", () => {
    expect(futureLaneOf({ name: "Approve and post instrument adjustments", owner: "Financial Control" })).toEqual({ lane: "Financial Control", agentic: false });
    expect(futureLaneOf({ name: "Review trial balance and variances", owner: "Controller" }).agentic).toBe(false);
    expect(futureLaneOf({ name: "Revalue foreign currency monetary items", owner: "Treasury" })).toEqual({ lane: "Agentic AI", agentic: true });
  });
});

describe("Process flows screen", () => {
  const flow = {
    mode: "live" as const, period: "2026-03", rule: FUTURE_RULE, sources: ["workspace.registry_close.fact_close_task"], missing: [],
    stages: [{ code: "BD4", name: "FX", purpose: "", pcf: null, tasks: 2, complete: 1 }],
    tasks: [
      { stage: "BD4", name: "Revalue FX", type: "FX", owner: "Treasury", status: "COMPLETE", dueBd: 3, completedBd: 3, evidence: "e", futureLane: "Agentic AI", agentic: true },
      { stage: "BD4", name: "Approve FX rates", type: "FX", owner: "Treasury", status: "OPEN", dueBd: 3, completedBd: null, evidence: "", futureLane: "Treasury", agentic: false },
    ],
    forecast: [{ bd: 0, complete: 0, total: 2 }, { bd: 3, complete: 1, total: 2 }],
  };
  it("puts the Agentic AI lane first in the future state", () => {
    expect(lanesOf(flow.tasks, false)).toEqual(["Treasury"]);
    expect(lanesOf(flow.tasks, true)).toEqual(["Agentic AI", "Treasury"]);
  });
  it("reads completion at a banking day off the forecast curve", () => {
    expect(completionAt(flow, 2)).toEqual({ complete: 0, total: 2 });
    expect(completionAt(flow, 4)).toEqual({ complete: 1, total: 2 });
  });
  it("marks tasks moved to agents and shows the rule in the future state", () => {
    const html = renderToStaticMarkup(<ProcessFlowView flow={flow} initialFuture />);
    expect(html).toContain("Agentic AI");
    expect(html).toContain("★");
    expect(html).toContain("needs human judgement");
    expect(html).toMatch(/Tasks to agents<\/small><b class="bd-num">1<span> of 2<\/span>/);
  });
});
