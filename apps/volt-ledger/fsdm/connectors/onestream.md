# OneStream — full source schema reference
# connector: CONN-ONESTREAM | status: MOCK | pattern: FILE_DROP | direction: BIDIRECTIONAL | auth: service account
# One file per application. Every module, every object, every column of the OneStream XF platform.

## Module: Cube & Consolidation — cube metadata

### CUBES (Cube definitions)
- grain: one row per cube in a workspace
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CUBE_ID | INT | N | PK | cube_sk | |
| WORKSPACE_ID | INT | N | FK(WORKSPACE) | workspace_sk | |
| NAME | NVARCHAR(255) | N | | control_name_tx | e.g. "General Ledger", "Consolidation" |
| DESCRIPTION | NVARCHAR(1000) | Y | | control_desc_tx | |
| CUBE_TYPE | NVARCHAR(60) | N | | cube_type_cd | General/Consolidation/Reporting/Planning |
| ANONYMIZE_DATA | CHAR(1) | N | | anonymize_flag | Y/N |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_BY | NVARCHAR(255) | N | | created_by_nm | |
| CREATED_ON | DATETIME2 | N | | created_dt | |
| MODIFIED_ON | DATETIME2 | Y | | updated_dt | |

### CUBE_DIMENSIONS (dimension bindings per cube)
- grain: one row per cube x dimension binding
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CUBE_DIM_ID | BIGINT | N | PK | control_sk | |
| CUBE_ID | INT | N | FK(CUBES) | cube_sk | |
| DIMENSION_ID | INT | N | FK(DIMENSIONS) | dimension_sk | Account/Entity/Scenario/Time/Value/UD1-8 |
| DIMENSION_NAME | NVARCHAR(100) | N | | dimension_nm | standard or extensible dimension |
| IS_REQUIRED | CHAR(1) | N | | required_flag | Y/N |
| SORT_ORDER | INT | Y | | sort_order_num | POV column order |

### CUBE_STATES (Cube data states: Account x Entity x Scenario x Time x Value)
- grain: one row per full POV intersection with a stored value (Account x Entity x Scenario x Time x Value, plus extensible dimensions)
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CUBE_STATE_ID | BIGINT | N | PK | balance_sk | surrogate state id |
| CUBE_ID | INT | N | FK(CUBES) | cube_sk | source cube |
| WORKSPACE_ID | INT | N | FK(WORKSPACE) | workspace_sk | |
| ACCOUNT_ID | INT | N | FK(DIM_ACCOUNT) | n_account_sk | maps to dim_account |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | maps to dim_org_unit |
| SCENARIO_ID | INT | N | FK(DIM_SCENARIO) | n_scenario_sk | maps to dim_scenario |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | maps to dim_time |
| VALUE_ID | INT | N | FK(DIM_VALUE) | n_value_sk | Actual/Budget/Forecast/etc |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| AMOUNT | DECIMAL(38,10) | N | | balance_amt | stored cube value |
| QUANTITY | DECIMAL(38,10) | Y | | quantity_amt | if measure is qty |
| ORIGIN_ID | INT | Y | FK(DIM_ORIGIN) | n_origin_sk | Input/Calc/Consolidation |
| FLOW_ID | INT | Y | FK(DIM_FLOW) | n_flow_sk | equity flow member |
| UD1_ID … UD8_ID | INT | Y | FK(extensible dims) | n_ud1_sk … n_ud8_sk | extensible dimension members |
| CREATED_BY | NVARCHAR(255) | N | | created_by_nm | |
| CREATED_ON | DATETIME2 | N | | created_dt | |
| MODIFIED_BY | NVARCHAR(255) | Y | | updated_by_nm | |
| MODIFIED_ON | DATETIME2 | Y | | updated_dt | |

## Module: Cube & Consolidation — intercompany, eliminations, ownership, CTA

### IC_TRANSACTIONS (Intercompany transaction detail)
- grain: one row per intercompany transaction (seller x buyer x account x period)
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| IC_TRANS_ID | BIGINT | N | PK | ic_trans_sk | |
| WORKSPACE_ID | INT | N | | workspace_sk | |
| SCENARIO_ID | INT | N | FK(DIM_SCENARIO) | n_scenario_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| SELLER_ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | seller side org |
| BUYER_ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | buyer side org (paired row) |
| ACCOUNT_ID | INT | N | FK(DIM_ACCOUNT) | n_account_sk | IC account |
| PARTNER_ID | INT | Y | FK(IC_PARTNERS) | n_ic_partner_sk | counterparty dimension member |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| AMOUNT | DECIMAL(38,10) | N | | ic_amount_amt | signed transaction amount |
| TRANSACTION_TYPE | NVARCHAR(60) | Y | | ic_type_cd | Sale/Loan/Dividend/Expense |
| MATCH_STATUS | NVARCHAR(30) | N | | match_status_cd | Matched/Unmatched/Disputed |
| ELIMINATION_STATUS | NVARCHAR(30) | N | | elim_status_cd | Pending/Eliminated |
| DESCRIPTION | NVARCHAR(4000) | Y | | journal_desc_tx | |
| CREATED_BY | NVARCHAR(255) | N | | created_by_nm | |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### IC_MATCH (Intercompany match pairs)
- grain: one row per matched transaction pair (seller row x buyer row)
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MATCH_ID | BIGINT | N | PK | match_sk | |
| SELLER_TRANS_ID | BIGINT | N | FK(IC_TRANSACTIONS) | seller_trans_sk | |
| BUYER_TRANS_ID | BIGINT | N | FK(IC_TRANSACTIONS) | buyer_trans_sk | |
| SCENARIO_ID | INT | N | | n_scenario_sk | |
| TIME_ID | INT | N | | n_period_sk | |
| MATCH_TYPE | NVARCHAR(30) | N | | match_type_cd | Auto/Manual |
| AMOUNT_DIFFERENCE | DECIMAL(38,10) | Y | | match_diff_amt | amount variance within tolerance |
| MATCH_STATUS | NVARCHAR(30) | N | | match_status_cd | Matched/Tolerance/Disputed |
| MATCHED_BY | NVARCHAR(255) | Y | | matched_by_nm | |
| MATCHED_ON | DATETIME2 | Y | | matched_dt | |

