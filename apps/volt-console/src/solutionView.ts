/** Pure shaping for the Solution Architect screen, fed by the ledger's read-only solution payload
 * (`GET /api/ledger/solution`). No figures are made here: amounts arrive in minor units and are
 * formatted, never computed. Lifecycle order is the canonical event order a mortgage book lives. */

export interface SolutionEvent { event_type: string; count: number; first?: string | null; last?: string | null }
export interface MapRule { balance_type: string; account: string; sign: number }
export interface TraceInstrument { instrument_id: string; amount_minor: number; via?: string[] }
export interface GlTrace {
  account?: string; status: string; gl_minor?: number; from_instruments_minor?: number;
  untraced_minor?: number; adjusted_gl_minor?: number; instrument_count?: number;
  instruments?: TraceInstrument[]; note?: string;
}
export interface ContractRow { contract_id: string; entity: string; business_line: string; credit_stage: string; carrying_minor: number }
export interface JournalAccount { account: string; name: string; debit_minor: number; credit_minor: number; journals: number }
export interface Lifecycle {
  product: { code: string; name?: string; segment: string; business_class?: string; family?: string; treatment?: string | null };
  ledger: string; contract_count: number; map_rules: MapRule[]; events: SolutionEvent[];
  top_contracts: ContractRow[]; journal_accounts: JournalAccount[]; gl_trace: GlTrace | null;
  contract?: { instrument_id: string; journals?: { event_type: string; account: string; net_minor: number; date: string }[] } | null;
  product_totals?: { debits_minor: number; credits_minor: number; balanced: boolean };
}
export interface ArchNode { id: string; title: string; datasets: string[]; note: string; ask: string }
export interface ArchZone { id: string; title: string; control: string; nodes: ArchNode[] }
export interface Architecture { flow: string[]; zones: ArchZone[]; wiring: [string, string, string][] }
export interface Kpi {
  kpi_id: string; name: string; category: string; definition: string; formula: string;
  unit: string; source_datasets: string[]; related_reports: string[]; ask: string;
}
export interface SolutionPayload { enabled: boolean; lifecycle: Lifecycle | null; kpis: Kpi[]; architecture: Architecture; error?: string }

/** The v2 payload: lifecycles keyed by product segment (multi-select), plus the static catalogs. */
export interface ProductInfo { segment: string; code: string; name?: string | null; treatment?: string | null; contracts: number }
export interface SolutionPayloadV2 {
  enabled: boolean; lifecycles: Record<string, Lifecycle | null>;
  kpis: Kpi[]; architecture: Architecture; errors?: Record<string, string>; error?: string;
}

/** A lifecycle stage card: real event types grouped the way a product actually lives. Stages with no
 * events in the loaded model simply do not appear - nothing is drawn that has no data behind it. */
export const STAGE_DEFS: { title: string; sub: string; types: string[] }[] = [
  { title: "Origination & funding", sub: "Loan disbursed, fee recognized", types: ["ORIGINATION", "FEE_CHARGE", "DISBURSEMENT"] },
  { title: "Monthly installment", sub: "Principal and interest by rule", types: ["REPAYMENT", "INTEREST_PAID"] },
  { title: "Interest accrual", sub: "End-of-period accrual", types: ["INTEREST_ACCRUAL"] },
  { title: "Rate reset & modification", sub: "Re-measurement by rule", types: ["RATE_RESET", "MODIFICATION"] },
  { title: "Delinquency & ECL", sub: "Staging and provisioning", types: ["ECL_UPDATE", "WRITE_OFF", "PREMIUM_DUE", "CLAIM_PAID", "RESERVE_CHANGE", "MTM"] },
];

export interface StageCard { title: string; sub: string; types: string[]; count: number; events: SolutionEvent[] }

/** Group a lifecycle's ordered events into the stage cards; empty stages are dropped. */
export function buildStages(events: SolutionEvent[]): StageCard[] {
  return STAGE_DEFS
    .map((d) => {
      const es = events.filter((e) => d.types.includes(e.event_type));
      return { ...d, events: es, count: es.reduce((a, e) => a + e.count, 0) };
    })
    .filter((s) => s.events.length > 0);
}

/** The selected contract's journal legs for one stage, aggregated by account: positive net is a debit,
 * negative a credit. `balanced` is true only when the legs sum to zero - shown, never smoothed. */
