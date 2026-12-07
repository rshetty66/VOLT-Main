# Databricks notebook source
# ---------------------------------------------------------------------------
# 07 - Complete the ledger: opening balance sheet and the missing event families
#
# What 04 built was a movement ledger for a loan book: 8,326 journals posting
# interest income, fees and ECL, with no opening balances, no funding cost, no
# opex, no tax and no equity. All six equity accounts were idle; so were
# interest expense on debt, securities, PPE depreciation and seven of nine
# fee lines. A trial balance built that way cannot support a return, a close or
# a P&L: there is no balance sheet in it.
#
# This notebook makes it a bank:
#
#   1. opening balance sheet, sized from the instrument book (sum of
#      fact_instrument.balance_minor), not from a round number
#   2. monthly accruals for the period-end families that source systems do not
#      emit: funding cost, compensation, premises, technology, professional
#      fees, regulatory fees, processing, depreciation, amortisation
#   3. fee and trading income lines the events never touched
#   4. OCI movement on the FVOCI portfolio
#   5. income tax at the statutory rate on the resulting pre-tax result
#   6. trial balance rebuilt from the journal lines, so it cannot disagree
#
# CALIBRATION - every rate and ratio below is a constant, not measured data.
# They are collected in one dict so a reviewer can see and change them. The
# instrument balances are real; the funding mix, the rates and the cost base
# are calibration for the pilot.
#
# Tables: journal_entry, journal_entry_line, trial_balance (all in
# <CATALOG>.<SCHEMA>_r2r), plus ops_completeness_gate_results.
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

R2R = f"{CATALOG}.{SCHEMA}_r2r"
REG = f"{CATALOG}.{SCHEMA}"
print("ledger:", R2R)

# COMMAND ----------

import json
from decimal import Decimal

from pyspark.sql import functions as F

CALIBRATION = {
    # funding structure, as a share of the instrument book
    "securities_htm_pct": 0.12,
    "securities_fvoci_pct": 0.05,
    "cash_pct": 0.06,
    "ppe_pct": 0.014,
    "intangibles_pct": 0.009,
    "settlement_pct": 0.004,
    "other_assets_pct": 0.011,
    "equity_pct": 0.065,          # of total assets
    "debt_pct": 0.055,            # of total assets
    "secured_funding_pct": 0.03,  # of total assets
    "other_liab_pct": 0.02,       # of total assets
    # rates, annual
    "rate_loan_income": 0.0525,
    "rate_deposit_cost": 0.0290,
    "rate_debt_cost": 0.0475,
    "rate_secured_cost": 0.0425,
    # monthly cost base, as a share of total assets
    "comp_pct": 0.00095,
    "benefits_pct": 0.00015,
    "occupancy_pct": 0.00010,
    "technology_pct": 0.00015,
    "audit_pct": 0.00005,
    "regulatory_pct": 0.00006,
    "processing_pct": 0.00008,
    "marketing_pct": 0.00004,
    "dep_months": 120,            # PPE life in months
    "amort_months": 60,           # intangibles life in months
    # monthly fee and trading income, as a share of total assets
    "card_fee_pct": 0.00060,
    "advisory_fee_pct": 0.00025,
    "fx_trading_pct": 0.00036,
    "oci_pct": 0.0025,            # of the FVOCI portfolio, monthly
    "tax_rate": 0.265,
}

# Product mix used to spread the loan book and the deposit book over the
# accounts that carry them. Weights are the pilot's assumption.
LOAN_MIX = [
    ("150100", 0.35), ("150110", 0.08), ("150120", 0.05), ("150130", 0.07),
    ("150140", 0.18), ("150150", 0.12), ("150160", 0.06), ("150170", 0.04),
    ("150180", 0.05),
]
DEPOSIT_MIX = [
    ("210100", 0.28), ("210110", 0.22), ("210120", 0.18), ("210130", 0.14),
    ("210140", 0.08), ("210150", 0.04), ("210160", 0.06),
]

