# Databricks notebook source
# ---------------------------------------------------------------------------
# 05 - OSFI cell bridge: the 927 published return cells, mapped to the chart
#
# The registry's chart is tagged with return *sections* (HC-C, HI 1). OSFI
# publishes *cell addresses* (0864, calcBA00022). Those vocabularies never
# meet by string match, so the bridge has to be authored. This notebook
# authors it as rules rather than a hand-typed list, and records for every
# cell what the mapping is worth:
#
#   direct   - the cell is one of the chart's 25 statement lines, and the
#              account carries it without further slicing
#   slice    - the cell is a slice of a line (foreign currency, Stage II, a
#              counterparty class). The account is identified, but the chart
#              does not carry the dimension that would split it, so the cell
#              is not derivable from the ledger as modelled
#   none     - the cell is not a ledger quantity at all: RWA, notional
#              amounts, capital ratios, counts
#
# The point is not a green dashboard. It is that 927 cells now each have a
# verdict, a rule id and a reviewer queue, and the ones that cannot be
# produced say so.
#
# Tables written into <CATALOG>.osfi_banks, beside the returns they map:
#   map_cell_to_account     - one row per cell (and per account where mapped)
#   dim_reportability       - per return and per line, the coverage counts
#   ops_bridge_gate_results - the gates this build passed
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# PURE PYTHON RULES - no spark below this marker, so the coverage harness can
# exec this section alone and measure the same rules the notebook runs.
# ---------------------------------------------------------------------------

import re

# Chart vocabulary this bridge is allowed to target (financial_statement_line_item).
CHART_LINES = [
    "Cash & balances with banks",
    "Loans & receivables",
    "Investment securities",
    "Trading & derivative assets",
    "Settlement & collateral receivables",
    "Interbank & financing assets",
    "Premises, equipment & ROU",
    "Intangibles",
    "Other assets",
    "Deposits",
    "Debt issued",
    "Secured funding & trading liabilities",
    "Other liabilities & accruals",
    "Equity",
    "Off-balance-sheet memo",
    "Interest income",
    "Interest expense",
    "Fee & commission income",
    "Trading & other gains",
    "Credit loss expense",
    "Compensation & benefits",
    "Operating expense",
    "Income tax",
    "Other comprehensive income",
    "Management & statistical",
]

# Measures: the trailing segment of an OSFI label is usually what is being
# measured, not which line it belongs to.
SLICE_PATTERNS = [
    (r"foreign currency", "currency"),
    (r"stage i\b|stage 1\b", "stage_1"),
    (r"stage ii\b|stage 2\b", "stage_2"),
    (r"stage iii\b|stage 3\b", "stage_3"),
    (r"insured|uninsured", "insurance_flag"),
    (r"individuals|deposit-taking institutions|provinces|municipalities|"
     r"regulated financial institutions|non-residents|governments", "counterparty"),
    (r"remaining term|one year or less|one to five years|over five years", "maturity"),
    (r"exchange traded|qualifying ccp|bilateral otc|\botc\b", "venue"),
    (r"domestic|canada\b", "geography"),
]

# Not ledger quantities. Checked first so a label like "Total Notional ...
# Interest rate contracts" never falls through to a line rule.
NOT_LEDGER = [
    (r"risk weighted|risk-weighted|\brwa\b", "rwa"),
    (r"notional", "notional"),
    (r"ratio\b|percentage|percent", "ratio"),
    (r"capital multiple", "ratio"),
    (r"replacement cost|credit equivalent|current exposure method|\bead\b|\brc\b|"
     r"exposure at default|effective epe|crypto-asset exposure", "exposure_measure"),
    (r"number of|count of", "count"),
    (r"weight\b|factor\b|multiplier|scalar\b", "weight"),
    (r"minimum capital required|capital requirement", "capital_requirement"),
    (r"placeholder", "placeholder"),
    (r"total liabilities and shareholders", "total"),
]

