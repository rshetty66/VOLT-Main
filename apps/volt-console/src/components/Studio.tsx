import { useEffect, useState } from "react";
import { errText } from "../netGuard";

/** Intelligence Studio: metric tiles with drill-through (Workbench) and an evidence-led assistant, served by the
 * private apps/ftstudio backend through /api/studio. Every number comes from the Studio; this screen only shows it. */

type Row = Record<string, string | number | null>;
interface MetricSpec {
  title: string; metric: string; data: Row[]; synthetic_label?: string;
  metric_definition?: { definition: string; grain: string; currency: string; source_table: string; logic: string };
  drill_through?: { template: string | null };
}
interface Answer {
  answer_summary: string; detail: string; key_numbers: { label?: string; value?: unknown }[];
  agents_consulted: string[]; evidence: { source_id: string; description: string }[];
  assumptions: string[]; missing_evidence: string[]; route: { coordinator: string; note?: string }; correlation_id: string;
}

export const STUDIO_METRICS = ["close_late_tasks", "late_journals", "recon_breaks", "actual_vs_budget_revenue", "product_profitability", "cash_position", "ecl_allowance", "nii"] as const;
const TITLES: Record<string, string> = {
  close_late_tasks: "Close: late tasks", late_journals: "Late journals", recon_breaks: "Recon breaks", actual_vs_budget_revenue: "Revenue vs budget",
  product_profitability: "Product profitability", cash_position: "Cash position", ecl_allowance: "ECL allowance", nii: "Net interest income",
};
const MAX_ROWS = 10;
/** Only money columns get the CAD label; counts, stages and ids stay plain. */
export const isMoney = (col: string) => /(amount|ecl|overlay|total|balance|revenue|budget|actual|forecast|nii|cash|income|expense|variance|cost|profit|margin|allowance)/i.test(col) && !/(count|_id|days|pct|ratio|rate)/i.test(col);

async function call<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string; detail?: string }).error ?? (j as { detail?: string }).detail ?? `Studio error ${r.status}`);
  return j as T;
}

/** Numbers in CAD where the Studio says so; counts stay plain. */
export function fmt(v: unknown, currency = ""): string {
  if (typeof v !== "number") return v == null ? "" : String(v);
  const n = Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : `${+v.toFixed(2)}`;
  return currency === "CAD" ? `CAD ${n}` : n;
}

function Table({ rows, currency }: { rows: Row[]; currency?: string }) {
  if (!rows.length) return <p className="muted">No rows.</p>;
  const cols = Object.keys(rows[0]).slice(0, 7);
  return <div className="studio-table"><table><thead><tr>{cols.map((c) => <th key={c}>{c.replace(/_/g, " ")}</th>)}</tr></thead>
    <tbody>{rows.slice(0, MAX_ROWS).map((r, i) => <tr key={i}>{cols.map((c) => <td key={c}>{fmt(r[c], isMoney(c) ? currency : "")}</td>)}</tr>)}</tbody></table>
    {rows.length > MAX_ROWS && <small className="muted">Showing {MAX_ROWS} of {rows.length} rows</small>}</div>;
}

