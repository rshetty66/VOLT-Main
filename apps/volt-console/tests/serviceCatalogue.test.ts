import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { CATALOGUE_SOURCE, coverageByPractice, findOfferings, gapAnalysis, OFFERINGS, searchOfferings } from "../server/serviceCatalogue";
import { loadCatalog } from "../server/catalog";
import { CONSULTED_TOOLS, ORCHESTRATOR_TOOLS, QUICK_TOOLS, runLocalTool, schemas, SPECIALIST_TOOLS } from "../server/tools";

const TOOLS = new Set(["apqc_pcf", "apqc_benchmark", "score_maturity", "appraise_investment", "build_value_case", "create_file", "build_accounting_hub", "plan_finance_goal", "diagram_builder"]);
const SKILLS = path.resolve(__dirname, "../../../plugins/volt/skills");
const STUDIO = fs.readFileSync(path.resolve(__dirname, "../../ftstudio/src/ftstudio/agents/registry.py"), "utf8");

describe("service catalogue", () => {
  it("is generic: no consulting firm, client or branded product is named", () => {
    const text = fs.readFileSync(path.resolve(__dirname, "../server/knowledge/service-catalogue.json"), "utf8");
    expect(text).not.toMatch(/\bEY\b|EY[.-]|EYQ|Parthenon|Ernst|\bthe firm\b|Teva|BC Hydro|Trans Mountain/i);
    expect(OFFERINGS).toHaveLength(316);
    expect(new Set(OFFERINGS.map((o) => o.id)).size).toBe(316);
    expect(CATALOGUE_SOURCE.note).toMatch(/Generic framework/);
  });

  it("maps only to agents, skills, tools and Studio agents VOLT ships", () => {
    const catalog = loadCatalog();
    for (const o of OFFERINGS) {
      for (const a of o.agents) expect(catalog.agentById.has(a), `${o.id} agent ${a}`).toBe(true);
      for (const s of o.skills) expect(catalog.skillById.has(s) || fs.existsSync(path.join(SKILLS, s, "SKILL.md")), `${o.id} skill ${s}`).toBe(true);
      for (const t of o.tools) expect(TOOLS.has(t), `${o.id} tool ${t}`).toBe(true);
      for (const s of o.studio) expect(STUDIO, `${o.id} studio ${s}`).toContain(`agent_id="${s}"`);
      expect(["full", "partial", "gap"]).toContain(o.coverage);
      if (o.coverage !== "full") expect(o.missing.length, `${o.id} names what is missing`).toBeGreaterThan(0);
    }
  });

  it("answers which offerings have no agent, and which an agent serves", () => {
    const gaps = findOfferings({ coverage: "gap", limit: 25 });
    expect(gaps.offerings.length).toBeGreaterThan(0);
    expect(gaps.offerings.every((o) => o.coverage === "gap")).toBe(true);
    const coa = findOfferings({ agent: "coa-designer" });
    expect(coa.matched).toBeGreaterThan(0);
    expect(searchOfferings("IPO reporting readiness", OFFERINGS, 3).map((o) => o.id)).toContain("FAA-003");
    const sum = coverageByPractice().reduce((s, p) => s + p.full + p.partial + p.gap, 0);
    expect(sum).toBe(316);
  });

  it("ranks the gaps and hands back market-scan queries for web search", () => {
    const g = gapAnalysis(10);
    expect(g.ranked).toHaveLength(10);
    for (let i = 1; i < g.ranked.length; i++) expect(g.ranked[i - 1].score).toBeGreaterThanOrEqual(g.ranked[i].score);
    expect(g.market_scan.queries).toHaveLength(5);
    expect(g.market_scan.how).toMatch(/web_search/);
    expect(g.market_scan.how).toMatch(/knowledge base only if the user asks/);
  });

  it("runs as an agent tool for the lead, quick asks and specialists", () => {
    const catalog = loadCatalog();
    const r = runLocalTool(catalog, "service_catalogue", schemas.service_catalogue.parse({ gaps: true, limit: 5 }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.summary).toMatch(/^Gaps: /);
    for (const list of [ORCHESTRATOR_TOOLS, QUICK_TOOLS, SPECIALIST_TOOLS, CONSULTED_TOOLS]) expect(list).toContain("service_catalogue");
  });
});
