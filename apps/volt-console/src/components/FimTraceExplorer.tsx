import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import type { Flow } from "./FimTrace";
import { ICON, STAGES, STAGE_COLOR, sourceLabel, type Overview, type StageId } from "./FimWorkbench";

/**
 * Tab 03, lineage trace explorer (wireframes v4, approved by Rakesh 2026-12-09): one transaction flow hop by hop from
 * source to report, the agents that hand it on, a backward trace from the reported line down to its sources, and a
 * drilldown table with the audit trail. Every value is read from the Databricks snapshot (/api/finance/*).
 */
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const money = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(0)}k` : v.toFixed(0));

/** What each hop shows for one flow: a title, a subtitle and its sub-steps, all from the flow's fields. */
export function hops(f: Flow): { stage: StageId; title: string; sub: string; lines: string[] }[] {
  const land = STAGES.find((s) => s.id === "land")!;
  return [
    { stage: "src", title: sourceLabel(f.src), sub: f.event, lines: [`Event code ${f.arc}`, `${f.journals.toLocaleString("en-US")} journal lines`, `Debit ${money(f.dr)}`] },
    { stage: "land", title: "Staging & cleansing", sub: "Landing · bronze", lines: land.steps.slice(0, 4) },
    { stage: "fsdf", title: "FSDF conformation", sub: "Databricks · silver", lines: [`Product ${f.product}`, `Domain ${f.domain}`, `Segment ${f.segment}`, `FIM line ${f.line} › ${f.line4}`] },
    { stage: "hub", title: "Accounting rules engine", sub: "CoA mapping & rules", lines: [`Event ${f.event}`, `Rule ${f.fpr}`, `Dr ${f.rule_dr} / Cr ${f.rule_cr}`, "Sub-ledger: thick CoA"] },
    { stage: "gl", title: "GL posting", sub: "thin GL", lines: [`Post to ${f.account}`, f.account_name, "IFRS primary ledger"] },
    { stage: "mis", title: "Reporting", sub: "downstream", lines: [f.fs_line, `${f.segment} segment`, "Management & regulatory reporting"] },
  ];
}

/** From the reported line back down: line total, account total, rules and products behind the account. */
export function backward(flows: Flow[], f: Flow) {
  const line = flows.filter((x) => x.fs_line === f.fs_line);
  const acct = flows.filter((x) => x.account === f.account);
  return {
    lineDr: line.reduce((t, x) => t + x.dr, 0),
    acctJournals: acct.reduce((t, x) => t + x.journals, 0),
    rules: new Set(acct.map((x) => x.fpr)).size,
    products: new Set(acct.map((x) => x.product)).size,
    sources: new Set(acct.map((x) => sourceLabel(x.src))).size,
  };
}

const EDGE = ["raw → staged", "staged → enriched", "enriched → rule entry", "rule entry → posted", "posted → reported"];

function AgentRow({ picked }: { picked: StageId }) {
  const xs = [70, 250, 430, 610, 790, 970];
  return (
    <svg className="wb-flow te-agents" viewBox="0 0 1040 96" role="img" aria-label="Agents on this trace">
      {xs.slice(0, -1).map((x, i) => {
        const d = `M${x + 19},44 L${xs[i + 1] - 19},44`;
        const c = STAGE_COLOR[STAGES[i].id];
        return (
          <g key={i} style={cvar(c)}>
            <path className={`wb-edge${STAGES[i].id === picked ? " live" : ""}`} d={d} />
            <circle className="wb-pin" r="2.4"><animateMotion dur="2.4s" repeatCount="indefinite" path={d} /></circle>
            <text className="wb-elabel" x={(x + xs[i + 1]) / 2} y="36" textAnchor="middle">{EDGE[i]}</text>
          </g>
        );
      })}
      <g style={cvar("#7c90e8")}>
        <path className="wb-edge" strokeDasharray="4 4" d={`M${xs[2]},22 C${xs[2] + 80},2 ${xs[4] - 80},2 ${xs[4]},22`} />
        <text className="wb-elabel" x={(xs[2] + xs[4]) / 2} y="10" textAnchor="middle" fill="#7c90e8">Verifier: sub-ledger = GL</text>
      </g>
      {STAGES.map((s, i) => (
        <g key={s.id} className={`wb-agent${s.id === picked ? " on" : ""}`} style={cvar(STAGE_COLOR[s.id])} transform={`translate(${xs[i]},44)`}>
          <circle className="wb-halo" r="20" />
          <circle className="wb-think" r="25" />
          <circle className="wb-ring" r="16" />
          <g className="wb-ico">{ICON[s.id]}</g>
          <text className="wb-name" y="30" textAnchor="middle">{s.agent} agent</text>
          <text className="wb-role" y="39" textAnchor="middle">{s.layer}</text>
        </g>
      ))}
    </svg>
  );
}

export function TraceExplorerView({ flows, overview }: { flows: Flow[]; overview: Overview | null }) {
  const segments = useMemo(() => [...new Set(flows.map((f) => f.segment))].sort(), [flows]);
  const [segment, setSegment] = useState("");
  const [mode, setMode] = useState<"forward" | "backward">("forward");
  const list = useMemo(() => [...flows].filter((f) => !segment || f.segment === segment).sort((a, b) => b.journals - a.journals).slice(0, 25), [flows, segment]);
  const [pick, setPick] = useState(0);
  const [hop, setHop] = useState<StageId>("hub");
  const f = list[Math.min(pick, list.length - 1)];
  if (!f) return <div className="wb-err">No lineage flows in the snapshot yet.</div>;
  const hs = hops(f);
  const back = backward(flows, f);
  const order = mode === "forward" ? hs : [...hs].reverse();
  const outside = overview?.journals.outside_lineage ?? 0;
  return (
    <div className="te">
      <div className="lm-bar">
        <h2>FIM data lineage &amp; hop-by-hop trace explorer</h2>
        <label className="lm-sel">Trace mode
          <select value={mode} onChange={(e) => setMode(e.target.value as "forward" | "backward")}><option value="forward">Forward: source to report</option><option value="backward">Backward: report to source</option></select>
        </label>
        <label className="lm-sel">Segment
          <select value={segment} onChange={(e) => { setSegment(e.target.value); setPick(0); }}><option value="">All segments</option>{segments.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        </label>
        <label className="lm-sel">Trace target
          <select value={pick} onChange={(e) => setPick(Number(e.target.value))}>{list.map((x, i) => <option key={i} value={i}>{sourceLabel(x.src)} · {x.event} → GL {x.account}</option>)}</select>
        </label>
      </div>
      <div className="te-crumb">Architecture › Data lineage trace › <b>{f.event} → GL {f.account}</b></div>
      <div className="te-kpis">
        <span><b>6</b> lineage hops</span>
        {overview && <span><b>{overview.taxonomy.rules}</b> rules in scope</span>}
        {overview && <span><b className={overview.gates.passed === overview.gates.total ? "ok" : "warn"}>{overview.gates.passed}/{overview.gates.total}</b> control gates pass</span>}
        <span><b>{f.journals.toLocaleString("en-US")}</b> journal lines on this trace</span>
        <span><b className={outside ? "warn" : "ok"}>{outside}</b> journal{outside === 1 ? "" : "s"} outside lineage</span>
      </div>

      <section className="wb-sec te-graph" aria-label="Hop by hop trace">
        <div className="te-hops">
          {order.map((h, i) => {
            const st = STAGES.find((s) => s.id === h.stage)!;
            return (
              <div key={h.stage} className="te-col">
                <div className="te-colh">{st.title}</div>
                <span className="te-chip" style={cvar(STAGE_COLOR[h.stage])}>● {st.agent} agent</span>
                <button className={`te-node${hop === h.stage ? " on" : ""}`} style={cvar(STAGE_COLOR[h.stage])} onClick={() => setHop(h.stage)} aria-pressed={hop === h.stage}>
                  <b>{h.title}</b><i>{h.sub}</i>
                  {h.lines.map((l) => <span key={l}>└ {l}</span>)}
                </button>
                {i < order.length - 1 && <span className="te-arrow" aria-hidden="true">{mode === "forward" ? "→" : "←"}</span>}
              </div>
            );
          })}
        </div>
        <div className="te-sub">Agents on this trace · hand-offs</div>
        <AgentRow picked={hop} />
        <div className="te-back">
          <span className="te-backh">Backward trace · from the reported number down to its sources</span>
          <span className="te-b">{f.fs_line} · Dr {money(back.lineDr)}</span>←
          <span className="te-b">GL {f.account} · {back.acctJournals.toLocaleString("en-US")} journal lines</span>←
          <span className="te-b">{back.rules} posting rule{back.rules === 1 ? "" : "s"}</span>←
          <span className="te-b">{back.products} product{back.products === 1 ? "" : "s"} · {back.sources} source{back.sources === 1 ? "" : "s"}</span>
          {outside > 0 && <>←<span className="te-b warn">{outside} journal outside lineage → needs an owner</span></>}
        </div>
      </section>

      <section className="wb-sec te-drill" aria-label="Transaction drilldown inspector">
        <h2>Transaction drilldown inspector <span>{overview ? `Databricks snapshot · ${overview.generated}` : ""}</span></h2>
        <table className="te-table">
          <thead><tr><th>Source value</th><th>Enriched (FSDF)</th><th>Rule entry (hub)</th><th>GL posted</th><th>Report impact</th></tr></thead>
          <tbody><tr>
            <td>{sourceLabel(f.src)} · {f.event}<br />{f.journals.toLocaleString("en-US")} lines · Dr {money(f.dr)}</td>
            <td>{f.product} · {f.domain}<br />segment {f.segment} · {f.line} › {f.line4}</td>
            <td>Dr {f.rule_dr}<br />Cr {f.rule_cr}<br />Rule {f.fpr}</td>
            <td>{f.account} {f.account_name}<br />IFRS primary · thin CoA</td>
            <td>{f.fs_line}<br />{f.segment} segment</td>
          </tr></tbody>
        </table>
        <div className="te-audit"><b>Audit trail &amp; agent log:</b> {STAGES.map((s) => `${s.agent} agent`).join(" → ")} (verified: sub-ledger = GL, gates {overview ? `${overview.gates.passed}/${overview.gates.total}` : "n/a"})</div>
      </section>
      <div className="te-stream">● Lineage trace: hop 1 to hop 6 read from the snapshot · {outside ? `${outside} journal outside lineage waits for an owner` : "no journals outside lineage"}</div>
    </div>
  );
}

export function FimTraceExplorer() {
  const [flows, setFlows] = useState<Flow[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    getJSON<{ flows: Flow[] }>("/api/finance/lineage?limit=1000").then((l) => setFlows(l.flows), (e) => setError(errText(e)));
    getJSON<Overview>("/api/finance/overview").then(setOverview, () => undefined);
  }, []);
  if (error) return <div className="wb-err">The finance model could not be read from Databricks: {error}</div>;
  if (!flows.length) return <div className="wb-err" style={{ borderColor: "#2f3443", color: "#8c95ae" }}>Reading the lineage from Databricks…</div>;
  return <TraceExplorerView flows={flows} overview={overview} />;
}
