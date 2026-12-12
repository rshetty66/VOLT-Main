import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { getJSON } from "../api";
import { friendlyError, type FriendlyError } from "../netGuard";
import { ErrorState, Skeleton } from "./PageState";
import { LiveRows } from "./LiveRows";
import { ZoomPane } from "./ZoomPane";
import {
  accountsHit,
  balanceColumns,
  eventMap,
  eventPath,
  filterRows,
  options,
  rulesCarrying,
  sankeyLayout,
  topShare,
  wrapLabel,
  type EventPath,
  type Filters,
  type LineageRow,
} from "../../shared/bankingEvents";
import type { Flow } from "./FimTrace";
import { sourceLabel } from "./FimWorkbench";

/**
 * Banking > Business events and Accounting events (wireframes v19, Rakesh 2026-12-10: "more visual, I cannot see
 * half"). Business events: every event named, as bars grouped by accounting line, colour = source system. Accounting
 * events: business event -> GL account -> statement line as a sankey, band width = journals. Both with an inspector
 * that shows how the selected event posts. Every value is a Databricks lineage row (/api/finance/lineage).
 */
type Gate = { gate: string; status: string };
interface Lineage {
  generated: string;
  flows: Flow[];
  stages: { key: string; label: string }[] | null;
  gates?: Gate[];
  outside_lineage?: number;
  accounts_all?: number;
}
interface Coverage {
  rows: { product: string; group: string; lob: string }[];
}
export interface BankingData {
  generated: string;
  rows: LineageRow[];
  stages: { key: string; label: string }[] | null;
  gates: Gate[];
  outside: number;
  accounts: number;
}

/** Lineage rows with source systems named by what they do and products by their group. */
export function toRows(flows: Flow[], coverage: Coverage["rows"]): LineageRow[] {
  const prod = new Map(coverage.map((r) => [r.product, r]));
  return flows.map((x) => ({
    src: sourceLabel(x.src),
    arc: x.arc,
    event: x.event,
    fpr: x.fpr,
    dr: x.rule_dr,
    cr: x.rule_cr,
    domain: x.domain,
    line: x.line,
    account: x.account,
    account_name: x.account_name,
    fs_line: x.fs_line,
    segment: x.segment,
    product: prod.get(x.product)?.group ?? "Unassigned",
    lob: prod.get(x.product)?.lob ?? "Unassigned",
    journals: x.journals,
  }));
}

export function useBankingData(): { data: BankingData | null; error: FriendlyError | null; retry: () => void } {
  const [data, setData] = useState<BankingData | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  const load = useCallback(() => {
    setError(null);
    setData(null);
    Promise.all([getJSON<Lineage>("/api/finance/lineage?limit=5000"), getJSON<Coverage>("/api/finance/coverage").catch(() => ({ rows: [] }))]).then(
      ([l, c]) => setData({ generated: l.generated, rows: toRows(l.flows, c.rows), stages: l.stages, gates: l.gates ?? [], outside: l.outside_lineage ?? 0, accounts: l.accounts_all ?? 0 }),
      (e) => setError(friendlyError(e, "Sign in to see the bank's events.")),
    );
  }, []);
  useEffect(load, [load]);
  return { data, error, retry: load };
}

const PAL = ["#38bdf8", "#a78bfa", "#fb923c", "#4ade80", "#2dd4bf", "#94a3b8", "#f5c542", "#7c90e8"];
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const pct = (v: number, t: number) => `${Math.round((v / (t || 1)) * 100)}%`;
export type BankingGo = (view: "events" | "accounting" | "fim", event: string) => void;

/** Source systems in a fixed colour order: biggest by journals first, over all rows, so filtering never recolours. */
export function sourceColours(rows: LineageRow[]): Map<string, string> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.src, (m.get(r.src) ?? 0) + r.journals);
  return new Map([...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s], i) => [s, PAL[i % PAL.length]]));
}

