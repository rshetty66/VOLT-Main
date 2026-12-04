# Databricks notebook source
# MAGIC %md
# MAGIC # GSIB registry ingestion - build the `finance_lab.registry` schema
# MAGIC
# MAGIC Run this INSIDE the workspace (notebook or workflow) after `00_upload_csvs.py` has pushed
# MAGIC the CSVs to the volume. Idempotent: every run drops and rebuilds the tables from the volume.
# MAGIC
# MAGIC Parameters (widget or globals): CATALOG, SCHEMA.

# COMMAND ----------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "finance_lab"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "finance_lab", "registry"
FILES_VOLUME = f"{SCHEMA}_files"  # volume created by 00_upload_csvs.py / 20_run_pipeline.py inside the registry schema
VOLUME_PATH = f"/Volumes/{CATALOG}/{SCHEMA}/{FILES_VOLUME}/raw_csv"

# ---------------------------------------------------------------------------
# Sheet specification: csv file -> table name, primary key, foreign keys,
# integer columns, and enforced CHECK patterns taken from the workbook's own
# Key Registry (02_Key_Registry.csv). Everything else lands as STRING: this is
# a reference registry, and the workbook's text columns carry citations.
# ---------------------------------------------------------------------------
SHEETS = [
    # file, table, pk, fks, ints, checks(pattern on column)
    ("00_MANIFEST.csv", "meta_manifest", "File", [], [], []),
    ("01_README.csv", "meta_readme", None, [], [], []),
    ("02_Key_Registry.csv", "meta_key_registry", "Key", [], ["Records"], []),
    ("03_COA_Dimension_Index.csv", "coa_dimension_index", None, [], [], []),
    ("04_COA_Structure_9_Dim.csv", "coa_structure_9_dim", None, [], [], []),
    ("05_COA_Examples.csv", "coa_examples", None, [], [], []),
    ("06_COA_Accounts.csv", "coa_account", "Account", [], [], [("Account", r"^[0-9]{6}$")]),
    ("07_Dim_Entity.csv", "dim_entity", "Entity Code", [], [], [("Entity Code", r"^E[0-9]{3}$")]),
    ("08_Dim_Product.csv", "dim_product", "Product Code", [], [], [("Product Code", r"^P[0-9]{2}$")]),
    ("09_Dim_Business_Unit.csv", "dim_business_unit", None, [], [], []),
    ("10_Dim_Cost_Centre.csv", "dim_cost_centre", None, [], [], []),
    ("11_Dim_Project.csv", "dim_project", None, [], [], []),
    ("12_Dim_Intercompany.csv", "dim_intercompany", None, [], [], []),
    ("13_Dim_Geography.csv", "dim_geography", None, [], [], []),
    ("14_Dim_Segment.csv", "dim_segment", None, [], [], [("Segment Code", r"^S[0-9]{2}$")]),
    ("15_Ledger_Attributes.csv", "ledger_attributes", None, [], [], []),
    ("16_Dimension_Rules.csv", "coa_dimension_rules", None, [], [], []),
    ("17_Dimension_Source_Map.csv", "coa_dimension_source_map", None, [], [], []),
    ("18_Posting_Rules_ARC_to_COA.csv", "arc_posting_rule", "ARC_ID", [], [], [("ARC_ID", r"^[A-Z_]+$")]),
    ("19_Cross_System_Key_Matrix.csv", "key_cross_system_matrix", "KEY_ID", [], [], [("KEY_ID", r"^KEY-[0-9]{2}$")]),
    ("20_Join_Chains.csv", "key_join_chain", None, [], [], []),
    ("21_Field_Mapping.csv", "utf_field_mapping", "UTF_ID", [], [], [("UTF_ID", r"^UTF-[0-9]{2}$")]),
    ("22_Key_Crosswalk.csv", "key_crosswalk", None, [], [], []),
    ("23_Product_Master.csv", "prd_product_master", "PRD_ID", [], ["Events"], [("PRD_ID", r"^PRD-[0-9]{2}$")]),
    ("24_Lifecycle_Stages.csv", "stg_lifecycle_stage", "STG_ID", [], ["Events"], [("STG_ID", r"^STG-[0-9]{2}$")]),
    ("25_Event_Catalogue.csv", "evt_event_catalogue", "EVT_ID",
     [("PRD_ID", "prd_product_master", "PRD_ID"), ("STG_ID", "stg_lifecycle_stage", "STG_ID"),
      ("FPR_ID", "fpr_finance_taxonomy", "FPR_ID"), ("ARC_ID", "arc_accounting_archetype", "ARC_ID")],
     [], [("EVT_ID", r"^EVT-[0-9]{4}$"), ("PRD_ID", r"^PRD-[0-9]{2}$"), ("STG_ID", r"^STG-[0-9]{2}$")]),
    ("26_Account_Event_Alignment.csv", "arc_account_event_alignment", "ARC_ID", [], [], []),
    ("27_Transient_Alignment.csv", "arc_transient_alignment", "TRN_ID", [], [], []),
    ("28_Accounting_Archetypes.csv", "arc_accounting_archetype", "ARC_ID", [], [], [("ARC_ID", r"^[A-Z_]+$")]),
    ("29_IFRS_vs_US_GAAP_Diffs.csv", "arc_gaap_diff", "ARC_ID", [], [], []),
    ("30_Finance_Taxonomy_L1_L6.csv", "fpr_finance_taxonomy", "FPR_ID", [], [], [("FPR_ID", r"^FPR-[AN][0-9]{3}$")]),
    ("31_Transient_Movements.csv", "trn_transient_movement", "TRN_ID",
     [("FPR_ID", "fpr_finance_taxonomy", "FPR_ID")], [], [("TRN_ID", r"^TRN-[0-9]{3}$")]),
    ("32_Inter_Product_LOB.csv", "xpl_inter_product", "XPL_ID",
     [("FPR_ID", "fpr_finance_taxonomy", "FPR_ID")], [], [("XPL_ID", r"^XPL-[0-9]{3}$")]),
    ("33_FP_A_Drivers.csv", "drv_fpa_driver", "DRV_ID",
     [("PRD_ID", "prd_product_master", "PRD_ID")], [], [("DRV_ID", r"^DRV-[0-9]{3}$")]),
    ("34_Consulting_Scenarios.csv", "csc_consulting_scenario", "CSC_ID", [], [], [("CSC_ID", r"^CSC-[0-9]{2}$")]),
    ("35_Consulting_FA_Tie.csv", "csc_consulting_fa_tie", None, [], [], []),
    ("36_Fixed_Assets_Lifecycle.csv", "fal_fixed_asset_lifecycle", "FAL_ID", [], [], [("FAL_ID", r"^FAL-[0-9]{2}$")]),
    ("37_Inter_Entity_Expense.csv", "iex_inter_entity_expense", "IEX_ID", [], [], [("IEX_ID", r"^IEX-[0-9]{2}$")]),
    ("38_Mapping_Review.csv", "meta_mapping_review", None, [], [], []),
    ("39_Automated_Checks.csv", "meta_automated_checks", "Check", [], [], []),
]

