import { describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import express from "express";
import {
  processDocuments,
  processSummaries,
  subledgerRouter,
  subledgerSnapshot,
} from "../server/subledger";

/**
 * The subledger book behind the process axis. The contract these tests protect: the
 * documents are generated, so every figure on the cards must come from them and the
 * tie-outs must actually tie - an aging that does not sum to the book, or an asset
 * depreciated past its cost, would be the sort of thing the screen exists to catch.
 */
const snapshot = subledgerSnapshot()!;

describe("subledger snapshot", () => {
  it("loads and says plainly that it is generated", () => {
    expect(snapshot).toBeTruthy();
    expect(snapshot.synthetic).toBe(true);
    expect(snapshot.seed).toBe(20261207);
    expect(snapshot.note.toLowerCase()).toContain("seed");
    expect(snapshot.generated).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  it("partitions the invoice book across aging buckets and statuses", () => {
    const byBucket = snapshot.p2p.aging.reduce((n, b) => n + b.invoices, 0);
    const byValue = snapshot.p2p.aging.reduce((n, b) => n + b.value, 0);
    expect(byBucket).toBe(snapshot.p2p.invoices);
    expect(Math.round(byValue * 100)).toBe(Math.round(snapshot.p2p.value * 100));
    expect(snapshot.p2p.posted + snapshot.p2p.exceptions).toBe(snapshot.p2p.invoices);
    expect(snapshot.p2p.posted_value).toBeLessThanOrEqual(snapshot.p2p.value);
  });

  it("only posts an invoice that balanced, and marks the rest as exceptions", () => {
    for (const invoice of snapshot.p2p.documents) {
      expect(invoice.posting.dr.account).not.toBe(invoice.posting.cr.account);
      if (invoice.status === "posted") {
        expect(invoice.posting.balanced).toBe(true);
        expect(invoice.posting.dr.amount).toBe(invoice.posting.cr.amount);
        expect(invoice.controls.every(([, status]) => status === "PASS")).toBe(true);
      } else {
        expect(invoice.exception.length).toBeGreaterThan(0);
        expect(invoice.posting.balanced).toBe(false);
        expect(invoice.controls.some(([, status]) => status !== "PASS")).toBe(true);
      }
    }
  });

  it("never depreciates an asset past its cost, and ties book value to cost less accumulated", () => {
    for (const asset of snapshot.assets.documents) {
      expect(asset.accumulated).toBeLessThanOrEqual(asset.cost);
      expect(Math.round(asset.nbv * 100)).toBe(Math.round((asset.cost - asset.accumulated) * 100));
      expect(asset.life_years).toBeGreaterThan(0);
      expect(asset.depreciation_this_run).toBeCloseTo(asset.cost / (asset.life_years * 12), 2);
    }
    const cost = snapshot.assets.documents.reduce((n, a) => n + a.cost, 0);
    expect(cost).toBeLessThanOrEqual(snapshot.assets.cost);
  });

  it("keeps every allocation cycle landing on the cycles it declares", () => {
    for (const line of snapshot.allocations.documents) {
      expect(snapshot.allocations.cycles).toContain(line.cycle);
      expect(snapshot.allocations.drivers).toContain(line.driver);
      expect(line.from).not.toBe(line.to);
      expect(line.amount).toBeGreaterThan(0);
    }
    const allocated = snapshot.allocations.documents.reduce((n, l) => n + l.amount, 0);
    expect(allocated).toBeLessThanOrEqual(snapshot.allocations.allocated + 0.01);
  });

  it("eliminates every intercompany position in full", () => {
    for (const row of snapshot.intercompany.documents) {
      expect(row.eliminated).toBe(row.amount);
      expect(row.difference).toBe(0);
      expect(row.from).not.toBe(row.to);
    }
    expect(snapshot.intercompany.difference).toBe(0);
  });

  it("counts close tasks exactly once", () => {
    const tasks = snapshot.close.stages.reduce((n, s) => n + s.tasks, 0);
    const complete = snapshot.close.stages.reduce((n, s) => n + s.complete, 0);
    expect(tasks).toBe(snapshot.close.tasks);
    expect(complete).toBe(snapshot.close.complete);
    expect(snapshot.close.open).toBe(tasks - complete);
    for (const stage of snapshot.close.stages) expect(stage.complete).toBeLessThanOrEqual(stage.tasks);
  });
});

describe("process summaries", () => {
  it("carries all five processes in flow order, each with documents and a proof status", () => {
    const rows = processSummaries(snapshot);
    expect(rows.map((r) => r.key)).toEqual(["p2p", "assets", "allocations", "intercompany", "close"]);
    for (const row of rows) {
      expect(row.headline.length).toBe(3);
      expect(row.tables.length).toBeGreaterThan(0);
      expect(["verified", "defined", "gap"]).toContain(row.proof);
      expect(processDocuments(snapshot, row.key).length).toBeGreaterThan(0);
    }
  });

  it("reports p2p against the book it actually holds", () => {
    const p2p = processSummaries(snapshot).find((r) => r.key === "p2p")!;
    expect(p2p.headline[0].value).toBe(snapshot.p2p.invoices);
    expect(p2p.value).toBe(snapshot.p2p.value);
  });
});

describe("subledger routes", () => {
  const withServer = async (run: (base: string) => Promise<void>) => {
    const app = express();
    app.use("/api/finance", subledgerRouter());
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;
    try {
      await run(`http://127.0.0.1:${port}`);
    } finally {
      server.close();
    }
  };

  it("serves the five processes with a document sample and the aging", async () => {
    await withServer(async (base) => {
      const response = await fetch(`${base}/api/finance/processes`);
      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        synthetic: boolean;
        processes: Array<{ key: string; documents: unknown[] }>;
        aging: Array<{ invoices: number }>;
      };
      expect(body.synthetic).toBe(true);
      expect(body.processes.length).toBe(5);
      for (const process of body.processes) expect(process.documents.length).toBeGreaterThan(0);
      expect(body.aging.reduce((n, b) => n + b.invoices, 0)).toBe(snapshot.p2p.invoices);
    });
  });

  it("serves one process in full, and 404s an unknown one", async () => {
    await withServer(async (base) => {
      const ok = await fetch(`${base}/api/finance/processes/assets`);
      expect(ok.status).toBe(200);
      const body = (await ok.json()) as { key: string; documents: unknown[] };
      expect(body.key).toBe("assets");
      expect(body.documents.length).toBe(snapshot.assets.documents.length);

      const missing = await fetch(`${base}/api/finance/processes/payroll`);
      expect(missing.status).toBe(404);
    });
  });
});
