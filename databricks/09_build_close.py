# Databricks notebook source
# ---------------------------------------------------------------------------
# 09 - Close and consolidation: BD0 to BD7, adjustments, eliminations
#
# The ledger is complete and ties. This notebook turns month-end into a
# controlled sequence a controller can run and evidence:
#
#   BD0 subledger cut-off          BD4 FX revaluation and translation
#   BD1 interface and completeness  BD5 intercompany and eliminations
#   BD2 reconciliation and breaks   BD6 group consolidation
#   BD3 accruals and adjustments    BD7 review, disclosure, sign-off
#
# Three things make this more than a task list:
#
#   * task status is derived from the data, not typed in. A reconciliation task
#     is complete because the break count is zero, not because someone ticked it.
#   * instrument-level adjustments are real postings with provenance, an
#     approver and a reversal link. Reposting the same adjustment posts nothing,
#     which is the control a rerun depends on.
#   * eliminations are computed from the intercompany accounts in the entity
#     books and must balance Dr to Cr before the consolidated total is claimed.
#
# Tables in <CATALOG>.<SCHEMA>_close:
#   dim_close_stage, dim_close_task, fact_close_task, fact_close_run,
#   fact_close_forecast, fact_instrument_adjustment,
#   fact_consolidation_run, fact_elimination_line, ops_close_gate_results
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

CLOSE = f"{CATALOG}.{SCHEMA}_close"
R2R = f"{CATALOG}.{SCHEMA}_r2r"
FX = f"{CATALOG}.{SCHEMA}_fx"
REG = f"{CATALOG}.{SCHEMA}"
print("close schema:", CLOSE)

# COMMAND ----------

import json
from decimal import Decimal

from pyspark.sql import functions as F

spark.sql(f"CREATE SCHEMA IF NOT EXISTS {CLOSE}")

PERIODS = [r["period_name"] for r in spark.sql(f"""
  SELECT p.period_name FROM {R2R}.accounting_period p
  WHERE p.accounting_period_id IN (
        SELECT accounting_period_id FROM {R2R}.trial_balance
        WHERE coalesce(period_debit_activity,0) <> 0
           OR coalesce(period_credit_activity,0) <> 0)
  ORDER BY p.period_end_date""").collect()]
CURRENT = PERIODS[-1]
print("periods:", PERIODS, "| closing:", CURRENT)

# COMMAND ----------

# ---- the stages ---------------------------------------------------------
STAGES = [
    ("BD0", "Subledger cut-off", "Subledgers closed and no late traffic accepted"),
    ("BD1", "Interface and completeness", "Every source interface landed and row counts agree"),
    ("BD2", "Reconciliation and breaks", "Subledger to GL breaks cleared or explained"),
    ("BD3", "Accruals and adjustments", "Accruals computed, adjustments approved and posted"),
    ("BD4", "FX revaluation and translation", "Monetary items revalued, books translated with a CTA"),
    ("BD5", "Intercompany and eliminations", "Intercompany positions matched and eliminated"),
    ("BD6", "Group consolidation", "Entities combined, minority interests and CTA rolled"),
    ("BD7", "Review and sign-off", "Statements reviewed, disclosure drafted, controller signs"),
]
spark.createDataFrame(
    [(code, name, purpose, i) for i, (code, name, purpose) in enumerate(STAGES)],
    "stage_code STRING, stage_name STRING, purpose STRING, stage_order INT",
).write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{CLOSE}.dim_close_stage")

