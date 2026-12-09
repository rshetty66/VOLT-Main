/**
 * Reading a statement result, and building a name that cannot be "undefined".
 *
 * `GET /api/warehouse/statement` answers with `rows` as objects keyed by column name, because that is
 * what the SQL Statement Execution API gives and what every server-side caller wants. The Datasets
 * tab used to read them by index — `String(row[0])` — which is `"undefined"` for an object, so
 * `SHOW CATALOGS` produced a catalog named "undefined", and the next click asked Databricks for
 * `undefined.<schema>.<table>`: `NO_SUCH_CATALOG_EXCEPTION: Catalog 'undefined' was not found`.
 *
 * Two rules fall out of that, and they live here so a test can hold them:
 *
 *   cellsOf     read a row by the columns the warehouse named, whatever shape the row arrived in.
 *   qualified   build `catalog.schema.table`, or nothing at all when a part is missing. A query is
 *               never sent with an identifier that is absent; the caller states what is missing.
 */

export interface StatementLike {
  columns: string[];
  rows: Array<Record<string, unknown> | Array<string | number | null>>;
}

const cell = (value: unknown): string | number | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
};

/** Every row as cells, in the order the warehouse named the columns. */
export function cellsOf(result: StatementLike): Array<Array<string | number | null>> {
  return result.rows.map((row) => {
    if (Array.isArray(row)) return row.map(cell);
    return result.columns.map((column) => cell((row as Record<string, unknown>)[column]));
  });
}

/**
 * The values of one column, by the names the warehouse uses for it. Falls back to the first column,
 * because `SHOW` statements differ across engines and a blank list is worse than a defensible one.
 */
export function columnValues(result: StatementLike, preferred: string[]): string[] {
  const wanted = preferred.find((name) => result.columns.some((column) => column.toLowerCase() === name.toLowerCase()));
  const index = wanted
    ? result.columns.findIndex((column) => column.toLowerCase() === wanted.toLowerCase())
    : result.columns.length > 0
      ? 0
      : -1;
  if (index < 0) return [];
  return cellsOf(result)
    .map((cells) => cells[index])
    .filter((value) => value !== null && value !== undefined && String(value).trim() !== "")
    .map((value) => String(value));
}

/**
 * A qualified name, or null when any part is missing or blank.
 *
 * Returning null is the point: the caller has to say which part is missing, and no statement reaches
 * Databricks with `undefined` where a catalog should be.
 */
export function qualified(...parts: Array<string | undefined | null>): string | null {
  const clean = parts.map((part) => (part ?? "").trim());
  if (clean.length === 0) return null;
  if (clean.some((part) => part === "" || part.toLowerCase() === "undefined" || part.toLowerCase() === "null")) return null;
  return clean.join(".");
}
