# Databricks notebook source
# ---------------------------------------------------------------------------
# 15 - Close the lineage gap, then re-prove the ledger
#
# Eleven journal categories were in the ledger with no posting rule, so 225
# lines had no FIM line and no page could trace them. Ten of them are real
# events that simply had no rule authored: the closing and P2P processes post
# them, the taxonomy has a line for each, and nothing connected the two.
#
# The eleventh, OPENING_BAL, is not an event at all: it is the go-live book
# seed across 33 accounts. It gets a written exception instead of a fabricated
# rule, because mapping a book seed to a single FIM line would be a lie.
#
# This notebook also rebuilds the subledger from the journal lines and re-runs
# the R2R gate suite in place. Postings added since 04 last ran (extended book,
# P2P, close adjustments) had left both stale: the subledger still listed three
# source systems, and the gate evidence described a smaller ledger.
#
# Idempotent: rules merge on arc_id, the subledger is replaced, gate results
# are replaced. The base CSV cannot be edited from here because it lives in
# the volume, so the authored rows also land in ops_authored_posting_rules for
# anyone folding them back into 18_Posting_Rules_ARC_to_COA.csv.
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

# (arc_id, fpr_id, event, class, debit, credit, note)
AUTHORED = [
    ("AP_INVOICE", "FPR-N006", "Vendor invoice posted after three-way match", "PL",
     "530100", "240110",
     "Posted by the P2P match; the debit account follows the supplier category, "
     "so this rule states the expense leg and the payable it offsets"),
    ("OPEX_ACCR", "FPR-A060", "Operating expense accrual at period end", "PL",
     "520100", "240130",
     "Close accrual across compensation, occupancy and technology; the template "
     "states the accrual mechanism, not one expense account"),
    ("INT_ACCR", "FPR-A007", "Interest accrual on funding and lending", "PL",
     "420100", "240100",
     "Accrued interest both payable and receivable; template is the expense leg"),
    ("FEE_ACCR", "FPR-A005", "Fee and commission accrual", "PL",
     "110140", "430120",
     "Fee income accrued against a receivable before settlement"),
    ("ADJ", "FPR-A017", "Allowance adjustment raised by the close", "PL",
     "510100", "150210",
     "ECL movement booked through the close rather than by the instrument engine"),
    ("TAX_ACCR", "FPR-A067", "Current tax accrual", "PL",
     "540100", "240290",
     "Same treatment as TAX_CUR; separated because the close raises it"),
    ("AMORT", "FPR-N028", "Amortisation of intangibles", "PL",
     "530120", "180150",
     "Period amortisation of capitalised software and intangibles"),
    ("DEPREC", "FPR-N028", "Depreciation of property and equipment", "PL",
     "530110", "170150",
     "Period depreciation; shares the depreciation and amortisation FIM line"),
    ("OCI", "FPR-A037", "FVOCI remeasurement through other comprehensive income", "OCI",
     "140110", "320100",
     "Fair value movement on FVOCI securities taken to the OCI reserve"),
]

# Documented, not fabricated.
EXCEPTION = ("OPENING_BAL",
             "Go-live book seed posted across 33 balance sheet accounts. It is "
             "the starting balance of the ledger, not an accounting event, so it "
             "carries no single FIM line. Represents the opening balance sheet.")

spark.sql(f"DROP TABLE IF EXISTS {REG}.ops_authored_posting_rules")
spark.createDataFrame(
    AUTHORED,
    "arc_id STRING, fpr_id STRING, accounting_event STRING, class STRING, "
    "debit_account STRING, credit_account STRING, posting_note STRING",
).write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{REG}.ops_authored_posting_rules")

spark.sql(f"DROP TABLE IF EXISTS {REG}.arc_category_exceptions")
spark.createDataFrame([EXCEPTION], "arc_id STRING, reason STRING") \
    .write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{REG}.arc_category_exceptions")

