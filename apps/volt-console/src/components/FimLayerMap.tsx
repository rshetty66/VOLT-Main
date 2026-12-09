import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import type { Flow } from "./FimTrace";
import { STAGES, STAGE_COLOR, sourceLabel, type Overview, type StageId } from "./FimWorkbench";

/**
 * Tab 03, 3D layer map (wireframes v4, approved by Rakesh 2026-12-09): the six FIM tiers as stacked planes, one
 * lineage path through them for a picked flow, a numbered drilldown spot per tier, and an inspector with the lineage
 * check and the thin GL vs thick sub-ledger split. Every value is read from the Databricks snapshot (/api/finance/*).
 */
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const AGENTS = ["Ingestion", "Cleansing", "Enrichment", "Rules", "Reconcile", "Consolidation"];

/** The flows worth tracing, largest first: one per source, event and account. */
export function targets(flows: Flow[], n = 15): Flow[] {
  return [...flows].sort((a, b) => b.journals - a.journals).slice(0, n);
}

/** One drilldown spot per tier, bottom (source) to top (reporting), from the flow's own fields. */
export function spots(f: Flow): { stage: StageId; title: string; detail: string }[] {
  return [
    { stage: "src", title: sourceLabel(f.src), detail: f.event },
    { stage: "land", title: "Landed", detail: `${f.journals.toLocaleString("en-US")} journal lines · event ${f.arc}` },
    { stage: "fsdf", title: "Conformed", detail: `${f.product} · ${f.domain}` },
    { stage: "hub", title: `Rule ${f.fpr}`, detail: `Dr ${f.rule_dr} / Cr ${f.rule_cr}` },
    { stage: "gl", title: `GL ${f.account}`, detail: f.account_name },
    { stage: "mis", title: f.fs_line, detail: `${f.segment} segment` },
  ];
}

/** Thin GL vs thick sub-ledger: GL accounts against the account × product × segment × event keys below them. */
export function coaSplit(flows: Flow[]): { accounts: number; keys: number } {
  return {
    accounts: new Set(flows.map((f) => f.account)).size,
    keys: new Set(flows.map((f) => `${f.account}|${f.product}|${f.segment}|${f.arc}`)).size,
  };
}

/** The hand-offs along the path, as telemetry pills. */
export function pathLog(f: Flow, o: Overview | null): { who: string; to: string; stage: StageId; text: string }[] {
  return [
    { who: "Ingestion", to: "Cleansing", stage: "src", text: `${sourceLabel(f.src)} · ${f.event}` },
    { who: "Cleansing", to: "Enrichment", stage: "land", text: `${f.journals.toLocaleString("en-US")} journal lines landed` },
    { who: "Enrichment", to: "Rules", stage: "fsdf", text: `conformed to ${f.product}, ${f.domain}` },
    { who: "Rules", to: "Reconcile", stage: "hub", text: `rule ${f.fpr} · Dr ${f.rule_dr} / Cr ${f.rule_cr}` },
    { who: "Reconcile", to: "Consolidation", stage: "gl", text: `GL ${f.account}${o ? ` · gates ${o.gates.passed}/${o.gates.total}` : ""}` },
    { who: "Consolidation", to: "Finance HQ", stage: "mis", text: `${f.fs_line} · ${f.segment}` },
  ];
}

const W = 600;
const GAP = 104;
const plane = (i: number) => ({ cx: 300 + (i - 2.5) * 14, cy: 62 + (5 - i) * GAP });
const diamond = (cx: number, cy: number, dy = 0) => `${cx - 210},${cy + dy} ${cx},${cy - 54 + dy} ${cx + 210},${cy + dy} ${cx},${cy + 54 + dy}`;
const spotAt = (i: number) => { const p = plane(i); return { x: p.cx - 20 + i * 8, y: p.cy }; };

