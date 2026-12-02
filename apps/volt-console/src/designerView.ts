/** Pure shaping for the Solution Designer: the user picks a product and names the core finance
 * systems (core banking, ERP, EPM, cards, data platform...), and the designer derives a target-state
 * architecture in three views - business (value stream and capabilities), tech (layered systems
 * architecture with accounting and risk flows, in the Future-of-Finance page grammar) and data
 * (the FSDM datasets the target model holds, read live from the loaded model's schema).
 * Every function here is deterministic; no numbers are invented. */

export type SystemKind = "core" | "cards" | "erp" | "erp_subs" | "epm" | "data" | "reporting" | "insurance" | "treasury";

export interface SystemSlot { kind: SystemKind; name: string; id?: string }

export interface SystemKindSpec {
  kind: SystemKind; label: string; placeholder: string; suggestions: string[];
  layerRole: string;
}

/** The system slots a bank finance architecture needs, with named examples a user can pick or replace. */
export const SYSTEM_KIND_SPECS: SystemKindSpec[] = [
  { kind: "core", label: "Core banking", placeholder: "e.g. Temenos Transact", suggestions: ["Temenos Transact", "Oracle FLEXCUBE", "Finacle", "FIS Horizon"],
    layerRole: "System of record for the product's contracts, events and balances." },
  { kind: "cards", label: "Cards platform", placeholder: "e.g. TSYS", suggestions: ["TSYS", "FirstVision", " VisionPLUS"],
    layerRole: "Card issuing and processing: transactions, fees and receivables." },
  { kind: "treasury", label: "Treasury & capital markets", placeholder: "e.g. Murex", suggestions: ["Murex", "Calypso", "Kynex"],
    layerRole: "Trading, derivatives and funding: trades, valuations, positions." },
  { kind: "insurance", label: "Insurance admin", placeholder: "e.g. Duck Creek", suggestions: ["Duck Creek", "Guidewire", "TIA"],
    layerRole: "Policy administration and claims for the insurance books." },
  { kind: "erp", label: "ERP (GL & payables)", placeholder: "e.g. SAP S/4HANA", suggestions: ["SAP S/4HANA", "Oracle Fusion ERP", "Workday Financials"],
    layerRole: "Corporate GL, payables and procurement; carries the statutory chart of accounts." },
  { kind: "erp_subs", label: "ERP subledgers (AP, AR, assets, procurement)", placeholder: "e.g. Coupa", suggestions: ["Coupa", "Oracle Fusion Payables", "Oracle Fusion Receivables", "Oracle Fusion Fixed Assets", "SAP FI (AP/AR/AA)", "Tipalti", "Concur"],
    layerRole: "AP, AR, fixed-asset and procurement subledgers posting into the same GL." },
  { kind: "epm", label: "EPM (planning & close)", placeholder: "e.g. Oracle EPBCS", suggestions: ["Oracle EPBCS", "Anaplan", "SAP SAC", "OneStream"],
    layerRole: "Planning, consolidation and close orchestration on top of the ledger." },
  { kind: "data", label: "Data platform", placeholder: "e.g. Databricks", suggestions: ["Databricks", "Snowflake", "Microsoft Fabric"],
    layerRole: "Landing, standardization and the finance information model (FSDM schema)." },
  { kind: "reporting", label: "Reporting & disclosure", placeholder: "e.g. Narrative Reporting", suggestions: ["Oracle Narrative Reporting", "Workiva", "Board"],
    layerRole: "Statutory, regulatory and management reporting outputs." },
];

/** The default configuration: core, ERP, EPM and data platform, unnamed until the user names them. */
export const DEFAULT_SLOTS: SystemSlot[] = [
  { kind: "core", name: "", id: "core" }, { kind: "erp", name: "", id: "erp" }, { kind: "erp_subs", name: "", id: "erp_subs" },
  { kind: "epm", name: "", id: "epm" }, { kind: "data", name: "", id: "data" },
];

