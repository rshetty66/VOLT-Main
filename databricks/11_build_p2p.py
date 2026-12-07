# Databricks notebook source
# ---------------------------------------------------------------------------
# 11 - Procure to pay: the subledger the ERP keeps, not the one we replace
#
# The ownership boundary says AP stays in the ERP. So this does not pretend to
# be a payables system: it lands the P2P documents, runs the three-way match a
# controller cares about, and posts the AP journals into the same ledger the
# rest of the platform reads. If the ERP later sends its own postings, the match
# evidence and the gates are what this contributes.
#
# CALIBRATION: suppliers, orders, receipts and invoices are generated with a
# fixed seed and stated tolerances. The matching logic and the postings are real.
#
# Tables in <CATALOG>.<SCHEMA>_p2p:
#   dim_supplier, fact_purchase_order, fact_goods_receipt, fact_supplier_invoice,
#   fact_match_result, v_p2p_exceptions, ops_p2p_gate_results
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

P2P = f"{CATALOG}.{SCHEMA}_p2p"
R2R = f"{CATALOG}.{SCHEMA}_r2r"
REG = f"{CATALOG}.{SCHEMA}"
print("p2p schema:", P2P)

PRICE_TOLERANCE = 0.02      # 2% price variance accepted
QTY_TOLERANCE = 0        # receipts must match ordered quantity exactly

# COMMAND ----------

import json
import random

from pyspark.sql import functions as F

spark.sql(f"CREATE SCHEMA IF NOT EXISTS {P2P}")
random.seed(20260301)

SUPPLIERS = [
    ("SUP-001", "Northern Cloud Services", "Technology", "NET45"),
    ("SUP-002", "Torvald Facilities Group", "Facilities", "NET30"),
    ("SUP-003", "Kensington Legal LLP", "Professional services", "NET60"),
    ("SUP-004", "Maple Ridge Print Co", "Marketing", "NET30"),
    ("SUP-005", "Halden Data Analytics", "Technology", "NET45"),
    ("SUP-006", "SecureGuard Monitoring", "Security", "NET30"),
    ("SUP-007", "Lakeshore Utilities", "Facilities", "NET15"),
    ("SUP-008", "Brightwell Recruitment", "People", "NET30"),
]
EXPENSE_ACCOUNT = {
    "Technology": ("530130", "240110"),
    "Facilities": ("530100", "240110"),
    "Professional services": ("530150", "240110"),
    "Marketing": ("530160", "240110"),
    "Security": ("530270", "240110"),
    "People": ("530140", "240110"),
}

spark.createDataFrame(
    [(s[0], s[1], s[2], s[3], True) for s in SUPPLIERS],
    "supplier_id STRING, supplier_name STRING, category STRING, payment_terms STRING, active BOOLEAN",
).write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{P2P}.dim_supplier")

# COMMAND ----------

CURRENT = spark.sql(f"""
  SELECT p.period_name FROM {R2R}.accounting_period p
  WHERE p.accounting_period_id IN (
        SELECT accounting_period_id FROM {R2R}.trial_balance
        WHERE coalesce(period_debit_activity,0) <> 0
           OR coalesce(period_credit_activity,0) <> 0)
  ORDER BY p.period_end_date DESC LIMIT 1""").collect()[0][0]

po_rows, gr_rows, inv_rows = [], [], []
n = 0
for supplier in SUPPLIERS:
    for k in range(5):
        n += 1
        qty = random.choice([1, 2, 5, 10, 25])
        price = round(random.uniform(400, 24000), 2)
        po_rows.append((f"PO-{CURRENT}-{n:04d}", CURRENT, supplier[0], qty, price,
                        round(qty * price, 2), "CLOSED" if k % 3 else "OPEN"))
        received = qty if k % 7 else max(1, qty - 1)          # a few short receipts
        gr_rows.append((f"GR-{CURRENT}-{n:04d}", f"PO-{CURRENT}-{n:04d}", CURRENT,
                        received, round(received * price, 2)))
        # most invoices agree, some carry a price variance, one has no receipt
        if k % 6 == 0:
            invoiced_price = round(price * 1.045, 2)          # 4.5% over: outside tolerance
        else:
            invoiced_price = price
        invoiced_qty = received if k % 11 else received + 1    # an over-invoice
        inv_rows.append((f"INV-{CURRENT}-{n:04d}", f"PO-{CURRENT}-{n:04d}", supplier[0],
                         CURRENT, invoiced_qty, invoiced_price,
                         round(invoiced_qty * invoiced_price, 2),
                         "PAID" if k % 2 else "OPEN"))

spark.createDataFrame(po_rows, "po_id STRING, period_name STRING, supplier_id STRING, quantity INT, "
                               "unit_price DOUBLE, total_amount DOUBLE, po_status STRING") \
    .write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{P2P}.fact_purchase_order")
