import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { getJSON } from "../api";
import { errText } from "../netGuard";
import { lobGroups, tiles as toTiles, topAccounts, type CoverageRow, type LedgerFlow } from "../../shared/ledgerDesign";
import { distinct, lines, topValues, variantPaths, type Row } from "../../shared/studio";

/**
 * Banking > Ledger design as the ledger design studio (wireframe v15, Rakesh 2026-12-10: "combine ideas like this",
 * all 26 products). KPI tiles, the product portfolio by line of business (every product in the Databricks product
 * master, for every role: the design is not client data), the selected product's posting pipeline (business event,
 * posting rule, GL account, FIM line, statement line) and its variant paths drawn as curves, a product inspector and
 * an agent log. Nothing is typed in: all of it is read from the coverage and lineage rows.
 */
export type StudioLedgerFlow = LedgerFlow & Row & { event: string };
interface Coverage {
  rows: CoverageRow[];
  gates?: { gate: string; status: string }[];
}

const PAL = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#fb923c", "#4ade80", "#7c90e8", "#94a3b8"];
const GAP = "#fb923c";
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const n0 = (v: number) => v.toLocaleString("en-US");
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const PIPE: [string, string][] = [["event", "Business events"], ["fpr", "Posting rules"], ["account_name", "GL accounts"], ["line", "FIM lines"], ["fs_line", "Statement lines"]];
const PATH_KEYS = ["event", "fpr", "account_name", "fs_line"];

/** The variant-path picture: one column per path step, one curve per path, width by journal lines. */
export function VariantPaths({ rows, n = 6 }: { rows: Row[]; n?: number }) {
  const paths = variantPaths(rows, PATH_KEYS, n);
  if (!paths.length) return <div className="st-mut">No journal lines for this product yet: its events and rules are designed, the instruments are not loaded.</div>;
  const W = 820, H = 300, BW = 170;
  const xs = PATH_KEYS.map((_, i) => (i * (W - BW)) / (PATH_KEYS.length - 1));
  const ys = PATH_KEYS.map((_, c) => {
    const vals = [...new Set(paths.map((p) => p.steps[c]))];
    return new Map(vals.map((v, i) => [v, 14 + (vals.length > 1 ? (i * (H - 28)) / (vals.length - 1) : (H - 28) / 2)]));
  });
  const max = paths[0].journals;
  return (
    <svg className="st-variants" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Variant paths">
      {paths.map((p, pi) =>
        PATH_KEYS.slice(0, -1).map((_, c) => {
          const x1 = xs[c] + BW, x2 = xs[c + 1], y1 = ys[c].get(p.steps[c])!, y2 = ys[c + 1].get(p.steps[c + 1])!;
          return <path key={`${pi}-${c}`} d={`M${x1},${y1} C${x1 + 40},${y1} ${x2 - 40},${y2} ${x2},${y2}`} stroke={PAL[pi % PAL.length]} strokeWidth={1 + (p.journals / max) * 6} className="st-curve" />;
        }),
      )}
      {PATH_KEYS.map((_, c) =>
        [...ys[c].entries()].map(([v, y]) => (
          <g key={`${c}-${v}`}>
            <rect x={xs[c]} y={y - 8} width={BW} height={16} rx={3} className="st-vnode" style={cvar(PAL[c])} />
            <text x={xs[c] + 5} y={y + 3}>{cut(v, 32)}</text>
          </g>
        )),
      )}
    </svg>
  );
}

