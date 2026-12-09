# Anaplan — full source schema reference
# connector: CONN-ANAPLAN | status: MOCK | pattern: API_PULL | direction: BIDIRECTIONAL | auth: Anaplan IAM REST
# One file per application. Every object of the Anaplan model anatomy plus REST/Bulk API payload layouts.

## Module: Workspaces & models

### WORKSPACES
- grain: one row per Anaplan workspace
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| WORKSPACE_ID | VARCHAR2(50) | N | PK | workspace_sk | workspace GUID |
| NAME | VARCHAR2(255) | N | | workspace_nm | |
| DESCRIPTION | VARCHAR2(1000) | Y | | workspace_desc_tx | |
| SIZE_BYTES | NUMBER(19) | Y | | workspace_size_qty | allocated size |
| ACTIVE | NUMBER(1) | N | | active_flag | 1/0 |
| CREATED_ON | TIMESTAMP | N | | created_dt | |
| MODIFIED_ON | TIMESTAMP | Y | | updated_dt | |

### MODELS
- grain: one row per Anaplan model
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MODEL_ID | VARCHAR2(50) | N | PK | model_sk | Anaplan model GUID |
| WORKSPACE_ID | VARCHAR2(50) | N | FK(WORKSPACES) | workspace_sk | parent workspace |
| NAME | VARCHAR2(255) | N | | model_nm | |
| DESCRIPTION | VARCHAR2(1000) | Y | | model_desc_tx | |
| MODEL_TYPE | VARCHAR2(60) | Y | | model_type_cd | Planning/Transactional |
| ENGINE | VARCHAR2(60) | Y | | engine_cd | Classic/Polaris |
| ACTIVE | NUMBER(1) | N | | active_flag | 1/0 |
| CREATED_ON | TIMESTAMP | N | | created_dt | |
| MODIFIED_ON | TIMESTAMP | Y | | updated_dt | |

### MODEL_INFO (Model details: calendar, currency, size, current version)
- grain: one row per model info snapshot
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MODEL_ID | VARCHAR2(50) | N | PK | model_sk | |
| CURRENT_VERSION | VARCHAR2(255) | Y | | current_version_nm | active version |
| BASE_CURRENCY | VARCHAR2(10) | Y | | base_currency_cd | ISO currency |
| MODEL_CALENDAR | VARCHAR2(60) | Y | | calendar_type_cd | Months/Weeks/Quarters/General |
| MODEL_SIZE_BYTES | NUMBER(19) | Y | | model_size_qty | |
| SNAPSHOT_ON | TIMESTAMP | N | | created_dt | info retrieval time |

### MODEL_HISTORY (Model audit / revision history)
- grain: one row per audit history entry (revision) in a model
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| HISTORY_ID | VARCHAR2(50) | N | PK | event_id | revision GUID |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | |
| REVISION_NUM | NUMBER(10) | N | | event_num | revision number |
| ACTION_TYPE | VARCHAR2(60) | N | | event_type | Structural/Data change |
| PERFORMED_BY | VARCHAR2(255) | N | | event_by_nm | user email |
| PERFORMED_ON | TIMESTAMP | N | | event_date | |
| DESCRIPTION | VARCHAR2(4000) | Y | | description | audit description |

## Module: Model structure — modules, line items, formulas

### MODULES
- grain: one row per module within a model
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MODULE_ID | VARCHAR2(50) | N | PK | module_sk | module GUID |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | parent model |
| NAME | VARCHAR2(255) | N | | module_nm | |
| DIMENSIONS | VARCHAR2(1000) | Y | | dimension_list_tx | ordered list names |
| TIME_DIMENSION | VARCHAR2(255) | Y | | n_period_sk | time list if present |
| VERSION_DIMENSION | VARCHAR2(255) | Y | | n_scenario_sk | version list if present |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

### LINE_ITEMS
- grain: one row per line item (row) within a module
- fsdm_anchor: dim_account
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| LINE_ITEM_ID | VARCHAR2(50) | N | PK | line_item_sk | line item GUID |
| MODULE_ID | VARCHAR2(50) | N | FK(MODULES) | module_sk | parent module |
| NAME | VARCHAR2(255) | N | | n_account_sk | maps to dim_account name |
| DATA_TYPE | VARCHAR2(30) | N | | data_type_cd | Number/Text/Boolean/Date/List |
| APPLIES_TO | VARCHAR2(1000) | Y | | applies_to_tx | dimensionality |
| IS_SUMMARY | NUMBER(1) | Y | | summary_flag | 1 if summary line item |
| ACTIVE | NUMBER(1) | N | | active_flag | |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

