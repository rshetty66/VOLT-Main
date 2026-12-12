import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { getJSON } from "../api";
import { friendlyError, type FriendlyError } from "../netGuard";
import {
  completeness, lobGroups, postingPaths, productHeadline, shortStage, stageOf, tiles as toTiles,
  type CoverageRow, type PathFlow, type PostingPath, type ProductLifecycle, type Tile,
} from "../../shared/ledgerDesign";
import { sourceLabel } from "./FimWorkbench";
import { LiveRows } from "./LiveRows";
import { EmptyState, ErrorState, Skeleton } from "./PageState";
import { ZoomPane } from "./ZoomPane";

/**
 * Banking > Ledger design, rebuilt to wireframe v23 (Rakesh 2026-12-12: "can't look at data", "variant path diagram
 * is not good", "feels like it repeats Business events and Accounting events").
 *
 * The PRODUCT view: pick one product; see its life cycle in the registry's lifecycle stages, how one event posts
 * (event > rule > Dr/Cr > statement lines, zoomable), and the rows behind it (posting matrix, live journals, live
 * instruments, GAAP differences). Business events (the SOURCE view) and Accounting events (the RULE view) keep their
 * own jobs; this page links to them instead of repeating them. No counts of events or journals on screen
 * (Rakesh 2026-12-12 00:10); journals only order the lists.
 */
interface Coverage {
  generated?: string;
  rows: CoverageRow[];
}
type Tab = "matrix" | "journals" | "instruments" | "gaap";
export type LedgerGo = (to: "events" | "accounting" | "fim", event: string) => void;

