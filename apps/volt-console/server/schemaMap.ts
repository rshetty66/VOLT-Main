/**
 * Banking > FIM & lineage > Schema map: the finance model's tables, columns and joins as Unity Catalog records them.
 *
 * Nothing is listed here by name. The schemas are every schema in the catalog whose name starts with the registry
 * schema (registry, registry_r2r, registry_close, ...); the tables and their first columns come from
 * information_schema.columns (first columns plus every key column); the joins are table edges from
 * system.access.table_lineage, labelled with the key columns the two tables share, plus key links where one table
 * carries another's id column by name (marked kind "key"). A table added in Databricks appears on the next read without an edit here.
 */
import { runStatement, sqlString } from "./warehouse.js";

const catalog = (): string => process.env.VOLT_DATABRICKS_CATALOG?.trim() || "workspace";
/** A catalog name as a quoted identifier, so a name with a hyphen or other non-word character still parses. */
export const quoteIdent = (name: string): string => `\`${name.replace(/`/g, "``")}\``;
const registry = (): string => process.env.VOLT_DATABRICKS_SCHEMA?.trim() || "registry";

/** First columns read per table; key columns (`*_id`, `*_code`) are read wherever they sit. */
export const COLUMNS_SHOWN = 6;
/** Most columns kept per table (first columns, then keys); the card says how many more there are. */
export const COLUMNS_KEPT = 16;

export interface SchemaTable {
  schema: string;
  table: string;
  columns: { name: string; type: string }[];
  total_columns: number;
}
export interface SchemaJoin {
  from: string;
  to: string;
  /** Key-like columns (`*_id`, or a shared name) the two tables have in common. */
  on: string[];
  /** lineage: a job wrote `to` from `from` (system.access.table_lineage). key: `to` carries `from`'s id column by name. */
  kind: "lineage" | "key";
}
export interface SchemaMap {
  /** live: read from Unity Catalog just now. snapshot: the copy the snapshot builder stored (generated = when). */
  mode: "live" | "snapshot";
  generated?: string;
  catalog: string;
  schemas: string[];
  tables: SchemaTable[];
  joins: SchemaJoin[];
}

type Row = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** Pure: builds the map from information_schema rows and table-lineage edges. */
export function buildSchemaMap(cat: string, columns: Row[], counts: Row[], edges: Row[]): SchemaMap {
  const byKey = new Map<string, SchemaTable>();
  for (const c of columns) {
    const key = `${s(c.table_schema)}.${s(c.table_name)}`;
    const t = byKey.get(key) ?? { schema: s(c.table_schema), table: s(c.table_name), columns: [], total_columns: 0 };
    t.columns.push({ name: s(c.column_name), type: s(c.data_type).toLowerCase() });
    byKey.set(key, t);
  }
  for (const c of counts) {
    const t = byKey.get(`${s(c.table_schema)}.${s(c.table_name)}`);
    if (t) t.total_columns = Number(c.n) || t.columns.length;
  }
  for (const t of byKey.values()) {
    t.columns = t.columns.slice(0, COLUMNS_KEPT);
    if (!t.total_columns) t.total_columns = t.columns.length;
  }
  const strip = (full: string) => full.split(".").slice(-2).join(".");
  const joins: SchemaJoin[] = [];
  const seen = new Set<string>();
  for (const e of edges) {
    const from = strip(s(e.source)), to = strip(s(e.target));
    const a = byKey.get(from), b = byKey.get(to);
    if (!a || !b || from === to || seen.has(`${from}>${to}`)) continue;
    seen.add(`${from}>${to}`);
    const names = new Set(a.columns.map((c) => c.name));
    const on = b.columns.map((c) => c.name).filter((n) => names.has(n) && /(_id|_code|account)$/.test(n));
    joins.push({ from, to, on, kind: "lineage" });
  }
  // Key links: table B has column <x>_id and table A is named x (dim_x, fact_x, xs) and has that column too.
  // Only where lineage has no edge between the two, so every line on screen says which columns join it.
  const linked = (a: string, b: string) => seen.has(`${a}>${b}`) || seen.has(`${b}>${a}`);
  const stem = (name: string) => name.replace(/^(dim|fact|v|ref|map)_/, "").replace(/s$/, "");
  const byStem = new Map<string, SchemaTable[]>();
  for (const t of byKey.values()) byStem.set(stem(t.table), [...(byStem.get(stem(t.table)) ?? []), t]);
  for (const b of byKey.values()) {
    for (const c of b.columns) {
      const m = /^(.+)_id$/.exec(c.name);
      if (!m) continue;
      for (const a of byStem.get(stem(m[1])) ?? []) {
        const from = `${a.schema}.${a.table}`, to = `${b.schema}.${b.table}`;
        if (from === to || linked(from, to) || !a.columns.some((x) => x.name === c.name)) continue;
        seen.add(`${from}>${to}`);
        joins.push({ from, to, on: [c.name], kind: "key" });
      }
    }
  }
  const tables = [...byKey.values()].sort((x, y) => x.schema.localeCompare(y.schema) || x.table.localeCompare(y.table));
  return { mode: "live", catalog: cat, schemas: [...new Set(tables.map((t) => t.schema))], tables, joins };
}

