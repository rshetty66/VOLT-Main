/** A failed read says what the server said (Rakesh saw only "/api/process/close: 502"). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { getJSON } from "../src/api";

describe("getJSON errors", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("adds the server's error text to the status", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "the warehouse refused the statement: HTTP 403" }), { status: 502 }));
    await expect(getJSON("/api/x")).rejects.toThrow("/api/x: 502 (the warehouse refused the statement: HTTP 403)");
  });
  it("keeps the bare status when the body is not JSON", async () => {
    vi.stubGlobal("fetch", async () => new Response("Bad Gateway", { status: 502 }));
    await expect(getJSON("/api/x")).rejects.toThrow(/^\/api\/x: 502$/);
  });
});