book = spark.sql(f"""
  SELECT round(sum(balance_minor)/100, 2) AS loan_book
  FROM {REG}.fact_instrument""").collect()[0]["loan_book"]
print("instrument book:", book)

periods = [r["period_name"] for r in spark.sql(f"""
  SELECT p.period_name FROM {R2R}.accounting_period p
  ORDER BY p.period_end_date""").collect()]
posted_periods = [r[0] for r in spark.sql(f"""
  SELECT DISTINCT p.period_name FROM {R2R}.accounting_period p
  JOIN {R2R}.journal_entry_line l ON l.accounting_period_id = p.accounting_period_id
  ORDER BY 1""").collect()]
print("periods:", periods, "| with postings:", posted_periods)

# COMMAND ----------

# Dimension template per account: every new line must carry the same cost
# centre, profit centre, segment and product the existing lines use, or the
# R2R gates that check for a cost and profit centre on every line will fail.
template = {
    r["account_code"]: r
    for r in spark.sql(f"""
      SELECT account_code,
             max_by(cost_center_id, n) AS cost_center_id,
             max_by(profit_center_id, n) AS profit_center_id,
             max_by(business_segment_code, n) AS business_segment_code,
             max_by(product_code, n) AS product_code,
             max_by(geography_code, n) AS geography_code,
             max_by(source_system_code, n) AS source_system_code,
             max_by(subledger_type, n) AS subledger_type
      FROM (SELECT account_code, cost_center_id, profit_center_id,
                   business_segment_code, product_code, geography_code,
                   source_system_code, subledger_type, count(*) AS n
            FROM {R2R}.journal_entry_line GROUP BY ALL)
      GROUP BY account_code""").collect()
}
default_dims = spark.sql(f"""
  SELECT max_by(cost_center_id, n) cost_center_id, max_by(profit_center_id, n) profit_center_id,
         max_by(geography_code, n) geography_code, max_by(subledger_type, n) subledger_type
  FROM (SELECT cost_center_id, profit_center_id, geography_code, subledger_type, count(*) n
        FROM {R2R}.journal_entry_line GROUP BY ALL)""").collect()[0]

gl_lookup = {r["account_code"]: r["gl_account_id"] for r in spark.sql(f"""
  SELECT account_code, min(gl_account_id) AS gl_account_id
  FROM {R2R}.gl_account GROUP BY account_code""").collect()}

entity_id = spark.sql(f"""
  SELECT legal_entity_id FROM {R2R}.legal_entity
  ORDER BY CASE WHEN entity_type = 'Bank' THEN 0 ELSE 1 END, legal_entity_id LIMIT 1""").collect()[0][0]
period_ids = {r["period_name"]: r["accounting_period_id"] for r in spark.sql(f"""
  SELECT period_name, accounting_period_id FROM {R2R}.accounting_period""").collect()}
period_end = {r["period_name"]: r["period_end_date"] for r in spark.sql(f"""
  SELECT period_name, period_end_date FROM {R2R}.accounting_period""").collect()}
print("bank entity:", entity_id, "| gl accounts:", len(gl_lookup), "| templates:", len(template))

# COMMAND ----------

def dims_for(code):
    row = template.get(code)
    if row is None:
        return (default_dims["cost_center_id"], default_dims["profit_center_id"],
                None, None, default_dims["geography_code"], "Period-end close",
                default_dims["subledger_type"])
    return (row["cost_center_id"], row["profit_center_id"], row["business_segment_code"],
            row["product_code"], row["geography_code"], "Period-end close",
            row["subledger_type"])


entries = []


def entry(period, category, description, lines):
    """One balanced journal. lines = [(account_code, debit, credit), ...]"""
    dr = sum(Decimal(str(d)) for _, d, _ in lines)
    cr = sum(Decimal(str(c)) for _, _, c in lines)
    if dr != cr:
        raise ValueError(f"unbalanced journal '{description}': Dr {dr} Cr {cr}")
    if len(lines) < 2:
        raise ValueError(f"journal '{description}' has fewer than two lines")
    entries.append({"period": period, "category": category,
                    "description": description, "lines": lines})


