"""Builds synthetic FSDM facts for schema.sql: two full G-SIB-style finance years (FY2025-FY2026).

Run:
    python fsdm/make_synthetic.py [out.sql]          # Oracle INSERT script (facts only)
    python fsdm/make_synthetic.py --format csv --out-dir DIR
    FSDM_PROFILE=gsib python fsdm/make_synthetic.py  # larger profile for Databricks

The script writes FACTS ONLY (dimensions, agreements, events, positions, controls,
rules, catalogue rows). Journals, GL balances, revaluation, translation and the
management book are derived from these facts by fsdm/engine.py at load time - so
there is no committed data file anywhere, and every derived number can be replayed.

Deterministic: the same profile always produces the same bytes (seed 42).

The modelled group: VOLT Global Bank, a fictional G-SIB with 12 legal entities
across 8 currencies, 6 product books (mortgages, deposits, credit cards, wealth,
capital markets, P&C insurance), FY2025-FY2026 monthly closes (24 periods), parallel ledgers
(IFRS base; US GAAP, local GAAP, tax, management as delta ledgers), a SOX
control library and the enterprise integration catalogue.

All data is synthetic. No real customer, account or transaction data.
"""
from __future__ import annotations

import csv
import os
import random
import sys
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

try:
    from . import report_inventory, process_taxonomy
except ImportError:  # script mode: python fsdm/make_synthetic.py
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import report_inventory
    import process_taxonomy

C2 = Decimal("0.01")
rng = random.Random(42)
ENGINE_VERSION = "fsdm-engine-1.0.0"

FY_FIRST = 2025
FY = 2026                                                    # final modelled year
YEARS = (FY_FIRST, FY)
PERIODS = [date(y, m, 28) for y in YEARS for m in range(1, 13)]   # 24 month-end MIS dates
PERIOD_IDS = [d.strftime("%Y-%m") for d in PERIODS]
AS_OF = PERIODS[-1]
WINDOW_START = PERIODS[0]                                    # 2025-01-28
ORIG_CUTOFF = date(FY_FIRST, 1, 1)                           # engine's pre-window boundary

# Profile: demo (tests, local) vs gsib (Databricks / larger studies).
PROFILE = os.environ.get("FSDM_PROFILE", "demo")
if PROFILE == "gsib":
    N_MORT, N_CASA, N_TD, N_CARD, N_WEALTH, N_CM, N_PNC = 6000, 5000, 2000, 3000, 2000, 2500, 1500
else:
    N_MORT, N_CASA, N_TD, N_CARD, N_WEALTH, N_CM, N_PNC = 1050, 1200, 500, 720, 150, 120, 90

# ---------------------------------------------------------------------------
# Shared dimensions
# ---------------------------------------------------------------------------

CURRENCIES = [("CAD", "Canadian dollar", 2), ("USD", "US dollar", 2), ("EUR", "Euro", 2),
              ("GBP", "Pound sterling", 2), ("CHF", "Swiss franc", 2), ("JPY", "Japanese yen", 0),
              ("SGD", "Singapore dollar", 2), ("HKD", "Hong Kong dollar", 2)]
COUNTRIES = [("CA", "Canada", "AMER"), ("US", "United States", "AMER"), ("GB", "United Kingdom", "EMEA"),
             ("DE", "Germany", "EMEA"), ("CH", "Switzerland", "EMEA"), ("SG", "Singapore", "APAC"),
             ("HK", "Hong Kong", "APAC"), ("JP", "Japan", "APAC")]

# FX to CAD (per 1 unit of foreign currency). Monthly closing and YTD average rates,
# deterministic drift so translation and CTA move month to month.
FX_BASE = {"USD": Decimal("1.36"), "EUR": Decimal("1.47"), "GBP": Decimal("1.72"),
           "CHF": Decimal("1.55"), "JPY": Decimal("0.0092"), "SGD": Decimal("1.01"),
           "HKD": Decimal("0.174")}


def fx_rates() -> dict[tuple[str, str, str], Decimal]:
    """Monthly CLOSING/AVERAGE rates per currency.

    Each currency gets its own deterministic phase and amplitude derived from its
    code, so rate paths diverge across currencies month to month (realistic CTA by
    currency) while staying a pure function of (ccy, month) — seed-42 deterministic.
    """
    out = {}
    for i, d in enumerate(PERIODS):
        for ccy, base in FX_BASE.items():
            seed = sum(ord(ch) for ch in ccy)
            phase = seed % 5                                   # per-currency cycle offset
            amp = Decimal("0.003") + Decimal(seed % 3) * Decimal("0.0005")   # 0.3%-0.4%
            drift = Decimal(1) + amp * Decimal((i + phase) % 5 - 2)         # +/- 2*amp
            closing = (base * drift).quantize(Decimal("0.000001") if ccy != "JPY" else Decimal("0.0000001"))
            avg = (base * (Decimal(1) + amp * Decimal("0.5") * Decimal((i + phase) % 3 - 1))).quantize(
                Decimal("0.000001") if ccy != "JPY" else Decimal("0.0000001"))
            out[(d.isoformat(), ccy, "CLOSING")] = closing
            out[(d.isoformat(), ccy, "AVERAGE")] = avg
    return out


# Legal entities: (code, name, country, functional ccy). 001 is the CAD parent.
ENTITIES = [
    ("001", "VOLT Global Bank (Canada)", "CA", "CAD"),
    ("002", "VOLT Bank USA", "US", "USD"),
    ("003", "VOLT Bank UK", "GB", "GBP"),
    ("004", "VOLT Bank Europe", "DE", "EUR"),
    ("005", "VOLT Bank Switzerland", "CH", "CHF"),
    ("006", "VOLT Bank Singapore", "SG", "SGD"),
    ("007", "VOLT Markets Hong Kong", "HK", "HKD"),
    ("008", "VOLT Insurance Canada", "CA", "CAD"),
    ("009", "VOLT Insurance USA", "US", "USD"),
    ("010", "VOLT Treasury (Cayman)", "US", "USD"),
    ("011", "VOLT Wealth Canada", "CA", "CAD"),
    ("012", "VOLT Capital Markets Japan", "JP", "JPY"),
]
BUSINESS_LINES = ["RETAIL_BANKING", "COMMERCIAL_BANKING", "WEALTH_MANAGEMENT", "CAPITAL_MARKETS",
                  "INSURANCE", "TREASURY"]
COST_CENTRES = ["FIN_CLOSE", "FIN_REPORTING", "TREASURY_OPS", "RISK_CTRL", "TECH_SHARED"]

# Chart of accounts: (code, name, type, normal balance, statement class, concept id, parent code).
# 8-digit codes; POV ranges: 3510 CTA (OCI), 4520 impairment, 4530 FX revaluation, 4540 valuation,
# 4550 day-one, 4610/6610 TP recharge, 71xx-73xx management book.
ACCOUNTS = [
    ("1000", "Total assets", "ASSET", "DR", "ASSET", "canon:TotalAssets", None),
    ("1010", "Cash and due from banks", "ASSET", "DR", "ASSET", "canon:Cash", "1000"),
    ("1015", "Nostro and interbank deposits", "ASSET", "DR", "ASSET", "canon:NostroDeposits", "1000"),
    ("1020", "Trading securities at fair value", "ASSET", "DR", "ASSET", "canon:TradingSecurities", "1000"),
    ("1021", "Derivative assets at fair value", "ASSET", "DR", "ASSET", "canon:DerivativeAssets", "1000"),
    ("1025", "Investment securities (amortised cost)", "ASSET", "DR", "ASSET", "canon:InvestmentsAC", "1000"),
    ("1026", "Investment securities (FVOCI)", "ASSET", "DR", "ASSET", "canon:InvestmentsFVOCI", "1000"),
    ("1030", "Residential mortgage loans", "ASSET", "DR", "ASSET", "canon:LoansGross", "1000"),
    ("1031", "Retail consumer loans", "ASSET", "DR", "ASSET", "canon:LoansGross", "1000"),
    ("1032", "Commercial loans", "ASSET", "DR", "ASSET", "canon:LoansGross", "1000"),
    ("1035", "Interest receivable", "ASSET", "DR", "ASSET", "canon:InterestReceivable", "1000"),
    ("1037", "Allowance loan losses (retail)", "ASSET", "CR", "ASSET", "canon:Allowance", "1000"),
    ("1038", "Allowance loan losses (commercial)", "ASSET", "CR", "ASSET", "canon:Allowance", "1000"),
    ("1039", "Local GAAP adjustment assets (delta)", "ASSET", "DR", "ASSET", "canon:LocalGaapAdjAsset", "1000"),
    ("1040", "Credit card receivables", "ASSET", "DR", "ASSET", "canon:CardReceivables", "1000"),
    ("1042", "Premium receivable", "ASSET", "DR", "ASSET", "canon:PremiumReceivable", "1000"),
    ("1045", "Reinsurance contract assets", "ASSET", "DR", "ASSET", "canon:ReinsuranceAssets", "1000"),
    ("1050", "Deferred tax asset", "ASSET", "DR", "ASSET", "canon:DeferredTaxAsset", "1000"),
    ("2000", "Total liabilities", "LIABILITY", "CR", "LIABILITY", "canon:TotalLiabilities", None),
    ("2010", "Customer deposits (CASA)", "LIABILITY", "CR", "LIABILITY", "canon:DepositsCASA", "2000"),
    ("2015", "Term deposits", "LIABILITY", "CR", "LIABILITY", "canon:TermDeposits", "2000"),
    ("2025", "Derivative and trading payables", "LIABILITY", "CR", "LIABILITY", "canon:TradingPayables", "2000"),
    ("2030", "Borrowings", "LIABILITY", "CR", "LIABILITY", "canon:Borrowings", "2000"),
    ("2035", "Interest payable", "LIABILITY", "CR", "LIABILITY", "canon:InterestPayable", "2000"),
    ("2039", "Local GAAP adjustment liabilities (delta)", "LIABILITY", "CR", "LIABILITY", "canon:LocalGaapAdjLiab", "2000"),
    ("2040", "Insurance contract liabilities (LRC)", "LIABILITY", "CR", "LIABILITY", "canon:InsuranceLRC", "2000"),
    ("2042", "Insurance contract liabilities (LIC)", "LIABILITY", "CR", "LIABILITY", "canon:InsuranceLIC", "2000"),
    ("2045", "Securities sold under repo", "LIABILITY", "CR", "LIABILITY", "canon:RepoLiability", "2000"),
    ("2050", "Deferred tax liability", "LIABILITY", "CR", "LIABILITY", "canon:DeferredTaxLiab", "2000"),
    ("3000", "Total equity", "EQUITY", "CR", "EQUITY", "canon:TotalEquity", None),
    ("3010", "Share capital", "EQUITY", "CR", "EQUITY", "canon:ShareCapital", "3000"),
    ("3020", "Retained earnings", "EQUITY", "CR", "EQUITY", "canon:RetainedEarnings", "3000"),
    ("3510", "Cumulative translation adjustment (AOCI)", "EQUITY", "CR", "OCI", "canon:CTA", "3000"),
    ("3520", "FVOCI reserve", "EQUITY", "CR", "OCI", "canon:FVOCIReserve", "3000"),
    ("4000", "Total income", "INCOME", "CR", "INCOME", "canon:TotalIncome", None),
    ("4010", "Interest income", "INCOME", "CR", "INCOME", "canon:InterestIncome", "4000"),
    ("4020", "Fee and commission income", "INCOME", "CR", "INCOME", "canon:FeeIncome", "4000"),
    ("4030", "Insurance revenue", "INCOME", "CR", "INCOME", "canon:InsuranceRevenue", "4000"),
    ("4070", "Claims incurred", "EXPENSE", "DR", "EXPENSE", "canon:ClaimsIncurred", "4000"),
    ("4040", "Commission income", "INCOME", "CR", "INCOME", "canon:CommissionIncome", "4000"),
    ("4500", "Valuation and FX results", "INCOME", "CR", "INCOME", "canon:ValuationIncome", "4000"),
    ("4520", "Impairment loss allowance (P&L)", "EXPENSE", "DR", "EXPENSE", "canon:ImpairmentExpense", "4500"),
    ("4530", "FX revaluation gain (loss)", "INCOME", "CR", "INCOME", "canon:FXRevaluation", "4500"),
    ("4540", "Fair value valuation gain (loss)", "INCOME", "CR", "INCOME", "canon:ValuationGain", "4500"),
    ("4550", "Day-one gain (loss)", "INCOME", "CR", "INCOME", "canon:DayOneGain", "4500"),
    ("4531", "FX revaluation contra (asset)", "ASSET", "DR", "ASSET", "canon:FXRevalContra", "1000"),
    ("4600", "Transfer pricing results", "EXPENSE", "DR", "EXPENSE", "canon:TPResults", "4000"),
    ("4610", "FTP recharge (expense)", "EXPENSE", "DR", "EXPENSE", "canon:FTPCharge", "4600"),
    ("4810", "Deferred tax expense (recovery)", "EXPENSE", "DR", "EXPENSE", "canon:DeferredTaxExpense", "4500"),
    ("5000", "Operating expenses", "EXPENSE", "DR", "EXPENSE", "canon:Opex", None),
    ("5010", "Staff costs", "EXPENSE", "DR", "EXPENSE", "canon:StaffCosts", "5000"),
    ("5020", "Technology and communication", "EXPENSE", "DR", "EXPENSE", "canon:TechCosts", "5000"),
    ("5030", "Occupancy and equipment", "EXPENSE", "DR", "EXPENSE", "canon:Occupancy", "5000"),
    ("5040", "Professional and advisory fees", "EXPENSE", "DR", "EXPENSE", "canon:ProfessionalFees", "5000"),
    ("6010", "Interest expense on deposits", "EXPENSE", "DR", "EXPENSE", "canon:InterestExpenseDeposits", "5000"),
    ("6020", "Interest expense on borrowings", "EXPENSE", "DR", "EXPENSE", "canon:InterestExpenseBorrowings", "5000"),
    ("6610", "FTP recharge credit (income)", "INCOME", "CR", "INCOME", "canon:FTPCredit", "4600"),
    ("7100", "MGMT: FTP charge", "EXPENSE", "DR", "MEMO", "canon:MgmtFtpCharge", None),
    ("7200", "MGMT: FTP credit", "INCOME", "CR", "MEMO", "canon:MgmtFtpCredit", None),
    ("7210", "MGMT: sales credit charge", "EXPENSE", "DR", "MEMO", "canon:MgmtSalesCharge", None),
    ("7220", "MGMT: sales credit earned", "INCOME", "CR", "MEMO", "canon:MgmtSalesCredit", None),
    ("7300", "MGMT: overhead allocated", "EXPENSE", "DR", "MEMO", "canon:MgmtOverheadAlloc", None),
    ("7310", "MGMT: overhead pool credit", "INCOME", "CR", "MEMO", "canon:MgmtOverheadPool", None),
]
ACCOUNT_SK: dict[str, int] = {}
ACCT_PARENT: dict[str, str | None] = {}
_ACCOUNTS_BY_CODE: dict[str, tuple] = {}
for i, a in enumerate(ACCOUNTS, 1):
    ACCOUNT_SK[a[0]] = i
    _ACCOUNTS_BY_CODE[a[0]] = a
    ACCT_PARENT[a[0]] = a[6]

# Products: (code, name, family, class, segment, treatment, default book/desk).
PRODUCTS = [
    ("MORT_5Y_FIXED", "Residential mortgage 5-year fixed", "MORTGAGE", "BANKING", "MRTG", "AMORT_COST", "RETAIL_BANKING"),
    ("MORT_5Y_VAR", "Residential mortgage 5-year variable", "MORTGAGE", "BANKING", "MRTG", "AMORT_COST", "RETAIL_BANKING"),
    ("LOAN_CORP", "Corporate term loan", "LOAN", "BANKING", "LNCORP", "AMORT_COST", "COMMERCIAL_BANKING"),
    ("LOAN_RETAIL", "Retail personal loan", "LOAN", "BANKING", "LNRET", "AMORT_COST", "RETAIL_BANKING"),
    ("CASA_SAVINGS", "Customer savings account", "CASA", "BANKING", "CASA", "AMORT_COST", "RETAIL_BANKING"),
    ("CASA_NOSTRO", "Nostro interbank account", "CASA", "BANKING", "NOSTRO", "AMORT_COST", "TREASURY"),
    ("TD_1Y", "1-year term deposit", "TERM_DEPOSIT", "BANKING", "TDEP", "AMORT_COST", "RETAIL_BANKING"),
    ("CARD_RETAIL", "Retail credit card", "CARD", "BANKING", "CARD", "AMORT_COST", "RETAIL_BANKING"),
    ("CARD_CORP", "Corporate card", "CARD", "BANKING", "CARD", "AMORT_COST", "COMMERCIAL_BANKING"),
    ("WEALTH_BOND_AC", "Discretionary bond portfolio (AC)", "INVESTMENT", "BANKING", "WMGT", "AMORT_COST", "WEALTH_MANAGEMENT"),
    ("WEALTH_BOND_FVOCI", "Discretionary bond portfolio (FVOCI)", "INVESTMENT", "BANKING", "WMGT", "FVOCI", "WEALTH_MANAGEMENT"),
    ("TRADE_SEC", "Trading securities (FVTPL)", "INVESTMENT", "BANKING", "CMKT", "FVTPL", "CAPITAL_MARKETS"),
    ("IRS_HEDGE", "Interest rate swap (hedging)", "DERIVATIVE", "BANKING", "CMKT", "FVTPL", "CAPITAL_MARKETS"),
    ("FX_NDF", "Non-deliverable FX forward", "DERIVATIVE", "BANKING", "CMKT", "FVTPL", "CAPITAL_MARKETS"),
    ("REPO_GOV", "Government securities repo", "REPO_SBL", "BANKING", "CMKT", "AMORT_COST", "CAPITAL_MARKETS"),
    ("BOND_ISSUED", "Senior benchmark bond issued", "BORROWING", "BANKING", "FUND", "AMORT_COST", "TREASURY"),
    ("PNC_HOME", "Home property insurance", "PNC", "INSURANCE", "PNC", "IFRS17_PAA", "INSURANCE"),
    ("PNC_MOTOR", "Motor insurance", "PNC", "INSURANCE", "PNC", "IFRS17_PAA", "INSURANCE"),
    ("PNC_COMM", "Commercial property insurance", "PNC", "INSURANCE", "PNC", "IFRS17_GMM", "INSURANCE"),
    ("REINS_XOL", "Assumed excess-of-loss reinsurance", "REINS_ASSUMED", "INSURANCE", "REIN", "IFRS17_VFA", "INSURANCE"),
    ("MGMTHOOK", "Internal allocation hook", "INTERNAL", "BANKING", "NONE", "AMORT_COST", "TREASURY"),
    # Full-portfolio products (the console's 26-product master, PRD-01..PRD-26): every
    # product in the design gets a book, not just the original six.
    ("HELOC", "Home equity line of credit", "LOAN", "BANKING", "MRTG", "AMORT_COST", "RETAIL_BANKING"),
    ("RLOC", "Retail line of credit", "LOAN", "BANKING", "LNRET", "AMORT_COST", "RETAIL_BANKING"),
    ("BUS_OP", "Business operating & cash management account", "CASA", "BANKING", "CASA", "AMORT_COST", "COMMERCIAL_BANKING"),
    ("REVOLVER", "Revolver / ABL / syndicated facility", "LOAN", "BANKING", "LNCORP", "AMORT_COST", "COMMERCIAL_BANKING"),
    ("EQUIP_LEASE", "Equipment finance & leasing", "LOAN", "BANKING", "LNCORP", "AMORT_COST", "COMMERCIAL_BANKING"),
    ("FACTORING", "Factoring / supply chain finance", "LOAN", "BANKING", "LNCORP", "AMORT_COST", "COMMERCIAL_BANKING"),
    ("TRADE_FIN", "Trade finance facility", "LOAN", "BANKING", "LNCORP", "AMORT_COST", "COMMERCIAL_BANKING"),
    ("CUSTODY", "Custody / escrow / corporate trust balance", "CASA", "BANKING", "CASA", "AMORT_COST", "CORPORATE_TRUST"),
    ("PRIME", "Prime brokerage margin lending", "LOAN", "BANKING", "CMKT", "AMORT_COST", "CAPITAL_MARKETS"),
    ("FUND_UNIT", "Mutual fund / ETF / retirement units", "INVESTMENT", "BANKING", "WMGT", "AC", "WEALTH_MANAGEMENT"),
    ("PB_TRUST", "Private banking / trust portfolio", "INVESTMENT", "BANKING", "WMGT", "AC", "WEALTH_MANAGEMENT"),
    ("BANCASSUR", "Bancassurance / safe deposit", "PNC", "INSURANCE", "PNC", "IFRS17_PAA", "INSURANCE"),
]
PRODUCT_BY_CODE = {p[0]: p for p in PRODUCTS}
P = {p[0]: p[2] for p in PRODUCTS}          # product code -> contract family
PROD_SK: dict[str, int] = {}

# Per-product account determination anchors (single source of truth shared with the map rules).
# cash / asset(dr) / liab(cr) / allowance / int_recv / int_pay / income / expense / fee
PACC: dict[str, dict] = {
    "MORT_5Y_FIXED": {"asset": "1030", "allowance": "1037"},
    "MORT_5Y_VAR": {"asset": "1030", "allowance": "1037"},
    "LOAN_CORP": {"asset": "1032", "allowance": "1038"},
    "LOAN_RETAIL": {"asset": "1031", "allowance": "1038"},
    "CASA_SAVINGS": {"liab": "2010"},
    "CASA_NOSTRO": {"asset": "1015"},
    "TD_1Y": {"liab": "2015"},
    "CARD_RETAIL": {"asset": "1040", "allowance": "1038"},
    "CARD_CORP": {"asset": "1040", "allowance": "1038"},
    "WEALTH_BOND_AC": {"asset": "1025"},
    "WEALTH_BOND_FVOCI": {"asset": "1026"},
    "TRADE_SEC": {"fv_pos": "1020", "fv_neg": "2025", "asset": "1020"},
    "IRS_HEDGE": {"fv_pos": "1021", "fv_neg": "2025"},
    "FX_NDF": {"fv_pos": "1021", "fv_neg": "2025"},
    "REPO_GOV": {"liab": "2045"},
    "BOND_ISSUED": {"liab": "2030"},
    "HELOC": {"asset": "1030", "allowance": "1037"},
    "RLOC": {"asset": "1031", "allowance": "1038"},
    "BUS_OP": {"liab": "2010"},
    "REVOLVER": {"asset": "1032", "allowance": "1038"},
    "EQUIP_LEASE": {"asset": "1032", "allowance": "1038"},
    "FACTORING": {"asset": "1032", "allowance": "1038"},
    "TRADE_FIN": {"asset": "1032", "allowance": "1038"},
    "CUSTODY": {"liab": "2010"},
    "PRIME": {"asset": "1032", "allowance": "1038"},
    "FUND_UNIT": {"asset": "1025"},
    "PB_TRUST": {"asset": "1025"},
}

MAP_RULES: list[tuple] = []          # (product code, balance type, ledger, gl account code, sign)


