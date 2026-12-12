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
  /** The raw value when it was not already an origin — a pasted page URL is the commonest fault. */
  host_input?: string;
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

/**
 * The workspace address, reduced to its origin.
 *
 * Pasting the URL from the browser is the natural thing to do, and the browser's URL is a page:
 * `https://dbc-xxxx.cloud.databricks.com/browse/folders/workspace?o=1234`. Used as a base, that page
 * path swallows the API path and the workspace answers with its sign-in shell, which reads exactly
 * like a rejected token and is not one. Only scheme, host and port are kept.
 */
const originOf = (raw: string): { host: string; trimmed: string | null } => {
  const value = raw.trim();
  if (!value) return { host: "", trimmed: null };
  try {
    const url = new URL(value.startsWith("http") ? value : `https://${value}`);
    const extra = `${url.pathname === "/" ? "" : url.pathname}${url.search}${url.hash}`;
    return { host: url.origin, trimmed: extra || null };
  } catch {
    return { host: value, trimmed: null };
  }
};

const env = () => {
  const raw = process.env.DATABRICKS_HOST?.trim() ?? "";
  const parsed = originOf(raw);
  const host = parsed.host;
  const hostTrimmed = parsed.trimmed;
  const hostRaw = raw;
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
  return { host, hostRaw, hostTrimmed, token, warehouse, warehouseKey };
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
/** Keywords that change data, schema or grants. A WITH or SELECT may not carry one anywhere (WITH ... INSERT is valid Spark SQL). */
const WRITES = ["insert", "update", "delete", "merge", "create", "drop", "alter", "truncate", "grant", "revoke", "copy",
  "vacuum", "optimize", "restore"];

/** The statement with comments removed and string literals and quoted identifiers blanked, so only SQL keywords remain. */
const codeOnly = (statement: string): string =>
  statement
    .replace(/\/\*[\s\S]*?(\*\/|$)/g, " ")
    .replace(/--[^\n]*/g, " ")
    .replace(/'(?:[^'\\]|\\.|'')*'/g, "''")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/`[^`]*`/g, "``")
    .trim();

/**
 * A Databricks SQL string literal. Databricks reads a backslash inside a literal as an escape, so doubling the quote
 * alone lets `x\' OR 1=1 --` close the string early; both the backslash and the quote are escaped here.
 */
