import { describe, expect, it } from "vitest";
import { handleBenchmarks, CACHE_TTL_MS, type BenchmarksPayload } from "../server/benchmarks";
import { cacheLine, families, metricVisuals, narrative, parseValue, type BenchRow } from "../src/benchmarksView";

type ParsedRow = { metric: string; market: string; value: string; as_of: string; source_name: string; url: string };
type EngineParsed = { summary: string; benchmarks: ParsedRow[]; sources: { name: string; url: string }[] };
const LIVE_ROWS: ParsedRow[] = [
  { metric: "Net interest margin", market: "RBC", value: "2.14%", as_of: "Q4 2026", source_name: "RBC Q4 2026 results", url: "https://rbc.com/ir" },
  { metric: "Net interest margin", market: "TD", value: "1.86%", as_of: "Q4 2026", source_name: "TD IR", url: "https://td.com/ir" },
  { metric: "CET1 capital ratio", market: "Big Five", value: "13.1% - 14.2%", as_of: "Q4 2026", source_name: "OSFI", url: "https://osfi-bsif.gc.ca" },
  { metric: "Total PCL ratio", market: "Big Five", value: "48 bps", as_of: "Q4 2026", source_name: "CIBC IR", url: "https://cibc.com" },
];

const okEngine = (): EngineParsed => ({ summary: "Big Five Q4 2026.", benchmarks: LIVE_ROWS, sources: [{ name: "RBC IR", url: "https://rbc.com/ir" }] });

const respond = async (engines: Parameters<typeof handleBenchmarks>[0], cache: Map<string, { payload: BenchmarksPayload; retrievedAt: number }>, body: unknown) =>
  handleBenchmarks(engines, cache, body as { product?: string; detail?: string; refresh?: boolean });

describe("benchmarks cache", () => {
  it("retrieves once: the second plain call serves the cache and never calls the engine again", async () => {
    let calls = 0;
    const engines = [async () => { calls += 1; return okEngine(); }];
    const cache = new Map<string, { payload: BenchmarksPayload; retrievedAt: number }>();
    const first = await respond(engines, cache, { product: "Retail credit card", detail: "CARD" });
    expect(first.live).toBe(true);
    expect(first.cache).toBe("none");
    expect(calls).toBe(1);
    const second = await respond(engines, cache, { product: "Retail credit card", detail: "CARD" });
    expect(second.cache).toBe("fresh");
    expect(second.benchmarks).toEqual(first.benchmarks);
    expect(calls).toBe(1);
    // a different product is a different cache entry and does search
    await respond(engines, cache, { product: "Residential mortgage", detail: "MORTGAGE" });
    expect(calls).toBe(2);
  });

  it("refresh is the only thing that re-checks, and a failed re-check keeps the last good rows", async () => {
    let calls = 0;
    let fail = false;
    const engines = [async () => { calls += 1; if (fail) throw new Error("Mistral search failed (500)"); return okEngine(); }];
    const cache = new Map<string, { payload: BenchmarksPayload; retrievedAt: number }>();
    await respond(engines, cache, { product: "Retail credit card", detail: "CARD" });
    const revalidated = await respond(engines, cache, { product: "Retail credit card", detail: "CARD", refresh: true });
    expect(revalidated.cache).toBe("revalidated");
    expect(calls).toBe(2);
    fail = true;
    const kept = await respond(engines, cache, { product: "Retail credit card", detail: "CARD", refresh: true });
    expect(kept.cache).toBe("stale-kept");
    expect(kept.live).toBe(true);
    expect(kept.benchmarks).toHaveLength(4);
    expect(kept.error ?? "").toMatch(/re-check failed/i);
    expect(calls).toBe(3);
  });

  it("a stale cache still answers a plain call without searching, and is labelled stale", async () => {
    const engines = [async () => okEngine()];
    const cache = new Map<string, { payload: BenchmarksPayload; retrievedAt: number }>();
    const payload = await respond(engines, cache, { product: "Retail credit card", detail: "CARD" });
    cache.set("Retail credit card::CARD", { payload, retrievedAt: Date.now() - CACHE_TTL_MS - 1000 });
    const stale = await respond(engines, cache, { product: "Retail credit card", detail: "CARD" });
    expect(stale.cache).toBe("stale");
    expect(stale.live).toBe(true);
  });

  it("with no engine answering and no cache, the fallback is honest about the reason and never claims live", async () => {
    const engines = [async () => { throw new Error("no-mistral-key"); }, async () => { throw new Error("no-anthropic-key"); }];
    const out = await respond(engines, new Map(), { product: "Retail credit card", detail: "CARD" });
    expect(out.live).toBe(false);
    expect(out.summary).toMatch(/Configure a web-search-capable provider key/);
    expect(out.benchmarks.every((r) => !r.live && r.as_of === "reference range")).toBe(true);
    expect(out.cache).toBeUndefined();
  });

  it("an account without web search does not get the configure-a-key banner - the summary names the real reason", async () => {
    const unsupported = () => { throw new Error("The Mistral account does not support web search (the provider rejected its web_search tool), so live retrieval runs on the secondary engine"); };
    const out = await respond([unsupported, async () => { throw new Error("Claude search failed (500)"); }], new Map(), { product: "Retail credit card", detail: "CARD" });
    expect(out.live).toBe(false);
    expect(out.summary).toMatch(/does not support web search/);
    expect(out.summary).not.toMatch(/Configure a/);
    expect(out.summary).toMatch(/secondary engine failed/);
  });

  it("the chain moves past an unsupported Mistral engine and serves the secondary engine's live rows", async () => {
    const unsupported = () => { throw new Error("The Mistral account does not support web search (the provider rejected its web_search tool), so live retrieval runs on the secondary engine"); };
    const out = await respond([unsupported, async () => okEngine()], new Map(), { product: "Retail credit card", detail: "CARD" });
    expect(out.live).toBe(true);
    expect(out.benchmarks).toHaveLength(4);
  });
});

