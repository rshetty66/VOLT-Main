# Oracle EPM Cloud — full source schema reference
# connector: CONN-ORA-EPM | status: MOCK | pattern: API_PULL | direction: BIDIRECTIONAL | auth: OAuth2 REST

## Module: FCCS — Financial Consolidation and Close

### FCCS_TB (Trial Balance loads)
- grain: one row per Account x Entity x Scenario x Period x movement amount loaded
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TB_ID | NUMBER(19) | N | PK | load_batch_sk | surrogate for the load batch |
| SCENARIO_ID | NUMBER(19) | N | FK(FCCS_SCENARIO) | n_scenario_sk | maps to dim_scenario |
| ENTITY_ID | NUMBER(19) | N | FK(FCCS_ENTITY) | n_org_sk | maps to dim_org_unit |
| ACCOUNT_ID | NUMBER(19) | N | FK(FCCS_ACCOUNT) | n_account_sk | maps to dim_account |
| PERIOD_ID | NUMBER(19) | N | FK(FCCS_PERIOD) | n_period_sk | maps to dim_time |
| LEDGER_ID | NUMBER(19) | N | FK(FCCS_LEDGER) | n_ledger_sk | |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | maps to dim_currency |
| AMOUNT | NUMBER(38,10) | N | | balance_amt | trial balance amount |
| AMOUNT_YTD | NUMBER(38,10) | Y | | balance_ytd_amt | year-to-date amount |
| DATA_SOURCE | VARCHAR2(30) | N | | source_system_cd | e.g. 'FusionGL', 'Manual' |
| LOAD_RULE_NAME | VARCHAR2(100) | Y | | load_rule_nm | data management rule |
| LOAD_STATUS | VARCHAR2(30) | N | | load_status_cd | Running/Completed/Failed |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |
| LAST_UPDATED_BY | VARCHAR2(100) | Y | | updated_by_nm | |
| LAST_UPDATED_DATE | DATE | Y | | updated_dt | |

### FCCS_JOURNAL_ENTRY
- grain: one row per journal line (journal x line number)
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JOURNAL_ID | NUMBER(19) | N | PK | journal_sk | |
| JOURNAL_LINE_NUM | NUMBER(10) | N | PK | journal_line_num | composite key with JOURNAL_ID |
| PERIOD_ID | NUMBER(19) | N | FK(FCCS_PERIOD) | n_period_sk | |
| SCENARIO_ID | NUMBER(19) | N | FK(FCCS_SCENARIO) | n_scenario_sk | |
| ENTITY_ID | NUMBER(19) | N | FK(FCCS_ENTITY) | n_org_sk | |
| LEDGER_ID | NUMBER(19) | N | FK(FCCS_LEDGER) | n_ledger_sk | |
| ACCOUNT_ID | NUMBER(19) | N | FK(FCCS_ACCOUNT) | n_account_sk | |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| ENTERED_DEBIT | NUMBER(38,10) | Y | | debit_amt | |
| ENTERED_CREDIT | NUMBER(38,10) | Y | | credit_amt | |
| ACCOUNTED_DEBIT | NUMBER(38,10) | Y | | debit_ledger_amt | |
| ACCOUNTED_CREDIT | NUMBER(38,10) | Y | | credit_ledger_amt | |
| JOURNAL_STATUS | VARCHAR2(30) | N | | approval_status_cd | Unposted/Posted/Reversed |
| JOURNAL_TYPE | VARCHAR2(30) | Y | | journal_type_cd | Regular/Adjustment/Reversing |
| BALANCING_SEGMENT | VARCHAR2(100) | Y | | balancing_seg_cd | |
| DESCRIPTION | VARCHAR2(240) | Y | | journal_desc_tx | |
| POSTED_DATE | DATE | Y | | posted_dt | |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

### FCCS_INTERCOMPANY
- grain: one row per intercompany transaction match pair
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| IC_TRANS_ID | NUMBER(19) | N | PK | ic_trans_sk | |
| PERIOD_ID | NUMBER(19) | N | FK(FCCS_PERIOD) | n_period_sk | |
| SELLER_ENTITY_ID | NUMBER(19) | N | FK(FCCS_ENTITY) | n_org_sk | seller side org |
| BUYER_ENTITY_ID | NUMBER(19) | N | FK(FCCS_ENTITY) | n_org_sk | buyer side org (paired row) |
| IC_ACCOUNT_ID | NUMBER(19) | N | FK(FCCS_ACCOUNT) | n_account_sk | |
| IC_PARTNER_ID | NUMBER(19) | N | FK(FCCS_IC_PARTNER) | n_ic_partner_sk | |
| AMOUNT | NUMBER(38,10) | N | | ic_amount_amt | |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| MATCH_STATUS | VARCHAR2(30) | N | | match_status_cd | Matched/Unmatched/Disputed |
| ELIMINATION_STATUS | VARCHAR2(30) | N | | elim_status_cd | |
| TRANSACTION_TYPE | VARCHAR2(60) | Y | | ic_type_cd | Sale/Loan/Dividend |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