### ELIMINATION_SETS (Elimination set definitions)
- grain: one row per elimination set in a cube
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ELIM_SET_ID | INT | N | PK | elim_set_sk | |
| CUBE_ID | INT | N | FK(CUBES) | cube_sk | |
| NAME | NVARCHAR(255) | N | | control_name_tx | e.g. "IC Eliminations" |
| ELIM_TYPE | NVARCHAR(60) | N | | elim_type_cd | IC/Investment/Capital/CTA |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### IC_ELIMINATIONS (Generated elimination entries)
- grain: one row per elimination set x account x entity x period x elimination account
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ELIM_ID | BIGINT | N | PK | elim_sk | |
| ELIM_SET_ID | INT | N | FK(ELIMINATION_SETS) | elim_set_sk | |
| SCENARIO_ID | INT | N | FK(DIM_SCENARIO) | n_scenario_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | parent/consolidation entity |
| ACCOUNT_ID | INT | N | FK(DIM_ACCOUNT) | n_account_sk | elimination account |
| ELIM_AMOUNT | DECIMAL(38,10) | N | | elim_amt | signed elimination amount |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| SOURCE_TRANS_ID | BIGINT | Y | FK(IC_TRANSACTIONS) | source_ic_trans_sk | originating IC transaction |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### OWNERSHIP (Ownership percentages and consolidation methods)
- grain: one row per entity x parent x period ownership record
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| OWNERSHIP_ID | BIGINT | N | PK | control_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | subsidiary |
| PARENT_ENTITY_ID | INT | N | FK(DIM_ENTITY) | parent_org_sk | parent |
| SCENARIO_ID | INT | N | FK(DIM_SCENARIO) | n_scenario_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| OWNERSHIP_PCT | DECIMAL(9,6) | N | | ownership_pct | 0–1 fraction |
| CONSOLIDATION_PCT | DECIMAL(9,6) | N | | consolidation_pct | |
| CONSOLIDATION_METHOD | NVARCHAR(30) | N | | consolidation_method_cd | Full/Proportional/Excluded |
| CONTROL_FLAG | CHAR(1) | N | | control_flag | Y/N |
| EFFECTIVE_START | DATETIME2 | N | | effective_from_dt | |
| EFFECTIVE_END | DATETIME2 | Y | | effective_to_dt | |

### CTA (Cumulative Translation Adjustment)
- grain: one row per entity x scenario x period x CTA account
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CTA_ID | BIGINT | N | PK | balance_sk | |
| SCENARIO_ID | INT | N | FK(DIM_SCENARIO) | n_scenario_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| ACCOUNT_ID | INT | N | FK(DIM_ACCOUNT) | n_account_sk | CTA equity account |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| CTA_AMOUNT | DECIMAL(38,10) | N | | balance_amt | cumulative translation adjustment |
| RATE_TYPE | NVARCHAR(30) | Y | | rate_type_cd | Average/Ending/Historical |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### CONSOLIDATION_CHECKS (Data integrity / consolidation checks)
- grain: one row per check execution per POV (entity x scenario x period)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CHECK_ID | BIGINT | N | PK | control_sk | |
| CHECK_NAME | NVARCHAR(255) | N | | control_name_tx | e.g. "Out of Balance", "IC Difference" |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| SCENARIO_ID | INT | N | FK(DIM_SCENARIO) | n_scenario_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| CHECK_VALUE | DECIMAL(38,10) | Y | | check_value_amt | measured difference |
| TOLERANCE | DECIMAL(38,10) | Y | | tolerance_amt | |
| STATUS | NVARCHAR(30) | N | | check_status_cd | Pass/Fail/Warning |
| RUN_ON | DATETIME2 | N | | created_dt | |

## Module: Close Management — workflow, tasks, certifications

