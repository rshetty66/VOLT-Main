# Databricks notebook source
# ---------------------------------------------------------------------------
# 14 - Extend the book: the products the pilot never instantiated
#
# fact_instrument covered 6 of 26 products, so deposits, trade finance,
# custody, derivatives, repo and treasury could not post. This notebook
# instantiates eight of them and posts only the events their declarations
# allow, using the existing posting rules. No new rule and no new account.
#
# It then rebuilds the trial balance from the journal lines exactly as
# 07_complete_ledger does, because a ledger and a trial balance that disagree
# is worse than a narrow book.
#
# CALIBRATION: instrument counts, balances and journal amounts are generated
# with a fixed seed. The event sets, the accounts, the FIM mapping, the balance
# test and the roll-forward are real.
#
# Tables written:
#   registry.fact_instrument                  (append, run_id = extend-*)
#   registry_r2r.journal_entry/_line          (append, journal_source = EXTENDED)
#   registry_r2r.trial_balance, subledger     (rebuilt from the lines)
#   registry.ops_extend_gate_results          (gates)
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

REG = f"{CATALOG}.{SCHEMA}"
R2R = f"{CATALOG}.{SCHEMA}_r2r"
RUN_ID = "extend-2026-03"
print("registry schema:", REG)

# COMMAND ----------

import json
import random

from pyspark.sql import functions as F

random.seed(20260331)

EXTENDED = {
    "PRD-02": ("Temenos Transact", 60_000_000, ["retail", "wealth"]),
    "PRD-03": ("Temenos Transact", 80_000_000, ["retail", "sme"]),
    "PRD-18": ("Temenos Transact", 40_000_000, ["sme", "corporate"]),
    "PRD-19": ("TSYS", 35_000_000, ["sme", "corporate"]),
    "PRD-20": ("Temenos Transact", 25_000_000, ["corporate", "wealth"]),
    "PRD-22": ("Murex MX.3", 95_000_000, ["corporate", "wealth"]),
    "PRD-23": ("Murex MX.3", 110_000_000, ["corporate", "wealth"]),
    "PRD-25": ("Murex MX.3", 150_000_000, ["corporate", "sme"]),
}
INSTRUMENTS_PER_PRODUCT = 120
PERIODS = ["2026-01", "2026-02", "2026-03"]

# COMMAND ----------

# Idempotency: clear this notebook's own postings, leave every other source alone.
old = [r[0] for r in spark.sql(f"""
  SELECT journal_entry_id FROM {R2R}.journal_entry
  WHERE journal_source = 'EXTENDED'""").collect()]
if old:
    ids = ",".join(str(i) for i in old)
    spark.sql(f"DELETE FROM {R2R}.journal_entry_line WHERE journal_entry_id IN ({ids})")
    spark.sql(f"DELETE FROM {R2R}.journal_entry WHERE journal_entry_id IN ({ids})")
spark.sql(f"DELETE FROM {REG}.fact_instrument WHERE run_id = '{RUN_ID}'")
print("cleared prior extended postings:", len(old))

# COMMAND ----------

declared = spark.sql(f"""
  SELECT prd_id, arc_id, event_order
  FROM {REG}.map_product_to_arc
  WHERE prd_id IN ({', '.join(repr(p) for p in EXTENDED)})
  ORDER BY prd_id, event_order""").collect()
rules = {r["arc_id"]: r for r in spark.sql(f"""
  SELECT arc_id, accounting_event, debit_account, credit_account, fpr_id, class
  FROM {REG}.arc_posting_rule""").collect()}
gl = {r[0]: r[1] for r in spark.sql(
    f"SELECT account_code, min(gl_account_id) FROM {R2R}.gl_account GROUP BY 1").collect()}
chart = {r[0] for r in spark.sql(
    f"SELECT account_code FROM {R2R}.chart_of_accounts").collect()}
periods = {r[0]: r[1] for r in spark.sql(
    f"SELECT period_name, accounting_period_id FROM {R2R}.accounting_period").collect()}
period_end = {r[0]: r[1] for r in spark.sql(
    f"SELECT period_name, period_end_date FROM {R2R}.accounting_period").collect()}
entity_id = spark.sql(f"""
  SELECT min(legal_entity_id) FROM {R2R}.legal_entity
  WHERE reporting_currency_code = 'CAD'""").collect()[0][0]
cc = spark.sql(f"SELECT min(cost_center_id) FROM {R2R}.cost_center").collect()[0][0]
pc = spark.sql(f"SELECT min(profit_center_id) FROM {R2R}.profit_center").collect()[0][0]

