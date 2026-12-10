/**
 * The finance process taxonomy VOLT demos with: seven end-to-end process areas and their activities. The source
 * lists them in two groups (`sourced`, `retained`); the screens show one list per area and never that split
 * (Rakesh 2026-12-10: "remove retained versus shared services"). Read them through `activities()`.
 *
 * Source: the finance process taxonomy Rakesh supplied on 2026-12-09 and confirmed as valid ("this taxonomy is
 * valid along with P2P and others"). Activity names are transcribed from it; spelling is corrected and nothing is
 * added. The firm that published the original is deliberately not named anywhere in the product.
 *
 * `apqc` ties each area to the APQC PCF cross-industry elements it aligns with (checked against
 * server/knowledge/apqc-pcf.json by tests/viewsPillar.test.tsx). `domains` are the FIM lineage domains in Databricks
 * whose journals belong to the area, which is how the capability map shows where the data already is.
 */
export type AreaId = "r2r" | "a2r" | "fpa" | "treasury" | "tax" | "ir" | "s2p";

export interface ProcessArea {
  id: AreaId;
  name: string;
  short: string;
  apqc: { id: string; name: string }[];
  domains: string[];
  sourced: string[];
  retained: string[];
}

export const FINANCE_TAXONOMY: ProcessArea[] = [
  {
    id: "r2r", name: "Record to Report", short: "R2R",
    apqc: [{ id: "9.3", name: "Perform general accounting and reporting" }, { id: "9.10", name: "Manage international funds/consolidation" }],
    domains: ["Record to Report", "Consolidation & Group Reporting", "Credit Loss & Provisioning", "Product Control & Valuation"],
    sourced: [
      "Maintain chart of accounts", "Cost centre creation and modifications", "Intercompany recording, settlement and reconciliation",
      "Related party disclosure", "Exchange rate maintenance", "Current and deferred tax entry", "Reclass entries", "Manual journal entry",
      "Account reconciliation", "Close management (period-end checklist)", "Bank reconciliation", "Period open / close",
      "TB scrutiny and finalisation", "Financial statement preparation and consolidation", "Statutory audit support",
      "Preparation for regulatory filings",
    ],
    retained: [
      "Creation of chart of accounts", "Interest accrual on deposits / borrowings", "Current and deferred tax calculation",
      "Effective interest rate (EIR) calculations and entry", "Regulatory filings",
    ],
  },
  {
    id: "a2r", name: "Acquire to Retire", short: "A2R",
    apqc: [{ id: "9.4", name: "Manage fixed-asset project accounting" }, { id: "9.3.3", name: "Perform fixed-asset accounting" }],
    domains: ["Fixed Assets & Capex"],
    sourced: [
      "Fixed assets register maintenance", "Asset additions", "Asset disposal", "Depreciation run",
      "Intercompany and intracompany asset transfer", "Asset impairment", "Fixed asset reporting",
      "Lease accounting (capital and operating)", "Project accounting",
    ],
    retained: ["Fixed asset policies"],
  },
  {
    id: "fpa", name: "Financial Planning and Analysis", short: "FP&A",
    apqc: [{ id: "9.1", name: "Perform planning and management accounting" }],
    domains: [],
    sourced: [
      "Develop standard report templates", "Create standardised performance metrics",
      "Prepare management reports and variance analysis", "Perform product profitability analysis",
      "Perform customer profitability analysis", "Support board of directors material preparation", "M&A acquisition support",
    ],
    retained: [
      "Develop and maintain budget policies", "Prepare and review periodic plans / forecasts", "Assess and develop reporting requirements",
      "New product pricing", "Customer acquisition analysis", "Competitor analysis",
    ],
  },
  {
    id: "treasury", name: "Treasury", short: "Treasury",
    apqc: [{ id: "9.7", name: "Manage treasury operations" }],
    domains: ["Treasury & Capital Accounting"],
    sourced: [
      "Manage and reconcile cash positions", "Manage cash equivalents", "Process and oversee EFTs and wire transfers",
      "Process and oversee debt and investment transactions", "Process and oversee foreign currency transactions",
    ],
    retained: [
      "Establish and publish treasury policies", "Develop credit policy", "Establish investment policy",
      "Develop, manage, monitor and revise treasury procedures", "Define internal controls and system security requirements",
    ],
  },
  {
    id: "tax", name: "Tax and Compliance", short: "Tax",
    apqc: [{ id: "9.9", name: "Manage taxes" }],
    domains: ["Tax Accounting"],
    sourced: [
      "Maintain tax work papers supporting the tax reporting packages", "Calculate deferred taxes annually",
      "Reconcile direct tax accounts", "Prepare annual provision to return reconciliation",
      "Monitor intercompany transactions and financial results", "Review and maintain intercompany legal agreements",
      "Tax planning data support and analytics",
    ],
    retained: [
      "Strategic planning and business support", "Assess tax risks and reserves for financial reporting", "Policy and governance",
      "Maintain internal controls and SOX documentation",
    ],
  },
  {
    id: "ir", name: "Investor Relations", short: "IR",
    apqc: [{ id: "12.1", name: "Build investor relationships" }],
    domains: [],
    sourced: ["Support preparation of materials", "Set up and manage analyst calls", "Support management of shareholder inquiries"],
    retained: ["Conduct analyst calls", "Shareholder response"],
  },
  {
    id: "s2p", name: "Source to Pay", short: "S2P",
    apqc: [{ id: "4.2", name: "Procure materials and services" }, { id: "9.6", name: "Process accounts payable and expense reimbursements" }],
    domains: ["Procure to Pay"],
    sourced: [
      "Create supplier code", "Modify supplier master", "Purchase item creation and update", "Purchase request processing",
      "Create RFI / RFP / RFQ", "Catalogue creation", "Contract creation", "PO creation", "PO modification / cancel / close", "Returns",
      "Invoice receipt and capture", "Invoice validation", "Payment processing", "Expense reimbursement", "Prepaid amortisation",
      "Month-end accruals", "Accounts payable period close",
    ],
    retained: ["Key supplier management", "Payment approvals"],
  },
];

/**
 * Where an agent can take the work, stated so the room can argue with it: judgement, policy, approval and anything
 * said to a person stays human; repeatable processing is an agent candidate. The same split as Process flows.
 */
export const HUMAN_RULE = /approv|review|polic|strateg|governance|assess|sign|board|analyst call|shareholder|investor|relationship|pricing|competitor|acquisition|\bplans\b|strategic planning|procedures|internal controls|creation of chart|key supplier|define|establish|develop credit|regulatory filings$/i;

export function agentCandidate(activity: string): boolean {
  return !HUMAN_RULE.test(activity);
}

/** Every activity of an area, in the source's order, as one list (no sourced vs retained split on screen). */
export function activities(a: ProcessArea): string[] {
  return [...a.sourced, ...a.retained];
}
