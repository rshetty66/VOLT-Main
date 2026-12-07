/** Pure shaping for the Solution Designer: the user picks a product and names the core finance
 * systems (core banking, ERP, EPM, cards, data platform...), and the designer derives a target-state
 * architecture in three views - business (value stream and capabilities), tech (layered systems
 * architecture with accounting and risk flows, in the Future-of-Finance page grammar) and data
 * (the FSDM datasets the target model holds, read live from the loaded model's schema).
 * Every function here is deterministic; no numbers are invented. */

export type SystemKind = "core" | "cards" | "erp" | "erp_subs" | "epm" | "data" | "cloud" | "reporting" | "insurance" | "treasury";

export interface SystemSlot { kind: SystemKind; name: string; id?: string }

export interface SystemKindSpec {
  kind: SystemKind; label: string; placeholder: string; suggestions: string[];
  layerRole: string;
}

/** The system slots a bank finance architecture needs, with named examples a user can pick or replace. */
export const SYSTEM_KIND_SPECS: SystemKindSpec[] = [
  { kind: "core", label: "Core banking", placeholder: "e.g. Temenos Transact",
    suggestions: ["Temenos Transact", "Oracle FLEXCUBE", "Finacle", "FIS Horizon", "TCS BaNCS", "Avaloq", "Mambu", "nCino"],
    layerRole: "System of record for the product's contracts, events and balances." },
  { kind: "cards", label: "Cards platform", placeholder: "e.g. TSYS",
    suggestions: ["TSYS", "FirstVision", "VisionPLUS", "FIS Cards", "Marqeta", "Galileo"],
    layerRole: "Card issuing and processing: transactions, fees and receivables." },
  { kind: "treasury", label: "Treasury & capital markets", placeholder: "e.g. Murex",
    suggestions: ["Murex", "Calypso", "Kynex", "FIS Kondor", "Broadridge Quantum", "Wallstreet Suite", "ION Treasury"],
    layerRole: "Trading, derivatives and funding: trades, valuations, positions." },
  { kind: "insurance", label: "Insurance admin", placeholder: "e.g. Duck Creek",
    suggestions: ["Duck Creek", "Guidewire", "TIA", "Sapiens", "EIS", "Salesforce Financial Services Cloud"],
    layerRole: "Policy administration and claims for the insurance books." },
  { kind: "erp", label: "ERP (GL & payables)", placeholder: "e.g. SAP S/4HANA",
    suggestions: ["SAP S/4HANA", "Oracle Fusion ERP", "Workday Financials", "Microsoft Dynamics 365 F&O", "Oracle NetSuite"],
    layerRole: "Corporate GL, payables and procurement; carries the statutory chart of accounts." },
  { kind: "erp_subs", label: "ERP subledgers (AP, AR, assets, procurement)", placeholder: "e.g. Coupa",
    suggestions: ["Coupa", "SAP Ariba", "Ivalua", "Jaggaer", "Oracle Fusion Payables", "Oracle Fusion Receivables",
                  "Oracle Fusion Fixed Assets", "SAP FI (AP/AR/AA)", "BlackLine", "Tipalti", "Concur"],
    layerRole: "AP, AR, fixed-asset and procurement subledgers posting into the same GL." },
  { kind: "epm", label: "EPM (planning & close)", placeholder: "e.g. Oracle EPBCS",
    suggestions: ["Oracle EPBCS", "Oracle FCCS", "Anaplan", "SAP SAC", "OneStream", "Workday Adaptive Planning", "Board"],
    layerRole: "Planning, consolidation and close orchestration on top of the ledger." },
  { kind: "data", label: "Data platform", placeholder: "e.g. Databricks",
    suggestions: ["Databricks", "Snowflake", "Microsoft Fabric", "Google BigQuery", "AWS Redshift", "Informatica IDMC", "Collibra"],
    layerRole: "Landing, standardization and the finance information model (FSDM schema)." },
  { kind: "cloud", label: "Hyperscaler & cloud platform", placeholder: "e.g. AWS",
    suggestions: ["AWS", "Microsoft Azure", "Google Cloud Platform", "AWS Redshift", "AWS Glue", "Amazon S3",
                  "Azure Data Lake Storage", "Azure Data Factory", "Azure Synapse Analytics", "Google Cloud Storage",
                  "Google Cloud Dataflow", "Oracle Cloud Infrastructure"],
    layerRole: "Object storage, pipelines, warehouse, compute and ML the finance stack runs on." },
  { kind: "reporting", label: "Reporting & disclosure", placeholder: "e.g. Narrative Reporting",
    suggestions: ["Oracle Narrative Reporting", "Workiva", "Board", "SAP Group Reporting", "Tagetik", "LucaNet"],
    layerRole: "Statutory, regulatory and management reporting outputs." },
];