# COMMAND ----------

# Merge the authored rules in, taking the account names from the chart rather
# than typing them, so a name can never disagree with the account.
spark.sql(f"DROP TABLE IF EXISTS {REG}.ops_authored_rules_ready")
spark.sql(f"""
CREATE TABLE {REG}.ops_authored_rules_ready AS
SELECT a.arc_id, a.fpr_id, a.accounting_event, a.class,
       a.debit_account, dr.account_name AS debit_account_name,
       a.credit_account, cr.account_name AS credit_account_name,
       concat('Authored rule: ', a.posting_note) AS ifrs_treatment,
       NULL AS us_gaap_treatment,
       a.posting_note
FROM {REG}.ops_authored_posting_rules a
LEFT JOIN {R2R}.chart_of_accounts dr ON dr.account_code = a.debit_account
LEFT JOIN {R2R}.chart_of_accounts cr ON cr.account_code = a.credit_account""")

missing_acc = spark.sql(f"""
  SELECT arc_id FROM {REG}.ops_authored_rules_ready
  WHERE debit_account_name IS NULL OR credit_account_name IS NULL""").collect()
if missing_acc:
    raise RuntimeError(f"authored rule points at an account not in the chart: "
                       f"{[r[0] for r in missing_acc]}")

missing_fpr = spark.sql(f"""
  SELECT a.fpr_id FROM {REG}.ops_authored_rules_ready a
  LEFT ANTI JOIN {REG}.fpr_finance_taxonomy f ON f.fpr_id = a.fpr_id""").collect()
if missing_fpr:
    raise RuntimeError(f"authored rule points at a FIM line that does not exist: "
                       f"{[r[0] for r in missing_fpr]}")

spark.sql(f"""
MERGE INTO {REG}.arc_posting_rule t
USING {REG}.ops_authored_rules_ready s
ON t.arc_id = s.arc_id
WHEN NOT MATCHED THEN INSERT (arc_id, fpr_id, accounting_event, class,
     debit_account, debit_account_name, credit_account, credit_account_name,
     ifrs_treatment, us_gaap_treatment, posting_note)
VALUES (s.arc_id, s.fpr_id, s.accounting_event, s.class,
     s.debit_account, s.debit_account_name, s.credit_account, s.credit_account_name,
     s.ifrs_treatment, s.us_gaap_treatment, s.posting_note)""")
print("rules now in arc_posting_rule:",
      spark.table(f"{REG}.arc_posting_rule").count())

# COMMAND ----------

# The subledger is the source-system cut of the same lines. Rebuild it from them
# so it cannot describe an earlier ledger.
spark.sql(f"""
  CREATE OR REPLACE TABLE {R2R}.subledger AS
  WITH agg AS (
    SELECT accounting_period_id, source_system_code,
           sum(coalesce(debit_amount, 0))  AS dr,
           sum(coalesce(credit_amount, 0)) AS cr
    FROM {R2R}.journal_entry_line
    GROUP BY 1,2)
  SELECT row_number() OVER (ORDER BY accounting_period_id, source_system_code) AS subledger_id,
         accounting_period_id,
         (SELECT min(legal_entity_id) FROM {R2R}.legal_entity
           WHERE reporting_currency_code = 'CAD') AS legal_entity_id,
         upper(substring(source_system_code, 1, 6)) AS subledger_code,
         source_system_code AS subledger_name,
         'SYSTEM' AS subledger_type,
         source_system_code,
         source_system_code AS source_system_name,
         cast(cr - dr AS decimal(18,2)) AS balance_amount,
         cast(cr - dr AS decimal(18,2)) AS gl_posted_balance_amount,
         cast(0 AS decimal(18,2)) AS variance_amount,
         'OPEN' AS reconciliation_status,
         'DAILY' AS posting_frequency,
         true AS active_flag
  FROM agg""")
print("subledger rows:", spark.table(f"{R2R}.subledger").count())

