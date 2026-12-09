# Oracle Fusion Cloud ERP — full source schema reference
# connector: CONN-ORA-ERP | status: MOCK | pattern: API_PULL | direction: INBOUND | auth: OAuth2 REST
# One file per application. Every module, every table, every column.

## Module: General Ledger
### GL_LEDGERS
- grain: one row per ledger (primary ledger / reporting currency ledger / secondary ledger)
- fsdm_anchor: dim_org_unit
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| LEDGER_ID | NUMBER(15) | N | PK | n_ledger_sk | internal ledger identifier |
| LEDGER_CATEGORY_CODE | VARCHAR2(30) | N | | n_ledger_category | PRIMARY / SECONDARY / REPORTING |
| NAME | VARCHAR2(240) | N | | ledger_name | display name |
| SHORT_NAME | VARCHAR2(80) | Y | | ledger_short_name | short code |
| DESCRIPTION | VARCHAR2(240) | Y | | ledger_description | |
| CURRENCY_CODE | VARCHAR2(15) | N | | ledger_currency | ISO currency |
| PERIOD_SET_NAME | VARCHAR2(30) | N | | period_set | calendar name |
| CHART_OF_ACCOUNTS_ID | NUMBER(15) | N | FK(GL_CHART_OF_ACCOUNTS) | coa_id | segment structure |
| RETAINED_EARNINGS_ACCOUNT_ID | NUMBER(15) | Y | | retained_earnings_ccid | |
| CUMULATIVE_TRANSLATION_ADJUSTMENT_ID | NUMBER(15) | Y | | cta_ccid | |
| LEDGER_TYPE_CODE | VARCHAR2(30) | N | | ledger_type | |
| ALLOCATION_LEDGER_FLAG | VARCHAR2(1) | Y | | allocation_flag | |
| COMPLETE_FLAG | VARCHAR2(1) | Y | | complete_flag | |
| OBJECT_VERSION_NUMBER | NUMBER(15) | Y | | object_version | optimistic locking |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### GL_PERIOD_STATUSES
- grain: one row per ledger per period per status application
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| APPLICATION_ID | NUMBER(15) | N | PK | app_id | 101 = GL |
| LEDGER_ID | NUMBER(15) | N | PK, FK(GL_LEDGERS) | n_ledger_sk | |
| PERIOD_NAME | VARCHAR2(15) | N | PK | period_name | |
| START_DATE | DATE | N | | period_start | |
| END_DATE | DATE | N | | period_end | |
| CLOSING_STATUS | VARCHAR2(1) | N | | closing_status | O/C/N/F |
| PERIOD_TYPE | VARCHAR2(15) | N | | period_type | monthly/adjustment |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### GL_JE_BATCHES
- grain: one row per journal batch
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JE_BATCH_ID | NUMBER(15) | N | PK | n_je_batch_sk | |
| LEDGER_ID | NUMBER(15) | N | FK(GL_LEDGERS) | n_ledger_sk | |
| NAME | VARCHAR2(240) | N | | batch_name | |
| STATUS | VARCHAR2(1) | N | | batch_status | U/P/I |
| PERIOD_NAME | VARCHAR2(15) | N | | period_name | |
| DATE_CREATED | DATE | N | | batch_date | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### GL_JE_HEADERS
- grain: one row per journal header
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JE_HEADER_ID | NUMBER(15) | N | PK | n_je_header_sk | |
| LEDGER_ID | NUMBER(15) | N | FK(GL_LEDGERS) | n_ledger_sk | |
| JE_BATCH_ID | NUMBER(15) | Y | FK(GL_JE_BATCHES) | n_je_batch_sk | |
| JE_CATEGORY | VARCHAR2(80) | N | | je_category | |
| JE_SOURCE | VARCHAR2(80) | N | | je_source | |
| NAME | VARCHAR2(240) | N | | journal_name | |
| STATUS | VARCHAR2(30) | N | | journal_status | P/U/R |
| PERIOD_NAME | VARCHAR2(15) | N | | period_name | |
| EFFECTIVE_DATE | DATE | N | | effective_date | posting date |
| CURRENCY_CODE | VARCHAR2(15) | N | | currency_code | |
| CONVERSION_RATE | NUMBER | Y | | conversion_rate | |
| CONVERSION_DATE | DATE | Y | | conversion_date | |
| CONVERSION_RATE_TYPE | VARCHAR2(30) | Y | | rate_type | |
| RUNNING_TOTAL_DR | NUMBER | Y | | running_total_dr | |
| RUNNING_TOTAL_CR | NUMBER | Y | | running_total_cr | |
| RUNNING_TOTAL_ACCT_DR | NUMBER | Y | | running_total_acct_dr | |
| RUNNING_TOTAL_ACCT_CR | NUMBER | Y | | running_total_acct_cr | |
| REVERSED_JE_HEADER_ID | NUMBER(15) | Y | FK(GL_JE_HEADERS) | reversal_je_header_id | |
| REVERSAL_PERIOD | VARCHAR2(15) | Y | | reversal_period | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### GL_JE_LINES
- grain: one row per journal line (accounting line)
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JE_HEADER_ID | NUMBER(15) | N | PK, FK(GL_JE_HEADERS) | n_je_header_sk | |
| JE_LINE_NUM | NUMBER(15) | N | PK | line_num | |
| LEDGER_ID | NUMBER(15) | N | FK(GL_LEDGERS) | n_ledger_sk | |
| CODE_COMBINATION_ID | NUMBER(15) | N | | n_account_ccid | chart of accounts combination |
| ACCOUNTED_DR | NUMBER | Y | | accounted_dr | debit amount |
| ACCOUNTED_CR | NUMBER | Y | | accounted_cr | credit amount |
| ENTERED_DR | NUMBER | Y | | entered_dr | |
| ENTERED_CR | NUMBER | Y | | entered_cr | |
| PERIOD_NAME | VARCHAR2(15) | N | | period_name | |
| EFFECTIVE_DATE | DATE | N | | effective_date | |
| STATUS | VARCHAR2(30) | Y | | line_status | |
| DESCRIPTION | VARCHAR2(240) | Y | | line_description | |
| REFERENCE_1 | VARCHAR2(240) | Y | | reference_1 | |
| REFERENCE_2 | VARCHAR2(240) | Y | | reference_2 | |
| REFERENCE_3 | VARCHAR2(240) | Y | | reference_3 | |
| REFERENCE_4 | VARCHAR2(240) | Y | | reference_4 | |
| REFERENCE_5 | VARCHAR2(240) | Y | | reference_5 | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### GL_BALANCES
- grain: one row per ledger / period / code combination / currency / balance type
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| LEDGER_ID | NUMBER(15) | N | PK, FK(GL_LEDGERS) | n_ledger_sk | |
| CODE_COMBINATION_ID | NUMBER(15) | N | PK | n_account_ccid | |
| PERIOD_NET_DR | NUMBER(15) | N | PK | period_net_dr | period number |
| CURRENCY_CODE | VARCHAR2(15) | N | PK | currency_code | |
| BALANCE_TYPE_CODE | VARCHAR2(1) | N | PK | balance_type | A/P/E |
| PERIOD_TO_DATE_ADB | NUMBER | Y | | period_to_date_adb | actual daily balance |
| PERIOD_TO_DATE_ACCT_DR | NUMBER | Y | | period_to_date_acct_dr | |
| PERIOD_TO_DATE_ACCT_CR | NUMBER | Y | | period_to_date_acct_cr | |
| QUARTER_TO_DATE_ADB | NUMBER | Y | | quarter_to_date_adb | |
| YEAR_TO_DATE_ADB | NUMBER | Y | | year_to_date_adb | |
| PROJECT_TO_DATE_ADB | NUMBER | Y | | project_to_date_adb | |
| BEGIN_BALANCE_DR | NUMBER | Y | | begin_balance_dr | |
| BEGIN_BALANCE_CR | NUMBER | Y | | begin_balance_cr | |
| PERIOD_NET_DR_BE | NUMBER | Y | | period_net_dr_be | budget |
| PERIOD_NET_CR_BE | NUMBER | Y | | period_net_cr_be | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### GL_DAILY_RATES
- grain: one row per from-currency / to-currency / conversion date / rate type
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| FROM_CURRENCY | VARCHAR2(15) | N | PK | from_currency | |
| TO_CURRENCY | VARCHAR2(15) | N | PK | to_currency | |
| CONVERSION_DATE | DATE | N | PK | conversion_date | |
| CONVERSION_TYPE | VARCHAR2(30) | N | PK | rate_type | Spot/Corporate/User |
| CONVERSION_RATE | NUMBER | N | | conversion_rate | |
| INVERSE_CONVERSION_RATE | NUMBER | Y | | inverse_rate | |
| STATUS_CODE | VARCHAR2(1) | Y | | status_code | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### GL_INTERCOMPANY
- grain: one row per intercompany transaction batch/header record
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TRANSACTION_NUMBER | VARCHAR2(80) | N | PK | transaction_number | |
| LEDGER_ID | NUMBER(15) | N | FK(GL_LEDGERS) | n_ledger_sk | |
| BATCH_NAME | VARCHAR2(240) | Y | | batch_name | |
| STATUS | VARCHAR2(30) | N | | status | |
| TRANSACTION_DATE | DATE | Y | | transaction_date | |
| FROM_LEGAL_ENTITY | VARCHAR2(240) | Y | | from_legal_entity | |
| TO_LEGAL_ENTITY | VARCHAR2(240) | Y | | to_legal_entity | |
| AMOUNT | NUMBER | Y | | amount | |
| CURRENCY_CODE | VARCHAR2(15) | Y | | currency_code | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

