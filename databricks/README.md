# GSIB Registry on Databricks (Unity Catalog)

Rebuilds the master workbook (39 sheets) as a governed Unity Catalog schema:
`finance_lab.registry`. This becomes the single source of truth; the console's
in-memory CSV registry (`apps/volt-console/server/knowledge/gsib/`) stays as the
fast local path, and a future export job regenerates those CSVs from UC so the
two never drift.

Designed to sit beside the finance lab's own FSDM model
(`apps/volt-ledger/fsdm/schema.sql`, 74 tables) in the same catalog later -
registry tables use their domain prefixes (`prd_`, `stg_`, `evt_`, `arc_`,
`fpr_`, `trn_`, `xpl_`, `drv_`, `csc_`, `fal_`, `iex_`, `dim_`, `coa_`,
`key_`, `utf_`, `meta_`) so no name collides with `fsdm_d_*` / `fsdm_f_*`.

## Prerequisites

- A Databricks workspace with Unity Catalog, and permission to create a
  catalog, schemas, volumes and tables.
- A SQL warehouse (any size; the registry is small) for the smoke test.
- Locally: `pip install databricks-sdk` (upload + smoke test).
- Credentials in the environment only: `DATABRICKS_HOST`, `DATABRICKS_TOKEN`.

## Run order

One command (requires a PAT token; builds everything and smoke-tests):

```bash
export DATABRICKS_HOST="https://adb-xxxxxxxx.azuredatabricks.net"
export DATABRICKS_TOKEN="dapi..."
python databricks/20_run_pipeline.py
# notebooks land in /Workspace/Users/<you>/VOLT_Banking by default
# (override with --workspace-dir /Workspace/Users/<you>/<folder>)
```

The pipeline creates the catalog, schema and volume, uploads the CSVs and the
two notebooks, runs ingest -> validate as a job (serverless first; if the
workspace has no serverless for jobs it asks you to run the notebooks on any
all-purpose cluster), then smoke-tests the tables over the SQL API.

Manual equivalent:

```bash
# 1. Push the CSVs into a UC volume (from your machine)
python databricks/00_upload_csvs.py [--catalog finance_lab] [--schema registry]

# 2. In the workspace: run databricks/01_ingest_registry.py as a notebook
#    (or a workflow python task). Creates the catalog/schema, builds all 39
#    tables with PK/FK constraints and enforced CHECK patterns on the ids.

# 3. In the workspace: run databricks/02_validate_registry.py
#    Row counts vs the workbook's own manifest, FK anti-joins, key uniqueness.
#    Raises on any failure - wire it as the workflow's last task.

# 4. Optional, from your machine: smoke test over the SQL API
python databricks/smoke_test.py --warehouse-id <sql-warehouse-http-path>
```

## What gets built

- `finance_lab.registry` - 39 tables:
  - dimensions: `prd_product_master` (26), `stg_lifecycle_stage` (10), 7 COA
    dimension tables, `coa_account` (204), `coa_dimension_rules`,
    `coa_dimension_source_map`, `ledger_attributes`
  - core: `evt_event_catalogue` (394 x 46: dual-GAAP entries, 9-dim COA
    strings, downstream consumption flags, vendor handoffs),
    `arc_accounting_archetype` (75), `arc_posting_rule` (75, Dr/Cr accounts),
    `arc_gaap_diff` (49), `fpr_finance_taxonomy` (152)
  - flows: `trn_transient_movement` (43), `xpl_inter_product` (49),
    `drv_fpa_driver` (84), consulting/fixed-asset/inter-entity sheets
  - keys: `key_cross_system_matrix` (12, join keys + known pitfalls),
    `key_join_chain`, `key_crosswalk` (486), `utf_field_mapping` (40)
  - meta: `meta_manifest`, `meta_readme`, `meta_key_registry`,
    `meta_mapping_review`, `meta_automated_checks`
- `{catalog}_{schema}_files` schema with a MANAGED volume holding the raw CSVs.

Column names are sanitized to snake_case on landing (workbook headers contain
spaces, slashes and ampersands); a mapping note lives in the ingest spec.

## Governance notes

- Id formats from the workbook's own Key Registry become enforced CHECK
  constraints (RLIKE) on the core tables - malformed ids fail the ingest.
- PK/FK constraints are declared informationally (Unity Catalog does not
  enforce them on all runtimes); the validation notebook verifies them with
  anti-joins so integrity holds regardless.
- Known workbook gap, declared not hidden: 91 of 394 events have no primary
  system of record. The validator prints it; the lifecycle explorer surfaces
  it as a warning badge.

## Relationship to the console app

`apps/volt-console/server/gsib.ts` parses these same CSVs in-memory with the
same integrity checks - the TypeScript tests
(`apps/volt-console/tests/gsib.test.ts`) and the Databricks validator
(`02_validate_registry.py`) encode the same expectations. If you change the
workbook, re-run: upload -> ingest -> validate -> regenerate the CSVs into
`apps/volt-console/server/knowledge/gsib/` (export job to be added with the
first Databricks-backed feature).
