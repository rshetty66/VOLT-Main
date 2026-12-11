import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import {
  accountsHit,
  balanceColumns,
  eventMap,
  eventPath,
  filterRows,
  options,
  sankeyLayout,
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

export function useBankingData(): { data: BankingData | null; error: string } {
  const [data, setData] = useState<BankingData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([getJSON<Lineage>("/api/finance/lineage?limit=1000"), getJSON<Coverage>("/api/finance/coverage").catch(() => ({ rows: [] }))]).then(
      ([l, c]) => setData({ generated: l.generated, rows: toRows(l.flows, c.rows), stages: l.stages, gates: l.gates ?? [], outside: l.outside_lineage ?? 0, accounts: l.accounts_all ?? 0 }),
      (e) => setError(errText(e)),
    );
  }, []);
  return { data, error };
}

const PAL = ["#38bdf8", "#a78bfa", "#fb923c", "#4ade80", "#2dd4bf", "#94a3b8", "#f5c542", "#7c90e8"];
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const n0 = (v: number) => v.toLocaleString("en-US");
const pct = (v: number, t: number) => `${Math.round((v / (t || 1)) * 100)}%`;
export type BankingGo = (view: "events" | "accounting" | "fim", event: string) => void;

/** Source systems in a fixed colour order: biggest by journals first, over all rows, so filtering never recolours. */
export function sourceColours(rows: LineageRow[]): Map<string, string> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.src, (m.get(r.src) ?? 0) + r.journals);
  return new Map([...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s], i) => [s, PAL[i % PAL.length]]));
}

function Tiles({ items }: { items: [ReactNode, string, string][] }) {
  return (
    <div className="bv-kpis">
      {items.map(([v, l, c]) => (
        <span key={l} style={cvar(c)}>
          <b>{v}</b>
          {l}
        </span>
      ))}
    </div>
  );
}

function Page({ title, sub, error, children }: { title: string; sub: string; error: string; children: ReactNode }) {
  return (
    <div className="bv">
      <div className="bv-head">
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {error ? <div className="empty">Could not read the Databricks finance model: {error}</div> : children}
    </div>
  );
}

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

/** The "how it posts" chain for one event: source, event, rule, debit/credit, statement line. */
function PostingChain({ p, colour }: { p: EventPath; colour: string }) {
  const step = (label: string, value: string, c: string) => (
    <div className="bv-step" style={cvar(c)}>
      <b>{value}</b>
      <small>{label}</small>
    </div>
  );
  return (
    <div className="bv-chain">
      {step("Source", p.src, colour)}
      <i aria-hidden="true">↓</i>
      {step("Business event", p.event, "#f5c542")}
      <i aria-hidden="true">↓</i>
      {step("Posting rule", p.fpr, "#a78bfa")}
      <i aria-hidden="true">↓</i>
      <TAccount p={p} />
      <i aria-hidden="true">↓</i>
      {step("Statement line", p.fsLine, "#4ade80")}
    </div>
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
      <p className="bv-mut">{p.segments.map((s) => `${s.value} ${pct(s.journals, p.journals)}`).join(" · ")}</p>
    </>
  );
}

