import { useEffect, useState } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import type { Flow } from "./FimTrace";

/**
 * FIM pillar, Dashboard tab: everything the Databricks finance model holds, on one page.
 *
 * Every figure is a query result served by /api/finance (live through the ledger service, else the committed
 * snapshot of the same queries, whose date is shown). The console sums and groups those rows; it never adds a
 * number of its own. Amounts from the lineage are debit activity, not balances, and are labelled so.
 */
type Gate = { gate: string; status: string; detail: string };
type Overview = {
  generated: string; source?: string; catalog: string;
  products: { total: number; posted: number; uninstantiated: number; instruments: number };
  journals: { count: number; lines: number; outside_lineage: number };
  taxonomy: { fim_lines: number; fim_lines_in_use: number; rules: number; domains: string[] };
  fx: { lines: number; currencies: number; difference: number; explained: number; residual: number };
  gates: { passed: number; total: number; byArea: Record<string, number>; failures: Gate[] };
  close: { latest: { period: string } | null; tasks: { stage: string; tasks: number; complete: number }[] };
  gaap: { rules: number; material_rules: number };
};
type CoverageResponse = { rows: CoverageRow[]; withheld?: number };
type CoverageRow = { product: string; group: string; lob: string; events: number; instruments: number; journals: number; accounts: number; fim_lines: number; status: string };
type Run = { period: string; entities: number; pre: number; elim: number; post: number; cta: number; status: string };
type FxRow = { currency: string; lines: number; functional: number; expected: number; actual: number; difference: number; residual: number };

export type DashboardData = { overview: Overview; coverage: CoverageRow[]; withheld?: number; flows: Flow[]; runs: Run[]; fx: FxRow[] };

export const money = (v: number) => {
  const a = Math.abs(v);
  const s = a >= 1e9 ? `${(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(0)}k` : a.toFixed(0);
  return `${v < 0 ? "-" : ""}${s}`;
};

/** Sum a measure over flows, grouped by a key, largest first. */
export function groupSum(flows: Flow[], key: (f: Flow) => string, measure: (f: Flow) => number): { key: string; value: number }[] {
  const m = new Map<string, number>();
  for (const f of flows) m.set(key(f), (m.get(key(f)) ?? 0) + measure(f));
  return [...m.entries()].map(([k, value]) => ({ key: k, value })).sort((a, b) => b.value - a.value);
}

function Bars({ rows, fmt = (v: number) => v.toLocaleString(), tone = "accent", limit = 8 }: { rows: { key: string; value: number }[]; fmt?: (v: number) => string; tone?: string; limit?: number }) {
  const shown = rows.slice(0, limit);
  const max = Math.max(1, ...shown.map((r) => Math.abs(r.value)));
  return (
    <div className="dd-bars">
      {shown.map((r) => (
        <div key={r.key} className="dd-bar" title={`${r.key}: ${fmt(r.value)}`}>
          <span className="dd-bar-k">{r.key}</span>
          <span className="dd-bar-track"><span className={`dd-bar-fill ${tone}`} style={{ width: `${(100 * Math.abs(r.value)) / max}%` }} /></span>
          <span className="dd-bar-v">{fmt(r.value)}</span>
        </div>
      ))}
      {rows.length > limit && <span className="dd-more">+{rows.length - limit} more</span>}
    </div>
  );
}

function Panel({ title, sub, children, className = "" }: { title: string; sub?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`dd-panel ${className}`} aria-label={title}>
      <h3>{title}{sub && <span className="muted"> {sub}</span>}</h3>
      {children}
    </section>
  );
}

