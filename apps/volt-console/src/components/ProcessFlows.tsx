import { useEffect, useMemo, useState } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import { AGENTIC_LANE, type ProcessFlow, type ProcessStage, type ProcessTask } from "../../shared/processFlow";

/** Lanes for one state: the owner roles in the current state; in the future state the Agentic AI lane comes first. */
export function lanesOf(tasks: ProcessTask[], future: boolean): string[] {
  const lanes = [...new Set(tasks.map((t) => (future ? t.futureLane : t.owner)))];
  return future ? lanes.sort((a, b) => (a === AGENTIC_LANE ? -1 : b === AGENTIC_LANE ? 1 : 0)) : lanes;
}

/** Cumulative completion at a banking day, from the Databricks forecast curve, or null when there is none. */
export function completionAt(flow: Pick<ProcessFlow, "forecast">, bd: number): { complete: number; total: number } | null {
  const row = [...flow.forecast].filter((f) => f.bd <= bd).pop();
  return row ? { complete: row.complete, total: row.total } : null;
}

export function ProcessFlowView({ flow, initialFuture = false }: { flow: ProcessFlow; initialFuture?: boolean }) {
  const [future, setFuture] = useState(initialFuture);
  const [cursor, setCursor] = useState<number | null>(null);
  const [open, setOpen] = useState<ProcessTask | null>(null);
  const lanes = useMemo(() => lanesOf(flow.tasks, future), [flow.tasks, future]);
  const lastBd = flow.forecast.length ? Math.max(...flow.forecast.map((f) => f.bd)) : 7;

  useEffect(() => {
    if (cursor === null) return;
    if (cursor >= lastBd) {
      const t = setTimeout(() => setCursor(null), 1500);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setCursor(cursor + 1), 700);
    return () => clearTimeout(t);
  }, [cursor, lastBd]);

  const complete = flow.stages.reduce((s, x) => s + x.complete, 0);
  const total = flow.stages.reduce((s, x) => s + x.tasks, 0);
  const agentic = flow.tasks.filter((t) => t.agentic).length;
  const done = flow.forecast.find((f) => f.total > 0 && f.complete === f.total);
  const at = cursor === null ? null : completionAt(flow, cursor);

  const pct = (n: number, d: number) => Math.round((100 * n) / Math.max(1, d));
  return (
    <div className="pf wb">
      <header className="pf-head">
        <div>
          <span className="wb-lbl">Record to report close · {future ? "future state" : "current state"}</span>
          <h1 className="pf-title">{future ? `${agentic} of ${flow.tasks.length} close tasks move to agents; people keep judgement and sign-off` : `${complete} of ${total} close tasks complete across ${flow.stages.length} banking days`}</h1>
          <span className="pf-src" title={flow.sources.join(" · ")}>Data: {dataLabel(flow)}</span>
        </div>
        <div className="pf-tools">
          <div className="pf-toggle" role="group" aria-label="State">
            <button className={!future ? "on" : ""} aria-pressed={!future} onClick={() => setFuture(false)}>Current state</button>
            <button className={future ? "on" : ""} aria-pressed={future} onClick={() => setFuture(true)} disabled={!flow.tasks.length}>Future state</button>
          </div>
          <button className="pf-play" onClick={() => setCursor(0)} disabled={!flow.forecast.length || cursor !== null} title="Step through the close one banking day at a time">
            {cursor === null ? "▶ Play the close" : `BD${cursor}`}
          </button>
        </div>
      </header>

      <div className="pf-kpis" aria-label="Close KPIs">
        <span style={cvar(stageColor(5))}><b>{complete}/{total}</b> tasks complete</span>
        <span style={cvar(stageColor(1))}><b>{pct(complete, total)}%</b> complete</span>
        <span style={cvar(stageColor(3))}><b>{flow.stages.length}</b> banking days</span>
        {flow.forecast.length > 0 && <span style={cvar(stageColor(4))}><b>{done ? `BD${done.bd}` : "Open"}</b> {done ? "close day" : `at BD${lastBd}`}</span>}
        {future && <span className="pf-star-kpi" style={cvar(stageColor(1))}><b>{agentic}/{flow.tasks.length}</b> tasks to agents</span>}
        {at && <span style={cvar(stageColor(0))}><b>{pct(at.complete, at.total)}%</b> done by BD{cursor}</span>}
      </div>

      <section className="wb-sec">
        <h2>Close stages <span>APQC PCF reference on each stage</span></h2>
        <div className="pf-chev" style={{ gridTemplateColumns: `${flow.tasks.length ? "110px " : ""}repeat(${Math.max(1, flow.stages.length)}, minmax(0, 1fr))` }}>
          {flow.tasks.length > 0 && <div />}
          {flow.stages.map((s, i) => (
            <div key={s.code} className="wb-cvh pf-cv" style={cvar(stageColor(i))} title={s.purpose}>
              <i aria-hidden="true" />
              <b>{s.name && s.name !== s.code ? `${s.code} ${s.name}` : s.code}<span>{s.complete}/{s.tasks} complete</span></b>
            </div>
          ))}
          {flow.tasks.length === 0 &&
            flow.stages.map((s, i) => (
              <div key={s.code} className="pf-box" style={cvar(stageColor(i))}>
                <div className="pf-bar" aria-hidden="true"><span style={{ width: `${pct(s.complete, s.tasks)}%` }} /></div>
                <span className="pf-box-n"><b>{s.complete}/{s.tasks}</b> tasks complete</span>
                {s.pcf && <span className="pf-pcf">{s.pcf}</span>}
              </div>
            ))}
          {lanes.map((lane) => (
            <div key={lane} style={{ display: "contents" }}>
              <div className={`pf-lane ${lane === AGENTIC_LANE ? "agentic" : ""}`}>{lane}</div>
              {flow.stages.map((s, i) => (
                <div key={s.code} className={`pf-cell ${lane === AGENTIC_LANE ? "agentic" : ""}`} style={cvar(stageColor(i))}>
                  {flow.tasks
                    .filter((t) => t.stage === s.code && (future ? t.futureLane : t.owner) === lane)
                    .map((t) => (
                      <button
                        key={t.name}
                        className={`pf-task ${t.status === "COMPLETE" ? "ok" : "open"} ${cursor !== null && (t.dueBd ?? 99) > cursor ? "later" : ""}`}
                        onClick={() => setOpen(open?.name === t.name ? null : t)}
                        aria-expanded={open?.name === t.name}
                      >
                        {future && t.agentic && <span className="pf-star" aria-label="Moved to an agent">★</span>}
                        {t.name}
                      </button>
                    ))}
                </div>
              ))}
            </div>
          ))}
          {flow.tasks.length > 0 && <div />}
          {flow.tasks.length > 0 && flow.stages.map((s) => <span key={s.code} className="pf-pcf pf-pcf-row">{s.pcf ?? ""}</span>)}
        </div>
      </section>

      <CloseAgentFlow flow={flow} cursor={cursor} />

      {future && <p className="pf-rule"><b>Future-state rule:</b> {flow.rule}</p>}

      {open && (
        <aside className="wb-sec pf-detail" aria-label="Task detail">
          <h2>Task inspector</h2>
          <b>{open.name}</b>
          <span>{open.stage} · {open.type} · owner {open.owner}</span>
          <span>Status {open.status}{open.completedBd !== null ? ` on BD${open.completedBd}` : ""} · due BD{open.dueBd ?? "?"}</span>
          <span className="muted">Evidence: {open.evidence || "none recorded"}</span>
          {future && <span>{open.agentic ? `Agentic AI runs it; ${open.owner} reviews the evidence.` : `Stays with ${open.owner}: needs human judgement.`}</span>}
        </aside>
      )}

      {flow.missing.map((m) => (
        <p key={m} className="pf-missing" title={m}>{plainMissing(m)}</p>
      ))}
    </div>
  );
}