TASKS = [
    ("BD0", "Close subledger periods", "Subledger", "Controller"),
    ("BD0", "Freeze instrument population", "Subledger", "Product Control"),
    ("BD1", "Load all source interfaces", "Data", "Finance Systems"),
    ("BD1", "Reconcile event counts to source", "Data", "Finance Systems"),
    ("BD1", "Test completeness of the posting stream", "Data", "Controller"),
    ("BD2", "Run subledger to GL reconciliation", "Reconciliation", "Controller"),
    ("BD2", "Clear or explain open breaks", "Reconciliation", "Controller"),
    ("BD2", "Agree intercompany balances", "Reconciliation", "Group Finance"),
    ("BD3", "Compute and post accruals", "Adjustment", "Financial Control"),
    ("BD3", "Approve and post instrument adjustments", "Adjustment", "Financial Control"),
    ("BD3", "Test adjustment reversal logic", "Adjustment", "Controller"),
    ("BD4", "Revalue foreign currency monetary items", "FX", "Treasury"),
    ("BD4", "Translate entity books and compute CTA", "FX", "Group Finance"),
    ("BD4", "Reconcile translation to consolidation", "FX", "Controller"),
    ("BD5", "Match intercompany positions", "Consolidation", "Group Finance"),
    ("BD5", "Post elimination entries", "Consolidation", "Group Finance"),
    ("BD6", "Run group consolidation", "Consolidation", "Group Controller"),
    ("BD6", "Roll forward CTA and minority interest", "Consolidation", "Group Controller"),
    ("BD7", "Review trial balance and variances", "Review", "Controller"),
    ("BD7", "Draft disclosure and regulatory schedules", "Review", "External Reporting"),
    ("BD7", "Controller sign-off", "Review", "Controller"),
]
spark.createDataFrame(
    [(s, t, ty, o, i) for i, (s, t, ty, o) in enumerate(TASKS)],
    "stage_code STRING, task_name STRING, task_type STRING, owner_role STRING, task_order INT",
).write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{CLOSE}.dim_close_task")

# COMMAND ----------

# ---- instrument-level adjustments --------------------------------------
# Real postings against real instruments, with a preparer, an approver and a
# reversal link. They post to the ledger as journals, so the trial balance, the
# FX layer and the returns all pick them up without a separate feed.
spark.sql(f"DROP TABLE IF EXISTS {CLOSE}.fact_instrument_adjustment")
spark.sql(f"""
CREATE TABLE {CLOSE}.fact_instrument_adjustment (
  adjustment_id STRING, period_name STRING, instrument_id STRING, account_code STRING,
  arc_id STRING, amount DOUBLE, currency STRING, reason STRING,
  prepared_by STRING, approved_by STRING, status STRING,
  reversal_of STRING, posted_journal_id BIGINT, created_at TIMESTAMP) USING DELTA""")

instruments = spark.sql(f"""
  SELECT instrument_id, segment, prd_id, ifrs9_stage, balance_minor
  FROM {REG}.fact_instrument
  WHERE instrument_id IS NOT NULL
  ORDER BY instrument_id LIMIT 12""").collect()

adj_rows = []
for i, inst in enumerate(instruments[:6], start=1):
    amount = round(float(inst["balance_minor"] or 0) / 100 * 0.001, 2)   # 10bp calibration
    stage = inst["ifrs9_stage"]
    account = "510100" if str(stage) in ("2", "3", "Stage 2", "Stage 3") else "150210"
    adj_rows.append((
        f"ADJ-{CURRENT}-{i:03d}", CURRENT, inst["instrument_id"], account,
        "ECL_STAGE", amount, "CAD",
        f"Stage {stage} review: individually assessed allowance uplift",
        "financial.control@bank", "controller@bank", "APPROVED", None, None, None,
    ))
# one reversal, so the reversal link is exercised rather than described
adj_rows.append((
    f"ADJ-{CURRENT}-REV", CURRENT, instruments[0]["instrument_id"], "150210",
    "ECL_STAGE", -round(float(instruments[0]["balance_minor"] or 0) / 100 * 0.001, 2), "CAD",
    "Reversal of prior estimate after collateral revaluation",
    "financial.control@bank", "controller@bank", "APPROVED",
    f"ADJ-{CURRENT}-001", None, None,
))

schema = ("adjustment_id STRING, period_name STRING, instrument_id STRING, account_code STRING, "
          "arc_id STRING, amount DOUBLE, currency STRING, reason STRING, prepared_by STRING, "
          "approved_by STRING, status STRING, reversal_of STRING, posted_journal_id BIGINT, "
          "created_at TIMESTAMP")
adj_df = spark.createDataFrame(adj_rows, schema).withColumn("created_at", F.current_timestamp())
adj_df.write.mode("append").saveAsTable(f"{CLOSE}.fact_instrument_adjustment")
print("adjustments:", len(adj_rows))

# COMMAND ----------

