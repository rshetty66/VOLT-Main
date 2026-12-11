import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { getJSON } from "../api";
import { friendlyError, type FriendlyError } from "../netGuard";
import { goLiveChecklist, ledgerHeadline, lobGroups, tiles as toTiles, topAccounts, type CoverageRow, type LedgerFlow, type Tile } from "../../shared/ledgerDesign";
import { distinct, lines, topValues, variantPaths, type Row } from "../../shared/studio";
import { EmptyState, ErrorState, Skeleton } from "./PageState";

/**
 * Banking > Ledger design, board-ready (Rakesh's spec 2026-12-11, screen 1). One message: how many of the products in
 * the Databricks product master post to the ledger. Headline sentence, four KPI tiles that each say "so what",
 * the portfolio by line of business (full product names, status chip with text), the selected product's posting
 * pipeline as the primary visual with its variant paths in a "Paths" tab, and a product inspector that answers for
 * gap products too ("What's needed to go live"). Same data, same numbers as before: only the presentation changed.
 */
export type StudioLedgerFlow = LedgerFlow & Row & { event: string };
interface Coverage {
  generated?: string;
  rows: CoverageRow[];
  gates?: { gate: string; status: string }[];
}
interface LineageMeta {
  accountsAll?: number;
  outside?: number;
}

/** Line-of-business colours: charts and small dots next to a text label only. */
const LOB_PAL = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#94a3b8", "#4ade80"];
const dot = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const n0 = (v: number) => v.toLocaleString("en-US");
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
const PIPE: [string, string][] = [["event", "Business events"], ["fpr", "Posting rules"], ["account_name", "GL accounts"], ["line", "FIM lines"], ["fs_line", "Statement lines"]];
const PATH_KEYS = ["event", "fpr", "account_name", "fs_line"];
const GAPS = "\u0000gaps";

export function StatusChip({ t }: { t: Tile }) {
  return t.posting
    ? <span className="bd-chip ok"><i aria-hidden="true">●</i>Posting · {n0(t.lines)} lines</span>
    : <span className="bd-chip wait"><i aria-hidden="true">○</i>Awaiting instruments</span>;
}

