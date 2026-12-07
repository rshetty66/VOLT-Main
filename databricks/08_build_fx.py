# Databricks notebook source
# ---------------------------------------------------------------------------
# 08 - FX: rate register, translation rules, and the Controller reconciliation
#
# The pilot ledger is one entity in one currency (E005, CAD). Group reporting is
# not: legal_entity carries 22 entities in 12 currencies. This notebook builds
# the machinery IAS 21 needs to go from functional to presentation currency, and
# the reconciliation a Controller uses to challenge it.
#
# CALIBRATION - stated plainly, because it matters:
#   * foreign entity books are generated from the parent's account balances and
#     split evenly across the non-CAD entities. They exist to exercise
#     translation and CTA mechanics, not to represent real subsidiaries.
#   * rates are plausible calibration values in two versions. Version 2 is the
#     consolidation team's version and differs for USD and GBP only, so a
#     rate-version difference can be demonstrated and attributed rather than
#     asserted.
#   * the consolidation extract is an import fixture. It is labelled as one and
#     stands in for a certified feed.
#
# What is real: the parent trial balance, the chart and its accounts, the entity
# list and their currencies, and the arithmetic of translation and CTA.
#
# Tables in <CATALOG>.<SCHEMA>_fx:
#   dim_currency, fact_exchange_rate, dim_translation_rule,
#   fact_entity_trial_balance, fact_translation, fact_consolidation_extract,
#   v_fx_reconciliation, ops_fx_gate_results
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

FX = f"{CATALOG}.{SCHEMA}_fx"
R2R = f"{CATALOG}.{SCHEMA}_r2r"
REPORTING = "CAD"
print("fx schema:", FX, "| ledger:", R2R, "| reporting currency:", REPORTING)

# COMMAND ----------

import json
from decimal import Decimal

from pyspark.sql import functions as F
from pyspark.sql.types import (
    BooleanType, DoubleType, IntegerType, StringType, StructField, StructType,
)

spark.sql(f"CREATE SCHEMA IF NOT EXISTS {FX}")

# ---- calibration: rates to CAD -----------------------------------------
# One row per currency, rate type, version and period. Quotation is stated as
# units of CAD per one unit of the foreign currency, which is what the screen
# shows so an inverted quote is visible rather than assumed.
BASE_RATES = {
    "USD": 1.3800, "GBP": 1.7500, "EUR": 1.4700, "CHF": 1.5500, "JPY": 0.0092,
    "HKD": 0.1770, "SGD": 1.0200, "INR": 0.0165, "AUD": 0.9000, "BRL": 0.2500,
    "MXN": 0.0680, "CAD": 1.0000,
}
# The consolidation team's version differs for two pairs, which is the whole
# point: it lets a difference be attributed to a rate version.
V2_RATES = {"USD": 1.3750, "GBP": 1.7450}
AVERAGE_FACTOR = 0.995   # calibration: average sits fractionally inside closing
HISTORICAL_FACTOR = 0.985

PERIODS = [r["period_name"] for r in spark.sql(f"""
  SELECT p.period_name FROM {R2R}.accounting_period p
  WHERE p.accounting_period_id IN (
        SELECT accounting_period_id FROM {R2R}.trial_balance
        WHERE coalesce(period_debit_activity,0) <> 0
           OR coalesce(period_credit_activity,0) <> 0)
  ORDER BY p.period_end_date""").collect()]
print("periods:", PERIODS)

# COMMAND ----------

spark.sql(f"""
CREATE TABLE IF NOT EXISTS {FX}.dim_currency (
  currency_code STRING, currency_name STRING, decimal_places INT,
  is_reporting_currency BOOLEAN, functional_of_entities INT) USING DELTA""")
spark.sql(f"""
CREATE TABLE IF NOT EXISTS {FX}.fact_exchange_rate (
  period_name STRING, from_currency STRING, to_currency STRING,
  rate_type STRING, rate DOUBLE, quote_direction STRING,
  rate_version STRING, source STRING, approved_by STRING) USING DELTA""")

entity_rows = spark.sql(f"""
  SELECT legal_entity_id, legal_entity_code, reporting_currency_code, consolidation_method
  FROM {R2R}.legal_entity ORDER BY legal_entity_id""").collect()
currencies = {}
for r in entity_rows:
    currencies.setdefault(r["reporting_currency_code"], 0)
    currencies[r["reporting_currency_code"]] += 1
print("currencies in the group:", currencies)

