import { useEffect, useMemo, useState } from "react";
import { getJSON } from "../api";
import { errText, friendlyError } from "../netGuard";
import {
  defaultFocus,
  findPath,
  joinSql,
  keyOf,
  linkBetween,
  linkCounts,
  neighbours,
  questions,
  sayLink,
  shared,
  type XJoin,
  type XTable,
} from "../../shared/schemaExplorer";
import { ZoomPane } from "./ZoomPane";

/**
 * FIM & lineage > Schema map as a join explorer (wireframe v16, Rakesh 2026-12-10: "not readable, show links, what is
 * the purpose"). One focus table in the middle with its columns; tables it reads from on the left and tables built
 * from it on the right, each saying which columns join them. Click a table to walk the next hop. Every card and link
 * comes from /api/finance/schema; no table is named in this file. Snapshot first (Rakesh 2026-12-12): the map draws
 * from the copy the snapshot builder stored, and reads Unity Catalog only when he presses Render live data. Under the
 * graph, the focus table's real rows, a page at a time, from /api/finance/schema/rows ("tables drill should show
 * data"); those are a live read, so in snapshot mode they wait for the same button.
 */
interface RowsPage {
  columns: string[];
  rows: Record<string, unknown>[];
  offset: number;
  more: boolean;
}
const ROW_COLS = 9; // columns that fit the strip; link columns first

