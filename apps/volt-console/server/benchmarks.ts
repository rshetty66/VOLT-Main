/** Market benchmarks for the Solution Architect screen: live, cited figures for the metrics a
 * product's book is judged on (NIM, ROE, CET1, cost-to-income, PCL, LCR), searched on the open web
 * - peer results and investor-relations pages. Mistral with its web-search tool goes first; Claude
 * with its server-side web search is the second engine, so a Mistral account that refuses its own
 * web-search tool still yields live figures. Only when no provider can search does the route answer
 * with clearly-labelled reference ranges instead of pretending to be live. Nothing here invents a
 * figure: every live row carries the source that published it, and every fallback row says it is a
 * reference range. */
import express from "express";
import { BASE_URL, keyFor } from "./providers";

export interface BenchmarkRow {
  metric: string; market: string; value: string; as_of: string;
  source_name: string; url: string; live: boolean;
}
/** How the answer was produced: fresh = served from a recent cache with no search at all;
 * revalidated = the refresh button re-ran the search; stale-kept = the re-search failed and the
 * last good retrieval is served instead; none = retrieved now for the first time. */
export type CacheState = "none" | "fresh" | "revalidated" | "stale" | "stale-kept";
export interface BenchmarksPayload {
  live: boolean; product: string; summary: string; benchmarks: BenchmarkRow[];
  sources: { name: string; url: string }[]; error?: string;
  retrieved_at?: string; cache?: CacheState;
}

/** The metrics a banking product's book is judged on, with the fallback reference ranges. `fallback`
 * rows are broad, conservative ranges for a Tier-1 bank book - labelled as references, never as live. */
const METRICS: { metric: string; fallback: string; market: string }[] = [
  { metric: "Net interest margin", fallback: "2.0% - 2.4%", market: "Tier-1 banks, latest reported quarter" },
  { metric: "Return on equity", fallback: "10% - 13%", market: "Tier-1 banks, latest reported full year" },
  { metric: "Cost-to-income (efficiency) ratio", fallback: "52% - 58%", market: "Tier-1 banks, latest reported full year" },
  { metric: "CET1 capital ratio", fallback: "12.5% - 14.5% (OSFI D-SIB minimum 11.5%)", market: "Canadian D-SIBs, latest reported quarter" },
  { metric: "Total PCL ratio", fallback: "40 - 55 bps", market: "Tier-1 banks, latest reported quarter" },
  { metric: "Liquidity coverage ratio", fallback: "125% - 140% (OSFI minimum 100%)", market: "Canadian D-SIBs, latest reported quarter" },
  // Working-capital ageing, in the spirit of the invoice-tracker dashboards: the loaded model's
  // fsdm_f_invoice carries n_days_outstanding and status, so both are computable once row access lands.
  { metric: "Receivables days outstanding (DSO)", fallback: "35 - 50 days", market: "Large corporates, latest reported year" },
  { metric: "Payables days outstanding (DPO)", fallback: "30 - 45 days", market: "Large corporates, latest reported year" },
  { metric: "Overdue share of open invoices", fallback: "under 10% by count", market: "Large corporates, typical operating range" },
];

const SYSTEM_PROMPT =
  "You are a Bank Deputy CFO briefing the CFO on where a product book sits against the market. " +
  "Use web search to find CURRENT published figures - peer bank results and investor-relations pages (quarterly reports, annual reports, IR fact sheets) - for the metrics listed. " +
  'Return STRICTLY VALID JSON with exactly three keys: {"summary": one sentence, "benchmarks": [{"metric", "market", "value", "as_of", "source_name", "url"}], "sources": [{"name", "url"}]}. ' +
  "Rules: every benchmark row must cite the page that published the figure in source_name and url; " +
  "value carries the number exactly as published with its unit (% or bps); " +
  "as_of names the reporting period (for example 'Q3 2026'); prefer the bank's own IR pages and regulator publications over news aggregators; " +
  "if a figure cannot be found, omit that row - never estimate or invent one.";