/** The application picker, organized by architecture domain: each group renders its own systems
 * and one add-dropdown, instead of one flat row of every kind. */
export const KIND_GROUPS: { id: string; label: string; kinds: SystemKind[] }[] = [
  { id: "g_src", label: "Source systems", kinds: ["core", "cards", "treasury", "insurance"] },
  { id: "g_ledger", label: "Ledger, subledgers & close", kinds: ["erp", "erp_subs", "epm"] },
  { id: "g_data", label: "Data, cloud & hyperscalers", kinds: ["data", "cloud"] },
  { id: "g_out", label: "Reporting & disclosure", kinds: ["reporting"] },
];

/** A finance capability the target architecture must deliver, and the system kinds that provide it. */
export interface Capability { id: string; name: string }

/** The capability catalog: what each system kind contributes to the target state. The business
 * view's steps require capabilities by id; coverage ties the named systems back to them. */
export const KIND_CAPABILITIES: Record<SystemKind, Capability[]> = {
  core: [
    { id: "contract_capture", name: "Contract & lifecycle event capture" },
    { id: "position_keeping", name: "Position & balance keeping" },
  ],
  cards: [{ id: "card_processing", name: "Card issuing & processing" }],
  treasury: [{ id: "trade_capture", name: "Trade capture & valuation" }],
  insurance: [{ id: "policy_admin", name: "Policy administration & claims" }],
  erp: [
    { id: "statutory_gl", name: "Statutory GL & chart of accounts" },
    { id: "payables", name: "Payables & payments" },
  ],
  erp_subs: [{ id: "subledger_detail", name: "Sub-ledger detail (AP, AR, assets, procurement)" }],
  epm: [
    { id: "close_orchestration", name: "Close & consolidation orchestration" },
    { id: "planning", name: "Driver-based planning & forecasting" },
  ],
  data: [
    { id: "ingestion", name: "Ingestion & standardization" },
    { id: "information_model", name: "Finance information model (FSDM)" },
    { id: "data_quality", name: "Data quality & reconciliation" },
  ],
  cloud: [
    { id: "lake_storage", name: "Object storage & data lake" },
    { id: "pipelines", name: "Pipeline orchestration & compute" },
    { id: "warehouse", name: "Cloud data warehouse" },
    { id: "ml_platform", name: "ML & AI platform" },
    { id: "platform_governance", name: "Identity, security & cost governance" },
  ],
  reporting: [
    { id: "disclosure", name: "Disclosure & filing outputs" },
    { id: "regulatory_reporting", name: "Regulatory & XBRL reporting" },
    { id: "management_reporting", name: "Management reporting & dashboards" },
  ],
};

/** A capability id's display name; unknown ids fall through to the id itself. */
export function capabilityName(id: string): string {
  for (const list of Object.values(KIND_CAPABILITIES)) {
    const hit = list.find((c) => c.id === id);
    if (hit) return hit.name;
  }
  return id;
}

/** The default configuration: core, ERP, EPM, data platform and cloud, unnamed until the user names them. */
export const DEFAULT_SLOTS: SystemSlot[] = [
  { kind: "core", name: "", id: "core" }, { kind: "erp", name: "", id: "erp" }, { kind: "erp_subs", name: "", id: "erp_subs" },
  { kind: "epm", name: "", id: "epm" }, { kind: "data", name: "", id: "data" }, { kind: "cloud", name: "", id: "cloud" },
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
    { kind: "cloud" as const, name: "AWS", id: "cloud_a" },
    { kind: "reporting" as const, name: "Oracle Narrative Reporting", id: "reporting" },
  ],
};

