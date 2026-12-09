import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import { FINANCE_TAXONOMY, agentCandidate } from "../../shared/financeTaxonomy";
import {
  BENCHMARKS, CHANNELS, DEFAULT_ASSUMPTIONS, byChannel, byDomain, categoryShift, efficiency, modelMix, rebalance, released,
  type Channel, type Workforce,
} from "../../shared/workforce";
import { ICON, STAGES, STAGE_COLOR, type Overview, type StageId } from "./FimWorkbench";

/**
 * Tab 03, Operating model & workforce studio (wireframe v5 r2, approved by Rakesh 2026-12-09): the FIM stages linked to
 * four delivery channels, a mix simulator, the process taxonomy with headcount, and the next-gen efficiency case.
 * Headcount and activities come from /api/workforce (Databricks, or the labelled demo sample); benchmarks are cited;
 * assumptions are marked as such on screen.
 */
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const f0 = (v: number) => Math.round(v).toLocaleString("en-US");
const m1 = (v: number) => `CAD ${(v / 1e6).toFixed(1)}M`;

/** Which delivery channels each FIM stage lands in. */
export const STAGE_HOME: Record<StageId, Channel[]> = {
  src: ["shared_service"], land: ["shared_service"], fsdf: ["shared_service"], hub: ["shared_service", "coe"], gl: ["corporate_centre"], mis: ["coe", "business_located"],
};
const STAGE_AREA: Record<StageId, string> = { src: "r2r", land: "r2r", fsdf: "r2r", hub: "r2r", gl: "r2r", mis: "fpa" };
const DOMAINS = [...FINANCE_TAXONOMY.map((a) => ({ id: a.id.toUpperCase(), area: a })), { id: "FE", area: null }];
const DOM_COLOR = ["#f5c542", "#fb923c", "#4ade80", "#38bdf8", "#2dd4bf", "#a78bfa", "#7c90e8", "#94a3b8"];

/** Agent potential of an area: the share of its sourced activities that are agent candidates (from the taxonomy). */
export function agentShare(sourced: string[]): number {
  return sourced.length ? Math.round((100 * sourced.filter(agentCandidate).length) / sourced.length) : 0;
}

