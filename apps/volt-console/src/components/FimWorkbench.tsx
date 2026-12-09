import { useEffect, useMemo, useState, type CSSProperties, type ReactElement } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import { FINANCE_TAXONOMY, agentCandidate } from "../../shared/financeTaxonomy";
import type { Flow } from "./FimTrace";

/**
 * Tab 03, Workbench view (wireframes v3, approved by Rakesh 2026-12-09): one dense page in his "Finance
 * Transformation Workbench" reference. Stacked bands: the FIM stage pipeline as chevrons with boxed sub-steps, the
 * sourced vs retained taxonomy band, the use case's agentic flow, a node inspector, and a telemetry console.
 *
 * Every count comes from the Databricks finance snapshot (/api/finance/*). Stage sub-steps are the reference
 * architecture's own labels. Source systems are shown by what they do, never by vendor name. The agent chips are
 * the roles each stage hands to agents in the future state; the console says when a line is a data check rather than a
 * live agent run.
 */
export type Overview = {
  generated: string;
  catalog: string;
  journals: { count: number; lines: number; outside_lineage: number };
  taxonomy: { fim_lines: number; fim_lines_in_use: number; rules: number };
  gates: { passed: number; total: number };
};
export type CloseRun = { period: string; entities: number; post: number; status: string };

/** Source systems by what they do: vendor names stay off client screens. */
const SOURCE_NAMES: [RegExp, string][] = [
  [/temenos|core bank/i, "Core banking"],
  [/tsys|card/i, "Cards"],
  [/murex|markets|treasury/i, "Markets & treasury"],
  [/p2p|procure|payable/i, "Procure to pay"],
  [/period-end|close/i, "Period-end close"],
  [/adjust/i, "Manual adjustments"],
];
export function sourceLabel(src: string): string {
  return SOURCE_NAMES.find(([re]) => re.test(src))?.[1] ?? "Other source";
}

export type StageId = "src" | "land" | "fsdf" | "hub" | "gl" | "mis";
export interface Stage {
  id: StageId;
  title: string;
  verb: string;
  steps: string[];
  agent: string;
  layer: string;
  process: string;
  delivery: string;
}

/** The FIM pipeline, left to right, as the reference architecture draws it. */
export const STAGES: Stage[] = [
  { id: "src", title: "Source systems", verb: "Enter data", steps: [], agent: "Ingestion", layer: "Source", process: "Record to report (APQC 9.3)", delivery: "Sourced: transaction entry" },
  { id: "land", title: "Common data landing", verb: "Stage data", steps: ["Ingest", "Data staging", "Data cleansing", "Control totals", "Staging quality", "Load monitor"], agent: "Cleansing", layer: "Bronze", process: "Record to report (APQC 9.3)", delivery: "Shared service: automated cleansing" },
  { id: "fsdf", title: "Data foundation (FSDF)", verb: "Organize data on Databricks", steps: ["Data enrichment", "Data mapping", "Data quality", "Transformation", "Conformed dimensions", "Catalog lineage"], agent: "Enrichment", layer: "Silver", process: "Record to report (APQC 9.3)", delivery: "Shared service: data management" },
  { id: "hub", title: "Accounting hub", verb: "Translate data", steps: ["CoA mapping", "Accounting rules engine", "Event-based entries", "Validations", "Sub-ledger (thick CoA)", "Instrument adjustments"], agent: "Rules", layer: "Thick sub-ledger", process: "Record to report (APQC 9.3)", delivery: "Shared service: rules engine" },
  { id: "gl", title: "General ledger", verb: "Report data", steps: ["IFRS primary ledger", "US GAAP difference ledger", "Allocations & IC", "Close & consolidation", "Manual journals", "Top-side adjustments"], agent: "Reconcile", layer: "Thin GL", process: "Consolidation (APQC 9.10)", delivery: "Retained: sign-off and top-sides" },
  { id: "mis", title: "MIS & reporting", verb: "Analyze data", steps: ["Management reporting", "Statutory & regulatory", "Segment profitability", "Risk & treasury", "Variance pack", "Board deck"], agent: "Consolidation", layer: "Gold", process: "FP&A (APQC 9.1)", delivery: "Retained: commentary and board" },
];

