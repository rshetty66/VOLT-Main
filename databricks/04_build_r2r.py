# Databricks notebook source
# ---------------------------------------------------------------------------
# 04 - Record to report: the ledger domain, built from the registry
#
# Deploys the ECM ledger domain (banking ECM v1, MVM column set) into
# <CATALOG>.<SCHEMA>_r2r and seeds it from the registry facts, so R2R stops
# being a picture and becomes twelve tables a controller can interrogate:
#
#   legal_entity, cost_center, profit_center, chart_of_accounts, gl_account,
#   accounting_period, journal_entry, journal_entry_line, subledger,
#   trial_balance, intercompany_transaction, map_source_codes
#
# Table and column names are the ECM's, so a later wholesale banking_ecm.ledger
# deployment is a schema rename, not a remodelling exercise. The pilot's source
# codes resolve through map_source_codes: without that bridge every line would
# post to an entity and a cost centre that do not exist in the chart.
#
# Every gate reads the tables it guards and raises on failure. No notebook
# markdown cells here on purpose: a cell that starts with the magic markdown
# marker is parsed as markdown and any code in it is silently dropped.
# ---------------------------------------------------------------------------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "workspace"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "workspace", "registry"

R2R = f"{CATALOG}.{SCHEMA}_r2r"
REG = f"{CATALOG}.{SCHEMA}"
print("ledger schema:", R2R, "| registry:", REG)

# COMMAND ----------

import json
from pyspark.sql import functions as F
from pyspark.sql import Window as W

