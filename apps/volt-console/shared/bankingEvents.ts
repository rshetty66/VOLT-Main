/**
 * Banking > Business events, Accounting events and FIM & lineage (wireframes v8, approved by Rakesh 2026-12-10).
 *
 * Pure functions over the Databricks lineage rows (/api/finance/lineage): filter them, group them by business event or
 * by posting rule, and lay them out as lineage stages. Nothing here names an architecture layer: the lineage stages are
 * the columns the Databricks rows carry, in order, and a column the data does not carry is not drawn (Rakesh: "FSDF
 * and accounting hub should not be hardcoded").
 */

/** One lineage row as the console reads it, with the product resolved to its group and line of business. */
export interface LineageRow {
  src: string;
  arc: string;
  event: string;
  fpr: string;
  dr: string;
  cr: string;
  domain: string;
  line: string;
  account: string;
  account_name: string;
  fs_line: string;
  segment: string;
  product: string;
  lob: string;
  journals: number;
}

export type RowKey = Exclude<keyof LineageRow, "journals">;
export type Filters = Partial<Record<RowKey, string>> & { q?: string };

/** Rows that match every set filter, and the free-text search across all text columns. */
export function filterRows(rows: LineageRow[], f: Filters): LineageRow[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter((r) => {
    for (const [k, v] of Object.entries(f)) if (k !== "q" && v && r[k as RowKey] !== v) return false;
    if (!q) return true;
    return Object.entries(r).some(([k, v]) => k !== "journals" && String(v).toLowerCase().includes(q));
  });
}

/** The values a filter can take, from the rows themselves. */
export function options(rows: LineageRow[], key: RowKey): string[] {
  return [...new Set(rows.map((r) => r[key]))].filter(Boolean).sort();
}

export interface BusinessEvent {
  event: string;
  arc: string;
  domain: string;
  sources: string[];
  products: string[];
  rules: string[];
  journals: number;
}

/** One line per business event, biggest first. */
export function businessEvents(rows: LineageRow[]): BusinessEvent[] {
  const m = new Map<string, BusinessEvent & { s: Set<string>; p: Set<string>; r: Set<string> }>();
  for (const x of rows) {
    const e = m.get(x.event) ?? { event: x.event, arc: x.arc, domain: x.domain, sources: [], products: [], rules: [], journals: 0, s: new Set(), p: new Set(), r: new Set() };
    e.s.add(x.src);
    e.p.add(x.product);
    e.r.add(x.fpr);
    e.journals += x.journals;
    m.set(x.event, e);
  }
  return [...m.values()]
    .map(({ s, p, r, ...e }) => ({ ...e, sources: [...s].sort(), products: [...p].sort(), rules: [...r].sort() }))
    .sort((a, b) => b.journals - a.journals || a.event.localeCompare(b.event));
}

export interface PostingRule {
  fpr: string;
  event: string;
  dr: string;
  cr: string;
  account_name: string;
  fs_line: string;
  domain: string;
  lines: string[];
  segments: string[];
  journals: number;
}

/** One line per posting rule (accounting event), biggest first. */
export function postingRules(rows: LineageRow[]): PostingRule[] {
  const m = new Map<string, PostingRule & { l: Set<string>; g: Set<string> }>();
  for (const x of rows) {
    const r = m.get(x.fpr) ?? { fpr: x.fpr, event: x.event, dr: x.dr, cr: x.cr, account_name: x.account_name, fs_line: x.fs_line, domain: x.domain, lines: [], segments: [], journals: 0, l: new Set(), g: new Set() };
    r.l.add(x.line);
    r.g.add(x.segment);
    r.journals += x.journals;
    m.set(x.fpr, r);
  }
  return [...m.values()]
    .map(({ l, g, ...r }) => ({ ...r, lines: [...l].sort(), segments: [...g].sort() }))
    .sort((a, b) => b.journals - a.journals || a.fpr.localeCompare(b.fpr));
}

/** GL accounts a set of rows debits or credits. */
export function accountsHit(rows: LineageRow[]): number {
  return new Set(rows.flatMap((r) => [r.dr, r.cr])).size;
}

/**
 * The lineage columns, left to right, with the label for each. This is the order of the lineage row, not an
 * architecture: when the snapshot carries its own stage list (written from the Databricks column comments), that list
 * wins; either way a column the rows do not carry is dropped.
 */
export const LINEAGE_COLUMNS: { key: RowKey; label: string }[] = [
  { key: "src", label: "Source system" },
  { key: "event", label: "Business event" },
  { key: "fpr", label: "Posting rule" },
  { key: "account_name", label: "GL account" },
  { key: "line", label: "FIM line" },
  { key: "fs_line", label: "Statement line" },
  { key: "segment", label: "Segment" },
];

export function lineageStages(rows: LineageRow[], fromSnapshot?: { key: string; label: string }[]): { key: RowKey; label: string }[] {
  const list = (fromSnapshot?.length ? fromSnapshot : LINEAGE_COLUMNS) as { key: RowKey; label: string }[];
  return list.filter((s) => rows.some((r) => r[s.key] !== undefined && r[s.key] !== ""));
}

/** Each stage's values with their journals, biggest first; `on` marks the values on the traced path. */
export function stageNodes(rows: LineageRow[], key: RowKey, traced: LineageRow[]): { value: string; journals: number; on: boolean }[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r[key], (m.get(r[key]) ?? 0) + r.journals);
  const on = new Set(traced.map((r) => r[key]));
  return [...m.entries()].map(([value, journals]) => ({ value, journals, on: on.has(value) })).sort((a, b) => b.journals - a.journals);
}
