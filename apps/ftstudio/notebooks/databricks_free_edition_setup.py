# Databricks Free Edition setup notebook
# Databricks notebook source
# MAGIC %md
# MAGIC # Finance Transformation Intelligence Studio - Databricks setup
# MAGIC
# MAGIC Loads the synthetic banking demo pack into a Databricks Free Edition
# MAGIC schema and demonstrates representative read-only SQL workflows.
# MAGIC
# MAGIC Free Edition is intended for **learning and experimentation only**:
# MAGIC quota-limited, serverless-only, non-commercial. This is not a
# MAGIC production or client-delivery environment. Model serving availability
# MAGIC varies by workspace and may change - check current docs.
# MAGIC
# MAGIC Data is fully synthetic: no real customer, account, or transaction data.

import json
import random
import sys
from pathlib import Path

# MAGIC %md ## 1. Generate the synthetic pack locally and upload
# MAGIC Run `python scripts/seed_demo.py` locally, then upload
# MAGIC `data/local/ftstudio_demo.db`-equivalent CSVs, or regenerate inline
# MAGIC here with the same deterministic logic (seed=42).

# MAGIC %md ## 2. Create schema and tables (serverless SQL warehouse)

CATALOG = "main"
SCHEMA = "ftstudio_demo"

spark.sql(f"CREATE CATALOG IF NOT EXISTS {CATALOG}")
spark.sql(f"CREATE SCHEMA IF NOT EXISTS {CATALOG}.{SCHEMA}")

TABLE_DDL = {
    "dim_legal_entity": "(entity_id STRING, entity_name STRING, country STRING, functional_currency STRING)",
    "dim_business_unit": "(bu_id STRING, bu_name STRING, entity_id STRING)",
    "dim_product": "(product_id STRING, product_name STRING, product_type STRING)",
    "dim_cost_centre": "(cc_id STRING, cc_name STRING, entity_id STRING)",
    "dim_period": "(period_id STRING, year INT, month INT, start_date STRING, end_date STRING, fiscal_year STRING)",
    "dim_account": "(account_id STRING, account_name STRING, account_type STRING, fs_line STRING)",
    "dim_fx_rate": "(period_id STRING, currency STRING, rate_to_cad DOUBLE, rate_type STRING)",
    "fact_gl_balance": "(period_id STRING, entity_id STRING, account_id STRING, currency STRING, amount DOUBLE)",
    "fact_journal_header": "(journal_id STRING, period_id STRING, entity_id STRING, source_system STRING, journal_category STRING, status STRING, created_day INT, late_flag INT, missing_mapping INT)",
    "fact_journal_line": "(line_id STRING, journal_id STRING, account_id STRING, dr_cr STRING, amount DOUBLE)",
    "fact_mortgage_contract": "(contract_id STRING, entity_id STRING, product_id STRING, customer_segment STRING, origination_period STRING, principal_amount DOUBLE, annual_rate DOUBLE, status STRING)",
    "fact_business_event": "(event_id STRING, contract_id STRING, event_type STRING, event_period STRING, amount DOUBLE, source_system STRING, processed_period STRING)",
    "fact_accounting_event": "(acct_event_id STRING, event_id STRING, rule_id STRING, rule_version STRING, accounting_effect_period STRING, status STRING)",
    "fact_recon_item": "(recon_id STRING, period_id STRING, recon_type STRING, account_id STRING, status STRING, age_days INT, root_cause STRING, evidence_status STRING, preparer STRING, reviewer STRING)",
    "fact_budget": "(period_id STRING, bu_id STRING, product_id STRING, scenario STRING, revenue DOUBLE, expense DOUBLE)",
    "fact_cash": "(period_id STRING, entity_id STRING, cash_actual DOUBLE, cash_forecast DOUBLE, undrawn_facility DOUBLE)",
    "fact_ecl_exposure": "(exposure_id STRING, as_of_period STRING, contract_id STRING, stage INT, pd DOUBLE, lgd DOUBLE, ead DOUBLE, ecl DOUBLE, model_version STRING, overlay_amount DOUBLE, scenario STRING)",
    "close_task": "(task_id STRING, period_id STRING, task_name STRING, owner_cc STRING, due_day INT, actual_day INT, status STRING)",
    "knowledge_item": "(item_id STRING, item_type STRING, title STRING, source_org STRING, source_url STRING, jurisdiction STRING, applicability STRING, owner STRING, approval_status STRING, effective_from STRING, effective_to STRING, version STRING, retrieved_date STRING, confidentiality STRING, implementation_status STRING)",
    "control_item": "(control_id STRING, process STRING, control_objective STRING, risk STRING, assertion STRING, key_flag STRING, nature STRING, frequency STRING, owner STRING, test_procedure STRING, status STRING)",
}

