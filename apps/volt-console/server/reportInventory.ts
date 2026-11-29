/**
 * Corporate finance reporting inventory for financial services (291 reports in categories A to L) and the report
 * builder that makes the highest-value ones on the fly. The data is server/knowledge/report-inventory.json: each report
 * with its category, frequency, audience, typical source and the VOLT agents that can produce it, plus the ERP and
 * platform mapping, the transformation attributes and the caveats.
 *
 * A report with a template here is generated from figures the user supplied (an uploaded trial balance, a roll-forward,
 * an LCR schedule): every total, ratio and check is computed in this file, never by the model, and the file says it
 * was generated from supplied data. With no figures it is a blank template, labelled as one. Every other report answers
 * with its definition, the inputs it needs, its source systems and a gap note. Figures are never invented.
 */
import { z } from "zod";
import data from "./knowledge/report-inventory.json" with { type: "json" };
import type { ExportTable } from "../shared/export.js";
import type { FileFormat, FileSpec } from "../shared/files.js";

export interface Report {
  id: number;
  category: string;
  name: string;
  frequency: string;
  audience: string;
  source: string;
  agents: string[];
  regulatory?: boolean;
}
export interface Category { id: string; name: string; source: string; count: number }

export const INVENTORY_SOURCE = data.source;
export const REPORTS = data.reports as Report[];
export const CATEGORIES = data.categories as Category[];
export const PLATFORMS = data.platforms;
export const ATTRIBUTES = data.attributes;
export const CAVEATS = data.caveats;
const LEGEND = data.legend as Record<string, string>;

type Kind = "trial_balance" | "balance_sheet" | "income_statement" | "flux" | "variance" | "rollforward" | "lcr" | "nsfr";
interface Template { kind: Kind; inputs: string; columns?: string[]; movements?: string[] }

const ROLL = "columns (the components, e.g. Stage 1, Stage 2, Stage 3), opening per column, movements [{name, values per column}] and, if reported, closing per column to check against";
/** The reports VOLT generates from supplied data. The rest answer with their definition and a gap note. */
export const TEMPLATES: Record<number, Template> = {
  1: { kind: "balance_sheet", inputs: "trial balance rows {name, class (asset, liability, equity, revenue, expense), balance (debit positive), line (optional statement line), prior (optional)}" },
  2: { kind: "income_statement", inputs: "trial balance rows {name, class (revenue or expense), balance (debit positive), line (optional), prior (optional)}" },
  18: { kind: "trial_balance", inputs: "rows {account, name, debit, credit} or {account, name, balance (debit positive)}, for all entities after eliminations" },
  19: { kind: "trial_balance", inputs: "rows {account, name, debit, credit} or {account, name, balance (debit positive)} for one legal entity, adjustments included" },
  33: { kind: "flux", inputs: "rows {line, current, prior, explanation (optional)}, threshold_pct (default 10) and threshold_amount (default 0)" },
  43: { kind: "rollforward", inputs: ROLL, columns: ["Cost", "Accumulated depreciation"], movements: ["Additions", "Disposals", "Depreciation", "Impairment", "Transfers"] },
  44: { kind: "rollforward", inputs: ROLL, columns: ["Right-of-use asset", "Lease liability"], movements: ["New leases", "Remeasurements", "Depreciation", "Interest", "Payments", "Terminations"] },
  46: { kind: "rollforward", inputs: ROLL, columns: ["Stage 1", "Stage 2", "Stage 3"], movements: ["Transfers to Stage 1", "Transfers to Stage 2", "Transfers to Stage 3", "New originations", "Derecognitions and repayments", "Remeasurement", "Model and overlay changes", "Write-offs", "FX and other"] },
  95: { kind: "variance", inputs: "rows {line, actual, budget, prior (optional), type (revenue or cost)} and kpis {name, actual, target (optional), unit (optional)}" },
  96: { kind: "variance", inputs: "rows {line, actual, budget, type (revenue or cost)}" },
  97: { kind: "variance", inputs: "rows {line, actual, budget (the forecast), prior (prior year), type (revenue or cost)}" },
  165: { kind: "lcr", inputs: "hqla {name, level (1, 2A, 2B), amount, haircut (optional)}, outflows {name, balance, rate}, inflows {name, balance, rate}; rates from the applicable instructions" },
  166: { kind: "nsfr", inputs: "asf {name, amount, factor}, rsf {name, amount, factor}; factors from the applicable instructions" },
  175: { kind: "lcr", inputs: "hqla {name, level (1, 2A, 2B), amount, haircut (optional)}, outflows {name, balance, rate}, inflows {name, balance, rate}; rates from the OSFI LAR instructions in force" },
  210: { kind: "rollforward", inputs: ROLL, columns: ["Stage 1", "Stage 2", "Stage 3"], movements: ["Provision charge", "Write-offs", "Recoveries", "Unwind of discount", "FX and other"] },
  239: { kind: "rollforward", inputs: ROLL, columns: ["CSM"], movements: ["New contracts recognised", "Interest accreted", "Changes in estimates adjusting the CSM", "Release for services provided", "FX and other"] },
  240: { kind: "rollforward", inputs: ROLL, columns: ["Risk adjustment"], movements: ["New contracts recognised", "Changes relating to future service", "Release for risk expired", "Changes relating to past service", "Finance expense", "FX and other"] },
  263: { kind: "rollforward", inputs: ROLL, columns: ["AUM"], movements: ["Gross inflows", "Gross outflows", "Market movement", "FX", "Acquisitions and other"] },
};