/** The rows the snapshot builder stores for the schema map (same reads as readSchemaMap), so it draws without a warehouse. */
export interface SchemaSnapshot {
  columns: Row[];
  counts: Row[];
  edges: Row[];
}

/** Pure: the schema map from the snapshot's stored rows, or null when the snapshot has none. */
export function snapshotSchemaMap(cat: string, generated: string, rows: SchemaSnapshot | undefined): SchemaMap | null {
  if (!rows || !rows.columns?.length) return null;
  return { ...buildSchemaMap(cat, rows.columns, rows.counts ?? [], rows.edges ?? []), mode: "snapshot", generated };
}

export async function readSchemaMap(): Promise<SchemaMap | { mode: "snapshot"; reason: string }> {
  const cat = quoteIdent(catalog());
  const like = sqlString(`${registry().replace(/[%_]/g, (m) => `\\${m}`)}%`);
  const where = `table_schema LIKE ${like} AND table_name NOT LIKE 'ops\\_%'`;
  const cols = await runStatement(
    `SELECT table_schema, table_name, column_name, data_type FROM ${cat}.information_schema.columns WHERE ${where} AND ordinal_position <= ${COLUMNS_SHOWN} ORDER BY table_schema, table_name, ordinal_position`,
    1000,
  );
  if (cols.mode !== "live") return cols;
  // Key columns further along each table, so links can name the columns that join them (a second read keeps each under
  // the warehouse's 1,000-row inline limit).
  const keys = await runStatement(
    `SELECT table_schema, table_name, column_name, data_type FROM ${cat}.information_schema.columns WHERE ${where} AND ordinal_position > ${COLUMNS_SHOWN} AND column_name RLIKE '(_id|_code)$' ORDER BY table_schema, table_name, ordinal_position`,
    1000,
  );
  const counts = await runStatement(
    `SELECT table_schema, table_name, count(*) AS n FROM ${cat}.information_schema.columns WHERE ${where} GROUP BY table_schema, table_name`,
    1000,
  );
  let edges: Row[] = [];
  try {
    const e = await runStatement(
      `SELECT DISTINCT source_table_full_name AS source, target_table_full_name AS target FROM system.access.table_lineage WHERE target_table_catalog = ${sqlString(catalog())} AND source_table_full_name IS NOT NULL AND event_date >= date_sub(current_date(), 90)`,
      1000,
    );
    if (e.mode === "live") edges = e.rows;
  } catch {
    // Lineage system tables need their own grant; the tables still draw without joins.
  }
  return buildSchemaMap(catalog(), [...cols.rows, ...(keys.mode === "live" ? keys.rows : [])], counts.mode === "live" ? counts.rows : [], edges);
}

/** Rows shown per page when a table is drilled into. */
export const SAMPLE_ROWS = 8;

/**
 * Pure: the read for one page of a table's rows, or null when the name is not a finance-model table. Only
 * `<schema>.<table>` names of plain identifiers under the registry schemas pass, so nothing else can reach the SQL.
 */
