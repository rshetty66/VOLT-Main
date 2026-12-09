# Workday — full source schema reference
# connector: CONN-WORKDAY | status: MOCK | pattern: API_PULL | direction: INBOUND | auth: OAuth2 RaaS
# One file per application. Every module, every table, every column.
# NOTE: Workday is API/report-based, not table-based. "Tables" below are Workday RaaS
# (Reporting-as-a-Service) custom report objects and their full output column lists.
# Workday Financial Management is treated as the GL where the bank runs Workday as its
# ledger of record; payroll workforce cost lands in fct_gl_balance via the Payroll Ledger.

## Module: HCM — Organizations & Structure
### REPORT_WORKDAY_ORGANIZATION
- grain: one row per organization per effective-dated snapshot (supervisory orgs, companies, cost centers, regions, locations roll up here by OrgType)
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| OrgID | VARCHAR2(30) | N | PK | n_org_sk | Workday organization reference ID (WID) |
| OrgType | VARCHAR2(30) | N | | org_type | Supervisory / Company / Cost Center / Region / Location / Matrix |
| OrgName | VARCHAR2(100) | N | | org_name | Display name of the organization |
| OrgCode | VARCHAR2(30) | Y | | org_code | Business code (e.g. company code, cost center code) |
| ParentOrgID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | parent_org_sk | Hierarchy parent |
| HierarchyLevel | NUMBER(3) | Y | | org_level | Depth in hierarchy (1 = top) |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning legal entity for financial orgs |
| LedgerID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_LEDGER.LedgerID) | ledger_id | Ledger the org posts to |
| ManagerWorkerID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_WORKER.WorkerID) | manager_worker_id | Org manager |
| EffectiveDate | DATE | N | | effective_date | Effective-dated row start |
| EffectiveEndDate | DATE | Y | | effective_end_date | 9999-12-31 if current |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | Y/N whether org is active |
| SourceSystem | VARCHAR2(30) | N | | source_system | Always 'WORKDAY' |

### REPORT_WORKDAY_COST_CENTER_HIERARCHY
- grain: one row per cost center per parent level per effective-dated snapshot (rollup path table)
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CostCenterID | VARCHAR2(30) | N | PK | n_org_sk | Cost center organization ID |
| ParentLevel | NUMBER(3) | N | PK | org_level | Rollup level (1 = direct parent) |
| ParentCostCenterID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | parent_org_sk | Ancestor cost center at that level |
| ParentName | VARCHAR2(100) | Y | | parent_org_name | Ancestor name |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning company |
| EffectiveDate | DATE | N | | effective_date | Effective-dated row start |
| EffectiveEndDate | DATE | Y | | effective_end_date | 9999-12-31 if current |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_LOCATION
- grain: one row per location per effective-dated snapshot (work locations incl. remote)
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| LocationID | VARCHAR2(30) | N | PK | n_org_sk | Location organization ID |
| LocationName | VARCHAR2(100) | N | | org_name | Location display name |
| LocationType | VARCHAR2(30) | Y | | org_type | Office / Remote / Home / Client Site |
| ParentLocationID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_LOCATION.LocationID) | parent_org_sk | Location hierarchy parent |
| AddressLine1 | VARCHAR2(100) | Y | | address_line1 | Street |
| City | VARCHAR2(50) | Y | | city | |
| State | VARCHAR2(50) | Y | | state | |
| PostalCode | VARCHAR2(20) | Y | | postal_code | |
| Country | VARCHAR2(3) | Y | | country_code | ISO country |
| TimeZone | VARCHAR2(50) | Y | | time_zone | IANA time zone |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

## Module: HCM — Jobs, Titles & Positions
### REPORT_WORKDAY_JOB_FAMILY
- grain: one row per job family per effective-dated snapshot
- fsdm_anchor: dim_product
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JobFamilyID | VARCHAR2(30) | N | PK | n_product_sk | Job family ID |
| JobFamilyName | VARCHAR2(100) | N | | product_name | Job family name |
| JobFamilyGroup | VARCHAR2(50) | Y | | product_family | Job family group |
| JobFamilyCode | VARCHAR2(20) | Y | | product_code | Short code |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |
| EffectiveDate | DATE | N | | effective_date | |

### REPORT_WORKDAY_JOB_CATEGORY
- grain: one row per job category per effective-dated snapshot
- fsdm_anchor: dim_product
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JobCategoryID | VARCHAR2(30) | N | PK | n_product_sk | Job category ID |
| JobCategoryName | VARCHAR2(100) | N | | product_name | Category name (e.g. Engineering, Operations) |
| JobFamilyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_JOB_FAMILY.JobFamilyID) | product_family | Parent job family |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |
| EffectiveDate | DATE | N | | effective_date | |

