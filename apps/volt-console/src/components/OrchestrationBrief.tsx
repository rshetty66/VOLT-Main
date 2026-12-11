import { useEffect, useState } from "react";
import { getJSON } from "../api";
import { friendlyError, type FriendlyError } from "../netGuard";
import { ErrorState, Skeleton } from "./PageState";

/**
 * Orchestration pillar: what the agents should look at, read from Databricks before anyone types.
 *
 *   flux cards   period-over-period movement of the consolidated total (registry_close.fact_consolidation_run)
 *   gates        the automated control gates in force (ops_*_gate_results), failures first
 *   agent asks   findings the data itself raises; each one fills the composer with a request for the agents
 *
 * Variance is against the prior period only: there is no plan or forecast table in Databricks yet, and the card
 * says so rather than inventing a budget.
 */
export type CloseRun = { period: string; entities: number; pre: number; elim: number; post: number; cta: number; status: string };
type Gate = { gate: string; status: string; detail: string };
export type Overview = {
  generated: string;
  source?: string;
  journals: { count: number; outside_lineage: number };
  gates: { passed: number; total: number; failures: Gate[] };
  exceptions: { arc: string; type: string; journals: number; reason: string }[];
  close: { latest: { period: string } | null; tasks: { stage: string; tasks: number; complete: number }[] };
};
export type Ask = { id: string; title: string; why: string; prompt: string };

/** Each period against the one before it. The first period has no prior, so it carries no movement. */
export function flux(runs: CloseRun[]): (CloseRun & { move: number | null; pct: number | null })[] {
  return runs.map((r, i) => {
    const prior = i > 0 ? runs[i - 1] : null;
    const move = prior ? r.post - prior.post : null;
    const pct = prior && prior.post !== 0 ? (100 * (r.post - prior.post)) / Math.abs(prior.post) : null;
    return { ...r, move, pct };
  });
}

/** What the data raises, in the order a controller would want it. Nothing is asked that the data does not show. */
export function asks(o: Overview, runs: CloseRun[]): Ask[] {
  const out: Ask[] = [];
  for (const g of o.gates.failures) {
    out.push({ id: `gate:${g.gate}`, title: `Gate failing: ${g.gate}`, why: g.detail, prompt: `The control gate "${g.gate}" is failing (${g.detail}). Find the offending rows in Databricks, explain the cause and propose the fix.` });
  }
  if (o.journals.outside_lineage > 0) {
    const n = o.journals.outside_lineage;
    out.push({ id: "lineage", title: `${n} journal${n === 1 ? "" : "s"} outside lineage`, why: `of ${o.journals.count.toLocaleString()} journals`, prompt: `${n} journal${n === 1 ? " is" : "s are"} outside the FIM lineage in Databricks. Find ${n === 1 ? "it" : "them"}, trace source, event and posting rule, and say whether a rule is missing.` });
  }
  const open = o.close.tasks.filter((t) => t.complete < t.tasks);
  if (open.length) {
    const left = open.reduce((s, t) => s + t.tasks - t.complete, 0);
    out.push({ id: "close", title: `${left} close task${left === 1 ? "" : "s"} open at ${open.map((t) => t.stage).join(", ")}`, why: o.close.latest ? `period ${o.close.latest.period}` : "latest period", prompt: `The close for ${o.close.latest?.period ?? "the latest period"} has ${left} open task${left === 1 ? "" : "s"} at ${open.map((t) => t.stage).join(", ")}. Read registry_close.fact_close_task, say what blocks sign-off and draft the controller's checklist.` });
  }
  const f = flux(runs).filter((r) => r.move !== null);
  const last = f[f.length - 1];
  if (last && last.move !== null) {
    out.push({ id: "flux", title: `Explain the ${last.period} movement`, why: `consolidated total moved ${cad(last.move)} against ${f.length > 1 ? f[f.length - 2].period : "the prior period"}`, prompt: `Explain the period-over-period movement in the consolidated total for ${last.period} (${money(last.move)}) from registry_close.fact_consolidation_run and the journals behind it. Variance is against the prior period: there is no forecast table.` });
  }
  return out;
}

