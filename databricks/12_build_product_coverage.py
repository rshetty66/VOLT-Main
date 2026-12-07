# Databricks notebook source
# ---------------------------------------------------------------------------
# 12 - Product coverage: which mastered products actually reach the ledger
#
# The product master declares 26 products, each with an event count and a
# mapping to the four source systems. The instrument book only instantiates
# some of them, so only those can post. That is a real scope boundary, not a
# defect to hide: this notebook states it per product, and gates the parts a
# control can prove.
#
# What it proves:
#   - every product in the master carries exactly one coverage status
#   - nothing is both instrumented and unposted (the silent hole)
#   - every posted product resolves through a rule to a FIM line
#   - product-coded journals reconcile to the ledger
#   - every uninstantiated product carries a written reason
#
# CALIBRATION: the instrument book covers 6 of 26 products. The coverage test,
# the classifications and the gates are real and run against live data.
#
# Tables in <CATALOG>.<SCHEMA>:
#   prd_coverage, v_product_coverage, ops_product_gate_results
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

REG = f"{CATALOG}.{SCHEMA}"
R2R = f"{CATALOG}.{SCHEMA}_r2r"
print("registry schema:", REG)

# COMMAND ----------

import json

from pyspark.sql import functions as F

spark.sql(f"CREATE SCHEMA IF NOT EXISTS {REG}")

# COMMAND ----------

# One row per mastered product. The book, the postings and the FIM footprint
# are all left-joined off the master so a product with nothing still appears.
spark.sql(f"DROP TABLE IF EXISTS {REG}.prd_coverage")
spark.sql(f"""
CREATE TABLE {REG}.prd_coverage AS
WITH postings AS (
  SELECT l.product_code AS prd_id,
         count(DISTINCT l.journal_entry_id) AS journals,
         count(*)                          AS lines,
         count(DISTINCT l.account_code)    AS accounts,
         count(DISTINCT l.business_segment_code) AS segments,
         round(sum(coalesce(l.debit_amount, 0)), 0) AS dr
  FROM {R2R}.journal_entry_line l
  WHERE l.product_code IS NOT NULL
  GROUP BY 1
),
fim AS (
  SELECT l.product_code AS prd_id,
         count(DISTINCT p.fpr_id)          AS fim_lines,
         count(DISTINCT f.l1)              AS domains
  FROM {R2R}.journal_entry_line l
  JOIN {R2R}.journal_entry j ON j.journal_entry_id = l.journal_entry_id
  JOIN {REG}.arc_posting_rule p ON p.arc_id = j.journal_category
  JOIN {REG}.fpr_finance_taxonomy f ON f.fpr_id = p.fpr_id
  WHERE l.product_code IS NOT NULL
  GROUP BY 1
),
book AS (
  SELECT prd_id,
         count(*)                              AS instruments,
         round(sum(balance_minor) / 100, 0)    AS instrument_balance
  FROM {REG}.fact_instrument
  GROUP BY 1
)
SELECT m.prd_id,
       m.product_group,
       m.line_of_business,
       m.default_bu,
       u.name AS business_unit_name,
       m.events AS events_declared,
       concat_ws(' / ',
         CASE WHEN m.temenos_transact     IS NOT NULL THEN 'Temenos' END,
         CASE WHEN m.sap_s_4hana_fpsl_tb  IS NOT NULL THEN 'SAP'     END,
         CASE WHEN m.tsys                 IS NOT NULL THEN 'TSYS'    END,
         CASE WHEN m.murex_mx_3           IS NOT NULL THEN 'Murex'   END
       ) AS sources_mapped,
       coalesce(b.instruments, 0)          AS instruments,
       coalesce(b.instrument_balance, 0)   AS instrument_balance,
       coalesce(p.journals, 0)             AS journals,
       coalesce(p.lines, 0)                AS lines,
       coalesce(p.accounts, 0)             AS accounts,
       coalesce(p.segments, 0)             AS segments,
       coalesce(p.dr, 0)                   AS dr,
       coalesce(f.fim_lines, 0)            AS fim_lines,
       coalesce(f.domains, 0)              AS domains,
       CASE
         WHEN coalesce(b.instruments, 0) > 0 AND coalesce(p.journals, 0) > 0 THEN 'POSTED'
         WHEN coalesce(b.instruments, 0) > 0 AND coalesce(p.journals, 0) = 0 THEN 'INSTRUMENTED_NOT_POSTED'
         WHEN coalesce(b.instruments, 0) = 0 AND coalesce(p.journals, 0) > 0 THEN 'POSTED_NO_BOOK'
         ELSE 'NO_INSTRUMENTS'
       END AS coverage_status,
       CASE
         WHEN coalesce(b.instruments, 0) > 0 AND coalesce(p.journals, 0) > 0
           THEN concat_ws(' · ',
                 cast(coalesce(b.instruments, 0) AS string) || ' instruments',
                 cast(coalesce(p.journals, 0) AS string) || ' journals',
                 cast(coalesce(f.fim_lines, 0) AS string) || ' FIM lines')
         WHEN coalesce(b.instruments, 0) > 0 AND coalesce(p.journals, 0) = 0
           THEN 'Instruments exist but nothing posted: a posting defect, not a scope choice'
         WHEN coalesce(b.instruments, 0) = 0 AND coalesce(p.journals, 0) > 0
           THEN 'Journals exist with no instrument: the book and the ledger disagree'
         ELSE concat_ws(' · ',
                 cast(m.events AS string) || ' events declared',
                 'source mapping: ' || coalesce(
                    concat_ws('/', CASE WHEN m.temenos_transact IS NOT NULL THEN 'Temenos' END,
                                    CASE WHEN m.sap_s_4hana_fpsl_tb IS NOT NULL THEN 'SAP' END,
                                    CASE WHEN m.tsys IS NOT NULL THEN 'TSYS' END,
                                    CASE WHEN m.murex_mx_3 IS NOT NULL THEN 'Murex' END), 'none'),
                 'no instruments, so no journal could exist')
       END AS coverage_note
FROM {REG}.prd_product_master m
LEFT JOIN (SELECT business_unit, name FROM {REG}.dim_business_unit) u
  ON u.business_unit = m.default_bu
LEFT JOIN postings p ON p.prd_id = m.prd_id
LEFT JOIN fim      f ON f.prd_id = m.prd_id
LEFT JOIN book     b ON b.prd_id = m.prd_id
""")