/** What a report without a template needs, by category. */
const CATEGORY_INPUTS: Record<string, string> = {
  A: "GL balances by entity, consolidation and elimination entries, disclosure data from subledgers, prior-period comparatives",
  B: "close calendar and task status, reconciliation register, journal listing with preparer and approver, subledger balances",
  C: "AP and AR subledger open items with due dates, vendor and customer masters, payment and receipt files",
  D: "bank balances and statements, cash forecast by entity, debt and facility register, hedge and derivative positions",
  E: "actuals by cost centre and line of business, budget and forecast versions, drivers, headcount",
  F: "project and capex register, budgets, actuals to date, cash flow forecasts per project",
  G: "tax engine and GL data, tax return workpapers, GRC issue and control registers",
  H: "the return's current instructions and form layout, GL and subledger data at the return's grain, GL-to-return line mapping",
  I: "core banking, loan and deposit subledgers, risk engine outputs, ALM cash flows, FTP curves",
  J: "IFRS 17 engine outputs by portfolio and cohort, actuarial assumptions, policy administration and claims data",
  K: "fund accounting, NAV and holdings data, client and trade records, fee schedules, payment platform volumes",
  L: "ESG metrics and emission factors, data quality and lineage logs, the report and EUC registers, cost allocations",
};

const STOP = new Set(["and", "the", "for", "with", "of", "to", "in", "a", "an", "on", "by", "or", "report", "reports", "reporting"]);
const stem = (w: string) => w.replace(/(ations|ation|ings|ing|ions|ion|ies|es|ed|s)$/, "").slice(0, 7);
const terms = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
const index = REPORTS.map((r) => ({ r, name: new Set(terms(r.name)), body: new Set(terms(`${r.audience} ${r.source} ${catName(r.category)}`)) }));
function catName(id: string) { return CATEGORIES.find((c) => c.id === id)?.name ?? id; }
const findCategory = (c?: string) => (c ? CATEGORIES.find((x) => x.id.toLowerCase() === c.toLowerCase() || x.name.toLowerCase().includes(c.toLowerCase())) : undefined);

/** Reports ranked by shared words (name words count three times); an exact acronym such as LCR or CSM counts five. */
export function searchReports(query: string, list: Report[] = REPORTS, limit = 10): Report[] {
  const q = [...new Set(terms(query))];
  if (!q.length) return [];
  const allowed = new Set(list);
  const acr = (query.match(/\b[A-Z][A-Z0-9-]{1,}\b/g) ?? []).map((a) => a.toLowerCase());
  return index
    .filter(({ r }) => allowed.has(r))
    .map(({ r, name, body }) => ({ r, score: q.reduce((s, t) => s + (name.has(t) ? 3 : body.has(t) ? 1 : 0), 0) + acr.reduce((s, a) => s + (new RegExp(`\\b${a}\\b`, "i").test(r.name) ? 5 : 0), 0) + (TEMPLATES[r.id] ? 0.5 : 0) }))
    .filter((x) => x.score > 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.r);
}

const freqWords = (f: string) => f.split("/").map((k) => LEGEND[k.trim()] ?? k.trim()).join(" or ");
const short = (r: Report) => ({ id: r.id, name: r.name, category: `${r.category}. ${catName(r.category)}`, frequency: freqWords(r.frequency), audience: r.audience, agents: r.agents, build: TEMPLATES[r.id] ? "generate with build_report" : "definition only" });

