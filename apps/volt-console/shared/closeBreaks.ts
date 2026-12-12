/**
 * Close > Breaks and Close > Variance: what is open and what moved, derived only from what Databricks returned.
 *
 * Real breaks only (Rakesh, 2026-12-12). Every item comes from a Databricks read the console already makes:
 *
 *   FX residual       registry_fx.v_fx_reconciliation by currency: the part of the difference the rate version
 *                     does not explain. No tolerance: any non-zero residual is a break (Rakesh, 2026-12-12).
 *   outside lineage   journals whose category has no posting rule (registry_r2r + registry.arc_posting_rule).
 *   rule gaps         registry.ops_ledger_category_gaps. When its journals disagree with the lineage count, the
 *                     item says so instead of picking one.
 *   failed gates      every ops_*_gate_results row that is not PASS.
 *   open close tasks  registry_close.fact_close_task for the latest period.
 *
 * The synthetic fact_recon_break table is deliberately not read here.
 */

export type Gate = { gate: string; status: string; detail: string };
export type FxRow = {
  currency: string; lines: number; functional: number; expected: number; actual: number;
  difference: number; explained: number; residual: number; volt_rate?: number; consol_rate?: number;
};
export type FxEntityRow = { entity: string; currency: string; lines: number; difference: number; explained: number; residual: number };
export type CloseRun = { period: string; entities: number; pre: number; elim: number; post: number; cta: number; status: string };

export type BreakSource = {
  generated: string;
  source?: string;
  fx: { difference: number; explained: number; residual: number; by_currency: FxRow[]; by_entity: FxEntityRow[]; gates: Gate[] };
  lineage: { journals_outside_lineage: number };
  events: { gaps: { arc: string; type: string; journals: number; products: number; reason: string }[]; gates: Gate[] };
  close: { runs: CloseRun[]; tasks: { stage: string; tasks: number; complete: number }[]; gates: Gate[] };
  coverage: { gates: Gate[] };
  gaap: { gates: Gate[] };
  r2r: { gates: Gate[] };
};

export type BreakKind = "fx" | "lineage" | "rule-gap" | "gate" | "close-task";
export type BreakStatus = "open" | "check" | "due";

export type BreakItem = {
  id: string;
  kind: BreakKind;
  title: string;
  where: string;
  /** CA$ amounts; null when Databricks returns no amount for this kind of break. */
  difference: number | null;
  explained: number | null;
  unexplained: number | null;
  cause: string;
  owner: string;
  status: BreakStatus;
  /** FX only: the hop values and the entities behind the residual. */
  fx?: FxRow & { entities: FxEntityRow[] };
  /** The SQL an analyst runs to see the rows behind the item. */
  check: string;
};

export type BreakRegister = {
  generated: string;
  source?: string;
  items: BreakItem[];
  fx: { gross: number; difference: number; explained: number; explainedShare: number | null };
  outsideLineage: number;
  gates: { passed: number; total: number; fxPassWithResidual: boolean };
  headline: string;
};

