/**
 * Shared helpers for the v15 studios (Rakesh 2026-12-10: "combine ideas like this", process mining variant paths +
 * operating model studio). Pure functions over the Databricks lineage rows; nothing is typed in.
 */
export type Row = Record<string, string | number> & { journals: number };

/** The n values of one column carrying the most journal lines. */
export function topValues(rows: Row[], key: string, n: number): { value: string; journals: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(String(r[key] ?? ""), (m.get(String(r[key] ?? "")) ?? 0) + r.journals);
  return [...m.entries()].filter(([v]) => v).map(([value, journals]) => ({ value, journals })).sort((a, b) => b.journals - a.journals).slice(0, n);
}

export const distinct = (rows: Row[], key: string): number => new Set(rows.map((r) => String(r[key] ?? "")).filter(Boolean)).size;
export const lines = (rows: { journals: number }[]): number => rows.reduce((t, r) => t + r.journals, 0);

/** Process-mining variants: each distinct path through `keys`, biggest first, with its share of journal lines. */
export function variantPaths(rows: Row[], keys: string[], n: number): { steps: string[]; journals: number; share: number }[] {
  const total = lines(rows) || 1;
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = keys.map((x) => String(r[x] ?? "")).join("\u0001");
    m.set(k, (m.get(k) ?? 0) + r.journals);
  }
  return [...m.entries()]
    .map(([k, journals]) => ({ steps: k.split("\u0001"), journals, share: journals / total }))
    .sort((a, b) => b.journals - a.journals)
    .slice(0, n);
}

/** A left-to-right, then right-to-left snake of `count` boxes, `per` to a row: the process-order layout. */
export function snake(count: number, per: number, w: number, rowH: number, gap: number): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const r = Math.floor(i / per);
    const c = i % per;
    const cc = r % 2 ? per - 1 - c : c;
    return { x: cc * (w + gap), y: r * rowH };
  });
}

/** Where process order switches between an agent and a person. */
export function handoffs(kinds: boolean[]): number {
  return kinds.reduce((n, k, i) => (i && k !== kinds[i - 1] ? n + 1 : n), 0);
}