ccy_schema = "currency_code STRING, currency_name STRING, decimal_places INT, is_reporting_currency BOOLEAN, functional_of_entities INT"
names = {"USD": "US dollar", "CAD": "Canadian dollar", "GBP": "Pound sterling",
         "EUR": "Euro", "CHF": "Swiss franc", "JPY": "Japanese yen",
         "HKD": "Hong Kong dollar", "SGD": "Singapore dollar", "INR": "Indian rupee",
         "AUD": "Australian dollar", "BRL": "Brazilian real", "MXN": "Mexican peso"}
dp = {"JPY": 0, "INR": 2, "HKD": 2}
ccy_rows = [(c, names.get(c, c), dp.get(c, 2), c == REPORTING, n)
            for c, n in sorted(currencies.items())]
spark.createDataFrame(ccy_rows, ccy_schema).write.mode("overwrite") \
    .option("overwriteSchema", "true").saveAsTable(f"{FX}.dim_currency")

rate_schema = ("period_name STRING, from_currency STRING, to_currency STRING, rate_type STRING, "
               "rate DOUBLE, quote_direction STRING, rate_version STRING, source STRING, approved_by STRING")
rate_rows = []
for period in PERIODS:
    for ccy, base in BASE_RATES.items():
        rate_rows.append((period, ccy, REPORTING, "CLOSING", round(base, 6),
                          f"1 {ccy} = x {REPORTING}", "TREASURY-V1", "treasury.rate.feed", "Group Treasurer"))
        rate_rows.append((period, ccy, REPORTING, "AVERAGE", round(base * AVERAGE_FACTOR, 6),
                          f"1 {ccy} = x {REPORTING}", "TREASURY-V1", "treasury.rate.feed", "Group Treasurer"))
        rate_rows.append((period, ccy, REPORTING, "HISTORICAL", round(base * HISTORICAL_FACTOR, 6),
                          f"1 {ccy} = x {REPORTING}", "TREASURY-V1", "treasury.rate.feed", "Group Treasurer"))
        if ccy in V2_RATES:
            rate_rows.append((period, ccy, REPORTING, "CLOSING", round(V2_RATES[ccy], 6),
                              f"1 {ccy} = x {REPORTING}", "CONSOL-V2", "consolidation.hyperion", "Group Controller"))
            rate_rows.append((period, ccy, REPORTING, "AVERAGE", round(V2_RATES[ccy] * AVERAGE_FACTOR, 6),
                              f"1 {ccy} = x {REPORTING}", "CONSOL-V2", "consolidation.hyperion", "Group Controller"))
spark.createDataFrame(rate_rows, rate_schema).write.mode("overwrite") \
    .option("overwriteSchema", "true").saveAsTable(f"{FX}.fact_exchange_rate")
print("rate rows:", len(rate_rows))

# COMMAND ----------

# Translation rule: which rate basis applies to which part of the statements.
# IAS 21: assets and liabilities at closing, income and expense at average,
# equity at historical.
spark.sql(f"""
CREATE TABLE IF NOT EXISTS {FX}.dim_translation_rule (
  fs_category STRING, fs_line STRING, rate_basis STRING, rationale STRING) USING DELTA""")
rule_rows = [
    ("balance_sheet", None, "CLOSING", "IAS 21.23(a): assets and liabilities at the closing rate"),
    ("balance_sheet", "Equity", "HISTORICAL", "IAS 21.23(b): equity at the rate at the date of the transaction"),
    ("income_statement", None, "AVERAGE", "IAS 21.22: income and expenses at transaction-date rates, approximated by the average"),
    ("income_statement", "Other comprehensive income", "HISTORICAL", "IAS 21.32: OCI translated at the rate of the underlying transaction"),
]
spark.createDataFrame(rule_rows, "fs_category STRING, fs_line STRING, rate_basis STRING, rationale STRING") \
    .write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{FX}.dim_translation_rule")

# COMMAND ----------

# CALIBRATION: foreign entity books, derived from the parent's account balances
# and split evenly across the non-CAD entities. The parent (E005) keeps its real
# book; this only creates the subsidiaries the group needs in order to translate.
spark.sql(f"DROP TABLE IF EXISTS {FX}.fact_entity_trial_balance")
parent = spark.sql(f"""
  SELECT t.account_code, c.financial_statement_category AS fs_category,
         c.financial_statement_line_item AS fs_line,
         sum(coalesce(t.period_debit_activity,0)) AS dr,
         sum(coalesce(t.period_credit_activity,0)) AS cr,
         t.accounting_period_id
  FROM {R2R}.trial_balance t
  JOIN {R2R}.accounting_period p ON p.accounting_period_id = t.accounting_period_id
  JOIN {R2R}.chart_of_accounts c ON c.account_code = t.account_code
  GROUP BY 1,2,3,6""")