### WORKFLOWS (Workflow channel definitions)
- grain: one row per workflow channel in a workspace
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| WORKFLOW_ID | INT | N | PK | workflow_sk | |
| WORKSPACE_ID | INT | N | | workspace_sk | |
| NAME | NVARCHAR(255) | N | | control_name_tx | e.g. "Monthly Close" |
| CHANNEL_TYPE | NVARCHAR(60) | N | | channel_type_cd | Close/Consolidation/Certification/Reporting |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### WF_UNITS (Workflow processing units)
- grain: one row per workflow unit assignment (Entity x Scenario x Time)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| UNIT_ID | BIGINT | N | PK | control_sk | |
| WORKFLOW_ID | INT | N | FK(WORKFLOWS) | workflow_sk | |
| UNIT_NAME | NVARCHAR(255) | N | | control_name_tx | e.g. "Entity - Scenario - Time" |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| SCENARIO_ID | INT | Y | FK(DIM_SCENARIO) | n_scenario_sk | |
| TIME_ID | INT | Y | FK(DIM_TIME) | n_period_sk | |
| RESPONSIBLE_USER | NVARCHAR(255) | Y | | responsible_nm | |
| STATUS | NVARCHAR(50) | N | | wf_status_cd | NotStarted/InProcess/Certified |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### WF_STEPS (Workflow step definitions and state)
- grain: one row per step per workflow unit
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| STEP_ID | BIGINT | N | PK | control_sk | |
| UNIT_ID | BIGINT | N | FK(WF_UNITS) | unit_sk | |
| WORKFLOW_ID | INT | N | FK(WORKFLOWS) | workflow_sk | |
| STEP_NAME | NVARCHAR(100) | N | | wf_step_nm | |
| STEP_ORDER | INT | N | | step_order_num | sequence in channel |
| STEP_STATUS | NVARCHAR(50) | N | | wf_status_cd | NotStarted/InProcess/Complete |
| DUE_DATE | DATETIME2 | Y | | due_dt | |

### WF_TASKS (Workflow task assignments and completions)
- grain: one row per task per unit per user
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TASK_ID | BIGINT | N | PK | event_id | |
| UNIT_ID | BIGINT | N | FK(WF_UNITS) | unit_sk | |
| STEP_NAME | NVARCHAR(100) | N | | wf_step_nm | |
| TASK_NAME | NVARCHAR(255) | N | | event_name | task subject |
| ASSIGNED_TO | NVARCHAR(255) | N | | assigned_to_nm | |
| COMPLETED_BY | NVARCHAR(255) | Y | | completed_by_nm | |
| ASSIGNED_ON | DATETIME2 | N | | event_date | assignment timestamp |
| COMPLETED_ON | DATETIME2 | Y | | close_date | completion timestamp |
| TASK_STATUS | NVARCHAR(50) | N | | event_stage | Open/Complete/Rejected |
| COMMENTS | NVARCHAR(4000) | Y | | comment_tx | |

### CERTIFICATIONS (Unit certifications in the close)
- grain: one row per certification per workflow unit
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CERT_ID | BIGINT | N | PK | control_sk | |
| UNIT_ID | BIGINT | N | FK(WF_UNITS) | unit_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| SCENARIO_ID | INT | N | FK(DIM_SCENARIO) | n_scenario_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| CERTIFIED_BY | NVARCHAR(255) | N | | certified_by_nm | |
| CERTIFIED_ON | DATETIME2 | N | | certified_dt | |
| CERT_TYPE | NVARCHAR(60) | Y | | cert_type_cd | Data/Recon/Close |
| COMMENTS | NVARCHAR(4000) | Y | | comment_tx | |
| LOCKED_FLAG | CHAR(1) | N | | lock_flag | Y/N |

### CUBE_WORKFLOW (Workflow channel state per unit — current state rollup)
- grain: one row per workflow unit (Entity x Scenario x Time) with workflow status
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| WF_STATE_ID | BIGINT | N | PK | control_sk | |
| WORKFLOW_ID | INT | N | FK(WORKFLOWS) | workflow_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| SCENARIO_ID | INT | N | FK(DIM_SCENARIO) | n_scenario_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| WF_STATUS | NVARCHAR(50) | N | | wf_status_cd | NotStarted/InProcess/Certified |
| CURRENT_STEP | NVARCHAR(100) | Y | | wf_step_nm | current workflow step |
| CERTIFIED_BY | NVARCHAR(255) | Y | | certified_by_nm | |
| CERTIFIED_ON | DATETIME2 | Y | | certified_dt | |
| LOCKED_FLAG | CHAR(1) | N | | lock_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### CLOSE_CALENDAR (Close schedule / calendar tasks)
- grain: one row per close calendar day/task
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CAL_ID | BIGINT | N | PK | control_sk | |
| WORKFLOW_ID | INT | N | FK(WORKFLOWS) | workflow_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | close period |
| TASK_NAME | NVARCHAR(255) | N | | control_name_tx | |
| TASK_DATE | DATETIME2 | N | | planned_dt | scheduled date |
| STATUS | NVARCHAR(30) | N | | task_status_cd | Planned/InProcess/Complete |
| OWNER | NVARCHAR(255) | Y | | responsible_nm | |

## Module: Account Reconciliation — profiles, formats, transactions