### REPORT_WORKDAY_JOB_PROFILE
- grain: one row per job profile per effective-dated snapshot
- fsdm_anchor: dim_product
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JobProfileID | VARCHAR2(30) | N | PK | n_product_sk | Job profile ID |
| JobProfileName | VARCHAR2(100) | N | | product_name | Job profile name |
| JobProfileCode | VARCHAR2(20) | Y | | product_code | Short code |
| JobFamilyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_JOB_FAMILY.JobFamilyID) | product_family | Job family |
| JobCategoryID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_JOB_CATEGORY.JobCategoryID) | product_category | Job category |
| JobExemptFlag | VARCHAR2(1) | Y | | exempt_flag | FLSA exempt Y/N |
| Grade | VARCHAR2(10) | Y | | grade | Compensation grade |
| GradeProfileID | VARCHAR2(30) | Y | | grade_profile_id | Grade profile reference |
| ManagementLevel | VARCHAR2(20) | Y | | management_level | IC / Manager / Director / VP / C-level |
| JobCode | VARCHAR2(20) | Y | | job_code | EEO/Job code |
| BusinessTitleID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_BUSINESS_TITLE.BusinessTitleID) | business_title_id | Default business title |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_BUSINESS_TITLE
- grain: one row per business title per effective-dated snapshot
- fsdm_anchor: dim_product
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| BusinessTitleID | VARCHAR2(30) | N | PK | n_product_sk | Business title ID |
| BusinessTitleName | VARCHAR2(100) | N | | product_name | Title name (e.g. Analyst, VP) |
| TitleCode | VARCHAR2(20) | Y | | product_code | Short code |
| JobProfileID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_JOB_PROFILE.JobProfileID) | job_profile_id | Default job profile |
| Grade | VARCHAR2(10) | Y | | grade | Associated grade |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_POSITION
- grain: one row per position per effective-dated snapshot
- fsdm_anchor: fct_position
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PositionID | VARCHAR2(30) | N | PK | position_id | Position ID |
| PositionName | VARCHAR2(100) | N | | position_title | Position title |
| OrgID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk | Owning supervisory org |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Legal entity |
| JobProfileID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_JOB_PROFILE.JobProfileID) | n_product_sk | Job profile |
| BusinessTitleID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_BUSINESS_TITLE.BusinessTitleID) | business_title_id | Business title |
| WorkerID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_WORKER.WorkerID) | worker_id | Incumbent, if filled |
| PositionStatus | VARCHAR2(20) | N | | position_status | Open / Filled / Frozen |
| FTE | NUMBER(5,2) | Y | | fte | Full-time equivalent (1.0 = full) |
| WeeklyHours | NUMBER(5,2) | Y | | weekly_hours | Standard weekly hours |
| PayGroupID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_PAY_GROUP.PayGroupID) | pay_group_id | Pay group for the position |
| CostCenterID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk (cost center) | Default cost center |
| EffectiveDate | DATE | N | | effective_date | |
| EffectiveEndDate | DATE | Y | | effective_end_date | |

## Module: HCM — Workers & Assignments
### REPORT_WORKDAY_WORKER
- grain: one row per worker per effective-dated snapshot
- fsdm_anchor: dim_org_unit (worker dimension and worker-to-org attributes)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| WorkerID | VARCHAR2(30) | N | PK | worker_id | Workday worker ID (WID) |
| EmployeeID | VARCHAR2(30) | Y | | employee_number | Business employee ID |
| FirstName | VARCHAR2(50) | Y | | first_name | Personal data |
| LastName | VARCHAR2(50) | Y | | last_name | Personal data |
| Email | VARCHAR2(100) | Y | | email | Primary work email |
| WorkerType | VARCHAR2(20) | N | | worker_type | Employee / Contingent |
| EmployeeTypeID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_EMPLOYEE_TYPE.EmployeeTypeID) | employee_type_id | Full-time / Part-time etc. |
| HireDate | DATE | Y | | hire_date | Original hire date |
| TerminationDate | DATE | Y | | termination_date | Null if active |
| BusinessUnitID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk (supervisory) | Supervisory org |
| CostCenterID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk (cost center) | Primary cost center |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Legal entity |
| LocationID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_LOCATION.LocationID) | location_id | Work location |
| ManagerWorkerID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_WORKER.WorkerID) | manager_worker_id | Manager reference |
| PayGroupID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_PAY_GROUP.PayGroupID) | pay_group_id | Pay group |
| ActiveFlag | VARCHAR2(1) | N | | active_flag | Y if not terminated |
| EffectiveDate | DATE | N | | effective_date | |
| SourceSystem | VARCHAR2(30) | N | | source_system | Always 'WORKDAY' |

### REPORT_WORKDAY_WORKER_ORGANIZATION
- grain: one row per worker per organization assignment (many-to-many worker-org matrix)
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| WorkerID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_WORKER.WorkerID) | worker_id | Worker |
| OrgID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk | Assigned organization |
| OrgRoleType | VARCHAR2(30) | N | PK | org_role_type | Supervisory / Cost Center / Region / Location / Custom |
| AllocationPct | NUMBER(5,2) | Y | | allocation_pct | % of worker in this org |
| ManagerWorkerID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_WORKER.WorkerID) | manager_worker_id | Manager for this assignment |
| EffectiveDate | DATE | N | | effective_date | |
| EffectiveEndDate | DATE | Y | | effective_end_date | |

### REPORT_WORKDAY_EMPLOYEE_TYPE
- grain: one row per employee type per effective-dated snapshot
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| EmployeeTypeID | VARCHAR2(30) | N | PK | employee_type_code | Employee type ID |
| EmployeeTypeName | VARCHAR2(100) | N | | employee_type_name | Full-Time / Part-Time / Contract |
| WorkerType | VARCHAR2(20) | Y | | worker_type | Employee / Contingent mapping |
| RegularFlag | VARCHAR2(1) | Y | | regular_flag | Y if regular employee |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |
| EffectiveDate | DATE | N | | effective_date | |

