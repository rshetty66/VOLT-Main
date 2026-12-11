import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { streamRun } from "../api";
import { errText } from "../netGuard";
import { applyEvent, newRun, type Run } from "../runState";
import { lineageStages, traceColumn, type LineageRow, type RowKey } from "../../shared/bankingEvents";
import { useBankingData, type BankingData } from "./BankingEvents";
import { Markdown } from "./Markdown";

/**
 * Data lineage > Lineage trace (wireframe v19, Rakesh 2026-12-10: "lineage should drill to data"; the VOLT assistant
 * belongs here, not in the Banking side bar). One business event hop by hop, every hop a column of the Databricks
 * lineage rows in order (the snapshot's own stage list wins, nothing hardcoded). Click any value to open the rows
 * behind it: the live table rows and the SQL that ran when the hop has a code column (GL account, posting rule, event,
 * segment), otherwise the lineage rows themselves.
 */
type Stage = { key: RowKey; label: string };
const PAL = ["#38bdf8", "#f5c542", "#a78bfa", "#fb923c", "#2dd4bf", "#4ade80", "#7c90e8", "#94a3b8"];
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const n0 = (v: number) => v.toLocaleString("en-US");

/** The value of one row at every stage, with the posting rule's debit and credit and the GL account number as notes. */
export function hops(row: LineageRow, stages: Stage[]): { key: RowKey; label: string; value: string; note: string }[] {
  return stages.map((s) => ({
    key: s.key,
    label: s.label,
    value: row[s.key] || "—",
    note: s.key === "fpr" ? `Dr ${row.dr} / Cr ${row.cr}` : s.key === "account_name" ? `GL ${row.account}` : s.key === "event" ? row.arc : "",
  }));
}

/** Rows that pass through one value of one stage, and their journal lines. */
export function through(rows: LineageRow[], key: RowKey, value: string): { rows: LineageRow[]; journals: number } {
  const r = rows.filter((x) => x[key] === value);
  return { rows: r, journals: r.reduce((t, x) => t + x.journals, 0) };
}

/** The live query for a hop: which code column of the finance model holds it, or null when the hop has no code. */
export function drillQuery(rows: LineageRow[], key: RowKey, value: string): { hop: "account" | "fpr" | "arc" | "segment"; value: string } | null {
  const hit = rows.find((r) => r[key] === value);
  if (!hit) return null;
  if (key === "account_name" || key === "account") return { hop: "account", value: hit.account };
  if (key === "fpr") return { hop: "fpr", value: hit.fpr };
  if (key === "event" || key === "arc") return { hop: "arc", value: hit.arc };
  if (key === "segment") return { hop: "segment", value: hit.segment };
  return null;
}

interface DrillPage {
  table: string;
  column: string;
  value: string;
  statement: string;
  offset: number;
  columns: string[];
  rows: Record<string, unknown>[];
  more: boolean;
  candidates: { table: string; column: string }[];
}

const cell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

