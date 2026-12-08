/**
 * The Databricks seam: a real query path, and an honest default when there is none.
 *
 * The Data layer said there was no live warehouse connection and the Foundation layer said cost was
 * modelled rather than billed. Both are configuration, not code, so the code has to exist and has to
 * behave correctly when it is not configured — which is the state this build actually runs in.
 *
 *   configured      DATABRICKS_HOST, DATABRICKS_TOKEN and DATABRICKS_WAREHOUSE_ID are all set
 *                   GET /api/warehouse/statement runs one read-only statement through the SQL
 *                   Statement Execution API and returns the rows
 *   not configured  every route reports mode "snapshot" with the reason, and nothing is pretended
 *
 * Only read-only statements are sent: the first keyword must be SELECT, WITH, SHOW or DESCRIBE.
 * A statement that could write is refused before it leaves the process, which matters because the
 * token this uses would otherwise be able to.
 *
 * The token is never returned by any route. The host is redacted to its scheme and the first label.
 */
import express from "express";
import { costSummary } from "./cost.js";

export type WarehouseStatus = {
  mode: "live" | "snapshot";
  configured: boolean;
  host: string | null;
  warehouse_id_set: boolean;
  /** The variable the warehouse id was read from, so an empty seat is never a mystery. */
  warehouse_id_from: string | null;
  token_set: boolean;
  allowed_statements: string[];
  reason: string;
};

/**
 * Both names are accepted for the warehouse id: DATABRICKS_WAREHOUSE_ID is the seam's own, and
 * VOLT_DATABRICKS_WAREHOUSE is what the ledger service in render.yaml already carries. One token and
 * one host serving two services should not need the id typed twice under two names.
 */
const WAREHOUSE_KEYS = ["DATABRICKS_WAREHOUSE_ID", "VOLT_DATABRICKS_WAREHOUSE"] as const;

const env = () => {
  const host = process.env.DATABRICKS_HOST?.trim() ?? "";
  const token = process.env.DATABRICKS_TOKEN?.trim() ?? "";
  let warehouse = "";
  let warehouseKey: string | null = null;
  for (const key of WAREHOUSE_KEYS) {
    const value = process.env[key]?.trim() ?? "";
    if (value) {
      warehouse = value;
      warehouseKey = key;
      break;
    }
  }
  return { host, token, warehouse, warehouseKey };
};

const redactHost = (host: string): string => {
  try {
    const url = new URL(host.startsWith("http") ? host : `https://${host}`);
    const [first] = url.hostname.split(".");
    return `${url.protocol}//${first}.…`;
  } catch {
    return "unreadable host";
  }
};

const ALLOWED = ["select", "with", "show", "describe"];

/** Refuse anything that could write, before it is sent anywhere. */
export function readOnly(statement: string): { ok: true } | { ok: false; reason: string } {
  const trimmed = statement.trim().replace(/^--.*\n/gm, "").trim();
  if (trimmed.length === 0) return { ok: false, reason: "the statement is empty" };
  const first = trimmed.split(/\s+/)[0]?.toLowerCase() ?? "";
  if (!ALLOWED.includes(first)) {
    return { ok: false, reason: `a statement must start with ${ALLOWED.join(", ")}; this one starts with "${first}"` };
  }
  if (trimmed.includes(";") && trimmed.indexOf(";") < trimmed.trimEnd().length - 1) {
    return { ok: false, reason: "one statement per call: a second statement would run unchecked" };
  }
  return { ok: true };
}

export const warehouseStatus = (): WarehouseStatus => {
  const { host, token, warehouse, warehouseKey } = env();
  const configured = Boolean(host && token && warehouse);
  return {
    mode: configured ? "live" : "snapshot",
    configured,
    host: host ? redactHost(host) : null,
    warehouse_id_set: Boolean(warehouse),
    warehouse_id_from: warehouseKey,
    token_set: Boolean(token),
    allowed_statements: ALLOWED.map((keyword) => keyword.toUpperCase()),
    reason: configured
      ? "Live: statements are sent to the SQL Statement Execution API on this warehouse."
      : `Snapshot: ${[
          host ? "" : "DATABRICKS_HOST",
          token ? "" : "DATABRICKS_TOKEN",
          warehouse ? "" : "DATABRICKS_WAREHOUSE_ID (or VOLT_DATABRICKS_WAREHOUSE)",
        ]
          .filter(Boolean)
          .join(", ")} not set, so every figure on this screen comes from the committed snapshot.`,
  };
};

type Transport = (args: { url: string; token: string; body: string }) => Promise<{ status: number; json: unknown }>;

