/**
 * Finance Studio: the console side of the Databricks finance model.
 *
 * Reads the snapshot that `databricks/wireframes/build_console_snapshot.py`
 * writes from Unity Catalog (coverage, product events, FIM lineage, FX
 * reconciliation, close, GAAP delta and the R2R gate evidence in force). The
 * console computes nothing: every figure here was a query result when the
 * snapshot was generated, and the snapshot's own timestamp is shown beside
 * them so nobody mistakes it for a live read.
 *
 * Read-only by design. Posting an adjustment needs a write path with its own
 * credentials and approval trail, which belongs in a service with a token, not
 * in a UI server that also holds the chat keys.
 *
 *   GET /api/finance/overview            counts and every gate set
 *   GET /api/finance/coverage            product master against the book
 *   GET /api/finance/lineage?product=    flows, filtered, with facets
 *   GET /api/finance/fx                  rate-version reconciliation
 *   GET /api/finance/close               BD0-BD7 and the consolidation bridge
 *   GET /api/finance/gaap                IFRS primary against US GAAP delta
 *   GET /api/finance/schema              tables, columns and joins, read live from Unity Catalog
 *   GET /api/finance/schema/rows         one page of a finance-model table's rows (?table=schema.table&offset=n)
 *   GET /api/finance/lineage/rows        rows behind one lineage hop (?hop=account|fpr|arc|segment|product&value=&offset=&table=&fpr=&prefer=journal|instrument)
 */
import { breakRegister, type BreakSource } from "../shared/closeBreaks.js";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { scopeFor, scoped } from "./access.js";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import { ledgerBaseUrl, ledgerEnabled } from "./ledger.js";
import { isHop, isPrefer, readDrillRows, readSampleRows, readSchemaMap, snapshotSchemaMap, type SchemaSnapshot } from "./schemaMap.js";

const DATA_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "knowledge/finance/finance.json",
);

type Gate = { gate: string; status: string; detail: string };
type Flow = {
  src: string; arc: string; event: string; rule_dr: string; rule_cr: string;
  fpr: string; domain: string; line: string; line4: string; account: string;
  account_name: string; fs_line: string; segment: string; product: string;
  journals: number; dr: number;
};
export type FinanceSnapshot = {
  generated: string;
  /** "warehouse" when read live now, "stale" when a live read is still shown because the warehouse stopped
   *  answering, "snapshot" when it came off disk. */
  source?: "warehouse" | "stale" | "snapshot";
  /** Why the last live read failed, when one did. */
  live_error?: string | null;
  generated_at?: string;
  build_seconds?: number;
  cached?: boolean;
  catalog: string;
  coverage: {
    products_total: number; posted: number; uninstantiated: number;
    instruments: number; journal_pairs: number;
    rows: {
      product: string; group: string; lob: string; events: number; sources: string;
      instruments: number; journals: number; accounts: number; fim_lines: number;
      status: string; note: string;
    }[];
    gates: Gate[];
  };
  events: { gates: Gate[]; gaps: { arc: string; type: string; journals: number; products: number; reason: string }[] };
  lineage: {
    journals: number; lines: number; rules: number; fprs: number; taxonomy: number;
    accounts: number; journals_outside_lineage: number; domains: string[]; flows: Flow[];
    /** Optional: the lineage stages in order, labelled from the Databricks column comments. */
    stages?: { key: string; label: string }[];
  };
  fx: {
    lines: number; currencies: number; difference: number; explained: number;
    residual: number; by_currency: any[]; by_entity: any[]; gates: Gate[];
  };
  close: { runs: any[]; tasks: { stage: string; tasks: number; complete: number }[]; gates: Gate[] };
  gaap: { totals: { rules: number; material_rules: number; error?: string }; gates: Gate[] };
  r2r: { gates: Gate[] };
  /** Product life cycle from registry.evt_event_catalogue + stg_lifecycle_stage (optional in older snapshots). */
  lifecycle?: Lifecycle;
  /** Unity Catalog tables, columns and table lineage for the schema map (optional in older snapshots). */
  schema?: SchemaSnapshot;
};
export type LifecycleEvent = {
  product: string; arc: string; fpr: string; stg: string; event: string; gaap: string; note: string;
};
export type Lifecycle = { stages: { id: string; stage: string }[]; events: LifecycleEvent[] };

