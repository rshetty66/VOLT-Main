import { useEffect, useMemo, useState } from "react";
import { getJSON } from "../api";
import { friendlyError, type FriendlyError } from "../netGuard";
import { ErrorState, Skeleton } from "./PageState";
import { AGENTIC_LANE, type ProcessFlow, type ProcessStage, type ProcessTask } from "../../shared/processFlow";
import { ZoomPane } from "./ZoomPane";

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

/**
 * The Close headline (board-ready spec 2026-12-11, screen 4): where the close stands, with the counts.
 * "Close is open at BD7: 20 of 21 tasks done (95%) across 8 banking days."
 */
export function closeHeadline(stages: ProcessStage[]): string {
  const done = stages.reduce((s, x) => s + x.complete, 0);
  const total = stages.reduce((s, x) => s + x.tasks, 0);
  const pct = Math.round((100 * done) / Math.max(1, total));
  const open = stages.filter((s) => s.complete < s.tasks).map((s) => s.code);
  const where = open.length ? `Close is open at ${open.join(", ")}` : "Close is complete";
  return `${where}: ${done} of ${total} tasks done (${pct}%) across ${stages.length} banking days.`;
}

/** Status of a task or stage as an icon plus words, so colour never carries the meaning alone. */
export function statusLabel(complete: number, total: number): { icon: string; text: string; ok: boolean } {
  const open = total - complete;
  return open <= 0 ? { icon: "✓", text: "Complete", ok: true } : { icon: "○", text: `${open} of ${total} open`, ok: false };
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
  const openCodes = flow.stages.filter((s) => s.complete < s.tasks).map((s) => s.code);
  return (
    <div className="pf wb bd">
      <header className="pf-head">
        <div className="bd-head">
          <p className="bd-eyebrow">Banking · Close · record to report · {future ? "future state" : "current state"} · data: {dataLabel(flow)}</p>
          <h1 className="bd-headline">{future ? `${agentic} of ${flow.tasks.length} close tasks move to agents; people keep judgement and sign-off.` : closeHeadline(flow.stages)}</h1>
        </div>
        <div className="pf-tools">
          <div className="bd-tabs" role="group" aria-label="State">
            <button className={!future ? "on" : ""} aria-pressed={!future} onClick={() => setFuture(false)}>Current state</button>
            <button className={future ? "on" : ""} aria-pressed={future} onClick={() => setFuture(true)} disabled={!flow.tasks.length} title={flow.tasks.length ? undefined : "The future state needs the task rows from the live warehouse"}>Future state</button>
          </div>
          <button className="bd-btn ghost" onClick={() => setCursor(0)} disabled={!flow.forecast.length || cursor !== null} title={flow.forecast.length ? "Step through the close one banking day at a time" : "Playing the close needs the close-day forecast from the live warehouse"}>
            {cursor === null ? "▶ Play the close" : `BD${cursor}`}
          </button>
        </div>
      </header>

      <section className="bd-kpis pf-kpi4" aria-label="Close KPIs">
        <div className="bd-kpi"><small>Tasks done</small><b className="bd-num">{complete}<span> of {total}</span></b><p>{total - complete ? `${total - complete} open at ${openCodes.join(", ")}` : "Nothing left open"}</p></div>
        <div className="bd-kpi"><small>Complete</small><b className="bd-num">{pct(complete, total)}%</b><p>{total - complete ? "Sign-off waits on the open tasks" : "Ready for sign-off"}</p></div>
        <div className="bd-kpi"><small>Banking days</small><b className="bd-num">{flow.stages.length}</b><p>{flow.stages.length ? `${flow.stages[0].code} to ${flow.stages[flow.stages.length - 1].code}` : "No stages yet"}</p></div>
        {flow.forecast.length > 0 ? (
          <div className="bd-kpi"><small>Close day</small><b className="bd-num">{done ? `BD${done.bd}` : "Open"}</b><p>{done ? "Forecast day every task is done" : `Still open at BD${lastBd}`}</p></div>
        ) : null}
        {future && <div className="bd-kpi"><small>Tasks to agents</small><b className="bd-num">{agentic}<span> of {flow.tasks.length}</span></b><p>People keep judgement and sign-off</p></div>}
        {at && <div className="bd-kpi"><small>Done by BD{cursor}</small><b className="bd-num">{pct(at.complete, at.total)}%</b><p>From the close-day forecast</p></div>}
      </section>

      <section className="wb-sec">
        <h2>Close stages <span>stage × team · hover a stage or task for its APQC PCF reference</span></h2>
        <div className="pf-chev" style={{ gridTemplateColumns: `${flow.tasks.length ? "110px " : ""}repeat(${Math.max(1, flow.stages.length)}, minmax(0, 1fr))` }}>
          {flow.tasks.length > 0 && <div />}
          {flow.stages.map((s, i) => (
            <div key={s.code} className="wb-cvh pf-cv" style={cvar(stageColor(i))} title={[s.purpose, s.pcf].filter(Boolean).join(" · ")}>
              <i aria-hidden="true" />
              <b>{s.code}{s.name && s.name !== s.code ? <em> {s.name}</em> : null}<span>{statusLabel(s.complete, s.tasks).text}</span></b>
            </div>
          ))}
          {flow.tasks.length === 0 &&
            flow.stages.map((s, i) => (
              <div key={s.code} className="pf-box" style={cvar(stageColor(i))} title={s.pcf ?? undefined}>
                <div className="pf-bar" aria-hidden="true"><span style={{ width: `${pct(s.complete, s.tasks)}%` }} /></div>
                <span className="pf-box-n"><b>{s.complete} of {s.tasks}</b> tasks done</span>
                <StatusChip {...statusLabel(s.complete, s.tasks)} />
                {shortPcf(s.pcf) && <span className="pf-proc">{shortPcf(s.pcf)}</span>}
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
                        title={s.pcf ?? undefined}
                      >
                        {future && t.agentic && <span className="pf-star" aria-label="Moved to an agent">★</span>}
                        <span className="pf-task-n">{t.name}</span>
                        <StatusChip icon={t.status === "COMPLETE" ? "✓" : "○"} text={t.status === "COMPLETE" ? "Complete" : "Open"} ok={t.status === "COMPLETE"} />
                        <small className="pf-owner">{t.owner}</small>
                      </button>
                    ))}
                </div>
              ))}
            </div>
          ))}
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
        <p key={m} className="bd-caption pf-missing"><i aria-hidden="true">ⓘ</i> {plainMissing(m)}</p>
      ))}
    </div>
  );
}