/** KPI tiles: label, figure, and the "so what" line or chip under it (board-ready spec principle 4). */
function Tiles({ items }: { items: [string, ReactNode, ReactNode][] }) {
  return (
    <section className="bd-kpis bv-kpi5" aria-label="Key figures">
      {items.map(([l, v, so]) => (
        <div key={l} className="bd-kpi">
          <small>{l}</small>
          <b className="bd-num">{v}</b>
          {typeof so === "string" ? <p>{so}</p> : so}
        </div>
      ))}
    </section>
  );
}

export function Headline({ page, text, asOf }: { page: string; text: string; asOf?: string }) {
  return (
    <header className="bd-head">
      <p className="bd-eyebrow">Banking · {page}{asOf ? ` · data as of ${asOf}` : ""}</p>
      <h1 className="bd-headline">{text}</h1>
    </header>
  );
}

const OutsideChip = ({ n }: { n: number }) =>
  n ? <span className="bd-chip bad"><i aria-hidden="true">!</i>{n === 1 ? "A journal has" : "Journals have"} no posting rule</span> : <span className="bd-chip ok"><i aria-hidden="true">✓</i>Every journal traces to a rule</span>;

function Select({ label, value, values, onChange }: { label: string; value: string; values: string[]; onChange: (v: string) => void }) {
  return (
    <label className="bv-sel">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        <option value="">All</option>
        {values.map((v) => <option key={v}>{v}</option>)}
      </select>
    </label>
  );
}

function TAccount({ p }: { p: EventPath }) {
  return (
    <div className="bv-t">
      <div><small>Debit</small><b>{p.dr}</b><span>{p.drName}</span></div>
      <div><small>Credit</small><b>{p.cr}</b><span>{p.crName}</span></div>
    </div>
  );
}

function SegmentBar({ p }: { p: EventPath }) {
  const segPal = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#7c90e8", "#94a3b8"];
  return (
    <>
      <div className="bv-segbar" aria-hidden="true">
        {p.segments.map((s, i) => <span key={s.value} style={{ flex: s.journals, background: segPal[i % segPal.length] }} />)}
      </div>
      <p className="bv-mut">{p.segments.map((s) => `${s.value} ${pct(s.journals, p.journals)}`).join(" · ")} of activity</p>
    </>
  );
}