/** The selected product's variant paths as a ranked list: each path written out in full, with its share of lines. */
export function VariantPaths({ rows, n = 6 }: { rows: Row[]; n?: number }) {
  const paths = variantPaths(rows, PATH_KEYS, n);
  if (!paths.length) return <EmptyState title="No journal lines for this product yet." next="Its events are designed; paths appear once its instrument feed is loaded in Databricks and journals post." />;
  const share = Math.round(100 * paths.reduce((t, p) => t + p.share, 0));
  const max = paths[0].share;
  return (
    <div className="ld3-paths">
      <p className="bd-caption">Top {paths.length} paths = {share}% of lines; the long tail is where design risk sits.</p>
      <ol>
        {paths.map((p, i) => (
          <li key={i}>
            <span className="ld3-rank">{i + 1}</span>
            <span className="ld3-steps">{p.steps.map((s, j) => <span key={j} className={s.length <= 14 ? "id" : undefined}>{j > 0 && <i aria-hidden="true">→</i>}{s}</span>)}</span>
            <span className="ld3-share"><em style={{ width: `${(100 * p.share) / max}%` }} /><b>{(100 * p.share).toFixed(1)}%</b><small>{n0(p.journals)} lines</small></span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Pipeline({ sf, flows, sel }: { sf: Row[]; flows: Row[]; sel: Tile }) {
  if (!sf.length) return <EmptyState title={`${sel.group} has no journal lines yet.`} next={`${sel.events} business events are designed. The pipeline fills once its instrument feed is loaded in Databricks; see the checklist on the right.`} />;
  return (
    <ol className="ld3-pipe" aria-label={`Posting pipeline for ${sel.group}`}>
      {PIPE.map(([k, l], j) => (
        <li key={k} className="ld3-stage">
          <div className="ld3-stage-hd">
            <span className="ld3-step">{j + 1}</span>
            <b>{l}</b>
            <span className="bd-num">{distinct(sf, k)} <small>of {distinct(flows, k)} in all</small></span>
          </div>
          <div className="ld3-vals">{topValues(sf, k, 4).map((v) => <span key={v.value} className="ld3-val">{v.value}<small className="bd-num">{n0(v.journals)}</small></span>)}</div>
        </li>
      ))}
    </ol>
  );
}

function Inspector({ sel, flows }: { sel: Tile; flows: LedgerFlow[] }) {
  const check = goLiveChecklist(sel);
  return (
    <aside className="bd-card ld3-insp" aria-label="Product inspector" tabIndex={0}>
      <h2 className="bd-h2">Product inspector</h2>
      <p className="ld3-id">{sel.product} · {sel.lob}</p>
      <h3 className="ld3-name">{sel.group}</h3>
      <StatusChip t={sel} />
      <dl className="ld3-kv">
        {([[sel.events, "Events designed"], [sel.rules, "Posting rules in use"], [sel.accounts, "GL accounts"], [sel.fimLines, "FIM lines"], [n0(sel.instruments), "Instruments"], [n0(sel.lines), "Journal lines"]] as [string | number, string][]).map(([v, l]) => (
          <div key={l}><dt>{l}</dt><dd className="bd-num">{v}</dd></div>
        ))}
      </dl>
      {sel.posting ? (
        <>
          <h4 className="bd-h4">Top GL accounts</h4>
          <ul className="ld3-accts">
            {topAccounts(flows, sel.product, 5).map((a) => <li key={a.account}><span>{a.account} {a.name}</span><b className="bd-num">{n0(a.lines)}</b></li>)}
          </ul>
        </>
      ) : (
        <>
          <h4 className="bd-h4">Missing instrument feed</h4>
          <p className="bd-sub">0 instruments loaded{sel.sources ? ` from the ${sel.sources} source systems mapped to this product` : ""}, so no journal can post yet.</p>
          <h4 className="bd-h4">What's needed to go live</h4>
          <ul className="ld3-check">
            {check.map((c) => <li key={c.label} className={c.done ? "done" : ""}><i aria-hidden="true">{c.done ? "✓" : "○"}</i>{c.label}<span className="bd-sr">{c.done ? " (done)" : " (to do)"}</span></li>)}
          </ul>
        </>
      )}
      <h4 className="bd-h4">Multi-GAAP</h4>
      <p className="bd-sub">IFRS is the primary ledger; GAAP differences post to a difference ledger per rule.</p>
    </aside>
  );
}

export function LedgerStudioView({ rows, flows, meta = {}, asOf }: { rows: CoverageRow[]; flows: StudioLedgerFlow[]; meta?: LineageMeta; asOf?: string }) {
  const all = useMemo(() => toTiles(rows, flows), [rows, flows]);
  const groups = useMemo(() => lobGroups(all), [all]);
  const [lob, setLob] = useState("");
  const [tab, setTab] = useState<"pipe" | "paths">("pipe");
  const [pick, setPick] = useState(() => all.filter((t) => t.posting).sort((a, b) => b.lines - a.lines)[0]?.product ?? all[0]?.product ?? "");
  const sel = all.find((t) => t.product === pick) ?? all[0];
  const sf = useMemo(() => flows.filter((f) => f.product === sel?.product), [flows, sel]);
  if (!sel) return <div className="bd"><EmptyState title="The product master in Databricks is empty." next="Load the product master table, then refresh this page." /></div>;
  const posted = all.filter((t) => t.posting).length;
  const gaps = all.length - posted;
  const rules = distinct(flows, "fpr");
  const events = distinct(flows, "event");
  const accounts = distinct(flows, "account");
  const total = lines(flows);
  const shown = groups
    .filter((g) => !lob || lob === GAPS || g.lob === lob)
    .map((g) => ({ ...g, shown: lob === GAPS ? g.tiles.filter((t) => !t.posting) : g.tiles }))
    .filter((g) => g.shown.length);
  const colour = new Map(groups.map((g, i) => [g.lob, LOB_PAL[i % LOB_PAL.length]]));
  return (
    <div className="bd ld3">
      <header className="bd-head">
        <p className="bd-eyebrow">Banking · Ledger design{asOf ? ` · data as of ${asOf}` : ""}</p>
        <h1 className="bd-headline">{ledgerHeadline(all)}</h1>
      </header>
      <section className="bd-kpis" aria-label="Key figures">
        <div className="bd-kpi">
          <small>Products posting</small>
          <b className="bd-num">{posted}<span>/{all.length}</span></b>
          <span className="bd-bar" role="img" aria-label={`${pct(posted, all.length)}% of products posting`}><em style={{ width: `${pct(posted, all.length)}%` }} /></span>
          <p>{pct(posted, all.length)}% of the portfolio · {gaps} awaiting instruments</p>
        </div>
        <div className="bd-kpi">
          <small>Posting rules</small>
          <b className="bd-num">{rules}</b>
          <p>Carry {events} business events to the ledger</p>
        </div>
        <div className="bd-kpi">
          <small>GL accounts hit</small>
          <b className="bd-num">{accounts}</b>
          <p>{meta.accountsAll ? `of ${meta.accountsAll} in the chart of accounts (${pct(accounts, meta.accountsAll)}%)` : "in the chart of accounts"}</p>
        </div>
        <div className="bd-kpi">
          <small>Journal lines traced</small>
          <b className="bd-num">{n0(total)}</b>
          {meta.outside ? <span className="bd-chip bad"><i aria-hidden="true">!</i>{meta.outside} journal outside lineage</span> : <span className="bd-chip ok"><i aria-hidden="true">✓</i>All journals in lineage</span>}
        </div>
      </section>
      <div className="bd-tabs ld3-filter" role="tablist" aria-label="Filter products">
        <span className="bd-sub">Show</span>
        <button role="tab" aria-selected={lob === GAPS} className={lob === GAPS ? "on" : ""} onClick={() => setLob(GAPS)}>Gaps ({gaps})</button>
        <button role="tab" aria-selected={!lob} className={!lob ? "on" : ""} onClick={() => setLob("")}>All</button>
        {groups.map((g) => <button key={g.lob} role="tab" aria-selected={lob === g.lob} className={lob === g.lob ? "on" : ""} onClick={() => setLob(g.lob)}><span className="bd-dot" style={dot(colour.get(g.lob)!)} aria-hidden="true" /> {g.lob}</button>)}
      </div>
      <div className="ld3-body">
        <section className="bd-card ld3-port" aria-label="Product portfolio">
          <div className="bd-card-hd">
            <h2 className="bd-h2">Product portfolio</h2>
          </div>
          <div className="ld3-lobs">
            {shown.map((g) => (
              <div key={g.lob} className="ld3-lob">
                <div className="ld3-lob-hd">
                  <span className="bd-dot" style={dot(colour.get(g.lob)!)} aria-hidden="true" />
                  <b>{g.lob}</b>
                  <span className="bd-bar sm" aria-hidden="true"><em style={{ width: `${pct(g.posting, g.tiles.length)}%` }} /></span>
                  <small className="bd-num">{g.posting}/{g.tiles.length} posting</small>
                </div>
                <div className="ld3-tiles">
                  {g.shown.map((t) => (
                    <button key={t.product} className={`ld3-tile${t.product === sel.product ? " on" : ""}`} onClick={() => setPick(t.product)} aria-pressed={t.product === sel.product}>
                      <span className="ld3-tname"><small>{t.short}</small> {t.group}</span>
                      <StatusChip t={t} />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="bd-card ld3-main" aria-label="Selected product">
          <div className="bd-card-hd">
            <h2 className="bd-h2">{sel.group}</h2>
            <div className="bd-tabs" role="tablist" aria-label="Pipeline or paths">
              <button role="tab" aria-selected={tab === "pipe"} className={tab === "pipe" ? "on" : ""} onClick={() => setTab("pipe")}>Posting pipeline</button>
              <button role="tab" aria-selected={tab === "paths"} className={tab === "paths" ? "on" : ""} onClick={() => setTab("paths")}>Paths</button>
            </div>
          </div>
          <p className="bd-sub ld3-flowcap">Events → Rules → GL → FIM → Statement lines{sf.length ? ` · ${n0(lines(sf))} journal lines` : ""}</p>
          {tab === "pipe" ? <Pipeline sf={sf} flows={flows} sel={sel} /> : <VariantPaths rows={sf} />}
        </section>
        <Inspector sel={sel} flows={flows} />
      </div>
    </div>
  );
}

export function LedgerDesign() {
  const [cov, setCov] = useState<Coverage | null>(null);
  const [flows, setFlows] = useState<StudioLedgerFlow[]>([]);
  const [meta, setMeta] = useState<LineageMeta>({});
  const [error, setError] = useState<FriendlyError | null>(null);
  const load = useCallback(() => {
    setError(null);
    setCov(null);
    // view=design: the product design is shown to every role (Rakesh 2026-12-10, all 26 products).
    Promise.all([
      getJSON<Coverage>("/api/finance/coverage?view=design"),
      getJSON<{ flows: StudioLedgerFlow[]; accounts_all?: number; outside_lineage?: number }>("/api/finance/lineage?limit=1000"),
    ]).then(
      ([c, l]) => { setCov(c); setFlows(l.flows); setMeta({ accountsAll: l.accounts_all, outside: l.outside_lineage }); },
      (e) => setError(friendlyError(e, "Sign in to see the ledger design.")),
    );
  }, []);
  useEffect(load, [load]);
  if (error) return <ErrorState error={error} onRetry={load} who="Every signed-in role can see the ledger design. Ask your VOLT admin for an account." />;
  if (!cov) return <Skeleton blocks={[4, 3]} label="Reading the product master from Databricks" />;
  return <LedgerStudioView rows={cov.rows} flows={flows} meta={meta} asOf={cov.generated} />;
}
