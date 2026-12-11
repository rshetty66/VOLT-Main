/**
 * Banking > Ledger design (wireframe v13, Rakesh 2026-12-10: "need to see all 26 products", "more visual flow",
 * "don't make the page scroll, keep info in small units").
 *
 * One small tile per product in the Databricks product master (coverage rows), each with its own mini flow:
 * events > posting rules > GL accounts > FIM lines. Posting rules and the selected product's flow come from the
 * lineage rows. Nothing here names a product, line of business or ledger line: all of it is read from the data.
 */
export interface CoverageRow {
  product: string;
  group: string;
  lob: string;
  events: number;
  instruments: number;
  journals: number;
  accounts: number;
  fim_lines: number;
  status: string;
  /** Source systems mapped for the product, " / " separated. Counted, never shown: vendor names stay generic. */
  sources?: string;
}

export interface LedgerFlow {
  product: string;
  fpr: string;
  line: string;
  fs_line: string;
  account: string;
  account_name: string;
  journals: number;
}

export interface Tile {
  product: string;
  /** The number part of the product id, e.g. "05" for PRD-05. */
  short: string;
  group: string;
  lob: string;
  posting: boolean;
  events: number;
  rules: number;
  accounts: number;
  fimLines: number;
  instruments: number;
  /** Journal lines in lineage for this product. */
  lines: number;
  /** How many source systems are mapped to feed it. */
  sources: number;
}

export interface LobGroup {
  lob: string;
  tiles: Tile[];
  posting: number;
}

const POSTED = "POSTED";

export function tiles(rows: CoverageRow[], flows: LedgerFlow[]): Tile[] {
  const byProduct = new Map<string, LedgerFlow[]>();
  for (const f of flows) byProduct.set(f.product, [...(byProduct.get(f.product) ?? []), f]);
  return rows.map((r) => {
    const fl = byProduct.get(r.product) ?? [];
    return {
      product: r.product,
      short: r.product.replace(/^[A-Z]+-/, ""),
      group: r.group,
      lob: r.lob,
      posting: r.status === POSTED,
      events: r.events,
      rules: new Set(fl.map((f) => f.fpr)).size,
      accounts: r.accounts,
      fimLines: r.fim_lines,
      instruments: r.instruments,
      lines: fl.reduce((s, f) => s + f.journals, 0),
      sources: (r.sources ?? "").split("/").map((x) => x.trim()).filter(Boolean).length,
    };
  });
}

/** Lines of business in the order the product master first lists them, products sorted by id inside each. */
export function lobGroups(all: Tile[]): LobGroup[] {
  const order: string[] = [];
  for (const t of all) if (!order.includes(t.lob)) order.push(t.lob);
  return order.map((lob) => {
    const ts = all.filter((t) => t.lob === lob).sort((a, b) => a.product.localeCompare(b.product));
    return { lob, tiles: ts, posting: ts.filter((t) => t.posting).length };
  });
}

export interface FlowNode {
  name: string;
  value: number;
}
export interface FlowLink {
  from: [number, number];
  to: [number, number];
  value: number;
}
export interface ProductFlow {
  total: number;
  /** product, accounting line, FIM line */
  columns: FlowNode[][];
  links: FlowLink[];
}

export const OTHER = "Other";

/** Product > accounting line > FIM line for one product, the largest `top` of each column kept and the rest as Other. */
export function productFlow(flows: LedgerFlow[], product: string, label: string, top = 5): ProductFlow {
  const fl = flows.filter((f) => f.product === product);
  const total = fl.reduce((s, f) => s + f.journals, 0);
  const rank = (key: "line" | "fs_line"): FlowNode[] => {
    const m = new Map<string, number>();
    for (const f of fl) m.set(f[key], (m.get(f[key]) ?? 0) + f.journals);
    const sorted = [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    const kept = sorted.slice(0, top);
    const rest = sorted.slice(top).reduce((s, n) => s + n.value, 0);
    return rest ? [...kept, { name: OTHER, value: rest }] : kept;
  };
  const lines = rank("line");
  const fims = rank("fs_line");
  const at = (nodes: FlowNode[], name: string) => {
    const i = nodes.findIndex((n) => n.name === name);
    return i >= 0 ? i : nodes.findIndex((n) => n.name === OTHER);
  };
  const pair = new Map<string, number>();
  for (const f of fl) {
    const k = `${at(lines, f.line)}|${at(fims, f.fs_line)}`;
    pair.set(k, (pair.get(k) ?? 0) + f.journals);
  }
  const links: FlowLink[] = lines.map((n, i) => ({ from: [0, 0], to: [1, i], value: n.value }));
  for (const [k, value] of [...pair.entries()].sort()) {
    const [a, b] = k.split("|").map(Number);
    links.push({ from: [1, a], to: [2, b], value });
  }
  return { total, columns: [[{ name: label, value: total }], lines, fims], links };
}

/** The GL accounts a product posts to most, by journal lines. */
export function topAccounts(flows: LedgerFlow[], product: string, n = 4): { account: string; name: string; lines: number }[] {
  const m = new Map<string, { name: string; lines: number }>();
  for (const f of flows) {
    if (f.product !== product) continue;
    const cur = m.get(f.account) ?? { name: f.account_name, lines: 0 };
    cur.lines += f.journals;
    m.set(f.account, cur);
  }
  return [...m.entries()].map(([account, v]) => ({ account, ...v })).sort((a, b) => b.lines - a.lines).slice(0, n);
}

/** The page's one-sentence answer (board-ready spec 2026-12-11, principle 1), from the tiles only. */
export function ledgerHeadline(all: Tile[]): string {
  const posting = all.filter((t) => t.posting).length;
  const gaps = all.length - posting;
  const tail = gaps ? `; ${gaps} ${gaps === 1 ? "is" : "are"} designed and waiting on instrument data.` : ".";
  return `${posting} of ${all.length} products post to the ledger today${tail}`;
}

export interface CheckItem {
  label: string;
  done: boolean;
}

/** "What's needed to go live" for one product: each step is read off its own counts, nothing assumed. */
export function goLiveChecklist(t: Tile): CheckItem[] {
  return [
    { label: `Business events designed (${t.events})`, done: t.events > 0 },
    { label: `Instrument feed loaded into Databricks (${t.instruments.toLocaleString("en-US")} instruments)`, done: t.instruments > 0 },
    { label: `Journals posted through posting rules (${t.rules} rules in use)`, done: t.rules > 0 && t.lines > 0 },
    { label: `Lines traced to FIM and statement lines (${t.fimLines} FIM lines)`, done: t.fimLines > 0 },
  ];
}