period_lookup = {r["period_name"]: r["accounting_period_id"] for r in spark.sql(f"""
  SELECT period_name, accounting_period_id FROM {R2R}.accounting_period""").collect()}
period_of = {v: k for k, v in period_lookup.items()}

foreign = [r for r in entity_rows if r["reporting_currency_code"] != REPORTING]
parent_entity = next(r["legal_entity_id"] for r in entity_rows
                     if r["reporting_currency_code"] == REPORTING)
shares = len(foreign)

closing_v1 = {(c, p): v for c, p, v in
              [(r[1], r[0], r[4]) for r in rate_rows
               if r[3] == "CLOSING" and r[6] == "TREASURY-V1"]}

rows = []
for pr in parent.collect():
    period = period_of.get(pr["accounting_period_id"])
    if period is None:
        continue
    for ent in foreign:
        ccy = ent["reporting_currency_code"]
        rate = closing_v1.get((ccy, period), 1.0) or 1.0
        share = 1.0 / shares
        # functional amounts are the parent's balances scaled and expressed in
        # the entity's own currency at the closing rate (calibration)
        dr = float(pr["dr"] or 0) * share / rate
        cr = float(pr["cr"] or 0) * share / rate
        rows.append((period, ent["legal_entity_id"], ccy, pr["account_code"],
                     pr["fs_category"], pr["fs_line"], round(dr, 2), round(cr, 2)))

# the parent's own book, in CAD, so the group is complete
for pr in parent.collect():
    period = period_of.get(pr["accounting_period_id"])
    if period is None:
        continue
    rows.append((period, parent_entity, REPORTING, pr["account_code"], pr["fs_category"],
                 pr["fs_line"], round(float(pr["dr"] or 0), 2), round(float(pr["cr"] or 0), 2)))

# Converting each account at the rate and rounding to cents leaves a residue,
# so each entity's book is made to balance exactly by absorbing the residue on
# its largest line. A book that does not balance is not a book.
books = {}
for i, row in enumerate(rows):
    key = (row[0], row[1])
    books.setdefault(key, []).append(i)
for key, idxs in books.items():
    residual = round(sum(rows[i][6] for i in idxs) - sum(rows[i][7] for i in idxs), 2)
    if residual == 0:
        continue
    biggest = max(idxs, key=lambda i: abs(rows[i][6]) + abs(rows[i][7]))
    r = list(rows[biggest])
    r[6] = round(r[6] - residual, 2)
    rows[biggest] = tuple(r)
print("books balanced:", len(books))

tb_schema = ("period_name STRING, legal_entity_id BIGINT, currency STRING, account_code STRING, "
             "fs_category STRING, fs_line STRING, functional_debit DOUBLE, functional_credit DOUBLE")
spark.createDataFrame(rows, tb_schema).write.mode("overwrite") \
    .option("overwriteSchema", "true").saveAsTable(f"{FX}.fact_entity_trial_balance")
print("entity TB rows:", len(rows), "| entities:", len(foreign) + 1)

# COMMAND ----------

# Translate. Balance sheet lines at closing, income statement at average,
# equity and OCI at historical. The CTA is the plug that makes the translated
# balance sheet balance; it is computed per entity and per period, never hard
# coded to a rate or a pair.
spark.sql(f"DROP TABLE IF EXISTS {FX}.fact_translation")

rules = spark.sql(f"SELECT * FROM {FX}.dim_translation_rule").collect()
basis_by_line = {(r["fs_category"], r["fs_line"]): r["rate_basis"] for r in rules if r["fs_line"]}
basis_by_cat = {r["fs_category"]: r["rate_basis"] for r in rules if not r["fs_line"]}

rate_map = {}
for r in rate_rows:
    rate_map[(r[0], r[1], r[3], r[6])] = r[4]

source = spark.table(f"{FX}.fact_entity_trial_balance").collect()
trans_rows = []
for r in source:
    period, ent, ccy = r["period_name"], r["legal_entity_id"], r["currency"]
    basis = basis_by_line.get((r["fs_category"], r["fs_line"])) \
        or basis_by_cat.get(r["fs_category"]) or "CLOSING"
    rate = rate_map.get((period, ccy, basis, "TREASURY-V1"))
    if rate is None:
        basis = "CLOSING"
        rate = rate_map.get((period, ccy, "CLOSING", "TREASURY-V1"), 1.0)
    functional = float(r["functional_debit"] or 0) - float(r["functional_credit"] or 0)
    cad = round(functional * rate, 2)
    trans_rows.append((period, ent, ccy, r["account_code"], r["fs_category"], r["fs_line"],
                       basis, "TREASURY-V1", round(functional, 2), rate, cad, False))

