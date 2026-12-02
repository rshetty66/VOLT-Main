/** Reference schemas for the ERP, EPM and subledger systems the Solution Designer's users name.
 * These are the vendors' standard data models (published table and object inventories), carried as
 * a labeled reference catalog - not the loaded model's schema. Every table maps to where it lands
 * in the FSDM target model; targets that do not exist in the loaded model are prefixed "gap:" so
 * the designer reports them as scope gaps instead of pretending they are covered. */
import type { SystemSlot } from "./designerView";

export interface RefTable { name: string; area: string; note: string; key: string[]; landsIn: string[] }
export interface RefSystem { id: string; name: string; kind: "erp" | "epm" | "subledger"; match: RegExp; tables: RefTable[] }

const t = (name: string, area: string, note: string, key: string[], landsIn: string[]): RefTable =>
  ({ name, area, note, key, landsIn });

// ---- SAP S/4HANA Finance --------------------------------------------------------------------------------------------

const S4HANA: RefSystem = {
  id: "s4hana", name: "SAP S/4HANA Finance", kind: "erp", match: /s\/?4|s4|hana|sap/i,
  tables: [
    t("ACDOCA", "General ledger", "Universal Journal: one line-item table for FI and CO - the single source of postings since S/4.", ["RBUKRS", "GJAHR", "BELNR", "DOCLN"], ["fct_journal", "fct_gl_balance"]),
    t("BKPF", "General ledger", "Accounting document header: company code, document number, fiscal year, posting date.", ["BUKRS", "BELNR", "GJAHR"], ["fct_journal"]),
    t("BSEG", "General ledger", "Document line items with open-item management for AR/AP lines.", ["BUKRS", "BELNR", "GJAHR", "BUZEI"], ["fct_journal"]),
    t("SKA1 / SKB1", "General ledger", "G/L account master (chart of accounts and company-code segments).", ["KTOPL", "SAKNR", "BUKRS"], ["dim_gl_account"]),
    t("ACDOCP", "EPM / planning", "Universal Journal plan data: budget and forecast lines on the same accounts as actuals.", ["RBUKRS", "PINFOPROV", "GJAHR", "POPER"], ["fsdm_f_mgmt_allocation"]),
    t("ACDOCU", "EPM / planning", "Group Reporting consolidation: consolidated unit, elimination and currency steps.", ["RBUKRS", "RWCUR", "RACCT", "FYVAR"], ["gap: fsdm_f_elimination"]),
    t("BSIK / BSAK", "Subledger - payables", "Vendor open and cleared items (compatibility views over ACDOCA).", ["BUKRS", "LIFNR", "BELNR", "GJAHR"], ["fsdm_f_invoice"]),
    t("LFA1", "Subledger - payables", "Vendor master: one row per supplier with payment terms and banking.", ["LIFNR"], ["fsi_d_party"]),
    t("BSID / BSAD", "Subledger - receivables", "Customer open and cleared items (compatibility views over ACDOCA).", ["BUKRS", "KUNNR", "BELNR", "GJAHR"], ["fsdm_f_invoice"]),
    t("KNA1", "Subledger - receivables", "Customer master: one row per customer with credit and dunning data.", ["KUNNR"], ["fsi_d_party"]),
    t("ANLA", "Fixed assets", "Asset master record: class, cost center, capitalization date.", ["BUKRS", "ANLN1", "ANLN2"], ["gap: fsdm_d_fixed_asset"]),
    t("ANLB", "Fixed assets", "Depreciation terms per asset and depreciation area.", ["BUKRS", "ANLN1", "ANLN2", "AFABE"], ["gap: fsdm_d_fixed_asset"]),
    t("ANLC", "Fixed assets", "Asset value fields: APC, accumulated depreciation, investment support per area.", ["BUKRS", "ANLN1", "ANLN2", "GJAHR"], ["gap: fsdm_d_fixed_asset"]),
    t("EKKO / EKPO", "Procurement", "Purchase order header and items: vendor, terms, quantities, prices.", ["EBELN", "EBELP"], ["gap: fsdm_f_purchase_order"]),
    t("RSEG / RBKP", "Procurement", "Logistics invoice verification: invoice receipt documents matched to POs.", ["BELNR", "GJAHR", "BUZEI"], ["fsdm_f_invoice"]),
    t("TCURR", "Master data", "Exchange rates per rate type, currency pair and date.", ["KURST", "FCURR", "TCURR", "GDATU"], ["fct_fx_rate"]),
  ],
};

