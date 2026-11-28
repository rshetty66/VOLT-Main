import express from "express";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { studioBaseUrl, studioCall, studioEnabled, studioRouter } from "../server/studio";
import { fmt, isMoney } from "../src/components/Studio";

describe("Intelligence Studio proxy", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.stubEnv("VOLT_STUDIO_URL", "http://studio.test/");
    vi.stubEnv("VOLT_STUDIO_HOSTPORT", "");
    vi.stubEnv("VOLT_STUDIO_TOKEN", "secret-token");
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("is off unless both the service and the token are set", () => {
    expect(studioEnabled()).toBe(true);
    vi.stubEnv("VOLT_STUDIO_TOKEN", "");
    expect(studioEnabled()).toBe(false);
  });

  it("builds the base URL from the Render hostport", () => {
    vi.stubEnv("VOLT_STUDIO_URL", "");
    vi.stubEnv("VOLT_STUDIO_HOSTPORT", "volt-studio:8642");
    expect(studioBaseUrl()).toBe("http://volt-studio:8642");
  });

  it("sends the bearer token server-side and never returns it", async () => {
    vi.stubGlobal("fetch", fetchMock);
    const out = await studioCall("POST", "/api/chat", { question: "x" });
    expect(fetchMock).toHaveBeenCalledWith("http://studio.test/api/chat", expect.objectContaining({ headers: expect.objectContaining({ authorization: "Bearer secret-token" }) }));
    expect(JSON.stringify(out)).not.toContain("secret-token");
  });

  it("answers 503 when the Studio is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("ECONNREFUSED"); }));
    expect((await studioCall("GET", "/api/status")).status).toBe(503);
  });

  it("rejects bad metric ids and non-template queries before calling the Studio", async () => {
    const app = express().use(express.json()).use("/api/studio", studioRouter());
    const server = app.listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const realFetch = globalThis.fetch;
    const upstream = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (url.startsWith("http://studio.test") ? upstream(url, init) : realFetch(url, init)));
    try {
      expect((await realFetch(`${base}/api/studio/metrics/..%2Fadmin`)).status).toBe(400);
      expect((await realFetch(`${base}/api/studio/query`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ template: "DROP TABLE x" }) })).status).toBe(400);
      expect((await realFetch(`${base}/api/studio/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "hi" }) })).status).toBe(400);
      expect(upstream).not.toHaveBeenCalled();
      expect((await realFetch(`${base}/api/studio/metrics/recon_breaks`)).status).toBe(200);
      expect(upstream).toHaveBeenCalledWith("http://studio.test/api/metrics/recon_breaks", expect.anything());
    } finally { server.close(); }
  });

  it("formats CAD amounts and leaves counts plain", () => {
    expect(fmt(1_250_000, "CAD")).toBe("CAD 1.3M");
    expect(fmt(17, "count")).toBe("17");
    expect(isMoney("ecl")).toBe(true);
    expect(isMoney("stage")).toBe(false);
    expect(isMoney("exposures")).toBe(false);
  });
});
