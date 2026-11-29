import Anthropic from "@anthropic-ai/sdk";
import { modelFor } from "./router.js";
import { OPTIMIZER_SYSTEM, parseOptimized, type Optimized } from "../shared/optimize.js";
import { detectType, parseTailored, tailorSystem, type Tailored } from "../shared/questionSets.js";

/** Null means no usable rewrite; the caller still needs explicit confirmation. */
export async function optimizePrompt(
  prompt: string,
  signal: AbortSignal,
  client: Pick<Anthropic, "messages"> = new Anthropic(),
  workflow?: { name: string; topics: string[] },
): Promise<(Optimized & { model: string; inputTokens: number; outputTokens: number }) | null> {
  const model = modelFor("sonnet");
  try {
    const msg = await client.messages.create(
      { model, max_tokens: 3500, system: OPTIMIZER_SYSTEM + (workflow
        ? `\nSelected workflow: ${workflow.name}. Internal scoping topics from the workflow definition: ${JSON.stringify(workflow.topics)}. Incorporate relevant answers or labeled unknowns in PROMPT; do not display a user questionnaire.`
        : ""), messages: [{ role: "user", content: prompt }] },
      { signal, timeout: 40_000, maxRetries: 1 },
    );
    const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const parsed = msg.stop_reason === "max_tokens" ? null : parseOptimized(text);
    return parsed ? { ...parsed, model, inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens } : null;
  } catch (err) {
    if (signal.aborted) throw err;
    return null;
  }
}

/**
 * Prompt optimizer v2: one Haiku call fills the tailored form's examples and ask; Sonnet is tried once when Haiku's reply
 * fails the check. Null means neither gave a usable reply; the console then shows the type's generic defaults.
 */
export async function tailorPrompt(
  prompt: string,
  signal: AbortSignal,
  client: Pick<Anthropic, "messages"> = new Anthropic(),
): Promise<(Tailored & { model: string; inputTokens: number; outputTokens: number }) | null> {
  const guess = detectType(prompt);
  for (const tier of ["haiku", "sonnet"] as const) {
    const model = modelFor(tier);
    try {
      const msg = await client.messages.create(
        { model, max_tokens: 1500, system: tailorSystem(guess), messages: [{ role: "user", content: prompt }] },
        { signal, timeout: 30_000, maxRetries: 1 },
      );
      const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      const parsed = msg.stop_reason === "max_tokens" ? null : parseTailored(text, prompt, guess);
      if (parsed) return { ...parsed, model, inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens };
    } catch (err) {
      if (signal.aborted) throw err;
    }
  }
  return null;
}
