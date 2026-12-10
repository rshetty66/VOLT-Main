import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import {
  accountsHit,
  businessEvents,
  filterRows,
  lineageStages,
  options,
  postingRules,
  stageNodes,
  type Filters,
  type LineageRow,
  type RowKey,
} from "../../shared/bankingEvents";
import type { Flow } from "./FimTrace";
import { sourceLabel } from "./FimWorkbench";

/**
 * Banking > Business events, Accounting events and the FIM & lineage flow (wireframes v8, approved by Rakesh
 * 2026-12-10). One layout on every page: title, one filter bar, a few tiles that follow the filters, one table or
 * flow, and an inspector. Every value is a Databricks lineage row (/api/finance/lineage).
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

const PAL = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#fb923c", "#4ade80", "#7c90e8", "#94a3b8"];
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const n0 = (v: number) => v.toLocaleString("en-US");
const SHOWN = 26;

function FilterBar({ rows, fields, f, setF, count }: { rows: LineageRow[]; fields: [RowKey, string][]; f: Filters; setF: (f: Filters) => void; count: string }) {
  return (
    <div className="bk-filters" role="search" aria-label="Filters">
      {fields.map(([k, label]) => (
        <label key={k}>
          {label}
          <select value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-label={label}>
            <option value="">All</option>
            {options(rows, k).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      ))}
      <label>
        Search
        <input value={f.q ?? ""} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="event, code, account…" aria-label="Search" />
      </label>
      <span className="bk-count">{count}</span>
      <button className="bk-clear" onClick={() => setF({})}>Clear filters</button>
    </div>
  );
}

function Tiles({ items }: { items: [ReactNode, string, string][] }) {
  return (
    <div className="bk-kpis">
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
    <div className="bk">
      <div className="bk-head">
        <div className="bk-crumb">Industry solutions › Banking › {title}</div>
        <h1>{title}</h1>
        <div className="bk-sub">{sub}</div>
      </div>
      {error ? <div className="empty">Could not read the Databricks finance model: {error}</div> : children}
    </div>
  );
}

function Field({ k, children }: { k: string; children: ReactNode }) {
  return (
    <>
      <div className="bk-k">{k}</div>
      <div className="bk-v">{children}</div>
    </>
  );
}

export function BusinessEventsView({ data }: { data: BankingData }) {
  const [f, setF] = useState<Filters>({});
  const [pick, setPick] = useState("");
  const rows = useMemo(() => filterRows(data.rows, f), [data.rows, f]);
  const events = useMemo(() => businessEvents(rows), [rows]);
  const all = useMemo(() => new Set(data.rows.map((r) => r.event)).size, [data.rows]);
  const cur = events.find((e) => e.event === pick) ?? events[0];
  const max = events[0]?.journals || 1;
  const passed = data.gates.filter((g) => g.status === "PASS").length;
  return (
    <>
      <FilterBar rows={data.rows} f={f} setF={setF} count={`${events.length} of ${all} events`} fields={[["src", "Source system"], ["domain", "Process domain"], ["lob", "Line of business"], ["product", "Product"], ["segment", "Segment"]]} />
      <Tiles
        items={[
          [events.length, "business events", PAL[0]],
          [new Set(rows.map((r) => r.src)).size, "source systems", PAL[1]],
          [new Set(rows.map((r) => r.product)).size, "products", PAL[2]],
          [n0(rows.reduce((t, r) => t + r.journals, 0)), "journals raised", PAL[4]],
          [data.gates.length ? `${passed}/${data.gates.length}` : "n/a", "event controls pass", PAL[5]],
        ]}
      />
      <div className="bk-body">
        <section className="bk-sec">
          <h2>Events (click a row)</h2>
          <table className="bk-table">
            <thead>
              <tr><th>Business event</th><th>Code</th><th>Raised by</th><th>Process domain</th><th className="r">Products</th><th className="r">Journals</th><th /></tr>
            </thead>
            <tbody>
              {events.slice(0, SHOWN).map((e, i) => (
                <tr key={e.event} className={e === cur ? "sel" : ""} onClick={() => setPick(e.event)}>
                  <td>{e.event}</td>
                  <td className="m">{e.arc}</td>
                  <td>{e.sources.map((s) => <span key={s} className="bk-chip" style={cvar(PAL[0])}>{s}</span>)}</td>
                  <td className="m">{e.domain}</td>
                  <td className="r m">{e.products.length}</td>
                  <td className="r">{n0(e.journals)}</td>
                  <td className="bk-barc"><div className="bk-bar" style={{ ...cvar(PAL[i % 8]), width: Math.max(3, (78 * e.journals) / max) }} /></td>
                </tr>
              ))}
              {events.length > SHOWN && <tr><td className="m" colSpan={7}>+ {events.length - SHOWN} more (narrow with the filters)</td></tr>}
            </tbody>
          </table>
          {!events.length && <div className="empty">No events match the filters.</div>}
        </section>
        <aside className="bk-sec bk-insp" aria-label="Selected event">
          {cur && (
            <>
              <h2>Selected event</h2>
              <div className="bk-t">{cur.event}</div>
              <Field k="Code">{cur.arc}</Field>
              <Field k="Raised by">{cur.sources.join(", ")}</Field>
              <Field k="Products">{cur.products.join(", ")}</Field>
              <Field k="Posts through">{cur.rules.join(", ")}</Field>
              <Field k="Journals">{n0(cur.journals)}</Field>
              {data.gates.length > 0 && (
                <Field k="Event controls">
                  {data.gates.map((g) => (
                    <div key={g.gate} className="bk-gate"><span className={g.status === "PASS" ? "ok" : "warn"}>●</span> {g.gate}</div>
                  ))}
                </Field>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  );
}

export function AccountingEventsView({ data }: { data: BankingData }) {
  const [f, setF] = useState<Filters>({});
  const [pick, setPick] = useState("");
  const rows = useMemo(() => filterRows(data.rows, f), [data.rows, f]);
  const rules = useMemo(() => postingRules(rows), [rows]);
  const all = useMemo(() => new Set(data.rows.map((r) => r.fpr)).size, [data.rows]);
  const cur = rules.find((r) => r.fpr === pick) ?? rules[0];
  const hit = accountsHit(rows);
  return (
    <>
      <FilterBar rows={data.rows} f={f} setF={setF} count={`${rules.length} of ${all} rules`} fields={[["domain", "Process domain"], ["event", "Business event"], ["account_name", "GL account"], ["fs_line", "Statement line"], ["src", "Source system"]]} />
      <Tiles
        items={[
          [rules.length, "posting rules", PAL[3]],
          [new Set(rows.map((r) => r.event)).size, "business events", PAL[0]],
          [data.accounts ? `${hit} of ${data.accounts}` : hit, "GL accounts hit", PAL[4]],
          [new Set(rows.map((r) => r.fs_line)).size, "statement lines", PAL[5]],
          [n0(rows.reduce((t, r) => t + r.journals, 0)), "journals posted", PAL[2]],
        ]}
      />
      <div className="bk-body">
        <section className="bk-sec">
          <h2>Posting rules (click a row)</h2>
          <table className="bk-table">
            <thead>
              <tr><th>Rule</th><th>Business event</th><th>Debit</th><th>Credit</th><th>Account name</th><th>Statement line</th><th className="r">Journals</th></tr>
            </thead>
            <tbody>
              {rules.slice(0, SHOWN).map((r) => (
                <tr key={r.fpr} className={r === cur ? "sel" : ""} onClick={() => setPick(r.fpr)}>
                  <td className="code">{r.fpr}</td>
                  <td>{r.event}</td>
                  <td className="m">{r.dr}</td>
                  <td className="m">{r.cr}</td>
                  <td>{r.account_name}</td>
                  <td className="m">{r.fs_line}</td>
                  <td className="r">{n0(r.journals)}</td>
                </tr>
              ))}
              {rules.length > SHOWN && <tr><td className="m" colSpan={7}>+ {rules.length - SHOWN} more (narrow with the filters)</td></tr>}
            </tbody>
          </table>
          {!rules.length && <div className="empty">No posting rules match the filters.</div>}
        </section>
        <aside className="bk-sec bk-insp" aria-label="Selected rule">
          {cur && (
            <>
              <h2>Selected rule</h2>
              <div className="bk-t">{cur.fpr}</div>
              <Field k="Business event">{cur.event}</Field>
              <div className="bk-post"><div><b>DEBIT</b>{cur.dr}</div><div><b>CREDIT</b>{cur.cr}</div></div>
              <Field k="Account name">{cur.account_name}</Field>
              <Field k="Statement line">{cur.fs_line}</Field>
              <Field k="Process domain">{cur.domain}</Field>
              <Field k="FIM lines">{cur.lines.join(", ")}</Field>
              <Field k="Segments">{cur.segments.join(", ")}</Field>
              <Field k="Journals">{n0(cur.journals)}</Field>
              <Field k="Multi-GAAP">IFRS is the primary ledger; GAAP differences post to a difference ledger per rule.</Field>
            </>
          )}
        </aside>
      </div>
    </>
  );
}

export function LineageFlowView({ data }: { data: BankingData }) {
  const [f, setF] = useState<Filters>({});
  const [pick, setPick] = useState<[RowKey, string] | null>(null);
  const rows = useMemo(() => filterRows(data.rows, f), [data.rows, f]);
  const stages = useMemo(() => lineageStages(data.rows, data.stages ?? undefined), [data.rows, data.stages]);
  const traced = useMemo(() => (pick ? rows.filter((r) => r[pick[0]] === pick[1]) : rows), [rows, pick]);
  return (
    <>
      <FilterBar rows={data.rows} f={f} setF={setF} count={`${n0(rows.length)} lineage rows${pick ? ` · tracing ${pick[1]}` : ""}`} fields={[["src", "Source system"], ["domain", "Process domain"], ["segment", "Segment"], ["product", "Product"]]} />
      <Tiles
        items={[
          ...stages.map((s, i) => [new Set(traced.map((r) => r[s.key])).size, s.label, PAL[i % 8]] as [ReactNode, string, string]),
          [n0(traced.reduce((t, r) => t + r.journals, 0)), "journals", PAL[7]],
          [data.outside, "outside lineage", PAL[4]],
        ]}
      />
      <section className="bk-sec bk-flowsec">
        <h2>Lineage, left to right (click a box to trace it)</h2>
        <div className="bk-flow" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
          {stages.map((s, i) => {
            const nodes = stageNodes(rows, s.key, traced);
            return (
              <div key={s.key} className="bk-col" style={cvar(PAL[i % 8])}>
                <h3>{s.label}<small>{nodes.length} in data</small></h3>
                {nodes.slice(0, 22).map((n) => {
                  const on = pick?.[0] === s.key && pick[1] === n.value;
                  return (
                    <button key={n.value} className={`bk-node${on ? " on" : ""}${pick && !n.on ? " off" : ""}`} onClick={() => setPick(on ? null : [s.key, n.value])} title={n.value}>
                      <span>{n.value}</span>
                      <em>{n0(n.journals)}</em>
                    </button>
                  );
                })}
                {nodes.length > 22 && <div className="bk-more">+ {nodes.length - 22} more</div>}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

const SUBS = {
  events: ["Business events", "What happens in the bank, which system raises it, and how many journals it creates."],
  accounting: ["Accounting events", "How each business event posts: the posting rule, the debit and credit account, and the statement line it lands on."],
  lineage: ["FIM & lineage", "Each stage is a column of the Databricks lineage rows, in order. No fixed architecture boxes."],
} as const;

/** One Banking page over the Databricks lineage rows. */
export function BankingEvents({ page }: { page: keyof typeof SUBS }) {
  const { data, error } = useBankingData();
  const [title, sub] = SUBS[page];
  return (
    <Page title={title} sub={data ? `${sub} Data: Databricks snapshot ${data.generated}.` : sub} error={error}>
      {!data ? (
        <div className="skeleton" style={{ height: 300 }} />
      ) : page === "events" ? (
        <BusinessEventsView data={data} />
      ) : page === "accounting" ? (
        <AccountingEventsView data={data} />
      ) : (
        <LineageFlowView data={data} />
      )}
    </Page>
  );
}
