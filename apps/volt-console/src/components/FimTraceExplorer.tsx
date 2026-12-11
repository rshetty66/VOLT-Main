import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { streamRun } from "../api";
import { errText } from "../netGuard";
import { applyEvent, newRun, type Run } from "../runState";
import { lineageStages, traceColumn, traceHeadline, type LineageRow, type RowKey } from "../../shared/bankingEvents";
import { ErrorState, Skeleton } from "./PageState";
import { Headline, useBankingData, useColumns, type BankingData } from "./BankingEvents";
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

/** Stages whose value is the same on every row (shown once) and the rest (shown as table columns). */
export function splitColumns(stages: Stage[], rows: LineageRow[]): { same: Stage[]; vary: Stage[] } {
  const same = rows.length > 1 ? stages.filter((s) => rows.every((r) => r[s.key] === rows[0][s.key])) : [];
  return { same, vary: stages.filter((s) => !same.includes(s)) };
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
  const [tries, setTries] = useState(0);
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
  }, [q, offset, table, tries]);
  const label = `${stage.label} ${q?.hop === "account" ? `${q.value} · ` : ""}${value}`;
  const snap = through(scope, stage.key, value);
  const stages = lineageStages(data.rows, data.stages ?? undefined);
  const showLive = q && page && !err;
  // A column with one value across every row says it once above the table, so the rows show only what differs.
  const { same, vary } = splitColumns(stages, snap.rows);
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
          ) : busy ? "reading live from Databricks…" : `${snap.rows.length} lineage rows · ${n0(snap.journals)} journals · top 10 by journals`}
        </span>
      </h2>
      {showLive ? (
        <div className="dl-live">
          <div className="dl-tbl" tabIndex={0} role="region" aria-label="Rows behind this hop">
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
                ? "Couldn't reach Databricks for live table rows. Showing the snapshot lineage rows for this hop."
                : busy
                  ? "Reading the table rows from Databricks…"
                  : ""}
            {q && err && <button className="bd-btn ghost dl-retry" onClick={() => setTries((t) => t + 1)}>Retry</button>}
          </p>
          {same.length > 0 && (
            <p className="dl-same">Every row: {same.map((s, i) => <span key={s.key}>{i ? " · " : ""}{s.label} <b>{snap.rows[0][s.key]}</b></span>)}</p>
          )}
          <div className="dl-tbl" tabIndex={0} role="region" aria-label="Rows behind this hop">
            <table className="dl-table fixed">
              <thead><tr>{vary.map((s) => <th key={s.key}>{s.label}</th>)}<th className="n">Journals</th></tr></thead>
              <tbody>
                {snap.rows.slice().sort((a, b) => b.journals - a.journals).slice(0, 10).map((r, i) => (
                  <tr key={i}>{vary.map((s) => <td key={s.key} className={s.key === stage.key ? "key" : ""}>{r[s.key]}</td>)}<td className="n">{n0(r.journals)}</td></tr>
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
  const [wide, setWide] = useState<RowKey | null>(null);
  const [exc, setExc] = useState(false);
  // Under 1400px wide the columns show 4 values (3 page columns elsewhere), so the rows behind the hop stay in view.
  const perCol = useColumns() === 3 ? 4 : 5;
  if (!cur || !stages.length)
    return <div className="bd-empty"><b>No lineage rows in the Databricks snapshot yet.</b><p>Once the lineage table has rows, every business event can be traced here hop by hop.</p></div>;
  const journals = traced.reduce((t, r) => t + r.journals, 0);
  const defKey: RowKey = stages.some((s) => s.key === "account_name") ? "account_name" : stages[0].key;
  const top = (k: RowKey) => traceColumn(rows, k, traced, 1)[0]?.value ?? "";
  const sel = hop && stages.some((s) => s.key === hop.key) ? hop : { key: defKey, value: top(defKey) };
  const selStage = stages.find((s) => s.key === sel.key)!;
  const open = (k: RowKey, v: string) => { setHop({ key: k, value: v }); setExc(false); };
  return (
    <div className="dl">
      <Headline page="Data lineage" asOf={data.generated} text={traceHeadline(cur, traced, stages.length, data.outside)} />
      <div className="bv-filters">
        <label className="bv-sel">Trace
          <select value={cur} onChange={(e) => { setPick(e.target.value); setHop(null); setWide(null); }} aria-label="Business event to trace">
            {events.map(([e, j]) => <option key={e} value={e}>{e} · {n0(j)} journals</option>)}
          </select>
        </label>
        <label className="bv-sel">Segment
          <select value={segment} onChange={(e) => { setSegment(e.target.value); setHop(null); setWide(null); }} aria-label="Segment">
            <option value="">All</option>
            {segments.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <span className="bd-chip info">{n0(journals)} journals on this path · {traced.length} lineage rows</span>
        {data.outside > 0 ? (
          <button className={`bd-chip bad dl-exc-chip${exc ? " on" : ""}`} onClick={() => setExc(!exc)} aria-pressed={exc}>
            <i aria-hidden="true">!</i>{data.outside} journal{data.outside === 1 ? "" : "s"} outside lineage · {exc ? "back to rows" : "open"}
          </button>
        ) : (
          <span className="bd-chip ok"><i aria-hidden="true">✓</i>All journals in lineage</span>
        )}
      </div>
      <section className="bv-sec dl-trace" aria-label="Lineage, hop by hop">
        <h2>Lineage, hop by hop <span>number = journals · gold = this event's path · gold outline = the hop you opened · select any value to see its rows</span></h2>
        <div className="dl-cols" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
          {stages.map((s, i) => {
            const all = wide === s.key;
            const nodes = traceColumn(rows, s.key, traced, all ? 1e6 : perCol);
            const more = nodes.more ?? 0;
            return (
              <div key={s.key} className={`dl-col${all ? " all" : ""}`} style={cvar(PAL[i % PAL.length])}>
                <h3><i>{i + 1}</i>{s.label}</h3>
                <div className="dl-list">
                  {nodes.map((x) => {
                    const isOpen = !exc && sel.key === s.key && sel.value === x.value;
                    return (
                      <button key={x.value} className={`dl-node${x.on ? " on" : ""}${isOpen ? " open" : ""}`} onClick={() => open(s.key, x.value)} aria-pressed={isOpen} title={`${x.value} · ${n0(x.journals)} journals${x.on ? " on this path" : ""}`}>
                        <b>{x.value || "—"}</b>
                        <small>{n0(x.journals)}</small>
                        {x.on && i < stages.length - 1 && <span className="dl-arrow" aria-hidden="true">→</span>}
                      </button>
                    );
                  })}
                </div>
                {(more > 0 || all) && (
                  <button className="dl-more" onClick={() => setWide(all ? null : s.key)} aria-expanded={all}>
                    {all ? "Show fewer" : `+${more} more`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <div className="dl-bottom">
        {exc ? (
          <OutsidePanel n={data.outside} onBack={() => setExc(false)} />
        ) : (
          <DrillPanel data={data} stage={selStage} value={sel.value} scope={traced.some((r) => r[sel.key] === sel.value) ? traced : rows} />
        )}
        <LineageAssistant context={`business event "${cur}" (${n0(journals)} journals${segment ? `, segment ${segment}` : ""}); open hop: ${selStage.label} = ${sel.value}`} />
      </div>
    </div>
  );
}

/** The check that counts journals outside lineage, as the snapshot build runs it. */
export const OUTSIDE_SQL = `SELECT j.journal_entry_id, j.journal_category
FROM workspace.registry_r2r.journal_entry j
LEFT ANTI JOIN workspace.registry.arc_posting_rule p
  ON p.arc_id = j.journal_category`;

/** The exception behind the red "outside lineage" chip: what it means, how it was found, what closes it. */
export function OutsidePanel({ n, onBack }: { n: number; onBack: () => void }) {
  const s = n === 1 ? "" : "s";
  return (
    <section className="bv-sec dl-drill dl-exc" aria-label="Journals outside lineage">
      <h2>Exception: {n} journal{s} outside lineage <span><button className="bd-btn ghost" onClick={onBack}>Back to hop rows</button></span></h2>
      <div className="dl-live">
        <div className="dl-exc-body">
          <p><b>What it means.</b> {n === 1 ? "This journal's" : "These journals'"} category matches no posting rule, so {n === 1 ? "it" : "they"} cannot be traced from the GL account back to a business event or source system.</p>
          <p><b>Why it matters.</b> {n === 1 ? "It" : "They"} still hit{n === 1 ? "s" : ""} GL balances, so the statement lines {n === 1 ? "it touches" : "they touch"} are not fully explained by lineage.</p>
          <p><b>What closes it.</b> Add a posting rule for the journal category, or reclassify the journal to a category that has one. The count drops to 0 on the next refresh.</p>
        </div>
        <div className="dl-sql">
          <h3>The check that found it</h3>
          <pre>{OUTSIDE_SQL}</pre>
        </div>
      </div>
    </section>
  );
}

export function FimTraceExplorer({ event }: { event?: string } = {}) {
  const { data, error, retry } = useBankingData();
  if (error) return <ErrorState error={error} onRetry={retry} />;
  if (!data) return <Skeleton blocks={[3]} label="Reading the lineage from Databricks" />;
  return <TraceExplorerView data={data} event={event} />;
}