/** Thrown when the Mistral org is not provisioned for web search at all (code 1800 on
 * chat/completions, 403 "Use Managed Agents instead" on agent creation) - a permanent property of
 * the account, not a transient failure, so the message must not ask anyone to configure a key. */
const WEB_SEARCH_UNSUPPORTED = new Error(
  "The Mistral account does not support web search (the provider rejected its web_search tool), so live retrieval runs on the secondary engine");

/** The fallback summary names the actual reason: a missing key asks to be configured; an account
 * without web search says so; anything else (a failed call, a timeout) says live retrieval is
 * unavailable now. */
function fallbackSummary(error?: string): string {
  if (!error || /no-mistral-key|no-anthropic-key/i.test(error))
    return "Reference ranges for a Tier-1 bank book - not live figures. Configure a web-search-capable provider key (MISTRAL_API_KEY or ANTHROPIC_API_KEY) on the server to search current peer and investor-relations results.";
  if (/does not support web search/i.test(error)) {
    const rest = error.replace(/.*does not support web search[^;)]*[;)]?\s*/i, "").trim();
    return `Reference ranges for a Tier-1 bank book - not live figures. Live retrieval is unavailable right now: the Mistral account does not support web search${rest ? `, and the secondary engine failed (${rest})` : ""}; showing reference ranges instead.`;
  }
  return `Reference ranges for a Tier-1 bank book - not live figures. Live retrieval is unavailable right now (${error}); showing reference ranges instead.`;
}

function fallbackPayload(product: string, error?: string): BenchmarksPayload {
  return {
    live: false,
    product,
    summary: fallbackSummary(error),
    benchmarks: METRICS.map((m) => ({
      metric: m.metric, market: m.market, value: m.fallback, as_of: "reference range",
      source_name: "VOLT reference range (not live)", url: "", live: false,
    })),
    sources: [],
    ...(error ? { error } : {}),
  };
}

/** One live retrieval attempt per provider; the route tries them in order and only then falls
 * back to the reference ranges. */

type Parsed = { summary?: string; benchmarks?: Omit<BenchmarkRow, "live">[]; sources?: { name: string; url: string }[] };

/** A retrieval engine: one provider's web-search call. Injectable so tests can stub it. */
type BenchmarkEngine = (product: string, detail: string) => Promise<Parsed>;

const USER_PROMPT = (product: string, detail: string) =>
  `Product: ${product}. ${detail} ` +
  `Find current market benchmarks for these metrics: ${METRICS.map((m) => m.metric).join("; ")}. ` +
  `Include the bank's own investor-relations results and at least two peer banks where the product's metrics are disclosed.`;

/** Set once this account's Mistral org rejects the web_search tool (code 1800, "WebSearchTool
 * connector is not supported" - also 403 on agent creation). The rejection is instant and permanent
 * for the org, so after the first refusal the engine short-circuits instead of calling the API again. */
let mistralWebSearchUnsupported = false;

/** Mistral's chat-completions with the platform's server-side web_search tool. Throws with the
 * API's status and message so the route can tell "no key" from "tool not supported". */