### REPORT_WORKDAY_WORKER_COSTING_ALLOCATION
- grain: one row per worker per cost center (worktag) per effective-dated period — drives payroll ledger distribution
- fsdm_anchor: fsdm_d_control (allocation master feeding fct_gl_balance)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| WorkerID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_WORKER.WorkerID) | worker_id | Worker |
| CostCenterID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk (cost center) | Cost center worktag |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Company worktag |
| AllocationPct | NUMBER(5,2) | N | | allocation_pct | % of pay/cost allocated (sums to 100) |
| AllocationAmount | NUMBER(19,4) | Y | | allocation_amount | Fixed amount allocation if amount-based |
| EffectiveDate | DATE | N | | effective_date | |
| EffectiveEndDate | DATE | Y | | effective_end_date | |

## Module: HCM — Compensation & Pay Groups
### REPORT_WORKDAY_PAY_GROUP
- grain: one row per pay group per effective-dated snapshot
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PayGroupID | VARCHAR2(30) | N | PK | pay_group_id | Pay group ID |
| PayGroupName | VARCHAR2(100) | N | | pay_group_name | Pay group name |
| PayGroupFrequency | VARCHAR2(20) | Y | | pay_frequency | Weekly / Biweekly / Semi-monthly / Monthly |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning company |
| PayrollCountry | VARCHAR2(3) | Y | | country_code | Payroll country |
| Currency | VARCHAR2(3) | Y | | currency_code | Pay currency |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_COMPENSATION_ELEMENT
- grain: one row per compensation element (earning/deduction/plan) per effective-dated snapshot
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CompElementID | VARCHAR2(30) | N | PK | comp_element_id | Compensation element ID |
| CompElementName | VARCHAR2(100) | N | | comp_element_name | Element name |
| CompElementType | VARCHAR2(30) | N | | comp_element_type | Earning / Deduction / Benefit / Allowance |
| CompElementGroup | VARCHAR2(50) | Y | | comp_element_group | Element group |
| LedgerAccountID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_LEDGER_ACCOUNT.AccountID) | n_account_sk | GL account the element posts to |
| TaxableFlag | VARCHAR2(1) | Y | | taxable_flag | Y if taxable |
| PayrollResultFlag | VARCHAR2(1) | Y | | payroll_result_flag | Appears on payroll result Y/N |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_COMPENSATION
- grain: one row per worker per compensation plan assignment per effective-dated snapshot (current + history)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CompensationID | VARCHAR2(30) | N | PK | event_id | Compensation record ID |
| WorkerID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_WORKER.WorkerID) | worker_id | Worker |
| CompElementID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPENSATION_ELEMENT.CompElementID) | comp_element_id | Element (Base Pay, Bonus, Merit) |
| CompPlanID | VARCHAR2(30) | Y | | comp_plan_id | Compensation plan |
| Amount | NUMBER(19,4) | N | | amount | Amount in pay currency |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency |
| Frequency | VARCHAR2(20) | Y | | pay_frequency | Annual / Monthly / One-time |
| EffectiveDate | DATE | N | | effective_date | Comp effective start |
| EffectiveEndDate | DATE | Y | | effective_end_date | 9999-12-31 if current |
| ApprovalStatus | VARCHAR2(20) | N | | approval_status | Approved / In Progress |
| EventType | VARCHAR2(30) | Y | | event_type | Hire / Merit / Bonus / Promotion |

## Module: Payroll & Workforce Cost
### REPORT_WORKDAY_PAYROLL_INPUT
- grain: one row per worker per pay component input per pay period
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PayrollInputID | VARCHAR2(30) | N | PK | event_id | Input record ID |
| WorkerID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_WORKER.WorkerID) | worker_id | Worker |
| PayGroupID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_PAY_GROUP.PayGroupID) | pay_group_id | Pay group |
| CompElementID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPENSATION_ELEMENT.CompElementID) | comp_element_id | Earning/deduction element |
| Amount | NUMBER(19,4) | Y | | amount | Input amount |
| Quantity | NUMBER(12,4) | Y | | quantity | Hours/units |
| PeriodID | VARCHAR2(7) | N | | period_id | Pay period (YYYY-MM) |
| InputType | VARCHAR2(30) | Y | | input_type | Hours / Amount / On-demand payment |
| Status | VARCHAR2(20) | N | | approval_status | Approved / Pending |

### REPORT_WORKDAY_PAYROLL_RESULT
- grain: one row per worker per pay group per pay period (gross-to-net result header)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PayrollResultID | VARCHAR2(30) | N | PK | event_id | Payroll result ID |
| WorkerID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_WORKER.WorkerID) | worker_id | Worker |
| PayGroupID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_PAY_GROUP.PayGroupID) | pay_group_id | Pay group |
| PeriodID | VARCHAR2(7) | N | | period_id | Pay period (YYYY-MM) |
| PayDate | DATE | N | | event_date | Pay date |
| GrossPay | NUMBER(19,4) | N | | gross_amount | Gross pay |
| NetPay | NUMBER(19,4) | N | | net_amount | Net pay |
| TotalTaxes | NUMBER(19,4) | Y | | tax_amount | Total withholding |
| TotalDeductions | NUMBER(19,4) | Y | | deduction_amount | Total deductions |
| TotalEmployerCost | NUMBER(19,4) | Y | | employer_cost_amount | Employer cost incl. benefits |
| Currency | VARCHAR2(3) | N | | currency_code | Pay currency |
| RunStatus | VARCHAR2(20) | N | | approval_status | Final / Preliminary |
| SourceSystem | VARCHAR2(30) | N | | source_system | Always 'WORKDAY' |