## Module: Subledger XLA
### XLA_TRANSACTION_ENTITIES
- grain: one row per subledger transaction entity (one per source document)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TRANSACTION_ENTITY_ID | NUMBER(15) | N | PK | n_xla_entity_sk | |
| ENTITY_CODE | VARCHAR2(30) | N | | entity_code | source entity (AP_INVOICES etc.) |
| SOURCE_ID_INT_1 | NUMBER(15) | N | | source_id_1 | e.g. invoice id |
| LEDGER_ID | NUMBER(15) | N | FK(GL_LEDGERS) | n_ledger_sk | |
| EVENT_CLASS_CODE | VARCHAR2(30) | Y | | event_class_code | |
| TRANSACTION_NUMBER | VARCHAR2(240) | Y | | transaction_number | |
| TRANSACTION_DATE | DATE | Y | | transaction_date | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### XLA_JE_HEADERS
- grain: one row per XLA journal header
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JE_HEADER_ID | NUMBER(15) | N | PK | n_xla_je_header_sk | |
| TRANSACTION_ENTITY_ID | NUMBER(15) | N | FK(XLA_TRANSACTION_ENTITIES) | n_xla_entity_sk | |
| LEDGER_ID | NUMBER(15) | N | FK(GL_LEDGERS) | n_ledger_sk | |
| EVENT_ID | NUMBER(15) | Y | FK(XLA_EVENTS) | n_event_sk | |
| ACCOUNTING_DATE | DATE | N | | accounting_date | |
| GL_TRANSFER_STATUS_CODE | VARCHAR2(1) | Y | | gl_transfer_status | |
| JE_CATEGORY | VARCHAR2(80) | Y | | je_category | |
| JE_SOURCE | VARCHAR2(80) | Y | | je_source | |
| PERIOD_NAME | VARCHAR2(15) | Y | | period_name | |
| STATUS | VARCHAR2(30) | Y | | status | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### XLA_JE_LINES
- grain: one row per XLA journal line
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| JE_HEADER_ID | NUMBER(15) | N | PK, FK(XLA_JE_HEADERS) | n_xla_je_header_sk | |
| JE_LINE_NUM | NUMBER(15) | N | PK | line_num | |
| LEDGER_ID | NUMBER(15) | N | FK(GL_LEDGERS) | n_ledger_sk | |
| CODE_COMBINATION_ID | NUMBER(15) | N | | n_account_ccid | |
| ACCOUNTED_DR | NUMBER | Y | | accounted_dr | |
| ACCOUNTED_CR | NUMBER | Y | | accounted_cr | |
| ENTERED_DR | NUMBER | Y | | entered_dr | |
| ENTERED_CR | NUMBER | Y | | entered_cr | |
| DESCRIPTION | VARCHAR2(240) | Y | | line_description | |
| EFFECTIVE_DATE | DATE | Y | | effective_date | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### XLA_AE_HEADERS
- grain: one row per accounting event header
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| AE_HEADER_ID | NUMBER(15) | N | PK | n_ae_header_sk | |
| TRANSACTION_ENTITY_ID | NUMBER(15) | N | FK(XLA_TRANSACTION_ENTITIES) | n_xla_entity_sk | |
| EVENT_ID | NUMBER(15) | N | FK(XLA_EVENTS) | n_event_sk | |
| LEDGER_ID | NUMBER(15) | N | FK(GL_LEDGERS) | n_ledger_sk | |
| EVENT_TYPE_CODE | VARCHAR2(30) | Y | | event_type_code | |
| EVENT_CLASS_CODE | VARCHAR2(30) | Y | | event_class_code | |
| ACCOUNTING_DATE | DATE | Y | | accounting_date | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### XLA_AE_LINES
- grain: one row per accounting event line
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| AE_HEADER_ID | NUMBER(15) | N | PK, FK(XLA_AE_HEADERS) | n_ae_header_sk | |
| AE_LINE_NUM | NUMBER(15) | N | PK | line_num | |
| LEDGER_ID | NUMBER(15) | N | FK(GL_LEDGERS) | n_ledger_sk | |
| CODE_COMBINATION_ID | NUMBER(15) | Y | | n_account_ccid | |
| ACCOUNTED_DR | NUMBER | Y | | accounted_dr | |
| ACCOUNTED_CR | NUMBER | Y | | accounted_cr | |
| ENTERED_DR | NUMBER | Y | | entered_dr | |
| ENTERED_CR | NUMBER | Y | | entered_cr | |
| ACCOUNTING_CLASS_CODE | VARCHAR2(30) | Y | | accounting_class | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### XLA_EVENTS
- grain: one row per subledger accounting event
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| EVENT_ID | NUMBER(15) | N | PK | n_event_sk | |
| TRANSACTION_ENTITY_ID | NUMBER(15) | N | FK(XLA_TRANSACTION_ENTITIES) | n_xla_entity_sk | |
| LEDGER_ID | NUMBER(15) | N | FK(GL_LEDGERS) | n_ledger_sk | |
| EVENT_TYPE_CODE | VARCHAR2(30) | Y | | event_type_code | |
| EVENT_CLASS_CODE | VARCHAR2(30) | Y | | event_class_code | |
| EVENT_NUMBER | VARCHAR2(240) | Y | | event_number | |
| EVENT_DATE | DATE | Y | | event_date | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