# Ordered line rules: first match wins. Keys are the chart's line items.
# Each entry: (rule_id, pattern, line_item)
LINE_RULES = [
    # ---- income statement -------------------------------------------------
    ("IS-01", r"net interest income", "Interest income"),
    ("IS-02", r"interest expense", "Interest expense"),
    ("IS-03", r"interest income", "Interest income"),
    ("IS-04", r"provision for credit losses|credit loss expense|"
              r"charge for impairment|impairment of loans|write-?offs", "Credit loss expense"),
    ("IS-05", r"salaries|compensation|benefits|wages|employee", "Compensation & benefits"),
    ("IS-06", r"premises and equipment|premises|rent|depreciation|amortization", "Operating expense"),
    ("IS-07", r"service charges|commission|fees?\b|non[- ]interest income|"
              r"card fees|deposit service", "Fee & commission income"),
    ("IS-08", r"trading income|trading revenue|securities gains|"
              r"other income|foreign exchange income", "Trading & other gains"),
    ("IS-09", r"income taxes|provision for income tax", "Income tax"),
    ("IS-10", r"other comprehensive income|accumulated gains|aoci|"
              r"fair value through other comprehensive", "Other comprehensive income"),
    ("IS-11", r"non[- ]interest expense|other expenses?\b|"
              r"professional fees|marketing", "Operating expense"),
    # ---- credit loss allowance (E3) --------------------------------------
    ("CL-01", r"allowances? for (expected )?credit losses?", "Loans & receivables"),
    ("CL-02", r"recorded investment|carrying amount|impaired assets", "Loans & receivables"),
    # ---- balance sheet: assets -------------------------------------------
    ("BS-01", r"cash and cash equivalents|bank notes|other coin", "Cash & balances with banks"),
    ("BS-02", r"deposits with regulated financial institutions", "Cash & balances with banks"),
    ("BS-03", r"acceptances", "Off-balance-sheet memo"),
    ("BS-04", r"mortgage loans|non-mortgage loans|loans\b", "Loans & receivables"),
    ("BS-05", r"securities|investment securities|bonds|treasur", "Investment securities"),
    ("BS-06", r"land|buildings|equipment|premises", "Premises, equipment & ROU"),
    ("BS-07", r"goodwill|intangibles?|software", "Intangibles"),
    ("BS-08", r"derivative", "Trading & derivative assets"),
    ("BS-09", r"settlement|collateral receivable|reverse repurchase", "Settlement & collateral receivables"),
    ("BS-10", r"insurance-related assets|insurance", "Other assets"),
    ("BS-11", r"other assets?\b|accrued interest|prepaid|deferred tax asset|"
              r"accounts receivable", "Other assets"),
    ("BS-12", r"cheques and other items in transit", "Settlement & collateral receivables"),
    ("BS-13", r"advances from the bank of canada", "Secured funding & trading liabilities"),
    ("BS-14", r"gold coin|bullion", "Cash & balances with banks"),
    # ---- balance sheet: liabilities --------------------------------------
    ("BS-20", r"demand deposits|notice deposits|fixed-term deposits|deposits\b",
     "Deposits"),
    ("BS-21", r"subordinated debt|debt issued|debentures|notes payable", "Debt issued"),
    ("BS-22", r"repurchase agreement|securities lent|securitization",
     "Secured funding & trading liabilities"),
    ("BS-23", r"other liabilities|accrued interest|income taxes|"
              r"accounts payable|dividends payable", "Other liabilities & accruals"),
    ("BS-24", r"insurance-related liabilities|actuarial", "Other liabilities & accruals"),
    ("BS-25", r"shareholders?'?\s+equity|share capital|retained earnings|"
              r"contributed surplus|common shares|preferred shares|"
              r"non-controlling interest", "Equity"),
    ("BS-26", r"off[- ]balance|memorandum|memo item", "Off-balance-sheet memo"),
    # ---- capital (BA) -----------------------------------------------------
    ("BA-01", r"tier 1 capital|common equity tier 1|cet1", "Equity"),
    ("BA-02", r"total capital|tier 2", "Equity"),
    ("BA-04", r"loss absorbing capacity|\btlac\b", "Equity"),
    ("BA-05", r"tier 1|additional tier|deduction from", "Equity"),
    ("BA-03", r"total assets|adjusted total assets", "Other assets"),
    ("LR-01", r"leverage ratio|total exposures", "Equity"),
]