/** A worked example, as asked for: a residential mortgage book on a named stack. */
export const EXAMPLE_CONFIG = {
  product: "MRTG",
  systems: [
    { kind: "core" as const, name: "Temenos Transact", id: "core" },
    { kind: "erp" as const, name: "Oracle Fusion ERP", id: "erp" },
    { kind: "erp_subs" as const, name: "Coupa", id: "erp_subs_a" },
    { kind: "erp_subs" as const, name: "Oracle Fusion Fixed Assets", id: "erp_subs_b" },
    { kind: "epm" as const, name: "Oracle EPBCS", id: "epm" },
    { kind: "data" as const, name: "Databricks", id: "data" },
    { kind: "reporting" as const, name: "Oracle Narrative Reporting", id: "reporting" },
  ],
};

export const namedSystems = (systems: SystemSlot[]) => systems.filter((s) => s.name.trim());

// ---- business view -------------------------------------------------------------------------------------------------

export interface BusinessStep { title: string; detail: string; owns: string[]; process: string }

/** The product's value stream, from origination to reporting, with the system kind that owns each
 * step and the finance process it serves. Same six stages the Pipeline tab walks. */
export function businessView(systems: SystemSlot[]): BusinessStep[] {
  const core = named(systems, "core");
  const data = named(systems, "data");
  const erp = named(systems, "erp");
  const subs = named(systems, "erp_subs");
  const epm = named(systems, "epm");
  return [
    { title: "Originate & fund", detail: "Contract created, funds disbursed, fee recognized; the event packet lands once.", owns: core, process: "O2C / origination" },
    { title: "Service & collect", detail: "Repayments and interest by rule; channel and customer carried on every contract.", owns: core, process: "O2C / servicing" },
    { title: "Accrue & re-measure", detail: "Period accrual, rate resets and modifications post deterministically.", owns: data, process: "R2R / ledger maintenance" },
    { title: "Measure credit & value", detail: "IFRS 9 staging and allowance, fair value where the treatment demands it.", owns: data, process: "R2R / measurement" },
    { title: "Close & consolidate", detail: "Balanced journals tie to instruments; entity close, allocations, eliminations; AP/AR and fixed-asset subledgers reconcile to their GL control accounts.", owns: [...erp, ...subs], process: "R2R / close & consolidation" },
    { title: "Report, disclose & plan", detail: "Statutory, regulatory and management output; driver-based forecast on the same balances.", owns: epm, process: "A2R / FP&A" },
  ];
}

const named = (systems: SystemSlot[], kind: SystemKind) =>
  systems.filter((s) => s.kind === kind && s.name.trim()).map((s) => s.name.trim());

// ---- tech view -----------------------------------------------------------------------------------------------------

export interface TechNode { id: string; title: string; role: string; flows: "a" | "r" | "ar"; system?: string }
export interface TechLayer { id: string; title: string; control: string; nodes: TechNode[] }
export interface TechView { layers: TechLayer[]; wiring: [string, string, string][] }

/** The layered target architecture, in the Future-of-Finance grammar: sources, provisioning,
 * operational engines, analytical engines, reporting, consumers - with the user's own system names
 * in the source layer. Families is the set of picked products' contract families: the engines a
 * book needs appear when any picked family demands them. Every component carries its flow
 * membership so the accounting and risk flow modes work like the reference page's. */