/** One report in full: definition, inputs, source systems, agents, and either its template or the gap note. */
export function reportCard(r: Report) {
  const t = TEMPLATES[r.id];
  return {
    ...short(r),
    typical_source: r.source,
    platforms: PLATFORMS.map((p) => `${p.platform}: ${p.tools}`),
    inputs_needed: t ? t.inputs : CATEGORY_INPUTS[r.category],
    ...(t ? { template: { kind: t.kind, columns: t.columns, movements: t.movements } } : { gap: "No VOLT template yet. VOLT can define the layout and inputs and draft it with create_file from figures the user supplies; a reusable template is a build item." }),
    attributes_to_capture: ATTRIBUTES,
    ...(r.regulatory ? { caveat: CAVEATS[1] } : {}),
  };
}

/** Templated versus definition-only reports by category, for the service catalogue gap analysis. */
export function reportCoverage() {
  return CATEGORIES.map((c) => {
    const list = REPORTS.filter((r) => r.category === c.id);
    return { category: `${c.id}. ${c.name}`, reports: list.length, templated: list.filter((r) => TEMPLATES[r.id]).length };
  });
}

type InventoryQuery = { query?: string; id?: number; category?: string; agent?: string; templated?: boolean; limit?: number };
export function queryInventory(input: InventoryQuery) {
  const source = { inventory: `${INVENTORY_SOURCE.name} (${INVENTORY_SOURCE.version})`, note: INVENTORY_SOURCE.note };
  if (input.id !== undefined) {
    const r = REPORTS.find((x) => x.id === input.id);
    return r ? { report: reportCard(r), source } : { matched: 0, hint: `No report ${input.id}; ids run 1 to ${REPORTS.length}.`, source };
  }
  let list = REPORTS;
  const cat = findCategory(input.category);
  if (cat) list = list.filter((r) => r.category === cat.id);
  if (input.agent) list = list.filter((r) => r.agents.includes(input.agent!));
  if (input.templated) list = list.filter((r) => TEMPLATES[r.id]);
  const hits = input.query?.trim() ? searchReports(input.query, list, input.limit ?? 8) : list.slice(0, input.limit ?? 25);
  if (hits.length === 1 || (input.query && hits.length && TEMPLATES[hits[0].id])) return { matched: hits.length, report: reportCard(hits[0]), others: hits.slice(1).map(short), source };
  return { matched: input.query?.trim() ? hits.length : list.length, reports: hits.map(short), categories: CATEGORIES.map((c) => `${c.id}. ${c.name} (${c.count})`), hint: hits.length ? "Ask with id for one report in full." : "No report matches; try other words or a category.", source };
}

// ---------------------------------------------------------------------------------------------------------------
// Report builder: deterministic figures and checks from supplied data.

const n = z.number().finite();
const TB_ROW = z.object({ account: z.string().max(40).optional(), name: z.string().max(160), class: z.enum(["asset", "liability", "equity", "revenue", "expense"]).optional(), line: z.string().max(120).optional(), debit: n.optional(), credit: n.optional(), balance: n.optional(), prior: n.optional() });
const DATA: Record<Kind, z.ZodType> = {
  trial_balance: z.object({ rows: z.array(TB_ROW).min(1).max(5000) }),
  balance_sheet: z.object({ rows: z.array(TB_ROW.extend({ class: TB_ROW.shape.class.unwrap() })).min(1).max(5000) }),
  income_statement: z.object({ rows: z.array(TB_ROW.extend({ class: TB_ROW.shape.class.unwrap() })).min(1).max(5000) }),
  flux: z.object({ rows: z.array(z.object({ line: z.string().max(160), current: n, prior: n, explanation: z.string().max(500).optional() })).min(1).max(2000), threshold_pct: n.min(0).optional(), threshold_amount: n.min(0).optional() }),
  variance: z.object({ rows: z.array(z.object({ line: z.string().max(160), actual: n, budget: n, prior: n.optional(), type: z.enum(["revenue", "cost"]).optional() })).min(1).max(2000), kpis: z.array(z.object({ name: z.string().max(120), actual: n, target: n.optional(), unit: z.string().max(20).optional() })).max(30).optional() }),
  rollforward: z.object({ columns: z.array(z.string().max(60)).min(1).max(12), opening: z.array(n), movements: z.array(z.object({ name: z.string().max(120), values: z.array(n) })).min(1).max(40), closing: z.array(n).optional() }),
  lcr: z.object({ hqla: z.array(z.object({ name: z.string().max(120), level: z.enum(["1", "2A", "2B"]), amount: n.min(0), haircut: n.min(0).max(1).optional() })).min(1).max(200), outflows: z.array(z.object({ name: z.string().max(120), balance: n.min(0), rate: n.min(0).max(1) })).min(1).max(300), inflows: z.array(z.object({ name: z.string().max(120), balance: n.min(0), rate: n.min(0).max(1) })).max(300).default([]) }),
  nsfr: z.object({ asf: z.array(z.object({ name: z.string().max(120), amount: n.min(0), factor: n.min(0).max(1) })).min(1).max(300), rsf: z.array(z.object({ name: z.string().max(120), amount: n.min(0), factor: n.min(0).max(1) })).min(1).max(300) }),
};