NOT_LEDGER_BY_RETURN = {"LR": "ratio"}


def classify(return_code, label):
    """Return the bridge verdict for one OSFI cell."""
    low = (label or "").lower()

    for pattern, kind in NOT_LEDGER:
        if re.search(pattern, low):
            return {
                "line_item": None,
                "rule_id": "NL-" + kind,
                "verdict": "none",
                "measure": kind,
                "slice": None,
            }

    line, rule_id = None, None
    for rid, pattern, target in LINE_RULES:
        if re.search(pattern, low):
            line, rule_id = target, rid
            break

    # The trailing segment tells you what is measured.
    slice_kind = None
    for pattern, kind in SLICE_PATTERNS:
        if re.search(pattern, low):
            slice_kind = kind
            break

    if line is None:
        fallback = NOT_LEDGER_BY_RETURN.get(return_code)
        return {
            "line_item": None,
            "rule_id": "UNMAPPED",
            "verdict": "none" if fallback else "unmapped",
            "measure": fallback,
            "slice": None,
        }

    return {
        "line_item": line,
        "rule_id": rule_id,
        "verdict": "slice" if slice_kind else "direct",
        "measure": "total" if not slice_kind else slice_kind,
        "slice": slice_kind,
    }


# ------------------------- SPARK BEGINS ------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

OSFI = f"{CATALOG}.osfi_banks"
R2R = f"{CATALOG}.{SCHEMA}_r2r"
print("osfi schema:", OSFI, "| ledger:", R2R)

# COMMAND ----------

import json

from pyspark.sql import functions as F
from pyspark.sql.types import (
    BooleanType,
    IntegerType,
    StringType,
    StructField,
    StructType,
)

cells = spark.table(f"{OSFI}.dim_data_point").select(
    "return_code", "data_point_address", "data_point_label"
).collect()
print("data points:", len(cells))

verdict_schema = StructType([
    StructField("return_code", StringType(), False),
    StructField("data_point_address", StringType(), False),
    StructField("data_point_label", StringType(), True),
    StructField("line_item", StringType(), True),
    StructField("rule_id", StringType(), True),
    StructField("verdict", StringType(), True),
    StructField("measure", StringType(), True),
    StructField("slice", StringType(), True),
])

rows = []
for r in cells:
    v = classify(r["return_code"], r["data_point_label"])
    rows.append((
        r["return_code"], r["data_point_address"], r["data_point_label"],
        v["line_item"], v["rule_id"], v["verdict"], v["measure"], v["slice"],
    ))

verdicts = spark.createDataFrame(rows, verdict_schema).cache()
print("verdict counts:", {r["verdict"]: r["count"] for r in verdicts.groupBy("verdict").count().collect()})

# COMMAND ----------

# Fan the verdicts out to the accounts behind each line item. A cell that maps
# to a line with five accounts yields five rows on purpose: the cell is
# computed by summing them, and the reviewer needs to see which five.
chart = spark.table(f"{R2R}.chart_of_accounts").select(
    "account_code", "account_name", "account_type",
    "financial_statement_line_item", "normal_balance", "regulatory_reporting_category",
).withColumnRenamed("financial_statement_line_item", "line_item")

mapped = (
    verdicts.filter(F.col("verdict") != "none")
    .join(chart, on="line_item", how="left")
)

# Cells with no ledger verdict keep their row, with a null account, so the
# table still has exactly 927 cells in it.
unmapped = (
    verdicts.filter(F.col("verdict") == "none")
    .withColumn("account_code", F.lit(None).cast(StringType()))
    .withColumn("account_name", F.lit(None).cast(StringType()))
    .withColumn("account_type", F.lit(None).cast(StringType()))
    .withColumn("normal_balance", F.lit(None).cast(StringType()))
    .withColumn("regulatory_reporting_category", F.lit(None).cast(StringType()))
)

