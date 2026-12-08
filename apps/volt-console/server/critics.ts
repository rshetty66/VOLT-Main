/**
 * Runs the three critics in parallel, each on a fresh context (it never saw how the draft was made) and each on the
 * Sonnet tier, which is what the existing reviewer uses. A critic that fails or answers unreadably is dropped rather than
 * failing the run: the draft still has the gates and the partner review behind it.
 */
import Anthropic from "@anthropic-ai/sdk";
import { modelFor } from "./router.js";
import { CRITICS, criticSystem, criticsEnabled, parseFindings, type Critic } from "../shared/critique.js";

export interface CriticResult {
  id: Critic["id"];
  name: string;
  findings: string[];
  model: string;
  inputTokens: number;
  outputTokens: number;
}

async function runOne(
  ask: string,
  draft: string,
  critic: Critic,
  signal: AbortSignal,
  client: Pick<Anthropic, "messages">,
): Promise<CriticResult | null> {
  const model = modelFor("sonnet");
  try {
    const msg = await client.messages.create(
      {
        model,
        max_tokens: 700,
        system: criticSystem(critic),
        messages: [{ role: "user", content: `<request>\n${ask.slice(0, 4000)}\n</request>\n\n<draft>\n${draft.slice(0, 60000)}\n</draft>` }],
      },
      { signal, timeout: 60_000, maxRetries: 1 },
    );
    const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return { id: critic.id, name: critic.name, findings: parseFindings(text), model, inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens };
  } catch (err) {
    if (signal.aborted) throw err;
    return null;
  }
}

/** Every critic that answered, in critic order. Empty when all three failed, which leaves the draft as written. */
export async function runCritics(
  ask: string,
  draft: string,
  signal: AbortSignal,
  client: Pick<Anthropic, "messages"> = new Anthropic(),
): Promise<CriticResult[]> {
  if (!criticsEnabled() || !draft.trim() || signal.aborted) return [];
  const results = await Promise.all(CRITICS.map((c) => runOne(ask, draft, c, signal, client)));
  return results.filter((r): r is CriticResult => r !== null);
}
