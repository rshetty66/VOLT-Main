/** Pure shaping for the Solution Architect screen, fed by the ledger's read-only solution payload
 * (`GET /api/ledger/solution`). No figures are made here: amounts arrive in minor units and are
 * formatted, never computed. Lifecycle order is the canonical event order a mortgage book lives. */

export interface SolutionEvent { event_type: string; count: number; first?: string | null; last?: string | null }
export interface MapRule { balance_type: string; account: string; sign: number }
/** One line of an accounting rule (fsdm_d_acct_rule): the engine's own posting definition. Lines are
 * written as DR with a sign; a negative sign flips the line to its credit side. */
export interface AcctRuleLine { seq: number; dr_cr: string; account: string; basis: string; sign: number; delta?: string | null }
export interface AcctRule { rule_id: string; product: string; entity: string; policy: string; note: string; lines: AcctRuleLine[] }
export interface RuleGroup { event_type: string; rules: AcctRule[] }
export interface TraceInstrument { instrument_id: string; amount_minor: number; via?: string[] }
export interface GlTrace {
  account?: string; status: string; gl_minor?: number; from_instruments_minor?: number;
  untraced_minor?: number; adjusted_gl_minor?: number; instrument_count?: number;
  instruments?: TraceInstrument[]; note?: string;
}
export interface ContractRow { contract_id: string; entity: string; business_line: string; credit_stage: string; carrying_minor: number }
export interface JournalAccount { account: string; name: string; debit_minor: number; credit_minor: number; journals: number }
/** One slice of a book's mix: contracts and carrying amount grouped by channel or customer segment. */
export interface MixRow { name: string; contracts: number; carrying_minor: number }
/** An accounting policy behind a product's rules, from fsdm_d_policy - shown in the treatment popup. */
export interface PolicyRef {
  policy_id: string; title: string; source_org: string; source_ref: string;
  jurisdiction: string; version: string; status: string; owner: string;
}
export interface Lifecycle {
  product: { code: string; name?: string; segment: string; business_class?: string; family?: string; treatment?: string | null };
  ledger: string; contract_count: number; map_rules: MapRule[]; acct_rules?: RuleGroup[]; events: SolutionEvent[];
  top_contracts: ContractRow[]; journal_accounts: JournalAccount[]; gl_trace: GlTrace | null;
  channels?: MixRow[]; customer_segments?: MixRow[]; policies?: PolicyRef[];
  event_library?: string[];
  /** The product family's governed lifecycle catalog, in order (fsi_d_lifecycle_event). When present
   * the stage stepper is built from these entries, so every product walks its own lifecycle. */
  lifecycle?: LifecycleEventDef[];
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

/** A lifecycle stage card: real event types grouped the way any product book lives. Titles and subs are
 * product-neutral - a card book, a deposit book and a mortgage book all walk these stages, so nothing
 * here says "loan" or "borrower" while a card book is on screen. EVERY stage is always returned: a
 * scenario with no events in the loaded model stays visible and selectable (empty: true), because the
 * lifecycle is the full catalog, not just what has fired so far. */
export const STAGE_DEFS: { title: string; sub: string; types: string[] }[] = [
  { title: "Origination & funding", sub: "First posting, fee recognized", types: ["ORIGINATION", "FEE_CHARGE", "DISBURSEMENT"] },
  { title: "Payments & interest", sub: "Principal and interest by rule", types: ["REPAYMENT", "INTEREST_PAID"] },
  { title: "Interest accrual", sub: "End-of-period accrual", types: ["INTEREST_ACCRUAL"] },
  { title: "Rate reset & modification", sub: "Re-measurement by rule", types: ["RATE_RESET", "MODIFICATION"] },
  { title: "Delinquency & ECL", sub: "Staging and provisioning", types: ["ECL_UPDATE", "PREMIUM_DUE", "CLAIM_PAID", "RESERVE_CHANGE", "MTM"] },
  { title: "Write-off & recovery", sub: "The loss realized, then tracked", types: ["WRITE_OFF", "RECOVERY"] },
];

export interface StageCard { title: string; sub: string; types: string[]; count: number; events: SolutionEvent[]; empty: boolean;
  /** False only when the product's own lifecycle library holds none of the stage's event types: the
   * book cannot fire this scenario at all, which is a different statement from "not fired yet". */
  inLibrary: boolean }

/** One entry of the product family's governed lifecycle catalog (fsi_d_lifecycle_event). */
export interface LifecycleEventDef { event_type: string; name: string; description: string; seq: number; emitted: string }

/** Group a lifecycle's ordered events into the stage cards; every stage is returned, empty or not.
 * When the payload carries the family's lifecycle catalog (`lifecycle`), the stepper is built from
 * those entries - names, order and descriptions are the product's own, so a card book does not walk
 * a mortgage's chevrons. `libraryTypes` is the event-type fallback (older payloads); with neither,
 * the generic six-stage credit catalog is used. Fired events the catalog does not know still get a
 * stage - reported, never dropped. */
export function buildStages(events: SolutionEvent[], libraryTypes: string[] = [], lifecycle?: LifecycleEventDef[]): StageCard[] {
  if (lifecycle?.length) {
    const stages: StageCard[] = lifecycle.map((d) => {
      const es = events.filter((e) => e.event_type === d.event_type);
      return { title: d.name, sub: d.description, types: [d.event_type], events: es,
               count: es.reduce((a, e) => a + e.count, 0), empty: es.length === 0,
               inLibrary: d.emitted !== "N" || es.length > 0 };
    });
    const covered = new Set(lifecycle.map((d) => d.event_type));
    for (const e of events.filter((e) => !covered.has(e.event_type)))
      stages.push({ title: e.event_type, sub: "fired in the loaded model but not in the family's lifecycle catalog",
                    types: [e.event_type], events: [e], count: e.count, empty: false, inLibrary: false });
    return stages;
  }
  const lib = new Set(libraryTypes);
  return STAGE_DEFS
    .map((d) => {
      const es = events.filter((e) => d.types.includes(e.event_type));
      return { ...d, events: es, count: es.reduce((a, e) => a + e.count, 0), empty: es.length === 0,
               inLibrary: libraryTypes.length === 0 || d.types.some((t) => lib.has(t)) };
    });
}

/** The selected contract's journal legs for one stage, aggregated by account: positive net is a debit,
 * negative a credit. `balanced` is true only when the legs sum to zero - shown, never smoothed. */
export function stageLegs(journals: { event_type: string; account: string; net_minor: number; date: string }[] | undefined,
                          types: string[]): { rows: { account: string; net_minor: number; n: number }[]; balanced: boolean; n: number } {
  const legs = (journals ?? []).filter((j) => types.includes(j.event_type));
  const by = new Map<string, { net_minor: number; n: number }>();
  for (const j of legs) {
    // Coerce again here: the ledger's integer-string amounts must never meet the + operator as strings.
    const net = num(j.net_minor);
    const cur = by.get(j.account) ?? { net_minor: 0, n: 0 };
    by.set(j.account, { net_minor: cur.net_minor + net, n: cur.n + 1 });
  }
  const rows = [...by.entries()].map(([account, v]) => ({ account, ...v })).sort((a, b) => Math.abs(b.net_minor) - Math.abs(a.net_minor));
  return { rows, balanced: rows.reduce((a, r) => a + r.net_minor, 0) === 0, n: legs.length };
}

/** The accounting rules that apply to one stage: the rule groups whose event type is one of the
 * stage's types. This is the model's own scenario catalog (fsdm_d_acct_rule), so a stage shows the
 * rules that would fire there - not the product's whole rule dump on every stage. */
export function stageRuleGroups(life: Lifecycle | null, types: string[]): RuleGroup[] {
  return (life?.acct_rules ?? []).filter((g) => types.includes(g.event_type));
}

/** The posting shape a not-yet-fired scenario would take, read straight from its rule lines: one row
 * per distinct account with the side it would post. No amounts exist - nothing is invented; the
 * caller renders the amounts as an en dash and badges the table as a rule preview. */
export function rulePreviewRows(groups: RuleGroup[]): { account: string; sign: number; rule_ids: string[] }[] {
  const by = new Map<string, { sign: number; rule_ids: Set<string> }>();
  for (const g of groups) for (const r of g.rules) for (const l of r.lines) {
    const cur = by.get(l.account);
    if (cur) cur.rule_ids.add(r.rule_id);
    else by.set(l.account, { sign: l.sign, rule_ids: new Set([r.rule_id]) });
  }
  return [...by.entries()].map(([account, v]) => ({ account, sign: v.sign, rule_ids: [...v.rule_ids] }));
}

/** Proportional bar widths (percent) for a set of values, scaled to the largest. */
export function barWids(values: number[]): number[] {
  const max = Math.max(0, ...values);
  return values.map((v) => (max > 0 ? Math.max(2, Math.round((v / max) * 100)) : 0));
}

/** The caption-bar stories, one per lifecycle stage, filled only with the focused lifecycle's real
 * numbers and named for the focused product - no loan words over a card book. */
const STORY: Record<string, (n: string, product: string) => string> = {
  "Origination & funding": (n, p) => `${p} is born: ${n}. The engine books the position, its clearing side and the fee by rule - one event, three accounting decisions.`,
  "Payments & interest": (n) => `The month turns: ${n} post by rule, not by hand.`,
  "Interest accrual": (n) => `End of period: ${n} post before anyone opens the ledger.`,
  "Rate reset & modification": (n) => `The rate moves: ${n} re-measure the position by rule.`,
  "Delinquency & ECL": (n) => `Credit moves: ${n} re-stage the book and push the allowance through the P&L.`,
};

/** The caption for a stage card, from the lifecycle's own event stats - no invented figures. An empty
 * stage says plainly that the scenario has not fired, and that the rule path still stands. */
export function stageCaption(stage: StageCard, product: string): string {
  if (stage.empty) {
    const what = stage.types[0]?.toLowerCase().replaceAll("_", " ") ?? "lifecycle";
    if (!stage.inLibrary) {
      return `${product}: ${what} events are not part of this book's lifecycle - the loaded model holds none for it by design. The rule path below shows the posting a book with this event would run.`;
    }
    return `${product}: no ${what} events in the loaded model - the scenario has not fired yet, and the rule path below still defines what would post.`;
  }
  const n = `${stage.count.toLocaleString("en-US")} ${stage.types[0]?.toLowerCase().replaceAll("_", " ") ?? ""} events since ${stage.events[0]?.first ?? "load"}`;
  const story = STORY[stage.title];
  return story ? story(n, product) : `${n} - ${stage.sub}`;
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

/** The ledger wires every minor-unit amount as an integer STRING (a JSON float would lose cents). Adding
 * two strings with + concatenates them, which once printed a 4.6e27 USD debit: coerce every numeric
 * field here, once, when a lifecycle arrives from the network. */
const num = (v: unknown): number => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : 0);

export function normalizeLifecycle(raw: Lifecycle | null | undefined): Lifecycle | null {
  if (!raw) return null;
  const t = raw.gl_trace;
  return {
    ...raw,
    contract_count: num(raw.contract_count),
    events: (raw.events ?? []).map((e) => ({ ...e, count: num(e.count) })),
    acct_rules: (raw.acct_rules ?? []).map((g) => ({
      ...g,
      rules: g.rules.map((r) => ({ ...r, lines: r.lines.map((l) => ({ ...l, seq: num(l.seq), sign: num(l.sign) })) })),
    })),
    top_contracts: (raw.top_contracts ?? []).map((c) => ({ ...c, carrying_minor: num(c.carrying_minor) })),
    channels: (raw.channels ?? []).map((m) => ({ ...m, contracts: num(m.contracts), carrying_minor: num(m.carrying_minor) })),
    customer_segments: (raw.customer_segments ?? []).map((m) => ({ ...m, contracts: num(m.contracts), carrying_minor: num(m.carrying_minor) })),
    policies: raw.policies ?? [],
    lifecycle: (raw.lifecycle ?? []).map((d) => ({ ...d, seq: num(d.seq) })),
    journal_accounts: (raw.journal_accounts ?? []).map((a) => ({ ...a, debit_minor: num(a.debit_minor), credit_minor: num(a.credit_minor), journals: num(a.journals) })),
    gl_trace: t ? {
      ...t,
      gl_minor: num(t.gl_minor), from_instruments_minor: num(t.from_instruments_minor),
      untraced_minor: num(t.untraced_minor), adjusted_gl_minor: num(t.adjusted_gl_minor),
      instrument_count: num(t.instrument_count),
      instruments: (t.instruments ?? []).map((i) => ({ ...i, amount_minor: num(i.amount_minor) })),
    } : null,
    contract: raw.contract?.journals
      ? { ...raw.contract, journals: raw.contract.journals.map((j) => ({ ...j, net_minor: num(j.net_minor) })) }
      : (raw.contract ?? null),
    product_totals: raw.product_totals
      ? { debits_minor: num(raw.product_totals.debits_minor), credits_minor: num(raw.product_totals.credits_minor), balanced: !!raw.product_totals.balanced }
      : undefined,
  };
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

/** The prompts an Ask chooser offers for a clicked topic: the question itself plus grounded
 * follow-ups that vary with what was clicked. A question naming a dataset gets a drilldown and a
 * profile of that table; anything else gets the drivers question and a segment cut. Every chooser
 * ends with the sign-off challenge. */
export function chooserIdeas(topic: string): string[] {
  const ideas: string[] = [topic];
  const table = topic.match(/\b(?:fsi_d_\w+|fsdm_d_\w+|fct_\w+|dim_\w+)\b/)?.[0];
  if (table) {
    ideas.push(`Show me what the ${table} dataset holds in the loaded model: its grain, key columns, row count, and three example rows.`);
    ideas.push(`Profile the ${table} figures: what the amounts sum to, how they split by the table's key dimensions, and anything that looks off.`);
  } else {
    ideas.push("Show me the numbers behind that: which accounts and contracts drive it, from the loaded model?");
    ideas.push("Cut that by customer segment, channel and product: which bucket drives the number, and which contracts sit in it?");
  }
  ideas.push("What should I check or challenge here before sign-off - the controls, the reconciliations and the assumptions?");
  return ideas.slice(0, 4);
}