### FCCS_ELIMINATION
- grain: one row per elimination set x account x entity x period
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ELIM_ID | NUMBER(19) | N | PK | elim_sk | |
| ELIM_SET_ID | NUMBER(19) | N | FK(FCCS_ELIM_SET) | elim_set_sk | |
| PERIOD_ID | NUMBER(19) | N | FK(FCCS_PERIOD) | n_period_sk | |
| SCENARIO_ID | NUMBER(19) | N | FK(FCCS_SCENARIO) | n_scenario_sk | |
| ENTITY_ID | NUMBER(19) | N | FK(FCCS_ENTITY) | n_org_sk | |
| ACCOUNT_ID | NUMBER(19) | N | FK(FCCS_ACCOUNT) | n_account_sk | elimination account |
| ELIM_AMOUNT | NUMBER(38,10) | N | | elim_amt | signed elimination amount |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| ELIM_TYPE | VARCHAR2(60) | Y | | elim_type_cd | IC/Investment/Capital |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

### FCCS_OWNERSHIP
- grain: one row per entity x period x ownership percentage record
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| OWNERSHIP_ID | NUMBER(19) | N | PK | control_sk | |
| ENTITY_ID | NUMBER(19) | N | FK(FCCS_ENTITY) | n_org_sk | subsidiary |
| PARENT_ENTITY_ID | NUMBER(19) | N | FK(FCCS_ENTITY) | parent_org_sk | parent |
| PERIOD_ID | NUMBER(19) | N | FK(FCCS_PERIOD) | n_period_sk | |
| OWNERSHIP_PCT | NUMBER(9,6) | N | | ownership_pct | 0–1 fraction |
| CONSOLIDATION_PCT | NUMBER(9,6) | N | | consolidation_pct | |
| CONSOLIDATION_METHOD | VARCHAR2(30) | N | | consolidation_method_cd | Full/Proportional/Excluded |
| CONTROL_FLAG | VARCHAR2(1) | N | | control_flag | Y/N |
| EFFECTIVE_START_DATE | DATE | N | | effective_from_dt | |
| EFFECTIVE_END_DATE | DATE | Y | | effective_to_dt | |

### FCCS_MOVEMENT
- grain: one row per Account x Entity x Scenario x Period x Movement dimension member
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MOVEMENT_ID | NUMBER(19) | N | PK | movement_sk | |
| SCENARIO_ID | NUMBER(19) | N | FK(FCCS_SCENARIO) | n_scenario_sk | |
| ENTITY_ID | NUMBER(19) | N | FK(FCCS_ENTITY) | n_org_sk | |
| ACCOUNT_ID | NUMBER(19) | N | FK(FCCS_ACCOUNT) | n_account_sk | |
| PERIOD_ID | NUMBER(19) | N | FK(FCCS_PERIOD) | n_period_sk | |
| MOVEMENT_MEMBER_ID | NUMBER(19) | N | FK(FCCS_MOVEMENT_DIM) | n_movement_sk | custom movement member |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| AMOUNT | NUMBER(38,10) | N | | balance_amt | movement amount |
| AMOUNT_TYPE | VARCHAR2(30) | Y | | balance_type_cd | Actual/Budget/Forecast |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

## Module: ARCS — Account Reconciliation

### ARCS_RECONCILIATIONS
- grain: one row per reconciliation (profile x period)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RECON_ID | NUMBER(19) | N | PK | control_sk | |
| PROFILE_ID | NUMBER(19) | N | FK(ARCS_PROFILES) | profile_sk | |
| PERIOD_ID | NUMBER(19) | N | | n_period_sk | |
| LEDGER_ID | NUMBER(19) | N | | n_ledger_sk | |
| ACCOUNT_ID | NUMBER(19) | N | | n_account_sk | reconciled account |
| ENTITY_ID | NUMBER(19) | N | | n_org_sk | |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| SYSTEM_BALANCE | NUMBER(38,10) | N | | system_balance_amt | GL-side balance |
| SUBLEDGER_BALANCE | NUMBER(38,10) | Y | | subledger_balance_amt | source-side balance |
| DIFFERENCE_AMOUNT | NUMBER(38,10) | Y | | recon_diff_amt | computed difference |
| RECON_STATUS | VARCHAR2(30) | N | | recon_status_cd | Certified/Balanced/Investigating |
| RECON_METHOD | VARCHAR2(30) | Y | | recon_method_cd | Auto/Manual |
| CERTIFIED_BY | VARCHAR2(100) | Y | | certified_by_nm | |
| CERTIFIED_DATE | DATE | Y | | certified_dt | |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

