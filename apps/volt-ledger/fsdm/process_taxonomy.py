"""Finance process taxonomy for the FSDM pack: four levels, PCF-mapped.

L1 domains are the finance transformation view (Record to Report, Source to Pay, ...).
L2 and L3 rows carry real APQC Process Classification Framework v8.0 cross-industry
ids and names, extracted from the repository's own knowledge file
(apps/volt-console/server/knowledge/apqc-pcf.json). APQC distributes the PCF under a
perpetual, worldwide, royalty-free license requiring the notice below on copies and
derivative works.

    (c)2026 APQC. ALL RIGHTS RESERVED. This Process Classification Framework
    ("PCF") is the copyrighted intellectual property of APQC. APQC encourages the
    wide distribution, discussion, and use of the PCF for classifying and defining
    organizational processes. Accordingly, APQC hereby grants you a perpetual,
    worldwide, royalty-free license to use, copy, publish, modify, and create
    derivative works of the PCF, provided that all copies of the PCF and any
    derivative works contain a copy of this notice.

L4 rows are the worked shared-service/retained examples from the finance
transformation reference knowledge base (transactional work can be sourced; policy,
judgement, approval and external relationships are retained). L4 rows carry a
v_pcf_id only where a PCF activity covers them.

flow_stage places a process on the source-to-report pipeline:
ENTER -> STAGE -> ORGANIZE -> TRANSLATE -> REPORT -> ANALYZE.
"""

from __future__ import annotations

SSC = "SHARED_SERVICE_CANDIDATE"
RET = "RETAINED"

# (process_id, pcf_id, name, parent_id, level, sourcing, flow_stage)
# L1 domains: the transformation overlay; PCF ids live at L2/L3 where real nodes exist.
_DOMAINS = [
    ("D-RTR", None, "Record to Report", None, 1, None, None),
    ("D-ATR", None, "Acquire to Retire", None, 1, None, None),
    ("D-FPNA", None, "Financial Planning and Analysis", None, 1, None, None),
    ("D-TREASURY", None, "Treasury", None, 1, None, None),
    ("D-TAX", None, "Tax and Compliance", None, 1, None, None),
    ("D-IR", None, "Investor Relations", None, 1, None, None),
    ("D-S2P", None, "Source to Pay", None, 1, None, None),
]

# L2 process groups: PCF v8.0 ids.
_GROUPS = [
    ("9.3", "9.3", "Perform general accounting and reporting", "D-RTR", 2, None, "TRANSLATE"),
    ("9.10", "9.10", "Manage international funds/consolidation", "D-RTR", 2, None, "REPORT"),
    ("9.8", "9.8", "Manage internal controls", "D-RTR", 2, None, "ORGANIZE"),
    ("9.2", "9.2", "Perform revenue accounting", "D-RTR", 2, None, "ENTER"),
    ("9.4", "9.4", "Manage fixed-asset project accounting", "D-ATR", 2, None, "ENTER"),
    ("9.1", "9.1", "Perform planning and management accounting", "D-FPNA", 2, None, "ANALYZE"),
    ("9.7", "9.7", "Manage treasury operations", "D-TREASURY", 2, None, "ORGANIZE"),
    ("9.9", "9.9", "Manage taxes", "D-TAX", 2, None, "TRANSLATE"),
    ("11.2", "11.2", "Manage compliance", "D-TAX", 2, None, "ANALYZE"),
    ("12.1", "12.1", "Build investor relationships", "D-IR", 2, None, "REPORT"),
    ("4.2", "4.2", "Procure materials and services", "D-S2P", 2, None, "ENTER"),
    ("9.6", "9.6", "Process accounts payable and expense reimbursements", "D-S2P", 2, None, "ENTER"),
]