function Workbench() {
  const [specs, setSpecs] = useState<Record<string, MetricSpec | string>>({});
  const [open, setOpen] = useState<string>("");
  const [drill, setDrill] = useState<{ title: string; rows: Row[] } | null>(null);
  useEffect(() => {
    for (const m of STUDIO_METRICS) void call<MetricSpec>(`/api/studio/metrics/${m}`).then((s) => setSpecs((x) => ({ ...x, [m]: s })), (e) => setSpecs((x) => ({ ...x, [m]: errText(e) })));
  }, []);
  const show = async (m: string, s: MetricSpec) => {
    setOpen(m); setDrill(null);
    const t = s.drill_through?.template;
    if (!t) return;
    try {
      const periods = await call<{ rows: Row[] }>("/api/studio/query", { template: "periods", params: [], row_limit: 200 });
      const last = periods.rows.at(-1)?.period_id;
      const r = await call<{ rows: Row[] }>("/api/studio/query", { template: t, params: last ? [String(last)] : [], row_limit: 200 });
      setDrill({ title: `${t.replace(/_/g, " ")}${last ? ` · ${last}` : ""}`, rows: r.rows });
    } catch (e) { setDrill({ title: errText(e), rows: [] }); }
  };
  const cur = open ? specs[open] : undefined;
  return <div className="studio-work">
    <div className="studio-tiles">{STUDIO_METRICS.map((m) => {
      const s = specs[m];
      return <button type="button" key={m} className="studio-tile" aria-pressed={open === m} disabled={!s || typeof s === "string"} onClick={() => typeof s === "object" && show(m, s)}>
        <strong>{TITLES[m]}</strong>
        <small className="muted">{!s ? "Loading" : typeof s === "string" ? s : `${s.data.length} rows · ${s.metric_definition?.currency ?? ""}`}</small>
      </button>;
    })}</div>
    {cur && typeof cur === "object" && <div className="studio-detail">
      <div><strong>{TITLES[open]}</strong> <span className="studio-badge">{cur.synthetic_label ?? "Synthetic demonstration data"}</span></div>
      {cur.metric_definition && <ul className="studio-def">
        <li>{cur.metric_definition.definition}</li>
        <li>Grain: {cur.metric_definition.grain} · Unit: {cur.metric_definition.currency} · Source: {cur.metric_definition.source_table}</li>
        <li>Logic: <code>{cur.metric_definition.logic}</code></li>
      </ul>}
      <Table rows={cur.data} currency={cur.metric_definition?.currency} />
      {drill && <><strong>Drill-through: {drill.title}</strong><Table rows={drill.rows} currency={cur.metric_definition?.currency} /></>}
    </div>}
  </div>;
}

function Assistant() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState<Answer | null>(null);
  const [err, setErr] = useState("");
  const ask = async () => {
    setBusy(true); setErr("");
    try { setA(await call<Answer>("/api/studio/chat", { question: q })); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };
  return <div className="studio-ask">
    <form className="row" onSubmit={(e) => { e.preventDefault(); if (q.trim().length >= 3) void ask(); }}>
      <input className="input" aria-label="Ask the Studio" placeholder="Ask about close, recons, ECL, profitability…" value={q} onChange={(e) => setQ(e.target.value)} maxLength={2000} />
      <button className="btn primary" disabled={busy || q.trim().length < 3}>{busy ? "Asking" : "Ask"}</button>
    </form>
    {err && <p className="error" role="alert">{err}</p>}
    {a && <div className="studio-answer" aria-live="polite">
      <p><strong>{a.answer_summary}</strong></p>
      <div className="studio-chips">{a.agents_consulted.map((x) => <span key={x} className="chip">{x}</span>)}<span className="chip">Route: {a.route.coordinator}</span></div>
      {a.route.note && <small className="muted">{a.route.note}</small>}
      {a.key_numbers.length > 0 && <ul>{a.key_numbers.slice(0, 6).map((k, i) => <li key={i}>{k.label}: {fmt(k.value)}</li>)}</ul>}
      <details open><summary>Evidence ({a.evidence.length})</summary><ul className="studio-evidence">{a.evidence.slice(0, 8).map((e, i) => <li key={i}><code>{e.source_id}</code> {e.description.slice(0, 160)}</li>)}</ul></details>
      {a.missing_evidence.length > 0 && <p className="muted">Missing evidence: {a.missing_evidence.join("; ")}</p>}
      {a.assumptions.length > 0 && <p className="muted">Assumptions: {a.assumptions.join("; ")}</p>}
      <small className="muted">Ref {a.correlation_id} · Synthetic demonstration data</small>
    </div>}
  </div>;
}

export function Studio() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [tab, setTab] = useState<"work" | "ask">("work");
  useEffect(() => void call<{ enabled: boolean }>("/api/studio").then((r) => setEnabled(r.enabled), () => setEnabled(false)), []);
  return <section className="studio stack" aria-label="Intelligence Studio">
    <div className="row studio-head">
      <h1 className="page-title">Intelligence Studio</h1>
      <div className="row" role="tablist">
        <button role="tab" aria-selected={tab === "work"} className="btn sm" onClick={() => setTab("work")}>Workbench</button>
        <button role="tab" aria-selected={tab === "ask"} className="btn sm" onClick={() => setTab("ask")}>Assistant</button>
      </div>
      <span className="studio-badge">Synthetic demonstration data · not a system of record</span>
    </div>
    {enabled === false && <p className="muted">The Studio backend is not connected. Set VOLT_STUDIO_HOSTPORT (or VOLT_STUDIO_URL) and VOLT_STUDIO_TOKEN; on Render the blueprint does this.</p>}
    {enabled && (tab === "work" ? <Workbench /> : <Assistant />)}
  </section>;
}
