import express from "express";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

import { adjustmentsRouter } from "../server/adjustments";

/**
 * The adjustment door is people-only: every route needs a signed-in person, and
 * the person's name has to reach the service, because "who approved this" is the
 * control. These tests pin the door itself, not the chain behind it.
 */
describe("Adjustments proxy", () => {
  let upstream: Mock<(url: string, init?: RequestInit) => Promise<Response>>;

  beforeEach(() => {
    vi.stubEnv("VOLT_LEDGER_URL", "http://ledger.test");
    vi.stubEnv("VOLT_LEDGER_TOKEN", "secret-token");
    upstream = vi.fn(async () => new Response(JSON.stringify({ status: "ok", data: { count: 1 } }), { status: 200 }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  /** Only the ledger is faked; the console under test is reached for real. */
  const serve = async (user: string | null) => {
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      String(url).startsWith("http://ledger.test") ? upstream(url, init) : real(url, init));

    const app = express()
      .use(express.json())
      .use("/api/adjustments", adjustmentsRouter(() => user));
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { server, call: (path: string, method = "GET") => real(`${base}${path}`, { method }) };
  };

  it("refuses every route without a signed-in person", async () => {
    const { server, call } = await serve(null);
    try {
      for (const [path, method] of [
        ["/api/adjustments", "GET"],
        ["/api/adjustments/ledger/pending-rebuild", "GET"],
        ["/api/adjustments/ledger/reconcile", "POST"],
        ["/api/adjustments/ADJ-00001/release", "POST"],
      ] as const) {
        expect((await call(path, method)).status).toBe(403);
      }
      expect(upstream).not.toHaveBeenCalled();
    } finally {
      server.close();
    }
  });

  it("carries the person's name to the service", async () => {
    const { server, call } = await serve("daniel");
    try {
      expect((await call("/api/adjustments/ledger/pending-rebuild")).status).toBe(200);
      expect(upstream).toHaveBeenCalledWith(
        "http://ledger.test/v1/people/ledger/pending_rebuild",
        expect.objectContaining({
          method: "GET",
          headers: expect.objectContaining({ "x-volt-user": "daniel", authorization: "Bearer secret-token" }),
        }),
      );
    } finally {
      server.close();
    }
  });

  it("reconciles through the ledger, not by rebuilding anything itself", async () => {
    const { server, call } = await serve("priya");
    try {
      const response = await call("/api/adjustments/ledger/reconcile", "POST");
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ status: "ok" });
      expect(upstream).toHaveBeenCalledWith(
        "http://ledger.test/v1/people/ledger/reconcile",
        expect.objectContaining({ method: "POST", headers: expect.objectContaining({ "x-volt-user": "priya" }) }),
      );
    } finally {
      server.close();
    }
  });

  it("does not mistake the reconcile path for an adjustment id", async () => {
    const { server, call } = await serve("priya");
    try {
      await call("/api/adjustments/ledger/reconcile", "POST");
      const [url] = upstream.mock.calls[0] as [string];
      expect(url).toContain("/v1/people/ledger/reconcile");
      expect(url).not.toContain("/v1/people/adjustments/ledger");
    } finally {
      server.close();
    }
  });

  it("answers 503 rather than pretending, when no service is configured", async () => {
    vi.stubEnv("VOLT_LEDGER_TOKEN", "");
    const { server, call } = await serve("priya");
    try {
      expect((await call("/api/adjustments/ledger/pending-rebuild")).status).toBe(503);
      expect(upstream).not.toHaveBeenCalled();
    } finally {
      server.close();
    }
  });
});
