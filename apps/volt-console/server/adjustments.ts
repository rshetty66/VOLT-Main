/**
 * Adjustments: the console's door to the volt-ledger approval chain.
 *
 * These routes are people-only. The model never sees them, and every call needs
 * a signed-in person whose name travels in X-Volt-User, because "who approved
 * this" is the entire control. The console validates shape here, forwards to the
 * private service, and lets the service decide.
 *
 * The service is the only writer: it owns the Databricks credential and refuses
 * a release when it has none. When VOLT_LEDGER_URL/VOLT_LEDGER_TOKEN are absent
 * these routes answer 503 rather than pretending the write path exists.
 */
import express from "express";
import { z } from "zod";

import { ledgerBaseUrl } from "./ledger.js";

const ADJ_ID = /^ADJ-[0-9]{5}$/;

const LineBody = z.object({
  account: z.string().regex(/^[0-9]{6}$/),
  entity: z.string().min(1).max(20),
  segment: z.string().min(1).max(20),
  product: z.string().regex(/^(PRD-[0-9]{2}|GL)$/),
  debit_minor: z.number().int().min(0).default(0),
  credit_minor: z.number().int().min(0).default(0),
});

const CreateBody = z.object({
  level: z.enum(["instrument", "gl"]),
  period: z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/),
  product: z.string().regex(/^(PRD-[0-9]{2}|GL)$/),
  reason_code: z.string().min(3).max(40),
  rationale: z.string().min(12).max(600),
  instrument_id: z.string().max(40).nullable().optional(),
  arc_id: z.string().max(20).nullable().optional(),
  currency: z.string().length(3).default("CAD"),
  lines: z.array(LineBody).min(2).max(40),
});

const NoteBody = z.object({ note: z.string().max(600).default("") });

export function adjustmentsRouter(userOf: (req: express.Request) => string | null | undefined) {
  const router = express.Router();

  const configured = () => Boolean(ledgerBaseUrl() && process.env.VOLT_LEDGER_TOKEN?.trim());

  const forward = async (
    req: express.Request,
    res: express.Response,
    path: string,
    init: { method: "GET" | "POST"; body?: unknown; timeout_ms?: number },
  ) => {
    const user = userOf(req);
    if (!user) {
      res.status(403).json({ error: "A signed-in person is required to move an adjustment." });
      return;
    }
    const base = ledgerBaseUrl();
    const token = process.env.VOLT_LEDGER_TOKEN?.trim();
    if (!base || !token) {
      res.status(503).json({
        error: "The adjustment service is not configured.",
        detail: "Set VOLT_LEDGER_URL and VOLT_LEDGER_TOKEN. Nothing is written while it is unset.",
      });
      return;
    }
    try {
      const response = await fetch(`${base}${path}`, {
        method: init.method,
        headers: {
          authorization: `Bearer ${token}`,
          "x-volt-user": user,
          ...(init.body ? { "content-type": "application/json" } : {}),
        },
        ...(init.body ? { body: JSON.stringify(init.body) } : {}),
        signal: AbortSignal.timeout(init.timeout_ms ?? 20_000),
      });
      const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      // The service answers 200 with status "refused" for a control that fired;
      // that is a business answer, not a transport failure, so it passes through.
      res.status(response.ok ? 200 : response.status).json(payload);
    } catch (failure) {
      res.status(502).json({
        error: "The adjustment service is unreachable.",
        detail: failure instanceof Error ? failure.message : String(failure),
      });
    }
  };

  router.get("/", async (req, res) => {
    const status = typeof req.query.status === "string" && /^[A-Z]{4,10}$/.test(req.query.status)
      ? `?status=${req.query.status}`
      : "";
    await forward(req, res, `/v1/people/adjustments${status}`, { method: "GET" });
  });

  // The trial-balance rebuild a release owes. Declared before /:id so a release
  // count can never be read as an adjustment id.
  router.get("/ledger/pending-rebuild", async (req, res) => {
    await forward(req, res, "/v1/people/ledger/pending_rebuild", { method: "GET" });
  });

  router.post("/ledger/reconcile", express.json({ limit: "4kb" }), async (req, res) => {
    // One rebuild for every release that is owed one: releases stay fast, and a
    // reviewer can see that the rebuild is owed before it has happened.
    await forward(req, res, "/v1/people/ledger/reconcile", {
      method: "POST",
      body: NoteBody.safeParse(req.body ?? {}).success ? req.body : {},
      timeout_ms: 180_000,
    });
  });

  router.get("/:id", async (req, res) => {
    if (!ADJ_ID.test(req.params.id)) {
      res.status(400).json({ error: "That is not an adjustment id." });
      return;
    }
    await forward(req, res, `/v1/people/adjustments/${req.params.id}`, { method: "GET" });
  });

  router.post("/", express.json({ limit: "32kb" }), async (req, res) => {
    const parsed = CreateBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "That adjustment is not well formed.", detail: parsed.error.issues });
      return;
    }
    await forward(req, res, "/v1/people/adjustments", { method: "POST", body: parsed.data });
  });

  for (const action of ["submit", "approve", "reject", "release", "reverse"] as const) {
    router.post(`/:id/${action}`, express.json({ limit: "4kb" }), async (req, res) => {
      if (!ADJ_ID.test(req.params.id)) {
        res.status(400).json({ error: "That is not an adjustment id." });
        return;
      }
      const parsed = NoteBody.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: "That note is too long.", detail: parsed.error.issues });
        return;
      }
      // A release or a reversal talks to the warehouse; give it room.
      const slow = action === "release" || action === "reverse";
      await forward(req, res, `/v1/people/adjustments/${req.params.id}/${action}`, {
        method: "POST",
        body: parsed.data,
        timeout_ms: slow ? 180_000 : 20_000,
      });
    });
  }

  router.get("/status/configured", (_req, res) => {
    res.json({ configured: configured() });
  });

  return router;
}