export function OperatingModelView({ data, overview }: { data: Workforce; overview: Overview | null }) {
  const cur = useMemo(() => byChannel(data.headcount, "current"), [data]);
  const tgt = useMemo(() => byChannel(data.headcount, "target"), [data]);
  const curTotal = CHANNELS.reduce((t, c) => t + cur[c.id].fte, 0);
  const tgtTotal = CHANNELS.reduce((t, c) => t + tgt[c.id].fte, 0);
  const [mix, setMix] = useState<Record<Channel, number>>(() => Object.fromEntries(CHANNELS.map((c) => [c.id, tgtTotal ? (100 * tgt[c.id].fte) / tgtTotal : 25])) as Record<Channel, number>);
  const [scale, setScale] = useState(DEFAULT_ASSUMPTIONS.automationScale);
  const [stage, setStage] = useState<StageId>("hub");
  const a = { ...DEFAULT_ASSUMPTIONS, automationScale: scale };
  const model = modelMix(data.headcount, mix);
  const dom = byDomain(data.headcount);
  const rel = released(data.activities, scale);
  const relTotal = rel.automation + rel.process + rel.none;
  const reinvest = Math.max(0, tgtTotal - (curTotal - relTotal));
  const curCost = CHANNELS.reduce((t, c) => t + cur[c.id].cost, 0);
  const effNow = efficiency(curTotal, curCost, a);
  const effNext = efficiency(model.total, model.cost, a);
  const shift = categoryShift(data.activities, tgtTotal, scale);
  const st = STAGES.find((s) => s.id === stage)!;
  const area = FINANCE_TAXONOMY.find((x) => x.id === STAGE_AREA[stage])!;
  const demo = data.mode === "demo";

  // waterfall: today, levers down, reinvestment up, next-gen
  const steps = [
    { label: "Today", v: curTotal, from: 0, c: "#94a3b8" },
    { label: "Automation", v: -rel.automation, from: curTotal - rel.automation, c: "#a78bfa" },
    { label: "Process redesign", v: -rel.process, from: curTotal - rel.automation - rel.process, c: "#2dd4bf" },
    { label: "AI assist", v: -rel.none, from: curTotal - relTotal, c: "#7c90e8" },
    { label: "Reinvest", v: reinvest, from: curTotal - relTotal, c: "#4ade80" },
    { label: "Next-gen", v: tgtTotal, from: 0, c: "#f5c542" },
  ];
  const maxV = Math.max(curTotal, tgtTotal, 1);
  const sy = (v: number) => 112 - (v / maxV) * 96;

  return (
    <div className="om">
      <div className="lm-bar">
        <h2>Operating model &amp; workforce studio</h2>
        {overview && <span className="om-chip ok">Lineage: {overview.gates.passed}/{overview.gates.total} gates pass</span>}
        {overview && <span className="om-chip">{overview.taxonomy.rules} posting rules</span>}
        <span className={`om-chip ${demo ? "warn" : "ok"}`}>{demo ? "Workforce: demo assumptions (tables not in Databricks yet)" : `Workforce: ${data.sources.join(", ")}`} · period {data.period}</span>
      </div>

      <section className="wb-sec" aria-label="FIM stages">
        <h2>6-stage FIM pipeline <span>click a stage: its operating-model home lights up below</span></h2>
        <div className="om-stages">
          {STAGES.map((s) => (
            <button key={s.id} className={`om-stg${stage === s.id ? " on" : ""}`} style={cvar(STAGE_COLOR[s.id])} onClick={() => setStage(s.id)} aria-pressed={stage === s.id}>
              <span className="om-h"><svg viewBox="-10 -10 20 20" className="om-ring"><circle r="9" /><g>{ICON[s.id]}</g></svg>{s.title}</span>
              <span className="om-ag">● {s.agent} agent · {s.layer}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="om-mid">
        <section className="wb-sec" aria-label="Operating model linkage">
          <h2>Operating-model linkage: FIM stage → target delivery channel</h2>
          <div className="om-quad">
            {CHANNELS.map((c) => {
              const on = STAGE_HOME[stage].includes(c.id);
              return (
                <div key={c.id} className={`om-q${on ? " on" : ""}`} style={cvar(c.color)}>
                  <b>{c.label}</b> <span className="tag c">{f0((100 * cur[c.id].fte) / (curTotal || 1))}% → {f0(mix[c.id])}% of FTE</span>
                  <i>{c.note}</i>
                  <p>{f0(cur[c.id].fte)} → <b>{f0(model.fte[c.id])}</b> FTE · stages: {STAGES.filter((s) => STAGE_HOME[s.id].includes(c.id)).map((s) => s.title).join(", ") || "none"}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="wb-sec om-sim" aria-label="FTE reallocation simulator">
          <h2>Workforce &amp; FTE reallocation simulator <span>drag to model · mix totals 100%</span></h2>
          {CHANNELS.map((c) => (
            <label key={c.id} className="om-sl" style={cvar(c.color)}>
              <span className="r"><span>{c.label}</span><span><b>{f0(mix[c.id])}%</b> <em>({f0((100 * cur[c.id].fte) / (curTotal || 1))}% today · {f0(cur[c.id].fte)} → {f0(model.fte[c.id])} FTE)</em></span></span>
              <input type="range" min={0} max={70} value={Math.round(mix[c.id])} onChange={(e) => setMix((m) => rebalance(m, c.id, Number(e.target.value)))} aria-label={`${c.label} share of FTE`} />
            </label>
          ))}
          <label className="om-sl" style={cvar("#a78bfa")}>
            <span className="r"><span>Automation rates on activities</span><span><b>{Math.round(scale * 100)}%</b> <em>of the per-activity assumption</em></span></span>
            <input type="range" min={50} max={150} value={Math.round(scale * 100)} onChange={(e) => setScale(Number(e.target.value) / 100)} aria-label="Automation rate scale" />
          </label>
          <div className="om-kp">
            <div style={cvar("#2dd4bf")}>Capacity released<b>{f0(relTotal)} FTE</b>{f0(rel.automation)} automation · {f0(rel.process)} process · {f0(rel.none)} AI assist</div>
            <div style={cvar("#fb923c")}>Finance headcount<b>{f0(curTotal)} → {f0(tgtTotal)}</b>{m1(curCost)} → {m1(model.cost)} people cost</div>
          </div>
          <div className="om-note">{demo ? "Demo assumptions: the workforce tables are not in Databricks yet, so this is the synthetic sample. " : "Headcount and activities from Databricks. "}Automation rates and cost per FTE are assumptions.</div>
        </section>
      </div>

      <section className="wb-sec" aria-label="Process taxonomy and headcount">
        <h2>8-domain process taxonomy &amp; headcount <span>agent potential = share of sourced activities that are agent candidates (taxonomy)</span></h2>
        <div className="om-tax">
          {DOMAINS.map((d, i) => {
            const h = dom[d.id] ?? { current: 0, target: 0 };
            const pot = d.area ? agentShare(d.area.sourced) : null;
            return (
              <div key={d.id} className="wb-tx" style={cvar(DOM_COLOR[i])}>
                <b>{d.area ? d.area.short : "FE"}</b><span className="om-fte">{f0(h.current)} → <b>{f0(h.target)}</b> FTE</span>
                <div className="om-sub">{d.area ? `${d.area.name} · ${d.area.apqc.map((p) => p.id).join("/")}` : "Finance enablement · systems, data, controls"}</div>
                {d.area ? d.area.sourced.slice(0, 2).map((x) => <div key={x}>• {x}</div>) : <><div>• Data quality checks</div><div>• Controls testing</div></>}
                {pot !== null && <div className="om-gp"><span><i style={{ width: `${pot}%` }} /></span><em>{pot >= 80 ? "High" : pot >= 50 ? "Med" : "Low"} {pot}%</em></div>}
              </div>
            );
          })}
        </div>
      </section>

      <div className="om-row">
        <section className="wb-sec" aria-label="Next-gen efficiency case">
          <h2>Next-gen efficiency case <span><b className="g">benchmark</b> = published, cited · <b className="a">assumption</b> = editable demo input</span></h2>
          <div className="om-eff">
            <div>
              <table className="te-table">
                <thead><tr><th>Measure</th><th>Today</th><th>Next-gen</th><th className="g">Median</th><th className="g">Top quartile</th></tr></thead>
                <tbody>
                  <tr><td>Finance FTEs per $1B revenue</td><td>{f0(effNow.ftePerBn)}</td><td><b>{f0(effNext.ftePerBn)}</b></td><td>{BENCHMARKS.ftePerBn.median}</td><td>{BENCHMARKS.ftePerBn.topQuartile}</td></tr>
                  <tr><td>Cost of finance per $1,000 revenue</td><td>${effNow.costPer1000.toFixed(1)}</td><td><b>${effNext.costPer1000.toFixed(1)}</b></td><td>${BENCHMARKS.costPer1000.median}</td><td>${BENCHMARKS.costPer1000.topQuartile}</td></tr>
                  <tr><td>Monthly close, days</td><td colSpan={2} className="mut">from the close calendar</td><td>{BENCHMARKS.closeDaysMedian.toFixed(1)}</td><td>—</td></tr>
                </tbody>
              </table>
              <div className="om-src">Benchmarks: {BENCHMARKS.source} <b className="a">Assumptions:</b> revenue CAD {(a.revenueCad / 1e9).toFixed(1)}B; people = {Math.round(a.peopleShare * 100)}% of finance cost.</div>
            </div>
            <div>
              <svg viewBox="0 0 390 132" className="om-wf" role="img" aria-label="FTE waterfall">
                {steps.map((s, i) => {
                  const top = s.v >= 0 ? s.from + s.v : s.from - s.v;
                  const lo = s.v >= 0 ? s.from : s.from;
                  const y = sy(Math.max(top, lo));
                  const h = Math.max(2, Math.abs(sy(lo) - sy(top)));
                  return (
                    <g key={s.label}>
                      <rect x={8 + i * 64} y={y} width="46" height={h} rx="2" fill={s.c} />
                      <text x={31 + i * 64} y={y - 3} textAnchor="middle">{s.label === "Today" || s.label === "Next-gen" ? f0(s.v) : `${s.v > 0 ? "+" : "−"}${f0(Math.abs(s.v))}`}</text>
                      <text x={31 + i * 64} y="128" textAnchor="middle" className="l">{s.label}</text>
                    </g>
                  );
                })}
              </svg>
              <div className="om-src">Released capacity = activity FTE × automation-rate assumption; {f0(curTotal - tgtTotal)} FTE net reduction, {f0(reinvest)} FTE moved to CoE and partnering.</div>
            </div>
            <div>
              {shift.map((r) => (
                <div key={r.cat} className="om-rc">
                  <span>{{ run: "Run · transactional", control: "Control · governance", partner: "Partner · insight", other: "Other" }[r.cat]}</span>
                  <span className="om-bar"><i style={{ width: `${r.today * 2}%`, opacity: 0.4 }} /></span>
                  <span className="om-bar"><i style={{ width: `${r.next * 2}%` }} /></span>
                  <b>{r.today}% → {r.next}%</b>
                </div>
              ))}
              <div className="om-src">Run / Control / Partner from the activity categories; reinvested capacity goes to Partner and Control.</div>
            </div>
          </div>
        </section>

        <aside className="wb-sec wb-insp om-insp" style={cvar(STAGE_COLOR[stage])} aria-label="Node inspector">
          <h2>Node inspector</h2>
          <div className="wb-insp-t">{st.title}</div>
          <div>Layer: <b>{st.layer}</b> · agent: <b style={{ color: STAGE_COLOR[stage] }}>{st.agent} agent</b></div>
          <div>Operating-model home: <b>{STAGE_HOME[stage].map((c) => CHANNELS.find((x) => x.id === c)!.label).join(" + ")}</b></div>
          <div>Linked taxonomy: <b>{area.short} · APQC {area.apqc[0].id}</b></div>
          <div>Sourced vs retained ({area.short}): <b>{area.sourced.length} sourced · {area.retained.length} retained</b></div>
          <div className="om-split"><i style={{ width: `${(100 * area.sourced.length) / (area.sourced.length + area.retained.length)}%` }} /></div>
          <div>{area.short} headcount: <b>{f0(dom[area.id.toUpperCase()]?.current ?? 0)} → {f0(dom[area.id.toUpperCase()]?.target ?? 0)} FTE</b></div>
          <h2 style={{ marginTop: 6 }}>Human checkpoints</h2>
          {["Controller approves rule changes", "CFO signs off target mix", "HR reviews redeployment plan"].map((h) => <span key={h} className="wb-hum">◉ {h}</span>)}
        </aside>
      </div>

      <section className="wb-sec wb-tel" aria-label="Telemetry">
        <h2>Live agent telemetry <span>{demo ? "workforce lines are demo assumptions" : "workforce lines from Databricks"}</span></h2>
        <div className="wb-log" role="log">
          <span className="wb-pill" style={cvar("#a78bfa")}><b className="who">Workforce model</b> → <b>CFO</b>: {f0(relTotal)} FTE released, {f0(curTotal - tgtTotal)} net out, {f0(reinvest)} reinvested</span>
          <span className="wb-pill" style={cvar("#f5c542")}><b className="who">Workforce model</b> → <b>CFO</b>: FTE per $1B {f0(effNow.ftePerBn)} → {f0(effNext.ftePerBn)} (median {BENCHMARKS.ftePerBn.median})</span>
          {overview && <span className="wb-pill" style={cvar(STAGE_COLOR.hub)}><b className="who">Rules agent</b> → <b>Reconcile agent</b>: {overview.taxonomy.rules} rules map {f0(overview.journals.count)} journals</span>}
        </div>
      </section>
    </div>
  );
}

export function OperatingModel() {
  const [data, setData] = useState<Workforce | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    getJSON<Workforce>("/api/workforce").then(setData, (e) => setError(errText(e)));
    getJSON<Overview>("/api/finance/overview").then(setOverview, () => undefined);
  }, []);
  if (error) return <div className="wb-err">The workforce model could not be read: {error}</div>;
  if (!data) return <div className="wb-err" style={{ borderColor: "#2f3443", color: "#8c95ae" }}>Reading the workforce tables…</div>;
  return <OperatingModelView data={data} overview={overview} />;
}