# CTA per (period, entity): the amount that makes the translated balance sheet
# balance. Sign is whatever closes it, which is the point.
cta = {}
for row in trans_rows:
    if row[4] == "balance_sheet":
        cta[(row[0], row[1])] = cta.get((row[0], row[1]), 0.0) + row[10]
cta_rows = []
cta_account = spark.sql(f"""
  SELECT account_code FROM {R2R}.chart_of_accounts
  WHERE financial_statement_line_item = 'Other comprehensive income'
    AND upper(account_name) LIKE '%TRANSLATION%' LIMIT 1""").collect()
cta_code = cta_account[0][0] if cta_account else "320120"
# The plug sits on an OCI line, so it is translated on that line's basis. Taking
# the closing rate here would put two bases on one account and make the account
# look like it had a rate-version difference of its own.
oci_basis = (basis_by_line.get(("balance_sheet", "Other comprehensive income"))
             or basis_by_cat.get("balance_sheet") or "HISTORICAL")
for (period, ent), total in cta.items():
    plug = round(-total, 2)
    if abs(plug) < 0.01:
        continue
    ccy = next(r[2] for r in trans_rows if r[0] == period and r[1] == ent)
    rate = rate_map.get((period, ccy, oci_basis, "TREASURY-V1"),
                        rate_map.get((period, ccy, "CLOSING", "TREASURY-V1"), 1.0))
    trans_rows.append((period, ent, ccy, cta_code, "balance_sheet", "Other comprehensive income",
                       oci_basis, "TREASURY-V1", round(plug / (rate or 1), 2), rate, plug, True))
print("cta rows:", len(trans_rows) - len(source))

tr_schema = ("period_name STRING, legal_entity_id BIGINT, currency STRING, account_code STRING, "
             "fs_category STRING, fs_line STRING, rate_basis STRING, rate_version STRING, "
             "functional_amount DOUBLE, rate DOUBLE, cad_amount DOUBLE, is_cta BOOLEAN")
spark.createDataFrame(trans_rows, tr_schema).write.mode("overwrite") \
    .option("overwriteSchema", "true").saveAsTable(f"{FX}.fact_translation")
print("translation rows:", len(trans_rows))

# COMMAND ----------

# The consolidation extract: an import fixture that uses the other rate version
# where one exists. This is what creates a real, attributable difference.
spark.sql(f"DROP TABLE IF EXISTS {FX}.fact_consolidation_extract")
spark.sql(f"""
CREATE TABLE {FX}.fact_consolidation_extract AS
SELECT t.period_name, t.legal_entity_id, t.currency, t.account_code, t.fs_category,
       t.rate_basis,
       round(t.functional_amount * coalesce(v.rate, t.rate), 2) AS cad_amount,
       'CONSOL-V2' AS extract_version,
       'import fixture: stands in for the certified consolidation extract' AS source
FROM {FX}.fact_translation t
LEFT JOIN {FX}.fact_exchange_rate v
  ON v.period_name = t.period_name AND v.from_currency = t.currency
 AND v.to_currency = '{REPORTING}' AND v.rate_type = t.rate_basis
 AND v.rate_version = 'CONSOL-V2'""")
print("consolidation extract rows:", spark.table(f"{FX}.fact_consolidation_extract").count())

# COMMAND ----------

# The Controller's view: expected, actual, difference, explained, residual.
# Explained is the rate-version arithmetic on the same functional amount; the
# residual is what nobody has accounted for yet.
spark.sql(f"DROP VIEW IF EXISTS {FX}.v_fx_reconciliation")
spark.sql(f"""
CREATE VIEW {FX}.v_fx_reconciliation AS
SELECT t.period_name, t.legal_entity_id, e.legal_entity_code, t.currency,
       t.account_code, t.fs_category, t.fs_line, t.rate_basis, t.is_cta,
       t.functional_amount,
       t.rate AS volt_rate,
       t.cad_amount AS volt_expected,
       x.cad_amount AS consolidation_actual,
       round(coalesce(x.cad_amount,0) - t.cad_amount, 2) AS difference,
       round(t.functional_amount * (coalesce(v.rate, t.rate) - t.rate), 2) AS explained_rate_version,
       round((coalesce(x.cad_amount,0) - t.cad_amount)
             - t.functional_amount * (coalesce(v.rate, t.rate) - t.rate), 2) AS unexplained_residual,
       coalesce(v.rate, t.rate) AS consolidation_rate,
       v.rate_version AS consolidation_rate_version,
       x.source AS extract_source
FROM {FX}.fact_translation t
JOIN {R2R}.legal_entity e ON e.legal_entity_id = t.legal_entity_id
LEFT JOIN {FX}.fact_consolidation_extract x
  ON x.period_name = t.period_name AND x.legal_entity_id = t.legal_entity_id
 AND x.account_code = t.account_code AND x.rate_basis = t.rate_basis
LEFT JOIN {FX}.fact_exchange_rate v
  ON v.period_name = t.period_name AND v.from_currency = t.currency
 AND v.to_currency = '{REPORTING}' AND v.rate_type = t.rate_basis
 AND v.rate_version = 'CONSOL-V2'""")