export const sqlString = (value: string): string => `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/** Refuse anything that could write, before it is sent anywhere. The warehouse token's own grants are the second guard. */
export function readOnly(statement: string): { ok: true } | { ok: false; reason: string } {
  const code = codeOnly(statement);
  if (code.length === 0) return { ok: false, reason: "the statement is empty" };
  const first = code.split(/[\s(]+/)[0]?.toLowerCase() ?? "";
  if (!ALLOWED.includes(first)) {
    return { ok: false, reason: `a statement must start with ${ALLOWED.join(", ")}; this one starts with "${first}"` };
  }
  if (code.includes(";") && code.indexOf(";") < code.length - 1) {
    return { ok: false, reason: "one statement per call: a second statement would run unchecked" };
  }
  if (first === "select" || first === "with") {
    const write = WRITES.find((keyword) => new RegExp(`\\b${keyword}\\b`, "i").test(code));
    if (write) return { ok: false, reason: `a read may not contain ${write.toUpperCase()}` };
  }
  return { ok: true };
}

export const warehouseStatus = (): WarehouseStatus => {
  const { host, hostRaw, hostTrimmed, token, warehouse, warehouseKey } = env();
  const configured = Boolean(host && token && warehouse);
  return {
    mode: configured ? "live" : "snapshot",
    configured,
    host: host ? redactHost(host) : null,
    /** What was actually pasted, when it was not already an origin: a page URL is the commonest fault. */
    host_input: hostTrimmed ? hostRaw : undefined,
    warehouse_id_set: Boolean(warehouse),
    warehouse_id_from: warehouseKey,
    token_set: Boolean(token),
    allowed_statements: ALLOWED.map((keyword) => keyword.toUpperCase()),
    reason: configured
      ? hostTrimmed
        ? `Live: statements are sent to the SQL Statement Execution API on this warehouse. DATABRICKS_HOST was a page URL, so only its origin (${host}) is used and ${hostTrimmed} was dropped.`
        : "Live: statements are sent to the SQL Statement Execution API on this warehouse."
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
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" },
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

/**
 * Pure: the Statement Execution API's own reason for an HTTP error ({ error_code, message }), cut to one line, or "".
 * An HTTP 400 alone does not say whether the SQL, the warehouse id or a parameter was rejected.
 */
export function apiReason(body: { error_code?: string; message?: string } | null): string {
  if (!body) return "";
  const text = [body.error_code, body.message].filter(Boolean).join(": ").replace(/\s+/g, " ").trim();
  return text ? ` (${text.length > 300 ? `${text.slice(0, 299)}…` : text})` : "";
}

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
    error_code?: string;
    message?: string;
    status?: { state?: string; error?: { message?: string } };
    manifest?: { schema?: { columns?: { name: string }[] } };
    result?: { data_array?: unknown[][] };
  } | null;

  if (code >= 400 || !body) {
    throw Object.assign(new Error(`the warehouse refused the statement: HTTP ${code}${apiReason(body)}`), { status: 502 });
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


/**
 * What the workspace thinks of the configured warehouse.
 *
 * A 404 from the Statement Execution API almost always means the id in the environment is not a
 * warehouse this workspace knows — a pasted HTTP path, a cluster id, a deleted warehouse, or a
 * different workspace's id. Guessing is expensive, so this asks the control plane directly: one
 * GET for the configured id, and when that is a 404, the list of ids the token can see. Ids and
 * names are not secret; the token never leaves this process.
 */
/**
 * The answers, read into one sentence.
 *
 * A wrong address and a rejected token both end in an HTML sign-in page, so the probe compares four
 * reads instead of guessing: the warehouse with its redirects followed, the same read with them
 * manual, the token's own identity, and the identity read with no credential at all.
 */
const verdictOf = (
  withToken: { status: number; contentType: string; first: string },
  redirectCheck: { status: number; location?: string },
  me: { status: number; contentType: string; first: string },
  anonymous: { status: number; contentType: string; first: string },
): string => {
  const isHtml = (row: { contentType: string; first: string }) =>
    row.contentType.includes("html") || row.first.trimStart().startsWith("<");
  if (me.status === 200 && !isHtml(me)) {
    return `The token authenticates: /api/2.0/preview/scim/v2/Me answered ${me.status} in JSON, so the credential is good and only the warehouse id or its CAN_USE permission is in question.`;
  }
  if (redirectCheck.status >= 300 && redirectCheck.status < 400) {
    return `The token is not being accepted: a read was redirected (${redirectCheck.status}) to ${
      redirectCheck.location ?? "a login page"
    } instead of answering. Create a personal access token in this workspace (Settings, Developer, Access tokens), or use a service principal's OAuth client id and secret.`;
  }
  if (isHtml(withToken) && isHtml(anonymous)) {
    return `The address is not serving the API: the same call answers with the HTML sign-in page with a credential (${withToken.status}) and without one (${anonymous.status}), so the request never reaches the SQL API. Check DATABRICKS_HOST is the workspace origin from the browser address bar, not an account-console page or a SQL HTTP path.`;
  }
  if (isHtml(withToken)) {
    return `The API is reachable but the token is not read: with a credential the answer is the sign-in page (${withToken.status}), with none it is JSON (${anonymous.status}). A token from another workspace, or one that has been revoked, behaves exactly like this.`;
  }
  return `The workspace answered with a credential (${withToken.status}) and without one (${anonymous.status}), and Me answered ${me.status}. Nothing here yet proves a statement can run.`;
};