// ---- Oracle Fusion Cloud ERP -----------------------------------------------------------------------------------------

const ORACLE_ERP: RefSystem = {
  id: "oracle-erp", name: "Oracle Fusion Cloud ERP", kind: "erp", match: /fusion|oracle|fscm|ebs/i,
  tables: [
    t("GL_LEDGERS", "General ledger", "Ledger definition: currency, calendar, CoA, accounting method.", ["LEDGER_ID"], ["fsdm_d_policy"]),
    t("GL_CODE_COMBINATIONS", "General ledger", "Chart-of-accounts combinations: segment values per accounting key flexfield.", ["CODE_COMBINATION_ID"], ["dim_gl_account"]),
    t("GL_JE_HEADERS / GL_JE_LINES", "General ledger", "Journals and their lines after subledger accounting transfers and posting.", ["JE_HEADER_ID", "JE_LINE_NUM"], ["fct_journal"]),
    t("GL_BALANCES", "General ledger", "Period balances per code combination and currency.", ["LEDGER_ID", "CODE_COMBINATION_ID", "PERIOD_NAME"], ["fct_gl_balance"]),
    t("XLA_EVENTS", "Subledger accounting", "Accounting events from every subledger: one row per business event.", ["EVENT_ID"], ["fct_event"]),
    t("XLA_AE_HEADERS / XLA_AE_LINES", "Subledger accounting", "The subledger accounting engine's output: journal entries per event, before GL transfer.", ["AE_HEADER_ID", "AE_LINE_NUM"], ["fct_journal"]),
    t("AP_INVOICES_ALL", "Payables", "Supplier invoice header: supplier, terms, invoice amount, matching status.", ["INVOICE_ID"], ["fsdm_f_invoice"]),
    t("AP_INVOICE_LINES_ALL", "Payables", "Invoice lines with distribution-level account combinations.", ["INVOICE_ID", "LINE_NUMBER"], ["fsdm_f_invoice"]),
    t("AP_PAYMENT_SCHEDULES_ALL", "Payables", "Due dates and open amounts per installment - the ageing source.", ["INVOICE_ID", "PAYMENT_NUM"], ["fsdm_f_invoice"]),
    t("AP_SUPPLIERS", "Payables", "Supplier master with sites, payment terms and withholding setup.", ["VENDOR_ID"], ["fsi_d_party"]),
    t("RA_CUSTOMER_TRX_ALL", "Receivables", "Customer billing transaction header with classes and terms.", ["CUSTOMER_TRX_ID"], ["fsdm_f_invoice"]),
    t("AR_PAYMENT_SCHEDULES_ALL", "Receivables", "Per-installment open amounts, due dates and status - the ageing source.", ["CUSTOMER_TRX_ID", "PAYMENT_SCHEDULE_ID"], ["fsdm_f_invoice"]),
    t("HZ_PARTIES", "Receivables", "Party registry behind customers, sites and contacts.", ["PARTY_ID"], ["fsi_d_party"]),
    t("FA_ADDITIONS_B", "Fixed assets", "Asset master: category, cost center, date placed in service.", ["ASSET_ID"], ["gap: fsdm_d_fixed_asset"]),
    t("FA_BOOKS", "Fixed assets", "Asset financial data per corporate and tax book: cost, method, life.", ["BOOK_TYPE_CODE", "ASSET_ID"], ["gap: fsdm_d_fixed_asset"]),
    t("FA_DEPRN_DETAIL", "Fixed assets", "Period depreciation per asset, book and distribution.", ["BOOK_TYPE_CODE", "ASSET_ID", "PERIOD_COUNTER"], ["gap: fsdm_d_fixed_asset"]),
    t("PO_HEADERS_ALL / PO_LINES_ALL", "Procurement", "Purchase orders and lines with suppliers and agreed prices.", ["PO_HEADER_ID", "PO_LINE_ID"], ["gap: fsdm_f_purchase_order"]),
    t("RCV_TRANSACTIONS", "Procurement", "Receipt transactions: the three-way match anchor before invoicing.", ["TRANSACTION_ID"], ["fsdm_f_invoice"]),
  ],
};

