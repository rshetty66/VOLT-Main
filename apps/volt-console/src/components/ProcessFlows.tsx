import { useEffect, useMemo, useState } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import { AGENTIC_LANE, type ProcessFlow, type ProcessTask } from "../../shared/processFlow";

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

  return (
    <div className="pf">
      <header className="pf-head">
        <div>
          <h1 className="page-title">Process flows · Record to report close</h1>
          <span className="muted pf-src">
            {flow.mode === "live" ? `Databricks, live · period ${flow.period ?? "none"}` : "Snapshot (no warehouse)"} · {flow.sources[0] ?? ""}
          </span>
        </div>
        <div className="pf-tools">
          <div className="pf-toggle" role="group" aria-label="State">
            <button className={!future ? "on" : ""} aria-pressed={!future} onClick={() => setFuture(false)}>Current state</button>
            <button className={future ? "on" : ""} aria-pressed={future} onClick={() => setFuture(true)} disabled={!flow.tasks.length}>Future state</button>
          </div>
          <button className="btn ghost sm" onClick={() => setCursor(0)} disabled={!flow.forecast.length || cursor !== null} title="Step through the close one banking day at a time">
            {cursor === null ? "Play the close" : `BD${cursor}`}
          </button>
        </div>
      </header>

      <div className="pf-kpis" aria-label="Close KPIs">
        <span><b>{complete}/{total}</b> tasks complete</span>
        {flow.forecast.length > 0 && <span><b>{done ? `BD${done.bd}` : "Open"}</b> {done ? "close day" : `at BD${lastBd}`}</span>}
        {future && <span className="pf-star"><b>{agentic}/{flow.tasks.length}</b> tasks to agents</span>}
        {at && <span><b>{Math.round((100 * at.complete) / Math.max(1, at.total))}%</b> done by BD{cursor}</span>}
      </div>
      {future && <p className="pf-rule muted">{flow.rule}</p>}

      {flow.tasks.length > 0 ? (
        <div className="pf-grid" style={{ gridTemplateColumns: `120px repeat(${flow.stages.length}, minmax(0, 1fr))` }}>
          <div />
          {flow.stages.map((s) => (
            <div key={s.code} className="pf-stage" title={s.purpose}>
              <b>{s.code}</b> {s.name}
              {s.pcf && <span className="pf-pcf">{s.pcf}</span>}
            </div>
          ))}
          {lanes.map((lane) => (
            <div key={lane} style={{ display: "contents" }}>
              <div className={`pf-lane ${lane === AGENTIC_LANE ? "agentic" : ""}`}>{lane}</div>
              {flow.stages.map((s) => (
                <div key={s.code} className={`pf-cell ${lane === AGENTIC_LANE ? "agentic" : ""}`}>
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
        </div>
      ) : (
        <div className="pf-grid" style={{ gridTemplateColumns: `repeat(${Math.max(1, flow.stages.length)}, minmax(0, 1fr))` }}>
          {flow.stages.map((s) => (
            <div key={s.code} className="pf-stage">
              <b>{s.code}</b> {s.complete}/{s.tasks} complete
              {s.pcf && <span className="pf-pcf">{s.pcf}</span>}
            </div>
          ))}
        </div>
      )}

      {open && (
        <aside className="card pf-detail" aria-label="Task detail">
          <b>{open.name}</b>
          <span>{open.stage} · {open.type} · owner {open.owner}</span>
          <span>Status {open.status}{open.completedBd !== null ? ` on BD${open.completedBd}` : ""} · due BD{open.dueBd ?? "?"}</span>
          <span className="muted">Evidence: {open.evidence || "none recorded"}</span>
          {future && <span>{open.agentic ? `Agentic AI runs it; ${open.owner} reviews the evidence.` : `Stays with ${open.owner}: needs human judgement.`}</span>}
        </aside>
      )}

      {flow.missing.map((m) => (
        <p key={m} className="pf-missing muted">{m}</p>
      ))}
    </div>
  );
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