const c2 = (x: number) => Math.round(x * 100) / 100;
const sum = (xs: number[]) => c2(xs.reduce((s, x) => s + x, 0));
const pct = (x: number) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`;
const money = (x: number, cur: string) => { const a = Math.abs(x); const s = a >= 1e9 ? `${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a.toLocaleString("en-CA", { maximumFractionDigits: 0 }); return `${x < 0 ? "-" : ""}${cur} ${s}`; };
type Check = { check: string; result: "Pass" | "Fail" | "Review"; detail: string };
type Built = { headline: string; tables: ExportTable[]; checks: Check[] };
const tie = (name: string, a: number, b: number, what: string): Check => ({ check: name, result: Math.abs(c2(a - b)) <= 0.01 ? "Pass" : "Fail", detail: `${what}: difference ${c2(a - b)}` });

function bal(r: z.infer<typeof TB_ROW>) { return c2(r.balance ?? (r.debit ?? 0) - (r.credit ?? 0)); }
/** Natural sign: assets and expenses debit positive; liabilities, equity and revenue credit positive. */
const natural = (cls: string, b: number) => (cls === "asset" || cls === "expense" ? b : -b);

function grouped(rows: z.infer<typeof TB_ROW>[], cls: string, prior: boolean) {
  const m = new Map<string, { cur: number; prior: number }>();
  for (const r of rows.filter((x) => x.class === cls)) {
    const k = r.line || r.name;
    const v = m.get(k) ?? { cur: 0, prior: 0 };
    v.cur = c2(v.cur + natural(cls, bal(r)));
    v.prior = c2(v.prior + natural(cls, r.prior ?? 0));
    m.set(k, v);
  }
  return [...m.entries()].map(([k, v]) => (prior ? [k, v.cur, v.prior] : [k, v.cur]));
}

