import { describe, expect, it } from "vitest";
import { dataQuestion, dataQuestionLine, DATA_LINE } from "../shared/dataQuestion";
import { CONSULTED_TOOLS, DATA_TOOLS, ORCHESTRATOR_TOOLS, QUICK_TOOLS, SPECIALIST_TOOLS, withDataAgent } from "../server/tools";
import { BANKING_STARTERS, STARTERS } from "../src/starters";
import { applyEvent, newRun } from "../src/runState";
import { flowScene, idleScene } from "../src/agentStage";
import orchestrator from "../server/orchestrator.ts?raw";
import type { VoltEvent } from "../shared/events";

describe("Databricks is its own agent, called only for a data question (Rakesh 2026-12-10)", () => {
  it("says no to advisory asks, design asks and what-ifs", () => {
    for (const p of [
      "Our close takes 8 days and the controller signs off late. Where can agents take work?",
      "Explain what a journal is and why the trial balance must balance",
      "Design the business events and accounting events for a HELOC",
      "What if we start the controller review on day 5?",
      "Draft a one-page board paper recommending whether to replace our EPM tool",
      ...STARTERS.map((s) => s.prompt),
    ]) expect(dataQuestion(p).yes, p).toBe(false);
  });

  it("says yes when the ask names the warehouse or asks for figures in the data", () => {
    for (const p of [
      "Show me the journal lines by product for the latest period from Databricks",
      "How many journals posted to GL 1200 in Q3 2026?",
      "List the tables in the close schema",
      "Trace the latest balance of one GL account back to its source events in the data",
      "Which accounts have recon breaks this period?",
      "Run this SQL: select count(*) from fact_close_task",
    ]) expect(dataQuestion(p).yes, p).toBe(true);
  });

  it("gives the Banking assistant two data starters and two advisory ones", () => {
    expect(BANKING_STARTERS.map((s) => dataQuestion(s.prompt).yes)).toEqual([false, false, true, true]);
    expect(BANKING_STARTERS.map((s) => s.prompt).join(" ")).not.toMatch(/northbank/i);
  });

  it("keeps the warehouse tools out of every default tool list", () => {
    for (const list of [ORCHESTRATOR_TOOLS, QUICK_TOOLS, SPECIALIST_TOOLS, CONSULTED_TOOLS]) for (const t of DATA_TOOLS) expect(list).not.toContain(t);
    expect(withDataAgent(ORCHESTRATOR_TOOLS, true)).toEqual(expect.arrayContaining(DATA_TOOLS));
    expect(withDataAgent(ORCHESTRATOR_TOOLS, false)).toEqual(ORCHESTRATOR_TOOLS);
  });

  it("checks the ask before the lead or a direct specialist runs, and never hands data to consulted specialists", () => {
    expect(orchestrator).toMatch(/const data = dataQuestion\(req\.prompt\)/);
    expect(orchestrator).toMatch(/tools: withDataAgent\(quick \|\| direct \? QUICK_TOOLS : ORCHESTRATOR_TOOLS, data\.yes\)/);
    expect(orchestrator).toMatch(/tools: withDataAgent\(SPECIALIST_TOOLS, data\.yes\)/);
    expect(orchestrator).toMatch(/tools: CONSULTED_TOOLS,/);
  });
});

describe("the Databricks agent on the original agent graph", () => {
  const fold = (events: VoltEvent[], state: "running" | "done" = "running") => {
    let r = newRun("q", "All specialists", "orchestrate");
    for (const e of events) r = applyEvent(r, e);
    return { ...r, state };
  };
  const status = (yes: boolean): VoltEvent => ({ type: "status", lane: "rudra", text: dataQuestionLine(dataQuestion(yes ? "how many journals in Q3" : "what if we close in 5 days")) });
  const node = (run: ReturnType<typeof fold>, id: string) => flowScene(run).nodes.find((n) => n.id === id)!;

  it("parses the status line", () => {
    expect(DATA_LINE.exec(dataQuestionLine({ yes: true, why: "x" }))![1]).toBe("yes");
    expect(DATA_LINE.exec(dataQuestionLine({ yes: false, why: "x" }))![1]).toBe("no");
  });

  it("stays dashed and on call when there is no data question", () => {
    const run = fold([status(false)], "done");
    expect(node(run, "data")).toMatchObject({ state: "idle", onCall: true, caption: "On call" });
    expect(flowScene(run).data).toBe("no");
    expect(node(run, "rudra").caption).toBe("Done · data? no");
  });

  it("lights up when Rudra calls it and its read feeds the Verifier", () => {
    const run = fold([status(true), { type: "tool_call", lane: "rudra", callId: "w1", name: "warehouse_query", input: { sql: "select 1" } }]);
    expect(node(run, "data")).toMatchObject({ state: "active", onCall: false });
    expect(flowScene(run).edges.find((e) => e.id === "rudra>data")?.state).toBe("on");
    expect(flowScene(run).edges.find((e) => e.id === "data>gates")?.state).toBe("on");
  });

  it("is on the graph at rest, on call", () => {
    expect(idleScene().nodes.find((n) => n.id === "data")).toMatchObject({ name: "Databricks agent", onCall: true, state: "idle" });
  });
});