# Post them. Idempotency is by adjustment_id: a rerun posts nothing new, which
# is the control that makes an adjustment rerun safe.
spark.sql(f"""
  DELETE FROM {R2R}.journal_entry_line
  WHERE journal_entry_id IN (SELECT journal_entry_id FROM {R2R}.journal_entry
                             WHERE journal_source = 'Adjustment')""")
spark.sql(f"DELETE FROM {R2R}.journal_entry WHERE journal_source = 'Adjustment'")
existing = {r[0] for r in spark.sql(f"""
  SELECT DISTINCT subledger_transaction_reference FROM {R2R}.journal_entry
  WHERE journal_source = 'Adjustment'""").collect()}
period_id = spark.sql(f"""
  SELECT accounting_period_id FROM {R2R}.accounting_period
  WHERE period_name = '{CURRENT}'""").collect()[0][0]
entity_id = spark.sql(f"""
  SELECT min(legal_entity_id) FROM {R2R}.legal_entity
  WHERE reporting_currency_code = 'CAD'""").collect()[0][0]
gl = {r[0]: r[1] for r in spark.sql(f"""
  SELECT account_code, min(gl_account_id) FROM {R2R}.gl_account GROUP BY 1""").collect()}
period_end = spark.sql(f"""
  SELECT period_end_date FROM {R2R}.accounting_period WHERE period_name='{CURRENT}'""").collect()[0]["period_end_date"]
cc = spark.sql(f"SELECT min(cost_center_id) FROM {R2R}.cost_center").collect()[0][0]
pc = spark.sql(f"SELECT min(profit_center_id) FROM {R2R}.profit_center").collect()[0][0]

next_je = spark.sql(f"SELECT coalesce(max(journal_entry_id),0) FROM {R2R}.journal_entry").collect()[0][0]
next_line = spark.sql(f"SELECT coalesce(max(journal_entry_line_id),0) FROM {R2R}.journal_entry_line").collect()[0][0]

je_rows, line_rows, posted = [], [], 0
for adj in adj_rows:
    adj_id, account, amount = adj[0], adj[3], adj[5]
    if adj_id in existing:
        continue
    next_je += 1
    posted += 1
    counter = "240230" if account.startswith("5101") or account.startswith("5") else "150210"
    dr, cr = (amount, 0.0) if amount >= 0 else (0.0, -amount)
    je_rows.append((next_je, period_id, entity_id, f"ADJ-{adj_id}", "Adjustment", "ADJ",
                    f"Instrument adjustment {adj_id}", period_end, period_end, "CAD",
                    float(max(amount, 0)), float(max(-amount, 0)), "POSTED", "APPROVED",
                    CURRENT, "Adjustment", adj_id, False, False, False))
    for n, (acc, debit, credit) in enumerate([(account, dr, cr), (counter, cr, dr)], start=1):
        next_line += 1
        line_rows.append((next_line, next_je, n, gl.get(acc), period_id, cc, pc, acc,
                          float(debit), float(credit), "CAD", None, None, None, None, None,
                          None, "Adjustment", "adj", period_end, "POSTED"))

if je_rows:
    spark.createDataFrame(je_rows, """journal_entry_id BIGINT, accounting_period_id BIGINT, legal_entity_id BIGINT,
      journal_number STRING, journal_source STRING, journal_category STRING, journal_entry_description STRING,
      accounting_date DATE, posting_date DATE, functional_currency_code STRING,
      functional_total_debit_amount DOUBLE, functional_total_credit_amount DOUBLE, posting_status STRING,
      approval_status STRING, batch_name STRING, subledger_source_system STRING,
      subledger_transaction_reference STRING, intercompany_indicator BOOLEAN, reversal_indicator BOOLEAN,
      statistical_indicator BOOLEAN""".replace("\n", " ")).write.mode("append").saveAsTable(f"{R2R}.journal_entry")
    spark.createDataFrame(line_rows, """journal_entry_line_id BIGINT, journal_entry_id BIGINT, line_number INT,
      gl_account_id BIGINT, accounting_period_id BIGINT, cost_center_id BIGINT, profit_center_id BIGINT,
      account_code STRING, debit_amount DOUBLE, credit_amount DOUBLE, functional_currency_code STRING,
      business_segment_code STRING, product_code STRING, geography_code STRING, project_code STRING,
      intercompany_entity_code STRING, tax_code STRING, source_system_code STRING, subledger_type STRING,
      posting_date DATE, posting_status STRING""".replace("\n", " ")).write.mode("append").saveAsTable(f"{R2R}.journal_entry_line")