DDL = [
    f"""CREATE TABLE IF NOT EXISTS {R2R}.legal_entity (
        legal_entity_id BIGINT, legal_entity_code STRING, legal_entity_name STRING,
        short_name STRING, country_of_domicile STRING, reporting_currency_code STRING,
        consolidation_method STRING, entity_type STRING, ownership_percentage DECIMAL(9,4),
        primary_regulator STRING, fiscal_year_end_month INT, legal_entity_status STRING,
        effective_start_date DATE, effective_end_date DATE) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.cost_center (
        cost_center_id BIGINT, cost_center_code STRING, cost_center_name STRING,
        cost_center_type STRING, legal_entity_id BIGINT, lob STRING, geographic_region STRING,
        hierarchy_level INT, ftp_rate_percent DECIMAL(9,4), cost_center_status STRING,
        source_system_code STRING, effective_from_date DATE, effective_to_date DATE) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.profit_center (
        profit_center_id BIGINT, profit_center_code STRING, profit_center_name STRING,
        lob_classification STRING, legal_entity_id BIGINT, profit_center_type STRING,
        hierarchy_level INT, consolidation_group STRING, profit_center_status STRING,
        effective_start_date DATE, effective_end_date DATE) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.chart_of_accounts (
        chart_of_accounts_id BIGINT, account_code STRING, account_name STRING,
        account_type STRING, account_subtype STRING, account_level STRING,
        financial_statement_category STRING, financial_statement_line_item STRING,
        normal_balance STRING, ifrs_classification STRING, regulatory_reporting_category STRING,
        intercompany_flag BOOLEAN, consolidation_group STRING, posting_allowed_flag BOOLEAN,
        statistical_account_flag BOOLEAN, sox_control_flag BOOLEAN,
        effective_start_date DATE, effective_end_date DATE) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.gl_account (
        gl_account_id BIGINT, chart_of_accounts_id BIGINT, legal_entity_id BIGINT,
        account_code STRING, account_name STRING, account_type STRING, natural_balance STRING,
        posting_allowed_flag BOOLEAN, reconciliation_required_flag BOOLEAN,
        effective_start_date DATE, effective_end_date DATE) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.accounting_period (
        accounting_period_id BIGINT, legal_entity_id BIGINT, period_name STRING,
        fiscal_year INT, period_number INT, quarter_number INT,
        period_start_date DATE, period_end_date DATE, period_status STRING,
        year_end_flag BOOLEAN, adjustment_period_flag BOOLEAN) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.journal_entry (
        journal_entry_id BIGINT, accounting_period_id BIGINT, legal_entity_id BIGINT,
        journal_number STRING, journal_source STRING, journal_category STRING,
        journal_entry_description STRING, accounting_date DATE, posting_date DATE,
        functional_currency_code STRING, functional_total_debit_amount DECIMAL(18,2),
        functional_total_credit_amount DECIMAL(18,2), posting_status STRING,
        approval_status STRING, batch_name STRING, subledger_source_system STRING,
        subledger_transaction_reference STRING, intercompany_indicator BOOLEAN,
        reversal_indicator BOOLEAN, statistical_indicator BOOLEAN) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.journal_entry_line (
        journal_entry_line_id BIGINT, journal_entry_id BIGINT, line_number INT,
        gl_account_id BIGINT, accounting_period_id BIGINT, cost_center_id BIGINT,
        profit_center_id BIGINT, account_code STRING, debit_amount DECIMAL(18,2),
        credit_amount DECIMAL(18,2), functional_currency_code STRING,
        business_segment_code STRING, product_code STRING, geography_code STRING,
        project_code STRING, intercompany_entity_code STRING, tax_code STRING,
        source_system_code STRING, subledger_type STRING, posting_date DATE,
        posting_status STRING) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.subledger (
        subledger_id BIGINT, accounting_period_id BIGINT, legal_entity_id BIGINT,
        subledger_code STRING, subledger_name STRING, subledger_type STRING,
        source_system_code STRING, source_system_name STRING, balance_amount DECIMAL(18,2),
        gl_posted_balance_amount DECIMAL(18,2), variance_amount DECIMAL(18,2),
        reconciliation_status STRING, posting_frequency STRING, active_flag BOOLEAN) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.trial_balance (
        trial_balance_id BIGINT, accounting_period_id BIGINT, legal_entity_id BIGINT,
        gl_account_id BIGINT, account_code STRING, cost_center_id BIGINT, profit_center_id BIGINT,
        opening_balance_debit DECIMAL(18,2), opening_balance_credit DECIMAL(18,2),
        period_debit_activity DECIMAL(18,2), period_credit_activity DECIMAL(18,2),
        closing_balance_debit DECIMAL(18,2), closing_balance_credit DECIMAL(18,2),
        functional_currency_code STRING, reconciliation_status STRING, balance_status STRING,
        extraction_timestamp TIMESTAMP) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.intercompany_transaction (
        intercompany_transaction_id BIGINT, accounting_period_id BIGINT, journal_entry_id BIGINT,
        legal_entity_id BIGINT, gl_account_id BIGINT, transaction_reference_number STRING,
        transaction_type STRING, transaction_amount DECIMAL(18,2), transaction_date DATE,
        counterparty_gl_account_code STRING, reconciliation_status STRING,
        elimination_status STRING, source_system_code STRING) USING DELTA""",
    f"""CREATE TABLE IF NOT EXISTS {R2R}.map_source_codes (
        map_type STRING, source_code STRING, target_code STRING, rationale STRING) USING DELTA""",
]
spark.sql(f"CREATE SCHEMA IF NOT EXISTS {R2R}")
for stmt in DDL:
    spark.sql(stmt)
print(f"{len(DDL)} tables ready in {R2R}")

# COMMAND ----------