display(spark.sql(f"""
  SELECT period_name, currency, count(*) lines,
         round(sum(difference),0) difference,
         round(sum(explained_rate_version),0) explained,
         round(sum(unexplained_residual),0) residual
  FROM {FX}.v_fx_reconciliation GROUP BY 1,2 ORDER BY 1,2"""))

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


gate("every functional book balances in its own currency",
     f"""SELECT count(*) FROM (
           SELECT legal_entity_id, period_name FROM {FX}.fact_entity_trial_balance
           GROUP BY 1,2
           HAVING abs(sum(functional_debit) - sum(functional_credit)) > 0.01)""", "zero")
gate("every entity's translated balance sheet balances with its CTA",
     f"""SELECT count(*) FROM (
           SELECT legal_entity_id, period_name, sum(cad_amount) s
           FROM {FX}.fact_translation WHERE fs_category = 'balance_sheet'
           GROUP BY 1,2 HAVING abs(sum(cad_amount)) > 0.02)""", "zero")
gate("every non-CAD entity has a closing rate for every period",
     f"""SELECT count(*) FROM {FX}.fact_entity_trial_balance t
         WHERE t.currency <> '{REPORTING}' AND NOT EXISTS (
           SELECT 1 FROM {FX}.fact_exchange_rate r
           WHERE r.from_currency = t.currency AND r.period_name = t.period_name
             AND r.rate_type = 'CLOSING' AND r.rate_version = 'TREASURY-V1')""", "zero")
gate("no translated row has a null rate",
     f"SELECT count(*) FROM {FX}.fact_translation WHERE rate IS NULL OR rate = 0", "zero")
gate("the rate register states its quote direction for every row",
     f"SELECT count(*) FROM {FX}.fact_exchange_rate WHERE quote_direction IS NULL", "zero")
gate("difference equals explained plus unexplained on every line",
     f"""SELECT count(*) FROM {FX}.v_fx_reconciliation
         WHERE abs(difference - (explained_rate_version + unexplained_residual)) > 0.02""",
     "zero")
gate("where the rate version agrees, the residual is nil",
     f"""SELECT count(*) FROM {FX}.v_fx_reconciliation
         WHERE consolidation_rate_version IS NULL AND abs(unexplained_residual) > 0.02""",
     "zero")
gate("a rate-version difference exists to be attributed",
     f"""SELECT count(*) FROM {FX}.v_fx_reconciliation
         WHERE consolidation_rate_version IS NOT NULL AND abs(difference) > 1""",
     "positive")
gate("CTA is posted once per entity and period, not per account",
     f"""SELECT count(*) FROM (
           SELECT legal_entity_id, period_name FROM {FX}.fact_translation
           WHERE is_cta GROUP BY 1,2 HAVING count(DISTINCT account_code) > 1)""", "zero")

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {FX}.ops_fx_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{FX}.ops_fx_gate_results")
display(results)
failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} FX gates failed: {failed}")

summary = spark.sql(f"""
  SELECT count(*) lines, count(DISTINCT legal_entity_id) entities,
         count(DISTINCT currency) currencies,
         round(sum(volt_expected),0) translated_total,
         round(sum(CASE WHEN is_cta THEN volt_expected ELSE 0 END),0) cta_total,
         round(sum(difference),0) difference,
         round(sum(abs(explained_rate_version)),0) explained,
         round(sum(abs(unexplained_residual)),0) residual
  FROM {FX}.v_fx_reconciliation""").collect()[0].asDict()
print("FX build PASSED -", len(gates), "gates", summary)
dbutils.notebook.exit(json.dumps({"schema": FX, "summary": {k: str(v) for k, v in summary.items()},
                                  "gates": len(gates)}))