export function techView(systems: SystemSlot[], families: string[]): TechView {
  const has = (kind: SystemKind) => named(systems, kind);
  const core = has("core");
  const erp = has("erp");
  const subs = has("erp_subs");
  const epm = has("epm");
  const data = has("data");
  const cards = has("cards");
  const treasury = has("treasury");
  const insurance = has("insurance");
  const reporting = has("reporting");
  const unlabeled = (label: string) => `${label} (name it)`;
  const lending = families.some((f) => f === "MORTGAGE" || f === "LOAN" || f === "CARD");
  const ins = families.some((f) => f === "PNC" || f === "REINS_ASSUMED");
  const trading = families.some((f) => f === "DERIVATIVE" || f === "REPO_SBL" || f === "INVESTMENT");
  const sources: TechNode[] = [
    ...(core.length || !cards.length ? [{ id: "src_core", title: core[0] ?? unlabeled("Core banking"), role: "Contracts, lifecycle events and balances for the product book.", flows: "ar" as const, system: core[0] }] : []),
    ...cards.map((n) => ({ id: `src_cards_${n}`, title: n, role: "Card transactions, fees and receivables.", flows: "ar" as const, system: n })),
    ...treasury.map((n) => ({ id: `src_tsy_${n}`, title: n, role: "Trades, valuations and positions for the trading books.", flows: "r" as const, system: n })),
    ...subs.map((n) => {
      const l = n.toLowerCase();
      const role = l.includes("asset")
        ? "Fixed-asset register: capitalization, depreciation and retirement postings."
        : l.includes("coupa") || l.includes("procure") || l.includes("po")
          ? "Procure-to-pay: purchase orders, receipts and supplier invoices matched three-way."
          : l.includes("ar") || l.includes("receivab")
            ? "Customer invoices, receipts and ageing into the same provisioning area."
            : "Supplier invoices, payments and ageing into the same provisioning area.";
      return { id: `src_sub_${n}`, title: n, role, flows: "a" as const, system: n };
    }),
    ...insurance.map((n) => ({ id: `src_ins_${n}`, title: n, role: "Policies, premiums and claims for the insurance books.", flows: "ar" as const, system: n })),
    { id: "src_ref", title: "Reference & market data", role: "Products, counterparties, calendars, curves and prices.", flows: "ar" },
  ];
  const layers: TechLayer[] = [
    { id: "L_src", title: "Source systems", control: "load status + exceptions", nodes: sources },
    { id: "L_pv", title: "Provisioning area", control: "data quality + source reconciliation", nodes: [
      { id: "pv_land", title: "Land & standardize (FSDM schema)", role: "One landing point; the schema is the contract between sources and accounting.", flows: "ar" },
      { id: "pv_dim", title: "Enterprise dimensions", role: "Entity, product, channel, customer - applied the same way to every record.", flows: "ar" },
      { id: "pv_ver", title: "Verification & reconciliation", role: "Completeness checks and source-to-provisioning control totals.", flows: "ar" },
    ] },
    { id: "L_eng", title: "Operational engines", control: "balancing gate + validations", nodes: [
      { id: "op_rules", title: "Accounting rules hub", role: "Every business event becomes journal lines once, by rule - the treatment decides the accounts.", flows: "a" },
      { id: "op_detbal", title: "Detailed balances (thick CoA)", role: "Full sub-ledger detail below the ledger: product, customer, channel, contract.", flows: "a" },
      { id: "op_gl", title: "Thin GL", role: "Statutory chart of accounts only; detail lives in the hub, not the ledger.", flows: "a", system: erp[0] },
      ...(lending ? [{ id: "op_ecl", title: "ECL engine (IFRS 9)", role: "Staging and allowance land as journals, model-governed.", flows: "ar" as const }] : []),
      ...(ins ? [{ id: "op_ifrs17", title: "IFRS 17 engine", role: "LRC/LIC measurement by group, PAA or GMM as designated.", flows: "ar" as const }] : []),
      ...(trading ? [{ id: "op_fv", title: "Valuation & hedge engine", role: "Fair values, hedge effectiveness and MTM by rule.", flows: "ar" as const }] : []),
      { id: "op_ftp", title: "FTP & cost allocation", role: "Funds transfer pricing and overhead through the memo book.", flows: "r" },
    ] },
    { id: "L_an", title: "Analytical engines", control: "reconciled inputs only", nodes: [
      { id: "an_stress", title: "Stress & scenarios", role: "Rate and credit shocks re-run on the same reconciled balances.", flows: "r" },
      { id: "an_cap", title: "Regulatory capital (Basel)", role: "RWA density and capital ratios from the same positions.", flows: "r" },
      { id: "an_rapm", title: "RAPM & profitability", role: "Risk-adjusted performance by product, channel and customer.", flows: "r" },
    ] },
    { id: "L_rp", title: "Analysis & reporting", control: "human approval on postings", nodes: [
      { id: "rp_close", title: "Close & disclosure", role: "Close from a ledger already reconciled to its detail.", flows: "a", system: epm[0] },
      { id: "rp_stat", title: "Statutory reporting", role: "Financial statements and notes.", flows: "a", system: reporting[0] ?? epm[0] },
      { id: "rp_reg", title: "Regulatory & XBRL", role: "Returns and filings from the same enriched results.", flows: "r", system: reporting[0] },
      { id: "rp_plan", title: "Planning & forecasting", role: "Driver-based plans on the same balances.", flows: "ar", system: epm[0] },
      { id: "rp_dash", title: "Dashboards & analytics", role: "Executive and self-service analysis.", flows: "ar" },
    ] },
    { id: "L_cn", title: "Consumers", control: "governed distribution", nodes: [
      { id: "cn_cfo", title: "CFO & board", role: "Performance, capital and the close.", flows: "ar" },
      { id: "cn_reg", title: "Regulators", role: "Returns, XBRL, supervisory data.", flows: "r" },
      { id: "cn_biz", title: "Business units", role: "Product profitability and channel insight.", flows: "a" },
      { id: "cn_aud", title: "Auditors", role: "Traceable tie from report to instrument.", flows: "a" },
    ] },
  ];
  const wiring: [string, string, string][] = [
    ["src_core", "pv_land", "events + balances"],
    ["pv_land", "op_rules", "standardized events"],
    ["pv_dim", "op_rules", "reference data"],
    ["op_rules", "op_detbal", "detailed journals"],
    ["op_detbal", "op_gl", "thin-CoA balances"],
    ["op_detbal", "an_stress", "reconciled balances"],
    ["op_gl", "rp_close", "entity GL"],
    ["op_gl", "rp_reg", "reconciled results"],
    ["an_cap", "rp_reg", "capital figures"],
    ["rp_close", "rp_plan", "actuals"],
    ["rp_plan", "rp_dash", "plan vs actual"],
  ];
  return { layers, wiring };
}