export function SampleRows({ table, first, live = true, onLive }: { table: string; first: Set<string>; live?: boolean; onLive?: () => void }) {
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<RowsPage | null>(null);
  const [error, setError] = useState("");
  useEffect(() => setOffset(0), [table]);
  useEffect(() => {
    if (!table || !live) return;
    let on = true;
    setPage(null);
    setError("");
    getJSON<RowsPage>(`/api/finance/schema/rows?table=${encodeURIComponent(table)}&offset=${offset}`).then(
      (p) => on && setPage(p),
      (e) => on && setError(errText(e)),
    );
    return () => {
      on = false;
    };
  }, [table, offset, live]);
  const cols = page ? [...page.columns].sort((a, b) => Number(first.has(b)) - Number(first.has(a))).slice(0, ROW_COLS) : [];
  const cell = (v: unknown) => (v === null || v === undefined ? "–" : String(v));
  return (
    <div className="sx-rows">
      <div className="sx-rows-h">
        <b>Data in {table.split(".").pop()}</b>
        {page && (
          <i>
            rows {page.rows.length ? page.offset + 1 : 0}–{page.offset + page.rows.length} · {cols.length} of {page.columns.length} columns · read live from Databricks
          </i>
        )}
        <span className="sx-pager">
          <button disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 8))} aria-label="Previous rows">‹ Prev</button>
          <button disabled={!page?.more} onClick={() => setOffset(offset + 8)} aria-label="Next rows">Next ›</button>
        </span>
      </div>
      {!live ? (
        <div className="sx-more-t">
          Rows are read live from Databricks. {onLive && <button className="bd-btn ghost sx-live-btn" onClick={onLive}>Render live data</button>}
        </div>
      ) : error ? (
        <div className="sx-more-t">{friendlyError(new Error(error)).title} The rows of this table could not be read.</div>
      ) : !page ? (
        <div className="sx-more-t">Reading rows from Databricks…</div>
      ) : !page.rows.length ? (
        <div className="sx-more-t">This table has no rows{offset ? " past this page" : ""}.</div>
      ) : (
        <table>
          <thead>
            <tr>{cols.map((c) => <th key={c} className={first.has(c) ? "k" : ""}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {page.rows.map((r, i) => (
              <tr key={i}>{cols.map((c) => <td key={c} title={cell(r[c])}>{cell(r[c])}</td>)}</tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
interface SchemaMapData {
  mode: "live" | "snapshot";
  generated?: string;
  catalog: string;
  schemas: string[];
  tables: XTable[];
  joins: XJoin[];
}

const PAL = ["#38bdf8", "#4ade80", "#2dd4bf", "#a78bfa", "#f5c542", "#fb923c", "#7c90e8", "#94a3b8"];
const SIDE = 5; // cards per side before "+N more"
const VW = 860, VH = 470, CW = 200, CH = 66, FX = 330, FW = 200;

/** Pure: the warehouse's own reason from a failed live read ("... (Unity Catalog did not answer)" plus its detail). */
export function liveFailure(e: unknown): { title: string; detail: string } {
  const msg = e instanceof Error ? e.message : String(e);
  const detail = /\((.*)\)\s*$/.exec(msg)?.[1] ?? "";
  const f = friendlyError(e);
  return {
    title: f.kind === "auth" ? f.title : "Couldn't read the tables live from Unity Catalog.",
    detail: detail.replace(/^(Unity Catalog did not answer|The SQL warehouse is not connected):?\s*/i, ""),
  };
}

export function FimSchemaMap() {
  const [data, setData] = useState<SchemaMapData | null>(null);
  const [none, setNone] = useState("");
  const [live, setLive] = useState(false);
  const [failed, setFailed] = useState<{ title: string; detail: string } | null>(null);
  const [showWhy, setShowWhy] = useState(false);
  const [focus, setFocus] = useState("");
  const [trail, setTrail] = useState<string[]>([]);
  const [link, setLink] = useState<XJoin | null>(null);
  const [q, setQ] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let on = true;
    setBusy(true);
    setFailed(null);
    getJSON<SchemaMapData | { mode: "none"; reason: string }>(`/api/finance/schema${live ? "?live=1" : ""}`).then(
      (d) => {
        if (!on) return;
        setBusy(false);
        if (d.mode === "none") {
          setNone(d.reason);
          setData(null);
        } else setData(d);
      },
      (e) => {
        if (!on) return;
        setBusy(false);
        setFailed(liveFailure(e));
      },
    );
    return () => {
      on = false;
    };
  }, [live, tick]);
  const counts = useMemo(() => linkCounts(data?.joins ?? []), [data]);
  const source = (
    <div className="sx-source" role="status">
      <span className={`st-pill${live && data?.mode === "live" ? " g" : ""}`}>
        {live && data?.mode === "live" ? "Live from Unity Catalog" : `Snapshot${data?.generated ? ` ${data.generated}` : ""}`}
      </span>
      {live ? (
        <button className="bd-btn ghost sx-live-btn" onClick={() => setLive(false)}>Back to snapshot</button>
      ) : (
        <button className="bd-btn ghost sx-live-btn" onClick={() => setLive(true)}>Render live data</button>
      )}
    </div>
  );
  if (busy && !data) return <div className="empty">{live ? "Reading tables and joins from Unity Catalog…" : "Opening the schema snapshot…"}</div>;
  if (failed && (!data || live)) {
    return (
      <div className="bd bd-state sx-state" role="alert">
        <h1 className="bd-headline">{failed.title}</h1>
        <p className="bd-sub">{data ? "The snapshot map is still available." : "The snapshot has no copy of the tables yet, so there is nothing to show until the live read works."}</p>
        <div className="sx-state-act">
          <button className="bd-btn" onClick={() => setTick((n) => n + 1)}>Retry</button>
          {data && <button className="bd-btn" onClick={() => setLive(false)}>Back to snapshot</button>}
          {failed.detail && <button className="bd-btn ghost" onClick={() => setShowWhy((v) => !v)}>{showWhy ? "Hide" : "Show"} what the warehouse said</button>}
        </div>
        {showWhy && failed.detail && <p className="sx-why">{failed.detail}</p>}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="bd bd-state sx-state">
        <h1 className="bd-headline">The schema map isn't in this snapshot yet.</h1>
        <p className="bd-sub">{none || "Render live data reads the tables from Unity Catalog."} The next snapshot refresh stores them, so the map opens without Databricks.</p>
        <div className="sx-state-act"><button className="bd-btn" onClick={() => setLive(true)}>Render live data</button></div>
      </div>
    );
  }

  const byKey = new Map(data.tables.map((t) => [keyOf(t), t]));
  const color = (schema: string) => PAL[Math.max(0, data.schemas.indexOf(schema)) % PAL.length];
  const cur = byKey.has(focus) ? focus : defaultFocus(data.tables, data.joins);
  const ft = byKey.get(cur);
  const { reads, builds } = neighbours(cur, data.joins);
  const go = (k: string) => {
    if (!byKey.has(k) || k === cur) return;
    setTrail((t) => [...t.filter((x) => x !== k), cur].slice(-4));
    setFocus(k);
    setLink(null);
  };
  const sel = link ?? reads[0] ?? builds[0] ?? null;
  const path = target ? findPath(cur, target, data.joins) : [];

  // Focus card rows: link columns first (gold), then the rest.
  const linkCols = new Set([...reads, ...builds].flatMap((j) => j.on));
  const cols = ft ? [...ft.columns].sort((a, b) => Number(linkCols.has(b.name)) - Number(linkCols.has(a.name))) : [];
  const shownCols = cols.slice(0, 16);
  const FH = Math.min(VH - 40, 64 + shownCols.length * 20 + 30);
  const FY = (VH - FH) / 2 + 10;
  const rowY = (k: string) => {
    const i = shownCols.findIndex((c) => c.name === k);
    return i < 0 ? FY + 24 : FY + 60 + i * 20;
  };
  const place = (n: number) => {
    const m = Math.min(n, SIDE);
    const gap = Math.min(18, (VH - 50 - m * CH) / Math.max(1, m - 1));
    const top = 40 + (VH - 40 - (m * CH + (m - 1) * gap)) / 2;
    return (i: number) => top + i * (CH + gap);
  };
  const ly = place(reads.length), ry = place(builds.length);
  const trim = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

  const card = (j: XJoin, side: "l" | "r", y: number) => {
    const k = side === "l" ? j.from : j.to;
    const t = byKey.get(k);
    const c = color(t?.schema ?? "");
    const x = side === "l" ? 20 : VW - 20 - CW;
    const on = sel === j;
    const key = j.on[0] ?? "";
    const fy = key ? rowY(key) : FY + 24;
    const path =
      side === "l"
        ? `M${x + CW},${y + CH / 2} C${x + CW + 60},${y + CH / 2} ${FX - 60},${fy} ${FX},${fy}`
        : `M${FX + FW},${fy} C${FX + FW + 60},${fy} ${x - 60},${y + CH / 2} ${x},${y + CH / 2}`;
    return (
      <g key={`${side}${k}`} className={`sx-card${on ? " on" : ""}`}>
        <path d={path} className={`sx-link${j.kind === "key" ? " key" : ""}${on ? " on" : ""}`} stroke={c} markerEnd="url(#sx-arrow)" onClick={() => setLink(j)} />
        <g transform={`translate(${x},${y})`} onClick={() => go(k)} role="button" aria-label={`Focus ${k}`}>
          <rect width={CW} height={CH} rx={7} stroke={on ? "#f5c542" : c} />
          <text x={10} y={16} className="sx-sch" fill={c}>{t?.schema ?? k.split(".")[0]}</text>
          <text x={10} y={33} className="sx-tn">{trim(t?.table ?? k, 28)}</text>
          <text x={10} y={50} className="sx-on">{key ? trim(`joins on ${j.on.join(", ")}`, 34) : "lineage only, no shared key"}</text>
          <text x={CW - 8} y={16} textAnchor="end" className="sx-n">{j.kind === "key" ? "key" : "lineage"}</text>
        </g>
      </g>
    );
  };

  const list = data.schemas.map((s) => ({
    s,
    rows: data.tables
      .filter((t) => t.schema === s && (!q || t.table.includes(q.toLowerCase())))
      .sort((a, b) => (counts.get(keyOf(b)) ?? 0) - (counts.get(keyOf(a)) ?? 0) || a.table.localeCompare(b.table)),
  }));
  const qs = questions(data.tables, data.joins);
  const crossSchema = reads.filter((j) => j.from.split(".")[0] !== cur.split(".")[0]).length;

  return (
    <div className="sx">
      <aside className="sx-left" aria-label="Pick a table">
        {qs.length > 0 && (
          <>
            <h3>Start from a question</h3>
            {qs.map((x) => (
              <button key={x.q} className={`sx-q${x.key === cur ? " on" : ""}`} onClick={() => go(x.key)}>{x.q}</button>
            ))}
          </>
        )}
        <h3>Or pick a table</h3>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${data.tables.length} tables`} aria-label="Search tables" />
        <div className="sx-list">
          {list.map(({ s, rows }) =>
            rows.length ? (
              <div key={s}>
                <b style={{ color: color(s) }}>{s}</b> <i>{rows.length} tables</i>
                {rows.map((t) => {
                  const k = keyOf(t);
                  return (
                    <button key={k} className={`sx-t${k === cur ? " on" : ""}`} onClick={() => go(k)}>
                      <span>{t.table}</span>
                      <i>{counts.get(k) ? `${counts.get(k)} links` : "no links"}</i>
                    </button>
                  );
                })}
              </div>
            ) : null,
          )}
        </div>
      </aside>

      <section className="sx-mid">
        <div className="sx-hdr">
          <h1>How tables connect</h1>
          <span className="st-pill g">{reads.length + builds.length} links on this table</span>
          <span className="st-pill">{data.tables.length} tables · {data.joins.length} links in {data.catalog}</span>
          {source}
        </div>
        <div className="sx-purpose">Pick a table. Left: tables it reads from. Right: tables built from it. Each line says which columns join them.</div>
        <div className="sx-crumb">
          {trail.map((k) => (
            <button key={k} onClick={() => go(k)}>{k.split(".").pop()}</button>
          ))}
          <span className="on">{cur.split(".").pop()}</span>
          <i>click a table to walk the next hop</i>
        </div>
        <div className="sx-graph">
          <ZoomPane label="Table joins" className="sx-zoom">
          <svg viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`${cur} and the tables it joins`}>
            <defs>
              <marker id="sx-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0,0 L8,4 L0,8z" fill="#c8cdd8" />
              </marker>
            </defs>
            <text x={20} y={26} className="sx-cap">READS FROM · {reads.length}</text>
            <text x={VW - 20 - CW} y={26} className="sx-cap">BUILDS · {builds.length}</text>
            {reads.slice(0, SIDE).map((j, i) => card(j, "l", ly(i)))}
            {builds.slice(0, SIDE).map((j, i) => card(j, "r", ry(i)))}
            {reads.length > SIDE && <text x={20} y={VH - 6} className="sx-more">+{reads.length - SIDE} more in the panel</text>}
            {builds.length > SIDE && <text x={VW - 20 - CW} y={VH - 6} className="sx-more">+{builds.length - SIDE} more in the panel</text>}
            {!reads.length && <text x={20} y={VH / 2} className="sx-more">Nothing recorded as feeding this table.</text>}
            {!builds.length && <text x={VW - 20 - CW} y={VH / 2} className="sx-more">Nothing recorded as built from it.</text>}
            {ft && (
              <g transform={`translate(${FX},${FY})`} className="sx-focus">
                <rect width={FW} height={FH} rx={9} />
                <text x={12} y={18} className="sx-sch" fill={color(ft.schema)}>{ft.schema} · focus</text>
                <text x={12} y={38} className="sx-ftn">{trim(ft.table, 24)}</text>
                {shownCols.map((c, i) => (
                  <text key={c.name} x={12} y={64 + i * 20} className={`sx-col${linkCols.has(c.name) ? " k" : ""}`}>{trim(c.name, 28)}</text>
                ))}
                <text x={12} y={FH - 12} className="sx-more">
                  {ft.total_columns > shownCols.length ? `+${ft.total_columns - shownCols.length} more · ` : ""}gold = in a link
                </text>
              </g>
            )}
          </svg>
          </ZoomPane>
        </div>
        <SampleRows table={cur} first={linkCols} live={live && data.mode === "live"} onLive={() => setLive(true)} />
        <div className="sx-path">
          <b>Find a path</b> from <span className="st-pill">{cur.split(".").pop()}</span> to
          <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Path target">
            <option value="">pick a table</option>
            {data.tables.filter((t) => counts.get(keyOf(t)) && keyOf(t) !== cur).map((t) => (
              <option key={keyOf(t)} value={keyOf(t)}>{keyOf(t)}</option>
            ))}
          </select>
          {target &&
            (path.length > 1 ? (
              <span className="sx-route">
                {path.map((k, i) => (
                  <span key={k}>
                    {i > 0 && <em> › {linkBetween(path[i - 1], k, data.joins)?.on[0] ?? "lineage"} › </em>}
                    <button onClick={() => go(k)}>{k.split(".").pop()}</button>
                  </span>
                ))}
                <i> {path.length - 1} hops</i>
              </span>
            ) : (
              <i>No chain of recorded links connects them.</i>
            ))}
        </div>
      </section>

      <aside className="sx-insp" aria-label="Selected link">
        {sel ? (
          <>
            <h3>Selected link</h3>
            <div className="sx-lt">{sel.from.split(".").pop()} <span>→</span> {sel.to.split(".").pop()}</div>
            <p>{sayLink(sel)}</p>
            <h3>Columns in common</h3>
            {shared(byKey.get(sel.from), byKey.get(sel.to)).map((c) => (
              <div className="sx-row" key={c.name}>
                <b className={sel.on.includes(c.name) ? "k" : ""}>{c.name}</b>
                <span>{c.type}</span>
              </div>
            ))}
            <h3>Query it</h3>
            <pre className="sx-sql">{joinSql(sel, data.catalog)}</pre>
            <h3>Next</h3>
            <button className="sx-next" onClick={() => go(sel.from === cur ? sel.to : sel.from)}>› Open {(sel.from === cur ? sel.to : sel.from).split(".").pop()} as the focus</button>
            {reads.length + builds.length > 2 * SIDE && (
              <>
                <h3>All links</h3>
                {[...reads, ...builds].map((j) => (
                  <button key={`${j.from}>${j.to}`} className="sx-next" onClick={() => setLink(j)}>
                    {j.from === cur ? `→ ${j.to.split(".").pop()}` : `← ${j.from.split(".").pop()}`}
                  </button>
                ))}
              </>
            )}
          </>
        ) : (
          <>
            <h3>No links recorded</h3>
            <p>Unity Catalog has no lineage for this table and no other table carries its key. Pick a table with links on the left.</p>
          </>
        )}
        <div className="sx-log">
          <b>Lineage agent:</b> {cur.split(".").pop()} has {reads.length} inputs and {builds.length} outputs
          {crossSchema ? `; ${crossSchema} input${crossSchema > 1 ? "s" : ""} from another schema` : ""}.
        </div>
      </aside>
    </div>
  );
}