### FORMULAS (Formula columns / calculation detail per line item)
- grain: one row per line item with a calculation formula
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| FORMULA_ID | VARCHAR2(50) | N | PK | control_sk | |
| LINE_ITEM_ID | VARCHAR2(50) | N | FK(LINE_ITEMS) | line_item_sk | |
| MODULE_ID | VARCHAR2(50) | N | FK(MODULES) | module_sk | |
| FORMULA_TEXT | VARCHAR2(4000) | N | | formula_tx | calculation formula |
| FORMULA_SCOPE | VARCHAR2(1000) | Y | | formula_scope_tx | applies-to scope |
| FORMULA_TYPE | VARCHAR2(30) | Y | | formula_type_cd | Numeric/Text/Boolean/Date |
| ACTIVE | NUMBER(1) | N | | active_flag | |

## Module: Lists (dimensions) and members

### LISTS
- grain: one row per named list (dimension)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| LIST_ID | VARCHAR2(50) | N | PK | list_sk | list GUID |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | parent model |
| NAME | VARCHAR2(255) | N | | dimension_nm | e.g. Products, Entities, Time |
| LIST_TYPE | VARCHAR2(30) | N | | list_type_cd | Standard/Hierarchical/Time |
| PARENT_HIERARCHY | VARCHAR2(50) | Y | FK(LISTS) | parent_list_sk | for hierarchies |
| MEMBER_COUNT | NUMBER(10) | Y | | member_count_qty | |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

### LIST_MEMBERS
- grain: one row per member of a list
- fsdm_anchor: dim_product (and other dims)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MEMBER_ID | VARCHAR2(50) | N | PK | dim_member_sk | member code |
| LIST_ID | VARCHAR2(50) | N | FK(LISTS) | list_sk | parent list |
| CODE | VARCHAR2(255) | N | | member_code_tx | unique code |
| NAME | VARCHAR2(255) | N | | member_nm | display name |
| PARENT_CODE | VARCHAR2(255) | Y | | parent_member_code | hierarchy parent |
| LEVEL | NUMBER(5) | Y | | hierarchy_level_num | depth |
| ACTIVE | NUMBER(1) | N | | active_flag | |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

### LIST_PROPERTIES (Custom properties on list members)
- grain: one row per list member x property
- fsdm_anchor: dim_product / dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PROP_ID | VARCHAR2(50) | N | PK | dim_prop_sk | |
| LIST_ID | VARCHAR2(50) | N | FK(LISTS) | list_sk | |
| MEMBER_CODE | VARCHAR2(255) | N | FK(LIST_MEMBERS) | dim_member_sk | owning member |
| PROPERTY_NAME | VARCHAR2(255) | N | | prop_nm | e.g. "Region", "ProductFamily" |
| PROPERTY_VALUE | VARCHAR2(1000) | Y | | prop_value_tx | |
| DATA_TYPE | VARCHAR2(30) | Y | | data_type_cd | Text/Number/Date/List |

## Module: Versions and calendar

### VERSIONS
- grain: one row per version (scenario) in a model
- fsdm_anchor: dim_scenario
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| VERSION_ID | VARCHAR2(50) | N | PK | version_sk | version GUID |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | parent model |
| NAME | VARCHAR2(255) | N | | n_scenario_sk | Actual/Budget/Forecast |
| VERSION_TYPE | VARCHAR2(30) | Y | | scenario_type_cd | Standard/None |
| ACTIVE | NUMBER(1) | N | | active_flag | |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

### MODEL_CALENDAR (Time settings / period detail)
- grain: one row per period in the model calendar
- fsdm_anchor: dim_time
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PERIOD_ID | VARCHAR2(50) | N | PK | period_sk | period GUID/code |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | |
| PERIOD_NAME | VARCHAR2(255) | N | | n_period_sk | e.g. "Jan 2025" |
| START_DATE | DATE | N | | period_start_dt | |
| END_DATE | DATE | N | | period_end_dt | |
| PERIOD_TYPE | VARCHAR2(30) | Y | | period_type_cd | Month/Week/Quarter/Year |
| ROLLUP_LEVEL | NUMBER(5) | Y | | hierarchy_level_num | in time hierarchy |

