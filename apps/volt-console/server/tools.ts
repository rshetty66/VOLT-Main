/**
 * Tool surface exposed to the VOLT agents.
 *
 * Each tool has a Zod schema (used to validate model-supplied input before it
 * runs) and a JSON schema derived from it for the API. Execution of
 * `consult_agent` lives in the orchestrator because it re-enters the
 * agent loop; everything else is pure and runs here.
 */
import { runStatement, warehouseStatus } from "./warehouse.js";
import { z } from "zod";
import { estimateConsultingSpend } from "./consultingSpend.js";
import { archQualityGaps, brokenVisualBlocks, isFinanceTransformation, missingViews, needsViews } from "../shared/views.js";
import type Anthropic from "@anthropic-ai/sdk";
import { type Catalog, loadSkillBody, rankAgents, rankSkills } from "./catalog.js";
import { BENCHMARKS, appraiseInvestment, buildValueCase, compareToBenchmark, MATURITY_DIMENSIONS, scoreMaturity } from "./analytics.js";
import { templateStore } from "./templates.js";
import { lookupPcf, PCF_VERSION } from "./pcf.js";
import { OFFERINGS, PRACTICES, queryCatalogue } from "./serviceCatalogue.js";
import { BUILD_FORMATS, buildReport, CATEGORIES, queryInventory, REPORTS, TEMPLATES } from "./reportInventory.js";
import { ARCHITECTURES, queryExamples, SECTIONS, USE_CASES } from "./financeExamples.js";
import { FILE_FORMATS, FILE_LABEL, type FileSpec } from "../shared/files.js";
import { cleanTitle, editorialBlocker, processLeak } from "../shared/clientOutput.js";
import { citedKeys,type SourceRecord } from "../shared/research.js";
import { checkHub, hubSchema } from "../shared/accountingHub.js";
import { hubPage, hubTitle } from "../shared/accountingHubPage.js";
import { analyticsReport, type BookSeries } from "./quantAnalytics.js";
import { ledgerEnabled, ledgerReadTool } from "./ledger.js";
import { bigqueryTool } from "./bigqueryTools.js";

