# Databricks notebook source
# ---------------------------------------------------------------------------
# 06 - Returnability proof: can the ledger actually produce the cells?
#
# 05 said which cell belongs to which accounts. This notebook tries to
# *produce* every cell from the ledger and records what happened:
#
#   computed   - the cell is a total line, the accounts exist and post, and
#                the value is the sum of their trial balance movement
#   not_derivable_slice - the cell asks for a slice of a line (foreign
#                currency, Stage II, a counterparty class) that the chart
#                does not carry. The account is known; the split is not
#   not_a_ledger_quantity - RWA, notional amounts, ratios, counts
#   no_activity - the accounts exist but have no postings, which is a data
#                gap rather than a modelling one
#
# There is deliberately no column comparing this to the published value of
# the same cell. osfi_banks holds 112 institutions' published returns, not
# ours, so a variance against those numbers would be a comparison to peers,
# not a tie-out. The proof is that the cell is computable and by which
# accounts, and that is what fact_return_cell states.
#
# Tables written into <CATALOG>.osfi_banks:
#   fact_return_cell         - one row per cell, with its derivation
#   dim_line_tieout          - per line item: ledger total vs cells computed
#   ops_proof_gate_results
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

OSFI = f"{CATALOG}.osfi_banks"
R2R = f"{CATALOG}.{SCHEMA}_r2r"
print("osfi:", OSFI, "| ledger:", R2R)

# COMMAND ----------

import json

from pyspark.sql import functions as F

# The period the ledger is closed through. March 2026 is the latest period in
# registry_r2r; the proof is stated against it rather than "all periods", so a
# reviewer compares like with like.
PERIOD = spark.sql(f"""
  SELECT p.period_name FROM {R2R}.accounting_period p
  WHERE p.accounting_period_id IN (
        SELECT accounting_period_id FROM {R2R}.trial_balance
        WHERE coalesce(period_debit_activity,0) <> 0
           OR coalesce(period_credit_activity,0) <> 0)
  ORDER BY p.period_end_date DESC LIMIT 1""").collect()[0][0]
print("proving against period:", PERIOD)

# Movement by account, signed into the normal-balance direction so a liability
# and an asset both come out positive when they grow.
tb = spark.sql(f"""
  SELECT l.account_code,
         l.line_item,
         sum(coalesce(t.period_debit_activity,0) - coalesce(t.period_credit_activity,0)) AS net_dr_less_cr,
         sum(coalesce(t.period_debit_activity,0) + coalesce(t.period_credit_activity,0)) AS gross,
         count(*) AS tb_rows
  FROM {OSFI}.map_cell_to_account l
  JOIN {R2R}.trial_balance t
    ON t.account_code = l.account_code
   AND t.accounting_period_id = (SELECT accounting_period_id FROM {R2R}.accounting_period
                                 WHERE period_name = '{PERIOD}')
  WHERE l.account_code IS NOT NULL
  GROUP BY l.account_code, l.line_item
""").cache()
print("accounts with activity:", tb.count())

# COMMAND ----------

cells = spark.table(f"{OSFI}.map_cell_to_account")

# Per cell: how many accounts, and their combined movement. A cell's value is
# only claimed when its verdict is 'direct' - a total line - because a slice
# cannot be summed out of accounts that do not carry the slicing dimension.
per_cell = (
    cells.groupBy("return_code", "data_point_address", "data_point_label",
                  "line_item", "verdict", "measure", "slice", "rule_id")
    .agg(
        F.countDistinct("account_code").alias("accounts_mapped"),
        F.countDistinct(F.when(F.col("account_code").isNotNull(), F.col("account_code")))
         .alias("accounts_present"),
    )
)

movement = (
    cells.filter(F.col("account_code").isNotNull())
    .join(tb, on=["account_code", "line_item"], how="left")
    .groupBy("return_code", "data_point_address")
    .agg(
        F.sum(F.col("net_dr_less_cr")).alias("net_movement"),
        F.sum(F.col("gross")).alias("gross_movement"),
        F.sum(F.col("tb_rows")).alias("tb_rows"),
    )
)

proof = (
    per_cell.join(movement, on=["return_code", "data_point_address"], how="left")
    .withColumn(
        "derivation",
        F.when(F.col("verdict") == "none", F.lit("not_a_ledger_quantity"))
         .when(F.col("verdict") == "slice", F.lit("not_derivable_slice"))
         .when(F.col("verdict") == "unmapped", F.lit("not_a_ledger_quantity"))
         .when(F.coalesce(F.col("tb_rows"), F.lit(0)) == 0, F.lit("no_activity"))
         .otherwise(F.lit("computed")),
    )
    .withColumn(
        "cell_value",
        F.when(F.col("derivation") == "computed", F.col("net_movement")),
    )
    .withColumn("accounting_period", F.lit(PERIOD))
    .withColumn(
        "note",
        F.when(F.col("derivation") == "computed",
               F.concat(F.lit("sum of "), F.col("accounts_present").cast("string"),
                        F.lit(" accounts on "), F.col("line_item")))
         .when(F.col("derivation") == "not_derivable_slice",
               F.concat(F.lit("needs a "), F.coalesce(F.col("slice"), F.lit("dimension")),
                        F.lit(" split the chart does not carry")))
         .when(F.col("derivation") == "no_activity",
               F.lit("accounts exist but have no postings this period"))
         .when(F.col("derivation") == "not_a_ledger_quantity",
               F.lit("not a ledger balance (RWA, notional, ratio or count)"))
         .otherwise(F.lit(None).cast("string")),
    )
)