for table, ddl in TABLE_DDL.items():
    spark.sql(f"DROP TABLE IF EXISTS {CATALOG}.{SCHEMA}.{table}")
    spark.sql(f"CREATE TABLE {CATALOG}.{SCHEMA}.{table} {ddl}")

# MAGIC %md ## 3. Load data
# MAGIC Upload the CSVs produced by the local seed script (or via
# MAGIC `databricks-cli`/UI) into `/Volumes/main/ftstudio_demo/seed/` and load:

# MAGIC %md
# MAGIC ```python
# MAGIC for table in TABLE_DDL:
# MAGIC     df = (spark.read
# MAGIC           .option("header", "true")
# MAGIC           .csv(f"/Volumes/main/ftstudio_demo/seed/{table}.csv"))
# MAGIC     df.write.mode("overwrite").saveAsTable(f"{CATALOG}.{SCHEMA}.{table}")
# MAGIC ```

# MAGIC %md ## 4. Representative read-only analytics workflows

# MAGIC %md ### Close readiness - late tasks by period
# MAGIC ```sql
# MAGIC SELECT period_id, status, COUNT(*) n, AVG(actual_day - due_day) avg_delay
# MAGIC FROM main.ftstudio_demo.close_task GROUP BY period_id, status ORDER BY period_id
# MAGIC ```

# MAGIC %md ### Recon break aging and root causes
# MAGIC ```sql
# MAGIC SELECT root_cause, COUNT(*) n, AVG(age_days) avg_age
# MAGIC FROM main.ftstudio_demo.fact_recon_item
# MAGIC WHERE status = 'break' GROUP BY root_cause ORDER BY n DESC
# MAGIC ```

# MAGIC %md ### Actual vs budget revenue by BU
# MAGIC ```sql
# MAGIC SELECT bu_id,
# MAGIC        SUM(CASE WHEN scenario='actual' THEN revenue END) actual_rev,
# MAGIC        SUM(CASE WHEN scenario='budget' THEN revenue END) budget_rev
# MAGIC FROM main.ftstudio_demo.fact_budget GROUP BY bu_id
# MAGIC ```

# MAGIC %md ### ECL allowance by stage (illustrative IFRS 9-style inputs)
# MAGIC ```sql
# MAGIC SELECT stage, COUNT(*) exposures, SUM(ecl + overlay_amount) allowance
# MAGIC FROM main.ftstudio_demo.fact_ecl_exposure
# MAGIC WHERE as_of_period = (SELECT MAX(as_of_period) FROM main.ftstudio_demo.fact_ecl_exposure)
# MAGIC GROUP BY stage
# MAGIC ```

# MAGIC %md ## 5. Optional: model serving endpoints
# MAGIC If your workspace exposes Foundation Model APIs / Model Serving endpoints,
# MAGIC the application's provider layer can call them through the
# OpenAI-compatible
# MAGIC adapter using your workspace URL and token from environment variables.
# MAGIC Availability, quotas, and supported models vary by workspace - verify
# MAGIC against current Databricks documentation before relying on any endpoint.

print("Setup complete. Schema:", f"{CATALOG}.{SCHEMA}",
      "tables:", len(TABLE_DDL))