crosswalk = (
    mapped.select(
        "return_code", "data_point_address", "data_point_label", "line_item",
        "rule_id", "verdict", "measure", "slice",
        "account_code", "account_name", "account_type", "normal_balance",
        "regulatory_reporting_category",
    )
    .unionByName(unmapped.select(
        "return_code", "data_point_address", "data_point_label", "line_item",
        "rule_id", "verdict", "measure", "slice",
        "account_code", "account_name", "account_type", "normal_balance",
        "regulatory_reporting_category",
    ))
    .withColumn("review_status", F.lit("unreviewed"))
)

spark.sql(f"DROP TABLE IF EXISTS {OSFI}.map_cell_to_account")
crosswalk.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(
    f"{OSFI}.map_cell_to_account")

# COMMAND ----------

# Coverage, per return and per verdict - the number that says whether the
# return is reportable from this chart today.
reportability = spark.sql(f"""
  SELECT return_code,
         count(DISTINCT data_point_address) AS cells,
         count(DISTINCT CASE WHEN verdict='direct' THEN data_point_address END) AS direct_cells,
         count(DISTINCT CASE WHEN verdict='slice'  THEN data_point_address END) AS slice_cells,
         count(DISTINCT CASE WHEN verdict IN ('none','unmapped') THEN data_point_address END) AS not_ledger_cells,
         count(DISTINCT CASE WHEN verdict='slice' THEN data_point_address END) * 1.0
           / count(DISTINCT data_point_address) AS slice_share,
         count(DISTINCT account_code) AS accounts_touched
  FROM {OSFI}.map_cell_to_account
  GROUP BY return_code ORDER BY return_code
""")
spark.sql(f"DROP TABLE IF EXISTS {OSFI}.dim_reportability")
reportability.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(
    f"{OSFI}.dim_reportability")
display(reportability)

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


gate("every published cell appears in the crosswalk",
     f"""SELECT count(*) FROM (
           SELECT DISTINCT return_code, data_point_address FROM {OSFI}.map_cell_to_account)""",
     927)
gate("no account in the crosswalk is missing from the chart",
     f"""SELECT count(*) FROM {OSFI}.map_cell_to_account m
         LEFT ANTI JOIN {R2R}.chart_of_accounts c ON c.account_code = m.account_code
         WHERE m.account_code IS NOT NULL""", "zero")
gate("every mapped line item is a real chart line",
     f"""SELECT count(DISTINCT line_item) FROM {OSFI}.map_cell_to_account m
         WHERE line_item IS NOT NULL AND line_item NOT IN (
           SELECT DISTINCT financial_statement_line_item FROM {R2R}.chart_of_accounts)""",
     "zero")
gate("no cell is both mapped and unmapped",
     f"""SELECT count(*) FROM (
           SELECT return_code, data_point_address FROM {OSFI}.map_cell_to_account
           GROUP BY return_code, data_point_address
           HAVING count(DISTINCT CASE WHEN account_code IS NULL THEN 'null' ELSE 'set' END) > 1)""",
     "zero")
gate("no cell was dropped by the rule engine",
     f"""SELECT count(DISTINCT data_point_address) FROM {OSFI}.map_cell_to_account
         WHERE rule_id IS NULL OR rule_id = ''""", "zero")

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {OSFI}.ops_bridge_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(
    f"{OSFI}.ops_bridge_gate_results")
display(results)
failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} bridge gates failed: {failed}")

trace = {t: spark.table(f"{OSFI}.{t}").count()
         for t in ("map_cell_to_account", "dim_reportability")}
print("bridge build PASSED -", len(gates), "gates", trace)
dbutils.notebook.exit(json.dumps({"schema": OSFI, "counts": trace, "gates": len(gates)}))