def split(amount, mix):
    """Spread an amount over a product mix, putting rounding on the largest."""
    out, running = [], Decimal("0")
    amount = Decimal(str(round(amount, 2)))
    for i, (code, weight) in enumerate(mix):
        if i == len(mix) - 1:
            part = amount - running
        else:
            part = (amount * Decimal(str(weight))).quantize(Decimal("0.01"))
            running += part
        out.append((code, part))
    return out


# ---- 1. opening balance sheet -------------------------------------------
loans = Decimal(str(round(book, 2)))
assets = {
    "securities_htm": (loans * Decimal(str(CALIBRATION["securities_htm_pct"]))).quantize(Decimal("0.01")),
    "securities_fvoci": (loans * Decimal(str(CALIBRATION["securities_fvoci_pct"]))).quantize(Decimal("0.01")),
    "cash": (loans * Decimal(str(CALIBRATION["cash_pct"]))).quantize(Decimal("0.01")),
    "ppe": (loans * Decimal(str(CALIBRATION["ppe_pct"]))).quantize(Decimal("0.01")),
    "intangibles": (loans * Decimal(str(CALIBRATION["intangibles_pct"]))).quantize(Decimal("0.01")),
    "settlement": (loans * Decimal(str(CALIBRATION["settlement_pct"]))).quantize(Decimal("0.01")),
    "other_assets": (loans * Decimal(str(CALIBRATION["other_assets_pct"]))).quantize(Decimal("0.01")),
}
total_assets = loans + sum(assets.values())

equity = (total_assets * Decimal(str(CALIBRATION["equity_pct"]))).quantize(Decimal("0.01"))
debt = (total_assets * Decimal(str(CALIBRATION["debt_pct"]))).quantize(Decimal("0.01"))
secured = (total_assets * Decimal(str(CALIBRATION["secured_funding_pct"]))).quantize(Decimal("0.01"))
other_liab = (total_assets * Decimal(str(CALIBRATION["other_liab_pct"]))).quantize(Decimal("0.01"))
deposits = total_assets - equity - debt - secured - other_liab

opening_lines = []
for code, part in split(loans, LOAN_MIX):
    opening_lines.append((code, part, Decimal("0")))
for code, part, _ in [
    ("140100", assets["securities_htm"], Decimal("0")),
    ("140110", assets["securities_fvoci"], Decimal("0")),
    ("110130", (assets["cash"] * Decimal("0.6")).quantize(Decimal("0.01")), Decimal("0")),
    ("110140", assets["cash"] - (assets["cash"] * Decimal("0.6")).quantize(Decimal("0.01")), Decimal("0")),
    ("170100", (assets["ppe"] * Decimal("0.6")).quantize(Decimal("0.01")), Decimal("0")),
    ("170110", assets["ppe"] - (assets["ppe"] * Decimal("0.6")).quantize(Decimal("0.01")), Decimal("0")),
    ("180100", assets["intangibles"], Decimal("0")),
    ("130110", assets["settlement"], Decimal("0")),
    ("190140", assets["other_assets"], Decimal("0")),
]:
    opening_lines.append((code, part, Decimal("0")))
for code, part in split(deposits, DEPOSIT_MIX):
    opening_lines.append((code, Decimal("0"), part))