/** What the snapshot says about each stage: one line per stage, all counted from the flows and the overview. */
export function stageFacts(flows: Flow[], o: Overview | null): Record<StageId, string> {
  const n = (f: (x: Flow) => string) => new Set(flows.map(f)).size;
  const sources = n((f) => sourceLabel(f.src));
  return {
    src: `${sources} source systems · ${n((f) => f.arc)} event types`,
    land: o ? `${o.journals.count.toLocaleString("en-US")} journals landed` : "journals landed",
    fsdf: `${n((f) => f.product)} products · ${n((f) => f.domain)} lineage domains`,
    hub: o ? `${o.taxonomy.rules} posting rules · ${n((f) => f.fpr)} in use` : `${n((f) => f.fpr)} posting rules in use`,
    gl: o ? `${n((f) => f.account)} accounts · ${o.gates.passed}/${o.gates.total} gates pass` : `${n((f) => f.account)} accounts`,
    mis: `${n((f) => f.fs_line)} statement lines · ${n((f) => f.segment)} segments`,
  };
}

/** Journal lines by source system, largest first, under generic names. */
export function sourceMix(flows: Flow[]): { name: string; lines: number }[] {
  const m = new Map<string, number>();
  for (const f of flows) m.set(sourceLabel(f.src), (m.get(sourceLabel(f.src)) ?? 0) + f.journals);
  return [...m.entries()].map(([name, lines]) => ({ name, lines })).sort((a, b) => b.lines - a.lines);
}

/** The console's lines: data checks from the snapshot, newest period last. */
export function telemetry(flows: Flow[], o: Overview | null, runs: CloseRun[]): { who: string; text: string; warn?: boolean }[] {
  const out: { who: string; text: string; warn?: boolean }[] = [];
  const mix = sourceMix(flows);
  if (mix.length) out.push({ who: "Ingestion", text: `${mix.length} source systems feed ${mix.reduce((t, s) => t + s.lines, 0).toLocaleString("en-US")} journal lines; largest ${mix[0].name}` });
  if (o) out.push({ who: "Rules", text: `${o.taxonomy.rules} accounting rules map ${o.journals.count.toLocaleString("en-US")} journals to ${o.taxonomy.fim_lines_in_use} of ${o.taxonomy.fim_lines} FIM lines` });
  if (o) out.push({ who: "Reconcile", text: `control gates ${o.gates.passed}/${o.gates.total} ${o.gates.passed === o.gates.total ? "PASS" : "with failures"}` , warn: o.gates.passed !== o.gates.total });
  const [prev, last] = runs.slice(-2);
  if (prev && last) {
    const move = last.post - prev.post;
    out.push({ who: "Consolidation", text: `${last.period} vs ${prev.period}: consolidated total ${move >= 0 ? "+" : "−"}${(Math.abs(move) / 1e6).toFixed(1)}M across ${last.entities} entities (${last.status.toLowerCase()})` });
  }
  if (o && o.journals.outside_lineage) out.push({ who: "Reconcile", text: `${o.journals.outside_lineage} journal${o.journals.outside_lineage === 1 ? "" : "s"} outside lineage: needs an owner before sign-off`, warn: true });
  return out;
}

/** Stage colours from the VOLT Agent Stage palette. */
export const STAGE_COLOR: Record<StageId, string> = { src: "#38bdf8", land: "#2dd4bf", fsdf: "#a78bfa", hub: "#f5c542", gl: "#fb923c", mis: "#4ade80" };
const VERIFIER = "#7c90e8";
const HUMAN = "#94a3b8";
const TAX_COLORS = ["#f5c542", "#fb923c", "#4ade80", "#38bdf8", "#2dd4bf", "#a78bfa", "#7c90e8"];
const AGENT_STAGE: Record<string, StageId> = { Ingestion: "src", Cleansing: "land", Enrichment: "fsdf", Rules: "hub", Reconcile: "gl", Consolidation: "mis" };
/** Who each data check is handed to: the next role in the flow, or the human who owns the decision. */
const HANDOFF: Record<string, string> = { Ingestion: "Cleansing agent", Rules: "Reconcile agent", Reconcile: "Controller", Consolidation: "Finance HQ" };
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;