let snapshot: FinanceSnapshot | null = null;
let loadError = "";
let attempted = false;
/** The last live read from the ledger service, and why it failed if it did. */
let liveAt = 0;
let liveError = "";
const LIVE_TTL_MS = Math.max(0, Number(process.env.VOLT_FINANCE_TTL_SECONDS ?? "30")) * 1000;

/**
 * Ask the ledger service for the dashboard, which runs the queries now.
 *
 * The console never holds a warehouse credential, so this is the only way it can
 * show live numbers. When it cannot, the snapshot on disk stays readable and the
 * payload says which of the two the reader is looking at.
 */
async function refreshLive(force = false): Promise<void> {
  const base = ledgerBaseUrl();
  const token = process.env.VOLT_LEDGER_TOKEN?.trim();
  if (!base || !token) return;
  // The ledger caches too; a forced read has to say so, or it answers from its cache.
  const response = await fetch(`${base}/v1/people/dashboard${force ? "?refresh=1" : ""}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`the ledger answered ${response.status}`);
  const body = (await response.json()) as { data?: FinanceSnapshot };
  const data = body.data;
  if (!data || !data.coverage) throw new Error("the ledger returned no dashboard");
  // The ledger dashboard may not carry the life cycle yet; keep the one read from disk rather than lose it.
  snapshot = { ...data, lifecycle: data.lifecycle ?? snapshot?.lifecycle, schema: data.schema ?? snapshot?.schema, source: "warehouse", live_error: null };
  liveAt = Date.now();
  liveError = "";
}

/**
 * Read once, on the first request that needs the snapshot.
 *
 * Reading at import time parses a 394 KB file before the server can listen, and
 * a host that waits on the port treats a slow boot as a dead service. Deferring
 * it costs the first reader a few milliseconds and lets the process answer
 * /api/healthz immediately. A file that cannot be read is remembered, not
 * retried, so a broken deployment does not re-read on every request.
 */
function loadSnapshot(): void {
  if (attempted) return;
  attempted = true;
  try {
    snapshot = { ...(JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as FinanceSnapshot), source: "snapshot" };
  } catch (failure) {
    loadError = (failure as Error).message;
    console.warn(
      `[finance] snapshot not loaded (${loadError}). Run databricks/wireframes/build_console_snapshot.py to write ${DATA_FILE}.`,
    );
  }
}

export const financeReady = () => {
  loadSnapshot();
  return snapshot !== null;
};

/** The whole snapshot, for the overview and for tests. */
export const financeSnapshot = (): FinanceSnapshot | null => {
  loadSnapshot();
  return snapshot;
};

export const financeRouter = () => {
  const router = express.Router();

  // Every route answers with the snapshot's own timestamp, so a stale file is
  // visible on screen rather than discovered in a meeting.
  const requireSnapshot = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    // File first, so it is the fallback rather than an overwrite of the live read.
    loadSnapshot();
    const due = Date.now() - liveAt >= LIVE_TTL_MS;
    if (ledgerEnabled() && (due || req.query.refresh === "1")) {
      try {
        await refreshLive(req.query.refresh === "1");
      } catch (failure) {
        liveError = (failure as Error).message;
        // A live figure that could not be refreshed is not a live figure any more: say so rather than keep the badge
        // honest-looking while the number ages.
        if (snapshot?.source === "warehouse") snapshot = { ...snapshot, source: "stale" };
      }
    }
    if (!snapshot) {
      res.status(503).json({
        error: "Finance snapshot not built",
        detail: "Run databricks/wireframes/build_console_snapshot.py to write server/knowledge/finance/finance.json.",
        reason: loadError,
      });
      return;
    }
    next();
  };

  // What the reader is looking at, and if not the warehouse, why not.
  router.get("/status", (_req, res) => {
    res.json({
      live: snapshot?.source === "warehouse",
      source: snapshot?.source ?? "none",
      generated: snapshot?.generated ?? null,
      live_error: liveError || null,
      ttl_seconds: LIVE_TTL_MS / 1000,
      configured: ledgerEnabled(),
    });
  });

  router.get("/overview", requireSnapshot, (_req, res) => {
    const s = snapshot!;
    const all = [
      ...s.r2r.gates,
      ...s.coverage.gates,
      ...s.events.gates,
      ...s.fx.gates,
      ...s.close.gates,
      ...s.gaap.gates,
    ];
    res.json({
      generated: s.generated,
      generated_at: s.generated_at,
      source: s.source,
      live_error: s.source === "snapshot" ? null : liveError || null,
      build_seconds: s.build_seconds,
      catalog: s.catalog,
      products: {
        total: s.coverage.products_total,
        posted: s.coverage.posted,
        uninstantiated: s.coverage.uninstantiated,
        instruments: s.coverage.instruments,
      },
      journals: {
        count: s.lineage.journals,
        lines: s.lineage.lines,
        outside_lineage: s.lineage.journals_outside_lineage,
      },
      taxonomy: {
        fim_lines: s.lineage.taxonomy,
        fim_lines_in_use: s.lineage.fprs,
        rules: s.lineage.rules,
        domains: s.lineage.domains,
      },
      fx: {
        lines: s.fx.lines, currencies: s.fx.currencies,
        difference: s.fx.difference, explained: s.fx.explained, residual: s.fx.residual,
      },
      gates: {
        passed: all.filter((g) => g.status === "PASS").length,
        total: all.length,
        byArea: {
          r2r: s.r2r.gates.length,
          coverage: s.coverage.gates.length,
          events: s.events.gates.length,
          fx: s.fx.gates.length,
          close: s.close.gates.length,
          gaap: s.gaap.gates.length,
        },
        failures: all.filter((g) => g.status !== "PASS"),
      },
      exceptions: s.events.gaps,
      close: {
        latest: s.close.runs[s.close.runs.length - 1] ?? null,
        tasks: s.close.tasks,
      },
      gaap: s.gaap.totals,
    });
  });

  /**
   * The book, filtered to what the caller may read.
   *
   * The scope comes from the signed-in user (server/access.ts). An unrecognised caller gets the
   * narrowest role, so a missing user row hides rows rather than exposing them, and the response
   * says what was withheld so nobody reads a short table as a complete one.
   */
  router.get("/coverage", requireSnapshot, (req, res) => {
    const c = snapshot!.coverage;
    const scope = scopeFor(String(res.locals.actor ?? ""));
    // view=design: the ledger design studio shows every product to every role (Rakesh 2026-12-10: all 26). The
    // product design is synthetic demo data, not client figures; other callers stay scoped to the role.
    const rows = req.query.view === "design" ? c.rows : scoped(scope, c.rows as { lob?: string }[]);
    const withheld = c.rows.length - rows.length;
    res.json({
      generated: snapshot!.generated,
      ...c,
      rows,
      scoped_to: { actor: scope.actor, role: scope.role, label: scope.label, lobs: scope.lobs },
      withheld,
    });
  });

  const LineageQuery = z.object({
    product: z.string().regex(/^(PRD-\d{2}|unassigned|all)$/).optional(),
    segment: z.string().regex(/^[a-z_]{3,20}$/).optional(),
    domain: z.string().max(60).optional(),
    q: z.string().max(60).optional(),
    limit: z.coerce.number().int().min(1).max(5000).default(400),
  });

  router.get("/lineage", requireSnapshot, (req, res) => {
    const parsed = LineageQuery.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Bad lineage filter", detail: parsed.error.issues });
      return;
    }
    const { product, segment, domain, q, limit } = parsed.data;
    const flows = snapshot!.lineage.flows;
    const needle = q?.trim().toLowerCase();

    const keep = (f: Flow) => {
      if (product && product !== "all" && f.product !== product) return false;
      if (segment && f.segment !== segment) return false;
      if (domain && f.domain !== domain) return false;
      if (needle) {
        const hay = `${f.src} ${f.arc} ${f.event} ${f.fpr} ${f.line4} ${f.account} ${f.account_name} ${f.fs_line} ${f.domain}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    };

    const kept = flows.filter(keep);
    const sum = (fn: (f: Flow) => number) => kept.reduce((t, f) => t + fn(f), 0);
    const count = (fn: (f: Flow) => string) => {
      const m = new Map<string, number>();
      kept.forEach((f) => m.set(fn(f), (m.get(fn(f)) ?? 0) + f.journals));
      return [...m.entries()]
        .map(([key, journals]) => ({ key, journals }))
        .sort((a, b) => b.journals - a.journals);
    };

    res.json({
      generated: snapshot!.generated,
      filter: { product: product ?? "all", segment: segment ?? null, domain: domain ?? null, q: q ?? null },
      totals: {
        flows: kept.length,
        of_flows: flows.length,
        journals: sum((f) => f.journals),
        journals_all: snapshot!.lineage.journals,
        debit: sum((f) => f.dr),
        fim_lines: new Set(kept.map((f) => f.fpr)).size,
        accounts: new Set(kept.map((f) => f.account)).size,
        events: new Set(kept.map((f) => f.arc)).size,
      },
      facets: {
        products: count((f) => f.product),
        segments: count((f) => f.segment),
        domains: count((f) => f.domain),
      },
      flows: kept.slice(0, limit),
      truncated: kept.length > limit,
      stages: snapshot!.lineage.stages ?? null,
      gates: snapshot!.events.gates,
      outside_lineage: snapshot!.lineage.journals_outside_lineage,
      accounts_all: snapshot!.lineage.accounts,
    });
  });

  /**
   * GET /api/finance/lifecycle?product=PRD-05
   * The product's life cycle in registry stage order (STG-01..10), each stage with its declared events. Every
   * posting path (event, rule) gets the earliest stage it is declared in; `also` names the other stages.
   */
  router.get("/lifecycle", requireSnapshot, (req, res) => {
    const product = String(req.query.product ?? "");
    if (!/^PRD-\d{2}$/.test(product)) {
      res.status(400).json({ error: "Pick a product (PRD-01 to PRD-26)." });
      return;
    }
    const lc = snapshot!.lifecycle;
    if (!lc) {
      res.json({ generated: snapshot!.generated, product, available: false, stages: [], paths: [] });
      return;
    }
    res.json({ generated: snapshot!.generated, product, available: true, ...productLifecycle(lc, product) });
  });

  // Snapshot first (Rakesh's rule): the map draws from the tables the snapshot builder stored. ?live=1 reads Unity
  // Catalog now. A failed live read answers 424 with the warehouse's own reason in `detail`; the screen words it.
  router.get("/schema", async (req, res) => {
    loadSnapshot();
    if (req.query.live !== "1") {
      const map = snapshot ? snapshotSchemaMap(snapshot.catalog || "workspace", snapshot.generated, snapshot.schema) : null;
      if (map) {
        res.json(map);
        return;
      }
      res.json({ mode: "none", reason: "This snapshot has no copy of the tables yet. Render live data reads them from Unity Catalog." });
      return;
    }
    try {
      const map = await readSchemaMap();
      if (map.mode !== "live") {
        res.status(424).json({ error: `The SQL warehouse is not connected: ${"reason" in map ? map.reason : ""}` });
        return;
      }
      res.json(map);
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      // `error` carries the reason; the screen keeps it behind "Show what the warehouse said".
      res.status(424).json({ error: `Unity Catalog did not answer: ${detail}`, detail });
    }
  });

  // Drill from a lineage hop to the rows that carry its code. The table is found in information_schema (see readDrillRows).
  router.get("/lineage/rows", async (req, res) => {
    const hop = String(req.query.hop ?? "");
    const value = String(req.query.value ?? "").trim();
    if (!isHop(hop) || !value) {
      res.status(400).json({ error: "Name a hop (account, fpr, arc, segment or product) and its value" });
      return;
    }
    try {
      const fpr = req.query.fpr ? String(req.query.fpr).trim() : undefined;
      const prefer = String(req.query.prefer ?? "");
      const page = await readDrillRows(hop, value, Number(req.query.offset ?? 0), req.query.table ? String(req.query.table) : undefined, { fpr, prefer: isPrefer(prefer) ? prefer : undefined });
      if (!page) {
        res.status(400).json({ error: "That table or value cannot be read" });
        return;
      }
      if ("mode" in page) {
        res.status(424).json({ error: "Rows are read live; the SQL warehouse is not connected", reason: page.reason });
        return;
      }
      res.json(page);
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      res.status(424).json({ error: `Databricks did not return the rows: ${detail}`, detail });
    }
  });

  // Drill into a table: a page of its real rows. Only finance-model tables by plain name (see sampleStatement).
  router.get("/schema/rows", async (req, res) => {
    try {
      const page = await readSampleRows(String(req.query.table ?? ""), Number(req.query.offset ?? 0));
      if (!page) {
        res.status(400).json({ error: "Name a finance-model table as schema.table" });
        return;
      }
      if ("mode" in page) {
        res.status(424).json({ error: "Table rows are read live; the SQL warehouse is not connected", reason: page.reason });
        return;
      }
      res.json(page);
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      res.status(424).json({ error: `Databricks did not return the rows: ${detail}`, detail });
    }
  });

  router.get("/fx", requireSnapshot, (_req, res) => {
    const fx = snapshot!.fx;
    res.json({ generated: snapshot!.generated, ...fx });
  });

  // Close > Breaks: real breaks only, derived from the reads above (shared/closeBreaks.ts).
  router.get("/breaks", requireSnapshot, (_req, res) => {
    res.json(breakRegister(snapshot! as unknown as BreakSource));
  });

  router.get("/close", requireSnapshot, (_req, res) => {
    const close = snapshot!.close;
    res.json({ generated: snapshot!.generated, ...close });
  });

  router.get("/gaap", requireSnapshot, (_req, res) => {
    const gaap = snapshot!.gaap;
    res.json({ generated: snapshot!.generated, ...gaap, r2r: snapshot!.r2r });
  });

  return router;
};