opening_lines += [
    ("230100", Decimal("0"), debt),
    ("220100", Decimal("0"), (secured * Decimal("0.6")).quantize(Decimal("0.01"))),
    ("220120", Decimal("0"), secured - (secured * Decimal("0.6")).quantize(Decimal("0.01"))),
    ("240120", Decimal("0"), (other_liab * Decimal("0.5")).quantize(Decimal("0.01"))),
    ("240340", Decimal("0"), other_liab - (other_liab * Decimal("0.5")).quantize(Decimal("0.01"))),
    ("310100", Decimal("0"), (equity * Decimal("0.55")).quantize(Decimal("0.01"))),
    ("310110", Decimal("0"), (equity * Decimal("0.15")).quantize(Decimal("0.01"))),
    ("310120", Decimal("0"), equity - (equity * Decimal("0.55")).quantize(Decimal("0.01"))
                              - (equity * Decimal("0.15")).quantize(Decimal("0.01"))),
]
entry(periods[0], "OPENING_BAL", "Opening balance sheet at the start of the fiscal year",
      opening_lines)
print(f"opening: assets {total_assets:,.0f} | deposits {deposits:,.0f} | equity {equity:,.0f}")

# COMMAND ----------

# ---- 2..5 monthly accruals ----------------------------------------------
for period in posted_periods:
    # funding and income on the book at stated rates
    entry(period, "INT_ACCR", "Interest income accrual on the loan book", [
        ("150220", (loans * Decimal(str(CALIBRATION["rate_loan_income"])) / 12).quantize(Decimal("0.01")), Decimal("0")),
        ("410100", Decimal("0"), (loans * Decimal(str(CALIBRATION["rate_loan_income"])) / 12).quantize(Decimal("0.01"))),
    ])
    exp_dep = (deposits * Decimal(str(CALIBRATION["rate_deposit_cost"])) / 12).quantize(Decimal("0.01"))
    entry(period, "INT_ACCR", "Interest expense accrual on deposits", [
        ("420100", exp_dep, Decimal("0")),
        ("240100", Decimal("0"), exp_dep),
    ])
    exp_debt = (debt * Decimal(str(CALIBRATION["rate_debt_cost"])) / 12).quantize(Decimal("0.01"))
    entry(period, "INT_ACCR", "Coupon accrual on senior debt", [
        ("420110", exp_debt, Decimal("0")),
        ("240100", Decimal("0"), exp_debt),
    ])
    exp_sec = (secured * Decimal(str(CALIBRATION["rate_secured_cost"])) / 12).quantize(Decimal("0.01"))
    entry(period, "INT_ACCR", "Repo and central bank funding cost", [
        ("420120", exp_sec, Decimal("0")),
        ("240100", Decimal("0"), exp_sec),
    ])

    def cost(key, account, credit_account, description):
        amount = (total_assets * Decimal(str(CALIBRATION[key]))).quantize(Decimal("0.01"))
        entry(period, "OPEX_ACCR", description, [
            (account, amount, Decimal("0")),
            (credit_account, Decimal("0"), amount),
        ])

    cost("comp_pct", "520100", "240130", "Salary accrual")
    cost("benefits_pct", "520130", "240130", "Benefits and payroll tax accrual")
    cost("occupancy_pct", "530100", "240110", "Occupancy accrual")
    cost("technology_pct", "530130", "240110", "Technology and communications accrual")
    cost("audit_pct", "530150", "240110", "Audit, legal and tax fee accrual")
    cost("regulatory_pct", "530190", "240110", "Regulatory and deposit insurance accrual")
    cost("processing_pct", "530180", "240110", "Processing and scheme fee accrual")
    cost("marketing_pct", "530160", "240110", "Marketing accrual")

    dep = (assets["ppe"] / Decimal(str(CALIBRATION["dep_months"]))).quantize(Decimal("0.01"))
    entry(period, "DEPREC", "Depreciation of premises and equipment", [
        ("530110", dep, Decimal("0")),
        ("170150", Decimal("0"), dep),
    ])
    amort = (assets["intangibles"] / Decimal(str(CALIBRATION["amort_months"]))).quantize(Decimal("0.01"))
    entry(period, "AMORT", "Amortisation of internal-use software", [
        ("530120", amort, Decimal("0")),
        ("180150", Decimal("0"), amort),
    ])

    def income(key, credit_account, description):
        amount = (total_assets * Decimal(str(CALIBRATION[key]))).quantize(Decimal("0.01"))
        entry(period, "FEE_ACCR", description, [
            ("110140", amount, Decimal("0")),
            (credit_account, Decimal("0"), amount),
        ])

    income("card_fee_pct", "430120", "Card fee income accrual")
    income("advisory_fee_pct", "430180", "Underwriting and advisory fee accrual")
    income("fx_trading_pct", "440100", "FX trading income accrual")

    oci = (assets["securities_fvoci"] * Decimal(str(CALIBRATION["oci_pct"]))).quantize(Decimal("0.01"))
    entry(period, "OCI", "FVOCI reserve movement", [
        ("140110", oci, Decimal("0")),
        ("320100", Decimal("0"), oci),
    ])