## Module: Payables AP
### AP_SUPPLIERS
- grain: one row per supplier (vendor master)
- fsdm_anchor: dim_product
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| VENDOR_ID | NUMBER(15) | N | PK | n_supplier_sk | |
| VENDOR_NAME | VARCHAR2(240) | N | | supplier_name | |
| SEGMENT1 | VARCHAR2(30) | N | | supplier_number | |
| VENDOR_TYPE_LOOKUP_CODE | VARCHAR2(30) | Y | | supplier_type | |
| ENABLED_FLAG | VARCHAR2(1) | Y | | enabled_flag | |
| HOLD_FLAG | VARCHAR2(1) | Y | | hold_flag | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AP_SUPPLIER_SITES_ALL
- grain: one row per supplier site (pay site)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| VENDOR_SITE_ID | NUMBER(15) | N | PK | n_supplier_site_sk | |
| VENDOR_ID | NUMBER(15) | N | FK(AP_SUPPLIERS) | n_supplier_sk | |
| VENDOR_SITE_CODE | VARCHAR2(15) | N | | site_code | |
| PURCHASING_SITE_FLAG | VARCHAR2(1) | Y | | purchasing_flag | |
| PAY_SITE_FLAG | VARCHAR2(1) | Y | | pay_flag | |
| ADDRESS_LINE_1 | VARCHAR2(240) | Y | | address_line_1 | |
| CITY | VARCHAR2(60) | Y | | city | |
| COUNTRY | VARCHAR2(60) | Y | | country | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AP_INVOICES_ALL
- grain: one row per payables invoice header
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| INVOICE_ID | NUMBER(15) | N | PK | n_invoice_sk | |
| INVOICE_NUM | VARCHAR2(50) | N | | invoice_number | |
| VENDOR_ID | NUMBER(15) | N | FK(AP_SUPPLIERS) | n_supplier_sk | |
| VENDOR_SITE_ID | NUMBER(15) | N | FK(AP_SUPPLIER_SITES_ALL) | n_supplier_site_sk | |
| INVOICE_TYPE_LOOKUP_CODE | VARCHAR2(25) | N | | invoice_type | STANDARD/CREDIT |
| INVOICE_DATE | DATE | N | | invoice_date | |
| GL_DATE | DATE | Y | | gl_date | accounting date |
| INVOICE_CURRENCY_CODE | VARCHAR2(15) | N | | currency_code | |
| INVOICE_AMOUNT | NUMBER | N | | invoice_amount | |
| AMOUNT_PAID | NUMBER | Y | | amount_paid | |
| BASE_AMOUNT | NUMBER | Y | | base_amount | |
| INVOICE_SOURCE | VARCHAR2(80) | Y | | invoice_source | |
| APPROVED_FLAG | VARCHAR2(1) | Y | | approved_flag | |
| CANCELLED_FLAG | VARCHAR2(1) | Y | | cancelled_flag | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AP_INVOICE_LINES_ALL
- grain: one row per invoice line
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| INVOICE_LINE_ID | NUMBER(15) | N | PK | n_invoice_line_sk | |
| INVOICE_ID | NUMBER(15) | N | FK(AP_INVOICES_ALL) | n_invoice_sk | |
| LINE_NUMBER | NUMBER(15) | N | | line_number | |
| LINE_TYPE_LOOKUP_CODE | VARCHAR2(25) | N | | line_type | ITEM/TAX/FREIGHT |
| DESCRIPTION | VARCHAR2(240) | Y | | line_description | |
| AMOUNT | NUMBER | Y | | line_amount | |
| DIST_CODE_COMBINATION_ID | NUMBER(15) | Y | | n_account_ccid | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AP_INVOICE_DISTRIBUTIONS_ALL
- grain: one row per invoice accounting distribution
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| INVOICE_DISTRIBUTION_ID | NUMBER(15) | N | PK | n_distribution_sk | |
| INVOICE_ID | NUMBER(15) | N | FK(AP_INVOICES_ALL) | n_invoice_sk | |
| INVOICE_LINE_ID | NUMBER(15) | Y | FK(AP_INVOICE_LINES_ALL) | n_invoice_line_sk | |
| DISTRIBUTION_LINE_NUMBER | NUMBER(15) | N | | distribution_line_num | |
| DIST_CODE_COMBINATION_ID | NUMBER(15) | N | | n_account_ccid | |
| ACCOUNTED_DR | NUMBER | Y | | accounted_dr | |
| ACCOUNTED_CR | NUMBER | Y | | accounted_cr | |
| LINE_TYPE_LOOKUP_CODE | VARCHAR2(25) | Y | | dist_line_type | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AP_PAYMENT_SCHEDULES_ALL
- grain: one row per invoice payment schedule (installment)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PAYMENT_SCHEDULE_ID | NUMBER(15) | N | PK | n_payment_schedule_sk | |
| INVOICE_ID | NUMBER(15) | N | FK(AP_INVOICES_ALL) | n_invoice_sk | |
| PAYMENT_NUMBER | NUMBER(15) | N | | payment_number | |
| DUE_DATE | DATE | N | | due_date | |
| GROSS_AMOUNT | NUMBER | N | | gross_amount | |
| AMOUNT_REMAINING | NUMBER | Y | | amount_remaining | |
| STATUS_LOOKUP_CODE | VARCHAR2(25) | Y | | schedule_status | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AP_INVOICE_PAYMENTS_ALL
- grain: one row per invoice-to-payment application
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| INVOICE_PAYMENT_ID | NUMBER(15) | N | PK | n_invoice_payment_sk | |
| INVOICE_ID | NUMBER(15) | N | FK(AP_INVOICES_ALL) | n_invoice_sk | |
| CHECK_ID | NUMBER(15) | Y | FK(AP_CHECKS_ALL) | n_check_sk | |
| AMOUNT | NUMBER | Y | | payment_amount | |
| ACCOUNTING_DATE | DATE | Y | | accounting_date | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AP_CHECKS_ALL
- grain: one row per payment (check/EFT)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CHECK_ID | NUMBER(15) | N | PK | n_check_sk | |
| CHECK_NUMBER | VARCHAR2(30) | N | | check_number | |
| VENDOR_ID | NUMBER(15) | N | FK(AP_SUPPLIERS) | n_supplier_sk | |
| VENDOR_SITE_ID | NUMBER(15) | N | FK(AP_SUPPLIER_SITES_ALL) | n_supplier_site_sk | |
| CHECK_DATE | DATE | N | | check_date | |
| AMOUNT | NUMBER | N | | check_amount | |
| CURRENCY_CODE | VARCHAR2(15) | N | | currency_code | |
| PAYMENT_METHOD_LOOKUP_CODE | VARCHAR2(30) | Y | | payment_method | CHECK/EFT |
| STATUS_LOOKUP_CODE | VARCHAR2(25) | Y | | check_status | ISSUED/VOIDED/CLEARED |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AP_PAYMENT_HISTORY_ALL
- grain: one row per payment status history event
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PAYMENT_HISTORY_ID | NUMBER(15) | N | PK | n_payment_history_sk | |
| CHECK_ID | NUMBER(15) | N | FK(AP_CHECKS_ALL) | n_check_sk | |
| STATUS_LOOKUP_CODE | VARCHAR2(25) | Y | | history_status | |
| EVENT_DATE | DATE | Y | | event_date | |
| AMOUNT | NUMBER | Y | | event_amount | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### PO_HEADERS_ALL
- grain: one row per purchase order header
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PO_HEADER_ID | NUMBER(15) | N | PK | n_po_header_sk | |
| SEGMENT1 | VARCHAR2(20) | N | | po_number | |
| VENDOR_ID | NUMBER(15) | N | FK(AP_SUPPLIERS) | n_supplier_sk | |
| VENDOR_SITE_ID | NUMBER(15) | N | FK(AP_SUPPLIER_SITES_ALL) | n_supplier_site_sk | |
| TYPE_LOOKUP_CODE | VARCHAR2(25) | N | | po_type | STANDARD/BLANKET |
| DOCUMENT_STATUS | VARCHAR2(25) | N | | po_status | APPROVED/CLOSED |
| CURRENCY_CODE | VARCHAR2(15) | Y | | currency_code | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### PO_LINES_ALL
- grain: one row per purchase order line
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PO_LINE_ID | NUMBER(15) | N | PK | n_po_line_sk | |
| PO_HEADER_ID | NUMBER(15) | N | FK(PO_HEADERS_ALL) | n_po_header_sk | |
| LINE_NUM | NUMBER(15) | N | | line_num | |
| ITEM_DESCRIPTION | VARCHAR2(240) | Y | | item_description | |
| QUANTITY | NUMBER | Y | | quantity | |
| UNIT_PRICE | NUMBER | Y | | unit_price | |
| AMOUNT | NUMBER | Y | | line_amount | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### PO_LINE_LOCATIONS_ALL
- grain: one row per PO line schedule/shipment location
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PO_LINE_LOCATION_ID | NUMBER(15) | N | PK | n_po_location_sk | |
| PO_LINE_ID | NUMBER(15) | N | FK(PO_LINES_ALL) | n_po_line_sk | |
| SHIPMENT_NUM | NUMBER(15) | N | | shipment_num | |
| QUANTITY | NUMBER | Y | | ship_quantity | |
| NEED_BY_DATE | DATE | Y | | need_by_date | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### PO_DISTRIBUTIONS_ALL
- grain: one row per PO charge account distribution
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PO_DISTRIBUTION_ID | NUMBER(15) | N | PK | n_po_dist_sk | |
| PO_LINE_ID | NUMBER(15) | N | FK(PO_LINES_ALL) | n_po_line_sk | |
| DISTRIBUTION_NUM | NUMBER(15) | N | | distribution_num | |
| DIST_CODE_COMBINATION_ID | NUMBER(15) | N | | n_account_ccid | |
| AMOUNT | NUMBER | Y | | dist_amount | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