def build_map_rules() -> None:
    """Position-to-GL map rules, derived from the same per-product accounts used by the
    account-determination rules, so positions and journals can only describe the same GL."""
    for p in PRODUCTS:
        code, family = p[0], p[2]
        acc = PACC.get(code, {})
        if family in ("MORTGAGE", "LOAN", "CARD"):
            MAP_RULES.append((code, "CARRYING", "IFRS", 1, acc["asset"]))
            MAP_RULES.append((code, "ALLOWANCE", "IFRS", -1, acc["allowance"]))
        elif family == "CASA":
            if "liab" in acc:
                MAP_RULES.append((code, "CARRYING", "IFRS", -1, acc["liab"]))
            else:
                MAP_RULES.append((code, "CARRYING", "IFRS", 1, acc["asset"]))
        elif family == "TERM_DEPOSIT":
            MAP_RULES.append((code, "CARRYING", "IFRS", -1, acc["liab"]))
        elif family == "INVESTMENT":
            if "fv_pos" in acc:               # FVTPL trading book: signed FV carrying amount
                MAP_RULES.append((code, "CARRYING", "IFRS", 1, acc["fv_pos"]))
            else:                             # AC / FVOCI: carrying amount on the asset account
                MAP_RULES.append((code, "CARRYING", "IFRS", 1, acc["asset"]))
        elif family == "DERIVATIVE":
            MAP_RULES.append((code, "CARRYING", "IFRS", 1, acc["fv_pos"]))
        elif family in ("REPO_SBL", "BORROWING"):
            MAP_RULES.append((code, "CARRYING", "IFRS", -1, acc["liab"]))
        elif family in ("PNC", "REINS_ASSUMED"):
            MAP_RULES.append((code, "IFRS17_LRC_LIC", "IFRS", -1 if family == "PNC" else 1,
                              "2040" if family == "PNC" else "1045"))
        # Delta ledgers: day-one and hedge differences position through the same accounts.
        if code == "WEALTH_BOND_AC":
            MAP_RULES.append((code, "CARRYING", "USGAAP", 1, "1025"))
        if code == "IRS_HEDGE":
            MAP_RULES.append((code, "CARRYING", "USGAAP", 1, "1021"))


# ---------------------------------------------------------------------------
# Row buffers (each emits Oracle INSERT statements)
# ---------------------------------------------------------------------------

class Rows:
    """Ordered per-table row store. Keeps raw Python values; sql()/csv() render them."""

    def __init__(self) -> None:
        self.tables: dict[str, list[list[object]]] = {}

    def add(self, table: str, cols: list[str], vals: list[object]) -> None:
        self.tables.setdefault(table, []).append(vals)

    def sql(self) -> str:
        out = []
        order = ["dim_code", "dim_currency", "dim_country", "dim_product", "dim_org_unit", "dim_gl_account",
                 "dim_gl_map_rule", "fsdm_d_policy", "fsdm_d_valuation_area", "fsdm_d_acct_rule",
                 "fsi_d_party", "fsi_d_contract", "fsi_d_contract_party", "fsi_d_loan_contract", "fsi_d_casa_contract",
                 "fsi_d_term_deposit", "fsi_d_card_contract", "fsi_d_instrument", "fsi_d_investment_holding",
                 "fsi_d_derivative", "fsi_d_derivative_leg", "fsi_d_repo_sbl", "fsi_d_borrowing",
                 "fsi_d_collateral", "fsi_d_contract_collateral", "fsi_d_contract_link",
                 "fsi_d_contract_modification", "fsi_d_lifecycle_event", "fsi_d_ins_group", "fsi_d_ins_policy", "fsi_d_ins_coverage",
                 "fsi_d_ins_insured_object", "fsi_d_ins_pnc", "fsi_d_ins_claim", "fsi_d_ins_reins_treaty",
                 "fsi_d_ins_reins_cession", "fct_fx_rate", "fct_rate_curve", "fct_market_price",
                 "fct_position", "fct_event", "fct_expected_loss", "fct_ins_premium", "fct_ins_claim_financial",
                 "fct_ifrs17_measurement", "fsdm_d_control", "fsdm_f_control_test", "fsdm_f_control_coverage",
                 "fsdm_d_deficiency", "fsdm_d_capability_agent", "fsdm_d_process", "fsdm_d_report", "fsdm_d_report_line",
                 "fsdm_d_disclosure", "fsdm_d_disclosure_map",
                 "fsdm_f_mgmt_allocation", "fsdm_f_close_task", "fsdm_f_recon_item", "fsdm_f_invoice",
                 "fsdm_f_treasury_item", "fsdm_f_risk_metric", "fsdm_f_am_position", "fsdm_f_esg_datapoint",
                 "ent_d_connector", "ent_d_object", "ent_d_field_map",
                 "ent_d_mcp_tool"]
        for t in order:
            rws = self.tables.get(t, [])
            if not rws:
                continue
            cols = COLUMNS[t]
            out.append(f"-- {t} ({len(rws)} rows)")
            for r in rws:
                out.append(f"INSERT INTO {t} ({', '.join(cols)}) VALUES ({', '.join(sql_val(v) for v in r)});")
            out.append("")
        missing = set(self.tables) - set(order)
        if missing:
            raise AssertionError(f"rows for unknown tables: {missing}")
        return "\n".join(out)

    def csv(self, out_dir: Path) -> list[str]:
        out_dir.mkdir(parents=True, exist_ok=True)
        written = []
        for t, rws in self.tables.items():
            p = out_dir / f"{t}.csv"
            with p.open("w", newline="") as f:
                w = csv.writer(f)
                w.writerow(COLUMNS[t])
                for r in rws:
                    w.writerow([csv_val(v) for v in r])
            written.append(t)
        return written


COLUMNS: dict[str, list[str]] = {
    "dim_code": ["v_code_set", "v_code", "v_description"],
    "dim_currency": ["v_ccy_code", "v_ccy_name", "n_decimals"],
    "dim_country": ["v_country_code", "v_country_name", "v_region"],
    "dim_product": ["n_product_sk", "v_product_code", "v_product_name", "v_business_class", "v_contract_family",
                    "v_acct_treatment", "v_segment_code", "d_eff_start"],
    "dim_org_unit": ["n_org_sk", "v_org_code", "v_org_name", "v_hierarchy_type", "v_org_type",
                     "v_segment_code", "v_country_code", "v_functional_ccy", "d_eff_start"],
    "dim_gl_account": ["n_gl_account_sk", "v_gl_account_code", "v_gl_account_name", "v_account_type",
                       "v_normal_balance", "v_statement_class", "v_statutory_map", "v_concept_id",
                       "n_parent_gl_sk", "d_eff_start"],
    "dim_gl_map_rule": ["n_product_sk", "v_balance_type", "v_ledger", "n_gl_account_sk", "n_sign"],
    "fsdm_d_policy": ["v_policy_id", "v_title", "v_source_org", "v_source_ref", "v_jurisdiction", "v_version",
                      "v_status", "v_owner", "d_eff_start", "d_retrieved"],
    "fsdm_d_valuation_area": ["v_valuation_area", "v_ledger", "v_gaap_basis", "v_role", "v_ccy_mode",
                              "v_description"],
    "fsdm_d_acct_rule": ["v_rule_id", "v_valuation_area", "v_event_type", "v_product_code", "v_entity_code",
                         "n_line_seq", "v_dr_cr", "v_gl_account_code", "v_amount_basis", "n_sign",
                         "v_delta_code", "v_policy_id", "v_policy_trace", "v_status", "d_eff_start"],
    "fsi_d_party": ["n_party_sk", "v_party_id", "v_source_system", "v_party_type", "v_legal_name", "v_lei",
                    "v_country_code", "v_segment", "f_related_party", "d_eff_start"],
    "fsi_d_contract_party": ["n_contract_sk", "n_party_sk", "v_role", "n_share_pct", "d_eff_start", "d_eff_end"],
    "fsi_d_contract": ["n_contract_sk", "v_contract_id", "v_source_system", "v_business_class",
                       "v_contract_family", "n_product_sk", "n_org_sk", "n_mgmt_org_sk", "v_ccy_code",
                       "d_origination", "d_start", "d_maturity", "v_status", "v_book", "v_asset_liab_flag",
                       "v_channel"],
    "fsi_d_loan_contract": ["n_contract_sk", "v_loan_type", "n_original_amt", "n_term_months", "v_rate_type",
                            "n_interest_rate", "v_repay_type", "v_payment_freq", "n_ltv_origination",
                            "f_secured", "n_origination_fee"],
    "fsi_d_casa_contract": ["n_contract_sk", "v_account_type", "n_interest_rate", "v_interest_basis",
                            "v_stability_class", "f_insured"],
    "fsi_d_term_deposit": ["n_contract_sk", "n_principal_amt", "n_interest_rate", "v_rate_type",
                           "v_interest_pay_freq", "f_auto_renew"],
    "fsi_d_card_contract": ["n_contract_sk", "v_card_type", "v_network", "n_credit_limit", "n_purchase_apr",
                            "n_annual_fee", "n_rewards_liab_amt"],
    "fsi_d_instrument": ["n_instrument_sk", "v_isin", "v_instrument_name", "v_instrument_type", "n_issuer_party_sk",
                         "v_ccy_code", "n_coupon_rate", "d_issue", "d_maturity", "v_hqla_level"],
    "fsi_d_investment_holding": ["n_contract_sk", "n_instrument_sk", "v_ifrs9_category", "v_portfolio",
                                 "n_face_amt", "d_trade", "n_eir"],
    "fsi_d_derivative": ["n_contract_sk", "v_deriv_type", "v_asset_class", "n_notional_amt", "v_notional_ccy",
                         "d_trade", "v_cleared", "v_hedge_designation"],
    "fsi_d_derivative_leg": ["n_contract_sk", "n_leg_no", "v_pay_receive", "v_leg_type", "v_ccy_code",
                             "n_notional_amt", "n_fixed_rate", "v_rate_index", "v_pay_freq"],
    "fsi_d_repo_sbl": ["n_contract_sk", "v_txn_type", "n_cash_amt", "n_repo_rate", "n_instrument_sk",
                       "n_haircut_pct", "d_start", "d_end"],
    "fsi_d_borrowing": ["n_contract_sk", "v_borrowing_type", "n_principal_amt", "n_interest_rate", "v_rate_type",
                        "v_capital_tier"],
    "fsi_d_collateral": ["n_collateral_sk", "v_collateral_id", "v_collateral_type", "n_owner_party_sk",
                         "v_ccy_code", "n_market_value", "d_valuation", "n_haircut_pct", "v_country_code"],
    "fsi_d_contract_collateral": ["n_contract_sk", "n_collateral_sk", "n_allocation_pct"],
    "fsi_d_contract_link": ["n_parent_contract_sk", "n_child_contract_sk", "v_link_type"],
    "fsi_d_contract_modification": ["n_modification_sk", "n_contract_sk", "d_modification", "v_modification_type",
                                    "f_substantial", "n_gain_loss_amt"],
    "fsi_d_lifecycle_event": ["v_product_code", "n_lifecycle_seq", "v_event_type", "v_event_name",
                              "v_description", "v_trigger", "v_acct_treatment", "v_rule_id",
                              "f_gen_emitted", "v_status", "d_eff_start"],
    "fsi_d_ins_group": ["n_group_sk", "v_group_id", "v_portfolio", "n_cohort_year", "v_profit_bucket",
                        "v_measurement_model", "v_direction", "n_org_sk", "n_product_sk", "v_ccy_code"],
    "fsi_d_ins_policy": ["n_contract_sk", "v_line_of_business", "v_policy_status", "d_inception", "d_expiry",
                         "v_premium_freq", "n_premium_amt", "n_sum_insured", "n_group_sk"],
    "fsi_d_ins_coverage": ["n_coverage_sk", "n_contract_sk", "v_coverage_code", "f_rider", "n_sum_insured",
                           "n_deductible"],
    "fsi_d_ins_insured_object": ["n_object_sk", "v_object_type", "v_object_ref", "n_insured_value", "v_ccy_code",
                                 "v_country_code", "v_location_risk_zone"],
    "fsi_d_ins_pnc": ["n_contract_sk", "v_pnc_class", "n_object_sk", "n_policy_limit", "n_deductible",
                      "f_cat_exposed"],
    "fsi_d_ins_claim": ["n_claim_sk", "v_claim_id", "n_contract_sk", "n_coverage_sk", "d_loss", "d_reported",
                        "v_claim_status", "v_cause_code", "f_catastrophe"],
    "fsi_d_ins_reins_treaty": ["n_treaty_sk", "v_treaty_id", "v_direction", "v_treaty_type",
                               "n_reinsurer_party_sk", "n_share_pct", "n_retention_amt", "n_limit_amt",
                               "d_inception", "v_ccy_code"],
    "fsi_d_ins_reins_cession": ["n_treaty_sk", "n_contract_sk", "n_ceded_share_pct", "n_ceded_sum_insured"],
    "fct_fx_rate": ["fic_mis_date", "v_from_ccy", "v_to_ccy", "v_rate_type", "n_rate"],
    "fct_rate_curve": ["fic_mis_date", "v_curve_id", "n_tenor_days", "n_rate"],
    "fct_market_price": ["fic_mis_date", "n_instrument_sk", "n_price", "v_price_source", "v_fv_level"],
    "fct_position": ["fic_mis_date", "n_contract_sk", "v_ledger", "v_ccy_code", "n_principal_bal",
                     "n_accrued_interest", "n_carrying_amt", "n_fair_value", "n_impairment_allow",
                     "n_days_past_due", "n_ifrs9_stage", "f_poci", "v_measure_class"],
    "fct_event": ["n_event_sk", "n_contract_sk", "v_event_type", "d_effective", "d_booking", "v_ccy_code",
                  "n_amount", "v_source_txn_id"],
    "fct_expected_loss": ["fic_mis_date", "n_contract_sk", "v_scenario", "n_ifrs9_stage", "n_pd_12m", "n_lgd",
                          "n_ead", "n_ecl_booked", "f_sicr"],
    "fct_ins_premium": ["fic_mis_date", "n_contract_sk", "v_ccy_code", "n_written_premium", "n_earned_premium",
                        "n_unearned_premium", "n_ceded_premium", "n_commission"],
    "fct_ins_claim_financial": ["fic_mis_date", "n_claim_sk", "v_ccy_code", "n_paid_indemnity", "n_paid_expense",
                                "n_case_reserve", "n_ibnr_alloc", "n_reins_recoverable"],
    "fct_ifrs17_measurement": ["fic_mis_date", "n_group_sk", "v_ccy_code", "n_bel", "n_risk_adjustment",
                               "n_csm", "n_lrc", "n_lic", "n_insurance_revenue"],
    "fsdm_d_control": ["v_control_id", "v_control_name", "v_process_apqc", "v_process_name",
                       "v_control_objective", "v_risk", "v_assertion", "f_key_flag", "v_control_type",
                       "v_control_nature", "v_frequency", "v_owner", "v_preparer", "v_reviewer",
                       "v_evidence_required", "v_system_dependency", "v_status", "d_eff_start"],
    "fsdm_f_control_test": ["fic_mis_date", "v_control_id", "v_test_result", "n_sample_size", "n_exceptions",
                            "v_tester", "d_test_date", "v_notes"],
    "fsdm_f_control_coverage": ["v_control_id", "v_coverage_type", "v_coverage_key"],
    "fsdm_d_deficiency": ["v_deficiency_id", "v_control_id", "fic_mis_date", "v_severity", "v_description",
                          "v_status", "d_target_remediation", "v_owner"],
    "fsdm_d_capability_agent": ["v_agent_id", "v_agent_domain", "v_agent_name", "v_description",
                                "v_model_profile", "v_retrieval_scope", "v_tool_allowlist",
                                "v_data_classification", "v_prompt_version", "v_execution_runtime",
                                "v_status", "d_eff_start"],
    "fsdm_d_process": ["v_process_id", "v_pcf_id", "v_process_name", "v_parent_id", "n_level",
                       "v_sourcing", "v_flow_stage"],
    "fsdm_d_report": ["v_report_id", "v_report_type", "v_report_name", "v_jurisdiction", "v_description",
                      "v_owner", "v_frequency", "v_audience", "v_source_table", "v_automation",
                      "f_gl_reconciles", "v_process_id"],
    "fsdm_d_report_line": ["v_report_id", "v_line_code", "v_line_name", "v_gl_account_code", "v_ledger",
                           "n_sign", "n_sort_order"],
    "fsdm_d_disclosure": ["v_disclosure_id", "v_statement", "v_note_number", "v_title", "v_framework",
                          "v_jurisdiction", "v_requirement_type", "v_source_org", "v_source_ref",
                          "v_owner", "v_status", "d_eff_start", "d_eff_end", "v_note_text"],
    "fsdm_d_disclosure_map": ["v_disclosure_id", "v_report_id", "v_line_code", "v_gl_account_code",
                              "v_concept_id", "v_measure_note"],
    "fsdm_f_mgmt_allocation": ["fic_mis_date", "v_alloc_ref", "v_alloc_type", "n_org_sk", "v_product_code",
                               "n_debit_bl_sk", "n_credit_bl_sk", "n_amt", "v_ccy_code", "v_narrative"],
    "fsdm_f_close_task": ["fic_mis_date", "v_task_id", "v_task_name", "v_report_id", "v_owner",
                          "v_sod_role", "v_status", "d_due", "d_completed"],
    "fsdm_f_recon_item": ["fic_mis_date", "v_recon_id", "v_gl_account_code", "v_source_system", "v_status",
                          "v_aging_bucket", "n_amount", "v_ccy_code", "v_report_id"],
    "fsdm_f_invoice": ["fic_mis_date", "v_invoice_id", "v_direction", "v_counterparty", "n_open_amt",
                       "n_days_outstanding", "v_status", "v_ccy_code"],
    "fsdm_f_treasury_item": ["fic_mis_date", "v_item_type", "v_item_id", "n_org_sk", "v_flow_category",
                             "n_amount", "v_ccy_code", "v_report_id"],
    "fsdm_f_risk_metric": ["fic_mis_date", "v_metric_code", "v_scope", "n_value", "v_unit",
                           "n_limit_value", "v_status", "v_report_id"],
    "fsdm_f_am_position": ["fic_mis_date", "v_fund_id", "v_fund_name", "n_nav", "n_aum",
                           "n_mgmt_fee_accrual", "n_client_count", "v_ccy_code"],
    "fsdm_f_esg_datapoint": ["fic_mis_date", "v_metric_code", "n_value", "v_unit", "v_methodology",
                             "v_data_quality", "v_framework", "v_report_id"],
    "ent_d_connector": ["v_connector_id", "v_system_name", "v_vendor", "v_capability", "v_role_in_finance",
                        "v_integration_pattern", "v_direction", "v_auth_approach", "v_status", "f_read_only",
                        "v_mcp_server_name", "v_notes"],
    "ent_d_object": ["v_object_id", "v_connector_id", "v_object_name", "v_system_table", "v_direction",
                     "v_grain", "v_sample_fields", "v_fsdm_anchor"],
    "ent_d_field_map": ["v_object_id", "v_source_field", "v_fsdm_table", "v_fsdm_column", "v_transform"],
    "ent_d_mcp_tool": ["v_tool_name", "v_connector_id", "v_tool_description", "v_input_schema",
                       "v_output_object", "f_read_only", "v_status"],
}


def sql_val(v) -> str:
    if v is None:
        return "NULL"
    if isinstance(v, Decimal):
        return f"'{v.quantize(C2, rounding=ROUND_HALF_UP)}'"
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        return f"'{Decimal(str(v)).quantize(C2, rounding=ROUND_HALF_UP)}'"
    if isinstance(v, date):
        return f"DATE '{v.isoformat()}'"
    s = str(v).replace("'", "''")
    return f"'{s}'"


def csv_val(v) -> str:
    if v is None:
        return ""
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, Decimal):
        return f"{v.quantize(C2, rounding=ROUND_HALF_UP)}"
    return str(v)


# ---------------------------------------------------------------------------
# Reference and governance dimensions
# ---------------------------------------------------------------------------

ENT_SK: dict[str, int] = {}          # entity code -> org sk
BL_SK: dict[str, int] = {}           # business line code -> org sk
CC_SK: dict[str, int] = {}
ORG_ROWS: list[tuple] = []


def build_reference(rows: Rows, fx: dict) -> None:
    for s, c, d in [("LEDGER", "IFRS", "IFRS base ledger (full balances)"),
                    ("LEDGER", "USGAAP", "US GAAP delta ledger (differences only)"),
                    ("LEDGER", "LOCALGAAP", "Local statutory GAAP delta ledger"),
                    ("LEDGER", "TAX", "Tax ledger (differences only)"),
                    ("LEDGER", "MGMT", "Management book (FTP, sales credits, allocations)"),
                    ("EVENT_TYPE", "ORIGINATION", "Contract origination / first funding"),
                    ("EVENT_TYPE", "INTEREST_ACCRUAL", "Periodic interest accrual"),
                    ("EVENT_TYPE", "INTEREST_PAID", "Interest settled in cash"),
                    ("EVENT_TYPE", "REPAYMENT", "Principal repayment / withdrawal"),
                    ("EVENT_TYPE", "FEE_CHARGE", "Fee charged to the customer"),
                    ("EVENT_TYPE", "MTM", "Mark-to-market valuation movement"),
                    ("EVENT_TYPE", "ECL_UPDATE", "Impairment allowance movement"),
                    ("EVENT_TYPE", "WRITE_OFF", "Write-off against allowance"),
                    ("EVENT_TYPE", "PREMIUM_DUE", "Insurance premium due"),
                    ("EVENT_TYPE", "CLAIM_PAID", "Insurance claim paid"),
                    ("EVENT_TYPE", "D1_DEFER", "US GAAP day-one gain difference"),
                    ("EVENT_TYPE", "NIH_DIFF", "US GAAP hedge accounting difference"),
                    ("EVENT_TYPE", "TAX_DEFER", "Deferred tax movement (engine)"),
                    ("EVENT_TYPE", "LG_DIFF", "Local GAAP difference (engine)"),
                    ("EVENT_TYPE", "FX_REVAL", "Month-end FX revaluation (engine)"),
                    ("EVENT_TYPE", "OPEN_BALANCE", "Opening balance sheet (engine)"),
                    ("EVENT_TYPE", "TRADE_SETTLE", "Securities and derivatives trade settlement"),
                    ("EVENT_TYPE", "PREMIUM_PAID", "Insurance premium collected"),
                    ("EVENT_TYPE", "RATE_RESET", "Floating-rate contract reset to the new index rate"),
                    ("EVENT_TYPE", "DELINQUENCY_TRIGGER", "Delinquency stage transition (planned)"),
                    ("EVENT_TYPE", "MODIFICATION", "Contract modification (terms renegotiated, fee charged)"),
                    ("EVENT_TYPE", "PAYOFF", "Loan payoff and discharge (planned)"),
                    ("EVENT_TYPE", "COVENANT_BREACH", "Covenant breach trigger (planned)"),
                    ("EVENT_TYPE", "RESTRUCTURE", "Troubled loan restructure (planned)"),
                    ("EVENT_TYPE", "DORMANCY", "Dormancy transfer (planned)"),
                    ("EVENT_TYPE", "RENEWAL", "Deposit auto-renewal (planned)"),
                    ("EVENT_TYPE", "CHARGEBACK", "Card chargeback (planned)"),
                    ("EVENT_TYPE", "REVALUATION_FVOCI", "FVOCI remeasurement (planned)"),
                    ("EVENT_TYPE", "DISPOSAL", "Securities disposal (planned)"),
                    ("EVENT_TYPE", "MARGIN_CALL", "Collateral margin movement (planned)"),
                    ("EVENT_TYPE", "SETTLEMENT_MATURITY", "Derivative maturity settlement (planned)"),
                    ("EVENT_TYPE", "CLAIM_REPORTED", "Claim reported / case reserve (planned)"),
                    ("EVENT_TYPE", "CLAIM_IBNR", "IBNR reserve booking (planned)"),
                    ("EVENT_TYPE", "POLICY_LAPSE", "Policy lapse (planned)"),
                    ("EVENT_TYPE", "RECOVERY_DISPUTE", "Reinsurance recovery dispute (planned)"),
                    ("EVENT_TYPE", "FTP_ALLOC", "Funds transfer pricing (engine)"),
                    ("EVENT_TYPE", "MGMT_ALLOC", "Overhead allocation (engine)"),
                    ("EVENT_TYPE", "IFRS17_MEASURE", "IFRS 17 group measurement movement (engine)"),
                    ("EVENT_TYPE", "SALES_ALLOC", "Sales credit allocation (engine)"),
                    ("DELTA_CODE", "D1-01", "Day-one gain recognition difference"),
                    ("DELTA_CODE", "NIH-01", "Non-identical hedge accounting difference"),
                    ("DELTA_CODE", "CTA-01", "Cumulative translation adjustment"),
                    ("DELTA_CODE", "FXR-01", "Month-end FX revaluation"),
                    ("DELTA_CODE", "LG-01", "Local GAAP statutory difference"),
                    ("DELTA_CODE", "TX-01", "Deferred tax difference"),
                    ("DELTA_CODE", "NET-01", "Netting / presentation difference"),
                    ("DELTA_CODE", "FTP-01", "Funds transfer pricing entry"),
                    ("DELTA_CODE", "ALLOC-01", "Overhead / cost allocation entry"),
                    ("DELTA_CODE", "SALES-01", "Sales credit entry")]:
        rows.add("dim_code", COLUMNS["dim_code"], [s, c, d])
    for c, n, dec in CURRENCIES:
        rows.add("dim_currency", COLUMNS["dim_currency"], [c, n, dec])
    for c, n, r in COUNTRIES:
        rows.add("dim_country", COLUMNS["dim_country"], [c, n, r])

    sk = 1
    for code, name, family, cls, seg, treat, bl in PRODUCTS:
        PROD_SK[code] = sk
        rows.add("dim_product", COLUMNS["dim_product"],
                 [sk, code, name, "INSURANCE" if cls == "INSURANCE" else "BANKING", family, treat, seg,
                  date(FY_FIRST, 1, 1)])
        sk += 1

    sk = 1
    for code, name, ctry, ccy in ENTITIES:
        ENT_SK[code] = sk
        ORG_ROWS.append((sk, code, name, "LEGAL", "ENTITY", code, ctry, ccy))
        rows.add("dim_org_unit", COLUMNS["dim_org_unit"],
                 [sk, code, name, "LEGAL", "ENTITY", code, ctry, ccy, date(FY_FIRST, 1, 1)])
        sk += 1
    for i, bl in enumerate(BUSINESS_LINES, 1):
        BL_SK[bl] = sk
        rows.add("dim_org_unit", COLUMNS["dim_org_unit"],
                 [sk, bl, bl.replace("_", " ").title(), "MGMT", "BUSINESS_LINE", f"BL{i:02d}",
                  None, None, date(FY_FIRST, 1, 1)])
        sk += 1
    for i, cc in enumerate(COST_CENTRES, 1):
        CC_SK[cc] = sk
        rows.add("dim_org_unit", COLUMNS["dim_org_unit"],
                 [sk, cc, cc.replace("_", " ").title(), "MGMT", "COST_CENTRE", f"CC{i:02d}",
                  None, None, date(FY_FIRST, 1, 1)])
        sk += 1

    for code, name, atype, nb, stmt, concept, parent in ACCOUNTS:
        rows.add("dim_gl_account", COLUMNS["dim_gl_account"],
                 [ACCOUNT_SK[code], code, name, atype, nb, stmt, None, concept,
                  ACCOUNT_SK[parent] if parent else None, date(FY_FIRST, 1, 1)])

    build_map_rules()
    for prod, btype, ledger, sign, acct in MAP_RULES:
        rows.add("dim_gl_map_rule", COLUMNS["dim_gl_map_rule"],
                 [PROD_SK[prod], btype, ledger, ACCOUNT_SK[acct], sign])

    for d in PERIODS:
        for ccy in FX_BASE:
            rows.add("fct_fx_rate", COLUMNS["fct_fx_rate"],
                     [d, ccy, "CAD", "CLOSING", fx[(d.isoformat(), ccy, "CLOSING")]])
            rows.add("fct_fx_rate", COLUMNS["fct_fx_rate"],
                     [d, ccy, "CAD", "AVERAGE", fx[(d.isoformat(), ccy, "AVERAGE")]])
        for t, r in [("1M", Decimal("0.039")), ("3M", Decimal("0.038")), ("12M", Decimal("0.035"))]:
            rows.add("fct_rate_curve", COLUMNS["fct_rate_curve"], [d, "FTP_BASE", int(t.rstrip("M")), r])
    for i in range(1, 25):
        d = PERIODS[i % len(PERIODS)]
        rows.add("fct_market_price", COLUMNS["fct_market_price"],
                 [d, i, Decimal("100") + Decimal(str((i * 7) % 23)) - Decimal("0.35"), "BLOOMBERG_SYNTH", "1"])


