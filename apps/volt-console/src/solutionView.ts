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