## Module: Receivables AR
### RA_CUSTOMERS
- grain: one row per customer (party master)
- fsdm_anchor: dim_product
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CUSTOMER_ID | NUMBER(15) | N | PK | n_customer_sk | |
| CUSTOMER_NAME | VARCHAR2(240) | N | | customer_name | |
| CUSTOMER_NUMBER | VARCHAR2(30) | N | | customer_number | |
| CUSTOMER_TYPE_LOOKUP_CODE | VARCHAR2(30) | Y | | customer_type | |
| STATUS | VARCHAR2(1) | Y | | status | A/I |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### RA_SITE_USES_ALL
- grain: one row per customer site use (bill-to/ship-to)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| SITE_USE_ID | NUMBER(15) | N | PK | n_site_use_sk | |
| CUST_ACCOUNT_ID | NUMBER(15) | N | FK(RA_CUSTOMERS) | n_customer_sk | |
| SITE_USE_CODE | VARCHAR2(30) | N | | site_use_code | BILL_TO/SHIP_TO |
| STATUS | VARCHAR2(1) | Y | | status | |
| PRIMARY_FLAG | VARCHAR2(1) | Y | | primary_flag | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### RA_CUSTOMER_TRX_ALL
- grain: one row per receivable invoice (transaction header)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CUSTOMER_TRX_ID | NUMBER(15) | N | PK | n_trx_sk | |
| TRX_NUMBER | VARCHAR2(20) | N | | trx_number | |
| CUST_ACCOUNT_ID | NUMBER(15) | N | FK(RA_CUSTOMERS) | n_customer_sk | |
| SITE_USE_ID | NUMBER(15) | Y | FK(RA_SITE_USES_ALL) | n_site_use_sk | |
| TRX_DATE | DATE | N | | trx_date | |
| GL_DATE | DATE | Y | | gl_date | |
| TRX_TYPE_ID | NUMBER(15) | Y | | trx_type_id | |
| CURRENCY_CODE | VARCHAR2(15) | N | | currency_code | |
| INVOICE_AMOUNT | NUMBER | Y | | invoice_amount | |
| AMOUNT_REMAINING | NUMBER | Y | | amount_remaining | |
| TRX_STATUS | VARCHAR2(30) | Y | | trx_status | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### RA_CUST_TRX_LINES_ALL
- grain: one row per receivable transaction line
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CUSTOMER_TRX_LINE_ID | NUMBER(15) | N | PK | n_trx_line_sk | |
| CUSTOMER_TRX_ID | NUMBER(15) | N | FK(RA_CUSTOMER_TRX_ALL) | n_trx_sk | |
| LINE_NUMBER | NUMBER(15) | N | | line_number | |
| DESCRIPTION | VARCHAR2(240) | Y | | line_description | |
| QUANTITY_INVOICED | NUMBER | Y | | quantity | |
| UNIT_SELLING_PRICE | NUMBER | Y | | unit_price | |
| EXTENDED_AMOUNT | NUMBER | Y | | line_amount | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### RA_CUST_TRX_LINE_GL_DIST_ALL
- grain: one row per receivable GL distribution line
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CUST_TRX_LINE_GL_DIST_ID | NUMBER(15) | N | PK | n_trx_gl_dist_sk | |
| CUSTOMER_TRX_ID | NUMBER(15) | N | FK(RA_CUSTOMER_TRX_ALL) | n_trx_sk | |
| CUSTOMER_TRX_LINE_ID | NUMBER(15) | Y | FK(RA_CUST_TRX_LINES_ALL) | n_trx_line_sk | |
| CODE_COMBINATION_ID | NUMBER(15) | N | | n_account_ccid | |
| ACCOUNTED_DR | NUMBER | Y | | accounted_dr | |
| ACCOUNTED_CR | NUMBER | Y | | accounted_cr | |
| ACCOUNTING_CLASS_CODE | VARCHAR2(30) | Y | | accounting_class | REV/TAX/REC |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AR_PAYMENT_SCHEDULES_ALL
- grain: one row per receivable payment schedule (installment)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| PAYMENT_SCHEDULE_ID | NUMBER(15) | N | PK | n_payment_schedule_sk | |
| CUSTOMER_TRX_ID | NUMBER(15) | N | FK(RA_CUSTOMER_TRX_ALL) | n_trx_sk | |
| PAYMENT_NUMBER | NUMBER(15) | N | | payment_number | |
| DUE_DATE | DATE | N | | due_date | |
| AMOUNT_DUE_ORIGINAL | NUMBER | N | | amount_due | |
| AMOUNT_DUE_REMAINING | NUMBER | Y | | amount_remaining | |
| STATUS | VARCHAR2(30) | Y | | schedule_status | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AR_RECEIPTS_ALL
- grain: one row per receipt application header
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RECEIPT_ID | NUMBER(15) | N | PK | n_receipt_sk | |
| CUST_ACCOUNT_ID | NUMBER(15) | Y | FK(RA_CUSTOMERS) | n_customer_sk | |
| AMOUNT | NUMBER | N | | receipt_amount | |
| CURRENCY_CODE | VARCHAR2(15) | N | | currency_code | |
| RECEIPT_DATE | DATE | N | | receipt_date | |
| GL_DATE | DATE | Y | | gl_date | |
| RECEIPT_METHOD_LOOKUP_CODE | VARCHAR2(30) | Y | | receipt_method | |
| STATUS | VARCHAR2(30) | Y | | receipt_status | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AR_CASH_RECEIPTS_ALL
- grain: one row per cash receipt (unapplied/applied receipt)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CASH_RECEIPT_ID | NUMBER(15) | N | PK | n_cash_receipt_sk | |
| RECEIPT_NUMBER | VARCHAR2(30) | N | | receipt_number | |
| CUST_ACCOUNT_ID | NUMBER(15) | Y | FK(RA_CUSTOMERS) | n_customer_sk | |
| AMOUNT | NUMBER | N | | receipt_amount | |
| CURRENCY_CODE | VARCHAR2(15) | N | | currency_code | |
| RECEIPT_DATE | DATE | N | | receipt_date | |
| GL_DATE | DATE | Y | | gl_date | |
| STATUS | VARCHAR2(30) | Y | | receipt_status | APP/UNAPP/UNID |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### AR_BATCHES_ALL
- grain: one row per receivables batch (receipt/invoice import batch)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| BATCH_ID | NUMBER(15) | N | PK | n_batch_sk | |
| BATCH_SOURCE_ID | NUMBER(15) | Y | | batch_source_id | |
| NAME | VARCHAR2(240) | N | | batch_name | |
| BATCH_DATE | DATE | Y | | batch_date | |
| STATUS | VARCHAR2(30) | Y | | batch_status | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