### RECON_PROFILES (Reconciliation profile definitions)
- grain: one row per reconciliation profile (account x currency x format assignment)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PROFILE_ID | BIGINT | N | PK | control_sk | |
| FORMAT_ID | BIGINT | N | FK(RECON_FORMATS) | format_sk | |
| PROFILE_NAME | NVARCHAR(255) | N | | control_name_tx | |
| ACCOUNT_ID | INT | N | FK(DIM_ACCOUNT) | n_account_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| FREQUENCY | NVARCHAR(30) | N | | recon_freq_cd | Daily/Monthly/Quarterly |
| PREPARER | NVARCHAR(255) | Y | | preparer_nm | |
| REVIEWER | NVARCHAR(255) | Y | | reviewer_nm | |
| APPROVER | NVARCHAR(255) | Y | | approver_nm | |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### RECON_FORMATS (Reconciliation format definitions)
- grain: one row per reconciliation format definition
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| FORMAT_ID | BIGINT | N | PK | control_sk | |
| FORMAT_NAME | NVARCHAR(255) | N | | control_name_tx | |
| FORMAT_TYPE | NVARCHAR(30) | N | | control_type_cd | Balance/Transaction/Auto |
| CURRENCY_TYPE | NVARCHAR(30) | Y | | currency_type_cd | Entered/Functional |
| INSTRUCTIONS | NVARCHAR(4000) | Y | | control_instr_tx | |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### RECON_BALANCES (Reconciliation summary balances per profile x period)
- grain: one row per reconciliation (profile x period x currency)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RECON_ID | BIGINT | N | PK | control_sk | |
| PROFILE_ID | BIGINT | N | FK(RECON_PROFILES) | profile_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| ACCOUNT_ID | INT | N | FK(DIM_ACCOUNT) | n_account_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| SYSTEM_BALANCE | DECIMAL(38,10) | N | | system_balance_amt | GL-side balance |
| SUBLEDGER_BALANCE | DECIMAL(38,10) | Y | | subledger_balance_amt | source-side balance |
| DIFFERENCE | DECIMAL(38,10) | Y | | recon_diff_amt | computed difference |
| RECON_STATUS | NVARCHAR(30) | N | | recon_status_cd | Certified/Balanced/Investigating |
| CERTIFIED_BY | NVARCHAR(255) | Y | | certified_by_nm | |
| CERTIFIED_ON | DATETIME2 | Y | | certified_dt | |

### RECON_TRANSACTIONS (Reconciliation transaction / explanation lines)
- grain: one row per reconciliation transaction line
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TRANS_ID | BIGINT | N | PK | recon_trans_sk | |
| RECON_ID | BIGINT | N | FK(RECON_BALANCES) | control_sk | parent recon |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| TRANS_TYPE | NVARCHAR(60) | N | | recon_trans_type_cd | Explanation/Adjustment/Carryforward |
| ACCOUNT_ID | INT | Y | FK(DIM_ACCOUNT) | n_account_sk | |
| AMOUNT | DECIMAL(38,10) | N | | recon_trans_amt | signed amount |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| DESCRIPTION | NVARCHAR(4000) | Y | | recon_trans_desc_tx | |
| AGING_BUCKET | NVARCHAR(30) | Y | | aging_bucket_cd | 0-30/31-60/61-90/90+ |
| TRANSACTION_DATE | DATETIME2 | Y | | trans_dt | |
| CREATED_BY | NVARCHAR(255) | N | | created_by_nm | |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### RECON_HISTORY (Reconciliation certification history events)
- grain: one row per certification/approval event on a reconciliation
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| HISTORY_ID | BIGINT | N | PK | event_id | |
| RECON_ID | BIGINT | N | FK(RECON_BALANCES) | control_sk | |
| EVENT_TYPE | NVARCHAR(60) | N | | event_type | Certified/Approved/Reopened |
| EVENT_BY | NVARCHAR(255) | N | | event_by_nm | |
| EVENT_ON | DATETIME2 | N | | event_date | |
| COMMENTS | NVARCHAR(4000) | Y | | comment_tx | |

## Module: Tax Provision

