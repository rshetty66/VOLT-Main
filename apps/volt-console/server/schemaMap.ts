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
  mode: "live";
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

export async function readSchemaMap(): Promise<SchemaMap | { mode: "snapshot"; reason: string }> {
  const cat = catalog();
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
      `SELECT DISTINCT source_table_full_name AS source, target_table_full_name AS target FROM system.access.table_lineage WHERE target_table_catalog = ${sqlString(cat)} AND source_table_full_name IS NOT NULL AND event_date >= date_sub(current_date(), 90)`,
      1000,
    );
    if (e.mode === "live") edges = e.rows;
  } catch {
    // Lineage system tables need their own grant; the tables still draw without joins.
  }
  return buildSchemaMap(cat, [...cols.rows, ...(keys.mode === "live" ? keys.rows : [])], counts.mode === "live" ? counts.rows : [], edges);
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