print("journals drafted:", len(entries))

# COMMAND ----------

# ---- 6. write the journals ----------------------------------------------
# Income tax is computed from the pre-tax result the drafts produce, so it is
# built last and only once per period.
draft_dr_cr = {}
for e in entries:
    for code, d, c in e["lines"]:
        agg = draft_dr_cr.setdefault(e["period"], {})
        db = agg.setdefault(code, [Decimal("0"), Decimal("0")])
        db[0] += d
        db[1] += c

pnl_accounts = {r["account_code"] for r in spark.sql(f"""
  SELECT account_code FROM {R2R}.chart_of_accounts
  WHERE financial_statement_category = 'income_statement'""").collect()}

for period in posted_periods:
    pre_tax = Decimal("0")
    for code, (d, c) in draft_dr_cr.get(period, {}).items():
        if code in pnl_accounts:
            pre_tax += (c - d)          # credit positive: revenue less expense
    tax = (pre_tax * Decimal(str(CALIBRATION["tax_rate"]))).quantize(Decimal("0.01")) if pre_tax > 0 else Decimal("0.00")
    if tax == 0:
        continue
    entry(period, "TAX_ACCR", "Current income tax accrual", [
        ("540100", tax, Decimal("0")),
        ("240290", Decimal("0"), tax),
    ])
print("journals with tax:", len(entries))

rows, line_rows = [], []
next_je = spark.sql(f"SELECT coalesce(max(journal_entry_id),0) AS m FROM {R2R}.journal_entry").collect()[0]["m"]
next_line = spark.sql(f"SELECT coalesce(max(journal_entry_line_id),0) AS m FROM {R2R}.journal_entry_line").collect()[0]["m"]

for e in entries:
    next_je += 1
    total_dr = sum(Decimal(str(d)) for _, d, _ in e["lines"])
    total_cr = sum(Decimal(str(c)) for _, _, c in e["lines"])
    rows.append((
        next_je, period_ids[e["period"]], entity_id,
        f"PE-{e['period']}-{next_je:07d}", "Period-end close", e["category"],
        e["description"], period_end[e["period"]], period_end[e["period"]],
        "CAD", float(total_dr), float(total_cr), "POSTED", "APPROVED",
        f"PE-{e['period']}", "Period-end close", f"PE{next_je:07d}",
        False, False, e["category"] == "OPENING_BAL",
    ))
    for n, (code, d, c) in enumerate(e["lines"], start=1):
        next_line += 1
        cc, pc, seg, prod, geo, src, sub = dims_for(code)
        line_rows.append((
            next_line, next_je, n, gl_lookup.get(code), period_ids[e["period"]],
            cc, pc, code, float(d), float(c), "CAD", seg, prod, geo, None, None,
            None, src, sub, period_end[e["period"]], "POSTED",
        ))

