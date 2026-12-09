import { useEffect, useState } from "react";
import { getJSON } from "../api";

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
    out.push({ id: "flux", title: `Explain the ${last.period} movement`, why: `consolidated total moved ${money(last.move)} against ${f.length > 1 ? f[f.length - 2].period : "the prior period"}`, prompt: `Explain the period-over-period movement in the consolidated total for ${last.period} (${money(last.move)}) from registry_close.fact_consolidation_run and the journals behind it. Variance is against the prior period: there is no forecast table.` });
  }
  return out;
}

export const money = (v: number) => {
  const a = Math.abs(v);
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(0)}k` : a.toFixed(0);
  return `${v < 0 ? "-" : ""}${s}`;
};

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
  const W = 1000, Y = 40, R = 12;
  const x = (i: number) => 40 + (i * (W - 80)) / (ROSTER.length - 1);
  return (
    <svg className="wb-flow orb-roster" viewBox={`0 0 ${W} 86`} role="img" aria-label="Agent team: you brief the lead agent, specialists read Databricks, the verifier checks, a person approves">
      {ROSTER.slice(1).map((r, k) => {
        const a = x(k) + R, b = x(k + 1) - R, m = (a + b) / 2;
        return (
          <g key={r.id} style={cvar(r.c)}>
            <path className={`wb-edge${r.id === "spec" ? " live" : ""}`} d={`M${a},${Y} C${m},${Y - 22} ${m},${Y - 22} ${b},${Y}`} />
            <circle className="wb-pin" cx={b} cy={Y} r={2} />
            <text className="wb-elabel" x={m} y={Y - 19} textAnchor="middle">{r.edge}</text>
          </g>
        );
      })}
      {ROSTER.map((r, i) => (
        <g key={r.id} className={`wb-agent${r.id === active ? " on" : ""}`} style={cvar(r.c)}>
          <circle className="wb-halo" cx={x(i)} cy={Y} r={R} />
          <circle className="wb-think" cx={x(i)} cy={Y} r={R + 6} />
          <circle className="wb-ring" cx={x(i)} cy={Y} r={R} />
          <circle cx={x(i)} cy={Y} r={3} fill={r.c} />
          <text className="wb-name" x={x(i)} y={Y + R + 13} textAnchor="middle">{r.name}</text>
          <text className="wb-role" x={x(i)} y={Y + R + 22} textAnchor="middle">{r.role}</text>
        </g>
      ))}
    </svg>
  );
}

export function OrchestrationBriefView({ overview, runs, onAsk }: { overview: Overview; runs: CloseRun[]; onAsk: (prompt: string) => void }) {
  const cards = flux(runs);
  const list = asks(overview, runs);
  const openTasks = overview.close.tasks.reduce((n, t) => n + t.tasks - t.complete, 0);
  const kpis: [string, string, string][] = [
    [`${overview.gates.passed}/${overview.gates.total}`, "control gates pass", "#4ade80"],
    [overview.journals.count.toLocaleString(), "journals in Databricks", "#2dd4bf"],
    [String(overview.journals.outside_lineage), "outside lineage", "#fb923c"],
    [String(openTasks), "close tasks open", "#f5c542"],
    [String(list.length), "agent asks raised", "#38bdf8"],
  ];
  return (
    <section className="orb wb" aria-label="What the agents see in Databricks">
      <div className="orb-kpis">
        {kpis.map(([v, l, c]) => <span key={l} style={cvar(c)}><b>{v}</b>{l}</span>)}
      </div>
      <div className="orb-row">
        <div className="wb-sec orb-col">
          <h2>Agent team & hand-offs <span>who does what on a run</span></h2>
          <AgentRoster />
          <h2>Period flux <span>consolidated total, vs prior period</span></h2>
          <div className="orb-flux">
            {cards.map((c, i) => (
              <div key={c.period} className="orb-card" style={cvar(["#38bdf8", "#a78bfa", "#4ade80", "#f5c542"][i % 4])}>
                <span className="muted">{c.period} · {c.entities} entities</span>
                <b>{money(c.post)}</b>
                <span className={c.move === null ? "muted" : c.move >= 0 ? "up" : "down"}>
                  {c.move === null ? "no prior period" : `${c.move >= 0 ? "▲" : "▼"} ${money(c.move)}${c.pct !== null ? ` (${c.pct.toFixed(0)}%)` : ""}`}
                </span>
                <span className="muted">elim {money(c.elim)} · CTA {money(c.cta)}</span>
              </div>
            ))}
          </div>
          <span className="muted orb-note">No plan or forecast table in Databricks yet, so variance is against the prior period.</span>
        </div>
        <div className="wb-sec wb-tel orb-col">
          <h2>Live agent telemetry <span>click a line to brief the agents</span></h2>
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
  useEffect(() => {
    getJSON<Overview>("/api/finance/overview").then(setOverview, () => undefined);
    getJSON<{ runs: CloseRun[] }>("/api/finance/close").then((c) => setRuns(c.runs ?? []), () => undefined);
  }, []);
  if (!overview) return null;
  return <OrchestrationBriefView overview={overview} runs={runs} onAsk={onAsk} />;
}