### TAX_PROVISION (Tax provision by entity x period x line item)
- grain: one row per entity x period x tax provision line (account/line item)
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PROVISION_ID | BIGINT | N | PK | tax_prov_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| SCENARIO_ID | INT | N | FK(DIM_SCENARIO) | n_scenario_sk | typically Tax scenario |
| ACCOUNT_ID | INT | N | FK(DIM_ACCOUNT) | n_account_sk | tax line item (ETR component) |
| JURISDICTION_ID | INT | Y | FK(DIM_JURISDICTION) | n_jurisdiction_sk | country/region |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| CURRENT_TAX | DECIMAL(38,10) | Y | | current_tax_amt | |
| DEFERRED_TAX | DECIMAL(38,10) | Y | | deferred_tax_amt | |
| TOTAL_PROVISION | DECIMAL(38,10) | Y | | total_tax_provision_amt | |
| ETR_CONTRIBUTION | DECIMAL(9,6) | Y | | etr_contrib_pct | rate impact |
| CREATED_BY | NVARCHAR(255) | N | | created_by_nm | |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### TAX_TEMP_DIFFERENCES (Temporary differences)
- grain: one row per entity x period x temporary difference category
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TD_ID | BIGINT | N | PK | control_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| TD_CATEGORY | NVARCHAR(100) | N | | td_category_cd | e.g. Depreciation, Accruals |
| BOOK_AMOUNT | DECIMAL(38,10) | Y | | book_amt | |
| TAX_AMOUNT | DECIMAL(38,10) | Y | | tax_amt | |
| TEMP_DIFF | DECIMAL(38,10) | Y | | temp_diff_amt | book − tax basis |
| DTA_AMOUNT | DECIMAL(38,10) | Y | | dta_amt | deferred tax asset |
| DTL_AMOUNT | DECIMAL(38,10) | Y | | dtl_amt | deferred tax liability |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### TAX_NOL (NOL carryforwards)
- grain: one row per entity x jurisdiction x NOL carryforward record
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| NOL_ID | BIGINT | N | PK | control_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| JURISDICTION_ID | INT | Y | FK(DIM_JURISDICTION) | n_jurisdiction_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | as-of period |
| NOL_ORIGIN_YEAR | INT | N | | nol_origin_year | year NOL arose |
| BEGIN_BALANCE | DECIMAL(38,10) | N | | nol_begin_amt | |
| ADDITIONS | DECIMAL(38,10) | Y | | nol_addition_amt | |
| UTILIZED | DECIMAL(38,10) | Y | | nol_utilized_amt | |
| EXPIRED | DECIMAL(38,10) | Y | | nol_expired_amt | |
| END_BALANCE | DECIMAL(38,10) | N | | nol_end_amt | |
| EXPIRY_YEAR | INT | Y | | nol_expiry_year | null if indefinite |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### TAX_VALUATION_ALLOWANCE (Valuation allowance)
- grain: one row per entity x jurisdiction x period x VA component
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| VA_ID | BIGINT | N | PK | control_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| JURISDICTION_ID | INT | Y | FK(DIM_JURISDICTION) | n_jurisdiction_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| VA_COMPONENT | NVARCHAR(60) | N | | va_component_cd | Positive/Negative evidence |
| BEGIN_BALANCE | DECIMAL(38,10) | N | | va_begin_amt | |
| CHANGE | DECIMAL(38,10) | Y | | va_change_amt | |
| END_BALANCE | DECIMAL(38,10) | N | | va_end_amt | |
| DTA_OFFSET | DECIMAL(38,10) | Y | | dta_offset_amt | VA applied against DTA |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### TAX_RATE_RECON (Effective tax rate reconciliation / disclosure)
- grain: one row per entity x period x ETR reconciliation line
- fsdm_anchor: fsdm_d_disclosure
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RATE_RECON_ID | BIGINT | N | PK | disclosure_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| LINE_ITEM | NVARCHAR(255) | N | | disclosure_line_tx | e.g. Statutory rate, Permanent diff |
| AMOUNT | DECIMAL(38,10) | Y | | disclosure_amt | |
| RATE_PCT | DECIMAL(9,6) | Y | | disclosure_pct | rate impact |
| CURRENCY_ID | INT | Y | FK(DIM_CURRENCY) | n_currency_sk | |
| CREATED_ON | DATETIME2 | N | | created_dt | |

## Module: Reporting — cube views, dashboards, reports

### CUBE_VIEWS (Saved cube views / POV grids)
- grain: one row per saved cube view definition
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| VIEW_ID | BIGINT | N | PK | control_sk | |
| CUBE_ID | INT | N | FK(CUBES) | cube_sk | |
| NAME | NVARCHAR(255) | N | | control_name_tx | view name |
| POV_CONFIG | NVARCHAR(4000) | Y | | pov_config_tx | JSON POV (scenario/time/entity filters) |
| ROW_CONFIG | NVARCHAR(4000) | Y | | row_config_tx | account/UD rows |
| COL_CONFIG | NVARCHAR(4000) | Y | | col_config_tx | columns |
| CREATED_BY | NVARCHAR(255) | N | | created_by_nm | |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### DASHBOARDS (Dashboard definitions)
- grain: one row per dashboard
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| DASHBOARD_ID | BIGINT | N | PK | control_sk | |
| WORKSPACE_ID | INT | N | | workspace_sk | |
| NAME | NVARCHAR(255) | N | | control_name_tx | |
| DESCRIPTION | NVARCHAR(1000) | Y | | control_desc_tx | |
| LAYOUT | NVARCHAR(4000) | Y | | layout_config_tx | JSON layout |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### DASHBOARD_CHARTS (Chart/widget components on dashboards)
- grain: one row per chart on a dashboard
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CHART_ID | BIGINT | N | PK | control_sk | |
| DASHBOARD_ID | BIGINT | N | FK(DASHBOARDS) | dashboard_sk | |
| VIEW_ID | BIGINT | Y | FK(CUBE_VIEWS) | view_sk | source cube view |
| CHART_TYPE | NVARCHAR(60) | N | | chart_type_cd | Grid/Bar/Line/Pie |
| TITLE | NVARCHAR(255) | Y | | control_name_tx | |
| SORT_ORDER | INT | Y | | sort_order_num | position on dashboard |

