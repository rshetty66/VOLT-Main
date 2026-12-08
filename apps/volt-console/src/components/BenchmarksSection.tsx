/** Live market benchmarks, redesigned: metric-family cards with range bars instead of one long
 * table, a narrative derived from what the retrieval actually returned, and cache-aware retrieval
 * - the server searches once and serves its cache afterwards; only the refresh button looks for
 * changes, and a failed re-check keeps the last good rows. One request per picked product; every
 * figure carries its source and as-of, and nothing here invents one. */
import { useCallback, useEffect, useRef, useState } from "react";
import { errText } from "../netGuard";
import { cacheLine, families, metricVisuals, narrative, type Benchmarks, type BenchRow } from "../benchmarksView";
import type { DesignerProduct } from "./SolutionDesigner";

const FALLBACK: Benchmarks = {
  live: false,
  summary: "Reference ranges for a Tier-1 bank book - not live figures. Live retrieval needs a web-search-capable provider key (MISTRAL_API_KEY or ANTHROPIC_API_KEY) on the server.",
  benchmarks: [], sources: [],
};

const STATUS_COLOR: Record<string, string> = { none: "#4fd0d8", fresh: "#4fd0d8", revalidated: "#4fd0d8", stale: "#E8B45A", "stale-kept": "#E8B45A" };

/** One metric card: the bars (labelled by publisher, value as published) on a shared scale, or the
 * raw text chips when nothing parses. Click a bar to hand the comparison to the assistant. */