// ---- data view -----------------------------------------------------------------------------------------------------

/** The FSDM datasets each contract family's target model holds, in dependency order. Anything not
 * listed for a family still exists in the loaded model; this is the product's own slice. */
const FAMILY_TABLES: Record<string, string[]> = {
  MORTGAGE: ["fsi_d_contract", "fsi_d_contract_party", "fsi_d_loan_contract", "fct_position", "fct_event", "fct_expected_loss", "fct_journal", "fct_gl_balance", "dim_gl_map_rule", "fsdm_d_acct_rule", "fsdm_d_policy", "dim_product", "dim_org_unit"],
  LOAN: ["fsi_d_contract", "fsi_d_contract_party", "fsi_d_loan_contract", "fct_position", "fct_event", "fct_expected_loss", "fct_journal", "fct_gl_balance", "dim_gl_map_rule", "fsdm_d_acct_rule", "fsdm_d_policy", "dim_product", "dim_org_unit"],
  CARD: ["fsi_d_contract", "fsi_d_contract_party", "fsi_d_card_contract", "fct_position", "fct_event", "fct_expected_loss", "fct_journal", "fct_gl_balance", "dim_gl_map_rule", "fsdm_d_acct_rule", "dim_product", "dim_org_unit"],
  CASA: ["fsi_d_contract", "fsi_d_contract_party", "fsi_d_casa_contract", "fct_position", "fct_event", "fct_journal", "fct_gl_balance", "dim_gl_map_rule", "fsdm_d_acct_rule", "dim_product", "dim_org_unit"],
  TERM_DEPOSIT: ["fsi_d_contract", "fsi_d_contract_party", "fsi_d_term_deposit", "fct_position", "fct_event", "fct_journal", "fct_gl_balance", "dim_gl_map_rule", "fsdm_d_acct_rule", "dim_product", "dim_org_unit"],
  INVESTMENT: ["fsi_d_contract", "fsi_d_contract_party", "fsi_d_investment_holding", "fsi_d_instrument", "fct_position", "fct_event", "fct_market_price", "fct_journal", "fct_gl_balance", "dim_gl_map_rule", "fsdm_d_acct_rule", "dim_product", "dim_org_unit"],
  DERIVATIVE: ["fsi_d_contract", "fsi_d_contract_party", "fsi_d_derivative", "fsi_d_derivative_leg", "fsi_d_contract_link", "fct_position", "fct_event", "fct_market_price", "fct_journal", "fct_gl_balance", "dim_gl_map_rule", "fsdm_d_acct_rule", "dim_product", "dim_org_unit"],
  REPO_SBL: ["fsi_d_contract", "fsi_d_contract_party", "fsi_d_repo_sbl", "fsi_d_instrument", "fct_position", "fct_event", "fct_journal", "fct_gl_balance", "dim_gl_map_rule", "fsdm_d_acct_rule", "dim_product", "dim_org_unit"],
  BORROWING: ["fsi_d_contract", "fsi_d_borrowing", "fct_position", "fct_event", "fct_journal", "fct_gl_balance", "dim_gl_map_rule", "fsdm_d_acct_rule", "dim_product", "dim_org_unit"],
  PNC: ["fsi_d_contract", "fsi_d_contract_party", "fsi_d_ins_group", "fsi_d_ins_policy", "fsi_d_ins_coverage", "fsi_d_ins_pnc", "fsi_d_ins_claim", "fct_ins_premium", "fct_ins_claim_financial", "fct_ifrs17_measurement", "fct_journal", "fct_gl_balance", "fsdm_d_acct_rule", "fsdm_d_policy", "dim_product", "dim_org_unit"],
  REINS_ASSUMED: ["fsi_d_contract", "fsi_d_contract_party", "fsi_d_ins_group", "fsi_d_ins_reins_treaty", "fsi_d_ins_reins_cession", "fct_ifrs17_measurement", "fct_journal", "fct_gl_balance", "fsdm_d_acct_rule", "fsdm_d_policy", "dim_product", "dim_org_unit"],
};