### REPORT_WORKDAY_PAYROLL_RESULT_LINE
- grain: one row per worker per period per compensation element (payroll result line)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PayrollResultID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_PAYROLL_RESULT.PayrollResultID) | event_id | Parent result |
| LineNumber | NUMBER(10) | N | PK | line_num | Line within result |
| WorkerID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_WORKER.WorkerID) | worker_id | Worker |
| CompElementID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPENSATION_ELEMENT.CompElementID) | comp_element_id | Element |
| LedgerAccountID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_LEDGER_ACCOUNT.AccountID) | n_account_sk | GL account for the line |
| Amount | NUMBER(19,4) | N | | amount | Signed line amount |
| YTDAmount | NUMBER(19,4) | Y | | ytd_amount | Year-to-date amount |
| Currency | VARCHAR2(3) | N | | currency_code | |
| PeriodID | VARCHAR2(7) | N | | period_id | |

### REPORT_WORKDAY_PAYROLL_LEDGER
- grain: one row per worker per cost center per ledger account per period (workforce cost distribution)
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PayrollLedgerID | VARCHAR2(30) | N | PK | n_ledger_line_sk | Payroll ledger row ID |
| WorkerID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_WORKER.WorkerID) | worker_id | Worker incurring the cost |
| CostCenterID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk | Cost center charged |
| CompanyID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Legal entity |
| LedgerAccountID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_LEDGER_ACCOUNT.AccountID) | n_account_sk | Ledger account for the cost |
| CompElementID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPENSATION_ELEMENT.CompElementID) | comp_element_id | Source element |
| Amount | NUMBER(19,4) | N | | amount | Signed cost amount in ledger currency |
| EmployerCostAmount | NUMBER(19,4) | Y | | employer_cost_amount | Employer portion (taxes/benefits) |
| Currency | VARCHAR2(3) | N | | currency_code | ISO currency of the amount |
| PeriodID | VARCHAR2(7) | N | | period_id | Accounting period (YYYY-MM) |
| EffectiveDate | DATE | N | | effective_date | Ledger effective date |
| SourceSystem | VARCHAR2(30) | N | | source_system | Always 'WORKDAY' |

## Module: Financial Management — Ledger & Master Data (Workday as GL)
### REPORT_WORKDAY_LEDGER
- grain: one row per ledger (primary / reporting currency / secondary)
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| LedgerID | VARCHAR2(30) | N | PK | n_ledger_sk | Ledger ID |
| LedgerName | VARCHAR2(100) | N | | ledger_name | Ledger display name |
| LedgerType | VARCHAR2(30) | N | | ledger_type | PRIMARY / SECONDARY / REPORTING |
| Currency | VARCHAR2(3) | N | | ledger_currency | Ledger currency |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning company (single-ledger) |
| CalendarID | VARCHAR2(30) | Y | | calendar_id | Accounting calendar |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_COMPANY
- grain: one row per company (legal entity) per effective-dated snapshot
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CompanyID | VARCHAR2(30) | N | PK | n_org_sk | Company organization ID |
| CompanyName | VARCHAR2(100) | N | | org_name | Legal entity name |
| CompanyCode | VARCHAR2(20) | Y | | org_code | Company code |
| Country | VARCHAR2(3) | Y | | country_code | Incorporation country |
| Currency | VARCHAR2(3) | N | | ledger_currency | Functional currency |
| LedgerID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_LEDGER.LedgerID) | ledger_id | Primary ledger |
| TaxID | VARCHAR2(30) | Y | | tax_id | Tax registration |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_LEDGER_ACCOUNT
- grain: one row per ledger account per effective-dated snapshot
- fsdm_anchor: fsdm_d_control (account master; balances via journal/account balance)
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| AccountID | VARCHAR2(30) | N | PK | n_account_sk | Ledger account ID |
| AccountName | VARCHAR2(100) | N | | account_name | Account name |
| AccountCode | VARCHAR2(20) | Y | | account_code | Account number |
| AccountType | VARCHAR2(30) | N | | account_type | Asset / Liability / Equity / Revenue / Expense |
| AccountGroup | VARCHAR2(50) | Y | | account_group | Rollup group for reporting |
| LedgerID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_LEDGER.LedgerID) | ledger_id | Owning ledger |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk | Owning company |
| SummaryFlag | VARCHAR2(1) | Y | | summary_flag | Y if summary (non-postable) account |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_ACCOUNT_BALANCE
- grain: one row per ledger account per company per cost center (worktag) per period per balance type
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| AccountID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_LEDGER_ACCOUNT.AccountID) | n_account_sk | Ledger account |
| CompanyID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Company |
| CostCenterID | VARCHAR2(30) | Y | PK, FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk | Cost center worktag (null = unassigned) |
| LedgerID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_LEDGER.LedgerID) | ledger_id | Ledger |
| PeriodID | VARCHAR2(7) | N | PK | period_id | Period (YYYY-MM) |
| BalanceType | VARCHAR2(20) | N | PK | balance_type | ACTUAL / BUDGET / FORECAST |
| PeriodDebit | NUMBER(19,4) | Y | | period_debit | Period debit activity |
| PeriodCredit | NUMBER(19,4) | Y | | period_credit | Period credit activity |
| PeriodNetAmount | NUMBER(19,4) | N | | amount | Signed net balance (debit positive) |
| YTDAmount | NUMBER(19,4) | Y | | ytd_amount | Year-to-date net |
| Currency | VARCHAR2(3) | N | | currency_code | Ledger currency |
| SourceSystem | VARCHAR2(30) | N | | source_system | Always 'WORKDAY' |