### REPORTS (Report definitions / report books)
- grain: one row per report definition feeding disclosure output
- fsdm_anchor: fsdm_d_disclosure
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| REPORT_ID | BIGINT | N | PK | disclosure_sk | |
| WORKSPACE_ID | INT | N | | workspace_sk | |
| NAME | NVARCHAR(255) | N | | disclosure_name_tx | report name |
| REPORT_TYPE | NVARCHAR(60) | N | | disclosure_type_cd | Financial statements/Notes/Footnotes |
| CUBE_ID | INT | Y | FK(CUBES) | cube_sk | source cube |
| FORMAT | NVARCHAR(30) | Y | | output_format_cd | Excel/PDF/HTML |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

## Module: Planning — forms, plans, submissions

### FORMS (Data input forms)
- grain: one row per form definition in a workspace
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| FORM_ID | BIGINT | N | PK | control_sk | |
| WORKSPACE_ID | INT | N | | workspace_sk | |
| CUBE_ID | INT | N | FK(CUBES) | cube_sk | target cube |
| NAME | NVARCHAR(255) | N | | control_name_tx | form name |
| FORM_TYPE | NVARCHAR(60) | Y | | form_type_cd | Input/Grid/Composite |
| POV_CONFIG | NVARCHAR(4000) | Y | | pov_config_tx | default POV |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### PLANS (Planning process / plan definitions)
- grain: one row per planning process (plan) definition
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PLAN_ID | BIGINT | N | PK | control_sk | |
| WORKSPACE_ID | INT | N | | workspace_sk | |
| CUBE_ID | INT | N | FK(CUBES) | cube_sk | planning cube |
| NAME | NVARCHAR(255) | N | | control_name_tx | e.g. "Annual Budget" |
| PLAN_TYPE | NVARCHAR(60) | Y | | plan_type_cd | Budget/Forecast/Strategic |
| SCENARIO_ID | INT | Y | FK(DIM_SCENARIO) | n_scenario_sk | target scenario |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### PLAN_SUBMISSIONS (Plan data submissions from forms)
- grain: one row per form submission event writing plan data
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| SUBMISSION_ID | BIGINT | N | PK | balance_sk | |
| FORM_ID | BIGINT | N | FK(FORMS) | form_sk | source form |
| PLAN_ID | BIGINT | Y | FK(PLANS) | plan_sk | parent plan |
| SCENARIO_ID | INT | N | FK(DIM_SCENARIO) | n_scenario_sk | |
| TIME_ID | INT | N | FK(DIM_TIME) | n_period_sk | |
| ENTITY_ID | INT | N | FK(DIM_ENTITY) | n_org_sk | |
| ACCOUNT_ID | INT | N | FK(DIM_ACCOUNT) | n_account_sk | |
| AMOUNT | DECIMAL(38,10) | N | | balance_amt | submitted amount |
| SUBMITTED_BY | NVARCHAR(255) | N | | created_by_nm | |
| SUBMITTED_ON | DATETIME2 | N | | created_dt | |

## Module: Data Integration — file-drop extracts, loads, mappings

### FILE_DROP_EXTRACT (OneStream file-drop CSV/JSON extract header layout)
- grain: one row per exported data cell in the drop file; header defines the column layout
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| EXTRACT_NAME | NVARCHAR(255) | N | PK | extract_nm | file-drop extract name |
| Scenario | NVARCHAR(255) | N | | n_scenario_sk | POV column |
| Time | NVARCHAR(255) | N | | n_period_sk | POV column |
| Account | NVARCHAR(255) | N | | n_account_sk | POV column |
| Entity | NVARCHAR(255) | N | | n_org_sk | POV column |
| Value | NVARCHAR(255) | N | | n_value_sk | POV column |
| Currency | NVARCHAR(255) | Y | | n_currency_sk | POV column |
| Origin | NVARCHAR(255) | Y | | n_origin_sk | |
| Flow | NVARCHAR(255) | Y | | n_flow_sk | |
| UD1 … UD8 | NVARCHAR(255) | Y | | n_ud1_sk … n_ud8_sk | extensible dims |
| Amount | DECIMAL(38,10) | N | | balance_amt | measure column |
| Quantity | DECIMAL(38,10) | Y | | quantity_amt | optional measure |

### IMPORT_FILES (Inbound files landed in the inbox/file-drop area)
- grain: one row per file received in the OneStream inbox
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| FILE_ID | BIGINT | N | PK | control_sk | |
| FILE_NAME | NVARCHAR(255) | N | | file_nm | original file name |
| FILE_PATH | NVARCHAR(1000) | N | | file_path_tx | inbox location |
| FILE_SIZE | BIGINT | Y | | file_size_qty | bytes |
| CONTENT_TYPE | NVARCHAR(100) | Y | | content_type_cd | CSV/JSON/XML |
| RECEIVED_ON | DATETIME2 | N | | created_dt | |
| RECEIVED_BY | NVARCHAR(255) | Y | | created_by_nm | service account or user |
| STATUS | NVARCHAR(30) | N | | load_status_cd | Received/Processed/Error |