# COMMAND ----------

# Re-run the R2R suite against the ledger as it stands now. Same checks as 04,
# so the evidence on the pages describes this ledger rather than an older one.
gates = []


def zero(name, sql):
    n = int(spark.sql(sql).first()[0])
    gates.append((name, "PASS" if n == 0 else "FAIL", str(n)))


def equal(name, a, b):
    na, nb = int(spark.sql(a).first()[0]), int(spark.sql(b).first()[0])
    gates.append((name, "PASS" if na == nb else "FAIL", f"{na} vs {nb}"))


zero("no journal with fewer than two lines", f"""
  SELECT count(*) FROM (SELECT journal_entry_id FROM {R2R}.journal_entry_line
  GROUP BY journal_entry_id HAVING count(*) < 2)""")
zero("every journal balances", f"""
  SELECT count(*) FROM (SELECT journal_entry_id,
      sum(coalesce(debit_amount,0)) - sum(coalesce(credit_amount,0)) d
    FROM {R2R}.journal_entry_line GROUP BY journal_entry_id HAVING d <> 0)""")
zero("every line resolves to a gl account", f"""
  SELECT count(*) FROM {R2R}.journal_entry_line l
  LEFT ANTI JOIN {R2R}.gl_account g ON l.gl_account_id = g.gl_account_id""")
zero("every line resolves to a period", f"""
  SELECT count(*) FROM {R2R}.journal_entry_line l
  LEFT ANTI JOIN {R2R}.accounting_period p ON l.accounting_period_id = p.accounting_period_id""")
zero("every line's account exists in the chart", f"""
  SELECT count(*) FROM {R2R}.journal_entry_line l
  LEFT ANTI JOIN {R2R}.chart_of_accounts c ON l.account_code = c.account_code""")
zero("no journal without a period", f"""
  SELECT count(*) FROM {R2R}.journal_entry WHERE accounting_period_id IS NULL""")
zero("trial balance balances per period", f"""
  SELECT count(*) FROM (SELECT accounting_period_id,
      sum(closing_balance_debit) - sum(closing_balance_credit) d
    FROM {R2R}.trial_balance GROUP BY 1 HAVING d <> 0)""")
zero("trial balance net equals journal net per account and period", f"""
  SELECT count(*) FROM (
    SELECT accounting_period_id, account_code,
           closing_balance_debit - closing_balance_credit AS tb_net
    FROM {R2R}.trial_balance) t
  FULL OUTER JOIN (
    SELECT accounting_period_id, account_code,
           sum(coalesce(debit_amount,0)) - sum(coalesce(credit_amount,0)) AS je_net
    FROM {R2R}.journal_entry_line GROUP BY 1,2) j
  ON t.accounting_period_id = j.accounting_period_id AND t.account_code = j.account_code
  WHERE coalesce(t.tb_net, 0) <> coalesce(j.je_net, 0)""")
equal("trial balance ties to the journal, debit side",
      f"SELECT round(sum(coalesce(debit_amount,0))) FROM {R2R}.journal_entry_line",
      f"SELECT round(sum(closing_balance_debit)) FROM {R2R}.trial_balance")
equal("trial balance ties to the journal, credit side",
      f"SELECT round(sum(coalesce(credit_amount,0))) FROM {R2R}.journal_entry_line",
      f"SELECT round(sum(closing_balance_credit)) FROM {R2R}.trial_balance")
zero("every posted line resolves to a cost centre", f"""
  SELECT count(*) FROM {R2R}.journal_entry_line WHERE cost_center_id IS NULL""")
zero("every posted line resolves to a profit centre", f"""
  SELECT count(*) FROM {R2R}.journal_entry_line WHERE profit_center_id IS NULL""")

# COMMAND ----------

# The point of this notebook: nothing in the ledger is outside the taxonomy.
gates_extra = []