### REPORT_WORKDAY_ACCOUNTING_PERIOD
- grain: one row per ledger per accounting period per status
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| LedgerID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_LEDGER.LedgerID) | ledger_id | Ledger |
| PeriodID | VARCHAR2(7) | N | PK | period_id | Period (YYYY-MM) |
| PeriodName | VARCHAR2(30) | N | | period_name | Display name |
| PeriodStartDate | DATE | N | | period_start | |
| PeriodEndDate | DATE | N | | period_end | |
| FiscalYear | VARCHAR2(4) | N | | fiscal_year | |
| FiscalPeriod | NUMBER(2) | N | | fiscal_period | 1-12 |
| PeriodType | VARCHAR2(20) | Y | | period_type | Regular / Adjustment |
| ClosingStatus | VARCHAR2(20) | N | | closing_status | Open / Soft Close / Closed |

### REPORT_WORKDAY_CURRENCY
- grain: one row per currency
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CurrencyCode | VARCHAR2(3) | N | PK | currency_code | ISO 4217 code |
| CurrencyName | VARCHAR2(50) | N | | currency_name | Display name |
| NumericCode | VARCHAR2(3) | Y | | numeric_code | ISO numeric code |
| Precision | NUMBER(1) | Y | | currency_precision | Decimal places |
| ActiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_EXCHANGE_RATE
- grain: one row per from-currency / to-currency / rate type / effective date
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| FromCurrency | VARCHAR2(3) | N | PK | from_currency | ISO code |
| ToCurrency | VARCHAR2(3) | N | PK | to_currency | ISO code |
| RateType | VARCHAR2(30) | N | PK | rate_type | Spot / Corporate / Budget |
| EffectiveDate | DATE | N | PK | conversion_date | Rate effective date |
| ExchangeRate | NUMBER(19,9) | N | | conversion_rate | Rate value |
| InverseRate | NUMBER(19,9) | Y | | inverse_rate | 1/rate |

### REPORT_WORKDAY_WORKTAG
- grain: one row per worktag (dimension value) per effective-dated snapshot — Workday's dimensional tagging (cost center, project, grant, customer, etc.)
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| WorktagID | VARCHAR2(30) | N | PK | worktag_id | Worktag reference ID |
| WorktagType | VARCHAR2(30) | N | | worktag_type | Cost Center / Project / Grant / Customer / Region / Custom |
| WorktagName | VARCHAR2(100) | N | | worktag_name | Display name |
| WorktagCode | VARCHAR2(30) | Y | | worktag_code | Business code |
| ParentWorktagID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_WORKTAG.WorktagID) | parent_worktag_id | Hierarchy parent |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning company |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_PROJECT
- grain: one row per project worktag per effective-dated snapshot
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ProjectID | VARCHAR2(30) | N | PK | n_org_sk | Project worktag ID |
| ProjectName | VARCHAR2(100) | N | | org_name | Project name |
| ProjectCode | VARCHAR2(30) | Y | | org_code | Project code |
| ParentProjectID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_PROJECT.ProjectID) | parent_org_sk | Parent project |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning company |
| ProjectStatus | VARCHAR2(20) | Y | | org_status | Planned / Active / Closed |
| StartDate | DATE | Y | | start_date | |
| EndDate | DATE | Y | | end_date | |
| EffectiveDate | DATE | N | | effective_date | |

## Module: Financial Management — Journals (Workday as GL)
### REPORT_WORKDAY_JOURNAL_ENTRY_HEADER
- grain: one row per journal entry header
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JournalID | VARCHAR2(30) | N | PK | n_je_header_sk | Journal header ID |
| JournalNumber | VARCHAR2(30) | Y | | journal_number | Display journal number |
| LedgerID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_LEDGER.LedgerID) | ledger_id | Posting ledger |
| CompanyID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk | Company |
| JournalSource | VARCHAR2(30) | Y | | journal_source | Payroll / Manual / Integration / Procurement / Revenue |
| JournalCategory | VARCHAR2(30) | Y | | journal_category | Standard / Adjusting / Reversal / Closing |
| AccountingDate | DATE | N | | accounting_date | Posting date |
| PeriodID | VARCHAR2(7) | N | | period_id | Period (YYYY-MM) |
| Currency | VARCHAR2(3) | N | | currency_code | Journal currency |
| ExchangeRate | NUMBER(19,9) | Y | | conversion_rate | To ledger currency |
| Description | VARCHAR2(240) | Y | | journal_description | Header text |
| Status | VARCHAR2(20) | N | | approval_status | Posted / In Progress / Error / Reversed |
| ReversalOfJournalID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_JOURNAL_ENTRY_HEADER.JournalID) | reversal_journal_id | Original if reversal |
| CreatedDate | TIMESTAMP | N | | created_date | |
| SourceSystem | VARCHAR2(30) | N | | source_system | Always 'WORKDAY' |

### REPORT_WORKDAY_JOURNAL_ENTRY_LINE
- grain: one row per journal line within a journal header
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JournalID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_JOURNAL_ENTRY_HEADER.JournalID) | n_je_header_sk | Header |
| JournalLineNumber | NUMBER(10) | N | PK | journal_line_number | Line within journal |
| LedgerAccountID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_LEDGER_ACCOUNT.AccountID) | n_account_sk | Account on the line |
| CompanyID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk | Company on the line |
| CostCenterID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk | Cost center worktag |
| ProjectID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_PROJECT.ProjectID) | n_org_sk (project) | Project worktag |
| CustomerID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_CUSTOMER.CustomerID) | n_contract_sk | Customer worktag (AR) |
| SupplierID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_SUPPLIER.SupplierID) | n_contract_sk | Supplier worktag (AP) |
| DebitAmount | NUMBER(19,4) | N | | debit_amount | Debit in ledger currency |
| CreditAmount | NUMBER(19,4) | N | | credit_amount | Credit in ledger currency |
| Currency | VARCHAR2(3) | N | | currency_code | Line currency |
| AccountingDate | DATE | N | | accounting_date | Line accounting date |
| PeriodID | VARCHAR2(7) | N | | period_id | Period |
| LineDescription | VARCHAR2(240) | Y | | line_description | Line text |
| ReferenceID | VARCHAR2(30) | Y | | reference_id | Source doc (invoice/payment/payroll) |
| Status | VARCHAR2(20) | N | | line_status | Posted / In Progress |