## Module: Security — users, roles, selective access

### USERS
- grain: one row per Anaplan user
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| USER_ID | VARCHAR2(50) | N | PK | user_sk | user GUID |
| EMAIL | VARCHAR2(255) | N | | user_nm | login email |
| FIRST_NAME | VARCHAR2(100) | Y | | first_nm | |
| LAST_NAME | VARCHAR2(100) | Y | | last_nm | |
| ACTIVE | NUMBER(1) | N | | active_flag | 1/0 |
| ADMIN | NUMBER(1) | Y | | admin_flag | workspace admin |
| LAST_LOGIN | TIMESTAMP | Y | | last_login_dt | |

### ROLES
- grain: one row per role definition in a workspace
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ROLE_ID | VARCHAR2(50) | N | PK | role_sk | role GUID |
| WORKSPACE_ID | VARCHAR2(50) | N | FK(WORKSPACES) | workspace_sk | |
| NAME | VARCHAR2(255) | N | | role_nm | e.g. "Planner", "Viewer" |
| ACCESS_LEVEL | VARCHAR2(30) | N | | access_level_cd | Full/Admin/Read/No access |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

### ROLE_ASSIGNMENTS (User-to-role and selective access assignments)
- grain: one row per role assignment (user x role, optional list member scope)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ASSIGNMENT_ID | VARCHAR2(50) | N | PK | control_sk | |
| ROLE_ID | VARCHAR2(50) | N | FK(ROLES) | role_sk | |
| USER_ID | VARCHAR2(50) | N | FK(USERS) | user_sk | assigned user |
| MODEL_ID | VARCHAR2(50) | Y | FK(MODELS) | model_sk | scoped model |
| SELECTIVE_LIST_ID | VARCHAR2(50) | Y | FK(LISTS) | list_sk | selective access list |
| SELECTIVE_MEMBER | VARCHAR2(255) | Y | | selective_member_tx | member scope for selective access |

## Module: Integration — import sources, imports, exports, actions, processes

### IMPORT_SOURCES (Files and connections registered as import sources)
- grain: one row per import source (uploaded file or connection)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| SOURCE_ID | VARCHAR2(50) | N | PK | control_sk | source GUID |
| WORKSPACE_ID | VARCHAR2(50) | N | FK(WORKSPACES) | workspace_sk | |
| NAME | VARCHAR2(255) | N | | control_name_tx | file/connection name |
| SOURCE_TYPE | VARCHAR2(30) | N | | source_type_cd | File/Connection/Anaplan model |
| FILE_SIZE | NUMBER(19) | Y | | file_size_qty | bytes for file sources |
| UPLOADED_BY | VARCHAR2(255) | Y | | created_by_nm | |
| UPLOADED_ON | TIMESTAMP | N | | created_dt | |

### IMPORTS (Import definitions: source → module mapping)
- grain: one row per import definition
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| IMPORT_ID | VARCHAR2(50) | N | PK | import_sk | import action GUID |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | target model |
| MODULE_ID | VARCHAR2(50) | N | FK(MODULES) | module_sk | target module |
| LINE_ITEM_ID | VARCHAR2(50) | Y | FK(LINE_ITEMS) | line_item_sk | target line item |
| SOURCE_ID | VARCHAR2(50) | Y | FK(IMPORT_SOURCES) | source_sk | source file/connection |
| NAME | VARCHAR2(255) | N | | control_name_tx | import name |
| IMPORT_TYPE | VARCHAR2(30) | Y | | import_type_cd | Fixed line/column mapping |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

### EXPORTS (Export definitions / saved views as exports)
- grain: one row per export definition
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| EXPORT_ID | VARCHAR2(50) | N | PK | export_sk | export action GUID |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | source model |
| MODULE_ID | VARCHAR2(50) | N | FK(MODULES) | module_sk | source module |
| NAME | VARCHAR2(255) | N | | control_name_tx | export name |
| FORMAT | VARCHAR2(30) | Y | | output_format_cd | CSV/TXT |
| HEADER_ROW | NUMBER(1) | Y | | header_flag | 1 if header included |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