export const ICON: Record<StageId, ReactElement> = {
  src: <><ellipse cx="0" cy="-4" rx="6" ry="2.4" /><path d="M-6,-4 v8 a6,2.4 0 0 0 12,0 v-8" /></>,
  land: <path d="M-6,-5 h12 l-4.5,5 v5 l-3,-1.5 v-3.5z" />,
  fsdf: <><path d="M0,-6 l7,3.5 -7,3.5 -7,-3.5z" /><path d="M-7,1 l7,3.5 7,-3.5" /></>,
  hub: <><circle r="2.5" /><path d="M0,-6.5 v2.5 M0,6.5 v-2.5 M-6.5,0 h2.5 M6.5,0 h-2.5 M-4.6,-4.6 l1.8,1.8 M4.6,4.6 l-1.8,-1.8 M-4.6,4.6 l1.8,-1.8 M4.6,-4.6 l-1.8,1.8" /></>,
  gl: <path d="M0,-4 C-2,-5.5 -5,-5.5 -7,-4.5 v9 C-5,3.5 -2,3.5 0,5 C2,3.5 5,3.5 7,4.5 v-9 C5,-5.5 2,-5.5 0,-4 v9" />,
  mis: <path d="M-6,6 h12 M-4,6 v-5 M0,6 v-10 M4,6 v-7" />,
};

/** An edge with a travelling dot, coloured by the stage it leaves. */
function Edge({ d, c, live, dur = "2.4s" }: { d: string; c: string; live?: boolean; dur?: string }) {
  return (
    <g style={cvar(c)}>
      <path className={`wb-edge${live ? " live" : ""}`} d={d} />
      <circle className="wb-pin" r="2.4"><animateMotion dur={dur} repeatCount="indefinite" path={d} /></circle>
    </g>
  );
}

/**
 * The use case's agentic flow in VOLT Agent Stage style: coloured ring agents with icons, curved animated hand-offs,
 * a Think halo on the agent being inspected, a verifier arc, and the balances and top-side loops.
 */