export function stageLegs(journals: { event_type: string; account: string; net_minor: number; date: string }[] | undefined,
                          types: string[]): { rows: { account: string; net_minor: number; n: number }[]; balanced: boolean; n: number } {
  const legs = (journals ?? []).filter((j) => types.includes(j.event_type));
  const by = new Map<string, { net_minor: number; n: number }>();
  for (const j of legs) {
    const cur = by.get(j.account) ?? { net_minor: 0, n: 0 };
    by.set(j.account, { net_minor: cur.net_minor + j.net_minor, n: cur.n + 1 });
  }
  const rows = [...by.entries()].map(([account, v]) => ({ account, ...v })).sort((a, b) => Math.abs(b.net_minor) - Math.abs(a.net_minor));
  return { rows, balanced: rows.reduce((a, r) => a + r.net_minor, 0) === 0, n: legs.length };
}

/** Proportional bar widths (percent) for a set of values, scaled to the largest. */
export function barWids(values: number[]): number[] {
  const max = Math.max(0, ...values);
  return values.map((v) => (max > 0 ? Math.max(2, Math.round((v / max) * 100)) : 0));
}

/** The caption-bar stories, one per lifecycle stage, filled only with the focused lifecycle's real numbers. */
const STORY: Record<string, (n: string) => string> = {
  "Origination & funding": (n) => `The borrower signs: ${n}. The engine books cash in, the loan asset up, and the fee to income - one event, three accounting decisions.`,
  "Monthly installment": (n) => `The month turns: ${n} split principal and interest by rule, not by hand.`,
  "Interest accrual": (n) => `End of period: ${n} post before anyone opens the ledger.`,
  "Rate reset & modification": (n) => `The rate moves: ${n} re-measure the position by rule.`,
  "Delinquency & ECL": (n) => `Credit moves: ${n} re-stage the book and push the allowance through the P&L.`,
};

/** The caption for a stage card, from the lifecycle's own event stats - no invented figures. */
export function stageCaption(stage: StageCard): string {
  const n = `${stage.count.toLocaleString("en-US")} ${stage.types[0]?.toLowerCase().replaceAll("_", " ") ?? ""} events since ${stage.events[0]?.first ?? "load"}`;
  return (STORY[stage.title] ?? ((x) => `Stage: ${x}`))(n);
}

/** The illustrative suspense account used by the exception simulation; always labelled [Illus.]. */
export const SUSPENSE = { account: "2999-999", name: "Unallocated suspense [Illus.]" };
export type Leg = { account: string; net_minor: number; n: number };

/** Exception simulation: park the smallest leg in suspense. The books stay balanced - that is the point of
 * suspense routing - and the parked amount is returned for the badge. Zero legs in, zero out. */
export function applySuspense(rows: Leg[]): { rows: Leg[]; parked: number } {
  if (!rows.length) return { rows, parked: 0 };
  const smallest = rows.reduce((a, r) => (Math.abs(r.net_minor) < Math.abs(a.net_minor) ? r : a), rows[0]);
  const rest = rows.filter((r) => r !== smallest);
  return { rows: [...rest, { account: SUSPENSE.account, net_minor: smallest.net_minor, n: smallest.n }], parked: smallest.net_minor };
}

/** Canonical lifecycle order: a book is born, earns, and is sometimes written off; unknown types go last. */
export const LIFECYCLE_ORDER = ["ORIGINATION", "FEE_CHARGE", "DISBURSEMENT", "REPAYMENT", "INTEREST_ACCRUAL",
  "INTEREST_PAID", "PREMIUM_DUE", "CLAIM_PAID", "RESERVE_CHANGE", "MTM", "RATE_RESET", "MODIFICATION",
  "ECL_UPDATE", "WRITE_OFF"];

export function orderEvents(events: SolutionEvent[]): SolutionEvent[] {
  return [...events].sort((a, b) => {
    const ia = LIFECYCLE_ORDER.indexOf(a.event_type), ib = LIFECYCLE_ORDER.indexOf(b.event_type);
    return (ia < 0 ? LIFECYCLE_ORDER.length : ia) - (ib < 0 ? LIFECYCLE_ORDER.length : ib) || b.count - a.count;
  });
}

/** Minor units to a display string, thousands-separated. Nothing rounds: minor units are the truth. */
export function money(minor: number | null | undefined, ccy = "USD"): string {
  if (minor === null || minor === undefined) return "—";
  const neg = minor < 0;
  const whole = Math.abs(minor) / 100;
  const s = whole.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${neg ? "-" : ""}${s} ${ccy}`;
}

export function shortMoney(minor: number | null | undefined, ccy = "USD"): string {
  if (minor === null || minor === undefined) return "—";
  const abs = Math.abs(minor) / 100;
  const sign = minor < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 1 })}M ${ccy}`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toLocaleString("en-US", { maximumFractionDigits: 1 })}K ${ccy}`;
  return money(minor, ccy);
}

/** The instruments behind a trace, largest first (the trace already returns them that way). */
export function topInstruments(trace: GlTrace | null, n = 5): TraceInstrument[] {
  return (trace?.instruments ?? []).slice(0, n);
}
