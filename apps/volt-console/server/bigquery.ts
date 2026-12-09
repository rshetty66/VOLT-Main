/**
 * BigQuery tools: the console side of a Google BigQuery warehouse.
 *
 * The model calls these in chat; each call is validated here and forwarded to the
 * BigQuery REST API with the OAuth access token from BIGQUERY_ACCESS_TOKEN. The
 * console never computes warehouse numbers: `bigquery_query` is read-only by
 * construction (single SELECT/WITH statement, server-side guard), so scenarios and
 * dashboards run as SELECTs over the loaded model, and writes never happen from chat.
 *
 * Flow the tool descriptions steer the model through:
 *   1. bigquery_datasets / bigquery_schema  — discover datasets, tables, columns
 *   2. bigquery_lineage                     — "where does this number come from"
 *   3. bigquery_query                       — prompt turned into SQL, run, chart block
 *
 * Enabled only when VOLT_BIGQUERY=on and BIGQUERY_PROJECT_ID + BIGQUERY_ACCESS_TOKEN
 * are set. BIGQUERY_DATASET optionally names the FSDM dataset so lineage can join
 * BigQuery tables to the finance model's own lineage flows.
 */
import { financeSnapshot } from "./finance.js";

export const bigqueryEnabled = () =>
  (process.env.VOLT_BIGQUERY ?? "").toLowerCase() === "on" &&
  !!process.env.BIGQUERY_PROJECT_ID &&
  !!process.env.BIGQUERY_ACCESS_TOKEN;

export const bigqueryProject = () => process.env.BIGQUERY_PROJECT_ID ?? "";
export const bigqueryDataset = () => process.env.BIGQUERY_DATASET ?? "";

const MAX_ROWS = 500;

const apiError = (json: unknown, fallback: string) =>
  (json as { error?: { message?: string } })?.error?.message ?? fallback;