export async function warehouseProbe(): Promise<{
  mode: "live" | "snapshot";
  configured: boolean;
  host: string | null;
  warehouse_id: string | null;
  found: boolean;
  known?: { id: string; name: string; state: string }[];
  error?: string;
  fix?: string;
  calls: { url: string; status: number; contentType: string; first: string; location?: string; server?: string }[];
  /** One sentence naming the fault, read from the calls above. */
  verdict?: string;
  token: { length: number; prefix: string; looksLikePat: boolean; whitespace: boolean; quotes: boolean } | null;
}> {
  const status = warehouseStatus();
  if (!status.configured) {
    return { mode: "snapshot", configured: false, host: null, warehouse_id: null, found: false, error: status.reason, calls: [], token: null };
  }
  const { host, hostTrimmed, token, warehouse: id } = env();
  // The shape of the token, never the token: a pasted quote, a newline or a truncated value is the
  // commonest reason a workspace answers with its sign-in page instead of the API.
  const tokenShape = {
    length: token.length,
    prefix: token.slice(0, 4),
    looksLikePat: token.startsWith("dapi"),
    whitespace: /\s/.test(token),
    quotes: /["']/.test(token),
  };
  const base = (host.startsWith("http") ? host : `https://${host}`).replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base) || !base.includes(".")) {
    return {
      mode: "live",
      configured: true,
      host: redactHost(host),
      warehouse_id: id,
      found: false,
      token: tokenShape,
      error: `DATABRICKS_HOST does not look like a workspace URL: ${JSON.stringify(host).slice(0, 80)}`,
      fix: "it must be the workspace origin, for example https://dbc-1234abcd-5678.cloud.databricks.com, with no path and no trailing slash.",
      calls: [],
    };
  }

  const call = async (url: string, opts: { auth?: boolean; manual?: boolean } = {}) => {
    const auth = opts.auth ?? true;
    const response = await fetch(url, {
      // manual redirects, so a 302 to the workspace sign-in shows up as a 302 with a Location
      // instead of being followed into a 200 that reads like a successful answer
      redirect: opts.manual ? "manual" : "follow",
      headers: {
        ...(auth ? { Authorization: `Bearer ${token}` } : {}),
        Accept: "application/json",
        "Content-Type": "application/json",
      },
    });
    const text = await response.text();
    return {
      url: url.replace(base, "{host}"),
      status: response.status,
      contentType: response.headers.get("content-type") ?? "",
      location: response.headers.get("location") ?? undefined,
      server: response.headers.get("server") ?? undefined,
      first: text.replace(/\s+/g, " ").slice(0, 140),
    };
  };

  const single = await call(`${base}/api/2.0/sql/warehouses/${encodeURIComponent(id)}`);
  // Two more reads, because one answer cannot tell a wrong address from a rejected token: Me is the
  // token's own identity, the anonymous call is the same read with no credential at all, and the
  // manual-redirect read exposes a bounce to the sign-in page instead of hiding it in a 200.
  const redirectCheck = await call(`${base}/api/2.0/sql/warehouses/${encodeURIComponent(id)}`, { manual: true });
  const me = await call(`${base}/api/2.0/preview/scim/v2/Me`);
  const anonymous = await call(`${base}/api/2.0/preview/scim/v2/Me`, { auth: false });
  const calls = [single, redirectCheck, me, anonymous];

  // A workspace UI host answers 200 with its HTML shell for any path, so a 200 that is HTML is not a
  // successful API read — treating it as one is how a wrong host looks like a working connection.
  const isHtml = (row: { contentType: string; first: string }) =>
    row.contentType.includes("html") || row.first.trimStart().startsWith("<");
  if (single.status === 200 && !isHtml(single)) {
    return {
      mode: "live",
      configured: true,
      host: hostTrimmed ? `${base} (DATABRICKS_HOST carried ${hostTrimmed}, which was dropped)` : base,
      warehouse_id: id,
      found: true,
      calls,
      token: tokenShape,
      verdict: verdictOf(single, redirectCheck, me, anonymous),
      error: undefined,
      fix: undefined,
    };
  }
  if (isHtml(single)) {
    return {
      mode: "live",
      configured: true,
      host: hostTrimmed ? `${base} (DATABRICKS_HOST carried ${hostTrimmed}, which was dropped)` : base,
      warehouse_id: id,
      found: false,
      calls,
      token: tokenShape,
      verdict: verdictOf(single, redirectCheck, me, anonymous),
      error: `the host answered ${single.status} with HTML, not the SQL API`,
      fix:
        "DATABRICKS_HOST must be the workspace origin of a Databricks workspace (https://dbc-xxxx.cloud.databricks.com or https://adb-xxxx.azuredatabricks.net), not a proxy, a UI path, or a docs page. Check the address bar when you are inside the workspace, and that the token was created in the same workspace.",
    };
  }

  const list = await call(`${base}/api/2.0/sql/warehouses`);
  calls.push(list);
  let known: { id: string; name: string; state: string }[] | undefined;
  if (list.status === 200) {
    try {
      const parsed = JSON.parse(list.first.length > 0 ? list.first : "{}") as { warehouses?: { id: string; name: string; state: string }[] };
      known = parsed.warehouses?.map((row) => ({ id: row.id, name: row.name, state: row.state }));
    } catch {
      known = undefined;
    }
  }

  const html = calls.some(isHtml);
  return {
    mode: "live",
    configured: true,
    host: redactHost(base),
    warehouse_id: id,
    found: false,
    known,
    calls,
    token: tokenShape,
    verdict: verdictOf(single, redirectCheck, me, anonymous),
    error: `the control plane answered ${single.status} for warehouse ${id}`,
    fix: html
      ? "one of these calls came back as HTML, which means the URL is not the workspace API: check DATABRICKS_HOST is the workspace origin (https://dbc-….cloud.databricks.com) and that the token belongs to that workspace."
      : single.status === 404
        ? known && known.length > 0
          ? `that id is not a warehouse here; the token can see ${known.length}, listed here. Put one of those ids in DATABRICKS_WAREHOUSE_ID.`
          : "that id is not a warehouse here, and the token cannot list warehouses: it needs CAN_USE on the warehouse, and the token must belong to this workspace."
        : "the control plane refused the read: the token may be expired, from another workspace, or lack the SQL warehouse permission.",
  };
}

export const warehouseRouter = () => {
  const router = express.Router();

  router.get("/status", (_req, res) => {
    res.json(warehouseStatus());
  });

  // A 404 from the statement API is nearly always a wrong warehouse id, so this asks the control
  // plane instead of leaving a bare 502: the configured id, whether it exists, and the ids the
  // token can see. Ids and names are not secret; the token never leaves this process.
  router.get("/probe", async (_req, res) => {
    try {
      res.json(await warehouseProbe());
    } catch (failure) {
      res.status(502).json({ error: (failure as Error).message });
    }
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