async function mistralBenchmarks(product: string, detail: string): Promise<Parsed> {
  const key = keyFor("mistral");
  if (!key) throw new Error("no-mistral-key");
  if (mistralWebSearchUnsupported) throw new Error(WEB_SEARCH_UNSUPPORTED.message);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 60_000);
  try {
    const r = await fetch(`${BASE_URL.mistral}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.VOLT_MODEL_MISTRAL || "mistral-large-4-0",
        temperature: 0.2,
        response_format: { type: "json_object" },
        tools: [{ type: "web_search" }],
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: USER_PROMPT(product, detail) },
        ],
      }),
      signal: ac.signal,
    });
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      if (/connector is not supported|invalid_tools|"code":\s*1800/i.test(body)) {
        mistralWebSearchUnsupported = true;
        throw new Error(WEB_SEARCH_UNSUPPORTED.message);
      }
      throw new Error(`Mistral search failed (${r.status})`);
    }
    const data = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    return JSON.parse(data.choices?.[0]?.message?.content ?? "{}") as Parsed;
  } finally {
    clearTimeout(timer);
  }
}

/** Claude with the server-side web_search tool - the second engine, so a Mistral account that
 * refuses its own web-search tool still yields live, cited figures. The answer comes back as text
 * (fenced or bare JSON), not response_format, so the fences are stripped before parsing. */
async function anthropicBenchmarks(product: string, detail: string): Promise<Parsed> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("no-anthropic-key");
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 90_000);
  try {
    const msg = await new Anthropic().messages.create({
      model: process.env.VOLT_MODEL_SONNET || "claude-sonnet-5-5",
      max_tokens: 12000,
      system: SYSTEM_PROMPT,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 8 } as never],
      messages: [{ role: "user", content: USER_PROMPT(product, detail) }],
    }, { signal: ac.signal });
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.type === "text" ? b.text : "").join("").trim();
    if (!text) throw new Error(`Claude search returned no answer text (stop reason: ${msg.stop_reason}) - raise the token budget or narrow the ask`);
    return JSON.parse(text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")) as Parsed;
  } finally {
    clearTimeout(timer);
  }
}

/** The live payload from a parsed result, dropping any row without a source URL - a live row must cite. */
function livePayload(product: string, parsed: Parsed): BenchmarksPayload {
  const rows = (parsed.benchmarks ?? []).filter((b) => b.url).map((b) => ({ ...b, live: true }));
  if (!rows.length) throw new Error("The search returned no cited benchmark rows");
  return {
    live: true, product,
    summary: parsed.summary ?? "",
    benchmarks: rows,
    sources: (parsed.sources ?? []).filter((s) => s.url),
  };
}

/** A cached live retrieval: the payload plus when it was retrieved. */
interface CacheEntry { payload: BenchmarksPayload; retrievedAt: number }

/** Cache time-to-live: past this age a plain call reports the cache as stale (still served, so the
 * page never re-searches just by being opened); only the refresh button re-runs the search. */
export const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const cacheKey = (product: string, detail: string) => `${product}::${detail}`;

/** The route body, factored for tests: engines injectable, cache passed in. A plain call serves
 * the cache with no search at all (retrieve once, then only the refresh looks for changes);
 * refresh re-runs the engines and keeps the last good data when the re-search fails. */
export async function handleBenchmarks(engines: BenchmarkEngine[], cache: Map<string, CacheEntry>,
                                       body: { product?: string; detail?: string; refresh?: boolean }): Promise<BenchmarksPayload> {
  const product = String(body?.product ?? "the selected product");
  const detail = String(body?.detail ?? "");
  const key = cacheKey(product, detail);
  const hit = cache.get(key);
  const fresh = hit ? Date.now() - hit.retrievedAt < CACHE_TTL_MS : false;
  if (hit && !body?.refresh) {
    return { ...hit.payload, cache: fresh ? "fresh" : "stale" };
  }
  const reasons: string[] = [];
  for (const attempt of engines) {
    try {
      const parsed = await attempt(product, detail);
      const payload = livePayload(product, parsed);
      const entry: CacheEntry = { payload, retrievedAt: Date.now() };
      cache.set(key, entry);
      return { ...payload, retrieved_at: new Date(entry.retrievedAt).toISOString(), cache: hit ? "revalidated" : "none" };
    } catch (e) {
      reasons.push(e instanceof Error ? e.message : String(e));
    }
  }
  if (hit) {
    return { ...hit.payload, cache: "stale-kept",
             error: `The re-check failed (${reasons.join("; ")}); showing the last good retrieval from ${new Date(hit.retrievedAt).toISOString()}.` };
  }
  return fallbackPayload(product, reasons.join("; "));
}

export function benchmarksRouter(engines: BenchmarkEngine[] = [mistralBenchmarks, anthropicBenchmarks]) {
  const cache = new Map<string, CacheEntry>();
  const router = express.Router();
  router.post("/", express.json({ limit: "64kb" }), async (req, res) => {
    res.json(await handleBenchmarks(engines, cache, req.body ?? {}));
  });
  return router;
}