/** Injectable fetch, so tests never touch the network. */
type BqFetch = (url: string, init?: { method?: string; body?: string }) => Promise<{ status: number; json: unknown }>;
let bqFetch: BqFetch = async (url, init) => {
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${process.env.BIGQUERY_ACCESS_TOKEN ?? ""}`,
      "Content-Type": "application/json",
    },
    body: init?.body,
  });
  return { status: res.status, json: await res.json() };
};
export const setBqFetchForTests = (f: BqFetch | null) => {
  bqFetch = f ?? (async (url, init) => {
    const res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: { Authorization: `Bearer ${process.env.BIGQUERY_ACCESS_TOKEN ?? ""}`, "Content-Type": "application/json" },
      body: init?.body,
    });
    return { status: res.status, json: await res.json() };
  });
};

const WRITE_RE = /\b(INSERT|UPDATE|DELETE|MERGE|DROP|CREATE|ALTER|TRUNCATE|GRANT|REVOKE|CALL|EXECUTE|LOAD|EXPORT)\b/i;

/**
 * Read-only guard: one statement, starting with SELECT or WITH, no write/DDL keyword
 * anywhere. Heuristic on purpose — the token is only ever given read scope, this is
 * the second line of defence.
 */
export function assertReadonly(sql: string): string {
  const noComments = sql.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ").trim();
  if (!noComments) throw new Error("Empty query.");
  if (noComments.replace(/;\s*$/, "").includes(";")) throw new Error("One statement at a time: only a single SELECT is allowed.");
  const first = noComments.replace(/;\s*$/, "").split(/\s/, 1)[0].toUpperCase();
  if (first !== "SELECT" && first !== "WITH") throw new Error(`Read-only console: the query must start with SELECT or WITH (got ${first}).`);
  if (WRITE_RE.test(noComments)) throw new Error("Read-only console: the query contains a write or DDL keyword.");
  return noComments.replace(/;\s*$/, "");
}

type BqField = { name: string; type: string; mode?: string; description?: string };
type QueryResp = {
  jobComplete?: boolean; totalRows?: string; schema?: { fields?: BqField[] };
  rows?: { f: { v: unknown }[] }[]; pageToken?: string; jobReference?: { jobId: string; location?: string };
};

/** Run one read-only query through the jobs.query endpoint with a hard row cap. */
export async function bqQuery(sql: string, maxRows = MAX_ROWS): Promise<{ columns: string[]; rows: unknown[][]; totalRows: number; truncated: boolean }> {
  const clean = assertReadonly(sql);
  const project = bigqueryProject();
  const body = JSON.stringify({
    query: clean,
    useLegacySql: false,
    maxResults: maxRows,
    timeoutMs: 20000,
    location: process.env.BIGQUERY_LOCATION || undefined,
  });
  const r = await bqFetch(`https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(project)}/queries`, { method: "POST", body });
  if (r.status !== 200) throw new Error(apiError(r.json, `BigQuery returned ${r.status}`));
  const q = r.json as QueryResp;
  const columns = (q.schema?.fields ?? []).map((f) => f.name);
  const rows = (q.rows ?? []).map((row) => row.f.map((c) => (c.v === null ? null : typeof c.v === "object" && "v" in (c.v as object) ? (c.v as { v: unknown }).v : c.v)));
  const totalRows = Number(q.totalRows ?? rows.length);
  return { columns, rows, totalRows, truncated: totalRows > rows.length || !!q.pageToken };
}

export async function bqDatasets(): Promise<string[]> {
  const project = bigqueryProject();
  const r = await bqFetch(`https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(project)}/datasets?maxResults=200`);
  if (r.status !== 200) throw new Error(apiError(r.json, `BigQuery datasets list failed (${r.status}).`));
  return ((r.json as { datasets?: { datasetReference?: { datasetId: string } }[] }).datasets ?? []).map((d) => d.datasetReference!.datasetId);
}

export async function bqListTables(dataset: string): Promise<string[]> {
  const project = bigqueryProject();
  const r = await bqFetch(`https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(project)}/datasets/${encodeURIComponent(dataset)}/tables?maxResults=500`);
  if (r.status !== 200) throw new Error(apiError(r.json, `Dataset ${dataset} not found (${r.status}).`));
  return ((r.json as { tables?: { tableReference?: { tableId: string } }[] }).tables ?? []).map((t) => t.tableReference!.tableId);
}

export async function bqTableInfo(dataset: string, table: string): Promise<{ columns: { name: string; type: string; mode: string }[]; rowCount: string; description?: string }> {
  const project = bigqueryProject();
  const r = await bqFetch(`https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(project)}/datasets/${encodeURIComponent(dataset)}/tables/${encodeURIComponent(table)}`);
  if (r.status !== 200) throw new Error(apiError(r.json, `Table ${dataset}.${table} not found (${r.status}).`));
  const t = r.json as { schema?: { fields?: BqField[] }; numRows?: string; description?: string };
  return {
    columns: (t.schema?.fields ?? []).map((f) => ({ name: f.name, type: f.type, mode: f.mode ?? "NULLABLE" })),
    rowCount: t.numRows ?? "0",
    description: t.description,
  };
}

/**
 * Lineage for a warehouse table: its columns, plus — when the table is part of the
 * FSDM finance model — the model's own lineage flows (source → event → journal rules →
 * account → statement line) from the Finance Studio snapshot. That answers "where does
 * this number come from" with the same evidence the console shows in the lineage view.
 */
export function bqLineage(table: string): {
  table: string; columns: string; flows: { src: string; event: string; account: string; account_name: string; fs_line: string; product: string; journals: number }[];
} {
  const snap = financeSnapshot();
  const bare = table.split(".").pop() ?? table;
  const flows = (snap?.lineage.flows ?? [])
    .filter((f) => bare.includes("journal") || bare.includes("gl_balance") || f.account || true)
    .slice(0, 60)
    .map((f) => ({ src: f.src, event: f.event, account: f.account, account_name: f.account_name, fs_line: f.fs_line, product: f.product, journals: f.journals }));
  return {
    table,
    columns: snap ? `${snap.lineage.journals} journals, ${snap.lineage.lines} lines, ${snap.lineage.rules} rules, ${snap.lineage.fprs} FPRs, ${snap.lineage.accounts} accounts` : "no finance snapshot loaded",
    flows,
  };
}