function build(kind: Kind, d: any, cur: string): Built {
  switch (kind) {
    case "trial_balance": {
      const rows = (d.rows as z.infer<typeof TB_ROW>[]).map((r) => { const b = bal(r); return [r.account ?? "", r.name, r.class ?? "", b > 0 ? b : 0, b < 0 ? -b : 0]; });
      const dr = sum(rows.map((r) => r[3] as number)), cr = sum(rows.map((r) => r[4] as number));
      return { headline: `Trial balance ${Math.abs(dr - cr) <= 0.01 ? "balances" : "does not balance"}: debits ${money(dr, cur)}, credits ${money(cr, cur)}`, tables: [{ name: "Trial balance", columns: ["Account", "Name", "Class", "Debit", "Credit"], rows: [...rows, ["Total", "", "", dr, cr]] }], checks: [tie("Debits equal credits", dr, cr, "debits less credits")] };
    }
    case "balance_sheet": {
      const p = d.rows.some((r: any) => r.prior !== undefined);
      const cols = p ? ["Line", "Current", "Prior"] : ["Line", "Current"];
      const a = grouped(d.rows, "asset", p), l = grouped(d.rows, "liability", p), e = grouped(d.rows, "equity", p);
      const tot = (rs: (string | number)[][], i: number) => sum(rs.map((r) => r[i] as number));
      const pl = (i: number) => c2(tot(grouped(d.rows, "revenue", p), i) - tot(grouped(d.rows, "expense", p), i));
      if (d.rows.some((r: any) => r.class === "revenue" || r.class === "expense")) e.push(p ? ["Current period profit (not yet closed to retained earnings)", pl(1), pl(2)] : ["Current period profit (not yet closed to retained earnings)", pl(1)]);
      const row = (label: string, i: number[]) => [label, ...i];
      const ta = [tot(a, 1), ...(p ? [tot(a, 2)] : [])], tl = [tot(l, 1), ...(p ? [tot(l, 2)] : [])], te = [tot(e, 1), ...(p ? [tot(e, 2)] : [])];
      const rows = [["Assets", ...cols.slice(1).map(() => null)], ...a, row("Total assets", ta), ["Liabilities", ...cols.slice(1).map(() => null)], ...l, row("Total liabilities", tl), ["Equity", ...cols.slice(1).map(() => null)], ...e, row("Total equity", te), row("Total liabilities and equity", tl.map((x, i) => c2(x + te[i])))];
      const checks = [tie("Assets equal liabilities plus equity", ta[0], tl[0] + te[0], "current period")];
      if (p) checks.push(tie("Assets equal liabilities plus equity (prior)", ta[1], tl[1] + te[1], "prior period"));
      return { headline: `Total assets ${money(ta[0], cur)}; the statement ${checks.every((c) => c.result === "Pass") ? "balances" : "does not balance"}`, tables: [{ name: "Statement of financial position", columns: cols, rows }], checks };
    }
    case "income_statement": {
      const p = d.rows.some((r: any) => r.prior !== undefined);
      const cols = p ? ["Line", "Current", "Prior"] : ["Line", "Current"];
      const rv = grouped(d.rows, "revenue", p), ex = grouped(d.rows, "expense", p);
      const t = (rs: (string | number)[][], i: number) => sum(rs.map((r) => r[i] as number));
      const idx = p ? [1, 2] : [1];
      const net = idx.map((i) => c2(t(rv, i) - t(ex, i)));
      const skipped = d.rows.filter((r: any) => r.class !== "revenue" && r.class !== "expense").length;
      const rows = [["Revenue", ...idx.map(() => null)], ...rv, ["Total revenue", ...idx.map((i) => t(rv, i))], ["Expenses", ...idx.map(() => null)], ...ex, ["Total expenses", ...idx.map((i) => t(ex, i))], ["Net income", ...net]];
      const checks: Check[] = [tie("Net income equals revenue less expenses", net[0], t(rv, 1) - t(ex, 1), "current period")];
      if (skipped) checks.push({ check: "Balance sheet rows left out", result: "Review", detail: `${skipped} asset, liability or equity rows are not part of the income statement` });
      return { headline: `Net income ${money(net[0], cur)} on revenue of ${money(t(rv, 1), cur)}`, tables: [{ name: "Income statement", columns: cols, rows }], checks };
    }
    case "flux": {
      const tp = d.threshold_pct ?? 10, ta = d.threshold_amount ?? 0;
      const rows = d.rows.map((r: any) => { const v = c2(r.current - r.prior), pc = r.prior ? v / Math.abs(r.prior) : null; const flag = Math.abs(v) >= ta && (pc === null ? v !== 0 : Math.abs(pc) * 100 >= tp); return [r.line, c2(r.current), c2(r.prior), v, pc === null ? "n/a" : pct(pc), flag ? "Explain" : "", r.explanation ?? ""]; });
      const open = rows.filter((r: any) => r[5] && !r[6]).length, flagged = rows.filter((r: any) => r[5]).length;
      return { headline: `${flagged} of ${rows.length} lines move past the threshold; ${open} still need an explanation`, tables: [{ name: "Flux review", columns: ["Line", "Current", "Prior", "Variance", "Variance %", "Flag", "Explanation"], rows }], checks: [{ check: `Lines past ${tp}% and ${cur} ${ta} explained`, result: open ? "Review" : "Pass", detail: `${flagged} flagged, ${open} without an explanation` }] };
    }
    case "variance": {
      const hasPrior = d.rows.some((r: any) => r.prior !== undefined);
      const rows = d.rows.map((r: any) => { const v = c2(r.actual - r.budget); const fav = r.type === "cost" ? v <= 0 : v >= 0; return [r.line, c2(r.actual), c2(r.budget), v, r.budget ? pct(v / Math.abs(r.budget)) : "n/a", r.type ? (fav ? "Favourable" : "Unfavourable") : "", ...(hasPrior ? [r.prior ?? null, r.prior !== undefined ? c2(r.actual - r.prior) : null] : [])]; });
      const tables: ExportTable[] = [{ name: "Actual vs plan", columns: ["Line", "Actual", "Plan", "Variance", "Variance %", "Direction", ...(hasPrior ? ["Prior year", "vs prior year"] : [])], rows }];
      if (d.kpis?.length) tables.unshift({ name: "Headline KPIs", columns: ["KPI", "Actual", "Target", "Unit", "Status"], rows: d.kpis.map((k: any) => [k.name, k.actual, k.target ?? null, k.unit ?? "", k.target === undefined ? "" : k.actual >= k.target ? "On or above target" : "Below target"]) });
      const unfav = rows.filter((r: any) => r[5] === "Unfavourable").length;
      const big = [...rows].sort((a: any, b: any) => Math.abs(b[3]) - Math.abs(a[3]))[0];
      return { headline: `Largest variance is ${big[0]} at ${money(big[3], cur)}; ${unfav} lines are unfavourable to plan`, tables, checks: [{ check: "Lines typed as revenue or cost", result: rows.every((r: any) => r[5]) ? "Pass" : "Review", detail: "untyped lines show no favourable or unfavourable direction" }] };
    }
    case "rollforward": {
      const k = d.columns.length;
      const bad = [d.opening, ...d.movements.map((m: any) => m.values), ...(d.closing ? [d.closing] : [])].some((v: number[]) => v.length !== k);
      if (bad) throw new Error(`opening, every movement and closing need exactly ${k} values, one per column (${d.columns.join(", ")})`);
      const closing = d.columns.map((_: string, i: number) => sum([d.opening[i], ...d.movements.map((m: any) => m.values[i])]));
      const total = (v: number[]) => (k > 1 ? [sum(v)] : []);
      const cols = ["Movement", ...d.columns, ...(k > 1 ? ["Total"] : [])];
      const rows = [["Opening balance", ...d.opening.map(c2), ...total(d.opening)], ...d.movements.map((m: any) => [m.name, ...m.values.map(c2), ...total(m.values)]), ["Closing balance", ...closing, ...total(closing)]];
      const checks: Check[] = d.closing ? d.columns.map((c: string, i: number) => tie(`Closing ties to reported: ${c}`, closing[i], d.closing[i], "computed less reported")) : [{ check: "Closing ties to reported", result: "Review", detail: "no reported closing was supplied, so the computed closing is unchecked" }];
      if (d.closing) rows.push(["Reported closing", ...d.closing.map(c2), ...total(d.closing)]);
      return { headline: `Closing balance ${money(sum(closing), cur)} from ${money(sum(d.opening), cur)} opening${d.closing ? (checks.every((c) => c.result === "Pass") ? ", tying to the reported closing" : ", not tying to the reported closing") : ""}`, tables: [{ name: "Roll-forward", columns: cols, rows }], checks };
    }
    case "lcr": {
      const HAIR: Record<string, number> = { "1": 0, "2A": 0.15, "2B": 0.5 };
      const adj = (lv: string) => sum(d.hqla.filter((h: any) => h.level === lv).map((h: any) => h.amount * (1 - (h.haircut ?? HAIR[lv]))));
      const l1 = adj("1"), l2a = adj("2A"), l2b = adj("2B");
      // Basel LCR caps: Level 2B at 15% and Level 2 at 40% of the stock, applied through the adjustment formula.
      const cap15 = Math.max(l2b - (15 / 85) * (l1 + l2a), l2b - (15 / 60) * l1, 0);
      const cap40 = Math.max(l2a + l2b - cap15 - (2 / 3) * l1, 0);
      const stock = c2(l1 + l2a + l2b - cap15 - cap40);
      const out = sum(d.outflows.map((o: any) => o.balance * o.rate)), inf = sum(d.inflows.map((o: any) => o.balance * o.rate));
      const capIn = c2(Math.min(inf, 0.75 * out)), net = c2(out - capIn);
      if (net <= 0) throw new Error("net cash outflows are zero or negative; check the outflow balances and rates");
      const ratio = stock / net;
      const lines = (rs: any[], k: string) => rs.map((r) => [r.name, c2(r[k]), k === "amount" ? (r.haircut ?? HAIR[r.level]) : r.rate, c2(k === "amount" ? r.amount * (1 - (r.haircut ?? HAIR[r.level])) : r.balance * r.rate)]);
      return {
        headline: `LCR is ${pct(ratio)}, ${ratio >= 1 ? "above" : "below"} the 100% Basel minimum`,
        tables: [
          { name: "LCR summary", columns: ["Component", "Amount"], rows: [["Level 1 assets (after haircuts)", l1], ["Level 2A assets (after haircuts)", l2a], ["Level 2B assets (after haircuts)", l2b], ["Cap adjustment (Level 2B 15%)", c2(-cap15)], ["Cap adjustment (Level 2 40%)", c2(-cap40)], ["Total stock of HQLA", stock], ["Total cash outflows", out], ["Total cash inflows", inf], ["Inflows allowed (capped at 75% of outflows)", capIn], ["Net cash outflows", net], ["LCR", pct(ratio)]] },
          { name: "HQLA", columns: ["Asset", "Market value", "Haircut %", "Weighted"], rows: lines(d.hqla, "amount") },
          { name: "Outflows", columns: ["Item", "Balance", "Run-off rate %", "Weighted"], rows: lines(d.outflows, "balance") },
          { name: "Inflows", columns: ["Item", "Balance", "Inflow rate %", "Weighted"], rows: lines(d.inflows, "balance") },
        ],
        checks: [{ check: "LCR at or above 100%", result: ratio >= 1 ? "Pass" : "Fail", detail: `LCR ${pct(ratio)}; confirm the applicable minimum and rates in the current instructions` }, { check: "Inflow cap applied", result: "Pass", detail: inf > 0.75 * out ? "inflows capped at 75% of outflows" : "inflows below the cap" }],
      };
    }
    case "nsfr": {
      const w = (rs: any[]) => rs.map((r) => [r.name, c2(r.amount), r.factor, c2(r.amount * r.factor)]);
      const asf = sum(d.asf.map((r: any) => r.amount * r.factor)), rsf = sum(d.rsf.map((r: any) => r.amount * r.factor));
      if (rsf <= 0) throw new Error("required stable funding is zero; check the RSF amounts and factors");
      const ratio = asf / rsf;
      return { headline: `NSFR is ${pct(ratio)}, ${ratio >= 1 ? "above" : "below"} the 100% Basel minimum`, tables: [{ name: "NSFR summary", columns: ["Component", "Amount"], rows: [["Available stable funding", asf], ["Required stable funding", rsf], ["NSFR", pct(ratio)]] }, { name: "ASF", columns: ["Item", "Amount", "ASF factor %", "Weighted"], rows: w(d.asf) }, { name: "RSF", columns: ["Item", "Amount", "RSF factor %", "Weighted"], rows: w(d.rsf) }], checks: [{ check: "NSFR at or above 100%", result: ratio >= 1 ? "Pass" : "Fail", detail: `NSFR ${pct(ratio)}; confirm the applicable minimum and factors in the current instructions` }] };
    }
  }
}