describe("benchmarks view shaping", () => {
  const rows: BenchRow[] = [
    { metric: "Net interest margin", market: "RBC", value: "2.14%", as_of: "Q4 2026", source_name: "RBC IR", url: "https://rbc.com" },
    { metric: "Return on equity", market: "Big Five", value: "12.5% - 14.5%", as_of: "Q4 2026", source_name: "OSFI", url: "https://osfi.gc.ca" },
    { metric: "CET1 capital ratio", market: "Big Five", value: "13.1% - 14.2%", as_of: "Q4 2026", source_name: "OSFI", url: "https://osfi.gc.ca" },
    { metric: "Total PCL ratio", market: "Big Five", value: "40 - 55 bps", as_of: "Q4 2026", source_name: "CIBC IR", url: "https://cibc.com" },
    { metric: "Receivables days outstanding (DSO)", market: "Large corporates", value: "35 - 50 days", as_of: "reference range", source_name: "VOLT reference range (not live)", url: "" },
    { metric: "Overdue share of open invoices", market: "Large corporates", value: "under 10% by count", as_of: "reference range", source_name: "VOLT reference range (not live)", url: "" },
    { metric: "Something unparsable", market: "x", value: "improving, broadly", as_of: "n/a", source_name: "y", url: "https://y" },
  ];

  it("parseValue reads ranges, points, ceilings and units out of published text", () => {
    expect(parseValue("2.14%")).toEqual({ lo: 2.14, hi: 2.14, unit: "%" });
    expect(parseValue("12.5% - 14.5%")).toEqual({ lo: 12.5, hi: 14.5, unit: "%" });
    expect(parseValue("40 - 55 bps")).toEqual({ lo: 40, hi: 55, unit: "bps" });
    expect(parseValue("35 - 50 days")).toEqual({ lo: 35, hi: 50, unit: "days" });
    expect(parseValue("under 10% by count")).toEqual({ lo: 0, hi: 10, unit: "%" });
    expect(parseValue("improving, broadly")).toBeNull();
  });

  it("families group the rows into the KPI catalog families, in catalog order", () => {
    const fams = families(rows.filter((r) => r.url));
    expect(fams.map((f) => f.family)).toEqual(["Profitability & efficiency", "Capital", "Credit quality", "Other"]);
    expect(fams[0].rows.map((r) => r.metric)).toEqual(["Net interest margin", "Return on equity"]);
    expect(families([{ ...rows[0], metric: "Odd thing" }]).map((f) => f.family)).toEqual(["Other"]);
  });

  it("metricVisuals put every parseable row of a metric on one shared scale and skip what does not parse", () => {
    const nim = metricVisuals([{ metric: "Net interest margin", market: "RBC", value: "2.14%", as_of: "", source_name: "", url: "u" },
                               { metric: "Net interest margin", market: "TD", value: "1.86%", as_of: "", source_name: "", url: "u" }]);
    expect(nim).toHaveLength(1);
    expect(nim[0].bars).toHaveLength(2);
    expect(nim[0].unit).toBe("%");
    expect(nim[0].scale).toBeCloseTo(2.14 * 1.2, 5);
    // the unparsable metric produces no bars - it stays a text chip, never a fake bar
    expect(metricVisuals([rows[6]])).toHaveLength(0);
    // "under 10%" draws as a 0..10 band, not a point at zero
    const overdue = metricVisuals([rows[5]]);
    expect(overdue[0].bars[0]).toMatchObject({ lo: 0, hi: 10 });
  });

  it("the narrative states only what the retrieval returned, and the fallback never pretends to be live", () => {
    const live = narrative({ live: true, summary: "s", benchmarks: rows.filter((r) => r.url), sources: [] });
    expect(live[0]).toMatch(/5 cited figures across 5 metrics/);
    expect(live.join(" ")).toMatch(/verify each figure against the publisher/);
    const fallback = narrative({ live: false, summary: "s", benchmarks: rows, sources: [], error: "no key" });
    expect(fallback[0]).toMatch(/reference ranges, not market data/);
    expect(narrative({ live: true, summary: "s", benchmarks: [], sources: [] })[0]).toMatch(/never invents/);
  });

  it("cacheLine tells the truth about what was searched and what was served from cache", () => {
    const at = "2026-12-03T10:00:00.000Z";
    expect(cacheLine({ live: false, summary: "", benchmarks: [], sources: [] })).toMatch(/no live retrieval/);
    expect(cacheLine({ live: true, summary: "", benchmarks: [], sources: [], retrieved_at: at, cache: "fresh" })).toMatch(/did not search again/);
    expect(cacheLine({ live: true, summary: "", benchmarks: [], sources: [], retrieved_at: at, cache: "revalidated" })).toMatch(/re-checked/);
    expect(cacheLine({ live: true, summary: "", benchmarks: [], sources: [], retrieved_at: at, cache: "stale-kept" })).toMatch(/re-check failed/);
  });
});