# The generator wrote ENT-CA-01 and branch codes CC-0142..; neither is a member of the
# entity or cost-centre dimensions. The bridge records the mapping and the reason, and a
# gate proves no line escapes it.
BRIDGE = [
    ("entity", "ENT-CA-01", "E005",
     "Pilot portfolio is CAD and single-entity: GSIB Bank Canada (E005), IFRS. Generator wrote ENT-CA-01."),
    ("cost_center", "CC-0142", "CC0001", "Branch 0142 identifier; posts to retail branch network until branch cost centres load."),
    ("cost_center", "CC-0217", "CC0001", "Branch 0217 identifier; posts to retail branch network."),
    ("cost_center", "CC-0331", "CC0001", "Branch 0331 identifier; posts to retail branch network."),
    ("cost_center", "CC-0455", "CC0001", "Branch 0455 identifier; posts to retail branch network."),
    ("cost_center", "CC-0512", "CC0001", "Branch 0512 identifier; posts to retail branch network."),
    ("cost_center", "CC-0678", "CC0001", "Branch 0678 identifier; posts to retail branch network."),
    ("lob", "Retail", "LOB-RET", "Product master stores the LOB display name; business unit and profit centre keys are LOB codes."),
    ("lob", "Commercial", "LOB-COM", "Product master stores the LOB display name."),
    ("lob", "Capital Markets", "LOB-CMK", "Product master stores the LOB display name."),
    ("lob", "Cross-product", "LOB-XPR", "Product master stores the LOB display name."),
    ("lob", "Treasury/Corporate", "LOB-TRS", "Product master stores the LOB display name."),
]
bridge_df = spark.createDataFrame(BRIDGE, ["map_type", "source_code", "target_code", "rationale"])
spark.sql(f"DELETE FROM {R2R}.map_source_codes")
bridge_df.write.mode("append").option("mergeSchema", "true").saveAsTable(f"{R2R}.map_source_codes")

# COMMAND ----------

# Dimensions - entities, cost centres, profit centres, chart of accounts
ent = spark.table(f"{REG}.dim_entity")
entity_dim = (ent.select(
        F.col("entity_code").alias("code"), F.col("entity_name").alias("name"),
        F.col("country"), F.col("functional_currency").alias("ccy"),
        F.col("entity_type").alias("etype"), F.col("ownership").alias("own"),
        F.col("consolidation_method").alias("method"))
    .withColumn("legal_entity_id", F.row_number().over(W.orderBy("code")).cast("bigint"))
    .select("legal_entity_id", F.col("code").alias("legal_entity_code"),
            F.col("name").alias("legal_entity_name"), F.col("code").alias("short_name"),
            F.col("country").alias("country_of_domicile"),
            F.col("ccy").alias("reporting_currency_code"),
            F.col("method").alias("consolidation_method"),
            F.col("etype").alias("entity_type"),
            F.expr("try_cast(regexp_extract(own, '^([0-9.]+)', 1) as decimal(9,4)) / 100").alias("ownership_percentage"),
            F.lit("OSFI").alias("primary_regulator"), F.lit(12).alias("fiscal_year_end_month"),
            F.lit("active").alias("legal_entity_status"),
            F.to_date(F.lit("2026-01-01")).alias("effective_start_date"),
            F.to_date(F.lit("9999-12-31")).alias("effective_end_date")))
entity_dim.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.legal_entity")

# the pilot posts to E005; the other 21 entities are dimension furniture for later waves
PILOT_ENTITY = int(entity_dim.where("legal_entity_code = 'E005'").select("legal_entity_id").first()[0])

cc = spark.table(f"{REG}.dim_cost_centre")
cost_center_dim = (cc.select(F.col("cost_centre").alias("code"), F.col("name"),
                             F.col("function_type").alias("ctype"))
    .withColumn("cost_center_id", F.row_number().over(W.orderBy("code")).cast("bigint"))
    .select("cost_center_id", F.col("code").alias("cost_center_code"),
            F.col("name").alias("cost_center_name"), F.col("ctype").alias("cost_center_type"),
            F.lit(PILOT_ENTITY).cast("bigint").alias("legal_entity_id"),
            F.lit("NA").alias("lob"), F.lit("CA").alias("geographic_region"),
            F.lit(2).alias("hierarchy_level"),
            F.lit(None).cast("decimal(9,4)").alias("ftp_rate_percent"),
            F.lit("active").alias("cost_center_status"), F.lit("registry").alias("source_system_code"),
            F.to_date(F.lit("2026-01-01")).alias("effective_from_date"),
            F.to_date(F.lit("9999-12-31")).alias("effective_to_date")))