function DrillPanel({ data, stage, value, scope }: { data: BankingData; stage: Stage; value: string; scope: LineageRow[] }) {
  const q = useMemo(() => drillQuery(data.rows, stage.key, value), [data.rows, stage.key, value]);
  const [offset, setOffset] = useState(0);
  const [table, setTable] = useState("");
  const [page, setPage] = useState<DrillPage | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setOffset(0);
    setTable("");
  }, [stage.key, value]);
  useEffect(() => {
    if (!q) return;
    let live = true;
    setBusy(true);
    setErr("");
    const url = `/api/finance/lineage/rows?hop=${q.hop}&value=${encodeURIComponent(q.value)}&offset=${offset}${table ? `&table=${encodeURIComponent(table)}` : ""}`;
    // Read directly (not getJSON) so the screen shows the server's own reason, never the request path.
    fetch(url)
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as DrillPage & { error?: string };
        if (!r.ok) throw new Error(j.error ?? `the server answered ${r.status}`);
        return j;
      })
      .then(
      (p) => live && (setPage(p), setBusy(false)),
      (e) => live && (setPage(null), setErr(errText(e)), setBusy(false)),
    );
    return () => {
      live = false;
    };
  }, [q, offset, table]);
  const label = `${stage.label} ${q?.hop === "account" ? `${q.value} · ` : ""}${value}`;
  const snap = through(scope, stage.key, value);
  const stages = lineageStages(data.rows, data.stages ?? undefined);
  const showLive = q && page && !err;
  return (
    <section className="bv-sec dl-drill" aria-label="Rows behind the selected hop">
      <h2>
        Data behind {label}
        <span>
          {showLive ? (
            <>
              {page.rows.length ? `rows ${page.offset + 1}–${page.offset + page.rows.length}` : "no rows"} · {page.table}
              <button className="bv-more" disabled={page.offset === 0} onClick={() => setOffset(Math.max(0, offset - 8))}>‹ Prev</button>
              <button className="bv-more" disabled={!page.more} onClick={() => setOffset(offset + 8)}>Next ›</button>
            </>
          ) : busy ? "reading live from Databricks…" : `${snap.rows.length} lineage rows · ${n0(snap.journals)} journals`}
        </span>
      </h2>
      {showLive ? (
        <div className="dl-live">
          <div className="dl-tbl">
            <table className="dl-table">
              <thead><tr>{page.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>
                {page.rows.map((r, i) => <tr key={i}>{page.columns.map((c) => <td key={c} title={cell(r[c])} className={c.toLowerCase() === page.column ? "key" : ""}>{cell(r[c])}</td>)}</tr>)}
              </tbody>
            </table>
            {!page.rows.length && <p className="bv-mut">No rows in {page.table} where {page.column} = {page.value}.</p>}
          </div>
          <div className="dl-sql">
            <h3>The query that ran</h3>
            <pre>{page.statement}</pre>
            {page.candidates.length > 1 && (
              <label className="bv-sel">Table
                <select value={page.table} onChange={(e) => { setTable(e.target.value); setOffset(0); }}>
                  {page.candidates.map((c) => <option key={c.table} value={c.table}>{c.table}</option>)}
                </select>
              </label>
            )}
          </div>
        </div>
      ) : (
        <>
          <p className="bv-mut dl-note">
            {!q
              ? "This hop has no code column in the finance model, so these are the lineage rows that pass through it."
              : err
                ? `Live rows could not be read: ${err}. Showing the lineage rows that pass through this hop.`
                : busy
                  ? "Reading the table rows from Databricks…"
                  : ""}
          </p>
          <div className="dl-tbl">
            <table className="dl-table fixed">
              <thead><tr>{stages.map((s) => <th key={s.key}>{s.label}</th>)}<th className="n">Journals</th></tr></thead>
              <tbody>
                {snap.rows.slice().sort((a, b) => b.journals - a.journals).slice(0, 10).map((r, i) => (
                  <tr key={i}>{stages.map((s) => <td key={s.key} title={r[s.key]} className={s.key === stage.key ? "key" : ""}>{r[s.key]}</td>)}<td className="n">{n0(r.journals)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

/** The VOLT assistant docked beside the trace: a small banking chat that knows which event and hop are on screen. */
export function LineageAssistant({ context }: { context: string }) {
  const [turns, setTurns] = useState<Run[]>([]);
  const [text, setText] = useState("");
  const session = useRef<string | undefined>(undefined);
  const ctl = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const running = turns.some((t) => t.state === "running");
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [turns]);
  useEffect(() => () => ctl.current?.abort(), []);
  const send = async () => {
    const q = text.trim();
    if (!q || running) return;
    setText("");
    const run = newRun(q, q, "orchestrate");
    setTurns((t) => [...t, run]);
    const update = (f: (r: Run) => Run) => setTurns((ts) => ts.map((r) => (r.id === run.id ? f(r) : r)));
    const c = new AbortController();
    ctl.current = c;
    try {
      for await (const e of streamRun({ prompt: `${q}\n\n(On screen in Data lineage: ${context}.)`, industry: "banking", sessionId: session.current }, c.signal)) {
        if (e.type === "run_start" || e.type === "done") session.current = e.sessionId;
        update((r) => applyEvent(r, e));
      }
    } catch (err) {
      if (!c.signal.aborted) update((r) => applyEvent(r, { type: "error", lane: "rudra", message: errText(err) }));
      update((r) => ({ ...r, state: c.signal.aborted ? "stopped" : "done", finishedAt: Date.now() }));
    }
  };
  return (
    <aside className="bv-sec dl-ask" aria-label="VOLT assistant">
      <h2>VOLT assistant <span>asks about this lineage</span></h2>
      <div className="dl-thread">
        {!turns.length && <p className="bv-mut">Ask about the event and hop on screen, for example "why does this event debit deposits?" or "which products feed this statement line?"</p>}
        {turns.map((t) => (
          <div key={t.id} className="dl-turn">
            <p className="dl-q">{t.prompt}</p>
            {t.text ? <div className="dl-a"><Markdown text={t.text} sources={t.sources} /></div> : <p className="bv-mut">{t.state === "running" ? "Working…" : "No answer."}</p>}
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="dl-composer">
        <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder="Ask about this trace…" aria-label="Ask VOLT about this lineage" rows={2} />
        {running ? <button className="dl-send" onClick={() => ctl.current?.abort()}>Stop</button> : <button className="dl-send" disabled={!text.trim()} onClick={() => void send()}>Send</button>}
      </div>
    </aside>
  );
}

export function TraceExplorerView({ data, event }: { data: BankingData; event?: string }) {
  const stages = useMemo(() => lineageStages(data.rows, data.stages ?? undefined), [data]);
  const segments = useMemo(() => [...new Set(data.rows.map((r) => r.segment))].filter(Boolean).sort(), [data.rows]);
  const [segment, setSegment] = useState("");
  const rows = useMemo(() => (segment ? data.rows.filter((r) => r.segment === segment) : data.rows), [data.rows, segment]);
  const events = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.event, (m.get(r.event) ?? 0) + r.journals);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [rows]);
  const [pick, setPick] = useState(event ?? "");
  const cur = events.some(([e]) => e === pick) ? pick : events[0]?.[0] ?? "";
  const traced = useMemo(() => rows.filter((r) => r.event === cur), [rows, cur]);
  const [hop, setHop] = useState<{ key: RowKey; value: string } | null>(null);
  if (!cur || !stages.length) return <div className="wb-err">No lineage rows in the Databricks snapshot yet.</div>;
  const journals = traced.reduce((t, r) => t + r.journals, 0);
  const defKey: RowKey = stages.some((s) => s.key === "account_name") ? "account_name" : stages[0].key;
  const top = (k: RowKey) => traceColumn(rows, k, traced, 1)[0]?.value ?? "";
  const sel = hop && stages.some((s) => s.key === hop.key) ? hop : { key: defKey, value: top(defKey) };
  const selStage = stages.find((s) => s.key === sel.key)!;
  return (
    <div className="dl">
      <div className="bv-filters">
        <label className="bv-sel">Trace
          <select value={cur} onChange={(e) => { setPick(e.target.value); setHop(null); }} aria-label="Business event to trace">
            {events.map(([e, j]) => <option key={e} value={e}>{e} · {n0(j)}</option>)}
          </select>
        </label>
        <label className="bv-sel">Segment
          <select value={segment} onChange={(e) => { setSegment(e.target.value); setHop(null); }} aria-label="Segment">
            <option value="">All</option>
            {segments.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <span className="dl-pill">{n0(journals)} journals on this path · {traced.length} lineage rows</span>
        {data.outside > 0 && <span className="dl-pill warn">{data.outside} journal{data.outside === 1 ? "" : "s"} outside lineage</span>}
      </div>
      <section className="bv-sec dl-trace" aria-label="Lineage, hop by hop">
        <h2>Lineage, hop by hop <span>lit = this event's path · gold outline = the hop you opened · click any value to see its rows</span></h2>
        <div className="dl-cols" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
          {stages.map((s, i) => {
            const nodes = traceColumn(rows, s.key, traced, 5);
            return (
              <div key={s.key} className="dl-col" style={cvar(PAL[i % PAL.length])}>
                <h3><i>{i + 1}</i>{s.label}</h3>
                {nodes.map((x) => {
                  const open = sel.key === s.key && sel.value === x.value;
                  return (
                    <button key={x.value} className={`dl-node${x.on ? " on" : ""}${open ? " open" : ""}`} onClick={() => setHop({ key: s.key, value: x.value })} aria-pressed={open} title={x.value}>
                      <b>{x.value || "—"}</b>
                      <small>{n0(x.journals)} jnl</small>
                      {x.on && i < stages.length - 1 && <span className="dl-arrow" aria-hidden="true">→</span>}
                    </button>
                  );
                })}
                {(nodes.more ?? 0) > 0 && <span className="dl-more">+{nodes.more} more</span>}
              </div>
            );
          })}
        </div>
      </section>
      <div className="dl-bottom">
        <DrillPanel data={data} stage={selStage} value={sel.value} scope={traced.some((r) => r[sel.key] === sel.value) ? traced : rows} />
        <LineageAssistant context={`business event "${cur}" (${n0(journals)} journals${segment ? `, segment ${segment}` : ""}); open hop: ${selStage.label} = ${sel.value}`} />
      </div>
    </div>
  );
}

export function FimTraceExplorer({ event }: { event?: string } = {}) {
  const { data, error } = useBankingData();
  if (error) return <div className="wb-err">The finance model could not be read from Databricks: {error}</div>;
  if (!data) return <div className="wb-err" style={{ borderColor: "#2f3443", color: "#8c95ae" }}>Reading the lineage from Databricks…</div>;
  return <TraceExplorerView data={data} event={event} />;
}