function MetricCard({ metric, unit, bars, scale, product, onAsk }: {
  metric: string; unit: string; scale: number; product: string; onAsk: (q: string) => void;
  bars: { row: BenchRow; lo: number; hi: number }[];
}) {
  const barColor = "#2AB3A6";
  return (
    <div style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "7px 9px", minWidth: 0 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
        <b style={{ fontSize: 11 }}>{metric}</b>
        {unit && <span className="micro muted mono" style={{ fontSize: 8.5 }}>{unit}</span>}
      </div>
      <div style={{ display: "grid", gap: 3, marginTop: 5 }}>
        {bars.slice(0, 6).map(({ row, lo, hi }, i) => (
          <button key={i} onClick={() => onAsk(`Benchmark check for ${product}: ${metric} is shown at ${row.value} (${row.market}, ${row.as_of}, source: ${row.source_name || "unknown"}). How does a book like ours compare, and what would move the gap?`)}
                  title={`${row.market} - as of ${row.as_of} - ${row.source_name || "unknown"} (click to ask the assistant)`}
                  style={{ display: "grid", gridTemplateColumns: "minmax(70px, 118px) 1fr auto", gap: 6, alignItems: "center",
                           background: "transparent", border: "none", cursor: "pointer", font: "inherit", textAlign: "left", padding: 0 }}>
            <span className="micro" style={{ fontSize: 8.5, color: "var(--muted, #999)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {row.market || row.source_name || "peer"}
            </span>
            <span style={{ display: "block", height: 7, borderRadius: 4, background: "rgba(255,255,255,0.05)", position: "relative", minWidth: 40 }}>
              <span style={{ display: "block", position: "absolute", inset: 0,
                             left: `${Math.min((lo / scale) * 100, 100)}%`, width: `${Math.min(((hi - lo) / scale) * 100, 100 - Math.min((lo / scale) * 100, 100))}%`,
                             background: lo === hi ? barColor : `linear-gradient(90deg, ${barColor}88, ${barColor})`, borderRadius: 4 }} />
            </span>
            <span className="mono" style={{ fontSize: 9.5, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{row.value}</span>
          </button>
        ))}
      </div>
      {bars.length > 6 && <div className="micro muted" style={{ fontSize: 8.5, marginTop: 3 }}>+{bars.length - 6} more in the cited table below</div>}
      {bars.every((b) => !b.row.url) && <div className="micro muted" style={{ fontSize: 8.5, marginTop: 3 }}>reference range, not market data</div>}
    </div>
  );
}

export function BenchmarksSection({ products, onAsk }: { products: DesignerProduct[]; onAsk: (q: string) => void }) {
  const [byProduct, setByProduct] = useState<Record<string, Benchmarks>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const retried = useRef<Record<string, boolean>>({});
  const key = products.map((p) => p.segment).join(",");

  /** Plain calls let the server decide: cache if it has one, search only when it does not.
   * The refresh button sends refresh:true - that re-runs the search and picks up changes.
   * A plain load that comes back without live rows retries once: a first search can fail
   * transiently (a long web search, a provider hiccup), and the fallback banner should not
   * be the answer the user sees for that. */
  const load = useCallback((refresh: boolean) => {
    if (!products.length) return;
    setLoading(true);
    setError("");
    setNotice("");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 150000);
    Promise.allSettled(products.map((p) =>
      fetch("/api/benchmarks", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product: p.label, detail: p.family, refresh }), signal: ctrl.signal,
      }).then(async (r) => {
        const body = (await r.json()) as Partial<Benchmarks>;
        return [p.segment, {
          live: body.live === true, summary: body.summary ?? FALLBACK.summary,
          benchmarks: body.benchmarks ?? [], sources: body.sources ?? [],
          retrieved_at: body.retrieved_at, cache: body.cache, error: body.error,
        }] as const;
      }))).then((results) => {
        const next: Record<string, Benchmarks> = {};
        for (const r of results) if (r.status === "fulfilled") next[r.value[0]] = r.value[1];
        setByProduct(next);
        if (!Object.keys(next).length) { setError("No benchmark service answered - check the server logs."); return; }
        if (!refresh && !retried.current[key] && Object.values(next).some((b) => !b.live)) {
          retried.current[key] = true;
          setNotice("First retrieval attempt came back without live rows - retrying once...");
          setTimeout(() => load(false), 1500);
          return;
        }
      }).catch((e) => setError(errText(e))).finally(() => { clearTimeout(timer); setLoading(false); });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setByProduct({}); load(false); }, [load]);

  const anyLive = Object.values(byProduct).some((b) => b.live);

  return (
    <div className="section"><div className="section-body">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6 }}>
        <div>
          <div className="micro" style={{ fontSize: 9, letterSpacing: 1.2, color: "#EB8C00", textTransform: "uppercase" }}>
            LIVE MARKET BENCHMARKS &middot; {products.length > 1 ? `${products.length} PICKED PRODUCTS` : (products[0]?.label ?? "").toUpperCase()}
          </div>
          <h3 style={{ margin: "2px 0", fontSize: 14 }}>
            {anyLive ? "Where the peers sit, by metric family - every bar cites its publisher" : "Reference ranges for the picked books - no live retrieval"}
          </h3>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <span className={`micro ${anyLive ? "" : "muted"}`}
                style={{ fontSize: 9.5, padding: "2px 8px", borderRadius: 999, border: "1px solid var(--line)",
                         color: anyLive ? "#4fd0d8" : "var(--text-dim)" }}>
            {loading ? "searching..." : anyLive ? "live web search" : "fallback ranges"}
          </span>
          <button className="btn ghost sm" onClick={() => load(true)} disabled={loading}
                  title="Re-runs the web search for changes; a failed re-check keeps the last good rows">refresh</button>
        </div>
      </div>

      {loading && !Object.keys(byProduct).length && <div className="micro muted">Searching the web for peer benchmarks - a first retrieval can take a minute; later loads come from the cache...</div>}
      {notice && !error && <div className="micro" style={{ color: "#E8B45A", fontSize: 10 }}>{notice}</div>}
      {error && <div className="micro" style={{ color: "#f59e0b", fontSize: 10 }}>{error}</div>}

      {products.filter((p) => byProduct[p.segment]).map((p) => {
        const b = byProduct[p.segment];
        const fams = families(b.benchmarks);
        return (
          <div key={p.segment} style={{ marginBottom: 12 }}>
            {products.length > 1 && (
              <div className="micro" style={{ fontSize: 9.5, color: "#d4af37", textTransform: "uppercase", letterSpacing: 0.8, margin: "6px 0 2px" }}>{p.label}</div>
            )}
            {/* The narrative: what the retrieval covers, then the so-what. Derived from the rows alone. */}
            <div style={{ borderLeft: "4px solid #D04A02", background: "#1E1712", padding: "7px 10px", margin: "6px 0 8px", fontSize: 11 }}>
              {narrative(b).map((line, i) => (
                <div key={i} style={{ marginTop: i === 0 ? 0 : 4 }}>{i === narrative(b).length - 1 ? <b>So what.</b> : null} {line}</div>
              ))}
            </div>
            <div className="micro muted" style={{ fontSize: 9, marginBottom: 6 }}>
              <span style={{ color: b.live ? STATUS_COLOR[b.cache ?? "none"] : "var(--text-dim)" }}>{cacheLine(b)}</span>
              {b.error && <span style={{ color: "#E8B45A" }}> - {b.error}</span>}
            </div>
            {fams.length > 0 ? (
              <div style={{ display: "grid", gap: 8 }}>
                {fams.map(({ family, rows }) => {
                  const visuals = metricVisuals(rows);
                  const textOnly = rows.filter((r) => !visuals.some((v) => v.metric === r.metric && v.bars.some((bar) => bar.row === r)));
                  return (
                    <div key={family}>
                      <div className="micro" style={{ fontSize: 9, color: "#d4af37", textTransform: "uppercase", letterSpacing: 0.8, margin: "2px 0 4px" }}>{family}</div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 6 }}>
                        {visuals.map((v) => (
                          <MetricCard key={v.metric} metric={v.metric} unit={v.unit} bars={v.bars} scale={v.scale} product={p.label} onAsk={onAsk} />
                        ))}
                      </div>
                      {textOnly.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                          {textOnly.map((r, i) => (
                            <button key={i} className="chip click" style={{ fontSize: 9 }}
                                    title={`${r.market} - as of ${r.as_of} - ${r.source_name || "unknown"}`}
                                    onClick={() => onAsk(`Benchmark check for ${p.label}: ${r.metric} is shown at ${r.value} (${r.market}, ${r.as_of}, source: ${r.source_name || "unknown"}). How does a book like ours compare?`)}>
                              {r.metric}: {r.value}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="micro muted" style={{ fontSize: 10 }}>
                {b.live ? "The search answered but returned no cited rows - hit refresh to try again." :
                  "Live, cited benchmarks need a web-search-capable provider key on the server (MISTRAL_API_KEY or ANTHROPIC_API_KEY); otherwise these are static reference ranges for a typical book of this kind."}
              </div>
            )}
            {b.benchmarks.length > 0 && (
              <details style={{ marginTop: 6 }}>
                <summary className="micro muted" style={{ fontSize: 9.5, cursor: "pointer" }}>
                  cited rows ({b.benchmarks.length}) - metric, market, value, as-of, source
                </summary>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10, marginTop: 4 }}>
                  <thead><tr>
                    {["METRIC", "MARKET", "VALUE", "AS OF", "SOURCE"].map((h) => (
                      <th key={h} className="micro muted" style={{ textAlign: "left", padding: "2px 6px", borderBottom: "1px solid var(--line-strong, #333)" }}>{h}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {b.benchmarks.map((r, i) => (
                      <tr key={i} onClick={() => onAsk(`Benchmark check for ${p.label}: ${r.metric} is shown at ${r.value} (${r.market}, ${r.as_of}, source: ${r.source_name || "unknown"}). How does a book like ours compare, and what would move the gap?`)}
                          style={{ cursor: "pointer" }} title="Click to ask the assistant about this row">
                        <td style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)" }}>{r.metric}</td>
                        <td className="muted" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)" }}>{r.market}</td>
                        <td className="mono" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", fontVariantNumeric: "tabular-nums" }}>{r.value}</td>
                        <td className="muted mono" style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", fontSize: 9.5 }}>{r.as_of}</td>
                        <td style={{ padding: "2px 6px", borderBottom: "1px solid var(--line)", maxWidth: 200 }}>
                          {r.url
                            ? <a href={r.url} target="_blank" rel="noreferrer" className="mono" style={{ fontSize: 9.5, color: "var(--cyan, #00e5ff)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "inline-block", maxWidth: 190 }} title={r.url}>{r.source_name || r.url}</a>
                            : <span className="muted mono" style={{ fontSize: 9.5 }}>{r.source_name}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {b.sources.length > 0 && (
                  <div className="micro muted" style={{ marginTop: 4, fontSize: 9 }}>
                    Sources: {b.sources.map((s, i) => (
                      <span key={i}>{i > 0 && " · "}{s.url
                        ? <a href={s.url} target="_blank" rel="noreferrer" style={{ color: "var(--cyan, #00e5ff)" }}>{s.name || s.url}</a>
                        : s.name}</span>
                    ))}
                  </div>
                )}
              </details>
            )}
          </div>
        );
      })}

      <div className="micro muted" style={{ marginTop: 8, fontSize: 9.5 }}>
        Source: the server retrieves once per product and serves its cache afterwards - the refresh button re-checks the
        web for changes, and a failed re-check keeps the last good rows. Fallback rows are reference ranges, not market
        data. Figures are for benchmarking only - verify against primary sources before any external use.
      </div>
    </div></div>
  );
}