spark.createDataFrame(gr_rows, "receipt_id STRING, po_id STRING, period_name STRING, "
                               "quantity_received INT, amount DOUBLE") \
    .write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{P2P}.fact_goods_receipt")
spark.createDataFrame(inv_rows, "invoice_id STRING, po_id STRING, supplier_id STRING, period_name STRING, "
                                "quantity INT, unit_price DOUBLE, amount DOUBLE, invoice_status STRING") \
    .write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{P2P}.fact_supplier_invoice")
print("orders:", len(po_rows), "| receipts:", len(gr_rows), "| invoices:", len(inv_rows))

# COMMAND ----------

# Three-way match. Each outcome carries the reason, because an exception with no
# reason is just a number somebody has to guess at.
spark.sql(f"DROP TABLE IF EXISTS {P2P}.fact_match_result")
spark.sql(f"""
CREATE TABLE {P2P}.fact_match_result AS
WITH joined AS (
  SELECT i.invoice_id, i.po_id, i.supplier_id, i.period_name,
         i.quantity AS invoiced_qty, i.unit_price AS invoiced_price, i.amount AS invoiced_amount,
         p.quantity AS ordered_qty, p.unit_price AS ordered_price, p.total_amount AS ordered_amount,
         coalesce(g.quantity_received, 0) AS received_qty
  FROM {P2P}.fact_supplier_invoice i
  LEFT JOIN {P2P}.fact_purchase_order p ON p.po_id = i.po_id
  LEFT JOIN {P2P}.fact_goods_receipt g ON g.po_id = i.po_id
)
SELECT invoice_id, po_id, supplier_id, period_name,
       invoiced_qty, ordered_qty, received_qty, invoiced_price, ordered_price,
       invoiced_amount, ordered_amount,
       round((invoiced_price - ordered_price) / nullif(ordered_price, 0), 6) AS price_variance,
       invoiced_qty - received_qty AS qty_variance,
       CASE
         WHEN received_qty = 0 THEN 'NO_RECEIPT'
         WHEN invoiced_qty > received_qty THEN 'OVER_INVOICED'
         WHEN abs((invoiced_price - ordered_price) / nullif(ordered_price,0)) > {PRICE_TOLERANCE}
           THEN 'PRICE_VARIANCE'
         ELSE 'MATCHED'
       END AS match_status,
       CASE
         WHEN received_qty = 0 THEN 'Goods not received: hold payment until receipt posted'
         WHEN invoiced_qty > received_qty THEN 'Invoiced more than receipted: query supplier'
         WHEN abs((invoiced_price - ordered_price) / nullif(ordered_price,0)) > {PRICE_TOLERANCE}
           THEN 'Price above tolerance: release requires approval'
         ELSE 'Three-way match within tolerance'
       END AS match_reason
FROM joined""")

# COMMAND ----------

# Post the matched invoices. Exceptions do not post: that is the control.
existing = {r[0] for r in spark.sql(f"""
  SELECT DISTINCT subledger_transaction_reference FROM {R2R}.journal_entry
  WHERE journal_source = 'P2P'""").collect()}
period_id = spark.sql(f"""
  SELECT accounting_period_id FROM {R2R}.accounting_period WHERE period_name='{CURRENT}'""").collect()[0][0]
entity_id = spark.sql(f"""
  SELECT min(legal_entity_id) FROM {R2R}.legal_entity WHERE reporting_currency_code='CAD'""").collect()[0][0]
period_end = spark.sql(f"""
  SELECT period_end_date FROM {R2R}.accounting_period WHERE period_name='{CURRENT}'""").collect()[0]["period_end_date"]
gl = {r[0]: r[1] for r in spark.sql(f"SELECT account_code, min(gl_account_id) FROM {R2R}.gl_account GROUP BY 1").collect()}
cc = spark.sql(f"SELECT min(cost_center_id) FROM {R2R}.cost_center").collect()[0][0]
pc = spark.sql(f"SELECT min(profit_center_id) FROM {R2R}.profit_center").collect()[0][0]
cat = {s[0]: s[2] for s in SUPPLIERS}

matched = spark.sql(f"""
  SELECT m.invoice_id, m.supplier_id, m.period_name, i.amount
  FROM {P2P}.fact_match_result m
  JOIN {P2P}.fact_supplier_invoice i ON i.invoice_id = m.invoice_id
  WHERE m.match_status = 'MATCHED'""").collect()

next_je = spark.sql(f"SELECT coalesce(max(journal_entry_id),0) FROM {R2R}.journal_entry").collect()[0][0]
next_line = spark.sql(f"SELECT coalesce(max(journal_entry_line_id),0) FROM {R2R}.journal_entry_line").collect()[0][0]