function AgentFlow({ sources, pick, picked }: { sources: { name: string; lines: number }[]; pick: (s: StageId) => void; picked: StageId }) {
  const cols: [string, number][] = [["SOURCE", 30], ["LAND", 190], ["ORGANIZE", 370], ["TRANSLATE", 560], ["POST", 750], ["REPORT", 940]];
  const ring: Record<Exclude<StageId, "src">, number> = { land: 190, fsdf: 370, hub: 560, gl: 750, mis: 940 };
  const Y = 100;
  const R = 17;
  const shown = sources.slice(0, 5);
  const sy = (i: number) => 30 + i * 34;
  const hops: [Exclude<StageId, "src">, Exclude<StageId, "src">, string][] = [["land", "fsdf", "Clean & stage"], ["fsdf", "hub", "Conform & enrich"], ["hub", "gl", "Post to ledgers"], ["gl", "mis", "Report"]];
  return (
    <svg className="wb-flow" viewBox="0 0 1040 205" role="img" aria-label="Agentic flow for the use case">
      {cols.map(([t, x]) => <text key={t} className="wb-col" x={x} y="10" textAnchor={x === 30 ? "start" : "middle"}>{t}</text>)}
      {shown.map((_, i) => <Edge key={i} c={STAGE_COLOR.src} d={`M${44},${sy(i)} C110,${sy(i)} 120,${Y} ${ring.land - R - 2},${Y}`} dur={`${2 + i * 0.3}s`} />)}
      {hops.map(([a, b, l]) => (
        <g key={a}>
          <Edge c={STAGE_COLOR[a]} live={picked === a || picked === b} d={`M${ring[a] + R + 2},${Y} C${ring[a] + 60},${Y - 14} ${ring[b] - 60},${Y - 14} ${ring[b] - R - 2},${Y}`} />
          <text className="wb-elabel" x={(ring[a] + ring[b]) / 2} y={Y - 14} textAnchor="middle">{l}</text>
        </g>
      ))}
      <g style={cvar(VERIFIER)}>
        <path className="wb-edge" strokeDasharray="4 4" d={`M${ring.fsdf},${Y - R - 22} C${ring.fsdf + 60},22 ${ring.gl - 60},22 ${ring.gl},${Y - R - 22}`} />
        <text className="wb-elabel" x={(ring.fsdf + ring.gl) / 2} y="32" textAnchor="middle" fill={VERIFIER}>Reconcile source with GL · Verifier</text>
      </g>
      <Edge c={STAGE_COLOR.hub} d={`M${ring.hub - 8},${Y + R + 20} C${ring.hub - 60},${Y + 52} ${ring.fsdf + 60},${Y + 52} ${ring.fsdf + 8},${Y + R + 20}`} dur="3s" />
      <text className="wb-elabel" x={(ring.fsdf + ring.hub) / 2} y={Y + 56} textAnchor="middle">Balances &amp; adj. → FSDF</text>
      <Edge c={STAGE_COLOR.gl} d={`M${ring.gl},${Y + R + 20} C${ring.gl - 30},${Y + 92} ${ring.hub + 30},${Y + 92} ${ring.hub + 8},${Y + R + 20}`} dur="3.4s" />
      <text className="wb-elabel" x={(ring.hub + ring.gl) / 2} y={Y + 92} textAnchor="middle">Top-side adjustments</text>
      <g className={`wb-agent${picked === "src" ? " on" : ""}`} style={cvar(STAGE_COLOR.src)} onClick={() => pick("src")} role="button" aria-label="Inspect Source systems">
        {shown.map((s, i) => (
          <g key={s.name} transform={`translate(${36},${sy(i)})`}>
            <circle className="wb-ring" r="7" />
            <text className="wb-src" x="12" y="-9">{s.name}</text>
          </g>
        ))}
        <text className="wb-role" x="30" y={sy(shown.length - 1) + 22}>Ingestion agent</text>
      </g>
      {(Object.keys(ring) as Exclude<StageId, "src">[]).map((id) => {
        const st = STAGES.find((s) => s.id === id)!;
        const on = picked === id;
        return (
          <g key={id} className={`wb-agent${on ? " on" : ""}`} style={cvar(STAGE_COLOR[id])} transform={`translate(${ring[id]},${Y})`} onClick={() => pick(id)} role="button" aria-label={`Inspect ${st.title}`} aria-pressed={on}>
            <circle className="wb-halo" r={R + 4} />
            <circle className="wb-think" r={R + 9} />
            <text className="wb-think-l" y={-R - 12} textAnchor="middle">Think…</text>
            <circle className="wb-ring" r={R} />
            <g className="wb-ico">{ICON[id]}</g>
            <text className="wb-name" y={R + 11} textAnchor="middle">{st.title}</text>
            <text className="wb-role" y={R + 20} textAnchor="middle">{st.agent} agent</text>
          </g>
        );
      })}
    </svg>
  );
}