/** The empty layout of a template, so a report can be handed over before figures exist. */
function blank(t: Template): ExportTable[] {
  if (t.kind === "rollforward") return [{ name: "Roll-forward", columns: ["Movement", ...t.columns!, ...(t.columns!.length > 1 ? ["Total"] : [])], rows: ["Opening balance", ...t.movements!, "Closing balance"].map((m) => [m, ...t.columns!.map(() => null), ...(t.columns!.length > 1 ? [null] : [])]) }];
  const cols: Record<Kind, string[]> = { trial_balance: ["Account", "Name", "Class", "Debit", "Credit"], balance_sheet: ["Line", "Current", "Prior"], income_statement: ["Line", "Current", "Prior"], flux: ["Line", "Current", "Prior", "Variance", "Variance %", "Flag", "Explanation"], variance: ["Line", "Actual", "Plan", "Variance", "Variance %", "Direction"], lcr: ["Component", "Amount"], nsfr: ["Component", "Amount"], rollforward: [] };
  return [{ name: "Layout", columns: cols[t.kind], rows: [] }];
}

const md = (t: ExportTable) => `| ${t.columns.join(" | ")} |\n| ${t.columns.map(() => "---").join(" | ")} |\n${t.rows.map((r) => `| ${r.map((c) => (c === null ? "" : typeof c === "number" ? c.toLocaleString("en-CA", { maximumFractionDigits: 2 }) : String(c).replace(/\|/g, "/"))).join(" | ")} |`).join("\n")}`;