export function DataDashboardView({ data }: { data: DashboardData }) {
  const { overview: o, coverage, flows, runs, fx, withheld = 0 } = data;
  const posted = coverage.filter((r) => r.status === "POSTED");
  const tasksDone = o.close.tasks.reduce((s, t) => s + t.complete, 0);
  const tasksAll = o.close.tasks.reduce((s, t) => s + t.tasks, 0);
  const runMax = Math.max(1, ...runs.flatMap((r) => [Math.abs(r.pre), Math.abs(r.post), Math.abs(r.elim)]));
  const kpis: [string, string, boolean?][] = [
    [`${o.products.posted}/${o.products.total}`, "products posted"],
    [o.products.instruments.toLocaleString(), "instruments"],
    [o.journals.count.toLocaleString(), "journals"],
    [o.journals.lines.toLocaleString(), "journal lines"],
    [`${o.taxonomy.fim_lines_in_use}/${o.taxonomy.fim_lines}`, "FIM lines in use"],
    [String(o.taxonomy.rules), "posting rules"],
    [`${o.gates.passed}/${o.gates.total}`, "gates pass", o.gates.passed < o.gates.total],
    [String(o.journals.outside_lineage), "outside lineage", o.journals.outside_lineage > 0],
    [`${tasksDone}/${tasksAll}`, `close tasks ${o.close.latest?.period ?? ""}`, tasksDone < tasksAll],
    [money(o.fx.residual), "FX residual", o.fx.residual !== 0],
    [String(o.gaap.material_rules), "IFRS→US GAAP rules"],
  ];

  return (
    <div className="dd">
      <span className="muted pf-src">{o.source === "warehouse" ? "Databricks, live" : "Databricks snapshot"} · {o.catalog} · {o.generated}</span>
      <div className="dd-kpis">
        {kpis.map(([v, k, flag]) => (
          <div key={k} className={`dd-kpi ${flag ? "flag" : ""}`}><b>{v}</b><span>{k}</span></div>
        ))}
      </div>
      <div className="dd-grid">
        <Panel title="Journals by segment" sub="lineage">
          <Bars rows={groupSum(flows, (f) => f.segment, (f) => f.journals)} tone="teal" />
        </Panel>
        <Panel title="Debit activity by FS line" sub="top 8, not balances">
          <Bars rows={groupSum(flows, (f) => f.fs_line, (f) => f.dr)} fmt={money} />
        </Panel>
        <Panel title="Consolidated total by period" sub="pre, eliminations, post">
          <div className="dd-cols">
            {runs.map((r) => (
              <div key={r.period} className="dd-colgrp" title={`${r.period}: pre ${money(r.pre)}, elim ${money(r.elim)}, post ${money(r.post)}, CTA ${money(r.cta)}`}>
                <div className="dd-colbars">
                  {[["pre", r.pre], ["elim", r.elim], ["post", r.post]].map(([k, v]) => (
                    <span key={k as string} className={`dd-col ${k} ${(v as number) < 0 ? "neg" : ""}`} style={{ height: `${(100 * Math.abs(v as number)) / runMax}%` }} />
                  ))}
                </div>
                <span className="dd-colk">{r.period}</span>
                <span className="dd-colv">{money(r.post)}</span>
              </div>
            ))}
          </div>
          <span className="dd-legend"><i className="pre" /> pre <i className="elim" /> elim <i className="post" /> post · hatched = negative</span>
        </Panel>
        <Panel title="Close progress" sub={o.close.latest?.period ?? ""}>
          <div className="dd-close">
            {o.close.tasks.map((t) => (
              <div key={t.stage} className={`dd-stage ${t.complete < t.tasks ? "open" : "ok"}`} title={`${t.stage}: ${t.complete}/${t.tasks}`}>
                <span className="dd-stage-fill" style={{ height: `${(100 * t.complete) / Math.max(1, t.tasks)}%` }} />
                <b>{t.stage}</b>
                <span>{t.complete}/{t.tasks}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Product coverage" sub={`${posted.length} posted of ${coverage.length}${withheld ? `, ${withheld} outside your role` : ""}`} className="wide">
          <table className="dd-table">
            <thead><tr><th>Product</th><th>Group</th><th className="num">Instr.</th><th className="num">Journals</th><th>Status</th></tr></thead>
            <tbody>
              {coverage.slice(0, 10).map((r) => (
                <tr key={r.product}>
                  <td>{r.product}</td><td title={`${r.group} · ${r.lob} · ${r.events} events · ${r.fim_lines} FIM lines`}>{r.group}</td><td className="num">{r.instruments.toLocaleString()}</td>
                  <td className="num">{r.journals.toLocaleString()}</td>
                  <td><span className={`dd-chip ${r.status === "POSTED" ? "ok" : "gap"}`}>{r.status === "POSTED" ? "Posted" : "Not posted"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {coverage.length > 10 && <span className="dd-more">+{coverage.length - 10} more products</span>}
        </Panel>
        <Panel title="FX translation by currency" sub={`${o.fx.currencies} currencies · residual ${money(o.fx.residual)}`}>
          <Bars rows={fx.map((r) => ({ key: r.currency, value: r.actual }))} fmt={money} tone="violet" limit={7} />
        </Panel>
        <Panel title="Control gates by area" sub={`${o.gates.passed}/${o.gates.total} pass`}>
          <Bars rows={Object.entries(o.gates.byArea).map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value)} tone="teal" />
          {o.gates.failures.length > 0 ? o.gates.failures.slice(0, 3).map((g) => <span key={g.gate} className="dd-fail">✕ {g.gate}</span>) : <span className="dd-ok">✓ no gate failing</span>}
        </Panel>
        <Panel title="Journals by finance domain">
          <Bars rows={groupSum(flows, (f) => f.domain, (f) => f.journals)} tone="accent" limit={7} />
        </Panel>
      </div>
    </div>
  );
}

export function DataDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([
      getJSON<Overview>("/api/finance/overview"),
      getJSON<CoverageResponse>("/api/finance/coverage"),
      getJSON<{ flows: Flow[] }>("/api/finance/lineage?limit=1000"),
      getJSON<{ runs: Run[] }>("/api/finance/close"),
      getJSON<{ by_currency: FxRow[] }>("/api/finance/fx"),
    ]).then(
      ([overview, coverage, lineage, close, fx]) => setData({ overview, coverage: coverage.rows ?? [], withheld: coverage.withheld ?? 0, flows: lineage.flows ?? [], runs: close.runs ?? [], fx: fx.by_currency ?? [] }),
      (e) => setError(errText(e)),
    );
  }, []);
  if (error) return <p className="pf-missing">The Databricks finance model could not be read: {error}</p>;
  if (!data) return <p className="muted">Reading the finance model from Databricks…</p>;
  return <DataDashboardView data={data} />;
}