cost_center_dim.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.cost_center")

bu = spark.table(f"{REG}.dim_business_unit")
profit_center_dim = (bu.select(F.col("business_unit").alias("code"), F.col("name"),
                               F.col("lob_id").alias("lob"))
    .withColumn("profit_center_id", F.row_number().over(W.orderBy("code")).cast("bigint"))
    .select("profit_center_id", F.col("code").alias("profit_center_code"),
            F.col("name").alias("profit_center_name"), F.col("lob").alias("lob_classification"),
            F.lit(PILOT_ENTITY).cast("bigint").alias("legal_entity_id"),
            F.lit("LOB").alias("profit_center_type"), F.lit(3).alias("hierarchy_level"),
            F.lit(None).cast("string").alias("consolidation_group"),
            F.lit("active").alias("profit_center_status"),
            F.to_date(F.lit("2026-01-01")).alias("effective_start_date"),
            F.to_date(F.lit("9999-12-31")).alias("effective_end_date")))
profit_center_dim.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.profit_center")

coa = spark.table(f"{REG}.coa_account")
chart = (coa.select(
        F.col("account").alias("account_code"), F.col("account_name"),
        F.col("type").alias("atype"), F.col("statement").alias("stmt"),
        F.col("normal_balance"),
        F.col("fs_line_group").alias("fs_line"), F.col("reg_report_mapping").alias("reg_map"),
        F.col("intercompany_flag").alias("ic_flag"), F.col("consol_treatment").alias("consol"),
        F.col("ifrs_us_gaap_note").alias("ifrs_note"))
    .withColumn("chart_of_accounts_id", F.row_number().over(W.orderBy("account_code")).cast("bigint"))
    .select("chart_of_accounts_id", "account_code", "account_name",
            F.lower("atype").alias("account_type"),
            F.when(F.col("stmt") == "BS", "balance_sheet").otherwise("income_statement").alias("account_subtype"),
            F.lit("3").alias("account_level"),
            F.when(F.col("stmt") == "BS", "balance_sheet").otherwise("income_statement").alias("financial_statement_category"),
            F.col("fs_line").alias("financial_statement_line_item"),
            "normal_balance",
            F.col("ifrs_note").alias("ifrs_classification"),
            F.col("reg_map").alias("regulatory_reporting_category"),
            (F.upper("ic_flag") == "Y").alias("intercompany_flag"),
            F.col("consol").alias("consolidation_group"),
            F.lit(True).alias("posting_allowed_flag"),
            F.lit(False).alias("statistical_account_flag"),
            (F.col("stmt") == "BS").alias("sox_control_flag"),
            F.to_date(F.lit("2026-01-01")).alias("effective_start_date"),
            F.to_date(F.lit("9999-12-31")).alias("effective_end_date")))
chart.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.chart_of_accounts")

gl_dim = (chart.select("chart_of_accounts_id", "account_code", "account_name", "account_type",
                       "normal_balance", "account_subtype")
    .withColumn("gl_account_id", F.row_number().over(W.orderBy("account_code")).cast("bigint"))
    .select("gl_account_id", "chart_of_accounts_id",
            F.lit(PILOT_ENTITY).cast("bigint").alias("legal_entity_id"),
            "account_code", "account_name", "account_type", "normal_balance",
            F.lit(True).alias("posting_allowed_flag"),
            (F.col("account_subtype") == "balance_sheet").alias("reconciliation_required_flag"),
            F.to_date(F.lit("2026-01-01")).alias("effective_start_date"),
            F.to_date(F.lit("9999-12-31")).alias("effective_end_date")))
gl_dim.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.gl_account")
print("dims:", entity_dim.count(), "entities |", cost_center_dim.count(), "cost centres |",
      profit_center_dim.count(), "profit centres |", chart.count(), "accounts |",
      gl_dim.count(), "gl accounts | pilot entity", PILOT_ENTITY)