const liveTransport: Transport = async ({ url, token, body }) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body,
  });
  return { status: response.status, json: await response.json().catch(() => null) };
};

let transport: Transport = liveTransport;

/** Test hook: replace the network with a function, so the seam can be exercised without a warehouse. */
export const setTransport = (next: Transport | null): void => {
  transport = next ?? liveTransport;
};

export type StatementResult = {
  mode: "live";
  statement: string;
  rows: Record<string, unknown>[];
  columns: string[];
  duration_ms: number;
  warehouse_id: string;
  truncated: boolean;
};

export async function runStatement(statement: string, limit = 100): Promise<StatementResult | { mode: "snapshot"; reason: string }> {
  const status = warehouseStatus();
  if (!status.configured) return { mode: "snapshot", reason: status.reason };
  const check = readOnly(statement);
  if (!check.ok) throw Object.assign(new Error(check.reason), { status: 400 });

  const { host, token, warehouse } = env();
  const base = host.startsWith("http") ? host : `https://${host}`;
  const started = Date.now();
  const { status: code, json } = await transport({
    url: `${base.replace(/\/$/, "")}/api/2.0/sql/statements`,
    token,
    body: JSON.stringify({
      warehouse_id: warehouse,
      statement,
      wait_timeout: "30s",
      on_wait_timeout: "CANCEL",
      row_limit: Math.max(1, Math.min(limit, 1000)),
      format: "JSON_ARRAY",
      disposition: "INLINE",
    }),
  });

  const body = json as {
    status?: { state?: string; error?: { message?: string } };
    manifest?: { schema?: { columns?: { name: string }[] } };
    result?: { data_array?: unknown[][] };
  } | null;

  if (code >= 400 || !body) {
    throw Object.assign(new Error(`the warehouse refused the statement: HTTP ${code}`), { status: 502 });
  }
  if (body.status?.state === "FAILED") {
    throw Object.assign(new Error(body.status.error?.message ?? "the statement failed"), { status: 502 });
  }

  const columns = (body.manifest?.schema?.columns ?? []).map((column) => column.name);
  const rows = (body.result?.data_array ?? []).map((values) =>
    Object.fromEntries(columns.map((name, index) => [name, values[index] ?? null])),
  );

  return {
    mode: "live",
    statement,
    rows,
    columns,
    duration_ms: Date.now() - started,
    warehouse_id: warehouse,
    truncated: body.status?.state === "SUCCEEDED_WITH_TRUNCATED_RESULT" || rows.length >= limit,
  };
}

export const warehouseRouter = () => {
  const router = express.Router();

  router.get("/status", (_req, res) => {
    res.json(warehouseStatus());
  });

  router.post("/statement", async (req, res) => {
    const statement = String(((req.body ?? {}) as { statement?: string }).statement ?? "");
    try {
      const result = await runStatement(statement);
      if (result.mode === "snapshot") {
        res.status(503).json({ mode: "snapshot", reason: result.reason, statement });
        return;
      }
      res.json(result);
    } catch (failure) {
      const error = failure as Error & { status?: number };
      res.status(error.status ?? 500).json({ error: error.message, mode: warehouseStatus().mode });
    }
  });

  // Cost, from the warehouse's own billing when a warehouse is configured, and from the route
  // meter when it is not. The mode is on the payload, so a modelled figure is never read as a bill.
  router.get("/cost", async (_req, res) => {
    const status = warehouseStatus();
    if (!status.configured) {
      const estimate = costSummary();
      res.json({
        mode: "snapshot",
        source: "the route meter in this process",
        reason: status.reason,
        estimate,
        live: null,
      });
      return;
    }
    const statement =
      "SELECT usage_date, sum(usage_quantity) AS dbus, sum(usage_quantity * list_price) AS list_cost " +
      "FROM system.billing.usage WHERE usage_date >= current_date() - 30 GROUP BY usage_date ORDER BY usage_date";
    try {
      const result = await runStatement(statement, 31);
      res.json({
        mode: "live",
        source: "system.billing.usage on this warehouse",
        reason: status.reason,
        estimate: costSummary(),
        live: result.mode === "live" ? { rows: result.rows, columns: result.columns, duration_ms: result.duration_ms } : null,
      });
    } catch (failure) {
      const error = failure as Error & { status?: number };
      res.status(error.status ?? 502).json({
        mode: "live",
        error: error.message,
        note: "the warehouse is configured and the billing query failed, so no cost is shown rather than an older one",
      });
    }
  });

  return router;
};