export interface SchemaTableLite { name: string; layer: string; grain: string; rows: number;
  columns?: { name: string; type: string; pk: boolean }[] }

/** The ERP subledger slice every target model needs on top of the product's own tables: AP/AR
 * invoices, treasury items and the connector registry are real in the loaded model; a fixed-asset
 * register and a purchase-order fact are not, so they surface as scope gaps, never as data. */
const SUBLEDGER_TABLES = ["fsdm_f_invoice", "fsdm_f_treasury_item", "ent_d_connector", "fsdm_d_fixed_asset", "fsdm_f_purchase_order"];

/** The data view: the loaded model's own schema rows for the tables this product family needs,
 * in dependency order, with each table's real row count. Tables the model does not hold are
 * listed as gaps - the designer reports them, never invents them. */
export function dataView(family: string, tables: SchemaTableLite[]): { chosen: SchemaTableLite[]; gaps: string[] } {
  const wanted = [...(FAMILY_TABLES[family] ?? FAMILY_TABLES.MORTGAGE), ...SUBLEDGER_TABLES];
  const byName = new Map(tables.map((t) => [t.name, t]));
  const chosen: SchemaTableLite[] = [];
  const gaps: string[] = [];
  for (const name of wanted) {
    const t = byName.get(name);
    if (t) chosen.push(t);
    else gaps.push(name);
  }
  return { chosen, gaps };
}

/** KPI strip for the designer, computed from the built views - never a hard-coded count. */
export function designerKpis(business: BusinessStep[], tech: TechView, data: { chosen: SchemaTableLite[]; gaps: string[] }) {
  return [
    { label: "value-stream steps", value: business.length },
    { label: "architecture layers", value: tech.layers.length },
    { label: "components", value: tech.layers.reduce((a, l) => a + l.nodes.length, 0) },
    { label: "named systems", value: namedSystems(ownedSystems(tech)).length },
    { label: "datasets in scope", value: data.chosen.length },
    { label: "dataset gaps", value: data.gaps.length },
  ];
}

function ownedSystems(tech: TechView): SystemSlot[] {
  return tech.layers.flatMap((l) => l.nodes).flatMap((n) => (n.system ? [{ kind: "core" as const, name: n.system }] : []));
}
