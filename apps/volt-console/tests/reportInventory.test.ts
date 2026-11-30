import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildReport, CATEGORIES, queryInventory, reportCoverage, REPORTS, searchReports, TEMPLATES } from "../server/reportInventory";
import { loadCatalog } from "../server/catalog";
import { CONSULTED_TOOLS, ORCHESTRATOR_TOOLS, runLocalTool, schemas, SPECIALIST_TOOLS } from "../server/tools";
import { queryCatalogue } from "../server/serviceCatalogue";

const base = { client: "Northshore Bank", period: "2026-10", format: "xlsx" as const, data_source: "test data" };

describe("report inventory", () => {
  it("holds all 291 reports in categories A to L, with the stated counts", () => {
    expect(REPORTS).toHaveLength(291);
    expect(REPORTS.map((r) => r.id)).toEqual(Array.from({ length: 291 }, (_, i) => i + 1));
    expect(Object.fromEntries(CATEGORIES.map((c) => [c.id, c.count]))).toEqual({ A: 30, B: 25, C: 21, D: 18, E: 32, F: 12, G: 14, H: 47, I: 38, J: 24, K: 18, L: 12 });
  });

  it("tags reports only with agents VOLT ships, and names no consulting firm", () => {
    const catalog = loadCatalog();
    for (const r of REPORTS) {
      expect(r.agents.length, `${r.id} has an agent`).toBeGreaterThan(0);
      for (const a of r.agents) expect(catalog.agentById.has(a), `${r.id} agent ${a}`).toBe(true);
    }
    const text = fs.readFileSync(path.resolve(__dirname, "../server/knowledge/report-inventory.json"), "utf8");
    expect(text).not.toMatch(/\b(EY|PwC|KPMG|Deloitte|Accenture|McKinsey)\b/);
    for (const id of Object.keys(TEMPLATES)) expect(REPORTS.some((r) => r.id === Number(id))).toBe(true);
  });

  it("finds reports by acronym, words and id, and gives a gap note for untemplated ones", () => {
    expect(searchReports("LCR", REPORTS, 3)[0].id).toBe(165);
    expect(searchReports("IFRS 17 CSM roll-forward", REPORTS, 3)[0].id).toBe(239);
    const one = queryInventory({ id: 153 });
    expect("report" in one && one.report && "gap" in one.report && one.report.caveat).toBeTruthy();
    const d = queryInventory({ category: "D" });
    expect("reports" in d && d.reports?.length).toBe(18);
  });
});

describe("build_report", () => {
  it("builds a balancing balance sheet from a trial balance, with current profit in equity", () => {
    const rows = [
      { name: "Cash", class: "asset", balance: 500 }, { name: "Loans", class: "asset", balance: 1500 },
      { name: "Deposits", class: "liability", balance: -1600 }, { name: "Share capital", class: "equity", balance: -300 },
      { name: "Interest income", class: "revenue", balance: -250 }, { name: "Expenses", class: "expense", balance: 150 },
    ];
    const r = buildReport({ ...base, report_id: 1, data: { rows } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.checks.every((c) => c.result === "Pass")).toBe(true);
    expect(r.spec.subtitle).toMatch(/Generated from supplied data/);
    expect(r.spec.subtitle).toMatch(/IFRS · CAD/);
    expect(r.spec.tables?.[0].rows).toContainEqual(["Total assets", 2000]);
  });

  it("flags a roll-forward that does not tie, and an LCR computed with the Basel caps", () => {
    const rf = buildReport({ ...base, report_id: 239, data: { columns: ["CSM"], opening: [100], movements: [{ name: "New contracts", values: [20] }, { name: "Release", values: [-15] }], closing: [106] } });
    expect(rf.ok && rf.checks[0].result).toBe("Fail");
    const lcr = buildReport({ ...base, report_id: 165, data: { hqla: [{ name: "Cash", level: "1", amount: 100 }, { name: "Corp bonds", level: "2B", amount: 100 }], outflows: [{ name: "Retail deposits", balance: 1000, rate: 0.1 }], inflows: [{ name: "Loans", balance: 200, rate: 0.5 }] } });
    expect(lcr.ok).toBe(true);
    if (!lcr.ok) return;
    // L1 100, L2B 50 capped to 15/85 of 100 = 17.65; net outflows 100 - min(100, 75) = 25; LCR = 117.65 / 25.
    expect(lcr.headline).toMatch(/^LCR is 470\.6%/);
    expect(lcr.spec.markdown).toMatch(/confirm against OSFI/);
  });

  it("makes a labelled blank template without data, and refuses untemplated reports", () => {
    const t = buildReport({ ...base, report_id: 46 });
    expect(t.ok && t.spec.title).toMatch(/^Template: /);
    expect(t.ok && t.spec.tables?.[0].rows.length).toBe(11);
    expect(buildReport({ ...base, report_id: 153 }).ok).toBe(false);
  });

  it("runs as tools: the file is a download card, and figures must name their source", () => {
    const catalog = loadCatalog();
    const r = runLocalTool(catalog, "build_report", schemas.build_report.parse({ ...base, report_id: 33, data: { rows: [{ line: "Fees", current: 120, prior: 100 }] } }));
    expect(r.ok && r.summary).toMatch(/^Excel workbook: /);
    const { data_source: _s, ...noSource } = base;
    expect(runLocalTool(catalog, "build_report", schemas.build_report.parse({ ...noSource, report_id: 33, data: { rows: [] } })).ok).toBe(false);
    for (const list of [ORCHESTRATOR_TOOLS, SPECIALIST_TOOLS]) expect(list).toEqual(expect.arrayContaining(["report_inventory", "build_report"]));
    expect(CONSULTED_TOOLS).not.toContain("build_report");
    expect(reportCoverage().reduce((s, c) => s + c.templated, 0)).toBe(Object.keys(TEMPLATES).length);
    expect("report_templates" in queryCatalogue({ gaps: true })).toBe(true);
  });
});