### ARCS_TRANSACTIONS
- grain: one row per reconciliation transaction/explanation line
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TRANS_ID | NUMBER(19) | N | PK | recon_trans_sk | |
| RECON_ID | NUMBER(19) | N | FK(ARCS_RECONCILIATIONS) | control_sk | parent recon |
| PERIOD_ID | NUMBER(19) | N | | n_period_sk | |
| TRANS_TYPE | VARCHAR2(60) | N | | recon_trans_type_cd | Explanation/Adjustment/Carryforward |
| ACCOUNT_ID | NUMBER(19) | Y | | n_account_sk | |
| AMOUNT | NUMBER(38,10) | N | | recon_trans_amt | signed amount |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| DESCRIPTION | VARCHAR2(240) | Y | | recon_trans_desc_tx | |
| AGING_BUCKET | VARCHAR2(30) | Y | | aging_bucket_cd | 0-30/31-60/... |
| TRANSACTION_DATE | DATE | Y | | trans_dt | |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

### ARCS_FORMATS
- grain: one row per reconciliation format definition
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| FORMAT_ID | NUMBER(19) | N | PK | control_sk | |
| FORMAT_NAME | VARCHAR2(100) | N | | control_name_tx | |
| FORMAT_TYPE | VARCHAR2(30) | N | | control_type_cd | Balance/Transaction/Auto |
| LEDGER_ID | NUMBER(19) | N | | n_ledger_sk | |
| CURRENCY_TYPE | VARCHAR2(30) | Y | | currency_type_cd | Entered/Functional |
| INSTRUCTIONS | VARCHAR2(4000) | Y | | control_instr_tx | |
| ACTIVE_FLAG | VARCHAR2(1) | N | | active_flag | |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

### ARCS_PROFILES
- grain: one row per reconciliation profile (account x currency x period assignment)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PROFILE_ID | NUMBER(19) | N | PK | control_sk | |
| PROFILE_NAME | VARCHAR2(100) | N | | control_name_tx | |
| FORMAT_ID | NUMBER(19) | N | FK(ARCS_FORMATS) | format_sk | |
| ACCOUNT_ID | NUMBER(19) | N | | n_account_sk | |
| ENTITY_ID | NUMBER(19) | N | | n_org_sk | |
| CURRENCY_CODE | VARCHAR2(15) | Y | | n_currency_sk | |
| LEDGER_ID | NUMBER(19) | N | | n_ledger_sk | |
| FREQUENCY | VARCHAR2(30) | N | | recon_freq_cd | Daily/Monthly/Quarterly |
| PREPARER_ID | VARCHAR2(100) | Y | | preparer_nm | |
| REVIEWER_ID | VARCHAR2(100) | Y | | reviewer_nm | |
| APPROVER_ID | VARCHAR2(100) | Y | | approver_nm | |
| ACTIVE_FLAG | VARCHAR2(1) | N | | active_flag | |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

## Module: TRCS — Tax Provision

### TRCS_TAX_PROVISION
- grain: one row per entity x period x tax provision line (account/line item)
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PROVISION_ID | NUMBER(19) | N | PK | tax_prov_sk | |
| ENTITY_ID | NUMBER(19) | N | FK(FCCS_ENTITY) | n_org_sk | |
| PERIOD_ID | NUMBER(19) | N | | n_period_sk | |
| SCENARIO_ID | NUMBER(19) | N | | n_scenario_sk | typically Tax scenario |
| LINE_ITEM_ID | NUMBER(19) | N | | n_account_sk | tax line item (ETR component) |
| JURISDICTION_ID | NUMBER(19) | Y | | n_jurisdiction_sk | country/region |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| CURRENT_TAX | NUMBER(38,10) | Y | | current_tax_amt | |
| DEFERRED_TAX | NUMBER(38,10) | Y | | deferred_tax_amt | |
| TOTAL_PROVISION | NUMBER(38,10) | Y | | total_tax_provision_amt | |
| ETR_CONTRIBUTION | NUMBER(9,6) | Y | | etr_contrib_pct | rate impact |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