je_rows, line_rows = [], []
for inv in matched:
    if inv["invoice_id"] in existing:
        continue
    expense, payable = EXPENSE_ACCOUNT[cat[inv["supplier_id"]]]
    next_je += 1
    je_rows.append((next_je, period_id, entity_id, inv["invoice_id"], "P2P", "AP_INVOICE",
                    f"Supplier invoice {inv['invoice_id']}", period_end, period_end, "CAD",
                    float(inv["amount"]), float(inv["amount"]), "POSTED", "APPROVED",
                    CURRENT, "P2P", inv["invoice_id"], False, False, False))
    for n2, (acc, debit, credit) in enumerate([(expense, float(inv["amount"]), 0.0),
                                              (payable, 0.0, float(inv["amount"]))], start=1):
        next_line += 1
        line_rows.append((next_line, next_je, n2, gl.get(acc), period_id, cc, pc, acc,
                          debit, credit, "CAD", None, None, None, None, None, None,
                          "P2P", "ap", period_end, "POSTED"))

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
print("AP journals posted:", len(je_rows))

# COMMAND ----------

spark.sql(f"DROP VIEW IF EXISTS {P2P}.v_p2p_exceptions")
spark.sql(f"""
CREATE VIEW {P2P}.v_p2p_exceptions AS
SELECT m.match_status, m.match_reason, count(*) invoices,
       round(sum(m.invoiced_amount), 0) value,
       round(sum(m.invoiced_amount - m.ordered_amount), 0) exposure
FROM {P2P}.fact_match_result m
WHERE m.match_status <> 'MATCHED'
GROUP BY 1,2 ORDER BY 3 DESC""")
display(spark.sql(f"SELECT * FROM {P2P}.v_p2p_exceptions"))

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


gate("every invoice has a purchase order",
     f"""SELECT count(*) FROM {P2P}.fact_supplier_invoice i
         LEFT ANTI JOIN {P2P}.fact_purchase_order p ON p.po_id = i.po_id""", "zero")
gate("every invoice has a match result",
     f"""SELECT count(*) FROM {P2P}.fact_supplier_invoice i
         LEFT ANTI JOIN {P2P}.fact_match_result m ON m.invoice_id = i.invoice_id""", "zero")
gate("every exception carries a reason",
     f"""SELECT count(*) FROM {P2P}.fact_match_result
         WHERE match_status <> 'MATCHED' AND (match_reason IS NULL OR match_reason = '')""",
     "zero")
gate("every supplier resolves to an expense account",
     f"""SELECT count(*) FROM {P2P}.dim_supplier s
         WHERE s.category NOT IN ({', '.join(repr(c) for c in EXPENSE_ACCOUNT)})""", "zero")
gate("only matched invoices posted to the ledger",
     f"""SELECT count(*) FROM {R2R}.journal_entry j
         JOIN {P2P}.fact_match_result m ON m.invoice_id = j.subledger_transaction_reference
         WHERE j.journal_source = 'P2P' AND m.match_status <> 'MATCHED'""", "zero")
gate("the ledger still balances after the AP postings",
     f"""SELECT count(*) FROM (SELECT journal_entry_id FROM {R2R}.journal_entry_line
         GROUP BY 1 HAVING abs(sum(debit_amount) - sum(credit_amount)) > 0.01)""", "zero")
gate("invoices are not posted twice",
     f"""SELECT count(*) FROM (SELECT subledger_transaction_reference FROM {R2R}.journal_entry
         WHERE journal_source='P2P' GROUP BY 1 HAVING count(*) > 1)""", "zero")
gate("there are exceptions to review, or the match is not being tested",
     f"""SELECT count(*) FROM {P2P}.fact_match_result WHERE match_status <> 'MATCHED'""",
     "positive")

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {P2P}.ops_p2p_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{P2P}.ops_p2p_gate_results")
display(results)
failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} P2P gates failed: {failed}")

summary = spark.sql(f"""
  SELECT count(*) invoices,
         sum(CASE WHEN match_status='MATCHED' THEN 1 ELSE 0 END) matched,
         sum(CASE WHEN match_status<>'MATCHED' THEN 1 ELSE 0 END) exceptions,
         round(sum(CASE WHEN match_status='MATCHED' THEN invoiced_amount ELSE 0 END), 0) posted_value
  FROM {P2P}.fact_match_result""").collect()[0].asDict()
print("P2P build PASSED -", len(gates), "gates", {k: str(v) for k, v in summary.items()})
dbutils.notebook.exit(json.dumps({"schema": P2P, "gates": len(gates),
                                  "summary": {k: str(v) for k, v in summary.items()},
                                  "journals": len(je_rows)}))