/** Event map columns: four on a wide screen, three below 1400px so labels keep room at 12px. */
export function useColumns(): number {
  const pick = () => (typeof window !== "undefined" && window.innerWidth < 1400 ? 3 : 4);
  const [n, setN] = useState(pick);
  useEffect(() => {
    const on = () => setN(pick());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return n;
}

export function BusinessEventsView({ data, initial = "", onGo }: { data: BankingData; initial?: string; onGo?: BankingGo }) {
  const [f, setF] = useState<Filters>({});
  const [pick, setPick] = useState(initial);
  const [view, setView] = useState<"map" | "rows">("map");
  const colours = useMemo(() => sourceColours(data.rows), [data.rows]);
  const srcs = useMemo(() => [...colours.keys()], [colours]);
  const rows = useMemo(() => filterRows(data.rows, f), [data.rows, f]);
  const groups = useMemo(() => eventMap(rows), [rows]);
  const nCols = useColumns();
  const cols = useMemo(() => balanceColumns(groups, nCols), [groups, nCols]);
  const max = Math.max(1, ...groups.flatMap((g) => g.events.map((e) => e.journals)));
  const nEvents = groups.reduce((t, g) => t + g.events.length, 0);
  const usedBy = (event: string) => [...new Set(rows.filter((r) => r.event === event).map((r) => r.product))].filter((x) => x !== "Unassigned").sort();
  const cur = pick && rows.some((r) => r.event === pick) ? pick : groups[0]?.events[0]?.event ?? "";
  const p = cur ? eventPath(rows, cur, data.rows) : null;
  const journals = rows.reduce((t, r) => t + r.journals, 0);
  const nSrc = new Set(rows.map((r) => r.src)).size;
  const topEv = topShare(rows, "event");
  const topSrc = topShare(rows, "src");
  const topLine = topShare(rows, "line");
  const nRules = new Set(rows.map((r) => r.fpr)).size;
  return (
    <>
      <Headline page="Business events" asOf={data.generated} text={nEvents ? `${topSrc.value} raises ${pct(topSrc.journals, journals)} of the bank's accounting activity; ${topEv.value} is the busiest business event, on the ${topLine.value} line.` : "No business events match these filters."} />
      <div className="bv-filters" role="search" aria-label="Filters">
        <Select label="Segment" value={f.segment ?? ""} values={options(data.rows, "segment")} onChange={(v) => setF({ ...f, segment: v })} />
        <Select label="Product" value={f.product ?? ""} values={options(data.rows, "product")} onChange={(v) => setF({ ...f, product: v })} />
        <input className="bv-q" value={f.q ?? ""} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Search events…" aria-label="Search" />
        {srcs.map((s) => (
          <button key={s} className={`bv-chip${f.src === s ? " on" : ""}`} style={cvar(colours.get(s)!)} aria-pressed={f.src === s} onClick={() => setF({ ...f, src: f.src === s ? "" : s })}>
            <span />{s}
          </button>
        ))}
        {(f.src || f.segment || f.product || f.q) && <button className="bv-clear" onClick={() => setF({})}>Clear</button>}
      </div>
      <Tiles
        items={[
          ["Source systems", nSrc, nSrc ? `${topSrc.value} raises ${pct(topSrc.journals, journals)} of activity` : ""],
          ["Accounting lines", groups.length, groups.length ? `${topLine.value} carries ${pct(topLine.journals, journals)} of activity` : ""],
          ["Posting rules", nRules, nRules ? `${rulesCarrying(rows)} of ${nRules} rules carry 80% of activity` : ""],
          ["Lineage", data.outside ? "Break" : "Complete", <OutsideChip n={data.outside} />],
        ]}
      />
      <div className="bv-body">
        <section className="bv-sec" aria-label="Event map">
          <div className="bv-sec-hd">
            <div className="bd-tabs" role="tablist" aria-label="Map or rows">
              <button role="tab" aria-selected={view === "map"} className={view === "map" ? "on" : ""} onClick={() => setView("map")}>Event map</button>
              <button role="tab" aria-selected={view === "rows"} className={view === "rows" ? "on" : ""} onClick={() => setView("rows")} disabled={!p}>Rows behind {p ? `"${p.event}"` : "the event"}</button>
            </div>
            <span className="bv-cap">{view === "map" ? "grouped by accounting line · bar length = activity · dot colour = source system" : "live from Databricks"}</span>
          </div>
          {view === "rows" && p ? (
            <LiveRows key={p.arc} label={`rows for ${p.event}`} q={{ hop: "arc", value: p.arc, prefer: "journal" }} />
          ) : (
          <ZoomPane label="Event map" className="bv-zoom">
          {!nEvents && <div className="bd-empty"><b>No events match these filters.</b><p>Clear a filter or search for another event name.</p></div>}
          <div className="bm-cols" style={{ ["--cols" as string]: nCols }}>
            {cols.map((c, i) => (
              <div key={i} className="bm-col">
                {c.map((g) => (
                  <div key={g.line} className="bm-grp">
                    <h3><span>{g.line}</span></h3>
                    {g.events.map((e) => (
                      <button key={e.event} className={`bm-ev${e.event === cur ? " on" : ""}`} style={{ ...cvar(colours.get(e.src) ?? PAL[5]), ["--w" as string]: `${Math.max(4, (e.journals / max) * 100)}%` }} onClick={() => setPick(e.event)} aria-pressed={e.event === cur} title={`${e.event} · source: ${e.src}`}>
                        <span>{e.event}</span>
                        <i aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
          </ZoomPane>
          )}
        </section>
        <aside className="bv-sec bv-insp" aria-label="Selected event">
          {p && (
            <>
              <h2>Selected event</h2>
              <div className="bv-title">{p.event}</div>
              <p className="bv-mut">{p.line} · {p.domain}</p>
              <h2>Raised by</h2>
              <p className="bv-kv"><span><i className="bv-dot" style={cvar(colours.get(p.src) ?? PAL[5])} aria-hidden="true" />{p.src}</span></p>
              <h2>Products using it</h2>
              <ul className="bv-list">{usedBy(p.event).map((x) => <li key={x}>{x}</li>)}</ul>
              <h2>Activity by segment</h2>
              <SegmentBar p={p} />
              <button className="bv-next" onClick={() => setView("rows")}>→ See the rows behind this event</button>
              {onGo && (
                <>
                  <h2>Next</h2>
                  <button className="bv-next" onClick={() => onGo("accounting", p.event)}>→ How it posts: Accounting events</button>
                  <button className="bv-next" onClick={() => onGo("fim", p.event)}>→ Trace in Data lineage</button>
                </>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  );
}

const SK_COL = ["#38bdf8", "#a78bfa", "#4ade80"];
const SK_BAR = 8;
const PX_PER_CHAR = 6.8;
const LINE_H = 14;

/** The record-to-report sankey: business event → GL account → statement line. Drawn at the container's own width so
 * chart labels stay 12px; labels wrap instead of being cut; the selected event's path is lit, the rest dimmed to 20%. */
export function Sankey({ rows, n, pick, onPick }: { rows: LineageRow[]; n: number; pick: string; onPick: (event: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(860);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setW(Math.max(620, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const X = [Math.round(W * 0.25), Math.round(W * 0.47), Math.round(W * 0.79)];
  // Room per label line, less the figure that follows the last line.
  const chars = [Math.floor((X[0] - 10) / PX_PER_CHAR), Math.floor((X[2] - X[1] - SK_BAR - 18) / PX_PER_CHAR), Math.floor((W - X[2] - SK_BAR - 12) / PX_PER_CHAR)];
  const probe = useMemo(() => sankeyLayout(rows, n, 600), [rows, n]);
  // Tall enough that every node has room for its wrapped label: no two labels overlap.
  const need = Math.max(...[0, 1, 2].map((c) => probe.nodes.filter((x) => x.col === c).reduce((t, x) => t + wrapLabel(x.label, chars[c]).length * LINE_H + 12, 0)));
  const H = Math.max(560, Math.round(need * 1.35));
  const { nodes, links } = useMemo(() => sankeyLayout(rows, n, H - 4, 8), [rows, n, H]);
  const lit = new Set(links.filter((l) => l.event === pick).flatMap((l) => [l.from, l.to]));
  const at = new Map(nodes.map((x) => [x.key, x]));
  const path = (x0: number, y0: number, x1: number, y1: number) => {
    const m = (x0 + x1) / 2;
    return `M${x0},${y0} C${m},${y0} ${m},${y1} ${x1},${y1}`;
  };
  return (
    <div ref={box} className="sk-box">
      <svg className="sk" width={W} height={H} viewBox={`0 -2 ${W} ${H}`} role="group" aria-label="Business event to GL account to statement line">
        {[false, true].map((on) =>
          links.filter((l) => (l.event === pick) === on).map((l, i) => {
            const s = at.get(l.from)!;
            const t = at.get(l.to)!;
            return (
              <path key={`${on}${i}`} d={path(X[s.col] + SK_BAR, l.sy, X[t.col], l.ty)} fill="none" stroke={on ? "#f5c542" : SK_COL[s.col]} strokeOpacity={on ? 0.85 : pick ? 0.2 : 0.35} strokeWidth={Math.max(0.8, l.w)} onClick={() => onPick(l.event)}>
                <title>{`${l.event}: ${s.label} → ${t.label}`}</title>
              </path>
            );
          }),
        )}
        {nodes.map((x) => {
          const on = lit.has(x.key);
          const clickable = x.col === 0;
          const lines = wrapLabel(x.label, chars[x.col]);
          const left = x.col === 0;
          const tx = left ? X[0] - 6 : X[x.col] + SK_BAR + 6;
          const y0 = x.y + x.h / 2 - ((lines.length - 1) * LINE_H) / 2;
          return (
            <g key={x.key} className={`sk-n${on ? " on" : pick ? " dim" : ""}${clickable ? " ev" : ""}`} onClick={clickable ? () => onPick(x.label) : undefined} role={clickable ? "button" : undefined} tabIndex={clickable ? 0 : undefined} aria-label={clickable ? x.label : undefined} onKeyDown={clickable ? (e) => (e.key === "Enter" || e.key === " ") && onPick(x.label) : undefined}>
              <rect x={X[x.col]} y={x.y} width={SK_BAR} height={Math.max(1, x.h)} rx={2} fill={on ? "#f5c542" : SK_COL[x.col]} />
              {x.col === 1 && <rect className="sk-lbg" x={tx - 3} y={y0 - LINE_H / 2 - 2} width={Math.max(...lines.map((l) => l.length)) * PX_PER_CHAR + 6} height={lines.length * LINE_H + 4} rx={3} />}
              <text x={tx} y={y0} dominantBaseline="middle" textAnchor={left ? "end" : "start"}>
                {lines.map((ln, i) => (
                  <tspan key={i} x={tx} dy={i ? LINE_H : 0}>
                    {ln}
                  </tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function AccountingEventsView({ data, initial = "", onGo }: { data: BankingData; initial?: string; onGo?: BankingGo }) {
  const [domain, setDomain] = useState("");
  const [more, setMore] = useState(false);
  const [pick, setPick] = useState(initial);
  const [view, setView] = useState<"flow" | "rows">("flow");
  const domains = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of data.rows) m.set(r.domain, (m.get(r.domain) ?? 0) + r.journals);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [data.rows]);
  const rows = useMemo(() => (domain ? data.rows.filter((r) => r.domain === domain) : data.rows), [data.rows, domain]);
  const events = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.event, (m.get(r.event) ?? 0) + r.journals);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([e]) => e);
  }, [rows]);
  const n = more ? events.length : Math.min(events.length, 12);
  const shown = events.slice(0, n);
  const cur = shown.includes(pick) ? pick : events.includes(pick) ? pick : shown[0] ?? "";
  // The selected event always shows, even when it came from another page and is not in the top n.
  const keep = new Set([...shown, cur]);
  const sankRows = rows.filter((r) => keep.has(r.event));
  const p = cur ? eventPath(rows, cur, data.rows) : null;
  const journals = rows.reduce((t, r) => t + r.journals, 0);
  const nRules = new Set(rows.map((r) => r.fpr)).size;
  const hit = accountsHit(rows);
  const nLines = new Set(rows.map((r) => r.fs_line)).size;
  const topLine = topShare(rows, "fs_line");
  return (
    <>
      <Headline page="Accounting events" asOf={data.generated} text={nRules ? `${nRules} posting rules land on ${hit}${data.accounts ? ` of ${data.accounts}` : ""} GL accounts; ${topLine.value} takes the largest share of activity (${pct(topLine.journals, journals)}).` : "No posting rules match this domain."} />
      <div className="bv-filters" role="group" aria-label="Process domain">
        <span className="bv-lab">Process domain</span>
        {domains.map(([d]) => (
          <button key={d} className={`bv-chip${domain === d ? " on" : ""}`} style={cvar("#f5c542")} aria-pressed={domain === d} onClick={() => setDomain(domain === d ? "" : d)}>
            {d}
          </button>
        ))}
      </div>
      <Tiles
        items={[
          ["Posting rules", nRules, nRules ? `${rulesCarrying(rows)} of ${nRules} carry 80% of activity` : ""],
          ["GL accounts hit", data.accounts ? <>{hit}<span>/{data.accounts}</span></> : hit, data.accounts ? `${pct(hit, data.accounts)} of the chart of accounts` : "in the chart of accounts"],
          ["Statement lines", nLines, nLines ? `${topLine.value} takes ${pct(topLine.journals, journals)} of activity` : ""],
          ["Lineage", data.outside ? "Break" : "Complete", <OutsideChip n={data.outside} />],
        ]}
      />
      <div className="bv-body">
        <section className="bv-sec" aria-label="Record to report">
          <div className="bv-sec-hd">
            <div className="bd-tabs" role="tablist" aria-label="Flow or rows">
              <button role="tab" aria-selected={view === "flow"} className={view === "flow" ? "on" : ""} onClick={() => setView("flow")}>Event → GL account → statement line</button>
              <button role="tab" aria-selected={view === "rows"} className={view === "rows" ? "on" : ""} onClick={() => setView("rows")} disabled={!p}>Journal rows for {p?.fpr ?? "the rule"}</button>
            </div>
            <span className="bv-cap">{view === "flow" ? `${more ? "all events" : "largest 12 events"} · click an event to light its path` : "live from Databricks"}</span>
          </div>
          {view === "rows" && p ? (
            <LiveRows key={p.fpr} label={`journal rows for rule ${p.fpr}`} q={{ hop: "fpr", value: p.fpr, prefer: "journal" }} />
          ) : (
          <>
          <div className="sk-heads"><span>Business event</span><span>GL account</span><span>Statement line</span></div>
          <ZoomPane label="Business event to GL account to statement line" className="sk-zoom">
            <Sankey rows={sankRows} n={keep.size} pick={cur} onPick={setPick} />
          </ZoomPane>
          {events.length > 12 && (
            <button className="sk-more" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? "Show the largest 12 events only" : "Show all events"}
            </button>
          )}
          </>
          )}
        </section>
        <aside className="bv-sec bv-insp" aria-label="Selected event">
          {p && (
            <>
              <h2>Selected event</h2>
              <div className="bv-title">{p.event}</div>
              <p className="bv-mut">{p.fpr} · {p.domain}</p>
              <h2>Posting (T-account)</h2>
              <TAccount p={p} />
              <h2>Lands on</h2>
              {p.landsOn.slice(0, 5).map((x) => <p key={x.value} className="bv-kv"><span>{x.value}</span><b>{pct(x.journals, p.journals)}</b></p>)}
              <h2>Segments</h2>
              <SegmentBar p={p} />
              <button className="bv-next" onClick={() => setView("rows")}>→ See the journal rows for {p.fpr}</button>
              <h2>Multi-GAAP</h2>
              <p className="bv-mut">IFRS is the primary ledger; a GAAP difference posts to a difference ledger per rule.</p>
              {onGo && (
                <>
                  <h2>Next</h2>
                  <button className="bv-next" onClick={() => onGo("fim", p.event)}>→ Trace these journals in Data lineage</button>
                </>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  );
}

/** One Banking page over the Databricks lineage rows. */
export function BankingEvents({ page, initial, onGo }: { page: "events" | "accounting"; initial?: string; onGo?: BankingGo }) {
  const { data, error, retry } = useBankingData();
  if (error) return <ErrorState error={error} onRetry={retry} who="Every signed-in role can see the bank's events. Ask your VOLT admin for an account." />;
  if (!data) return <Skeleton blocks={[5, 2]} label="Reading the bank's events from Databricks" />;
  return (
    <div className="bd bv">
      {page === "events" ? <BusinessEventsView data={data} initial={initial} onGo={onGo} /> : <AccountingEventsView data={data} initial={initial} onGo={onGo} />}
    </div>
  );
}