export const schemas = {
  estimate_consulting_spend: z.object({
    account_json: z.string().min(2).max(32000).describe("One account, currency, annual period and nonoverlapping spend records, as JSON matching the volt-agentic-finance skill. Use null for unknown amounts or shares."),
  }),
  find_agents: z.object({
    query: z.string().describe("What the engagement needs, in plain language (e.g. 'Oracle FCCS intercompany eliminations')."),
    limit: z.number().int().min(1).max(10).optional().describe("Max agents to return (default 5)."),
  }),
  find_skills: z.object({
    query: z.string().describe("The task or topic to find skill packs for (e.g. 'nostro reconciliation', 'IFRS 17 CSM')."),
    limit: z.number().int().min(1).max(10).optional().describe("Max skills to return (default 5)."),
  }),
  consult_agent: z.object({
    agent_id: z.string().describe("Exact VOLT agent id from the roster, e.g. 'oracle-gl-specialist'."),
    brief: z.string().describe("Self-contained brief: client context, the specific question, constraints, and the deliverable expected back."),
  }),
  load_skill: z.object({
    skill_id: z.string().describe("Skill id from find_skills or the agent's skill list, e.g. 'apqc-benchmarks'."),
    resource: z.string().optional().describe("Optional reference file inside the skill (e.g. 'references/erm-framework.md')."),
  }),
  apqc_benchmark: z.object({
    metric: z.string().describe(`Metric key or name. Keys: ${BENCHMARKS.map((b) => b.key).join(", ")}`),
    client_value: z.number().optional().describe("Client's current value in the metric's unit, to place them in a quartile."),
  }),
  apqc_pcf: z.object({
    query: z.string().trim().min(1).max(200).describe("A PCF ID (10730), a hierarchy ID (9.3) or plain words for the process (e.g. 'reconcile general ledger accounts')."),
    within: z.string().max(20).optional().describe("Only search under this element, e.g. '9.0' for Manage Financial Resources or '11.0' for risk and compliance."),
    limit: z.number().int().min(1).max(10).optional().describe("Max matches for a word search (default 5)."),
  }),
  service_catalogue: z.object({
    query: z.string().max(200).optional().describe("Plain words for the offering or topic (e.g. 'IFRS 17', 'treasury', 'IPO readiness'). Leave out to list by the filters."),
    practice: z.string().max(80).optional().describe(`Only this practice: ${PRACTICES.join("; ")}.`),
    coverage: z.enum(["full", "partial", "gap"]).optional().describe("Only offerings VOLT covers fully, partly, or not at all."),
    agent: z.string().max(80).optional().describe("Only offerings served by this VOLT agent, skill or tool id (e.g. 'coa-designer')."),
    gaps: z.boolean().optional().describe("True for the gap analysis: service families ranked by missing agents and skills, with market-scan search queries."),
    limit: z.number().int().min(1).max(25).optional().describe("Max offerings or families to return (default 10)."),
  }),
  report_inventory: z.object({
    query: z.string().max(200).optional().describe("Plain words for the report or the goal (e.g. 'LCR', 'IFRS 17 CSM roll-forward', 'month-end flux'). Leave out to list by the filters."),
    id: z.number().int().min(1).max(999).optional().describe("Inventory report number, 1 to 291, for one report in full."),
    category: z.string().max(80).optional().describe(`Only this category: a letter or name (${CATEGORIES.map((c) => `${c.id} ${c.name}`).join("; ")}).`),
    agent: z.string().max(80).optional().describe("Only reports this VOLT agent can produce (agent id)."),
    templated: z.boolean().optional().describe("True for only the reports build_report can generate."),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  finance_examples: z.object({
    query: z.string().max(200).optional().describe("Plain words for the use case, process or pattern (e.g. 'variance commentary', 'manual journal', 'shared service sourcing', 'allocation architecture')."),
    id: z.string().max(12).optional().describe("An example id for the full worked example, e.g. UC-CC-1, ARCH-1 or T1."),
    section: z.enum(SECTIONS).optional().describe("A whole section: use_cases, taxonomy (shared service vs retained), data_flow, architectures or templates."),
    limit: z.number().int().min(1).max(10).optional(),
  }),
  build_report: z.object({
    report_id: z.number().int().min(1).max(999).describe("Inventory report number with a VOLT template (report_inventory with templated=true lists them)."),
    client: z.string().trim().min(1).max(80).describe("Client or entity name as the user gave it."),
    period: z.string().trim().min(1).max(40).describe("Reporting period, e.g. '2026-10' or 'Q3 2026'."),
    format: z.enum(BUILD_FORMATS).describe("xlsx workbook (default for reports), html page, pdf, docx or csv."),
    currency: z.string().max(3).optional().describe("ISO currency; default CAD."),
    basis: z.string().max(40).optional().describe("Accounting basis; default IFRS (the primary ledger)."),
    data_source: z.string().max(160).optional().describe("Where the figures came from, e.g. the uploaded file name. Required when data is given."),
    data: z.unknown().optional().describe("The figures, only from the user's message or attached files, in the shape report_inventory gives as inputs_needed. Leave out for a blank template. Never make figures up."),
    attributes: z.record(z.string(), z.string().max(200)).optional().describe("Transformation attributes the user stated (owner, source system, automation level, EUC dependency, deadline, reconciles to GL, rationalization)."),
  }),
  score_maturity: z.object({
    scores: z
      .array(
        z.object({
          dimension: z.string().describe(`One of: ${MATURITY_DIMENSIONS.join("; ")}`),
          current: z.number().min(1).max(5),
          target: z.number().min(1).max(5).optional(),
          evidence: z.string().optional(),
        }),
      )
      .min(1),
  }),
  appraise_investment: z.object({
    initial_investment: z.number().describe("Up-front investment (positive number)."),
    cash_flows: z.array(z.number()).min(1).describe("Net cash flow per year after the investment, year 1 first."),
    discount_rate: z.number().describe("Hurdle rate as a decimal, e.g. 0.08."),
  }),
  build_value_case: z.object({
    finance_ftes: z.number(),
    loaded_cost_per_fte: z.number(),
    automation_pct: z.number().min(0).max(100).describe("Share of finance effort automated/released at steady state, 0-100."),
    one_time_investment: z.number(),
    annual_run_cost: z.number().optional(),
    ramp_years: z.number().optional(),
    horizon_years: z.number().int().min(1).max(10).optional(),
    discount_rate: z.number().optional(),
    close_days_current: z.number().optional(),
    close_days_target: z.number().optional(),
  }),
  list_templates: z.object({}),
  get_template: z.object({
    template_id: z.string().describe("Template id from list_templates."),
  }),
  create_file: z.object({
    format: z.enum(FILE_FORMATS).describe("docx Word report, pptx deck, xlsx workbook, csv data, html interactive page, slides HTML slide deck to present in a browser, pdf report, md markdown."),
    title: z.string().trim().min(1).max(160).describe("An action title: the answer in one line, not a topic (e.g. 'Close can fall from 9 to 5 days by Q3')."),
    subtitle: z.string().max(300).optional(),
    markdown: z
      .string()
      .max(200_000)
      .describe("The content as markdown: '##' sections, tables, and ```chart / ```process / ```architecture / ```taxonomy / ```lifecycle / ```mermaid blocks, which become native charts and diagrams. For pptx and slides each '##' is a slide (14 at most, one idea each, headline numbers as a kpi chart first); in slides a paragraph starting 'Notes:' becomes speaker notes. A finance transformation deck or page must carry a ```process flow, a ```taxonomy, a business and a technology reference architecture (```architecture titled 'Business reference architecture: ...' and 'Technology reference architecture: ...'), a ```lifecycle view, a ```fim, an an AI finance lens and an agentic finance platform (```architecture titled 'AI finance lens: ...' and 'Agentic finance platform: ...')."),
    tables: z
      .array(
        z.object({
          name: z.string().min(1).max(80),
          columns: z.array(z.string().max(200)).min(1).max(50),
          rows: z.array(z.array(z.union([z.string().max(5000), z.number(), z.null()])).max(50)).max(5000),
        }),
      )
      .max(20)
      .optional()
      .describe("Data sheets for xlsx (one sheet each) and csv (one file each). A text cell starting with '=' is an Excel formula, e.g. '=SUM(B2:B5)'."),
    template_id: z.string().max(80).optional().describe("Uploaded client template to style the file with (from list_templates)."),
  }),
  build_accounting_hub: z.object({
    content: z.record(z.string(), z.unknown()).describe("The page content, with the fields listed in the accounting-hub-page skill."),
  }),
  warehouse_query: z.object({
    sql: z
      .string()
      .min(8)
      .max(8000)
      .describe(
        "One read-only SQL statement against VOLT's model in Databricks: SELECT, WITH, SHOW or DESCRIBE. Tables live in workspace.registry (evt_event_catalogue, fpr_finance_taxonomy, arc_posting_rule, arc_gaap_diff, prd_coverage, fact_event, fact_journal_line, fact_instrument, stg_lifecycle_stage, ops_*_gate_results, coa_*, dim_*), workspace.registry_close (fact_close_task and the close facts), workspace.registry_gaap, workspace.registry_p2p, workspace.registry_fx and workspace.osfi_banks. One statement per call, no writes.",
      ),
    limit: z.number().int().min(1).max(200).optional().describe("Max rows to return (default 50)."),
  }),
  financial_analytics: z.object({}),
  bigquery_datasets: z.object({}).describe("List the BigQuery datasets in the configured project."),
  bigquery_schema: z.object({
    dataset: z.string().min(1).max(200).describe("Dataset id from bigquery_datasets."),
    table: z.string().min(1).max(200).describe("Table id in that dataset. Omit to list tables in the dataset."),
  }),
  bigquery_lineage: z.object({
    table: z.string().min(1).max(300).describe("Fully qualified table, e.g. 'fsdm.fct_gl_balance' — answers where its numbers come from."),
  }),
  bigquery_query: z.object({
    sql: z.string().min(5).max(20000).describe("One read-only SELECT/WITH statement over the warehouse, written from the user's prompt using bigquery_schema for exact table and column names."),
    prompt: z.string().max(500).optional().describe("The user's original plain-language question, echoed back so the reply can tie the SQL to it."),
    limit: z.number().int().min(1).max(500).optional().describe("Max rows to return (default 500)."),
  }),
} as const;

export type ToolName = keyof typeof schemas;

/** File formats that are read as a deck or a page, so they carry the required finance views. */
const DECK_FORMATS: string[] = ["pptx", "slides", "html"];

const descriptions: Record<ToolName, string> = {
  estimate_consulting_spend: "Compute gross external consulting spend, eligible scope and contestable spend from invoice or contract records. Use the volt-agentic-finance skill for the input contract. Report completeness and keep any synthetic results labelled.",
  find_agents:
    "Search the VOLT registry of 236 agents and return the best matches with layer and remit. Use when unsure which specialist owns a question.",
  find_skills:
    "Skill Finder: rank VOLT's ~390 skill packs (frameworks, methods, reference material) against a task and return the best matches. Use before load_skill when you do not already know the skill id.",
  consult_agent:
    "Delegate a focused workstream question to one VOLT specialist agent. The specialist works independently with its own methodology and returns a written deliverable. Call several in the same turn to run them in parallel when the request spans workstreams.",
  load_skill: "Load a VOLT skill pack (or one of its reference files) into context.",
  apqc_benchmark:
    "Look up an APQC finance benchmark (top quartile / median / bottom quartile) and optionally place a client value in its quartile with gap-to-median and gap-to-top-quartile.",
  apqc_pcf:
    `Look up the APQC Process Classification Framework (Cross-Industry v${PCF_VERSION}, 13 categories, about 2,000 processes): by PCF ID or hierarchy ID it returns the element, its parents, its children and APQC's metric definitions; by plain words it returns the best-matching processes. Use it to cite real PCF IDs for any process you name.`,
  service_catalogue:
    `Query VOLT's generic finance and consulting service catalogue (${OFFERINGS.length} offerings in ${PRACTICES.length} practices, plus industries), each mapped to the VOLT agents, skills, tools and Studio agents that serve it, with coverage full, partial or gap. Use it for questions such as which offerings have no agent, which agents serve an offering, or what to build next (gaps=true). For market signals on a gap, follow up with web_search on the queries it returns; search the knowledge base only when the user asks for it.`,
  report_inventory:
    `Query VOLT's corporate finance reporting inventory for financial services (${REPORTS.length} reports in ${CATEGORIES.length} categories: statements, close, AP/AR, treasury, FP&A, capital, tax, bank regulatory and management, insurance, asset management and payments, ESG and data), each with frequency, audience, typical source, the ERP and platform tools, the VOLT agents that produce it, the inputs it needs and the transformation attributes to capture. ${Object.keys(TEMPLATES).length} reports have templates that build_report generates; the rest answer with a definition and a gap note.`,
  finance_examples:
    `Built-in finance transformation reference examples (generic, no client facts): ${USE_CASES.length} agentic use cases for close, controllership and FP&A with current state, pain points, improvement opportunities, future state and what the human keeps; the shared-service versus retained sourcing taxonomy; the source-to-report data flow; ${ARCHITECTURES.length} target architectures (reporting hub and allocation, model operations, LLMOps); and templates (use-case one-pager, swim-lane stages, where agents fit, use-case screening, sourcing test). Each use case links to APQC PCF ids, inventory reports, VOLT agents and service offerings. Use it to structure a new engagement's use cases, process maps, sourcing decisions and reference architectures; rewrite every line for the client.`,
  build_report:
    "Generate a templated report from the inventory as a downloadable file, computing every total, ratio and check from the figures supplied (from the user's message or attached files only). Without data it makes a blank template, labelled as one. Returns the check failures to fix, or the file.",
  score_maturity:
    "Score the 7-dimension finance maturity model (1 Ad Hoc to 5 Leading): returns overall level, per-dimension gaps, top priority gaps and unassessed dimensions.",
  appraise_investment: "Compute NPV, IRR, payback and profitability index for an investment and its yearly cash flows.",
  build_value_case:
    "Build a finance transformation value case from FTEs, loaded cost, automation %, investment and run cost: yearly benefit ramp plus NPV/IRR/payback.",
  list_templates: "List the client Word, Excel and PowerPoint templates uploaded to VOLT, with their ids and brand fonts.",
  create_file:
    "Make a file the user can download from the chat: a Word report, PowerPoint deck, Excel workbook (with formulas), CSV, interactive web page or PDF. Use it whenever the user asks for a file, model, deck, report or export. Write consulting-grade content: an action title, the answer first (situation, complication, resolution), numbered exhibits each with a source line.",
  build_accounting_hub:
    "Build the five-tab Accounting Hub page (current state, target accounting hub, financial information model, master accounting flow by product lifecycle, migration and parallel run) for a financial services client, as an interactive web page download. Load the accounting-hub-page skill first for the method and the content fields. Returns every check failure to fix, or the page.",
  get_template:
    "Get the formatting guide of an uploaded template: theme colours and fonts, styles, page setup, slide layouts or workbook formats. Use it whenever a deliverable must match a client template.",
  warehouse_query:
    "Run one read-only SQL statement against VOLT's finance model in Databricks and return the rows with the statement, its duration and the warehouse id. Use it for every question that needs a number from the book: event counts, journal totals, Dr/Cr balance checks, FIM coverage, gate results, close tasks, OSFI return cells, P2P invoices, FX translations. Cite the statement you ran beside the figure in any report, and say plainly when a query returns nothing rather than substituting an assumption.",
  financial_analytics:
    "Quant analytics over the demo data set (VOLT Ledger's synthetic retail bank): monthly carrying balances per product book with deterministic performance, risk, mix and correlation metrics - annualised return and volatility, Sharpe, max drawdown, HHI concentration, SMA(3), 3-month momentum, cross-book correlations. Amounts are minor units in the books' originating currency (the report names it); quote them in that currency. Load the financial-analytics skill for the method before interpreting. Twelve monthly points describe FY2026; they are not a forecast.",
  bigquery_datasets:
    "List the BigQuery datasets in the configured warehouse project. First step when the user asks anything about warehouse data. Only available when BigQuery is configured (VOLT_BIGQUERY=on).",
  bigquery_schema:
    "Get the columns (name, type, mode), row count and description of one BigQuery table, or list a dataset's tables when table is omitted. Use it to write exact SQL before any bigquery_query.",
  bigquery_lineage:
    "Answer 'where does this number come from' for a warehouse table: its columns plus the finance model's lineage flows (source system, event, journal rule, GL account, statement line) when the table is part of the FSDM model. Use whenever the user asks about data lineage, provenance or traceability.",
  bigquery_query:
    "Run ONE read-only SELECT over BigQuery and return rows for a dashboard. The user's prompt is plain language: convert it to SQL yourself using bigquery_schema for exact table and column names, then call this with the sql. Then answer with a ```chart block (bar/line/donut/kpi) built from the returned rows so the console renders the dashboard - title, unit, labels, series, note. Never invent rows: if the query returns none, say so.",
};

function jsonSchema(schema: z.ZodType): Anthropic.Tool.InputSchema {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest as Anthropic.Tool.InputSchema;
}

export function toolDefs(names: ToolName[]): Anthropic.Beta.BetaTool[] {
  return names.map((name) => ({
    name,
    description: descriptions[name],
    input_schema: jsonSchema(schemas[name]) as Anthropic.Beta.BetaTool.InputSchema,
    eager_input_streaming: true,
  }));
}

export const ORCHESTRATOR_TOOLS: ToolName[] = [
  "estimate_consulting_spend",
  "find_agents",
  "find_skills",
  "consult_agent",
  "load_skill",
  "apqc_benchmark",
  "apqc_pcf",
  "service_catalogue",
  "report_inventory",
  "finance_examples",
  "build_report",
  "score_maturity",
  "appraise_investment",
  "build_value_case",
  "list_templates",
  "get_template",
  "create_file",
  "build_accounting_hub",
  "financial_analytics",
];

/** Rudra on a quick ask (see quickAsk): its own tools without the specialist bench. */
export const QUICK_TOOLS: ToolName[] = ORCHESTRATOR_TOOLS.filter((t) => t !== "consult_agent" && t !== "find_agents");

/** A specialist talking to the user directly can make files; one consulted by Rudra cannot (Rudra makes the one file). */
export const SPECIALIST_TOOLS: ToolName[] = ["find_skills", "load_skill", "apqc_benchmark", "apqc_pcf", "service_catalogue", "report_inventory", "finance_examples", "build_report", "score_maturity", "appraise_investment", "build_value_case", "estimate_consulting_spend", "list_templates", "get_template", "create_file", "build_accounting_hub", "financial_analytics"];
export const CONSULTED_TOOLS: ToolName[] = SPECIALIST_TOOLS.filter((t) => t !== "create_file" && t !== "build_accounting_hub" && t !== "build_report");

/**
 * The read-only warehouse tools. They are in no default tool list (Rakesh, 2026-12-10: Databricks only when asked).
 * The lead, or a specialist the user talks to directly, gets them only when the ask is a data question
 * (shared/dataQuestion.ts); specialists the lead consults never query.
 */
export const DATA_TOOLS: ToolName[] = ["warehouse_query", "bigquery_datasets", "bigquery_schema", "bigquery_lineage", "bigquery_query"];

/** A tool list with the warehouse tools added when the ask is a data question. */
export function withDataTools(tools: ToolName[], data: boolean): ToolName[] {
  return data ? [...tools, ...DATA_TOOLS.filter((t) => !tools.includes(t))] : tools.filter((t) => !DATA_TOOLS.includes(t));
}

/** `reply`, when set, is what the model reads back instead of the data (a made file is not echoed to it). */
export type LocalResult = { ok: true; data: unknown; summary: string; reply?: string } | { ok: false; error: string };

/** Runs every tool except consult_agent. Input must already be validated. */
export async function runConsoleTool(catalog: Catalog, name: Exclude<ToolName, "consult_agent">, input: unknown, sources?:SourceRecord[]): Promise<LocalResult> {
  if (name === "estimate_consulting_spend") {
    const parsed = schemas.estimate_consulting_spend.safeParse(input);
    return parsed.success ? estimateConsultingSpend(parsed.data.account_json) : { ok: false, error: "Supply account JSON of up to 32,000 characters." };
  }
  if (name === "warehouse_query") return warehouseQueryResult(input);
  if (name === "financial_analytics") return financialAnalyticsResult();
  if (name === "bigquery_datasets" || name === "bigquery_schema" || name === "bigquery_lineage" || name === "bigquery_query") {
    return bigqueryTool(name, input);
  }
  return runLocalTool(catalog, name, input, sources);
}

/**
 * The warehouse_query tool: one read-only statement, and its own provenance.
 *
 * The seam refuses anything that is not SELECT, WITH, SHOW or DESCRIBE, so a model cannot write
 * through this. What comes back is the rows, the statement, the duration and the warehouse id,
 * because a figure quoted in a report has to carry the query that produced it — that is the whole
 * difference between a report and an assertion.
 */
export async function warehouseQueryResult(input: unknown): Promise<LocalResult> {
  const parsed = schemas.warehouse_query.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Supply one read-only SQL statement (8 to 8000 characters)." };
  const { sql, limit } = parsed.data;
  const status = warehouseStatus();
  if (!status.configured) return { ok: false, error: `No warehouse is configured, so no query can run: ${status.reason}` };
  try {
    const result = await runStatement(sql, limit ?? 50);
    if (result.mode !== "live") return { ok: false, error: result.reason };
    const summary =
      result.rows.length === 0
        ? `No rows. ${result.duration_ms} ms on ${result.warehouse_id}.`
        : `${result.rows.length} row${result.rows.length === 1 ? "" : "s"} in ${result.duration_ms} ms on ${result.warehouse_id}: ${JSON.stringify(result.rows[0]).slice(0, 240)}`;
    return {
      ok: true,
      data: {
        statement: result.statement,
        columns: result.columns,
        rows: result.rows,
        truncated: result.truncated,
        duration_ms: result.duration_ms,
        warehouse_id: result.warehouse_id,
      },
      summary,
    };
  } catch (failure) {
    return { ok: false, error: `The warehouse refused the statement: ${(failure as Error).message}` };
  }
}

/** The financial_analytics tool: the demo data set's books through the deterministic quant engine. */
export async function financialAnalyticsResult(): Promise<LocalResult> {
  if (!ledgerEnabled()) return { ok: false, error: "VOLT Ledger is not configured, so the demo data set's analytics are unavailable. No figures are invented here." };
  const r = await ledgerReadTool("analytics_series", {});
  if (r.status !== 200) return { ok: false, error: (r.json as { error?: string }).error ?? `The analytics series failed to load (${r.status}).` };
  const data = (r.json as { data?: { ledger?: string; currency?: string; periods?: string[]; series?: { product: string; balances_minor: string[] }[] } }).data;
  const periods = data?.periods ?? [];
  const series: BookSeries[] = (data?.series ?? []).map((s) => ({ product: s.product, balances: (s.balances_minor ?? []).map(Number) }));
  const report = analyticsReport(series, periods);
  if (!report.books.length) return { ok: false, error: "The loaded model holds no retail positions, so there is no series to analyse." };
  const top = [...report.books].sort((a, b) => b.latestMinor - a.latestMinor)[0];
  const pct = (v: number | null) => (v === null ? "n/a" : `${(v * 100).toFixed(1)}%`);
  const money = (m: number) => {
    const d = m / 100;
    const abs = Math.abs(d);
    return `${d < 0 ? "-" : ""}$${abs >= 1e9 ? `${(abs / 1e9).toFixed(2)}B` : abs >= 1e6 ? `${(abs / 1e6).toFixed(2)}M` : abs >= 1e3 ? `${(abs / 1e3).toFixed(1)}K` : abs.toFixed(0)}`;
  };
  const summary = `${report.books.length} books in ${data?.currency ?? "USD"} over ${report.periods.length} months; HHI ${report.hhi.toFixed(2)}; largest ${top.product} (${money(top.latestMinor)}), share ${(top.share * 100).toFixed(0)}%, ann. vol ${pct(top.annualisedVol)}, max drawdown ${pct(top.maxDrawdown)}`;
  return { ok: true, data: { ...report, currency: data?.currency ?? "USD" }, summary };
}

export function runLocalTool(
  catalog: Catalog,
  name: Exclude<ToolName, "consult_agent" | "estimate_consulting_spend" | "financial_analytics" | "warehouse_query" | "bigquery_datasets" | "bigquery_schema" | "bigquery_lineage" | "bigquery_query">,
  input: unknown,
  sources?: SourceRecord[],
): LocalResult {
  switch (name) {
    case "find_agents": {
      const { query, limit } = input as z.infer<typeof schemas.find_agents>;
      const ranked = rankAgents(catalog, query, limit ?? 5).map(({ agent, score }) => ({
        agent_id: agent.id,
        name: agent.name,
        layer: agent.layer,
        remit: agent.description,
        relevance: Math.round(score * 10) / 10,
      }));
      return { ok: true, data: ranked, summary: ranked.map((r) => r.name).join(", ") || "no matches" };
    }
    case "find_skills": {
      const { query, limit } = input as z.infer<typeof schemas.find_skills>;
      const ranked = rankSkills(catalog, query, limit ?? 5).map(({ skill, score }) => ({
        skill_id: skill.id,
        category: skill.category,
        description: skill.description.slice(0, 300),
        resources: skill.resources.slice(0, 8),
        relevance: score,
      }));
      return { ok: true, data: ranked, summary: ranked.map((r) => r.skill_id).join(", ") || "no matches" };
    }
    case "load_skill": {
      const { skill_id, resource } = input as z.infer<typeof schemas.load_skill>;
      const skill = loadSkillBody(skill_id);
      if (!skill) {
        const near = rankSkills(catalog, skill_id.replace(/-/g, " "), 5).map((r) => r.skill.id);
        return { ok: false, error: `Skill '${skill_id}' is not shipped in this VOLT package. Closest: ${near.join(", ") || "none"}` };
      }
      if (resource) {
        const text = skill.resources[resource];
        if (!text) return { ok: false, error: `No resource '${resource}' in ${skill_id}. Available: ${Object.keys(skill.resources).join(", ") || "none"}` };
        return { ok: true, data: text, summary: `${skill_id}/${resource}` };
      }
      const refs = Object.keys(skill.resources);
      const data = skill.body + (refs.length ? `\n\n---\nReference files (load with resource=...): ${refs.join(", ")}` : "");
      return { ok: true, data, summary: `${skill_id} (${Math.round(skill.body.length / 1000)}k chars${skill.truncated ? ", truncated" : ""})` };
    }
    case "apqc_benchmark": {
      const { metric, client_value } = input as z.infer<typeof schemas.apqc_benchmark>;
      const r = compareToBenchmark(metric, client_value);
      if ("error" in r) return { ok: false, error: `${r.error}. Available: ${r.available.join(", ")}` };
      return {
        ok: true,
        data: r,
        summary: `${r.benchmark.metric}: top25 ${r.benchmark.top25} / median ${r.benchmark.median}${r.quartile ? ` → client ${r.clientValue} (${r.quartile})` : ""}`,
      };
    }
    case "apqc_pcf": {
      const r = lookupPcf(input as z.infer<typeof schemas.apqc_pcf>);
      const summary = r.match?.cite ?? ((r.matches ?? []).map((m) => m.cite).join("; ") || "no matches");
      return { ok: true, data: r, summary };
    }
    case "service_catalogue": {
      const r = queryCatalogue(input as z.infer<typeof schemas.service_catalogue>);
      const summary = "ranked" in r ? `Gaps: ${r.ranked.slice(0, 3).map((g) => g.family).join("; ")}` : `${r.matched} offerings (${r.totals.full} full, ${r.totals.partial} partial, ${r.totals.gap} gap)`;
      return { ok: true, data: r, summary };
    }
    case "report_inventory": {
      const r = queryInventory(input as z.infer<typeof schemas.report_inventory>);
      const summary = "report" in r && r.report ? `${r.report.id}. ${r.report.name} (${r.report.build})` : `${r.matched} reports`;
      return { ok: true, data: r, summary };
    }
    case "finance_examples": {
      const q = input as z.infer<typeof schemas.finance_examples>;
      const r = queryExamples(q) as Record<string, unknown>;
      const one = (r.use_case ?? r.architecture ?? r.template) as { id: string; name: string } | undefined;
      const summary = one ? `${one.id} ${one.name}` : typeof r.matched === "number" ? `${r.matched} examples` : `Examples: ${q.section ?? "overview"}`;
      return { ok: true, data: r, summary };
    }
    case "build_report": {
      const b = input as z.infer<typeof schemas.build_report>;
      if (b.data !== undefined && !b.data_source?.trim()) return { ok: false, error: "Say where the figures came from in data_source (the uploaded file or the user's message). Only supplied figures may be used." };
      const r = buildReport(b);
      if (!r.ok) return { ok: false, error: r.error };
      const fails = r.checks.filter((c) => c.result !== "Pass").map((c) => `- ${c.check}: ${c.result} (${c.detail})`);
      return { ok: true, data: r.spec, summary: `${FILE_LABEL[r.spec.format]}: ${r.spec.title}`, reply: `${r.generated ? "The report was generated from the supplied data" : "A blank template was made (no figures were supplied); say so plainly"} and is ready as a download card in the chat. Headline: ${r.headline}.${fails.length ? ` Tell the user about these checks:\n${fails.join("\n")}` : r.generated ? " Every check passed." : ""} Do not repeat the tables; summarise in two or three lines.` };
    }
    case "score_maturity": {
      const { scores } = input as z.infer<typeof schemas.score_maturity>;
      const r = scoreMaturity(scores);
      return { ok: true, data: r, summary: `Overall ${r.overall} (${r.overallLevel}); priority gaps: ${r.priorityGaps.join(", ")}` };
    }
    case "appraise_investment": {
      const i = input as z.infer<typeof schemas.appraise_investment>;
      const r = appraiseInvestment({ initialInvestment: i.initial_investment, cashFlows: i.cash_flows, discountRate: i.discount_rate });
      return { ok: true, data: r, summary: `NPV ${fmt(r.npv)}, IRR ${r.irrPct ?? "n/a"}%, payback ${r.paybackYears ?? "n/a"} yrs` };
    }
    case "build_value_case": {
      const v = input as z.infer<typeof schemas.build_value_case>;
      const r = buildValueCase({
        financeFtes: v.finance_ftes,
        loadedCostPerFte: v.loaded_cost_per_fte,
        automationPct: v.automation_pct,
        oneTimeInvestment: v.one_time_investment,
        annualRunCost: v.annual_run_cost,
        rampYears: v.ramp_years,
        horizonYears: v.horizon_years,
        discountRate: v.discount_rate,
        closeDaysCurrent: v.close_days_current,
        closeDaysTarget: v.close_days_target,
      });
      return { ok: true, data: r, summary: `Saving ${fmt(r.steadyStateAnnualSaving)}/yr, NPV ${fmt(r.npv)}, payback ${r.paybackYears ?? "n/a"} yrs` };
    }
    case "list_templates": {
      const list = templateStore()
        .list()
        .map((t) => ({ template_id: t.id, name: t.name, kind: t.kind, file: t.fileName, heading_font: t.theme?.fonts.major, body_font: t.theme?.fonts.minor }));
      return { ok: true, data: list, summary: list.length ? list.map((t) => `${t.name} (${t.kind})`).join(", ") : "no templates uploaded" };
    }
    case "get_template": {
      const { template_id } = input as z.infer<typeof schemas.get_template>;
      const t = templateStore().get(template_id);
      if (!t) return { ok: false, error: `No template '${template_id}'. Use list_templates to see the uploaded templates.` };
      return { ok: true, data: t.guide, summary: `${t.name} (${t.kind}) formatting guide` };
    }
    case "create_file": {
      const f = input as z.infer<typeof schemas.create_file>;
      // Excel and CSV files also get this run's analytics results as data sheets (added by the console), so they may come with no content of their own.
      if (f.format !== "csv" && f.format !== "xlsx" && !f.markdown.trim() && !f.tables?.length) return { ok: false, error: "The file has no content: give markdown or tables." };
      if (f.template_id && !templateStore().get(f.template_id)) return { ok: false, error: `No template '${f.template_id}'. Use list_templates to see the uploaded templates.` };
      const content=[f.title,f.subtitle,f.markdown,JSON.stringify(f.tables??[])].join("\n");
      const blocker=editorialBlocker(content);
      if(blocker)return {ok:false,error:blocker};
      if(sources){const known=new Set(sources.map(s=>s.key)),missing=citedKeys(content).filter(k=>!known.has(k));
        if(missing.length)return {ok:false,error:`Unknown source keys: ${missing.join(", ")}. Verify the underlying claims against retrieved sources or state the limitation before producing the file.`};}
      const title=cleanTitle(f.title);
      if(!title)return {ok:false,error:"Give the file a meaningful plain-text title."};
      // A finance transformation deck or page is checked before it is made: the four required views and a process
      // flow, at most 14 slides, and no talk of the chat in the client's file.
      const leak = f.format === "csv" || f.format === "xlsx" ? undefined : processLeak(content);
      if (leak) return { ok: false, error: `Before this file is made, fix this and call again:\n- ${leak}` };
      if ((DECK_FORMATS.includes(f.format) && isFinanceTransformation(`${f.title}\n${f.markdown.slice(0, 4000)}`)) || (f.format === "docx" && needsViews("doc", `${f.title}\n${f.markdown.slice(0, 4000)}`))) {
        const gaps = missingViews(f.markdown);
        const slides = (f.markdown.match(/^## /gm) ?? []).length;
        if (slides > 14 && f.format !== "docx") gaps.push(`it has ${slides} '##' slides; condense to 14 or fewer, one idea per slide, merging sections that make the same point`);
        if (/\b(download card|card above|in this chat|interactive page is)\b/i.test(f.markdown)) gaps.push("it talks about the chat or the download card; the file is for the client, so say nothing about how it was delivered");
        if (gaps.length) return { ok: false, error: `Before this file is made, add what it lacks and call again:\n${gaps.map((g) => `- ${g}`).join("\n")}` };
      }
      // A block that would draw as an empty box, or a target architecture where nothing changes, must not ship
      // (the Product-to-GL deck of 2026-11-30 carried three empty figures and four all-(kept) stacks).
      if (["html", "slides", "pptx", "docx"].includes(f.format)) {
        const quality = [...brokenVisualBlocks(f.markdown), ...archQualityGaps(f.markdown)];
        if (quality.length) return { ok: false, error: `Before this file is made, fix these and call again:\n${quality.map((g) => `- ${g}`).join("\n")}` };
      }
      const spec: FileSpec = { format: f.format, title, subtitle: f.subtitle, markdown: f.markdown, tables: f.tables, templateId: f.template_id };
      const label = `${FILE_LABEL[f.format]}: ${title}`;
      return { ok: true, data: spec, summary: label, reply: `${label} is ready as a download card in the chat. Do not repeat its content; summarise it in two or three lines.` };
    }
    case "build_accounting_hub": {
      const parsed = hubSchema.safeParse((input as z.infer<typeof schemas.build_accounting_hub>).content);
      if (!parsed.success) return { ok: false, error: `Fix the content and call again:\n${parsed.error.issues.map((i) => `- ${i.path.join(".")}: ${i.message}`).join("\n")}` };
      const hub = parsed.data;
      const failures = checkHub(hub, hubPage(hub));
      if (failures.length) return { ok: false, error: `The page failed ${failures.length} check${failures.length > 1 ? "s" : ""}. Fix every one and call again:\n${failures.map((f) => `- ${f}`).join("\n")}` };
      const spec: FileSpec = { format: "html", title: hubTitle(hub), markdown: "", hub };
      const review = hub.confirm.map((c) => `- ${c.area.replace(/_/g, " ")}: ${c.item}`).join("\n");
      return { ok: true, data: spec, summary: `Accounting Hub page: ${hub.client.name}`, reply: `The page passed every check and is ready as a download card in the chat. Summarise it in two or three lines, then list these review items for the person to resolve before any client-facing use:\n${review}` };
    }
  }
}

export function fmt(n: number): string {
  const abs = Math.abs(n);
  const s = abs >= 1e9 ? `${(abs / 1e9).toFixed(2)}B` : abs >= 1e6 ? `${(abs / 1e6).toFixed(2)}M` : abs >= 1e3 ? `${(abs / 1e3).toFixed(1)}K` : abs.toFixed(0);
  return `${n < 0 ? "-" : ""}$${s}`;
}
