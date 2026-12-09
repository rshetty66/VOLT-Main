/**
 * Tool handlers for the BigQuery console tools. Validation lives here (not in
 * tools.ts) to keep the import graph one-directional: tools.ts dispatches, this
 * module validates and runs. Every handler refuses cleanly when BigQuery is not
 * configured, so the chat gets a plain error instead of a crash.
 */
import {
  assertReadonly, bigqueryEnabled, bqDatasets, bqLineage, bqListTables, bqQuery, bqTableInfo,
} from "./bigquery.js";
import type { LocalResult } from "./tools.js";

type Name = "bigquery_datasets" | "bigquery_schema" | "bigquery_lineage" | "bigquery_query";

const notConfigured = (): LocalResult => ({
  ok: false,
  error: "BigQuery is not configured on this console. Set VOLT_BIGQUERY=on, BIGQUERY_PROJECT_ID and BIGQUERY_ACCESS_TOKEN (a read-scoped OAuth token), then retry.",
});

export async function bigqueryTool(name: Name, input: unknown): Promise<LocalResult> {
  if (!bigqueryEnabled()) return notConfigured();
  try {
    if (name === "bigquery_datasets") {
      const datasets = await bqDatasets();
      return { ok: true, data: { datasets }, summary: `${datasets.length} datasets: ${datasets.slice(0, 12).join(", ")}` };
    }
    if (name === "bigquery_schema") {
      const { dataset, table } = (input ?? {}) as { dataset?: string; table?: string };
      if (!dataset || typeof dataset !== "string") return { ok: false, error: "Supply dataset (from bigquery_datasets)." };
      if (!table) {
        const r = await bqListTables(dataset);
        return { ok: true, data: { dataset, tables: r }, summary: `${r.length} tables in ${dataset}: ${r.slice(0, 15).join(", ")}` };
      }
      const info = await bqTableInfo(dataset, table);
      return {
        ok: true,
        data: { dataset, table, ...info, columns: info.columns },
        summary: `${dataset}.${table}: ${info.columns.length} columns, ~${info.rowCount} rows${info.description ? ` — ${info.description}` : ""}`,
      };
    }
    if (name === "bigquery_lineage") {
      const { table } = (input ?? {}) as { table?: string };
      if (!table || typeof table !== "string") return { ok: false, error: "Supply table, e.g. 'fsdm.fct_gl_balance'." };
      const lin = bqLineage(table);
      const flows = lin.flows;
      return {
        ok: true,
        data: lin,
        summary: flows.length
          ? `Lineage for ${table}: ${flows.length} flows, e.g. ${flows[0].src} → ${flows[0].event} → ${flows[0].account} ${flows[0].account_name} → ${flows[0].fs_line}`
          : `No FSDM lineage flows matched ${table}; showing the finance model's lineage coverage only.`,
      };
    }
    // bigquery_query
    const { sql, prompt, limit } = (input ?? {}) as { sql?: string; prompt?: string; limit?: number };
    if (!sql || typeof sql !== "string") return { ok: false, error: "Supply sql: one SELECT statement converted from the user's prompt." };
    let clean: string;
    try {
      clean = assertReadonly(sql);
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const max = Math.min(Math.max(1, Math.floor(limit ?? 500)), 500);
    const r = await bqQuery(clean, max);
    const preview = r.rows.slice(0, 20);
    return {
      ok: true,
      data: {
        sql: clean, prompt: prompt ?? null, columns: r.columns, rows: preview,
        totalRows: r.totalRows, truncated: r.truncated, returned: preview.length,
      },
      summary: `${r.totalRows} row(s) from ${r.columns.length} column(s)${r.truncated ? ` (showing first ${preview.length})` : ""}${prompt ? ` — prompt: "${prompt}"` : ""}`,
    };
  } catch (e) {
    return { ok: false, error: `BigQuery: ${(e as Error).message}` };
  }
}
