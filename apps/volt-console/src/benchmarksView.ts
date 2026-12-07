/** Pure shaping for the Live Market Benchmarks view: metric families (in the spirit of the peer
 * analytics KPI catalog - profitability, capital, credit quality, liquidity, working capital),
 * value parsing for the range bars, and the narrative built from the retrieved rows alone.
 * Nothing here invents a figure: what the retrieval did not return, the narrative does not state. */

export interface BenchRow { metric: string; market: string; value: string; as_of: string; source_name: string; url: string }
export interface Benchmarks {
  live: boolean; summary: string; benchmarks: BenchRow[]; sources: { name: string; url: string }[];
  retrieved_at?: string; cache?: "none" | "fresh" | "revalidated" | "stale" | "stale-kept"; error?: string;
}

/** The metric families the cards group by, mirroring the peer-analytics KPI families. */
const FAMILY_RULES: [RegExp, string][] = [
  [/net interest margin|return on equity|return on assets|cost-to-income|efficiency|pre-provision/i, "Profitability & efficiency"],
  [/CET1|capital|leverage/i, "Capital"],
  [/PCL|impaired|write-off|arrears|allowance/i, "Credit quality"],
  [/liquidity|LCR|NSFR|funding|deposit/i, "Liquidity & funding"],
  [/DSO|DPO|receivables|payables|invoice/i, "Working capital"],
];

export function familyOf(metric: string): string {
  for (const [re, family] of FAMILY_RULES) if (re.test(metric)) return family;
  return "Other";
}

/** The metric families present in a payload, in catalog order. */
export function families(rows: BenchRow[]): { family: string; rows: BenchRow[] }[] {
  const order = ["Profitability & efficiency", "Capital", "Credit quality", "Liquidity & funding", "Working capital", "Other"];
  const byFamily = new Map<string, BenchRow[]>();
  for (const r of rows) {
    const f = familyOf(r.metric);
    byFamily.set(f, [...(byFamily.get(f) ?? []), r]);
  }
  return order.filter((f) => byFamily.has(f)).map((family) => ({ family, rows: byFamily.get(family) ?? [] }));
}

/** A parsed published value: the numbers in the text, their unit, and whether the text carries a
 * range. "2.0% - 2.4%" parses to {lo:2, hi:2.4, unit:"%"}; "40 - 55 bps" to {lo:40, hi:55,
 * unit:"bps"}; "under 10% by count" to {lo:0, hi:10, unit:"%"}; unparseable text yields null. */
export function parseValue(value: string): { lo: number; hi: number; unit: string } | null {
  const text = value.replace(/,/g, " ");
  const unitMatch = text.match(/\d\s*(%|bps|basis points|days|x)(?![a-z0-9])/i);
  const unit = unitMatch ? (unitMatch[1].toLowerCase() === "basis points" ? "bps" : unitMatch[1].toLowerCase()) : "";
  const nums = [...text.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0])).filter((n) => Number.isFinite(n));
  if (!nums.length) return null;
  if (/under|below|less than|up to|max/i.test(text) && nums.length === 1) return { lo: 0, hi: nums[0], unit };
  if (nums.length === 1) return { lo: nums[0], hi: nums[0], unit };
  const [a, b] = nums;
  return { lo: Math.min(a, b), hi: Math.max(a, b), unit };
}

/** One metric's visual: its rows, the parsed span of every row, and the bar scale. */
export interface MetricVisual { metric: string; bars: { row: BenchRow; lo: number; hi: number }[]; scale: number; unit: string }

/** The per-metric bars for a family: every row that parses, on one shared scale (the largest upper
 * bound of the metric, padded a fifth); rows that do not parse stay text-only and never fake a bar. */
export function metricVisuals(rows: BenchRow[]): MetricVisual[] {
  const byMetric = new Map<string, BenchRow[]>();
  for (const r of rows) byMetric.set(r.metric, [...(byMetric.get(r.metric) ?? []), r]);
  const out: MetricVisual[] = [];
  for (const [metric, metricRows] of byMetric) {
    const bars = metricRows
      .map((row) => ({ row, parsed: parseValue(row.value) }))
      .filter((b): b is { row: BenchRow; parsed: { lo: number; hi: number; unit: string } } => b.parsed !== null)
      .map((b) => ({ row: b.row, lo: b.parsed.lo, hi: b.parsed.hi, unit: b.parsed.unit }));
    if (!bars.length) continue;
    const scale = Math.max(...bars.map((b) => b.hi)) * 1.2 || 1;
    const unit = bars.find((b) => b.unit)?.unit ?? "";
    out.push({ metric, bars: bars.map(({ row, lo, hi }) => ({ row, lo, hi })), scale, unit });
  }
  return out;
}

/** The cache-status line: what the panel is showing and when it was retrieved. */
export function cacheLine(b: Benchmarks): string {
  if (!b.live) return "no live retrieval - reference ranges";
  const at = b.retrieved_at ? new Date(b.retrieved_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  switch (b.cache) {
    case "fresh": return `cached from ${at} - opening the panel did not search again`;
    case "revalidated": return `re-checked ${at} - any changes the web carried are in`;
    case "stale": return `cached from ${at} - refresh to look for changes`;
    case "stale-kept": return `re-check failed - still showing the ${at} retrieval`;
    default: return at ? `retrieved ${at}` : "retrieved now";
  }
}

/** The narrative under the cards: what the retrieval covers and what to challenge, derived only
 * from the rows and sources actually returned - the fallback states plainly that it is not live. */
export function narrative(b: Benchmarks): string[] {
  const rows = b.benchmarks;
  if (!rows.length) return ["Nothing to narrate yet: the retrieval returned no cited rows, and this panel never invents a figure."];
  const metrics = [...new Set(rows.map((r) => r.metric))];
  const publishers = [...new Set(rows.map((r) => r.source_name).filter(Boolean))];
  const asOfs = [...new Set(rows.map((r) => r.as_of).filter((a) => a && a !== "reference range"))];
  const live = rows.filter((r) => r.url);
  const lines: string[] = [];
  if (b.live) {
    lines.push(`${rows.length} cited figures across ${metrics.length} metrics, from ${publishers.length || "their"} publisher${publishers.length === 1 ? "" : "s"}${asOfs.length ? ` - reporting periods ${asOfs.slice(0, 3).join(", ")}` : ""}.`);
    lines.push(`Every figure links to the page that published it${live.length < rows.length ? ` (${rows.length - live.length} row${rows.length - live.length === 1 ? "" : "s"} arrived without a link and are labelled reference rows)` : ""}; click any bar to ask how our book compares and what would move the gap.`);
  } else {
    lines.push(`These are reference ranges, not market data: ${metrics.length} metrics for a typical Tier-1 book. No live search ran${b.error ? ` (${b.error})` : ""}.`);
  }
  lines.push("So what: benchmarking only - before any external use, verify each figure against the publisher's own results, and let the assistant tie the gaps back to our book's actuals.");
  return lines;
}