# L3 activities: PCF v8.0 ids under the L2 groups above.
_ACTIVITIES = [
    ("9.3.1", "9.3.1", "Manage financial policies and procedures", "9.3", 3, RET, "TRANSLATE"),
    ("9.3.2", "9.3.2", "Perform general accounting", "9.3", 3, SSC, "TRANSLATE"),
    ("9.3.3", "9.3.3", "Perform fixed-asset accounting", "9.3", 3, SSC, "TRANSLATE"),
    ("9.3.4", "9.3.4", "Perform financial reporting", "9.3", 3, SSC, "REPORT"),
    ("9.10.1", "9.10.1", "Monitor international rates", "9.10", 3, SSC, "ORGANIZE"),
    ("9.10.2", "9.10.2", "Manage transactions", "9.10", 3, SSC, "TRANSLATE"),
    ("9.10.3", "9.10.3", "Monitor currency exposure/hedge currency", "9.10", 3, SSC, "ENTER"),
    ("9.10.4", "9.10.4", "Report results", "9.10", 3, SSC, "REPORT"),
    ("9.8.1", "9.8.1", "Establish internal controls, policies, and procedures", "9.8", 3, RET, "ORGANIZE"),
    ("9.8.2", "9.8.2", "Operate controls and monitor compliance with internal controls policies and procedures", "9.8", 3, SSC, "ORGANIZE"),
    ("9.8.3", "9.8.3", "Report on internal controls compliance", "9.8", 3, SSC, "REPORT"),
    ("9.2.1", "9.2.1", "Process customer credit", "9.2", 3, SSC, "ENTER"),
    ("9.2.2", "9.2.2", "Invoice customer", "9.2", 3, SSC, "ENTER"),
    ("9.2.3", "9.2.3", "Process accounts receivable (AR)", "9.2", 3, SSC, "ENTER"),
    ("9.2.4", "9.2.4", "Manage and process collections", "9.2", 3, SSC, "ENTER"),
    ("9.2.5", "9.2.5", "Manage and process adjustments/deductions", "9.2", 3, SSC, "ENTER"),
    ("9.4.1", "9.4.1", "Perform capital planning and project approval", "9.4", 3, RET, "ENTER"),
    ("9.4.2", "9.4.2", "Perform capital project accounting", "9.4", 3, SSC, "ENTER"),
    ("9.1.1", "9.1.1", "Develop and manage financial resources strategy", "9.1", 3, RET, "ANALYZE"),
    ("9.1.2", "9.1.2", "Perform planning/budgeting/forecasting", "9.1", 3, None, "ANALYZE"),
    ("9.1.3", "9.1.3", "Perform cost accounting and control", "9.1", 3, SSC, "ANALYZE"),
    ("9.1.4", "9.1.4", "Perform cost management", "9.1", 3, SSC, "ANALYZE"),
    ("9.1.5", "9.1.5", "Evaluate and manage financial performance", "9.1", 3, SSC, "ANALYZE"),
    ("9.7.1", "9.7.1", "Manage treasury policies and procedures", "9.7", 3, RET, "ORGANIZE"),
    ("9.7.2", "9.7.2", "Manage cash", "9.7", 3, SSC, "ORGANIZE"),
    ("9.7.3", "9.7.3", "Manage in-house bank accounts", "9.7", 3, SSC, "ORGANIZE"),
    ("9.7.4", "9.7.4", "Manage debt and investment", "9.7", 3, SSC, "ENTER"),
    ("9.7.5", "9.7.5", "Monitor and execute risk and hedging transactions", "9.7", 3, RET, "ENTER"),
    ("9.7.6", "9.7.6", "Manage financial fraud/dispute cases", "9.7", 3, SSC, "ENTER"),
    ("9.9.1", "9.9.1", "Develop tax strategy and plan", "9.9", 3, RET, "ANALYZE"),
    ("9.9.2", "9.9.2", "Process taxes", "9.9", 3, SSC, "TRANSLATE"),
    ("11.2.1", "11.2.1", "Establish compliance framework and policies", "11.2", 3, RET, "ANALYZE"),
    ("11.2.2", "11.2.2", "Manage regulatory compliance", "11.2", 3, SSC, "ANALYZE"),
    ("12.1.1", "12.1.1", "Plan, build, and manage lender relations", "12.1", 3, RET, "REPORT"),
    ("12.1.2", "12.1.2", "Plan, build, and manage analyst relations", "12.1", 3, RET, "REPORT"),
    ("12.1.3", "12.1.3", "Communicate with shareholders", "12.1", 3, RET, "REPORT"),
    ("4.2.1", "4.2.1", "Provide sourcing governance", "4.2", 3, RET, "ENTER"),
    ("4.2.2", "4.2.2", "Develop category plan", "4.2", 3, SSC, "ENTER"),
    ("4.2.3", "4.2.3", "Select suppliers and develop/maintain contracts", "4.2", 3, SSC, "ENTER"),
    ("4.2.4", "4.2.4", "Order materials and services", "4.2", 3, SSC, "ENTER"),
    ("4.2.5", "4.2.5", "Manage suppliers", "4.2", 3, None, "ENTER"),
    ("9.6.1", "9.6.1", "Process accounts payable (AP)", "9.6", 3, SSC, "ENTER"),
    ("9.6.2", "9.6.2", "Process expense reimbursements", "9.6", 3, SSC, "ENTER"),
    ("9.6.3", "9.6.3", "Manage corporate credit cards", "9.6", 3, SSC, "ENTER"),
]

