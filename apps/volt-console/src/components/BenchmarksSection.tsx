/** Live market benchmarks: peer figures for the picked product families, retrieved by web search
 * through the server (Mistral with web_search) and cited; a labelled reference-range fallback
 * when no key is configured or the search fails. One request per picked product; every number
 * carries its as-of and source. */
import { useCallback, useEffect, useState } from "react";
import { errText } from "../netGuard";
import type { DesignerProduct } from "./SolutionDesigner";

type BenchRow = { metric: string; market: string; value: string; as_of: string; source_name: string; url: string };
type Benchmarks = { live: boolean; summary: string; benchmarks: BenchRow[]; sources: { name: string; url: string }[] };

const FALLBACK: Benchmarks = {
  live: false,
  summary: "Reference ranges for a Tier-1 bank book - not live figures. Live retrieval needs a web-search-capable provider key (MISTRAL_API_KEY or ANTHROPIC_API_KEY) on the server.",
  benchmarks: [],
  sources: [],
};

export function BenchmarksSection({ products, onAsk }: { products: DesignerProduct[]; onAsk: (q: string) => void }) {
  const [byProduct, setByProduct] = useState<Record<string, Benchmarks>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const key = products.map((p) => p.segment).join(",");

  const load = useCallback(() => {
    if (!products.length) return;
    setLoading(true);
    setError("");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 70000);
    Promise.allSettled(products.map((p) =>
      fetch("/api/benchmarks", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product: p.label, detail: p.family }), signal: ctrl.signal,
      }).then(async (r) => {
        const body = (await r.json()) as Partial<Benchmarks>;
        return [p.segment, {
          live: body.live === true, summary: body.summary ?? FALLBACK.summary,
          benchmarks: body.benchmarks ?? [], sources: body.sources ?? [],
        }] as const;
      }))).then((results) => {
        const next: Record<string, Benchmarks> = {};
        for (const r of results) if (r.status === "fulfilled") next[r.value[0]] = r.value[1];
        setByProduct(next);
        if (!Object.keys(next).length) setError("No benchmark service answered - check the server logs.");
      }).catch((e) => setError(errText(e))).finally(() => { clearTimeout(timer); setLoading(false); });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setByProduct({}); load(); }, [load]);

  const anyLive = Object.values(byProduct).some((b) => b.live);
  const rowsTotal = Object.values(byProduct).reduce((a, b) => a + b.benchmarks.length, 0);

  return (
    <div className="section"><div className="section-body">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6 }}>
        <div>
          <div className="micro" style={{ fontSize: 9, letterSpacing: 1.2, color: "#EB8C00", textTransform: "uppercase" }}>
            LIVE MARKET BENCHMARKS &middot; {products.length > 1 ? `${products.length} PICKED PRODUCTS` : (products[0]?.label ?? "").toUpperCase()}
          </div>
          <h3 style={{ margin: "2px 0", fontSize: 14 }}>
            {anyLive ? "Peer figures retrieved from the web, each with its source and as-of" : "Reference ranges for the picked books - no live retrieval"}
          </h3>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <span className={`micro ${anyLive ? "" : "muted"}`}
                style={{ fontSize: 9.5, padding: "2px 8px", borderRadius: 999, border: "1px solid var(--line)",
                         color: anyLive ? "#22c55e" : "var(--text-dim)" }}>
            {loading ? "searching..." : anyLive ? "live web search" : "fallback ranges"}
          </span>
          <button className="btn ghost sm" onClick={load} disabled={loading}>refresh</button>
        </div>
      </div>

      {loading && !rowsTotal && <div className="micro muted">Searching the web for peer benchmarks...</div>}
      {error && <div className="micro" style={{ color: "#f59e0b", fontSize: 10 }}>{error}</div>}

      {products.filter((p) => byProduct[p.segment]).map((p) => {
        const b = byProduct[p.segment];
        return (
          <div key={p.segment} style={{ marginBottom: 10 }}>
            {products.length > 1 && (
              <div className="micro" style={{ fontSize: 9.5, color: C.gold, textTransform: "uppercase", letterSpacing: 0.8, margin: "6px 0 2px" }}>{p.label}</div>
            )}
            <p className="muted" style={{ margin: "2px 0 6px", fontSize: 11 }}>{b.summary}</p>
            {b.benchmarks.length > 0 && (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10.5 }}>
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
            )}
            {b.sources.length > 0 && (
              <div className="micro muted" style={{ marginTop: 4, fontSize: 9 }}>
                Sources: {b.sources.map((s, i) => (
                  <span key={i}>{i > 0 && " · "}{s.url
                    ? <a href={s.url} target="_blank" rel="noreferrer" style={{ color: "var(--cyan, #00e5ff)" }}>{s.name || s.url}</a>
                    : s.name}</span>
                ))}
              </div>
            )}
            {b.benchmarks.length > 0 && (
              <button className="btn ghost sm" style={{ marginTop: 6 }}
                      onClick={() => onAsk(`Benchmark review for ${p.label}: the screen shows ${b.benchmarks.map((r) => `${r.metric} at ${r.value} (${r.market})`).join("; ")}. Where is our book most exposed against these, and which two would you fix first?`)}>
                ask the assistant about these benchmarks
              </button>
            )}
          </div>
        );
      })}

      {!loading && !rowsTotal && !error && (
        <div className="micro muted" style={{ fontSize: 10 }}>
          Live, cited benchmarks need a web-search-capable provider key on the server (MISTRAL_API_KEY or
          ANTHROPIC_API_KEY); otherwise these are static reference ranges for a typical book of this kind.
        </div>
      )}

      <div className="micro muted" style={{ marginTop: 8, fontSize: 9.5 }}>
        Source: live retrieval cites each row&apos;s publisher and as-of date; fallback rows are reference ranges, not
        market data. Figures are for benchmarking only - verify against primary sources before any external use.
      </div>
    </div></div>
  );
}

const C = { cyan: "#00e5ff", gold: "#d4af37", amber: "#f59e0b" };