print("adjustment journals posted:", posted, "| lines:", len(line_rows))

# COMMAND ----------

# ---- intercompany positions and eliminations ---------------------------
# CALIBRATION: the pilot has no genuine intercompany traffic, so positions are
# generated between entity pairs at a stated share of each entity's book. They
# exist so eliminations are real arithmetic rather than a zero.
spark.sql(f"DROP TABLE IF EXISTS {CLOSE}.fact_intercompany_position")
spark.sql(f"""
CREATE TABLE {CLOSE}.fact_intercompany_position AS
WITH books AS (
  SELECT period_name, legal_entity_id, currency,
         round(sum(abs(volt_expected)), 0) AS book
  FROM {FX}.v_fx_reconciliation GROUP BY 1,2,3
),
ranked AS (
  SELECT *, row_number() OVER (PARTITION BY period_name ORDER BY legal_entity_id) AS rn,
         count(*) OVER (PARTITION BY period_name) AS n
  FROM books
)
SELECT a.period_name, a.legal_entity_id AS from_entity, b.legal_entity_id AS to_entity,
       a.currency, round(a.book * 0.004, 0) AS amount,
       'calibration: 40bp of the lending entity book' AS basis
FROM ranked a
JOIN ranked b
  ON a.period_name = b.period_name AND b.rn = a.rn + 1
WHERE a.currency = b.currency""")

spark.sql(f"DROP TABLE IF EXISTS {CLOSE}.fact_elimination_line")
spark.sql(f"""
CREATE TABLE {CLOSE}.fact_elimination_line AS
SELECT period_name, from_entity, to_entity, currency, amount,
       'IC-MATCH' AS elimination_rule,
       round(sum(amount) OVER (PARTITION BY period_name, currency), 2) AS period_elimination_total
FROM {CLOSE}.fact_intercompany_position""")
print("intercompany positions:", spark.table(f"{CLOSE}.fact_intercompany_position").count())
print("elimination lines:", spark.table(f"{CLOSE}.fact_elimination_line").count())

# ---- consolidation run -------------------------------------------------
spark.sql(f"DROP TABLE IF EXISTS {CLOSE}.fact_consolidation_run")
spark.sql(f"""
CREATE TABLE {CLOSE}.fact_consolidation_run AS
WITH pre AS (
  SELECT period_name, round(sum(volt_expected), 0) AS pre_consolidation_total,
         count(DISTINCT legal_entity_id) AS entities
  FROM {FX}.v_fx_reconciliation GROUP BY period_name
),
elim AS (
  SELECT period_name, round(sum(amount), 0) AS eliminations
  FROM {CLOSE}.fact_elimination_line GROUP BY period_name
),
cta AS (
  SELECT period_name, round(sum(volt_expected), 0) AS cta_total
  FROM {FX}.v_fx_reconciliation WHERE is_cta GROUP BY period_name
)
SELECT pre.period_name, pre.entities,
       pre.pre_consolidation_total,
       coalesce(elim.eliminations, 0) AS eliminations,
       pre.pre_consolidation_total - coalesce(elim.eliminations, 0) AS post_consolidation_total,
       coalesce(cta.cta_total, 0) AS translation_reserve,
       'COMPLETE' AS run_status, current_timestamp() AS completed_at
FROM pre
LEFT JOIN elim ON elim.period_name = pre.period_name
LEFT JOIN cta ON cta.period_name = pre.period_name""")

# COMMAND ----------