### TRCS_TEMPORARY_DIFFERENCES
- grain: one row per entity x period x temporary difference category
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TD_ID | NUMBER(19) | N | PK | control_sk | |
| ENTITY_ID | NUMBER(19) | N | | n_org_sk | |
| PERIOD_ID | NUMBER(19) | N | | n_period_sk | |
| TD_CATEGORY_ID | NUMBER(19) | N | | td_category_sk | e.g. Depreciation, Accruals |
| BOOK_AMOUNT | NUMBER(38,10) | Y | | book_amt | |
| TAX_AMOUNT | NUMBER(38,10) | Y | | tax_amt | |
| TEMP_DIFF_AMOUNT | NUMBER(38,10) | Y | | temp_diff_amt | book − tax basis |
| DTA_AMOUNT | NUMBER(38,10) | Y | | dta_amt | deferred tax asset |
| DTL_AMOUNT | NUMBER(38,10) | Y | | dtl_amt | deferred tax liability |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

### TRCS_NOL
- grain: one row per entity x jurisdiction x NOL carryforward record
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| NOL_ID | NUMBER(19) | N | PK | control_sk | |
| ENTITY_ID | NUMBER(19) | N | | n_org_sk | |
| JURISDICTION_ID | NUMBER(19) | N | | n_jurisdiction_sk | |
| PERIOD_ID | NUMBER(19) | N | | n_period_sk | as-of period |
| NOL_ORIGIN_YEAR | NUMBER(10) | N | | nol_origin_year | year NOL arose |
| NOL_BEGIN_BALANCE | NUMBER(38,10) | N | | nol_begin_amt | |
| NOL_ADDITIONS | NUMBER(38,10) | Y | | nol_addition_amt | |
| NOL_UTILIZED | NUMBER(38,10) | Y | | nol_utilized_amt | |
| NOL_EXPIRING | NUMBER(38,10) | Y | | nol_expired_amt | |
| NOL_END_BALANCE | NUMBER(38,10) | N | | nol_end_amt | |
| EXPIRY_YEAR | NUMBER(10) | Y | | nol_expiry_year | null if indefinite |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| CREATED_DATE | DATE | N | | created_dt | |

### TRCS_VALUATION_ALLOWANCE
- grain: one row per entity x jurisdiction x period x VA component
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| VA_ID | NUMBER(19) | N | PK | control_sk | |
| ENTITY_ID | NUMBER(19) | N | | n_org_sk | |
| JURISDICTION_ID | NUMBER(19) | N | | n_jurisdiction_sk | |
| PERIOD_ID | NUMBER(19) | N | | n_period_sk | |
| VA_COMPONENT | VARCHAR2(60) | N | | va_component_cd | Positive/Negative evidence |
| BEGIN_BALANCE | NUMBER(38,10) | N | | va_begin_amt | |
| CHANGE_AMOUNT | NUMBER(38,10) | Y | | va_change_amt | |
| END_BALANCE | NUMBER(38,10) | N | | va_end_amt | |
| DTA_OFFSET_AMOUNT | NUMBER(38,10) | Y | | dta_offset_amt | VA applied against DTA |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

## Module: PCMCS — Profitability and Cost Management

### PCMCS_BALANCE
- grain: one row per POV (Account x Entity x Scenario x Period x driver members) balance
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| BALANCE_ID | NUMBER(19) | N | PK | balance_sk | |
| POV_ID | NUMBER(19) | N | | pov_sk | point-of-view key |
| ACCOUNT_ID | NUMBER(19) | N | | n_account_sk | expense/revenue account |
| ENTITY_ID | NUMBER(19) | N | | n_org_sk | |
| SCENARIO_ID | NUMBER(19) | N | | n_scenario_sk | |
| PERIOD_ID | NUMBER(19) | N | | n_period_sk | |
| DRIVER_MEMBER_ID | NUMBER(19) | Y | | n_driver_sk | cost driver dimension member |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| AMOUNT | NUMBER(38,10) | N | | balance_amt | allocated amount |
| QUANTITY | NUMBER(38,10) | Y | | quantity_amt | driver quantity |
| UNIT_COST | NUMBER(38,10) | Y | | unit_cost_amt | rate |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

