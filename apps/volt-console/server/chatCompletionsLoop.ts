/**
 * One agent loop over Mistral La Plateforme's OpenAI-compatible chat-completions API, for the Mistral-hosted
 * models (Mistral, Zai GLM, DeepSeek). Same contract as the Claude loop for a specialist: stream the text, run
 * the function tools the model asks for, repeat until it answers. Stateless: the whole message history is
 * replayed each turn, so client briefs are not kept on the provider's servers.
 * No dependency: plain fetch and server-sent events.
 */
import { BASE_URL, keyFor, providerOf } from "./providers.js";
import { FnTool, PartialStreamError, ProviderError } from "./responsesLoop.js";

export { PartialStreamError, ProviderError } from "./responsesLoop.js";

export interface ChatLoopOptions {
  model: string;
  system: string;
  /** The brief (one user message). */
  input: string;
  /** A pre-built conversation (multi-turn leads): used instead of the single user message from `input`. */
  history?: Msg[];
  tools: FnTool[];
  /** Adds the platform's built-in web_search server tool to every turn (live web research). */
  webSearch?: boolean;
  /** Called with the citation URLs each turn's web_search reports, deduped across the turn. */
  onWebCitations?: (urls: string[]) => void;
  /** Runs one tool call; its content goes back to the model. */
  execute(call: { id: string; name: string; input: unknown }): Promise<{ content: string; isError?: boolean }>;
  onText(delta: string): void;
  onUsage(u: { inputTokens: number; outputTokens: number; cacheReadTokens: number }): void;
  signal: AbortSignal;
  maxTurns?: number;
  fetchImpl?: typeof fetch;
}

type Msg = Record<string, unknown>;

/** An Anthropic tool definition as an OpenAI-style chat function tool. */
function toChatTool(t: FnTool) {
  const schema = (t.input_schema && typeof t.input_schema === "object" ? t.input_schema : {}) as Record<string, unknown>;
  return {
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description ?? "",
      parameters: { ...schema, type: "object", properties: (schema.properties as object | undefined) ?? {} },
    },
  };
}

/** Mistral usage uses prompt/completion names; cached tokens may be reported in prompt_tokens_details. */
function parseUsage(u: Record<string, any>) {
  const cached = u?.prompt_tokens_details?.cached_tokens ?? 0;
  return {
    inputTokens: Math.max(0, (u?.prompt_tokens ?? 0) - cached),
    outputTokens: u?.completion_tokens ?? 0,
    cacheReadTokens: cached,
  };
}

/**
 * Runs the loop. If the stream fails after text was emitted, throws PartialStreamError (carrying that text) so
 * the caller can continue on Claude; before any text, a plain ProviderError so the caller can rerun the step.
 */
export async function runChatCompletionsLoop(o: ChatLoopOptions): Promise<string> {
  let emitted = "";
  try {
    return await runLoop({ ...o, onText: (d) => ((emitted += d), o.onText(d)) });
  } catch (err) {
    if (o.signal.aborted) throw err;
    const pe = err instanceof ProviderError ? err : new ProviderError(503, `Connection to the provider failed: ${(err as Error)?.message ?? err}`);
    if (emitted.trim()) throw new PartialStreamError(pe.status, pe.message, emitted);
    throw pe;
  }
}

