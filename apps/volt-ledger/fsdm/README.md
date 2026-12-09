# FSDM: the rebuilt finance data model

This directory replaces the retired `fsdf/` pack. It is the single source of the G-SIB finance data model,
the synthetic data generator and the close engine. Nothing here commits data files: all content is
generated on demand (seed 42, deterministic) or uploaded through the ingest facility.

## Files

| File | Role |
|---|---|
| `schema.sql` | Oracle-dialect DDL plus the 9.1 to 9.19 post-load checks. Loads unchanged on enterprise Oracle warehouses; `volt_ledger.fim.to_sqlite` converts it for the offline SQLite fallback. |
| `make_synthetic.py` | Deterministic generator: `build()` returns a `Rows` store; `rows.sql()` renders INSERTs, `rows.csv(dir)` writes per-table CSVs. Models 24 monthly periods, FY2025-FY2026 (`PERIODS`); contracts originated before 2025-01-01 are pre-window stock carried in the opening balances. |
| `engine.py` | Deterministic close engine. Derives journals, balances, translation and gates from the loaded tables. Gate failure raises `RuntimeError`; nothing is left half-posted. |
| `ingest.py` | Upload facility for external flat files (see below). |

## Products covered

Mortgage, CASA and term deposits, credit cards, investments and wealth management, derivatives and repo/
securities lending, borrowings, P&C insurance (policies, coverages, claims, reinsurance) and internal
allocation accounts. Ledgers: IFRS primary, with US GAAP, local GAAP, tax and management as delta ledgers
holding differences only. Reporting currency CAD; entities in Canada, the US, the UK and Japan.

## Libraries carried in the schema

- **Lifecycle events** (`fsi_d_lifecycle_event`): every product family x event type, with trigger,
  accounting treatment, rule reference and a `f_gen_emitted` flag the generator must match (check 9.17).
- **Accounting rules** (`fsdm_d_acct_rule`): effective-dated, versioned, each traceable to a policy.
- **SOX controls** (`fsdm_d_control`, tests, coverage, deficiencies): the financial-controls library.
- **Capability agents** (`fsdm_d_capability_agent`): governed agent definitions (prompt, retrieval scope,
  tool allowlist, model profile, classification ceiling) executed by the GAN harness workflow
  (`gan-planner` to `gan-generator` to `gan-evaluator`), not a bespoke runtime.
- **Finance process taxonomy** (`fsdm_d_process`): four levels - L1 transformation domains (Record to
  Report, Acquire to Retire, FP&A, Treasury, Tax and Compliance, Investor Relations, Source to Pay),
  L2/L3 APQC PCF v8.0 process groups and activities, L4 worked shared-service versus retained examples.
  Each process carries its place on the source-to-report flow (ENTER to STAGE to ORGANIZE to TRANSLATE
  to REPORT to ANALYZE); every report in the catalogue links to a process node. PCF ids come from the
  repository's APQC knowledge file (royalty-free license notice in `fsdm/process_taxonomy.py`).
- **Reports and disclosures** (`fsdm_d_report`, `_report_line`, `fsdm_d_disclosure`, `_disclosure_map`):
  statutory, regulatory, management, profitability and operational reports (the full 291-item reporting
  inventory, categories A to L), and financial statement notes with OSFI Open Data source links
  (`CONN-OSFI-OD`).
- **Enterprise connectors** (`ent_d_connector`, objects, field maps, MCP tools): Oracle ERP, Oracle EPM,
  Workday, OneStream, Anaplan, SAP S/4HANA, Salesforce, Guidewire. Read-only by default.

## The engine pipeline

`run(con)` executes, in order: opening stock for pre-FY contracts (all balance types), business-event
journals from the rule registry, hedge accounting and ECL, IFRS 17 measurement, FX revaluation with CTA,
US GAAP NIH differences (contra: FVOCI reserve 3520, so the delta ledger stays translation-consistent),
tax differences, FTP and overhead allocations - then the 9.x gates:

- 9.1/9.2 referential integrity and DR=CR per event and ledger.
- 9.4/9.5/9.6 GL vs journals; positions x map rules = GL at full segment grain.
- 9.7/9.8 functional and consolidated trial balances net to zero (CTA included).
- 9.9/9.10 delta codes and CTA ties per ledger.
- 9.11 to 9.19 allocations, controls, agents, connectors, rules, lifecycle library, disclosures.

## Upload facility

```bash
# print a template for a loadable table
python -m fsdm.ingest --template --table fsi_d_contract > contract_template.csv

# load a file (delimiter sniffed: , ; | tab); transpose a wide snapshot first
python -m fsdm.ingest --db ledger.db --table fct_position --file positions.csv \
  --transpose n_contract_sk,v_ledger,v_ccy_code
```

Rules: exact column set (order-free), typed coercion with per-row rejection reasons, referential
existence checked against the hosted database, duplicate primary keys rejected not fatal, identity keys
assigned when omitted, one atomic transaction per load. Engine output (`fct_journal`, `fct_gl_balance`,
`fsdm_f_*`) is deliberately not loadable - journals are derived, never a source.

## Databricks Free Edition

`notebooks/databricks_free_edition_setup.py` creates `main.fsdm` and loads every generated table as
Delta, in-notebook, from the same generator. Free Edition is learning and experimentation only
(quota-limited, serverless-only, non-commercial). The local demo needs no Databricks configuration.