export const BUILD_FORMATS = ["xlsx", "html", "pdf", "docx", "csv"] as const;
export type BuildInput = { report_id: number; client: string; period: string; format: (typeof BUILD_FORMATS)[number]; currency?: string; basis?: string; data_source?: string; data?: unknown; attributes?: Record<string, string> };

/** Builds a templated report as a file: generated from supplied data, or a blank template when no data is given. */
export function buildReport(input: BuildInput): { ok: true; spec: FileSpec; headline: string; checks: Check[]; generated: boolean } | { ok: false; error: string } {
  const r = REPORTS.find((x) => x.id === input.report_id);
  if (!r) return { ok: false, error: `No report ${input.report_id}; ids run 1 to ${REPORTS.length}. Use report_inventory to find it.` };
  const t = TEMPLATES[r.id];
  if (!t) return { ok: false, error: `Report ${r.id} (${r.name}) has no VOLT template. Give its definition from report_inventory, and if the user supplied figures, lay it out with create_file, labelled as drafted from supplied data.` };
  const cur = input.currency || "CAD", basis = input.basis || "IFRS";
  const generated = input.data !== undefined && input.data !== null;
  let built: Built;
  if (generated) {
    const parsed = DATA[t.kind].safeParse(input.data);
    if (!parsed.success) return { ok: false, error: `Fix the data and call again (expected ${t.inputs}):\n${parsed.error.issues.slice(0, 12).map((i) => `- ${i.path.join(".")}: ${i.message}`).join("\n")}` };
    try { built = build(t.kind, parsed.data, cur); } catch (e) { return { ok: false, error: `Fix the data and call again: ${(e as Error).message}` }; }
  } else {
    built = { headline: `Template: ${r.name}`, tables: blank(t), checks: [] };
  }
  const profile: ExportTable = { name: "Report profile", columns: ["Attribute", "Value"], rows: [["Report", `${r.id}. ${r.name}`], ["Category", `${r.category}. ${catName(r.category)}`], ["Frequency", freqWords(r.frequency)], ["Primary audience", r.audience], ["Typical source", r.source], ["Basis", basis], ["Currency", cur], ...ATTRIBUTES.map((a) => [a, input.attributes?.[a] ?? "To confirm"])] };
  const checks: ExportTable = { name: "Checks", columns: ["Check", "Result", "Detail"], rows: built.checks.map((c) => [c.check, c.result, c.detail]) };
  const status = generated ? `Generated from supplied data${input.data_source ? ` (${input.data_source})` : ""}` : "Template: no figures yet";
  const notes = [
    generated ? `Figures, totals and checks are computed from the data supplied${input.data_source ? ` in ${input.data_source}` : ""}; nothing is estimated.` : `This is a blank template. It needs: ${t.inputs}.`,
    `Basis: ${basis}${basis === "IFRS" ? " (primary ledger; GAAP differences sit in difference ledgers)" : ""}. Amounts in ${cur}.`,
    ...(r.regulatory ? [`${CAVEATS[1]}`] : []),
  ];
  // A workbook or CSV carries the tables as sheets; a page or document shows them in the text.
  const sheets = input.format === "xlsx" || input.format === "csv";
  const markdown = [
    `## ${r.name}`, built.headline + ".", "", ...(sheets ? [] : built.tables.map((x) => `### ${x.name}\n\n${x.rows.length ? md(x) : md({ ...x, rows: [x.columns.map(() => null)] })}`)),
    ...(built.checks.length && !sheets ? ["", "## Checks", "", md(checks)] : []),
    ...(sheets ? [] : ["", "## Report profile", "", md(profile)]), "", "## Notes", "", ...notes.map((x) => `- ${x}`), "", `Source: ${generated ? input.data_source || "data supplied by the client" : "VOLT report inventory"}; ${INVENTORY_SOURCE.name}, report ${r.id}.`,
  ].join("\n");
  const title = generated ? `${built.headline} (${input.client}, ${input.period})` : `Template: ${r.name} (${input.client}, ${input.period})`;
  const spec: FileSpec = { format: input.format as FileFormat, title: title.slice(0, 160), subtitle: `${input.client} · ${input.period} · ${basis} · ${cur} · ${status}`, markdown, tables: [...built.tables, ...(built.checks.length ? [checks] : []), profile] };
  return { ok: true, spec, headline: built.headline, checks: built.checks, generated };
}