async function runLoop(o: ChatLoopOptions): Promise<string> {
  if (providerOf(o.model) !== "mistral") throw new Error(`${o.model} is not a Mistral-hosted model`);
  const key = keyFor("mistral");
  if (!key) throw new ProviderError(401, "No API key set for MISTRAL_API_KEY");
  const doFetch = o.fetchImpl ?? fetch;
  const maxTurns = o.maxTurns ?? 40;
  const tools = o.tools.map(toChatTool);
  // The platform's server-side web_search runs entirely on Mistral's side: it needs no function round-trip,
  // and the pages it read come back as citation URLs on the streamed chunks.
  let serverTools: Array<Record<string, string>> = o.webSearch ? [{ type: "web_search" }] : [];
  const messages: Msg[] = [
    { role: "system", content: o.system },
    ...(o.history?.length ? o.history : [{ role: "user", content: o.input }]),
  ];
  let finalText = "";

  for (let turn = 0; turn <= maxTurns; turn++) {
    const wrapUp = turn === maxTurns;
    const res = await doFetch(`${BASE_URL.mistral}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}`, accept: "text/event-stream" },
      body: JSON.stringify({
        model: o.model,
        messages,
        ...(tools.length || serverTools.length ? { tools: [...tools, ...serverTools], tool_choice: wrapUp ? "none" : "auto" } : {}),
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: 32000,
      }),
      signal: o.signal,
    });
    if (!res.ok || !res.body) {
      const text = await res.text().catch(() => "");
      let msg = text.slice(0, 300);
      try {
        const j = JSON.parse(text);
        msg = j.message ?? j.error?.message ?? j.error ?? msg;
      } catch {
        /* keep the raw text */
      }
      // Some Mistral-hosted models reject the built-in web_search server tool (400 "WebSearchTool
      // connector is not supported"): retry the turn once without it. The model keeps its function
      // tools; it just cannot reach the live web on that arm.
      if (res.status === 400 && serverTools.length && /web.?search|connector/i.test(msg)) {
        serverTools = [];
        turn--;
        continue;
      }
      throw new ProviderError(res.status, `Mistral API ${res.status}: ${msg}`);
    }

    let text = "";
    const calls = new Map<number, { id: string; name: string; arguments: string }>();
    let usage: Record<string, any> | undefined;
    // Web-search citation URLs, wherever the platform puts them on a chunk; reported once per turn.
    const cited = new Set<string>();
    for await (const ev of sseFrames(res.body)) {
      const choice = ev?.choices?.[0];
      const delta = choice?.delta;
      for (const batch of [ev?.citations, choice?.message?.citations, delta?.citations]) {
        if (Array.isArray(batch)) for (const u of batch) if (typeof u === "string" && u) cited.add(u);
      }
      if (typeof delta?.content === "string" && delta.content) {
        text += delta.content;
        o.onText(delta.content);
      }
      for (const tc of delta?.tool_calls ?? []) {
        const at = typeof tc.index === "number" ? tc.index : 0;
        const cur = calls.get(at) ?? { id: tc.id ?? `call_${at}`, name: tc.function?.name ?? "", arguments: "" };
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.name = tc.function.name;
        if (typeof tc.function?.arguments === "string") cur.arguments += tc.function.arguments;
        calls.set(at, cur);
      }
      if (ev?.usage) usage = ev.usage;
    }
    if (cited.size) o.onWebCitations?.([...cited]);
    if (usage) o.onUsage(parseUsage(usage));
    if (text) finalText = text;

    const asked = [...calls.values()].filter((c) => c.name);
    if (!asked.length) return finalText;
    messages.push({
      role: "assistant",
      content: text || null,
      tool_calls: asked.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.arguments || "{}" } })),
    });
    const results = await Promise.all(
      asked.map(async (c) => {
        let parsed: unknown = {};
        try {
          parsed = JSON.parse(c.arguments || "{}");
        } catch {
          return { id: c.id, output: `Invalid JSON arguments for ${c.name}` };
        }
        const r = await o.execute({ id: c.id, name: c.name, input: parsed });
        return { id: c.id, output: r.isError ? `Error: ${r.content}` : r.content };
      }),
    );
    for (const r of results) messages.push({ role: "tool", tool_call_id: r.id, content: r.output });
  }
  return finalText;
}

/** Server-sent events (data: lines) as parsed JSON payloads, shared shape with the Responses loop's reader. */
async function* sseFrames(body: ReadableStream<Uint8Array>): AsyncGenerator<Record<string, any>> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, "");
      const data = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("");
      if (!data || data === "[DONE]") continue;
      try {
        yield JSON.parse(data);
      } catch {
        /* a partial or non-JSON frame: skip */
      }
    }
  }
}