### ACTIONS (Import/Export/Process action runs)
- grain: one row per action execution
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ACTION_ID | VARCHAR2(50) | N | PK | control_sk | action GUID |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | |
| ACTION_TYPE | VARCHAR2(60) | N | | action_type_cd | Import/Export/Process/Archive |
| NAME | VARCHAR2(255) | N | | control_name_tx | action name |
| STATUS | VARCHAR2(30) | N | | load_status_cd | Completed/Failed/Running |
| ROWS_PROCESSED | NUMBER(19) | Y | | rows_read_ct | |
| RUN_BY | VARCHAR2(255) | Y | | created_by_nm | |
| STARTED_ON | TIMESTAMP | Y | | load_start_dt | |
| COMPLETED_ON | TIMESTAMP | Y | | load_end_dt | |

### PROCESSES (Process definitions grouping actions)
- grain: one row per process definition
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PROCESS_ID | VARCHAR2(50) | N | PK | control_sk | process GUID |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | |
| NAME | VARCHAR2(255) | N | | control_name_tx | process name |
| ACTION_COUNT | NUMBER(5) | Y | | action_count_qty | actions in process |
| ACTIVE | NUMBER(1) | N | | active_flag | |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

## Module: Views and model maps

### SAVED_VIEWS (Saved views on modules for grids/exports)
- grain: one row per saved view definition
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| VIEW_ID | VARCHAR2(50) | N | PK | control_sk | view GUID |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | |
| MODULE_ID | VARCHAR2(50) | N | FK(MODULES) | module_sk | source module |
| NAME | VARCHAR2(255) | N | | control_name_tx | view name |
| AXIS_MAPPINGS | VARCHAR2(4000) | Y | | mapping_config_tx | rows/columns/pages mapping JSON |
| FILTERS | VARCHAR2(4000) | Y | | filter_config_tx | member selection filters |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

### MODEL_MAPS (Model-to-model maps / cross-model import mappings)
- grain: one row per model map definition
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MAP_ID | VARCHAR2(50) | N | PK | control_sk | map GUID |
| SOURCE_MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | source_model_sk | |
| TARGET_MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | target model |
| NAME | VARCHAR2(255) | N | | control_name_tx | map name |
| LIST_MAPPINGS | VARCHAR2(4000) | Y | | mapping_config_tx | list-to-list mapping JSON |
| CREATED_ON | TIMESTAMP | N | | created_dt | |

## Module: Data — transactions and API payload layouts

### TRANSACTIONS (Module line item cell values in transactional models)
- grain: one row per transactional list item x module line item cell
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TRANSACTION_ID | VARCHAR2(50) | N | PK | transaction_sk | transaction list item code |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | |
| MODULE_ID | VARCHAR2(50) | N | FK(MODULES) | module_sk | |
| LINE_ITEM_ID | VARCHAR2(50) | N | FK(LINE_ITEMS) | n_account_sk | line item |
| VERSION | VARCHAR2(255) | Y | | n_scenario_sk | version value |
| PERIOD | VARCHAR2(255) | Y | | n_period_sk | time member |
| LIST_MEMBERS | VARCHAR2(4000) | Y | | n_org_sk / n_product_sk | other list member values (JSON) |
| VALUE | NUMBER(38,10) | Y | | balance_amt | cell value |
| UPDATED_ON | TIMESTAMP | Y | | updated_dt | |

### BULK_IMPORT_DATA (Bulk API import payload row layout)
- grain: one row per data row in an import file/payload
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| IMPORT_ID | VARCHAR2(50) | N | FK(IMPORTS) | import_sk | owning import definition |
| ROW_NUM | NUMBER(10) | N | PK | source_line_num | payload row number |
| MODEL_ID | VARCHAR2(50) | N | | model_sk | |
| MODULE_ID | VARCHAR2(50) | N | | module_sk | |
| LINE_ITEM | VARCHAR2(255) | N | | n_account_sk | target line item name (header) |
| VERSION | VARCHAR2(255) | Y | | n_scenario_sk | version column value |
| Time / list columns (1..N) | VARCHAR2(255) | N | | n_period_sk / n_org_sk / n_product_sk | one column per list, member names as headers |
| VALUE | VARCHAR2(100) | Y | | balance_amt | cell value (cast to decimal when numeric) |
| LOADED_ON | TIMESTAMP | N | | created_dt | |

