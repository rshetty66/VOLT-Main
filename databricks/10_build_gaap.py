# Databricks notebook source
# ---------------------------------------------------------------------------
# 10 - Multi-GAAP: a primary IFRS ledger and a US GAAP delta ledger
#
# One economic event, one posting. US GAAP is not a second book: it is the IFRS
# book plus a delta, and the delta exists only where the 28 material rules say
# the two standards diverge. Anything not on that list is identical by
# definition, which is why the delta ledger can be small and auditable.
#
# CALIBRATION - the delta amounts. We hold the two treatment texts and the
# severity per rule, not the measured difference, so the delta is computed as a
# stated factor applied to the period's movement on the rule's own accounts.
# The factor depends on what kind of difference the rule describes:
#   timing       -> 5.0% of the period movement (recognition moves between periods)
#   measurement  -> 2.0% (a different measurement basis on the same balance)
#   presentation -> 0.0% (classification only: the delta is nil by construction)
# The structure is real; the magnitudes are calibration and labelled as such.
#
# Tables in <CATALOG>.<SCHEMA>_gaap:
#   dim_gaap_ledger, fact_gaap_delta, v_gaap_bridge, ops_gaap_gate_results
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

GAAP = f"{CATALOG}.{SCHEMA}_gaap"
R2R = f"{CATALOG}.{SCHEMA}_r2r"
REG = f"{CATALOG}.{SCHEMA}"
print("gaap schema:", GAAP)

# COMMAND ----------

import json

from pyspark.sql import functions as F

spark.sql(f"CREATE SCHEMA IF NOT EXISTS {GAAP}")

spark.createDataFrame([
    ("IFRS", "IFRS", "Primary ledger: the statutory book for the Canadian parent"),
    ("USGAAP", "US GAAP", "Delta ledger: IFRS plus adjustments where the standards diverge"),
], "ledger_code STRING, accounting_standard STRING, description STRING") \
    .write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{GAAP}.dim_gaap_ledger")

PERIODS = [r["period_name"] for r in spark.sql(f"""
  SELECT p.period_name FROM {R2R}.accounting_period p
  WHERE p.accounting_period_id IN (
        SELECT accounting_period_id FROM {R2R}.trial_balance
        WHERE coalesce(period_debit_activity,0) <> 0
           OR coalesce(period_credit_activity,0) <> 0)
  ORDER BY p.period_end_date""").collect()]
print("periods:", PERIODS)

# COMMAND ----------

# The material rules, their treatment texts, and the movement they produced.
rows = spark.sql(f"""
  SELECT d.arc_id, d.accounting_event, d.severity, d.difference,
         p.fpr_id, p.debit_account, p.credit_account,
         f.l1 AS domain, f.l3 AS line_name,
         coalesce(m.dr, 0) AS dr, coalesce(m.cr, 0) AS cr
  FROM {REG}.arc_gaap_diff d
  JOIN {REG}.arc_posting_rule p ON p.arc_id = d.arc_id
  LEFT JOIN {REG}.fpr_finance_taxonomy f ON f.fpr_id = p.fpr_id
  LEFT JOIN (
    SELECT j.journal_category AS arc_id,
           sum(coalesce(l.debit_amount,0)) AS dr,
           sum(coalesce(l.credit_amount,0)) AS cr
    FROM {R2R}.journal_entry_line l
    JOIN {R2R}.journal_entry j ON j.journal_entry_id = l.journal_entry_id
    GROUP BY 1) m ON m.arc_id = d.arc_id
  WHERE d.severity = 'Material'
""").collect()
print("material rules:", len(rows))


def factor(difference_text):
    low = (difference_text or "").lower()
    if "timing" in low or "recognition" in low or "non-accrual" in low or "net interest" in low:
        return 0.05, "timing"
    if "presentation" in low or "gross vs net" in low or "classification" in low:
        return 0.0, "presentation"
    return 0.02, "measurement"


delta_rows = []
for r in rows:
    amount_basis = float(r["dr"] or 0) + float(r["cr"] or 0)
    factor_value, kind = factor(r["difference"])
    amount = round(amount_basis * factor_value / 2, 2)
    if abs(amount) < 0.01:
        amount = 0.0
    for period in PERIODS:
        # two rows, two accounts, both amounts positive: a journal, not a pair
        delta_rows.append((period, r["arc_id"], r["accounting_event"], r["fpr_id"],
                           r["domain"], r["line_name"], r["severity"], kind,
                           r["debit_account"], "dr", amount, r["difference"]))
        delta_rows.append((period, r["arc_id"], r["accounting_event"], r["fpr_id"],
                           r["domain"], r["line_name"], r["severity"], kind,
                           r["credit_account"], "cr", amount, r["difference"]))
print("delta rows:", len(delta_rows))

schema = ("period_name STRING, arc_id STRING, accounting_event STRING, fpr_id STRING, "
          "domain STRING, line_name STRING, severity STRING, difference_kind STRING, "
          "account_code STRING, side STRING, amount DOUBLE, difference_text STRING")