import re
from dataclasses import dataclass


@dataclass
class Sheet:
    file: str
    table: str
    pk: str | None
    fks: list
    ints: list
    checks: list


def sanitize(name: str) -> str:
    """Workbook headers have spaces, slashes, ampersands, dashes: make them queryable."""
    cleaned = re.sub(r"[^0-9a-zA-Z]+", "_", name.strip()).strip("_").lower()
    return cleaned or "col"


def quoted(name: str) -> str:
    return "`" + name.replace("`", "``") + "`"


spark.sql(f"CREATE CATALOG IF NOT EXISTS {quoted(CATALOG)}")
spark.sql(f"CREATE SCHEMA IF NOT EXISTS {quoted(CATALOG)}.{quoted(SCHEMA)}")

from pyspark.sql import functions as F, types as T

failures = []
for spec in SHEETS:
    sheet = Sheet(*spec)
    raw = (spark.read.option("header", True).option("encoding", "UTF-8")
           .csv(f"{VOLUME_PATH}/{sheet.file}"))
    exprs = []
    header_cols = raw.columns
    for column in header_cols:
        target = sanitize(column)
        cast = F.col(quoted(column)).cast("int") if column in sheet.ints else F.col(quoted(column)).cast("string")
        exprs.append(cast.alias(target))
    df = raw.select(*exprs)

    table = f"{CATALOG}.{SCHEMA}.{sheet.table}"
    spark.sql(f"DROP TABLE IF EXISTS {table}")
    df.write.format("delta").mode("overwrite").saveAsTable(table)

    if sheet.pk and sheet.pk in header_cols:
        pk_col = sanitize(sheet.pk)
        spark.sql(f"ALTER TABLE {table} ALTER COLUMN {quoted(pk_col)} SET NOT NULL")
        try:
            spark.sql(
                f"ALTER TABLE {table} ADD CONSTRAINT pk_{sheet.table} PRIMARY KEY ({quoted(pk_col)})")
        except Exception as error:  # noqa: BLE001 - PK/FK constraints are informational on some runtimes
            print(f"note: pk constraint skipped on {sheet.table}: {error}")
    for child_col, parent_table, parent_col in sheet.fks:
        parent_col_sanitized = sanitize(parent_col)
        try:
            spark.sql(
                f"ALTER TABLE {table} ADD CONSTRAINT fk_{sheet.table}_{child_col.lower()} "
                f"FOREIGN KEY ({quoted(sanitize(child_col))}) REFERENCES "
                f"{CATALOG}.{SCHEMA}.{parent_table} ({quoted(parent_col_sanitized)})")
        except Exception as error:  # noqa: BLE001
            print(f"note: fk constraint skipped on {sheet.table}.{child_col}: {error}")
    for check_col, pattern in sheet.checks:
        col_name = sanitize(check_col)
        # Rely on the registry data itself when a column was not carried into this sheet.
        if col_name not in df.columns:
            continue
        try:
            spark.sql(
                f"ALTER TABLE {table} ADD CONSTRAINT chk_{sheet.table}_{col_name} "
                f"CHECK ({quoted(col_name)} RLIKE '{pattern}')")
        except Exception as error:  # noqa: BLE001
            failures.append(f"check failed on {sheet.table}.{col_name}: {error}")

    print(f"built {table}: {df.count()} rows, {len(header_cols)} columns")

if failures:
    raise RuntimeError("Constraint failures: " + "; ".join(failures))
print(f"Registry built: {CATALOG}.{SCHEMA} with {len(SHEETS)} tables from {VOLUME_PATH}")