const PALETTE = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#fb923c", "#4ade80", "#7c90e8", "#94a3b8"];
/** Stage colour by position, from the VOLT agent palette. */
export const stageColor = (i: number) => PALETTE[i % PALETTE.length];
const cvar = (c: string) => ({ ["--c" as string]: c });

/** Where the data comes from, in words a client can read: no file paths or settings names. */
export function dataLabel(flow: Pick<ProcessFlow, "mode" | "period" | "sources">): string {
  if (flow.mode === "live") return `Databricks, live · period ${flow.period ?? "none"}`;
  const when = flow.sources.join(" ").match(/\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?/);
  return `Databricks snapshot${when ? ` of ${when[0]}` : ""}`;
}

/** A data gap, said without environment variable names or file paths (the full text stays in the tooltip). */
export function plainMissing(m: string): string {
  if (!/[A-Z][A-Z0-9]*_[A-Z0-9_]{3,}|[\w-]+\/[\w./-]+\.json/.test(m)) return m;
  return /warehouse/i.test(m)
    ? "Task rows, owners, stage names and the close-day forecast appear once the live Databricks warehouse is connected. The snapshot carries task counts per stage."
    : "Some detail needs the live Databricks warehouse; this view shows the snapshot.";
}

export function ProcessFlows({ future = false }: { future?: boolean } = {}) {
  const [flow, setFlow] = useState<ProcessFlow | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    getJSON<ProcessFlow>("/api/process/close").then(setFlow, (e) => setError(errText(e)));
  }, []);
  if (error) return <p className="pf-missing">The close process could not be read: {error}</p>;
  if (!flow) return <p className="muted">Reading the close from Databricks…</p>;
  return <ProcessFlowView flow={flow} initialFuture={future} />;
}

/** Short process name from a PCF label such as "9.3.2.2 Process journal entries [10820]". */
export function shortPcf(pcf: string | null): string {
  return (pcf ?? "").replace(/^[\d.]+\s*/, "").replace(/\s*\[\d+\]$/, "").trim();
}