## Module: Financial Management — AR/AP & Banking
### REPORT_WORKDAY_CUSTOMER
- grain: one row per customer (AR) per effective-dated snapshot
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CustomerID | VARCHAR2(30) | N | PK | n_contract_sk | Customer ID |
| CustomerName | VARCHAR2(100) | N | | contract_name | Customer legal name |
| CustomerNumber | VARCHAR2(30) | Y | | contract_number | External customer number |
| CompanyID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning company |
| CustomerType | VARCHAR2(30) | Y | | contract_type | Bank customer segment (Retail / Commercial / FI) |
| Currency | VARCHAR2(3) | Y | | currency_code | Billing currency |
| PaymentTerms | VARCHAR2(20) | Y | | payment_terms | Terms code |
| CreditLimit | NUMBER(19,4) | Y | | credit_limit | Credit limit |
| TaxID | VARCHAR2(30) | Y | | tax_id | VAT/tax registration |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_SUPPLIER
- grain: one row per supplier (AP) per effective-dated snapshot
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| SupplierID | VARCHAR2(30) | N | PK | n_contract_sk | Supplier ID |
| SupplierName | VARCHAR2(100) | N | | contract_name | Supplier legal name |
| SupplierNumber | VARCHAR2(30) | Y | | contract_number | Vendor number |
| CompanyID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning company |
| SupplierType | VARCHAR2(30) | Y | | contract_type | Goods / Services / Bank / Intercompany |
| Currency | VARCHAR2(3) | Y | | currency_code | Pay currency |
| PaymentTerms | VARCHAR2(20) | Y | | payment_terms | Terms code |
| TaxID | VARCHAR2(30) | Y | | tax_id | VAT/tax registration |
| BankAccountID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_BANK_ACCOUNT.BankAccountID) | bank_account_id | Default remit-to account |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_CUSTOMER_INVOICE
- grain: one row per customer invoice header (AR billing document)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| InvoiceID | VARCHAR2(30) | N | PK | event_id | Invoice ID |
| InvoiceNumber | VARCHAR2(30) | Y | | invoice_number | Display number |
| CustomerID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_CUSTOMER.CustomerID) | n_contract_sk | Billed customer |
| CompanyID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning company |
| InvoiceDate | DATE | N | | event_date | Invoice date |
| DueDate | DATE | Y | | due_date | Payment due date |
| PeriodID | VARCHAR2(7) | N | | period_id | Accounting period |
| GrossAmount | NUMBER(19,4) | N | | amount | Gross invoice amount |
| TaxAmount | NUMBER(19,4) | Y | | tax_amount | Tax |
| NetAmount | NUMBER(19,4) | N | | net_amount | Net receivable |
| Currency | VARCHAR2(3) | N | | currency_code | |
| Status | VARCHAR2(20) | N | | approval_status | Draft / Approved / Paid / Cancelled |
| JournalID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_JOURNAL_ENTRY_HEADER.JournalID) | journal_id | Posted journal |
| SourceSystem | VARCHAR2(30) | N | | source_system | Always 'WORKDAY' |

### REPORT_WORKDAY_CUSTOMER_INVOICE_LINE
- grain: one row per customer invoice line
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| InvoiceID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_CUSTOMER_INVOICE.InvoiceID) | event_id | Invoice header |
| LineNumber | NUMBER(10) | N | PK | line_num | Line |
| LedgerAccountID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_LEDGER_ACCOUNT.AccountID) | n_account_sk | Revenue account |
| RevenueCategoryID | VARCHAR2(30) | Y | | revenue_category_id | Revenue category worktag |
| CostCenterID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk | Cost center worktag |
| Amount | NUMBER(19,4) | N | | amount | Line amount |
| TaxAmount | NUMBER(19,4) | Y | | tax_amount | Line tax |
| Currency | VARCHAR2(3) | N | | currency_code | |
| LineDescription | VARCHAR2(240) | Y | | line_description | |

### REPORT_WORKDAY_SUPPLIER_INVOICE
- grain: one row per supplier invoice header (AP bill)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| InvoiceID | VARCHAR2(30) | N | PK | event_id | Invoice ID |
| InvoiceNumber | VARCHAR2(30) | Y | | invoice_number | Vendor invoice number |
| SupplierID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_SUPPLIER.SupplierID) | n_contract_sk | Supplier |
| CompanyID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning company |
| InvoiceDate | DATE | N | | event_date | Invoice date |
| DueDate | DATE | Y | | due_date | Due date |
| PeriodID | VARCHAR2(7) | N | | period_id | Accounting period |
| GrossAmount | NUMBER(19,4) | N | | amount | Gross amount |
| TaxAmount | NUMBER(19,4) | Y | | tax_amount | Tax |
| NetAmount | NUMBER(19,4) | N | | net_amount | Net payable |
| Currency | VARCHAR2(3) | N | | currency_code | |
| Status | VARCHAR2(20) | N | | approval_status | Draft / Approved / Paid / On Hold |
| JournalID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_JOURNAL_ENTRY_HEADER.JournalID) | journal_id | Posted journal |
| SourceSystem | VARCHAR2(30) | N | | source_system | Always 'WORKDAY' |

