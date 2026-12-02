/** Live market benchmarks: peer figures for the focused product family, retrieved by web search
 * through the server (Mistral with web_search) and cited; a labelled reference-range fallback
 * when no key is configured or the search fails. Numbers carry their as-of and source. */
import { useCallback, useEffect, useState } from "react";
import { errText } from "../netGuard";

type BenchRow = { metric: string; market: string; value: string; as_of: string; source_name: string; url: string };
type Benchmarks = { live: boolean; summary: string; benchmarks: BenchRow[]; sources: { name: string; url: string }[] };

const FALLBACK: Benchmarks = {
  live: false,
  summary: "No benchmarks retrieved - showing static reference ranges, not market data.",
  benchmarks: [],
  sources: [],
};

export function BenchmarksSection({ product, productLabel, family, onAsk }: {
  product: string; productLabel: string; family: string; onAsk: (q: string) => void;
}) {
  const [data, setData] = useState<Benchmarks | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 70000);
    fetch("/api/benchmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product, detail: family }),
      signal: ctrl.signal,
    }).then(async (r) => {
      const body = (await r.json()) as Partial<Benchmarks>;
      setData({ live: body.live === true, summary: body.summary ?? FALLBACK.summary,
                benchmarks: body.benchmarks ?? [], sources: body.sources ?? [] });
    }).catch((e) => setError(errText(e))).finally(() => { clearTimeout(timer); setLoading(false); });
  }, [product, family]);

  useEffect(() => { setData(null); load(); }, [load]);

  const rows = data?.benchmarks ?? [];
  return (
    <div className="section"><div className="section-body">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 6 }}>
        <div>
          <div className="micro" style={{ fontSize: 9.5, letterSpacing: 1.2, color: "#EB8C00", textTransform: "uppercase" }}>
            LIVE MARKET BENCHMARKS &middot; {productLabel.toUpperCase()}
          </div>
          <h3 style={{ margin: "2px 0", fontSize: 15 }}>
            {data?.live ? "Peer figures retrieved from the web, each with its source and as-of" : "Reference ranges for this book - no live retrieval"}
          </h3>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <span className={`micro ${data?.live ? "" : "muted"}`}
                style={{ fontSize: 10, padding: "2px 8px", borderRadius: 999, border: "1px solid var(--line)",
                         color: data?.live ? "#22c55e" : "var(--text-dim)" }}>
            {loading ? "searching..." : data?.live ? "live web search" : "fallback ranges"}
          </span>
          <button className="btn ghost sm" onClick={load} disabled={loading}>refresh</button>
        </div>
      </div>

      <p className="muted" style={{ margin: "4px 0 8px", fontSize: 12 }}>
        {data?.summary ?? FALLBACK.summary}
      </p>

      {loading && !rows.length && <div className="micro muted">Searching the web for peer benchmarks...</div>}
      {error && <div className="micro" style={{ color: "#f59e0b", fontSize: 10.5 }}>{error}</div>}

      {rows.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
          <thead><tr>
            {["METRIC", "MARKET", "VALUE", "AS OF", "SOURCE"].map((h) => (
              <th key={h} className="micro muted" style={{ textAlign: "left", padding: "3px 6px", borderBottom: "1px solid var(--line-strong, #333)" }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)" }}>{r.metric}</td>
                <td className="muted" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)" }}>{r.market}</td>
                <td className="mono" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", fontVariantNumeric: "tabular-nums" }}>{r.value}</td>
                <td className="muted mono" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", fontSize: 10 }}>{r.as_of}</td>
                <td style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", maxWidth: 220 }}>
                  {r.url
                    ? <a href={r.url} target="_blank" rel="noreferrer" className="mono" style={{ fontSize: 10, color: "var(--cyan, #00e5ff)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "inline-block", maxWidth: 200 }} title={r.url}>{r.source_name || r.url}</a>
                    : <span className="muted mono" style={{ fontSize: 10 }}>{r.source_name}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data?.sources && data.sources.length > 0 && (
        <div className="micro muted" style={{ marginTop: 6, fontSize: 10 }}>
          Sources: {data.sources.map((s, i) => (
            <span key={i}>{i > 0 && " · "}{s.url
              ? <a href={s.url} target="_blank" rel="noreferrer" style={{ color: "var(--cyan, #00e5ff)" }}>{s.name || s.url}</a>
              : s.name}</span>
          ))}
        </div>
      )}

      {!loading && !rows.length && !error && (
        <div className="micro muted" style={{ fontSize: 10.5 }}>
          Configure MISTRAL_API_KEY on the server to retrieve live, cited benchmarks; otherwise these are static
          reference ranges for a typical book of this kind.
        </div>
      )}

      {!loading && rows.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <button className="btn ghost sm"
                  onClick={() => onAsk(`Benchmark check for ${productLabel}: the screen shows ${rows.map((r) => `${r.metric} at ${r.value} (${r.market})`).join("; ")}. How does a book like ours compare, and what would move the gap?`)}>
            ask the assistant about these benchmarks
          </button>
        </div>
      )}

      <div className="micro muted" style={{ marginTop: 8, fontSize: 10.5 }}>
        Source: live retrieval cites each row&apos;s publisher and as-of date; fallback rows are reference ranges, not
        market data. Figures are for benchmarking only - verify against primary sources before any external use.
      </div>
    </div></div>
  );
}
