# Databricks Free Edition integration (optional)

> Verified 2026-11-28 against docs.databricks.com. Re-check before each
> release: Free Edition capabilities, quotas, and limits change.

Legacy Databricks Community Edition was retired in 2025 and replaced by
**Databricks Free Edition**. Free Edition is intended for **learning and
experimentation only**: quota-limited, serverless-only compute, and
**non-commercial** use. Do not use it for production or client delivery, and
do not present it as such.

## What this repo provides

- `notebooks/databricks_free_edition_setup.py` - importable notebook that
  creates the `main.ftstudio_demo` schema, defines all 20 demo tables, and
  shows representative read-only SQL workflows (close readiness, recon
  aging, variance, ECL).
- Schema parity: the notebook's DDL matches the local SQLite store in
  `src/ftstudio/seed/store.py`, so the demo and Databricks paths share one
  data contract.
- Configuration in `.env.example` for host, HTTP path, catalog, and token.
  The connector is behind feature/config checks; the local demo **works
  with no Databricks configuration at all**.

## Setup (your own workspace)

1. Create a Databricks Free Edition workspace (non-commercial use only).
2. Generate a personal access token; export it as `DATABRICKS_ACCESS_TOKEN`
   in your local `.env` - never commit it.
3. Set `DATABRICKS_HOST` and `DATABRICKS_HTTP_PATH` (serverless SQL
   warehouse) and run the notebook.
4. Load the CSVs exported by `python scripts/seed_demo.py` into a Unity
   Catalog volume and run the notebook's load cell.

## Boundaries

- The Databricks integration is a **documented interface**, not an
  implemented/verified connector: model serving availability, quotas,
  supported models, and permissions vary by workspace and change over time.
- Model API endpoints exposed by a workspace would be reached through the
  same provider-agnostic layer (OpenAI-compatible adapter), never hardcoded.
- Graceful handling: missing configuration, quota errors, and
  unsupported-serverless features degrade to the local demo; nothing crashes.

## Enterprise path (documented, not implemented)

Commercial use requires a Databricks commercial workspace plus
institution-grade controls the Free Edition does not provide: identity
(SSO/SCIM), network isolation, compliance certifications, data residency,
monitoring, and operating controls. These are documented as requirements in
docs/roadmap.md and are **not** implied to exist in Free Edition.
