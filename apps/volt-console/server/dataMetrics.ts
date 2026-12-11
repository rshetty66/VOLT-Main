/**
 * The metric set behind the data answer lane: named finance metrics a chat question can be answered from without a
 * large model (Rakesh, 2026-12-11: answer cache + Haiku picks the metric + templated answer, Sonnet only as fallback).
 *
 * Every figure comes from Databricks. When the warehouse is configured, the set is re-read live with the same
 * statements as databricks/wireframes/build_console_snapshot.py, at most once per VOLT_METRICS_REFRESH_HOURS
 * (default 6). Until that read lands, or when a section's read fails, the section stays on the committed snapshot
 * that script wrote, and says so with its own "as of" time. Nothing here writes.
 */
import { financeSnapshot } from "./finance.js";
import { runStatement, warehouseStatus } from "./warehouse.js";

type Gate = { gate: string; status: string; detail: string };
type Cell = string | number;

export type SectionName = "coverage" | "lineage" | "fx" | "close" | "gaap" | "gates";
export interface SectionStamp {
  source: "live" | "snapshot";
  asOf: string;
}

export interface MetricData {
  stamps: Record<SectionName, SectionStamp>;
  coverage: {
    products_total: number;
    posted: number;
    uninstantiated: number;
    instruments: number;
    journal_pairs: number;
    rows: { product: string; group: string; lob: string; instruments: number; journals: number; status: string; note: string }[];
  };
  lineage: {
    journals: number;
    lines: number;
    rules: number;
    accounts: number;
    journals_outside_lineage: number;
    byDomain: { domain: string; journals: number; dr: number }[];
  };
  fx: {
    by_currency: { currency: string; lines: number; functional: number; difference: number; explained: number; residual: number }[];
    by_entity: { entity: string; currency: string; difference: number; explained: number; residual: number }[];
  };
  close: {
    runs: { period: string; entities: number; pre: number; elim: number; post: number; cta: number; status: string }[];
    tasks: { stage: string; tasks: number; complete: number }[];
  };
  gaap: { rules: number; material_rules: number };
  gates: { area: string; gate: string; status: string; detail: string }[];
}

export interface MetricAnswer {
  headline: string;
  columns: string[];
  rows: Cell[][];
}