/** The agent that runs a close stage, named from its process (generic names only). */
export function agentFor(pcf: string | null): string {
  const p = shortPcf(pcf).toLowerCase();
  if (/financial statements/.test(p)) return "Reporting agent";
  if (/consolidat|eliminat/.test(p)) return "Consolidation agent";
  if (/intercompany/.test(p)) return "Intercompany agent";
  if (/foreign currency|fx/.test(p)) return "FX agent";
  if (/adjust/.test(p)) return "Adjustments agent";
  if (/reconcil/.test(p)) return "Reconcile agent";
  if (/journal/.test(p)) return "Journal agent";
  return "Close agent";
}

/** Telemetry lines from the stage counts: open stages first, then the latest complete ones. */
export function closeTelemetry(stages: ProcessStage[]): { who: string; to: string; text: string; warn: boolean; i: number }[] {
  const lines = stages.map((s, i) => {
    const open = s.tasks - s.complete;
    return open > 0
      ? { who: agentFor(s.pcf), to: "Controller", text: `${s.code} has ${open} of ${s.tasks} task${s.tasks === 1 ? "" : "s"} open: needs an owner before sign-off`, warn: true, i }
      : { who: agentFor(s.pcf), to: "Verifier", text: `${s.code} ${s.complete}/${s.tasks} complete, ${shortPcf(s.pcf).toLowerCase() || "stage closed"}`, warn: false, i };
  });
  return [...lines.filter((l) => l.warn), ...lines.filter((l) => !l.warn).slice(-5)];
}

const HUMANS = ["Controller reviews reconciliations", "Financial Control approves adjustments by risk", "Finance HQ reviews the consolidation", "CFO signs off the statements"];

export function CloseAgentFlow({ flow, cursor }: { flow: ProcessFlow; cursor: number | null }) {
  const st = flow.stages;
  if (!st.length) return null;
  const firstOpen = st.findIndex((s) => s.complete < s.tasks);
  const active = cursor !== null ? Math.min(cursor, st.length - 1) : firstOpen;
  const W = 1040, Y = 58, R = 13;
  const x = (i: number) => (st.length === 1 ? W / 2 : 50 + (i * (W - 100)) / (st.length - 1));
  const log = closeTelemetry(st);
  return (
    <div className="pf-row">
      <section className="wb-sec">
        <h2>Agentic close flow <span>one agent per stage, people at the checkpoints</span></h2>
        <svg className="wb-flow pf-flow" viewBox={`0 0 ${W} 122`} role="img" aria-label="Agents hand the close from stage to stage">
          {st.slice(1).map((s, k) => {
            const a = x(k) + R, b = x(k + 1) - R, m = (a + b) / 2, up = k % 2 === 0;
            const cy = up ? Y - 36 : Y + 62;
            return (
              <g key={s.code} style={cvar(stageColor(k + 1))}>
                <path className={`wb-edge${k + 1 === active ? " live" : ""}`} d={`M${a},${Y} C${m},${cy} ${m},${cy} ${b},${Y}`} />
                <circle className="wb-pin" cx={b} cy={Y} r={2} />
                <text className="wb-elabel" x={m} y={up ? Y - 31 : Y + 55} textAnchor="middle">{shortPcf(s.pcf).split(" ").slice(0, 4).join(" ") || s.code}</text>
              </g>
            );
          })}
          {st.map((s, i) => (
            <g key={s.code} className={`wb-agent${i === active ? " on" : ""}`} style={cvar(stageColor(i))}>
              <title>{`${agentFor(s.pcf)}: ${s.code} ${s.complete}/${s.tasks} complete`}</title>
              <circle className="wb-halo" cx={x(i)} cy={Y} r={R} />
              <circle className="wb-think" cx={x(i)} cy={Y} r={R + 6} />
              <text className="wb-think-l" x={x(i)} y={Y - R - 9} textAnchor="middle">Think...</text>
              <circle className="wb-ring" cx={x(i)} cy={Y} r={R} />
              <text className="pf-ring-t" x={x(i)} y={Y + 2.5} textAnchor="middle">{s.code}</text>
              <text className="wb-name" x={x(i)} y={Y + R + 14} textAnchor="middle">{agentFor(s.pcf)}</text>
              <text className="wb-role" x={x(i)} y={Y + R + 23} textAnchor="middle">{s.complete}/{s.tasks} complete</text>
            </g>
          ))}
        </svg>
        <div className="wb-humans">
          <span className="wb-lbl hum">Human checkpoints</span>
          {HUMANS.map((h) => <span key={h} className="wb-hum">◉ {h}</span>)}
        </div>
      </section>
      <section className="wb-sec wb-tel">
        <h2>Live agent telemetry <span>from the close data</span></h2>
        <div className="wb-log pf-log">
          {log.map((l) => (
            <span key={l.i} className="wb-pill" style={cvar(stageColor(l.i))}>
              <b className="who">{l.who}</b> → <b>{l.to}</b>: <span className={l.warn ? "warn" : ""}>{l.text}</span>
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
