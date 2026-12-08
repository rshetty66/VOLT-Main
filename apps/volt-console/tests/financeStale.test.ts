import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { financeRouter, financeSnapshot } from "../server/finance.js";

/**
 * What the Finance Studio claims about where its figures came from.
 *
 * The screen says "read live from Unity Catalog" and shows a time. If the ledger stops answering, that sentence
 * becomes a lie while the numbers age in place — so a failed refresh has to relabel the payload as stale and say
 * why. The test drives that with a stub ledger that answers once and then refuses.
 */
let stub: http.Server;
let app: http.Server;
let base = "";
let calls = 0;

beforeAll(async () => {
  stub = http.createServer((req, res) => {
    calls += 1;
    if (calls === 1) {
      res.writeHead(200, { "content-type": "application/json" });
      // The real dashboard shape, taken from the snapshot the console ships, so the test exercises the real parser.
      res.end(JSON.stringify({ data: { ...financeSnapshot()!, source: "warehouse" } }));
      return;
    }
    res.writeHead(503, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "warehouse unavailable" }));
  });
  await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
  process.env.VOLT_LEDGER_URL = `http://127.0.0.1:${(stub.address() as AddressInfo).port}`;
  process.env.VOLT_LEDGER_TOKEN = "test-token";

  const server = express();
  server.use("/api/finance", financeRouter());
  app = server.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => app.once("listening", resolve));
  base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => app.close(() => resolve()));
  await new Promise<void>((resolve) => stub.close(() => resolve()));
  delete process.env.VOLT_LEDGER_URL;
  delete process.env.VOLT_LEDGER_TOKEN;
});

describe("where the figures came from", () => {
  it("labels a good read as live, and says nothing about an error", async () => {
    const res = await fetch(`${base}/api/finance/overview?refresh=1`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe("warehouse");
    expect(body.live_error).toBeNull();
    expect(body.journals.count).toBeGreaterThan(0);
  });

  it("keeps the figures but calls them stale when the warehouse stops answering", async () => {
    const res = await fetch(`${base}/api/finance/overview?refresh=1`);
    expect(res.status).toBe(200);
    const body = await res.json();
    // The numbers are still there: the reader is not left with an empty screen.
    expect(body.journals.count).toBeGreaterThan(0);
    expect(body.source).toBe("stale");
    expect(String(body.live_error)).toMatch(/503|ledger answered/);
  });

  it("reports the same thing on the status route the screen polls", async () => {
    const status = await (await fetch(`${base}/api/finance/status`)).json();
    expect(status.source).toBe("stale");
    expect(status.live).toBe(false);
    expect(status.live_error).toBeTruthy();
  });
});
