import express from "express";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it } from "vitest";
import { resetRetrieval, retrievalIndex, retrievalRouter, search } from "../server/retrieval";

const withServer = async (mount: (app: express.Express) => void, run: (base: string) => Promise<void>) => {
  const app = express();
  mount(app);
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

beforeEach(() => {
  resetRetrieval();
});

describe("the retrieval index", () => {
  it("indexes the standards, the inventory and the methods the repository holds", () => {
    const { stats } = retrievalIndex();
    expect(stats.documents).toBeGreaterThanOrEqual(4);
    expect(stats.chunks).toBeGreaterThan(200);
    expect(stats.sources.map((source) => source.source)).toContain("knowledge/gsib/reference_architecture.json");
    expect(stats.sources.map((source) => source.source)).toContain("agents/recon-agent.md");
  });

  it("states that it is lexical and what that costs", () => {
    const { stats } = retrievalIndex();
    expect(stats.mode).toContain("No embeddings");
    expect(stats.limits.length).toBeGreaterThanOrEqual(2);
  });

  it("points a hit at the file and the key path it came from", () => {
    const { hits } = search("IFRS 9");
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) {
      expect(hit.source).toMatch(/(\.json|\.md)$/);
      expect(hit.pointer.length).toBeGreaterThan(0);
      expect(hit.snippet.length).toBeGreaterThan(20);
      expect(hit.matched.length).toBeGreaterThan(0);
    }
  });

  it("finds the reconciliation method text when asked about tolerance", () => {
    const { hits } = search("tolerance approach");
    expect(hits.some((hit) => hit.source === "knowledge/taxonomy/recon_variance.json")).toBe(true);
  });

  it("returns nothing for a query with no matching word, rather than a near miss", () => {
    const { hits } = search("zebra xylophone quantumbanana");
    expect(hits).toEqual([]);
  });

  it("returns nothing for a query of stop words, and says why", () => {
    const result = search("the and of");
    expect(result.hits).toEqual([]);
    expect(result.note).toContain("stop word");
  });

  it("ranks a chunk that matches more query terms ahead of one that repeats a single term", () => {
    const { hits } = search("journal entry account");
    expect(hits.length).toBeGreaterThan(1);
    const distinct = (hit: { matched: string[] }) => hit.matched.length;
    expect(distinct(hits[0])).toBeGreaterThanOrEqual(distinct(hits[hits.length - 1]));
  });

  it("honours the limit it is given, and refuses a limit beyond its ceiling", () => {
    const { hits } = search("journal", 3);
    expect(hits.length).toBeLessThanOrEqual(3);
    expect(search("journal", 500).hits.length).toBeLessThanOrEqual(25);
  });

  it("serves a search over HTTP with the index it searched", async () => {
    await withServer((app) => app.use("/api/retrieval", retrievalRouter()), async (base) => {
      const body = (await (await fetch(`${base}/api/retrieval/search?q=reconciliation`)).json()) as {
        hits: { source: string; pointer: string }[];
        index: { chunks: number; mode: string };
      };
      expect(body.hits.length).toBeGreaterThan(0);
      expect(body.index.chunks).toBeGreaterThan(200);
      expect(body.index.mode).toContain("BM25");
    });
  });

  it("rejects a query too short to search, instead of searching for it", async () => {
    await withServer((app) => app.use("/api/retrieval", retrievalRouter()), async (base) => {
      const response = await fetch(`${base}/api/retrieval/search?q=ab`);
      expect(response.status).toBe(400);
    });
  });

  it("reports what it indexed over HTTP", async () => {
    await withServer((app) => app.use("/api/retrieval", retrievalRouter()), async (base) => {
      const body = (await (await fetch(`${base}/api/retrieval/index`)).json()) as { chunks: number; sources: unknown[] };
      expect(body.chunks).toBeGreaterThan(200);
      expect(body.sources.length).toBeGreaterThanOrEqual(4);
    });
  });
});
