/**
 * Intelligence Studio: the console side of apps/ftstudio (synthetic bank data, metrics, rules preview, specialist
 * agents). The browser never talks to the Studio directly: these routes validate input, forward to the private
 * service with its token, and return the JSON. The Studio computes every number; the console only shows it.
 *
 * Enabled only when VOLT_STUDIO_URL (or VOLT_STUDIO_HOSTPORT, set by the Render blueprint) and VOLT_STUDIO_TOKEN
 * are set. The console's own sign-in (requireToken) already guards /api/*.
 *
 *   GET  /api/studio               { enabled }
 *   GET  /api/studio/status        providers, agents, route mode (configuration only)
 *   GET  /api/studio/metrics/:id   one metric as a validated chart spec with its definition
 *   POST /api/studio/query         allowlisted template + params (drill-through rows)
 *   POST /api/studio/chat          evidence-led answer
 */
import express from "express";
import { z } from "zod";

export function studioBaseUrl(): string | null {
  const url = process.env.VOLT_STUDIO_URL?.trim();
  if (url) return url.replace(/\/+$/, "");
  const hostport = process.env.VOLT_STUDIO_HOSTPORT?.trim();
  return hostport ? `http://${hostport}` : null;
}

export const studioEnabled = () => Boolean(studioBaseUrl() && process.env.VOLT_STUDIO_TOKEN?.trim());

export const StudioQuery = z.object({
  template: z.string().regex(/^[a-z_]{1,40}$/),
  params: z.array(z.union([z.string().max(60), z.number()])).max(5).default([]),
  row_limit: z.number().int().min(1).max(200).default(50),
});
export const StudioChat = z.object({ question: z.string().trim().min(3).max(2000) });
const METRIC = /^[a-z_]{1,40}$/;
const PERIOD = /^[0-9]{4}-(0[1-9]|1[0-2])$/;

/** Forwards one call to the Studio. Never returns the token or upstream headers. */
export async function studioCall(method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
  const base = studioBaseUrl(), token = process.env.VOLT_STUDIO_TOKEN?.trim();
  if (!base || !token) return { status: 503, json: { error: "The Intelligence Studio is not connected." } };
  try {
    const res = await fetch(`${base}${path}`, {
      method, redirect: "error", signal: AbortSignal.timeout(60_000),
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: unknown;
    try { json = JSON.parse(text); } catch { json = { error: "The Studio returned something that is not JSON." }; }
    return { status: res.status, json };
  } catch {
    return { status: 503, json: { error: "The Intelligence Studio is unavailable. Nothing was changed." } };
  }
}

export function studioRouter(): express.Router {
  const r = express.Router();
  const send = (res: express.Response, out: { status: number; json: unknown }) => void res.set("Cache-Control", "no-store").status(out.status).json(out.json);
  r.get("/", (_req, res) => void res.json({ enabled: studioEnabled() }));
  r.get("/status", async (_req, res) => send(res, await studioCall("GET", "/api/status")));
  r.get("/metrics/:id", async (req, res) => {
    const period = typeof req.query.period === "string" ? req.query.period : "";
    if (!METRIC.test(req.params.id) || (period && !PERIOD.test(period))) return void res.status(400).json({ error: "Unknown metric or period." });
    send(res, await studioCall("GET", `/api/metrics/${req.params.id}${period ? `?period=${period}` : ""}`));
  });
  r.post("/query", async (req, res) => {
    const p = StudioQuery.safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: "Query must name an allowlisted template." });
    send(res, await studioCall("POST", "/api/query", p.data));
  });
  r.post("/chat", async (req, res) => {
    const p = StudioChat.safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: "Ask a question of 3 to 2,000 characters." });
    send(res, await studioCall("POST", "/api/chat", { question: p.data.question, data_classification: "demo" }));
  });
  return r;
}