function StatusChip({ icon, text, ok }: { icon: string; text: string; ok: boolean }) {
  return <span className={`bd-chip ${ok ? "ok" : "wait"}`}><i aria-hidden="true">{icon}</i>{text}</span>;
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
  const [error, setError] = useState<FriendlyError | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    setError(null);
    getJSON<ProcessFlow>("/api/process/close").then(setFlow, (e) => setError(friendlyError(e, "Sign in to see the close.")));
  }, [n]);
  if (error) return <ErrorState error={error} onRetry={() => setN(n + 1)} />;
  if (!flow) return <Skeleton blocks={[4, 8, 8, 8]} label="Reading the close from Databricks" />;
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
  // Board-ready spec: the hand-off diagram is drawn about twice its old size (bigger nodes and type, full width).
  const W = 1040, Y = 44, R = 17;
  const x = (i: number) => (st.length === 1 ? W / 2 : 50 + (i * (W - 100)) / (st.length - 1));
  const log = closeTelemetry(st);
  return (
    <div className="pf-row">
      <section className="wb-sec">
        <h2>Agentic close flow <span>one agent per stage, people at the checkpoints</span></h2>
        <ZoomPane label="Agentic close flow" className="pf-zoom">
        <svg className="wb-flow pf-flow" viewBox={`0 0 ${W} 100`} role="img" aria-label="Agents hand the close from stage to stage">
          {st.slice(1).map((s, k) => {
            const a = x(k) + R, b = x(k + 1) - R, m = (a + b) / 2, up = k % 2 === 0;
            const cy = up ? Y - 34 : Y + 56;
            return (
              <g key={s.code} style={cvar(stageColor(k + 1))}>
                <path className={`wb-edge${k + 1 === active ? " live" : ""}`} d={`M${a},${Y} C${m},${cy} ${m},${cy} ${b},${Y}`} />
                <circle className="wb-pin" cx={b} cy={Y} r={2} />
              </g>
            );
          })}
          {st.map((s, i) => (
            <g key={s.code} className={`wb-agent${i === active ? " on" : ""}`} style={cvar(stageColor(i))}>
              <title>{`${agentFor(s.pcf)}: ${s.code} ${s.complete}/${s.tasks} complete`}</title>
              <circle className="wb-halo" cx={x(i)} cy={Y} r={R} />
              <circle className="wb-think" cx={x(i)} cy={Y} r={R + 6} />
              <text className="wb-think-l" x={x(i)} y={Y - R - 10} textAnchor="middle">Think...</text>
              <circle className="wb-ring" cx={x(i)} cy={Y} r={R} />
              <text className="pf-ring-t" x={x(i)} y={Y + 3.5} textAnchor="middle">{s.code}</text>
              <text className="wb-name" x={x(i)} y={Y + R + 16} textAnchor="middle">{agentFor(s.pcf)}</text>
              <text className="wb-role" x={x(i)} y={Y + R + 28} textAnchor="middle">{s.complete} of {s.tasks} done</text>
            </g>
          ))}
        </svg>
        </ZoomPane>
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
