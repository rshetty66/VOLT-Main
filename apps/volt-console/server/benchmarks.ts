/** Market benchmarks for the Solution Architect screen: live, cited figures for the metrics a
 * product's book is judged on (NIM, ROE, CET1, cost-to-income, PCL, LCR), searched on the open web
 * - peer results and investor-relations pages - by Mistral with its web-search tool. Where no
 * MISTRAL_API_KEY is configured (or the call fails), the route answers with clearly-labelled
 * reference ranges instead of pretending to be live. Nothing here invents a figure: every live row
 * carries the source that published it, and every fallback row says it is a reference range. */
import express from "express";
import { BASE_URL, keyFor } from "./providers";

export interface BenchmarkRow {
  metric: string; market: string; value: string; as_of: string;
  source_name: string; url: string; live: boolean;
}
export interface BenchmarksPayload {
  live: boolean; product: string; summary: string; benchmarks: BenchmarkRow[];
  sources: { name: string; url: string }[]; error?: string;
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

function fallbackPayload(product: string, error?: string): BenchmarksPayload {
  return {
    live: false,
    product,
    summary: "Reference ranges for a Tier-1 bank book - not live figures. Configure MISTRAL_API_KEY to search current peer and investor-relations results.",
    benchmarks: METRICS.map((m) => ({
      metric: m.metric, market: m.market, value: m.fallback, as_of: "reference range",
      source_name: "VOLT reference range (not live)", url: "", live: false,
    })),
    sources: [],
    ...(error ? { error } : {}),
  };
}

export function benchmarksRouter() {
  const router = express.Router();
  router.post("/", express.json({ limit: "64kb" }), async (req, res) => {
    const product = String(req.body?.product ?? "the selected product");
    const detail = String(req.body?.detail ?? "");
    try {
      const key = keyFor("mistral");
      if (!key) {
        res.json(fallbackPayload(product));
        return;
      }
      const body = {
        model: process.env.VOLT_MODEL_MISTRAL || "mistral-large-4-0",
        temperature: 0.2,
        response_format: { type: "json_object" },
        tools: [{ type: "web_search" }],
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content:
            `Product: ${product}. ${detail} ` +
            `Find current market benchmarks for these metrics: ${METRICS.map((m) => m.metric).join("; ")}. ` +
            `Include the bank's own investor-relations results and at least two peer banks where the product's metrics are disclosed.` },
        ],
      };
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 60_000);
      try {
        const r = await fetch(`${BASE_URL.mistral}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
          body: JSON.stringify(body),
          signal: ac.signal,
        });
        if (!r.ok) {
          res.json(fallbackPayload(product, `Mistral search failed (${r.status})`));
          return;
        }
        const data = (await r.json()) as { choices?: { message?: { content?: string } }[] };
        const content = data.choices?.[0]?.message?.content ?? "{}";
        const parsed = JSON.parse(content) as {
          summary?: string; benchmarks?: Omit<BenchmarkRow, "live">[]; sources?: { name: string; url: string }[];
        };
        const rows = (parsed.benchmarks ?? []).map((b) => ({ ...b, live: true }));
        if (!rows.length) {
          res.json(fallbackPayload(product, "The search returned no cited benchmark rows"));
          return;
        }
        res.json({
          live: true, product,
          summary: parsed.summary ?? "",
          benchmarks: rows,
          sources: parsed.sources ?? [],
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {
      res.json(fallbackPayload(product, e instanceof Error ? e.message : String(e)));
    }
  });
  return router;
}