export const money = (v: number) => {
  const a = Math.abs(v);
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(0)}k` : a.toFixed(0);
  return `${v < 0 ? "-" : ""}${s}`;
};

/** A consolidated figure in the group reporting currency, with the unit: "CA$8.8M", "-CA$10.0M". */
export const cad = (v: number) => `${v < 0 ? "-" : ""}CA$${money(Math.abs(v))}`;

/** The telemetry headline: how many asks the close data raised, and the first two by name. */
export function telemetryHeadline(list: Ask[]): string {
  if (!list.length) return "Agents raised nothing from the close data: every gate passes and nothing is open.";
  const named = list.slice(0, 2).map((a) => a.title.charAt(0).toLowerCase() + a.title.slice(1)).join(" and ");
  return `Agents raised ${list.length} ask${list.length === 1 ? "" : "s"} from the close data, starting with ${named}.`;
}

/** Who raises each ask and who it goes to, in the telemetry pill (generic agent names). */
export const ASK_ROUTE: Record<string, { who: string; to: string; c: string }> = {
  gate: { who: "Verifier agent", to: "Controller", c: "#7c90e8" },
  lineage: { who: "Reconcile agent", to: "Controller", c: "#fb923c" },
  close: { who: "Close agent", to: "Controller", c: "#f5c542" },
  flux: { who: "Variance agent", to: "Finance HQ", c: "#4ade80" },
};
const routeOf = (id: string) => ASK_ROUTE[id.split(":")[0]] ?? ASK_ROUTE.flux;
const cvar = (c: string) => ({ ["--c" as string]: c });

/** The agent team as it runs: you brief Rudra, Rudra plans and hands to specialists, the verifier checks, a person approves. */
const ROSTER = [
  { id: "you", name: "You", role: "consultant", c: "#94a3b8", edge: "" },
  { id: "lead", name: "Rudra", role: "lead agent", c: "#f5c542", edge: "brief" },
  { id: "spec", name: "Specialists", role: "close · variance · reconcile", c: "#38bdf8", edge: "plan & hand off" },
  { id: "data", name: "Databricks", role: "SQL warehouse", c: "#2dd4bf", edge: "read data" },
  { id: "ver", name: "Verifier", role: "checks evidence", c: "#7c90e8", edge: "evidence" },
  { id: "hum", name: "Controller", role: "approves by risk", c: "#fb923c", edge: "approve" },
  { id: "out", name: "Output", role: "deck · workbook", c: "#4ade80", edge: "publish" },
];

export function AgentRoster({ active = "lead" }: { active?: string }) {
  // Board-ready spec: about twice the old size (bigger nodes and type, drawn across the full page width).
  const W = 1000, Y = 42, R = 15;
  const x = (i: number) => 40 + (i * (W - 80)) / (ROSTER.length - 1);
  return (
    <svg className="wb-flow orb-roster" viewBox={`0 0 ${W} 92`} role="img" aria-label="Agent team: you brief the lead agent, specialists read Databricks, the verifier checks, a person approves">
      {ROSTER.slice(1).map((r, k) => {
        const a = x(k) + R, b = x(k + 1) - R, m = (a + b) / 2;
        return (
          <g key={r.id} style={cvar(r.c)}>
            <path className={`wb-edge${r.id === "spec" ? " live" : ""}`} d={`M${a},${Y} C${m},${Y - 26} ${m},${Y - 26} ${b},${Y}`} />
            <circle className="wb-pin" cx={b} cy={Y} r={2} />
            <text className="wb-elabel" x={m} y={Y - 24} textAnchor="middle">{r.edge}</text>
          </g>
        );
      })}
      {ROSTER.map((r, i) => (
        <g key={r.id} className={`wb-agent${r.id === active ? " on" : ""}`} style={cvar(r.c)}>
          <circle className="wb-halo" cx={x(i)} cy={Y} r={R} />
          <circle className="wb-think" cx={x(i)} cy={Y} r={R + 6} />
          <circle className="wb-ring" cx={x(i)} cy={Y} r={R} />
          <circle cx={x(i)} cy={Y} r={3} fill={r.c} />
          <text className="wb-name" x={x(i)} y={Y + R + 15} textAnchor="middle">{r.name}</text>
          <text className="wb-role" x={x(i)} y={Y + R + 27} textAnchor="middle">{r.role}</text>
        </g>
      ))}
    </svg>
  );
}

export function OrchestrationBriefView({ overview, runs, onAsk }: { overview: Overview; runs: CloseRun[]; onAsk: (prompt: string) => void }) {
  const cards = flux(runs);
  const list = asks(overview, runs);
  const openTasks = overview.close.tasks.reduce((n, t) => n + t.tasks - t.complete, 0);
  const gatesFail = overview.gates.total - overview.gates.passed;
  const kpis: [string, string, string][] = [
    ["Control gates pass", `${overview.gates.passed} of ${overview.gates.total}`, gatesFail ? `${gatesFail} failing: see the asks` : "No gate is failing"],
    ["Journals in Databricks", overview.journals.count.toLocaleString("en-US"), `${overview.journals.outside_lineage} outside lineage`],
    ["Outside lineage", String(overview.journals.outside_lineage), overview.journals.outside_lineage ? "Journals with no posting rule" : "Every journal is traced"],
    ["Close tasks open", String(openTasks), openTasks ? "Sign-off waits on these" : "Ready for sign-off"],
    ["Agent asks raised", String(list.length), list.length ? "Select one to brief the agents" : "Nothing to brief"],
  ];
  return (
    <section className="orb wb bd" aria-label="What the agents see in Databricks">
      <header className="bd-head">
        <p className="bd-eyebrow">Banking · Close · agent telemetry · {overview.close.latest ? `period ${overview.close.latest.period}` : "latest period"}</p>
        <h1 className="bd-headline">{telemetryHeadline(list)}</h1>
      </header>
      <section className="bd-kpis orb-kpi5" aria-label="Key figures">
        {kpis.map(([l, v, so]) => <div key={l} className="bd-kpi"><small>{l}</small><b className="bd-num">{v}</b><p>{so}</p></div>)}
      </section>
      <div className="wb-sec">
        <h2>Agent team & hand-offs <span>who does what on a run</span></h2>
        <AgentRoster />
      </div>
      <div className="orb-row">
        <div className="wb-sec orb-col">
          <h2>Period flux <span>consolidated total after eliminations, CA$, each period against the one before</span></h2>
          <div className="orb-flux">
            {cards.map((c, i) => (
              <div key={c.period} className="orb-card" style={cvar(["#38bdf8", "#a78bfa", "#4ade80", "#f5c542"][i % 4])}>
                <span className="muted">Period {c.period} · {c.entities} entities</span>
                <b>{cad(c.post)}</b>
                <span className={c.move === null ? "muted" : c.move >= 0 ? "up" : "down"}>
                  {c.move === null ? "First period: no prior to compare" : `${c.move >= 0 ? "▲ up" : "▼ down"} ${cad(Math.abs(c.move))}${c.pct !== null ? ` (${c.pct.toFixed(0)}%)` : ""} vs ${cards[i - 1]?.period}`}
                </span>
                <span className="muted">Eliminations {cad(c.elim)} · translation reserve (CTA) {cad(c.cta)}</span>
              </div>
            ))}
          </div>
          <span className="muted orb-note">No plan or forecast table in Databricks yet, so variance is against the prior period.</span>
        </div>
        <div className="wb-sec wb-tel orb-col">
          <h2>Live agent telemetry <span>select a line to brief the agents</span></h2>
          {list.length === 0 && <span className="muted">Nothing the data raises right now.</span>}
          {list.map((a) => {
            const r = routeOf(a.id);
            return (
              <button key={a.id} className="wb-pill orb-ask" style={cvar(r.c)} onClick={() => onAsk(a.prompt)} title="Put this request in the composer">
                <b className="who">{r.who}</b> → <b>{r.to}</b>: <span className="warn">{a.title}</span> <span className="muted">({a.why})</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function OrchestrationBrief({ onAsk }: { onAsk: (prompt: string) => void }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [runs, setRuns] = useState<CloseRun[]>([]);
  const [failed, setFailed] = useState<FriendlyError | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    setFailed(null);
    getJSON<Overview>("/api/finance/overview").then(setOverview, (e) => setFailed(friendlyError(e, "Sign in to see the agent telemetry.")));
    getJSON<{ runs: CloseRun[] }>("/api/finance/close").then((c) => setRuns(c.runs ?? []), () => undefined);
  }, [n]);
  if (failed) return <ErrorState error={failed} onRetry={() => setN(n + 1)} />;
  if (!overview) return <Skeleton blocks={[5, 1, 2]} label="Reading the close data from Databricks" />;
  return <OrchestrationBriefView overview={overview} runs={runs} onAsk={onAsk} />;
}