// ---- Coupa (procure-to-pay subledger) ---------------------------------------------------------------------------------

const COUPA: RefSystem = {
  id: "coupa", name: "Coupa", kind: "subledger", match: /coupa/i,
  tables: [
    t("purchase_orders", "Procure-to-pay", "PO header object: supplier, terms, currency, status.", ["id"], ["gap: fsdm_f_purchase_order"]),
    t("purchase_order_lines", "Procure-to-pay", "PO lines with account allocations and requested delivery.", ["id", "po-id"], ["gap: fsdm_f_purchase_order"]),
    t("invoices", "Invoicing", "Invoice header: supplier invoice number, amount, status, payment terms.", ["id"], ["fsdm_f_invoice"]),
    t("invoice_lines", "Invoicing", "Invoice lines with account allocations to the chart of accounts.", ["id", "invoice-id"], ["fsdm_f_invoice"]),
    t("suppliers", "Suppliers", "Supplier record with payment method, remit-to and supplier sites.", ["id"], ["fsi_d_party"]),
    t("receipts", "Procure-to-pay", "Goods-receipt lines that complete the three-way match.", ["id"], ["fsdm_f_invoice"]),
    t("accounts", "Accounts", "Account segmentation object that maps every line to the CoA.", ["id"], ["dim_gl_account"]),
    t("expenses", "Expenses", "Employee expense lines awaiting approval and reimbursement.", ["id"], ["fsdm_f_invoice"]),
  ],
};

// ---- Workday Financial Management -------------------------------------------------------------------------------------

const WORKDAY: RefSystem = {
  id: "workday", name: "Workday Financial Management", kind: "erp", match: /workday(?!.*adaptive)/i,
  tables: [
    t("Ledger Account", "General ledger", "Foundation object: account type (posted, revenue, earned), reconciliation flag.", ["Ledger Account ID"], ["dim_gl_account"]),
    t("Ledger", "General ledger", "Ledger per company, currency and book; fiscal calendar attached.", ["Ledger ID"], ["fsdm_d_policy"]),
    t("Journal / Journal Line", "General ledger", "Accounting document and its balanced debit/credit lines per company.", ["Journal ID", "Line"], ["fct_journal"]),
    t("Company / Cost Center / Fund", "Master data", "Worktag foundation objects that segment every transaction.", ["Worktag ID"], ["dim_org_unit"]),
    t("Spend Category", "Payables", "Classification worktag driving supplier-invoice accounting defaulting.", ["Spend Category ID"], ["dim_gl_map_rule"]),
    t("Supplier", "Payables", "Supplier record with remittance, terms and 1099/reporting data.", ["Supplier ID"], ["fsi_d_party"]),
    t("Supplier Invoice", "Payables", "AP document: header with accounting, lines with worktags and tax.", ["Supplier Invoice ID"], ["fsdm_f_invoice"]),
    t("Customer / Customer Invoice", "Receivables", "AR billing documents with payment terms and revenue worktags.", ["Customer Invoice ID"], ["fsdm_f_invoice"]),
    t("Customer Payment", "Receivables", "Receipts applied to invoices, with unapplied handling.", ["Customer Payment ID"], ["fct_cashflow"]),
    t("Business Asset", "Fixed assets", "Asset object with acquisition, depreciation start and book value.", ["Business Asset ID"], ["gap: fsdm_d_fixed_asset"]),
    t("Asset Adjustment / Depreciation events", "Fixed assets", "Period depreciation and adjustment events posting through journals.", ["Event ID"], ["gap: fsdm_d_fixed_asset"]),
  ],
};

// ---- Oracle EPM (EPBCS / FCCS / Narrative Reporting) --------------------------------------------------------------------

