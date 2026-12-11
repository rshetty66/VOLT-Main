import { describe, expect, it } from "vitest";
import { dataQuestion, dataQuestionLine, DATA_LINE } from "../shared/dataQuestion";
import { CONSULTED_TOOLS, DATA_TOOLS, ORCHESTRATOR_TOOLS, QUICK_TOOLS, SPECIALIST_TOOLS, withDataTools } from "../server/tools";
import { STARTERS } from "../src/starters";
import orchestrator from "../server/orchestrator.ts?raw";

describe("Databricks is read only for a data question (Rakesh 2026-12-10)", () => {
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
      "Show me the control gates that are failing",
      "Show the FX residual by currency for JPY",
      "Show the consolidation run for 2026-03",
      "List the close tasks still open",
      "Which instruments sit under PRD-05?",
      "Show the GAAP differences that are material",
    ]) expect(dataQuestion(p).yes, p).toBe(true);
  });

  it("keeps advisory asks about the same subjects advisory", () => {
    for (const p of [
      "Compare the FX residual for E003 with the consolidation eliminations for 2026-03 and explain what the controller should check first",
      "Design control gates for a five-day close",
      "Explain what a translation reserve is",
    ]) expect(dataQuestion(p).yes, p).toBe(false);
  });



  it("keeps the warehouse tools out of every default tool list", () => {
    for (const list of [ORCHESTRATOR_TOOLS, QUICK_TOOLS, SPECIALIST_TOOLS, CONSULTED_TOOLS]) for (const t of DATA_TOOLS) expect(list).not.toContain(t);
    expect(withDataTools(ORCHESTRATOR_TOOLS, true)).toEqual(expect.arrayContaining(DATA_TOOLS));
    expect(withDataTools(ORCHESTRATOR_TOOLS, false)).toEqual(ORCHESTRATOR_TOOLS);
  });

  it("checks the ask before the lead or a direct specialist runs, and never hands data to consulted specialists", () => {
    expect(orchestrator).toMatch(/const data = dataQuestion\(req\.prompt\)/);
    expect(orchestrator).toMatch(/tools: withDataTools\(quick \|\| direct \? QUICK_TOOLS : ORCHESTRATOR_TOOLS, data\.yes\)/);
    expect(orchestrator).toMatch(/tools: withDataTools\(SPECIALIST_TOOLS, data\.yes\)/);
    expect(orchestrator).toMatch(/tools: CONSULTED_TOOLS,/);
  });
});

describe("the data-question line", () => {
  it("parses back as yes or no", () => {
    expect(DATA_LINE.exec(dataQuestionLine({ yes: true, why: "x" }))![1]).toBe("yes");
    expect(DATA_LINE.exec(dataQuestionLine({ yes: false, why: "x" }))![1]).toBe("no");
    expect(dataQuestionLine({ yes: false, why: "x" })).not.toMatch(/agent/i);
  });
});
