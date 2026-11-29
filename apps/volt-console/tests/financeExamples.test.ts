import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ARCHITECTURES, exampleCoverage, queryExamples, TAXONOMY, USE_CASES } from "../server/financeExamples";
import { findPcfElement } from "../server/pcf";
import { REPORTS } from "../server/reportInventory";
import { OFFERINGS, queryCatalogue } from "../server/serviceCatalogue";
import { loadCatalog } from "../server/catalog";
import { GOALS, planGoal } from "../server/goals";
import { CONSULTED_TOOLS, ORCHESTRATOR_TOOLS, QUICK_TOOLS, runLocalTool, schemas, SPECIALIST_TOOLS } from "../server/tools";

const DATA = path.resolve(__dirname, "../server/knowledge/finance-examples.json");
const SKILL = path.resolve(__dirname, "../../../plugins/volt/skills/finance-transformation-examples/SKILL.md");

/** Consulting firms, and the client systems, segments and environment named in the source material. */
const NAMES =
  /\bEY\b|Ernst|Deloitte|\bPwC\b|Pricewaterhouse|KPMG|Accenture|McKinsey|\bBCG\b|Capgemini|Genpact|Infosys|Wipro|Cognizant|consulting firm|\bTSYS\b|\bMBS\b|Integra\b|\bIBS\b|PeopleSoft|OBIEE|\bFSDF\b|\bFAH\b|\bS\/4|S4HANA|\bSAP\b|Smart ?View|Anaplan|Power BI|Wealth Management|\bWM\b|\bLFOs?\b|FP&M|RFDH|FBPA|SageMaker|Bedrock|Redshift|Fargate|Azure AD|CloudWatch|CodePipeline|CodeCommit|\bAWS\b|\bCDK\b|GitHub Actions|10\/23|23\/10|15 Nov/i;

describe("finance transformation examples", () => {
  it("is generic: no consulting firm, client, client system or source date is named", () => {
    for (const file of [DATA, SKILL]) {
      const text = fs.readFileSync(file, "utf8");
      const hit = text.match(NAMES);
      expect(hit?.[0], `${path.basename(file)} names ${hit?.[0]}`).toBeUndefined();
    }
  });

  it("links every use case and architecture to PCF ids, reports, agents and offerings that exist", () => {
    const catalog = loadCatalog();
    const offerings = new Set(OFFERINGS.map((o) => o.id));
    for (const x of [...USE_CASES, ...ARCHITECTURES, ...TAXONOMY]) for (const h of x.pcf) expect(findPcfElement(h), `PCF ${h}`).not.toBeNull();
    for (const x of [...USE_CASES, ...ARCHITECTURES]) for (const r of x.reports) expect(REPORTS.some((y) => y.id === r), `report ${r}`).toBe(true);
    for (const u of USE_CASES) {
      for (const a of u.agents) expect(catalog.agentById.has(a), `${u.id} agent ${a}`).toBe(true);
      for (const o of u.offerings) expect(offerings.has(o), `${u.id} offering ${o}`).toBe(true);
      if (u.coverage === "partial" || u.coverage === "gap") expect(u.missing.length, `${u.id} names what is missing`).toBeGreaterThan(0);
    }
    expect(new Set(USE_CASES.map((u) => u.id)).size).toBe(USE_CASES.length);
  });

  it("gives a worked example with current state, opportunities and future state, ids resolved", () => {
    const r = queryExamples({ id: "uc-cc-2" }) as { use_case: { name: string; pcf: string[]; reports: string[]; current_state: string[]; opportunities: string[]; future_state: string[]; human_keeps: string[] } };
    expect(r.use_case.name).toBe("Manual journal entry");
    expect(r.use_case.pcf[0]).toBe("9.3.2.2 Process journal entries [10820]");
    expect(r.use_case.reports[0]).toMatch(/^36\. Manual journal entry report/);
    for (const k of ["current_state", "opportunities", "future_state", "human_keeps"] as const) expect(r.use_case[k].length).toBeGreaterThan(0);
    const worked = USE_CASES.filter((u) => u.current_state);
    expect(worked.map((u) => u.id)).toEqual(["UC-CC-1", "UC-CC-2", "UC-FPA-1", "UC-FPA-2"]);
  });

  it("finds the right example from plain words, and sections", () => {
    const first = (q: string) => ((queryExamples({ query: q }) as { matches: { id?: string; domain?: string }[] }).matches[0] ?? {});
    expect(first("consolidate variance commentary").id).toBe("UC-CC-1");
    expect(first("journal entry requests by email").id).toBe("UC-CC-2");
    expect(first("night of close deck").id).toBe("UC-FPA-2");
    expect(first("LLMOps prompt catalogue").id).toBe("ARCH-3");
    expect(first("what treasury work can go to a shared service").domain).toBe("Treasury");
    const flow = queryExamples({ section: "data_flow" }) as { data_flow: { stage: string }[] };
    expect(flow.data_flow.map((s) => s.stage)).toEqual(["Enter", "Stage", "Organize", "Translate", "Report", "Analyze"]);
    expect((queryExamples({ id: "nope" }) as { matched: number }).matched).toBe(0);
  });

  it("feeds the planner, the service catalogue gaps and every agent tool list", () => {
    const ids = new Set([...USE_CASES, ...ARCHITECTURES].map((x) => x.id));
    for (const g of Object.values(GOALS)) for (const e of ("examples" in g ? g.examples : []) as string[]) expect(ids.has(e), e).toBe(true);
    const p = planGoal({ goals: ["close_faster"], in_client_words: "close takes too long", known: { doc_id: "D0001" } });
    expect(p.ok && p.plan.instruction).toMatch(/UC-CC-1.*finance_examples/);
    const gaps = queryCatalogue({ gaps: true }) as { use_case_examples: unknown[] };
    expect(gaps.use_case_examples).toEqual(exampleCoverage());
    const r = runLocalTool(loadCatalog(), "finance_examples", schemas.finance_examples.parse({ id: "UC-FPA-1" }));
    expect(r.ok && r.summary).toBe("UC-FPA-1 Accuracy and consistency check");
    for (const list of [ORCHESTRATOR_TOOLS, QUICK_TOOLS, SPECIALIST_TOOLS, CONSULTED_TOOLS]) expect(list).toContain("finance_examples");
  });
});