export function BusinessEventsView({ data, initial = "", onGo }: { data: BankingData; initial?: string; onGo?: BankingGo }) {
  const [f, setF] = useState<Filters>({});
  const [pick, setPick] = useState(initial);
  const colours = useMemo(() => sourceColours(data.rows), [data.rows]);
  const srcTotals = useMemo(() => [...colours.keys()].map((s) => [s, data.rows.filter((r) => r.src === s).reduce((t, r) => t + r.journals, 0)] as const), [colours, data.rows]);
  const rows = useMemo(() => filterRows(data.rows, f), [data.rows, f]);
  const groups = useMemo(() => eventMap(rows), [rows]);
  const cols = useMemo(() => balanceColumns(groups, 4), [groups]);
  const max = Math.max(1, ...groups.flatMap((g) => g.events.map((e) => e.journals)));
  const nEvents = groups.reduce((t, g) => t + g.events.length, 0);
  const cur = pick && rows.some((r) => r.event === pick) ? pick : groups[0]?.events[0]?.event ?? "";
  const p = cur ? eventPath(rows, cur, data.rows) : null;
  return (
    <>
      <div className="bv-filters" role="search" aria-label="Filters">
        <Select label="Segment" value={f.segment ?? ""} values={options(data.rows, "segment")} onChange={(v) => setF({ ...f, segment: v })} />
        <Select label="Product" value={f.product ?? ""} values={options(data.rows, "product")} onChange={(v) => setF({ ...f, product: v })} />
        <input className="bv-q" value={f.q ?? ""} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Search events…" aria-label="Search" />
        {srcTotals.map(([s, j]) => (
          <button key={s} className={`bv-chip${f.src === s ? " on" : ""}`} style={cvar(colours.get(s)!)} aria-pressed={f.src === s} onClick={() => setF({ ...f, src: f.src === s ? "" : s })}>
            <span />{s} · {n0(j)}
          </button>
        ))}
        {(f.src || f.segment || f.product || f.q) && <button className="bv-clear" onClick={() => setF({})}>Clear</button>}
      </div>
      <Tiles
        items={[
          [nEvents, "business events", "#f5c542"],
          [new Set(rows.map((r) => r.src)).size, "source systems", "#38bdf8"],
          [groups.length, "accounting lines", "#a78bfa"],
          [new Set(rows.map((r) => r.fpr)).size, "posting rules", "#2dd4bf"],
          [n0(rows.reduce((t, r) => t + r.journals, 0)), "journals", "#4ade80"],
        ]}
      />
      <div className="bv-body">
        <section className="bv-sec" aria-label="Event map">
          <h2>Event map <span>bar = journals · colour = source system · grouped by accounting line · every event named</span></h2>
          {!nEvents && <div className="empty">No events match the filters.</div>}
          <div className="bm-cols">
            {cols.map((c, i) => (
              <div key={i} className="bm-col">
                {c.map((g) => (
                  <div key={g.line} className="bm-grp">
                    <h3><span>{g.line}</span><em>{n0(g.journals)}</em></h3>
                    {g.events.map((e) => (
                      <button key={e.event} className={`bm-ev${e.event === cur ? " on" : ""}`} style={{ ...cvar(colours.get(e.src) ?? PAL[5]), ["--w" as string]: `${Math.max(4, (e.journals / max) * 100)}%` }} onClick={() => setPick(e.event)} aria-pressed={e.event === cur} title={`${e.event} · ${e.arc} · ${e.src}`}>
                        <span>{e.event}</span>
                        <em>{n0(e.journals)}</em>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
        <aside className="bv-sec bv-insp" aria-label="Selected event">
          {p && (
            <>
              <h2>Selected event</h2>
              <div className="bv-title">{p.event}</div>
              <p className="bv-mut">{n0(p.journals)} journals · {p.products} product{p.products === 1 ? "" : "s"} · {p.line}</p>
              <h2>How it posts</h2>
              <PostingChain p={p} colour={colours.get(p.src) ?? PAL[5]} />
              <h2>Journals by segment</h2>
              <SegmentBar p={p} />
              {onGo && (
                <>
                  <h2>Next</h2>
                  <button className="bv-next" onClick={() => onGo("accounting", p.event)}>→ Accounting events for {p.fpr}</button>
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

const SK_W = 900;
const SK_H = 600;
const SK_X = [0, 340, 650];
const SK_BAR = 8;
const SK_COL = ["#38bdf8", "#a78bfa", "#4ade80"];

/** The record-to-report sankey: business event → GL account → statement line. */
export function Sankey({ rows, n, pick, onPick }: { rows: LineageRow[]; n: number; pick: string; onPick: (event: string) => void }) {
  const { nodes, links } = useMemo(() => sankeyLayout(rows, n, SK_H - 4), [rows, n]);
  const lit = new Set(links.filter((l) => l.event === pick).flatMap((l) => [l.from, l.to]));
  const at = new Map(nodes.map((x) => [x.key, x]));
  const path = (x0: number, y0: number, x1: number, y1: number) => {
    const m = (x0 + x1) / 2;
    return `M${x0},${y0} C${m},${y0} ${m},${y1} ${x1},${y1}`;
  };
  return (
    <svg className="sk" viewBox={`0 -2 ${SK_W} ${SK_H}`} role="img" aria-label="Business event to GL account to statement line">
      {[false, true].map((on) =>
        links.filter((l) => (l.event === pick) === on).map((l, i) => {
          const s = at.get(l.from)!;
          const t = at.get(l.to)!;
          return (
            <path key={`${on}${i}`} d={path(SK_X[s.col] + SK_BAR, l.sy, SK_X[t.col], l.ty)} fill="none" stroke={on ? "#f5c542" : SK_COL[s.col]} strokeOpacity={on ? 0.75 : 0.16} strokeWidth={Math.max(0.8, l.w)} onClick={() => onPick(l.event)}>
              <title>{`${l.event}: ${s.label} → ${t.label} · ${n0(l.value)} journals`}</title>
            </path>
          );
        }),
      )}
      {nodes.map((x) => {
        const on = lit.has(x.key);
        const clickable = x.col === 0;
        return (
          <g key={x.key} className={`sk-n${on ? " on" : ""}${clickable ? " ev" : ""}`} onClick={clickable ? () => onPick(x.label) : undefined}>
            <rect x={SK_X[x.col]} y={x.y} width={SK_BAR} height={Math.max(1, x.h)} rx={2} fill={on ? "#f5c542" : SK_COL[x.col]} />
            <text x={SK_X[x.col] + SK_BAR + 6} y={x.y + x.h / 2} dominantBaseline="middle">
              {x.label.length > 44 ? `${x.label.slice(0, 43)}…` : x.label} <tspan className="sk-v">{n0(x.value)}</tspan>
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function AccountingEventsView({ data, initial = "", onGo }: { data: BankingData; initial?: string; onGo?: BankingGo }) {
  const [domain, setDomain] = useState("");
  const [more, setMore] = useState(false);
  const [pick, setPick] = useState(initial);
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
  const n = more ? Math.min(events.length, 24) : Math.min(events.length, 12);
  const shown = events.slice(0, n);
  const cur = shown.includes(pick) ? pick : events.includes(pick) ? pick : shown[0] ?? "";
  // The selected event always shows, even when it came from another page and is not in the top n.
  const keep = new Set([...shown, cur]);
  const sankRows = rows.filter((r) => keep.has(r.event));
  const p = cur ? eventPath(rows, cur, data.rows) : null;
  return (
    <>
      <div className="bv-filters" role="group" aria-label="Process domain">
        <span className="bv-lab">Process domain</span>
        {domains.map(([d, j]) => (
          <button key={d} className={`bv-chip${domain === d ? " on" : ""}`} style={cvar("#f5c542")} aria-pressed={domain === d} onClick={() => setDomain(domain === d ? "" : d)}>
            {d} · {n0(j)}
          </button>
        ))}
      </div>
      <Tiles
        items={[
          [new Set(rows.map((r) => r.fpr)).size, "posting rules", "#f5c542"],
          [events.length, "business events", "#38bdf8"],
          [data.accounts ? `${accountsHit(rows)} of ${data.accounts}` : accountsHit(rows), "GL accounts hit", "#a78bfa"],
          [new Set(rows.map((r) => r.fs_line)).size, "statement lines", "#4ade80"],
          [n0(rows.reduce((t, r) => t + r.journals, 0)), "journals", "#2dd4bf"],
        ]}
      />
      <div className="bv-body">
        <section className="bv-sec" aria-label="Record to report">
          <h2>
            Record to report: top {n} events → GL accounts → statement lines
            <span>
              {events.length > 12 && <button className="bv-more" onClick={() => setMore(!more)}>{more ? "show top 12" : `+${events.length - 12} smaller events · show more`}</button>}
              click an event to light its path
            </span>
          </h2>
          <div className="sk-heads"><span>Business event</span><span>GL account</span><span>Statement line</span></div>
          <Sankey rows={sankRows} n={keep.size} pick={cur} onPick={setPick} />
        </section>
        <aside className="bv-sec bv-insp" aria-label="Selected event">
          {p && (
            <>
              <h2>Selected event</h2>
              <div className="bv-title">{p.event}</div>
              <p className="bv-mut">{p.fpr} · {n0(p.journals)} journals · {p.domain}</p>
              <h2>Posting (T-account)</h2>
              <TAccount p={p} />
              <h2>Lands on</h2>
              {p.landsOn.slice(0, 5).map((x) => <p key={x.value} className="bv-kv"><span>{x.value}</span><b>{n0(x.journals)}</b></p>)}
              <h2>Segments</h2>
              <SegmentBar p={p} />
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

const SUBS = {
  events: ["Business events", "Every event the bank's systems raise, sized by the journals it creates, grouped by accounting line. Click an event to see how it posts."],
  accounting: ["Accounting events", "How each business event posts: the GL accounts it hits and the statement line it lands on. Band width = journals."],
} as const;

/** One Banking page over the Databricks lineage rows. */
export function BankingEvents({ page, initial, onGo }: { page: keyof typeof SUBS; initial?: string; onGo?: BankingGo }) {
  const { data, error } = useBankingData();
  const [title, sub] = SUBS[page];
  return (
    <Page title={title} sub={sub} error={error}>
      {!data ? (
        <div className="skeleton" style={{ height: 300 }} />
      ) : page === "events" ? (
        <BusinessEventsView data={data} initial={initial} onGo={onGo} />
      ) : (
        <AccountingEventsView data={data} initial={initial} onGo={onGo} />
      )}
    </Page>
  );
}
