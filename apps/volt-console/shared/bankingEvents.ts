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

/* ---- Wireframes v19 (Rakesh 2026-12-10: "more visual, I cannot see half"): event map, event path, sankey. ---- */

const sumBy = (rows: LineageRow[], key: RowKey): Map<string, number> => {
  const m = new Map<string, number>();
  for (const r of rows) if (r[key]) m.set(r[key], (m.get(r[key]) ?? 0) + r.journals);
  return m;
};
const top = (m: Map<string, number>): string => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? "";

export interface MapEvent {
  event: string;
  arc: string;
  src: string;
  journals: number;
}
export interface MapGroup {
  line: string;
  journals: number;
  events: MapEvent[];
}

/** Every business event, grouped by the accounting line it posts to, biggest first; colour comes from its main source. */
export function eventMap(rows: LineageRow[]): MapGroup[] {
  const byLine = new Map<string, LineageRow[]>();
  for (const r of rows) byLine.set(r.line || "Unassigned", [...(byLine.get(r.line || "Unassigned") ?? []), r]);
  return [...byLine.entries()]
    .map(([line, rs]) => {
      const byEvent = new Map<string, LineageRow[]>();
      for (const r of rs) byEvent.set(r.event, [...(byEvent.get(r.event) ?? []), r]);
      const events = [...byEvent.entries()]
        .map(([event, er]) => ({ event, arc: er[0].arc, src: top(sumBy(er, "src")), journals: er.reduce((t, x) => t + x.journals, 0) }))
        .sort((a, b) => b.journals - a.journals || a.event.localeCompare(b.event));
      return { line, journals: events.reduce((t, e) => t + e.journals, 0), events };
    })
    .sort((a, b) => b.journals - a.journals || a.line.localeCompare(b.line));
}

/** Groups split into n columns of about the same height (header + one row per event), each column keeping the order. */
export function balanceColumns<T extends { events: unknown[] }>(groups: T[], n: number): T[][] {
  const cols: T[][] = Array.from({ length: Math.max(1, n) }, () => []);
  const h = cols.map(() => 0);
  for (const g of groups) {
    const i = h.indexOf(Math.min(...h));
    cols[i].push(g);
    h[i] += g.events.length + 1.5;
  }
  return cols;
}

/** A GL account's name from the rows that post to it, or "" when no row names it. */
export function accountName(rows: LineageRow[], code: string): string {
  return rows.find((r) => r.account === code)?.account_name ?? "";
}

export interface EventPath {
  event: string;
  arc: string;
  line: string;
  domain: string;
  journals: number;
  products: number;
  src: string;
  fpr: string;
  dr: string;
  drName: string;
  cr: string;
  crName: string;
  fsLine: string;
  landsOn: { value: string; journals: number }[];
  segments: { value: string; journals: number }[];
}

/** How one business event posts: its main source, rule, debit and credit account, and where it lands. */
export function eventPath(rows: LineageRow[], event: string, all: LineageRow[] = rows): EventPath | null {
  const er = rows.filter((r) => r.event === event);
  if (!er.length) return null;
  const fpr = top(sumBy(er, "fpr"));
  const rule = er.find((r) => r.fpr === fpr)!;
  const list = (k: RowKey) => [...sumBy(er, k).entries()].map(([value, journals]) => ({ value, journals })).sort((a, b) => b.journals - a.journals || a.value.localeCompare(b.value));
  const landsOn = list("fs_line");
  return {
    event,
    arc: er[0].arc,
    line: top(sumBy(er, "line")),
    domain: top(sumBy(er, "domain")),
    journals: er.reduce((t, x) => t + x.journals, 0),
    products: new Set(er.map((r) => r.product)).size,
    src: top(sumBy(er, "src")),
    fpr,
    dr: rule.dr,
    drName: accountName(all, rule.dr),
    cr: rule.cr,
    crName: accountName(all, rule.cr),
    fsLine: landsOn[0]?.value ?? "",
    landsOn,
    segments: list("segment"),
  };
}

export interface SankeyNode {
  col: 0 | 1 | 2;
  key: string;
  label: string;
  value: number;
  y: number;
  h: number;
}
export interface SankeyLink {
  from: string;
  to: string;
  col: 0 | 1;
  event: string;
  value: number;
  sy: number;
  ty: number;
  w: number;
}

/**
 * Business event → GL account → statement line, band width = journals. Takes the n biggest events; every link is
 * split by event so a selected event lights its whole path. Node keys are prefixed by column (e:, a:, s:).
 */