export function LedgerStudioView({ rows, flows, gates = [] }: { rows: CoverageRow[]; flows: StudioLedgerFlow[]; gates?: { status: string }[] }) {
  const all = useMemo(() => toTiles(rows, flows), [rows, flows]);
  const groups = useMemo(() => lobGroups(all), [all]);
  const [lob, setLob] = useState("");
  const [gapsOnly, setGapsOnly] = useState(false);
  const [pick, setPick] = useState(() => all.filter((t) => t.posting).sort((a, b) => b.lines - a.lines)[0]?.product ?? all[0]?.product ?? "");
  const sel = all.find((t) => t.product === pick) ?? all[0];
  const sf = useMemo(() => flows.filter((f) => f.product === sel?.product), [flows, sel]);
  if (!sel) return <div className="st-mut">The product master in Databricks is empty.</div>;
  const posted = all.filter((t) => t.posting).length;
  const max = Math.max(1, ...all.map((t) => t.lines));
  const paths = variantPaths(sf, PATH_KEYS, 6);
  const total = lines(flows);
  const passed = gates.filter((g) => g.status === "PASS").length;
  return (
    <div className="st ld2">
      <div className="st-hdr">
        <h1>Ledger design studio · {all.length} products</h1>
        <span className="st-pill g">{posted} post to the ledger</span>
        <span className="st-pill a">{all.length - posted} designed, awaiting instruments</span>
        <span className="st-pill">Every role sees all {all.length} (design view)</span>
        <div className="st-tabs" role="group" aria-label="Line of business">
          <button className={!lob ? "on" : ""} aria-pressed={!lob} onClick={() => setLob("")}>All</button>
          {groups.map((g) => <button key={g.lob} className={lob === g.lob ? "on" : ""} aria-pressed={lob === g.lob} onClick={() => setLob(g.lob)}>{g.lob}</button>)}
          <button className={gapsOnly ? "on" : ""} aria-pressed={gapsOnly} onClick={() => setGapsOnly(!gapsOnly)}>Gaps only</button>
        </div>
      </div>
      <div className="st-body">
        <div className="st-col">
          <div className="st-kpis">
            {([[all.length, "products in the design", PAL[0]], [posted, "posting today", PAL[5]], [distinct(flows, "fpr"), "posting rules", PAL[2]], [distinct(flows, "account"), "GL accounts hit", PAL[3]], [n0(total), "journal lines traced", PAL[1]]] as [string | number, string, string][]).map(([v, l, c]) => (
              <div key={l} className="st-kpi" style={cvar(c)}><b>{v}</b><small>{l}</small></div>
            ))}
          </div>
          <section className="st-sec">
            <h2>Product portfolio by line of business<span className="st-sp" /><span className="st-mut">tile = product · bar = journal lines · dashed orange = events and rules designed, no instruments yet</span></h2>
            {groups.filter((g) => !lob || g.lob === lob).map((g, gi) => (
              <div key={g.lob} className="ld2-lob">
                <div><b style={{ color: PAL[gi % PAL.length] }}>{g.lob}</b><small>{g.posting}/{g.tiles.length} posting</small></div>
                <div className="ld2-tiles">
                  {g.tiles.filter((t) => !gapsOnly || !t.posting).map((t) => (
                    <button key={t.product} className={`ld2-tile${t.posting ? "" : " gap"}${t.product === sel.product ? " on" : ""}`} onClick={() => setPick(t.product)} aria-pressed={t.product === sel.product} title={`${t.product} ${t.group}`}>
                      <span><b>{t.short}</b> {t.group}</span>
                      <i><em style={{ width: `${t.posting ? Math.max(4, (100 * t.lines) / max) : 0}%` }} /></i>
                      <small>{t.posting ? `${n0(t.lines)} lines` : "awaiting instruments"}</small>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </section>
          <section className="st-sec">
            <h2>{sel.product} {sel.group} · posting pipeline &amp; variant paths<span className="st-sp" /><span className="st-pill g">{n0(lines(sf))} lines</span>{paths.length > 0 && <span className="st-pill">top {paths.length} paths = {Math.round(100 * paths.reduce((t, p) => t + p.share, 0))}% of lines</span>}</h2>
            <div className="st-pipe" style={{ gridTemplateColumns: `repeat(${PIPE.length}, minmax(0, 1fr))` }}>
              {PIPE.map(([k, l], j) => (
                <div key={k} className="st-node" style={cvar(PAL[j])}>
                  <b>{l}</b>
                  <ul>{topValues(sf, k, 4).map((v) => <li key={v.value}>{v.value}</li>)}</ul>
                  <small>{distinct(sf, k)} for {sel.group} · {distinct(flows, k)} in all</small>
                  {j < PIPE.length - 1 && <i className="st-link" style={cvar(PAL[j])} aria-hidden="true" />}
                </div>
              ))}
            </div>
            <div className="ld2-var">
              <VariantPaths rows={sf} />
              <div>
                <div className="st-mut">VARIANT PATHS (event → rule → GL → statement)</div>
                {paths.map((p, i) => (
                  <div key={i} className="ld2-path"><i style={{ background: PAL[i % PAL.length] }} /><span title={p.steps.join(" → ")}>{p.steps.join(" → ")}</span><b>{(100 * p.share).toFixed(1)}%</b></div>
                ))}
              </div>
            </div>
          </section>
        </div>
        <aside className="st-sec st-insp" aria-label="Product inspector">
          <h2>Product inspector · {sel.product}</h2>
          <h4>{sel.group}</h4>
          <p className="st-mut">{sel.lob} · {sel.posting ? "posting" : "awaiting instruments"}</p>
          <div className="ld2-kv">
            {([[sel.events, "events"], [sel.rules, "rules"], [sel.accounts, "GL accounts"], [sel.fimLines, "FIM lines"], [n0(sel.instruments), "instruments"], [n0(sel.lines), "journal lines"]] as [string | number, string][]).map(([v, l]) => (
              <div key={l} className="st-kpi" style={cvar(sel.posting ? "#38bdf8" : GAP)}><b>{v}</b><small>{l}</small></div>
            ))}
          </div>
          <h4>Top GL accounts</h4>
          {topAccounts(flows, sel.product, 5).map((a) => <p key={a.account} className="st-kv"><span>{a.account} {cut(a.name, 24)}</span><b>{n0(a.lines)}</b></p>)}
          {!sel.posting && <p className="st-mut">No GL postings yet: load instruments for this product in Databricks.</p>}
          <h4>Multi-GAAP</h4>
          <p className="st-mut">IFRS is the primary ledger; GAAP differences post to a difference ledger per rule.</p>
        </aside>
      </div>
      <div className="st-log">
        <span>&gt; <b>Coverage agent:</b> {posted}/{all.length} products post; {all.length - posted} have events and rules designed but no instruments.</span>
        <span>&gt; <b>Posting rule agent:</b> {sel.group}: {sel.rules} rules, {n0(sel.lines)} journal lines.</span>
        <span>&gt; <b>Lineage agent:</b> {gates.length ? `coverage gates ${passed}/${gates.length} pass.` : "coverage gates not loaded."}</span>
      </div>
    </div>
  );
}

export function LedgerDesign() {
  const [cov, setCov] = useState<Coverage | null>(null);
  const [flows, setFlows] = useState<StudioLedgerFlow[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    // view=design: the product design is shown to every role (Rakesh 2026-12-10, all 26 products).
    Promise.all([getJSON<Coverage>("/api/finance/coverage?view=design"), getJSON<{ flows: StudioLedgerFlow[] }>("/api/finance/lineage?limit=1000")]).then(
      ([c, l]) => { setCov(c); setFlows(l.flows); },
      (e) => setError(errText(e)),
    );
  }, []);
  if (error) return <div className="empty">Could not read the product master from Databricks: {error}</div>;
  if (!cov) return <div className="empty">Reading the product master from Databricks…</div>;
  return <LedgerStudioView rows={cov.rows} flows={flows} gates={cov.gates} />;
}