export const namedSystems = (systems: SystemSlot[]) => systems.filter((s) => s.name.trim());

// ---- business view -------------------------------------------------------------------------------------------------

export interface BusinessStep { title: string; detail: string; owns: string[]; process: string;
  /** Capability ids (from KIND_CAPABILITIES) this step needs to run. */
  needs: string[] }

/** The product's value stream, from origination to reporting, with the system kind that owns each
 * step, the finance process it serves and the capabilities it needs - the tie between the named
 * systems and what the value stream demands of them. Same six stages the Pipeline tab walks. */
export function businessView(systems: SystemSlot[]): BusinessStep[] {
  const core = named(systems, "core");
  const data = named(systems, "data");
  const cloud = named(systems, "cloud");
  const erp = named(systems, "erp");
  const subs = named(systems, "erp_subs");
  const epm = named(systems, "epm");
  return [
    { title: "Originate & fund", detail: "Contract created, funds disbursed, fee recognized; the event packet lands once.",
      owns: core, process: "O2C / origination", needs: ["contract_capture"] },
    { title: "Service & collect", detail: "Repayments and interest by rule; channel and customer carried on every contract.",
      owns: core, process: "O2C / servicing", needs: ["contract_capture", "position_keeping"] },
    { title: "Accrue & re-measure", detail: "Period accrual, rate resets and modifications post deterministically.",
      owns: [...data, ...cloud], process: "R2R / ledger maintenance", needs: ["ingestion", "information_model"] },
    { title: "Measure credit & value", detail: "IFRS 9 staging and allowance, fair value where the treatment demands it.",
      owns: [...data, ...cloud], process: "R2R / measurement", needs: ["information_model", "ml_platform"] },
    { title: "Close & consolidate", detail: "Balanced journals tie to instruments; entity close, allocations, eliminations; AP/AR and fixed-asset subledgers reconcile to their GL control accounts.",
      owns: [...erp, ...subs], process: "R2R / close & consolidation", needs: ["statutory_gl", "subledger_detail", "close_orchestration"] },
    { title: "Report, disclose & plan", detail: "Statutory, regulatory and management output; driver-based forecast on the same balances.",
      owns: epm, process: "A2R / FP&A", needs: ["disclosure", "regulatory_reporting", "planning", "management_reporting"] },
  ];
}

const named = (systems: SystemSlot[], kind: SystemKind) =>
  systems.filter((s) => s.kind === kind && s.name.trim()).map((s) => s.name.trim());

// ---- capabilities ---------------------------------------------------------------------------------------------------

/** One capability's coverage: which named systems provide it and which value-stream steps need it. */
export interface CapabilityRow { capability: Capability; systems: string[]; steps: string[] }

/** The capability coverage: every capability any named kind provides or any value-stream step
 * needs, tied to the systems that deliver it. Required-but-uncovered rows are the design's holes. */
export function capabilityView(systems: SystemSlot[], business: BusinessStep[]): { rows: CapabilityRow[]; covered: number; required: number } {
  const provides = new Map<string, string[]>();
  for (const s of namedSystems(systems)) {
    for (const c of KIND_CAPABILITIES[s.kind] ?? []) {
      provides.set(c.id, [...(provides.get(c.id) ?? []), s.name.trim()]);
    }
  }
  const catalog = new Map<string, Capability>();
  for (const list of Object.values(KIND_CAPABILITIES)) for (const c of list) catalog.set(c.id, c);
  const rows: CapabilityRow[] = [...catalog.values()]
    .map((capability) => ({
      capability,
      systems: [...(provides.get(capability.id) ?? [])].sort((a, b) => a.localeCompare(b)),
      steps: business.filter((st) => st.needs.includes(capability.id)).map((st) => st.title),
    }))
    .filter((r) => r.steps.length > 0 || r.systems.length > 0)
    .sort((a, b) => (a.steps.length > 0 === b.steps.length > 0)
      ? a.capability.name.localeCompare(b.capability.name)
      : a.steps.length > 0 ? -1 : 1);
  const required = rows.filter((r) => r.steps.length > 0);
  return { rows, covered: required.filter((r) => r.systems.length > 0).length, required: required.length };
}