export function WorkbenchView({ flows, overview, runs }: { flows: Flow[]; overview: Overview | null; runs: CloseRun[] }) {
  const [picked, setPicked] = useState<StageId>("hub");
  const facts = useMemo(() => stageFacts(flows, overview), [flows, overview]);
  const sources = useMemo(() => sourceMix(flows), [flows]);
  const log = useMemo(() => telemetry(flows, overview, runs), [flows, overview, runs]);
  const stage = STAGES.find((s) => s.id === picked)!;
  const srcSteps = sources.map((s) => s.name);
  const when = overview?.generated ?? "";
  return (
    <div className="wb">
      <section className="wb-sec" aria-label="Stages">
        <h2>Stages</h2>
        <div className="wb-chev">
          {STAGES.map((s) => (
            <div key={s.id} className={`wb-cv${picked === s.id ? " on" : ""}`} style={cvar(STAGE_COLOR[s.id])}>
              <button className="wb-cvh" onClick={() => setPicked(s.id)} aria-pressed={picked === s.id}>
                <i aria-hidden="true" />
                <b>{s.title}<span>({s.verb})</span></b>
              </button>
              <div className={`wb-cvb ${s.id}`}>
                {(s.id === "src" ? srcSteps : s.steps).map((x) => (
                  <div key={x} className={`wb-x${s.id === "hub" && x === "Accounting rules engine" ? " hi" : ""}`}>{x}</div>
                ))}
                <div className="wb-ft">{facts[s.id]}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="wb-sec" aria-label="Process taxonomy and sourced vs retained split">
        <h2>Process taxonomy &amp; sourced vs retained delivery split</h2>
        <div className="wb-lbl">[Shared services · insourced / outsourced (offshore / CoE)] <span>◆ agent candidate</span></div>
        <div className="wb-tax">
          {FINANCE_TAXONOMY.map((a, i) => (
            <div key={a.id} className="wb-tx" style={cvar(TAX_COLORS[i % TAX_COLORS.length])}>
              <b>{a.short} · {a.apqc.map((p) => p.id).join("/")}</b>
              {a.sourced.slice(0, 4).map((x) => <div key={x}>{agentCandidate(x) ? <span className="ag">◆</span> : "•"} {x}</div>)}
            </div>
          ))}
        </div>
        <div className="wb-ret">
          {FINANCE_TAXONOMY.map((a) => <div key={a.id} className="wb-rt">• {a.retained[0]}</div>)}
        </div>
        <div className="wb-lbl am">[Retained functions · onshore / strategic / governance]</div>
      </section>

      <div className="wb-row">
        <section className="wb-sec wb-flowbox" aria-label="Agentic flow">
          <h2>Use-case example &amp; agentic interactive flow</h2>
          <AgentFlow sources={sources} pick={setPicked} picked={picked} />
          <div className="wb-humans">
            <span className="wb-lbl hum">Human checkpoints</span>
            {["LOB finance answers agent questions", "Finance HQ reviews drafted commentary", "Controller approves adjustments by risk", "CFO reviews the deck and signs off"].map((h) => <span key={h} className="wb-hum" style={cvar(HUMAN)}>◉ {h}</span>)}
          </div>
        </section>
        <aside className="wb-sec wb-insp" aria-label="Node inspector" style={cvar(STAGE_COLOR[stage.id])}>
          <h2>Node inspector</h2>
          <div className="wb-insp-t">{stage.title}</div>
          <div>Layer: <b>{stage.layer}</b></div>
          <div>Process: <b>{stage.process}</b></div>
          <div>Delivery: <b>{stage.delivery}</b></div>
          <div>Agent role: <b style={{ color: STAGE_COLOR[stage.id] }}>{stage.agent} agent</b></div>
          <div>Data: <b>{facts[stage.id]}</b></div>
          {stage.id === "src" && (
            <ul className="wb-mix">
              {sources.map((s) => <li key={s.name}><span>{s.name}</span><b>{s.lines.toLocaleString("en-US")}</b></li>)}
            </ul>
          )}
          <pre>{JSON.stringify({ stage: stage.id, layer: stage.layer, snapshot: when, gates: overview ? `${overview.gates.passed}/${overview.gates.total}` : "n/a" }, null, 1)}</pre>
        </aside>
      </div>

      <section className="wb-sec wb-tel" aria-label="Telemetry console">
        <h2>Live agent telemetry console <span>data checks from the Databricks snapshot{when ? ` · ${when}` : ""}</span></h2>
        <div className="wb-log" role="log">
          {log.map((l, i) => (
            <span key={i} className="wb-pill" style={cvar(STAGE_COLOR[AGENT_STAGE[l.who] ?? "hub"])}>
              <b className="who">{l.who} agent</b> → <b>{HANDOFF[l.who] ?? "Verifier"}</b>: <span className={l.warn ? "warn" : ""}>{l.text}</span>
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}

export function FimWorkbench() {
  const [flows, setFlows] = useState<Flow[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [runs, setRuns] = useState<CloseRun[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    getJSON<{ flows: Flow[] }>("/api/finance/lineage?limit=1000").then((l) => setFlows(l.flows), (e) => setError(errText(e)));
    getJSON<Overview>("/api/finance/overview").then(setOverview, () => undefined);
    getJSON<{ runs: CloseRun[] }>("/api/finance/close").then((c) => setRuns(c.runs), () => undefined);
  }, []);
  if (error) return <div className="wb-err">The finance model could not be read from Databricks: {error}</div>;
  return <WorkbenchView flows={flows} overview={overview} runs={runs} />;
}
