/**
 * FIM & lineage > Schema map as a join explorer (wireframe v16): one focus table, the tables it reads from, the tables
 * built from it, and the columns each link joins on. Pure helpers over /api/finance/schema; no table is named here.
 */
export interface XTable {
  schema: string;
  table: string;
  columns: { name: string; type: string }[];
  total_columns: number;
}
export interface XJoin {
  from: string;
  to: string;
  on: string[];
  kind?: "lineage" | "key";
}

export const keyOf = (t: { schema: string; table: string }): string => `${t.schema}.${t.table}`;

/** Links per table, both directions. */
export function linkCounts(joins: XJoin[]): Map<string, number> {
  const n = new Map<string, number>();
  for (const j of joins) {
    n.set(j.from, (n.get(j.from) ?? 0) + 1);
    n.set(j.to, (n.get(j.to) ?? 0) + 1);
  }
  return n;
}

/** Tables the focus reads from (left) and tables built from it (right). */
export function neighbours(focus: string, joins: XJoin[]): { reads: XJoin[]; builds: XJoin[] } {
  return { reads: joins.filter((j) => j.to === focus && j.from !== focus), builds: joins.filter((j) => j.from === focus && j.to !== focus) };
}

/** Shortest chain of tables between two tables over links in either direction; [] when none. */
export function findPath(a: string, b: string, joins: XJoin[]): string[] {
  if (!a || !b) return [];
  if (a === b) return [a];
  const adj = new Map<string, string[]>();
  for (const j of joins) {
    adj.set(j.from, [...(adj.get(j.from) ?? []), j.to]);
    adj.set(j.to, [...(adj.get(j.to) ?? []), j.from]);
  }
  const prev = new Map<string, string>([[a, ""]]);
  const queue = [a];
  while (queue.length) {
    const at = queue.shift() as string;
    for (const n of adj.get(at) ?? []) {
      if (prev.has(n)) continue;
      prev.set(n, at);
      if (n === b) {
        const path = [b];
        let p = at;
        while (p) {
          path.unshift(p);
          p = prev.get(p) ?? "";
        }
        return path;
      }
      queue.push(n);
    }
  }
  return [];
}

/** The link between two adjacent tables of a path, in either direction. */
export function linkBetween(a: string, b: string, joins: XJoin[]): XJoin | undefined {
  return joins.find((j) => (j.from === a && j.to === b) || (j.from === b && j.to === a));
}

/** The table with the most links, so the page opens on something connected. */
export function defaultFocus(tables: XTable[], joins: XJoin[]): string {
  const n = linkCounts(joins);
  return [...tables].map(keyOf).sort((x, y) => (n.get(y) ?? 0) - (n.get(x) ?? 0) || x.localeCompare(y))[0] ?? "";
}

/** Starting questions, each shown only when a table matching its pattern is in the catalog. */
const QUESTIONS: [RegExp, string][] = [
  [/journal.*line|journal_line|gl_line/, "Where does a journal line get its account?"],
  [/trial_balance/, "What feeds the trial balance?"],
  [/close_task/, "Which tables does the close read?"],
  [/exchange_rate|fx_rate/, "How do FX rates reach the ledger?"],
  [/gaap/, "Where do GAAP differences come from?"],
  [/instrument/, "What does an instrument connect to?"],
];
export function questions(tables: XTable[], joins: XJoin[]): { q: string; key: string }[] {
  const n = linkCounts(joins);
  return QUESTIONS.flatMap(([re, q]) => {
    const hit = tables.filter((t) => re.test(t.table)).sort((a, b) => (n.get(keyOf(b)) ?? 0) - (n.get(keyOf(a)) ?? 0))[0];
    return hit ? [{ q, key: keyOf(hit) }] : [];
  });
}

/** Columns two tables share by name. */
export function shared(a: XTable | undefined, b: XTable | undefined): { name: string; type: string }[] {
  if (!a || !b) return [];
  const names = new Set(b.columns.map((c) => c.name));
  return a.columns.filter((c) => names.has(c.name));
}

/** A ready query for one link; says so when lineage records the link but no shared key column was found. */
export function joinSql(j: XJoin, catalog: string): string {
  const from = `${catalog}.${j.from}`;
  const to = `${catalog}.${j.to}`;
  if (!j.on.length) return `-- Lineage records ${j.to} written from ${j.from};\n-- no shared key column was found.\nSELECT * FROM ${to}\nLIMIT 20`;
  const on = j.on.map((k, i) => `${i ? "  AND" : "  ON"} b.${k} = a.${k}`).join("\n");
  return `SELECT a.*, b.*\nFROM ${from} a\nJOIN ${to} b\n${on}\nLIMIT 20`;
}

/** Plain words for a link, from the two names and keys only. */
export function sayLink(j: XJoin): string {
  const short = (k: string) => k.split(".").pop() ?? k;
  const keys = j.on.length ? `Join on ${j.on.join(", ")}.` : "No shared key column was found.";
  return j.kind === "key"
    ? `${short(j.to)} carries ${short(j.from)}'s key. ${keys}`
    : `A job writes ${short(j.to)} from ${short(j.from)}. ${keys}`;
}