# L4 worked examples from the reference knowledge base.
# (id, pcf_id, name, parent_group, sourcing, flow_stage)
_TASKS = [
    # Record to Report
    ("RTR-001", None, "Maintain chart of accounts", "9.3.1", SSC, "TRANSLATE"),
    ("RTR-002", None, "Cost centre creation and modification", "9.3.1", SSC, "TRANSLATE"),
    ("RTR-003", "9.10.2", "Intercompany recording, settlement and reconciliation", "9.3.2", SSC, "TRANSLATE"),
    ("RTR-004", None, "Related-party disclosure", "9.3.4", SSC, "REPORT"),
    ("RTR-005", "9.10.1", "Exchange-rate maintenance", "9.3.2", SSC, "ORGANIZE"),
    ("RTR-006", "9.9.2", "Current and deferred tax entry", "9.3.2", SSC, "TRANSLATE"),
    ("RTR-007", "9.3.2", "Reclassification entries", "9.3.2", SSC, "TRANSLATE"),
    ("RTR-008", "9.3.2", "Manual journal entries", "9.3.2", SSC, "TRANSLATE"),
    ("RTR-009", "9.3.2", "Account reconciliation", "9.3.2", SSC, "ORGANIZE"),
    ("RTR-010", "9.3.2", "Close management (period-end checklist)", "9.3.2", SSC, "ORGANIZE"),
    ("RTR-011", None, "Bank reconciliation", "9.3.2", SSC, "ORGANIZE"),
    ("RTR-012", None, "Period open/close", "9.3.2", SSC, "ORGANIZE"),
    ("RTR-013", "9.3.2", "Trial balance scrutiny and finalization", "9.3.2", SSC, "REPORT"),
    ("RTR-014", "9.3.4", "Financial statement preparation and consolidation", "9.3.4", SSC, "REPORT"),
    ("RTR-015", None, "Statutory audit support", "9.3.4", SSC, "REPORT"),
    ("RTR-016", "9.3.4.6", "Preparation for regulatory filings", "9.3.4", SSC, "REPORT"),
    ("RTR-017", "9.3.1", "Creation of chart of accounts", "9.3.1", RET, "TRANSLATE"),
    ("RTR-018", None, "Interest accrual on deposits and borrowings", "9.3.2", RET, "TRANSLATE"),
    ("RTR-019", "9.9.2", "Current and deferred tax calculation", "9.9.2", RET, "TRANSLATE"),
    ("RTR-020", None, "Effective interest rate (EIR) calculations and entry", "9.3.2", RET, "TRANSLATE"),
    ("RTR-021", "9.3.4.6", "Regulatory filings", "9.3.4", RET, "REPORT"),
    # Acquire to Retire
    ("ATR-001", "9.3.3", "Fixed-asset register maintenance", "9.4", SSC, "TRANSLATE"),
    ("ATR-002", "9.3.3", "Asset addition", "9.4", SSC, "TRANSLATE"),
    ("ATR-003", "9.3.3", "Asset disposal", "9.4", SSC, "TRANSLATE"),
    ("ATR-004", "9.3.3", "Depreciation run", "9.4", SSC, "TRANSLATE"),
    ("ATR-005", None, "Intercompany/intracompany asset transfer", "9.4", SSC, "TRANSLATE"),
    ("ATR-006", "9.3.3", "Asset impairment", "9.4", SSC, "TRANSLATE"),
    ("ATR-007", "9.3.3", "Fixed-asset reporting", "9.4", SSC, "REPORT"),
    ("ATR-008", None, "Lease accounting (capital and operating)", "9.4", SSC, "TRANSLATE"),
    ("ATR-009", "9.4.2", "Project accounting", "9.4", SSC, "ENTER"),
    ("ATR-010", "9.3.3", "Fixed-asset policies", "9.4", RET, "TRANSLATE"),
    # Financial Planning and Analysis
    ("FPNA-001", "9.3.4", "Develop standard report templates", "9.1.5", SSC, "REPORT"),
    ("FPNA-002", "9.1.3", "Create standardized performance metrics", "9.1.3", SSC, "ANALYZE"),
    ("FPNA-003", "9.1.5", "Prepare management reports and variance analysis", "9.1.5", SSC, "ANALYZE"),
    ("FPNA-004", "9.1.3", "Product profitability analysis", "9.1.3", SSC, "ANALYZE"),
    ("FPNA-005", "9.1.3", "Customer profitability analysis", "9.1.3", SSC, "ANALYZE"),
    ("FPNA-006", None, "Board of directors material preparation", "9.1.5", SSC, "REPORT"),
    ("FPNA-007", None, "M&A acquisition support", "9.1.2", SSC, "ANALYZE"),
    ("FPNA-008", "9.1.2", "Budget policies", "9.1.2", RET, "ANALYZE"),
    ("FPNA-009", "9.1.2", "Prepare and review periodic plans and forecasts", "9.1.2", RET, "ANALYZE"),
    ("FPNA-010", "9.3.4", "Assess and develop reporting requirements", "9.1.5", RET, "REPORT"),
    ("FPNA-011", None, "New product pricing", "9.1.1", RET, "ANALYZE"),
    ("FPNA-012", None, "Customer acquisition analysis", "9.1.1", RET, "ANALYZE"),
    ("FPNA-013", None, "Competitor analysis", "9.1.1", RET, "ANALYZE"),
    # Treasury
    ("TRE-001", "9.7.2", "Manage and reconcile cash positions", "9.7.2", SSC, "ORGANIZE"),
    ("TRE-002", "9.7.2", "Manage cash equivalents", "9.7.2", SSC, "ORGANIZE"),
    ("TRE-003", None, "Process/oversee EFTs and wire transfers", "9.7.2", SSC, "ENTER"),
    ("TRE-004", "9.7.4", "Process/oversee debt and investment transactions", "9.7.4", SSC, "ENTER"),
    ("TRE-005", "9.7.5", "Process/oversee foreign-currency transactions", "9.7.5", SSC, "ENTER"),
    ("TRE-006", "9.7.1", "Treasury policies", "9.7.1", RET, "ORGANIZE"),
    ("TRE-007", None, "Credit policy", "9.7.1", RET, "ORGANIZE"),
    ("TRE-008", "9.7.1", "Investment policy", "9.7.1", RET, "ORGANIZE"),
    ("TRE-009", "9.7.1", "Treasury procedures and internal controls", "9.7.1", RET, "ORGANIZE"),
    # Tax and Compliance
    ("TAX-001", "9.9.2", "Tax work papers supporting reporting packages", "9.9.2", SSC, "TRANSLATE"),
    ("TAX-002", "9.9.2", "Annual deferred-tax calculation", "9.9.2", SSC, "TRANSLATE"),
    ("TAX-003", None, "Reconciliation of direct-tax accounts", "9.9.2", SSC, "ORGANIZE"),
    ("TAX-004", None, "Annual provision-to-return reconciliation", "9.9.2", SSC, "ORGANIZE"),
    ("TAX-005", "9.10.2", "Monitor intercompany transactions and results", "9.9.2", SSC, "ORGANIZE"),
    ("TAX-006", None, "Intercompany legal agreements", "9.9.2", SSC, "ORGANIZE"),
    ("TAX-007", "9.9.2", "Tax-planning data support and analytics", "9.9.2", SSC, "ANALYZE"),
    ("TAX-008", "9.9.1", "Strategic tax planning and business support", "9.9.1", RET, "ANALYZE"),
    ("TAX-009", "9.9.1", "Tax risks and reserves for financial reporting", "9.9.1", RET, "ANALYZE"),
    ("TAX-010", "9.9.1", "Tax policy and governance", "9.9.1", RET, "ANALYZE"),
    ("TAX-011", "9.8.1", "Internal controls and SOX documentation", "9.8.1", RET, "ORGANIZE"),
    # Investor Relations
    ("IR-001", None, "Support preparation of IR materials", "12.1.2", SSC, "REPORT"),
    ("IR-002", None, "Set up and manage analyst calls", "12.1.2", SSC, "REPORT"),
    ("IR-003", None, "Support shareholder inquiries", "12.1.3", SSC, "REPORT"),
    ("IR-004", "12.1.2", "Conduct analyst calls", "12.1.2", RET, "REPORT"),
    ("IR-005", "12.1.3", "Shareholder response", "12.1.3", RET, "REPORT"),
    # Source to Pay
    ("S2P-001", "4.2.3", "Supplier code and master creation/modification", "4.2", SSC, "ENTER"),
    ("S2P-002", "4.2.2", "Purchase item creation and update", "4.2", SSC, "ENTER"),
    ("S2P-003", "4.2.4", "Purchase request processing", "4.2", SSC, "ENTER"),
    ("S2P-004", "4.2.4", "Create RFI/RFP/RFQ", "4.2", SSC, "ENTER"),
    ("S2P-005", "4.2.3", "Catalogue and contract creation", "4.2", SSC, "ENTER"),
    ("S2P-006", "4.2.4", "PO creation/modification/cancel/close", "4.2", SSC, "ENTER"),
    ("S2P-007", None, "Returns", "4.2", SSC, "ENTER"),
    ("S2P-008", "9.6.1", "Invoice receipt, capture and validation", "9.6.1", SSC, "ENTER"),
    ("S2P-009", "9.6.1", "Payment processing", "9.6.1", SSC, "ENTER"),
    ("S2P-010", "9.6.2", "Expense reimbursement", "9.6.2", SSC, "ENTER"),
    ("S2P-011", None, "Prepaid amortization", "9.6.1", SSC, "TRANSLATE"),
    ("S2P-012", None, "Month-end accruals", "9.6.1", SSC, "TRANSLATE"),
    ("S2P-013", None, "Accounts-payable period close", "9.6.1", SSC, "ORGANIZE"),
    ("S2P-014", "4.2.5", "Key supplier management", "4.2", RET, "ENTER"),
    ("S2P-015", "9.6.1", "Payment approvals", "9.6.1", RET, "ENTER"),
]

_ROWS: list[list] | None = None


def process_rows() -> list[list]:
    """fsdm_d_process rows: id, pcf_id, name, parent_id, level, sourcing, flow_stage."""
    global _ROWS
    if _ROWS is None:
        rows = [list(r) for r in _DOMAINS]
        rows += [list(r) for r in _GROUPS]
        rows += [list(r) for r in _ACTIVITIES]
        for tid, pcf, name, parent, sourcing, stage in _TASKS:
            rows.append([tid, pcf, name, parent, 4, sourcing, stage])
        _ROWS = rows
    return [list(r) for r in _ROWS]


# Report-inventory category -> process node mapping lives in report_inventory.CATEGORY_META
# (seventh element) so the report rows and their process link stay in one place.
