import { useEffect, useState, type ReactNode } from "react";
import { errText } from "../netGuard";

/**
 * Real table rows from Databricks behind one product, event or rule (Rakesh 2026-12-12: "we cannot look at data").
 * Reads GET /api/finance/lineage/rows live, 8 rows a page, with the query that ran one click away. When the
 * warehouse can't answer, it says so in plain words, offers Retry, and shows `fallback` (snapshot rows) instead.
 */
export interface RowsQuery {
  hop: "account" | "fpr" | "arc" | "segment" | "product";
  value: string;
  /** Narrow to one posting rule as well (only where the table has a rule column). */
  fpr?: string;
  prefer?: "journal" | "instrument";
}
interface Page {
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

export const rowsUrl = (q: RowsQuery, offset = 0, table = "") =>
  `/api/finance/lineage/rows?hop=${q.hop}&value=${encodeURIComponent(q.value)}&offset=${offset}` +
  `${q.fpr ? `&fpr=${encodeURIComponent(q.fpr)}` : ""}${q.prefer ? `&prefer=${q.prefer}` : ""}${table ? `&table=${encodeURIComponent(table)}` : ""}`;

const cell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

export function LiveRows({ q, label, fallback }: { q: RowsQuery; label: string; fallback?: ReactNode }) {
  const [offset, setOffset] = useState(0);
  const [table, setTable] = useState("");
  const [page, setPage] = useState<Page | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(true);
  const [tries, setTries] = useState(0);
  const [sql, setSql] = useState(false);
  const key = `${q.hop}|${q.value}|${q.fpr ?? ""}|${q.prefer ?? ""}`;
  useEffect(() => {
    setOffset(0);
    setTable("");
  }, [key]);
  useEffect(() => {
    let live = true;
    setBusy(true);
    setErr("");
    fetch(rowsUrl(q, offset, table))
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as Page & { error?: string };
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, offset, table, tries]);

  if (busy && !page)
    return <div className="lr lr-state" aria-busy="true"><span className="bd-skel" aria-hidden="true" /><p className="bd-sub">Reading {label} from Databricks…</p></div>;
  if (err || !page)
    return (
      <div className="lr lr-state">
        <p className="bd-sub">
          Couldn't reach Databricks for the {label}. <button className="bd-btn ghost" onClick={() => setTries((t) => t + 1)}>Retry</button>
        </p>
        {fallback}
      </div>
    );
  return (
    <div className="lr">
      <div className="lr-bar">
        <span className="bd-sub">
          {page.rows.length ? `Rows ${page.offset + 1}–${page.offset + page.rows.length}` : "No rows"} from <b>{page.table}</b>
          {busy ? " · reading…" : ""}
        </span>
        {page.candidates.length > 1 && (
          <label className="bv-sel">Table
            <select value={page.table} onChange={(e) => { setTable(e.target.value); setOffset(0); }}>
              {page.candidates.map((c) => <option key={c.table} value={c.table}>{c.table}</option>)}
            </select>
          </label>
        )}
        <button className="bd-btn ghost" disabled={page.offset === 0} onClick={() => setOffset(Math.max(0, offset - 8))}>‹ Prev</button>
        <button className="bd-btn ghost" disabled={!page.more} onClick={() => setOffset(offset + 8)}>Next ›</button>
        <button className="bd-btn ghost" aria-pressed={sql} onClick={() => setSql(!sql)}>{sql ? "Hide query" : "Show query"}</button>
      </div>
      {sql && <pre className="lr-sql">{page.statement}</pre>}
      <div className="lr-tbl" tabIndex={0} role="region" aria-label={`${label}, live rows`}>
        <table className="dl-table">
          <thead><tr>{page.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {page.rows.map((r, i) => <tr key={i}>{page.columns.map((c) => <td key={c} title={cell(r[c])} className={c.toLowerCase() === page.column ? "key" : ""}>{cell(r[c])}</td>)}</tr>)}
          </tbody>
        </table>
        {!page.rows.length && <p className="bd-sub">No rows in {page.table} where {page.column} = {page.value}.</p>}
      </div>
    </div>
  );
}