print("coverage rows:",
      spark.sql(f"SELECT count(*) FROM {REG}.prd_coverage").collect()[0][0])

# COMMAND ----------

# The boundary, stated once by line of business, so the UI does not have to.
spark.sql(f"DROP VIEW IF EXISTS {REG}.v_product_coverage")
spark.sql(f"""
CREATE VIEW {REG}.v_product_coverage AS
SELECT line_of_business,
       count(*)                                                  AS products,
       sum(CASE WHEN coverage_status = 'POSTED' THEN 1 ELSE 0 END) AS posted,
       sum(CASE WHEN coverage_status <> 'POSTED' THEN 1 ELSE 0 END) AS not_posted,
       sum(instruments)                                          AS instruments,
       sum(journals)                                             AS journals,
       sum(fim_lines)                                            AS fim_line_touches,
       round(sum(dr), 0)                                         AS dr
FROM {REG}.prd_coverage
GROUP BY 1 ORDER BY journals DESC, products DESC""")

display(spark.sql(f"""
  SELECT coverage_status, count(*) products, sum(instruments) instruments,
         sum(journals) journals, sum(fim_lines) fim_lines
  FROM {REG}.prd_coverage GROUP BY 1 ORDER BY 2 DESC"""))
display(spark.sql(f"SELECT * FROM {REG}.v_product_coverage"))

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


gate("every product in the master has a coverage row",
     f"""SELECT count(*) FROM {REG}.prd_product_master m
         LEFT ANTI JOIN {REG}.prd_coverage c ON c.prd_id = m.prd_id""", "zero")
gate("every coverage row carries a status",
     f"""SELECT count(*) FROM {REG}.prd_coverage
         WHERE coverage_status IS NULL OR coverage_status = ''""", "zero")
gate("no product is both instrumented and unposted",
     f"""SELECT count(*) FROM {REG}.prd_coverage
         WHERE coverage_status = 'INSTRUMENTED_NOT_POSTED'""", "zero")
gate("no product posts without an instrument",
     f"""SELECT count(*) FROM {REG}.prd_coverage
         WHERE coverage_status = 'POSTED_NO_BOOK'""", "zero")
gate("every posted product resolves to a FIM line",
     f"""SELECT count(*) FROM {REG}.prd_coverage
         WHERE journals > 0 AND fim_lines = 0""", "zero")
gate("no product posts that is missing from the master",
     f"""SELECT count(DISTINCT l.product_code) FROM {R2R}.journal_entry_line l
         LEFT ANTI JOIN {REG}.prd_product_master m ON m.prd_id = l.product_code
         WHERE l.product_code IS NOT NULL""", "zero")
gate("coverage journals reconcile to the ledger",
     f"""SELECT abs(
           (SELECT coalesce(sum(journals), 0) FROM {REG}.prd_coverage)
         - (SELECT count(*) FROM (SELECT DISTINCT journal_entry_id, product_code
            FROM {R2R}.journal_entry_line WHERE product_code IS NOT NULL)))""", 0)
gate("only the opening balance journal spans products",
     f"""SELECT count(*) FROM (
           SELECT l.journal_entry_id FROM {R2R}.journal_entry_line l
           JOIN {R2R}.journal_entry j ON j.journal_entry_id = l.journal_entry_id
           WHERE l.product_code IS NOT NULL
           GROUP BY 1, j.journal_category
           HAVING count(DISTINCT l.product_code) > 1 AND j.journal_category <> 'OPENING_BAL')""",
     "zero")
gate("every uninstantiated product states why",
     f"""SELECT count(*) FROM {REG}.prd_coverage
         WHERE coverage_status = 'NO_INSTRUMENTS'
           AND (coverage_note IS NULL OR coverage_note = '')""", "zero")

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {REG}.ops_product_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{REG}.ops_product_gate_results")
display(results)

failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} product gates failed: {failed}")

# COMMAND ----------

summary = spark.sql(f"""
  SELECT count(*) products,
         sum(CASE WHEN coverage_status = 'POSTED' THEN 1 ELSE 0 END) posted,
         sum(CASE WHEN coverage_status = 'NO_INSTRUMENTS' THEN 1 ELSE 0 END) uninstantiated,
         sum(instruments) instruments,
         sum(journals) journals,
         sum(fim_lines) fim_line_touches
  FROM {REG}.prd_coverage""").collect()[0].asDict()
print("product coverage PASSED -", len(gates), "gates", {k: str(v) for k, v in summary.items()})
dbutils.notebook.exit(json.dumps({"schema": REG, "gates": len(gates),
                                  "summary": {k: str(v) for k, v in summary.items()}}))