print("declared events to exercise:", len(declared),
      "| products:", len({d['prd_id'] for d in declared}))
missing_rules = [d["arc_id"] for d in declared if d["arc_id"] not in rules]
if missing_rules:
    raise RuntimeError(f"declared events with no rule: {sorted(set(missing_rules))}")

# COMMAND ----------

# Instrument book. Balance, grade and stage are generated; the product, segment
# and currency are the point.
inst_rows = []
for prd_id, (source, target_balance, segments) in EXTENDED.items():
    per = target_balance / INSTRUMENTS_PER_PRODUCT
    for i in range(INSTRUMENTS_PER_PRODUCT):
        segment = segments[i % len(segments)]
        balance = per * random.uniform(0.45, 1.55)
        inst_rows.append((
            f"ARR-EXT-{prd_id[-2:]}{i:05d}", "", int(round(balance * 100)), "", "partner", "",
            "CAD", f"CUS-EXT-{prd_id[-2:]}{i:05d}", random.choice([0, 0, 0, 30, 60]),
            random.randint(140, 780), random.choice([1, 1, 2, 2, 3]),
            f"{prd_id}-EXT-{i:05d}", round(random.uniform(0.2, 0.85), 2), prd_id,
            random.choice(["A", "B", "C"]), RUN_ID, segment, source,
            f"SRC-EXT-{prd_id[-2:]}{i:05d}", f"STG-{random.randint(1, 9):02d}",
            "2026-01-01", "9999-12-31",
        ))

inst_schema = ("arrangement_id STRING, atm_id STRING, balance_minor BIGINT, branch_id STRING, "
               "channel STRING, collateral_id STRING, currency STRING, customer_masked STRING, "
               "dpd BIGINT, eir_bps BIGINT, ifrs9_stage BIGINT, instrument_id STRING, ltv DOUBLE, "
               "prd_id STRING, risk_grade STRING, run_id STRING, segment STRING, "
               "source_system STRING, src_row_id STRING, stg_id STRING, valid_from STRING, "
               "valid_to STRING")
inst_df = spark.createDataFrame(inst_rows, inst_schema)
inst_df.write.mode("append").saveAsTable(f"{REG}.fact_instrument")
print("instruments added:", len(inst_rows))

# COMMAND ----------

# Postings. One journal per declared event, period and segment pair: enough to
# exercise every declared event without inventing volume.
next_je = spark.sql(f"SELECT coalesce(max(journal_entry_id), 0) FROM {R2R}.journal_entry").collect()[0][0]
next_line = spark.sql(f"SELECT coalesce(max(journal_entry_line_id), 0) FROM {R2R}.journal_entry_line").collect()[0][0]

je_rows, line_rows = [], []
n = 0
for d in declared:
    prd_id, arc_id = d["prd_id"], d["arc_id"]
    rule = rules[arc_id]
    source, _, segments = EXTENDED[prd_id]
    dr_acc, cr_acc = rule["debit_account"], rule["credit_account"]
    if not dr_acc or not cr_acc:
        continue
    for segment in segments:
        for period in PERIODS:
            n += 1
            amount = round(random.uniform(25_000, 300_000), 2)
            next_je += 1
            je_rows.append((
                next_je, periods[period], entity_id, f"JRN-EXT-{n:05d}", "EXTENDED", arc_id,
                f"{rule['accounting_event']} - {prd_id} - {segment}", period_end[period],
                period_end[period], "CAD", amount, amount, "POSTED", "APPROVED",
                RUN_ID, source, f"EXT-{prd_id}-{arc_id}-{period}-{segment}",
                False, False, False,
            ))
            for line_no, (acc, debit, credit) in enumerate(
                    [(dr_acc, amount, 0.0), (cr_acc, 0.0, amount)], start=1):
                if acc not in chart:
                    raise RuntimeError(f"account {acc} on rule {arc_id} is not in the chart")
                next_line += 1
                line_rows.append((
                    next_line, next_je, line_no, gl.get(acc), periods[period], cc, pc, acc,
                    debit, credit, "CAD", segment, prd_id, None, None, None, None,
                    source, "ext", period_end[period], "POSTED",
                ))

je_schema = """journal_entry_id BIGINT, accounting_period_id BIGINT, legal_entity_id BIGINT,
  journal_number STRING, journal_source STRING, journal_category STRING, journal_entry_description STRING,
  accounting_date DATE, posting_date DATE, functional_currency_code STRING,
  functional_total_debit_amount DOUBLE, functional_total_credit_amount DOUBLE, posting_status STRING,
  approval_status STRING, batch_name STRING, subledger_source_system STRING,
  subledger_transaction_reference STRING, intercompany_indicator BOOLEAN,
  reversal_indicator BOOLEAN, statistical_indicator BOOLEAN"""
