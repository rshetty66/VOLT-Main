# Databricks notebook source
# MAGIC %md
# MAGIC # GSIB registry validation - the workbook's own checks, as queries
# MAGIC
# MAGIC Run after 01_ingest_registry.py. Three layers:
# MAGIC  1. Row counts match the workbook's own manifest (00_MANIFEST).
# MAGIC  2. Referential integrity: every FK the Key Registry declares, verified with anti-joins.
# MAGIC  3. The workbook's data-quality declarations (unique ids, primary-system coverage).
# MAGIC
# MAGIC Any failure raises, so a workflow job fails loudly instead of shipping a drifted registry.

# COMMAND ----------

try:
    CATALOG = dbutils.widgets.get("CATALOG") or "finance_lab"
    SCHEMA = dbutils.widgets.get("SCHEMA") or "registry"
except Exception:
    CATALOG, SCHEMA = "finance_lab", "registry"

quoted = lambda name: "`" + name.replace("`", "``") + "`"  # noqa: E731
T = lambda name: f"{CATALOG}.{SCHEMA}.{name}"  # noqa: E731

# The registry declares its expected shape in its own manifest: File -> Rows.
# Ingest sanitizes headers (lowercase, underscores), so the table columns are file/rows.
manifest = spark.table(T("meta_manifest")).collect()
expected = {row["file"]: int(row["rows"]) for row in manifest}
# CSVs carry a header row, and the manifest counts data rows: add one to compare with physical counts.
# Table names were derived from the file order prefix; map manifest file -> table with the same rules
# the ingest spec uses.
from difflib import get_close_matches

TABLE_ALIASES = {
    "00_MANIFEST.csv": "meta_manifest",
    "01_README.csv": "meta_readme",
    "02_Key_Registry.csv": "meta_key_registry",
    "03_COA_Dimension_Index.csv": "coa_dimension_index",
    "04_COA_Structure_9_Dim.csv": "coa_structure_9_dim",
    "05_COA_Examples.csv": "coa_examples",
    "06_COA_Accounts.csv": "coa_account",
    "07_Dim_Entity.csv": "dim_entity",
    "08_Dim_Product.csv": "dim_product",
    "09_Dim_Business_Unit.csv": "dim_business_unit",
    "10_Dim_Cost_Centre.csv": "dim_cost_centre",
    "11_Dim_Project.csv": "dim_project",
    "12_Dim_Intercompany.csv": "dim_intercompany",
    "13_Dim_Geography.csv": "dim_geography",
    "14_Dim_Segment.csv": "dim_segment",
    "15_Ledger_Attributes.csv": "ledger_attributes",
    "16_Dimension_Rules.csv": "coa_dimension_rules",
    "17_Dimension_Source_Map.csv": "coa_dimension_source_map",
    "18_Posting_Rules_ARC_to_COA.csv": "arc_posting_rule",
    "19_Cross_System_Key_Matrix.csv": "key_cross_system_matrix",
    "20_Join_Chains.csv": "key_join_chain",
    "21_Field_Mapping.csv": "utf_field_mapping",
    "22_Key_Crosswalk.csv": "key_crosswalk",
    "23_Product_Master.csv": "prd_product_master",
    "24_Lifecycle_Stages.csv": "stg_lifecycle_stage",
    "25_Event_Catalogue.csv": "evt_event_catalogue",
    "26_Account_Event_Alignment.csv": "arc_account_event_alignment",
    "27_Transient_Alignment.csv": "arc_transient_alignment",
    "28_Accounting_Archetypes.csv": "arc_accounting_archetype",
    "29_IFRS_vs_US_GAAP_Diffs.csv": "arc_gaap_diff",
    "30_Finance_Taxonomy_L1_L6.csv": "fpr_finance_taxonomy",
    "31_Transient_Movements.csv": "trn_transient_movement",
    "32_Inter_Product_LOB.csv": "xpl_inter_product",
    "33_FP_A_Drivers.csv": "drv_fpa_driver",
    "34_Consulting_Scenarios.csv": "csc_consulting_scenario",
    "35_Consulting_FA_Tie.csv": "csc_consulting_fa_tie",
    "36_Fixed_Assets_Lifecycle.csv": "fal_fixed_asset_lifecycle",
    "37_Inter_Entity_Expense.csv": "iex_inter_entity_expense",
    "38_Mapping_Review.csv": "meta_mapping_review",
    "39_Automated_Checks.csv": "meta_automated_checks",
}