def check(name, sql, expectation="zero"):
    value = spark.sql(sql).collect()[0][0]
    if expectation == "zero":
        ok = (value or 0) == 0
        detail = f"{value} offending rows"
    else:
        ok = value == expectation
        detail = f"{value} (expected {expectation})"
    gates_extra.append((name, "PASS" if ok else "FAIL", detail))


check("every ledger category has a posting rule or a written exception", f"""
  SELECT count(*) FROM (
    SELECT DISTINCT journal_category AS arc_id FROM {R2R}.journal_entry
    WHERE journal_category IS NOT NULL) c
  LEFT ANTI JOIN {REG}.arc_posting_rule p ON p.arc_id = c.arc_id
  LEFT ANTI JOIN {REG}.arc_category_exceptions e ON e.arc_id = c.arc_id""")
check("every posting rule points at a FIM line that exists", f"""
  SELECT count(*) FROM {REG}.arc_posting_rule p
  LEFT ANTI JOIN {REG}.fpr_finance_taxonomy f ON f.fpr_id = p.fpr_id""")
check("every posting rule points at accounts that exist", f"""
  SELECT count(*) FROM {REG}.arc_posting_rule p
  LEFT ANTI JOIN {R2R}.chart_of_accounts d ON d.account_code = p.debit_account
  WHERE p.debit_account IS NOT NULL""")
check("every posting rule has a credit account in the chart", f"""
  SELECT count(*) FROM {REG}.arc_posting_rule p
  LEFT ANTI JOIN {R2R}.chart_of_accounts c ON c.account_code = p.credit_account
  WHERE p.credit_account IS NOT NULL""")
check("the subledger covers every source system and period", f"""
  SELECT abs(
    (SELECT count(*) FROM {R2R}.subledger)
  - (SELECT count(*) FROM (SELECT DISTINCT accounting_period_id, source_system_code
       FROM {R2R}.journal_entry_line)))""", 0)
check("the subledger ties to the journal lines", f"""
  SELECT count(*) FROM {R2R}.subledger s
  LEFT JOIN (SELECT accounting_period_id, source_system_code,
                    round(sum(coalesce(debit_amount,0))) dr,
                    round(sum(coalesce(credit_amount,0))) cr
             FROM {R2R}.journal_entry_line GROUP BY 1,2) l
    ON l.accounting_period_id = s.accounting_period_id
   AND l.source_system_code = s.source_system_code
  WHERE l.accounting_period_id IS NULL
     OR abs(s.balance_amount - (l.cr - l.dr)) > 0.01""")
check("no category is excluded without a reason", f"""
  SELECT count(*) FROM {REG}.arc_category_exceptions WHERE reason IS NULL OR reason = ''""")

gates = gates + gates_extra
results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {R2R}.ops_r2r_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true") \
    .saveAsTable(f"{R2R}.ops_r2r_gate_results")
display(results)

failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} gates failed: {failed}")

# COMMAND ----------

summary = spark.sql(f"""
  SELECT (SELECT count(*) FROM {REG}.arc_posting_rule) rules,
         (SELECT count(*) FROM {REG}.ops_authored_posting_rules) authored,
         (SELECT count(*) FROM {R2R}.subledger) subledger_rows,
         (SELECT count(DISTINCT journal_category) FROM {R2R}.journal_entry) categories,
         (SELECT count(*) FROM {R2R}.journal_entry_line l
            JOIN {R2R}.journal_entry j ON j.journal_entry_id = l.journal_entry_id
            LEFT ANTI JOIN {REG}.arc_posting_rule p ON p.arc_id = j.journal_category)
           lines_outside_lineage
""").collect()[0].asDict()
print("lineage gap closed -", len(gates), "gates", {k: str(v) for k, v in summary.items()})
dbutils.notebook.exit(json.dumps({"schema": REG, "gates": len(gates),
                                  "summary": {k: str(v) for k, v in summary.items()}}))
