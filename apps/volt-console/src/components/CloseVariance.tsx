import { useEffect, useState, type CSSProperties } from "react";
import { getJSON } from "../api";
import { friendlyError, type FriendlyError } from "../netGuard";
import { bridge, eliminationOutliers, monthLabel, varianceHeadline, type CloseRun } from "../../shared/closeBreaks";
import { ErrorState, Skeleton } from "./PageState";
import { ZoomPan } from "./ZoomPan";

/**
 * Close > Variance: what moved between periods, from registry_close.fact_consolidation_run, with the Variance agent.
 * Month on month only: Databricks has no plan or forecast table yet, and the page says so instead of inventing one.
 */

const cad = (v: number): string => `${v < 0 ? "−" : ""}CA$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
const signed = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}CA$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;

export const VARIANCE_STEPS: [string, string][] = [
  ["The Databricks agent pulls both periods' journal lines by entity, product and event (SQL)", "warehouse"],
  ["Ranks the drivers that explain most of the movement", "SQL"],
  ["Writes commentary per driver, each figure linked to its lines", "Sonnet"],
  ["The Verifier checks the drivers add up to the movement", "Haiku"],
];

export function variancePrompt(from: CloseRun, to: CloseRun, outliers: string[]): string {
  const b = bridge(from, to);
  return `Variance agent: explain the movement in the consolidated total from ${from.period} to ${to.period} (${signed(b.move)}; entity balances ${signed(b.entity)}, eliminations ${signed(b.elim)}), ` +
    "from workspace.registry_close.fact_consolidation_run and the journal lines behind it. Use the Databricks agent to rank the entities, products and events that drive it, " +
    "write commentary per driver with each figure linked to its lines, and check the drivers add up to the movement. " +
    `Variance is month on month: there is no plan or forecast table in Databricks.${outliers.length ? ` Also flag the elimination outlier in ${outliers.join(", ")}.` : ""}`;
}

export function CloseVarianceView({ runs, generated, onAsk }: { runs: CloseRun[]; generated: string; onAsk: (prompt: string) => void }) {
  const [at, setAt] = useState(runs.length - 1);
  if (runs.length < 2) {
    return (
      <section className="bd cb"><div className="bd-empty"><b>Not enough periods to compare</b><p>Databricks returned {runs.length} consolidation {runs.length === 1 ? "run" : "runs"}; variance needs two.</p></div></section>
    );
  }
  const i = Math.max(1, at);
  const from = runs[i - 1], to = runs[i];
  const b = bridge(from, to);
  // Balances are credit-negative in the ledger; the chart and bridge read in balance size so a bigger bar is a bigger balance.
  const flip = to.post < 0 ? -1 : 1;
  const outliers = eliminationOutliers(runs);
  const normal = runs.filter((r) => !outliers.includes(r.period)).map((r) => Math.abs(r.post));
  const top = Math.max(...normal, 1) * 1.08;
  const W = 760, H = 150, gap = 3, bw = (W - gap * (runs.length - 1)) / runs.length;
  const steps = [
    { l: `${monthLabel(from.period).split(" ")[0]} total`, v: Math.abs(from.post), c: "#38bdf8", base: 0 },
    { l: "Entity balances", v: b.entity * flip, c: "#4ade80", delta: true },
    { l: "Eliminations", v: b.elim * flip, c: "#a3a3a3", delta: true },
    { l: `${monthLabel(to.period).split(" ")[0]} total`, v: Math.abs(to.post), c: "#f5c542", base: 0 },
  ];
  const bmax = Math.max(Math.abs(from.post), Math.abs(to.post)) * 1.15;
  let run = Math.abs(from.post);
  return (
    <section className="bd cb" aria-label="Variance">
      <header className="bd-head">
        <p className="bd-eyebrow">Banking · Close · Variance · Databricks snapshot {generated}</p>
        <h1 className="bd-headline">{varianceHeadline(b)}</h1>
      </header>
      <section className="bd-kpis" aria-label="Key figures">
        <div className="bd-kpi"><small>Movement, {monthLabel(to.period)} vs {monthLabel(from.period)}</small><b className="cb-wait">{cad(Math.abs(b.move))}</b><p>consolidated total after eliminations{b.pct !== null ? `, ${Math.abs(b.pct).toFixed(1)}%` : ""}</p></div>
        <div className="bd-kpi"><small>From entity balances</small><b>{signed(b.entity * flip)}</b><p>pre-consolidation, {to.entities} entities</p></div>
        <div className="bd-kpi"><small>From eliminations</small><b>{signed(b.elim * flip)}</b><p>eliminations were {cad(Math.abs(to.elim))} this period</p></div>
        <div className="bd-kpi"><small>Against plan</small><b className="cb-muted">No plan</b><p className="cb-wait">Needs a plan table in Databricks</p></div>
      </section>
      <div className="cb-grid">
        <div className="bd-card cb-var">
          <div className="bd-card-hd"><h2 className="bd-h2">Consolidated balance by month</h2><span className="bd-sub">CA$, {runs.length} months · select a bar to explain it</span></div>
          <ZoomPan label={`Consolidated balance by month, ${runs[0].period} to ${runs[runs.length - 1].period}`} className="cb-chart">
            <svg viewBox={`0 0 ${W} ${H + 18}`}>
              {runs.map((r, k) => {
                const out = outliers.includes(r.period);
                const h = Math.min(H, (Math.abs(r.post) / top) * H);
                return (
                  <g key={r.period} className="cb-barg" onClick={() => setAt(k)} style={{ cursor: k ? "pointer" : "default" }}>
                    <title>{`${monthLabel(r.period)}: ${cad(Math.abs(r.post))}${out ? ` (eliminations ${cad(Math.abs(r.elim))}, an outlier; bar clipped)` : ""}`}</title>
                    <rect x={k * (bw + gap)} y={H - h} width={bw} height={h} rx={2} fill={out ? "#f87171" : k === i ? "#f5c542" : "#38bdf8"} opacity={out || k === i ? 1 : 0.55} />
                    {(k % 3 === 0 || k === runs.length - 1) && <text x={k * (bw + gap) + bw / 2} y={H + 13} textAnchor="middle" className="cb-xl">{r.period.slice(2)}</text>}
                  </g>
                );
              })}
            </svg>
          </ZoomPan>
          {outliers.length > 0 && <p className="bd-caption"><span className="cb-bad">■</span> {outliers.map(monthLabel).join(", ")}: eliminations at least ten times the usual month. The Variance agent flags {outliers.length === 1 ? "it" : "them"} to explain; the bar is clipped.</p>}
          <div className="bd-card-hd"><h2 className="bd-h2">Bridge: {monthLabel(from.period)} to {monthLabel(to.period)}</h2></div>
          <ZoomPan label={`Bridge from ${from.period} to ${to.period}`} className="cb-bridge">
            <svg viewBox={`0 0 ${W} 150`}>
              {steps.map((s, k) => {
                const x = 20 + k * 185, w = 150, sc = (v: number) => (v / bmax) * 110;
                let y0: number, y1: number;
                if (s.delta) { y0 = run; y1 = run + s.v; run = y1; } else { y0 = 0; y1 = s.v; }
                const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
                const top = 125 - sc(hi), h = Math.max(2, sc(hi) - sc(lo));
                return (
                  <g key={s.l}>
                    <rect x={x} y={top} width={w} height={h} rx={3} fill={s.c} />
                    <text x={x + w / 2} y={top - 5} textAnchor="middle" className="cb-bl">{s.delta ? signed(s.v) : cad(s.v)}</text>
                    <text x={x + w / 2} y={143} textAnchor="middle" className="cb-xl">{s.l}</text>
                  </g>
                );
              })}
            </svg>
          </ZoomPan>
        </div>
        <div className="bd-card cb-insp">
          <div className="bd-card-hd">
            <span className="bd-dot" style={{ "--c": "#4ade80" } as CSSProperties} />
            <h2 className="bd-h2">Variance agent</h2>
            <button type="button" className="bd-btn" style={{ marginLeft: "auto" }} onClick={() => onAsk(variancePrompt(from, to, outliers))}>Explain {monthLabel(to.period)}</button>
          </div>
          <ol className="cb-steps">
            {VARIANCE_STEPS.map(([t, m], k) => <li key={t}><span className="cb-n">{k + 1}</span><span>{t}</span><em>{m}</em></li>)}
          </ol>
          <p className="bd-sub">The brief opens in the Console composer; press Run and the agent flow shows each step. The commentary can be exported to a deck.</p>
          <div className="bd-empty">
            <b>Plan vs actual needs a plan table</b>
            <p>Create registry_close.fact_plan in Databricks (period, entity, account_code, segment, version BUDGET or FORECAST, amount_cad). Today the only comparison is month on month.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function CloseVariance({ onAsk }: { onAsk: (prompt: string) => void }) {
  const [data, setData] = useState<{ runs: CloseRun[]; generated: string } | null>(null);
  const [failed, setFailed] = useState<FriendlyError | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    setFailed(null);
    getJSON<{ runs: CloseRun[]; generated: string }>("/api/finance/close").then(setData, (e) => setFailed(friendlyError(e, "Sign in to see the variance.")));
  }, [n]);
  if (failed) return <ErrorState error={failed} onRetry={() => setN(n + 1)} />;
  if (!data) return <Skeleton blocks={[4, 2]} label="Reading the consolidation runs from Databricks" />;
  return <CloseVarianceView runs={data.runs ?? []} generated={data.generated} onAsk={onAsk} />;
}