function LayerSvg({ list, step }: { list: ReturnType<typeof spots>; step: number }) {
  const pts = list.map((_, i) => spotAt(i));
  const lit = pts.slice(0, step);
  const d = lit.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
  return (
    <svg className="lm-svg" viewBox={`0 0 ${W + 260} 640`} role="img" aria-label="FIM tiers and the lineage path">
      {list.map((s, i) => {
        const { cx, cy } = plane(i);
        const c = STAGE_COLOR[s.stage];
        return (
          <g key={s.stage} style={cvar(c)} className="lm-plane">
            <polygon points={diamond(cx, cy, 6)} className="lm-edge" />
            <polygon points={diamond(cx, cy)} className="lm-face" />
            {[-120, -60, 60, 120].map((dx, k) => (
              <g key={k} className="lm-db" transform={`translate(${cx + dx},${cy + (k % 2 ? 18 : -16)})`}>
                <ellipse cx="0" cy="-4" rx="7" ry="2.6" /><path d="M-7,-4 v8 a7,2.6 0 0 0 14,0 v-8" />
              </g>
            ))}
          </g>
        );
      })}
      {lit.length > 1 && <path className="lm-path" d={d} />}
      {lit.length > 1 && <circle className="lm-dot" r="3.5"><animateMotion dur="2.6s" repeatCount="indefinite" path={d} /></circle>}
      {list.map((s, i) => {
        const p = pts[i];
        const on = i < step;
        const ly = p.y - 16;
        return (
          <g key={s.stage} className={`lm-spot${on ? " on" : ""}`} style={cvar(STAGE_COLOR[s.stage])}>
            <rect x={p.x - 11} y={p.y - 6} width="22" height="12" rx="3" />
            <circle cx={p.x} cy={p.y} r="3" />
            {on && (
              <>
                <line x1={p.x + 11} y1={p.y} x2={W + 2} y2={ly + 8} />
                <g transform={`translate(${W + 4},${ly - 4})`}>
                  <rect width="250" height="28" rx="4" />
                  <text x="7" y="11"><tspan className="lm-n">Drilldown spot #{i + 1}</tspan> {s.title}</text>
                  <text x="7" y="22" className="lm-d">{s.detail}</text>
                </g>
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function LayerMapView({ flows, overview, onOpenTrace }: { flows: Flow[]; overview: Overview | null; onOpenTrace?: () => void }) {
  const list = useMemo(() => targets(flows), [flows]);
  const [pick, setPick] = useState(0);
  const [step, setStep] = useState(6);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    if (step >= 6) { setPlaying(false); return; }
    const t = setTimeout(() => setStep((s) => s + 1), 800);
    return () => clearTimeout(t);
  }, [playing, step]);
  const f = list[pick];
  const coa = useMemo(() => coaSplit(flows), [flows]);
  if (!f) return <div className="wb-err">No lineage flows in the snapshot yet.</div>;
  const sp = spots(f);
  const log = pathLog(f, overview);
  const gatesOk = overview ? overview.gates.passed === overview.gates.total : null;
  return (
    <div className="lm">
      <div className="lm-bar">
        <h2>3D multi-tier FIM architecture &amp; data lineage map</h2>
        <button className="lm-btn go" onClick={() => { setStep(0); setPlaying(true); }}>▶ Trace path</button>
        <button className="lm-btn" onClick={() => setPlaying((p) => !p)} aria-pressed={playing} aria-label={playing ? "Pause" : "Resume"}>{playing ? "❚❚" : "▶"}</button>
        <label className="lm-sel">Target
          <select value={pick} onChange={(e) => { setPick(Number(e.target.value)); setStep(6); setPlaying(false); }}>
            {list.map((x, i) => <option key={i} value={i}>{sourceLabel(x.src)} · {x.event} → GL {x.account}</option>)}
          </select>
        </label>
      </div>
      <div className="lm-grid">
        <section className="wb-sec lm-tiers" aria-label="Tiers">
          <h2>Drilldown &amp; lineage trace overlay</h2>
          {[...STAGES].reverse().map((s) => (
            <div key={s.id} className="lm-tier" style={cvar(STAGE_COLOR[s.id])}>
              <b>{s.title}</b>
              <span className="lm-ag">● {s.agent} agent · {s.layer}</span>
              <ul>{(s.id === "src" ? ["Core banking, cards, markets", "Procure to pay, adjustments"] : s.steps.slice(0, 4)).map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          ))}
        </section>
        <section className="wb-sec lm-stage" aria-label="Layer map">
          <LayerSvg list={sp} step={step} />
        </section>
        <aside className="wb-sec wb-insp lm-insp" style={cvar(STAGE_COLOR.hub)} aria-label="Inspector">
          <h2>Side inspector · drilldown &amp; lineage verification</h2>
          <div className="wb-insp-t">Target</div>
          <div>{f.event} → GL {f.account} → {f.fs_line}</div>
          <div className="wb-insp-t">Lineage verification</div>
          <div>Control gates: <b className={gatesOk ? "ok" : "bad"}>{overview ? `${overview.gates.passed}/${overview.gates.total} ${gatesOk ? "PASS" : "with failures"}` : "loading"}</b></div>
          <div>Hop count: <b>6</b></div>
          <div>Journal lines on this path: <b>{f.journals.toLocaleString("en-US")}</b></div>
          <div>Debit amount: <b>{f.dr.toLocaleString("en-US", { maximumFractionDigits: 0 })}</b></div>
          {overview && <div>Journals outside lineage: <b className={overview.journals.outside_lineage ? "warn" : "ok"}>{overview.journals.outside_lineage}{overview.journals.outside_lineage ? " → open" : ""}</b></div>}
          <div className="wb-insp-t">Process owner</div>
          <div>Sourced: <b>shared services (accounting ops)</b></div>
          <div>Retained: <b>finance governance</b></div>
          <div>APQC: <b>Record to report 9.3 → Consolidation 9.10</b></div>
          <div className="wb-insp-t">CoA breakdown</div>
          <div>Thin GL: <b>{coa.accounts} accounts</b> · thick sub-ledger: <b>{coa.keys.toLocaleString("en-US")} keys</b></div>
          <div className="lm-coa" role="img" aria-label={`${coa.accounts} GL accounts against ${coa.keys} sub-ledger keys`}><i style={{ width: `${Math.max(4, (100 * coa.accounts) / Math.max(1, coa.keys))}%` }} /></div>
          <div className="lm-coal"><span>Thin GL</span><span>Thick sub-ledger (account × product × segment × event)</span></div>
          <div className="wb-insp-t">Agents on this path</div>
          <div>{AGENTS.join(" · ")}</div>
          {onOpenTrace && <button className="lm-btn go" onClick={onOpenTrace}>Open lineage trace ▸</button>}
        </aside>
      </div>
      <section className="wb-sec wb-tel" aria-label="Lineage trace log">
        <h2>Agent telemetry &amp; lineage trace log <span>data checks from the Databricks snapshot{overview ? ` · ${overview.generated}` : ""}</span></h2>
        <div className="wb-log" role="log">
          {log.slice(0, Math.max(1, step)).map((l) => (
            <span key={l.who} className="wb-pill" style={cvar(STAGE_COLOR[l.stage])}><b className="who">{l.who} agent</b> → <b>{l.to}</b>: {l.text}</span>
          ))}
        </div>
      </section>
    </div>
  );
}

export function FimLayerMap({ onOpenTrace }: { onOpenTrace?: () => void }) {
  const [flows, setFlows] = useState<Flow[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    getJSON<{ flows: Flow[] }>("/api/finance/lineage?limit=1000").then((l) => setFlows(l.flows), (e) => setError(errText(e)));
    getJSON<Overview>("/api/finance/overview").then(setOverview, () => undefined);
  }, []);
  if (error) return <div className="wb-err">The finance model could not be read from Databricks: {error}</div>;
  if (!flows.length) return <div className="wb-err" style={{ borderColor: "#2f3443", color: "#8c95ae" }}>Reading the lineage from Databricks…</div>;
  return <LayerMapView flows={flows} overview={overview} onOpenTrace={onOpenTrace} />;
}
