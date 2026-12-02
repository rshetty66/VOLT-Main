import { beforeEach, describe, expect, it } from "vitest";
import { PartialStreamError, ProviderError, runChatCompletionsLoop } from "../server/chatCompletionsLoop";

/** One SSE response body of chat-completions chunks, terminated by the [DONE] sentinel. */
const frames = (chunks: object[]) =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const e of chunks) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`));
        c.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
        c.close();
      },
    }),
    { status: 200 },
  );

const base = {
  model: "deepseek-v4-1-flash-1017",
  system: "sys",
  input: "brief",
  tools: [{ name: "apqc_benchmark", description: "d", input_schema: { type: "object", properties: {} } }],
  signal: new AbortController().signal,
};

beforeEach(() => {
  process.env.MISTRAL_API_KEY = "test";
});

const toolTurn = [
  { choices: [{ delta: { role: "assistant", tool_calls: [{ index: 0, id: "call1", type: "function", function: { name: "apqc_benchmark", arguments: "" } }] }, finish_reason: null }] },
  { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '{"x":1}' } }] }, finish_reason: null }] },
  { choices: [{ delta: {}, finish_reason: "tool_calls" }], usage: { prompt_tokens: 100, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 40 } } },
];
const answerTurn = (text: string) => [
  { choices: [{ delta: { content: text.slice(0, 6) }, finish_reason: null }] },
  { choices: [{ delta: { content: text.slice(6) }, finish_reason: null }] },
  { choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 120, completion_tokens: 5 } },
];

describe("runChatCompletionsLoop", () => {
  it("runs a tool call, sends its result back and returns the answer", async () => {
    const bodies: any[] = [];
    const fetchImpl = (async (_url: any, init: any) => {
      bodies.push(JSON.parse(init.body));
      return frames(bodies.length === 1 ? toolTurn : answerTurn("Hello world"));
    }) as unknown as typeof fetch;
    const deltas: string[] = [];
    const usages: any[] = [];
    const text = await runChatCompletionsLoop({
      ...base,
      fetchImpl,
      onText: (d) => deltas.push(d),
      onUsage: (u) => usages.push(u),
      execute: async (call) => {
        expect(call).toEqual({ id: "call1", name: "apqc_benchmark", input: { x: 1 } });
        return { content: "benchmark says ok" };
      },
    });
    expect(text).toBe("Hello world");
    expect(deltas.join("")).toBe("Hello world");
    expect(usages).toEqual([{ inputTokens: 60, outputTokens: 10, cacheReadTokens: 40 }, { inputTokens: 120, outputTokens: 5, cacheReadTokens: 0 }]);
    expect(bodies).toHaveLength(2);
    expect(bodies[0].tools[0].function.name).toBe("apqc_benchmark");
    expect(bodies[1].messages[2]).toEqual({ role: "assistant", content: null, tool_calls: [{ id: "call1", type: "function", function: { name: "apqc_benchmark", arguments: '{"x":1}' } }] });
    expect(bodies[1].messages[3]).toEqual({ role: "tool", tool_call_id: "call1", content: "benchmark says ok" });
  });

  it("returns a plain answer with no tools and reports the usage", async () => {
    const text = await runChatCompletionsLoop({
      ...base,
      tools: [],
      fetchImpl: (async () => frames(answerTurn("Done."))) as unknown as typeof fetch,
      onText: () => {},
      onUsage: () => {},
      execute: async () => ({ content: "" }),
    });
    expect(text).toBe("Done.");
  });

  it("wraps up instead of looping forever at the turn cap", async () => {
    const calls: any[] = [];
    const text = await runChatCompletionsLoop({
      ...base,
      maxTurns: 1,
      fetchImpl: (async (_url: any, init: any) => {
        calls.push(JSON.parse(init.body));
        return frames(toolTurn);
      }) as unknown as typeof fetch,
      onText: () => {},
      onUsage: () => {},
      execute: async () => ({ content: "ok" }),
    });
    expect(text).toBe("");
    expect(calls).toHaveLength(2);
    expect(calls[1].tool_choice).toBe("none");
  });

  it("throws a partial-stream error when the connection dies after text was emitted", async () => {
    let n = 0;
    const dying = new Response(
      new ReadableStream({
        pull(c) {
          if (n++ === 0) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "partial answer" }, finish_reason: null }] })}\n\n`));
          else c.error(new Error("connection reset"));
        },
      }),
      { status: 200 },
    );
    const err: any = await runChatCompletionsLoop({ ...base, fetchImpl: (async () => dying) as unknown as typeof fetch, onText: () => {}, onUsage: () => {}, execute: async () => ({ content: "" }) }).catch((e) => e);
    expect(err).toBeInstanceOf(PartialStreamError);
    expect(err.partial).toBe("partial answer");
  });

  it("reports a missing key before any call and a refused request as a ProviderError", async () => {
    delete process.env.MISTRAL_API_KEY;
    await expect(
      runChatCompletionsLoop({ ...base, fetchImpl: (async () => frames(answerTurn("nope"))) as unknown as typeof fetch, onText: () => {}, onUsage: () => {}, execute: async () => ({ content: "" }) }),
    ).rejects.toMatchObject({ status: 401 });
    process.env.MISTRAL_API_KEY = "test";
    const refused = new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 });
    await expect(
      runChatCompletionsLoop({ ...base, fetchImpl: (async () => refused) as unknown as typeof fetch, onText: () => {}, onUsage: () => {}, execute: async () => ({ content: "" }) }),
    ).rejects.toBeInstanceOf(ProviderError);
  });

  it("refuses a model that is not Mistral-hosted", async () => {
    await expect(
      runChatCompletionsLoop({ ...base, model: "gpt-6.2-sol", fetchImpl: (async () => frames(answerTurn("x"))) as unknown as typeof fetch, onText: () => {}, onUsage: () => {}, execute: async () => ({ content: "" }) }),
    ).rejects.toThrow(/not a Mistral-hosted model/);
  });

  it("adds the platform web_search tool when asked and reports the citation URLs it returns", async () => {
    const bodies: any[] = [];
    const searchTurn = [
      // Citations ride on the streamed chunks wherever the platform puts them.
      { citations: ["https://www.ifrs.org/issued-standards/ifrs-9/"], choices: [{ delta: { content: "IFRS 9 " }, finish_reason: null }] },
      { choices: [{ delta: { citations: ["https://www.ifrs.org/issued-standards/ifrs-9/", "https://www.bis.org/basel_framework/"] }, finish_reason: null }] },
      { choices: [{ delta: { content: "sets out the staging model." }, finish_reason: "stop" }], usage: { prompt_tokens: 90, completion_tokens: 12 } },
    ];
    const fetchImpl = (async (_url: any, init: any) => {
      bodies.push(JSON.parse(init.body));
      return frames(searchTurn);
    }) as unknown as typeof fetch;
    const cited: string[][] = [];
    const text = await runChatCompletionsLoop({
      ...base,
      webSearch: true,
      fetchImpl,
      onText: () => {},
      onWebCitations: (urls) => cited.push(urls),
      onUsage: () => {},
      execute: async () => ({ content: "" }),
    });
    expect(text).toContain("IFRS 9");
    expect(bodies[0].tools).toEqual(expect.arrayContaining([expect.objectContaining({ type: "web_search" })]));
    expect(cited).toEqual([["https://www.ifrs.org/issued-standards/ifrs-9/", "https://www.bis.org/basel_framework/"]]);
  });

  it("leaves web search out of the request when it is not asked for", async () => {
    const bodies: any[] = [];
    const fetchImpl = (async (_url: any, init: any) => {
      bodies.push(JSON.parse(init.body));
      return frames(answerTurn("plain answer"));
    }) as unknown as typeof fetch;
    await runChatCompletionsLoop({ ...base, fetchImpl, onText: () => {}, onUsage: () => {}, execute: async () => ({ content: "" }) });
    expect(bodies[0].tools?.some((t: any) => t.type === "web_search")).toBeFalsy();
  });

  it("retries without web_search when the model rejects it with a 400", async () => {
    const bodies: any[] = [];
    let calls = 0;
    const fetchImpl = (async (_url: any, init: any) => {
      bodies.push(JSON.parse(init.body));
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ message: "WebSearchTool connector is not supported for this model" }), { status: 400 });
      }
      return frames(answerTurn("answer without web"));
    }) as unknown as typeof fetch;
    const text = await runChatCompletionsLoop({
      ...base,
      webSearch: true,
      fetchImpl,
      onText: () => {},
      onUsage: () => {},
      execute: async () => ({ content: "" }),
    });
    expect(text).toBe("answer without web");
    expect(calls).toBe(2);
    expect(bodies[0].tools).toEqual(expect.arrayContaining([expect.objectContaining({ type: "web_search" })]));
    expect(bodies[1].tools?.some((t: any) => t.type === "web_search")).toBeFalsy();
  });

  it("still fails on a 400 that is not a web_search rejection", async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ message: "model not found" }), { status: 400 })) as unknown as typeof fetch;
    const err: any = await runChatCompletionsLoop({
      ...base,
      webSearch: true,
      fetchImpl,
      onText: () => {},
      onUsage: () => {},
      execute: async () => ({ content: "" }),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.status).toBe(400);
    expect(err.message).toContain("model not found");
  });
});