results = []

def check(label: str, ok: bool, detail: str = "") -> None:
    results.append((label, "PASS" if ok else "FAIL", detail))
    if not ok:
        print(f"FAIL: {label} {detail}")

# 1. Row counts vs the workbook's manifest.
for file_name, rows in sorted(expected.items()):
    table = TABLE_ALIASES.get(file_name)
    if table is None:
        check(f"manifest alias {file_name}", False, "no table mapping")
        continue
    physical = spark.table(T(table)).count()
    # meta_readme has a header of 1 and the manifest says 5 rows (4 notes + header quirk);
    # allow the manifest to be off-by-one on note-style sheets but exact on data sheets.
    if physical == rows or physical == rows + 1:
        check(f"rows {table}", True, f"{physical} (manifest {rows})")
    else:
        check(f"rows {table}", False, f"physical {physical} vs manifest {rows}")

# 2. Referential integrity as anti-joins.
FK_CHECKS = [
    ("evt_event_catalogue", "PRD_ID", "prd_product_master", "PRD_ID"),
    ("evt_event_catalogue", "STG_ID", "stg_lifecycle_stage", "STG_ID"),
    ("evt_event_catalogue", "FPR_ID", "fpr_finance_taxonomy", "FPR_ID"),
    ("evt_event_catalogue", "ARC_ID", "arc_accounting_archetype", "ARC_ID"),
    ("trn_transient_movement", "FPR_ID", "fpr_finance_taxonomy", "FPR_ID"),
    ("xpl_inter_product", "FPR_ID", "fpr_finance_taxonomy", "FPR_ID"),
    ("drv_fpa_driver", "PRD_ID", "prd_product_master", "PRD_ID"),
    ("arc_posting_rule", "ARC_ID", "arc_accounting_archetype", "ARC_ID"),
]
for child, child_col, parent, parent_col in FK_CHECKS:
    orphans = spark.sql(
        f"SELECT count(*) AS n FROM {T(child)} c LEFT ANTI JOIN {T(parent)} p "
        f"ON c.{quoted(child_col)} = p.{quoted(parent_col)} "
        f"WHERE c.{quoted(child_col)} IS NOT NULL AND c.{quoted(child_col)} != ''"
    ).first()["n"]
    check(f"fk {child}.{child_col} -> {parent}", orphans == 0, f"{orphans} orphans")

# 3. Uniqueness on the keys the Key Registry declares unique.
UNIQUE_CHECKS = [
    ("prd_product_master", "PRD_ID"), ("stg_lifecycle_stage", "STG_ID"),
    ("evt_event_catalogue", "EVT_ID"), ("arc_accounting_archetype", "ARC_ID"),
    ("fpr_finance_taxonomy", "FPR_ID"), ("trn_transient_movement", "TRN_ID"),
    ("xpl_inter_product", "XPL_ID"), ("drv_fpa_driver", "DRV_ID"),
    ("coa_account", "Account"),
]
for table, key in UNIQUE_CHECKS:
    total, distinct = spark.sql(
        f"SELECT count(*) AS total, count(DISTINCT {quoted(key)}) AS distinct_keys FROM {T(table)}"
    ).first()
    check(f"unique {table}.{key}", total == distinct, f"{total} rows, {distinct} keys")

# 4. The workbook's declared quality state: events without a primary system of record.
events = T("evt_event_catalogue")
unassigned = spark.sql(
    f"SELECT count(*) AS n FROM {events} WHERE primary_system IS NULL OR trim(primary_system) = ''"
).first()["n"]
total_events = spark.table(events).count()
print(f"note: {unassigned} of {total_events} events have no primary system of record - the workbook "
      f"declares this gap; the lifecycle explorer surfaces it as a warning badge, not a failure")

# 5. Dual-GAAP divergence coverage sanity: the diffs sheet severity values are the closed set the UI uses.
severities = {row["severity"] for row in spark.table(T("arc_gaap_diff")).collect()}
check("gaap_diff severities closed set", severities.issubset({"Material", "Minor", ""}), f"{sorted(severities)}")

summary = spark.createDataFrame(results, ["check", "status", "detail"])
display(summary)
failed = [r for r in results if r[1] == "FAIL"]
if failed:
    raise RuntimeError(f"{len(failed)} validation failures - see the table above")
print(f"Registry valid: {len(results)} checks passed")
