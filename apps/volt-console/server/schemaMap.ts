/**
 * Banking > FIM & lineage > Schema map: the finance model's tables, columns and joins as Unity Catalog records them.
 *
 * Nothing is listed here by name. The schemas are every schema in the catalog whose name starts with the registry
 * schema (registry, registry_r2r, registry_close, ...); the tables and their first columns come from
 * information_schema.columns; the joins are table edges from system.access.table_lineage, labelled with the key
 * columns the two tables share. A table added in Databricks appears on the next read without an edit here.
 */
import { runStatement, sqlString } from "./warehouse.js";

const catalog = (): string => process.env.VOLT_DATABRICKS_CATALOG?.trim() || "workspace";
const registry = (): string => process.env.VOLT_DATABRICKS_SCHEMA?.trim() || "registry";

/** Columns shown per table card; the card says how many more there are. */
export const COLUMNS_SHOWN = 6;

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
    t.columns = t.columns.slice(0, COLUMNS_SHOWN);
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
    joins.push({ from, to, on });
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
  return buildSchemaMap(cat, cols.rows, counts.mode === "live" ? counts.rows : [], edges);
}