## Module: Billing
### RA_INTERFACE_LINES_ALL
- grain: one row per AutoInvoice interface line pending import
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| INTERFACE_LINE_ID | NUMBER(15) | N | PK | n_interface_line_sk | |
| INTERFACE_LINE_NUMBER | VARCHAR2(240) | Y | | interface_line_number | |
| BATCH_SOURCE_NAME | VARCHAR2(80) | Y | | batch_source | |
| SET_PROCESS_ID | NUMBER(15) | Y | | process_set_id | |
| LINE_TYPE | VARCHAR2(20) | Y | | line_type | |
| QUANTITY | NUMBER | Y | | quantity | |
| UNIT_SELLING_PRICE | NUMBER | Y | | unit_price | |
| AMOUNT | NUMBER | Y | | line_amount | |
| CURRENCY_CODE | VARCHAR2(15) | Y | | currency_code | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### RA_INTERFACE_DISTRIBUTIONS_ALL
- grain: one row per AutoInvoice interface accounting distribution
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| INTERFACE_DISTRIBUTION_ID | NUMBER(15) | N | PK | n_interface_dist_sk | |
| INTERFACE_LINE_ID | NUMBER(15) | N | FK(RA_INTERFACE_LINES_ALL) | n_interface_line_sk | |
| CODE_COMBINATION_ID | NUMBER(15) | Y | | n_account_ccid | |
| AMOUNT | NUMBER | Y | | dist_amount | |
| ACCOUNTING_CLASS_CODE | VARCHAR2(30) | Y | | accounting_class | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### RA_INTERFACE_SALESCREDITS_ALL
- grain: one row per AutoInvoice interface sales credit
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| INTERFACE_SALESCREDIT_ID | NUMBER(15) | N | PK | n_interface_sc_sk | |
| INTERFACE_LINE_ID | NUMBER(15) | N | FK(RA_INTERFACE_LINES_ALL) | n_interface_line_sk | |
| SALESPERSON | VARCHAR2(240) | Y | | salesperson | |
| PERCENT | NUMBER | Y | | credit_percent | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### ONT_OE_ORDER_HEADERS_ALL
- grain: one row per sales order header
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| HEADER_ID | NUMBER(15) | N | PK | n_order_header_sk | |
| ORDER_NUMBER | VARCHAR2(50) | N | | order_number | |
| SOLD_TO_ORG_ID | NUMBER(15) | Y | FK(RA_CUSTOMERS) | n_customer_sk | |
| ORDER_TYPE_ID | NUMBER(15) | Y | | order_type_id | |
| ORDERED_DATE | DATE | N | | ordered_date | |
| BOOKED_DATE | DATE | Y | | booked_date | |
| CURRENCY_CODE | VARCHAR2(15) | Y | | currency_code | |
| OPEN_FLAG | VARCHAR2(1) | Y | | open_flag | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### ONT_OE_ORDER_LINES_ALL
- grain: one row per sales order line
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| LINE_ID | NUMBER(15) | N | PK | n_order_line_sk | |
| HEADER_ID | NUMBER(15) | N | FK(ONT_OE_ORDER_HEADERS_ALL) | n_order_header_sk | |
| LINE_NUMBER | VARCHAR2(50) | Y | | line_number | |
| INVENTORY_ITEM_ID | NUMBER(15) | Y | | item_id | |
| ORDERED_QUANTITY | NUMBER | Y | | quantity | |
| ORDERED_UOM | VARCHAR2(3) | Y | | uom | |
| UNIT_SELLING_PRICE | NUMBER | Y | | unit_price | |
| LINE_TYPE_ID | NUMBER(15) | Y | | line_type_id | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