POLICIES = [
    ("POL-IFRS9", "IFRS 9 Financial Instruments classification and impairment", "IFRS Foundation",
     "IFRS 9 paras 4.2.1, 5.5 (as licensed summary)", "GLOBAL", "v1", "CFO"),
    ("POL-IFRS17", "IFRS 17 Insurance Contracts measurement (GMM/PAA/VFA)", "IFRS Foundation",
     "IFRS 17 (as licensed summary)", "GLOBAL", "v1", "CFO"),
    ("POL-IAS21", "IAS 21 foreign currency translation (3-layer design)", "IFRS Foundation",
     "IAS 21 paras 20-37 (as licensed summary)", "GLOBAL", "v1", "CFO"),
    ("POL-USGAAP-D1", "US GAAP day-one gain recognition difference", "FASB",
     "ASC 825-10 (summary)", "US", "v1", "Group Controller"),
    ("POL-USGAAP-HEDGE", "US GAAP hedge accounting differences (ASC 815)", "FASB",
     "ASC 815 (summary)", "US", "v1", "Group Controller"),
    ("POL-LOCAL-UK", "UK statutory reporting differences (FRS 102)", "FRC",
     "FRS 102 (summary)", "GB", "v1", "Entity Controller"),
    ("POL-TAX-CA", "Deferred tax measurement (OECD-aligned, Canada)", "CRA",
     "Income Tax Act (summary)", "CA", "v1", "Head of Tax"),
    ("POL-FTP", "Internal funds transfer pricing methodology", "Institution",
     "FTP Policy v3 (institution-owned)", "CA", "v3", "Treasurer"),
    ("POL-SOX-ICTC", "SOX IT general controls and business process controls", "Institution",
     "SOX program charter (institution-owned)", "US", "v2", "Chief Accountant"),
    ("POL-MGMT-BOOK", "Management book construction (allocations net to zero)", "Institution",
     "Management reporting policy (institution-owned)", "CA", "v1", "CFO"),
]

VALUATION_AREAS = [
    ("VAL_IFRS", "IFRS", "IFRS", "BASE", "TRANSACTION",
     "IFRS base ledger: full books, transaction currency, revaluation to functional at close"),
    ("VAL_USGAAP", "USGAAP", "USGAAP", "DELTA", "TRANSACTION",
     "US GAAP delta ledger: differences to IFRS only (day-one, hedge)"),
    ("VAL_LOCALGAAP", "LOCALGAAP", "LOCALGAAP", "DELTA", "FUNCTIONAL",
     "Local statutory GAAP delta ledger (entity-specific)"),
    ("VAL_TAX", "TAX", "TAX", "DELTA", "FUNCTIONAL",
     "Tax ledger: current/deferred differences to the IFRS base"),
    ("VAL_MGMT", "MGMT", "MANAGEMENT", "MGMT", "FUNCTIONAL",
     "Management book: FTP, sales credits, overhead allocations; nets to zero"),
]

ACCT_RULES: list[tuple] = []


def _rule(rule_id, area, etype, product, lines, policy, trace, entity="ALL", status="EFFECTIVE",
          eff_start=date(FY_FIRST, 1, 1)):
    """lines: list of (line_seq, DR|CR, account, basis, sign, delta_code)."""
    for seq, dc, acct, basis, sign, dcode in lines:
        ACCT_RULES.append((rule_id, area, etype, product, entity, seq, dc, acct, basis, sign, dcode,
                           policy, trace, status, eff_start))