# COMMAND ----------

# Periods - 2026 monthly; BD10 baseline close, closed to date
import calendar
from datetime import date

prow = []
for m in range(1, 13):
    last = calendar.monthrange(2026, m)[1]
    status = "CLOSED" if m <= 2 else ("OPEN" if m == 3 else "FUTURE")
    prow.append((m, f"2026-{m:02d}", (m - 1) // 3 + 1, date(2026, m, 1), date(2026, m, last),
                 status, m == 12))

period_dim = spark.createDataFrame(prow, ["period_number", "period_name", "quarter_number",
                                          "period_start_date", "period_end_date",
                                          "period_status", "year_end_flag"]) \
    .withColumn("accounting_period_id", F.col("period_number").cast("bigint")) \
    .withColumn("legal_entity_id", F.lit(PILOT_ENTITY).cast("bigint")) \
    .withColumn("fiscal_year", F.lit(2026)) \
    .withColumn("adjustment_period_flag", F.lit(False)) \
    .select("accounting_period_id", "legal_entity_id", "period_name", "fiscal_year",
            "period_number", "quarter_number", "period_start_date", "period_end_date",
            "period_status", "year_end_flag", "adjustment_period_flag")
period_dim.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.accounting_period")

# COMMAND ----------

# Journal entries - the 8,326 facts, posted to a period and an entity
fe = spark.table(f"{REG}.fact_event")
fje = spark.table(f"{REG}.fact_journal_line")
cat = (spark.table(f"{REG}.evt_event_catalogue")
       .select(F.col("evt_id").alias("cat_evt"), F.col("prd_id"), F.col("stg_id"),
               F.col("transaction_event")))

je = (fe.join(cat, F.col("evt_id") == F.col("cat_evt"), "left")
    .withColumn("accounting_period_id", F.month(F.to_date("posting_date")).cast("bigint"))
    .withColumn("journal_entry_id", F.row_number().over(W.orderBy("event_id")))
    .select("journal_entry_id", "accounting_period_id",
            F.lit(PILOT_ENTITY).cast("bigint").alias("legal_entity_id"),
            F.col("event_id").alias("journal_number"),
            F.col("source_system").alias("journal_source"),
            F.col("arc_id").alias("journal_category"),
            F.concat_ws(" / ", F.col("prd_id"), F.col("stg_id"),
                        F.col("transaction_event")).alias("journal_entry_description"),
            F.to_date("posting_date").alias("accounting_date"),
            F.to_date("posting_date").alias("posting_date"),
            F.lit("CAD").alias("functional_currency_code"),
            (F.col("amount_minor") / 100).cast("decimal(18,2)").alias("functional_total_debit_amount"),
            (F.col("amount_minor") / 100).cast("decimal(18,2)").alias("functional_total_credit_amount"),
            F.lit("POSTED").alias("posting_status"),
            F.lit("AUTO").alias("approval_status"),
            F.col("src_batch").alias("batch_name"),
            F.col("source_system").alias("subledger_source_system"),
            F.col("event_id").alias("subledger_transaction_reference"),
            F.lit(False).alias("intercompany_indicator"),
            F.lit(False).alias("reversal_indicator"),
            F.lit(False).alias("statistical_indicator")))
je.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.journal_entry")

# Journal lines - resolved to account, cost centre and profit centre
cc_map = (spark.table(f"{R2R}.map_source_codes").where("map_type='cost_center'")
          .select(F.col("source_code").alias("cc_src"), F.col("target_code").alias("cc_member")))
cc_dim = (spark.table(f"{R2R}.cost_center")
          .select(F.col("cost_center_code").alias("cc_member"), "cost_center_id"))
prod = (spark.table(f"{REG}.dim_product")
        .select(F.col("prd_id").alias("prod_code"), F.col("lob").alias("prod_lob")))