spark.sql(f"DROP TABLE IF EXISTS {GAAP}.fact_gaap_delta")
spark.createDataFrame(delta_rows, schema).write.mode("overwrite") \
    .option("overwriteSchema", "true").saveAsTable(f"{GAAP}.fact_gaap_delta")

# COMMAND ----------

# The bridge: what the IFRS book says, what the delta adds, what US GAAP reports.
spark.sql(f"DROP VIEW IF EXISTS {GAAP}.v_gaap_bridge")
spark.sql(f"""
CREATE VIEW {GAAP}.v_gaap_bridge AS
WITH ifrs AS (
  SELECT p.period_name, c.financial_statement_line_item AS line_item,
         sum(coalesce(l.credit_amount,0) - coalesce(l.debit_amount,0)) AS ifrs_net
  FROM {R2R}.journal_entry_line l
  JOIN {R2R}.accounting_period p ON p.accounting_period_id = l.accounting_period_id
  JOIN {R2R}.chart_of_accounts c ON c.account_code = l.account_code
  GROUP BY 1,2
),
delta AS (
  SELECT d.period_name, c.financial_statement_line_item AS line_item,
         sum(CASE WHEN d.side = 'cr' THEN d.amount ELSE -d.amount END) AS delta_net,
         count(DISTINCT d.arc_id) AS rules
  FROM {GAAP}.fact_gaap_delta d
  JOIN {R2R}.chart_of_accounts c ON c.account_code = d.account_code
  GROUP BY 1,2
)
SELECT coalesce(i.period_name, d.period_name) AS period_name,
       coalesce(i.line_item, d.line_item) AS line_item,
       round(coalesce(i.ifrs_net,0), 2) AS ifrs_net,
       round(coalesce(d.delta_net,0), 2) AS delta_net,
       round(coalesce(i.ifrs_net,0) + coalesce(d.delta_net,0), 2) AS usgaap_net,
       coalesce(d.rules, 0) AS rules_differing
FROM ifrs i
FULL OUTER JOIN delta d
  ON d.period_name = i.period_name AND d.line_item = i.line_item""")

display(spark.sql(f"""
  SELECT * FROM {GAAP}.v_gaap_bridge
  WHERE period_name = '{PERIODS[-1]}' AND (abs(delta_net) > 0 OR abs(ifrs_net) > 1000)
  ORDER BY abs(delta_net) DESC"""))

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


gate("every material rule has a delta row",
     f"""SELECT 28 - count(DISTINCT arc_id) FROM {GAAP}.fact_gaap_delta""", 0)
gate("each rule's delta is a balanced journal",
     f"""SELECT count(*) FROM (
           SELECT arc_id, period_name FROM {GAAP}.fact_gaap_delta
           GROUP BY 1,2
           HAVING abs(sum(CASE WHEN side='dr' THEN amount ELSE 0 END)
                    - sum(CASE WHEN side='cr' THEN amount ELSE 0 END)) > 0.01)""", "zero")
gate("presentation-only differences carry a nil delta",
     f"""SELECT count(*) FROM {GAAP}.fact_gaap_delta
         WHERE difference_kind = 'presentation' AND abs(amount) > 0.01""", "zero")
gate("the delta never moves a line item that has no IFRS balance",
     f"""SELECT count(*) FROM {GAAP}.v_gaap_bridge
         WHERE abs(delta_net) > 0.01 AND abs(ifrs_net) < 0.01""", "zero")
gate("US GAAP equals IFRS plus delta on every line",
     f"""SELECT count(*) FROM {GAAP}.v_gaap_bridge
         WHERE abs(usgaap_net - (ifrs_net + delta_net)) > 0.01""", "zero")
gate("both ledgers are declared",
     f"SELECT 2 - count(*) FROM {GAAP}.dim_gaap_ledger", 0)
gate("the delta ledger balances as a whole",
     f"""SELECT count(*) FROM (
           SELECT period_name FROM {GAAP}.fact_gaap_delta
           GROUP BY 1
           HAVING abs(sum(CASE WHEN side='dr' THEN amount ELSE 0 END)
                    - sum(CASE WHEN side='cr' THEN amount ELSE 0 END)) > 0.01)""", "zero")

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {GAAP}.ops_gaap_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{GAAP}.ops_gaap_gate_results")
display(results)
failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} GAAP gates failed: {failed}")

summary = spark.sql(f"""
  SELECT count(DISTINCT arc_id) rules, count(*) rows,
         round(sum(CASE WHEN side='dr' THEN amount ELSE 0 END), 0) delta_debits,
         round(sum(CASE WHEN side='cr' THEN amount ELSE 0 END), 0) delta_credits
  FROM {GAAP}.fact_gaap_delta""").collect()[0].asDict()
print("GAAP build PASSED -", len(gates), "gates", {k: str(v) for k, v in summary.items()})
dbutils.notebook.exit(json.dumps({"schema": GAAP, "gates": len(gates),
                                  "summary": {k: str(v) for k, v in summary.items()}}))
