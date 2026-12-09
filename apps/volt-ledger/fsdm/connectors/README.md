# Enterprise connector source schemas — banking reference map

Full column-level source schemas for every enterprise application the FSDM
model integrates with. Each application has one file; this README maps them
onto the Databricks **Banking reference architecture** (sources → ingest →
medallion → serve → consumers) so the landscape reads the same way.

All connectors are `status: MOCK` — these files are the real blueprint
(table names, columns, grains, FSDM anchors) for when adapters get built.
No live connection exists yet.

## The banking architecture, replicated for our connectors

| Architecture band | Databricks banking view | Our equivalent |
|---|---|---|
| **Sources** | Core banking, cards & payments, interbank messaging, digital channels, banking CRM, fin-crime/AML, risk & finance, open banking, federation (EDW/operational DB) | The 8 connectors below + `CONN-DATABRICKS` (FSDM host) + `CONN-OSFI-OD` (regulatory data) |
| **Ingest** | Lakeflow Connect, Auto Loader, Zerobus | `ent_d_connector.v_integration_pattern` (API_PULL / FILE_DROP / STREAM / MCP_TOOL) per connector file |
| **Bronze** | Raw core and channel logs | Each connector file's raw tables land as-is into the provisioning area (`pv_land`) |
| **Silver** | Conformed customers and accounts | FSDM standardisation: `fsi_d_contract`, `fct_event`, `fct_position`, `dim_*` |
| **Gold** | NIM, NPL, liquidity ratios | `fct_journal`, `fct_gl_balance` and the derived books in `engine.py` |
| **Serve** | SQL warehouses, Lakebase, Model Serving, AI Search | `volt.databricks.query_fsdm` MCP tool + Finance Studio snapshot |
| **Consumers** | BI, partners/networks, regulatory, writeback | Consumers layer in the console tech view (CFO/board, regulators, business units, auditors) |

## Source domain → connector file

| Banking source domain | Connector | File | Modules covered |
|---|---|---|---|
| Core banking / ERP GL | CONN-ORA-ERP | `oracle_erp.md` | GL, XLA subledger, AP, AR, Billing, Expenses, Fixed Assets (57 tables) |
| ERP GL (alternate) | CONN-S4HANA | `s4hana.md` | FI-GL (ACDOCA universal journal, FAGLFLEXT), FI-AP, FI-AR, FI-AA, FI-BL, CO, SD, MM, HR |
| Consolidation / close | CONN-ORA-EPM | `oracle_epm.md` | FCCS, ARCS, TRCS, PCMCS, data management |
| Consolidation (alternate) | CONN-ONESTREAM | `onestream.md` | Consolidation, close, reporting, planning, tax, account recs, file drops |
| FP&A planning | CONN-ANAPLAN | `anaplan.md` | Models, modules, line items, lists, versions, imports/exports |
| Workforce / HCM + FM | CONN-WORKDAY | `workday.md` | HCM (org, worker, position, comp), payroll cost ledger, financial management RaaS reports |
| Banking CRM | CONN-SALESFORCE | `salesforce.md` | Account/Contact/Household, Opportunity/Quote/Order/Contract, Case, Product2, Bulk API jobs |
| Insurance core | CONN-GUIDEWIRE | `guidewire.md` | PolicyCenter, BillingCenter, ClaimCenter full entity sets |
| Data platform (host) | CONN-DATABRICKS | FSDM schema itself | `schema.sql` — canonical host, MCP read path |
| Regulatory data | CONN-OSFI-OD | OSFI Open Data (CKAN) | Public returns catalogue, read-only |

## FSDM anchors used across all files

| Anchor | Fed by |
|---|---|
| `fct_journal` | GL journals (GL_JE_LINES, XLA_JE_LINES, ACDOCA, FCCS_JOURNAL_ENTRY, Workday journals) |
| `fct_gl_balance` | Period totals (GL_BALANCES, FAGLFLEXT, FCCS_TB, OneStream cubes, Anaplan modules, payroll ledger) |
| `fct_event` | Invoices, receipts, payments, claims, opportunities, orders |
| `fct_position` | Contract/position-bearing extracts (policies, POs, schedules) |
| `fsi_d_contract` | Accounts, customers, policies, orders, contracts |
| `fsdm_d_control` | Reconciliations, workflows, close tasks, audit/job objects |
| `dim_org_unit` | Org hierarchies (Workday, S/4HANA org units) |
| `dim_product` | Product masters (Anaplan lists, Salesforce Product2, S/4HANA material/customer) |
| `fsdm_d_disclosure` | Regulatory catalogue metadata (OSFI) |

## File format (identical in every connector file)

```
# <System> — full source schema reference
# connector: CONN-XXX | status: MOCK | pattern: ... | direction: ... | auth: ...
## Module: <name>
### <TABLE>
- grain: one row per ...
- fsdm_anchor: <anchor>
| column | type | null | key | fsdm mapping | note |
...
## FSDM anchor summary
```