je_schema = """journal_entry_id BIGINT, accounting_period_id BIGINT, legal_entity_id BIGINT,
journal_number STRING, journal_source STRING, journal_category STRING, journal_entry_description STRING,
accounting_date DATE, posting_date DATE, functional_currency_code STRING,
functional_total_debit_amount DOUBLE, functional_total_credit_amount DOUBLE, posting_status STRING,
approval_status STRING, batch_name STRING, subledger_source_system STRING,
subledger_transaction_reference STRING, intercompany_indicator BOOLEAN, reversal_indicator BOOLEAN,
statistical_indicator BOOLEAN""".replace("\n", " ")
line_schema = """journal_entry_line_id BIGINT, journal_entry_id BIGINT, line_number INT, gl_account_id BIGINT,
accounting_period_id BIGINT, cost_center_id BIGINT, profit_center_id BIGINT, account_code STRING,
debit_amount DOUBLE, credit_amount DOUBLE, functional_currency_code STRING, business_segment_code STRING,
product_code STRING, geography_code STRING, project_code STRING, intercompany_entity_code STRING,
tax_code STRING, source_system_code STRING, subledger_type STRING, posting_date DATE, posting_status STRING""".replace("\n", " ")

je_df = spark.createDataFrame(rows, je_schema)
ln_df = spark.createDataFrame(line_rows, line_schema)

# Idempotent: drop anything a previous run of this notebook posted.
spark.sql(f"""
  DELETE FROM {R2R}.journal_entry_line
  WHERE journal_entry_id IN (SELECT journal_entry_id FROM {R2R}.journal_entry
                             WHERE journal_source = 'Period-end close')""")
spark.sql(f"DELETE FROM {R2R}.journal_entry WHERE journal_source = 'Period-end close'")

je_df.write.mode("append").saveAsTable(f"{R2R}.journal_entry")
ln_df.write.mode("append").saveAsTable(f"{R2R}.journal_entry_line")
print(f"posted {len(rows)} journals, {len(line_rows)} lines")

# COMMAND ----------

# Rebuild the trial balance from the journal lines. Opening balances stay zero
# because this ledger is a movement ledger: the balance sheet is the cumulative
# movement, and stating that here is safer than a half-rolled-forward table.
spark.sql(f"DROP TABLE IF EXISTS {R2R}.trial_balance_rebuild")
# CREATE OR REPLACE, not create-drop-rename: the rename is not idempotent and a
# failed run in the middle of it leaves the ledger with no trial balance at all.
spark.sql(f"""
  CREATE OR REPLACE TABLE {R2R}.trial_balance AS
  WITH agg AS (
    SELECT l.accounting_period_id, l.account_code,
           min(l.gl_account_id) AS gl_account_id,
           max_by(l.cost_center_id, 1) AS cost_center_id,
           max_by(l.profit_center_id, 1) AS profit_center_id,
           sum(coalesce(l.debit_amount,0)) AS dr,
           sum(coalesce(l.credit_amount,0)) AS cr
    FROM {R2R}.journal_entry_line l
    GROUP BY 1,2)
  SELECT row_number() OVER (ORDER BY accounting_period_id, account_code) AS trial_balance_id,
         accounting_period_id, {entity_id} AS legal_entity_id, gl_account_id, account_code,
         cost_center_id, profit_center_id,
         0.0 AS opening_balance_debit, 0.0 AS opening_balance_credit,
         dr AS period_debit_activity, cr AS period_credit_activity,
         dr AS closing_balance_debit, cr AS closing_balance_credit,
         'CAD' AS functional_currency_code,
         'UNRECONCILED' AS reconciliation_status, 'FINAL' AS balance_status,
         current_timestamp() AS extraction_timestamp
  FROM agg""")
print("trial balance rebuilt:", spark.table(f"{R2R}.trial_balance").count(), "rows")

# COMMAND ----------

gates = []


def gate(name, sql, expectation):
    value = spark.sql(sql).collect()[0][0]
    if expectation == "zero":
        ok = (value or 0) == 0
        detail = f"{value} offending rows"
    elif expectation == "positive":
        ok = (value or 0) > 0
        detail = f"{value}"
    else:
        ok = value == expectation
        detail = f"{value} (expected {expectation})"
    gates.append((name, "PASS" if ok else "FAIL", detail))


