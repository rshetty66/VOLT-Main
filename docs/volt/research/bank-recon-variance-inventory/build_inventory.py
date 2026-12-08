"""Build the bank reconciliation, variance-analysis and attestation inventory.

Single source of truth for the inventory: edit the rows below, then run
    python3 build_inventory.py
to regenerate inventory.xlsx and inventory.json in this folder.

Profile: a Canadian D-SIB with a US intermediate holding company (IHC) and a US
national bank subsidiary, modelled on public disclosures of a bank like BMO.
The bank's internal inventory is not public; the Basis column says which rows
rest on a source-verified rule, an accounting standard, or industry practice.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from collections import Counter

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

HERE = os.path.dirname(os.path.abspath(__file__))
AS_OF = "2026-12-08"

# ---------------------------------------------------------------------------
# 1. Process taxonomy: the seven towers of the supplied Finance Process
#    Taxonomy (shared-service vs retained), plus bank extension towers.
# ---------------------------------------------------------------------------
SS, RT = "Shared service", "Retained"
TOWERS = {
    "R2R": "Record to Report",
    "A2R": "Acquire to Retire",
    "FPA": "Financial Planning and Analysis",
    "TRE": "Treasury",
    "TAX": "Tax and Compliance",
    "IR": "Investor Relations",
    "S2P": "Source to Pay",
    "PCV": "Product Control and Valuation (bank extension)",
    "REG": "Regulatory Reporting, Capital and Liquidity (bank extension)",
    "RDA": "Risk and Finance Data, BCBS 239 (bank extension)",
    "OPS": "Banking Operations and Payments (bank extension)",
    "WIS": "Wealth and Insurance (bank extension)",
}
EXTENSION = {"PCV", "REG", "RDA", "OPS", "WIS"}

# (tower, L2 process, delivery model in supplied taxonomy)
TAXONOMY = [
    ("R2R", "Maintain Chart of Accounts", SS),
    ("R2R", "Cost Center Creation and Modifications", SS),
    ("R2R", "Intercompany recording/settlement and reconciliation", SS),
    ("R2R", "Related Party Disclosure", SS),
    ("R2R", "Exchange Rate Maintenance", SS),
    ("R2R", "Current Tax and Deferred Tax Entry", SS),
    ("R2R", "Reclass Entries", SS),
    ("R2R", "Manual Journal Entry", SS),
    ("R2R", "Account Reconciliation", SS),
    ("R2R", "Close Management (Period end checklist)", SS),
    ("R2R", "Bank Reconciliation", SS),
    ("R2R", "Period Open/Close", SS),
    ("R2R", "TB Scrutiny & Finalization", SS),
    ("R2R", "Financial Statement Preparation and consolidation", SS),
    ("R2R", "Statutory Audit Support", SS),
    ("R2R", "Preparation for regulatory filings", SS),
    ("R2R", "Creation of Chart of Accounts", RT),
    ("R2R", "Interest Accrual on FD/Borrowings", RT),
    ("R2R", "Current Tax and Deferred Tax Calculation", RT),
    ("R2R", "Effective Interest Rate (EIR) Calculations & Entry", RT),
    ("R2R", "Regulatory Filings", RT),
    ("A2R", "Fixed assets register maintenance", SS),
    ("A2R", "Assets addition", SS),
    ("A2R", "Asset disposal", SS),
    ("A2R", "Depreciation run", SS),
    ("A2R", "Intercompany and Intracompany Asset transfer", SS),
    ("A2R", "Asset impairment", SS),
    ("A2R", "Fixed Asset reporting", SS),
    ("A2R", "Lease Accounting (Capital and Operating)", SS),
    ("A2R", "Project Accounting", SS),
    ("A2R", "FA policies", RT),
    ("FPA", "Develop standard report templates", SS),
    ("FPA", "Create standardized performance metrics", SS),
    ("FPA", "Prepare Management Reports and Variance Analysis", SS),
    ("FPA", "Perform product profitability analysis", SS),
    ("FPA", "Perform customer profitability analysis", SS),
    ("FPA", "Support in Board of Directors (BoD) material preparation", SS),
    ("FPA", "M&A acquisition support", SS),
    ("FPA", "Develop and maintain budget policies", RT),
    ("FPA", "Prepare and review periodic plans/forecasts", RT),
    ("FPA", "Assess and develop reporting requirements", RT),
    ("FPA", "New Product pricing", RT),
    ("FPA", "Customer acquisition analysis", RT),
    ("FPA", "Competitor analysis", RT),
    ("TRE", "Manage and reconcile cash positions", SS),
    ("TRE", "Manage cash equivalents", SS),
    ("TRE", "Process and oversee electronic fund (EFTs) and wire transfers", SS),
    ("TRE", "Process and oversee debt and investment transactions", SS),
    ("TRE", "Process and oversee foreign currency transactions", SS),
    ("TRE", "Establish and publish treasury policies", RT),
    ("TRE", "Develop credit policy", RT),
    ("TRE", "Establish Investment policy", RT),
    ("TRE", "Develop, manage, monitor/audit and revise treasury procedures", RT),
    ("TRE", "Define internal controls and system security requirements", RT),
    ("TAX", "Development and maintenance of well organized and adequate tax work papers supporting the tax reporting packages", SS),
    ("TAX", "Calculation of deferred taxes on an annual basis", SS),
    ("TAX", "Reconciliation of direct tax accounts", SS),
    ("TAX", "Preparation of annual provision to return reconciliation", SS),
    ("TAX", "Monitor intercompany transactions and financial results", SS),
    ("TAX", "Review and maintain intercompany legal agreements", SS),
    ("TAX", "Tax planning data support and analytics", SS),
    ("TAX", "Strategic planning and business support", RT),
    ("TAX", "Assess tax risks and reserves for financial reporting", RT),
    ("TAX", "Policy and governance", RT),
    ("TAX", "Maintain internal controls and SoX documentation", RT),
    ("IR", "Support for preparation of Materials", SS),
    ("IR", "Setting up and managing analyst calls", SS),
    ("IR", "Support for managing Shareholder inquiries", SS),
    ("IR", "Conduct Analyst Calls", RT),
    ("IR", "Shareholder Response", RT),
    ("S2P", "Create Supplier code", SS),
    ("S2P", "Modify Supplier Master", SS),
    ("S2P", "Purchase Item creation and update", SS),
    ("S2P", "Purchase request processing", SS),
    ("S2P", "Create RFI/RFP/RFQ", SS),
    ("S2P", "Catalogue creation", SS),
    ("S2P", "Contract creation", SS),
    ("S2P", "PO creation", SS),
    ("S2P", "PO Modification/Cancel/Close", SS),
    ("S2P", "Returns", SS),
    ("S2P", "Invoice receipt and capture", SS),
    ("S2P", "Invoice validation", SS),
    ("S2P", "Payment processing", SS),
    ("S2P", "Expense reimbursement", SS),
    ("S2P", "Prepaid amortization", SS),
    ("S2P", "Month end accruals", SS),
    ("S2P", "Accounts Payable period close", SS),
    ("S2P", "Key Supplier Management", RT),
    ("S2P", "Payment approvals", RT),
]

# Bank extension processes: (tower, L2, closest item in supplied taxonomy, suggested delivery model)
EXT_PROCESSES = [
    ("PCV", "Trade population and P&L production", "R2R: Account Reconciliation", "Hybrid: matching in shared service, sign-off retained"),
    ("PCV", "Independent price verification and valuation adjustments", "R2R: Account Reconciliation", "Retained (judgemental)"),
    ("PCV", "Fair value hierarchy and disclosure", "R2R: Financial Statement Preparation and consolidation", "Retained"),
    ("REG", "OSFI prudential returns", "R2R: Preparation for regulatory filings / Regulatory Filings", "Hybrid: data preparation shared, sign-off retained"),
    ("REG", "Capital, leverage and liquidity returns", "R2R: Regulatory Filings", "Retained (attested returns)"),
    ("REG", "Pillar 3 and regulatory disclosures", "R2R: Regulatory Filings; IR: Support for preparation of Materials", "Retained"),
    ("REG", "Deposit insurance and unclaimed balances", "R2R: Preparation for regulatory filings", "Hybrid"),
    ("REG", "US IHC and bank regulatory reports", "R2R: Preparation for regulatory filings / Regulatory Filings", "Hybrid"),
    ("REG", "Broker-dealer and swap dealer reporting", "R2R: Regulatory Filings", "Retained (entity finance)"),
    ("REG", "Trade and transaction reporting", "R2R: Preparation for regulatory filings", "Shared service (operations utility)"),
    ("REG", "Climate and sustainability returns", "R2R: Regulatory Filings; IR: Support for preparation of Materials", "Retained"),
    ("RDA", "Finance-risk reconciliation", "R2R: Account Reconciliation", "Hybrid"),
    ("RDA", "Credit risk and ECL data", "R2R: Account Reconciliation", "Retained (judgemental)"),
    ("RDA", "Market, liquidity and IRRBB data", "TRE: Process and oversee debt and investment transactions", "Hybrid"),
    ("RDA", "Operational risk loss data", "R2R: Account Reconciliation", "Retained"),
    ("RDA", "Data governance and quality", "R2R: Close Management (Period end checklist)", "Retained (data office)"),
    ("RDA", "ITGC and access", "TRE: Define internal controls and system security requirements", "Retained"),
    ("OPS", "Lending subledgers", "R2R: Account Reconciliation", "Shared service"),
    ("OPS", "Deposit subledgers", "R2R: Account Reconciliation", "Shared service"),
    ("OPS", "Cards and network settlement", "R2R: Bank Reconciliation", "Shared service"),
    ("OPS", "Payments and clearing", "TRE: Process and oversee electronic fund (EFTs) and wire transfers", "Shared service"),
    ("OPS", "Cash and branch operations", "TRE: Manage and reconcile cash positions", "Shared service"),
    ("OPS", "Capital markets operations", "TRE: Process and oversee debt and investment transactions", "Shared service"),
    ("WIS", "Wealth and brokerage client assets", "R2R: Account Reconciliation", "Shared service"),
    ("WIS", "Asset management and fee revenue", "R2R: Account Reconciliation", "Shared service"),
    ("WIS", "Insurance (IFRS 17)", "R2R: Financial Statement Preparation and consolidation", "Retained"),
]

# Taxonomy items that set policy or governance: no recurring reconciliation or variance analysis is expected.
POLICY_ONLY = {
    ("R2R", "Regulatory Filings"),
    ("FPA", "Develop and maintain budget policies"),
    ("TRE", "Establish and publish treasury policies"),
    ("TRE", "Develop credit policy"),
    ("TRE", "Develop, manage, monitor/audit and revise treasury procedures"),
    ("TRE", "Define internal controls and system security requirements"),
    ("TAX", "Strategic planning and business support"),
    ("TAX", "Policy and governance"),
}


def anchored_extensions(tower, l2):
    """Extension processes whose closest-taxonomy-item text names this taxonomy item."""
    hits = []
    for t, x, anchor, _ in EXT_PROCESSES:
        for part in re.split(r";", anchor):
            part = part.strip()
            if ":" not in part:
                continue
            at, items = part.split(":", 1)
            if at.strip() == tower and l2 in [i.strip() for i in items.split(" / ")]:
                hits.append(f"{t}: {x}")
    return hits


PROCESS_INDEX = {}
for t, l2, model in TAXONOMY:
    PROCESS_INDEX[(t, l2)] = (f"{t}: {l2}", model)
for t, l2, anchor, model in EXT_PROCESSES:
    PROCESS_INDEX[(t, l2)] = (anchor, f"Bank extension (suggested: {model})")

# ---------------------------------------------------------------------------
# 2. Code lists
# ---------------------------------------------------------------------------
REC_PATTERNS = {
    "BAL": ("Balance compare", "Compare A and B totals at the stated grain; break if outside tolerance.",
            "Nil for system-to-system; policy tolerance only for estimates"),
    "TXN": ("Transaction matching", "Match items 1:1, 1:N or N:M on keys and amounts; route unmatched items to an exception queue.",
            "Exact on key fields; amount tolerance per policy; aged items escalate"),
    "POS": ("Position matching", "Match quantity and value per instrument, account or location.",
            "Exact on quantity; value tolerance per price source"),
    "CTL": ("Control totals and completeness", "Compare record counts, hash and amount totals end to end.",
            "Nil: every record and amount accounted for"),
    "RF": ("Roll-forward", "Opening + movements = closing; each movement tied to a source.",
           "Nil unexplained residual"),
    "MAP": ("Reference and mapping completeness", "Every member mapped, no orphans or duplicates, mappings match approved rules.",
            "Nil: zero unmapped or orphan members"),
    "TIE": ("Report and disclosure tie-out", "Trace every reported figure to its source and recompute subtotals.",
            "Nil (rounding only)"),
    "RCALC": ("Independent recalculation", "Recompute the figure from inputs and compare to the system or posted result.",
              "Policy tolerance for rounding and methodology"),
    "ZERO": ("Net-to-zero", "Confirm a set of entries nets to zero (allocations, FTP, eliminations, clearing).",
             "Nil residual"),
}
VAR_PATTERNS = {
    "DRV": ("Driver decomposition", "Split the change into drivers (rate, volume, mix, price, FX, one-offs) and draft commentary.",
            "Explain movements above policy % and absolute thresholds"),
    "WALK": ("Walk or bridge", "Opening + driver steps = closing; the sum of drivers must equal the total change.",
             "Unexplained residual nil or below policy threshold"),
    "FLUX": ("Threshold flux review", "Period-over-period change by line; explanation required above thresholds.",
             "Policy-set % and absolute amount tied to materiality"),
    "FCST": ("Plan and forecast comparison", "Actual vs plan or forecast with forecast-accuracy tracking.",
             "Policy-set % and absolute amount; bias tracked over time"),
    "BKT": ("Backtest", "Model output vs realised outcome with statistical tests.",
            "Test thresholds per model standard or regulation"),
    "BENCH": ("External benchmark", "Compare with consensus, guidance or peer disclosures.",
              "Report all; flag misses beyond agreed range"),
    "ANOM": ("Anomaly and KPI monitoring", "Detect outliers, trend breaks and limit breaches; trigger review.",
             "Statistical outlier rules plus hard limits"),
    "EDIT": ("Regulatory edit review", "Run the regulator's validation and quality edits; explain each flagged movement before filing.",
             "As set by the regulator's edit checks"),
}
BASIS = {
    "REG": "Regulation or regulator guidance (source located, see Source IDs)",
    "STD": "Accounting standard (IFRS / IAS; US GAAP ASC for US entities)",
    "IND": "Industry practice for this bank profile (not confirmed for the named bank)",
}
# Added to the basis text of variance rows only.
BASIS_VAR_NOTE = {
    "REG": "On a variance row: the cited source requires that analysis",
    "STD": "On a variance row: the standard requires that movement or reconciliation in the disclosures",
}


def basis_text(code, variance=False):
    note = BASIS_VAR_NOTE.get(code) if variance else None
    return f"{BASIS[code]}. {note}" if note else BASIS[code]
PRIORITY = {
    "P1": "Key control: ICFR key or regulatory return input; reviewed by Controller or function head",
    "P2": "Material operational control; reviewed by team lead",
    "P3": "Housekeeping or efficiency control; reviewed by team lead",
}
REVIEWER = {
    "P1": "Controller or function head (independent of preparer)",
    "P2": "Team lead (independent of preparer)",
    "P3": "Team lead",
}

ICFR = "ICFR (NI 52-109 / SOX 404)"
CASCADE = "ATT-11, ATT-10, ATT-09 (to ATT-01, ATT-02, ATT-03, ATT-04, ATT-05; auditor evidence ATT-06)"

# ---------------------------------------------------------------------------
# 3. Reconciliation inventory
#    (tower, L2, category, name, side A, side B, grain, frequency, owner,
#     driver, basis, sources, pattern, priority, attestations or "")
# ---------------------------------------------------------------------------
RECONS = []


def rec(t, l2, cat, name, a, b, grain, freq, owner, driver, basis, src, pat, prio, att=""):
    RECONS.append(dict(tower=t, l2=l2, category=cat, name=name, side_a=a, side_b=b, grain=grain,
                       frequency=freq, owner=owner, driver=driver, basis=basis, sources=src,
                       pattern=pat, priority=prio, attestations=att))


SUB = "Subledger to GL"
BS = "Balance substantiation"
TX = "Transaction matching"
PS = "Position and holdings"
DC = "Interface and data completeness"
RM = "Reference and master data"
RFC = "Roll-forward"
TO = "Report and disclosure tie-out"
RR = "Regulatory return reconciliation"
ICE = "Intercompany and eliminations"
RC = "Recalculation"

SSR = "Shared Services R2R"
FR = "Financial Reporting (Corporate Controller)"
RGR = "Regulatory Reporting"
PC = "Product Control"
TREAS = "Corporate Treasury"
TOPS = "Treasury Operations"
BOPS = "Banking Operations"
CMOPS = "Capital Markets Operations"
TAXF = "Tax"
FPAF = "FP&A (Enterprise and Segment Finance)"
CDO = "Finance Data Office / CDO"

# --- Record to Report --------------------------------------------------------
rec("R2R", "Maintain Chart of Accounts", RM, "GL chart of accounts to consolidation and EPM account mapping",
    "ERP chart of accounts (active natural accounts)", "Consolidation and EPM account hierarchy", "Natural account",
    "Monthly and on change", FR, ICFR, "IND", "", "MAP", "P1", "ATT-12, ATT-10")
rec("R2R", "Maintain Chart of Accounts", RM, "GL account to regulatory return line mapping",
    "GL accounts with balances", "OSFI, Federal Reserve and FFIEC return line mappings", "Account x return line",
    "Quarterly and on change", RGR, "OSFI returns; FR Y-9C; FFIEC 031", "IND", "", "MAP", "P1", "ATT-44, ATT-15")
rec("R2R", "Maintain Chart of Accounts", RM, "Multi-GAAP account mapping: IFRS primary ledger to US GAAP and local GAAP ledgers",
    "IFRS primary ledger accounts", "US GAAP and local GAAP mapping and adjustment rules", "Account x ledger",
    "Quarterly and on change", FR, ICFR + "; US GAAP reports of US IHC and bank", "IND", "", "MAP", "P1", "ATT-12, ATT-10")
rec("R2R", "Maintain Chart of Accounts", RM, "Product code mapping: source-system products to GL product segment and profitability hierarchy",
    "Source-system product codes", "GL product segment and EPM product hierarchy", "Product code",
    "Monthly", CDO, "Segment and product profitability integrity", "IND", "", "MAP", "P2")
rec("R2R", "Creation of Chart of Accounts", RM, "New and changed GL accounts vs approved account requests",
    "Accounts created or changed in ERP", "Approved CoA change requests (definition, owner, mappings)", "Account",
    "Monthly", FR, ICFR, "IND", "", "MAP", "P2", "ATT-12")
rec("R2R", "Cost Center Creation and Modifications", RM, "Cost centre and transit to operating segment mapping",
    "ERP cost centres and branch transits", "EPM segment hierarchy (Canadian P&C, U.S. Banking, Wealth Management, Capital Markets, Corporate Services)",
    "Cost centre", "Monthly", FR, "IFRS 8 segment reporting", "STD", "S07; S10", "MAP", "P1")
rec("R2R", "Cost Center Creation and Modifications", RM, "Cost centre master vs HR organisation and approver hierarchy",
    "ERP cost centre master", "HR organisation structure and delegation-of-authority approvers", "Cost centre",
    "Monthly", SSR, ICFR, "IND", "", "MAP", "P2")
rec("R2R", "Intercompany recording/settlement and reconciliation", ICE, "Intercompany receivable and payable matching by entity pair",
    "Entity A intercompany receivable", "Entity B intercompany payable", "Entity pair x currency x IC account",
    "Monthly", SSR, "IFRS 10 consolidation; " + ICFR, "STD", "", "TXN", "P1", "ATT-42, " + CASCADE)
rec("R2R", "Intercompany recording/settlement and reconciliation", ICE, "Intercompany revenue and expense matching (service fees, recharges, guarantee fees)",
    "Entity A intercompany revenue", "Entity B intercompany expense", "Entity pair x charge type",
    "Monthly", SSR, "IFRS 10 consolidation; transfer pricing", "STD", "", "TXN", "P1", "ATT-42, " + CASCADE)
rec("R2R", "Intercompany recording/settlement and reconciliation", ICE, "Intercompany funding: loans, deposits and accrued interest between legal entities",
    "Lender entity funding subledger", "Borrower entity funding subledger", "Deal id x entity pair",
    "Monthly", SSR, "IFRS 10 consolidation", "STD", "", "TXN", "P1", "ATT-42, " + CASCADE)
rec("R2R", "Intercompany recording/settlement and reconciliation", ICE, "Intercompany derivatives (internal back-to-back trades between booking entities)",
    "Booking entity A internal trades", "Booking entity B mirror trades", "Internal trade id",
    "Daily and month-end", PC, "IFRS 10 consolidation; " + ICFR, "STD", "", "TXN", "P1", "ATT-42, " + CASCADE)
rec("R2R", "Intercompany recording/settlement and reconciliation", ICE, "Head office and foreign branch current accounts",
    "Head office books", "Branch books", "Branch x currency",
    "Monthly", SSR, ICFR, "IND", "", "TXN", "P1", "ATT-42, " + CASCADE)
rec("R2R", "Intercompany recording/settlement and reconciliation", ICE, "Investment in subsidiaries vs subsidiary equity (elimination basis)",
    "Parent investment accounts", "Subsidiary share capital and pre-acquisition equity", "Subsidiary",
    "Quarterly", FR, "IFRS 10 consolidation", "STD", "", "BAL", "P1")
rec("R2R", "Intercompany recording/settlement and reconciliation", ICE, "Elimination entries vs matched intercompany balances (residual differences)",
    "Matched intercompany balances", "Elimination journals in consolidation", "Entity pair x account",
    "Monthly", FR, "IFRS 10 consolidation; " + ICFR, "STD", "", "ZERO", "P1")
rec("R2R", "Intercompany recording/settlement and reconciliation", ICE, "Intercompany settlement: netting statement vs cash settled",
    "Intercompany netting statements", "Bank settlement records", "Settlement cycle x entity pair",
    "Monthly", SSR, ICFR, "IND", "", "TXN", "P2")
rec("R2R", "Related Party Disclosure", TO, "Related party register vs related party transactions and balances (IAS 24)",
    "Related party register (key management, directors, associates, joint ventures, pension plans)", "GL and subledger balances flagged related party",
    "Related party x account", "Quarterly", FR, "IAS 24", "STD", "", "MAP", "P1")
rec("R2R", "Related Party Disclosure", TO, "Loans and deposits of key management personnel and directors vs IAS 24 related party note",
    "Loan and deposit balances of customers flagged as key management or directors", "IAS 24 related party note (key management loans and deposits)", "Related party",
    "Annual", FR, "IAS 24; bank related-party rules", "IND", "", "TIE", "P2")
rec("R2R", "Exchange Rate Maintenance", RM, "FX rate table vs approved rate source (closing and average rates)",
    "Rates loaded in GL and consolidation", "Approved market rate source snapshot", "Currency x rate type x date",
    "Daily and month-end", SSR, "IAS 21", "STD", "", "RCALC", "P1")
rec("R2R", "Exchange Rate Maintenance", RM, "FX rate consistency across GL, subledgers, risk engines and EPM",
    "GL rate table", "Subledger, risk engine and EPM rate tables", "Currency x rate type x date",
    "Monthly", CDO, "IAS 21; BCBS 239 consistency", "IND", "", "BAL", "P2")
rec("R2R", "Exchange Rate Maintenance", RC, "FX revaluation of monetary items: system revaluation vs independent recalculation",
    "System revaluation postings", "Recomputed balance x rate change", "Entity x account x currency",
    "Monthly", SSR, "IAS 21", "STD", "", "RCALC", "P1")
rec("R2R", "Exchange Rate Maintenance", RFC, "Translation reserve (CTA) roll-forward vs net investment and net investment hedge results",
    "CTA balance by foreign operation", "Net assets x rate change plus net investment hedge results", "Foreign operation",
    "Quarterly", FR, "IAS 21; IFRS 9 hedge accounting", "STD", "", "RF", "P1")
rec("R2R", "Current Tax and Deferred Tax Entry", BS, "Tax provision journals vs tax provision workpapers",
    "Tax provision workpaper output", "GL current and deferred tax accounts", "Entity x tax account",
    "Quarterly", TAXF, "IAS 12", "STD", "", "BAL", "P1")
rec("R2R", "Reclass Entries", TX, "Reclass register vs posted reclass journals (e.g., overdrafts to loans, presentation reclasses)",
    "Reclass register", "Posted reclass journals", "Reclass id",
    "Monthly", SSR, ICFR, "IND", "", "TXN", "P2")
rec("R2R", "Manual Journal Entry", DC, "Manual journal population vs approval evidence (completeness of review)",
    "All manual journals posted", "Journal approval workflow log", "Journal id",
    "Monthly", SSR, ICFR, "IND", "", "CTL", "P1")
rec("R2R", "Manual Journal Entry", TX, "Auto-reversing and recurring entries: reversal completeness",
    "Journals flagged reversing", "Reversal journals next period", "Journal id",
    "Monthly", SSR, ICFR, "IND", "", "TXN", "P3")
rec("R2R", "Account Reconciliation", BS, "Balance sheet account substantiation (all accounts, risk-rated frequency)",
    "GL balance", "Substantiating support (subledger, statement, schedule)", "Entity x account x currency",
    "Monthly or quarterly by risk rating", "Account owners (Shared Services and BU Finance)", ICFR, "IND", "", "BAL", "P1",
    "ATT-12, " + CASCADE)
rec("R2R", "Account Reconciliation", BS, "Suspense, clearing and transit accounts: itemised and aged open items",
    "Suspense and clearing GL balances", "Itemised open-item listing", "Account x item",
    "Daily and month-end", BOPS + " / " + SSR, ICFR, "IND", "", "TXN", "P1")
rec("R2R", "Account Reconciliation", BS, "Inter-system clearing accounts: zero-balance verification",
    "Clearing account balance", "Expected zero after settlement", "Clearing account",
    "Daily", SSR, ICFR, "IND", "", "ZERO", "P2")
rec("R2R", "Account Reconciliation", SUB, "Subledger to GL control account reconciliation (all subledgers)",
    "Subledger trial balance", "GL control accounts", "Subledger x entity x account x currency",
    "Daily and month-end", SSR, ICFR, "IND", "", "BAL", "P1")
rec("R2R", "Account Reconciliation", BS, "Other assets and other liabilities schedules vs GL",
    "Supporting schedules", "GL balances", "Account",
    "Monthly", SSR, ICFR, "IND", "", "BAL", "P2")
rec("R2R", "Account Reconciliation", RFC, "Provisions register (legal, restructuring, remediation) vs GL (IAS 37)",
    "Provisions register with movements", "GL provision accounts", "Provision",
    "Quarterly", FR, "IAS 37", "STD", "", "RF", "P1")
rec("R2R", "Account Reconciliation", RFC, "Customer remediation programmes: provision vs payments and affected population",
    "Remediation provision", "Payments made and affected-customer population file", "Programme",
    "Monthly", FR, "IAS 37; conduct remediation", "IND", "", "RF", "P2")
rec("R2R", "Account Reconciliation", SUB, "Payroll register vs GL payroll expense and liabilities",
    "Payroll system register", "GL payroll accounts", "Pay cycle x entity",
    "Per pay cycle and month-end", "HR and Payroll Finance", ICFR, "IND", "", "BAL", "P2")
rec("R2R", "Account Reconciliation", RC, "Variable compensation accrual vs compensation plan models",
    "Bonus pool and incentive models", "GL variable compensation accrual", "Plan x segment",
    "Quarterly", "BU Finance and HR", ICFR, "IND", "", "RCALC", "P1")
rec("R2R", "Account Reconciliation", SUB, "Share-based compensation: plan administrator records vs GL (IFRS 2)",
    "Plan administrator records (options, RSU, PSU, DSU units)", "GL expense and liability", "Plan x grant",
    "Quarterly", FR, "IFRS 2", "STD", "", "BAL", "P2")
rec("R2R", "Account Reconciliation", SUB, "Pension and other post-employment benefits: actuarial report vs GL (IAS 19)",
    "Actuarial valuation (obligation, plan assets, cost)", "GL balances, cost and OCI remeasurement", "Plan",
    "Quarterly", FR, "IAS 19", "STD", "", "BAL", "P1")
rec("R2R", "Account Reconciliation", PS, "Pension plan assets: custodian statements vs plan asset values",
    "Custodian statements", "Plan asset values used by actuary and GL", "Plan x holding",
    "Quarterly", FR, "IAS 19", "STD", "", "BAL", "P2")
rec("R2R", "Bank Reconciliation", TX, "Operating bank accounts held at other banks vs GL cash",
    "External bank statements (MT940 / camt.053)", "GL cash accounts", "Bank account x transaction",
    "Daily and month-end", SSR, ICFR, "IND", "", "TXN", "P1")
rec("R2R", "Close Management (Period end checklist)", DC, "Close checklist completeness: tasks scheduled vs completed and signed off",
    "Close calendar", "Task completion and sign-off evidence", "Task",
    "Monthly", "Close Management Office", ICFR, "IND", "", "CTL", "P2")
rec("R2R", "Close Management (Period end checklist)", DC, "Subledger interface control totals (record count, hash and amount) per feed",
    "Source extract control totals", "GL or accounting hub loaded totals", "Feed x business date",
    "Daily", CDO + " / " + SSR, ICFR, "IND", "", "CTL", "P1")
rec("R2R", "Close Management (Period end checklist)", DC, "Interface rejects and suspended postings: rejected vs reprocessed",
    "Interface reject queue", "Reprocessed postings", "Rejected record",
    "Daily", SSR, ICFR, "IND", "", "TXN", "P1")
rec("R2R", "Close Management (Period end checklist)", DC, "Accounting hub event-to-journal completeness (every business event produces a balanced entry)",
    "Business event log from source systems", "Accounting hub journals", "Event id",
    "Daily", CDO, ICFR, "IND", "", "CTL", "P1")
rec("R2R", "Period Open/Close", DC, "Subledger period status vs GL period status (no postings to closed periods)",
    "Subledger accounting calendars", "GL calendar and period status", "Subledger x period",
    "Monthly", SSR, ICFR, "IND", "", "CTL", "P2")
rec("R2R", "TB Scrutiny & Finalization", DC, "Trial balance integrity: debits equal credits by entity, ledger and currency",
    "Trial balance", "Zero difference", "Entity x ledger x currency",
    "Daily and month-end", SSR, ICFR, "IND", "", "ZERO", "P1")
rec("R2R", "TB Scrutiny & Finalization", DC, "Finance data warehouse or reporting layer vs GL trial balance",
    "Data warehouse balances", "GL trial balance", "Entity x account x currency x period",
    "Daily and month-end", CDO, ICFR + "; BCBS 239", "IND", "", "BAL", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", DC, "Entity trial balance vs consolidation system load",
    "Entity GL trial balances", "Consolidation system input", "Entity x account x currency",
    "Monthly", FR, ICFR, "IND", "", "BAL", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", RC, "Consolidation proof: entities + eliminations + adjustments = consolidated trial balance",
    "Consolidation components (entity TBs, eliminations, adjustments)", "Consolidated trial balance", "Account",
    "Monthly", FR, ICFR, "IND", "", "ZERO", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", TX, "Top-side and consolidation adjustments register vs posted adjustments",
    "Adjustment register with approvals", "Consolidation journals", "Adjustment id",
    "Quarterly", FR, ICFR, "IND", "", "TXN", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", RC, "IFRS primary ledger vs US GAAP and local GAAP difference ledgers",
    "IFRS ledger balances", "GAAP ledger = IFRS + GAAP adjustments", "Entity x account",
    "Quarterly", FR, ICFR + "; US GAAP reporting of US IHC", "IND", "", "ZERO", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", TO, "Consolidated trial balance to primary financial statements",
    "Consolidated trial balance with statement mapping", "Balance sheet, income statement, OCI, changes in equity, cash flow", "Statement line",
    "Quarterly", FR, ICFR, "IND", "", "TIE", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", TO, "Financial statement notes vs primary statements and trial balance",
    "Note tables (loans, deposits, fair value, ECL, segments)", "Primary statements and trial balance", "Note table cell",
    "Quarterly", FR, ICFR, "IND", "", "TIE", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", RFC, "Cash flow statement: balance sheet movements and non-cash items vs cash flow lines (IAS 7)",
    "Balance sheet movements and non-cash items", "Cash flow statement lines", "Cash flow line",
    "Quarterly", FR, "IAS 7", "STD", "", "RF", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", RFC, "Changes in equity and AOCI roll-forward vs balance sheet equity accounts",
    "Equity and AOCI movements (FVOCI, CTA, cash flow hedges, own credit, pension remeasurement)", "Balance sheet equity accounts", "Equity component",
    "Quarterly", FR, "IAS 1; IFRS 9", "STD", "", "RF", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", RC, "EPS: earnings to common shareholders and weighted average shares vs share register",
    "Net income less preferred dividends and distributions", "Weighted average shares from transfer agent register", "Period",
    "Quarterly", FR, "IAS 33", "STD", "", "RCALC", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", TO, "Segment reporting: sum of operating segments and Corporate Services = consolidated (IFRS 8)",
    "Segment results", "Consolidated results", "Line item",
    "Quarterly", FR, "IFRS 8", "STD", "S07; S10", "BAL", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", ICE, "Taxable-equivalent basis gross-up in segments vs offset in Corporate Services (where segments report on a teb basis)",
    "Segment teb gross-up", "Corporate Services teb offset", "Segment x period",
    "Quarterly", FR, "Segment presentation", "IND", "", "ZERO", "P2")
rec("R2R", "Financial Statement Preparation and consolidation", TO, "Fair value of financial instruments not carried at fair value (disclosure) vs carrying amounts",
    "Fair value disclosure table", "Balance sheet carrying amounts", "Instrument class",
    "Quarterly", FR, "IFRS 7; IFRS 13", "STD", "", "TIE", "P2")
rec("R2R", "Financial Statement Preparation and consolidation", TO, "Pledged and encumbered assets disclosure vs collateral and pledging records",
    "Disclosure table", "Collateral management and pledging records", "Asset class",
    "Quarterly", FR, "IFRS 7", "STD", "", "TIE", "P2")
rec("R2R", "Financial Statement Preparation and consolidation", TO, "Commitments and contingent liabilities disclosure vs legal register and commitment systems",
    "Disclosure", "Legal matters register and commitment systems", "Item",
    "Quarterly", FR, "IAS 37; IFRS 7", "STD", "", "TIE", "P2")
rec("R2R", "Financial Statement Preparation and consolidation", TX, "Subsequent events: post-balance-sheet entries vs subsequent events log",
    "Post-period entries", "Subsequent events log", "Event",
    "Quarterly", FR, "IAS 10", "STD", "", "TXN", "P2")
rec("R2R", "Financial Statement Preparation and consolidation", SUB, "Associates and joint ventures: equity-method pickup vs investee financial information",
    "Equity-method entries", "Investee financial information", "Investee",
    "Quarterly", FR, "IAS 28", "STD", "", "BAL", "P2")
rec("R2R", "Statutory Audit Support", TX, "Audit differences (corrected and uncorrected) vs posted corrections",
    "Summary of audit differences", "Posted correcting entries", "Difference id",
    "Quarterly and annual", FR, "External audit", "IND", "", "TXN", "P2", "ATT-07")
rec("R2R", "Statutory Audit Support", TO, "Audit PBC schedules vs trial balance",
    "Prepared-by-client schedules", "Trial balance", "Schedule line",
    "Quarterly and annual", FR, "External audit", "IND", "", "TIE", "P2", "ATT-07")
rec("R2R", "Statutory Audit Support", TO, "Legal entity statutory financial statements vs group reporting packs",
    "Subsidiary statutory accounts", "Group reporting packs", "Entity x line",
    "Annual", "Legal Entity Controllers", "Statutory reporting", "IND", "", "TIE", "P2", "ATT-43")
rec("R2R", "Preparation for regulatory filings", DC, "Regulatory reporting data mart vs GL (regulatory consolidation scope)",
    "Regulatory data mart balances", "GL trial balance on regulatory scope", "Entity x account",
    "Monthly", RGR, "OSFI and US regulatory returns", "IND", "", "BAL", "P1", "ATT-44, ATT-15")
rec("R2R", "Interest Accrual on FD/Borrowings", RC, "Accrued interest payable on deposits and wholesale borrowings: system accrual vs GL and recalculation",
    "Deposit and funding system accruals", "GL accrued interest payable; recomputed balance x rate x days", "Product x entity",
    "Monthly", FR, ICFR, "IND", "", "RCALC", "P1")
rec("R2R", "Interest Accrual on FD/Borrowings", SUB, "Accrued interest receivable on loans and securities: subledger vs GL",
    "Loan and securities subledgers", "GL accrued interest receivable", "Product x entity",
    "Monthly", FR, ICFR, "IND", "", "BAL", "P1")
rec("R2R", "Effective Interest Rate (EIR) Calculations & Entry", RFC, "EIR deferred fees and costs (origination fees, broker commissions): amortisation schedule vs GL",
    "EIR engine schedules", "GL deferred fees and costs, interest income", "Product x cohort",
    "Monthly", FR, "IFRS 9", "STD", "", "RF", "P1")
rec("R2R", "Effective Interest Rate (EIR) Calculations & Entry", RC, "Premium and discount amortisation on securities held and debt issued vs GL",
    "Amortisation schedules", "GL interest income and expense", "Instrument",
    "Monthly", FR, "IFRS 9", "STD", "", "RCALC", "P2")

rec("R2R", "Current Tax and Deferred Tax Calculation", RC, "Current tax calculation: taxable income bridge from pre-tax book income and rate application, recomputed by entity",
    "Current tax computation in the tax provision", "Entity pre-tax book income, permanent and temporary differences, enacted rates", "Entity x jurisdiction",
    "Quarterly", TAXF, "IAS 12", "STD", "", "RCALC", "P1")

# --- Acquire to Retire -------------------------------------------------------
A2RF = "Shared Services A2R"
rec("A2R", "Fixed assets register maintenance", SUB, "Fixed asset register vs GL (cost, accumulated depreciation, net book value by class)",
    "Fixed asset register", "GL fixed asset accounts", "Asset class x entity",
    "Monthly", A2RF, "IAS 16; " + ICFR, "STD", "", "BAL", "P1")
rec("A2R", "Fixed assets register maintenance", PS, "Physical verification of tagged assets (branches, ATMs, data centres) vs register",
    "Physical count or scan", "Fixed asset register", "Asset tag",
    "Annual", A2RF, "Asset safeguarding", "IND", "", "POS", "P3")
rec("A2R", "Assets addition", BS, "Assets under construction vs project costs and capitalisation approvals",
    "Assets under construction balance", "Project costs and approvals", "Project",
    "Monthly", A2RF, "IAS 16; IAS 38", "STD", "", "BAL", "P2")
rec("A2R", "Assets addition", TX, "Invoices coded to capital vs asset additions (completeness of capitalisation)",
    "AP invoices coded to capital", "Asset additions", "Invoice x asset",
    "Monthly", A2RF, "IAS 16", "STD", "", "TXN", "P2")
rec("A2R", "Asset disposal", TX, "Disposal register vs GL derecognition and gain or loss",
    "Disposal register", "GL derecognition and gain/loss postings", "Asset",
    "Monthly", A2RF, "IAS 16", "STD", "", "TXN", "P2")
rec("A2R", "Asset disposal", BS, "Assets held for sale and foreclosed assets register vs GL",
    "Held-for-sale and foreclosed asset register", "GL balances", "Asset",
    "Quarterly", A2RF, "IFRS 5", "STD", "", "BAL", "P2")
rec("A2R", "Depreciation run", RC, "Depreciation run vs independent recalculation and GL posting",
    "Depreciation run output", "Recomputed depreciation; GL posting", "Asset class",
    "Monthly", A2RF, "IAS 16", "STD", "", "RCALC", "P2")
rec("A2R", "Intercompany and Intracompany Asset transfer", ICE, "Intercompany and intracompany asset transfers: sender vs receiver",
    "Sending entity transfer-out", "Receiving entity transfer-in", "Asset x entity pair",
    "Event-driven", A2RF, "IFRS 10 consolidation", "STD", "", "TXN", "P3")
rec("A2R", "Asset impairment", BS, "Impairment test results (goodwill, intangibles, premises, right-of-use assets) vs GL (IAS 36)",
    "Impairment test outputs", "GL impairment postings", "Cash-generating unit x asset",
    "Quarterly (indicators) and annual", FR, "IAS 36", "STD", "", "BAL", "P1")
rec("A2R", "Asset impairment", RFC, "Goodwill and acquired intangibles roll-forward (including FX) vs purchase price allocation and CGU allocation",
    "Purchase price allocation and CGU allocation", "GL goodwill and intangibles", "CGU x asset",
    "Quarterly", FR, "IFRS 3; IAS 36; IAS 38", "STD", "", "RF", "P1")
rec("A2R", "Fixed Asset reporting", RFC, "Premises and equipment note roll-forward vs register",
    "Fixed asset register movements", "Financial statement note", "Asset class",
    "Quarterly", FR, "IAS 16", "STD", "", "RF", "P2")
rec("A2R", "Lease Accounting (Capital and Operating)", SUB, "Lease system (right-of-use assets, lease liabilities, interest, depreciation) vs GL (IFRS 16)",
    "Lease system", "GL lease accounts", "Lease x entity",
    "Monthly", A2RF, "IFRS 16", "STD", "", "BAL", "P1")
rec("A2R", "Lease Accounting (Capital and Operating)", TX, "Lease payments in lease system vs AP rent payments",
    "Lease payment schedule", "AP payments", "Lease x payment",
    "Monthly", A2RF, "IFRS 16", "STD", "", "TXN", "P2")
rec("A2R", "Lease Accounting (Capital and Operating)", TX, "Lease modifications, renewals and terminations vs lease system",
    "Real estate lease events", "Lease system remeasurements", "Lease",
    "Monthly", A2RF, "IFRS 16", "STD", "", "TXN", "P2")
rec("A2R", "Lease Accounting (Capital and Operating)", SUB, "Lessor finance leases (equipment finance) lease receivables vs GL",
    "Lessor lease system", "GL lease receivables and income", "Lease contract",
    "Monthly", A2RF, "IFRS 16", "STD", "", "BAL", "P2")
rec("A2R", "Lease Accounting (Capital and Operating)", BS, "Lease restoration provisions vs lease portfolio",
    "Restoration provision schedule", "Active leases with restoration clauses", "Lease",
    "Annual", A2RF, "IAS 37; IAS 16", "STD", "", "BAL", "P3")
rec("A2R", "Project Accounting", SUB, "Project ledger vs GL (capex and opex split)",
    "Project ledger", "GL capex and opex accounts", "Project",
    "Monthly", A2RF, "IAS 16; IAS 38", "STD", "", "BAL", "P2")
rec("A2R", "Project Accounting", BS, "Capitalised software development costs vs project time and cost records (IAS 38)",
    "Capitalised development costs", "Time and cost records", "Project",
    "Monthly", A2RF, "IAS 38", "STD", "", "BAL", "P2")
rec("A2R", "FA policies", RM, "Useful lives and depreciation methods in system vs approved fixed asset policy",
    "Asset class settings in system", "Approved fixed asset policy", "Asset class",
    "Annual", FR, "IAS 16", "STD", "", "MAP", "P3")

# --- Source to Pay -----------------------------------------------------------
APF = "Shared Services AP / Procurement"
rec("S2P", "Accounts Payable period close", SUB, "AP subledger vs GL AP control account",
    "AP subledger", "GL AP control", "Entity x currency",
    "Monthly", APF, ICFR, "IND", "", "BAL", "P1")
rec("S2P", "Accounts Payable period close", TX, "Vendor statement reconciliation (key vendors) vs AP subledger",
    "Vendor statements", "AP open items", "Vendor x invoice",
    "Quarterly", APF, "AP accuracy", "IND", "", "TXN", "P3")
rec("S2P", "Accounts Payable period close", TX, "AP debit balances and unapplied vendor credits",
    "AP debit balances", "Vendor credits and refunds", "Vendor",
    "Monthly", APF, "AP accuracy", "IND", "", "TXN", "P3")
rec("S2P", "Accounts Payable period close", TX, "Stale-dated vendor cheques vs unclaimed property obligations",
    "Outstanding vendor cheques", "Unclaimed property schedules", "Cheque",
    "Quarterly", APF, "Unclaimed property laws", "IND", "", "TXN", "P3")
rec("S2P", "Create Supplier code", RM, "New vendors vs approved vendor requests and onboarding due diligence",
    "Vendors created", "Approved requests and due diligence records", "Vendor",
    "Monthly", APF, ICFR + "; third-party risk", "IND", "", "MAP", "P2")
rec("S2P", "Modify Supplier Master", TX, "Vendor bank account changes vs independent call-back verification log",
    "Vendor bank detail changes", "Call-back verification log", "Change request",
    "Weekly", APF, ICFR + "; payment fraud prevention", "IND", "", "TXN", "P1")
rec("S2P", "Modify Supplier Master", RM, "Duplicate vendor detection (name, tax id, bank account)",
    "Vendor master", "Vendor master (fuzzy self-match)", "Vendor",
    "Monthly", APF, "Duplicate payment prevention", "IND", "", "MAP", "P2")
rec("S2P", "Purchase Item creation and update", RM, "Purchase item and category master vs GL account and capex/opex mapping",
    "Item and purchasing category master", "GL account determination rules", "Item or category",
    "Quarterly and on change", APF, ICFR, "IND", "", "MAP", "P3")
rec("S2P", "Purchase request processing", DC, "Approved purchase requisitions vs delegation of authority limits",
    "Requisitions with approver and amount", "Delegation of authority matrix", "Requisition",
    "Monthly", APF, ICFR, "IND", "", "CTL", "P2")
rec("S2P", "Create RFI/RFP/RFQ", DC, "Spend above competitive-bid threshold vs sourcing events and approved exemptions",
    "Vendor spend above policy threshold", "Sourcing event log and exemption approvals", "Vendor x category",
    "Quarterly", APF, "Procurement policy", "IND", "", "CTL", "P3")
rec("S2P", "PO creation", TX, "Purchase orders issued vs approved requisitions (no PO without approval; after-the-fact POs flagged)",
    "Purchase orders", "Approved requisitions", "PO x requisition",
    "Monthly", APF, ICFR, "IND", "", "TXN", "P2")
rec("S2P", "Catalogue creation", RM, "Catalogue and item prices vs contracted prices",
    "Catalogue and item master", "Contract price schedules", "Item",
    "Quarterly", APF, "Spend control", "IND", "", "MAP", "P3")
rec("S2P", "Contract creation", RM, "Contract repository vs active purchase orders and committed spend",
    "Contract repository", "Open POs and spend", "Contract",
    "Quarterly", APF, "Spend control", "IND", "", "MAP", "P3")
rec("S2P", "PO Modification/Cancel/Close", BS, "Open purchase orders: aged and unused commitments for closure",
    "Open PO listing", "Receipts and invoices against POs", "PO",
    "Monthly", APF, "Commitment accuracy", "IND", "", "BAL", "P3")
rec("S2P", "Invoice receipt and capture", DC, "Invoices received (e-invoicing, scanning) vs invoices registered in AP",
    "Invoice intake log", "AP invoice register", "Invoice",
    "Daily", APF, ICFR, "IND", "", "CTL", "P2")
rec("S2P", "Invoice validation", TX, "Three-way match: purchase order vs goods or service receipt vs invoice",
    "PO and receipt", "Vendor invoice", "PO line x invoice line",
    "Daily", APF, ICFR, "IND", "", "TXN", "P1")
rec("S2P", "Invoice validation", TX, "Goods received / invoice received (GR/IR) clearing account",
    "Receipts not invoiced", "Invoices not received", "PO line",
    "Monthly", APF, ICFR, "IND", "", "TXN", "P2")
rec("S2P", "Payment processing", DC, "Payment proposal vs approved invoices vs bank payment file",
    "Approved invoices due", "Payment run file", "Payment run x invoice",
    "Per payment run", APF, ICFR, "IND", "", "CTL", "P1")
rec("S2P", "Payment processing", TX, "Bank payment file vs bank acknowledgements and rejects",
    "Payment file sent", "Bank acknowledgement and reject files", "Payment",
    "Per payment run", APF, ICFR, "IND", "", "TXN", "P1")
rec("S2P", "Payment processing", TX, "Outbound vendor payments vs bank statement clearing",
    "AP payments", "Bank statement debits", "Payment",
    "Daily", APF, ICFR, "IND", "", "TXN", "P1")
rec("S2P", "Payment processing", TX, "Issued cheques file (positive pay) vs cleared cheques",
    "Issued cheque file", "Cleared cheque file", "Cheque",
    "Daily", APF, "Cheque fraud prevention", "IND", "", "TXN", "P2")
rec("S2P", "Payment approvals", DC, "Payments released vs payment approval limits (delegation of authority)",
    "Released payments with approvers", "Delegation of authority limits", "Payment",
    "Per payment run", APF, ICFR, "IND", "", "CTL", "P1")
rec("S2P", "Expense reimbursement", SUB, "Employee expense claims system vs GL and reimbursements paid",
    "Expense system", "GL expense and reimbursement payments", "Claim",
    "Monthly", APF, ICFR, "IND", "", "BAL", "P2")
rec("S2P", "Expense reimbursement", TX, "Corporate card statements vs card clearing account and approved expense reports",
    "Card provider statements", "Card clearing account and approved reports", "Card transaction",
    "Monthly", APF, ICFR, "IND", "", "TXN", "P2")
rec("S2P", "Prepaid amortization", RFC, "Prepaid expense schedules vs GL",
    "Prepaid schedules", "GL prepaid accounts", "Prepaid item",
    "Monthly", APF, ICFR, "IND", "", "RF", "P2")
rec("S2P", "Month end accruals", BS, "Accrual schedules vs GL accrued liabilities",
    "Accrual schedules", "GL accrued liabilities", "Accrual",
    "Monthly", APF, ICFR, "IND", "", "BAL", "P1")
rec("S2P", "Month end accruals", TX, "Prior-month accruals vs subsequent invoices (reversal and true-up)",
    "Prior accruals", "Subsequent invoices", "Accrual x invoice",
    "Monthly", APF, ICFR, "IND", "", "TXN", "P2")
rec("S2P", "Returns", TX, "Returns and credit notes vs vendor credits applied",
    "Returns records", "Vendor credit notes", "Return",
    "Monthly", APF, "AP accuracy", "IND", "", "TXN", "P3")
rec("S2P", "Key Supplier Management", RC, "Critical and outsourced vendor invoices vs contracted rate cards and service levels",
    "Vendor invoices", "Contract rate cards and service credits", "Vendor x service",
    "Quarterly", APF, "Third-party risk; spend control", "IND", "", "RCALC", "P3")

# --- Financial Planning and Analysis ----------------------------------------
rec("FPA", "Develop standard report templates", RM, "Report templates: metric definitions vs approved metric dictionary",
    "Report template metric definitions", "Approved metric dictionary", "Metric",
    "Quarterly", FPAF, "Management reporting integrity", "IND", "", "MAP", "P3")
rec("FPA", "Create standardized performance metrics", RC, "KPI recalculation (NIM, efficiency ratio, ROE, operating leverage) vs source components",
    "Reported KPIs", "Recomputed KPIs from GL and balance data", "KPI x segment",
    "Monthly and quarterly", FPAF, "Management reporting; non-GAAP measures", "IND", "", "RCALC", "P2")
rec("FPA", "Create standardized performance metrics", BS, "Headcount and FTE: HR system vs EPM workforce data",
    "HR system headcount", "EPM workforce actuals", "Cost centre",
    "Monthly", FPAF, "Management reporting", "IND", "", "BAL", "P3")
rec("FPA", "Prepare Management Reports and Variance Analysis", BS, "Management reporting (EPM/MIS) actuals vs GL by segment, entity and line",
    "EPM and MIS actuals", "GL actuals", "Segment x entity x line",
    "Monthly", FPAF, "Management reporting", "IND", "", "BAL", "P1", "ATT-09")
rec("FPA", "Prepare Management Reports and Variance Analysis", RC, "Average balances in management reporting vs daily balances from source systems",
    "Reported average balances", "Daily source-system balances", "Product x segment",
    "Monthly", FPAF, "NIM and yield reporting", "IND", "", "RCALC", "P2")
rec("FPA", "Prepare Management Reports and Variance Analysis", ICE, "Cost allocations: allocated out = allocated in, by cycle (net to zero)",
    "Allocation senders", "Allocation receivers", "Allocation cycle",
    "Monthly", FPAF, "Segment reporting", "IND", "", "ZERO", "P1", "ATT-09")
rec("FPA", "Prepare Management Reports and Variance Analysis", BS, "Capex plan vs project and fixed asset system commitments",
    "Capex plan", "Project and fixed asset commitments", "Project",
    "Monthly", FPAF, "Budget control", "IND", "", "BAL", "P3")
rec("FPA", "Perform product profitability analysis", ICE, "Funds transfer pricing: charges and credits net to zero across segments with Treasury offset",
    "FTP charges and credits by segment", "Treasury FTP offset", "Segment x product",
    "Monthly", FPAF + " / " + TREAS, "Segment reporting; FTP policy", "IND", "", "ZERO", "P1", "ATT-09")
rec("FPA", "Perform product profitability analysis", RC, "FTP curves in FTP engine vs Treasury-approved transfer pricing curves",
    "FTP engine curves", "Approved transfer pricing curves", "Curve x tenor x date",
    "Monthly", TREAS, "FTP policy", "IND", "", "RCALC", "P2")
rec("FPA", "Perform product profitability analysis", BS, "Product profitability engine totals vs GL by segment and product",
    "Profitability engine", "GL by segment and product", "Segment x product",
    "Monthly", FPAF, "Management reporting", "IND", "", "BAL", "P2")
rec("FPA", "Perform product profitability analysis", ICE, "Allocated capital by segment (sum) vs total common equity and capital attribution model",
    "Segment allocated capital", "Total common equity", "Segment",
    "Quarterly", FPAF, "Segment return measures", "IND", "", "ZERO", "P2")
rec("FPA", "Perform customer profitability analysis", BS, "Customer profitability engine revenue and balances vs product systems",
    "Customer profitability engine", "Product system revenue and balances", "Customer x product",
    "Monthly", FPAF, "Management reporting", "IND", "", "BAL", "P2")
rec("FPA", "Support in Board of Directors (BoD) material preparation", TO, "Board and committee pack figures vs reported actuals and approved plan",
    "Board pack figures", "Reported actuals and approved plan", "Figure",
    "Quarterly", FPAF, "Board oversight", "IND", "", "TIE", "P2")
rec("FPA", "M&A acquisition support", BS, "Acquired entity opening balance sheet vs acquiree closing trial balance and purchase price allocation",
    "Acquiree closing trial balance", "Opening balances and PPA adjustments", "Account",
    "Event-driven", FPAF + " / " + FR, "IFRS 3", "STD", "", "BAL", "P1")
rec("FPA", "M&A acquisition support", DC, "System conversion (data migration): legacy vs target balances and record counts at cutover",
    "Legacy system balances and counts", "Target system balances and counts", "Product x account x customer",
    "Event-driven", CDO, ICFR, "IND", "", "CTL", "P1")
rec("FPA", "Prepare and review periodic plans/forecasts", BS, "Plan and forecast in EPM vs submitted business plans vs board-approved plan",
    "Business plan submissions", "EPM plan version and board-approved plan", "Segment x line",
    "Annual and quarterly", FPAF, "Planning governance", "IND", "", "BAL", "P2")
rec("FPA", "Assess and develop reporting requirements", RM, "Management reporting inventory vs reporting requirements catalogue",
    "Report inventory", "Requirements catalogue (owner, definition, frequency)", "Report",
    "Annual", FPAF, "Reporting governance", "IND", "", "MAP", "P3")

# --- Treasury ---------------------------------------------------------------
rec("TRE", "Manage and reconcile cash positions", TX, "Bank of Canada settlement account (Lynx) statement vs GL",
    "Bank of Canada settlement account statement", "GL settlement account", "Entry",
    "Daily", TOPS, ICFR + "; payment system rules", "IND", "", "TXN", "P1")
rec("TRE", "Manage and reconcile cash positions", TX, "Federal Reserve master account (US bank) statement vs GL",
    "Federal Reserve account statement", "GL settlement account", "Entry",
    "Daily", TOPS, ICFR, "IND", "", "TXN", "P1")
rec("TRE", "Manage and reconcile cash positions", BS, "Daily cash position report vs settlement and nostro balances",
    "Treasury cash position", "Settlement and nostro balances", "Currency x account",
    "Daily", TOPS, "Liquidity management", "IND", "", "BAL", "P1")
rec("TRE", "Manage cash equivalents", TX, "Money market placements and deposits with banks: treasury system vs confirmations vs GL",
    "Treasury system deals", "Counterparty confirmations and GL", "Deal",
    "Daily and month-end", TOPS, ICFR, "IND", "", "TXN", "P1")
rec("TRE", "Manage cash equivalents", BS, "Deposits with central banks vs central bank statements",
    "GL central bank deposits", "Central bank statements", "Account",
    "Daily", TOPS, ICFR, "IND", "", "BAL", "P2")
rec("TRE", "Process and oversee electronic fund (EFTs) and wire transfers", TX, "Treasury-initiated wires (funding, settlements) vs payment system vs bank confirmations",
    "Treasury payment instructions", "Payment system and confirmations", "Payment",
    "Daily", TOPS, ICFR, "IND", "", "TXN", "P1")
rec("TRE", "Process and oversee debt and investment transactions", PS, "Liquidity portfolio securities: treasury system vs custodian and depository holdings",
    "Treasury system positions", "Custodian and depository holdings", "Security x account",
    "Daily", TOPS, ICFR, "IND", "", "POS", "P1")
rec("TRE", "Process and oversee debt and investment transactions", SUB, "Investment securities: treasury subledger vs GL (amortised cost, FVOCI, accrued interest, AOCI)",
    "Treasury subledger", "GL", "Portfolio x classification",
    "Monthly", TREAS, "IFRS 9", "STD", "", "BAL", "P1")
rec("TRE", "Process and oversee debt and investment transactions", BS, "Wholesale funding register vs trustee and paying agent records vs GL",
    "Funding register (deposit notes, senior and bail-in debt, covered bonds, subordinated debt)", "Trustee and paying agent records; GL", "Instrument",
    "Monthly", TREAS, ICFR, "IND", "", "BAL", "P1")
rec("TRE", "Process and oversee debt and investment transactions", RM, "Bail-in and TLAC-eligible instruments register vs issuance terms and TLAC return",
    "Eligible instrument register", "Issuance documents and TLAC return", "Instrument",
    "Quarterly", TREAS, "OSFI TLAC requirements", "IND", "", "MAP", "P1", "ATT-44")
rec("TRE", "Process and oversee debt and investment transactions", TO, "Covered bond programme: cover pool vs mortgage system; coverage test inputs vs GL; investor report vs pool data",
    "Cover pool loan data", "Mortgage system, GL and investor report", "Loan x pool",
    "Monthly", TREAS, "Covered bond programme terms", "IND", "", "TIE", "P1")
rec("TRE", "Process and oversee debt and investment transactions", BS, "Mortgage securitisation (NHA MBS, Canada Mortgage Bonds) vs mortgage system and GL",
    "Pool and participation records", "Mortgage system and GL (derecognition assessment)", "Pool",
    "Monthly", TREAS, "IFRS 9 derecognition", "STD", "", "BAL", "P1")
rec("TRE", "Process and oversee debt and investment transactions", BS, "Credit card securitisation trust receivables vs card system and trust reports",
    "Trust reports", "Card system receivables and GL", "Trust series",
    "Monthly", TREAS, "IFRS 10; IFRS 9", "STD", "", "BAL", "P2")
rec("TRE", "Process and oversee debt and investment transactions", PS, "Repo and reverse repo: repo system vs tri-party agent statements vs GL",
    "Repo system", "Tri-party agent statements and GL", "Trade x collateral",
    "Daily", TOPS, ICFR, "IND", "", "POS", "P1")
rec("TRE", "Process and oversee debt and investment transactions", PS, "Collateral pledged and received vs collateral management system vs encumbrance records",
    "Collateral management system", "Custody records and encumbrance register", "Collateral item",
    "Daily", TOPS, "Liquidity and encumbrance reporting", "IND", "", "POS", "P1")
rec("TRE", "Process and oversee debt and investment transactions", PS, "Central bank facility collateral: pledged vs eligible inventory",
    "Pledged collateral at central banks", "Eligible collateral inventory", "Collateral item",
    "Weekly", TOPS, "Contingency funding", "IND", "", "POS", "P2")
rec("TRE", "Process and oversee debt and investment transactions", RFC, "Share capital roll-forward (common and preferred) vs transfer agent register",
    "Transfer agent register", "GL share capital", "Share class",
    "Quarterly", TREAS + " / " + FR, "IAS 32; " + ICFR, "STD", "", "RF", "P1")
rec("TRE", "Process and oversee debt and investment transactions", BS, "Other equity instruments (preferred shares, limited recourse capital notes) vs trustee and agent records",
    "Trustee and agent records", "GL equity instruments", "Instrument",
    "Quarterly", TREAS, "IAS 32", "STD", "", "BAL", "P1")
rec("TRE", "Process and oversee debt and investment transactions", TX, "Dividends declared vs paid by transfer agent and DRIP share issuance",
    "Declared dividends", "Transfer agent payments and DRIP issuance", "Dividend record date",
    "Quarterly", TREAS, ICFR, "IND", "", "TXN", "P1")
rec("TRE", "Process and oversee debt and investment transactions", TX, "Share buybacks executed vs shares cancelled and equity reduction",
    "Buyback trade confirmations", "Shares cancelled and GL equity", "Trade date",
    "Monthly", TREAS, "IAS 32", "STD", "", "TXN", "P2")
rec("TRE", "Process and oversee debt and investment transactions", PS, "Own shares held (treasury shares) vs equity deduction",
    "Own-share positions", "GL treasury share deduction", "Share class",
    "Monthly", TREAS, "IAS 32", "STD", "", "POS", "P2")
rec("TRE", "Process and oversee debt and investment transactions", RM, "Hedge designation register vs derivative inventory (instruments exist, notionals fit hedge relationships)",
    "Hedge designation register", "Derivative inventory", "Hedge relationship x derivative",
    "Monthly", TREAS, "IFRS 9 / IAS 39 hedge accounting", "STD", "", "MAP", "P1")
rec("TRE", "Process and oversee debt and investment transactions", BS, "Hedge effectiveness results vs GL ineffectiveness and cash flow hedge reserve",
    "Hedge effectiveness engine", "GL ineffectiveness and hedge reserves", "Hedge relationship",
    "Monthly", TREAS, "IFRS 9 / IAS 39 hedge accounting", "STD", "", "BAL", "P1")
rec("TRE", "Process and oversee foreign currency transactions", TX, "Treasury FX deals vs confirmations vs settlement (including CLS)",
    "Treasury FX deals", "Confirmations and settlement records", "Deal",
    "Daily", TOPS, ICFR, "IND", "", "TXN", "P1")
rec("TRE", "Process and oversee foreign currency transactions", BS, "Structural FX position (net investment in foreign operations) vs hedging position",
    "Net investment by currency", "Hedging instruments and Treasury FX report", "Currency",
    "Monthly", TREAS, "IAS 21; capital ratio FX sensitivity", "IND", "", "BAL", "P1")
rec("TRE", "Establish Investment policy", RM, "Investment portfolio holdings vs investment policy eligibility and limits",
    "Portfolio holdings", "Investment policy eligibility and limits", "Holding",
    "Monthly", TREAS, "Investment policy", "IND", "", "MAP", "P2")

# --- Tax --------------------------------------------------------------------
TWP = "Development and maintenance of well organized and adequate tax work papers supporting the tax reporting packages"
rec("TAX", TWP, TO, "Book-to-tax adjustments (T2 Schedule 1; US Schedule M-3) vs GL",
    "Tax adjustment schedules", "GL accounts", "Entity x adjustment",
    "Quarterly and annual", TAXF, "Income Tax Act; Internal Revenue Code", "IND", "", "TIE", "P1")
rec("TAX", TWP, TO, "Entity tax reporting packages vs entity trial balances",
    "Tax reporting packages", "Entity trial balances", "Entity",
    "Quarterly", TAXF, "IAS 12", "STD", "", "TIE", "P2")
rec("TAX", TWP, RC, "Statutory-to-effective tax rate reconciliation (IAS 12 note)",
    "Statutory rate x pre-tax income", "Reported tax expense", "Reconciling item",
    "Quarterly", TAXF, "IAS 12", "STD", "", "RCALC", "P1")
rec("TAX", TWP, TO, "GST/HST/QST returns vs GL (output tax, self-assessment, special attribution method)",
    "Indirect tax returns", "GL tax accounts", "Return period x tax type",
    "Monthly and annual", TAXF, "Excise Tax Act; Quebec sales tax law", "IND", "", "TIE", "P2", "ATT-35")
rec("TAX", TWP, TO, "US sales and use and state franchise taxes vs GL",
    "US indirect and state returns", "GL tax accounts", "Jurisdiction x period",
    "Quarterly", TAXF, "US state tax law", "IND", "", "TIE", "P3", "ATT-35")
rec("TAX", TWP, TX, "Non-resident withholding tax withheld vs remitted vs slips (Part XIII; US chapters 3 and 4)",
    "Withholding in payment systems", "Remittances and NR4 / 1042-S slips", "Payee x payment type",
    "Monthly and annual", TAXF, "Income Tax Act Part XIII; Internal Revenue Code", "IND", "", "TXN", "P2", "ATT-35")
rec("TAX", TWP, TO, "Client tax slips (T5, T3, T5008; 1099 series) vs income and proceeds in source systems",
    "Tax slips issued", "Interest, dividends and proceeds in source systems", "Client account",
    "Annual", TAXF, "Information reporting rules", "IND", "", "TIE", "P2", "ATT-35")
rec("TAX", TWP, DC, "FATCA and CRS reportable accounts identified vs information returns filed",
    "Reportable accounts from due diligence", "Part XVIII / XIX returns filed", "Account",
    "Annual", TAXF, "Income Tax Act Parts XVIII and XIX", "IND", "", "CTL", "P2", "ATT-37")
rec("TAX", TWP, SUB, "Payroll taxes and withholdings vs payroll register, remittances and year-end slips",
    "Payroll register", "Remittances and T4 / W-2", "Pay cycle x jurisdiction",
    "Per pay cycle and annual", "HR and Payroll Finance / Tax", "Payroll tax law", "IND", "", "BAL", "P2", "ATT-35")
rec("TAX", "Calculation of deferred taxes on an annual basis", RFC, "Deferred tax roll-forward by temporary difference (P&L, OCI, equity) vs tax basis balance sheet",
    "Tax basis balance sheet", "GL deferred tax balances", "Temporary difference x entity",
    "Quarterly", TAXF, "IAS 12", "STD", "", "RF", "P1")
rec("TAX", "Reconciliation of direct tax accounts", BS, "Current tax payable and receivable vs computed liability and instalments paid",
    "Tax computation and instalments", "GL current tax accounts", "Entity x jurisdiction x year",
    "Quarterly", TAXF, "IAS 12", "STD", "", "BAL", "P1")
rec("TAX", "Reconciliation of direct tax accounts", TX, "Tax instalments and payments vs tax authority statements of account",
    "Payments made", "CRA, IRS, state and provincial statements", "Payment",
    "Quarterly", TAXF, "Tax administration", "IND", "", "TXN", "P2")
rec("TAX", "Reconciliation of direct tax accounts", RC, "Part VI tax (capital tax on financial institutions) vs taxable capital per financial statements",
    "Part VI computation", "Taxable capital from financial statements", "Entity",
    "Annual", TAXF, "Income Tax Act Part VI", "IND", "", "RCALC", "P2")
rec("TAX", "Preparation of annual provision to return reconciliation", RC, "Provision-to-return true-up by item",
    "Year-end tax provision", "Filed tax returns", "Entity x item",
    "Annual", TAXF, "IAS 12", "STD", "", "RCALC", "P1", "ATT-35")
rec("TAX", "Assess tax risks and reserves for financial reporting", BS, "Uncertain tax positions register vs tax reserves (IFRIC 23)",
    "Uncertain positions register", "GL tax reserves", "Position",
    "Quarterly", TAXF, "IFRIC 23", "STD", "", "BAL", "P1")
rec("TAX", "Tax planning data support and analytics", TO, "Pillar Two GloBE effective tax rate data by jurisdiction vs financial statements and CbCR",
    "GloBE data by constituent entity", "Financial statements and country-by-country report", "Jurisdiction",
    "Annual, with quarterly estimates", TAXF, "Global Minimum Tax Act (Pillar Two)", "REG", "S20", "TIE", "P1", "ATT-36")
rec("TAX", "Tax planning data support and analytics", RC, "Top-up tax accrual vs GloBE computation",
    "GloBE top-up tax computation", "GL top-up tax accrual", "Jurisdiction",
    "Quarterly", TAXF, "Global Minimum Tax Act; IAS 12", "REG", "S20", "RCALC", "P1", "ATT-36")
rec("TAX", "Tax planning data support and analytics", TO, "Country-by-country report data vs consolidated financial statements by jurisdiction",
    "CbC report", "Consolidated financial data by jurisdiction", "Jurisdiction",
    "Annual", TAXF, "Income Tax Act CbCR rules", "IND", "", "TIE", "P2", "ATT-35")
rec("TAX", "Monitor intercompany transactions and financial results", RC, "Intercompany charges vs transfer pricing policy and agreements",
    "Intercompany charges", "Transfer pricing policy and agreements", "Entity pair x service",
    "Quarterly", TAXF, "Transfer pricing rules", "IND", "", "RCALC", "P2")
rec("TAX", "Review and maintain intercompany legal agreements", RM, "Intercompany agreements register vs active intercompany flows",
    "Agreements register", "Intercompany flows in GL", "Entity pair x flow",
    "Annual", TAXF, "Transfer pricing documentation", "IND", "", "MAP", "P3")
rec("TAX", "Maintain internal controls and SoX documentation", RM, "Tax controls inventory vs SOX key tax controls tested",
    "Tax control inventory", "SOX testing results", "Control",
    "Annual", TAXF, ICFR, "IND", "", "MAP", "P3", "ATT-10")

# --- Investor Relations ------------------------------------------------------
IRF = "Investor Relations / Financial Reporting"
rec("IR", "Support for preparation of Materials", TO, "Earnings release, investor presentation and supplementary financial information vs financial statements, MD&A and TB",
    "Earnings materials", "Financial statements, MD&A and trial balance", "Figure",
    "Quarterly", IRF, "Continuous disclosure; " + ICFR, "IND", "", "TIE", "P1", "ATT-08, ATT-13")
rec("IR", "Support for preparation of Materials", RC, "Non-GAAP and other financial measures: adjusted vs reported reconciliation (adjusting items)",
    "Adjusted measures and adjusting items", "Most directly comparable IFRS measures", "Measure x period",
    "Quarterly", IRF, "NI 52-112", "REG", "S14", "RCALC", "P1", "ATT-14, ATT-08")
rec("IR", "Support for preparation of Materials", TO, "Cross-document consistency: annual report, 40-F and AIF, Pillar 3 report and supplementary packs",
    "Each disclosure document", "Same figure in other documents", "Figure",
    "Quarterly and annual", IRF, "Continuous disclosure", "IND", "", "TIE", "P2", "ATT-08")
rec("IR", "Support for preparation of Materials", TO, "Investor data files (historical financial data, Excel packs) vs published PDFs",
    "Investor data files", "Published documents", "Figure",
    "Quarterly", IRF, "Disclosure accuracy", "IND", "", "TIE", "P3")
rec("IR", "Support for preparation of Materials", TO, "Sustainability and climate report metrics vs source data (operational GHG, financed emissions)",
    "Sustainability report metrics", "Facilities, loan book and emissions data", "Metric",
    "Annual", "Sustainability Finance", "Climate disclosure (OSFI B-15)", "IND", "S05; S24", "TIE", "P2", "ATT-23")
rec("IR", "Support for managing Shareholder inquiries", BS, "Shares outstanding in disclosures vs transfer agent register",
    "Disclosed shares outstanding", "Transfer agent register", "Share class",
    "Quarterly", IRF, "Continuous disclosure", "IND", "", "BAL", "P2")
rec("IR", "Setting up and managing analyst calls", TO, "Analyst call script and Q&A figures vs earnings materials",
    "Call script and Q&A pack", "Earnings materials", "Figure",
    "Quarterly", IRF, "Disclosure consistency", "IND", "", "TIE", "P3")

# --- Product Control and Valuation -------------------------------------------
TPL = "Trade population and P&L production"
IPV = "Independent price verification and valuation adjustments"
FVH = "Fair value hierarchy and disclosure"
rec("PCV", TPL, DC, "Trade population: front-office systems vs risk and valuation systems vs subledger",
    "Front-office trade population", "Risk, valuation and subledger populations", "Trade id",
    "Daily", PC, ICFR, "IND", "", "CTL", "P1")
rec("PCV", TPL, SUB, "Trading subledger vs GL (fair value, accrued interest, realised P&L)",
    "Trading subledger", "GL", "Desk x book x account",
    "Daily and month-end", PC, ICFR, "IND", "", "BAL", "P1")
rec("PCV", TPL, BS, "Official daily P&L (month cumulative) vs GL trading revenue",
    "Official P&L", "GL trading revenue", "Desk x month",
    "Monthly", PC, ICFR, "IND", "", "BAL", "P1")
rec("PCV", TPL, TX, "Investment banking fees: deal register vs revenue recognised and syndicate settlements",
    "Deal register", "Revenue recognised (IFRS 15) and syndicate settlement", "Deal",
    "Monthly", PC, "IFRS 15", "STD", "", "TXN", "P2")
rec("PCV", TPL, SUB, "Structured notes issued: valuation system vs GL (host and embedded derivative or fair value option)",
    "Valuation system", "GL", "Note",
    "Monthly", PC, "IFRS 9", "STD", "", "BAL", "P1")
rec("PCV", IPV, TX, "Independent price verification adjustments approved vs posted",
    "Approved IPV adjustments", "GL postings", "Desk x adjustment",
    "Monthly", PC, "IFRS 13; " + ICFR, "STD", "", "TXN", "P1")
rec("PCV", IPV, BS, "Valuation adjustments (CVA, DVA, FVA, bid-offer, model and liquidity reserves): calculation vs GL",
    "Valuation adjustment engines", "GL reserve accounts", "Adjustment type x desk",
    "Monthly", PC, "IFRS 13", "STD", "", "BAL", "P1")
rec("PCV", IPV, RM, "End-of-day market data (curves, rates, volatility surfaces) vs approved golden source",
    "Valuation system market data", "Approved golden source snapshot", "Market data point",
    "Daily", PC, "IFRS 13; BCBS 239", "IND", "", "MAP", "P1")
rec("PCV", IPV, RM, "Security master (terms and identifiers) vs external reference data vendors",
    "Internal security master", "Vendor reference data", "Security",
    "Daily", CMOPS, "Data accuracy", "IND", "", "MAP", "P2")
rec("PCV", IPV, RFC, "Day-1 P&L deferral register (unobservable inputs) vs GL amortisation",
    "Day-1 deferral register", "GL deferred P&L", "Trade",
    "Monthly", PC, "IFRS 9", "STD", "", "RF", "P2")
rec("PCV", IPV, RC, "Own credit on fair value option liabilities: calculation vs OCI posting",
    "Own credit calculation", "GL OCI", "Instrument",
    "Monthly", PC, "IFRS 9", "STD", "", "RCALC", "P2")
rec("PCV", IPV, BS, "Merchant banking and private equity investments at fair value vs investee and fund statements",
    "Valuation records", "Investee and fund statements", "Investment",
    "Quarterly", PC, "IFRS 13", "STD", "", "BAL", "P2")
rec("PCV", FVH, TO, "Fair value hierarchy: Level 1, 2, 3 classification vs fair value note",
    "Instrument-level classification", "Fair value hierarchy note", "Instrument class x level",
    "Quarterly", PC + " / " + FR, "IFRS 13", "STD", "", "TIE", "P1")
rec("PCV", FVH, RFC, "Level 3 roll-forward (purchases, sales, transfers, gains and losses) vs GL",
    "Level 3 movements", "GL and Level 3 note", "Instrument class",
    "Quarterly", PC, "IFRS 13", "STD", "", "RF", "P1")

# --- Regulatory Reporting, Capital and Liquidity ----------------------------
OPR = "OSFI prudential returns"
CLL = "Capital, leverage and liquidity returns"
P3D = "Pillar 3 and regulatory disclosures"
DIU = "Deposit insurance and unclaimed balances"
USR = "US IHC and bank regulatory reports"
BDR = "Broker-dealer and swap dealer reporting"
TRR = "Trade and transaction reporting"
CLM = "Climate and sustainability returns"
OSFI_ATT = "ATT-15, ATT-16, ATT-17, ATT-44"
rec("REG", OPR, RR, "M4 balance sheet return vs consolidated GL balance sheet",
    "M4 return", "GL balance sheet", "Return line", "Monthly", RGR, "OSFI M4 return", "REG", "S03", "TIE", "P1", "ATT-18, ATT-44")
rec("REG", OPR, RR, "P3 income statement return vs consolidated GL income statement",
    "P3 return", "GL income statement", "Return line", "Quarterly", RGR, "OSFI P3 return", "REG", "S03", "TIE", "P1", "ATT-18, ATT-44")
rec("REG", OPR, RR, "K4 deposit liabilities return vs deposit systems and GL",
    "K4 return", "Deposit systems and GL", "Return line", "Monthly", RGR, "OSFI K4 return", "REG", "S03", "TIE", "P2", "ATT-18, ATT-44")
rec("REG", OPR, RR, "Cross-return consistency (same items across M4, P3, BCAR, leverage and liquidity returns)",
    "Each return", "Same item in other returns", "Common data item", "Monthly and quarterly", RGR,
    "OSFI returns", "IND", "", "TIE", "P1", "ATT-18, ATT-44")
rec("REG", OPR, DC, "Return validation edits passed vs exceptions explained before filing",
    "Validation results in filing system", "Explanations log", "Edit rule", "Each filing", RGR,
    "OSFI returns", "IND", "S03", "CTL", "P2", "ATT-44")
rec("REG", OPR, RR, "Large exposures return vs credit exposure systems and connected groups",
    "Large exposures return", "Credit exposure systems", "Counterparty group", "Quarterly", RGR,
    "OSFI large exposure limits", "IND", "", "BAL", "P2", "ATT-44")
rec("REG", OPR, RR, "Interest rate risk return vs ALM positions and GL",
    "IRRBB return", "ALM positions and GL", "Product x repricing bucket", "Quarterly", RGR + " / " + TREAS,
    "OSFI interest rate risk returns", "IND", "", "TIE", "P2", "ATT-44")
rec("REG", CLL, RR, "BCAR capital components (CET1, AT1, Tier 2, deductions) vs balance sheet",
    "BCAR capital schedule", "Equity, AOCI, goodwill and intangibles, deferred tax assets, capital instruments", "Capital line",
    "Quarterly", RGR, "OSFI BCAR; assurance guideline", "REG", "S01; S02", "TIE", "P1", OSFI_ATT)
rec("REG", CLL, RR, "BCAR credit risk exposures (IRB and standardised) vs GL carrying amounts",
    "BCAR exposures by asset class", "GL carrying amounts", "Asset class x approach",
    "Quarterly", RGR, "OSFI BCAR; assurance guideline", "REG", "S01; S02", "BAL", "P1", OSFI_ATT)
rec("REG", CLL, RR, "Market risk capital inputs (standardised; internal models where approved) vs trading book positions",
    "Market risk engine inputs", "Product Control trading book", "Desk x position",
    "Quarterly", RGR, "OSFI CAR Chapter 9; assurance guideline", "REG", "S01; S06", "BAL", "P1", OSFI_ATT)
rec("REG", CLL, RR, "Operational risk capital: business indicator components vs income statement; internal loss data vs GL loss accounts",
    "Business indicator components and loss data", "Income statement and GL operational loss accounts", "Component x year",
    "Quarterly", RGR, "OSFI CAR operational risk", "IND", "", "TIE", "P1", OSFI_ATT)
rec("REG", CLL, RR, "CVA risk capital inputs vs derivative exposures and netting sets",
    "CVA capital inputs", "Derivative exposures", "Netting set",
    "Quarterly", RGR, "OSFI CAR CVA chapter", "REG", "S06", "BAL", "P2", OSFI_ATT)
rec("REG", CLL, RR, "Leverage Requirements Return: accounting assets vs leverage exposure measure",
    "Leverage return", "Balance sheet assets and off-balance-sheet items", "Exposure line",
    "Quarterly", RGR, "OSFI leverage requirements; assurance guideline", "REG", "S01; S02", "TIE", "P1", OSFI_ATT)
rec("REG", CLL, RR, "LCR return: HQLA and cash flow buckets vs balance sheet and liquid asset inventory",
    "LCR return", "Balance sheet and Treasury liquid asset inventory", "Return line",
    "Monthly", RGR + " / " + TREAS, "OSFI LAR; assurance guideline (quarter-end attestation)", "REG", "S01; S02", "TIE", "P1", OSFI_ATT)
rec("REG", CLL, RR, "NSFR return: available and required stable funding vs balance sheet",
    "NSFR return", "Balance sheet", "Return line",
    "Quarterly", RGR + " / " + TREAS, "OSFI LAR; assurance guideline", "REG", "S01; S02", "TIE", "P1", OSFI_ATT)
rec("REG", CLL, RR, "NCCF return: cash flow maturity buckets vs balance sheet",
    "NCCF return", "Balance sheet and contractual cash flows", "Maturity bucket",
    "Monthly", RGR + " / " + TREAS, "OSFI LAR; assurance guideline", "REG", "S01; S02", "TIE", "P1", OSFI_ATT)
rec("REG", CLL, RM, "Regulatory vs accounting consolidation scope (entities in and out, e.g., insurance subsidiaries)",
    "Regulatory consolidation perimeter", "Accounting consolidation perimeter", "Legal entity",
    "Quarterly", RGR, "OSFI capital rules", "IND", "", "MAP", "P1", OSFI_ATT)
rec("REG", CLL, RR, "TLAC return: eligible instruments and ratio components vs funding register and BCAR",
    "TLAC return", "Funding register and BCAR", "Instrument x component",
    "Quarterly", RGR + " / " + TREAS, "OSFI TLAC requirements", "IND", "", "TIE", "P1", "ATT-44")
rec("REG", P3D, TO, "Pillar 3 report vs filed BCAR, leverage, LCR and NSFR returns",
    "Pillar 3 templates", "Filed returns", "Template cell",
    "Quarterly", RGR, "OSFI Pillar 3 Disclosure Guideline for D-SIBs", "REG", "S04", "TIE", "P1", "ATT-19, ATT-08")
rec("REG", P3D, TO, "Pillar 3 linkage templates: regulatory capital to balance sheet; accounting to regulatory scope",
    "Pillar 3 linkage templates", "Balance sheet and regulatory scope", "Template row",
    "Quarterly or annual per guideline", RGR, "OSFI Pillar 3 Disclosure Guideline for D-SIBs", "IND", "S04", "TIE", "P1", "ATT-19")
rec("REG", DIU, DC, "CDIC deposit data extract vs deposit systems and GL (insured and uninsured, depositor level)",
    "Deposit data extract", "Deposit systems and GL", "Depositor x account",
    "Annual testing cycle", RGR + " / " + BOPS, "CDIC Data and System Requirements By-law", "REG", "S13", "CTL", "P1", "ATT-20")
rec("REG", DIU, RR, "CDIC return of insured deposits and premium inputs vs deposit systems and regulatory returns",
    "CDIC returns", "Deposit systems and OSFI returns", "Return line",
    "Annual", RGR, "CDIC by-laws", "IND", "", "TIE", "P1", "ATT-21")
rec("REG", DIU, TX, "Dormant accounts and instruments (notices at 2, 5 and 9 years) vs Bank of Canada transfer at 10 years",
    "Dormancy ledger and notices", "Unclaimed balances transferred to the Bank of Canada", "Account or instrument",
    "Annual", BOPS + " / " + RGR, "Bank Act s.438", "REG", "S18", "TXN", "P2", "ATT-22")
rec("REG", USR, RR, "FR Y-9C (US IHC consolidated) vs US GAAP GL",
    "FR Y-9C", "US GAAP GL", "Schedule line", "Quarterly", "US Regulatory Reporting",
    "Federal Reserve FR Y-9C", "IND", "", "TIE", "P1", "ATT-27, ATT-44")
rec("REG", USR, RR, "FFIEC 031 Call Report (national bank) vs bank GL",
    "Call Report", "Bank GL", "Schedule line", "Quarterly", "US Regulatory Reporting",
    "FFIEC Call Report", "REG", "S21", "TIE", "P1", "ATT-28, ATT-29, ATT-44")
rec("REG", USR, RR, "FR Y-14Q and Y-14M loan and portfolio data vs GL and FR Y-9C balances",
    "FR Y-14 submissions", "GL and FR Y-9C", "Schedule x portfolio", "Monthly and quarterly", "US Regulatory Reporting",
    "Federal Reserve FR Y-14", "IND", "S12", "BAL", "P1", "ATT-26, ATT-44")
rec("REG", USR, RR, "FR Y-14A stress test jump-off balances vs FR Y-9C",
    "FR Y-14A jump-off", "FR Y-9C", "Line", "Annual", "US Regulatory Reporting",
    "Federal Reserve stress test (Category III IHC)", "REG", "S11", "TIE", "P1", "ATT-26, ATT-30")
rec("REG", USR, RR, "FR 2052a liquidity data vs balance sheet and treasury positions",
    "FR 2052a", "Balance sheet and treasury positions", "Product x maturity", "Daily or monthly per category", "US Regulatory Reporting",
    "Federal Reserve FR 2052a", "IND", "", "TIE", "P1", "ATT-44")
rec("REG", USR, RR, "FR Y-15 systemic risk indicators vs FR Y-9C and supporting data",
    "FR Y-15", "FR Y-9C and supporting data", "Indicator", "Quarterly", "US Regulatory Reporting",
    "Federal Reserve FR Y-15", "IND", "", "TIE", "P2", "ATT-44")
rec("REG", USR, RR, "Deposit insurance assessment base vs deposit systems",
    "Assessment base in Call Report", "Deposit systems", "Line", "Quarterly", "US Regulatory Reporting",
    "FDIC assessments", "IND", "", "TIE", "P2", "ATT-28")
rec("REG", USR, TO, "Resolution planning legal-entity financials and interconnections vs entity GLs",
    "Resolution plan data", "Entity GLs and intercompany records", "Legal entity", "Per plan cycle", "US Regulatory Reporting",
    "US resolution planning rules", "IND", "", "TIE", "P2", "ATT-31")
rec("REG", BDR, RR, "US broker-dealer FOCUS report and net capital computation vs broker-dealer GL",
    "FOCUS report and net capital", "Broker-dealer GL", "Line", "Monthly and quarterly", "Broker-Dealer Finance",
    "SEC Rules 15c3-1 and 17a-5", "IND", "", "TIE", "P1", "ATT-33")
rec("REG", BDR, RC, "Customer reserve computation vs customer credits and debits and reserve bank account",
    "Reserve formula", "Customer ledgers and reserve account", "Computation date", "Weekly; daily for in-scope firms", "Broker-Dealer Finance",
    "SEC Rule 15c3-3 (daily computation amendment)", "REG", "S19", "RCALC", "P1", "ATT-33")
rec("REG", BDR, PS, "Quarterly securities count and verification vs stock record",
    "Physical and depository count", "Stock record", "Security x location", "Quarterly", "Broker-Dealer Operations",
    "SEC Rule 17a-13", "IND", "", "POS", "P2", "ATT-33")
rec("REG", BDR, RR, "Swap dealer capital and financial reports vs entity GL (where registered)",
    "Swap dealer financial reports", "Entity GL", "Line", "Monthly and quarterly", "Entity Finance",
    "CFTC swap dealer capital rules", "IND", "", "TIE", "P2", "ATT-32")
rec("REG", BDR, RR, "Canadian investment dealer regulatory financial report (risk-adjusted capital) vs dealer GL",
    "Regulatory financial report", "Dealer GL", "Line", "Monthly", "Investment Dealer Finance",
    "CIRO financial reporting rules", "IND", "", "TIE", "P1", "ATT-34")
rec("REG", TRR, TX, "Swap data at swap data repository vs internal books (verification every 30 calendar days for swap dealers)",
    "Swap data repository records", "Internal books and records", "Unique transaction identifier",
    "Every 30 calendar days", CMOPS, "CFTC 17 CFR 45.14", "REG", "S17", "TXN", "P1", "ATT-32")
rec("REG", TRR, TX, "Canadian derivatives trade repository reports vs internal books",
    "Trade repository reports", "Internal books and records", "Unique transaction identifier",
    "Periodic", CMOPS, "Canadian derivatives trade reporting rules", "IND", "", "TXN", "P2")
rec("REG", CLM, RR, "OSFI Climate Risk Returns: exposures vs loan book and GL; financed emissions attribution inputs",
    "Climate risk returns", "Loan book, GL and emissions data", "Sector x geography x counterparty",
    "Annual", "Sustainability Finance / " + RGR, "OSFI Climate Risk Returns; Guideline B-15", "REG", "S05; S24", "TIE", "P2", "ATT-23")

# --- Risk and Finance Data --------------------------------------------------
FRR = "Finance-risk reconciliation"
CRE = "Credit risk and ECL data"
MLI = "Market, liquidity and IRRBB data"
ORL = "Operational risk loss data"
DGQ = "Data governance and quality"
ITG = "ITGC and access"
rec("RDA", FRR, BS, "Credit exposures (drawn, undrawn, EAD) in risk systems vs GL carrying amounts",
    "Risk system exposures", "GL carrying amounts", "Product x entity x segment",
    "Monthly", "Risk Finance", "BCBS 239 accuracy and completeness", "IND", "S22", "BAL", "P1", "ATT-24, ATT-15")
rec("RDA", FRR, RM, "Counterparty and obligor hierarchy (connected groups, LEIs) vs legal entity reference data",
    "Credit system hierarchy", "Legal entity reference data", "Counterparty",
    "Monthly", CDO, "BCBS 239; large exposures", "IND", "S22", "MAP", "P2", "ATT-24")
rec("RDA", CRE, DC, "ECL engine input population vs loan subledgers and GL",
    "ECL staging population", "Loan subledgers and GL", "Account",
    "Monthly", "Credit Risk Finance", "IFRS 9; " + ICFR, "STD", "", "CTL", "P1")
rec("RDA", CRE, BS, "ECL engine output (allowance by stage) and management overlays vs GL allowance",
    "ECL engine output and overlay register", "GL allowance accounts", "Portfolio x stage",
    "Quarterly", "Credit Risk Finance", "IFRS 9", "STD", "", "BAL", "P1")
rec("RDA", CRE, RFC, "Allowance roll-forward vs ECL disclosure note",
    "Allowance movements (stage transfers, originations, derecognitions, remeasurement, write-offs, FX)", "ECL note", "Portfolio x stage",
    "Quarterly", "Credit Risk Finance / " + FR, "IFRS 7; IFRS 9", "STD", "", "RF", "P1")
rec("RDA", CRE, TX, "Write-offs and recoveries: collections systems vs GL allowance utilisation",
    "Collections and charge-off systems", "GL allowance utilisation and recoveries", "Account",
    "Monthly", "Credit Risk Finance", "IFRS 9", "STD", "", "TXN", "P1")
rec("RDA", CRE, RM, "Risk ratings and PD/LGD parameters in ECL and RWA engines vs approved rating system",
    "Engine parameters", "Approved rating and parameter tables", "Obligor or pool",
    "Monthly", "Credit Risk", "IFRS 9; OSFI capital models", "IND", "", "MAP", "P2", "ATT-39")
rec("RDA", CRE, RM, "Collateral and property values (LTV inputs) vs collateral management system",
    "Engine collateral inputs", "Collateral management system", "Collateral item",
    "Quarterly", "Credit Risk", "BCBS 239 accuracy", "IND", "", "MAP", "P2")
rec("RDA", MLI, PS, "Positions in VaR and market risk engines vs official trading book positions",
    "Market risk engine positions", "Product Control positions", "Desk x position",
    "Daily", "Market Risk", "BCBS 239; OSFI CAR Chapter 9", "IND", "S06", "POS", "P1")
rec("RDA", MLI, BS, "ALM and IRRBB engine positions vs GL balance sheet",
    "ALM engine", "GL balance sheet", "Product x currency",
    "Monthly", TREAS, "IRRBB management; BCBS 239", "IND", "", "BAL", "P1")
rec("RDA", MLI, BS, "Liquidity engine cash flows (LCR, NSFR, NCCF, FR 2052a) vs balance sheet by product",
    "Liquidity engine", "Balance sheet", "Product x entity",
    "Monthly", TREAS + " / " + RGR, "OSFI LAR; FR 2052a; BCBS 239", "IND", "", "BAL", "P1", "ATT-15")
rec("RDA", ORL, TX, "Operational loss events vs GL operational loss accounts (loss data completeness)",
    "Loss event database", "GL operational loss and recovery accounts", "Loss event",
    "Monthly", "Operational Risk", "OSFI CAR operational risk", "IND", "", "TXN", "P1", "ATT-15")
rec("RDA", DGQ, DC, "Critical data elements: data quality rule results vs thresholds",
    "Data quality rule results", "Approved thresholds", "CDE x rule",
    "Daily and monthly", CDO, "BCBS 239", "IND", "S22", "CTL", "P1", "ATT-24")
rec("RDA", DGQ, TO, "Data lineage coverage: reported figures traced to golden source",
    "Lineage records", "Key report figures", "Report x figure",
    "Quarterly", CDO, "BCBS 239", "IND", "S22", "TIE", "P2", "ATT-24")
rec("RDA", DGQ, RM, "End-user computing: key spreadsheets in close and regulatory reporting vs EUC register and controls",
    "Spreadsheets in use", "EUC register", "Spreadsheet",
    "Quarterly", CDO, ICFR, "IND", "", "MAP", "P2", "ATT-41")
rec("RDA", DGQ, DC, "Information produced by entity: key report parameters, completeness and accuracy evidence",
    "Key reports used in controls", "Source data and parameter evidence", "Report",
    "Quarterly", "Control owners", ICFR, "IND", "", "CTL", "P1", "ATT-10")
rec("RDA", DGQ, RM, "Models used in financial and regulatory reporting vs model inventory and validation status",
    "Models in use", "Model inventory", "Model",
    "Quarterly", "Model Risk Management", "OSFI E-23", "IND", "", "MAP", "P2", "ATT-39")
rec("RDA", DGQ, RM, "Customer master vs product accounts (orphans, duplicates, missing classification codes)",
    "Customer master", "Product system accounts", "Customer x account",
    "Monthly", CDO, "BCBS 239; regulatory classification", "IND", "", "MAP", "P2")
rec("RDA", DGQ, DC, "Regulatory obligations register vs filed returns (filing calendar completeness)",
    "Obligations register", "Filing confirmations", "Return x period",
    "Monthly", RGR, "Regulatory compliance", "IND", "", "CTL", "P2", "ATT-44")
rec("RDA", ITG, RM, "User access: HR leavers and movers vs active users in finance systems",
    "HR leaver and mover feed", "Active users in GL, consolidation, reconciliation and EPM tools", "User",
    "Monthly and quarterly", "Technology Risk / System Owners", ICFR + " (ITGC)", "IND", "", "MAP", "P1", "ATT-40")
rec("RDA", ITG, RM, "Segregation of duties: role assignments vs SoD rule set",
    "Role assignments", "SoD rule set", "User x role",
    "Quarterly", "Technology Risk / System Owners", ICFR + " (ITGC)", "IND", "", "MAP", "P1", "ATT-40")
rec("RDA", ITG, DC, "Batch and job schedule: interface and close jobs run vs expected job calendar",
    "Job run log", "Expected job calendar", "Job x business date",
    "Daily", "Technology Operations", ICFR + " (ITGC)", "IND", "", "CTL", "P2")
rec("RDA", ITG, TX, "Production changes to accounting rules and mappings vs approved change tickets",
    "Configuration change log", "Approved change tickets", "Change",
    "Monthly", "Technology Risk / System Owners", ICFR + " (ITGC)", "IND", "", "TXN", "P1", "ATT-10")

# --- Banking Operations and Payments ----------------------------------------
LND = "Lending subledgers"
DEP = "Deposit subledgers"
CRD = "Cards and network settlement"
PAY = "Payments and clearing"
CSH = "Cash and branch operations"
CMO = "Capital markets operations"
LOPS = "Lending Operations"
rec("OPS", LND, SUB, "Residential mortgage servicing system vs GL (principal, accrued interest, deferred fees, arrears)",
    "Mortgage servicing system", "GL", "Product x entity", "Daily and month-end", LOPS, ICFR, "IND", "", "BAL", "P1")
rec("OPS", LND, SUB, "Home equity lines and personal lending systems vs GL",
    "Personal lending systems", "GL", "Product x entity", "Daily and month-end", LOPS, ICFR, "IND", "", "BAL", "P1")
rec("OPS", LND, SUB, "Indirect auto and consumer instalment loans vs GL",
    "Auto and instalment loan systems", "GL", "Product x entity", "Monthly", LOPS, ICFR, "IND", "", "BAL", "P2")
rec("OPS", LND, SUB, "Commercial and corporate loan system vs GL (drawn balances, fees, accruals)",
    "Commercial loan systems", "GL", "Facility x entity", "Daily and month-end", LOPS, ICFR, "IND", "", "BAL", "P1")
rec("OPS", LND, TX, "Syndicated and agency loans: agent notices and statements vs loan system",
    "Agent bank notices and statements", "Loan system", "Facility x event", "Daily", LOPS, ICFR, "IND", "", "TXN", "P2")
rec("OPS", LND, SUB, "Letters of credit and guarantees vs commitment register and fee income",
    "Trade finance system", "Commitment register and GL fee income", "Instrument", "Monthly", LOPS, "IFRS 9; regulatory credit conversion", "IND", "", "BAL", "P2")
rec("OPS", LND, BS, "Undrawn commitments vs disclosure and regulatory credit conversion inputs",
    "Commitment systems", "Disclosure tables and capital engine inputs", "Facility", "Quarterly", LOPS + " / " + RGR, "IFRS 7; OSFI BCAR", "IND", "", "BAL", "P2")
rec("OPS", LND, TX, "Insured mortgages: insurance flag and premiums vs mortgage insurer records",
    "Mortgage system insured flags", "Mortgage insurer records", "Loan", "Quarterly", LOPS, "Capital treatment of insured loans", "IND", "", "TXN", "P2")
rec("OPS", LND, RM, "Impaired (Stage 3) and non-accrual loans: loan status vs interest recognition in GL",
    "Loan status in systems", "GL interest recognition", "Loan", "Monthly", LOPS + " / Credit Risk Finance", "IFRS 9", "STD", "", "MAP", "P1")
rec("OPS", DEP, SUB, "Deposit systems (chequing, savings, term deposits) vs GL by product",
    "Deposit systems", "GL", "Product x entity x currency", "Daily", BOPS, ICFR, "IND", "", "BAL", "P1")
rec("OPS", DEP, BS, "Overdrawn deposit accounts vs reclassification to loans",
    "Overdrawn balances in deposit systems", "Reclass entry", "Product", "Monthly", BOPS, "Presentation", "IND", "", "BAL", "P2")
rec("OPS", DEP, SUB, "Service charges and fees: fee engine vs GL fee income, waivers and reversals",
    "Fee engine", "GL fee income", "Fee type", "Monthly", BOPS, "IFRS 15", "STD", "", "BAL", "P2")
rec("OPS", DEP, RC, "Term deposit maturities and interest capitalisation vs deposit system and GL",
    "Term deposit schedules", "Deposit system and GL", "Deposit", "Daily", BOPS, ICFR, "IND", "", "RCALC", "P2")
rec("OPS", CRD, SUB, "Card processing platform vs GL (receivables, interest, fees, interchange)",
    "Card processing platform", "GL", "Portfolio x entity", "Daily", "Cards Operations", ICFR, "IND", "", "BAL", "P1")
rec("OPS", CRD, TX, "Card network settlement reports vs settlement accounts",
    "Network settlement reports", "Settlement GL accounts", "Settlement date x network", "Daily", "Cards Operations", "Card network rules", "IND", "", "TXN", "P1")
rec("OPS", CRD, RFC, "Card rewards and loyalty points ledger vs rewards liability",
    "Points ledger (issued, redeemed, expired)", "GL rewards liability", "Programme", "Monthly", "Cards Finance", "IFRS 15", "STD", "", "RF", "P2")
rec("OPS", CRD, TX, "Card disputes and chargebacks: dispute system vs GL",
    "Dispute system", "GL chargeback receivables and losses", "Dispute", "Daily and month-end", "Cards Operations", ICFR, "IND", "", "TXN", "P2")
rec("OPS", CRD, TX, "Fraud claims: fraud case system vs GL fraud losses and loss event data",
    "Fraud case system", "GL fraud loss accounts and loss database", "Case", "Monthly", "Fraud Operations", "Operational risk loss data", "IND", "", "TXN", "P2")
rec("OPS", PAY, TX, "Large-value payments (Lynx): payment system vs settlement and GL",
    "Payment system", "Lynx settlement and GL", "Payment", "Daily", "Payments Operations", "Payment system rules", "IND", "", "TXN", "P1")
rec("OPS", PAY, TX, "Retail batch clearing (cheques, EFT, debit) exchange totals vs GL clearing accounts",
    "Clearing exchange totals", "GL clearing accounts", "Exchange cycle", "Daily", "Payments Operations", "Payment system rules", "IND", "", "TXN", "P1")
rec("OPS", PAY, TX, "Interac debit and e-Transfer settlement vs GL",
    "Network settlement reports", "GL settlement accounts", "Settlement cycle", "Daily", "Payments Operations", "Network rules", "IND", "", "TXN", "P1")
rec("OPS", PAY, TX, "US payment rails (Fedwire, CHIPS, ACH, real-time payments) vs GL",
    "Rail settlement reports", "GL settlement accounts", "Payment or batch", "Daily", "Payments Operations", "US payment system rules", "IND", "", "TXN", "P1")
rec("OPS", PAY, TX, "Cross-border SWIFT payments (incoming and outgoing) vs nostro postings",
    "SWIFT messages", "Nostro ledger postings", "Payment reference", "Daily", "Payments Operations", ICFR, "IND", "", "TXN", "P1")
rec("OPS", PAY, TX, "Nostro accounts: correspondent bank statements vs nostro ledger",
    "Correspondent statements (MT950 / camt.053)", "Nostro ledger", "Account x entry", "Daily", "Payments Operations", ICFR, "IND", "", "TXN", "P1")
rec("OPS", PAY, TX, "Vostro and loro accounts held for correspondent banks vs deposit system",
    "Vostro statements issued", "Deposit system", "Account x entry", "Daily", "Payments Operations", ICFR, "IND", "", "TXN", "P2")
rec("OPS", PAY, TX, "CLS FX settlement pay-ins and pay-outs vs CLS statements",
    "Internal CLS instructions", "CLS statements", "Settlement session x currency", "Daily", TOPS, "CLS rules", "IND", "", "TXN", "P2")
rec("OPS", PAY, TX, "Cheque image exchange and returned items vs GL",
    "Image exchange and return files", "GL clearing and customer accounts", "Item", "Daily", "Payments Operations", "Payment system rules", "IND", "", "TXN", "P2")
rec("OPS", PAY, TX, "Bill payments collected vs remittances to billers",
    "Bill payments collected", "Biller remittances", "Biller x day", "Daily", "Payments Operations", ICFR, "IND", "", "TXN", "P2")
rec("OPS", PAY, TX, "Commercial cash management (sweeps, pooling, lockbox) vs GL",
    "Cash management system", "GL", "Structure x day", "Daily", "Payments Operations", ICFR, "IND", "", "TXN", "P2")
rec("OPS", CSH, PS, "Branch teller and vault cash vs GL cash; teller over and short",
    "Teller and vault counts", "GL cash", "Branch x teller", "Daily", "Branch Operations", "Cash safeguarding", "IND", "", "POS", "P2")
rec("OPS", CSH, TX, "ATM cash loaded, dispensed and network settlement vs GL",
    "ATM journals and network settlement", "GL ATM cash and settlement", "ATM x day", "Daily", "Branch Operations", "Cash safeguarding", "IND", "", "TXN", "P2")
rec("OPS", CSH, PS, "Cash centre bank-note inventory and central bank note orders and deposits vs GL",
    "Cash centre inventory", "Central bank orders and deposits; GL", "Cash centre x denomination", "Daily", "Cash Operations", "Cash safeguarding", "IND", "", "POS", "P2")
rec("OPS", CSH, TX, "Cash-in-transit shipments: sent vs received",
    "Shipment manifests", "Receipt confirmations", "Shipment", "Daily", "Cash Operations", "Cash safeguarding", "IND", "", "TXN", "P3")
rec("OPS", CMO, TX, "OTC trade confirmations: internal trade terms vs counterparty confirmations",
    "Internal trade terms", "Counterparty confirmations", "Trade", "Daily", CMOPS, "Trade confirmation rules", "IND", "", "TXN", "P1")
rec("OPS", CMO, PS, "Bilateral OTC portfolio reconciliation with counterparties",
    "Internal portfolio (material terms and valuations)", "Counterparty portfolio", "Counterparty x trade",
    "Daily (500+ swaps), weekly (51-499), quarterly (<=50) with swap dealer counterparties", CMOPS,
    "CFTC 17 CFR 23.502", "REG", "S16", "POS", "P1", "ATT-32")
rec("OPS", CMO, PS, "Depository and custodian positions vs internal stock record",
    "Depository and custodian statements", "Internal stock record", "Security x account", "Daily", CMOPS, ICFR + "; asset safeguarding", "IND", "", "POS", "P1")
rec("OPS", CMO, PS, "Central counterparty and clearing broker statements (positions, margin, default fund) vs internal records",
    "CCP and clearing broker statements", "Internal positions and margin records", "Account x position", "Daily", CMOPS, ICFR, "IND", "", "POS", "P1")
rec("OPS", CMO, TX, "Collateral calls (variation and initial margin) issued and received vs collateral system vs GL",
    "Margin calls", "Collateral system and GL", "Agreement x call", "Daily", CMOPS, ICFR, "IND", "", "TXN", "P1")
rec("OPS", CMO, PS, "Initial margin segregated at third-party custodians vs collateral records",
    "Custodian statements", "Collateral records", "Agreement x asset", "Daily", CMOPS, "Uncleared margin rules", "IND", "", "POS", "P2")
rec("OPS", CMO, TX, "Settlement fails and unsettled trades vs settlement accounts",
    "Failed and pending trades", "Settlement GL accounts", "Trade", "Daily", CMOPS, ICFR, "IND", "", "TXN", "P2")
rec("OPS", CMO, PS, "Securities financing (tri-party repo, agency securities lending) agent statements vs internal records",
    "Agent statements", "Internal records", "Trade x collateral", "Daily", CMOPS, ICFR, "IND", "", "POS", "P2")
rec("OPS", CMO, TX, "Corporate actions and income (coupons, dividends) receivable vs paying agent receipts",
    "Entitlements", "Receipts", "Security x event", "Daily", CMOPS, ICFR, "IND", "", "TXN", "P2")

# --- Wealth and Insurance ----------------------------------------------------
WCA = "Wealth and brokerage client assets"
AMF = "Asset management and fee revenue"
INS = "Insurance (IFRS 17)"
WOPS = "Wealth Operations"
rec("WIS", WCA, PS, "Investment dealer client positions (books and records) vs depositories and custodians",
    "Client books and records", "Depository and custodian statements", "Security x location", "Daily", WOPS, "CIRO custody and segregation rules", "IND", "", "POS", "P1")
rec("WIS", WCA, BS, "Client cash and free credit balances vs bank accounts held in trust",
    "Client cash ledgers", "Trust bank accounts", "Currency", "Daily", WOPS, "Client asset protection rules", "IND", "", "BAL", "P1")
rec("WIS", WCA, PS, "Client securities segregation requirement vs securities held in segregation",
    "Segregation requirement", "Securities in segregation", "Security", "Daily", WOPS, "Client asset protection rules", "IND", "", "POS", "P1")
rec("WIS", WCA, PS, "Trust and estate fiduciary accounts vs custody records",
    "Fiduciary account records", "Custody records", "Account x holding", "Monthly", WOPS, "Fiduciary duties", "IND", "", "POS", "P2")
rec("WIS", WCA, SUB, "Advisor commissions and trailing fees payable vs compensation system and GL",
    "Compensation system", "GL payables and expense", "Advisor", "Monthly", "Wealth Finance", ICFR, "IND", "", "BAL", "P2")
rec("WIS", AMF, PS, "Fund accounting holdings and cash vs custodian",
    "Fund accounting records", "Custodian records", "Fund x holding", "Daily", "Fund Accounting", "Fund governance", "IND", "", "POS", "P2")
rec("WIS", AMF, BS, "AUM and AUA reported vs fund administrator, custody and platform records",
    "Reported AUM and AUA", "Administrator, custody and platform records", "Product x channel", "Monthly", "Wealth Finance", "Disclosure accuracy", "IND", "", "BAL", "P2")
rec("WIS", AMF, RC, "Management fee revenue: AUM x fee rate vs fees billed vs GL",
    "Average AUM x contractual fee rates", "Fees billed and GL revenue", "Fund or mandate", "Monthly", "Wealth Finance", "IFRS 15; " + ICFR, "STD", "", "RCALC", "P1")
rec("WIS", AMF, SUB, "Fee-based account billing vs GL fee revenue",
    "Billing system", "GL fee revenue", "Fee schedule x period", "Monthly and quarterly", "Wealth Finance", "IFRS 15", "STD", "", "BAL", "P2")
rec("WIS", INS, SUB, "Policy administration system vs IFRS 17 engine vs GL (LRC, LIC, CSM)",
    "Policy administration data", "IFRS 17 engine and GL", "Portfolio x cohort", "Quarterly", "Insurance Finance", "IFRS 17", "STD", "", "BAL", "P1")
rec("WIS", INS, RFC, "IFRS 17 CSM roll-forward vs disclosure (analysis of change)",
    "CSM movements", "IFRS 17 disclosure", "Portfolio x cohort", "Quarterly", "Insurance Finance", "IFRS 17", "STD", "", "RF", "P1")
rec("WIS", INS, TX, "Reinsurance recoverables and payables vs reinsurer statements",
    "Reinsurance ledgers", "Reinsurer statements", "Treaty", "Quarterly", "Insurance Finance", "IFRS 17", "STD", "", "TXN", "P2")
rec("WIS", INS, PS, "Insurance investment portfolio: investment system vs custodian vs GL",
    "Investment system", "Custodian and GL", "Holding", "Monthly", "Insurance Finance", ICFR, "IND", "", "POS", "P2")
rec("WIS", INS, RR, "LICAT capital return vs IFRS 17 balance sheet",
    "LICAT return", "IFRS 17 balance sheet", "Return line", "Quarterly", "Insurance Finance", "OSFI LICAT; assurance guideline (insurers)", "REG", "S01", "TIE", "P1", "ATT-38")

# --- Added after independent verification (2026-12-08): coverage gaps -----
rec("RDA", CRE, BS, "US GAAP CECL allowance (US IHC and US bank): CECL engine output vs US GAAP GL allowance",
    "CECL engine output by portfolio", "US GAAP GL allowance accounts", "Portfolio x entity",
    "Quarterly", "Credit Risk Finance (US)", "US GAAP ASC 326 (CECL); FR Y-9C and Call Report", "STD", "", "BAL", "P1", "ATT-27, ATT-28, ATT-29, ATT-10")
rec("RDA", CRE, RC, "IFRS 9 ECL vs US GAAP CECL allowance for US entities: GAAP difference ledger adjustment",
    "IFRS 9 ECL allowance (US entities)", "US GAAP CECL allowance and GAAP difference ledger entries", "Portfolio x entity",
    "Quarterly", "Credit Risk Finance / " + FR, "IFRS 9; US GAAP ASC 326; multi-GAAP ledgers", "STD", "", "RCALC", "P1")
rec("REG", USR, RR, "US regulatory capital (FR Y-9C HC-R; Call Report RC-R): capital components and RWA vs US GAAP equity and RWA engine",
    "HC-R and RC-R capital and RWA schedules", "US GAAP equity, deductions and RWA engine output", "Schedule line",
    "Quarterly", "US Regulatory Reporting", "Federal Reserve and OCC capital rules", "IND", "", "TIE", "P1", "ATT-27, ATT-28, ATT-44")
rec("REG", CLL, RR, "Counterparty credit risk exposure (SA-CCR) inputs vs netting-set, collateral and trade records",
    "SA-CCR engine inputs", "Trade, netting agreement and collateral records", "Netting set",
    "Quarterly", RGR, "OSFI CAR counterparty credit risk", "IND", "", "BAL", "P1", OSFI_ATT)
rec("R2R", "Effective Interest Rate (EIR) Calculations & Entry", RFC, "Acquired loans: purchase accounting fair value marks and their accretion vs GL",
    "Acquisition fair value mark schedules by loan pool", "GL loan carrying amounts and interest income accretion", "Acquired portfolio x pool",
    "Monthly", FR, "IFRS 3; IFRS 9 (US GAAP difference where applicable)", "STD", "", "RF", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", RM, "Consolidation scope: legal entity master and control assessments (incl. structured entities) vs consolidation system entity list",
    "Legal entity master and IFRS 10 control assessments", "Entities in the consolidation system", "Legal entity",
    "Quarterly", FR, "IFRS 10; IFRS 12", "STD", "", "MAP", "P1")
rec("R2R", "Financial Statement Preparation and consolidation", TO, "Offsetting disclosure (derivatives and repos) vs master netting agreements and collateral",
    "Offsetting disclosure table", "Netting agreements register, derivative and repo balances, collateral", "Instrument class x counterparty",
    "Quarterly", FR, "IAS 32; IFRS 7", "STD", "", "TIE", "P2")
rec("TRE", "Manage and reconcile cash positions", RM, "Bank account register (open and closed accounts, authorised signatories) vs bank-confirmed account lists",
    "Treasury bank account register", "Bank account confirmations and signatory lists", "Bank account",
    "Quarterly", TOPS, ICFR + "; payment fraud prevention", "IND", "", "MAP", "P2")

# ---------------------------------------------------------------------------
# 4. Variance analysis inventory
#    (tower, L2, type, name, compared, measures, dimensions, method,
#     frequency, audience, owner, driver, basis, sources, pattern, inputs, att)
# ---------------------------------------------------------------------------
VARS = []


def var(t, l2, vtype, name, comp, meas, dims, method, freq, aud, owner, driver, basis, src, pat, inputs, att=""):
    VARS.append(dict(tower=t, l2=l2, vtype=vtype, name=name, compared=comp, measures=meas, dimensions=dims,
                     method=method, frequency=freq, audience=aud, owner=owner, driver=driver, basis=basis,
                     sources=src, pattern=pat, inputs=inputs, attestations=att))


FX_ = "Flux (period over period)"
AP_ = "Actual vs plan or forecast"
DD_ = "Driver decomposition"
WK_ = "Walk or roll-forward"
BT_ = "Model vs actual (backtest)"
EB_ = "External benchmark"
RE_ = "Regulatory edit and movement review"
AN_ = "Anomaly and KPI monitoring"
MR = "Prepare Management Reports and Variance Analysis"
PPA = "Perform product profitability analysis"
CPA = "Perform customer profitability analysis"
KPI = "Create standardized performance metrics"
PLN = "Prepare and review periodic plans/forecasts"
EXEC = "CFO, Executive Committee, Board"
PLUS = "Actual vs plan, latest forecast, prior year and prior quarter"
SEGS = "Canadian P&C, U.S. Banking, Wealth Management, Capital Markets, Corporate Services"

# --- FP&A -------------------------------------------------------------------
var("FPA", MR, AP_, "Consolidated P&L vs plan, forecast and prior year (reported and adjusted)", PLUS,
    "Revenue, NII, non-interest revenue, PCL, expenses, pre-provision pre-tax earnings, net income", "Enterprise, segment",
    "Line-item variance with driver commentary", "Monthly and quarterly", EXEC, FPAF, "Management reporting", "IND", "", "DRV",
    "GL actuals, EPM plan and forecast, FX rates", "ATT-09")
var("FPA", MR, AP_, "Operating segment P&L vs plan and forecast", PLUS, "Segment revenue, PCL, expenses, net income", SEGS,
    "Line-item variance with driver commentary", "Monthly", "Segment heads and segment CFOs", "Segment Finance", "IFRS 8 segments; management reporting",
    "IND", "S07; S10", "DRV", "GL by segment, EPM plan", "ATT-09")
var("FPA", MR, DD_, "Net interest income: rate, volume and mix decomposition", "Actual vs prior year, prior quarter and plan",
    "NII by product (loans, deposits, securities, wholesale funding)", "Segment, product, currency",
    "Rate x volume x mix x day-count decomposition", "Monthly", "CFO, Treasury, segment CFOs", FPAF, "Management reporting", "IND", "", "DRV",
    "Average balances, yields and rates, FTP rates")
var("FPA", MR, WK_, "Net interest margin walk (basis points)", "Actual vs prior quarter, prior year and plan", "NIM", "Enterprise, segment",
    "Walk: asset yields, deposit costs, funding mix, hedging impact, Treasury activities", "Quarterly", "CFO, Investor Relations", FPAF,
    "Management reporting; earnings disclosure", "IND", "", "WALK", "NII, average earning assets, hedge results")
var("FPA", "New Product pricing", DD_, "Deposit pricing and beta analysis", "Deposit rate changes vs policy rate changes",
    "Deposit rates, deposit betas, mix shift between demand and term", "Product, segment", "Beta = change in deposit rate / change in policy rate",
    "Monthly", "Treasury, segment heads", "Segment Finance / " + TREAS, "Pricing governance", "IND", "", "DRV", "Deposit rates and balances, policy rates")
var("FPA", MR, AP_, "Loan and deposit balance growth (average and spot) vs plan and prior year", PLUS, "Average and spot balances",
    "Product, segment, geography", "Volume variance with drivers (originations, runoff, attrition)", "Monthly", "CFO, segment CFOs", FPAF,
    "Management reporting", "IND", "", "FCST", "Daily balances, origination and runoff data")
var("FPA", MR, FX_, "Non-interest revenue by type vs plan and prior year", PLUS,
    "Card, deposit and payment fees; wealth fees; underwriting and advisory; trading; insurance; securities gains", "Revenue type, segment",
    "Threshold flux with driver commentary", "Monthly", EXEC, FPAF, "Management reporting", "IND", "", "FLUX", "GL revenue by type, EPM plan")
var("FPA", MR, DD_, "Trading revenue vs plan by desk and asset class", "Actual vs plan and prior year",
    "Trading revenue (rates, FX, equities, credit, commodities)", "Desk, asset class, client vs inventory",
    "Driver decomposition (client flow, inventory, volatility)", "Monthly", "Capital Markets leadership", "Capital Markets Finance",
    "Management reporting", "IND", "", "DRV", "Official P&L, desk budgets")
var("FPA", MR, AP_, "Investment and corporate banking fees vs pipeline and plan", "Actual vs plan and weighted pipeline",
    "Advisory, equity and debt underwriting, lending fees", "Product, industry group", "Pipeline conversion analysis", "Monthly",
    "Capital Markets leadership", "Capital Markets Finance", "Management reporting", "IND", "", "FCST", "Deal register, pipeline, GL fees")
var("FPA", MR, FX_, "Non-interest expense by category vs plan and prior year; run-rate", PLUS,
    "Employee compensation, premises, technology, professional fees, marketing, other", "Category, segment, cost centre",
    "Threshold flux with run-rate and one-off split", "Monthly", EXEC, FPAF, "Management reporting", "IND", "", "FLUX", "GL expense, EPM plan")
var("FPA", MR, DD_, "Variable compensation vs performance (compensation-to-revenue ratio)", "Actual vs plan and prior year",
    "Variable compensation accrual, comp ratio", "Segment, business", "Ratio analysis vs revenue drivers", "Quarterly",
    "CFO, Human Resources Committee", FPAF, "Compensation governance", "IND", "", "DRV", "Compensation accruals, revenue")
var("FPA", KPI, AP_, "Headcount, FTE and cost per FTE vs plan", "Actual vs plan and prior year", "Headcount, FTE, cost per FTE",
    "Segment, function, location", "Volume and rate split", "Monthly", "CFO, segment heads", FPAF, "Management reporting", "IND", "", "FCST",
    "HR system, EPM workforce plan")
var("FPA", KPI, WK_, "Efficiency ratio and operating leverage walk (reported and adjusted)", "Actual vs prior year and plan",
    "Efficiency ratio, operating leverage", "Enterprise, segment", "Walk: revenue growth vs expense growth", "Quarterly",
    EXEC + ", Investor Relations", FPAF, "Management reporting; non-GAAP measures", "IND", "S14", "WALK", "Revenue, expenses, adjusting items")
var("FPA", MR, AP_, "Strategic investment and project spend vs budget (change vs run)", "Actual vs budget and forecast",
    "Project spend, capitalised vs expensed", "Programme, project", "Budget variance with forecast-to-complete", "Monthly",
    "Investment committee", FPAF, "Investment governance", "IND", "", "FCST", "Project ledger, budgets")
var("FPA", MR, DD_, "Allocated corporate costs to segments vs plan", "Actual vs plan", "Allocated costs by driver", "Segment, cost pool",
    "Driver-quantity vs rate decomposition", "Monthly", "Segment CFOs", FPAF, "Segment reporting", "IND", "", "DRV", "Allocation cycles, driver data")
var("FPA", PPA, DD_, "FTP results by segment and Treasury mismatch centre vs plan", "Actual vs plan and prior year",
    "FTP charges and credits, liquidity premium, mismatch P&L", "Segment, product, tenor", "Curve vs volume decomposition", "Monthly",
    "CFO, Treasury, segment CFOs", FPAF + " / " + TREAS, "FTP policy", "IND", "", "DRV", "FTP engine, balances, curves")
var("FPA", PPA, DD_, "Product profitability (margin, RAROC) vs plan and prior year", "Actual vs plan and prior year",
    "Product revenue, FTP, cost, PCL, capital, RAROC", "Product, segment", "Contribution decomposition", "Monthly and quarterly",
    "Product heads", FPAF, "Management reporting", "IND", "", "DRV", "Profitability engine")
var("FPA", PPA, DD_, "Return on allocated capital by segment vs hurdle", "Actual vs hurdle and prior year", "Return on allocated capital",
    "Segment", "Earnings vs capital decomposition", "Quarterly", EXEC, FPAF, "Capital allocation", "IND", "", "DRV", "Segment earnings, allocated capital")
var("FPA", PPA, FX_, "Card portfolio KPIs vs plan (purchase volumes, revolve rate, yield)", "Actual vs plan and prior year",
    "Purchase volume, revolve rate, yield, rewards cost", "Product, segment", "Threshold flux", "Monthly", "Cards leadership", "Cards Finance",
    "Management reporting", "IND", "", "FLUX", "Card platform, GL")
var("FPA", CPA, DD_, "Client and relationship profitability vs hurdle (RAROC, ROE)", "Actual vs hurdle and prior year",
    "Client revenue, cost to serve, capital, RAROC", "Client, relationship, industry", "Contribution decomposition", "Quarterly",
    "Coverage and relationship heads", FPAF, "Pricing and capital discipline", "IND", "", "DRV", "Customer profitability engine")
var("FPA", CPA, AP_, "Branch and channel profitability vs plan", "Actual vs plan and prior year", "Branch and channel contribution",
    "Branch, region, channel", "Contribution variance", "Monthly", "Retail leadership", "Segment Finance", "Management reporting", "IND", "", "FCST",
    "Branch P&L, allocations")
var("FPA", "New Product pricing", DD_, "Realised pricing spread vs approved pricing", "Actual vs approved pricing", "Spread, fees, exceptions",
    "Product, channel", "Price vs mix decomposition; exception analysis", "Monthly", "Pricing committee", "Segment Finance", "Pricing governance",
    "IND", "", "DRV", "Origination data, approved rate sheets")
var("FPA", "Customer acquisition analysis", AP_, "Customer acquisition vs plan (new customers, accounts, acquisition cost)", "Actual vs plan",
    "New customers, new accounts, acquisition cost", "Product, channel, segment", "Volume and cost variance", "Monthly", "Marketing and segment leadership",
    "Segment Finance", "Growth tracking", "IND", "", "FCST", "Customer master, marketing spend")
var("FPA", "Competitor analysis", EB_, "Peer benchmarking of key metrics vs Canadian and US peer banks", "Bank vs peer disclosures",
    "NIM, efficiency ratio, PCL ratio, CET1 ratio, ROE", "Enterprise, comparable segments", "Benchmark gap analysis", "Quarterly", EXEC,
    FPAF + " / Investor Relations", "Strategy and performance review", "IND", "", "BENCH", "Public peer disclosures")
var("FPA", PLN, AP_, "Forecast accuracy and bias: prior forecasts vs actual by line", "Prior forecasts vs actual", "All P&L lines",
    "Segment, line", "Accuracy and bias statistics", "Monthly and quarterly", "CFO", FPAF, "Planning governance", "IND", "", "FCST",
    "Forecast versions, actuals")
var("FPA", PLN, AP_, "Full-year outlook vs plan (gap to plan and mitigations)", "Latest outlook vs plan", "Net income, revenue, expenses, PCL",
    "Enterprise, segment", "Gap analysis with mitigation tracking", "Quarterly", EXEC, FPAF, "Planning governance", "IND", "", "FCST",
    "Outlook, plan")
var("FPA", PLN, AP_, "Balance sheet actual vs plan (assets, liabilities, equity)", "Actual vs plan", "Balance sheet lines", "Enterprise, segment",
    "Line-item variance", "Monthly", "CFO, ALCO", FPAF + " / " + TREAS, "Balance sheet planning", "IND", "", "FCST", "GL balance sheet, plan")
var("FPA", MR, DD_, "Constant-currency analysis (USD translation impact on results)", "Reported vs constant currency",
    "Revenue, expenses, PCL, net income", "Segment, currency", "FX translation decomposition", "Quarterly", EXEC + ", Investor Relations", FPAF,
    "Management reporting", "IND", "", "DRV", "Results by currency, average rates")
var("FPA", "M&A acquisition support", AP_, "Acquisition synergies and integration costs vs announced targets and budget", "Actual vs targets and budget",
    "Cost and revenue synergies, integration costs", "Initiative, segment", "Run-rate tracking", "Quarterly", EXEC, FPAF, "Integration governance",
    "IND", "", "FCST", "Synergy tracker, GL")
var("FPA", "Support in Board of Directors (BoD) material preparation", FX_, "Board scorecard KPIs vs targets", "Actual vs targets",
    "Scorecard KPIs", "Enterprise, segment", "Threshold variance with RAG status", "Quarterly", "Board", FPAF, "Board oversight", "IND", "", "FLUX",
    "Scorecard data")
var("FPA", KPI, WK_, "ROE and return on tangible common equity walk", "Actual vs prior year and plan", "ROE, ROTCE", "Enterprise, segment",
    "Walk: earnings drivers vs equity drivers", "Quarterly", EXEC, FPAF, "Management reporting; non-GAAP measures", "IND", "S14", "WALK",
    "Net income, average equity, intangibles")
var("FPA", KPI, WK_, "EPS walk (reported and adjusted)", "Actual vs prior year and prior quarter", "EPS", "Enterprise",
    "Walk: net income drivers, preferred dividends, share count", "Quarterly", EXEC + ", Investor Relations", FPAF, "IAS 33; non-GAAP measures",
    "IND", "S14", "WALK", "Net income, share data, adjusting items")
var("FPA", KPI, WK_, "Book value and tangible book value per share walk", "Actual vs prior quarter", "BVPS, TBVPS", "Enterprise",
    "Walk: earnings, dividends, AOCI, buybacks, share issuance", "Quarterly", EXEC + ", Investor Relations", FPAF, "Management reporting",
    "IND", "", "WALK", "Equity roll-forward, share data")
var("FPA", MR, DD_, "Corporate Services results vs plan (treasury residuals, unallocated items)", "Actual vs plan and prior year",
    "Corporate Services revenue, expenses, net income", "Component", "Driver decomposition", "Monthly", "CFO", FPAF, "Segment reporting",
    "IND", "S10", "DRV", "Corporate Services GL, FTP, allocations")

# --- Record to Report -------------------------------------------------------
var("R2R", "TB Scrutiny & Finalization", FX_, "Balance sheet flux review (account level, quarter over quarter and year over year)",
    "Current vs prior quarter and prior year", "All balance sheet accounts", "Entity, account", "Threshold flux with explanation capture",
    "Quarterly", "Controller", FR, ICFR + " (management review control)", "IND", "", "FLUX", "Trial balances", "ATT-10, ATT-11")
var("R2R", "TB Scrutiny & Finalization", FX_, "Income statement flux review (account level)", "Current vs prior month, quarter and year",
    "All income statement accounts", "Entity, account, segment", "Threshold flux with explanation capture", "Monthly and quarterly", "Controller",
    FR, ICFR + " (management review control)", "IND", "", "FLUX", "Trial balances", "ATT-10")
var("R2R", "TB Scrutiny & Finalization", AN_, "Trial balance anomaly review (abnormal signs, dormant accounts, unusual activity)", "Current vs expected patterns",
    "Account balances and activity", "Entity, account", "Rule-based and statistical outlier detection", "Monthly", "Controller", SSR, ICFR, "IND", "",
    "ANOM", "Trial balances, account attributes", "ATT-10")
var("R2R", "Manual Journal Entry", AN_, "Manual journal analytics (volume, value, timing, user, keywords)", "Current vs prior periods and risk rules",
    "Manual journals", "Entity, user, account", "Risk-scored journal testing", "Monthly", "Controller, Internal Audit", SSR, ICFR + "; fraud risk",
    "IND", "", "ANOM", "Journal lines, user data", "ATT-10")
var("R2R", "Close Management (Period end checklist)", FX_, "Accrual analytics: accruals vs run-rate and subsequent actuals", "Accruals vs run-rate and actuals",
    "Accrued expenses", "Entity, cost centre, vendor", "Threshold flux", "Monthly", "Controller", SSR, ICFR, "IND", "", "FLUX", "Accrual schedules, invoices",
    "ATT-10")
var("R2R", "Intercompany recording/settlement and reconciliation", AN_, "Intercompany differences: unmatched balances by entity pair (trend and ageing)",
    "Current vs prior periods", "Unmatched intercompany amounts", "Entity pair, currency", "Trend and ageing analysis", "Monthly", "Controller", SSR,
    "IFRS 10 consolidation", "IND", "", "ANOM", "Intercompany matching results", "ATT-42")
var("R2R", "Exchange Rate Maintenance", DD_, "FX impact on balance sheet and income statement (translation and revaluation)", "Actual vs constant rates",
    "Balances and results by currency", "Entity, currency", "FX decomposition", "Monthly", "Controller, Treasury", FR, "IAS 21", "IND", "", "DRV",
    "Balances by currency, rates")
var("R2R", "Account Reconciliation", AN_, "Reconciling items trend: value, count and ageing by account", "Current vs prior periods",
    "Open reconciling items", "Account, owner, category", "Ageing buckets and trend", "Monthly", "Controller", SSR, ICFR, "IND", "", "ANOM",
    "Reconciliation tool data", "ATT-11")
var("R2R", "Close Management (Period end checklist)", AN_, "Close performance KPIs (days to close, late tasks, reconciliation completion vs SLA)",
    "Actual vs SLA and prior close", "Close KPIs", "Entity, team", "KPI monitoring", "Monthly", "Controller", "Close Management Office",
    "Close governance", "IND", "", "ANOM", "Close calendar, task status")
var("R2R", "Financial Statement Preparation and consolidation", FX_, "Financial statement note movements vs prior period (disclosure analytics)",
    "Current vs prior period", "Note tables", "Note, line", "Threshold flux", "Quarterly", "Controller, Disclosure Committee", FR, ICFR, "IND", "",
    "FLUX", "Note tables", "ATT-08")
var("R2R", "Financial Statement Preparation and consolidation", WK_, "Provisions and contingencies movement analysis", "Opening to closing",
    "Provisions by type", "Provision type, segment", "Walk: new, utilised, released, remeasured", "Quarterly", "Controller", FR, "IAS 37", "STD", "",
    "WALK", "Provisions register")
var("R2R", "Financial Statement Preparation and consolidation", WK_, "Pension expense and funded status walk", "Opening to closing and vs prior year",
    "Benefit obligation, plan assets, expense, OCI remeasurement", "Plan", "Walk: discount rate, asset returns, experience, contributions",
    "Quarterly", "Controller, pension committee", FR, "IAS 19", "STD", "", "WALK", "Actuarial reports")
var("R2R", "Account Reconciliation", WK_, "Customer remediation provisions vs payments and estimate changes", "Opening to closing",
    "Remediation provisions", "Programme", "Walk: new estimates, payments, releases", "Quarterly", "Controller, conduct committee", FR, "IAS 37",
    "STD", "", "WALK", "Remediation tracker")
var("R2R", "Statutory Audit Support", FX_, "Summary of audit differences vs materiality", "Differences vs materiality thresholds",
    "Corrected and uncorrected differences", "Account, entity", "Aggregation vs materiality", "Quarterly and annual", "CFO, Audit Committee", FR,
    "External audit", "IND", "", "FLUX", "Audit differences", "ATT-07, ATT-13")
var("R2R", "Interest Accrual on FD/Borrowings", DD_, "Yield analytics: interest vs average balance x contractual rate", "Actual vs expected",
    "Interest income and expense", "Product", "Expected-vs-actual yield test", "Monthly", "Controller", FR, ICFR, "IND", "", "DRV",
    "Average balances, rates, GL interest", "ATT-10")
var("R2R", "Effective Interest Rate (EIR) Calculations & Entry", DD_, "EIR adjustment analysis: effective vs contractual yield", "Effective vs contractual",
    "EIR adjustments", "Product, cohort", "Yield decomposition", "Quarterly", "Controller", FR, "IFRS 9", "IND", "", "DRV", "EIR engine output")

# --- Risk and Finance Data (credit, market, data) ----------------------------
var("RDA", CRE, DD_, "Provision for credit losses vs plan and prior year (performing vs impaired)", "Actual vs plan, prior year, prior quarter",
    "PCL on performing (Stages 1-2) and impaired (Stage 3) loans", "Segment, portfolio", "Driver decomposition", "Monthly and quarterly",
    EXEC + ", Risk Committee", "Credit Risk Finance", "IFRS 9; management reporting", "IND", "", "DRV", "ECL engine, GL", "ATT-10")
var("RDA", CRE, WK_, "ECL allowance walk", "Opening to closing", "Allowance by stage",
    "Portfolio, stage", "Walk: originations, derecognitions, stage transfers, remeasurement, model changes, macro changes, write-offs, FX",
    "Quarterly", "CFO, CRO, Audit Committee", "Credit Risk Finance", "IFRS 7; IFRS 9", "STD", "", "WALK", "ECL engine movements", "ATT-10, ATT-13")
var("RDA", CRE, DD_, "Stage migration analysis (exposure and allowance)", "Current vs prior quarter", "Exposure and allowance by stage",
    "Portfolio, risk band", "Migration matrix", "Quarterly", "CRO, CFO", "Credit Risk Finance", "IFRS 9", "IND", "", "DRV", "ECL engine staging")
var("RDA", CRE, DD_, "Macroeconomic scenario sensitivity of ECL", "Scenario ECL vs probability-weighted ECL", "ECL by scenario",
    "Portfolio", "Scenario decomposition", "Quarterly", "CRO, CFO, Audit Committee", "Credit Risk Finance", "IFRS 9", "IND", "", "DRV",
    "Scenario runs, weights")
var("RDA", CRE, WK_, "Management overlays vs modelled ECL", "Opening to closing", "Overlay amounts", "Portfolio, overlay",
    "Walk with rationale per overlay", "Quarterly", "CRO, CFO, Audit Committee", "Credit Risk Finance", "IFRS 9", "IND", "", "WALK", "Overlay register",
    "ATT-10")
var("RDA", CRE, WK_, "Impaired loan formations, write-offs and repayments", "Opening to closing and vs prior quarter", "Gross impaired loans",
    "Portfolio, industry, geography", "Walk: formations, repayments, write-offs, FX", "Quarterly", "CRO, CFO", "Credit Risk Finance", "IFRS 9",
    "IND", "", "WALK", "Loan systems, impaired loan register")
var("RDA", CRE, FX_, "Net write-off rates by portfolio vs plan and prior year", "Actual vs plan and prior year", "Net write-offs and ratios",
    "Portfolio", "Threshold flux", "Monthly", "CRO, segment heads", "Credit Risk Finance", "Credit risk appetite", "IND", "", "FLUX",
    "Collections systems, GL")
var("RDA", CRE, AN_, "Delinquency and roll-rate trends (early warning)", "Current vs prior periods", "Delinquency buckets, roll rates",
    "Portfolio, vintage", "Trend and outlier detection", "Monthly", "CRO", "Credit Risk", "Credit risk appetite", "IND", "", "ANOM", "Loan systems")
var("RDA", CRE, BT_, "ECL model backtesting (PD, LGD, EAD): predicted vs realised", "Model predictions vs outcomes", "PD, LGD, EAD, loss rates",
    "Model, portfolio", "Statistical backtests", "Annual and quarterly monitoring", "Model Risk Committee", "Model Risk Management", "IFRS 9; OSFI E-23",
    "IND", "", "BKT", "Model outputs, default and loss history", "ATT-39")
var("RDA", FRR, AN_, "Finance-risk exposure differences: trend of unexplained differences", "Current vs prior periods", "Unexplained differences",
    "Product, entity", "Trend analysis", "Monthly", "CFO, CRO, CDO", "Risk Finance", "BCBS 239", "IND", "S22", "ANOM", "Finance-risk reconciliation results",
    "ATT-24")
var("RDA", MLI, BT_, "VaR backtesting: actual and hypothetical P&L vs VaR (exceptions)", "P&L vs VaR", "Backtesting exceptions",
    "Enterprise, desk", "Exception counting", "Daily", "Market Risk Committee, OSFI", "Market Risk", "OSFI CAR Chapter 9 (internal models)",
    "REG", "S06", "BKT", "Daily P&L, VaR")
var("RDA", MLI, BT_, "Desk-level P&L attribution test: risk-theoretical vs hypothetical P&L (where internal models are approved)",
    "Risk-theoretical P&L vs hypothetical P&L", "P&L attribution statistics", "Desk", "Statistical tests per OSFI CAR", "Monthly and quarterly",
    "Market Risk Committee, OSFI", "Market Risk / " + PC, "OSFI CAR Chapter 9 (internal models)", "REG", "S06", "BKT", "Risk and P&L vectors")
var("RDA", MLI, DD_, "NII and EVE sensitivity vs limits and prior quarter", "Current vs limits and prior quarter", "NII and EVE sensitivity",
    "Currency, shock scenario", "Driver decomposition (balance sheet, hedges, model changes)", "Monthly", "ALCO, Risk Committee", TREAS,
    "IRRBB management", "IND", "", "DRV", "ALM engine")
var("RDA", ORL, AN_, "Operational losses vs prior period and risk appetite", "Actual vs prior period and appetite", "Operational losses by event type",
    "Event type, business line", "Trend and threshold monitoring", "Monthly and quarterly", "Risk Committee", "Operational Risk",
    "Operational risk appetite", "IND", "", "ANOM", "Loss event database, GL")
var("RDA", DGQ, AN_, "Critical data element quality KPI trend vs thresholds", "Current vs thresholds and prior periods", "Data quality pass rates",
    "CDE, domain", "Threshold monitoring", "Monthly", "Data governance council", CDO, "BCBS 239", "IND", "S22", "ANOM", "Data quality rule results",
    "ATT-24")

# --- Product Control and Valuation --------------------------------------------
var("PCV", TPL, FX_, "Daily flash (front-office estimate) vs official P&L by desk", "Flash vs official", "Daily P&L", "Desk, book",
    "Threshold variance", "Daily", "Desk heads, Product Control", PC, ICFR, "IND", "", "FLUX", "Front-office P&L, official P&L", "ATT-10")
var("PCV", TPL, DD_, "Daily P&L explain: actual vs risk-based explained P&L", "Actual vs explained", "Daily P&L",
    "Desk, risk factor", "Greeks, new trades, carry, reserves, unexplained", "Daily", "Desk heads, Market Risk", PC, ICFR, "IND", "", "DRV",
    "Sensitivities, market moves, trade events", "ATT-10")
var("PCV", TPL, AP_, "Desk revenue vs budget and risk limits (revenue per unit of risk)", "Actual vs budget", "Desk revenue, risk usage",
    "Desk", "Budget variance", "Monthly", "Capital Markets leadership", "Capital Markets Finance", "Management reporting", "IND", "", "FCST",
    "Official P&L, budgets, limits")
var("PCV", IPV, AN_, "Independent price verification: front-office marks vs independent prices", "Front-office marks vs independent prices",
    "Price differences and IPV adjustments", "Instrument, desk", "Tolerance breaches and adjustment analysis", "Monthly",
    "Valuation committee", PC, "IFRS 13; " + ICFR, "IND", "", "ANOM", "Marks, consensus and broker prices", "ATT-10")
var("PCV", IPV, WK_, "Valuation adjustments walk (CVA, FVA, bid-offer, model reserves)", "Opening to closing", "Valuation adjustments",
    "Adjustment type, desk", "Walk: market moves, new trades, methodology changes", "Monthly", "Valuation committee", PC, "IFRS 13", "IND", "",
    "WALK", "Valuation adjustment engines")
var("PCV", IPV, WK_, "Day-1 P&L deferral movement", "Opening to closing", "Deferred day-1 P&L", "Desk",
    "Walk: new deferrals, amortisation, releases", "Quarterly", "Controller", PC, "IFRS 7; IFRS 9", "STD", "", "WALK", "Deferral register")
var("PCV", FVH, WK_, "Level 3 instruments movement analysis", "Opening to closing", "Level 3 balances",
    "Instrument class", "Walk: purchases, sales, transfers, gains and losses", "Quarterly", "Controller, Audit Committee", PC, "IFRS 13", "STD", "",
    "WALK", "Level 3 inventory")

# --- Treasury ---------------------------------------------------------------
var("TRE", "Manage and reconcile cash positions", AP_, "Cash forecast vs actual (daily liquidity position)", "Forecast vs actual",
    "Net cash position by currency", "Currency, account", "Forecast accuracy", "Daily", "Treasury", TOPS, "Liquidity management", "IND", "",
    "FCST", "Cash forecasts, settlement balances")
var("TRE", "Manage and reconcile cash positions", AN_, "Intraday liquidity usage vs limits and prior period", "Actual vs limits",
    "Intraday liquidity metrics", "Payment system, currency", "Threshold monitoring", "Daily", "Treasury, ALCO", TOPS, "Intraday liquidity monitoring",
    "IND", "", "ANOM", "Payment system data")
var("TRE", "Process and oversee debt and investment transactions", DD_, "Wholesale funding cost and mix vs plan", "Actual vs plan and prior year",
    "Funding spreads, volumes, mix", "Instrument, currency, tenor", "Rate and volume decomposition", "Monthly", "ALCO", TREAS, "Funding plan",
    "IND", "", "DRV", "Funding register, market spreads")
var("TRE", "Process and oversee debt and investment transactions", AP_, "Funding issuance vs funding plan", "Actual vs plan",
    "Issuance by instrument, currency and tenor", "Instrument", "Plan tracking", "Monthly", "ALCO", TREAS, "Funding plan", "IND", "", "FCST",
    "Funding register, plan")
var("TRE", "Process and oversee debt and investment transactions", FX_, "Hedge ineffectiveness by hedge programme vs prior quarter",
    "Current vs prior quarter", "Hedge ineffectiveness", "Hedge programme", "Threshold flux", "Quarterly", "Controller, ALCO", TREAS,
    "IFRS 9 / IAS 39 hedge accounting", "IND", "", "FLUX", "Hedge effectiveness results")
var("TRE", "Process and oversee debt and investment transactions", WK_, "Liquidity portfolio yield and unrealised gains and losses (AOCI) movement",
    "Opening to closing", "Portfolio yield, AOCI", "Portfolio", "Walk: rates, spreads, purchases, sales, maturities", "Monthly", "ALCO", TREAS,
    "IFRS 9", "IND", "", "WALK", "Treasury subledger")
var("TRE", "Process and oversee debt and investment transactions", FX_, "Asset encumbrance movement", "Current vs prior quarter",
    "Encumbered and unencumbered assets", "Asset class", "Threshold flux", "Quarterly", "ALCO", TREAS, "Liquidity risk management", "IND", "",
    "FLUX", "Collateral and pledging records")
var("TRE", "Process and oversee foreign currency transactions", DD_, "Structural FX position and capital ratio FX sensitivity vs target",
    "Actual vs target hedge", "Net investment, hedge ratio, CET1 ratio sensitivity", "Currency", "Sensitivity decomposition", "Monthly", "ALCO",
    TREAS, "Capital management", "IND", "", "DRV", "Net investment, hedges, RWA by currency")

# --- Regulatory Reporting, Capital and Liquidity ------------------------------
var("REG", CLL, WK_, "CET1 ratio walk", "Opening to closing and vs plan", "CET1 capital, RWA, CET1 ratio", "Enterprise",
    "Walk: earnings, dividends, share issuance and buybacks, RWA by driver, AOCI, FX, regulatory changes", "Quarterly",
    EXEC + ", OSFI", TREAS + " / " + RGR, "OSFI BCAR; capital management", "IND", "S01", "WALK", "BCAR, capital plan", "ATT-15, ATT-25")
var("REG", CLL, WK_, "RWA flow analysis by driver (credit, market, operational)", "Opening to closing",
    "RWA", "Risk type, segment", "Walk: book size, book quality, model updates, methodology and policy, acquisitions and disposals, FX",
    "Quarterly", "CFO, CRO, OSFI", RGR, "OSFI BCAR; Pillar 3", "IND", "S04", "WALK", "BCAR, RWA engines", "ATT-15, ATT-19")
var("REG", CLL, WK_, "Leverage ratio walk", "Opening to closing", "Tier 1 capital, leverage exposure", "Enterprise",
    "Walk: capital drivers vs exposure drivers", "Quarterly", "CFO, OSFI", RGR, "OSFI leverage requirements", "IND", "S01", "WALK", "Leverage return",
    "ATT-15")
var("REG", CLL, WK_, "LCR walk", "Opening to closing", "HQLA, net cash outflows, LCR", "Enterprise, currency",
    "Walk: HQLA, outflows, inflows", "Monthly", "ALCO, OSFI", TREAS, "OSFI LAR", "IND", "S01; S02", "WALK", "LCR return", "ATT-15")
var("REG", CLL, WK_, "NSFR walk", "Opening to closing", "Available and required stable funding", "Enterprise",
    "Walk: funding and asset drivers", "Quarterly", "ALCO, OSFI", TREAS, "OSFI LAR", "IND", "S01", "WALK", "NSFR return", "ATT-15")
var("REG", CLL, WK_, "TLAC ratio walk", "Opening to closing", "TLAC, TLAC ratio", "Enterprise",
    "Walk: issuance, maturities, capital, RWA", "Quarterly", "ALCO, OSFI", TREAS, "OSFI TLAC requirements", "IND", "", "WALK", "TLAC return")
var("REG", CLL, AP_, "Capital plan vs actual (issuance, buybacks, dividends)", "Actual vs plan", "Capital actions and ratios", "Enterprise",
    "Plan tracking", "Quarterly", "Board, ALCO", TREAS, "Capital management (ICAAP)", "IND", "", "FCST", "Capital plan, actuals", "ATT-25")
var("REG", OPR, RE_, "Pre-filing analytical review of OSFI returns (period-over-period movements explained)", "Current vs prior period",
    "M4, P3, K4, BCAR, leverage and liquidity return lines", "Return, line", "Threshold movement review and validation edits",
    "Each filing", "Regulatory Reporting leadership", RGR, "OSFI returns; assurance guideline", "IND", "S01; S03", "EDIT", "Returns, GL",
    "ATT-18, ATT-15, ATT-44")
var("REG", OPR, AN_, "Large exposures vs limits and movement", "Current vs limits and prior quarter", "Exposures to counterparty groups",
    "Counterparty group", "Limit monitoring", "Quarterly", "Risk Committee", RGR, "OSFI large exposure limits", "IND", "", "ANOM",
    "Large exposures return")
var("REG", P3D, FX_, "Pillar 3 key metrics movement commentary", "Current vs prior quarter", "Key metrics (capital, RWA, leverage, liquidity)",
    "Template", "Threshold movement commentary", "Quarterly", "Disclosure Committee", RGR, "OSFI Pillar 3 Disclosure Guideline; Basel DIS20 (KM1)", "REG", "S04; S25",
    "FLUX", "Pillar 3 templates", "ATT-19")
var("REG", DIU, FX_, "Insured deposits and premium inputs vs prior year", "Current vs prior year", "Insured deposits, premium scoring inputs",
    "Deposit category", "Threshold flux", "Annual", "CFO", RGR, "CDIC by-laws", "IND", "", "FLUX", "CDIC returns", "ATT-21")
var("REG", USR, RE_, "FR Y-9C and Call Report edit checks (validity and quality edits) with explanations", "Current vs prior period and edit rules",
    "Schedule lines", "Schedule, line", "Regulator edit checks", "Quarterly", "US CFO", "US Regulatory Reporting", "Federal Reserve FR Y-9C; FFIEC Call Report",
    "IND", "S21", "EDIT", "FR Y-9C, Call Report", "ATT-27, ATT-28")
var("REG", USR, RE_, "FR Y-14 data quality: anomalies and breaks vs FR Y-9C", "Current vs prior period and FR Y-9C", "Y-14 schedules",
    "Schedule, portfolio", "Edit checks and reconciliation tolerances", "Monthly and quarterly", "US CFO", "US Regulatory Reporting",
    "Federal Reserve FR Y-14", "IND", "S12", "EDIT", "FR Y-14, FR Y-9C", "ATT-26")
var("REG", USR, BT_, "Stress test projections vs actual results (US stress test and ICAAP)", "Projections vs realised", "PPNR, losses, capital",
    "Portfolio, line", "Projection backtest", "Annual", "Board, Risk Committee", "Stress Testing", "Federal Reserve stress test (Category III); ICAAP",
    "IND", "S11", "BKT", "Stress test projections, actuals", "ATT-30, ATT-25")
var("REG", BDR, FX_, "Broker-dealer net capital and customer reserve movements", "Current vs prior period", "Net capital, reserve requirement",
    "Entity", "Threshold flux", "Weekly and monthly", "Broker-dealer CFO", "Broker-Dealer Finance", "SEC Rules 15c3-1 and 15c3-3", "IND", "S19",
    "FLUX", "Net capital and reserve computations", "ATT-33")
var("REG", CLM, DD_, "Financed emissions year over year (exposure vs emissions-intensity drivers)", "Current vs prior year",
    "Financed emissions", "Sector, geography", "Attribution decomposition", "Annual", "Sustainability committee", "Sustainability Finance",
    "OSFI Climate Risk Returns; Guideline B-15", "IND", "S05; S24", "DRV", "Climate risk returns, loan book", "ATT-23")

# --- Tax --------------------------------------------------------------------
var("TAX", TWP, DD_, "Effective tax rate vs plan and prior year", "Actual vs plan and prior year", "Effective tax rate",
    "Entity, jurisdiction", "Statutory-to-effective driver decomposition", "Quarterly", "CFO, Audit Committee", TAXF, "IAS 12", "IND", "",
    "DRV", "Tax provision, pre-tax income", "ATT-10")
var("TAX", "Reconciliation of direct tax accounts", DD_, "Tax provision vs cash taxes paid", "Provision vs cash", "Current tax expense, cash taxes",
    "Jurisdiction", "Timing decomposition", "Quarterly", "CFO", TAXF, "IAS 12", "IND", "", "DRV", "Tax provision, payments")
var("TAX", "Calculation of deferred taxes on an annual basis", WK_, "Deferred tax movement analysis (P&L, OCI, equity)", "Opening to closing", "Deferred tax assets and liabilities",
    "Temporary difference, entity", "Walk by source of movement", "Quarterly", "Controller", TAXF, "IAS 12", "STD", "", "WALK", "Deferred tax roll-forward")
var("TAX", "Preparation of annual provision to return reconciliation", DD_, "Provision-to-return true-up analysis by item", "Provision vs return",
    "True-up amounts", "Entity, item", "Item-level decomposition", "Annual", "Controller", TAXF, "IAS 12", "IND", "", "DRV", "Provision, filed returns",
    "ATT-35")
var("TAX", "Tax planning data support and analytics", AP_, "Pillar Two top-up tax and GloBE ETR by jurisdiction vs estimate", "Actual vs estimate",
    "GloBE ETR, top-up tax", "Jurisdiction", "Jurisdictional variance", "Quarterly and annual", "CFO, Audit Committee", TAXF,
    "Global Minimum Tax Act (Pillar Two)", "IND", "S20", "FCST", "GloBE computations", "ATT-36")
var("TAX", TWP, FX_, "Non-recoverable indirect tax cost vs plan", "Actual vs plan and prior year", "GST/HST/QST and US sales tax cost",
    "Entity, tax type", "Threshold flux", "Quarterly", "CFO", TAXF, "Excise Tax Act", "IND", "", "FLUX", "Indirect tax returns, GL")
var("TAX", "Monitor intercompany transactions and financial results", FX_, "Jurisdictional profit mix vs prior year (CbCR view)", "Current vs prior year",
    "Profit, tax, employees by jurisdiction", "Jurisdiction", "Threshold flux", "Annual", "Tax committee", TAXF, "CbCR rules", "IND", "", "FLUX",
    "CbC data")

# --- Acquire to Retire --------------------------------------------------------
var("A2R", "Depreciation run", FX_, "Depreciation and amortisation vs plan and prior year", "Actual vs plan and prior year", "D&A",
    "Asset class, segment", "Threshold flux", "Monthly", "Controller", A2RF, "IAS 16; IAS 38", "IND", "", "FLUX", "Fixed asset register, GL")
var("A2R", "Project Accounting", AP_, "Capital expenditure vs budget by project", "Actual vs budget and forecast", "Capex",
    "Project, programme", "Budget variance with forecast-to-complete", "Monthly", "Investment committee", A2RF, "Investment governance", "IND", "",
    "FCST", "Project ledger, budgets")
var("A2R", "Lease Accounting (Capital and Operating)", DD_, "Premises and lease cost vs plan (IFRS 16 depreciation and interest vs rent budget)",
    "Actual vs plan", "Lease depreciation, interest, occupancy cost", "Location, segment", "Driver decomposition", "Monthly", "Real estate, CFO",
    A2RF, "IFRS 16", "IND", "", "DRV", "Lease system, GL")
var("A2R", "Asset impairment", FX_, "Impairments and write-downs vs prior year", "Current vs prior year", "Impairment charges", "Asset class, CGU",
    "Threshold flux", "Quarterly", "Controller", FR, "IAS 36", "IND", "", "FLUX", "Impairment tests, GL")
var("A2R", "Project Accounting", AP_, "Capitalised software amortisation vs plan", "Actual vs plan", "Software amortisation", "Programme",
    "Plan variance", "Monthly", "Technology finance", A2RF, "IAS 38", "IND", "", "FCST", "Fixed asset register, plan")

# --- Source to Pay -----------------------------------------------------------
var("S2P", "Key Supplier Management", AP_, "Third-party spend vs budget by category", "Actual vs budget", "Third-party spend",
    "Category, vendor, cost centre", "Budget variance", "Monthly", "Procurement, CFO", APF, "Spend control", "IND", "", "FCST", "AP, PO, budgets")
var("S2P", "Invoice validation", AN_, "Purchase price variance: invoice price vs PO or contract price", "Invoice vs PO and contract",
    "Unit prices", "Vendor, item", "Exception analysis", "Monthly", "Procurement", APF, "Spend control", "IND", "", "ANOM", "Invoices, POs, contracts")
var("S2P", "Month end accruals", FX_, "Accrual accuracy: accruals vs subsequent actual invoices", "Accrual vs actual", "Accrued amounts",
    "Vendor, cost centre", "Threshold flux", "Monthly", "Controller", APF, ICFR, "IND", "", "FLUX", "Accrual schedules, invoices", "ATT-10")
var("S2P", "Payment processing", AN_, "Payment KPIs (days payable, on-time payment rate, duplicate payment rate) vs target", "Actual vs target",
    "Payment KPIs", "Entity, vendor segment", "KPI monitoring", "Monthly", "Procurement, Controller", APF, "Payables performance", "IND", "", "ANOM",
    "AP payments")
var("S2P", "Expense reimbursement", AN_, "Employee expense trends and policy exceptions", "Current vs prior periods and policy", "Expense claims",
    "Category, cost centre, employee", "Outlier detection", "Monthly", "Controller", APF, "Expense policy", "IND", "", "ANOM", "Expense system")
var("S2P", "Create RFI/RFP/RFQ", DD_, "Negotiated sourcing savings vs baseline prices", "Awarded prices vs baseline",
    "Savings by sourcing event", "Category, vendor", "Price vs volume decomposition", "Quarterly", "Procurement, CFO", APF, "Spend control", "IND", "",
    "DRV", "Sourcing events, baseline prices, PO volumes")
var("S2P", "PO creation", AN_, "Non-PO and after-the-fact PO spend vs policy target", "Actual vs target and prior periods",
    "Share of spend without a prior PO", "Vendor, cost centre", "KPI monitoring", "Monthly", "Procurement, Controller", APF, "Procurement policy",
    "IND", "", "ANOM", "AP invoices, PO dates")
var("S2P", "Key Supplier Management", FX_, "Vendor concentration and spend shifts vs prior year", "Current vs prior year", "Spend by vendor",
    "Vendor, category", "Concentration analysis", "Quarterly", "Procurement, third-party risk", APF, "Third-party risk", "IND", "", "FLUX", "AP spend")

# --- Investor Relations ------------------------------------------------------
var("IR", "Support for preparation of Materials", EB_, "Actual vs analyst consensus (EPS, revenue, PCL, expenses, CET1; by segment)",
    "Actual vs consensus", "Key results lines", "Enterprise, segment", "Beat and miss analysis", "Quarterly", EXEC, "Investor Relations",
    "Market communication", "IND", "", "BENCH", "Consensus estimates, results")
var("IR", "Support for preparation of Materials", EB_, "Actual vs disclosed financial objectives and guidance", "Actual vs objectives",
    "Adjusted EPS growth, ROE, operating leverage, CET1", "Enterprise", "Objective tracking", "Quarterly and annual", EXEC, "Investor Relations",
    "Continuous disclosure", "IND", "", "BENCH", "Results, published objectives")
var("IR", "Support for preparation of Materials", DD_, "MD&A results drivers: reported and adjusted, quarter over quarter and year over year, by segment",
    "Current vs prior quarter and prior year", "Revenue, PCL, expenses, net income", SEGS, "Driver commentary", "Quarterly", "Disclosure Committee",
    "Financial Reporting / Investor Relations", "Continuous disclosure; IFRS 8", "IND", "S07", "DRV", "Segment results", "ATT-08")
var("IR", "Support for preparation of Materials", FX_, "Non-GAAP adjusting items trend by item", "Current vs prior periods", "Adjusting items",
    "Item, segment", "Threshold flux", "Quarterly", "Disclosure Committee", "Financial Reporting / Investor Relations", "NI 52-112", "IND", "S14",
    "FLUX", "Adjusting items register", "ATT-14")
var("IR", "Support for preparation of Materials", FX_, "Dividend payout ratio vs target range", "Actual vs target range", "Dividend payout ratio",
    "Enterprise", "Range monitoring", "Quarterly", "Board", "Investor Relations / " + TREAS, "Capital management", "IND", "", "FLUX",
    "Dividends, net income")
var("IR", "Conduct Analyst Calls", EB_, "Quarterly peer comparison for earnings materials", "Bank vs peers", "Key metrics", "Enterprise, segment",
    "Peer ranking", "Quarterly", EXEC, "Investor Relations", "Market communication", "IND", "", "BENCH", "Peer disclosures")
var("IR", "Shareholder Response", EB_, "Shareholder return metrics (total shareholder return, dividend yield) vs peers", "Bank vs peers",
    "TSR, dividend yield", "Enterprise", "Peer comparison", "Quarterly", "Board", "Investor Relations", "Board oversight", "IND", "", "BENCH",
    "Market data")

# --- Wealth and Insurance ----------------------------------------------------
var("WIS", AMF, WK_, "AUM and AUA walk", "Opening to closing", "AUM, AUA", "Business, product, channel",
    "Walk: net flows, market movement, FX, acquisitions and divestitures", "Monthly", "Wealth leadership", "Wealth Finance", "Management reporting",
    "IND", "", "WALK", "Platform and custody records")
var("WIS", AMF, DD_, "Fee yield (fee revenue / average AUM) vs prior quarter and plan", "Actual vs plan and prior quarter", "Fee yield",
    "Product, channel", "Rate vs mix decomposition", "Quarterly", "Wealth leadership", "Wealth Finance", "Management reporting", "IND", "", "DRV",
    "Fee revenue, average AUM")
var("WIS", WCA, AP_, "Net new assets and client flows vs plan", "Actual vs plan", "Net new assets", "Channel, advisor", "Plan variance",
    "Monthly", "Wealth leadership", "Wealth Finance", "Management reporting", "IND", "", "FCST", "Client flow data")
var("WIS", WCA, DD_, "Brokerage trading volumes and commission revenue vs plan", "Actual vs plan and prior year", "Commission revenue, volumes",
    "Channel", "Volume vs rate decomposition", "Monthly", "Wealth leadership", "Wealth Finance", "Management reporting", "IND", "", "DRV",
    "Trade volumes, GL")
var("WIS", INS, DD_, "Insurance service result: expected vs actual claims and expenses (experience variance)", "Expected vs actual",
    "Insurance service result", "Portfolio", "Experience variance analysis", "Quarterly", "Insurance leadership, Appointed Actuary",
    "Insurance Finance", "IFRS 17", "IND", "", "DRV", "IFRS 17 engine", "ATT-38")
var("WIS", INS, WK_, "CSM analysis of change", "Opening to closing", "Contractual service margin", "Portfolio, cohort",
    "Walk: new business, accretion, experience, assumption changes, release", "Quarterly", "Insurance leadership", "Insurance Finance", "IFRS 17",
    "STD", "", "WALK", "IFRS 17 engine")
var("WIS", INS, DD_, "Insurance investment result and asset-liability mismatch", "Actual vs plan and prior quarter", "Investment result",
    "Portfolio", "Driver decomposition", "Quarterly", "Insurance leadership", "Insurance Finance", "IFRS 17; IFRS 9", "IND", "", "DRV",
    "Investment system, IFRS 17 engine")

# --- Banking Operations ------------------------------------------------------
var("OPS", CRD, AN_, "Fraud losses vs plan and prior period by channel", "Actual vs plan and prior period", "Fraud losses", "Channel, product",
    "Trend and threshold monitoring", "Monthly", "Fraud committee", "Fraud Operations", "Operational risk", "IND", "", "ANOM", "Fraud case system, GL")
var("OPS", CRD, DD_, "Card interchange revenue and rewards cost ratio vs plan", "Actual vs plan", "Interchange, rewards cost", "Product",
    "Volume vs rate decomposition", "Monthly", "Cards leadership", "Cards Finance", "Management reporting", "IND", "", "DRV", "Card platform, rewards ledger")
var("OPS", DEP, AP_, "Fee waivers and reversals vs plan", "Actual vs plan and prior period", "Fee waivers and reversals", "Product, channel",
    "Plan variance with prior-period trend", "Monthly", "Retail leadership", "Segment Finance", "Management reporting", "IND", "", "FCST", "Fee engine")
var("OPS", PAY, AN_, "Suspense and clearing account balance trend and ageing", "Current vs prior periods", "Open items", "Account, team",
    "Ageing and trend", "Daily and monthly", "Operations leadership, Controller", "Payments Operations", ICFR, "IND", "", "ANOM",
    "Suspense account data", "ATT-11")
var("OPS", PAY, AN_, "Payment exceptions trend (rejects, returns, repairs)", "Current vs prior periods", "Exception counts and values",
    "Rail, product", "Trend monitoring", "Daily and monthly", "Operations leadership", "Payments Operations", "Operational resilience", "IND", "",
    "ANOM", "Payment systems")

# --- Added after independent verification (2026-12-08): coverage gaps -----
var("REG", USR, WK_, "US IHC CET1 ratio walk and stress capital buffer headroom", "Opening to closing and vs requirement",
    "CET1 capital, RWA, CET1 ratio vs minimum plus stress capital buffer", "US IHC, US bank",
    "Walk: earnings, distributions, capital actions, RWA drivers; headroom to requirement", "Quarterly", "US IHC board, Federal Reserve",
    "US Regulatory Reporting / US Treasury", "Federal Reserve capital rules; stress capital buffer", "IND", "S11; S26", "WALK",
    "FR Y-9C HC-R, capital plan", "ATT-27, ATT-30")

# ---------------------------------------------------------------------------
# 5. Attestations
#    (id, name, level, signatory, recipient, frequency, what, evidenced by,
#     requirement, basis, sources, agent support)
# ---------------------------------------------------------------------------
L1, L2_, L3, L4, L5 = ("L1 Account and data owner", "L2 Control and process owner", "L3 Function and segment head",
                       "L4 Disclosure Committee and Audit Committee", "L5 CEO and CFO (external)")
LR = "Regulatory (entity or return level)"
ATTS = [
    ("ATT-01", "NI 52-109 annual certificates (DC&P and ICFR)", L5, "CEO and CFO", "Canadian Securities Administrators",
     "Annual", "Filings fairly present; DC&P and ICFR designed and effective", "Sub-certifications (ATT-09), control results (ATT-10), all P1 reconciliations",
     "NI 52-109", "REG", "S07; S09", "Assemble evidence pack; check every sub-certification and key reconciliation is signed"),
    ("ATT-02", "NI 52-109 interim certificates", L5, "CEO and CFO", "Canadian Securities Administrators",
     "Quarterly", "Interim filings fairly present; DC&P and ICFR design", "Quarterly sub-certifications and close evidence",
     "NI 52-109", "IND", "", "Quarterly evidence pack and open-issue list"),
    ("ATT-03", "SOX section 302 certifications (annual report on Form 40-F)", L5, "CEO and CFO", "US SEC",
     "Annual", "Report accurate; disclosure controls and ICFR evaluated", "Same evidence as ATT-01",
     "Securities Exchange Act of 1934 (SOX 302)", "REG", "S09", "Shared evidence pack with ATT-01"),
    ("ATT-04", "SOX section 906 certifications", L5, "CEO and CFO", "US SEC",
     "Annual", "Report complies with Exchange Act and fairly presents", "Same evidence as ATT-01",
     "SOX 906", "IND", "", "Shared evidence pack with ATT-01"),
    ("ATT-05", "Management's annual report on ICFR (COSO 2013)", L5, "Management (CEO and CFO)", "Shareholders, CSA, SEC",
     "Annual", "ICFR effective at year-end", "ICFR testing results, deficiency evaluation, key reconciliations and review controls",
     "SOX 404(a); NI 52-109", "REG", "S07; S09", "Deficiency aggregation and evidence completeness check"),
    ("ATT-06", "External auditor's opinion on ICFR (integrated audit)", L4, "Shareholders' auditor", "Shareholders, SEC",
     "Annual", "Auditor opinion on ICFR effectiveness", "Management evidence (ATT-05) and auditor testing",
     "SOX 404(b); PCAOB standards", "REG", "S07; S09", "Provide auditor request lists from reconciliation and variance evidence"),
    ("ATT-07", "Management representation letters to the external auditor", L5, "CEO, CFO, Controller", "External auditor",
     "Quarterly review and annual audit", "Completeness of records, disclosures, uncorrected differences", "Audit differences, legal and subsequent events logs",
     "Auditing standards", "IND", "", "Draft letter from open-items and audit-difference registers"),
    ("ATT-08", "Disclosure Committee sign-off of quarterly and annual disclosures", L4, "Disclosure Committee members", "CEO, CFO, Audit Committee",
     "Quarterly", "Disclosures complete and accurate", "Tie-outs of earnings materials, MD&A, Pillar 3, non-GAAP reconciliation",
     "Disclosure policy supporting NI 52-109", "IND", "", "Tie-out status dashboard; unresolved-item list"),
    ("ATT-09", "Sub-certification cascade (segment CFOs, function heads, CRO, General Counsel, CTO)", L3, "Segment and function heads",
     "CEO and CFO", "Quarterly", "Results, controls and known issues in their area", "Management reporting variances and reconciliations in their area",
     "Internal certification process supporting NI 52-109", "IND", "", "Pre-populate certification with open breaks and variances above threshold"),
    ("ATT-10", "Control owner ICFR self-assessment", L2_, "Control owners", "SOX office", "Quarterly",
     "Key controls operated as designed; deficiencies reported", "Reconciliations, flux reviews, IPE evidence",
     "SOX 404 / NI 52-109 programme", "IND", "", "Check each control's evidence exists, is timely and is reviewed"),
    ("ATT-11", "Account owner balance sheet substantiation attestation", L1, "GL account owners and reviewers", "Controller",
     "Monthly or quarterly by risk", "Each account reconciled, reviewed, and reconciling items explained and aged",
     "Balance substantiation and subledger reconciliations", "Reconciliation policy", "IND", "",
     "Auto-certify low-risk matched accounts; route breaks and aged items for human sign-off"),
    ("ATT-12", "GL account ownership and chart of accounts mapping attestation", L1, "Account owners, CoA governance", "Controller",
     "Annual and on change", "Every account has an owner and correct mappings", "CoA and mapping reconciliations",
     "Reconciliation and CoA policy", "IND", "", "List unowned or unmapped accounts"),
    ("ATT-13", "Audit Committee review and approval of financial statements and MD&A", L4, "Audit Committee", "Board",
     "Quarterly", "Approve financial statements and MD&A", "Disclosure Committee pack (ATT-08), auditor reports",
     "Board mandate; securities law", "IND", "", "Board pack assembly"),
    ("ATT-14", "Non-GAAP and other financial measures review", L4, "Disclosure Committee", "CFO",
     "Quarterly", "Measures labelled, reconciled to most directly comparable IFRS measure", "Non-GAAP reconciliation",
     "NI 52-112", "REG", "S14", "Recompute adjusted measures and check labels"),
    ("ATT-15", "Senior management attestation on capital, leverage and liquidity returns", LR, "Authorised senior officer (e.g., CFO)",
     "OSFI", "Quarterly (liquidity: quarter-end month)", "Returns prepared under effective controls and accurate",
     "BCAR, leverage, LCR, NSFR and NCCF reconciliations and movement reviews",
     "OSFI Assurance on Capital, Leverage and Liquidity Returns guideline", "REG", "S01; S02",
     "Evidence pack per return; edit and movement review status"),
    ("ATT-16", "Internal audit opinion on capital and liquidity return processes", LR, "Chief Auditor", "OSFI",
     "Periodic, per OSFI guideline (cycle to confirm)", "Processes and controls over key returns", "Return reconciliations and controls",
     "OSFI assurance guideline", "REG", "S01; S02; S03", "Provide control and reconciliation evidence"),
    ("ATT-17", "External audit opinion on key ratio numerators and denominators", LR, "External auditor", "OSFI",
     "Annual (to confirm against the guideline)", "Numerator and denominator of key ratios", "BCAR, leverage and liquidity reconciliations",
     "OSFI assurance guideline", "REG", "S01; S02", "Provide reconciliation evidence and lineage"),
    ("ATT-18", "Sign-off of other OSFI returns (M4, P3, K4 and others)", LR, "Report owner and approver", "OSFI (filing system)",
     "Per filing", "Return accurate and reviewed", "Return-to-GL reconciliations and movement reviews",
     "OSFI reporting requirements", "IND", "S03", "Pre-filing checklist and edit status"),
    ("ATT-19", "Pillar 3 disclosure senior officer attestation", LR, "Senior officer", "Board / public",
     "Quarterly", "Pillar 3 prepared under board-approved internal controls", "Pillar 3 tie-outs to returns",
     "OSFI Pillar 3 Disclosure Guideline (attestation wording to verify)", "IND", "S04", "Template-to-return tie-out evidence"),
    ("ATT-20", "CDIC Data and System Requirements certification of compliance", LR, "Authorised officer (typically CFO)", "CDIC",
     "Annual", "Institution has DSR capabilities in all material respects", "Deposit data extract reconciliations",
     "CDIC Data and System Requirements By-law", "REG", "S13", "Extract completeness and accuracy evidence"),
    ("ATT-21", "CDIC returns sign-off (insured deposits, premium reporting)", LR, "Authorised officer", "CDIC",
     "Annual", "Returns accurate", "Deposit reconciliations", "CDIC by-laws", "IND", "", "Return-to-system reconciliation evidence"),
    ("ATT-22", "Unclaimed balances annual return sign-off", LR, "Authorised officer", "Bank of Canada",
     "Annual", "Unclaimed balances transferred and reported", "Dormancy and transfer reconciliation", "Bank Act s.438", "REG", "S18",
     "Dormancy population and notice evidence"),
    ("ATT-23", "Climate Risk Returns and climate disclosure sign-off", LR, "Senior officer", "OSFI / public",
     "Annual", "Climate returns and disclosures accurate", "Climate return tie-outs and financed emissions analysis",
     "OSFI Climate Risk Returns; Guideline B-15", "IND", "S05; S24", "Exposure tie-out and emissions data lineage"),
    ("ATT-24", "BCBS 239 data owner attestations and self-assessment", L1, "Data owners, CDO", "Risk Committee / OSFI",
     "Annual and quarterly", "CDE quality, lineage and controls", "Data quality, lineage and finance-risk reconciliations",
     "BCBS 239 principles (RDARR)", "IND", "S22", "CDE scorecards and lineage coverage"),
    ("ATT-25", "ICAAP approval", LR, "Senior management and Board", "OSFI",
     "Annual", "Internal capital adequacy assessment", "Capital walks and stress tests", "OSFI ICAAP expectations", "IND", "",
     "Capital walk and plan-vs-actual evidence"),
    ("ATT-26", "FR Y-14 CFO attestation (A, Q, M)", LR, "CFO of the US IHC", "Federal Reserve",
     "Per FR Y-14 submission cycle (to confirm)", "Conformance with instructions, material accuracy, internal controls",
     "FR Y-14 to GL and FR Y-9C reconciliations", "FR Y-14 attestation rule (applicability to a Category III IHC to confirm)", "REG", "S11; S12",
     "Reconciliation and edit evidence by schedule"),
    ("ATT-27", "FR Y-9C signature", LR, "CFO of the US IHC", "Federal Reserve", "Quarterly", "Report accurate",
     "FR Y-9C to GL reconciliation and edit review", "FR Y-9C instructions", "IND", "", "Edit explanations and tie-outs"),
    ("ATT-28", "Call Report CFO signature and directors' attestation", LR, "CFO and directors of the national bank", "OCC / FFIEC",
     "Quarterly", "Report correct", "Call Report to GL reconciliation and edit review", "FFIEC Call Report instructions", "REG", "S21",
     "Edit explanations and tie-outs"),
    ("ATT-29", "FDICIA Part 363 management report (ICFR)", LR, "CEO and CFO of the insured bank", "FDIC, OCC",
     "Annual", "Management's assessment of ICFR and compliance with designated laws", "Bank-level ICFR evidence",
     "12 CFR Part 363", "REG", "S15", "Bank-level control and reconciliation evidence"),
    ("ATT-30", "Capital plan and stress test approvals (US IHC)", LR, "Board of the US IHC", "Federal Reserve",
     "Annual", "Capital plan and stress test results", "Stress test jump-off reconciliations and backtests",
     "Federal Reserve capital plan and stress test rules", "REG", "S11", "Jump-off tie-out evidence"),
    ("ATT-31", "Resolution plan approvals", LR, "Board", "Federal Reserve, FDIC", "Per plan cycle", "Resolution plan",
     "Legal entity financial reconciliations", "US resolution planning rules", "IND", "", "Entity data tie-outs"),
    ("ATT-32", "Swap dealer chief compliance officer annual report certification (where registered)", LR, "CCO or CEO",
     "CFTC", "Annual", "Compliance with swap dealer rules", "Portfolio reconciliation and swap data verification logs",
     "CFTC swap dealer rules", "IND", "S16; S17", "Reconciliation and verification logs"),
    ("ATT-33", "Broker-dealer annual reports: oath or affirmation; compliance or exemption report", LR, "Broker-dealer officer",
     "SEC, FINRA", "Annual", "Financial statements and compliance with financial responsibility rules",
     "Net capital, reserve and securities count reconciliations", "SEC Rule 17a-5", "IND", "S19", "Computation and count evidence"),
    ("ATT-34", "Investment dealer regulatory financial report certification", LR, "Dealer officers", "CIRO",
     "Monthly and annual", "Regulatory financial report accurate", "Dealer GL and client asset reconciliations",
     "CIRO rules", "IND", "", "Report tie-outs and segregation evidence"),
    ("ATT-35", "Tax return certifications (T2, US Form 1120, GST/HST and other returns)", LR, "Authorised signing officer", "CRA, IRS, other authorities",
     "Annual and per return", "Returns correct and complete", "Book-to-tax, indirect tax and withholding reconciliations",
     "Income Tax Act; Internal Revenue Code; Excise Tax Act", "IND", "", "Return-to-GL tie-outs"),
    ("ATT-36", "Pillar Two GloBE Information Return and global minimum tax return", LR, "Designated filing entity", "CRA",
     "Annual (first Canadian filing due 30 June 2026)", "GloBE information and top-up tax", "GloBE data reconciliations",
     "Global Minimum Tax Act", "REG", "S20", "GloBE data-to-financials tie-outs"),
    ("ATT-37", "FATCA, CRS and Qualified Intermediary certifications", LR, "Responsible officer", "CRA, IRS",
     "Annual and periodic", "Due diligence and reporting compliance", "Reportable-account completeness reconciliations",
     "Income Tax Act Parts XVIII and XIX; QI agreement", "IND", "", "Population completeness evidence"),
    ("ATT-38", "Insurance LICAT attestation and Appointed Actuary opinion", LR, "Senior officer; Appointed Actuary", "OSFI",
     "Quarterly and annual", "Capital return and insurance liabilities", "LICAT and IFRS 17 reconciliations",
     "OSFI assurance guideline (insurers); Insurance Companies Act", "IND", "S01", "IFRS 17 roll-forward evidence"),
    ("ATT-39", "Model owner attestations (models in financial and regulatory reporting)", L2_, "Model owners", "Model Risk Committee",
     "Annual", "Model inventory, validation and use", "Model inventory reconciliation and backtests", "OSFI E-23", "IND", "",
     "Inventory and backtest evidence"),
    ("ATT-40", "User access recertification (financial systems)", L2_, "System and application owners", "Technology risk, SOX office",
     "Quarterly", "Access appropriate; leavers removed; SoD respected", "Access and SoD reconciliations", "ICFR (ITGC)", "IND", "",
     "Pre-populate review with HR leaver matches and SoD conflicts"),
    ("ATT-41", "End-user computing attestation", L2_, "Spreadsheet owners", "SOX office", "Quarterly",
     "Key spreadsheets controlled (versions, access, logic checks)", "EUC register reconciliation", "ICFR", "IND", "", "EUC inventory checks"),
    ("ATT-42", "Intercompany balance confirmation", L3, "Legal entity controllers", "Group Controller", "Monthly and quarterly",
     "Intercompany balances agreed with counterparties", "Intercompany matching reconciliations", "Consolidation policy", "IND", "",
     "Auto-confirm matched pairs; route differences"),
    ("ATT-43", "Legal entity statutory accounts sign-off", L3, "Entity directors and controllers", "Entity boards, local regulators",
     "Annual", "Statutory accounts accurate", "Entity tie-outs to group packs", "Local company law", "IND", "", "Entity tie-out evidence"),
    ("ATT-44", "Regulatory report owner sign-off (preparer, reviewer, approver)", L2_, "Report owners", "Head of Regulatory Reporting",
     "Per filing", "Each return reconciled, reviewed and approved", "Return reconciliations and edit reviews", "Regulatory reporting policy",
     "IND", "", "Filing checklist with evidence links"),
]

# ---------------------------------------------------------------------------
# 6. Sources (search-verified on AS_OF; full pages not opened in this session)
# ---------------------------------------------------------------------------
SRC_STATUS = f"Located by web search on {AS_OF}; key facts confirmed from search result excerpts; full page not opened"
SOURCES = [
    ("S01", "OSFI - Assurance on Capital, Leverage and Liquidity Returns Guideline (2022)",
     "https://www.osfi-bsif.gc.ca/en/guidance/guidance-library/assurance-capital-leverage-liquidity-returns-guideline-2022",
     "Scope (BCAR, leverage, LCR, NSFR, NCCF; insurers' capital returns); external audit opinion on the numerator and"
     " denominator of key ratios; senior management attestation on the returns; internal audit opinion on the processes and"
     " controls used to prepare them; Category II and III SMSBs may provide external audit opinions biennially (review cycle"
     " and filing deadline not confirmed)"),
    ("S02", "OSFI - Assurance on Capital, Leverage and Liquidity Returns Guideline: Clarifications",
     "https://osfi-bsif.gc.ca/en/guidance/guidance-library/assurance-capital-leverage-liquidity-returns-guideline-clarifications",
     "Auditor opinion on numerator and denominator separately; liquidity attestation for quarter-end month"),
    ("S03", "OSFI - Reporting Requirements for Deposit-Taking Institutions",
     "https://www.osfi-bsif.gc.ca/en/data-forms/reporting-returns/filing-financial-returns/reporting-requirements-deposit-taking-institutions",
     "M4 Balance Sheet monthly, P3 income statement quarterly, K4 Deposit Liabilities monthly (deposits by sector, due within 30 days);"
     " internal audit opinions OSFI1009/OSFI1016; filing via Regulatory Reporting System"),
    ("S04", "OSFI - Pillar 3 Disclosure Guideline for D-SIBs (2026)",
     "https://www.osfi-bsif.gc.ca/en/guidance/guidance-library/pillar-3-disclosure-guideline-domestic-systemically-important-banks-sibs-2026",
     "Pillar 3 templates (in separate workbook); fixed-format templates"),
    ("S05", "OSFI - Insights from the 2025 Climate Risk Returns; Business Specifications for Climate-Related Risk Returns",
     "https://www.osfi-bsif.gc.ca/en/about-osfi/reports-publications/insights-2025-climate-risk-returns",
     "Climate Risk Returns effective FY2024 for D-SIBs; exposures and financed emissions (Scopes 1-3)"),
    ("S06", "OSFI - CAR 2024 Chapter 9 Market Risk; implementation letter",
     "https://www.osfi-bsif.gc.ca/sites/default/files/2023-12/car24_chpt9.pdf",
     "Revised market risk and CVA chapters effective fiscal Q1-2024; internal models approach (9.6), including backtesting and"
     " P&L attribution test requirements (9.6.3)"),
    ("S07", "BMO Financial Group - 2025 Annual Report, MD&A",
     "https://blue.www.bmo.com/ir/archive/en/bmo_ar2025_MDA.pdf",
     "Four operating segments from Q4 2025; DC&P and ICFR effective; NI 52-109 and Exchange Act certification; KPMG ICFR audit"),
    ("S08", "BMO Financial Group - Q4 2025 Earnings Release",
     "https://www.bmo.com/ir/qtrinfo/1/2025-q4/Q425_EarningsRelease.pdf",
     "Fiscal 2025 results; segment structure"),
    ("S09", "Bank of Montreal - Form 40-F FY2025 exhibit (SEC EDGAR)",
     "https://www.sec.gov/Archives/edgar/data/927971/000119312525307982/d938207dex992.htm",
     "Annual report filed with SEC on Form 40-F; management's report on DC&P and ICFR"),
    ("S10", "Bank of Montreal - Form 6-K Q1 2026 (SEC EDGAR)",
     "https://www.sec.gov/Archives/edgar/data/927971/000092797126000059/bmo-20260131_d2.htm",
     "Operating segments plus Corporate Services"),
    ("S11", "BMO Financial Corp - 2026 Dodd-Frank stress test disclosure",
     "https://www.bmo.com/ir/files/F26%20Files/2026BFCBBNAStressTest.pdf",
     "US IHC is Category III ($250bn+ assets) and subject to supervisory and company-run stress tests"),
    ("S12", "Federal Register - FR Y-14 CFO attestation final rule (81 FR, 21 Jan 2016)",
     "https://www.govinfo.gov/content/pkg/FR-2016-01-21/html/2016-01043.htm",
     "CFO attestation for LISCC firms; proposals to extend; applicability to other categories not confirmed"),
    ("S13", "CDIC - Data Testing and Certification Approach 2025; DSR By-law (SOR/2010-292)",
     "https://www.cdic.ca/wp-content/uploads/Data-Testing-and-Certification-Approach-2025.pdf",
     "Deposit data extract with certification of compliance signed by an authorised officer (typically CFO)"),
    ("S14", "NI 52-112 Non-GAAP and Other Financial Measures Disclosure (OSC unofficial consolidation)",
     "https://osc.ca/sites/default/files/2024-04/ni_20230609_52-112_unofficial-consolidation.pdf",
     "Disclosure conditions for non-GAAP measures, including the most directly comparable measure"),
    ("S15", "12 CFR Part 363 - Annual Independent Audits and Reporting Requirements (eCFR; FDIC summary)",
     "https://www.ecfr.gov/current/title-12/chapter-III/subchapter-B/part-363",
     "Management ICFR report and auditor attestation; asset threshold raised to $5bn from 1 Jan 2026 per search results"),
    ("S16", "17 CFR 23.502 - Portfolio reconciliation (Cornell LII / eCFR)",
     "https://www.law.cornell.edu/cfr/text/17/23.502",
     "Daily for 500+ swaps, weekly for 51-499, quarterly for 50 or fewer (swap dealer counterparties)"),
    ("S17", "17 CFR 45.14 - Correcting errors in swap data and verification (Cornell LII)",
     "https://www.law.cornell.edu/cfr/text/17/45.14",
     "Swap dealers verify every thirty calendar days; others quarterly; errors corrected within seven business days"),
    ("S18", "Bank Act s.438 (Justice Laws); Bank of Canada unclaimed bank balances",
     "https://laws-lois.justice.gc.ca/eng/acts/B-1.01/section-438.html",
     "Transfer of balances inactive for 10 years; notices at 2, 5 and 9 years"),
    ("S19", "SEC - Daily computation of customer and broker-dealer reserve requirements (Rule 15c3-3)",
     "https://www.sec.gov/newsroom/press-releases/2025-95-sec-extends-compliance-date-help-broker-dealers-fully-test-implement-daily-reserve-computation",
     "Weekly to daily computation for in-scope broker-dealers; compliance date extended to 30 June 2026 (later changes not checked)"),
    ("S20", "Canada Revenue Agency - Global minimum tax: get ready to file",
     "https://www.canada.ca/en/services/taxes/excise-taxes-duties-and-levies/global-minimum-tax/get-ready-file.html",
     "GloBE Information Return and global minimum tax return; first filings due 30 June 2026 for 2024 year-ends"),
    ("S21", "FFIEC 031 Call Report form and signature rules (FDIC FIL 2006; FFIEC form)",
     "https://www.ffiec.gov/sites/default/files/data/reporting-forms/FFIEC031_FIL57_202512.pdf",
     "CFO signature and directors' attestation"),
    ("S22", "Basel Committee - BCBS 239 Principles and implementation progress",
     "https://www.bis.org/bcbs/publ/d559.pdf",
     "Risk data aggregation and risk reporting principles; data lineage remains a challenge"),
    ("S24", "OSFI - Guideline B-15 Climate Risk Management (final guideline and consultation response)",
     "https://www.osfi-bsif.gc.ca/en/guidance/guidance-library/osfi-issues-final-guideline-b-15-responds-consultation-feedback",
     "Climate risk management and climate-related financial disclosure expectations for FRFIs (except foreign bank branches);"
     " effective fiscal year-end 2024 for D-SIBs and IAIGs"),
    ("S25", "Basel Framework - DIS: Disclosure requirements (DIS20 overview of risk management, key prudential metrics and RWA)",
     "https://www.bis.org/committees/bcbs/basel-framework/standard/dis?allChapters=true",
     "KM1 key metrics: banks are expected to add narrative commentary explaining any significant change in each metric"
     " compared with previous quarters, including the key drivers"),
    ("S26", "Federal Reserve - 2026 stress capital buffer actions for BMO Financial Corp (press release of 4 February 2026)",
     "https://www.federalreserve.gov/supervisionreg/files/2026-scb-actions-bmo.pdf",
     "In February 2026 the Federal Reserve extended to 1 October 2027 the deadlines for notice of stress capital buffer"
     " requirements calculated in 2026; BMO Financial Corp stays subject to its current stress capital buffer until then"),
    ("S23", "Supplied Finance Process Taxonomy (one-page PDF, seven towers, shared service vs retained)",
     "Uploaded by the user in this session",
     "Tower and L2 process names and delivery model used for every row"),
]

# ---------------------------------------------------------------------------
# 7. Build rows with derived fields, validate
# ---------------------------------------------------------------------------
def build():
    errors = []
    src_ids = {s[0] for s in SOURCES}
    att_ids = {a[0] for a in ATTS}

    recon_rows = []
    counters = Counter()
    for r in RECONS:
        key = (r["tower"], r["l2"])
        if key not in PROCESS_INDEX:
            errors.append(f"Recon process not in taxonomy: {key} ({r['name']})")
            continue
        anchor, model = PROCESS_INDEX[key]
        counters[r["tower"]] += 1
        rid = f"REC-{r['tower']}-{counters[r['tower']]:03d}"
        att = r["attestations"] or (CASCADE if r["priority"] == "P1" else "ATT-11")
        r2 = dict(id=rid, tower_name=TOWERS[r["tower"]], anchor=anchor, model=model,
                  reviewer=REVIEWER[r["priority"]], tolerance=REC_PATTERNS[r["pattern"]][2],
                  pattern_name=REC_PATTERNS[r["pattern"]][0], basis_text=basis_text(r["basis"]), **r)
        r2["attestations"] = att
        recon_rows.append(r2)

    var_rows = []
    counters = Counter()
    for v in VARS:
        key = (v["tower"], v["l2"])
        if key not in PROCESS_INDEX:
            errors.append(f"Variance process not in taxonomy: {key} ({v['name']})")
            continue
        anchor, model = PROCESS_INDEX[key]
        counters[v["tower"]] += 1
        vid = f"VAR-{v['tower']}-{counters[v['tower']]:03d}"
        default_att = "ATT-09" if v["tower"] in ("FPA", "IR") else "ATT-10"
        v2 = dict(id=vid, tower_name=TOWERS[v["tower"]], anchor=anchor, model=model,
                  threshold=VAR_PATTERNS[v["pattern"]][2], pattern_name=VAR_PATTERNS[v["pattern"]][0],
                  basis_text=basis_text(v["basis"], variance=True), **v)
        v2["attestations"] = v["attestations"] or default_att
        var_rows.append(v2)

    order = list(TOWERS)
    recon_rows.sort(key=lambda r: (order.index(r["tower"]), r["id"]))
    var_rows.sort(key=lambda v: (order.index(v["tower"]), v["id"]))

    # validation
    for rows, kind, pats in ((recon_rows, "recon", REC_PATTERNS), (var_rows, "variance", VAR_PATTERNS)):
        seen = set()
        for r in rows:
            if r["id"] in seen:
                errors.append(f"Duplicate id {r['id']}")
            seen.add(r["id"])
            if r["name"] in [x["name"] for x in rows if x is not r]:
                errors.append(f"Duplicate {kind} name: {r['name']}")
            if r["pattern"] not in pats:
                errors.append(f"{r['id']}: bad pattern {r['pattern']}")
            if r["basis"] not in BASIS:
                errors.append(f"{r['id']}: bad basis {r['basis']}")
            if r["basis"] == "REG" and not r["sources"]:
                errors.append(f"{r['id']}: REG basis without source")
            for s in [x.strip() for x in r["sources"].split(";") if x.strip()]:
                if s not in src_ids:
                    errors.append(f"{r['id']}: unknown source {s}")
            for a in re.findall(r"ATT-\d{2}", r["attestations"]):
                if a not in att_ids:
                    errors.append(f"{r['id']}: unknown attestation {a}")
            for f, val in r.items():
                if val in ("", None) and f not in ("sources",):
                    errors.append(f"{r['id']}: empty field {f}")
        if kind == "recon":
            for r in rows:
                if r["priority"] not in PRIORITY:
                    errors.append(f"{r['id']}: bad priority")
    for a in ATTS:
        if a[9] not in BASIS:
            errors.append(f"{a[0]}: bad basis")
        for s in [x.strip() for x in a[10].split(";") if x.strip()]:
            if s not in src_ids:
                errors.append(f"{a[0]}: unknown source {s}")
    if len(att_ids) != len(ATTS):
        errors.append("Duplicate attestation id")
    return recon_rows, var_rows, errors


# ---------------------------------------------------------------------------
# 8. Workbook
# ---------------------------------------------------------------------------
NAVY = "1F3864"
HDR_FILL = PatternFill("solid", fgColor=NAVY)
HDR_FONT = Font(name="Arial", size=10, bold=True, color="FFFFFF")
BODY_FONT = Font(name="Arial", size=9)
BOLD = Font(name="Arial", size=10, bold=True)
TITLE = Font(name="Georgia", size=16, bold=True, color=NAVY)
H2 = Font(name="Georgia", size=12, bold=True, color=NAVY)
THIN = Side(style="thin", color="D9D9D9")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical="top")
EXT_FILL = PatternFill("solid", fgColor="EEF2F8")


def table(ws, headers, rows, widths, ext_col=None):
    ws.append(headers)
    for c in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=c)
        cell.fill, cell.font, cell.alignment, cell.border = HDR_FILL, HDR_FONT, WRAP, BORDER
    for row in rows:
        ws.append(row)
    for r in range(2, ws.max_row + 1):
        ext = ext_col is not None and ws.cell(row=r, column=ext_col).value in EXTENSION
        for c in range(1, len(headers) + 1):
            cell = ws.cell(row=r, column=c)
            cell.font, cell.alignment, cell.border = BODY_FONT, WRAP, BORDER
            if ext:
                cell.fill = EXT_FILL
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{ws.max_row}"
    ws.row_dimensions[1].height = 30


def write_workbook(recon_rows, var_rows, path):
    wb = Workbook()

    # --- Read_Me
    ws = wb.active
    ws.title = "Read_Me"
    ws.column_dimensions["A"].width = 120
    ws.sheet_view.showGridLines = False
    lines = [
        ("Bank reconciliation, variance analysis and attestation inventory", TITLE),
        (f"Corporate finance, end to end, for a Canadian D-SIB with a US IHC (profile modelled on public BMO disclosures). As of {AS_OF}.", BODY_FONT),
        ("", BODY_FONT),
        ("Purpose", H2),
        ("A complete starting inventory for building reconciliation agents and variance-analysis agents. Each row is a candidate agent configuration:"
         " what to compare (Side A vs Side B, or Actual vs comparator), at what grain, how often, with which pattern and tolerance, who prepares and"
         " approves, and which attestation the evidence supports.", BODY_FONT),
        ("", BODY_FONT),
        ("How it maps to the supplied process flows", H2),
        ("Every row carries a Tower and an L2 process. The seven towers and their L2 processes come from the supplied Finance Process"
         " Taxonomy, with its shared-service vs retained split, word for word except four spelling fixes (impairement to impairment,"
         " performance matrices to performance metrics, inquires to inquiries, &Entry to & Entry). A bank needs processes the taxonomy does not hold (product control, prudential"
         " returns, risk-finance data, payments, wealth and insurance); these sit in five bank extension towers (shaded blue), each L2 linked to"
         " the closest taxonomy item. See Process_Map for counts per process and any process with nothing mapped.", BODY_FONT),
        ("", BODY_FONT),
        ("Sheets", H2),
        ("Process_Map: taxonomy and extension processes with live counts of reconciliations and variance analyses.", BODY_FONT),
        ("Recon_Inventory: reconciliations (balance, subledger, transaction, position, data, regulatory, disclosure).", BODY_FONT),
        ("Variance_Inventory: variance analyses (flux, plan/forecast, driver decomposition, walks, backtests, benchmarks, regulatory edits).", BODY_FONT),
        ("Attestations: the certification cascade from account owner to CEO/CFO, plus regulatory and tax attestations, with live counts of"
         " reconciliations and variances that cite each one.", BODY_FONT),
        ("Summary: counts by tower, category, type and priority (formulas).", BODY_FONT),
        ("Codes: agent patterns, default tolerances, basis and priority definitions.", BODY_FONT),
        ("Sources: regulatory and company sources located for this inventory.", BODY_FONT),
        ("", BODY_FONT),
        ("Reading the Basis column", H2),
        ("REG: tied to a regulation or regulator guidance that was located (see Source IDs); on a variance row, the cited source requires that analysis. STD: required by an accounting standard (IFRS / IAS; US GAAP ASC for US entities); on a variance row, the standard requires that movement or reconciliation in the disclosures, while plan, forecast and management analyses are IND."
         " IND: industry practice for this bank profile. The named bank's internal reconciliation and variance inventory is not public, so"
         " IND rows are what such a bank typically runs, not a confirmed list of its controls.", BODY_FONT),
        ("", BODY_FONT),
        ("Exception handling: suggested defaults for every reconciliation", H2),
        ("Suggested defaults, to be set by the bank's reconciliation policy: classify each break as timing (clears in the normal cycle, no entry),"
         " adjustment required (journal needed), or investigate (cause unknown); age open items 0-30, 31-60, 61-90 and 90+ days; escalate at"
         " 60 and 90 days; an unexplained difference blocks sign-off."
         " Dollar escalation thresholds are set by the bank's materiality policy; none are prescribed here.", BODY_FONT),
        ("", BODY_FONT),
        ("Caveats before client or production use", H2),
        ("1. Confirm regulatory applicability with the bank's compliance and regulatory reporting teams; facts are as of " + AS_OF + ".", BODY_FONT),
        ("2. FR Y-14 CFO attestation: the 2016 rule covered LISCC firms; whether it applies to a Category III IHC is to be confirmed.", BODY_FONT),
        ("3. Market risk internal-model tests (P&L attribution, backtesting) apply only to desks approved for internal models.", BODY_FONT),
        ("4. SEC daily reserve computation: compliance date was extended to 30 June 2026; later changes were not checked.", BODY_FONT),
        ("5. Pillar 3 template names and the Pillar 3 attestation wording were not opened; check the OSFI workbook.", BODY_FONT),
        ("6. Frequencies, owners and priorities are typical defaults to be tailored to the bank's policies and risk ratings.", BODY_FONT),
        ("", BODY_FONT),
        ("Regenerate", H2),
        ("Edit build_inventory.py (single source of truth) and run: python3 build_inventory.py. It validates ids, taxonomy links, codes,"
         " source and attestation references, then writes inventory.xlsx and inventory.json.", BODY_FONT),
    ]
    for text, font in lines:
        ws.append([text])
        c = ws.cell(row=ws.max_row, column=1)
        c.font, c.alignment = font, Alignment(wrap_text=True, vertical="top")

    # --- Process_Map
    pm = wb.create_sheet("Process_Map")
    headers = ["Tower code", "Tower", "L2 process", "Delivery model", "Closest item in supplied taxonomy", "# Reconciliations",
               "# Variance analyses", "Coverage check", "Bank extension processes anchored here", "Process type"]
    rows = []
    for t, l2, model in TAXONOMY:
        kind = "Policy or governance" if (t, l2) in POLICY_ONLY else "Operational"
        rows.append([t, TOWERS[t], l2, model, "Is a taxonomy item", None, None, None,
                     "; ".join(anchored_extensions(t, l2)), kind])
    for t, l2, anchor, model in EXT_PROCESSES:
        rows.append([t, TOWERS[t], l2, f"Bank extension (suggested: {model})", anchor, None, None, None, "", "Operational"])
    table(pm, headers, rows, [9, 30, 48, 30, 42, 14, 14, 26, 40, 18], ext_col=1)
    for r in range(2, pm.max_row + 1):
        pm.cell(row=r, column=6).value = f'=COUNTIFS(Recon_Inventory!$B:$B,$A{r},Recon_Inventory!$D:$D,$C{r})'
        pm.cell(row=r, column=7).value = f'=COUNTIFS(Variance_Inventory!$B:$B,$A{r},Variance_Inventory!$D:$D,$C{r})'
        pm.cell(row=r, column=8).value = (f'=IF(F{r}+G{r}>0,"Covered",IF(J{r}="Policy or governance",'
                                          f'"Policy item: none expected",IF(I{r}<>"","Covered by extension tower","Nothing mapped")))')
    last = pm.max_row
    pm.append(["", "Total", "", "", "", f"=SUM(F2:F{last})", f"=SUM(G2:G{last})", "", "", ""])
    for c in range(1, 11):
        pm.cell(row=pm.max_row, column=c).font = BOLD

    # --- Recon_Inventory
    rs = wb.create_sheet("Recon_Inventory")
    headers = ["Rec ID", "Tower code", "Tower", "L2 process", "Closest item in supplied taxonomy", "Delivery model", "Category",
               "Reconciliation", "Side A (source)", "Side B (compared to)", "Match grain / key", "Frequency", "1st-line owner",
               "Reviewer / approver", "Requirement / driver", "Attestations supported", "Basis", "Source IDs",
               "Agent pattern", "Pattern name", "Default tolerance approach", "Priority"]
    rows = [[r["id"], r["tower"], r["tower_name"], r["l2"], r["anchor"], r["model"], r["category"], r["name"], r["side_a"],
             r["side_b"], r["grain"], r["frequency"], r["owner"], r["reviewer"], r["driver"], r["attestations"], r["basis"],
             r["sources"], r["pattern"], r["pattern_name"], r["tolerance"], r["priority"]] for r in recon_rows]
    table(rs, headers, rows, [13, 8, 24, 30, 30, 22, 20, 46, 34, 34, 22, 18, 24, 24, 26, 26, 7, 10, 8, 18, 28, 8], ext_col=2)

    # --- Variance_Inventory
    vs = wb.create_sheet("Variance_Inventory")
    headers = ["Var ID", "Tower code", "Tower", "L2 process", "Closest item in supplied taxonomy", "Delivery model", "Variance type",
               "Variance analysis", "Compared (actual vs)", "Measures", "Dimensions", "Decomposition / method", "Frequency",
               "Audience", "Owner", "Requirement / driver", "Attestations supported", "Basis", "Source IDs", "Agent pattern",
               "Pattern name", "Default threshold approach", "Inputs (data)"]
    rows = [[v["id"], v["tower"], v["tower_name"], v["l2"], v["anchor"], v["model"], v["vtype"], v["name"], v["compared"],
             v["measures"], v["dimensions"], v["method"], v["frequency"], v["audience"], v["owner"], v["driver"],
             v["attestations"], v["basis"], v["sources"], v["pattern"], v["pattern_name"], v["threshold"], v["inputs"]]
            for v in var_rows]
    table(vs, headers, rows, [13, 8, 24, 30, 30, 22, 20, 46, 26, 34, 24, 34, 16, 24, 24, 26, 18, 7, 10, 8, 18, 28, 28], ext_col=2)

    # --- Attestations
    at = wb.create_sheet("Attestations")
    headers = ["Att ID", "Attestation / certification", "Cascade level", "Signatory", "Recipient", "Frequency", "What is attested",
               "Evidenced by", "Requirement", "Basis", "Source IDs", "Agent support", "# Recons citing", "# Variances citing"]
    rows = [list(a) + [None, None] for a in ATTS]
    table(at, headers, rows, [9, 40, 24, 24, 22, 18, 36, 38, 30, 7, 12, 36, 10, 10])
    for r in range(2, at.max_row + 1):
        at.cell(row=r, column=13).value = f'=COUNTIF(Recon_Inventory!$P:$P,"*"&$A{r}&"*")'
        at.cell(row=r, column=14).value = f'=COUNTIF(Variance_Inventory!$Q:$Q,"*"&$A{r}&"*")'

    # --- Summary
    sm = wb.create_sheet("Summary")
    sm.sheet_view.showGridLines = False
    sm["A1"], sm["A1"].font = "Inventory summary (live formulas)", TITLE
    cats = sorted({r["category"] for r in recon_rows})
    vtypes = [FX_, AP_, DD_, WK_, BT_, EB_, RE_, AN_]
    row0 = 3
    sm.cell(row=row0, column=1, value="Reconciliations by tower and category").font = H2
    hdr = ["Tower code", "Tower"] + cats + ["Total", "P1", "P2", "P3"]
    for i, h in enumerate(hdr, start=1):
        c = sm.cell(row=row0 + 1, column=i, value=h)
        c.fill, c.font, c.alignment, c.border = HDR_FILL, HDR_FONT, WRAP, BORDER
    r = row0 + 2
    first = r
    for t in TOWERS:
        sm.cell(row=r, column=1, value=t)
        sm.cell(row=r, column=2, value=TOWERS[t])
        for j, cat in enumerate(cats, start=3):
            sm.cell(row=r, column=j, value=f'=COUNTIFS(Recon_Inventory!$B:$B,$A{r},Recon_Inventory!$G:$G,"{cat}")')
        tc = 3 + len(cats)
        sm.cell(row=r, column=tc, value=f'=COUNTIF(Recon_Inventory!$B:$B,$A{r})')
        for k, p in enumerate(["P1", "P2", "P3"], start=1):
            sm.cell(row=r, column=tc + k, value=f'=COUNTIFS(Recon_Inventory!$B:$B,$A{r},Recon_Inventory!$V:$V,"{p}")')
        r += 1
    sm.cell(row=r, column=2, value="Total").font = BOLD
    for j in range(3, 3 + len(cats) + 4):
        col = get_column_letter(j)
        sm.cell(row=r, column=j, value=f"=SUM({col}{first}:{col}{r - 1})").font = BOLD
    for rr in range(row0 + 2, r + 1):
        for cc in range(1, len(hdr) + 1):
            sm.cell(row=rr, column=cc).border = BORDER
            if sm.cell(row=rr, column=cc).font != BOLD:
                sm.cell(row=rr, column=cc).font = BODY_FONT

    row0 = r + 3
    sm.cell(row=row0, column=1, value="Variance analyses by tower and type").font = H2
    hdr = ["Tower code", "Tower"] + vtypes + ["Total"]
    for i, h in enumerate(hdr, start=1):
        c = sm.cell(row=row0 + 1, column=i, value=h)
        c.fill, c.font, c.alignment, c.border = HDR_FILL, HDR_FONT, WRAP, BORDER
    r = row0 + 2
    first = r
    for t in TOWERS:
        sm.cell(row=r, column=1, value=t)
        sm.cell(row=r, column=2, value=TOWERS[t])
        for j, vt in enumerate(vtypes, start=3):
            sm.cell(row=r, column=j, value=f'=COUNTIFS(Variance_Inventory!$B:$B,$A{r},Variance_Inventory!$G:$G,"{vt}")')
        sm.cell(row=r, column=3 + len(vtypes), value=f'=COUNTIF(Variance_Inventory!$B:$B,$A{r})')
        r += 1
    sm.cell(row=r, column=2, value="Total").font = BOLD
    for j in range(3, 4 + len(vtypes)):
        col = get_column_letter(j)
        sm.cell(row=r, column=j, value=f"=SUM({col}{first}:{col}{r - 1})").font = BOLD
    for rr in range(row0 + 2, r + 1):
        for cc in range(1, len(hdr) + 1):
            sm.cell(row=rr, column=cc).border = BORDER
            if sm.cell(row=rr, column=cc).font != BOLD:
                sm.cell(row=rr, column=cc).font = BODY_FONT

    row0 = r + 3
    sm.cell(row=row0, column=1, value="Totals").font = H2
    totals = [("Reconciliations", "=COUNTA(Recon_Inventory!$A:$A)-1"),
              ("Variance analyses", "=COUNTA(Variance_Inventory!$A:$A)-1"),
              ("Attestations", "=COUNTA(Attestations!$A:$A)-1"),
              ("Reconciliations with Basis = REG", '=COUNTIF(Recon_Inventory!$Q:$Q,"REG")'),
              ("Variance analyses with Basis = REG", '=COUNTIF(Variance_Inventory!$R:$R,"REG")'),
              ("Taxonomy and extension processes with nothing mapped", '=COUNTIF(Process_Map!$H:$H,"Nothing mapped")')]
    for i, (label, f) in enumerate(totals, start=1):
        sm.cell(row=row0 + i, column=2, value=label).font = BODY_FONT
        sm.cell(row=row0 + i, column=3, value=f).font = BOLD
    sm.column_dimensions["A"].width = 10
    sm.column_dimensions["B"].width = 52
    for j in range(3, 20):
        sm.column_dimensions[get_column_letter(j)].width = 14
    sm.row_dimensions[4].height = 45

    # --- Codes
    cd = wb.create_sheet("Codes")
    headers = ["List", "Code", "Name", "Meaning", "Default tolerance or threshold"]
    rows = [["Recon pattern", k, v[0], v[1], v[2]] for k, v in REC_PATTERNS.items()]
    rows += [["Variance pattern", k, v[0], v[1], v[2]] for k, v in VAR_PATTERNS.items()]
    rows += [["Basis", k, k, basis_text(k, variance=True), ""] for k in BASIS]
    rows += [["Priority", k, k, v, REVIEWER[k]] for k, v in PRIORITY.items()]
    rows += [["Cascade level", "", lvl, "Attestation cascade level", ""] for lvl in (L1, L2_, L3, L4, L5, LR)]
    table(cd, headers, rows, [18, 8, 30, 80, 50])

    # --- Sources
    so = wb.create_sheet("Sources")
    headers = ["Source ID", "Title", "URL", "Supports", "Status"]
    rows = [[s[0], s[1], s[2], s[3], SRC_STATUS if s[0] != "S23" else "Supplied by the user"] for s in SOURCES]
    table(so, headers, rows, [9, 50, 60, 70, 40])

    wb.calculation.fullCalcOnLoad = True
    wb.save(path)


def recalc_with_libreoffice(path):
    """Store computed formula values so viewers that do not recalculate still show the counts.
    Skipped when LibreOffice is not installed; Excel recalculates on open either way."""
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        print("LibreOffice not found: workbook saved without cached formula values")
        return
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([soffice, "--headless", "--calc", "--convert-to", "xlsx", "--outdir", tmp, path],
                       check=True, capture_output=True, timeout=300)
        shutil.copyfile(os.path.join(tmp, os.path.basename(path)), path)
    print("Workbook recalculated with LibreOffice")


def main():
    recon_rows, var_rows, errors = build()
    if errors:
        print("VALIDATION FAILED")
        for e in errors:
            print(" -", e)
        sys.exit(1)
    xlsx = os.path.join(HERE, "inventory.xlsx")
    write_workbook(recon_rows, var_rows, xlsx)
    recalc_with_libreoffice(xlsx)
    data = dict(
        meta=dict(as_of=AS_OF, profile="Canadian D-SIB with US IHC (modelled on public BMO disclosures)",
                  counts=dict(reconciliations=len(recon_rows), variance_analyses=len(var_rows), attestations=len(ATTS))),
        towers=TOWERS,
        taxonomy=[dict(tower=t, l2=l2, delivery_model=m) for t, l2, m in TAXONOMY],
        extension_processes=[dict(tower=t, l2=l2, closest_taxonomy_item=a, suggested_model=m) for t, l2, a, m in EXT_PROCESSES],
        codes=dict(recon_patterns={k: dict(name=v[0], meaning=v[1], tolerance=v[2]) for k, v in REC_PATTERNS.items()},
                   variance_patterns={k: dict(name=v[0], meaning=v[1], threshold=v[2]) for k, v in VAR_PATTERNS.items()},
                   basis={k: basis_text(k, variance=True) for k in BASIS}, priority=PRIORITY),
        reconciliations=recon_rows,
        variance_analyses=var_rows,
        attestations=[dict(zip(["id", "name", "level", "signatory", "recipient", "frequency", "what", "evidenced_by",
                                "requirement", "basis", "sources", "agent_support"], a)) for a in ATTS],
        sources=[dict(id=s[0], title=s[1], url=s[2], supports=s[3]) for s in SOURCES],
    )
    with open(os.path.join(HERE, "inventory.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(data, fh, indent=1, ensure_ascii=False)
        fh.write("\n")
    by_tower = Counter(r["tower"] for r in recon_rows)
    by_tower_v = Counter(v["tower"] for v in var_rows)
    print(f"OK: {len(recon_rows)} reconciliations, {len(var_rows)} variance analyses, {len(ATTS)} attestations")
    print("Recons by tower:", dict(by_tower))
    print("Variances by tower:", dict(by_tower_v))
    used = {(r["tower"], r["l2"]) for r in recon_rows + var_rows}
    unmapped = [k for k in PROCESS_INDEX if k not in used]
    gaps = [k for k in unmapped if k not in POLICY_ONLY and not anchored_extensions(*k)]
    print(f"Unmapped policy items: {len([k for k in unmapped if k in POLICY_ONLY])}; true gaps: {len(gaps)}",
          [f"{t}: {l}" for t, l in gaps])
    if gaps:
        sys.exit(1)


if __name__ == "__main__":
    main()