export function sampleStatement(cat: string, table: string, offset: number): string | null {
  const m = /^([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)$/.exec(table);
  if (!m || !m[1].startsWith(registry()) || m[2].startsWith("ops_") || !/^[A-Za-z0-9_]+$/.test(cat)) return null;
  const at = Math.max(0, Math.min(10_000, Math.floor(offset) || 0));
  return `SELECT * FROM \`${cat}\`.\`${m[1]}\`.\`${m[2]}\` LIMIT ${SAMPLE_ROWS + 1} OFFSET ${at}`;
}

export interface SampleRows {
  table: string;
  offset: number;
  columns: string[];
  rows: Record<string, unknown>[];
  more: boolean;
}

export async function readSampleRows(table: string, offset: number): Promise<SampleRows | { mode: "snapshot"; reason: string } | null> {
  const sql = sampleStatement(catalog(), table, offset);
  if (!sql) return null;
  const r = await runStatement(sql, SAMPLE_ROWS + 1);
  if (r.mode !== "live") return r;
  return { table, offset: Math.max(0, Math.floor(offset) || 0), columns: r.columns, rows: r.rows.slice(0, SAMPLE_ROWS), more: r.rows.length > SAMPLE_ROWS };
}

/**
 * Data lineage drill (Rakesh 2026-12-10: "lineage should drill to data"). A lineage hop whose value is a code (GL
 * account, posting rule, business event code, segment) opens the real rows that carry that code. Which table holds
 * them is read from information_schema, not named here: any finance-model table with a column whose name fits the
 * hop. Tables with "journal" in the name come first, then facts, then the rest.
 */
export const HOP_COLUMNS = {
  account: ["account_code", "gl_account_code", "gl_account", "account"],
  fpr: ["fpr", "fpr_code", "fpr_id", "posting_rule_code", "posting_rule", "rule_code"],
  arc: ["arc", "arc_code", "event_code", "event_type_code", "business_event_code"],
  segment: ["segment", "segment_code", "business_segment_code"],
  product: ["product_code", "product_id", "prd_id", "product"],
} as const;
export type Hop = keyof typeof HOP_COLUMNS;
export const isHop = (h: string): h is Hop => Object.prototype.hasOwnProperty.call(HOP_COLUMNS, h);

export type DrillPrefer = "journal" | "instrument";
export const isPrefer = (p: string): p is DrillPrefer => p === "journal" || p === "instrument";

export interface DrillTable {
  table: string;
  column: string;
}

/**
 * Pure: candidate tables, best first, from information_schema rows (table_schema, table_name, column_name).
 * `prefer` ("journal" or "instrument") puts tables with that word in the name first; journals lead by default.
 */
export function rankDrillTables(hop: Hop, rows: Row[], prefer: DrillPrefer = "journal"): DrillTable[] {
  const order: readonly string[] = HOP_COLUMNS[hop];
  const rank = (t: string) => (t.includes(prefer) ? 0 : /journal/.test(t) ? 1 : /^fact_/.test(t) ? 2 : 3);
  const seen = new Set<string>();
  return rows
    .map((r) => ({ table: `${s(r.table_schema)}.${s(r.table_name)}`, name: s(r.table_name), column: s(r.column_name).toLowerCase() }))
    .filter((r) => order.includes(r.column) && !r.name.startsWith("ops_"))
    .sort((a, b) => rank(a.name) - rank(b.name) || order.indexOf(a.column) - order.indexOf(b.column) || a.table.localeCompare(b.table))
    .filter((r) => (seen.has(r.table) ? false : (seen.add(r.table), true)))
    .map(({ table, column }) => ({ table, column }));
}

/**
 * Pure: one page of a table's rows where one column equals a value, and optionally a second column equals a second
 * value (Ledger design: one product's journals for one posting rule); null for anything but a plain finance-model name.
 */
export function drillStatement(cat: string, table: string, column: string, value: string, offset: number, and?: { column: string; value: string }): string | null {
  const base = sampleStatement(cat, table, offset);
  const ok = (c: string, v: string) => /^[A-Za-z0-9_]+$/.test(c) && !!v && v.length <= 200;
  if (!base || !ok(column, value) || (and && !ok(and.column, and.value))) return null;
  const extra = and ? ` AND CAST(\`${and.column}\` AS STRING) = ${sqlString(and.value)}` : "";
  return base.replace(/ LIMIT /, ` WHERE CAST(\`${column}\` AS STRING) = ${sqlString(value)}${extra} LIMIT `);
}

export interface DrillRows extends SampleRows {
  column: string;
  value: string;
  statement: string;
  candidates: DrillTable[];
}

export async function readDrillRows(
  hop: Hop,
  value: string,
  offset: number,
  pick?: string,
  opts: { fpr?: string; prefer?: DrillPrefer } = {},
): Promise<DrillRows | { mode: "snapshot"; reason: string } | null> {
  const cat = catalog();
  const like = sqlString(`${registry().replace(/[%_]/g, (m) => `\\${m}`)}%`);
  const wanted: string[] = [...HOP_COLUMNS[hop], ...(opts.fpr ? HOP_COLUMNS.fpr : [])];
  const names = [...new Set(wanted)].map(sqlString).join(", ");
  const cols = await runStatement(
    `SELECT table_schema, table_name, column_name FROM ${cat}.information_schema.columns WHERE table_schema LIKE ${like} AND lower(column_name) IN (${names})`,
    1000,
  );
  if (cols.mode !== "live") return cols;
  const candidates = rankDrillTables(hop, cols.rows, opts.prefer);
  const chosen = candidates.find((c) => c.table === pick) ?? candidates[0];
  if (!chosen) return { table: "", offset: 0, columns: [], rows: [], more: false, column: "", value, statement: "", candidates };
  // The posting rule narrows the rows only where the chosen table carries a rule column; elsewhere it is ignored.
  const fprCol = opts.fpr ? rankDrillTables("fpr", cols.rows).find((c) => c.table === chosen.table)?.column : undefined;
  const sql = drillStatement(cat, chosen.table, chosen.column, value, offset, fprCol && opts.fpr ? { column: fprCol, value: opts.fpr } : undefined);
  if (!sql) return null;
  const r = await runStatement(sql, SAMPLE_ROWS + 1);
  if (r.mode !== "live") return r;
  return { table: chosen.table, column: chosen.column, value, statement: sql, offset: Math.max(0, Math.floor(offset) || 0), columns: r.columns, rows: r.rows.slice(0, SAMPLE_ROWS), more: r.rows.length > SAMPLE_ROWS, candidates };
}