### PCMCS_ACTIVITY (Activity cube)
- grain: one row per Activity dimension member x POV (activity driver records)
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ACTIVITY_ID | NUMBER(19) | N | PK | activity_sk | |
| ACTIVITY_MEMBER_ID | NUMBER(19) | N | FK(PCMCS_ACTIVITY_DIM) | n_activity_sk | activity dimension member |
| ENTITY_ID | NUMBER(19) | N | | n_org_sk | |
| PERIOD_ID | NUMBER(19) | N | | n_period_sk | |
| SCENARIO_ID | NUMBER(19) | N | | n_scenario_sk | |
| DRIVER_QUANTITY | NUMBER(38,10) | Y | | driver_qty_amt | total driver volume |
| ALLOCATED_COST | NUMBER(38,10) | Y | | allocated_cost_amt | |
| RATE | NUMBER(38,10) | Y | | rate_amt | cost per unit of driver |
| CURRENCY_CODE | VARCHAR2(15) | N | | n_currency_sk | |
| CREATED_DATE | DATE | N | | created_dt | |

## Module: EPM Data Management (load/audit tables)

### EPM_DM_LOAD (FDMEE/EPM Automate load log)
- grain: one row per data load rule execution
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| LOAD_ID | NUMBER(19) | N | PK | control_sk | |
| LOAD_RULE_NAME | VARCHAR2(100) | N | | load_rule_nm | |
| LOCATION | VARCHAR2(100) | N | | location_nm | inbox location |
| PERIOD | VARCHAR2(30) | N | | n_period_sk | target period |
| CATEGORY | VARCHAR2(100) | Y | | category_nm | mapping category |
| SOURCE_SYSTEM | VARCHAR2(60) | Y | | source_system_cd | |
| STATUS | VARCHAR2(30) | N | | load_status_cd | Succeeded/Failed/Running |
| ROWS_READ | NUMBER(19) | Y | | rows_read_ct | |
| ROWS_REJECTED | NUMBER(19) | Y | | rows_rejected_ct | |
| START_TIME | DATE | N | | load_start_dt | |
| END_TIME | DATE | Y | | load_end_dt | |
| RUN_BY | VARCHAR2(100) | N | | created_by_nm | |

### EPM_DM_LOAD_DETAIL
- grain: one row per rejected/loaded source row within a load
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| DETAIL_ID | NUMBER(19) | N | PK | control_sk | |
| LOAD_ID | NUMBER(19) | N | FK(EPM_DM_LOAD) | load_batch_sk | parent load |
| SOURCE_LINE_NUM | NUMBER(19) | N | | source_line_num | |
| SOURCE_DATA | VARCHAR2(4000) | Y | | source_data_tx | raw row payload |
| ERROR_MESSAGE | VARCHAR2(4000) | Y | | error_msg_tx | reject reason |
| STATUS | VARCHAR2(30) | N | | row_status_cd | Rejected/Loaded |
| CREATED_DATE | DATE | N | | created_dt | |

### EPM_DM_MAPPING (dimension member mappings)
- grain: one row per source-to-target member mapping per dimension
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MAPPING_ID | NUMBER(19) | N | PK | control_sk | |
| DIMENSION_NAME | VARCHAR2(80) | N | | dimension_nm | Account/Entity/Product/... |
| SOURCE_VALUE | VARCHAR2(255) | N | | source_value_tx | |
| TARGET_VALUE | VARCHAR2(255) | N | | target_value_tx | |
| LOCATION | VARCHAR2(100) | N | | location_nm | |
| MAP_STATUS | VARCHAR2(30) | N | | map_status_cd | Active/Inactive |
| CREATED_BY | VARCHAR2(100) | N | | created_by_nm | |
| CREATED_DATE | DATE | N | | created_dt | |

## FSDM anchor summary
- fct_gl_balance ← FCCS_TB, FCCS_MOVEMENT, PCMCS_BALANCE, PCMCS_ACTIVITY, TRCS_TAX_PROVISION
- fct_journal ← FCCS_JOURNAL_ENTRY, FCCS_INTERCOMPANY, FCCS_ELIMINATION, ARCS_TRANSACTIONS
- fsdm_d_control ← FCCS_OWNERSHIP, ARCS_RECONCILIATIONS, ARCS_FORMATS, ARCS_PROFILES, TRCS_TEMPORARY_DIFFERENCES, TRCS_NOL, TRCS_VALUATION_ALLOWANCE, EPM_DM_LOAD, EPM_DM_LOAD_DETAIL, EPM_DM_MAPPING
- fct_event ← (none direct; EPM_DM_LOAD start/end times feed load events)
- fct_position ← (none)
- fsi_d_contract ← (none)
- dim_org_unit ← FCCS entity columns across modules
- dim_product ← (none; PCMCS driver members are closest analog)
- fsdm_d_disclosure ← TRCS rate/ETR fields (unmapped placeholder)