const ORACLE_EPM: RefSystem = {
  id: "oracle-epm", name: "Oracle EPM (EPBCS / FCCS / Narrative)", kind: "epm", match: /epbcs|epm|narrative|pcm|fccs|enterprise planning/i,
  tables: [
    t("Dimensions (Account, Entity, Scenario, Version, Period, Currency)", "Dimensions", "Shared planning dimensions every cube and form is built on.", ["Member name"], ["dim_product", "dim_org_unit", "dim_code"]),
    t("Plan cubes (BSO / ASO)", "Planning data", "Block or aggregate storage cubes holding plan and forecast data.", ["Cube"], ["gap: plan seed tables"]),
    t("Data forms / business rules", "Planning data", "Driver-based input surfaces and calculation scripts, versioned by scenario.", ["Form / Rule name"], ["fsdm_d_process"]),
    t("TDATASEG / Data Exchange", "Integration", "Data Management staging between source extracts and EPM cubes.", ["TDATASEG keys"], ["fsdm_f_run_log"]),
    t("FCCS consolidation (ownership, eliminations, FX)", "Consolidation", "Consolidation cubes: intercompany eliminations, currency translation, ownership.", ["FCCS dimension members"], ["gap: fsdm_f_elimination"]),
    t("Narrative Reporting artifacts", "Disclosure", "Report packages, disclosure schedules and sign-offs - no ledger data of its own.", ["Report ID"], ["fsdm_d_report", "fsdm_d_disclosure"]),
  ],
};

// ---- Workday Adaptive Planning (EPM) ------------------------------------------------------------------------------------

const WORKDAY_ADAPTIVE: RefSystem = {
  id: "workday-adaptive", name: "Workday Adaptive Planning", kind: "epm", match: /adaptive/i,
  tables: [
    t("Accounts (GL / custom / metric)", "Dimensions", "Plan account hierarchy, typed and computed accounts.", ["Account code"], ["dim_gl_account"]),
    t("Levels", "Dimensions", "Organizational planning hierarchy mapped to the company structure.", ["Level ID"], ["dim_org_unit"]),
    t("Versions", "Planning data", "Plan, forecast and scenario versions with time and availability rules.", ["Version ID"], ["fsdm_d_policy"]),
    t("Sheets / modeled cubes", "Planning data", "Input sheets and modeled sheets holding driver and staffing plans.", ["Sheet ID"], ["gap: plan seed tables"]),
    t("Integration (Data Loader / ODS)", "Integration", "Scheduled imports from the ERP into the planning cloud; the ODS keeps staged rows.", ["Loader run ID"], ["fsdm_f_run_log"]),
  ],
};

export const REF_SYSTEMS: RefSystem[] = [S4HANA, ORACLE_ERP, COUPA, WORKDAY, ORACLE_EPM, WORKDAY_ADAPTIVE];

const DEFAULT_FOR_KIND: Record<RefSystem["kind"], string> = {
  // An unmatched subledger falls back to the Oracle ERP catalog: AP, AR and fixed-asset subledger
  // tables live in the ERP's schema; dedicated procurement clouds match Coupa by name first.
  erp: "oracle-erp", epm: "oracle-epm", subledger: "oracle-erp",
};

/** The reference catalogs that apply to the systems the user named: exact keyword matches first,
 * then the kind's default catalog, so every named system always has a schema to read. The
 * designer's subledger slot kind ("erp_subs") maps onto the catalog kind "subledger". */
export function refCatalogsFor(systems: SystemSlot[]): { system: string; kind: RefSystem["kind"]; catalog: RefSystem; exact: boolean }[] {
  const out: { system: string; kind: RefSystem["kind"]; catalog: RefSystem; exact: boolean }[] = [];
  const seen = new Set<string>();
  for (const slot of systems) {
    const name = slot.name.trim();
    let kind: RefSystem["kind"];
    if (slot.kind === "erp") kind = "erp";
    else if (slot.kind === "epm") kind = "epm";
    else if (slot.kind === "erp_subs") kind = "subledger";
    else continue;
    if (!name) continue;
    const hit = REF_SYSTEMS.find((r) => r.kind === kind && r.match.test(name));
    const cat = hit ?? REF_SYSTEMS.find((r) => r.id === DEFAULT_FOR_KIND[kind])!;
    const dedupe = `${name}|${cat.id}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push({ system: name, kind, catalog: cat, exact: Boolean(hit) });
  }
  return out;
}