### DM_LOADS (Data management load execution log)
- grain: one row per data load rule execution
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| LOAD_ID | BIGINT | N | PK | control_sk | |
| LOAD_RULE_NAME | NVARCHAR(255) | N | | load_rule_nm | |
| LOCATION | NVARCHAR(255) | N | | location_nm | inbox location |
| SCENARIO_ID | INT | Y | FK(DIM_SCENARIO) | n_scenario_sk | target scenario |
| TIME_ID | INT | Y | FK(DIM_TIME) | n_period_sk | target period |
| SOURCE_SYSTEM | NVARCHAR(60) | Y | | source_system_cd | |
| STATUS | NVARCHAR(30) | N | | load_status_cd | Running/Completed/Failed |
| ROWS_READ | BIGINT | Y | | rows_read_ct | |
| ROWS_REJECTED | BIGINT | Y | | rows_rejected_ct | |
| START_TIME | DATETIME2 | N | | load_start_dt | |
| END_TIME | DATETIME2 | Y | | load_end_dt | |
| RUN_BY | NVARCHAR(255) | N | | created_by_nm | |

### DM_LOAD_DETAIL (Per-row load detail / rejects)
- grain: one row per source row processed within a load
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| DETAIL_ID | BIGINT | N | PK | control_sk | |
| LOAD_ID | BIGINT | N | FK(DM_LOADS) | load_batch_sk | parent load |
| SOURCE_LINE_NUM | BIGINT | N | | source_line_num | |
| SOURCE_DATA | NVARCHAR(4000) | Y | | source_data_tx | raw row payload |
| ERROR_MESSAGE | NVARCHAR(4000) | Y | | error_msg_tx | reject reason |
| STATUS | NVARCHAR(30) | N | | row_status_cd | Loaded/Rejected |

### DM_MAPPINGS (Dimension member mappings)
- grain: one row per source-to-target member mapping per dimension
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MAPPING_ID | BIGINT | N | PK | control_sk | |
| DIMENSION_NAME | NVARCHAR(100) | N | | dimension_nm | Account/Entity/Product/UDx |
| SOURCE_VALUE | NVARCHAR(255) | N | | source_value_tx | |
| TARGET_VALUE | NVARCHAR(255) | N | | target_value_tx | |
| LOCATION | NVARCHAR(255) | N | | location_nm | |
| MAP_STATUS | NVARCHAR(30) | N | | map_status_cd | Active/Inactive |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### EXPORT_DEFINITIONS (Outbound extract / file-drop export definitions)
- grain: one row per configured export (extract) definition
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| EXPORT_ID | BIGINT | N | PK | control_sk | |
| CUBE_ID | INT | N | FK(CUBES) | cube_sk | source cube |
| NAME | NVARCHAR(255) | N | | control_name_tx | extract name |
| EXPORT_TYPE | NVARCHAR(60) | Y | | export_type_cd | FileDrop/API/Database |
| DESTINATION | NVARCHAR(1000) | Y | | destination_tx | drop path / endpoint |
| POV_CONFIG | NVARCHAR(4000) | Y | | pov_config_tx | extract POV filters |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

## Module: Dimensions & extensible dimensions

### DIMENSIONS (Dimension definitions)
- grain: one row per dimension in a workspace
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| DIMENSION_ID | INT | N | PK | dimension_sk | |
| WORKSPACE_ID | INT | N | | workspace_sk | |
| NAME | NVARCHAR(100) | N | | dimension_nm | Account/Entity/Scenario/Time/Value/Flow/UD1-8 |
| DIM_TYPE | NVARCHAR(30) | N | | dim_type_cd | Standard/Extensible |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### DIMENSION_MEMBERS (All dimension member metadata)
- grain: one row per dimension member
- fsdm_anchor: dim_org_unit / dim_product (list members)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MEMBER_ID | INT | N | PK | dim_member_sk | |
| DIMENSION_ID | INT | N | FK(DIMENSIONS) | dimension_sk | Account/Entity/Scenario/Time/Value/UD1-8 |
| NAME | NVARCHAR(255) | N | | member_nm | |
| DESCRIPTION | NVARCHAR(1000) | Y | | member_desc_tx | |
| PARENT_ID | INT | Y | FK(DIMENSION_MEMBERS) | parent_member_sk | hierarchy parent |
| LEVEL | INT | Y | | hierarchy_level_num | depth in tree |
| IS_ACTIVE | CHAR(1) | N | | active_flag | |
| SORT_ORDER | INT | Y | | sort_order_num | |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### EXTENSIBLE_DIMS (UD1–UD8 extensible dimension member sets)
- grain: one row per extensible dimension (UD) member set per workspace
- fsdm_anchor: dim_product (product-like extensible dimensions)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| UD_ID | INT | N | PK | dim_ud_sk | |
| WORKSPACE_ID | INT | N | | workspace_sk | |
| UD_NAME | NVARCHAR(100) | N | | dimension_nm | UD1 … UD8 |
| UD_LABEL | NVARCHAR(255) | Y | | dimension_label_tx | display label, e.g. "Product" |
| MEMBER_COUNT | INT | Y | | member_count_qty | |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### MEMBER_PROPERTIES (Custom properties on dimension members)
- grain: one row per member x property
- fsdm_anchor: dim_org_unit / dim_product
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PROP_ID | BIGINT | N | PK | dim_prop_sk | |
| MEMBER_ID | INT | N | FK(DIMENSION_MEMBERS) | dim_member_sk | |
| PROPERTY_NAME | NVARCHAR(100) | N | | prop_nm | e.g. "ProductCode", "Region" |
| PROPERTY_VALUE | NVARCHAR(1000) | Y | | prop_value_tx | |
| DIMENSION_ID | INT | N | FK(DIMENSIONS) | dimension_sk | owning dimension |