### REPORT_WORKDAY_SUPPLIER_INVOICE_LINE
- grain: one row per supplier invoice line
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| InvoiceID | VARCHAR2(30) | N | PK, FK(REPORT_WORKDAY_SUPPLIER_INVOICE.InvoiceID) | event_id | Invoice header |
| LineNumber | NUMBER(10) | N | PK | line_num | Line |
| LedgerAccountID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_LEDGER_ACCOUNT.AccountID) | n_account_sk | Expense account |
| CostCenterID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk | Cost center worktag |
| ProjectID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_PROJECT.ProjectID) | n_org_sk (project) | Project worktag |
| Amount | NUMBER(19,4) | N | | amount | Line amount |
| TaxAmount | NUMBER(19,4) | Y | | tax_amount | Line tax |
| Currency | VARCHAR2(3) | N | | currency_code | |
| LineDescription | VARCHAR2(240) | Y | | line_description | |

### REPORT_WORKDAY_PAYMENT
- grain: one row per payment transaction (customer receipt in AR / supplier disbursement in AP)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PaymentID | VARCHAR2(30) | N | PK | event_id | Payment ID |
| PaymentNumber | VARCHAR2(30) | Y | | payment_number | Display number |
| PaymentType | VARCHAR2(20) | N | | payment_type | Customer Receipt / Supplier Payment |
| CustomerID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_CUSTOMER.CustomerID) | n_contract_sk | Customer (AR) |
| SupplierID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_SUPPLIER.SupplierID) | n_contract_sk | Supplier (AP) |
| InvoiceID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_CUSTOMER_INVOICE.InvoiceID) | reference_id | Settled invoice (AR or AP) |
| BankAccountID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_BANK_ACCOUNT.BankAccountID) | bank_account_id | Bank account used |
| CompanyID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Company |
| PaymentDate | DATE | N | | event_date | Payment date |
| Amount | NUMBER(19,4) | N | | amount | Signed payment amount |
| Currency | VARCHAR2(3) | N | | currency_code | |
| PeriodID | VARCHAR2(7) | N | | period_id | Accounting period |
| Status | VARCHAR2(20) | N | | approval_status | Cleared / Reconciled / Void |
| JournalID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_JOURNAL_ENTRY_HEADER.JournalID) | journal_id | Posted journal |
| SourceSystem | VARCHAR2(30) | N | | source_system | Always 'WORKDAY' |

### REPORT_WORKDAY_BANK_ACCOUNT
- grain: one row per bank account per effective-dated snapshot
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| BankAccountID | VARCHAR2(30) | N | PK | n_contract_sk | Bank account ID |
| AccountName | VARCHAR2(100) | N | | contract_name | Account name |
| AccountNumber | VARCHAR2(50) | N | | contract_number | Bank account number / IBAN |
| BankName | VARCHAR2(100) | Y | | bank_name | Bank name |
| BankID | VARCHAR2(30) | Y | | bank_id | SWIFT BIC / routing number |
| CompanyID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Owning company |
| LedgerAccountID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_LEDGER_ACCOUNT.AccountID) | n_account_sk | GL cash account |
| Currency | VARCHAR2(3) | N | | currency_code | Account currency |
| AccountType | VARCHAR2(20) | Y | | contract_type | Operating / Payroll / Sweep |
| EffectiveDate | DATE | N | | effective_date | |
| InactiveFlag | VARCHAR2(1) | N | | active_flag | |

### REPORT_WORKDAY_BANK_STATEMENT_LINE
- grain: one row per bank statement line (imported bank file transaction)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| StatementLineID | VARCHAR2(30) | N | PK | event_id | Statement line ID |
| BankAccountID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_BANK_ACCOUNT.BankAccountID) | bank_account_id | Bank account |
| StatementDate | DATE | N | | event_date | Statement/value date |
| Amount | NUMBER(19,4) | N | | amount | Signed statement amount |
| Currency | VARCHAR2(3) | N | | currency_code | |
| Description | VARCHAR2(240) | Y | | line_description | Bank reference text |
| ReferenceNumber | VARCHAR2(50) | Y | | reference_number | Bank transaction reference |
| MatchedPaymentID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_PAYMENT.PaymentID) | matched_payment_id | Cleared internal payment |
| MatchStatus | VARCHAR2(20) | N | | match_status | Matched / Unmatched / Auto-reconciled |

### REPORT_WORKDAY_BANK_RECONCILIATION
- grain: one row per bank reconciliation per bank account per period
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ReconciliationID | VARCHAR2(30) | N | PK | event_id | Reconciliation ID |
| BankAccountID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_BANK_ACCOUNT.BankAccountID) | bank_account_id | Bank account |
| CompanyID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Company |
| PeriodID | VARCHAR2(7) | N | | period_id | Period (YYYY-MM) |
| StatementEndingBalance | NUMBER(19,4) | N | | statement_balance | Bank statement ending balance |
| LedgerBalance | NUMBER(19,4) | N | | ledger_balance | GL balance per REPORT_WORKDAY_ACCOUNT_BALANCE |
| DifferenceAmount | NUMBER(19,4) | Y | | recon_difference | Unreconciled difference |
| Currency | VARCHAR2(3) | N | | currency_code | |
| ReconciliationDate | DATE | N | | event_date | Recon date |
| Status | VARCHAR2(20) | N | | approval_status | Open / In Review / Complete |
| SourceSystem | VARCHAR2(30) | N | | source_system | Always 'WORKDAY' |