## Module: Expenses
### EXM_EXPENSE_REPORTS
- grain: one row per expense report header
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| EXPENSE_REPORT_ID | NUMBER(15) | N | PK | n_expense_report_sk | |
| REPORT_NUMBER | VARCHAR2(50) | N | | report_number | |
| EMPLOYEE_ID | NUMBER(15) | Y | | employee_id | |
| PURPOSE | VARCHAR2(240) | Y | | purpose | |
| REPORT_DATE | DATE | Y | | report_date | |
| CURRENCY_CODE | VARCHAR2(15) | Y | | currency_code | |
| TOTAL_AMOUNT | NUMBER | Y | | total_amount | |
| STATUS_CODE | VARCHAR2(30) | Y | | report_status | SUBMITTED/APPROVED/PAID |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### EXM_EXPENSES
- grain: one row per expense line item
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| EXPENSE_ID | NUMBER(15) | N | PK | n_expense_sk | |
| EXPENSE_REPORT_ID | NUMBER(15) | N | FK(EXM_EXPENSE_REPORTS) | n_expense_report_sk | |
| EXPENSE_TYPE_ID | NUMBER(15) | Y | | expense_type_id | |
| EXPENSE_DATE | DATE | Y | | expense_date | |
| AMOUNT | NUMBER | Y | | expense_amount | |
| CURRENCY_CODE | VARCHAR2(15) | Y | | currency_code | |
| RECEIPT_REQUIRED_FLAG | VARCHAR2(1) | Y | | receipt_required | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### EXM_EXP_DISTRIBUTIONS
- grain: one row per expense accounting distribution
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| EXP_DISTRIBUTION_ID | NUMBER(15) | N | PK | n_exp_dist_sk | |
| EXPENSE_ID | NUMBER(15) | N | FK(EXM_EXPENSES) | n_expense_sk | |
| CODE_COMBINATION_ID | NUMBER(15) | Y | | n_account_ccid | |
| AMOUNT | NUMBER | Y | | dist_amount | |
| ACCOUNTED_DR | NUMBER | Y | | accounted_dr | |
| ACCOUNTED_CR | NUMBER | Y | | accounted_cr | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### EXM_CARD_TRANSACTIONS
- grain: one row per corporate card transaction
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CARD_TRANSACTION_ID | NUMBER(15) | N | PK | n_card_txn_sk | |
| CARD_ID | NUMBER(15) | Y | | card_id | |
| TRANSACTION_DATE | DATE | Y | | txn_date | |
| MERCHANT_NAME | VARCHAR2(240) | Y | | merchant | |
| AMOUNT | NUMBER | Y | | txn_amount | |
| CURRENCY_CODE | VARCHAR2(15) | Y | | currency_code | |
| EXPENSE_REPORT_ID | NUMBER(15) | Y | FK(EXM_EXPENSE_REPORTS) | n_expense_report_sk | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### EXM_REIMBURSEMENTS
- grain: one row per expense reimbursement payment
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| REIMBURSEMENT_ID | NUMBER(15) | N | PK | n_reimbursement_sk | |
| EXPENSE_REPORT_ID | NUMBER(15) | N | FK(EXM_EXPENSE_REPORTS) | n_expense_report_sk | |
| EMPLOYEE_ID | NUMBER(15) | Y | | employee_id | |
| AMOUNT | NUMBER | Y | | reimbursement_amount | |
| PAYMENT_DATE | DATE | Y | | payment_date | |
| CURRENCY_CODE | VARCHAR2(15) | Y | | currency_code | |
| STATUS_CODE | VARCHAR2(30) | Y | | reimbursement_status | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