export interface Metric {
  id: string;
  /** One line the Haiku picker reads. */
  about: string;
  /** What the filter matches, when the metric takes one. */
  filter?: string;
  section: SectionName;
  /** The Databricks tables behind it, for the source line. */
  tables: string;
  answer(data: MetricData, filter?: string): MetricAnswer | null;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
export const fmt = (n: number): string => n.toLocaleString("en-CA", { maximumFractionDigits: 2 });

/** Rows whose text contains the filter (case-insensitive); all rows when there is no filter. */
const matching = <T extends object>(rows: T[], filter?: string): T[] => {
  const f = filter?.trim().toLowerCase();
  if (!f) return rows;
  return rows.filter((row) => Object.values(row).some((v) => str(v).toLowerCase().includes(f)));
};

const MAX_ROWS = 25;

export const METRICS: Metric[] = [
  {
    id: "journal_totals",
    about: "How many journals, journal lines, posting rules and GL accounts the book holds, and journals outside lineage.",
    section: "lineage",
    tables: "workspace.registry_r2r.journal_entry, journal_entry_line, workspace.registry.arc_posting_rule",
    answer: ({ lineage: l }) => ({
      headline: `The book holds ${fmt(l.journals)} journals and ${fmt(l.lines)} journal lines across ${fmt(l.accounts)} GL accounts, posted by ${fmt(l.rules)} posting rules. ${fmt(l.journals_outside_lineage)} journal${l.journals_outside_lineage === 1 ? "" : "s"} sit${l.journals_outside_lineage === 1 ? "s" : ""} outside lineage.`,
      columns: ["Measure", "Count"],
      rows: [
        ["Journals", fmt(l.journals)],
        ["Journal lines", fmt(l.lines)],
        ["GL accounts used", fmt(l.accounts)],
        ["Posting rules", fmt(l.rules)],
        ["Journals outside lineage", fmt(l.journals_outside_lineage)],
      ],
    }),
  },
  {
    id: "journals_by_product",
    about: "Journals and instruments per product (product id, product group, line of business), with posting status.",
    filter: "a product id (PRD-05), product group or line of business",
    section: "coverage",
    tables: "workspace.registry.prd_coverage",
    answer: ({ coverage }, filter) => {
      const rows = matching(coverage.rows, filter);
      if (!rows.length) return null;
      const journals = rows.reduce((s, r) => s + r.journals, 0);
      const instruments = rows.reduce((s, r) => s + r.instruments, 0);
      return {
        headline: `${fmt(rows.length)} product${rows.length === 1 ? "" : "s"}${filter ? ` matching "${filter}"` : ""}: ${fmt(journals)} journals over ${fmt(instruments)} instruments.`,
        columns: ["Product", "Group", "Line of business", "Journals", "Instruments", "Status"],
        rows: [...rows].sort((a, b) => b.journals - a.journals).map((r) => [r.product, r.group, r.lob, fmt(r.journals), fmt(r.instruments), r.status]),
      };
    },
  },
  {
    id: "product_coverage",
    about: "How many products are posted versus have no instruments yet, and which products are not posted.",
    section: "coverage",
    tables: "workspace.registry.prd_coverage",
    answer: ({ coverage: c }) => ({
      headline: `${fmt(c.posted)} of ${fmt(c.products_total)} products are posted; ${fmt(c.uninstantiated)} have no instruments yet. ${fmt(c.instruments)} instruments and ${fmt(c.journal_pairs)} journals in total.`,
      columns: ["Product", "Group", "Status", "Note"],
      rows: c.rows.filter((r) => r.status !== "POSTED").map((r) => [r.product, r.group, r.status, r.note]),
    }),
  },
  {
    id: "journals_by_domain",
    about: "Journals and debit amounts per finance domain of the lineage (Record to Report, Treasury, Credit Loss and so on).",
    filter: "a finance domain name",
    section: "lineage",
    tables: "workspace.registry_r2r.journal_entry_line, workspace.registry.fpr_finance_taxonomy",
    answer: ({ lineage }, filter) => {
      const rows = matching(lineage.byDomain, filter);
      if (!rows.length) return null;
      const journals = rows.reduce((s, r) => s + r.journals, 0);
      return {
        headline: `${fmt(journals)} journal lines across ${fmt(rows.length)} finance domain${rows.length === 1 ? "" : "s"}${filter ? ` matching "${filter}"` : ""}.`,
        columns: ["Domain", "Journal lines", "Debits"],
        rows: [...rows].sort((a, b) => b.journals - a.journals).map((r) => [r.domain, fmt(r.journals), fmt(r.dr)]),
      };
    },
  },
  {
    id: "fx_by_currency",
    about: "FX translation reconciliation per currency: lines, functional amount, difference, explained by rate version, unexplained residual.",
    filter: "a currency code (USD, JPY)",
    section: "fx",
    tables: "workspace.registry_fx.v_fx_reconciliation",
    answer: ({ fx }, filter) => {
      const rows = matching(fx.by_currency, filter);
      if (!rows.length) return null;
      const diff = rows.reduce((s, r) => s + r.difference, 0);
      const residual = rows.reduce((s, r) => s + r.residual, 0);
      return {
        headline: `${fmt(rows.length)} currenc${rows.length === 1 ? "y" : "ies"}: FX difference ${fmt(diff)}, unexplained residual ${fmt(residual)}.`,
        columns: ["Currency", "Lines", "Functional", "Difference", "Explained", "Residual"],
        rows: rows.map((r) => [r.currency, fmt(r.lines), fmt(r.functional), fmt(r.difference), fmt(r.explained), fmt(r.residual)]),
      };
    },
  },
  {
    id: "fx_by_entity",
    about: "FX translation difference per legal entity (entity code such as E003), with explained and residual amounts.",
    filter: "a legal entity code or currency",
    section: "fx",
    tables: "workspace.registry_fx.v_fx_reconciliation",
    answer: ({ fx }, filter) => {
      const rows = matching(fx.by_entity, filter);
      if (!rows.length) return null;
      return {
        headline: `${fmt(rows.length)} entity-currency pair${rows.length === 1 ? "" : "s"}${filter ? ` matching "${filter}"` : ""}, largest differences first.`,
        columns: ["Entity", "Currency", "Difference", "Explained", "Residual"],
        rows: rows.map((r) => [r.entity, r.currency, fmt(r.difference), fmt(r.explained), fmt(r.residual)]),
      };
    },
  },
  {
    id: "consolidation_runs",
    about: "Consolidation run per period: entities, pre-consolidation total, eliminations, post-consolidation total, translation reserve, status.",
    filter: "a period such as 2026-03",
    section: "close",
    tables: "workspace.registry_close.fact_consolidation_run",
    answer: ({ close }, filter) => {
      const rows = matching(close.runs, filter);
      if (!rows.length) return null;
      return {
        headline: `${fmt(rows.length)} consolidation run${rows.length === 1 ? "" : "s"}${filter ? ` for "${filter}"` : ""}; ${rows.filter((r) => r.status === "COMPLETE").length} complete.`,
        columns: ["Period", "Entities", "Pre-consolidation", "Eliminations", "Post-consolidation", "Translation reserve", "Status"],
        rows: rows.map((r) => [r.period, fmt(r.entities), fmt(r.pre), fmt(r.elim), fmt(r.post), fmt(r.cta), r.status]),
      };
    },
  },
  {
    id: "close_tasks",
    about: "Close task progress for the latest close period, per business-day stage (BD0 to BD7).",
    section: "close",
    tables: "workspace.registry_close.fact_close_task",
    answer: ({ close }) => {
      const tasks = close.tasks.reduce((s, r) => s + r.tasks, 0);
      const done = close.tasks.reduce((s, r) => s + r.complete, 0);
      return {
        headline: `Latest close period: ${fmt(done)} of ${fmt(tasks)} close tasks complete.`,
        columns: ["Stage", "Tasks", "Complete"],
        rows: close.tasks.map((r) => [r.stage, fmt(r.tasks), fmt(r.complete)]),
      };
    },
  },
  {
    id: "gaap_rules",
    about: "How many GAAP difference rules (US GAAP versus the IFRS primary ledger) produce a delta, and how many are material.",
    section: "gaap",
    tables: "workspace.registry_gaap.fact_gaap_delta",
    answer: ({ gaap }) => ({
      headline: `${fmt(gaap.rules)} GAAP difference rules produce a delta against the IFRS primary ledger; ${fmt(gaap.material_rules)} are material.`,
      columns: ["Measure", "Count"],
      rows: [
        ["Rules with a delta", fmt(gaap.rules)],
        ["Material rules", fmt(gaap.material_rules)],
      ],
    }),
  },
  {
    id: "control_gates",
    about: "Control gate results (PASS or FAIL) for coverage, events, FX, close, GAAP and R2R, with detail.",
    filter: "an area (coverage, events, fx, close, gaap, r2r) or a status (FAIL)",
    section: "gates",
    tables: "workspace.registry*.ops_*_gate_results",
    answer: ({ gates }, filter) => {
      const rows = matching(gates, filter);
      if (!rows.length) return null;
      const failing = rows.filter((r) => r.status !== "PASS").length;
      return {
        headline: `${fmt(rows.length)} control gate${rows.length === 1 ? "" : "s"}${filter ? ` matching "${filter}"` : ""}: ${fmt(failing)} not passing.`,
        columns: ["Area", "Gate", "Status", "Detail"],
        rows: [...rows].sort((a, b) => (a.status === "PASS" ? 1 : 0) - (b.status === "PASS" ? 1 : 0)).map((r) => [r.area, r.gate, r.status, r.detail]),
      };
    },
  },
];

export const metricById = (id: string): Metric | undefined => METRICS.find((m) => m.id === id);

/** The answer as client-presentable Markdown: the headline, a compact table, and the source with its "as of" time. */
export function renderAnswer(metric: Metric, answer: MetricAnswer, stamp: SectionStamp): string {
  const shown = answer.rows.slice(0, MAX_ROWS);
  const esc = (c: Cell) => str(c).replace(/\|/g, "\\|");
  const table = shown.length
    ? `\n\n| ${answer.columns.join(" | ")} |\n|${answer.columns.map(() => "---").join("|")}|\n${shown.map((r) => `| ${r.map(esc).join(" | ")} |`).join("\n")}`
    : "";
  const more = answer.rows.length > shown.length ? `\n\nShowing ${shown.length} of ${answer.rows.length} rows.` : "";
  const how = stamp.source === "live" ? "read from Databricks" : "Databricks snapshot";
  return `${answer.headline}${table}${more}\n\nSource: ${metric.tables} (${how}, as of ${stamp.asOf}).`;
}

// ---------- loading: the committed snapshot, then a live refresh ----------

function fromSnapshot(): MetricData | null {
  const s = financeSnapshot();
  if (!s) return null;
  const stamp: SectionStamp = { source: "snapshot", asOf: s.generated };
  const byDomain = new Map<string, { journals: number; dr: number }>();
  for (const f of s.lineage.flows ?? []) {
    const d = byDomain.get(f.domain) ?? { journals: 0, dr: 0 };
    byDomain.set(f.domain, { journals: d.journals + num(f.journals), dr: d.dr + num(f.dr) });
  }
  const area = (name: string, gates: Gate[] | undefined) => (gates ?? []).map((g) => ({ area: name, ...g }));
  return {
    stamps: { coverage: stamp, lineage: stamp, fx: stamp, close: stamp, gaap: stamp, gates: stamp },
    coverage: { ...s.coverage, rows: s.coverage.rows.map((r) => ({ product: r.product, group: r.group, lob: r.lob, instruments: r.instruments, journals: r.journals, status: r.status, note: r.note })) },
    lineage: { ...s.lineage, byDomain: [...byDomain].map(([domain, v]) => ({ domain, ...v })) },
    fx: { by_currency: s.fx.by_currency, by_entity: s.fx.by_entity },
    close: { runs: s.close.runs, tasks: s.close.tasks },
    gaap: { rules: s.gaap.totals.rules, material_rules: s.gaap.totals.material_rules },
    gates: [
      ...area("coverage", s.coverage.gates),
      ...area("events", s.events.gates),
      ...area("fx", s.fx.gates),
      ...area("close", s.close.gates),
      ...area("gaap", s.gaap.gates),
      ...area("r2r", s.r2r.gates),
    ],
  };
}

/** The statements, as in build_console_snapshot.py, so a live read and the snapshot mean the same thing. */
const SQL = {
  coverage: `SELECT prd_id, product_group, line_of_business, instruments, journals, coverage_status, coverage_note
FROM workspace.registry.prd_coverage ORDER BY journals DESC, prd_id`,
  lineageTotals: `SELECT (SELECT count(*) FROM workspace.registry_r2r.journal_entry) journals,
       (SELECT count(*) FROM workspace.registry_r2r.journal_entry_line) lines,
       (SELECT count(*) FROM workspace.registry.arc_posting_rule) rules,
       (SELECT count(DISTINCT account_code) FROM workspace.registry_r2r.journal_entry_line) accounts,
       (SELECT count(DISTINCT j.journal_entry_id) FROM workspace.registry_r2r.journal_entry j
          LEFT ANTI JOIN workspace.registry.arc_posting_rule p ON p.arc_id = j.journal_category) journals_outside_lineage`,
  byDomain: `SELECT f.l1 AS domain, count(*) AS journals, round(sum(coalesce(l.debit_amount, 0)), 0) AS dr
FROM workspace.registry_r2r.journal_entry_line l
JOIN workspace.registry_r2r.journal_entry j ON j.journal_entry_id = l.journal_entry_id
JOIN workspace.registry.arc_posting_rule p ON p.arc_id = j.journal_category
JOIN workspace.registry.fpr_finance_taxonomy f ON f.fpr_id = p.fpr_id
GROUP BY 1 ORDER BY 2 DESC`,
  fxCurrency: `SELECT currency, count(*) AS lines, round(sum(functional_amount), 0) AS functional,
       round(sum(difference), 0) AS difference, round(sum(explained_rate_version), 0) AS explained,
       round(sum(unexplained_residual), 0) AS residual
FROM workspace.registry_fx.v_fx_reconciliation v GROUP BY 1 ORDER BY abs(sum(v.functional_amount)) DESC`,
  fxEntity: `SELECT legal_entity_code AS entity, currency, round(sum(difference), 0) AS difference,
       round(sum(explained_rate_version), 0) AS explained, round(sum(unexplained_residual), 0) AS residual
FROM workspace.registry_fx.v_fx_reconciliation v GROUP BY 1,2 ORDER BY abs(sum(v.difference)) DESC LIMIT 40`,
  closeRuns: `SELECT period_name, entities, pre_consolidation_total, eliminations, post_consolidation_total, translation_reserve, run_status
FROM workspace.registry_close.fact_consolidation_run ORDER BY period_name`,
  closeTasks: `SELECT stage_code, count(*) AS tasks, sum(CASE WHEN status = 'COMPLETE' THEN 1 ELSE 0 END) AS complete
FROM workspace.registry_close.fact_close_task WHERE period_name = (
  SELECT max(period_name) FROM workspace.registry_close.fact_close_task)
GROUP BY 1 ORDER BY 1`,
  gaap: `SELECT count(DISTINCT arc_id) AS rules,
       count(DISTINCT CASE WHEN upper(severity) = 'MATERIAL' THEN arc_id END) AS material_rules
FROM workspace.registry_gaap.fact_gaap_delta`,
  gates: [
    ["coverage", "workspace.registry.ops_product_gate_results"],
    ["events", "workspace.registry.ops_product_event_gate_results"],
    ["fx", "workspace.registry_fx.ops_fx_gate_results"],
    ["close", "workspace.registry_close.ops_close_gate_results"],
    ["gaap", "workspace.registry_gaap.ops_gaap_gate_results"],
    ["r2r", "workspace.registry_r2r.ops_r2r_gate_results"],
  ]
    .map(([area, table]) => `SELECT '${area}' AS area, gate, status, detail FROM ${table}`)
    .join("\nUNION ALL\n"),
};

const refreshMs = (): number => Math.max(0.01, Number(process.env.VOLT_METRICS_REFRESH_HOURS ?? "6") || 6) * 3_600_000;

let held: MetricData | null = null;
let liveAt = 0;
let inFlight: Promise<void> | null = null;

/** Test hook. */
export const resetMetrics = (): void => {
  held = null;
  liveAt = 0;
  inFlight = null;
};

async function rows(sql: string): Promise<Record<string, unknown>[]> {
  const r = await runStatement(sql, 1000);
  if (r.mode !== "live") throw new Error(r.reason);
  return r.rows;
}

/**
 * Re-read every section from Databricks. A section whose read fails keeps what it had (the snapshot, or the last live
 * read) and its own stamp, so a partial failure never shows as zero.
 */
export async function refreshMetrics(): Promise<void> {
  const base = held ?? fromSnapshot();
  if (!base) return;
  const next: MetricData = { ...base, stamps: { ...base.stamps } };
  const now = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const live = (name: SectionName) => (next.stamps[name] = { source: "live", asOf: now });
  const problems: string[] = [];
  const read = async (name: SectionName, fill: () => Promise<void>) => {
    try {
      await fill();
      live(name);
    } catch (failure) {
      problems.push(`${name}: ${(failure as Error).message}`);
    }
  };
  await Promise.all([
    read("coverage", async () => {
      const r = (await rows(SQL.coverage)).map((x) => ({
        product: str(x.prd_id), group: str(x.product_group), lob: str(x.line_of_business), instruments: num(x.instruments),
        journals: num(x.journals), status: str(x.coverage_status), note: str(x.coverage_note),
      }));
      next.coverage = {
        products_total: r.length,
        posted: r.filter((x) => x.status === "POSTED").length,
        uninstantiated: r.filter((x) => x.status === "NO_INSTRUMENTS").length,
        instruments: r.reduce((s, x) => s + x.instruments, 0),
        journal_pairs: r.reduce((s, x) => s + x.journals, 0),
        rows: r,
      };
    }),
    read("lineage", async () => {
      const [t] = await rows(SQL.lineageTotals);
      const d = await rows(SQL.byDomain);
      next.lineage = {
        journals: num(t?.journals), lines: num(t?.lines), rules: num(t?.rules), accounts: num(t?.accounts),
        journals_outside_lineage: num(t?.journals_outside_lineage),
        byDomain: d.map((x) => ({ domain: str(x.domain), journals: num(x.journals), dr: num(x.dr) })),
      };
    }),
    read("fx", async () => {
      const [c, e] = await Promise.all([rows(SQL.fxCurrency), rows(SQL.fxEntity)]);
      next.fx = {
        by_currency: c.map((x) => ({ currency: str(x.currency), lines: num(x.lines), functional: num(x.functional), difference: num(x.difference), explained: num(x.explained), residual: num(x.residual) })),
        by_entity: e.map((x) => ({ entity: str(x.entity), currency: str(x.currency), difference: num(x.difference), explained: num(x.explained), residual: num(x.residual) })),
      };
    }),
    read("close", async () => {
      const [r, t] = await Promise.all([rows(SQL.closeRuns), rows(SQL.closeTasks)]);
      next.close = {
        runs: r.map((x) => ({ period: str(x.period_name), entities: num(x.entities), pre: num(x.pre_consolidation_total), elim: num(x.eliminations), post: num(x.post_consolidation_total), cta: num(x.translation_reserve), status: str(x.run_status) })),
        tasks: t.map((x) => ({ stage: str(x.stage_code), tasks: num(x.tasks), complete: num(x.complete) })),
      };
    }),
    read("gaap", async () => {
      const [g] = await rows(SQL.gaap);
      next.gaap = { rules: num(g?.rules), material_rules: num(g?.material_rules) };
    }),
    read("gates", async () => {
      next.gates = (await rows(SQL.gates)).map((x) => ({ area: str(x.area), gate: str(x.gate), status: str(x.status), detail: str(x.detail) }));
    }),
  ]);
  held = next;
  liveAt = Date.now();
  console.log(`[data] metric set refreshed from Databricks${problems.length ? `; kept earlier values for ${problems.join("; ")}` : ""}`);
}

/**
 * The metric set as held now. When the warehouse is configured and the live read is older than the refresh interval,
 * a refresh starts in the background; this call never waits on it, so a chat answer is never slowed by the warehouse.
 */
export function metricData(): MetricData | null {
  if (!held) held = fromSnapshot();
  if (warehouseStatus().configured && !inFlight && Date.now() - liveAt >= refreshMs()) {
    inFlight = refreshMetrics()
      .catch((failure) => console.warn(`[data] metric refresh failed: ${(failure as Error).message}`))
      .finally(() => {
        inFlight = null;
      });
  }
  return held;
}

/** Test hook: wait for a background refresh, if one is running. */
export const metricsSettled = async (): Promise<void> => {
  if (inFlight) await inFlight;
};

/** Changes whenever any section's data changes, so cached answers expire with the data they came from. */
export const metricVersion = (data: MetricData): string =>
  Object.values(data.stamps)
    .map((s) => `${s.source}:${s.asOf}`)
    .join("|");