## Module: Recruiting & Talent
### REPORT_WORKDAY_JOB_REQUISITION
- grain: one row per job requisition per effective-dated snapshot
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RequisitionID | VARCHAR2(30) | N | PK | event_id | Requisition ID |
| RequisitionNumber | VARCHAR2(30) | Y | | requisition_number | Display number |
| JobProfileID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_JOB_PROFILE.JobProfileID) | n_product_sk | Job profile |
| OrgID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_ORGANIZATION.OrgID) | n_org_sk | Hiring org |
| CompanyID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_COMPANY.CompanyID) | n_org_sk (company) | Company |
| LocationID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_LOCATION.LocationID) | location_id | Location |
| OpenDate | DATE | N | | event_date | Requisition open date |
| Status | VARCHAR2(20) | N | | req_status | Open / Filled / On Hold / Cancelled |
| Headcount | NUMBER(3) | Y | | headcount | Number of openings |
| RecruiterWorkerID | VARCHAR2(30) | Y | FK(REPORT_WORKDAY_WORKER.WorkerID) | recruiter_worker_id | Recruiter |

### REPORT_WORKDAY_CANDIDATE
- grain: one row per candidate per effective-dated snapshot
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CandidateID | VARCHAR2(30) | N | PK | event_id | Candidate ID |
| FirstName | VARCHAR2(50) | Y | | first_name | |
| LastName | VARCHAR2(50) | Y | | last_name | |
| Email | VARCHAR2(100) | Y | | email | |
| Source | VARCHAR2(30) | Y | | lead_source | Referral / Job Board / Agency / Internal |
| Stage | VARCHAR2(40) | Y | | event_stage | Screening / Interview / Offer / Hired |
| Status | VARCHAR2(20) | N | | candidate_status | Active / Rejected / Withdrawn / Hired |
| CreatedDate | TIMESTAMP | N | | created_date | |

### REPORT_WORKDAY_APPLICATION
- grain: one row per candidate application per requisition (optional, brief)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ApplicationID | VARCHAR2(30) | N | PK | event_id | Application ID |
| CandidateID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_CANDIDATE.CandidateID) | candidate_id | Candidate |
| RequisitionID | VARCHAR2(30) | N | FK(REPORT_WORKDAY_JOB_REQUISITION.RequisitionID) | requisition_id | Requisition applied to |
| ApplicationDate | DATE | N | | event_date | Application date |
| Stage | VARCHAR2(40) | Y | | event_stage | Current pipeline stage |
| Status | VARCHAR2(20) | N | | application_status | Active / Rejected / Withdrawn / Offer |

## FSDM anchor summary
- fct_journal: REPORT_WORKDAY_JOURNAL_ENTRY_HEADER, REPORT_WORKDAY_JOURNAL_ENTRY_LINE
- fct_gl_balance: REPORT_WORKDAY_PAYROLL_LEDGER, REPORT_WORKDAY_ACCOUNT_BALANCE
- fct_event: REPORT_WORKDAY_COMPENSATION, REPORT_WORKDAY_PAYROLL_INPUT, REPORT_WORKDAY_PAYROLL_RESULT, REPORT_WORKDAY_PAYROLL_RESULT_LINE, REPORT_WORKDAY_CUSTOMER_INVOICE, REPORT_WORKDAY_CUSTOMER_INVOICE_LINE, REPORT_WORKDAY_SUPPLIER_INVOICE, REPORT_WORKDAY_SUPPLIER_INVOICE_LINE, REPORT_WORKDAY_PAYMENT, REPORT_WORKDAY_BANK_STATEMENT_LINE, REPORT_WORKDAY_BANK_RECONCILIATION, REPORT_WORKDAY_JOB_REQUISITION, REPORT_WORKDAY_CANDIDATE, REPORT_WORKDAY_APPLICATION
- fct_position: REPORT_WORKDAY_POSITION
- fsi_d_contract: REPORT_WORKDAY_CUSTOMER, REPORT_WORKDAY_SUPPLIER, REPORT_WORKDAY_BANK_ACCOUNT
- fsdm_d_control: REPORT_WORKDAY_LEDGER_ACCOUNT, REPORT_WORKDAY_ACCOUNTING_PERIOD, REPORT_WORKDAY_CURRENCY, REPORT_WORKDAY_EXCHANGE_RATE, REPORT_WORKDAY_WORKTAG, REPORT_WORKDAY_EMPLOYEE_TYPE, REPORT_WORKDAY_WORKER_COSTING_ALLOCATION, REPORT_WORKDAY_PAY_GROUP, REPORT_WORKDAY_COMPENSATION_ELEMENT
- dim_org_unit: REPORT_WORKDAY_ORGANIZATION, REPORT_WORKDAY_COST_CENTER_HIERARCHY, REPORT_WORKDAY_LOCATION, REPORT_WORKDAY_WORKER, REPORT_WORKDAY_WORKER_ORGANIZATION, REPORT_WORKDAY_POSITION, REPORT_WORKDAY_LEDGER, REPORT_WORKDAY_COMPANY, REPORT_WORKDAY_PROJECT
- dim_product: REPORT_WORKDAY_JOB_FAMILY, REPORT_WORKDAY_JOB_CATEGORY, REPORT_WORKDAY_JOB_PROFILE, REPORT_WORKDAY_BUSINESS_TITLE
- fsdm_d_disclosure: (no direct source report in this extract; populated from fct_event/fct_journal disclosure attributes)