## Module: Fixed Assets
### FA_ADDITIONS_B
- grain: one row per asset addition (asset master record)
- fsdm_anchor: fct_position
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ASSET_ID | NUMBER(15) | N | PK | n_asset_sk | |
| ASSET_NUMBER | VARCHAR2(80) | N | | asset_number | |
| DESCRIPTION | VARCHAR2(240) | Y | | asset_description | |
| ASSET_TYPE | VARCHAR2(30) | Y | | asset_type | CIP/CAPITALIZED |
| TAG_NUMBER | VARCHAR2(40) | Y | | tag_number | |
| BOOK_TYPE_CODE | VARCHAR2(30) | N | FK(FA_BOOK_CONTROLS) | book_type_code | |
| COST | NUMBER | Y | | asset_cost | |
| DATE_PLACED_IN_SERVICE | DATE | Y | | in_service_date | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### FA_ADDITION_INVOICES
- grain: one row per asset addition source invoice link
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ADDITION_INVOICE_ID | NUMBER(15) | N | PK | n_addition_invoice_sk | |
| ASSET_ID | NUMBER(15) | N | FK(FA_ADDITIONS_B) | n_asset_sk | |
| INVOICE_ID | NUMBER(15) | Y | FK(AP_INVOICES_ALL) | n_invoice_sk | |
| INVOICE_LINE_ID | NUMBER(15) | Y | FK(AP_INVOICE_LINES_ALL) | n_invoice_line_sk | |
| AMOUNT | NUMBER | Y | | invoice_amount | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### FA_ASSET_HISTORY
- grain: one row per asset history event (assignment/transfer)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ASSET_HISTORY_ID | NUMBER(15) | N | PK | n_asset_history_sk | |
| ASSET_ID | NUMBER(15) | N | FK(FA_ADDITIONS_B) | n_asset_sk | |
| DATE_EFFECTIVE | DATE | N | | effective_date | |
| TRANSACTION_TYPE_CODE | VARCHAR2(30) | Y | | txn_type | ADDITION/TRANSFER/RETIREMENT |
| COST | NUMBER | Y | | cost | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### FA_BOOKS
- grain: one row per asset book assignment (asset in a depreciation book)
- fsdm_anchor: fct_position
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| BOOK_ID | NUMBER(15) | N | PK | n_book_sk | |
| ASSET_ID | NUMBER(15) | N | PK, FK(FA_ADDITIONS_B) | n_asset_sk | |
| BOOK_TYPE_CODE | VARCHAR2(30) | N | FK(FA_BOOK_CONTROLS) | book_type_code | |
| DATE_PLACED_IN_SERVICE | DATE | Y | | in_service_date | |
| COST | NUMBER | Y | | book_cost | |
| SALVAGE_VALUE | NUMBER | Y | | salvage_value | |
| DEPRN_RESERVE | NUMBER | Y | | depreciation_reserve | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### FA_BOOK_CONTROLS
- grain: one row per depreciation book control
- fsdm_anchor: fsdm_d_control
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| BOOK_TYPE_CODE | VARCHAR2(30) | N | PK | book_type_code | |
| BOOK_NAME | VARCHAR2(80) | N | | book_name | |
| LEDGER_ID | NUMBER(15) | Y | FK(GL_LEDGERS) | n_ledger_sk | |
| CURRENCY_CODE | VARCHAR2(15) | Y | | currency_code | |
| DEPRN_METHOD_CODE | VARCHAR2(30) | Y | | deprn_method | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### FA_CATEGORIES_B
- grain: one row per asset category (default depreciation rules)
- fsdm_anchor: dim_product
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| CATEGORY_ID | NUMBER(15) | N | PK | n_category_sk | |
| SEGMENT1 | VARCHAR2(40) | N | | category_segment | |
| DESCRIPTION | VARCHAR2(240) | Y | | category_description | |
| BOOK_TYPE_CODE | VARCHAR2(30) | Y | FK(FA_BOOK_CONTROLS) | book_type_code | |
| LIFE_IN_MONTHS | NUMBER | Y | | life_months | |
| DEPRN_METHOD_CODE | VARCHAR2(30) | Y | | deprn_method | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### FA_DEPRN_DETAIL
- grain: one row per asset per period depreciation detail
- fsdm_anchor: fct_journal
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ASSET_ID | NUMBER(15) | N | PK, FK(FA_ADDITIONS_B) | n_asset_sk | |
| BOOK_TYPE_CODE | VARCHAR2(30) | N | PK, FK(FA_BOOK_CONTROLS) | book_type_code | |
| PERIOD_COUNTER | NUMBER(15) | N | PK | period_counter | |
| DEPRN_AMOUNT | NUMBER | Y | | deprn_amount | |
| YTD_DEPRN | NUMBER | Y | | ytd_deprn | |
| DEPRN_RESERVE | NUMBER | Y | | deprn_reserve | |
| CODE_COMBINATION_ID | NUMBER(15) | Y | | n_account_ccid | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### FA_DEPRN_SUMMARY
- grain: one row per asset per period depreciation summary
- fsdm_anchor: fct_gl_balance
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| ASSET_ID | NUMBER(15) | N | PK, FK(FA_ADDITIONS_B) | n_asset_sk | |
| BOOK_TYPE_CODE | VARCHAR2(30) | N | PK, FK(FA_BOOK_CONTROLS) | book_type_code | |
| PERIOD_COUNTER | NUMBER(15) | N | PK | period_counter | |
| PERIOD_DEPRN | NUMBER | Y | | period_deprn | |
| YTD_DEPRN | NUMBER | Y | | ytd_deprn | |
| NBV | NUMBER | Y | | net_book_value | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### FA_MASS_ADDITIONS
- grain: one row per mass addition line (queued asset addition)
- fsdm_anchor: fsi_d_contract
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| MASS_ADDITION_ID | NUMBER(15) | N | PK | n_mass_addition_sk | |
| SOURCE_ID | NUMBER(15) | Y | | source_id | AP invoice line |
| DESCRIPTION | VARCHAR2(240) | Y | | description | |
| COST | NUMBER | Y | | cost | |
| BOOK_TYPE_CODE | VARCHAR2(30) | Y | FK(FA_BOOK_CONTROLS) | book_type_code | |
| STATUS | VARCHAR2(30) | Y | | status | NEW/POSTED |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### FA_RETIREMENTS
- grain: one row per asset retirement
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| RETIREMENT_ID | NUMBER(15) | N | PK | n_retirement_sk | |
| ASSET_ID | NUMBER(15) | N | FK(FA_ADDITIONS_B) | n_asset_sk | |
| BOOK_TYPE_CODE | VARCHAR2(30) | N | FK(FA_BOOK_CONTROLS) | book_type_code | |
| DATE_RETIRED | DATE | Y | | retirement_date | |
| RETIREMENT_TYPE_CODE | VARCHAR2(30) | Y | | retirement_type | SALE/SCRAP |
| COST_RETIRED | NUMBER | Y | | cost_retired | |
| GAIN_LOSS | NUMBER | Y | | gain_loss | |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

