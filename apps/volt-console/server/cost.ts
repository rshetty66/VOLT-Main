/**
 * What each request costs, estimated and labelled as an estimate.
 *
 * The Foundation layer said cost per query was not metered. Metering is a middleware: it wraps
 * the JSON response, counts the rows in it and the bytes it took, and adds an estimated cost to a
 * per-route tally. The numbers are a model, not a bill: `basis` states the two rates and
 * `estimate: true` says so on every response, because a cost figure that looks like an invoice
 * and is not one is worse than no figure.
 *
 *   GET /api/usage/cost   per-route rows, bytes, calls and estimated cost, and the totals
 */
import express from "express";
import type { NextFunction, Request, Response } from "express";

/** Dollars per returned row and per returned kilobyte. Deliberately round and stated on screen. */
export const RATE_PER_ROW = 0.000002;
export const RATE_PER_KB = 0.00001;

type RouteStat = {
  route: string;
  calls: number;
  rows: number;
  bytes: number;
  cost: number;
  lastAt: string;
};

const stats = new Map<string, RouteStat>();
const seen = new Set<string>();

/** How many rows a JSON body carries: every array length in it, counted once. */
export function countRows(body: unknown): number {
  let rows = 0;
  const walk = (node: unknown, depth: number): void => {
    if (depth > 4 || node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      rows += node.length;
      for (const item of node.slice(0, 5)) walk(item, depth + 1);
      return;
    }
    for (const value of Object.values(node as Record<string, unknown>)) walk(value, depth + 1);
  };
  walk(body, 0);
  return rows;
}

export function recordCost(route: string, rows: number, bytes: number, at = new Date().toISOString()): RouteStat {
  const existing = stats.get(route) ?? { route, calls: 0, rows: 0, bytes: 0, cost: 0, lastAt: at };
  existing.calls += 1;
  existing.rows += rows;
  existing.bytes += bytes;
  existing.cost += rows * RATE_PER_ROW + (bytes / 1024) * RATE_PER_KB;
  existing.lastAt = at;
  stats.set(route, existing);
  return existing;
}

export function costSummary() {
  const routes = [...stats.values()].sort((a, b) => b.cost - a.cost);
  const totals = routes.reduce(
    (acc, row) => ({ calls: acc.calls + row.calls, rows: acc.rows + row.rows, bytes: acc.bytes + row.bytes, cost: acc.cost + row.cost }),
    { calls: 0, rows: 0, bytes: 0, cost: 0 },
  );
  return {
    estimate: true,
    basis: `$${RATE_PER_ROW} per returned row and $${RATE_PER_KB} per returned kilobyte, counted on the response`,
    storage: "in memory for the life of the process",
    totals,
    routes,
  };
}

export const resetCost = (): void => {
  stats.clear();
  seen.clear();
};

/**
 * Meter every /api response once.
 *
 * The wrapped `res.json` measures the body after the route has built it, so the count is the rows
 * actually sent rather than the rows a route intended to send.
 */
export function costMeter() {
  return (req: Request, res: Response, next: NextFunction): void => {
    // The literal path: collapsing the last segment turned /taxonomy/recon-variance into
    // /taxonomy/:id, which is a worse label than the one the route gave itself.
    const route = `${req.method} ${req.path}`;
    if (seen.has(route)) {
      next();
      return;
    }
    seen.add(route);
    const original = res.json.bind(res);
    res.json = (body: unknown) => {
      try {
        const rows = countRows(body);
        const bytes = Buffer.byteLength(JSON.stringify(body ?? ""), "utf8");
        recordCost(route, rows, bytes);
      } catch {
        // Metering must never break a response.
      }
      return original(body);
    };
    next();
  };
}

export const costRouter = () => {
  const router = express.Router();
  router.get("/cost", (_req, res) => {
    res.json(costSummary());
  });
  return router;
};