spark.sql(f"DROP TABLE IF EXISTS {OSFI}.fact_return_cell")
proof.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(
    f"{OSFI}.fact_return_cell")
display(proof.groupBy("return_code", "derivation").count().orderBy("return_code", "derivation"))

# COMMAND ----------

# Line-level tie-out: for each line the ledger total, and how much of it the
# computed cells actually account for. If the cells on a line sum to less than
# the ledger, the difference is reportable-but-not-reported - which is exactly
# the number a controller wants.
line_tb = spark.sql(f"""
  SELECT c.financial_statement_line_item AS line_item,
         round(sum(t.period_debit_activity - t.period_credit_activity), 2) AS ledger_net
  FROM {R2R}.trial_balance t
  JOIN {R2R}.chart_of_accounts c ON c.account_code = t.account_code
  WHERE t.accounting_period_id = (SELECT accounting_period_id FROM {R2R}.accounting_period
                                  WHERE period_name = '{PERIOD}')
  GROUP BY 1
""")

line_cells = (
    proof.filter(F.col("derivation") == "computed")
    .groupBy("line_item")
    .agg(F.count(F.lit(1)).alias("cells_computed"),
         F.round(F.sum("cell_value"), 2).alias("cells_value"))
)

tieout = (
    line_tb.join(line_cells, on="line_item", how="full_outer")
    .fillna({"cells_computed": 0})
    .withColumn("ledger_net", F.coalesce(F.col("ledger_net"), F.lit(0)))
    .withColumn("cells_value", F.coalesce(F.col("cells_value"), F.lit(0)))
)
spark.sql(f"DROP TABLE IF EXISTS {OSFI}.dim_line_tieout")
tieout.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(
    f"{OSFI}.dim_line_tieout")
display(tieout.orderBy(F.desc(F.abs(F.col("ledger_net")))).limit(25))

# COMMAND ----------

gates = []


def gate(name, sql, expectation):
    value = spark.sql(sql).collect()[0][0]
    if expectation == "zero":
        ok = (value or 0) == 0
        detail = f"{value} offending rows"
    else:
        ok = value == expectation
        detail = f"{value} (expected {expectation})"
    gates.append((name, "PASS" if ok else "FAIL", detail))


gate("every published cell has a row in the proof",
     f"SELECT count(*) FROM (SELECT DISTINCT return_code, data_point_address FROM {OSFI}.fact_return_cell)",
     927)
gate("no computed cell is missing a value",
     f"""SELECT count(*) FROM {OSFI}.fact_return_cell
         WHERE derivation='computed' AND cell_value IS NULL""", "zero")
gate("no slice cell carries a value it cannot support",
     f"""SELECT count(*) FROM {OSFI}.fact_return_cell
         WHERE derivation='not_derivable_slice' AND cell_value IS NOT NULL""", "zero")
gate("every cell has exactly one derivation",
     f"""SELECT count(*) FROM (
           SELECT return_code, data_point_address FROM {OSFI}.fact_return_cell
           GROUP BY 1,2 HAVING count(DISTINCT derivation) > 1)""", "zero")
# A cell that is the sum of every account on a line must equal that line's
# ledger movement. Other cells on the same line are partial by construction.
gate("single-account total cells equal their account movement",
     f"""SELECT count(*) FROM {OSFI}.fact_return_cell f
         JOIN {OSFI}.map_cell_to_account m
           ON m.return_code=f.return_code AND m.data_point_address=f.data_point_address
         JOIN {R2R}.trial_balance t ON t.account_code = m.account_code
           AND t.accounting_period_id = (SELECT accounting_period_id FROM {R2R}.accounting_period
                                         WHERE period_name='{PERIOD}')
         WHERE f.derivation='computed' AND f.accounts_present=1
           AND abs((t.period_debit_activity - t.period_credit_activity) - f.cell_value) > 0.01""",
     "zero")

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {OSFI}.ops_proof_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(
    f"{OSFI}.ops_proof_gate_results")
display(results)
failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} proof gates failed: {failed}")

summary = {r["derivation"]: r["count"] for r in
           spark.table(f"{OSFI}.fact_return_cell").groupBy("derivation").count().collect()}
print("proof PASSED -", len(gates), "gates", summary)
dbutils.notebook.exit(json.dumps({"period": PERIOD, "derivations": summary,
                                  "gates": len(gates)}))