const cad = (v: number): string => `${v < 0 ? "−" : ""}CA$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
const signed = (v: number): string => `${v > 0 ? "+" : ""}${cad(v)}`;

const FX_VIEW = "workspace.registry_fx.v_fx_reconciliation";

export function breakRegister(s: BreakSource): BreakRegister {
  const items: BreakItem[] = [];

  const fxBreaks = s.fx.by_currency.filter((c) => Math.round(c.residual) !== 0).sort((a, b) => Math.abs(b.residual) - Math.abs(a.residual));
  for (const c of fxBreaks) {
    const entities = s.fx.by_entity.filter((e) => e.currency === c.currency);
    const carried = entities.filter((e) => Math.round(e.residual) !== 0);
    const rates = c.volt_rate && c.consol_rate && c.volt_rate !== c.consol_rate ? `Rate version ${c.volt_rate} vs consolidation ${c.consol_rate}` : "Same rate version on both sides";
    items.push({
      id: `FX-${c.currency}`,
      kind: "fx",
      title: "FX translation residual",
      where: `${c.currency} book, ${entities.length} ${entities.length === 1 ? "entity" : "entities"}`,
      difference: c.difference,
      explained: c.explained,
      unexplained: c.residual,
      cause: carried.length
        ? `${rates}; ${signed(c.residual)} sits in ${carried.map((e) => e.entity).join(", ")}`
        : `${rates}; ${signed(c.residual)} is not explained by it, and no single entity carries it, so it builds up from line-level rounding`,
      owner: "Treasury Ops",
      status: "open",
      fx: { ...c, entities },
      check: `SELECT legal_entity_code, sum(unexplained_residual) AS residual\nFROM ${FX_VIEW}\nWHERE currency = '${c.currency}'\nGROUP BY 1 ORDER BY abs(sum(unexplained_residual)) DESC`,
    });
  }

  const outside = s.lineage.journals_outside_lineage;
  if (outside > 0) {
    items.push({
      id: "LIN-OUT",
      kind: "lineage",
      title: "Journal outside lineage",
      where: `${outside} ${outside === 1 ? "journal" : "journals"}, category has no posting rule`,
      difference: null, explained: null, unexplained: null,
      cause: "Posted but never mapped to a FIM line, so it reaches no statement line",
      owner: "Financial Reporting",
      status: "open",
      check: "SELECT j.journal_entry_id, j.journal_category\nFROM workspace.registry_r2r.journal_entry j\nLEFT ANTI JOIN workspace.registry.arc_posting_rule p ON p.arc_id = j.journal_category",
    });
  }

  const ruleGaps = s.events.gaps.filter((g) => g.type === "RULE_GAP");
  if (ruleGaps.length) {
    const gapJournals = ruleGaps.reduce((n, g) => n + g.journals, 0);
    const conflict = gapJournals !== outside;
    items.push({
      id: "RULE-GAP",
      kind: "rule-gap",
      title: conflict ? "Rule gaps (conflicting counts)" : "Rule gaps",
      where: ruleGaps.map((g) => g.arc).join(", "),
      difference: null, explained: null, unexplained: null,
      cause: conflict
        ? `The gap table lists ${ruleGaps.length} categories with no posting rule (${gapJournals} journals), but the lineage check finds ${outside} outside. One of the two is out of date`
        : `${ruleGaps.length} categories raise journals with no posting rule`,
      owner: "Financial Reporting",
      status: conflict ? "check" : "open",
      check: "SELECT arc_id, gap_type, journals, reason\nFROM workspace.registry.ops_ledger_category_gaps\nWHERE gap_type = 'RULE_GAP'",
    });
  }

  const areas: [string, Gate[]][] = [
    ["R2R", s.r2r.gates], ["Coverage", s.coverage.gates], ["Events", s.events.gates],
    ["FX", s.fx.gates], ["Close", s.close.gates], ["GAAP", s.gaap.gates],
  ];
  const all = areas.flatMap(([, g]) => g);
  for (const [area, gates] of areas) {
    gates.filter((g) => g.status !== "PASS").forEach((g, i) => {
      items.push({
        id: `GATE-${area.toUpperCase()}-${i + 1}`,
        kind: "gate",
        title: `${area} control failed`,
        where: g.gate,
        difference: null, explained: null, unexplained: null,
        cause: g.detail,
        owner: area === "FX" ? "Treasury Ops" : area === "Close" ? "Controller" : "Financial Reporting",
        status: "open",
        check: `SELECT gate, status, detail FROM ops_${area.toLowerCase()}_gate_results WHERE status <> 'PASS'`,
      });
    });
  }

  for (const t of s.close.tasks) {
    const open = t.tasks - t.complete;
    if (open > 0) {
      items.push({
        id: `CLOSE-${t.stage}`,
        kind: "close-task",
        title: "Close task open",
        where: `${t.stage}, ${open} of ${t.tasks} ${t.tasks === 1 ? "task" : "tasks"}`,
        difference: null, explained: null, unexplained: null,
        cause: "Sign-off waits on it; the close gates require it to be outstanding, not assumed",
        owner: "Controller",
        status: "due",
        check: `SELECT * FROM workspace.registry_close.fact_close_task\nWHERE stage_code = '${t.stage}' AND status <> 'COMPLETE'`,
      });
    }
  }

  const gross = fxBreaks.reduce((n, c) => n + Math.abs(c.residual), 0);
  const passed = all.filter((g) => g.status === "PASS").length;
  const fxGatesPass = s.fx.gates.length > 0 && s.fx.gates.every((g) => g.status === "PASS");
  const explainedShare = s.fx.difference ? s.fx.explained / s.fx.difference : null;

  return {
    generated: s.generated,
    source: s.source,
    items,
    fx: { gross, difference: s.fx.difference, explained: s.fx.explained, explainedShare },
    outsideLineage: outside,
    gates: { passed, total: all.length, fxPassWithResidual: fxGatesPass && gross > 0 },
    headline: breaksHeadline(gross, outside, all.length - passed, items.length),
  };
}

export function breaksHeadline(fxGross: number, outside: number, gatesFailed: number, itemCount: number): string {
  const parts: string[] = [];
  if (fxGross > 0) parts.push(`${cad(fxGross)} of FX translation residual`);
  if (outside > 0) parts.push(outside === 1 ? "one journal outside lineage" : `${outside} journals outside lineage`);
  if (gatesFailed > 0) parts.push(`${gatesFailed} failed ${gatesFailed === 1 ? "control" : "controls"}`);
  if (!parts.length) return itemCount ? "No value is unreconciled; the open items are close tasks waiting on sign-off." : "The ledger ties: no break is open.";
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `The ledger ties except ${list}: ${parts.length === 1 ? "it must" : "all must"} clear before controller sign-off.`;
}

/* ---------------- Variance ---------------- */

export type Bridge = { from: CloseRun; to: CloseRun; move: number; pct: number | null; entity: number; elim: number };

/** The consolidated total moves by the change in entity balances less the change in eliminations (post = pre − elim). */
export function bridge(from: CloseRun, to: CloseRun): Bridge {
  const move = to.post - from.post;
  return { from, to, move, pct: from.post ? (move / Math.abs(from.post)) * 100 : null, entity: to.pre - from.pre, elim: -(to.elim - from.elim) };
}

/** Periods whose eliminations are at least 10x the median of the others: flagged, not hidden. */
export function eliminationOutliers(runs: CloseRun[], factor = 10): string[] {
  if (runs.length < 3) return [];
  const sorted = runs.map((r) => Math.abs(r.elim)).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (!median) return [];
  return runs.filter((r) => Math.abs(r.elim) >= median * factor).map((r) => r.period);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (period: string): string => {
  const [y, m] = period.split("-");
  const name = MONTHS[Number(m) - 1];
  return name ? `${name} ${y}` : period;
};

export function varianceHeadline(b: Bridge): string {
  const dir = Math.abs(b.to.post) < Math.abs(b.from.post) ? "fell" : "rose";
  const pct = b.pct === null ? "" : ` (${Math.abs(b.pct).toFixed(1)}%)`;
  const entityShare = b.move ? Math.abs(b.entity / b.move) : 0;
  const driver = entityShare >= 0.9 ? "entity balances drove almost all of it, eliminations held steady" : "entity balances and eliminations both moved it";
  return `The consolidated balance ${dir} ${cad(Math.abs(b.move))}${pct} in ${monthLabel(b.to.period)} against ${monthLabel(b.from.period).split(" ")[0]}: ${driver}.`;
}