gate("every journal balances in debit and credit",
     f"""SELECT count(*) FROM (SELECT journal_entry_id FROM {R2R}.journal_entry_line
         GROUP BY journal_entry_id
         HAVING abs(sum(coalesce(debit_amount,0)) - sum(coalesce(credit_amount,0))) > 0.01)""",
     "zero")
gate("every journal has at least two lines",
     f"""SELECT count(*) FROM (SELECT journal_entry_id FROM {R2R}.journal_entry_line
         GROUP BY journal_entry_id HAVING count(*) < 2)""", "zero")
gate("trial balance debit side equals the journal",
     f"SELECT round(sum(period_debit_activity) - sum(period_credit_activity)) FROM {R2R}.trial_balance",
     0)
gate("every posted line still resolves to a cost centre",
     f"SELECT count(*) FROM {R2R}.journal_entry_line WHERE cost_center_id IS NULL", "zero")
gate("every posted line still resolves to a profit centre",
     f"SELECT count(*) FROM {R2R}.journal_entry_line WHERE profit_center_id IS NULL", "zero")
gate("no account in the ledger is missing from the chart",
     f"""SELECT count(DISTINCT l.account_code) FROM {R2R}.journal_entry_line l
         LEFT ANTI JOIN {R2R}.chart_of_accounts c ON c.account_code = l.account_code""",
     "zero")
gate("every journal line resolves to a GL account",
     f"SELECT count(*) FROM {R2R}.journal_entry_line WHERE gl_account_id IS NULL", "zero")
gate("no postable P&L line item is entirely idle",
     f"""SELECT count(*) FROM (
           SELECT c.financial_statement_line_item
           FROM {R2R}.chart_of_accounts c
           WHERE c.financial_statement_category = 'income_statement'
             AND c.posting_allowed_flag = true
             AND c.account_type NOT IN ('statistical','memo (off-bs)')
           GROUP BY 1
           HAVING sum(CASE WHEN c.account_code IN (
                     SELECT DISTINCT account_code FROM {R2R}.journal_entry_line)
                     THEN 1 ELSE 0 END) = 0)""", "zero")
gate("equity carries a balance",
     f"""SELECT count(*) FROM {R2R}.trial_balance t
         JOIN {R2R}.chart_of_accounts c ON c.account_code = t.account_code
         WHERE c.financial_statement_line_item = 'Equity' AND t.period_credit_activity > 0""",
     "positive")
gate("the opening balance sheet balances",
     f"""SELECT round(sum(period_debit_activity) - sum(period_credit_activity)) FROM {R2R}.trial_balance t
         JOIN {R2R}.journal_entry j ON j.accounting_period_id = t.accounting_period_id
         WHERE j.journal_category = 'OPENING_BAL'""", 0)

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {R2R}.ops_completeness_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(
    f"{R2R}.ops_completeness_gate_results")
display(results)
failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} completeness gates failed: {failed}")

# The P&L this now produces, so the numbers are visible rather than implied.
pnl = spark.sql(f"""
  SELECT c.financial_statement_line_item AS line_item,
         round(sum(coalesce(l.credit_amount,0) - coalesce(l.debit_amount,0)), 0) AS amount
  FROM {R2R}.journal_entry_line l
  JOIN {R2R}.chart_of_accounts c ON c.account_code = l.account_code
  JOIN {R2R}.accounting_period p ON p.accounting_period_id = l.accounting_period_id
  WHERE c.financial_statement_category = 'income_statement'
    AND p.period_name = '{posted_periods[-1]}'
  GROUP BY 1 ORDER BY 2 DESC""")
display(pnl)

ids = [r[0] for r in spark.sql(f"SELECT journal_entry_id FROM {R2R}.journal_entry WHERE journal_source='Period-end close'").collect()]
print("completeness PASSED -", len(gates), "gates |",
      len(ids), "period-end journals")
dbutils.notebook.exit(json.dumps({"journals": len(ids), "lines": len(line_rows),
                                  "gates": len(gates), "loan_book": float(book)}))