/** Stages present for one product, in registry order, and the stage of each (arc, fpr) posting path. */
export function productLifecycle(lc: Lifecycle, product: string) {
  const order = new Map(lc.stages.map((s, i) => [s.id, i]));
  const name = new Map(lc.stages.map((s) => [s.id, s.stage]));
  const mine = lc.events.filter((e) => e.product === product);
  const byStage = new Map<string, LifecycleEvent[]>();
  for (const e of mine) byStage.set(e.stg, [...(byStage.get(e.stg) ?? []), e]);
  const stages = [...byStage.entries()]
    .sort((a, b) => (order.get(a[0]) ?? 99) - (order.get(b[0]) ?? 99))
    .map(([id, events]) => ({
      id,
      stage: name.get(id) ?? id,
      events: events.map((e) => ({ event: e.event, arc: e.arc, fpr: e.fpr, financial: e.arc !== "NONFIN" })),
    }));
  const paths = new Map<string, { arc: string; fpr: string; stg: string; also: string[]; gaap: string; note: string }>();
  for (const e of mine) {
    if (e.arc === "NONFIN") continue;
    const key = `${e.arc}|${e.fpr}`;
    const prev = paths.get(key);
    if (!prev) {
      paths.set(key, { arc: e.arc, fpr: e.fpr, stg: e.stg, also: [], gaap: e.gaap, note: e.note });
      continue;
    }
    const [first, later] = (order.get(e.stg) ?? 99) < (order.get(prev.stg) ?? 99) ? [e.stg, prev.stg] : [prev.stg, e.stg];
    prev.stg = first;
    if (later !== first && !prev.also.includes(later)) prev.also.push(later);
    if (e.gaap && e.gaap !== "No" && (!prev.gaap || prev.gaap === "No")) {
      prev.gaap = e.gaap;
      prev.note = e.note;
    }
  }
  return { stages, paths: [...paths.values()] };
}