## Module: Security — groups, users, roles

### SECURITY_GROUPS (Security groups)
- grain: one row per security group
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| GROUP_ID | INT | N | PK | control_sk | |
| WORKSPACE_ID | INT | N | | workspace_sk | |
| GROUP_NAME | NVARCHAR(255) | N | | control_name_tx | |
| DESCRIPTION | NVARCHAR(1000) | Y | | control_desc_tx | |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### USERS (Platform users)
- grain: one row per user account
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| USER_ID | INT | N | PK | control_sk | |
| USER_NAME | NVARCHAR(255) | N | | user_nm | login name |
| EMAIL | NVARCHAR(255) | Y | | email_tx | |
| FIRST_NAME | NVARCHAR(100) | Y | | first_nm | |
| LAST_NAME | NVARCHAR(100) | Y | | last_nm | |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| LAST_LOGIN | DATETIME2 | Y | | last_login_dt | |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### GROUP_MEMBERS (User-to-group membership)
- grain: one row per user x security group membership
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MEMBERSHIP_ID | BIGINT | N | PK | control_sk | |
| GROUP_ID | INT | N | FK(SECURITY_GROUPS) | group_sk | |
| USER_ID | INT | N | FK(USERS) | user_sk | |
| ASSIGNED_ON | DATETIME2 | N | | created_dt | |
| ASSIGNED_BY | NVARCHAR(255) | Y | | created_by_nm | |

### SECURITY_ROLES (Role definitions with cube/dimension access)
- grain: one row per security role
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ROLE_ID | INT | N | PK | control_sk | |
| WORKSPACE_ID | INT | N | | workspace_sk | |
| ROLE_NAME | NVARCHAR(255) | N | | control_name_tx | |
| ACCESS_LEVEL | NVARCHAR(30) | N | | access_level_cd | Admin/Write/Read |
| CUBE_ID | INT | Y | FK(CUBES) | cube_sk | scoped cube, if any |
| ACTIVE | CHAR(1) | N | | active_flag | Y/N |
| CREATED_ON | DATETIME2 | N | | created_dt | |

### ROLE_ASSIGNMENTS (Group/user to role assignments)
- grain: one row per role assignment to a group or user
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ASSIGNMENT_ID | BIGINT | N | PK | control_sk | |
| ROLE_ID | INT | N | FK(SECURITY_ROLES) | role_sk | |
| GROUP_ID | INT | Y | FK(SECURITY_GROUPS) | group_sk | assigned group |
| USER_ID | INT | Y | FK(USERS) | user_sk | assigned user (direct) |
| ASSIGNED_ON | DATETIME2 | N | | created_dt | |

## FSDM anchor summary
- fct_gl_balance ← CUBE_STATES, CTA, PLAN_SUBMISSIONS, FILE_DROP_EXTRACT, TAX_PROVISION
- fct_journal ← IC_TRANSACTIONS, IC_MATCH, IC_ELIMINATIONS, RECON_TRANSACTIONS
- fsdm_d_control ← CUBES, CUBE_DIMENSIONS, ELIMINATION_SETS, OWNERSHIP, CONSOLIDATION_CHECKS, WORKFLOWS, WF_UNITS, WF_STEPS, CERTIFICATIONS, CUBE_WORKFLOW, CLOSE_CALENDAR, RECON_PROFILES, RECON_FORMATS, RECON_BALANCES, TAX_TEMP_DIFFERENCES, TAX_NOL, TAX_VALUATION_ALLOWANCE, CUBE_VIEWS, DASHBOARDS, DASHBOARD_CHARTS, FORMS, PLANS, IMPORT_FILES, DM_LOADS, DM_LOAD_DETAIL, DM_MAPPINGS, EXPORT_DEFINITIONS, DIMENSIONS, EXTENSIBLE_DIMS, SECURITY_GROUPS, USERS, GROUP_MEMBERS, SECURITY_ROLES, ROLE_ASSIGNMENTS
- fct_event ← WF_TASKS, RECON_HISTORY
- dim_org_unit ← DIMENSION_MEMBERS (Entity dimension), MEMBER_PROPERTIES, CUBE_STATES.ENTITY_ID
- dim_product ← DIMENSION_MEMBERS / EXTENSIBLE_DIMS (Product-like UD dimensions)
- fsdm_d_disclosure ← TAX_RATE_RECON, REPORTS
- fct_position ← (none)
- fsi_d_contract ← (none)