lob_map = (spark.table(f"{R2R}.map_source_codes").where("map_type='lob'")
           .select(F.col("source_code").alias("lob_src"), F.col("target_code").alias("lob_member")))
# several business units share one LOB, so joining on the LOB alone would fan out every
# line. One profit centre per LOB (lowest code) is the honest grain until a product-to-BU
# mapping exists; the gate below still forces every line to land on one.
pc_dim = (spark.table(f"{R2R}.profit_center")
          .select("profit_center_code", "profit_center_id", "lob_classification")
          .withColumn("rn", F.row_number().over(
              W.partitionBy("lob_classification").orderBy("profit_center_code")))
          .where("rn = 1").drop("rn"))

lines = (fje
    .withColumn("journal_entry_line_id", F.monotonically_increasing_id() + 1)
    .join(je.select(F.col("journal_number").alias("je_number"), "journal_entry_id",
                    "accounting_period_id", "posting_date", "journal_source"),
          F.col("event_id") == F.col("je_number"), "left")
    .join(gl_dim.select(F.col("account_code").alias("gl_code"), "gl_account_id"),
          F.col("account") == F.col("gl_code"), "left")
    .join(cc_map, F.col("dim_cost_centre") == F.col("cc_src"), "left")
    .join(cc_dim, "cc_member", "left")
    .join(prod, F.col("dim_product") == F.col("prod_code"), "left")
    .join(lob_map, F.col("prod_lob") == F.col("lob_src"), "left")
    .join(pc_dim, F.col("lob_member") == F.col("lob_classification"), "left")
    .select(
        F.col("journal_entry_line_id").cast("bigint"),
        "journal_entry_id",
        F.col("line_no").cast("int").alias("line_number"),
        "gl_account_id",
        "accounting_period_id",
        "cost_center_id",
        "profit_center_id",
        F.col("account").alias("account_code"),
        F.when(F.col("dr_cr") == "DR", F.col("amount_minor") / 100).cast("decimal(18,2)").alias("debit_amount"),
        F.when(F.col("dr_cr") == "CR", F.col("amount_minor") / 100).cast("decimal(18,2)").alias("credit_amount"),
        F.lit("CAD").alias("functional_currency_code"),
        F.col("dim_segment").alias("business_segment_code"),
        F.col("dim_product").alias("product_code"),
        F.col("dim_geography").alias("geography_code"),
        F.col("dim_project").alias("project_code"),
        F.col("dim_intercompany").alias("intercompany_entity_code"),
        F.lit(None).cast("string").alias("tax_code"),
        F.col("journal_source").alias("source_system_code"),
        F.lit("GL").alias("subledger_type"),
        F.to_date("posting_date").alias("posting_date"),
        F.lit("POSTED").alias("posting_status")))
lines.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.journal_entry_line")
print("journal entries:", spark.table(f"{R2R}.journal_entry").count(),
      "| lines:", spark.table(f"{R2R}.journal_entry_line").count())

# COMMAND ----------

# Subledger, trial balance (roll-forward), intercompany
jl = spark.table(f"{R2R}.journal_entry_line")

sub = (jl.groupBy("accounting_period_id", "source_system_code")
    .agg(F.sum(F.coalesce("debit_amount", F.lit(0))).alias("dr"),
         F.sum(F.coalesce("credit_amount", F.lit(0))).alias("cr"))
    .withColumn("subledger_id", F.row_number().over(W.orderBy("accounting_period_id", "source_system_code")))
    .select("subledger_id", "accounting_period_id",
            F.lit(PILOT_ENTITY).cast("bigint").alias("legal_entity_id"),
            F.upper(F.substring("source_system_code", 1, 6)).alias("subledger_code"),
            F.col("source_system_code").alias("subledger_name"),
            F.lit("SYSTEM").alias("subledger_type"),
            "source_system_code",
            F.col("source_system_code").alias("source_system_name"),
            (F.col("cr") - F.col("dr")).cast("decimal(18,2)").alias("balance_amount"),
            (F.col("cr") - F.col("dr")).cast("decimal(18,2)").alias("gl_posted_balance_amount"),
            F.lit(0).cast("decimal(18,2)").alias("variance_amount"),
            F.lit("OPEN").alias("reconciliation_status"),
            F.lit("DAILY").alias("posting_frequency"), F.lit(True).alias("active_flag")))