// ---- tech view -----------------------------------------------------------------------------------------------------

export interface TechNode { id: string; title: string; role: string; flows: "a" | "r" | "ar"; system?: string;
  /** Event types from the model's EVENT_TYPE set that flow through this node. */
  events?: string[];
  /** Real dataset names from the FSDM schema this node reads or writes. */
  tables?: string[] }
export interface TechLayer { id: string; title: string; control: string; nodes: TechNode[]
  /** Dashed sub-groups inside the zone, in render order; every node id appears in at most one. */
  groups?: { caption: string; ids: string[] }[] }
export interface TechView { layers: TechLayer[]; wiring: [string, string, string][] }

/** The chart-of-accounts tiers a dataset belongs to: the thin GL segment, the thick sub-ledger
 * dimension below it, or the analytical dimension beside it. */
export type CoaTier = "thin" | "thick" | "analytical";

/** Which CoA tiers a node feeds, derived from the datasets it touches - shown as small squares on
 * zone headers next to the legend, never asserted. */
export function nodeTiers(n: TechNode): CoaTier[] {
  const t = n.tables ?? [];
  const has = (...prefixes: string[]) => t.some((x) => prefixes.some((p) => x === p || x.startsWith(p)));
  const tiers: CoaTier[] = [];
  if (t.includes("fct_gl_balance") || t.includes("dim_gl_map_rule")) tiers.push("thin");
  if (has("fsi_d_", "fsdm_f_", "fct_journal", "fct_position", "fct_event", "fsdm_d_acct_rule", "fct_ins")) tiers.push("thick");
  if (has("dim_product", "dim_org_unit", "dim_gl_account", "fct_expected_loss", "fct_market_price", "fct_ifrs17")) tiers.push("analytical");
  return tiers;
}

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
  const cloud = has("cloud");
  const cards = has("cards");
  const treasury = has("treasury");
  const insurance = has("insurance");
  const reporting = has("reporting");
  const unlabeled = (label: string) => `${label} (name it)`;
  const lending = families.some((f) => f === "MORTGAGE" || f === "LOAN" || f === "CARD");
  const ins = families.some((f) => f === "PNC" || f === "REINS_ASSUMED");
  const trading = families.some((f) => f === "DERIVATIVE" || f === "REPO_SBL" || f === "INVESTMENT");
  const sources: TechNode[] = [
    ...(core.length || !cards.length ? [{ id: "src_core", title: core[0] ?? unlabeled("Core banking"), role: "Contracts, lifecycle events and balances for the product book.", flows: "ar" as const, system: core[0], events: ["ORIGINATION", "REPAYMENT", "INTEREST_ACCRUAL", "INTEREST_PAID"], tables: ["fsi_d_contract", "fct_position", "fct_event"] }] : []),
    ...cards.map((n) => ({ id: `src_cards_${n}`, title: n, role: "Card transactions, fees and receivables.", flows: "ar" as const, system: n, events: ["FEE_CHARGE", "INTEREST_ACCRUAL", "CHARGEBACK"], tables: ["fsi_d_card_contract", "fct_position"] })),
    ...treasury.map((n) => ({ id: `src_tsy_${n}`, title: n, role: "Trades, valuations and positions for the trading books.", flows: "r" as const, system: n, events: ["MTM", "FX_REVAL"], tables: ["fsi_d_instrument", "fct_market_price"] })),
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
    ...insurance.map((n) => ({ id: `src_ins_${n}`, title: n, role: "Policies, premiums and claims for the insurance books.", flows: "ar" as const, system: n, events: ["PREMIUM_DUE", "CLAIM_PAID"], tables: ["fsi_d_ins_policy", "fct_ins_premium"] })),
    { id: "src_ref", title: "Reference & market data", role: "Products, counterparties, calendars, curves and prices.", flows: "ar", tables: ["dim_product", "dim_org_unit"] },
  ];
  const cloudRole = (n: string) => {
    const l = n.toLowerCase();
    if (l.includes("aws") || l.includes("amazon")) return "AWS services under the finance stack: S3 landing, Glue pipelines, Redshift warehouse, SageMaker ML - capacity and cost governed.";
    if (l.includes("azure") || l.includes("microsoft")) return "Azure services under the finance stack: Data Lake landing, Data Factory pipelines, Synapse or Fabric serving, Azure AI - capacity and cost governed.";
    if (l.includes("gcp") || l.includes("google")) return "Google Cloud under the finance stack: Cloud Storage landing, Dataflow pipelines, BigQuery warehouse, Vertex AI - capacity and cost governed.";
    if (l.includes("oci") || l.includes("oracle")) return "Oracle Cloud under the finance stack: object storage landing, Data Integration pipelines, Autonomous data serving - capacity and cost governed.";
    return "Cloud services under the finance stack: storage, pipelines, warehouse and ML - capacity and cost governed.";
  };
  const cloudLayer: TechLayer | null = cloud.length ? {
    id: "L_cld", title: "Cloud platform", control: "capacity, cost and access governed",
    nodes: cloud.map((n) => ({
      id: `cld_${n}`, title: n, role: cloudRole(n), flows: "ar" as const, system: n,
      tables: ["fct_event", "fct_position"],
    })),
  } : null;
  // The measurement engines appear only when a picked family demands them; group them together.
  const measurement = [
    ...(lending ? ["op_ecl"] : []),
    ...(ins ? ["op_ifrs17"] : []),
    ...(trading ? ["op_fv"] : []),
  ];
  const layers: TechLayer[] = [
    { id: "L_src", title: "Source systems", control: "load status + exceptions", nodes: sources },
    ...(cloudLayer ? [cloudLayer] : []),
    { id: "L_pv", title: "Provisioning area", control: "data quality + source reconciliation", nodes: [
      { id: "pv_land", title: "Land & standardize (FSDM schema)", role: "One landing point; the schema is the contract between sources and accounting.", flows: "ar", events: ["ORIGINATION", "INTEREST_ACCRUAL", "ECL_UPDATE"], tables: ["fct_event", "fct_position"] },
      { id: "pv_dim", title: "Enterprise dimensions", role: "Entity, product, channel, customer - applied the same way to every record.", flows: "ar", tables: ["dim_product", "dim_org_unit", "dim_gl_account"] },
      { id: "pv_ver", title: "Verification & reconciliation", role: "Completeness checks and source-to-provisioning control totals.", flows: "ar", tables: ["fct_event", "fct_position"] },
    ] },
    { id: "L_eng", title: "Operational engines", control: "balancing gate + validations", nodes: [
      { id: "op_rules", title: "Accounting rules hub", role: "Every business event becomes journal lines once, by rule - the treatment decides the accounts.", flows: "a", tables: ["fsdm_d_acct_rule", "fct_journal"] },
      { id: "op_detbal", title: "Detailed balances (thick CoA)", role: "Full sub-ledger detail below the ledger: product, customer, channel, contract.", flows: "a", tables: ["fct_journal", "fct_gl_balance"] },
      { id: "op_gl", title: "Thin GL", role: "Statutory chart of accounts only; detail lives in the hub, not the ledger.", flows: "a", system: erp[0], tables: ["fct_gl_balance", "dim_gl_map_rule"] },
      ...(lending ? [{ id: "op_ecl", title: "ECL engine (IFRS 9)", role: "Staging and allowance land as journals, model-governed.", flows: "ar" as const, events: ["ECL_UPDATE"], tables: ["fct_expected_loss"] }] : []),
      ...(ins ? [{ id: "op_ifrs17", title: "IFRS 17 engine", role: "LRC/LIC measurement by group, PAA or GMM as designated.", flows: "ar" as const, events: ["IFRS17_MEASURE"], tables: ["fct_ifrs17_measurement"] }] : []),
      ...(trading ? [{ id: "op_fv", title: "Valuation & hedge engine", role: "Fair values, hedge effectiveness and MTM by rule.", flows: "ar" as const, events: ["MTM", "FX_REVAL"], tables: ["fct_market_price"] }] : []),
      { id: "op_ftp", title: "FTP & cost allocation", role: "Funds transfer pricing and overhead through the memo book.", flows: "r", events: ["FTP_ALLOC"] },
    ], groups: [
      { caption: "Accounting rules engine", ids: ["op_rules", "op_detbal"] },
      { caption: "General ledger", ids: ["op_gl"] },
      ...(measurement.length ? [{ caption: "Measurement engines", ids: measurement }] : []),
    ] },
    { id: "L_an", title: "Analytical engines", control: "reconciled inputs only", nodes: [
      { id: "an_stress", title: "Stress & scenarios", role: "Rate and credit shocks re-run on the same reconciled balances.", flows: "r", tables: ["fct_position", "fct_expected_loss"] },
      { id: "an_cap", title: "Regulatory capital (Basel)", role: "RWA density and capital ratios from the same positions.", flows: "r", tables: ["fct_position", "fct_gl_balance"] },
      { id: "an_rapm", title: "RAPM & profitability", role: "Risk-adjusted performance by product, channel and customer.", flows: "r", tables: ["fct_position"] },
    ] },
    { id: "L_rp", title: "Analysis & reporting", control: "human approval on postings", nodes: [
      { id: "rp_close", title: "Close & disclosure", role: "Close from a ledger already reconciled to its detail.", flows: "a", system: epm[0], tables: ["fct_gl_balance"] },
      { id: "rp_stat", title: "Statutory reporting", role: "Financial statements and notes.", flows: "a", system: reporting[0] ?? epm[0], tables: ["fct_gl_balance", "fsdm_d_disclosure"] },
      { id: "rp_reg", title: "Regulatory & XBRL", role: "Returns and filings from the same enriched results.", flows: "r", system: reporting[0], tables: ["fct_gl_balance"] },
      { id: "rp_plan", title: "Planning & forecasting", role: "Driver-based plans on the same balances.", flows: "ar", system: epm[0], tables: ["fct_gl_balance"] },
      { id: "rp_dash", title: "Dashboards & analytics", role: "Executive and self-service analysis.", flows: "ar", tables: ["fct_gl_balance", "fct_position"] },
    ] },
    { id: "L_cn", title: "Consumers", control: "governed distribution", nodes: [
      { id: "cn_cfo", title: "CFO & board", role: "Performance, capital and the close.", flows: "ar" },
      { id: "cn_reg", title: "Regulators", role: "Returns, XBRL, supervisory data.", flows: "r" },
      { id: "cn_biz", title: "Business units", role: "Product profitability and channel insight.", flows: "a" },
      { id: "cn_aud", title: "Auditors", role: "Traceable tie from report to instrument.", flows: "a" },
    ] },
    { id: "L_fnd", title: "Foundation", control: "underpins every layer", nodes: [
      { id: "fnd_gov", title: "Data governance & services integration", role: "Quality gates, reconciliation controls, lineage and service contracts under the whole flow.", flows: "ar" },
      { id: "fnd_mdm", title: "Master data management", role: "One governed source for product, organization and customer reference data.", flows: "ar", tables: ["dim_product", "dim_org_unit"] },
    ] },
  ];
  const wiring: [string, string, string][] = [
    ["src_core", "pv_land", "events + balances"],
    ...(cloudLayer ? cloudLayer.nodes.map((n) => [`cld_${n.title}`, "pv_land", "managed storage + compute"] as [string, string, string]) : []),
    ["pv_land", "pv_ver", "source-to-prov controls"],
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

/** The lineage of one dataset or event type: every node that touches it, in layer order, plus the
 * wiring edges that actually carry it between nodes. Powers click-to-trace in the tech view. */
export function lineageFor(tech: TechView, token: string): { nodes: string[]; edges: [string, string][] } {
  const layerOf = new Map<string, number>();
  tech.layers.forEach((l, i) => { for (const n of l.nodes) layerOf.set(n.id, i); });
  const nodes = tech.layers
    .flatMap((l) => l.nodes)
    .filter((n) => n.tables?.includes(token) || n.events?.includes(token))
    .map((n) => n.id)
    .sort((a, b) => (layerOf.get(a) ?? 0) - (layerOf.get(b) ?? 0));
  const onPath = new Set(nodes);
  const edges = tech.wiring
    .filter(([a, b]) => onPath.has(a) && onPath.has(b))
    .map(([a, b]) => [a, b] as [string, string]);
  return { nodes, edges };
}

/** Prompt ideas for a clicked node, tailored to the layer it sits in: what a reviewer would ask at
 * that point of the architecture. Each idea is a grounded question the assistant can answer from the
 * loaded model, the reference architecture catalog or the named systems - no invented figures. */
export function promptIdeas(node: TechNode, layer: TechLayer): string[] {
  const t = node.title;
  const sys = node.system ? ` (${node.system})` : "";
  const ev = node.events?.length ? ` Its ${node.events.slice(0, 3).join(", ")} events flow through it.` : "";
  const tbl = node.tables?.length ? ` It touches ${node.tables.slice(0, 3).join(", ")}.` : "";
  switch (layer.id) {
    case "L_src":
      return [
        `Which lifecycle events does ${t}${sys} emit for the picked products, and did any fail the load checks or land as exceptions?${ev}`,
        `Which ${t} tables land in the provisioning area, and is any source table still a scope gap in the target model?${tbl}`,
        `What source-to-provisioning control totals should reconcile ${t}, and who owns the exception queue when they break?`,
      ];
    case "L_cld":
      return [
        `Which ${t} services host the landing, pipelines, warehouse and ML for the finance stack, and who owns capacity and cost?`,
        `How does ${t} isolate finance data - encryption, identity boundaries, network - and who approves access to it?`,
        `What does running ${t} cost per close cycle, and what drives the spikes?`,
      ];
    case "L_pv":
      return [
        `Walk ${t}: what arrives from the sources, what is standardized, and which dimensions are applied to every record?${ev}${tbl}`,
        `Which data-quality and reconciliation checks sit on ${t}, and what happens to a record that fails them?`,
        `How does ${t} guarantee the schema is the contract - what breaks first when a source changes a field?`,
      ];
    case "L_eng":
      return [
        `Show how ${t} turns events into postings: the rule, the accounts, and one worked journal from the loaded model.${ev}${tbl}`,
        `Which accounting rules and policies govern ${t}, and who approves a change to them?`,
        `What validations and balancing gates protect ${t}, and what did the last close reject or park?`,
      ];
    case "L_an":
      return [
        `What does ${t} read from the reconciled balances, and which figures does it publish downstream?${tbl}`,
        `Run ${t} for the picked products: its inputs, its method, and where its outputs land in the target model.`,
        `Which model governance and controls sit on ${t}, and how are its outputs reconciled back to the GL?`,
      ];
    case "L_rp":
      return [
        `What does ${t} produce at close, from which datasets, and who signs it off?${sys}${tbl}`,
        `Trace one figure from ${t} back to the instrument-level events that produced it.`,
        `Which disclosures or filings does ${t} feed, and what evidence pack does the auditor get?`,
      ];
    case "L_cn":
      return [
        `What does ${t} receive from the architecture, at what grain, and on what cadence?`,
        `Which reports and KPIs serve ${t}, and which datasets back each figure they see?`,
        `How does ${t} drill from a reported number to the contract-level events behind it?`,
      ];
    default:
      return [
        `In the target architecture, what does ${t}${sys} do, and which controls sit on it?${ev}${tbl}`,
        `Which datasets does ${t} read and write, and how do its outputs reconcile to the rest of the flow?${tbl}`,
        `Walk one record end to end through ${t}: where it enters, what transforms, and where it lands.`,
      ];
  }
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
export function designerKpis(business: BusinessStep[], tech: TechView, data: { chosen: SchemaTableLite[]; gaps: string[] },
                             capabilities: { covered: number; required: number }) {
  return [
    { label: "value-stream steps", value: business.length },
    { label: "architecture layers", value: tech.layers.length },
    { label: "components", value: tech.layers.reduce((a, l) => a + l.nodes.length, 0) },
    { label: "named systems", value: namedSystems(ownedSystems(tech)).length },
    { label: "datasets in scope", value: data.chosen.length },
    { label: "dataset gaps", value: data.gaps.length },
    { label: "capabilities covered", value: capabilities.covered },
  ];
}

function ownedSystems(tech: TechView): SystemSlot[] {
  return tech.layers.flatMap((l) => l.nodes).flatMap((n) => (n.system ? [{ kind: "core" as const, name: n.system }] : []));
}
