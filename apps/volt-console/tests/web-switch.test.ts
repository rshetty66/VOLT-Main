import { describe, expect, it } from "vitest";

describe("web switch on the prompt review screen", () => {
  it("gives the run no web tools and no web guide when the request switches web off", async () => {
    const http = await import("node:http");
    const bodies: any[] = [];
    const server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        bodies.push(JSON.parse(raw));
        const ev: any[] = [
          { type: "message_start", message: { id: "m2", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 0 } } },
          { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
          { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Answered without the web." } },
          { type: "content_block_stop", index: 0 },
          { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } },
          { type: "message_stop" },
        ];
        res.writeHead(200, { "content-type": "text/event-stream" });
        for (const e of ev) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
        res.end();
      });
    });
    await new Promise<void>((r) => server.listen(0, r));
    const port = (server.address() as { port: number }).port;
    process.env.ANTHROPIC_API_KEY = "test-key";
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${port}`;
    try {
      const orchestrator = await import("../server/orchestrator");
      const catalog = (await import("../server/catalog")).loadCatalog();
      expect(orchestrator.webForRun({ prompt: "x" })).toBe(true);
      expect(orchestrator.webForRun({ prompt: "x", web: false })).toBe(false);
      const events: any[] = [];
      await orchestrator.runLive(catalog, { prompt: "What CET1 minimum does OSFI set?", web: false }, orchestrator.getSession(), (e) => events.push(e), new AbortController().signal);
      const lead = bodies.find((b) => b.stream);
      const tools = lead.tools.map((t: { type?: string; name: string }) => t.type ?? t.name);
      expect(tools).not.toContain("web_search_20260209");
      expect(tools).not.toContain("web_fetch_20260209");
      expect(lead.system[0].text).not.toContain("Web research is on");
      expect(events.some((e) => e.type === "error")).toBe(false);
    } finally {
      server.close();
    }
  });
});