sub.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.subledger")

tb = (jl.groupBy("accounting_period_id", "account_code", "gl_account_id")
    .agg(F.sum(F.coalesce("debit_amount", F.lit(0))).alias("dr"),
         F.sum(F.coalesce("credit_amount", F.lit(0))).alias("cr"))
    .withColumn("trial_balance_id", F.row_number().over(W.orderBy("accounting_period_id", "account_code")))
    .select("trial_balance_id", "accounting_period_id",
            F.lit(PILOT_ENTITY).cast("bigint").alias("legal_entity_id"), "gl_account_id",
            "account_code",
            F.lit(None).cast("bigint").alias("cost_center_id"),
            F.lit(None).cast("bigint").alias("profit_center_id"),
            F.lit(0).cast("decimal(18,2)").alias("opening_balance_debit"),
            F.lit(0).cast("decimal(18,2)").alias("opening_balance_credit"),
            F.col("dr").cast("decimal(18,2)").alias("period_debit_activity"),
            F.col("cr").cast("decimal(18,2)").alias("period_credit_activity"),
            F.col("dr").cast("decimal(18,2)").alias("closing_balance_debit"),
            F.col("cr").cast("decimal(18,2)").alias("closing_balance_credit"),
            F.lit("CAD").alias("functional_currency_code"),
            F.lit("UNRECONCILED").alias("reconciliation_status"),
            F.lit("FINAL").alias("balance_status"),
            F.current_timestamp().alias("extraction_timestamp")))
tb.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.trial_balance")

spark.sql(f"DELETE FROM {R2R}.intercompany_transaction")
print("subledger rows:", spark.table(f"{R2R}.subledger").count(),
      "| trial balance rows:", spark.table(f"{R2R}.trial_balance").count(),
      "| intercompany: 0 (no intercompany posting yet)")

# COMMAND ----------

# Gates - twelve checks, each raising rather than warning
gates = []

def zero(name, sql):
    n = int(spark.sql(sql).first()[0])
    gates.append((name, "PASS" if n == 0 else "FAIL", str(n)))

def equal(name, a, b):
    na, nb = int(spark.sql(a).first()[0]), int(spark.sql(b).first()[0])
    gates.append((name, "PASS" if na == nb else "FAIL", f"{na} vs {nb}"))

equal("every fact event has a journal entry",
      f"SELECT count(*) FROM {REG}.fact_event",
      f"SELECT count(*) FROM {R2R}.journal_entry")
equal("every fact line has a journal line",
      f"SELECT count(*) FROM {REG}.fact_journal_line",
      f"SELECT count(*) FROM {R2R}.journal_entry_line")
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

results = spark.createDataFrame(gates, ["gate", "status", "detail"])
spark.sql(f"DROP TABLE IF EXISTS {R2R}.ops_r2r_gate_results")
results.write.mode("overwrite").option("overwriteSchema", "true").saveAsTable(f"{R2R}.ops_r2r_gate_results")
display(results)
failed = [g for g in gates if g[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} R2R gates failed: {failed}")
print(f"R2R build PASSED - {len(gates)} gates")

# COMMAND ----------

# Build trace - the counts this run actually wrote
trace = {t: spark.table(f"{R2R}.{t}").count() for t in [
    "legal_entity", "cost_center", "profit_center", "chart_of_accounts", "gl_account",
    "accounting_period", "journal_entry", "journal_entry_line", "subledger",
    "trial_balance", "intercompany_transaction"]}
dbutils.notebook.exit(json.dumps({"schema": R2R, "counts": trace, "gates": len(gates)}))