def build_acct_rules() -> None:
    tr = lambda pid, note: (pid, note)  # noqa: E731
    # Opening balance sheet (all entities).
    _rule("R-OPEN", "VAL_IFRS", "OPEN_BALANCE", "ALL",
          [(1, "DR", "1010", "EVENT_AMOUNT", 1, None),
           (2, "DR", "3010", "OPEN_CAPITAL", -1, None),
           (3, "DR", "3020", "OPEN_REMAIN", -1, None)],
          "POL-SOX-ICTC", "Opening balance sheet funding: cash against share capital and retained earnings")
    # Origination: asset/liability side and cash side, per product family.
    for prod in ("MORT_5Y_FIXED", "MORT_5Y_VAR", "LOAN_CORP", "LOAN_RETAIL", "HELOC", "RLOC", "REVOLVER", "EQUIP_LEASE", "FACTORING", "TRADE_FIN", "PRIME"):
        _rule(f"R-ORIG-{prod}", "VAL_IFRS", "ORIGINATION", prod,
              [(1, "DR", PACC[prod]["asset"], "EVENT_AMOUNT", 1, None),
               (2, "DR", "1010", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Initial recognition at fair value (IFRS 9 5.1.1)")
    for prod in ("CASA_SAVINGS", "BUS_OP", "CUSTODY"):
        _rule(f"R-ORIG-{prod}", "VAL_IFRS", "ORIGINATION", prod,
              [(1, "DR", "1010", "EVENT_AMOUNT", 1, None),
               (2, "DR", PACC[prod]["liab"], "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Deposit accepted at proceeds")
    _rule("R-ORIG-CASA_NOSTRO", "VAL_IFRS", "ORIGINATION", "CASA_NOSTRO",
          [(1, "DR", PACC["CASA_NOSTRO"]["asset"], "EVENT_AMOUNT", 1, None),
           (2, "DR", "1010", "EVENT_AMOUNT", -1, None)],
          "POL-IFRS9", "Nostro account funded from cash")
    for prod in ("TD_1Y", "REPO_GOV", "BOND_ISSUED"):
        _rule(f"R-ORIG-{prod}", "VAL_IFRS", "ORIGINATION", prod,
              [(1, "DR", "1010", "EVENT_AMOUNT", 1, None),
               (2, "DR", PACC[prod]["liab"], "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Funding raised at proceeds")
    for prod in ("CARD_RETAIL", "CARD_CORP"):
        _rule(f"R-ORIG-{prod}", "VAL_IFRS", "ORIGINATION", prod,
              [(1, "DR", PACC[prod]["asset"], "EVENT_AMOUNT", 1, None),
               (2, "DR", "1010", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Card draw funded from cash")
    for prod in ("WEALTH_BOND_AC", "WEALTH_BOND_FVOCI", "TRADE_SEC", "FUND_UNIT", "PB_TRUST"):
        _rule(f"R-SETTLE-{prod}", "VAL_IFRS", "TRADE_SETTLE", prod,
              [(1, "DR", PACC[prod]["asset"], "EVENT_AMOUNT", 1, None),
               (2, "DR", "1010", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Securities settled at trade cost")
    # Interest accruals.
    for prod in ("MORT_5Y_FIXED", "MORT_5Y_VAR", "LOAN_CORP", "LOAN_RETAIL", "CARD_RETAIL", "CARD_CORP",
                 "CASA_NOSTRO", "HELOC", "RLOC", "REVOLVER", "EQUIP_LEASE", "FACTORING", "TRADE_FIN", "PRIME"):
        _rule(f"R-INT-{prod}", "VAL_IFRS", "INTEREST_ACCRUAL", prod,
              [(1, "DR", "1035", "EVENT_AMOUNT", 1, None),
               (2, "DR", "4010", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Interest accrued on effective interest basis")
    for prod in ("CASA_SAVINGS", "TD_1Y", "BOND_ISSUED", "BUS_OP", "CUSTODY"):
        _rule(f"R-INT-{prod}", "VAL_IFRS", "INTEREST_ACCRUAL", prod,
              [(1, "DR", "6010" if prod != "BOND_ISSUED" else "6020", "EVENT_AMOUNT", 1, None),
               (2, "DR", "2035", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Interest expense accrued on deposits and borrowings")
    for prod in ("WEALTH_BOND_AC", "WEALTH_BOND_FVOCI", "TRADE_SEC", "FUND_UNIT", "PB_TRUST"):
        _rule(f"R-INT-{prod}", "VAL_IFRS", "INTEREST_ACCRUAL", prod,
              [(1, "DR", "1035", "EVENT_AMOUNT", 1, None),
               (2, "DR", "4010", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Coupon accrued on securities")
    _rule("R-INT-REPO_GOV", "VAL_IFRS", "INTEREST_ACCRUAL", "REPO_GOV",
          [(1, "DR", "6020", "EVENT_AMOUNT", 1, None),
           (2, "DR", "2035", "EVENT_AMOUNT", -1, None)],
          "POL-IFRS9", "Repo funding cost accrued")
    # Interest settled (product-scoped so the engine never sees two competing
    # wildcard rules for the same event type).
    for prod in ("MORT_5Y_FIXED", "MORT_5Y_VAR", "LOAN_CORP", "LOAN_RETAIL", "CARD_RETAIL", "CARD_CORP",
                 "CASA_NOSTRO", "WEALTH_BOND_AC", "WEALTH_BOND_FVOCI", "TRADE_SEC",
                 "HELOC", "RLOC", "REVOLVER", "EQUIP_LEASE", "FACTORING", "TRADE_FIN", "PRIME"):
        _rule(f"R-INTPAID-{prod}", "VAL_IFRS", "INTEREST_PAID", prod,
              [(1, "DR", "1010", "EVENT_AMOUNT", 1, None),
               (2, "DR", "1035", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Interest received in cash clears the receivable")
    for prod in ("CASA_SAVINGS", "TD_1Y", "BOND_ISSUED", "REPO_GOV", "BUS_OP", "CUSTODY"):
        _rule(f"R-INTPAID-{prod}", "VAL_IFRS", "INTEREST_PAID", prod,
              [(1, "DR", "2035", "EVENT_AMOUNT", 1, None),
               (2, "DR", "1010", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Interest paid in cash clears the payable")
    # Repayments and withdrawals.
    for prod in ("MORT_5Y_FIXED", "MORT_5Y_VAR", "LOAN_CORP", "LOAN_RETAIL", "HELOC", "RLOC", "REVOLVER", "EQUIP_LEASE", "FACTORING", "TRADE_FIN", "PRIME"):
        _rule(f"R-REPAY-{prod}", "VAL_IFRS", "REPAYMENT", prod,
              [(1, "DR", "1010", "EVENT_AMOUNT", 1, None),
               (2, "DR", PACC[prod]["asset"], "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Principal repaid derecognises the loan")
    for prod in ("CASA_SAVINGS", "TD_1Y", "BOND_ISSUED", "REPO_GOV", "BUS_OP", "CUSTODY"):
        _rule(f"R-REPAY-{prod}", "VAL_IFRS", "REPAYMENT", prod,
              [(1, "DR", PACC[prod]["liab"], "EVENT_AMOUNT", 1, None),
               (2, "DR", "1010", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Deposit or funding repaid in cash")
    for prod in ("CARD_RETAIL", "CARD_CORP"):
        _rule(f"R-REPAY-{prod}", "VAL_IFRS", "REPAYMENT", prod,
              [(1, "DR", "1010", "EVENT_AMOUNT", 1, None),
               (2, "DR", PACC[prod]["asset"], "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Card payment received")
    # Fees.
    for prod in ("CARD_RETAIL", "CARD_CORP", "MORT_5Y_FIXED", "MORT_5Y_VAR"):
        _rule(f"R-FEE-{prod}", "VAL_IFRS", "FEE_CHARGE", prod,
              [(1, "DR", "1010", "EVENT_AMOUNT", 1, None),
               (2, "DR", "4020", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Fee income on fee-generating products")
    # Mark-to-market (signed amount: line 1 takes the movement, line 2 the opposite).
    for prod in ("TRADE_SEC", "IRS_HEDGE", "FX_NDF"):
        _rule(f"R-MTM-{prod}", "VAL_IFRS", "MTM", prod,
              [(1, "DR", PACC[prod]["fv_pos"], "EVENT_AMOUNT", 1, None),
               (2, "DR", "4540", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Fair value movement through P&L (FVTPL)")
    # Impairment (signed change) and write-off.
    for prod in ("MORT_5Y_FIXED", "MORT_5Y_VAR", "LOAN_CORP", "LOAN_RETAIL", "CARD_RETAIL", "CARD_CORP",
                 "HELOC", "RLOC", "REVOLVER", "EQUIP_LEASE", "FACTORING", "TRADE_FIN", "PRIME"):
        _rule(f"R-ECL-{prod}", "VAL_IFRS", "ECL_UPDATE", prod,
              [(1, "DR", "4520", "EVENT_AMOUNT", 1, None),
               (2, "DR", PACC[prod]["allowance"], "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "ECL allowance movement (IFRS 9 5.5)")
        _rule(f"R-WOFF-{prod}", "VAL_IFRS", "WRITE_OFF", prod,
              [(1, "DR", PACC[prod]["allowance"], "EVENT_AMOUNT", 1, None),
               (2, "DR", PACC[prod]["asset"], "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Write-off utilises the allowance")
    # Floating-rate resets: the contract re-prices at the anniversary; the
    # stub-period interest is re-measured from the reset effective date and
    # future accruals run at the new rate. The carrying amount itself does not
    # re-measure (contractual rate reset, not a modification of cash flows).
    for prod in ("MORT_5Y_VAR", "LOAN_CORP", "LOAN_RETAIL"):
        _rule(f"R-RSTRT-{prod}", "VAL_IFRS", "RATE_RESET", prod,
              [(1, "DR", "1035", "EVENT_AMOUNT", 1, None),
               (2, "DR", "4010", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Rate reset: stub-period interest re-measured at the new index rate; future accruals run at the new rate")
    # Contract modifications: renegotiated terms that fail the 10% cash-flow
    # test do not extinguish the instrument; the modification fee is earned.
    for prod in ("MORT_5Y_FIXED", "MORT_5Y_VAR"):
        _rule(f"R-MOD-{prod}", "VAL_IFRS", "MODIFICATION", prod,
              [(1, "DR", "1010", "EVENT_AMOUNT", 1, None),
               (2, "DR", "4020", "EVENT_AMOUNT", -1, None)],
              "POL-IFRS9", "Modification fee earned; 10% cash-flow test not met, no extinguishment, carrying amount unchanged")
    # Insurance.
    _rule("R-PREM", "VAL_IFRS", "PREMIUM_DUE", "ALL",
          [(1, "DR", "1042", "EVENT_AMOUNT", 1, None),
           (2, "DR", "4030", "EVENT_AMOUNT", -1, None)],
          "POL-IFRS17", "Premium recognised as insurance revenue as it becomes due")
    _rule("R-PREMPAID", "VAL_IFRS", "PREMIUM_PAID", "ALL",
          [(1, "DR", "1010", "EVENT_AMOUNT", 1, None),
           (2, "DR", "1042", "EVENT_AMOUNT", -1, None)],
          "POL-IFRS17", "Premium collected in cash clears the receivable")
    _rule("R-CLAIM", "VAL_IFRS", "CLAIM_PAID", "ALL",
          [(1, "DR", "4070", "EVENT_AMOUNT", 1, None),
           (2, "DR", "1010", "EVENT_AMOUNT", -1, None)],
          "POL-IFRS17", "Claims paid in cash; reserve movements are measurement-backed")
    # US GAAP delta: day-one gain (deferred under IFRS, recognised under US GAAP).
    # The USGAAP position carries -d1, so the event credits the asset and debits
    # the day-one line; delta codes on every line satisfy check 9.9.
    _rule("R-D1", "VAL_USGAAP", "D1_DEFER", "ALL",
          [(1, "DR", "1025", "EVENT_AMOUNT", -1, "D1-01"),
           (2, "DR", "4550", "EVENT_AMOUNT", 1, "D1-01")],
          "POL-USGAAP-D1", "US GAAP recognises the day-one gain; IFRS defers it in carrying amount (D1-01)")
    # US GAAP delta: hedge accounting difference on swaps. Journaling is
    # position-driven (engine posts the delta of the NIH position); the events
    # remain the evidence trail. Lines carry NIH-01 for any event-driven use.
    _rule("R-NIH", "VAL_USGAAP", "NIH_DIFF", "ALL",
          [(1, "DR", "1021", "EVENT_AMOUNT", 1, "NIH-01"),
           (2, "DR", "4540", "EVENT_AMOUNT", -1, "NIH-01")],
          "POL-USGAAP-HEDGE", "Swaps not designated as hedges under US GAAP (NIH-01)")
    # Local GAAP (UK): statutory pension difference, engine-posted quarterly.
    _rule("R-LG", "VAL_LOCALGAAP", "LG_DIFF", "ALL",
          [(1, "DR", "1039", "EVENT_AMOUNT", 1, "LG-01"),
           (2, "DR", "2039", "EVENT_AMOUNT", -1, "LG-01")],
          "POL-LOCAL-UK", "Local statutory difference on pensions (LG-01)", entity="003")
    # Tax: deferred tax movement, engine-posted quarterly.
    _rule("R-TAX", "VAL_TAX", "TAX_DEFER", "ALL",
          [(1, "DR", "1050", "EVENT_AMOUNT", 1, "TX-01"),
           (2, "DR", "4810", "EVENT_AMOUNT", -1, "TX-01")],
          "POL-TAX-CA", "Deferred tax on temporary differences (TX-01)")


# ---------------------------------------------------------------------------
# Business facts: parties, agreements, events, positions, ECL, insurance
# ---------------------------------------------------------------------------

PARTY_SK: dict[str, int] = {}
ENT_COUNTRY: dict[str, str] = {}   # entity code -> country, filled in build() from ENTITIES
CONTRACTS: list[dict] = []
CONTRACT_SEQ = [0]
EVENT_SK = [0]
MOD_SK = [9_000_000]
EVENTS: list[tuple] = []          # (sk, contract_sk, type, eff, book, ccy, amount, ref)


def _party(rows: Rows, pid: str, ptype: str, name: str, ctry: str, seg: str) -> int:
    sk = len(PARTY_SK) + 1
    PARTY_SK[pid] = sk
    rows.add("fsi_d_party", COLUMNS["fsi_d_party"],
             [sk, pid, "FSDM_GEN", ptype, name, None, ctry, seg, "N", date(FY_FIRST, 1, 1)])
    return sk


def _event(contract: dict, etype: str, eff: date, book: date, amount: Decimal, ref: str) -> None:
    EVENT_SK[0] += 1
    EVENTS.append((EVENT_SK[0], contract["sk"], etype, eff, book, contract["ccy"], amount, ref))


def _stage_for(n: int) -> tuple[str, int, int]:
    """Deterministic stage assignment: (stage, dpd, sicr)."""
    if n % 67 == 0:
        return "3", 90 + (n % 40), 1
    if n % 9 == 0:
        return "2", 30 + (n % 25), 1
    if n % 293 == 0:
        return "POCI", 120, 1
    return "1", 0, 0


ECL_RATE = {"1": Decimal("0.003"), "2": Decimal("0.012"), "3": Decimal("0.12"), "POCI": Decimal("0.25")}


def _bl_for(product: str, entity: str) -> str:
    fam = PRODUCT_BY_CODE[product][2]
    if entity in ("008", "009"):
        return "INSURANCE"
    if fam in ("MORTGAGE", "CASA", "CARD", "TERM_DEPOSIT") and "NOSTRO" not in product:
        return "RETAIL_BANKING"
    if fam == "LOAN":
        return "COMMERCIAL_BANKING"
    if product.startswith("WEALTH"):
        return "WEALTH_MANAGEMENT"
    if fam in ("DERIVATIVE",) or product == "TRADE_SEC" or product == "REPO_GOV":
        return "CAPITAL_MARKETS"
    return "TREASURY"


# Distribution channel per contract family: pools cycled deterministically by contract sequence,
# so the seeded book carries a realistic Branch / Digital / Broker / Advisor mix.
CHANNELS = {
    "MORTGAGE": ("BRANCH", "BROKER", "BRANCH", "DIGITAL", "BROKER"),
    "LOAN": ("RELATIONSHIP_MANAGER", "DIRECT", "BRANCH", "RELATIONSHIP_MANAGER"),
    "CASA": ("DIGITAL", "BRANCH", "MOBILE", "DIGITAL", "BRANCH", "DIGITAL", "MOBILE"),
    "TERM_DEPOSIT": ("BRANCH", "DIGITAL", "CALL_CENTRE", "BRANCH"),
    "CARD": ("DIGITAL", "BRANCH", "BROKER", "DIGITAL", "PARTNER", "DIGITAL"),
    "INVESTMENT": ("ADVISOR", "DIRECT"),
    "DERIVATIVE": ("ELECTRONIC_MARKETS", "VOICE_BROKER"),
    "REPO_SBL": ("ELECTRONIC_MARKETS",),
    "BORROWING": ("DIRECT",),
    "PNC": ("AGENT", "BANCASSURANCE", "DIGITAL", "AGENT"),
    "REINS_ASSUMED": ("BROKER",),
}


def _channel_for(product: str, n: int) -> str:
    if product == "CASA_NOSTRO":
        return "INTERNAL"
    if product in ("TRADE_SEC", "REPO_GOV"):
        return ("ELECTRONIC_MARKETS", "VOICE_BROKER")[n % 2]
    fam = PRODUCT_BY_CODE[product][2]
    # A HELOC is secured on the home and sold like a mortgage, though it is a LOAN-family product.
    pool = CHANNELS["MORTGAGE"] if product == "HELOC" else CHANNELS.get(fam, ("DIGITAL",))
    return pool[n % len(pool)]


def _customer_for(c: dict) -> tuple[str, str, str]:
    """(party_type, party_segment, contract_party role) for a contract's customer side."""
    fam, prod = c["family"], c["product"]
    if prod == "CASA_NOSTRO":
        return ("BANK", "bank", "CORRESPONDENT")
    retail_loan = prod in ("LOAN_RETAIL", "HELOC", "RLOC")   # retail lending: individuals, not corporates
    if fam in ("MORTGAGE", "CASA", "TERM_DEPOSIT", "CARD") or retail_loan:
        role = "BORROWER" if fam == "MORTGAGE" or retail_loan else "CUSTOMER"
        seg = ("retail", "mass_affluent", "affluent", "retail")[c["sk"] % 4]
        return ("INDIVIDUAL", seg, role)
    if prod == "LOAN_CORP":
        return ("CORPORATE", "corporate", "BORROWER")
    if fam == "INVESTMENT":
        return ("INDIVIDUAL", "private", "CLIENT")
    if fam in ("DERIVATIVE", "REPO_SBL"):
        return ("FUND" if c["sk"] % 2 else "BANK", "institutional", "CLIENT")
    if fam == "BORROWING":
        return ("BANK", "bank", "LENDER")
    if fam == "PNC":
        retail = prod in ("PNC_HOME", "PNC_MOTOR")
        return ("INDIVIDUAL" if retail else "CORPORATE", "retail" if retail else "corporate", "POLICYHOLDER")
    if fam == "REINS_ASSUMED":
        return ("INSURER", "reinsurance", "REINSURER")
    return ("CORPORATE", "corporate", "CLIENT")


def _allowance_target(product: str, stage: str, principal: Decimal) -> Decimal:
    return (principal * ECL_RATE[stage]).quantize(C2, rounding=ROUND_HALF_UP)


def build_bank_contracts(rows: Rows) -> None:
    """Banking agreements across the six books, with FY2026 lifecycle events."""
    seq = 0
    party_i = 0
    entity_for = lambda fam, product: None  # noqa: E731  (assignment below)

    def new_contract(product: str, entity_code: str, ccy: str, orig: date, maturity: date | None,
                     status: str, al: str, ccy_pos: str | None = None) -> dict:
        nonlocal seq
        seq += 1
        ent_sk = ENT_SK[entity_code]
        bl = _bl_for(product, entity_code)
        c = {"sk": seq, "id": f"{int(entity_code):02d}-{seq:06d}", "product": product, "family": P[product],
             "entity": entity_code, "ent_sk": ent_sk, "bl": bl, "ccy": ccy, "orig": orig, "maturity": maturity,
             "status": status, "al": al, "channel": _channel_for(product, seq),
             "principal": Decimal("0"), "allowance": Decimal("0"),
             "accrued": Decimal("0"), "fv": Decimal("0"), "dpd": 0, "stage": "1", "d1": Decimal("0"),
             "nih": "0", "rate": Decimal("0.04")}
        CONTRACTS.append(c)
        return c

    # --- Mortgages ---------------------------------------------------------
    for i in range(N_MORT):
        ent = ["001", "002", "003", "004", "005", "006"][i % 6]
        ccy = {"001": "CAD", "002": "USD", "003": "GBP", "004": "EUR", "005": "CHF", "006": "SGD"}[ent]
        in_window = (i % 7 == 0)
        orig = date(FY_FIRST + (i % 2), 1 + (i % 5), 3 + i % 20) if in_window else date(2018 + i % 7, 1 + i % 12, 1 + i % 27)
        principal = Decimal(150000 + (i * 9973) % 480000)
        rate = Decimal("0.0" + str(28 + (i % 22))) if i % 2 == 0 else Decimal("0.0" + str(48 + (i % 15)))
        stage, dpd, _ = _stage_for(i)
        c = new_contract("MORT_5Y_FIXED" if i % 3 else "MORT_5Y_VAR", ent, ccy, orig,
                         date(orig.year + 25, orig.month, orig.day),
                         "ACTIVE" if stage != "3" or i % 5 else "ACTIVE", "A", )
        c["principal"], c["rate"], c["stage"], c["dpd"] = principal, rate, stage, dpd
        party_i += 1
        pid = f"CU{i:06d}"
        mseg = ("retail", "mass_affluent", "affluent", "private", "retail")[i % 5]
        p_sk = _party(rows, pid, "INDIVIDUAL", f"{mseg.replace('_', ' ').title()} customer {i}", ENT_COUNTRY[ent], mseg)
        c["party_sk"] = p_sk
        rows.add("fsi_d_loan_contract", COLUMNS["fsi_d_loan_contract"],
                 [c["sk"], "MORTGAGE", principal, 300, "FIXED" if i % 3 else "FLOATING", rate, "ANNUITY",
                  "MONTHLY", Decimal("0.75") + Decimal(str((i % 15) / 100.0)), "Y", Decimal("0")])
        if stage == "3" and i % 11 == 0:
            rows.add("fsi_d_collateral", COLUMNS["fsi_d_collateral"],
                     [seq, f"COL-{seq:06d}", "RESIDENTIAL_RE", p_sk, ccy, principal * Decimal("1.1"),
                      date(FY_FIRST, 1, 15), Decimal("0.2"), ENT_COUNTRY[ent]])
            rows.add("fsi_d_contract_collateral", COLUMNS["fsi_d_contract_collateral"],
                     [c["sk"], seq, Decimal("1.0")])

    # --- Commercial / retail loans ----------------------------------------
    for i in range(N_MORT // 3):
        ent = ["001", "002", "003", "004"][i % 4]
        ccy = {"001": "CAD", "002": "USD", "003": "GBP", "004": "EUR"}[ent]
        prod = "LOAN_CORP" if i % 3 else "LOAN_RETAIL"
        principal = (Decimal(250000 + (i * 13771) % 9000000) if prod == "LOAN_CORP"
                     else Decimal(15000 + (i * 613) % 60000))
        stage, dpd, _ = _stage_for(i + 13)
        c = new_contract(prod, ent, ccy, date(2019 + i % 7, 1 + i % 12, 2 + i % 25),
                         date(FY + 1 + i % 3, 6, 30), "ACTIVE", "A")
        c["principal"], c["rate"], c["stage"], c["dpd"] = principal, Decimal("0.06") + Decimal(str((i % 30) / 100.0)), stage, dpd
        rows.add("fsi_d_loan_contract", COLUMNS["fsi_d_loan_contract"],
                 [c["sk"], "CORPORATE" if prod == "LOAN_CORP" else "PERSONAL", principal, 60,
                  "FLOATING", c["rate"], "ANNUITY", "MONTHLY", None, "N", Decimal("0")])

    # --- Deposits (CASA savings + term deposits) ---------------------------
    for i in range(N_CASA):
        ent = ["001", "002", "003", "004", "005", "006"][i % 6]
        ccy = {"001": "CAD", "002": "USD", "003": "GBP", "004": "EUR", "005": "CHF", "006": "SGD"}[ent]
        bal = Decimal(2000 + (i * 2917) % 190000)
        c = new_contract("CASA_SAVINGS", ent, ccy, date(2015 + i % 10, 1 + i % 12, 1 + i % 27), None, "ACTIVE", "L")
        c["principal"], c["rate"] = bal, Decimal("0.0" + str(5 + i % 30))
        rows.add("fsi_d_casa_contract", COLUMNS["fsi_d_casa_contract"],
                 [c["sk"], "SAVINGS", c["rate"], "ACT/365", "stable" if i % 3 else "less-stable", "Y"])
    for i in range(N_TD):
        ent = ["001", "002", "003"][i % 3]
        ccy = {("001"): "CAD", "002": "USD", "003": "GBP"}[ent]
        principal = Decimal(25000 + (i * 4591) % 480000)
        matures_dec = (i % 5 == 0)
        td_orig = date(FY_FIRST + (i % 2), 1 + i % 6, 10 + i % 15)
        c = new_contract("TD_1Y", ent, ccy, td_orig,
                         date(td_orig.year + 1, 11 if matures_dec else 12, 28) if matures_dec else date(td_orig.year + 1, 6, 28),
                         "ACTIVE", "L")
        c["principal"], c["rate"] = principal, Decimal("0.0" + str(22 + i % 25))
        rows.add("fsi_d_term_deposit", COLUMNS["fsi_d_term_deposit"],
                 [c["sk"], principal, c["rate"], "FIXED", "MONTHLY", "Y"])
    # One nostro per entity, in a foreign currency: the FX revaluation driver.
    for code, name, ctry, ccy in ENTITIES:
        foreign = {"CAD": "USD", "USD": "EUR", "GBP": "USD", "EUR": "USD", "CHF": "EUR",
                   "SGD": "USD", "HKD": "USD", "JPY": "USD"}[ccy]
        c = new_contract("CASA_NOSTRO", code, foreign, date(2020, 1, 2), None, "ACTIVE", "A")
        c["principal"], c["rate"] = Decimal(5000000 + (ENT_SK[code] * 911) % 40000000), Decimal("0.031")
        rows.add("fsi_d_casa_contract", COLUMNS["fsi_d_casa_contract"],
                 [c["sk"], "NOSTRO", c["rate"], "ACT/360", "stable", "N"])


    # --- Cards --------------------------------------------------------------
    for i in range(N_CARD):
        ent = ["001", "002", "003"][i % 3]
        ccy = {"001": "CAD", "002": "USD", "003": "GBP"}[ent]
        prod = "CARD_RETAIL" if i % 4 else "CARD_CORP"
        # Every fifth card is issued in FY itself, so the pipeline's origination stage carries events.
        orig = date(FY_FIRST + (i % 2), 1 + i % 6, 5 + i % 20) if i % 5 == 0 else date(2020 + i % 6, 1 + i % 12, 5 + i % 20)
        limit = Decimal(2500 + (i * 811) % 25000) if prod == "CARD_RETAIL" else Decimal(10000 + (i * 977) % 90000)
        stage, dpd, _ = _stage_for(i + 5)
        c = new_contract(prod, ent, ccy, orig, None, "ACTIVE", "A")
        c["principal"] = limit * (Decimal("0.35") if stage != "3" else Decimal("0.8"))
        c["rate"] = Decimal("0.199") if prod == "CARD_RETAIL" else Decimal("0.159")
        c["stage"], c["dpd"] = stage, dpd
        rows.add("fsi_d_card_contract", COLUMNS["fsi_d_card_contract"],
                 [c["sk"], "CREDIT", "VISA", limit, c["rate"], Decimal("120"), Decimal("0")])

    # --- Wealth -------------------------------------------------------------
    n_instr = 0
    for i in range(N_WEALTH):
        ent = "011" if i % 2 else "002"
        ccy = {"011": "CAD", "002": "USD"}[ent]
        prod = "WEALTH_BOND_AC" if i % 3 else "WEALTH_BOND_FVOCI"
        face = Decimal(100000 + (i * 3313) % 1200000)
        orig = date(FY_FIRST - 1 + (i % 3), 1 + i % 12, 10 + i % 15)   # 2024-2026: pre-window and in-window
        c = new_contract(prod, ent, ccy, orig, date(FY + 2 + i % 4, 12, 31),
                         "ACTIVE", "A")
        c["principal"], c["rate"] = face, Decimal("0.032")
        # Day-one difference only on pre-window contracts: in-window originations post D1_DEFER,
        # and the engine's USGAAP delta walk must not re-post the same stock (check 9.5).
        if i % 3 != 0 and orig < ORIG_CUTOFF:
            c["d1"] = (face * Decimal("0.005")).quantize(C2, rounding=ROUND_HALF_UP)
        n_instr += 1
        rows.add("fsi_d_instrument", COLUMNS["fsi_d_instrument"],
                 [n_instr, f"XS{100000 + i:07d}", f"Synthetic sovereign bond {i}", "GOVT_BOND", None,
                  ccy, Decimal("0.02") + Decimal(str((i % 20) / 1000.0)), date(2020 + i % 5, 3, 1),
                  date(FY + 2 + i % 4, 12, 31), "L1"])
        rows.add("fsi_d_investment_holding", COLUMNS["fsi_d_investment_holding"],
                 [c["sk"], n_instr, "AC" if prod.endswith("AC") else "FVOCI", "DISCRETIONARY",
                  face, date(orig.year, orig.month, 12), c["rate"]])

    # --- Capital markets ----------------------------------------------------
    for i in range(N_CM):
        ent = ["007", "012", "010", "002"][i % 4]
        ccy = {"007": "HKD", "012": "JPY", "010": "USD", "002": "USD"}[ent]
        notional_ccy = ["JPY", "USD", "GBP", "EUR", "SGD"][i % 5]
        prod = ("TRADE_SEC", "IRS_HEDGE", "FX_NDF", "REPO_GOV")[i % 4]
        notional = Decimal(2000000 + (i * 7919) % 90000000)
        orig = date(FY_FIRST + (i % 2), 1 + i % 6, 2 + i % 25)
        c = new_contract(prod, ent, ccy, orig, date(orig.year + 2, 3 + i % 6, 28), "ACTIVE",
                         "L" if prod == "REPO_GOV" else "A")
        if prod == "TRADE_SEC":
            c["principal"] = notional
            n_instr += 1
            rows.add("fsi_d_instrument", COLUMNS["fsi_d_instrument"],
                     [n_instr, f"US{200000 + i:07d}", f"Synthetic corporate bond {i}", "CORP_BOND", None,
                      notional_ccy, Decimal("0.045"), date(2021, 6, 1), date(FY + 3, 6, 1), "L2"])
            rows.add("fsi_d_investment_holding", COLUMNS["fsi_d_investment_holding"],
                     [c["sk"], n_instr, "FVTPL", "TRADING", notional, orig, Decimal("0.045")])
        elif prod == "IRS_HEDGE":
            c["notional"], c["notional_ccy"] = notional, notional_ccy
            if c["sk"] % 3 == 0:
                c["nih"] = "1"             # flagged: US GAAP treats it differently
            rows.add("fsi_d_derivative", COLUMNS["fsi_d_derivative"],
                     [c["sk"], "IRS", "IR", notional, notional_ccy, orig, "CCP" if i % 3 else "OTC",
                      "FAIR_VALUE" if c["nih"] == "0" else "NONE"])
            for leg, pr, lt in ((1, "P", "FIXED"), (2, "R", "FLOAT")):
                rows.add("fsi_d_derivative_leg", COLUMNS["fsi_d_derivative_leg"],
                         [c["sk"], leg, pr, lt, ccy, notional, Decimal("0.031"), "SOFR", "QUARTERLY"])
        elif prod == "FX_NDF":
            c["notional"], c["notional_ccy"] = notional, notional_ccy
            rows.add("fsi_d_derivative", COLUMNS["fsi_d_derivative"],
                     [c["sk"], "FX_FWD", "FX", notional, notional_ccy, orig, "OTC", "NONE"])
            rows.add("fsi_d_derivative_leg", COLUMNS["fsi_d_derivative_leg"],
                     [c["sk"], 1, "R", "FX", notional_ccy, notional, None, None, None])
        else:
            c["notional"], c["notional_ccy"] = notional, ccy
            c["principal"] = notional      # repo cash leg = proceeds received
            rows.add("fsi_d_repo_sbl", COLUMNS["fsi_d_repo_sbl"],
                     [c["sk"], "REPO", notional, Decimal("0.032"), 1 + (i % max(n_instr, 1)),
                      Decimal("0.02"), orig, date(FY + 1, 1, 28)])

    # --- Borrowings ---------------------------------------------------------
    for i, (code, name, ctry, ccy) in enumerate(ENTITIES[:6]):
        c = new_contract("BOND_ISSUED", code, ccy, date(2021 + i, 3, 15), date(2031 + i, 3, 15),
                         "ACTIVE", "L")
        c["principal"], c["rate"] = Decimal(500000000 + i * 150000000), Decimal("0.041")
        rows.add("fsi_d_borrowing", COLUMNS["fsi_d_borrowing"],
                 [c["sk"], "ISSUED_BOND", c["principal"], c["rate"], "FIXED", "NONE"])

    # --- Full-portfolio coverage: every product in the 26-product master gets a book.
    # New products reuse existing families, so lifecycle, rules and map rules apply as-is.
    extras = [("HELOC", 120, "LOAN"), ("RLOC", 90, "LOAN"), ("BUS_OP", 160, "CASA"),
              ("REVOLVER", 90, "LOAN"), ("EQUIP_LEASE", 70, "LOAN"), ("FACTORING", 60, "LOAN"),
              ("TRADE_FIN", 50, "LOAN"), ("CUSTODY", 45, "CASA"), ("PRIME", 60, "LOAN"),
              ("FUND_UNIT", 55, "INVESTMENT"), ("PB_TRUST", 45, "INVESTMENT")]
    extra_instr = 900_000
    for prod, n, fam in extras:
        for i in range(n):
            ent = ["001", "002", "003", "004", "005", "006"][i % 6]
            ccy = {"001": "CAD", "002": "USD", "003": "GBP", "004": "EUR", "005": "CHF", "006": "SGD"}[ent]
            orig = date(FY_FIRST + (i % 2), 1 + i % 12, 1 + i % 27)
            if fam == "LOAN":
                principal = Decimal(50000 + (i * 7919) % 4_500_000)
                c = new_contract(prod, ent, ccy, orig, date(orig.year + 5, orig.month, orig.day),
                                 "ACTIVE", "A")
                c["principal"], c["rate"] = principal, Decimal("0.05") + Decimal(str((i % 25) / 100.0))
                stage, dpd, _ = _stage_for(i + 31)
                c["stage"], c["dpd"] = stage, dpd
                rows.add("fsi_d_loan_contract", COLUMNS["fsi_d_loan_contract"],
                         [c["sk"], "CORPORATE" if prod != "RLOC" else "PERSONAL", principal, 60,
                          "FLOATING", c["rate"], "ANNUITY", "MONTHLY", None, "N", Decimal("0")])
            elif fam == "CASA":
                principal = Decimal(5000 + (i * 2917) % 480000)
                c = new_contract(prod, ent, ccy, orig, None, "ACTIVE", "L")
                c["principal"], c["rate"] = principal, Decimal("0.0" + str(5 + i % 30))
                rows.add("fsi_d_casa_contract", COLUMNS["fsi_d_casa_contract"],
                         [c["sk"], "OPERATING" if prod == "BUS_OP" else "ESCROW", c["rate"],
                          "ACT/365", "stable", "Y"])
            else:  # INVESTMENT: fund units / trust portfolios held at amortised cost
                face = Decimal(100000 + (i * 3313) % 1500000)
                extra_instr += 1
                c = new_contract(prod, ent, ccy, orig, date(orig.year + 3, orig.month, orig.day),
                                 "ACTIVE", "A")
                c["principal"], c["rate"] = face, Decimal("0.028")
                rows.add("fsi_d_instrument", COLUMNS["fsi_d_instrument"],
                         [extra_instr, f"XS{extra_instr:09d}", f"Synthetic fund/trust holding {i}",
                          "FUND_UNIT", None, ccy, Decimal("0.028"), date(2020 + i % 5, 3, 1),
                          date(orig.year + 3, orig.month, orig.day), "L1"])
                rows.add("fsi_d_investment_holding", COLUMNS["fsi_d_investment_holding"],
                         [c["sk"], extra_instr, "AC", "DISCRETIONARY", face, orig, c["rate"]])

    # --- Internal allocation hooks (engine events anchor here) ---------------
    for code, name, ctry, ccy in ENTITIES:
        c = new_contract("MGMTHOOK", code, ccy, date(FY_FIRST, 1, 1), None, "ACTIVE", "O")
        c["hook"] = True
        rows.add("fsi_d_loan_contract", COLUMNS["fsi_d_loan_contract"],
                 [c["sk"], "CORPORATE", Decimal("0"), 1, "FIXED", Decimal("0"), "BULLET", "MONTHLY",
                  None, "N", Decimal("0")])


def _bank_lifecycle(rows: Rows) -> None:
    """Emit FY2026 events per banking contract and month-end positions from the same state.

    The engine journals these events through fsdm_d_acct_rule; positions carry the same
    running amounts, which is what makes the position-to-GL reconciliation tie."""
    for c in CONTRACTS:
        if c["family"] in ("PNC", "REINS_ASSUMED"):
            continue                       # insurance is measured at group level (no positions)
        prod = c["product"]
        fam = c["family"]
        orig_in_window = c["orig"] >= ORIG_CUTOFF
        stage = c["stage"]
        if orig_in_window:
            settle = fam in ("INVESTMENT", "DERIVATIVE")
            _event(c, "TRADE_SETTLE" if settle else "ORIGINATION", c["orig"], c["orig"],
                   c["principal"], f"{'SETTLE' if settle else 'ORIG'}:{c['id']}")
            if fam == "MORTGAGE":
                _event(c, "FEE_CHARGE", c["orig"], c["orig"],
                       (c["principal"] * Decimal("0.005")).quantize(C2, rounding=ROUND_HALF_UP),
                       f"FEE:{c['id']}")
            if c["d1"]:
                _event(c, "D1_DEFER", c["orig"], c["orig"], c["d1"], f"D1:{c['id']}")
        traded = fam == "DERIVATIVE" or prod == "TRADE_SEC"
        running_fv = Decimal("0")
        for pi, pd in enumerate(PERIODS):
            m = pi + 1
            if pd < c["orig"]:
                continue
            # Allowance build on stage assignment (stage 1 keeps a base allowance).
            target = _allowance_target(prod, stage, c["principal"])
            if target > c["allowance"]:
                _event(c, "ECL_UPDATE", pd, pd,
                       target - c["allowance"], f"ECL:{c['id']}:{m}")
                c["allowance"] = target
            # Stage-3 write-off in August (utilises the allowance), once per contract.
            if stage == "3" and pd.month == 8 and not c.get("wo_done"):
                c["wo_done"] = True
                _event(c, "WRITE_OFF", date(pd.year, 8, 28), date(pd.year, 8, 28), c["allowance"], f"WO:{c['id']}")
                c["principal"] -= c["allowance"]
                c["allowance"] = Decimal("0")
                MOD_SK[0] += 1
                rows.add("fsi_d_contract_modification", COLUMNS["fsi_d_contract_modification"],
                         [MOD_SK[0], c["sk"], date(pd.year, 8, 28), "RESTRUCTURE", "N", None])
            # Floating-rate reset at the origination anniversary: the contract
            # re-prices, the stub-period interest (15th to month end) is
            # re-measured, and future accruals run at the new rate.
            if prod in ("MORT_5Y_VAR", "LOAN_CORP", "LOAN_RETAIL") and c["status"] == "ACTIVE" \
                    and not orig_in_window and pd.month == c["orig"].month:
                step = (c["sk"] % 7) - 3
                step = 1 if step == 0 else step
                new_rate = (c["rate"] + Decimal(step) * Decimal("0.0025")).quantize(
                    Decimal("0.0001"), rounding=ROUND_HALF_UP)
                true_up = (c["principal"] * (new_rate - c["rate"]) / Decimal(24)).quantize(
                    C2, rounding=ROUND_HALF_UP)
                if true_up != 0:
                    _event(c, "RATE_RESET", date(pd.year, pd.month, 15), pd,
                           true_up, f"RSTRT:{c['id']}:{m}")
                c["rate"] = new_rate
            # Contract modification: a small deterministic tranche renegotiates
            # terms in March and pays a modification fee (10% test not met).
            if prod in ("MORT_5Y_FIXED", "MORT_5Y_VAR") and c["status"] == "ACTIVE" \
                    and not orig_in_window and c["sk"] % 47 == 0 and pd.month == 3:
                fee = (Decimal("150") + Decimal(c["sk"] % 9) * Decimal("50")).quantize(
                    C2, rounding=ROUND_HALF_UP)
                _event(c, "MODIFICATION", date(pd.year, 3, 15), date(pd.year, 3, 28), fee, f"MOD:{c['id']}")
                MOD_SK[0] += 1
                rows.add("fsi_d_contract_modification", COLUMNS["fsi_d_contract_modification"],
                         [MOD_SK[0], c["sk"], date(pd.year, 3, 15), "MODIFICATION", "N", None])
            # Principal repayment / withdrawal at schedule or maturity.
            if c["status"] == "ACTIVE" and fam in ("MORTGAGE", "LOAN"):
                months_left = max(1, 300 - ((pd.year - c["orig"].year) * 12 + pd.month - c["orig"].month))
                repay = min((c["principal"] / Decimal(months_left)).quantize(C2, rounding=ROUND_HALF_UP),
                            c["principal"])
                _event(c, "REPAYMENT", pd, pd, repay,
                       f"REPAY:{c['id']}:{m}")
                c["principal"] -= repay
            elif fam in ("CASA", "TERM_DEPOSIT", "BORROWING", "REPO_SBL") and c["maturity"] \
                    and c["maturity"].year == pd.year and c["maturity"].month == pd.month:
                _event(c, "REPAYMENT", c["maturity"], c["maturity"], c["principal"], f"MAT:{c['id']}")
                c["principal"] = Decimal("0")
                c["status"] = "MATURED"
            # Interest accrual, then settlement.
            if c["status"] == "ACTIVE" and c["principal"] > 0:
                interest = (c["principal"] * c["rate"] / Decimal(12)).quantize(C2, rounding=ROUND_HALF_UP)
                _event(c, "INTEREST_ACCRUAL", pd, pd, interest,
                       f"INT:{c['id']}:{m}")
                c["accrued"] += interest
                pays_monthly = fam in ("MORTGAGE", "LOAN", "CARD") or prod == "CASA_NOSTRO"
                pays_at_maturity = c["maturity"] and c["maturity"].year == pd.year and c["maturity"].month == pd.month
                if pays_monthly or pays_at_maturity:
                    _event(c, "INTEREST_PAID", pd, pd, c["accrued"],
                           f"INTP:{c['id']}:{m}")
                    c["accrued"] = Decimal("0")
            # Card fees.
            if fam == "CARD":
                _event(c, "FEE_CHARGE", pd, pd, Decimal("4.95"),
                       f"FEE:{c['id']}:{m}")
            # Mark-to-market on trading books (booked in the position currency).
            if traded:
                move = (Decimal(str(((c["sk"] * 31 + pi * 17) % 200) - 95)) / Decimal("1000000")
                        * (c.get("notional") or c["principal"]))
                move = move.quantize(C2, rounding=ROUND_HALF_UP)
                running_fv += move
                _event(c, "MTM", pd, pd, move, f"MTM:{c['id']}:{m}")
                if c["nih"] == "1" and (pi + 1) % 3 == 0:
                    _event(c, "NIH_DIFF", pd, pd, (running_fv * Decimal("0.1")).quantize(C2,
                           rounding=ROUND_HALF_UP), f"NIH:{c['id']}:{m}")
            # Month-end position snapshot (one IFRS row per contract per period).
            stage_no = 1 if stage == "1" else (2 if stage == "2" else 3)
            rows.add("fct_position", COLUMNS["fct_position"],
                     [pd, c["sk"], "IFRS", c["ccy"], c["principal"], c["accrued"],
                      c["principal"] + running_fv if traded else c["principal"],
                      running_fv if traded else Decimal("0"), c["allowance"], c["dpd"], stage_no,
                      "Y" if stage == "POCI" else "N",
                      "FVTPL" if traded else ("FVOCI" if "FVOCI" in prod else "AC")])
            # US GAAP delta positions carry only the difference to IFRS.
            if c["d1"]:
                rows.add("fct_position", COLUMNS["fct_position"],
                         [pd, c["sk"], "USGAAP", c["ccy"], Decimal("0"), Decimal("0"), -c["d1"],
                          Decimal("0"), Decimal("0"), 0, 1, "N", "AC"])
            if c["nih"] == "1":
                nih_cum = (running_fv * Decimal("0.1")).quantize(C2, rounding=ROUND_HALF_UP)
                rows.add("fct_position", COLUMNS["fct_position"],
                         [pd, c["sk"], "USGAAP", c["ccy"], Decimal("0"), Decimal("0"), nih_cum,
                          nih_cum, Decimal("0"), 0, 1, "N", "FVTPL"])
            # ECL result row, tied to the allowance on the position.
            if c["allowance"] > 0 or stage != "1":
                pd12m = Decimal("0.01") if stage == "1" else (Decimal("0.05") if stage == "2" else Decimal("0.30"))
                rows.add("fct_expected_loss", COLUMNS["fct_expected_loss"],
                         [pd, c["sk"], "BASE", stage_no, pd12m, Decimal("0.45"), c["principal"],
                          c["allowance"], "Y" if stage in ("2", "3", "POCI") else "N"])


# ---------------------------------------------------------------------------
# Insurance book (P&C) with IFRS 17 groups, premiums, claims and measurement
# ---------------------------------------------------------------------------

INS_GROUP_SK: dict[str, int] = {}
INS_GROUP_CCY: dict[str, str] = {}
CLAIMS: list[dict] = []


def _insurance(rows: Rows) -> None:
    CONTRACT_SEQ[0] = len(CONTRACTS)      # continue the banking contract sequence
    n_home, n_motor = int(N_PNC * 0.4), int(N_PNC * 0.3)
    plan = [("PNC_HOME", "PROPERTY", "PAA"), ("PNC_MOTOR", "MOTOR", "PAA"), ("PNC_COMM", "PROPERTY", "GMM"),
            ("BANCASSUR", "PROPERTY", "PAA")]
    n_bancass = int(N_PNC * 0.1)
    counts = [n_home, n_motor, N_PNC - n_home - n_motor - n_bancass, n_bancass]
    p_idx = 0
    obj_sk = 0
    cov_sk = 0
    for prod, pnc_class, model in plan:
        for ent in ("008", "009"):
            ccy = {"008": "CAD", "009": "USD"}[ent]
            gsk = len(INS_GROUP_SK) + 1
            gid = f"GRP-{ent}-{prod}-2026"
            INS_GROUP_SK[gid] = gsk
            INS_GROUP_CCY[gid] = ccy
            rows.add("fsi_d_ins_group", COLUMNS["fsi_d_ins_group"],
                     [gsk, gid, f"{prod}-{ent}", 2026, "ONEROUS" if prod == "PNC_COMM" else "NO_SIG_RISK",
                      model, "ISSUED", ENT_SK[ent], PROD_SK[prod], ccy])
    gsk = len(INS_GROUP_SK) + 1
    INS_GROUP_SK["GRP-008-REINS_XOL-2026"] = gsk
    INS_GROUP_CCY["GRP-008-REINS_XOL-2026"] = "CAD"
    rows.add("fsi_d_ins_group", COLUMNS["fsi_d_ins_group"],
             [gsk, "GRP-008-REINS_XOL-2026", "REINS_XOL-008", 2026, "NO_SIG_RISK", "VFA", "REINS_HELD",
              ENT_SK["008"], PROD_SK["REINS_XOL"], "CAD"])
    reinsurer = _party(rows, "REINS-01", "INSURER", "Northlight Re (fictional)", "US", "reinsurance")

    rows.add("fsi_d_ins_reins_treaty", COLUMNS["fsi_d_ins_reins_treaty"],
             [1, "TRT-ASSUMED-XOL-01", "ASSUMED", "XOL", reinsurer, Decimal("0.3"),
              Decimal("5000000"), Decimal("40000000"), date(FY_FIRST, 1, 1), "CAD"])

    for prod, pnc_class, model in plan:
        for ent in ("008", "009"):
            ccy = {"008": "CAD", "009": "USD"}[ent]
            gid = f"GRP-{ent}-{prod}-2026"
            for _ in range(counts[[p[0] for p in plan].index(prod)]):
                p_idx += 1
                CONTRACT_SEQ[0] += 1
                sk = CONTRACT_SEQ[0]
                premium = Decimal(600 + (p_idx * 173) % 5200) if prod != "PNC_COMM" \
                    else Decimal(15000 + (p_idx * 397) % 90000)
                inception = date(FY_FIRST + (p_idx % 2), 1 + (p_idx % 12), 1 + p_idx % 27)
                expiry = date(inception.year + 1, inception.month, 27)
                contract = {"sk": sk, "id": f"POL-{p_idx:06d}", "product": prod, "family": "PNC",
                            "entity": ent, "ent_sk": ENT_SK[ent], "bl": "INSURANCE", "ccy": ccy,
                            "orig": inception, "maturity": expiry, "status": "ACTIVE", "al": "L",
                            "principal": premium, "allowance": Decimal("0"), "accrued": Decimal("0"),
                            "fv": Decimal("0"), "dpd": 0, "stage": "1", "d1": Decimal("0"),
                            "nih": Decimal("0"), "rate": Decimal("0"), "premium": premium, "group": gid}
                CONTRACTS.append(contract)
                obj_sk += 1
                obj_type = "VEHICLE" if prod == "PNC_MOTOR" else "BUILDING"
                rows.add("fsi_d_ins_insured_object", COLUMNS["fsi_d_ins_insured_object"],
                         [obj_sk, obj_type, f"OBJ-{p_idx:06d}", premium * Decimal("180"), ccy,
                          {"008": "CA", "009": "US"}[ent],
                          "CAT_ZONE_B" if p_idx % 11 == 0 else "NONE"])
                rows.add("fsi_d_ins_policy", COLUMNS["fsi_d_ins_policy"],
                         [sk, "PNC", "IN_FORCE", inception, expiry, "MONTHLY", premium,
                          premium * Decimal("180"), INS_GROUP_SK[gid]])
                cov_sk += 1
                cov_code = {"PNC_HOME": "FIRE", "PNC_MOTOR": "COLLISION", "PNC_COMM": "FIRE",
                            "BANCASSUR": "CREDIT_LIFE"}[prod]
                rows.add("fsi_d_ins_coverage", COLUMNS["fsi_d_ins_coverage"],
                         [cov_sk, sk, cov_code, "N", premium * Decimal("180"), premium])
                rows.add("fsi_d_ins_pnc", COLUMNS["fsi_d_ins_pnc"],
                         [sk, pnc_class, obj_sk, premium * Decimal("180"), premium,
                          "Y" if p_idx % 11 == 0 else "N"])
                # Claims: every 4th policy reports one claim in FY2026.
                if p_idx % 4 == 0:
                    m_report = 1 + (p_idx % 10)
                    cd = PERIODS[(m_report - 1) % len(PERIODS)]
                    claim_no = len(CLAIMS) + 1
                    claim = {"sk": claim_no, "id": f"CLM-{claim_no:06d}", "pol_sk": sk, "cov_sk": cov_sk,
                             "ccy": ccy, "group": gid, "month": m_report,
                             "total": (premium * Decimal("0.8")).quantize(C2, rounding=ROUND_HALF_UP)}
                    CLAIMS.append(claim)
                    rows.add("fsi_d_ins_claim", COLUMNS["fsi_d_ins_claim"],
                             [claim_no, claim["id"], sk, cov_sk, date(cd.year, cd.month, min(28, 5 + p_idx % 20)),
                              date(cd.year, cd.month, min(28, 20 + p_idx % 8)),
                              "CLOSED" if m_report <= 9 else "OPEN", "WEATHER" if pnc_class == "PROPERTY" else "IMPACT",
                              "Y" if p_idx % 12 == 0 else "N"])

    # Assumed reinsurance policy under the held treaty (VFA group).
    CONTRACT_SEQ[0] += 1
    sk = CONTRACT_SEQ[0]
    CONTRACTS.append({"sk": sk, "id": "POL-RNS-000001", "product": "REINS_XOL", "family": "REINS_ASSUMED",
                      "entity": "008", "ent_sk": ENT_SK["008"], "bl": "INSURANCE", "ccy": "CAD",
                      "orig": date(FY_FIRST, 1, 1), "maturity": date(2026, 12, 31), "status": "ACTIVE",
                      "al": "A", "principal": Decimal("600000"), "allowance": Decimal("0"),
                      "accrued": Decimal("0"), "fv": Decimal("0"), "dpd": 0, "stage": "1",
                      "d1": Decimal("0"), "nih": Decimal("0"), "rate": Decimal("0"),
                      "premium": Decimal("600000"), "group": "GRP-008-REINS_XOL-2026"})
    rows.add("fsi_d_ins_policy", COLUMNS["fsi_d_ins_policy"],
             [sk, "REINS", "IN_FORCE", date(FY_FIRST, 1, 1), date(2026, 12, 31), "ANNUAL",
              Decimal("600000"), Decimal("40000000"), INS_GROUP_SK["GRP-008-REINS_XOL-2026"]])
    rows.add("fsi_d_ins_reins_cession", COLUMNS["fsi_d_ins_reins_cession"],
             [1, sk, Decimal("1.0"), Decimal("40000000")])

    # Premiums, claim financials, premium events and IFRS 17 measurement, per period.
    policy_by_sk = {c["sk"]: c for c in CONTRACTS if c["family"] in ("PNC", "REINS_ASSUMED")}
    for pi, pd in enumerate(PERIODS):
        m = pi + 1
        lrc: dict[str, Decimal] = {}
        lic: dict[str, Decimal] = {}
        revenue: dict[str, Decimal] = {}
        for c in CONTRACTS:
            if c["family"] not in ("PNC", "REINS_ASSUMED"):
                continue
            active = c["orig"] <= pd < c["maturity"]
            gid = c["group"]
            pmodel = PRODUCT_BY_CODE[c["product"]][5].replace("IFRS17_", "")
            if active:
                prem = c["premium"]
                if pmodel == "PAA":
                    lrc[gid] = lrc.get(gid, Decimal("0")) + prem          # one month remaining coverage
                elif pmodel == "GMM":
                    bel = prem * Decimal("3")
                    lrc[gid] = lrc.get(gid, Decimal("0")) + (bel * Decimal("1.03")).quantize(
                        C2, rounding=ROUND_HALF_UP)
                else:                                                     # VFA (held)
                    lrc[gid] = lrc.get(gid, Decimal("0")) + prem
                revenue[gid] = revenue.get(gid, Decimal("0")) + prem
                _event(c, "PREMIUM_DUE", pd, pd, prem, f"PREM:{c['id']}:{m}")
            if c["family"] == "PNC" and pi >= 1 and PERIODS[pi - 1] >= c["orig"]:
                _event(c, "PREMIUM_PAID", pd, pd,
                       c["premium"], f"PREMP:{c['id']}:{pi}")
        for claim in CLAIMS:
            paid = Decimal("0")
            for inst, share in ((0, Decimal("0.4")), (1, Decimal("0.35")), (2, Decimal("0.25"))):
                if claim["month"] + inst == m:
                    paid = (claim["total"] * share).quantize(C2, rounding=ROUND_HALF_UP)
            case = Decimal("0")
            if claim["month"] <= m < claim["month"] + 3:
                paid_so_far = claim["total"] * (
                    Decimal("0.4") * (1 if m >= claim["month"] else 0)
                    + Decimal("0.35") * (1 if m >= claim["month"] + 1 else 0)
                    + Decimal("0.25") * (1 if m >= claim["month"] + 2 else 0))
                case = (claim["total"] - paid_so_far).quantize(C2, rounding=ROUND_HALF_UP)
                if case < 0:
                    case = Decimal("0")
            ibnr = (case * Decimal("0.15")).quantize(C2, rounding=ROUND_HALF_UP)
            if claim["month"] <= m < claim["month"] + 3:
                lic[claim["group"]] = lic.get(claim["group"], Decimal("0")) + case + ibnr
            rows.add("fct_ins_claim_financial", COLUMNS["fct_ins_claim_financial"],
                     [pd, claim["sk"], claim["ccy"], paid,
                      (paid * Decimal("0.05")).quantize(C2, rounding=ROUND_HALF_UP) if paid else Decimal("0"),
                      case, ibnr, Decimal("0")])
            if paid:
                _event(policy_by_sk[claim["pol_sk"]], "CLAIM_PAID", pd,
                       pd, paid, f"CLMP:{claim['id']}:{m}")
        for c in CONTRACTS:
            if c["family"] == "PNC":
                due = c["premium"] if c["orig"] <= pd else Decimal("0")
                rows.add("fct_ins_premium", COLUMNS["fct_ins_premium"],
                         [pd, c["sk"], c["ccy"], due, due, Decimal("0"), Decimal("0"),
                          (due * Decimal("0.1")).quantize(C2, rounding=ROUND_HALF_UP)])
        for gid, gsk in INS_GROUP_SK.items():
            ccy = INS_GROUP_CCY[gid]
            l = lrc.get(gid, Decimal("0"))
            li = lic.get(gid, Decimal("0"))
            rev = revenue.get(gid, Decimal("0"))
            rows.add("fct_ifrs17_measurement", COLUMNS["fct_ifrs17_measurement"],
                     [pd, gsk, ccy, (l * Decimal("0.9")).quantize(C2, rounding=ROUND_HALF_UP),
                      (l * Decimal("0.02")).quantize(C2, rounding=ROUND_HALF_UP),
                      (l * Decimal("0.01")).quantize(C2, rounding=ROUND_HALF_UP), l, li, rev])


# ---------------------------------------------------------------------------
# Product lifecycle event library (governed catalog: emitted + planned events)
# ---------------------------------------------------------------------------

# (family, seq, event_type, name, description, trigger, treatment, rule_id, emitted)
LIFECYCLE: list[tuple] = [
    ("MORTGAGE", 10, "ORIGINATION", "Origination and funding",
     "Loan advances to the customer; receivable recognised at fair value",
     "Funding instruction accepted", "IFRS 9 initial recognition at fair value (5.1.1)",
     None, "Y"),
    ("MORTGAGE", 20, "FEE_CHARGE", "Arrangement fee charged",
     "Origination fee debited to the customer settlement account",
     "Drawdown settlement", "Fee income on inception (transaction price allocation)",
     None, "Y"),
    ("MORTGAGE", 30, "INTEREST_ACCRUAL", "Interest accrual",
     "Monthly interest accrued on the effective interest basis",
     "Month-end accrual job", "Effective interest method (IFRS 9 B5.4)",
     None, "Y"),
    ("MORTGAGE", 40, "INTEREST_PAID", "Interest settled",
     "Contractual monthly payment received and applied",
     "Customer payment", "Cash receipt clears interest receivable", None, "Y"),
    ("MORTGAGE", 50, "REPAYMENT", "Principal repayment",
     "Scheduled amortisation payment reduces the receivable",
     "Customer payment", "Derecognition of repayment component", None, "Y"),
    ("MORTGAGE", 55, "RATE_RESET", "Rate reset",
     "Floating-rate contract re-priced at the anniversary; stub-period interest re-measured",
     "Index reset date", "Stub interest re-measured; future accruals at the new rate", None, "Y"),
    ("MORTGAGE", 60, "ECL_UPDATE", "Impairment stage update",
     "SICR reassessment and allowance remeasurement",
     "Month-end risk review", "IFRS 9 general approach staging and ECL (5.5)",
     None, "Y"),
    ("MORTGAGE", 70, "WRITE_OFF", "Write-off",
     "Unrecoverable balance written off against the allowance",
     "Recovery assessment", "Write-off utilises allowance (IFRS 9 5.5.6)", None, "Y"),
    ("MORTGAGE", 80, "DELINQUENCY_TRIGGER", "Delinquency transition",
     "DPD thresholds move the contract through stages",
     "Payment missed", "Stage 2/3 staging on DPD backstop", None, "N"),
    ("MORTGAGE", 90, "MODIFICATION", "Contract modification",
     "Rate or tenor renegotiated with the borrower",
     "Approved hardship application", "Modification accounting (gain/loss assessment)",
     None, "Y"),
    ("MORTGAGE", 100, "PAYOFF", "Payoff and discharge",
     "Early settlement and charge release",
     "Redemption request", "Derecognition (IFRS 9 3.2)", None, "N"),
    ("LOAN", 10, "ORIGINATION", "Origination and funding", "Term loan advanced",
     "Facility utilisation", "IFRS 9 initial recognition", None, "Y"),
    ("LOAN", 20, "INTEREST_ACCRUAL", "Interest accrual", "Monthly accrual on the loan",
     "Month-end accrual job", "Effective interest method", None, "Y"),
    ("LOAN", 30, "INTEREST_PAID", "Interest settled", "Periodic interest collected",
     "Customer payment", "Cash receipt clears receivable", None, "Y"),
    ("LOAN", 40, "REPAYMENT", "Principal repayment", "Scheduled amortisation",
     "Customer payment", "Derecognition of repayment component", None, "Y"),
    ("LOAN", 45, "RATE_RESET", "Rate reset", "Floating-rate loan re-priced at the anniversary",
     "Index reset date", "Stub interest re-measured; future accruals at the new rate", None, "Y"),
    ("LOAN", 50, "ECL_UPDATE", "Impairment stage update", "Allowance remeasurement",
     "Month-end risk review", "IFRS 9 general approach", None, "Y"),
    ("LOAN", 60, "WRITE_OFF", "Write-off", "Unrecoverable balance written off",
     "Recovery assessment", "Write-off utilises allowance", None, "Y"),
    ("LOAN", 70, "COVENANT_BREACH", "Covenant breach", "Financial covenant tested and breached",
     "Covenant test job", "SICR trigger assessment", None, "N"),
    ("LOAN", 80, "RESTRUCTURE", "Restructure", "Troubled loan restructured",
     "Approved forbearance", "Modification accounting", None, "N"),
    ("CASA", 10, "ORIGINATION", "Account opening", "Deposit account opened and funded",
     "Account opening", "Deposit liability at proceeds", None, "Y"),
    ("CASA", 20, "INTEREST_ACCRUAL", "Interest accrual", "Monthly credit interest accrued",
     "Month-end accrual job", "Interest expense accrual", None, "Y"),
    ("CASA", 30, "INTEREST_PAID", "Interest credited", "Accrued interest credited to the account",
     "Month-end sweep", "Cash settlement of payable", None, "Y"),
    ("CASA", 40, "REPAYMENT", "Withdrawal", "Customer withdrawal reduces the deposit",
     "Customer withdrawal", "Liability derecognition", None, "N"),
    ("CASA", 45, "ECL_UPDATE", "Deposit allowance update", "Synthetic allowance on the deposit book",
     "Month-end risk review", "Synthetic simplification: allowance applied to deposits", None, "Y"),
    ("CASA", 50, "DORMANCY", "Dormancy transfer", "Inactive balances moved to unclaimed",
     "Dormancy sweep", "Regulatory unclaimed-balance treatment", None, "N"),
    ("TERM_DEPOSIT", 10, "ORIGINATION", "Deposit placed", "Term deposit booked",
     "Rate acceptance", "Deposit liability at proceeds", None, "Y"),
    ("TERM_DEPOSIT", 20, "INTEREST_ACCRUAL", "Interest accrual", "Accrual at contracted rate",
     "Month-end accrual job", "Interest expense accrual", None, "Y"),
    ("TERM_DEPOSIT", 30, "INTEREST_PAID", "Interest settled", "Interest paid at agreed frequency",
     "Payment run", "Cash settlement of payable", None, "N"),
    ("TERM_DEPOSIT", 40, "REPAYMENT", "Maturity repayment", "Principal returned at maturity",
     "Maturity job", "Liability derecognition", None, "Y"),
    ("TERM_DEPOSIT", 45, "ECL_UPDATE", "Deposit allowance update", "Synthetic allowance on term deposits",
     "Month-end risk review", "Synthetic simplification: allowance applied to deposits", None, "Y"),
    ("TERM_DEPOSIT", 50, "RENEWAL", "Auto-renewal", "Matured deposit rolled into a new term",
     "Auto-renew flag", "New contract recognition", None, "N"),
    ("CARD", 10, "ORIGINATION", "Card issued", "Credit limit drawn at issue",
     "Card activation", "Receivable at drawn amount", None, "Y"),
    ("CARD", 20, "FEE_CHARGE", "Fees charged", "Annual and service fees billed",
     "Billing cycle", "Fee income recognition", None, "Y"),
    ("CARD", 30, "INTEREST_ACCRUAL", "Interest accrual", "Revolving interest accrued",
     "Month-end accrual job", "Effective interest on revolving balance", None, "Y"),
    ("CARD", 40, "INTEREST_PAID", "Interest settled", "Interest debited to the card balance",
     "Billing cycle", "Cash settlement of receivable", None, "Y"),
    ("CARD", 50, "REPAYMENT", "Card payment", "Customer payment reduces the balance",
     "Customer payment", "Derecognition of repayment component", None, "N"),
    ("CARD", 60, "ECL_UPDATE", "Impairment stage update", "Allowance remeasurement on the revolving book",
     "Month-end risk review", "IFRS 9 general approach", None, "Y"),
    ("CARD", 70, "WRITE_OFF", "Charge-off", "Uncollectible balance charged off",
     "Recovery assessment", "Write-off utilises allowance", None, "Y"),
    ("CARD", 80, "CHARGEBACK", "Chargeback", "Disputed transaction reversed",
     "Network dispute", "Fee income and receivable adjustment", None, "N"),
    ("INVESTMENT", 10, "TRADE_SETTLE", "Settlement", "Securities purchased and settled at cost",
     "Trade confirmation", "Initial recognition at trade cost", None, "Y"),
    ("INVESTMENT", 20, "INTEREST_ACCRUAL", "Coupon accrual", "Bond coupon accrued",
     "Month-end accrual job", "Effective interest or coupon accrual", None, "Y"),
    ("INVESTMENT", 30, "INTEREST_PAID", "Coupon received", "Coupon collected in cash",
     "Coupon date", "Cash receipt clears receivable", None, "N"),
    ("INVESTMENT", 35, "MTM", "Mark-to-market", "Fair value movement on the trading book",
     "Valuation job", "FVTPL fair value movement", None, "Y"),
    ("INVESTMENT", 38, "ECL_UPDATE", "Bond allowance update", "Synthetic allowance on the bond book",
     "Month-end risk review", "Synthetic simplification: allowance applied to bonds", None, "Y"),
    ("INVESTMENT", 40, "D1_DEFER", "Day-one difference", "US GAAP day-one gain difference on the AC book",
     "Trade at off-market price", "US GAAP recognises day-one gain; IFRS defers",
     "R-D1", "N"),
    ("INVESTMENT", 50, "REVALUATION_FVOCI", "FVOCI remeasurement", "Fair value change through OCI",
     "Month-end pricing", "FVOCI reserve movement", None, "N"),
    ("INVESTMENT", 60, "DISPOSAL", "Disposal", "Securities sold",
     "Trade confirmation", "Derecognition and recycling", None, "N"),
    ("DERIVATIVE", 10, "TRADE_SETTLE", "Trade booked", "Derivative traded at nil initial cost",
     "Trade confirmation", "Recognition at fair value; nil initial cost", None, "Y"),
    ("DERIVATIVE", 20, "MTM", "Mark-to-market", "Daily/monthly fair value movement through P&L",
     "Valuation job", "FVTPL fair value movement", None, "Y"),
    ("DERIVATIVE", 30, "NIH_DIFF", "Hedge basis difference", "US GAAP treats the swap as not designated",
     "Month-end US GAAP run", "US GAAP FV through P&L vs IFRS hedge accounting",
     "R-NIH", "Y"),
    ("DERIVATIVE", 40, "MARGIN_CALL", "Margin movement", "Collateral posted or received on variation margin",
     "Margin call", "Collateral recognised as asset/liability", None, "N"),
    ("DERIVATIVE", 50, "SETTLEMENT_MATURITY", "Maturity settlement", "Net settlement at maturity",
     "Maturity job", "Derecognition at settlement", None, "N"),
    ("REPO_SBL", 10, "ORIGINATION", "Repo executed", "Cash received against securities pledged",
     "Trade confirmation", "Secured borrowing at proceeds", None, "Y"),
    ("REPO_SBL", 20, "INTEREST_ACCRUAL", "Repo interest accrual", "Repo rate accrual on the cash leg",
     "Month-end accrual job", "Interest expense accrual", None, "Y"),
    ("REPO_SBL", 30, "INTEREST_PAID", "Repo interest settled", "Interest settled with the counterparty",
     "Payment run", "Cash settlement of payable", None, "N"),
    ("REPO_SBL", 40, "REPAYMENT", "Repo unwound", "Cash returned and securities released",
     "Maturity job", "Liability derecognition", None, "N"),
    ("REPO_SBL", 45, "ECL_UPDATE", "Repo allowance update", "Synthetic allowance on the repo book",
     "Month-end risk review", "Synthetic simplification: allowance applied to repos", None, "Y"),
    ("REPO_SBL", 50, "MARGIN_CALL", "Margin call", "Haircut top-up required",
     "Market move", "Collateral adjustment", None, "N"),
    ("BORROWING", 10, "ORIGINATION", "Bond issued", "Benchmark bond issued at par",
     "Issuance settlement", "Liability at proceeds", None, "Y"),
    ("BORROWING", 20, "INTEREST_ACCRUAL", "Coupon accrual", "Semi-annual coupon accrued monthly",
     "Month-end accrual job", "Interest expense accrual", None, "Y"),
    ("BORROWING", 30, "INTEREST_PAID", "Coupon paid", "Coupon paid to holders",
     "Coupon date", "Cash settlement of payable", None, "N"),
    ("BORROWING", 40, "REPAYMENT", "Bond matured", "Principal repaid at maturity",
     "Maturity job", "Liability derecognition", None, "N"),
    ("BORROWING", 45, "ECL_UPDATE", "Bond allowance update", "Synthetic allowance on issued bonds",
     "Month-end risk review", "Synthetic simplification: allowance applied to own debt", None, "Y"),
    ("PNC", 10, "PREMIUM_DUE", "Premium due", "Written premium recognised as it becomes due",
     "Billing cycle", "Insurance revenue on coverage basis (IFRS 17 PAA/GMM)",
     "R-PREM", "Y"),
    ("PNC", 20, "PREMIUM_PAID", "Premium collected", "Premium collected from the policyholder",
     "Payment run", "Cash receipt clears premium receivable", "R-PREMPAID", "Y"),
    ("PNC", 30, "CLAIM_PAID", "Claim paid", "Indemnity and expense payments on notified claims",
     "Claims adjudication", "Claims expense; reserve movements measurement-backed",
     "R-CLAIM", "Y"),
    ("PNC", 40, "CLAIM_REPORTED", "Claim reported", "FNOL recorded and case reserve established",
     "First notice of loss", "LIC increase for case reserve", None, "N"),
    ("PNC", 50, "CLAIM_IBNR", "IBNR booked", "Incurred-but-not-reported reserve established",
     "Reserving valuation", "LIC increase for IBNR", None, "N"),
    ("PNC", 60, "POLICY_LAPSE", "Policy lapse", "Coverage terminated for non-payment",
     "Grace period expiry", "LRC derecognition", None, "N"),
    ("REINS_ASSUMED", 10, "PREMIUM_DUE", "Assumed premium due", "Ceded premium billed under the treaty",
     "Treaty accounting", "Reinsurance held asset (IFRS 17 VFA)", "R-PREM", "Y"),
    ("REINS_ASSUMED", 20, "CLAIM_PAID", "Recovery booked", "Losses recovered from the reinsurer",
     "Claims bordereau", "Recovery reduces claims expense", "R-CLAIM", "N"),
    ("REINS_ASSUMED", 30, "RECOVERY_DISPUTE", "Recovery disputed", "Reinsurer disputes the recovery",
     "Bordereau review", "Recoverable reassessment", None, "N"),
    ("INTERNAL", 10, "OPEN_BALANCE", "Opening balance sheet", "Engine posts opening balances from the map rules",
     "Close run start", "Opening stock contra retained earnings", "ENGINE", "Y"),
    ("INTERNAL", 20, "FX_REVAL", "FX revaluation", "Month-end revaluation of foreign-currency cash",
     "Close run revaluation step", "Unrealised FX gain/loss through P&L", "ENGINE", "Y"),
    ("INTERNAL", 30, "TAX_DEFER", "Deferred tax movement", "Quarterly deferred tax posting",
     "Tax close", "Deferred tax on temporary differences", "ENGINE", "Y"),
    ("INTERNAL", 40, "LG_DIFF", "Local GAAP difference", "Quarterly statutory difference posting (UK)",
     "Statutory close", "Statutory adjustment accounts", "ENGINE", "Y"),
    ("INTERNAL", 15, "ORIGINATION", "Hook contract opened", "Allocation hook contracts are opened per entity",
     "Close run setup", "No journal: the hook carries no product balance", None, "Y"),
    ("INTERNAL", 50, "FTP_ALLOC", "Funds transfer pricing", "Monthly FTP charge and credit across business lines",
     "Management close", "MGMT ledger allocation; nets to zero", "ENGINE", "Y"),
    ("INTERNAL", 55, "IFRS17_MEASURE", "IFRS 17 measurement", "Monthly LRC/LIC movement to the GL per group",
     "Insurance close", "Contract liability remeasurement; contra 2042", "ENGINE", "Y"),
    ("INTERNAL", 60, "MGMT_ALLOC", "Overhead allocation", "Monthly overhead allocation to business lines",
     "Management close", "MGMT ledger allocation; nets to zero", "ENGINE", "Y"),
]


def _lifecycle(rows: Rows) -> None:
    for fam, seq, etype, name, desc, trig, treat, rule, emitted in LIFECYCLE:
        rows.add("fsi_d_lifecycle_event", COLUMNS["fsi_d_lifecycle_event"],
                 [fam, seq, etype, name, desc, trig, treat, rule, emitted, "ACTIVE", date(FY_FIRST, 1, 1)])


# ---------------------------------------------------------------------------
# SOX controls, capability agents, reports
# ---------------------------------------------------------------------------

CONTROLS: list[tuple] = [
    # (id, name, apqc, process, objective, risk, assertions, key, type, nature, freq, owner, prep, rev, evidence, system)
    ("CTL-001", "Journal entry approval before posting", "9.3.2", "Record-to-report",
     "All manual journals carry preparer and approver sign-off before posting",
     "Unauthorised or erroneous journals post to the GL", "E,A", "Y", "PREVENTIVE", "MANUAL", "PER_TXN",
     "Group Controller", "fin.prep1", "fin.rev1", "Workflow approval record", "volt-ledger"),
    ("CTL-002", "Automated journal balancing gate", "9.3.2", "Record-to-report",
     "System rejects any journal where debits do not equal credits",
     "Unbalanced journals corrupt the trial balance", "A", "Y", "PREVENTIVE", "AUTOMATED", "CONTINUOUS",
     "Group Controller", "system", "fin.rev1", "Engine balancing gate log", "volt-ledger"),
    ("CTL-003", "Period lock after close", "9.3.4.8", "Record-to-report",
     "Accounting periods are locked at close and reopening requires approval",
     "Late postings change reported results after sign-off", "VL", "Y", "PREVENTIVE", "IT_DEPENDENT",
     "MONTHLY", "Group Controller", "fin.prep1", "fin.rev2", "Lock report", "volt-ledger"),
    ("CTL-004", "Bank reconciliation review", "9.3.4.8", "Record-to-report",
     "Bank and nostro reconciliations completed and reviewed within SLA",
     "Unrecorded cash movements", "E,C", "Y", "DETECTIVE", "MANUAL", "MONTHLY",
     "Treasury Controller", "tre.prep1", "tre.rev1", "Recon certification", "subledger"),
    ("CTL-005", "Nostro balance FX revaluation review", "9.3.4.8", "Treasury",
     "Month-end FX revaluation of monetary items is reviewed and approved",
     "Misstated FX gains and losses", "A", "Y", "DETECTIVE", "MANUAL", "MONTHLY",
     "Treasurer", "tre.prep2", "tre.rev1", "Revaluation review sign-off", "volt-ledger"),
    ("CTL-006", "ECL model change approval", "9.1.3", "Risk and model governance",
     "Model changes follow the model-risk lifecycle with validation sign-off",
     "Unapproved model changes misstate provisions", "A", "Y", "PREVENTIVE", "MANUAL", "PER_TXN",
     "Chief Risk Officer", "risk.prep1", "risk.rev1", "Model change record", "model-gov"),
    ("CTL-007", "IFRS 9 stage classification review", "9.1.3", "Risk and model governance",
     "Stage classifications (SICR) reviewed against DPD and forward-looking triggers",
     "Misstaged exposures understate ECL", "A", "Y", "DETECTIVE", "IT_DEPENDENT", "MONTHLY",
     "Chief Risk Officer", "risk.prep1", "risk.rev2", "Stage review evidence", "volt-ledger"),
    ("CTL-008", "Insurance reserve adequacy review", "9.7.4.6", "Insurance reserving",
     "Case reserves and IBNR reviewed by the reserving actuary each quarter",
     "Understated claim liabilities", "A,C", "Y", "DETECTIVE", "MANUAL", "QUARTERLY",
     "Chief Actuary", "act.prep1", "act.rev1", "Reserve review memorandum", "policy-admin"),
    ("CTL-009", "Claims payment authorisation", "9.7.4.6", "Insurance claims",
     "Claim payments above threshold carry dual authorisation",
     "Fraudulent or duplicate claim payments", "E,O", "Y", "PREVENTIVE", "MANUAL", "PER_TXN",
     "Head of Claims", "clm.prep1", "clm.rev1", "Payment authorisation", "policy-admin"),
    ("CTL-010", "Deferred tax computation review", "9.5.1", "Tax",
     "Deferred tax movements reviewed against the temporary difference schedule",
     "Misstated tax provision", "A", "Y", "DETECTIVE", "MANUAL", "QUARTERLY",
     "Head of Tax", "tax.prep1", "tax.rev1", "Tax provision pack", "volt-ledger"),
    ("CTL-011", "FTP methodology change approval", "9.3.2", "Management reporting",
     "FTP curve and methodology changes approved by the ALCO",
     "Misallocated funds transfer pricing", "A", "N", "PREVENTIVE", "MANUAL", "QUARTERLY",
     "Treasurer", "tre.prep2", "cfo.rev1", "ALCO minutes", "volt-ledger"),
    ("CTL-012", "Management book net-zero check", "9.3.2", "Management reporting",
     "The MGMT ledger nets to zero per entity and period before management packs are issued",
     "Allocation errors leak into management reporting", "A", "Y", "DETECTIVE", "IT_DEPENDENT", "MONTHLY",
     "Head of FP&A", "fin.prep2", "fin.rev2", "Net-zero check output", "volt-ledger"),
    ("CTL-013", "Translation and CTA review", "9.3.2", "Consolidation",
     "Closing and average rates and the CTA balancing figure are reviewed at consolidation",
     "Misstated consolidated results", "A", "Y", "DETECTIVE", "MANUAL", "MONTHLY",
     "Head of Consolidation", "cons.prep1", "cons.rev1", "Translation pack", "volt-ledger"),
    ("CTL-014", "Access review - finance systems", "12.3.1", "IT controls",
     "User access to finance systems reviewed quarterly; leavers removed",
     "Unauthorised access to financial data", "E", "Y", "PREVENTIVE", "IT_DEPENDENT", "QUARTERLY",
     "CISO", "iam.prep1", "iam.rev1", "Access review tool export", "IAM"),
    ("CTL-015", "Change management - ledger engine", "12.3.2", "IT controls",
     "Changes to accounting rules follow the release process with test evidence",
     "Unauthorised accounting logic changes", "A", "Y", "PREVENTIVE", "IT_DEPENDENT", "PER_TXN",
     "CTO", "dev.prep1", "dev.rev1", "Deployment record", "CI/CD"),
    ("CTL-016", "Reconciliation break aging escalation", "9.3.4.8", "Record-to-report",
     "Recon breaks older than 30 days escalate to the controller",
     "Aging breaks hide errors", "C", "Y", "DETECTIVE", "MANUAL", "MONTHLY",
     "Group Controller", "fin.prep1", "fin.rev2", "Escalation log", "subledger"),
    ("CTL-017", "Premium receivable aging review", "9.7.4.6", "Insurance premium",
     "Premium receivable aging reviewed; arrears chased",
     "Unbilled or uncollected premiums", "E,VR", "N", "DETECTIVE", "MANUAL", "MONTHLY",
     "Head of Insurance Ops", "ins.prep1", "ins.rev1", "Aging report", "policy-admin"),
    ("CTL-018", "Term deposit payout verification", "9.3.4.8", "Deposits",
     "Matured deposit payouts verified against the contract record",
     "Payment to wrong account", "E,O", "N", "PREVENTIVE", "MANUAL", "PER_TXN",
     "Head of Deposit Ops", "dep.prep1", "dep.rev1", "Payout checklist", "core-banking"),
    ("CTL-019", "Card chargeback monitoring", "9.3.4.8", "Cards",
     "Chargeback rates and exceptions monitored",
     "Fee income and receivable misstatement", "A", "N", "DETECTIVE", "IT_DEPENDENT", "CONTINUOUS",
     "Head of Cards", "card.prep1", "card.rev1", "Monitoring dashboard", "cards-platform"),
    ("CTL-020", "Repo haircut and margin call review", "9.3.4.8", "Treasury",
     "Repo collateral haircuts and margin calls reviewed",
     "Under-collateralised exposure", "A", "Y", "DETECTIVE", "MANUAL", "DAILY",
     "Treasurer", "tre.prep1", "tre.rev1", "Margin call log", "collateral-mgmt"),
    ("CTL-021", "Swap hedge designation documentation", "9.1.3", "Treasury",
     "Hedge documentation completed at inception and reassessed",
     "Failed hedge accounting restatements", "E,A", "Y", "PREVENTIVE", "MANUAL", "PER_TXN",
     "Head of Treasury Accounting", "tre.prep3", "tre.rev2", "Hedge documentation pack", "volt-ledger"),
    ("CTL-022", "Wealth portfolio pricing source control", "9.1.3", "Wealth",
     "Independent price source checks for portfolio valuation",
     "Stale or manipulated prices", "A", "Y", "DETECTIVE", "MANUAL", "MONTHLY",
     "Head of Wealth Ops", "wm.prep1", "wm.rev1", "Price challenge sheet", "market-data"),
    ("CTL-023", "Intercompany elimination review", "9.3.2", "Consolidation",
     "Intercompany balances agree and eliminate at consolidation",
     "Consolidation misstatement", "A,C", "Y", "DETECTIVE", "MANUAL", "MONTHLY",
     "Head of Consolidation", "cons.prep1", "cons.rev2", "IC agreement report", "consolidation"),
    ("CTL-024", "Regulatory return reconciliation", "9.5.1", "Regulatory reporting",
     "Regulatory returns reconcile to the GL before submission",
     "Inaccurate regulatory filings", "A,C", "Y", "DETECTIVE", "MANUAL", "MONTHLY",
     "Head of Regulatory Reporting", "reg.prep1", "reg.rev1", "Return reconciliation", "volt-ledger"),
    ("CTL-025", "Trial balance net-zero gate", "9.3.2", "Record-to-report",
     "Trial balance must net to zero per entity, ledger and currency before close sign-off",
     "Broken trial balance published", "A", "Y", "DETECTIVE", "IT_DEPENDENT", "MONTHLY",
     "Group Controller", "system", "fin.rev1", "TB gate output", "volt-ledger"),
    ("CTL-026", "Suspense account monitoring", "9.3.4.8", "Record-to-report",
     "Suspense/exception accounts reviewed and cleared within SLA",
     "Parked errors accumulate", "C", "Y", "DETECTIVE", "MANUAL", "MONTHLY",
     "Group Controller", "fin.prep2", "fin.rev1", "Suspense aging", "volt-ledger"),
    ("CTL-027", "Day-one gain difference review", "9.3.2", "Multi-GAAP reporting",
     "US GAAP day-one difference entries reviewed against the IFRS base",
     "Delta ledger errors", "A", "N", "DETECTIVE", "MANUAL", "MONTHLY",
     "Group Controller", "fin.prep1", "fin.rev3", "Delta ledger review", "volt-ledger"),
    ("CTL-028", "Manual adjustment dual sign-off", "9.3.2", "Record-to-report",
     "Top-side adjustments require engagement-lead approval",
     "Management override", "E,O", "Y", "PREVENTIVE", "MANUAL", "PER_TXN",
     "Group Controller", "fin.prep1", "cfo.rev1", "Adjustment approval", "volt-ledger"),
    ("CTL-029", "Key report change control", "9.3.2", "Management reporting",
     "Report definition changes versioned and approved",
     "Silent report logic changes", "A", "N", "PREVENTIVE", "IT_DEPENDENT", "PER_TXN",
     "Head of FP&A", "fpna.prep1", "fpna.rev1", "Change log", "volt-ledger"),
    ("CTL-030", "Data quality threshold monitoring", "9.1.3", "Data governance",
     "Data quality metrics monitored with thresholds; breaches raised",
     "Downstream misstatement from bad data", "C,A", "Y", "DETECTIVE", "IT_DEPENDENT", "CONTINUOUS",
     "Chief Data Officer", "dq.prep1", "dq.rev1", "DQ dashboard", "data-platform"),
]

DEFICIENCIES = [
    ("DEF-001", "CTL-016", date(2026, 5, 28), "SIGNIFICANT",
     "Recon break escalation not consistently applied in March-May; aging exceeded 45 days",
     "REMEDIATION", date(2026, 12, 31), "Group Controller"),
    ("DEF-002", "CTL-017", date(2026, 7, 28), "DEFICIENCY",
     "Premium receivable aging review performed late in two months",
     "CLOSED", date(2026, 9, 30), "Head of Insurance Ops"),
    ("DEF-003", "CTL-024", date(2026, 10, 28), "DEFICIENCY",
     "One return reconciliation had an unsupported timing difference",
     "OPEN", date(2027, 1, 31), "Head of Regulatory Reporting"),
    ("DEF-004", "CTL-020", date(2026, 11, 28), "DEFICIENCY",
     "Margin call log incomplete for one counterparty week",
     "OPEN", date(2027, 2, 28), "Treasurer"),
]


def _controls(rows: Rows) -> None:
    for c in CONTROLS:
        (cid, name, apqc, proc, obj, risk, assertion, key, ctype, nature, freq, owner, prep, rev,
         evidence, system) = c
        rows.add("fsdm_d_control", COLUMNS["fsdm_d_control"],
                 [cid, name, apqc, proc, obj, risk, assertion, key, ctype, nature, freq, owner, prep, rev,
                  evidence, system, "ACTIVE", date(FY_FIRST, 1, 1)])
    # Coverage: every control covers its process; product-adjacent ones name families too.
    family_map = {"CTL-007": ["MORTGAGE", "LOAN", "CARD"], "CTL-008": ["PNC"], "CTL-009": ["PNC"],
                  "CTL-017": ["PNC"], "CTL-018": ["TERM_DEPOSIT", "CASA"], "CTL-019": ["CARD"],
                  "CTL-020": ["REPO_SBL"], "CTL-021": ["DERIVATIVE"], "CTL-022": ["INVESTMENT"]}
    for c in CONTROLS:
        cid, proc = c[0], c[3]
        rows.add("fsdm_f_control_coverage", COLUMNS["fsdm_f_control_coverage"],
                 [cid, "PROCESS", proc])
        for fam in family_map.get(cid, []):
            rows.add("fsdm_f_control_coverage", COLUMNS["fsdm_f_control_coverage"],
                     [cid, "PRODUCT_FAMILY", fam])
    # Tests: one row per control per period; deterministic exceptions.
    for c in CONTROLS:
        cid, freq = c[0], c[9]
        for pd in PERIODS:
            if freq == "QUARTERLY" and pd.month % 3 != 0:
                continue
            if freq == "DAILY" and pd.month != 3:
                continue
            fail = (cid == "CTL-016" and pd.month in (3, 4, 5)) or \
                   (cid == "CTL-024" and pd.month == 10) or \
                   (cid == "CTL-020" and pd.month == 11)
            exc = (cid == "CTL-017" and pd.month in (6, 8)) or (cid == "CTL-004" and pd.month == 9)
            result = "FAIL" if fail else ("EXCEPTION" if exc else "PASS")
            n_exc = 2 if fail else (1 if exc else 0)
            rows.add("fsdm_f_control_test", COLUMNS["fsdm_f_control_test"],
                     [pd, cid, result, 25, n_exc, "internal-audit" if fail else "sox-testing",
                      pd, "" if result == "PASS" else f"see DEF-{cid[-3:]}"])
    for d in DEFICIENCIES:
        rows.add("fsdm_d_deficiency", COLUMNS["fsdm_d_deficiency"], list(d))


AGENTS = [
    ("AGT-POLICY-RETRIEVAL", "policy", "Policy and standards retrieval agent",
     "Finds applicable accounting policy, standards references and approved interpretations",
     "mistral-small-latest", "policy library; standards index", "policy_search, source_lookup",
     "INTERNAL", "pv1"),
    ("AGT-ACCT-EVENT-RULES", "accounting", "Product event accounting agent",
     "Traces a banking product lifecycle event to candidate accounting events and rule candidates",
     "mistral-small-latest", "event catalog; effective-dated rule registry", "rule_lookup, journal_simulate",
     "CONFIDENTIAL", "pv1"),
    ("AGT-SOX-CONTROLS", "controls", "SOX controls agent",
     "Retrieves control objectives, risks, evidence requirements and test steps",
     "mistral-small-latest", "control library; evidence metadata", "control_search, test_lookup",
     "CONFIDENTIAL", "pv1"),
    ("AGT-OSFI-REG", "regulatory", "OSFI regulatory agent",
     "Retrieves applicable OSFI requirements, returns and filing lineage",
     "mistral-small-latest", "official-source index; return catalog", "regulation_search, return_lookup",
     "INTERNAL", "pv1"),
    ("AGT-TAX", "tax", "Tax agent",
     "Retrieves tax rules, rates, filing calendars and book-tax bridges",
     "mistral-small-latest", "tax source index; versioned tax reference data", "tax_search, calendar_lookup",
     "RESTRICTED", "pv1"),
    ("AGT-ESG-CLIMATE", "esg", "ESG and climate agent",
     "Retrieves ESG/climate requirements, methodologies and evidence status",
     "mistral-small-latest", "framework index; emissions data catalog", "esg_search, scenario_lookup",
     "INTERNAL", "pv1"),
    ("AGT-RISK-ECL", "risk", "Risk and ECL explanation agent",
     "Explains credit data and ECL results, assumptions, overlays and model lineage",
     "mistral-small-latest", "risk data catalog; approved ECL outputs", "ecl_lookup, model_inventory",
     "CONFIDENTIAL", "pv1"),
    ("AGT-BASEL-CAPITAL", "capital", "Basel capital agent",
     "Retrieves capital definitions and explains RWA/capital lineage",
     "mistral-small-latest", "capital rules; exposure classifications", "capital_lookup, rwa_lineage",
     "CONFIDENTIAL", "pv1"),
    ("AGT-FPNA", "fpna", "FP&A and profitability agent",
     "Retrieves plan/actual/forecast and profitability data and variance drivers",
     "mistral-small-latest", "semantic metrics; approved analytics datasets", "metric_lookup, bounded_query",
     "INTERNAL", "pv1"),
    ("AGT-DATA-CATALOG", "data", "Finance data catalog agent",
     "Finds source tables, business terms, owners, lineage and entitlements",
     "mistral-small-latest", "metadata/catalog search only", "catalog_search, lineage_lookup",
     "INTERNAL", "pv1"),
    ("AGT-ANALYTICS-QUERY", "analytics", "Analytics query agent",
     "Translates an approved question into a typed query plan and bounded read-only analysis",
     "mistral-small-latest", "allowlisted schemas; deterministic query service", "query_plan, bounded_query",
     "INTERNAL", "pv1"),
    ("AGT-ENTERPRISE-MAP", "integration", "Enterprise application map agent",
     "Explains where finance data resides across configured systems and connector readiness",
     "mistral-small-latest", "connector catalog; mock adapter schemas", "connector_lookup, api_metadata",
     "INTERNAL", "pv1"),
]


def _agents(rows: Rows) -> None:
    for a in AGENTS:
        # v_execution_runtime = 'GAN-HARNESS': every capability agent is a governed definition
        # executed by the GAN harness workflow (planner -> generator -> evaluator); no bespoke runtime.
        rows.add("fsdm_d_capability_agent", COLUMNS["fsdm_d_capability_agent"],
                 [*a, "GAN-HARNESS", "ACTIVE", date(FY_FIRST, 1, 1)])


REPORTS = [
    ("RPT-STAT-BS", "STAT", "IFRS statement of financial position", "CA",
     "Statement of financial position by entity and group (illustrative)", "Head of Consolidation",
     "Q", "Investors, auditors", "fct_gl_balance", "AUTOMATED", "Y", "9.3.4"),
    ("RPT-STAT-IS", "STAT", "IFRS statement of profit or loss", "CA",
     "Profit or loss by entity and group (illustrative)", "Head of Consolidation",
     "Q", "Investors", "fct_gl_balance", "AUTOMATED", "Y", "9.3.4"),
    ("RPT-REG-CAP", "REG", "Regulatory capital view (illustrative mapping)", "CA",
     "Capital resources mapped from equity and provisions; not a filing",
     "Head of Regulatory Reporting", "Q", "OSFI", "fct_gl_balance", "SEMI_AUTOMATED", "Y", "9.3.4"),
    ("RPT-MGT-VAR", "MGT", "Management variance pack", None,
     "Income and expense lines from the IFRS base with MGMT book overlay", "Head of FP&A",
     "M", "Executives", "fct_journal", "AUTOMATED", "Y", "9.1.5"),
    ("RPT-PROFIT-SEG", "PROFIT", "Segment profitability pack", None,
     "Revenue and direct expense lines feeding segment margin", "Head of FP&A",
     "M", "Business unit heads", "fct_journal", "AUTOMATED", "Y", "9.1.5"),
    ("RPT-OPS-CLOSE", "OPS", "Close operations pack", None,
     "Impairment, FX revaluation and suspense-monitored accounts for close ops", "Group Controller",
     "M", "Group Controller", "fsdm_f_close_task", "SEMI_AUTOMATED", "N", "9.3.2"),
]


def _reports(rows: Rows) -> None:
    for r in process_taxonomy.process_rows():
        rows.add("fsdm_d_process", COLUMNS["fsdm_d_process"], r)
    for r in REPORTS:
        rows.add("fsdm_d_report", COLUMNS["fsdm_d_report"], list(r))
    lines = [
        ("RPT-STAT-BS", "CASH", "Cash and due from banks", "1010", 1, 10),
        ("RPT-STAT-BS", "NOSTRO", "Nostro deposits", "1015", 1, 11),
        ("RPT-STAT-BS", "LOANS", "Loans to customers (gross)", "1030", 1, 20),
        ("RPT-STAT-BS", "LOANS_C", "Commercial loans", "1032", 1, 21),
        ("RPT-STAT-BS", "CARDS", "Card receivables", "1040", 1, 22),
        ("RPT-STAT-BS", "DEPOSITS", "Customer deposits", "2010", -1, 60),
        ("RPT-STAT-BS", "TD", "Term deposits", "2015", -1, 61),
        ("RPT-STAT-BS", "BORROW", "Borrowings", "2030", -1, 62),
        ("RPT-STAT-BS", "LRC", "Insurance contract liabilities (LRC)", "2040", -1, 63),
        ("RPT-STAT-BS", "LIC", "Insurance contract liabilities (LIC)", "2042", -1, 64),
        ("RPT-STAT-BS", "CAPITAL", "Share capital", "3010", -1, 70),
        ("RPT-STAT-BS", "RE", "Retained earnings", "3020", -1, 71),
        ("RPT-STAT-BS", "CTA", "Cumulative translation adjustment", "3510", -1, 72),
        ("RPT-STAT-IS", "INT_INC", "Interest income", "4010", -1, 10),
        ("RPT-STAT-IS", "FEE_INC", "Fee and commission income", "4020", -1, 11),
        ("RPT-STAT-IS", "INS_REV", "Insurance revenue", "4030", -1, 12),
        ("RPT-STAT-IS", "VAL", "Valuation and FX results", "4540", -1, 13),
        ("RPT-STAT-IS", "FXR", "FX revaluation gain (loss)", "4530", -1, 14),
        ("RPT-STAT-IS", "D1", "Day-one gain (loss)", "4550", -1, 15),
        ("RPT-STAT-IS", "IMPAIR", "Impairment loss allowance", "4520", 1, 30),
        ("RPT-STAT-IS", "CLAIMS", "Claims incurred", "4070", 1, 31),
        ("RPT-STAT-IS", "INT_EXP", "Interest expense on deposits", "6010", 1, 40),
        ("RPT-STAT-IS", "INT_EXP_B", "Interest expense on borrowings", "6020", 1, 41),
        ("RPT-REG-CAP", "EQUITY", "Capital resources (equity)", "3000", -1, 10),
        ("RPT-REG-CAP", "DTA", "Deductions: deferred tax assets", "1050", 1, 20),
        ("RPT-MGT-VAR", "INT_INC", "Interest income (base)", "4010", -1, 10),
        ("RPT-MGT-VAR", "FEE_INC", "Fee income (base)", "4020", -1, 11),
        ("RPT-MGT-VAR", "FTP_C", "FTP charge (MGMT)", "7100", 1, 20),
        ("RPT-MGT-VAR", "FTP_CR", "FTP credit (MGMT)", "7200", -1, 21),
        ("RPT-MGT-VAR", "ALLOC", "Overhead allocated (MGMT)", "7300", 1, 22),
        ("RPT-PROFIT-SEG", "INT_INC", "Net interest income", "4010", -1, 10),
        ("RPT-PROFIT-SEG", "FEE_INC", "Fee income", "4020", -1, 11),
        ("RPT-PROFIT-SEG", "COMMISSION", "Commission income", "4040", -1, 12),
        ("RPT-PROFIT-SEG", "OPEX", "Operating expenses", "5000", 1, 30),
        ("RPT-OPS-CLOSE", "IMPAIR", "Impairment loss allowance (P&L)", "4520", 1, 10),
        ("RPT-OPS-CLOSE", "FXR", "FX revaluation gain (loss)", "4530", -1, 11),
    ]
    for rid, code, name, acct, sign, order in lines:
        ledger = "MGMT" if acct.startswith("7") else "IFRS"
        rows.add("fsdm_d_report_line", COLUMNS["fsdm_d_report_line"],
                 [rid, code, name, acct, ledger, sign, order])
    # The full reporting inventory: 291 reports in categories A-L with their source mappings.
    for r in report_inventory.report_rows():
        rows.add("fsdm_d_report", COLUMNS["fsdm_d_report"], r)


# ---------------------------------------------------------------------------
# Operations facts: close, reconciliations, AP/AR, treasury, risk metrics,
# fund positions and ESG datapoints. These drive the reporting inventory's
# categories B, C, D, I, K and L at monthly grain (plus a 13-week forecast).
# ---------------------------------------------------------------------------

_CLOSE_TASKS = [
    ("CT-01", "Lock subledgers and interfaces", "PREPARER"),
    ("CT-02", "Post accruals and reversals", "PREPARER"),
    ("CT-03", "Run FX revaluation", "PREPARER"),
    ("CT-04", "Update ECL allowances and staging", "PREPARER"),
    ("CT-05", "Reconcile loan and deposit subledgers to GL", "PREPARER"),
    ("CT-06", "Clear suspense and unreconciled items", "PREPARER"),
    ("CT-07", "Review manual and top-side journals", "REVIEWER"),
    ("CT-08", "Review flux over material accounts", "REVIEWER"),
    ("CT-09", "Complete IFRS 17 measurement and postings", "PREPARER"),
    ("CT-10", "Run consolidation and eliminations", "PREPARER"),
    ("CT-11", "Tie out trial balances and disclosures", "REVIEWER"),
    ("CT-12", "Sign off close and release reporting", "REVIEWER"),
]

# Recon coverage: account -> (source subledger, ccy). Loan, deposit, card, nostro and
# insurance subledger control accounts from the FSDM chart.
_RECON_ACCOUNTS = [
    ("1030", "MORTGAGE_SYSTEM", "CAD"), ("1031", "RETAIL_Lending", "CAD"),
    ("1032", "COMMERCIAL_Lending", "USD"), ("1040", "CARD_SYSTEM", "CAD"),
    ("1015", "NOSTRO_GATEWAY", "USD"), ("2010", "CORE_DEPOSITS", "CAD"),
    ("2015", "TERM_DEPOSITS", "CAD"), ("2030", "TREASURY_MGMT", "USD"),
    ("2040", "POLICY_ADMIN", "CAD"), ("1045", "REINS_ADMIN", "EUR"),
]

_METRICS = [
    # code, unit, scope(s), limit or None, base value, drift per period
    ("VAR_99_1D", "CAD", [None, "TRADING_BOOK"], 25_000_000, 14_000_000, 350_000),
    ("STRESSED_VAR", "CAD", [None], 40_000_000, 22_000_000, 500_000),
    ("LIMIT_UTILIZATION", "PCT", ["CREDIT_BOOK", "COUNTRY_RISK"], 85.0, 62.0, 1.8),
    ("NPL_RATIO", "PCT", [None], 3.0, 1.4, 0.03),
    ("DELINQUENCY_90_PLUS", "PCT", ["MORTGAGES", "CARDS"], 2.5, 0.9, 0.02),
    ("STAGE3_RATIO", "PCT", [None], 2.0, 0.7, 0.015),
    ("FRAUD_LOSS", "CAD", [None, "CARDS"], 1_200_000, 410_000, 12_000),
    ("OPERATIONAL_LOSS", "CAD", [None], 2_500_000, 780_000, 25_000),
    ("SETTLEMENT_FAILS", "COUNT", [None], 40, 12, 0.6),
    ("PAYMENTS_VOLUME", "CAD", [None], None, 820_000_000, 9_500_000),
    ("TAKE_RATE", "PCT", [None], None, 0.42, 0.004),
    ("MODEL_INVENTORY_OPEN", "COUNT", [None], 30, 18, 0.3),
    ("DQ_BCBS239_SCORE", "PCT", [None], None, 93.5, 0.25),
    ("CAPITAL_FORECAST_CET1", "PCT", [None], 11.5, 13.2, 0.02),
]

_ESG_METRICS = [
    ("SCOPE_1", "1_240_000", "OPERATIONAL_CONTROL", "MEASURED"),
    ("SCOPE_2", "3_480_000", "LOCATION_BASED", "MEASURED"),
    ("SCOPE_3", "41_900_000", "SPEND_AND_PORTFOLIO", "ESTIMATED"),
    ("FINANCED_EMISSIONS", "28_600_000", "PCAF_ATTRIBUTION", "ESTIMATED"),
    ("GREEN_FINANCE_PORTFOLIO", "4_100_000_000", "GBP_ALIGNED", "MEASURED"),
]

_FUNDS = [
    ("FUND-001", "VOLT Balanced Income Fund", "CAD"),
    ("FUND-002", "VOLT Global Equity Fund", "CAD"),
    ("FUND-003", "VOLT Money Market Fund", "CAD"),
    ("FUND-004", "VOLT Corporate Bond Fund", "USD"),
    ("FUND-005", "VOLT Private Credit Fund", "CAD"),
    ("FUND-006", "VOLT Sustainability Fund", "EUR"),
]

_AP_PARTIES = ["Northwind Office Services", "Meridian Technology Group", "Atlas Facilities Co",
               "Beacon Advisory LLP", "Cedar Media Partners", "Delta Telecom Ltd",
               "Everline Utilities", "Falcon Cloud Services", "Granite Construction",
               "Harbour Print Solutions", "Ironwood Security", "Juniper Travel Services"]
_AR_PARTIES = ["Sterling Asset Managers", "Pacific Pension Fund", "Aurora Insurance Group",
               "Keystone Corporate Treasury", "Lakeside Credit Union", "Summit Holdings",
               "Redwood Investments", "Bluewater Municipal Fund"]


def _ops_facts(rows: Rows, org_sks: list[int], ccys: list[str]) -> None:
    """Close, reconciliation, invoice, treasury, risk, fund and ESG facts for the FY."""
    # Close tasks: 12 tasks x 12 periods; most complete, the last period still in progress.
    for i, p in enumerate(PERIODS):
        for t, (tid, name, role) in enumerate(_CLOSE_TASKS):
            last = i == len(PERIODS) - 1
            status = "DONE" if not last or t < 9 else ("IN_PROGRESS" if t < 11 else "PENDING")
            due = date(p.year, p.month, min(28, 3 + 2 * t))
            done = due if status == "DONE" else None
            rows.add("fsdm_f_close_task", COLUMNS["fsdm_f_close_task"],
                     [p.isoformat(), f"{tid}-{p.month:02d}", name,
                      "RPT-B-031" if t == 0 else ("RPT-B-055" if t == 11 else None),
                      "Group Controller", role, status, due.isoformat(),
                      done.isoformat() if done else None])
    # Reconciliation items: one matched item per account and period, plus seeded breaks.
    rid = 0
    for p in PERIODS:
        for acct, system, ccy in _RECON_ACCOUNTS:
            rid += 1
            rows.add("fsdm_f_recon_item", COLUMNS["fsdm_f_recon_item"],
                     [p.isoformat(), f"RC-{rid:05d}", acct, system, "MATCHED", None,
                      Decimal(rng.randint(80_000, 9_000_000)) + C2, ccy, "RPT-B-034"])
            if rid % 9 == 0:  # every ninth item ages or breaks
                status = "UNMATCHED" if rid % 18 == 0 else "AGED"
                bucket = ("31-60" if rid % 3 == 0 else "61-90" if rid % 5 == 0 else "90+")
                rows.add("fsdm_f_recon_item", COLUMNS["fsdm_f_recon_item"],
                         [p.isoformat(), f"RC-{rid:05d}B", acct, system, status, bucket,
                          Decimal(rng.randint(2_000, 180_000)) + C2, ccy, "RPT-B-035"])
    # Invoices: AP and AR with aging, a disputed pair and duplicate-payment cases.
    iid = 0
    for p in PERIODS:
        for n in range(10):
            for direction, parties in (("AP", _AP_PARTIES), ("AR", _AR_PARTIES)):
                iid += 1
                days = rng.randint(0, 92)
                status = ("DISPUTED" if iid % 37 == 0 else "OVERDUE" if days > 60 else
                          "PAID" if iid % 11 == 0 else "OPEN")
                rows.add("fsdm_f_invoice", COLUMNS["fsdm_f_invoice"],
                         [p.isoformat(), f"INV-{direction}-{iid:05d}", direction,
                          parties[(iid + p.month) % len(parties)],
                          Decimal(rng.randint(1_500, 850_000)) + C2, days, status,
                          ccys[iid % len(ccys)]])
        if p.month in (3, 9):  # duplicate payment candidates for the audit report
            iid += 1
            rows.add("fsdm_f_invoice", COLUMNS["fsdm_f_invoice"],
                     [p.isoformat(), f"INV-AP-{iid:05d}", "AP", _AP_PARTIES[0],
                      Decimal("12500.00"), 5, "OPEN", "CAD"])
            rows.add("fsdm_f_invoice", COLUMNS["fsdm_f_invoice"],
                     [p.isoformat(), f"INV-AP-{iid:05d}D", "AP", _AP_PARTIES[0],
                      Decimal("12500.00"), 5, "OPEN", "CAD"])
    # Treasury: cash positions per org and currency, plus a 13-week forecast per period.
    flows = ["CLIENT_CASH", "LOAN_DRAWDOWN", "FX_SETTLEMENT", "OPEX", "TAX_PAYMENT", "DEBT_SERVICE"]
    for p in PERIODS:
        for k, org in enumerate(sorted(org_sks)[:6]):
            for j, bank_acct in enumerate(("OPS-CAD-01", "OPS-USD-02", "OPS-EUR-03")):
                ccy = ("CAD", "USD", "EUR")[j]
                rows.add("fsdm_f_treasury_item", COLUMNS["fsdm_f_treasury_item"],
                         [p.isoformat(), "POSITION", f"{bank_acct}-{org}", org, "CLIENT_CASH",
                          Decimal(rng.randint(4_000_000, 90_000_000)) + C2, ccy, "RPT-D-077"])
        for w in range(1, 14):
            for f, flow in enumerate(flows):
                net = Decimal(rng.randint(-6_000_000, 9_000_000)) + C2
                rows.add("fsdm_f_treasury_item", COLUMNS["fsdm_f_treasury_item"],
                         [p.isoformat(), "FORECAST", f"WK{w:02d}-{flow}", org_sks[0], flow,
                          net, "CAD", "RPT-D-078" if p is PERIODS[-1] else "RPT-D-079"])
    # Risk and operations metrics with limits and status.
    for i, p in enumerate(PERIODS):
        for code, unit, scopes, limit, base, drift in _METRICS:
            for scope in scopes:
                value = base + drift * i
                if limit is None:
                    status = "NO_LIMIT"
                else:
                    ratio = value / limit
                    status = ("BREACH" if ratio > 1 else "WATCH" if ratio > 0.85 else "WITHIN_LIMIT")
                rows.add("fsdm_f_risk_metric", COLUMNS["fsdm_f_risk_metric"],
                         [p.isoformat(), code, scope, round(float(value), 4), unit,
                          float(limit) if limit is not None else None, status,
                          "RPT-I-216" if code.startswith("VAR") else
                          ("RPT-I-217" if code == "LIMIT_UTILIZATION" else
                           ("RPT-I-206" if code in ("NPL_RATIO", "DELINQUENCY_90_PLUS", "STAGE3_RATIO")
                            else "RPT-I-230"))])
    # Fund positions: NAV and AUM drift up through the year.
    for p in PERIODS:
        i = PERIODS.index(p)
        for fund_id, fund_name, ccy in _FUNDS:
            aum = Decimal(180_000_000 + 950_000 * i * (1 + _FUNDS.index((fund_id, fund_name, ccy))))
            nav = aum / Decimal(10_000_000)
            rows.add("fsdm_f_am_position", COLUMNS["fsdm_f_am_position"],
                     [p.isoformat(), fund_id, fund_name, (nav * 1_000_000).quantize(C2),
                      aum.quantize(C2), (aum * Decimal("0.0065") / 12).quantize(C2),
                      rng.randint(180, 9_400), ccy])
    # ESG datapoints: emissions drift down, green finance drifts up.
    for i, p in enumerate(PERIODS):
        for code, value, method, quality in _ESG_METRICS:
            base_v = Decimal(value)
            trend = Decimal("0.985") if "SCOPE" in code or code == "FINANCED_EMISSIONS" else Decimal("1.02")
            rows.add("fsdm_f_esg_datapoint", COLUMNS["fsdm_f_esg_datapoint"],
                     [p.isoformat(), code, (base_v * (trend ** i)).quantize(C2), "tCO2e"
                      if code != "GREEN_FINANCE_PORTFOLIO" else "CAD",
                      method, quality, "ISSB_S2" if code != "GREEN_FINANCE_PORTFOLIO" else "INTERNAL",
                      "RPT-L-280" if "SCOPE" in code or code == "FINANCED_EMISSIONS" else "RPT-L-283"])


def _disclosures(rows: Rows) -> None:
    """Financial statement notes/disclosures register with data linkage."""
    notes = [
        ("DISC-AR-BASIS", "ANNUAL_REPORT", "1", "Basis of preparation", "IFRS", None,
         "MANDATORY", "IFRS Foundation", "IAS 1 Presentation of Financial Statements",
         "Chief Accountant", "EFFECTIVE",
         "Statement of compliance with IFRS as issued by the IASB; going concern; "
         "accrual basis; illustrative synthetic data only."),
        ("DISC-BS-CASH", "BALANCE_SHEET", "5", "Cash and balances with central banks", "IFRS", None,
         "MANDATORY", "IFRS Foundation", "IAS 7 / IAS 1", "Treasurer", "EFFECTIVE",
         "Cash and due from banks, including nostro balances revalued at month-end "
         "closing rates."),
        ("DISC-BS-LOANS", "BALANCE_SHEET", "6", "Loans and credit losses", "IFRS", None,
         "MANDATORY", "IFRS Foundation", "IFRS 9 Financial Instruments",
         "Chief Credit Officer", "EFFECTIVE",
         "Amortised cost loans net of IFRS 9 allowance; stage distribution and "
         "write-off policy summarised."),
        ("DISC-BS-FV", "BALANCE_SHEET", "7", "Fair value measurement", "IFRS", None,
         "MANDATORY", "IFRS Foundation", "IFRS 13 Fair Value Measurement",
         "Head of Markets Finance", "EFFECTIVE",
         "Fair value hierarchy levels for trading securities, derivatives and "
         "investment holdings."),
        ("DISC-BS-INS", "BALANCE_SHEET", "12", "Insurance contracts", "IFRS", None,
         "MANDATORY", "IFRS Foundation", "IFRS 17 Insurance Contracts",
         "Chief Actuary", "EFFECTIVE",
         "LRC and LIC balances by measurement model (PAA, GMM, VFA) with "
         "reinsurance held."),
        ("DISC-IS-TAX", "INCOME_STATEMENT", "9", "Income tax", "IFRS", None,
         "MANDATORY", "IFRS Foundation", "IAS 12 Income Taxes",
         "Head of Tax", "EFFECTIVE",
         "Deferred tax balances on temporary differences; quarterly movement "
         "posted by the close engine."),
        ("DISC-REG-CAP", "CAPITAL_RISK", "B.1", "Regulatory capital", "OSFI", "CA",
         "MANDATORY", "OSFI", "OSFI CAR Guideline; M4 return metadata in the OSFI "
         "Open Data catalogue (open.canada.ca, owner_org osfi-bsif)",
         "Head of Regulatory Reporting", "EFFECTIVE",
         "Basel/OSFI capital composition and RWA as filed in the M4 return; "
         "illustrative mappings only."),
        ("DISC-MGT-SEG", "INCOME_STATEMENT", "M.1", "Segment profitability", "MGMT", None,
         "INTERNAL", "Institution", "Management reporting policy (institution-owned)",
         "CFO", "EFFECTIVE",
         "FTP, sales credits and overhead allocations in the management ledger; "
         "allocations net to zero."),
    ]
    for d in notes:
        rows.add("fsdm_d_disclosure", COLUMNS["fsdm_d_disclosure"],
                 [d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7], d[8], d[9],
                  d[10], date(FY_FIRST, 1, 1), date(9999, 12, 31), d[11]])
    maps = [
        ("DISC-AR-BASIS", None, "BASIS", None, "canon:StatementOfCompliance", "Narrative note"),
        ("DISC-BS-CASH", "RPT-STAT-BS", "CASH", "1010", None, "Closing balance, CAD"),
        ("DISC-BS-CASH", "RPT-STAT-BS", "DUE_FROM", "1015", None, "Nostro balances, CAD"),
        ("DISC-BS-LOANS", "RPT-STAT-BS", "LOANS", "1030", None, "Gross carrying amount"),
        ("DISC-BS-LOANS", "RPT-STAT-BS", "ALLOW", "1037", None, "IFRS 9 allowance"),
        ("DISC-BS-LOANS", "RPT-OPS-CLOSE", "IMPAIR", "4520", None, "Impairment charge in the period"),
        ("DISC-BS-FV", "RPT-STAT-BS", "TRADING", "1020", None, "FVTPL securities at fair value"),
        ("DISC-BS-FV", "RPT-STAT-BS", "DERIV", "1021", None, "Derivative asset at fair value"),
        ("DISC-BS-FV", "RPT-STAT-BS", "FV_GAIN", "4540", None, "Fair value movement in the period"),
        ("DISC-BS-INS", "RPT-STAT-BS", "LRC", "2040", None, "Liability for remaining coverage"),
        ("DISC-BS-INS", "RPT-STAT-BS", "REINS", "1045", None, "Reinsurance held asset"),
        ("DISC-BS-INS", "RPT-STAT-BS", "LIC", "2042", None, "Liability for incurred claims"),
        ("DISC-IS-TAX", "RPT-STAT-IS", "DTA", "1050", None, "Deferred tax asset"),
        ("DISC-IS-TAX", "RPT-STAT-IS", "DTL", "2050", None, "Deferred tax liability"),
        ("DISC-REG-CAP", "RPT-REG-CAP", "CAPITAL", "3010", None, "Common share capital"),
        ("DISC-REG-CAP", "RPT-REG-CAP", "RE", "3020", None, "Retained earnings"),
        ("DISC-MGT-SEG", "RPT-PROFIT-SEG", "INT_INC", "4010", None, "NII before FTP"),
        ("DISC-MGT-SEG", "RPT-MGT-VAR", "FTP_CR", "7200", None, "FTP pool balance"),
    ]
    for mid, rid, line, acct, concept, note in maps:
        rows.add("fsdm_d_disclosure_map", COLUMNS["fsdm_d_disclosure_map"],
                 [mid, rid, line, acct, concept, note])


def _enterprise(rows: Rows) -> None:
    """Enterprise application integration catalog (landscape, not vendor API implementations)."""
    connectors = [
        ("CONN-S4HANA", "SAP S/4HANA", "SAP", "ERP_GL",
         "Universal journal (ACDOCA) and GL totals feed the finance information model",
         "API_PULL", "INBOUND", "OAuth2 client credentials (OData)", "MOCK", "Y",
         "volt-mcp-s4hana", "Mock adapter planned for PR 2; MCP stdio server scaffold"),
        ("CONN-ORA-ERP", "Oracle Fusion Cloud ERP", "Oracle", "ERP_GL",
         "Subledger journals and GL balances feed the finance information model",
         "API_PULL", "INBOUND", "OAuth2 (REST API)", "MOCK", "Y", "volt-mcp-oracle-erp",
         "Mock adapter planned for PR 2"),
        ("CONN-ORA-EPM", "Oracle EPM Cloud (FCCS/ARCS)", "Oracle", "CONSOLIDATION",
         "Consolidated trial balances and close tasks exchange with the platform",
         "API_PULL", "BIDIRECTIONAL", "OAuth2 (REST API)", "MOCK", "Y", "volt-mcp-oracle-epm",
         "Target state: consolidation target feeds Databricks"),
        ("CONN-WORKDAY", "Workday Financials / HCM", "Workday", "HCM_WORKFORCE",
         "Workforce costs and org hierarchy feed allocations and opex analytics",
         "API_PULL", "INBOUND", "OAuth2 (RaaS reports)", "MOCK", "Y", "volt-mcp-workday",
         "Mock adapter planned for PR 2"),
        ("CONN-ONESTREAM", "OneStream XF", "OneStream", "CONSOLIDATION",
         "Consolidation cubes and workflow status exchange with the platform",
         "FILE_DROP", "BIDIRECTIONAL", "Service account (file/API)", "MOCK", "Y",
         "volt-mcp-onestream", "Target state: consolidation target feeds Databricks"),
        ("CONN-ANAPLAN", "Anaplan", "Anaplan", "EPM_PLANNING",
         "Plan and forecast models feed plan-vs-actual analytics",
         "API_PULL", "BIDIRECTIONAL", "Anaplan IAM (REST API)", "MOCK", "Y", "volt-mcp-anaplan",
         "Mock adapter planned for PR 2"),
        ("CONN-SALESFORCE", "Salesforce", "Salesforce", "CRM_POLICY",
         "Customer and pipeline data feed origination and revenue analytics",
         "API_PULL", "INBOUND", "OAuth2 (Bulk API)", "MOCK", "Y", "volt-mcp-salesforce",
         "Mock adapter planned for PR 2"),
        ("CONN-GUIDEWIRE", "Guidewire InsuranceSuite", "Guidewire", "INSURANCE_CORE",
         "Policies and claims feed the IFRS 17 premium and claim flows",
         "API_PULL", "INBOUND", "OAuth2 (REST API)", "MOCK", "Y", "volt-mcp-guidewire",
         "Mock adapter planned for PR 2"),
        ("CONN-DATABRICKS", "Databricks (Free Edition)", "Databricks", "DATA_PLATFORM",
         "Canonical host for FSDM schema and data; load path and query plane",
         "MCP_TOOL", "BIDIRECTIONAL", "Personal access token (env var)", "DOCUMENTED", "N",
         "volt-mcp-databricks", "Free Edition: serverless only, quota-limited, non-commercial"),
        ("CONN-OSFI-OD", "OSFI Open Data (open.canada.ca)", "OSFI", "REGULATORY_DATA",
         "Public catalogue of OSFI regulatory returns, guidance and dataset metadata",
         "API_PULL", "INBOUND", "None (public open-licence catalogue, CKAN action API)",
         "DOCUMENTED", "Y", "osfi-open-data",
         "Read-only package search: https://open.canada.ca/data/en/api/3/action/package_search"),
    ]
    for c in connectors:
        rows.add("ent_d_connector", COLUMNS["ent_d_connector"], list(c))
    objects = [
        ("OBJ-S4-ACDOCA", "CONN-S4HANA", "Universal journal entries", "ACDOCA", "INBOUND",
         "One row per journal line item",
         "RBUKRS,RACCT,HSL,WSL,KOKRS,PRCTR,GJAHR,POPER", "fct_journal"),
        ("OBJ-S4-FAGLFLEXT", "CONN-S4HANA", "GL period totals", "FAGLFLEXT", "INBOUND",
         "One row per account per period", "RBUKRS,RACCT,HSLVT,HSL01..HSL16", "fct_gl_balance"),
        ("OBJ-ORA-XLA-JE", "CONN-ORA-ERP", "Subledger journal lines", "XLA_JE_LINES", "INBOUND",
         "One row per journal line", "LEDGER_ID,CODE_COMBINATION_ID,ACCOUNTED_DR,ACCOUNTED_CR",
         "fct_journal"),
        ("OBJ-ORA-GLBAL", "CONN-ORA-ERP", "GL balances", "GL_BALANCES", "INBOUND",
         "One row per code combination per period", "CODE_COMBINATION_ID,PERIOD_NAME,BEGIN_BALANCE_DR",
         "fct_gl_balance"),
        ("OBJ-EPM-FCCS-TB", "CONN-ORA-EPM", "Consolidated trial balance", "FCCS_TB", "BIDIRECTIONAL",
         "One row per account per entity per period", "Account,Entity,Period,Amount", "fct_gl_balance"),
        ("OBJ-EPM-ARCS-REC", "CONN-ORA-EPM", "Reconciliation tasks", "ARCS_RECON", "INBOUND",
         "One row per reconciliation per period", "ReconID,Period,Status", "fsdm_d_control"),
        ("OBJ-WD-ORG-HIER", "CONN-WORKDAY", "Cost centre and org hierarchy", "Organization", "INBOUND",
         "One row per org unit", "OrgID,OrgType,ParentOrg,EffectiveDate", "dim_org_unit"),
        ("OBJ-WD-COSTS", "CONN-WORKDAY", "Workforce cost ledger", "Payroll_Ledger", "INBOUND",
         "One row per worker per cost centre per period", "WorkerID,CostCentre,Amount,Period",
         "fct_gl_balance"),
        ("OBJ-OS-CUBE-TB", "CONN-ONESTREAM", "Consolidation cube balances", "Cube_States", "BIDIRECTIONAL",
         "One row per member combination", "Account,Entity,Scenario,Time,Amount", "fct_gl_balance"),
        ("OBJ-OS-WORKFLOW", "CONN-ONESTREAM", "Close workflow status", "Workflow", "INBOUND",
         "One row per workflow unit per period", "WorkflowUnit,Period,Status", "fsdm_d_control"),
        ("OBJ-AP-MODEL-TB", "CONN-ANAPLAN", "Plan model balances", "PLN_Model", "BIDIRECTIONAL",
         "One row per line item per period", "LineItem,Time,Entity,Value", "fct_gl_balance"),
        ("OBJ-AP-LIST", "CONN-ANAPLAN", "Plan dimension lists", "Lists", "INBOUND",
         "One row per dimension member", "Code,Parent,Properties", "dim_product"),
        ("OBJ-SF-OPPORTUNITY", "CONN-SALESFORCE", "Pipeline opportunities", "Opportunity", "INBOUND",
         "One row per opportunity", "Id,Amount,CloseDate,StageName", "fct_event"),
        ("OBJ-SF-ACCOUNT", "CONN-SALESFORCE", "Customer accounts", "Account", "INBOUND",
         "One row per customer", "Id,Name,Country,BillingCountry", "fsi_d_contract"),
        ("OBJ-GW-POLICY", "CONN-GUIDEWIRE", "Insurance policies", "PolicyPeriod", "INBOUND",
         "One row per policy term", "PolicyNumber,EffectiveDate,ExpirationDate,State", "fsi_d_contract"),
        ("OBJ-GW-CLAIM", "CONN-GUIDEWIRE", "Claims", "Claim", "INBOUND",
         "One row per claim", "ClaimNumber,LossDate,ReportedDate,Status", "fct_event"),
        ("OBJ-DBX-FSDM", "CONN-DATABRICKS", "FSDM schema and tables", "fsdm.*", "BIDIRECTIONAL",
         "FSDM tables hosted in the Free Edition workspace", "all FSDM tables", "fct_journal"),
        ("OBJ-DBX-VOLUME", "CONN-DATABRICKS", "CSV staging volume", "volumes/fsdm_csv", "INBOUND",
         "One CSV per table for volume load", "table.csv", "fct_position"),
        ("OBJ-OSFI-DATASET", "CONN-OSFI-OD", "OSFI dataset metadata (CKAN package)", "package", "INBOUND",
         "One row per dataset in the OSFI catalogue",
         "name,title,notes,metadata_modified,organization", "fsdm_d_disclosure"),
    ]
    for o in objects:
        rows.add("ent_d_object", COLUMNS["ent_d_object"], list(o))
    fields = [
        ("OBJ-S4-ACDOCA", "RBUKRS", "fct_journal", "n_org_sk", "org code lookup"),
        ("OBJ-S4-ACDOCA", "RACCT", "fct_journal", "n_gl_account_sk", "CoA mapping via dim_gl_map_rule"),
        ("OBJ-S4-ACDOCA", "HSL", "fct_journal", "n_debit_amt / n_credit_amt", "sign split to debit/credit"),
        ("OBJ-S4-ACDOCA", "GJAHR,POPER", "fct_journal", "d_accounting", "period to date"),
        ("OBJ-ORA-XLA-JE", "CODE_COMBINATION_ID", "fct_journal", "n_gl_account_sk", "CCID segment mapping"),
        ("OBJ-ORA-XLA-JE", "ACCOUNTED_DR", "fct_journal", "n_debit_amt", "direct"),
        ("OBJ-ORA-GLBAL", "PERIOD_NAME", "fct_gl_balance", "fic_mis_date", "period to month-end date"),
        ("OBJ-GW-CLAIM", "ClaimNumber", "fct_event", "v_source_txn_id", "direct"),
        ("OBJ-GW-CLAIM", "LossDate", "fct_event", "d_effective", "direct"),
        ("OBJ-GW-POLICY", "PolicyNumber", "fsi_d_contract", "v_contract_id", "direct"),
        ("OBJ-WD-ORG-HIER", "OrgID", "dim_org_unit", "v_org_code", "direct"),
        ("OBJ-DBX-VOLUME", "table.csv", "fct_position", "n_contract_sk", "identity preserved from generator"),
        ("OBJ-OSFI-DATASET", "title", "fsdm_d_disclosure", "v_title", "direct"),
        ("OBJ-OSFI-DATASET", "notes", "fsdm_d_disclosure", "v_note_text", "trimmed to column limit"),
        ("OBJ-OSFI-DATASET", "name", "fsdm_d_disclosure", "v_source_ref", "dataset URL path"),
    ]
    for obj, src, tbl, col, transform in fields:
        rows.add("ent_d_field_map", COLUMNS["ent_d_field_map"], [obj, src, tbl, col, transform])
    tools = [
        ("volt.s4.query_journal", "CONN-S4HANA",
         "Read journal lines from the mock ACDOCA extract with bounded filters",
         '{"entity":"001","period":"2026-06","limit":1000}', "OBJ-S4-ACDOCA", "Y", "MOCK"),
        ("volt.oraerp.query_journal", "CONN-ORA-ERP",
         "Read subledger journal lines from the mock XLA extract",
         '{"ledger_id":"2046","period":"JUN-2026","limit":1000}', "OBJ-ORA-XLA-JE", "Y", "MOCK"),
        ("volt.epm.query_consolidation", "CONN-ORA-EPM",
         "Read the consolidated trial balance from the mock FCCS cube",
         '{"scenario":"ACTUAL","period":"2026-06"}', "OBJ-EPM-FCCS-TB", "Y", "MOCK"),
        ("volt.workday.query_costs", "CONN-WORKDAY",
         "Read workforce cost lines from the mock payroll ledger",
         '{"period":"2026-06","cost_centre":"CC01"}', "OBJ-WD-COSTS", "Y", "MOCK"),
        ("volt.onestream.query_tb", "CONN-ONESTREAM",
         "Read consolidation cube balances from the mock OneStream extract",
         '{"scenario":"ACTUAL","time":"2026M06"}', "OBJ-OS-CUBE-TB", "Y", "MOCK"),
        ("volt.anaplan.query_plan", "CONN-ANAPLAN",
         "Read plan model balances from the mock Anaplan model",
         '{"line_item":"Revenue","time":"2026Q3"}', "OBJ-AP-MODEL-TB", "Y", "MOCK"),
        ("volt.sf.query_pipeline", "CONN-SALESFORCE",
         "Read pipeline opportunities from the mock Salesforce extract",
         '{"stage":"Closed Won","limit":500}', "OBJ-SF-OPPORTUNITY", "Y", "MOCK"),
        ("volt.guidewire.query_claims", "CONN-GUIDEWIRE",
         "Read claims from the mock Guidewire extract",
         '{"status":"OPEN","limit":500}', "OBJ-GW-CLAIM", "Y", "MOCK"),
        ("volt.databricks.query_fsdm", "CONN-DATABRICKS",
         "Run a bounded read-only SQL query against the hosted FSDM schema",
         '{"table":"fct_gl_balance","filters":{},"limit":1000}', "OBJ-DBX-FSDM", "Y", "DOCUMENTED"),
        ("volt.osfi.search_datasets", "CONN-OSFI-OD",
         "Search the public OSFI Open Data catalogue (CKAN package_search) for "
         "regulatory returns, instructions and guidance datasets",
         '{"q":"M4 quarterly return","rows":50}', "OBJ-OSFI-DATASET", "Y", "DOCUMENTED"),
    ]
    for t in tools:
        rows.add("ent_d_mcp_tool", COLUMNS["ent_d_mcp_tool"], list(t))


def build() -> Rows:
    # Deterministic per seed 42 and re-runnable in-process: reset the mutable module state so a second
    # build() is identical to the first. ACCOUNT_SK is static (populated at import) and never reset.
    rng.seed(42)  # the operations facts draw from the shared stream; reset it with the rest
    PROD_SK.clear()
    ENT_SK.clear()
    BL_SK.clear()
    CC_SK.clear()
    PARTY_SK.clear()
    INS_GROUP_SK.clear()
    CLAIMS.clear()
    ENT_COUNTRY.clear()
    ENT_COUNTRY.update({e[0]: e[2] for e in ENTITIES})
    MAP_RULES.clear()
    ACCT_RULES.clear()
    CONTRACTS.clear()
    EVENTS.clear()
    CONTRACT_SEQ[0] = 0
    EVENT_SK[0] = 0
    MOD_SK[0] = 9_000_000
    rows = Rows()
    fx = fx_rates()
    build_reference(rows, fx)
    for p in POLICIES:
        rows.add("fsdm_d_policy", COLUMNS["fsdm_d_policy"],
                 [p[0], p[1], p[2], p[3], p[4], p[5], "EFFECTIVE", p[6], date(FY_FIRST, 1, 1), date(FY_FIRST, 1, 1)])
    for va in VALUATION_AREAS:
        rows.add("fsdm_d_valuation_area", COLUMNS["fsdm_d_valuation_area"], list(va))
    build_acct_rules()
    for r in ACCT_RULES:
        rows.add("fsdm_d_acct_rule", COLUMNS["fsdm_d_acct_rule"], list(r))
    build_bank_contracts(rows)
    _bank_lifecycle(rows)
    _insurance(rows)
    # Contract spine rows for every agreement created above, each with its customer party.
    for c in CONTRACTS:
        book = "INSURANCE" if c["family"] in ("PNC", "REINS_ASSUMED") else (
            "TRADING" if c["family"] == "DERIVATIVE" or c["product"] in ("TRADE_SEC", "REPO_GOV")
            else "BANKING")
        channel = c.get("channel") or _channel_for(c["product"], c["sk"])
        ptype, seg, role = _customer_for(c)
        if c.get("party_sk") is None and c["family"] == "REINS_ASSUMED" and "REINS-01" in PARTY_SK:
            c["party_sk"] = PARTY_SK["REINS-01"]
        if c.get("party_sk") is None:
            c["party_sk"] = _party(rows, f"{c['id']}-P", ptype,
                                   f"{ptype.title()} {role.lower()} {c['id']}",
                                   ENT_COUNTRY[c["entity"]], seg)
        rows.add("fsi_d_contract", COLUMNS["fsi_d_contract"],
                 [c["sk"], c["id"], "FSDM_GEN",
                  "INSURANCE" if c["family"] in ("PNC", "REINS_ASSUMED") else "BANKING",
                  c["family"], PROD_SK[c["product"]], c["ent_sk"], BL_SK[c["bl"]], c["ccy"],
                  c["orig"], c["orig"], c["maturity"], c["status"], book, c["al"],
                  channel])
        rows.add("fsi_d_contract_party", COLUMNS["fsi_d_contract_party"],
                 [c["sk"], c["party_sk"], role, None, date(FY_FIRST, 1, 1), date(9999, 12, 31)])
    # Business events accumulated during lifecycle build.
    for ev in EVENTS:
        rows.add("fct_event", COLUMNS["fct_event"], list(ev))
    _lifecycle(rows)
    _enterprise(rows)
    _disclosures(rows)
    _controls(rows)
    _agents(rows)
    _reports(rows)
    _ops_facts(rows, sorted(ENT_SK.values()), [c[0] for c in CURRENCIES])
    return rows


def main(argv: list[str] | None = None) -> None:
    argv = list(sys.argv[1:] if argv is None else argv)
    if "--csv" in argv:
        i = argv.index("--csv")
        out_dir = Path(argv[i + 1]) if i + 1 < len(argv) else Path("fsdm_csv")
        rows = build()
        tables = rows.csv(out_dir)
        print(f"wrote {len(tables)} tables to {out_dir} (profile={PROFILE}, seed=42)")
        return
    out = Path(argv[0]) if argv else None
    rows = build()
    sql = rows.sql()
    if out is None:
        sys.stdout.write(sql)
    else:
        out.write_text(sql, newline="\n")
        print(f"wrote {out} ({len(sql.splitlines())} lines, profile={PROFILE}, seed=42)")


if __name__ == "__main__":
    main()