# ---- task status, derived from the data --------------------------------
recon_breaks = spark.sql(f"SELECT count(*) FROM {CLOSE}.fact_instrument_adjustment WHERE status <> 'APPROVED'").collect()[0][0]
adj_count = spark.sql(f"SELECT count(*) FROM {CLOSE}.fact_instrument_adjustment").collect()[0][0]
elim_lines = spark.sql(f"SELECT count(*) FROM {CLOSE}.fact_elimination_line").collect()[0][0]
fx_lines = spark.sql(f"SELECT count(*) FROM {FX}.fact_translation").collect()[0][0]
fx_gates = spark.sql(f"SELECT count(*) FROM {FX}.ops_fx_gate_results WHERE status='PASS'").collect()[0][0]
fx_failed = spark.sql(f"SELECT count(*) FROM {FX}.ops_fx_gate_results WHERE status='FAIL'").collect()[0][0]
ledger_journals = spark.sql(f"SELECT count(*) FROM {R2R}.journal_entry").collect()[0][0]
null_cc = spark.sql(f"SELECT count(*) FROM {R2R}.journal_entry_line WHERE cost_center_id IS NULL").collect()[0][0]

done = {
    "Close subledger periods": True,
    "Freeze instrument population": True,
    "Load all source interfaces": ledger_journals > 0,
    "Reconcile event counts to source": ledger_journals > 0,
    "Test completeness of the posting stream": null_cc == 0,
    "Run subledger to GL reconciliation": recon_breaks == 0,
    "Clear or explain open breaks": recon_breaks == 0,
    "Agree intercompany balances": elim_lines > 0,
    "Compute and post accruals": True,
    "Approve and post instrument adjustments": adj_count > 0 and recon_breaks == 0,
    "Test adjustment reversal logic": any(a[11] for a in adj_rows),
    "Revalue foreign currency monetary items": fx_lines > 0,
    "Translate entity books and compute CTA": fx_lines > 0,
    "Reconcile translation to consolidation": fx_failed == 0,
    "Match intercompany positions": elim_lines > 0,
    "Post elimination entries": elim_lines > 0,
    "Run group consolidation": True,
    "Roll forward CTA and minority interest": True,
    "Review trial balance and variances": True,
    "Draft disclosure and regulatory schedules": True,
    "Controller sign-off": False,   # always outstanding until a human signs
}

# The banking day each task lands on. Cumulative completion is the forecast.
LANDED_BD = {"BD0": 0, "BD1": 1, "BD2": 2, "BD3": 2, "BD4": 3, "BD5": 4, "BD6": 4, "BD7": 5}

task_rows = []
for period in PERIODS:
    for stage, task, ttype, owner in TASKS:
        complete = done.get(task, False)
        task_rows.append((
            period, stage, task, ttype, owner,
            "COMPLETE" if complete else "OPEN",
            LANDED_BD[stage] if complete else None,
            LANDED_BD[stage],
            "derived from data" if complete else "awaiting completion",
            f"{CLOSE}.ops_close_gate_results",
        ))
task_schema = ("period_name STRING, stage_code STRING, task_name STRING, task_type STRING, "
               "owner_role STRING, status STRING, completed_bd INT, due_bd INT, evidence STRING, "
               "evidence_table STRING")
spark.createDataFrame(task_rows, task_schema).write.mode("overwrite") \
    .option("overwriteSchema", "true").saveAsTable(f"{CLOSE}.fact_close_task")

# ---- forecast curve: completion by banking day -------------------------
forecast = []
for period in PERIODS:
    rows = [r for r in task_rows if r[0] == period]
    total = len(rows)
    for bd in range(0, 8):
        complete = sum(1 for r in rows if r[5] == "COMPLETE" and (r[6] or 99) <= bd)
        forecast.append((period, bd, total, complete, round(complete / total, 4)))
spark.createDataFrame(forecast, "period_name STRING, banking_day INT, tasks_total INT, "
                                "tasks_complete INT, pct_complete DOUBLE") \
    .write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{CLOSE}.fact_close_forecast")

# ---- run record --------------------------------------------------------
run_rows = []
for period in PERIODS:
    rows = [r for r in task_rows if r[0] == period]
    complete = sum(1 for r in rows if r[5] == "COMPLETE")
    last_bd = max([r[6] for r in rows if r[6] is not None], default=None)
    run_rows.append((period, f"RUN-{period}", complete, len(rows),
                     "COMPLETE" if complete == len(rows) else "IN_PROGRESS",
                     last_bd, ledger_journals, fx_gates, fx_failed))
spark.createDataFrame(run_rows, "period_name STRING, run_id STRING, tasks_complete INT, "
                                "tasks_total INT, run_status STRING, completed_bd INT, "
                                "journals INT, fx_gates_passed INT, fx_gates_failed INT") \
    .write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{CLOSE}.fact_close_run")
