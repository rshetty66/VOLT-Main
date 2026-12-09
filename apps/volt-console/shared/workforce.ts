/**
 * Operating model and workforce maths for tab [03]'s Operating model view (wireframe v5 r2, approved by Rakesh
 * 2026-12-09). Reads the two Databricks workforce tables (fact_finance_headcount, fact_finance_activity) or, until
 * they exist, the same synthetic sample labelled as demo assumptions.
 *
 * Three kinds of figure, always labelled on screen: values from the tables, published benchmarks (cited below), and
 * assumptions a consultant edits per client.
 */
export type Channel = "corporate_centre" | "shared_service" | "coe" | "business_located";
export type Category = "run" | "control" | "partner" | "other";
export type Lever = "automation" | "process" | "none";

export interface HeadcountRow {
  period: string; scenario: string; entity_code: string; domain_id: string; apqc_id: string;
  delivery_channel: Channel; location_type: string; fte: number; headcount: number; annual_cost_cad: number;
}
export interface ActivityRow {
  period: string; domain_id: string; activity: string; category: Category; improvement_lever: Lever; ai_potential: string;
  fte: number; annual_cost_cad: number; automation_pct_assumption: number; fte_released: number;
}
export interface Workforce {
  mode: "live" | "demo";
  reason?: string;
  period: string;
  headcount: HeadcountRow[];
  activities: ActivityRow[];
  sources: string[];
}

export const CHANNELS: { id: Channel; label: string; color: string; note: string }[] = [
  { id: "corporate_centre", label: "Corporate centre", color: "#fb923c", note: "Retained · governance" },
  { id: "shared_service", label: "Shared service", color: "#38bdf8", note: "Automated ops · offshore / nearshore" },
  { id: "coe", label: "Centres of excellence", color: "#f5c542", note: "Insight & analytical hub" },
  { id: "business_located", label: "Business-located finance", color: "#4ade80", note: "Commercial partnering" },
];

/** Published benchmarks the view quotes. Cross-industry, not a bank-only cut: the screen says so. */
export const BENCHMARKS = {
  ftePerBn: { median: 65, topQuartile: 33, bottomQuartile: 100 },
  costPer1000: { median: 9.13, topQuartile: 6.64, bottomQuartile: 16.66 },
  closeDaysMedian: 6.0,
  source:
    "ScottMadden 2024 financial shared services benchmarking study, administered by APQC (103 organisations, US/Canada, revenue over $1B, cross-industry); APQC Open Standards monthly close cycle time (10,198 organisations).",
};

/** Editable demo inputs. */
export interface Assumptions { revenueCad: number; peopleShare: number; automationScale: number }
export const DEFAULT_ASSUMPTIONS: Assumptions = { revenueCad: 5.2e9, peopleShare: 0.6, automationScale: 1 };

const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((t, r) => t + f(r), 0);

/** FTE and cost by channel for one scenario. */
export function byChannel(rows: HeadcountRow[], scenario: string): Record<Channel, { fte: number; cost: number }> {
  const out = {} as Record<Channel, { fte: number; cost: number }>;
  for (const c of CHANNELS) {
    const r = rows.filter((x) => x.scenario === scenario && x.delivery_channel === c.id);
    out[c.id] = { fte: sum(r, (x) => x.fte), cost: sum(r, (x) => x.annual_cost_cad) };
  }
  return out;
}

/** FTE by domain, today and target. */
export function byDomain(rows: HeadcountRow[]): Record<string, { current: number; target: number }> {
  const out: Record<string, { current: number; target: number }> = {};
  for (const r of rows) {
    const d = (out[r.domain_id] ??= { current: 0, target: 0 });
    if (r.scenario === "current") d.current += r.fte;
    if (r.scenario === "target") d.target += r.fte;
  }
  return out;
}

/** Capacity released by lever: activity FTE × automation rate (an assumption), scaled by the slider. */
export function released(acts: ActivityRow[], scale = 1): Record<Lever, number> {
  const out: Record<Lever, number> = { automation: 0, process: 0, none: 0 };
  for (const a of acts) out[a.improvement_lever] += a.fte * Math.min(1, a.automation_pct_assumption * scale);
  return out;
}

/** Run / Control / Partner shares today and after release and reinvestment (reinvested capacity splits 55/45 into Partner and Control). */
export function categoryShift(acts: ActivityRow[], targetTotal: number, scale = 1): { cat: Category; today: number; next: number }[] {
  const cats: Category[] = ["run", "control", "partner", "other"];
  const cur = Object.fromEntries(cats.map((c) => [c, sum(acts.filter((a) => a.category === c), (a) => a.fte)])) as Record<Category, number>;
  const rel = Object.fromEntries(cats.map((c) => [c, sum(acts.filter((a) => a.category === c), (a) => a.fte * Math.min(1, a.automation_pct_assumption * scale))])) as Record<Category, number>;
  const total = sum(cats, (c) => cur[c]);
  const after = Object.fromEntries(cats.map((c) => [c, cur[c] - rel[c]])) as Record<Category, number>;
  const reinvest = Math.max(0, targetTotal - sum(cats, (c) => after[c]));
  after.partner += reinvest * 0.55;
  after.control += reinvest * 0.45;
  const nextTotal = sum(cats, (c) => after[c]) || 1;
  return cats.map((c) => ({ cat: c, today: Math.round((100 * cur[c]) / (total || 1)), next: Math.round((100 * after[c]) / nextTotal) }));
}

/** FTEs per $1B revenue and cost of finance per $1,000 revenue, from people cost and the people-share assumption. */
export function efficiency(fte: number, peopleCost: number, a: Assumptions): { ftePerBn: number; costPer1000: number } {
  return { ftePerBn: fte / (a.revenueCad / 1e9), costPer1000: (peopleCost / a.peopleShare / a.revenueCad) * 1000 };
}

/** Target FTE by channel for a mix (percent per channel), costed at each channel's target cost per FTE. */
export function modelMix(rows: HeadcountRow[], mix: Record<Channel, number>): { fte: Record<Channel, number>; cost: number; total: number } {
  const t = byChannel(rows, "target");
  const total = sum(CHANNELS, (c) => t[c.id].fte);
  const fte = {} as Record<Channel, number>;
  let cost = 0;
  for (const c of CHANNELS) {
    fte[c.id] = (total * mix[c.id]) / 100;
    const per = t[c.id].fte ? t[c.id].cost / t[c.id].fte : 0;
    cost += fte[c.id] * per;
  }
  return { fte, cost, total };
}

/** Keep the mix at 100%: set one channel and spread the difference over the others in proportion. */
export function rebalance(mix: Record<Channel, number>, id: Channel, value: number): Record<Channel, number> {
  const v = Math.max(0, Math.min(100, value));
  const others = CHANNELS.filter((c) => c.id !== id);
  const rest = sum(others, (c) => mix[c.id]);
  const next = { ...mix, [id]: v };
  for (const c of others) next[c.id] = rest ? (mix[c.id] / rest) * (100 - v) : (100 - v) / others.length;
  return next;
}
