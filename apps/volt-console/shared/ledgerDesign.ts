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

/* ---------- Ledger design v23 (Rakesh 2026-12-12): one product at a time, its life cycle and how each event posts.
 * No counts of events or journals on screen (Rakesh 2026-12-12 00:10): journals only order the lists. ---------- */

export interface PathFlow extends LedgerFlow {
  src: string;
  arc: string;
  event: string;
  rule_dr: string;
  rule_cr: string;
  line4: string;
  segment: string;
  dr: number;
}

export interface PostingPath {
  arc: string;
  event: string;
  fpr: string;
  /** Accounting line the rule belongs to (taxonomy L3) and its L4. */
  line: string;
  line4: string;
  debit: { account: string; name: string };
  credit: { account: string; name: string };
  statementLines: string[];
  sources: string[];
  /** CA$ debits for this path, and its split by segment. */
  amount: number;
  segments: { segment: string; amount: number }[];
  /** Ordering only, never shown. */
  weight: number;
}

/** Every (event, rule) path one product posts through, largest first. */
export function postingPaths(flows: PathFlow[], product: string): PostingPath[] {
  const by = new Map<string, PathFlow[]>();
  for (const f of flows) if (f.product === product) by.set(`${f.arc}|${f.fpr}`, [...(by.get(`${f.arc}|${f.fpr}`) ?? []), f]);
  const name = (fl: PathFlow[], acct: string) => fl.find((f) => f.account === acct)?.account_name ?? "";
  return [...by.values()]
    .map((fl) => {
      const f0 = fl[0];
      const seg = new Map<string, number>();
      for (const f of fl) if (f.account === f0.rule_dr || f0.rule_dr === f0.rule_cr) seg.set(f.segment, (seg.get(f.segment) ?? 0) + f.dr);
      const fs = new Map<string, number>();
      for (const f of fl) fs.set(f.fs_line, (fs.get(f.fs_line) ?? 0) + f.journals);
      return {
        arc: f0.arc,
        event: f0.event,
        fpr: f0.fpr,
        line: f0.line,
        line4: f0.line4,
        debit: { account: f0.rule_dr, name: name(fl, f0.rule_dr) },
        credit: { account: f0.rule_cr, name: name(fl, f0.rule_cr) },
        statementLines: [...fs.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k),
        sources: [...new Set(fl.map((f) => f.src))],
        amount: fl.reduce((t, f) => t + f.dr, 0),
        segments: [...seg.entries()].map(([segment, amount]) => ({ segment, amount })).sort((a, b) => b.amount - a.amount),
        weight: fl.reduce((t, f) => t + f.journals, 0),
      };
    })
    .sort((a, b) => b.weight - a.weight || a.event.localeCompare(b.event));
}

export interface LifeStage {
  id: string;
  stage: string;
  events: { event: string; arc: string; fpr: string; financial: boolean }[];
}
export interface LifePath {
  arc: string;
  fpr: string;
  stg: string;
  also: string[];
  gaap: string;
  note: string;
}
export interface ProductLifecycle {
  available: boolean;
  stages: LifeStage[];
  paths: LifePath[];
}

/** The registry stage of one posting path: exact (event, rule) match first, then the event alone. */
export function stageOf(lc: ProductLifecycle | null, arc: string, fpr: string): { stg: string; exact: boolean } | null {
  if (!lc) return null;
  const exact = lc.paths.find((p) => p.arc === arc && p.fpr === fpr);
  if (exact) return { stg: exact.stg, exact: true };
  const loose = lc.paths.find((p) => p.arc === arc);
  return loose ? { stg: loose.stg, exact: false } : null;
}

/** Short chevron label for a registry stage name: the text before " / " or " & ", kept whole when short. */
export function shortStage(stage: string): string {
  return stage.split(/[ /,&]+/)[0] || stage;
}

export interface Completeness {
  label: string;
  detail: string;
  state: "ok" | "wait" | "bad";
  /** What to fix, in words for the headline, when the check is not ok. */
  fix?: string;
}

/** "Is this ledger design complete?" for one product, each check read off the data. */
export function completeness(t: Tile, paths: PostingPath[], lc: ProductLifecycle | null): Completeness[] {
  const declared = lc ? lc.stages.flatMap((s) => s.events.filter((e) => e.financial)) : [];
  const posting = new Set(paths.map((p) => p.arc));
  const unposted = [...new Map(declared.filter((e) => !posting.has(e.arc)).map((e) => [e.arc, e])).values()];
  const outside = lc ? paths.filter((p) => !stageOf(lc, p.arc, p.fpr)?.exact) : [];
  const fsl = new Set(paths.flatMap((p) => p.statementLines));
  const gaap = lc ? lc.paths.filter((p) => p.gaap && p.gaap !== "No") : [];
  return [
    { label: "Instrument feed loaded", detail: t.instruments ? "instruments are in Databricks" : "no instruments yet, so nothing can post", state: t.instruments ? "ok" : "wait", fix: "load its instrument feed" },
    lc
      ? { label: "Every designed event posts", detail: unposted.length ? `not posting yet: ${unposted.slice(0, 3).map((e) => e.event).join("; ")}${unposted.length > 3 ? "…" : ""}` : "each financial event in the catalogue has journals", state: unposted.length ? "wait" : "ok", fix: "some designed events are not posting yet" }
      : { label: "Every designed event posts", detail: "event catalogue not in this snapshot", state: "wait" },
    lc
      ? { label: "Every posting path is in the catalogue", detail: outside.length ? `${outside.map((p) => `${p.event} (${p.fpr})`).slice(0, 2).join("; ")}${outside.length > 2 ? "…" : ""} post but are not declared for this product` : "each event and rule that posts is declared", state: outside.length ? "bad" : "ok", fix: outside.length === 1 ? "one posting path is missing from the event catalogue" : "some posting paths are missing from the event catalogue" }
      : { label: "Every posting path is in the catalogue", detail: "event catalogue not in this snapshot", state: "wait" },
    { label: "Lands on statement lines", detail: fsl.size ? [...fsl].slice(0, 3).join(", ") + (fsl.size > 3 ? "…" : "") : "no statement line yet", state: fsl.size ? "ok" : "wait" },
    { label: "GAAP difference rules", detail: gaap.length ? `${gaap.length === 1 ? "one rule posts" : "some rules post"} a US GAAP difference; see the GAAP tab` : "IFRS and US GAAP treat these events the same", state: "ok" },
  ];
}

/** Business headline for the selected product: what it posts to, and what (if anything) is off. */
export function productHeadline(t: Tile, paths: PostingPath[], checks: Completeness[]): string {
  if (!paths.length) return `${t.group} is designed but not posting yet: its instrument feed is the missing piece.`;
  const rules = new Set(paths.map((p) => p.fpr)).size;
  const accts = new Set(paths.flatMap((p) => [p.debit.account, p.credit.account])).size;
  const fsl = new Set(paths.flatMap((p) => p.statementLines)).size;
  const bad = checks.find((c) => c.state === "bad") ?? checks.find((c) => c.state === "wait");
  const tail = bad?.fix ? `, but ${bad.fix}.` : "; the design is complete.";
  return `${t.group} posts through ${rules} rules to ${accts} GL accounts and ${fsl} statement lines${tail}`;
}