export function sankeyLayout(rows: LineageRow[], n: number, height: number, gap = 4): { nodes: SankeyNode[]; links: SankeyLink[]; events: number; shown: number } {
  const evTotals = sumBy(rows, "event");
  const keep = new Set([...evTotals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([e]) => e));
  const rs = rows.filter((r) => keep.has(r.event));
  const colOf: [string, (r: LineageRow) => string, (r: LineageRow) => string][] = [
    ["e:", (r) => r.event, (r) => r.event],
    ["a:", (r) => r.account, (r) => `${r.account} ${r.account_name}`.trim()],
    ["s:", (r) => r.fs_line, (r) => r.fs_line],
  ];
  const cols = colOf.map(([p, k, l]) => {
    const m = new Map<string, { label: string; value: number }>();
    for (const r of rs) {
      const key = p + k(r);
      const v = m.get(key) ?? { label: l(r), value: 0 };
      v.value += r.journals;
      m.set(key, v);
    }
    return [...m.entries()].sort((a, b) => b[1].value - a[1].value || a[0].localeCompare(b[0]));
  });
  const total = rs.reduce((t, r) => t + r.journals, 0) || 1;
  const maxN = Math.max(1, ...cols.map((c) => c.length));
  const minH = Math.min(12, Math.max(2, (height - gap * (maxN - 1)) / maxN / 2));
  const k = Math.max(0, Math.min(...cols.map((c) => (height - gap * (c.length - 1) - minH * c.length) / total)));
  const nodes: SankeyNode[] = [];
  cols.forEach((c, i) => {
    let y = 0;
    for (const [key, v] of c) {
      const h = minH + v.value * k;
      nodes.push({ col: i as 0 | 1 | 2, key, label: v.label, value: v.value, y, h });
      y += h + gap;
    }
  });
  const at = new Map(nodes.map((x) => [x.key, x]));
  const raw = new Map<string, SankeyLink>();
  for (const r of rs) {
    const pairs: [string, string, 0 | 1][] = [["e:" + r.event, "a:" + r.account, 0], ["a:" + r.account, "s:" + r.fs_line, 1]];
    for (const [from, to, col] of pairs) {
      const id = `${from}|${to}|${r.event}`;
      const l = raw.get(id) ?? { from, to, col, event: r.event, value: 0, sy: 0, ty: 0, w: 0 };
      l.value += r.journals;
      raw.set(id, l);
    }
  }
  const links = [...raw.values()];
  const outOff = new Map<string, number>();
  const inOff = new Map<string, number>();
  const ny = (key: string) => at.get(key)!.y;
  for (const l of [...links].sort((a, b) => ny(a.from) - ny(b.from) || ny(a.to) - ny(b.to) || a.event.localeCompare(b.event))) {
    const s = at.get(l.from)!;
    l.w = l.value * k;
    const o = outOff.get(l.from) ?? 0;
    l.sy = s.y + minH / 2 + o + l.w / 2;
    outOff.set(l.from, o + l.w);
  }
  for (const l of [...links].sort((a, b) => ny(a.to) - ny(b.to) || ny(a.from) - ny(b.from) || a.event.localeCompare(b.event))) {
    const t = at.get(l.to)!;
    const o = inOff.get(l.to) ?? 0;
    l.ty = t.y + minH / 2 + o + l.w / 2;
    inOff.set(l.to, o + l.w);
  }
  return { nodes, links, events: evTotals.size, shown: keep.size };
}

/** One lineage column for the trace: this path's values first (lit), then the biggest others, up to `max`. */
export function traceColumn(rows: LineageRow[], key: RowKey, traced: LineageRow[], max = 5): { value: string; journals: number; on: boolean }[] & { more?: number } {
  const all = stageNodes(rows, key, traced);
  const pathJ = sumBy(traced, key);
  const on = all.filter((x) => x.on).map((x) => ({ ...x, journals: pathJ.get(x.value) ?? x.journals })).sort((a, b) => b.journals - a.journals);
  const off = all.filter((x) => !x.on);
  const shown = [...on, ...off.slice(0, Math.max(0, max - on.length))] as { value: string; journals: number; on: boolean }[] & { more?: number };
  shown.more = all.length - shown.length;
  return shown;
}

/**
 * A chart label broken into lines of at most `chars` characters at spaces, never cut short with an ellipsis
 * (board-ready spec 2026-12-11: no truncated business labels). A word longer than a line gets a line of its own.
 */
export function wrapLabel(text: string, chars: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= chars) cur += ` ${w}`;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** The fewest posting rules that carry at least `share` of the journals: how concentrated the rule book is. */
export function rulesCarrying(rows: LineageRow[], share = 0.8): number {
  const m = sumBy(rows, "fpr");
  const total = [...m.values()].reduce((t, v) => t + v, 0);
  let run = 0;
  let n = 0;
  for (const v of [...m.values()].sort((a, b) => b - a)) {
    if (run >= share * total) break;
    run += v;
    n++;
  }
  return n;
}

/** The biggest value of one column by journals, and its share of all journals. */
export function topShare(rows: LineageRow[], key: RowKey): { value: string; journals: number; share: number } {
  const m = sumBy(rows, key);
  const total = [...m.values()].reduce((t, v) => t + v, 0) || 1;
  const [value, journals] = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? ["", 0];
  return { value, journals, share: journals / total };
}

/**
 * The Data lineage headline (board-ready spec 2026-12-11, screen 3): one sentence with the figures for the traced
 * event, and the journals outside lineage named when there are any.
 */
export function traceHeadline(event: string, traced: LineageRow[], hops: number, outside: number): string {
  // No journal counts in the sentence (Rakesh 2026-12-12): what traces where, and whether the book has a break.
  const segs = new Set(traced.map((r) => r.segment).filter(Boolean)).size;
  const lines = new Set(traced.map((r) => r.fs_line).filter(Boolean)).size;
  const tail = outside > 0 ? `; lineage break: ${outside === 1 ? "a journal" : "some journals"} in the book ${outside === 1 ? "has" : "have"} no posting rule` : "; every journal in the book traces to a rule";
  return `${event} traces through ${hops} hops to ${lines} statement line${lines === 1 ? "" : "s"} in ${segs} segment${segs === 1 ? "" : "s"}${tail}.`;
}