const LOB_PAL = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#94a3b8", "#4ade80"];
const SEG_PAL = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#fb923c", "#4ade80", "#94a3b8"];
const dot = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const cad = (v: number) => `CA$${Math.round(v).toLocaleString("en-US")}`;
/** Compact money for table cells, e.g. CA$1.3M. */
const cadShort = (v: number) => (Math.abs(v) >= 1e6 ? `CA$${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `CA$${Math.round(v / 1e3)}K` : `CA$${Math.round(v)}`);
const pctOf = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
const ICON = { ok: "✓", wait: "○", bad: "!" } as const;
const WORD = { ok: "done", wait: "to do", bad: "fix" } as const;

export function StatusChip({ t }: { t: Tile }) {
  return t.posting
    ? <span className="bd-chip ok"><i aria-hidden="true">●</i>Posting</span>
    : <span className="bd-chip wait"><i aria-hidden="true">○</i>Awaiting data</span>;
}

/** One event, one rule, one entry, the statement lines it lands on: the selected path drawn left to right. */
export function PostingDiagram({ p, stage }: { p: PostingPath; stage?: string }) {
  const total = p.segments.reduce((t, s) => t + s.amount, 0);
  return (
    <div className="ld4-post">
      <div className="ld4-chain">
        <div className="ld4-box ev">
          <small>Business event</small>
          <b>{p.event}</b>
          {stage && <span>{stage} stage</span>}
        </div>
        <i className="ld4-arrow" aria-hidden="true">→</i>
        <div className="ld4-box rule">
          <small>Posting rule</small>
          <b>{p.fpr}</b>
          <span>{p.line4 || p.line}</span>
        </div>
        <i className="ld4-arrow" aria-hidden="true">→</i>
        <div className="ld4-box ta">
          <small>Journal entry</small>
          <div><em>Dr</em><b>{p.debit.account}</b><span>{p.debit.name}</span></div>
          <div><em>Cr</em><b>{p.credit.account}</b><span>{p.credit.name}</span></div>
        </div>
        <i className="ld4-arrow" aria-hidden="true">→</i>
        <div className="ld4-box fs">
          <small>Statement lines</small>
          <b>{p.statementLines[0]}</b>
          {p.statementLines.length > 1 && <span title={p.statementLines.slice(1).join(", ")}>+{p.statementLines.length - 1} more</span>}
        </div>
      </div>
      <p className="bd-caption">Raised by {[...new Set(p.sources.map(sourceLabel))].join(", ")}</p>
      {total > 0 && (
        <>
          <div className="ld4-seg" role="img" aria-label={`Debits by segment: ${p.segments.map((s) => `${s.segment} ${pctOf(s.amount, total)}%`).join(", ")}`}>
            {p.segments.map((s, i) => <em key={s.segment} style={{ width: `${(100 * s.amount) / total}%`, background: SEG_PAL[i % SEG_PAL.length] }} />)}
          </div>
          <p className="bd-caption">
            Debits {cad(total)} by segment: {p.segments.map((s) => `${s.segment} ${pctOf(s.amount, total)}%`).join(" · ")}
          </p>
        </>
      )}
    </div>
  );
}

function Lifecycle({ lc, paths, pick, onPick }: { lc: ProductLifecycle | null; paths: PostingPath[]; pick: PostingPath | undefined; onPick: (p: PostingPath) => void }) {
  const posting = new Map(paths.map((p) => [`${p.arc}|${p.fpr}`, p]));
  const byArc = new Map(paths.map((p) => [p.arc, p]));
  const selStage = pick ? stageOf(lc, pick.arc, pick.fpr)?.stg : undefined;
  const [stg, setStg] = useState<string | undefined>(undefined);
  useEffect(() => setStg(undefined), [lc]);
  if (!lc) return <p className="bd-sub" aria-busy="true">Reading the life cycle from the event catalogue…</p>;
  if (!lc.available || !lc.stages.length)
    return <EmptyState title="The event catalogue isn't in this snapshot yet." next="Refresh the snapshot from Databricks (registry.evt_event_catalogue) to see the life cycle." />;
  const cur = lc.stages.find((s) => s.id === (stg ?? selStage)) ?? lc.stages[0];
  const seen = new Set<string>();
  const events = cur.events.filter((e) => (seen.has(`${e.event}|${e.arc}`) ? false : (seen.add(`${e.event}|${e.arc}`), true)));
  return (
    <div className="ld4-life">
      <ol className="ld4-stages" aria-label="Life cycle stages">
        {lc.stages.map((s) => (
          <li key={s.id}>
            <button className={`ld4-stage${s.id === cur.id ? " on" : ""}${s.id === selStage ? " has" : ""}`} onClick={() => setStg(s.id)} aria-pressed={s.id === cur.id} title={s.stage}>
              <i>{Number(s.id.replace(/\D/g, ""))}</i>{shortStage(s.stage)}
            </button>
          </li>
        ))}
      </ol>
      <div className="ld4-evs" aria-label={`Events in ${cur.stage}`}>
        <span className="bd-sub">{cur.stage}:</span>
        {events.map((e) => {
          const p = posting.get(`${e.arc}|${e.fpr}`) ?? byArc.get(e.arc);
          const on = !!p && pick?.arc === p.arc && pick?.fpr === p.fpr;
          if (!e.financial) return <span key={e.event} className="ld4-ev nf" title="Status change only: no journal">{e.event}<small> · no entry</small></span>;
          if (!p) return <span key={e.event} className="ld4-ev wait" title="Designed, no journals yet">{e.event}<small> · not posting</small></span>;
          return <button key={e.event} className={`ld4-ev${on ? " on" : ""}`} onClick={() => onPick(p)} aria-pressed={on}>{e.event}</button>;
        })}
      </div>
    </div>
  );
}

function Matrix({ paths, lc, pick, onPick }: { paths: PostingPath[]; lc: ProductLifecycle | null; pick?: PostingPath; onPick: (p: PostingPath) => void }) {
  const name = new Map((lc?.stages ?? []).map((s) => [s.id, s.stage]));
  return (
    <div className="lr-tbl" tabIndex={0} role="region" aria-label="Posting matrix">
      <table className="dl-table fixed ld4-mx">
        <thead><tr><th>Business event</th><th>Stage</th><th>Rule</th><th>Debit</th><th>Credit</th><th>Statement line</th><th className="n">Debits</th></tr></thead>
        <tbody>
          {paths.map((p) => {
            const s = stageOf(lc, p.arc, p.fpr);
            const on = pick?.arc === p.arc && pick?.fpr === p.fpr;
            return (
              <tr key={`${p.arc}|${p.fpr}`} className={on ? "on" : ""}>
                <td title={p.event}><button className="ld4-link" onClick={() => onPick(p)} aria-pressed={on}>{p.event}</button></td>
                <td title={s ? name.get(s.stg) : "Not in the event catalogue"}>
                  {s ? shortStage(name.get(s.stg) ?? s.stg) : lc?.available ? <span className="bd-chip bad"><i aria-hidden="true">!</i>Not in catalogue</span> : ""}
                </td>
                <td>{p.fpr}</td>
                <td title={`${p.debit.account} ${p.debit.name}`}>{p.debit.account} {p.debit.name}</td>
                <td title={`${p.credit.account} ${p.credit.name}`}>{p.credit.account} {p.credit.name}</td>
                <td title={p.statementLines.join(", ")}>{p.statementLines[0]}</td>
                <td className="n" title={cad(p.amount)}>{cadShort(p.amount)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Gaap({ lc, paths }: { lc: ProductLifecycle | null; paths: PostingPath[] }) {
  const ev = new Map(paths.map((p) => [`${p.arc}|${p.fpr}`, p.event]));
  const rows = (lc?.paths ?? []).filter((p) => p.gaap && p.gaap !== "No");
  if (!rows.length) return <EmptyState title="No GAAP differences for this product." next="IFRS is the primary ledger; every event here posts the same under US GAAP." />;
  return (
    <div className="lr-tbl" tabIndex={0} role="region" aria-label="GAAP differences">
      <table className="dl-table fixed">
        <thead><tr><th>Business event</th><th>Rule</th><th>Difference</th><th>What changes under US GAAP</th></tr></thead>
        <tbody>
          {rows.map((p) => <tr key={`${p.arc}|${p.fpr}`}><td>{ev.get(`${p.arc}|${p.fpr}`) ?? p.arc}</td><td>{p.fpr}</td><td>{p.gaap}</td><td title={p.note}>{p.note}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

export function LedgerStudioView({ rows, flows, lifecycle, asOf, onProduct, onGo }: {
  rows: CoverageRow[];
  flows: PathFlow[];
  lifecycle: ProductLifecycle | null;
  asOf?: string;
  onProduct?: (product: string) => void;
  onGo?: LedgerGo;
}) {
  const all = useMemo(() => toTiles(rows, flows), [rows, flows]);
  const groups = useMemo(() => lobGroups(all), [all]);
  const [product, setProduct] = useState(() => all.filter((t) => t.posting).sort((a, b) => b.lines - a.lines)[0]?.product ?? all[0]?.product ?? "");
  const sel = all.find((t) => t.product === product) ?? all[0];
  const paths = useMemo(() => (sel ? postingPaths(flows, sel.product) : []), [flows, sel]);
  const [pathKey, setPathKey] = useState("");
  const [tab, setTab] = useState<Tab>("matrix");
  const pick = paths.find((p) => `${p.arc}|${p.fpr}` === pathKey) ?? paths[0];
  const lc = lifecycle;
  if (!sel) return <div className="bd"><EmptyState title="The product master in Databricks is empty." next="Load the product master table, then refresh this page." /></div>;
  const checks = completeness(sel, paths, lc);
  const colour = new Map(groups.map((g, i) => [g.lob, LOB_PAL[i % LOB_PAL.length]]));
  const stageName = pick ? lc?.stages.find((s) => s.id === stageOf(lc, pick.arc, pick.fpr)?.stg)?.stage : undefined;
  const choose = (p: string) => { setProduct(p); setPathKey(""); onProduct?.(p); };
  const pickPath = (p: PostingPath) => setPathKey(`${p.arc}|${p.fpr}`);
  const TABS: [Tab, string][] = [["matrix", "Posting matrix"], ["journals", "Journals"], ["instruments", "Instruments"], ["gaap", "GAAP differences"]];
  return (
    <div className="bd ld4">
      <header className="bd-head">
        <p className="bd-eyebrow">Banking · Ledger design · one product at a time{asOf ? ` · data as of ${asOf}` : ""}</p>
        <h1 className="bd-headline">{productHeadline(sel, paths, checks)}</h1>
      </header>
      <div className="ld4-body">
        <nav className="bd-card ld4-list" aria-label="Products">
          {groups.map((g) => (
            <div key={g.lob} className="ld4-lob">
              <h2><span className="bd-dot" style={dot(colour.get(g.lob)!)} aria-hidden="true" />{g.lob}</h2>
              {g.tiles.map((t) => (
                <button key={t.product} className={`ld4-prod${t.product === sel.product ? " on" : ""}`} onClick={() => choose(t.product)} aria-pressed={t.product === sel.product}>
                  <span>{t.group}</span>
                  {!t.posting && <small className="ld4-wait">awaiting data</small>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="ld4-main">
          <section className="bd-card ld4-card" aria-label="Life cycle">
            <div className="bd-card-hd">
              <h2 className="bd-h2">1 · Its life cycle</h2>
              <span className="bd-sub">registry stages in order · pick a stage, then an event</span>
            </div>
            <Lifecycle lc={lc} paths={paths} pick={pick} onPick={pickPath} />
          </section>
          <section className="bd-card ld4-card" aria-label="How the event posts">
            <div className="bd-card-hd">
              <h2 className="bd-h2">2 · How {pick ? `"${pick.event}"` : "it"} posts</h2>
              <span className="bd-sub">event → rule → entry → statement · zoom or drag the diagram</span>
            </div>
            {pick ? (
              <ZoomPane key={`${sel.product}|${pick.arc}|${pick.fpr}`} label={`How ${pick.event} posts`} className="ld4-zoom">
                <PostingDiagram p={pick} stage={stageName ? shortStage(stageName) : undefined} />
              </ZoomPane>
            ) : (
              <EmptyState title={`${sel.group} is not posting yet.`} next="Its events are designed. The diagram fills once its instrument feed is loaded in Databricks." />
            )}
          </section>
          <section className="bd-card ld4-card ld4-data" aria-label="The data behind it">
            <div className="bd-tabs" role="tablist" aria-label="Data behind this product">
              {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
            </div>
            <div className="ld4-tab">
              {tab === "matrix" && (paths.length ? <Matrix paths={paths} lc={lc} pick={pick} onPick={pickPath} /> : <EmptyState title="No posting paths yet." next="They appear once journals post for this product." />)}
              {tab === "journals" && <LiveRows key={`j${sel.product}${pick?.fpr}`} label={`journal lines for ${sel.group}`} q={{ hop: "product", value: sel.product, fpr: pick?.fpr, prefer: "journal" }} />}
              {tab === "instruments" && <LiveRows key={`i${sel.product}`} label={`instruments for ${sel.group}`} q={{ hop: "product", value: sel.product, prefer: "instrument" }} />}
              {tab === "gaap" && <Gaap lc={lc} paths={paths} />}
            </div>
          </section>
        </div>
        <aside className="bd-card ld4-side" aria-label="Is this ledger design complete?" tabIndex={0}>
          <h2 className="bd-h2">Is this ledger design complete?</h2>
          <ul className="ld4-checks">
            {checks.map((c) => (
              <li key={c.label} className={c.state}>
                <i aria-hidden="true">{ICON[c.state]}</i>
                <div><b>{c.label}</b><span className="bd-sr"> ({WORD[c.state]})</span><p>{c.detail}</p></div>
              </li>
            ))}
          </ul>
          <h3 className="bd-h4">Go deeper</h3>
          <button className="ld4-go" disabled={!pick || !onGo} onClick={() => pick && onGo?.("events", pick.event)}><b>Business events →</b><span>who raises {pick ? `"${pick.event}"` : "these events"} and in which systems</span></button>
          <button className="ld4-go" disabled={!pick || !onGo} onClick={() => pick && onGo?.("accounting", pick.event)}><b>Accounting events →</b><span>{pick?.fpr ?? "the rule"} in the full rule catalogue</span></button>
          <button className="ld4-go" disabled={!pick || !onGo} onClick={() => pick && onGo?.("fim", pick.event)}><b>Data lineage →</b><span>trace these journals to the statement</span></button>
        </aside>
      </div>
    </div>
  );
}

export function LedgerDesign({ onGo }: { onGo?: LedgerGo } = {}) {
  const [cov, setCov] = useState<Coverage | null>(null);
  const [flows, setFlows] = useState<PathFlow[]>([]);
  const [product, setProduct] = useState("");
  const [lc, setLc] = useState<ProductLifecycle | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  const load = useCallback(() => {
    setError(null);
    setCov(null);
    // view=design: the product design is shown to every role (Rakesh 2026-12-10, all 26 products).
    Promise.all([
      getJSON<Coverage>("/api/finance/coverage?view=design"),
      getJSON<{ flows: PathFlow[] }>("/api/finance/lineage?limit=5000"),
    ]).then(
      ([c, l]) => { setCov(c); setFlows(l.flows); },
      (e) => setError(friendlyError(e, "Sign in to see the ledger design.")),
    );
  }, []);
  useEffect(load, [load]);
  const first = useMemo(() => (cov ? toTiles(cov.rows, flows).filter((t) => t.posting).sort((a, b) => b.lines - a.lines)[0]?.product ?? cov.rows[0]?.product ?? "" : ""), [cov, flows]);
  const cur = product || first;
  useEffect(() => {
    if (!cur) return;
    let live = true;
    setLc(null);
    getJSON<ProductLifecycle>(`/api/finance/lifecycle?product=${cur}`).then(
      (l) => live && setLc(l),
      () => live && setLc({ available: false, stages: [], paths: [] }),
    );
    return () => { live = false; };
  }, [cur]);
  if (error) return <ErrorState error={error} onRetry={load} who="Every signed-in role can see the ledger design. Ask your VOLT admin for an account." />;
  if (!cov) return <Skeleton blocks={[4, 3]} label="Reading the product master from Databricks" />;
  return <LedgerStudioView rows={cov.rows} flows={flows} lifecycle={lc} asOf={cov.generated} onProduct={setProduct} onGo={onGo} />;
}