line_schema = """journal_entry_line_id BIGINT, journal_entry_id BIGINT, line_number INT,
  gl_account_id BIGINT, accounting_period_id BIGINT, cost_center_id BIGINT, profit_center_id BIGINT,
  account_code STRING, debit_amount DOUBLE, credit_amount DOUBLE, functional_currency_code STRING,
  business_segment_code STRING, product_code STRING, geography_code STRING, project_code STRING,
  intercompany_entity_code STRING, tax_code STRING, source_system_code STRING, subledger_type STRING,
  posting_date DATE, posting_status STRING"""

spark.createDataFrame(je_rows, je_schema).write.mode("append").saveAsTable(f"{R2R}.journal_entry")
spark.createDataFrame(line_rows, line_schema).write.mode("append").saveAsTable(f"{R2R}.journal_entry_line")
print("journals posted:", len(je_rows), "| lines:", len(line_rows))

# COMMAND ----------

# The ledger and the trial balance must be the same object. Same rebuild as 07.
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


gate("every extended journal balances",
     f"""SELECT count(*) FROM (
           SELECT journal_entry_id FROM {R2R}.journal_entry_line
           GROUP BY 1
           HAVING abs(sum(coalesce(debit_amount,0)) - sum(coalesce(credit_amount,0))) > 0.01)""",
     "zero")
gate("every extended line carries a product and a segment",
     f"""SELECT count(*) FROM {R2R}.journal_entry_line
         WHERE subledger_type = 'ext'
           AND (product_code IS NULL OR business_segment_code IS NULL)""", "zero")
gate("every extended line resolves to a chart of accounts entry",
     f"""SELECT count(*) FROM {R2R}.journal_entry_line l
         LEFT ANTI JOIN {R2R}.chart_of_accounts c ON c.account_code = l.account_code
         WHERE l.subledger_type = 'ext'""", "zero")
gate("every extended journal maps to a FIM line",
     f"""SELECT count(*) FROM {R2R}.journal_entry j
         LEFT ANTI JOIN {REG}.arc_posting_rule p ON p.arc_id = j.journal_category
         WHERE j.journal_source = 'EXTENDED'""", "zero")
gate("every extended journal uses an event declared for its product",
     f"""SELECT count(*) FROM {R2R}.journal_entry j
         JOIN {R2R}.journal_entry_line l ON l.journal_entry_id = j.journal_entry_id
         LEFT ANTI JOIN {REG}.map_product_to_arc m
           ON m.prd_id = l.product_code AND m.arc_id = j.journal_category
         WHERE j.journal_source = 'EXTENDED'""", "zero")
gate("no journal number is used twice",
     f"""SELECT count(*) FROM (SELECT journal_number FROM {R2R}.journal_entry
         GROUP BY 1 HAVING count(*) > 1)""", "zero")
gate("each extended product now carries an instrument book",
     f"""SELECT count(*) FROM (SELECT prd_id FROM {REG}.fact_instrument
         WHERE run_id = '{RUN_ID}' GROUP BY 1)""", len(EXTENDED))
gate("the trial balance matches the journal lines",
     f"""SELECT abs(
           (SELECT coalesce(sum(debit_amount), 0) FROM {R2R}.journal_entry_line)
         - (SELECT coalesce(sum(period_debit_activity), 0) FROM {R2R}.trial_balance))""", 0)
gate("the ledger still balances in total",
     f"""SELECT abs(
           (SELECT coalesce(sum(debit_amount), 0) FROM {R2R}.journal_entry_line)
         - (SELECT coalesce(sum(credit_amount), 0) FROM {R2R}.journal_entry_line))""", 0)

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {REG}.ops_extend_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{REG}.ops_extend_gate_results")
display(results)

failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} extend gates failed: {failed}")

# COMMAND ----------

summary = spark.sql(f"""
  SELECT count(DISTINCT product_code) products, count(DISTINCT journal_entry_id) journals,
         count(*) lines, round(sum(debit_amount), 0) dr
  FROM {R2R}.journal_entry_line WHERE subledger_type = 'ext'""").collect()[0].asDict()
print("extended book PASSED -", len(gates), "gates", {k: str(v) for k, v in summary.items()})
dbutils.notebook.exit(json.dumps({"schema": REG, "gates": len(gates),
                                  "summary": {k: str(v) for k, v in summary.items()}}))