### FA_TRANSACTION_HEADERS
- grain: one row per asset transaction header (addition/change/retirement batch)
- fsdm_anchor: fct_event
| column | type | null | key | fsdm mapping | note |
|---|---|---|---|---|---|
| TRANSACTION_HEADER_ID | NUMBER(15) | N | PK | n_fa_txn_header_sk | |
| TRANSACTION_NUMBER | VARCHAR2(80) | Y | | transaction_number | |
| TRANSACTION_TYPE_CODE | VARCHAR2(30) | Y | | txn_type | ADDITION/ADJUSTMENT/RETIREMENT |
| BOOK_TYPE_CODE | VARCHAR2(30) | Y | FK(FA_BOOK_CONTROLS) | book_type_code | |
| TRANSACTION_DATE | DATE | Y | | transaction_date | |
| STATUS | VARCHAR2(30) | Y | | status | NEW/POSTED |
| CREATED_BY | VARCHAR2(64) | N | | created_by | |
| CREATION_DATE | DATE | N | | created_date | |
| LAST_UPDATED_BY | VARCHAR2(64) | N | | last_updated_by | |
| LAST_UPDATE_DATE | DATE | N | | last_update_date | |

## FSDM anchor summary
- fct_journal: GL_JE_BATCHES, GL_JE_HEADERS, GL_JE_LINES, XLA_JE_HEADERS, XLA_JE_LINES, AP_INVOICE_DISTRIBUTIONS_ALL, PO_DISTRIBUTIONS_ALL, RA_CUST_TRX_LINE_GL_DIST_ALL, RA_INTERFACE_DISTRIBUTIONS_ALL, EXM_EXP_DISTRIBUTIONS, FA_DEPRN_DETAIL
- fct_gl_balance: GL_BALANCES, FA_DEPRN_SUMMARY
- fct_event: GL_INTERCOMPANY, XLA_TRANSACTION_ENTITIES, XLA_AE_HEADERS, XLA_AE_LINES, XLA_EVENTS, AP_INVOICES_ALL, AP_INVOICE_LINES_ALL, AP_INVOICE_PAYMENTS_ALL, AP_CHECKS_ALL, AP_PAYMENT_HISTORY_ALL, RA_CUSTOMER_TRX_ALL, RA_CUST_TRX_LINES_ALL, AR_RECEIPTS_ALL, AR_CASH_RECEIPTS_ALL, AR_BATCHES_ALL, RA_INTERFACE_LINES_ALL, RA_INTERFACE_SALESCREDITS_ALL, EXM_EXPENSE_REPORTS, EXM_EXPENSES, EXM_CARD_TRANSACTIONS, EXM_REIMBURSEMENTS, FA_ASSET_HISTORY, FA_RETIREMENTS, FA_TRANSACTION_HEADERS
- fct_position: FA_ADDITIONS_B, FA_BOOKS
- fsi_d_contract: AP_SUPPLIER_SITES_ALL, AP_PAYMENT_SCHEDULES_ALL, PO_HEADERS_ALL, PO_LINES_ALL, PO_LINE_LOCATIONS_ALL, RA_SITE_USES_ALL, AR_PAYMENT_SCHEDULES_ALL, ONT_OE_ORDER_HEADERS_ALL, ONT_OE_ORDER_LINES_ALL, FA_ADDITION_INVOICES, FA_MASS_ADDITIONS
- fsdm_d_control: GL_PERIOD_STATUSES, GL_DAILY_RATES, FA_BOOK_CONTROLS
- dim_org_unit: GL_LEDGERS
- dim_product: AP_SUPPLIERS, RA_CUSTOMERS, FA_CATEGORIES_B
- fsdm_d_disclosure: (no direct source table in this extract; populated from fct_event/fct_journal disclosure attributes)