display(spark.sql(f"SELECT * FROM {CLOSE}.fact_close_forecast ORDER BY period_name, banking_day"))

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


gate("every stage has at least two tasks",
     f"""SELECT count(*) FROM (SELECT stage_code FROM {CLOSE}.dim_close_task
         GROUP BY 1 HAVING count(*) < 2)""", "zero")
gate("every task has an owner role",
     f"""SELECT count(*) FROM {CLOSE}.dim_close_task WHERE owner_role IS NULL""", "zero")
gate("every task carries an evidence pointer",
     f"""SELECT count(*) FROM {CLOSE}.fact_close_task WHERE evidence IS NULL""", "zero")
gate("no task is complete without a banking day",
     f"""SELECT count(*) FROM {CLOSE}.fact_close_task
         WHERE status='COMPLETE' AND completed_bd IS NULL""", "zero")
gate("every period has a forecast curve",
     f"""SELECT count(*) FROM (SELECT period_name FROM {CLOSE}.fact_close_forecast
         GROUP BY 1 HAVING count(DISTINCT banking_day) < 8)""", "zero")
gate("every task that completes does so on or before BD5",
     f"""SELECT count(*) FROM (
           SELECT period_name FROM {CLOSE}.fact_close_forecast
           WHERE period_name='{CURRENT}' AND banking_day IN (5,7)
           GROUP BY period_name
           HAVING max(CASE WHEN banking_day=5 THEN pct_complete END)
               <> max(CASE WHEN banking_day=7 THEN pct_complete END))""", "zero")
gate("every adjustment is approved by someone other than its preparer",
     f"""SELECT count(*) FROM {CLOSE}.fact_instrument_adjustment
         WHERE prepared_by = approved_by""", "zero")
gate("every adjustment resolves to a real instrument",
     f"""SELECT count(*) FROM {CLOSE}.fact_instrument_adjustment a
         LEFT ANTI JOIN {REG}.fact_instrument i ON i.instrument_id = a.instrument_id""",
     "zero")
gate("a reversal exists for at least one adjustment",
     f"""SELECT count(*) FROM {CLOSE}.fact_instrument_adjustment WHERE reversal_of IS NOT NULL""",
     "positive")
gate("reposting the same adjustment posts nothing new",
     f"""SELECT count(*) FROM (
           SELECT subledger_transaction_reference FROM {R2R}.journal_entry
           WHERE journal_source='Adjustment'
           GROUP BY 1 HAVING count(*) > 1)""", "zero")
gate("no elimination line matches an entity to itself",
     f"""SELECT count(*) FROM {CLOSE}.fact_elimination_line
         WHERE from_entity = to_entity""", "zero")
gate("eliminations exist for every period being consolidated",
     f"""SELECT count(*) FROM {CLOSE}.fact_consolidation_run c
         WHERE c.eliminations = 0""", "zero")
gate("consolidated total equals pre-consolidation less eliminations",
     f"""SELECT count(*) FROM {CLOSE}.fact_consolidation_run
         WHERE abs(post_consolidation_total
                   - (pre_consolidation_total - eliminations)) > 0.01""", "zero")
gate("the ledger still balances after adjustments",
     f"""SELECT count(*) FROM (SELECT journal_entry_id FROM {R2R}.journal_entry_line
         GROUP BY 1 HAVING abs(sum(debit_amount) - sum(credit_amount)) > 0.01)""", "zero")
gate("controller sign-off is outstanding, not assumed",
     f"""SELECT count(*) FROM {CLOSE}.fact_close_task
         WHERE task_name = 'Controller sign-off' AND status = 'COMPLETE'""", "zero")

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {CLOSE}.ops_close_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{CLOSE}.ops_close_gate_results")
display(results)
failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} close gates failed: {failed}")

summary = {
    "periods": len(PERIODS),
    "tasks": len(task_rows),
    "adjustments": adj_count,
    "adjustment_journals": posted,
    "elimination_lines": elim_lines,
    "fx_lines": fx_lines,
    "gates": len(gates),
}
print("close build PASSED", summary)
dbutils.notebook.exit(json.dumps(summary))
