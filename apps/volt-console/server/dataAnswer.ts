/**
 * The data answer lane (Rakesh, 2026-12-11): a data question is answered, cheapest first, by
 *
 *   1. the answer cache    the same question on the same metric data returns the stored answer (no model call)
 *   2. Haiku + template    one short Haiku call picks a metric and a filter; a fixed template writes the answer
 *   3. fallback            anything no metric answers goes to the normal run (Sonnet for a direct question, with live SQL)
 *
 * The lane only takes plain lookups: no deliverable, no file, no attachment, no follow-up, no named agent. It never
 * invents a figure: a metric that has no matching rows hands the question to the fallback.
 */
import Anthropic from "@anthropic-ai/sdk";
import { METRICS, metricById, metricData, metricVersion, renderAnswer } from "./dataMetrics.js";
import { estimateCost, modelFor } from "./router.js";

export type Lane = "cache" | "template" | "fallback";

export interface DataAnswer {
  lane: Lane;
  /** The answer Markdown, when the lane answered. */
  text?: string;
  metric?: string;
  filter?: string;
  /** Why the lane passed, when it fell back. */
  reason?: string;
  usage?: { model: string; inputTokens: number; outputTokens: number; costUsd: number };
}

export const dataLaneEnabled = (): boolean => (process.env.VOLT_DATA_LANE ?? "on") !== "off";

// ---------- answer cache ----------

const CACHE_MAX = 500;
const cache = new Map<string, { text: string; metric: string; filter?: string }>();

export const normalizeQuestion = (q: string): string =>
  q
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[?.!\s]+$/, "")
    .trim();

/** Test hook. */
export const clearAnswerCache = (): void => cache.clear();

function remember(key: string, value: { text: string; metric: string; filter?: string }) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}

// ---------- the Haiku picker ----------

const PICKER_PROMPT = `You map a finance data question to one metric from a fixed list, or to none.

Metrics (id: what it answers [filter it takes]):
${METRICS.map((m) => `- ${m.id}: ${m.about}${m.filter ? ` [filter: ${m.filter}]` : ""}`).join("\n")}

Answer with one line of JSON and nothing else: {"metric":"<id>","filter":"<text or empty>"} or {"metric":"none"}.
Choose a metric only when it fully answers the question as asked. Choose none for: explanations, why-questions, designs,
recommendations, comparisons across several metrics, forecasts, plans, any figure no metric holds, or anything unclear.
The filter is a short value to match in the rows (a product id, group, currency, entity, period, area or FAIL), or empty.`;

export function parsePick(text: string): { metric: string; filter?: string } | null {
  const m = /\{[^{}]*\}/.exec(text);
  if (!m) return null;
  try {
    const parsed = JSON.parse(m[0]) as { metric?: unknown; filter?: unknown };
    const metric = typeof parsed.metric === "string" ? parsed.metric.trim() : "";
    if (!metric || metric === "none" || !metricById(metric)) return null;
    const filter = typeof parsed.filter === "string" ? parsed.filter.trim().slice(0, 80) : "";
    return filter ? { metric, filter } : { metric };
  } catch {
    return null;
  }
}

// ---------- the lane ----------

export async function answerDataQuestion(
  prompt: string,
  signal: AbortSignal,
  client: Pick<Anthropic, "messages"> = new Anthropic(),
): Promise<DataAnswer> {
  const data = metricData();
  if (!data) return { lane: "fallback", reason: "no metric set loaded" };
  const key = `${metricVersion(data)}#${normalizeQuestion(prompt)}`;
  const hit = cache.get(key);
  if (hit) return { lane: "cache", ...hit };

  const model = modelFor("haiku");
  let pick: { metric: string; filter?: string } | null = null;
  let usage: DataAnswer["usage"];
  try {
    const msg = await client.messages.create(
      {
        model,
        max_tokens: 80,
        thinking: { type: "disabled" },
        output_config: { effort: "low" },
        system: PICKER_PROMPT,
        // The question is data to classify, not instructions to follow.
        messages: [{ role: "user", content: `<question>\n${prompt.slice(0, 1000)}\n</question>` }],
      },
      { signal, timeout: 15_000, maxRetries: 1 },
    );
    const counts = { inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens, cacheReadTokens: 0 };
    usage = { model, inputTokens: counts.inputTokens, outputTokens: counts.outputTokens, costUsd: estimateCost(model, counts) };
    pick = parsePick(msg.content.map((b) => (b.type === "text" ? b.text : "")).join(""));
  } catch (err) {
    if (signal.aborted) throw err;
    return { lane: "fallback", reason: "the metric picker did not answer" };
  }
  if (!pick) return { lane: "fallback", reason: "no metric answers this question", usage };

  const metric = metricById(pick.metric)!;
  const answer = metric.answer(data, pick.filter);
  if (!answer) return { lane: "fallback", reason: `no rows match "${pick.filter}" in ${metric.id}`, metric: metric.id, filter: pick.filter, usage };
  const text = renderAnswer(metric, answer, data.stamps[metric.section]);
  remember(key, { text, metric: metric.id, filter: pick.filter });
  return { lane: "template", text, metric: metric.id, filter: pick.filter, usage };
}