### EXPORT_DATA (Export API row layout for a module view)
- grain: one row per data cell intersection returned by the export action
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| EXPORT_ID | VARCHAR2(50) | N | FK(EXPORTS) | export_sk | export action GUID |
| MODEL_ID | VARCHAR2(50) | N | | model_sk | |
| MODULE_ID | VARCHAR2(50) | N | | module_sk | |
| LINE_ITEM_ID | VARCHAR2(50) | N | | n_account_sk | exported line item |
| VERSION | VARCHAR2(255) | Y | | n_scenario_sk | version column value |
| Time / list columns (1..N) | VARCHAR2(255) | N | | n_period_sk / n_org_sk / n_product_sk | one column per list on rows/pages, member names as headers |
| VALUE | VARCHAR2(100) | Y | | balance_amt | cell value (cast to decimal when numeric) |
| READ_STATUS | VARCHAR2(30) | N | | load_status_cd | from export metadata |
| EXPORTED_ON | TIMESTAMP | N | | created_dt | |

## Module: REST / Bulk API envelope

### REST_API_ENVELOPE (REST API call envelope — metadata endpoints)
- grain: one row per REST API call (auth, metadata, action run)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| REQUEST_ID | VARCHAR2(50) | N | PK | control_id | client-generated request ID |
| ENDPOINT | VARCHAR2(255) | N | | resource_path | e.g. /3/models, /3/models/{id}/imports |
| HTTP_METHOD | VARCHAR2(10) | N | | http_method | GET/POST/DELETE/PUT |
| STATUS_CODE | NUMBER(5) | N | | status_code | HTTP response code |
| PAGE_NUMBER | NUMBER(10) | Y | | page_number | paginated result page |
| PAGE_SIZE | NUMBER(5) | Y | | page_size | requested page size |
| RECORD_COUNT | NUMBER(10) | Y | | row_count | records in the page |
| REQUESTED_AT | TIMESTAMP | N | | request_ts | call timestamp |

### API_TASKS (Bulk API task polling envelope)
- grain: one row per Bulk API task status poll (import/export/process task)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TASK_ID | VARCHAR2(50) | N | PK | control_id | Bulk API task GUID |
| MODEL_ID | VARCHAR2(50) | N | FK(MODELS) | model_sk | |
| TASK_TYPE | VARCHAR2(60) | N | | control_type_cd | Import/Export/Process |
| STATUS | VARCHAR2(30) | N | | load_status_cd | Complete/InProgress/Failed/Cancelled |
| PROGRESS_PCT | NUMBER(5,2) | Y | | progress_pct | |
| RESULT_CODE | VARCHAR2(60) | Y | | result_code_tx | task result detail |
| REQUESTED_AT | TIMESTAMP | N | | request_ts | task submission time |
| COMPLETED_AT | TIMESTAMP | Y | | load_end_dt | task completion time |

## FSDM anchor summary
- fct_gl_balance ← TRANSACTIONS, BULK_IMPORT_DATA, EXPORT_DATA
- fct_journal ← (none direct; transactional list items via TRANSACTIONS)
- fsdm_d_control ← WORKSPACES, MODELS, MODEL_INFO, MODULES, FORMULAS, LISTS, SAVED_VIEWS, MODEL_MAPS, IMPORT_SOURCES, IMPORTS, EXPORTS, ACTIONS, PROCESSES, USERS, ROLES, ROLE_ASSIGNMENTS, REST_API_ENVELOPE, API_TASKS
- fct_event ← MODEL_HISTORY
- dim_account ← LINE_ITEMS
- dim_product ← LISTS + LIST_MEMBERS + LIST_PROPERTIES (Product lists)
- dim_org_unit ← LIST_MEMBERS (Entity/Org lists)
- dim_scenario ← VERSIONS
- dim_time ← MODEL_CALENDAR
- fct_position ← (none)
- fsi_d_contract ← (none)
- fsdm_d_disclosure ← (none)
